//! WX0c: over a sea frozen over, the air is read on top of its ice, never down
//! at its floor. A tester's ice world with 29 mbar of air read 4,868 °C and
//! 15,600 bar: the air worked out hundreds of kilometres down in its sea.
use crate::sol_tests::{open_sol, open_sol_with, send, SOL};
use serde_json::{json, Value};

const SYS: &str = "u:home/sys:5";
const BAR: f64 = 0.029;

fn place(k: &mut crate::Kernel, system: &str, body: &str, lat: f64, h: f64, ice: bool) -> Value {
    let r = send(
        k,
        json!({"op":"weather","want":"place","system":system,"body":body,"lat":lat,"lon":1.0,
            "day":10.0,"height_m":h,"sea":false,"ice":ice}),
    );
    assert_eq!(r["type"], "weather_read", "{r}");
    r["data"].clone()
}

/// A grown world two fifths water, moved out to 3 AU under 29 mbar.
fn ice_world(k: &mut crate::Kernel) -> String {
    let r = send(
        k,
        json!({"op":"adopt","formation":{"seed":"cold","system":SYS,"star_pins":{"primary_mass":1.0}}}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    let r = send(k, json!({"op":"resolved_system","system":SYS}));
    let body = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["interior.water_mass_fraction"].as_f64() > Some(0.3))
        .expect("a world mostly under water")
        .0
        .clone();
    let edits = json!([
        {"address": body, "field": "hydrosphere.water_mass", "value": 4.2e23},
        {"address": body, "field": "atmosphere.surface_pressure", "value": BAR * 1e5},
        {"address": body, "field": "orbit.semi_major_axis", "value": 4.488e11}]);
    let r = send(
        k,
        json!({"op":"send_intent","seat":"gm","at_s":0,
            "intent":{"kind":"set_values","at_yr":4_568_000_000_i64,"edits":edits}}),
    );
    assert_eq!(r["applied"]["type"], "authored", "{r}");
    body
}

#[test]
fn the_air_on_a_frozen_sea_is_the_worlds_own() {
    let mut k = open_sol_with(&[], &[]);
    let body = ice_world(&mut k);
    let r = send(
        &mut k,
        json!({"op":"resolved_system","system":SYS,"tiles_only":true,
            "tiles":[{"body":body,"face":0,"level":0,"x":0,"y":0}]}),
    );
    let t = &r["tiles"][0];
    let i = t["cover"]
        .as_array()
        .unwrap()
        .iter()
        .position(|c| c == 4)
        .expect("ice on its sea");
    let floor = t["elevation_dm"][i].as_f64().unwrap() / 10.0;
    assert!(floor < -100_000.0, "a deep sea: {floor} m");
    let on_top = place(&mut k, SYS, &body, 1.0, 0.0, true);
    let now = place(&mut k, SYS, &body, 1.0, floor, true);
    assert_eq!(now["now"]["pressure_bar"], BAR);
    let (a, b) = (
        now["now"]["temperature_k"].as_f64().unwrap(),
        on_top["now"]["temperature_k"].as_f64().unwrap(),
    );
    assert!((a - b).abs() < 20.0 && a < 250.0, "{a} K against {b} K");
    assert!(now["sea"].is_null(), "ice has no waves: {}", now["sea"]);

    // A craft comes down on the ice too, through the world's own thin air.
    let r = send(
        &mut k,
        json!({"op":"plan_descent","quick":true,"lander":"mars-lander","system":SYS,"body":body,"lat_deg":1.0,"lon_deg":1.0}),
    );
    let rho = r["descent"]["air_at_site"]["density_kg_m3"]
        .as_f64()
        .unwrap_or_else(|| panic!("{r}"));
    assert!((0.01..0.2).contains(&rho), "{rho} kg/m3");
}

#[test]
fn ice_in_a_dry_worlds_low_ground_keeps_its_deeper_air() {
    let mut k = open_sol(&[]);
    let mars = format!("{SOL}/body:mars");
    let p = |k: &mut crate::Kernel, h| {
        place(k, SOL, &mars, -42.0, h, true)["now"]["pressure_bar"]
            .as_f64()
            .unwrap()
    };
    let (datum, hellas) = (p(&mut k, 0.0), p(&mut k, -7000.0));
    assert!(hellas > 1.5 * datum, "{hellas} bar against {datum} bar");
    // Earth's Arctic pack: the sea's top, and no waves under the ice.
    let earth = format!("{SOL}/body:earth");
    let pole = place(&mut k, SOL, &earth, 88.0, -4000.0, true);
    let bar = pole["now"]["pressure_bar"].as_f64().unwrap();
    assert!((0.9..1.1).contains(&bar), "{bar} bar at the pole");
    assert!(pole["sea"].is_null());
}
