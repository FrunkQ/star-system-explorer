//! The wind at 10 m: one distribution per band, read by everything that
//! needs the wind near the ground (blown sand, sea waves).
//!
//! The wind vector is its mean plus a transient part, each component of
//! which is Gaussian with the same spread σ (the isotropic Gaussian vector
//! wind, Monahan 2006). The mean is the circulation's prevailing wind:
//! easterly trades, westerlies in the eddy-driven cells. The transient part
//! is the storms: a share of the eddy wind, carried by the share of the
//! heat transport that eddies do rather than the Hadley cell (the same
//! w = exp(−x²/σ²) the moisture block uses, Siler, Roe and Armour 2018),
//! slowing as the cube root of the air's density over Earth's, and scaled
//! by how well the air acts as a fluid.

use crate::settings::ClimateSettings;
use crate::{Climate, Conditions};
use sse_core::math as m;

/// Gauss-Hermite nodes and weights for ∫ e^{−t²} f(t) dt, 10 points
/// (Abramowitz and Stegun 1964, table 25.10).
pub(crate) const GH: [(f64, f64); 10] = [
    (-3.436_159_118_837_738, 7.640_432_855_232_62e-6),
    (-2.532_731_674_232_79, 1.343_645_746_781_233e-3),
    (-1.756_683_649_299_882, 3.387_439_445_548_106e-2),
    (-1.036_610_829_789_514, 2.401_386_110_823_147e-1),
    (-0.342_901_327_223_704_6, 6.108_626_337_353_258e-1),
    (0.342_901_327_223_704_6, 6.108_626_337_353_258e-1),
    (1.036_610_829_789_514, 2.401_386_110_823_147e-1),
    (1.756_683_649_299_882, 3.387_439_445_548_106e-2),
    (2.532_731_674_232_79, 1.343_645_746_781_233e-3),
    (3.436_159_118_837_738, 7.640_432_855_232_62e-6),
];

/// Per band: the mean eastward wind at 10 m and the transient spread σ of
/// each component, m/s.
pub fn ten_metre(cs: &ClimateSettings, cl: &Climate) -> (Vec<f64>, Vec<f64>) {
    ten_metre_of(cs, &cl.conditions, &cl.circulation, &cl.lat_deg, &cl.t_k)
}

/// [`ten_metre`] from the parts of a climate it reads: the world, its
/// circulation, and each band's latitude and temperature (OC1 reads it from
/// the steady first guess, before the seasonal cycle that the climate is
/// built from). The ground's drag is the circulation's own
/// [`Circulation::surface_k`](crate::Circulation), worked out once with it.
pub fn ten_metre_of(
    cs: &ClimateSettings,
    c: &Conditions,
    circ: &crate::Circulation,
    lat_deg: &[f64],
    t_k: &[f64],
) -> (Vec<f64>, Vec<f64>) {
    let (mean, gust) = pattern(cs, c, circ, lat_deg, Some(t_k));
    let k = circ.surface_k;
    (
        mean.iter().map(|u| u * k).collect(),
        gust.iter().map(|g| g * k).collect(),
    )
}

/// The circulation's own 10 m wind per band before the ground's drag holds
/// it down: its pattern wind and the storms' spread, m/s (at the bands'
/// temperatures `t_k`, or the world's mean temperature).
// code block: sse.climate.ground_wind
pub fn pattern(
    cs: &ClimateSettings,
    c: &Conditions,
    circ: &crate::Circulation,
    lat_deg: &[f64],
    t_k: Option<&[f64]>,
) -> (Vec<f64>, Vec<f64>) {
    let st = &circ.strengths;
    let mo = &cs.moisture;
    let width = mo.hadley_width_x * m::sin(rad(circ.hadley_edge_deg.clamp(1.0, 90.0)))
        / m::sin(rad(mo.hadley_reference_deg));
    let mean: Vec<f64> = lat_deg.iter().map(|l| circ.ground_pattern(*l)).collect();
    let gust: Vec<f64> = lat_deg
        .iter()
        .enumerate()
        .map(|(j, l)| {
            let x = m::sin(rad(*l));
            let hadley = if width > 0.0 {
                m::exp(-(x * x) / (width * width))
            } else {
                0.0
            };
            let t = t_k.map_or(c.t_surface_k, |v| v[j]);
            let rho = crate::saltation::air_density_of(c, t);
            let dense = if rho > 0.0 {
                m::cbrt(cs.saltation.impact_reference_kg_m3 / rho).min(1.0)
            } else {
                0.0
            };
            cs.wind10.gust_share * st.eddy_wind_m_s * (1.0 - hadley) * dense * st.collisional
        })
        .collect();
    (mean, gust)
}

