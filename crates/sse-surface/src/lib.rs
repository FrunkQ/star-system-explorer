//! S0: the surface envelope (surface design sections 1, 2.1 and 6).
//!
//! Every world gets a [`SurfaceEnvelope`]: what kind of surface it has, its
//! reference radius and gravity, and its tectonic regime at every date, with
//! a dated, explained event for each change. The regime rules are pack data
//! (`packs/base-surface`): tried in order, the first whose conditions hold
//! names the regime. Inputs are the world's own physics: radiogenic heat flow
//! from the base-physics `planet-heat` flow at each date, tidal heating,
//! surface temperature from the ageing star, water, envelope and composition.
//!
//! [`sketch`] gives the cheap regime globe that unexamined and scanned worlds
//! show (section 1, "Survey and disclosure"): statistically of its kind, not a
//! history run. The full atlas (S1) and plate history (S2) replace it on
//! surveyed worlds.

pub mod air_above;
pub mod air_mass;
pub mod atlas;
pub mod built;
pub mod caves;
pub mod climate;
pub mod climate_map;
pub mod composition;
pub mod core;
pub mod cover;
pub mod creep;
pub mod dam;
pub mod detail;
pub mod eruption;
pub mod faults;
pub mod flood;
pub mod frames;
pub mod fresh_ice;
pub mod frozen_air;
pub mod giant_field;
pub mod great_eruptions;
pub mod ground;
pub mod ice_ground;
pub mod ice_hops;
pub mod impacts;
pub mod kept;
pub mod landforms;
mod laws;
pub mod magnetism;
pub mod measured;
pub mod named;
pub mod ocean_cover;
pub mod outer_dust;
pub mod place_hash;
pub mod plates;
pub mod plumes;
pub mod profiles;
pub mod rain;
pub mod rays;
pub mod regimes;
pub mod rocks;
pub mod scenario;
mod sea_by_place;
pub mod site;
pub mod sketch;
pub mod solids;
pub mod stains;
pub mod starlight;
pub mod streaks;
pub mod survey;
pub mod tide_cracks;
pub mod top_layer;
pub mod tubes;
pub mod vents;
pub mod wear;
pub mod weathering;

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::Address;
use sse_formation::early::{Envelope, WorldStart};
use sse_formation::hurley::Fits;
use sse_formation::pipeline;
use sse_formation::LifeLine;
use std::collections::BTreeMap;

pub use sketch::{sketch, Sketch, SurveyState};

pub const SURFACE_VERSION: &str = "surface-envelope-v1";

const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
const R_EARTH_M: f64 = sse_core::sheet::R_EARTH_MEAN;
const M_SUN_KG: f64 = sse_core::sheet::M_SUN;
const AU_M: f64 = sse_core::sheet::AU;
const G: f64 = sse_core::sheet::G;
const GYR_S: f64 = 1e9 * sse_core::sheet::YR_JULIAN;

// ---------------------------------------------------------------- settings

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Range {
    #[serde(default)]
    pub min: Option<f64>,
    #[serde(default)]
    pub max: Option<f64>,
}

impl Range {
    fn holds(&self, v: f64) -> bool {
        self.min.is_none_or(|lo| v >= lo) && self.max.is_none_or(|hi| v < hi)
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Rule {
    pub regime: String,
    pub when: BTreeMap<String, Range>,
    pub because: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RegimeDef {
    pub label: String,
    /// What the outermost solid or liquid layer is: solid, ice-shell, ocean,
    /// lava, cloud-deck or small-body.
    pub kind: String,
    /// Which sketch grammar draws it.
    pub style: String,
    pub relief_m: f64,
    pub albedo: [f64; 2],
    #[serde(default)]
    pub land_fraction: Option<f64>,
    /// Research is divided: the regimes a GM can choose between (first is the default).
    #[serde(default)]
    pub dial: Vec<String>,
    #[serde(default)]
    pub speculative: bool,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Tide {
    /// A world's first spin where nothing says it, hours (the locking time
    /// starts from it).
    pub spin_hours: f64,
    /// A giant's fluid envelope's k2/Q, where nothing measured it (Jupiter's,
    /// Lainey et al. 2009): a giant's tide is not its rock's.
    pub giant_k2_over_q: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SurfaceSettings {
    pub epoch_step_gyr: f64,
    pub bisect_steps: u32,
    pub q_crit_w_m2: f64,
    pub albedo_default: f64,
    pub tide: Tide,
    pub atlas: atlas::AtlasSettings,
    pub plates: plates::PlateSettings,
    pub wear: wear::WearSettings,
    /// RV1 river valleys (none cut where a stack says nothing of them).
    #[serde(default)]
    pub valleys: atlas::valleys::ValleySettings,
    /// Downslope creep rates (sheet references), read by crater fading and slope wear.
    pub creep: creep::CreepRates,
    pub impacts: impacts::ImpactSettings,
    pub regime_features: regimes::RegimeSettings,
    pub cover: cover::CoverSettings,
    pub features: named::FeatureSettings,
    /// S14a lava tubes (the base pack's values are the defaults).
    #[serde(default)]
    pub tubes: tubes::TubeSettings,
    #[serde(default)]
    pub caves: caves::CaveSettings,
    #[serde(default)]
    pub core: core::CoreSettings,
    /// PQ6b: the data sheet rows each bare ground material reads, airless
    /// and under air (`ice_ground::GroundRows`).
    #[serde(default)]
    pub ground: ice_ground::GroundRows,
    /// PQ10a: the top layer of icy ground (empty: PQ12's two-material lag).
    #[serde(default)]
    pub top_layer: top_layer::TopLayerSettings,
    /// L5: active volcanic vents and their plumes (`vents.rs`); none when
    /// the stack has no `vents` block.
    #[serde(default = "vents::VentSettings::off")]
    pub vents: vents::VentSettings,
    pub rules: Vec<Rule>,
    pub regimes: BTreeMap<String, RegimeDef>,
    /// The one climate wear and cover read (W7a): the climate pack in the
    /// same stack, or the base climate pack.
    #[serde(skip, default = "sse_climate::base_settings")]
    pub climate: sse_climate::ClimateSettings,
}

/// The surface settings a world's envelope may read, and only those (KR2,
/// speed audit item 5): the envelope's record in the kept-results store is
/// this view and the body, so a run that changes only the atlas or the
/// plates (the quick Orbit survey) shares the full survey's envelope. The
/// envelope's sums take this view, never the whole settings, so the compiler
/// keeps the record honest: a new read must be added here, and so to the key.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct EnvelopeSettings<'a> {
    pub epoch_step_gyr: f64,
    pub bisect_steps: u32,
    pub q_crit_w_m2: f64,
    pub albedo_default: f64,
    pub tide: &'a Tide,
    pub core: &'a core::CoreSettings,
    pub rules: &'a [Rule],
    pub regimes: &'a BTreeMap<String, RegimeDef>,
}

impl SurfaceSettings {
    /// The part of these settings a world's envelope reads.
    pub fn envelope_settings(&self) -> EnvelopeSettings<'_> {
        EnvelopeSettings {
            epoch_step_gyr: self.epoch_step_gyr,
            bisect_steps: self.bisect_steps,
            q_crit_w_m2: self.q_crit_w_m2,
            albedo_default: self.albedo_default,
            tide: &self.tide,
            core: &self.core,
            rules: &self.rules,
            regimes: &self.regimes,
        }
    }
    /// The last pack in the stack that provides `surface` wins.
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("surface"))
            .ok_or("no pack provides surface settings")?;
        let mut s: SurfaceSettings = sse_reference::refs::with_sheet(stack, v)
            .and_then(|j| serde_json::from_value(j).map_err(|e| e.to_string()))
            .map_err(|e| format!("surface settings: {e}"))?;
        s.climate = sse_climate::ClimateSettings::from_packs(stack)?;
        for r in &s.rules {
            if !s.regimes.contains_key(&r.regime) {
                return Err(format!("rule names unknown regime {}", r.regime));
            }
            for q in r.when.keys() {
                if !QUANTITIES.contains(&q.as_str()) {
                    return Err(format!("rule for {} reads unknown quantity {q}", r.regime));
                }
            }
        }
        for (id, d) in &s.regimes {
            for alt in &d.dial {
                if !s.regimes.contains_key(alt) {
                    return Err(format!("regime {id} dials to unknown regime {alt}"));
                }
            }
        }
        s.cover.check()?;
        if s.rules.last().is_none_or(|r| !r.when.is_empty()) {
            return Err("the last rule must have no conditions (the fallback)".into());
        }
        Ok(s)
    }
}

/// SD3: surface settings through the settings door (key `surface`, floor
/// base-surface; the climate inside from `climate`, floor base-climate).
impl sse_physics::Settings for SurfaceSettings {
    const KEY: &'static str = "surface";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        SurfaceSettings::from_packs(stack)
    }
}

