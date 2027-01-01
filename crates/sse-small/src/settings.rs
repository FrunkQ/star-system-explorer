//! The cited, editable numbers (`packs/base-small-bodies`, `provides.other.small_bodies`).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

fn pack() -> &'static str {
    sse_builtin::text("packs/base-small-bodies/pack.json")
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct MakeupSettings {
    pub scatter_ln: f64,
    pub differentiated_share: BTreeMap<String, f64>,
    pub layer_purity: f64,
    pub core_keeps: f64,
    /// Grain densities of metal, rock, carbon and ice, kg/m^3: read from the
    /// master data sheet (mixtures `formation-metal`, `-rock`, `-carbon`,
    /// `-water`, the same rows formation sizes its bodies by), never typed.
    #[serde(skip)]
    pub grain_density_kg_m3: [f64; 4],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct IceSettings {
    pub survives_below_k: f64,
    pub reddened_below_k: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TypeSettings {
    pub metal_min: f64,
    pub icy_min: f64,
    pub carbon_min: f64,
    pub fresh_below: f64,
    pub albedo: BTreeMap<String, f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CollisionSettings {
    pub t0_rock_myr: f64,
    pub t0_metal_myr: f64,
    pub gravity_transition_km: f64,
    pub main_belt_over_1km: f64,
    pub main_belt_a_au: [f64; 2],
    pub main_belt_e: f64,
    pub main_belt_i_deg: f64,
    pub porosity_rubble: f64,
    pub porosity_monolith: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct YorpSettings {
    pub t_myr_at_1km_1au: f64,
    pub flat_below_hours: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SpinSettings {
    pub maxwell_mean_per_day: f64,
    pub monolith_fastest_hours: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PairSettings {
    pub yorp_contact: f64,
    pub yorp_separated: f64,
    pub cold_speed_km_s: f64,
    pub cold_contact: f64,
    pub cold_separated: f64,
    pub large_moon_km: f64,
    pub large_moon_share: f64,
    pub yorp_secondary: [f64; 2],
    pub contact_secondary: [f64; 2],
    pub cold_secondary: [f64; 2],
    pub yorp_separation_primary_radii: [f64; 2],
    pub cold_separation_primary_radii: [f64; 2],
    pub moon_separation_primary_radii: [f64; 2],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FigureSettings {
    /// The largest departure from the fluid figure (1 - c/a) a body called
    /// round keeps.
    pub round_departure: f64,
    pub elongation_b_over_a: [f64; 2],
    pub flattening_c_over_b: [f64; 2],
    pub top_shape_share_of_barrier: f64,
    pub cold_lobe_c_over_a: f64,
    pub neck_overlap: f64,
    pub relief_monolith: [f64; 2],
    pub relief_rubble: [f64; 2],
}

/// What real material holds, for the designer's "what it would take"
/// (takes.rs), filled at load from the data sheet's mixtures
/// `formation-rock` and `formation-water` (fudge SB-strength-sheet).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StrengthSettings {
    pub regolith_cohesion_pa: f64,
    pub rock_tensile_pa: f64,
    pub ice_tensile_pa: f64,
    pub rock_compressive_pa: f64,
    pub ice_compressive_pa: f64,
    /// What rock and ice hold against their own weight over geological time
    /// (the sheet's `yield_strength`): sets the round size.
    pub rock_yield_pa: f64,
    pub ice_yield_pa: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WeatheringSettings {
    pub t_myr_at_1au: f64,
}

/// One ice a nucleus can lose, with its sheet values filled at load.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct VolatileSettings {
    /// The sheet's substance id (h2o, co2, co).
    pub id: String,
    /// Which of formation's solid groups it is (3 water, 4 CO2, 5 CO).
    pub group: usize,
    /// Lifetime in sunlight at 1 AU, s (scales as r^2): the sheet's
    /// `photochemistry.lifetime_1au`, filled at load.
    #[serde(skip)]
    pub lifetime_s_at_1au: f64,
    #[serde(skip)]
    pub molar_kg_mol: f64,
    #[serde(skip)]
    pub phases: serde_json::Map<String, serde_json::Value>,
    /// What it becomes when it loses an electron.
    pub ion: IonSettings,
}

/// An ion a comet's gas becomes, and how it shines.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct IonSettings {
    pub id: String,
    /// Share of the parent's molecules losing an electron each second, 1 AU from the Sun.
    pub per_s_at_1au: f64,
    /// The bands the eye sees it shine in, 1 AU from the Sun: where (nm) and how much light each gives (W).
    pub glow: Vec<[f64; 2]>,
}

/// A piece of the gas that shines before it breaks up in turn.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RadicalSettings {
    pub id: String,
    /// How many are made for each molecule of `of` given off.
    pub per_molecule: f64,
    pub of: String,
    /// How long until they are made, and how long they then last, 1 AU from the Sun, s.
    pub made_after_s: f64,
    pub lasts_s: f64,
    /// The bands it shines in, as an ion's.
    pub glow: Vec<[f64; 2]>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CometSettings {
    /// Share of the surface that sublimates (the rest is a dust mantle).
    pub active_fraction: f64,
    /// Share of the subsolar insolation a fast-turning nucleus gets on average (1/4 isothermal).
    pub insolation_share: f64,
    pub emissivity: f64,
    /// Bond albedo over geometric albedo.
    pub phase_integral: f64,
    /// Sublimation counts as activity once it takes this share of the absorbed sunlight.
    pub onset_share: f64,
    /// Insolation share for the onset: 1, the subsolar point (Cowan and A'Hearn 1979's subsolar model).
    pub onset_insolation_share: f64,
    /// Free sublimation rate of an ice under the dust mantle, as a share of the bare rate.
    pub mantle_factor: f64,
    /// How long ago the oldest dust in the tail left, days: older dust is too thinly spread to see.
    pub tail_age_days: f64,
    /// How much of a grain is holes: a comet's are fluffy.
    pub grain_porosity: f64,
    /// Its density, from the sheet's `interplanetary-dust` and its holes.
    #[serde(default)]
    pub grain_density_kg_m3: f64,
    /// Radius of the smallest grain let go, m.
    pub smallest_grain_m: f64,
    /// Geometric albedo of a grain.
    pub grain_albedo: f64,
    /// How well a grain takes up starlight's push (1: as its shadow).
    pub grain_push: f64,
    /// How long an ion goes on shining as it is swept off, 1 AU from the Sun, s.
    pub ion_lasts_s: f64,
    /// How fast the tail of ions widens, over how fast it is swept along.
    pub ion_spread: f64,
    /// Comets handed in by planets: how far either side of the planet's orbit
    /// they turn back (one sigma, as a share), and how tilted they are.
    #[serde(default)]
    pub handed_turn_spread: f64,
    #[serde(default)]
    pub handed_tilt_deg: f64,
    pub radicals: Vec<RadicalSettings>,
    pub volatiles: Vec<VolatileSettings>,
    #[serde(skip)]
    pub n_a: f64,
    #[serde(skip)]
    pub l_sun_w: f64,
    #[serde(skip)]
    pub m_sun_kg: f64,
    #[serde(skip)]
    pub au_m: f64,
    #[serde(skip)]
    pub day_s: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RecipeInput {
    pub id: String,
    pub default: f64,
    pub unit: String,
    pub kind: String,
}

/// One "Add an object" entry (owned by the editing track's Add list).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Recipe {
    pub id: String,
    pub label: String,
    pub kernel_kind: String,
    pub inputs: Vec<RecipeInput>,
    pub citation: String,
}

/// Ring structure (`rings`): one ring per world, its zones, marks and profile (ring.rs).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingStructureSettings {
    pub scale_m: f64,
    pub octaves: u32,
    pub hurst: f64,
    pub ln_amplitude: f64,
    pub tau_half: f64,
    pub range_sigmas: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingGeneratedSettings {
    pub zones_min: u64,
    pub zones_max: u64,
    pub ln_sigma: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingWaveSettings {
    pub max_amplitude: f64,
    pub edge_wave_coefficient: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingPhaseSettings {
    pub back_g: f64,
    pub forward_g: f64,
    pub surge_b0: f64,
    pub surge_width_deg: f64,
    pub dusty_below_tau: f64,
    pub clean_above_tau: f64,
    pub dust_share_clean: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingSettings {
    /// The ring's collective kinematic viscosity from grain collisions (a ring dynamics number, not a substance
    /// property, so not a sheet row).
    pub collisional_nu_m2_s: f64,
    pub resonance_f: f64,
    pub gap_per_root_mu: f64,
    pub gap_min_hill_radii: f64,
    pub edge_slack: f64,
    pub m_max: u32,
    pub min_ratio: f64,
    pub grain_radius_m: f64,
    pub grain_porosity: f64,
    /// The data sheet's id for the dark matter that dirties ring ice (a mixture with a reflectance table, or a substance with a condensed colour).
    pub contaminant: String,
    /// Size of the contaminant's grains, m (Hapke's equivalent slab: light crosses about this much of it).
    pub contaminant_grain_m: f64,
    /// Red, green and blue, nm.
    pub bands_nm: [f64; 3],
    /// The sheet's id for the ice.
    pub ice: String,
    pub fallback_tau: f64,
    pub fallback_albedo: f64,
    pub structure: RingStructureSettings,
    pub generated: RingGeneratedSettings,
    pub waves: RingWaveSettings,
    pub phase: RingPhaseSettings,
    pub samples_default: usize,
    pub samples_max: usize,
    /// Newton's G, read from the sheet.
    #[serde(skip)]
    pub g: f64,
}

/// Everything the resolve reads. Unknown keys such as `about` are ignored.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Settings {
    pub makeup: MakeupSettings,
    pub ice: IceSettings,
    pub types: TypeSettings,
    pub collisions: CollisionSettings,
    pub yorp: YorpSettings,
    pub spin: SpinSettings,
    pub pairs: PairSettings,
    pub figure: FigureSettings,
    #[serde(skip)]
    pub strength: StrengthSettings,
    pub weathering: WeatheringSettings,
    pub comet: CometSettings,
    pub rings: RingSettings,
    pub recipes: Vec<Recipe>,
    /// TX3: the system's dust (dust.rs). A stack without it makes no dust fact.
    #[serde(default)]
    pub dust: Option<crate::dust::DustSettings>,
}

impl Settings {
    /// Read from a pack manifest's JSON (`provides.other.small_bodies`).
    pub fn from_pack_json(text: &str) -> Result<Self, String> {
        Self::from_pack_json_with(text, &sse_reference::Reference::base())
    }
    /// The same, reading grain densities from a given sheet.
    pub fn from_pack_json_with(
        text: &str,
        sheet: &sse_reference::Reference,
    ) -> Result<Self, String> {
        let v: serde_json::Value = sse_core::json::value(text).map_err(|e| e.to_string())?;
        let s = v
            .pointer("/provides/other/small_bodies")
            .ok_or("no provides.other.small_bodies")?;
        Self::from_block_with(s, sheet)
    }
    /// From a `small_bodies` settings block itself (the stack's, as the
    /// physics in force holds it), reading the sheet's values from `sheet`.
    pub fn from_block_with(
        s: &serde_json::Value,
        sheet: &sse_reference::Reference,
    ) -> Result<Self, String> {
        let mut out: Settings = serde_json::from_value(s.clone()).map_err(|e| e.to_string())?;
        for (g, id) in [
            "formation-metal",
            "formation-rock",
            "formation-carbon",
            "formation-water",
        ]
        .iter()
        .enumerate()
        {
            out.makeup.grain_density_kg_m3[g] = sheet
                .row("mixtures", id)
                .and_then(|r| r.get("density"))
                .and_then(|d| d.get("v"))
                .and_then(|v| v.as_f64())
                .ok_or_else(|| format!("the sheet has no density for {id}"))?;
        }
        let dust = sheet
            .row("mixtures", "interplanetary-dust")
            .and_then(|r| r.get("density"))
            .and_then(|d| d.get("v"))
            .and_then(|v| v.as_f64())
            .ok_or("the sheet has no density for interplanetary-dust")?;
        out.comet.grain_density_kg_m3 = dust * (1.0 - out.comet.grain_porosity);
        if let Some(d) = out.dust.as_mut() {
            d.grain_density_kg_m3 = dust;
        }
        let held = |id: &str, key: &str| {
            sheet
                .row("mixtures", id)
                .and_then(|r| r.get(key))
                .and_then(|d| d.get("v"))
                .and_then(|v| v.as_f64())
                .ok_or_else(|| format!("the sheet has no {key} for {id}"))
        };
        out.strength = StrengthSettings {
            regolith_cohesion_pa: held("formation-rock", "rubble_cohesion")?,
            rock_tensile_pa: held("formation-rock", "tensile_strength")?,
            ice_tensile_pa: held("formation-water", "tensile_strength")?,
            rock_compressive_pa: held("formation-rock", "compressive_strength")?,
            ice_compressive_pa: held("formation-water", "compressive_strength")?,
            rock_yield_pa: held("formation-rock", "yield_strength")?,
            ice_yield_pa: held("formation-water", "yield_strength")?,
        };
        let c = &mut out.comet;
        let k = |id: &str| {
            sheet
                .constant(id)
                .ok_or_else(|| format!("the sheet has no constant {id}"))
        };
        c.n_a = k("N_A")?;
        c.l_sun_w = k("L_sun")?;
        c.m_sun_kg = k("M_sun")?;
        c.au_m = k("au")?;
        c.day_s = k("day")?;
        out.rings.g = k("G")?;
        for v in &mut c.volatiles {
            v.molar_kg_mol = sheet
                .molar_mass_kg_mol(&v.id)
                .ok_or_else(|| format!("the sheet has no molar mass for {}", v.id))?;
            v.lifetime_s_at_1au = sheet
                .row("substances", &v.id)
                .and_then(|r| r.get("photochemistry"))
                .and_then(|p| p.get("lifetime_1au"))
                .and_then(|l| l.get("v"))
                .and_then(|x| x.as_f64())
                .ok_or_else(|| format!("the sheet has no lifetime in sunlight for {}", v.id))?;
            v.phases = sheet
                .row("substances", &v.id)
                .and_then(|r| r.get("phases"))
                .and_then(|p| p.as_object())
                .cloned()
                .ok_or_else(|| format!("the sheet has no phases for {}", v.id))?;
        }
        Ok(out)
    }
    pub fn albedo(&self, label: &str) -> f64 {
        self.types.albedo.get(label).copied().unwrap_or(0.1)
    }
}

impl Default for Settings {
    /// The base pack's numbers.
    fn default() -> Self {
        Settings::from_pack_json(pack()).expect("base-small-bodies pack parses")
    }
}
