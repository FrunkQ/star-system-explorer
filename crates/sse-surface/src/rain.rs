//! How far inland the sea's moisture reaches: the water in the air over each
//! cell of a world, from what its neighbours' air brings, what the sea gives
//! it and what it rains (RN1).
//!
//! A sea fills the air over it (block `sse.surface.sea_fills_air`). Three
//! things carry that water on: the mean wind along the band, the overturning
//! winds toward the season's rising air, and storms, which stir it every way
//! (block `sse.climate.water_carry`, the energy balance's own transport). Air
//! drier than its band's rains less (block `sse.surface.rain_by_fullness`),
//! and ground gives part of its rain back, by Fu's rule and the sunlight it
//! gets, as `sse_climate::water` has it. Ground above the sea holds a
//! shallower column of moist air (block `sse.surface.column_water`): what does
//! not fit does not pass, and where the wind lifts air past full, the surplus
//! falls on that slope.
//!
//! What this gives is a share of the band's own rain. How much falls on the
//! band, and what crosses from band to band, is the energy balance's.

use crate::plates::Grid;
use sse_climate::{ebm, Climate, ClimateSettings};
use sse_core::{math as m, sphere};

/// A world's ground and sea on a latitude and longitude grid, south to north
/// and west to east.
pub struct Ground<'a> {
    pub nlat: usize,
    pub nlon: usize,
    pub liquid: &'a [bool],
    /// Each cell's mean ground and its highest, above the sea, m; unread over
    /// sea.
    pub mean: &'a [f64],
    pub crest: &'a [f64],
    /// Each sea cell's temperature less its band's, seasons x cells, in
    /// hundredths of a kelvin (`ocean_cover::sea_field`); empty for none.
    pub sea_centi_k: &'a [i16],
}

/// Parts of the year the rain is worked out for: enough for the rising air to
/// cross the equator and back.
const PARTS: usize = 4;

