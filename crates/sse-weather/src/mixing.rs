//! How a giant's old cloud is mixed (track JB, package JB3; design `handover/design/SSE4-jet-barriers-design.md`
//! sections 5.2 to 5.4).
//!
//! - **The stir horizon**: cloud older than the time the eddies take to fold a band's width down to a pixel is
//!   stirred finer than the picture shows (`sse.weather.stir_horizon`). The picture follows younger cloud along its
//!   path and reads the rest from the mixed face.
//! - **Ages as they are**: cloud is lost at the rate 1/τ, so the cloud on show is spread in age as e^(−a/τ)/τ; the
//!   picture reads young cloud at a few ages, each weighted by its exact share, and old cloud at e^(−a_h/τ).
//! - **The mixed face**: old cloud's mean P(φ) solves P − τ (1/cos φ) d/dy(cos φ K dP/dy) = S̄(φ), with S̄ the face's
//!   mean round each latitude and K the eddies' spreading rate, cut to nothing on a held jet by the square of JB1's
//!   taper.
//!
//! The spreading rate is `sse.weather.eddy_mixing` per eddy size: a share of its speed times its mixing length (its
//! radius, or less where the band's shear draws it out first), its constant fitted on the kernel's own paths (JB3
//! log; fudge register row "the mixed face's spreading rate"). The doubling time is the eddies' size and speed
//! (`blocks_strain`), within twice the kernel's own paths on Jupiter, Saturn and Neptune.

use crate::barriers::{barrier_hold, jet_cores, JetCore};
use crate::conditions::Conditions;
use crate::eddies::{bands, eddy_power, eddy_speed, middle_width, renewal_s, size_classes};
use crate::giants::{zonal_vorticity, GiantLayout, GiantSettings, DEG};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

const DAY_S: f64 = sse_core::sheet::DAY;
/// Rows of the mixed face's latitude profile, pole to pole.
pub const MIX_ROWS: usize = 512;

/// How a giant's old cloud is mixed, and how far back its picture follows its cloud (weather want `mixing`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MixingProfile {
    /// The giant's radius, m (the length the rows are spread over).
    pub radius_m: f64,
    /// The rows' edges, south to north, degrees (`MIX_ROWS` + 1).
    pub lat_edges_deg: Vec<f64>,
    /// The spreading rate on each edge, m²/s (nought at the poles and on a fully held jet).
    pub k_m2_s: Vec<f64>,
    /// The top deck's renewal time τ, days.
    pub renewal_days: f64,
    /// The age beyond which cloud is stirred finer than a pixel, days (`sse.weather.stir_horizon`).
    pub stir_horizon_days: f64,
    /// The eddies' doubling time from their size and speed, days.
    pub doubling_days: f64,
    /// The spreading rate on each edge with no jet holding, m²/s (the bulk rate a measurement would see).
    pub free_k_m2_s: Vec<f64>,
    /// The young cloud's read ages, days, and each one's share of the cloud on show; the old cloud's share.
    pub read_ages_days: Vec<f64>,
    pub read_weights: Vec<f64>,
    pub old_weight: f64,
}

/// Each of `n` equal slices of [0, a_h]: its middle age and its exact share of e^(−a/τ) / τ; and the share older
/// than a_h. The shares sum to one.
pub fn read_ages(a_h: f64, tau: f64, n: u32) -> (Vec<f64>, Vec<f64>, f64) {
    let n = n.max(1);
    // How much of the cloud made that long ago is still on show.
    let left =
        |age: f64| sse_physics::run("sse.weather.share_left", &[age, tau]).map_or(0.0, |v| v[0]);
    let mut ages = vec![];
    let mut w = vec![];
    for k in 0..n {
        let a0 = a_h * k as f64 / n as f64;
        let a1 = a_h * (k + 1) as f64 / n as f64;
        ages.push(0.5 * (a0 + a1));
        w.push(left(a0) - left(a1));
    }
    (ages, w, left(a_h))
}

/// The eddies' mean strain from their size and speed: each size class's share of the area times its speed over
/// its radius, summed, averaged over the bands by area (the blocks' own estimate, kept as a cross-check), s⁻¹.
pub fn blocks_strain(gs: &GiantSettings, c: &Conditions, l: &GiantLayout) -> f64 {
    let eps = eddy_power(gs, c);
    let bs = bands(l);
    let mut sum = 0.0;
    for b in &bs {
        for [lo, hi] in size_classes(gs, c, b) {
            let mid = middle_width(lo, hi);
            sum += sse_physics::run(
                "sse.weather.eddy_strain",
                &[
                    gs.stirring.eddy_area_share_per_octave,
                    eddy_speed(c, eps, mid),
                    mid,
                ],
            )
            .map_or(0.0, |v| v[0]);
        }
    }
    sum / bs.len().max(1) as f64
}

