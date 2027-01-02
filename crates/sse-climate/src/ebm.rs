//! The energy-balance core: a one-dimensional diffusive energy-balance model
//! in latitude (North 1975), solved season by season:
//!
//! C dT/dt = Q(φ)(1 − α(T)) − (A + B T) + D (1/cos φ) ∂/∂φ (cos φ ∂T/∂φ)
//!
//! - Q(φ) is the daily-mean sunlight at the season's declination; each
//!   season is solved to its steady state (dT/dt = 0) by a fixed number of
//!   relaxed tridiagonal solves, so every device gives the same answer.
//! - Outgoing longwave is linear in temperature (Budyko 1969). B is the
//!   world's blackbody slope 4 OLR / T scaled by a dimensionless factor taken
//!   from Budyko's Earth fit; A is set so the global mean temperature is the
//!   world's own, and the base albedo so the sunlight-weighted albedo is the
//!   world's Bond albedo. The model moves heat and ice; it does not change
//!   how warm or bright a world is.
//! - Rain comes from the model's own temperatures: evaporation is a bulk
//!   formula on the saturation humidity (capped by the energy available),
//!   moisture diffuses down its own gradient, rain is what converges. Cloud
//!   grows with the latent heat released and with the temperature gradient
//!   (baroclinic zones). On worlds without a surface liquid, cloud forms
//!   where a gas in the air saturates at the band's temperature.
//! - Wind near the ground is the thermal wind u = −(g h / f T) ∂T/∂y, a
//!   share of it felt at the surface. f carries the spin's sign, so a
//!   retrograde world's winds blow the other way.
//!
//! This was `sse-weather`'s second block (W6); W7a moved it here so the
//! ground, the cover and both weather blocks read one climate.

use crate::conditions::{Conditions, EARTH_COLUMN_KG_M2, R_GAS};
use crate::settings::{ClimateSettings, Substance};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

const EARTH_OMEGA: f64 = sse_core::sheet::OMEGA_EARTH;

/// One season's (or the year's) zonal state, band by band, south to north.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Season {
    pub lat_deg: Vec<f64>,
    pub t_k: Vec<f64>,
    pub albedo: Vec<f64>,
    /// Absorbed sunlight, W/m².
    pub absorbed_w_m2: Vec<f64>,
    /// Evaporation and precipitation, kg m⁻² s⁻¹.
    pub evap: Vec<f64>,
    pub precip: Vec<f64>,
    /// Cloud from condensation (chemical decks are added by weather).
    pub cover: Vec<f64>,
    /// dT/dφ, K per degree.
    pub gradient_k_deg: Vec<f64>,
    /// Eastward near-surface wind, m/s (negative blows from the east).
    pub wind_m_s: Vec<f64>,
    /// What forms the cloud, or empty.
    pub condensate: String,
    pub d_w_m2_k: f64,
    pub b_w_m2_k: f64,
    /// W7c: the land column's and the sea column's temperatures, K, on a
    /// world with both (empty otherwise). A band with no land reports its
    /// sea for both, and one with no sea its land.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub t_land_k: Vec<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub t_sea_k: Vec<f64>,
    /// OC1: northward heat the sea's currents carry across each band
    /// interface, W (empty without currents).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ocean_w: Vec<f64>,
    /// OC1: each interface's boundary current less its basin's interior,
    /// surface temperature, K (positive: a warm boundary current).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub current_k: Vec<f64>,
    /// EW1: the band's coupling between its land and sea columns, W m⁻² K⁻¹
    /// per square metre of band (W7c; empty without both).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub land_coupling_w_m2_k: Vec<f64>,
    /// EW1: the land column's seasonal storage, ω C_land, W m⁻² K⁻¹ (0
    /// without both columns).
    #[serde(default)]
    pub land_swing_w_m2_k: f64,
    /// SA1: how much colder than its well-mixed column the ground and the air on it are, K: over land (all the ground
    /// of a world with no sea) and over the sea where it is frozen (`still_air`; empty where not worked out).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub chill_land_k: Vec<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub chill_sea_k: Vec<f64>,
}

pub(crate) fn rad(x: f64) -> f64 {
    x * m::PI / 180.0
}

/// The world's year, s (at least one second).
pub(crate) fn year_s(c: &Conditions) -> f64 {
    (c.year_days * sse_core::sheet::DAY).max(1.0)
}

/// Daily-mean sunlight at a latitude for a declination, W/m².
pub fn insolation(s0: f64, lat_deg: f64, decl_deg: f64) -> f64 {
    let (p, d) = (rad(lat_deg), rad(decl_deg));
    let x = -m::tan(p) * m::tan(d);
    let h0 = if x >= 1.0 {
        0.0
    } else if x <= -1.0 {
        m::PI
    } else {
        m::acos(x)
    };
    s0 / m::PI * (h0 * m::sin(p) * m::sin(d) + m::cos(p) * m::cos(d) * m::sin(h0))
}

/// Solve the tridiagonal system `-lo[j] x[j-1] + di[j] x[j] - up[j] x[j+1] = r[j]`.
pub(crate) fn thomas(lo: &[f64], di: &[f64], up: &[f64], r: &[f64]) -> Vec<f64> {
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

/// Area-weighted mean.
pub fn weighted_mean(w: &[f64], f: &[f64]) -> f64 {
    let (mut s, mut a) = (0.0, 0.0);
    for (x, y) in w.iter().zip(f) {
        s += x * y;
        a += x;
    }
    s / a
}

/// Band centres, south to north, degrees.
pub fn lats(cs: &ClimateSettings) -> Vec<f64> {
    let n = cs.bands;
    (0..n)
        .map(|i| -90.0 + 180.0 * (i as f64 + 0.5) / n as f64)
        .collect()
}

/// The surface liquid's substance, when the world has one.
pub fn liquid<'a>(cs: &'a ClimateSettings, c: &Conditions) -> Option<&'a Substance> {
    if !c.solid_surface {
        return None;
    }
    let l = c.liquid.as_ref()?;
    cs.substances.iter().find(|s| &s.name == l)
}

/// Where the surface liquid starts to freeze, with what is dissolved in it
/// (the substance door: the liquid's own melting line lowered by its
/// solutes, through the block `sse.ocean.solution_freezing_point`).
pub fn sea_freezing(
    cs: &ClimateSettings,
    c: &Conditions,
) -> Option<sse_reference::substance::Freezing> {
    let sub = liquid(cs, c)?;
    // Nothing stated as dissolved: the pack's default make-up for this
    // liquid (fudge SEA1), so a sea named only by its liquid is read alike
    // wherever its conditions were built.
    let dissolved = if c.sea_dissolved.is_empty() {
        cs.defaults
            .sea_dissolved
            .get(&sub.gas)
            .unwrap_or(&c.sea_dissolved)
    } else {
        &c.sea_dissolved
    };
    Some(freezing_of(cs, sub, dissolved))
}

/// Where `sub` carrying `dissolved` starts to freeze.
pub fn freezing_of(
    cs: &ClimateSettings,
    sub: &Substance,
    dissolved: &std::collections::BTreeMap<String, f64>,
) -> sse_reference::substance::Freezing {
    let law = |x: f64, phi: f64, t0: f64, l: f64| -> Result<f64, String> {
        sse_physics::run("sse.ocean.solution_freezing_point", &[x, phi, t0, l]).map(|v| v[0])
    };
    sse_reference::substance::freezing(&sub.gas, sub.solvent(), &cs.solutions, dissolved, &law)
}

/// Sea ice cover for a band temperature: smooth about the edge, which sits
/// the pack's `edge_below_freezing_k` under the sea's own freezing point;
/// none without a surface liquid.
pub(crate) fn sea_ice_share(cs: &ClimateSettings, freeze_k: Option<f64>, t: f64) -> f64 {
    match freeze_k {
        Some(f) => ice_share_about(f - cs.ice.edge_below_freezing_k, cs.ice.width_k, t),
        None => 0.0,
    }
}

/// EW1: the share of a sea at temperature `t` under its ice, for an edge
/// (half cover) at `edge_k` smoothed over `width_k`: the one rule the
/// climate's albedo and the drawn sea both read.
/// The law is block `sse.climate.sea_ice_share` (RB2).
pub fn ice_share_about(edge_k: f64, width_k: f64, t: f64) -> f64 {
    sse_physics::run("sse.climate.sea_ice_share", &[t, edge_k, width_k])
        .map(|v| v[0])
        .unwrap_or(0.0)
}

