//! The Longburn fleet (`store-packs/longburn-fleet`) loads over the base packs and the starship parts pack, and the
//! kernel sums every ship whole: every part weighed, a tankful, and a push its crew can live with.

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

/// Least and most push with full tanks, in g, by job.
const PUSH: [(&str, f64, f64); 12] = [
    ("torpedo-frigate", 3.0, 12.0),
    ("ice-hauler", 0.05, 0.6),
    ("battleship", 1.0, 6.0),
    ("generation-ship", 0.01, 0.35),
    ("racing-pinnace", 5.0, 15.0),
    ("rock-hopper", 0.5, 4.0),
    ("heavy-cruiser", 2.0, 8.0),
    ("troop-carrier", 2.0, 8.0),
    ("patrol-destroyer", 3.0, 9.0),
    ("passenger-liner", 0.3, 1.2),
    ("salvage-tug", 0.5, 5.0),
    ("patched-gunship", 1.0, 6.0),
];

#[test]
fn every_ship_is_summed() {
    let mut k = Kernel::new();
    let fleet = read("store-packs/longburn-fleet/pack.json");
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            read("store-packs/starship-parts/pack.json"),
            fleet
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, json!({"op": "check_set", "pack": fleet}));
    assert_eq!(r["check"]["problems"], json!([]), "{r}");
    let designs = fleet["provides"]["other"]["designs"].as_array().unwrap();
    assert_eq!(designs.len(), PUSH.len());
    let mut wrong = vec![];
    for (job, least, most) in PUSH {
        let id = format!("sse.longburn-fleet.{job}");
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        let (t, rec) = (&r["sums"]["totals"], &r["sums"]["record"]);
        println!(
            "{job}: dry {} t, propellant {} t, thrust {} N, {} g",
            t["dry_t"], t["propellant_t"], t["thrust_n"], rec["accel_g"]
        );
        assert_eq!(t["gaps"], json!([]), "{job}: {t}");
        assert!(t["propellant_t"].as_f64().unwrap() > 0.1, "{job}: {t}");
        let g = rec["accel_g"].as_f64().unwrap();
        if !(least..most).contains(&g) {
            wrong.push(format!("{job}: {g} g"));
        }
    }
    assert!(wrong.is_empty(), "{wrong:?}");
    // Coasting on its tow line, the hauler's crew stand on something like Mars's pull.
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "sse.longburn-fleet.ice-hauler"}),
    );
    let states = r["sums"]["states"].as_array().unwrap();
    let turning = states.iter().find(|s| s["id"] == "turning").unwrap();
    let deck = turning["spin"]["decks"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["part"] == "decks")
        .unwrap();
    let felt = deck["felt_g"].as_f64().unwrap();
    assert!((0.3..0.45).contains(&felt), "{felt} g");
}
