//! BV1, the one body view: the walk from a body to its star at any depth.

use crate::sol_tests::{open_sol, send, world, SOL};

/// A moon of the Moon is lit by the Sun at the Earth's distance: its year is
/// the Earth's. Before the one body view the climate took the distance of
/// its host's orbit, so a moonlet of the Moon stood 0.0026 AU from the Sun.
#[test]
fn a_moon_of_a_moon_takes_its_planets_year() {
    let mut k = open_sol(&[]);
    let moon = world(&mut k, "Moon")["address"]
        .as_str()
        .unwrap()
        .to_string();
    let earth = world(&mut k, "Earth")["address"]
        .as_str()
        .unwrap()
        .to_string();
    let moonlet = format!("{SOL}/body:900");
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,"edits":[
            {"address":moonlet,"field":"body.mass","value":1.0e15},
            {"address":moonlet,"field":"body.radius","value":5.0e3},
            {"address":moonlet,"field":"orbit.host","value":moon},
            {"address":moonlet,"field":"orbit.semi_major_axis","value":2.0e6}
        ]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let u = k.universe().ok().unwrap();
    let sys: sse_core::Address = SOL.parse().unwrap();
    let s = sse_surface::scenario::settings();
    let w = crate::adopt::worlds_at(&u.chronicle, &u.seed, &sys, None, None, &s).unwrap();
    let at = |a: &str| {
        let a: sse_core::Address = a.parse().unwrap();
        w.bodies
            .iter()
            .find(|b| b.address == a)
            .unwrap_or_else(|| panic!("{a} not among the worlds"))
            .clone()
    };
    let e = at(&earth).orbit.unwrap().a_au;
    let got = at(&moonlet)
        .star_au
        .expect("a moon's distance from its star");
    assert!(
        (got - e).abs() < 1e-9,
        "moonlet {got} AU from the Sun, Earth {e} AU"
    );
}

/// BV2: a hand edit to a grown world's mass reaches what is worked out from
/// it. Before, `worlds_at` built a grown system's worlds from the formation
/// run alone, so the edit changed the stored fact and nothing else.
#[test]
fn a_hand_edit_reaches_a_grown_world() {
    let mut k = crate::Kernel::new();
    send(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"bv2","seed":"bv2"}),
    );
    let surfaces = |k: &mut crate::Kernel, system: &str| {
        let r = send(
            k,
            serde_json::json!({"op":"resolved_system","system":system}),
        );
        assert_eq!(r["type"], "system_resolved", "{:.300}", r.to_string());
        r
    };
    // The first of a few grown systems with a world that has ground.
    let (system, r) = (0..8)
        .find_map(|n| {
            let system = format!("u:bv2/sys:{n}");
            let a = send(
                &mut k,
                serde_json::json!({"op":"adopt","formation":{"seed":format!("bv2-{n}"),"system":system}}),
            );
            assert!(a["events"].is_array(), "{a}");
            let r = surfaces(&mut k, &system);
            let any = r["surfaces"].as_array().is_some_and(|s| !s.is_empty());
            any.then_some((system, r))
        })
        .expect("a grown system with a world that has ground");
    let system = system.as_str();
    let s = r["surfaces"].as_array().unwrap();
    let w = s.first().expect("a grown world with a surface");
    let addr = w["address"].as_str().unwrap().to_string();
    let mass = r["facts"][&addr]["body.mass"].as_f64().unwrap();
    let before = w["gravity_m_s2"]
        .as_f64()
        .unwrap_or_else(|| panic!("{w:.400}"));
    let e = send(
        &mut k,
        serde_json::json!({"op":"set_authored","edit":{"address":addr,"field":"body.mass",
            "value":2.0 * mass,"occurred_at_s":0}}),
    );
    assert_eq!(e["type"], "authored", "{e}");
    let r = surfaces(&mut k, system);
    let after = r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["address"] == addr.as_str())
        .unwrap()["gravity_m_s2"]
        .as_f64()
        .unwrap();
    // Same radius, twice the mass: twice the pull at the ground.
    assert!(
        (after / before - 2.0).abs() < 1e-6,
        "{addr}: gravity {before} then {after} after doubling its mass"
    );
}