/// Fraction of absorbed sunlight that reaches the ground.
pub fn surface_sun_fraction(cs: &ClimateSettings, c: &Conditions) -> f64 {
    let col = c.column_kg_m2() / EARTH_COLUMN_KG_M2;
    if col <= 0.0 {
        return 1.0;
    }
    // RB2b: block `sse.climate.surface_sun_share`; all of it where it refuses.
    sse_physics::run(
        "sse.climate.surface_sun_share",
        &[col, cs.supply.earth_fraction, cs.supply.column_power],
    )
    .map(|v| v[0])
    .unwrap_or(1.0)
}

/// Diffusivity and longwave slope for a world, W m⁻² K⁻¹.
pub fn coefficients(cs: &ClimateSettings, c: &Conditions) -> (f64, f64) {
    let olr = c.absorbed_w_m2() + c.internal_flux_w_m2;
    let col = (c.column_kg_m2() / EARTH_COLUMN_KG_M2).max(0.0);
    let spin = EARTH_OMEGA / c.spin_rate().max(1e-12);
    // RB2b: block `sse.climate.ebm_coefficients`.
    let d = &cs.diffusion;
    sse_physics::run(
        "sse.climate.ebm_coefficients",
        &[
            olr.max(1e-6),
            c.t_surface_k.max(1.0),
            col,
            spin,
            cs.olr.b_hat,
            d.d_earth_w_m2_k,
            d.column_power,
            d.spin_power,
            d.max_over_b,
        ],
    )
    .map(|v| (v[0], v[1]))
    .unwrap_or((0.0, 0.0))
}

/// Steady temperature for a season's declination (no heat capacity), with
/// the moisture, cloud and wind it implies.
pub fn season(cs: &ClimateSettings, c: &Conditions, decl_deg: f64) -> Season {
    let q: Vec<f64> = lats(cs)
        .iter()
        .map(|l| insolation(c.flux_w_m2, *l, decl_deg))
        .collect();
    let (t, alb) = steady(cs, c, &q);
    diagnose(cs, c, &q, &t, &alb)
}

pub(crate) struct Grid {
    pub(crate) w: Vec<f64>,
    pub(crate) lo: Vec<f64>,
    pub(crate) up: Vec<f64>,
    pub(crate) b: f64,
}

/// What a band radiates to space, linearised about a temperature so each
/// step stays one tridiagonal solve (IC1).
///
/// - **Linear** (Budyko 1969): A + B T, where a surface liquid evaporates
///   into the air. Its vapour's greenhouse grows with temperature and
///   cancels the curvature of σT⁴, which is why Earth's outgoing longwave is
///   close to a straight line (Koll and Cronin 2018).
/// - **Grey**: ε σ T⁴ with the world's own effective emissivity ε (its
///   outgoing flux over σT⁴ at the mean), on every world with no evaporating
///   liquid. With no vapour feedback the Planck curve's curvature stands: a
///   dry summer pole radiates as σT⁴, not on Earth's straight line.
///
/// Either way the level (A, or ε) is refitted each year so the global mean
/// temperature is the world's own.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Emission {
    pub(crate) grey: bool,
    pub(crate) b: f64,
    pub(crate) a: f64,
    pub(crate) eps: f64,
}

impl Emission {
    pub(crate) fn new(cs: &ClimateSettings, c: &Conditions, g: &Grid) -> Self {
        let grey = c.solid_surface && liquid(cs, c).is_none();
        let t = c.t_surface_k.max(1.0);
        let olr = (c.absorbed_w_m2() + c.internal_flux_w_m2).max(1e-6);
        Emission {
            grey,
            b: g.b,
            a: olr - g.b * t,
            eps: olr / (SIGMA_SB * t * t * t * t),
        }
    }
    /// Slope and intercept of the outgoing flux about `t`, W m⁻² K⁻¹ and W m⁻².
    pub(crate) fn line(&self, t: f64) -> (f64, f64) {
        if self.grey {
            let t3 = self.eps * SIGMA_SB * t * t * t;
            (4.0 * t3, -3.0 * t3 * t)
        } else {
            (self.b, self.a)
        }
    }
    /// The outgoing flux at `t`, W/m².
    pub(crate) fn at(&self, t: f64) -> f64 {
        let (b, a) = self.line(t);
        a + b * t
    }
    /// Refit the level so that, with `t`'s pattern shifted to the mean
    /// `t_bar`, the world radiates `out` (its mean absorbed plus internal
    /// flux, W/m²).
    pub(crate) fn refit(&mut self, w: &[f64], t: &[f64], t_bar: f64, out: f64) {
        if self.grey {
            let shift = t_bar - weighted_mean(w, t);
            let t4: Vec<f64> = t
                .iter()
                .map(|x| {
                    let y = (x + shift).max(1.0);
                    y * y * y * y
                })
                .collect();
            self.eps = out / (SIGMA_SB * weighted_mean(w, &t4)).max(1e-30);
        } else {
            self.a = out - self.b * t_bar;
        }
    }
}

use crate::exchange::SIGMA_SB;

// code block: sse.climate.energy_balance
pub(crate) fn grid(cs: &ClimateSettings, c: &Conditions) -> Grid {
    let lat = lats(cs);
    let n = lat.len();
    let dphi = m::PI / n as f64;
    let w: Vec<f64> = lat.iter().map(|l| m::cos(rad(*l))).collect();
    let ce: Vec<f64> = (0..n.saturating_sub(1))
        .map(|j| m::cos(rad(-90.0 + 180.0 * (j as f64 + 1.0) / n as f64)))
        .collect();
    let (d, b) = coefficients(cs, c);
    // The coupling to each neighbour, per band.
    let lo: Vec<f64> = (0..n)
        .map(|j| {
            if j > 0 {
                d * ce[j - 1] / (w[j] * dphi * dphi)
            } else {
                0.0
            }
        })
        .collect();
    let up: Vec<f64> = (0..n)
        .map(|j| {
            if j + 1 < n {
                d * ce[j] / (w[j] * dphi * dphi)
            } else {
                0.0
            }
        })
        .collect();
    Grid { w, lo, up, b }
}

/// Ice fraction and albedo for band temperatures, with the base albedo set
/// so the sunlight-weighted albedo is the world's Bond albedo.
pub(crate) fn albedo(
    cs: &ClimateSettings,
    c: &Conditions,
    g: &Grid,
    q: &[f64],
    t: &[f64],
) -> Vec<f64> {
    let freeze = sea_freezing(cs, c).map(|f| f.t_k);
    let ice: Vec<f64> = t.iter().map(|x| sea_ice_share(cs, freeze, *x)).collect();
    let q_mean = weighted_mean(&g.w, q).max(1e-12);
    let qi: Vec<f64> = q.iter().zip(&ice).map(|(a, i)| a * i).collect();
    let a0 = c.albedo - cs.ice.albedo_step * weighted_mean(&g.w, &qi) / q_mean;
    ice.iter()
        .map(|i| (a0 + cs.ice.albedo_step * i).clamp(0.0, 0.95))
        .collect()
}

/// The steady state under sunlight `q`: relaxed tridiagonal solves.
pub(crate) fn steady(cs: &ClimateSettings, c: &Conditions, q: &[f64]) -> (Vec<f64>, Vec<f64>) {
    let g = grid(cs, c);
    let n = q.len();
    let t_bar = c.t_surface_k;
    let mut em = Emission::new(cs, c, &g);
    let mut t = vec![t_bar; n];
    let mut alb = vec![c.albedo; n];
    for _ in 0..cs.iterations {
        alb = albedo(cs, c, &g, q, &t);
        let absorbed: Vec<f64> = q.iter().zip(&alb).map(|(a, al)| a * (1.0 - al)).collect();
        // The level so the global mean temperature is the world's own.
        em.refit(
            &g.w,
            &t,
            t_bar,
            weighted_mean(&g.w, &absorbed) + c.internal_flux_w_m2,
        );
        let mut di = vec![0.0; n];
        let mut r = vec![0.0; n];
        for j in 0..n {
            let (b, a) = em.line(t[j]);
            di[j] = b + g.lo[j] + g.up[j];
            r[j] = absorbed[j] + c.internal_flux_w_m2 - a;
        }
        let tn = thomas(&g.lo, &di, &g.up, &r);
        for j in 0..n {
            t[j] += cs.relax * (tn[j] - t[j]);
        }
    }
    (t, alb)
}

