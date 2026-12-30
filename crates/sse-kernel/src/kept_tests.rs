//! KR2: the one kept-results store in the kernel. Keeping can only change how
//! long an answer takes, never what it is: the same asks give the same
//! answers kept, not kept, in any order, and an edit to a world is seen.
//! (Every other kernel test also runs the store in `check`: a kept result
//! reused in a later call is worked out again and compared.)

use sse_kept::Mode;

const SOL: &str = "u:home/sys:sol";

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

pub(crate) fn address_of(k: &mut crate::Kernel, name: &str) -> String {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"))
}

fn tile_of(k: &mut crate::Kernel, body: &str) -> serde_json::Value {
    let r = send(
        k,
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles_only":true,
            "tiles":[{"body":body,"face":2,"level":0,"x":0,"y":0}]}),
    );
    assert_eq!(r["type"], "system_resolved", "{r}");
    r["tiles"][0].clone()
}

/// The duplicated-systems review proved this by running (6 Dec 2026): the
/// Orbit atlas was kept under the world's address, never its facts, so after
/// an edit to Mars's mass its surface record moved and its ground did not.
/// Now the atlas's record holds the whole world: an edit is a new key.
#[test]
fn an_edited_world_draws_new_ground() {
    let mut k = crate::sol_tests::open_sol(&[]);
    // A plain read carries no keys: its answer is the one the goldens hold.
    let plain = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    assert!(plain["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .all(|s| s.get("kept").is_none()));
    let mars = address_of(&mut k, "Mars");
    let before = tile_of(&mut k, &mars);
    let mass = 6.4171e23 * 4.0;
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":mars,"field":"body.mass","value":mass}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let after = tile_of(&mut k, &mars);
    assert_ne!(before["hash"], after["hash"], "the edit reaches the ground");
    // The same edit on a kernel that never saw Mars before gives the same
    // ground: nothing about what was asked first is in the answer.
    let mut fresh = crate::sol_tests::open_sol(&[]);
    send(
        &mut fresh,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":mars,"field":"body.mass","value":mass}]}),
    );
    assert_eq!(tile_of(&mut fresh, &mars), after);
}

/// The asks a session makes of one world, in one order.
fn session(k: &mut crate::Kernel, mars: &str) -> Vec<String> {
    let asks = [
        serde_json::json!({"op":"resolved_system","system":SOL,"packed":true,
            "tiles":[{"body":mars,"face":0,"level":0,"x":0,"y":0}]}),
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles_only":true,"packed":true,
            "tiles":[{"body":mars,"face":3,"level":0,"x":0,"y":0},{"body":mars,"face":4,"level":1,"x":1,"y":0}]}),
        serde_json::json!({"op":"resolved_system","system":SOL}),
        serde_json::json!({"op":"survey_surface","system":SOL,"body":mars,"quick":true,"limit":5,
            "tiles":[{"face":1,"level":0,"x":0,"y":0}]}),
        serde_json::json!({"op":"weather","system":SOL,"body":mars,"want":"climate"}),
    ];
    let mut out = vec![];
    // Every ask twice: the second time it may be kept.
    for a in asks.iter().chain(asks.iter()) {
        let r = k.handle_json(&a.to_string());
        assert!(!r.contains("\"type\":\"error\""), "{a}: {r}");
        out.push(r);
    }
    out
}

