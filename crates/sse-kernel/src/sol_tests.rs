//! The catalogued Solar System through the surface chain: Sol enters from
//! `packs/base-sol` as one catalogued batch per body, the way the start
//! sheet's door sends it, and its worlds resolve from those facts.

use sse_core::math as m;
use std::path::PathBuf;

pub(crate) fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

pub(crate) fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

pub(crate) const SOL: &str = "u:home/sys:sol";

/// The base-sol bodies at the start sheet's addresses (`star:sun`, bodies
/// body:N in sheet order, moons under their host), values as the pack has
/// them, plus `extra` facts by body id.
pub(crate) fn open_sol(extra: &[(&str, &str, serde_json::Value)]) -> crate::Kernel {
    open_sol_with(&[], extra)
}

/// `open_sol` in a universe of another seed (the address stays `u:home`).
/// Earth's own history is one draw of the life model; a test of what that
/// history usually reaches names a seed where it does.
pub(crate) fn open_sol_seeded(seed: &str) -> crate::Kernel {
    open_sol_in(seed, &[], &[])
}

/// `open_sol` with more packs on top of the sheet and base-physics.
pub(crate) fn open_sol_with(
    more: &[serde_json::Value],
    extra: &[(&str, &str, serde_json::Value)],
) -> crate::Kernel {
    open_sol_in("home", more, extra)
}

fn open_sol_in(
    seed: &str,
    more: &[serde_json::Value],
    extra: &[(&str, &str, serde_json::Value)],
) -> crate::Kernel {
    let mut k = crate::Kernel::new();
    let sheet: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-reference/pack.json")).unwrap(),
    )
    .unwrap();
    let physics: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-physics/pack.json")).unwrap(),
    )
    .unwrap();
    let mut stack = vec![sheet, physics];
    stack.extend(more.iter().cloned());
    let r = send(&mut k, serde_json::json!({"op":"load_stack","packs":stack}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"home","seed":seed}),
    );
    let r = send(
        &mut k,
        serde_json::json!({"op":"enter_sheet","system":SOL,"title":"Solar System",
            "pack":"sse.base-sol","id":"sol","apply":true}),
    );
    assert_eq!(r["type"], "sheet_entered", "{r}");
    if !extra.is_empty() {
        let edits: Vec<_> = extra
            .iter()
            .map(|(id, f, v)| serde_json::json!({"address":r["addresses"][id],"field":f,"value":v}))
            .collect();
        let r = send(
            &mut k,
            serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
                "evidence":"catalogued","source":"packs/base-sol","edits":edits}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    }
    k
}

pub(crate) fn world(k: &mut crate::Kernel, name: &str) -> serde_json::Value {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    assert_eq!(r["type"], "system_resolved", "{r}");
    let addr = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"));
    r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["address"] == addr.as_str())
        .cloned()
        .unwrap_or_else(|| panic!("no surface for {name}: {r}"))
}

/// PQ0: a read for tiles alone gives the very tiles of the full answer (and
/// the same refusals), without the facts and surface records, and faster.
#[test]
fn tiles_alone_are_the_full_answers_tiles() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let moon = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Moon")
        .map(|(a, _)| a.clone())
        .unwrap();
    let tiles = serde_json::json!([
        {"body":moon,"face":0,"level":1,"x":1,"y":0},
        {"body":moon,"face":3,"level":0,"x":0,"y":0},
        {"body":moon,"face":9,"level":0,"x":0,"y":0},
        {"body":"u:home/sys:sol/body:99","face":0,"level":0,"x":0,"y":0}
    ]);
    let full = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles}),
    );
    let alone = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles,"tiles_only":true}),
    );
    assert_eq!(alone["type"], "system_resolved", "{alone}");
    assert_eq!(full["tiles"].as_array().unwrap().len(), 2);
    assert_eq!(alone["tiles"], full["tiles"]);
    assert_eq!(alone["refused"], full["refused"]);
    assert_eq!(alone["refused"].as_array().unwrap().len(), 2);
    assert!(alone["surfaces"].as_array().unwrap().is_empty());
    assert!(alone["facts"].as_object().unwrap().is_empty());
}

/// KR5: packed tiles carry the same numbers as plain ones, every channel of
/// them, and nothing else changes. A new array channel on a tile fails here
/// until `packed_tile` packs it.
#[test]
fn packed_tiles_carry_the_same_numbers() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let of = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap()
    };
    let tiles = serde_json::json!([
        {"body":of("Moon"),"face":3,"level":0,"x":0,"y":0},
        {"body":of("Earth"),"face":4,"level":1,"x":0,"y":1},
        {"body":of("Mars"),"face":0,"level":0,"x":0,"y":0},
        {"body":of("Jupiter"),"face":2,"level":0,"x":0,"y":0},
        {"body":of("Europa"),"face":0,"level":0,"x":0,"y":0}
    ]);
    let plain = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles,"tiles_only":true}),
    );
    let packed = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles,"tiles_only":true,"packed":true}),
    );
    let unb64 = |t: &str| -> Vec<u8> {
        let val = |c: u8| match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => panic!("not base64: {c}"),
        } as u32;
        let mut out = vec![];
        for q in t.as_bytes().chunks(4) {
            let pad = q.iter().filter(|c| **c == b'=').count();
            let n = q.iter().take(4 - pad).fold(0u32, |a, c| a << 6 | val(*c)) << (6 * pad);
            out.extend_from_slice(&n.to_be_bytes()[1..4 - pad]);
        }
        out
    };
    let (pt, kt) = (
        plain["tiles"].as_array().unwrap(),
        packed["tiles"].as_array().unwrap(),
    );
    assert_eq!(pt.len(), 5);
    assert_eq!(pt.len(), kt.len());
    let mut channels = std::collections::BTreeSet::new();
    for (p, q) in pt.iter().zip(kt) {
        let (p, q) = (p.as_object().unwrap(), q.as_object().unwrap());
        let pk = q["packed"].as_object().unwrap();
        for (key, v) in p {
            if v.is_array() && v.as_array().unwrap().iter().all(|x| x.is_number()) && key != "tags"
            {
                let (_, width, signed) = crate::adopt::PACKED_CHANNELS
                    .iter()
                    .find(|c| c.0 == key)
                    .unwrap_or_else(|| panic!("channel {key} is not packed"));
                let bytes = unb64(pk[key].as_str().unwrap());
                let got: Vec<i64> = bytes
                    .chunks(*width)
                    .map(|c| {
                        let mut b = [0u8; 8];
                        b[..*width].copy_from_slice(c);
                        let u = u64::from_le_bytes(b);
                        if *signed && c[width - 1] & 0x80 != 0 {
                            (u | !0u64 << (8 * width)) as i64
                        } else {
                            u as i64
                        }
                    })
                    .collect();
                let want: Vec<i64> = v
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|x| x.as_i64().unwrap())
                    .collect();
                assert_eq!(got, want, "{key}");
                assert!(!q.contains_key(key), "{key} sent twice");
                channels.insert(key.clone());
            } else {
                assert_eq!(q.get(key), Some(v), "{key}");
            }
        }
        // Nothing added but `packed`, and it holds only the plain tile's channels.
        assert!(q.keys().all(|k| k == "packed" || p.contains_key(k)));
        assert!(pk.keys().all(|k| p.contains_key(k)));
    }
    // Every channel seen at least once across these worlds, colour and snow included.
    for c in [
        "elevation_dm",
        "material",
        "colour",
        "wetness",
        "maturity",
        "flow",
        "top_rgb",
    ] {
        assert!(channels.contains(c), "{c} never seen: {channels:?}");
    }
    // Less text too (most values are one or two digits, so the gain is in
    // the work: a few strings to decode instead of a million numbers to parse).
    let (a, b) = (plain.to_string().len(), packed.to_string().len());
    assert!(b * 5 < a * 4, "packed {b} against plain {a}");
}

/// OT2: on the binary lane a packed answer is the text answer key for key,
/// with each base64 channel replaced by a segment reference whose bytes are
/// the same bytes; nothing else moves, and the next plain call is plain.
#[test]
fn the_lane_carries_the_same_bytes() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let of = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap()
    };
    let ask = serde_json::json!({"op":"resolved_system","system":SOL,"tiles_only":true,"packed":true,"tiles":[
        {"body":of("Moon"),"face":3,"level":0,"x":0,"y":0},
        {"body":of("Europa"),"face":0,"level":0,"x":0,"y":0}
    ]})
    .to_string();
    let text: serde_json::Value = serde_json::from_str(&k.handle_json(&ask)).unwrap();
    let (laned, segs) = k.handle_lane(&ask);
    let mut laned: serde_json::Value = serde_json::from_str(&laned).unwrap();
    let (mut seen, mut used) = (0, std::collections::BTreeSet::new());
    for t in laned["tiles"].as_array_mut().unwrap() {
        for (key, v) in t["packed"].as_object_mut().unwrap() {
            let i = v["$lane"]
                .as_u64()
                .unwrap_or_else(|| panic!("{key} not on the lane")) as usize;
            let (_, width, signed) = crate::adopt::PACKED_CHANNELS
                .iter()
                .find(|c| c.0 == key)
                .unwrap();
            assert_eq!(v["type"], crate::lane::dtype(*width, *signed), "{key}");
            assert_eq!(segs[i].dtype, crate::lane::dtype(*width, *signed));
            assert!(used.insert(i), "segment {i} named twice");
            *v = crate::adopt::base64(&segs[i].bytes).into();
            seen += 1;
        }
    }
    assert_eq!(seen, segs.len());
    assert!(seen > 10, "{seen}");
    assert_eq!(laned, text);
    // Closed again: a plain call after a lane call is plain text.
    let again: serde_json::Value = serde_json::from_str(&k.handle_json(&ask)).unwrap();
    assert_eq!(again, text);
}

/// base-sol as it ships: measured air, temperature and water reach the
/// chain, which then gives the planets we know. Plates and a field on Earth;
/// a still lid and no field on Venus and Mars.
#[test]
fn sol_from_its_catalogue_alone() {
    let mut k = open_sol(&[]);
    let e = world(&mut k, "Earth");
    assert_eq!(e["t_surface_now_k"], 288.0, "{e}");
    assert_eq!(e["regime_now"], "mobile-lid", "{e}");
    assert_eq!(e["core"]["dynamo_now"], true, "{e}");
    let v = world(&mut k, "Venus");
    assert_eq!(v["t_surface_now_k"], 737.0, "{v}");
    assert_ne!(v["regime_now"], "mobile-lid", "{v}");
    assert_eq!(v["core"]["dynamo_now"], false, "{v}");
    let m = world(&mut k, "Mars");
    assert_eq!(m["t_surface_now_k"], 214.0, "{m}");
    assert_eq!(m["regime_now"], "stagnant-lid", "{m}");
    assert_eq!(m["core"]["dynamo_now"], false, "{m}");
}

/// Catalogued Sol reads the measured fields of its planets (`sse_field::solar_system`).
/// A catalogued system's spec is named by its address, so the match is on the address's
/// `sys:sol`, as the renderer's aurora does.
#[test]
fn catalogued_sol_reads_its_measured_fields() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op": "read_field", "system": SOL}),
    );
    assert_eq!(r["type"], "field_read", "{r}");
    let bodies = r["bodies"]
        .as_array()
        .or_else(|| r["worlds"].as_array())
        .expect("bodies");
    let earth = bodies.iter().find(|b| b["name"] == "Earth").expect("Earth");
    assert_eq!(earth["glance"]["field"], "measured", "{earth}");

    // AU3: with an ejection blowing past it, Earth's bubble shrinks and its
    // aurora brightens and spreads; no other world's answer changes, and
    // neither does Earth's once it has passed.
    let hit = |arrived_s: f64| {
        serde_json::json!({"op": "read_field", "system": SOL, "storms": [{
            "world": earth["address"], "speed_m_s": 1.5e6, "mass_kg": 1.6e13,
            "half_width_rad": 0.52, "arrived_s": arrived_s}]})
    };
    let s = send(&mut k, hit(3600.0));
    for (a, b) in bodies.iter().zip(s["bodies"].as_array().unwrap()) {
        if a["name"] != "Earth" {
            assert_eq!(a, b);
            continue;
        }
        assert!(b["storm"]["lasts_s"].as_f64().unwrap() > 20_000.0, "{b}");
        let of = |v: &serde_json::Value, k: &str| v["aurora"]["ovals"][0][k].clone();
        let n = |v: serde_json::Value| v.as_f64().unwrap();
        assert!(n(of(b, "power_w")) > 20.0 * n(of(a, "power_w")));
        assert!(n(of(b, "edges_deg")[0].clone()) < n(of(a, "edges_deg")[0].clone()) - 2.0);
        assert!(n(b["glance"]["bubble_m"].clone()) < n(a["glance"]["bubble_m"].clone()));
        assert!(n(of(b, "curtains")["share"].clone()) > n(of(a, "curtains")["share"].clone()));
    }
    assert_eq!(send(&mut k, hit(1e6)), r);
}

/// A measured planet's orbit set by hand (27 Dec 2026). Mars follows its
/// published series, so an edit was stored and never seen. Now each orbit
/// value set by hand ends the series on its date: before it Mars is where the
/// series has it, to the metre; from it on Mars keeps the values set, and the
/// rest of its orbit as the series had it that day; Undo (the old value put
/// back) gives the series back at every date.
#[test]
fn an_orbit_set_by_hand_takes_over_from_the_measured_one() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap();
    let mars = facts
        .iter()
        .find(|(_, f)| f["name"] == "Mars")
        .map(|(a, _)| a.clone())
        .unwrap();
    let year = 31_557_600_i64;
    let t = crate::clock::present_s() + 27 * year;
    let times = [t - year, t - 1, t, t + year];
    let later = t + 3600;
    let place_at = |k: &mut crate::Kernel, times: [i64; 4]| {
        let p = send(
            k,
            serde_json::json!({"op":"orbits_at","system":SOL,"at_s":times}),
        );
        p["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["address"] == mars.as_str())
            .unwrap()
            .clone()
    };
    let place = |k: &mut crate::Kernel| place_at(k, times);
    let r_of = |b: &serde_json::Value, i: usize| -> [f64; 3] {
        [0, 1, 2].map(|j| b["at"][i]["r_m"][j].as_f64().unwrap())
    };
    let gap = |a: [f64; 3], b: [f64; 3]| {
        let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        sse_core::math::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
    };
    let published = place(&mut k);
    assert_eq!(published["phase_source"], "measured");
    let au = sse_core::quantity::consts::AU;
    let set = |k: &mut crate::Kernel, field: &str, v: &serde_json::Value, at: i64| {
        let r = send(
            k,
            serde_json::json!({"op":"set_authored","edit":{"address":mars,"field":field,"value":v,"occurred_at_s":at}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    };
    for (field, v) in [
        ("orbit.semi_major_axis", serde_json::json!(1.8 * au)),
        ("orbit.eccentricity", serde_json::json!(0.4)),
        ("orbit.inclination", serde_json::json!(1.0)),
        ("orbit.ascending_node", serde_json::json!(3.0)),
        ("orbit.argument_of_periapsis", serde_json::json!(1.0)),
        ("orbit.mean_anomaly_at_epoch", serde_json::json!(1.0)),
    ] {
        let was = facts[&mars].get(field).cloned().unwrap_or_default();
        set(&mut k, field, &v, t);
        let by_hand = place(&mut k);
        for i in [0, 1] {
            assert_eq!(by_hand["at"][i], published["at"][i], "{field}, before");
        }
        assert!(
            gap(r_of(&by_hand, 2), r_of(&published, 2)) > 0.02 * au,
            "{field}: Mars is still where the series has it"
        );
        assert!(by_hand["at"][2]["motion"].is_null(), "{field}");
        set(&mut k, field, &was, t + 60);
        assert_eq!(place(&mut k), published, "{field}: Undo");
    }
    // What was not set carries on: a lean changed by a hair's breadth leaves
    // Mars on its way (its stated size and stretch are means, so within 1%).
    set(
        &mut k,
        "orbit.inclination",
        &serde_json::json!(0.032_28),
        later,
    );
    let from_later = [later - year, later - 1, later, later + year];
    let nudged = place_at(&mut k, from_later);
    assert!(nudged["at"][2]["motion"].is_null(), "{nudged}");
    assert!(gap(r_of(&nudged, 2), r_of(&published, 2)) < 0.02 * au);
    let past = |b: &serde_json::Value| b["at"][2]["past_closest_rad"].as_f64().unwrap();
    assert!((past(&nudged) - past(&published)).abs() < 0.03);
    // The dial's own edit: half way round is the farthest point.
    let n = sse_core::math::TAU / nudged["period_s"].as_f64().unwrap();
    let m0 = (sse_core::math::PI - n * later as f64).rem_euclid(sse_core::math::TAU);
    set(
        &mut k,
        "orbit.mean_anomaly_at_epoch",
        &serde_json::json!(m0),
        later,
    );
    let far = place_at(&mut k, from_later);
    // (A phase from the universe's beginning is good to about 1e-5.)
    assert!(
        (past(&far) - sse_core::math::PI).abs() < 1e-4,
        "{}",
        past(&far)
    );
    let r = gap(r_of(&far, 2), [0.0; 3]);
    let (a, e) = (
        facts[&mars]["orbit.semi_major_axis"].as_f64().unwrap(),
        facts[&mars]["orbit.eccentricity"].as_f64().unwrap(),
    );
    // (It goes round the barycentre of the Sun and the inner planets.)
    assert!((r / (a * (1.0 + e)) - 1.0).abs() < 1e-5, "{r}");
}

/// A world with no catalogued temperature (the Moon: NSSDCA prints only a
/// range) sits at its equilibrium temperature from its own Bond albedo.
#[test]
fn a_world_without_a_measured_mean_uses_its_own_albedo() {
    let mut k = open_sol(&[]);
    let e = world(&mut k, "Moon");
    let (teff, r_sun, a) = (5772.0_f64, 695_700e3_f64, 149.598e9_f64);
    let t_eq = teff * m::sqrt(r_sun / (2.0 * a)) * m::pow(1.0 - 0.11, 0.25);
    let t = e["t_surface_now_k"].as_f64().unwrap();
    assert!((t - t_eq).abs() < 0.01, "{t} against {t_eq}");
}

/// Facts typed over the catalogue win the same way.
#[test]
fn typed_air_and_temperature_win_over_estimates() {
    let mut k = open_sol(&[
        ("moon", "planet.surface_temperature", 250.0.into()),
        ("moon", "atmosphere.surface_pressure", 101_400.0.into()),
    ]);
    let e = world(&mut k, "Moon");
    assert_eq!(e["t_surface_now_k"], 250.0, "{e}");
}

/// A measurement belongs to the world it was made on: Mars moved to 1 AU by
/// the GM keeps its thin air's warming but answers to the brighter Sun.
#[test]
fn a_moved_world_keeps_its_air_but_not_its_old_temperature() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let mars = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Mars")
        .map(|(a, _)| a.clone())
        .unwrap();
    let au = sse_core::sheet::AU;
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":mars,"field":"orbit.semi_major_axis","value":au}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let m = world(&mut k, "Mars");
    let t = m["t_surface_now_k"].as_f64().unwrap();
    let expect = 214.0 * m::sqrt(227.956e9 / au);
    assert!((t - expect).abs() < 0.01, "{t} against {expect}");
    // Typed by the GM, a temperature stands as typed, wherever the world is.
    send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":mars,"field":"planet.surface_temperature","value":230.0}]}),
    );
    assert_eq!(world(&mut k, "Mars")["t_surface_now_k"], 230.0);
}

fn composition(k: &mut crate::Kernel, name: &str, level: &str) -> serde_json::Value {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    let a = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap();
    let c = send(
        k,
        serde_json::json!({"op":"read_composition","system":SOL,"body":a,"level":level}),
    );
    assert_eq!(c["type"], "composition_read", "{c}");
    c["bodies"][0].clone()
}

fn share(c: &serde_json::Value, id: &str) -> f64 {
    c["elements"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["id"] == id)
        .map(|e| e["mass_fraction"].as_f64().unwrap())
        .unwrap_or(0.0)
}

/// MP6: Earth's bulk from its catalogue alone, against McDonough and Sun
/// 1995 (table 4, bulk Earth: Fe 32.0, O 29.7, Si 16.1, Mg 15.4 wt%).
/// Rock's elements within 15%. Iron within 17%: the iron its core did not
/// take is in its rock (RF1), but its metal still carries CI's sulfur, which
/// Earth lost to volatility (MP14 brings that).
#[test]
fn earths_elements_from_its_catalogue() {
    let mut k = open_sol(&[]);
    let c = composition(&mut k, "Earth", "orbit");
    for (id, want, tol) in [
        ("o", 0.297, 0.15),
        ("si", 0.161, 0.15),
        ("mg", 0.154, 0.15),
        ("fe", 0.320, 0.17),
    ] {
        let got = share(&c, id);
        assert!(
            ((got - want) / want).abs() <= tol,
            "{id}: {got} against {want}"
        );
    }
    let total: f64 = c["elements"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["kg"].as_f64().unwrap())
        .sum();
    let mass = c["bulk"]["mass_kg"].as_f64().unwrap();
    assert!(
        (total - mass).abs() / mass < 0.01,
        "the elements make the body: {total} of {mass}"
    );
    assert_eq!(c["separation_strength"], 1.0, "{c}");
}

/// MP6: the same world at both levels. Every element's total at Orbit is
/// the sum over its reservoirs at Survey. Earth's core holds most of its
/// gold; its crust holds far more of its potassium than its share of the
/// rock; its sea holds hydrogen and its air nitrogen.
#[test]
fn orbit_totals_are_survey_reservoirs_summed() {
    let mut k = open_sol(&[]);
    let orbit = composition(&mut k, "Earth", "orbit");
    let survey = composition(&mut k, "Earth", "survey");
    let at = |c: &serde_json::Value, id: &str| -> serde_json::Value {
        c["elements"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["id"] == id)
            .cloned()
            .unwrap_or_else(|| panic!("no {id}"))
    };
    for e in orbit["elements"].as_array().unwrap() {
        let id = e["id"].as_str().unwrap();
        let kg = e["kg"].as_f64().unwrap();
        let r = &at(&survey, id)["reservoirs"];
        let sum: f64 = ["core_kg", "mantle_kg", "crust_kg", "sea_kg", "air_kg"]
            .iter()
            .map(|k| r[k].as_f64().unwrap())
            .sum();
        assert!(
            (sum - kg).abs() <= 1e-9 * kg.max(1e-30),
            "{id}: {sum} against {kg}"
        );
        assert!(e.get("reservoirs").is_none(), "Orbit gives totals only");
    }
    let au = at(&survey, "au");
    let share = au["reservoirs"]["core_kg"].as_f64().unwrap() / au["kg"].as_f64().unwrap();
    assert!(share > 0.9, "Earth's core holds most of its gold: {share}");
    let k40 = at(&survey, "k");
    let crust = k40["reservoirs"]["crust_kg"].as_f64().unwrap() / k40["kg"].as_f64().unwrap();
    let fc = survey["crust_fraction"].as_f64().unwrap();
    assert!(
        crust > 10.0 * fc,
        "potassium rises into the crust: {crust} with a crust of {fc}"
    );
    let w = at(&survey, "h");
    assert!(
        w["reservoirs"]["sea_kg"].as_f64().unwrap() > 0.0,
        "the sea holds hydrogen"
    );
    let n = at(&survey, "n");
    assert!(
        n["reservoirs"]["air_kg"].as_f64().unwrap() > 0.0,
        "the air holds nitrogen"
    );
}

/// A small world barely melted, so it barely separated: Ceres keeps its
/// metal through its rock. Park et al. 2016 find it only partly separated,
/// rock from volatiles (ice and salts); its metal is our own reading.
#[test]
fn small_worlds_barely_separate() {
    let mut k = open_sol(&[]);
    let c = composition(&mut k, "Ceres", "survey");
    let s = c["separation_strength"].as_f64().unwrap();
    assert!(s < 0.1, "{s}");
    let bad = send(
        &mut k,
        serde_json::json!({"op":"read_composition","system":SOL,"level":"site"}),
    );
    assert_eq!(bad["code"], "bad_level", "{bad}");
}

/// RF1: what a place holds, as a mining base would ask it. Icy worlds read
/// their water off their density; a world nothing says the water or carbon
/// of answers "not known", never zero; the gases of an air and a hidden
/// oxide of iron count; a small unmelted rock is within reach all through.
#[test]
fn inventories_say_what_is_there_and_what_is_not_known() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"read_inventory","system":SOL,
            "kinds":["h2o","c","ch4","n2","co2","fe","pt"]}),
    );
    assert_eq!(r["type"], "inventory_read", "{r}");
    let at = |name: &str, id: &str| -> serde_json::Value {
        let b = r["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["label"] == name)
            .unwrap_or_else(|| panic!("no {name}"));
        b["kinds"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == id)
            .cloned()
            .unwrap()
    };
    let per_kg = |name: &str, id: &str| at(name, id)["per_kg"].as_f64().unwrap_or(-1.0);
    for (name, lo, hi) in [
        ("Europa", 0.04, 0.10),
        ("Ceres", 0.15, 0.40),
        ("Ganymede", 0.20, 0.55),
        ("Callisto", 0.20, 0.55),
        ("Enceladus", 0.3, 0.9),
    ] {
        let w = per_kg(name, "h2o");
        assert!((lo..hi).contains(&w), "{name}'s water {w}");
    }
    for (name, id) in [
        ("Mercury", "h2o"),
        ("Moon", "h2o"),
        ("Moon", "c"),
        ("Europa", "c"),
    ] {
        let x = at(name, id);
        assert_eq!(x["known"], false, "{name} {x}");
        assert!(x["kg"].is_null() && x["note"].is_string(), "{name} {x}");
    }
    // Venus's carbon is known in its air alone: at least that much.
    let c = at("Venus", "c");
    assert_eq!(c["at_least"], true, "{c}");
    // Earth's air is 5.1e18 kg, three quarters nitrogen by mass.
    let n2 = at("Earth", "n2")["kg"].as_f64().unwrap();
    assert!((n2 / 3.9e18 - 1.0).abs() < 0.05, "Earth's nitrogen {n2}");
    // A giant's iron lies under its gas: no one digs it, and nobody says what
    // its air is made of beyond hydrogen and helium.
    let fe = at("Jupiter", "fe");
    assert_eq!(fe["out_of_reach"], true, "{fe}");
    assert_eq!(fe["kg"].as_f64(), Some(0.0), "{fe}");
    assert!(at("Earth", "fe")["out_of_reach"].is_null());
    assert_eq!(at("Jupiter", "ch4")["known"], false);
    assert!(at("Jupiter", "ch4")["out_of_reach"].is_null());
    assert!(at("Titan", "ch4")["kg"].as_f64().unwrap() > 1.0e17);
    assert!(at("Mars", "co2")["kg"].as_f64().unwrap() > 1.0e16);
}

