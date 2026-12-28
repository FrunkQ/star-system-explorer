//! A pack may require a built-in floor pack (Alex, 13 Dec 2026: the history
//! of spaceflight is its own pack that requires the Solar System). The
//! requirement is met by the declared floor, at a version in range, without
//! the floor pack being loaded; a pack the build does not carry is still
//! refused in the same words as before.

use super::*;

fn pack(id: &str, requires: &[(&str, &str)]) -> PackManifest {
    let reqs: Vec<serde_json::Value> = requires
        .iter()
        .map(|(id, range)| serde_json::json!({"id": id, "range": range}))
        .collect();
    PackManifest::from_value(&serde_json::json!({
        "format": "sse.pack/2", "id": id, "version": "1.0.0", "kind": ["universe"],
        "licence": "CC-BY-4.0", "requires": reqs,
    }))
    .expect("pack")
}

#[test]
fn the_solar_system_is_on_the_floor() {
    let sol = floor().iter().find(|p| p.id == "sse.base-sol");
    assert!(sol.is_some(), "base-sol is a floor pack");
}

#[test]
fn a_requirement_on_a_floor_pack_is_met_without_loading_it() {
    let p = pack("acme.history", &[("sse.base-sol", "^0.1")]);
    let stack = [p.clone()];
    // Plain resolve knows no floor: refused, as before.
    let e = sse_pack::report(&sse_pack::resolve(&stack, "0.1.0").unwrap_err());
    assert!(
        e.contains("requires sse.base-sol ^0.1, which is not lower in the stack"),
        "{e}"
    );
    // Over the floor: met, and the floor pack is not listed in the stack.
    let r = resolve_on_floor(&stack, "0.1.0").unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(r.packs.len(), 1);
    assert_eq!(r.packs[0].0, "acme.history");
}

#[test]
fn a_floor_pack_at_the_wrong_version_or_a_missing_pack_is_refused_in_words() {
    let wrong = pack("acme.history", &[("sse.base-sol", "^9")]);
    let e = sse_pack::report(&resolve_on_floor(&[wrong], "0.1.0").unwrap_err());
    assert!(
        e.contains("requires sse.base-sol ^9, but this build carries 0.1.0"),
        "{e}"
    );
    let missing = pack("acme.history", &[("acme.nowhere", "^1")]);
    let e = sse_pack::report(&resolve_on_floor(&[missing], "0.1.0").unwrap_err());
    assert!(
        e.contains("requires acme.nowhere ^1, which is not lower in the stack"),
        "{e}"
    );
}

#[test]
fn the_built_in_data_sheet_is_beneath_every_stack() {
    let p = pack("acme.light", &[("sse.base-reference", "^0.1")]);
    let r = resolve_on_floor(&[p], "0.1.0").unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(r.packs.len(), 1, "met, and not listed in the stack");
    let wrong = pack("acme.light", &[("sse.base-reference", "^9")]);
    let e = sse_pack::report(&resolve_on_floor(&[wrong], "0.1.0").unwrap_err());
    assert!(
        e.contains("requires sse.base-reference ^9, but this build carries 0.1.0"),
        "{e}"
    );
}
