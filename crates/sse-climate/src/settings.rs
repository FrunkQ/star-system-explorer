//! The climate pack's settings (`packs/base-climate`, `provides.other.climate`).
//! Every constant the energy balance and the shared circulation numbers use
//! lives here, with its source, so Orac and a GM can see and change it.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::sheet::R_GAS;
use std::collections::BTreeMap;

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Reference {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub doi: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

/// A substance that can condense, as the climate reads it: the weather
/// track's view (`sse.volatile.species`, W8 and matter pack MP3) of a row of
/// the master data sheet that has a triple point and a vapour curve. The
/// climate keeps no substance table of its own, so ground frost, cloud and
/// ice lines read one curve per substance.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Substance {
    /// The sheet's substance id, also the gas key in
    /// [`crate::Conditions::gases`] (`h2o`, `co2`, `ch4`, ...).
    pub gas: String,
    /// The sheet's plain name (`water`, `carbon dioxide`, ...).
    pub name: String,
    pub triple_k: f64,
    pub triple_pa: f64,
    /// Latent heat of the phase change that forms the cloud, J/kg: the
    /// sheet's heat of vaporisation where it has one, else its sublimation
    /// heat, else the vapour curve's slope at the triple point.
    pub latent_j_kg: f64,
    /// Molar mass worked out from the sheet's formula, kg/mol.
    pub molar_kg: f64,
    /// Density of the condensed phase, kg/m³ (liquid where the sheet has one,
    /// else solid).
    pub condensed_kg_m3: f64,
    /// Cloud colour, linear sRGB.
    pub colour: [f64; 3],
    pub source: String,
    /// The sheet row's `phases` group: the solid's vapour curves (read by
    /// [`crate::ebm::p_sat`] below the triple point).
    #[serde(default)]
    pub phases: serde_json::Map<String, serde_json::Value>,
    /// Critical temperature, K, when the sheet holds one: no liquid above it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub critical_k: Option<f64>,
    /// A liquid with no triple point at its own vapour pressure (helium):
    /// `triple_k`/`triple_pa` hold its lowest liquid point (the lambda
    /// point) and the vapour curve is the sheet's saturated-liquid table.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub liquid_only: bool,
    /// The substance door's melting point at one atmosphere, K (water's
    /// IAPWS melting line, else the simple table's line through the triple
    /// point); 0 when it has no solid there (helium).
    #[serde(default)]
    pub melt_k: f64,
    /// Heat of fusion, J/mol, when the sheet has one (the freezing law needs it).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fusion_j_mol: Option<f64>,
}

impl Substance {
    /// The solvent's numbers for the freezing law.
    pub fn solvent(&self) -> sse_reference::substance::Solvent {
        sse_reference::substance::Solvent {
            melt_k: self.melt_k,
            fusion_j_mol: self.fusion_j_mol,
            molar_kg: self.molar_kg,
        }
    }

    /// Where the pure liquid boils at `p_pa`, K (the substance door).
    pub fn boiling_k(&self, p_pa: f64) -> Option<f64> {
        sse_reference::substance::boiling_on(&self.gas, &self.phases, self.molar_kg, p_pa)
            .map(|l| l.0)
    }
}

/// The heat of vaporisation, J/kg, a saturated-liquid curve's two ends give (Clausius-Clapeyron).
fn curve_latent(curve: &[(f64, f64)], molar_kg: f64) -> f64 {
    let ((t0, p0), (t1, p1)) = (curve[0], curve[curve.len() - 1]);
    R_GAS * m::ln(p1 / p0) / (1.0 / t0 - 1.0 / t1) / molar_kg
}

/// The sheet's saturated-liquid curve, (T K, p Pa) rows in rising T.
pub fn saturated_curve(
    phases: &serde_json::Map<String, serde_json::Value>,
) -> Option<Vec<(f64, f64)>> {
    let t = phases.get("saturated_liquid")?;
    let cols: Vec<&str> = t
        .get("columns")?
        .as_array()?
        .iter()
        .filter_map(|x| x.as_str())
        .collect();
    let it = cols.iter().position(|c| *c == "t_k")?;
    let ip = cols.iter().position(|c| *c == "p_pa")?;
    let rows: Vec<(f64, f64)> = t
        .get("rows")?
        .as_array()?
        .iter()
        .filter_map(|r| {
            let r = r.as_array()?;
            Some((r.get(it)?.as_f64()?, r.get(ip)?.as_f64()?))
        })
        .filter(|(t, p)| *t > 0.0 && *p > 0.0)
        .collect();
    (rows.len() >= 2).then_some(rows)
}

