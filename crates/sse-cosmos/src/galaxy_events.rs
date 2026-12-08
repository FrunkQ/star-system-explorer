//! TF3: the supernovae, kilonovae and gamma-ray bursts of a galaxy seen from
//! outside (Galaxies nearby, the cosmic web), from its one-zone history.
//!
//! The home galaxy's events come from the rings and the nested draw (TF2, with
//! place, arm and texture). Every other galaxy has only its history curves
//! (`galaxy.rs`), so its rates are the same blocks on the whole galaxy at once:
//! - core collapse: the rings' `cc_per_mass` times the star formation rate;
//! - type Ia: the rings' `ia_per_mass` times every earlier step's stars through
//!   the rings' own 1/t delay-time weights (from `ia_min_gyr`);
//! - kilonovae: `nsm_per_ia` per type Ia, as the home galaxy's events;
//! - long gamma-ray bursts: `grb_per_msun` per solar mass formed, cut at high
//!   metallicity as the envelope's, divided by the beaming fraction (TF1), so
//!   every burst is drawn with a jet axis and only a few point at home.
//!
//! Events are drawn per galaxy, per kind and per root span (`tree_root_myr`):
//! one keyed Poisson count for the root, split by keyed binomial halves of time
//! down to the window asked, so any window gives the same events.
//! Each event sits in the galaxy's own frame (kpc from its centre, the disc in
//! the x-y plane): an exponential disc of the galaxy's scale length, a gas layer
//! for the young kinds and the thin disc for the old ones; a galaxy without a
//! disc (elliptical, dwarf) holds them in a sphere of that scale.

use crate::envelope::EnvelopeParams;
use crate::events::{EventParams, Kind};
use crate::galaxy::{Galaxy, Morphology};
use crate::rings::RingParams;
use sse_core::math as m;
use sse_core::Draws;

/// A galaxy's event rates at one time, per Myr.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Rates {
    pub core_collapse: f64,
    pub type_ia: f64,
    pub kilonova: f64,
    /// Every long burst, aimed anywhere (already divided by the beaming fraction).
    pub gamma_ray_burst: f64,
}

impl Rates {
    pub fn of(&self, k: Kind) -> f64 {
        match k {
            Kind::CoreCollapse => self.core_collapse,
            Kind::TypeIa => self.type_ia,
            Kind::NeutronStarMerger => self.kilonova,
            Kind::GammaRayBurst => self.gamma_ray_burst,
            _ => 0.0,
        }
    }
}

/// The kinds in draw order (each has its own keyed stream of counts).
pub const KINDS: [Kind; 4] = [
    Kind::CoreCollapse,
    Kind::TypeIa,
    Kind::NeutronStarMerger,
    Kind::GammaRayBurst,
];

fn slot(k: Kind) -> u64 {
    match k {
        Kind::CoreCollapse => 0,
        Kind::TypeIa => 1,
        Kind::NeutronStarMerger => 2,
        Kind::GammaRayBurst => 3,
        _ => 4,
    }
}

/// The settings the rates and places are read from: the home galaxy's own blocks.
pub struct Blocks<'a> {
    pub rings: &'a RingParams,
    pub envelope: &'a EnvelopeParams,
    pub events: &'a EventParams,
}

