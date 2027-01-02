//! One design record (SD1, then YD0 as `sse.design/1`, the Yard design
//! section 5): what a ship, station or land structure is, apart from what is
//! aboard it now (whether it moves is read from its parts, ruling 14A.1). A
//! design is made from one of three things: a build recipe (`sse.build/1`,
//! the builder's parts), a `stated` ship record for a design with no parts
//! yet (V3 and stock ships: masses, engines against the stacked packs'
//! engines, power, shield, aero, landing gear, fuels, sensors, each figure
//! marked authored or imported), or a pack ship by id. Sums are never stored
//! in it: `ship_sums` reads the build at the design's `year`, so reopening it
//! under another slider never changes its figures. A kept build records the
//! packs its parts came from (`parts_from`, pinned by fingerprint). Nothing rides beside
//! them as notes: a design says only what its parts do (Alex 7 Dec, on V3
//! ships: abstract them into the new design, ditch the detail that is not
//! needed, and make features like sensors real). A craft points at a design by id and keeps
//! its own crew, cargo and propellant ([`Aboard`]); the campaign keeps its
//! designs, placed or not, through the record (`record.design`).

use crate::build::Recipe;
use crate::Ship;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

pub const FORMAT: &str = "sse.design/1";

/// A ship design. Unknown keys are refused, never dropped quietly.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Design {
    #[serde(default = "format")]
    pub format: String,
    pub id: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    /// A label ("ship", "station", "probe"); never a rule.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub class: String,
    /// A sentence or two about it.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub about: String,
    pub made: Made,
    /// The year its parts are read at.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub year: Option<i64>,
    /// The tech ladder and level it was designed under (a label for the reader).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ladder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<i64>,
    /// The packs its parts come from, each pinned.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parts_from: Vec<PackPin>,
    /// Crew, fittings and shielding it is fitted out with.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fit_out: Option<FitOut>,
    /// What the descent sums ask of it when it is flown down as a lander.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lander: Option<crate::descent::Lander>,
    /// A ground vehicle, and how it moves.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vehicle: Option<Vehicle>,
    /// A ship of ships or a station of modules: member designs and mounts.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compound: Option<Value>,
    /// Colours, finishes, the name's place, a logo: presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paint: Option<Value>,
    /// The designer's drawing recipe (`{style, seed, overrides?}`): presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub look: Option<Value>,
    /// A model asset the GM gave it (an asset reference): presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// Its named states (YD19): mounts joined, released or let out, poses,
    /// spin, and the changes between them. None: one state, as built.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub states: Vec<crate::states::State>,
    /// What its build measures in each state, and its doors (DK2), written by
    /// whoever kept it with a picture of it. None: not known yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sizes: Option<crate::doors::Sizes>,
}

fn format() -> String {
    FORMAT.into()
}

/// What makes a design a ground vehicle. How well it moves is never said
/// here: that follows from its parts and the world it is on.
#[derive(Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Vehicle {
    pub moves: Moves,
}

/// How a vehicle moves, one choice for a design.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Moves {
    /// Over the ground, on wheels or tracks.
    Rolls,
    /// Through an air: wings, blades or a gas bag.
    FliesOnAir,
    /// On its own engines' push, in air or none.
    FliesOnThrust,
    /// On a liquid, pushing aside its own weight of it.
    Floats,
}

/// What a design is made from: exactly one.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Made {
    /// A build recipe (`sse.build/1`).
    Build(Value),
    /// A design with no parts yet: a ship record (sse-nav `Ship`), with an
    /// optional `marks` map saying of each figure whether it is `authored`
    /// or `imported`; what is aboard comes from the craft.
    Stated(Value),
    /// A pack ship, by id.
    Of(String),
}

/// A pack a design's parts come from, pinned (`id@version#hex` is its
/// fingerprint, `sse_pack::PackManifest::fingerprint`).
#[derive(Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackPin {
    pub id: String,
    pub version: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub fingerprint: String,
}

/// How a design is fitted out.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FitOut {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crew: Option<u32>,
    /// Fittings (palette `fittings` ids) by count.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub fittings: BTreeMap<String, u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shield_g_cm2: Option<f64>,
}

/// The marks a stated figure may carry.
pub const STATED_MARKS: &[&str] = &["authored", "imported"];

/// Caps on untrusted designs (design section 9.1).
pub const MAX_PARTS_IN_BUILD: usize = 2000;
pub const MAX_PINS: usize = 32;

/// What a craft has aboard now: kept on the craft, never on its design.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Aboard {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crew: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cargo_t: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub propellant_t: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fuel_shares: Option<BTreeMap<String, f64>>,
}

fn non_negative(what: &str, v: Option<f64>) -> Result<(), String> {
    match v {
        Some(x) if !(x.is_finite() && x >= 0.0) => {
            Err(format!("{what} must be zero or more, got {x}"))
        }
        _ => Ok(()),
    }
}

impl Design {
    /// Read and check a design.
    pub fn read(v: &Value) -> Result<Design, String> {
        let d: Design = serde_json::from_value(v.clone()).map_err(|e| format!("design: {e}"))?;
        d.check()?;
        Ok(d)
    }