/// A table's first row's value in `col` (the coldest, for the liquid's
/// density at its lowest point).
fn first_in_column(
    phases: &serde_json::Map<String, serde_json::Value>,
    table: &str,
    col: &str,
) -> Option<f64> {
    let t = phases.get(table)?;
    let i = t
        .get("columns")?
        .as_array()?
        .iter()
        .position(|c| c.as_str() == Some(col))?;
    t.get("rows")?
        .as_array()?
        .first()?
        .as_array()?
        .get(i)?
        .as_f64()
}

/// Vapour pressure over the liquid from the saturated-liquid curve, Pa:
/// ln p linear in 1/T between rows, the end segments carried on beyond.
pub fn curve_pa(curve: &[(f64, f64)], t_k: f64) -> f64 {
    let n = curve.len();
    let i = curve
        .iter()
        .position(|(t, _)| *t > t_k)
        .unwrap_or(n)
        .clamp(1, n - 1);
    let (t0, p0) = curve[i - 1];
    let (t1, p1) = curve[i];
    let slope = (m::ln(p1) - m::ln(p0)) / (1.0 / t1 - 1.0 / t0);
    p0 * m::exp(slope * (1.0 / t_k.max(1e-6) - 1.0 / t0))
}

/// The 10 m wind (`crate::wind`): the circulation's prevailing wind as its
/// mean, storms as its spread.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Wind10Settings {
    /// Spread of each 10 m wind component as a share of the eddy wind,
    /// where eddies carry all the heat (in air as dense as Earth's).
    pub gust_share: f64,
    /// W10: roughness length of open ground, m, for the drag and heat
    /// transfer coefficients at 10 m.
    pub roughness_m: f64,
    /// W10: share of the heat the ground hands the air that ends as the
    /// wind's dissipation at the ground.
    pub dissipation_share: f64,
    /// Fixed-point steps of the drag balance (quadrature, not physics).
    pub drag_iterations: u32,
    /// W10: share of the day the convective boundary layer stands over dry
    /// ground (its thermals' gusts add to the spread for this share).
    pub convective_day_share: f64,
    /// W10: the thermals' own stirring of the ground's air, β in
    /// U = √(U² + (β w*)²) (Beljaars 1995).
    pub free_convection_beta: f64,
    /// W10: the top of the ground over a day (Presley and Christensen 1997).
    pub regolith: Regolith,
    pub source: String,
}

/// The low-pressure saltation regime and the air's viscosity.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ThinAir {
    /// Θ D in the low-Galileo regime (Andreotti et al. 2021: 8.8).
    pub theta_d: f64,
    /// Galileo number below which it takes over (about 3), and how sharply.
    pub galileo_cut: f64,
    pub handover_power: f64,
    /// Lennard-Jones σ (Å) and ε/k (K) per gas, and for any other gas.
    pub gases: std::collections::BTreeMap<String, [f64; 2]>,
    pub default_gas: [f64; 2],
}

/// Conductivity of loose grains under a gas: k = C P^0.6 d^(−0.11 log(P/K)).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Regolith {
    pub c_fit: f64,
    pub k_torr: f64,
    /// The pressures the fit was measured over, torr.
    pub min_torr: f64,
    pub max_torr: f64,
    /// Volumetric heat capacity of the loose ground, J m⁻³ K⁻¹.
    pub heat_j_m3_k: f64,
}

/// Tides and wind waves read for a world's card and a landing site.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SeaSettings {
    /// Longest stretch of open water one wind blows over, m: a storm's
    /// size, whatever the width of the sea.
    pub storm_fetch_m: f64,
    /// Earth's air over water, ρ_air / ρ_water, against which another
    /// liquid's waves are driven (W-sea3); 0 turns the scaling off.
    #[serde(default)]
    pub reference_density_ratio: f64,
    /// Whitecaps and foam (W-sea4).
    #[serde(default)]
    pub whitecaps: Option<Whitecaps>,
    pub source: String,
}

