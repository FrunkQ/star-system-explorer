//! H: haloes (galaxy design section 4, stage G2).
//!
//! A region cell (default 8 Mpc comoving) takes its mean linear overdensity
//! from the web (G1). Then:
//! - how many haloes of each mass: the Sheth and Tormen 1999 mass function
//!   with the peak-background split (their eq. 12 bias), so dense cells get
//!   more and bigger haloes; counts are keyed Poisson draws per mass bin,
//!   taken top-down from the largest bin under the cell's mass budget;
//! - where: the highest of a few keyed candidate points on the finer octaves;
//! - growth: M(z) = M0 (1+z)^alpha exp(beta z), the McBride et al. 2009 form
//!   (written there (1+z)^β exp(−γ z), so alpha = β and beta = −γ),
//!   with alpha and beta from the cosmology by Correa et al. 2015 (paper I,
//!   MNRAS 450, 1514, doi:10.1093/mnras/stv689; eqs. 14, 15 and 20 to 23 with B2), shifted earlier in denser cells and scattered per halo;
//! - spin: lognormal, median 0.035, sigma ln = 0.5 (Bullock et al. 2001's
//!   modified spin lambda prime; their classical lambda has median 0.042);
//! - major mergers (ratio above 1:4): a keyed Poisson process in redshift with
//!   the Fakhouri, Ma and Boylan-Kolchin 2010 rate (eq. 1), each a dated
//!   chronicle event with its ratio and an orbit sketch;
//! - neighbours: each halo's nearest larger halo in the cell, with a two-body
//!   sketch (bound or not; time to first approach).

use crate::assembly::Fill;
use crate::cosmology::{Cosmology, DELTA_C, YEAR_S};
use crate::near::Fall;
use crate::supply::Supply;
use crate::web::{Cache, Web};
use serde::{Deserialize, Serialize};
use sse_chronicle::{Chronicle, Event, EventBody, Evidence, Payload, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::draw::{Draws, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash, Seed};
use std::collections::BTreeMap;

/// Pack settings (`provides.other.cosmology.haloes`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HaloParams {
    pub cell_mpc: f64,
    /// Smallest halo catalogued, solar masses.
    pub min_mass: f64,
    pub max_mass: f64,
    /// Mass bins per decade.
    pub bins_per_dex: u32,
    /// Keyed candidate points per halo; the highest peak wins.
    pub position_candidates: u32,
    pub spin_median: f64,
    pub spin_sigma_ln: f64,
    /// Smallest ratio counted as a major merger.
    pub major_ratio: f64,
    /// Neighbour search radius, Mpc.
    pub neighbour_mpc: f64,
    /// GH1: how each halo's assembly tree is drawn.
    #[serde(default)]
    pub assembly: crate::assembly::AssemblyParams,
    /// Haloes every universe has, each at its own place, claiming their mass
    /// from their cell before anything is drawn.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fixed: Vec<Fixed>,
}

/// A halo every universe has, at an address that never moves
/// (`<universe>/cell:x.y.z/halo:<key>`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Fixed {
    pub key: String,
    /// Where its matter started, comoving Mpc (supergalactic axes).
    pub start_mpc: [f64; 3],
    /// Its place is known against another fixed halo's: as far and in the
    /// same direction today as the two rows' places are apart. Where its
    /// matter started follows from that.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seen_from: Option<String>,
    /// Mass today (M200), solar masses.
    pub mass_msun: f64,
    pub spin: f64,
    /// How its black hole's growth lies off most galaxies', where its mass is
    /// known; drawn if not (`Halo::hole`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hole: Option<f64>,
    #[serde(default)]
    pub past: Past,
}

