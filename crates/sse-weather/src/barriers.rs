//! Jets that hold a giant's eddies (track JB, package JB1; design `handover/design/SSE4-jet-barriers-design.md`
//! section 4).
//!
//! - **A jet's step**: each turning point of the eastward wind with latitude is a jet core; the change in absolute
//!   vorticity f + ζ across it, read a quarter of the way to the neighbouring cores on each side, is its step
//!   (`sse.weather.jet_vorticity_step`).
//! - **Whether it holds an eddy**: an eddy whose own core vorticity 2√e u / R is less than the step cannot cross
//!   (`sse.weather.barrier_hold`, Dritschel and McIntyre 2008's threshold of one, smoothed by ten per cent).
//! - **What holding does**: the eddy's stream function is multiplied by 1 − h exp(−((φ − φ_j) / w_j)²) over the
//!   cores in its reach, so on a fully held core it blows no wind across the line (the carrying, `stirred.rs`).
//!
//! The taper is the kinematic form of the threshold, not a solution of the fluid equations: fudge register row
//! "a held jet as a taper on the eddy's stream function".

use crate::conditions::Conditions;
use crate::eddies::Eddy;
use crate::giants::{spin_sign, zonal_vorticity, zonal_wind, GiantLayout, GiantSettings, DEG};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;

/// How far an eddy's winds reach, in its radii (the carrying's `REACH_R`).
const REACH_R: f64 = 3.0;
/// The latitude step the cores are looked for at, degrees.
const CORE_STEP_DEG: f64 = 0.01;
/// The most cores one eddy's winds are held by (the design's "four at most").
const MOST_HOLDS: usize = 4;

/// One jet core: where the eastward wind is fastest or slowest with latitude.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct JetCore {
    pub lat_deg: f64,
    /// Its step in absolute vorticity, s⁻¹ (`sse.weather.jet_vorticity_step`).
    pub step_s: f64,
    /// The taper's width, degrees: a quarter of the way to the neighbouring cores, the mean of the two sides.
    pub width_deg: f64,
    /// The eastward wind on the core, m/s (positive: an eastward jet).
    pub u_m_s: f64,
}

/// A jet core holding one eddy back: the core's index in the giant's list and how fully (`sse.weather.barrier_hold`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EddyHold {
    pub core: u32,
    pub hold: f64,
}