/// The surface settings in force (the settings door): the stack's
/// `surface` block, base-surface's where it carries none; the built-in
/// settings outside a call. Parsed once per physics. Compiled code reads
/// these; `scenario::settings()` is the built-in pack's, for tests and goldens.
pub fn settings() -> std::sync::Arc<SurfaceSettings> {
    sse_physics::read::<SurfaceSettings>()
}

/// The quantities a rule may test, all evaluated at one date.
pub const QUANTITIES: [&str; 17] = [
    "deep_envelope",
    "molten",
    "t_surface_k",
    "radius_km",
    "pressure_bar",
    "water_fraction",
    "oceans",
    "heat_flow_w_m2",
    "q_ratio",
    "c_o",
    "mass_earth",
    "locked",
    "age_gyr",
    "tidal_w_m2",
    "round_ratio",
    "shell_activity",
    "shell_renewal",
];

// ---------------------------------------------------------------- bodies

/// Where the surface temperature comes from.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "from", rename_all = "kebab-case")]
pub enum Climate {
    /// A measured or authored value (fixtures, moons of giants). With
    /// `then`, the value is today's and earlier dates follow the host star's
    /// light: T = T_now (L / L_now)^(1/4), the air's warming held at today's
    /// share (the faint young Sun shows as the paradox it is).
    Fixed {
        t_surface_k: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        then: Option<Anchor>,
    },
    /// Equilibrium temperature under the ageing host star, warmed by the
    /// world's own air (BE6b: the grey greenhouse of its pressure).
    Star {
        life: Box<LifeLine>,
        z: f64,
        a_au: f64,
        albedo: f64,
        /// Myr after the star's birth that the world formed.
        formed_myr: f64,
        /// How bright its star is stated to be, over what its life line gives
        /// at the date it was stated: 1 for a star with its line's own light.
        #[serde(default = "own_light", skip_serializing_if = "is_own_light")]
        brightness: f64,
        /// B1b: every other luminous body lighting this world (companion
        /// stars, a glowing host giant), each with its own life line.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        others: Vec<OtherLight>,
    },
}

fn own_light() -> f64 {
    1.0
}

fn is_own_light(x: &f64) -> bool {
    *x == 1.0
}

/// The host star a measured temperature was measured under.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Anchor {
    pub life: Box<LifeLine>,
    pub z: f64,
    /// Myr after the star's birth that the world formed.
    pub formed_myr: f64,
    /// The star's age when the temperature was measured, Myr.
    pub measured_myr: f64,
    /// CS1: the star's luminosity when measured, solar luminosities, from its
    /// own catalogued radius and temperature (4πR²σT⁴). The life line gives
    /// how it changes; this gives how bright it is.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub luminosity_lsun: Option<f64>,
    /// How far from the star the world was when it was measured, over how far
    /// it is now; none where its orbit has not changed since.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub was_nearer: Option<f64>,
}

/// Another body's light on a world.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct OtherLight {
    /// Which star it is, for what is built round it; not carried with the world.
    #[serde(skip)]
    pub star: String,
    pub life: Box<LifeLine>,
    /// Orbit-averaged distance, AU: √(a_companion² + a_world²) for a world and
    /// a companion on unrelated circular orbits (the mean of d²).
    pub d_au: f64,
    /// As [`Climate::Star`]'s: how bright it is stated to be, over its life line's own.
    #[serde(default = "own_light", skip_serializing_if = "is_own_light")]
    pub brightness: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Orbit {
    pub a_au: f64,
    pub e: f64,
    /// Mass of what it orbits, solar masses.
    pub host_msun: f64,
    /// Longitude of pericentre, node and inclination to the system's plane,
    /// degrees, where formation drew them (it judged the orbits' secular
    /// change by them; the climate's orbit track reads the same ones).
    #[serde(default)]
    pub angles: Option<[f64; 3]>,
}

/// One world, as the surface envelope sees it. Every world in a universe,
/// grown or catalogued, is built from its facts by the kernel's one builder
/// (`adopt::bodies_from_facts`, BV3); fixtures fill it directly. It is sent
/// to worker kernels as it is written out: see [`SurfaceEnvelope`].
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Body {
    pub address: Address,
    pub label: String,
    pub mass_earth: f64,
    /// Solid radius, Earth radii.
    pub radius_earth: f64,
    pub core_mass_fraction: f64,
    #[serde(default)]
    pub water_fraction: f64,
    /// Surface liquid, in Earth oceans by volume.
    #[serde(default)]
    pub oceans: f64,
    /// The sea's liquid as stated (`sea.liquid`, a sheet substance id such as
    /// `ch4`); none: water.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sea_liquid: Option<String>,
    /// What is dissolved in the sea as stated (`sea.dissolved.<solute>`, share
    /// of the liquid's mass); empty with no `sea_liquid`: the climate pack's
    /// default for water.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub sea_dissolved: BTreeMap<String, f64>,
    /// AG1: its air's gases by share of molecules, as its record holds them
    /// (`atmosphere.composition.<gas>`); empty when nothing says.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub air: BTreeMap<String, f64>,
    /// A gas envelope deep enough that there is no reachable solid surface:
    /// the one rule on the body view (`sse_core::body::deep_envelope`), read
    /// off the world's row when it is built. Every fork on "is it a giant"
    /// reads this, never a regime label.
    #[serde(default)]
    pub deep_envelope: bool,
    #[serde(default)]
    pub pressure_bar: f64,
    #[serde(default = "solar_c_o")]
    pub c_o: f64,
    #[serde(default = "one")]
    pub k40_rel: f64,
    #[serde(default = "one")]
    pub r_process_rel: f64,
    /// Age now, Gyr since the world formed.
    pub age_gyr: f64,
    /// Magma ocean solidified, Myr after the world formed.
    #[serde(default)]
    pub magma_end_myr: f64,
    /// Water left in the mantle when its magma ocean froze, kg (formation's
    /// `interior.mantle_water`, HF7.0b). Absent for a world from facts: the
    /// thermal history then works it out from its bulk water (HF7.1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mantle_water_kg: Option<f64>,
    /// The largest share of the world's mass one merger brought (formation's
    /// `early.giant_impact_share`, or a catalogued world's known impact):
    /// a giant impact melts the mantle and heats the core (HF7.2). Absent
    /// when none is recorded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub giant_impact_share: Option<f64>,
    pub climate: Climate,
    /// Tidal heat flow, W/m², when known (moons); otherwise computed from the orbit.
    #[serde(default)]
    pub tidal_w_m2: Option<f64>,
    /// A lone moon's rounding time, Gyr (HF6.2): nothing holds its orbit
    /// stretched, so `orbit.e` is its birth stretch and its own tidal heat
    /// dies away as exp(−2t/τ) (block `sse.tides.rounded_heat`). Absent for
    /// a moon held in step, one whose stretch was measured, and one whose
    /// heat is given.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tidal_rounding_gyr: Option<f64>,
    /// HF4c.2: the share of the given tidal heat known to be made in the
    /// rock, 0 to 1. Absent, a world with an ocean under its ice makes it in
    /// the shell, which the stiff rock beneath hardly follows; a world whose
    /// rock is itself soft makes it there, as Enceladus's porous core
    /// (Choblet et al. 2017, Nature Astronomy 1, 841,
    /// doi:10.1038/s41550-017-0289-8), which the response does not model.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tidal_rock_share: Option<f64>,
    #[serde(default)]
    pub orbit: Option<Orbit>,
    /// Spin-orbit locked; read from its turn and the tides when not given.
    #[serde(default)]
    pub locked: Option<bool>,
    /// Past tidal heating beyond today's (a resonance passage, the years
    /// after a capture): extra heat flow over spans of the world's life.
    /// Imports and packs give it; formation fills it when F makes captures.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tidal_history: Vec<TidalSpan>,
    /// Sidereal spin, hours; negative spins backwards (W7a's signed spin).
    /// Formation's settled spin or an import's value; the climate's default
    /// when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spin_hours: Option<f64>,
    /// Axial tilt, degrees.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub obliquity_deg: Option<f64>,
    /// Where spin and tilt come from: "formation", "authored (V3)" or
    /// "authored" (ruling 5: V3 values keep their mark).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spin_source: Option<String>,
    /// Somebody set this day by hand, so it is the world's day whatever its
    /// tides would have done ([`keeps_one_face`]).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub spin_held: bool,
    /// Which pole its hidden sea jets from, where somebody has seen (1 the
    /// north, -1 the south); none: a draw.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jets_pole: Option<f64>,
    /// Light elements in the core (S, O, Si, C, H), mass fraction (MF1); the
    /// core settings' default when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub core_light_fraction: Option<f64>,
    /// What the body is made of, mass shares (`makeup.*` facts, as
    /// placement writes them), when known (MP8b).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub makeup: Option<Makeup>,
    /// Nothing typed says what the world is made of (a catalogued moon with
    /// only its mass and radius), so its ice is read off its density
    /// ([`ice_ground::water_share`]). False when formation or a typed makeup
    /// set `water_fraction`, even to 0.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub water_from_density: bool,
    /// Distance from its star, AU, for a world that goes round a planet (a
    /// moon), whose own `orbit` is round the planet: the climate's sunlight
    /// is read at this distance (HV2c). None when `orbit` is round the star.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub star_au: Option<f64>,
    /// CS1: the eccentricity of the planet's orbit round the star, for a
    /// moon (its `orbit.e` is round the planet). None when `orbit` is round
    /// the star.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub star_e: Option<f64>,
    /// IC2: where the closest approach to its star falls in its seasons, the
    /// solar longitude at perihelion (degrees from its northern spring
    /// equinox), from the orbit that makes its year and its own spin axis as
    /// the kernel places them. None when no orbit places it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub perihelion_ls_deg: Option<f64>,
    /// CS1: the world's own Bond albedo, measured or typed (a catalogue's
    /// `body.albedo`). The climate reads it before any estimate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bond_albedo: Option<f64>,
    /// TC1: the share of a giant's mass that is not hydrogen and helium as it formed (formation's ledger, or its
    /// typed makeup); none when not known, and the mass-metallicity relation stands in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heavy_share: Option<f64>,
    /// TC1: its star's share of heavy elements by mass (`star.metallicity_z`); none: the Sun's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub star_z: Option<f64>,
    /// GH1: the heat welling up from inside a giant now, W/m² over its
    /// sphere, where it was measured (a catalogue's
    /// `interior.heat_flow`). None: a giant's is worked out from
    /// its mass and age (`giant_field::own_heat_w_m2`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub own_heat_w_m2: Option<f64>,
    /// SH1: the bodies and rings that pass between the world and its star
    /// (its planet, its own moons, its rings), which its climate's sunlight
    /// is shaded by.
    #[serde(default, skip_serializing_if = "sse_climate::shade::Shade::is_empty")]
    pub shade: sse_climate::shade::Shade,
    /// MG1: sunshades and mirrors people have put at the world, and what each
    /// does to its starlight, worked out by the kernel from their size and
    /// place.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub built: Vec<built::BuiltLight>,
    /// HF6.1: what the moon's host and its partners in step can pay for its
    /// tidal heat, worked out by the kernel from the whole system. Published
    /// beside the heat the moon makes; nothing reads it for physics yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tide_orbit: Option<TideOrbit>,
}

