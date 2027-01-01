//! Remains as places: streams, shells and mixed remains (track GH, package
//! GH4, design section 7.6).
//!
//! Each member of a galaxy's assembly tree that lost stars leaves a
//! **component** in the host: the stars it lost and when, its own spread of
//! ages and metals (its own rings, run once), and their orbits. A component
//! is a density written as a formula, never a set of particles.
//!
//! The stars that left together (`infall::Leaving`) are a **batch**, and one rule lays out every batch (GH4b):
//!
//! ```text
//! satellite's held mass, host's inside -> how far they stray   sse.galaxy.tidal_scale
//! a star's energy offset               -> its own orbit         sse.galaxy.debris_orbit_scale
//! all the offsets                      -> how many on each      sse.galaxy.debris_energy_share
//! time since they left                 -> the strand's width    sse.galaxy.stream_width
//! how far the orbit plunges            -> how sharp its edges   sse.galaxy.stream_depth
//! length, width and room to fill       -> how much has mixed    sse.galaxy.stream_crossings
//! ```
//!
//! A star's orbit is the satellite's own from where it left, made larger and
//! slower or smaller and faster. So the batch strings out along that orbit,
//! round and round. Where the orbit is round that is a **stream**; where it
//! plunges, the strand turns back at a different distance on each lap and its
//! stars pile up there, as nested **shells**. Only the name differs. Once many
//! of a strand's laps pass through every place its stars are **mixed remains**: a
//! smooth cloud between the orbit's nearest and farthest distances, falling
//! off quickly beyond the farthest (Deason et al. 2018,
//! doi:10.3847/2041-8213/aad0ee). At any time the stars still in the
//! satellite, on strands and in the cloud add up to what it brought.
//!
//! The patch envelope adds every component that overlaps a patch
//! (`GalaxyEnvelope::remains_pc3`), and G5 draws a cell's halo stars from
//! them, each with the ages and metals of the galaxy it was born in.

use crate::feed::Member;
use crate::galaxy::{GalaxyParams, GalaxyState};
use crate::infall::{coast, Coast, Host, Leaving, OrbitParams, GYR};
use crate::rings::RingParams;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, Seed};
use sse_physics::Law;
use std::cell::RefCell;
use std::collections::BTreeMap;

/// One time bin of a component's births: the stars its galaxy made then and
/// the gas they were made from.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Birth {
    pub t_gyr: f64,
    /// Stars formed in the bin, solar masses.
    pub stars: f64,
    /// Mean [Fe/H] of the gas they formed from, and its spread over the rings.
    pub feh: f64,
    pub feh_sd: f64,
    pub alpha_fe: f64,
    /// [C+N/alpha] in dex (C/O = 0.55 × 10^this), [r/Fe] and [K-40/Fe].
    pub cn_alpha: f64,
    pub r_fe: f64,
    pub k40_fe: f64,
}

impl Birth {
    /// When the bin's stars formed, in the galaxy's time unit (as `Disc::time`).
    pub fn born(&self) -> f64 {
        self.t_gyr
    }
}

/// A torn satellite's stars in the host.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Component {
    /// The progenitor's address.
    pub from: String,
    pub fell_gyr: f64,
    pub torn_gyr: Option<f64>,
    pub merged_gyr: Option<f64>,
    /// Stars it has lost by now, and their mean metal fraction.
    pub stars_msun: f64,
    pub z: f64,
    /// Nearest and farthest distance of its lost stars' orbits (weighted by
    /// the stars), kpc, and the time those take to go in and out, Gyr.
    pub peri_kpc: f64,
    pub apo_kpc: f64,
    pub period_gyr: f64,
    /// How far its lost stars stray from its orbit (`sse.galaxy.tidal_scale`,
    /// weighted by the stars): a strand's width over its distance as it left.
    pub spread: f64,
    /// +1 turning with the disc, −1 against it.
    pub prograde: f64,
    /// (t, stars lost by t), solar masses.
    #[serde(skip)]
    pub lost: Vec<(f64, f64)>,
    /// Its stars by when they left.
    #[serde(skip)]
    pub batches: Vec<Batch>,
    /// Its galaxy's births before its star formation stopped.
    #[serde(skip)]
    pub births: Vec<Birth>,
}

/// Stars that left a satellite together.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Batch {
    /// Solar masses.
    pub stars: f64,
    /// They leave evenly between these times (seconds after
    /// their satellite fell in).
    pub starts_s: f64,
    pub ends_s: f64,
    /// When their clock starts: the moment the loss was fastest.
    pub leaves_s: f64,
    /// The satellite came apart as they left.
    pub torn: bool,
    /// `sse.galaxy.tidal_scale` as they left.
    pub scale: f64,
    /// The orbit of a star let go with the satellite's own energy.
    pub orbit: Coast,
    /// Where the satellite was between `from_gyr` and `left_gyr`: those that
    /// left first are still beside it.
    pub before: Vec<(f64, [f64; 3])>,
}

impl Batch {
    /// Stars of the batch out `t` seconds after it fell in, solar
    /// masses.
    pub fn out_by(&self, t: f64) -> f64 {
        let span = self.ends_s - self.starts_s;
        if t >= self.ends_s {
            self.stars
        } else if t <= self.starts_s || span <= 0.0 {
            0.0
        } else {
            self.stars * (t - self.starts_s) / span
        }
    }

    /// Orbits over the satellite's own of the half of its stars that lead and
    /// the half that trail, each at the middle of its offsets.
    fn halves(&self, laws: &Laws) -> [f64; 2] {
        [-0.5, 0.5].map(|q| laws.lambda(q * self.reach(), self.scale))
    }

    /// The greatest energy offset either way (`sse.galaxy.debris_energy_share`
    /// is 0 and 1 there).
    fn reach(&self) -> f64 {
        if self.torn {
            1.0
        } else {
            2.0
        }
    }
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Linear in a sorted (t, value) table, flat beyond its ends.
fn at_time(table: &[(f64, f64)], t: f64) -> f64 {
    match table.iter().position(|p| p.0 > t) {
        None => table.last().map_or(0.0, |p| p.1),
        Some(0) => 0.0,
        Some(i) => {
            let (a, b) = (table[i - 1], table[i]);
            let w = if b.0 > a.0 {
                (t - a.0) / (b.0 - a.0)
            } else {
                1.0
            };
            a.1 + w * (b.1 - a.1)
        }
    }
}

impl Component {
    /// Stars lost by time `t`.
    pub fn lost_by(&self, t: f64) -> f64 {
        at_time(&self.lost, t)
    }

    /// The date `since` seconds after it fell in.
    pub fn date(&self, since: f64) -> f64 {
        self.fell_gyr + since / GYR
    }

