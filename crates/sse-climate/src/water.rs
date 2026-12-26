//! The water a place receives (W9, weather review section 4): rain, snow,
//! melt, evaporation and runoff at any latitude and height, read off the one
//! climate's seasons, so geology (S3 wear's rivers and glaciers, S9 strata,
//! S14b karst) and weather share one supply. The surface asks once per cell
//! and epoch with the cell's own height, so a mountain gets its own snow line.
//!
//! - **Temperature** at the place: the band's season temperature less the
//!   lapse rate times the height.
//! - **Rain or snow**: precipitation falls as snow when the air at the time is
//!   colder than the freezing point plus `snow_offset_k` (1.0 K, the mean 50 %
//!   rain-snow threshold over the Northern Hemisphere, Jennings et al. 2018).
//!   Air temperature about a season's mean scatters with `sigma_k` (5 K,
//!   Calov and Greve 2005), so a season's snow share is
//!   Φ((T_freeze + offset − T) / σ).
//! - **Melt**: positive degree days with the same scatter, the expected
//!   excess over freezing σ/√(2π) e^(−T²/2σ²) + (T/2) erfc(−T/(√2σ)) per day
//!   (Calov and Greve 2005), melting snow at `ddf_snow_mm` and bare ice at
//!   `ddf_ice_mm` per degree day (Braithwaite 1995: about 8 mm for ice, snow
//!   less than half of that).
//! - **Ice balance**: snow less what melts in the year; above zero the snow
//!   outlasts the summer and builds a glacier.
//! - **Potential evaporation**: the energy-limited latent flux the climate
//!   already uses (the share of sunlight reaching wet ground that evaporates,
//!   `supply.latent_share`), only while the ground is not frozen.
//! - **Evaporation and runoff** from the water that reaches the ground (rain
//!   and melt) by Fu's (1981) Budyko curve, E/W = 1 + Φ − (1 + Φ^ω)^(1/ω),
//!   Φ = PE/W, with ω = 2.6, the value that matches Budyko's curve (Zhang et
//!   al. 2004). Runoff is W − E.
//!
//! A world without a surface liquid gets no water at all (its frosts and
//! moving ices are W8's `sse.volatile.exchange`).

use crate::climate::Climate;
use crate::ebm;
use crate::settings::{ClimateSettings, AREA_QUANTITIES};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

const YEAR_S: f64 = sse_core::sheet::YR_JULIAN;

/// The water supply at one place, per year (metres of the liquid).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct WaterSupply {
    /// Annual mean, coldest and warmest season temperature at the place, K.
    pub t_k: f64,
    pub t_cold_k: f64,
    pub t_warm_k: f64,
    pub precip_m_yr: f64,
    pub rain_m_yr: f64,
    pub snow_m_yr: f64,
    /// Snow that melts in the year.
    pub melt_m_yr: f64,
    /// Snow less what melts (positive: a glacier grows).
    pub ice_balance_m_yr: f64,
    pub pet_m_s: f64,
    pub evap_m_s: f64,
    pub runoff_m_yr: f64,
    /// Precipitation over potential evaporation (Lancaster's P / PE).
    pub aridity: f64,
    /// Share of the year's precipitation in the warmer half of the seasons.
    pub summer_share: f64,
    /// Annual precipitation over ten times Köppen's dryness threshold
    /// (Kottek et al. 2006): below 1 is arid, below 0.5 desert.
    pub p_over_pth: f64,
    /// The surface liquid's freezing point, K (0 without one).
    pub freeze_k: f64,
    /// The liquid is water.
    pub water: bool,
}

impl WaterSupply {
    /// Snow less melt, metres of liquid a second.
    pub fn ice_balance_m_s(&self) -> f64 {
        self.ice_balance_m_yr / YEAR_S
    }

    /// Something falls here in some season.
    pub fn falls(&self) -> bool {
        self.precip_m_yr > 0.0
    }
}

/// Standard normal cumulative distribution.
fn phi(x: f64) -> f64 {
    0.5 * m::erfc(-x / core::f64::consts::SQRT_2)
}

/// Expected degrees above freezing per day for a mean `t` (relative to
/// freezing) with scatter `s` (Calov and Greve 2005).
pub fn degree_days_per_day(t: f64, s: f64) -> f64 {
    if s <= 0.0 {
        return t.max(0.0);
    }
    s / m::sqrt(2.0 * m::PI) * m::exp(-t * t / (2.0 * s * s))
        + 0.5 * t * m::erfc(-t / (core::f64::consts::SQRT_2 * s))
}

