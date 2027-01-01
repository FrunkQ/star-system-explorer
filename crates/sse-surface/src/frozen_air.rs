//! IF3: a world whose thin air is the breath of its own ice (Pluto,
//! Triton). The flow `sse.base.frozen-air` says whether it is, how much ice
//! there is and how dark haze makes it. The ice flows and pools in the
//! lowest ground: a clean bright plain that keeps turning over. Round it lies
//! ground in two sorts: where winter brings a night, its frost buries the
//! year's soot; on the belt between, where the Sun rises every day, the soot
//! stays (`winter_night`). Air rising off the plain lays frost on the land on
//! one side of it (`plain_apron`).
//!
//! Nothing here reads a world's name: an air too thick, too warm to freeze,
//! or none at all, and there is no such ice.

use crate::laws::{ask, held};
use crate::top_layer::{grain_albedos, mixed_reflectance, LayerMaterial, TopLayerSettings};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::sphere;
use sse_physics::starts;
use std::collections::BTreeMap;

/// How the ground of such a world is laid out (base surface pack,
/// `top_layer.frozen_air`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FrozenAirSettings {
    /// Rows of the map of frost round a plain, from pole to pole.
    pub rows: usize,
    /// Grains of the plain's ice, of winter frost, and of haze, µm.
    pub plain_grain_um: f64,
    pub winter_grain_um: f64,
    pub haze_grain_um: f64,
    /// A measured plain is smoother than this share of its world's roughest
    /// ground.
    pub smoother_than: f64,
    /// How far in height a plain's shore is spread, m.
    pub shore_m: f64,
    #[serde(default)]
    pub why: String,
}

/// What the flow says of one world.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Chain {
    /// How deep its ice would lie spread evenly, m.
    pub spread_m: f64,
    /// Share of a measured world its plain covers.
    pub plain_share: f64,
    pub haze_kg_m2_s: f64,
    /// Share of the haze that is red-brown, and of the plain's top that is.
    pub brown: f64,
    pub plain_haze: f64,
    /// Half a year of night's frost, the methane it leaves behind and the
    /// haze that falls in a year, kg/m².
    pub winter_kg_m2: f64,
    pub left_kg_m2: f64,
    pub haze_kg_m2: f64,
}

/// Runs `sse.base.frozen-air`; None where the air is not its own ice's
/// breath. In: ground and frost temperature (K), gravity, sunlight (W/m²),
/// the air's methane share, year (s), latent heat (J/kg), main gas (kg/mol);
/// and how hard the air presses, Pa.
pub fn chain(world: [f64; 8], air_pa: f64, thing: &str) -> Option<Chain> {
    let names = [
        "temperature",
        "frost",
        "gravity",
        "sunlight",
        "methane",
        "year",
        "latent",
        "gas",
    ];
    let ins: BTreeMap<String, f64> = names.iter().map(|k| k.to_string()).zip(world).collect();
    let flow = starts::base(
        "sse-surface.frozen-air",
        starts::WORLD_RESOLVED,
        starts::AIR_FROM_ICE,
    );
    let ran = flow
        .run(&ins, &[("atmosphere.surface_pressure", air_pa)], thing)
        .ok()?;
    let get = |k: &str| ran.published(k).filter(|x| x.is_finite());
    get(starts::AIR_FROM_ICE).filter(|x| *x > 0.0)?;
    Some(Chain {
        spread_m: get("icy.ice_thickness")?,
        plain_share: get("icy.plain_part")?,
        haze_kg_m2_s: get("icy.haze_rate")?,
        brown: get("icy.air_share")?,
        plain_haze: get("icy.haze_share")?,
        winter_kg_m2: get("icy.ice_mass")?,
        left_kg_m2: get("icy.methane_left")?,
        haze_kg_m2: get("icy.haze_mass")?,
    })
}

/// A place on the ground as the plain is sought: its share of the world, its
/// height (m) and, on a measured map, how rough it is (0 to 1).
#[derive(Clone, Copy, Debug)]
pub struct Spot {
    pub dir: [f64; 3],
    pub area: f64,
    pub height_m: f64,
    pub rough: Option<f64>,
}

