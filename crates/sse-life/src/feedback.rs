//! Box H (life design section 8, stage L2): life's fluxes and the planet's
//! answer at each time boundary.
//!
//! The life suite only reports fluxes (`history::StepFluxes`); a physics
//! boundary decides the consequences. `AirBox` is the stand-in physics side
//! until the planet layer's atmosphere and interior models exist: an oxygen
//! reservoir fed by organic carbon burial and hydrogen escape and drained by
//! the planet's reducing gases and by oxidative weathering, plus steady-state
//! methane and a CO2 drawdown index from land life. Oxygenation is then a
//! balance, not a date: oxygen builds only when burial and escape outpace the
//! reducing sinks (Catling and Claire 2005; Catling, Zahnle and McKay 2001).
//! Nothing here assumes life stabilises its world.
//!
//! Every O2 movement is booked in a ledger, so the exchanged material is
//! conserved at the boundary to rounding.

use crate::budget::BudgetParams;
use crate::history::{self, Boundary, HistoryParams, LifeHistory, StepFluxes, WorldTimeline};
use serde::{Deserialize, Serialize};
use sse_core::Seed;
use std::collections::BTreeMap;

const YR_PER_MYR: f64 = 1.0e6;
const G_PER_MOL_C: f64 = sse_core::sheet::atomic_weight::C;

/// Seconds in a Julian year, from the sheet in force: the blocks work in SI.
fn yr_s() -> f64 {
    sse_physics::constant_or_base("yr_julian").expect("sheet row yr_julian")
}

/// Runs a block in force with the air box's own settings as its leading
/// params (the life pack's numbers, in the block's SI units) and the
/// block's settings in force for the rest, so an edit to the block reaches
/// the air box (block copies ledger, ruling of 29 Nov 2026).
fn block(id: &str, inputs: &[f64], params: &[f64]) -> Vec<f64> {
    let b = sse_physics::block(id).unwrap_or_else(|| panic!("block {id} is not in force"));
    let mut all = params.to_vec();
    all.extend(b.decl().params.iter().skip(params.len()).map(|q| q.default));
    b.eval(inputs, &all)
        .unwrap_or_else(|e| panic!("block {id}: {e:?}"))
}

/// The physics blocks the air box runs, in force (Equations in
/// `packs/base-physics/formulas/redox.json` and `atmosphere.json`; the
/// Rust mirrors in `sse_atoms::oxygen` are held to them by a test).
pub const AIR_BLOCKS: &[&str] = &[
    "sse.redox.organic_burial",
    "sse.redox.burial_efficiency",
    "sse.redox.fire_factor",
    "sse.redox.photorespiration",
    "sse.atmosphere.diffusion_limited_escape",
    "sse.redox.oxygen_after_weathering",
    "sse.redox.reservoir_step",
    "sse.redox.pyrite_burial",
    "sse.redox.pyrite_weathering",
    "sse.redox.gypsum_burial",
    "sse.redox.gypsum_weathering",
    "sse.redox.crust_fo2",
    "sse.redox.metamorphic_gas_ratio",
    "sse.redox.metamorphic_reductants",
    "sse.redox.volcanic_reductants",
    "sse.redox.crust_exchange",
    "sse.redox.weatherable_carbon",
    "sse.redox.carbon_subduction",
];

/// F3: the sulfur cycle (COPSE, Bergman et al. 2004, the low-sulfur set with
/// no sulfur degassing, so the volcanic reducing gases are not counted
/// twice). Sulfate in the sea, pyrite and gypsum in the rocks; pyrite burial
/// gives two O2 for each sulfur, pyrite weathering takes them. Rates and
/// today's reservoirs are Earth's, scaled by the world's area.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct SulfurParams {
    /// Today's fluxes, mol S a year: pyrite burial and weathering, gypsum
    /// burial and weathering; and marine organic burial in the same set.
    pub pyrite_burial_mol_yr: f64,
    pub pyrite_weathering_mol_yr: f64,
    pub gypsum_burial_mol_yr: f64,
    pub gypsum_weathering_mol_yr: f64,
    pub marine_burial_mol_yr: f64,
    /// Pyrite weathering's power of O2, and the least O2 (against today's)
    /// pyrite burial's form is read at.
    pub pyrite_oxygen_power: f64,
    pub least_oxygen: f64,
    /// Today's reservoirs, mol S: sulfate, pyrite, gypsum.
    pub sulfate_mol: f64,
    pub pyrite_mol: f64,
    pub gypsum_mol: f64,
    /// O2 per sulfur moved between sulfate and pyrite (COPSE's 15/8, as 2).
    pub o2_per_s: f64,
    /// Shares of the sulfur that start as sulfate and as gypsum; the rest
    /// starts as pyrite (a young crust is reduced).
    pub start_sulfate_share: f64,
    pub start_gypsum_share: f64,
}

impl Default for SulfurParams {
    fn default() -> Self {
        SulfurParams {
            pyrite_burial_mol_yr: 0.53e12,
            pyrite_weathering_mol_yr: 0.53e12,
            gypsum_burial_mol_yr: 1.0e12,
            gypsum_weathering_mol_yr: 1.0e12,
            marine_burial_mol_yr: 4.5e12,
            pyrite_oxygen_power: 0.5,
            least_oxygen: 1.0e-6,
            sulfate_mol: 4.0e19,
            pyrite_mol: 1.8e20,
            gypsum_mol: 2.0e20,
            o2_per_s: 2.0,
            start_sulfate_share: 0.0,
            start_gypsum_share: 0.0,
        }
    }
}

/// Sulfur held, mol S.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct Sulfur {
    pub sulfate_mol: f64,
    pub pyrite_mol: f64,
    pub gypsum_mol: f64,
}

