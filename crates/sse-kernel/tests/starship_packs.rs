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
    for d in designs {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": d["id"]}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        let (t, rec) = (&r["sums"]["totals"], &r["sums"]["record"]);
        let id = d["id"].as_str().unwrap();
        println!(
            "{id} dry {} propellant {} radiators {} thrust {} g {}",
            t["dry_t"], t["propellant_t"], t["radiator_m2"], t["thrust_n"], rec["accel_g"]
        );
        assert_eq!(t["gaps"], json!([]), "{id}: {t}");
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
