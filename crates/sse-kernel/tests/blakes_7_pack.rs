//! The Blake's 7 fan pack (`store-packs/blakes-7`, built by `scripts/build-blakes-7-pack.py`) loads over the base packs
//! and its Liberator is summed whole by the kernel's blocks: every part weighed, a push, and a tankful that goes somewhere.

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
fn the_liberator_is_summed() {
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
}
