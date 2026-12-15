//! GP3: a formed multiple is written as its stars are now, aged together,
//! not as each would be alone on the orbit it was born on.

fn ask(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn pack(name: &str) -> serde_json::Value {
    let p = crate::sol_tests::root().join(format!("packs/{name}/pack.json"));
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

#[test]
fn an_adopted_close_pair_shows_its_shared_history() {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[pack("base-reference"), pack("base-physics"), pack("base-time")]}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let r = ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"gp3","seed":"gp3"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let system = "u:gp3/sys:1";
    let a = ask(
        &mut k,
        serde_json::json!({"op":"adopt","formation":{
            "seed": "gp3-close", "system": system,
            "star_pins": {"primary_mass": 12.0, "companions": [{"mass": 8.0, "a_au": 0.3, "e": 0.0}]}
        }}),
    );
    assert!(a["events"].is_array(), "{a}");
    let r = ask(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":system}),
    );
    let facts = r["facts"].as_object().expect("facts by address");
    let p = &facts[&format!("{system}/star:0")];
    let c = &facts[&format!("{system}/star:1")];
    let msun = sse_core::sheet::M_SUN;
    assert_eq!(p["star.initial_mass"].as_f64().unwrap() / msun, 12.0, "{p}");
    // Absolute: a close massive pair has a story of its own on its stars.
    let told = p["star.pair_history"].is_string() || c["star.pair_history"].is_string();
    assert!(told, "{p}\n{c}");
    // And the companion is not on the orbit it was born on (or is gone).
    let moved = c["star.merged"] == true
        || c["star.unbound"] == true
        || c["orbit.semi_major_axis"]
            .as_f64()
            .is_none_or(|a| (a / sse_core::sheet::AU / 0.3 - 1.0).abs() > 0.05);
    assert!(moved, "{c}");
}
