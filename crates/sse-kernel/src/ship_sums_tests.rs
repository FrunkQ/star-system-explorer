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

// --- SS2: one set of station sums ---

#[test]
fn the_stanford_torus_spins_about_once_a_minute_from_its_blocks() {
    let mut k = kernel();
    let first = ask(
        &mut k,
        json!({"op": "station_sums", "population": 10000, "living": "home"}),
    );
    assert_eq!(first["type"], "station_sums_are", "{first}");
    let s = &first["sums"];
    // 6,900 m3 a head for a home (base-ships), all of it pressurised.
    assert_eq!(s["volume_m3"], 6.9e7);
    // One gravity at 4 rpm: R = g / (2 pi 4/60)^2, about 56 m.
    let g = sse_core::sheet::G0;
    let w = 2.0 * std::f64::consts::PI * 4.0 / 60.0;
    let r_min = s["spin_min_radius_m"].as_f64().unwrap();
    assert!((r_min - g / (w * w)).abs() < 1e-9, "{r_min}");
    assert_eq!(s["blocks"]["spin_min_radius_m"], "sse.station.spin_radius");
    assert!(s.get("spin").is_none(), "no spin before the frame is drawn");

    let second = ask(
        &mut k,
        json!({"op": "station_sums", "population": 10000, "living": "home", "frame": {"spin_radius_m": 830.0, "reach_m": 895.0, "size_m": 2400.0}}),
    );
    let s = &second["sums"];
    let rpm = s["spin"]["rpm"].as_f64().unwrap();
    // Johnson and Holbrow 1977: the torus turns about once a minute.
    assert!((rpm - 1.038).abs() < 1e-3, "{rpm}");
    // Hoop: g R (1 + 1) x 2 = 32.6 kJ/kg, which steel wire carries.
    assert!(s.get("strength").is_none(), "{s}");
    assert_eq!(s["self_gravity"], false);
    assert!(s["berths"].as_f64().unwrap() >= 1.0);
}

#[test]
fn a_ring_too_big_for_steel_and_a_tower_too_tall_are_megastructures() {
    let mut k = kernel();
    let ring = ask(
        &mut k,
        json!({"op": "station_sums", "population": 100, "frame": {"spin_radius_m": 1.0e5, "reach_m": 1.0e5, "size_m": 2.0e5}}),
    );
    let st = &ring["sums"]["strength"];
    assert_eq!(st["what"], "hoop", "{ring}");
    let need = st["need_j_kg"].as_f64().unwrap();
    let g = sse_core::sheet::G0;
    assert!((need - g * 1.0e5 * 2.0 * 2.0).abs() < 1e-6 * need);
    assert_eq!(st["ordinary"]["what"], "high-strength steel wire");
    assert!(st["needs"].is_object(), "a fibre carries it: {st}");

    let tower = ask(
        &mut k,
        json!({"op": "station_sums", "population": 100, "frame": {"height_m": 1.0e7, "reach_m": 1.0e3, "size_m": 1.0e3}}),
    );
    let st = &tower["sums"]["strength"];
    assert_eq!(st["what"], "tower");
    assert!(st["needs"].is_null(), "past the carbon bond: {st}");
}

#[test]
fn a_station_heavy_enough_holds_a_walker() {
    let mut k = kernel();
    let r = ask(
        &mut k,
        json!({"op": "station_sums", "population": 10, "mass_kg": 1.0e15, "frame": {"reach_m": 1.0e3, "size_m": 2.0e3}}),
    );
    let s = &r["sums"];
    let v = s["escape_m_s"].as_f64().unwrap();
    let want = (2.0 * sse_core::sheet::G * 1.0e15 / 1.0e3).sqrt();
    assert!((v - want).abs() < 1e-9 * want, "{v} {want}");
    assert_eq!(s["self_gravity"], true);
    assert_eq!(s["mass_given"], true);
}

// SD1: one ship design record, kept by the campaign, placed on a craft or not.

fn campaign() -> Kernel {
    let mut k = kernel();
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "sd", "seed": "sd1"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    k
}

/// A hand-built ship, as an imported V3 ship arrives: a ship record's
/// design part.
fn far_trader() -> J {
    json!({
        "format": "sse.design/1", "id": "far-trader", "name": "Far trader", "class": "ship",
        "made": {"stated": {"name": "Far trader", "accel_g": 1.0, "exhaust_km_s": 4.4, "wet_t": 400.0, "dry_t": 250.0,
                          "fuels": ["hydrogen-oxygen"], "landing": {"legs": true, "max_touchdown_m_s": 3.0}}},
    })
}