/// Design 6, check 4: keep on equals keep off. One session's asks of Mars,
/// each asked twice, answer byte for byte the same with the store on, off
/// and checking; and with nothing kept, the store keeps nothing.
#[test]
fn keep_on_equals_keep_off() {
    let runs = sse_each::each([Mode::Off, Mode::On, Mode::Check], |mode| {
        let mut k = crate::sol_tests::open_sol(&[]);
        k.kept().set_mode(mode);
        let mars = address_of(&mut k, "Mars");
        let run = session(&mut k, &mars);
        let counts = k.kept().counts();
        match mode {
            Mode::Off => assert!(k.kept().is_empty(), "{counts:?}"),
            _ => {
                for stage in [
                    "surface.envelope",
                    "surface.atlas",
                    "surface.register",
                    "climate.orbit",
                    "climate.land",
                    "surface.tile",
                ] {
                    let c = counts.get(stage).cloned().unwrap_or_default();
                    assert!(c.hits > 0, "{mode:?}: {stage} was never reused: {counts:?}");
                }
            }
        }
        (mode, run)
    });
    let (_, off) = &runs[0];
    for (mode, run) in &runs[1..] {
        for (i, (a, b)) in off.iter().zip(run).enumerate() {
            assert!(a == b, "ask {i} answers differently kept ({mode:?})");
        }
    }
}

/// Track GA, one ground atlas per world: the globe's tiles, the quick
/// survey, the ground character and the caves read one atlas, worked out
/// once. Before, the globe drew an Orbit atlas without the orbit's wobble or
/// the small features, the survey worked the same chain out again on 32
/// samples a tile, and the same tile key gave two different grounds.
#[test]
fn every_reader_reads_one_atlas_per_world() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let misses = |k: &crate::Kernel, s: &str| k.kept().counts().get(s).map_or(0, |x| x.misses);
    let drawn = tile_of(&mut k, &mars);
    assert_eq!(misses(&k, "surface.atlas"), 1, "{:?}", k.kept().counts());
    let r = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":mars,"quick":true,"limit":5,
            "tiles":[{"face":2,"level":0,"x":0,"y":0}]}),
    );
    assert_eq!(r["type"], "surface_surveyed", "{r}");
    let g = send(
        &mut k,
        serde_json::json!({"op":"read_ground_character","system":SOL,"body":mars,"quick":true,
            "tiles":[{"face":2,"level":0,"x":0,"y":0}]}),
    );
    assert_eq!(g["type"], "ground_read", "{g}");
    let c = send(
        &mut k,
        serde_json::json!({"op":"survey_caves","system":SOL,"body":mars,"quick":true,
            "lat_deg":0.0,"lon_deg":0.0}),
    );
    assert!(c["type"] != "error", "{c}");
    assert_eq!(
        misses(&k, "surface.atlas"),
        1,
        "every reader reads the globe's atlas: {:?}",
        k.kept().counts()
    );
    // The same tile, drawn and surveyed, is one tile.
    let surveyed = &r["survey"]["tiles"][0];
    assert!(surveyed.is_object(), "{}", r["survey"]["refused"]);
    assert_eq!(surveyed["samples"], drawn["samples"]);
    assert_eq!(surveyed["hash"], drawn["hash"]);
    // The register names only what the atlas holds, and the atlas now holds
    // the small craters the Orbit level used to drop.
    assert!(r["survey"]["register"]["features_total"].as_u64().unwrap() > 0);
    // A wet world's weather reads its land and coasts off the atlas's own
    // plate run (stage `surface.plates`), never a second run.
    let earth = address_of(&mut k, "Earth");
    tile_of(&mut k, &earth);
    let hits = |k: &crate::Kernel, s: &str| k.kept().counts().get(s).map_or(0, |x| x.hits);
    let (plates, reused) = (misses(&k, "surface.plates"), hits(&k, "surface.plates"));
    let w = send(
        &mut k,
        serde_json::json!({"op":"weather","system":SOL,"body":earth,"want":"climate"}),
    );
    assert!(w["type"] != "error", "{w}");
    assert_eq!(
        misses(&k, "surface.plates"),
        plates,
        "{:?}",
        k.kept().counts()
    );
    assert!(
        hits(&k, "surface.plates") > reused,
        "{:?}",
        k.kept().counts()
    );
}