/// One galaxy's event rates at universe time `t_gyr`. Before its history starts
/// there are none; after it ends (a window in the future) its last state holds.
pub fn rates_at(g: &Galaxy, b: &Blocks, t_gyr: f64) -> Rates {
    let h = &g.history;
    if h.is_empty() || t_gyr < h[0].t_gyr {
        return Rates::default();
    }
    let dt = g.step_gyr.max(1.0e-6);
    // The last step at or before t.
    let k = h.iter().rposition(|s| s.t_gyr <= t_gyr).unwrap_or(0);
    let now = &h[k];
    let per_myr = 1.0e6;
    let cc = b.rings.cc_per_mass * now.sfr * per_myr;
    // Type Ia: the rings' 1/t delay-time weights over every earlier step's stars.
    let rp = b.rings;
    let norm = m::ln(13.8 / rp.ia_min_gyr);
    let mut ia_formed = 0.0;
    for j in 0..=k {
        let a = (j as f64 * dt).max(rp.ia_min_gyr);
        let c = ((j + 1) as f64 * dt).min(13.8);
        if c > a {
            ia_formed += h[k - j].sfr * dt * 1.0e9 * m::ln(c / a) / norm;
        }
    }
    let ia = rp.ia_per_mass * ia_formed / (dt * 1.0e9) * per_myr;
    let e = b.envelope;
    let zrel = (now.z_gas / b.events.galaxy_z_sun).max(0.0);
    let cut = 1.0 + (zrel / e.grb_z_crit) * (zrel / e.grb_z_crit);
    let grb = now.sfr * per_myr * e.grb_per_msun / cut / b.events.grb_beaming_fraction();
    Rates {
        core_collapse: cc,
        type_ia: ia,
        kilonova: b.events.nsm_per_ia * ia,
        gamma_ray_burst: grb,
    }
}

/// One event of another galaxy: its kind, a stable id, its date (universe time,
/// Myr), its place in the galaxy's frame (kpc) and a burst's jet axis (a unit
/// vector in the web's frame: the axes point every way, so no galaxy tilt is needed).
#[derive(Clone, PartialEq, Debug)]
pub struct OuterEvent {
    pub kind: Kind,
    pub id: String,
    pub t_myr: f64,
    pub offset_kpc: [f64; 3],
    pub jet_axis: Option<[f64; 3]>,
}

/// Mix a key and two indices into one draw index below 2^60 (as event_tree's).
fn index(a: u64, b: u64, s: u64) -> u64 {
    let mut z = a
        .wrapping_mul(0x9e37_79b9_7f4a_7c15)
        .wrapping_add(b.wrapping_mul(0xc2b2_ae3d_27d4_eb4f))
        .wrapping_add(s.wrapping_mul(0x1656_67b1_9e37_79f9));
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    (z ^ (z >> 31)) & ((1u64 << 60) - 1)
}

/// The expected count of each kind in [t0, t1) Myr, with each root's rate read
/// at its middle (the rate is held over a root: see the fudge register).
pub fn expected(g: &Galaxy, b: &Blocks, t0: f64, t1: f64) -> Rates {
    let w = b.events.tree_root_myr.max(1.0e-3);
    let mut out = Rates::default();
    if t1 <= t0 {
        return out;
    }
    let mut r = m::floor(t0 / w);
    while r * w < t1 {
        let (a, c) = ((r * w).max(t0), ((r + 1.0) * w).min(t1));
        let x = rates_at(g, b, (r + 0.5) * w / 1000.0);
        let span = c - a;
        out.core_collapse += x.core_collapse * span;
        out.type_ia += x.type_ia * span;
        out.kilonova += x.kilonova * span;
        out.gamma_ray_burst += x.gamma_ray_burst * span;
        r += 1.0;
    }
    out
}

