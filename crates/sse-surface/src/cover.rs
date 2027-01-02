//! S7: cover, deposits, the built layer, aerostats and the GM's reshape events
//! (surface design section 4: L3 cover and L5 built layer; the GM editing
//! paragraph). Named features (L4) are in [`crate::named`].
//!
//! Everything here is a rule over facts the earlier stages already hold, so a
//! tile stays a pure function of the world and its key:
//!
//! - **Climate**: the one climate (W7a, [`crate::climate`]): mean temperature
//!   by latitude from the energy balance in `sse-climate` (North 1975),
//!   falling with height at the adiabatic lapse rate g / c_p (moist worlds
//!   about two thirds of it).
//! - **Wind and wetness**: each band's wetness is the climate's rain against
//!   its wettest band, and its prevailing wind is the shared circulation's
//!   (reversed on a backward-spinning world); the wind carries moisture
//!   inland, losing it with distance from the sea and over high ground (rain
//!   shadow).
//! - **Ice**: sea ice and land ice below thresholds of mean temperature (land
//!   ice needs it colder where it is dry); on dry worlds ice survives only
//!   where colder than a cold trap.
//! - **Deposits**: ores where the plate history put arcs, collisions and flood
//!   basalts; nickel under big impact melt sheets; buried carbon where life
//!   and thick sediment meet; ice in permanently shadowed polar craters.
//! - **Colour** from material and cover, so the globe and the ground agree.
//! - **Built layer**: settlements, ports, mines and bases placed by pack rules
//!   (scored on water, flat ground, temperature, resources, coast) or by hand.
//! - **Aerostats**: the altitude band where an air profile (adiabat to the
//!   0.1 bar tropopause, isothermal above) gives tolerable pressure and
//!   temperature, drifting with that band's wind.
//! - **Reshape**: the GM raises ranges, drops craters, floods basins, pins
//!   heights and places bases. Each is an authored, dated event, stamped
//!   impossible when it contradicts the physics but kept.

use crate::atlas::{Atlas, COVERS, MATERIALS};
use crate::climate::WorldClimate;
use crate::impacts::Crater;
use crate::laws;
use crate::regimes::Landform;
use crate::{Range, SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::order::Order as _;
use sse_core::{math as m, sphere};
use std::collections::BTreeMap;

pub const COVER_VERSION: &str = "surface-cover-v1";

/// Deposit kinds, in the order of a tile's `deposit` codes (0 is none).
pub const DEPOSITS: [&str; 7] = [
    "none",
    "copper-arc",
    "gold-orogenic",
    "nickel-flood",
    "nickel-impact",
    "carbon-buried",
    "ice-shadowed",
];

const R_GAS: f64 = sse_core::sheet::R_GAS;

// ---------------------------------------------------------------- settings

/// A gas guess for a world's air until an atmosphere stage exists: the first
/// entry whose conditions hold is used.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Gas {
    pub gas: String,
    pub molar_kg: f64,
    pub cp_j_kg_k: f64,
    #[serde(default)]
    pub giant: bool,
    #[serde(default)]
    pub min_bar: f64,
    #[serde(default)]
    pub min_t_k: f64,
    #[serde(default)]
    pub max_t_k: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AerostatSettings {
    /// Tolerable pressure, bar (buoyancy and an unpressurised gondola).
    pub p_bar: [f64; 2],
    /// Tolerable temperature, K.
    pub t_k: [f64; 2],
    /// Drift wind at the band when nothing better is known, m/s.
    pub wind_m_s: f64,
    pub step_m: f64,
    pub source: String,
}

/// One kind of built feature placed by rule.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BuiltKind {
    pub kind: String,
    pub radius_km: f64,
    pub min_spacing_km: f64,
    /// Count per million km² of land (before `max`).
    pub per_mkm2: f64,
    pub max: u32,
    /// Score weights by factor: water, coast, flat, temperate, low, resource, equator.
    pub weights: BTreeMap<String, f64>,
    /// Conditions on t_k, height_m, lat_abs_deg, land, coast, deposit.
    #[serde(default)]
    pub needs: BTreeMap<String, Range>,
    #[serde(default)]
    pub source: String,
}

pub const BUILT_FACTORS: [&str; 7] = [
    "water",
    "coast",
    "flat",
    "temperate",
    "low",
    "resource",
    "equator",
];
pub const BUILT_NEEDS: [&str; 6] = ["t_k", "height_m", "lat_abs_deg", "land", "coast", "deposit"];

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CoverSettings {
    /// Below this surface pressure there is no lapse with height, bar.
    pub lapse_min_bar: f64,
    pub moist_lapse_fraction: f64,
    pub tropopause_bar: f64,
    pub land_ice_k: f64,
    /// Land ice needs this much colder where it is fully dry, K.
    pub ice_dry_k: f64,
    pub ice_albedo: f64,
    pub grid_deg: f64,
    /// Wet ground darkens by up to this fraction.
    pub wet_darkening: f64,
    /// Polar craters can hold ice below this surface pressure, bar.
    pub shadow_ice_max_bar: f64,
    pub impact_ore_km: f64,
    pub arc_ore_myr: [f64; 2],
    pub orogenic_gold_min_myr: f64,
    pub colours: BTreeMap<String, [u8; 3]>,
    pub deposits: BTreeMap<String, String>,
    /// MP8: what each deposit kind holds (an ore process's enrichment over
    /// the crust); absent kinds hold nothing counted yet.
    #[serde(default)]
    pub ores: Ores,
    pub gases: Vec<Gas>,
    pub aerostat: AerostatSettings,
    pub built: Vec<BuiltKind>,
}

impl CoverSettings {
    /// Refuse settings that name unknown deposit kinds, factors or conditions.
    pub fn check(&self) -> Result<(), String> {
        for k in self.deposits.keys() {
            if !DEPOSITS.contains(&k.as_str()) {
                return Err(format!("cover: unknown deposit kind {k}"));
            }
        }
        for k in self.ores.kinds.keys() {
            if !DEPOSITS.contains(&k.as_str()) {
                return Err(format!("cover: ores name unknown deposit kind {k}"));
            }
        }
        for b in &self.built {
            for w in b.weights.keys() {
                if !BUILT_FACTORS.contains(&w.as_str()) {
                    return Err(format!("built kind {} weighs unknown factor {w}", b.kind));
                }
            }
            for q in b.needs.keys() {
                if !BUILT_NEEDS.contains(&q.as_str()) {
                    return Err(format!("built kind {} needs unknown quantity {q}", b.kind));
                }
            }
        }
        if self.gases.is_empty() {
            return Err("cover: no gas guesses".into());
        }
        Ok(())
    }
}

fn holds(r: &Range, v: f64) -> bool {
    r.min.is_none_or(|lo| v >= lo) && r.max.is_none_or(|hi| v <= hi)
}

// ---------------------------------------------------------------- air

/// A world's air as S7 reads it: surface pressure and temperature, and the
/// gas's molar mass and heat capacity (guessed from the pack until an
/// atmosphere stage exists).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Air {
    pub pressure_bar: f64,
    /// At the datum; for a giant, at the 1 bar level.
    pub t_surface_k: f64,
    pub gas: String,
    pub molar_kg: f64,
    pub cp_j_kg_k: f64,
    /// Water vapour condenses in it (moist lapse).
    pub moist: bool,
    pub giant: bool,
}

impl Air {
    pub fn guess(s: &CoverSettings, env: &SurfaceEnvelope, pressure_bar: f64, oceans: bool) -> Air {
        let giant = env.kind == "cloud-deck";
        let p = if giant { 1.0 } else { pressure_bar };
        let t = env.t_surface_now_k;
        let g = s
            .gases
            .iter()
            .find(|g| {
                g.giant == giant
                    && p >= g.min_bar
                    && t >= g.min_t_k
                    && g.max_t_k.is_none_or(|x| t <= x)
            })
            .unwrap_or(&s.gases[s.gases.len() - 1]);
        Air {
            pressure_bar: p,
            t_surface_k: t,
            gas: g.gas.clone(),
            molar_kg: g.molar_kg,
            cp_j_kg_k: g.cp_j_kg_k,
            moist: oceans,
            giant,
        }
    }

    /// A world's air: weighed by its own gases (`gases`, else what its record holds), and guessed from its pressure and
    /// warmth only where nothing says what it is made of.
    pub fn of(
        s: &crate::SurfaceSettings,
        env: &SurfaceEnvelope,
        b: &crate::Body,
        gases: Option<&std::collections::BTreeMap<String, f64>>,
    ) -> Air {
        let mut air = Air::guess(&s.cover, env, b.pressure_bar, b.oceans > 0.0);
        let mix = gases.filter(|g| !g.is_empty()).unwrap_or(&b.air);
        let Some(kg) = sse_climate::air_heat::mix_molar_kg(&s.climate, mix) else {
            return air;
        };
        air.molar_kg = kg;
        air.cp_j_kg_k = sse_climate::air_heat::mix_cp_molar(&s.climate, mix, air.t_surface_k) / kg;
        // Its name is the listed air's nearest to it in weight, which stands for it where only a name is read.
        let off = |g: &&Gas| (g.molar_kg - kg).abs();
        let near = s.cover.gases.iter().filter(|g| g.giant == air.giant);
        if let Some(g) = near.min_by(|a, b| off(a).total_cmp(&off(b))) {
            air.gas = g.gas.clone();
        }
        air
    }

    /// Lapse rate, K per km: g / c_p, times the moist fraction on wet worlds.
    pub fn lapse_k_km(&self, s: &CoverSettings, g: f64) -> f64 {
        if self.pressure_bar < s.lapse_min_bar {
            return 0.0;
        }
        self.churned_lapse_k_km(s, g)
    }

    /// The same of an air however thin, as far up as it churns.
    pub fn churned_lapse_k_km(&self, s: &CoverSettings, g: f64) -> f64 {
        let f = if self.moist {
            s.moist_lapse_fraction
        } else {
            1.0
        };
        f * g / self.cp_j_kg_k * 1000.0
    }

    /// Temperature (K) and pressure (bar) at height z above the datum, m:
    /// the adiabat up to the tropopause pressure, isothermal above (Robinson
    /// and Catling 2014). Below the datum (giants) the adiabat continues.
    pub fn profile(&self, s: &CoverSettings, g: f64, z_m: f64) -> (f64, f64) {
        let x = [
            self.t_surface_k,
            self.pressure_bar,
            self.molar_kg,
            self.lapse_k_km(s, g) / 1000.0,
            g,
            s.tropopause_bar,
            z_m,
        ];
        let [t, p] = laws::ask_all(&laws::held("sse.surface.air_column"), &x);
        (t, p)
    }
}

// ---------------------------------------------------------------- climate

/// The mean climate S7 reads cover from: the one climate (W7a) and the
/// facts about the world's liquid cover needs.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ClimateModel {
    pub world: WorldClimate,
    /// Liquid at the surface by the data sheet's plain name ("water",
    /// "methane", "helium"...) or none: the one climate's liquid when it
    /// names one, else water above 200 K and methane below.
    pub liquid: Option<String>,
    /// The world holds water at all (oceans or ice).
    pub water: bool,
    pub pressure_bar: f64,
    pub why: Vec<String>,
    /// EW1: per row of the air grid, south to north, the share of air
    /// that has come over land averaged over the row's land (PQ15's
    /// `air_land`); empty without land and sea.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub air_land_mean: Vec<f64>,
}

impl ClimateModel {
    /// IC1: whether ice of any of the air's gases lasts the year at a
    /// latitude (radians), read off the climate's band there.
    pub fn ice_lasts_at(&self, lat: f64) -> bool {
        let k = &self.world.climate;
        let n = k.lat_deg.len();
        if n == 0 {
            return false;
        }
        let j = ((lat.to_degrees() + 90.0) / 180.0 * n as f64).clamp(0.0, (n - 1) as f64) as usize;
        k.lasting_ice
            .iter()
            .any(|li| li.lasts.get(j).copied().unwrap_or(false))
    }

    /// The same world's climate under other conditions (TP11: another date
    /// of its star's life), whose main gas is `gas`. A climate is worked out
    /// from its conditions alone (KR2); a date only labels it, and none is
    /// given here.
    pub fn under(
        &self,
        cs: &sse_climate::ClimateSettings,
        c: &sse_climate::Conditions,
        gas: &str,
    ) -> Self {
        let mut out = self.clone();
        out.world.climate = (*sse_climate::climate::orbit_kept(cs, c, 0.0)).clone();
        if self.world.climate.conditions.liquid.is_some() && c.liquid.is_none() {
            (out.liquid, out.water) = (None, false);
        }
        out.pressure_bar = c.pressure_bar;
        out.why = climate_says(&out.world, gas);
        out
    }

    /// Mean temperature at latitude (radians) and height above the datum (m).
    pub fn t_at(&self, lat: f64, h_m: f64) -> f64 {
        self.world.t_at(lat, h_m)
    }

    /// Wetness from the climate's rain alone at a latitude: 1 in the wettest
    /// band, 0 where nothing falls.
    pub fn band_wetness(&self, lat: f64) -> f64 {
        self.world.wetness(lat)
    }

    /// Share of its band's rain a place gets, 0 to 1, from its own wetness
    /// (`Layers::wetness`).
    pub fn rain_share(&self, lat: f64, wet: f64) -> f64 {
        let band = self.band_wetness(lat);
        if band > 0.0 {
            (wet / band).clamp(0.0, 1.0)
        } else {
            1.0
        }
    }

    /// Whether the prevailing surface wind at a latitude blows from the east.
    pub fn easterly(&self, lat: f64) -> bool {
        self.world.easterly(lat)
    }

    pub fn lapse_k_km(&self) -> f64 {
        self.world.lapse_k_km
    }

    /// PQ15: the season temperatures at a latitude (radians) and height (m),
    /// one per season of the climate, for ground whose air is `land` parts
    /// land-borne (0: straight off the sea, 1: long over land). The climate's
    /// land and sea columns (W7c) are mixed by that share, the way a place's
    /// temperature mixes its land and ocean end members (McKinnon et al. 2013,
    /// doi:10.1175/JCLI-D-13-00021.1); a world without both columns reads its band.
    pub fn season_temps(&self, lat: f64, h_m: f64, land: Option<f64>) -> Vec<f64> {
        (0..self.world.climate.seasons.len())
            .map(|i| self.season_temp(i, lat, h_m, land))
            .collect()
    }