impl Body {
    /// Its age today, thousand million years: the date all else about it is of.
    pub fn now(&self) -> f64 {
        self.age_gyr
    }
}

impl Body {
    /// AG1: how warm its air keeps its ground, K, over the `bare_k` it would
    /// have with none in `light_w_m2` of light: by its own gases where its record holds them
    /// ([`sse_air::ground_k`]), else by the weight of its air alone.
    pub fn under_its_air_k(&self, bare_k: f64, light_w_m2: f64) -> f64 {
        let pa = self.pressure_bar * 1e5;
        if self.air.is_empty() || self.deep_envelope {
            return sse_physics::warmth::under_air_k(bare_k, pa);
        }
        let r = self.radius_earth * R_EARTH_M;
        let of = |id| sse_physics::constant_or_shipped(id).unwrap_or(0.0);
        let mass_kg = self.mass_earth * of("M_earth");
        let gravity = of("G") * mass_kg / (r * r);
        let boils_in = sse_air::boils_in(light_w_m2, mass_kg);
        let sea = (self.oceans > 0.0).then(|| self.sea_liquid.as_deref().unwrap_or("h2o"));
        sse_air::ground_k(bare_k, pa, gravity, &self.air, sea, boils_in)
            .unwrap_or_else(|_| sse_physics::warmth::under_air_k(bare_k, pa))
    }

    /// The infrared optical depth its air amounts to: the one grey air that
    /// keeps the ground as warm as [`Self::under_its_air_k`] says.
    pub fn infrared_depth(&self, bare_k: f64, light_w_m2: f64) -> f64 {
        let by_weight = sse_physics::warmth::optical_depth(self.pressure_bar * 1e5);
        if self.air.is_empty() || self.deep_envelope || by_weight <= 0.0 || bare_k <= 0.0 {
            return by_weight;
        }
        sse_physics::warmth::depth_for_k(bare_k, self.under_its_air_k(bare_k, light_w_m2))
            .unwrap_or(by_weight)
    }
}

/// HF6.1 (tidal orbits design sections 3.1 to 3.6): a moon's tide budget.
/// The host's tide pushes the moon outward (block `sse.tides.host_torque`, or
/// `sse.tides.resonance_locking_torque` for a giant with no measured
/// response); moons held in step share the heat their host's spin pays for
/// (`sse.tides.locked_set_heat`); a moon's own heat rounds off its orbit
/// (`sse.tides.eccentricity_damping`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TideOrbit {
    /// How the host's response was found: "measured" (a catalogued k2/Q),
    /// "resonance locking" (a giant with none) or "own make-up" (its own
    /// k2/Q, `own_tide`, for any other host).
    pub host_response: String,
    /// The host's tide on the moon's orbit, N m: outward when positive.
    pub torque_n_m: f64,
    /// Time for the moon (with its set, if held in step) to drift its own
    /// distance, a / (da/dt), Gyr: negative when it falls inward.
    pub drift_time_gyr: Option<f64>,
    /// The moons it is held in step with: period ratios near a whole-number
    /// ratio (a label read off the orbits, never a stored fact).
    pub in_step_with: Vec<Address>,
    /// The heat its whole set must shed to stay in step, W (0 alone).
    pub set_heat_w: f64,
    /// Its share of that heat, by its own heating against its partners', W:
    /// the most its host can keep feeding it.
    pub host_feed_w: f64,
    /// The most heat the host's spin can pay for, W, by the host's own
    /// response (`sse.tides.host_power_ceiling`): a moon making more than
    /// this is spending its orbit, and cools as it rounds off. Absent for a
    /// moon going backwards and for a giant held by resonance locking, whose
    /// push is not a fixed response.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub host_ceiling_w: Option<f64>,
    /// The heat its own tides make now, W (its measured heat where known).
    pub heat_w: f64,
    /// The heat the model's own tides make at its orbit, W (the pack's shared
    /// response), shown beside a measured heat.
    pub model_heat_w: f64,
    /// Time for its orbit to round off by a factor e at that heat, if nothing
    /// held it, Gyr.
    pub rounding_time_gyr: Option<f64>,
    /// A lone moon's stretch now, rounded off from its birth stretch over its
    /// age (HF6.2). Absent for a moon held in step, one whose stretch was
    /// measured, and one whose heat is given.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eccentricity_now: Option<f64>,
}

/// A body's makeup as mass shares of the whole (`makeup.metal`, `rock`,
/// `carbon`, `ice`, `gas`); missing shares read 0.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Makeup {
    #[serde(default)]
    pub metal: f64,
    #[serde(default)]
    pub rock: f64,
    #[serde(default)]
    pub carbon: f64,
    #[serde(default)]
    pub ice: f64,
    #[serde(default)]
    pub gas: f64,
}

/// Extra tidal heat flow over a span of a world's life.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TidalSpan {
    /// Gyr since the world formed.
    pub from_gyr: f64,
    pub to_gyr: f64,
    pub w_m2: f64,
    /// Where the span comes from (a paper, an import, an authored story).
    #[serde(default)]
    pub source: String,
}

impl TidalSpan {
    /// Extra heat between two dates, s since the world formed.
    pub fn between(from: f64, to: f64, w_m2: f64) -> TidalSpan {
        TidalSpan {
            from_gyr: from / GYR_S,
            to_gyr: to / GYR_S,
            w_m2,
            source: String::new(),
        }
    }

    /// When it began and ended, as it is written.
    fn ends(&self) -> [f64; 2] {
        [self.from_gyr, self.to_gyr]
    }
}

fn solar_c_o() -> f64 {
    0.55
}
fn one() -> f64 {
    1.0
}