/// Every event of the asked kinds in [t0, t1) Myr. `d` is the galaxy's own draws
/// (keyed by its halo); events outside the window are never placed.
pub fn events(
    g: &Galaxy,
    b: &Blocks,
    d: &Draws,
    kinds: &[Kind],
    t0: f64,
    t1: f64,
) -> Vec<OuterEvent> {
    let p = b.events;
    let w = p.tree_root_myr.max(1.0e-3);
    let mut out = vec![];
    if t1 <= t0 {
        return out;
    }
    let mut r = m::floor(t0 / w);
    while r * w < t1 {
        let rate = rates_at(g, b, (r + 0.5) * w / 1000.0);
        let ri = r.max(0.0) as u64;
        for &k in kinds {
            let s = slot(k);
            let lambda = rate.of(k) * w;
            if lambda <= 0.0 {
                continue;
            }
            let n = crate::haloes::poisson(d, index(ri, s, 1), lambda);
            // Split [r w, (r + 1) w) in halves until a part is small, keeping only
            // parts that meet the window.
            let mut parts = vec![(r * w, (r + 1.0) * w, n, 1u64)];
            while let Some((a, c, n, path)) = parts.pop() {
                if n == 0 || c <= t0 || a >= t1 {
                    continue;
                }
                if (n as f64) > p.tree_space_leaf && c - a > p.tree_min_myr {
                    let left = crate::event_tree::binomial(d, index(ri, s, path << 2), n, 0.5);
                    let mid = 0.5 * (a + c);
                    parts.push((a, mid, left, path << 1));
                    parts.push((mid, c, n - left, (path << 1) | 1));
                    continue;
                }
                for j in 0..n {
                    let q = |x: u64| index(index(ri, s, path), j, 16 + x);
                    let t = a + (c - a) * d.unit(q(0));
                    if t < t0 || t >= t1 {
                        continue;
                    }
                    let offset = place(g, b, k, d, &q);
                    let jet_axis = (k == Kind::GammaRayBurst).then(|| {
                        let cz = 2.0 * d.unit(q(5)) - 1.0;
                        let sz = m::sqrt((1.0 - cz * cz).max(0.0));
                        let az = 2.0 * m::PI * d.unit(q(6));
                        [sz * m::cos(az), sz * m::sin(az), cz]
                    });
                    out.push(OuterEvent {
                        kind: k,
                        id: format!("{ri:x}/{s}/{path:x}/{j}"),
                        t_myr: t,
                        offset_kpc: offset,
                        jet_axis,
                    });
                }
            }
        }
        r += 1.0;
    }
    out.sort_by(|a, b| a.t_myr.total_cmp(&b.t_myr).then_with(|| a.id.cmp(&b.id)));
    out
}

/// A place in the galaxy's frame (kpc): radius from an exponential disc (the
/// sum of two exponentials, r e^(-r/rd)), azimuth uniform, height from the
/// kind's layer (core collapse in the young stars' Gaussian, the rest a
/// two-sided exponential); a sphere of the same scale for a
/// galaxy with no disc.
fn place(g: &Galaxy, b: &Blocks, k: Kind, d: &Draws, q: &dyn Fn(u64) -> u64) -> [f64; 3] {
    let rd = g.now.disc_kpc.max(0.1);
    let u = |x: u64| (1.0 - d.unit(q(x))).max(1.0e-300);
    let r = -rd * (m::ln(u(1)) + m::ln(u(2)));
    let az = 2.0 * m::PI * d.unit(q(3));
    let disc = !matches!(g.morphology, Morphology::Elliptical | Morphology::Dwarf);
    if !disc {
        // A direction uniform on the sphere.
        let cz = 2.0 * d.unit(q(4)) - 1.0;
        let sz = m::sqrt((1.0 - cz * cz).max(0.0));
        return [r * sz * m::cos(az), r * sz * m::sin(az), r * cz];
    }
    let v = d.unit(q(4));
    if k == Kind::CoreCollapse {
        // Young stars' Gaussian layer (the envelope's vertical law at its floor).
        let sd = b.envelope.vertical_sd_pc(0.0);
        let z = crate::event_tree::normal_draw(sd, -8.0 * sd, 8.0 * sd, v) / 1000.0;
        return [r * m::cos(az), r * m::sin(az), z];
    }
    let h_pc = match k {
        Kind::GammaRayBurst => b.envelope.gas_height_pc,
        _ => b.envelope.thin_height_pc,
    };
    let z = if v < 0.5 {
        h_pc * m::ln(2.0 * v.max(1.0e-300))
    } else {
        -h_pc * m::ln((2.0 * (1.0 - v)).max(1.0e-300))
    } / 1000.0;
    [r * m::cos(az), r * m::sin(az), z]
}

/// Whether a direction (any length) lies inside one of a burst's two jets.
pub fn aimed_along(p: &EventParams, axis: [f64; 3], toward: [f64; 3]) -> bool {
    let n = m::sqrt(toward[0] * toward[0] + toward[1] * toward[1] + toward[2] * toward[2]);
    if n <= 0.0 {
        return false;
    }
    let c = (axis[0] * toward[0] + axis[1] * toward[1] + axis[2] * toward[2]) / n;
    c.abs() >= m::cos(p.grb_jet_half_angle_deg * m::PI / 180.0)
}
