//! SS1: one set of ship sums through the API, each figure its block's, and
//! one rocket law everywhere.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// A kernel with the master data sheet loaded (fuel densities, alloys).
fn kernel() -> Kernel {
    let mut k = Kernel::new();
    let sheet: J =
        serde_json::from_str(sse_builtin::text("packs/base-reference/pack.json")).unwrap();
    let r = ask(&mut k, json!({"op": "load_stack", "packs": [sheet]}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

fn example(id: &str) -> J {
    let p: J = serde_json::from_str(sse_builtin::text("packs/base-parts/pack.json")).unwrap();
    p["provides"]["other"]["examples"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["id"] == id)
        .unwrap()["build"]
        .clone()
}

#[test]
fn a_stock_ship_is_summed_by_its_blocks() {
    let mut k = kernel();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "ship": "chemical-transfer"}),
    );
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    let s = &r["sums"];
    let rec = &s["record"];
    let (wet, dry, ve) = (
        rec["wet_t"].as_f64().unwrap(),
        rec["dry_t"].as_f64().unwrap(),
        rec["exhaust_km_s"].as_f64().unwrap() * 1000.0,
    );
    let dv = s["needs"]["drive"]["delta_v_m_s"].as_f64().unwrap();
    // The one law at chemical speeds is Tsiolkovsky's to a part in a billion,
    // and never above it (absolute: the relativistic sum is the smaller).
    let classical = ve * sse_core::math::ln(wet / dry);
    assert!(
        dv < classical && (classical - dv) / classical < 1e-9,
        "{dv} {classical}"
    );
    assert_eq!(s["blocks"]["delta_v_m_s"], "sse.ship.stage_dv");
    // Its mass flow is thrust over exhaust speed.
    let d = &s["needs"]["drive"];
    let f = d["thrust_n"].as_f64().unwrap();
    assert!((d["mass_flow_kg_s"].as_f64().unwrap() - f / ve).abs() < 1e-9 * f / ve);
}

#[test]
fn near_light_the_rocket_law_is_relativistic_everywhere() {
    let mut k = kernel();
    // A tenth of light's exhaust speed and a mass ratio of ten.
    let ship = json!({"name": "Torch", "accel_g": 0.01, "sustained": true,
        "exhaust_km_s": 29979.2458, "wet_t": 10.0, "dry_t": 1.0});
    let r = ask(&mut k, json!({"op": "ship_sums", "ship": ship}));
    let dv = r["sums"]["needs"]["drive"]["delta_v_m_s"].as_f64().unwrap();
    let c = 299_792_458.0;
    let want = c * sse_core::math::tanh(0.1 * sse_core::math::ln(10.0));
    assert!((dv - want).abs() < 1e-6 * want, "{dv} {want}");
    // Classical would say 0.23 c: the law must not.
    assert!(dv < 0.229 * c);
    // Staging the same burn gives the same change of speed.
    let st = ask(
        &mut k,
        json!({"op": "open_universe", "id": "ss1", "seed": "ss1"}),
    );
    assert_eq!(st["type"], "universe_opened", "{st}");
    let one = ask(
        &mut k,
        json!({"op": "staging_dv", "at_s": 0, "stages": [{"dry_kg": 1000.0, "propellant_kg": 9000.0,
            "exhaust_m_s": 29979245.8}]}),
    );
    let sdv = one["dv_m_s"].as_f64().unwrap();
    assert!((sdv - dv).abs() < 1e-9 * dv, "{sdv} {dv}: {one}");
    // Two stages add relativistically: never past light.
    let two = ask(
        &mut k,
        json!({"op": "staging_dv", "at_s": 0, "stages": [
            {"dry_kg": 1000.0, "propellant_kg": 99000.0, "exhaust_m_s": 299792458.0},
            {"dry_kg": 10.0, "propellant_kg": 990.0, "exhaust_m_s": 299792458.0}]}),
    );
    assert!(two["dv_m_s"].as_f64().unwrap() < c, "{two}");
}