impl Sulfur {
    pub fn total(&self) -> f64 {
        self.sulfate_mol + self.pyrite_mol + self.gypsum_mol
    }
}

/// F2, the redox half (Claire, Catling and Zahnle 2006): the planet's
/// reducing gases split into volcanic ones, which follow the interior's heat,
/// and metamorphic ones, whose hydrogen and methane follow how oxidised the
/// deep crust is. The crust is two boxes of reductant counted as ferrous
/// iron: buried carbon reduces the upper crust, oxidative weathering and
/// hydrogen escape beyond the air's reducing gases oxidise it, the crust
/// turns over between the two, and the gases metamorphism drives out of
/// the lower crust oxidise it (eq. 25).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct CrustParams {
    /// Upper (above the weathering horizon) and lower crust, g; iron's mass
    /// share; iron's molar mass, g/mol.
    pub upper_g: f64,
    pub lower_g: f64,
    pub iron_share: f64,
    pub iron_g_mol: f64,
    /// Fe3+/Fe2+ at the start (fresh mantle rock) and today, with eq. 27's
    /// log fO2 at each; today's crust is read as QFM.
    pub ratio_start: f64,
    pub ratio_now: f64,
    pub log_fo2_start: f64,
    pub log_fo2_now: f64,
    /// The ΔfO2 range the gas fits cover.
    pub fit_low: f64,
    pub fit_high: f64,
    /// Time for metamorphism to take up the upper crust, Myr: Claire et
    /// al.'s 400 Myr erosional turnover times 4.5, since sedimentary rock is
    /// recycled by erosion 3.5 times as fast as it is metamorphosed (Daines,
    /// Mills and Lenton 2017, Fig. 1a).
    pub upper_turnover_myr: f64,
    /// Metamorphic strength km (untuned) and today's carbon fluid flux, mol
    /// C a year; today's volcanic reductants, mol O2-equivalent a year.
    pub metamorphic_km: f64,
    pub carbon_fluid_mol_yr: f64,
    pub volcanic_mol_yr: f64,
    /// Today's Earth's whole reducing-gas flux, mol O2-equivalent a year:
    /// the heat Q is the world's `reductant_by_myr` over this (both scale
    /// with heat), so Q is 1 for today's Earth.
    pub q_ref_mol_yr: f64,
    /// Today's sedimentary organic carbon, mol (COPSE's C0, Bergman et al.
    /// 2004): oxidative weathering at today's air scales with the old carbon
    /// the upper crust holds against this.
    pub sediment_carbon_mol: f64,
    /// Time today's subduction of sedimentary organic carbon takes to carry
    /// down today's inventory, Myr (Plank and Malinverno 2026: 2.7 Gyr).
    pub subduction_myr: f64,
    /// Gas-ratio fits (A1, k1, A2, k2, A3, k3, p1, q1, p2, q2):
    /// H2/CO2 graphite-saturated and low-graphite, CH4/CO2 the same.
    pub h2_saturated: [f64; 10],
    pub h2_low_graphite: [f64; 10],
    pub ch4_saturated: [f64; 10],
    pub ch4_low_graphite: [f64; 10],
}

impl Default for CrustParams {
    fn default() -> Self {
        CrustParams {
            upper_g: 2.44e24,
            lower_g: 1.75e25,
            iron_share: 0.07,
            iron_g_mol: 55.845,
            ratio_start: 0.111,
            ratio_now: 0.25,
            log_fo2_start: -15.8,
            log_fo2_now: -14.2,
            fit_low: -3.0,
            fit_high: 2.0,
            upper_turnover_myr: 1800.0,
            metamorphic_km: 0.256,
            carbon_fluid_mol_yr: 20.0e12,
            volcanic_mol_yr: 1.5e12,
            q_ref_mol_yr: 3.0e12,
            sediment_carbon_mol: 1.25e21,
            subduction_myr: 2700.0,
            h2_saturated: [
                0.058, 1.75, 0.012, 2.44, 0.072, 0.85, -2.3, -2.1, -1.3, -1.1,
            ],
            h2_low_graphite: [
                0.383, 1.59, 0.025, 2.79, 0.187, 0.87, -2.3, -2.1, -1.3, -1.1,
            ],
            ch4_saturated: [14.08, 1.23, 0.06, 5.02, 0.194, 1.36, -1.5, -1.3, -0.4, 0.0],
            ch4_low_graphite: [
                1.323, 2.06, 0.015, 4.19, 0.263, 0.76, -2.0, -1.8, -1.0, -0.7,
            ],
        }
    }
}

impl CrustParams {
    /// Iron in the upper and lower crust, mol, for a world `area_rel` Earths.
    pub fn iron_mol(&self, area_rel: f64) -> (f64, f64) {
        let per = self.iron_share / self.iron_g_mol * area_rel;
        (self.upper_g * per, self.lower_g * per)
    }

    /// The deep crust's ΔfO2 (log units against QFM) at ferrous share `x`.
    pub fn fo2(&self, x: f64) -> f64 {
        block(
            "sse.redox.crust_fo2",
            &[x],
            &[
                self.ratio_start,
                self.ratio_now,
                self.log_fo2_start,
                self.log_fo2_now,
                self.fit_low,
                self.fit_high,
            ],
        )[0]
    }

    /// Metamorphic reductants, mol O2-equivalent a year, at heat `q` and
    /// lower-crust ferrous share `x`.
    pub fn metamorphic(&self, q: f64, x: f64) -> f64 {
        let d = self.fo2(x);
        let fit = |f: &[f64; 10]| block("sse.redox.metamorphic_gas_ratio", &[d], f)[0];
        let (hc, hn) = (fit(&self.h2_saturated), fit(&self.h2_low_graphite));
        let (cc, cn) = (fit(&self.ch4_saturated), fit(&self.ch4_low_graphite));
        let yr = yr_s();
        block(
            "sse.redox.metamorphic_reductants",
            &[q, hc, hn, cc, cn],
            &[self.metamorphic_km, self.carbon_fluid_mol_yr / yr],
        )[0] * yr
    }
}

