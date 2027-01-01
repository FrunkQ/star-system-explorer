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

pub(crate) fn example(id: &str) -> J {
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
        serde_json::from_str::<J>(sse_builtin::text("packs/base-reference/pack.json")).unwrap(),
        serde_json::from_str::<J>(include_str!("../../../packs/base-manifest/pack.json")).unwrap(), traveller()]}),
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

/// YD19 (design section 21): one list of states per ship. A lab that drops a
/// stage, lets one half out on a cable and spins: each state summed as it
/// stands, the felt gravity at each crew room from the lever rule and the
/// spin, the drop one way; and states naming parts or poses the build lacks
/// are refused when kept.
#[test]
fn a_ship_s_states_are_summed_one_by_one_and_spin_gives_felt_gravity() {
    let mut k = campaign();
    let build = json!({"name": "lab", "parts": [
        {"key": "fore", "part": "habitat-4m"},
        {"key": "aft", "part": "habitat-4m", "on": "fore"},
        {"key": "stage", "part": "tank-4m", "on": "aft"},
        {"key": "engine", "part": "engine-rl10a-3", "on": "stage"}
    ]});
    let lab = json!({"format": "sse.design/1", "id": "lab", "year": 2080, "made": {"build": build},
    "states": [
        {"id": "stack", "name": "Together, stage on", "to": [{"state": "together", "s": 30}]},
        {"id": "together", "name": "Stage dropped", "mounts": {"stage": "released"},
         "to": [{"state": "let-out", "s": 3600}]},
        {"id": "let-out", "mounts": {"stage": "released", "aft": {"let_out_m": 450}},
         "to": [{"state": "spinning", "s": 7200}, {"state": "together", "s": 3600}]},
        {"id": "spinning", "mounts": {"stage": "released", "aft": {"let_out_m": 450}},
         "spin": {"rpm": 1.9}, "to": [{"state": "let-out", "s": 7200}]}
    ]});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": lab, "at_s": 0}),
    );
    assert_eq!(r["type"], "design_kept", "{r}");
    let s = ask(&mut k, json!({"op": "ship_sums", "design": "lab"}));
    assert_eq!(s["type"], "ship_sums_are", "{s}");
    let states = s["sums"]["states"].as_array().unwrap();
    assert_eq!(states.len(), 4);
    let by = |id: &str| states.iter().find(|x| x["id"] == id).unwrap();
    assert_eq!(by("stack")["parts"], 4);
    assert_eq!(
        by("together")["parts"],
        2,
        "the stage and its engine go together"
    );
    assert!(by("stack")["wet_t"].as_f64().unwrap() > by("together")["wet_t"].as_f64().unwrap());
    assert_eq!(
        by("stack")["to"][0]["one_way"],
        true,
        "dropping a stage cannot be undone"
    );
    assert_eq!(by("let-out")["to"][1]["one_way"], false, "reeling in can");

    let spin = &by("spinning")["spin"];
    let decks = spin["decks"].as_array().unwrap();
    assert_eq!(decks.len(), 2, "{spin}");
    // Two equal crew rooms 450 m apart each turn 225 m out: at 1.9 turns a
    // minute that is (2 pi 1.9 / 60)^2 x 225 / g0, about 0.91 g.
    for d in decks {
        assert!(
            (d["radius_m"].as_f64().unwrap() - 225.0).abs() < 1e-6,
            "{d}"
        );
        let g = d["felt_g"].as_f64().unwrap();
        assert!((g - 0.9081).abs() < 1e-3, "{d}");
    }
    assert!(spin["comfort_rpm"].as_f64().is_some(), "{spin}");

    // Where the two halves turn about: their shared centre of mass.
    assert_eq!(spin["about"]["mount"], "aft", "{spin}");
    assert!((spin["about"]["near_m"].as_f64().unwrap() - 225.0).abs() < 1e-6);

    // Asked in a state, the sums are of the build as it stands there.
    let whole = s["sums"]["record"]["wet_t"].as_f64().unwrap();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "lab", "state": "together"}),
    );
    assert_eq!(r["sums"]["state"], "together", "{r}");
    let dropped = r["sums"]["record"]["wet_t"].as_f64().unwrap();
    assert_eq!(dropped, by("together")["wet_t"].as_f64().unwrap());
    assert!(dropped < whole, "{dropped} of {whole}");
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "lab", "state": "gone"}),
    );
    assert_eq!(r["code"], "unknown_state", "{r}");
    // The Shipyard asks with a build not kept yet and its states: the same answer.
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "build": lab["made"]["build"], "states": lab["states"], "year": 2080}),
    );
    assert_eq!(r["sums"]["states"], s["sums"]["states"], "{r}");

    // A state naming a part the build lacks, or a pose a part does not have.
    let bad = json!({"format": "sse.design/1", "id": "lab-2", "made": {"build": {"name": "x", "parts": [
        {"key": "fore", "part": "habitat-4m"}]}},
        "states": [{"id": "a", "mounts": {"aft": "released"}}]});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": bad, "at_s": 0}),
    );
    assert_eq!(r["type"], "error", "{r}");
    assert!(
        r["message"].as_str().unwrap().contains("no part \"aft\""),
        "{r}"
    );
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": {"format": "sse.design/1", "id": "lab-3",
        "made": {"build": {"name": "x", "parts": [{"key": "fore", "part": "habitat-4m"}]}},
        "states": [{"id": "a", "poses": {"fore": "open"}}]}, "at_s": 0}),
    );
    assert!(
        r["message"].as_str().unwrap().contains("does not move"),
        "{r}"
    );
    // A garage's own gate is a door: a state opens or shuts it, and nothing else.
    for (pose, kept) in [("open", true), ("shut", true), ("ajar", false)] {
        let r = ask(
            &mut k,
            json!({"op": "keep_design", "design": {"format": "sse.design/1", "id": format!("gate-{pose}"),
            "made": {"build": {"name": "x", "parts": [{"key": "g", "part": "room-garage"}]}},
            "states": [{"id": "a", "poses": {"g": pose}}]}, "at_s": 0}),
        );
        assert_eq!(r["type"] != "error", kept, "{pose}: {r}");
    }
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": {"format": "sse.design/1", "id": "lab-4",
        "made": {"build": {"name": "x", "parts": [{"key": "fore", "part": "habitat-4m"}]}},
        "states": [{"id": "a", "to": [{"state": "b", "s": 1}]}]}, "at_s": 0}),
    );
    assert!(
        r["message"].as_str().unwrap().contains("not a state"),
        "{r}"
    );
}

