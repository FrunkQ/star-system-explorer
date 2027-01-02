//! LA10 through the kernel: a whole visit, down with its cargo and back up.

use crate::any_ship_tests::with_spaceflight;
use crate::sol_tests::send;
use serde_json::{json, Value as J};

fn visit(k: &mut crate::Kernel, on: &str, craft: J, more: J) -> J {
    let mut q = json!({"op":"plan_visit","fixture":on,"quick":true,"craft":craft,"lat_deg":0.7,"lon_deg":23.5});
    for (key, v) in more.as_object().unwrap() {
        q[key] = v.clone();
    }
    let r = send(k, q);
    assert_eq!(r["type"], "visit_planned", "{r}");
    r["visit"].clone()
}

/// A pad that bears anything.
fn pad() -> J {
    json!({"name":"Pad 1","rated_kg":5.0e6,"radius_m":30.0})
}

fn kg(v: &J, k: &str) -> f64 {
    v[k].as_f64().unwrap_or_else(|| panic!("no {k} in {v}"))
}

#[test]
fn a_lander_brings_cargo_to_the_moon_and_comes_back() {
    let mut k = crate::Kernel::new();
    let empty = visit(
        &mut k,
        "Moon",
        json!({"design":"turnstone"}),
        json!({"deck": pad()}),
    );
    assert_eq!(empty["can"], "yes", "{empty}");
    let laden = json!({"deck": pad(), "cargo_down_kg": 1000.0, "cargo_up_kg": 500.0});
    let v = visit(&mut k, "Moon", json!({"design":"turnstone"}), laden);
    assert_eq!(v["can"], "yes", "{v}");
    // Cargo costs fuel both ways, and nothing comes from nowhere.
    assert!(
        kg(&v, "landed_with_kg") < kg(&empty, "landed_with_kg") - 100.0,
        "{v}"
    );
    assert!(
        kg(&v, "back_with_kg") < kg(&empty, "back_with_kg") - 100.0,
        "{v}"
    );
    let used = v["down"]["descent"]["outcome"]["propellant_used_kg"]
        .as_f64()
        .unwrap();
    let out = v["down"]["left_orbit"]["propellant_kg"].as_f64().unwrap();
    let all = out + used + kg(&v, "landed_with_kg");
    assert!((kg(&v, "comes_down_with_kg") - all).abs() < 1e-6, "{v}");
    // The Moon's parking orbit is the planner's, a tenth of its radius up; leaving it takes some 30 to 40 m/s.
    assert!((170_000.0..178_000.0).contains(&kg(&v, "orbit_m")), "{v}");
    let burn = v["down"]["left_orbit"]["burn_m_s"].as_f64().unwrap();
    assert!((25.0..45.0).contains(&burn), "{burn}");
    let reached = &v["up"]["ascent"]["outcome"];
    let low = reached["lowest_m"].as_f64().unwrap();
    assert!((low - kg(&v, "orbit_m")).abs() < 5_000.0, "{reached}");
    let went_up = v["up"]["mass_kg"].as_f64().unwrap();
    let came_down = v["down"]["lander"]["mass_kg"].as_f64().unwrap() - used;
    assert!(
        (came_down - 500.0 - went_up).abs() < 1e-3,
        "{came_down} {went_up}"
    );
    // It is the same way down and the same way up as asked for alone.
    assert!(
        v["down"]["descent"]["telemetry"].is_null() && v["up"]["ascent"]["telemetry"].is_null()
    );
}

#[test]
fn what_it_needs_on_the_ground_takes_it_back_and_little_less_does_not() {
    let mut k = crate::Kernel::new();
    let ask = |k: &mut crate::Kernel, more: f64| {
        let q = json!({"deck": pad(), "cargo_up_kg": 500.0, "refuel_kg": more});
        visit(k, "Moon", json!({"design":"fulmar"}), q)
    };
    let v = ask(&mut k, 0.0);
    assert_eq!(v["can"], "no", "{v}");
    let needs = kg(&v, "needs_kg");
    assert!(v["words"].as_str().unwrap().contains("needs about"), "{v}");
    let given = ask(&mut k, needs);
    assert_eq!(given["can"], "yes", "{given}");
    assert_eq!(ask(&mut k, 0.85 * needs)["can"], "no");
}