/// F2: the crust's reductant, as moles of ferrous iron.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct Crust {
    pub upper_mol: f64,
    pub lower_mol: f64,
    /// Old organic carbon subducted into the mantle so far, mol (O2-equivalent).
    #[serde(default)]
    pub subducted_mol: f64,
}

/// Settings (`provides.other.life_feedback`), per world.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct AirParams {
    /// Moles of air (Earth: 1.8e20 for 1 bar).
    pub air_mol: f64,
    /// Surface area relative to Earth's (escape scales with it).
    pub area_rel: f64,
    /// Fraction of oxygenic production buried as organic carbon (net O2).
    pub burial_fraction: f64,
    /// Reducing gases from volcanoes and metamorphism, mol O2-equivalent a
    /// year, at `reductant_ref_myr`; e-folding time of their decline as the
    /// gases grow less reducing (negative: rising); a stand-in, see the pack sources.
    pub reductant_mol_yr: f64,
    pub reductant_ref_myr: f64,
    pub reductant_tau_myr: f64,
    /// L2-feed: the reducing gases at each age, (Myr, mol O2-equivalent a
    /// year), from the world's own heat by age. When set they replace the
    /// e-folding stand-in; the gases' own redox change (F2) is not in them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reductant_by_myr: Vec<(f64, f64)>,
    /// Oxidative weathering at the present atmospheric level of O2, mol a
    /// year; it scales with sqrt(O2 / PAL).
    pub weathering_pal_mol_yr: f64,
    pub pal_mol: f64,
    /// Methane: the share of all production that decays through methanogens
    /// in oxic and anoxic worlds; lifetimes in years; the O2 level between.
    pub decay_methane_oxic: f64,
    pub decay_methane_anoxic: f64,
    pub ch4_life_oxic_yr: f64,
    pub ch4_life_anoxic_yr: f64,
    pub o2_switch_fraction: f64,
    /// Hydrogen escape is the block `sse.atmosphere.diffusion_limited_escape`
    /// with f_T = 2 f_CH4 (H2 itself is not yet in the air box) over this
    /// share of Earth's area (`area_rel`), through this world's own air: its
    /// gravity, how cold its thin upper air is, and its mean molar mass
    /// (Earth's when nothing says).
    #[serde(default = "earth_gravity")]
    pub gravity_m_s2: f64,
    #[serde(default = "earth_upper_air")]
    pub upper_air_k: f64,
    #[serde(default = "earth_air")]
    pub mean_molar_kg: f64,
    /// Land life multiplies silicate weathering by this (Berner 1997).
    pub land_weathering_factor: f64,
    /// E3 competing sinks (evolution design section 7). Fire: COPSE's
    /// ignition index `clamp(slope * r - offset, 0, max)` from the O2 mixing
    /// ratio r, and the land-burial factor `k / (k - 1 + ignition)`, 1 at
    /// today's air. `fire_k` 0 switches fire off (a what-if).
    pub fire_k: f64,
    pub ignition_slope: f64,
    pub ignition_offset: f64,
    pub ignition_max: f64,
    /// Photorespiration: land production falls as `1 + a (1 - r / r_pal)`
    /// (COPSE's 1.5 - 0.5 O2/O2_0 is a = 0.5), floored at 0. 0 switches it off.
    pub photorespiration: f64,
    /// Aerobic decomposers: the burial share follows COPSE reloaded's
    /// `a exp(-b r / r_pal)` (Lenton et al. 2018 eq. 35, from Betts and
    /// Holland 1991; 1 at today's air, about twice as much in an anoxic sea),
    /// at strength `h`: `1 + h (a exp(-b r / r_pal) - 1)`. `h` 1 is the cited
    /// form; 0 switches the decomposers off.
    pub decomposer_h: f64,
    pub decomposer_a: f64,
    pub decomposer_b: f64,
    /// E4: the soil box. When set, land weathering is its derived factor
    /// instead of `land_weathering_factor`, and soil carbon joins the ledger.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub soil: Option<crate::soil::SoilParams>,
    /// F3: the sulfur cycle, when set.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sulfur: Option<SulfurParams>,
    /// F2: the crust and its metamorphic gases, when set; then the reducing
    /// gases are volcanic plus metamorphic, and `reductant_by_myr` gives only the heat.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crust: Option<CrustParams>,
    pub sources: Vec<String>,
}

fn earth_gravity() -> f64 {
    let of = |id| sse_physics::constant_or_base(id).expect("a sheet row");
    of("GM_earth") / (of("R_earth_mean") * of("R_earth_mean"))
}
/// The middle air over Earth, K (US Standard Atmosphere 1976, 11 to 20 km).
fn earth_upper_air() -> f64 {
    216.65
}
/// Dry air, kg/mol, from what the sheet says it is made of.
fn earth_air() -> f64 {
    sse_physics::sheet_with("mixtures")
        .gas_molar_mass_kg_mol("dry-air")
        .expect("a sheet row")
}