/// The share of the sea under whitecaps, W = c (U − U₀)³ above the onset
/// wind U₀, and the foam's effective reflectance (W-sea4).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Whitecaps {
    pub coefficient: f64,
    pub onset_m_s: f64,
    pub exponent: f64,
    pub foam_albedo: f64,
    pub source: String,
}

/// W7c part 1: land and sea as two columns in each band, coupled by
/// the air that crosses its coasts.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LandSeaSettings {
    /// Coasts a line along a band crosses when the world does not say
    /// (2: one continent and one sea per band).
    pub coasts_per_band: f64,
    /// Bulk exchange speed of heat between the ground and the air, C_H |U|, m/s: one for every belt's land and ice.
    pub land_exchange_m_s: f64,
    pub source: String,
}

/// `sse.volatile.exchange` (W8 part 2): ice of the air's main gas between
/// ground and air.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ExchangeSettings {
    /// Run the exchange when the main gas's frost point comes within this of
    /// the coldest band of the plain cycle, K.
    pub trigger_margin_k: f64,
    /// Most steps of the frost-point search per time step (regula falsi).
    pub bisection_steps: u32,
    /// The coldest frost point the search considers, K.
    pub lowest_frost_k: f64,
    /// With ground ice given: at most this many carried-forward years, and
    /// at most this long in all.
    pub migration_steps: u32,
    pub migration_span_yr: f64,
    /// Thermal emissivity of a frosted band (one value for every ice until
    /// the sheet carries per-ice optics).
    pub frost_emissivity: f64,
    /// IC1: the frost's own Bond albedo by gas, measured where a world shows
    /// it. A frost not listed keeps the ground's albedo (it changes nothing
    /// it cannot cite).
    #[serde(default)]
    pub frost_albedo: BTreeMap<String, f64>,
    /// IC1: most the bare ground's albedo moves to keep the world's Bond
    /// albedo when frost brightens it.
    #[serde(default = "default_ground_shift_max")]
    pub ground_shift_max: f64,
    pub source: String,
}

fn default_ground_shift_max() -> f64 {
    0.3
}

/// The base master data sheet (`packs/base-reference`).
pub fn base_reference_pack() -> sse_pack::PackManifest {
    sse_pack::PackManifest::from_json(sse_builtin::text("packs/base-reference/pack.json"))
        .expect("base-reference pack")
}

fn num(v: Option<&serde_json::Value>) -> Option<f64> {
    v?.get("v")?.as_f64()
}

/// The master data sheet settings read: the stack's when it is a whole sheet, else the shipped one. One rule
/// with every settings reader (`sse_reference::refs::sheet_of`, settings door SD1): a stack whose sheet only
/// edits a few constants for its flows (a teaching sheet with no speed of light) still has the shipped
/// substances. It once fell back only when no pack carried any sheet at all, so a partial sheet left
/// settings with no substances.
pub fn sheet(stack: &[sse_pack::PackManifest]) -> Result<sse_reference::Reference, String> {
    Ok(sse_reference::refs::sheet_of(stack))
}