/// RF2: where a ship can fill its tanks comes from what it burns, what it has
/// aboard to make it with, and what each world really holds.
#[test]
fn a_ship_refuels_where_a_world_holds_what_it_burns() {
    let mut k = open_sol(&[]);
    let mut ask =
        |ship: serde_json::Value| -> std::collections::BTreeMap<String, serde_json::Value> {
            let r = send(
                &mut k,
                serde_json::json!({"op":"read_inventory","system":SOL,"kinds":["h2o"],"ship":ship}),
            );
            assert_eq!(r["type"], "inventory_read", "{r:.300}");
            r["bodies"]
                .as_array()
                .unwrap()
                .iter()
                .map(|b| {
                    (
                        b["label"].as_str().unwrap().to_string(),
                        b["refuel"].clone(),
                    )
                })
                .collect()
        };
    let ship = |fuels: &[&str], can: &[&str]| {
        serde_json::json!({"name":"Test","accel_g":0.5,"exhaust_km_s":4.4,"wet_t":100.0,"dry_t":40.0,
            "propellant_t":10.0,"fuels":fuels,"refuel":can})
    };
    let says = |at: &std::collections::BTreeMap<String, serde_json::Value>, n: &str| {
        let f = &at[n];
        format!(
            "{}: {}",
            f["answer"].as_str().unwrap(),
            f["words"].as_str().unwrap()
        )
    };
    let ice = ask(ship(&["hydrogen-oxygen"], &["ice processor"]));
    for n in ["Europa", "Ceres", "Callisto", "Earth", "Enceladus"] {
        assert_eq!(says(&ice, n), "yes: ice or water to crack", "{n}");
    }
    assert_eq!(ice["Europa"]["most_kg"].as_f64(), Some(60_000.0));
    assert_eq!(
        says(&ice, "Moon"),
        "unknown: nothing says how much hydrogen or oxygen it has"
    );
    assert!(
        says(&ice, "Jupiter").starts_with("no"),
        "{}",
        says(&ice, "Jupiter")
    );
    // Helium-3 and deuterium: the giants alone, and only with a scoop.
    // and an exhaust fast enough to pay for carrying what it scoops (DV1).
    let slow = ask(ship(&["deuterium", "helium-3"], &["scoop"]));
    assert!(
        says(&slow, "Jupiter").starts_with("no: would spend more than it scoops"),
        "{}",
        says(&slow, "Jupiter")
    );
    let mut fast = ship(&["deuterium", "helium-3"], &["scoop"]);
    fast["exhaust_km_s"] = 300.0.into();
    let torch = ask(fast);
    for n in ["Jupiter", "Saturn", "Uranus", "Neptune"] {
        assert_eq!(says(&torch, n), "yes: a gas giant to skim", "{n}");
    }
    assert!(
        says(&torch, "Europa").starts_with("no"),
        "{}",
        says(&torch, "Europa")
    );
    let bare = ask(ship(&["deuterium", "helium-3"], &["docking"]));
    assert_eq!(says(&bare, "Jupiter"), "no: needs a scoop");
    // Methane from Titan's air and oxygen from its ice, taken together.
    let methane = ask(ship(&["methane-oxygen"], &["scoop", "ice processor"]));
    let titan = says(&methane, "Titan");
    assert!(
        titan.starts_with("yes")
            && titan.contains("air to scoop")
            && titan.contains("ice or water"),
        "{titan}"
    );
    assert!(says(&methane, "Earth").starts_with("yes"));
    // Mars: carbon dioxide, and the trace of water its air holds (its ice is not known).
    assert_eq!(
        says(&methane, "Mars"),
        "yes: air and water to make fuel from"
    );
    // Nothing natural is kerosene.
    let kerosene = ask(ship(&["kerosene-oxygen"], &["scoop", "ice processor"]));
    assert!(kerosene.values().all(|f| f["answer"] == "no"));
}

/// RF1: iron the core did not take is in the rock: much in Mars's (its
/// mantle holds 13.7 wt% FeO, Khan et al. 2022), none in Mercury's, little
/// in the Moon's, whose rock is too light to hold more.
#[test]
fn iron_the_core_left_is_in_the_rock() {
    let mut k = open_sol(&[]);
    let mut rock_iron = |n: &str| {
        let c = composition(&mut k, n, "survey");
        let fe = c["elements"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["id"] == "fe")
            .unwrap()["kg"]
            .as_f64()
            .unwrap();
        let metal = c["bulk"]["metal_kg"].as_f64().unwrap();
        // Iron's share of the metal, off Mercury: none of its iron is in rock.
        (fe, metal, c["bulk"]["rock_kg"].as_f64().unwrap())
    };
    let (fe, metal, _) = rock_iron("Mercury");
    let in_metal = fe / metal;
    let mut feo = |n: &str| {
        let (fe, metal, rock) = rock_iron(n);
        (fe - in_metal * metal) / rock * 1.2865
    };
    let (mars, moon, earth) = (feo("Mars"), feo("Moon"), feo("Earth"));
    assert!((0.11..0.19).contains(&mars), "Mars's rock FeO {mars}");
    assert!((0.03..0.13).contains(&moon), "the Moon's rock FeO {moon}");
    assert!((0.04..0.10).contains(&earth), "Earth's rock FeO {earth}");
}

/// RF1: ice in Mercury's shadowed polar craters is counted, and the platinum
/// metals in its impact melts.
#[test]
fn shadowed_ice_and_impact_platinum_are_counted() {
    let mut k = open_sol(&[]);
    for name in ["Mercury", "Moon"] {
        let body = composition(&mut k, name, "orbit")["address"].clone();
        let s = send(
            &mut k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":body,"limit":0}),
        );
        let h = &s["survey"]["holdings"];
        let held = |kind: &str, id: &str| {
            h["kinds"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|x| x["kind"] == kind)
                .flat_map(|x| x["elements"].as_array().unwrap())
                .find(|e| e["id"] == id)
                .map_or(0.0, |e| e["kg"].as_f64().unwrap())
        };
        assert!(held("ice-shadowed", "h2o") > 1.0e9, "{name} {s:.400}");
        assert!(held("nickel-impact", "pt") > 0.0 && held("nickel-impact", "ir") > 0.0);
    }
}

/// MP8: Earth's deposits hold real kilograms drawn from its crust. The ore
/// share is calibrated so that its arc copper is Kesler and Wilkinson 2008's
/// porphyry copper (about 1.7e11 t, at all crustal depths); every element's deposits
/// and the rest add up to the crust `read_composition` gives at Survey.
#[test]
fn earths_deposits_hold_its_porphyry_copper() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let earth = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Earth")
        .map(|(a, _)| a.clone())
        .unwrap();
    let s = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":earth,"limit":0}),
    );
    assert_eq!(s["type"], "surface_surveyed", "{s}");
    let h = &s["survey"]["holdings"];
    let kind = |k: &str| {
        h["kinds"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["kind"] == k)
            .cloned()
            .unwrap()
    };
    let held = |x: &serde_json::Value, id: &str| {
        x["elements"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["id"] == id)
            .map(|e| e["kg"].as_f64().unwrap())
            .unwrap_or(0.0)
    };
    let arc = kind("copper-arc");
    // RF1: the arc's provinces are places with a latitude, and add up to it.
    let places: Vec<&serde_json::Value> = h["places"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|p| p["kind"] == "copper-arc")
        .collect();
    let sum: f64 = places
        .iter()
        .map(|p| p["elements"][0]["kg"].as_f64().unwrap())
        .sum();
    assert!(places.len() > 1 && places.iter().all(|p| p["lat_deg"].is_f64()));
    assert!((sum / held(&arc, "cu") - 1.0).abs() < 1e-9, "{sum}");
    let cu = held(&arc, "cu");
    // Kesler and Wilkinson 2008: about 1.7e11 t (1.7e14 kg). Within 35%:
    // with Earth's measured core share (32.5%, SOL4) the mantle, and so the
    // arc's copper, is a touch smaller than with the old 32% stand-in.
    assert!((cu / 1.7e14 - 1.0).abs() < 0.35, "arc copper {cu:.3e} kg");
    assert!(held(&kind("gold-orogenic"), "au") > 0.0, "{h}");
    let c = composition(&mut k, "Earth", "survey");
    for x in h["crust"].as_array().unwrap() {
        let id = x["id"].as_str().unwrap();
        let crust = x["crust_kg"].as_f64().unwrap();
        let (a, b) = (
            x["in_deposits_kg"].as_f64().unwrap(),
            x["disseminated_kg"].as_f64().unwrap(),
        );
        assert!(a >= 0.0 && b >= 0.0, "{x}");
        assert!(((a + b) - crust).abs() <= 1e-9 * crust, "{x}");
        let want = c["elements"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["id"] == id)
            .map(|e| e["reservoirs"]["crust_kg"].as_f64().unwrap())
            .unwrap();
        assert!(
            (want - crust).abs() <= 1e-9 * want,
            "{id}: {want} against {crust}"
        );
    }
}

/// TG11 (MP8b): resource inventories read off the makeup, with no dice. Two
/// asteroids added beside Sol from makeup facts: a metal-rich one holds more
/// iron per kilogram than a carbonaceous one. A pack's kind for an element
/// nobody wrote a block for (iridium) gets an inventory; a made good gets
/// none; an undeclared element id works on its own.
#[test]
fn inventories_follow_the_makeup() {
    let pack = serde_json::json!({
        "format": "sse.pack/2", "id": "test.resources", "version": "0.1.0",
        "kind": ["universe"], "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {"resources": {"kinds": [
            {"id": "iron", "name": "Iron", "matter": "fe", "reach": "whole"},
            {"id": "iridium", "name": "Iridium", "matter": "ir"},
            {"id": "water-ice", "name": "Water ice", "matter": "h2o", "reach": "whole"},
            {"id": "packaged-food", "name": "Packaged food"}
        ]}}}
    });
    let mut k = open_sol_with(&[pack], &[]);
    let rock = |n: u32, name: &str, makeup: [f64; 4]| {
        let a = format!("{SOL}/body:{n}");
        let mut e = vec![
            serde_json::json!({"address":a,"field":"name","value":name}),
            serde_json::json!({"address":a,"field":"body.mass","value":2.0e19}),
            serde_json::json!({"address":a,"field":"body.radius","value":1.2e5}),
            serde_json::json!({"address":a,"field":"orbit.semi_major_axis","value":4.2e11}),
            serde_json::json!({"address":a,"field":"orbit.host","value":format!("{SOL}/star:sun")}),
        ];
        for (f, v) in ["makeup.metal", "makeup.rock", "makeup.carbon", "makeup.ice"]
            .iter()
            .zip(makeup)
        {
            e.push(serde_json::json!({"address":a,"field":f,"value":v}));
        }
        (a, e)
    };
    let (metal_a, mut edits) = rock(40, "Metal rock", [0.7, 0.3, 0.0, 0.0]);
    let (carb_a, more) = rock(41, "Carbon rock", [0.05, 0.6, 0.05, 0.3]);
    edits.extend(more);
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "evidence":"authored","source":"test","edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let inv = |k: &mut crate::Kernel, body: &str, kinds: serde_json::Value| {
        let r = send(
            k,
            serde_json::json!({"op":"read_inventory","system":SOL,"body":body,"kinds":kinds}),
        );
        assert_eq!(r["type"], "inventory_read", "{r}");
        r["bodies"][0].clone()
    };
    let of = |b: &serde_json::Value, id: &str| {
        b["kinds"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == id)
            .cloned()
            .unwrap()
    };
    let all = serde_json::json!(["iron", "iridium", "water-ice", "packaged-food", "ni"]);
    let m = inv(&mut k, &metal_a, all.clone());
    let c = inv(&mut k, &carb_a, all.clone());
    let fe = |b: &serde_json::Value| of(b, "iron")["per_kg"].as_f64().unwrap();
    assert!(
        fe(&m) > 3.0 * fe(&c),
        "iron per kg {} against {}",
        fe(&m),
        fe(&c)
    );
    assert!(of(&m, "iridium")["kg"].as_f64().unwrap() > 0.0, "{m}");
    assert!(
        of(&c, "water-ice")["kg"].as_f64().unwrap() > of(&m, "water-ice")["kg"].as_f64().unwrap()
    );
    assert_eq!(of(&m, "packaged-food")["kg"].as_f64().unwrap(), 0.0);
    assert!(of(&m, "packaged-food")["note"].is_string());
    assert!(
        of(&m, "ni")["kg"].as_f64().unwrap() > 0.0,
        "an undeclared element id is a kind"
    );
    // RF1: a rock this small never melted, so a crust's depth of it holds the
    // same mix as the whole.
    let ir = of(&m, "iridium")["per_kg"].as_f64().unwrap();
    let whole = inv(&mut k, &metal_a, serde_json::json!(["iron"]));
    assert!(fe(&whole) > 0.0 && ir > 1.0e-7, "iridium within reach {ir}");
    assert_eq!(m["source"], "the body's makeup facts");
    // No dice: the same read gives the same amounts.
    assert_eq!(inv(&mut k, &metal_a, all), m);
    // Every declared kind when none is named; an unknown kind is refused.
    let r = send(
        &mut k,
        serde_json::json!({"op":"read_inventory","system":SOL,"body":metal_a}),
    );
    assert_eq!(r["bodies"][0]["kinds"].as_array().unwrap().len(), 4, "{r}");
    let r = send(
        &mut k,
        serde_json::json!({"op":"read_inventory","system":SOL,"kinds":["unobtainium"]}),
    );
    assert_eq!(r["code"], "unknown_resource", "{r}");
}

/// X3j (record-logic design 2.4): a resource moves only by `transfer`, which
/// conserves it. Mining a rock raises its `extracted` and the ship's `stock`;
/// what a place holds is natural - extracted + stock; a place cannot give
/// more than it holds, and a made good cannot appear from nothing.
#[test]
fn transfers_conserve_and_mining_draws_down_a_rock() {
    let pack = serde_json::json!({
        "format": "sse.pack/2", "id": "test.mining", "version": "0.1.0",
        "kind": ["universe"], "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {"resources": {"kinds": [
            {"id": "iron", "name": "Iron", "matter": "fe", "reach": "crust"},
            {"id": "packaged-food", "name": "Packaged food"}
        ]}}}
    });
    let mut k = open_sol_with(&[pack], &[]);
    let rock = format!("{SOL}/body:40");
    let mut edits = vec![];
    for (f, v) in [
        ("name", serde_json::json!("Metal rock")),
        ("body.mass", 2.0e19.into()),
        ("body.radius", 1.2e5.into()),
        ("orbit.semi_major_axis", 4.2e11.into()),
        ("orbit.host", format!("{SOL}/star:sun").into()),
        ("makeup.metal", 0.7.into()),
        ("makeup.rock", 0.3.into()),
        ("makeup.carbon", 0.0.into()),
        ("makeup.ice", 0.0.into()),
    ] {
        edits.push(serde_json::json!({"address": rock, "field": f, "value": v}));
    }
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
        "evidence":"authored","source":"test","edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let ship = format!("{SOL}/ship:7");
    let station = format!("{SOL}/station:2");
    let iron = |k: &mut crate::Kernel| {
        let r = send(
            k,
            serde_json::json!({"op":"read_inventory","system":SOL,"body":rock,"kinds":["iron"]}),
        );
        assert_eq!(r["type"], "inventory_read", "{r}");
        r["bodies"][0]["kinds"][0].clone()
    };
    let before = iron(&mut k);
    let natural = before["kg"].as_f64().unwrap();
    assert!(natural > 1e15, "{before}");
    assert_eq!(before["held_kg"].as_f64().unwrap(), natural);
    assert_eq!(before["extracted_kg"].as_f64().unwrap(), 0.0);
    let move_ = |k: &mut crate::Kernel, from: &str, to: &str, kind: &str, kg: f64, at_s: i64| {
        send(
            k,
            serde_json::json!({"op":"transfer","kind":kind,"from":from,"to":to,"kg":kg,"at_s":at_s}),
        )
    };
    // Mine 5 kt into the ship.
    let r = move_(&mut k, &rock, &ship, "iron", 5.0e6, 100);
    assert_eq!(r["type"], "transferred", "{r}");
    assert_eq!(r["from"]["extracted_kg"].as_f64().unwrap(), 5.0e6, "{r}");
    assert_eq!(r["to"]["stock_kg"].as_f64().unwrap(), 5.0e6, "{r}");
    assert_eq!(
        r["to"]["natural_kg"].as_f64().unwrap(),
        0.0,
        "a ship holds only stock"
    );
    let after = iron(&mut k);
    assert_eq!(after["extracted_kg"].as_f64().unwrap(), 5.0e6, "{after}");
    assert_eq!(after["held_kg"].as_f64().unwrap(), natural - 5.0e6);
    // Earlier reads are unchanged: the record is dated.
    let r = send(
        &mut k,
        serde_json::json!({"op":"read_inventory","system":SOL,"body":rock,"kinds":["iron"],"at_s":50}),
    );
    assert_eq!(
        r["bodies"][0]["kinds"][0]["held_kg"].as_f64().unwrap(),
        natural,
        "{r}"
    );
    // Unload 2 kt at the station; the ship cannot give more than it holds.
    let r = move_(&mut k, &ship, &station, "iron", 2.0e6, 200);
    assert_eq!(r["from"]["held_kg"].as_f64().unwrap(), 3.0e6, "{r}");
    assert_eq!(r["to"]["held_kg"].as_f64().unwrap(), 2.0e6, "{r}");
    let r = move_(&mut k, &ship, &station, "iron", 3.5e6, 300);
    assert_eq!(r["code"], "not_enough", "{r}");
    // Putting ore back on the rock adds stock there, so the books still balance.
    let r = move_(&mut k, &ship, &rock, "iron", 1.0e6, 400);
    assert_eq!(r["to"]["stock_kg"].as_f64().unwrap(), 1.0e6, "{r}");
    assert_eq!(r["to"]["held_kg"].as_f64().unwrap(), natural - 4.0e6, "{r}");
    // Nothing from nothing: food nobody has stocked cannot be moved.
    let r = move_(&mut k, &station, &ship, "packaged-food", 1.0, 500);
    assert_eq!(r["code"], "not_enough", "{r}");
    // The GM stocks it by hand (a kept value), then it moves.
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_kept","address":station,"kind":"resource.packaged-food.stock","value":800.0,"at_s":600}),
    );
    assert_eq!(r["type"], "kept_set", "{r}");
    let r = move_(&mut k, &station, &ship, "packaged-food", 300.0, 700);
    assert_eq!(r["to"]["held_kg"].as_f64().unwrap(), 300.0, "{r}");
    assert_eq!(r["from"]["held_kg"].as_f64().unwrap(), 500.0, "{r}");
    // Bad asks are refused in words.
    assert_eq!(
        move_(&mut k, &ship, &ship, "iron", 1.0, 800)["code"],
        "bad_address"
    );
    assert_eq!(
        move_(&mut k, &ship, &station, "iron", -1.0, 800)["code"],
        "bad_value"
    );
    assert_eq!(
        move_(&mut k, &ship, &station, "unobtainium", 1.0, 800)["code"],
        "unknown_resource"
    );
}