    /// Seconds from its falling in to the date `t`.
    pub fn since(&self, t: f64) -> f64 {
        (t - self.date(0.0)) * GYR
    }
}

/// Pack settings for the shapes (`provides.other.cosmology.sky.satellites.remains`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct RemainsParams {
    /// The mixed cloud's fall-off beyond its farthest distance, as a share
    /// of that distance.
    pub edge_share: f64,
    /// Rings a member's own galaxy runs with for its births.
    pub member_rings: u32,
    /// Time bins of a component's births.
    pub birth_bins: u32,
    /// Smallest stream width, kpc.
    pub min_width_kpc: f64,
    /// Members whose lost stars are fewer than this are left out, M☉.
    pub min_stars_msun: f64,
}

impl Default for RemainsParams {
    fn default() -> Self {
        RemainsParams {
            edge_share: 0.2,
            member_rings: 4,
            birth_bins: 40,
            min_width_kpc: 0.05,
            min_stars_msun: 1.0e3,
        }
    }
}

/// The laws the strands follow, held for a galaxy's many batches.
struct Laws {
    scale: Law,
    orbit: Law,
    share: Law,
    width: Law,
    depth: Law,
    crossings: Law,
    /// The Sun's mass, kg.
    sun: f64,
}

/// Metres in a kiloparsec.
// plumbing: unit changes.
const M: f64 = 1.0e3 * sse_core::sheet::PC;

impl Laws {
    fn held() -> Laws {
        let law = |id: &str| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        Laws {
            scale: law("sse.galaxy.tidal_scale"),
            orbit: law("sse.galaxy.debris_orbit_scale"),
            share: law("sse.galaxy.debris_energy_share"),
            width: law("sse.galaxy.stream_width"),
            depth: law("sse.galaxy.stream_depth"),
            crossings: law("sse.galaxy.stream_crossings"),
            sun: sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun"),
        }
    }

    /// Width holding the middle 80 percent, kpc, at `r` kpc, `dt` seconds on.
    fn width(&self, s: f64, r: f64, dt: f64, period: f64) -> f64 {
        let w = self.width.run1(&[s, r * M, dt, period]);
        w.unwrap_or_else(|e| panic!("{e}")) / M
    }

    /// A strand's thickness towards the centre over its width, `dt` seconds on.
    fn depth(&self, o: &Coast, dt: f64) -> f64 {
        let near = o.peri_kpc.max(1.0e-3 * o.apo_kpc).max(1.0e-6);
        let ins = [near * M, o.apo_kpc * M, dt, o.period_s];
        self.depth.run1(&ins).unwrap_or_else(|e| panic!("{e}"))
    }

    /// Strands through a place, and the share still on ones told apart.
    fn crossings(&self, b: &Batch, dt: f64) -> (f64, f64) {
        let o = &b.orbit;
        if dt <= 0.0 {
            return (0.0, 1.0);
        }
        let mid = 0.5 * (o.peri_kpc + o.apo_kpc);
        let w = self.width(b.scale, mid, dt, o.period_s);
        let mut out = [0.0; 2];
        let ins = [
            b.scale,
            2.0 * b.reach(),
            dt,
            o.speed * M / GYR,
            w * M,
            o.peri_kpc * M,
            o.apo_kpc * M,
        ];
        self.crossings
            .run_into(&ins, &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        (out[0], out[1])
    }

    /// A star's orbit over its satellite's, for an energy offset.
    fn lambda(&self, q: f64, s: f64) -> f64 {
        self.orbit.run1(&[q, s]).unwrap_or_else(|e| panic!("{e}"))
    }

    /// Share of a batch with less than this energy offset.
    fn below(&self, q: f64, torn: bool) -> f64 {
        let t = f64::from(u8::from(torn));
        self.share.run1(&[q, t]).unwrap_or_else(|e| panic!("{e}"))
    }
}

/// One batch, with its orbit.
fn batch(
    laws: &Laws,
    l: &Leaving,
    stars0: f64,
    (mb, fell): (&Member, f64),
    host: &Host,
    op: &OrbitParams,
) -> Batch {
    let ratio = [l.held_msun, l.host_inside_msun.max(1.0)].map(|x| x * laws.sun);
    let n = 8;
    let before = (0..=n)
        .map(|k| l.starts_s + (l.leaves_s - l.starts_s) * k as f64 / n as f64)
        .filter_map(|s| Some((s, mb.fate.motion_at(fell + s / GYR)?.0)))
        .collect();
    Batch {
        stars: l.share * stars0,
        starts_s: l.starts_s,
        ends_s: l.ends_s,
        leaves_s: l.leaves_s,
        torn: l.torn,
        scale: laws.scale.run1(&ratio).unwrap_or_else(|e| panic!("{e}")),
        orbit: coast(
            host,
            fell + l.leaves_s / GYR,
            (l.pos_kpc, l.vel_kms.map(|c| c * crate::infall::kms())),
            op,
        ),
        before,
    }
}

/// The components of a fed galaxy, from its members and the pull they moved in.
#[allow(clippy::too_many_arguments)]
pub fn components(
    members: &[Member],
    host: &Host,
    gp: &GalaxyParams,
    op: &OrbitParams,
    rings: &RingParams,
    rp: &RemainsParams,
    seed: Seed,
) -> Vec<Component> {
    let laws = Laws::held();
    let mut out = vec![];
    for mb in members {
        let stars0 = mb.galaxy.now.stars;
        let total = stars0 * mb.fate.leaving.iter().map(|l| l.share).sum::<f64>();
        if total < rp.min_stars_msun {
            continue;
        }
        let f = &mb.fate;
        let fell = mb.progenitor.t_infall_gyr;
        let batches: Vec<Batch> = f
            .leaving
            .iter()
            .map(|l| batch(&laws, l, stars0, (mb, fell), host, op))
            .collect();
        let mean = |of: &dyn Fn(&Batch) -> f64| {
            batches.iter().map(|b| b.stars * of(b)).sum::<f64>() / total
        };
        // The stars' own orbits, over the satellite's.
        let wider = |b: &Batch| b.halves(&laws).iter().sum::<f64>() / 2.0;
        let mut lost = vec![(fell, 0.0)];
        let mut sum = 0.0;
        for b in &batches {
            lost.push((fell + b.starts_s / GYR, sum));
            sum += b.stars;
            lost.push((fell + b.ends_s / GYR, sum));
        }
        out.push(Component {
            from: mb.progenitor.address.clone(),
            fell_gyr: fell,
            torn_gyr: f.disrupted_gyr,
            merged_gyr: f.merged_gyr,
            stars_msun: total,
            z: mb.star_metals(),
            peri_kpc: mean(&|b| wider(b) * b.orbit.peri_kpc),
            apo_kpc: mean(&|b| wider(b) * b.orbit.apo_kpc),
            period_gyr: mean(&|b| b.orbit.period_s / GYR),
            spread: mean(&|b| b.scale),
            prograde: f.passes.last().map_or(0.0, |p| p.prograde),
            lost,
            batches,
            births: births_of(mb, gp, rings, rp, seed),
        });
    }
    out
}

/// A satellite still whole for some of its life (UR2b): its orbit's record,
/// its own galaxy's births and its stars' half-light radius, so the host's
/// light can show it where it was at any time while it was bound.
#[derive(Clone, PartialEq, Debug)]
pub struct Satellite {
    /// The progenitor's address.
    pub from: String,
    pub fate: crate::infall::Fate,
    /// Empty for a halo with too few stars to light it (`min_stars_msun`):
    /// only its dark matter is there.
    pub births: Vec<Birth>,
    /// Its whole mass when it fell in, solar masses.
    pub infall_msun: f64,
    /// Half its stars' light lies inside this, kpc (1.68 disc scale lengths,
    /// an exponential disc's half-light radius).
    pub half_kpc: f64,
    /// The axis its own disc turns about, right-handed, in its host's frame.
    pub spin: [f64; 3],
    /// GH6: its own disc and pull as it fell in, for one heavy enough to
    /// throw tails out (`tails`).
    pub own: Option<crate::tails::Own>,
}

impl Satellite {
    /// Where it was and its stars still bound (M☉ formed, scaled by the
    /// share kept), at `t` on the galaxy's clock; none once it is gone.
    pub fn at(&self, t: f64) -> Option<([f64; 3], f64)> {
        self.fate.bound_at(t)
    }

