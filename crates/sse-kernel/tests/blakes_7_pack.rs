//! The Blake's 7 fan pack (`store-packs/blakes-7`, built by `scripts/build-blakes-7-pack.py`) loads over the base packs
//! and its ships are summed whole by the kernel's blocks: every part weighed, a push, and a tankful that goes somewhere.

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

#[test]
fn the_ships_are_summed() {
    let mut k = Kernel::new();
    let pack = read("store-packs/blakes-7/pack.json");
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            pack
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, json!({"op": "check_set", "pack": pack}));
    assert_eq!(r["check"]["problems"], json!([]), "{r}");
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.blakes-7.liberator"}),
    );
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    let s = &r["sums"];
    assert_eq!(s["totals"]["gaps"], json!([]), "{}", s["totals"]);
    let rec = &s["record"];
    assert_eq!(rec["crew"], 6, "{rec}");
    let g = rec["accel_g"].as_f64().unwrap();
    // Three g with full tanks is the drive's stated push: the build script's THRUST_N is set for her length.
    assert!((2.9..3.1).contains(&g), "{rec}");
    // Days of fuel and no radiator: by her parts she cannot shed her drive's heat for long (VS4).
    assert_eq!(rec["sustained"], false, "{rec}");
    let why = s["short_burns"].as_str().unwrap();
    assert!(why.contains("radiator and it has 0"), "{why}");
    // The voyage planner's Liberator is this same ship.
    let other = &pack["provides"]["other"];
    let nav = &other["nav_ships"]["ships"]["fan.blakes-7.liberator"];
    let dry = s["totals"]["dry_t"].as_f64().unwrap();
    let wet = dry + s["totals"]["propellant_t"].as_f64().unwrap();
    for (what, sum) in [("dry_t", dry), ("wet_t", wet), ("accel_g", g)] {
        let said = nav[what].as_f64().unwrap();
        assert!(
            (said / sum - 1.0).abs() < 0.01,
            "{what} {said}, her parts say {sum}"
        );
    }
    // Every other ship and the station adds up too, and each ship is the voyage planner's own.
    let mut off = vec![];
    for ship in ["london", "pursuit-ship", "scorpio", "space-command"] {
        let id = format!("fan.blakes-7.{ship}");
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        let s = &r["sums"];
        assert_eq!(s["totals"]["gaps"], json!([]), "{ship}: {}", s["totals"]);
        let Some(nav) = other["nav_ships"]["ships"].get(&id) else {
            assert_eq!(ship, "space-command", "{ship} is not in nav_ships");
            continue;
        };
        let dry = s["totals"]["dry_t"].as_f64().unwrap();
        let wet = dry + s["totals"]["propellant_t"].as_f64().unwrap();
        let g = s["record"]["accel_g"].as_f64().unwrap();
        for (what, sum) in [("dry_t", dry), ("wet_t", wet), ("accel_g", g)] {
            let said = nav[what].as_f64().unwrap();
            if (said / sum - 1.0).abs() >= 0.01 {
                off.push(format!("{ship}: {what} {said}, its parts say {sum}"));
            }
        }
        assert_eq!(nav["crew"], s["record"]["crew"], "{ship}");
    }
    assert!(off.is_empty(), "{off:#?}");
    // Standard by Twelve, her safe top, is 30,000 times light; a Federation ship at Time Distort 10 has under half of it.
    let rule = |i: usize| -> sse_nav::ftl::FtlRule {
        serde_json::from_value(other["ftl_rules"][i].clone()).unwrap()
    };
    let rating = nav["ftl"]["rating"].as_f64().unwrap();
    assert_eq!(nav["ftl"]["rule"], "fan.blakes-7.standard-by");
    let c = |i: usize, r: f64| rule(i).times_light(r).unwrap();
    assert!((c(0, rating) - 30000.0).abs() < 1e-6, "{}", c(0, rating));
    assert!((c(1, 10.0) - 12500.0).abs() < 1e-6, "{}", c(1, 10.0));
}