/// X3k (TG8 part 2): the base resources pack's labels read off held
/// amounts on Sol: the four giants carry hydrogen and helium-3 to skim,
/// Earth has water at the surface and Venus none, and an authored iron rock
/// is metal-rich where Earth is not. (The catalogue planets all read the
/// same iron share today, about 23%, so Mercury is not yet metal-rich: the
/// composition stand-in, not the label.)
#[test]
fn resource_labels_read_off_sol() {
    let pack: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(
            std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../../packs/base-resources/pack.json"),
        )
        .unwrap(),
    )
    .unwrap();
    let mut k = open_sol_with(&[pack], &[]);
    let rock = format!("{SOL}/body:40");
    let mut edits = vec![];
    for (f, v) in [
        ("name", serde_json::json!("Iron rock")),
        ("body.mass", 2.0e19.into()),
        ("body.radius", 1.2e5.into()),
        ("orbit.semi_major_axis", 4.2e11.into()),
        ("orbit.host", format!("{SOL}/star:sun").into()),
        ("makeup.metal", 0.8.into()),
        ("makeup.rock", 0.2.into()),
        ("makeup.carbon", 0.0.into()),
        ("makeup.ice", 0.0.into()),
    ] {
        edits.push(serde_json::json!({"address": rock, "field": f, "value": v}));
    }
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
        "evidence":"authored","source":"test","edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let r = send(
        &mut k,
        serde_json::json!({"op":"read_inventory","system":SOL}),
    );
    assert_eq!(r["type"], "inventory_read", "{r}");
    let labels_at = |a: &str| -> Vec<String> {
        r["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["body"] == a)
            .map(|b| {
                b["labels"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|t| t.as_str().unwrap().to_string())
                    .collect()
            })
            .unwrap_or_default()
    };
    let labels = |id: &str| labels_at(&format!("{SOL}/body:{id}"));
    assert!(
        labels_at(&rock).contains(&"resource.metal-rich".to_string()),
        "{:?}",
        labels_at(&rock)
    );
    assert!(
        !labels("earth").contains(&"resource.metal-rich".to_string()),
        "Earth {:?}",
        labels("earth")
    );
    assert!(
        labels("earth").contains(&"resource.water".to_string()),
        "Earth {:?}",
        labels("earth")
    );
    assert!(
        !labels("venus").contains(&"resource.water".to_string()),
        "Venus {:?}",
        labels("venus")
    );
    for n in ["jupiter", "saturn", "uranus", "neptune"] {
        let l = labels(n);
        assert!(
            l.contains(&"resource.hydrogen".to_string()),
            "giant {n} {l:?}"
        );
        assert!(
            l.contains(&"resource.helium-3".to_string()),
            "giant {n} {l:?}"
        );
    }
    for n in ["mercury", "venus", "earth", "mars"] {
        assert!(
            !labels(n).contains(&"resource.helium-3".to_string()),
            "rocky {n}"
        );
    }
}

/// X3k: `mine` moves ore at the ship's own rate, capped by what is left;
/// the rock's label goes when it is mined out, by itself.
#[test]
fn mining_out_a_rock_takes_its_label() {
    let pack = serde_json::json!({
        "format": "sse.pack/2", "id": "test.mine", "version": "0.1.0",
        "kind": ["universe"], "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {
        "quantity_kinds": [{"id": "resource.ice.held", "dim": [0, 1, 0, 0, 0, 0, 0], "range": null,
                            "description": "ice held"}],
        "flows": [{"format": "sse.flow/1", "id": "test.mine.tags", "version": "0.1.0", "hook": "test.tags",
            "starts": [{"at": "resources.counted"}],
            "inputs": [{"name": "ice", "kind": "resource.ice.held"}],
            "nodes": [{"id": "icy", "atom": "tag.add", "params": {"above": 1.0},
                       "config": {"tag": "test.icy", "unit": "kg"}}],
            "wires": [{"from": "in.ice", "to": "icy.value"}]}],
        "other": {
            "resources": {"kinds": [
                {"id": "ice", "name": "Ice", "matter": "h2o", "reach": "whole"}
            ]},
            "tags": {"groups": [{"id": "test", "label": "Test", "applies_to": ["body"]}],
                     "tags": [{"id": "test.icy", "label": "icy", "group": "test", "source": "derived"}]}
        }}
    });
    let mut k = open_sol_with(&[pack], &[]);
    let rock = format!("{SOL}/body:41");
    let ship = format!("{SOL}/ship:3");
    let mut edits = vec![];
    for (f, v) in [
        ("name", serde_json::json!("Ice rock")),
        ("body.mass", 1.0e12.into()),
        ("body.radius", 700.0.into()),
        ("orbit.semi_major_axis", 4.2e11.into()),
        ("orbit.host", format!("{SOL}/star:sun").into()),
        ("makeup.metal", 0.05.into()),
        ("makeup.rock", 0.45.into()),
        ("makeup.carbon", 0.0.into()),
        ("makeup.ice", 0.5.into()),
    ] {
        edits.push(serde_json::json!({"address": rock, "field": f, "value": v}));
    }
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
        "evidence":"authored","source":"test","edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let read = |k: &mut crate::Kernel, at_s: i64| {
        let r = send(
            k,
            serde_json::json!({"op":"read_inventory","system":SOL,"body":rock,"at_s":at_s}),
        );
        assert_eq!(r["type"], "inventory_read", "{r}");
        r["bodies"][0].clone()
    };
    let b = read(&mut k, 10);
    let held = b["kinds"][0]["held_kg"].as_f64().unwrap();
    assert!(held > 0.0, "{b}");
    assert_eq!(b["labels"], serde_json::json!(["test.icy"]), "{b}");
    // No rate, no mining.
    let r = send(
        &mut k,
        serde_json::json!({"op":"mine","ship":ship,"body":rock,"kind":"ice","hours":1.0,"at_s":20}),
    );
    assert_eq!(r["code"], "no_mining_rate", "{r}");
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,"evidence":"authored","source":"test",
        "edits":[{"address": ship, "field": "mining.rate", "value": held / 4.0 / 3600.0}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    // One hour takes a quarter; the label stays.
    let r = send(
        &mut k,
        serde_json::json!({"op":"mine","ship":ship,"body":rock,"kind":"ice","hours":1.0,"at_s":3600}),
    );
    assert_eq!(r["type"], "transferred", "{r}");
    assert!(
        (r["kg"].as_f64().unwrap() - held / 4.0).abs() <= held * 1e-12,
        "{r}"
    );
    assert_eq!(
        read(&mut k, 3600)["labels"],
        serde_json::json!(["test.icy"])
    );
    // Ten more hours take only what is left, and the label goes.
    let r = send(
        &mut k,
        serde_json::json!({"op":"mine","ship":ship,"body":rock,"kind":"ice","hours":10.0,"at_s":7200}),
    );
    assert_eq!(r["type"], "transferred", "{r}");
    assert_eq!(r["from"]["held_kg"].as_f64().unwrap(), 0.0, "{r}");
    assert!(
        (r["to"]["held_kg"].as_f64().unwrap() - held).abs() <= held * 1e-12,
        "{r}"
    );
    let b = read(&mut k, 7200);
    assert_eq!(b["labels"], serde_json::json!([]), "{b}");
    // Every reader of tags says the same, at each date.
    for (at_s, on) in [(10, true), (7200, false)] {
        let t = send(&mut k, serde_json::json!({"op": "tags_in", "at_s": at_s}));
        let said = t["tags"]["things"][&rock]["on"].to_string();
        assert_eq!(said.contains("test.icy"), on, "{at_s} {said}");
    }
    // Earlier, it still had it; and an empty rock cannot be mined again.
    assert_eq!(read(&mut k, 10)["labels"], serde_json::json!(["test.icy"]));
    let r = send(
        &mut k,
        serde_json::json!({"op":"mine","ship":ship,"body":rock,"kind":"ice","hours":1.0,"at_s":9000}),
    );
    assert_eq!(r["code"], "not_enough", "{r}");
}

/// MP8c: a giant is mostly an envelope of hydrogen and helium, at the birth
/// cloud's shares, around the mass-metallicity relation's heavy elements
/// (Thorngren et al. 2016): Jupiter about 14% heavy, Neptune far more.
/// Hydrogen and helium-3 skim from Jupiter's envelope; Earth has none.
#[test]
fn giants_are_mostly_envelope() {
    let pack = serde_json::json!({
        "format": "sse.pack/2", "id": "test.gas", "version": "0.1.0",
        "kind": ["universe"], "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {"resources": {"kinds": [
            {"id": "hydrogen", "matter": "h", "reach": "envelope"},
            {"id": "helium-3", "matter": "he3", "reach": "envelope"}
        ]}}}
    });
    let mut k = open_sol_with(&[pack], &[]);
    let jup = composition(&mut k, "Jupiter", "survey");
    let nep = composition(&mut k, "Neptune", "survey");
    let heavy = |c: &serde_json::Value| 1.0 - share(c, "h") - share(c, "he");
    let (hj, hn) = (heavy(&jup), heavy(&nep));
    assert!(hj > 0.08 && hj < 0.25, "Jupiter heavy share {hj}");
    assert!(hn > 2.0 * hj, "Neptune {hn} against Jupiter {hj}");
    // Hydrogen about 0.71 to helium's 0.27 by mass in the envelope.
    let ratio = share(&jup, "h") / share(&jup, "he");
    assert!(ratio > 2.2 && ratio < 3.2, "H/He {ratio}");
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let addr = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap()
    };
    let inv = |k: &mut crate::Kernel, name: &str| {
        let r = send(
            k,
            serde_json::json!({"op":"read_inventory","system":SOL,"body":addr(name)}),
        );
        assert_eq!(r["type"], "inventory_read", "{r}");
        let kinds = r["bodies"][0]["kinds"].clone();
        let get = |id: &str| {
            kinds
                .as_array()
                .unwrap()
                .iter()
                .find(|x| x["id"] == id)
                .cloned()
                .unwrap()
        };
        (get("hydrogen"), get("helium-3"))
    };
    let (jh, j3) = inv(&mut k, "Jupiter");
    let (eh, _) = inv(&mut k, "Earth");
    assert!(jh["kg"].as_f64().unwrap() > 1.0e26, "{jh}");
    assert_eq!(eh["kg"].as_f64().unwrap(), 0.0, "{eh}");
    // Helium-3: the envelope's helium at the birth cloud's isotope share
    // (Lodders 2021: 1.66e-4 of helium atoms), by mass.
    let he = share(&jup, "he") * jup["bulk"]["mass_kg"].as_f64().unwrap();
    let he3 = j3["kg"].as_f64().unwrap();
    let want = he * 1.66e-4 * 3.016 / 4.0026;
    assert!(
        (he3 / want - 1.0).abs() < 0.02,
        "helium-3 {he3:.3e} against {want:.3e}"
    );
}

/// `reference_tiles`: Mars, the Moon and the rest show their own faces
/// without a campaign, the campaign is left as it was, and an unknown id
/// says which bodies there are.
#[test]
fn reference_bodies_have_surfaces_without_a_campaign() {
    let mut k = open_sol(&[]);
    let before = send(&mut k, serde_json::json!({"op":"state_hash"}));
    let tiles: Vec<_> = (0..6)
        .map(|face| serde_json::json!({"face":face,"level":0,"x":0,"y":0}))
        .collect();
    for id in ["mercury", "venus", "moon", "mars"] {
        let r = send(
            &mut k,
            serde_json::json!({"op":"reference_tiles","body":id,"tiles":tiles}),
        );
        assert_eq!(r["type"], "reference_tiles", "{r}");
        assert_eq!(r["tiles"].as_array().unwrap().len(), 6, "{id}: {r}");
        assert!(
            r["address"]
                .as_str()
                .unwrap()
                .starts_with("u:reference/sys:sol/"),
            "{r}"
        );
    }
    let moon = send(
        &mut k,
        serde_json::json!({"op":"reference_tiles","body":"moon","tiles":tiles}),
    );
    assert_eq!(moon["address"], "u:reference/sys:sol/body:earth/body:moon");
    // The same tiles as the opened Solar System's own Mars.
    let mars = send(
        &mut k,
        serde_json::json!({"op":"reference_tiles","body":"mars","tiles":tiles}),
    );
    assert_eq!(send(&mut k, serde_json::json!({"op":"state_hash"})), before);
    // With no campaign open at all, it still answers.
    let mut bare = crate::Kernel::new();
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let sheet: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-reference/pack.json")).unwrap(),
    )
    .unwrap();
    send(
        &mut bare,
        serde_json::json!({"op":"load_stack","packs":[sheet, packs["base-physics"].clone()]}),
    );
    let r = send(
        &mut bare,
        serde_json::json!({"op":"reference_tiles","body":"venus","tiles":tiles}),
    );
    assert_eq!(r["tiles"].as_array().unwrap().len(), 6, "{r}");
    // The reference Mars is one world, whatever campaign is open (its own
    // seed, not the campaign's).
    let m2 = send(
        &mut bare,
        serde_json::json!({"op":"reference_tiles","body":"mars","tiles":tiles}),
    );
    assert_eq!(m2["tiles"], mars["tiles"]);
    let r = send(
        &mut bare,
        serde_json::json!({"op":"reference_tiles","body":"vulcan","tiles":tiles}),
    );
    assert_eq!(r["code"], "no_reference_body", "{r}");
    assert!(r["message"].as_str().unwrap().contains("mars"), "{r}");
}

/// Every Solar System world publishes its moment of inertia factor: the
/// rocky ones from core and mantle, the giants as polytropes less a core.
#[test]
fn worlds_publish_their_moment_of_inertia_factor() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let c = |name: &str| -> f64 {
        r["facts"]
            .as_object()
            .unwrap()
            .values()
            .find(|f| f["name"] == name)
            .and_then(|f| f["body.moment_of_inertia_factor"].as_f64())
            .unwrap_or_else(|| panic!("no C for {name}"))
    };
    let (earth, mars, jupiter, saturn) = (c("Earth"), c("Mars"), c("Jupiter"), c("Saturn"));
    assert!(earth > 0.3 && earth < 0.37, "Earth {earth}");
    assert!(mars > 0.3 && mars < 0.4, "Mars {mars}");
    assert!(jupiter > 0.22 && jupiter < 0.27, "Jupiter {jupiter}");
    assert!(saturn > 0.19 && saturn < jupiter, "Saturn {saturn}");
    eprintln!("C: Earth {earth:.4} Mars {mars:.4} Moon {:.4} Jupiter {jupiter:.4} Saturn {saturn:.4} Uranus {:.4}", c("Moon"), c("Uranus"));
}

/// A catalogued world's measured temperature is today's: its time-lapse
/// follows the young Sun's fainter light back (the faint young Sun), and
/// the frames no longer say the history waits.
#[test]
fn catalogued_earth_feels_the_faint_young_sun() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"surface_frames","system":SOL,"body":"u:home/sys:sol/body:earth"}),
    );
    assert_eq!(r["type"], "frames_made");
    let frames = r["frames"]["frames"]["frames"].as_array().expect("frames");
    let mean = |f: &serde_json::Value| {
        let t = f["temp_k"].as_array().unwrap();
        t.iter().map(|x| x.as_f64().unwrap()).sum::<f64>() / t.len() as f64
    };
    let (first, last) = (mean(&frames[0]), mean(frames.last().unwrap()));
    assert!(
        first < last - 10.0,
        "young Earth {first:.1} K, today {last:.1} K"
    );
    let pending = r.to_string();
    assert!(!pending.contains("this world's climate is a fixed value"));
}

/// MF2 part 2: the giants make their fields in their metallic hydrogen.
/// Jupiter's equatorial field is about 420 μT (Connerney et al. 2018) and
/// Saturn's about 21 μT; the ice giants are weaker still. Within a factor
/// of a few, as the scaling law promises.
#[test]
fn giants_make_their_fields_in_their_deep_hydrogen() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let fact = |name: &str, key: &str| -> f64 {
        r["facts"]
            .as_object()
            .unwrap()
            .values()
            .find(|f| f["name"] == name)
            .and_then(|f| f[key].as_f64())
            .unwrap_or_else(|| panic!("no {key} for {name}"))
    };
    for n in ["Jupiter", "Saturn", "Uranus", "Neptune"] {
        eprintln!(
            "MF2 {n}: B_eq {:.1} μT, moment {:.2e}, top {:.2} R, Rm {:.2e}, flow {:.2e}",
            fact(n, "body.surface_magnetic_field") * 1e6,
            fact(n, "body.magnetic_moment"),
            fact(n, "interior.dynamo_radius") / fact(n, "body.radius"),
            fact(n, "interior.magnetic_reynolds"),
            fact(n, "interior.dynamo_flow_speed"),
        );
    }
    let bj = fact("Jupiter", "body.surface_magnetic_field") * 1e6;
    assert!((140.0..1300.0).contains(&bj), "Jupiter {bj} μT");
    let bs = fact("Saturn", "body.surface_magnetic_field") * 1e6;
    assert!(bs > 3.0 && bs < bj, "Saturn {bs} μT");
    let top = fact("Jupiter", "interior.dynamo_radius") / fact("Jupiter", "body.radius");
    assert!(
        (0.7..0.95).contains(&top),
        "Jupiter's dynamo top at {top} R"
    );
    // MF3 part 1: every magnetised world has a drawn tilt, marked drawn; a
    // world with no field has none.
    for f in r["facts"].as_object().unwrap().values() {
        let on = f["body.magnetic_moment"].as_f64().is_some_and(|x| x > 0.0);
        if on {
            let tilt = f["field.tilt"].as_f64().unwrap();
            assert!((0.0..=90.0).contains(&tilt.to_degrees()), "{tilt}");
            assert_eq!(f["field.tilt_grade"], "drawn");
        } else {
            assert!(f.get("field.tilt").is_none(), "{f}");
        }
    }
    let again = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    assert_eq!(again["facts"], r["facts"]);
}

/// SOL4: catalogued rocky worlds bring their measured interiors. Mercury is
/// metal-rich (its core is about 70% of its mass), the Moon nearly
/// coreless, and the measured moment of inertia factors win over the
/// two-layer estimate.
#[test]
fn catalogued_worlds_bring_their_measured_interiors() {
    let mut k = open_sol(&[]);
    let fe = |k: &mut crate::Kernel, n: &str| share(&composition(k, n, "orbit"), "fe");
    let (mercury, earth, moon, mars) = (
        fe(&mut k, "Mercury"),
        fe(&mut k, "Earth"),
        fe(&mut k, "Moon"),
        fe(&mut k, "Mars"),
    );
    // Mercury's bulk is about 60 to 70% iron; the core alloy's light
    // elements (CI's sulfur, MP14) hold it near half here, against Earth's 0.3.
    assert!(mercury > 0.45, "Mercury's iron {mercury}");
    assert!(moon < 0.15, "the Moon's iron {moon}");
    assert!(
        mercury > earth && earth > mars && mars > moon,
        "{mercury} {earth} {mars} {moon}"
    );
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let c = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .values()
            .find(|f| f["name"] == name)
            .and_then(|f| f["body.moment_of_inertia_factor"].as_f64())
            .unwrap()
    };
    assert_eq!(c("Earth"), 0.3307);
    assert_eq!(c("Moon"), 0.3932);
}

/// SOL5: a catalogued world's climate breathes its measured air, not the
/// default mix (Mars and Venus are mostly CO2, with no free oxygen).
#[test]
fn catalogued_worlds_breathe_their_measured_air() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    for name in ["Mars", "Venus", "Earth"] {
        let addr = r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap();
        let s = send(
            &mut k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":addr,"limit":0}),
        );
        assert_eq!(s["type"], "surface_surveyed", "{s}");
        let assumed = &s["survey"]["climate"]["assumed"];
        assert!(assumed.is_array(), "{name}: no climate in {s}");
        let assumed = assumed.to_string();
        assert!(
            !assumed.contains("default mix"),
            "{name} climate assumed {assumed}"
        );
    }
    let mars = r["facts"]
        .as_object()
        .unwrap()
        .values()
        .find(|f| f["name"] == "Mars")
        .unwrap();
    let gases = crate::adopt::catalogued_gases(None);
    assert!(gases.is_none());
    assert!(
        mars["atmosphere.composition.co2"].as_f64().unwrap() > 0.9,
        "{mars}"
    );
}

/// S14a part 3: the catalogued Moon's younger maria keep whole tube roofs
/// (Haruyama et al. 2009), while its oldest have opened into rilles.
#[test]
fn the_moons_younger_maria_keep_roofed_tubes() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let moon = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Moon")
        .map(|(a, _)| a.clone())
        .unwrap();
    let s = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":moon,"limit":0}),
    );
    assert_eq!(s["type"], "surface_surveyed", "{s}");
    let tubes = s["survey"]["tubes"].as_array().expect("tubes");
    let stages: Vec<&str> = tubes.iter().filter_map(|t| t["stage"].as_str()).collect();
    assert!(stages.contains(&"intact roof"), "{stages:?}");
}