    /// Where it was and the mass still bound to it at `t`, solar masses, dark
    /// and ordinary together; none once it is gone.
    pub fn mass_at(&self, t: f64) -> Option<([f64; 3], f64)> {
        let (at, _) = self.fate.bound_at(t)?;
        Some((at, self.infall_msun * self.fate.bound_mass_at(t)))
    }
}

/// Every member that was a satellite for some of its life, with what the
/// light needs to draw it then.
pub fn satellites(
    members: &[Member],
    gp: &GalaxyParams,
    rings: &RingParams,
    rp: &RemainsParams,
    seed: Seed,
) -> Vec<Satellite> {
    let mut out = vec![];
    for mb in members {
        let f = &mb.fate;
        if f.track.is_empty() {
            continue;
        }
        let mut births = births_of(mb, gp, rings, rp, seed);
        if births.iter().map(|b| b.stars).sum::<f64>() < rp.min_stars_msun {
            births.clear();
        }
        let half_kpc = 1.68 * mb.galaxy.now.disc_kpc.max(0.01);
        out.push(Satellite {
            from: mb.progenitor.address.clone(),
            fate: f.clone(),
            births,
            infall_msun: mb.progenitor.mass_at_infall_msun,
            half_kpc,
            spin: mb.spin,
            own: None,
        });
    }
    out
}

/// A member's births from its own rings (coarse: `member_rings` rings).
fn births_of(
    mb: &Member,
    gp: &GalaxyParams,
    rings: &RingParams,
    rp: &RemainsParams,
    seed: Seed,
) -> Vec<Birth> {
    let stop = mb.ends();
    let addr: Address = match mb.progenitor.address.parse() {
        Ok(a) => a,
        Err(_) => return vec![],
    };
    let p = RingParams {
        rings: rp.member_rings.max(1),
        ..rings.clone()
    };
    let d = crate::rings::evolve(&mb.galaxy, gp, &p, seed, &addr);
    let steps = d.states.first().map_or(0, |s| s.len());
    let t_first = d.time(0);
    let span = (stop - t_first).max(1.0e-3);
    let nb = rp.birth_bins.max(1) as usize;
    let mut bins = vec![Birth::default(); nb];
    let mut sq = vec![0.0; nb];
    for k in 0..steps {
        let t = d.time(k) + 0.5 * d.step_gyr;
        if t > stop {
            break;
        }
        let b = (((t - t_first) / span * nb as f64) as usize).min(nb - 1);
        for (ring, st) in d.rings.iter().zip(&d.states) {
            let made = ring.formed.get(k).copied().unwrap_or(0.0);
            if made <= 0.0 {
                continue;
            }
            let s = &st[k];
            let x = &mut bins[b];
            x.stars += made;
            x.t_gyr += made * t;
            x.feh += made * s.feh;
            x.alpha_fe += made * (s.alpha_h - s.feh);
            x.cn_alpha += made * (s.cn_h - s.alpha_h);
            x.r_fe += made * (s.r_h - s.feh);
            x.k40_fe += made * (s.k40_h - s.feh);
            sq[b] += made * s.feh * s.feh;
        }
    }
    bins.into_iter()
        .zip(sq)
        .filter(|(b, _)| b.stars > 0.0)
        .map(|(mut b, q)| {
            let w = b.stars;
            b.t_gyr /= w;
            b.feh /= w;
            b.alpha_fe /= w;
            b.cn_alpha /= w;
            b.r_fe /= w;
            b.k40_fe /= w;
            b.feh_sd = m::sqrt((q / w - b.feh * b.feh).max(0.0));
            b
        })
        .collect()
}

/// A bead of a strand: a Gaussian stretched along the way to the next bead.
#[derive(Clone, Copy, Debug)]
struct Bead {
    at: [f64; 3],
    /// Covariance, kpc², and its inverse: xx yy zz xy xz yz.
    cov: [f64; 6],
    inv: [f64; 6],
    /// Its density at its centre, M☉/kpc³.
    top: f64,
    stars: f64,
    /// Energy offset of the stars in it: the strand's order, leading end first.
    q: f64,
}

/// Share of the way to the next bead, squared, that a bead is stretched by
/// (variance): neighbours then join with under 2 percent of ripple.
const STRETCH: f64 = 0.25;
/// Beads under one box, and how many spreads out a bead is read.
const BOXED: usize = 8;
const FAR: f64 = 4.0;

impl Bead {
    /// `side` is its spread across, `deep` its spread towards the centre, `d`
    /// the way to the next bead, kpc.
    // plumbing: a Gaussian's covariance, inverse and height.
    fn new(at: [f64; 3], d: [f64; 3], side: f64, deep: f64, stars: f64, q: f64) -> Bead {
        let (s2, k) = (side * side, STRETCH);
        let g = (deep * deep - s2) / dot(at, at).max(1.0e-12);
        let e = |i: usize, j: usize| k * d[i] * d[j] + g * at[i] * at[j];
        let [xx, yy, zz] = [0, 1, 2].map(|i| s2 + e(i, i));
        let (xy, xz, yz) = (e(0, 1), e(0, 2), e(1, 2));
        let (a, b, c) = (yy * zz - yz * yz, xz * yz - xy * zz, xy * yz - yy * xz);
        let det = (xx * a + xy * b + xz * c).max(1.0e-300);
        let inv = [
            a,
            xx * zz - xz * xz,
            xx * yy - xy * xy,
            b,
            c,
            xy * xz - xx * yz,
        ]
        .map(|v| v / det);
        Bead {
            at,
            cov: [xx, yy, zz, xy, xz, yz],
            inv,
            top: stars / (m::pow(2.0 * m::PI, 1.5) * m::sqrt(det)),
            stars,
            q,
        }
    }

