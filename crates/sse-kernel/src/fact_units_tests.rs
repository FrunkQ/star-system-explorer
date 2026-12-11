//! The fact table's units hold across the chronicle (launch review 3.5).
//!
//! Found by the fact-name inventory (7 Dec 2026): a committed look-ahead
//! wrote its evolve events with the snapshot's solar units under names that
//! adoption holds in SI, so `star.luminosity` read 1.09 (L_sun) where it reads
//! 3.8e26 (W) before, and every reader of the star's light (ship power,
//! dust, hazards, the edit screen) saw a star almost dark. The events also
//! wrote `star.mass`, `star.radius` and `orbit.a/e/i` beside the facts the
//! readers use, which stayed stale.

use crate::sol_tests::{open_sol_with, root, send, SOL};
use sse_chronicle::UniverseTime;
use sse_core::cbor::Value;

fn num(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Float(x)) => Some(*x),
        Some(Value::Int(i)) => Some(*i as f64),
        _ => None,
    }
}

#[test]
fn an_aged_sun_keeps_its_light_in_watts() {
    let time: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-time/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = open_sol_with(&[time], &[]);
    let r = send(
        &mut k,
        serde_json::json!({"op": "resolved_system", "system": SOL}),
    );
    let spec = r["spec"].clone();
    let r = send(
        &mut k,
        serde_json::json!({"op": "look_ahead", "system": spec, "target_myr": 6000.0}),
    );
    let branch = r["branch"]
        .as_str()
        .expect("a look-ahead branch")
        .to_string();
    let r = send(
        &mut k,
        serde_json::json!({"op": "commit_look_ahead", "branch": branch}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let u = k.universe.as_ref().unwrap();
    let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
    let mut stars = 0;
    for (a, f) in &st.facts {
        for old in ["star.mass", "star.radius", "orbit.a", "orbit.e", "orbit.i"] {
            assert!(
                !f.contains_key(old),
                "{a} carries {old}, a name the table does not hold"
            );
        }
        if let Some(l) = num(f.get("star.luminosity")) {
            stars += 1;
            // Any star the Sun becomes in 6 Gyr is brighter than 1e24 W; one
            // stored in solar units reads about 1.
            assert!(l > 1.0e24, "{a}: star.luminosity {l} is not in watts");
            let m = num(f.get("body.mass")).expect("the aged star's mass");
            assert!(m > 1.0e29, "{a}: body.mass {m} is not in kg");
        }
        if let Some(x) = num(f.get("orbit.semi_major_axis")) {
            // Phobos's 9.4e6 m is the closest orbit here; any in au reads under 100.
            assert!(x > 1.0e5, "{a}: orbit.semi_major_axis {x} is not in metres");
        }
    }
    assert!(stars > 0, "the Sun is in the chronicle");
}