/// SW1: the airless Moon's bare ground weathers dark and red with exposure
/// age, while young craters stay fresher; Earth's air stops it, and
/// Mercury, closer to the Sun, weathers faster.
#[test]
fn airless_ground_weathers_with_exposure_age() {
    // The young craters checked here are the generated ground's: the Moon's measured map (L7) is switched off.
    // On the real map no crater carries an age yet, so Tycho and Copernicus are as mature as the maria.
    // Mercury keeps its map: its smooth plains are its named planitiae where the map is smooth (ground.json
    // `lava_plains`), so the plains-iron check (L5) reads the real plains.
    let mut k = open_sol(&[("moon", "surface.heights", serde_json::json!(""))]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let addr = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap()
    };
    let tiles: Vec<serde_json::Value> = (0..6)
        .map(|f| serde_json::json!({"face":f,"level":1,"x":0,"y":0}))
        .collect();
    let survey = |k: &mut crate::Kernel, name: &str| {
        let s = send(
            k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":addr(name),"limit":0,"tiles":tiles}),
        );
        assert_eq!(s["type"], "surface_surveyed", "{s}");
        s
    };
    let moon = survey(&mut k, "Moon");
    let w = &moon["survey"]["weathering"];
    assert_eq!(w["active"], true, "{w}");
    assert_eq!(w["wind_reaches_ground"], true, "{w}");
    let f = w["mature_factor_rgb"].as_array().unwrap();
    assert!(f[0].as_f64() > f[2].as_f64(), "mature soil is redder: {w}");
    let mut all: Vec<u8> = vec![];
    for t in moon["survey"]["tiles"].as_array().unwrap() {
        all.extend(
            t["maturity"]
                .as_array()
                .expect("maturity")
                .iter()
                .map(|x| x.as_u64().unwrap() as u8),
        );
    }
    let mean = all.iter().map(|x| *x as f64).sum::<f64>() / all.len() as f64;
    let least = *all.iter().min().unwrap();
    let moon_tau = w["tau_myr"].as_f64().unwrap();
    assert!(mean > 200.0, "old lunar ground is mature: {mean}");
    assert!(least < 200, "young craters stay fresher: {least}");
    // PQ9: young craters' rays lay fresh soil far past their blankets, so a
    // real share of the Moon looks fresher than mature ground (it was 2% of
    // these samples with blankets alone). How much is one drawn history's
    // luck (its few young large craters): over ten universes it ran from
    // 0.2% to 23% (8 Dec 2026), so this is a population claim, narrowed with
    // Alex's yes: across eight universes' Moons the mean fresh share is
    // twice the blankets-only share.
    let fresh_of = |k: &mut crate::Kernel| {
        let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
        let moon = r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == "Moon")
            .map(|(a, _)| a.clone())
            .unwrap();
        let s = send(
            k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":moon,"limit":0,"tiles":tiles}),
        );
        let all: Vec<u64> = s["survey"]["tiles"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|t| {
                t["maturity"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|x| x.as_u64().unwrap())
            })
            .collect();
        all.iter().filter(|x| **x < 200).count() as f64 / all.len() as f64
    };
    let shares: Vec<f64> = (0..8)
        .map(|i| {
            let seed = if i == 0 {
                "home".to_string()
            } else {
                format!("home-{i}")
            };
            fresh_of(&mut open_sol_in(&seed, &[], &[]))
        })
        .collect();
    let fresh = shares.iter().sum::<f64>() / shares.len() as f64;
    assert!(fresh > 0.04, "rays reach past the blankets: {shares:?}");
    let earth = survey(&mut k, "Earth");
    assert!(
        earth["survey"]["weathering"].is_null(),
        "air stops weathering"
    );
    for t in earth["survey"]["tiles"].as_array().unwrap() {
        assert!(t.get("maturity").is_none(), "air stops weathering");
    }
    let mercury = survey(&mut k, "Mercury");
    // L5: lava plains are dark seas only as far as their rock holds the mare
    // soils' iron. The Moon's (rich in FeO here) are; Mercury's iron went to
    // its core, so its plains reflect as its highland soil does.
    let by_material = |s: &serde_json::Value| {
        let (mut sum, mut n) = ([0.0f64; 9], [0usize; 9]);
        for t in s["survey"]["tiles"].as_array().unwrap() {
            let mats = t["material"].as_array().unwrap();
            for (a, m) in t["albedo"].as_array().unwrap().iter().zip(mats) {
                let m = m.as_u64().unwrap() as usize;
                sum[m] += a.as_f64().unwrap();
                n[m] += 1;
            }
        }
        let mean = |m: usize| sum[m] / n[m].max(1) as f64;
        (mean(0), mean(2)) // basalt, regolith
    };
    let (moon_plains, moon_high) = by_material(&moon);
    let (merc_plains, merc_high) = by_material(&mercury);
    assert!(
        moon_plains < 0.7 * moon_high,
        "the Moon's maria are dark: {moon_plains} {moon_high}"
    );
    // L5: no two maria are one exact tone: mature mare ground spans the
    // measured mature mare soils (10084 to 15041), unit by unit.
    let mut mare: Vec<f64> = vec![];
    for t in moon["survey"]["tiles"].as_array().unwrap() {
        let mats = t["material"].as_array().unwrap();
        let mat = t["maturity"].as_array().unwrap();
        for ((a, m), q) in t["albedo"].as_array().unwrap().iter().zip(mats).zip(mat) {
            if m.as_u64() == Some(0) && q.as_u64().unwrap() >= 250 {
                mare.push(a.as_f64().unwrap());
            }
        }
    }
    mare.sort_by(f64::total_cmp);
    let (lo, hi) = (mare[mare.len() / 20], mare[mare.len() * 19 / 20]);
    assert!(
        !mare.is_empty() && hi > 1.05 * lo,
        "mature maria differ in tone: {lo} {hi} of {}",
        mare.len()
    );
    assert!(
        merc_plains > 0.9 * merc_high,
        "Mercury's plains are not dark seas: {merc_plains} {merc_high}"
    );
    let w = &mercury["survey"]["weathering"];
    assert_eq!(w["active"], true, "{w}");
    // Closer in, the wind is stronger, so Mercury's soil matures faster where
    // the wind reaches it. HF7.2: Mercury's dynamo runs today (as measured),
    // and the weathering reads its field as holding the whole wind off, so
    // only micrometeorites weather it; the cusps that let wind down, and the
    // stronger micrometeorite rain closer in, are not modelled yet.
    if w["wind_reaches_ground"] == true {
        assert!(w["tau_myr"].as_f64().unwrap() < moon_tau, "{w}");
    } else {
        assert!(
            w["why"][0].as_str().unwrap().contains("magnetic field"),
            "{w}"
        );
    }
}

/// L5: Io's vents (paterae) floor with new lava: fresh rock as the data
/// sheet's fresh basalt reflects (0.092), with no mantle yet, so the sulphur
/// its plumes lay on older ground leaves them dark.
#[test]
fn ios_vents_are_fresh_uncoated_lava() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let io = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Io")
        .map(|(a, _)| a.clone())
        .unwrap();
    let tiles: Vec<serde_json::Value> = (0..6)
        .map(|f| serde_json::json!({"face":f,"level":0,"x":0,"y":0}))
        .collect();
    let s = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":io,"limit":0,"tiles":tiles}),
    );
    let lava = sse_surface::atlas::MATERIALS
        .iter()
        .position(|m| *m == "lava")
        .unwrap() as u64;
    let (mut vents, mut older) = (0, 0);
    for t in s["survey"]["tiles"].as_array().unwrap() {
        let dust = t["dust"].as_array().expect("a mantle channel on Io");
        for ((m, a), d) in t["material"]
            .as_array()
            .unwrap()
            .iter()
            .zip(t["albedo"].as_array().unwrap())
            .zip(dust)
        {
            if m.as_u64() == Some(lava) {
                vents += 1;
                assert_eq!(d.as_u64(), Some(0), "new lava carries no mantle");
                assert_eq!(a.as_u64(), Some(92), "new lava is fresh rock");
            } else if d.as_u64() == Some(255) {
                older += 1;
            }
        }
    }
    assert!(
        vents > 0 && older > vents,
        "{vents} vent samples, {older} mantled"
    );
}

/// L5: Io's heat leaves by eruption, so it has active vents drawn from that
/// heat (level `vent`), their plumes ring the ground with red sulphur
/// (Pele type) and white SO2 frost (Prometheus type), and a vent kept by name
/// is one engine record, read back in place of the draw from then on.
/// VE1: what stands over each world at a date. Io's plumes are of the heights
/// Voyager, Galileo and New Horizons measured, and a few years on other ones
/// stand; worlds cold inside throw nothing, and Venus's air stops all of its.
#[test]
fn only_worlds_hot_inside_erupt_and_air_stops_plumes() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let at = |name: &str| {
        let mut all = r["facts"].as_object().unwrap().iter();
        all.find(|(_, f)| f["name"] == name).unwrap().0.clone()
    };
    let now = crate::clock::present_s();
    let mut read = |name: &str, s: i64| {
        let r = send(
            &mut k,
            serde_json::json!({"op":"read_eruptions","system":SOL,"body":at(name),"at_s":s}),
        );
        assert_eq!(r["type"], "eruptions_read", "{r}");
        r
    };
    let up = |r: &serde_json::Value| -> Vec<String> {
        let all = r["plumes"].as_array().unwrap().iter();
        all.map(|p| p["id"].as_str().unwrap().to_string()).collect()
    };
    let io = read("Io", now);
    assert!((5..=30).contains(&up(&io).len()), "{:?}", up(&io));
    for p in io["plumes"].as_array().unwrap() {
        let h = p["height_m"].as_f64().unwrap();
        // Absolute: from about 50 km (Zamama, Prometheus) to about 500 (Pele, Tvashtar).
        assert!((4e4..6e5).contains(&h), "{p}");
    }
    // Absolute: lava of 1,600 to 1,900 K, as hot as Pillan's (McEwen 1998).
    let lava = io["lava_k"].as_f64().unwrap();
    assert!((1500.0..1950.0).contains(&lava), "{lava}");
    // The same plumes stand for as long as it says, and others years later.
    let holds = io["holds_s"][1].as_f64().unwrap() as i64;
    assert_eq!(up(&read("Io", now + holds - 600)), up(&io));
    assert_ne!(up(&read("Io", now + holds + 600)), up(&io));
    for quiet in ["Moon", "Europa", "Mercury", "Callisto"] {
        let q = read(quiet, now);
        assert!(q["floors"].as_array().unwrap().is_empty(), "{quiet}: {q}");
    }
    let venus = read("Venus", now);
    assert!(!venus["floors"].as_array().unwrap().is_empty());
    assert!(up(&venus).is_empty(), "{venus}");
}

/// VE3: the same eruption with water and with nitrogen ice for lava. Each
/// range is a spacecraft's own measurement.
#[test]
fn a_hidden_sea_and_sunlit_ice_erupt_too() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let at = |name: &str| {
        let mut all = r["facts"].as_object().unwrap().iter();
        all.find(|(_, f)| f["name"] == name).unwrap().0.clone()
    };
    let now = crate::clock::present_s();
    let mut read = |name: &str, s: i64| {
        send(
            &mut k,
            serde_json::json!({"op":"read_eruptions","system":SOL,"body":at(name),"at_s":s}),
        )
    };
    let yr = 31_557_600;
    let up = |r: &serde_json::Value| r["plumes"].as_array().unwrap().clone();
    let n = |p: &serde_json::Value, k: &str| p[k].as_f64().unwrap();
    // Enceladus, at its south pole: 100 to 300 kg of vapour a second (Hansen
    // et al. 2011), 25 to 166 tonnes of ice aloft (Gao et al. 2015), tens of
    // kilometres high, and always there.
    let e = read("Enceladus", now);
    let jets = up(&e);
    let all = |k: &str| jets.iter().map(|p| n(p, k)).sum::<f64>();
    assert!((1e2..3.2e2).contains(&all("gas_kg_s")), "{e}");
    assert!((2.5e4..1.7e5).contains(&all("dust_kg")), "{e}");
    for p in &jets {
        assert_eq!(p["kind"], "ocean");
        assert!(p["dir"][2].as_f64().unwrap() < -0.9, "{p}");
        assert!((5e4..1.2e5).contains(&n(p, "height_m")), "{p}");
    }
    assert!(e["holds_s"].is_null() && e["floors"].as_array().unwrap().is_empty());
    // Triton in 1989, as Voyager passed (the present is January 2000): a few
    // geysers on its sunlit southern ice, about 8 km high, held up by its thin
    // air and taken by its wind, with up to several hundred kilograms of gas
    // and up to 10 of dark dust a second (Soderblom et al. 1990).
    let t = up(&read("Triton", now - 10 * yr));
    assert!((1..=6).contains(&t.len()), "{t:?}");
    for p in &t {
        assert_eq!(p["kind"], "sunlit");
        assert!(p["dir"][2].as_f64().unwrap() < -0.5, "{p}");
        assert!((5e3..1.1e4).contains(&n(p, "height_m")), "{p}");
        assert!((4e1..6e2).contains(&n(p, "gas_kg_s")), "{p}");
        assert!(p["drift_m_s"].is_array() && n(p, "whiteness") < 1.0, "{p}");
    }
    // Sixty years on the Sun stands over its equator, too low to wake any.
    assert!(up(&read("Triton", now + 60 * yr)).is_empty());
    // Dead ice throws nothing.
    assert!(up(&read("Callisto", now)).is_empty());
}

#[test]
fn ios_vents_are_kept_facts_and_lay_plume_rings() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let io = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Io")
        .map(|(a, _)| a.clone())
        .unwrap();
    let tiles: Vec<serde_json::Value> = (0..6)
        .map(|f| serde_json::json!({"face":f,"level":0,"x":0,"y":0}))
        .collect();
    let ask = serde_json::json!({"op":"survey_surface","system":SOL,"body":io,"limit":0,
        "quick":true,"register":false,"tiles":tiles});
    let s = send(&mut k, ask.clone());
    let vs = &s["survey"]["vents"];
    let list = vs["vents"].as_array().expect("Io has vents");
    let kind = |x: &str| list.iter().filter(|v| v["kind"] == x).count();
    assert!(list.len() >= 50, "{} vents", list.len());
    // Absolute: a few Pele types and about ten Prometheus types stand at once,
    // as Voyager and Galileo saw (fudge l5-vent-kinds), not a plume on every vent.
    assert!((1..=8).contains(&kind("pele")), "{vs}");
    assert!((3..=24).contains(&kind("prometheus")), "{vs}");
    // Absolute: the vents carry Io's erupted heat to within 1%.
    let (budget, drawn) = (
        vs["budget_w"].as_f64().unwrap(),
        vs["drawn_w"].as_f64().unwrap(),
    );
    assert!(
        budget > 1e13 && (drawn / budget - 1.0).abs() < 0.01,
        "{budget} {drawn}"
    );
    // The rings are on the ground, both colours.
    let (mut red, mut white) = (0, 0);
    for t in s["survey"]["tiles"].as_array().unwrap() {
        let n = |c: &str| {
            t[c].as_array()
                .map_or(0, |a| a.iter().filter(|x| x.as_u64() > Some(64)).count())
        };
        red += n("plume_s");
        white += n("plume_so2");
    }
    assert!(red > 0 && white > 0, "{red} red, {white} white samples");
    // The Moon conducts its heat away now: no vents.
    let moon = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Moon")
        .map(|(a, _)| a.clone())
        .unwrap();
    let m = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":moon,"limit":0,"quick":true,"register":false}),
    );
    assert!(m["survey"]["vents"].is_null(), "{}", m["survey"]["vents"]);
    // Keep the most powerful Pele-type vent by name: one engine record.
    let pele = list
        .iter()
        .filter(|v| v["kind"] == "pele")
        .max_by(|a, b| {
            a["power_w"]
                .as_f64()
                .unwrap()
                .total_cmp(&b["power_w"].as_f64().unwrap())
        })
        .unwrap();
    let at = format!("{io}/feature:{}", pele["id"].as_str().unwrap());
    let kept = send(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":at,"reason":"name"}),
    );
    assert_eq!(kept["type"], "thing_kept", "{kept}");
    assert_eq!(kept["level"], "vent");
    assert_eq!(kept["new"], true);
    let look = send(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":at,"reason":"look"}),
    );
    assert_eq!(
        look["code"], "bad_request",
        "a look never keeps a vent: {look}"
    );
    let again = send(
        &mut k,
        serde_json::json!({"op":"keep_thing","address":at,"reason":"name"}),
    );
    assert_eq!(again["new"], false);
    assert_eq!(again["state_hash"], kept["state_hash"]);
    let st = k
        .universe()
        .unwrap()
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(i64::MAX));
    let a: sse_core::Address = at.parse().unwrap();
    let t = sse_resolve::kept(&st, &a).expect("kept through the engine");
    assert_eq!(t.level, "vent");
    assert_eq!(
        t.facts.get("vent.power"),
        Some(&sse_core::cbor::Value::Float(
            pele["power_w"].as_f64().unwrap()
        ))
    );
    assert_eq!(
        t.facts.get("vent.kind"),
        Some(&sse_core::cbor::Value::Text("pele".into()))
    );
    // The harness: the drawn vents' claims close on the heat erupted.
    let row = crate::levels::levels().get("vent").unwrap();
    let things: Vec<sse_resolve::Thing> = list
        .iter()
        .map(|v| {
            let mut t = sse_resolve::Thing::stub(a.clone(), "vent", 1);
            t.claims.insert(
                "heat".into(),
                (v["power_w"].as_f64().unwrap() / 1e6).round() as i64,
            );
            t
        })
        .collect();
    let stock = [("heat".to_string(), (budget / 1e6).round() as i64)].into();
    sse_resolve::harness::closure(row, &stock, &things).unwrap();
    // Read back: the survey draws the kept record in place of the draw.
    let s2 = send(&mut k, ask);
    let back = s2["survey"]["vents"]["vents"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["id"] == pele["id"])
        .unwrap()
        .clone();
    assert_eq!(back["kept"], true, "{back}");
    assert_eq!(back["ring_radius_m"], pele["ring_radius_m"]);
    // Kept in any order, on fresh kernels, the same records.
    let keys: Vec<sse_core::Address> = list
        .iter()
        .filter(|v| v["kind"] != "quiet")
        .take(3)
        .map(|v| {
            format!("{io}/feature:{}", v["id"].as_str().unwrap())
                .parse()
                .unwrap()
        })
        .collect();
    let mut k2 = open_sol(&[]);
    sse_resolve::harness::order_free(&keys, |a| {
        let r = send(
            &mut k2,
            serde_json::json!({"op":"keep_thing","address":a.to_string(),"reason":"scan"}),
        );
        if r["type"] != "thing_kept" {
            return Err(format!("{r}"));
        }
        let st = k2
            .universe()
            .unwrap()
            .chronicle
            .state_at(sse_chronicle::UniverseTime::seconds(i64::MAX));
        sse_resolve::kept(&st, a).ok_or_else(|| "not kept".to_string())
    })
    .unwrap();
}

/// PQ6b: under air, rock the wind sweeps bare of its dust mantle (PQ19) is
/// unweathered rock, so it reflects as the data sheet's fresh basalt does at
/// 550 nm (USGS BR93-46B, 0.092), not as an airless world's space-weathered
/// Apollo soil (0.136 for basalt, 0.25 for regolith). Venus's and Mars's swept
/// rock is that dark and its mantled ground brighter. The
/// airless Moon still reads its Apollo soils. Each world's record names the
/// rows its picture reads.
#[test]
fn bare_ground_under_air_is_measured_rock() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let addr = |name: &str| {
        r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap()
    };
    let tiles: Vec<serde_json::Value> = (0..6)
        .map(|f| serde_json::json!({"face":f,"level":0,"x":0,"y":0}))
        .collect();
    // Mean and least albedo of bare regolith and basalt samples.
    let mut rock = |name: &str| {
        let s = send(
            &mut k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":addr(name),"limit":0,"tiles":tiles}),
        );
        assert_eq!(s["type"], "surface_surveyed", "{s}");
        let (mut al, mut least, mut n) = (0.0, 1.0f64, 0.0);
        for t in s["survey"]["tiles"].as_array().unwrap() {
            for (i, x) in t["albedo"].as_array().unwrap().iter().enumerate() {
                let m = t["material"][i].as_u64().unwrap();
                if t["cover"][i] == 0 && (m == 0 || m == 2) {
                    let a = x.as_f64().unwrap() / 1000.0;
                    al += a;
                    least = least.min(a);
                    n += 1.0;
                }
            }
        }
        assert!(n > 0.0, "{name} has bare rock");
        (al / n, least)
    };
    let venus = rock("Venus");
    assert!(
        (venus.1 - 0.092).abs() < 0.003,
        "Venus: swept rock {venus:?}"
    );
    let mars = rock("Mars");
    assert!((mars.1 - 0.092).abs() < 0.003, "Mars: swept rock {mars:?}");
    assert!(
        mars.0 > mars.1 + 0.05,
        "Mars: mantled ground brighter {mars:?}"
    );
    let moon = rock("Moon").0;
    assert!(
        moon > 0.1 && moon < 0.16,
        "the Moon keeps its soils: {moon}"
    );
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let record = |name: &str| {
        let a = addr(name);
        r["surfaces"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == a.as_str())
            .unwrap()["ground"]
            .clone()
    };
    let mars = record("Mars");
    assert_eq!(mars["airless"], false, "{mars}");
    assert_eq!(mars["rows"]["regolith"]["fresh"], "basalt-fresh", "{mars}");
    let moon = record("Moon");
    assert_eq!(moon["airless"], true, "{moon}");
    assert_eq!(
        moon["rows"]["basalt"]["mature"], "lunar-soil-mature-mare",
        "{moon}"
    );
}

/// TS2: Titan's lakes are landforms of its regime, on a world with no sea on record. Its climate has them as open
/// liquid methane, so it rains, has waves, and its weather knows when it stands over one.
#[test]
fn titans_climate_counts_its_lakes() {
    let mut k = open_sol(&[]);
    let t = world(&mut k, "Titan");
    let addr = t["address"].as_str().unwrap().to_string();
    let c = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"climate","system":SOL,"body":addr}),
    );
    let on = &c["data"]["core"]["conditions"];
    assert_eq!(on["liquid"], "methane", "{on}");
    let sea = on["ocean_fraction"].as_f64().unwrap();
    assert!((0.004..0.03).contains(&sea), "{sea}");
    // On one of its northern lakes: waves of methane.
    let p = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"place","system":SOL,"body":addr,"lat":72.0,"lon":0.0,"day":10.0,"sea":true}),
    );
    let sea = &p["data"]["sea"];
    assert_eq!(sea["liquid"], "methane", "{p:.900}");
    // Saturn always stands over the same side of it, so its bulge of 150 m stands still and no tide of it comes and goes.
    assert_eq!(sea["tides"]["by"][0]["fixed_bulge"], true, "{sea}");
    assert_eq!(sea["tides"]["spring_range_m"], 0.0, "{sea}");
}

/// The giants carry their measured 1 bar temperatures, so Saturn's top deck
/// is ammonia ice (and takes the chromophore), not the ice giants' methane.
#[test]
fn saturns_top_deck_is_ammonia_from_its_one_bar_temperature() {
    let mut k = open_sol(&[]);
    let s = world(&mut k, "Saturn");
    assert_eq!(s["t_surface_now_k"], 134.0, "{s:.300}");
    let addr = s["address"].as_str().unwrap().to_string();
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"field","system":SOL,"body":addr}),
    );
    let text = w.to_string();
    let c = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"climate","system":SOL,"body":s["address"]}),
    );
    // Its own catalogued air, hydrogen and helium, not the default mix: 0.963 at 1 bar, less the room its deep water
    // takes (1.1 percent, Li and Ingersoll 2015), and the shares still sum to one, but for its trace of phosphine (5e-6).
    let gases = &c["data"]["core"]["conditions"]["gases"];
    assert_eq!(gases["h2"], 0.951587, "{gases}");
    assert_eq!(gases["h2o"], 0.011, "{gases}");
    let sum: f64 = gases
        .as_object()
        .unwrap()
        .values()
        .map(|x| x.as_f64().unwrap())
        .sum();
    assert!((sum - 1.0).abs() < 1e-5, "{gases}");
    assert!(gases.get("n2").is_none(), "{gases}");
    assert!(text.contains("ammonia ice"), "{text:.600}");
    assert!(text.contains("chromophore"), "{text:.600}");
    assert!(!text.contains("methane ice"), "{text:.600}");
    let u = world(&mut k, "Uranus");
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"field","system":SOL,"body":u["address"]}),
    );
    // Uranus's top deck sits where its methane condenses, and what shows there is the haze held at that level
    // (L4, Irwin et al. 2022), not Saturn's ammonia.
    assert!(w.to_string().contains("ice giant haze"), "{w:.600}");
    assert!(!w.to_string().contains("ammonia ice"), "{w:.600}");
}