/// The volatile species (`sse.volatile.species`): every substance on the
/// sheet with a triple point and a vapour curve, in id order. A stack with
/// no sheet reads the base one.
pub fn volatile_species(stack: &[sse_pack::PackManifest]) -> Result<Vec<Substance>, String> {
    let r = sheet(stack)?;
    let mut out = vec![];
    let Some(rows) = r.tables.get("substances") else {
        return Ok(out);
    };
    // Melting points for the freezing law are read at one atmosphere, the
    // sheet's own.
    let one_atm = r.constant("atm").ok_or("the sheet has no atm")?;
    for (id, row) in rows {
        let Some(ph) = row.get("phases").and_then(|v| v.as_object()) else {
            continue;
        };
        let Some(mk) = r.molar_mass_kg_mol(id) else {
            continue;
        };
        let critical_k = num(ph.get("critical_point_k"));
        let (melt_k, fusion_j_mol) = sse_reference::substance::solvent_on(id, ph, mk, one_atm)
            .map_or((0.0, None), |s| (s.melt_k, s.fusion_j_mol));
        // A liquid with no triple point (helium): its lowest liquid point
        // and its saturated-liquid curve stand in.
        if ph.get("triple_point_k").is_none() {
            let (Some(tk), Some(tp), Some(curve)) = (
                num(ph.get("lambda_point_k")),
                num(ph.get("lambda_point_pa")),
                saturated_curve(ph),
            ) else {
                continue;
            };
            let latent = curve_latent(&curve, mk);
            let dens = first_in_column(ph, "saturated_liquid", "density")
                .ok_or_else(|| format!("substance {id}: a liquid needs its density"))?;
            let name = row
                .get("names")
                .and_then(|n| n.get("plain"))
                .and_then(|v| v.as_str())
                .unwrap_or(id)
                .to_string();
            let src = ph
                .get("lambda_point_k")
                .and_then(|v| v.get("src"))
                .and_then(|v| v.as_str())
                .unwrap_or("sheet");
            out.push(Substance {
                gas: id.clone(),
                name,
                triple_k: tk,
                triple_pa: tp,
                latent_j_kg: latent,
                molar_kg: mk,
                condensed_kg_m3: dens,
                // A clear liquid's droplets scatter white (docs/fudges.md).
                colour: [1.0, 1.0, 1.0],
                source: format!(
                    "master data sheet, substance {id} ({src}; saturated-liquid curve)"
                ),
                phases: ph.clone(),
                critical_k,
                liquid_only: true,
                melt_k,
                fusion_j_mol,
            });
            continue;
        }
        // A liquid the sheet gives by its saturated-liquid table alone (ethane, propane) stands on that: its coldest row
        // is the triple point's pressure, and its ends give the latent heat.
        let curve = saturated_curve(ph).filter(|_| ph.get("vapour_pressure").is_none());
        let (Some(tk), Some(tp)) = (
            num(ph.get("triple_point_k")),
            match &curve {
                Some(c) => num(ph.get("triple_point_pa")).or(Some(c[0].1)),
                None => {
                    num(ph.get("triple_point_pa")).filter(|_| ph.contains_key("vapour_pressure"))
                }
            },
        ) else {
            continue;
        };
        let latent = num(ph.get("latent_vaporisation"))
            .or_else(|| num(ph.get("latent_sublimation")))
            .or_else(|| sse_reference::sublimation_latent_j_mol(ph, tk).map(|l| l / mk))
            .or_else(|| curve.as_deref().map(|c| curve_latent(c, mk)))
            .ok_or_else(|| format!("substance {id}: no latent heat and no usable vapour curve"))?;
        let dens = num(ph.get("density_liquid"))
            .or_else(|| num(ph.get("density_solid")))
            .ok_or_else(|| format!("substance {id}: a volatile needs a liquid or solid density"))?;
        let colour = row
            .get("optical")
            .and_then(|o| o.get("condensed_colour_rgb"))
            .and_then(|v| v.get("v"))
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_f64()).collect::<Vec<_>>())
            .filter(|a| a.len() == 3)
            .map(|a| [a[0], a[1], a[2]])
            // A clear liquid's droplets scatter white (docs/fudges.md).
            .or(curve.is_some().then_some([1.0, 1.0, 1.0]))
            .ok_or_else(|| {
                format!("substance {id}: a volatile needs optical.condensed_colour_rgb")
            })?;
        let name = row
            .get("names")
            .and_then(|n| n.get("plain"))
            .and_then(|v| v.as_str())
            .unwrap_or(id)
            .to_string();
        let mut srcs: Vec<String> = ["triple_point_k", "vapour_pressure"]
            .iter()
            .filter_map(|k| ph.get(*k)?.get("src")?.as_str().map(String::from))
            .collect();
        srcs.dedup();
        out.push(Substance {
            gas: id.clone(),
            name,
            triple_k: tk,
            triple_pa: tp,
            latent_j_kg: latent,
            molar_kg: mk,
            condensed_kg_m3: dens,
            colour,
            source: format!("master data sheet, substance {id} ({})", srcs.join(", ")),
            phases: ph.clone(),
            critical_k,
            liquid_only: false,
            melt_k,
            fusion_j_mol,
        });
    }
    Ok(out)
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Defaults {
    /// What a sea of each liquid (by substance id) carries dissolved when its
    /// make-up is not stated, solute key to share of the liquid's mass.
    #[serde(default)]
    pub sea_dissolved: BTreeMap<String, BTreeMap<String, f64>>,
    #[serde(default)]
    pub sea_dissolved_source: String,
    /// Signed spin, hours.
    pub rotation_hours: f64,
    pub obliquity_deg: f64,
    pub gases: BTreeMap<String, f64>,
    /// The air of a world with a deep hydrogen envelope and no measured
    /// mix: the protosolar mix by volume (empty: `gases` stands in).
    #[serde(default)]
    pub giant_gases: BTreeMap<String, f64>,
    #[serde(default)]
    pub giant_gases_source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Olr {
    /// B as a fraction of the world's blackbody slope 4 OLR / T.
    pub b_hat: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Diffusion {
    /// D on Earth, W m⁻² K⁻¹.
    pub d_earth_w_m2_k: f64,
    /// D scales as (column / Earth's)^`column_power` × (Ω_Earth / Ω)^`spin_power`.
    pub column_power: f64,
    pub spin_power: f64,
    /// Upper bound on D / B (beyond it the world is isothermal anyway).
    pub max_over_b: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ice {
    /// Albedo added where a sea freezes over, smoothly about its edge.
    pub albedo_step: f64,
    /// The zonal ice edge, K below the sea's own freezing point (the
    /// substance door's answer for its liquid and what is dissolved in it).
    pub edge_below_freezing_k: f64,
    pub width_k: f64,
    pub source: String,
}

/// How much heat a square metre stores through the year (seasons lag and
/// shrink where it is large).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HeatCapacity {
    /// Depth of the sea's mixed layer, m.
    pub mixed_layer_m: f64,
    /// Volumetric heat capacity of sea water, J m⁻³ K⁻¹.
    pub water_j_m3_k: f64,
    /// Thermal inertia of the ground, J m⁻² K⁻¹ s⁻½.
    pub ground_inertia_si: f64,
    pub steps_per_season: u32,
    /// Years stepped from the steady start before the last is read.
    pub spin_up_years: u32,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Moisture {
    /// Relative humidity of the air over the liquid.
    pub humidity: f64,
    /// Eddy moisture transport as a multiple of the heat diffusivity.
    pub eddy_ratio: f64,
    /// Width σ (in sine of latitude) of the Hadley cell's share of the
    /// transport, on a world whose Hadley edge is `hadley_reference_deg`.
    pub hadley_width_x: f64,
    pub hadley_reference_deg: f64,
    /// Upper-branch moist static energy over the equator's surface value.
    pub h_top_ratio: f64,
    /// Least gross moist stability, K (keeps the division finite).
    pub min_stability_k: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Cloud {
    /// Cover from latent heat released: `cover_max` (1 − exp(−L P / `latent_scale_w_m2`)).
    pub cover_max: f64,
    pub latent_scale_w_m2: f64,
    /// Extra cover in baroclinic zones: `gradient_cover` × min(1, |dT/dφ| / `gradient_scale_k_deg`).
    pub gradient_cover: f64,
    pub gradient_scale_k_deg: f64,
    /// Worlds without a surface liquid: cover where a gas saturates,
    /// `saturation_cover` × min(1, ln(p / p_sat) / `saturation_ln_scale`).
    pub saturation_cover: f64,
    pub saturation_ln_scale: f64,
    /// Below this surface pressure there is no cloud and no wind, bar.
    pub min_pressure_bar: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Supply {
    /// Share of the sunlight reaching the ground that goes into evaporation
    /// where the ground is wet.
    pub latent_share: f64,
    /// Sunlight reaching the ground: `earth_fraction` × (column / Earth's)^(−`column_power`).
    pub earth_fraction: f64,
    pub column_power: f64,
    /// Relative humidity of air over open liquid (cloud base height).
    pub humidity_over_liquid: f64,
    /// Ocean fraction at which evaporation is no longer limited by wet area.
    pub wet_saturation: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Range {
    #[serde(default)]
    pub min: Option<f64>,
    #[serde(default)]
    pub max: Option<f64>,
}

impl Range {
    pub fn holds(&self, v: f64) -> bool {
        self.min.is_none_or(|lo| v >= lo) && self.max.is_none_or(|hi| v < hi)
    }
}

/// One circulation rule: the first whose conditions all hold names the regime.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RegimeRule {
    pub regime: String,
    pub when: BTreeMap<String, Range>,
    pub because: String,
}

/// Quantities a regime rule may test.
/// What a label rule may read: facts and the strengths (W7b). The physics
/// never reads the label.
pub const QUANTITIES: [&str; 13] = [
    "pressure_bar",
    "solid",
    "star_locked",
    "hadley_edge_deg",
    "cells",
    "solar_day_hours",
    "radiative_days",
    "super_rotation",
    "baroclinic",
    "day_night",
    "collapse",
    "collisional",
    "thermal_rossby",
];

/// The process strength constants (W7b, `strengths.rs`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StrengthSettings {
    /// Eddy wind as a share of the thermal wind scale (the Rhines length's U).
    pub eddy_share: f64,
    /// Super-rotation: Ro_T where the strength is ½, and how steeply it turns on.
    pub super_rotation_critical: f64,
    pub super_rotation_steepness: f64,
    /// Lindzen and Farrell's 0.31 in σ = 0.31 f (dU/dz) / N.
    pub lindzen_farrell: f64,
    /// N² as a share of the isothermal (g/T)(g/c_p).
    pub stable_share: f64,
    /// Surface drag coefficient C_D and Komacek and Showman's Δln p.
    pub drag_coefficient: f64,
    pub log_pressure_span: f64,
    /// Wordsworth 2015's grey opacity κ, m²/kg.
    pub thin_opacity_m2_kg: f64,
    /// Width of the collapse step as a share of the condensation temperature.
    pub collapse_width: f64,
    /// Kinetic diameter of an air molecule, m (N₂ 3.7e-10).
    pub molecule_diameter_m: f64,
    /// The range each process's paper tested; a world outside it is marked.
    #[serde(default)]
    pub tested: Vec<Tested>,
    pub source: String,
}

/// One tested range: `process` was checked by `by` for `quantity` within
/// [min, max] (either bound may be open).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Tested {
    pub process: String,
    pub quantity: String,
    #[serde(default)]
    pub min: Option<f64>,
    #[serde(default)]
    pub max: Option<f64>,
    pub by: String,
}

/// The water a place receives (W9, `water.rs`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WaterSettings {
    /// Snow falls below the freezing point plus this, K (Jennings et al. 2018).
    pub snow_offset_k: f64,
    /// Scatter of the air temperature about a season's mean, K.
    pub sigma_k: f64,
    /// Degree-day melt factors, mm of water per K per day (Braithwaite 1995).
    pub ddf_snow_mm: f64,
    pub ddf_ice_mm: f64,
    /// Fu's ω (2.6 matches Budyko's curve, Zhang et al. 2004).
    pub fu_omega: f64,
    /// PQ15: settled snow's density over its condensate's (250 kg/m³ of
    /// snow over 1000 of water), used for any condensate's frost.
    #[serde(default = "default_snow_settled_share")]
    pub snow_settled_share: f64,
    pub source: String,
}

fn default_snow_settled_share() -> f64 {
    0.25
}

/// Orbital forcing and ice ages (W9 part 2, `forcing.rs`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ForcingSettings {
    /// Earth's dynamical ellipticity (C − A)/C (Zeebe 2022 Table 1).
    pub earth_ellipticity: f64,
    /// E_d scales as (ω / ω_Earth)^this (hydrostatic: 2).
    pub ellipticity_spin_power: f64,
    /// g_L in β = g_L (a/a_L)³ (m_L/M) (Zeebe 2022 eq. 5).
    pub moon_geometry: f64,
    /// Window of the history read for one epoch, years, sampled every
    /// `sample_yr` and integrated in steps of `step_yr`.
    pub window_yr: f64,
    pub sample_yr: f64,
    pub step_yr: f64,
    /// Huybers 2006: summer days are those of at least this insolation, W/m².
    pub summer_threshold_w_m2: f64,
    /// Steps through the year for the summer energy.
    pub year_steps: u32,
    /// The sensitivity probe: the climate at this much less tilt, degrees.
    pub probe_obliquity_deg: f64,
    /// Inclinations not published for a sibling are drawn up to this, degrees.
    pub drawn_inclination_deg: f64,
    /// Onsets of ice on different ground within this many years of the first
    /// are one ice age (half of Earth's climatic precession, about 21 kyr):
    /// neighbouring ground crosses its snow line a sample or two apart.
    #[serde(default = "onset_window_default")]
    pub onset_window_yr: f64,
    pub source: String,
}

/// A sand grain saltation reads.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Grain {
    pub name: String,
    pub diameter_m: f64,
    pub density_kg_m3: f64,
    /// Ground colder than this is made of this grain (the last has none).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub below_k: Option<f64>,
}