#[test]
fn a_ship_from_a_pack_is_told_what_to_put_in_on_mars() {
    let mut k = crate::Kernel::new();
    with_spaceflight(&mut k);
    let v = visit(
        &mut k,
        "Mars",
        json!({"design":"starship-v3"}),
        json!({"deck": pad()}),
    );
    // About 2.5 times its empty weight, far from full tanks.
    let needs = kg(&v, "needs_kg");
    assert!((180_000.0..350_000.0).contains(&needs), "{v}");
}

#[test]
fn what_cannot_come_back_says_why() {
    let mut k = crate::Kernel::new();
    with_spaceflight(&mut k);
    let on = |k: &mut crate::Kernel, w: &str, id: &str, deck: J| {
        let v = visit(k, w, json!({"design": id}), json!({"deck": deck}));
        (
            v["can"].as_str().unwrap().to_string(),
            v["words"].as_str().unwrap().to_string(),
        )
    };
    let (can, why) = on(&mut k, "Earth", "soyuz-ms", pad());
    assert!(can == "no" && why.contains("only its capsule"), "{why}");
    let (can, why) = on(&mut k, "Titan", "dragonfly-entry", pad());
    assert!(
        can == "no" && why.contains("blades push on the air"),
        "{why}"
    );
    let (can, why) = on(&mut k, "Moon", "badger", pad());
    assert!(can == "no" && why.contains("made to drive"), "{why}");
    // A runway must be long enough for what rolls on it.
    let strip =
        |long: f64| json!({"name":"Runway 1","rated_kg":5.0e6,"radius_m":30.0,"length_m":long});
    let (can, why) = on(&mut k, "Earth", "space-shuttle-orbiter", strip(1000.0));
    assert!(
        can == "no" && why.contains("Runway 1 is 1000 m long"),
        "{why}"
    );
    let (can, why) = on(&mut k, "Earth", "space-shuttle-orbiter", strip(4500.0));
    assert!(
        can != "yes" && why.starts_with("It lands on Earth"),
        "{can} {why}"
    );
}

#[test]
fn too_much_aboard_is_refused_and_a_stage_goes_up_alone() {
    let mut k = crate::Kernel::new();
    let mut q = json!({"op":"plan_visit","fixture":"Moon","quick":true,"craft":{"design":"turnstone"},"lat_deg":0.7,
        "lon_deg":23.5,"propellant_kg":11000.0});
    assert_eq!(send(&mut k, q.clone())["code"], "bad_request");
    q["propellant_kg"] = json!(7000.0);
    q["deck"] = pad();
    q["cargo_up_kg"] = json!(100.0);
    q["up"] = json!({"name":"top","length_m":3.0,"width_m":3.0,"stages":[{"name":"top","dry_kg":1000.0,
        "propellant_kg":2300.0,"engines":[{"count":1,"vacuum_thrust_n":16000.0,"vacuum_isp_s":311.0}]}]});
    let v = send(&mut k, q)["visit"].clone();
    assert_eq!(v["can"], "yes", "{v}");
    assert_eq!(v["up"]["rocket"]["payload_kg"], 100.0);
}

/// With strong engines on a light ship the last burn is a second or two long: what it falls before the burn takes hold
/// has to be counted. It hit the ground at 5 to 23 m/s where the air had slowed it to a steady fall.
#[test]
fn a_light_ship_falling_through_thick_air_lights_in_time() {
    let mut k = crate::Kernel::new();
    for (on, cargo) in [
        ("Titan", 0.0),
        ("Titan", 200.0),
        ("Earth", 0.0),
        ("Earth", 3000.0),
    ] {
        for hard in [false, true] {
            let r = send(
                &mut k,
                json!({"op":"plan_visit","fixture":on,"quick":true,"craft":{"design":"kittiwake","last_blast":hard},
                    "lat_deg":0.7,"lon_deg":23.5,"propellant_kg":8000.0,"cargo_down_kg":cargo,"deck":pad(),
                    "up":{"length_m":1.0,"width_m":1.0,"stages":[{"name":"none","dry_kg":1.0,"propellant_kg":1.0,"engines":[]}]}}),
            );
            let o = &r["visit"]["down"]["descent"]["outcome"];
            let v = o["touchdown_m_s"].as_f64().unwrap();
            assert!(
                o["result"] == "landed" && v < 2.5,
                "{on} {cargo} {hard}: {o}"
            );
        }
    }
}
