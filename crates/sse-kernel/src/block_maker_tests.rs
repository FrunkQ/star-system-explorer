//! The block creator (`check_block`) and the physics creator (`edit_flow`):
//! drafts answered in words, the stack left as it was.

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

/// Speed needed to escape, as a person fills in the form: the mass and the
/// size come in from outside, G from the data sheet.
fn escape_form() -> Value {
    json!({
        "id": "campaign.escape",
        "name": "Speed needed to escape",
        "formula": "v = sqrt(2 * G * M / R)",
        "letters": {
            "G": {"name": "the gravitational constant", "kind": "constant.gravitation", "unit": "m3 kg-1 s-2",
                  "from": {"is": "lookup", "what": "constants/G"}},
            "M": {"name": "mass of the world", "kind": "body.mass", "unit": "kg", "from": {"is": "input"}},
            "R": {"name": "radius of the world", "kind": "body.radius", "unit": "m", "from": {"is": "input"}}
        },
        "outputs": {"v": {"name": "escape speed", "kind": "body.escape_velocity", "unit": "m s-1"}},
        "source": {"text": "Newton's law of gravitation, energy balance", "url": "https://en.wikipedia.org/wiki/Escape_velocity", "where": "first equation"},
        "curious": "How fast you must go to leave and never fall back.",
        "science": "Kinetic energy equal to the gravitational binding energy per unit mass.",
        "examples": [{"G": 6.674e-11, "M": 5.9722e24, "R": 6.371e6, "v": 11186.0, "tolerance": 0.001}]
    })
}