/// Lancaster's dune mobility index bounds.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Mobility {
    pub inactive: f64,
    pub active: f64,
    /// Least P / PE the index divides by.
    pub aridity_floor: f64,
}

/// `sse.wind.saltation` (W9, `saltation.rs`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SaltationSettings {
    /// Shao and Lu 2000 (Kok et al. 2012 eq. 2.8): u*ft = A_N sqrt(...), and the cohesion γ, N/m.
    pub a_n: f64,
    pub cohesion_n_m: f64,
    /// Impact over fluid threshold for loose sand on Earth (Kok 2010).
    pub impact_ratio: f64,
    /// The impact threshold is evaluated with air no thinner than this, kg/m³.
    pub impact_reference_kg_m3: f64,
    pub karman: f64,
    pub wind_height_m: f64,
    /// z0 = D × this (Kok et al. 2012: D/30).
    pub roughness_per_diameter: f64,
    /// Weibull shape of the wind about its mean (Kok 2010: k = 2).
    pub weibull_k: f64,
    /// The reference-height wind as a share of the climate's near-ground wind.
    pub ten_metre_share: f64,
    /// Share of the eddy wind felt as gusts near the ground (in air as dense as Earth's).
    pub gust_share: f64,
    /// Independent winds a year (ten-minute means: 52,596).
    pub gusts_per_year: f64,
    /// W10: the threshold in thin air (Andreotti et al. 2021).
    pub thin: ThinAir,
    /// Width of the lofting step as a share of the main gas's frost point.
    pub lofting_width: f64,
    pub grains: Vec<Grain>,
    pub mobility: Mobility,
    pub source: String,
}

