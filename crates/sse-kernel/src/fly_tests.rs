//! RO1 through the API (ship roles design 4.2 and 4.3): `fly` is planning
//! and `commit_flight` in one step and leaves the same record; a stop's hold
//! stretches by the ship's slack only, by a keyed draw that replays; the
//! discipline comes from the ship, else its owner, else 0.5; a no flies
//! nothing and says why.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const D: i64 = 86_400;
const SHIP: &str = "u:sol/construct:rocinante";

fn pack(n: &str) -> J {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(
        &std::fs::read_to_string(root.join(format!("packs/{n}/pack.json"))).unwrap(),
    )
    .unwrap()
}

fn open() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("base-nav"), pack("base-manifest")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "sol", "seed": "fly"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    k
}

/// The record's head (no read op answers it, so straight from the universe).
fn record_hash(k: &mut Kernel) -> J {
    J::String(k.universe.as_ref().expect("a universe").record.head().hex())
}

fn set_kept(k: &mut Kernel, a: &str, kind: &str, value: J) {
    let r = ask(
        k,
        json!({"op": "set_kept", "address": a, "kind": kind, "value": value, "at_s": 0}),
    );
    assert_eq!(r["type"], "kept_set", "{r}");
}

fn fly(k: &mut Kernel, stops: J) -> J {
    ask(
        k,
        json!({"op": "fly", "construct": SHIP, "ship": "fusion-torch", "from": "Earth",
            "stops": stops, "depart_s": T0 + 10 * D, "at_s": 0, "fixture": "sol"}),
    )
}

const STOPS: &str = r#"[{"to": "Mars", "hold_days": 3}, {"to": "Venus", "aim": "fly_past", "hold_days": 5}, {"to": "Earth", "hold_days": 2}]"#;

