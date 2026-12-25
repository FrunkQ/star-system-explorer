//! AD1: things a pack puts in a world's air that are neither a vapour nor a cloud of one: living or made matter
//! hanging in a stated band of the air, with its own colour (the Hail Mary fan pack's Taumoeba and Astrophage).
//!
//! A pack lists them by id under `weather_blooms`; every pack in the stack adds its rows, and the base packs carry
//! none, so no world grows one unless its air is said to hold the row's `gas`. The share in the air is the stated
//! source: twice as much of it is twice as deep. It gathers in patches as a day's cloud does, by the same carried
//! field (`synoptic.rs`) riding the middle layer's wind, so it winds into the same storms. Each row has its own
//! field, so two of them mingle and part. Drawn as an aerosol of its own kind: the drawers colour it by `colour`.
use crate::conditions::Conditions;
use crate::contract::{Aerosol, Cell, Date, WeatherSystem};
use crate::formations::FormationSettings;
use crate::rules::Prepared;
use crate::settings::WeatherSettings;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// One thing in the air (`provides.other.weather_blooms.<id>`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Bloom {
    /// What people call it: the aerosol's kind.
    pub name: String,
    /// The gas-mix entry that says how much of it the air holds.
    pub gas: String,
    /// Optical depth inside a patch at 550 nm when the air holds `at_share` of it by molecules.
    pub optical_depth: f64,
    pub at_share: f64,
    /// The pressure it keeps to, bar, and the band's width in ln p. A world whose air never reaches it has none.
    pub at_bar: f64,
    pub width_ln_p: f64,
    /// Share of the world under a patch on an average day.
    pub cover: f64,
    /// How a thick layer of it looks, linear sRGB.
    pub colour: [f64; 3],
    #[serde(default)]
    pub particle_radius_um: f64,
    pub source: String,
}

/// Every pack's rows, by id.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Blooms(pub BTreeMap<String, Bloom>);

pub const KEY: &str = "weather_blooms";

impl Blooms {
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let mut all = BTreeMap::new();
        for v in stack.iter().filter_map(|p| p.provides.other.get(KEY)) {
            let rows: BTreeMap<String, Bloom> = sse_reference::refs::with_sheet(stack, v)
                .and_then(|j| serde_json::from_value(j).map_err(|e| e.to_string()))
                .map_err(|e| format!("weather blooms: {e}"))?;
            all.extend(rows);
        }
        for (id, b) in &all {
            let positive = b.optical_depth > 0.0 && b.at_share > 0.0 && b.at_bar > 0.0;
            if !positive || !(0.0..=1.0).contains(&b.cover) {
                return Err(format!(
                    "weather bloom {id}: depth, share and pressure must be above nothing, and cover from 0 to 1"
                ));
            }
        }
        Ok(Blooms(all))
    }

    /// Lay today's patches over a cell.
    #[allow(clippy::too_many_arguments)]
    pub fn imprint(
        &self,
        fs: &FormationSettings,
        s: &WeatherSettings,
        c: &Conditions,
        p: &Prepared,
        date: Date,
        systems: &[WeatherSystem],
        cell: &mut Cell,
    ) {
        for (id, b) in &self.0 {
            let share = c.gases.get(&b.gas).copied().unwrap_or(0.0);
            if share <= 0.0 || c.pressure_bar < b.at_bar || b.cover <= 0.0 {
                continue;
            }
            let here = crate::synoptic::patch_cover(
                fs,
                s,
                c,
                p,
                date,
                systems,
                id,
                b.cover,
                cell.lat_deg,
                cell.lon_deg,
            );
            let depth = b.optical_depth * share / b.at_share * here;
            if depth <= 1e-3 {
                continue;
            }
            cell.aerosols.push(Aerosol {
                kind: b.name.clone(),
                optical_depth: depth,
                colour: b.colour,
                particle_radius_um: b.particle_radius_um,
                at_nm: 0.0,
                absorption: 1.0,
                at_bar: Some(b.at_bar),
                width_ln_p: b.width_ln_p,
            });
        }
    }
}

#[cfg(test)]
#[path = "blooms_tests.rs"]
mod tests;
