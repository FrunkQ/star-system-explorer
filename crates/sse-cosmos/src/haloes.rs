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
use crate::supply::Supply;
use crate::web::{Cache, Web};
use serde::{Deserialize, Serialize};
use sse_chronicle::{Chronicle, Event, EventBody, Evidence, Payload, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::draw::{Draws, Stream};
use sse_core::math as m;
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
    /// Time to first approach on a radial orbit from rest, Gyr (bound only).
    pub approach_gyr: Option<f64>,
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
    /// Density of its surroundings (`AROUND_MPC_H`) in units of the mean.
    /// None for a reference halo with no place in the web.
    pub around: Option<f64>,
    /// Redshift at which half today's mass was in place.
    pub z_half: f64,
    pub spin: f64,
    pub mergers: Vec<Merger>,
    pub neighbour: Option<Neighbour>,
}

impl Halo {
    pub fn mass_at(&self, z: f64) -> f64 {
        self.mass * self.supply.share_at(z)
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
        let upto = self.web.truncation(d).min(self.web.params.octaves - 1);
        let x = self.web.displaced(cache, h.position, upto, d);
        // f = d ln D / d ln a, by a centred step in ln a.
        let e = 1.0e-3;
        let f = (m::ln(c.growth(a * m::exp(e))) - m::ln(c.growth(a * m::exp(-e)))) / (2.0 * e);
        let k = a * c.p.h0 * c.e(a) * f;
        Place {
            position: x,
            start: h.position,
            velocity_kms: [0, 1, 2].map(|i| k * (x[i] - h.position[i])),
        }
    }

    /// The octave whose spacing matches the cell (the cell's smoothing scale).
    fn cell_octave(&self) -> u32 {
        let mut j = 0;
        while j + 1 < self.web.params.octaves && self.web.spacing(j + 1) >= self.params.cell_mpc {
            j += 1;
        }
        j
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
        self.cell_from(idx, &bins, self.params.min_mass, true)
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
        self.cell_from(idx, bins, floor, false).haloes
    }

    /// As `cell_above`, with each halo's mergers and bigger neighbour too:
    /// exactly the haloes `cell` gives above the floor, mergers and
    /// neighbours included (a neighbour is always bigger, so it is above the
    /// floor too). For searches that only want big haloes (GZ12's home).
    pub fn cell_above_full(&self, idx: [i64; 3], bins: &[(f64, f64)], floor: f64) -> Vec<Halo> {
        let mut haloes = self.cell_from(idx, bins, floor, false).haloes;
        let fill = Fill::new(&self.params.assembly);
        for h in haloes.iter_mut() {
            h.mergers = self.mergers(&fill, h);
        }
        self.link_neighbours(&mut haloes);
        haloes
    }