/// Heat capacity of a square metre of the world for seasonal change,
/// J m⁻² K⁻¹: the sea's mixed layer, the ground's seasonal skin
/// (thermal inertia × sqrt(year / π)) and the air column above.
pub fn heat_capacity(cs: &ClimateSettings, c: &Conditions) -> f64 {
    let year_s = year_s(c);
    let cp_air = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    let air = cp_air * c.column_kg_m2().max(0.0);
    if !c.solid_surface {
        return air;
    }
    let sea = if liquid(cs, c).is_some() {
        c.ocean_fraction.clamp(0.0, 1.0)
    } else {
        0.0
    };
    capacities(cs, c, air, year_s, sea)[2]
}

/// RB2b: the land, sea and mean column capacities, blocks
/// `sse.climate.seasonal_skin_capacity` and `sse.climate.seasonal_heat_capacity`;
/// the air alone where they refuse.
fn capacities(cs: &ClimateSettings, c: &Conditions, air: f64, year_s: f64, sea: f64) -> [f64; 3] {
    let h = &cs.heat_capacity;
    let skin = sse_physics::run(
        "sse.climate.seasonal_skin_capacity",
        &[seasonal_inertia(cs, c), year_s],
    )
    .map(|v| v[0])
    .unwrap_or(0.0);
    sse_physics::run(
        "sse.climate.seasonal_heat_capacity",
        &[skin, air, h.water_j_m3_k, h.mixed_layer_m, sea],
    )
    .map(|v| [v[0], v[1], v[2]])
    .unwrap_or([air; 3])
}

/// W7c: the land fraction of each band, south to north. A world with no
/// surface liquid is all land; `land_by_lat` is resampled onto the bands by
/// overlap in latitude; otherwise every band holds the world's own share.
pub fn band_land(cs: &ClimateSettings, c: &Conditions) -> Vec<f64> {
    let n = cs.bands.max(1) as usize;
    if liquid(cs, c).is_none() {
        return vec![1.0; n];
    }
    resample(&c.land_by_lat, n, 1.0).unwrap_or_else(|| vec![c.land_fraction(); n])
}

/// Equal strips of latitude, south to north, averaged onto `n` bands by
/// their overlap in latitude, each value held to 0 ..= `top`. None when
/// there are no strips.
pub(crate) fn resample(strips: &[f64], n: usize, top: f64) -> Option<Vec<f64>> {
    let k = strips.len();
    if k == 0 {
        return None;
    }
    Some(
        (0..n)
            .map(|j| {
                let (a, b) = (j as f64 / n as f64, (j as f64 + 1.0) / n as f64);
                let (mut s, mut w) = (0.0, 0.0);
                for (i, v) in strips.iter().enumerate() {
                    let (p, q) = (i as f64 / k as f64, (i as f64 + 1.0) / k as f64);
                    let o = (b.min(q) - a.max(p)).max(0.0);
                    s += o * v.clamp(0.0, top);
                    w += o;
                }
                if w > 0.0 {
                    s / w
                } else {
                    0.0
                }
            })
            .collect(),
    )
}

/// W7c: whether the world needs a land and a sea column: a surface liquid
/// and either a share of land between none and all, or land given strip by
/// strip.
pub fn two_columns(cs: &ClimateSettings, c: &Conditions) -> bool {
    if !c.solid_surface || liquid(cs, c).is_none() {
        return false;
    }
    let f = c.land_fraction();
    !c.land_by_lat.is_empty() || (f > 0.0 && f < 1.0)
}

/// Heat capacity of a square metre of land and of sea, J m⁻² K⁻¹, each
/// with the air column above it.
/// IC3: the thermal inertia of the ground the year's heat wave reaches,
/// J m⁻² K⁻¹ s⁻½. Where a surface liquid wets it, wet soil and rock
/// (`heat_capacity.ground_inertia_si`); on a dry rocky world it is the same loose
/// grains the day's heat reaches, their conductivity set by the gas in their
/// pores (`wind::diurnal_inertia`, Presley and Christensen 1997): about 250
/// on Mars, as its thermal maps show (Mellon et al. 2000's widespread unit
/// peaks at 180 to 250), far below wet rock's.
pub fn seasonal_inertia(cs: &ClimateSettings, c: &Conditions) -> f64 {
    // Icy ground keeps the dense value too: below its loose frost the
    // year's wave reaches compact ice (Pluto's seasonal inertia is hundreds
    // to a thousand or more against its day's few tens).
    let icy = crate::saltation::grain_for(&cs.saltation, c.t_surface_k)
        .below_k
        .is_some();
    if !c.solid_surface || liquid(cs, c).is_some() || icy {
        return cs.heat_capacity.ground_inertia_si;
    }
    crate::wind::diurnal_inertia(cs, c, c.t_surface_k)
}

/// SA1: heat a square metre of ground alone takes up through the year for each kelvin, J m⁻² K⁻¹.
pub(crate) fn ground_store(cs: &ClimateSettings, c: &Conditions) -> f64 {
    first(sse_physics::run(
        "sse.climate.seasonal_skin_capacity",
        &[seasonal_inertia(cs, c), year_s(c)],
    ))
}

/// SA1: what the bands shed to space at the end of the year's settling, refitted to the seasons as they stand.
pub(crate) fn settled_emission(cs: &ClimateSettings, c: &Conditions, s: &[Season]) -> Emission {
    let g = grid(cs, c);
    let mut em = Emission::new(cs, c, &g);
    let year = mean(s);
    let out = weighted_mean(&g.w, &year.absorbed_w_m2) + c.internal_flux_w_m2;
    em.refit(&g.w, &year.t_k, weighted_mean(&g.w, &year.t_k), out);
    em
}

pub fn column_capacities(cs: &ClimateSettings, c: &Conditions) -> (f64, f64) {
    let year_s = year_s(c);
    let cp_air = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    let air = cp_air * c.column_kg_m2().max(0.0);
    let [land, sea, _] = capacities(cs, c, air, year_s, 0.0);
    (land, sea)
}

/// A block's first output, nothing where it has no answer.
fn first(got: Result<Vec<f64>, String>) -> f64 {
    got.map_or(0.0, |v| v[0])
}

/// How readily storms stir a world's air sideways, m²/s: the balance's own heat transport over the heat a column of
/// air holds (block `sse.climate.air_stirring`).
pub fn air_stirring(cs: &ClimateSettings, c: &Conditions) -> f64 {
    let (d, _) = coefficients(cs, c);
    let air = crate::air_heat::air_cp(cs, c, c.t_surface_k) * c.column_kg_m2().max(0.0);
    first(sse_physics::run(
        "sse.climate.air_stirring",
        &[d, c.radius_m, air],
    ))
}

/// How far air is carried past a coast before the ground remakes it, m, east and west, in a wind of `east_m_s`, where
/// that takes `remade_s` (block `sse.surface.air_mass_reach`; `still_air::air_remade_s`).
pub fn air_reach(stir_m2_s: f64, east_m_s: f64, remade_s: f64) -> (f64, f64) {
    sse_physics::run(
        "sse.surface.air_mass_reach",
        &[east_m_s, stir_m2_s, remade_s],
    )
    .map_or((0.0, 0.0), |v| (v[0], v[1]))
}

