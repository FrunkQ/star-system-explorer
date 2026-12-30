//! Climate zones and climate extremes (thread "Show climate zones and
//! extremes", Alex 15 Dec 2026: "Both, as one small package").
//!
//! Nothing here simulates. The wear stage already reads the one climate at
//! every land cell of its grid (W9: [`crate::climate::WorldClimate::water_with`]
//! at the cell's latitude and height, with the share of its band's rain that
//! reaches it, RN1) and labels it with the climate pack's
//! area rules; this keeps those labels as one compact map for screens (a
//! code per cell of the wear's cube grid) and reads the extremes off the
//! same numbers: the hottest, coldest, wettest and driest land, the windiest,
//! the widest yearly swing and the steadiest weather, each with the reason
//! its own numbers give. Every threshold is the world's own: an extreme is
//! the most or least of its land, never a value against Earth's.
//!
//! The climate carries no longitude yet (monsoons and dry-summer coasts are
//! out of scope): the rain that reaches a place has one, and land at one
//! latitude shares one wind.

use crate::climate::WorldClimate;
use crate::plates::Grid;
use serde::{Deserialize, Serialize};
use sse_climate::water::WaterSupply;
use sse_core::math as m;

/// A world's climate zones on the wear's cube grid and its climate extremes.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct ClimateMap {
    /// Cells per face of the cube grid the codes sit on ([`Grid::new`]).
    pub n: u32,
    /// The area ids some land carries, in the order of the climate pack's
    /// rules; a cell's code is 1 + its index here.
    pub areas: Vec<String>,
    /// One code per grid cell: 0 under the sea (or no ground), else 1 + an
    /// index into `areas`.
    pub code: Vec<u8>,
    /// Across one grid cell, km (the size of a place an extreme stands for).
    pub cell_km: f64,
    pub extremes: Vec<Extreme>,
}

/// One climate extreme: the land cell where one reading is the most or
/// least on the world, and why.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Extreme {
    /// `hottest`, `coldest`, `wettest`, `driest`, `windiest`, `widest-swing`
    /// or `steadiest` ([`ROLES`]).
    pub role: String,
    pub cell: u32,
    pub dir: [f64; 3],
    /// The reading: K for temperatures and swings, m a year for rain and
    /// snow, m/s for the wind.
    pub value: f64,
    /// The ground's height above the sea (or the datum), m.
    pub height_m: f64,
    /// The cell's climate area id.
    pub area: String,
    /// The reason, from the place's own numbers.
    pub because: String,
}

/// The extremes in the order they are listed, with the name each place
/// starts with (it is renamed like any feature).
pub const ROLES: [(&str, &str); 7] = [
    ("hottest", "Hottest place"),
    ("coldest", "Coldest place"),
    ("wettest", "Wettest place"),
    ("driest", "Driest place"),
    ("windiest", "Windiest place"),
    ("widest-swing", "Widest yearly swing"),
    ("steadiest", "Steadiest weather"),
];

/// A difference smaller than this (K, m a year or m/s) is no extreme: the
/// whole land shares the reading.
const SAME: f64 = 1e-3;

impl ClimateMap {
    /// The area id of a cell ("" under the sea).
    pub fn area(&self, cell: usize) -> &str {
        match self.code.get(cell) {
            Some(&c) if c > 0 => self.areas.get(c as usize - 1).map_or("", |s| s.as_str()),
            _ => "",
        }
    }

    /// The codes as text, one character a cell (`.` under the sea, `a` the
    /// first area, `b` the next ...): compact for an answer and read by
    /// index on a screen.
    pub fn codes_text(&self) -> String {
        self.code
            .iter()
            .map(|&c| {
                if c == 0 {
                    '.'
                } else {
                    char::from(b'a' + (c - 1).min(25))
                }
            })
            .collect()
    }

