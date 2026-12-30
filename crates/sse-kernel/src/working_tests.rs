//! ER3a and ER3c (block editing design, package BE3): the kernel's block
//! library loads from the stack, and a pack may give a block a new working
//! (a box that keeps its contract), which then runs wherever the block runs.

use serde_json::{json, Value};
use std::path::PathBuf;

fn pack(p: &str) -> Value {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
}
fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn earth() -> Value {
    json!({"mass": {"value": 5.9722e24, "unit": "kg"}, "radius": {"value": 6371, "unit": "km"}})
}

/// Surface gravity as built, times an assumed correction: the same inputs
/// and output as `sse.planet.surface_gravity`, so it keeps the contract.
fn corrected(output: &str) -> Value {
    json!({
        "format": "sse.box/1", "id": "local.gravity-corrected", "version": "1.0.0",
        "inputs": [{"name": "mass", "kind": "body.mass"}, {"name": "radius", "kind": "body.radius"}],
        "nodes": [
            {"id": "base", "atom": "sse.planet.surface_gravity"},
            {"id": "k", "atom": "sse.model.number", "config": {
                "name": "a made-up correction", "value": 1.1, "unit": "1", "range": [1, 2], "grade": "assumed",
                "source": {"text": "A made-up fit", "url": "https://example.org/fit", "where": "Table 1"}}},
            {"id": "eq", "atom": "sse.math.equation", "config": {
                "name": "Gravity with a correction", "formula": "g2 = k * g0",
                "inputs": {"k": {"kind": "model.number", "unit": "1", "name": "the correction"},
                           "g0": {"kind": "body.surface_gravity", "unit": "m s-2", "name": "gravity as built"}},
                "outputs": {"g2": {"kind": "body.surface_gravity", "unit": "m s-2", "name": "corrected gravity"}},
                "source": {"text": "A worked example", "url": "https://example.org/def", "where": "eq. 1"},
                "explain": {"curious": "Gravity, nudged by a factor.", "science": "Newtonian gravity times an assumed factor."},
                "examples": [{"k": 1.1, "g0": 10.0, "g2": 11.0}]}}
        ],
        "wires": [
            {"from": "in.mass", "to": "base.mass"}, {"from": "in.radius", "to": "base.radius"},
            {"from": "base.g", "to": "eq.g0"}, {"from": "k.value", "to": "eq.k"}
        ],
        "outputs": [{"name": output, "from": "eq.g2"}]
    })
}

