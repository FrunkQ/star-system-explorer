//! TV6 through the API: the Flight HUD's figures read from a committed
//! flight and the ship as held, every figure with its "Why?".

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
    let r = k.handle_json(r#"{"op":"open_universe","id":"sol","seed":"figures"}"#);
    assert!(r.contains("universe_opened"), "{r}");
    let p = json!({ "from_s": T0, "mark": "authored", "state": { "kind": "orbit", "around": "Earth",
        "elements": { "a_m": 7.0e6, "e": 0.0, "epoch_s": T0 } } });
    let r = ask(
        &mut k,
        json!({"op": "log_flight", "construct": SHIP, "piece": p, "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    k
}

fn commit(k: &mut Kernel, a: i64, b: i64, kind: &str, accel_g: f64) {
    let leg = json!({ "from_s": a, "to_s": b, "mark": "planned", "state": { "kind": "course", "course": { "kind": "planned",
        "course": { "from": "Earth", "to": "Mars", "course": kind, "wait_days": 20.0, "home_days": (b - a) as f64 / 86400.0, "means": "course" } } } });
    let r = ask(
        k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg], "accel_g": accel_g, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
}

fn figures(k: &mut Kernel, t: i64, ship: Option<J>) -> J {
    let mut q = json!({"op": "flight_figures", "construct": SHIP, "at_s": t, "fixture": "sol"});
    if let Some(s) = ship {
        q["ship"] = s;
    }
    let r = ask(k, q);
    assert_eq!(r["type"], "flight_figures_are", "{r}");
    r["figures"].clone()
}

/// The fixture's first Earth to Mars window: Mars 44 degrees ahead of Earth, a Hohmann half-orbit.
fn window() -> (i64, i64) {
    use sse_nav::flightlog::Ephemeris;
    let (sys, _) = crate::nav::nav_system(crate::nav::Source::Fixture("sol")).unwrap();
    let ang = |n: &str, t: i64| {
        let (r, _, _) = Ephemeris::body(&sys, n, sse_core::time::Instant::seconds(t)).unwrap();
        sse_core::math::atan2(r[1], r[0]).to_degrees()
    };
    let go = (2..900)
        .map(|d| T0 + d * D)
        .find(|&t| ((ang("Mars", t) - ang("Earth", t)).rem_euclid(360.0) - 44.0).abs() < 1.0)
        .unwrap();
    // Leave 20 days after the plan starts (the leg's wait), fly 259 days.
    (go - 20 * D, go + 259 * D)
}

fn fig<'a>(f: &'a J, id: &str) -> &'a J {
    f["figures"]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["id"] == id)
        .unwrap_or_else(|| panic!("no {id} in {f}"))
}

fn has(f: &J, id: &str) -> bool {
    f["figures"]
        .as_array()
        .unwrap()
        .iter()
        .any(|x| x["id"] == id)
}

