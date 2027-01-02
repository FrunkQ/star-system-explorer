//! LA1 through the kernel: any craft may be asked to land anywhere, judged from its own parts.

use crate::sol_tests::{root, send};
use serde_json::{json, Value as J};

pub(crate) fn pack(rel: &str) -> J {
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
pub(crate) fn hold(p: &mut J, id: &str) {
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
pub(crate) fn with_spaceflight(k: &mut crate::Kernel) -> J {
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
    // Soyuz leaves all but its capsule behind in the air: that alone, of about 3 t, is what floats.
    let soyuz = on(json!({"design":"soyuz-ms"}), None);
    let kg = soyuz["splash"]["hull"]["mass_kg"].as_f64();
    println!("soyuz on the sea: {} {}", soyuz["verdict"], soyuz["splash"]);
    assert_eq!(soyuz["verdict"], "splashed-down", "{}", soyuz["hazards"]);
    assert!(kg.is_none_or(|kg| (2000.0..3500.0).contains(&kg)), "{kg:?}");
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
    assert_eq!(asked, 48);
}

/// Nobody tells the sums how fast these two fell or hit: only what they are made of.
#[test]
fn the_ways_onto_mars_come_down_as_they_really_did() {
    let mut k = crate::Kernel::new();
    with_spaceflight(&mut k);
    let mut ask =
        |id: &str, on: &str| down(&mut k, on, json!({"design":id}), None)["descent"].take();
    let hit = |v: &J| v["descent"]["outcome"]["touchdown_m_s"].as_f64().unwrap();
    let said = |v: &J, kind: &str| -> String {
        let e = v["descent"]["events"].as_array().unwrap();
        let e = e.iter().find(|e| e["kind"] == kind);
        e.unwrap_or_else(|| panic!("no {kind}: {v}"))["text"]
            .as_str()
            .unwrap()
            .to_string()
    };
    // NASA: 61.5 m/s as its rockets lit, 80 to 100 m up, let go at 21.5 m; 14 m/s as it hit.
    let p = ask("mars-pathfinder-entry", "Mars");
    assert_eq!(p["can_land"]["can"], "yes", "{}", p["can_land"]);
    assert!(said(&p, "burn").contains(" 61 m/s"), "{}", said(&p, "burn"));
    assert!((12.0..15.0).contains(&hit(&p)), "{}", hit(&p));
    // Curiosity's engines lit at about 1.8 km, with room to spare, and its crane set it down on its wheels.
    let c = ask("curiosity-entry", "Mars");
    assert_eq!(c["can_land"]["can"], "yes", "{}", c["can_land"]);
    let lit = said(&c, "burn");
    let lit_km: f64 = lit.split(' ').nth(3).unwrap().parse().unwrap();
    assert!((0.5..2.0).contains(&lit_km), "{}", said(&c, "burn"));
    assert!(hit(&c) < 3.0, "{}", hit(&c));
    // With no air there is nothing for a parachute to hold.
    for id in ["mars-pathfinder-entry", "curiosity-entry"] {
        assert_eq!(ask(id, "Moon")["can_land"]["can"], "no");
        println!("{id} Earth: {}", ask(id, "Earth")["can_land"]);
    }
}

/// LA7: blades push on the air and burn nothing, and solid rockets take off the last of a capsule's fall in its last metre.
#[test]
fn blades_and_last_rockets_bring_craft_down() {
    let mut k = crate::Kernel::new();
    with_spaceflight(&mut k);
    let mut ask =
        |id: &str, on: &str| down(&mut k, on, json!({"design":id}), None)["descent"].take();
    let told = |id: &str, on: &str, v: &J| {
        let e: Vec<&str> = v["descent"]["events"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["text"].as_str().unwrap())
            .collect();
        println!("{id} on {on}: {}\n  {}", v["can_land"], e.join("\n  "));
    };
    let can = |v: &J| v["can_land"]["can"].as_str().unwrap().to_string();
    let words = |v: &J| v["can_land"]["words"].as_str().unwrap().to_string();
    let hit = |v: &J| v["descent"]["outcome"]["touchdown_m_s"].as_f64().unwrap();
    let titan = ask("dragonfly-entry", "Titan");
    told("dragonfly-entry", "Titan", &titan);
    let moon = ask("dragonfly-entry", "Moon");
    told("dragonfly-entry", "Moon", &moon);
    let mars = ask("dragonfly-entry", "Mars");
    told("dragonfly-entry", "Mars", &mars);
    let little = ask("ingenuity", "Mars");
    told("ingenuity", "Mars", &little);
    for id in ["soyuz-ms", "shenzhou"] {
        let v = ask(id, "Earth");
        told(id, "Earth", &v);
        // Really about 7 m/s under the parachute, and 1.5 to 2 as it touches.
        assert!((0.5..3.0).contains(&hit(&v)), "{id} {}", hit(&v));
    }
    assert_eq!(can(&titan), "yes", "{}", words(&titan));
    assert!(hit(&titan) < 3.0);
    assert_eq!(titan["descent"]["outcome"]["propellant_used_kg"], 0.0);
    assert_eq!(can(&moon), "no");
    assert!(
        words(&moon).contains("no air here for its blades"),
        "{}",
        words(&moon)
    );
    assert_eq!(can(&mars), "no");
    assert_eq!(can(&little), "no", "it needs something to carry it in");
}