    /// One season's entry of [`Self::season_temps`].
    fn season_temp(&self, i: usize, lat: f64, h_m: f64, land: Option<f64>) -> f64 {
        let k = &self.world.climate;
        let la = lat.to_degrees();
        let cool = self.world.lapse_k_km * h_m.max(0.0) / 1000.0;
        let n = k.lat_deg.len();
        let s = &k.seasons[i];
        let t = match land {
            Some(c) if s.t_land_k.len() == n && s.t_sea_k.len() == n => {
                let ts = k.lerp(&s.t_sea_k, la);
                let c = c.clamp(0.0, 1.0);
                let d = k.lerp(&s.t_land_k, la) - ts;
                ts + c * self.inland(i, la, c, d)
            }
            _ => k.lerp(&s.t_k, la),
        };
        t - cool - self.chill(i, la, land)
    }

    /// SA1: how much colder than well-mixed air the ground and the air on it stand in season `i` at latitude `la`
    /// (degrees), K, where a share `land` of the air is the land's (the band's own share where it is not known).
    fn chill(&self, i: usize, la: f64, land: Option<f64>) -> f64 {
        let k = &self.world.climate;
        let (s, n) = (&k.seasons[i], k.lat_deg.len());
        if s.chill_land_k.len() != n {
            return 0.0;
        }
        let over_land = k.lerp(&s.chill_land_k, la);
        if s.chill_sea_k.len() != n {
            return over_land;
        }
        let share = land.unwrap_or_else(|| k.lerp(&k.land, la));
        let c = share.clamp(0.0, 1.0);
        c * over_land + (1.0 - c) * k.lerp(&s.chill_sea_k, la)
    }

    /// EW1: the land departure from the sea, K, that air a share `c` over
    /// land carries in season `i` (the coupling and storage are the same in
    /// every season) at latitude `la` (degrees), given the
    /// band land column's departure `d`. The year's mean departure is the
    /// band's; the season's swing about it grows inland as the air keeps
    /// less of the sea's damping (block `sse.climate.continental_swing`).
    pub(crate) fn inland(&self, i: usize, la: f64, c: f64, d: f64) -> f64 {
        let k = &self.world.climate;
        let n = k.lat_deg.len();
        let s = &k.seasons[i];
        let (a, nr) = (&k.annual, self.air_land_mean.len());
        if s.land_coupling_w_m2_k.len() != n
            || a.t_land_k.len() != n
            || nr == 0
            || k.land.len() != n
        {
            return d;
        }
        let mean = k.lerp(&a.t_land_k, la) - k.lerp(&a.t_sea_k, la);
        let f = k.lerp(&k.land, la);
        if f <= 1e-6 {
            return d;
        }
        let x = ((la + 90.0) / 180.0 * nr as f64 - 0.5).clamp(0.0, (nr - 1) as f64);
        let r = (m::floor(x) as usize).min(nr - 1);
        let r1 = (r + 1).min(nr - 1);
        let cb = self.air_land_mean[r]
            + (self.air_land_mean[r1] - self.air_land_mean[r]) * (x - r as f64);
        let kl = k.lerp(&s.land_coupling_w_m2_k, la) / f;
        let g = sse_physics::run(
            "sse.climate.continental_swing",
            &[s.b_w_m2_k, kl, s.land_swing_w_m2_k, c, cb],
        )
        .map(|o| o[0])
        .unwrap_or(1.0);
        mean + g * (d - mean)
    }

    /// PQ15: the temperature at a latitude (radians), height (m) and share
    /// of land-borne air, at a phase of the year (0 = northern spring; season
    /// k's state holds at (k + ½)/n, linear between), or the annual mean
    /// when no phase is given.
    pub fn t_local(&self, lat: f64, h_m: f64, land: Option<f64>, phase: Option<f64>) -> f64 {
        let ns = self.world.climate.seasons.len();
        if ns == 0 || land.is_none() && phase.is_none() {
            return self.t_at(lat, h_m);
        }
        match phase {
            None => self.season_temps(lat, h_m, land).iter().sum::<f64>() / ns as f64,
            Some(p) => {
                let x = (p - m::floor(p)) * ns as f64 - 0.5;
                let k0 = m::floor(x);
                let f = x - k0;
                let i0 = (k0 as i64).rem_euclid(ns as i64) as usize;
                let i1 = (i0 + 1) % ns;
                // Only the two seasons either side are read (KR5).
                let (t0, t1) = (
                    self.season_temp(i0, lat, h_m, land),
                    self.season_temp(i1, lat, h_m, land),
                );
                t0 + (t1 - t0) * f
            }
        }
    }
}

/// What a climate is and why, in its own numbers.
fn climate_says(w: &WorldClimate, gas: &str) -> Vec<String> {
    let k = &w.climate;
    let n = k.lat_deg.len();
    let c = &k.circulation;
    let mut why = vec![
        format!(
            "mean {:.0} K; equator {:.0} K, poles {:.0} K and {:.0} K (the one climate's energy balance, North 1975)",
            k.conditions.t_surface_k,
            k.t_k[n / 2],
            k.t_k[0],
            k.t_k[n - 1]
        ),
        format!(
            "{} circulation cell(s) per hemisphere from a spin of {:.1} h{}",
            c.cells,
            k.conditions.rotation_hours.abs(),
            if k.conditions.retrograde() {
                " (backwards)"
            } else {
                ""
            }
        ),
        format!(
            "air cools {:.2} K per km with height ({})",
            w.lapse_k_km, gas
        ),
    ];
    why.extend(k.conditions.built.iter().map(sse_climate::BuiltFlux::why));
    for a in &w.assumed {
        why.push(format!("assumed: {a}"));
    }
    why
}

fn climate(w: &WorldClimate, inp: &CoverInputs, any_liquid: Option<String>) -> ClimateModel {
    ClimateModel {
        world: w.clone(),
        liquid: any_liquid,
        water: inp.water,
        pressure_bar: inp.air.pressure_bar,
        why: climate_says(w, &inp.air.gas),
        air_land_mean: vec![],
    }
}

// ---------------------------------------------------------------- inputs and layers

/// What S7 reads beyond the atlas and envelope.
#[derive(Clone, Debug)]
pub struct CoverInputs<'a> {
    pub air: Air,
    /// The world holds water (oceans now, or a water fraction).
    pub water: bool,
    /// The one climate (W7a): the same one wear read.
    pub climate: &'a WorldClimate,
    /// Biosphere productivity relative to Earth's (0: lifeless).
    pub life: f64,
    pub plates: Option<&'a crate::plates::PlateHistory>,
    pub reshape: Vec<Reshape>,
    /// Built kinds to place by rule (the pack's names); empty for an unsettled world.
    pub settle: Vec<String>,
}

/// MP8: how deposits hold elements (`sse.composition.deposit_amount`): the
/// block's own depth and ore share say how much of a footprint's crust is ore;
/// its grade is the crust's concentration times the kind's enrichment here.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Ores {
    /// Per deposit kind, each element's grade over the crust's (enrichment).
    #[serde(default)]
    pub kinds: BTreeMap<String, BTreeMap<String, f64>>,
    /// Where the grades and the share come from.
    #[serde(default)]
    pub references: Vec<String>,
}

/// A deposit at a place (cell deposits live on the plate grid).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Deposit {
    pub id: String,
    pub kind: String,
    pub dir: [f64; 3],
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_km: f64,
    pub cause: String,
}

/// A settlement, port, mine, base or anything else built.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Built {
    pub id: String,
    pub kind: String,
    pub dir: [f64; 3],
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_km: f64,
    #[serde(default)]
    pub name: Option<String>,
    /// "rule" or "gm".
    pub placed_by: String,
    pub at_myr: f64,
    pub why: Vec<String>,
    #[serde(default)]
    pub impossible: Option<String>,
}

/// A flooded basin: below `level_m` within the radius is under liquid.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Flood {
    pub id: String,
    pub dir: [f64; 3],
    pub radius_km: f64,
    pub level_m: f64,
    /// Index into COVERS.
    pub cover: u8,
}

/// A GM edit. Every one is an authored event with a date (Myr since the
/// world formed); it shows only at epochs at or after its date.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "kebab-case")]
pub enum Reshape {
    RaiseRange {
        id: String,
        from: [f64; 2],
        to: [f64; 2],
        height_m: f64,
        width_km: f64,
        at_myr: f64,
    },
    DropCrater {
        id: String,
        lat_deg: f64,
        lon_deg: f64,
        d_km: f64,
        at_myr: f64,
    },
    FloodBasin {
        id: String,
        lat_deg: f64,
        lon_deg: f64,
        radius_km: f64,
        level_m: f64,
        at_myr: f64,
    },
    /// Fix the height at a place; the terrain flows around it.
    Pin {
        id: String,
        lat_deg: f64,
        lon_deg: f64,
        height_m: f64,
        radius_km: f64,
        at_myr: f64,
    },
    PlaceBase {
        id: String,
        kind: String,
        lat_deg: f64,
        lon_deg: f64,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        radius_km: Option<f64>,
        at_myr: f64,
    },
}

impl Reshape {
    pub fn id(&self) -> &str {
        match self {
            Reshape::RaiseRange { id, .. }
            | Reshape::DropCrater { id, .. }
            | Reshape::FloodBasin { id, .. }
            | Reshape::Pin { id, .. }
            | Reshape::PlaceBase { id, .. } => id,
        }
    }
    pub fn at_myr(&self) -> f64 {
        match self {
            Reshape::RaiseRange { at_myr, .. }
            | Reshape::DropCrater { at_myr, .. }
            | Reshape::FloodBasin { at_myr, .. }
            | Reshape::Pin { at_myr, .. }
            | Reshape::PlaceBase { at_myr, .. } => *at_myr,
        }
    }
}

/// What became of a GM edit.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Applied {
    pub id: String,
    pub op: String,
    pub at_myr: f64,
    /// Shown at this epoch (false when dated after it).
    pub shown: bool,
    pub note: String,
    /// Why the physics would not allow it (the edit stays, tagged).
    #[serde(default)]
    pub impossible: Option<String>,
}

/// A pin waiting for the atlas to measure the height it must correct.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PendingPin {
    pub id: String,
    pub dir: [f64; 3],
    pub height_m: f64,
    pub radius_km: f64,
    pub at_myr: f64,
}

/// S7's layers on one atlas.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Layers {
    pub address: String,
    pub epoch_myr: f64,
    pub climate: ClimateModel,
    pub air: Air,
    /// Moisture on a latitude-longitude grid, 0 to 255, rows from the south.
    pub grid_deg: f64,
    pub wet: Vec<u8>,
    /// Cells per face of the plate grid the cell deposits sit on (0: none).
    pub cell_n: u32,
    /// Cell deposits on the plate grid (codes into DEPOSITS), when plates moved.
    pub cell_deposit: Vec<u8>,
    pub deposits: Vec<Deposit>,
    pub built: Vec<Built>,
    pub built_kinds: Vec<String>,
    pub landforms: Vec<Landform>,
    pub craters: Vec<Crater>,
    pub floods: Vec<Flood>,
    pub pins: Vec<PendingPin>,
    pub applied: Vec<Applied>,
    /// Colours by material and cover name.
    pub colours: BTreeMap<String, [u8; 3]>,
    /// Clean ice's own albedo: sea ice, fallen snow, and any frost whose own
    /// is not measured.
    pub ice_albedo: f64,
    /// IC4: the albedo of the air's frost lying here, and of the ice the
    /// climate keeps all year: the ones the climate's own energy balance
    /// used (`exchange.frost_albedo`, IC1), so the picture and the climate
    /// reflect alike.
    pub frost_albedo: f64,
    pub lasting_albedo: f64,
    pub land_ice_k: f64,
    /// Where the sea freezes, K (the substance door; 0 with no sea).
    pub sea_ice_k: f64,
    /// EW1: how far below [`Layers::sea_ice_k`] a sea is wholly covered by
    /// its ice, K: nearer its freezing point only part of it is (the
    /// climate's own ice-edge width, `ice.width_k`); 0: the edge is a line.
    #[serde(default)]
    pub sea_ice_full_k: f64,
    /// EW1: where half the sea is ice, K: the climate's own edge,
    /// `ice.edge_below_freezing_k` under [`Layers::sea_ice_k`].
    #[serde(default)]
    pub sea_ice_edge_k: f64,
    /// The sea's phase lines (the substance door), for floods.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sea: Option<crate::climate::Sea>,
    pub ice_dry_k: f64,
    pub wet_darkening: f64,
    /// Tolerance terms for authored craters: (diameter km, fresh relief m).
    pub crater_relief: Vec<(f64, f64)>,
    /// Largest |height| a range or pin can stand at this gravity, m.
    pub max_relief_m: f64,
    /// The world has a solid surface for cover (not a giant's cloud deck).
    pub solid: bool,
    /// For authored craters' tolerances.
    pub impact_settings: crate::impacts::ImpactSettings,
    pub gravity: f64,
    /// PQ15: share of each grid cell's air that has come over land, 0 to
    /// 255 (rows from the south); empty on a world without land and sea.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub air_land: Vec<u8>,
    /// EW1: each sea cell's own temperature less its band's, centi-kelvin,
    /// season by season (all of one season's cells, rows from the south,
    /// then the next); empty on a world without currents
    /// (`ocean_cover::sea_field`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub current: Vec<i16>,
    /// OC1: the gyres' warm and cold current lines for maps and diagrams.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub currents: Vec<crate::ocean_cover::CurrentLine>,
    /// PQ15: the rules lying snow follows, on a world with a surface liquid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snow: Option<sse_climate::water::SnowRules>,
    /// PQ15: depth of the air's frost on the ground (W8's exchange) at the end
    /// of each season, per band of the climate, m.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub frost_m: Vec<Vec<f64>>,
    /// PQ15c: the share of ground lying snow or frost hides (block
    /// `sse.surface.snow_cover_fraction`), read off the block at even depths
    /// from 0 to `cover_top_m` (the depth past which it hides all but a
    /// thousandth), so a sample interpolates the block's own curve.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cover_share: Vec<f64>,
    #[serde(default)]
    pub cover_top_m: f64,
    /// PQ19: share of each grid cell's bare ground under a dust mantle, 0
    /// to 255 (rows from the south; block `sse.surface.dust_mantle`); empty
    /// on a world with no air or no ground.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dust: Vec<u8>,
    /// PQ19d: what the winds lift by latitude, height and slope, for the
    /// mantle between the grid's cells.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dust_winds: Option<DustWinds>,
    /// PQ6b: bare rock's 550 nm reflectance under air, by material index
    /// (`ice_ground::under_air_optics`, from base-surface `ground`): what
    /// the wind sweeps bare of its dust mantle is unweathered rock.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rock: Vec<(u8, f64)>,
}

