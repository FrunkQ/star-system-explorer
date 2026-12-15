//! SP1 and SP3: the shared cases, and every pack we ship read through them.
use crate::label::*;
use crate::{PackKind, PackManifest};
use serde::Deserialize;

const CASES: &str = include_str!("../pack-kind-cases.json");

#[derive(Deserialize)]
struct Case {
    name: String,
    written: Vec<PackKind>,
    keys: Vec<String>,
    shelf: Option<String>,
    kinds: Vec<PackKind>,
    added: Vec<PackKind>,
    what: Vec<String>,
    shelves: Vec<String>,
}

#[derive(Deserialize)]
struct Cases {
    cases: Vec<Case>,
}

#[test]
fn shared_cases_hold() {
    let c: Cases = serde_json::from_str(CASES).unwrap();
    assert!(c.cases.len() >= 9);
    for x in c.cases {
        let l = label_from(&x.written, &x.keys, x.shelf.as_deref());
        assert_eq!(l.kinds, x.kinds, "{}: kinds", x.name);
        assert_eq!(l.added, x.added, "{}: added", x.name);
        assert_eq!(l.what, x.what, "{}: what", x.name);
        assert_eq!(l.shelves, x.shelves, "{}: shelves", x.name);
        assert_eq!(l.lines.is_empty(), l.kinds.is_empty(), "{}: lines", x.name);
    }
}

fn shipped() -> Vec<(String, PackManifest)> {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let mut out = Vec::new();
    for dir in ["packs", "store-packs"] {
        let mut entries: Vec<_> = std::fs::read_dir(format!("{root}/{dir}"))
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect();
        entries.sort();
        for e in entries {
            let f = e.join("pack.json");
            if let Ok(s) = std::fs::read_to_string(&f) {
                let name = e.file_name().unwrap().to_string_lossy().to_string();
                out.push((name, PackManifest::from_json(&s).unwrap()));
            }
        }
    }
    out
}

#[test]
fn every_key_a_shipped_pack_carries_is_named_in_the_table() {
    // So a new kind of content cannot arrive unlabelled: name it in
    // `pack-contents.json` (as a kind, or as neutral) in the same change.
    let mut missing = Vec::new();
    for (name, p) in shipped() {
        for k in contents_keys(&p) {
            if what_of_key(&k).is_none() && !is_neutral_key(&k) {
                missing.push(format!("{name}: {k}"));
            }
        }
    }
    assert!(missing.is_empty(), "unnamed contents keys: {missing:?}");
}

#[test]
fn shipped_packs_read_their_titles_and_credits() {
    let all = shipped();
    let get = |n: &str| &all.iter().find(|(x, _)| x == n).unwrap().1;
    let sol = about_of(get("sol-today"));
    assert_eq!(sol.title.as_deref(), Some("History of spaceflight"));
    assert!(sol
        .summary
        .unwrap()
        .starts_with("Real spaceflight from 1957"));
    assert!(!sol.credits.is_empty());
    let trav = about_of(get("traveller"));
    assert!(trav.summary.unwrap().starts_with("The Traveller pack"));
    assert!(trav.credits.iter().any(|c| c.url.is_some()));
    assert!(trav.notice.unwrap().text.contains("Mongoose"));
    // Contract sse.pack/2: base-names carries the one `about` block (its old
    // plain sentence and stray `notice` list would now be refused).
    let names = about_of(get("base-names"));
    assert!(names
        .summary
        .unwrap()
        .starts_with("SSE4's built-in name schemes"));
    assert_eq!(names.credits.len(), 4);
}

#[test]
fn shipped_packs_say_what_they_touch() {
    let all = shipped();
    let get = |n: &str| label_of(&all.iter().find(|(x, _)| x == n).unwrap().1);
    // The Traveller pack carries gas mixes that make worlds: also physics.
    let t = get("traveller");
    assert!(t.kinds.contains(&PackKind::Physics), "{t:?}");
    assert!(t.physics_from.contains(&"gas_mixes".to_string()));
    // Sol today adds things and changes no physics; its parts and craft are
    // their own pack (Alex, 15 Dec 2026), on the constructs and parts shelf.
    let s = get("sol-today");
    assert!(!s.kinds.contains(&PackKind::Physics), "{s:?}");
    let p = get("spaceflight-parts");
    assert!(!p.kinds.contains(&PackKind::Physics), "{p:?}");
    assert!(
        p.shelves.contains(&"constructs-and-parts".to_string()),
        "{p:?}"
    );
    // The shipped ship list is written base-physics; it shows what it adds.
    let b = get("base-ships");
    assert!(b.what.contains(&"constructs".to_string()));
}

