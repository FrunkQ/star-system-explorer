//! The Moon's caves can be found from the kernel's own facts (13 Dec 2026).
//! The trailer's cave mouth shot looked for openings round four fixed sites;
//! when the maria moved to the lowest ground (L5) the tube fields went with
//! them and every site came back empty, with nothing failing. A caller finds
//! a cave the way this test does: the surface survey's tube fields, then the
//! cave survey round a field's middle.

use crate::sol_tests::{open_sol, SOL};
use sse_core::math as m;

#[test]
fn the_moons_tube_fields_hold_cave_openings() {
    let mut k = open_sol(&[]);
    let moon = format!("{SOL}/body:earth/body:moon");
    let ask = |k: &mut crate::Kernel, a: serde_json::Value| -> serde_json::Value {
        let r = k.handle_json(&a.to_string());
        serde_json::from_str(&r).expect("json")
    };
    let sv = ask(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":moon,"quick":true,"limit":0}),
    );
    let fields = sv["survey"]["tubes"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    assert!(
        fields.len() >= 5,
        "the Moon's maria lay lava-tube fields: {} found",
        fields.len()
    );
    let mut seen = vec![];
    for f in fields.iter().take(6) {
        let d: Vec<f64> = (0..3).map(|i| f["dir"][i].as_f64().expect("dir")).collect();
        let (lat, lon) = (
            m::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
            m::atan2(d[1], d[0]).to_degrees(),
        );
        let c = ask(
            &mut k,
            serde_json::json!({"op":"survey_caves","system":SOL,"body":moon,"quick":true,
                "lat_deg":lat,"lon_deg":lon,"radius_km":25.0}),
        );
        let caves = &c["caves"]["caves"];
        assert!(
            caves["fields"].as_array().is_some_and(|x| !x.is_empty()),
            "a survey at the middle of {} reaches its own field: {}",
            f["id"],
            caves["why"]
        );
        for p in caves["passages"].as_array().into_iter().flatten() {
            for o in p["openings"].as_array().into_iter().flatten() {
                let n = &p["nodes"][o["node"].as_u64().expect("node") as usize];
                if n["lat_deg"].as_f64().is_some_and(f64::is_finite)
                    && n["lon_deg"].as_f64().is_some_and(f64::is_finite)
                {
                    seen.push(o["kind"].as_str().unwrap_or("").to_string());
                }
            }
        }
        if !seen.is_empty() {
            break;
        }
    }
    assert!(
        !seen.is_empty(),
        "no cave opening, with a place to stand, in the Moon's first tube fields"
    );
}
