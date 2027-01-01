//! Time (handoff 6.3; build plan T1 and T2).
#![forbid(unsafe_code)]
// Numerical code: index loops mirror the published equations.
#![allow(clippy::needless_range_loop)]

pub mod aged_pairs;
pub mod binary;
pub mod branch;
pub mod earth;
pub mod engines;
pub mod epoch;
pub mod flow;
pub mod generated;
pub mod kepler;
pub mod nbody;
pub mod neutron_star;
pub mod pair;
pub mod scenario;
/// Secular theory lives with formation, which also asks how far it reaches.
pub use sse_formation::secular;
pub mod moons;
pub mod series;
pub mod spin;
pub mod star;
pub mod white_dwarf;
pub mod worlds;

#[cfg(test)]
mod aged_pairs_tests;
#[cfg(test)]
mod binary_tests;
#[cfg(test)]
mod block_reach_tests;
#[cfg(test)]
mod body_step_tests;
#[cfg(test)]
mod engines_tests;
#[cfg(test)]
mod flow_tests;
#[cfg(test)]
mod gaia_scoreboard_tests;
#[cfg(test)]
mod generated_tests;
#[cfg(test)]
mod lone_death_tests;
#[cfg(test)]
mod moons_tests;
#[cfg(test)]
mod neutron_star_tests;
#[cfg(test)]
mod pair_tests;
#[cfg(test)]
mod secular_tests;
#[cfg(test)]
mod series_tests;
#[cfg(test)]
mod spin_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod white_dwarf_tests;
#[cfg(test)]
mod worlds_tests;
