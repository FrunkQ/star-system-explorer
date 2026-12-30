//! IC1: ice that lasts the year (`sse.climate.lasting_ice`). Where a
//! substance of the air would keep ice on the ground through every season:
//! a world's perennial caps (Mars's water-ice north cap, methane frost on
//! Pluto), from its climate's own seasons, never from its name.
//!
//! - **The ice's own temperature.** A patch of ice in a band sees the band's
//!   air, heat transport and ground below, but absorbs sunlight with its own
//!   albedo. Its surface balance is the band's with that one term changed,
//!   ε σ T_i⁴ = ε σ T⁴ − q (α_i − α), ε the world's effective emissivity. Under the main gas's seasonal frost the patch sits at that
//!   frost point, as the band does.
//! - **Vapour stability** (Mellon and Jakosky 1993): ice gains over the
//!   year where the year's mean vapour density at its surface,
//!   p_sat(T_i) M / (R T_i), is no more than the air's, p_v M / (R T), with
//!   p_v the gas's share of the surface pressure. Elsewhere it sublimes away
//!   over the years, however cold its winters. Vapour in the air needs a
//!   reservoir, and the ice that sublimes least holds it: the air near the
//!   ground is at least as humid as that coldest trap keeps it (Richardson
//!   and Wilson 2002), so a world with the gas in its air always keeps ice
//!   in its best trap, if that stays below the triple point all year.
//! - **Round the day.** The vapour curve is steep, so a day's mean vapour
//!   is set by its warmest hours: each season's daily mean carries the day's
//!   swing of the ice's surface (its sunlight's first harmonic against its
//!   radiation, the air's grip and its thermal inertia). A summer pole under
//!   a circling sun barely swings; a mid-latitude noon does.
//! - It runs only on solid ground, for gases of the air with a vapour curve
//!   on the sheet, other than the air's exchanging main gas (its own
//!   perennial ice is the exchange's) and the surface liquid (rain and snow
//!   carry that one). Sublimation's own cooling is left out, so a patch at
//!   the edge reads a little warm: the test errs toward bare ground.

use crate::climate::Climate;
use crate::ebm;
use crate::settings::ClimateSettings;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

use crate::exchange::SIGMA_SB;

/// Points round the day at which the vapour curve is read.
const DAY_STEPS: usize = 24;

/// One substance's lasting ice, band by band south to north.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LastingIce {
    pub gas: String,
    pub name: String,
    /// The ice's Bond albedo used for its own temperature.
    pub albedo: f64,
    /// The gas's partial pressure in the air, Pa.
    pub vapour_pa: f64,
    /// The ice's warmest moment: its warmest season's daily mean plus the
    /// day's swing, K.
    pub t_ice_max_k: Vec<f64>,
    /// Year-mean vapour density at the ice's surface over the air's: ice
    /// lasts where it is at most 1.
    pub vapour_ratio: Vec<f64>,
    pub lasts: Vec<bool>,
}

/// The day's swing of the ice's surface temperature about its daily mean,
/// K (half the range): the first harmonic of the day's absorbed sunlight,
/// a₁ = S(1 − α)/π · (2 sin φ sin δ sin h₀ + cos φ cos δ (h₀ + sin h₀ cos h₀)),
/// against the surface's radiative and air coupling and its thermal inertia
/// I at the day's frequency ω: |ΔT| = a₁ / |G + I √ω e^{iπ/4}| (the
/// periodic skin solution, Carslaw and Jaeger 1959; Pierrehumbert 2010,
/// ch. 7). A summer pole, under a sun that circles at one height, barely
/// swings; a mid-latitude noon peaks far above the day's mean, and a
/// vapour pressure's steep curve reads the peak.
fn day_swing(
    c: &crate::Conditions,
    s_w_m2: f64,
    absorb: f64,
    lat_deg: f64,
    decl_deg: f64,
    g: f64,
    inertia: f64,
) -> f64 {
    let day_h = c.solar_day_hours();
    if !day_h.is_finite() || day_h <= 0.0 || s_w_m2 <= 0.0 {
        return 0.0;
    }
    let (p, d) = (ebm::rad(lat_deg), ebm::rad(decl_deg));
    let x = -m::tan(p) * m::tan(d);
    let h0 = if x >= 1.0 {
        0.0
    } else if x <= -1.0 {
        m::PI
    } else {
        m::acos(x)
    };
    let a1 = s_w_m2 * absorb / m::PI
        * (2.0 * m::sin(p) * m::sin(d) * m::sin(h0)
            + m::cos(p) * m::cos(d) * (h0 + m::sin(h0) * m::cos(h0)));
    let w = 2.0 * m::PI / (day_h * 3600.0);
    let k = inertia * m::sqrt(w) / m::sqrt(2.0);
    a1.abs() / m::sqrt((g + k) * (g + k) + k * k)
}