#[test]
fn a_build_is_summed_from_its_parts() {
    let mut k = kernel();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "build": example("kestrel"), "year": 1975}),
    );
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    let s = &r["sums"];
    let t = &s["totals"];
    assert!(t["dry_t"].as_f64().unwrap() > 0.0, "{t}");
    assert!(t["propellant_t"].as_f64().unwrap() > 0.0, "{t}");
    assert!(t["thrust_n"].as_f64().unwrap() > 0.0, "{t}");
    // The tank's wall came from the thin-wall block.
    let walls: Vec<&J> = t["mass_from"]
        .as_object()
        .unwrap()
        .values()
        .filter(|m| m["how"] == "wall")
        .collect();
    assert!(
        !walls.is_empty()
            && walls
                .iter()
                .all(|w| w["block"] == "sse.ship.tank_wall_mass"),
        "{t}"
    );
    // The record is what the sums read: wet is dry plus propellant.
    let rec = &s["record"];
    let wet = rec["wet_t"].as_f64().unwrap();
    let dry = rec["dry_t"].as_f64().unwrap();
    assert!((wet - dry - t["propellant_t"].as_f64().unwrap()).abs() < 1e-9 * wet);
    // Crew room for 3 by the crew block.
    assert!(s["needs"]["crew_m3"].as_f64().unwrap() > 0.0);
}

#[test]
fn every_example_ship_sums() {
    let mut k = kernel();
    for id in [
        "kestrel",
        "harbour",
        "lander",
        "long-hauler",
        "frame",
        "wayfarer",
    ] {
        let r = ask(&mut k, json!({"op": "ship_sums", "build": example(id)}));
        assert_eq!(r["type"], "ship_sums_are", "{id}: {r}");
        let t = &r["sums"]["totals"];
        assert!(t["dry_t"].as_f64().unwrap() > 0.0, "{id}: {t}");
        // Every part of an example is on the palette.
        assert!(
            !t["gaps"]
                .as_array()
                .unwrap()
                .iter()
                .any(|g| g["why"] == "not_on_palette"),
            "{id}: {t}"
        );
    }
}

#[test]
fn engines_firing_together_blend_by_mass_flow() {
    let mut k = kernel();
    let build = json!({"format": "sse.build/1", "name": "Mixed", "fuels": ["hydrogen-oxygen"],
        "parts": [
            {"key": "a", "part": "engine-rl10a-3", "drive": {"thrust_n": 1.0e6, "exhaust_km_s": 4.0, "src": "test"}},
            {"key": "b", "part": "engine-rl10a-3", "on": "a", "place": "front",
             "drive": {"thrust_n": 1.0e6, "exhaust_km_s": 2.0, "src": "test"}}]});
    let r = ask(&mut k, json!({"op": "ship_sums", "build": build}));
    let ve = r["sums"]["totals"]["exhaust_km_s"].as_f64().unwrap();
    // Thrust over mass flow, not thrust-weighted (that would be 3).
    assert!((ve - 8.0 / 3.0).abs() < 1e-12, "{r}");
}

#[test]
fn legs_are_fuelled_by_the_rocket_law_backwards() {
    let mut k = kernel();
    let ship =
        json!({"name": "Tug", "accel_g": 0.1, "exhaust_km_s": 4.0, "wet_t": 30.0, "dry_t": 10.0});
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "ship": ship, "reserve": 0.0,
            "legs": [{"dv_m_s": 4000.0 * sse_core::math::ln(2.0)}]}),
    );
    let tank = r["sums"]["legs"]["tank_t"].as_f64().unwrap();
    // A mass ratio of 2 on 10 t dry: 10 t of propellant.
    assert!((tank - 10.0).abs() < 1e-6, "{r}");
    // Refuelled, the tanks hold the larger leg.
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "ship": ship, "reserve": 0.0, "refuel": true,
            "legs": [{"dv_m_s": 1000.0}, {"dv_m_s": 2000.0, "cargo_t": 5.0}]}),
    );
    let per = r["sums"]["legs"]["per_leg_t"].as_array().unwrap();
    assert!(per[1].as_f64().unwrap() > per[0].as_f64().unwrap());
}

#[test]
fn ask_for_one_of_ship_or_build() {
    let mut k = kernel();
    let r = ask(&mut k, json!({"op": "ship_sums"}));
    assert_eq!(r["type"], "error", "{r}");
}