// plumbing: how many doublings the picture can show, from its pixels.
/// Doublings of length from the mean band width to one pixel of a face `px` wide round the equator.
pub fn doublings(l: &GiantLayout, a_m: f64, px: f64) -> f64 {
    let bs = bands(l);
    let wide = bs.iter().map(|b| b.width_m(a_m)).sum::<f64>() / bs.len().max(1) as f64;
    let pixel = 2.0 * m::PI * a_m / px.max(1.0);
    (m::log2(wide / pixel)).max(0.0)
}

/// The clock's rolling rate for a giant, campaign days per second of screen time (JB6, design 12.4): the turn time
/// of an eddy one deformation radius wide, 2π (L_d/2) / u, averaged over the bands, over `stirring.roll_screen_s`.
pub fn roll_days_per_second(gs: &GiantSettings, c: &Conditions, l: &GiantLayout) -> f64 {
    let eps = eddy_power(gs, c);
    let (mut sum, mut n) = (0.0, 0.0);
    for b in &bands(l) {
        if let Some([lo, _]) = size_classes(gs, c, b).first() {
            let u = eddy_speed(c, eps, *lo);
            if u > 0.0 {
                sum += 2.0 * m::PI * 0.5 * lo / u;
                n += 1.0;
            }
        }
    }
    if n == 0.0 || gs.stirring.roll_screen_s <= 0.0 {
        return 0.0;
    }
    sum / n / DAY_S / gs.stirring.roll_screen_s
}

/// The stir horizon, s (`sse.weather.stir_horizon`).
pub fn stir_horizon(strain: f64, renewal: f64, doublings: f64) -> f64 {
    sse_physics::run(
        "sse.weather.stir_horizon",
        &[strain.max(0.0), renewal.max(0.0), doublings.max(0.0)],
    )
    .map(|v| v[0])
    .unwrap_or(2.0 * renewal)
}