/// Depths at which a world reads its snow cover share off the block (PQ15c).
const COVER_STEPS: usize = 256;

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// PQ19c, PQ19d: the ground's slope round a place over `reach` radians,
/// from four heights half of it away (the sea's surface counts as level with
/// the place): the slope's sine and the unit vector (east, north) pointing
/// straight downhill. `ground` gives a direction's height and whether liquid
/// stands there, `h` the place's own.
// plumbing: the slope of four heights, geometry.
fn slope_round(
    ground: &mut dyn FnMut([f64; 3]) -> (f64, bool),
    v: [f64; 3],
    h: f64,
    reach: f64,
    radius_m: f64,
) -> (f64, f64, f64) {
    let w = m::sqrt(v[0] * v[0] + v[1] * v[1]);
    let e = if w > 1e-9 {
        [-v[1] / w, v[0] / w, 0.0]
    } else {
        [0.0, 1.0, 0.0]
    };
    let n = cross(v, e);
    let (c, s) = (m::cos(reach / 2.0), m::sin(reach / 2.0));
    let mut at = |t: [f64; 3], by: f64| {
        let (z, wet) = ground([0, 1, 2].map(|q| v[q] * c + t[q] * by));
        if wet {
            h
        } else {
            z
        }
    };
    let d = (reach * radius_m).max(1e-9);
    let gx = (at(e, s) - at(e, -s)) / d;
    let gy = (at(n, s) - at(n, -s)) / d;
    let t2 = gx * gx + gy * gy;
    if t2 <= 0.0 {
        return (0.0, 0.0, 0.0);
    }
    let t = m::sqrt(t2);
    (m::sqrt(t2 / (1.0 + t2)), -gx / t, -gy / t)
}

/// PQ19d: the night's drainage over the whole world, as far as it does not
/// hang on the place: what [`Drainage::at`] tells of one is its share.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Drainage {
    /// The widest a slope is taken over, radians.
    pub reach: f64,
    brunt_s: f64,
    night_s: f64,
    g: f64,
    /// A full-speed start, off the block, to take shares of.
    full: f64,
    /// By row of the grid, from the south: its full speed, m/s.
    speed: Vec<f64>,
}

/// The drainage down a slope a kelvin of cooling sets going in air at 200 K: any temperature will do where only the
/// start from rest is read off it.
fn unit_drain(g: f64, brunt_s: f64, sin_a: f64, night_s: f64) -> f64 {
    let of = [1.0, 200.0, g, brunt_s, sin_a, night_s];
    sse_physics::run("sse.climate.slope_wind", &of).map_or(0.0, |o| o[0])
}

/// The widths a slope is taken over, as shares of the widest.
const SLOPE_WIDTHS: [f64; 3] = [1.0, 0.25, 0.0625];

impl Drainage {
    /// The narrowest a slope is taken over, radians.
    pub fn narrowest(&self) -> f64 {
        self.reach * SLOPE_WIDTHS[SLOPE_WIDTHS.len() - 1]
    }

    /// The night's drainage at a place as a share of its full speed, and the
    /// east part of the way it runs: the strongest its slopes of any width give
    /// it, each as fast as the air's fall down it makes it (block
    /// `sse.climate.slope_wind_fall`) and the night's length lets it start
    /// (`sse.climate.slope_wind`). So a tall steep wall sets its own wind going
    /// within its few kilometres, and a gentle flank needs hundreds.
    fn at(
        &self,
        ground: &mut dyn FnMut(f64, [f64; 3]) -> (f64, bool),
        v: [f64; 3],
        lat_deg: f64,
        h: f64,
        radius_m: f64,
    ) -> (f64, f64) {
        let n = self.speed.len();
        let row = ((lat_deg + 90.0) / 180.0 * n as f64 - 0.5).clamp(0.0, (n - 1) as f64);
        let i = (row as usize).min(n.max(2) - 2);
        let next = self.speed[(i + 1).min(n - 1)];
        let speed = self.speed[i] + (next - self.speed[i]) * (row - i as f64);
        let (mut share, mut east) = (0.0, 0.0);
        if speed <= 0.0 || self.full <= 0.0 {
            return (share, east);
        }
        for w in SLOPE_WIDTHS {
            let reach = self.reach * w;
            let wide = reach * radius_m;
            // The heights are smoothed over the width already, so they are asked half of it apart: farther, and a cliff
            // counts whole in a square round it.
            let apart = 0.5 * reach;
            let (sin_a, down_e, _) = slope_round(&mut |p| ground(wide, p), v, h, apart, radius_m);
            let of = [speed, self.brunt_s, sin_a, wide];
            let fallen =
                sse_physics::run("sse.climate.slope_wind_fall", &of).map_or(0.0, |o| o[0] / speed);
            // The start takes nothing from a slope that would not win anyway.
            if fallen > share {
                let started = unit_drain(self.g, self.brunt_s, sin_a, self.night_s) / self.full;
                let of = fallen * started.clamp(0.0, 1.0);
                if of > share {
                    (share, east) = (of, down_e);
                }
            }
        }
        (share, east)
    }
}

/// PQ19d: how much dust a place's winds lift, over the land's mean, by what
/// decides it: the latitude, the height (the air's density), the night's
/// drainage (its share of full speed) and which way that runs. Read off the
/// same sum the grid is worked out with, so a place between the grid's cells is
/// worked out from its own ground: on the 2° grid alone a shield's flank was a
/// few squares 120 km across on Mars, and drew as them from space.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DustWinds {
    pub drainage: Drainage,
    /// Latitudes, rows from the south at the grid's own.
    rows: usize,
    /// Heights, m, evenly from the land's lowest to its highest.
    low_m: f64,
    high_m: f64,
    /// ln(lifting over the mean + [`LIFT_LEAST`]) by row, height, drainage (evenly
    /// from none to full) and its way (evenly from west to east).
    lift: Vec<f32>,
}

/// Heights in [`DustWinds`], drainages, and ways they may run.
const DUST_HEIGHTS: usize = 12;
const DUST_DRAINS: usize = 10;
const DUST_WAYS: usize = 5;
/// Winds the sand laws are asked at for one height's whole run of drainages.
const GUST_CURVE: usize = 24;
/// Lifting too slow to tell from none: a mantle lies over it whole.
const LIFT_LEAST: f64 = 1e-3;

impl DustWinds {
    /// The lifting over the land's mean at a latitude (degrees), a height, a
    /// drainage's share and the east part of its way.
    // plumbing: reads the table between its entries.
    fn at(&self, lat_deg: f64, h: f64, share: f64, east: f64) -> f64 {
        let along = |x: f64, n: usize| {
            let x = x.clamp(0.0, (n - 1) as f64);
            let i = (x as usize).min(n.max(2) - 2);
            (i, x - i as f64)
        };
        let row = (lat_deg + 90.0) / 180.0 * self.rows as f64 - 0.5;
        let z = (h - self.low_m) / (self.high_m - self.low_m).max(1.0);
        let on = [
            along(row, self.rows),
            along(z * (DUST_HEIGHTS - 1) as f64, DUST_HEIGHTS),
            along(share * (DUST_DRAINS - 1) as f64, DUST_DRAINS),
            along((east + 1.0) / 2.0 * (DUST_WAYS - 1) as f64, DUST_WAYS),
        ];
        let mut sum = 0.0;
        for q in 0..16 {
            let (mut w, mut k) = (1.0, 0);
            for (b, n) in [self.rows, DUST_HEIGHTS, DUST_DRAINS, DUST_WAYS]
                .into_iter()
                .enumerate()
            {
                let up = q >> b & 1;
                w *= if up == 1 { on[b].1 } else { 1.0 - on[b].1 };
                k = k * n + (on[b].0 + up).min(n - 1);
            }
            if w > 0.0 {
                sum += w * self.lift[k] as f64;
            }
        }
        (m::exp(sum) - LIFT_LEAST).max(0.0)
    }
}