// ---------------------------------------------------------------- output

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RegimeSpan {
    pub regime: String,
    /// Gyr since the world formed.
    pub from_gyr: f64,
    pub to_gyr: f64,
    /// Heat flow at the span's start and end, W/m² (radiogenic plus tidal).
    pub heat_flow_w_m2: [f64; 2],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RegimeEvent {
    pub t_gyr: f64,
    pub subject: Address,
    pub from: String,
    pub to: String,
    /// Why, in a sentence: the new rule's reason and the quantity that crossed.
    pub cause: String,
}

/// What kind of surface a world has, over its life.
///
/// It comes back from a worker kernel as it is written out, and one that
/// lost a field on the way is refused and worked out a second time. A field
/// marked `serde(skip)` here therefore goes into `whole_envelope` in
/// sse-kernel's `pool.rs` as well. On [`Body`], `SurveyOptions` or a `Tile`
/// one would keep that world's work off the workers altogether (DL14).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SurfaceEnvelope {
    pub address: Address,
    pub label: String,
    /// Outermost layer now (solid, ice-shell, ocean, lava, cloud-deck, small-body).
    pub kind: String,
    pub reference_radius_m: f64,
    pub gravity_m_s2: f64,
    pub regime_now: String,
    pub regime_label: String,
    /// Regimes a GM may choose between where research is divided (empty if not).
    pub dial: Vec<String>,
    pub speculative: bool,
    pub source: String,
    pub locked: bool,
    /// How long tides take to turn one face of it to what it orbits, seconds,
    /// where a day set by hand is kept instead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held_from_lock_s: Option<f64>,
    pub tidal_w_m2: f64,
    pub t_surface_now_k: f64,
    pub timeline: Vec<RegimeSpan>,
    pub events: Vec<RegimeEvent>,
    /// MF1: the core's heat history and its dynamo (None: no iron core, or
    /// no solid interior).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub core: Option<core::CoreHistory>,
    /// HF6.1: the moon's tide budget, as the kernel worked it out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tide_orbit: Option<TideOrbit>,
    /// How far its ground typically stands from a ball in lumps left from how
    /// it formed, metres ([`lumps_m`]): worked out again with the envelope,
    /// so not written out.
    #[serde(skip)]
    pub lumps_m: f64,
}

// ---------------------------------------------------------------- physics

/// BE6f: a world's moment of inertia factor I/(M R²): its iron core
/// squeezed by its weight inside a uniform mantle
/// (`sse.interior.inertia_two_layer`), a giant as an n = 1 polytrope less
/// its heavy-element core (`sse.interior.inertia_giant`, its heavy share
/// from its star's metals by the mass-metallicity relation).
pub fn moment_factor(s: &core::CoreSettings, b: &Body) -> f64 {
    let mass = b.mass_earth * M_EARTH_KG;
    let r = b.radius_earth * R_EARTH_M;
    let run = |id: &str, x: &[f64]| {
        sse_physics::run(id, x)
            .ok()
            .and_then(|o| o.first().copied())
            .filter(|c| c.is_finite())
            .unwrap_or(0.0)
    };
    if b.deep_envelope {
        let z = match &b.climate {
            Climate::Star { z, .. } => *z,
            Climate::Fixed { then: Some(an), .. } => an.z,
            Climate::Fixed { then: None, .. } => sse_formation::hurley::Z_SUN,
        };
        let share = run("sse.composition.heavy_element_share", &[z, mass]);
        return run("sse.interior.inertia_giant", &[share]);
    }
    let rc = core::core_size(s, b).map_or(0.0, |c| c.rc);
    run(
        "sse.interior.inertia_two_layer",
        &[b.core_mass_fraction, rc, r],
    )
}

/// BE6f: a world's own k2/Q for a tide of frequency `omega` rad/s: its
/// mantle rock's rigidity and creep at the rock's reference viscosity
/// (`sse.tides.andrade_response`); a giant (`deep`) takes the pack's giant
/// response. The core history refines it step by step as the mantle warms
/// and cools; this is the response before any history, and for worlds with
/// none.
pub fn k2_over_q(t: &Tide, mass_kg: f64, radius_m: f64, deep: bool, omega: f64) -> f64 {
    if deep {
        return t.giant_k2_over_q;
    }
    if radius_m <= 0.0 || mass_kg <= 0.0 || omega <= 0.0 {
        return 0.0;
    }
    let rock = core::Rock::in_force();
    let r = radius_m;
    let rho = mass_kg / (4.0 / 3.0 * m::PI * r * r * r);
    let g = G * mass_kg / (r * r);
    sse_physics::run(
        "sse.tides.andrade_response",
        &[
            rock.rigidity,
            rock.eta_ref,
            rho,
            g,
            r,
            omega,
            rock.andrade_exponent,
        ],
    )
    .ok()
    .and_then(|o| o.first().copied())
    .filter(|x| x.is_finite())
    .map_or(0.0, |x| x.max(0.0))
}

/// A world's own tidal make-up for a tide of frequency `omega` rad/s:
/// (moment of inertia factor, k2/Q).
pub fn own_tide(s: &EnvelopeSettings<'_>, b: &Body, omega: f64) -> (f64, f64) {
    (
        moment_factor(s.core, b),
        k2_over_q(
            s.tide,
            b.mass_earth * M_EARTH_KG,
            b.radius_earth * R_EARTH_M,
            b.deep_envelope,
            omega,
        ),
    )
}

/// A world's first spin, rad/s: the pack's (its day now may already be
/// the tide's work).
fn first_spin(t: &Tide) -> f64 {
    m::TAU / (t.spin_hours * 3600.0)
}

/// Despinning time, seconds (block `sse.tides.locking_time`, Gladman et al.
/// 1996 eq. 9), with the world's own moment factor and k2/Q at its first
/// spin.
fn lock_time_s(s: &EnvelopeSettings<'_>, b: &Body, o: &Orbit) -> f64 {
    let mp = b.mass_earth * M_EARTH_KG;
    let r = b.radius_earth * R_EARTH_M;
    let mh = o.host_msun * M_SUN_KG;
    let a = o.a_au * AU_M;
    let w = first_spin(s.tide);
    let (c, kq) = own_tide(s, b, w);
    sse_physics::run("sse.tides.locking_time", &[w, a, mp, r, mh, c, kq])
        .ok()
        .and_then(|o| o.first().copied())
        .unwrap_or(f64::INFINITY)
}

/// [`lock_time_s`] in Gyr.
pub fn lock_time_gyr(s: &EnvelopeSettings<'_>, b: &Body, o: &Orbit) -> f64 {
    lock_time_s(s, b, o) / GYR_S
}

/// How near once an orbit a known turn must be to be the same turn: a measured
/// day and a period from masses and distance agree to well under this for the
/// Moon (0.14 %), and Venus (7.5 % off) does not keep one face.
const SAME_TURN: f64 = 0.02;
/// How near a resonance a known turn must be to be held in it, as a share of
/// it. Mercury is within 0.01 % of three turns in two orbits.
const HELD_TURN: f64 = 0.005;

/// How many times a world turns in one orbit.
fn turns_an_orbit(spin_hours: f64, a_au: f64, host_msun: f64, mass_earth: f64) -> f64 {
    starlight::period_days(a_au, host_msun, mass_earth).0 * 24.0 / spin_hours.abs()
}

/// Whether a day is the orbit's own length, so one face stays toward the
/// host: the record shows the lock, however long the tides would take.
pub fn day_is_its_orbit(spin_hours: f64, a_au: f64, host_msun: f64, mass_earth: f64) -> bool {
    (turns_an_orbit(spin_hours, a_au, host_msun, mass_earth) - 1.0).abs() < SAME_TURN
}

/// Whether a world keeps one face to what it orbits: the one answer the
/// climate, the ground, the pictures and the `spin.host_locked` fact read.
/// Turning once an orbit, it does. Held by a stretched orbit in a higher
/// resonance (three turns in two orbits, up to three in one), it does not,
/// however long the tides have had: Goldreich and Peale 1966, AJ 71, 425,
/// doi:10.1086/109947, and Mercury. Else the time the tides take says. A turn
/// that is neither may be older than the orbit (the day a formed world was
/// born with, a world since moved inward), so it does not outvote the tides,
/// unless somebody set it by hand: then it is the day, and
/// [`SurfaceEnvelope::held_from_lock_s`] says how soon the tides would end it.
pub fn keeps_one_face(s: &EnvelopeSettings<'_>, b: &Body, o: &Orbit) -> bool {
    if let Some(h) = b.spin_hours.filter(|h| *h != 0.0) {
        let turns = turns_an_orbit(h, o.a_au, o.host_msun, b.mass_earth);
        let near = |n: f64, within: f64| (turns - n).abs() < within * n;
        if near(1.0, SAME_TURN) {
            return true;
        }
        if o.e > 0.0 && [1.5, 2.0, 2.5, 3.0].iter().any(|n| near(*n, HELD_TURN)) {
            return false;
        }
        if b.spin_held {
            return false;
        }
    }
    lock_time_gyr(s, b, o) < b.age_gyr
}

/// Eccentricity tidal heating, W/m² of surface (Peale and Cassen form,
/// synchronous rotation).
/// A lone moon's own tidal heat at `t_gyr` from its heat on its birth orbit
/// and its rounding time `tau_gyr` (block `sse.tides.rounded_heat`, HF6.2).
pub fn rounded_heat(birth: f64, t_gyr: f64, tau_gyr: f64) -> f64 {
    sse_physics::run("sse.tides.rounded_heat", &[birth, t_gyr.max(0.0), tau_gyr])
        .ok()
        .and_then(|o| o.first().copied())
        .unwrap_or(birth)
}

