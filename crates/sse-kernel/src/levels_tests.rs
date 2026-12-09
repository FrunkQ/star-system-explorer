//! R0: stars kept through the one collapse engine.

use sse_chronicle::UniverseTime;

fn ask(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

/// A kernel on universe g3 and a few drawn star addresses from its sky.
fn open_with_stars(n: usize) -> (crate::Kernel, Vec<String>) {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let sky = ask(
        &mut k,
        serde_json::json!({"op":"sky_from_here","limit_mag":3,"galaxies":false,
            "cone":{"l_deg":90,"b_deg":0,"half_angle_deg":60}}),
    );
    let stars: Vec<String> = sky["sky"]["stars"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| s["address"].as_str().map(str::to_string))
        .filter(|a| a.contains("/sys:"))
        .take(n)
        .collect();
    assert_eq!(stars.len(), n, "the sky shows {n} drawn stars");
    (k, stars)
}

fn state(k: &mut crate::Kernel) -> sse_chronicle::State {
    k.universe()
        .unwrap()
        .chronicle
        .state_at(UniverseTime::seconds(i64::MAX))
}

#[test]
fn the_built_in_level_rows_load_and_the_star_row_matches_the_star_field() {
    let l = crate::levels::levels();
    let star = l.get(crate::levels::STAR).expect("star row");
    // The row's key version is the star field's: a kept star records it.
    assert_eq!(
        star.key.version,
        sse_cosmos::stars::StarParams::default().key_version,
    );
    assert!(star.look_keeps, "an unkept star vanishes outside its frame");
    for p in star.plugins() {
        assert!(crate::levels::PLUGINS.iter().any(|(n, _)| *n == p), "{p}");
    }
    // Every registered plug-in is used by some row (no dead names).
    for (n, _) in crate::levels::PLUGINS {
        assert!(
            l.rows.values().any(|r| r.plugins().contains(n)),
            "plug-in {n} is registered but no row names it"
        );
    }
}

#[test]
fn a_look_keeps_a_star_as_one_engine_record() {
    let (mut k, stars) = open_with_stars(1);
    let p = ask(
        &mut k,
        serde_json::json!({"op":"promote_star","address":stars[0]}),
    );
    assert_eq!(p["type"], "star_promoted", "{p}");
    assert_eq!(p["already"], false);
    let st = state(&mut k);
    let a: sse_core::Address = stars[0].parse().unwrap();
    let t = sse_resolve::kept(&st, &a).expect("kept through the engine");
    assert_eq!(t.level, "star");
    assert_eq!(t.how, sse_resolve::How::Drawn);
    assert_eq!(t.kept_by, vec![sse_resolve::Keep::Look]);
    assert_eq!(t.key_version, 2);
    assert!(t.facts.contains_key(crate::cosmos::STAR_DESCRIPTION));
    assert_eq!(sse_resolve::kept_of(&st, "star").len(), 1);
    // The description read back is the one returned.
    let back = crate::cosmos::star_pins(&st).unwrap();
    assert_eq!(serde_json::to_value(&back[0]).unwrap(), p["description"]);
    // Promoting again writes nothing.
    let again = ask(
        &mut k,
        serde_json::json!({"op":"promote_star","address":stars[0]}),
    );
    assert_eq!(again["already"], true, "{again}");
    assert_eq!(again["state_hash"], p["state_hash"]);
}

#[test]
fn keep_thing_adds_reasons_once_and_keeps_the_first_record() {
    let (mut k, stars) = open_with_stars(1);
    let named = ask(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":stars[0],"reason":"name"}),
    );
    assert_eq!(named["type"], "thing_kept", "{named}");
    assert_eq!(named["new"], true);
    assert_eq!(named["kept_by"], serde_json::json!(["name"]));
    let before = state(&mut k);
    let a: sse_core::Address = stars[0].parse().unwrap();
    let first = sse_resolve::kept(&before, &a).unwrap();
    let visited = ask(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":stars[0],"reason":"visit"}),
    );
    assert_eq!(visited["kept_by"], serde_json::json!(["name", "visit"]));
    let again = ask(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":stars[0],"reason":"visit"}),
    );
    assert_eq!(again["new"], false, "{again}");
    assert_eq!(again["state_hash"], visited["state_hash"]);
    let after = sse_resolve::kept(&state(&mut k), &a).unwrap();
    assert_eq!(after.facts, first.facts, "a new reason never redraws");
}

#[test]
fn keep_thing_refuses_what_no_level_keeps() {
    let (mut k, stars) = open_with_stars(1);
    let bad = ask(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":stars[0],"reason":"stare"}),
    );
    assert_eq!(bad["code"], "bad_request", "{bad}");
    let feature = format!("{}/body:1/feature:rock@1.2.3.4", stars[0]);
    let none = ask(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":feature,"reason":"scan"}),
    );
    assert_eq!(none["code"], "no_level", "{none}");
}

/// The harness's order-of-looking test over the star level's real path:
/// stars kept in any order, on fresh kernels, are the same records.
#[test]
fn kept_stars_do_not_depend_on_the_order_of_looking() {
    let (_, stars) = open_with_stars(4);
    let keys: Vec<sse_core::Address> = stars.iter().map(|s| s.parse().unwrap()).collect();
    let mut forward = std::collections::BTreeMap::new();
    let (mut k, _) = open_with_stars(4);
    for s in &stars {
        ask(&mut k, serde_json::json!({"op":"promote_star","address":s}));
    }
    let st = state(&mut k);
    for a in &keys {
        forward.insert(a.clone(), sse_resolve::kept(&st, a).unwrap());
    }
    let (mut k2, _) = open_with_stars(4);
    sse_resolve::harness::order_free(&keys, |a| {
        ask(
            &mut k2,
            serde_json::json!({"op":"promote_star","address":a.to_string()}),
        );
        let t = sse_resolve::kept(&state(&mut k2), a).ok_or("not kept")?;
        Ok(t)
    })
    .unwrap();
    // Kept in reverse on a third kernel: the same records as forwards.
    let (mut k3, _) = open_with_stars(4);
    for s in stars.iter().rev() {
        ask(
            &mut k3,
            serde_json::json!({"op":"promote_star","address":s}),
        );
    }
    let st3 = state(&mut k3);
    for a in &keys {
        assert_eq!(sse_resolve::kept(&st3, a).as_ref(), forward.get(a), "{a}");
    }
}

#[test]
fn a_gm_place_is_made_once_as_one_authored_record() {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"g3","seed":"g3"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let at = "u:g3/sys:@kestrel/body:@kestrel-b/feature:@port-ashby";
    let make = serde_json::json!({"op":"make_thing","address":at,"level":"place",
        "facts":{"feature.kind":"city","place.lat":12.5,"place.lon":-40.0,"place.name":"Port Ashby"}});
    let r = ask(&mut k, make.clone());
    assert_eq!(r["type"], "thing_kept", "{r}");
    assert_eq!(r["how"], "authored");
    assert_eq!(r["kept_by"], serde_json::json!(["edit"]));
    let a: sse_core::Address = at.parse().unwrap();
    let t = sse_resolve::kept(&state(&mut k), &a).expect("one engine record");
    assert_eq!(
        (t.level.as_str(), t.how),
        ("place", sse_resolve::How::Authored)
    );
    assert_eq!(t.facts.len(), 4, "{:?}", t.facts);
    assert_eq!(sse_resolve::kept_of(&state(&mut k), "place").len(), 1);
    // Made once: a second make is refused and writes nothing.
    let before = state(&mut k).hash();
    assert_eq!(ask(&mut k, make)["code"], "exists");
    assert_eq!(state(&mut k).hash(), before);
    // Each fault on its own is refused.
    let place = |addr: &str, level: &str, facts: serde_json::Value| serde_json::json!({"op":"make_thing","address":addr,"level":level,"facts":facts});
    let ok = serde_json::json!({"place.lat":1.0});
    for (req, code) in [
        (
            place("u:g3/sys:@k/body:@b/feature:@x", "star", ok.clone()),
            "bad_request",
        ),
        (
            place("u:g3/sys:@k/body:@b/feature:@x", "nowhere", ok.clone()),
            "no_level",
        ),
        (
            place("u:g3/sys:@k/body:@b/feature:7", "place", ok.clone()),
            "bad_address",
        ),
        (
            place("u:g3/sys:@k/body:@b/feature:@Big", "place", ok.clone()),
            "bad_address",
        ),
        (
            place(
                &format!("u:g3/sys:@k/body:@b/feature:@{}", "a".repeat(49)),
                "place",
                ok.clone(),
            ),
            "bad_address",
        ),
        (
            place("u:g3/sys:@k/body:@b/craft:@x", "place", ok.clone()),
            "bad_request",
        ),
        (
            place("u:g3/sys:@k/feature:@x", "place", ok.clone()),
            "bad_request",
        ),
        (
            place(
                "u:g3/sys:@k/body:@b/feature:@x",
                "place",
                serde_json::json!({"star.mass":1.0}),
            ),
            "bad_request",
        ),
        (
            place(
                "u:g3/sys:@k/body:@b/feature:@x",
                "place",
                serde_json::json!({}),
            ),
            "bad_request",
        ),
        (
            place(
                "u:g3/sys:@k/body:@b/feature:@x",
                "place",
                serde_json::json!({"place.lat":null}),
            ),
            "bad_request",
        ),
    ] {
        let r = ask(&mut k, req.clone());
        assert_eq!(r["code"], code, "{req} gave {r}");
    }
    assert_eq!(state(&mut k).hash(), before, "no refusal wrote anything");
    // The longest key is accepted.
    let long = format!("u:g3/sys:@k/body:@b/feature:@{}", "a".repeat(48));
    assert_eq!(ask(&mut k, place(&long, "place", ok))["type"], "thing_kept");
}

/// NAV5: a made place reads back where the map reads a world, in
/// `resolved_system`'s facts, with its typed name from the one `rename`.
#[test]
fn a_made_place_reads_back_in_the_system_with_its_typed_name() {
    let mut k = crate::Kernel::new();
    let sun = "u:t/sys:0/star:0";
    let earth = "u:t/sys:0/body:3";
    ask(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"t","seed":"t"}),
    );
    let e = |a: &str, f: &str, v: serde_json::Value| serde_json::json!({"address":a,"field":f,"value":v});
    let r = ask(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,"edits":[
            e(sun, "body.mass", 1.989e30.into()), e(earth, "body.mass", 5.9722e24.into()),
            e(earth, "orbit.host", sun.into()), e(earth, "orbit.semi_major_axis", 1.496e11.into())]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let at = format!("{earth}/feature:@port-ashby");
    let r = ask(
        &mut k,
        serde_json::json!({"op":"make_thing","address":at,"level":"place",
            "facts":{"feature.kind":"city","place.lat":12.5,"place.lon":-40.0}}),
    );
    assert_eq!(r["type"], "thing_kept", "{r}");
    let r = ask(
        &mut k,
        serde_json::json!({"op":"rename","address":at,"text":"Port Ashby","at_s":0}),
    );
    assert!(r["event_id"].is_string(), "{r}");
    let rs = ask(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":"u:t/sys:0"}),
    );
    let f = &rs["facts"][&at];
    assert_eq!(f["thing.level"], "place", "{rs}");
    assert_eq!(f["feature.kind"], "city");
    assert_eq!(f["name.common"], "Port Ashby");
    assert_eq!(
        (f["place.lat"].as_f64(), f["place.lon"].as_f64()),
        (Some(12.5), Some(-40.0))
    );
}