/// PQ19: the share of each cell's bare ground a dust mantle covers, 0 to
/// 255 on the layers' grid (empty with no air or no ground). Dust settles
/// out of the air evenly; where ten-minute winds pass the threshold that
/// starts sand moving (W9's saltation at the cell's own air density, thinner
/// on high ground by the scale height), the saltating grains lift it again.
/// PQ19b: the lifting is counted season by season, from each season's own
/// wind, because it rises so steeply with the wind that the strongest
/// season's winds do nearly all of it (averaging the winds first hides
/// them). The dust is conserved: what falls is what was lifted (Christensen
/// 1986), so a cell lifts dust at its lifting rate over the land's mean
/// rate times the fallout, and keeps a mantle only where that is less than
/// the fallout (block `sse.surface.dust_mantle`). Rain washes it into the
/// soil: the mantle is thinned by the cell's wetness (fudge register,
/// pq19-rain-washes-dust). Under seas it is not worked out.
///
/// PQ19c: the wind each cell feels is the season's band wind with the day
/// and the night added. By day the thermals over the sunlit ground (W10's
/// w*, per season) spread it by (κ / 2)^⅓ w*; by night the ground cools
/// below the air by its daily swing and the cold air drains down the
/// cell's regional slope (block `sse.climate.slope_wind`, Prandtl's
/// katabatic flow started at dusk), added in quadrature to the band wind.
/// So steep regional slopes and the sunniest, lowest-inertia ground are
/// swept, and the pattern within a band follows the ground's shape, not
/// its height alone.
///
/// PQ19d: the slope is the ground's own over the widths the night's air drains
/// (`Drainage`; `ground`, asked for a width, gives the heights), and the winds
/// are kept (`DustWinds`) so a sample between the cells is worked out from its own ground.
#[allow(clippy::too_many_arguments)]
fn dust_mantle_grid(
    s: &SurfaceSettings,
    kc: &sse_climate::climate::Climate,
    cl: &ClimateModel,
    hgt: &[f64],
    liq: &[bool],
    wet: &[u8],
    nlat: usize,
    nlon: usize,
    g: f64,
    radius_m: f64,
    epoch_myr: f64,
    solid: bool,
    ground: &mut dyn FnMut(f64, [f64; 3]) -> (f64, bool),
) -> (Vec<u8>, Option<DustWinds>) {
    use sse_climate::saltation as salt;
    let c = &kc.conditions;
    if !solid || !c.solid_surface || c.pressure_bar <= 0.0 || c.mean_molar_kg <= 0.0 {
        return (vec![], None);
    }
    let ss = &s.climate.saltation;
    let step = 180.0 / nlat as f64;
    let yr = crate::creep::YR_S;
    let open_s = epoch_myr.max(0.0) * crate::creep::MYR_S;
    // Ten-minute winds a second (the gusts the saltation counts a year).
    let per_s = ss.gusts_per_year / yr;
    // Each cell's dust lifting: strippings a second, the mean of the
    // seasons' own (the annual means' where there are no seasons).
    let winds: Vec<&[f64]> = if kc.seasons.is_empty() {
        vec![&kc.wind_m_s]
    } else {
        kc.seasons.iter().map(|se| se.wind_m_s.as_slice()).collect()
    };
    // PQ19c: each season's day over the sunlit ground (W10): the thermals'
    // spread of each wind component by day, and the ground's swing below
    // the air by night, per band.
    let cs = &s.climate;
    let days: Vec<Vec<sse_climate::wind::Daytime>> = if kc.seasons.is_empty() {
        vec![sse_climate::wind::daytime_for(
            cs,
            kc,
            &kc.t_k,
            &kc.annual.absorbed_w_m2,
        )]
    } else {
        kc.seasons
            .iter()
            .map(|se| sse_climate::wind::daytime_for(cs, kc, &se.t_k, &se.absorbed_w_m2))
            .collect()
    };
    let kappa3 = m::cbrt(ss.karman / 2.0);
    let day_share = cs.wind10.convective_day_share.clamp(0.0, 1.0);
    let brunt = kc.circulation.strengths.brunt_s;
    // The night: half the solar day (a locked world's dark side never ends).
    // plumbing: any night this long has long had its drainage at full speed.
    let night_s = if c.star_locked {
        1e9
    } else {
        0.5 * c.solar_day_hours() * 3600.0
    };
    // The sand laws held once for the whole map (RB2b: they run per cell).
    let laws = salt::Laws::take();
    // What each row of the grid has in common: its winds, its days and nights.
    struct Row {
        la: f64,
        w: f64,
        zonals: Vec<f64>,
        means: Vec<f64>,
        thermals: Vec<f64>,
        swings: Vec<f64>,
        loft: f64,
        t0: f64,
        rho0: f64,
        scale_m: f64,
    }
    let rows: Vec<Row> = (0..nlat)
        .map(|i| {
            let la = -90.0 + (i as f64 + 0.5) * step;
            let zonals: Vec<f64> = winds.iter().map(|w| kc.lerp(w, la)).collect();
            let means: Vec<f64> = zonals
                .iter()
                .map(|u| salt::mean_wind_with(ss, kc, la, *u))
                .collect();
            // Per season: the thermals' spread by day and the ground's swing
            // below the air by night, at this latitude.
            let lerp_day = |d: &[sse_climate::wind::Daytime],
                            f: fn(&sse_climate::wind::Daytime) -> f64| {
                let v: Vec<f64> = d.iter().map(f).collect();
                if v.len() == kc.lat_deg.len() {
                    kc.lerp(&v, la)
                } else {
                    0.0
                }
            };
            let t0 = kc.t_at(la);
            Row {
                la,
                w: m::cos(la.to_radians()),
                thermals: days
                    .iter()
                    .map(|d| kappa3 * lerp_day(d, |x| x.w_star_m_s))
                    .collect(),
                swings: days.iter().map(|d| lerp_day(d, |x| x.swing_k)).collect(),
                zonals,
                means,
                loft: salt::lofting(ss, kc, la),
                t0,
                rho0: salt::air_density(kc, t0),
                // Pressure falls by the scale height R T / (M g) with height.
                scale_m: R_GAS * t0.max(1.0) / (c.mean_molar_kg * g),
            }
        })
        .collect();
    // Night drainage per kelvin of the ground's swing (Prandtl), at full speed.
    let drain = |t: f64| {
        let of = [1.0, t, g, brunt, 1.0, night_s];
        sse_physics::run("sse.climate.slope_wind", &of).map_or(0.0, |o| o[0].max(0.0))
    };
    // A place's strippings a second at a height, under these shares of
    // the full drainage and the east part of each one's way.
    let lifts = |r: &Row, h: f64, drains: &[(f64, f64)]| -> Vec<f64> {
        let t = cl.t_at(r.la.to_radians(), h).max(1.0);
        let rho = r.rho0 * (r.t0 / t) * m::exp(-h / r.scale_m);
        let gr = salt::grain_for(ss, t);
        // Winds that start sand moving or, where subliming ice lofts
        // it, every wind that keeps it moving.
        // The thresholds are the place's own; only the wind changes.
        let mu = salt::viscosity_with(&laws, ss, &c.gases, c.mean_molar_kg, t);
        let sa = salt::saltation_with(&laws, ss, rho, mu, g, gr, r.means[0], r.loft);
        let strip = |u: f64| {
            let ini = salt::above_with(&laws, ss, sa.fluid_wind_m_s, u);
            let sus = salt::above_with(&laws, ss, sa.impact_wind_m_s, u);
            ini.max(sa.lofting * sus)
        };
        let full = drain(t);
        // PQ19d: many drainages ask the same thresholds of winds all along one
        // range, so the sand laws run at a few of them and the rest are read
        // between, as ln strip against 1/u² (nearly straight: gusts spread as a
        // Weibull law). One place alone asks the laws themselves.
        // plumbing: the same laws read off their own curve.
        let curve: Vec<(f64, f64)> = if drains.len() < GUST_CURVE {
            vec![]
        } else {
            let (u, sl) = (r.means.iter().enumerate()).fold((0.0f64, 0.0f64), |(a, b), (q, u)| {
                let th = r.thermals.get(q).copied().unwrap_or(0.0);
                (
                    a.max(m::sqrt(u * u + th * th)),
                    b.max(full * r.swings.get(q).copied().unwrap_or(0.0)),
                )
            });
            let most = (u + sl).max(1e-6);
            (1..=GUST_CURVE)
                .map(|k| {
                    let u = most * k as f64 / GUST_CURVE as f64;
                    (1.0 / (u * u), m::ln(strip(u).max(1e-300)))
                })
                .collect()
        };
        let strip = |u: f64| {
            let (Some(slow), Some(fast)) = (curve.first(), curve.last()) else {
                return strip(u);
            };
            let x = (1.0 / (u * u).max(1e-30)).max(fast.0);
            if x >= slow.0 {
                return strip(u);
            }
            let k = curve.partition_point(|p| p.0 > x).clamp(1, curve.len() - 1);
            let (a, b) = (curve[k - 1], curve[k]);
            m::exp(a.1 + (b.1 - a.1) * (x - a.0) / (b.0 - a.0))
        };
        let by_day: Vec<f64> = (r.means.iter().enumerate())
            .map(|(q, u)| {
                let th = r.thermals.get(q).copied().unwrap_or(0.0);
                strip(m::sqrt(u * u + th * th))
            })
            .collect();
        drains
            .iter()
            .map(|&(share, down_e)| {
                let per_k = full * share;
                let sum: f64 = (r.means.iter().enumerate())
                    .map(|(q, u)| {
                        let sl = per_k * r.swings.get(q).copied().unwrap_or(0.0);
                        // The drainage blows downhill; the band's wind, a share
                        // ts of the season's zonal wind, blows east (or west):
                        // |V + s|² = M² + 2 ts u s e_east + s².
                        let zonal = ss.ten_metre_share * r.zonals.get(q).copied().unwrap_or(0.0);
                        let night = strip(m::sqrt(
                            (u * u + 2.0 * zonal * sl * down_e + sl * sl).max(0.0),
                        ));
                        (day_share * by_day[q] + (1.0 - day_share) * night) * per_s
                    })
                    .sum();
                sum / r.means.len() as f64
            })
            .collect()
    };
    // PQ19d: the widest slope that counts is as long as the night's air runs at
    // full speed in the night over π, when a slope just steep enough to set it
    // going brings it there (N sin α t = π); never more than two of the grid's
    // cells, nor less than sixteen kilometres (the narrowest is one).
    // plumbing: the world's own mean over its latitudes.
    let fulls: Vec<f64> = (rows.iter())
        .map(|r| {
            let swing = r.swings.iter().sum::<f64>() / r.swings.len().max(1) as f64;
            drain(r.t0.max(1.0)) * swing.max(0.0)
        })
        .collect();
    let whole: f64 = rows.iter().map(|r| r.w).sum();
    let mean_m_s = rows.iter().zip(&fulls).map(|(r, u)| r.w * u).sum::<f64>() / whole.max(1e-9);
    let radius_m = radius_m.max(1.0);
    let drainage = Drainage {
        reach: (mean_m_s * night_s / m::PI / radius_m)
            .max(16_000.0 / radius_m)
            .min(2.0 * step.to_radians()),
        brunt_s: brunt,
        night_s,
        g,
        full: unit_drain(g, brunt, 1.0, night_s),
        speed: fulls,
    };
    let narrow_m = drainage.narrowest() * radius_m;
    // Each land cell's height and drainage: what its lifting hangs on beside its row.
    let (mut low_m, mut high_m) = (f64::INFINITY, f64::NEG_INFINITY);
    let mut places: Vec<(usize, usize, f64, (f64, f64))> = vec![];
    for (i, r) in rows.iter().enumerate() {
        for j in 0..nlon {
            let k = i * nlon + j;
            if liq[k] {
                continue;
            }
            let v = sphere::from_lat_lon(r.la, -180.0 + (j as f64 + 0.5) * step);
            let h = match ground(narrow_m, v) {
                (_, true) => hgt[k],
                (h, _) => h,
            };
            (low_m, high_m) = (low_m.min(h), high_m.max(h));
            places.push((i, k, h, drainage.at(ground, v, r.la, h, radius_m)));
        }
    }
    let mut out = vec![255u8; nlat * nlon];
    if places.is_empty() {
        return (out, None);
    }
    let drains: Vec<(f64, f64)> = (0..DUST_DRAINS)
        .flat_map(|x| {
            let share = x as f64 / (DUST_DRAINS - 1) as f64;
            (0..DUST_WAYS).map(move |e| (share, 2.0 * e as f64 / (DUST_WAYS - 1) as f64 - 1.0))
        })
        .collect();
    let mut table = Vec::with_capacity(nlat * DUST_HEIGHTS * drains.len());
    for r in &rows {
        for z in 0..DUST_HEIGHTS {
            let h = low_m + (high_m - low_m) * z as f64 / (DUST_HEIGHTS - 1) as f64;
            table.extend(lifts(r, h, &drains));
        }
    }
    let most = table.iter().copied().fold(0.0, f64::max);
    if most <= 0.0 {
        return (out, None);
    }
    let over = |scale: f64| -> Vec<f32> {
        (table.iter())
            .map(|x| m::ln(x / scale + LIFT_LEAST) as f32)
            .collect()
    };
    let mut winds = DustWinds {
        drainage,
        rows: nlat,
        low_m,
        high_m,
        lift: over(most),
    };
    // The fallout is even over the land and what falls was lifted there, so
    // a cell lifts its rate over the mean rate times the fallout. (Dust that
    // falls into a sea is taken as made good by new dust from the land.)
    let (mut sum, mut area) = (0.0, 0.0);
    for &(i, _, h, (share, east)) in &places {
        sum += rows[i].w * most * winds.at(rows[i].la, h, share, east);
        area += rows[i].w;
    }
    let mean = if area > 0.0 { sum / area } else { 0.0 };
    if mean <= 0.0 {
        return (out, None);
    }
    winds.lift = over(mean);
    let cover = |lift: f64| {
        sse_physics::run("sse.surface.dust_mantle", &[lift, open_s])
            .map_or(1.0, |o| o[1].clamp(0.0, 1.0))
    };
    let mut off = (0.0, 0.0);
    for (q, &(i, k, h, (share, east))) in places.iter().enumerate() {
        let d = cover(winds.at(rows[i].la, h, share, east));
        out[k] = m::round(d * (1.0 - wet[k] as f64 / 255.0) * 255.0) as u8;
        // The tests hold the table to the sum it was read off, where the
        // lifting is near what decides between dust and bare rock.
        if cfg!(test) && q % 50 == 0 {
            let of = winds.at(rows[i].la, h, share, east);
            let own = lifts(&rows[i], h, &[(share, east)])[0] / mean;
            if (0.1..10.0).contains(&own) {
                off = (off.0 + m::ln(of / own).abs(), off.1 + 1.0);
            }
        }
    }
    debug_assert!(
        off.0 <= 0.1 * off.1,
        "the lifting's table is off by {}",
        off.0 / off.1
    );
    if cfg!(test) {
        eprintln!(
            "PQ19d: widest slope {:.0} km, lifting off by {:.3} over {}",
            winds.drainage.reach * radius_m / 1e3,
            off.0 / off.1,
            off.1
        );
    }
    (out, Some(winds))
}