/// The circulation's [`Circulation::surface_k`]: [`drag_scale_of`] on its
/// own pattern wind, over the climate's bands at the world's mean
/// temperature and absorbed sunlight (the one balance every reader of the
/// prevailing wind shares; done once, with the circulation).
pub fn surface_scale(cs: &ClimateSettings, c: &Conditions, circ: &crate::Circulation) -> f64 {
    let lat = crate::ebm::lats(cs);
    let n = lat.len();
    let (mean, gust) = pattern(cs, c, circ, &lat, None);
    let t = vec![c.t_surface_k; n];
    let q = vec![c.absorbed_w_m2(); n];
    drag_scale_of(cs, c, &lat, &t, &q, &mean, &gust)
}

/// W10 part 1: the factor that brings the world's 10 m wind to what its
/// heat engine can keep up against the ground's drag.
///
/// The circulation gives the wind's pattern (the prevailing wind and the
/// storms); its strength near the ground is set by an energy balance. The
/// wind dissipates ρ C_D ⟨|V|³⟩ at the ground, C_D = (κ / ln(z / z0))²
/// (Garratt 1992), averaged over the bands by area and over each band's
/// wind distribution. The engine makes it from the heat the ground hands
/// the air, `dissipation_share` of it (the share of the convective heat
/// flux that ends as boundary-layer dissipation: Peixoto and Oort 1992, the
/// heat-engine estimate of friction speeds of Lorenz et al. 1995). That
/// heat is the sunlight reaching the ground (`ebm::surface_sun_fraction`)
/// and the heat rising from inside (a rogue world's only engine), less what the ground radiates straight away: the share h / (h + 4σT³),
/// with h = ρ c_p C_H V the bulk transfer at the wind itself, so the sum
/// is iterated to its fixed point. Thick air gets little sunlight to its
/// ground and is heavy to move, so its wind is slow (Venus, Titan about
/// 1 m/s). The wind is held to the smaller of the two: where the engine
/// could drive more than the circulation's own wind (thin air: Mars), the
/// circulation's wind stands (factor 1); the factor never exceeds 1.
pub fn drag_scale(cs: &ClimateSettings, cl: &Climate, mean: &[f64], gust: &[f64]) -> f64 {
    drag_scale_of(
        cs,
        &cl.conditions,
        &cl.lat_deg,
        &cl.t_k,
        &cl.annual.absorbed_w_m2,
        mean,
        gust,
    )
}