/// Each cell's yearly rain over its band's, from the one climate; none where
/// it has no surface liquid or a law it needs is missing.
// plumbing: reads the climate and the blocks' rates onto the grid; the laws are the blocks'.
pub fn shares(
    cs: &ClimateSettings,
    climate: &Climate,
    lapse_k_km: f64,
    radius_m: f64,
    on: &Ground,
) -> Option<Vec<f64>> {
    let (nlat, nlon) = (on.nlat, on.nlon);
    let nc = nlat * nlon;
    let ns = climate.seasons.len();
    let air = &climate.conditions;
    let sub = ebm::liquid(cs, air)?;
    let lapse = lapse_k_km / 1000.0;
    if ns == 0 || lapse <= 0.0 {
        return None;
    }
    let law = |id: &str| sse_physics::law(id).ok();
    let water = law("sse.surface.column_water")?;
    let fills = law("sse.surface.sea_fills_air")?;
    let carry = law("sse.climate.water_carry")?;
    let climb = law("sse.surface.climb_over")?;
    let rainout = law("sse.surface.orographic_rainout")?;
    let rains = law("sse.surface.rain_by_fullness")?;
    let aloft = law("sse.surface.vapour_wind")?;
    let mean = smooth(on);
    let step = 180.0 / nlat as f64;
    let row_lat = |i: usize| -90.0 + (i as f64 + 0.5) * step;
    let dy_m = step.to_radians() * radius_m;
    let dx_m: Vec<f64> = (0..nlat)
        .map(|i| dy_m * m::cos(row_lat(i).to_radians()))
        .collect();
    let column = |t: f64| {
        let full = ebm::p_sat(sub, t);
        let x = [cs.moisture.humidity, full, t, sub.latent_j_kg, lapse];
        water.run1(&x).unwrap_or(0.0).max(1.0e-9)
    };
    let sun = ebm::surface_sun_fraction(cs, air) * cs.supply.latent_share / sub.latent_j_kg;
    let stable = climate.circulation.strengths.brunt_s.max(0.0);
    // How long water stays in the world's air: all it holds over all its rain.
    let year = &climate.annual;
    let held: Vec<f64> = year.t_k.iter().map(|t| column(*t)).collect();
    let world_s = climate.mean_of(&held) / climate.mean_of(&year.precip).max(1.0e-30);
    let parts = PARTS.min(ns);
    let mut total = vec![0.0f64; nc];
    let mut bands = vec![0.0f64; nlat];
    let mut w = Vec::new();
    for part in 0..parts {
        let (a, b) = (part * ns / parts, (part + 1) * ns / parts);
        let s = ebm::mean(&climate.seasons[a..b]);
        let of = |v: &[f64], i: usize| climate.lerp(v, row_lat(i));
        let t: Vec<f64> = (0..nlat).map(|i| of(&s.t_k, i)).collect();
        let belt = ebm::overturning(cs, sub, air, &climate.lat_deg, &s.t_k);
        let heat: Vec<f64> = (0..nlat).map(|i| of(&belt.heat_k, i)).collect();
        let wet: Vec<f64> = (0..nlat).map(|i| of(&belt.water_k, i)).collect();
        let holds_row: Vec<f64> = t.iter().map(|t| column(*t)).collect();
        // The drift through each row's northern edge, and the stirring in it.
        let ways = |lat: f64, t: f64, slope: f64, h: f64, q: f64, w: f64| -> [f64; 2] {
            let mut o = [0.0; 2];
            let x = [
                s.d_w_m2_k * ebm::once_over(cs, sub, air, t),
                radius_m,
                cs.moisture.eddy_ratio,
                belt.share(lat),
                slope,
                q,
                belt.stability_k(h),
                sub.latent_j_kg,
                w,
            ];
            match carry.run_into(&x, &mut o) {
                Ok(_) => o,
                Err(_) => [0.0; 2],
            }
        };
        let north_m_s: Vec<f64> = (0..nlat - 1)
            .map(|i| {
                let mid = |v: &[f64]| 0.5 * (v[i] + v[i + 1]);
                let slope = (heat[i + 1] - heat[i]) / step.to_radians();
                let lat = row_lat(i) + 0.5 * step;
                ways(lat, mid(&t), slope, mid(&heat), mid(&wet), mid(&holds_row))[0]
            })
            .collect();
        let stir_m2_s: Vec<f64> = (0..nlat)
            .map(|i| ways(row_lat(i), t[i], 0.0, heat[i], wet[i], holds_row[i])[1])
            .collect();
        // The wind near the ground, and where the water rides.
        let low_m_s: Vec<f64> = (0..nlat)
            .map(|i| wind_under(climate, belt.rises_deg, row_lat(i)))
            .collect();
        let east_m_s: Vec<f64> = (0..nlat)
            .map(|i| {
                let (z0, zr) = (cs.wind10.roughness_m, cs.saltation.wind_height_m);
                let x = [
                    low_m_s[i],
                    t[i],
                    sub.latent_j_kg,
                    sub.molar_kg,
                    lapse,
                    z0,
                    zr,
                ];
                aloft.run1(&x).unwrap_or(low_m_s[i])
            })
            .collect();
        let band: Vec<f64> = (0..nlat).map(|i| of(&s.precip, i).max(0.0)).collect();
        let could: Vec<f64> = (0..nlat)
            .map(|i| of(&s.absorbed_w_m2, i).max(0.0) * sun)
            .collect();
        // What each sea gives wholly dry air, and takes back as it fills.
        let mut giving = vec![0.0f64; nlat];
        let mut taking = vec![0.0f64; nc];
        let mut holds = vec![0.0f64; nc];
        for c in 0..nc {
            let i = c / nlon;
            if !on.liquid[c] {
                // Air over high ground is the column over the sea from that
                // height up: cooler at its foot, and holding less.
                holds[c] = column((t[i] - lapse * mean[c]).max(1.0));
                continue;
            }
            holds[c] = holds_row[i];
            let own = if on.sea_centi_k.len() == ns * nc {
                (a..b)
                    .map(|k| on.sea_centi_k[k * nc + c] as f64 / 100.0)
                    .sum::<f64>()
                    / (b - a) as f64
            } else {
                0.0
            };
            let sea = if s.t_sea_k.len() == climate.lat_deg.len() {
                of(&s.t_sea_k, i)
            } else {
                t[i]
            };
            let mut o = [0.0; 2];
            let x = [of(&s.evap, i), cs.moisture.humidity, column(sea + own)];
            if fills.run_into(&x, &mut o).is_ok() {
                (giving[i], taking[c]) = (o[0], o[1]);
            }
        }
        if w.is_empty() {
            w = holds.clone();
        }
        let stays: Vec<f64> = (0..nlat)
            .map(|i| holds_row[i] / band[i].max(1.0e-30) / world_s)
            .collect();
        let f = Field {
            nlat,
            nlon,
            dy_m,
            dx_m: &dx_m,
            east_m_s: &east_m_s,
            north_m_s: &north_m_s,
            stir_m2_s: &stir_m2_s,
            band: &band,
            stays: &stays,
            could: &could,
            fu: cs.water.fu_omega,
            liquid: on.liquid,
            holds: &holds,
            giving: &giving,
            taking: &taking,
            rains: &rains,
        };
        settle(&f, &mut w);
        let mut rain: Vec<f64> = (0..nc)
            .map(|c| f.rain_at(c / nlon, w[c] / holds[c])[0])
            .collect();
        // Air the wind lifts past full drops the surplus on the slope, as far
        // as it climbs at all: a slow wind in stable air goes round (block
        // `sse.surface.climb_over`).
        for c in (0..nc).filter(|&c| !on.liquid[c]) {
            let (i, j) = (c / nlon, c % nlon);
            let u = east_m_s[i];
            let from = if u >= 0.0 { j + nlon - 1 } else { j + 1 } % nlon;
            let from = i * nlon + from;
            let full = holds[c] / cs.moisture.humidity;
            if w[from] <= full {
                continue;
            }
            let h = on.crest[c].max(0.0);
            let z = if stable > 0.0 {
                climb.run1(&[low_m_s[i], stable, h]).unwrap_or(h)
            } else {
                h
            };
            let wrung = rainout.run1(&[z]).unwrap_or(0.0);
            rain[c] += u.abs() / dx_m[i].max(1.0) * (w[from] - full).min(w[from] * wrung);
        }
        // A band's rain is a mean over all of the band, so what its dry
        // ground misses falls on the rest of it.
        for (i, row) in rain.chunks(nlon).enumerate() {
            let mean = row.iter().sum::<f64>() / nlon as f64;
            bands[i] += band[i];
            if mean > 0.0 {
                for (j, x) in row.iter().enumerate() {
                    total[i * nlon + j] += x / mean * band[i];
                }
            }
        }
    }
    for (i, row) in total.chunks_mut(nlon).enumerate() {
        for x in row.iter_mut() {
            *x = if bands[i] > 0.0 { *x / bands[i] } else { 1.0 };
        }
    }
    Some(total)
}

