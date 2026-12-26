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

/// Nose to tail, m: each part at its own length or its palette part's, in front of, behind or beside the one it is on.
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
    // Each part's stern and nose, by its key.
    let mut at: std::collections::BTreeMap<String, (f64, f64)> = Default::default();
    for p in d["made"]["build"]["parts"].as_array().unwrap() {
        let long = p["length_m"].as_f64().unwrap_or_else(|| {
            let of = palette.iter().find(|x| x["id"] == p["part"]).unwrap();
            of["shape"]["length_m"].as_f64().unwrap()
        });
        let stern = match (p["on"].as_str().map(|k| at[k]), p["place"].as_str()) {
            (None, _) => 0.0,
            (Some((_, nose)), Some("front")) => nose,
            (Some((stern, _)), Some("behind")) => stern - long,
            (Some((a, b)), _) => a + p["along"].as_f64().unwrap_or(0.5) * (b - a) - long / 2.0,
        };
        at.insert(p["key"].as_str().unwrap().into(), (stern, stern + long));
    }
    at.values().map(|x| x.1).fold(f64::MIN, f64::max)
        - at.values().map(|x| x.0).fold(f64::MAX, f64::min)
}

#[test]
fn the_set_reads_and_its_ships_are_summed() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "check_set", "pack": read("store-packs/hail-mary/pack.json")}),
    );
    assert_eq!(r["type"], "set_checked", "{r}");
    assert_eq!(r["check"]["problems"], json!([]));
    for (id, metres, dry, crew) in [
        ("fan.hail-mary.hail-mary", 47.0, 90.0..110.0, 3),
        // The film's rods, not the book's 139 m.
        ("fan.hail-mary.blip-a", 303.3, 3100.0..3400.0, 23),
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

/// A hull section narrowed at one end weighs by its own smaller skin, and leaning it over changes nothing.
#[test]
fn a_tapered_section_weighs_by_its_skin() {
    let mut k = stacked();
    let mut dry = |more: J| {
        let mut p = json!({"key": "a", "part": "hull-section", "length_m": 10.0, "radius_m": 2.0});
        p.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        let build = json!({"format": "sse.build/1", "name": "one", "parts": [p]});
        let r = ask(&mut k, json!({"op": "ship_sums", "build": build}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        r["sums"]["totals"]["dry_t"].as_f64().unwrap()
    };
    let (full, cone) = (dry(json!({})), dry(json!({"ends": [0.0, 1.0]})));
    // A closed cylinder's skin against a closed cone's.
    let pi = core::f64::consts::PI;
    let want = (pi * 2.0 * 104f64.sqrt() + pi * 4.0) / (2.0 * pi * 2.0 * 10.0 + 2.0 * pi * 4.0);
    assert!((cone / full - want).abs() < 1e-6, "{cone} of {full}");
    assert_eq!(dry(json!({"ends": [0.0, 1.0], "lean_m": 1.5})), cone);
    // A tank does not taper, so asking it to changes nothing.
    assert_eq!(
        dry(json!({"part": "tank-4m", "ends": [0.0, 1.0]})),
        dry(json!({"part": "tank-4m"}))
    );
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
    assert_eq!(states.len(), 4);
    assert_eq!(states[3]["poses"]["joint"], "across");
    let g = states[3]["spin"]["decks"][0]["felt_g"].as_f64().unwrap();
    assert!((g - 1.0).abs() < 0.03, "{g}");
}

/// Docked, the Blip-A outweighs the Hail Mary so much that the pair turns about a point inside its hub: the crew's
/// stack still feels one g, at a slower turn than the Hail Mary needs alone.
#[test]
fn the_docked_pair_turns_for_one_g() {
    let mut k = stacked();
    let mut states = |id: &str| {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        r["sums"]["states"].clone()
    };
    let (alone, pair) = (
        states("fan.hail-mary.hail-mary"),
        states("fan.hail-mary.docked-pair"),
    );
    assert_eq!(pair[3]["mounts"]["joint"], alone[3]["mounts"]["joint"]);
    let g = pair[3]["spin"]["decks"][0]["felt_g"].as_f64().unwrap();
    assert!((g - 1.0).abs() < 0.03, "{g}: {}", pair[3]);
}
