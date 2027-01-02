//! The Another Bug Hunt fan pack (`store-packs/another-bug-hunt`, built by `scripts/build-another-bug-hunt-pack.py`)
//! loads over the base packs, its three buildings are summed by the kernel's blocks, and every thing it puts down in one
//! press is a design it carries or one the parts pack does.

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
fn the_pack_reads_and_its_sites_can_be_built() {
    let mut k = Kernel::new();
    let pack = read("store-packs/another-bug-hunt/pack.json");
    let parts = read("packs/base-parts/pack.json");
    let ships = read("store-packs/mothership-ships/pack.json");
    let stack = [
        read("packs/base-reference/pack.json"),
        read("packs/base-tech/pack.json"),
        parts,
        read("store-packs/starship-parts/pack.json"),
        ships,
        pack.clone(),
    ];
    let r = ask(&mut k, json!({"op": "load_stack", "packs": stack}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, json!({"op": "check_set", "pack": pack}));
    assert_eq!(r["check"]["problems"], json!([]), "{r}");
    let other = &pack["provides"]["other"];
    // Everything put down in one press is a design some pack of the stack carries.
    for t in other["groups"][0]["things"].as_array().unwrap() {
        let id = t["design"].as_str().unwrap();
        let known = stack.iter().any(|p| {
            p["provides"]["other"]["designs"]
                .as_array()
                .is_some_and(|d| d.iter().any(|d| d["id"] == id))
        });
        assert!(known, "{id}");
    }
    for d in other["designs"].as_array().unwrap() {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": d["id"]}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        let dry_t = r["sums"]["totals"]["dry_t"].as_f64().unwrap();
        // What drives weighs what a vehicle does (GV4).
        if !d["vehicle"].is_null() {
            assert!((1.0..30.0).contains(&dry_t), "{}: {dry_t} t", d["id"]);
            continue;
        }
        // The radio tower is a slim hollow shaft; the station and the wreck are hundreds of tonnes.
        let least_t = if d["id"] == "fan.another-bug-hunt.radio-tower" {
            20.0
        } else {
            100.0
        };
        assert!(dry_t > least_t, "{}: {dry_t} t", d["id"]);
    }
}

/// AU4: the pack leans Samsa VI's own field as far as Neptune's does, in degrees, and the field is read leaning so: the
/// oval round its magnetic poles reaches down to the jungle's latitudes.
#[test]
fn samsa_vi_s_field_leans_as_the_pack_says() {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "home", "seed": "bug hunt"}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let pack = read("store-packs/another-bug-hunt/pack.json");
    let sheet = &pack["provides"]["other"]["systems"]["samsa"];
    let at = "u:home/sys:samsa";
    let r = ask(
        &mut k,
        json!({"op": "enter_sheet", "system": at, "title": sheet["title"], "pack": "fan.another-bug-hunt", "id": "samsa",
            "sheet": sheet, "evidence": "authored", "apply": true}),
    );
    assert_eq!(r["type"], "sheet_entered", "{r}");
    let six = format!("{at}/body:5");
    let r = ask(&mut k, json!({"op": "resolved_system", "system": at}));
    let f = &r["facts"][&six];
    assert!((f["field.tilt"].as_f64().unwrap() - 0.9076).abs() < 1e-3);
    assert!((f["field.tilt_longitude"].as_f64().unwrap() + 2.7053).abs() < 1e-3);
    let r = ask(&mut k, json!({"op": "read_field", "system": at}));
    let b = r["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["address"] == six.as_str())
        .unwrap();
    let o = &b["aurora"]["ovals"][0];
    let low = o["spin_latitude_range_deg"][0].as_f64().unwrap();
    let magnetic = o["magnetic_latitude_deg"].as_f64().unwrap();
    assert!((magnetic - low - 52.0).abs() < 1e-6, "{o}");
}