    // plumbing: a Gaussian read at a place.
    fn density(&self, x: [f64; 3]) -> f64 {
        let [a, b, c] = [0, 1, 2].map(|k| x[k] - self.at[k]);
        let i = &self.inv;
        let q = i[0] * a * a
            + i[1] * b * b
            + i[2] * c * c
            + 2.0 * (i[3] * a * b + i[4] * a * c + i[5] * b * c);
        if q > FAR * FAR {
            0.0
        } else {
            self.top * m::exp(-0.5 * q)
        }
    }

    /// Its spread towards the host's centre, kpc.
    // plumbing: a covariance along one direction.
    fn deep(&self) -> f64 {
        let ([x, y, z], c) = (self.at, &self.cov);
        let v = c[0] * x * x
            + c[1] * y * y
            + c[2] * z * z
            + 2.0 * (c[3] * x * y + c[4] * x * z + c[5] * y * z);
        m::sqrt(v / dot(self.at, self.at).max(1.0e-12))
    }
}

/// A box round some beads.
#[derive(Clone, Copy, Debug)]
struct Around {
    lo: [f64; 3],
    hi: [f64; 3],
}

impl Around {
    // plumbing: bounding boxes.
    fn of(beads: &[Bead]) -> Around {
        let mut b = Around {
            lo: [f64::INFINITY; 3],
            hi: [f64::NEG_INFINITY; 3],
        };
        for p in beads {
            for j in 0..3 {
                let e = FAR * m::sqrt(p.cov[j]);
                b.lo[j] = b.lo[j].min(p.at[j] - e);
                b.hi[j] = b.hi[j].max(p.at[j] + e);
            }
        }
        b
    }

    fn holds(&self, x: [f64; 3]) -> bool {
        (0..3).all(|j| x[j] >= self.lo[j] && x[j] <= self.hi[j])
    }
}

/// One shape of a component at a time.
#[derive(Clone, Debug)]
enum Piece {
    /// A smooth round cloud: its density on `Cloud`'s steps of distance.
    Mixed(Cloud),
    /// What is left of batch `batch` along its orbit: a stream or shells.
    Strand {
        batch: usize,
        kind: &'static str,
        beads: Vec<Bead>,
        whole: Around,
        boxes: Vec<Around>,
        /// The most each box's beads can come to together, M☉/kpc³.
        most: Vec<f64>,
    },
}

impl Piece {
    fn kind(&self) -> &'static str {
        match self {
            Piece::Mixed(_) => "mixed remains",
            Piece::Strand { kind, .. } => kind,
        }
    }

    fn stars(&self) -> f64 {
        match self {
            Piece::Mixed(c) => c.stars,
            Piece::Strand { beads, .. } => beads.iter().map(|b| b.stars).sum(),
        }
    }
}

/// Mixed stars all round the host: density by distance.
#[derive(Clone, Debug)]
struct Cloud {
    stars: f64,
    /// M☉/kpc³ at `Cloud::r(k)`.
    rho: Vec<f64>,
}

impl Cloud {
    const NEAR: f64 = 0.05;
    /// Steps of e^(1/8) out to about 2,700 kpc.
    const STEPS: usize = 88;
    const EACH: f64 = 0.125;

    fn new() -> Cloud {
        Cloud {
            stars: 0.0,
            rho: vec![0.0; Cloud::STEPS],
        }
    }

    // plumbing: a table's distances.
    fn r(k: f64) -> f64 {
        Cloud::NEAR * m::exp(Cloud::EACH * k)
    }

    /// Add stars mixed between `a` and `b` kpc: as 1/r² there, even inside
    /// `a`, and falling off as e^(−(r − b)/h) beyond `b`, h a share of `b`.
    fn add(&mut self, stars: f64, a: f64, b: f64, edge_share: f64) {
        let a = a.max(Cloud::NEAR);
        let b = b.max(a);
        let h = (edge_share * b).max(1.0e-3);
        let out = (b * b * h + 2.0 * b * h * h + 2.0 * h * h * h) / (b * b);
        let k = stars / (4.0 * m::PI * (a / 3.0 + (b - a) + out));
        self.stars += stars;
        for (i, rho) in self.rho.iter_mut().enumerate() {
            let r = Cloud::r(i as f64);
            *rho += k * if r < a {
                1.0 / (a * a)
            } else if r <= b {
                1.0 / (r * r)
            } else {
                m::exp(-(r - b) / h) / (b * b)
            };
        }
    }

    // plumbing: reading a table, a power law between its steps.
    fn density(&self, r: f64) -> f64 {
        let u = m::ln(r.max(Cloud::NEAR) / Cloud::NEAR) / Cloud::EACH;
        let i = u as usize;
        if i + 1 >= self.rho.len() {
            return 0.0;
        }
        let (p, q) = (self.rho[i], self.rho[i + 1]);
        if q <= 0.0 {
            return 0.0;
        }
        p * m::pow(q / p, u - i as f64)
    }

    /// `n` distances with the same stars between each and the next: the root
    /// mean square distance of each part.
    // plumbing: sums over a table.
    fn parts(&self, n: usize) -> Vec<f64> {
        let shell = |k: usize| {
            let r = Cloud::r(k as f64);
            (r, self.rho[k] * r * r * r)
        };
        let all: f64 = (0..self.rho.len()).map(|k| shell(k).1).sum();
        let (mut sum, mut part, mut sq, mut out) = (0.0, 0.0, 0.0, vec![]);
        for k in 0..self.rho.len() {
            let (r, mass) = shell(k);
            sum += mass;
            part += mass;
            sq += mass * r * r;
            if sum >= all * (out.len() + 1) as f64 / n as f64 * (1.0 - 1.0e-9) {
                out.push(m::sqrt(sq / part));
                (part, sq) = (0.0, 0.0);
            }
        }
        out
    }
}

