//! The Hail Mary fan pack (`store-packs/hail-mary`, built by `scripts/build-hail-mary-pack.py`) loads over the base
//! packs, its two ships are summed by the kernel's blocks, and its fuel is worth its whole mass.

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

fn stacked() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            read("store-packs/hail-mary/pack.json")
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

/// Nose to tail, m: every part sits end to end, each at its own length or its palette part's.
fn length_m(id: &str) -> f64 {
    let hm = read("store-packs/hail-mary/pack.json");
    let base = read("packs/base-parts/pack.json");
    let all = |p: &J| {
        p["provides"]["other"]["palette"]["parts"]
            .as_array()
            .unwrap()
            .clone()
    };
    let palette = [all(&hm), all(&base)].concat();
    let designs = hm["provides"]["other"]["designs"].as_array().unwrap();
    let d = designs.iter().find(|d| d["id"] == id).unwrap();
    d["made"]["build"]["parts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            p["length_m"].as_f64().unwrap_or_else(|| {
                let of = palette.iter().find(|x| x["id"] == p["part"]).unwrap();
                of["shape"]["length_m"].as_f64().unwrap()
            })
        })
        .sum()
}

#[test]
fn the_set_reads_and_both_ships_are_summed() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "check_set", "pack": read("store-packs/hail-mary/pack.json")}),
    );
    assert_eq!(r["type"], "set_checked", "{r}");
    assert_eq!(r["check"]["problems"], json!([]));
    for (id, metres, dry, crew) in [
        ("fan.hail-mary.hail-mary", 47.0, 90.0..110.0, 3),
        ("fan.hail-mary.blip-a", 139.0, 2300.0..2900.0, 23),
    ] {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{id}: {r}");
        let s = &r["sums"];
        assert_eq!(s["totals"]["gaps"], json!([]), "{id}");
        let rec = &s["record"];
        assert!(dry.contains(&rec["dry_t"].as_f64().unwrap()), "{id}: {rec}");
        // The book's push, held with every tank full.
        assert!(
            (rec["accel_g"].as_f64().unwrap() / 1.5 - 1.0).abs() < 0.03,
            "{id}: {rec}"
        );
        assert_eq!(rec["crew"], crew);
        let long = length_m(id);
        assert!((long - metres).abs() < 0.6, "{id}: {long} m");
    }
}

/// The book's readout: 104 m from end to end of the turn, one g at the crew.
#[test]
fn the_hail_mary_turns_for_one_g() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.hail-mary.hail-mary"}),
    );
    let states = r["sums"]["states"].as_array().expect("states").clone();
    assert_eq!(states.len(), 3);
    let g = states[2]["spin"]["decks"][0]["felt_g"].as_f64().unwrap();
    assert!((g - 1.0).abs() < 0.03, "{g}");
}
