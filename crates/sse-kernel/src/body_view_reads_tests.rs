//! BV5: navigation and rings read a world from its own row on the one body
//! view. NAV's body takes its field from `body.magnetic_moment` and leaves a
//! world set loose behind; a ring named by its world's address takes that
//! world's mass, radius and moons from its facts, whatever the ask says.

use crate::sol_tests::{open_sol, send, SOL};
use sse_core::Address;

fn address_named(k: &mut crate::Kernel, name: &str) -> String {
    let r = send(
        k,
        serde_json::json!({"op": "resolved_system", "system": SOL}),
    );
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"))
}

#[test]
fn nav_reads_each_world_from_its_row() {
    let mut k = open_sol(&[
        ("earth", "body.magnetic_moment", 8.0e22.into()),
        ("mars", "body.unbound", true.into()),
    ]);
    let earth = address_named(&mut k, "Earth");
    let mars = address_named(&mut k, "Mars");
    let u = k.universe.as_ref().unwrap();
    let system: Address = SOL.parse().unwrap();
    let (sys, _) = crate::nav::nav_system(crate::nav::Source::System {
        ch: &u.chronicle,
        system: &system,
        at_s: None,
        run: None,
        ports: &[],
        air: false,
        seed: Some(&u.seed),
    })
    .unwrap_or_else(|_| panic!("Sol as NAV reads it"));
    let e = sys
        .bodies
        .iter()
        .find(|b| b.address == earth)
        .expect("Earth is flown to");
    assert_eq!(e.magnetic_moment_a_m2, Some(8.0e22));
    assert!((e.mass_earth - 1.0).abs() < 1e-3, "{}", e.mass_earth);
    assert!(
        sys.bodies.iter().all(|b| b.address != mars),
        "a world set loose has left the system"
    );
}

#[test]
fn a_rings_world_is_read_from_its_facts() {
    let mut k = open_sol(&[]);
    let saturn = address_named(&mut k, "Saturn");
    let ask = |host: serde_json::Value| {
        let mut a = serde_json::json!({
            "key": saturn,
            "sculptors": [],
            "ring": {"inner_m": 7.4e7, "outer_m": 1.37e8},
        });
        if !host.is_null() {
            a["host"] = host;
        }
        serde_json::json!({"op": "ring_structure", "ask": a, "samples": 256})
    };
    let read = send(&mut k, ask(serde_json::Value::Null));
    assert_eq!(read["type"], "ring_structure_is", "{read}");
    // A wrong host given by a screen does not move it: the world's row wins.
    let wrong = send(
        &mut k,
        ask(serde_json::json!({"mass_kg": 1.0, "radius_m": 1.0})),
    );
    assert_eq!(read, wrong);
    // Its moons shape it, read as the bodies whose host it is: Mimas's 2:1
    // resonance marks the B ring's edge.
    let mimas = address_named(&mut k, "Mimas");
    let marks = read["ring"]["marks"].as_array().expect("marks");
    assert!(
        marks.iter().any(|m| m["sculptor"] == mimas.as_str()),
        "{marks:?}"
    );
}
