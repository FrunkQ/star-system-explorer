//! GH6: `galaxy_tails` as a caller reads it.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn n(v: &Value) -> f64 {
    v.as_f64().unwrap()
}

/// A near-equal pair in universe h2, far from the held middle of the web: both discs come as whole sheets, dated
/// from before the pass, and the far galaxy names its tails.
#[test]
fn a_pair_of_galaxies_tells_its_tails() {
    let mut k = Kernel::new();
    let pack: Value =
        serde_json::from_str(include_str!("../../../packs/base-physics/pack.json")).unwrap();
    let r = send(&mut k, json!({"op":"load_stack","packs":[pack]}));
    assert_eq!(r["type"], "stack_loaded");
    send(&mut k, json!({"op":"open_universe","id":"g3","seed":"g3"}));
    let at = "u:g3/cell:30.31.30/halo:1";
    let r = send(
        &mut k,
        json!({"op":"galaxy_tails","address":at,"over_msun":1e9}),
    );
    assert_eq!(r["type"], "galaxy_tails_read", "{r}");
    let all = r["tails"]["meetings"].as_array().unwrap();
    let pair = all
        .iter()
        .find(|m| m["discs"].as_array().unwrap().len() > 1);
    let pair = pair.expect("a pair with both discs pulled apart");
    for d in pair["discs"].as_array().unwrap() {
        let list = |k: &str| d[k].as_array().unwrap().clone();
        let (rings, spokes) = (list("rings_kpc").len(), n(&d["spokes"]) as usize);
        assert_eq!(list("paths").len(), rings * spokes);
        assert_eq!(list("each_msun").len(), rings - 1);
        assert_eq!(list("thrown").len(), (rings - 1) * spokes);
        let ticks = (n(&d["to_s"]) - n(&d["from_s"])) / n(&d["tick_s"]);
        for p in list("paths") {
            let last = p.as_array().unwrap().last().unwrap();
            assert!((n(&last[0]) - ticks).abs() < 1.0e-3);
        }
        let first = pair["passes"].as_array().unwrap().iter();
        assert!(first
            .clone()
            .any(|q| n(&q[0]) > n(&d["from_s"]) && n(&q[0]) < n(&d["to_s"])));
        let holds: f64 = list("each_msun")
            .iter()
            .map(|e| n(&e[0]) * spokes as f64)
            .sum();
        assert!((holds / n(&d["holds_msun"][0]) - 1.0).abs() < 2.0e-3);
        assert_eq!(d["of"] == "arriving", d["shares"].is_array());
    }
    let r = send(
        &mut k,
        json!({"op":"galaxy_aftermath","address":"u:g3/cell:30.31.30/halo:1"}),
    );
    assert_eq!(r["aftermath"]["label"], "tails", "{r}");
    assert_eq!(
        r["aftermath"]["tails"][0]["blobs"][0]
            .as_array()
            .unwrap()
            .len(),
        10
    );
}

/// A far galaxy keeps its tails once its whole history is worked out: both
/// are read on the galaxies' own clock, whose last moment is today.
#[test]
fn tails_stay_when_a_galaxy_is_opened() {
    let mut k = Kernel::new();
    let pack: Value =
        serde_json::from_str(include_str!("../../../packs/base-physics/pack.json")).unwrap();
    send(&mut k, json!({"op":"load_stack","packs":[pack]}));
    // The last two have a small galaxy still circling, once told as all tail.
    for (of, at, is) in [
        ("g3", "30.31.30/halo:1", "tails"),
        ("g3", "30.32.30/halo:0", "tails"),
        ("g3", "31.30.30/halo:3", "tails"),
        ("h2", "31.32.14/halo:5", "torn dwarf"),
        ("h2", "30.33.28/halo:4", "quiet"),
    ] {
        send(&mut k, json!({"op":"open_universe","id":of,"seed":of}));
        let at = format!("u:{of}/cell:{at}");
        let mut label = || {
            let r = send(&mut k, json!({"op":"galaxy_aftermath","address":at}));
            r["aftermath"]["label"].clone()
        };
        let far = label();
        assert_eq!(far, is, "{at}");
        send(
            &mut k,
            json!({"op":"galaxy_tails","address":at,"over_msun":1e9}),
        );
        let r = send(&mut k, json!({"op":"galaxy_aftermath","address":at}));
        assert_eq!(r["aftermath"]["label"], far, "{at}");
    }
}

/// A galaxy with a dwarf still whole in a tail.
#[test]
fn a_tail_tells_its_dwarf() {
    let mut k = Kernel::new();
    let pack: Value =
        serde_json::from_str(include_str!("../../../packs/base-physics/pack.json")).unwrap();
    send(&mut k, json!({"op":"load_stack","packs":[pack]}));
    send(&mut k, json!({"op":"open_universe","id":"h2","seed":"h2"}));
    let r = send(
        &mut k,
        json!({"op":"galaxy_tails","address":"u:h2/cell:31.31.33/halo:1","over_msun":1e8}),
    );
    let all = r["tails"]["meetings"].as_array().unwrap().iter();
    let discs = all.flat_map(|m| m["discs"].as_array().unwrap());
    let whole = discs
        .flat_map(|d| {
            d["dwarfs"]
                .as_array()
                .into_iter()
                .flatten()
                .map(move |w| (d, w))
        })
        .find(|(_, w)| w["torn"] == false);
    let (disc, dwarf) = whole.expect("a dwarf still whole");
    let path = dwarf["path"].as_array().unwrap();
    assert_eq!(path[0][0], dwarf["from_s"]);
    assert_eq!(path.last().unwrap()[0], dwarf["to_s"]);
    assert!(n(&dwarf["from_s"]) > n(&disc["from_s"]));
    let spokes = n(&disc["spokes"]) as usize;
    let gas: f64 = dwarf["takes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| {
            let ring = n(&t[0]) as usize / spokes;
            n(&t[2]) * n(&disc["each_msun"][ring][1])
        })
        .sum();
    assert!((gas / n(&dwarf["gas_msun"]) - 1.0).abs() < 2.0e-3);
}