    /// Each area's share of the land, in `areas` order.
    pub fn shares(&self) -> Vec<f64> {
        let land = self.code.iter().filter(|c| **c > 0).count().max(1) as f64;
        (0..self.areas.len())
            .map(|i| self.code.iter().filter(|c| **c as usize == i + 1).count() as f64 / land)
            .collect()
    }
}

/// [`climate_map`] on finished ground: land, sea and heights from `height_at` (m above the datum, and the level the sea stands at there) at each cell of the
/// wear grid. A real world's measured map (L7), so the zones and extremes stand where the real land is, not on the
/// generated plate run that the rest of wear still works on; or any world's atlas at another date (TP11), whose dry sea
/// floors are land. `sea` as for [`climate_map`]: on a dry world all is land.
// plumbing: reads the ground's heights and the climate's own water per cell; no law of its own.
pub fn climate_map_over(
    s: &crate::SurfaceSettings,
    climate: &WorldClimate,
    g: &Grid,
    radius_m: f64,
    sea: bool,
    mut height_at: impl FnMut([f64; 3]) -> (f64, f64),
) -> ClimateMap {
    let (height, stands): (Vec<f64>, Vec<f64>) = g.dirs.iter().map(|&d| height_at(d)).unzip();
    let land: Vec<bool> = height
        .iter()
        .zip(&stands)
        .map(|(h, w)| !sea || h >= w)
        .collect();
    let cs = &s.climate;
    let share = crate::rain::on_cells(s, climate, radius_m, g, &height, &land);
    let water: Vec<WaterSupply> = (0..g.len())
        .map(|c| {
            if !land[c] {
                return WaterSupply::default();
            }
            let lat = m::asin(g.dirs[c][2].clamp(-1.0, 1.0)) * 180.0 / m::PI;
            let x = climate.water_with(cs, lat, height[c], share[c]);
            if sea {
                x
            } else {
                WaterSupply {
                    t_k: x.t_k,
                    t_cold_k: x.t_cold_k,
                    t_warm_k: x.t_warm_k,
                    ..Default::default()
                }
            }
        })
        .collect();
    climate_map(cs, climate, g, radius_m, sea, &land, &height, &water)
}

/// The map and extremes of a worn world: `water` is each cell's water and
/// temperatures as the wear read them (W9), `land` whether the cell stands
/// above the sea, `height_m` its height above the sea (or the datum on a
/// world with no sea now, `sea` false).
// plumbing: bins cells into the pack's area rules (sse_climate::water::area) and a cell's size from the sphere; no law.
#[allow(clippy::too_many_arguments)]
pub fn climate_map(
    cs: &sse_climate::ClimateSettings,
    climate: &WorldClimate,
    g: &Grid,
    radius_m: f64,
    sea: bool,
    land: &[bool],
    height_m: &[f64],
    water: &[WaterSupply],
) -> ClimateMap {
    let nc = g.len();
    let label = |c: usize| sse_climate::water::area(cs, &water[c]).0;
    // Areas in rule order, so the codes and the key read the same on every world.
    let used: Vec<&str> = cs
        .areas
        .rules
        .iter()
        .map(|r| r.area.as_str())
        .chain(std::iter::once("unknown"))
        .filter(|a| (0..nc).any(|c| land[c] && label(c) == *a))
        .fold(vec![], |mut v, a| {
            if !v.contains(&a) {
                v.push(a);
            }
            v
        });
    let code: Vec<u8> = (0..nc)
        .map(|c| {
            if !land[c] {
                return 0;
            }
            let a = label(c);
            used.iter()
                .position(|x| *x == a)
                .map_or(0, |i| (i + 1).min(255) as u8)
        })
        .collect();
    let cell_km = m::sqrt(4.0 * m::PI * radius_m * radius_m / nc.max(1) as f64) / 1000.0;
    let mut map = ClimateMap {
        n: g.n,
        areas: used.iter().map(|a| a.to_string()).collect(),
        code,
        cell_km,
        extremes: vec![],
    };
    map.extremes = extremes(cs, climate, g, sea, land, height_m, water, &map);
    map
}

