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
    assert_eq!(pieces[1]["state"]["course"]["kind"], "two_burns");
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
    // Under way and clear of both worlds it is placed by the star, turning over halfway of a flight that burns all the way (TV12); parked, it is so
    // far from the world it circles, going round it (UR8).
    assert_eq!(s["near"]["with"], "star", "{s}");
    assert_eq!(s["words"], "braking on its way to Mars", "{s}");
    assert_eq!(s["burn"]["throttle"], 1.0, "{s}");
    let r = ask(
        &mut k,
        json!({"op": "ships_at", "at_s": b + 9 * D, "fixture": "sol"}),
    );
    let parked = &r["ships"][0];
    assert_eq!(parked["kind"], "orbit", "{parked}");
    let v3 = |v: &J| [0, 1, 2].map(|i| v[i].as_f64().unwrap());
    let (r_m, v_m_s) = (v3(&parked["near"]["r_m"]), v3(&parked["near"]["v_m_s"]));
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let (far, fast) = (dot(r_m, r_m).sqrt(), dot(v_m_s, v_m_s).sqrt());
    assert!(
        far > 3.3895e6 && far < 1e8,
        "outside Mars and close to it: {far} m"
    );
    // A circle: v² r is Mars's own pull (4.2828e13 m³ s⁻²), and the speed is across the radius.
    assert!(
        (fast * fast * far / 4.2828e13 - 1.0).abs() < 0.02,
        "{fast} m/s at {far} m"
    );
    assert!(dot(r_m, v_m_s).abs() < 1e-3 * far * fast, "{parked}");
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
    assert_eq!(w["stage"], "burning", "{w}");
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
    // The pack's dates count from J2000.0 (its `dates` declaration); the nav
    // fixture "sol" keeps its own clock with J2000.0 at T0, so the logs are
    // moved onto it here.
    let read = |f: &str| -> J {
        let mut l: sse_nav::flightlog::FlightLog =
            serde_json::from_str(&std::fs::read_to_string(root.join(f)).unwrap()).unwrap();
        l.moved_by(T0).unwrap();
        serde_json::to_value(l).unwrap()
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

// ---------------------------------------------------------------- TV10

fn now_of(k: &mut Kernel, t: i64) -> J {
    let r = ask(
        k,
        json!({"op": "flight_now", "construct": SHIP, "at_s": t, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_now_is", "{r}");
    r["now"].clone()
}

/// Parked round Earth from the fixture's epoch, open-ended: where the ship is before any flight.
fn parked_at_earth(k: &mut Kernel) {
    let p = json!({ "from_s": T0, "mark": "authored", "state": { "kind": "orbit", "around": "Earth",
        "elements": { "a_m": 7.0e6, "e": 0.0, "epoch_s": T0 } } });
    let r = ask(
        k,
        json!({"op": "log_flight", "construct": SHIP, "piece": p, "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
}

fn commit(k: &mut Kernel, a: i64, b: i64) -> J {
    let r = ask(
        k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg(a, b, "torch")], "accel_g": 0.1, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    r["flight"].clone()
}

#[test]
fn a_committed_flight_flies_on_the_clock_and_a_new_plan_replaces_it() {
    let mut k = open();
    parked_at_earth(&mut k);
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    let f = commit(&mut k, a, b);
    assert_eq!(f["depart_s"], a);
    assert_eq!(f["arrive_s"], b);
    assert_eq!(f["replaced"], 0);
    assert!(f["flight_id"]
        .as_str()
        .unwrap()
        .starts_with("flight:beowulf@"));
    assert_eq!(f["marks"][0]["kind"], "depart");
    assert_eq!(now_of(&mut k, a + 5 * D)["stage"], "parked");
    // Three days to Mars leave no time to coast.
    assert_eq!(now_of(&mut k, a + 20 * D + 3 * D / 2)["stage"], "burning");
    let w = now_of(&mut k, b + D);
    assert_eq!(
        (w["stage"].as_str(), w["at"].as_str()),
        (Some("parked"), Some("Mars")),
        "{w}"
    );
    // Before it leaves, a new plan to arrive later replaces the old one wholesale.
    let f2 = commit(&mut k, a, b + 10 * D);
    assert!(f2["replaced"].as_u64().unwrap() >= 4, "{f2}");
    let w = now_of(&mut k, b + D);
    assert!(
        w["at"].is_null() && w["stage"] != "parked",
        "the old arrival is gone: {w}"
    );
    assert_eq!(w["arrive_s"], b + 10 * D);
}

#[test]
fn cancelling_keeps_the_path_it_is_on() {
    let mut k = open();
    parked_at_earth(&mut k);
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    commit(&mut k, a, b);
    // Offered at every second, with its risk: parked, it is safe.
    let w = now_of(&mut k, a + 5 * D);
    assert_eq!(w["cancel"]["risk"], "safe", "{w}");
    // Mid-flight it is high: the ship drifts on round the star.
    let mid = a + 21 * D;
    let w = now_of(&mut k, mid);
    assert_eq!(w["cancel"]["risk"], "high", "{w}");
    let before = w["r_m"].clone();
    // A dry run says the same and writes nothing.
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": mid, "at_s": 0, "fixture": "sol", "dry_run": true}),
    );
    assert_eq!(
        (
            r["result"]["risk"].as_str(),
            r["result"]["written"].as_array().map(Vec::len)
        ),
        (Some("high"), Some(0)),
        "{r}"
    );
    assert_eq!(now_of(&mut k, b + D)["at"], "Mars");
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": mid, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_changed", "{r}");
    assert_eq!(r["result"]["risk"], "high");
    assert!(r["result"]["withdrawn"].as_u64().unwrap() >= 2, "{r}");
    // The flown part stays; at the cancel it is where it was (to a metre); later it is not at Mars.
    let after = now_of(&mut k, mid)["r_m"].clone();
    let gap: f64 = (0..3)
        .map(|i| {
            let d = after[i].as_f64().unwrap() - before[i].as_f64().unwrap();
            d * d
        })
        .sum::<f64>()
        .sqrt();
    assert!(gap < 1.0, "{gap} m");
    assert_eq!(now_of(&mut k, a + 20 * D + 3600)["stage"], "burning");
    let w = now_of(&mut k, b + 10 * D);
    assert_eq!(w["stage"], "coasting", "{w}");
    assert!(w["at"].is_null(), "{w}");
    assert!(w["words"].as_str().unwrap().contains("orbit around"), "{w}");
}

#[test]
fn cancelling_while_parked_stays_parked() {
    let mut k = open();
    parked_at_earth(&mut k);
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    commit(&mut k, a, b);
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": a + 5 * D, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["result"]["risk"], "safe", "{r}");
    let w = now_of(&mut k, b + 30 * D);
    assert_eq!(
        (w["stage"].as_str(), w["at"].as_str()),
        (Some("parked"), Some("Earth")),
        "{w}"
    );
}

#[test]
fn the_gm_puts_a_flight_back_or_moves_the_ship() {
    let mut k = open();
    parked_at_earth(&mut k);
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    let f = commit(&mut k, a, b);
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "put_back", "when_s": a + 21 * D, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_changed", "{r}");
    assert_eq!(r["result"]["flight_id"], f["flight_id"]);
    let w = now_of(&mut k, a + 21 * D);
    assert_eq!(
        (w["stage"].as_str(), w["at"].as_str()),
        (Some("parked"), Some("Earth")),
        "{w}"
    );
    // The log keeps a line saying the GM did it.
    let l = ask(&mut k, json!({"op": "flight_log", "construct": SHIP}));
    assert!(
        l["log"]["events"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["type"] == "put_back"),
        "{l}"
    );
    // Moved at once: landed on Mars from that second, with no flight drawn.
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "move", "when_s": a + 25 * D, "at_s": 0, "fixture": "sol",
               "to": {"kind": "landed", "body": "Mars", "lat_deg": 4.5, "lon_deg": 137.4}}),
    );
    assert_eq!(r["type"], "flight_changed", "{r}");
    let w = now_of(&mut k, a + 26 * D);
    assert_eq!(
        (w["stage"].as_str(), w["at"].as_str()),
        (Some("landed"), Some("Mars")),
        "{w}"
    );
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "teleport", "when_s": a, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

// ------------------------------------------------- FL1: one way to commit

/// The universe with the manifest pack too, so a ship's tanks are kept values.
fn open_with_tanks() -> Kernel {
    let mut k = Kernel::new();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let pack = |n: &str| -> J {
        serde_json::from_str(
            &std::fs::read_to_string(root.join(format!("packs/{n}/pack.json"))).unwrap(),
        )
        .unwrap()
    };
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("base-nav"), pack("base-manifest")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = k.handle_json(r#"{"op":"open_universe","id":"sol","seed":"flying"}"#);
    assert!(r.contains("universe_opened"), "{r}");
    k
}

/// A planned leg between two worlds of the Sol fixture, with what it leaves in the tank.
fn leg_with(from: &str, to: &str, from_s: i64, to_s: i64, left_t: f64) -> J {
    json!({ "from_s": from_s, "to_s": to_s, "mark": "planned", "tanks": { "fuel.propellant": left_t },
        "state": { "kind": "course", "course": { "kind": "planned",
        "course": { "from": from, "to": to, "course": "torch", "wait_days": 20.0, "home_days": (to_s - from_s) as f64 / 86400.0, "means": "course" } } } })
}

/// The reaction mass the record keeps for the ship at a date (None when never set).
fn fuel_at(k: &mut Kernel, t: i64) -> Option<f64> {
    let r = ask(k, json!({"op": "record", "address": SHIP, "at_s": t}));
    assert_eq!(r["type"], "record_read", "{r}");
    r["kept"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "fuel.propellant")
        .and_then(|v| v["value"].as_f64())
}

/// Two legs, Earth to Mars and on to Venus, committed in one call from 100 t.
fn commit_two_legs(k: &mut Kernel) -> (J, [i64; 3]) {
    parked_at_earth(k);
    let r = ask(
        k,
        json!({"op": "set_kept", "address": SHIP, "kind": "fuel.propellant", "value": 100.0, "at_s": T0}),
    );
    assert_eq!(r["type"], "kept_set", "{r}");
    let (a, b, c) = (T0 + 10 * D, T0 + 33 * D, T0 + 70 * D);
    let r = ask(
        k,
        json!({"op": "commit_flight", "construct": SHIP, "accel_g": 0.1, "at_s": 0, "fixture": "sol",
               "legs": [leg_with("Earth", "Mars", a, b, 60.0), leg_with("Mars", "Venus", b, c, 20.0)]}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    (r["flight"].clone(), [a, b, c])
}

#[test]
fn a_committed_flight_keeps_each_arrivals_fuel_on_the_clock() {
    let mut k = open_with_tanks();
    let (f, [a, b, c]) = commit_two_legs(&mut k);
    // The legs as the screens draw them, read off the solved pieces: waiting twenty days, then flying.
    let legs = f["legs"].as_array().unwrap();
    assert_eq!(legs.len(), 2, "{f}");
    assert_eq!(
        (
            legs[0]["from_s"].as_i64(),
            legs[0]["leave_s"].as_i64(),
            legs[0]["to_s"].as_i64()
        ),
        (Some(a), Some(a + 20 * D), Some(b))
    );
    assert_eq!(legs[1]["to"], "Venus");
    assert_eq!(f["kept"].as_array().map(Vec::len), Some(2), "{f}");
    // One arrive stop per leg.
    let l = ask(&mut k, json!({"op": "flight_log", "construct": SHIP}));
    let arrives = l["log"]["events"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|e| e["type"] == "arrive")
        .count();
    assert_eq!(arrives, 2, "{l}");
    // The fuel is what the record says at each date: nothing steps it.
    assert_eq!(fuel_at(&mut k, a + D), Some(100.0));
    assert_eq!(fuel_at(&mut k, b + D), Some(60.0));
    assert_eq!(fuel_at(&mut k, c + D), Some(20.0));
    // Scrubbing back gives the same answer.
    assert_eq!(fuel_at(&mut k, a + D), Some(100.0));
}

#[test]
fn a_cancel_or_put_back_takes_back_the_fuel_never_burned() {
    let mut k = open_with_tanks();
    let (_, [_, b, c]) = commit_two_legs(&mut k);
    // Cancelled while waiting at Mars: the first leg's burn stands, the second's never happens.
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": b + 5 * D, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_changed", "{r}");
    assert_eq!(fuel_at(&mut k, b + D), Some(60.0));
    assert_eq!(
        fuel_at(&mut k, c + D),
        Some(60.0),
        "the leg to Venus was never flown"
    );

    let mut k = open_with_tanks();
    let (_, [a, b, c]) = commit_two_legs(&mut k);
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "put_back", "when_s": b + D, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_changed", "{r}");
    assert_eq!(fuel_at(&mut k, a + D), Some(100.0));
    assert_eq!(fuel_at(&mut k, b + D), Some(100.0), "as if it had not left");
    assert_eq!(fuel_at(&mut k, c + D), Some(100.0));

    // A new plan replacing the old one takes back the old one's fuel too.
    let mut k = open_with_tanks();
    let (_, [a, b, c]) = commit_two_legs(&mut k);
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "accel_g": 0.1, "at_s": 0, "fixture": "sol",
               "legs": [leg_with("Earth", "Mars", a, b, 70.0)]}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    assert_eq!(fuel_at(&mut k, b + D), Some(70.0));
    assert_eq!(
        fuel_at(&mut k, c + D),
        Some(70.0),
        "the old leg to Venus is gone"
    );
}

#[test]
fn a_flight_between_the_stars_commits_through_the_same_door() {
    let mut k = open_with_tanks();
    let (a, b) = (T0 + 10 * D, T0 + 400 * D);
    let leg = json!({ "from_s": a, "to_s": b, "mark": "planned", "tanks": { "fuel.jump": 0.0 },
        "state": { "kind": "between_stars", "leg": { "from": "u:sol/sys:a", "to": "u:sol/sys:b", "means": "jump", "home_days": 390.0 } } });
    // No system named: legs between the stars keep their own numbers.
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg], "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    assert_eq!(r["flight"]["arrive_s"], b);
    assert_eq!(r["flight"]["legs"][0]["course"], "jump");
    let w = ask(
        &mut k,
        json!({"op": "flight_now", "construct": SHIP, "at_s": a + 100 * D}),
    );
    assert_eq!(w["now"]["stage"], "between_stars", "{w}");
    // After it, and at its arrival second itself (where a skip of the clock lands), the ship is where the leg
    // arrived: no orbit to keep between the stars, so the arrival says.
    for t in [b, b + D] {
        let w = ask(
            &mut k,
            json!({"op": "flight_now", "construct": SHIP, "at_s": t}),
        );
        assert_eq!(
            (w["now"]["stage"].as_str(), w["now"]["at"].as_str()),
            (Some("arrived"), Some("u:sol/sys:b")),
            "{w}"
        );
    }
    let r = ask(
        &mut k,
        json!({"op": "record", "address": SHIP, "at_s": b + D}),
    );
    let jump = r["kept"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "fuel.jump")
        .map(|v| v["value"].clone());
    assert_eq!(jump, Some(json!(0.0)), "{r}");
    // A leg that is neither is refused, and nothing is written.
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "at_s": 0,
        "legs": [{ "from_s": a, "mark": "planned", "state": { "kind": "landed", "body": "Mars" } }]}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

/// A V3 journey that stranded (FL2): a leg between two systems, cut short,
/// then left adrift off any system at a star-map place, drifting.
#[test]
fn a_craft_stranded_between_the_stars_drifts_off_any_system() {
    let mut k = open_with_tanks();
    let (a, b) = (T0 + 10 * D, T0 + 200 * D);
    let pc = sse_core::sheet::PC;
    let jump = json!({ "from_s": a, "to_s": b, "mark": "planned",
        "state": { "kind": "between_stars", "leg": { "from": "u:sol/sys:a", "to": "u:sol/sys:b", "means": "jump",
            "from_pc": [0.0, 0.0, 0.0], "to_pc": [2.0, 0.0, 0.0] } } });
    let adrift = json!({ "from_s": b, "mark": "planned",
        "state": { "kind": "adrift", "at_pc": [1.0, 0.5, 0.0], "v_km_s": [10.0, 0.0, 0.0], "epoch_s": b,
            "from": "u:sol/sys:a", "to": "u:sol/sys:b" } });
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [jump, adrift], "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let legs = r["flight"]["legs"].as_array().unwrap();
    assert_eq!(legs[1]["course"], "adrift", "{r}");
    // It reaches no place: one depart stop, the jump's arrive stop is the only other.
    let stops = r["flight"]["entries"].as_array().unwrap().len();
    assert_eq!(stops, 1 + 2 + 1, "depart, two pieces, one arrive: {r}");
    // At the strand second and long after, it is adrift, where its drift has carried it.
    for (t, x) in [
        (b, 1.0),
        (b + 1000 * D, 1.0 + 10.0e3 * (1000 * D) as f64 / pc),
    ] {
        let w = ask(
            &mut k,
            json!({"op": "flight_now", "construct": SHIP, "at_s": t}),
        );
        assert_eq!(w["now"]["stage"], "adrift", "{w}");
        let at = w["now"]["at_pc"].as_array().expect("a map place");
        assert!((at[0].as_f64().unwrap() - x).abs() < 1e-12, "{w}");
        assert_eq!(at[1], 0.5, "{w}");
        assert!(
            w["now"]["words"].as_str().unwrap().contains("adrift"),
            "{w}"
        );
    }
    // A craft adrift arrives nowhere, so it leaves no tank levels.
    let bad = json!({ "from_s": b, "mark": "planned", "tanks": { "fuel.jump": 0.0 },
        "state": { "kind": "adrift", "at_pc": [1.0, 0.5, 0.0], "epoch_s": b } });
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [bad], "at_s": 0}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

/// A flight between the stars has a place and a speed all the way, and a
/// cancel leaves the craft there at that speed: it never arrives.
#[test]
fn a_flight_between_the_stars_cancelled_part_way_drifts_at_the_speed_it_had() {
    let mut k = open_with_tanks();
    let (c, pc) = (sse_core::sheet::C, sse_core::sheet::PC);
    // 1 g to 0.8 c, a coast of 1,000 days, 1 g down: each burn takes sinh w c/a at home and covers (cosh w - 1) c²/a.
    let (g, beta) = (9.80665, 0.8);
    let gamma = 1.0 / 0.6;
    let burn_s = gamma * beta * c / g;
    let coast_s = (1000 * D) as f64;
    let d_pc = (2.0 * (gamma - 1.0) * c * c / g + beta * c * coast_s) / pc;
    let a = T0 + 10 * D;
    let b = a + (2.0 * burn_s + coast_s).round() as i64;
    let leg = json!({ "from_s": a, "to_s": b, "mark": "planned",
        "state": { "kind": "between_stars", "leg": { "from": "u:sol/sys:a", "to": "u:sol/sys:b", "means": "flight",
            "from_pc": [1.0, 2.0, 3.0], "to_pc": [1.0, 2.0 + d_pc, 3.0], "distance_pc": d_pc, "peak_beta": beta, "coast": true } } });
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg], "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let now = |k: &mut Kernel, t: i64| {
        ask(k, json!({"op": "flight_now", "construct": SHIP, "at_s": t}))["now"].clone()
    };
    // Half way it is in the middle, at its peak speed; at the start it stands still.
    let mid = (a + b) / 2;
    let w = now(&mut k, mid);
    let y = |w: &J| w["at_pc"][1].as_f64().unwrap() - 2.0;
    let v = |w: &J| w["v_km_s"][1].as_f64().unwrap() * 1000.0;
    assert!((y(&w) - 0.5 * d_pc).abs() < 1e-6, "{w}");
    assert!((v(&w) / c - beta).abs() < 1e-9, "{w}");
    assert_eq!(v(&now(&mut k, a)), 0.0);
    // Under way its speed is how fast its place moves.
    let t = a + (0.5 * burn_s) as i64;
    let moved = (y(&now(&mut k, t + D)) - y(&now(&mut k, t - D))) * pc / (2 * D) as f64;
    let said = v(&now(&mut k, t));
    assert!((moved / said - 1.0).abs() < 1e-4, "{moved} against {said}");

    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": mid, "at_s": 0}),
    );
    assert!(
        r["result"]["does"]
            .as_str()
            .unwrap()
            .contains("80.0% of light speed"),
        "{r}"
    );
    // Where it was, at the speed it had; long after the old arrival it is still going.
    for t in [mid, b + 1000 * D] {
        let w = now(&mut k, t);
        assert_eq!(w["stage"], "adrift", "{w}");
        assert!(w["arrive_s"].is_null(), "{w}");
        let on = beta * c * (t - mid) as f64 / pc;
        assert!((y(&w) - 0.5 * d_pc - on).abs() < 1e-6, "{w}");
    }
}