/// The heat a world's orbit makes in it as it flexes, for a response
/// `k2_over_q`, W/m² of surface: the flow that starts when a world's facts
/// are worked out and publishes its tidal power (CT4b, shipped:
/// `sse.base.moon-tides`, whose own start says which orbits it serves).
/// Zero where it does not start. `thing` is the world's address, or empty
/// where `k2_over_q` is not its own.
fn tidal_flux_for(b: &Body, o: &Orbit, k2_over_q: f64, thing: &str) -> f64 {
    use sse_physics::starts;
    let r = b.radius_earth * R_EARTH_M;
    let ins = BTreeMap::from(
        [
            ("host_mass", o.host_msun * M_SUN_KG),
            ("mass", b.mass_earth * M_EARTH_KG),
            ("radius", r),
            ("semi_major_axis", o.a_au * AU_M),
            ("eccentricity", o.e),
            ("k2_over_q", k2_over_q),
        ]
        .map(|(k, v)| (k.to_string(), v)),
    );
    starts::base(
        "sse-surface.tides",
        starts::WORLD_RESOLVED,
        starts::TIDAL_POWER,
    )
    .run(&ins, &[], thing)
    .ok()
    .and_then(|ran| ran.published(starts::TIDAL_POWER))
    .filter(|p| p.is_finite())
    .map_or(0.0, |p| p / (4.0 * m::PI * r * r))
}

/// Eccentricity tidal heating with the world's own k2/Q at its orbit's
/// rate (a locked moon is flexed once an orbit), W/m² of surface.
pub fn tidal_flux(s: &EnvelopeSettings<'_>, b: &Body, o: &Orbit) -> f64 {
    let (_, kq) = own_tide(s, b, mean_motion(b, o));
    tidal_flux_for(b, o, kq, &b.address.to_string())
}

fn start_of(b: &Body) -> WorldStart {
    WorldStart {
        address: b.address.clone(),
        mass_earth: b.mass_earth,
        core_mass_fraction: b.core_mass_fraction,
        water_fraction: b.water_fraction,
        solid_radius: b.radius_earth,
        radius: b.radius_earth,
        envelope: Envelope::None,
        envelope_fraction: 0.0,
        magma_ocean_end_myr: b.magma_end_myr,
        desiccated: false,
        surface_water_oceans: b.oceans,
        // A world from facts has no formation ledger for its mantle's water
        // yet (HF7.1 reads one from catalogue values).
        mantle_water_kg: 0.0,
        giant_impact_share: 0.0,
        co2_bar: 0.0,
        early_insolation: 1.0,
        // A world from facts has no formation ledger: its mantle's redox
        // follows its core alone, and what it outgassed is not known here.
        redox_iw: sse_formation::early::mantle_redox_iw(b.core_mass_fraction, 0.0),
        outgas: [0.0; 5],
        facts: vec![],
    }
}

struct Ctx<'a> {
    s: EnvelopeSettings<'a>,
    b: &'a Body,
    start: WorldStart,
    fits: Option<Fits>,
    tidal: f64,
    /// A lone moon's heat on its birth orbit and its rounding time, Gyr
    /// (HF6.2): its heat then follows the orbit down.
    rounding: Option<(f64, f64)>,
    /// The thermal history's tidal heat by date, W/m² (HF4c.1): once worked,
    /// the regimes read it in place of the first response (`own_tide`).
    tidal_steps: Option<Vec<(f64, f64)>>,
    /// HF4c.2: the heat an ice shell made in itself by date, W/m², from the
    /// thermal history (None before it has run: no shell heat known).
    shell_steps: Option<Vec<(f64, f64)>>,
    locked: bool,
}

impl Ctx<'_> {
    /// The mean surface temperature at a date, with what is built there.
    fn t_surface(&self, t_gyr: f64) -> f64 {
        let albedo = match &self.b.climate {
            Climate::Star { albedo, .. } => *albedo,
            Climate::Fixed { .. } => self.b.bond_albedo.unwrap_or(self.s.albedo_default),
        };
        built::warmed_k(self.b, albedo, t_gyr, self.t_unbuilt(t_gyr))
    }

    /// The same as its stars, its own heat and its air alone make it.
    fn t_unbuilt(&self, t_gyr: f64) -> f64 {
        match &self.b.climate {
            Climate::Fixed {
                t_surface_k,
                then: None,
            } => *t_surface_k,
            Climate::Fixed {
                t_surface_k,
                then: Some(an),
            } => {
                let fits = self.fits.as_ref().expect("fits for an anchored climate");
                let l = an
                    .life
                    .state_at(fits, an.formed_myr + t_gyr * 1000.0)
                    .luminosity;
                let l_now = an.life.state_at(fits, an.measured_myr).luminosity;
                // GH1: a giant's own heat moves its temperature too: the
                // glow at that date over the glow now, starlight and heat.
                let albedo = self.b.bond_albedo.unwrap_or(self.s.albedo_default);
                let heat = crate::giant_field::own_heat_w_m2(self.b, t_gyr) > 0.0
                    || crate::giant_field::own_heat_w_m2(self.b, self.b.age_gyr) > 0.0;
                let glow = |t| crate::giant_field::glow_k(self.b, albedo, t, true);
                // Under the light it was measured in, the value itself:
                // `t * x / x` can miss it by the last digit.
                let scaled = |then: f64, now: f64| {
                    if then == now {
                        *t_surface_k
                    } else {
                        t_surface_k * then / now
                    }
                };
                match (heat, glow(t_gyr), glow(self.b.age_gyr)) {
                    (true, Some(then), Some(now)) => scaled(then, now),
                    // The bare temperature then over now, from the block in
                    // force (BE6), so an edited working moves the ratio too.
                    _ if l_now > 0.0 => {
                        let d = crate::starlight::star_place(self.b).map_or(1.0, |p| p.d_au);
                        let bare = |l, d| {
                            sse_physics::warmth::bare_k(
                                crate::starlight::stars_w_m2(&[(l, d)]),
                                albedo,
                            )
                        };
                        let now = bare(l_now, d * an.was_nearer.unwrap_or(1.0));
                        if now > 0.0 {
                            scaled(bare(l, d), now)
                        } else {
                            *t_surface_k
                        }
                    }
                    _ => *t_surface_k,
                }
            }
            Climate::Star {
                life,
                a_au,
                albedo,
                formed_myr,
                brightness,
                others,
                ..
            } => {
                let fits = self.fits.as_ref().expect("fits for a star climate");
                let age = formed_myr + t_gyr * 1000.0;
                let mut stars = vec![(brightness * life.state_at(fits, age).luminosity, *a_au)];
                for o in others {
                    stars.push((o.brightness * o.life.state_at(fits, age).luminosity, o.d_au));
                }
                // BE6: the bare temperature from the block in force.
                let light = crate::starlight::stars_w_m2(&stars);
                let t_eq = sse_physics::warmth::bare_k(light, *albedo);
                // GH1: a giant's own heat warms it as well as its star.
                // BE6b: under the world's own air, the grey greenhouse.
                self.b.under_its_air_k(
                    crate::giant_field::warmed_k(self.b, *albedo, t_gyr, t_eq),
                    light,
                )
            }
        }
    }

    fn radiogenic(&self, t_gyr: f64) -> f64 {
        if self.b.deep_envelope {
            return 0.0;
        }
        pipeline::world_heat(&self.start, t_gyr, self.b.k40_rel, self.b.r_process_rel)
            .map(|h| h.heat_flow_w_m2)
            .unwrap_or(0.0)
    }

    fn quantities(&self, t_gyr: f64) -> BTreeMap<&'static str, f64> {
        let b = self.b;
        let tidal = self.tidal_at(t_gyr);
        let q = self.radiogenic(t_gyr) + tidal;
        let flag = |x: bool| if x { 1.0 } else { 0.0 };
        BTreeMap::from([
            ("deep_envelope", flag(b.deep_envelope)),
            ("molten", flag(t_gyr * 1000.0 < b.magma_end_myr)),
            ("t_surface_k", self.t_surface(t_gyr)),
            ("radius_km", b.radius_earth * R_EARTH_M / 1000.0),
            ("pressure_bar", b.pressure_bar),
            ("water_fraction", crate::ice_ground::water_share(b)),
            ("oceans", b.oceans),
            ("heat_flow_w_m2", q),
            ("q_ratio", q / self.s.q_crit_w_m2),
            ("c_o", b.c_o),
            ("mass_earth", b.mass_earth),
            ("locked", flag(self.locked)),
            ("age_gyr", t_gyr),
            ("tidal_w_m2", tidal),
            ("round_ratio", round_ratio(b)),
            ("shell_activity", shell_activity(self.t_surface(t_gyr), q)),
            (
                "shell_renewal",
                shell_renewal(
                    self.shell_steps
                        .as_deref()
                        .map_or(0.0, |v| steps_at(v, t_gyr)),
                    q,
                ),
            ),
        ])
    }

    /// Tidal heat flow at a date: today's, or a lone moon's on its rounding
    /// orbit then (HF6.2), plus any past span covering it.
    fn tidal_at(&self, t: f64) -> f64 {
        let own = match (&self.tidal_steps, self.rounding) {
            (Some(v), _) => steps_at(v, t),
            (None, Some((birth, tau))) => rounded_heat(birth, t, tau),
            (None, None) => self.tidal,
        };
        own + self.past_tides(t)
    }

    /// The tide's heat step by step as the history worked it out, without the
    /// past spans: those are read at their own dates, not between steps (TX2a).
    fn own_steps(&self, c: &core::CoreHistory) -> Vec<(f64, f64)> {
        let past = !self.b.tidal_history.is_empty();
        let own = |x: &core::CoreStep| match self.b.tidal_w_m2 {
            _ if !past => x.heat_tidal,
            Some(measured) => measured,
            None => x.tidal_own,
        };
        c.steps.iter().map(|x| (x.t_gyr, own(x))).collect()
    }

    /// The tidal heat given at a date (HF4c.1): a measured heat where one is
    /// given, plus any past span covering it. The world's own response adds
    /// to the spans in the history.
    fn tidal_given_at(&self, t_gyr: f64) -> f64 {
        self.b.tidal_w_m2.unwrap_or(0.0) + self.past_tides(t_gyr)
    }

    /// The heat flow as a date is reached: a past tide that ends then still
    /// counts (TX), so a span of history that ends with it carries its heat.
    fn heat_until(&self, t: f64) -> f64 {
        let sum = |on: &dyn Fn([f64; 2]) -> bool| -> f64 {
            let spans = self.b.tidal_history.iter();
            spans.filter(|x| on(x.ends())).map(|x| x.w_m2).sum()
        };
        let ending = sum(&|[from, to]| to == t && from < t);
        // One that starts then belongs to the next span.
        let starting = sum(&|[from, to]| from == t && to > t);
        self.radiogenic(t) + self.tidal_at(t) + (ending - starting)
    }

    /// What the past spans covering a date add.
    fn past_tides(&self, t: f64) -> f64 {
        let spans = self.b.tidal_history.iter();
        spans
            .filter(|x| t >= x.ends()[0] && t < x.ends()[1])
            .map(|x| x.w_m2)
            .sum()
    }

    /// The tide's heat at a date per unit of the world's Im k2, W/m² (HF4c.1),
    /// from the same on its birth orbit: the orbit's stretch then (a lone
    /// moon's rounding off, HF6.2).
    fn tide_load_at(&self, birth: f64, t_gyr: f64) -> f64 {
        match self.rounding {
            Some((_, tau)) => rounded_heat(birth, t_gyr, tau),
            None => birth,
        }
    }

    /// Index of the first rule that holds at `t`.
    fn rule_at(&self, t_gyr: f64) -> usize {
        let q = self.quantities(t_gyr);
        self.s
            .rules
            .iter()
            .position(|r| r.when.iter().all(|(k, range)| range.holds(q[k.as_str()])))
            .unwrap_or(self.s.rules.len() - 1)
    }
}

