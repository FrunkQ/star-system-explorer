//! `sse.wind.saltation` (W9, weather review section 4): how often the wind
//! near the ground moves sand, on any world. Shared with geology's dune flag
//! (S3 wear) and, from W10, weather's dust.
//!
//! - **Fluid threshold** (the wind that starts grains hopping), after Shao and
//!   Lu 2000 as given by Kok et al. 2012 (eq. 2.8):
//!   u*ft = A_N sqrt(ρp g D / ρa + γ / (ρa D)), A_N = 0.111 (Shao and Lu's
//!   0.0123 inside the root).
//! - **Impact threshold** (the wind that keeps them hopping once started),
//!   Kok 2010: about 0.82 of the fluid threshold for loose sand on Earth, and
//!   an order of magnitude below it on Mars, where the impact threshold is
//!   "comparable to that on Earth". We hold it at its dense-air value: the
//!   impact threshold is the fluid threshold's 0.82 evaluated with the air no
//!   thinner than `impact_reference_kg_m3` (a registered fudge).
//! - Wind at `wind_height_m` from the friction speed by the law of the wall,
//!   U = (u*/κ) ln(z/z0), with z0 = D/30 (Kok et al. 2012).
//! - **Gusts**: a Weibull distribution of the wind about its mean,
//!   P(U > Ur) = exp(−[(Ur/Ū) Γ(1 + 1/k)]^k), k = 2 (Kok 2010 eq. 1).
//! - **Lofting**: where the air's own main gas freezes onto the ground in some
//!   season, its ice sublimes in sunlight and lifts grains without wind
//!   (Telfer et al. 2018, Pluto), so only the impact threshold must be met.
//! - **Transport share**: the share of the time sand moves. Once moving, sand
//!   keeps moving while the wind stays above the impact threshold (Kok 2010's
//!   hysteresis), so the share is P(>impact) wherever transport starts at all:
//!   lofted grains start it, and otherwise the chance that at least one of the
//!   year's ten-minute winds (the law of the wall's averaging time, Kok et al.
//!   2012) passes the fluid threshold, 1 − exp(−P(>fluid) × N). Taking one
//!   start a year as enough is ours (docs/fudges.md).
//!
//! There is no pressure cut: the Moon has no wind, so no saltation; Pluto at
//! 10 µbar has a little.

use crate::climate::Climate;
use crate::conditions::R_GAS;
use crate::settings::{Grain, SaltationSettings};
use serde::{Deserialize, Serialize};

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Saltation {
    pub grain: String,
    pub air_kg_m3: f64,
    /// Friction speeds that start and keep sand moving, m/s.
    pub fluid_u_star_m_s: f64,
    pub impact_u_star_m_s: f64,
    /// The same as winds at the reference height, m/s.
    pub fluid_wind_m_s: f64,
    pub impact_wind_m_s: f64,
    /// Mean wind at the reference height, m/s.
    pub mean_wind_m_s: f64,
    /// Shares of the time the wind passes each threshold.
    pub initiation: f64,
    pub sustained: f64,
    /// 0 to 1: grains lifted by subliming ice.
    pub lofting: f64,
    /// Share of the time sand moves (0 to 1).
    pub transport_share: f64,
}

/// The sand laws held once (RB0's held law): a map loop takes them at its
/// top and runs them per cell with no lookup by name. The same bits as
/// running each block by name; a law missing from the physics in force
/// gives the same answer as one that refuses.
pub struct Laws {
    threshold: Option<sse_physics::Law>,
    thin: Option<sse_physics::Law>,
    viscosity: Option<sse_physics::Law>,
    wall: Option<sse_physics::Law>,
    weibull: Option<sse_physics::Law>,
    impact: Option<sse_physics::Law>,
    share: Option<sse_physics::Law>,
}

impl Laws {
    /// Take the sand laws in force (inside the call that installed them).
    pub fn take() -> Laws {
        let held = |id: &str| sse_physics::law(id).ok();
        Laws {
            threshold: held("sse.surface.saltation_threshold"),
            thin: held("sse.surface.thin_air_threshold_ratio"),
            viscosity: held("sse.air.lennard_jones_viscosity"),
            wall: held("sse.surface.wall_wind"),
            weibull: held("sse.surface.weibull_exceedance"),
            impact: held("sse.surface.saltation_impact_threshold"),
            share: held("sse.surface.saltation_transport_share"),
        }
    }
}

fn run1(law: &Option<sse_physics::Law>, x: &[f64]) -> Option<f64> {
    law.as_ref()?.run1(x).ok()
}