/// A leg faster than light, from a day after it leaves (getting clear) to a day before it arrives.
fn faster(means: &str, stopping: &str, times_light: Option<f64>) -> J {
    json!({ "from": "u:sol/sys:a", "to": "u:sol/sys:b", "means": means, "home_days": 12.0,
        "from_pc": [0.0, 0.0, 0.0], "to_pc": [2.0, 0.0, 0.0], "distance_pc": 2.0,
        "ftl": { "rule": "test", "stopping": stopping, "exit_speed": "kept", "times_light": times_light,
            "clear_days": [1.0, 1.0], "enter_km_s": [0.0, 20.0, 0.0] } })
}

/// YD16: calling off a leg at a constant speed drops the ship out where it is, as fast as it went in.
#[test]
fn a_constant_speed_called_off_drops_out_where_it_is() {
    let mut k = open_with_tanks();
    let a = T0 + 10 * D;
    let leg = json!({ "from_s": a, "to_s": a + 12 * D, "mark": "planned",
        "state": { "kind": "between_stars", "leg": faster("ftl", "drops_out", Some(240.0)) } });
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg], "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let now = |k: &mut Kernel, t: i64| {
        ask(k, json!({"op": "flight_now", "construct": SHIP, "at_s": t}))["now"].clone()
    };
    let x = |w: &J| w["at_pc"][0].as_f64().unwrap();
    // It makes no way while it gets clear, then goes at a steady rate.
    assert_eq!(x(&now(&mut k, a + D / 2)), 0.0);
    let w = now(&mut k, a + 6 * D);
    assert!((x(&w) - 1.0).abs() < 1e-12, "{w}");
    assert_eq!(w["times_light"], 240.0, "{w}");
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": a + 6 * D, "at_s": 0}),
    );
    let does = r["result"]["does"].as_str().unwrap();
    assert!(
        does.contains("drops out of faster than light where it is"),
        "{r}"
    );
    let w = now(&mut k, a + 400 * D);
    assert_eq!(w["stage"], "adrift", "{w}");
    assert!((x(&w) - 1.0).abs() < 1e-12, "{w}");
    assert_eq!(w["v_km_s"], json!([0.0, 20.0, 0.0]), "{w}");
}