    /// What is wrong with it, if anything (the sums check the rest).
    pub fn check(&self) -> Result<(), String> {
        if self.format != FORMAT {
            return Err(format!("format must be {FORMAT}, got {:?}", self.format));
        }
        if self.id.is_empty() {
            return Err("a design needs an id".into());
        }
        if let Some(s) = &self.sizes {
            s.check()?;
        }
        match &self.made {
            Made::Build(b) if !b.is_object() => {
                return Err("made.build must be a build recipe".into())
            }
            Made::Stated(s) if !s.is_object() => {
                return Err("made.stated must be a ship record".into())
            }
            Made::Of(id) if id.is_empty() => return Err("made.of must name a ship".into()),
            Made::Build(b) => {
                let n = b["parts"].as_array().map_or(0, Vec::len);
                if n > MAX_PARTS_IN_BUILD {
                    return Err(format!("a build holds at most {MAX_PARTS_IN_BUILD} parts"));
                }
            }
            Made::Stated(s) => {
                if let Some(m) = s.get("marks") {
                    let m = m.as_object().ok_or("made.stated marks must be a map")?;
                    for (k, v) in m {
                        let v = v.as_str().unwrap_or("");
                        if !STATED_MARKS.contains(&v) {
                            return Err(format!(
                                "made.stated mark of {k} must be authored or imported, got {v:?}"
                            ));
                        }
                    }
                }
            }
            _ => {}
        }
        if self.parts_from.len() > MAX_PINS {
            return Err(format!("at most {MAX_PINS} parts packs"));
        }
        for p in &self.parts_from {
            if p.id.is_empty() || p.version.is_empty() {
                return Err("a parts pack is pinned by id and version".into());
            }
        }
        if let Some(y) = self.year {
            if !(-100_000..=1_000_000).contains(&y) {
                return Err(format!("year {y} is out of range"));
            }
        }
        if let Some(f) = &self.fit_out {
            non_negative("fit_out shield", f.shield_g_cm2)?;
        }
        crate::states::check(&self.states)?;
        if !self.states.is_empty() && !matches!(self.made, Made::Build(_)) {
            for s in &self.states {
                if !s.mounts.is_empty() || !s.poses.is_empty() {
                    return Err(format!(
                        "state {}: a design with no parts has no mounts or poses, only spin",
                        s.id
                    ));
                }
            }
        }
        if self.name.chars().count() > 120 || self.about.chars().count() > 4000 {
            return Err("name or about is too long".into());
        }
        Ok(())
    }

    /// What `ship_sums` reads: the ship record (stated, without its marks,
    /// or a pack ship's id) or the build recipe.
    pub fn ship_or_build(&self) -> (Option<Value>, Option<Value>) {
        match &self.made {
            Made::Build(b) => (None, Some(b.clone())),
            Made::Stated(s) => {
                let mut s = s.clone();
                if let Some(o) = s.as_object_mut() {
                    o.remove("marks");
                }
                (Some(s), None)
            }
            Made::Of(id) => (Some(Value::String(id.clone())), None),
        }
    }

    /// The design for a reader: its name, class, look and model (what it is
    /// made from is answered as the ship record).
    pub fn about(&self) -> Value {
        let mut v = serde_json::json!({
            "id": self.id,
            "name": self.name,
            "class": self.class,
            "look": self.look,
            "model": self.model,
            "made": match self.made { Made::Build(_) => "build", Made::Stated(_) => "stated", Made::Of(_) => "of" },
            "year": self.year,
            "parts_from": self.parts_from,
        });
        if !self.states.is_empty() {
            v["states"] = serde_json::json!(self.states.iter().map(|s| &s.id).collect::<Vec<_>>());
        }
        v
    }
}

impl Aboard {
    pub fn check(&self) -> Result<(), String> {
        non_negative("cargo", self.cargo_t)?;
        non_negative("propellant", self.propellant_t)?;
        if let Some(m) = &self.fuel_shares {
            for (k, v) in m {
                non_negative(&format!("fuel share {k}"), Some(*v))?;
            }
        }
        Ok(())
    }

    /// A build's room is sized for who and what is aboard.
    pub fn onto_recipe(&self, r: &mut Recipe) {
        if self.crew.is_some() {
            r.crew = self.crew;
        }
        if self.cargo_t.is_some() {
            r.cargo_t = self.cargo_t;
        }
    }

    /// The ship as it is now: its crew, cargo and propellant.
    pub fn onto_ship(&self, s: &mut Ship) {
        if self.crew.is_some() {
            s.crew = self.crew;
        }
        if self.cargo_t.is_some() {
            s.cargo_t = self.cargo_t;
        }
        if self.propellant_t.is_some() {
            s.propellant_t = self.propellant_t;
        }
        if self.fuel_shares.is_some() {
            s.fuel_shares = self.fuel_shares.clone();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn design(vehicle: Value) -> Result<Design, serde_json::Error> {
        serde_json::from_value(serde_json::json!({
            "id": "x", "name": "x", "class": "vehicle", "vehicle": vehicle,
            "made": { "stated": { "name": "x", "dry_t": 1.0 } },
        }))
    }

    /// How a vehicle moves is one choice, and none of them is assumed.
    #[test]
    fn a_vehicle_says_how_it_moves() {
        for (word, moves) in [
            ("rolls", Moves::Rolls),
            ("flies_on_air", Moves::FliesOnAir),
            ("flies_on_thrust", Moves::FliesOnThrust),
            ("floats", Moves::Floats),
        ] {
            let d = design(serde_json::json!({ "moves": word })).unwrap();
            assert_eq!(d.vehicle.map(|v| v.moves), Some(moves));
        }
        assert!(design(serde_json::json!({ "moves": "hovers" })).is_err());
        assert!(design(serde_json::json!({})).is_err());
    }
}