/// SE1: heat each band's land takes from its sea, W m⁻² K⁻¹ per square metre of land. Land and sea alternate round a
/// band, `coasts_by_lat` coasts in all. The band's prevailing wind and its storms carry the sea's air over the land
/// until the ground remakes it (blocks `sse.climate.sea_air_inland`, `sse.climate.land_sea_coupling`).
pub fn land_sea_coupling(cs: &ClimateSettings, c: &Conditions) -> Vec<f64> {
    let lat = lats(cs);
    let n = lat.len();
    let f = band_land(cs, c);
    let coasts = resample(&c.coasts_by_lat, n, f64::INFINITY)
        .unwrap_or_else(|| vec![cs.land_sea.coasts_per_band; n]);
    let stir = air_stirring(cs, c);
    let circ = crate::circulation::circulation(cs, c);
    let remade_s = crate::still_air::air_remade_s(cs, c, &circ);
    let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    let rho = crate::saltation::air_density_of(c, c.t_surface_k);
    let (_, b) = coefficients(cs, c);
    (0..n)
        .map(|j| {
            if f[j] <= 0.0 || f[j] >= 1.0 {
                return 0.0;
            }
            // A pair of coasts bounds one stretch of land and one of sea.
            let round = 2.0 * m::PI * c.radius_m * m::cos(rad(lat[j])).max(1e-6);
            let pair = 2.0 * round / coasts[j].max(1e-6);
            let (east, west) = air_reach(stir, circ.pattern_wind(lat[j]), remade_s);
            let share = first(sse_physics::run(
                "sse.climate.sea_air_inland",
                &[east, west, f[j] * pair, (1.0 - f[j]) * pair],
            ));
            let exchange = cs.land_sea.land_exchange_m_s;
            first(sse_physics::run(
                "sse.climate.land_sea_coupling",
                &[rho, cp, exchange, b, share],
            ))
        })
        .collect()
}

/// SE1: how a sea's yearly heat store falls as ice covers it.
struct Frozen {
    law: Option<sse_physics::Law>,
    open: f64,
    solid: f64,
    freeze_k: Option<f64>,
}

impl Frozen {
    fn new(cs: &ClimateSettings, c: &Conditions) -> Frozen {
        let (solid, open) = column_capacities(cs, c);
        Frozen {
            law: sse_physics::law("sse.climate.frozen_sea_capacity").ok(),
            open,
            solid,
            freeze_k: sea_freezing(cs, c).map(|f| f.t_k),
        }
    }

    /// The heat a sea whose surface is at `t` stores, J m⁻² K⁻¹ (block `sse.climate.frozen_sea_capacity`).
    fn capacity(&self, cs: &ClimateSettings, t: f64) -> f64 {
        let ice = sea_ice_share(cs, self.freeze_k, t);
        self.law
            .as_ref()
            .and_then(|l| l.run1(&[self.open, self.solid, ice]).ok())
            .unwrap_or(self.open)
    }
}

/// The seasonal cycle with land and sea in each band (W7c part 1): as
/// [`cycle`], with two columns per band that share the band's meridional
/// transport (diffusion acts on the band's mean) and exchange heat across
/// the band's coasts. One implicit block-tridiagonal solve per step.
fn cycle_two(cs: &ClimateSettings, c: &Conditions) -> Vec<Season> {
    let hc = &cs.heat_capacity;
    let ns = cs.seasons.max(1) as usize;
    let sub = hc.steps_per_season.max(1) as usize;
    let steps = ns * sub;
    let lat = lats(cs);
    let n = lat.len();
    let g = grid(cs, c);
    let f = band_land(cs, c);
    let qs: Vec<Vec<f64>> = (0..steps)
        .map(|k| crate::shade::band_sunlight(cs, c, &lat, (k as f64 + 0.5) / steps as f64))
        .collect();
    let q_year: Vec<f64> = (0..n)
        .map(|j| qs.iter().map(|q| q[j]).sum::<f64>() / steps as f64)
        .collect();
    let (t0, _) = steady(cs, c, &q_year);
    let hold = land_sea_coupling(cs, c);
    let frozen = Frozen::new(cs, c);
    let (mut tl, mut ts) = (t0.clone(), t0.clone());
    // OC1: the sea's own currents, stepped explicitly from the last step's
    // sea (their time scale is months against a step of days).
    let mut gyres = crate::ocean::layout(cs, c);
    let freeze_k = sea_freezing(cs, c).map(|f| f.t_k);
    let ne = n.saturating_sub(1);
    let t_bar = c.t_surface_k;
    let (cap_l, cap_s) = column_capacities(cs, c);
    let dt = year_s(c) / steps as f64;
    let kl = cap_l / dt;
    let b = g.b;
    // The block rows but for the sea's own store, which its ice changes: [land; sea] × [T_land, T_sea].
    let mut di = vec![[[0.0; 2]; 2]; n];
    let mut lo = vec![[[0.0; 2]; 2]; n];
    let mut up = vec![[[0.0; 2]; 2]; n];
    for j in 0..n {
        let s = g.lo[j] + g.up[j];
        let fj = f[j];
        let mut rows = [true, true];
        if fj <= 0.0 {
            di[j][0] = [1.0, -1.0];
            rows[0] = false;
            di[j][1] = [0.0, b + s];
        } else if fj >= 1.0 {
            di[j][1] = [-1.0, 1.0];
            rows[1] = false;
            di[j][0] = [kl + b + s, 0.0];
        } else {
            let (nl, nsea) = (hold[j], hold[j] * fj / (1.0 - fj));
            di[j][0] = [kl + b + s * fj + nl, s * (1.0 - fj) - nl];
            di[j][1] = [s * fj - nsea, b + s * (1.0 - fj) + nsea];
        }
        for (r, on) in rows.iter().enumerate() {
            if !on {
                continue;
            }
            if j > 0 {
                lo[j][r] = [g.lo[j] * f[j - 1], g.lo[j] * (1.0 - f[j - 1])];
            }
            if j + 1 < n {
                up[j][r] = [g.up[j] * f[j + 1], g.up[j] * (1.0 - f[j + 1])];
            }
        }
    }
    let band = |a: &[f64], bb: &[f64]| -> Vec<f64> {
        (0..n).map(|j| f[j] * a[j] + (1.0 - f[j]) * bb[j]).collect()
    };
    let (al0, as0) = albedo_two(cs, c, &g, &q_year, &tl, &ts, &f);
    let abs0: Vec<f64> = (0..n)
        .map(|j| q_year[j] * (1.0 - (f[j] * al0[j] + (1.0 - f[j]) * as0[j])))
        .collect();
    let mut a_olr = weighted_mean(&g.w, &abs0) + c.internal_flux_w_m2 - b * t_bar;
    type Acc = (
        Vec<f64>,
        Vec<f64>,
        Vec<f64>,
        Vec<f64>,
        Vec<f64>,
        Vec<f64>,
        Vec<f64>,
    );
    let mut out: Vec<Acc> = vec![];
    let years = hc.spin_up_years.max(1);
    for y in 0..years {
        let mut year_abs = 0.0;
        // EW1: the coldest the sea surface gets over the year, by band.
        let mut year_skin = vec![f64::INFINITY; n];
        let mut year_mean = vec![0.0; n];
        let last = y + 1 == years;
        let z = vec![0.0; n];
        let ze = if gyres.is_some() {
            vec![0.0; ne]
        } else {
            vec![]
        };
        let mut acc: Vec<Acc> = vec![
            (
                z.clone(),
                z.clone(),
                z.clone(),
                z.clone(),
                z,
                ze.clone(),
                ze
            );
            ns
        ];
        for (st, q) in qs.iter().enumerate() {
            // The currents carry the water, which under ice is still liquid,
            // at its freezing point at the coldest (not the ice's surface).
            let tw: Vec<f64> = match freeze_k {
                Some(fk) => ts.iter().map(|x| x.max(fk)).collect(),
                None => ts.clone(),
            };
            for j in 0..n {
                year_skin[j] = year_skin[j].min(ts[j]);
                year_mean[j] += ts[j] / steps as f64;
            }
            let heat = gyres.as_ref().map(|g| g.heat_over(&tw, cap_s, dt));
            let src = match (&gyres, &heat) {
                (Some(g), Some(h)) => g.sources(h),
                _ => vec![0.0; n],
            };
            let (al, asea) = albedo_two(cs, c, &g, q, &tl, &ts, &f);
            let abl: Vec<f64> = q.iter().zip(&al).map(|(a, x)| a * (1.0 - x)).collect();
            let abs: Vec<f64> = q.iter().zip(&asea).map(|(a, x)| a * (1.0 - x)).collect();
            let ab = band(&abl, &abs);
            year_abs += weighted_mean(&g.w, &ab);
            let ks: Vec<f64> = ts.iter().map(|t| frozen.capacity(cs, *t) / dt).collect();
            let r: Vec<[f64; 2]> = (0..n)
                .map(|j| {
                    let rl = kl * tl[j] + abl[j] + c.internal_flux_w_m2 - a_olr;
                    let rs = ks[j] * ts[j] + abs[j] + c.internal_flux_w_m2 - a_olr + src[j];
                    if f[j] <= 0.0 {
                        [0.0, rs]
                    } else if f[j] >= 1.0 {
                        [rl, 0.0]
                    } else {
                        [rl, rs]
                    }
                })
                .collect();
            let mut di = di.clone();
            for j in 0..n {
                di[j][1][1] += if f[j] < 1.0 { ks[j] } else { 0.0 };
            }
            let x = block_thomas(&lo, &di, &up, &r);
            for j in 0..n {
                tl[j] = x[j][0];
                ts[j] = x[j][1];
            }
            if last {
                let tb = band(&tl, &ts);
                let alb = band(&al, &asea);
                let e = &mut acc[st / sub];
                let k = 1.0 / sub as f64;
                for j in 0..n {
                    e.0[j] += tb[j] * k;
                    e.1[j] += alb[j] * k;
                    e.2[j] += q[j] * k;
                    e.3[j] += tl[j] * k;
                    e.4[j] += ts[j] * k;
                }
                if let (Some(g), Some(h)) = (&gyres, &heat) {
                    let cont = g.contrast_k(&tw);
                    for i in 0..ne {
                        e.5[i] += h[i] * k;
                        e.6[i] += cont[i] * k;
                    }
                }
            }
        }
        a_olr = year_abs / steps as f64 + c.internal_flux_w_m2 - b * t_bar;
        // EW1: the overturning sinks where this year's sea was open water
        // (its surface above freezing), the water it brings keeping it so.
        if let Some(g) = gyres.as_mut() {
            g.place_sinks(&year_skin, &year_mean);
        }
        if last {
            out = acc;
        }
    }
    out.into_iter()
        .map(|(t, alb, q, l, sea, heat, cont)| {
            let mut s = diagnose_two(cs, c, &q, &t, &alb, Some(&sea));
            s.t_land_k = l;
            s.t_sea_k = sea;
            s.ocean_w = heat;
            s.current_k = cont;
            s.land_coupling_w_m2_k = hold.iter().zip(&f).map(|(k, f)| k * f).collect();
            s.land_swing_w_m2_k = 2.0 * m::PI / year_s(c) * cap_l;
            s
        })
        .collect()
}

