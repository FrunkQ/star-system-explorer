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
use sse_nav::states::{self, Spin, State};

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
        let c = Case {
            s,
            r: r_here.as_ref(),
            parts,
            reference,
            year,
            g0,
            comfort_rpm: parts.limits.as_ref().map(|l| l.spin_rpm),
        };
        let whole = match s.spin.as_ref().filter(|sp| sp.turns()) {
            Some(sp) => Some(c.spin(sp)?),
            None => None,
        };
        if !s.sections.is_empty() {
            let rpm = whole.as_ref().and_then(|w| w["rpm"].as_f64());
            c.sections(rpm.unwrap_or(0.0), &mut row)?;
        }
        if let Some(w) = whole {
            row["spin"] = w;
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

/// A crew room that turns: its key and name, how far out it is, and how that
/// is known.
type Deck = (String, String, f64, String);

const STATED: &str = "the radius the design states";
const MEASURED: &str = "its floor, measured on the build";

/// One state and what its spins are summed with.
struct Case<'a> {
    s: &'a State,
    /// The build as it stands in it.
    r: Option<&'a Recipe>,
    parts: &'a ShipParts,
    reference: &'a sse_reference::Reference,
    year: Option<f64>,
    g0: f64,
    comfort_rpm: Option<f64>,
}

