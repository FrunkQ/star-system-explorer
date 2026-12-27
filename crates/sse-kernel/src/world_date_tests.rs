//! TP11: one answer to "this world at this date".
use crate::sol_tests::{open_sol_with, send, SOL};
use serde_json::{json, Value};

fn course<'a>(r: &'a Value, name: &str) -> &'a Value {
    let end = format!("/body:{name}");
    r["climates"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["address"].as_str().unwrap().ends_with(&end))
        .unwrap_or_else(|| panic!("{name} has no climates"))
}

fn at(c: &Value, field: &str, i: usize) -> f64 {
    c[field][i].as_f64().unwrap()
}

#[test]
fn every_world_of_the_sun_is_told_how_warm_it_is_at_each_date() {
    let time = serde_json::from_str(sse_builtin::text("packs/base-time/pack.json")).unwrap();
    let mut k = open_sol_with(&[time], &[]);
    let spec = send(&mut k, json!({"op": "resolved_system", "system": SOL}))["spec"].clone();
    let r = send(
        &mut k,
        json!({"op": "look_ahead", "system": spec, "target_myr": 13_000.0}),
    );
    let snaps = r["snapshots"].as_array().unwrap();
    let (earth, mars, jupiter) = (
        course(&r, "earth"),
        course(&r, "mars"),
        course(&r, "jupiter"),
    );
    // Today's figures are the record's own.
    assert!((at(earth, "t_surface_k", 0) - 288.0).abs() < 1.5);
    assert_eq!(at(earth, "starlight", 0), 1.0);
    // By hand, 3 billion years on: the Sun a third brighter, so Mars (hardly
    // any air) is warmer by the fourth root of that, 1.35^(1/4) = 1.078.
    let i = snaps
        .iter()
        .position(|s| s["age_myr"].as_f64().unwrap() > 7_500.0)
        .unwrap();
    let light = at(mars, "starlight", i);
    assert!((1.3..1.45).contains(&light), "{light}");
    let warmer = at(mars, "t_surface_k", i) / at(mars, "t_surface_k", 0);
    assert!(
        (warmer - sse_core::math::pow(light, 0.25)).abs() < 1e-3,
        "{warmer}"
    );
    // Steam under the boiled sea weighs on the ground: some 270 bar.
    let most = |c: &Value, f: &str| {
        let all = c[f].as_array().unwrap().iter();
        all.map(|x| x.as_f64().unwrap()).fold(0.0, f64::max)
    };
    assert!((200.0..320.0).contains(&most(earth, "pressure_bar")));
    // Jupiter keeps its own heat when the light has gone: at a white dwarf
    // its bare temperature is under 20 K, and it stands well above it.
    let last = snaps.len() - 1;
    assert!(at(jupiter, "starlight", last) < 0.01);
    let ratio = at(jupiter, "t_surface_k", last) / at(jupiter, "t_surface_k", 0);
    assert!((0.4..0.95).contains(&ratio), "{ratio}");
    // A swallowed world's list ends where it goes; one still there runs on.
    let mercury = course(&r, "mercury")["starlight"].as_array().unwrap();
    assert!(mercury.len() < snaps.len());
    assert_eq!(jupiter["starlight"].as_array().unwrap().len(), snaps.len());
}

/// The climate map asked at a date: a dried sea's floor is land with a climate
/// of its own, hot and dry, and nothing flows; today is untouched.
#[test]
fn a_climate_map_is_that_of_the_date_asked_for() {
    let mut k = crate::Kernel::new();
    let mut map = |date: Value| {
        let mut ask = json!({"op": "survey_surface", "fixture": "Earth", "quick": true,
            "register": false, "limit": 1});
        for (f, x) in date.as_object().unwrap() {
            ask[f] = x.clone();
        }
        let r = send(&mut k, ask);
        assert_eq!(r["type"], "surface_surveyed", "{r}");
        r["survey"]["climate"].clone()
    };
    let now = map(json!({}));
    let same = map(json!({"starlight": 1.0}));
    assert_eq!(same["t_k"], now["t_k"]);
    assert_eq!(same["currents"], now["currents"]);
    let dry = map(json!({"starlight": 2.0, "sea_left": 0.0, "air_left": 0.5}));
    let sea = |c: &Value| c["zones"].to_string().matches('.').count();
    assert!(
        sea(&now) > 1000 && sea(&dry) < sea(&now) / 10,
        "{} {}",
        sea(&now),
        sea(&dry)
    );
    let mid = |c: &Value| {
        c["t_k"][c["t_k"].as_array().unwrap().len() / 2]
            .as_f64()
            .unwrap()
    };
    assert!(mid(&dry) > mid(&now) + 30.0, "{} {}", mid(&dry), mid(&now));
    assert_eq!(
        (&dry["liquid"], &dry["water"]),
        (&Value::Null, &json!(false))
    );
    assert_eq!(dry["currents"], json!([]));
    let rain: f64 = dry["precip_m_yr"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap())
        .sum();
    assert_eq!(rain, 0.0);
    let half = now["pressure_bar"].as_f64().unwrap() / 2.0;
    assert!(
        (dry["pressure_bar"].as_f64().unwrap() - half).abs() < 0.02 * half,
        "{dry}"
    );
}

#[test]
fn a_date_that_changes_nothing_gives_the_world_as_it_is() {
    let c = sse_weather::scenario::fixture("Earth");
    let d = crate::world_date::WorldDate::new(Some(1.0), None, None, None);
    let then = d.unwrap().unwrap().conditions(&c);
    assert!((then.t_surface_k - c.t_surface_k).abs() < 1e-9);
    assert_eq!((then.pressure_bar, then.liquid), (c.pressure_bar, c.liquid));
}
