//! S3: wearing down (surface design section 3, term 6).
//!
//! Runs on the cell grid the relief came from: the plate history's cells on a
//! mobile-lid world, the regime sketch sampled at the same cells otherwise.
//! Each epoch (100 Myr):
//! - depressions are filled by priority-flood, so every land cell drains to the
//!   sea or to a lake and no river runs uphill;
//! - water is routed by steepest descent on the filled surface and
//!   accumulated from each cell's own runoff (W9: the one climate's rain and
//!   snowmelt at the cell's latitude and height, less what evaporates, by
//!   Fu's Budyko curve; none on a dry world);
//! - a cell is glaciated where its snow outlasts the summer (W9's ice
//!   balance at its height), not below a fixed temperature;
//! - valleys are cut by the stream-power rule (incision grows with discharge
//!   and slope; glaciers cut harder), solved implicitly in drainage order;
//! - what is worn off is carried downstream and laid down in lakes and at river
//!   mouths, so eroded and deposited volume balance exactly;
//! - slopes relax by diffusion, wet or dry;
//! - sea level is refitted to the water volume, so shelves flood and drain.
//!
//! On a mobile-lid world the relief is young (S2 already wore old belts down),
//! so only the last `plate_window_myr` is carved; elsewhere the whole history
//! from the magma ocean's end is.

use crate::climate::WorldClimate;
use crate::plates::{sea_level, Grid, PlateHistory};
use crate::sketch::SketchModel;
use crate::{SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::Seed;
use sse_core::order::Order as _;
use sse_core::{math as m, sphere};
use std::collections::BTreeSet;

pub const WEAR_VERSION: &str = "surface-wear-v1";

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WearSettings {
    pub epoch_myr: f64,
    pub plate_window_myr: f64,
    pub k_stream: f64,
    pub m: f64,
    pub glacial_factor: f64,
    /// A world wet only in the past rains at least this warm while wet, K.
    pub wet_floor_k: f64,
    /// WORKAROUND (docs/fudges.md, `grid_factor`): slopes relax at this many
    /// times the ground's own creep (creep.rs), standing in for the
    /// hillslopes, slides and small channels inside a cell tens of km across.
    /// 200 keeps wet ground under 1 bar at the 10 m²/yr the wear was
    /// calibrated with; airless ground relaxes about 10,000 times slower. To
    /// improve: a sub-grid hillslope model, or a rate that scales with cell
    /// size fitted to relief spectra; no derivation from cell size was found.
    pub grid_factor: f64,
    pub river_area_cells: f64,
    /// Dunes where Lancaster's mobility (W9 `sse.wind.saltation`) is at least this.
    pub dune_activity: f64,
    pub dune_slope: f64,
    pub fill_epsilon_m: f64,
    /// Sediment reaching the sea builds out a shelf to this depth below sea
    /// level, then spills to deeper water (the mean shelf break, about 130 m;
    /// Kennett 1982, Marine Geology).
    #[serde(default = "shelf_depth")]
    pub shelf_depth_m: f64,
}

fn shelf_depth() -> f64 {
    130.0
}

/// When the world had surface water, and how much.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WaterHistory {
    /// Gyr since the world formed.
    pub wet_from_gyr: f64,
    pub wet_until_gyr: f64,
    /// Earth oceans while wet.
    pub oceans: f64,
    pub pressure_bar: f64,
}