impl Fixed {
    /// A pack's row, before it is used: keys no drawn halo or member can
    /// have, and a past that fits in its mass.
    pub fn check(&self) -> Result<(), String> {
        let keys = std::iter::once(&self.key).chain(self.past.known().map(|x| &x.key));
        for key in keys {
            let letters = key.chars().take_while(|c| c.is_ascii_lowercase()).count();
            sse_core::address::Segment::new("halo", key).map_err(|e| format!("{e:?}"))?;
            if letters < 4 {
                return Err(format!("{key}: a key starts with four letters or more"));
            }
        }
        for x in self.past.known() {
            if let Some(w) = &x.came {
                w.check().map_err(|e| format!("{}: {e}", x.key))?;
            }
        }
        let fell: f64 = self.past.swallowed.iter().map(|x| x.mass_msun).sum();
        if !(self.mass_msun > 0.0 && self.spin > 0.0 && fell < self.mass_msun) {
            return Err(
                "its mass must be more than what fell into it, and its spin above 0".into(),
            );
        }
        Ok(())
    }
}

/// What is known of a halo's past; the rest is drawn.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Past {
    /// The great galaxies known to have fallen into it.
    pub swallowed: Vec<Swallowed>,
    /// Those known to be coming in now, over and above the halo's own mass:
    /// each adds its own as it falls in, and is still there to be seen.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub arriving: Vec<Swallowed>,
    /// Which way the Sun lies from its middle today, radians round from +x:
    /// what is seen from the Sun is placed by it. Set as the pack is read.
    #[serde(skip)]
    pub sun_rad: f64,
    /// When the web stopped feeding it, where its growth is known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fed_until_z: Option<f64>,
    /// Nothing greater than the least of them has fallen in since.
    pub known_since_z: f64,
}

/// A galaxy known to have fallen into a fixed halo.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Swallowed {
    pub key: String,
    /// Its halo's mass when it fell in, solar masses.
    pub mass_msun: f64,
    pub z: f64,
    /// How it came in, where that is measured; drawn if not.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub came: Option<Came>,
}

/// The orbit a galaxy came in on, as far as it is measured: the rest is drawn.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Came {
    /// It is still there: its path is the one that brought it to where it is.
    Seen(Seen),
    /// It is gone, and its stars or its stream tell how it went round.
    Told(Told),
}

/// Where a galaxy is today and how it moves, from its host's middle: x the way
/// the Sun looks at that middle, y the way the Sun goes round, z to the north.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Seen {
    pub at_kpc: [f64; 3],
    pub moves_kms: [f64; 3],
    /// Where the search for its path starts: how fast and how round it came
    /// in, as an earlier search found. It only saves time.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub try_first: Option<[f64; 2]>,
}

/// How a galaxy went round, against the host's disc as it is today.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Told {
    /// The angle between the axis it went round and the disc's: 0 goes round
    /// with the disc, 180 against it.
    pub lean_deg: f64,
    /// Its turning over that of a circle of the same energy.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub round: Option<f64>,
    /// Its speed at the halo's edge over that of a circle there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub swift: Option<f64>,
}

impl Came {
    fn check(&self) -> Result<(), &'static str> {
        match self {
            Came::Told(w)
                if !((0.0..=180.0).contains(&w.lean_deg)
                    && w.round.is_none_or(|r| (0.0..=1.0).contains(&r))
                    && w.swift.is_none_or(|v| v > 0.0)) =>
            {
                Err("its orbit leans by 0 to 180 degrees, is round by 0 to 1, and has a speed")
            }
            Came::Seen(w) if w.at_kpc.iter().all(|x| *x == 0.0) => {
                Err("it is seen somewhere other than the middle")
            }
            _ => Ok(()),
        }
    }
}

impl Default for HaloParams {
    fn default() -> Self {
        HaloParams {
            cell_mpc: 8.0,
            min_mass: 1.0e10,
            max_mass: 1.0e16,
            bins_per_dex: 4,
            position_candidates: 6,
            spin_median: 0.035,
            spin_sigma_ln: 0.5,
            major_ratio: 0.25,
            neighbour_mpc: 3.0,
            assembly: Default::default(),
            fixed: vec![],
        }
    }
}

/// Sheth and Tormen 1999 constants (A, a, p).
pub const ST_A: f64 = 0.3222;
pub const ST_SMALL_A: f64 = 0.707;
pub const ST_P: f64 = 0.3;

