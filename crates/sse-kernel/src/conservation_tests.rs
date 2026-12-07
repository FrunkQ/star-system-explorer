//! CM4: the conservation check for compounds (compound ships design 5.4),
//! absolute as the house rule asks (engine map PHY-34).
//!
//! A long deterministic history of captures, releases, splits, docks,
//! undocks and merges over a fleet is written through the kernel's own ops.
//! Then, at every event's second, the fleet's mass is checked against the
//! known start: to the kilogram, as a number of kilograms and not a ratio.
//! No construct ever holds less than nothing, and reading each compound from
//! its root counts every construct exactly once.
//!
//! A construct's propellant is inside its `construct.mass`; how much of
//! it is propellant is the kept `fuel.propellant`. CM3 lets propellant
//! cross a mount with a propellant line, moving both together, so the
//! check also holds the fleet's propellant to the tonne: the kept levels
//! sum to the start, and no tank is ever below zero. Burns drawing tanks
//! join the sum with staging (CM5).

use crate::Kernel;
use serde_json::{json, Value as J};
use sse_core::cbor::Value;

const START_KG: f64 = 3_000_000.0;
/// The fleet's propellant at the start, tonnes (inside `START_KG`).
const START_T: f64 = 400.0;
const FLEET: usize = 8;
const STEPS: u64 = 600;

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// A small deterministic stream of numbers (a 64-bit LCG, Knuth's MMIX constants).
struct Draw(u64);
impl Draw {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        self.0 >> 33
    }
    fn pick<'a, T>(&mut self, xs: &'a [T]) -> &'a T {
        &xs[(self.next() % xs.len() as u64) as usize]
    }
}

fn mass(row: &std::collections::BTreeMap<String, Value>) -> Option<f64> {
    match row.get("construct.mass") {
        Some(Value::Float(x)) => Some(*x),
        Some(Value::Int(i)) => Some(*i as f64),
        _ => None,
    }
}