#[test]
fn a_kept_design_flies_with_what_its_craft_has_aboard() {
    let mut k = campaign();
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": far_trader(), "source": "v3:test#7", "at_s": 0}),
    );
    assert_eq!(r["type"], "design_kept", "{r}");
    assert!(
        r["address"]
            .as_str()
            .unwrap()
            .ends_with("/design:far-trader"),
        "{r}"
    );

    let full = ask(&mut k, json!({"op": "ship_sums", "design": "far-trader"}));
    assert_eq!(full["type"], "ship_sums_are", "{full}");
    let s = &full["sums"];
    assert_eq!(s["design"]["name"], "Far trader");
    assert_eq!(s["design"]["made"], "stated");
    // Half the propellant aboard: less delta-v than full tanks, the design unchanged.
    let half = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "far-trader", "aboard": {"crew": 5, "cargo_t": 30.0, "propellant_t": 75.0}}),
    );
    let rec = &half["sums"]["record"];
    assert_eq!(rec["crew"], 5);
    assert_eq!(rec["cargo_t"], 30.0);
    assert_eq!(rec["propellant_t"], 75.0);
    assert_eq!(
        full["sums"]["record"]["propellant_t"],
        J::Null,
        "a design keeps nothing aboard"
    );

    let listed = ask(&mut k, json!({"op": "designs"}));
    assert_eq!(listed["type"], "designs_listed", "{listed}");
    assert_eq!(listed["designs"].as_array().unwrap().len(), 1);
    assert_eq!(
        listed["designs"][0]["design"]["made"]["stated"]["wet_t"],
        400.0
    );
    assert_eq!(listed["designs"][0]["source"], "v3:test#7");

    // Withdrawn: no longer in force, still there by date.
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "id": "far-trader", "withdraw": true, "at_s": 100}),
    );
    assert_eq!(r["type"], "design_kept", "{r}");
    assert_eq!(
        ask(&mut k, json!({"op": "designs"}))["designs"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
    let then = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "far-trader", "at_s": 50}),
    );
    assert_eq!(then["type"], "ship_sums_are", "{then}");
    let gone = ask(&mut k, json!({"op": "ship_sums", "design": "far-trader"}));
    assert_eq!(gone["code"], "unknown_design", "{gone}");
}

#[test]
fn a_design_from_a_build_sums_as_the_build_and_a_pack_ship_by_id() {
    let mut k = campaign();
    let b = example("kestrel");
    let d = json!({"format": "sse.design/1", "id": "my-hopper", "name": "My hopper", "made": {"build": b}});
    assert_eq!(
        ask(&mut k, json!({"op": "keep_design", "design": d, "at_s": 0}))["type"],
        "design_kept"
    );
    let by_design = ask(&mut k, json!({"op": "ship_sums", "design": "my-hopper"}));
    let by_build = ask(&mut k, json!({"op": "ship_sums", "build": b}));
    assert_eq!(by_design["sums"]["record"], by_build["sums"]["record"]);
    assert_eq!(by_design["sums"]["totals"], by_build["sums"]["totals"]);

    let of = json!({"format": "sse.design/1", "id": "tug", "made": {"of": "chemical-transfer"}});
    assert_eq!(
        ask(
            &mut k,
            json!({"op": "keep_design", "design": of, "at_s": 0})
        )["type"],
        "design_kept"
    );
    let a = ask(&mut k, json!({"op": "ship_sums", "design": "tug"}));
    let b = ask(
        &mut k,
        json!({"op": "ship_sums", "ship": "chemical-transfer"}),
    );
    assert_eq!(a["sums"]["record"], b["sums"]["record"]);
}

