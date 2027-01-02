//! LA5: a craft held up by a bag of light gas, in any air. It hangs where the
//! air its full bag pushes aside weighs as much as all of it: bag, gas and what
//! hangs under it. One Archimedes does for a boat and a balloon
//! (`sse.float.held_up`), and one gas law for the air outside and the gas
//! inside (`sse.air.ideal_gas_density`).
//!
//! The bag is slack as it leaves the ground and swells as the air thins. Full,
//! it can push no more air aside, so that is where it stops climbing.

use crate::base::GAS_DENSITY;
use crate::sums::run;
use serde::{Deserialize, Serialize};

/// A gas bag, from its own part's figures.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Bag {
    pub name: String,
    /// All it holds when full, m³.
    pub volume_m3: f64,
    /// What lifts: a gas of this molar mass, kg/mol.
    pub gas_molar_kg: f64,
    /// How much hotter than the air outside it is kept, K.
    #[serde(default)]
    pub hotter_k: f64,
    /// How much harder than the air outside it presses when full, Pa.
    #[serde(default)]
    pub over_pa: f64,
    /// The hottest its cloth can stand, K, where it says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub most_k: Option<f64>,
}

/// The air at one height.
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize)]
pub struct AirHere {
    pub pressure_pa: f64,
    pub temperature_k: f64,
    pub density_kg_m3: f64,
}

/// Where it hangs, or why it does not.
#[derive(Clone, PartialEq, Debug, Serialize)]
#[serde(tag = "is", rename_all = "snake_case")]
pub enum Held {
    Floats {
        /// Over the same zero as the air is given by, m.
        height_m: f64,
        air: AirHere,
        gas_kg: f64,
        /// Bag, gas and all that hangs under it, kg.
        all_kg: f64,
        /// How full the bag is at the ground, where the ground is not too hot for it.
        #[serde(skip_serializing_if = "Option::is_none")]
        full_at_ground: Option<f64>,
        /// It can rise from the ground itself: its cloth stands the heat all the way.
        from_ground: bool,
    },
    /// Even the thickest air there, at the ground, does not hold it up.
    TooHeavy { lifts_kg: f64, weighs_kg: f64 },
    /// The air that would hold it up is hotter than its cloth stands.
    TooHot { air_k: f64, most_k: f64 },
}

/// How close the height is found, m.
const NEAR_M: f64 = 1.0;

/// Where a bag carrying `hung_kg` (its own cloth with it) hangs in this air, between the ground and `top_m`.
// plumbing: a search by halves for the height where the block's net lift is none, and the gas's weight from its volume
pub fn held(
    b: &Bag,
    hung_kg: f64,
    gravity_m_s2: f64,
    ground_m: f64,
    top_m: f64,
    air: &dyn Fn(f64) -> AirHere,
) -> Held {
    let gas = |a: &AirHere| -> f64 {
        let [rho] = run(
            GAS_DENSITY,
            &[
                a.pressure_pa + b.over_pa,
                b.gas_molar_kg,
                a.temperature_k + b.hotter_k,
            ],
        );
        rho * b.volume_m3
    };
    // Push up less weight, N, with the bag full at this height.
    let net = |z: f64| -> f64 {
        let a = air(z);
        let [_, n] = run(
            "sse.float.held_up",
            &[
                a.density_kg_m3,
                b.volume_m3,
                hung_kg + gas(&a),
                gravity_m_s2,
            ],
        );
        n
    };
    let at_ground = air(ground_m);
    let spare = net(ground_m);
    if spare <= 0.0 || spare.is_nan() {
        return Held::TooHeavy {
            lifts_kg: (at_ground.density_kg_m3 * b.volume_m3 - gas(&at_ground)).max(0.0),
            weighs_kg: hung_kg,
        };
    }
    let (mut low, mut high) = (ground_m, top_m.max(ground_m));
    while high - low > NEAR_M {
        let mid = 0.5 * (low + high);
        if net(mid) > 0.0 {
            low = mid;
        } else {
            high = mid;
        }
    }
    let here = air(low);
    let stands = |a: &AirHere| b.most_k.is_none_or(|m| a.temperature_k + b.hotter_k <= m);
    if let (false, Some(most_k)) = (stands(&here), b.most_k) {
        return Held::TooHot {
            air_k: here.temperature_k + b.hotter_k,
            most_k,
        };
    }
    let gas_kg = gas(&here);
    let from_ground = stands(&at_ground);
    Held::Floats {
        height_m: low,
        air: here,
        gas_kg,
        all_kg: hung_kg + gas_kg,
        full_at_ground: from_ground.then(|| gas_kg / gas(&at_ground)),
        from_ground,
    }
}

impl Held {
    /// What a game master is told, heights over the ground.
    pub fn words(&self, world: &str, ground_m: f64) -> String {
        match self {
            Held::Floats {
                height_m,
                air,
                from_ground,
                ..
            } => {
                let km = (height_m - ground_m) / 1000.0;
                let high = if km < 10.0 {
                    format!("{km:.1} km")
                } else {
                    format!("{km:.0} km")
                };
                format!(
                    "Its gas bag holds it up about {high} over the ground on {world}, where it is {:.0} °C and the air presses {} bar.{}",
                    air.temperature_k - sse_core::sheet::T0C,
                    crate::balloon::few(air.pressure_pa / 1.0e5),
                    if *from_ground {
                        ""
                    } else {
                        " It has to be filled on the way down: the ground is too hot for its cloth."
                    }
                )
            }
            Held::TooHeavy {
                lifts_kg,
                weighs_kg,
            } => format!(
                "Its gas bag cannot hold it up on {world}: even at the ground it lifts {} kg of the {} kg it weighs.",
                few(*lifts_kg),
                few(*weighs_kg)
            ),
            Held::TooHot { air_k, most_k } => format!(
                "Its gas bag would float on {world} only in air of {:.0} °C, and its cloth stands {:.0} °C.",
                air_k - sse_core::sheet::T0C,
                most_k - sse_core::sheet::T0C
            ),
        }
    }
}

/// Two figures that mean something, and no more.
fn few(v: f64) -> String {
    if v >= 10.0 {
        format!("{v:.0}")
    } else if v >= 1.0 {
        format!("{v:.1}")
    } else if v >= 0.01 {
        format!("{v:.2}")
    } else {
        format!("{v:.4}")
    }
}