fn says(r: &Value) -> String {
    r["problems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            format!(
                "{}: {}",
                p["at"].as_str().unwrap(),
                p["says"].as_str().unwrap()
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn a_form_becomes_a_box_that_passes_with_its_ports() {
    let mut k = kernel();
    let before = send(&mut k, json!({"op": "hello"}));
    let r = send(&mut k, json!({"op": "check_block", "form": escape_form()}));
    assert_eq!(r["type"], "block_checked", "{r}");
    assert_eq!(r["ok"], true, "{}", says(&r));
    let b = &r["block"];
    assert_eq!(b["format"], "sse.box/1");
    assert_eq!(b["id"], "campaign.escape");
    // The Equation, and a Look up for G; M and R come in from outside.
    let nodes: Vec<&str> = b["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["atom"].as_str().unwrap())
        .collect();
    assert_eq!(nodes, ["sse.math.equation", "sse.reference.lookup"]);
    let face = &r["face"];
    let ins: Vec<&str> = face["inputs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["name"].as_str().unwrap())
        .collect();
    assert_eq!(ins, ["M", "R"]);
    assert_eq!(face["outputs"][0]["name"], "v");
    assert_eq!(face["outputs"][0]["dim"], "m s^-1");
    assert_eq!(face["name"], "Speed needed to escape");
    assert_eq!(face["block"], "campaign.escape@^1");
    assert!(r["fudges"].as_array().unwrap().is_empty());
    // Nothing changed: the stack in force is the one loaded.
    assert_eq!(send(&mut k, json!({"op": "hello"})), before);
}

#[test]
fn a_form_with_wrong_units_is_refused_in_words() {
    let mut k = kernel();
    let mut f = escape_form();
    f["outputs"]["v"]["unit"] = json!("kg");
    let r = send(&mut k, json!({"op": "check_block", "form": f}));
    assert_eq!(r["ok"], false, "{r}");
    let s = says(&r);
    assert!(s.starts_with("formula:"), "{s}");
    assert!(
        s.contains("v works out as [m s^-1] but is declared \"kg\""),
        "{s}"
    );
    // One line saying what to fix, not the wires that knock on from it.
    assert_eq!(r["problems"].as_array().unwrap().len(), 1, "{s}");
    assert!(r["face"].is_null());
}

#[test]
fn a_typed_constant_is_refused_and_asks_for_a_letter() {
    let mut k = kernel();
    let mut f = escape_form();
    f["formula"] = json!("v = sqrt(2 * 6.674e-11 * M / R)");
    f["letters"].as_object_mut().unwrap().remove("G");
    let r = send(&mut k, json!({"op": "check_block", "form": f}));
    assert_eq!(r["ok"], false, "{r}");
    assert!(says(&r).contains("formula"), "{}", says(&r));
    assert!(
        says(&r).contains("give this letter a source"),
        "{}",
        says(&r)
    );
}

#[test]
fn ids_are_namespaced_and_sse_is_kept_for_shipped_packs() {
    let mut k = kernel();
    let mut f = escape_form();
    f["id"] = json!("sse.escape");
    let r = send(&mut k, json!({"op": "check_block", "form": f}));
    assert_eq!(r["ok"], false);
    assert!(
        says(&r).contains("kept for SSE's own packs"),
        "{}",
        says(&r)
    );
    f["id"] = json!("Escape");
    let r = send(&mut k, json!({"op": "check_block", "form": f}));
    assert!(
        says(&r).contains("lower-case words joined by dots"),
        "{}",
        says(&r)
    );
}

#[test]
fn a_fitted_model_number_goes_on_the_fudge_list() {
    let mut k = kernel();
    let mut f = escape_form();
    f["formula"] = json!("v = k * sqrt(2 * G * M / R)");
    f["letters"]["k"] = json!({"name": "a fudge on the speed", "kind": "model.number", "unit": "1",
        "from": {"is": "model", "value": 1.0, "range": [0.5, 2], "grade": "fitted",
                 "source": {"text": "A made-up fit", "url": "https://example.org/fit", "where": "Table 1"}}});
    f["examples"][0]["k"] = json!(1.0);
    let r = send(&mut k, json!({"op": "check_block", "form": f}));
    assert_eq!(r["ok"], true, "{}", says(&r));
    let fudges = r["fudges"].as_array().unwrap();
    assert_eq!(fudges.len(), 1);
    assert!(
        fudges[0]
            .as_str()
            .unwrap()
            .starts_with("a fudge on the speed is fitted"),
        "{fudges:?}"
    );
    let n = r["block"]["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == "num_k")
        .unwrap();
    assert_eq!(n["atom"], "sse.model.number");
    assert_eq!(n["config"]["grade"], "fitted");
}

fn earth() -> Value {
    json!({"mass": {"value": 5.9722e24, "unit": "kg"}, "radius": {"value": 6371, "unit": "km"}})
}

#[test]
fn a_drafted_block_is_wired_into_a_flow_in_place_of_a_node() {
    let mut k = kernel();
    let block = send(&mut k, json!({"op": "check_block", "form": escape_form()}))["block"].clone();
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "boxes": [block], "inputs": earth(), "edits": [
            {"do": "add_node", "id": "esc2", "box": "campaign.escape"},
            {"do": "wire", "from": "in.mass", "to": "esc2.M"},
            {"do": "wire", "from": "in.radius", "to": "esc2.R"},
            {"do": "remove_node", "id": "esc"},
            {"do": "publish", "kind": "body.escape_velocity", "from": "esc2.v"}
        ]}),
    );
    assert_eq!(r["type"], "flow_edited", "{r}");
    assert_eq!(r["ok"], true, "{}", says(&r));
    let said: Vec<&str> = r["said"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s.as_str().unwrap())
        .collect();
    assert_eq!(
        said,
        [
            "Added node esc2 (campaign.escape@^1).",
            "Wired in.mass into esc2.M.",
            "Wired in.radius into esc2.R.",
            "Removed node esc, with its 2 wires; it published 1 kind that the flow no longer gives.",
            "The flow now publishes body.escape_velocity, from esc2.v."
        ]
    );
    // The new node's face: both ports wired, its output published.
    let esc2 = r["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == "esc2")
        .unwrap();
    assert!(
        esc2["inputs"]
            .as_array()
            .unwrap()
            .iter()
            .all(|p| p["wired"] == true),
        "{esc2}"
    );
    assert_eq!(esc2["outputs"][0]["wired"], true);
    // Same physics, so the same speed for Earth (a few metres a second
    // apart at most: G from the sheet against the atom's own).
    let v = r["values"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "body.escape_velocity")
        .unwrap();
    let (b, a) = (v["before"].as_f64().unwrap(), v["after"].as_f64().unwrap());
    assert!((b - 11186.0).abs() < 20.0 && (a - b).abs() < 1.0, "{v}");
    // The flow's tests still all expect kinds it publishes.
    assert!(r["dropped_tests"].as_array().unwrap().is_empty());
    assert_eq!(r["flow"]["nodes"].as_array().unwrap().len(), 3);
}

#[test]
fn an_unwired_port_and_a_bad_edit_are_said_and_the_flow_does_not_pass() {
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "edits": [
            {"do": "add_node", "id": "g2", "atom": "sse.planet.surface_gravity"},
            {"do": "wire", "from": "in.mass", "to": "g2.mass"},
            {"do": "remove_node", "id": "nobody"}
        ]}),
    );
    assert_eq!(r["ok"], false, "{r}");
    let s = says(&r);
    assert!(
        s.contains("edit 3: there is no node nobody to remove"),
        "{s}"
    );
    assert!(s.contains("g2.radius"), "{s}");
    // The new node still shows, with the loose port marked.
    let g2 = r["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == "g2")
        .unwrap();
    let radius = g2["inputs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "radius")
        .unwrap();
    assert_eq!(radius["wired"], false);
}

#[test]
fn unpublishing_a_kind_drops_only_what_the_tests_can_no_longer_check() {
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "edits": [
            {"do": "remove_node", "id": "esc"}
        ]}),
    );
    assert_eq!(r["ok"], true, "{}", says(&r));
    let dropped: Vec<&str> = r["dropped_tests"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s.as_str().unwrap())
        .collect();
    assert_eq!(
        dropped,
        [
            "Earth (NASA fact sheet) no longer checks body.escape_velocity",
            "Mars (NASA fact sheet) no longer checks body.escape_velocity",
            "Moon (NASA fact sheet) no longer checks body.escape_velocity"
        ]
    );
    let tests = r["flow"]["tests"].as_array().unwrap();
    assert_eq!(tests.len(), 3);
    let kinds: Vec<&String> = tests[0]["expect"].as_object().unwrap().keys().collect();
    assert_eq!(kinds, ["body.bulk_density", "body.surface_gravity"]);
    // Take out every node and no test is left with anything to check.
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "doc": r["flow"], "edits": [
            {"do": "remove_node", "id": "rho"}, {"do": "remove_node", "id": "g"}
        ]}),
    );
    assert!(r["flow"]["tests"].as_array().unwrap().is_empty(), "{r}");
    assert!(r["dropped_tests"][0]
        .as_str()
        .unwrap()
        .ends_with("is removed: it checked only what the flow no longer publishes"));
}

#[test]
fn edits_chain_on_a_draft_and_set_a_value() {
    let mut k = kernel();
    let first = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "edits": [
            {"do": "unpublish", "kind": "body.bulk_density"}
        ]}),
    );
    assert_eq!(first["ok"], true, "{}", says(&first));
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "doc": first["flow"], "inputs": earth(), "edits": [
            {"do": "publish", "kind": "body.bulk_density", "from": "rho.density"}
        ]}),
    );
    assert_eq!(r["ok"], true, "{}", says(&r));
    let v = r["values"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "body.bulk_density")
        .unwrap();
    assert_eq!(v["before"], v["after"]);
    // A draft of another flow is refused.
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-heat", "doc": first["flow"], "edits": []}),
    );
    assert_eq!(r["type"], "error", "{r}");
}