impl WaterHistory {
    /// Wet for its whole life with today's water (the default reading of a body).
    pub fn steady(oceans: f64, pressure_bar: f64, age_gyr: f64) -> Self {
        WaterHistory {
            wet_from_gyr: 0.0,
            wet_until_gyr: if oceans > 0.0 { age_gyr } else { 0.0 },
            oceans,
            pressure_bar,
        }
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WearEpoch {
    pub t_myr: f64,
    pub wet: bool,
    /// Metres on the raw datum; None without surface water.
    pub sea_level_m: Option<f64>,
    pub eroded_m3: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Wear {
    pub n: u32,
    pub epoch_myr: f64,
    /// Final heights, metres from the datum (sea level when there is a sea).
    pub heights: Vec<f64>,
    pub sea_level_raw_m: Option<f64>,
    /// Downstream cell (itself at an outlet).
    pub receiver: Vec<u32>,
    pub area_m2: Vec<f64>,
    /// m³/yr in the last wet epoch.
    pub discharge: Vec<f64>,
    /// Length of the longest stream above the cell, metres.
    pub stream_m: Vec<f64>,
    pub river: Vec<bool>,
    pub lake: Vec<bool>,
    /// In a filled depression (a lake when wet, a dry basin otherwise).
    pub pit: Vec<bool>,
    /// PQ17: each cell's filled (spill) level, metres from the datum: a
    /// lake's water stands at it, so its shore is where the ground rises
    /// through it. Equal to the height outside depressions.
    #[serde(default)]
    pub level_m: Vec<f64>,
    pub incision_m: Vec<f64>,
    /// Sediment still lying where it was laid by the epoch, metres: rivers
    /// and creep strip it before they cut the rock beneath.
    pub sediment_m: Vec<f64>,
    pub glaciated: Vec<bool>,
    pub dunes: Vec<bool>,
    /// W9: each land cell's water in the last epoch (m of liquid a year):
    /// runoff, snow and the ice balance, and its dune activity (0 to 1).
    #[serde(default)]
    pub runoff_m_yr: Vec<f64>,
    #[serde(default)]
    pub snow_m_yr: Vec<f64>,
    #[serde(default)]
    pub ice_balance_m_yr: Vec<f64>,
    #[serde(default)]
    pub dune_activity: Vec<f64>,
    /// The climate zones of the land (W9's labels from the climate pack's
    /// area rules, one code a cell) and its climate extremes, read off the
    /// same water and temperatures; nothing reads them back into physics.
    #[serde(default)]
    pub climate_map: crate::climate_map::ClimateMap,
    /// W9 part 2: the share of the ice-age cycle each cell lay under growing
    /// ice in the last wet epoch, and its glacial advances per million years
    /// (moraines for S10), when the world has an orbit history.
    #[serde(default)]
    pub ice_share: Vec<f64>,
    #[serde(default)]
    pub glacial_advances_per_myr: Vec<f64>,
    pub eroded_m3: f64,
    pub deposited_m3: f64,
    pub epochs: Vec<WearEpoch>,
}

fn key(h: f64) -> u64 {
    let b = h.to_bits();
    if b >> 63 == 1 {
        !b
    } else {
        b | (1 << 63)
    }
}

struct Net {
    filled: Vec<f64>,
    receiver: Vec<usize>,
    /// Cells in ascending filled height (outlets first).
    order: Vec<usize>,
}

/// Priority-flood fill and steepest-descent receivers on the filled surface.
fn route(g: &Grid, nb: &[[usize; 4]], h: &[f64], sea: Option<f64>, eps: f64) -> Net {
    let nc = h.len();
    let mut filled = h.to_vec();
    let mut done = vec![false; nc];
    let mut open: BTreeSet<(u64, usize)> = BTreeSet::new();
    let mut outlet = vec![false; nc];
    if let Some(sl) = sea {
        for (o, x) in outlet.iter_mut().zip(h) {
            *o = *x < sl;
        }
    }
    if !outlet.iter().any(|x| *x) {
        // No sea: the lowest cell is the one closed basin's floor.
        let low = (0..nc)
            .min_by(|&a, &b| h[a].total_cmp(&h[b]).then(a.cmp(&b)))
            .expect("cells");
        outlet[low] = true;
    }
    for c in 0..nc {
        if outlet[c] {
            done[c] = true;
            open.insert((key(filled[c]), c));
        }
    }
    let mut order = Vec::with_capacity(nc);
    while let Some(&(k, c)) = open.iter().next() {
        open.remove(&(k, c));
        order.push(c);
        for &x in &nb[c] {
            if !done[x] {
                done[x] = true;
                filled[x] = filled[x].max(filled[c] + eps);
                open.insert((key(filled[x]), x));
            }
        }
    }
    let _ = g;
    let mut receiver: Vec<usize> = (0..nc).collect();
    for c in 0..nc {
        if outlet[c] {
            continue;
        }
        let mut best = c;
        let mut drop = 0.0;
        for &x in &nb[c] {
            let d = filled[c] - filled[x];
            if d > drop || (d == drop && d > 0.0 && x < best) {
                drop = d;
                best = x;
            }
        }
        receiver[c] = best;
    }
    // Ascending filled height, ties by flood order (which is consistent with it).
    let mut rank = vec![0usize; nc];
    for (i, c) in order.iter().enumerate() {
        rank[*c] = i;
    }
    let mut asc: Vec<usize> = (0..nc).collect();
    asc.order_by(|&a, &b| filled[a].total_cmp(&filled[b]).then(rank[a].cmp(&rank[b])));
    Net {
        filled,
        receiver,
        order: asc,
    }
}

const RHO_ROCK: f64 = sse_core::sheet::mixture_density::CRUST_ROCK;
const RHO_SEDIMENT: f64 = sse_core::sheet::mixture_density::SEDIMENT;
const RHO_MANTLE: f64 = sse_core::sheet::mixture_density::MANTLE_ROCK;

/// How fully the lithosphere answers a load the size of the wearing grid's
/// features (two cells), 0 to 1: Airy isostasy filtered by flexure,
/// C = 1 / (1 + D k⁴ / (ρ_m g)), with D = E Te³ / 12(1 − ν²) and the
/// elastic thickness Te from today's heat flow (Turcotte and Schubert 2014,
/// Geodynamics, 3.17). Earth's continents come out about three quarters
/// compensated at that size; Mars's thick, cold lid barely at all.
pub fn compensation(env: &SurfaceEnvelope, cells: usize) -> f64 {
    let q = env
        .timeline
        .last()
        .map(|x| x.heat_flow_w_m2[1])
        .unwrap_or(0.0);
    let cell = sphere::cell_side(env.reference_radius_m.max(1.0), cells);
    let x = [q, env.t_surface_now_k, cell, RHO_MANTLE, env.gravity_m_s2];
    crate::laws::run("sse.landform.flexure_support", &x)
}

/// What rivers bring to the sea builds a shelf: each mouth's load fills the
/// sea floor up to `top` (the shelf break below sea level), nearest cells
/// first through the sea, and spreads on until it is laid. Nothing is lost:
/// a load that fills its whole sea to the shelf stays at the mouth.
fn shelf_out(
    nb: &[[usize; 4]],
    h: &[f64],
    sea_level: f64,
    top: f64,
    area: f64,
    flux: &[f64],
    put: &mut [f64],
) {
    let nc = h.len();
    let mut mark = vec![usize::MAX; nc];
    for mouth in 0..nc {
        let mut rest = flux[mouth];
        if rest <= 0.0 || h[mouth] >= sea_level {
            continue;
        }
        // Breadth first through the sea from the mouth.
        let mut queue = std::collections::VecDeque::from([mouth]);
        mark[mouth] = mouth;
        while let Some(c) = queue.pop_front() {
            let room = ((top - h[c]) * area - put[c]).max(0.0);
            let d = rest.min(room);
            put[c] += d;
            rest -= d;
            if rest <= 0.0 {
                break;
            }
            for &x in &nb[c] {
                if mark[x] != mouth && h[x] + put[x] / area < sea_level {
                    mark[x] = mouth;
                    queue.push_back(x);
                }
            }
        }
        if rest > 0.0 {
            put[mouth] += rest;
        }
    }
}

/// Heights on a cell grid for wearing: the plate history's when its plates
/// moved, else the regime sketch sampled at the same cells (raw datum).
pub fn base_heights(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    seed: &Seed,
    plates: &PlateHistory,
) -> Vec<f64> {
    if plates.steps > 0 {
        crate::plates::cell_heights(s, plates, env.gravity_m_s2)
    } else {
        let regime = env
            .timeline
            .iter()
            .find(|x| {
                plates.epoch_myr / 1000.0 >= x.from_gyr && plates.epoch_myr / 1000.0 <= x.to_gyr
            })
            .map(|x| x.regime.clone())
            .unwrap_or_else(|| env.regime_now.clone());
        let model = SketchModel::new(s, env, &regime, seed);
        Grid::new(plates.n)
            .dirs
            .iter()
            .map(|d| model.at(*d).height_m)
            .collect()
    }
}

/// What one epoch's slope relaxation cost: its steps and edge sweeps (the
/// work, for the tests that keep small bodies fast).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Relaxed {
    pub steps: u32,
    pub sweeps: u64,
}

/// Explicit diffusion steps allowed per epoch before the implicit solve
/// takes over. A body's cells shrink with its radius and the explicit
/// scheme's stable step with the square of a cell, so a small moon would need
/// tens of thousands of steps an epoch (Phobos about 70,000: minutes per
/// surface). Past this many, every mode the grid can hold that the steps
/// would resolve has long since decayed, and backward Euler (stable at any
/// step) gives the same surface within the tolerance the wear tests state.
pub const EXPLICIT_STEPS_MAX: u32 = 64;
/// Backward Euler steps per epoch when the implicit solve is used: the body's
/// longest-lived modes decay within about half a per cent of the exact rate
/// at this split (backward Euler damps a mode by 1 / (1 + x / 32)^32 for
/// e^-x).
pub const IMPLICIT_STEPS: u32 = 32;

/// Relax the heights by linear slope diffusion of diffusivity `kappa`
/// (m^2/yr) over an epoch of `dt` years: explicit steps while they are few
/// (exactly as before), the implicit solve otherwise. `on_step` is handed
/// each step's change of height, in order, for the cover to follow.
pub fn relax_slopes(
    h: &mut [f64],
    edges: &BTreeSet<(usize, usize)>,
    lens: &[f64],
    kappa: f64,
    dt: f64,
    on_step: &mut dyn FnMut(&[f64]),
) -> Relaxed {
    let lmin = lens.iter().copied().fold(f64::INFINITY, f64::min);
    let sub = m::ceil(dt * kappa / (lmin * lmin) / 0.2).max(1.0) as u32;
    if sub <= EXPLICIT_STEPS_MAX {
        relax_explicit(h, edges, lens, kappa, dt, sub, on_step)
    } else {
        relax_implicit(h, edges, lens, kappa * dt, IMPLICIT_STEPS, on_step)
    }
}

/// `sub` explicit (forward Euler) steps over `dt` years: exactly conserving, stable while
/// each step is under a fifth of a cell's diffusion time.
pub fn relax_explicit(
    h: &mut [f64],
    edges: &BTreeSet<(usize, usize)>,
    lens: &[f64],
    kappa: f64,
    dt: f64,
    sub: u32,
    on_step: &mut dyn FnMut(&[f64]),
) -> Relaxed {
    let ds = dt / sub as f64;
    for _ in 0..sub {
        let mut dh = vec![0.0; h.len()];
        for (&(a, b), l) in edges.iter().zip(lens) {
            let f = ds * kappa * (h[b] - h[a]) / (l * l);
            dh[a] += f;
            dh[b] -= f;
        }
        for (x, d) in h.iter_mut().zip(&dh) {
            *x += d;
        }
        on_step(&dh);
    }
    Relaxed {
        steps: sub,
        sweeps: sub as u64,
    }
}

/// `steps` backward Euler steps over `kt` (diffusivity times time, m^2), each (I + ds L) h' = h solved by conjugate
/// gradients with a diagonal preconditioner (the matrix is symmetric and
/// positive definite; the solve conserves the total height like the explicit
/// one, since every row of L sums to zero). Its cost grows only as the square
/// root of the explicit step count.
pub fn relax_implicit(
    h: &mut [f64],
    edges: &BTreeSet<(usize, usize)>,
    lens: &[f64],
    kt: f64,
    steps: u32,
    on_step: &mut dyn FnMut(&[f64]),
) -> Relaxed {
    let n = h.len();
    let mut sweeps = 0u64;
    let ds = kt / steps.max(1) as f64;
    let wts: Vec<f64> = lens.iter().map(|l| ds / (l * l)).collect();
    let mut diag = vec![1.0; n];
    for (&(a, b), w) in edges.iter().zip(&wts) {
        diag[a] += w;
        diag[b] += w;
    }
    let apply = |x: &[f64], y: &mut [f64]| {
        y.copy_from_slice(x);
        for (&(a, b), w) in edges.iter().zip(&wts) {
            let f = w * (x[a] - x[b]);
            y[a] += f;
            y[b] -= f;
        }
    };
    let dot = |x: &[f64], y: &[f64]| x.iter().zip(y).map(|(a, b)| a * b).sum::<f64>();
    let mut dh = vec![0.0; n];
    let (mut r, mut z, mut p, mut q) = (vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n]);
    for _ in 0..steps.max(1) {
        let b = h.to_vec();
        // Start from the old heights: r = b - A h.
        apply(h, &mut q);
        sweeps += 1;
        for i in 0..n {
            r[i] = b[i] - q[i];
            z[i] = r[i] / diag[i];
            p[i] = z[i];
        }
        let bb = dot(&b, &b).max(1e-300);
        let mut rz = dot(&r, &z);
        for _ in 0..4 * n.max(16) {
            if dot(&r, &r) <= 1e-24 * bb {
                break;
            }
            apply(&p, &mut q);
            sweeps += 1;
            let pq = dot(&p, &q);
            if pq <= 0.0 {
                break;
            }
            let alpha = rz / pq;
            for i in 0..n {
                h[i] += alpha * p[i];
                r[i] -= alpha * q[i];
                z[i] = r[i] / diag[i];
            }
            let rz2 = dot(&r, &z);
            let beta = rz2 / rz;
            rz = rz2;
            for i in 0..n {
                p[i] = z[i] + beta * p[i];
            }
        }
        for i in 0..n {
            dh[i] = h[i] - b[i];
        }
        on_step(&dh);
    }
    Relaxed {
        steps: steps.max(1),
        sweeps,
    }
}

/// Wear a cell grid of heights from `from_myr` to `to_myr` (Myr since the
/// world formed), raining the wet epochs' climate.
#[allow(clippy::too_many_arguments)]
pub fn wear(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    n: u32,
    heights0: &[f64],
    water: &WaterHistory,
    climate: &WorldClimate,
    from_myr: f64,
    to_myr: f64,
    steady: bool,
) -> Wear {
    let w = &s.wear;
    let g = Grid::new(n);
    let nc = g.len();
    let r = env.reference_radius_m.max(1.0);
    let area = 4.0 * m::PI * r * r / nc as f64;
    let nb: Vec<[usize; 4]> = (0..nc).map(|c| g.neighbours(c)).collect();
    // Symmetric edge list for diffusion (exactly conserving).
    let mut edges: BTreeSet<(usize, usize)> = BTreeSet::new();
    for (c, list) in nb.iter().enumerate() {
        for &x in list {
            if x != c {
                edges.insert((c.min(x), c.max(x)));
            }
        }
    }
    let dist = |a: usize, b: usize| {
        let (p, q) = (g.dirs[a], g.dirs[b]);
        let d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
        (m::sqrt(sphere::dot(d, d)) * r).max(1.0)
    };
    let lat_deg: Vec<f64> = g
        .dirs
        .iter()
        .map(|d| sphere::latitude(*d) * 180.0 / m::PI)
        .collect();
    // W9: the one climate's water at each cell's latitude and height, and
    // the share of its band's rain that reaches it (RN1).
    let supply = |h: &[f64], sl: Option<f64>| -> Vec<sse_climate::water::WaterSupply> {
        let above: Vec<f64> = h.iter().map(|x| x - sl.unwrap_or(0.0)).collect();
        let land: Vec<bool> = above.iter().map(|x| sl.is_none() || *x >= 0.0).collect();
        let share = crate::rain::on_cells(s, climate, r, &g, &above, &land);
        (0..nc)
            .map(|c| climate.water_with(&s.climate, lat_deg[c], above[c], share[c]))
            .collect()
    };
    let mut cell_water: Vec<sse_climate::water::WaterSupply> = vec![Default::default(); nc];
    let comp = compensation(env, g.len());
    let cutting = crate::laws::held("sse.landform.river_cutting");
    let mut cut_by = vec![0.0; nc];
    let mut h = heights0.to_vec();
    let mut eroded_total = 0.0;
    let mut deposited = vec![0.0; nc];
    // Sediment still lying where it was laid: later erosion strips it first.
    let mut standing = vec![0.0; nc];
    let mut epochs = vec![];
    let mut last_q = vec![0.0; nc];
    let mut glaciated = vec![false; nc];
    let mut ice_share = vec![0.0; nc];
    let mut advances = vec![0.0; nc];
    let span = (to_myr - from_myr).max(0.0);
    let steps = m::ceil(span / w.epoch_myr.max(1.0)).max(0.0) as u32;
    let dt_myr = if steps > 0 { span / steps as f64 } else { 0.0 };
    let mut net = route(&g, &nb, &h, None, w.fill_epsilon_m);
    let mut sl_now = None;
    for k in 0..steps {
        let t = from_myr + dt_myr * (k as f64 + 0.5);
        let wet = t >= water.wet_from_gyr * 1000.0
            && t < water.wet_until_gyr * 1000.0
            && water.oceans > 0.0;
        let sl = if wet {
            sea_level(&h, r, water.oceans)
        } else {
            None
        };
        sl_now = sl;
        let start = h.clone();
        let mut laid = vec![0.0; nc];
        net = route(&g, &nb, &h, sl, w.fill_epsilon_m);
        let dt = dt_myr * 1.0e6;
        let mut eroded_epoch = 0.0;
        if wet {
            let datum = sl.unwrap_or(0.0);
            cell_water = supply(&h, sl);
            // Discharge from each land cell's runoff, accumulated upstream to
            // downstream (the sea's own rain does not run off).
            let mut q: Vec<f64> = (0..nc)
                .map(|c| {
                    if sl.is_some_and(|x| h[c] < x) {
                        0.0
                    } else {
                        cell_water[c].runoff_m_yr * area
                    }
                })
                .collect();
            for &c in net.order.iter().rev() {
                let rc = net.receiver[c];
                if rc != c {
                    q[rc] += q[c];
                }
            }
            for c in 0..nc {
                let land_c = sl.is_none_or(|x| h[c] >= x);
                // W9 part 2: with an orbit history, the share of the ice-age
                // cycle the cell spends under growing ice.
                ice_share[c] = match (&climate.ice_ages, land_c) {
                    (_, false) => 0.0,
                    (Some(ia), true) => {
                        let x = ia.at(
                            &s.climate,
                            &climate.climate,
                            climate.lapse_k_km,
                            lat_deg[c],
                            h[c] - datum,
                        );
                        advances[c] = x.advances_per_myr;
                        x.glaciated_share
                    }
                    (None, true) => f64::from(u8::from(cell_water[c].ice_balance_m_yr > 0.0)),
                };
                glaciated[c] = ice_share[c] >= 0.5;
            }
            // How hard the water and ice cut each cell this epoch, then the
            // cut itself: implicit, outlets first.
            let down: Vec<f64> = (0..nc).map(|c| dist(c, net.receiver[c])).collect();
            let x: [&[f64]; 7] = [
                &[w.k_stream],
                &[w.glacial_factor],
                &ice_share,
                &q,
                &[w.m],
                &[dt],
                &down,
            ];
            if cutting.run_many(&x, &mut cut_by).is_err() {
                cut_by.fill(0.0);
            }
            let old = h.clone();
            for &c in &net.order {
                let rc = net.receiver[c];
                if rc == c || sl.is_some_and(|x| h[c] < x) {
                    continue;
                }
                let f = cut_by[c];
                let new = (h[c] + f * h[rc]) / (1.0 + f);
                if new < h[c] {
                    h[c] = new;
                }
            }
            // Carry what was worn off downstream; lay it in pits and at the sea.
            let mut flux = vec![0.0; nc];
            for c in 0..nc {
                let e = (old[c] - h[c]).max(0.0) * area;
                flux[c] += e;
                eroded_epoch += e;
            }
            let mut put = vec![0.0; nc];
            for &c in net.order.iter().rev() {
                let rc = net.receiver[c];
                let in_sea = sl.is_some_and(|x| old[c] < x);
                // Room is the depression as it stood before this epoch's
                // cutting: a cell's own incision is not a hole to refill.
                if in_sea {
                    // Laid down in the sea below (shelf_out, after the loop).
                    continue;
                }
                let room = if rc == c {
                    f64::INFINITY
                } else {
                    ((net.filled[c] - h[c]) * area).max(0.0)
                };
                let d = flux[c].min(room);
                put[c] += d;
                let rest = flux[c] - d;
                if rc != c && rest > 0.0 {
                    flux[rc] += rest;
                }
            }
            if let Some(x) = sl {
                shelf_out(&nb, &old, x, x - w.shelf_depth_m, area, &flux, &mut put);
            }
            // Net worn off each cell: its cut less what was laid back in it.
            let off: Vec<f64> = (0..nc)
                .map(|c| (old[c] - h[c] - put[c] / area).max(0.0))
                .collect();
            for c in 0..nc {
                // Sediment left lying: what was laid less what was cut, the
                // old cover going first.
                let cut = (old[c] - h[c]).max(0.0);
                standing[c] = (standing[c] + put[c] / area - cut).max(0.0);
            }
            if !steady {
                // The crust answers its unloading (isostasy, filtered by
                // flexure): a rebound for what was worn off.
                for c in 0..nc {
                    h[c] += comp * RHO_ROCK / RHO_MANTLE * off[c];
                }
            }
            for c in 0..nc {
                // What this epoch left lying here, net of its own cut.
                laid[c] = (put[c] / area - (old[c] - h[c]).max(0.0)).max(0.0)
                    * (1.0 - comp * RHO_SEDIMENT / RHO_MANTLE);
                h[c] += put[c] / area * (1.0 - comp * RHO_SEDIMENT / RHO_MANTLE);
                deposited[c] += put[c];
            }
            last_q = q;
        }
        // Slopes relax by the creep of this epoch's ground: airless regolith,
        // wind under air, soil while wet (creep.rs, the rate crater fading
        // reads), scaled to the grid's coarse cells.
        let kappa_m2_yr = crate::creep::diffusivity(
            &s.creep,
            if wet { 1.0 } else { 0.0 },
            water.pressure_bar.max(0.0) * 1.0e5,
        ) * crate::creep::YR_S
            * w.grid_factor;
        let lens: Vec<f64> = edges.iter().map(|&(a, b)| dist(a, b)).collect();
        relax_slopes(&mut h, &edges, &lens, kappa_m2_yr, dt, &mut |dh| {
            for c in 0..nc {
                // Creep strips the cover where slopes lower and lays it
                // where they fill.
                standing[c] = (standing[c] + dh[c]).max(0.0);
            }
        });
        if steady {
            // On a world whose plates move, the plate history's heights are
            // already the balance of uplift and wear (S2 wears its belts
            // down), so the land is raised as fast as it is worn here
            // (steady state, Whipple and Tucker 1999): rivers carry the load
            // and lay it down, but the continents keep their height and
            // shape, and rise only by what is laid on them (creep included:
            // the plate heights already hold it).
            for c in 0..nc {
                if sl.is_none_or(|x| start[c] >= x) {
                    h[c] = start[c] + laid[c];
                }
            }
        }
        eroded_total += eroded_epoch;
        epochs.push(WearEpoch {
            t_myr: from_myr + dt_myr * (k as f64 + 1.0),
            wet,
            sea_level_m: sl,
            eroded_m3: eroded_epoch,
        });
    }
    if steps == 0 {
        sl_now = if water.oceans > 0.0 {
            sea_level(&h, r, water.oceans)
        } else {
            None
        };
        net = route(&g, &nb, &h, sl_now, w.fill_epsilon_m);
    }
    // Final drainage on the worn surface.
    let final_net = route(&g, &nb, &h, sl_now, w.fill_epsilon_m);
    let mut a = vec![area; nc];
    let mut stream = vec![0.0; nc];
    for &c in final_net.order.iter().rev() {
        let rc = final_net.receiver[c];
        if rc != c {
            a[rc] += a[c];
            stream[rc] = f64::max(stream[rc], stream[c] + dist(c, rc));
        }
    }
    let _ = net;
    let sea = sl_now;
    let land = |c: usize| sea.is_none_or(|x| h[c] >= x);
    let dry_now = sea.is_none();
    let datum = sea.unwrap_or(0.0);
    // W9: the water and the wind on the final surface. A world dry now reads
    // today's climate (no liquid: no water at all).
    let water_now: Vec<sse_climate::water::WaterSupply> = supply(&h, sea)
        .into_iter()
        .enumerate()
        .map(|(c, x)| {
            if land(c) && !dry_now {
                x
            } else if land(c) {
                // Dry now: today's temperatures, no water.
                sse_climate::water::WaterSupply {
                    t_k: x.t_k,
                    t_cold_k: x.t_cold_k,
                    t_warm_k: x.t_warm_k,
                    ..Default::default()
                }
            } else {
                Default::default()
            }
        })
        .collect();
    let activity: Vec<f64> = (0..nc)
        .map(|c| {
            if !land(c) || glaciated[c] {
                return 0.0;
            }
            let ss = &s.climate.saltation;
            let t = water_now[c].t_k;
            let sa = sse_climate::saltation::at(
                ss,
                &climate.climate,
                lat_deg[c],
                sse_climate::saltation::grain_for(ss, t),
            );
            sse_climate::saltation::dune_activity(ss, sa.transport_share, water_now[c].aridity)
        })
        .collect();
    let _ = &cell_water;
    let slope = |c: usize| {
        let rc = final_net.receiver[c];
        if rc == c {
            0.0
        } else {
            (h[c] - h[rc]).abs() / dist(c, rc)
        }
    };
    Wear {
        n,
        epoch_myr: to_myr,
        heights: h.iter().map(|x| x - datum).collect(),
        sea_level_raw_m: sea,
        receiver: final_net.receiver.iter().map(|x| *x as u32).collect(),
        river: (0..nc)
            .map(|c| land(c) && !dry_now && a[c] >= w.river_area_cells * area)
            .collect(),
        lake: (0..nc)
            .map(|c| land(c) && !dry_now && final_net.filled[c] - h[c] > 2.0 * w.fill_epsilon_m)
            .collect(),
        pit: (0..nc)
            .map(|c| final_net.filled[c] - h[c] > 2.0 * w.fill_epsilon_m)
            .collect(),
        level_m: final_net.filled.iter().map(|x| x - datum).collect(),
        incision_m: (0..nc).map(|c| (heights0[c] - h[c]).max(0.0)).collect(),
        sediment_m: standing,
        dunes: (0..nc)
            .map(|c| activity[c] >= w.dune_activity && slope(c) < w.dune_slope)
            .collect(),
        runoff_m_yr: water_now.iter().map(|x| x.runoff_m_yr).collect(),
        snow_m_yr: water_now.iter().map(|x| x.snow_m_yr).collect(),
        ice_balance_m_yr: water_now.iter().map(|x| x.ice_balance_m_yr).collect(),
        dune_activity: activity,
        ice_share,
        glacial_advances_per_myr: advances,
        climate_map: crate::climate_map::climate_map(
            &s.climate,
            climate,
            &g,
            r,
            !dry_now,
            &(0..nc).map(&land).collect::<Vec<_>>(),
            &h.iter().map(|x| x - datum).collect::<Vec<_>>(),
            &water_now,
        ),
        glaciated,
        area_m2: a,
        discharge: last_q,
        stream_m: stream,
        eroded_m3: eroded_total,
        deposited_m3: deposited.iter().sum(),
        epochs,
    }
}

/// Wear a world up to its plate history's epoch, with a water history.
pub fn wear_world(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    seed: &Seed,
    plates: &PlateHistory,
    water: &WaterHistory,
    climate: &WorldClimate,
    magma_end_myr: f64,
) -> Wear {
    let h0 = base_heights(s, env, seed, plates);
    let to = plates.epoch_myr;
    let from = if plates.steps > 0 {
        (to - s.wear.plate_window_myr).max(0.0)
    } else {
        magma_end_myr.min(to)
    };
    wear(
        s,
        env,
        plates.n,
        &h0,
        water,
        climate,
        from,
        to,
        plates.steps > 0,
    )
}
