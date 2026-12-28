//! The golden scenario (`tests/golden/traveller-codes.json`): the Solar
//! System read as Traveller codes, and one coded world grown into a system,
//! run natively and in the browser harness (sse-harness-wasm). The Traveller pack is
//! a game pack, not built in, so the caller hands its text over.

use crate::*;

/// The golden, from the Traveller pack's text.
pub fn golden(traveller_pack: &str) -> serde_json::Value {
    let atlas = PackManifest::from_json(sse_builtin::text("packs/base-atlas/pack.json"))
        .expect("base-atlas pack");
    let traveller = PackManifest::from_json(traveller_pack).expect("traveller pack");
    let pack_hash = traveller.content_hash().to_string();
    let c = Codes::load(&[atlas, traveller]).expect("codes load");
    let sheet = c.sheet("traveller.world").expect("traveller.world sheet");
    let solar = solar();
    let sys: Vec<Subject> = solar.iter().map(|(_, s)| s.clone()).collect();
    let mut out = serde_json::Map::new();
    out.insert("pack".into(), serde_json::json!(pack_hash));
    for (n, s) in &solar {
        let r = c.read(sheet, s, Some(&sys));
        let trade = r.group("trade").expect("trade codes").codes().join(" ");
        out.insert(
            n.clone(),
            serde_json::json!([r.line("uwp"), r.line("pbg"), trade]),
        );
    }
    // X3b: one coded world grown into a system (same seed, same system on every device).
    let p = crate::plan::plan(
        &c,
        sheet,
        &[("uwp", "A867975-9"), ("pbg", "812")],
        &["G2 V"],
        &BTreeMap::new(),
        "golden:0101",
    )
    .expect("plan");
    let g =
        crate::plan::grow(p, "u:traveller/sys:0".parse().expect("address"), 12, 2).expect("grow");
    out.insert(
        "grown".into(),
        serde_json::json!({
            "attempt": g.attempt, "giants": g.giants, "belts": g.belts,
            "main_world": g.main_world.to_string(), "worlds": g.run.worlds.len(),
            "history": g.run.history.hash().hex(),
        }),
    );
    serde_json::Value::Object(out)
}

/// The Solar System fixture bodies as subjects, by name.
fn solar() -> Vec<(String, Subject)> {
    let d: serde_json::Value = serde_json::from_str(sse_builtin::text(
        "tests/fixtures/classify/solar-system.json",
    ))
    .expect("classify fixture");
    d["bodies"]
        .as_array()
        .expect("bodies")
        .iter()
        .map(|b| {
            let facts: BTreeMap<String, Value> =
                serde_json::from_value(b["facts"].clone()).expect("facts");
            let mut s = Subject::new(facts);
            s.address = b["address"].as_str().and_then(|a| a.parse().ok());
            (b["name"].as_str().unwrap_or_default().to_string(), s)
        })
        .collect()
}
