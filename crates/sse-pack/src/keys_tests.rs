//! The settings key table (SD1): every key any pack carries has a row, the
//! floors name blocks that exist, and the older lists agree with it.
use crate::keys::{self, ReadBy, Rule};
use crate::PackManifest;
use std::path::Path;

fn repo() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
}

/// Every pack the repository ships or tests with: base packs, store packs and fixtures.
fn every_pack() -> Vec<(String, serde_json::Value)> {
    let mut out = vec![];
    for dir in ["packs", "store-packs"] {
        for e in std::fs::read_dir(repo().join(dir)).unwrap().flatten() {
            let f = e.path().join("pack.json");
            if f.exists() {
                let j = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
                out.push((f.display().to_string(), j));
            }
        }
    }
    for e in std::fs::read_dir(repo().join("tests/fixtures/packs"))
        .unwrap()
        .flatten()
    {
        let f = e.path();
        if f.extension().is_some_and(|x| x == "json") {
            let j: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
            if j.get("format").and_then(|v| v.as_str()) == Some("sse.pack/2") {
                out.push((f.display().to_string(), j));
            }
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

#[test]
fn the_table_is_sorted_and_each_key_appears_once() {
    let t = keys::table();
    assert!(
        t.windows(2).all(|w| w[0].key < w[1].key),
        "pack-contents.json keys must be sorted, each once"
    );
}

#[test]
fn every_key_any_pack_carries_has_a_row() {
    let mut missing = vec![];
    for (f, j) in every_pack() {
        if let Some(o) = j["provides"]["other"].as_object() {
            for k in o.keys() {
                if keys::key(k).is_none() {
                    missing.push(format!("{f}: {k}"));
                }
            }
        }
    }
    assert!(
        missing.is_empty(),
        "add a row to the keys table in crates/sse-pack/pack-contents.json for: {missing:#?}"
    );
}

#[test]
fn every_floor_names_a_block_its_built_in_pack_carries() {
    for k in keys::table() {
        let Some((file, dir)) = k.floor_file() else {
            continue;
        };
        let pack = repo().join(format!("packs/{dir}/pack.json"));
        assert!(pack.exists(), "{}: floor pack {dir} is missing", k.key);
        if k.floor_is_file() {
            assert!(
                repo().join(&file).exists(),
                "{}: floor file {file} is missing",
                k.key
            );
        } else {
            let j: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(&pack).unwrap()).unwrap();
            assert!(
                j["provides"]["other"].get(&k.key).is_some(),
                "{}: {dir} carries no such block",
                k.key
            );
        }
        assert!(k.physics, "{}: a floored key is physics", k.key);
        assert_ne!(
            k.rule,
            Rule::ByValue,
            "{}: the sheet has no floor yet",
            k.key
        );
    }
}

#[test]
fn the_label_lists_agree_with_the_key_table() {
    // Keys the label table calls neutral never count in the physics hash, and
    // keys on its physics shelf always do.
    let t: serde_json::Value = serde_json::from_str(crate::label::CONTENTS_TABLE).unwrap();
    for k in t["neutral"].as_array().unwrap() {
        let k = k.as_str().unwrap();
        assert!(
            !keys::is_physics(k),
            "{k} is neutral on the label table but physics on the key table"
        );
    }
    let shelf = t["what"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == "physics")
        .unwrap();
    let prefixes: Vec<&str> = shelf["prefixes"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|v| v.as_str())
        .collect();
    for k in keys::table() {
        let on_shelf = shelf["keys"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v == k.key.as_str())
            || prefixes.iter().any(|p| k.key.starts_with(p));
        if on_shelf {
            assert!(
                k.physics,
                "{} is on the physics shelf but not physics on the key table",
                k.key
            );
        }
    }
}

fn manifest(id: &str, other: serde_json::Value, replaces: serde_json::Value) -> PackManifest {
    PackManifest::from_value(&serde_json::json!({
        "format": "sse.pack/2", "id": id, "version": "0.1.0", "kind": ["universe"],
        "kernel_range": ">=0.0.0", "licence": "CC0-1.0", "replaces": replaces,
        "provides": { "other": other }
    }))
    .unwrap()
}

#[test]
fn a_thing_redefined_under_a_by_id_key_is_refused_unless_replaced_out_loud() {
    let a = manifest(
        "acme.a",
        serde_json::json!({"engines": {"acme.ion": {"isp": 3000}}}),
        serde_json::json!([]),
    );
    let b = manifest(
        "zed.b",
        serde_json::json!({"engines": {"acme.ion": {"isp": 4000}}}),
        serde_json::json!([]),
    );
    let r = keys::by_id_refusals(&[a.clone(), b]);
    assert_eq!(r.len(), 1);
    assert_eq!(r[0].pack, "zed.b");
    assert!(
        r[0].message.contains("engines/acme.ion"),
        "{}",
        r[0].message
    );
    // Named in replaces: on purpose, loads.
    let c = manifest(
        "zed.c",
        serde_json::json!({"engines": {"acme.ion": {"isp": 4000}}}),
        serde_json::json!([{"flow": "engines/acme.ion", "pack": "acme.a", "range": "^0.1"}]),
    );
    assert!(keys::by_id_refusals(&[a.clone(), c]).is_empty());
    // Identical: one thing, loads.
    assert!(keys::by_id_refusals(&[a.clone(), a.clone()]).is_empty());
}

/// A game pack does not know which campaign it lands on: it may replace a
/// thing wherever a lower pack has it by leaving `pack` out. With a lower
/// definition that is on purpose; with none the stack still resolves.
#[test]
fn a_thing_replaced_without_naming_the_pack_is_on_purpose_wherever_it_lands() {
    let a = manifest(
        "acme.a",
        serde_json::json!({"engines": {"acme.ion": {"isp": 3000}}}),
        serde_json::json!([]),
    );
    let g = manifest(
        "zed.game",
        serde_json::json!({"engines": {"acme.ion": {"isp": 4000}}}),
        serde_json::json!([{"flow": "engines/acme.ion"}]),
    );
    assert!(keys::by_id_refusals(&[a.clone(), g.clone()]).is_empty());
    let alone = crate::resolve(std::slice::from_ref(&g), "0.1.0");
    assert!(alone.is_ok(), "{:?}", alone.err());
    // A flow or box still names its pack.
    let f = manifest(
        "zed.flow",
        serde_json::json!({}),
        serde_json::json!([{"flow": "sse.base.planet-climate"}]),
    );
    assert!(crate::resolve(&[a, f], "0.1.0").is_err());
}

/// The front page's "Add the Traveller pack" on the Kestrel campaign: the
/// game pack's own data views replace the campaign's two of the same id,
/// said out loud, so the stack loads (seen refused in CI before).
#[test]
fn traveller_over_the_kestrel_campaign_has_no_silent_redefinition() {
    let read = |p: &str| {
        PackManifest::from_value(
            &serde_json::from_str(&std::fs::read_to_string(repo().join(p)).unwrap()).unwrap(),
        )
        .unwrap()
    };
    let kestrel = read("packages/shell/src/documents/kestrel.player-data.pack.json");
    let traveller = read("packs/traveller/pack.json");
    let r = keys::by_id_refusals(&[kestrel, traveller]);
    assert!(r.is_empty(), "{}", crate::report(&r));
}

#[test]
fn a_whole_block_key_is_never_a_clash_however_it_is_shaped() {
    let a = manifest(
        "acme.a",
        serde_json::json!({"weather": {"acme-x": {"v": 1}}}),
        serde_json::json!([]),
    );
    let b = manifest(
        "zed.b",
        serde_json::json!({"weather": {"acme-x": {"v": 2}}}),
        serde_json::json!([]),
    );
    assert!(keys::by_id_refusals(&[a, b]).is_empty());
}

#[test]
fn unread_keys_are_reported_and_known_ones_are_not() {
    let a = manifest(
        "acme.a",
        serde_json::json!({"weapons": {}, "tags": {}, "acme_mystery": 1}),
        serde_json::json!([]),
    );
    assert_eq!(
        keys::unread_words(&[a]),
        [
            "acme.a carries acme_mystery, which nothing reads",
            "acme.a carries weapons, which nothing reads"
        ]
    );
    assert_eq!(keys::key("weapons").unwrap().read_by, ReadBy::Nobody);
    // SN1: ship_sums reads a pack's sensor kinds.
    assert_eq!(keys::key("sensors").unwrap().read_by, ReadBy::Kernel);
}