/// YD19: a craft put in a state (`construct.state`, a dated fact) flies as
/// its design stands there from that date on: a dropped stage's mass is gone.
/// A state its design no longer names counts for nothing.
#[test]
fn a_craft_flies_as_the_state_it_was_put_in_from_that_date_on() {
    let mut k = campaign();
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": {"format": "sse.design/1", "id": "lab", "made": {"build":
            {"name": "lab", "parts": [
                {"key": "fore", "part": "habitat-4m"},
                {"key": "stage", "part": "tank-4m", "on": "fore"}]}},
            "states": [{"id": "stack", "to": [{"state": "dropped", "s": 30}]},
                {"id": "dropped", "mounts": {"stage": "released"}}]}, "at_s": 0}),
    );
    assert_eq!(r["type"], "design_kept", "{r}");
    let set = |k: &mut Kernel, field: &str, value: J, at_s: i64| {
        let r = ask(
            k,
            json!({"op": "set_authored", "edit": {"address": "u:sd/ship:lab-1", "field": field,
                "value": value, "occurred_at_s": at_s}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    };
    set(&mut k, "construct.design", json!({"design": "lab"}), 0);
    let a: sse_core::Address = "u:sd/ship:lab-1".parse().unwrap();
    let wet = |k: &mut Kernel, at_s: i64| {
        let ship = k.ship_of_construct(&a, at_s).expect("it has a ship");
        ship["wet_t"].as_f64().unwrap()
    };
    let whole = wet(&mut k, 50);
    set(
        &mut k,
        "construct.state",
        json!({"state": "dropped", "from": "stack", "since_s": 100, "s": 30}),
        100,
    );
    assert_eq!(wet(&mut k, 50), whole, "before the drop it is whole");
    let after = wet(&mut k, 200);
    assert!(after < whole, "{after} of {whole}");
    set(&mut k, "construct.state", json!({"state": "gone"}), 300);
    assert_eq!(
        wet(&mut k, 400),
        whole,
        "a state the design lacks is as built"
    );
}

/// YD19: a part with a hinge has poses a state may name; the state's sums
/// carry the pose, and a pose the hinge does not have is refused.
#[test]
fn a_hinged_part_s_pose_is_named_by_a_state() {
    let mut k = Kernel::new();
    let text = |p: &str| -> J { serde_json::from_str(sse_builtin::text(p)).unwrap() };
    let base = text("packs/base-parts/pack.json");
    let mut wing = base["provides"]["other"]["palette"]["parts"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "radiator-panel")
        .expect("a radiator panel on the base palette")
        .clone();
    wing["id"] = json!("acme.split-wing");
    wing["kind"] = json!("wing");
    wing["motion"] =
        json!({"kind": "hinge", "axis": [1, 0, 0], "poses": {"closed": 0, "open": 12}});
    let set = json!({
        "format": "sse.pack/2", "id": "acme.wings", "version": "1.0.0", "kind": ["universe"],
        "kernel_range": ">=0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {"palette": {"parts": [wing]}}}
    });
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [text("packs/base-reference/pack.json"), base, set]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "w", "seed": "w1"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let build = json!({"name": "fighter", "parts": [
        {"key": "body", "part": "habitat-4m"},
        {"key": "wing", "part": "acme.split-wing", "on": "body"}
    ]});
    let d = json!({"format": "sse.design/1", "id": "fighter", "made": {"build": build.clone()},
    "states": [
        {"id": "cruise", "poses": {"wing": "closed"}, "to": [{"state": "attack", "s": 3}]},
        {"id": "attack", "poses": {"wing": "open"}, "to": [{"state": "cruise", "s": 3}]}
    ]});
    let r = ask(&mut k, json!({"op": "keep_design", "design": d, "at_s": 0}));
    assert_eq!(r["type"], "design_kept", "{r}");
    let s = ask(&mut k, json!({"op": "ship_sums", "design": "fighter"}));
    let st = &s["sums"]["states"];
    assert_eq!(st[1]["poses"]["wing"], "open", "{st}");
    assert_eq!(st[0]["to"][0]["s"], 3.0);
    assert_eq!(st[0]["to"][0]["one_way"], false);
    let bad = json!({"format": "sse.design/1", "id": "fighter-2", "made": {"build": build},
        "states": [{"id": "a", "poses": {"wing": "folded"}}]});
    let r = ask(
        &mut k,
        json!({"op": "keep_design", "design": bad, "at_s": 0}),
    );
    assert!(
        r["message"]
            .as_str()
            .unwrap_or("")
            .contains("no pose \"folded\""),
        "{r}"
    );
}

// --- BM1: what a base needs of its world ---

#[test]
fn a_moon_base_is_buried_and_nuclear_and_a_mild_one_is_neither() {
    let mut k = kernel();
    // The Moon: no air, about half a sievert a year in the open, a two-week night.
    let moon = ask(
        &mut k,
        json!({"op": "base_sums", "population": 12, "pressure_pa": 0, "temperature_k": 250, "dose_sv_s": 1.6e-8,
            "insolation_w_m2": 1361, "latitude_deg": 20, "solar_day_s": 2551443, "shell_m2": 1000}),
    );
    assert_eq!(moon["type"], "base_sums_are", "{moon}");
    let s = &moon["sums"];
    let f = |s: &serde_json::Value, k: &str| s[k].as_f64().unwrap_or_else(|| panic!("{k}: {s}"));
    assert_eq!(s["push"], "out");
    assert_eq!(s["round"], true);
    // 0.505 Sv a year down to 0.05 is 2.31 lengths of a tonne and three fifths a square metre: 2.3 m of soil.
    assert!((f(s, "cover_m") - 2.31).abs() < 0.02, "{s}");
    assert_eq!(s["source"], "reactor");
    assert_eq!(s["source_why"], "long_night");
    assert!((20.0..400.0).contains(&f(s, "standoff_m")), "{s}");
    // Five or six millimetres of aluminium hold the air in a wide hall.
    assert!((0.004..0.012).contains(&f(s, "wall_m")), "{s}");
    // 0.3 x 1000 x 44.
    assert!((f(s, "heat_w") - 13200.0).abs() < 1.0, "{s}");

    // A mild world with air like the people's own.
    let mild = ask(
        &mut k,
        json!({"op": "base_sums", "population": 12, "pressure_pa": 101325, "temperature_k": 290, "dose_sv_s": 1e-11,
            "insolation_w_m2": 1361, "latitude_deg": 20, "solar_day_s": 86400}),
    );
    let s = &mild["sums"];
    assert_eq!(s["push"], "even");
    assert_eq!(s["round"], false);
    assert_eq!(f(s, "cover_m"), 0.0);
    assert_eq!(s["source"], "solar");
    assert!(f(s, "store_j") > 0.0 && s.get("standoff_m").is_none());

    // Air pressing harder than its people bear crushes the walls inward.
    let deep = ask(
        &mut k,
        json!({"op": "base_sums", "population": 12, "pressure_pa": 9.2e6}),
    );
    assert_eq!(deep["sums"]["push"], "in");
    // What is not known is not guessed.
    let bare = ask(&mut k, json!({"op": "base_sums", "population": 12}));
    for k in ["wall_m", "cover_m", "heat_w", "sunlight_w_m2", "wind_pa"] {
        assert!(bare["sums"].get(k).is_none(), "{k}: {bare}");
    }
    assert_eq!(bare["sums"]["stores"], json!([]));
}

/// BM1: what is kept answers to the people, the air outside and the ships it
/// fuels, and any one store can be lost.
#[test]
fn a_bases_stores_answer_to_its_people_its_air_and_the_ships_it_fuels() {
    let mut k = kernel();
    let mut stores = |people: f64, pa: f64, ships: f64| {
        let r = ask(
            &mut k,
            json!({"op": "base_sums", "population": people, "pressure_pa": pa, "ships_fuelled": ships}),
        );
        assert_eq!(r["type"], "base_sums_are", "{r}");
        r["sums"]["stores"].as_array().unwrap().clone()
    };
    let one = |s: &[serde_json::Value], id: &str| {
        s.iter()
            .find(|x| x["id"] == id)
            .unwrap_or_else(|| panic!("{id}: {s:?}"))
            .clone()
    };
    let f = |s: &serde_json::Value, k: &str| s[k].as_f64().unwrap();
    let small = stores(10.0, 0.0, 0.0);
    // Food for ten for half a year at 0.62 kg a day.
    assert!((f(&one(&small, "food"), "mass_kg") - 1116.0).abs() < 1e-6);
    // Water: ten days with none won back, and half a year at two parts in a hundred lost.
    assert!((f(&one(&small, "water"), "mass_kg") - (2956.0 + 1064.16)).abs() < 1e-6);
    assert!(small
        .iter()
        .all(|s| s["from"] == "kept" && s["id"] != "fuel"));
    for s in &small {
        // Four stores where nothing stops a small stone; three hold it all.
        assert_eq!(s["count"], 4);
        assert!((3.0 * f(s, "each_kg") / f(s, "mass_kg") - 1.0).abs() < 1e-12);
    }
    // More people keep more, and a port's fuel dwarfs the rest.
    let big = stores(100.0, 0.0, 8.0);
    assert!(
        (f(&one(&big, "air"), "mass_kg") / f(&one(&small, "air"), "mass_kg") - 10.0).abs() < 1e-9
    );
    assert_eq!(f(&one(&big, "fuel"), "mass_kg"), 800_000.0);
    assert!(f(&one(&big, "fuel"), "each_m3") > 50.0 * f(&one(&big, "water"), "each_m3"));
    // Unbreathable air still stops small stones.
    assert_eq!(one(&stores(10.0, 9.0e4, 0.0), "air")["count"], 3);
}

/// BM2: a works keeps what it wins, gas, liquid and ore each its own way, and
/// only a mine leaves a hole and a tip.
#[test]
fn a_works_keeps_what_it_wins_and_a_mine_leaves_a_hole() {
    let mut k = kernel();
    let mut won = |people: f64, wares: &[&str]| {
        let r = ask(
            &mut k,
            json!({"op": "base_sums", "population": people, "pressure_pa": 0.0, "wares": wares}),
        );
        assert_eq!(r["type"], "base_sums_are", "{r}");
        r["sums"].clone()
    };
    let one = |s: &J, id: &str| -> J {
        let all = s["stores"].as_array().unwrap();
        all.iter()
            .find(|x| x["id"] == id)
            .cloned()
            .unwrap_or(J::Null)
    };
    let gas = won(40.0, &["gas"]);
    // Forty people win 5 t a day each, and three days of it wait.
    let g = one(&gas, "gas");
    assert_eq!(g["from"], "won");
    assert_eq!(g["keep"], "pressure");
    assert!((g["mass_kg"].as_f64().unwrap() - 6.0e5).abs() < 1e-3, "{g}");
    // Every store is filled: together they are the whole.
    let whole = g["each_kg"].as_f64().unwrap() * g["count"].as_f64().unwrap();
    assert!((whole - 6.0e5).abs() < 1e-3, "{g}");
    assert_eq!(gas["pit_m3"], J::Null);
    assert_eq!(one(&gas, "ore"), J::Null);
    let mine = won(60.0, &["ore"]);
    assert_eq!(one(&mine, "ore")["keep"], "silo");
    // 73,040 t of rock each at 2,700 kg/m3; three parts in four
    // thrown away, and lying a third looser.
    let pit = mine["pit_m3"].as_f64().unwrap();
    assert!((pit - 60.0 * 7.304e7 / 2700.0).abs() < 1.0, "{pit}");
    let tip = mine["spoil_m3"].as_f64().unwrap();
    assert!((tip / pit - 0.975).abs() < 1e-9, "{tip}");
    // The bigger the base, the bigger its hole: twice the people, twice the rock.
    let of = |s: &J| s["pit_m3"].as_f64().unwrap();
    assert!((of(&won(120.0, &["ore"])) / pit - 2.0).abs() < 1e-9);
    // A mine beside a base that is there for something else is a tenth of one,
    // and what is dug to be looked at waits in no silo.
    let own = won(60.0, &["rock"]);
    assert!((of(&own) / pit - 0.1).abs() < 1e-9, "{own}");
    assert_eq!(one(&own, "rock")["keep"], "silo");
    let trial = won(60.0, &["samples"]);
    assert!((of(&trial) / pit - 0.02).abs() < 1e-9, "{trial}");
    assert_eq!(one(&trial, "samples"), J::Null);
    // None asked for, none kept.
    assert_eq!(one(&won(60.0, &[]), "ore"), J::Null);
}

/// BM1: the power follows the rooms drawn, and a base runs on what it is asked
/// to where the place allows it.
#[test]
fn a_bases_power_follows_its_rooms_and_what_it_is_asked_to_run_on() {
    let mut k = kernel();
    let mut sums = |loads: serde_json::Value, power: serde_json::Value, flux: f64| {
        let r = ask(
            &mut k,
            json!({"op": "base_sums", "population": 24, "pressure_pa": 101325, "insolation_w_m2": flux,
                "solar_day_s": 86400, "loads": loads, "power": power}),
        );
        assert_eq!(r["type"], "base_sums_are", "{r}");
        r["sums"].clone()
    };
    let f = |s: &serde_json::Value, k: &str| s[k].as_f64().unwrap_or_else(|| panic!("{k}: {s}"));
    let bare = sums(json!({}), json!([]), 1361.0);
    // Two labs at 20 kW and an air plant at 5 MW; an unknown thing draws nothing.
    let busy = sums(
        json!({"lab": 2, "air-plant": 1, "teapot": 9}),
        json!([]),
        1361.0,
    );
    assert_eq!(f(&bare, "loads_w"), 0.0);
    assert_eq!(f(&busy, "loads_w"), 5_040_000.0);
    assert!((f(&busy, "power_w") - f(&bare, "power_w") - 5_040_000.0).abs() < 1e-6);
    // Too much for the ground its people can cover in panels: a reactor.
    assert_eq!(
        (&bare["source"], &busy["source"]),
        (&json!("solar"), &json!("reactor"))
    );

    let fission = sums(json!({}), json!(["fission"]), 1361.0);
    let fusion = sums(json!({}), json!(["fusion"]), 1361.0);
    assert_eq!(
        (&fission["reactor"], &fusion["reactor"]),
        (&json!("fission"), &json!("fusion"))
    );
    assert_eq!(fusion["source_why"], "asked");
    assert!(fusion.get("panels_m2").is_none());
    // Better at making power, so it burns less heat for the same work.
    assert!(f(&fusion, "reactor_heat_w") < f(&fission, "reactor_heat_w"));
    let both = sums(json!({}), json!(["solar", "fusion"]), 1361.0);
    assert_eq!(both["source"], "both");
    assert!((2.0 * f(&both, "panels_m2") / f(&bare, "panels_m2") - 1.0).abs() < 1e-9);
    // No sun to ask for.
    let dark = sums(json!({}), json!(["solar"]), 0.0);
    assert_eq!(
        (&dark["source"], &dark["source_why"]),
        (&json!("reactor"), &json!("dark"))
    );
}

/// SD5: a screen reads its settings from the packs in force: the built-in
/// block where no pack brings one, a loaded pack's own where it does, and
/// nothing for a key nobody carries.
#[test]
fn settings_are_read_from_the_packs_in_force() {
    let mut k = kernel();
    let q = json!({"op": "settings_in_force", "keys": ["base_design", "nobody_has_this"]});
    let r = ask(&mut k, q.clone());
    assert_eq!(r["type"], "settings_are", "{r}");
    let built_in = r["settings"]["base_design"].clone();
    assert!(built_in["rooms"].as_array().is_some_and(|x| x.len() > 5));
    assert!(r["settings"].get("nobody_has_this").is_none());

    let mut own = built_in.clone();
    own["rooms"] = json!([own["rooms"][0]]);
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [{"format": "sse.pack/2", "kind": ["physics"], "requires": [], "id": "t.base", "version": "1.0.0",
        "licence": "Apache-2.0", "provides": {"other": {"base_design": own}}}]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, q);
    assert_eq!(r["settings"]["base_design"], own, "{r}");
}

/// Spinning sections: crew wheels on a still hull. Each room's own distance
/// gives what is felt there, a gravity asked for sets the rate, two wheels
/// going opposite ways cancel, and a drum in the ship's line leaves the hull
/// ahead of it still.
#[test]
fn a_section_turns_by_itself_and_can_be_set_by_the_gravity_wanted() {
    let mut k = campaign();
    let build = json!({"name": "warship", "parts": [
        {"key": "hull", "part": "tank-4m"},
        {"key": "drum", "part": "habitat-4m", "on": "hull", "place": "front"},
        {"key": "bridge", "part": "habitat-4m", "on": "drum", "place": "front"},
        {"key": "arm-1", "part": "tank-4m", "on": "hull", "place": "hull"},
        {"key": "pod-1", "part": "habitat-4m", "on": "arm-1", "place": "front"},
        {"key": "arm-2", "part": "tank-4m", "on": "hull", "place": "hull"},
        {"key": "pod-2", "part": "habitat-4m", "on": "arm-2", "place": "front"}
    ]});
    let wheel = |arm: &str, pod: &str, way: f64, spin: J| {
        let mut s = spin;
        s["axis"] = json!([way, 0.0, 0.0]);
        s["floors_m"] = json!({ pod: 24.0 });
        json!({"parts": [arm], "spin": s})
    };
    let mut sums = |state: J| {
        let r = ask(
            &mut k,
            json!({"op": "ship_sums", "build": build, "year": 2080, "states": [state]}),
        );
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        r["sums"]["states"][0].clone()
    };
    let near = |v: &J, want: f64| {
        let v = v.as_f64().unwrap();
        assert!(
            (v - want).abs() < 1e-3 * want.abs().max(1e-3),
            "{v} is not {want}"
        );
    };
    // 0.38 g 24 m out: sqrt(0.38 x 9.80665 / 24) x 60 / 2 pi = 3.763 turns a minute.
    let g = json!({"felt_g": 0.38});
    let two = sums(json!({"id": "a", "sections": [
        wheel("arm-1", "pod-1", 1.0, g.clone()), wheel("arm-2", "pod-2", -1.0, g.clone())]}));
    for (i, pod) in ["pod-1", "pod-2"].iter().enumerate() {
        let s = &two["sections"][i];
        near(&s["rpm"], 3.7628);
        assert_eq!(s["turns_with_it"], 2, "the arm and its pod");
        assert_eq!(s["decks"].as_array().unwrap().len(), 1, "{s}");
        assert_eq!(s["decks"][0]["part"], *pod);
        near(&s["decks"][0]["felt_g"], 0.38);
    }
    assert!(two["turning_left"].as_f64().unwrap() < 1e-9, "{two}");
    assert!(two.get("spin").is_none(), "the ship itself is still");
    let one = sums(json!({"id": "a", "sections": [wheel("arm-1", "pod-1", 1.0, g.clone())]}));
    near(&one["turning_left"], 1.0);
    // By its turns a minute: four times the weight at twice the rate.
    let fast = sums(json!({"id": "a", "sections": [
        wheel("arm-1", "pod-1", 1.0, json!({"rpm": 2.0 * 3.7628}))]}));
    near(&fast["sections"][0]["decks"][0]["felt_g"], 4.0 * 0.38);
    // On a ship that turns the same way, the wheel needs only the rest of the rate.
    let on = sums(
        json!({"id": "a", "spin": {"rpm": 1.0, "axis": [1, 0, 0], "radius_m": 2.0},
        "sections": [wheel("arm-1", "pod-1", 1.0, g.clone())]}),
    );
    near(&on["sections"][0]["rpm"], 2.7628);
    near(&on["sections"][0]["decks"][0]["felt_g"], 0.38);
    assert_eq!(
        on["spin"]["decks"].as_array().unwrap().len(),
        3,
        "the rooms not on the wheel"
    );
    // A drum in the ship's line: the bridge ahead of it stays still.
    let drum = sums(json!({"id": "a", "sections": [
        {"parts": ["drum"], "spin": {"felt_g": 0.1, "floors_m": {"drum": 2.0}}}]}));
    assert_eq!(drum["sections"][0]["turns_with_it"], 1);
    // Nothing says how far out the floor is: said, not refused.
    let lost = sums(json!({"id": "a", "sections": [{"parts": ["drum"], "spin": {"felt_g": 0.1}}]}));
    assert!(lost["sections"][0]["rpm"].is_null());
    assert!(lost["sections"][0]["why"]
        .as_str()
        .unwrap()
        .contains("how far out"));
    // Both ways of setting it at once, or a part that is not there, is a mistake in the design.
    for bad in [
        json!([{"parts": ["drum"], "spin": {"felt_g": 0.1, "rpm": 1.0}}]),
        json!([{"parts": ["ring"], "spin": {"rpm": 1.0}}]),
        json!([{"parts": ["drum", "drum"], "spin": {"rpm": 1.0}}]),
    ] {
        let r = ask(
            &mut k,
            json!({"op": "ship_sums", "build": build, "year": 2080, "states": [{"id": "a", "sections": bad}]}),
        );
        assert_eq!(r["code"], "bad_design", "{r}");
    }
}

/// BM7: a base's dishes answer to who it talks to, what it listens for and how
/// far off they are.
#[test]
fn a_bases_dishes_answer_to_what_they_must_reach() {
    let mut k = kernel();
    let mut dishes = |people: f64, ids: &[&str]| {
        let r = ask(
            &mut k,
            json!({"op": "base_sums", "population": people, "links": ids}),
        );
        assert_eq!(r["type"], "base_sums_are", "{r}");
        r["sums"]["links"].as_array().unwrap().clone()
    };
    let f = |s: &serde_json::Value, k: &str| s[k].as_f64().unwrap();
    // 10 W to a dish of gain 100 forty thousand km up, at 3.6 cm: with
    // 49 Mbit/s for twelve people wanted, 3.0 m does it.
    let few = dishes(12.0, &["orbit"]);
    assert_eq!(few.len(), 1);
    assert_eq!(few[0]["count"], 1);
    assert!((f(&few[0], "dish_m") - 3.0).abs() < 0.1, "{few:?}");
    assert!(f(&few[0], "carries_bits_s") >= f(&few[0], "bits_s"));
    // More people, more to say.
    let many = dishes(200.0, &["orbit"]);
    assert!(f(&many[0], "count") * f(&many[0], "dish_m") * f(&many[0], "dish_m") > 9.0 * 9.0);
    // Listening for hand radios on eight ships at once takes eight dishes, and
    // no more people make the ships' radios stronger.
    let spy = dishes(12.0, &["overhead"]);
    assert_eq!(spy[0]["count"], 8);
    assert_eq!(spy, dishes(200.0, &["overhead"]));
    // How far off the rest of a system is comes from its world, so with none
    // said nothing is guessed; and a base asked for no dishes has none.
    assert!(dishes(12.0, &["system", "traffic"]).is_empty());
    assert!(dishes(12.0, &[]).is_empty());
}

#[test]
fn parts_keep_their_own_heat_or_cold() {
    let mut k = kernel();
    let mut skins = |id: &str| -> std::collections::BTreeMap<String, J> {
        let r = ask(&mut k, json!({"op": "ship_sums", "build": example(id)}));
        let list = r["sums"]["skins"]
            .as_array()
            .unwrap_or_else(|| panic!("{r}"));
        list.iter()
            .map(|s| (s["key"].as_str().unwrap().to_string(), s.clone()))
            .collect()
    };
    let of_kind = |id: &str, kind: &str| -> Vec<String> {
        let parts = sse_physics::read::<sse_nav::build::ShipParts>();
        example(id)["parts"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|p| parts.palette.parts[p["part"].as_str().unwrap()].kind == kind)
            .map(|p| p["key"].as_str().unwrap().to_string())
            .collect()
    };
    let ship = skins("long-hauler");
    let at = |s: &J, f: &str| s[f].as_f64().unwrap_or_else(|| panic!("{f}: {s}"));
    for t in of_kind("long-hauler", "tank") {
        assert!(
            (13.0..25.0).contains(&at(&ship[&t], "within_k")),
            "liquid hydrogen: {}",
            ship[&t]
        );
        assert!(at(&ship[&t], "u_w_m2_k") > 0.0);
    }
    for c in of_kind("long-hauler", "habitat") {
        assert!(
            (285.0..305.0).contains(&at(&ship[&c], "within_k")),
            "{}",
            ship[&c]
        );
    }
    let sheds = of_kind("long-hauler", "radiator");
    assert!(!sheds.is_empty());
    for x in sheds {
        assert_eq!(at(&ship[&x], "sheds_k"), 300.0);
        assert!(ship[&x].get("within_k").is_none());
    }
    // A mix is as cold as what fills most of its tank: in hydrogen and oxygen, the hydrogen.
    let kestrel = skins("kestrel");
    let t = &of_kind("kestrel", "tank")[0];
    assert!(
        (13.0..25.0).contains(&at(&kestrel[t], "within_k")),
        "{}",
        kestrel[t]
    );
    // Its truss and engine keep nothing of their own.
    assert!(of_kind("kestrel", "engine")
        .iter()
        .all(|e| !kestrel.contains_key(e)));
}

fn record_of(k: &mut Kernel, build: &J) -> J {
    let r = ask(k, json!({"op": "ship_sums", "build": build}));
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    r["sums"].clone()
}

/// VS4: a build's own parts say whether its drive can hold a long burn. The
/// line is an hour and a half at the push she is flown at, the period of a
/// low orbit (base-ships `long_burn`).
#[test]
fn a_rocket_with_minutes_of_fuel_says_it_burns_in_kicks() {
    let mut k = kernel();
    // A chemical rocket: minutes of fuel.
    let r = record_of(&mut k, &example("kestrel"));
    assert_eq!(r["record"]["sustained"], false, "{r}");
    let why = r["short_burns"].as_str().unwrap();
    assert!(
        why.contains("minutes") && why.contains("short kicks"),
        "{why}"
    );
}

/// Every design of every pack, with what its own parts say it can keep up
/// (VS4). Prints a row each: `cargo test -p sse-kernel --lib
/// survey_of_built_ships -- --ignored --nocapture`.
#[test]
#[ignore = "a survey to read, not a gate"]
fn survey_of_built_ships() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let read = |p: &std::path::Path| -> Option<J> {
        serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()
    };
    let mut packs: Vec<J> = vec![];
    for dir in ["packs", "store-packs"] {
        let mut all: Vec<_> = std::fs::read_dir(root.join(dir))
            .unwrap()
            .filter_map(|e| Some(e.ok()?.path().join("pack.json")))
            .collect();
        all.sort();
        for path in &all {
            let Some(mut p) = read(path) else { continue };
            // As the bundler makes it: each file of parts the pack holds, under its path.
            let o = &mut p["provides"]["other"];
            let mut held = serde_json::Map::new();
            for list in ["parts", "assemblies", "rockets"] {
                for f in o["builds"][list].as_array().into_iter().flatten() {
                    let f = f.as_str().unwrap();
                    let whole = read(&path.with_file_name(f));
                    held.insert(
                        f.into(),
                        whole.unwrap_or_else(|| panic!("{path:?} has no {f}")),
                    );
                }
            }
            if !held.is_empty() {
                o["contents"] = J::Object(held);
            }
            packs.push(p);
        }
    }
    let sheet = read(&root.join("packs/base-reference/pack.json")).unwrap();
    let parts: Vec<J> = packs
        .iter()
        .filter(|p| {
            let o = &p["provides"]["other"];
            let id = p["id"].as_str().unwrap_or("");
            !id.starts_with("sse.base-") && (!o["designs"].is_null() || !o["builds"].is_null())
        })
        .cloned()
        .collect();
    let mut k = Kernel::new();
    let mut stack = vec![sheet];
    // Each pack above the ones it needs.
    let mut left: Vec<J> = parts;
    while !left.is_empty() {
        let waits: Vec<J> = left.iter().map(|p| p["id"].clone()).collect();
        let ready = |p: &J| {
            let needs = p["requires"].as_array().into_iter().flatten();
            !needs.into_iter().any(|r| waits.contains(&r["id"]))
        };
        let (now, later): (Vec<J>, Vec<J>) = left.iter().cloned().partition(ready);
        assert!(!now.is_empty(), "packs need each other in a ring");
        stack.extend(now);
        left = later;
    }
    let r = ask(&mut k, json!({"op": "load_stack", "packs": stack}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    for p in &packs {
        for d in p["provides"]["other"]["designs"]
            .as_array()
            .into_iter()
            .flatten()
        {
            let build = &d["made"]["build"];
            if !build.is_object() {
                continue;
            }
            let r = ask(
                &mut k,
                json!({"op": "ship_sums", "build": build, "year": d["year"]}),
            );
            let s = &r["sums"];
            let (rec, n, t) = (&s["record"], &s["needs"], &s["totals"]);
            println!(
                "ROW {}",
                json!([
                    p["id"],
                    d["id"],
                    d["class"],
                    rec["crew"],
                    rec["accel_g"],
                    rec["sustained"],
                    rec["g_limit"],
                    n["drive"]["burn_s"],
                    n["radiator_m2"],
                    t["radiator_m2"],
                    rec["fuels"],
                    s["limit_says"],
                    r["message"]
                ])
            );
        }
    }
}

/// VS5: with nobody aboard, a craft with no joint to give way is built at the
/// least for the ride up, 6 g (base-ships `breakup.ride_up_g`), not a crew's 3.
#[test]
fn a_craft_in_one_piece_is_built_for_the_ride_up() {
    let mut k = kernel();
    let one = json!({"name": "probe", "crew": 0, "parts": [{"key": "fore", "part": "habitat-4m"}]});
    let r = record_of(&mut k, &one);
    assert_eq!(r["record"]["g_limit"], 6.0, "{r}");
    let says = r["limit_says"].as_str().unwrap();
    assert!(
        says.contains("The ride up on a launcher sets this"),
        "{says}"
    );
}