/// Strength of rock and of ice against self-gravity (Lineweaver and Norman
/// 2010): calibrated so a body of rock (3500 kg/m³) rounds at about 300 km
/// and one of ice (930 kg/m³) at about 200 km, from R² = 3σ / (2π G ρ²).
const SIGMA_ROCK_PA: f64 = sse_core::sheet::mixture_yield_strength::SURFACE_ROCK;
const SIGMA_ICE_PA: f64 = sse_core::sheet::mixture_yield_strength::SURFACE_ICE;
const RHO_ROCK: f64 = sse_core::sheet::mixture_density::SURFACE_ROCK;
const RHO_ICE: f64 = sse_core::sheet::density_solid::H2O;

/// Radius over the radius at which self-gravity pulls the body round
/// (gravity overcoming material strength, a real edge). The central
/// pressure (2π/3) G ρ² R² must exceed the yield strength; the strength of
/// an ice-rock mix is the geometric mean weighted by ice volume, since the
/// weak phase carries the strain once it is a large share. Below 1 the body
/// keeps the lumpy shape its accretion and impacts gave it.
pub fn round_ratio(b: &Body) -> f64 {
    let r = b.radius_earth * R_EARTH_M;
    if r <= 0.0 {
        return 0.0;
    }
    let x = [
        r,
        b.mass_earth * M_EARTH_KG,
        crate::ice_ground::water_share(b).clamp(0.0, 1.0),
        RHO_ICE,
        RHO_ROCK,
        SIGMA_ICE_PA,
        SIGMA_ROCK_PA,
    ];
    laws::run("sse.surface.roundness", &x)
}

/// How far a world's ground typically stands from a ball in lumps left from
/// how it formed, metres: what its rock and ice hold up over geological time
/// against its own weight, by the small bodies' law and strengths
/// (`sse.surface.lumps_held`). It fades as a world grows, with no step where
/// it is big enough to be called round.
pub fn lumps_m(b: &Body) -> f64 {
    let r = b.radius_earth * R_EARTH_M;
    let mass = b.mass_earth * M_EARTH_KG;
    if b.deep_envelope || r <= 0.0 || mass <= 0.0 {
        return 0.0;
    }
    let (rock, ice) = core::Bearing::over_ages();
    let x = [
        r,
        mass,
        crate::ice_ground::water_share(b).clamp(0.0, 1.0),
        ice.density,
        rock.density,
        ice.strength,
        rock.strength,
    ];
    laws::run("sse.surface.lumps_held", &x)
}

/// Ice's melting point at low pressure, K.
const T_MELT_ICE_K: f64 = sse_core::sheet::T0C;
/// Ice's conductivity k = 612 / T W m⁻¹ K⁻¹ (Carnahan et al. 2021).
const K_ICE_651: f64 = sse_core::sheet::conductivity_solid::H2O[0];
/// Rudolph et al. 2022: cracks cross Enceladus's shell where it is thinner
/// than about 15 km.
const CRACK_THROUGH_M: f64 = 15_000.0;

/// How active an ice shell's surface is, 0 to 1: whether tidal cracks can
/// cross it. The shell's conductive thickness from the heat flowing through
/// it, d = 612 ln(T_melt / T_surface) / q (k = 612/T), against the depth
/// cracks reach, about 15 km (Rudolph et al. 2022). A thin, warm-based
/// shell (Europa) breaks and renews its surface; a thick cold one
/// (Callisto) is a lid that keeps its craters, even if it convects
/// underneath. Smooth in (15 km / d)⁴, so the label read off it
/// (ice-shell at 0.5 and above) is not the physics.
pub fn shell_activity(t_surface_k: f64, q_w_m2: f64) -> f64 {
    if t_surface_k >= T_MELT_ICE_K || q_w_m2 <= 0.0 {
        return 0.0;
    }
    let shell = ice_shell_m(t_surface_k, q_w_m2);
    laws::run("sse.surface.outweighs", &[CRACK_THROUGH_M, shell])
}

/// How strongly an ice shell renews its surface, 0 to 1 (HF4c.2): the heat
/// `shell_w_m2` its own tidal flexing makes in it against the heat rising
/// from beneath, the rest of `q_w_m2`. A shell heated mostly from within
/// warms its convecting interior to melting: hot, partly molten plumes rise
/// to the base of the stiff lid and break the ground (lenticulae and chaos;
/// Tobie et al. 2003, JGR 108, 5124, doi:10.1029/2003JE002099; Sotin et
/// al. 2002, GRL 29, 1233, doi:10.1029/2001GL013844). Smooth in
/// (shell / below)⁴, so it crosses one half where the two are equal
/// (fudge register hf4c-shell-renewal-balance). Europa's shell makes about
/// 0.012 W/m² over 0.005 from its rock (Hussmann et al. 2002, Icarus 156,
/// 143, doi:10.1006/icar.2001.6776, find about 0.02 W/m² in all; Howell
/// 2021, PSJ 2, 129, doi:10.3847/PSJ/abfe10, 0.024); Ganymede's and Callisto's make
/// almost none now. Cracks crossing the whole shell are the plumes' test
/// (`shell_activity`), not renewal's.
pub fn shell_renewal(shell_w_m2: f64, q_w_m2: f64) -> f64 {
    let below = (q_w_m2 - shell_w_m2).max(0.0);
    if shell_w_m2 <= 0.0 {
        return 0.0;
    }
    if below <= 0.0 {
        return 1.0;
    }
    let x = shell_w_m2 / below;
    let x4 = x * x * x * x;
    x4 / (1.0 + x4)
}

/// The depth of a world's water as an outer shell of ice density over the
/// rest, m (0 for a world with none): the layer an ocean can hide in.
pub fn water_layer_m(b: &Body) -> f64 {
    let r = b.radius_earth * R_EARTH_M;
    let mass = b.mass_earth * M_EARTH_KG;
    let w = crate::ice_ground::water_share(b).clamp(0.0, 1.0);
    if b.deep_envelope || r <= 0.0 || mass <= 0.0 || w <= 0.0 {
        return 0.0;
    }
    laws::run("sse.interior.water_layer", &[r, mass, w, RHO_ICE])
}