    fn cell_from(&self, idx: [i64; 3], table: &[(f64, f64)], floor: f64, full: bool) -> Cell {
        let p = &self.params;
        let c = self.cosmo;
        let addr = self.cell_address(idx);
        let side = p.cell_mpc;
        let centre = [
            (idx[0] as f64 + 0.5) * side,
            (idx[1] as f64 + 0.5) * side,
            (idx[2] as f64 + 0.5) * side,
        ];
        let mut cache = Cache::default();
        let j = self.cell_octave();
        let delta_l = self.web.delta0(&mut cache, centre, j);
        let volume = side * side * side;
        let s2 = self.web.variance[j as usize];
        let mass = c.rho_m() * volume * m::exp(delta_l - 0.5 * s2);
        let counts = Draws::new(self.seed, addr.clone(), stream("cosmos.halo.count.v1"));
        // Bins from the top down; the budget is the cell's matter.
        let nb = m::round(m::log10(p.max_mass / p.min_mass) * f64::from(p.bins_per_dex)) as u32;
        let w = 1.0 / f64::from(p.bins_per_dex);
        let mut bins = vec![];
        let mut drawn: Vec<(f64, u64)> = vec![];
        let mut budget = mass;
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
        let fill = Fill::new(&p.assembly);
        let r = AROUND_MPC_H / c.h;
        let around = c.sigma_m(4.0 / 3.0 * m::PI * r * r * r * c.rho_m());
        let mut haloes = vec![];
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
                    let v = self.web.delta0(&mut cache, x, self.web.params.octaves - 1);
                    if v > best.1 {
                        best = (x, v);
                    }
                }
                let supply = Supply::from_web(c, self.web, &mut cache, best.0, mh);
                let spin = p.spin_median * m::exp(p.spin_sigma_ln * grow.normal(4 * k + 1));
                let mut h = Halo {
                    address: ha.to_string(),
                    mass: mh,
                    position: best.0,
                    supply,
                    around: Some(
                        self.web
                            .density_smoothed(&mut cache, best.0, around * around),
                    ),
                    z_half: 0.0,
                    spin,
                    mergers: vec![],
                    neighbour: None,
                };
                h.z_half = half_mass_z(&h);
                if full {
                    h.mergers = self.mergers(&fill, &h);
                }
                haloes.push(h);
                k += 1;
            }
        }
        if full {
            self.link_neighbours(&mut haloes);
        }
        let halo_mass = haloes.iter().map(|h| h.mass).sum();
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

    /// A halo of mass `mass` today with the median growth history and spin and
    /// its own keyed mergers (for reference galaxies and volume sums).
    pub fn median(&self, mass: f64, key: &str) -> Halo {
        let addr = self.universe.child_key("halo", key).expect("valid key");
        self.median_at(mass, &addr)
    }

    /// As `median`, at a given address (a progenitor in an assembly tree).
    pub fn median_at(&self, mass: f64, addr: &Address) -> Halo {
        let mut h = Halo {
            address: addr.to_string(),
            mass,
            position: [0.0; 3],
            supply: Supply::average(self.cosmo, mass),
            around: None,
            z_half: 0.0,
            spin: self.params.spin_median,
            mergers: vec![],
            neighbour: None,
        };
        h.z_half = half_mass_z(&h);
        h.mergers = self.mergers(&Fill::new(&self.params.assembly), &h);
        h
    }

    /// The big arrivals in a halo's tree, first to last.
    fn mergers(&self, fill: &Fill, h: &Halo) -> Vec<Merger> {
        crate::assembly::mergers(self.cosmo, self.seed, h, fill, self.params.major_ratio)
            .expect("a halo's own address")
    }

    /// Each halo's nearest more massive halo within the search radius, with a two-body sketch.
    fn link_neighbours(&self, haloes: &mut [Halo]) {
        let r = self.params.neighbour_mpc;
        // G in Mpc (km/s)^2 per solar mass, from GM_sun in force and the parsec.
        let mpc_m = sse_core::sheet::PC * 1.0e6;
        let g_mpc = gm_sun() / mpc_m / 1.0e6;
        let h0 = self.cosmo.p.h0;
        let snapshot: Vec<(String, f64, [f64; 3])> = haloes
            .iter()
            .map(|h| (h.address.clone(), h.mass, h.position))
            .collect();
        for h in haloes.iter_mut() {
            let mut best: Option<(usize, f64)> = None;
            for (k, (_, mm, x)) in snapshot.iter().enumerate() {
                if *mm <= h.mass {
                    continue;
                }
                let d = m::sqrt(
                    (0..3)
                        .map(|i| (x[i] - h.position[i]) * (x[i] - h.position[i]))
                        .sum::<f64>(),
                );
                if d < r && best.is_none_or(|b| d < b.1) {
                    best = Some((k, d));
                }
            }
            if let Some((k, d)) = best {
                // Physical separation today equals comoving (a = 1). Hubble-flow speed against escape speed.
                let mt = h.mass + snapshot[k].1;
                let v_esc2 = 2.0 * g_mpc * mt / d;
                let v_h = h0 * d;
                let bound = v_h * v_h < v_esc2;
                let approach = bound.then(|| {
                    // Radial free fall from rest at d: t = (pi / 2) sqrt(d^3 / (2 G M)).
                    let t_s =
                        0.5 * m::PI * m::sqrt(d * d * d / (2.0 * g_mpc * mt)) * (mpc_m / 1.0e3);
                    t_s / YEAR_S / 1.0e9
                });
                h.neighbour = Some(Neighbour {
                    address: snapshot[k].0.clone(),
                    distance_mpc: d,
                    bound,
                    approach_gyr: approach,
                });
            }
        }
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
        evs.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.address.cmp(&b.1.address)));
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

/// GM_sun in force, m3 s-2: the stack's data sheet inside a kernel call, so an
/// edit reaches the halo links; the shipped sheet outside one (tests, tools).
fn gm_sun() -> f64 {
    static BASE: std::sync::OnceLock<f64> = std::sync::OnceLock::new();
    sse_physics::constant("GM_sun").unwrap_or_else(|| {
        *BASE.get_or_init(|| {
            sse_reference::Reference::base()
                .constant("GM_sun")
                .expect("GM_sun on the shipped sheet")
        })
    })
}
