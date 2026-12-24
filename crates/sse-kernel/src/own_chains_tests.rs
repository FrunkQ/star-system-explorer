//! CT2: a user's own chain, made by a change set, runs at the start point it
//! is attached to, for the things of its kind, and nowhere else.

use crate::block_maker_tests::{kernel, pack, send};
use crate::Kernel;
use serde_json::{json, Value as J};
use sse_physics::starts;

/// Everything a chain of one's own needs, made and attached at `start`.
fn set(start: &str, to: &str) -> J {
    json!({"said": "How hard it is to leave", "by": "orac", "items": [
        {"make": "chain", "chain": {"id": "local.leaving", "from": "sse.planet.escape_velocity"}},
        {"attach": "local.leaving", "starts": start, "to": to}
    ]})
}

fn tried(k: &mut Kernel, set: &J) -> J {
    send(k, json!({"op": "try_changes", "draft": set}))
}

/// The kernel with the pack a set builds in force.
fn with(set: &J) -> Kernel {
    let mut k = kernel();
    let r = tried(&mut k, set);
    assert_eq!(r["ok"], true, "{r}");
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-reference/pack.json"), r["pack"]]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

pub(crate) fn says(r: &J) -> String {
    r["sets"][0]["problems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["says"].as_str().unwrap())
        .collect::<Vec<_>>()
        .join("\n")
}

/// The Sun, the Earth (sizes known) and a world whose radius is not known.
fn things() -> J {
    json!([
        {"thing": "u:t/sys:x/star:a", "kind": "star", "facts": {"body.mass": {"value": 1.0, "unit": "m_sun"}, "body.radius": {"value": 1.0, "unit": "r_sun"}}},
        {"thing": "u:t/sys:x/body:e", "kind": "planet", "parent": "u:t/sys:x/star:a", "facts": {"body.mass": {"value": 5.9722e24}, "body.radius": {"value": 6.371e6}}},
        {"thing": "u:t/sys:x/body:q", "kind": "planet", "parent": "u:t/sys:x/star:a", "facts": {"body.mass": {"value": 1e24}}}
    ])
}

fn run(k: &mut Kernel, start: &str) -> J {
    send(
        k,
        json!({"op": "own_chains", "start": start, "things": things(), "at_s": 1000}),
    )
}

/// Every start point open to a chain of one's own runs it, there and only
/// there, and gives Earth's 11,186 m/s (absolute).
#[test]
fn an_own_chain_runs_at_each_start_point_it_may_pick_and_only_there() {
    let open: Vec<&str> = starts::TABLE
        .iter()
        .filter(|p| p.own)
        .map(|p| p.id)
        .collect();
    assert_eq!(
        open,
        [
            "system.formed",
            "world.resolved",
            "light.asked",
            "page.built",
            "picture.drawn"
        ]
    );
    for at in &open {
        let mut k = with(&set(at, "planet"));
        for other in &open {
            let r = run(&mut k, other);
            let rows = r["rows"].as_array().unwrap_or_else(|| panic!("{r}"));
            if other != at {
                assert!(rows.is_empty(), "{at} ran at {other}: {r}");
                continue;
            }
            assert_eq!(rows.len(), 2, "{r}");
            let v = &rows[0]["values"]["local.leaving.v_esc"];
            assert!((v["value"].as_f64().unwrap() - 11_186.0).abs() < 2.0, "{r}");
            assert_eq!(v["dim"], "m s^-1", "{r}");
            assert_eq!(
                rows[1]["held"],
                "mean radius (volumetric) is not known here"
            );
            assert_eq!(rows[1]["values"], json!({}));
            assert_eq!(rows[1]["inputs"], json!({"mass": 1e24}));
        }
        let r = send(
            &mut k,
            json!({"op": "flow_starts", "flow": "local.leaving", "thing": "u:t/sys:x/body:e"}),
        );
        assert_eq!(
            r["flows"][0]["ran"],
            json!([{"start": at, "at_s": 1000}]),
            "{r}"
        );
    }
}

/// A chain reads any fact, its host's too, and may start only where a
/// condition over them holds.
#[test]
fn an_own_chain_reads_what_it_is_told_to_and_minds_its_condition() {
    let s = json!({"said": "The star's own", "by": "gm", "items": [
        {"make": "chain", "chain": {"id": "local.leaving", "from": "sse.planet.escape_velocity"}},
        {"attach": "local.leaving", "starts": "world.resolved", "to": "world",
         "reads": {"mass": "parent.body.mass", "radius": "parent.body.radius"},
         "when": {"if": "range", "field": "body.mass", "above": 2e24}}
    ]});
    let mut k = with(&s);
    let r = run(&mut k, "world.resolved");
    let v = r["rows"][0]["values"]["local.leaving.v_esc"]["value"]
        .as_f64()
        .unwrap_or_else(|| panic!("{r}"));
    assert!((v - 617_600.0).abs() < 500.0, "{v}");
    assert!(
        r["rows"][1]["held"].as_str().unwrap().contains("mass"),
        "{r}"
    );
}

/// What cannot start is refused in words, before anything is adopted.
#[test]
fn a_start_that_cannot_happen_is_refused() {
    let mut k = kernel();
    for (start, to, want) in [
        ("world.placed", "planet", "nothing in the app reaches it"),
        ("asked", "planet", "nothing in the app reaches it"),
        ("sunday", "planet", "is no start point"),
        ("page.built", "city", "is no kind of thing"),
    ] {
        let r = tried(&mut k, &set(start, to));
        assert_eq!(r["ok"], false, "{r}");
        assert!(says(&r).contains(want), "{start}: {}", says(&r));
    }
    let mut s = set("page.built", "planet");
    s["items"][0]["chain"]["from"] = json!("sse.base.planetesimal-water");
    let r = tried(&mut k, &s);
    assert!(says(&r).contains("say which fact feeds it"), "{r}");
    // One the kernel ships is never attached itself.
    let s =
        json!({"said": "x", "items": [{"attach": "sse.base.moon-tides", "starts": "page.built"}]});
    assert!(says(&tried(&mut k, &s)).contains("make one from it first"));
    // A chain never publishes what is the kernel's.
    let mut s = set("page.built", "planet");
    s["items"]
        .as_array_mut()
        .unwrap()
        .push(json!({"flow": "local.leaving", "edits": [
        {"do": "publish", "kind": "body.escape_velocity", "from": "law.v_esc"}]}));
    let r = tried(&mut k, &s);
    assert!(says(&r).contains("which is not its own"), "{r}");
}

/// With no chain attached nothing is read, and the kernel says so at once.
#[test]
fn with_no_chain_of_ones_own_nothing_runs() {
    let mut k = kernel();
    assert_eq!(
        run(&mut k, "page.built"),
        json!({"type": "own_chains", "rows": []})
    );
}

/// A copy of the star's own flow and of the climate's need nothing said: each
/// input reads the fact that holds it, under whatever name that has.
#[test]
fn a_copy_of_a_shipped_flow_finds_its_facts_by_itself() {
    for (from, to) in [
        ("sse.base.star-main-sequence", "star"),
        ("sse.base.planet-climate", "planet"),
        ("sse.base.orbit-basics", "moon"),
        ("sse.base.body-shape", "world"),
    ] {
        let set = json!({"said": "Mine", "by": "gm", "items": [
            {"make": "chain", "chain": {"id": "local.mine", "from": from}},
            {"attach": "local.mine", "to": to}
        ]});
        let r = tried(&mut kernel(), &set);
        assert_eq!(r["ok"], true, "{from}: {}", says(&r));
    }
    // Absolute: a star like the Sun gives about one Sun's light.
    let mut k = with(&json!({"said": "Mine", "by": "gm", "items": [
        {"make": "chain", "chain": {"id": "local.sun", "from": "sse.base.star-main-sequence"}},
        {"attach": "local.sun", "to": "star"}
    ]}));
    let r = send(
        &mut k,
        json!({"op": "own_chains", "start": "page.built", "at_s": 1000, "things": [
            {"thing": "u:t/sys:x/star:a", "kind": "star", "facts": {
                "body.mass": {"value": 1.0, "unit": "m_sun"},
                "star.metallicity_z": {"value": 0.0142},
                "system.age": {"value": 4.57, "unit": "gyr"}}}]}),
    );
    let l = r["rows"][0]["values"]["local.sun.luminosity"]["value"]
        .as_f64()
        .unwrap_or_else(|| panic!("{r}"));
    assert!((l / 3.828e26 - 1.0).abs() < 0.15, "{l}");
}
