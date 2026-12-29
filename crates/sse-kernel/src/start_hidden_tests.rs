//! A thing the game master places can start as "only I know" (`known:
//! "gm_only"` on `create`, `make_thing` and `adopt_dressing`): from its first
//! event nothing about it is in anything a player's screen is sent, whichever
//! audience that player reads as, and showing it is one `set_known`.

use super::known_tests::{kernel, send, set, TARN};
use serde_json::{json, Value};

const SECRET: &str = "Wreck of the Sallow Hand";

fn place(k: &mut crate::Kernel, known: Option<&str>) -> String {
    let mut q = json!({"op": "create", "under": TARN, "name": SECRET, "at_s": 0,
        "design": {"id": "wreck", "kind": "wreck", "label": "Wreck"}});
    if let Some(x) = known {
        q["known"] = x.into();
    }
    let r = send(k, q);
    assert_eq!(r["type"], "created", "{r}");
    r["address"].as_str().unwrap().to_string()
}

/// Every read a player's screen makes about what is out there, as `who`.
fn sent_to(k: &mut crate::Kernel, who: &str, a: &str) -> String {
    let mut out = String::new();
    for q in [
        json!({"op": "scene", "audience": who, "scope": "u:kestrel", "at_s": 10}),
        json!({"op": "scene", "audience": who, "scope": a, "at_s": 10}),
        json!({"op": "scene", "audience": who, "scope": "u:kestrel", "lens": "survey", "at_s": 10}),
        json!({"op": "disclosures", "audience": who, "at_s": 10}),
        json!({"op": "read_names", "address": a, "audience": who, "at_s": 10}),
        json!({"op": "links_in", "audience": who}),
        json!({"op": "lights_in", "audience": who}),
        json!({"op": "groundworks_on", "world": TARN, "audience": who}),
    ] {
        out.push_str(&send(k, q).to_string());
    }
    out
}

fn told(out: &str, a: &str) -> bool {
    // A subject of a scene; `read_names` says back the address it was asked.
    out.contains(SECRET)
        || out.contains(&format!("{{\"address\":\"{a}\",\"facts\""))
        || out.contains(&format!("\"construct\":\"{a}\""))
}

#[test]
fn a_thing_placed_as_only_i_know_reaches_no_player_until_it_is_shown() {
    let mut k = kernel();
    // The world itself is fully known, to the table and to a crew of its own.
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    set(
        &mut k,
        json!({"address": TARN, "landmark": "known", "audience": "crew"}),
    );
    let a = place(&mut k, Some("gm_only"));
    for who in ["everyone", "crew"] {
        let out = sent_to(&mut k, who, &a);
        assert!(!told(&out, &a), "{who}: {out}");
        assert!(out.contains("Tarn"), "{who} knows the world itself");
    }
    let gm = send(
        &mut k,
        json!({"op": "scene", "audience": "gm", "scope": "u:kestrel", "at_s": 10}),
    );
    assert!(gm.to_string().contains(SECRET));
    let at = |k: &mut crate::Kernel| -> Value {
        send(k, json!({"op": "known_to", "address": a, "at_s": 10}))["value"]["audiences"][0]
            ["landmark"]
            .clone()
    };
    assert_eq!(at(&mut k), "gm_only");
    // One press shows the table, and only the table.
    let r = set(&mut k, json!({"address": a, "landmark": "known"}));
    assert_eq!(at(&mut k), "known");
    assert!(told(&sent_to(&mut k, "everyone", &a), &a));
    assert!(!told(&sent_to(&mut k, "crew", &a), &a));
    // One undo hides it again.
    send(
        &mut k,
        json!({"op": "undo_known", "undo": r["undo"], "at_s": 10}),
    );
    assert_eq!(at(&mut k), "gm_only");
    assert!(!told(&sent_to(&mut k, "everyone", &a), &a));
}

#[test]
fn left_out_a_placed_thing_is_as_known_as_its_place() {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    let a = place(&mut k, None);
    assert!(told(&sent_to(&mut k, "everyone", &a), &a));
}

#[test]
fn showing_a_world_and_all_in_it_shows_what_was_placed_there() {
    let mut k = kernel();
    let a = place(&mut k, Some("gm_only"));
    let r = set(
        &mut k,
        json!({"address": TARN, "landmark": "known", "scope": "children"}),
    );
    assert_eq!(r["changed"], 2, "{r}");
    assert!(told(&sent_to(&mut k, "everyone", &a), &a));
}

