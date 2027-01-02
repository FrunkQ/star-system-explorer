//! DK2: doors as an order sees them: how each stands, what goes behind it, and asking one to open.

use crate::*;
use serde_json::{json, Value as J};

const HOST: &str = "u:dk/ship:host";
const SKIFF: &str = "u:dk/ship:skiff";
const BASE: &str = "u:dk/ship:base";

fn ask(k: &mut Kernel, r: J) -> J {
    let r = serde_json::from_value(r).expect("a request");
    serde_json::to_value(k.handle(r)).unwrap()
}
fn t0() -> i64 {
    crate::clock::present_s()
}
fn set(k: &mut Kernel, address: &str, field: &str, value: J, at_s: i64) {
    let r = ask(
        k,
        json!({"op": "set_authored", "edit": {"address": address, "field": field, "value": value, "occurred_at_s": at_s}}),
    );
    assert_eq!(r["type"], "authored", "{r}");
}

/// A door 6 m each way with a deck, and a room 10 m deep behind it.
fn doorway() -> J {
    json!({"open_m": [-3, 3, -3, 3], "face_m": 5, "floor_m": -3,
        "walls": [[1, 0, 0, 4], [-1, 0, 0, 4], [0, 1, 0, 4], [0, -1, 0, 3], [0, 0, 1, 5], [0, 0, -1, 5]]})
}

/// A host with a bow door, a hold a game master keeps shut and a folding
/// radiator, a skiff that is measured, and a base with a garage.
fn campaign() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "dk", "seed": "dk2"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let door = json!({"side": "starboard", "long_m": 6, "across_m": 6, "opens": "leaves"});
    let host = json!({"format": "sse.design/1", "id": "host", "made": {"build": {"name": "host", "parts": [
            {"key": "bow", "part": "bay", "door": door},
            {"key": "hold", "part": "bay", "on": "bow", "door": door, "visitors": false}]}},
        "states": [
            {"id": "open", "poses": {"bow": "open", "hold": "open"}, "to": [{"state": "closed", "s": 45}]},
            {"id": "closed", "poses": {"bow": "shut", "hold": "shut"}, "to": [{"state": "open", "s": 45}]}],
        "sizes": {"across_m": {"open": [40, 12, 12], "closed": [40, 12, 12]}, "doors": {"bow": doorway()}}});
    let skiff = json!({"format": "sse.design/1", "id": "skiff", "made": {"build": {"name": "skiff",
        "parts": [{"key": "a", "part": "pod-2m"}]}}, "sizes": {"across_m": {"": [5, 2, 2]}}});
    for d in [host, skiff] {
        let r = ask(&mut k, json!({"op": "keep_design", "design": d, "at_s": 0}));
        assert_eq!(r["type"], "design_kept", "{r}");
    }
    let t = t0();
    set(
        &mut k,
        HOST,
        "construct.design",
        json!({"design": "host"}),
        t,
    );
    set(
        &mut k,
        HOST,
        "construct.state",
        json!({"state": "closed"}),
        t,
    );
    set(
        &mut k,
        SKIFF,
        "construct.design",
        json!({"design": "skiff"}),
        t,
    );
    let garage = json!({"build": {"name": "base", "parts": [{"key": "g", "part": "room-garage"}]}});
    set(&mut k, BASE, "construct.design", garage, t);
    k
}
fn doors(k: &mut Kernel, who: &str, visitor: Option<&str>, at_s: i64) -> Vec<J> {
    let mut r = json!({"op": "doors_of", "address": who, "at_s": at_s});
    if let Some(v) = visitor {
        r["visitor"] = json!(v);
    }
    let r = ask(k, r);
    assert_eq!(r["type"], "doors_are", "{r}");
    r["doors"].as_array().unwrap().clone()
}
fn open(k: &mut Kernel, who: &str, door: &str, visitor: bool, at_s: i64) -> J {
    ask(
        k,
        json!({"op": "ask_door", "address": who, "door": door, "open": true, "visitor": visitor.then_some(SKIFF), "at_s": at_s}),
    )
}