/// A component's shapes at one time, and which component they belong to.
#[derive(Clone, Debug)]
struct Shapes {
    t_gyr: f64,
    /// Every strand's boxes, faintest first: the most a box can come to, and
    /// the most it and all fainter ones can come to together.
    faintest: Vec<(f64, f64)>,
    pieces: Vec<(usize, Piece)>,
}

impl Shapes {
    fn is_at(&self, t: f64) -> bool {
        self.t_gyr == t
    }

    /// The faintest box to read, when all the fainter ones together may be
    /// left out for up to `spare`.
    // plumbing: a search in a table.
    fn faintest_read(&self, spare: f64) -> f64 {
        let k = self.faintest.partition_point(|f| f.1 <= spare);
        self.faintest.get(k).map_or(f64::INFINITY, |f| f.0)
    }
}

/// The shapes worked out for the last few times (a draw reads one time
/// thousands of times).
#[derive(Debug, Default)]
pub struct Cache {
    at: RefCell<Vec<Shapes>>,
    grids: RefCell<Vec<(u64, u64, std::rc::Rc<ClassGrid>)>>,
    /// The counts' readings of all components together, by what they were
    /// read from (bits): a sky asked for in steps and eighths reads the same
    /// points each time. A pure function of the key, so keeping them changes
    /// no answer.
    read: RefCell<BTreeMap<[u64; 5], f64>>,
}

/// Every strand's beads as numbers in fours, as a shader reads them.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Strands {
    /// Per box: its low corner and a nought, its high corner and a nought, kpc.
    pub boxes: Vec<f32>,
    /// Per bead, eight a box (noughts where a strand's last box has fewer):
    /// its place (kpc) and its density at its centre (M☉/kpc³), then its
    /// inverse covariance (per kpc²): xx yy zz and a nought, xy xz yz and a
    /// nought. A place is out of its reach past `FAR` spreads.
    pub beads: Vec<f32>,
}
/// Readings kept (about 60 bytes each) before they are dropped.
const READ_CAP: usize = 200_000;

/// Each IMF point's luminosity class at each age bin (the count tree's).
pub type ClassGrid = Vec<(f64, f64, Vec<usize>)>;

impl Clone for Cache {
    fn clone(&self) -> Self {
        Cache::default()
    }
}

/// Stars on a strand under this share of all its satellite has lost are not
/// followed there: they join the cloud.
const FAINT: f64 = 0.002;
/// Beads for each lap in and out, and the fewest and most on a strand.
const BEADS: f64 = 16.0;
const FEWEST: f64 = 8.0;
const MOST: f64 = 320.0;

/// `stars` of a batch along its orbit, `dt` seconds after they left and
/// `since` seconds after their satellite fell in.
// plumbing: beads at even steps along the orbit; the physics is in `Laws`.
fn strand(
    laws: &Laws,
    b: &Batch,
    stars: f64,
    dt: f64,
    rp: &RemainsParams,
    since: f64,
) -> Vec<Bead> {
    let (o, q1) = (&b.orbit, b.reach());
    let period = o.period_s;
    let depth = laws.depth(o, dt);
    let bead = |at: [f64; 3], d: [f64; 3], stars: f64, q: f64| {
        let w = laws.width(b.scale, m::sqrt(dot(at, at)), dt, period);
        let side = (w / WIDTH_IN_SPREADS).max(rp.min_width_kpc);
        let deep = (side * depth).max(rp.min_width_kpc);
        Bead::new(at, d, side, deep, stars, q)
    };
    // Time along the orbit of the first and last star; each step of offset
    // is a step of orbit too, however short the time.
    let ahead = dt / laws.lambda(-q1, b.scale);
    let behind = dt / laws.lambda(q1, b.scale);
    let n = m::ceil((BEADS * (ahead - behind) / period).clamp(FEWEST, MOST)) as usize;
    // Before the batch's own moment its first stars are beside the satellite.
    let here = |s: f64| {
        if since >= b.leaves_s {
            o.at(s)
        } else {
            beside(&b.before, since)
        }
    };
    // Offsets at even steps along the orbit, or evenly while all are close.
    let offset = |k: usize| {
        let u = k as f64 / n as f64;
        let even = -q1 + 2.0 * q1 * u;
        if dt <= 0.0 {
            return even;
        }
        let s = ahead + (behind - ahead) * u;
        m::ln(dt / s) / b.scale.max(1.0e-9)
    };
    let place = |q: f64| {
        let lam = laws.lambda(q, b.scale);
        let x = here(dt / lam);
        [lam * x[0], lam * x[1], lam * x[2]]
    };
    let ends: Vec<f64> = (0..=n).map(offset).collect();
    let spots: Vec<[f64; 3]> = ends.iter().map(|q| place(*q)).collect();
    let below: Vec<f64> = ends.iter().map(|q| laws.below(*q, b.torn)).collect();
    let whole = (below[n] - below[0]).max(1.0e-300);
    (0..n)
        .map(|k| {
            let (p, r) = (spots[k], spots[k + 1]);
            let q = 0.5 * (ends[k] + ends[k + 1]);
            let d = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
            let share = (below[k + 1] - below[k]) / whole;
            bead(place(q), d, stars * share, q)
        })
        .collect()
}

/// 10th to 90th percentile width of a Gaussian over its spread.
const WIDTH_IN_SPREADS: f64 = 2.563;

/// Where the satellite was at `t`, from a few kept places.
// plumbing: reading a table.
fn beside(before: &[(f64, [f64; 3])], t: f64) -> [f64; 3] {
    let i = before.partition_point(|p| p.0 <= t);
    match (i.checked_sub(1).and_then(|k| before.get(k)), before.get(i)) {
        (Some(a), Some(b)) => {
            let w = (t - a.0) / (b.0 - a.0);
            [0, 1, 2].map(|j| a.1[j] + w * (b.1[j] - a.1[j]))
        }
        (Some(a), None) | (None, Some(a)) => a.1,
        (None, None) => [0.0; 3],
    }
}