/// Fu's evaporation for water input `w` and potential evaporation `pe`.
pub fn fu_evaporation(w: f64, pe: f64, omega: f64) -> f64 {
    if w <= 0.0 || pe <= 0.0 {
        return 0.0;
    }
    let x = pe / w;
    let e = w * (1.0 + x - m::pow(1.0 + m::pow(x, omega), 1.0 / omega));
    e.clamp(0.0, w.min(pe))
}

/// The water supply at `lat_deg` and `height_m` above the datum, under the
/// one climate with a lapse rate of `lapse_k_km`.
pub fn water_at(
    cs: &ClimateSettings,
    cl: &Climate,
    lapse_k_km: f64,
    lat_deg: f64,
    height_m: f64,
) -> WaterSupply {
    let cool = lapse_k_km * height_m.max(0.0) / 1000.0;
    let temps: Vec<f64> = cl
        .seasons
        .iter()
        .map(|s| cl.lerp(&s.t_k, lat_deg) - cool)
        .collect();
    water_from(cs, cl, lat_deg, &temps, 1.0)
}

/// The water supply of a place at `lat_deg` whose own season temperatures
/// (one per season of the climate) and share of its band's rain are known: a
/// rain shadow, a coast, a mountain. [`water_at`] with the band's own.
pub fn water_from(
    cs: &ClimateSettings,
    cl: &Climate,
    lat_deg: f64,
    temps: &[f64],
    rain_share: f64,
) -> WaterSupply {
    let ws = &cs.water;
    let c = &cl.conditions;
    let ns = cl.seasons.len().max(1);
    let t_k = temps.iter().sum::<f64>() / ns as f64;
    let t_cold_k = temps.iter().cloned().fold(f64::INFINITY, f64::min);
    let t_warm_k = temps.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let Some(liq) = ebm::liquid(cs, c) else {
        return WaterSupply {
            t_k,
            t_cold_k,
            t_warm_k,
            ..Default::default()
        };
    };
    let rho = liq.condensed_kg_m3;
    let to_m_yr = YEAR_S / rho;
    let tf = liq.triple_k;
    let sun = ebm::surface_sun_fraction(cs, c) * cs.supply.latent_share;
    let days = c.year_days.max(1e-6) / ns as f64;
    let (mut precip, mut snow, mut pet, mut pdd, mut summer) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for (s, t) in cl.seasons.iter().zip(temps) {
        let p = cl.lerp(&s.precip, lat_deg).max(0.0) * rain_share * to_m_yr / ns as f64;
        let share = phi((tf + ws.snow_offset_k - t) / ws.sigma_k.max(1e-9));
        precip += p;
        snow += p * share;
        if *t >= t_k {
            summer += p;
        }
        // Energy-limited evaporation while the ground is not frozen.
        let unfrozen = phi((t - tf) / ws.sigma_k.max(1e-9));
        let e = cl.lerp(&s.absorbed_w_m2, lat_deg).max(0.0) * sun / liq.latent_j_kg;
        pet += e * to_m_yr / ns as f64 * unfrozen;
        pdd += degree_days_per_day(t - tf, ws.sigma_k) * days;
    }
    // Snow melts first at the snow factor; degree days left over melt ice.
    let melt_cap = ws.ddf_snow_mm * 1.0e-3 * pdd * 1000.0 / rho;
    let melt = melt_cap.min(snow);
    let left_dd = if ws.ddf_snow_mm > 0.0 {
        (melt_cap - melt) / (ws.ddf_snow_mm * 1.0e-3 * 1000.0 / rho)
    } else {
        0.0
    };
    let ablate = left_dd * ws.ddf_ice_mm * 1.0e-3 * 1000.0 / rho;
    let ice_balance = snow - melt - ablate;
    let input = precip - snow + melt;
    let evap = fu_evaporation(input, pet, ws.fu_omega);
    let runoff = (input - evap).max(0.0);
    let aridity = if pet > 0.0 {
        precip / pet
    } else if precip > 0.0 {
        1.0e6
    } else {
        0.0
    };
    let summer_share = if precip > 0.0 { summer / precip } else { 0.5 };
    // Köppen's dryness threshold in mm (Kottek et al. 2006 eq. 2.1).
    let t_c = t_k - sse_core::sheet::T0C;
    let pth = 2.0 * t_c
        + if summer_share >= 2.0 / 3.0 {
            28.0
        } else if summer_share <= 1.0 / 3.0 {
            0.0
        } else {
            14.0
        };
    let p_mm = precip * 1000.0;
    let p_over_pth = if pth > 0.0 {
        p_mm / (10.0 * pth)
    } else {
        1.0e6
    };
    WaterSupply {
        t_k,
        t_cold_k,
        t_warm_k,
        precip_m_yr: precip,
        rain_m_yr: precip - snow,
        snow_m_yr: snow,
        melt_m_yr: melt,
        ice_balance_m_yr: ice_balance,
        pet_m_s: pet / YEAR_S,
        evap_m_s: evap / YEAR_S,
        runoff_m_yr: runoff,
        aridity,
        summer_share,
        p_over_pth,
        freeze_k: tf,
        water: liq.gas == "h2o",
    }
}

