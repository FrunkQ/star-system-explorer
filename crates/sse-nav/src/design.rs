//! One ship design record (SD1, `sse.ship.design/1`): what a ship is, apart
//! from what is aboard it now. A design is made from one of three things: a
//! build recipe (`sse.build/1`, the builder's parts), a ship record's design
//! part (masses, engines against the stacked packs' engines, power, shield,
//! aero, landing gear, fuels), or a pack ship by id. Nothing rides beside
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

pub const FORMAT: &str = "sse.ship.design/1";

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
    pub made: Made,
    /// The designer's drawing recipe (`{style, seed, overrides?}`): presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub look: Option<Value>,
    /// A model asset the GM gave it (an asset reference): presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
}

fn format() -> String {
    FORMAT.into()
}

/// What a design is made from: exactly one.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Made {
    /// A build recipe (`sse.build/1`).
    Build(Value),
    /// A ship record (sse-nav `Ship`); what is aboard comes from the craft.
    Ship(Value),
    /// A pack ship, by id.
    Of(String),
}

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
        match &self.made {
            Made::Build(b) if !b.is_object() => {
                return Err("made.build must be a build recipe".into())
            }
            Made::Ship(s) if !s.is_object() => return Err("made.ship must be a ship record".into()),
            Made::Of(id) if id.is_empty() => return Err("made.of must name a ship".into()),
            _ => {}
        }
        Ok(())
    }

    /// The design for a reader: its name, class, look and model (what it is
    /// made from is answered as the ship record).
    pub fn about(&self) -> Value {
        serde_json::json!({
            "id": self.id,
            "name": self.name,
            "class": self.class,
            "look": self.look,
            "model": self.model,
            "made": match self.made { Made::Build(_) => "build", Made::Ship(_) => "ship", Made::Of(_) => "of" },
        })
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
