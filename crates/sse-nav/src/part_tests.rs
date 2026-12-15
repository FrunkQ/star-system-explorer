//! YD0: `sse.part/1` holds every part shipped today and refuses what the
//! shared cases refuse.

use crate::part::Part;
use serde_json::Value;
use std::path::Path;

fn json(rel: &str) -> Value {
    let p = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    serde_json::from_str(&std::fs::read_to_string(&p).expect("file")).expect("json")
}

#[test]
fn every_shipped_part_reads_as_sse_part_1() {
    let mut n = 0;
    let base = json("packs/base-parts/pack.json");
    let files = [
        base["provides"]["other"]["palette"]["parts"].clone(),
        json("store-packs/spaceflight-parts/builds/parts.json")["parts"].clone(),
        json("store-packs/spaceflight-parts/builds/rockets.json")["parts"].clone(),
        json("store-packs/spaceflight-parts/builds/craft-parts.json")["parts"].clone(),
        json("store-packs/spaceflight-parts/builds/studies.json")["parts"].clone(),
    ];
    for parts in files {
        for p in parts.as_array().expect("parts") {
            Part::read(p).unwrap_or_else(|e| panic!("{e}"));
            n += 1;
        }
    }
    assert!(n > 1000, "read {n} parts");
}

#[test]
fn the_shared_format_cases_hold() {
    let f = json("tests/formats/sse.part-1.json");
    for c in f["cases"].as_array().expect("cases") {
        let mut p = f["base"].clone();
        for (k, v) in c["set"].as_object().expect("set") {
            if v.is_null() {
                p.as_object_mut().unwrap().remove(k);
            } else {
                p[k] = v.clone();
            }
        }
        let name = c["name"].as_str().unwrap();
        match (Part::read(&p), c["error"].as_str()) {
            (Ok(_), None) => {}
            (Ok(_), Some(e)) => panic!("{name}: read, but should fail with {e:?}"),
            (Err(got), Some(e)) => assert!(got.contains(e), "{name}: {got:?} lacks {e:?}"),
            (Err(got), None) => panic!("{name}: {got}"),
        }
    }
}
