//! TV1 and TV3 (`flightplan.rs`): every planned leg solved once into pieces
//! that place the ship at any second, the ends meeting the worlds in metres,
//! recorded arcs kept as their elements, and the track read for drawing.
use crate::flightlog::{Course, FlightLog, State};
use crate::flightplan::{solve_leg, star_progress, torch_shape, Lenient, ENDS_MEET_M};
use crate::kepler::{norm, sub};
use crate::scenario::sol;
use crate::NavSystem;
use serde_json::json;
use sse_core::quantity::consts::{AU, DAY};
use sse_core::time::Instant;

const T0: i64 = 63_115_200_000;
const D: i64 = 86_400;

fn at(sys: &NavSystem, n: &str, t: i64) -> [f64; 3] {
    sys.at_date(sys.body(n).unwrap(), Instant::seconds(t)).0
}

fn window(sys: &NavSystem) -> i64 {
    let ang = |n: &str, t: i64| {
        let r = at(sys, n, t);
        sse_core::math::atan2(r[1], r[0]).to_degrees()
    };
    (2..800)
        .map(|d| T0 + d * D)
        .find(|&t| ((ang("Mars", t) - ang("Earth", t)).rem_euclid(360.0) - 44.0).abs() < 1.0)
        .unwrap()
}

fn planned(from: &str, to: &str, kind: &str, from_s: i64, to_s: i64, wait_days: f64) -> FlightLog {
    serde_json::from_value(json!({
        "construct": "u:t/construct:beowulf", "name": "Beowulf",
        "pieces": [
            { "from_s": from_s - 10 * D, "to_s": from_s, "state": { "kind": "landed", "body": from, "lat_deg": 0.0, "lon_deg": 0.0 }, "mark": "authored" },
            { "from_s": from_s, "to_s": to_s, "state": { "kind": "course", "course": { "kind": "planned",
                "course": { "from": from, "to": to, "course": kind, "wait_days": wait_days, "home_days": (to_s - from_s) as f64 / 86400.0, "means": "course" } } }, "mark": "planned" },
            { "from_s": to_s, "state": { "kind": "landed", "body": to, "lat_deg": 0.0, "lon_deg": 0.0 }, "mark": "planned" }
        ],
        "events": [
            { "at_s": from_s, "kind": "stop", "type": "depart", "place_id": from, "mark": "planned" },
            { "at_s": to_s, "kind": "stop", "type": "arrive", "place_id": to, "mark": "planned" }
        ]
    }))
    .unwrap()
}

#[test]
fn a_planned_coast_is_solved_once_and_meets_both_worlds() {
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let l = planned("Earth", "Mars", "lambert", leave - 20 * D, arrive, 20.0);
    let (s, notes) = l.solved(&sys, Some(1.1), None);
    assert!(notes.is_empty(), "{notes:?}");
    // The wait in a parking orbit, then the coast.
    assert_eq!(s.pieces.len(), 4);
    assert!(matches!(s.pieces[1].state, State::Orbit { .. }));
    assert!(matches!(
        s.pieces[2].state,
        State::Course {
            course: Course::Coast { .. }
        }
    ));
    assert_eq!(s.pieces[2].from_s, leave);
    for (t, n) in [(leave, "Earth"), (arrive, "Mars")] {
        let gap = norm(sub(s.at(t, &sys).r_m.unwrap(), at(&sys, n, t)));
        assert!(gap <= ENDS_MEET_M, "{n}: {gap} m");
    }
    let mid = s.at(leave + 130 * D, &sys);
    let d = norm(mid.r_m.unwrap()) / AU;
    assert!(d > 1.0 && d < 1.67, "{d} au");
    assert_eq!(mid.with.as_deref(), Some("Mars"));
    // Parked while waiting: a little over one Earth radius out.
    let r = norm(sub(
        s.at(leave - 5 * D, &sys).r_m.unwrap(),
        at(&sys, "Earth", leave - 5 * D),
    ));
    let re = sys.body("Earth").unwrap().radius_m;
    assert!((r - 1.1 * re).abs() < 1.0, "{r}");
}