/// One area rule: the first whose conditions all hold names the area.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AreaRule {
    pub area: String,
    pub when: BTreeMap<String, Range>,
    pub because: String,
}

/// Per-area climate labels (W9): rules over a place's water supply.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Areas {
    pub rules: Vec<AreaRule>,
    pub labels: BTreeMap<String, String>,
    pub source: String,
}

/// Quantities an area rule may test (`water::quantity`).
pub const AREA_QUANTITIES: [&str; 12] = [
    "liquid",
    "liquid_water",
    "ice_balance_m_yr",
    "precip_m_yr",
    "runoff_m_yr",
    "aridity",
    "p_over_pth",
    "t_cold_c",
    "t_warm_c",
    "t_mean_c",
    "t_warm_over_freeze_k",
    "snow_share",
];

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Circulation {
    /// Held and Hou: fractional equator-to-pole contrast of radiative
    /// equilibrium temperature, and tropopause depth in scale heights.
    pub delta_h: f64,
    pub tropopause_scale_heights: f64,
    /// EV2: eastward momentum the storms bring into the westerlies across
    /// their edge nearer the equator and nearer the pole, over the square of
    /// the eddy wind.
    pub momentum_from_low_edge: f64,
    pub momentum_from_high_edge: f64,
    pub momentum_source: String,
    /// The regime label: the first rule whose conditions all hold.
    pub rules: Vec<RegimeRule>,
    pub regimes: BTreeMap<String, String>,
    pub source: String,
}

