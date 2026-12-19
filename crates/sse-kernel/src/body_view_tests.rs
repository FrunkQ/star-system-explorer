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
    let w = crate::adopt::worlds_at(&u.chronicle, &sys, None, None, &s).unwrap();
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
