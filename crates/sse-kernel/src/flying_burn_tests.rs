//! TV12: `ships_at` says when a craft's engines burn, how hard and which way,
//! and what a craft under way is drawn beside, so a picture lights its
//! engines for the burn and no longer.

use crate::Kernel;
use serde_json::{json, Value as J};

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const D: i64 = 86_400;
const SHIP: &str = "u:sol/construct:beowulf";

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn done(k: &mut Kernel, v: J, kind: &str) -> J {
    let r = ask(k, v);
    assert_eq!(r["type"], kind, "{r}");
    r
}

/// A ship of this kind sent from Earth to Mars, leaving after a wait of twenty days.
fn flown(ship: Option<&str>, course: &str, a: i64, b: i64, accel_g: f64) -> Kernel {
    let mut k = Kernel::new();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let nav: J = serde_json::from_str(
        &std::fs::read_to_string(root.join("packs/base-nav/pack.json")).unwrap(),
    )
    .unwrap();
    done(
        &mut k,
        json!({"op": "load_stack", "packs": [nav]}),
        "stack_loaded",
    );
    done(
        &mut k,
        json!({"op": "open_universe", "id": "sol", "seed": "burning"}),
        "universe_opened",
    );
    if let Some(s) = ship {
        done(
            &mut k,
            json!({"op": "set_authored_batch", "occurred_at_s": 0,
                "edits": [{"address": SHIP, "field": "construct.nav_ship", "value": s}]}),
            "authored",
        );
    }
    let leg = json!({"from_s": a, "to_s": b, "mark": "planned", "state": {"kind": "course", "course": {"kind": "planned",
        "course": {"from": "Earth", "to": "Mars", "course": course, "wait_days": 20.0, "home_days": (b - a) as f64 / 86400.0, "means": "course"}}}});
    done(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg], "accel_g": accel_g, "at_s": 0, "fixture": "sol"}),
        "flight_committed",
    );
    k
}
fn at(k: &mut Kernel, t: i64) -> J {
    done(
        k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol"}),
        "ships_are",
    )["ships"][0]
        .clone()
}
fn v3(v: &J) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap())
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[test]
fn a_torch_burns_out_and_brakes_and_coasts_between() {
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    let go = a + 20 * D;
    let mut k = flown(None, "torch", a, b, 1.0);
    assert!(at(&mut k, go - D)["burn"].is_null(), "parked");
    let s = at(&mut k, go + 600);
    let (r, v, along) = (
        v3(&s["near"]["r_m"]),
        v3(&s["v_m_s"]),
        v3(&s["burn"]["along"]),
    );
    assert_eq!(s["near"]["with"], "Earth", "just gone: {s}");
    assert!(dot(r, r).sqrt() < 1e8, "{s}");
    assert!((dot(along, along) - 1.0).abs() < 1e-9, "{s}");
    assert!(dot(v, along) > 0.0, "speeding up: {s}");
    let s = at(&mut k, b - 600);
    assert_eq!(s["near"]["with"], "Mars", "{s}");
    assert!(
        dot(v3(&s["v_m_s"]), v3(&s["burn"]["along"])) < 0.0,
        "its engines ahead of it: {s}"
    );
    let s = at(&mut k, go + (b - go) / 2);
    assert_eq!(s["near"]["with"], "star", "{s}");
    assert!(s["burn"].is_null(), "it coasts at 1 g to spare: {s}");
    assert!(at(&mut k, b + D)["burn"].is_null(), "parked at Mars");
}

#[test]
fn a_chemical_ship_burns_for_as_long_as_its_thrust_takes_and_no_longer() {
    use sse_nav::flightlog::Ephemeris;
    let (sys, _) = crate::nav::nav_system(crate::nav::Source::Fixture("sol")).unwrap();
    let ang = |n: &str, t: i64| {
        let (r, _, _) = Ephemeris::body(&sys, n, sse_core::time::Instant::seconds(t)).unwrap();
        sse_core::math::atan2(r[1], r[0]).to_degrees()
    };
    let go = (22..900)
        .map(|d| T0 + d * D)
        .find(|&t| ((ang("Mars", t) - ang("Earth", t)).rem_euclid(360.0) - 44.0).abs() < 1.0)
        .unwrap();
    let mut k = flown(
        Some("chemical-transfer"),
        "hohmann",
        go - 20 * D,
        go + 259 * D,
        0.3,
    );
    let lit = |k: &mut Kernel, t: i64| !at(k, t)["burn"].is_null();
    assert!(lit(&mut k, go) && lit(&mut k, go + 60) && lit(&mut k, go - 60));
    // About 3.6 km/s at 0.3 g, lightening as it goes: some fifteen minutes in all, by the burn-time block.
    let long = (0..240)
        .filter(|i| lit(&mut k, go - 3600 + i * 30))
        .count() as i64
        * 30;
    assert!((600..1500).contains(&long), "{long} s");
    assert!(!lit(&mut k, go + 3600) && !lit(&mut k, go + 100 * D));
    let s = at(&mut k, go + 60);
    assert_eq!(s["near"]["with"], "Earth", "{s}");
    assert!(
        dot(v3(&s["near"]["v_m_s"]), v3(&s["burn"]["along"])) > 0.0,
        "{s}"
    );
    assert!(s["kick"].is_null(), "the instant is the kernel's own: {s}");
    // With no ship to its name there is nothing to time it by.
    let mut bare = flown(None, "hohmann", go - 20 * D, go + 259 * D, 0.3);
    assert!(at(&mut bare, go)["burn"].is_null());
}