/// A cell direction's latitude, degrees.
// plumbing: geometry, a unit vector's latitude.
fn lat_of(d: [f64; 3]) -> f64 {
    m::asin(d[2].clamp(-1.0, 1.0)).to_degrees()
}

fn lat_words(lat: f64) -> String {
    if lat.abs() < 0.5 {
        "on the equator".into()
    } else {
        format!("at {:.0}° {}", lat.abs(), if lat > 0.0 { "N" } else { "S" })
    }
}

fn temp(k: f64) -> String {
    format!("{:.0} K ({:.0} °C)", k, k - sse_core::sheet::T0C)
}

fn fall(m_yr: f64) -> String {
    if m_yr < 0.0005 {
        "under a millimetre".into()
    } else if m_yr >= 1.0 {
        format!("{m_yr:.1} m")
    } else {
        format!("{:.0} mm", m_yr * 1000.0)
    }
}

/// The land cell with the greatest `key` (ties to the lower cell), its
/// reading and the least reading on the land.
fn most(land: &[usize], key: impl Fn(usize) -> f64) -> Option<(usize, f64, f64)> {
    let (c, k) = best(land, |c| (key(c), 0.0))?;
    let low = land
        .iter()
        .map(|&c| key(c))
        .filter(|k| k.is_finite())
        .fold(f64::INFINITY, f64::min);
    Some((c, k.0, low))
}

/// The land cell with the greatest `key`, compared first by its first
/// reading, then by its second (ties to the lower cell).
fn best(land: &[usize], key: impl Fn(usize) -> (f64, f64)) -> Option<(usize, (f64, f64))> {
    let mut out: Option<(usize, (f64, f64))> = None;
    for &c in land {
        let k = key(c);
        if !k.0.is_finite() || !k.1.is_finite() {
            continue;
        }
        let better = out.is_none_or(|(_, b)| {
            k.0.total_cmp(&b.0).then(k.1.total_cmp(&b.1)) == core::cmp::Ordering::Greater
        });
        if better {
            out = Some((c, k));
        }
    }
    out
}

