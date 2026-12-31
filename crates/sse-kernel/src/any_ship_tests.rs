//! LA1 through the kernel: any craft may be asked to land anywhere, judged from its own parts.

use crate::sol_tests::{root, send};
use serde_json::{json, Value as J};

fn pack(rel: &str) -> J {
    serde_json::from_str(&std::fs::read_to_string(root().join(rel)).unwrap()).unwrap()
}

fn down(k: &mut crate::Kernel, on: &str, lander: J, deck: Option<J>) -> J {
    let mut q = json!({"op":"plan_descent","fixture":on,"quick":true,"lander":lander,"lat_deg":-43.0,"lon_deg":-11.0});
    if let Some(d) = deck {
        q["deck"] = d;
    }
    send(k, q)
}

#[test]
fn a_rover_has_wheels_but_nothing_to_bring_it_down() {
    let mut k = crate::Kernel::new();
    let r = down(&mut k, "Moon", json!({"design":"badger"}), None);
    let d = &r["descent"];
    assert_eq!(d["can_land"]["can"], "no", "{r}");
    assert_eq!(d["figures"]["stands"], "wheels", "{r}");
    // The flight is still given: suggest, never refuse.
    assert!(d["descent"]["telemetry"].as_array().unwrap().len() > 1);
    let none = down(&mut k, "Moon", json!({"design":"no-such-craft"}), None);
    assert_eq!(none["code"], "unknown_design", "{none}");
}

#[test]
fn a_design_that_states_its_landing_figures_flies_on_them() {
    let mut k = crate::Kernel::new();
    let r = down(&mut k, "Moon", json!({"design":"turnstone"}), None);
    assert_eq!(r["descent"]["lander"]["mass_kg"], 16000.0, "{r}");
    assert!(r["descent"]["can_land"].is_null());
}

#[test]
fn a_ship_with_no_legs_lands_only_in_arms() {
    let mut k = crate::Kernel::new();
    let mut p = pack("store-packs/spaceflight-parts/pack.json");
    let o = p["provides"]["other"].as_object_mut().unwrap();
    let held: serde_json::Map<String, J> = o["builds"]["parts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f.as_str().unwrap().to_string())
        .map(|f| {
            let v = pack(&format!("store-packs/spaceflight-parts/{f}"));
            (f, v)
        })
        .collect();
    o.insert("contents".into(), held.into());
    let r = send(&mut k, json!({"op":"load_stack","packs":[p]}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let ship = json!({"design":"starship-v3"});
    let mut build = p["provides"]["other"]["designs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == "starship-v3")
        .unwrap()["made"]["build"]
        .clone();
    build["name"] = json!("no legs");
    // Its pack states its landing figures, so it flies on those; its parts say it needs something to catch it.
    let own = down(&mut k, "Mars", ship, None);
    assert_eq!(own["descent"]["lander"]["mass_kg"], 180000.0);
    assert_eq!(own["descent"]["can_land"]["can"], "no", "{own}");
    let ground = down(&mut k, "Mars", json!({"build":build}), None);
    assert_eq!(ground["descent"]["can_land"]["can"], "no", "{ground}");
    let craft = |r: &J| {
        r["descent"]["hazards"]
            .as_array()
            .unwrap()
            .iter()
            .any(|h| h["kind"] == "craft")
    };
    assert!(craft(&ground));
    let arms =
        json!({"name":"arms","rated_kg":3.0e6,"radius_m":6.0,"height_m":80.0,"catches":true});
    let held = down(&mut k, "Mars", json!({"build":build}), Some(arms));
    assert_eq!(
        held["descent"]["can_land"]["can"], "yes",
        "{}",
        held["descent"]["can_land"]
    );
    assert!(!craft(&held));
}
