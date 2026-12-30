//! V3's megastructures (MG1). V3 keeps one as a construct with a `megaType`
//! and only the knobs its game master moved (`megaParams`); SSE4 keeps the
//! same kinds, under the same names, as a construct whose design is a form
//! and the settings chosen (base-ships `built_forms`). Only units change
//! here: what each one does is worked out by SSE4's own blocks.

use serde_json::{json, Map, Value as Json};
use sse_core::quantity::consts::{AU, C};

/// What V3 calls each kind, and what SSE4 does, with how V3's knobs read.
struct Kind {
    v3: &'static str,
    ours: &'static str,
    /// Right round what it stands by: V3 places it by its orbit.
    round: bool,
    knobs: &'static [Knob],
}

/// V3's name for a knob, ours, and one of theirs in ours.
type Knob = (&'static str, &'static str, f64);

const RADIUS: Knob = ("radiusAU", "radius_m", AU);
const COVER: Knob = ("densityFrac", "cover", 1.0);
const POWER: Knob = ("efficiencyFrac", "efficiency", 1.0);

const KINDS: [Kind; 11] = [
    Kind {
        v3: "space-elevator",
        ours: "space-elevator",
        round: false,
        knobs: &[],
    },
    Kind {
        v3: "planetary-torus",
        ours: "planetary-torus",
        round: true,
        knobs: &[
            ("ringRadiusKm", "radius_m", 1e3),
            ("widthKm", "width_m", 1e3),
        ],
    },
    Kind {
        v3: "ringworld",
        ours: "ringworld",
        round: true,
        knobs: &[RADIUS, ("widthKm", "width_m", 1e3)],
    },
    Kind {
        v3: "dyson-sphere",
        ours: "dyson-sphere",
        round: true,
        knobs: &[RADIUS, ("coveragePct", "cover", 0.01)],
    },
    Kind {
        v3: "dyson-swarm",
        ours: "dyson-swarm",
        round: true,
        knobs: &[RADIUS, COVER, POWER],
    },
    Kind {
        v3: "energy-collector",
        ours: "energy-collector",
        round: true,
        knobs: &[RADIUS, COVER, POWER],
    },
    Kind {
        v3: "death-star",
        ours: "battle-station",
        round: false,
        knobs: &[
            ("diameterKm", "radius_m", 500.0),
            ("massKg", "mass_kg", 1.0),
        ],
    },
    Kind {
        v3: "soletta",
        ours: "soletta",
        round: false,
        knobs: &[
            ("mirrorDiameterKm", "radius_m", 500.0),
            ("reflectivityFrac", "reflects", 1.0),
        ],
    },
    Kind {
        v3: "shkadov-thruster",
        ours: "shkadov-thruster",
        round: true,
        knobs: &[RADIUS, ("halfAngleDeg", "coverage", 1.0)],
    },
    Kind {
        v3: "caplan-thruster",
        ours: "caplan-thruster",
        round: true,
        knobs: &[
            RADIUS,
            COVER,
            ("massFlowKgPerS", "mass_flow_kg_s", 1.0),
            ("jetSpeedFracC", "jet_speed_m_s", C),
        ],
    },
    Kind {
        v3: "birch-planet",
        ours: "birch-planet",
        round: true,
        knobs: &[RADIUS],
    },
];

/// A V3 construct read as one of ours: its design, and the knobs moved on it
/// that ours has no setting for. None where it is no megastructure SSE4 has.
pub(crate) fn form(n: &Map<String, Json>) -> Option<(Json, Vec<String>)> {
    let t = n.get("megaType").and_then(Json::as_str)?;
    let k = KINDS.iter().find(|k| k.v3 == t)?;
    let mut settings = Map::new();
    let mut lost = vec![];
    for (name, v) in n
        .get("megaParams")
        .and_then(Json::as_object)
        .into_iter()
        .flatten()
    {
        let Some(v) = v.as_f64().filter(|v| v.is_finite()) else {
            continue;
        };
        match k.knobs.iter().find(|(theirs, _, _)| theirs == name) {
            Some((_, ours, one)) => {
                settings.insert((*ours).into(), json!(v * one));
            }
            None => lost.push(format!("{name} {v}")),
        }
    }
    // How far out it stands is its orbit's to say, as on V3's own map.
    let out = n
        .get("orbit")
        .and_then(|o| o.get("elements"))
        .and_then(|e| e.get("a_AU"))
        .and_then(Json::as_f64)
        .filter(|a| a.is_finite() && *a > 0.0);
    if let Some(a) = out {
        if k.round {
            settings.insert("radius_m".into(), json!(a * AU));
        } else if matches!(k.ours, "battle-station" | "soletta") {
            settings.insert("distance_m".into(), json!(a * AU));
        }
    }
    let mut form = Map::from_iter([("type".to_string(), json!(k.ours))]);
    if !settings.is_empty() {
        form.insert("settings".into(), Json::Object(settings));
    }
    Some((json!({ "form": form }), lost))
}