/// Ice and albedo of the land and the sea columns, with one base albedo
/// set so the band-weighted, sunlight-weighted albedo is the Bond albedo.
#[allow(clippy::too_many_arguments)]
fn albedo_two(
    cs: &ClimateSettings,
    c: &Conditions,
    g: &Grid,
    q: &[f64],
    tl: &[f64],
    ts: &[f64],
    f: &[f64],
) -> (Vec<f64>, Vec<f64>) {
    let freeze = sea_freezing(cs, c).map(|f| f.t_k);
    let ice = |x: f64| sea_ice_share(cs, freeze, x);
    let il: Vec<f64> = tl.iter().map(|x| ice(*x)).collect();
    let is: Vec<f64> = ts.iter().map(|x| ice(*x)).collect();
    let q_mean = weighted_mean(&g.w, q).max(1e-12);
    let qi: Vec<f64> = (0..q.len())
        .map(|j| q[j] * (f[j] * il[j] + (1.0 - f[j]) * is[j]))
        .collect();
    let a0 = c.albedo - cs.ice.albedo_step * weighted_mean(&g.w, &qi) / q_mean;
    let a = |i: &f64| (a0 + cs.ice.albedo_step * i).clamp(0.0, 0.95);
    (il.iter().map(a).collect(), is.iter().map(a).collect())
}

type M2 = [[f64; 2]; 2];

fn mul(a: &M2, b: &M2) -> M2 {
    [
        [
            a[0][0] * b[0][0] + a[0][1] * b[1][0],
            a[0][0] * b[0][1] + a[0][1] * b[1][1],
        ],
        [
            a[1][0] * b[0][0] + a[1][1] * b[1][0],
            a[1][0] * b[0][1] + a[1][1] * b[1][1],
        ],
    ]
}

fn mulv(a: &M2, v: &[f64; 2]) -> [f64; 2] {
    [
        a[0][0] * v[0] + a[0][1] * v[1],
        a[1][0] * v[0] + a[1][1] * v[1],
    ]
}

fn inv(a: &M2) -> M2 {
    let det = a[0][0] * a[1][1] - a[0][1] * a[1][0];
    [
        [a[1][1] / det, -a[0][1] / det],
        [-a[1][0] / det, a[0][0] / det],
    ]
}

/// Solve the block-tridiagonal system
/// `-lo[j] x[j-1] + di[j] x[j] - up[j] x[j+1] = r[j]` with 2 × 2 blocks.
fn block_thomas(lo: &[M2], di: &[M2], up: &[M2], r: &[[f64; 2]]) -> Vec<[f64; 2]> {
    let n = di.len();
    let mut gam = vec![[[0.0; 2]; 2]; n];
    let mut del = vec![[0.0; 2]; n];
    let neg = |a: &M2| [[-a[0][0], -a[0][1]], [-a[1][0], -a[1][1]]];
    for j in 0..n {
        let (m_j, rhs) = if j == 0 {
            (di[0], r[0])
        } else {
            // M = B − A γ with A = −lo; d − A δ.
            let ag = mul(&neg(&lo[j]), &gam[j - 1]);
            let mm = [
                [di[j][0][0] - ag[0][0], di[j][0][1] - ag[0][1]],
                [di[j][1][0] - ag[1][0], di[j][1][1] - ag[1][1]],
            ];
            let ad = mulv(&neg(&lo[j]), &del[j - 1]);
            (mm, [r[j][0] - ad[0], r[j][1] - ad[1]])
        };
        let mi = inv(&m_j);
        gam[j] = mul(&mi, &neg(&up[j]));
        del[j] = mulv(&mi, &rhs);
    }
    let mut x = vec![[0.0; 2]; n];
    x[n - 1] = del[n - 1];
    for j in (0..n - 1).rev() {
        let gx = mulv(&gam[j], &x[j + 1]);
        x[j] = [del[j][0] - gx[0], del[j][1] - gx[1]];
    }
    x
}

/// Whether a cold world's sea is open anywhere, asked of the world frozen over: with ice from pole to pole and no
/// vapour from a sea, does its yearly balance under its yearly sunlight hold some band above the sea's freezing point,
/// so the ice melts there? A mean below freezing is not a frozen sea: a world at 268 K can hold a 278 K equator. Asked
/// this way a world frozen all over stays so. Asked with its sea open, the sea's own vapour and dark water warm the
/// equator by about 9 K more, and a frozen world at 250 K would be handed a warm band it has no way to make.
/// `c` names the liquid being asked about.
pub fn frozen_sea_melts(cs: &ClimateSettings, c: &Conditions) -> bool {
    let Some(freeze) = sea_freezing(cs, c) else {
        return false;
    };
    let frozen = Conditions {
        liquid: None,
        ..c.clone()
    };
    let (t, _) = steady(cs, &frozen, &year_sunlight(cs, &frozen));
    t.iter().any(|t| *t > freeze.t_k)
}

/// Each band's mean sunlight over the year at the seasonal cycle's own steps, W/m².
fn year_sunlight(cs: &ClimateSettings, c: &Conditions) -> Vec<f64> {
    let steps = (cs.seasons.max(1) * cs.heat_capacity.steps_per_season.max(1)) as usize;
    let lat = lats(cs);
    let mut q = vec![0.0; lat.len()];
    for k in 0..steps {
        let now = crate::shade::band_sunlight(cs, c, &lat, (k as f64 + 0.5) / steps as f64);
        q.iter_mut().zip(now).for_each(|(a, b)| *a += b);
    }
    q.iter_mut().for_each(|x| *x /= steps as f64);
    q
}

