//! The world stack built for any body (three-engines proposal section 3):
//! from the body's own results, not a fixture matched by name.

use crate::sol_tests::open_sol;

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

const SOL: &str = "u:home/sys:sol";

fn address(k: &mut crate::Kernel, name: &str) -> String {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"))
}

fn stack(k: &mut crate::Kernel, name: &str) -> serde_json::Value {
    let a = address(k, name);
    let r = send(k, serde_json::json!({"op":"read_world_stack","body":a}));
    assert_eq!(r["type"], "world_stack_read", "{name}: {r}");
    assert_eq!(r["source"], "built", "{name}");
    assert_eq!(r["body"], a.as_str());
    assert!(
        r["invalid"].as_array().unwrap().is_empty(),
        "{name}: {}",
        r["invalid"]
    );
    r
}

fn shell<'a>(r: &'a serde_json::Value, key: &str) -> Option<&'a serde_json::Value> {
    r["stack"]["shells"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["key"] == key)
}

/// Earth: air (mostly nitrogen), crust, ocean, mantle down to a metal core
/// with a frozen inner core and a dynamo, a water cloud deck; dated, on the
/// ground datum. Every number is the kernel's own, so absolute bounds.
#[test]
fn earth_is_built_from_its_own_results() {
    let mut k = open_sol(&[]);
    let r = stack(&mut k, "Earth");
    let st = &r["stack"];
    assert_eq!(st["datum"], "ground");
    let age = st["age_myr"].as_f64().unwrap();
    assert!((4000.0..5000.0).contains(&age), "{age}");
    assert_eq!(shell(&r, "atmosphere").unwrap()["labels"]["main_gas"], "n2");
    for k in ["crust", "ocean", "mantle", "core"] {
        assert!(shell(&r, k).is_some(), "Earth has no {k}: {st}");
    }
    let radius = st["radius_m"].as_f64().unwrap();
    let core_top = shell(&r, "core").unwrap()["top_m"].as_f64().unwrap();
    // The core's radius is about 3,480 km: its top lies about 2,890 km down.
    let core_r = radius + core_top;
    assert!((2.8e6..4.2e6).contains(&core_r), "core radius {core_r}");
    assert_eq!(
        shell(&r, "mantle").unwrap()["bottom_m"],
        shell(&r, "core").unwrap()["top_m"]
    );
    let clouds: Vec<_> = st["features"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|f| f["kind"] == "cloud_deck")
        .collect();
    assert!(!clouds.is_empty(), "no cloud deck on Earth: {st}");
    assert!(clouds.iter().all(|f| f["in"] == "atmosphere"));
    assert!(!r["ladder"].as_array().unwrap().is_empty());
}

/// The served stack is the one life reads: every shell and region the life
/// pipeline's own stack holds is in it unchanged, except the rock above the
/// core, which now ends at the core's real top instead of halfway down.
#[test]
fn life_reads_the_same_stack() {
    let mut k = open_sol(&[]);
    let a = address(&mut k, "Earth");
    let (ws, _) = k.world_stack(&a).unwrap();
    let (reading, seed) = k.body_reading(&a).unwrap();
    let s = sse_surface::scenario::settings();
    let life = sse_life::world_life::life(
        &reading,
        &[sse_life::scenario::base_life_pack()],
        &s.climate,
        &seed,
    )
    .unwrap();
    assert_eq!(life.stack.regions, ws.regions);
    for l in &life.stack.shells {
        let w = ws.shells.iter().find(|x| x.key == l.key).unwrap();
        if l.key == "mantle" {
            assert_eq!((l.top_m, &l.properties), (w.top_m, &w.properties));
        } else {
            assert_eq!(l.properties, w.properties, "{}", l.key);
            assert_eq!((l.top_m, l.bottom_m), (w.top_m, w.bottom_m), "{}", l.key);
        }
    }
}

/// Every world on the chart gets a stack: Jupiter (no stack before) sits on
/// its 1 bar level with its cloud decks in the air and below it, and an edit
/// changes the stack (the fixtures matched by name never did).
#[test]
fn every_world_has_one_and_edits_reach_it() {
    let mut k = open_sol(&[]);
    let j = stack(&mut k, "Jupiter");
    assert_eq!(j["stack"]["datum"], "1 bar level");
    assert!(shell(&j, "envelope").is_some());
    let decks = j["stack"]["features"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|f| f["kind"] == "cloud_deck")
        .count();
    assert!(decks >= 2, "{}", j["stack"]);
    for name in [
        "Mercury", "Venus", "Mars", "Moon", "Europa", "Titan", "Neptune",
    ] {
        stack(&mut k, name);
    }
    let a = address(&mut k, "Mars");
    let before = stack(&mut k, "Mars")["stack"].clone();
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored","edit":{"address":a,"field":"body.mass","value":5.97e24,"occurred_at_s":0}}),
    );
    assert!(r["type"] != "error", "{r}");
    let after = stack(&mut k, "Mars")["stack"].clone();
    assert_ne!(before, after, "an edit to Mars's mass changes its stack");
}

/// A given stack is still checked (Europa's ocean frozen is a problem); a
/// body off the chart has none and says why.
#[test]
fn given_stacks_are_checked_and_unknown_bodies_refused() {
    let mut k = crate::Kernel::new();
    let mut st: serde_json::Value =
        serde_json::from_str(sse_builtin::text("tests/fixtures/worlds/europa.json")).unwrap();
    for s in st["shells"].as_array_mut().unwrap() {
        if s["properties"].get("salinity").is_some() {
            s["properties"]["temperature_k"] = serde_json::json!(200.0);
        }
    }
    let c = send(
        &mut k,
        serde_json::json!({"op":"read_world_stack","stack":st}),
    );
    assert_eq!(c["source"], "given");
    assert!(
        !c["problems"].as_array().unwrap().is_empty(),
        "{}",
        c["problems"]
    );
    let none = k.handle_json(r#"{"op":"read_world_stack","body":"u:nowhere/sys:0/body:1"}"#);
    assert!(
        none.contains("no_world_stack") || none.contains("no_universe"),
        "{none}"
    );
    let nothing = k.handle_json(r#"{"op":"read_world_stack"}"#);
    assert!(nothing.contains("no_world_stack"), "{nothing}");
}