/// SH1: quadrature resolution for [`crate::shade`] (not physics).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ShadeSettings {
    /// Points across the stretch of a relative orbit where the discs can overlap.
    pub orbit_steps: u32,
    /// Positions of a tilted orbit's turning node.
    pub node_steps: u32,
    /// Points across the sunlit half of a day under a ring.
    pub hour_steps: u32,
    /// GA2: below this share of the year's light taken, the shade is applied
    /// as its year's share at every moment (the year's light stays right).
    pub whole_year_below: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ClimateSettings {
    #[serde(default)]
    pub about: String,
    pub bands: u32,
    pub seasons: u32,
    pub iterations: u32,
    pub relax: f64,
    pub olr: Olr,
    pub diffusion: Diffusion,
    pub ice: Ice,
    pub heat_capacity: HeatCapacity,
    /// SH1: how finely the light a body or a ring in the way takes is summed.
    pub shade: ShadeSettings,
    pub land_sea: LandSeaSettings,
    /// OC1: heat carried by the surface liquid's currents (none: no
    /// ocean transport).
    #[serde(default)]
    pub ocean: Option<crate::ocean::OceanSettings>,
    pub sea: SeaSettings,
    pub wind10: Wind10Settings,
    pub moisture: Moisture,
    pub cloud: Cloud,
    /// Thermal wind depth in scale heights, and the share of it felt near the ground.
    pub thermal_depth_scale_heights: f64,
    pub surface_wind_share: f64,
    pub supply: Supply,
    pub circulation: Circulation,
    pub strengths: StrengthSettings,
    pub water: WaterSettings,
    pub saltation: SaltationSettings,
    pub areas: Areas,
    pub forcing: ForcingSettings,
    pub exchange: ExchangeSettings,
    pub defaults: Defaults,
    /// Filled from the master data sheet (`volatile_species`); a climate
    /// pack may not list its own (retired with W8).
    #[serde(default)]
    pub substances: Vec<Substance>,
    /// The sheet's solutions (mixtures rows with a `solution` block), for
    /// where a mixed sea starts to freeze; filled from the sheet.
    #[serde(default)]
    pub solutions: Vec<sse_reference::substance::Solution>,
    /// VC1: every gas's heat capacity, filled from the master data sheet
    /// ([`crate::air_heat::gas_heat`]); a climate pack does not list its own.
    #[serde(default)]
    pub gas_cp: std::collections::BTreeMap<String, crate::air_heat::GasCp>,
    /// Every gas's molar mass, kg/mol, filled the same way ([`crate::air_heat::gas_weight`]).
    #[serde(default)]
    pub gas_molar: std::collections::BTreeMap<String, f64>,
    pub references: Vec<Reference>,
}