/// YD16: a jump under way cannot be stopped. It comes out where it was going, and only the plan after it goes;
/// before it goes in, it can still be called off.
#[test]
fn a_jump_called_off_comes_out_where_it_was_going() {
    let a = T0 + 10 * D;
    let (b, c) = (a + 12 * D, a + 14 * D);
    let mut back = faster("jump", "never", None);
    (back["from"], back["to"]) = (json!("u:sol/sys:b"), json!("u:sol/sys:c"));
    let legs = json!([
        { "from_s": a, "to_s": b, "mark": "planned",
          "state": { "kind": "between_stars", "leg": faster("jump", "never", None) } },
        { "from_s": c, "to_s": c + 12 * D, "mark": "planned", "state": { "kind": "between_stars", "leg": back } }
    ]);
    let cancel = |when: i64| {
        let mut k = open_with_tanks();
        let r = ask(
            &mut k,
            json!({"op": "commit_flight", "construct": SHIP, "legs": legs, "at_s": 0}),
        );
        assert_eq!(r["type"], "flight_committed", "{r}");
        let r = ask(
            &mut k,
            json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": when, "at_s": 0}),
        );
        let does = r["result"]["does"].as_str().unwrap().to_string();
        let mut at = |t: i64| {
            ask(
                &mut k,
                json!({"op": "flight_now", "construct": SHIP, "at_s": t}),
            )["now"]
                .clone()
        };
        (does, at(a + 7 * D), at(c + 5 * D))
    };
    let (does, during, after) = cancel(a + 6 * D);
    assert!(
        does.contains("cannot be stopped now: it comes out where it was going"),
        "{does}"
    );
    assert_eq!(during["stage"], "between_stars", "{during}");
    assert_eq!(
        (after["stage"].as_str(), after["at"].as_str()),
        (Some("arrived"), Some("u:sol/sys:b")),
        "{after}"
    );
    let (does, during, _) = cancel(a + D / 2);
    assert!(
        does.contains("had not gone faster than light yet"),
        "{does}"
    );
    assert_eq!(during["at_pc"], json!([0.0, 0.0, 0.0]), "{during}");
}

