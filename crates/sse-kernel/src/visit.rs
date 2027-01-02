//! `plan_visit` (LA10): one sum for a whole visit to a place on a world, down with its cargo and back up again. It
//! flies nothing itself: `plan_descent` brings the craft down with what it carries, and `plan_ascent` takes up what is
//! then left of it.

use crate::descent::Flies;
use crate::err;
use crate::protocol::Response;
use serde_json::{json, Value as J};
use sse_core::math as m;
use sse_nav::ascent::{Engines, Rocket, Stage};
use sse_nav::descent::Lander;
use sse_nav::figures::{Figures, Push, Stands};

/// Flies a craft down, or a rocket up, at the place the visit is to.
type Down<'a> = &'a dyn Fn(&Flies) -> Result<J, Response>;
type Up<'a> = &'a dyn Fn(&J, f64) -> Result<J, Response>;

pub(crate) struct Ask<'a> {
    pub craft: Flies,
    /// Aboard as it starts down. None: what its maker has it come down with, else full tanks.
    pub propellant_kg: Option<f64>,
    pub cargo_down_kg: f64,
    pub cargo_up_kg: f64,
    /// Given to it on the ground.
    pub refuel_kg: f64,
    /// What it goes up as, where part of it stays behind.
    pub up: Option<J>,
    pub fly_down: Down<'a>,
    pub fly_up: Up<'a>,
}

/// What is asked for on the ground is flown, at most this many times, each but the first with this much to spare.
const TRIES: u32 = 4;
const MORE: f64 = 1.01;

fn bad(why: &str) -> Response {
    err("bad_request", why)
}

fn tonnes(kg: f64) -> String {
    if kg < 1.0e4 {
        format!("{:.1} t", kg / 1000.0)
    } else {
        format!("{:.0} t", kg / 1000.0)
    }
}

/// What it has with it, said after a verb: nothing where it has nothing.
fn with(what: &[(f64, &str)]) -> String {
    let all: Vec<String> = what
        .iter()
        .filter(|(kg, _)| *kg > 0.0)
        .map(|(kg, of)| format!("{} of {of}", tonnes(*kg)))
        .collect();
    if all.is_empty() {
        String::new()
    } else {
        format!(" with {}", all.join(" and "))
    }
}

/// The craft with this aboard and this in its hold, which is taken to sit at the middle of it.
// plumbing: what it carries added to what it weighs
fn laden(c: &Flies, propellant_kg: f64, cargo_kg: f64) -> Flies {
    Flies {
        given: c.given.clone().map(|mut l| {
            let own = l.engine.as_ref().map_or(0.0, |e| e.propellant_kg);
            l.mass_kg += cargo_kg + propellant_kg - own;
            if let Some(e) = l.engine.as_mut() {
                e.propellant_kg = propellant_kg;
            }
            l
        }),
        parts: c.parts.clone().map(|(mut k, r)| {
            k.figures.dry_kg += cargo_kg;
            k.figures.propellant_kg = propellant_kg;
            (k, r)
        }),
        last_blast: c.last_blast,
    }
}

/// Engines by what they push with no air round them, and in the air at sea level where that is known.
fn engines(p: &Push) -> Engines {
    Engines {
        count: 1,
        vacuum_thrust_n: Some(p.thrust_n),
        vacuum_isp_s: Some(p.exhaust_m_s / sse_nav::G0),
        thrust_n: (p.sea_thrust_n > 0.0).then_some(p.sea_thrust_n),
        isp_s: (p.sea_thrust_n > 0.0).then_some(p.sea_exhaust_m_s / sse_nav::G0),
        ..Default::default()
    }
}

