//! The starship parts pack (`store-packs/starship-parts`) and the Mothership ships fan pack that builds from it
//! (`store-packs/mothership-ships`) load over the base packs, and every ship is summed whole by the kernel's blocks:
//! every part weighed, a push, and a tankful.

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::path::PathBuf;

fn read(rel: &str) -> J {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// The push of each ship with full tanks, least and most, in g: the long ships' milligees and the small craft's burns.
const LONG: (f64, f64) = (2e-4, 1.5e-3);
const SMALL: (f64, f64) = (0.3, 5.0);

#[test]
fn every_ship_is_summed() {
    let mut k = Kernel::new();
    let parts = read("store-packs/starship-parts/pack.json");
    let ships = read("store-packs/mothership-ships/pack.json");
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            parts, ships
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    for p in [&parts, &ships] {
        let r = ask(&mut k, json!({"op": "check_set", "pack": p}));
        assert_eq!(r["check"]["problems"], json!([]), "{r}");
    }
    // What a tonne of fusion drive must shed, from the part itself (its rule is for its own size).
    let drive = parts["provides"]["other"]["palette"]["parts"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "fusion-drive")
        .unwrap();
    let rule = drive["rules"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["kind"] == "radiator_area")
        .unwrap();
    let m2_per_n =
        rule["v"].as_f64().unwrap() / drive["figures"]["thrust_n"]["v"].as_f64().unwrap();
    let designs = ships["provides"]["other"]["designs"].as_array().unwrap();
    assert_eq!(designs.len(), 17);
    let ours = parts["provides"]["other"]["designs"].as_array().unwrap();
    for d in designs.iter().chain(ours) {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": d["id"]}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        let (t, rec) = (&r["sums"]["totals"], &r["sums"]["record"]);
        let id = d["id"].as_str().unwrap();
        println!(
            "{id} dry {} propellant {} radiators {} thrust {} g {}",
            t["dry_t"], t["propellant_t"], t["radiator_m2"], t["thrust_n"], rec["accel_g"]
        );
        assert_eq!(t["gaps"], json!([]), "{id}: {t}");
        // The ground vehicle has weight and wheels, and no push or tankful to ask about.
        if d["class"] == "vehicle" {
            assert_eq!(d["vehicle"]["moves"], "rolls", "{id}");
            let dry = t["dry_t"].as_f64().unwrap();
            assert!((20.0..27.0).contains(&dry), "{id}: {dry} t");
            assert_eq!(t["thrust_n"].as_f64().unwrap_or(0.0), 0.0, "{id}");
            continue;
        }
        assert!(t["propellant_t"].as_f64().unwrap() > 0.1, "{id}: {t}");
        let long = t["exhaust_km_s"].as_f64().unwrap() > 100.0;
        let (least, most) = if long { LONG } else { SMALL };
        let g = rec["accel_g"].as_f64().unwrap();
        assert!((least..most).contains(&g), "{id}: {g} g");
        if long {
            let needs = m2_per_n * t["thrust_n"].as_f64().unwrap();
            let has = t["radiator_m2"].as_f64().unwrap();
            assert!(
                has >= needs,
                "{id}: {has} m2 of radiator for a drive that needs {needs}"
            );
        }
        // Every part finds the one it is clipped to, before it.
        let mut seen = vec![];
        for p in d["made"]["build"]["parts"].as_array().unwrap() {
            assert!(!seen.contains(&&p["key"]), "{id}: {} twice", p["key"]);
            assert!(p.get("on").is_none_or(|on| seen.contains(&on)), "{id}: {p}");
            seen.push(&p["key"]);
        }
    }
}

/// Each light drop ship (the Dunlin and the Avocet) lands from orbit on a world like Earth and, with its kit left on the ground, has the hydrogen
/// to take its people (a tonne of them) back to orbit; the figures its landing reads are the ones its own parts add up to.
#[test]
fn the_dunlin_lands_and_leaves_again() {
    lands_and_leaves_again("sse.starship-parts.dunlin");
}

#[test]
fn the_avocet_lands_and_leaves_again() {
    lands_and_leaves_again("sse.starship-parts.avocet");
}

fn lands_and_leaves_again(id: &str) {
    let parts = read("store-packs/starship-parts/pack.json");
    let design = parts["provides"]["other"]["designs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == id)
        .unwrap();
    let ship: sse_nav::descent::Lander = serde_json::from_value(design["lander"].clone()).unwrap();
    let engine = ship.engine.as_ref().unwrap();
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            parts
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, json!({"op": "ship_sums", "design": design["id"]}));
    let t = &r["sums"]["totals"];
    println!("{t}");
    let (dry, fuel, thrust, exhaust) = (
        t["dry_t"].as_f64().unwrap() * 1000.0,
        t["propellant_t"].as_f64().unwrap() * 1000.0,
        t["thrust_n"].as_f64().unwrap(),
        t["exhaust_km_s"].as_f64().unwrap(),
    );
    let cargo = design["made"]["build"]["cargo_t"].as_f64().unwrap() * 1000.0;
    for (stated, sum) in [
        (ship.mass_kg, dry + fuel + cargo),
        (engine.propellant_kg, fuel),
        (engine.vacuum_thrust_n.unwrap(), thrust),
        (engine.vacuum_isp_s.unwrap() * 9.80665 / 1000.0, exhaust),
    ] {
        assert!((stated / sum - 1.0).abs() < 0.02, "{stated} against {sum}");
    }

    let s = sse_nav::settings();
    let air = sse_nav::scenario::iso_air(1.225, 250.0, 0.029, 1.4, 9.81);
    let earth = sse_nav::descent::World {
        name: "Earth".into(),
        radius_m: 6.371e6,
        gravity_m_s2: 9.81,
        ground_m: 0.0,
        air: &air,
        sutton_graves_k: s.descent.sutton_graves["N2-O2"],
        surface_wind_m_s: 0.0,
        spin_m_s: 0.0,
    };
    let entry = sse_nav::descent::EntryState {
        altitude_m: 122_000.0,
        speed_m_s: 7820.0,
        flight_path_deg: -2.0,
    };
    let d = sse_nav::descent::descend(&s.descent.run, &earth, &ship, &entry);
    println!("{:?}", d.outcome);
    assert_eq!(d.outcome.result, "landed", "{:?}", d.outcome);
    assert!(d.outcome.peak_heat_w_cm2 < ship.heat_limit_w_cm2);
    let kit = 1000.0;
    let wet_t = (ship.mass_kg - kit - d.outcome.propellant_used_kg) / 1000.0;
    let climber: sse_nav::Ship = serde_json::from_value(json!({
        "name": id, "wet_t": wet_t, "dry_t": (ship.mass_kg - kit - engine.propellant_kg) / 1000.0, "crew": 2, "reserve": 0.0,
        "accel_g": engine.vacuum_thrust_n.unwrap() / (wet_t * 1000.0) / 9.80665,
        "exhaust_km_s": exhaust,
    }))
    .unwrap();
    let sys = sse_nav::scenario::sol();
    let body = sys.body("Earth").unwrap();
    let at = sse_nav::entry::at_world(
        &s.entry,
        &s.descent,
        &climber,
        body,
        body.air.as_ref(),
        0.0,
        String::new(),
    );
    let up = at.checks.iter().find(|c| c.id == "take-off").unwrap();
    println!("{:?}", up.figures);
    assert!(
        up.figures["delta_v_m_s"] < up.figures["usable_delta_v_m_s"],
        "{:?}",
        up.figures
    );
}