/// The conductive thickness of an ice shell carrying `q_w_m2` out to a
/// surface at `t_surface_k`, m (`sse.heat.ice_shell_thickness`); 0 where the
/// surface is no colder than melting ice.
pub fn ice_shell_m(t_surface_k: f64, q_w_m2: f64) -> f64 {
    if t_surface_k >= T_MELT_ICE_K {
        return 0.0;
    }
    let x = [q_w_m2.max(1e-12), t_surface_k.max(1.0), T_MELT_ICE_K];
    sse_physics::run("sse.heat.ice_shell_thickness", &x)
        .unwrap_or_else(|e| panic!("ice shell: {e}"))[0]
}

/// How surely liquid lies under a world's ice, 0 to 1: its water layer
/// `layer_m` against the shell that conducts `q_w_m2`, smooth in
/// (layer / shell)⁴ (a shell thinner than the layer leaves liquid under it).
pub fn ocean_under_ice(layer_m: f64, t_surface_k: f64, q_w_m2: f64) -> f64 {
    if layer_m <= 0.0 || q_w_m2 <= 0.0 || t_surface_k >= T_MELT_ICE_K {
        return 0.0;
    }
    let shell = ice_shell_m(t_surface_k, q_w_m2);
    laws::run("sse.surface.outweighs", &[layer_m, shell])
}

/// Classify one world over its life.
/// A world's mean surface temperature at `t_gyr` on its own axis (the star's
/// age, as `Body::age_gyr` is), K: the same climate its envelope and tiles
/// read. A measured temperature is carried by its star's life line from the
/// date it was measured (TP11, time scales design section 6).
pub fn t_surface_at(s: &SurfaceSettings, b: &Body, t_gyr: f64) -> f64 {
    ctx_of(s.envelope_settings(), b).t_surface(t_gyr)
}

/// The dates a world's crust is followed through (`faults.rs`), Gyr since it
/// formed up to `old_s`, with the heat coming up and the ground's warmth at
/// each: even steps, and finer ones after each past tide starts and ends,
/// when an ocean melts or freezes in tens of millions of years.
pub(crate) fn heat_dates(
    s: &SurfaceSettings,
    b: &Body,
    env: &SurfaceEnvelope,
    old_s: f64,
) -> Vec<faults::HeatDate> {
    const EVEN: f64 = 0.025;
    const AFTER: [f64; 11] = [
        0.0, 0.001, 0.003, 0.006, 0.01, 0.015, 0.022, 0.03, 0.045, 0.06, 0.08,
    ];
    let mut cx = ctx_of(s.envelope_settings(), b);
    // The world's own tide as its history worked it out (HF4c.1).
    if let Some(c) = &env.core {
        cx.tidal_steps = Some(cx.own_steps(c));
    }
    let to = (old_s / GYR_S).min(b.now().max(0.0));
    let from = (b.magma_end_myr / 1000.0).max(0.0);
    let mut at: Vec<f64> = (0..=(to / EVEN) as u32).map(|k| k as f64 * EVEN).collect();
    for x in &b.tidal_history {
        for edge in x.ends() {
            at.extend(AFTER.iter().map(|d| edge + d));
        }
    }
    at.push(to);
    at.retain(|t| *t >= from && *t <= to);
    at.sort_by(f64::total_cmp);
    at.dedup();
    at.into_iter()
        .map(|t| faults::HeatDate {
            age_s: t * GYR_S,
            heat_w_m2: cx.radiogenic(t) + cx.tidal_at(t),
            t_surface_k: cx.t_surface(t),
        })
        .collect()
}

fn ctx_of<'a>(s: EnvelopeSettings<'a>, b: &'a Body) -> Ctx<'a> {
    let fits = match &b.climate {
        Climate::Star { z, .. } => Some(Fits::new(*z)),
        Climate::Fixed { then: Some(an), .. } => Some(Fits::new(an.z)),
        Climate::Fixed { then: None, .. } => None,
    };
    let rounding = match (&b.tidal_w_m2, &b.orbit, b.tidal_rounding_gyr) {
        (None, Some(o), Some(tau)) if tau > 0.0 => Some((tidal_flux(&s, b, o), tau)),
        _ => None,
    };
    let tidal = match (&b.tidal_w_m2, &b.orbit, rounding) {
        (Some(x), _, _) => *x,
        (None, _, Some((birth, tau))) => rounded_heat(birth, b.now(), tau),
        (None, Some(o), None) => tidal_flux(&s, b, o),
        _ => 0.0,
    };
    let locked = match (&b.locked, &b.orbit) {
        (Some(x), _) => *x,
        (None, Some(o)) => keeps_one_face(&s, b, o),
        _ => false,
    };
    Ctx {
        s,
        b,
        start: start_of(b),
        fits,
        tidal,
        rounding,
        tidal_steps: None,
        shell_steps: None,
        locked,
    }
}

/// A world's envelope: worked out once and kept in the kernel's store
/// (stage `surface.envelope`, [`kept::Envelope`]; Alex's "draw once": never
/// work a world out twice). The same world under the same settings and
/// physics is the kept answer; outside a kernel call it is worked out fresh.
pub fn envelope(s: &SurfaceSettings, b: &Body) -> SurfaceEnvelope {
    (*sse_kept::get::<kept::Envelope>(&(s.envelope_settings(), b))).clone()
}