/// IG2: a catalogued moon that carries only its mass and radius is as icy
/// to the regime rules as to its ice ground (one door, read off its
/// density), so Europa's thin shell cracks and renews its ground (young,
/// bright ice) while Callisto's thick lid keeps old dark ground. Titan
/// carries its measured air (Huygens), so it is a hydrocarbon world, not
/// airless. Ceres's open ice sublimes away, so its ice regime is rock.
#[test]
fn icy_moons_take_their_regime_from_their_ice() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let tiles: Vec<serde_json::Value> = (0..6)
        .map(|f| serde_json::json!({"face":f,"level":0,"x":0,"y":0}))
        .collect();
    let mut look = |name: &str| {
        let a = r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap();
        let s = send(
            &mut k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":a,"limit":0,"tiles":tiles}),
        );
        assert_eq!(s["type"], "surface_surveyed", "{s}");
        let sv = &s["survey"];
        let (mut al, mut age, mut ice, mut n) = (0.0, 0.0, 0.0, 0.0);
        for t in sv["tiles"].as_array().unwrap() {
            for (i, x) in t["albedo"].as_array().unwrap().iter().enumerate() {
                al += x.as_f64().unwrap() / 1000.0;
                age += t["surface_age_myr"][i].as_f64().unwrap();
                ice += f64::from(u8::from(t["material"][i] == 3));
                n += 1.0;
            }
        }
        let regime = sv["envelope"]["regime_now"].as_str().unwrap().to_string();
        (regime, al / n, age / n, ice / n)
    };
    let europa = look("Europa");
    let callisto = look("Callisto");
    assert_eq!(europa.0, "ice-shell", "{europa:?}");
    assert_eq!(callisto.0, "cold-ice-lid", "{callisto:?}");
    // Europa's craters say its surface is tens of millions of years old;
    // the whole age (4567 Myr) is the fault this fixes.
    assert!(europa.2 < 500.0, "Europa's ground is young: {europa:?}");
    assert!(callisto.2 > 4000.0, "Callisto's lid is old: {callisto:?}");
    assert!(europa.1 > 0.5, "young ice is bright: {europa:?}");
    assert!(europa.1 > callisto.1 + 0.3, "{europa:?} {callisto:?}");
    let titan = look("Titan");
    assert_eq!(titan.0, "hydrocarbon", "{titan:?}");
    let ceres = look("Ceres");
    assert_eq!(ceres.0, "cold-ice-lid", "{ceres:?}");
    assert_eq!(ceres.3, 0.0, "Ceres's open ice is lost: {ceres:?}");
    let facts = r["facts"].as_object().unwrap();
    let t = facts.values().find(|f| f["name"] == "Titan").unwrap();
    assert!(
        (t["atmosphere.surface_pressure"].as_f64().unwrap() - 146_700.0).abs() < 1.0,
        "{t}"
    );
}

/// WS2: the weather op's flow table for a giant of the catalogued Sol: its jets, storms and eddies, the eddies fed
/// by the heat it sends out; a rocky world has none.
#[test]
fn a_giants_flow_table_carries_its_eddies() {
    let mut k = open_sol(&[]);
    let j = world(&mut k, "Jupiter");
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"flow","system":SOL,"body":j["address"],"day":10.0,"span_days":2.0}),
    );
    let t = &w["data"];
    assert_eq!(t["day0"], 10.0, "{w:.400}");
    assert_eq!(t["day1"], 12.0);
    assert_eq!(t["jet_lat_deg"].as_array().unwrap().len(), 721);
    let eddies = t["eddies"].as_array().unwrap();
    assert!(eddies.len() > 500, "{} eddies", eddies.len());
    assert!(t["facts"]["eddy_power_w_kg"].as_f64().unwrap() > 0.0);
    let earth = world(&mut k, "Earth");
    let e = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"flow","system":SOL,"body":earth["address"]}),
    );
    assert_eq!(e["code"], "not_a_giant", "{e:.300}");
}

/// CS1: catalogued worlds take the Sun's measured light at their distance
/// from it (a moon's is its planet's) and their own measured Bond albedo
/// (NSSDCA: Earth 0.294, Moon 0.11), never a sun-like guess or the pack's
/// default.
#[test]
fn catalogued_worlds_get_their_own_sunlight_and_albedo() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    for (name, albedo) in [("Earth", 0.294), ("Moon", 0.11)] {
        let addr = r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .map(|(a, _)| a.clone())
            .unwrap();
        let s = send(
            &mut k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":addr,"limit":0}),
        );
        let c = &s["survey"]["climate"];
        let assumed = c["assumed"].to_string();
        assert!(!assumed.contains("sun-like"), "{name}: {assumed}");
        assert!(!assumed.contains("Bond albedo"), "{name}: {assumed}");
        // About 340 W/m² over the sphere at 1 AU (1361 / 4); the Moon's was
        // its orbit round the Earth before HV2c, about 10^8 times too much.
        let arriving = c["sunlight"]["arriving_w_m2"].as_f64().unwrap();
        assert!((330.0..350.0).contains(&arriving), "{name}: {arriving}");
        let bond = c["sunlight"]["bond_albedo"].as_f64().unwrap();
        assert!((bond - albedo).abs() < 0.03, "{name}: albedo {bond}");
    }
}

/// The Sol loader turns the sheet's degrees into radians, as the app does:
/// Earth's tilt is 23.44° (0.409 rad), so its equator is warmer than its
/// poles. Written raw, the tilt was 23.44 rad and Earth's climate ran
/// upside down (equator 279 K, poles 305 K).
#[test]
fn sol_loads_angles_in_radians_and_earths_equator_is_warmest() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let (addr, earth) = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Earth")
        .map(|(a, f)| (a.clone(), f.clone()))
        .unwrap();
    let tilt = earth["body.obliquity"].as_f64().unwrap();
    assert!(
        (tilt - 23.44 * sse_core::math::PI / 180.0).abs() < 1e-9,
        "{tilt}"
    );
    let s = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":addr,"limit":0}),
    );
    let t: Vec<f64> = s["survey"]["climate"]["t_k"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap())
        .collect();
    let equator = t[t.len() / 2];
    // The year and sphere average of the sunlight is S/4, about 340 W/m²
    // (CERES era); the wrong tilt made it 386 (moved here from CS1's
    // sunlight test, which needs this loader).
    let arriving = s["survey"]["climate"]["sunlight"]["arriving_w_m2"]
        .as_f64()
        .unwrap();
    assert!((330.0..350.0).contains(&arriving), "{arriving}");
    // Measured: about 300 K at the equator, 228 to 255 K at the poles.
    assert!(equator > t[0] + 30.0, "{t:?}");
    assert!(equator > t[t.len() - 1] + 30.0, "{t:?}");
}

#[test]
fn a_giants_stirred_patch_says_where_its_cloud_came_from() {
    let mut k = open_sol(&[]);
    let j = world(&mut k, "Jupiter");
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"stirred","system":SOL,"body":j["address"],"day":10.0,"lat":-20.0,"lon":30.0,"half_km":2000.0,"n":2}),
    );
    let t = &w["data"];
    assert!(t["renewal_days"].as_f64().unwrap() > 0.0, "{w:.400}");
    let cells = t["cells"].as_array().unwrap();
    assert_eq!(cells.len(), 4);
    for c in cells {
        let g = c.as_array().unwrap();
        let sum = g[0]["weight"].as_f64().unwrap() + g[1]["weight"].as_f64().unwrap();
        assert!((sum - 1.0).abs() < 1e-12);
        assert!((g[1]["area"].as_f64().unwrap() - 1.0).abs() < 0.01);
    }
    let earth = world(&mut k, "Earth");
    let e = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"stirred","system":SOL,"body":earth["address"],"half_km":100.0}),
    );
    assert_eq!(e["code"], "not_a_giant", "{e:.300}");
}

#[test]
fn a_giants_carry_table_holds_what_moves_its_cloud() {
    let mut k = open_sol(&[]);
    let j = world(&mut k, "Jupiter");
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"carry","system":SOL,"body":j["address"],"day":10.0}),
    );
    let t = &w["data"];
    let tau = t["renewal_days"].as_f64().unwrap();
    assert!(tau > 0.0, "{w:.400}");
    assert!(t["day"].as_f64().unwrap() - t["day0"].as_f64().unwrap() >= 2.0 * tau);
    assert!(!t["eddies"].as_array().unwrap().is_empty());
    assert!(!t["storms"].as_array().unwrap().is_empty());
    // RC1: any world with weather answers with its flow, the common part under the same names.
    let earth = world(&mut k, "Earth");
    let e = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"carry","system":SOL,"body":earth["address"],"day":200.5}),
    );
    let f = &e["data"];
    assert_eq!(
        f["u_m_s"].as_array().map(|v| v.len()),
        Some(181),
        "{e:.400}"
    );
    assert!(f["renewal_days"].as_f64().unwrap() > 0.0);
    assert_eq!(f["turn"], 1.0);
    let storms = f["storms"].as_array().unwrap();
    assert!(!storms.is_empty(), "{e:.400}");
    assert!(storms
        .iter()
        .all(|s| s["rises_and_falls"] == true && s["sense"] == 1.0));
    assert!(f.get("eddies").is_none());
    let moon = world(&mut k, "Moon");
    let e = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"carry","system":SOL,"body":moon["address"]}),
    );
    assert_eq!(e["code"], "no_flow", "{e:.300}");
}

/// SH1: the catalogued Solar System's shadows reach the climate. Io spends
/// about 5.3 % of its time in Jupiter's shadow (its eclipse lasts about 2 h
/// 15 min of 42.5 h; unverified at source until the paper search returns),
/// and a ring on record round Saturn shades its winter hemisphere.
#[test]
fn sol_moons_and_rings_shade_the_climate() {
    let mut k = open_sol(&[]);
    let io = world(&mut k, "Io");
    let s = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":io["address"],"limit":0}),
    );
    let c = &s["survey"]["climate"];
    let sun = &c["sunlight"];
    let (got, lost) = (
        sun["arriving_w_m2"].as_f64().unwrap(),
        sun["shaded_w_m2"].as_f64().unwrap(),
    );
    let share = lost / (got + lost);
    assert!((0.050..0.056).contains(&share), "Io loses {share}: {sun}");
    // Saturn's rings as catalogued (NSSDCA: the B ring 91,975 to 117,507 km, tau 1.45), then emptied.
    let saturn = world(&mut k, "Saturn");
    // A giant has no ground to survey: its climate is the weather's.
    let kept = |k: &mut crate::Kernel| {
        let c = send(
            k,
            serde_json::json!({"op":"weather","want":"climate","system":SOL,"body":saturn["address"]}),
        );
        c["data"]["core"]["conditions"]["shade"]["kept"]
            .as_f64()
            .unwrap_or(1.0)
    };
    let ringed = kept(&mut k);
    let edits: Vec<_> = ["d", "c", "b", "cassini", "a"]
        .iter()
        .map(|r| {
            serde_json::json!({"address": format!("{SOL}/belt:saturn-{r}"),
                "field": "ring.optical_depth", "value": 0.0})
        })
        .collect();
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,"edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let bare = kept(&mut k);
    // Saturn's moons barely dim it; its rings take several per cent.
    assert!(1.0 - bare < 0.001, "moons alone take {}", 1.0 - bare);
    assert!(1.0 - ringed > 0.02, "with its rings {}", 1.0 - ringed);
}

/// "Age the Sun" (start sheet) runs Look ahead on the catalogued Solar System's
/// own spec. Base-sol's Earth carries its water as `hydrosphere.water_mass`
/// (1 Earth ocean), not the formation's `body.oceans` flag; the spec read only
/// the flag, so Earth went into the look-ahead dry and the Sun's brightening
/// never boiled its seas (found by the controls walk, 29 Nov 2026).
#[test]
fn catalogued_earth_goes_into_a_look_ahead_with_its_oceans() {
    let time: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-time/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = open_sol_with(&[time], &[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    assert_eq!(r["type"], "system_resolved", "{r}");
    let spec = r["spec"].clone();
    let earth = spec["planets"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "Earth")
        .expect("Earth in the spec")
        .clone();
    assert_eq!(earth["oceans"], true, "{earth}");
    let mars = spec["planets"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "Mars")
        .expect("Mars in the spec")
        .clone();
    assert_eq!(mars["oceans"], false, "dry Mars stays dry: {mars}");
    let r = send(
        &mut k,
        serde_json::json!({"op":"look_ahead","system":spec,"target_myr":9000.0}),
    );
    assert_eq!(r["type"], "looked_ahead", "{r}");
    let lost: Vec<&serde_json::Value> = r["events"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|e| e["kind"] == "oceans_lost")
        .collect();
    assert_eq!(lost.len(), 1, "{:?}", r["events"]);
    let earth_addr = earth["address"].as_str().unwrap();
    assert!(
        lost[0]["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .any(|a| a == earth_addr),
        "{}",
        lost[0]
    );
}

/// TP11 (time scales design section 6, march rule point 1): a catalogued
/// system read at another date than the one it was measured at. The
/// measured star is a line anchored at its measured date: its light, size
/// and temperature follow its own life line from the catalogue's values, and
/// each world's mean temperature answers to that light. Moving the campaign
/// 3 Gyr on brightens the Sun and warms Earth; moving it back gives the
/// catalogue to the bit.
#[test]
fn the_catalogued_sun_ages_and_earth_warms_with_the_campaign() {
    let mut k = open_sol(&[]);
    let read = |k: &mut crate::Kernel| {
        let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
        assert_eq!(r["type"], "system_resolved", "{r}");
        let facts = r["facts"].as_object().unwrap().clone();
        let sun = facts
            .values()
            .find(|f| f.get("star.effective_temperature").is_some())
            .cloned()
            .expect("the Sun");
        let earth = facts
            .values()
            .find(|f| f["name"] == "Earth")
            .cloned()
            .expect("Earth");
        let n = |f: &serde_json::Value, k: &str| f[k].as_f64().unwrap_or(f64::NAN);
        (
            n(&sun, "star.luminosity"),
            n(&sun, "body.radius"),
            n(&sun, "star.effective_temperature"),
            n(&earth, "planet.surface_temperature"),
        )
    };
    let today = read(&mut k);
    assert!(today.0 > 0.0 && today.3 > 250.0, "{today:?}");
    // One axis: Sol's catalogue is measured at J2000.0, the universe's present.
    let start = crate::clock::present_s();
    let gyr3 = 3_000_000_000_i64 * 31_557_600;
    for at in [start, start + gyr3] {
        let r = send(
            &mut k,
            serde_json::json!({"op":"set_campaign_now","at_s":at}),
        );
        assert_eq!(r["type"], "campaign_now_is", "{r}");
    }
    let later = read(&mut k);
    assert!(
        later.0 > 1.2 * today.0,
        "the Sun brightens: {today:?} then {later:?}"
    );
    assert!(later.1 > today.1, "and grows: {today:?} then {later:?}");
    assert!(
        later.3 > today.3 + 10.0,
        "Earth warms: {today:?} then {later:?}"
    );
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_campaign_now","at_s":start}),
    );
    assert_eq!(r["type"], "campaign_now_is", "{r}");
    let back = read(&mut k);
    assert_eq!(
        (
            back.0.to_bits(),
            back.1.to_bits(),
            back.2.to_bits(),
            back.3.to_bits()
        ),
        (
            today.0.to_bits(),
            today.1.to_bits(),
            today.2.to_bits(),
            today.3.to_bits()
        ),
        "back at the measured date, the catalogue to the bit"
    );
}

/// PQ12 (picture quality plan): old open ice keeps its brightness where
/// fresh ice settles on it. Enceladus's plumes snow back over it and feed a
/// ring that Saturn's inner moons sweep up, so they stay near clean ice;
/// Callisto and the Uranian moons have nothing settling and keep their
/// dark lag. One rule, read from plumes and orbits, no world named in the
/// physics. Absolute bounds, not ratios. Prints the kernel's mean albedo of
/// bare ground against the catalogue's geometric albedo (the package log's
/// table). Reads the Orbit atlas tiles the pictures read.
#[test]
fn fresh_ice_keeps_icy_ground_bright() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap().clone();
    let mut faces = std::collections::BTreeMap::new();
    let mut mean = |name: &str| -> Option<(f64, Option<f64>, f64)> {
        let (a, f) = facts.iter().find(|(_, f)| f["name"] == name)?;
        let tiles: Vec<serde_json::Value> = (0..6)
            .map(|face| serde_json::json!({"body":a,"face":face,"level":0,"x":0,"y":0}))
            .collect();
        let t = send(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles}),
        );
        let (mut al, mut n) = (0.0, 0.0);
        let mut sides = [0.0; 6];
        for (face, tile) in t["tiles"].as_array()?.iter().enumerate() {
            let all = tile["albedo"].as_array().unwrap();
            let sum: f64 = all.iter().map(|x| x.as_f64().unwrap()).sum();
            sides[face] = sum / 1000.0 / all.len() as f64;
            for (i, x) in tile["albedo"].as_array().unwrap().iter().enumerate() {
                if tile["cover"][i] != 0 {
                    continue;
                }
                al += x.as_f64().unwrap() / 1000.0;
                n += 1.0;
            }
        }
        faces.insert(name.to_string(), sides);
        let fresh = t["surfaces"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["address"] == a.as_str())
            .and_then(|s| s["fresh_ice"]["kg_m2_s"].as_f64())
            .unwrap_or(0.0);
        (n > 0.0).then(|| (al / n, f["body.albedo_geometric"].as_f64(), fresh))
    };
    let mut rows = vec![
        "| World | Kernel mean albedo | Measured geometric albedo | Fresh ice, mm per kyr |"
            .to_string(),
    ];
    let mut got = std::collections::BTreeMap::new();
    for w in [
        "Europa",
        "Ganymede",
        "Callisto",
        "Mimas",
        "Enceladus",
        "Tethys",
        "Dione",
        "Rhea",
        "Iapetus",
        "Miranda",
        "Ariel",
        "Umbriel",
        "Titania",
        "Oberon",
        "Triton",
        "Pluto",
        "Charon",
    ] {
        let Some((al, g, f)) = mean(w) else { continue };
        rows.push(format!(
            "| {w} | {al:.3} | {} | {:.3} |",
            g.map_or("none".to_string(), |x| format!("{x:.2}")),
            f / 930.0 * 1.0e6 * sse_core::sheet::YR_JULIAN * 1000.0
        ));
        got.insert(w, al);
    }
    println!("{}", rows.join("\n"));
    assert!(got["Enceladus"] > 0.8, "{}", rows.join("\n"));
    assert!(got["Callisto"] < 0.3, "{}", rows.join("\n"));
    // Nothing feeds a ring round Uranus: its moons keep their lag.
    assert!(got["Umbriel"] < 0.35, "{}", rows.join("\n"));
    // The E ring reaches Tethys; by Iapetus it is gone.
    assert!(got["Tethys"] > 0.7, "{}", rows.join("\n"));
    // IF1: Iapetus is black in front, where it meets Phoebe's dust, and its
    // ice has gone to the back and the poles. (It was one even dark moon,
    // under 0.35 all over, before its dust and its ice moved.) Measured:
    // about 0.05 and 0.6 (Spencer and Denk 2010).
    let side = |v: [f64; 3]| faces["Iapetus"][sse_surface::atlas::face_of(v).0 as usize];
    let (front, back) = (side([0.0, -1.0, 0.0]), side([0.0, 1.0, 0.0]));
    assert!(front < 0.2 && back > 0.5, "front {front}, back {back}");
    // IF3: nitrogen ice and frost keep Pluto and Triton bright: their
    // measured geometric albedos are 0.52 and 0.72. Stained or sooty ground
    // all over reads under 0.35.
    assert!((0.42..0.65).contains(&got["Pluto"]), "{}", rows.join("\n"));
    assert!(got["Triton"] > 0.65, "{}", rows.join("\n"));
    // A moon whose dust comes from no one side keeps its two sides alike.
    let r = faces["Rhea"];
    assert!(r.iter().all(|x| (x - r[0]).abs() < 0.1), "{r:?}");
}

/// GH1: the giants' weather reads their measured own heat (Voyager energy
/// balances), not nothing: Jupiter 5.444 W/m², Neptune 0.434, Uranus barely
/// any; Earth has none. The measured 1 bar temperatures stand as measured.
#[test]
fn giants_weather_reads_their_measured_own_heat() {
    let mut k = open_sol(&[]);
    let heat = |k: &mut crate::Kernel, name: &str| {
        let w = world(k, name);
        let c = send(
            k,
            serde_json::json!({"op":"weather","want":"climate","system":SOL,"body":w["address"]}),
        );
        (
            c["data"]["core"]["conditions"]["internal_flux_w_m2"]
                .as_f64()
                .unwrap_or_else(|| panic!("{name}: {c:.400}")),
            c["data"]["core"]["conditions"]["t_surface_k"]
                .as_f64()
                .unwrap(),
        )
    };
    let (jq, jt) = heat(&mut k, "Jupiter");
    assert!((jq - 5.444).abs() < 1e-9, "Jupiter {jq}");
    assert_eq!(jt, 165.0);
    let (nq, nt) = heat(&mut k, "Neptune");
    assert!((nq - 0.4338).abs() < 1e-9, "Neptune {nq}");
    assert_eq!(nt, 72.0);
    let (uq, _) = heat(&mut k, "Uranus");
    assert!(uq > 0.0 && uq < 0.1, "Uranus {uq}");
    let (sq, _) = heat(&mut k, "Saturn");
    assert!((sq - 2.01).abs() < 1e-9, "Saturn {sq}");
    let (eq, _) = heat(&mut k, "Earth");
    assert_eq!(eq, 0.0);
}