/// How full of water the air is over a place that gets `share` of its band's
/// yearly rain, over what it is above a sea there: the same law as [`shares`]
/// (block `sse.surface.rain_by_fullness`) read the other way, so that air over
/// a desert is as dry as its rain says. 1 where the climate has no liquid.
// plumbing: undoes the block's power by halving; the law is the block's.
pub fn fullness(
    cs: &ClimateSettings,
    climate: &Climate,
    lapse_k_km: f64,
    lat_deg: f64,
    share: f64,
) -> f64 {
    let read = || -> Option<f64> {
        let sub = ebm::liquid(cs, &climate.conditions)?;
        let (water, rains) = (
            sse_physics::law("sse.surface.column_water").ok()?,
            sse_physics::law("sse.surface.rain_by_fullness").ok()?,
        );
        let column = |t: f64| {
            let x = [
                cs.moisture.humidity,
                ebm::p_sat(sub, t),
                t,
                sub.latent_j_kg,
                lapse_k_km / 1000.0,
            ];
            water.run1(&x).unwrap_or(0.0).max(1.0e-9)
        };
        let year = &climate.annual;
        let held: Vec<f64> = year.t_k.iter().map(|t| column(*t)).collect();
        let world_s = climate.mean_of(&held) / climate.mean_of(&year.precip).max(1.0e-30);
        let band = climate.lerp(&year.precip, lat_deg).max(1.0e-30);
        let stays = column(climate.lerp(&year.t_k, lat_deg)) / band / world_s;
        let rain = |f: f64| {
            let mut o = [0.0; 2];
            rains.run_into(&[1.0, f, stays], &mut o).ok().map(|()| o[0])
        };
        let (mut lo, mut hi) = (0.0, 1.0);
        for _ in 0..40 {
            let mid = 0.5 * (lo + hi);
            if rain(mid)? < share {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        Some(hi)
    };
    if share >= 1.0 {
        1.0
    } else {
        read().unwrap_or(1.0)
    }
}

/// The ground the air feels: each land cell's height averaged with its land
/// neighbours', m. A bump one cell wide is not resolved by the solver's
/// upwind steps, which would dry the air at each one it crossed.
// plumbing: the filter a grid model puts its ground through.
fn smooth(on: &Ground) -> Vec<f64> {
    let (nlat, nlon) = (on.nlat, on.nlon);
    (0..nlat * nlon)
        .map(|c| {
            if on.liquid[c] {
                return 0.0;
            }
            let (i, j) = (c / nlon, c % nlon);
            let (mut sum, mut n) = (0.0, 0.0);
            for a in i.saturating_sub(1)..(i + 2).min(nlat) {
                for b in [j + nlon - 1, j, j + 1] {
                    let o = a * nlon + b % nlon;
                    if !on.liquid[o] {
                        sum += on.mean[o].max(0.0);
                        n += 1.0;
                    }
                }
            }
            sum / n
        })
        .collect()
}

/// The mean wind toward the east at a latitude in a season whose air rises at
/// `rises` (degrees). The year's belts of trade winds stretch and shrink to
/// meet at the rising air, and air that has crossed the equator to reach it is
/// turned the other way: the monsoon's westerly.
// plumbing: moves the climate's own wind along its circulation cell.
fn wind_under(climate: &Climate, rises: f64, lat: f64) -> f64 {
    let under = climate.circulation.under(rises, lat);
    let u = climate.circulation.pattern_wind(under);
    if rises.min(0.0) < lat && lat < rises.max(0.0) {
        -u
    } else {
        u
    }
}

/// [`shares`] for the cells of a cube grid, from their heights above the sea
/// and whether each is land: all 1 on a world with no sea in sight. The
/// sea's own warm and cold currents are left out here.
// plumbing: moves heights and shares between two grids.
pub fn on_cells(
    s: &crate::SurfaceSettings,
    climate: &crate::climate::WorldClimate,
    radius_m: f64,
    g: &Grid,
    height_m: &[f64],
    land: &[bool],
) -> Vec<f64> {
    let nc = g.len();
    if land.iter().all(|x| *x) || !land.iter().any(|x| *x) {
        return vec![1.0; nc];
    }
    let nlat = (m::round(180.0 / s.cover.grid_deg) as usize).max(2);
    let nlon = 2 * nlat;
    let step = 180.0 / nlat as f64;
    let under: Vec<usize> = (0..nlat * nlon)
        .map(|c| {
            let la = (-90.0 + ((c / nlon) as f64 + 0.5) * step).to_radians();
            let lo = (-180.0 + ((c % nlon) as f64 + 0.5) * step).to_radians();
            g.cell_at([m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)])
        })
        .collect();
    let liquid: Vec<bool> = under.iter().map(|&c| !land[c]).collect();
    let height: Vec<f64> = under.iter().map(|&c| height_m[c]).collect();
    let ground = Ground {
        nlat,
        nlon,
        liquid: &liquid,
        mean: &height,
        crest: &height,
        sea_centi_k: &[],
    };
    let Some(share) = shares(
        &s.climate,
        &climate.climate,
        climate.lapse_k_km,
        radius_m,
        &ground,
    ) else {
        return vec![1.0; nc];
    };
    g.dirs
        .iter()
        .map(|d| {
            let la = sphere::latitude(*d).to_degrees();
            let lo = m::atan2(d[1], d[0]).to_degrees();
            let i = ((la + 90.0) / step) as usize;
            let j = ((lo + 180.0) / step) as usize;
            share[i.min(nlat - 1) * nlon + j % nlon]
        })
        .collect()
}

/// The grid, and what moves and falls over it in one part of the year.
struct Field<'a> {
    nlat: usize,
    nlon: usize,
    /// Cell height along a meridian, m, and each row's cell width.
    dy_m: f64,
    dx_m: &'a [f64],
    /// Each row's mean wind toward the east, and the drift of its water
    /// through its northern edge, m/s.
    east_m_s: &'a [f64],
    north_m_s: &'a [f64],
    /// Each row's stirring, m²/s.
    stir_m2_s: &'a [f64],
    /// Each band's rain, and what its sunlight could evaporate, kg/m²/s.
    band: &'a [f64],
    could: &'a [f64],
    /// How long water stays in each band's air, over the world's mean.
    stays: &'a [f64],
    /// Fu's number for how readily ground gives its rain back.
    fu: f64,
    liquid: &'a [bool],
    /// Water the band's own air holds over each cell's ground, kg/m².
    holds: &'a [f64],
    /// What each row's sea gives wholly dry air, kg/m²/s, and the share of
    /// the air's water by which each cell's sea gives less, 1/s.
    giving: &'a [f64],
    taking: &'a [f64],
    rains: &'a sse_physics::Law,
}