fn campaign(b: Value, working: &str) -> Value {
    json!({
        "format": "sse.pack/2", "id": "local.campaign", "version": "0.1.0", "kind": ["physics"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "requires": [{"id": "sse.base-physics", "range": "^0.1"}],
        "provides": {
            "boxes": [b],
            "blocks": [{"id": "sse.planet.surface_gravity", "working": {"box": working},
                        "replaces": {"pack": "sse.base-physics", "range": "^0.1.0"}}]
        }
    })
}

/// The base flows that check what gravity gives (a world's bulk, the pull of
/// a hollow one, and a cable hung from one), with those checks moved by
/// `factor`: what confirming each departure writes (design 6.3), since the
/// base pack's own checks would otherwise refuse a changed gravity, as they
/// should.
const PULLED: [&str; 3] = [
    "sse.base.planet-bulk",
    "sse.base.built-cable",
    "sse.base.built-globe",
];
fn departing(factor: f64) -> (Vec<Value>, Vec<Value>) {
    PULLED
        .iter()
        .map(|id| {
            let swap = json!({"flow": id, "pack": "sse.base-physics", "range": "^0.1.0"});
            (swap, flow_departing(id, factor))
        })
        .unzip()
}
fn flow_departing(id: &str, factor: f64) -> Value {
    let base = pack("packs/base-physics/pack.json");
    let mut f = base["provides"]["flows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["id"] == id)
        .unwrap()
        .clone();
    for t in f["tests"].as_array_mut().unwrap() {
        for kind in [
            "body.surface_gravity",
            "built.ground_gravity",
            "built.cable_strength",
        ] {
            let Some(e) = t["expect"].get_mut(kind) else {
                continue;
            };
            let (v, tol) = (e["value"].as_f64().unwrap(), e["tol"].as_f64().unwrap());
            e["value"] = json!(v * factor);
            e["tol"] = json!(tol * factor);
        }
    }
    f
}

fn with_departures(mut c: Value, factor: f64) -> Value {
    let (swaps, flows) = departing(factor);
    c["replaces"] = json!(swaps);
    c["provides"]["flows"] = json!(flows);
    c
}

fn load(k: &mut crate::Kernel, extra: Option<Value>) -> Value {
    let mut packs = vec![
        pack("packs/base-physics/pack.json"),
        pack("packs/base-reference/pack.json"),
    ];
    packs.extend(extra);
    send(k, json!({"op": "load_stack", "packs": packs}))
}

fn gravity(k: &mut crate::Kernel) -> f64 {
    let d = send(
        k,
        json!({"op": "derive", "flow": "sse.base.planet-bulk", "inputs": earth()}),
    );
    d["values"]["body.surface_gravity"]["value"]
        .as_f64()
        .unwrap_or_else(|| panic!("{d}"))
}

#[test]
fn a_new_working_runs_wherever_the_block_runs_and_moves_the_physics_hash() {
    let mut k = crate::Kernel::new();
    let r = load(&mut k, None);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let before = gravity(&mut k);
    let hash_before = k.physics().hash();
    assert!((before - 9.8203).abs() < 1e-3, "{before}");
    // The new working reaches the base flow's own checks of gravity, so
    // with nothing confirming they depart, the stack is refused naming each.
    let r = load(
        &mut k,
        Some(campaign(corrected("g"), "local.gravity-corrected")),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r.to_string()
            .contains("test Earth (NASA fact sheet): body.surface_gravity = 10.80"),
        "{r}"
    );
    let r = load(
        &mut k,
        Some(with_departures(
            campaign(corrected("g"), "local.gravity-corrected"),
            1.1,
        )),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    // The base flow names the block, not the box: it runs the new working.
    let after = gravity(&mut k);
    assert!((after - before * 1.1).abs() < 1e-9, "{before} -> {after}");
    // The library is part of the physics, so the hash moves with it.
    assert_ne!(k.physics().hash(), hash_before);
    // Taking the pack away returns the same library, bit for bit.
    let r = load(&mut k, None);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    assert_eq!(gravity(&mut k).to_bits(), before.to_bits());
    assert_eq!(k.physics().hash(), hash_before);
}

#[test]
fn a_working_that_breaks_the_contract_or_is_missing_is_refused_in_words() {
    let mut k = crate::Kernel::new();
    let r = load(
        &mut k,
        Some(campaign(corrected("gee"), "local.gravity-corrected")),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let text = r.to_string();
    assert!(
        text.contains("block sse.planet.surface_gravity's new working local.gravity-corrected breaks its contract: it gives no g"),
        "{text}"
    );
    let r = load(&mut k, Some(campaign(corrected("g"), "local.nowhere")));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r.to_string().contains(
            "gives block sse.planet.surface_gravity the working of box local.nowhere, which no pack in the stack provides"
        ),
        "{r}"
    );
}

#[test]
fn the_formula_blocks_come_from_the_stack() {
    // A stack whose base pack carries one formula changed, with its worked
    // examples to match: the library in force runs the stack's text.
    let mut base = pack("packs/base-physics/pack.json");
    let a = base["provides"]["formulas"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .flat_map(|f| f["atoms"].as_array_mut().unwrap().iter_mut())
        .find(|a| a["id"] == "sse.planet.surface_gravity")
        .unwrap();
    a["equation"]["formula"] = json!("g = 2 * G * M / (R * R)");
    for ex in a["equation"]["examples"].as_array_mut().unwrap() {
        let g = ex["g"].as_f64().unwrap();
        ex["g"] = json!(2.0 * g);
    }
    let mut k = crate::Kernel::new();
    let r = load(&mut k, None);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let shipped = gravity(&mut k);
    let (swaps, flows) = departing(2.0);
    let departs = json!({
        "format": "sse.pack/2", "id": "local.campaign", "version": "0.1.0", "kind": ["physics"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "replaces": swaps,
        "provides": {"flows": flows}
    });
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [base.clone(), pack("packs/base-reference/pack.json"), departs]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    assert!((gravity(&mut k) - 2.0 * shipped).abs() < 1e-9);
    // A formula that does not meet its own worked example is refused,
    // naming its family.
    let a = base["provides"]["formulas"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .flat_map(|f| f["atoms"].as_array_mut().unwrap().iter_mut())
        .find(|a| a["id"] == "sse.planet.surface_gravity")
        .unwrap();
    a["equation"]["formula"] = json!("g = 3 * G * M / (R * R)");
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [base, pack("packs/base-reference/pack.json")]}),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(r.to_string().contains("formulas sse.planet"), "{r}");
}

/// CB1: a code block's working is kernel code, so a pack may not give it a
/// new working (the kernel calls that code directly, so the box would not
/// reach); the stack is refused, saying where to change it.
#[test]
fn a_code_block_keeps_its_working() {
    let mut k = crate::Kernel::new();
    let mut c = campaign(corrected("g"), "local.gravity-corrected");
    c["provides"]["blocks"][0]["id"] = json!("sse.orbit.kepler_position");
    let r = load(&mut k, Some(c));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r.to_string().contains(
            "block sse.orbit.kepler_position's working is kernel code: change it in a PR or a fork"
        ),
        "{r}"
    );
}

/// CB2: a climate stage, a code block from a crate above the physics, is
/// locked the same way.
#[test]
fn a_climate_stage_keeps_its_working() {
    let mut k = crate::Kernel::new();
    let mut c = campaign(corrected("g"), "local.gravity-corrected");
    c["provides"]["blocks"][0]["id"] = json!("sse.climate.energy_balance");
    let r = load(&mut k, Some(c));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r.to_string().contains(
            "block sse.climate.energy_balance's working is kernel code: change it in a PR or a fork"
        ),
        "{r}"
    );
}