impl Default for AirParams {
    fn default() -> Self {
        AirParams {
            air_mol: 1.8e20,
            area_rel: 1.0,
            burial_fraction: 0.001,
            reductant_mol_yr: 3.0e12,
            reductant_ref_myr: 4570.0,
            reductant_tau_myr: 2000.0,
            reductant_by_myr: vec![],
            weathering_pal_mol_yr: 6.5e12,
            pal_mol: 3.78e19,
            decay_methane_oxic: 0.0025,
            decay_methane_anoxic: 0.5,
            ch4_life_oxic_yr: 9.1,
            ch4_life_anoxic_yr: 1000.0,
            o2_switch_fraction: 1.0e-5,
            gravity_m_s2: earth_gravity(),
            upper_air_k: earth_upper_air(),
            mean_molar_kg: earth_air(),
            land_weathering_factor: 4.0,
            fire_k: 3.0,
            ignition_slope: 48.0,
            ignition_offset: 9.08,
            ignition_max: 5.0,
            photorespiration: 0.5,
            decomposer_h: 1.0,
            decomposer_a: 2.1276,
            decomposer_b: 0.755,
            soil: None,
            sulfur: Some(SulfurParams::default()),
            crust: Some(CrustParams::default()),
            sources: vec![],
        }
    }
}

/// O2 moved in one step, moles. `change = burial + escape - reductants -
/// weathering` exactly, up to rounding.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct Ledger {
    pub burial: f64,
    pub escape: f64,
    pub reductants: f64,
    pub weathering: f64,
    pub change: f64,
    /// Reducing gas the oxygen could not meet. Without the crust it is
    /// left in ocean and crust; with it (F2) it escapes as hydrogen.
    pub reductant_unmet: f64,
    /// Escape beyond the reducing gases: it oxidises the crust, not the air.
    pub escape_to_crust: f64,
    /// Organic carbon buried, moles (future fossil fuels and shales).
    pub carbon_buried: f64,
    /// Of `burial`, the part from land production (the rest is marine).
    #[serde(default)]
    pub burial_land: f64,
    /// Burial that did not happen because of fire, photorespiration and
    /// aerobic decomposers, against today's-air factors (information only:
    /// the carbon went back to the air as CO2, so no O2 moved).
    #[serde(default)]
    pub burial_suppressed: f64,
    /// Organic carbon put into soil this step, moles (E4): its O2 stays in
    /// the air. Negative when soil loses carbon and takes the O2 back.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub soil_store: f64,
    /// F3: O2 left by pyrite burial and taken by pyrite weathering.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub pyrite_burial: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub pyrite_weathering: f64,
    /// F2: of the reducing gases this step, the metamorphic part (the rest
    /// is volcanic); information only, it is inside `reductants` and
    /// `reductant_unmet`.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub metamorphic: f64,
}

fn is_zero(x: &f64) -> bool {
    *x == 0.0
}

impl Ledger {
    pub fn residual(&self) -> f64 {
        self.change
            - (self.burial + self.soil_store + self.escape + self.pyrite_burial
                - self.pyrite_weathering
                - self.reductants
                - self.weathering)
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AirPoint {
    pub at_myr: f64,
    pub o2_fraction: f64,
    pub ch4_ppm: f64,
    pub co2_rel: f64,
    pub reductant_mol_yr: f64,
    pub burial_mol_yr: f64,
    pub escape_mol_yr: f64,
    /// The fire factor on land burial this step (1 at today's air).
    #[serde(default = "one")]
    pub fire_factor: f64,
    /// F3: the sea's sulfate against today's (0 without the sulfur cycle).
    #[serde(default, skip_serializing_if = "is_zero")]
    pub sulfate_rel: f64,
    /// F2: the deep crust's oxygen fugacity against QFM (log units) and the
    /// metamorphic part of `reductant_mol_yr`, when the crust is on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crust_fo2: Option<f64>,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub metamorphic_mol_yr: f64,
}

fn one() -> f64 {
    1.0
}

/// The stand-in physics side: one air reservoir.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AirBox {
    pub p: AirParams,
    pub o2_mol: f64,
    pub ch4_mol: f64,
    pub co2_rel: f64,
    pub totals: Ledger,
    pub series: Vec<AirPoint>,
    /// Largest |residual| over all steps, moles.
    pub worst_residual: f64,
    /// E4: the soil and its record, when the soil box is on.
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub soil: BTreeMap<String, crate::soil::Soil>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub soil_series: Vec<crate::soil::SoilPoint>,
    /// F3: the sulfur held, when the sulfur cycle is on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sulfur: Option<Sulfur>,
    /// F2: the crust's reductant, when the crust is on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crust: Option<Crust>,
}

impl AirBox {
    pub fn new(p: AirParams) -> Self {
        let sulfur = p.sulfur.as_ref().map(|sp| {
            let all = (sp.sulfate_mol + sp.pyrite_mol + sp.gypsum_mol) * p.area_rel;
            let sulfate = all * sp.start_sulfate_share;
            let gypsum = all * sp.start_gypsum_share;
            Sulfur {
                sulfate_mol: sulfate,
                gypsum_mol: gypsum,
                pyrite_mol: (all - sulfate - gypsum).max(0.0),
            }
        });
        // The crust starts as fresh mantle rock: Fe3+/Fe2+ at `ratio_start`.
        let crust = p.crust.as_ref().map(|cp| {
            let (fu, fl) = cp.iron_mol(p.area_rel);
            let x = 1.0 / (1.0 + cp.ratio_start);
            Crust {
                upper_mol: fu * x,
                lower_mol: fl * x,
                subducted_mol: 0.0,
            }
        });
        AirBox {
            sulfur,
            crust,
            p,
            o2_mol: 0.0,
            ch4_mol: 0.0,
            co2_rel: 1.0,
            totals: Ledger::default(),
            series: vec![],
            worst_residual: 0.0,
            soil: BTreeMap::new(),
            soil_series: vec![],
        }
    }

    pub fn o2_fraction(&self) -> f64 {
        self.o2_mol / self.p.air_mol
    }