/// Build S7's layers for an atlas. The atlas supplies heights, liquid and
/// features; nothing here changes the earlier stages' facts.
pub fn layers(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    seed: &Seed,
    atlas: &Atlas,
    inp: &CoverInputs,
) -> Layers {
    let cs = &s.cover;
    let rk = env.reference_radius_m / 1000.0;
    let g = env.gravity_m_s2.max(1e-6);
    let epoch = atlas.epoch_myr as f64;
    let solid = env.kind != "cloud-deck";
    let d = Draws::new(
        *seed,
        env.address.clone(),
        Stream::new("surface.cover.v1").expect("valid"),
    );
    // The coarse grid: heights and liquid at each cell centre.
    let nlat = (m::round(180.0 / cs.grid_deg) as usize).max(2);
    let nlon = 2 * nlat;
    let step = 180.0 / nlat as f64;
    let mut hgt = vec![0.0; nlat * nlon];
    let mut liq = vec![false; nlat * nlon];
    // EW1: the highest ground the wind crosses in each cell (its crest,
    // sampled over the cell), which a cell-centre height misses: what the
    // air must climb over, for the rain march.
    let mut crest = vec![0.0f64; nlat * nlon];
    let mut mean = vec![0.0f64; nlat * nlon];
    const ACROSS: usize = 8;
    let mut near = crate::atlas::PlateCorners::default();
    // TS2: a sea that is a landform is open liquid here once the climate says what it holds.
    let filled = inp.climate.climate.conditions.liquid.is_some();
    for i in 0..nlat {
        for j in 0..nlon {
            let la = -90.0 + (i as f64 + 0.5) * step;
            let lo = -180.0 + (j as f64 + 0.5) * step;
            let at = sphere::from_lat_lon(la, lo);
            let (h, p) = atlas.height(at, 0);
            let wet = p.liquid || (filled && atlas.in_pool(at));
            hgt[i * nlon + j] = h;
            liq[i * nlon + j] = wet;
            // Only land is climbed; a sea cell's crest is never read.
            let n = if wet { 0 } else { ACROSS * ACROSS };
            let mut sum = 0.0;
            crest[i * nlon + j] = (0..n)
                .map(|q| {
                    let f = |k: usize| ((k as f64 + 0.5) / ACROSS as f64 - 0.5) * step;
                    let (y, x) = (la + f(q / ACROSS), lo + f(q % ACROSS));
                    let z = atlas
                        .height_near(sphere::from_lat_lon(y, x), 0, &mut near)
                        .0;
                    sum += z.max(0.0);
                    z
                })
                .fold(h, f64::max);
            mean[i * nlon + j] = sum / n.max(1) as f64;
        }
    }
    let any_liquid = liq.iter().any(|x| *x);
    // The liquid is the one climate's (it picks it by phase); the old
    // temperature split stands in only when the climate names none.
    let liquid_kind = if !any_liquid || !solid {
        None
    } else if let Some(l) = &inp.climate.climate.conditions.liquid {
        Some(l.clone())
    } else if env.t_surface_now_k < 200.0 {
        Some("methane".to_string())
    } else {
        Some("water".to_string())
    };
    let mut cl = climate(inp.climate, inp, liquid_kind.clone());
    // EW1: the sea's own temperature by place, worked out before the rain
    // that its warmth or cold feeds.
    let kcl = &inp.climate.climate;
    let current = crate::ocean_cover::sea_field(&s.climate, kcl, &liq, &hgt, nlat, nlon, step, rk);
    // Wetness by cell: its band's, by what of the band's rain reaches it: the
    // sea's water carried inland by wind and storms (`rain`).
    let mut wet = vec![0u8; nlat * nlon];
    if any_liquid && solid {
        let ground = crate::rain::Ground {
            nlat,
            nlon,
            liquid: &liq,
            mean: &mean,
            crest: &crest,
            sea_centi_k: &current,
        };
        if let Some(share) = crate::rain::shares(
            &s.climate,
            kcl,
            inp.climate.lapse_k_km,
            rk * 1000.0,
            &ground,
        ) {
            for (c, q) in share.iter().enumerate() {
                let la = -90.0 + ((c / nlon) as f64 + 0.5) * step;
                let w0 = cl.band_wetness(la.to_radians());
                // Very dry air still holds some water: the byte rounds it down
                // to its least, never to none, or a high cold plateau would
                // never see snow.
                let least = u8::from(w0 * q > 0.0);
                wet[c] = (m::round((w0 * q).clamp(0.0, 1.0) * 255.0) as u8).max(least);
            }
        }
    }
    // PQ15, SE1: how much of each cell's air has come over land. The band's wind aloft carries it and
    // storms stir it every way, until the ground beneath remakes it (`air_mass`; McKinnon et al. 2013).
    let kc = &inp.climate.climate;
    let mut air_land = vec![];
    if any_liquid && solid && kc.land.len() == kc.lat_deg.len() && !kc.land.is_empty() {
        let ground: Vec<f64> = liq.iter().map(|x| if *x { 0.0 } else { 1.0 }).collect();
        let stir = sse_climate::ebm::air_stirring(&s.climate, &kc.conditions);
        let remade_s =
            sse_climate::still_air::air_remade_s(&s.climate, &kc.conditions, &kc.circulation);
        let reach: Vec<(f64, f64)> = (0..nlat)
            .map(|i| {
                let east = kc.circulation.pattern_wind(-90.0 + (i as f64 + 0.5) * step);
                sse_physics::run("sse.surface.air_mass_reach", &[east, stir, remade_s])
                    .map_or((0.0, 0.0), |v| (v[0], v[1]))
            })
            .collect();
        air_land = crate::air_mass::land_air(step.to_radians() * rk * 1000.0, &reach, &ground)
            .iter()
            .map(|c| m::round(c.clamp(0.0, 1.0) * 255.0) as u8)
            .collect();
        // EW1: each row's mean over its land, the band land column's own
        // share, against which a place's departure is scaled.
        cl.air_land_mean = (0..nlat)
            .map(|i| {
                let (mut sum, mut cnt) = (0.0, 0usize);
                for j in 0..nlon {
                    if !liq[i * nlon + j] {
                        sum += air_land[i * nlon + j] as f64 / 255.0;
                        cnt += 1;
                    }
                }
                if cnt > 0 {
                    sum / cnt as f64
                } else {
                    0.0
                }
            })
            .collect();
    }
    // PQ19: the dust mantle on each cell's bare ground, from the climate's own
    // winds (block `sse.surface.dust_mantle`).
    let mut ground = crate::atlas::GroundOver::default();
    let (dust, dust_winds) = dust_mantle_grid(
        s,
        kc,
        &cl,
        &hgt,
        &liq,
        &wet,
        nlat,
        nlon,
        g,
        env.reference_radius_m,
        epoch,
        solid,
        &mut |over_m, v| ground.at(atlas, over_m, v),
    );
    let snow = sse_climate::water::snow_rules(&s.climate, kc).filter(|_| solid);
    // PQ15: the air's frost (W8) by season and band, as a depth.
    let frost_m: Vec<Vec<f64>> = match (&kc.exchange, solid) {
        (Some(ex), true) => {
            let rho = s
                .climate
                .substances
                .iter()
                .find(|x| x.gas == ex.gas)
                .map(|x| x.condensed_kg_m3)
                .unwrap_or(0.0);
            let pack = s.climate.water.snow_settled_share;
            ex.seasons
                .iter()
                .map(|e| {
                    e.ice_kg_m2
                        .iter()
                        .map(|kg| sse_climate::water::lying_depth_m(pack, *kg, rho))
                        .collect()
                })
                .collect()
        }
        _ => vec![],
    };
    // Deposits on the plate grid.
    let mut cell_n = 0u32;
    let mut cell_deposit = vec![];
    let sediment = atlas.sediment_cells();
    if let Some(h) = inp.plates.filter(|h| h.steps > 0) {
        cell_deposit = h
            .cells
            .iter()
            .enumerate()
            .map(|(ci, c)| {
                let age = |t: f64| epoch - t;
                if c.continental
                    && c.arc_myr
                        .is_some_and(|t| age(t) >= cs.arc_ore_myr[0] && age(t) <= cs.arc_ore_myr[1])
                {
                    1
                } else if c.continental
                    && c.orogeny
                        .iter()
                        .any(|o| age(o.0) >= cs.orogenic_gold_min_myr)
                {
                    2
                } else if c.flood_myr.is_some() {
                    3
                } else if inp.life > 0.0
                    && sediment
                        .as_ref()
                        .is_some_and(|sd| sd.get(ci).copied().unwrap_or(false))
                {
                    5
                } else {
                    0
                }
            })
            .collect();
        cell_n = h.n;
    }
    // Point deposits from craters.
    let mut deposits = vec![];
    // Tilt from the pole the spin runs about (a 177° tilt is 3° backwards).
    let o = inp.climate.climate.conditions.obliquity_deg.abs();
    let obl = o.min(180.0 - o).max(0.0);
    if let Some(f) = atlas.features() {
        for c in f.craters.iter().filter(|c| !c.ghost) {
            if c.d_km >= cs.impact_ore_km {
                deposits.push(Deposit {
                    id: format!("nickel-impact@{}", crate::named::key_part(&c.id)),
                    kind: "nickel-impact".into(),
                    dir: c.dir,
                    lat_deg: c.lat_deg,
                    lon_deg: c.lon_deg,
                    radius_km: 0.5 * c.d_km,
                    cause: format!(
                        "impact melt sheet of {} ({:.0} km): metals settle out of a large melt (Sudbury-type)",
                        c.id, c.d_km
                    ),
                });
            }
            if inp.air.pressure_bar < cs.shadow_ice_max_bar && solid {
                let wall = m::atan((c.depth_m + c.rim_m) / (500.0 * c.d_km));
                let sun = (90.0 - c.lat_deg.abs() + obl).to_radians();
                if sun < wall && sun >= 0.0 {
                    let r = 0.5 * c.d_km * (1.0 - m::tan(sun) / m::tan(wall));
                    if r > 0.0 {
                        deposits.push(Deposit {
                            id: format!("ice-shadowed@{}", crate::named::key_part(&c.id)),
                            kind: "ice-shadowed".into(),
                            dir: c.dir,
                            lat_deg: c.lat_deg,
                            lon_deg: c.lon_deg,
                            radius_km: r,
                            cause: format!(
                                "the floor of {} never sees the Sun (highest Sun {:.1}°, wall {:.1}°): a cold trap for delivered water",
                                c.id,
                                sun.to_degrees(),
                                wall.to_degrees()
                            ),
                        });
                    }
                }
            }
        }
    }
    let max_relief_m = s.impacts.volcanism.shield_height_m * (sse_core::sheet::G0 / g);
    // PQ15c: the share of ground hidden by lying snow or frost, the table
    // the climate's frost reads too (IC1).
    let (cover_top_m, cover_share) = sse_climate::water::cover_share_table(COVER_STEPS);
    // IC4: one albedo for a frost, the climate's.
    let ice_of = |gas: Option<&str>| {
        gas.and_then(|g| s.climate.exchange.frost_albedo.get(g).copied())
            .unwrap_or(cs.ice_albedo)
    };
    let lasting_albedo = ice_of(
        kc.lasting_ice
            .iter()
            .find(|l| l.lasts.iter().any(|x| *x))
            .map(|l| l.gas.as_str()),
    );
    let mut ly = Layers {
        address: env.address.to_string(),
        epoch_myr: epoch,
        climate: cl,
        air: inp.air.clone(),
        grid_deg: step,
        wet,
        cell_n,
        cell_deposit,
        deposits,
        built: vec![],
        built_kinds: cs.built.iter().map(|b| b.kind.clone()).collect(),
        landforms: vec![],
        craters: vec![],
        floods: vec![],
        pins: vec![],
        applied: vec![],
        colours: cs.colours.clone(),
        ice_albedo: cs.ice_albedo,
        frost_albedo: ice_of(kc.exchange.as_ref().map(|e| e.gas.as_str())),
        lasting_albedo,
        land_ice_k: cs.land_ice_k,
        sea_ice_k: inp.climate.sea.as_ref().map_or(0.0, |x| x.freeze_k),
        sea_ice_full_k: s.climate.ice.width_k.max(0.0),
        sea_ice_edge_k: inp.climate.sea.as_ref().map_or(0.0, |x| x.freeze_k)
            - s.climate.ice.edge_below_freezing_k.max(0.0),
        sea: inp.climate.sea.clone(),
        ice_dry_k: cs.ice_dry_k,
        wet_darkening: cs.wet_darkening,
        crater_relief: vec![],
        max_relief_m,
        solid,
        impact_settings: s.impacts.clone(),
        gravity: g,
        current,
        currents: crate::ocean_cover::current_lines(
            &s.climate, kc, &liq, &hgt, nlat, nlon, step, rk, 3,
        ),
        air_land,
        snow,
        frost_m,
        cover_share,
        cover_top_m,
        dust,
        dust_winds,
        rock: crate::ice_ground::under_air_optics(&s.ground),
    };
    // Built layer by rule.
    if solid {
        place_by_rule(cs, &d, &mut ly, &hgt, &liq, nlat, nlon, rk, inp);
    }
    // GM edits.
    for r in &inp.reshape {
        reshape(s, env, &mut ly, r, epoch, rk, g);
    }
    ly
}

#[allow(clippy::too_many_arguments)]
fn place_by_rule(
    cs: &CoverSettings,
    d: &Draws,
    ly: &mut Layers,
    hgt: &[f64],
    liq: &[bool],
    nlat: usize,
    nlon: usize,
    rk: f64,
    inp: &CoverInputs,
) {
    let step = ly.grid_deg;
    let fit = laws::held("sse.surface.settling_fit");
    let cell_area = |i: usize| {
        let la0 = (-90.0 + i as f64 * step).to_radians();
        let la1 = (-90.0 + (i + 1) as f64 * step).to_radians();
        rk * rk * step.to_radians() * (m::sin(la1) - m::sin(la0))
    };
    let land_km2: f64 = (0..nlat * nlon)
        .filter(|c| !liq[*c])
        .map(|c| cell_area(c / nlon))
        .sum();
    for (ki, bk) in cs.built.iter().enumerate() {
        if !inp.settle.contains(&bk.kind) {
            continue;
        }
        let want = (m::round(bk.per_mkm2 * land_km2 / 1e6) as u32).min(bk.max);
        let mut scored: Vec<(f64, usize, Vec<String>)> = vec![];
        for c in 0..nlat * nlon {
            let (i, j) = (c / nlon, c % nlon);
            let la = -90.0 + (i as f64 + 0.5) * step;
            let lo = -180.0 + (j as f64 + 0.5) * step;
            let land = !liq[c];
            let coast = land
                && [
                    (i, (j + 1) % nlon),
                    (i, (j + nlon - 1) % nlon),
                    (i.saturating_sub(1), j),
                    ((i + 1).min(nlat - 1), j),
                ]
                .iter()
                .any(|&(a, b)| liq[a * nlon + b]);
            let h = hgt[c];
            let t = ly.climate.t_at(la.to_radians(), h);
            let dir = sphere::from_lat_lon(la, lo);
            let deposit = ly.deposit_at(dir, rk) != 0;
            let nb = |a: usize, b: usize| hgt[a * nlon + b];
            let dx = step.to_radians() * rk * 1000.0 * m::cos(la.to_radians()).max(0.05);
            let slope_deg = m::atan(
                ((nb(i, (j + 1) % nlon) - nb(i, (j + nlon - 1) % nlon)).abs() / (2.0 * dx)).max(
                    (nb((i + 1).min(nlat - 1), j) - nb(i.saturating_sub(1), j)).abs()
                        / (2.0 * step.to_radians() * rk * 1000.0),
                ),
            )
            .to_degrees();
            let q = |name: &str| match name {
                "t_k" => t,
                "height_m" => h,
                "lat_abs_deg" => la.abs(),
                "land" => land as u8 as f64,
                "coast" => coast as u8 as f64,
                "deposit" => deposit as u8 as f64,
                _ => 0.0,
            };
            if !bk.needs.iter().all(|(k, r)| holds(r, q(k))) {
                continue;
            }
            let wetness = ly.wet[c] as f64 / 255.0;
            let [mild, flat, low] = laws::ask_all(&fit, &[t, slope_deg, h]);
            let f = |name: &str| match name {
                "water" => wetness,
                "coast" => coast as u8 as f64,
                "flat" => flat,
                "temperate" => mild,
                "low" => low,
                "resource" => deposit as u8 as f64,
                "equator" => m::cos(la.to_radians()),
                _ => 0.0,
            };
            let mut score = 0.0;
            let mut why = vec![];
            for (k, w) in &bk.weights {
                let v = f(k);
                score += w * v;
                why.push(format!("{k} {v:.2} × {w}"));
            }
            // A keyed jitter well below any weight breaks ties the same way everywhere.
            score += 1e-6 * d.unit(c as u64 + 1_000_000 * ki as u64);
            scored.push((score, c, why));
        }
        scored.order_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let mut placed: Vec<[f64; 3]> = vec![];
        for (score, c, why) in scored {
            if placed.len() as u32 >= want {
                break;
            }
            let (i, j) = (c / nlon, c % nlon);
            let jit = |k: u64| {
                (d.unit(2 * (c as u64) + k + 7_000_000 * (ki as u64 + 1)) - 0.5) * 0.8 * step
            };
            let la = -90.0 + (i as f64 + 0.5) * step + jit(0);
            let lo = -180.0 + (j as f64 + 0.5) * step + jit(1);
            let dir = sphere::from_lat_lon(la, lo);
            if placed
                .iter()
                .any(|p| sphere::angle(*p, dir) * rk < bk.min_spacing_km)
            {
                continue;
            }
            placed.push(dir);
            let mut w = vec![format!(
                "placed by the {} rule, score {:.2}",
                bk.kind, score
            )];
            w.extend(why);
            if !bk.source.is_empty() {
                w.push(bk.source.clone());
            }
            ly.built.push(Built {
                // The cell the rule chose, not its rank.
                id: format!("{}@{nlon}.{c}", bk.kind),
                kind: bk.kind.clone(),
                dir,
                lat_deg: la,
                lon_deg: lo,
                radius_km: bk.radius_km,
                name: None,
                placed_by: "rule".into(),
                at_myr: ly.epoch_myr,
                why: w,
                impossible: None,
            });
        }
    }
}