/// One eddy size's spreading rate, m²/s (`sse.weather.eddy_mixing`).
pub fn eddy_mixing(share: f64, speed: f64, width_m: f64, shear: f64, taper: f64) -> f64 {
    sse_physics::run(
        "sse.weather.eddy_mixing",
        &[
            share.max(0.0),
            speed.max(0.0),
            width_m.max(0.0),
            shear.abs(),
            taper.clamp(0.0, 1.0),
        ],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

// code block: sse.weather.giant_mixing
/// The spreading rate at `lat` summed over the eddy sizes of its band, with the jets' hold and without:
/// `(held, free)`, m²/s. Each size is tapered by the cores within four widths, Π_j [1 − h_j exp(−((φ − φ_j)/w_j)²)].
pub fn edge_mixing(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    cores: &[JetCore],
    lat: f64,
) -> (f64, f64) {
    if lat.abs() >= 90.0 {
        return (0.0, 0.0);
    }
    let eps = eddy_power(gs, c);
    let bs = bands(l);
    let Some(b) = bs.iter().find(|b| {
        let (lo, hi) = (
            b.lat_lo_deg.min(b.lat_hi_deg),
            b.lat_lo_deg.max(b.lat_hi_deg),
        );
        lat >= lo && lat <= hi && (b.north == (lat >= 0.0))
    }) else {
        return (0.0, 0.0);
    };
    let shear = zonal_vorticity(gs, l, c.radius_m, lat).abs();
    let share = gs.stirring.eddy_area_share_per_octave;
    let (mut held, mut free) = (0.0, 0.0);
    for [lo, hi] in size_classes(gs, c, b) {
        let w = middle_width(lo, hi);
        let u = eddy_speed(c, eps, w);
        let mut taper = 1.0;
        for core in cores {
            let z = (lat - core.lat_deg) / core.width_deg;
            if z.abs() <= 4.0 {
                taper *= 1.0 - barrier_hold(core.step_s, u, w) * m::exp(-z * z);
            }
        }
        held += eddy_mixing(share, u, w, shear, taper);
        free += eddy_mixing(share, u, w, shear, 1.0);
    }
    (held, free)
}

/// How a giant's old cloud is mixed (its eddies and jets at the conditions given); `None` where its deck has no renewal time.
pub fn mixing_profile(
    gs: &GiantSettings,
    cs: &sse_climate::settings::ClimateSettings,
    c: &Conditions,
    l: &GiantLayout,
) -> Option<MixingProfile> {
    let tau = renewal_s(gs, cs, c, l)?;
    if tau <= 0.0 {
        return None;
    }
    let a = c.radius_m;
    let st = &gs.stirring;
    let strain = blocks_strain(gs, c, l);
    let doubling =
        sse_physics::run("sse.weather.doubling_time", &[strain]).map_or(f64::INFINITY, |v| v[0]);
    let a_h = stir_horizon(strain, tau, doublings(l, a, st.stir_face_px));
    let (ages, weights, old) = read_ages(a_h, tau, st.stir_reads);
    let cores = jet_cores(gs, c, l);
    let lat_edges: Vec<f64> = (0..=MIX_ROWS)
        .map(|i| -90.0 + 180.0 * i as f64 / MIX_ROWS as f64)
        .collect();
    let both: Vec<(f64, f64)> = lat_edges
        .iter()
        .map(|&lat| edge_mixing(gs, c, l, &cores, lat))
        .collect();
    Some(MixingProfile {
        radius_m: a,
        lat_edges_deg: lat_edges,
        k_m2_s: both.iter().map(|x| x.0).collect(),
        free_k_m2_s: both.iter().map(|x| x.1).collect(),
        renewal_days: tau / DAY_S,
        stir_horizon_days: a_h / DAY_S,
        doubling_days: doubling / DAY_S,
        read_ages_days: ages.iter().map(|x| x / DAY_S).collect(),
        read_weights: weights,
        old_weight: old,
    })
}

// plumbing: one tridiagonal solve on the rows; the spreading rate and the renewal time come from their blocks.
/// Rows a haze's sunlight is spread over, pole to pole (a quarter of a degree: a jet's step is a few rows wide).
const HAZE_ROWS: usize = 720;

/// A long-lasting haze's sunlight by latitude once the eddies have spread the haze (`sse.weather.eddy_mixing`) over
/// its particles' life, and the jets that hold eddies have kept it apart (`sse.weather.barrier_hold`): strong eddies
/// even it out within a band, and it steps at a jet they cannot cross, as Saturn's haze does at its polar hexagon
/// (Sanz-Requena et al. 2018). `made` is evenly spaced from pole to pole, as the answer is.
pub fn spread_by_eddies(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    made: &[f64],
    life_s: f64,
) -> Vec<f64> {
    let cores = jet_cores(gs, c, l);
    let edges: Vec<f64> = (0..=HAZE_ROWS)
        .map(|i| -90.0 + 180.0 * i as f64 / HAZE_ROWS as f64)
        .collect();
    let k: Vec<f64> = edges
        .iter()
        .map(|&lat| edge_mixing(gs, c, l, &cores, lat).0)
        .collect();
    let src: Vec<f64> = edges
        .windows(2)
        .map(|w| crate::colourants::sun_at(made, 0.5 * (w[0] + w[1])))
        .collect();
    let rows = spread_rows(&edges, &k, life_s, c.radius_m, &src);
    // Back to points from pole to pole: each edge is the mean of the rows beside it.
    (0..=HAZE_ROWS)
        .map(|i| {
            let (a, b) = (i.saturating_sub(1), i.min(HAZE_ROWS - 1));
            0.5 * (rows[a] + rows[b])
        })
        .collect()
}

/// Old cloud's mean on each row, from the face's mean `src` on each row (south to north, `MIX_ROWS` of them):
/// P − τ (1/cos φ) d/dy(cos φ K dP/dy) = S̄, one tridiagonal solve.
pub fn mixed_rows(p: &MixingProfile, a_m: f64, src: &[f64]) -> Vec<f64> {
    let n = src.len();
    if n == 0 || p.k_m2_s.len() != n + 1 {
        return src.to_vec();
    }
    spread_rows(
        &p.lat_edges_deg,
        &p.k_m2_s,
        p.renewal_days * DAY_S,
        a_m,
        src,
    )
}

// plumbing: one tridiagonal solve on rows between `edges`, each edge with its spreading rate.
fn spread_rows(edges: &[f64], k: &[f64], tau: f64, a_m: f64, src: &[f64]) -> Vec<f64> {
    let n = src.len();
    let dy = m::PI * a_m / n as f64;
    let ce = |i: usize| m::cos(edges[i] / DEG).max(0.0);
    let (mut lo, mut di, mut up) = (vec![0.0; n], vec![0.0; n], vec![0.0; n]);
    for i in 0..n {
        let cc = m::cos(0.5 * (edges[i] + edges[i + 1]) / DEG).max(1e-9);
        let s = ce(i) * k[i] * tau / (cc * dy * dy);
        let nn = ce(i + 1) * k[i + 1] * tau / (cc * dy * dy);
        lo[i] = s;
        up[i] = nn;
        di[i] = 1.0 + s + nn;
    }
    thomas(&lo, &di, &up, src)
}

/// Solve `-lo[j] x[j-1] + di[j] x[j] - up[j] x[j+1] = r[j]` (as the climate's energy balance does).
fn thomas(lo: &[f64], di: &[f64], up: &[f64], r: &[f64]) -> Vec<f64> {
    let n = di.len();
    let mut c = vec![0.0; n];
    let mut d = vec![0.0; n];
    c[0] = -up[0] / di[0];
    d[0] = r[0] / di[0];
    for j in 1..n {
        let den = di[j] + lo[j] * c[j - 1];
        c[j] = -up[j] / den;
        d[j] = (r[j] + lo[j] * d[j - 1]) / den;
    }
    let mut x = vec![0.0; n];
    x[n - 1] = d[n - 1];
    for j in (0..n - 1).rev() {
        x[j] = d[j] - c[j] * x[j + 1];
    }
    x
}

#[cfg(test)]
#[path = "mixing_tests.rs"]
mod tests;