fn shapes(comps: &[Component], op: &OrbitParams, rp: &RemainsParams, t: f64) -> Shapes {
    let laws = Laws::held();
    let mut pieces = vec![];
    for (i, c) in comps.iter().enumerate() {
        let mut cloud = Cloud::new();
        // Too few to follow: taken off every strand, so none comes or goes
        // at a jump.
        let since = c.since(t);
        let faint = rp.min_stars_msun.max(FAINT * c.lost_by(t));
        for (k, b) in c.batches.iter().enumerate() {
            let out = b.out_by(since);
            if out <= 0.0 {
                continue;
            }
            let dt = (since - b.leaves_s).max(0.0);
            let told = laws.crossings(b, dt).1;
            let on = (out * told - faint).max(0.0);
            let o = &b.orbit;
            for lam in b.halves(&laws) {
                let (near, far) = (lam * o.peri_kpc, lam * o.apo_kpc);
                cloud.add(0.5 * (out - on), near, far, rp.edge_share);
            }
            if on <= 0.0 {
                continue;
            }
            let beads = strand(&laws, b, on, dt, rp, since);
            let plunges = o.peri_kpc < op.shell_below * o.apo_kpc;
            pieces.push((
                i,
                Piece::Strand {
                    batch: k,
                    kind: if plunges { "shell" } else { "stream" },
                    whole: Around::of(&beads),
                    boxes: beads.chunks(BOXED).map(Around::of).collect(),
                    most: beads
                        .chunks(BOXED)
                        .map(|c| c.iter().map(|b| b.top).sum())
                        .collect(),
                    beads,
                },
            ));
        }
        if cloud.stars > 0.0 {
            pieces.push((i, Piece::Mixed(cloud)));
        }
    }
    let mut faintest: Vec<(f64, f64)> = pieces
        .iter()
        .flat_map(|(_, p)| match p {
            Piece::Mixed(_) => &[][..],
            Piece::Strand { most, .. } => most,
        })
        .map(|m| (*m, 0.0))
        .collect();
    faintest.order_by(|a, b| a.0.total_cmp(&b.0));
    let mut so_far = 0.0;
    for (most, with_fainter) in &mut faintest {
        so_far += *most;
        *with_fainter = so_far;
    }
    Shapes {
        t_gyr: t,
        faintest,
        pieces,
    }
}

/// What is left of a torn member is called what most of its stars are now.
pub fn name(fed: &mut crate::feed::Fed, comps: &[Component], op: &OrbitParams, rp: &RemainsParams) {
    let now = fed.galaxy.now.t_gyr;
    for mb in fed.members.iter_mut() {
        let comp = comps.iter().find(|c| c.from == mb.progenitor.address);
        if let (crate::infall::TORN, Some(c)) = (mb.fate.ended().1, comp) {
            mb.fate.labels = vec![mostly(c, op, rp, now).to_string()];
        }
    }
}

/// What most of a component's stars out by `t` are: `stream`, `shell` or
/// `mixed remains`.
pub fn mostly(c: &Component, op: &OrbitParams, rp: &RemainsParams, t: f64) -> &'static str {
    let mut held = [("stream", 0.0), ("shell", 0.0), ("mixed remains", 0.0)];
    for (_, p) in shapes(std::slice::from_ref(c), op, rp, t).pieces {
        if let Some(h) = held.iter_mut().find(|h| h.0 == p.kind()) {
            h.1 += p.stars();
        }
    }
    let most = held.iter().max_by(|a, b| a.1.total_cmp(&b.1));
    most.map_or("mixed remains", |h| h.0)
}

/// One soft blob of a component's stars at a time, for the picture (UR2,
/// one render engine design section 5): a centre (kpc, the host's frame,
/// +z along the disc's spin), a covariance (kpc², xx yy zz xy xz yz) and its
/// stars (M☉). The blobs of a piece hold the piece's whole mass.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Blob {
    /// The component's index in the galaxy's list.
    pub component: usize,
    /// `stream`, `shell` or `mixed remains`.
    pub kind: &'static str,
    pub at: [f64; 3],
    pub cov: [f64; 6],
    pub stars: f64,
    /// Which strand of the component it is on: its batch, by when it left.
    /// Its blobs follow one another from the leading end to the trailing one.
    /// None for the mixed cloud.
    pub strand: Option<usize>,
    /// Where it is along the strand: its stars' energy offset, from −2
    /// (leading end) through 0 (the satellite) to 2 (trailing end).
    pub along: f64,
}

/// Every component's shapes at `t` as blobs of light.
// plumbing: geometry; each piece's own density read as a few Gaussians
// holding the same mass.
pub fn blobs(comps: &[Component], op: &OrbitParams, rp: &RemainsParams, t: f64) -> Vec<Blob> {
    let mut out = vec![];
    for (i, p) in shapes(comps, op, rp, t).pieces {
        match p {
            Piece::Strand {
                batch, kind, beads, ..
            } => out.extend(beads.iter().map(|b| Blob {
                component: i,
                kind,
                at: b.at,
                cov: b.cov,
                stars: b.stars,
                strand: Some(batch),
                along: b.q,
            })),
            Piece::Mixed(c) => {
                // Nested round blobs with equal stars, each as wide as its
                // part of the cloud (√3 σ is a round Gaussian's rms).
                let parts = c.parts(6);
                for r in &parts {
                    let s2 = r * r / 3.0;
                    out.push(Blob {
                        component: i,
                        kind: "mixed remains",
                        at: [0.0; 3],
                        cov: [s2, s2, s2, 0.0, 0.0, 0.0],
                        stars: c.stars / parts.len() as f64,
                        strand: None,
                        along: 0.0,
                    });
                }
            }
        }
    }
    out
}

/// One strand for all time, for a picture that plays: what any star on it
/// needs to be placed at any moment. A star keeps its offset `q`; its orbit is
/// the batch's own, `lam` times as large and as slow, so it is at
/// `lam · orbit.at(dt / lam)`.
#[derive(Clone, Debug)]
pub struct Thread<'a> {
    pub component: usize,
    pub strand: usize,
    /// `stream` or `shell`.
    pub kind: &'static str,
    pub batch: &'a Batch,
    /// Offsets from the leading end to the trailing one: `q`, `lam`, and the
    /// share of its stars with less.
    pub stars_by: Vec<[f64; 3]>,
    /// By time since its satellite fell in (seconds): stars on it (M☉), its
    /// spread across over its distance out, and its depth over that spread.
    pub then: Vec<[f64; 4]>,
}

/// Rows of `stars_by`, and of `then` while it leaves and after.
const OFFSETS: usize = 33;
const AGES: usize = 40;

/// The most a straight line between two rows of `then` may miss the stars by,
/// as a share of the most the strand ever held, and how often a gap is halved.
const MISS: f64 = 0.005;
const HALVINGS: usize = 6;

/// `rows` with one more put in the middle of every gap a straight line reads
/// wrongly: a strand can fade in a small part of its life.
// plumbing: a table made as fine as its curve asks.
fn finer(mut rows: Vec<[f64; 4]>, row: &dyn Fn(f64) -> [f64; 4]) -> Vec<[f64; 4]> {
    let most = rows.iter().fold(0.0, |a: f64, r| a.max(r[1]));
    for _ in 0..HALVINGS {
        let mut out: Vec<[f64; 4]> = vec![];
        for r in &rows {
            if let Some(a) = out.last().filter(|a| r[0] - a[0] > 1.0) {
                let mid = row(0.5 * (a[0] + r[0]));
                if (mid[1] - 0.5 * (a[1] + r[1])).abs() > MISS * most {
                    out.push(mid);
                }
            }
            out.push(*r);
        }
        if out.len() == rows.len() {
            break;
        }
        rows = out;
    }
    rows
}

