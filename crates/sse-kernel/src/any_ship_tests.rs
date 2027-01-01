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

/// Put the files a pack names inside it, as its download does.
fn hold(p: &mut J, id: &str) {
    let o = p["provides"]["other"].as_object_mut().unwrap();
    let held: serde_json::Map<String, J> = o
        .get("builds")
        .and_then(|b| b["parts"].as_array())
        .into_iter()
        .flatten()
        .map(|f| f.as_str().unwrap().to_string())
        .map(|f| {
            let v = pack(&format!("store-packs/{id}/{f}"));
            (f, v)
        })
        .collect();
    o.insert("contents".into(), held.into());
}

/// The spaceflight pack in force, and the pack itself.
fn with_spaceflight(k: &mut crate::Kernel) -> J {
    let mut p = pack("store-packs/spaceflight-parts/pack.json");
    hold(&mut p, "spaceflight-parts");
    let r = send(k, json!({"op":"load_stack","packs":[p]}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    p
}

#[test]
fn a_ship_with_no_legs_lands_only_in_arms() {
    let mut k = crate::Kernel::new();
    let p = with_spaceflight(&mut k);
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

/// Over open sea a craft comes down on its own hull, worked out from its parts: nobody has to say what it is.
#[test]
fn craft_come_down_on_the_sea_on_their_own_hulls() {
    let mut k = crate::Kernel::new();
    with_spaceflight(&mut k);
    let mut on = |lander: J, deck: Option<J>| {
        let mut q = json!({"op":"plan_descent","fixture":"Earth","quick":true,"lander":lander,"lat_deg":10.0,"lon_deg":-150.0});
        if let Some(d) = deck {
            q["deck"] = d;
        }
        let r = send(&mut k, q);
        assert_eq!(r["type"], "descent_planned", "{r}");
        r["descent"].clone()
    };
    // Apollo's own cone, on its shield, under its three parachutes.
    let cm = on(json!({"design":"apollo-cm"}), None);
    assert_eq!(
        cm["verdict"], "splashed-down",
        "{} {}",
        cm["hazards"], cm["splash"]
    );
    let v = cm["descent"]["outcome"]["touchdown_m_s"].as_f64().unwrap();
    assert!((9.0..10.0).contains(&v), "{v} m/s");
    let deep = cm["splash"]["rest"]["under_m"].as_f64().unwrap();
    assert!((0.3..1.8).contains(&deep), "{}", cm["splash"]["rest"]);
    // Starship sets down on its engines, then falls over and lies on the water, as the first ones did.
    let ship = on(json!({"design":"starship-v3"}), None);
    assert_eq!(
        ship["verdict"], "splashed-down",
        "{} {}",
        ship["hazards"], ship["splash"]
    );
    let rests = ship["splash"]["afloat"]["rests"].as_array().unwrap();
    assert!(rests.iter().all(|r| r["way"] != "upright"), "{rests:?}");
    // A barge under it is a deck, and it needs legs again.
    let barge = json!({"name":"barge","rated_kg":5.0e5,"radius_m":26.0,"height_m":6.0});
    let aboard = on(json!({"design":"starship-v3"}), Some(barge));
    assert!(aboard["splash"].is_null());
    assert_eq!(aboard["can_land"]["can"], "no");
}

/// A yes beside a crash, or a no beside a soft landing, teaches nothing: what is said is what is flown.
#[test]
fn what_it_says_is_what_it_flies() {
    let mut k = crate::Kernel::new();
    let mut packs = vec![];
    for id in [
        "spaceflight-parts",
        "starship-parts",
        "starship-to-mars-craft",
    ] {
        let mut p = pack(&format!("store-packs/{id}/pack.json"));
        hold(&mut p, id);
        packs.push(p);
    }
    let base = pack("packs/base-parts/pack.json");
    let r = send(&mut k, json!({"op":"load_stack","packs":packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let (mut asked, mut wrong) = (0, vec![]);
    for d in packs
        .iter()
        .chain([&base])
        .flat_map(|p| p["provides"]["other"]["designs"].as_array().unwrap())
        .filter(|d| !d["lander"].is_null())
    {
        for on in ["Moon", "Mars", "Venus"] {
            let r = down(&mut k, on, json!({"design":d["id"]}), None);
            let v = &r["descent"];
            let well = v["descent"]["outcome"]["result"] == "landed";
            let fails_in_air = v["can_land"]["fails"].as_array().is_some_and(|f| {
                f.iter()
                    .any(|x| x["asks"] == "lives_through_the_air" || x["asks"] == "slows_down")
            });
            if v["can_land"]["can"] == "yes" && !well || fails_in_air && v["verdict"] == "landed" {
                wrong.push(format!(
                    "{} on {on}: {} but {} at {} m/s",
                    d["id"],
                    v["can_land"]["words"],
                    v["verdict"],
                    v["descent"]["outcome"]["touchdown_m_s"]
                ));
            }
            asked += 1;
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    assert_eq!(asked, 42);
}
