//! The block creator (`check_block`), the physics creator (`edit_flow`) and
//! change sets (`try_changes`): drafts answered in words, the stack left as
//! it was.

use serde_json::{json, Value};
use std::path::PathBuf;

pub(crate) fn pack(p: &str) -> Value {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
}
pub(crate) fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
pub(crate) fn kernel() -> crate::Kernel {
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
        "id": "local.escape",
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
    assert_eq!(b["id"], "local.escape");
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
    assert_eq!(face["block"], "local.escape@^1");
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
fn ids_are_local_and_the_other_first_words_are_refused_with_a_name_offered() {
    let mut k = kernel();
    let mut f = escape_form();
    for (id, why) in [
        (
            "sse.escape",
            "sse. is kept for SSE's own packs. Name it local.escape",
        ),
        (
            "campaign.escape",
            "campaign. is the name of the pack drafts are saved on. Name it local.escape",
        ),
        (
            "acme.speeds.escape",
            "acme. is a pack maker's first word. Name it local.speeds.escape",
        ),
        ("Escape", "use local. then lower-case words joined by dots"),
    ] {
        f["id"] = json!(id);
        let r = send(&mut k, json!({"op": "check_block", "form": f}));
        assert_eq!(r["ok"], false);
        assert!(says(&r).contains(why), "{id}: {}", says(&r));
    }
    // A local id a lower pack already holds: refused, with a free name.
    let mut fan = pack("packs/base-physics/pack.json");
    f["id"] = json!("local.escape");
    let held = send(&mut k, json!({"op": "check_block", "form": f}))["block"].clone();
    fan["id"] = json!("fan.speeds");
    fan["provides"] = json!({"boxes": [held]});
    for key in ["sources", "fudges", "reproduction", "replaces", "requires"] {
        fan.as_object_mut().unwrap().remove(key);
    }
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json"), fan]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = send(&mut k, json!({"op": "check_block", "form": f}));
    assert_eq!(
        says(&r),
        "id: local.escape is already a block or flow in fan.speeds. A free name is local.escape-2"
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
            .starts_with("a fudge on the speed is a fitted number"),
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
            {"do": "add_node", "id": "esc2", "box": "local.escape"},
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
            "Added node esc2 (local.escape@^1).",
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
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "edits": [
            {"do": "remove_node", "id": "esc"}, {"do": "remove_node", "id": "rho"}, {"do": "remove_node", "id": "g"}
        ]}),
    );
    assert!(r["flow"]["tests"].as_array().unwrap().is_empty(), "{r}");
    assert!(r["dropped_tests"][0]
        .as_str()
        .unwrap()
        .ends_with("is removed: it checked only what the flow no longer publishes"));
}

#[test]
fn a_model_number_and_a_table_are_set_by_name_and_other_nodes_refuse() {
    let mut k = kernel();
    let number = json!({"name": "a made-up correction", "value": 1.0, "unit": "1", "range": [0, 2],
        "grade": "assumed", "source": {"text": "A made-up fit", "url": "https://example.org/fit", "where": "Table 1"}});
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "edits": [
            {"do": "add_node", "id": "k", "atom": "sse.model.number", "config": number},
            {"do": "set_number", "node": "k", "value": 1.5},
            {"do": "set_number", "node": "g", "value": 2.0},
            {"do": "set_rows", "node": "k", "rows": [[1, 2]]}
        ]}),
    );
    assert_eq!(r["said"][1], "Set k to 1.5 1 (was 1).", "{r}");
    let k_node = r["flow"]["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == "k")
        .unwrap();
    assert_eq!(k_node["config"]["value"], 1.5);
    let s = says(&r);
    assert!(s.contains("edit 3: g is not a Model number"), "{s}");
    assert!(s.contains("edit 4: k is not a Table"), "{s}");
}