/// The ground of a world whose air is its own ice's breath.
#[derive(Clone, Debug, PartialEq)]
pub struct FrozenAir {
    pub chain: Chain,
    /// The gas, by its plain name.
    pub gas: String,
    /// The top of the plain, m; the share of the world it covers.
    pub level_m: f64,
    pub plain_share: f64,
    /// A measured map already shows the ice's top.
    pub measured: bool,
    smoother_than: f64,
    shore_m: f64,
    /// Reflectance at 650, 550 and 450 nm of the plain, and of the land by
    /// how much of a whole winter's frost it gets ([`winter_of`]).
    pub plain: [f64; 3],
    land: Vec<[f64; 3]>,
    rows: usize,
    /// Frost laid beside the plain, row by row from the south pole.
    apron: Vec<f64>,
    /// Whether winter brings a night, by the sine of latitude from 0 to 1.
    night: Vec<f64>,
    key: u64,
}

const NIGHTS: usize = 256;
const SHADES: usize = 128;

/// The winter of row `k` of the land's colours: closer together where there
/// is little of it, as a little frost changes the most.
// plumbing: spaces a table's rows.
fn winter_of(k: usize) -> f64 {
    let x = k as f64 / SHADES as f64;
    x * x * x * x
}
/// How far the land's own unevenness moves the edges of frost and soot.
const RAGGED_RAD: f64 = 0.07;
/// How rough ground may be past the limit and still hold a little of a
/// plain's edge, as a share of the limit.
const ROUGH_EDGE: f64 = 0.3;

/// 1 well below the edge, 0 well above it, over `width`.
// plumbing: a ramp between two values.
fn under(x: f64, edge: f64, width: f64) -> f64 {
    ((edge - x) / width.max(1e-9) + 0.5).clamp(0.0, 1.0)
}