/// Every strand that ever holds more than `over` solar masses, up to `until`
/// on the galaxy's clock.
// plumbing: tabulates the laws `strand` lays beads by.
pub fn threads<'a>(
    comps: &'a [Component],
    op: &OrbitParams,
    rp: &RemainsParams,
    now: &GalaxyState,
    over: f64,
) -> Vec<Thread<'a>> {
    let laws = Laws::held();
    let mut out = vec![];
    for (component, c) in comps.iter().enumerate() {
        let last = c.since(now.t_gyr);
        for (strand, b) in c.batches.iter().enumerate() {
            if b.starts_s >= last {
                continue;
            }
            let row = |since: f64| {
                let dt = (since - b.leaves_s).max(0.0);
                let lost = c.lost_by(c.date(since));
                let faint = rp.min_stars_msun.max(FAINT * lost);
                let on = (b.out_by(since) * laws.crossings(b, dt).1 - faint).max(0.0);
                let w = laws.width(b.scale, 1.0, dt, b.orbit.period_s) / WIDTH_IN_SPREADS;
                [since, on, w, laws.depth(&b.orbit, dt)]
            };
            // Even steps while it leaves, then steps that lengthen with age.
            let end = b.ends_s.min(last);
            let mut then: Vec<[f64; 4]> = (0..=4)
                .map(|k| row(b.starts_s + (end - b.starts_s) * k as f64 / 4.0))
                .collect();
            // Still leaving, or gone only now: nothing comes after.
            let ages = if last > end { AGES } else { 0 };
            for k in 1..=ages {
                let u = k as f64 / AGES as f64;
                let r = row(end + (last - end) * u * u);
                then.push(r);
                if r[1] <= 0.0 {
                    break;
                }
            }
            if then.iter().all(|r| r[1] <= over) {
                continue;
            }
            let then = finer(then, &row);
            let q1 = b.reach();
            let below = |q: f64| laws.below(q, b.torn);
            let (low, whole) = (below(-q1), (below(q1) - below(-q1)).max(1.0e-300));
            let o = &b.orbit;
            out.push(Thread {
                component,
                strand,
                kind: if o.peri_kpc < op.shell_below * o.apo_kpc {
                    "shell"
                } else {
                    "stream"
                },
                batch: b,
                stars_by: (0..OFFSETS)
                    .map(|k| {
                        let q = q1 * (2.0 * k as f64 / (OFFSETS - 1) as f64 - 1.0);
                        [q, laws.lambda(q, b.scale), (below(q) - low) / whole]
                    })
                    .collect(),
                then,
            });
        }
    }
    out
}

/// Where a plunging strand turns back: one shell.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Shell {
    pub component: usize,
    /// The strand it is on.
    pub strand: usize,
    /// Which way it lies from the host's centre (a unit vector).
    pub dir: [f64; 3],
    pub radius_kpc: f64,
    /// Width holding the middle 80 percent of the stars through it.
    pub thick_kpc: f64,
    /// Half its opening angle as seen from the host's centre, degrees.
    pub half_angle_deg: f64,
    /// Stars between the strand's nearest places on either side, M☉.
    pub stars: f64,
}

/// Every shell at `t`: each lap of a plunging strand turns back at its own
/// distance.
// plumbing: finds the turns along strands already laid out.
pub fn shells(comps: &[Component], op: &OrbitParams, rp: &RemainsParams, t: f64) -> Vec<Shell> {
    let mut out = vec![];
    for (i, p) in shapes(comps, op, rp, t).pieces {
        let Piece::Strand {
            batch,
            kind: "shell",
            beads,
            ..
        } = p
        else {
            continue;
        };
        let r: Vec<f64> = beads.iter().map(|b| m::sqrt(dot(b.at, b.at))).collect();
        let n = r.len();
        let lows = (1..n - 1).filter(|&k| r[k] < r[k - 1] && r[k] <= r[k + 1]);
        let mut cuts = vec![0];
        cuts.extend(lows);
        cuts.push(n);
        for w in cuts.windows(2) {
            let lap = w[0]..w[1];
            let Some(top) = lap.clone().max_by(|a, b| r[*a].total_cmp(&r[*b])) else {
                continue;
            };
            // A strand's end still on its way out has not turned back.
            if top == lap.start || top + 1 == lap.end {
                continue;
            }
            let sigma = beads[top].deep();
            // Its cap: the stars within a tenth of the top.
            let dir = beads[top].at.map(|x| x / r[top]);
            let (mut wide, mut held, mut all) = (0.0, 0.0, 0.0);
            for k in lap {
                all += beads[k].stars;
                if r[k] > 0.9 * r[top] {
                    let c = (dot(beads[k].at, dir) / r[k]).clamp(-1.0, 1.0);
                    let a = m::acos(c);
                    wide += beads[k].stars * a * a;
                    held += beads[k].stars;
                }
            }
            // Its own width across, from the rest of the covariance.
            let c = &beads[top].cov;
            let across = (0.5 * (c[0] + c[1] + c[2] - sigma * sigma)).max(0.0);
            let own = m::sqrt(across) / r[top];
            let half = m::sqrt(wide / held.max(1.0e-300) + own * own);
            out.push(Shell {
                component: i,
                strand: batch,
                dir,
                radius_kpc: r[top],
                thick_kpc: WIDTH_IN_SPREADS * sigma,
                half_angle_deg: half * 180.0 / m::PI,
                stars: all,
            });
        }
    }
    out
}

impl Piece {
    /// Solar masses per kpc³ at `x` (kpc).
    fn density(&self, x: [f64; 3]) -> f64 {
        self.density_over(x, 0.0)
    }

    /// The same, leaving out every box of beads that cannot come to `from`.
    // plumbing: a sum with its small terms left out.
    fn density_over(&self, x: [f64; 3], from: f64) -> f64 {
        match self {
            Piece::Mixed(c) => c.density(m::sqrt(dot(x, x))),
            Piece::Strand {
                beads,
                whole,
                boxes,
                most,
                ..
            } => {
                if !whole.holds(x) {
                    return 0.0;
                }
                let near = boxes.iter().zip(most).zip(beads.chunks(BOXED));
                near.filter(|((b, most), _)| **most >= from && b.holds(x))
                    .flat_map(|(_, c)| c)
                    .map(|b| b.density(x))
                    .sum()
            }
        }
    }
}

