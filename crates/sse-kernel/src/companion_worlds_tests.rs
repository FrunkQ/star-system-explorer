//! BX6: a grown pair's companion forms worlds of its own; adopted, they are
//! written round that star and lit by it.

fn ask(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

#[test]
fn a_companions_worlds_circle_it_and_feel_its_light() {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"bx6","seed":"bx6"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let mut found = 0;
    for n in 0..8 {
        let system = format!("u:bx6/sys:{n}");
        let a = ask(
            &mut k,
            serde_json::json!({"op":"adopt","formation":{
                "seed": format!("bx6-pair-{n}"), "system": system,
                "star_pins": {"primary_mass": 1.0, "companions": [{"mass": 0.3, "a_au": 300.0}]}
            }}),
        );
        assert!(a["events"].is_array(), "{a}");
        let r = ask(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":system}),
        );
        assert_eq!(
            r["type"],
            "system_resolved",
            "{}",
            r.to_string().chars().take(300).collect::<String>()
        );
        let companion = format!("{system}/star:1");
        let facts = r["facts"].as_object().expect("facts by address");
        let theirs: Vec<&String> = facts
            .iter()
            .filter(|(_, row)| row["orbit.host"] == companion.as_str())
            .filter(|(_, row)| row["body.kind"] == "planet")
            .map(|(a, _)| a)
            .collect();
        for a in &theirs {
            let row = &facts[a.as_str()];
            assert_eq!(row["parent"], companion.as_str(), "{a}");
            assert!(a.starts_with(&companion), "addressed under its star: {a}");
            // Lit by the 0.3 solar-mass companion (about a hundredth of the
            // Sun's light), not by the primary: a black body at the primary's
            // distance a would be 278 K / sqrt(a), the companion's about a
            // third of that.
            let au = row["orbit.semi_major_axis"].as_f64().unwrap() / sse_core::sheet::AU;
            let surf = r["surfaces"]
                .as_array()
                .unwrap()
                .iter()
                .find(|s| s["address"] == a.as_str())
                .unwrap_or_else(|| panic!("a surface for {a}"));
            if au < 3.0 && surf["kind"] != "giant" {
                // Its warmth with no air: what air it has holds in is its own
                // affair (AG1).
                let t = bare_k(&mut k, &system, a);
                let primary_lit = 278.0 / au.sqrt();
                assert!(t < 0.6 * primary_lit, "{a} at {au} AU is {t} K");
                assert!(t > 0.2 * primary_lit, "{a} at {au} AU is {t} K");
            }
        }
        found += theirs.len();
    }
    assert!(found > 0, "some companion worlds in eight pairs");
}

/// How warm a world would be with no air, K, by the light its climate takes in.
pub(crate) fn bare_k(k: &mut crate::Kernel, system: &str, body: &str) -> f64 {
    let ask =
        serde_json::json!({"op": "weather", "want": "climate", "system": system, "body": body});
    let r: serde_json::Value = serde_json::from_str(&k.handle_json(&ask.to_string())).unwrap();
    let c = &r["data"]["core"]["conditions"];
    let of = |x: &str| {
        c[x].as_f64()
            .unwrap_or_else(|| panic!("{x} of {body}: {c}"))
    };
    sse_physics::warmth::bare_k(of("flux_w_m2"), of("albedo"))
}