/// YD0: a kept build pins the packs its parts came from and keeps its year;
/// a stated design's marks ride with it; a pack may carry designs.
#[test]
fn a_kept_build_pins_its_parts_packs_and_year() {
    let mut k = Kernel::new();
    let text = |p: &str| -> J { serde_json::from_str(sse_builtin::text(p)).unwrap() };
    let mut set = json!({
        "format": "sse.pack/2", "id": "acme.tugs", "version": "1.0.0", "kind": ["universe"], "kernel_range": ">=0.1",
        "licence": "CC-BY-4.0",
        "provides": {"other": {"designs": [{
            "format": "sse.design/1", "id": "acme.hopper", "name": "Hopper", "year": 2040,
            "made": {"build": example("kestrel")}
        }]}}
    });
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [text("packs/base-reference/pack.json"), text("packs/base-parts/pack.json"), set.clone()]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "yd", "seed": "yd0"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");

    // A pack's design sums with no campaign copy, at its own year.
    let s = ask(&mut k, json!({"op": "ship_sums", "design": "acme.hopper"}));
    assert_eq!(s["type"], "ship_sums_are", "{s}");
    assert_eq!(s["sums"]["design"]["year"], 2040);

    let d = json!({"format": "sse.design/1", "id": "my-hopper", "year": 2061, "made": {"build": example("kestrel")}});
    let r = ask(&mut k, json!({"op": "keep_design", "design": d, "at_s": 0}));
    assert_eq!(r["type"], "design_kept", "{r}");
    let kept = &ask(&mut k, json!({"op": "designs"}))["designs"][0]["design"];
    assert_eq!(kept["year"], 2061);
    let pin = &kept["parts_from"][0];
    assert_eq!(pin["id"], "sse.base-parts", "{kept}");
    assert!(
        pin["fingerprint"]
            .as_str()
            .unwrap()
            .starts_with("sse.base-parts@"),
        "{pin}"
    );

    // Stated figures say whether they were imported; a wrong mark is refused.
    let mut v3 = far_trader();
    v3["made"]["stated"]["marks"] = json!({"exhaust_km_s": "imported", "wet_t": "authored"});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": v3, "at_s": 0}),
    );
    assert_eq!(r["type"], "design_kept", "{r}");
    v3["made"]["stated"]["marks"] = json!({"wet_t": "measured"});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": v3, "at_s": 0}),
    );
    assert_eq!(r["code"], "bad_design", "{r}");

    // A pack design that does not read refuses its pack, in words.
    set["provides"]["other"]["designs"][0]["made"] = json!({"wings": true});
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [text("packs/base-reference/pack.json"), set]}),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(r["report"].as_str().unwrap().contains("acme.hopper"), "{r}");
}

#[test]
fn a_design_that_does_not_sum_is_refused_when_kept() {
    let mut k = campaign();
    let nowhere = json!({"format": "sse.design/1", "id": "ghost", "made": {"of": "no-such-ship"}});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": nowhere, "at_s": 0}),
    );
    assert_eq!(r["type"], "error", "{r}");
    // Notes beside the parts are refused, not dropped quietly.
    let mut bad = far_trader();
    bad["fit"] = json!({"sensors": [{"name": "radar"}]});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": bad, "at_s": 0}),
    );
    assert_eq!(r["code"], "bad_design", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "far-trader", "ship": "chemical-transfer"}),
    );
    assert_eq!(r["type"], "error", "{r}");
    assert_eq!(
        ask(&mut k, json!({"op": "designs"}))["designs"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

// SN1: a ship's sensors give its lenses, worked out from what each catches.

fn traveller() -> J {
    serde_json::from_str(
        &std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../packs/traveller/pack.json"
        ))
        .unwrap(),
    )
    .unwrap()
}

#[test]
fn a_build_with_sensor_parts_sees_the_lenses_its_instruments_catch() {
    let mut k = kernel();
    let mut b = example("kestrel");
    let parts = b["parts"].as_array_mut().unwrap();
    parts.push(json!({"key": "eye", "part": "sensor-camera", "on": "capsule", "place": "hull"}));
    parts.push(
        json!({"key": "mag", "part": "sensor-magnetometer", "on": "capsule", "place": "hull"}),
    );
    let r = ask(&mut k, json!({"op": "ship_sums", "build": b}));
    let s = &r["sums"];
    assert_eq!(s["record"]["sensors"].as_array().unwrap().len(), 2, "{s}");
    // The base camera spans 0.4 to 0.9 um: visible and the near infrared.
    assert_eq!(
        s["bands"],
        json!(["visible", "infrared", "mag"]),
        "{}",
        s["sensors"]
    );
    assert_eq!(
        s["sensors"][0]["instruments"][0]["bands"],
        json!(["visible", "infrared"])
    );
    let plain = ask(
        &mut k,
        json!({"op": "ship_sums", "build": example("kestrel")}),
    );
    assert!(
        plain["sums"]["bands"].is_null(),
        "no sensors, no lenses claimed"
    );
}

#[test]
fn a_traveller_suite_is_every_band_its_instruments_catch_and_a_range_band() {
    let mut k = kernel();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
        serde_json::from_str::<J>(sse_builtin::text("packs/base-reference/pack.json")).unwrap(), traveller()]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let ship = json!({"name": "Free trader", "accel_g": 1.0, "exhaust_km_s": 3000.0, "wet_t": 840.0, "dry_t": 800.0,
                      "sensors": [{"kind": "suite_advanced"}, {"kind": "no-such-sensor"}]});
    let r = ask(&mut k, json!({"op": "ship_sums", "ship": ship}));
    let s = &r["sums"];
    assert_eq!(
        s["bands"],
        json!(["xray", "ultraviolet", "visible", "infrared", "radio", "mag"]),
        "{}",
        s["sensors"]
    );
    assert_eq!(s["sensors"][0]["range_band"], "far");
    assert_eq!(
        s["sensors"][0]["dm"],
        J::Null,
        "only range_band, range_m and source ride along"
    );
    assert!(s["sensors"][1]["why"]
        .as_str()
        .unwrap()
        .contains("no-such-sensor"));
    // A standard ship, handed over whole as the pack holds it, lists its own instruments.
    let standard =
        traveller()["provides"]["other"]["nav_ships"]["ships"]["traveller.far_trader"].clone();
    assert!(standard["sensors"].is_array(), "{standard}");
    let r = ask(&mut k, json!({"op": "ship_sums", "ship": standard}));
    assert!(
        r["sums"]["bands"].as_array().is_some_and(|b| !b.is_empty()),
        "{r}"
    );
}

