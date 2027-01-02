//! `body_result`: one world's result from a system read, worked out only as
//! far as its key needs, is the value `resolved_system` gives at that key, on
//! the main line and on a what-if branch (Reach it asks it at every try).

use super::sol_tests::open_sol;

const SOL: &str = "u:home/sys:sol";

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

/// What Reach it reads at `key` in a surface record: a number or a yes or no.
fn at(record: &serde_json::Value, key: &str) -> serde_json::Value {
    let mut v = record;
    for part in key.split('.') {
        match v.get(part) {
            Some(x) => v = x,
            None => return serde_json::Value::Null,
        }
    }
    if v.is_number() || v.is_boolean() {
        v.clone()
    } else {
        serde_json::Value::Null
    }
}

/// Keys from every part of a record: before the heat history, from it, after
/// it, beside the envelope, and none at all.
const KEYS: [&str; 13] = [
    "locked",
    "t_surface_now_k",
    "gravity_m_s2",
    "reference_radius_m",
    "address",
    "core.dynamo_now",
    "core",
    "tidal_w_m2",
    "regime_now",
    "speculative",
    "tide_orbit.heat_w",
    "radiation.belt_w_m2",
    "no_such_key",
];

/// Each key of each world's record against `body_result` on one line.
fn same_on(k: &mut crate::Kernel, branch: Option<&str>) -> usize {
    let mut ask = serde_json::json!({"op":"resolved_system","system":SOL,"core_steps":true});
    if let Some(b) = branch {
        ask["branch"] = b.into();
    }
    let r = send(k, ask);
    assert_eq!(r["type"], "system_resolved", "{r}");
    let mut n = 0;
    let belted = r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .position(|s| !at(s, "radiation.belt_w_m2").is_null());
    assert!(belted.is_some(), "a world of Sol has belts round it");
    for (i, s) in r["surfaces"].as_array().unwrap().iter().enumerate() {
        let body = s["address"].as_str().unwrap();
        for key in KEYS {
            // A key beside the envelope reads the whole system: the first two
            // worlds and the first with belts show it, so the test stays quick.
            let beside = !sse_surface::ENVELOPE_FIELDS.contains(&key.split('.').next().unwrap());
            if beside && i >= 2 && Some(i) != belted {
                continue;
            }
            let mut q = serde_json::json!({"op":"body_result","system":SOL,"body":body,"key":key});
            if let Some(b) = branch {
                q["branch"] = b.into();
            }
            let got = send(k, q);
            assert_eq!(got["type"], "body_result", "{got}");
            assert_eq!(got["value"], at(s, key), "{body} {key} on {branch:?}");
            if !got["value"].is_null() {
                n += 1;
            }
        }
    }
    n
}

#[test]
fn a_body_result_is_the_system_reads_value_on_the_main_line_and_a_branch() {
    let mut k = open_sol(&[]);
    assert!(
        same_on(&mut k, None) > 40,
        "most keys hold a value somewhere"
    );
    // A what-if: Mars moved in and made heavier, the Moon pushed out.
    let r = send(&mut k, serde_json::json!({"op":"branch","label":"reach"}));
    let b = r["branch"].as_str().unwrap().to_string();
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let named = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap()
    };
    for (who, field, value) in [
        ("Mars", "orbit.semi_major_axis", 0.6e11),
        ("Mars", "body.mass", 2.0e24),
        ("Moon", "orbit.semi_major_axis", 9.0e8),
    ] {
        let e = send(
            &mut k,
            serde_json::json!({"op":"branch_set","branch":b,"edit":{"address":named(who),"field":field,"value":value,"occurred_at_s":0}}),
        );
        assert_eq!(e["type"], "authored", "{e}");
    }
    same_on(&mut k, Some(&b));
}

/// Every key of a surface record is the envelope's or one of the few added
/// beside it, so `body_result` sends each key to the right part.
#[test]
fn every_record_key_is_the_envelopes_or_added_beside_it() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL,"core_steps":true}),
    );
    const BESIDE: [&str; 13] = [
        "sea",
        "sea_gone",
        "plumes",
        "weathering",
        "ground",
        "fresh_ice",
        "outer_dust",
        "tide_cracks",
        "radiation",
        "ice_ground",
        "frozen_air",
        "top_layer",
        "stains",
    ];
    let mut seen = std::collections::BTreeSet::new();
    for s in r["surfaces"].as_array().unwrap() {
        for key in s.as_object().unwrap().keys() {
            assert!(
                sse_surface::ENVELOPE_FIELDS.contains(&key.as_str())
                    || BESIDE.contains(&key.as_str()),
                "{key} is neither the envelope's nor added beside it"
            );
            seen.insert(key.clone());
        }
    }
    for f in sse_surface::ENVELOPE_FIELDS {
        // Only a day somebody set by hand writes this one, and Sol has none.
        if f == "held_from_lock_s" {
            assert!(!seen.contains(f));
            continue;
        }
        assert!(
            seen.contains(f),
            "no world of Sol writes the envelope field {f}"
        );
    }
    for f in sse_surface::BEFORE_HISTORY {
        assert!(sse_surface::ENVELOPE_FIELDS.contains(&f));
    }
}

/// A world's ground comes with the liquid lying on it and that liquid's own
/// optics from the data sheet (Alex 6 Dec 2026, "Liquid may not be blue!"):
/// Earth's sea is water, blue from water's absorption; Titan's lakes are
/// liquid methane, whose visible optics the sheet does not hold yet, so no
/// colour is sent for them and the note says so.
#[test]
fn a_worlds_ground_carries_its_liquid_and_its_optics() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let addr = |name: &str| -> String {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap_or_else(|| panic!("no {name}"))
    };
    let sea_of = |k: &mut crate::Kernel, name: &str| -> serde_json::Value {
        let body = addr(name);
        let r = send(
            k,
            serde_json::json!({"op":"resolved_system","system":SOL,
                "tiles":[{"body":body,"face":0,"level":0,"x":0,"y":0}]}),
        );
        let s = r["surfaces"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["address"] == body.as_str())
            .unwrap_or_else(|| panic!("no surface record for {name}: {r:.400}"))
            .clone();
        s["sea"].clone()
    };
    let earth = sea_of(&mut k, "Earth");
    assert_eq!(earth["liquid"], "water", "{earth}");
    let d = earth["deep_rgb"].as_array().expect("water's deep colour");
    assert!(
        d[2].as_f64().unwrap() > 10.0 * d[0].as_f64().unwrap(),
        "deep water is blue from its own absorption: {earth}"
    );
    assert!(earth["absorb_per_m"].is_array() && earth["refractive_index"].is_number());
    assert!(sea_of(&mut k, "Mars").is_null(), "no liquid lies on Mars");
    let titan = sea_of(&mut k, "Titan");
    if !titan.is_null() {
        assert!(
            titan["deep_rgb"].is_null(),
            "no colour the sheet cannot back: {titan}"
        );
        assert!(
            titan["note"]
                .as_str()
                .is_some_and(|n| n.contains("no liquid")),
            "{titan}"
        );
    }
}