#[test]
fn a_place_goes_with_the_thing_it_was_made_for() {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    let a = place(&mut k, Some("gm_only"));
    let site = format!("{TARN}/feature:@sallow-ridge");
    let r = send(
        &mut k,
        json!({"op": "make_thing", "address": site, "level": "place", "known": a,
            "facts": {"feature.kind": "ruin", "place.lat": 0.2, "place.lon": -0.7}}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let r = send(
        &mut k,
        json!({"op": "set_authored_batch", "occurred_at_s": 0, "edits": [
            {"address": site, "field": "name", "value": "Sallow Ridge"}
        ]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let scene = |k: &mut crate::Kernel| {
        let r = send(
            k,
            json!({"op": "scene", "audience": "everyone", "scope": "u:kestrel", "at_s": 10}),
        );
        r.to_string().contains(&site)
    };
    assert!(!scene(&mut k));
    // One press on the wreck shows the place it lies at too, and hides both.
    set(&mut k, json!({"address": a, "landmark": "known"}));
    assert!(scene(&mut k));
    set(&mut k, json!({"address": a, "landmark": "gm_only"}));
    assert!(!scene(&mut k));
    // The place can still be told of on its own.
    set(&mut k, json!({"address": site, "landmark": "heard_of"}));
    assert!(scene(&mut k) && !told(&sent_to(&mut k, "everyone", &a), &a));
}

/// A piece that comes off a hidden thing lies beside it, under the known
/// world, and is as hidden as what it came from.
#[test]
fn what_comes_off_a_hidden_thing_is_hidden_too() {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    let split = |k: &mut crate::Kernel, a: &str| {
        let r = send(
            k,
            json!({"op": "split_construct", "address": a, "name": "Loose Hull", "mass_kg": 10.0, "at_s": 5}),
        );
        r["address"]
            .as_str()
            .unwrap_or_else(|| panic!("{r}"))
            .to_string()
    };
    let hull = |k: &mut crate::Kernel| {
        let q = json!({"op": "scene", "audience": "everyone", "scope": "u:kestrel", "at_s": 10});
        send(k, q).to_string().contains("Loose Hull")
    };
    let a = place(&mut k, Some("gm_only"));
    let piece = split(&mut k, &a);
    assert!(!hull(&mut k));
    set(&mut k, json!({"address": piece, "landmark": "known"}));
    assert!(hull(&mut k), "and is told of by itself");
}

/// What everyone may read about a world they know (a note, a route, a light,
/// who holds what) never names a hidden thing filed under it.
#[test]
fn nothing_told_of_a_known_world_names_the_hidden_thing_on_it() {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    let a = place(&mut k, Some("gm_only"));
    for q in [
        json!({"op": "add_note", "address": TARN, "links": [a], "text": "Lights were seen here.", "audience": "everyone", "at_s": 1}),
        json!({"op": "set_link", "id": "run", "a": TARN, "b": a, "name": "The run", "audience": "everyone", "at_s": 1}),
        json!({"op": "set_light", "parent": a, "id": "lamp", "flux_lm": 1000.0, "at": {"x_m": 0.0, "y_m": 0.0, "z_m": 1.0}, "audience": "everyone", "at_s": 1}),
        json!({"op": "hold", "place": a, "layer": "misc.trade", "key": "sallow", "status": "holds", "audience": "everyone", "at_s": 1}),
    ] {
        let r = send(&mut k, q.clone());
        assert_ne!(r["type"], "error", "{q}: {r}");
    }
    let reads = |k: &mut crate::Kernel, who: &str| {
        [
            json!({"op": "scene", "audience": who, "scope": "u:kestrel", "at_s": 10}),
            json!({"op": "links_in", "audience": who, "at_s": 10}),
            json!({"op": "lights_in", "audience": who, "at_s": 10}),
            json!({"op": "holdings", "audience": who, "place": TARN, "layer": "misc.trade", "inside": true, "at_s": 10}),
        ]
        .map(|q| send(k, q).to_string())
    };
    for r in reads(&mut k, "gm") {
        assert!(r.contains(&a), "{r}");
    }
    for r in reads(&mut k, "everyone") {
        assert!(!r.contains(&a), "{r}");
        assert!(!r.contains("\"error\""), "{r}");
    }
    set(&mut k, json!({"address": a, "landmark": "known"}));
    for r in reads(&mut k, "everyone") {
        assert!(r.contains(&a), "{r}");
    }
}

/// Ground worked for a hidden thing is told to nobody it is hidden from, and
/// a player's own machine lands them on the ground as it was before.
#[test]
fn ground_dug_for_a_hidden_thing_is_as_it_was_to_those_who_do_not_know_of_it() {
    use super::sol_tests::{open_sol_with, root, SOL};
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let mars = format!("{SOL}/body:mars");
    let start = || {
        let mut k = open_sol_with(&[packs["tarn-observe"].clone()], &[]);
        let q = json!({"op": "create", "under": mars, "name": SECRET, "at_s": 0, "known": "gm_only",
            "design": {"id": "mine", "kind": "site", "label": "Mine"}});
        let r = send(&mut k, q);
        let a = r["address"].as_str().unwrap_or_else(|| panic!("{r}"));
        let a = a.to_string();
        (k, a)
    };
    let dig = |k: &mut crate::Kernel, made_for: Option<Value>, by_m: f64| {
        let mut q = json!({"op": "set_groundwork", "world": mars, "id": "pit", "kind": "mine pit", "at_s": 1,
            "shape": {"line": [[1.0, 2.0]], "half_width_m": 0.0, "side_m": 400.0, "change": {"by_m": by_m}}});
        if let Some(x) = made_for {
            q["made_for"] = x;
        }
        send(k, q)
    };
    let works = |k: &mut crate::Kernel, who: &str| {
        let r = send(
            k,
            json!({"op": "groundworks_on", "world": mars, "audience": who, "at_s": 10}),
        );
        assert_eq!(r["type"], "groundworks_listed", "{r}");
        r
    };
    let count = |r: &Value| r["groundworks"].as_array().unwrap().len();
    let as_player = |k: &mut crate::Kernel| {
        let r = send(
            k,
            json!({"op": "set_caller", "caller": {"seat": "helm", "authority": "player", "audience": "everyone"}}),
        );
        assert_eq!(r["type"], "caller_set", "{r}");
    };
    let land = |k: &mut crate::Kernel| {
        let r = send(
            k,
            json!({"op": "plan_descent", "system": SOL, "body": mars, "quick": true, "lander": "moon-lander",
                "lat_deg": 1.0, "lon_deg": 2.0, "at_s": 10}),
        );
        assert_eq!(r["type"], "descent_planned", "{r}");
        r["descent"].clone()
    };

    let (mut k, mine) = start();
    let bare = land(&mut k);
    assert_eq!(
        dig(&mut k, Some("u:else/sys:1".into()), 300.0)["type"],
        "error"
    );
    assert_eq!(dig(&mut k, Some(7.into()), 300.0)["type"], "error");
    let r = dig(&mut k, Some(mine.clone().into()), 200.0);
    assert_ne!(r["type"], "error", "{r}");
    // Dug deeper with nothing said of what it is for.
    assert_ne!(dig(&mut k, None, 300.0)["type"], "error");
    assert_eq!(works(&mut k, "gm")["groundworks"][0]["made_for"], mine);
    assert_eq!(count(&works(&mut k, "everyone")), 0);
    let dug = land(&mut k);
    assert_ne!(dug, bare, "the game master lands on the ground as worked");
    as_player(&mut k);
    assert_eq!(land(&mut k), bare, "a player on the ground they know");

    // Shown the mine, they have its ground, and are not told whose it is. The
    // date looked at is the ground's: shown later than that, they know it still.
    let (mut k, mine) = start();
    dig(&mut k, Some(mine.clone().into()), 300.0);
    set(
        &mut k,
        json!({"address": mine, "landmark": "known", "at_s": 50}),
    );
    let told = works(&mut k, "everyone");
    assert_eq!(count(&told), 1, "{told}");
    assert!(!told.to_string().contains("made_for"), "{told}");
    let r = send(&mut k, json!({"op": "retire", "address": mine, "at_s": 9}));
    assert_eq!(r["type"], "retired", "{r}");
    assert_eq!(count(&works(&mut k, "everyone")), 1, "it outlasts the mine");
    as_player(&mut k);
    assert_eq!(land(&mut k), dug);

    // A tunnel under the ground (DG2) goes with its thing the same way.
    let (mut k, mine) = start();
    let r = send(
        &mut k,
        json!({"op": "set_groundwork", "world": mars, "id": "drift", "kind": "tunnel", "at_s": 1, "made_for": mine,
            "shape": {"line": [[1.0, 2.0], [1.001, 2.0]], "half_width_m": 3.0, "side_m": 0.0, "only": "dig",
                "change": {"to_m": [-40.0, -42.0]}, "under": {"high_m": 4.0}}}),
    );
    assert_ne!(r["type"], "error", "{r}");
    assert_eq!(count(&works(&mut k, "gm")), 1);
    assert_eq!(count(&works(&mut k, "everyone")), 0);
    set(
        &mut k,
        json!({"address": mine, "landmark": "known", "at_s": 50}),
    );
    let told = works(&mut k, "everyone");
    assert_eq!(told["groundworks"][0]["shape"]["under"]["high_m"], 4.0);

    // The mine is gone and its pit is not: still nothing to be told of.
    let (mut k, mine) = start();
    dig(&mut k, Some(mine.clone().into()), 300.0);
    let r = send(&mut k, json!({"op": "retire", "address": mine, "at_s": 5}));
    assert_eq!(r["type"], "retired", "{r}");
    assert_eq!(count(&works(&mut k, "everyone")), 0);
    // Cleared, it is ground like any other.
    dig(&mut k, Some(Value::Null), 300.0);
    assert_eq!(count(&works(&mut k, "everyone")), 1);
}

/// A ship the players know, standing at a place they do not, never names it.
#[test]
fn a_known_ship_does_not_name_the_hidden_place_it_stands_at() {
    use super::sol_tests::{open_sol_with, root, SOL};
    // Sol, with a pack that says what each audience is shown.
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let mut k = open_sol_with(&[packs["tarn-observe"].clone()], &[]);
    let make = |k: &mut crate::Kernel, name: &str, known: Option<&str>| {
        let mut q = json!({"op": "create", "under": SOL, "name": name, "at_s": 0,
            "design": {"id": "tug", "kind": "ship", "label": "Tug"}});
        if let Some(x) = known {
            q["known"] = x.into();
        }
        let r = send(k, q);
        r["address"]
            .as_str()
            .unwrap_or_else(|| panic!("{r}"))
            .to_string()
    };
    let ship = make(&mut k, "Known Tug", None);
    set(&mut k, json!({"address": ship, "landmark": "known"}));
    let den = make(&mut k, SECRET, Some("gm_only"));
    let lies = |k: &mut crate::Kernel, who: &str, state: Value| {
        let r = send(
            k,
            json!({"op": "log_flight", "construct": who, "at_s": 0,
                "piece": {"from_s": 0, "mark": "authored", "why": "put there", "state": state}}),
        );
        assert_eq!(r["type"], "flight_logged", "{r}");
    };
    let site = format!("{SOL}/body:mars/feature:@sallow-ridge");
    lies(
        &mut k,
        &den,
        json!({"kind": "landed", "body": "Mars", "lat_deg": 1.0, "lon_deg": 2.0, "place": site}),
    );
    let at = |k: &mut crate::Kernel, who: &str| {
        let r = send(
            k,
            json!({"op": "ships_at", "audience": who, "system": SOL, "at_s": 10}),
        );
        assert_eq!(r["type"], "ships_are", "{r}");
        r.to_string()
    };
    for (state, secret) in [
        (
            json!({"kind": "landed", "body": "Mars", "lat_deg": 1.0, "lon_deg": 2.0, "place": site}),
            "sallow-ridge",
        ),
        (json!({"kind": "docked", "to": den}), den.as_str()),
    ] {
        lies(&mut k, &ship, state);
        assert!(at(&mut k, "gm").contains(secret));
        let out = at(&mut k, "everyone");
        assert!(out.contains(&ship), "{out}");
        assert!(!out.contains(secret) && !out.contains(SECRET), "{out}");
        assert!(!out.contains("docked"), "nor says it is held: {out}");
    }
}

#[test]
fn no_other_start_can_be_asked_for() {
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op": "create", "under": TARN, "known": "seen", "at_s": 0,
            "design": {"id": "wreck", "kind": "wreck", "label": "Wreck"}}),
    );
    assert_eq!(r["code"], "bad_landmark", "{r}");
}
