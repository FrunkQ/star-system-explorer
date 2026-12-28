//! HC3: the Spaceflight history parts and craft pack
//! (`store-packs/spaceflight-parts`, built by
//! `scripts/spaceflight/build_craft.py`) reads as a Shipyard set: every
//! part in its held files is a strict `sse.part/1`, every pre-built craft a
//! strict `sse.design/1` whose build the kernel sums from those parts (no
//! part missing from the set or the base palette).

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::collections::BTreeSet;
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

/// The pack as the bundler makes it: each held file under its path.
fn pack() -> J {
    let mut p = read("store-packs/spaceflight-parts/pack.json");
    let o = &mut p["provides"]["other"];
    let mut contents = serde_json::Map::new();
    for list in ["parts", "assemblies", "rockets"] {
        for f in o["builds"][list].as_array().unwrap() {
            let f = f.as_str().unwrap();
            contents.insert(
                f.to_string(),
                read(&format!("store-packs/spaceflight-parts/{f}")),
            );
        }
    }
    o["contents"] = J::Object(contents);
    p
}

#[test]
fn every_part_and_craft_reads_and_sums() {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, json!({"op": "check_set", "pack": pack()}));
    assert_eq!(r["type"], "set_checked", "{r}");
    let c = &r["check"];
    let problems = c["problems"].as_array().unwrap();
    assert!(problems.is_empty(), "{}", c["problems"]);
    let designs = c["designs"].as_array().unwrap();
    assert!(designs.len() >= 300, "{}", designs.len());
    let bad: Vec<&J> = designs.iter().filter(|d| d["sums"] != true).collect();
    assert!(
        bad.is_empty(),
        "{} of {} do not sum: {:?}",
        bad.len(),
        designs.len(),
        bad.iter().take(5).collect::<Vec<_>>()
    );
}

/// Sums pass over a part they cannot find, so this asks outright: every
/// part a craft is built of is in this set or on the base palette.
#[test]
fn every_craft_is_built_of_parts_that_exist() {
    let p = pack();
    let o = &p["provides"]["other"];
    let mut known: BTreeSet<String> = BTreeSet::new();
    let base = read("packs/base-parts/pack.json");
    for x in base["provides"]["other"]["palette"]["parts"]
        .as_array()
        .unwrap()
    {
        known.insert(x["id"].as_str().unwrap().to_string());
    }
    for f in o["contents"].as_object().unwrap().values() {
        for x in f["parts"].as_array().into_iter().flatten() {
            known.insert(x["id"].as_str().unwrap().to_string());
        }
    }
    let mut missing = vec![];
    for d in o["designs"].as_array().unwrap() {
        for x in d["made"]["build"]["parts"].as_array().unwrap() {
            let part = x["part"].as_str().unwrap();
            if !known.contains(part) {
                missing.push(format!("{}: {part}", d["id"]));
            }
        }
    }
    assert!(missing.is_empty(), "{missing:?}");
}

/// Every crewed, cargo and station craft moves on its own main engine, or
/// says it had none (Alex, 15 Dec 2026: "no engines on ascent and descnt
/// modules - how do they move"). Probes (`craft-*`) wait on their references.
#[test]
fn every_family_craft_has_its_engine_or_says_it_had_none() {
    let p = pack();
    let o = &p["provides"]["other"];
    let mut kind: std::collections::BTreeMap<String, String> = Default::default();
    let base = read("packs/base-parts/pack.json");
    let lists = [base["provides"]["other"]["palette"]["parts"].clone()]
        .into_iter()
        .chain(
            o["contents"]
                .as_object()
                .unwrap()
                .values()
                .map(|f| f["parts"].clone()),
        );
    for parts in lists {
        for x in parts.as_array().into_iter().flatten() {
            kind.insert(
                x["id"].as_str().unwrap().to_string(),
                // A wheel with a motor in it is what drives a vehicle.
                if x["figures"]["drive_w"].is_object() {
                    "engine".to_string()
                } else {
                    x["kind"].as_str().unwrap_or("").to_string()
                },
            );
        }
    }
    let mut bare = vec![];
    for d in o["designs"].as_array().unwrap() {
        let id = d["id"].as_str().unwrap();
        if id.starts_with("craft-") {
            continue;
        }
        let engined = d["made"]["build"]["parts"]
            .as_array()
            .unwrap()
            .iter()
            .any(|x| kind.get(x["part"].as_str().unwrap()).map(String::as_str) == Some("engine"));
        if !engined && !d["about"].as_str().unwrap_or("").contains("no main engine") {
            bare.push(id.to_string());
        }
    }
    assert!(bare.is_empty(), "no engine and not said: {bare:?}");
}