/// The seasonal cycle with heat capacity (North and Coakley 1979): start
/// from the steady state under the year's mean sunlight, step the year
/// implicitly for a fixed number of years, and return each season's mean
/// state in the last year, phase (k + ½) / n.
pub fn cycle(cs: &ClimateSettings, c: &Conditions) -> Vec<Season> {
    if two_columns(cs, c) {
        return cycle_two(cs, c);
    }
    let hc = &cs.heat_capacity;
    let ns = cs.seasons.max(1) as usize;
    let sub = hc.steps_per_season.max(1) as usize;
    let steps = ns * sub;
    let lat = lats(cs);
    let n = lat.len();
    let g = grid(cs, c);
    let qs: Vec<Vec<f64>> = (0..steps)
        .map(|k| crate::shade::band_sunlight(cs, c, &lat, (k as f64 + 0.5) / steps as f64))
        .collect();
    let q_year: Vec<f64> = (0..n)
        .map(|j| qs.iter().map(|q| q[j]).sum::<f64>() / steps as f64)
        .collect();
    let (mut t, _) = steady(cs, c, &q_year);
    let t_bar = c.t_surface_k;
    let cap = heat_capacity(cs, c);
    let dt = year_s(c) / steps as f64;
    // SE1: a world that is sea from pole to pole stores less where that sea is under ice.
    let all_sea = c.solid_surface && liquid(cs, c).is_some() && c.ocean_fraction >= 1.0;
    let frozen = all_sea.then(|| Frozen::new(cs, c));
    // The level from the steady start, then from each year's own mean
    // absorbed light and temperature pattern.
    let mut em = Emission::new(cs, c, &g);
    let alb0 = albedo(cs, c, &g, &q_year, &t);
    let abs0: Vec<f64> = q_year
        .iter()
        .zip(&alb0)
        .map(|(a, al)| a * (1.0 - al))
        .collect();
    em.refit(
        &g.w,
        &t,
        t_bar,
        weighted_mean(&g.w, &abs0) + c.internal_flux_w_m2,
    );
    let mut out: Vec<(Vec<f64>, Vec<f64>, Vec<f64>)> = vec![];
    let years = hc.spin_up_years.max(1);
    let mut di = vec![0.0; n];
    let mut r = vec![0.0; n];
    for y in 0..years {
        let mut year_abs = 0.0;
        let mut year_t = vec![0.0; n];
        let last = y + 1 == years;
        let mut acc = vec![(vec![0.0; n], vec![0.0; n], vec![0.0; n]); ns];
        for (s, q) in qs.iter().enumerate() {
            let alb = albedo(cs, c, &g, q, &t);
            let absorbed: Vec<f64> = q.iter().zip(&alb).map(|(a, al)| a * (1.0 - al)).collect();
            year_abs += weighted_mean(&g.w, &absorbed);
            for j in 0..n {
                let (b, a) = em.line(t[j]);
                let k = frozen.as_ref().map_or(cap, |f| f.capacity(cs, t[j])) / dt;
                di[j] = k + b + g.lo[j] + g.up[j];
                r[j] = k * t[j] + absorbed[j] + c.internal_flux_w_m2 - a;
            }
            t = thomas(&g.lo, &di, &g.up, &r);
            for j in 0..n {
                year_t[j] += t[j] / steps as f64;
            }
            if last {
                let e = &mut acc[s / sub];
                for j in 0..n {
                    e.0[j] += t[j] / sub as f64;
                    e.1[j] += alb[j] / sub as f64;
                    e.2[j] += q[j] / sub as f64;
                }
            }
        }
        em.refit(
            &g.w,
            &year_t,
            t_bar,
            year_abs / steps as f64 + c.internal_flux_w_m2,
        );
        if last {
            out = acc;
        }
    }
    out.iter()
        .map(|(t, alb, q)| diagnose(cs, c, q, t, alb))
        .collect()
}

/// Everything a band temperature implies: absorbed sunlight, gradients,
/// thermal wind, evaporation, rain and cloud.
pub fn diagnose(cs: &ClimateSettings, c: &Conditions, q: &[f64], t: &[f64], alb: &[f64]) -> Season {
    diagnose_two(cs, c, q, t, alb, None)
}

/// As [`diagnose`], with the sea column's temperature when the world runs
/// two columns (W7c): the sea evaporates at its own temperature, not the
/// band's.
// code block: sse.climate.energy_balance
pub fn diagnose_two(
    cs: &ClimateSettings,
    c: &Conditions,
    q: &[f64],
    t: &[f64],
    alb: &[f64],
    t_sea: Option<&[f64]>,
) -> Season {
    let lat = lats(cs);
    let n = lat.len();
    let dphi = m::PI / n as f64;
    let w: Vec<f64> = lat.iter().map(|l| m::cos(rad(*l))).collect();
    let ce: Vec<f64> = (0..n.saturating_sub(1))
        .map(|j| m::cos(rad(-90.0 + 180.0 * (j as f64 + 1.0) / n as f64)))
        .collect();
    let (d, b) = coefficients(cs, c);
    let (t, alb) = (t.to_vec(), alb.to_vec());
    let absorbed: Vec<f64> = q.iter().zip(&alb).map(|(a, al)| a * (1.0 - al)).collect();
    let grad: Vec<f64> = (0..n)
        .map(|j| {
            let (a, bb) = (j.saturating_sub(1), (j + 1).min(n - 1));
            (t[bb] - t[a]) / (lat[bb] - lat[a])
        })
        .collect();
    // Thermal wind: u = −(g h / f T) ∂T/∂y, a share of it at the ground. The
    // Coriolis parameter f carries the spin's sign.
    let h = c.scale_height_m() * cs.thermal_depth_scale_heights;
    let omega = c.omega();
    let wind: Vec<f64> = (0..n)
        .map(|j| {
            if c.pressure_bar < cs.cloud.min_pressure_bar {
                return 0.0;
            }
            let s = m::sin(rad(lat[j]));
            let f = 2.0 * omega * s.signum() * s.abs().max(m::sin(rad(10.0)));
            let dtdy = grad[j] * 180.0 / m::PI / c.radius_m;
            let u = -c.gravity_m_s2 * h / (f * t[j]) * dtdy * cs.surface_wind_share;
            u.clamp(-60.0, 60.0)
        })
        .collect();
    let (evap, precip, cover, condensate) =
        moisture(cs, c, &lat, &w, &ce, dphi, d, &t, t_sea, &absorbed, &grad);
    Season {
        lat_deg: lat,
        t_k: t,
        albedo: alb,
        absorbed_w_m2: absorbed,
        evap,
        precip,
        cover,
        gradient_k_deg: grad,
        wind_m_s: wind,
        condensate,
        d_w_m2_k: d,
        b_w_m2_k: b,
        t_land_k: vec![],
        chill_land_k: vec![],
        chill_sea_k: vec![],
        t_sea_k: vec![],
        ocean_w: vec![],
        current_k: vec![],
        land_coupling_w_m2_k: vec![],
        land_swing_w_m2_k: 0.0,
    }
}

/// Saturation vapour pressure, Pa. Below the triple point, over the solid,
/// from the master data sheet's vapour curve (Fray and Schmitt 2009's fits,
/// `sse.volatile.species`); above it, over the liquid, Clausius-Clapeyron
/// from the triple point with the heat of vaporisation.
pub fn p_sat(sub: &Substance, t_k: f64) -> f64 {
    if sub.liquid_only {
        if let Some(c) = crate::settings::saturated_curve(&sub.phases) {
            return crate::settings::curve_pa(&c, t_k);
        }
    }
    if t_k < sub.triple_k {
        if let Some(p) = sse_reference::sublimation_pa(&sub.phases, t_k) {
            return p;
        }
    }
    let l_r = sub.latent_j_kg * sub.molar_kg / R_GAS;
    sub.triple_pa * m::exp(l_r * (1.0 / sub.triple_k - 1.0 / t_k))
}

/// IF3: the gas most of this air is made of, of those the pack follows, and
/// where it freezes at its own pressure, K.
pub fn main_gas_freezes<'a>(
    s: &'a ClimateSettings,
    c: &Conditions,
) -> Option<(&'a Substance, f64)> {
    let share = |x: &Substance| c.gases.get(&x.gas).copied().unwrap_or(0.0);
    let most = |a: Option<&'a Substance>, x: &'a Substance| match a {
        Some(b) if share(b) >= share(x) => a,
        _ => Some(x),
    };
    let gas = s
        .substances
        .iter()
        .filter(|x| share(x) > 0.0)
        .fold(None, most)?;
    let p_pa = share(gas) * c.pressure_bar * 1.0e5;
    (p_pa > 0.0).then(|| (gas, frost_k(gas, p_pa)))
}