impl Field<'_> {
    /// Rain from row `i`'s air when it is `full` of water, and how it rises
    /// as the air fills.
    fn rain_at(&self, i: usize, full: f64) -> [f64; 2] {
        let mut o = [0.0; 2];
        let x = [self.band[i], full.max(1.0e-6), self.stays[i]];
        match self.rains.run_into(&x, &mut o) {
            Ok(_) => o,
            Err(_) => [0.0; 2],
        }
    }

    /// [`Self::rain_at`], and the share of that rain ground keeps.
    fn ground_at(&self, i: usize, full: f64) -> [f64; 3] {
        let [rain, steep] = self.rain_at(i, full);
        let back = sse_climate::water::fu_evaporation(rain, self.could[i], self.fu);
        let kept = if rain > 0.0 { 1.0 - back / rain } else { 1.0 };
        [rain, steep, kept]
    }

    /// [`Self::ground_at`], read off [`table`].
    fn read(&self, table: &[[f64; 3]], i: usize, full: f64) -> [f64; 3] {
        let x = full.max(0.0) / FULLEST * POINTS as f64;
        if x >= POINTS as f64 {
            return self.ground_at(i, full);
        }
        let (k, t) = (x as usize, x - m::floor(x));
        let (a, b) = (table[i * (POINTS + 1) + k], table[i * (POINTS + 1) + k + 1]);
        [0, 1, 2].map(|n| a[n] + t * (b[n] - a[n]))
    }
}