/// A cancelled flight's drift is a place a new course can leave from: planned
/// from where the craft is and how it moves, flown through the same door, it
/// waits on its drift and reaches the world it was sent to.
#[test]
fn a_course_flown_from_a_drift_leaves_the_drift_and_arrives() {
    let mut k = open();
    let coast = leg(T0, T0 + 280 * D, "lambert");
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [coast], "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let when = T0 + 100 * D;
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": when, "at_s": 0, "fixture": "sol"}),
    );
    assert!(
        r["result"]["does"]
            .as_str()
            .unwrap()
            .contains("drifts on round the star"),
        "{r}"
    );
    let now = |k: &mut Kernel, t: i64| {
        ask(
            k,
            json!({"op": "flight_now", "construct": SHIP, "at_s": t, "fixture": "sol"}),
        )["now"]
            .clone()
    };
    let gap = |a: &J, b: &J| -> f64 {
        let d = |i: usize| a["r_m"][i].as_f64().unwrap() - b["r_m"][i].as_f64().unwrap();
        sse_nav::kepler::norm([d(0), d(1), d(2)])
    };
    // Ten days on it is asked to go to Mars after all.
    let ask_s = when + 10 * D;
    let here = now(&mut k, ask_s);
    let from = json!({ "r_m": here["r_m"], "v_m_s": here["v_m_s"] });
    let plan = ask(
        &mut k,
        json!({"op": "plan_route", "fixture": "sol", "depart_s": ask_s, "from": from, "to": "Mars",
            "ship": { "exhaust_km_s": 100.0, "wet_t": 400.0, "dry_t": 100.0, "accel_g": 1.0 } }),
    );
    let c = plan["plan"]["candidates"]
        .as_array()
        .unwrap_or_else(|| panic!("{plan}"))
        .iter()
        .find(|c| c["kind"] == "lambert" || c["kind"] == "hohmann")
        .unwrap_or_else(|| panic!("{plan}"))
        .clone();
    let leave = c["depart_s"].as_f64().unwrap().round() as i64;
    let to_s = c["arrive_s"].as_f64().unwrap().round() as i64;
    let drifted = now(&mut k, leave);
    let new = json!({ "from_s": ask_s, "to_s": to_s, "mark": "planned", "state": { "kind": "course", "course": { "kind": "planned",
        "course": { "from": from, "to": "Mars", "course": "lambert", "means": "course",
            "wait_days": (leave - ask_s) as f64 / 86400.0, "home_days": (to_s - ask_s) as f64 / 86400.0 } } } });
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [new], "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    assert_eq!(r["flight"]["notes"], json!([]), "{r}");
    // It is still on its drift when the burn comes, and in orbit round Mars at the end.
    let w = now(&mut k, leave);
    assert!(gap(&w, &drifted) < 1000.0, "{w} against {drifted}");
    let w = now(&mut k, to_s + D);
    assert_eq!(w["with"], "Mars", "{w}");
    // A slow spiral needs a circle to start from: it says so, and invents no path.
    let mut hard = new.clone();
    hard["state"]["course"]["course"]["course"] = json!("spiral");
    let r = ask(
        &mut k,
        json!({"op": "solve_flight", "piece": hard, "fixture": "sol", "accel_g": 0.1}),
    );
    assert!(
        r["notes"][0]
            .as_str()
            .unwrap()
            .contains("a drift is not one"),
        "{r}"
    );
}