/// A quantity an area rule may read.
pub fn quantity(w: &WaterSupply, q: &str) -> f64 {
    match q {
        "liquid" => f64::from(u8::from(w.freeze_k > 0.0)),
        "liquid_water" => f64::from(u8::from(w.water)),
        "ice_balance_m_yr" => w.ice_balance_m_yr,
        "precip_m_yr" => w.precip_m_yr,
        "runoff_m_yr" => w.runoff_m_yr,
        "aridity" => w.aridity,
        "p_over_pth" => w.p_over_pth,
        "t_cold_c" => w.t_cold_k - sse_core::sheet::T0C,
        "t_warm_c" => w.t_warm_k - sse_core::sheet::T0C,
        "t_mean_c" => w.t_k - sse_core::sheet::T0C,
        "t_warm_over_freeze_k" => w.t_warm_k - w.freeze_k,
        "snow_share" => {
            if w.precip_m_yr > 0.0 {
                w.snow_m_yr / w.precip_m_yr
            } else {
                0.0
            }
        }
        _ => {
            debug_assert!(!AREA_QUANTITIES.contains(&q), "unhandled {q}");
            f64::NAN
        }
    }
}

/// The area's climate label: the first rule whose conditions all hold
/// (a label read off the numbers; nothing reads it back).
pub fn area<'a>(cs: &'a ClimateSettings, w: &WaterSupply) -> (&'a str, &'a str) {
    cs.areas
        .rules
        .iter()
        .find(|r| r.when.iter().all(|(q, range)| range.holds(quantity(w, q))))
        .map(|r| (r.area.as_str(), r.because.as_str()))
        .unwrap_or(("unknown", ""))
}

/// PQ15: the rules lying snow follows on one world: the W9 settings and its
/// liquid's freezing point and density, kept so a surface can read snow at
/// any place and date without the whole settings sheet.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SnowRules {
    pub snow_offset_k: f64,
    pub sigma_k: f64,
    pub ddf_snow_mm: f64,
    pub freeze_k: f64,
    pub liquid_kg_m3: f64,
    pub year_days: f64,
    /// Settled snow's share of its liquid's density.
    pub snow_settled_share: f64,
}

/// The snow rules of a climate, or None without a surface liquid.
pub fn snow_rules(cs: &ClimateSettings, cl: &Climate) -> Option<SnowRules> {
    let ws = &cs.water;
    let liq = ebm::liquid(cs, &cl.conditions)?;
    Some(SnowRules {
        snow_offset_k: ws.snow_offset_k,
        sigma_k: ws.sigma_k,
        ddf_snow_mm: ws.ddf_snow_mm,
        freeze_k: liq.triple_k,
        liquid_kg_m3: liq.condensed_kg_m3,
        year_days: cl.conditions.year_days,
        snow_settled_share: ws.snow_settled_share,
    })
}

/// PQ15: what one place's seasons do to lying snow, ready to be read at any
/// date: the snow each season brings and the most its degree days can melt,
/// m of liquid, from the same rules as [`water_at`] at the place's own
/// season temperatures.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct SnowYear {
    pub snow_m: Vec<f64>,
    pub melt_cap_m: Vec<f64>,
}

