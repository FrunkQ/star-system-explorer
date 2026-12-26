//! The settings door (SD1): the declared floor, a loaded pack over it, and
//! typed reads parsed once per physics.
use crate::{floor, read, try_read, Physics, Scope, Settings};
use sse_pack::PackManifest;
use sse_reference::Reference;
use std::collections::BTreeMap;
use std::sync::Arc;

fn pack(id: &str, other: serde_json::Value) -> PackManifest {
    PackManifest::from_value(&serde_json::json!({
        "format": "sse.pack/2", "id": id, "version": "0.1.0", "kind": ["physics"],
        "kernel_range": ">=0.0.0", "licence": "CC0-1.0",
        "provides": { "other": other }
    }))
    .expect("test pack")
}

fn physics(packs: &[PackManifest]) -> Arc<Physics> {
    Arc::new(Physics::build(
        packs,
        None,
        Arc::new(Reference::default()),
        Arc::new(BTreeMap::new()),
    ))
}

/// A stand-in settings type: the `nav` block's `parking_radii`.
struct Parking(f64);
impl Settings for Parking {
    const KEY: &'static str = "nav";
    fn from_stack(stack: &[PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("nav"))
            .ok_or("no nav")?;
        let j = serde_json::to_value(v).map_err(|e| e.to_string())?;
        j["parking_radii"]
            .as_f64()
            .map(Parking)
            .ok_or_else(|| "nav has no parking_radii".into())
    }
}

#[test]
fn the_floor_carries_every_floored_key_and_nothing_else() {
    let mut keys: Vec<&str> = floor()
        .iter()
        .flat_map(|p| p.provides.other.keys().map(String::as_str))
        .filter(|k| *k != "figures")
        .collect();
    keys.sort_unstable();
    let want: Vec<&str> = sse_pack::keys::table()
        .iter()
        .filter(|k| k.floor.is_some())
        .map(|k| k.key.as_str())
        .collect();
    assert_eq!(keys, want);
    // FG1: beside its blocks a floor pack carries only the names of figures
    // held in floored blocks, never a name for something the floor lacks.
    let mut named = 0;
    for p in floor() {
        let Some(f) = p.provides.other.get("figures") else {
            continue;
        };
        let f = serde_json::to_value(f).unwrap();
        for row in f.as_array().unwrap() {
            let id = row["id"].as_str().unwrap();
            let key = id.split('/').next().unwrap();
            assert!(key.starts_with("block:") || want.contains(&key), "{id}");
            named += 1;
        }
    }
    assert!(named > 0, "the floor names no figure");
    for p in floor() {
        assert!(p.provides.flows.is_empty() && p.provides.units.is_empty());
        assert!(p.provides.reference.is_empty());
    }
}

#[test]
fn a_loaded_pack_replaces_a_floor_value_and_cannot_remove_one() {
    let shipped = read::<Parking>().0;
    let p = physics(&[pack(
        "acme.nav",
        serde_json::json!({"nav": {"parking_radii": 7.5}}),
    )]);
    assert_eq!(p.read::<Parking>().unwrap().0, 7.5);
    // A pack with other keys leaves the floor's nav in force.
    let q = physics(&[pack("acme.words", serde_json::json!({"vocabulary": {}}))]);
    assert_eq!(q.read::<Parking>().unwrap().0, shipped);
    assert!(
        q.settings("weather").is_some(),
        "floor keys are always there"
    );
}

#[test]
fn a_loaded_copy_of_a_built_in_pack_replaces_the_floor_blocks_it_carries() {
    let p = physics(&[pack(
        "sse.base-nav",
        serde_json::json!({"nav": {"parking_radii": 3.0}}),
    )]);
    let navs: Vec<&str> = p
        .settings_all("nav")
        .iter()
        .map(|(id, _)| id.as_str())
        .collect();
    assert_eq!(navs, ["sse.base-nav"]);
    assert_eq!(p.read::<Parking>().unwrap().0, 3.0);
}

#[test]
fn a_typed_read_is_parsed_once_per_physics_and_follows_the_physics_in_force() {
    let p = physics(&[pack(
        "acme.nav",
        serde_json::json!({"nav": {"parking_radii": 9.0}}),
    )]);
    let a = p.read::<Parking>().unwrap();
    let b = p.read::<Parking>().unwrap();
    assert!(Arc::ptr_eq(&a, &b));
    let outside = read::<Parking>().0;
    {
        let _s = Scope::new(&p);
        assert_eq!(read::<Parking>().0, 9.0);
    }
    assert_eq!(read::<Parking>().0, outside);
}

#[test]
fn a_block_that_does_not_read_says_why() {
    let p = physics(&[pack("acme.nav", serde_json::json!({"nav": {"speed": 1}}))]);
    let _s = Scope::new(&p);
    let e = try_read::<Parking>().err().expect("refused");
    assert!(e.contains("parking_radii"), "{e}");
}

#[test]
fn the_physics_hash_covers_the_floor_and_a_loaded_change_to_it() {
    let bare = physics(&[]);
    let edited = physics(&[pack(
        "acme.nav",
        serde_json::json!({"nav": {"parking_radii": 7.5}}),
    )]);
    assert_ne!(bare.hash(), edited.hash());
    // Words are not physics: a vocabulary pack keeps the hash.
    let words = physics(&[pack(
        "acme.words",
        serde_json::json!({"vocabulary": {"a": "b"}}),
    )]);
    assert_eq!(bare.hash(), words.hash());
}
