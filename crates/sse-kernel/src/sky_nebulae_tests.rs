//! Y5n1: the glowing regions round hot young stars in `sky_from_here`.

fn ask(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn sky(k: &mut crate::Kernel, nebulae: bool) -> serde_json::Value {
    let r = ask(
        k,
        serde_json::json!({"op":"sky_from_here","limit_mag":10,"stars":false,"galaxies":false,
            "points":true,"bands":["B","V"],"nebulae":nebulae}),
    );
    assert_eq!(
        r["type"],
        "sky",
        "{}",
        r.to_string().chars().take(300).collect::<String>()
    );
    r["sky"].clone()
}

#[test]
fn regions_come_from_the_hot_young_stars_in_sight() {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let s = sky(&mut k, true);
    let list = s["nebulae"].as_array().expect("nebulae listed");
    eprintln!(
        "{} regions from {} young stars",
        list.len(),
        s["nebula_walk"]["young_stars"]
    );
    assert!(!list.is_empty(), "{}", s["nebula_walk"]);
    for n in list {
        let addr = n["address"].as_str().unwrap();
        assert!(addr.ends_with("/nebula:0"), "{addr}");
        assert!(n["distance_pc"].as_f64().unwrap() > 0.0);
        assert!(!n["lit_by"].as_array().unwrap().is_empty());
        let shell = n["shell_radius_deg"].as_f64().unwrap();
        assert!(shell > 0.0 && shell < 90.0, "{n}");
        assert!(n["mag"].as_f64().unwrap() <= 10.0);
        assert!(n["glow"].is_object() || n["haze"].is_object(), "{n}");
    }
    // Brightest first.
    let mags: Vec<f64> = list.iter().map(|n| n["mag"].as_f64().unwrap()).collect();
    assert!(mags.windows(2).all(|w| w[0] <= w[1]));
    // The same sky every time.
    assert_eq!(sky(&mut k, true)["nebulae"], s["nebulae"]);
}

#[test]
fn without_asking_the_sky_is_unchanged() {
    let mut k = crate::Kernel::new();
    ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    let s = sky(&mut k, false);
    assert!(s.get("nebulae").is_none());
    assert!(s.get("nebula_walk").is_none());
}

#[test]
fn deaths_come_from_dying_stars_and_death_rates() {
    let mut k = crate::Kernel::new();
    ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    let s = sky(&mut k, true);
    let list = s["nebulae"].as_array().expect("nebulae listed");
    eprintln!("{}", s["nebula_walk"]);
    let of = |kind: &str| list.iter().filter(|n| n["kind"] == kind).count();
    eprintln!(
        "planetary {} remnants {} regions {}",
        of("planetary"),
        of("supernova remnant"),
        of("star-forming")
    );
    for n in list.iter().filter(|n| n["kind"] != "star-forming") {
        assert_eq!(n["shape"], "shell", "{n}");
        assert!(n["address"].as_str().unwrap().ends_with("/nebula:0"));
        assert!(n["shell_radius_deg"].as_f64().unwrap() > 0.0, "{n}");
        assert!(n["mag"].as_f64().unwrap() <= 10.0);
    }
}

/// The eight parts together list exactly the one read's nebulae, regions and
/// deaths, each in one part.
#[test]
fn nebulae_in_eight_parts_are_the_nebulae_in_one() {
    let mut k = crate::Kernel::new();
    ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    let whole = sky(&mut k, true)["nebulae"].as_array().unwrap().clone();
    let mut all = vec![];
    for part in 0..8 {
        let r = ask(
            &mut k,
            serde_json::json!({"op":"sky_from_here","limit_mag":10,"stars":false,"galaxies":false,
                "points":true,"bands":["B","V"],"nebulae":true,"part":part}),
        );
        assert_eq!(r["sky"]["part"], part, "{r}");
        all.extend(r["sky"]["nebulae"].as_array().unwrap().clone());
    }
    all.sort_by(|a, b| {
        a["mag"]
            .as_f64()
            .unwrap()
            .total_cmp(&b["mag"].as_f64().unwrap())
            .then_with(|| a["address"].as_str().cmp(&b["address"].as_str()))
    });
    assert_eq!(all, whole);
}