    /// Land, marine burial factors at O2 fraction `f` (all 1 at today's air
    /// when fire, photorespiration and decomposers are calibrated), and the fire factor.
    pub fn burial_factors(&self, f: f64) -> (f64, f64, f64) {
        let p = &self.p;
        let rel = self.o2_rel(f);
        let fire = block(
            "sse.redox.fire_factor",
            &[f],
            &[
                p.ignition_slope,
                p.ignition_offset,
                p.ignition_max,
                p.fire_k,
            ],
        )[0];
        let photo = block("sse.redox.photorespiration", &[rel], &[p.photorespiration])[0];
        // Burial efficiency falls as the water holds more oxygen, at every
        // level: an anoxic sea buries about twice today's share (L2-feed).
        let decomp = block(
            "sse.redox.burial_efficiency",
            &[rel],
            &[p.decomposer_a, p.decomposer_b, p.decomposer_h],
        )[0];
        (fire * photo * decomp, decomp, fire)
    }

    /// O2 against today's air, from the O2 mixing ratio `f`.
    pub fn o2_rel(&self, f: f64) -> f64 {
        let r_pal = self.p.pal_mol / self.p.air_mol;
        if r_pal > 0.0 {
            f / r_pal
        } else {
            0.0
        }
    }

    fn reductants_at(&self, t_myr: f64) -> f64 {
        // The last sample at or before the step (the first if none).
        let by = &self.p.reductant_by_myr;
        if let Some(x) = by.iter().rev().find(|x| x.0 <= t_myr).or(by.first()) {
            return x.1;
        }
        self.p.reductant_mol_yr
            * sse_core::math::exp((self.p.reductant_ref_myr - t_myr) / self.p.reductant_tau_myr)
    }

    /// The planet's reducing gases at `t_myr`, mol O2-equivalent a year, and
    /// of them the metamorphic part. With the crust on (F2) they are the
    /// volcanic gases at the heat Q plus the metamorphic gases at Q and the
    /// deep crust's redox; without it, the heat-scaled whole.
    pub fn reducing_gases(&self, t_myr: f64) -> (f64, f64) {
        let whole = self.reductants_at(t_myr);
        let (Some(cp), Some(c)) = (self.p.crust.as_ref(), self.crust.as_ref()) else {
            return (whole, 0.0);
        };
        let q = if cp.q_ref_mol_yr > 0.0 {
            whole / cp.q_ref_mol_yr
        } else {
            0.0
        };
        let (_, fl) = cp.iron_mol(self.p.area_rel);
        let x = if fl > 0.0 { c.lower_mol / fl } else { 0.0 };
        let fm = cp.metamorphic(q, x);
        let yr = yr_s();
        let fv = block(
            "sse.redox.volcanic_reductants",
            &[q],
            &[cp.volcanic_mol_yr / yr],
        )[0] * yr;
        (fv + fm, fm)
    }

    /// The old organic carbon uplift brings up to weather, against today's
    /// (1 without the crust): weathering is supply times completeness.
    pub fn weatherable_carbon(&self) -> f64 {
        let (Some(cp), Some(c)) = (self.p.crust.as_ref(), self.crust.as_ref()) else {
            return 1.0;
        };
        let (fu, _) = cp.iron_mol(self.p.area_rel);
        block(
            "sse.redox.weatherable_carbon",
            &[
                c.upper_mol,
                fu / (1.0 + cp.ratio_start),
                cp.sediment_carbon_mol * self.p.area_rel,
            ],
            &[],
        )[0]
    }