/// Sweeps the solver makes at most, and the change it stops at, over what the
/// air holds.
const SWEEPS: usize = 60;
const STILL: f64 = 5.0e-3;

/// Points at which each row's rain law is worked out for the solver, and how
/// full the air is at the last of them.
const POINTS: usize = 256;
const FULLEST: f64 = 2.0;

/// Each row's rain, how it rises with fullness, and the share of it that
/// ground does not give back (Fu's rule), at even steps from dry air to [`FULLEST`]: the block runs once a point, not once a cell a sweep.
// plumbing: a table of the block's own answers.
fn table(f: &Field) -> Vec<[f64; 3]> {
    (0..f.nlat * (POINTS + 1))
        .map(|k| {
            let full = (k % (POINTS + 1)) as f64 / POINTS as f64 * FULLEST;
            f.ground_at(k / (POINTS + 1), full)
        })
        .collect()
}

/// The share of each neighbour's water that comes over a cell each second,
/// and of its own that goes, 1/s.
#[derive(Clone, Copy, Default)]
struct Sides {
    west: f64,
    east: f64,
    north: f64,
    south: f64,
    goes: f64,
}

/// Bring the water in the air `w` to balance.
// plumbing: a solver's stepping (upwind differences, whole rows at a time, Newton's step for the rain).
fn settle(f: &Field, w: &mut [f64]) {
    let n = f.nlon;
    let (mut lo, mut di, mut up, mut r) = (vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n]);
    let laws = table(f);
    // The faces between row i and the one north of it: their width, and the
    // stirring through them.
    let wide = |i: usize| 0.5 * (f.dx_m[i] + f.dx_m[i + 1]);
    let through = |i: usize| 0.5 * (f.stir_m2_s[i] + f.stir_m2_s[i + 1]) * wide(i) / f.dy_m;
    // What joins each cell to its four neighbours never changes: worked out once.
    let mut sides = vec![Sides::default(); w.len()];
    for i in 0..f.nlat {
        let area = f.dx_m[i] * f.dy_m;
        let stir = f.stir_m2_s[i] / f.dx_m[i] * f.dy_m;
        let to_east = f.east_m_s[i].max(0.0) * f.dy_m;
        let to_west = (-f.east_m_s[i]).max(0.0) * f.dy_m;
        for j in 0..n {
            let c = i * n + j;
            let (west, east) = (i * n + (j + n - 1) % n, i * n + (j + 1) % n);
            let h = f.holds[c];
            // Of another cell's air, the share that fits over this one's
            // ground, and of this one's over the other's.
            let fits = |o: usize| (h / f.holds[o]).min(1.0);
            let leaves = |o: usize| (f.holds[o] / h).min(1.0);
            let mut x = Sides {
                west: (stir + to_east) * fits(west) / area,
                east: (stir + to_west) * fits(east) / area,
                goes: stir * (leaves(west) + leaves(east)) + to_east + to_west,
                ..Sides::default()
            };
            if i + 1 < f.nlat {
                let (o, a) = (c + n, through(i));
                let south = -f.north_m_s[i] * wide(i);
                x.north = (a + south.max(0.0)) * fits(o) / area;
                x.goes += a * leaves(o) + (-south).max(0.0);
            }
            if i > 0 {
                let (o, a) = (c - n, through(i - 1));
                let north = f.north_m_s[i - 1] * wide(i - 1);
                x.south = (a + north.max(0.0)) * fits(o) / area;
                x.goes += a * leaves(o) + (-north).max(0.0);
            }
            x.goes /= area;
            if f.liquid[c] {
                x.goes += f.taking[c];
            }
            sides[c] = x;
        }
    }
    for sweep in 0..SWEEPS {
        let mut moved = 0.0f64;
        for k in 0..f.nlat {
            // North first, then south, so neither way is favoured.
            let i = if sweep % 2 == 0 { k } else { f.nlat - 1 - k };
            for j in 0..n {
                let c = i * n + j;
                let (h, x) = (f.holds[c], &sides[c]);
                let [rain, steep, kept] = f.read(&laws, i, w[c] / h);
                let steep = steep / h;
                // The sea gives by how dry the air is; ground, part of its rain.
                let (lost, gift) = if f.liquid[c] {
                    (1.0, f.giving[i])
                } else {
                    (kept, 0.0)
                };
                let mut come = lost * (steep * w[c] - rain) + gift;
                if i + 1 < f.nlat {
                    come += x.north * w[c + n];
                }
                if i > 0 {
                    come += x.south * w[c - n];
                }
                (lo[j], up[j]) = (-x.west, -x.east);
                (di[j], r[j]) = ((lost * steep + x.goes).max(1.0e-30), come);
            }
            around(&lo, &mut di, &up, &mut r);
            for (j, x) in r.iter().enumerate() {
                let c = i * n + j;
                let x = x.max(0.0);
                moved = moved.max((x - w[c]).abs() / f.holds[c]);
                w[c] = x;
            }
        }
        if moved < STILL {
            break;
        }
    }
}