/// A world's envelope worked out now, never from the kept ones.
/// The regime timeline from the classifier's rules, sampled each step and
/// bisected at each crossing: its spans, the events between them and the
/// regime now.
fn classify(
    s: EnvelopeSettings<'_>,
    b: &Body,
    cx: &Ctx,
) -> (Vec<RegimeSpan>, Vec<RegimeEvent>, String) {
    // Sample dates: 0, the magma ocean's end, then every step to the present.
    let age = b.now().max(0.0);
    let mut dates = vec![0.0];
    let me = b.magma_end_myr / 1000.0;
    if me > 0.0 && me < age {
        dates.push(me);
    }
    let step = s.epoch_step_gyr.max(1e-3);
    let mut k = 1u32;
    loop {
        let t = step * k as f64;
        if t >= age {
            break;
        }
        if t > me {
            dates.push(t);
        }
        k += 1;
    }
    // A past tide can come and go between two steps: look when it starts and
    // ends (TX).
    let edges: Vec<f64> = b
        .tidal_history
        .iter()
        .flat_map(TidalSpan::ends)
        .filter(|t| *t > me && *t < age)
        .collect();
    dates.extend(&edges);
    dates.sort_by(f64::total_cmp);
    dates.dedup();
    if age > 0.0 {
        dates.push(age);
    }
    let mut timeline: Vec<RegimeSpan> = vec![];
    let mut events = vec![];
    let mut cur = cx.rule_at(0.0);
    let mut start = 0.0;
    let mut prev = 0.0;
    for &t in dates.iter().skip(1) {
        let r = cx.rule_at(t);
        if r != cur {
            // Bisect for the crossing between prev and t.
            let (mut lo, mut hi) = (prev, t);
            if t != me && !edges.contains(&t) {
                for _ in 0..s.bisect_steps {
                    let mid = 0.5 * (lo + hi);
                    if cx.rule_at(mid) == cur {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
            }
            let at = if t == me { me } else { hi.min(t) };
            let new = cx.rule_at(at);
            timeline.push(span(cx, &s.rules[cur].regime, start, at));
            events.push(RegimeEvent {
                t_gyr: at,
                subject: b.address.clone(),
                from: s.rules[cur].regime.clone(),
                to: s.rules[new].regime.clone(),
                cause: cause(cx, cur, new, at),
            });
            cur = new;
            start = at;
        } else if edges.contains(&t) && t > start {
            // The heat jumps here, so the span is told in two parts: each
            // holds its own heat from end to end.
            timeline.push(span(cx, &s.rules[cur].regime, start, t));
            start = t;
        }
        prev = t;
    }
    timeline.push(span(cx, &s.rules[cur].regime, start, age));
    (timeline, events, s.rules[cur].regime.clone())
}

/// A world's envelope before its heat history is worked out: what
/// [`envelope_fresh`] builds first and then refines with the history. Its
/// [`BEFORE_HISTORY`] fields are final here (the history never changes
/// them); the rest are the first pass's.
fn before_history<'a>(s: EnvelopeSettings<'a>, b: &'a Body) -> (SurfaceEnvelope, Ctx<'a>) {
    let cx = ctx_of(s, b);
    let age = b.now().max(0.0);
    let (timeline, events, regime) = classify(s, b, &cx);
    let def = &s.regimes[&regime];
    let r = b.radius_earth * R_EARTH_M;
    let env = SurfaceEnvelope {
        address: b.address.clone(),
        label: b.label.clone(),
        kind: def.kind.clone(),
        reference_radius_m: r,
        gravity_m_s2: if r > 0.0 {
            G * b.mass_earth * M_EARTH_KG / (r * r)
        } else {
            0.0
        },
        regime_label: def.label.clone(),
        dial: def.dial.clone(),
        speculative: def.speculative,
        source: def.source.clone(),
        regime_now: regime,
        locked: cx.locked,
        held_from_lock_s: b
            .orbit
            .as_ref()
            .filter(|_| b.spin_held && b.spin_hours.is_some() && !cx.locked)
            .map(|o| lock_time_s(&s, b, o))
            .filter(|t| t.is_finite()),
        tidal_w_m2: cx.tidal,
        t_surface_now_k: cx.t_surface(age),
        timeline,
        events,
        core: None,
        tide_orbit: b.tide_orbit.clone(),
        lumps_m: lumps_m(b),
    };
    (env, cx)
}

/// The envelope fields its heat history never changes: [`envelope_before`]
/// gives them exactly as [`envelope`] does, without the history (the costly
/// part of a world's envelope).
pub const BEFORE_HISTORY: [&str; 6] = [
    "address",
    "label",
    "reference_radius_m",
    "gravity_m_s2",
    "locked",
    "t_surface_now_k",
];

/// Every field of a world's envelope as it is written out (`core` and
/// `tide_orbit` only where it has them): a key under one of these is the
/// envelope's; any other key of a surface record is added beside it.
pub const ENVELOPE_FIELDS: [&str; 18] = [
    "address",
    "label",
    "kind",
    "reference_radius_m",
    "gravity_m_s2",
    "regime_now",
    "regime_label",
    "dial",
    "speculative",
    "source",
    "locked",
    "held_from_lock_s",
    "tidal_w_m2",
    "t_surface_now_k",
    "timeline",
    "events",
    "core",
    "tide_orbit",
];

/// A world's envelope with no heat history worked out: only its
/// [`BEFORE_HISTORY`] fields are the envelope's own (a narrow read such as
/// Reach it's "locked" test needs no more).
pub fn envelope_before(s: &SurfaceSettings, b: &Body) -> SurfaceEnvelope {
    before_history(s.envelope_settings(), b).0
}

pub fn envelope_fresh(s: EnvelopeSettings<'_>, b: &Body) -> SurfaceEnvelope {
    let (mut env, mut cx) = before_history(s, b);
    let r = env.reference_radius_m;
    // HF4c.1: the history heats the world by its own tidal response at each
    // step's state; a measured heat, where given, heats it instead, and past
    // spans add to either.
    let heat = |t: f64| (cx.radiogenic(t), cx.tidal_given_at(t));
    let birth = b
        .orbit
        .as_ref()
        .map_or(0.0, |o| tidal_flux_for(b, o, 1.0, ""));
    let load = |t: f64| cx.tide_load_at(birth, t);
    let tide = b.orbit.as_ref().map(|o| core::TideLoad {
        load: &load,
        omega: mean_motion(b, o),
        given: b.tidal_w_m2.is_some(),
    });
    let core = core::core_history(s.core, b, &env, &heat, tide.as_ref());
    env.core = core;
    // The regimes again with the history's own tidal heat (HF4c.1 closing
    // the classifier's shared copy): what the timeline's heat flow, plumes
    // and shells read. The history itself kept the first pass's lids.
    if let Some(c) = env.core.as_ref() {
        cx.tidal_steps = Some(cx.own_steps(c));
        cx.shell_steps = Some(c.steps.iter().map(|x| (x.t_gyr, x.shell_heat)).collect());
        let (timeline, events, regime) = classify(s, b, &cx);
        let def = &s.regimes[&regime];
        env.kind = def.kind.clone();
        env.regime_label = def.label.clone();
        env.dial = def.dial.clone();
        env.speculative = def.speculative;
        env.source = def.source.clone();
        env.regime_now = regime;
        env.timeline = timeline;
        env.events = events;
    }
    // The heat its own response gave now is the world's tidal heat (the
    // given heat where one is given): what plumes, ice and the rest read.
    if let Some(now) = env.core.as_ref().and_then(|c| c.steps.last()) {
        if b.tidal_w_m2.is_none() {
            env.tidal_w_m2 = now.heat_tidal;
        }
        if let Some(t) = env.tide_orbit.as_mut() {
            let area = 4.0 * m::PI * r * r;
            t.model_heat_w = now.tidal_own * area;
            if b.tidal_w_m2.is_none() {
                t.heat_w = now.heat_tidal * area;
            }
        }
    }
    env
}

/// A value kept by date, read linearly between dates and held past the
/// ends.
fn steps_at(v: &[(f64, f64)], t: f64) -> f64 {
    let Some(first) = v.first() else { return 0.0 };
    if t <= first.0 {
        return first.1;
    }
    for w in v.windows(2) {
        let ((t0, y0), (t1, y1)) = (w[0], w[1]);
        if t <= t1 {
            let f = if t1 > t0 { (t - t0) / (t1 - t0) } else { 1.0 };
            return y0 + (y1 - y0) * f;
        }
    }
    v.last().map_or(0.0, |x| x.1)
}

/// The orbit's mean motion, rad/s: the frequency a locked moon is flexed at.
fn mean_motion(b: &Body, o: &Orbit) -> f64 {
    let a = o.a_au * AU_M;
    if a <= 0.0 {
        return 0.0;
    }
    let both = o.host_msun * M_SUN_KG + b.mass_earth * M_EARTH_KG;
    laws::run("sse.orbit.mean_motion", &[a, both])
}

fn span(cx: &Ctx, regime: &str, from: f64, to: f64) -> RegimeSpan {
    RegimeSpan {
        regime: regime.to_string(),
        from_gyr: from,
        to_gyr: to,
        heat_flow_w_m2: [cx.radiogenic(from) + cx.tidal_at(from), cx.heat_until(to)],
    }
}

/// The new rule's reason, and which of the old rule's conditions stopped
/// holding (or the new rule's started), with the value at the crossing.
fn cause(cx: &Ctx, old: usize, new: usize, t: f64) -> String {
    let s = cx.s;
    let q = cx.quantities(t);
    let mut crossed: Vec<String> = vec![];
    for (k, range) in &s.rules[old].when {
        if !range.holds(q[k.as_str()]) {
            crossed.push(describe(k, q[k.as_str()]));
        }
    }
    if crossed.is_empty() {
        for k in s.rules[new].when.keys() {
            crossed.push(describe(k, q[k.as_str()]));
        }
    }
    let new_label = &s.regimes[&s.rules[new].regime].label;
    let mut text = format!("{new_label}: {}", s.rules[new].because);
    if !crossed.is_empty() {
        text.push_str(&format!(" ({})", crossed.join(", ")));
    }
    text.push('.');
    text
}

fn describe(k: &str, v: f64) -> String {
    match k {
        "molten" => "the magma ocean solidified".into(),
        "q_ratio" => format!("heat flow {:.3} of the critical value", v),
        "heat_flow_w_m2" => format!("heat flow {:.3} W/m²", v),
        "t_surface_k" => format!("surface {:.0} K", v),
        "age_gyr" => format!("age {:.2} Gyr", v),
        "round_ratio" => format!(
            "radius {:.2} times the size at which gravity pulls it round",
            v
        ),
        "shell_activity" => format!(
            "ice shell activity {:.2} (tidal cracks crossing the shell)",
            v
        ),
        "tidal_w_m2" => format!("tidal heat {:.3} W/m²", v),
        "shell_renewal" => format!(
            "ice shell renewal {:.2} (heat made in the shell against heat from below)",
            v
        ),
        _ => format!("{} {}", k.replace('_', " "), fmt_num(v)),
    }
}

fn fmt_num(v: f64) -> String {
    if v != 0.0 && (v.abs() < 0.01 || v.abs() >= 1e5) {
        format!("{v:.2e}")
    } else {
        format!("{v:.2}")
    }
}

#[cfg(test)]
mod atlas_tests;
#[cfg(test)]
mod block_reach_tests;
#[cfg(test)]
mod cave_rows_tests;
#[cfg(test)]
mod caves_tests;
#[cfg(test)]
mod core_tests;
#[cfg(test)]
mod cover_tests;
#[cfg(test)]
mod crater_ground_tests;
#[cfg(test)]
mod detail_tests;
#[cfg(test)]
mod faults_tests;
#[cfg(test)]
mod frames_tests;
#[cfg(test)]
mod ground_tests;
#[cfg(test)]
mod impacts_tests;
#[cfg(test)]
mod land_tests;
#[cfg(test)]
mod lumps_tests;
#[cfg(test)]
mod measured_tests;
#[cfg(test)]
mod ocean_cover_tests;
#[cfg(test)]
mod plates_tests;
#[cfg(test)]
#[cfg(test)]
mod rb2_tests;
#[cfg(test)]
mod rb2b_tests;
#[cfg(test)]
mod rb5_tests;
#[cfg(test)]
mod rb6_tests;
#[cfg(test)]
mod regimes_tests;
#[cfg(test)]
mod rocks_tests;
#[cfg(test)]
mod solids_tests;
#[cfg(test)]
mod starlight_tests;
#[cfg(test)]
mod survey_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tubes_tests;
#[cfg(test)]
mod twin_tests;
#[cfg(test)]
mod wear_tests;