/// The fluid threshold is block `sse.surface.saltation_threshold` (RB2b);
/// no threshold to pass (infinite) where it refuses.
fn u_star(l: &Laws, ss: &SaltationSettings, air: f64, g: f64, gr: &Grain) -> f64 {
    let d = gr.diameter_m.max(1e-9);
    run1(
        &l.threshold,
        &[air, g, d, gr.density_kg_m3, ss.a_n, ss.cohesion_n_m],
    )
    .unwrap_or(f64::INFINITY)
}

/// W10: the fluid threshold in thin air. Andreotti et al. (2021) measured,
/// at Martian pressure and below, a transport threshold that falls under
/// the Earth-calibrated laws once the Galileo number
/// G = √((ρp/ρf − 1) g d³) / ν drops below about 3; there the threshold
/// Shields number follows Θ D ≈ 8.8, D = √(ρp (ρp − ρf) g d³) / η (their
/// fit to the low-pressure tunnel data of Iversen and White 1982). The
/// fall is applied as a ratio to Shao and Lu's inertial part only (the
/// cohesion term is theirs to keep), never above 1, and handed over
/// smoothly about G = `thin.galileo_cut` (weight 1 / (1 + (G / G_c)^n)).
fn thin_ratio(
    l: &Laws,
    ss: &SaltationSettings,
    air: f64,
    mu: f64,
    g: f64,
    gr: &Grain,
) -> (f64, f64) {
    let t = &ss.thin;
    let d = gr.diameter_m.max(1e-9);
    let rp = gr.density_kg_m3;
    if air <= 0.0 || mu <= 0.0 || rp <= air {
        return (1.0, f64::INFINITY);
    }
    // RB2b: block `sse.surface.thin_air_threshold_ratio`; no fall where it
    // refuses.
    let Some(law) = &l.thin else {
        return (1.0, f64::INFINITY);
    };
    let mut o = [0.0; 2];
    law.run_into(
        &[
            air,
            mu,
            g,
            d,
            rp,
            ss.a_n,
            t.theta_d,
            t.galileo_cut.max(1e-9),
            t.handover_power,
        ],
        &mut o,
    )
    .map(|_| (o[0], o[1]))
    .unwrap_or((1.0, f64::INFINITY))
}

/// Viscosity of the air, Pa s: Chapman–Enskog for a Lennard-Jones gas,
/// μ = 2.6693e-6 √(M T) / (σ² Ω), M in g/mol, σ in Å, with Neufeld et al.'s
/// (1972) collision integral Ω(T*), T* = T / (ε/k); σ and ε/k by mole
/// fraction over the gases the sheet lists (Poling, Prausnitz and O'Connell
/// 2001, appendix B), the rest at `thin.default_gas`.
pub fn viscosity(
    ss: &SaltationSettings,
    gases: &std::collections::BTreeMap<String, f64>,
    molar_kg: f64,
    t_k: f64,
) -> f64 {
    viscosity_with(&Laws::take(), ss, gases, molar_kg, t_k)
}

/// [`viscosity`] with the sand laws held.
pub fn viscosity_with(
    l: &Laws,
    ss: &SaltationSettings,
    gases: &std::collections::BTreeMap<String, f64>,
    molar_kg: f64,
    t_k: f64,
) -> f64 {
    let t = &ss.thin;
    let (mut sigma, mut eps, mut tot) = (0.0, 0.0, 0.0);
    for (name, x) in gases {
        let lj = t.gases.get(name).unwrap_or(&t.default_gas);
        sigma += x * lj[0];
        eps += x * lj[1];
        tot += x;
    }
    if tot <= 0.0 {
        sigma = t.default_gas[0];
        eps = t.default_gas[1];
    } else {
        sigma /= tot;
        eps /= tot;
    }
    // RB2b: Chapman-Enskog with Neufeld's integral is block
    // `sse.air.lennard_jones_viscosity` (in its own units: g/mol, K, angstroms);
    // the mole-fraction means above are the mixing rule's plumbing.
    run1(
        &l.viscosity,
        &[molar_kg * 1000.0, t_k.max(1.0), sigma, eps.max(1e-9)],
    )
    .unwrap_or(0.0)
}

/// Wind at the reference height for a friction speed (law of the wall).
pub fn wind_for(ss: &SaltationSettings, u_star: f64, gr: &Grain) -> f64 {
    wind_with(&Laws::take(), ss, u_star, gr)
}