/// The surface record's stains (TRUE4) were given whenever the world's atlas
/// happened to be in the kernel's cache, so a full read answered differently
/// after a tile read. Now they come with a read that asks for the world's
/// tiles, and only then, whatever was asked before.
#[test]
fn stains_do_not_hang_on_what_was_asked_before() {
    let full = serde_json::json!({"op":"resolved_system","system":SOL});
    let mut a = crate::sol_tests::open_sol(&[]);
    let mars = address_of(&mut a, "Mars");
    tile_of(&mut a, &mars);
    let after_tiles = send(&mut a, full.clone());
    let mut b = crate::sol_tests::open_sol(&[]);
    let cold = send(&mut b, full);
    assert_eq!(after_tiles["surfaces"], cold["surfaces"]);
    assert!(cold["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .all(|s| s.get("stains").is_none()));
}

/// Speed audit item 5 (6 Dec 2026): the envelope was kept under the whole
/// surface settings, and the quick (Orbit level) survey changes two settings
/// the envelope never reads (the plates and the atlas's samples), so a full
/// survey after a quick one worked the envelope out again (1.5 s). Now the
/// envelope's record is the part of the settings it reads.
#[test]
fn a_quick_survey_and_a_full_one_share_the_envelope() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let misses = |k: &crate::Kernel, s: &str| k.kept().counts().get(s).map_or(0, |x| x.misses);
    let hits = |k: &crate::Kernel, s: &str| k.kept().counts().get(s).map_or(0, |x| x.hits);
    // The system read above worked out every world's envelope once.
    let worked = misses(&k, "surface.envelope");
    assert!(worked > 0);
    for quick in [true, false] {
        let r = send(
            &mut k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":mars,"quick":quick,"limit":1}),
        );
        assert_eq!(r["type"], "surface_surveyed", "{r}");
        assert_eq!(
            misses(&k, "surface.envelope"),
            worked,
            "quick {quick}: a survey works no envelope out again"
        );
    }
    // The full survey also reuses the quick one's ice ages (same climate).
    assert!(hits(&k, "climate.ice_ages") > 0);
}

/// GA2: the climate and heat panels ask a quick survey for its climate and
/// envelope only; a world's first register reads its six whole faces at the
/// year's mean (about 1 s), so `register: false` reads none.
#[test]
fn a_survey_without_its_register_reads_none() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let misses = |k: &crate::Kernel| {
        k.kept()
            .counts()
            .get("surface.register")
            .map_or(0, |x| x.misses)
    };
    let r = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":mars,"quick":true,
            "limit":1,"register":false}),
    );
    assert_eq!(r["type"], "surface_surveyed", "{r}");
    assert!(r["survey"]["climate"].is_object(), "{r}");
    assert!(
        r["survey"].get("register").is_none(),
        "{}",
        r["survey"]["register"]
    );
    assert_eq!(misses(&k), 0, "{:?}", k.kept().counts());
    let r = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":mars,"quick":true,"limit":1}),
    );
    assert!(r["survey"]["register"]["features_total"].as_u64().unwrap() > 0);
    assert_eq!(misses(&k), 1, "{:?}", k.kept().counts());
}

