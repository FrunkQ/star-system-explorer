//! YD19: a design's states summed one by one (the Shipyard design section
//! 21 point 3): each state's build as it stands (released mounts gone), its
//! mass and push from the same ship sums, and for a spinning state the
//! gravity felt at each deck, against the comfortable spin. The stress and
//! heat cases per state join with YD15.

use crate::err;
use crate::protocol::Response;
use crate::ship_sums::{answer, Ask};
use serde_json::{json, Value as J};
use sse_nav::build::{Recipe, ShipParts};
use sse_nav::design::{Design, Made};
use sse_nav::states::{self, State};

/// The sums of one build, as `ship_sums` answers them.
fn sum(
    parts: &ShipParts,
    reference: &sse_reference::Reference,
    r: &Recipe,
    year: Option<f64>,
) -> Result<J, Response> {
    let b = serde_json::to_value(r).expect("plain");
    answer(
        parts,
        reference,
        Ask {
            ship: None,
            build: Some(&b),
            year,
            shell_m2: None,
            waste_per_jet: None,
            legs: None,
            refuel: false,
            reserve: None,
            engine_n: None,
            aboard: None,
        },
    )
}

fn wet_t(s: &J) -> f64 {
    s["record"]["wet_t"].as_f64().unwrap_or(0.0)
}

/// Check a design's states against its build and the palette in force.
pub(crate) fn check(d: &Design, parts: &ShipParts) -> Result<(), String> {
    if let Made::Build(b) = &d.made {
        if !d.states.is_empty() {
            let r: Recipe = serde_json::from_value(b.clone()).map_err(|e| format!("build: {e}"))?;
            states::check_against(&d.states, &r, &parts.palette)?;
        }
    }
    Ok(())
}

/// A design's build as a recipe; none for a design with no parts.
pub(crate) fn recipe_of(d: &Design) -> Result<Option<Recipe>, Response> {
    match &d.made {
        Made::Build(b) => read_recipe(b).map(Some),
        _ => Ok(None),
    }
}

pub(crate) fn read_recipe(b: &J) -> Result<Recipe, Response> {
    serde_json::from_value(b.clone()).map_err(|e| err("bad_design", format!("build: {e}")))
}

/// Check states given beside a build (the Shipyard's, not yet kept).
pub(crate) fn check_given(
    states: &[State],
    recipe: &Recipe,
    parts: &ShipParts,
) -> Result<(), Response> {
    states::check(states)
        .and_then(|()| states::check_against(states, recipe, &parts.palette))
        .map_err(|m| err("bad_design", m))
}

/// The build as it stands in the state `id`, for a craft that is in it.
pub(crate) fn standing(states: &[State], recipe: &Recipe, id: &str) -> Result<Recipe, Response> {
    let s = states
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| err("unknown_state", format!("the design has no state {id:?}")))?;
    Ok(states::recipe_in(recipe, s))
}

/// Each state, summed. `whole` is the ship's own sums (the state as built),
/// used for a design with no parts.
pub(crate) fn sums(
    all: &[State],
    recipe: Option<&Recipe>,
    parts: &ShipParts,
    reference: &sse_reference::Reference,
    year: Option<f64>,
    whole: &J,
) -> Result<J, Response> {
    let g0 = sse_physics::constant_or_base("g0").unwrap_or(f64::NAN);
    let comfort_rpm = parts.limits.as_ref().map(|l| l.spin_rpm);
    let mut out = vec![];
    for s in all {
        let (here, r_here) = match recipe {
            Some(r) => {
                let rs = states::recipe_in(r, s);
                (sum(parts, reference, &rs, year)?, Some(rs))
            }
            None => (whole.clone(), None),
        };
        let rec = &here["record"];
        let mut row = json!({
            "id": s.id, "name": s.name,
            "parts": r_here.as_ref().map(|r| r.parts.len()),
            "released": s.mounts.iter().filter(|(_, m)| m.released()).map(|(k, _)| k).collect::<Vec<_>>(),
            "let_out": s.mounts.iter().filter_map(|(k, m)| m.let_out_m().map(|l| json!({"mount": k, "m": l}))).collect::<Vec<_>>(),
            "poses": s.poses,
            "wet_t": rec["wet_t"], "dry_t": rec["dry_t"], "accel_g": rec["accel_g"],
            "exhaust_km_s": rec["exhaust_km_s"],
            "thrust_n": here["totals"]["thrust_n"],
        });
        if let Some(sp) = s.spin.as_ref().filter(|sp| sp.rpm > 0.0) {
            row["spin"] = spin(
                s,
                sp,
                r_here.as_ref(),
                parts,
                reference,
                year,
                g0,
                comfort_rpm,
            )?;
        }
        row["to"] = json!(s
            .to
            .iter()
            .map(|c| {
                let to = all.iter().find(|x| x.id == c.state).expect("checked");
                json!({"state": c.state, "s": c.s, "one_way": states::one_way(s, to)})
            })
            .collect::<Vec<_>>());
        out.push(row);
    }
    Ok(J::Array(out))
}