#[test]
fn cancelling_a_capture_on_a_path_that_meets_the_ground_is_deadly() {
    // Falling in to Mars on a hyperbola whose periapsis is under the ground.
    let (nav, _) = crate::nav::nav_system(crate::nav::Source::Fixture("sol")).unwrap();
    let eph = sse_nav::flightplan::Lenient { inner: &nav };
    let log: sse_nav::flightlog::FlightLog = serde_json::from_value(json!({
        "construct": SHIP, "pieces": [{ "from_s": T0, "to_s": T0 + D, "mark": "planned",
            "state": { "kind": "course", "course": { "kind": "coast", "around": "Mars", "to": "Mars",
                "elements": { "a_m": -5.0e6, "e": 1.2, "peri_deg": 0.0, "m0_deg": -200.0, "epoch_s": T0 } } } }]
    }))
    .unwrap();
    let (p, does, risk) = crate::flights::cancel_outcome(&log, T0 + 600, &eph);
    assert_eq!(risk, "deadly", "{does}");
    assert!(does.contains("meets the ground"), "{does}");
    assert!(p.is_some());
}

/// A cancel on the very second a torch leg begins: nothing of it is flown
/// (it still moves with its world), so it cancels the piece before it. The screens' now sits on a departure second whenever the
/// GM flies at the campaign's now and cancels before the clock moves.
#[test]
fn cancelling_on_a_legs_first_second_cancels_the_piece_before_it() {
    let (nav, _) = crate::nav::nav_system(crate::nav::Source::Fixture("sol")).unwrap();
    let eph = sse_nav::flightplan::Lenient { inner: &nav };
    let log: sse_nav::flightlog::FlightLog = serde_json::from_value(json!({
        "construct": SHIP, "pieces": [
            { "from_s": T0, "to_s": T0 + D, "mark": "planned",
              "state": { "kind": "landed", "body": "Earth", "lat_deg": 0.0, "lon_deg": 0.0 } },
            { "from_s": T0 + D, "to_s": T0 + 30 * D, "mark": "planned",
              "state": { "kind": "course", "course": { "kind": "two_burns", "from_m": [1.5e11, 0.0, 0.0],
                "v_m_s": [0.0, 29800.0, 0.0], "first_m_s2": [0.0, 9.8, 0.0], "second_m_s2": [0.0, -9.8, 0.0], "burn_s": 6000.0, "to": "Mars" } } }]
    }))
    .unwrap();
    let (_, does, risk) = crate::flights::cancel_outcome(&log, T0 + D, &eph);
    assert_eq!(risk, "safe", "{does}");
    assert!(does.contains("does not take off"), "{does}");
    // A second later the torch has flown: it drifts on.
    let (p, does, risk) = crate::flights::cancel_outcome(&log, T0 + D + 1, &eph);
    assert_eq!(risk, "high", "{does}");
    assert!(p.is_some(), "{does}");
}