/// PQ15: snow, sea ice and frost follow the date. In the quarter of the
/// year when Earth's northern sea ice reaches furthest, no land beside
/// frozen sea is bare (the thin dark loops of the PQ2b shots were bare low
/// land between the sea-ice and land-ice limits, because nothing laid
/// seasonal snow on it); Mars's northern frost cap reaches far south in its
/// winter and shrinks to the pole in summer. Run with the year phase left
/// out (`set_year_mean_anomaly(None)`) both go red.
#[test]
fn snow_and_frost_follow_the_date() {
    // The snow belt rule is the generated ground's: Earth's measured map (L7) is switched off here. On the real
    // map the model freezes the North Sea and the Pacific at 52 N in winter (no ocean currents carry heat north)
    // while Europe's land beside them stays bare, as it really does, and the polar deserts' thin snow leaves
    // some Arctic coast bare (handover/packages/L7-real-ground.md, findings).
    let mut k = open_sol(&[("earth", "surface.heights", serde_json::json!(""))]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    // Any year will do: the dates step through it by quarters.
    let now = r["at_s"]
        .as_i64()
        // The universe's present (Sol's measured date). A bare "2026 years" counted from the Big Bang put these
        // dates 13.8 Gyr before the measured orbits, where they read 38 km/s for Earth and a year phase stuck
        // near perihelion.
        .unwrap_or_else(crate::clock::present_s);
    let facts = r["facts"].as_object().unwrap().clone();
    // By 2° band of the north: [sea, frozen sea, land, white land] samples.
    // PQ15c: ground samples where lying snow or frost hides only part of the
    // ground (0 < snow < 255), per world: the edge fades rather than ends.
    let fading = std::cell::RefCell::new(std::collections::BTreeMap::<String, usize>::new());
    let mut look = |name: &str, day: f64| -> Vec<[f64; 4]> {
        let (a, _) = facts.iter().find(|(_, f)| f["name"] == name).unwrap();
        let mut tiles = vec![];
        for face in 0..6 {
            for x in 0..2 {
                for y in 0..2 {
                    tiles.push(serde_json::json!({"body":a,"face":face,"level":1,"x":x,"y":y}));
                }
            }
        }
        let at = now + (day * 86400.0) as i64;
        let t = send(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles,"at_s":at}),
        );
        let mut bands = vec![[0.0; 4]; 45];
        for tile in t["tiles"].as_array().unwrap() {
            let key = &tile["key"];
            let face = key["face"].as_u64().unwrap() as u8;
            let (x, y) = (key["x"].as_u64().unwrap(), key["y"].as_u64().unwrap());
            let s = tile["samples"].as_u64().unwrap();
            let total = (s * 2) as f64;
            for j in 0..s {
                for i in 0..s {
                    let idx = (j * s + i) as usize;
                    let u = -1.0 + 2.0 * ((x * s + i) as f64 + 0.5) / total;
                    let v = -1.0 + 2.0 * ((y * s + j) as f64 + 0.5) / total;
                    let d = sse_surface::atlas::direction(face, u, v);
                    let la = sse_core::math::asin(d[2]).to_degrees();
                    if la < 0.0 {
                        continue;
                    }
                    let b = &mut bands[((la / 2.0) as usize).min(44)];
                    let cov = tile["cover"][idx].as_u64().unwrap();
                    // Below the datum is sea only on a world with one: real Mars's northern plains lie
                    // kilometres below its datum (MOLA, L7) and are dry.
                    let sea = cov == 1
                        || (name == "Earth" && tile["elevation_dm"][idx].as_i64().unwrap() < 0);
                    let white = (cov == 4) as u8 as f64;
                    let part = tile["snow"][idx].as_u64().is_some_and(|v| v > 0 && v < 255);
                    if part && !sea {
                        *fading.borrow_mut().entry(name.to_string()).or_default() += 1;
                    }
                    if sea {
                        b[0] += 1.0;
                        b[1] += white;
                    } else {
                        // Land part hidden by snow counts by its part (CR12).
                        let snow = tile["snow"][idx].as_u64().unwrap_or(0) as f64 / 255.0;
                        b[2] += 1.0;
                        b[3] += white.max(snow);
                    }
                }
            }
        }
        bands
    };
    // Bare land in the bands whose sea is mostly frozen, as a share of their
    // land; and the lowest band with white ground.
    let ring = |b: &[[f64; 4]]| {
        let (bare, land) = b
            .iter()
            .filter(|x| x[0] > 0.0 && x[1] > 0.5 * x[0])
            .fold((0.0, 0.0), |a, x| (a.0 + x[2] - x[3], a.1 + x[2]));
        bare / land.max(1.0)
    };
    let frozen = |b: &[[f64; 4]]| b.iter().map(|x| x[1]).sum::<f64>();
    let edge = |b: &[[f64; 4]]| {
        b.iter()
            .position(|x| x[1] + x[3] > 0.5 * (x[0] + x[2]))
            .map(|i| 2.0 * i as f64)
            .unwrap_or(90.0)
    };
    let quarters = |len: f64| (0..4).map(move |q| q as f64 * len / 4.0);
    let earth: Vec<Vec<[f64; 4]>> = quarters(365.25).map(|d| look("Earth", d)).collect();
    let winter = earth
        .iter()
        .max_by(|a, b| frozen(a).total_cmp(&frozen(b)))
        .unwrap();
    let rings: Vec<f64> = earth.iter().map(|b| ring(b)).collect();
    let mars: Vec<f64> = quarters(686.98).map(|d| edge(&look("Mars", d))).collect();
    eprintln!("Earth: bare land beside frozen sea by quarter {rings:?}");
    eprintln!("Mars: lowest mostly white band by quarter {mars:?}");
    assert!(
        ring(winter) < 0.07,
        "bare land beside frozen sea in winter: {rings:?}"
    );
    let low = mars.iter().cloned().fold(90.0, f64::min);
    let high = mars.iter().cloned().fold(0.0, f64::max);
    assert!(low < 60.0, "Mars's northern cap never grows: {mars:?}");
    assert!(high > 75.0, "Mars's northern cap never shrinks: {mars:?}");
    let fading = fading.borrow();
    eprintln!("ground partly hidden by snow or frost, samples: {fading:?}");
    for w in ["Earth", "Mars"] {
        assert!(
            fading.get(w).copied().unwrap_or(0) > 0,
            "{w}'s snow or frost ends at a hard line: {fading:?}"
        );
    }
}

/// PQ15d: Mars's frost cap thins into its ground smoothly. A place under
/// frost reflects ground and frost mixed by the share the frost hides, so its
/// albedo has no jump where that share crosses half and the cover turns to
/// ice (it jumped from the ground's 0.3 to the ice's 0.6 there, which drew
/// the cap's edge as a staircase one sample to a step). Run with the albedo
/// taken from the cover class alone it goes red.
#[test]
fn frost_edge_mixes_ground_and_frost() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let now = r["at_s"]
        .as_i64()
        // The universe's present (Sol's measured date). A bare "2026 years" counted from the Big Bang put these
        // dates 13.8 Gyr before the measured orbits, where they read 38 km/s for Earth and a year phase stuck
        // near perihelion.
        .unwrap_or_else(crate::clock::present_s);
    let facts = r["facts"].as_object().unwrap().clone();
    let (mars, _) = facts.iter().find(|(_, f)| f["name"] == "Mars").unwrap();
    // [snow share 0-255, albedo] of each northern sample.
    let read = |k: &mut crate::Kernel, day: f64| -> Vec<[f64; 2]> {
        let mut tiles = vec![];
        for face in 0..6 {
            for x in 0..2 {
                for y in 0..2 {
                    tiles.push(serde_json::json!({"body":mars,"face":face,"level":1,"x":x,"y":y}));
                }
            }
        }
        let at = now + (day * 86400.0) as i64;
        let t = send(
            k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles,"at_s":at}),
        );
        let mut out = vec![];
        for tile in t["tiles"].as_array().unwrap() {
            let key = &tile["key"];
            let face = key["face"].as_u64().unwrap() as u8;
            let (x, y) = (key["x"].as_u64().unwrap(), key["y"].as_u64().unwrap());
            let s = tile["samples"].as_u64().unwrap();
            let total = (s * 2) as f64;
            for j in 0..s {
                for i in 0..s {
                    let idx = (j * s + i) as usize;
                    let u = -1.0 + 2.0 * ((x * s + i) as f64 + 0.5) / total;
                    let v = -1.0 + 2.0 * ((y * s + j) as f64 + 0.5) / total;
                    let d = sse_surface::atlas::direction(face, u, v);
                    let la = sse_core::math::asin(d[2]).to_degrees();
                    if la < 0.0 {
                        continue;
                    }
                    out.push([
                        tile["snow"][idx].as_u64().unwrap_or(0) as f64,
                        tile["albedo"][idx].as_u64().unwrap() as f64 / 1000.0,
                    ]);
                }
            }
        }
        out
    };
    // The date in Mars's year with the most ground partly under frost.
    let edge = |v: &[[f64; 2]]| v.iter().filter(|x| x[0] > 0.0 && x[0] < 255.0).count();
    let samples = (0..4)
        .map(|q| read(&mut k, q as f64 * 686.98 / 4.0))
        .max_by_key(|v| edge(v))
        .unwrap();
    assert!(edge(&samples) > 1000, "Mars's frost has an edge to read");
    // No jump in albedo where the share crosses half (the cover turns to ice
    // there): just under against just over.
    let mean = |lo: f64, hi: f64| {
        let v: Vec<f64> = samples
            .iter()
            .filter(|x| x[0] >= lo && x[0] < hi)
            .map(|x| x[1])
            .collect();
        (v.iter().sum::<f64>() / v.len().max(1) as f64, v.len())
    };
    let (under, nu) = mean(112.0, 128.0);
    let (over, no) = mean(128.0, 144.0);
    eprintln!("albedo either side of half cover: {under:.3} ({nu}) and {over:.3} ({no})");
    assert!(nu > 0 && no > 0, "samples either side of half cover");
    assert!(
        (over - under).abs() < 0.05,
        "albedo jumps at half cover: {under:.3} to {over:.3}"
    );
}

/// PQ19: Mars's dust mantle follows its winds. Dust settles everywhere and
/// the wind strips it where sand moves (block `sse.surface.dust_mantle`),
/// so some of Mars's bare ground is swept rock, darker than the mantled
/// ground and without the air's rust; the Moon, with no air, has no mantle.
/// With the mantle forced to 1 everywhere (the old even stain) both the
/// dark share and the darkness go red.
#[test]
fn mars_dust_mantle_leaves_swept_rock_dark() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap().clone();
    // Swept share of bare ground by band of latitude (edges in degrees).
    const BANDS: [f64; 7] = [-90.0, -55.0, -30.0, 0.0, 30.0, 55.0, 90.0];
    let by_band = std::cell::RefCell::new([[0.0f64; 2]; 6]);
    let mut look = |name: &str| -> (f64, f64, f64, f64, bool) {
        let (a, _) = facts.iter().find(|(_, f)| f["name"] == name).unwrap();
        let mut tiles = vec![];
        for face in 0..6 {
            tiles.push(serde_json::json!({"body":a,"face":face,"level":0,"x":0,"y":0}));
        }
        let t = send(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles}),
        );
        // Area-weighted bare ground, the part under less than half a
        // mantle, and the mean albedo of each.
        let (mut bare, mut dark, mut a_dark, mut a_dust) = (0.0, 0.0, 0.0, 0.0);
        let mut any = false;
        for tile in t["tiles"].as_array().unwrap() {
            let face = tile["key"]["face"].as_u64().unwrap() as u8;
            let s = tile["samples"].as_u64().unwrap();
            any |= tile.get("dust").is_some();
            for j in 0..s {
                for i in 0..s {
                    let idx = (j * s + i) as usize;
                    if tile["cover"][idx].as_u64().unwrap() != 0 {
                        continue;
                    }
                    let u = -1.0 + 2.0 * (i as f64 + 0.5) / s as f64;
                    let v = -1.0 + 2.0 * (j as f64 + 0.5) / s as f64;
                    let d = sse_surface::atlas::direction(face, u, v);
                    let w = m::cos(m::asin(d[2]));
                    let dust = tile["dust"]
                        .get(idx)
                        .and_then(|x| x.as_u64())
                        .unwrap_or(255) as f64
                        / 255.0;
                    let al = tile["albedo"][idx].as_u64().unwrap() as f64 / 1000.0;
                    bare += w;
                    let lat = m::asin(d[2]).to_degrees();
                    let b = BANDS
                        .windows(2)
                        .position(|e| lat >= e[0] && lat <= e[1])
                        .unwrap_or(5);
                    by_band.borrow_mut()[b][0] += w;
                    if dust < 0.5 {
                        by_band.borrow_mut()[b][1] += w;
                        dark += w;
                        a_dark += w * al;
                    } else {
                        a_dust += w * al;
                    }
                }
            }
        }
        (bare, dark, a_dark, a_dust, any)
    };
    let (bare, dark, a_dark, a_dust, _) = look("Mars");
    let share = dark / bare;
    let (ad, am) = (a_dark / dark.max(1e-9), a_dust / (bare - dark).max(1e-9));
    eprintln!("Mars: swept share of bare ground {share:.3}; albedo swept {ad:.3}, mantled {am:.3}");
    let bands: Vec<f64> = by_band
        .borrow()
        .iter()
        .map(|b| b[1] / b[0].max(1e-9))
        .collect();
    eprintln!("Mars swept share by band, 90S-55S-30S-0-30N-55N-90N: {bands:.2?}");
    // Measured: about a third of Mars is dark (the target in the PQ19 row).
    // PQ19b's seasons' winds and conserved dust gave 34%, W10's wind 44%,
    // PQ19c's slope winds and thermals 39%; the annual band winds alone
    // gave 10%. IC3's honest temperatures slowed the winds to 17%: the floor
    // is 15% until the mantle reads low-wind sand start-up (Alex 7 Dec 2026,
    // fudge register "ic3-dust-swept-short"). Absolute floors.
    assert!(share > 0.15 && share < 0.5, "Mars's swept share {share}");
    assert!(
        ad < am - 0.03,
        "swept rock {ad} is not darker than dust {am}"
    );
    let (_, _, _, _, moon_dust) = look("Moon");
    assert!(!moon_dust, "the airless Moon has a dust mantle");
}

/// P2: each giant's colour seen from above, worked out layer by layer from
/// its own gas mix, decks and hazes. The ice giants come out bluer than
/// the gas giants, whose chromophore warms them.
#[test]
fn giants_colours_come_from_their_gas_mix() {
    let mut k = open_sol(&[]);
    let mut mean = |name: &str| -> [f64; 3] {
        let a = world(&mut k, name)["address"].as_str().unwrap().to_string();
        let w = send(
            &mut k,
            serde_json::json!({"op":"weather","want":"field","system":SOL,"body":a,"colour":true,"n":8}),
        );
        let cells = w["data"]["cells"]
            .as_array()
            .unwrap_or_else(|| panic!("{w:.600}"));
        let mut s = [0.0; 3];
        for c in cells {
            let v = c["seen_rgb"]
                .as_array()
                .unwrap_or_else(|| panic!("{c:.400}"));
            for k in 0..3 {
                s[k] += v[k].as_f64().unwrap() / cells.len() as f64;
            }
        }
        eprintln!("{name} {s:?} said {}", w["data"]["colour_said"]);
        s
    };
    let jupiter = mean("Jupiter");
    let saturn = mean("Saturn");
    let uranus = mean("Uranus");
    let neptune = mean("Neptune");
    let blue = |c: [f64; 3]| c[2] / c[0].max(1e-9);
    assert!(
        blue(uranus) > 1.0 && blue(neptune) > 1.0,
        "ice giants are blue: {uranus:?} {neptune:?}"
    );
    assert!(
        blue(jupiter) < 1.0 && blue(saturn) < 1.0,
        "gas giants are warm: {jupiter:?} {saturn:?}"
    );
}

/// IF3: Pluto's bright plain of nitrogen ice lies where New Horizons saw it,
/// between a red-brown belt and pale land; Triton is pale and a little pink.
/// Both read one chain, `sse.base.frozen-air`, and no other world of ours
/// has such an air. (Before it both were one even brown-grey.)
#[test]
fn pluto_and_triton_wear_their_own_airs_ice() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap().clone();
    let of = |w: &str| {
        let f = facts.iter().find(|(_, f)| f["name"] == w);
        f.unwrap_or_else(|| panic!("{w}")).0.clone()
    };
    let mut look = |w: &str| {
        let a = of(w);
        let tiles: Vec<serde_json::Value> = (0..6)
            .map(|face| serde_json::json!({"body":a,"face":face,"level":0,"x":0,"y":0}))
            .collect();
        let t = send(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles}),
        );
        let sf = t["surfaces"].as_array().unwrap().iter();
        let sf = sf.clone().find(|s| s["address"] == a.as_str()).cloned();
        (sf.unwrap(), t["tiles"].clone())
    };
    // Red, green and blue of 1000 at a place on the globe's own tiles.
    let at = |tiles: &serde_json::Value, lat: f64, lon: f64| -> [f64; 3] {
        let (la, lo) = (lat.to_radians(), lon.to_radians());
        let (c, s) = (sse_core::math::cos, sse_core::math::sin);
        let d = [c(la) * c(lo), c(la) * s(lo), s(la)];
        let (face, u, v) = sse_surface::atlas::face_of(d);
        let t = &tiles[face as usize];
        let top = t["top_rgb"].as_array().unwrap();
        let n = ((top.len() / 3) as f64).sqrt() as usize;
        let i = |x: f64| (((x + 1.0) / 2.0 * n as f64) as usize).min(n - 1);
        let q = i(v) * n + i(u);
        [0, 1, 2].map(|c| top[3 * q + c].as_f64().unwrap())
    };
    let (sf, tiles) = look("Pluto");
    let share = sf["frozen_air"]["plain_share"].as_f64().unwrap();
    assert!((0.03..0.06).contains(&share), "{share}");
    // Sputnik Planitia, the belt far from it, and the north.
    let (plain, belt, north) = (
        at(&tiles, 22.0, 176.0),
        at(&tiles, 0.0, 60.0),
        at(&tiles, 70.0, 60.0),
    );
    let told = format!("plain {plain:?} belt {belt:?} north {north:?}");
    assert!(plain[1] > 850.0, "{told}");
    assert!(belt[1] < 300.0 && belt[0] > 1.5 * belt[2], "{told}");
    assert!(north[1] > 650.0 && north[1] < plain[1], "{told}");
    // The stain that covered it all is not laid a second time.
    let stains = sf["stains"].to_string();
    assert!(!stains.contains("tholin"), "{stains}");
    let (sf, tiles) = look("Triton");
    assert!(sf["frozen_air"].is_object());
    for lon in [0.0, 90.0, 180.0, 270.0] {
        let c = at(&tiles, 5.0, lon);
        assert!(c[1] > 700.0 && c[0] > 0.97 * c[2], "{lon}: {c:?}");
    }
    for w in ["Mars", "Io", "Titan", "Callisto", "Charon"] {
        let sf = look(w).0;
        assert!(sf["frozen_air"].is_null(), "{w}: {}", sf["frozen_air"]);
    }
}

/// PQ10a: the top layer of open airless ice, per world: what radiation has
/// made of the organics its fresh ice carries, and the colour that gives.
/// Printed for the eye; gated only where the physics holds today (the belts
/// carry fast electrons only, and Saturn's ring is fed too strongly, HF6).
#[test]
fn top_layer_colours_icy_ground() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap().clone();
    let surfaces = r["surfaces"].as_array().unwrap().clone();
    let mut rows = vec![
        "| World | Belts W/m² | Dust % | Red % | Dark % | R 650 | G 550 | B 450 | Tiles R/B |"
            .to_string(),
    ];
    let mut got = std::collections::BTreeMap::new();
    for w in [
        "Europa",
        "Ganymede",
        "Callisto",
        "Mimas",
        "Enceladus",
        "Tethys",
        "Dione",
        "Rhea",
        "Iapetus",
        "Miranda",
        "Ariel",
        "Umbriel",
        "Titania",
        "Oberon",
        "Triton",
        "Charon",
    ] {
        let Some((a, _)) = facts.iter().find(|(_, f)| f["name"] == w) else {
            continue;
        };
        let Some(sf) = surfaces.iter().find(|s| s["address"] == a.as_str()) else {
            continue;
        };
        let tiles: Vec<serde_json::Value> = (0..6)
            .map(|face| serde_json::json!({"body":a,"face":face,"level":0,"x":0,"y":0}))
            .collect();
        let t = send(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles":tiles}),
        );
        let (mut rb, mut n) = ([0.0; 3], 0.0);
        for tile in t["tiles"].as_array().unwrap() {
            let Some(top) = tile["top_rgb"].as_array() else {
                continue;
            };
            for c in top.chunks(3) {
                if c[1].as_f64().unwrap_or(0.0) > 0.0 {
                    for (x, v) in rb.iter_mut().zip(c) {
                        *x += v.as_f64().unwrap() / 1000.0;
                    }
                    n += 1.0;
                }
            }
        }
        let tl = &sf["top_layer"];
        let pct = |k: &str| {
            tl["shares"][k]
                .as_f64()
                .map_or("-".into(), |x| format!("{:.3}", x * 100.0))
        };
        let rgb = |i: usize| {
            tl["reflectance_650_550_450"][i]
                .as_f64()
                .unwrap_or(f64::NAN)
        };
        let tiles_rb = if n > 0.0 { rb[0] / rb[2] } else { f64::NAN };
        rows.push(format!(
            "| {w} | {} | {} | {} | {} | {:.3} | {:.3} | {:.3} | {:.3} |",
            sf["radiation"]["belt_w_m2"]
                .as_f64()
                .map_or("-".into(), |x| format!("{x:.2e}")),
            pct("dust"),
            pct("red"),
            pct("dark"),
            rgb(0),
            rgb(1),
            rgb(2),
            tiles_rb
        ));
        let mut tl = tl.clone();
        tl["lines_red"] = sf["tide_cracks"]["stain_red_share"].clone();
        got.insert(w, (tl, n, tiles_rb));
    }
    let table = rows.join("\n");
    println!("{table}");
    // Every open-ice world's tiles carry the layer's colour.
    for w in ["Europa", "Callisto", "Enceladus", "Rhea", "Umbriel"] {
        assert!(
            got[w].1 > 0.0,
            "{w} has no top-layer colour on its tiles\n{table}"
        );
    }
    // Jupiter's particles redden Europa's ice; Callisto, far out with
    // little energy and almost no fresh ice to carry organics, far less.
    // IF2: Europa's slow spray lands beside its cracks, so the red is there.
    let red = |w: &str| {
        got[w].0["shares"]["red"].as_f64().unwrap_or(0.0)
            + got[w].0["shares"]["dark"].as_f64().unwrap_or(0.0)
            + got[w].0["lines_red"].as_f64().unwrap_or(0.0)
    };
    assert!(red("Europa") > 0.0, "{table}");
    assert!(red("Callisto") < red("Europa") / 100.0, "{table}");
    // PQ10c: the plasma strikes Europa's trailing face with more energy,
    // which turns more of its snow's organics red, so that face is darker
    // and redder than its leading face (design section 10). Io's sulphur is
    // worked out but not drawn yet (fudge `pq10c-sulphur-not-drawn`), so the
    // difference is small.
    let face = |w: &str, f: &str, i: usize| {
        got[w].0[f]["reflectance_650_550_450"][i]
            .as_f64()
            .unwrap_or(f64::NAN)
    };
    let mut faces = vec!["| World | Face | Sulphur % | R 650 | G 550 | B 450 |".to_string()];
    for w in ["Io", "Europa", "Ganymede", "Callisto"] {
        let Some(g) = got.get(w) else { continue };
        for f in ["trailing", "leading"] {
            if g.0[f].is_null() {
                continue;
            }
            faces.push(format!(
                "| {w} | {f} | {:.3} | {:.3} | {:.3} | {:.3} |",
                g.0[f]["shares"]["sulphur"].as_f64().unwrap_or(0.0) * 100.0,
                face(w, f, 0),
                face(w, f, 1),
                face(w, f, 2)
            ));
        }
    }
    let faces = faces.join("\n");
    println!("{faces}");
    assert!(
        face("Europa", "trailing", 1) < face("Europa", "leading", 1),
        "{faces}"
    );
    assert!(
        face("Europa", "trailing", 0) / face("Europa", "trailing", 2)
            > face("Europa", "leading", 0) / face("Europa", "leading", 2),
        "{faces}"
    );
}

