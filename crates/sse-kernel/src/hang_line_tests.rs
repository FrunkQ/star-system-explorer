//! `hang_line` (HL1): refusals and what the answer holds to.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, more: J) -> J {
    let mut v = json!({"op": "hang_line", "world": "Earth", "end_bar": 0.05, "design": "kittiwake",
        "hull": {"length_m": 20.0, "width_m": 5.0}, "lean_deg": 10.0,
        "line": {"length_m": 2000.0, "radius_m": 0.01, "density_kg_m3": 1500.0,
            "strength_j_kg": 2e6, "end_mass_kg": 50.0}});
    for (key, x) in more.as_object().unwrap() {
        v[key] = x.clone();
    }
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// A longer lean goes with more speed, and the line lies flatter for it.
#[test]
fn her_lean_sets_her_speed() {
    let mut k = Kernel::new();
    let of = |r: &J, a: &str, b: &str| r["hang"][a][b].as_f64().unwrap_or(f64::NAN);
    let (a, b) = (
        ask(&mut k, json!({})),
        ask(&mut k, json!({"lean_deg": 25.0})),
    );
    assert!(
        of(&b, "ship", "speed_m_s") > 1.2 * of(&a, "ship", "speed_m_s"),
        "{a} {b}"
    );
    assert!(of(&b, "ship", "above_end_m") < of(&a, "ship", "above_end_m"));
    assert!(a["hang"]["run"].is_null());
}

/// What she has aboard now is what her engines hold up.
#[test]
fn her_stated_load_is_her_mass() {
    let mut k = Kernel::new();
    let mass = |r: &J| r["hang"]["ship"]["mass_t"].as_f64().unwrap_or(f64::NAN);
    let light = mass(&ask(&mut k, json!({"aboard": {"propellant_t": 1.0}})));
    let lighter = mass(&ask(&mut k, json!({"aboard": {"propellant_t": 0.0}})));
    assert!((light - lighter - 1.0).abs() < 1e-9);
}

#[test]
fn it_refuses_what_it_cannot_answer() {
    let mut k = Kernel::new();
    for (more, code) in [
        // Earth has no living layer to take a depth from.
        (json!({"end_bar": null}), "bad_value"),
        (json!({"lean_deg": 95.0}), "bad_value"),
        (json!({"design": "no-such-ship"}), "unknown_design"),
        (json!({"world": "u:nowhere/sys:1/body:1"}), "no_universe"),
        (json!({"end_bar": 1e-8}), "cannot_hold"),
    ] {
        let r = ask(&mut k, more.clone());
        assert_eq!(r["code"], code, "{more}: {r}");
    }
}

fn tows(k: &mut Kernel, more: J) -> J {
    let mut v = json!({"op": "tow_line", "design": "kittiwake", "load": {"mass_t": 5000.0},
        "line": {"length_m": 1000.0, "radius_m": 0.02, "density_kg_m3": 1500.0,
            "strength_j_kg": 2e6, "end_mass_kg": 0.0},
        "burn_s": 30.0, "run_s": 60.0, "meet_m": 50.0});
    for (key, x) in more.as_object().unwrap() {
        v[key] = x.clone();
    }
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// Any craft tows any other, or a lump, and the steady pull is the load's share of her push.
#[test]
fn one_craft_tows_another() {
    let mut k = Kernel::new();
    let r = tows(&mut k, json!({}));
    let of = |p: &str| r["tow"].pointer(p).and_then(J::as_f64).unwrap_or(f64::NAN);
    let (kg, load) = (of("/ship/mass_t"), of("/load/mass_t"));
    assert_eq!(load, 5000.0, "{r}");
    let share = of("/run/steady_n") / of("/thrust_n");
    assert!((share - load / (load + kg)).abs() < 1e-9, "{share}");
    // The lighter of the two is thrown about the most.
    assert!(of("/ship/felt_most_g") > of("/load/felt_most_g"));
    let twin = tows(&mut k, json!({"load": {"design": "kittiwake"}}));
    assert_eq!(
        twin["tow"]["load"]["mass_t"], twin["tow"]["ship"]["mass_t"],
        "{twin}"
    );
    for (more, code) in [
        (json!({"load": {}}), "bad_value"),
        (
            json!({"load": {"design": "kittiwake", "mass_t": 1.0}}),
            "bad_value",
        ),
        (
            json!({"load": {"design": "no-such-ship"}}),
            "unknown_design",
        ),
        (json!({"burn_s": 90.0}), "bad_value"),
    ] {
        let r = tows(&mut k, more.clone());
        assert_eq!(r["code"], code, "{more}: {r}");
    }
}
