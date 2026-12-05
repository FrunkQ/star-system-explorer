//! A sky read in eight parts (`sky_from_here` `part`): the parts together
//! list exactly the stars one ask lists, each star in one part, pins too.
//! The sky store asks its long star reads this way so a click or an edit
//! never waits long behind a picture read.

fn ask(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn sky(k: &mut crate::Kernel, part: Option<u8>) -> Vec<(String, String, bool)> {
    let mut req = serde_json::json!({"op":"sky_from_here","limit_mag":3.5,"bands":["B","V"],"galaxies":false});
    if let Some(o) = part {
        req["part"] = o.into();
    }
    let r = ask(k, req);
    assert_eq!(r["type"], "sky", "{r}");
    assert_eq!(r["sky"]["truncated"], false);
    r["sky"]["stars"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            (
                s["address"].as_str().unwrap().to_string(),
                s["magnitudes"].to_string(),
                s["pinned"].as_bool().unwrap_or(false),
            )
        })
        .collect()
}

#[test]
fn eight_parts_are_the_whole_sky_once() {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    // A pinned star in the sky: it must land in one part like any other.
    let first = sky(&mut k, None);
    let pin = first[first.len() / 2].0.clone();
    let p = ask(
        &mut k,
        serde_json::json!({"op":"promote_star","address":pin}),
    );
    assert!(p["type"] != "error", "{p}");

    let mut whole = sky(&mut k, None);
    assert!(whole.len() > 100, "a sky worth splitting: {}", whole.len());
    assert!(
        whole.iter().any(|s| s.0 == pin && s.2),
        "the promoted star is in the sky as a pin"
    );
    let mut parts = vec![];
    for o in 0..8u8 {
        let one = sky(&mut k, Some(o));
        assert!(
            one.len() < whole.len(),
            "part {o} is a part: {} of {}",
            one.len(),
            whole.len()
        );
        parts.extend(one);
    }
    // Absolute, not a ratio: the same count, the same stars, the same light.
    assert_eq!(parts.len(), whole.len(), "each star in exactly one part");
    whole.sort();
    parts.sort();
    assert_eq!(parts, whole);

    let bad = ask(
        &mut k,
        serde_json::json!({"op":"sky_from_here","limit_mag":3,"part":8,"galaxies":false}),
    );
    assert_eq!(bad["code"], "bad_request", "{bad}");
    let mixed = ask(
        &mut k,
        serde_json::json!({"op":"sky_from_here","limit_mag":3,"part":0}),
    );
    assert_eq!(
        mixed["code"], "bad_request",
        "galaxies need the whole sky: {mixed}"
    );
}
