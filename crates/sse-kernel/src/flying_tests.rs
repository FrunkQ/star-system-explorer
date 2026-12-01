//! TV1 and TV3 through the API: a planned leg solved and written, the ship
//! on the chart at any date with its track, the pack's recorded flights held
//! beside the record and drawn the same way, players seeing only what their
//! scene shows, and reads that never move the record.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const D: i64 = 86_400;
const SHIP: &str = "u:sol/construct:beowulf";

fn open() -> Kernel {
    let mut k = Kernel::new();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let nav: J = serde_json::from_str(
        &std::fs::read_to_string(root.join("packs/base-nav/pack.json")).unwrap(),
    )
    .unwrap();
    let r = ask(&mut k, json!({"op": "load_stack", "packs": [nav]}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = k.handle_json(r#"{"op":"open_universe","id":"sol","seed":"flying"}"#);
    assert!(r.contains("universe_opened"), "{r}");
    k
}

/// A voyage leg to Mars as Voyages writes it: twenty days' wait, then a torch flight.
fn leg(from_s: i64, to_s: i64, kind: &str) -> J {
    json!({ "from_s": from_s, "to_s": to_s, "mark": "planned", "state": { "kind": "course", "course": { "kind": "planned",
        "course": { "from": "Earth", "to": "Mars", "course": kind, "wait_days": 20.0, "home_days": (to_s - from_s) as f64 / 86400.0, "means": "course" } } } })
}

#[test]
fn a_planned_leg_is_solved_written_and_flown_on_the_chart() {
    let mut k = open();
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    let r = ask(
        &mut k,
        json!({"op": "solve_flight", "piece": leg(a, b, "torch"), "fixture": "sol", "accel_g": 0.1}),
    );
    assert_eq!(r["type"], "flight_solved", "{r}");
    assert_eq!(r["notes"], json!([]), "{r}");
    let pieces = r["pieces"].as_array().unwrap().clone();
    assert_eq!(pieces.len(), 3, "the wait, the flight, parked on arrival");
    assert_eq!(pieces[0]["state"]["kind"], "orbit");
    assert_eq!(pieces[1]["state"]["course"]["kind"], "torch");
    assert_eq!(pieces[1]["from_s"], a + 20 * D);
    assert_eq!(pieces[2]["state"]["kind"], "orbit");
    assert_eq!(pieces[2]["state"]["around"], "Mars");
    assert!(pieces[2]["to_s"].is_null(), "kept, open-ended");
    // TV2: the leg's marks, in order.
    let kinds: Vec<&str> = r["marks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["kind"].as_str().unwrap())
        .collect();
    assert_eq!(
        kinds,
        ["depart", "burn", "turnover", "capture", "arrive"],
        "{r}"
    );
    for p in pieces {
        let r = ask(
            &mut k,
            json!({"op": "log_flight", "construct": SHIP, "piece": p, "at_s": 0}),
        );
        assert_eq!(r["type"], "flight_logged", "{r}");
    }
    ask(
        &mut k,
        json!({"op": "log_flight", "construct": SHIP, "name": "Beowulf", "at_s": 0}),
    );
    // Halfway through the flight, between Earth and Mars and moving.
    let mid = a + 20 * D + (3 * D / 2);
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": mid, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "ships_are", "{r}");
    let ships = r["ships"].as_array().unwrap();
    assert_eq!(ships.len(), 1, "{r}");
    let s = &ships[0];
    assert_eq!(
        (
            s["construct"].as_str(),
            s["kind"].as_str(),
            s["name"].as_str()
        ),
        (Some(SHIP), Some("course"), Some("Beowulf"))
    );
    let d = s["r_m"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap() * x.as_f64().unwrap())
        .sum::<f64>()
        .sqrt()
        / 1.495978707e11;
    // A straight chord between the two worlds: inside both orbits when they are far apart round the Sun.
    assert!(d > 0.3 && d < 1.7, "{d} au");
    // flight_log's where_at says the same.
    let w = ask(
        &mut k,
        json!({"op": "flight_log", "construct": SHIP, "where_at": mid, "fixture": "sol"}),
    );
    assert_eq!(w["at"]["r_m"], s["r_m"]);
    // The track: ink behind the date, pencil ahead, a turnover between.
    let t = ask(
        &mut k,
        json!({"op": "flight_track", "construct": SHIP, "at_s": mid, "fixture": "sol", "points": 16}),
    );
    assert_eq!(t["type"], "flight_track_is", "{t}");
    let runs = t["track"]["runs"].as_array().unwrap();
    assert_eq!(
        runs.iter()
            .map(|r| r["pen"].as_str().unwrap())
            .collect::<Vec<_>>(),
        ["ink", "pencil"]
    );
    assert!(t["track"]["marks"]
        .as_array()
        .unwrap()
        .iter()
        .any(|m| m["kind"] == "turnover"));
    // TV2, flight_now: the log is the one record of where the ship is.
    let now = |k: &mut Kernel, t: i64| {
        let r = ask(
            k,
            json!({"op": "flight_now", "construct": SHIP, "at_s": t, "fixture": "sol"}),
        );
        assert_eq!(r["type"], "flight_now_is", "{r}");
        r["now"].clone()
    };
    let w = now(&mut k, a + 5 * D);
    assert_eq!(
        (w["stage"].as_str(), w["at"].as_str()),
        (Some("parked"), Some("Earth")),
        "{w}"
    );
    assert_eq!(w["departs_s"], a + 20 * D, "{w}");
    assert_eq!(w["next_mark"]["kind"], "burn", "{w}");
    let w = now(&mut k, mid);
    assert_eq!(w["stage"], "coasting", "{w}");
    assert!(w["at"].is_null(), "{w}");
    assert_eq!(w["arrive_s"], b, "{w}");
    assert_eq!(w["r_m"], s["r_m"]);
    let w = now(&mut k, a + 20 * D + 600);
    assert_eq!(w["stage"], "burning", "{w}");
    let w = now(&mut k, b + 40 * D);
    assert_eq!(
        (w["stage"].as_str(), w["at"].as_str()),
        (Some("parked"), Some("Mars")),
        "{w}"
    );
    let w = now(&mut k, a - D);
    assert_eq!(w["stage"], "before", "{w}");
    let r = ask(
        &mut k,
        json!({"op": "flight_now", "construct": "u:sol/construct:nobody", "at_s": a, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

#[test]
fn a_leg_written_before_plans_kept_their_numbers_is_solved_on_reading() {
    let mut k = open();
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    ask(
        &mut k,
        json!({"op": "log_flight", "construct": SHIP, "piece": leg(a, b, "torch"), "at_s": 0}),
    );
    let r = ask(
        &mut k,
        json!({"op": "flight_log", "construct": SHIP, "where_at": a + 21 * D, "fixture": "sol"}),
    );
    assert_eq!(r["at"]["kind"], "course", "{r}");
    assert!(r["at"]["r_m"].is_array(), "{r}");
}

#[test]
fn reading_ships_never_moves_the_record() {
    let mut k = open();
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    for p in ask(
        &mut k,
        json!({"op": "solve_flight", "piece": leg(a, b, "lambert"), "fixture": "sol"}),
    )["pieces"]
        .as_array()
        .unwrap()
        .clone()
    {
        ask(
            &mut k,
            json!({"op": "log_flight", "construct": SHIP, "piece": p, "at_s": 0}),
        );
    }
    let head = |k: &mut Kernel| {
        ask(k, json!({"op": "log_flight", "construct": "u:sol/construct:probe", "name": "probe", "at_s": 0}))["record_hash"].clone()
    };
    let mut k2 = open();
    for p in ask(
        &mut k2,
        json!({"op": "solve_flight", "piece": leg(a, b, "lambert"), "fixture": "sol"}),
    )["pieces"]
        .as_array()
        .unwrap()
        .clone()
    {
        ask(
            &mut k2,
            json!({"op": "log_flight", "construct": SHIP, "piece": p, "at_s": 0}),
        );
    }
    // One kernel watches every day of the flight, forwards and back; the other never looks.
    let mut seen = vec![];
    for d in (0..40).chain((0..40).rev()) {
        let r = ask(
            &mut k,
            json!({"op": "ships_at", "at_s": a + d * D / 2, "fixture": "sol"}),
        );
        seen.push(r["ships"].clone());
        ask(
            &mut k,
            json!({"op": "flight_track", "construct": SHIP, "at_s": a + d * D / 2, "fixture": "sol"}),
        );
    }
    assert_eq!(seen[3], seen[76], "the same day read twice is the same");
    assert_eq!(head(&mut k), head(&mut k2));
    // And what the watched kernel reads at a date is what the unwatched one reads there first time.
    let late = a + 25 * D;
    assert_eq!(
        ask(
            &mut k,
            json!({"op": "ships_at", "at_s": late, "fixture": "sol"})
        )["ships"],
        ask(
            &mut k2,
            json!({"op": "ships_at", "at_s": late, "fixture": "sol"})
        )["ships"]
    );
}

#[test]
fn the_packs_recorded_flights_are_held_and_drawn() {
    let mut k = open();
    let root =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../store-packs/sol-today/logs");
    let read = |f: &str| -> J {
        serde_json::from_str(&std::fs::read_to_string(root.join(f)).unwrap()).unwrap()
    };
    let logs = vec![
        read("voyager-2.json"),
        read("cassini.json"),
        read("apollo-11.json"),
        read("earth-orbit/zarya.json"),
    ];
    let r = ask(
        &mut k,
        json!({"op": "hold_flights", "source": "sol-today", "logs": logs}),
    );
    assert_eq!(r["type"], "flights_held", "{r}");
    assert_eq!(r["held"], 4, "{r}");
    // Between Voyager 2's Saturn and Uranus flybys: Voyager 2 cruising round the Sun.
    let t: i64 = 62_600_000_000;
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol"}),
    );
    let v2 = r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["construct"] == "voyager-2")
        .unwrap_or_else(|| panic!("{r}"));
    assert_eq!(v2["source"], "sol-today");
    let d = v2["r_m"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap() * x.as_f64().unwrap())
        .sum::<f64>()
        .sqrt()
        / 1.495978707e11;
    assert!(d > 9.5 && d < 19.3, "between Saturn and Uranus: {d} au");
    let tr = ask(
        &mut k,
        json!({"op": "flight_track", "construct": "voyager-2", "at_s": t, "fixture": "sol"}),
    );
    assert_eq!(tr["type"], "flight_track_is", "{tr}");
    assert!(tr["track"]["runs"].as_array().unwrap().len() >= 2, "{tr}");
    // Players see published history too; letting the source go empties the chart.
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol", "audience": "players"}),
    );
    assert!(
        r["ships"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["construct"] == "voyager-2"),
        "{r}"
    );
    // Held for one system only: read nowhere else (here, not in the NAV fixture).
    let one = vec![read("voyager-2.json")];
    let r = ask(
        &mut k,
        json!({"op": "hold_flights", "source": "sol-today", "system": "u:sol/sys:sol", "logs": one}),
    );
    assert_eq!(r["held"], 1, "{r}");
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol"}),
    );
    assert_eq!(r["ships"], json!([]), "{r}");
    ask(
        &mut k,
        json!({"op": "hold_flights", "source": "sol-today", "logs": one}),
    );
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol"}),
    );
    assert_eq!(r["ships"].as_array().unwrap().len(), 1, "{r}");
    ask(
        &mut k,
        json!({"op": "hold_flights", "source": "sol-today", "logs": []}),
    );
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol"}),
    );
    assert_eq!(r["ships"], json!([]));
}

#[test]
fn players_see_only_the_ships_their_scene_shows() {
    let mut k = open();
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    for p in ask(
        &mut k,
        json!({"op": "solve_flight", "piece": leg(a, b, "torch"), "fixture": "sol"}),
    )["pieces"]
        .as_array()
        .unwrap()
        .clone()
    {
        ask(
            &mut k,
            json!({"op": "log_flight", "construct": SHIP, "piece": p, "at_s": 0}),
        );
    }
    let gm = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": a + 21 * D, "fixture": "sol"}),
    );
    assert_eq!(gm["ships"].as_array().unwrap().len(), 1);
    // The players have been shown nothing of a system named by fixture: no record ships.
    let p = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": a + 21 * D, "fixture": "sol", "audience": "players"}),
    );
    assert_eq!(p["ships"], json!([]), "{p}");
}