fn reshape(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    ly: &mut Layers,
    r: &Reshape,
    epoch: f64,
    rk: f64,
    g: f64,
) {
    let shown = r.at_myr() <= epoch;
    let cause = |op: &str| format!("authored by the GM ({op}) at {:.0} Myr", r.at_myr());
    let mut note = String::new();
    let mut impossible = None;
    let op = match r {
        Reshape::RaiseRange {
            id,
            from,
            to,
            height_m,
            width_km,
            at_myr,
        } => {
            let a = sphere::from_lat_lon(from[0], from[1]);
            let b = sphere::from_lat_lon(to[0], to[1]);
            let mid = sphere::unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
            let len = sphere::angle(a, b) * rk;
            // Tangent along the great circle at the midpoint, toward `to`.
            let n = sphere::unit(cross(a, b));
            let axis = sphere::unit(cross(n, mid));
            let (la, lo) = sphere::lat_lon(mid);
            if *height_m > ly.max_relief_m {
                impossible = Some(format!(
                    "a range {:.0} m high cannot stand at {:.2} m/s² (rock supports about {:.0} m)",
                    height_m, g, ly.max_relief_m
                ));
            }
            note = format!("range {len:.0} km long, {width_km:.0} km wide, {height_m:.0} m high");
            if shown {
                ly.landforms.push(Landform {
                    id: id.clone(),
                    kind: "range".into(),
                    dir: mid,
                    axis: Some(axis),
                    lat_deg: la,
                    lon_deg: lo,
                    size_km: len,
                    width_km: *width_km,
                    height_m: *height_m,
                    formed_myr: *at_myr,
                    cover: None,
                    material: None,
                    cause: cause("raise range"),
                });
            }
            "raise-range"
        }
        Reshape::DropCrater {
            id,
            lat_deg,
            lon_deg,
            d_km,
            at_myr,
        } => {
            let (shape, depth, rim, peak) = crate::impacts::crater_shape(&s.impacts, g, *d_km);
            if *d_km > 2.0 * rk {
                impossible = Some(format!(
                    "a crater {d_km:.0} km across is larger than the world ({:.0} km across) and would have shattered it",
                    2.0 * rk
                ));
            }
            note = format!("{shape} crater {d_km:.0} km across, {depth:.0} m deep");
            if shown {
                ly.craters.push(Crater {
                    id: id.clone(),
                    dir: sphere::from_lat_lon(*lat_deg, *lon_deg),
                    lat_deg: *lat_deg,
                    lon_deg: *lon_deg,
                    d_km: *d_km,
                    shape: shape.into(),
                    depth_m: depth,
                    rim_m: rim,
                    peak_m: peak,
                    formed_myr: *at_myr,
                    fresh: 1.0,
                    ghost: false,
                    flooded: false,
                    cause: cause("drop crater"),
                });
                ly.crater_relief.push((*d_km, depth + rim + peak));
            }
            "drop-crater"
        }
        Reshape::FloodBasin {
            id,
            lat_deg,
            lon_deg,
            radius_km,
            level_m,
            ..
        } => {
            let t = env.t_surface_now_k;
            let p = ly.air.pressure_bar;
            // A flood is the world's sea: its liquid's phase lines from the
            // substance door. Water floods as water cover, any other liquid
            // as the non-water liquid cover.
            let sea = ly.sea.as_ref();
            let other_liquid = sea.is_some_and(|x| x.liquid != "h2o");
            let cover = match sea {
                None => 1,
                Some(x) if p * 1e5 < x.triple_pa => {
                    impossible = Some(format!(
                        "liquid {} boils away below {:.0} Pa; the air here is {:.0} Pa",
                        x.liquid,
                        x.triple_pa,
                        p * 1e5
                    ));
                    1
                }
                Some(x) if t > x.boil_k => {
                    impossible = Some(format!(
                        "{} boils at {:.0} K at {:.3} bar and the surface is {:.0} K",
                        x.liquid, x.boil_k, p, t
                    ));
                    1
                }
                Some(x) if t < x.freeze_k => {
                    note = format!(
                        "frozen over: the mean surface temperature is below where the sea freezes ({:.1} K)",
                        x.freeze_k
                    );
                    4
                }
                Some(_) if other_liquid => 3,
                Some(_) => 1,
            };
            if note.is_empty() {
                note = format!("flooded to {level_m:.0} m within {radius_km:.0} km");
            }
            if shown {
                ly.floods.push(Flood {
                    id: id.clone(),
                    dir: sphere::from_lat_lon(*lat_deg, *lon_deg),
                    radius_km: *radius_km,
                    level_m: *level_m,
                    cover,
                });
            }
            "flood-basin"
        }
        Reshape::Pin {
            id,
            lat_deg,
            lon_deg,
            height_m,
            radius_km,
            at_myr,
        } => {
            note = format!("height pinned to {height_m:.0} m within {radius_km:.1} km");
            if shown {
                ly.pins.push(PendingPin {
                    id: id.clone(),
                    dir: sphere::from_lat_lon(*lat_deg, *lon_deg),
                    height_m: *height_m,
                    radius_km: *radius_km,
                    at_myr: *at_myr,
                });
            }
            "pin"
        }
        Reshape::PlaceBase {
            id,
            kind,
            lat_deg,
            lon_deg,
            name,
            radius_km,
            at_myr,
        } => {
            let rad = radius_km.unwrap_or(1.0);
            note = format!("{kind} placed by hand");
            if shown {
                if !ly.built_kinds.contains(kind) {
                    ly.built_kinds.push(kind.clone());
                }
                ly.built.push(Built {
                    id: id.clone(),
                    kind: kind.clone(),
                    dir: sphere::from_lat_lon(*lat_deg, *lon_deg),
                    lat_deg: *lat_deg,
                    lon_deg: *lon_deg,
                    radius_km: rad,
                    name: name.clone(),
                    placed_by: "gm".into(),
                    at_myr: *at_myr,
                    why: vec![cause("place base")],
                    impossible: None,
                });
            }
            "place-base"
        }
    };
    ly.applied.push(Applied {
        id: r.id().to_string(),
        op: op.into(),
        at_myr: r.at_myr(),
        shown,
        note,
        impossible,
    });
}

/// What a tile needs from the layers (gathered once per tile).
#[derive(Default)]
pub(crate) struct TileLayer {
    pub floods: Vec<Flood>,
    pub deposits: Vec<Deposit>,
    pub built: Vec<Built>,
    /// Per flood, deposit and built place, its [`Cap`] (KR5).
    flood_caps: Vec<Cap>,
    deposit_caps: Vec<Cap>,
    built_caps: Vec<Cap>,
    /// GA2: the sheet's colour of each material (bare ground) and each
    /// cover, looked up once a tile instead of by name at every sample.
    material_rgb: [[u8; 3]; MATERIALS.len()],
    cover_rgb: [[u8; 3]; COVERS.len()],
}

/// GA2: per block of a tile's samples, which of the tile's floods, deposits
/// and built places can hold any of its samples (a block is left out only
/// where every sample lies outside the place's cap, so no answer changes).
pub(crate) struct TileLayerBlocks {
    floods: crate::atlas::NearBlocks,
    deposits: crate::atlas::NearBlocks,
    built: crate::atlas::NearBlocks,
}

impl TileLayer {
    /// The blocks of the tile `key` with `s` samples a side.
    pub(crate) fn blocks(&self, key: crate::atlas::TileKey, s: i64) -> TileLayerBlocks {
        let of = |caps: &[Cap]| {
            crate::atlas::near_blocks(key, s, caps.len(), |k| (caps[k].dir, caps[k].out_below))
        };
        TileLayerBlocks {
            floods: of(&self.flood_caps),
            deposits: of(&self.deposit_caps),
            built: of(&self.built_caps),
        }
    }
}

/// KR5: whether a direction lies within `r_km` of a centre, answered as
/// `sphere::angle(centre, v) * rk <= r_km` answers it, bit for bit. Two cosines a
/// hair either side of the edge settle almost every sample with one dot
/// product; only a sample within that hair of the edge works the angle out.
/// The hair (a billionth of the angle plus 1e-12 rad) is far above the
/// rounding of `acos` and `cos`, so the quick answers are never wrong.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Cap {
    dir: [f64; 3],
    r_km: f64,
    rk: f64,
    /// Below this dot product: certainly outside.
    out_below: f64,
    /// Above this dot product: certainly inside.
    in_above: f64,
}

impl Cap {
    // plumbing: cosines of a cap's edges, geometry.
    pub(crate) fn new(dir: [f64; 3], r_km: f64, rk: f64) -> Self {
        let ang = r_km / rk;
        let wide = ang * (1.0 + 1e-9) + 1e-12;
        let narrow = ang * (1.0 - 1e-9) - 1e-12;
        Cap {
            dir,
            r_km,
            rk,
            out_below: if wide.is_finite() && wide < m::PI {
                m::cos(wide)
            } else {
                -2.0
            },
            in_above: if narrow.is_finite() && narrow > 0.0 {
                m::cos(narrow)
            } else {
                2.0
            },
        }
    }

    #[cfg(test)]
    pub(crate) fn cuts(&self) -> (f64, f64) {
        (self.out_below, self.in_above)
    }

    #[inline(always)]
    pub(crate) fn holds(&self, v: [f64; 3]) -> bool {
        let d = dot(self.dir, v);
        if d < self.out_below {
            false
        } else if d > self.in_above {
            true
        } else {
            sphere::angle(self.dir, v) * self.rk <= self.r_km
        }
    }
}

/// One sample's S7 values.
pub(crate) struct SampleLayer {
    pub cover: u8,
    /// PQ15c: share of the ground hidden by lying snow or frost, 0 to 255
    /// (0 where none lies or none is worked out).
    pub snow: u8,
    /// PQ19: share of bare ground under a dust mantle, 0 to 255 (255 where
    /// none is worked out, or the ground is not bare).
    pub dust: u8,
    /// L5: share of bare ground under sand caught on a crater floor, 0 to
    /// 255.
    pub sand: u8,
    pub wet: u8,
    pub deposit: u8,
    pub structure: u8,
    /// The place's albedo: lying snow or frost mixed over its ground by the
    /// share it hides (PQ15d).
    pub albedo: f64,
    /// The ground's own albedo under the snow or frost, before it is mixed
    /// in, so whatever darkens the ground itself (a top layer, a lag, space
    /// weathering) darkens it under the frost and not the frost.
    pub ground_albedo: f64,
    /// The share of the ground the lying snow or frost hides, as mixed (0
    /// where none lies); its albedo is `frost_over`'s.
    pub frost_share: f64,
    /// The albedo of the ice, snow or frost lying here (IC4).
    pub ice_albedo: f64,
    pub colour: u32,
}

/// PQ15d: a place under lying snow or frost hiding `shown` of its ground
/// reflects that share as the clean snow (never darker than its ground) and
/// the rest as the ground: areal mixing. `whole` is a sample wholly under ice.
pub(crate) fn frost_over(ground: f64, shown: f64, ice_albedo: f64, whole: bool) -> f64 {
    let clean = ground.max(ice_albedo);
    if shown > 0.0 {
        ground + (clean - ground) * shown
    } else if whole {
        clean
    } else {
        ground
    }
}

/// What [`Layers::lies`] finds on a place.
pub(crate) struct Lies {
    pub cover: u8,
    /// Share of the ground lying snow or frost hides, and what it reflects.
    snow: f64,
    ice_albedo: f64,
    wet: f64,
}

impl Layers {
    /// The plate-cell deposit code at a direction (the plate grid's `cell_at`).
    fn cell_code(&self, v: [f64; 3]) -> u8 {
        if self.cell_n == 0 || self.cell_deposit.is_empty() {
            return 0;
        }
        let (f, u, w) = crate::atlas::face_of(v);
        let n = self.cell_n as f64;
        let i = (((u + 1.0) * 0.5 * n) as i64).clamp(0, self.cell_n as i64 - 1) as usize;
        let j = (((w + 1.0) * 0.5 * n) as i64).clamp(0, self.cell_n as i64 - 1) as usize;
        self.cell_deposit
            [(f as usize) * (self.cell_n * self.cell_n) as usize + j * self.cell_n as usize + i]
    }

    /// Moisture at a direction, 0 to 1 (bilinear on the grid, wrapping in longitude).
    pub fn wetness(&self, v: [f64; 3]) -> f64 {
        if self.wet.is_empty() {
            return 0.0;
        }
        self.grid_at(&self.wet, v)
    }

    /// PQ19: the grid's share of bare ground under a dust mantle at a
    /// direction, for words about the country round it.
    fn dust_at(&self, v: [f64; 3]) -> Option<f64> {
        (!self.dust.is_empty()).then(|| self.grid_at(&self.dust, v))
    }

    /// PQ19: share of bare ground under a dust mantle at a direction, 0 to
    /// 1, or None where no mantle is worked out (no air or no ground), and the
    /// air's dust lifting there over the land's mean (L5). PQ19d: worked out
    /// from the place's own height and slope (`ground` gives heights over a
    /// width), not read between the grid's cells.
    pub(crate) fn mantle_at(
        &self,
        v: [f64; 3],
        radius_m: f64,
        ground: &mut dyn FnMut(f64, [f64; 3]) -> (f64, bool),
    ) -> Option<(f64, f64)> {
        if self.dust.is_empty() {
            return None;
        }
        let Some(w) = &self.dust_winds else {
            // No wind lifts dust anywhere: the grid says it all.
            return Some((self.grid_at(&self.dust, v), 0.0));
        };
        let lat = sphere::lat_lon(v).0;
        let h = ground(w.drainage.narrowest() * radius_m, v).0;
        let (share, east) = w.drainage.at(ground, v, lat, h, radius_m);
        let lift = w.at(lat, h, share, east);
        Some((self.mantle_under(lift) * (1.0 - self.wetness(v)), lift))
    }

    /// The share of bare ground a mantle keeps where the air lifts dust at
    /// this rate over the land's mean.
    fn mantle_under(&self, lift: f64) -> f64 {
        let open_s = self.epoch_myr.max(0.0) * crate::creep::MYR_S;
        sse_physics::run("sse.surface.dust_mantle", &[lift, open_s])
            .map_or(1.0, |o| o[1].clamp(0.0, 1.0))
    }

    /// L5: a place's dust mantle (and lifting) under the wind `marks` the
    /// craters round it make: moved by what the changed wind's
    /// lifting (as its cube, the saltation flux's power of the wind; White
    /// 1979) does to the mantle block's answer, so with no marks it is the
    /// place's own.
    pub fn dust_marked(
        &self,
        v: [f64; 3],
        (d, lift): (f64, f64),
        marks: crate::streaks::WindMarks,
    ) -> f64 {
        if marks.wind == 1.0 || self.dust_winds.is_none() {
            return d;
        }
        let w = marks.wind.max(0.0);
        let shift = self.mantle_under(lift * w * w * w) - self.mantle_under(lift);
        (d + shift * (1.0 - self.wetness(v))).clamp(0.0, 1.0)
    }