/// [`drag_scale`] from the parts of a climate it reads.
// code block: sse.climate.ground_wind
pub fn drag_scale_of(
    cs: &ClimateSettings,
    c: &Conditions,
    lat_deg: &[f64],
    t_k: &[f64],
    absorbed: &[f64],
    mean: &[f64],
    gust: &[f64],
) -> f64 {
    let n = lat_deg.len();
    if !c.solid_surface || c.pressure_bar <= 0.0 || mean.len() != n || gust.len() != n {
        return 1.0;
    }
    let w = &cs.wind10;
    let ln_z = m::ln(cs.saltation.wind_height_m / w.roughness_m.max(1e-6));
    if ln_z <= 0.0 {
        return 1.0;
    }
    let kap = cs.saltation.karman;
    let z = cs.saltation.wind_height_m;
    let land_cd = (kap / ln_z) * (kap / ln_z);
    // EW0: each band's own ground. Land has the pack's roughness; a sea is
    // roughened by its own waves, z0 = alpha u*^2 / g (Charnock 1955), so
    // the same wind loses far less to a sea than to land.
    let land: Vec<f64> = if crate::ebm::liquid(cs, c).is_some() && n == cs.bands as usize {
        crate::ebm::band_land(cs, c)
    } else {
        vec![1.0; n]
    };
    let g = c.gravity_m_s2.max(1e-6);
    let sea_cd = |speed: f64| -> f64 {
        let Some(oc) = cs.ocean.as_ref() else {
            return land_cd;
        };
        let mut cd = land_cd;
        for _ in 0..oc.roughness_iterations.max(1) {
            let z0 = (oc.charnock * cd * speed * speed / g).max(1e-7);
            let l = m::ln(z / z0).max(1.0);
            cd = (kap / l) * (kap / l);
        }
        cd
    };
    let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    let sun = crate::ebm::surface_sun_fraction(cs, c);
    // Area weights, density, the wind's <|V|^3> and mean speed, the
    // ground's sunlight and radiative slope, per band.
    let bands: Vec<(f64, f64, f64, f64, f64, f64)> = (0..n)
        .map(|j| {
            let t = t_k[j].max(1.0);
            let area = m::cos(rad(lat_deg[j]));
            let rho = crate::saltation::air_density_of(c, t);
            let cube = expect(mean[j], gust[j], |v| v * v * v);
            let speed = mean_speed(mean[j], gust[j]);
            let ground = sun * absorbed.get(j).copied().unwrap_or(0.0).max(0.0)
                + c.internal_flux_w_m2.max(0.0);
            let r = 4.0 * crate::exchange::SIGMA_SB * t * t * t;
            (area, rho, cube, speed, ground, r)
        })
        .collect();
    let cd_at = |j: usize, k: f64| {
        let f = land[j].clamp(0.0, 1.0);
        f * land_cd + (1.0 - f) * sea_cd(k * bands[j].3)
    };
    let mut k = 1.0;
    for _ in 0..w.drag_iterations {
        let (mut drag, mut heat) = (0.0, 0.0);
        for (j, (a, rho, cube, speed, ground, r)) in bands.iter().enumerate() {
            let cd = cd_at(j, k);
            drag += a * rho * cd * cube;
            let h = rho * cp * cd * k * speed;
            heat += a * ground * h / (h + r).max(1e-12);
        }
        if drag <= 0.0 {
            return 1.0;
        }
        k = m::cbrt((w.dissipation_share * heat / drag).max(0.0)).min(1.0);
    }
    k
}

fn rad(d: f64) -> f64 {
    d * m::PI / 180.0
}

/// The mean over the wind's distribution of `f(speed)`, with mean eastward
/// wind `u` and spread `sigma` per component.
pub fn expect(u: f64, sigma: f64, f: impl Fn(f64) -> f64) -> f64 {
    if sigma <= 0.0 {
        return f(u.abs());
    }
    // |V| is even in u: summed for |u| so a reversed wind gives exactly the
    // same answer (the quadrature's order would otherwise differ).
    let u = u.abs();
    let s = m::sqrt(2.0) * sigma;
    let mut sum = 0.0;
    for (a, wa) in GH {
        for (b, wb) in GH {
            let e = u + s * a;
            let n = s * b;
            sum += wa * wb * f(m::sqrt(e * e + n * n));
        }
    }
    sum / m::PI
}

/// Mean wind speed at 10 m, m/s.
pub fn mean_speed(u: f64, sigma: f64) -> f64 {
    expect(u, sigma, |w| w)
}