/// YD18 (design 18.4 fixes 1 to 4): a magnetic trap holds antimatter by mass
/// and needs power to keep it; a projector runs on it under FTL and its
/// endurance is the load over the rate; an engine whose mix no store holds,
/// and stores needing more power than the build makes, are checklist lines.
#[test]
fn stores_keep_their_load_running_parts_last_and_missing_stores_are_named() {
    let mut k = Kernel::new();
    let text = |p: &str| -> J { serde_json::from_str(sse_builtin::text(p)).unwrap() };
    let base = text("packs/base-parts/pack.json");
    let part = |id: &str| -> J {
        base["provides"]["other"]["palette"]["parts"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == id)
            .unwrap()
            .clone()
    };
    let mut trap = part("tank-2m");
    trap["id"] = json!("acme.trap");
    trap["name"] = json!("antimatter trap");
    trap["kind"] = json!("store");
    trap["holds"] = json!({"of": "antimatter", "kg": 30.0,
        "keep": {"power_w": 2.0e7, "all_at_once": true, "why": "a stand-in for the coils"}});
    let mut projector = part("tank-2m");
    projector["id"] = json!("acme.projector");
    projector["name"] = json!("projector");
    projector["kind"] = json!("drive");
    projector["runs_on"] =
        json!([{"mix": "antimatter", "kg_s": 1.0e-5, "heat_w": 1.0e10, "when": "ftl"}]);
    let set = json!({
        "format": "sse.pack/2", "id": "acme.carrier", "version": "1.0.0", "kind": ["universe"],
        "kernel_range": ">=0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {"palette": {"parts": [trap, projector]}}}
    });
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [text("packs/base-reference/pack.json"), base.clone(), set]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let build = json!({"name": "carrier", "parts": [
        {"key": "t", "part": "acme.trap"},
        {"key": "p", "part": "acme.projector"},
        {"key": "e", "part": "engine-rl10a-3"}
    ]});
    let s = ask(
        &mut k,
        json!({"op": "ship_sums", "build": build, "year": 2100}),
    );
    assert_eq!(s["type"], "ship_sums_are", "{s}");
    let t = &s["sums"]["totals"];
    assert_eq!(t["held_kg"]["antimatter"], 30.0, "{t}");
    assert_eq!(t["keep_w"], 2.0e7);
    let run = &t["running"][0];
    assert_eq!(run["mix"], "antimatter");
    assert_eq!(run["when"], "ftl");
    let days = run["endurance_s"].as_f64().unwrap() / 86400.0;
    assert!(
        (days - 34.72).abs() < 0.01,
        "30 kg at 10 mg/s lasts about 34.7 days, got {days}"
    );
    let gaps = t["gaps"].as_array().unwrap();
    let no_store: Vec<&J> = gaps.iter().filter(|g| g["why"] == "no_store").collect();
    for row in ["h2", "o2"] {
        assert!(
            no_store
                .iter()
                .any(|g| g["part"] == "RL10A-3 engine" && g["needs"] == row),
            "the hydrolox engine needs a store of {row}, one line per reactant: {gaps:?}"
        );
    }
    assert!(
        !no_store.iter().any(|g| g["part"] == "projector"),
        "the trap reaches the projector: {gaps:?}"
    );
    let keep = gaps
        .iter()
        .find(|g| g["why"] == "keep_power")
        .expect("keep power line");
    assert_eq!(keep["need_w"], 2.0e7);

    // Stores of the mix's own rows reach it: a tank of the mix `hydrogen`
    // holds h2, a tank of o2 holds o2, and the engine's lines are met.
    let build = json!({"name": "stage", "fuels": ["hydrogen"], "parts": [
        {"key": "h", "part": "tank-4m", "fuel": "hydrogen"},
        {"key": "o", "part": "tank-2m", "fuel": "o2"},
        {"key": "e", "part": "engine-rl10a-3"}
    ]});
    let s = ask(
        &mut k,
        json!({"op": "ship_sums", "build": build, "year": 2100}),
    );
    let gaps = s["sums"]["totals"]["gaps"].as_array().unwrap().clone();
    assert!(
        !gaps.iter().any(|g| g["why"] == "no_store"),
        "hydrogen and oxygen tanks feed a hydrolox engine: {gaps:?}"
    );
}