#[test]
fn a_check_that_moves_is_listed_with_both_numbers_and_never_rebased() {
    let mut k = kernel();
    let block = send(&mut k, json!({"op": "check_block", "form": table_form()}))["block"].clone();
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "boxes": [block], "inputs": earth(), "edits": [
            {"do": "add_node", "id": "fix", "box": "local.gravity-fix"},
            {"do": "wire", "from": "in.mass", "to": "fix.M"},
            {"do": "publish", "kind": "body.surface_gravity", "from": "fix.g2"}
        ]}),
    );
    assert_eq!(r["type"], "flow_edited", "{r}");
    assert_eq!(says(&r), "");
    assert_eq!(r["ok"], false);
    let checks = r["checks"].as_array().unwrap();
    assert_eq!(checks.len(), 3, "{r}");
    let earth_check = &checks[0];
    assert_eq!(earth_check["kind"], "body.surface_gravity");
    assert_eq!(earth_check["expected"], 9.82);
    let now = earth_check["now"].as_f64().unwrap();
    assert!((now - 10.80).abs() < 0.01, "{earth_check}");
    assert!(earth_check["says"]
        .as_str()
        .unwrap()
        .starts_with("sse.base.planet-bulk checks that Earth (NASA fact sheet) gives body.surface_gravity = 9.82 m_s2; with this change it is 10.8"));
    // The flow's own tests are as they were: nothing re-based.
    assert_eq!(
        r["flow"]["tests"][0]["expect"]["body.surface_gravity"]["value"],
        9.82
    );
    // Each value says whether the world's own fact follows.
    assert!(r["values"][0]["reach"]
        .as_str()
        .unwrap()
        .starts_with("Does not reach yet: the kernel's own working does not read this flow"));
    // A kind the stack does not know cannot be published.
    let r = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "edits": [
            {"do": "publish", "kind": "local.wobble", "from": "g.g"}
        ]}),
    );
    assert!(
        says(&r).contains("unknown quantity kind \"local.wobble\""),
        "{}",
        says(&r)
    );
}

/// Alex's example (7 Dec): a table of published numbers feeds an Equation
/// with a factor added; wired into a flow and carried on a pack, it reaches
/// the values the flow publishes.
fn table_form() -> Value {
    json!({
        "id": "local.gravity-fix",
        "name": "Gravity read from a table, with a correction",
        "formula": "g2 = k * g",
        "letters": {
            "g": {"name": "gravity from the table", "kind": "body.surface_gravity", "unit": "m s-2",
                  "from": {"is": "table", "table": {
                      "name": "Gravity of known worlds by mass",
                      "axes": [{"letter": "M", "kind": "body.mass", "unit": "kg", "scale": "log"}],
                      "columns": [{"letter": "g", "kind": "body.surface_gravity", "unit": "m s-2", "scale": "log"}],
                      "rows": [[6.4169e23, 3.727], [5.9722e24, 9.82]],
                      "grade": "fitted",
                      "source": {"text": "NASA planetary fact sheet", "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/", "where": "gravity row"},
                      "examples": [{"M": 2e24, "g": 6.10625, "tolerance": 0.0001}]}}},
            "k": {"name": "a made-up correction", "kind": "model.number", "unit": "1",
                  "from": {"is": "model", "value": 1.1, "range": [1, 2], "grade": "assumed",
                           "source": {"text": "A made-up fit", "url": "https://example.org/fit", "where": "Table 1"}}}
        },
        "outputs": {"g2": {"name": "corrected gravity", "kind": "body.surface_gravity", "unit": "m s-2"}},
        "source": {"text": "A worked example", "url": "https://example.org/def", "where": "eq. 1"},
        "curious": "Gravity read off a table, nudged by a factor.",
        "science": "Log-log reading of measured gravities, times an assumed factor.",
        "examples": [{"g": 9.82, "k": 1.1, "g2": 10.802}]
    })
}

