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

fn address_of(k: &mut crate::Kernel, name: &str) -> String {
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
    let mut runs = vec![];
    for mode in [Mode::Off, Mode::On, Mode::Check] {
        let mut k = crate::sol_tests::open_sol(&[]);
        k.kept().set_mode(mode);
        let mars = address_of(&mut k, "Mars");
        runs.push((mode, session(&mut k, &mars)));
        let counts = k.kept().counts();
        match mode {
            Mode::Off => assert!(k.kept().is_empty(), "{counts:?}"),
            _ => {
                for stage in [
                    "surface.envelope",
                    "surface.orbit_atlas",
                    "surface.survey",
                    "climate.orbit",
                    "climate.land",
                    "surface.tile",
                ] {
                    let c = counts.get(stage).cloned().unwrap_or_default();
                    assert!(c.hits > 0, "{mode:?}: {stage} was never reused: {counts:?}");
                }
            }
        }
    }
    let (_, off) = &runs[0];
    for (mode, run) in &runs[1..] {
        for (i, (a, b)) in off.iter().zip(run).enumerate() {
            assert!(a == b, "ask {i} answers differently kept ({mode:?})");
        }
    }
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
