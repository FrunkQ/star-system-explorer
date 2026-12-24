//! GH6: `galaxy_tails` as a caller reads it.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn n(v: &Value) -> f64 {
    v.as_f64().unwrap()
}

/// A near-equal pair in universe h2: both discs come as whole sheets, dated
/// from before the pass, and the far galaxy names its tails.
#[test]
fn a_pair_of_galaxies_tells_its_tails() {
    let mut k = Kernel::new();
    let pack: Value =
        serde_json::from_str(include_str!("../../../packs/base-physics/pack.json")).unwrap();
    let r = send(&mut k, json!({"op":"load_stack","packs":[pack]}));
    assert_eq!(r["type"], "stack_loaded");
    send(&mut k, json!({"op":"open_universe","id":"h2","seed":"h2"}));
    let at = "u:h2/cell:-1.0.0/halo:0";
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
        json!({"op":"galaxy_aftermath","address":"u:h2/cell:2.0.-1/halo:0"}),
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