/// Sheth-Tormen multiplicity (ST99 eq. 10, where nu = (delta_c / sigma)^2; written here as
/// f(sigma) = 2 nu f(nu) in nu = delta_c / sigma).
pub fn st_f(nu: f64) -> f64 {
    let an2 = ST_SMALL_A * nu * nu;
    ST_A * m::sqrt(2.0 * ST_SMALL_A / m::PI) * (1.0 + m::pow(an2, -ST_P)) * nu * m::exp(-0.5 * an2)
}

/// Sheth-Tormen Lagrangian-to-Eulerian bias b(nu) (Sheth and Tormen 1999 eq. 12; Mo and White 1996 form).
pub fn st_bias(nu: f64) -> f64 {
    let an2 = ST_SMALL_A * nu * nu;
    1.0 + (an2 - 1.0) / DELTA_C + 2.0 * ST_P / (DELTA_C * (1.0 + m::pow(an2, ST_P)))
}

/// dn/dln M (per cubic Mpc) at redshift z, unconditional.
pub fn dn_dlnm(c: &Cosmology, mass: f64, z: f64) -> f64 {
    let d = c.growth(1.0 / (1.0 + z));
    let s = c.sigma_m(mass) * d;
    let nu = DELTA_C / s;
    let h = 0.01;
    let dlns =
        (m::ln(c.sigma_m(mass * m::exp(h))) - m::ln(c.sigma_m(mass * m::exp(-h)))) / (2.0 * h);
    c.rho_m() / mass * st_f(nu) * dlns.abs()
}

/// Expected haloes per cubic Mpc in a cell of linear overdensity `delta_l`
/// (at z), by the peak-background split: (1 + b(nu) delta_l), floored at 0.
pub fn conditional_dn_dlnm(c: &Cosmology, mass: f64, z: f64, delta_l: f64) -> f64 {
    let d = c.growth(1.0 / (1.0 + z));
    let nu = DELTA_C / (c.sigma_m(mass) * d);
    dn_dlnm(c, mass, z) * (1.0 + st_bias(nu) * delta_l).max(0.0)
}

/// Poisson draw from a keyed uniform: inversion for small means, a rounded
/// normal for large ones (fixed work either way).
pub fn poisson(d: &Draws, i: u64, lambda: f64) -> u64 {
    if lambda <= 0.0 {
        return 0;
    }
    if lambda > 50.0 {
        let x = lambda + m::sqrt(lambda) * d.normal(i);
        return m::round(x.max(0.0)) as u64;
    }
    let u = d.unit(2 * i);
    let mut p = m::exp(-lambda);
    let mut cdf = p;
    let mut k = 0u64;
    while u > cdf && k < 200 {
        k += 1;
        p *= lambda / k as f64;
        cdf += p;
    }
    k
}

/// Radius of the ball a halo's surroundings are read in, Mpc/h: Fakhouri and
/// Ma 2009's own, which their fit is for.
pub const AROUND_MPC_H: f64 = 7.0;

/// A big arrival: a member of the halo's tree (`assembly`) heavy enough
/// against what it fell into.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Merger {
    /// The tree member that fell in.
    pub from: String,
    /// When it fell in.
    pub z: f64,
    /// Universe time, Gyr.
    pub t_gyr: f64,
    /// Mass ratio (smaller over larger).
    pub ratio: f64,
    /// Mass of the two together, solar masses.
    pub mass: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Neighbour {
    pub address: String,
    pub distance_mpc: f64,
    pub bound: bool,
    /// Time until the two meet, Gyr (bound only).
    pub approach_gyr: Option<f64>,
}