/// The same second on a log whose first piece is the torch (a ship flown
/// from a place the log has never held, as after a put back): nothing is
/// flown and there is nothing before it, so it stays where the flight's
/// depart stop says it leaves from.
#[test]
fn cancelling_on_the_first_second_of_a_log_stays_where_it_leaves_from() {
    let (nav, _) = crate::nav::nav_system(crate::nav::Source::Fixture("sol")).unwrap();
    let eph = sse_nav::flightplan::Lenient { inner: &nav };
    let log: sse_nav::flightlog::FlightLog = serde_json::from_value(json!({
        "construct": SHIP, "pieces": [
            { "from_s": T0, "to_s": T0 + 30 * D, "mark": "planned", "src": "flight:1",
              "state": { "kind": "course", "course": { "kind": "two_burns", "from_m": [1.5e11, 0.0, 0.0],
                "v_m_s": [0.0, 29800.0, 0.0], "first_m_s2": [0.0, 9.8, 0.0], "second_m_s2": [0.0, -9.8, 0.0], "burn_s": 6000.0, "to": "Mars" } } }],
        "events": [{ "at_s": T0, "kind": "stop", "type": "depart", "place_id": "Earth", "mark": "planned", "src": "flight:1" }]
    }))
    .unwrap();
    let (p, does, risk) = crate::flights::cancel_outcome(&log, T0, &eph);
    assert_eq!(
        (risk, does.as_str()),
        ("safe", "does not leave: stays at Earth")
    );
    assert!(p.is_none());
    let (p, does, risk) = crate::flights::cancel_outcome(&log, T0 + 1, &eph);
    assert_eq!(risk, "high", "{does}");
    assert!(p.is_some(), "{does}");
}

// ---------------------------------------------------------------- TV14