/// KR2c: each world's surface record carries the key of what its picture is
/// drawn from, so a screen redraws a world only when that key moves. An edit
/// to Mars moves Mars's key and leaves worlds it cannot touch alone.
#[test]
fn an_edit_moves_only_the_edited_worlds_picture_key() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let keys = |k: &mut crate::Kernel| -> std::collections::BTreeMap<String, String> {
        let r = send(
            k,
            serde_json::json!({"op":"resolved_system","system":SOL,"picture_keys":true}),
        );
        r["surfaces"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| {
                (
                    s["address"].as_str().unwrap().to_string(),
                    s["kept"]["picture"]
                        .as_str()
                        .expect("a picture key")
                        .to_string(),
                )
            })
            .collect()
    };
    let mars = address_of(&mut k, "Mars");
    let earth = address_of(&mut k, "Earth");
    let venus = address_of(&mut k, "Venus");
    let before = keys(&mut k);
    assert_eq!(keys(&mut k), before, "the same state gives the same keys");
    // A day on the campaign's clock moves no world's picture (its season is
    // the screen's to add until the grain rows). The first step only sets
    // where the campaign starts; a second really ages the system a day, and
    // aged facts move at their last digit, so the key no longer hashes them
    // (the time pipeline thread, 8 Dec 2026), and the atlas's perihelion is
    // read at its own grain (GA3's atlas date).
    for _ in 0..2 {
        let now = send(&mut k, serde_json::json!({"op":"campaign_now"}));
        let at = now["at_s"].as_i64().unwrap_or(0) + 86_400;
        let r = send(
            &mut k,
            serde_json::json!({"op":"set_campaign_now","at_s":at}),
        );
        assert!(r["type"] != "error", "{r}");
        assert_eq!(keys(&mut k), before, "a clock step keeps every picture");
    }
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":mars,"field":"body.radius","value":3_389_500.0 * 1.2}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    // A radius, not a mass: Mars's mass is in its siblings' orbit wobble
    // (their ice ages), so a mass edit rightly moves their pictures too.
    let after = keys(&mut k);
    assert_ne!(
        before[&mars], after[&mars],
        "the edited world's picture moves"
    );
    for w in [&earth, &venus] {
        assert_eq!(before[w], after[w], "{w}'s picture does not move");
    }
    // The key is the world's, not the kernel's history: a fresh kernel with
    // the same edit gives the same keys.
    let mut fresh = crate::sol_tests::open_sol(&[]);
    send(
        &mut fresh,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":mars,"field":"body.radius","value":3_389_500.0 * 1.2}]}),
    );
    assert_eq!(keys(&mut fresh), after);
}

/// What a site holds and the caves round a landing are asked again on every
/// return to a place (on-planet navigation, 7 Dec 2026): the second ask is
/// the kept answer, the same answer.
#[test]
fn sites_and_caves_are_kept() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let site = serde_json::json!({"op":"read_ground_character","fixture":"Moon","quick":true,
        "points":[[0,0]],"site":{"lat_deg":20,"lon_deg":60,"radius_m":1500.0,"min_size_m":10.0}});
    let caves = serde_json::json!({"op":"survey_caves","fixture":"Moon","quick":true,
        "lat_deg":-5.862,"lon_deg":-171.954,"radius_km":25.0});
    for ask in [&site, &caves] {
        let a = k.handle_json(&ask.to_string());
        assert!(!a.contains("\"type\":\"error\""), "{a}");
        assert_eq!(
            k.handle_json(&ask.to_string()),
            a,
            "the kept answer is the answer"
        );
    }
    let c = k.kept().counts();
    for stage in ["ground.site", "surface.caves"] {
        assert!(
            c.get(stage).is_some_and(|x| x.hits > 0),
            "{stage} reused: {c:?}"
        );
    }
}

/// GA3: a read of Mars's and Earth's globes at a date 120 days on works no
/// ground atlas out again: the atlas's record reads where each world's
/// perihelion falls in its seasons at the date the atlas is filed under (its
/// thousand-year grain), not at the raw date, where the measured orbits'
/// elements wobble from day to day. Ten thousand years on works them out anew.
#[test]
fn a_step_inside_the_grain_keeps_every_worlds_atlas() {
    let mut k = crate::sol_tests::open_sol(&[]);
    k.kept().set_mode(Mode::On);
    let worlds = [address_of(&mut k, "Mars"), address_of(&mut k, "Earth")];
    let misses = |k: &crate::Kernel| {
        k.kept()
            .counts()
            .get("surface.atlas")
            .map_or(0, |x| x.misses)
    };
    let globes = |k: &mut crate::Kernel, at: i64| {
        let tiles: Vec<_> = worlds
            .iter()
            .map(|b| serde_json::json!({"body":b,"face":2,"level":0,"x":0,"y":0}))
            .collect();
        let r = send(
            k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles_only":true,
                "tiles":tiles,"at_s":at}),
        );
        assert_eq!(r["type"], "system_resolved", "{r}");
        misses(k)
    };
    let yr = sse_core::sheet::YR_JULIAN;
    // 2026.4 on the real Sol's clock: the universe's present is J2000.0 (TP2).
    let now = crate::clock::present_s() + sse_core::math::round(26.4 * yr) as i64;
    let first = globes(&mut k, now);
    assert!(first >= 2, "both atlases worked out once: {first}");
    assert_eq!(globes(&mut k, now + 120 * 86_400), first, "120 days on");
    assert_eq!(globes(&mut k, now + 240 * 86_400), first, "240 days on");
    let far = globes(&mut k, now + sse_core::math::round(1.0e4 * yr) as i64);
    assert!(
        far >= first + 2,
        "ten thousand years on: {far} after {first}"
    );
}