#[test]
fn a_half_turn_stays_in_the_plane_and_still_meets_mars() {
    // A Hohmann transfer: opposite points, where Lambert's plane is undefined. The arc stays near the ecliptic.
    let sys = sol();
    let leave = window(&sys);
    let mu = sys.mu();
    let (r1, r2) = (norm(at(&sys, "Earth", leave)), 1.524 * AU);
    let a = 0.5 * (r1 + r2);
    let half = (std::f64::consts::PI * sse_core::math::sqrt(a * a * a / mu)) as i64;
    let l = planned("Earth", "Mars", "hohmann", leave, leave + half, 0.0);
    let (s, notes) = l.solved(&sys, Some(1.1), None);
    assert!(notes.is_empty(), "{notes:?}");
    for k in 1..20 {
        let r = s.at(leave + half * k / 20, &sys).r_m.unwrap();
        assert!(r[2].abs() < 0.05 * AU, "{k}: z {} au", r[2] / AU);
        let d = norm(r) / AU;
        assert!(d > 0.95 && d < 1.7, "{k}: {d} au");
    }
    let gap = norm(sub(
        s.at(leave + half, &sys).r_m.unwrap(),
        at(&sys, "Mars", leave + half),
    ));
    assert!(gap <= ENDS_MEET_M, "{gap}");
}

#[test]
fn a_torch_flight_burns_turns_over_and_brakes() {
    let sys = sol();
    let t0 = T0 + 30 * D;
    let t1 = t0 + 3 * D;
    let l = planned("Earth", "Mars", "torch", t0, t1, 0.0);
    let (s, _) = l.solved(&sys, Some(1.1), None);
    let (a, b) = (at(&sys, "Earth", t0), at(&sys, "Mars", t1));
    let mid = s.at(t0 + (t1 - t0) / 2, &sys);
    let half = norm(sub(mid.r_m.unwrap(), a)) / norm(sub(b, a));
    assert!((half - 0.5).abs() < 1e-9, "{half}");
    // Still at the ends, fastest at turnover.
    let v = |t: i64| norm(s.at(t, &sys).v_m_s.unwrap());
    let top = v(t0 + (t1 - t0) / 2);
    assert!(
        v(t0 + 1) < top * 1e-4 && v(t1 - 1) < top * 1e-4,
        "{} {} {top}",
        v(t0 + 1),
        v(t1 - 1)
    );
    assert!(v(t0 + (t1 - t0) / 2) > v(t0 + (t1 - t0) / 4));
    // A drive strong enough to coast: burn, coast at a steady speed, brake.
    let (acc, burn) = torch_shape(1.0e11, 3.0 * DAY, Some(10.0));
    assert!(burn < 1.5 * DAY && acc == 10.0);
    let d = acc * burn * (3.0 * DAY - burn);
    assert!((d - 1.0e11).abs() < 1.0, "{d}");
    // The track marks the turnover.
    let tr = s.track(&sys, t0, t1, t0, 16);
    assert!(tr.marks.iter().any(|m| m.kind == "turnover"));
}

#[test]
fn a_spiral_widens_evenly_and_meets_its_world() {
    let sys = sol();
    let t0 = T0 + 30 * D;
    let t1 = t0 + 600 * D;
    let l = planned("Earth", "Mars", "spiral", t0, t1, 0.0);
    let (s, notes) = l.solved(&sys, Some(1.1), None);
    assert!(notes.is_empty(), "{notes:?}");
    let mut last = 0.0;
    for k in 0..=20 {
        let t = t0 + (t1 - t0) * k / 20;
        let r = s.at(t, &sys).r_m.unwrap();
        let d = sse_core::math::hypot(r[0], r[1]);
        assert!(d >= last - 1.0, "{k}");
        last = d;
    }
    let gap = norm(sub(s.at(t1, &sys).r_m.unwrap(), at(&sys, "Mars", t1)));
    assert!(gap <= ENDS_MEET_M, "{gap}");
}

