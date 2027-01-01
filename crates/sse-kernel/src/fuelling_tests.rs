//! FU1 through the kernel: one launch or landing at a range of fuel loads.

use crate::sol_tests::send;
use serde_json::{json, Value as J};

const G0: f64 = 9.80665;

/// A lander on the airless Moon: every load that gets down burns what the rocket equation says a stop from low orbit
/// takes, about 1.7 km/s and what it loses to gravity; the load named to take leaves its reserve; and the same load
/// flown once, as the Land screen flies it, burns the same.
#[test]
fn a_landing_is_weighed_by_the_flight_it_flies() {
    let mut k = crate::Kernel::new();
    let craft = |kg: f64| {
        json!({"name": "hopper", "mass_kg": 5000.0 + kg, "area_m2": 12.0, "cd": 1.2, "nose_radius_m": 1.5,
            "touchdown_m_s": 3.0, "engine": {"thrust_n": 90000.0, "isp_s": 320.0, "propellant_kg": kg}})
    };
    let ask = |kg: f64| {
        json!({"op": "plan_descent", "fixture": "Moon", "quick": true, "lat_deg": -43.0, "lon_deg": -11.0,
            "lander": craft(kg)})
    };
    let mut q = ask(12_000.0);
    q["loads"] = json!({});
    let r = send(&mut k, q);
    let f = &r["descent"]["fuelling"];
    assert_eq!(f["done"], true, "{r}");
    let n = |v: &J| v.as_f64().unwrap();
    let flown = f["flown"].as_array().unwrap();
    for x in flown
        .iter()
        .filter(|x| x["ok"] == true && x.get("push").is_none())
    {
        let m0 = 5000.0 + n(&x["load_kg"]);
        let dv = 320.0 * G0 * sse_core::math::ln(m0 / (m0 - n(&x["used_kg"])));
        assert!((1650.0..2400.0).contains(&dv), "{dv} {x}");
    }
    let named = |id: &str| &flown[f[id].as_u64().unwrap() as usize];
    let (least, fill) = (named("least"), named("fill"));
    assert!(n(&least["load_kg"]) < n(&fill["load_kg"]), "{f}");
    assert!(n(&fill["left_kg"]) >= 0.1 * n(&fill["load_kg"]), "{fill}");
    let kg = n(&fill["load_kg"]);
    let push = fill.get("push").map_or(1.0, n);
    let mut once = ask(kg);
    once["lander"]["engine"]["thrust_n"] = json!(90000.0 * push);
    let once = send(&mut k, once);
    let o = &once["descent"]["descent"]["outcome"];
    assert_eq!(o["result"], "landed", "{o}");
    let apart = n(&o["propellant_used_kg"]) - n(&fill["used_kg"]);
    assert!(apart.abs() < 1e-6, "{apart}");
}

/// A climb weighed a few flights at a time goes on from what it was given, and each load is the climb `plan_ascent`
/// plans for it.
#[test]
fn a_climb_is_weighed_a_few_loads_at_a_time() {
    let mut k = crate::Kernel::new();
    let ask = |kg: f64| {
        json!({"op": "plan_ascent", "fixture": "Moon", "quick": true, "lat_deg": 0.7, "lon_deg": 23.5,
            "rocket": {"name": "hopper", "length_m": 9, "width_m": 4, "stages": [{"name": "hopper", "dry_kg": 5000,
                "propellant_kg": kg, "length_m": 9, "width_m": 4,
                "engines": [{"count": 1, "thrust_n": 90000, "isp_s": 320, "exit_width_m": 1}]}]}})
    };
    let known = json!([{"load_kg": 2000.0, "ok": false, "ends": "short-of-orbit", "used_kg": 2000.0, "left_kg": 0.0}]);
    let mut q = ask(10_000.0);
    q["loads"] = json!({"flown": known, "flights": 2});
    let r = send(&mut k, q);
    let f = &r["ascent"]["fuelling"];
    assert_eq!(f["done"], false, "{r}");
    assert_eq!(f["flown"].as_array().unwrap().len(), 3, "{f}");
    let mut q = ask(10_000.0);
    let shares = sse_nav::settings().fuelling.shares.clone();
    let all: Vec<J> = (shares.iter().filter(|s| **s < 1.0))
        .map(|s| json!({"load_kg": s * 10_000.0, "ok": false, "ends": "short-of-orbit", "used_kg": 0.0, "left_kg": 0.0}))
        .collect();
    q["loads"] = json!({"flown": all, "flights": 1});
    let r = send(&mut k, q);
    let f = &r["ascent"]["fuelling"];
    let x = f["flown"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(
        (&x["load_kg"], &x["ok"]),
        (&json!(10_000.0), &json!(true)),
        "{x}"
    );
    let once = send(&mut k, ask(10_000.0));
    let o = &once["ascent"]["ascent"]["outcome"];
    assert_eq!(o["propellant_used_kg"], x["used_kg"], "{o}");
}

/// Asks from a file, answers to a file, so a new trial needs no rebuild: `FUEL_ASKS=asks.json cargo test … fuel_trials
/// -- --ignored`. Each `{name, world?, ask}`, answered with what it took.
#[test]
#[ignore = "a tool for trying loads by hand"]
fn fuel_trials() {
    use crate::sol_tests::{open_sol_with, root, world, SOL};
    let pack = |p: &str| -> J {
        let d = root().join("store-packs").join(p);
        let rd = |f: &str| -> J {
            serde_json::from_str(&std::fs::read_to_string(d.join(f)).unwrap()).unwrap()
        };
        let mut v = rd("pack.json");
        let o = v["provides"]["other"].as_object_mut().unwrap();
        let files: Vec<String> = (o["builds"].as_object().unwrap().values())
            .flat_map(|l| l.as_array().unwrap().iter())
            .map(|f| f.as_str().unwrap().to_string())
            .collect();
        let held: serde_json::Map<String, J> = files.iter().map(|f| (f.clone(), rd(f))).collect();
        o.insert("contents".into(), held.into());
        v
    };
    let asks = std::env::var("FUEL_ASKS").expect("FUEL_ASKS names a file");
    let asks: J = serde_json::from_str(&std::fs::read_to_string(&asks).unwrap()).unwrap();
    let packs = [pack("spaceflight-parts"), pack("starship-to-mars-craft")];
    let mut k = open_sol_with(&packs, &[]);
    for q in asks.as_array().unwrap() {
        let mut ask = q["ask"].clone();
        ask["system"] = json!(SOL);
        ask["body"] = world(&mut k, q["world"].as_str().unwrap())["address"].clone();
        #[allow(clippy::disallowed_methods)]
        let t = std::time::Instant::now();
        let r = send(&mut k, ask);
        println!(
            "TRIAL {}",
            json!({"name": q["name"], "s": t.elapsed().as_secs_f64(), "answer": r})
        );
    }
}
