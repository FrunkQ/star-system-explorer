//! CM3: propellant across mounts (compound ships design 5.2 and 5.3).

use serde_json::{json, Value};
use std::path::PathBuf;

const DEPOT: &str = "u:cm3/sys:0/ship:depot";
const TANKER: &str = "u:cm3/sys:0/ship:tanker";
const SHIP: &str = "u:cm3/sys:0/ship:ship";

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// A depot with a tanker on its hull (propellant line) and a ship on the
/// tanker's nose (no lines), each with a mass and a kept propellant level.
fn depot() -> crate::Kernel {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op":"load_stack","packs":[packs["fuel-tanks"]]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        json!({"op":"open_universe","id":"cm3","seed":"cm3"}),
    );
    let r = send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":100,"edits":[
            {"address":DEPOT,"field":"construct.mass_kg","value":400000.0},
            {"address":TANKER,"field":"construct.mass_kg","value":30000.0},
            {"address":TANKER,"field":"port.nose.place","value":"front"},
            {"address":SHIP,"field":"construct.mass_kg","value":12000.0}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    for (a, t) in [(DEPOT, 200.0), (TANKER, 5.0), (SHIP, 1.0)] {
        let r = send(
            &mut k,
            json!({"op":"set_kept","address":a,"kind":"fuel.propellant_t","value":t,"at_s":100}),
        );
        assert_eq!(r["type"], "kept_set", "{r}");
    }
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":TANKER,"on":DEPOT,"place":"hull","clock_deg":90.0,"lines":["propellant"],"at_s":200}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":SHIP,"on":TANKER,"place":"front","port":"nose","at_s":200}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    k
}

fn transfer(k: &mut crate::Kernel, from: &str, to: &str, t: f64, at: i64) -> Value {
    send(
        k,
        json!({"op":"transfer_propellant","from":from,"to":to,"t":t,"at_s":at}),
    )
}

fn kept(k: &mut crate::Kernel, a: &str, at: i64) -> f64 {
    let u = k.universe().ok().unwrap();
    let a: sse_core::Address = a.parse().unwrap();
    match u
        .record
        .state_at(sse_chronicle::UniverseTime::seconds(at))
        .get(&a, "fuel.propellant_t")
    {
        Some(sse_core::cbor::Value::Float(x)) => *x,
        Some(sse_core::cbor::Value::Int(i)) => *i as f64,
        o => panic!("{a}: {o:?}"),
    }
}

fn mass(k: &mut crate::Kernel, a: &str, at: i64) -> f64 {
    let u = k.universe().ok().unwrap();
    let a: sse_core::Address = a.parse().unwrap();
    match u
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(at))
        .get(&a, "construct.mass_kg")
    {
        Some(sse_core::cbor::Value::Float(x)) => *x,
        Some(sse_core::cbor::Value::Int(i)) => *i as f64,
        o => panic!("{a}: {o:?}"),
    }
}

#[test]
fn propellant_crosses_a_propellant_line_and_moves_its_mass() {
    let mut k = depot();
    let r = transfer(&mut k, DEPOT, TANKER, 60.0, 300);
    assert_eq!(r["type"], "propellant_transferred", "{r}");
    assert_eq!(r["crossed"], json!([TANKER]));
    assert_eq!(r["mass_kg"], 60000.0);
    // The levels, as absolute tonnes and kilograms, before and after.
    assert_eq!(kept(&mut k, DEPOT, 299), 200.0);
    assert_eq!(kept(&mut k, DEPOT, 300), 140.0);
    assert_eq!(kept(&mut k, TANKER, 300), 65.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 340000.0);
    assert_eq!(mass(&mut k, TANKER, 300), 90000.0);
    // And back the other way.
    let r = transfer(&mut k, TANKER, DEPOT, 15.0, 400);
    assert_eq!(r["type"], "propellant_transferred", "{r}");
    assert_eq!(kept(&mut k, TANKER, 400), 50.0);
    assert_eq!(mass(&mut k, DEPOT, 400), 355000.0);
    // The compound's mass never moved.
    for t in [250, 300, 400] {
        let s: f64 = [DEPOT, TANKER, SHIP]
            .iter()
            .map(|a| mass(&mut k, a, t))
            .sum();
        assert_eq!(s, 442000.0, "at {t} s");
    }
}

#[test]
fn a_mount_with_no_propellant_line_stops_it() {
    let mut k = depot();
    // The ship's nose mount carries no lines: neither the tanker nor the
    // depot beyond it can fill it, and it says which mount and how.
    for from in [TANKER, DEPOT] {
        let r = transfer(&mut k, from, SHIP, 1.0, 300);
        assert_eq!(r["type"], "error", "{r}");
        let m = r["message"].as_str().unwrap();
        assert!(
            m.contains(&format!("the mount of {SHIP} on {TANKER} has no lines")),
            "{m}"
        );
    }
    // Before the tanker is mounted, the two are not one compound.
    let r = transfer(&mut k, DEPOT, TANKER, 1.0, 150);
    assert!(
        r["message"]
            .as_str()
            .unwrap()
            .contains("not mounted together"),
        "{r}"
    );
    // After a release, likewise; and the release moved nothing.
    let r = send(
        &mut k,
        json!({"op":"release_construct","address":TANKER,"at_s":500}),
    );
    assert_eq!(r["type"], "construct_released", "{r}");
    let r = transfer(&mut k, DEPOT, TANKER, 1.0, 600);
    assert!(
        r["message"]
            .as_str()
            .unwrap()
            .contains("not mounted together"),
        "{r}"
    );
    assert_eq!(kept(&mut k, DEPOT, 600), 200.0);
    assert_eq!(mass(&mut k, TANKER, 600), 30000.0);
}

#[test]
fn it_never_draws_more_than_a_tank_holds_or_a_level_it_cannot_count() {
    let mut k = depot();
    let r = transfer(&mut k, TANKER, DEPOT, 5.5, 300);
    assert_eq!(r["code"], "not_enough", "{r}");
    // A level never set reads full, which has no number: refused, naming the fix.
    let other = "u:cm3/sys:0/ship:other";
    send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":100,"edits":[
            {"address":other,"field":"construct.mass_kg","value":1000.0}]}),
    );
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":other,"on":DEPOT,"place":"hull","clock_deg":270.0,"lines":["propellant"],"at_s":200}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    let r = transfer(&mut k, DEPOT, other, 1.0, 300);
    assert!(
        r["message"].as_str().unwrap().contains("set it first"),
        "{r}"
    );
    // Nothing moved on any refusal.
    assert_eq!(kept(&mut k, TANKER, 300), 5.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 400000.0);
    // A transfer slipped in before a later one would be undone by it.
    assert_eq!(
        transfer(&mut k, DEPOT, TANKER, 10.0, 400)["type"],
        "propellant_transferred"
    );
    let r = transfer(&mut k, DEPOT, TANKER, 10.0, 300);
    assert!(r["message"].as_str().unwrap().contains("date order"), "{r}");
}