/// W10 part 2: thermal inertia of the top of the ground over a day,
/// J m⁻² K⁻¹ s⁻½. A day's heat reaches a few centimetres, into loose
/// grains whose conductivity is set by the gas in their pores: Presley and
/// Christensen's (1997) fit for particulate materials,
/// k = C P^0.6 d^(−0.11 log₁₀(P / K)) (P in torr, d in µm), held to the
/// pressures they measured, with the ground's grain (`saltation::grain_for`)
/// and a volumetric heat capacity; I = √(k ρc). Mars's 6 mbar over 250 µm
/// sand gives about 250, as its thermal maps show. On a dry world the
/// year's wave reads the same ground (`ebm::seasonal_inertia`, IC3).
pub fn diurnal_inertia(cs: &ClimateSettings, c: &crate::conditions::Conditions, t_k: f64) -> f64 {
    let r = &cs.wind10.regolith;
    let grain = crate::saltation::grain_for(&cs.saltation, t_k);
    let d_um = grain.diameter_m.max(1e-9) * 1.0e6;
    let p_torr = (c.pressure_bar * 1.0e5 / TORR_PA).clamp(r.min_torr, r.max_torr);
    // RB2b: Christensen's fit is block `sse.surface.regolith_thermal_inertia`
    // (pressure in torr, grain in micrometres); no inertia where it refuses.
    sse_physics::run(
        "sse.surface.regolith_thermal_inertia",
        &[p_torr, d_um, r.c_fit, r.k_torr, r.heat_j_m3_k],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

const TORR_PA: f64 = sse_core::sheet::ATM / 760.0;

/// What the sunlit ground does to the air over a day, per band (W10 parts
/// 2 and 3, read by the thermals and the dust devils).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Daytime {
    /// Amplitude of the ground's daily swing about the air, K.
    pub swing_k: f64,
    /// Peak sensible heat flux into the air, W/m².
    pub flux_w_m2: f64,
    /// Depth of the afternoon's mixed layer, m.
    pub depth_m: f64,
    /// Deardorff's convective velocity, m/s.
    pub w_star_m_s: f64,
}

/// W10 part 3: per band, what the daytime convective boundary layer adds
/// over dry ground to the spread of each 10 m wind component, m/s, as a
/// day's mean (the thermals' spread times √`convective_day_share`).
///
/// See [`daytime_for`] for the day's heating; the thermals spread each
/// horizontal component by (κ / 2)^⅓ w*, the free-convection limit of
/// Panofsky et al. (1977).
pub fn convective(cs: &ClimateSettings, cl: &Climate) -> Vec<f64> {
    convective_for(cs, cl, &cl.t_k, &cl.annual.absorbed_w_m2)
}

/// [`convective`] for one season's band temperatures and absorbed sunlight
/// (the thermals follow the Sun through the year).
pub fn convective_for(
    cs: &ClimateSettings,
    cl: &Climate,
    t_k: &[f64],
    absorbed_w_m2: &[f64],
) -> Vec<f64> {
    // RB2b: block `sse.surface.thermal_gust_spread`.
    let Ok(law) = sse_physics::law("sse.surface.thermal_gust_spread") else {
        return vec![0.0; cl.lat_deg.len()];
    };
    let share = cs.wind10.convective_day_share;
    let karman = cs.saltation.karman;
    daytime_for(cs, cl, t_k, absorbed_w_m2)
        .iter()
        .map(|d| law.run1(&[share, karman, d.w_star_m_s]).unwrap_or(0.0))
        .collect()
}

/// The sunlit ground over a day, per band. The sunlight reaching the ground
/// swings by π/2 of its daily mean (the first harmonic of a clipped cosine
/// day), shared by a linear surface balance among conduction into the
/// ground (I √ω, 45° out of phase, with the day's inertia
/// [`diurnal_inertia`]), radiation (4σT³) and the bulk sensible flux
/// ρ c_p C_H U, C_H = (κ / ln(z / z0))² (Garratt 1992), U the 10 m wind's
/// mean speed stirred by the thermals themselves in a calm (Beljaars 1995)
/// (the same balance as Han and Lora 2025 for Titan). The
/// sensible flux's daily integral, H P / π, deepens a mixed layer into the
/// troposphere's stability dθ/dz = N² T / g by encroachment,
/// z_i = √(2 E / (ρ c_p dθ/dz)) (Tennekes 1973), no deeper than the thermal
/// depth, and w* = (g / T · H / (ρ c_p) · z_i)^⅓ (Deardorff 1970).
pub fn daytime_for(
    cs: &ClimateSettings,
    cl: &Climate,
    t_k: &[f64],
    absorbed_w_m2: &[f64],
) -> Vec<Daytime> {
    let c = &cl.conditions;
    let n_b = cl.lat_deg.len();
    if !c.solid_surface || c.pressure_bar <= 0.0 || cl.gust_m_s.len() != n_b {
        return vec![Daytime::default(); n_b];
    }
    let w = &cs.wind10;
    let kappa = cs.saltation.karman;
    let g = c.gravity_m_s2.max(1e-9);
    let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    let n2 = cl.circulation.strengths.brunt_s * cl.circulation.strengths.brunt_s;
    let day_s = if c.star_locked {
        f64::INFINITY
    } else {
        c.solar_day_hours() * 3600.0
    };
    let omega = if day_s.is_finite() && day_s > 0.0 {
        2.0 * m::PI / day_s
    } else {
        0.0
    };
    let sun = crate::ebm::surface_sun_fraction(cs, c);
    let depth = c.scale_height_m() * cs.thermal_depth_scale_heights;
    let (Ok(terms), Ok(step)) = (
        sse_physics::law("sse.surface.daytime_balance_terms"),
        sse_physics::law("sse.surface.daytime_mixed_layer"),
    ) else {
        return vec![Daytime::default(); n_b];
    };
    (0..n_b)
        .map(|j| {
            let t = t_k.get(j).copied().unwrap_or(cl.t_k[j]).max(1.0);
            let rho = crate::saltation::air_density(cl, t);
            if rho <= 0.0 || n2 <= 0.0 {
                return Daytime::default();
            }
            let absorbed = sun * absorbed_w_m2.get(j).copied().unwrap_or(0.0).max(0.0);
            let u = mean_speed(cl.wind10_m_s[j], cl.gust_m_s[j]);
            // RB2b: the balance's terms are block `sse.surface.daytime_balance_terms`,
            // one step of it `sse.surface.daytime_mixed_layer`; the repeat to the
            // fixed point (free convection stirring its own calm, Beljaars 1995)
            // is the solver's stepping here.
            let mut b = [0.0; 6];
            let ins = [
                diurnal_inertia(cs, c, t),
                omega,
                t,
                absorbed,
                kappa,
                cs.saltation.wind_height_m,
                w.roughness_m.max(1e-6),
                rho,
                cp,
                n2,
                g,
            ];
            if terms.run_into(&ins, &mut b).is_err() {
                return Daytime::default();
            }
            let [i_w, r, swing, c_h, rcp, stab] = b;
            let locked = !day_s.is_finite();
            let day = if locked { 0.0 } else { day_s };
            let (mut z, mut flux, mut zi, mut w_star) = (0.0, 0.0, 0.0, 0.0);
            let mut o = [0.0; 4];
            for _ in 0..w.drag_iterations.max(1) {
                let x = [
                    u,
                    w.free_convection_beta,
                    w_star,
                    rcp,
                    c_h,
                    i_w,
                    r,
                    swing,
                    day,
                    locked as u8 as f64,
                    stab,
                    depth,
                    g,
                    t,
                ];
                if step.run_into(&x, &mut o).is_err() || o[0] <= 0.0 {
                    return Daytime::default();
                }
                (z, flux, zi, w_star) = (o[0], o[1], o[2], o[3]);
            }
            Daytime {
                swing_k: swing / z,
                flux_w_m2: flux,
                depth_m: zi,
                w_star_m_s: w_star,
            }
        })
        .collect()
}