#[test]
fn a_visitor_s_door_opens_in_its_own_time_and_no_other_moves() {
    let (mut k, t) = (campaign(), t0() + 100);
    let all = doors(&mut k, HOST, None, t);
    assert_eq!(all.len(), 2);
    assert!(all.iter().all(|d| d["stands"]["open"] == false), "{all:?}");
    let r = open(&mut k, HOST, "bow", true, t);
    assert_eq!(
        (&r["granted"], &r["there_s"]),
        (&json!(true), &json!(t + 45)),
        "{r}"
    );
    let half = doors(&mut k, HOST, None, t + 20);
    assert_eq!(
        half[0]["stands"],
        json!({"open": false, "moving": {"to_open": true, "there_s": t + 45}})
    );
    assert_eq!(
        half[1]["stands"],
        json!({"open": false}),
        "the other stays as it is"
    );
    // Asked again on the way: the same moment, and nothing more is written.
    let again = open(&mut k, HOST, "bow", true, t + 20);
    assert_eq!(again["there_s"], json!(t + 45));
    assert_eq!(again["event_id"], J::Null);
    let after = doors(&mut k, HOST, None, t + 45);
    assert_eq!(after[0]["stands"], json!({"open": true}));
    // Put in another state since, both doors stand as that one says.
    set(
        &mut k,
        HOST,
        "construct.state",
        json!({"state": "open"}),
        t + 60,
    );
    set(
        &mut k,
        HOST,
        "construct.state",
        json!({"state": "closed"}),
        t + 90,
    );
    let open_now = doors(&mut k, HOST, None, t + 70);
    assert!(
        open_now.iter().all(|d| d["stands"]["open"] == true),
        "{open_now:?}"
    );
}

#[test]
fn a_door_kept_shut_says_why_to_a_visitor_and_opens_for_the_game_master() {
    let (mut k, t) = (campaign(), t0() + 100);
    let r = open(&mut k, HOST, "hold", true, t);
    assert_eq!(
        (&r["type"], &r["granted"]),
        (&json!("door_asked"), &json!(false)),
        "{r}"
    );
    assert!(r["why"].as_str().unwrap().contains("kept shut"), "{r}");
    assert_eq!(r["event_id"], J::Null, "nothing is written");
    assert_eq!(doors(&mut k, HOST, None, t)[1]["visitors"], false);
    assert_eq!(open(&mut k, HOST, "hold", false, t)["granted"], true);
    for (who, door) in [(HOST, "nothing"), (SKIFF, "a")] {
        assert_eq!(open(&mut k, who, door, true, t)["code"], "door_refused");
    }
}

#[test]
fn what_goes_behind_a_door_is_told_from_the_kept_sizes_and_not_known_is_never_no() {
    let (mut k, t) = (campaign(), t0() + 100);
    let all = doors(&mut k, HOST, Some(SKIFF), t);
    assert_eq!(all[0]["fit"]["goes"], "in", "{all:?}");
    assert_eq!(all[1]["fit"], J::Null, "the hold is not measured");
    let big = doors(&mut k, HOST, Some(HOST), t);
    assert_eq!(big[0]["fit"]["goes"], "no", "{big:?}");
    assert_eq!(doors(&mut k, HOST, Some(BASE), t)[0]["fit"], J::Null);
}

#[test]
fn a_garage_is_shut_until_a_visitor_comes() {
    let (mut k, t) = (campaign(), t0() + 100);
    assert_eq!(
        doors(&mut k, BASE, None, t)[0]["stands"],
        json!({"open": false})
    );
    let r = open(&mut k, BASE, "g", true, t);
    assert_eq!(r["there_s"], json!(t + 60), "{r}");
    assert_eq!(
        doors(&mut k, BASE, None, t + 60)[0]["stands"],
        json!({"open": true})
    );
}

/// One ask for a visitor: through at a second, or standing in the way.
fn comes(k: &mut Kernel, who: &str, through: Option<i64>, at_s: i64) -> J {
    let r = ask(
        k,
        json!({"op": "ask_door", "address": HOST, "door": "bow", "open": true, "visitor": who, "through_s": through, "at_s": at_s}),
    );
    assert_eq!(r["granted"], true, "{r}");
    r
}
fn by_hand(k: &mut Kernel, open: bool, at_s: i64) -> J {
    ask(
        k,
        json!({"op": "ask_door", "address": HOST, "door": "bow", "open": open, "at_s": at_s}),
    )
}
/// Whether the bow door stands open all the way at each of these seconds.
fn bow(k: &mut Kernel, at: &[i64]) -> Vec<bool> {
    at.iter()
        .map(|t| doors(k, HOST, None, *t)[0]["stands"]["open"] == true)
        .collect()
}