/// The level ice `deep_m` deep on average fills hollows to.
// plumbing: halves the span until the hollows hold that much.
fn fill_level(spots: &[Spot], deep_m: f64) -> f64 {
    let all: f64 = spots.iter().map(|s| s.area).sum();
    let ends = |g: fn(f64, f64) -> f64, a: f64| spots.iter().map(|s| s.height_m).fold(a, g);
    let (mut lo, mut hi) = (
        ends(f64::min, f64::INFINITY),
        ends(f64::max, f64::NEG_INFINITY) + deep_m,
    );
    for _ in 0..48 {
        let mid = 0.5 * (lo + hi);
        let held: f64 = spots
            .iter()
            .map(|s| s.area * (mid - s.height_m).max(0.0))
            .sum();
        if held < deep_m * all {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

/// The height under which a measured world's smooth ground covers `share`
/// of it.
// plumbing: counts area from the lowest ground up.
fn smooth_level(spots: &[Spot], share: f64, smoother_than: f64) -> f64 {
    use sse_core::order::Order as _;
    let all: f64 = spots.iter().map(|s| s.area).sum();
    let mut low: Vec<(f64, f64)> = spots
        .iter()
        .filter(|s| s.rough.is_some_and(|r| r < smoother_than))
        .map(|s| (s.height_m, s.area))
        .collect();
    low.order_by(|a, b| a.0.total_cmp(&b.0));
    let mut sum = 0.0;
    for (h, a) in &low {
        sum += a;
        if sum >= share * all {
            return *h;
        }
    }
    low.last().map_or(f64::NEG_INFINITY, |x| x.0)
}

/// What [`FrozenAir::new`] is made from.
pub struct Ground<'a> {
    pub chain: Chain,
    pub gas: &'a sse_climate::settings::Substance,
    pub lean_rad: f64,
    pub radius_m: f64,
    pub spots: &'a [Spot],
    pub measured: bool,
    pub key: u64,
}

impl FrozenAir {
    /// None where the pack has no ice or haze to draw it with.
    pub fn new(t: &TopLayerSettings, w: &Ground) -> Option<FrozenAir> {
        let s = t.frozen_air.as_ref()?;
        let c = w.chain;
        let level_m = if w.measured {
            smooth_level(w.spots, c.plain_share, s.smoother_than)
        } else {
            fill_level(w.spots, c.spread_m)
        };
        // Clean ice of any sort is clear: its grains' size is what differs.
        let role = |r: &str, um: f64| -> Option<(LayerMaterial, [f64; 3])> {
            let x = t.materials.iter().find(|x| x.role == r)?;
            let x = LayerMaterial {
                grain_um: um,
                ..x.clone()
            };
            let a = grain_albedos(&x)?;
            Some((x, a))
        };
        let soot = role("red", s.haze_grain_um)?;
        let (plain_ice, snow, pale) = (
            role("ice", s.plain_grain_um)?,
            role("ice", s.winter_grain_um)?,
            role("ice", s.haze_grain_um)?,
        );
        let plain = mixed_reflectance(&[
            (1.0 - c.plain_haze, &plain_ice.0, plain_ice.1),
            (c.plain_haze, &soot.0, soot.1),
        ]);
        // A year's brown and pale haze, in what this much of a whole winter's
        // frost leaves.
        let land = (0..=SHADES)
            .map(|k| {
                mixed_reflectance(&[
                    (c.haze_kg_m2 * c.brown, &soot.0, soot.1),
                    (c.haze_kg_m2 * (1.0 - c.brown), &pale.0, pale.1),
                    (c.left_kg_m2 * winter_of(k), &snow.0, snow.1),
                ])
            })
            .collect();
        let law = held("sse.icy.winter_night");
        let night = (0..=NIGHTS)
            .map(|k| ask(&law, &[k as f64 / NIGHTS as f64, w.lean_rad]))
            .collect();
        let mut out = FrozenAir {
            chain: c,
            gas: w.gas.name.clone(),
            level_m,
            plain_share: 0.0,
            measured: w.measured,
            smoother_than: s.smoother_than,
            shore_m: s.shore_m,
            plain,
            land,
            rows: s.rows.max(4),
            apron: vec![],
            night,
            key: w.key,
        };
        let all: f64 = w.spots.iter().map(|x| x.area).sum();
        let iced: f64 = w
            .spots
            .iter()
            .map(|x| x.area * out.plain_at(x.height_m, x.rough))
            .sum();
        out.plain_share = iced / all.max(1e-12);
        out.apron = out.lay_apron(w);
        Some(out)
    }

    /// How much of a place the plain covers: low ground, and on a measured
    /// map smooth ground.
    // plumbing: two ramps, one in height and one in roughness.
    fn plain_at(&self, height_m: f64, rough: Option<f64>) -> f64 {
        let low = under(height_m, self.level_m, self.shore_m);
        match rough {
            Some(r) => low * under(r, self.smoother_than, ROUGH_EDGE * self.smoother_than),
            None if self.measured => 0.0,
            None => low,
        }
    }

    // plumbing: bins the plain by cell, then walks each row the way the world turns.
    fn lay_apron(&self, w: &Ground) -> Vec<f64> {
        let (rows, cols) = (self.rows, 2 * self.rows);
        let (mut ice, mut area) = (vec![0.0; rows * cols], vec![0.0; rows * cols]);
        for s in w.spots {
            let (la, lo) = sphere::lat_lon_rad(s.dir);
            let j = ((la / m::PI + 0.5) * rows as f64).clamp(0.0, (rows - 1) as f64) as usize;
            let i = ((lo / (2.0 * m::PI)).rem_euclid(1.0) * cols as f64) as usize % cols;
            ice[j * cols + i] += s.area * self.plain_at(s.height_m, s.rough);
            area[j * cols + i] += s.area;
        }
        let law = held("sse.icy.plain_apron");
        let mut out = vec![0.0; rows * cols];
        for j in 0..rows {
            let la = ((j as f64 + 0.5) / rows as f64 - 0.5) * m::PI;
            let step = w.radius_m * m::cos(la) * 2.0 * m::PI / cols as f64;
            let fade = ask(&law, &[step, w.radius_m]);
            let mut x = 0.0;
            for i in 0..2 * cols {
                let k = j * cols + i % cols;
                let here = if area[k] > 0.0 { ice[k] / area[k] } else { 0.0 };
                x = f64::max(x * fade, here);
                out[k] = x;
            }
        }
        out
    }

    /// The ice's top where it lies over made ground; a measured map shows it
    /// already.
    pub fn filled(&self, height_m: f64) -> f64 {
        if self.measured {
            height_m
        } else {
            height_m.max(self.level_m)
        }
    }

    /// How much of its air's own ice lies at a place, kg/m²: the plain's own
    /// depth where it covers the ground, else a winter's frost where winter
    /// brings a night (`height_m`, `rough` as for [`FrozenAir::rgb`]).
    // plumbing: picks between two depths worked out already.
    pub fn ice_kg_m2(&self, dc: [f64; 3], height_m: f64, rough: Option<f64>) -> f64 {
        let n = dc[2].abs().min(1.0) * NIGHTS as f64;
        let frost = self.chain.winter_kg_m2 * self.night[m::round(n) as usize];
        // (Ground it fills stands at its top, the middle of its shore.)
        if self.plain_at(height_m, rough) > 0.45 {
            // The plain is hundreds of metres deep: any figure past the clear layer.
            frost.max(1.0e5)
        } else {
            frost
        }
    }

    /// Reflectance at 650, 550 and 450 nm of the ground at `dc`, `height_m`
    /// high and, on a measured map, this rough; `snow` is how much of it
    /// lying frost hides now.
    // plumbing: mixes the three grounds by their shares.
    pub fn rgb(&self, dc: [f64; 3], height_m: f64, rough: Option<f64>, snow: f64) -> [f64; 3] {
        let (rows, cols) = (self.rows, 2 * self.rows);
        let d = crate::ice_hops::ragged(self.key, RAGGED_RAD, dc);
        let n = d[2].abs().min(1.0) * NIGHTS as f64;
        let night = self.night[m::round(n) as usize];
        let (la, lo) = sphere::lat_lon_rad(d);
        let y = ((la / m::PI + 0.5) * rows as f64 - 0.5).clamp(0.0, (rows - 1) as f64);
        let x = ((lo / (2.0 * m::PI)).rem_euclid(1.0) * cols as f64 - 0.5).rem_euclid(cols as f64);
        let (j, i) = ((y as usize).min(rows - 2), (x as usize).min(cols - 1));
        let (v, u) = (y - j as f64, x - i as f64);
        let row = |j: usize| {
            self.apron[j * cols + i] * (1.0 - u) + self.apron[j * cols + (i + 1) % cols] * u
        };
        let apron = row(j) * (1.0 - v) + row(j + 1) * v;
        let (land, clean) = (self.land_at(night.max(apron)), self.land_at(1.0));
        // The belt's dark ground stays too warm for frost to lie.
        let snow = if night > 0.0 {
            snow.clamp(0.0, 1.0)
        } else {
            0.0
        };
        let plain = self.plain_at(height_m, rough);
        core::array::from_fn(|k| {
            let land = land[k] + (clean[k] - land[k]) * snow;
            land + (self.plain[k] - land) * plain
        })
    }

    /// Reflectance at 650, 550 and 450 nm of land that gets this much of a
    /// whole winter's frost: 0 on the belt where the Sun rises every day.
    // plumbing: reads a worked-out table between its rows.
    pub fn land_at(&self, winter: f64) -> [f64; 3] {
        let x = m::sqrt(m::sqrt(winter.clamp(0.0, 1.0))) * SHADES as f64;
        let k = (x as usize).min(SHADES - 1);
        let u = x - k as f64;
        core::array::from_fn(|j| self.land[k][j] + (self.land[k + 1][j] - self.land[k][j]) * u)
    }

    /// One plain sentence for the world's record.
    pub fn say(&self) -> String {
        let pct = |x: f64| m::round(x * 100.0);
        format!(
            "Its air is the breath of its own {} ice: enough to lie {:.0} m deep all over, it flows into the lowest ground and covers {}% of the world, bright (reflectance {:.2} at 550 nm) because it keeps turning over. Haze settles at {:.1e} kg/m² a second, {}% of it red-brown; each winter's night buries it under {:.0} kg/m² of frost ({:.2}), and where the Sun rises every day it stays ({:.2}).",
            self.gas,
            self.chain.spread_m,
            pct(self.plain_share),
            self.plain[1],
            self.chain.haze_kg_m2_s,
            pct(self.chain.brown),
            self.chain.winter_kg_m2,
            self.land_at(1.0)[1],
            self.land_at(0.0)[1],
        )
    }
}

/// What the flow says of a world with this climate; with the gas its air is
/// made of. None where its air is not its own ice's breath.
pub fn of_climate<'a>(
    s: &'a sse_climate::settings::ClimateSettings,
    c: &sse_climate::conditions::Conditions,
) -> Option<(Chain, &'a sse_climate::settings::Substance)> {
    if !c.solid_surface || c.pressure_bar <= 0.0 {
        return None;
    }
    let (gas, frost) = sse_climate::ebm::main_gas_freezes(s, c)?;
    let world = [
        c.t_surface_k,
        frost,
        c.gravity_m_s2,
        c.flux_w_m2,
        c.gases.get("ch4").copied().unwrap_or(0.0),
        c.year_days * sse_core::sheet::DAY,
        gas.latent_j_kg,
        gas.molar_kg,
    ];
    chain(world, c.pressure_bar * 1.0e5, &c.address.to_string()).map(|x| (x, gas))
}

#[cfg(test)]
#[path = "frozen_air_tests.rs"]
mod tests;