impl Cache {
    /// The reading kept under `key`, made if it is not there.
    // plumbing: a kept answer.
    pub(crate) fn kept(&self, key: [f64; 5], make: impl FnOnce() -> f64) -> f64 {
        let key = key.map(f64::to_bits);
        if let Some(v) = self.read.borrow().get(&key) {
            return *v;
        }
        let v = make();
        let mut read = self.read.borrow_mut();
        if read.len() >= READ_CAP {
            read.clear();
        }
        read.insert(key, v);
        v
    }

    /// The count tree's class grid for the remains' ages (`oldest`, at
    /// `t_now`), made once.
    pub fn class_grid(
        &self,
        oldest: f64,
        t_now: f64,
        make: impl FnOnce() -> std::rc::Rc<ClassGrid>,
    ) -> std::rc::Rc<ClassGrid> {
        let key = (oldest.to_bits(), t_now.to_bits());
        if let Some(g) = self.grids.borrow().iter().find(|g| (g.0, g.1) == key) {
            return g.2.clone();
        }
        let g = make();
        let mut gs = self.grids.borrow_mut();
        gs.insert(0, (key.0, key.1, g.clone()));
        gs.truncate(4);
        g
    }

    /// Each component's stars per kpc³ at `x` (kpc) at time `t`, in
    /// component order (zeros left out).
    pub fn densities(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        x: [f64; 3],
        t: f64,
    ) -> Vec<(usize, f64)> {
        self.densities_within(comps, op, rp, x, t, 0.0)
    }

    /// The same, short by at most `spare` stars per kpc³ in all: the
    /// faintest beads, which cannot come to it together, are not read.
    // plumbing: the same reading with its small terms left out.
    pub fn densities_within(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        x: [f64; 3],
        t: f64,
        spare: f64,
    ) -> Vec<(usize, f64)> {
        if comps.is_empty() {
            return vec![];
        }
        self.at_time(comps, op, rp, t, |shapes| {
            let from = shapes.faintest_read(spare);
            let mut out: Vec<(usize, f64)> = vec![];
            for (i, p) in &shapes.pieces {
                let d = p.density_over(x, from);
                if d <= 0.0 {
                    continue;
                }
                match out.last_mut() {
                    Some(l) if l.0 == *i => l.1 += d,
                    _ => out.push((*i, d)),
                }
            }
            out
        })
    }

    /// Read the shapes at time `t`, made if they are not kept.
    fn at_time<T>(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        t: f64,
        read: impl FnOnce(&Shapes) -> T,
    ) -> T {
        let mut at = self.at.borrow_mut();
        let k = match at.iter().position(|s| s.is_at(t)) {
            Some(k) => k,
            None => {
                at.insert(0, shapes(comps, op, rp, t));
                at.truncate(4);
                0
            }
        };
        read(&at[k])
    }

    /// All the mixed clouds as one at time `t`, for a picture that takes the
    /// strands apart (`strands`): stars per kpc³ at a distance (kpc) from the
    /// centre, read off one table where `densities` reads one a component.
    pub fn mixed(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        t: f64,
    ) -> impl Fn(f64) -> f64 {
        let all = self.at_time(comps, op, rp, t, |shapes| {
            let mut all = Cloud::new();
            for (_, p) in &shapes.pieces {
                if let Piece::Mixed(c) = p {
                    all.stars += c.stars;
                    all.rho.iter_mut().zip(&c.rho).for_each(|(a, b)| *a += b);
                }
            }
            all
        });
        move |r| all.density(r)
    }

    /// Every strand's beads at time `t`, for a picture to add up itself
    /// (`Strands`), their places counted from `from` (kpc). `mixed` is the rest.
    pub fn strands(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        from: [f64; 3],
        t: f64,
    ) -> Strands {
        let near = |at: [f64; 3]| [0, 1, 2].map(|j| (at[j] - from[j]) as f32);
        self.at_time(comps, op, rp, t, |shapes| {
            let mut out = Strands::default();
            for (_, p) in &shapes.pieces {
                let Piece::Strand { beads, boxes, .. } = p else {
                    continue;
                };
                for (b, held) in boxes.iter().zip(beads.chunks(BOXED)) {
                    for end in [b.lo, b.hi] {
                        out.boxes.extend(near(end));
                        out.boxes.push(0.0);
                    }
                    for b in held {
                        let i = b.inv.map(|x| x as f32);
                        out.beads.extend(near(b.at));
                        out.beads.push(b.top as f32);
                        out.beads.extend([i[0], i[1], i[2], 0.0]);
                        out.beads.extend([i[3], i[4], i[5], 0.0]);
                    }
                    out.beads.resize(out.boxes.len() / 8 * BOXED * 12, 0.0);
                }
            }
            out
        })
    }

    /// Which shape of component `comp` is densest at `x` at `t`: `stream`,
    /// `shell` or `mixed remains`.
    pub fn kind_at(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        x: [f64; 3],
        t: f64,
        comp: usize,
    ) -> &'static str {
        let _ = self.densities(comps, op, rp, x, t);
        let at = self.at.borrow();
        let Some(sh) = at.iter().find(|s| s.is_at(t)) else {
            return "mixed remains";
        };
        let mut held = [("stream", 0.0), ("shell", 0.0), ("mixed remains", 0.0)];
        for (_, p) in sh.pieces.iter().filter(|(i, _)| *i == comp) {
            if let Some(h) = held.iter_mut().find(|h| h.0 == p.kind()) {
                h.1 += p.density(x);
            }
        }
        let most = held.iter().max_by(|a, b| a.1.total_cmp(&b.1));
        most.map_or("mixed remains", |h| h.0)
    }

    /// All components' stars per kpc³ at `x` at `t`.
    pub fn density(
        &self,
        comps: &[Component],
        op: &OrbitParams,
        rp: &RemainsParams,
        x: [f64; 3],
        t: f64,
    ) -> f64 {
        self.densities(comps, op, rp, x, t)
            .iter()
            .map(|d| d.1)
            .sum()
    }
}

/// The mass in each shape, integrated on a grid (tests).
#[cfg(test)]
pub(crate) fn total_on_grid(
    comps: &[Component],
    op: &OrbitParams,
    rp: &RemainsParams,
    t: f64,
    half_kpc: f64,
    n: usize,
) -> f64 {
    let c = Cache::default();
    let h = 2.0 * half_kpc / n as f64;
    let mut s = 0.0;
    for i in 0..n {
        for j in 0..n {
            for k in 0..n {
                let x = [
                    -half_kpc + (i as f64 + 0.5) * h,
                    -half_kpc + (j as f64 + 0.5) * h,
                    -half_kpc + (k as f64 + 0.5) * h,
                ];
                s += c.density(comps, op, rp, x, t);
            }
        }
    }
    s * h * h * h
}