#[test]
fn a_coast_to_mars_reads_its_tanks_its_next_burn_and_its_braking() {
    let mut k = open();
    let (a, b) = window();
    commit(&mut k, a, b, "hohmann", 0.3);
    let ship = json!("chemical-transfer");
    // Mid-coast: the leaving burn is behind, the capture ahead.
    let mid = a + 20 * D + 100 * D;
    let f = figures(&mut k, mid, Some(ship.clone()));
    let tanks = fig(&f, "dv_tanks");
    let needed = fig(&f, "dv_needed");
    let next = fig(&f, "next_burn");
    assert_eq!(next["kind"], "capture", "{f}");
    assert_eq!(tanks["why"]["block"], "sse.ship.stage_dv");
    // The tanks hold the full Δv less what the leaving burn spent, to the m/s. The full figure is the stage block's
    // own (the relativistic law, SS1: Tsiolkovsky's 4400 ln 5 less about a micrometre a second here).
    let full = sse_nav::sums::stage_dv(4400.0, 500_000.0, 100_000.0);
    assert!((full - 4400.0 * sse_core::math::ln(500.0 / 100.0)).abs() < 1e-5);
    let left = tanks["value"].as_f64().unwrap();
    let spent = full - left;
    assert!(
        spent > 1000.0 && spent < 10_000.0,
        "leaving burn {spent} m/s: {f}"
    );
    let need = needed["value"].as_f64().unwrap();
    assert!(
        (need - next["dv_m_s"].as_f64().unwrap()).abs() < 1e-6,
        "{f}"
    );
    assert!(need > 500.0, "{f}");
    // The capture lasts minutes at 0.3 g: worked out by the burn-time block.
    let len = next["length_s"].as_f64().unwrap();
    assert!(len > 60.0 && len < 3600.0, "{len} s: {f}");
    assert_eq!(next["why"]["block"], "sse.flight.burn_time");
    assert!(next["value"].as_f64().unwrap() > 50.0 * 86_400.0, "{f}");
    // Coasting is weightless; the most g ahead is at the end of the capture, above 0.3 g as the ship lightens.
    assert_eq!(fig(&f, "g_now")["value"], 0.0);
    let peak = fig(&f, "g_peak")["value"].as_f64().unwrap();
    assert!(peak > 0.3 && peak < 3.0, "{peak}");
    // Against Mars: far out, braking is well inside the range.
    let range = fig(&f, "range_target")["value"].as_f64().unwrap();
    let brake = fig(&f, "braking");
    assert_eq!(brake["why"]["block"], "sse.flight.braking_distance");
    assert!(range > 1.0e9, "{range}");
    assert_eq!(brake["committed"], false, "{f}");
    let v = fig(&f, "speed_target")["value"].as_f64().unwrap();
    let acc = brake["why"]["inputs"][1]["value"].as_f64().unwrap();
    assert!((brake["value"].as_f64().unwrap() - v * v / (2.0 * acc)).abs() < 1e-3 * v * v / acc);
    assert_eq!(f["target"]["id"], "Mars");
    // Light delay to home (Earth, where the log begins): range over c, minutes.
    let l = &f["light"];
    assert_eq!(
        (l["to"].as_str(), l["home"].as_bool()),
        (Some("Earth"), Some(true)),
        "{f}"
    );
    let delay = l["delay_s"].as_f64().unwrap();
    assert!((delay - l["range_m"].as_f64().unwrap() / 299_792_458.0).abs() < 1e-9);
    assert!(delay > 60.0 && delay < 1500.0, "{delay}: {f}");
    // Before leaving, the whole plan is ahead and the tanks are full.
    let f0 = figures(&mut k, a + D, Some(ship.clone()));
    assert!(
        (fig(&f0, "dv_tanks")["value"].as_f64().unwrap() - full).abs() < 1e-6,
        "{f0}"
    );
    assert_eq!(fig(&f0, "next_burn")["kind"], "burn");
    assert!((fig(&f0, "dv_needed")["value"].as_f64().unwrap() - (spent + need)).abs() < 1e-3);
    // With no ship, the plan's own figures still read, and the note says what is missing.
    let bare = figures(&mut k, mid, None);
    assert!(!has(&bare, "dv_tanks") && has(&bare, "dv_needed") && has(&bare, "range_target"));
    assert!(bare["notes"][0].as_str().unwrap().contains("no ship"));
    // Light delay to a chosen world.
    let r = ask(
        &mut k,
        json!({"op": "flight_figures", "construct": SHIP, "at_s": mid, "fixture": "sol", "light_to": "Jupiter"}),
    );
    assert_eq!(r["figures"]["light"]["home"], false, "{r}");
    assert_eq!(r["figures"]["light"]["name"], "Jupiter");
}

#[test]
fn a_torch_flight_is_felt_while_it_burns() {
    let mut k = open();
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    commit(&mut k, a, b, "torch", 0.1);
    let ship = json!("fusion-torch");
    let go = a + 20 * D;
    // An hour into the burn out: the plan's own steady push (the planner sets it to make the date), felt now.
    let f = figures(&mut k, go + 3600, Some(ship.clone()));
    let g = fig(&f, "g_now")["value"].as_f64().unwrap();
    assert!(g > 0.05, "{g}: {f}");
    // Braking at that push.
    let acc = fig(&f, "braking")["why"]["inputs"][1]["value"]
        .as_f64()
        .unwrap();
    assert!((acc / 9.80665 - g).abs() < 1e-12, "{f}");
    let peak = fig(&f, "g_peak")["value"].as_f64().unwrap();
    assert_eq!(fig(&f, "next_burn")["under_way"], true, "{f}");
    // The braking burn is still ahead.
    let ahead = fig(&f, "dv_needed")["value"].as_f64().unwrap();
    assert!(ahead > 0.0);
    // Near arrival, inside the braking burn: a push of its own, since it leaves one world's speed and meets another's.
    // The peak was the harder of the two.
    let late = figures(&mut k, b - 3600, Some(ship));
    let brake = fig(&late, "g_now")["value"].as_f64().unwrap();
    assert!((brake / g - 1.0).abs() < 0.2, "{brake} {g}: {late}");
    assert!((peak - g.max(brake)).abs() < 1e-12, "{peak} {g} {brake}");
    assert_eq!(fig(&late, "next_burn")["kind"], "capture");
}