/// The gate: `fly` leaves exactly the record that planning each leg with
/// `plan_route`, judging with `can_fly` and writing with `commit_flight` by
/// hand leaves, holds and all.
#[test]
fn fly_is_plan_and_commit_flight_in_one_step() {
    let stops: J = serde_json::from_str(STOPS).unwrap();
    let mut a = open();
    let flown = fly(&mut a, stops.clone());
    assert_eq!(flown["type"], "flown", "{flown}");

    // By hand, on a second kernel: the same plans, the same holds, one commit.
    let mut b = open();
    let v = ask(
        &mut b,
        json!({"op": "can_fly", "ship": "fusion-torch", "from": "Earth", "depart_s": (T0 + 10 * D) as f64,
            "stops": stops.as_array().unwrap().iter().map(|s| json!({"to": s["to"], "aim": s.get("aim").cloned().unwrap_or(json!("hold"))})).collect::<Vec<_>>(),
            "fixture": "sol", "at_s": 0}),
    );
    assert_ne!(v["verdict"]["can"], "no", "{v}");
    let holds = flown["holds"].as_array().unwrap();
    let mut t = T0 + 10 * D;
    let mut here = "Earth".to_string();
    let mut legs = vec![];
    for (i, s) in stops.as_array().unwrap().iter().enumerate() {
        let to = s["to"].as_str().unwrap();
        let p = ask(
            &mut b,
            json!({"op": "plan_route", "ship": "fusion-torch", "from": here, "to": to,
                "depart_s": t, "prefer": "balanced", "fixture": "sol", "at_s": 0}),
        );
        assert_eq!(p["type"], "route_planned", "{p}");
        let c = &p["plan"]["candidates"][p["plan"]["recommended"].as_u64().unwrap_or(0) as usize];
        let leave = t.max(c["depart_s"].as_f64().unwrap().round() as i64);
        let to_s = (leave + 1).max(c["arrive_s"].as_f64().unwrap().round() as i64);
        let days = (to_s - t) as f64 / D as f64;
        let left = v["verdict"]["stops"][i]["propellant_left_t"].as_f64();
        let tanks = left.map_or(
            json!({}),
            |l| json!({"fuel.propellant": l.max(0.0) * 1000.0}),
        );
        legs.push(json!({"from_s": t, "to_s": to_s, "mark": "planned",
            "state": {"kind": "course", "course": {"kind": "planned", "course": {
                "from": here, "to": to, "means": "course", "course": c["kind"],
                "wait_days": (leave - t) as f64 / D as f64, "home_days": days, "ship_days": days,
                "propellant_t": c["propellant_t"], "words": c["label"]}}},
            "tanks": tanks}));
        assert_eq!(holds[i]["arrive_s"], to_s, "stop {i}");
        t = to_s + holds[i]["hold_s"].as_i64().unwrap();
        here = to.to_string();
    }
    let r = ask(
        &mut b,
        json!({"op": "commit_flight", "construct": SHIP, "legs": legs, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    assert_eq!(flown["record_hash"], r["record_hash"]);
    assert_eq!(record_hash(&mut a), record_hash(&mut b));
    assert_eq!(flown["flight"]["flight_id"], r["flight"]["flight_id"]);
}

/// Slack stretches stopped time only, within one stretch of the base hold;
/// a fly-past never holds; the same ship flying the same stops again is late
/// by exactly the same (a keyed draw, never a dice roll at run time).
#[test]
fn slack_stretches_only_stopped_time_and_replays() {
    let stops: J = serde_json::from_str(STOPS).unwrap();
    let mut a = open();
    let f = fly(&mut a, stops.clone());
    assert_eq!(f["type"], "flown", "{f}");
    assert_eq!(f["slack"], 0.5, "{f}");
    assert_eq!(f["slack_from"], "default");
    let h = f["holds"].as_array().unwrap();
    for (i, base_days) in [(0, 3), (2, 2)] {
        let base = base_days * D;
        let hold = h[i]["hold_s"].as_i64().unwrap();
        assert!(
            hold >= base && hold <= base + base / 2,
            "stop {i}: {hold} against {base}"
        );
        assert_eq!(h[i]["slack_s"].as_i64().unwrap(), hold - base);
    }
    assert_eq!(h[1]["hold_s"], 0, "a fly-past never stops");
    let mut b = open();
    let g = fly(&mut b, stops);
    assert_eq!(f["holds"], g["holds"]);
}

/// Discipline: the ship's own, else its owner's, else 0.5; a navy ship
/// (discipline 1) holds exactly what it was told.
#[test]
fn discipline_comes_from_the_ship_then_its_owner() {
    let stops: J = serde_json::from_str(STOPS).unwrap();
    let mut k = open();
    let navy = ask(
        &mut k,
        json!({"op": "add_actor", "id": "mcrn", "name": "Martian Congressional Republic Navy", "kind": "empire", "at_s": 0}),
    );
    assert_eq!(navy["type"], "actor_added", "{navy}");
    let navy = navy["address"].as_str().unwrap().to_string();
    set_kept(&mut k, &navy, "ship.discipline", json!(1.0));
    set_kept(&mut k, SHIP, "ship.owner", json!(navy));
    let f = fly(&mut k, stops.clone());
    assert_eq!(f["slack"], 0.0, "{f}");
    assert_eq!(f["slack_from"], format!("owner {navy}"));
    assert_eq!(f["holds"][0]["hold_s"], 3 * D);
    assert_eq!(f["holds"][2]["hold_s"], 2 * D);
    // Bob's mining co on board: the ship's own value wins over its owner's.
    set_kept(&mut k, SHIP, "ship.discipline", json!(0.0));
    let g = fly(&mut k, stops);
    assert_eq!(g["slack"], 1.0, "{g}");
    assert_eq!(g["slack_from"], "ship");
    assert!(g["holds"][0]["hold_s"].as_i64().unwrap() > 3 * D);
}

/// A no flies nothing: over the leg limit, a later stop field, an unknown
/// drive; and the record is as it was.
#[test]
fn a_no_flies_nothing_and_says_why() {
    let mut k = open();
    let before = record_hash(&mut k);
    let r = ask(
        &mut k,
        json!({"op": "fly", "construct": SHIP, "ship": "fusion-torch", "from": "Earth",
            "stops": [{"to": "Neptune"}], "max_leg_days": 1.0, "depart_s": T0, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["code"], "cannot_fly", "{r}");
    assert!(r["message"].as_str().unwrap().contains("day limit"), "{r}");
    let r = fly(&mut k, json!([{"to": "Mars", "pick": "richest"}]));
    assert_eq!(r["code"], "bad_request", "{r}");
    assert!(
        r["message"].as_str().unwrap().contains("not built yet"),
        "{r}"
    );
    let r = ask(
        &mut k,
        json!({"op": "fly", "construct": SHIP, "ship": "fusion-torch", "from": "Earth",
            "stops": [{"to": "Mars"}], "drive": "warp", "depart_s": T0, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["code"], "bad_request", "{r}");
    assert_eq!(record_hash(&mut k), before);
}