impl Neighbour {
    /// `meets_s`: how long until the two meet, for a pair that will.
    pub(crate) fn new(h: &Halo, distance_mpc: f64, meets_s: Option<f64>) -> Self {
        Neighbour {
            address: h.address.clone(),
            distance_mpc,
            bound: meets_s.is_some(),
            approach_gyr: meets_s.map(|s| s.max(0.0) / crate::patch::GYR_S),
        }
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Halo {
    pub address: String,
    /// Mass today, solar masses.
    pub mass: f64,
    /// Comoving position, Mpc.
    pub position: [f64; 3],
    /// What feeds it, and its mass line (GW1).
    pub supply: Supply,
    /// What is known to have fallen in (a fixed halo's).
    #[serde(default, skip_serializing_if = "Past::is_empty")]
    pub past: Past,
    /// Density of its surroundings (`AROUND_MPC_H`) in units of the mean.
    /// None for a reference halo with no place in the web.
    pub around: Option<f64>,
    /// Redshift at which half today's mass was in place.
    pub z_half: f64,
    pub spin: f64,
    /// How fast the black hole of its galaxy grows, in spreads either side of
    /// the middle galaxy's (`galaxy.black_hole_spread`).
    #[serde(default)]
    pub hole: f64,
    pub mergers: Vec<Merger>,
    pub neighbour: Option<Neighbour>,
    /// When it falls into that neighbour, if it does (GW3).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub falls: Option<Fall>,
    /// The catalogued haloes that fall into it, by their keys in this patch,
    /// past and to come.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub took: Vec<Swallowed>,
}

impl Past {
    pub fn is_empty(&self) -> bool {
        self.known().next().is_none() && self.fed_until_z.is_none()
    }

    /// Every galaxy known to have fallen in, or to be falling in.
    pub fn known(&self) -> impl Iterator<Item = &Swallowed> {
        self.swallowed.iter().chain(&self.arriving)
    }
}

impl Halo {
    /// Its mass at a redshift. Its line today holds what it has taken; what
    /// it is still to take joins it at its date.
    // plumbing: a sum.
    pub fn mass_at(&self, z: f64) -> f64 {
        let come = |x: &&Swallowed| x.z < 0.0 && x.z >= z;
        let taken: f64 = self.took.iter().filter(come).map(|x| x.mass_msun).sum();
        let new = self.past.arriving.iter().filter(|x| x.z >= z);
        let new: f64 = new.map(|x| x.mass_msun).sum();
        self.mass * self.supply.share_at(z) + taken + new
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Cell {
    pub address: String,
    pub index: [i64; 3],
    /// Linear overdensity today (smoothed at the cell's scale).
    pub delta_l: f64,
    /// Matter in the cell, solar masses (lognormal density times volume).
    pub mass: f64,
    /// Expected and drawn counts per bin: (log10 M at the bin centre, expected, drawn).
    pub bins: Vec<(f64, f64, u64)>,
    pub haloes: Vec<Halo>,
    /// Mass in catalogued haloes; never above `mass`.
    pub halo_mass: f64,
}

/// Correa et al. 2015 (paper I, MNRAS 450, 1514) eqs. 14, 15 and 20 to 23 (constant 1.8837 from eq. B2): alpha and beta of the
/// McBride form from the power spectrum, for a halo of mass M0 today.
pub fn correa(c: &Cosmology, m0: f64) -> (f64, f64) {
    let lm = m::log10(m0);
    let zf = -0.0064 * lm * lm + 0.0237 * lm + 1.8837;
    let q = 4.137 * m::pow(zf, -0.9476);
    let s0 = c.sigma_m(m0);
    let sq = c.sigma_m(m0 / q);
    let f = 1.0 / m::sqrt((sq * sq - s0 * s0).max(1.0e-6));
    // dD/dz at z = 0 by central difference of D(1/(1+z)).
    let h = 1.0e-3;
    let dd = (c.growth(1.0 / (1.0 + h)) - c.growth(1.0 / (1.0 - h))) / (2.0 * h);
    let alpha = (1.686 * m::sqrt(2.0 / m::PI) * dd + 1.0) * f;
    let beta = -f;
    (alpha, beta)
}

pub struct Haloes<'a> {
    pub cosmo: &'a Cosmology,
    pub web: &'a Web,
    pub params: HaloParams,
    pub seed: Seed,
    pub universe: Address,
}

fn stream(s: &str) -> Stream {
    Stream::new(s).expect("valid stream")
}

/// GZ15 (grand zoom design 6.3 points 6 and 7): a halo's one place at a
/// time, the same at every level. The catalogue keeps where its matter
/// started (`start`, the cell's key); the place is where the web's own
/// Zel'dovich step has carried it by then, the step the web cube takes, and
/// the drift is that step's velocity.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Place {
    /// Comoving Mpc, at the time asked.
    pub position: [f64; 3],
    /// Where its matter started (the catalogue's `position`), comoving Mpc.
    pub start: [f64; 3],
    /// Peculiar velocity, km/s (physical): a H(a) f(a) times the
    /// displacement, f = d ln D / d ln a.
    pub velocity_kms: [f64; 3],
}

impl Haloes<'_> {
    /// GZ15: where a halo is at scale factor `a`, and how it drifts. One
    /// Zel'dovich step on the field smoothed where it is still about linear
    /// (truncated Zel'dovich, as `Web::slice` and the web cube), so a
    /// galaxy sits in the same place in the cube, the cluster map, the sky
    /// and the chain of places. Shortcut (fudge F37d): one linear step for
    /// every halo, with no second-order term and no bound group's own
    /// orbits inside it.
    pub fn place(&self, cache: &mut Cache, h: &Halo, a: f64) -> Place {
        let c = self.cosmo;
        let d = c.growth(a);
        let x = self.carried(cache, h.position, d);
        let k = a * c.p.h0 * c.e(a) * c.growing(a);
        Place {
            position: x,
            start: h.position,
            velocity_kms: [0, 1, 2].map(|i| k * (x[i] - h.position[i])),
        }
    }

    /// Where the web's step has carried what started at `x`, at growth `d`.
    fn carried(&self, cache: &mut Cache, x: [f64; 3], d: f64) -> [f64; 3] {
        let upto = self.web.truncation(d).min(self.web.params.octaves - 1);
        self.web.displaced(cache, x, upto, d)
    }

    /// The octave whose spacing matches the cell (the cell's smoothing scale).
    fn cell_octave(&self) -> u32 {
        let mut j = 0;
        while j + 1 < self.web.params.octaves && self.web.spacing(j + 1) >= self.params.cell_mpc {
            j += 1;
        }
        j
    }

    /// The cell a place is in.
    pub fn cell_index(&self, x: [f64; 3]) -> [i64; 3] {
        x.map(|v| m::floor(v / self.params.cell_mpc) as i64)
    }

    pub fn cell_address(&self, idx: [i64; 3]) -> Address {
        self.universe
            .child_key("cell", &format!("{}.{}.{}", idx[0], idx[1], idx[2]))
            .expect("valid cell key")
    }

    /// The cell's halo catalogue. Pure: the same call gives the same cell on
    /// every device, in any order.
    pub fn cell(&self, idx: [i64; 3]) -> Cell {
        let bins = self.bin_table();
        let cache = &mut Cache::default();
        self.cell_from(cache, idx, &bins, self.params.min_mass, true)
    }

    /// Each mass bin's unconditional abundance and bias today, top bin first
    /// (what `conditional_dn_dlnm` multiplies out per cell; the same numbers,
    /// worked once for a block of cells).
    pub fn bin_table(&self) -> Vec<(f64, f64)> {
        let p = &self.params;
        let c = self.cosmo;
        let nb = m::round(m::log10(p.max_mass / p.min_mass) * f64::from(p.bins_per_dex)) as u32;
        let w = 1.0 / f64::from(p.bins_per_dex);
        let d = c.growth(1.0);
        (0..nb)
            .rev()
            .map(|b| {
                let mm = m::pow(10.0, m::log10(p.min_mass) + (f64::from(b) + 0.5) * w);
                let nu = DELTA_C / (c.sigma_m(mm) * d);
                (dn_dlnm(c, mm, 0.0), st_bias(nu))
            })
            .collect()
    }

    /// The haloes of a cell from `floor` solar masses up, without merger
    /// histories or neighbours: for drawing many cells at once (the web
    /// cube's galaxies). Bins are drawn from the top down and every draw is
    /// keyed by its bin and its halo's number, so these are exactly the
    /// haloes `cell` gives above the floor.
    pub fn cell_above(&self, idx: [i64; 3], bins: &[(f64, f64)], floor: f64) -> Vec<Halo> {
        self.cell_above_with(&mut Cache::default(), idx, bins, floor)
    }

    /// As `cell_above`, for many cells in turn with one cache.
    // plumbing: readies the cache for another cell.
    pub(crate) fn cell_above_with(
        &self,
        cache: &mut Cache,
        idx: [i64; 3],
        bins: &[(f64, f64)],
        floor: f64,
    ) -> Vec<Halo> {
        cache.elsewhere();
        self.cell_from(cache, idx, bins, floor, false).haloes
    }

    /// As `cell_above`, with each halo's mergers and bigger neighbour too:
    /// exactly the haloes `cell` gives above the floor, mergers and
    /// neighbours included (a neighbour is always bigger, so it is above the
    /// floor too). For searches that only want big haloes (GZ12's home).
    pub fn cell_above_full(&self, idx: [i64; 3], bins: &[(f64, f64)], floor: f64) -> Vec<Halo> {
        let mut haloes = self.cell_above(idx, bins, floor);
        let fill = Fill::kept(&self.params.assembly);
        for h in haloes.iter_mut() {
            h.mergers = self.mergers(&fill, h);
        }
        haloes
    }

    fn cell_from(
        &self,
        cache: &mut Cache,
        idx: [i64; 3],
        table: &[(f64, f64)],
        floor: f64,
        full: bool,
    ) -> Cell {
        let p = &self.params;
        let c = self.cosmo;
        let addr = self.cell_address(idx);
        let side = p.cell_mpc;
        let centre = [
            (idx[0] as f64 + 0.5) * side,
            (idx[1] as f64 + 0.5) * side,
            (idx[2] as f64 + 0.5) * side,
        ];
        let j = self.cell_octave();
        let delta_l = self.web.delta0(cache, centre, j);
        let volume = side * side * side;
        let s2 = self.web.variance[j as usize];
        let mass = c.rho_m() * volume * m::exp(delta_l - 0.5 * s2);
        let counts = Draws::new(self.seed, addr.clone(), stream("cosmos.halo.count.v1"));
        // Bins from the top down; the budget is the cell's matter.
        let nb = m::round(m::log10(p.max_mass / p.min_mass) * f64::from(p.bins_per_dex)) as u32;
        let w = 1.0 / f64::from(p.bins_per_dex);
        let mut bins = vec![];
        let mut drawn: Vec<(f64, u64)> = vec![];
        // The halo cell's fixed ones claim first (Slivnyak's theorem: given a
        // halo at a place, the others are drawn as they always were).
        let fixed = p
            .fixed
            .iter()
            .filter(|x| self.cell_index(x.start_mpc) == idx);
        let fixed: Vec<&Fixed> = fixed.collect();
        let mut budget = mass - fixed.iter().map(|x| x.mass_msun).sum::<f64>();
        for (b, (dn, bias)) in (0..nb).rev().zip(table) {
            let lm = m::log10(p.min_mass) + (f64::from(b) + 0.5) * w;
            if !full && m::pow(10.0, lm + 0.5 * w) < floor {
                // Every halo in this bin and those below is under the floor.
                break;
            }
            // conditional_dn_dlnm, from the table.
            let expected = dn * (1.0 + bias * delta_l).max(0.0) * w * m::ln(10.0) * volume;
            let mut n = poisson(&counts, u64::from(b), expected);
            let top = m::pow(10.0, lm + 0.5 * w);
            let fit = (budget / top).max(0.0) as u64;
            n = n.min(fit);
            budget -= n as f64 * top;
            bins.push((lm, expected, n));
            drawn.push((lm, n));
        }
        // Each halo: mass within its bin, place, growth, spin, mergers.
        let within = Draws::new(self.seed, addr.clone(), stream("cosmos.halo.mass.v1"));
        let place = Draws::new(self.seed, addr.clone(), stream("cosmos.halo.place.v1"));
        let grow = Draws::new(self.seed, addr.clone(), stream("cosmos.halo.growth.v1"));
        let r = AROUND_MPC_H / c.h;
        let around = c.sigma_m(4.0 / 3.0 * m::PI * r * r * r * c.rho_m());
        let raise = |cache: &mut Cache,
                     address: Address,
                     mass: f64,
                     start: [f64; 3],
                     (spin, hole): (f64, Option<f64>),
                     past: Past| {
            let supply = match past.fed_until_z {
                Some(z) => Supply::stopped_at(c, self.web, cache, (start, mass), z),
                None => Supply::from_web(c, self.web, cache, start, mass),
            };
            Halo {
                hole: hole.unwrap_or_else(|| self.hole(&address)),
                address: address.to_string(),
                mass,
                position: start,
                supply,
                past,
                around: Some(self.web.density_smoothed(cache, start, around * around)),
                z_half: 0.0,
                spin,
                mergers: vec![],
                neighbour: None,
                falls: None,
                took: vec![],
            }
        };
        let grown = c.growth(1.0);
        let mut haloes = vec![];
        for x in fixed.iter().filter(|x| full || x.mass_msun >= floor) {
            let ha = addr
                .child_key("halo", &x.key)
                .expect("a pack's key, checked");
            let mut start = x.start_mpc;
            let from = |y: &&Fixed| x.seen_from.as_ref() == Some(&y.key);
            if let Some(y) = p.fixed.iter().find(from) {
                let origin = self.carried(cache, y.start_mpc, grown);
                // Half steps: where matter has piled up a whole one overshoots.
                for _ in 0..64 {
                    let now = self.carried(cache, start, grown);
                    for q in 0..3 {
                        let want = x.start_mpc[q] - y.start_mpc[q];
                        start[q] += 0.5 * (want - (now[q] - origin[q]));
                    }
                }
            }
            haloes.push(raise(
                cache,
                ha,
                x.mass_msun,
                start,
                (x.spin, x.hole),
                x.past.clone(),
            ));
        }
        let mut k = 0u64;
        for (lm, n) in drawn {
            for _ in 0..n {
                let mh = m::pow(10.0, lm - 0.5 * w + w * within.unit(k));
                if !full && mh < floor {
                    k += 1;
                    continue;
                }
                let ha = addr.child("halo", k).expect("valid");
                // Position: the highest of a few keyed candidates on the finer octaves.
                let mut best = ([0.0; 3], f64::NEG_INFINITY);
                for q in 0..u64::from(p.position_candidates) {
                    let i = k * 64 + q * 3;
                    let x = [
                        centre[0] + side * (place.unit(i) - 0.5),
                        centre[1] + side * (place.unit(i + 1) - 0.5),
                        centre[2] + side * (place.unit(i + 2) - 0.5),
                    ];
                    let v = self.web.delta0(cache, x, self.web.params.octaves - 1);
                    if v > best.1 {
                        best = (x, v);
                    }
                }
                let spin = p.spin_median * m::exp(p.spin_sigma_ln * grow.normal(4 * k + 1));
                haloes.push(raise(cache, ha, mh, best.0, (spin, None), Past::default()));
                k += 1;
            }
        }
        let at: Vec<[f64; 3]> = haloes
            .iter()
            .map(|h| self.place(cache, h, 1.0).position)
            .collect();
        crate::near::join(c, p.neighbour_mpc, &mut haloes, &at);
        let fill = Fill::kept(&p.assembly);
        for h in &mut haloes {
            h.z_half = half_mass_z(h);
            if full {
                h.mergers = self.mergers(&fill, h);
            }
        }
        // A satellite's matter is in the halo that took it.
        let own = |h: &&Halo| !h.falls.as_ref().is_some_and(|f| f.z >= 0.0);
        let halo_mass = haloes.iter().filter(own).map(|h| h.mass).sum();
        Cell {
            address: addr.to_string(),
            index: idx,
            delta_l,
            mass,
            bins,
            haloes,
            halo_mass,
        }
    }

    /// A halo of mass `mass` today with the median growth history, spin and
    /// black hole, and its own keyed mergers (for reference galaxies and volume sums).
    pub fn median(&self, mass: f64, key: &str) -> Halo {
        let addr = self.universe.child_key("halo", key).expect("valid key");
        Halo {
            hole: 0.0,
            ..self.median_at(mass, &addr)
        }
    }

    /// As `median`, at a given address (a progenitor in an assembly tree),
    /// whose black hole has its own draw.
    pub fn median_at(&self, mass: f64, addr: &Address) -> Halo {
        self.fed_at(mass, Supply::average(self.cosmo, mass), addr)
    }

    /// As `median_at`, fed as told.
    // plumbing: fills the record.
    pub fn fed_at(&self, mass: f64, supply: Supply, addr: &Address) -> Halo {
        let mut h = Halo {
            address: addr.to_string(),
            mass,
            position: [0.0; 3],
            supply,
            past: Past::default(),
            around: None,
            z_half: 0.0,
            spin: self.params.spin_median,
            hole: self.hole(addr),
            mergers: vec![],
            neighbour: None,
            falls: None,
            took: vec![],
        };
        h.z_half = half_mass_z(&h);
        h.mergers = self.mergers(&Fill::kept(&self.params.assembly), &h);
        h
    }

    /// A halo's own draw of how fast its galaxy's black hole grows.
    // plumbing: a keyed draw.
    fn hole(&self, address: &Address) -> f64 {
        let of = stream("cosmos.galaxy.hole.v1");
        Draws::new(self.seed, address.clone(), of).normal(0)
    }

    /// The big arrivals in a halo's tree, first to last.
    fn mergers(&self, fill: &Fill, h: &Halo) -> Vec<Merger> {
        crate::assembly::mergers(self.cosmo, self.seed, h, fill, self.params.major_ratio)
            .expect("a halo's own address")
    }

    /// Record a cell's major mergers as `halo.merger` events (derived; a GM may
    /// add, delete or move one: authored edits win when the cell is read back).
    pub fn record(&self, ch: &mut Chronicle, cell: &Cell) -> Result<Vec<ContentHash>, String> {
        let mut evs: Vec<(UniverseTime, &Halo, &Merger)> = vec![];
        for h in &cell.haloes {
            for mg in &h.mergers {
                let s = m::round(mg.t_gyr * 1.0e9 * YEAR_S) as i64;
                evs.push((UniverseTime::seconds(s), h, mg));
            }
        }
        evs.order_by(|a, b| a.0.cmp(&b.0).then(a.1.address.cmp(&b.1.address)));
        let mut ids = vec![];
        for (at, h, mg) in evs {
            let mut data = BTreeMap::new();
            data.insert("ratio".into(), Value::Float(mg.ratio));
            data.insert("z".into(), Value::Float(mg.z));
            data.insert("mass".into(), Value::Float(mg.mass));
            data.insert(
                "why".into(),
                Value::Text(format!(
                    "a halo of {:.1e} solar masses is made at z = {2:.2} by one swallowing another {1:.0} percent of its mass (counts of Giocoli, Tormen and van den Bosch 2008, more where the web is crowded: Fakhouri and Ma 2009)",
                    mg.mass,
                    mg.ratio * 100.0,
                    mg.z
                )),
            );
            let e = Event::new(EventBody {
                kind: "halo.merger".into(),
                subject: vec![h.address.parse().map_err(|e| format!("{e:?}"))?],
                occurred_at: at,
                activated_at: at,
                recognised_at: ch.next_stamp(),
                causes: vec![],
                payload: Payload {
                    data: Some(Value::Map(data)),
                    ..Default::default()
                },
                evidence: Evidence::Derived,
                publisher: Publisher::new("sse.base-cosmos", "haloes", "1"),
            })
            .map_err(|e| format!("{e:?}"))?;
            ids.push(ch.append(e).map_err(|e| format!("{e:?}"))?);
        }
        Ok(ids)
    }
}

/// Redshift at which the halo had half its present mass (fixed bisection).
pub fn half_mass_z(h: &Halo) -> f64 {
    let (mut lo, mut hi) = (0.0_f64, 20.0_f64);
    if h.mass_at(hi) > 0.5 * h.mass {
        return hi;
    }
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if h.mass_at(mid) > 0.5 * h.mass {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}