#[test]
fn figures_for_a_construct_with_no_log_are_refused() {
    let mut k = open();
    let r = ask(
        &mut k,
        json!({"op": "flight_figures", "construct": "u:sol/construct:nobody", "at_s": T0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

/// TP2: a leg not charted yet (its place cannot be reached by the solver)
/// still leaves on a burn; the HUD names it, at its departure, with no size.
#[test]
fn an_uncharted_leg_still_shows_its_leaving_burn_without_a_size() {
    let mut k = open();
    let a = T0 + 30 * D;
    let leg = json!({ "from_s": a, "to_s": a + 300 * D, "mark": "planned", "state": { "kind": "course", "course": { "kind": "planned",
        "course": { "from": "Earth", "to": "belt:nowhere", "course": "hohmann", "wait_days": 5.0, "home_days": 300.0, "means": "course" } } } });
    let r = ask(
        &mut k,
        json!({"op": "log_flight", "construct": SHIP, "piece": leg, "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let f = figures(&mut k, a, None);
    let b = fig(&f, "next_burn");
    assert_eq!(b["label"], "Leaving burn", "{b}");
    assert_eq!(b["value"].as_f64(), Some((5 * D) as f64), "{b}");
    assert!(b.get("dv_m_s").is_none(), "no size is made up: {b}");
    assert!(
        b["why"]["words"].as_str().unwrap().contains("not charted"),
        "{b}"
    );
}

/// RG2: between the stars the crew's own figures: how far, how fast, both clocks and the turn, and round a world how
/// high it is.
#[test]
fn between_the_stars_it_reads_both_clocks_and_round_a_world_its_height() {
    let mut k = open();
    let round = figures(&mut k, T0 + 60, None);
    let h = round["round"]["height_m"].as_f64().unwrap();
    assert!((h - (7.0e6 - 6.371e6)).abs() < 2.0e4, "{round}");
    assert!((round["round"]["speed_m_s"].as_f64().unwrap() - 7546.0).abs() < 10.0);

    // Four light years at a steady 1 g, turning over half way: 5.6 years at home, 3.5 aboard.
    let (c, g, ly) = (299_792_458.0_f64, 9.80665_f64, 9.460_730_472_580_8e15_f64);
    let half = 2.0 * ly;
    let gamma = 1.0 + g * half / (c * c);
    let beta = (1.0 - 1.0 / (gamma * gamma)).sqrt();
    let span = 2.0 * (c / g * gamma * beta);
    let aboard = 2.0 * c / g * (gamma * beta).asinh();
    let (a, b) = (T0 + D, T0 + D + span.round() as i64);
    let pc = 4.0 * ly / 3.085_677_581_491_367_3e16;
    let leg = json!({ "from_s": a, "to_s": b, "mark": "planned", "state": { "kind": "between_stars", "leg": {
        "from": "u:sol/sys:a", "to": "u:sol/sys:b", "means": "flight", "from_pc": [0, 0, 0], "to_pc": [pc, 0, 0],
        "distance_pc": pc, "peak_beta": beta, "coast": false, "propellant_t": 30.0, "propellant_left_t": 10.0 } } });
    let r = ask(
        &mut k,
        json!({"op": "log_flight", "construct": SHIP, "piece": leg, "at_s": 0}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let at = |k: &mut Kernel, t: i64| {
        let f = figures(k, t, Some(json!("fusion-torch")));
        assert_eq!(
            f["figures"],
            json!([]),
            "no in-system figure stands between the stars"
        );
        f["star"].clone()
    };
    let start = at(&mut k, a);
    assert_eq!(start["course"]["aboard_s"], 0.0, "{start}");
    assert!((start["fuel"]["left_t"].as_f64().unwrap() - 40.0).abs() < 1e-9);
    let mid = at(&mut k, a + (b - a) / 2);
    let m = &mid["course"];
    let near = |v: &J, want: f64| {
        let v = v.as_f64().unwrap();
        assert!((v / want - 1.0).abs() < 1e-6, "{v} is not {want}: {mid}");
    };
    near(&m["gone_m"], half);
    near(&m["of_light"], beta);
    near(&m["aboard_s"], aboard / 2.0);
    near(&m["aboard_whole_s"], aboard);
    near(&m["aboard_rate"], 1.0 / gamma);
    near(&mid["word_back_s"], half / c);
    let kinds: Vec<_> = m["stretches"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["kind"].as_str().unwrap())
        .collect();
    assert_eq!(kinds, ["push", "brake"], "{mid}");
    near(&m["stretches"][1]["aboard_s"], aboard / 2.0);
    let end = at(&mut k, b - 1);
    assert!(
        (end["fuel"]["left_t"].as_f64().unwrap() - 10.0).abs() < 0.01,
        "{end}"
    );
    assert!(end["course"]["of_light"].as_f64().unwrap() < 1e-6, "{end}");
}