/// A jet's step in absolute vorticity, s⁻¹ (`sse.weather.jet_vorticity_step`).
pub fn jet_vorticity_step(
    spin_rate: f64,
    sine_north: f64,
    sine_south: f64,
    zeta_north: f64,
    zeta_south: f64,
) -> f64 {
    sse_physics::run(
        "sse.weather.jet_vorticity_step",
        &[
            spin_rate,
            sine_north.clamp(-1.0, 1.0),
            sine_south.clamp(-1.0, 1.0),
            zeta_north,
            zeta_south,
        ],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

/// How fully a jet of `step` holds an eddy of peak wind `speed` and width `width_m` (`sse.weather.barrier_hold`).
pub fn barrier_hold(step: f64, speed: f64, width_m: f64) -> f64 {
    sse_physics::run(
        "sse.weather.barrier_hold",
        &[step.max(0.0), speed.max(0.0), width_m.max(0.0)],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

// plumbing: finds where the zonal wind turns, and measures the gap in degrees; the wind is its own block.
/// Every jet core of a giant, south to north: the turning points of its eastward wind with latitude.
pub fn jet_cores(gs: &GiantSettings, c: &Conditions, l: &GiantLayout) -> Vec<JetCore> {
    let a = c.radius_m;
    let n = (180.0 / CORE_STEP_DEG) as i64;
    let lat_of = |k: i64| -90.0 + k as f64 * CORE_STEP_DEG;
    let u: Vec<f64> = (0..=n).map(|k| zonal_wind(gs, l, a, lat_of(k))).collect();
    // A turning point: the wind's slope changes sign (a flat stretch counts once, at its start).
    let mut lats: Vec<f64> = vec![];
    let mut last = 0.0f64;
    for k in 1..n as usize {
        let d = u[k + 1] - u[k];
        let before = u[k] - u[k - 1];
        if before != 0.0 {
            last = before;
        }
        if last != 0.0 && d != 0.0 && (last > 0.0) != (d > 0.0) {
            lats.push(lat_of(k as i64));
        }
    }
    let turn = spin_sign(l);
    let om = c.spin_rate();
    lats.iter()
        .enumerate()
        .map(|(i, &lat)| {
            let south = if i > 0 { lat - lats[i - 1] } else { f64::NAN };
            let north = if i + 1 < lats.len() {
                lats[i + 1] - lat
            } else {
                f64::NAN
            };
            // A quarter of the way to the neighbouring core each side; the outermost cores use their one neighbour.
            let ds = 0.25 * if south.is_nan() { north } else { south };
            let dn = 0.25 * if north.is_nan() { south } else { north };
            let (ds, dn) = (
                if ds.is_nan() { 1.0 } else { ds },
                if dn.is_nan() { 1.0 } else { dn },
            );
            let (pn, ps) = ((lat + dn).min(90.0), (lat - ds).max(-90.0));
            let step = jet_vorticity_step(
                om,
                m::sin(pn / DEG),
                m::sin(ps / DEG),
                turn * zonal_vorticity(gs, l, a, pn),
                turn * zonal_vorticity(gs, l, a, ps),
            );
            JetCore {
                lat_deg: lat,
                step_s: step,
                width_deg: 0.5 * (ds + dn),
                u_m_s: turn * zonal_wind(gs, l, a, lat),
            }
        })
        .collect()
}

/// The cores that hold an eddy back, and how fully: those whose line its winds reach, nearest first, at most four.
pub fn eddy_holds(cores: &[JetCore], e: &Eddy, a_m: f64) -> Vec<EddyHold> {
    let r = 0.5 * e.size_km * 1000.0;
    let reach_deg = REACH_R * r / a_m * DEG;
    let mut near: Vec<(f64, usize)> = cores
        .iter()
        .enumerate()
        .map(|(i, k)| ((k.lat_deg - e.lat_deg).abs(), i))
        .filter(|(d, i)| *d < reach_deg + 2.0 * cores[*i].width_deg)
        .collect();
    near.order_by(|x, y| x.0.total_cmp(&y.0).then(x.1.cmp(&y.1)));
    near.into_iter()
        .take(MOST_HOLDS)
        .filter_map(|(_, i)| {
            let h = barrier_hold(cores[i].step_s, e.strength, e.size_km * 1000.0);
            (h > 0.0).then_some(EddyHold {
                core: i as u32,
                hold: h,
            })
        })
        .collect()
}

// code block: sse.weather.giant_carry
/// The factor a held eddy's stream function takes at `lat`, and its slope northward per metre:
/// Π_j [1 − h_j exp(−((φ − φ_j) / w_j)²)].
pub fn hold_factor(cores: &[JetCore], holds: &[EddyHold], lat: f64, a_m: f64) -> (f64, f64) {
    let (mut b, mut db) = (1.0f64, 0.0f64);
    for x in holds {
        let k = &cores[x.core as usize];
        let z = (lat - k.lat_deg) / k.width_deg;
        let g = x.hold * m::exp(-z * z);
        let f = 1.0 - g;
        // d f / d y = g · 2 z / w, with w in metres.
        let df = g * 2.0 * z / (k.width_deg / DEG * a_m);
        db = db * f + b * df;
        b *= f;
    }
    (b, db)
}

/// A jet core holding a storm's winds in its band (JB8): the core, how fully, and where its line runs past the storm
/// (the core's own latitude, or the storm's rim where the storm has pushed the jet aside).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct StormHold {
    pub core: u32,
    pub hold: f64,
    pub lat_deg: f64,
}

/// The cores that hold a storm's own winds in its band (JB8): the nearest four whose line its winds reach (as an
/// eddy's), each held as an eddy is ([`barrier_hold`] on the storm's peak wind and width). `edge_deg` is how far north
/// and south its outline reaches and `reach_deg` its winds. A core whose taper would reach inside the outline is a jet
/// the storm has pushed aside (a storm wider than its zone): it runs round the storm's rim, so it holds there.
pub fn storm_holds(
    cores: &[JetCore],
    lat_deg: f64,
    strength: f64,
    size_km: f64,
    edge_deg: f64,
    reach_deg: f64,
) -> Vec<StormHold> {
    let mut near: Vec<(f64, usize, f64)> = cores
        .iter()
        .enumerate()
        .map(|(i, k)| {
            let side = if k.lat_deg > lat_deg { 1.0 } else { -1.0 };
            let d = (k.lat_deg - lat_deg).abs().max(edge_deg + k.width_deg);
            (d, i, lat_deg + side * d)
        })
        .filter(|(d, i, _)| *d < reach_deg + 2.0 * cores[*i].width_deg)
        .collect();
    near.order_by(|x, y| x.0.total_cmp(&y.0).then(x.1.cmp(&y.1)));
    near.into_iter()
        .take(MOST_HOLDS)
        .filter_map(|(_, i, at)| {
            let h = barrier_hold(cores[i].step_s, strength, size_km * 1000.0);
            (h > 0.0).then_some(StormHold {
                core: i as u32,
                hold: h,
                lat_deg: at,
            })
        })
        .collect()
}

/// How much of a storm's stream function reaches `lat` (JB8): beyond each line that holds it, it falls to 1 − h over
/// the core's taper width either side of the line (the quintic smoothstep), so a held jet screens the far band.
/// Π_j [1 − h_j S((±(φ − φ_j) / w_j + 1) / 2)], the sign facing away from the storm's centre.
pub fn storm_screen(cores: &[JetCore], holds: &[StormHold], storm_lat: f64, lat: f64) -> f64 {
    let mut f = 1.0f64;
    for x in holds {
        let w = cores[x.core as usize].width_deg;
        let away = if x.lat_deg > storm_lat { 1.0 } else { -1.0 };
        let t = ((away * (lat - x.lat_deg) / w + 1.0) / 2.0).clamp(0.0, 1.0);
        f *= 1.0 - x.hold * t * t * t * (10.0 + t * (6.0 * t - 15.0));
    }
    f
}

#[cfg(test)]
#[path = "barriers_tests.rs"]
mod tests;