    /// PQ15: share of the air at a direction that has come over land, 0 to
    /// 1, or None on a world without land and sea.
    pub fn air_land_at(&self, v: [f64; 3]) -> Option<f64> {
        (!self.air_land.is_empty()).then(|| self.grid_at(&self.air_land, v))
    }

    /// PQ15: lying snow at a direction and height on the drawn date, m deep
    /// (0 without a date or a liquid that snows): the climate's snowfall and
    /// degree-day melt (W9) carried season by season at the place's own
    /// temperatures, with the band's precipitation thinned inland as the
    /// wetness grid thins it.
    /// `year_phase`: the phase of the year drawn (0 = northern spring); none
    /// is the annual mean, with no lying snow.
    pub fn snow_depth_at(
        &self,
        v: [f64; 3],
        h: f64,
        land: Option<f64>,
        wet: f64,
        year_phase: Option<f64>,
    ) -> f64 {
        let (Some(r), Some(p)) = (&self.snow, year_phase) else {
            return 0.0;
        };
        let lat = sphere::latitude(v);
        let temps = self.climate.season_temps(lat, h, land);
        // Nothing falls as snow anywhere in the year: skip the sums.
        let coldest = temps.iter().cloned().fold(f64::INFINITY, f64::min);
        if coldest > r.freeze_k + r.snow_offset_k + 6.0 * r.sigma_k {
            return 0.0;
        }
        let k = &self.climate.world.climate;
        let la = lat.to_degrees();
        let inland = self.climate.rain_share(lat, wet);
        let precip: Vec<f64> = sse_climate::water::season_precip_m(r, k, la)
            .iter()
            .map(|p| p * inland)
            .collect();
        let y = sse_climate::water::snow_year(r, &temps, &precip);
        let liquid_m = sse_climate::water::snow_on_ground(&y, p);
        sse_climate::water::lying_depth_m(
            r.snow_settled_share,
            liquid_m * r.liquid_kg_m3,
            r.liquid_kg_m3,
        )
    }

    /// PQ15: depth of the air's frost (W8) at a latitude (radians) on the
    /// drawn date, m: between the ends of the seasons either side.
    /// PQ15c: the share of ground hidden by snow or frost `depth_m` deep (block
    /// `sse.surface.snow_cover_fraction`, read at even depths).
    pub fn cover_share_at(&self, depth_m: f64) -> f64 {
        sse_climate::water::cover_share_at(self.cover_top_m, &self.cover_share, depth_m)
    }

    pub fn frost_depth_at(&self, lat: f64, year_phase: Option<f64>) -> f64 {
        let (Some(p), false) = (year_phase, self.frost_m.is_empty()) else {
            return 0.0;
        };
        let k = &self.climate.world.climate;
        let ns = self.frost_m.len();
        let x = (p - m::floor(p)) * ns as f64 - 1.0;
        let k0 = m::floor(x);
        let f = x - k0;
        let i0 = (k0 as i64).rem_euclid(ns as i64) as usize;
        let i1 = (i0 + 1) % ns;
        let at = |i: usize| {
            let v = &self.frost_m[i];
            if v.len() == k.lat_deg.len() {
                k.lerp(v, lat.to_degrees())
            } else {
                0.0
            }
        };
        at(i0) + (at(i1) - at(i0)) * f
    }

    /// A 0-255 grid value at a direction, 0 to 1 (bilinear, wrapping in longitude).
    pub(crate) fn grid_at(&self, grid: &[u8], v: [f64; 3]) -> f64 {
        self.grid_at_deg(grid, sphere::lat_lon(v))
    }

    /// Any grid's value at a direction, `at` reading a cell by its index.
    pub(crate) fn grid_lerp(&self, v: [f64; 3], at: impl Fn(usize) -> f64) -> f64 {
        self.lerp_deg(sphere::lat_lon(v), at)
    }

    /// [`Self::grid_at`] at a latitude and longitude, degrees.
    fn grid_at_deg(&self, grid: &[u8], ll: (f64, f64)) -> f64 {
        self.lerp_deg(ll, |k| grid[k] as f64 / 255.0)
    }

    fn lerp_deg(&self, (la, lo): (f64, f64), at: impl Fn(usize) -> f64) -> f64 {
        let nlat = m::round(180.0 / self.grid_deg) as usize;
        let nlon = 2 * nlat;
        let fi = ((la + 90.0) / self.grid_deg - 0.5).clamp(0.0, (nlat - 1) as f64);
        let fj = (lo + 180.0) / self.grid_deg - 0.5;
        let i0 = m::floor(fi) as usize;
        let i1 = (i0 + 1).min(nlat - 1);
        let tj = m::floor(fj);
        let (j0, j1) = (
            (tj as i64).rem_euclid(nlon as i64) as usize,
            (tj as i64 + 1).rem_euclid(nlon as i64) as usize,
        );
        let (a, b) = (fi - i0 as f64, fj - tj);
        let w = |i: usize, j: usize| at(i * nlon + j);
        let r0 = w(i0, j0) + (w(i0, j1) - w(i0, j0)) * b;
        let r1 = w(i1, j0) + (w(i1, j1) - w(i1, j0)) * b;
        r0 + (r1 - r0) * a
    }

    /// Deposit code at a direction from the plate cells and point deposits.
    pub fn deposit_at(&self, v: [f64; 3], radius_km: f64) -> u8 {
        for dp in &self.deposits {
            if sphere::angle(dp.dir, v) * radius_km <= dp.radius_km {
                return DEPOSITS.iter().position(|k| *k == dp.kind).unwrap_or(0) as u8;
            }
        }
        self.cell_code(v)
    }

    pub(crate) fn near_tile(
        &self,
        centre: [f64; 3],
        half: f64,
        rk: f64,
        tags: &mut Vec<String>,
    ) -> TileLayer {
        let near = |d: [f64; 3], r_km: f64| sphere::angle(d, centre) <= half + r_km / rk;
        let mut t = TileLayer::default();
        let rgb = |name: &str| self.colours.get(name).copied().unwrap_or([128, 128, 128]);
        for (c, name) in t.material_rgb.iter_mut().zip(MATERIALS) {
            *c = rgb(name);
        }
        for (c, name) in t.cover_rgb.iter_mut().zip(COVERS) {
            *c = rgb(name);
        }
        for f in &self.floods {
            if near(f.dir, f.radius_km) {
                tags.push(f.id.clone());
                t.floods.push(f.clone());
                t.flood_caps.push(Cap::new(f.dir, f.radius_km, rk));
            }
        }
        for dp in &self.deposits {
            if near(dp.dir, dp.radius_km) {
                tags.push(dp.id.clone());
                t.deposits.push(dp.clone());
                t.deposit_caps.push(Cap::new(dp.dir, dp.radius_km, rk));
            }
        }
        for b in &self.built {
            if near(b.dir, b.radius_km) {
                tags.push(b.id.clone());
                t.built.push(b.clone());
                t.built_caps.push(Cap::new(b.dir, b.radius_km, rk));
            }
        }
        t
    }

    /// GU3b: the land at one place with no season in it: the cover after
    /// the floods (lava, a sea by its level), the wetness, and the dust
    /// mantle's share where the ground is open. A landform row reads this,
    /// so no feature comes and goes with the date's snow.
    pub(crate) fn land_at(
        &self,
        t: &TileLayer,
        v: [f64; 3],
        h: f64,
        cover: u8,
        mantle: impl FnOnce() -> Option<(f64, f64)>,
    ) -> (u8, f64, Option<f64>) {
        let wet = self.wetness(v);
        let mut cov = cover;
        for (f, cap) in t.floods.iter().zip(&t.flood_caps) {
            if h < f.level_m && cap.holds(v) {
                cov = f.cover;
            }
        }
        let dust = if COVERS[cover as usize] == "none" && COVERS[cov as usize] == "none" {
            mantle().map(|x| x.0)
        } else {
            None
        };
        (cov, wet, dust)
    }

    /// The one climate has worked out that no sea of this world is liquid.
    fn basins_dry(&self) -> bool {
        self.climate.world.climate.conditions.liquid.is_none()
    }

    /// What lies on a place: the cover, and what the rest of [`Layers::sample`]
    /// goes on from.
    // plumbing: `sample`'s own first half, asked alone by a reader of covers.
    pub(crate) fn lies(
        &self,
        t: &TileLayer,
        near: (&TileLayerBlocks, usize, usize),
        v: [f64; 3],
        h: f64,
        (material, cover): (u8, u8),
        year_phase: Option<f64>,
    ) -> Lies {
        let mut cov = cover;
        let mut snow = 0.0f64;
        let mut ice_albedo = self.ice_albedo;
        // GA2: the place's latitude and longitude once, for every grid read.
        let (lat, ll) = {
            let (la, lo) = sphere::lat_lon_rad(v);
            (la, (la.to_degrees(), lo.to_degrees()))
        };
        let grid = |g: &[u8]| (!g.is_empty()).then(|| self.grid_at_deg(g, ll));
        let wet = grid(&self.wet).unwrap_or(0.0);
        // The ground marks a basin by its level alone. With no liquid sea in this climate it holds that sea's ice where
        // the place is cold enough for any, else its bare floor.
        if self.solid && COVERS[cov as usize] == "water" && self.basins_dry() {
            let frozen = |x: &crate::climate::Sea| self.climate.t_at(lat, h) <= x.freeze_k;
            cov = if self.sea.as_ref().is_some_and(frozen) {
                4
            } else {
                0
            };
        }
        if self.solid && MATERIALS[material as usize] != "ice" && self.climate.water {
            // PQ15: the air's share of land sets the place's own temperature
            // between the climate's land and sea columns.
            let land = grid(&self.air_land);
            match COVERS[cov as usize] {
                // Sea ice at the drawn date (the annual mean without one).
                "water" if self.sea_ice_here(v, self.sea_freeze_t(v, h, land, year_phase)) => {
                    cov = 4
                }
                "none" => {
                    let water = self.climate.liquid.as_deref() == Some("water");
                    let white = if water && self.snow.is_some() && year_phase.is_some() {
                        // At a date, land is white where snow lies on it: the
                        // season's snow and melt carried round the year, so a
                        // glacier is snow that outlasts the summer. It hides
                        // the ground by its depth (PQ15c), white past half.
                        let f =
                            self.cover_share_at(self.snow_depth_at(v, h, land, wet, year_phase));
                        snow = f;
                        f >= 0.5
                    } else if water {
                        // The year's mean picture: the old temperature limit.
                        let limit = self.land_ice_k - self.ice_dry_k * (1.0 - wet);
                        self.climate.t_local(lat, h, land, None) < limit
                    } else {
                        // IC1: on a dry world, ice where the climate keeps
                        // it all year (vapour stability).
                        self.climate.ice_lasts_at(lat)
                    };
                    if white {
                        cov = 4;
                        if !water {
                            ice_albedo = self.lasting_albedo;
                        }
                    }
                }
                _ => {}
            }
        }
        // PQ15: the air's own frost (W8), on any ground it settles on, hiding
        // it by its depth (PQ15c), white past half.
        if self.solid && COVERS[cov as usize] == "none" {
            let f = self.cover_share_at(self.frost_depth_at(lat, year_phase));
            snow = snow.max(f);
            if f > 0.0 {
                ice_albedo = self.frost_albedo;
            }
            if f >= 0.5 {
                cov = 4;
            }
        }
        // GA2: only the places that can hold a sample of this block, in the
        // tile's order (the last flood that holds wins, the first deposit or
        // built place that holds wins, as before).
        let (blocks, gi, gj) = near;
        for &k in blocks.floods.at(gi, gj) {
            let (f, cap) = (&t.floods[k as usize], &t.flood_caps[k as usize]);
            if h < f.level_m && cap.holds(v) {
                cov = f.cover;
            }
        }
        Lies {
            cover: cov,
            snow,
            ice_albedo,
            wet,
        }
    }