// plumbing: picks the largest and smallest of values the climate already worked out, and words them; no law.
#[allow(clippy::too_many_arguments)]
fn extremes(
    cs: &sse_climate::ClimateSettings,
    climate: &WorldClimate,
    g: &Grid,
    sea: bool,
    land: &[bool],
    height_m: &[f64],
    water: &[WaterSupply],
    map: &ClimateMap,
) -> Vec<Extreme> {
    let cells: Vec<usize> = (0..g.len()).filter(|&c| land[c]).collect();
    if cells.is_empty() {
        return vec![];
    }
    let lat = |c: usize| lat_of(g.dirs[c]);
    let lapse = climate.lapse_k_km;
    // The climate's own reading at the sea's level at a cell's latitude, and
    // what the cell's height takes off it.
    let level = if sea { "the sea's level" } else { "the datum" };
    let height_words = |c: usize| {
        let h = height_m[c];
        if h.abs() < 100.0 {
            format!("ground near {level}")
        } else {
            format!(
                "ground {:.0} m {}, {:.0} K {} than {level} at {:.1} K a km",
                h.abs(),
                if h > 0.0 { "up" } else { "down" },
                lapse * h.abs() / 1000.0,
                if h > 0.0 { "cooler" } else { "warmer" },
                lapse
            )
        }
    };
    let band = |c: usize| climate.water_at(cs, lat(c), 0.0).t_k;
    let swing = |c: usize| water[c].t_warm_k - water[c].t_cold_k;
    let wind = |c: usize| climate.climate.land_speed10_at(lat(c));
    let mut out: Vec<Extreme> = vec![];
    let mut put = |role: &str, c: usize, value: f64, because: String| {
        out.push(Extreme {
            role: role.into(),
            cell: c as u32,
            dir: g.dirs[c],
            value,
            height_m: height_m[c],
            area: map.area(c).to_string(),
            because,
        });
    };
    // Hottest and coldest: the yearly mean.
    if let Some((c, hi, lo)) = most(&cells, |c| water[c].t_k) {
        if hi - lo > SAME {
            put(
                "hottest",
                c,
                hi,
                format!(
                    "A yearly mean of {}, the warmest of any land on the world: {} the climate's year averages {} at {level}, and this is {}.",
                    temp(hi),
                    lat_words(lat(c)),
                    temp(band(c)),
                    height_words(c)
                ),
            );
            let (c, lo, _) = most(&cells, |c| -water[c].t_k).expect("land");
            put(
                "coldest",
                c,
                -lo,
                format!(
                    "A yearly mean of {}, the coldest of any land on the world: {} the climate's year averages {} at {level}, and this is {}.",
                    temp(-lo),
                    lat_words(lat(c)),
                    temp(band(c)),
                    height_words(c)
                ),
            );
        }
    }
    // Wettest and driest: what falls a year, rain and snow together. The
    // driest of equals is the warmest (its heat dries most).
    if let Some((c, hi, lo)) = most(&cells, |c| water[c].precip_m_yr) {
        if hi > 0.0 && hi - lo > SAME * 1e-3 {
            put(
                "wettest",
                c,
                hi,
                format!(
                    "{} of rain and snow a year, the most of any land, {} ({}).",
                    fall(hi),
                    lat_words(lat(c)),
                    height_words(c)
                ),
            );
            let (c, _) = best(&cells, |c| (-water[c].precip_m_yr, water[c].t_k)).expect("land");
            let p = water[c].precip_m_yr;
            let (_, why) = sse_climate::water::area(cs, &water[c]);
            put(
                "driest",
                c,
                p,
                format!(
                    "{} a year, the least of any land, {}, where the yearly mean is {}. {}",
                    if p <= 0.0 {
                        "Nothing falls".to_string()
                    } else {
                        format!("{} falls", fall(p))
                    }
                    .replacen("under", "Under", 1),
                    lat_words(lat(c)),
                    temp(water[c].t_k),
                    why
                ),
            );
        }
    }
    // Windiest: the mean 10 m wind over open ground, daytime thermals in.
    if let Some((c, hi, lo)) = most(&cells, wind) {
        if hi > 0.0 && hi - lo > SAME {
            put(
                "windiest",
                c,
                hi,
                format!(
                    "The wind over open ground averages {:.1} m/s at 10 m, the strongest of any land, {}. The climate's winds change with latitude only, so all land there shares it.",
                    hi,
                    lat_words(lat(c))
                ),
            );
        }
    }
    // The widest and narrowest yearly swing between the warmest and the
    // coldest season.
    if let Some((c, hi, lo)) = most(&cells, swing) {
        if hi - lo > SAME {
            put(
                "widest-swing",
                c,
                hi,
                format!(
                    "The warmest season averages {} and the coldest {}: a swing of {:.0} K, the widest of any land, {}.",
                    temp(water[c].t_warm_k),
                    temp(water[c].t_cold_k),
                    hi,
                    lat_words(lat(c))
                ),
            );
            // Of equal swings, the one whose rain falls most evenly through the year.
            let (c, _) = best(&cells, |c| {
                (-swing(c), -(water[c].summer_share - 0.5).abs())
            })
            .expect("land");
            let rain = if water[c].precip_m_yr > 0.0 {
                format!(
                    " {:.0}% of its {} of rain and snow falls in the warmer half of the year.",
                    water[c].summer_share * 100.0,
                    fall(water[c].precip_m_yr)
                )
            } else {
                String::new()
            };
            put(
                "steadiest",
                c,
                swing(c),
                format!(
                    "Only {:.1} K between the warmest and the coldest season, the least of any land, {}.{}",
                    swing(c),
                    lat_words(lat(c)),
                    rain
                ),
            );
        }
    }
    out
}
