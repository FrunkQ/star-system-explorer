//! `plan_ascent` served: Apollo 11's rocket on surveyed worlds.
use serde_json::{json, Value};

fn send(k: &mut crate::Kernel, q: Value) -> Value {
    serde_json::to_value(k.handle(serde_json::from_value(q).unwrap())).unwrap()
}

fn saturn() -> Value {
    let text = include_str!("../../../tests/launch/apollo-11.json");
    serde_json::from_str::<Value>(text).unwrap()["rocket"].clone()
}

/// From the Cape on SSE4's own Earth, through the air its climate gives it,
/// the climb is still Apollo 11's; the same rocket turned to the west has the
/// ground's spin against it and arrives with less.
#[test]
fn plan_ascent_flies_a_saturn_v_from_earth() {
    let mut k = crate::Kernel::new();
    let mut fly = |heading: f64| {
        let r = send(
            &mut k,
            json!({"op": "plan_ascent", "fixture": "Earth", "quick": true, "lat_deg": 28.608,
                "lon_deg": -80.604, "heading_deg": heading, "orbit_m": 189_000.0, "rocket": saturn()}),
        );
        assert_eq!(r["type"], "ascent_planned", "{r}");
        r["ascent"].clone()
    };
    let east = fly(72.06);
    let o = &east["ascent"]["outcome"];
    assert_eq!(east["verdict"], "orbit", "{o}");
    let v = |k: &str| o[k].as_f64().unwrap();
    assert!((v("duration_s") - 699.0).abs() < 15.0, "{o}");
    assert!((v("max_q_pa") - 35_200.0).abs() < 7000.0, "{o}");
    assert!((v("propellant_left_kg") - 73_550.0).abs() < 4000.0, "{o}");
    let west = fly(-90.0);
    assert!(west["spin_m_s"].as_f64().unwrap() < -400.0);
    let left = west["ascent"]["outcome"]["propellant_left_kg"]
        .as_f64()
        .unwrap();
    assert!(left < v("propellant_left_kg") - 10_000.0, "{left}");
}

/// Any ship may ask, on its own numbers, and a bad ask says what is wrong.
#[test]
fn plan_ascent_takes_a_ship_and_refuses_nonsense() {
    let mut k = crate::Kernel::new();
    let ask = |world: &str, rocket: Value| json!({"op": "plan_ascent", "fixture": world, "quick": true, "lat_deg": 0.7, "lon_deg": 23.5, "rocket": rocket});
    let r = send(&mut k, ask("Moon", json!({"ship": "chemical-transfer"})));
    assert_eq!(r["type"], "ascent_planned", "{r}");
    assert_eq!(
        r["ascent"]["verdict"], "orbit",
        "{}",
        r["ascent"]["ascent"]["outcome"]
    );
    let r = send(&mut k, ask("Earth", json!({"ship": "chemical-transfer"})));
    assert_eq!(r["ascent"]["verdict"], "stays-on-the-pad");
    let r = send(
        &mut k,
        ask("Moon", json!({"stages": [], "length_m": 1, "width_m": 1})),
    );
    assert_eq!(r["code"], "bad_request", "{r}");
    let r = send(&mut k, ask("Jupiter", saturn()));
    assert_eq!(r["code"], "no_ground", "{r}");
}

/// The best climb a planner finds lies near the edge of falling back. Flown in finer steps than it was looked for in, it
/// must still get there (HA1): Starship, its booster keeping back what it needs to come home, once did not, on a path its
/// own search had called the best.
#[test]
fn starship_gets_to_orbit_on_the_path_picked_for_it() {
    // As the launch pad builds it from the shipyard's design.
    let sea = json!({"count": 3, "thrust_n": 2451662.5, "isp_s": 327.00259517776203, "vacuum_thrust_n": 2624103.5933,
        "vacuum_isp_s": 349.99719578041436, "exit_width_m": 1.3});
    let mut many = sea.clone();
    many["count"] = json!(33);
    many["ease"] = json!({"after_s": 0, "share": 0.9, "vacuum_isp_s": 349.99719578041436});
    let wide = json!({"count": 3, "vacuum_thrust_n": 2606109.7401, "vacuum_isp_s": 379.997246766225, "exit_width_m": 2.3});
    let rocket = json!({"name": "Starship V3 on Super Heavy", "payload_kg": 48000, "length_m": 124.4, "width_m": 9,
        "tapers": [{"from_m": 0, "to_m": 9, "length_m": 14.008410000000007}],
        "stages": [
            {"name": "Super Heavy", "dry_kg": 220000, "propellant_kg": 3650000, "keep_kg": 420000, "engines": [many],
                "length_m": 72.3, "width_m": 9},
            {"name": "Starship", "dry_kg": 120000, "propellant_kg": 1600000, "engines": [sea, wide],
                "length_m": 52.10000000000001, "width_m": 9}]});
    let mut k = crate::Kernel::new();
    let q = json!({"op": "plan_ascent", "fixture": "Earth", "quick": true, "lat_deg": 25.9971, "lon_deg": -97.1581,
        "rocket": rocket, "orbit_m": 152250.0});
    let r = send(&mut k, q);
    let o = &r["ascent"]["ascent"]["outcome"];
    println!("{o}");
    assert_eq!(r["ascent"]["verdict"], "orbit", "{o}");
    // The real one's engines burn for about eight minutes and it does not coast: the one path that coasts to a little more
    // left over falls back when its tip is a hair different.
    assert_eq!(o["drifts"], false, "{o}");
    let took = o["duration_s"].as_f64().unwrap();
    assert!((420.0..560.0).contains(&took), "{took}");
}