/// The fleet's history, written through the ops; returns the kernel, the
/// event seconds, and how many of each op were made (not refused).
/// The burns made, `(second, tonnes)`, are returned as the fourth value.
#[allow(clippy::type_complexity)]
fn history(
    seed: u64,
) -> (
    Kernel,
    Vec<i64>,
    std::collections::BTreeMap<String, u32>,
    Vec<(i64, f64)>,
) {
    let mut k = Kernel::new();
    let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let r = ask(
        &mut k,
        json!({"op":"load_stack","packs":[packs["fuel-tanks"]]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(
        &mut k,
        json!({"op":"open_universe","id":"cm4","seed":"conservation"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let mut d = Draw(seed);
    let mut e = Draw(seed ^ 0x5eed_b0e5);
    // Masses that sum to the start exactly: seven drawn, the last takes the rest.
    let mut ships: Vec<String> = (0..FLEET)
        .map(|i| format!("u:cm4/sys:0/ship:s{i}"))
        .collect();
    let mut edits = vec![];
    let mut left = START_KG;
    for (i, s) in ships.iter().enumerate() {
        let m = if i + 1 == FLEET {
            left
        } else {
            (50_000 + d.next() % 400_000) as f64
        };
        left -= m;
        edits.push(json!({"address":s,"field":"construct.mass","value":m}));
        for p in 0..3 {
            edits.push(json!({"address":s,"field":format!("part.p{p}.mass"),"value":(1000 + d.next() % 9000) as f64}));
        }
        edits.push(json!({"address":s,"field":"port.a.size","value":1.0}));
        edits.push(json!({"address":s,"field":"port.b.size","value":1.0}));
        edits.push(json!({"address":s,"field":"part.bay.bay_holds","value":200_000.0}));
    }
    let r = ask(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":0,"edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    // Propellant, START_T in all, the last ship taking the rest.
    let mut left_t = START_T;
    for (i, s) in ships.iter().enumerate() {
        let t = if i + 1 == FLEET {
            left_t
        } else {
            (d.next() % 40) as f64 + 0.5
        };
        left_t -= t;
        let r = ask(
            &mut k,
            json!({"op":"set_kept","address":s,"kind":"fuel.propellant","value":t * 1000.0,"at_s":0}),
        );
        assert_eq!(r["type"], "kept_set", "{r}");
    }
    let places = ["front", "behind", "inside", "hull", "outside"];
    let mut times = vec![0];
    let mut docks: Vec<(String, String)> = vec![];
    let mut made: std::collections::BTreeMap<String, u32> = Default::default();
    let mut burns: Vec<(i64, f64)> = vec![];
    for step in 1..=STEPS {
        let t = step as i64 * 60;
        let a = d.pick(&ships).clone();
        let b = d.pick(&ships).clone();
        let q = match d.next() % 10 {
            0 | 1 => {
                let place = *d.pick(&places);
                let mut q =
                    json!({"op":"mount_construct","address":a,"on":b,"place":place,"at_s":t});
                if !d.next().is_multiple_of(3) {
                    q["lines"] = json!(["propellant"]);
                }
                match place {
                    "front" | "behind" => q["port"] = (*d.pick(&["a", "b"])).into(),
                    "hull" => q["clock_deg"] = ((d.next() % 360) as f64).into(),
                    "outside" => q["stand_off_m"] = 5.0.into(),
                    _ => {}
                }
                q
            }
            2 | 3 => json!({"op":"release_construct","address":a,"at_s":t}),
            4 => {
                let mut q = json!({"op":"split_construct","address":a,"at_s":t});
                if d.next().is_multiple_of(2) {
                    q["parts"] = json!([format!("p{}", d.next() % 3)]);
                } else {
                    q["mass_kg"] = ((d.next() % 20_000) as f64 + 0.25).into();
                }
                q
            }
            5 if !docks.is_empty() && d.next().is_multiple_of(2) => {
                let (h, w): (String, String) = d.pick(&docks).clone();
                json!({"op":"join_constructs","address":h,"with":w,"how":"undock","at_s":t})
            }
            5 => json!({"op":"join_constructs","address":b,"with":a,"how":"dock","at_s":t}),
            6..=8 => {
                // Mostly between a construct and its carrier, either way.
                let st = k
                    .universe()
                    .ok()
                    .unwrap()
                    .chronicle
                    .state_at(sse_chronicle::UniverseTime::seconds(t));
                let on = st
                    .facts
                    .get(&a.parse().unwrap())
                    .and_then(sse_trigger::mount::mount_of)
                    .map(|m| m.on);
                let (from, to) = match on {
                    Some(c) if d.next().is_multiple_of(2) => (c, a.clone()),
                    Some(c) => (a.clone(), c),
                    None => (a.clone(), b.clone()),
                };
                json!({"op":"transfer_propellant","from":from,"to":to,
                       "t":(d.next() % 30_000) as f64 / 1000.0 + 0.001,"at_s":t})
            }
            _ => json!({"op":"join_constructs","address":b,"with":a,"how":"merge","at_s":t}),
        };
        let r = ask(&mut k, q.clone());
        let ty = r["type"].as_str().unwrap_or("").to_string();
        if ty != "error" {
            *made
                .entry(
                    q["op"].as_str().unwrap().to_string()
                        + &q["how"]
                            .as_str()
                            .map(|h| format!(":{h}"))
                            .unwrap_or_default(),
                )
                .or_default() += 1;
            if q["how"] == "dock" {
                docks.push((
                    q["address"].as_str().unwrap().into(),
                    q["with"].as_str().unwrap().into(),
                ));
            }
            if ty == "construct_split" {
                ships.push(r["address"].as_str().unwrap().to_string());
            }
            times.push(t);
        }
        // CM5: a burn on one ship's log, from its own number stream so the
        // other rules' history is the same as before: it draws its own
        // tanks and, when it is mounted, its carrier's across the mount.
        if e.next().is_multiple_of(4) {
            let a = e.pick(&ships).clone();
            let st = k
                .universe()
                .ok()
                .unwrap()
                .chronicle
                .state_at(sse_chronicle::UniverseTime::seconds(t));
            let on = st
                .facts
                .get(&a.parse().unwrap())
                .and_then(sse_trigger::mount::mount_of)
                .map(|m| m.on);
            let own = (e.next() % 3000) as f64 / 1000.0 + 0.001;
            let mut tanks = vec![json!({"tank":a,"t":own})];
            let mut sum = own;
            if let Some(c) = on {
                let x = (e.next() % 3000) as f64 / 1000.0 + 0.001;
                tanks.push(json!({"tank":c,"t":x}));
                sum += x;
            }
            let r = ask(
                &mut k,
                json!({"op":"log_flight","construct":a,"at_s":t,"event":{
                    "at_s":t,"kind":"burn","dv_m_s":10.0,"propellant_t":sum,
                    "tanks":tanks,"mark":"authored"}}),
            );
            if r["type"] == "flight_logged" {
                burns.push((t, sum));
                *made.entry("log_flight:burn".into()).or_default() += 1;
                *made
                    .entry(format!("log_flight:burn:{}", tanks.len()))
                    .or_default() += 1;
                times.push(t);
            }
        }
    }
    (k, times, made, burns)
}

/// The check itself, at one second: the fleet's mass to the kilogram, no
/// construct below zero, each construct counted once across compounds, and
/// the fleet's propellant to the tonne with no tank below zero; what the
/// burns up to then used is counted as gone (design 5.4).
fn check(k: &mut Kernel, t: i64, burns: &[(i64, f64)]) -> Result<(), String> {
    let burned_t: f64 = burns.iter().filter(|(s, _)| *s <= t).map(|(_, x)| x).sum();
    let start_t = START_T - burned_t;
    let start_kg = START_KG - burned_t * 1000.0;
    let u = k.universe().ok().unwrap();
    // Propellant: every kept level, retired hulls too (a merge leaves the
    // merged ship's level where it was: compound-ships status, CM3).
    let rec = u.record.state_at(sse_chronicle::UniverseTime::seconds(t));
    let mut fuel = 0.0;
    for (a, row) in &rec.facts {
        // The record holds kg; the sums here count tonnes.
        if let Some(x) = match row.get("fuel.propellant") {
            Some(Value::Float(x)) => Some(*x / 1000.0),
            Some(Value::Int(i)) => Some(*i as f64 / 1000.0),
            _ => None,
        } {
            if x < 0.0 {
                return Err(format!("{a}'s tank holds {x} t at {t} s"));
            }
            fuel += x;
        }
    }
    if (fuel - start_t).abs() >= 1e-3 {
        return Err(format!(
            "at {t} s the fleet's tanks hold {fuel} t; with {burned_t} t burned they should hold {start_t} t"
        ));
    }
    let st = u
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(t));
    let live: Vec<_> = st
        .facts
        .iter()
        .filter(|(_, row)| row.get("construct.retired") != Some(&Value::Bool(true)))
        .filter(|(_, row)| mass(row).is_some())
        .collect();
    let mut total = 0.0;
    for (a, row) in &live {
        let m = mass(row).unwrap();
        if m < 0.0 {
            return Err(format!("{a} holds {m} kg at {t} s"));
        }
        total += m;
    }
    if (total - start_kg).abs() >= 1.0 {
        return Err(format!(
            "at {t} s the fleet holds {total} kg; it started with {START_KG} kg and burned {} kg ({} kg {})",
            burned_t * 1000.0,
            (total - start_kg).abs(),
            if total > start_kg { "made" } else { "lost" }
        ));
    }
    // Read from every root, the compounds hold every construct once.
    let mut seen = 0.0;
    let mut members = 0;
    for (a, row) in &live {
        if sse_trigger::mount::mount_of(row).is_none() {
            let c = sse_trigger::mount::compound(&st, a);
            members += c.members.len();
            seen += c.mass_kg().0;
        }
    }
    if members != live.len() || (seen - start_kg).abs() >= 1.0 {
        return Err(format!(
            "at {t} s the compounds hold {members} constructs and {seen} kg; the fleet is {} and {start_kg} kg",
            live.len()
        ));
    }
    Ok(())
}

#[test]
fn a_compound_history_neither_makes_nor_loses_a_kilogram() {
    for seed in [1u64, 27, 1969] {
        let (mut k, times, made, burns) = history(seed);
        // The history really exercises every rule, not just refusals.
        for op in [
            "mount_construct",
            "release_construct",
            "split_construct",
            "join_constructs:dock",
            "join_constructs:undock",
            "join_constructs:merge",
            "transfer_propellant",
            "log_flight:burn:1",
            "log_flight:burn:2",
        ] {
            assert!(
                made.get(op).copied().unwrap_or(0) >= 3,
                "seed {seed}: {made:?}"
            );
        }
        for t in &times {
            if let Err(e) = check(&mut k, *t, &burns) {
                panic!("seed {seed}: {e}");
            }
        }
        // And between events: half a minute after each.
        for t in &times {
            check(&mut k, t + 30, &burns).unwrap_or_else(|e| panic!("seed {seed}: {e}"));
        }
    }
}