    /// F2: the crust after a step with ledger `l`, metamorphic gases `fm`
    /// (mol O2-equivalent a year) and step `dt` years. Four ferrous iron
    /// per O2 (4FeO + O2 = 2Fe2O3, Claire et al. 2006 eq. 26).
    fn crust_after(&self, l: &Ledger, fm: f64, dt: f64) -> Option<Crust> {
        let (cp, c) = (self.p.crust.as_ref()?, self.crust.as_ref()?);
        let (fu, fl) = cp.iron_mol(self.p.area_rel);
        let yr = yr_s();
        let ex = block(
            "sse.redox.crust_exchange",
            &[
                c.upper_mol,
                c.lower_mol,
                fu,
                fl,
                cp.upper_turnover_myr * YR_PER_MYR * yr,
            ],
            &[],
        )[0] * yr
            * dt;
        // Reducing gas the air could not meet is hydrogen in the air, which
        // escapes at the diffusion limit within some 30 thousand years (the
        // escape block over Earth's air), far inside a step: it does not
        // come back to the rocks, so the crust it left stays oxidised.
        // Escape beyond the reducing gases (`escape_to_crust`) is not
        // charged to the crust: the methane's hydrogen came from those same
        // gases (CO2 + 4H2 to CH4 through anoxygenic life and methanogens),
        // so more escape than supply is life's flux outrunning its donors,
        // not a second oxidant.
        // Old organic carbon goes down subduction zones (first order in the
        // carbon the upper crust holds beyond its starting iron).
        let carbon = (c.upper_mol - fu / (1.0 + cp.ratio_start)).max(0.0) / 4.0;
        let sub = (block(
            "sse.redox.carbon_subduction",
            &[carbon, cp.subduction_myr * YR_PER_MYR * yr],
            &[],
        )[0] * yr
            * dt)
            .min(carbon);
        let upper = c.upper_mol + 4.0 * (l.carbon_buried - l.weathering - sub) - ex;
        let lower = c.lower_mol + ex - 4.0 * fm * dt;
        Some(Crust {
            upper_mol: upper.max(0.0),
            // Reductant past the iron's all-ferrous point is graphite and
            // other reduced carbon: kept, so the budget closes; the fO2
            // reads it as fully reduced.
            lower_mol: lower.max(0.0),
            subducted_mol: c.subducted_mol + sub,
        })
    }
}

/// One step's outcome for a given end-of-step O2 guess.
struct Trial {
    o2_mol: f64,
    ch4_mol: f64,
    ledger: Ledger,
    demand: f64,
    metamorphic: f64,
    sulfur: Option<Sulfur>,
}

impl AirBox {
    /// Run one step with the oxic or anoxic chemistry set by `f_guess`, the
    /// O2 fraction assumed over the step.
    fn trial(&self, fl: &StepFluxes, f_guess: f64, soil_store: f64) -> Trial {
        let p = &self.p;
        let dt = fl.dt_myr * YR_PER_MYR;
        let anoxic_weight = 1.0 / (1.0 + f_guess / p.o2_switch_fraction);
        // Methane at steady state with this step's production (lifetimes are
        // far shorter than a step), lost to photochemistry and to escape.
        let decay =
            p.decay_methane_oxic + (p.decay_methane_anoxic - p.decay_methane_oxic) * anoxic_weight;
        let life_yr =
            p.ch4_life_oxic_yr + (p.ch4_life_anoxic_yr - p.ch4_life_oxic_yr) * anoxic_weight;
        let methanogen = fl.by_metabolism.get("methanogen").copied().unwrap_or(0.0);
        let ch4_flux = (methanogen + decay * fl.production_gc_yr) / G_PER_MOL_C;
        // Escape rate per mole of CH4 in the air, a year: diffusion-limited,
        // and only through an anoxic upper atmosphere.
        // Earth's radius from the sheet in force (the ER door).
        let r_earth =
            sse_physics::constant_or_base("R_earth_mean").expect("sheet row R_earth_mean");
        let earth = 4.0 * sse_core::math::PI * r_earth * r_earth;
        let yr = yr_s();
        // The escape limit is the block's own setting in force.
        let per_f_ch4 = sse_physics::run(
            "sse.atmosphere.diffusion_limited_escape",
            &[
                2.0,
                earth * p.area_rel,
                p.gravity_m_s2,
                p.upper_air_k,
                p.mean_molar_kg,
            ],
        )
        .expect("escape block")[1]
            * yr;
        let k_esc = per_f_ch4 * anoxic_weight / p.air_mol;
        let ch4_mol = ch4_flux / (1.0 / life_yr + k_esc);
        // O2 sources and sinks over the step, moles.
        // Burial competes with fire (land), photorespiration (land) and
        // aerobic decomposers (both): every factor falls as O2 rises, so the
        // source O2 depends on weakens as O2 builds (E3).
        let oxygenic = fl.by_metabolism.get("oxygenic").copied().unwrap_or(0.0);
        let land = fl
            .land_by_metabolism
            .get("oxygenic")
            .copied()
            .unwrap_or(0.0)
            .min(oxygenic);
        let (f_land, f_sea, _) = self.burial_factors(f_guess);
        let bury = |prod: f64, factor: f64| {
            block(
                "sse.redox.organic_burial",
                &[prod / 1000.0 / yr, G_PER_MOL_C / 1000.0, factor],
                &[p.burial_fraction],
            )[0] * yr
                * dt
        };
        let burial_land = bury(land, f_land);
        let burial_sea = bury(oxygenic - land, f_sea);
        let burial = burial_land + burial_sea;
        let suppressed = (bury(oxygenic, 1.0) - burial).max(0.0);
        // Hydrogen lost to space oxidises the planet: it cancels reducing
        // gases but never makes free O2 beyond them (the rest oxidises the crust).
        let (gases, metamorphic) = self.reducing_gases(fl.at_myr);
        let demand = gases * dt;
        let escape_all = k_esc * ch4_mol * dt;
        let escape = escape_all.min(demand);
        // Soil can only take back the O2 there is (E4).
        let soil_store = soil_store.max(-(self.o2_mol + burial + escape));
        let before = self.o2_mol + burial + escape + soil_store;
        // F3: the sulfur cycle over the step, at this step's O2.
        let (sulfur, pyrite_burial, pyrite_weathering) =
            self.sulfur_step(f_guess, burial_sea / dt.max(1.0), dt, before);
        let avail = before + pyrite_burial - pyrite_weathering;
        let mut l = Ledger {
            pyrite_burial,
            pyrite_weathering,
            metamorphic: metamorphic * dt,
            soil_store,
            burial,
            escape,
            escape_to_crust: escape_all - escape,
            carbon_buried: burial,
            burial_land,
            burial_suppressed: suppressed,
            ..Default::default()
        };
        let o2_mol = if avail <= demand {
            l.reductants = avail;
            l.reductant_unmet = demand - avail;
            0.0
        } else {
            // Weathering ~ sqrt(O2), taken at the step's end.
            let w = block(
                "sse.redox.oxygen_after_weathering",
                &[
                    avail - demand,
                    p.weathering_pal_mol_yr * self.weatherable_carbon() / yr,
                    dt * yr,
                    p.pal_mol,
                ],
                &[],
            );
            let (o2, weathered) = (w[0], w[1]);
            l.reductants = demand;
            l.weathering = weathered;
            o2
        };
        l.change = o2_mol - self.o2_mol;
        Trial {
            o2_mol,
            ch4_mol,
            ledger: l,
            demand,
            metamorphic,
            sulfur,
        }
    }