    /// Cover, wetness, deposit, structure, albedo and colour of one sample.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn sample(
        &self,
        streaks: &crate::streaks::StreakLaws,
        t: &TileLayer,
        near: (&TileLayerBlocks, usize, usize),
        v: [f64; 3],
        h: f64,
        material: u8,
        cover: u8,
        albedo: f64,
        rk: f64,
        year_phase: Option<f64>,
        marks: crate::streaks::WindMarks,
        mantle: &mut dyn FnMut() -> Option<(f64, f64)>,
    ) -> SampleLayer {
        let Lies {
            cover: cov,
            mut snow,
            ice_albedo,
            wet,
        } = self.lies(t, near, v, h, (material, cover), year_phase);
        debug_assert!(t.flood_caps.iter().all(|c| c.rk == rk));
        let (blocks, gi, gj) = near;
        let mut deposit = 0u8;
        for &k in blocks.deposits.at(gi, gj) {
            let (dp, cap) = (&t.deposits[k as usize], &t.deposit_caps[k as usize]);
            if cap.holds(v) {
                deposit = DEPOSITS.iter().position(|k| *k == dp.kind).unwrap_or(0) as u8;
                break;
            }
        }
        if deposit == 0 {
            deposit = self.cell_code(v);
        }
        let mut structure = 0u8;
        for &k in blocks.built.at(gi, gj) {
            let (b, cap) = (&t.built[k as usize], &t.built_caps[k as usize]);
            if cap.holds(v) {
                structure = 1 + self
                    .built_kinds
                    .iter()
                    .position(|k| *k == b.kind)
                    .unwrap_or(0) as u8;
                break;
            }
        }
        // PQ19: bare rock the wind keeps swept shows its own reflectance;
        // under the dust mantle the regime's ground stands, mixed by the
        // share the mantle covers. PQ6b: under air the swept rock is
        // unweathered rock, the base-surface `ground.under_air` row (fresh
        // basalt), not an airless world's space-weathered soil.
        // The ground under lying snow or frost is the same ground, so its
        // mix holds there too and the frost's edge (PQ15d) mixes from it.
        let mut dust = 1.0;
        let mut sand_share = 0.0;
        let mut albedo = albedo;
        if COVERS[cover as usize] == "none" && matches!(COVERS[cov as usize], "none" | "ice") {
            if let Some((d, lift)) = mantle() {
                // L5: a crater's lee or flank moves the mantle (streaks.rs).
                let d = self.dust_marked(v, (d, lift), marks);
                dust = d;
                let go = crate::ice_ground::ground_optics();
                let rock = self
                    .rock
                    .iter()
                    .find(|(m, _)| *m == material)
                    .map(|x| x.1)
                    .or(match MATERIALS[material as usize] {
                        "basalt" => Some(go.basalt),
                        "regolith" => Some(go.regolith),
                        _ => None,
                    });
                if let Some(r) = rock {
                    albedo = d * albedo + (1.0 - d) * r;
                }
                // L5: sand the wind moves is caught on crater floors
                // (`streaks.rs`), as much as the air moves sand here; the
                // grains are the ground's own rock, kept clean of dust by
                // their own hopping, so they lie dark over the mantle.
                if marks.floor > 0.0 {
                    let sand = streaks.sand_share(marks.floor, lift);
                    if sand > 0.0 {
                        let r = rock.unwrap_or(go.basalt);
                        albedo = sand * r + (1.0 - sand) * albedo;
                        dust *= 1.0 - sand;
                        sand_share = sand;
                    }
                }
            }
        }
        // A flood (lava, a sea) buries what lay on the ground.
        if COVERS[cov as usize] != "none" && COVERS[cov as usize] != "ice" {
            snow = 0.0;
        }
        // PQ15d: lying snow or frost hides its share of the ground, so the
        // place reflects that share as the snow and the rest as the ground
        // (areal mixing), at the share the tile carries: the albedo runs
        // smoothly through the edge rather than jumping at half cover.
        let shown = m::round(snow.clamp(0.0, 1.0) * 255.0) / 255.0;
        let al = frost_over(albedo, shown, ice_albedo, COVERS[cov as usize] == "ice");
        let base = if COVERS[cov as usize] == "none" {
            t.material_rgb[material as usize]
        } else {
            t.cover_rgb[cov as usize]
        };
        let k = if COVERS[cov as usize] == "none" {
            1.0 - self.wet_darkening * wet
        } else {
            1.0
        };
        let ch = |x: u8| (m::round(x as f64 * k).clamp(0.0, 255.0)) as u32;
        let colour = (ch(base[0]) << 16) | (ch(base[1]) << 8) | ch(base[2]);
        SampleLayer {
            cover: cov,
            snow: m::round(snow.clamp(0.0, 1.0) * 255.0) as u8,
            dust: m::round(dust.clamp(0.0, 1.0) * 255.0) as u8,
            sand: m::round(sand_share.clamp(0.0, 1.0) * 255.0) as u8,
            wet: m::round(wet.clamp(0.0, 1.0) * 255.0) as u8,
            deposit,
            structure,
            albedo: al,
            ground_albedo: albedo,
            frost_share: shown,
            ice_albedo,
            colour,
        }
    }

    /// Why the ground at a place is covered and built as it is.
    pub fn explain(&self, lat_deg: f64, lon_deg: f64, h_m: f64, radius_km: f64) -> Vec<String> {
        let v = sphere::from_lat_lon(lat_deg, lon_deg);
        let mut out = vec![];
        if self.solid {
            let t = self.climate.t_at(lat_deg.to_radians(), h_m);
            out.push(format!(
                "mean temperature here {:.0} K at {:.0} m ({:.0} K at the datum and this latitude, {:.2} K per km lower with height)",
                t,
                h_m,
                self.climate.t_at(lat_deg.to_radians(), 0.0),
                self.climate.lapse_k_km()
            ));
            if !self.wet.is_empty() {
                out.push(format!(
                    "wetness {:.2}: {} wind band, {}",
                    self.wetness(v),
                    if self.climate.easterly(lat_deg.to_radians()) {
                        "easterly"
                    } else {
                        "westerly"
                    },
                    if self.climate.band_wetness(lat_deg.to_radians()) > 0.5 {
                        "under rising air"
                    } else {
                        "under sinking air"
                    }
                ));
            }
            if let Some(d) = self.dust_at(v) {
                out.push(if d >= 0.5 {
                    format!(
                        "dust mantle {:.0}%: the wind seldom gets strong enough here to set sand moving, so dust settling out of the air lies bright over the rock",
                        d * 100.0
                    )
                } else {
                    format!(
                        "dust mantle {:.0}%: winds here often set sand moving, and the hopping grains sweep the settling dust off, so the darker rock shows",
                        d * 100.0
                    )
                });
            }
        }
        let mut any = false;
        for d in self
            .deposits
            .iter()
            .filter(|d| sphere::angle(d.dir, v) * radius_km <= d.radius_km)
        {
            out.push(format!("{}: {}", d.kind, d.cause));
            any = true;
        }
        let cell = self.cell_code(v);
        if !any && cell != 0 {
            out.push(format!(
                "{}: from this ground's plate history",
                DEPOSITS[cell as usize]
            ));
        }
        for b in &self.built {
            if sphere::angle(b.dir, v) * radius_km <= b.radius_km {
                out.push(format!("{} ({}): {}", b.id, b.placed_by, b.why.join("; ")));
            }
        }
        for a in &self.applied {
            if let Some(x) = &a.impossible {
                out.push(format!("{} is tagged impossible: {x}", a.id));
            }
        }
        out
    }
}

// ---------------------------------------------------------------- aerostats

/// The band an aerostat can hold: tolerable pressure and temperature.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AerostatBand {
    pub low_km: f64,
    pub high_km: f64,
    pub p_bar: [f64; 2],
    pub t_k: [f64; 2],
    pub wind_m_s: f64,
    /// One circuit of the world at the equator, days.
    pub circuit_days: f64,
    pub below: Vec<String>,
    pub why: Vec<String>,
}

/// Where an aerostat can float on this world, or why it cannot.
pub fn aerostat_band(
    s: &CoverSettings,
    env: &SurfaceEnvelope,
    air: &Air,
    wind_m_s: Option<f64>,
) -> Result<AerostatBand, String> {
    let a = &s.aerostat;
    let g = env.gravity_m_s2.max(1e-6);
    if air.pressure_bar < a.p_bar[0] && !air.giant {
        return Err(format!(
            "the air is too thin to float in: {:.3} bar at the surface, the band needs {} to {} bar",
            air.pressure_bar, a.p_bar[0], a.p_bar[1]
        ));
    }
    let (z0, z1) = if air.giant {
        (-400_000.0, 200_000.0)
    } else {
        (0.0, 200_000.0)
    };
    let ok = |z: f64| {
        let (t, p) = air.profile(s, g, z);
        p >= a.p_bar[0] && p <= a.p_bar[1] && t >= a.t_k[0] && t <= a.t_k[1]
    };
    let mut z = z0;
    let mut lo = None;
    let mut hi = None;
    while z <= z1 {
        if ok(z) {
            if lo.is_none() {
                lo = Some(z);
            }
            hi = Some(z);
        } else if lo.is_some() {
            break;
        }
        z += a.step_m;
    }
    let (Some(lo), Some(hi)) = (lo, hi) else {
        let (t1, _) = air.profile(s, g, 0.0);
        return Err(format!(
            "no height has both {}–{} bar and {}–{} K in this air ({} {:.0} K at {:.2} bar{})",
            a.p_bar[0],
            a.p_bar[1],
            a.t_k[0],
            a.t_k[1],
            if air.giant {
                "at the 1 bar level"
            } else {
                "at the surface"
            },
            t1,
            air.pressure_bar,
            if air.giant {
                ", hotter only deeper where the pressure is higher"
            } else {
                ""
            }
        ));
    };
    let (t_lo, p_lo) = air.profile(s, g, lo);
    let (t_hi, p_hi) = air.profile(s, g, hi);
    let wind = wind_m_s.unwrap_or(a.wind_m_s);
    let circuit = 2.0 * m::PI * (env.reference_radius_m + 0.5 * (lo + hi))
        / wind.max(1e-6)
        / sse_core::sheet::DAY;
    let mut below = vec![];
    if !air.giant {
        below.push(format!(
            "the surface {:.0} km below: {:.0} K and {:.2} bar",
            lo / 1000.0,
            air.t_surface_k,
            air.pressure_bar
        ));
    } else {
        below.push("no surface: the air gets hotter and denser all the way down".into());
    }
    Ok(AerostatBand {
        low_km: lo / 1000.0,
        high_km: hi / 1000.0,
        p_bar: [p_lo, p_hi],
        t_k: [t_lo, t_hi],
        wind_m_s: wind,
        circuit_days: circuit,
        below,
        why: vec![
            format!(
                "{} air (molar mass {:.4} kg/mol, c_p {:.0} J/kg/K) cooling {:.2} K per km to a {} bar tropopause",
                air.gas,
                air.molar_kg,
                air.cp_j_kg_k,
                air.lapse_k_km(s, g),
                s.tropopause_bar
            ),
            a.source.clone(),
        ],
    })
}

#[cfg(test)]
mod slope_wind_tests {
    use super::*;
    use crate::scenario::{fixtures, settings};

    /// PQ19c: on a flat Mars with one cone, the night's drainage down the
    /// cone's flanks sweeps them, though the air there is thinner than on the
    /// plain round it; with no slope wind the flanks, being high, would be the
    /// dustiest ground in their latitudes. PQ19d: a shield as steep as Olympus
    /// Mons (22 km high, 300 km in radius) is swept bare. On a rise of half a
    /// degree the night's air has not come down far enough to be at full
    /// speed, so it keeps more, though still less than the plain.
    #[test]
    fn slope_winds_sweep_a_cones_flanks() {
        let (shield, plain) = flanks_and_plain(1.0, 5.0, 22_000.0);
        assert!(shield < 0.3, "the shield's flanks keep a mantle: {shield}");
        assert!(plain > 0.5, "the plain round it is bare: {plain}");
        let (rise, plain) = flanks_and_plain(2.0, 12.0, 6000.0);
        assert!(
            shield < rise && rise < plain,
            "swept {shield} on the shield, {rise} on the rise, {plain} on the plain"
        );
    }

    /// The mantle's cover on the middle third of a cone `r0` degrees in radius
    /// and `top` metres high at 20° S, 0° E, and on the plain in the same
    /// rows, on a grid of `step` degrees.
    fn flanks_and_plain(step: f64, r0: f64, top: f64) -> (f64, f64) {
        let s = settings();
        let b = fixtures()
            .into_iter()
            .find(|f| f.body.label == "Mars")
            .unwrap()
            .body;
        let e = crate::envelope(&s, &b);
        let x = sse_climate::Extra::default();
        let w = crate::climate::world_climate(&s, &b, &e, &x, b.age_gyr * 1000.0);
        let inp = CoverInputs {
            air: Air::guess(&s.cover, &e, b.pressure_bar, false),
            water: false,
            climate: &w,
            life: 0.0,
            plates: None,
            reshape: vec![],
            settle: vec![],
        };
        let cl = climate(&w, &inp, None);
        let (nlat, nlon) = ((180.0 / step) as usize, (360.0 / step) as usize);
        let lat0 = -20.0f64;
        let mut hgt = vec![0.0; nlat * nlon];
        let mut dist = vec![f64::INFINITY; nlat * nlon];
        for i in 0..nlat {
            let la = -90.0 + (i as f64 + 0.5) * step;
            for j in 0..nlon {
                let lo = -180.0 + (j as f64 + 0.5) * step;
                let (dy, dx) = (la - lat0, lo * m::cos(la.to_radians()));
                let d = m::sqrt(dy * dy + dx * dx);
                dist[i * nlon + j] = d;
                hgt[i * nlon + j] = top * (1.0 - d / r0).max(0.0);
            }
        }
        let liq = vec![false; nlat * nlon];
        let wet = vec![0u8; nlat * nlon];
        let cone = |v: [f64; 3]| {
            let (la, lo) = sphere::lat_lon(v);
            let (dy, dx) = (la - lat0, lo * m::cos(la.to_radians()));
            let d = m::sqrt(dy * dy + dx * dx);
            (top * (1.0 - d / r0).max(0.0), false)
        };
        let (dust, law) = dust_mantle_grid(
            &s,
            &w.climate,
            &cl,
            &hgt,
            &liq,
            &wet,
            nlat,
            nlon,
            e.gravity_m_s2,
            e.reference_radius_m,
            4000.0,
            true,
            &mut |_, v| cone(v),
        );
        assert_eq!(dust.len(), nlat * nlon);
        // Flanks (the cone's middle third by distance) against the plain in
        // the same rows.
        let (mut fl, mut nf, mut pl, mut np) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
        for i in 0..nlat {
            let la = -90.0 + (i as f64 + 0.5) * step;
            if (la - lat0).abs() > r0 {
                continue;
            }
            for j in 0..nlon {
                let k = i * nlon + j;
                let c = dust[k] as f64 / 255.0;
                if dist[k] > r0 / 3.0 && dist[k] < 2.0 * r0 / 3.0 {
                    fl += c;
                    nf += 1.0;
                } else if dist[k] > 2.0 * r0 {
                    pl += c;
                    np += 1.0;
                }
            }
        }
        let (fl, pl) = (fl / nf.max(1.0), pl / np.max(1.0));
        eprintln!("PQ19c cone: mantle cover on flanks {fl:.2}, on the plain {pl:.2} ({nf} and {np} cells)");
        assert!(nf > 10.0 && np > 100.0);
        assert!(law.is_some(), "winds lift dust");
        (fl, pl)
    }

    /// The slope's sine and its downhill direction from the heights round a place.
    #[test]
    fn slope_points_downhill() {
        // Height rises eastward by 1 km in 100 at the equator, on a round world of 3,000 km.
        let r = 3.0e6;
        let t = 0.01;
        let mut ground = |v: [f64; 3]| (sphere::lat_lon(v).1.to_radians() * r * t, false);
        let v = sphere::from_lat_lon(0.0, 20.0);
        let h = ground(v).0;
        let (s, e, n) = slope_round(&mut ground, v, h, 1e-2, r);
        assert!((s - t / m::sqrt(1.0 + t * t)).abs() < 1e-6, "{s}");
        assert!((e + 1.0).abs() < 1e-9 && n.abs() < 1e-6, "{e} {n}");
    }
}