fn wind_with(l: &Laws, ss: &SaltationSettings, u_star: f64, gr: &Grain) -> f64 {
    // RB2b: the law of the wall is block `sse.surface.wall_wind`.
    run1(
        &l.wall,
        &[
            u_star,
            ss.karman,
            ss.wind_height_m,
            gr.diameter_m.max(1e-9),
            ss.roughness_per_diameter,
        ],
    )
    .unwrap_or(f64::INFINITY)
}

/// Share of the time a Weibull wind of mean `mean` blows above `ur`.
pub fn above(ss: &SaltationSettings, ur: f64, mean: f64) -> f64 {
    above_with(&Laws::take(), ss, ur, mean)
}

/// [`above`] with the sand laws held.
pub fn above_with(l: &Laws, ss: &SaltationSettings, ur: f64, mean: f64) -> f64 {
    if mean <= 0.0 || !mean.is_finite() {
        return 0.0;
    }
    // RB2b: block `sse.surface.weibull_exceedance`.
    run1(&l.weibull, &[ur, mean, ss.weibull_k.max(0.1)]).unwrap_or(0.0)
}

/// Saltation for an air density and viscosity, gravity, grain, mean wind
/// and lofting.
pub fn saltation(
    ss: &SaltationSettings,
    air_kg_m3: f64,
    viscosity_pa_s: f64,
    gravity_m_s2: f64,
    grain: &Grain,
    mean_wind_m_s: f64,
    lofting: f64,
) -> Saltation {
    saltation_with(
        &Laws::take(),
        ss,
        air_kg_m3,
        viscosity_pa_s,
        gravity_m_s2,
        grain,
        mean_wind_m_s,
        lofting,
    )
}

/// [`saltation`] with the sand laws held.
#[allow(clippy::too_many_arguments)]
pub fn saltation_with(
    l: &Laws,
    ss: &SaltationSettings,
    air_kg_m3: f64,
    viscosity_pa_s: f64,
    gravity_m_s2: f64,
    grain: &Grain,
    mean_wind_m_s: f64,
    lofting: f64,
) -> Saltation {
    let g = gravity_m_s2.max(1e-9);
    let (fluid, impact, ini, sus) = if air_kg_m3 > 0.0 {
        let fluid = u_star(l, ss, air_kg_m3, g, grain)
            * thin_ratio(l, ss, air_kg_m3, viscosity_pa_s, g, grain).0;
        let dense = u_star(l, ss, air_kg_m3.max(ss.impact_reference_kg_m3), g, grain);
        let impact = run1(&l.impact, &[dense, fluid, ss.impact_ratio]).unwrap_or(f64::INFINITY);
        let ini = above_with(l, ss, wind_with(l, ss, fluid, grain), mean_wind_m_s);
        let sus = above_with(l, ss, wind_with(l, ss, impact, grain), mean_wind_m_s);
        (fluid, impact, ini, sus)
    } else {
        (f64::INFINITY, f64::INFINITY, 0.0, 0.0)
    };
    let lofting = lofting.clamp(0.0, 1.0);
    let share = run1(&l.share, &[ini, sus, lofting, ss.gusts_per_year]).unwrap_or(0.0);
    Saltation {
        grain: grain.name.clone(),
        air_kg_m3,
        fluid_u_star_m_s: fluid,
        impact_u_star_m_s: impact,
        fluid_wind_m_s: if fluid.is_finite() {
            wind_with(l, ss, fluid, grain)
        } else {
            fluid
        },
        impact_wind_m_s: if impact.is_finite() {
            wind_with(l, ss, impact, grain)
        } else {
            impact
        },
        mean_wind_m_s,
        initiation: ini,
        sustained: sus,
        lofting,
        transport_share: share,
    }
}

/// Air density at the ground, kg/m³, from a band's temperature.
pub fn air_density(cl: &Climate, t_k: f64) -> f64 {
    air_density_of(&cl.conditions, t_k)
}

/// [`air_density`] from a world's conditions alone (OC1: the sea's wind
/// stress is read before the climate is assembled).
pub fn air_density_of(c: &crate::Conditions, t_k: f64) -> f64 {
    if !c.solid_surface || c.pressure_bar <= 0.0 {
        return 0.0;
    }
    c.pressure_bar * 1.0e5 * c.mean_molar_kg / (R_GAS * t_k.max(1.0))
}

