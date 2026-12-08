//! The editing screen's kernel half (BE2): a shipped block opened as a
//! form, changed by the screen's three actions (change a number, add a
//! factor, feed from a table), and carried by a change set to every flow
//! that runs the block.

use serde_json::{json, Value};
use std::path::PathBuf;

fn pack(p: &str) -> Value {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
}
fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn kernel() -> crate::Kernel {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}
fn mars() -> Value {
    json!({"albedo": {"unit": "one", "value": 0.25}, "distance": {"unit": "au", "value": 1.523679},
           "luminosity": {"unit": "l_sun", "value": 1.0}, "optical_depth": {"unit": "one", "value": 0.0}})
}
const BLOCK: &str = "sse.climate.equilibrium_temperature";
const FLOW: &str = "sse.base.planet-climate";

fn form(k: &mut crate::Kernel) -> Value {
    let r = send(k, json!({"op": "form_of_block", "block": BLOCK}));
    assert_eq!(r["type"], "block_form", "{r}");
    r["form"].clone()
}

/// try_changes with the set, then again with every moving check confirmed
/// as the kernel offers it; the answer of the second.
fn adopt_with_departures(k: &mut crate::Kernel, items: Vec<Value>) -> Value {
    let set =
        |items: &Vec<Value>| json!({"said": "Warmer bare worlds", "by": "gm", "items": items});
    let r = send(
        k,
        json!({"op": "try_changes", "draft": set(&items), "inputs": {FLOW: mars()}}),
    );
    assert_eq!(r["type"], "changes_tried", "{r}");
    let s = &r["sets"][0];
    assert!(s["problems"].as_array().unwrap().is_empty(), "{s}");
    let mut all = items.clone();
    all.extend(
        s["checks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["departs"].clone()),
    );
    let r = send(
        k,
        json!({"op": "try_changes", "draft": set(&all), "inputs": {FLOW: mars()}}),
    );
    assert_eq!(r["sets"][0]["applies"], true, "{}", r["sets"][0]);
    r
}

fn value(r: &Value, kind: &str) -> (f64, f64, String) {
    let v = r["values"][0]["values"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == kind)
        .unwrap_or_else(|| panic!("{kind} in {r}"));
    (
        v["before"].as_f64().unwrap_or(f64::NAN),
        v["after"].as_f64().unwrap_or(f64::NAN),
        v["reach"].as_str().unwrap_or_default().to_string(),
    )
}

#[test]
fn a_shipped_block_opens_as_a_form_that_keeps_its_contract_and_its_value() {
    let mut k = kernel();
    let f = form(&mut k);
    assert_eq!(f["id"], "local.equilibrium-temperature");
    assert_eq!(f["formula"], "T = (f * S * (1 - A) / sigma) ^ (1/4)");
    assert_eq!(f["letters"]["S"]["from"]["is"], "input");
    assert_eq!(
        f["letters"]["sigma"]["from"],
        json!({"is": "lookup", "what": "constants/sigma_SB", "property": ""})
    );
    assert_eq!(f["letters"]["f"]["from"]["is"], "model");
    assert_eq!(f["letters"]["f"]["from"]["value"], 0.25);
    assert_eq!(f["ports"], json!({"A": "albedo", "S": "flux", "T": "teq"}));
    // As it stands, the form checks and, carried as the block's working,
    // changes nothing on Mars.
    let c = send(&mut k, json!({"op": "check_block", "form": f}));
    assert_eq!(c["ok"], true, "{c}");
    let r = send(
        &mut k,
        json!({"op": "try_changes", "inputs": {FLOW: mars()}, "draft": {"said": "Same", "by": "gm", "items": [
        {"make": "block", "form": f}, {"fill": BLOCK, "with": {"box": "local.equilibrium-temperature"}}]}}),
    );
    assert_eq!(r["sets"][0]["applies"], true, "{}", r["sets"][0]);
    let (b, a, _) = value(&r, "planet.equilibrium_temperature");
    assert!((a - b).abs() < 1e-9 * b, "{b} {a}");
    // A block written in Rust says so, in words.
    let r = send(&mut k, json!({"op": "form_of_block", "block": "sse.nope"}));
    assert_eq!(r["says"][0], "there is no block sse.nope in the stack");
}

#[test]
fn alexs_example_a_table_and_a_factor_on_bare_world_warmth_reaches_mars() {
    let mut k = kernel();
    let mut f = form(&mut k);
    // Add a factor: c, an assumed Number with no source, multiplied in.
    f["formula"] = json!("T = (c * k * f * S * (1 - A) / sigma) ^ (1/4)");
    f["letters"]["c"] = json!({"name": "extra warmth scale", "kind": "model.number", "unit": "1",
        "from": {"is": "made", "box": "local.warmth-scale"}});
    // Feed from a table: k, read between rows by the starlight the block
    // already takes.
    f["letters"]["k"] = json!({"name": "correction by starlight", "kind": "model.number", "unit": "1",
        "from": {"is": "made", "box": "local.warmth-correction", "output": "k", "reads": {"S": "S"}}});
    // The paper's example no longer gives the paper's answer: the screen
    // keeps its inputs and drops its outputs.
    f["examples"] = json!([{"A": 0.3, "S": 1500.0}]);
    let number = json!({"make": "number", "number": {"id": "local.warmth-scale", "name": "extra warmth scale",
        "kind": "model.number", "unit": "1", "value": 1.05, "grade": "assumed"}});
    let table = json!({"make": "table", "table": {"id": "local.warmth-correction", "table": {
        "name": "Correction to bare-world warmth by starlight",
        "axes": [{"letter": "S", "kind": "planet.insolation", "unit": "W m-2", "scale": "log"}],
        "columns": [{"letter": "k", "kind": "model.number", "unit": "1", "scale": "linear"}],
        "rows": [[100.0, 1.08], [500.0, 1.05], [700.0, 1.03], [1500.0, 1.0]],
        "grade": "assumed",
        "source": {"text": "Made up for this test"},
        "examples": [{"S": 600.0}]}}});
    let r = adopt_with_departures(
        &mut k,
        vec![
            number,
            table,
            json!({"make": "block", "form": f}),
            json!({"fill": BLOCK, "with": {"box": "local.equilibrium-temperature"}}),
        ],
    );
    let (b, a, reach) = value(&r, "planet.equilibrium_temperature");
    // Mars's starlight is about 586 W/m², between the 500 and 700 rows.
    let s: f64 = 1361.0 / (1.523679f64 * 1.523679);
    use sse_core::math::{ln, pow};
    let kk = 1.05 + (ln(s) - ln(500.0)) / (ln(700.0) - ln(500.0)) * (1.03 - 1.05);
    let want = b * pow(1.05 * kk, 0.25);
    assert!((a - want).abs() < 1e-3, "{b} -> {a}, want {want}");
    assert!(reach.contains("Follows"), "{reach}");
    // The pack carries the Number, the Table and the new working, and the
    // assumed number with no source is on its fudge list as assumed.
    let p = &r["pack"];
    let boxes: Vec<&str> = p["provides"]["boxes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| b["id"].as_str().unwrap())
        .collect();
    assert_eq!(
        boxes,
        [
            "local.equilibrium-temperature",
            "local.warmth-correction",
            "local.warmth-scale"
        ]
    );
    assert_eq!(p["provides"]["blocks"][0]["id"], BLOCK);
    let l = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json"), p.clone()]}),
    );
    assert_eq!(l["type"], "stack_loaded", "{l}");
}

#[test]
fn feeding_a_letter_from_a_table_lets_the_working_stop_reading_that_input() {
    let mut k = kernel();
    let mut f = form(&mut k);
    // Albedo from a table by starlight: the block still takes albedo
    // (callers pass it), and the new working no longer reads it.
    f["letters"]["A"]["from"] = json!({"is": "table", "table": {
        "name": "Bond albedo by starlight, made up",
        "axes": [{"letter": "S", "kind": "planet.insolation", "unit": "W m-2", "scale": "log"}],
        "columns": [{"letter": "A", "kind": "planet.bond_albedo", "unit": "1", "scale": "linear"}],
        "rows": [[100.0, 0.5], [1500.0, 0.5]],
        "grade": "assumed", "source": {"text": "Made up for this test"},
        "examples": [{"S": 600.0, "A": 0.5, "tolerance": 0.0001}]}});
    // The paper's example no longer gives the paper's answer: the screen
    // keeps its inputs and drops its outputs.
    f["examples"] = json!([{"A": 0.3, "S": 1500.0}]);
    let r = adopt_with_departures(
        &mut k,
        vec![
            json!({"make": "block", "form": f}),
            json!({"fill": BLOCK, "with": {"box": "local.equilibrium-temperature"}}),
        ],
    );
    let (b, a, _) = value(&r, "planet.equilibrium_temperature");
    // Mars's albedo is 0.25; read as 0.5, T scales by (0.5 / 0.75)^(1/4).
    assert!(
        (a - b * sse_core::math::pow(0.5 / 0.75, 0.25)).abs() < 1e-6 * b,
        "{b} -> {a}"
    );
}

#[test]
fn a_measured_number_still_needs_its_source_and_an_assumed_one_does_not() {
    let mut k = kernel();
    let set = |grade: &str| {
        json!({"said": "n", "by": "gm", "items": [{"make": "number", "number": {
        "id": "local.warmth-scale", "name": "extra warmth scale", "kind": "model.number", "unit": "1",
        "value": 1.05, "grade": grade}}]})
    };
    let r = send(
        &mut k,
        json!({"op": "try_changes", "draft": set("assumed")}),
    );
    assert_eq!(r["sets"][0]["applies"], true, "{}", r["sets"][0]);
    let r = send(
        &mut k,
        json!({"op": "try_changes", "draft": set("measured")}),
    );
    let says = r["sets"][0]["problems"].to_string();
    assert!(
        says.contains("its source needs a DOI or an address; with no source, its grade is assumed"),
        "{says}"
    );
}

/// Two adopted sets that both depart from the same shipped check build one
/// fudge row for it (the later), still naming what the shipped check stood
/// for, and the built pack loads.
#[test]
fn two_sets_departing_from_one_check_build_one_fudge() {
    let mut k = kernel();
    let flow_set = |v: f64| json!({"flow": FLOW, "edits": [{"do": "set_param", "node": "teq", "param": "redistribution", "value": v}]});
    let confirmed = |k: &mut crate::Kernel, adopted: &Vec<Value>, v: f64| -> Value {
        let draft = json!({"said": "d", "by": "gm", "items": [flow_set(v)]});
        let r = send(
            k,
            json!({"op": "try_changes", "adopted": adopted, "draft": draft}),
        );
        let mut items = vec![flow_set(v)];
        let last = r["sets"].as_array().unwrap().last().unwrap().clone();
        items.extend(
            last["checks"]
                .as_array()
                .unwrap()
                .iter()
                .map(|c| c["departs"].clone()),
        );
        json!({"said": format!("redistribution {v}"), "by": "gm", "items": items})
    };
    let first = confirmed(&mut k, &vec![], 0.5);
    let second = confirmed(&mut k, &vec![first.clone()], 0.6);
    let r = send(
        &mut k,
        json!({"op": "try_changes", "adopted": [first.clone(), second]}),
    );
    assert_eq!(r["type"], "changes_tried", "{r}");
    let sets = r["sets"].as_array().unwrap();
    assert!(sets.iter().all(|s| s["applies"] == true), "{r}");
    let fudges = r["pack"]["fudges"].as_array().unwrap();
    let ids: Vec<&str> = fudges.iter().map(|f| f["id"].as_str().unwrap()).collect();
    let mut unique = ids.clone();
    unique.sort_unstable();
    unique.dedup();
    assert_eq!(ids.len(), unique.len(), "one fudge per check: {ids:?}");
    // Each row still names the shipped value, the `was` of the first set's departure.
    for d in first["items"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|i| i.get("departs").is_some())
    {
        let id = format!(
            "departs.{}.{}.{}",
            d["departs"]["flow"].as_str().unwrap(),
            d["departs"]["test"].as_str().unwrap(),
            d["departs"]["kind"].as_str().unwrap()
        );
        let row = fudges.iter().find(|f| f["id"] == id.as_str()).unwrap();
        assert!(
            row["stands_in_for"]
                .as_str()
                .unwrap()
                .ends_with(&format!("= {}", d["was"].as_f64().unwrap())),
            "{row}"
        );
    }
    let packs = json!([
        pack("packs/base-physics/pack.json"),
        pack("packs/base-reference/pack.json"),
        r["pack"]
    ]);
    let l = send(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(l["type"], "stack_loaded", "{l}");
}

/// Sets are tried on the base: with a campaign pack in force that gives a
/// block a new working, trying the sets without it gives the shipped value
/// (withdrawing the set takes the working away), not the working in force.
#[test]
fn withdrawing_a_working_tries_the_rest_on_the_shipped_library() {
    let mut k = kernel();
    let shipped = send(
        &mut k,
        json!({"op": "try_changes", "inputs": {FLOW: mars()}}),
    );
    let mut f = form(&mut k);
    f["formula"] = json!("T = (11/10) * (f * S * (1 - A) / sigma) ^ (1/4)");
    f["examples"] = json!([{"A": 0.3, "S": 1361.0}]);
    let id = f["id"].as_str().unwrap().to_string();
    let r = adopt_with_departures(
        &mut k,
        vec![
            json!({"make": "block", "form": f}),
            json!({"fill": BLOCK, "with": {"box": id}}),
        ],
    );
    let packs = json!([
        pack("packs/base-physics/pack.json"),
        pack("packs/base-reference/pack.json"),
        r["pack"]
    ]);
    let l = send(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(l["type"], "stack_loaded", "{l}");
    let warm = value(&r, "planet.equilibrium_temperature").1;
    // Nothing adopted any more: the value is the shipped one again.
    let r = send(
        &mut k,
        json!({"op": "try_changes", "inputs": {FLOW: mars()}}),
    );
    let (_, a, _) = value(&r, "planet.equilibrium_temperature");
    let s = value(&shipped, "planet.equilibrium_temperature").1;
    assert!(
        (a - s).abs() < 1e-9 * s,
        "after {a}, shipped {s}, warm {warm}"
    );
    assert!((warm - 1.1 * s).abs() < 1e-6 * s, "{warm} {s}");
}