/// The seasons of lying snow at a place with season temperatures `temps`
/// (K, one per season) and season precipitation `precip_m` (m of liquid
/// falling in each season).
pub fn snow_year(r: &SnowRules, temps: &[f64], precip_m: &[f64]) -> SnowYear {
    let ns = temps.len().max(1);
    let days = r.year_days.max(1e-6) / ns as f64;
    let sig = r.sigma_k.max(1e-9);
    let per_dd = r.ddf_snow_mm * 1.0e-3 * 1000.0 / r.liquid_kg_m3.max(1e-9);
    SnowYear {
        snow_m: temps
            .iter()
            .zip(precip_m)
            .map(|(t, p)| p.max(0.0) * phi((r.freeze_k + r.snow_offset_k - t) / sig))
            .collect(),
        melt_cap_m: temps
            .iter()
            .map(|t| per_dd * degree_days_per_day(t - r.freeze_k, r.sigma_k) * days)
            .collect(),
    }
}

/// Depth of lying snow or frost, m, from its mass per square metre and the
/// density of the condensate it is made of: settled snow is `snow_settled_share`
/// of that density.
/// PQ15c and IC1: the share of ground hidden by lying snow or frost of a
/// depth, read off its block (`sse.surface.snow_cover_fraction`) once per
/// call at `steps` + 1 even depths up to where it hides all but a thousandth
/// (found by doubling). Returns that depth, m, and the shares; read them
/// with [`cover_share_at`]. The climate's frost and the ground's picture
/// read the same table.
pub fn cover_share_table(steps: usize) -> (f64, Vec<f64>) {
    let share = |d: f64| {
        sse_physics::run("sse.surface.snow_cover_fraction", &[d])
            .map(|o| o[0])
            .unwrap_or(0.0)
    };
    let mut top = 1e-4;
    while share(top) < 0.999 && top < 1e3 {
        top *= 2.0;
    }
    let shares = (0..=steps.max(1))
        .map(|k| share(top * k as f64 / steps.max(1) as f64))
        .collect();
    (top, shares)
}

/// The share hidden at `depth_m` from a [`cover_share_table`].
pub fn cover_share_at(top_m: f64, shares: &[f64], depth_m: f64) -> f64 {
    let n = shares.len();
    if n < 2 || depth_m <= 0.0 {
        return 0.0;
    }
    let x = (depth_m / top_m * (n - 1) as f64).min((n - 1) as f64);
    let i = (x as usize).min(n - 2);
    let a = x - i as f64;
    shares[i] + (shares[i + 1] - shares[i]) * a
}

pub fn lying_depth_m(snow_settled_share: f64, kg_m2: f64, condensed_kg_m3: f64) -> f64 {
    kg_m2.max(0.0) / (condensed_kg_m3 * snow_settled_share).max(1e-9)
}

/// PQ15: the rain and snow falling in each season at a latitude, m of
/// liquid, as [`water_at`] counts it (each season an equal share of the
/// year's rate).
pub fn season_precip_m(r: &SnowRules, cl: &Climate, lat_deg: f64) -> Vec<f64> {
    let ns = cl.seasons.len().max(1) as f64;
    cl.seasons
        .iter()
        .map(|s| cl.lerp(&s.precip, lat_deg).max(0.0) * YEAR_S / r.liquid_kg_m3.max(1e-9) / ns)
        .collect()
}

/// Lying snow at a phase of the year (0 = northern spring; season k spans
/// k/n to (k + 1)/n), m of liquid: each season adds its snow and melts what
/// its degree days can, carried round the year twice so the autumn's snow
/// is there in winter. Snow that outlasts the summer keeps piling up (a
/// glacier's accumulation zone): it is reported as one more year's worth.
pub fn snow_on_ground(y: &SnowYear, phase: f64) -> f64 {
    let ns = y.snow_m.len();
    if ns == 0 {
        return 0.0;
    }
    let p = (phase - m::floor(phase)) * ns as f64;
    let k = (m::floor(p) as usize).min(ns - 1);
    let f = p - k as f64;
    let mut pack = 0.0;
    for lap in 0..2 {
        for s in 0..ns {
            let part = if lap == 1 && s == k { f } else { 1.0 };
            pack += y.snow_m[s] * part;
            pack -= pack.min(y.melt_cap_m[s] * part);
            if lap == 1 && s == k {
                return pack;
            }
        }
    }
    pack
}
