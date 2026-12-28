//! Every pack in `store-packs` can be added to a fresh campaign: over the packs the app opens with
//! (`packages/shell/src/documents/stack.json`) and the ones it says it needs, lowest first, and nothing else.

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::collections::BTreeMap;
use std::path::PathBuf;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// Every pack in a folder of packs, by its id.
fn packs_in(folder: &str) -> BTreeMap<String, J> {
    std::fs::read_dir(root().join(folder))
        .unwrap()
        .filter_map(|d| std::fs::read_to_string(d.unwrap().path().join("pack.json")).ok())
        .map(|text| serde_json::from_str::<J>(&text).unwrap())
        .map(|p| (p["id"].as_str().unwrap().to_string(), p))
        .collect()
}

/// A pack's needs that are not there yet, each below what needs it, then the pack itself.
fn add(id: &str, from: &BTreeMap<String, J>, stack: &mut Vec<J>) {
    if stack.iter().any(|p| p["id"] == id) {
        return;
    }
    let pack = from.get(id).unwrap_or_else(|| panic!("no pack {id}"));
    for need in pack["requires"].as_array().into_iter().flatten() {
        add(need["id"].as_str().unwrap(), from, stack);
    }
    stack.push(pack.clone());
}

#[test]
fn every_store_pack_goes_into_a_fresh_campaign() {
    let store = packs_in("store-packs");
    let mut all = packs_in("packs");
    all.extend(store.clone());
    assert!(store.len() >= 13, "{}", store.len());
    // The sample universe's own player data is the one opening pack with no folder here.
    let list =
        std::fs::read_to_string(root().join("packages/shell/src/documents/stack.json")).unwrap();
    let list: J = serde_json::from_str(&list).unwrap();
    let opening: Vec<J> = list["packs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| root().join(p.as_str().unwrap().replace(".json", "/pack.json")))
        .filter_map(|p| std::fs::read_to_string(p).ok())
        .map(|text| serde_json::from_str(&text).unwrap())
        .collect();
    assert!(opening.len() >= 5, "{}", opening.len());
    let mut refused = vec![];
    for id in store.keys() {
        let mut stack = opening.clone();
        add(id, &all, &mut stack);
        let said =
            Kernel::new().handle_json(&json!({"op": "load_stack", "packs": stack}).to_string());
        let said: J = serde_json::from_str(&said).unwrap();
        if said["type"] != "stack_loaded" {
            refused.push(format!("{id}: {said}"));
        }
    }
    assert!(refused.is_empty(), "{}", refused.join("\n"));
}