#[test]
fn it_shuts_by_itself_after_the_last_visitor_whatever_order_they_were_asked_in() {
    let t = t0() + 100;
    // The skiff is through at 200, the base's buggy comes at 100 and is through at 400.
    let times = [t + 44, t + 45, t + 250, t + 399, t + 400, t + 460];
    let want = vec![false, true, true, true, false, false];
    let asks = [(SKIFF, t, t + 200), (BASE, t + 100, t + 400)];
    for turn in [[0, 1], [1, 0]] {
        let mut k = campaign();
        for i in turn {
            let (who, at, through) = asks[i];
            comes(&mut k, who, Some(through), at);
        }
        assert_eq!(bow(&mut k, &times), want, "{turn:?}");
    }
    // And the long stay first, the short one in the middle of it.
    for turn in [[0, 1], [1, 0]] {
        let asks = [(SKIFF, t, t + 400), (BASE, t + 100, t + 200)];
        let mut k = campaign();
        for i in turn {
            comes(&mut k, asks[i].0, Some(asks[i].2), asks[i].1);
        }
        assert_eq!(bow(&mut k, &times), want, "{turn:?}");
    }
}

#[test]
fn a_door_left_by_hand_stays_as_it_was_left() {
    let (mut k, t) = (campaign(), t0() + 100);
    by_hand(&mut k, true, t);
    // Open already: the visitor is let in, and the door is not its to shut.
    let r = comes(&mut k, SKIFF, Some(t + 200), t + 100);
    assert_eq!((&r["there_s"], &r["event_id"]), (&json!(t + 100), &J::Null));
    assert_eq!(bow(&mut k, &[t + 150, t + 500]), [true, true]);
    // Opened by hand while it stands open for somebody: it does not move, and stays.
    let mut k = campaign();
    comes(&mut k, SKIFF, Some(t + 200), t);
    by_hand(&mut k, true, t + 100);
    assert_eq!(bow(&mut k, &[t + 99, t + 100, t + 201, t + 900]), [true; 4]);
    // Shut by hand in front of them: shut it is, until the next one comes.
    let mut k = campaign();
    comes(&mut k, SKIFF, Some(t + 500), t);
    comes(&mut k, BASE, Some(t + 900), t + 700);
    by_hand(&mut k, false, t + 100);
    assert_eq!(
        bow(
            &mut k,
            &[t + 99, t + 100, t + 300, t + 699, t + 800, t + 999]
        ),
        [true, false, false, false, true, false]
    );
}

#[test]
fn one_that_stands_in_the_way_keeps_it_open_until_it_says_so() {
    let (mut k, t) = (campaign(), t0() + 100);
    comes(&mut k, SKIFF, None, t);
    comes(&mut k, BASE, Some(t + 200), t + 100);
    assert_eq!(bow(&mut k, &[t + 300, t + 99_999]), [true, true]);
    comes(&mut k, SKIFF, Some(t + 1000), t + 900);
    assert_eq!(
        bow(&mut k, &[t + 899, t + 999, t + 1000, t + 1045]),
        [true, true, false, false]
    );
    // Or it says it is done; that never shuts it on another.
    let mut k = campaign();
    comes(&mut k, SKIFF, None, t);
    comes(&mut k, BASE, Some(t + 400), t + 100);
    let done = json!({"op": "ask_door", "address": HOST, "door": "bow", "open": false, "visitor": SKIFF, "at_s": t + 200});
    assert_eq!(ask(&mut k, done)["granted"], true);
    assert_eq!(bow(&mut k, &[t + 300, t + 400]), [true, false]);
    let never = json!({"op": "ask_door", "address": HOST, "door": "bow", "open": true, "visitor": SKIFF, "through_s": t - 1, "at_s": t});
    assert_eq!(ask(&mut k, never)["code"], "bad_value");
}

#[test]
fn one_door_s_ask_is_not_forgotten_by_a_later_one_of_another_nor_names_who_called() {
    let (mut k, t) = (campaign(), t0() + 100);
    // Written first, dated later, and of the other door.
    let r = ask(
        &mut k,
        json!({"op": "ask_door", "address": HOST, "door": "hold", "open": true, "at_s": t + 100}),
    );
    assert_eq!(r["granted"], true, "{r}");
    comes(&mut k, SKIFF, Some(t + 300), t);
    assert_eq!(
        bow(&mut k, &[t + 90, t + 200, t + 300]),
        [true, true, false]
    );
    assert_eq!(
        doors(&mut k, HOST, None, t + 200)[1]["stands"]["open"],
        true
    );
    let host: Address = HOST.parse().unwrap();
    let st = k
        .universe()
        .unwrap()
        .chronicle
        .state_at(UniverseTime::seconds(t + 200));
    let kept = serde_json::to_string(st.get(&host, "construct.doors").unwrap()).unwrap();
    assert!(kept.contains("visits") && !kept.contains("skiff"), "{kept}");
}
