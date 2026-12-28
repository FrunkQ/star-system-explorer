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
