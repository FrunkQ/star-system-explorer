//! SSE4 climate (W7a, weather review section 7): the **one** climate under
//! geology and weather. Before W7a there were four: erosion rained on a fixed
//! cosine, cover had its own temperature contrast and cell count, and each
//! weather block had its own temperature. Now:
//!
//! - [`conditions`]: the facts a climate reads, with a signed spin.
//! - [`ebm`]: the diffusive energy balance in latitude and season (North 1975).
//! - [`circulation`]: the Hadley edge, Rhines cells, their layout and the
//!   prevailing winds every reader shares.
//! - [`climate`]: the per-world result at a detail level (Glance, Orbit),
//!   keyed by world, code version, level and epoch, with a reuse cache.
//! - [`water`] (W9): rain, snow, melt, evaporation and runoff at any place and
//!   height, and the per-area climate label read off them.
//! - [`saltation`] (W9): `sse.wind.saltation`, how often the wind moves sand.
//! - [`forcing`] (W9 part 2): the spin axis under the orbit's secular wobble,
//!   summer energy and the ice ages it drives.
//! - [`shade`] (SH1): the starlight a body or a ring in the way takes, by
//!   latitude and season (a moon in its planet's shadow, a ring's shadow on
//!   the winter hemisphere).
//!
//! `sse-surface` (wear, cover) and `sse-weather` (both blocks) depend on this
//! crate and compute none of it themselves.

pub mod air_heat;
pub mod airless;
#[cfg(test)]
mod airless_tests;
pub mod circulation;
pub mod climate;
pub mod conditions;
pub mod ebm;
pub mod exchange;
pub mod forcing;
pub mod ice;
pub mod ocean;
pub mod saltation;
pub mod sea_air;
pub mod settings;
pub mod shade;
pub mod stages;
pub mod still_air;
pub mod strengths;
pub mod water;
pub mod wind;

pub use circulation::Circulation;
pub use climate::{glance, orbit, orbit_kept, Climate, Glance, Level, Sunlight};
pub use conditions::{BuiltFlux, Conditions, Extra};
pub use settings::ClimateSettings;

pub const CLIMATE_VERSION: &str = "climate-v1";

/// The base climate pack (`packs/base-climate`).
pub fn base_pack() -> sse_pack::PackManifest {
    sse_pack::PackManifest::from_json(sse_builtin::text("packs/base-climate/pack.json"))
        .expect("base-climate pack")
}

/// Settings from the base climate pack.
/// Parsed once and kept (as sse-surface's `scenario::settings`): the pack is a constant, so the copy is exact.
pub fn base_settings() -> ClimateSettings {
    static S: std::sync::OnceLock<ClimateSettings> = std::sync::OnceLock::new();
    S.get_or_init(|| ClimateSettings::from_packs(&[base_pack()]).expect("climate settings"))
        .clone()
}

/// SD3: climate settings through the settings door (key `climate`, floor base-climate).
impl sse_physics::Settings for ClimateSettings {
    const KEY: &'static str = "climate";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        ClimateSettings::from_packs(stack)
    }
}

/// The climate settings in force (the settings door): the stack's `climate`
/// block, base-climate's where it carries none; the built-in settings outside
/// a call. Parsed once per physics. Compiled code reads these; `base_settings`
/// is the built-in pack's, for tests and goldens.
pub fn settings() -> std::sync::Arc<ClimateSettings> {
    sse_physics::read::<ClimateSettings>()
}

#[cfg(test)]
mod air_heat_tests;
#[cfg(test)]
mod exchange_tests;
#[cfg(test)]
mod forcing_tests;
#[cfg(test)]
mod ice_tests;
#[cfg(test)]
mod land_sea_tests;
#[cfg(test)]
mod ocean_tests;
#[cfg(test)]
mod sea_air_tests;
#[cfg(test)]
mod shade_tests;
#[cfg(test)]
mod species_tests;
#[cfg(test)]
mod stages_tests;
#[cfg(test)]
mod strengths_tests;
#[cfg(test)]
mod sunlight_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod water_tests;
#[cfg(test)]
mod wind_tests;