/// The mean wind at the reference height at a latitude: a share
/// (`ten_metre_share`) of the climate's near-ground zonal wind together with
/// the eddies' gusts, a share of the eddy wind that falls as the cube root of
/// the air's density over Earth's (the same power carries a slower wind in
/// denser air), scaled by how well the air acts as a fluid.
pub fn mean_wind(ss: &SaltationSettings, cl: &Climate, lat_deg: f64) -> f64 {
    mean_wind_with(ss, cl, lat_deg, cl.wind_at(lat_deg))
}

/// [`mean_wind`] with the zonal wind `u` (one season's, say) given.
pub fn mean_wind_with(ss: &SaltationSettings, cl: &Climate, lat_deg: f64, u: f64) -> f64 {
    let st = &cl.circulation.strengths;
    let rho = air_density(cl, cl.t_at(lat_deg));
    // RB2b: block `sse.surface.gusty_mean_wind`.
    sse_physics::run(
        "sse.surface.gusty_mean_wind",
        &[
            u,
            rho,
            ss.impact_reference_kg_m3,
            ss.gust_share,
            st.eddy_wind_m_s,
            st.collisional,
            ss.ten_metre_share,
        ],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

/// Lofting at a latitude: ice of the air's main gas sublimes from the
/// ground there. With the exchange (W8) it is the share of the year's
/// seasons in which the band holds ice and loses it to the air; without
/// one, whether the coldest season reaches the frost point (smoothly, over
/// `lofting_width` of it).
pub fn lofting(ss: &SaltationSettings, cl: &Climate, lat_deg: f64) -> f64 {
    if let Some(ex) = &cl.exchange {
        let ns = ex.seasons.len().max(1) as f64;
        let share: Vec<f64> = (0..cl.lat_deg.len())
            .map(|j| {
                ex.seasons
                    .iter()
                    .filter(|s| s.ice_kg_m2[j] > 0.0 && s.flux_kg_m2_s[j] < 0.0)
                    .count() as f64
                    / ns
            })
            .collect();
        return cl.lerp(&share, lat_deg).clamp(0.0, 1.0);
    }
    let Some(tc) = cl.circulation.strengths.condense_k else {
        return 0.0;
    };
    let t_min = cl.lerp(&cl.t_min_k, lat_deg);
    // RB2b: block `sse.surface.frost_lofting`.
    sse_physics::run("sse.surface.frost_lofting", &[tc, t_min, ss.lofting_width])
        .map(|v| v[0])
        .unwrap_or(0.0)
}

/// Saltation of `grain` at a latitude under the one climate.
pub fn at(ss: &SaltationSettings, cl: &Climate, lat_deg: f64, grain: &Grain) -> Saltation {
    let t = cl.t_at(lat_deg);
    saltation(
        ss,
        air_density(cl, t),
        viscosity(ss, &cl.conditions.gases, cl.conditions.mean_molar_kg, t),
        cl.conditions.gravity_m_s2,
        grain,
        mean_wind(ss, cl, lat_deg),
        lofting(ss, cl, lat_deg),
    )
}

/// Dune activity, 0 to 1, from Lancaster's (1988) mobility index
/// M = W / (P / PE), W the percentage of the time the wind moves sand: fully
/// inactive below `inactive` (50), fully active above `active` (200),
/// linear between. P / PE is floored at `aridity_floor`, so a rainless world
/// still needs some wind.
pub fn dune_activity(ss: &SaltationSettings, transport_share: f64, aridity: f64) -> f64 {
    let mi = &ss.mobility;
    let w = 100.0 * transport_share.max(0.0);
    let mob = w / aridity.max(mi.aridity_floor);
    ((mob - mi.inactive) / (mi.active - mi.inactive).max(1e-9)).clamp(0.0, 1.0)
}

/// The grain a ground of this temperature is made of: the first whose
/// `below_k` is above it (ice sands on cold worlds), else the last.
pub fn grain_for(ss: &SaltationSettings, t_k: f64) -> &Grain {
    ss.grains
        .iter()
        .find(|g| g.below_k.is_some_and(|b| t_k < b))
        .unwrap_or_else(|| ss.grains.last().expect("at least one grain"))
}

/// Mobility settings check for `ClimateSettings::from_packs`.
pub(crate) fn check(ss: &SaltationSettings) -> Result<(), String> {
    if ss.grains.is_empty() || ss.grains.last().is_some_and(|g| g.below_k.is_some()) {
        return Err("saltation needs grains, the last with no below_k (the fallback)".into());
    }
    if ss.mobility.active <= ss.mobility.inactive {
        return Err("dune mobility: active must exceed inactive".into());
    }
    Ok(())
}