/// IF3: whether an air is what rises off its own ice (`sse.icy.air_from_ice`):
/// its main gas freezes within a few degrees of the ground's own warmth.
pub fn air_is_its_ices_breath(s: &ClimateSettings, c: &Conditions) -> bool {
    c.solid_surface
        && main_gas_freezes(s, c).is_some_and(|(_, frost)| {
            sse_physics::run("sse.icy.air_from_ice", &[c.t_surface_k, frost])
                .is_ok_and(|v| v[0] > 0.0)
        })
}

/// The temperature at which `sub`'s vapour saturates at `p_pa`, K: the
/// inverse of [`p_sat`] (bisection in ln T on the solid's curve, a fixed 60
/// steps so every device agrees; closed form over the liquid).
pub fn frost_k(sub: &Substance, p_pa: f64) -> f64 {
    let l_r = sub.latent_j_kg * sub.molar_kg / R_GAS;
    let liquid = || 1.0 / (1.0 / sub.triple_k - m::ln(p_pa / sub.triple_pa) / l_r);
    if sub.liquid_only {
        // ln p is monotone in T along the curve: bisect ln T over 0.01 K
        // to the critical point (twice the lowest point without one).
        let target = m::ln(p_pa.max(1e-300));
        let top = sub.critical_k.unwrap_or(2.0 * sub.triple_k);
        let (mut lo, mut hi) = (m::ln(0.01), m::ln(top));
        for _ in 0..60 {
            let mid = 0.5 * (lo + hi);
            if m::ln(p_sat(sub, m::exp(mid)).max(1e-300)) < target {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        return m::exp(0.5 * (lo + hi));
    }
    if p_pa >= sub.triple_pa || sse_reference::sublimation_pa(&sub.phases, sub.triple_k).is_none() {
        return liquid();
    }
    let target = m::ln(p_pa.max(1e-300));
    let (mut lo, mut hi) = (m::ln(1.0), m::ln(sub.triple_k));
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if m::ln(p_sat(sub, m::exp(mid)).max(1e-300)) < target {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    m::exp(0.5 * (lo + hi))
}

/// The share of the balance's D that spreads heat and water together (block
/// `sse.climate.moist_spread`). D moves all the air's heat, its water's with
/// it, down the gradient of temperature alone; put on temperature and water
/// at once, the same heat needs a smaller number, or the water counts twice.
pub fn once_over(cs: &ClimateSettings, sub: &Substance, c: &Conditions, t_k: f64) -> f64 {
    let p0 = c.pressure_bar * 1.0e5;
    let q = cs.moisture.humidity * (sub.molar_kg / c.mean_molar_kg * p_sat(sub, t_k) / p0).min(1.0);
    let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    sse_physics::run(
        "sse.climate.moist_spread",
        &[q, sub.latent_j_kg, cp, sub.molar_kg, t_k],
    )
    .map(|v| v[0])
    .unwrap_or(1.0)
}

/// Where the overturning winds rise in one season, and what they carry
/// (Siler, Roe and Armour 2018). Their share of the moist static energy flux
/// is w = exp(−x² / σ²), x = sin φ from the rising air; its latent part is
/// −F_HC · (L q / c_p) / g, with gross moist stability g = h_T − h and h_T a
/// fixed ratio above the peak's h (Neelin and Held 1987).
pub struct Overturning {
    /// Per band: the air's warmth and water together, and its water alone, as
    /// a warming of the air, K.
    pub heat_k: Vec<f64>,
    pub water_k: Vec<f64>,
    /// Latitude the air rises at, degrees.
    pub rises_deg: f64,
    sigma: f64,
    h_top: f64,
    least_k: f64,
}

impl Overturning {
    /// Share of the heat the overturning winds carry at a latitude.
    // code block: sse.climate.energy_balance
    pub fn share(&self, lat_deg: f64) -> f64 {
        let x = m::sin(rad(lat_deg)) - m::sin(rad(self.rises_deg));
        if self.sigma > 0.0 {
            m::exp(-(x * x) / (self.sigma * self.sigma))
        } else {
            0.0
        }
    }

    /// The gross moist stability where the air's heat is `h`, K.
    pub fn stability_k(&self, h: f64) -> f64 {
        (self.h_top - h).max(self.least_k)
    }
}

/// [`Overturning`] for a season whose bands `lat` are at `t`.
// code block: sse.climate.energy_balance
pub fn overturning(
    cs: &ClimateSettings,
    sub: &Substance,
    c: &Conditions,
    lat: &[f64],
    t: &[f64],
) -> Overturning {
    let n = lat.len();
    let mo = &cs.moisture;
    // Air crosses bands far faster than it dries, so it is as humid over a
    // band of land as over its neighbours' seas: only a world with little
    // sea anywhere has drier air, by the same rule its evaporation follows.
    let wet = m::sqrt((c.ocean_fraction / cs.supply.wet_saturation).min(1.0));
    let p0 = c.pressure_bar * 1.0e5;
    let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
    let water_k: Vec<f64> = t
        .iter()
        .map(|t| {
            let q = (sub.molar_kg / c.mean_molar_kg * p_sat(sub, *t) / p0).min(1.0);
            sub.latent_j_kg * mo.humidity * q / cp * wet
        })
        .collect();
    let hadley = crate::circulation::circulation(cs, c).hadley_edge_deg;
    let sigma = mo.hadley_width_x * m::sin(rad(hadley.clamp(1.0, 90.0)))
        / m::sin(rad(mo.hadley_reference_deg));
    let h: Vec<f64> = (0..n).map(|j| t[j] + water_k[j]).collect();
    // The rising branch sits where the moist static energy peaks this
    // season (the energy-flux equator), not on the geographic equator, so
    // on a steeply tilted world the rain belt chases the overhead sun.
    // The peak is placed between bands by a parabola through the top three.
    let jm = (0..n).fold(0, |b, j| if h[j] > h[b] { j } else { b });
    let (rises_deg, h_peak) = if jm > 0 && jm + 1 < n {
        let (a, b, cc) = (h[jm - 1], h[jm], h[jm + 1]);
        let den = a - 2.0 * b + cc;
        let off = if den < 0.0 { 0.5 * (a - cc) / den } else { 0.0 };
        let off = off.clamp(-0.5, 0.5);
        (lat[jm] + off * (lat[1] - lat[0]), b - 0.25 * (a - cc) * off)
    } else {
        (lat[jm], h[jm])
    };
    Overturning {
        heat_k: h,
        water_k,
        rises_deg,
        sigma,
        h_top: mo.h_top_ratio * h_peak,
        least_k: mo.min_stability_k,
    }
}

#[allow(clippy::too_many_arguments, clippy::type_complexity)]
// code block: sse.climate.energy_balance
fn moisture(
    cs: &ClimateSettings,
    c: &Conditions,
    lat: &[f64],
    w: &[f64],
    ce: &[f64],
    dphi: f64,
    d: f64,
    t: &[f64],
    t_sea: Option<&[f64]>,
    absorbed: &[f64],
    grad: &[f64],
) -> (Vec<f64>, Vec<f64>, Vec<f64>, String) {
    let n = lat.len();
    let zero = vec![0.0; n];
    if c.pressure_bar < cs.cloud.min_pressure_bar {
        return (zero.clone(), zero.clone(), zero, String::new());
    }
    let p0 = c.pressure_bar * 1.0e5;
    if let Some(sub) = liquid(cs, c) {
        let land = band_land(cs, c);
        let wet_at = |j: usize| {
            let sea = if c.land_by_lat.is_empty() {
                c.ocean_fraction
            } else {
                1.0 - land[j]
            };
            m::sqrt((sea / cs.supply.wet_saturation).min(1.0))
        };
        let ssf = surface_sun_fraction(cs, c);
        // Moisture transport (Siler, Roe and Armour 2018): eddies carry it
        // down its gradient; the Hadley cell's lower branch carries it toward
        // the rising air ([`Overturning`]).
        let mo = &cs.moisture;
        let belt = overturning(cs, sub, c, lat, t);
        let (h, hq) = (&belt.heat_k, &belt.water_k);
        // Northward fluxes at the band edges, in the temperature units the
        // energy balance diffuses (times D), zero at the poles.
        let flux_q: Vec<f64> = (0..n.saturating_sub(1))
            .map(|j| {
                let wh = belt.share(-90.0 + 180.0 * (j as f64 + 1.0) / n as f64);
                let hq_e = 0.5 * (hq[j] + hq[j + 1]);
                let once = once_over(cs, sub, c, 0.5 * (t[j] + t[j + 1]));
                let eddy = -ce[j] * once * (hq[j + 1] - hq[j]) / dphi;
                let total = -ce[j] * once * (h[j + 1] - h[j]) / dphi;
                let g = belt.stability_k(0.5 * (h[j] + h[j + 1]));
                d * ((1.0 - wh) * mo.eddy_ratio * eddy - wh * total * hq_e / g)
            })
            .collect();
        let conv: Vec<f64> = (0..n)
            .map(|j| {
                let up = if j + 1 < n { flux_q[j] } else { 0.0 };
                let dn = if j > 0 { flux_q[j - 1] } else { 0.0 };
                -(up - dn) / (w[j] * dphi)
            })
            .collect();
        // EV1: the sea evaporates at the sea column's temperature (W7c) by its own band's wind (`crate::sea_air`), held
        // to the energy that reaches it. Rain clouds stir gusts of their own over it, so evaporation and rain are
        // worked through together a few times, from no rain.
        let seas = crate::sea_air::Seas {
            cs,
            c,
            liquid: sub,
            spread: d,
            lat,
            t: t_sea.unwrap_or(t),
            belt: &belt,
        };
        let (mut evap, mut precip) = (zero.clone(), zero.clone());
        if let Some(laws) = crate::sea_air::Laws::take() {
            let bands = seas.bands(&laws);
            for _ in 0..crate::sea_air::PASSES {
                evap = (0..n)
                    .map(|j| {
                        let wet = wet_at(j).max(1e-9);
                        let (bulk, _) = seas.gives(&laws, &bands[j], precip[j], evap[j] / wet);
                        let energy =
                            cs.supply.latent_share * ssf * absorbed[j].max(0.0) / sub.latent_j_kg;
                        wet_at(j) * bulk.min(energy)
                    })
                    .collect();
                precip = (0..n)
                    .map(|j| (evap[j] + conv[j] / sub.latent_j_kg).max(0.0))
                    .collect();
                // Clipping dry bands must not create or lose water.
                let (pe, pp) = (weighted_mean(w, &evap), weighted_mean(w, &precip));
                if pp > 0.0 {
                    for x in precip.iter_mut() {
                        *x *= pe / pp;
                    }
                }
            }
        }
        let cl = &cs.cloud;
        let cover: Vec<f64> = (0..n)
            .map(|j| {
                let latent = sub.latent_j_kg * precip[j];
                let a = cl.cover_max * (1.0 - m::exp(-latent / cl.latent_scale_w_m2));
                let g = cl.gradient_cover * (grad[j].abs() / cl.gradient_scale_k_deg).min(1.0);
                (a + if latent > 0.0 { g } else { 0.0 }).min(1.0)
            })
            .collect();
        let name = if cover.iter().any(|x| *x > 0.0) {
            sub.name.clone()
        } else {
            String::new()
        };
        return (evap, precip, cover, name);
    }
    // No surface liquid: cloud where a gas of the air saturates.
    let cl = &cs.cloud;
    let mut cover = zero.clone();
    let mut best = (0.0, String::new());
    for sub in &cs.substances {
        let x = c.gases.get(&sub.gas).copied().unwrap_or(0.0);
        if x <= 0.0 {
            continue;
        }
        let mut area = 0.0;
        for j in 0..n {
            let s = x * p0 / p_sat(sub, t[j]).max(1e-300);
            if s > 1.0 {
                let k = cl.saturation_cover * (m::ln(s) / cl.saturation_ln_scale).min(1.0);
                if k > cover[j] {
                    cover[j] = k;
                }
                area += k * w[j];
            }
        }
        if area > best.0 {
            best = (area, sub.name.clone());
        }
    }
    (zero.clone(), zero, cover, best.1)
}

/// Sun's latitude overhead on this fraction of the year (0 = northern spring).
pub fn declination_deg(c: &Conditions, year_phase: f64) -> f64 {
    let e = c.obliquity_deg * m::PI / 180.0;
    m::asin(m::sin(e) * m::sin(rad(orbit_at(c, year_phase).0))) * 180.0 / m::PI
}

/// Where the world is at a fraction of its year counted from the northern
/// spring equinox (so dates keep their seasons whatever the orbit): its
/// solar longitude (degrees from that equinox) and the sunlight factor
/// (a / r)². Kepler's equation M = E − e sin E by Newton's method (a fixed
/// 12 steps, so every device gets the same answer).
/// Mean anomaly at the northern spring equinox, where the true anomaly is
/// −ϖ, radians.
pub fn equinox_mean_anomaly(c: &Conditions) -> f64 {
    let e = c.eccentricity.clamp(0.0, 0.95);
    let nu0 = -rad(c.perihelion_lon_deg);
    let e0 = 2.0
        * m::atan2(
            m::sqrt(1.0 - e) * m::sin(nu0 / 2.0),
            m::sqrt(1.0 + e) * m::cos(nu0 / 2.0),
        );
    e0 - e * m::sin(e0)
}

/// PQ15: the phase of the year (0 = northern spring) at a mean anomaly of
/// the orbit that makes the year, radians: the inverse of [`orbit_at`]'s
/// reading of a phase.
pub fn year_phase_at(c: &Conditions, mean_anomaly: f64) -> f64 {
    let p = (mean_anomaly - equinox_mean_anomaly(c)) / (2.0 * m::PI);
    p - m::floor(p)
}

pub fn orbit_at(c: &Conditions, year_phase: f64) -> (f64, f64) {
    let e = c.eccentricity.clamp(0.0, 0.95);
    let mm = equinox_mean_anomaly(c) + 2.0 * m::PI * year_phase;
    let mut ea = if e > 0.8 { m::PI } else { mm };
    for _ in 0..12 {
        ea -= (ea - e * m::sin(ea) - mm) / (1.0 - e * m::cos(ea));
    }
    let nu = 2.0
        * m::atan2(
            m::sqrt(1.0 + e) * m::sin(ea / 2.0),
            m::sqrt(1.0 - e) * m::cos(ea / 2.0),
        );
    let r = 1.0 - e * m::cos(ea);
    (nu * 180.0 / m::PI + c.perihelion_lon_deg, 1.0 / (r * r))
}

/// The mean of several seasons, band by band.
pub fn mean(seasons: &[Season]) -> Season {
    let mut a = seasons[0].clone();
    let add = |x: &mut Vec<f64>, y: &[f64]| {
        for (p, q) in x.iter_mut().zip(y) {
            *p += q;
        }
    };
    for s in &seasons[1..] {
        add(&mut a.t_k, &s.t_k);
        add(&mut a.albedo, &s.albedo);
        add(&mut a.absorbed_w_m2, &s.absorbed_w_m2);
        add(&mut a.evap, &s.evap);
        add(&mut a.precip, &s.precip);
        add(&mut a.cover, &s.cover);
        add(&mut a.gradient_k_deg, &s.gradient_k_deg);
        add(&mut a.wind_m_s, &s.wind_m_s);
        add(&mut a.t_land_k, &s.t_land_k);
        add(&mut a.t_sea_k, &s.t_sea_k);
        add(&mut a.ocean_w, &s.ocean_w);
        add(&mut a.current_k, &s.current_k);
        add(&mut a.chill_land_k, &s.chill_land_k);
        add(&mut a.chill_sea_k, &s.chill_sea_k);
        if a.condensate.is_empty() {
            a.condensate = s.condensate.clone();
        }
    }
    let k = 1.0 / seasons.len() as f64;
    for v in [
        &mut a.t_k,
        &mut a.albedo,
        &mut a.absorbed_w_m2,
        &mut a.evap,
        &mut a.precip,
        &mut a.cover,
        &mut a.gradient_k_deg,
        &mut a.wind_m_s,
        &mut a.t_land_k,
        &mut a.t_sea_k,
        &mut a.ocean_w,
        &mut a.current_k,
        &mut a.chill_land_k,
        &mut a.chill_sea_k,
    ] {
        for x in v.iter_mut() {
            *x *= k;
        }
    }
    a
}