/// GA4: a world's quick first picture. A tile asked for with fewer samples is
/// the same ground read coarsely (its spacing widened to match), the full tile
/// asked after it is the very one asked without it, and more samples than the
/// atlas keeps is refused.
#[test]
fn a_coarse_tile_is_the_same_ground_read_coarsely() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let ask = |k: &mut crate::Kernel, samples: Option<u32>| {
        let mut t = serde_json::json!({"body":mars,"face":2,"level":0,"x":0,"y":0});
        if let Some(n) = samples {
            t["samples"] = n.into();
        }
        send(
            k,
            serde_json::json!({"op":"resolved_system","system":SOL,"tiles_only":true,"tiles":[t]}),
        )
    };
    let full_first = tile_of(&mut k, &mars);
    let mut k2 = crate::sol_tests::open_sol(&[]);
    k2.kept().set_mode(Mode::On);
    let coarse = ask(&mut k2, Some(32));
    assert_eq!(coarse["type"], "system_resolved", "{coarse}");
    let c = &coarse["tiles"][0];
    let full_n = full_first["samples"].as_u64().unwrap();
    assert_eq!(c["samples"], 32, "{}", c["samples"]);
    assert!(full_n > 32, "the atlas keeps more: {full_n}");
    assert_eq!(c["elevation_dm"].as_array().unwrap().len(), 32 * 32);
    let ratio = c["spacing_m"].as_f64().unwrap() / full_first["spacing_m"].as_f64().unwrap();
    assert!(
        (ratio - full_n as f64 / 32.0).abs() < 1e-9,
        "spacing widened by {ratio}"
    );
    let full_after = ask(&mut k2, None);
    assert_eq!(
        full_after["tiles"][0], full_first,
        "full tile unmoved by a coarse ask first"
    );
    for n in [full_n as u32 * 2, 0] {
        let r = ask(&mut k2, Some(n));
        assert_eq!(
            r["tiles"].as_array().map(Vec::len),
            Some(0),
            "{n}: {}",
            r["tiles"]
        );
        assert_eq!(r["refused"][0]["why"], "BadKey", "{n}: {}", r["refused"]);
    }
}

/// CT4: "Redo this world" leaves nothing kept, so the next read is worked out
/// from the start, and gives the same world.
#[test]
fn a_world_redone_is_worked_out_again_and_is_the_same() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let before = tile_of(&mut k, &mars);
    assert!(k.kept().len() > 1);
    let r = send(
        &mut k,
        serde_json::json!({"op": "redo_world", "world": mars}),
    );
    assert_eq!(r["type"], "world_redone", "{r}");
    assert!(r["dropped"].as_u64().unwrap() > 1, "{r}");
    assert_eq!(k.kept().len(), 0);
    let sums = |k: &crate::Kernel| -> u64 { k.kept().counts().values().map(|c| c.misses).sum() };
    let was = sums(&k);
    assert_eq!(tile_of(&mut k, &mars), before);
    assert!(sums(&k) > was, "read from what was kept");
    let r = send(
        &mut k,
        serde_json::json!({"op": "redo_world", "world": "u:other/sys:x"}),
    );
    assert_eq!(r["type"], "error", "{r}");
}