/// The ice's surface temperature in each season of `k`, band by band: its
/// daily mean and its day's swing, K.
// code block: sse.climate.lasting_ice
pub(crate) fn ice_temps(cs: &ClimateSettings, k: &Climate, albedo: f64) -> Vec<Vec<(f64, f64)>> {
    let c = &k.conditions;
    // The patch radiates from its own surface, ε σ T⁴, with the world's
    // effective emissivity (its outgoing flux over σT̄⁴): a patch makes no
    // vapour feedback of its own, so Budyko's world-wide slope is not its.
    let t_bar = c.t_surface_k.max(1.0);
    let eps = (c.absorbed_w_m2() + c.internal_flux_w_m2).max(1e-9)
        / (SIGMA_SB * t_bar * t_bar * t_bar * t_bar);
    let ns = k.seasons.len().max(1);
    // The air's grip on the ground (sensible heat), W m⁻² K⁻¹.
    let cp_air = 3.5 * crate::conditions::R_GAS / c.mean_molar_kg.max(1e-6);
    let rho = c.pressure_bar * 1.0e5 * c.mean_molar_kg
        / (crate::conditions::R_GAS * c.t_surface_k.max(1.0));
    let h_air = rho * cp_air * cs.land_sea.land_exchange_m_s;
    let inertia = ebm::seasonal_inertia(cs, c);
    k.seasons
        .iter()
        .enumerate()
        .map(|(s, season)| {
            (0..season.t_k.len())
                .map(|j| {
                    let t = season.t_k[j];
                    if let Some(ex) = &k.exchange {
                        // Under the main gas's frost: its frost point.
                        let e = &ex.seasons[s];
                        if e.ice_kg_m2.get(j).copied().unwrap_or(0.0) > 0.0 || t <= e.frost_k + 0.01
                        {
                            return (e.frost_k, 0.0);
                        }
                    }
                    let a = season.albedo[j].clamp(0.0, 0.99);
                    let q = season.absorbed_w_m2[j] / (1.0 - a);
                    let extra = -q * (albedo - a);
                    let t4 = t * t * t * t + extra / (eps * SIGMA_SB);
                    let ti = m::sqrt(m::sqrt(t4.max(1.0)));
                    // The main gas frosts onto anything colder than its frost point.
                    let ti = match &k.exchange {
                        Some(ex) => ti.max(ex.seasons[s].frost_k),
                        None => ti,
                    };
                    let decl = ebm::declination_deg(c, (s as f64 + 0.5) / ns as f64);
                    let rad_g = 4.0 * eps * SIGMA_SB * ti * ti * ti;
                    let s_now = q / ebm::insolation(1.0, season.lat_deg[j], decl).max(1e-12);
                    let swing = if q > 0.0 {
                        day_swing(
                            c,
                            s_now,
                            1.0 - albedo,
                            season.lat_deg[j],
                            decl,
                            rad_g + h_air,
                            inertia,
                        )
                    } else {
                        0.0
                    };
                    (ti, swing)
                })
                .collect()
        })
        .collect()
}

/// Every substance of `k`'s air whose ice would last somewhere.
// code block: sse.climate.lasting_ice
pub fn lasting_ice(cs: &ClimateSettings, k: &Climate) -> Vec<LastingIce> {
    let c = &k.conditions;
    if !c.solid_surface || c.pressure_bar <= 0.0 || k.seasons.is_empty() {
        return vec![];
    }
    let main = k.exchange.as_ref().map(|e| e.gas.as_str());
    // The air's pressure: the exchange's year mean where the main gas
    // freezes in and out, else the given surface pressure.
    let p0 = match &k.exchange {
        Some(ex) => {
            let x = c.gases.get(&ex.gas).copied().unwrap_or(1.0).max(1e-9);
            ex.p_mean_pa / x
        }
        None => c.pressure_bar * 1.0e5,
    };
    let mut out = vec![];
    for sub in &cs.substances {
        let x = c.gases.get(&sub.gas).copied().unwrap_or(0.0);
        if x <= 0.0 || Some(sub.gas.as_str()) == main || c.liquid.as_deref() == Some(&sub.name) {
            continue;
        }
        let albedo = cs
            .exchange
            .frost_albedo
            .get(&sub.gas)
            .copied()
            .unwrap_or(c.albedo);
        let pv = x * p0;
        let temps = ice_temps(cs, k, albedo);
        let n = k.lat_deg.len();
        let ns = temps.len() as f64;
        // Year-mean vapour density at the ice's surface and in the air
        // (M / R cancels), band by band; ice only where it stays solid.
        let mut at_ice = vec![0.0; n];
        let mut in_air = vec![0.0; n];
        let mut t_max = vec![0.0f64; n];
        for j in 0..n {
            for (s, ts) in temps.iter().enumerate() {
                let (ti, dt) = ts[j];
                t_max[j] = t_max[j].max(ti + dt);
                // The day's mean vapour density, read round the day.
                let mut day = 0.0;
                for h in 0..DAY_STEPS {
                    let th = 2.0 * m::PI * (h as f64 + 0.5) / DAY_STEPS as f64;
                    let tt = (ti + dt * m::cos(th)).max(1.0);
                    day += ebm::p_sat(sub, tt) / tt;
                }
                at_ice[j] += day / DAY_STEPS as f64 / ns;
                in_air[j] += pv / k.seasons[s].t_k[j].max(1e-9) / ns;
            }
        }
        let solid: Vec<bool> = t_max.iter().map(|t| *t < sub.triple_k).collect();
        // The coldest trap: vapour in the air needs a reservoir, and the
        // ice that sublimes least over the year holds it, so the air near
        // the ground is at least as humid as that trap keeps it (Richardson
        // and Wilson 2002: the summer cap's temperature sets the air's
        // water). Where the given air is wetter, it rules.
        let trap = (0..n)
            .filter(|j| solid[*j])
            .map(|j| at_ice[j])
            .fold(f64::INFINITY, f64::min);
        let ratio: Vec<f64> = (0..n)
            .map(|j| at_ice[j] / in_air[j].max(trap).max(1e-300))
            .collect();
        // Within a part in a million, so a world symmetric about its
        // equator keeps both poles' traps, not whichever rounding favours.
        let lasts: Vec<bool> = (0..n).map(|j| solid[j] && ratio[j] <= 1.0 + 1e-6).collect();
        if lasts.iter().any(|x| *x) {
            out.push(LastingIce {
                gas: sub.gas.clone(),
                name: sub.name.clone(),
                albedo,
                vapour_pa: pv,
                t_ice_max_k: t_max,
                vapour_ratio: ratio,
                lasts,
            });
        }
    }
    out
}
