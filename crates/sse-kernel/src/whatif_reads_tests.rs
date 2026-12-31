//! ED17: every read behind the World screen answers for the open what-if as
//! it would once the what-if is kept, and leaves the campaign as it was.
use crate::sol_tests::{open_sol_with, send, SOL};
use serde_json::{json, Value};

const SEAS: &str = "hydrosphere.water_mass";

fn mars() -> String {
    format!("{SOL}/body:mars")
}

/// The reads, each on the main line or a what-if.
fn asks() -> Vec<Value> {
    let (sys, body) = (SOL, mars());
    vec![
        json!({"op": "survey_surface", "system": sys, "body": body, "quick": true, "limit": 1, "register": false}),
        json!({"op": "weather", "want": "climate", "system": sys, "body": body}),
        json!({"op": "read_ground_character", "system": sys, "body": body, "quick": true, "points": [[10.0, 20.0]]}),
        json!({"op": "life_view", "body": body}),
        json!({"op": "surface_frames", "system": sys, "body": body, "detail": "orbit", "frames_max": 2}),
    ]
}

fn read(k: &mut crate::Kernel, ask: &Value, branch: Option<&str>) -> Value {
    let mut ask = ask.clone();
    if let Some(b) = branch {
        ask["branch"] = b.into();
    }
    let r = send(k, ask.clone());
    assert_ne!(r["type"], "error", "{ask}: {r}");
    r
}

#[test]
fn the_world_screens_reads_answer_for_the_open_what_if() {
    let mut k = open_sol_with(&[], &[]);
    let hash = send(&mut k, json!({"op": "state_hash"}));
    let before: Vec<Value> = asks().iter().map(|a| read(&mut k, a, None)).collect();
    let b = send(&mut k, json!({"op": "branch", "label": "seas"}))["branch"]
        .as_str()
        .unwrap()
        .to_string();
    let edit = json!({"address": mars(), "field": SEAS, "value": 1.5,
        "occurred_at_s": 4_568_000_000_i64 * 31_557_600, "impossible": false});
    let r = send(
        &mut k,
        json!({"op": "branch_set", "branch": b, "edit": edit}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let tried: Vec<Value> = asks().iter().map(|a| read(&mut k, a, Some(&b))).collect();
    // The campaign's own answers, and its record, are untouched.
    for (a, was) in asks().iter().zip(&before) {
        assert_eq!(&read(&mut k, a, None), was, "{a}");
    }
    assert_eq!(send(&mut k, json!({"op": "state_hash"})), hash);
    for ((a, was), now) in asks().iter().zip(&before).zip(&tried) {
        assert_ne!(now, was, "{a} did not see the what-if");
    }
    // Kept, the campaign reads as the what-if did.
    send(&mut k, json!({"op": "discard", "branch": b}));
    let r = send(&mut k, json!({"op": "set_authored", "edit": edit}));
    assert_eq!(r["type"], "authored", "{r}");
    for (a, kept) in asks().iter().zip(&tried) {
        assert_eq!(&read(&mut k, a, None), kept, "{a}");
    }
    let r = send(
        &mut k,
        json!({"op": "life_view", "body": mars(), "branch": "gone"}),
    );
    assert_eq!(r["code"], "unknown_branch");
}