/// Why it has no way up that is known, and whether that is a no or only not known yet.
struct Stays(&'static str, String);

/// What is left of it as a rocket of one stage, on the engines that hold it up as it sets down.
// plumbing: its own figures put in the places the climb reads, and the width of a round face of its area
fn as_rocket(f: Option<&Figures>, l: &Lander, dry_kg: f64) -> Result<Rocket, Stays> {
    let no = |why: &str| Err(Stays("no", why.into()));
    let round = |area_m2: f64| 2.0 * m::sqrt(area_m2 / m::PI);
    let (on, length_m, width_m) = match f {
        Some(f) if f.home.is_some() && l.name != f.name => {
            return no("only its capsule comes down, and that has nothing to go back up on")
        }
        Some(f) if f.down.n > 0 => (engines(&f.down), f.width_m, round(f.belly_m2)),
        Some(f) if f.stands == Stands::Wheels && f.wings.is_some() && f.astern.n > 0 => {
            return Err(Stays(
                "unknown",
                "taking off along a runway and climbing on wings is not worked out yet".into(),
            ))
        }
        Some(f) if f.astern.n > 0 => (engines(&f.astern), f.length_m, f.width_m),
        Some(f) if f.blades.is_some() => {
            return no("its blades push on the air, so they cannot take it out of it")
        }
        Some(_) => return no("it has no engines to go back up on"),
        None => match &l.engine {
            Some(e) if !e.on_air => {
                let w = round(l.area_m2);
                let e = Engines {
                    count: 1,
                    thrust_n: Some(e.thrust_n),
                    isp_s: Some(e.isp_s),
                    vacuum_thrust_n: e.vacuum_thrust_n,
                    vacuum_isp_s: e.vacuum_isp_s,
                    ..Default::default()
                };
                (e, w, w)
            }
            _ => return no("it has no engines to go back up on"),
        },
    };
    Ok(Rocket {
        name: l.name.clone(),
        stages: vec![Stage {
            name: l.name.clone(),
            dry_kg,
            engines: vec![on],
            length_m,
            width_m,
            ..Default::default()
        }],
        length_m,
        width_m,
        g_limit: Some(l.g_limit),
        ..Default::default()
    })
}

fn num(v: &J) -> f64 {
    v.as_f64().unwrap_or(0.0)
}

/// What is wrong with a way down or up, in its own words.
fn dangers(v: &J) -> String {
    let all: Vec<&str> = v["hazards"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|h| h["level"] == "danger")
        .filter_map(|h| h["why"].as_str())
        .collect();
    all.join("; ")
}

/// A flight without its moments.
fn kept(mut v: J, flight: &str) -> J {
    if let Some(o) = v[flight].as_object_mut() {
        for k in ["telemetry", "closing", "dropped"] {
            o.remove(k);
        }
    }
    v
}

fn in_orbit(v: &J) -> bool {
    v["verdict"] == "orbit"
}

// plumbing: what is aboard carried from one flight to the next, and trials in order; every law is a block's
pub(crate) fn plan_visit(a: Ask) -> Result<J, Response> {
    let ok = |v: f64| v.is_finite() && v >= 0.0;
    if ![a.cargo_down_kg, a.cargo_up_kg, a.refuel_kg]
        .into_iter()
        .chain(a.propellant_kg)
        .all(ok)
    {
        return Err(bad("propellant, cargo and refuel_kg are zero or more"));
    }
    let f = a.craft.parts.as_ref().map(|(c, _)| &c.figures);
    let makers = a.craft.given.as_ref().and_then(|l| l.engine.as_ref());
    let makers = makers.map(|e| e.propellant_kg);
    let holds_kg = f
        .map_or(0.0, |f| f.propellant_kg)
        .max(makers.unwrap_or(0.0));
    let aboard = a.propellant_kg.or(makers).unwrap_or(holds_kg);
    if aboard > holds_kg * (1.0 + 1e-9) {
        return Err(bad(&format!("its tanks hold {}", tonnes(holds_kg))));
    }
    let down = (a.fly_down)(&laden(&a.craft, aboard, a.cargo_down_kg))?;
    let label = down["label"].as_str().unwrap_or_default().to_string();
    let mut o = json!({
        "body": down["body"], "label": down["label"], "source": down["source"],
        "holds_kg": holds_kg, "comes_down_with_kg": aboard,
    });
    let end = |mut o: J, can: &str, words: String| {
        o["can"] = can.into();
        o["words"] = words.into();
        Ok(o)
    };
    // Out of the orbit it waits in, and back into the same one.
    let orbit = down["left_orbit"].clone();
    let orbit_m = num(&orbit["orbit_m"]);
    o["orbit_m"] = orbit_m.into();
    // Tanks nobody gave a size to are not empty ones: then the burn is left out.
    let too_little = orbit["too_little"] == true;
    if too_little && holds_kg > 0.0 {
        o["down"] = kept(down, "descent");
        return end(
            o,
            "no",
            format!("It has too little propellant aboard to leave its orbit for {label}."),
        );
    }
    let aboard = if too_little {
        aboard
    } else {
        aboard - num(&orbit["propellant_kg"])
    };
    let l: Lander = serde_json::from_value(down["lander"].clone())
        .map_err(|e| err("internal", e.to_string()))?;
    let told = &down["can_land"];
    // Judged on less than it was asked to bring.
    let most = told["propellant_kg"]
        .as_f64()
        .filter(|_| told["can"] == "yes");
    let too_full = most.filter(|m| *m < 0.999 * aboard);
    let cargo = with(&[(a.cargo_down_kg, "cargo")]);
    let lands = down["verdict"] == "landed";
    let why = dangers(&down);
    let (told_can, told_words) = (told["can"].clone(), told["words"].clone());
    let used = num(&down["descent"]["outcome"]["propellant_used_kg"]);
    o["down"] = kept(down, "descent");
    if told_can == "unknown" || told_can == "no" {
        let can = told_can.as_str().unwrap_or("unknown").to_string();
        return end(o, &can, told_words.as_str().unwrap_or_default().into());
    }
    if let Some(m) = too_full {
        return end(
            o,
            "no",
            format!(
                "It is too heavy to land on {label}{}: with about {} of propellant it can.",
                with(&[(a.cargo_down_kg, "cargo"), (aboard, "propellant")]),
                tonnes(m)
            ),
        );
    }
    if !lands {
        return end(o, "no", format!("It cannot land there{cargo}: {why}."));
    }
    let left = (aboard - used).max(0.0);
    o["landed_with_kg"] = left.into();
    let landed = format!(
        "It lands on {label}{}",
        with(&[(a.cargo_down_kg, "cargo"), (left, "propellant left")])
    );

    // Up again: as said, or as what came down.
    if let Some(mut r) = a.up {
        r["payload_kg"] = (num(&r["payload_kg"]) + a.cargo_up_kg).into();
        let up = (a.fly_up)(&r, orbit_m)?;
        let (good, back) = (
            in_orbit(&up),
            num(&up["ascent"]["outcome"]["propellant_left_kg"]),
        );
        let why = dangers(&up);
        o["up"] = kept(up, "ascent");
        let cargo = with(&[(a.cargo_up_kg, "cargo")]);
        if good {
            o["back_with_kg"] = back.into();
            return end(
                o,
                "yes",
                format!("{landed}. What goes back up reaches orbit{cargo}."),
            );
        }
        return end(
            o,
            "no",
            format!("{landed}, but what goes back up does not reach orbit{cargo}: {why}."),
        );
    }
    let in_it = l.engine.as_ref().filter(|e| !e.on_air);
    let in_it = in_it.map_or(aboard, |e| e.propellant_kg);
    let dry = (l.mass_kg - in_it - l.jettison_kg - a.cargo_down_kg + a.cargo_up_kg).max(1.0);
    let mut rocket = match as_rocket(f, &l, dry) {
        Ok(r) => r,
        Err(Stays(can, why)) => {
            let words = match can {
                "no" => format!("{landed}, but it cannot go back up: {why}."),
                _ => format!("{landed}. Whether it can go back up is not known yet: {why}."),
            };
            return end(o, can, words);
        }
    };
    let mut fly = |kg: f64| {
        rocket.stages[0].propellant_kg = kg;
        (a.fly_up)(&serde_json::to_value(&rocket).expect("plain"), orbit_m)
    };
    let back = |v: &J| num(&v["ascent"]["outcome"]["propellant_left_kg"]);
    let leaves = (left + a.refuel_kg).min(holds_kg);
    o["leaves_with_kg"] = leaves.into();
    let cargo = with(&[(a.cargo_up_kg, "cargo")]);
    let up = fly(leaves)?;
    if in_orbit(&up) {
        o["back_with_kg"] = back(&up).into();
        let words = format!(
            "{landed}, and gets back to orbit{cargo}, {} of propellant to spare.",
            tonnes(back(&up))
        );
        o["up"] = kept(up, "ascent");
        return end(o, "yes", words);
    }
    let full = if leaves < holds_kg {
        Some(fly(holds_kg)?)
    } else {
        None
    };
    let Some(full) = full.filter(in_orbit) else {
        let why = dangers(&up);
        o["up"] = kept(up, "ascent");
        return end(
            o,
            "no",
            format!(
                "{landed}, but it cannot get back to orbit{cargo}, even with full tanks: {why}."
            ),
        );
    };
    // The same climb takes the same share of whatever leaves the ground; where that stops short, the speed still wanting
    // asks for so much more of what it had.
    let out = |v: &J, k: &str| num(&v["ascent"]["outcome"][k]);
    let share = (holds_kg - back(&full)) / (dry + holds_kg);
    let mut asks = dry * share / (1.0 - share);
    let mut found = holds_kg;
    for _ in 0..TRIES {
        if asks >= holds_kg {
            break;
        }
        let t = fly(asks)?;
        if in_orbit(&t) {
            found = asks;
            break;
        }
        let short = out(&full, "orbit_speed_m_s") - out(&t, "orbit_speed_m_s");
        let more = 1.0 + short.max(0.0) / out(&t, "ideal_m_s").max(1.0);
        asks = MORE * dry * (m::pow(1.0 + asks / dry, more) - 1.0);
    }
    let needs = (found - left).max(0.0);
    o["needs_kg"] = needs.into();
    o["up"] = kept(up, "ascent");
    end(
        o,
        "no",
        format!(
            "{landed}. To get back to orbit{cargo} it needs about {} more there.",
            tonnes(needs)
        ),
    )
}