impl Case<'_> {
    fn habitats(&self, r: &Recipe) -> Vec<(String, String)> {
        r.parts
            .iter()
            .filter_map(|b| {
                self.parts
                    .palette
                    .parts
                    .get(&b.part)
                    .filter(|p| p.kind == "habitat")
                    .map(|p| (b.key.clone(), p.name.clone()))
            })
            .collect()
    }

    fn tonnes(&self, r: &Recipe) -> Result<f64, Response> {
        Ok(wet_t(&sum(self.parts, self.reference, r, self.year)?))
    }

    /// The rate of a spin and the gravity felt at its decks. `with_rpm` is the
    /// turn of what it is on, in its own sense: what is felt is of the two
    /// together, so a gravity asked for is met by both.
    fn row(&self, sp: &Spin, decks: &[Deck], with_rpm: f64, mut why: String) -> J {
        let reach = decks.iter().map(|d| d.2).reduce(f64::max);
        let rpm = match sp.felt_g {
            Some(_) => sp.rpm_at(reach, self.g0).map(|n| n - with_rpm),
            None => Some(sp.rpm),
        };
        if rpm.is_none() && why.is_empty() {
            why = "say how far out the floor is and the rate follows".into();
        }
        let all = rpm.map(|n| (n + with_rpm).abs());
        let decks: Vec<J> = decks
            .iter()
            .map(|(key, name, radius, how)| {
                let g = states::felt_gravity(all.unwrap_or(0.0), *radius) / self.g0;
                json!({"part": key, "name": name, "radius_m": radius, "felt_g": g, "how": how})
            })
            .collect();
        json!({
            "rpm": rpm, "axis": sp.axis, "decks": decks, "why": why,
            "comfort_rpm": self.comfort_rpm,
            "comfortable": self.comfort_rpm.zip(all).map(|(c, n)| n <= c),
        })
    }

    /// The decks where a design says they are: each crew room at its own floor
    /// or the one radius given for all, or what turns by its own name where no
    /// room is aboard.
    fn stated(sp: &Spin, named: Vec<(String, String)>, else_name: &str) -> Vec<Deck> {
        if named.is_empty() {
            let out = sp.floors_m.values().copied().reduce(f64::max);
            return out
                .map(|m| (m, MEASURED))
                .or(sp.radius_m.map(|m| (m, STATED)))
                .map(|(m, how)| (String::new(), else_name.into(), m, how.into()))
                .into_iter()
                .collect();
        }
        named
            .into_iter()
            .filter_map(|(k, n)| match (sp.floors_m.get(&k), sp.radius_m) {
                (Some(m), _) => Some((k, n, *m, MEASURED.into())),
                (None, Some(m)) => Some((k, n, m, STATED.into())),
                (None, None) => None,
            })
            .collect()
    }

    /// The whole ship turning: the felt gravity at each deck that is not in a
    /// section with a turn of its own.
    fn spin(&self, sp: &Spin) -> Result<J, Response> {
        let let_out: Vec<(&String, f64)> = self
            .s
            .mounts
            .iter()
            .filter_map(|(k, m)| m.let_out_m().map(|l| (k, l)))
            .collect();
        let apart = self
            .r
            .map(|r| states::turning_with(r, &self.s.sections))
            .unwrap_or_default();
        let named = |r: &Recipe| {
            let mut all = self.habitats(r);
            all.retain(|(k, _)| !apart.contains_key(k));
            all
        };
        let mut decks: Vec<Deck> = vec![];
        let mut why = String::new();
        // Two sides on one cable turn about their shared centre of mass, whatever
        // radius the design states for its decks: where that is, for the picture.
        let mut about = J::Null;
        let mut two = None;
        if let (Some(r), [(key, length)]) = (self.r, let_out.as_slice()) {
            let (near, far) = states::sides(r, key);
            let (m_near, m_far) = (self.tonnes(&near)?, self.tonnes(&far)?);
            let (r_near, r_far) = states::lever(*length, m_near * 1000.0, m_far * 1000.0);
            if m_near + m_far > 0.0 {
                about = json!({"mount": key, "near_m": r_near, "far_m": r_far});
            }
            let how = format!(
                "{m_near:.1} t and {m_far:.1} t {length} m apart on {key}: each turns about their shared centre of mass"
            );
            two = Some(([(near, r_near), (far, r_far)], how));
        }
        let given = Self::stated(sp, self.r.map(named).unwrap_or_default(), "the hull");
        if !given.is_empty() {
            decks = given;
        } else if let Some((sides, how)) = two {
            for (side, radius) in &sides {
                for (k, n) in named(side) {
                    decks.push((k, n, *radius, how.clone()));
                }
            }
            if decks.is_empty() {
                why = "no crew rooms on either side to feel it".into();
            }
        } else {
            why = "give the spin a radius, or let out one mount so its sides set it".into();
        }
        let mut row = self.row(sp, &decks, 0.0, why);
        row["about"] = about;
        row["blocks"] = json!([states::SPIN_GRAVITY, states::SPIN_LEVER, states::SPIN_RATE]);
        Ok(row)
    }

    /// The sections that turn by themselves on a ship turning at `ship_rpm`,
    /// each summed, and how much of their turning is left over between them.
    fn sections(&self, ship_rpm: f64, out: &mut J) -> Result<(), Response> {
        let Some(r) = self.r else { return Ok(()) };
        let with = states::turning_with(r, &self.s.sections);
        let line = |a: Option<[f64; 3]>| {
            let a = a.unwrap_or([1.0, 0.0, 0.0]);
            let n = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt();
            a.map(|x| x / n)
        };
        let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        let ship = line(self.s.spin.as_ref().and_then(|s| s.axis));
        let mut rows = vec![];
        // Their angular momentum, together and one by one: none where a part of it is not known.
        let mut sum_h = Some(([0.0; 3], 0.0));
        for (i, x) in self.s.sections.iter().enumerate() {
            let mut own = r.clone();
            own.parts.retain(|b| with.get(&b.key) == Some(&i));
            // Let go in this state, so there is nothing to turn.
            if own.parts.is_empty() {
                continue;
            }
            let axis = line(x.spin.axis);
            let along = dot(axis, ship);
            let mut why = String::new();
            let on = if ship_rpm == 0.0 || along.abs() > 0.999 {
                ship_rpm * along.signum()
            } else {
                why =
                    "the ship turns another way as well, which is left out of the weight felt here"
                        .into();
                0.0
            };
            let decks = Self::stated(&x.spin, self.habitats(&own), "the floor");
            let reach = decks.iter().map(|d| d.2).reduce(f64::max);
            let mut row = self.row(&x.spin, &decks, on, why);
            row["parts"] = json!(x.parts);
            row["turns_with_it"] = json!(own.parts.len());
            for b in &mut own.parts {
                if b.on.as_ref().is_some_and(|o| with.get(o) != Some(&i)) {
                    b.on = None;
                }
            }
            let kg = self.tonnes(&own)? * 1000.0;
            row["wet_t"] = json!(kg / 1000.0);
            sum_h = match (sum_h, reach, row["rpm"].as_f64()) {
                (Some((v, all)), Some(m), Some(n)) if kg > 0.0 => {
                    let h = states::part_momentum(kg, m, n);
                    let v = [0, 1, 2].map(|j| v[j] + axis[j] * h);
                    Some((v, all + h.abs()))
                }
                _ => None,
            };
            rows.push(row);
        }
        out["sections"] = json!(rows);
        out["turning_left"] = json!(sum_h
            .filter(|(_, all)| *all > 0.0)
            .map(|(v, all)| dot(v, v).sqrt() / all));
        Ok(())
    }
}