/// A spinning state: the felt gravity at each deck.
#[allow(clippy::too_many_arguments)]
fn spin(
    s: &State,
    sp: &states::Spin,
    r: Option<&Recipe>,
    parts: &ShipParts,
    reference: &sse_reference::Reference,
    year: Option<f64>,
    g0: f64,
    comfort_rpm: Option<f64>,
) -> Result<J, Response> {
    let habitats = |r: &Recipe| -> Vec<(String, String)> {
        r.parts
            .iter()
            .filter_map(|b| {
                parts
                    .palette
                    .parts
                    .get(&b.part)
                    .filter(|p| p.kind == "habitat")
                    .map(|p| (b.key.clone(), p.name.clone()))
            })
            .collect()
    };
    let deck = |key: &str, name: &str, radius: f64, how: &str| {
        let g = states::felt_gravity(sp.rpm, radius) / g0;
        json!({"part": key, "name": name, "radius_m": radius, "felt_g": g, "how": how})
    };
    let let_out: Vec<(&String, f64)> = s
        .mounts
        .iter()
        .filter_map(|(k, m)| m.let_out_m().map(|l| (k, l)))
        .collect();
    let mut decks = vec![];
    let mut why = String::new();
    // Two sides on one cable turn about their shared centre of mass, whatever
    // radius the design states for its decks: where that is, for the picture.
    let mut about = J::Null;
    let mut two = None;
    if let (Some(r), [(key, length)]) = (r, let_out.as_slice()) {
        let (near, far) = states::sides(r, key);
        let (m_near, m_far) = (
            wet_t(&sum(parts, reference, &near, year)?),
            wet_t(&sum(parts, reference, &far, year)?),
        );
        if m_near + m_far > 0.0 {
            let (r_near, r_far) = states::lever(*length, m_near * 1000.0, m_far * 1000.0);
            about = json!({"mount": key, "near_m": r_near, "far_m": r_far});
        }
        two = Some((near, far, m_near, m_far, *key, *length));
    }
    if let Some(radius) = sp.radius_m {
        let named = r.map(habitats).unwrap_or_default();
        if named.is_empty() {
            decks.push(deck("", "the hull", radius, "the radius the design states"));
        }
        for (k, n) in named {
            decks.push(deck(&k, &n, radius, "the radius the design states"));
        }
    } else if let Some((near, far, m_near, m_far, key, length)) = two {
        let (r_near, r_far) = states::lever(length, m_near * 1000.0, m_far * 1000.0);
        let how = format!(
            "{m_near:.1} t and {m_far:.1} t {length} m apart on {key}: each turns about their shared centre of mass"
        );
        for (side, radius) in [(&near, r_near), (&far, r_far)] {
            let named = habitats(side);
            if named.is_empty() {
                continue;
            }
            for (k, n) in named {
                decks.push(deck(&k, &n, radius, &how));
            }
        }
        if decks.is_empty() {
            why = "no crew rooms on either side to feel it".into();
        }
    } else {
        why = "give the spin a radius, or let out one mount so its sides set it".into();
    }
    Ok(json!({
        "rpm": sp.rpm, "axis": sp.axis, "about": about, "decks": decks, "why": why,
        "comfort_rpm": comfort_rpm,
        "comfortable": comfort_rpm.map(|c| sp.rpm <= c),
        "blocks": [states::SPIN_GRAVITY, states::SPIN_LEVER],
    }))
}