#[test]
fn a_recorded_arc_keeps_its_elements_and_reads_as_before() {
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let re = sys.body("Earth").unwrap().radius_m;
    let l: FlightLog = serde_json::from_value(json!({
        "construct": "u:t/construct:p", "pieces": [
            { "from_s": T0, "state": { "kind": "orbit", "around": "Earth", "elements": { "a_m": re + 300e3, "e": 0.0, "epoch_s": T0 } }, "mark": "recorded" },
            { "from_s": leave, "state": { "kind": "course", "course": { "kind": "lambert", "to": "Mars", "arrive_s": arrive } }, "mark": "recorded" },
            { "from_s": arrive, "state": { "kind": "orbit", "around": "Mars", "elements": { "a_m": 4e6, "e": 0.0, "epoch_s": arrive } }, "mark": "recorded" }
        ]
    }))
    .unwrap();
    let (s, notes) = l.solved(&sys, Some(1.1), None);
    assert!(notes.is_empty());
    assert!(matches!(
        s.pieces[1].state,
        State::Course {
            course: Course::Coast { .. }
        }
    ));
    for k in 0..=10 {
        let t = leave + (arrive - leave) * k / 10;
        let (a, b) = (l.at(t, &sys).r_m.unwrap(), s.at(t, &sys).r_m.unwrap());
        assert!(norm(sub(a, b)) < 1000.0, "{k}: {} m", norm(sub(a, b)));
    }
}

#[test]
fn where_a_ship_is_never_depends_on_how_the_clock_got_there() {
    // Read forwards, backwards and jumping: the same bits every time.
    let sys = sol();
    let leave = window(&sys);
    let (s, _) = planned("Earth", "Mars", "lambert", leave, leave + 259 * D, 0.0).solved(
        &sys,
        Some(1.1),
        None,
    );
    let times: Vec<i64> = (0..50).map(|k| leave + k * 5 * D + 7).collect();
    let fwd: Vec<_> = times.iter().map(|&t| s.at(t, &sys).r_m).collect();
    let back: Vec<_> = times.iter().rev().map(|&t| s.at(t, &sys).r_m).collect();
    let back: Vec<_> = back.into_iter().rev().collect();
    assert_eq!(fwd, back);
    let jumped = s.at(times[37], &sys).r_m;
    assert_eq!(jumped, fwd[37]);
}

#[test]
fn between_the_stars_the_share_flown_follows_the_relativistic_flight() {
    let p: crate::flightlog::Piece = serde_json::from_value(json!({
        "from_s": 0, "to_s": 1000 * D, "state": { "kind": "between_stars", "leg": {} }, "mark": "planned"
    }))
    .unwrap();
    let leg = json!({ "means": "flight", "distance_pc": 1.2, "home_days": 1000.0, "peak_beta": 0.6, "coast": false });
    assert_eq!(star_progress(&leg, &p, 0), Some(0.0));
    assert!((star_progress(&leg, &p, 500 * D).unwrap() - 0.5).abs() < 1e-9);
    assert_eq!(star_progress(&leg, &p, 1000 * D), Some(1.0));
    let early = star_progress(&leg, &p, 100 * D).unwrap();
    assert!(early < 0.1, "{early}: slow at first");
    let coasting = json!({ "means": "flight", "distance_pc": 2.0, "home_days": 1000.0, "peak_beta": 0.9, "coast": true });
    let q = star_progress(&coasting, &p, 500 * D).unwrap();
    assert!((q - 0.5).abs() < 1e-9, "{q}");
    let jump = json!({ "means": "jump", "distance_pc": 2.0, "home_days": 7.0 });
    assert_eq!(star_progress(&jump, &p, 3 * D), None);
}

