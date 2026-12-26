//! The For All Mankind fan packs load over the packs they need, and every craft is summed from its parts.

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::path::PathBuf;

fn read(rel: &str) -> J {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

/// A folder pack with the files its `builds` name held inside, as the bundler leaves it.
fn bundled(dir: &str) -> J {
    let mut p = read(&format!("{dir}/pack.json"));
    let mut held = serde_json::Map::new();
    for k in ["parts", "assemblies", "rockets"] {
        for f in p["provides"]["other"]["builds"][k]
            .as_array()
            .into_iter()
            .flatten()
        {
            let f = f.as_str().unwrap();
            held.insert(f.into(), read(&format!("{dir}/{f}")));
        }
    }
    p["provides"]["other"]["contents"] = J::Object(held);
    p
}

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const CRAFT: &str = "store-packs/for-all-mankind-parts";

fn stacked() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            bundled("store-packs/spaceflight-parts"),
            read("store-packs/starship-parts/pack.json"),
            bundled(CRAFT)
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

#[test]
fn every_design_is_summed() {
    let mut k = stacked();
    let r = ask(&mut k, json!({"op": "check_set", "pack": bundled(CRAFT)}));
    assert_eq!(r["type"], "set_checked", "{r}");
    assert_eq!(r["check"]["problems"], json!([]));
    let pack = read(&format!("{CRAFT}/pack.json"));
    let designs = pack["provides"]["other"]["designs"].as_array().unwrap();
    assert!(designs.len() > 50);
    for d in designs {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": d["id"]}));
        assert!(r["sums"]["record"].is_object(), "{}: {r}", d["id"]);
    }
}