    /// F3: one step of the sulfur cycle at O2 fraction `f`, with marine
    /// organic burial `mocb` (mol C a year) and `o2_there` mol of O2 to draw
    /// on. Returns the sulfur after, and the O2 pyrite burial left and
    /// pyrite weathering took, mol. Sulfur is conserved exactly.
    fn sulfur_step(&self, f: f64, mocb: f64, dt: f64, o2_there: f64) -> (Option<Sulfur>, f64, f64) {
        let (Some(sp), Some(s)) = (self.p.sulfur.as_ref(), self.sulfur.as_ref()) else {
            return (None, 0.0, 0.0);
        };
        let a = self.p.area_rel;
        let rel = self.o2_rel(f);
        let (s0, p0, g0) = (sp.sulfate_mol * a, sp.pyrite_mol * a, sp.gypsum_mol * a);
        let norm = |x: f64, x0: f64| if x0 > 0.0 { x / x0 } else { 0.0 };
        // Weathering out of the rocks over the step; pyrite weathering can
        // take no more O2 than there is.
        let yr = yr_s();
        let pw = block(
            "sse.redox.pyrite_weathering",
            &[norm(s.pyrite_mol, p0), rel],
            &[sp.pyrite_weathering_mol_yr * a / yr, sp.pyrite_oxygen_power],
        )[0] * yr
            * dt;
        let pw = pw.min(s.pyrite_mol).min(o2_there.max(0.0) / sp.o2_per_s);
        let gw = (block(
            "sse.redox.gypsum_weathering",
            &[norm(s.gypsum_mol, g0)],
            &[sp.gypsum_weathering_mol_yr * a / yr],
        )[0] * yr
            * dt)
            .min(s.gypsum_mol);
        // Burial out of the sea: first-order in sulfate, taken at the step's end.
        let per = |x: f64| if s0 > 0.0 { x / s0 } else { 0.0 };
        let lp = per(block(
            "sse.redox.pyrite_burial",
            &[1.0, rel, mocb / yr],
            &[
                sp.pyrite_burial_mol_yr * a / yr,
                sp.marine_burial_mol_yr * a / yr,
                sp.least_oxygen,
            ],
        )[0] * yr);
        let lg = per(block(
            "sse.redox.gypsum_burial",
            &[1.0],
            &[sp.gypsum_burial_mol_yr * a / yr],
        )[0] * yr);
        let supply = (pw + gw) / dt.max(1.0);
        let after = block(
            "sse.redox.reservoir_step",
            &[s.sulfate_mol, supply / yr, (lp + lg) / yr, dt * yr],
            &[],
        )[0];
        let lost = (s.sulfate_mol + pw + gw - after).max(0.0);
        let mp = if lp + lg > 0.0 {
            lost * (lp / (lp + lg))
        } else {
            0.0
        };
        let next = Sulfur {
            sulfate_mol: s.sulfate_mol + pw + gw - lost,
            pyrite_mol: s.pyrite_mol - pw + mp,
            gypsum_mol: s.gypsum_mol - gw + (lost - mp),
        };
        (Some(next), sp.o2_per_s * mp, sp.o2_per_s * pw)
    }
}

/// Bisection steps for the step's oxic or anoxic state (fixed, so runs repeat).
const STATE_ITERATIONS: usize = 60;

impl Boundary for AirBox {
    fn step(&mut self, fl: &StepFluxes) -> BTreeMap<String, f64> {
        let dt = fl.dt_myr * YR_PER_MYR;
        // The chemistry over a step depends on the O2 it ends with: more O2
        // means less methane and less escape, so less O2. That makes the end
        // state a unique fixed point; find it by bisection instead of letting
        // an explicit switch flip between oxic and anoxic every step.
        let air = self.p.air_mol;
        // E4: the soil for this step, from last step's land production and
        // this step's start oxygen (explicit in O2, so the bisection below
        // sees a fixed store).
        let new_soil: Option<BTreeMap<String, crate::soil::Soil>> =
            self.p.soil.as_ref().map(|sp| {
                let r_pal = self.p.pal_mol / self.p.air_mol;
                let o2_rel = if r_pal > 0.0 {
                    self.o2_fraction() / r_pal
                } else {
                    0.0
                };
                fl.land
                    .iter()
                    .map(|r| {
                        let prev = self.soil.get(&r.key).cloned().unwrap_or_default();
                        let s = sp.step(
                            &prev,
                            &crate::soil::SoilStep {
                                dt_myr: fl.dt_myr,
                                land_area_m2: r.area_m2,
                                temperature_k: r.temperature_k.unwrap_or(sp.t_ref_k),
                                land_npp_gc_yr: r.npp_gc_yr,
                                o2_rel,
                            },
                        );
                        (r.key.clone(), s)
                    })
                    .collect()
            });
        let held: f64 = self.soil.values().map(|s| s.carbon_mol).sum();
        let store = new_soil.as_ref().map_or(0.0, |s| {
            s.values().map(|x| x.carbon_mol).sum::<f64>() - held
        });
        let hi0 = self.trial(fl, 0.0, store).o2_mol / air;
        let (mut lo, mut hi) = (0.0_f64, hi0);
        for _ in 0..STATE_ITERATIONS {
            let mid = 0.5 * (lo + hi);
            if self.trial(fl, mid, store).o2_mol / air > mid {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let t = self.trial(fl, 0.5 * (lo + hi), store);
        let l = t.ledger;
        self.o2_mol = t.o2_mol;
        self.ch4_mol = t.ch4_mol;
        self.sulfur = t.sulfur.clone();
        self.crust = self.crust_after(&l, t.metamorphic, dt);
        self.worst_residual = self.worst_residual.max(l.residual().abs());
        for (tot, v) in [
            (&mut self.totals.burial, l.burial),
            (&mut self.totals.escape, l.escape),
            (&mut self.totals.reductants, l.reductants),
            (&mut self.totals.weathering, l.weathering),
            (&mut self.totals.change, l.change),
            (&mut self.totals.reductant_unmet, l.reductant_unmet),
            (&mut self.totals.escape_to_crust, l.escape_to_crust),
            (&mut self.totals.carbon_buried, l.carbon_buried),
            (&mut self.totals.burial_land, l.burial_land),
            (&mut self.totals.burial_suppressed, l.burial_suppressed),
            (&mut self.totals.soil_store, l.soil_store),
            (&mut self.totals.pyrite_burial, l.pyrite_burial),
            (&mut self.totals.pyrite_weathering, l.pyrite_weathering),
            (&mut self.totals.metamorphic, l.metamorphic),
        ] {
            *tot += v;
        }
        // E4: the soil keeps the carbon the air could give it.
        if let (Some(mut regions), Some(sp)) = (new_soil, self.p.soil.clone()) {
            // When the air could not give all the carbon back (soil losing
            // carbon with too little O2), every region keeps the same share
            // of what it was going to lose.
            let want = store;
            if want != l.soil_store && want < 0.0 {
                let keep = 1.0 - l.soil_store / want;
                for (k, s) in regions.iter_mut() {
                    let before = self.soil.get(k).map_or(0.0, |x| x.carbon_mol);
                    if s.carbon_mol < before {
                        s.carbon_mol += (before - s.carbon_mol) * keep;
                    }
                }
            }
            for (k, s) in regions.iter_mut() {
                if let Some(r) = fl.land.iter().find(|r| &r.key == k) {
                    if r.area_m2 > 0.0 {
                        s.organic_c_kg_m2 = s.carbon_mol * 12.011 / 1000.0 / r.area_m2;
                    }
                }
            }
            let all = crate::soil::Soil::area_mean(&regions, &fl.land);
            self.co2_rel = 1.0 / all.weathering_factor;
            self.soil_series.push(crate::soil::SoilPoint {
                at_myr: fl.at_myr + fl.dt_myr,
                soil: all,
                delta_t_k: sp.temperature_change_k(self.co2_rel),
            });
            self.soil = regions;
        }
        // Land life speeds silicate weathering and draws CO2 down.
        self.co2_rel = if self.p.soil.is_some() {
            self.co2_rel
        } else if fl.on_land {
            1.0 / self.p.land_weathering_factor
        } else {
            1.0
        };
        let f = self.o2_fraction();
        let f_ch4 = self.ch4_mol / air;
        self.series.push(AirPoint {
            at_myr: fl.at_myr + fl.dt_myr,
            o2_fraction: f,
            ch4_ppm: f_ch4 * 1.0e6,
            co2_rel: self.co2_rel,
            reductant_mol_yr: t.demand / dt.max(1.0),
            burial_mol_yr: l.burial / dt.max(1.0),
            escape_mol_yr: l.escape / dt.max(1.0),
            fire_factor: self.burial_factors(f).2,
            sulfate_rel: match (&self.sulfur, &self.p.sulfur) {
                (Some(s), Some(sp)) if sp.sulfate_mol > 0.0 => {
                    s.sulfate_mol / (sp.sulfate_mol * self.p.area_rel)
                }
                _ => 0.0,
            },
            crust_fo2: match (&self.crust, &self.p.crust) {
                (Some(c), Some(cp)) => {
                    let (_, fl) = cp.iron_mol(self.p.area_rel);
                    Some(cp.fo2(if fl > 0.0 { c.lower_mol / fl } else { 0.0 }))
                }
                _ => None,
            },
            metamorphic_mol_yr: t.metamorphic,
        });
        [
            ("o2_fraction".to_string(), f),
            ("ch4_ppm".to_string(), f_ch4 * 1.0e6),
            ("co2_rel".to_string(), self.co2_rel),
        ]
        .into_iter()
        .collect()
    }
}

/// Everything a coupled run is made from: run it again from this and the
/// result is identical.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CoupledManifest {
    pub format: String,
    pub world: WorldTimeline,
    pub budget: BudgetParams,
    pub history: HistoryParams,
    pub air: AirParams,
    pub seed: String,
}

pub const MANIFEST_FORMAT: &str = "sse.life-coupled/1";

/// A world counts as oxygenated once O2 holds above 1% of the air for at
/// least 200 Myr (or to the end of the run); brief whiffs do not count.
pub const OXYGENATED_FRACTION: f64 = 0.01;
pub const SUSTAINED_MYR: f64 = 200.0;

/// Start of the first stretch at or above `level` lasting `hold` Myr, or
/// lasting to the end of the series.
pub fn sustained_rise(series: &[AirPoint], level: f64, hold: f64) -> Option<f64> {
    let mut start: Option<f64> = None;
    for p in series {
        if p.o2_fraction >= level {
            let s = *start.get_or_insert(p.at_myr);
            if p.at_myr - s >= hold {
                return Some(s);
            }
        } else {
            start = None;
        }
    }
    start
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CoupledRun {
    pub history: LifeHistory,
    pub air: AirBox,
    /// When O2 first held above 1% of the air (`sustained_rise`), Myr; none: never.
    pub oxygenated_myr: Option<f64>,
    pub manifest_hash: String,
}

/// Run life and the air box together. The world timeline's own
/// `o2_fraction` facts are overridden by the box at every step.
pub fn coupled(man: &CoupledManifest) -> Result<CoupledRun, String> {
    if man.format != MANIFEST_FORMAT {
        return Err(format!("manifest format must be {MANIFEST_FORMAT}"));
    }
    let mut air = AirBox::new(man.air.clone());
    let h = history::history_with(
        &man.world,
        &man.budget,
        &man.history,
        Seed::from_text(&man.seed),
        Some(&mut air),
    )?;
    let oxygenated_myr = sustained_rise(&air.series, OXYGENATED_FRACTION, SUSTAINED_MYR);
    Ok(CoupledRun {
        history: h,
        air,
        oxygenated_myr,
        manifest_hash: sse_core::ContentHash::of(man)
            .map_err(|e| format!("{e:?}"))?
            .hex(),
    })
}