#[test]
fn an_about_block_reads_and_moves_no_hash_when_absent() {
    let base = serde_json::json!({
        "format": "sse.pack/2", "id": "acme.yards", "version": "1.0.0", "kind": ["universe"],
        "kernel_range": "^0.1", "licence": "CC-BY-4.0"
    });
    let plain = PackManifest::from_value(&base).unwrap();
    let mut with_empty = base.clone();
    with_empty["about"] = serde_json::json!({});
    with_empty["suggests"] = serde_json::json!([]);
    let empty = PackManifest::from_value(&with_empty).unwrap();
    assert_eq!(plain.content_hash(), empty.content_hash());
    let mut with = base.clone();
    with["about"] = serde_json::json!({
        "title": "Acme yards", "maker": {"name": "Acme", "handle": "acme"},
        "credits": [{"text": "Drawn by Acme", "licence": "CC-BY-4.0"}], "changes": "1.0.0: first",
        "downloaded_data": ["gcat"]
    });
    with["suggests"] = serde_json::json!([{"id": "acme.parts", "range": "^1"}]);
    let full = PackManifest::from_value(&with).unwrap();
    assert_ne!(full.content_hash(), plain.content_hash());
    let a = about_of(&full);
    assert_eq!(a.title.as_deref(), Some("Acme yards"));
    assert_eq!(a.maker.unwrap().handle.as_deref(), Some("acme"));
    assert_eq!(a.downloaded_data, vec!["gcat"]);
    assert_eq!(full.suggests[0].id, "acme.parts");
}

// ------------------------------------------------------------- SP2 layering

#[derive(Deserialize)]
struct LPack {
    id: String,
    other: serde_json::Value,
    #[serde(default)]
    replaces: serde_json::Value,
}

#[derive(Deserialize)]
struct LCase {
    name: String,
    stack: Vec<LPack>,
    clashes: serde_json::Value,
    one_at_a_time: serde_json::Value,
}

#[derive(Deserialize)]
struct LCases {
    cases: Vec<LCase>,
}

fn lpack(p: &LPack) -> PackManifest {
    let mut v = serde_json::json!({
        "format": "sse.pack/2", "id": p.id, "version": "1.0.0", "kind": ["universe"],
        "kernel_range": "^0.1", "licence": "CC-BY-4.0", "provides": {"other": p.other}
    });
    if !p.replaces.is_null() {
        v["replaces"] = p.replaces.clone();
    }
    PackManifest::from_value(&v).unwrap()
}

#[test]
fn shared_layering_cases_hold() {
    let c: LCases = serde_json::from_str(include_str!("../pack-layering-cases.json")).unwrap();
    assert!(c.cases.len() >= 6);
    for x in c.cases {
        let stack: Vec<PackManifest> = x.stack.iter().map(lpack).collect();
        let l = crate::layering(&stack);
        let got = serde_json::to_value(&l).unwrap();
        assert_eq!(got["clashes"], x.clashes, "{}: clashes", x.name);
        assert_eq!(
            got["one_at_a_time"], x.one_at_a_time,
            "{}: one at a time",
            x.name
        );
    }
}

#[test]
fn a_data_replacement_resolves_and_names_a_lower_pack() {
    let c: LCases = serde_json::from_str(include_str!("../pack-layering-cases.json")).unwrap();
    let on_purpose = &c.cases[1];
    let stack: Vec<PackManifest> = on_purpose.stack.iter().map(lpack).collect();
    assert!(crate::resolve(&stack, "0.1.0").is_ok());
    // Naming a pack that is not lower in the stack is refused in words.
    let wrong = crate::resolve(&stack[1..], "0.1.0").unwrap_err();
    assert!(
        wrong[0].message.contains("not lower in the stack"),
        "{wrong:?}"
    );
}

#[test]
fn the_shipped_packs_stacked_together_clash_nowhere_silently() {
    let all: Vec<PackManifest> = shipped().into_iter().map(|(_, p)| p).collect();
    let l = crate::layering(&all);
    let silent: Vec<&str> = l.silent().map(|c| c.thing.as_str()).collect();
    assert!(silent.is_empty(), "{silent:?}");
}
