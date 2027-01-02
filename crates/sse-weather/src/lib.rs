//! SSE4 weather (track W, weather design): convincing skies from rules, behind
//! one contract a real simulation can replace without breaking saves.
//!
//! - [`contract`]: the `WeatherField` every reader uses ([`WeatherBlock`]).
//! - [`conditions`]: the facts a block reads, keyed on conditions, never on kind.
//! - [`circulation`]: W1, the circulation regime, what condenses, climate averages.
//! - [`aloft`]: BM4, the air at the level something floats at.
//! - [`rules`]: the rule-based block, `sse.weather.rules`.
//! - [`stages`]: RB6w, the per-cell and per-step laws as code blocks.

pub mod aerosols;
pub mod aloft;
pub mod barriers;
pub mod blooms;
pub mod circulation;
pub mod colourants;
pub mod conditions;
pub mod contract;
pub mod eddies;
pub mod folds;
pub mod formations;
pub mod giants;
pub mod hooks;
pub mod mixing;
pub mod place;
pub mod rules;
pub mod scenario;
pub mod settings;
pub mod sound_air;
pub mod stages;
pub mod stirred;
pub mod swap;
pub mod synoptic;
pub mod way_down;
pub mod zonal;

pub use conditions::Conditions;
pub use contract::*;
pub use rules::RuleBlock;
pub use settings::WeatherSettings;

pub const WEATHER_VERSION: &str = "weather-v1";

#[cfg(test)]
mod acid_tests;
#[cfg(test)]
mod colourants_tests;
#[cfg(test)]
mod place_tests;
#[cfg(test)]
mod rb6w_tests;
#[cfg(test)]
mod stages_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod way_down_tests;