#[test]
fn a_table_feeds_an_equation_with_a_factor_and_reaches_the_flow_through_a_pack() {
    let mut k = kernel();
    let r = send(&mut k, json!({"op": "check_block", "form": table_form()}));
    assert_eq!(r["ok"], true, "{}", says(&r));
    // The axis comes in from outside; the table and the factor sit inside.
    let ins: Vec<&str> = r["face"]["inputs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["name"].as_str().unwrap())
        .collect();
    assert_eq!(ins, ["M"]);
    let fudges: Vec<&str> = r["fudges"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f.as_str().unwrap())
        .collect();
    assert_eq!(
        fudges,
        [
            "Gravity of known worlds by mass is a fitted table, so it goes on the pack's fudge list",
            "a made-up correction is an assumed number, so it goes on the pack's fudge list"
        ]
    );
    let block = r["block"].clone();
    let e = send(
        &mut k,
        json!({"op": "edit_flow", "flow": "sse.base.planet-bulk", "boxes": [block.clone()], "inputs": earth(), "edits": [
            {"do": "add_node", "id": "fix", "box": "local.gravity-fix"},
            {"do": "wire", "from": "in.mass", "to": "fix.M"},
            {"do": "publish", "kind": "body.surface_gravity", "from": "fix.g2"},
            {"do": "remove_node", "id": "g"}
        ]}),
    );
    // Gravity moves, so the flow's own checks of it no longer hold: the
    // edit is sound but listed as departing, not passed.
    assert_eq!(says(&e), "");
    assert_eq!(e["ok"], false);
    assert_eq!(e["checks"].as_array().unwrap().len(), 3, "{e}");
    let v = e["values"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "body.surface_gravity")
        .unwrap();
    let (b, a) = (v["before"].as_f64().unwrap(), v["after"].as_f64().unwrap());
    assert!((b - 9.8203).abs() < 1e-3, "{v}");
    // Earth's mass is the table's last row: 9.82 exactly, times 1.1.
    assert!((a - 10.802).abs() < 1e-9, "{v}");

    // Carried on the campaign's pack, as the change request builds it, the
    // stack loads and derive gives the new value.
    let mut flow = e["flow"].clone();
    // The flow's own tests expect the shipped gravity; a set confirms each
    // departure (see the departs test); here they are taken out by hand to
    // show the pack itself loads.
    flow["tests"] = json!([]);
    let campaign = json!({
        "format": "sse.pack/2", "id": "local.campaign", "version": "0.1.0", "kind": ["physics"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "replaces": [{"flow": "sse.base.planet-bulk", "pack": "sse.base-physics", "range": "^0.1.0"}],
        "provides": {"flows": [flow], "boxes": [block]}
    });
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json"), campaign]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let d = send(
        &mut k,
        json!({"op": "derive", "flow": "sse.base.planet-bulk", "inputs": earth()}),
    );
    let g = d["values"]["body.surface_gravity"]["value"]
        .as_f64()
        .unwrap();
    assert!((g - 10.802).abs() < 1e-9, "{d}");
    // The pack's fudge list names the fitted table and the assumed factor.
    let rep = send(
        &mut k,
        json!({"op": "pack_reports", "pack": "local.campaign"}),
    );
    let from: Vec<&str> = rep["reports"][0]["fudges"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["from"].as_str().unwrap())
        .collect();
    assert_eq!(from, ["model_table", "model_number"], "{rep}");
    // "Why?" on the value leads to the table, which shows the rows it read
    // between and where in its source they are.
    let x = send(
        &mut k,
        json!({"op": "explain", "flow": "sse.base.planet-bulk", "inputs": earth(), "kind": "body.surface_gravity"}),
    );
    let up = x["explanation"]["inputs"][0]["explanation_ref"]
        .as_str()
        .unwrap()
        .to_string();
    assert_eq!(up, "fix/tab_g.g");
    let x = send(
        &mut k,
        json!({"op": "explain", "flow": "sse.base.planet-bulk", "inputs": earth(), "kind": up}),
    );
    assert_eq!(x["type"], "explanation", "{x}");
    assert_eq!(x["explanation"]["note"]["rows"], json!([2, 2]), "{x}");
    let text = x.to_string();
    assert!(
        text.contains("read_between") && text.contains("gravity row"),
        "{text}"
    );
}

fn escape_set() -> Value {
    json!({"said": "Escape speed from my own block", "by": "gm", "items": [
        {"make": "block", "form": escape_form()},
        {"flow": "sse.base.planet-bulk", "edits": [
            {"do": "add_node", "id": "esc2", "box": "local.escape"},
            {"do": "wire", "from": "in.mass", "to": "esc2.M"},
            {"do": "wire", "from": "in.radius", "to": "esc2.R"},
            {"do": "remove_node", "id": "esc"},
            {"do": "publish", "kind": "body.escape_velocity", "from": "esc2.v"}
        ]}
    ]})
}

#[test]
fn sets_build_the_campaign_pack_in_order_and_a_set_that_does_not_apply_is_kept_and_said() {
    let mut k = kernel();
    let broken = json!({"said": "A slip", "by": "orac", "items": [
        {"flow": "sse.base.planet-bulk", "edits": [{"do": "remove_node", "id": "nobody"}]}
    ]});
    let draft = json!({"said": "Stop showing density", "by": "gm", "items": [
        {"flow": "sse.base.planet-bulk", "edits": [{"do": "unpublish", "kind": "body.bulk_density"}]}
    ]});
    let r = send(
        &mut k,
        json!({"op": "try_changes", "adopted": [escape_set(), broken], "draft": draft,
               "inputs": {"sse.base.planet-bulk": earth()}}),
    );
    assert_eq!(r["type"], "changes_tried", "{r}");
    assert_eq!(r["ok"], true, "{r}");
    let sets = r["sets"].as_array().unwrap();
    assert_eq!(sets.len(), 3);
    assert_eq!(sets[0]["applies"], true, "{}", sets[0]);
    assert_eq!(sets[0]["lines"][0], "Made block local.escape.");
    assert_eq!(
        sets[0]["lines"][1],
        "sse.base.planet-bulk: Added node esc2 (local.escape@^1)."
    );
    // The slip is reported, not dropped, and left out of the pack.
    assert_eq!(sets[1]["applies"], false);
    assert_eq!(
        sets[1]["problems"][0]["says"],
        "there is no node nobody to remove"
    );
    assert_eq!(
        sets[1]["problems"][0]["at"],
        "item 1 (sse.base.planet-bulk), edit 1"
    );
    // The draft builds on the first set, not on the slip.
    assert_eq!(sets[2]["applies"], true, "{}", sets[2]);
    let pack_doc = r["pack"].clone();
    assert_eq!(pack_doc["id"], crate::block_maker::DRAFT_PACK);
    assert_eq!(
        pack_doc["replaces"],
        json!([{"flow": "sse.base.planet-bulk", "pack": "sse.base-physics", "range": "^0.1.0"}])
    );
    assert_eq!(pack_doc["provides"]["boxes"][0]["id"], "local.escape");
    let flow = &pack_doc["provides"]["flows"][0];
    let kinds: Vec<&str> = flow["publishes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["kind"].as_str().unwrap())
        .collect();
    assert_eq!(kinds, ["body.surface_gravity", "body.escape_velocity"]);
    // Values: density gone, escape speed through the new block.
    let values = r["values"][0]["values"].as_array().unwrap();
    let rho = values
        .iter()
        .find(|v| v["kind"] == "body.bulk_density")
        .unwrap();
    assert!(rho["after"].is_null() && rho["before"].is_number(), "{rho}");
    // The pack the answer gives is what a load takes.
    let l = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json"), pack_doc]}),
    );
    assert_eq!(l["type"], "stack_loaded", "{l}");
    // Tried again on the stack with the campaign pack in force, the sets
    // still build on the base, so the answer is the same pack.
    let again = send(
        &mut k,
        json!({"op": "try_changes", "adopted": [escape_set()], "draft": {"said": "Stop showing density", "by": "gm", "items": [
            {"flow": "sse.base.planet-bulk", "edits": [{"do": "unpublish", "kind": "body.bulk_density"}]}]}}),
    );
    assert_eq!(again["pack"], r["pack"]);
}

#[test]
fn a_set_whose_checks_move_is_left_out_and_items_that_cannot_apply_say_why() {
    let mut k = kernel();
    let set = json!({"said": "Gravity from a table", "by": "gm", "items": [
        {"make": "block", "form": table_form()},
        {"flow": "sse.base.planet-bulk", "edits": [
            {"do": "add_node", "id": "fix", "box": "local.gravity-fix"},
            {"do": "wire", "from": "in.mass", "to": "fix.M"},
            {"do": "publish", "kind": "body.surface_gravity", "from": "fix.g2"},
            {"do": "remove_node", "id": "g"}
        ]},
        {"fill": "sse.planet.surface_gravity"},
        {"attach": "sse.base.planet-bulk"},
        {"set": "sse.surface.albedo_default", "value": 0.29},
        {"make": "number"}
    ]});
    let r = send(&mut k, json!({"op": "try_changes", "draft": set}));
    assert_eq!(r["ok"], false);
    let s = &r["sets"][0];
    assert_eq!(s["applies"], false);
    assert_eq!(s["checks"].as_array().unwrap().len(), 3, "{s}");
    assert_eq!(
        s["fudges"],
        json!([
            "Gravity of known worlds by mass is a fitted table, so it goes on the pack's fudge list",
            "a made-up correction is an assumed number, so it goes on the pack's fudge list"
        ])
    );
    let says: Vec<String> = s["problems"]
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
        .collect();
    assert_eq!(says.len(), 4, "{says:?}");
    assert!(
        says[0].contains("fill sse.planet.surface_gravity needs with:"),
        "{says:?}"
    );
    assert!(
        says[1].contains("is not a chain of your own; make one from it first"),
        "{says:?}"
    );
    assert!(
        says[2].starts_with("item 5: there is no figure sse.surface.albedo_default"),
        "{says:?}"
    );
    assert!(
        says[3]
            .starts_with("item 6: make block takes a form, make box a doc, make number a number"),
        "{says:?}"
    );
    // Nothing applied, so there is no pack to load.
    assert!(r.get("pack").is_none(), "{r}");
}

/// Surface gravity as built, times an assumed correction, as a box with the
/// block's own inputs and output (its contract).
fn gravity_box(output: &str) -> Value {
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

#[test]
fn a_fill_reaches_every_flow_that_runs_the_block_and_its_checks_are_listed() {
    let mut k = kernel();
    let set = json!({"said": "Correct gravity everywhere", "by": "gm", "items": [
        {"make": "box", "doc": gravity_box("g")},
        {"fill": "sse.planet.surface_gravity", "with": {"box": "local.gravity-corrected"}}
    ]});
    let r = send(
        &mut k,
        json!({"op": "try_changes", "draft": set, "inputs": {"sse.base.planet-bulk": earth()}}),
    );
    assert_eq!(r["type"], "changes_tried", "{r}");
    let s = &r["sets"][0];
    assert_eq!(s["problems"], json!([]), "{s}");
    assert_eq!(
        s["lines"][1],
        "Gave block sse.planet.surface_gravity the working of local.gravity-corrected."
    );
    assert_eq!(
        s["reach"][0],
        "sse.planet.surface_gravity: Follows: the kernel runs this block wherever it works it out"
    );
    // The base flows of bulk, of a hanging cable and of a hollow world were
    // not edited, but they run the block, so their checks of gravity move and
    // the set waits for them to be confirmed.
    assert_eq!(s["applies"], false);
    let moved: Vec<&str> = s["checks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["flow"].as_str().unwrap())
        .collect();
    let mut hits = vec!["sse.base.built-cable", "sse.base.built-globe"];
    hits.extend(["sse.base.planet-bulk"; 3]);
    assert_eq!(moved, hits, "{s}");
    // The values preview the draft: gravity moves by the factor, and the
    // world's own fact follows, since the kernel runs the block.
    let g = r["values"][0]["values"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "body.surface_gravity")
        .unwrap();
    let (b, a) = (g["before"].as_f64().unwrap(), g["after"].as_f64().unwrap());
    assert!((a - 1.1 * b).abs() < 1e-9, "{g}");
    assert!(g["reach"].as_str().unwrap().contains("Follows"), "{g}");
    // Nothing applied, so there is no pack to load yet: confirming the
    // three departures comes with the screen (BE2).
    assert!(r.get("pack").is_none(), "{r}");
    // A box that keeps the contract but gives another output is refused.
    let bad = json!({"said": "Wrong face", "by": "orac", "items": [
        {"fill": "sse.planet.surface_gravity", "with": gravity_box("gee")}
    ]});
    let r = send(&mut k, json!({"op": "try_changes", "draft": bad}));
    let text = r["sets"][0]["problems"].to_string();
    assert!(
        text.contains("breaks its contract: it gives no g"),
        "{text}"
    );
}

fn table_set(departs: Vec<Value>) -> Value {
    let mut items = vec![
        json!({"make": "block", "form": table_form()}),
        json!({"flow": "sse.base.planet-bulk", "edits": [
            {"do": "add_node", "id": "fix", "box": "local.gravity-fix"},
            {"do": "wire", "from": "in.mass", "to": "fix.M"},
            {"do": "publish", "kind": "body.surface_gravity", "from": "fix.g2"},
            {"do": "remove_node", "id": "g"}
        ]}),
    ];
    items.extend(departs);
    json!({"said": "Gravity from a table", "by": "gm", "items": items})
}

fn says_of(s: &Value) -> Vec<String> {
    s["problems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["says"].as_str().unwrap().to_string())
        .collect()
}

#[test]
fn agreed_departures_apply_only_at_the_value_agreed_and_go_on_the_fudge_list() {
    let mut k = kernel();
    let try_set = |k: &mut crate::Kernel, set: Value, campaign: Option<Value>| {
        let mut op = json!({"op": "try_changes", "draft": set,
                            "inputs": {"sse.base.planet-bulk": earth()}});
        if let Some(c) = campaign {
            op["campaign"] = c;
        }
        let r = send(k, op);
        assert_eq!(r["type"], "changes_tried", "{r}");
        r
    };
    // Each check that moves comes back with its departs item ready.
    let r = try_set(&mut k, table_set(vec![]), None);
    assert_eq!(r["ok"], false, "{r}");
    let checks = r["sets"][0]["checks"].as_array().unwrap().clone();
    assert_eq!(checks.len(), 3, "{checks:?}");
    let ready: Vec<Value> = checks.iter().map(|c| c["departs"].clone()).collect();
    for (c, d) in checks.iter().zip(&ready) {
        assert_eq!(d["departs"]["flow"], c["flow"], "{c}");
        assert_eq!(d["departs"]["test"], c["test"], "{c}");
        assert_eq!(d["departs"]["kind"], c["kind"], "{c}");
        assert_eq!(d["was"], c["expected"], "{c}");
        assert_eq!(d["now"], c["now"], "{c}");
    }

    // Only the kinds that have an item move: one confirmed, two still held.
    let r = try_set(&mut k, table_set(vec![ready[0].clone()]), None);
    let s = &r["sets"][0];
    assert_eq!(s["applies"], false, "{s}");
    assert_eq!(s["checks"].as_array().unwrap().len(), 2, "{s}");
    assert!(!s["checks"].as_array().unwrap().contains(&checks[0]), "{s}");

    // All confirmed, with a reason: the set applies, and each departure is
    // said and listed on the pack's fudge list.
    let mut agreed: Vec<Value> = ready.clone();
    agreed[0]["because"] = json!("my table of known worlds");
    let r = try_set(&mut k, table_set(agreed.clone()), None);
    let s = &r["sets"][0];
    assert_eq!(s["applies"], true, "{s}");
    assert!(s["checks"].as_array().unwrap().is_empty(), "{s}");
    let lines: Vec<&str> = s["lines"]
        .as_array()
        .unwrap()
        .iter()
        .map(|l| l.as_str().unwrap())
        .collect();
    let departs_lines: Vec<&&str> = lines
        .iter()
        .filter(|l| l.contains("departs from"))
        .collect();
    assert_eq!(departs_lines.len(), 3, "{lines:?}");
    assert!(
        departs_lines[0].ends_with("(my table of known worlds)."),
        "{lines:?}"
    );
    let pack_doc = r["pack"].clone();
    let fudges = pack_doc["fudges"].as_array().unwrap();
    assert_eq!(fudges.len(), 3, "{pack_doc}");
    assert!(
        fudges[0]["what"]
            .as_str()
            .unwrap()
            .contains("my table of known worlds"),
        "{pack_doc}"
    );
    assert!(
        fudges[0]["stands_in_for"]
            .as_str()
            .unwrap()
            .contains("sse.base-physics"),
        "{pack_doc}"
    );
    // The new expectation is written in the built pack only, and the pack loads.
    let built = &pack_doc["provides"]["flows"][0];
    let test = built["tests"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["name"] == checks[0]["test"])
        .unwrap();
    let kind = checks[0]["kind"].as_str().unwrap();
    assert_eq!(test["expect"][kind]["value"], checks[0]["now"], "{test}");
    let l = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json"), pack_doc.clone()]}),
    );
    assert_eq!(l["type"], "stack_loaded", "{l}");
    let d = send(
        &mut k,
        json!({"op": "derive", "flow": "sse.base.planet-bulk", "inputs": earth()}),
    );
    let g = d["values"]["body.surface_gravity"]["value"]
        .as_f64()
        .unwrap();
    assert!((g - 10.802).abs() < 1e-9, "{d}");
    // The base pack's test is untouched: without the set there is no pack,
    // and the shipped stack still loads with its own checks.
    let r0 = try_set(
        &mut k,
        json!({"said": "nothing", "by": "gm", "items": []}),
        None,
    );
    assert!(r0.get("pack").is_none(), "{r0}");
    let l = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json")]}),
    );
    assert_eq!(l["type"], "stack_loaded", "{l}");

    // A departure agreed at another value keeps the set out, in words.
    let mut off = agreed.clone();
    let was_now = off[1]["now"].as_f64().unwrap();
    off[1]["now"] = json!(was_now + 1.0);
    let r = try_set(&mut k, table_set(off), None);
    let s = &r["sets"][0];
    assert_eq!(s["applies"], false, "{s}");
    let says = says_of(s);
    assert!(
        says.iter().any(|m| m
            == &format!(
                "the departure you agreed gave {}; it now gives {was_now}",
                was_now + 1.0
            )),
        "{says:?}"
    );
    assert!(r.get("pack").is_none(), "{r}");

    // A departure for a check that does not move is not needed and dropped.
    let mut extra = agreed.clone();
    extra.push(json!({"departs": {"flow": "sse.base.planet-bulk", "test": checks[0]["test"], "kind": "body.nothing_here"}, "was": 1.0, "now": 2.0}));
    let r = try_set(&mut k, table_set(extra), None);
    let s = &r["sets"][0];
    assert_eq!(s["applies"], true, "{s}");
    assert!(
        s["lines"]
            .as_array()
            .unwrap()
            .iter()
            .any(|l| l.as_str().unwrap().ends_with(
                "body.nothing_here does not move, so its departure is not needed and is left out"
            )),
        "{s}"
    );
    assert_eq!(r["pack"]["fudges"].as_array().unwrap().len(), 3, "{r}");

    // The campaign's saved pack: the built physics joins it, and an entry it
    // already holds that a set also writes is refused naming both.
    let campaign = json!({"format": "sse.pack/2", "id": "local.c-1234", "version": "0.3.0",
        "kind": ["physics"], "kernel_range": "^0.1", "licence": "Apache-2.0"});
    let r = try_set(&mut k, table_set(agreed.clone()), Some(campaign.clone()));
    assert_eq!(r["pack"]["id"], "local.c-1234", "{r}");
    assert_eq!(r["pack"]["version"], "0.3.0", "{r}");
    assert!(r["problems"].as_array().is_none_or(|p| p.is_empty()), "{r}");
    let mut holding = campaign;
    holding["provides"] = json!({"boxes": [r["pack"]["provides"]["boxes"][0].clone()]});
    let r = try_set(&mut k, table_set(agreed), Some(holding));
    let says: Vec<&str> = r["problems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["says"].as_str().unwrap())
        .collect();
    assert_eq!(
        says,
        ["the campaign's pack already holds the box local.gravity-fix, and the adopted sets also write it; physics enters the pack only through sets, so take it out of the saved pack"],
        "{r}"
    );
}
