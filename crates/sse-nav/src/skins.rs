//! What a build's parts are kept at from within (TV12a), so that a picture
//! of their heat tells a cold tank from a cabin or a radiator at work: a
//! tank is as cold as what it holds, a cabin as warm as its people like it,
//! and a radiator as hot as the heat it is given to shed. How warm each
//! side of a hull then is depends on the light it stands in, which is the
//! picture's to know (renderer `gpu-space-heat.ts`).

use crate::build::{Recipe, ShipParts};
use serde::{Deserialize, Serialize};

/// base-ships `ship_design.tanks`: what keeps a tank's cold in.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct TankRule {
    /// Heat let through a square metre of its cover for each kelvin across it.
    pub u_w_m2_k: f64,
}

/// One part's heat from within.
#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Skin {
    pub key: String,
    /// What it is kept at inside, K, and what its wall lets through.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub within_k: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub u_w_m2_k: Option<f64>,
    /// What the heat it sheds alone would keep it at, K: always, and what the
    /// drive's adds while it burns.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sheds_k: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub burning_k: Option<f64>,
}

fn good(x: f64) -> Option<f64> {
    (x.is_finite() && x > 0.0).then_some(x)
}

/// The parts that keep their own heat or cold. `stored_k`: how cold the data
/// sheet keeps a fuel; `drive_k`: what the drive's radiators run at (0: its
/// heat leaves with its exhaust).
pub fn skins(
    r: &Recipe,
    parts: &ShipParts,
    drive_k: f64,
    stored_k: &dyn Fn(&str) -> Option<f64>,
) -> Vec<Skin> {
    let home = parts.base.as_ref().and_then(|b| {
        let k = b.people.first().and_then(|p| good(p.inside_k))?;
        Some((k, good(b.heat.u_w_m2_k)?))
    });
    r.parts
        .iter()
        .filter_map(|b| {
            let p = parts.palette.parts.get(&b.part)?;
            let key = b.key.clone();
            let kept = |k: f64, u: f64| Skin {
                key: key.clone(),
                within_k: Some(k),
                u_w_m2_k: Some(u),
                ..Skin::default()
            };
            match p.kind.as_str() {
                "habitat" => home.map(|(k, u)| kept(k, u)),
                "tank" | "store" => {
                    let fuel = b
                        .fuel
                        .as_ref()
                        .or(p.holds.as_ref().map(|h| &h.of))
                        .or(r.fuels.first())?;
                    Some(kept(stored_k(fuel)?, good(parts.rules.tanks.u_w_m2_k)?))
                }
                "radiator" => {
                    let sheds_k = parts
                        .station
                        .as_ref()
                        .and_then(|s| good(s.power.radiator_k));
                    let burning_k = good(drive_k);
                    (sheds_k.is_some() || burning_k.is_some()).then(|| Skin {
                        key,
                        sheds_k,
                        burning_k,
                        ..Skin::default()
                    })
                }
                _ => None,
            }
        })
        .collect()
}