/// GU3d (Alex 6 Dec, "yes to both", "players and GMs can rename any feature,
/// just over type"): the catalogued Mars says, as a pack fact, how finely it
/// is charted, so its big features start known and small ones wait to be
/// found; a name typed over a feature's address (`rename`, or a seat's
/// `rename` intent) is the name every read shows, and taking it away puts the
/// generated one back.
#[test]
fn catalogued_features_start_known_and_typed_names_win() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let mars = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Mars")
        .map(|(a, _)| a.clone())
        .unwrap();
    let read = |k: &mut crate::Kernel, min: f64, radius: f64| {
        let r = send(
            k,
            serde_json::json!({"op":"read_ground_character","system":SOL,"body":mars,"quick":true,
                "site":{"lat_deg":31.3,"lon_deg":20.6,"radius_m":radius,"min_size_m":min}}),
        );
        assert_eq!(r["type"], "ground_read", "{r}");
        r["ground"].clone()
    };
    // Keyed small features: known exactly from the charted 15 m up.
    let g = read(&mut k, 5.0, 2500.0);
    let small = g["landforms"]["landforms"].as_array().unwrap();
    assert!(!small.is_empty(), "{g}");
    let mut seen = [false; 2];
    for p in small {
        let big = p["size_m"].as_f64().unwrap() >= 15.0;
        assert_eq!(p["label"]["known"], big, "{p}");
        seen[big as usize] = true;
    }
    assert_eq!(seen, [true, true], "both sides of the charted size");
    // A region scan: every stamped feature is far above 15 m.
    let g = read(&mut k, 400.0, 400_000.0);
    let stamped = g["landforms"]["stamped"].as_array().unwrap();
    assert!(!stamped.is_empty(), "{g}");
    assert!(stamped.iter().all(|p| p["label"]["known"] == true), "{g}");
    // Prominence decides notable: the feature's height over the land's own
    // bumps at its size.
    for p in stamped {
        let prom = p["height_m"].as_f64().unwrap().abs() / p["relief_m"].as_f64().unwrap();
        assert_eq!(p["label"]["notable"], prom >= 3.0, "{p}");
    }
    // Over-type one.
    let l = stamped[0]["label"].clone();
    let r = send(
        &mut k,
        serde_json::json!({"op":"rename","address":l["address"],"text":"Hope Mesa","at_s":0}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let g = read(&mut k, 400.0, 400_000.0);
    let named = |g: &serde_json::Value| {
        g["landforms"]["stamped"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["label"]["id"] == l["id"])
            .map(|p| p["label"]["name"].clone())
            .unwrap()
    };
    assert_eq!(named(&g), "Hope Mesa");
    // The same through a seat's intent; no text puts the generated name back.
    let r = send(
        &mut k,
        serde_json::json!({"op":"send_intent","seat":"gm","at_s":0,
            "intent":{"kind":"rename","address":l["address"],"at_yr":0}}),
    );
    assert_eq!(r["decision"]["action"], "apply", "{r}");
    let g = read(&mut k, 400.0, 400_000.0);
    assert_eq!(named(&g), l["name"]);
}

/// The catalogued Earth, read as the app reads it, grows a solid inner core
/// from its own core history (TE1 found it liquid at every age: iron melted
/// on face-centred iron's line carried far past its triple point, against a
/// constant-expansion adiabat). Absolute: real Earth's is 1,221 km (PREM).
#[test]
fn catalogued_earth_has_a_solid_inner_core() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":"u:home/sys:sol"}),
    );
    let addr = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Earth")
        .map(|(a, _)| a.clone())
        .expect("Earth");
    let (_, _, b, _) = k
        .body_conditions("u:home/sys:sol", &addr, None)
        .expect("Earth's conditions");
    let env = sse_surface::envelope(&sse_surface::scenario::settings(), &b);
    let c = env.core.expect("an iron core");
    let now = c
        .steps
        .iter()
        .rfind(|s| s.t_gyr <= b.age_gyr)
        .expect("today");
    assert!(
        (600.0..2400.0).contains(&now.inner_core_km),
        "inner core {:.0} km today in a {:.0} km core",
        now.inner_core_km,
        c.core_radius_km
    );
    assert!(c.dynamo_now, "{}", c.why_now);
    let born: Vec<_> = c
        .events
        .iter()
        .filter(|e| e.kind == "inner-core-birth")
        .map(|e| b.age_gyr - e.t_gyr)
        .collect();
    assert!(
        born.len() == 1 && born[0] > 0.0 && born[0] < 2.0,
        "inner core born {born:?} Gyr ago"
    );
}

/// L4: Uranus is the paler of the ice giants in green and Neptune the bluer (Irwin et al. 2022, at the
/// reflectance peaks Neptune is slightly less bright; Irwin et al. 2024 in true colour), from the deep methane the
/// hazes' fit was made with and Uranus's thicker methane-level haze. Saturn's sunlight-made haze leaves its two
/// poles different colours away from an equinox (here, the date the field is read at).
#[test]
fn ice_giants_green_order_and_saturns_seasonal_haze() {
    let mut k = open_sol(&[]);
    let mean = |k: &mut crate::Kernel, n: &str| -> [f64; 3] {
        let a = world(k, n)["address"].as_str().unwrap().to_string();
        let mut s = [0.0; 3];
        let mut c = 0.0;
        for f in 0..6 {
            let w = send(
                k,
                serde_json::json!({"op":"weather","want":"field","system":SOL,"body":a,"colour":true,"n":8,"tile":[f,0,0,0]}),
            );
            for cell in w["data"]["cells"].as_array().unwrap() {
                let lat = cell["lat_deg"].as_f64().unwrap();
                let wt = if n == "Saturn" {
                    if lat > 50.0 {
                        1.0
                    } else if lat < -50.0 {
                        -1.0
                    } else {
                        0.0
                    }
                } else {
                    1.0
                };
                for i in 0..3 {
                    s[i] += wt * cell["seen_rgb"][i].as_f64().unwrap();
                }
                c += wt.abs();
            }
        }
        s.map(|x| x / c)
    };
    let u = mean(&mut k, "Uranus");
    let n = mean(&mut k, "Neptune");
    assert!(u[1] > n[1], "green Uranus {u:?} Neptune {n:?}");
    assert!(
        n[2] / n[1] > u[2] / u[1],
        "blue/green Uranus {u:?} Neptune {n:?}"
    );
    // North minus south over latitudes beyond 50 degrees: not the same colour.
    let s = mean(&mut k, "Saturn");
    assert!(s[2].abs() > 0.02, "Saturn's poles alike in blue: {s:?}");
}

/// The giants' colours from their gas mix, checked against what is seen (9 Dec 2026, Alex: "why are the colour
/// still off"). Observed: Mallama, Krobusek and Pavlov 2017 (Icarus 282, 19; arXiv 1609.05048) table 7, geometric
/// albedos in Johnson B (436 nm), V (549 nm) and Cousins Rc (641 nm), with Saturn's globe alone from Mallama 2017
/// (arXiv 1701.00256) table 2. The kernel gives each cell's reflectance seen from straight above in linear sRGB, so
/// its blue/green and red/green stand against B/V and Rc/V, and a Lambert disc of its mean green sends back 2/3 of
/// it at full phase, against V. Jupiter and Saturn sit within 5% of the ratios; Uranus and Neptune come out 9 to
/// 24% too blue (their red falls steeply between the sRGB red channel's and Rc's wavelengths, and Neptune's red is
/// known too dark: sse4-giants-faces-l4), so they are held to the wider band until that is closed.
#[test]
fn giants_colours_stand_against_observed_albedos() {
    let mut k = open_sol(&[]);
    // (name, B, V, Rc, ratio tolerance)
    let seen = [
        ("Jupiter", 0.443, 0.538, 0.513, 0.10),
        ("Saturn", 0.339, 0.517, 0.553, 0.10),
        ("Uranus", 0.561, 0.488, 0.264, 0.30),
        ("Neptune", 0.562, 0.442, 0.226, 0.30),
    ];
    for (n, b_obs, v_obs, r_obs, tol) in seen {
        let a = world(&mut k, n)["address"].as_str().unwrap().to_string();
        let mut m = [0.0; 3];
        let mut c = 0.0;
        for f in 0..6 {
            let w = send(
                &mut k,
                serde_json::json!({"op":"weather","want":"field","system":SOL,"body":a,"colour":true,"n":8,"tile":[f,0,0,0]}),
            );
            for cell in w["data"]["cells"].as_array().unwrap() {
                for (i, x) in m.iter_mut().enumerate() {
                    *x += cell["seen_rgb"][i].as_f64().unwrap();
                }
                c += 1.0;
            }
        }
        let m = m.map(|x| x / c);
        let near = |got: f64, want: f64, t: f64| (got / want - 1.0).abs() <= t;
        assert!(
            near(m[2] / m[1], b_obs / v_obs, tol),
            "{n} blue/green {:.3} against B/V {:.3} ({m:.3?})",
            m[2] / m[1],
            b_obs / v_obs
        );
        assert!(
            near(m[0] / m[1], r_obs / v_obs, tol),
            "{n} red/green {:.3} against Rc/V {:.3} ({m:.3?})",
            m[0] / m[1],
            r_obs / v_obs
        );
        assert!(
            near(2.0 / 3.0 * m[1], v_obs, 0.2),
            "{n} as a Lambert disc sends back {:.3} in green against V {:.3} ({m:.3?})",
            2.0 / 3.0 * m[1],
            v_obs
        );
    }
}

/// Ceres and Pluto stand where JPL Horizons puts them (11 Dec 2026): with no
/// motion series of their own they once took a drawn phase, which moved when
/// the universe's present was re-based (TP2) and put Ceres's pin over Mars.
/// Now each carries Horizons' osculating elements at 2026-01-01 TDB, dated
/// after the present (`orbit.epoch_from_present`). The check positions are
/// Horizons' own vectors (scripts/sol-horizons-elements.json, Sun-centred,
/// J2000 ecliptic), at the epoch and about one and one and a half years on;
/// a two-body orbit holds them to well under a tenth of a degree.
#[test]
fn ceres_and_pluto_stand_where_horizons_puts_them() {
    let mut k = open_sol(&[]);
    let file: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("scripts/sol-horizons-elements.json")).unwrap(),
    )
    .unwrap();
    let anchor = crate::clock::present_s();
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let names: std::collections::BTreeMap<String, String> = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .filter_map(|(a, f)| Some((f["name"].as_str()?.to_lowercase(), a.clone())))
        .collect();
    for (id, limit_m) in [("ceres", 3.0e8), ("pluto", 4.0e9)] {
        let b = &file["bodies"][id];
        let rows = b["vectors_km"].as_array().unwrap();
        let at: Vec<i64> = rows
            .iter()
            .map(|v| crate::motion::at_s(v[0].as_str().unwrap().parse().unwrap(), anchor))
            .collect();
        let addr = &names[id];
        let p = send(
            &mut k,
            serde_json::json!({"op":"orbits_at","system":SOL,"at_s":at}),
        );
        let me = p["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == addr.as_str())
            .unwrap_or_else(|| panic!("{id} at {addr} not placed: {p}"));
        assert_ne!(
            me["phase_source"], "resolved",
            "{id}'s phase is measured, not drawn"
        );
        for (row, got) in rows.iter().zip(me["at"].as_array().unwrap()) {
            let want: Vec<f64> = (1..4)
                .map(|i| row[i].as_str().unwrap().parse::<f64>().unwrap() * 1e3)
                .collect();
            let off = (0..3)
                .map(|i| {
                    let d = got["r_m"][i].as_f64().unwrap() - want[i];
                    d * d
                })
                .sum::<f64>()
                .sqrt();
            let r = want.iter().map(|x| x * x).sum::<f64>().sqrt();
            assert!(
                off < limit_m,
                "{id} at JD {}: {:.0} km from Horizons ({:.4} degrees)",
                row[0],
                off / 1e3,
                (off / r).to_degrees()
            );
        }
    }
}

/// A giant's mean reflectance at `nm` by 2 degree band of latitude, south to north, over its six faces.
fn by_latitude<const N: usize>(name: &str, nm: [f64; N]) -> Vec<(f64, [f64; N])> {
    let mut k = open_sol(&[]);
    let a = world(&mut k, name)["address"].as_str().unwrap().to_string();
    let (cj, _, _, _) = k.body_conditions(SOL, &a, None).unwrap();
    let c: sse_climate::Conditions = serde_json::from_value(cj).unwrap();
    let block = crate::weather::rule_block();
    let mut bins = [([0.0; N], 0.0); 90];
    for f in 0..6u8 {
        let key = sse_surface::atlas::TileKey::new(f, 0, 0, 0).unwrap();
        let t = sse_weather::WeatherBlock::field(
            &block,
            &c,
            sse_weather::Date { day: 0.0 },
            key,
            48,
            &[],
        );
        let r = crate::giant_colour::reflectance_at_nm(
            &block.giants,
            &c,
            &k.observe.reference,
            &t.cells,
            &nm,
        )
        .unwrap();
        for (cell, v) in t.cells.iter().zip(&r) {
            let b = (((cell.lat_deg + 90.0) / 2.0) as usize).min(89);
            for (acc, x) in bins[b].0.iter_mut().zip(v) {
                *acc += x;
            }
            bins[b].1 += 1.0;
        }
    }
    bins.iter()
        .enumerate()
        .filter(|(_, b)| b.1 > 0.0)
        .map(|(i, b)| (i as f64 * 2.0 - 89.0, b.0.map(|x| x / b.1)))
        .collect()
}

/// Jupiter's belts and zones weaken away from the equator, as Hubble sees them (OPAL 2015, F502N): the spread of
/// green across 35 to 50 degrees, both sides, is under half the spread across 5 to 20, and 20 to 35 lies between. From one law
/// (`sse.weather.band_overturning`), not fitted to these latitudes. Until 1 Jan 2027 it was as strong at 45 degrees
/// as beside the equator.
#[test]
fn jupiters_bands_weaken_from_the_equator_as_hubble_sees() {
    let rows = by_latitude("Jupiter", [395.0, 502.0, 631.0]);
    for (lat, v) in &rows {
        eprintln!("row {lat} {:.3} {:.3} {:.3}", v[0], v[1], v[2]);
    }
    let spread = |lo: f64, hi: f64| {
        let mut g: Vec<f64> = rows
            .iter()
            .filter(|(l, _)| l.abs() >= lo && l.abs() <= hi)
            .map(|(_, v)| v[1])
            .collect();
        g.sort_by(f64::total_cmp);
        let n = g.len();
        let mean = g.iter().sum::<f64>() / n as f64;
        (g[n * 9 / 10] - g[n / 10]) / mean
    };
    let (near, mid, far) = (spread(5.0, 20.0), spread(20.0, 35.0), spread(35.0, 50.0));
    eprintln!("spread of green: {near:.3} near the equator (Hubble 0.34), {mid:.3} (0.14), {far:.3} (0.10)");
    assert!(near >= 0.20, "the equator's bands are too faint: {near:.3}");
    // A known gap: 0.206 against Hubble's 0.14 (Alex, 1 Jan 2027: merge with it logged). Do not raise it.
    assert!(
        mid <= 0.21,
        "the bands at 20 to 35 degrees are too strong: {mid:.3}"
    );
    assert!(
        far <= 0.15,
        "the bands at 35 to 50 degrees are too strong: {far:.3}"
    );
}

/// Prints what each thing in the air takes from a giant's light at the equator and 11 N; not a check.
#[test]
#[ignore]
fn giant_spectra() {
    let mut k = open_sol(&[]);
    let nm: Vec<f64> = (0..33).map(|i| 390.0 + 10.0 * i as f64).collect();
    for name in ["Jupiter", "Saturn"] {
        let a = world(&mut k, name)["address"].as_str().unwrap().to_string();
        let (cj, _, _, _) = k.body_conditions(SOL, &a, None).unwrap();
        let c: sse_climate::Conditions = serde_json::from_value(cj).unwrap();
        let block = crate::weather::rule_block();
        let key = sse_surface::atlas::TileKey::new(0, 0, 0, 0).unwrap();
        let t = sse_weather::WeatherBlock::field(
            &block,
            &c,
            sse_weather::Date { day: 0.0 },
            key,
            48,
            &[],
        );
        for want in [0.0, 11.0, 24.0] {
            let cell = t
                .cells
                .iter()
                .min_by(|p, q| {
                    (p.lat_deg - want)
                        .abs()
                        .total_cmp(&(q.lat_deg - want).abs())
                })
                .unwrap()
                .clone();
            println!(
                "CELL {name} {want} {}",
                serde_json::to_string(&cell).unwrap()
            );
            let mut kinds: Vec<String> = cell.aerosols.iter().map(|x| x.kind.clone()).collect();
            kinds.insert(0, "all".into());
            kinds.push("none".into());
            for kind in kinds {
                let mut x = cell.clone();
                match kind.as_str() {
                    "all" => {}
                    "none" => x.aerosols.clear(),
                    k => x.aerosols.retain(|y| y.kind != k),
                }
                let r = crate::giant_colour::reflectance_at_nm(
                    &block.giants,
                    &c,
                    &k.observe.reference,
                    &[x],
                    &nm,
                )
                .unwrap();
                let v: Vec<f64> = r[0].iter().map(|y| (y * 1000.0).round() / 1000.0).collect();
                println!("SPEC {name} {want} without {kind} {v:?}");
            }
        }
    }
}

/// Jupiter's belts against its zones, by latitude and colour, held to Hubble's OPAL maps (Simon et al., HST GO13937,
/// 2015a, zonal medians of the Minnaert-corrected global maps, doi 10.17909/T9G593, CC BY 4.0): the Equatorial Zone's
/// reflectance and the North Equatorial Belt's against the zone's at 395, 502 and 631 nm. The disc's mean colour
/// (`giants_colours_stand_against_observed_albedos`) cannot see this: belts and zones the same colour gave the right
/// mean (13 Dec 2026, the pale bands). The bounds are the model's honest reach, not the data's error: its zones are
/// still too absorbing in green for their violet (the chromophore's one index, Braude et al. 2020, serves both).
#[test]
fn jupiters_belts_and_zones_stand_against_hubble() {
    use sse_weather::WeatherBlock;
    let mut k = open_sol(&[]);
    let a = world(&mut k, "Jupiter")["address"]
        .as_str()
        .unwrap()
        .to_string();
    let (cj, _, _, _) = k.body_conditions(SOL, &a, None).unwrap();
    let c: sse_climate::Conditions = serde_json::from_value(cj).unwrap();
    let block = crate::weather::rule_block();
    let nm = [395.0, 502.0, 631.0];
    // Mean reflectance by 2 degree band of latitude, over the six faces.
    let mut bins = vec![([0.0; 3], 0.0); 90];
    for f in 0..6u8 {
        let key = sse_surface::atlas::TileKey::new(f, 0, 0, 0).unwrap();
        let t = block.field(&c, sse_weather::Date { day: 0.0 }, key, 24, &[]);
        let r = crate::giant_colour::reflectance_at_nm(
            &block.giants,
            &c,
            &k.observe.reference,
            &t.cells,
            &nm,
        )
        .unwrap();
        for (cell, v) in t.cells.iter().zip(&r) {
            let b = (((cell.lat_deg + 90.0) / 2.0) as usize).min(89);
            for (acc, x) in bins[b].0.iter_mut().zip(v) {
                *acc += x;
            }
            bins[b].1 += 1.0;
        }
    }
    let band = |lo: f64, hi: f64| -> Vec<[f64; 3]> {
        (0..90)
            .filter(|&b| {
                let lat = b as f64 * 2.0 - 89.0;
                lat >= lo && lat <= hi && bins[b].1 > 0.0
            })
            .map(|b| bins[b].0.map(|x| x / bins[b].1))
            .collect()
    };
    // The zone: its brightest row in green within 4 degrees of the equator; the belt: the darkest in green, 4 to 20 N.
    let zone = band(-4.0, 4.0)
        .into_iter()
        .max_by(|x, y| x[1].total_cmp(&y[1]))
        .unwrap();
    let belt = band(4.0, 20.0)
        .into_iter()
        .min_by(|x, y| x[1].total_cmp(&y[1]))
        .unwrap();
    let opal_zone = [0.609, 0.859, 0.869];
    let opal_belt = [0.340, 0.539, 0.686];
    for i in 0..3 {
        let ratio = belt[i] / zone[i];
        let want = opal_belt[i] / opal_zone[i];
        eprintln!("{} nm: zone {:.3} (Hubble {:.3}), belt {:.3} (Hubble {:.3}), belt over zone {ratio:.3} (Hubble {want:.3})", nm[i], zone[i], opal_zone[i], belt[i], opal_belt[i]);
        // 0.10: the 13 Dec state (green 0.76 against 0.63, belts too faint to see on screen) fails it.
        assert!(
            (ratio - want).abs() <= 0.10,
            "{} nm: the belt over the zone {ratio:.3} against Hubble's {want:.3}",
            nm[i]
        );
        // The belt itself within 10% of Hubble's at every wavelength (13 Dec: 12% too light in green).
        assert!(
            (belt[i] / opal_belt[i] - 1.0).abs() <= 0.10,
            "{} nm: the belt {:.3} against Hubble's {:.3}",
            nm[i],
            belt[i],
            opal_belt[i]
        );
        assert!(
            (zone[i] / opal_zone[i] - 1.0).abs() <= 0.10,
            "{} nm: the zone {:.3} against Hubble's {:.3}",
            nm[i],
            zone[i],
            opal_zone[i]
        );
    }
    // A broad North Equatorial Belt, as Hubble's (about 7 to 18N, 11 degrees): the run of 2 degree rows around the
    // darkest that stay darker in green than halfway between it and the zone. The bands spaced in sin(latitude)
    // before 14 Dec 2026 gave belts about 4 degrees wide.
    let rows = band(0.0, 30.0);
    let darkest = (0..rows.len())
        .min_by(|&x, &y| rows[x][1].total_cmp(&rows[y][1]))
        .unwrap();
    let half = 0.5 * (rows[darkest][1] + zone[1]);
    let mut lo = darkest;
    while lo > 0 && rows[lo - 1][1] < half {
        lo -= 1;
    }
    let mut hi = darkest;
    while hi + 1 < rows.len() && rows[hi + 1][1] < half {
        hi += 1;
    }
    let wide = 2.0 * (hi - lo + 1) as f64;
    eprintln!(
        "the darkest belt north of the equator is {wide:.0} degrees wide (Hubble's about 11)"
    );
    assert!(
        wide >= 6.0,
        "the belt is {wide:.0} degrees wide, Hubble's about 11"
    );
}

/// Earth's place in its year at the dates a season is drawn for: from the
/// universe's present, a quarter-year on moves it a quarter turn, at its own
/// speed (29.3 to 30.3 km/s). A date counted from the Big Bang instead of
/// the present gave 38 km/s and a phase stuck near 0 (15 Dec 2026).
#[test]
fn earths_year_turns_a_quarter_each_quarter() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap();
    let (earth, _) = facts.iter().find(|(_, f)| f["name"] == "Earth").unwrap();
    let now = r["at_s"].as_i64().unwrap_or_else(crate::clock::present_s);
    let quarter = sse_core::math::round(sse_core::sheet::YR_JULIAN / 4.0) as i64;
    let times: Vec<i64> = (0..5)
        .flat_map(|q| [now + q * quarter - 60, now + q * quarter + 60])
        .collect();
    let o = send(
        &mut k,
        serde_json::json!({"op":"orbits_at","system":SOL,"at_s":times}),
    );
    let e = o["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["address"] == earth.as_str())
        .unwrap()
        .clone();
    let at = e["at"].as_array().unwrap();
    let r_of = |i: usize| -> [f64; 3] { [0, 1, 2].map(|j| at[i]["r_m"][j].as_f64().unwrap()) };
    let mut last: Option<f64> = None;
    for q in 0..5 {
        let (a, b) = (r_of(2 * q), r_of(2 * q + 1));
        let v = sse_core::math::sqrt((0..3).map(|j| (b[j] - a[j]) * (b[j] - a[j])).sum::<f64>())
            / 120.0;
        assert!(
            (29_200.0..30_400.0).contains(&v),
            "quarter {q}: Earth at {v:.0} m/s"
        );
        let ph = at[2 * q]["phase_deg"].as_f64().unwrap();
        if let Some(p) = last {
            let step = (ph - p).rem_euclid(360.0);
            assert!(
                (80.0..100.0).contains(&step),
                "quarter {q}: Earth moved {step:.1} degrees in a quarter-year"
            );
        }
        last = Some(ph);
    }
}