#[test]
fn can_fly_answers_in_words_and_cargo_changes_the_answer() {
    let mut k = open();
    let r = ask(
        &mut k,
        json!({"op": "can_fly", "ship": "fusion-torch", "from": "Earth", "stops": [{"to": "Mars"}], "fixture": "sol"}),
    );
    assert_eq!(r["type"], "fly_verdict", "{r}");
    let v = &r["verdict"];
    assert_eq!(v["can"], "yes", "{v}");
    assert!(
        v["words"].as_str().unwrap().starts_with("reaches Mars"),
        "{v}"
    );
    // A giant has no ground: no, with the reason, and the stop after it not tried.
    let r = ask(
        &mut k,
        json!({"op": "can_fly", "ship": "fusion-torch", "from": "Earth", "stops": [{"to": "Jupiter", "aim": "land"}, {"to": "Earth"}], "fixture": "sol"}),
    );
    let v = &r["verdict"];
    assert_eq!(v["can"], "no", "{v}");
    assert_eq!(v["stops"][1]["can"], "not_tried", "{v}");
    // Heavier cargo leaves less Δv at Mars.
    let left = |k: &mut Kernel, c: f64| {
        let r = ask(
            k,
            json!({"op": "can_fly", "ship": "fusion-torch", "from": "Earth", "stops": [{"to": "Mars"}], "cargo_t": c, "fixture": "sol"}),
        );
        r["verdict"]["stops"][0]["dv_left_m_s"].as_f64().unwrap()
    };
    assert!(left(&mut k, 0.0) > left(&mut k, 500.0));
}

// ---------------------------------------------------------------- TV20