/// Solve `lo[j] x[j-1] + di[j] x[j] + up[j] x[j+1] = r[j]` round a closed
/// ring, into `r` (Sherman and Morrison's step on the plain tridiagonal
/// solve).
// plumbing: linear algebra.
pub(crate) fn around(lo: &[f64], di: &mut [f64], up: &[f64], r: &mut [f64]) {
    let n = di.len();
    let g = -di[0];
    let far = lo[0] / g;
    di[n - 1] -= up[n - 1] * far;
    di[0] -= g;
    let mut u = vec![0.0; n];
    (u[0], u[n - 1]) = (g, up[n - 1]);
    for j in 1..n {
        let k = lo[j] / di[j - 1];
        di[j] -= k * up[j - 1];
        r[j] -= k * r[j - 1];
        u[j] -= k * u[j - 1];
    }
    r[n - 1] /= di[n - 1];
    u[n - 1] /= di[n - 1];
    for j in (0..n - 1).rev() {
        r[j] = (r[j] - up[j] * r[j + 1]) / di[j];
        u[j] = (u[j] - up[j] * u[j + 1]) / di[j];
    }
    let k = (r[0] + far * r[n - 1]) / (1.0 + u[0] + far * u[n - 1]);
    for (x, u) in r.iter_mut().zip(&u) {
        *x -= k * u;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Water in the air round the middle of three rows of 72 cells of 500 km,
    /// sea but for cells 20 to 40, over what that air can hold; with a range
    /// at `range` that holds a fifth of it.
    fn band(east: f64, stir: f64, range: Option<usize>) -> Vec<f64> {
        let (nlat, nlon) = (3, 72);
        let nc = nlat * nlon;
        let liquid: Vec<bool> = (0..nc).map(|c| !(20..=40).contains(&(c % nlon))).collect();
        let holds: Vec<f64> = (0..nc)
            .map(|c| if Some(c % nlon) == range { 5.0 } else { 25.0 })
            .collect();
        let rains = sse_physics::law("sse.surface.rain_by_fullness").unwrap();
        let mut w = holds.clone();
        let f = Field {
            nlat,
            nlon,
            dy_m: 5.0e5,
            dx_m: &[5.0e5; 3],
            east_m_s: &[east; 3],
            north_m_s: &[0.0; 2],
            stir_m2_s: &[stir; 3],
            band: &[3.0e-5; 3],
            stays: &[1.0; 3],
            could: &[3.0e-5; 3],
            fu: 2.6,
            liquid: &liquid,
            holds: &holds,
            giving: &[1.5e-4; 3],
            taking: &vec![4.8e-6; nc],
            rains: &rains,
        };
        settle(&f, &mut w);
        w[nlon..2 * nlon].to_vec()
    }

    #[test]
    fn stirring_wets_both_coasts_and_wind_only_one() {
        let still = band(0.0, 1.0e6, None);
        assert!(
            (still[20] - still[40]).abs() < 0.05 * still[20],
            "{still:?}"
        );
        assert!(still[30] < 0.7 * still[20] && still[30] > 0.0, "{still:?}");
        let blown = band(3.0, 0.0, None);
        assert!(blown[20] > 1.5 * blown[40], "{blown:?}");
        // Upwind of a sea the wind alone leaves the coast dry; stirred, it is not.
        let both = band(3.0, 1.0e6, None);
        assert!(both[40] > 1.1 * blown[40], "{both:?} {blown:?}");
    }

    #[test]
    fn a_range_keeps_water_from_the_ground_behind_it() {
        let (flat, high) = (band(5.0, 1.0e5, None), band(5.0, 1.0e5, Some(25)));
        assert!(high[27] < 0.6 * flat[27], "{high:?} {flat:?}");
    }

    #[test]
    fn a_closed_ring_solves() {
        let (lo, up) = ([-1.0, -0.5, -0.2, -0.3], [-0.4, -1.0, -0.1, -0.6]);
        let di = [3.0, 2.5, 4.0, 2.0];
        let mut x = [1.0, 2.0, -1.0, 0.5];
        around(&lo, &mut di.clone(), &up, &mut x);
        for (j, r) in [1.0, 2.0, -1.0, 0.5].into_iter().enumerate() {
            let y = lo[j] * x[(j + 3) % 4] + di[j] * x[j] + up[j] * x[(j + 1) % 4];
            assert!((y - r).abs() < 1.0e-12, "{j}: {y} {r}");
        }
    }
}