/// BM1: a base told only which world it stands on reads that world's own air,
/// sunlight, day and radiation. Absolute: the Moon's day is 29.5 days and its
/// open ground takes a third of a sievert a year or so (Lunar Lander Neutrons
/// and Dosimetry: 1.37 mSv a day); Mars's day is 88,775 s.
/// BM4: what holds a floating base up, by the air each world really has.
#[test]
fn a_floating_base_is_held_up_by_its_worlds_own_air() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let at = |name: &str| {
        let facts = r["facts"].as_object().unwrap();
        let found = facts.iter().find(|(_, f)| f["name"] == name);
        found.unwrap_or_else(|| panic!("{name}")).0.clone()
    };
    let mut ask = |name: &str, bar: f64, fill: Option<&str>| {
        let mut q = serde_json::json!({"op":"base_sums","population":16,"latitude_deg":0,
            "world":at(name),"aloft_bar":bar,"wares":["gas"],"power":["fission"]});
        if let Some(f) = fill {
            q["fill"] = f.into();
        }
        let r = send(&mut k, q);
        if std::env::var("SSE_SHOW").is_ok() {
            println!(
                "{name} {bar} {fill:?} {} {} {}",
                r["sums"]["aloft"], r["sums"]["lift"], r["sums"]["reactor_heat_w"]
            );
        }
        r
    };
    let n = |r: &serde_json::Value, a: &str, b: &str| {
        r["sums"][a][b]
            .as_f64()
            .unwrap_or_else(|| panic!("{a} {b}: {r}"))
    };
    // Venus: where it is as warm as a room, about 50 km up, breathed air
    // floats in the carbon dioxide, and the people live in the balloon.
    let venus = ask("Venus", 0.0, None);
    assert_eq!(venus["sums"]["lift"]["fill"], "air", "{venus}");
    assert!(
        (45_000.0..62_000.0).contains(&n(&venus, "aloft", "z_m")),
        "{venus}"
    );
    assert!((n(&venus, "aloft", "t_k") - 294.0).abs() < 1.0);
    // Deeper is denser, so the same load takes a smaller envelope.
    let high = ask("Venus", 0.2, Some("he"));
    let low = ask("Venus", 5.0, Some("he"));
    assert!(n(&low, "lift", "radius_m") < 0.6 * n(&high, "lift", "radius_m"));
    // Jupiter and Saturn: nothing is much lighter than hydrogen and helium,
    // so the envelope is hot, and big, and kept so by its reactor.
    for giant in ["Jupiter", "Saturn"] {
        let g = ask(giant, 0.0, None);
        assert_eq!(g["sums"]["lift"]["fill"], "hot", "{g}");
        assert!(n(&g, "lift", "heat_w") > 1e6, "{g}");
        assert!(g["sums"]["reactor_heat_w"].as_f64().unwrap() >= n(&g, "lift", "heat_w"));
        assert!(n(&g, "aloft", "wind_m_s").abs() > 10.0, "{g}");
        // Helium sinks there. It is said, not refused.
        let he = ask(giant, 0.0, Some("he"));
        assert!(he["sums"]["lift"]["radius_m"].is_null(), "{he}");
        assert!(he["sums"]["lift"]["implausible"].is_string(), "{he}");
    }
    // Air with oxygen in it is no place for hydrogen.
    assert_eq!(ask("Earth", 0.5, None)["sums"]["lift"]["fill"], "he");
    // The levels it can be asked for end where the air does.
    let titan = ask("Titan", 50.0, None);
    assert!(n(&titan, "aloft", "p_bar") < 1.5, "{titan}");
    assert_eq!(ask("Moon", 1.0, None)["code"], "no_air");
}

#[test]
fn a_base_reads_its_worlds_open_ground() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let at = |name: &str| {
        let (a, _) = r["facts"]
            .as_object()
            .unwrap()
            .iter()
            .find(|(_, f)| f["name"] == name)
            .unwrap_or_else(|| panic!("{name}"));
        a.clone()
    };
    let mut ask = |name: &str| {
        let r = send(
            &mut k,
            serde_json::json!({"op":"base_sums","population":20,"latitude_deg":10,"world":at(name)}),
        );
        assert_eq!(r["type"], "base_sums_are", "{name}: {r}");
        r["sums"].clone()
    };
    let near = |s: &serde_json::Value, f: &str, want: f64, by: f64| {
        let x = s[f].as_f64().unwrap_or_else(|| panic!("{f}: {s}"));
        assert!((x / want - 1.0).abs() < by, "{f} {x}, want {want}");
    };
    let moon = ask("Moon");
    near(&moon, "night_s", 2_551_443.0 / 2.0, 0.01);
    near(&moon, "insolation_w_m2", 1361.0, 0.04);
    near(&moon, "open_dose_sv_s", 1.37e-3 / 86_400.0, 0.5);
    assert_eq!(moon["outside_pa"], 0.0);
    assert_eq!(moon["source_why"], "long_night");
    let mars = ask("Mars");
    near(&mars, "night_s", 88_775.0 / 2.0, 0.01);
    near(&mars, "insolation_w_m2", 589.0, 0.04);
    assert_eq!(mars["source"], "solar", "{mars}");
    let earth = ask("Earth");
    near(&earth, "outside_pa", 101_325.0, 0.02);
    assert_eq!(earth["cover_m"], 0.0, "{earth}");
    // The walls lose heat to the bare ground's own mean through day and
    // night, about 227 K here, not to the 288 K that would shed the whole
    // Moon's sunlight.
    let mut walls = |t: Option<f64>| {
        let mut q = serde_json::json!({"op":"base_sums","population":20,"latitude_deg":10,"world":at("Moon"),"shell_m2":1000.0});
        if let Some(t) = t {
            q["temperature_k"] = t.into();
        }
        send(&mut k, q)["sums"]["heat_w"].as_f64().unwrap()
    };
    let (own, cold, mild) = (walls(None), walls(Some(220.0)), walls(Some(235.0)));
    assert!(mild < own && own < cold, "{mild} {own} {cold}");
    // Nothing to breathe on the Moon, carbon dioxide to split on Mars, and
    // on the Earth the air and the sea are there for the taking.
    let from = |s: &serde_json::Value, id: &str| {
        let row = s["stores"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == id);
        let row = row.unwrap_or_else(|| panic!("{id}: {s}"));
        (row["from"].clone(), row["count"].as_u64().unwrap())
    };
    assert_eq!(from(&moon, "air"), ("kept".into(), 4));
    assert_eq!(from(&mars, "air"), ("made".into(), 4));
    assert_eq!(from(&earth, "air"), ("outside".into(), 2));
    assert_eq!(from(&earth, "water"), ("outside".into(), 2));
}

/// BM7: ships' own radio across a system is as far off as the world's star
/// says, so a listening post at Jupiter needs more dishes than one at Mars,
/// and past what anyone would build it says how far it does hear.
#[test]
fn a_listening_post_farther_out_needs_more_dishes() {
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let facts = r["facts"].as_object().unwrap().clone();
    let mut hears = |name: &str| {
        let at = facts.iter().find(|(_, f)| f["name"] == name).unwrap().0;
        let r = send(
            &mut k,
            serde_json::json!({"op":"base_sums","population":16,"world":at,"links":["traffic","system"]}),
        );
        r["sums"]["links"][1].clone()
    };
    let n = |l: &serde_json::Value, k: &str| l[k].as_f64().unwrap_or_else(|| panic!("{k}: {l}"));
    let mars = hears("Mars");
    assert_eq!(mars["id"], "traffic", "{mars}");
    // Twice 1.52 au.
    assert!(
        (n(&mars, "distance_m") / 4.56e11 - 1.0).abs() < 0.02,
        "{mars}"
    );
    assert!(n(&mars, "carries_bits_s") >= n(&mars, "bits_s"));
    // A moon is as far from the star as its planet is.
    let europa = hears("Europa");
    assert!(
        (n(&europa, "distance_m") / 1.556e12 - 1.0).abs() < 0.03,
        "{europa}"
    );
    assert!(n(&europa, "count") > n(&mars, "count"), "{europa} {mars}");
    assert!(n(&europa, "reach_m") < n(&europa, "distance_m"));
}

/// Io given its thin sulphur dioxide air (about a ten-thousandth of a pascal): the air freezes out on the cold polar
/// ground and leaves the warm equator bare. Before the sheet had sulphur dioxide's frost curve nothing froze.
#[test]
fn ios_sulphur_dioxide_air_freezes_onto_its_poles() {
    let mut k = open_sol(&[]);
    let io = world(&mut k, "Io")["address"].clone();
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,"evidence":"authored","source":"test","edits":[
            {"address": io, "field": "atmosphere.surface_pressure", "value": 1.0e-4},
            {"address": io, "field": "atmosphere.composition.so2", "value": 1.0}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"climate","system":SOL,"body":io}),
    );
    let c = &w["data"]["core"];
    assert_eq!(c["exchange"]["gas"], "so2", "{:.600}", c["exchange"]);
    let ice = c["exchange"]["ice_mean_kg_m2"].as_array().unwrap();
    assert!(ice[0].as_f64().unwrap() > 1.0, "{ice:?}");
    assert_eq!(ice[ice.len() / 2].as_f64(), Some(0.0), "{ice:?}");
    let frost = c["circulation"]["strengths"]["condense_k"]
        .as_f64()
        .unwrap();
    assert!((105.0..118.0).contains(&frost), "{frost}");
}

/// RF3: a route with a stop to refuel at fills the tanks and the stores out of
/// the world there, in the pack's time, and the world has that much less; a
/// plan called off gives it all back; a stop with nothing to burn is refused
/// in words, and the ship's card can say why it stands still.
#[test]
fn a_route_refuels_and_resupplies_out_of_the_world_it_stops_at() {
    const DAY: i64 = 86_400;
    let pack = |n: &str| -> serde_json::Value {
        serde_json::from_str(
            &std::fs::read_to_string(root().join(format!("packs/{n}/pack.json"))).unwrap(),
        )
        .unwrap()
    };
    let mut more: Vec<serde_json::Value> = [
        "base-nav",
        "base-resources",
        "base-manifest",
        "base-ship-roles",
    ]
    .iter()
    .map(|n| pack(n))
    .collect();
    more.push(serde_json::json!({
        "format": "sse.pack/2", "id": "test.tug", "version": "0.1.0", "kind": ["game-system"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {"templates": {"templates": [
            {"id": "test.tug", "kind": "ship", "label": "Tug", "programs": ["route"],
             "facts": {"construct.nav_ship": "nuclear-thermal"}},
            {"id": "test.probe", "kind": "ship", "label": "Probe",
             "facts": {"construct.nav_ship": "relativistic-probe"}}
        ]}}}
    }));
    let mut k = open_sol_with(&more, &[]);
    let t0 = 788_918_400_i64;
    let mut ok = |v: serde_json::Value, want: &str| {
        let r = send(&mut k, v);
        assert_eq!(r["type"], want, "{r:.600}");
        r
    };
    let seats = serde_json::json!([{"id": "helm", "label": "Helm", "audience": "helm",
        "authority": "player", "may_send": [], "program": "route"}]);
    ok(
        serde_json::json!({"op": "set_seats", "seats": seats, "at_s": 0}),
        "seats_set",
    );
    let ship = ok(
        serde_json::json!({"op": "create", "template": "test.tug", "under": SOL, "name": "Tug", "at_s": 0}),
        "created",
    )["address"]
        .as_str()
        .unwrap()
        .to_string();
    let world = |n: &str| format!("{SOL}/body:{n}");
    let water = ok(
        serde_json::json!({"op": "add_actor", "id": "tank", "name": "Water", "kind": "cargo", "at_s": 0}),
        "actor_added",
    )["address"]
        .as_str()
        .unwrap()
        .to_string();
    for (a, kind, v, at) in [
        (&water, "aboard.on", serde_json::json!(ship), 0),
        (&water, "aboard.what", serde_json::json!("water"), 0),
        (&water, "aboard.unit", serde_json::json!("t"), 0),
        (&water, "aboard.amount", serde_json::json!(5.0), 0),
        (&water, "aboard.amount", serde_json::json!(1.0), 10),
        (&ship, "orders.home", serde_json::json!(world("earth")), 0),
        (
            &ship,
            "orders.stops",
            serde_json::json!([{"to": world("mars"), "do": "refuel"}, {"to": world("earth")}]),
            0,
        ),
    ] {
        ok(
            serde_json::json!({"op": "set_kept", "address": a, "kind": kind, "value": v, "at_s": at}),
            "kept_set",
        );
    }
    ok(
        serde_json::json!({"op": "attach_program", "address": ship, "program": "route", "seat": "helm", "at_s": t0}),
        "program_attached",
    );
    let r = ok(
        serde_json::json!({"op": "set_campaign_now", "at_s": t0}),
        "campaign_now_is",
    );
    let line = r["ran"][0].clone();
    let legs = line["flew"]["flight"]["legs"]
        .as_array()
        .unwrap_or_else(|| panic!("{r:.900}"));
    let landed = legs[0]["to_s"].as_i64().unwrap();
    assert!(
        legs[1]["from_s"].as_i64().unwrap() >= landed + 2 * DAY,
        "{legs:?}"
    );
    let mut held = |a: &str, kind: &str, at: i64| -> f64 {
        let r = ok(
            serde_json::json!({"op": "record", "address": a, "at_s": at}),
            "record_read",
        );
        r["kept"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["kind"] == kind)
            .and_then(|v| v["value"].as_f64())
            .unwrap_or(0.0)
    };
    let (mars, fuel) = (world("mars"), "fuel.propellant");
    let low = held(&ship, fuel, landed + DAY);
    let full = held(&ship, fuel, landed + 2 * DAY);
    assert!(low < 0.9 * full, "{low} then {full}");
    assert_eq!(held(&water, "aboard.amount", landed + DAY), 1.0);
    assert_eq!(held(&water, "aboard.amount", landed + 2 * DAY), 5.0);
    // Hydrogen is a ninth of water by mass, and four tonnes went to the store.
    let taken = held(&mars, "resource.water.extracted", landed + 2 * DAY);
    assert!(
        (taken / ((full - low) * 8.94 + 4000.0) - 1.0).abs() < 0.01,
        "{taken} for {}",
        full - low
    );
    assert_eq!(held(&mars, "resource.water.extracted", landed + DAY), 0.0);

    // Called off on the way: nothing was taken on, and Mars keeps its water.
    send(
        &mut k,
        serde_json::json!({"op": "change_flight", "construct": ship, "change": "cancel",
            "when_s": landed - 30 * DAY, "at_s": landed - 30 * DAY}),
    );
    let mut at = |a: &str, kind: &str, at: i64| -> serde_json::Value {
        let r = send(
            &mut k,
            serde_json::json!({"op": "record", "address": a, "at_s": at}),
        );
        r["kept"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["kind"] == kind)
            .map_or(serde_json::Value::Null, |v| v["value"].clone())
    };
    let after = landed + 2 * DAY;
    assert_eq!(
        at(&mars, "resource.water.extracted", after)
            .as_f64()
            .unwrap_or(0.0),
        0.0
    );
    assert_eq!(at(&water, "aboard.amount", after).as_f64(), Some(1.0));

    // A ship Mars has no fuel for stands where it is, and says why.
    let r = send(
        &mut k,
        serde_json::json!({"op": "create", "template": "test.probe", "under": SOL, "name": "Probe", "at_s": 0}),
    );
    let probe = r["address"].as_str().unwrap().to_string();
    for (kind, v) in [
        ("orders.home", serde_json::json!(world("earth"))),
        (
            "orders.stops",
            serde_json::json!([{"to": world("mars"), "do": "refuel"}]),
        ),
        ("fuel.propellant", serde_json::json!(800_000.0)),
        // No template lists its route and no seat drives it: its orders name it.
        ("orders.ship_role", serde_json::json!("route")),
    ] {
        send(
            &mut k,
            serde_json::json!({"op": "set_kept", "address": probe, "kind": kind, "value": v, "at_s": 0}),
        );
    }
    send(
        &mut k,
        serde_json::json!({"op": "attach_program", "address": probe, "program": "route", "at_s": t0 + DAY}),
    );
    send(
        &mut k,
        serde_json::json!({"op": "set_campaign_now", "at_s": t0 + DAY}),
    );
    let r = send(
        &mut k,
        serde_json::json!({"op": "record", "address": probe}),
    );
    let stuck = r["kept"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "orders.stuck")
        .map(|v| v["value"].as_str().unwrap().to_string());
    assert_eq!(
        stuck.as_deref(),
        Some("cannot refuel at Mars: it has no antimatter"),
        "{r:.900}"
    );

    // Told only to top up where it can, it goes on without, and is not stuck.
    for (kind, v) in [
        (
            "orders.stops",
            serde_json::json!([{"to": world("mars"), "do": "refuel_if_can"}]),
        ),
        ("orders.stuck", serde_json::Value::Null),
    ] {
        send(
            &mut k,
            serde_json::json!({"op": "set_kept", "address": probe, "kind": kind, "value": v, "at_s": t0 + 2 * DAY}),
        );
    }
    let r = send(
        &mut k,
        serde_json::json!({"op": "fly", "construct": probe, "from": world("earth"), "system": SOL,
            "stops": [{"to": world("mars"), "do": "refuel_if_can"}], "depart_s": t0 + 2 * DAY, "at_s": t0 + 2 * DAY}),
    );
    assert_eq!(r["type"], "flown", "{r:.900}");
    assert!(r["verdict"]["stops"][0]["refuel"].is_null());
}

/// RM3: a round that stops at moons: from Europa to Ganymede to fill up on its
/// ice, home again, then out to Titan, every leg on the fuel it was planned
/// with and ending round the moon itself.
#[test]
fn a_round_stops_at_moons_and_fills_up_at_one() {
    let mut more: Vec<serde_json::Value> = [
        "base-nav",
        "base-resources",
        "base-manifest",
        "base-ship-roles",
    ]
    .iter()
    .map(|n| {
        let at = root().join(format!("packs/{n}/pack.json"));
        serde_json::from_str(&std::fs::read_to_string(at).unwrap()).unwrap()
    })
    .collect();
    more.push(serde_json::json!({
        "format": "sse.pack/2", "id": "test.tug", "version": "0.1.0", "kind": ["game-system"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {"templates": {"templates": [
            {"id": "test.tug", "kind": "ship", "label": "Tug",
             "facts": {"construct.nav_ship": "nuclear-thermal"}}
        ]}}}
    }));
    let mut k = open_sol_with(&more, &[]);
    // 2025, near the date the moons' own tables count from: billions of years off it, a second is lost in a double.
    let t0 = crate::clock::present_s() + 788_918_400;
    let [europa, ganymede, titan] =
        ["Europa", "Ganymede", "Titan"].map(|n| world(&mut k, n)["address"].clone());
    let r = send(
        &mut k,
        serde_json::json!({"op": "create", "template": "test.tug", "under": SOL, "name": "Tug", "at_s": 0}),
    );
    let ship = r["address"].as_str().unwrap().to_string();
    let r = send(
        &mut k,
        serde_json::json!({"op": "fly", "construct": ship, "from": europa, "system": SOL,
            "stops": [{"to": ganymede, "do": "refuel"}, {"to": europa}], "depart_s": t0, "at_s": t0}),
    );
    assert_eq!(r["type"], "flown", "{r:.1200}");
    let verdict = &r["verdict"]["stops"];
    assert_eq!(verdict[0]["refuel"]["answer"], "yes", "{verdict:.1200}");
    let days = verdict[0]["days"].as_f64().unwrap();
    assert!((1.0..20.0).contains(&days), "{days}");
    let flight = &r["flight"]["legs"];
    let there = flight[0]["to_s"].as_i64().unwrap();
    // It is at the moon, by the sums the chart draws the moon with.
    let at = |k: &mut crate::Kernel, t: i64| {
        let r = send(
            k,
            serde_json::json!({"op": "ships_at", "system": SOL, "at_s": t, "follow": ship}),
        );
        r["ships"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["construct"] == ship.as_str())
            .unwrap_or_else(|| panic!("{r:.900}"))
            .clone()
    };
    let s = at(&mut k, there + 3600);
    assert_eq!(s["with"], ganymede, "{s:.900}");
    let on = at(&mut k, there - 86_400);
    assert!(
        on["words"]
            .as_str()
            .unwrap()
            .contains("coasting round Jupiter on its way to Ganymede"),
        "{on:.900}"
    );
    // Titan is another planet's moon: the same finder reaches it, or says what stops it.
    let r = send(
        &mut k,
        serde_json::json!({"op": "plan_voyage", "scale": "system", "system": SOL, "ship": "fusion-torch",
            "from": europa, "to": titan, "depart_s": t0}),
    );
    assert_eq!(
        r["voyage"]["voyage"]["legs"][0]["to"], titan,
        "{:.2500}",
        r["voyage"]["refusals"]
    );

    // A repeating round leaves from where the ship is, never from its last stop.
    let r = send(
        &mut k,
        serde_json::json!({"op": "create", "template": "test.tug", "under": SOL, "name": "Round", "at_s": 0}),
    );
    let round = r["address"].as_str().unwrap().to_string();
    for (kind, v) in [
        ("orders.home", ganymede.clone()),
        (
            "orders.stops",
            serde_json::json!([{"to": europa, "do": "refuel"}, {"to": titan}]),
        ),
        ("orders.repeat", serde_json::json!("loop")),
        ("orders.horizon", serde_json::json!(1)),
        ("orders.ship_role", serde_json::json!("route")),
    ] {
        let r = send(
            &mut k,
            serde_json::json!({"op": "set_kept", "address": round, "kind": kind, "value": v, "at_s": t0}),
        );
        assert_eq!(r["type"], "kept_set", "{r:.900}");
    }
    let a = send(
        &mut k,
        serde_json::json!({"op": "attach_program", "address": round, "program": "route", "at_s": t0}),
    );
    let now = send(
        &mut k,
        serde_json::json!({"op": "set_campaign_now", "at_s": t0}),
    );
    let r = send(
        &mut k,
        serde_json::json!({"op": "record", "address": round}),
    );
    let from = format!("from {}", ganymede.as_str().unwrap());
    assert!(r.to_string().contains(&from), "{a:.900} {now:.1500}");
}

/// RK6, RF4: two studies fly a gentle drive from near the Moon to Callisto,
/// out of no deep well at either end. Each spirals the whole way.
#[test]
fn the_studies_gentle_drives_spiral_from_the_moon_to_callisto() {
    let pack: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("store-packs/paper-spacecraft/pack.json")).unwrap(),
    )
    .unwrap();
    let tech: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-tech/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = open_sol_with(&[tech, pack.clone()], &[]);
    let o = &pack["provides"]["other"];
    // The fission fragment ship's study: "over 2100 days" to Jupiter's orbit.
    // HOPE's 832 days ends with fuel for the way home; here it thrusts
    // harder than that, in one go, for 333 of its 577 t.
    for (id, lo, hi) in [
        ("paper.hope-nep", 0.5, 0.9),
        ("paper.ffre-callisto", 1.0, 1.2),
    ] {
        let r = send(
            &mut k,
            serde_json::json!({"op": "plan_voyage", "scale": "system", "system": SOL,
                "ship": o["nav_ships"]["ships"][id], "from": "Moon", "to": "Callisto"}),
        );
        let v = &r["voyage"]["voyage"];
        let leg = &v["legs"][0];
        assert_eq!(
            leg["course"], "spiral",
            "{id} {:.900}",
            r["voyage"]["refusals"]
        );
        let days = v["ship_days"].as_f64().unwrap() - leg["wait_days"].as_f64().unwrap();
        let study = o["recipes"][id]["study_says"]["trip_days"]
            .as_f64()
            .unwrap();
        println!("{id}: SSE4 {days:.0} days, the study {study:.0}");
        assert!((lo..hi).contains(&(days / study)), "{id}: {days} {study}");
    }
}