impl ClimateSettings {
    /// The last pack in the stack that provides `climate` wins; a stack with
    /// none reads the base climate pack.
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let species = volatile_species(stack)?;
        let base = [crate::base_pack()];
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("climate"))
            .or_else(|| base[0].provides.other.get("climate"))
            .ok_or("base climate pack provides no climate")?;
        let mut s: ClimateSettings = sse_reference::refs::with_sheet(stack, v)
            .and_then(|j| serde_json::from_value(j).map_err(|e| e.to_string()))
            .map_err(|e| format!("climate settings: {e}"))?;
        if s.bands < 4 || s.seasons == 0 || s.iterations == 0 {
            return Err("climate needs at least 4 bands, 1 season and 1 iteration".into());
        }
        let cc = &s.circulation;
        for r in &cc.rules {
            if !cc.regimes.contains_key(&r.regime) {
                return Err(format!("rule names unknown regime {}", r.regime));
            }
            for q in r.when.keys() {
                if !QUANTITIES.contains(&q.as_str()) {
                    return Err(format!("rule for {} reads unknown quantity {q}", r.regime));
                }
            }
        }
        if cc.rules.last().is_none_or(|r| !r.when.is_empty()) {
            return Err("the last circulation rule must have no conditions (the fallback)".into());
        }
        for r in &s.areas.rules {
            if !s.areas.labels.contains_key(&r.area) {
                return Err(format!("area rule names unknown area {}", r.area));
            }
            for q in r.when.keys() {
                if !AREA_QUANTITIES.contains(&q.as_str()) {
                    return Err(format!(
                        "area rule for {} reads unknown quantity {q}",
                        r.area
                    ));
                }
            }
        }
        if s.areas.rules.last().is_none_or(|r| !r.when.is_empty()) {
            return Err("the last area rule must have no conditions (the fallback)".into());
        }
        crate::saltation::check(&s.saltation)?;
        if !s.substances.is_empty() {
            return Err("climate.substances is retired (W8): substances come from the master data sheet's rows with a vapour curve".into());
        }
        s.substances = species;
        s.solutions = sheet(stack)?.solutions()?;
        s.gas_cp = crate::air_heat::gas_heat(stack)?;
        s.gas_molar = crate::air_heat::gas_weight(stack)?;
        if s.substances.is_empty() {
            return Err(
                "climate needs at least one substance with a vapour curve on the master data sheet"
                    .into(),
            );
        }
        if s.references
            .iter()
            .any(|r| r.doi.is_none() && r.url.is_none())
        {
            return Err("every climate reference needs a DOI or a URL".into());
        }
        Ok(s)
    }

    pub fn substance(&self, name: &str) -> Option<&Substance> {
        self.substances.iter().find(|s| s.name == name)
    }
}

fn onset_window_default() -> f64 {
    10_000.0
}