#[test]
fn places_for_lists_every_kind_with_a_verdict_and_a_reason() {
    let mut k = open();
    let r = ask(
        &mut k,
        json!({"op": "places_for", "ship": "fusion-torch", "from": "Earth", "body": "Mars",
               "known": [{"kind": "construct", "id": "c:yard", "name": "Deimos Yard", "r_m": 2.3e7}],
               "fixture": "sol"}),
    );
    assert_eq!(r["type"], "places_found", "{r}");
    let p = r["places"]["places"].as_array().unwrap();
    let kinds: Vec<&str> = p.iter().map(|x| x["kind"].as_str().unwrap()).collect();
    for want in [
        "low_orbit",
        "sync_orbit",
        "high_orbit",
        "l_point",
        "construct",
        "ground",
        "point",
    ] {
        assert!(kinds.contains(&want), "{want} missing from {kinds:?}");
    }
    assert!(p.iter().all(|x| x["verdict"]["words"]
        .as_str()
        .is_some_and(|w| !w.is_empty())));
    let yard = p.iter().find(|x| x["kind"] == "construct").unwrap();
    assert_eq!(yard["default_aim"], "dock");
    // A world it does not know is an error in words.
    let r = ask(
        &mut k,
        json!({"op": "places_for", "ship": "fusion-torch", "from": "Earth", "body": "Vulcan", "fixture": "sol"}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

/// VS2: a flight broken off part way keeps the fuel its burns have used: all of the burn out when it coasts, none of
/// the braking; and from that drift a steady burn is committed and flown.
#[test]
fn a_broken_off_burn_keeps_what_it_used_and_a_new_one_leaves_from_the_drift() {
    let mut k = open_with_tanks();
    parked_at_earth(&mut k);
    let r = ask(
        &mut k,
        json!({"op": "set_kept", "address": SHIP, "kind": "fuel.propellant", "value": 100.0, "at_s": T0}),
    );
    assert_eq!(r["type"], "kept_set", "{r}");
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    let commit = |k: &mut Kernel, leg: J, g: f64| {
        let r = ask(
            k,
            json!({"op": "commit_flight", "construct": SHIP, "accel_g": g, "at_s": 0, "fixture": "sol", "legs": [leg]}),
        );
        assert_eq!(r["type"], "flight_committed", "{r}");
        assert_eq!(r["flight"]["notes"], json!([]), "{r}");
        r["flight"].clone()
    };
    commit(&mut k, leg_with("Earth", "Mars", a, b, 60.0), 1.0);
    // It leaves after twenty days' wait; at 1 g its burns are short, so half way it coasts.
    let mid = a + 21 * D + D / 2;
    let ship = json!({"name": "Beowulf", "dry_t": 0.05, "wet_t": 0.15, "propellant_t": 0.1, "accel_g": 1.0,
        "exhaust_km_s": 1.0e5, "sustained": true});
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": mid, "at_s": 0, "fixture": "sol", "ship": ship}),
    );
    assert_eq!(r["type"], "flight_changed", "{r}");
    // Two equal burns, a fast exhaust: half the 40 kg is gone, a hair more since the ship was heavier.
    let left = r["result"]["tanks"]["fuel.propellant"].as_f64().unwrap();
    assert!((left - 80.0).abs() < 0.5 && left < 80.0, "{left}");
    assert_eq!(fuel_at(&mut k, a + D), Some(100.0));
    assert_eq!(fuel_at(&mut k, mid), Some(left));
    assert_eq!(
        fuel_at(&mut k, b + D),
        Some(left),
        "the braking never happened"
    );

    // From where it drifts, stop, turn and burn for Earth.
    let now = |k: &mut Kernel, t: i64| {
        ask(
            k,
            json!({"op": "flight_now", "construct": SHIP, "at_s": t, "fixture": "sol"}),
        )["now"]
            .clone()
    };
    let w = now(&mut k, mid);
    let (go, back) = (mid + D / 4, mid + 5 * D);
    let w1 = now(&mut k, go);
    let leg = json!({ "from_s": go, "to_s": back, "mark": "planned", "tanks": { "fuel.propellant": 30.0 },
        "state": { "kind": "course", "course": { "kind": "planned", "course": {
            "from": {"r_m": w1["r_m"], "v_m_s": w1["v_m_s"]}, "to": "Earth", "course": "torch", "wait_days": 0.0,
            "home_days": (back - go) as f64 / D as f64, "means": "course" } } } });
    let f = commit(&mut k, leg, 1.0);
    assert_eq!(
        f["pieces"][0]["state"]["course"]["kind"], "two_burns",
        "{f}"
    );
    let len = |v: &J| {
        let x: Vec<f64> = v
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect();
        sse_nav::kepler::norm([x[0], x[1], x[2]])
    };
    let v0 = len(&w["v_m_s"]);
    assert!(v0 > 3.0e5, "{v0}");
    let first = now(&mut k, go + 60);
    assert_eq!(first["stage"], "burning", "{first}");
    assert!(len(&first["v_m_s"]) < v0, "it brakes first");
    let end = now(&mut k, back + D);
    assert_eq!(end["at"], "Earth", "{end}");
    assert_eq!(fuel_at(&mut k, back + D), Some(30.0));
    // The HUD reads its burns from the same course.
    let r = ask(
        &mut k,
        json!({"op": "flight_figures", "construct": SHIP, "at_s": go + 60, "fixture": "sol", "ship": ship}),
    );
    let next = r["figures"]["figures"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["id"] == "next_burn")
        .unwrap();
    assert_eq!(next["under_way"], true, "{next}");
}

/// VS2: between the stars, near light's speed: the burn out stays burned, and the voyage finder plans from the drift.
#[test]
fn a_ship_adrift_between_the_stars_plans_its_way_back() {
    let mut k = open_with_tanks();
    let r = ask(&mut k, json!({"op": "star_cell"}));
    let stars = r["cell"]["systems"].as_array().unwrap().clone();
    let xyz = |s: &J| [0, 1, 2].map(|i| s["xyz_pc"][i].as_f64().unwrap());
    let far = |a: [f64; 3], b: [f64; 3]| sse_nav::kepler::norm(sse_nav::kepler::sub(a, b));
    let (home, away) = (&stars[0], &stars[1..]);
    // The nearest more than a parsec off: the finder flies no single leg past 6 pc.
    let away = away
        .iter()
        .filter(|s| far(xyz(home), xyz(s)) > 1.0)
        .min_by(|a, b| far(xyz(home), xyz(a)).total_cmp(&far(xyz(home), xyz(b))))
        .expect("a star more than a parsec off");
    let (p, q) = (xyz(home), xyz(away));
    let at = [0, 1, 2].map(|i| p[i] + (q[i] - p[i]) * 0.4);
    let speed = 0.3 * 299_792.458;
    let v = [0, 1, 2].map(|i| (q[i] - p[i]) / far(p, q) * speed);
    let ship = json!({"name": "Beowulf", "dry_t": 100.0, "wet_t": 5000.0, "accel_g": 1.0, "g_limit": 2.0,
        "exhaust_km_s": 2.9e5, "sustained": true});
    let plan = |k: &mut Kernel, to: &J| {
        let r = ask(
            k,
            json!({"op": "plan_voyage", "from": home["address"], "to": to["address"], "ship": ship,
                "home": home["address"], "drift": {"at_pc": at, "v_km_s": v}}),
        );
        assert_eq!(r["type"], "voyage_planned", "{r}");
        r["voyage"]["voyage"].clone()
    };
    let back = plan(&mut k, home);
    let leg = &back["legs"][0];
    assert_eq!(leg["from"], "", "{back}");
    assert!(leg["leaves"]["stops"]["home_days"].as_f64().unwrap() > 100.0);
    // Some cells away from home, it still knows where home is.
    let r = ask(
        &mut k,
        json!({"op": "plan_voyage", "from": home["address"], "ship": ship, "home": home["address"],
            "drift": {"at_pc": [at[0], at[1] + 25.0, at[2]], "v_km_s": v}}),
    );
    assert_eq!(r["type"], "voyage_planned", "{r}");
    let on = plan(&mut k, away);
    assert!(on["legs"][0]["leaves"]["stops"].is_null(), "{on}");

    // Commit the way back with what it leaves in the tanks, and break it off again after the stop and the turn.
    let days = leg["home_days"].as_f64().unwrap();
    let (a, b) = (T0, T0 + (days * 86400.0).round() as i64);
    let r = ask(
        &mut k,
        json!({"op": "set_kept", "address": SHIP, "kind": "fuel.propellant", "value": 4.9e6, "at_s": T0 - D}),
    );
    assert_eq!(r["type"], "kept_set", "{r}");
    let left = leg["propellant_left_t"].as_f64().unwrap() * 1000.0;
    let r = ask(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "at_s": 0, "legs": [{ "from_s": a, "to_s": b, "mark": "planned",
            "tanks": { "fuel.propellant": left }, "state": { "kind": "between_stars", "leg": leg } }]}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let stop = leg["leaves"]["stops"]["home_days"].as_f64().unwrap();
    let t = a + (stop * 86400.0).round() as i64;
    let w = ask(
        &mut k,
        json!({"op": "flight_now", "construct": SHIP, "at_s": t}),
    );
    let still = w["now"]["v_km_s"].as_array().unwrap();
    assert!(still.iter().all(|x| x.as_f64().unwrap().abs() < 1.0), "{w}");
    let r = ask(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": t, "at_s": 0, "ship": ship}),
    );
    // At rest after shedding 0.3 of light's speed: the rocket law by hand.
    let want =
        5.0e6 * sse_core::math::exp(-sse_core::math::atanh(0.3) * 299_792.458 / 2.9e5) - 1.0e5;
    let kept = r["result"]["tanks"]["fuel.propellant"].as_f64().unwrap();
    assert!((kept / want - 1.0).abs() < 1e-3, "{kept} {want}");
}