#[test]
fn a_track_inks_what_is_flown_pencils_what_is_ahead_and_joins_words() {
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let (s, _) =
        planned("Earth", "Mars", "lambert", leave, arrive, 0.0).solved(&sys, Some(1.1), None);
    let now = leave + 100 * D;
    let span = s.track_span(now).unwrap();
    assert_eq!(span, (leave, arrive));
    let tr = s.track(&sys, span.0, span.1, now, 24);
    assert_eq!(tr.runs.len(), 2);
    // Behind the date, flown: ink; ahead of it, the plan in pencil.
    assert_eq!((tr.runs[0].pen.as_str(), tr.runs[0].to_s), ("ink", now));
    assert_eq!(
        (tr.runs[1].pen.as_str(), tr.runs[1].from_s),
        ("pencil", now)
    );
    assert!(tr.runs.iter().all(|r| r.recorded && r.points.len() == 24));
    assert!(tr.marks.iter().any(|m| m.kind == "stop" && m.r_m.is_some()));
    assert!(!tr.ticks.is_empty() && tr.tick_s == 30 * D);
    // A recorded log with a stretch of words only: drawn as a dashed join between its ends.
    let re = sys.body("Earth").unwrap().radius_m;
    let w: FlightLog = serde_json::from_value(json!({
        "construct": "u:t/construct:w", "pieces": [
            { "from_s": T0, "to_s": T0 + D, "state": { "kind": "orbit", "around": "Earth", "elements": { "a_m": re + 300e3, "e": 0.0, "epoch_s": T0 } }, "mark": "recorded" },
            { "from_s": T0 + D, "to_s": T0 + 4 * D, "state": { "kind": "course", "course": { "kind": "planned", "course": "falling to Luna" } }, "mark": "recorded" },
            { "from_s": T0 + 4 * D, "state": { "kind": "orbit", "around": "Mars", "elements": { "a_m": 4e6, "e": 0.0, "epoch_s": T0 } }, "mark": "recorded" }
        ]
    }))
    .unwrap();
    let tr = w.track(&sys, T0, T0 + 5 * D, T0 + 5 * D, 8);
    assert_eq!(tr.runs.len(), 1);
    assert!(!tr.runs[0].recorded && tr.runs[0].points.len() == 2);
    assert_eq!(tr.runs[0].pen, "ink");
    assert!(
        tr.runs[0].words.contains("falling to Luna"),
        "{}",
        tr.runs[0].words
    );
}

#[test]
fn another_copy_of_the_system_is_read_by_its_keys() {
    let sys = sol();
    let l = Lenient { inner: &sys };
    assert_eq!(
        l.resolve("u:other/sys:3/body:earth"),
        Some(("earth".into(), false))
    );
    assert_eq!(l.resolve("u:other/sys:3"), Some(("star".into(), false)));
    // The Moon is not in the NAV fixture: it stands at Earth.
    assert_eq!(
        l.resolve("u:other/sys:3/body:earth/body:moon"),
        Some(("earth".into(), true))
    );
    assert!(l.stood_in("u:other/sys:3/body:earth/body:moon"));
    assert_eq!(l.resolve("u:sol/sys:sun/body:vulcan"), None);
    let leg = json!({ "from": "u:other/sys:3/body:earth", "to": "u:other/sys:3/body:mars", "course": "torch" });
    let p: crate::flightlog::Piece = serde_json::from_value(json!({
        "from_s": T0, "to_s": T0 + 5 * D, "state": { "kind": "course", "course": { "kind": "planned", "course": leg } }, "mark": "planned"
    }))
    .unwrap();
    assert!(
        solve_leg(&leg, &p, &sys, Some(1.1), None).is_err(),
        "strict names do not"
    );
    assert_eq!(solve_leg(&leg, &p, &l, Some(1.1), None).unwrap().len(), 1);
}
