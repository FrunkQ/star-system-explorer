//! TV1 and TV3 (`flightplan.rs`): every planned leg solved once into pieces
//! that place the ship at any second, the ends meeting the worlds in metres,
//! recorded arcs kept as their elements, and the track read for drawing.
use crate::flightlog::{Course, FlightLog, State};
use crate::flightplan::{solve_leg, star_progress, Lenient, ENDS_MEET_M};
use crate::kepler::{norm, sub};
use crate::scenario::sol;
use crate::NavSystem;
use serde_json::json;
use sse_core::quantity::consts::AU;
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

fn leg_of(p: &crate::flightlog::Piece) -> serde_json::Value {
    match &p.state {
        State::Course {
            course: Course::Planned { course },
        } => course.clone(),
        _ => panic!("not a planned leg"),
    }
}

#[test]
fn a_planned_coast_is_solved_once_and_meets_both_worlds() {
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let l = planned("Earth", "Mars", "lambert", leave - 20 * D, arrive, 20.0);
    let (s, notes) = l.solved(&sys, Some(1.1), None);
    assert!(notes.is_empty(), "{notes:?}");
    // Landed; the wait in a parking orbit; out of Earth's pull; the coast; into Mars's pull; parked; landed.
    assert_eq!(s.pieces.len(), 7);
    assert!(matches!(s.pieces[1].state, State::Orbit { .. }));
    for i in [2, 3, 4] {
        assert!(matches!(
            s.pieces[i].state,
            State::Course {
                course: Course::Coast { .. }
            }
        ));
    }
    assert!(matches!(&s.pieces[5].state, State::Orbit { around, .. } if around == "Mars"));
    assert_eq!(s.pieces[2].from_s, leave);
    assert_eq!(s.pieces[4].to_s, Some(arrive));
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

/// TV2: a real end at each world. The leg leaves its parking orbit at
/// periapsis of a hyperbola round Earth, is handed to the star at Earth's
/// sphere of influence, is handed to Mars at Mars's, and is captured at
/// periapsis into the kept parking orbit, each join meeting in metres; the
/// two burns are the planner's own Oberth sums.
#[test]
fn a_coast_leaves_and_reaches_real_parking_orbits() {
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let l = planned("Earth", "Mars", "lambert", leave - 20 * D, arrive, 20.0);
    let ps = solve_leg(&leg_of(&l.pieces[1]), &l.pieces[1], &sys, Some(1.1), None).unwrap();
    assert_eq!(ps.len(), 5, "wait, out, coast, in, parked");
    let log = FlightLog {
        pieces: ps.clone(),
        events: vec![],
        ..l.clone()
    };
    let (earth, mars) = (sys.body("Earth").unwrap(), sys.body("Mars").unwrap());
    let off = |n: &str, t: i64| norm(sub(log.at(t, &sys).r_m.unwrap(), at(&sys, n, t)));
    // Leaving and arriving on the parking orbits (absolute, in metres: engine map PHY-34).
    assert!((off("Earth", leave) - 1.1 * earth.radius_m).abs() <= ENDS_MEET_M);
    assert!((off("Mars", arrive) - 1.1 * mars.radius_m).abs() <= ENDS_MEET_M);
    // Still parked at Mars a month later: the orbit is kept, open-ended.
    assert_eq!(ps[4].to_s, None);
    assert!((off("Mars", arrive + 30 * D) - 1.1 * mars.radius_m).abs() < 1.0);
    // The hand-overs at the spheres of influence, r (m / M)^(2/5).
    let soi = |b: &crate::NavBody, t: i64| {
        norm(at(&sys, &b.name, t)) * sse_core::math::pow(b.mu() / sys.mu(), 0.4)
    };
    let (ta, tb) = (ps[1].to_s.unwrap(), ps[3].from_s);
    assert!((off("Earth", ta) - soi(earth, leave)).abs() < 1000.0);
    assert!((off("Mars", tb) - soi(mars, arrive)).abs() < 1000.0);
    assert!(
        ta - leave > D && ta - leave < 10 * D,
        "{} days",
        (ta - leave) / D
    );
    // Burns: the jump in speed at each end equals √(v∞² + 2μ/r) − √(μ/r) for that end's excess speed.
    let burns = log.end_burns(&sys);
    assert_eq!(
        burns.iter().map(|b| b.kind.as_str()).collect::<Vec<_>>(),
        ["burn", "capture"]
    );
    let Course::Coast { elements, .. } = (match &ps[2].state {
        State::Course { course } => course.clone(),
        _ => unreachable!(),
    }) else {
        unreachable!()
    };
    for (b, body, t, burn) in [
        (earth, "Earth", leave, &burns[0]),
        (mars, "Mars", arrive, &burns[1]),
    ] {
        let (_, vc) = elements.state(sys.mu(), (t - leave) as f64);
        let vb = sys.at_date(sys.body(body).unwrap(), Instant::seconds(t)).1;
        let vinf = norm(sub(vc, vb));
        let r = 1.1 * b.radius_m;
        let want =
            sse_core::math::sqrt(vinf * vinf + 2.0 * b.mu() / r) - sse_core::math::sqrt(b.mu() / r);
        let got = burn.dv_m_s.unwrap();
        assert!((got - want).abs() < 1.0, "{body}: {got} against {want} m/s");
    }
    assert!(
        burns[0]
            .words
            .contains("leaves its parking orbit round Earth"),
        "{}",
        burns[0].words
    );
    assert!(
        burns[1]
            .words
            .contains("captured into a parking orbit round Mars"),
        "{}",
        burns[1].words
    );
    // Words on the way: out of Earth's pull, then falling in to Mars.
    assert!(log
        .at(leave + D, &sys)
        .words
        .contains("climbing out of Earth's pull"));
    assert!(log
        .at(arrive - D, &sys)
        .words
        .contains("falling in to Mars"));
}

#[test]
fn with_no_parking_rule_a_coast_still_runs_centre_to_centre() {
    // A stack with no base-nav parking rule keeps TV1's ends at the worlds' centres.
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let l = planned("Earth", "Mars", "lambert", leave, arrive, 0.0);
    let ps = solve_leg(&leg_of(&l.pieces[1]), &l.pieces[1], &sys, None, None).unwrap();
    assert_eq!(ps.len(), 1);
    let log = FlightLog {
        pieces: ps,
        events: vec![],
        ..l
    };
    for (t, n) in [(leave, "Earth"), (arrive, "Mars")] {
        let gap = norm(sub(log.at(t, &sys).r_m.unwrap(), at(&sys, n, t)));
        assert!(gap <= ENDS_MEET_M, "{n}: {gap} m");
    }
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
    // Captured into the parking orbit (the planned log lands at that second, so read the second before).
    let gap = norm(sub(
        s.at(leave + half - 1, &sys).r_m.unwrap(),
        at(&sys, "Mars", leave + half - 1),
    ));
    let rp = 1.1 * sys.body("Mars").unwrap().radius_m;
    assert!((gap - rp).abs() < 100.0, "{gap}");
}

#[test]
fn a_torch_flight_leaves_and_arrives_with_its_worlds() {
    let sys = sol();
    let t0 = T0 + 30 * D;
    let t1 = t0 + 3 * D;
    let l = planned("Earth", "Mars", "torch", t0, t1, 0.0);
    let (s, notes) = l.solved(&sys, Some(1.1), None);
    assert!(notes.is_empty(), "{notes:?}");
    let speed_by = |body: &str, t: i64| {
        let v = sys.at_date(sys.body(body).unwrap(), Instant::seconds(t)).1;
        norm(sub(s.at(t, &sys).v_m_s.unwrap(), v))
    };
    // From parking orbit to parking orbit (TV2), and moving with each world.
    let rp = |b: &str| 1.1 * sys.body(b).unwrap().radius_m;
    for (body, t) in [("Earth", t0), ("Mars", t1 - 1)] {
        let gap = norm(sub(s.at(t, &sys).r_m.unwrap(), at(&sys, body, t)));
        assert!((gap - rp(body)).abs() < 2.0e4, "{body} {gap}");
        assert!(speed_by(body, t) < 50.0, "{body} {}", speed_by(body, t));
    }
    // A minute out it is a push's worth from where it was beside its world, not a world's own way round the star
    // (30 km a second) behind it.
    let away = norm(sub(
        s.at(t0 + 60, &sys).r_m.unwrap(),
        at(&sys, "Earth", t0 + 60),
    ));
    assert!((away - rp("Earth")).abs() < 6.0e5, "{away}");
    let v = |t: i64| norm(s.at(t, &sys).v_m_s.unwrap());
    let half = t0 + (t1 - t0) / 2;
    assert!(v(half) > v(t0 + (t1 - t0) / 4) && v(half) > v(t1 - 1));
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
    assert_eq!(star_progress(&leg, &p, 0), Some((0.0, 0.0)));
    assert!((star_progress(&leg, &p, 500 * D).unwrap().0 - 0.5).abs() < 1e-9);
    assert_eq!(star_progress(&leg, &p, 1000 * D), Some((1.0, 0.0)));
    let early = star_progress(&leg, &p, 100 * D).unwrap().0;
    assert!(early < 0.1, "{early}: slow at first");
    let coasting = json!({ "means": "flight", "distance_pc": 2.0, "home_days": 1000.0, "peak_beta": 0.9, "coast": true });
    let q = star_progress(&coasting, &p, 500 * D).unwrap().0;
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
    let span = s.track_span(now, &sys).unwrap();
    assert_eq!(span, (leave, arrive));
    let tr = s.track(&sys, span.0, span.1, now, 24);
    // Out of Earth's pull, the coast (split at the date), into Mars's pull.
    assert_eq!(tr.runs.len(), 4);
    // Behind the date, flown: ink; ahead of it, the plan in pencil.
    assert_eq!(tr.runs[0].pen, "ink");
    assert_eq!((tr.runs[1].pen.as_str(), tr.runs[1].to_s), ("ink", now));
    assert_eq!(
        (tr.runs[2].pen.as_str(), tr.runs[2].from_s),
        ("pencil", now)
    );
    assert_eq!(tr.runs[3].pen, "pencil");
    // The capture burn is marked with its size (this log leaves from the ground, so no leaving burn).
    {
        let k = "capture";
        let m = tr.marks.iter().find(|m| m.kind == k).unwrap();
        assert!(
            m.dv_m_s.is_some_and(|d| d > 500.0 && d < 6000.0),
            "{k}: {:?}",
            m.dv_m_s
        );
    }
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
fn a_cruise_that_ends_in_an_entry_told_in_words_is_still_drawn() {
    let sys = sol();
    let leave = window(&sys);
    let arrive = leave + 259 * D;
    let (s, _) =
        planned("Earth", "Mars", "lambert", leave, arrive, 0.0).solved(&sys, Some(1.1), None);
    let tr = s.track(&sys, leave, arrive, arrive, 24);
    let cruise = tr
        .runs
        .iter()
        .max_by_key(|r| r.to_s - r.from_s)
        .unwrap()
        .clone();
    // The same flight, its place at the very end told in words only (Curiosity's entry, guided and under a parachute).
    let mut w = s.clone();
    let i = w
        .pieces
        .iter()
        .position(|p| p.from_s == cruise.from_s)
        .unwrap();
    w.pieces.truncate(i + 1);
    w.pieces[i].to_s = None;
    w.pieces.push(
        serde_json::from_value(json!({ "from_s": cruise.to_s, "to_s": cruise.to_s + 431, "state": { "kind": "course", "course": { "kind": "planned", "course": "entry, parachute and sky crane" } }, "mark": "estimated" })).unwrap(),
    );
    let tr = w.track(&sys, leave, cruise.to_s, cruise.to_s, 24);
    let run = tr
        .runs
        .iter()
        .find(|r| r.from_s == cruise.from_s)
        .expect("the cruise is drawn");
    assert!(
        run.recorded && run.points.len() == 24,
        "{} points",
        run.points.len()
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
    // The torch flight and the parking orbit it ends in.
    assert_eq!(solve_leg(&leg, &p, &l, Some(1.1), None).unwrap().len(), 2);
}

/// TV16: a slingshot the flight computer offers is flown. The leg leaves
/// Earth's parking orbit, coasts to the pass, falls past the world on one
/// hyperbola and climbs away on another sharing its closest approach, coasts
/// on and is captured at the far end; every join meets in metres, the pass
/// is no lower than the planner allows, and the push there is the
/// difference of the two periapsis speeds, as the planner reckoned it.
#[test]
fn a_slingshot_is_flown_past_its_world() {
    use crate::canfly::Aim;
    use crate::computer::{chart, Dials};
    let s = crate::scenario::settings();
    let sys = sol();
    let mut big = s.ships["nuclear-thermal"].clone();
    big.wet_t = 6000.0;
    let req: crate::RouteRequest = serde_json::from_value(json!({
        "ship": big, "from": "Earth", "to": "Jupiter", "window_days": 1200.0
    }))
    .unwrap();
    let (plan, _) = chart(&s, &sys, &req, Aim::Hold, &Dials::default()).unwrap();
    let c = plan
        .candidates
        .iter()
        .filter(|c| c.kind == "flyby")
        .min_by(|a, b| a.dv_m_s.total_cmp(&b.dv_m_s))
        .expect("the planner offers a pass");
    let v = c.via.as_ref().unwrap();
    let (leave, arrive) = (c.depart_s.round() as i64, c.arrive_s.round() as i64);
    let mut l = planned("Earth", "Jupiter", "flyby", leave - 10 * D, arrive, 10.0);
    if let State::Course {
        course: Course::Planned { course },
    } = &mut l.pieces[1].state
    {
        course["via"] = json!({ "body": v.body, "at_s": v.at_s });
    }
    let ps = solve_leg(
        &leg_of(&l.pieces[1]),
        &l.pieces[1],
        &sys,
        Some(s.parking_radii),
        None,
    )
    .unwrap_or_else(|e| panic!("{e}"));
    // Wait, out of Earth's pull, coast, falling in, climbing away, coast, falling in, parked.
    assert_eq!(ps.len(), 8);
    let one = |p: &crate::flightlog::Piece, t: i64| {
        FlightLog {
            pieces: vec![p.clone()],
            events: vec![],
            ..l.clone()
        }
        .at(t, &sys)
        .r_m
        .unwrap()
    };
    for w in ps.windows(2) {
        let t = w[1].from_s;
        let gap = norm(sub(one(&w[0], t), one(&w[1], t)));
        assert!(gap <= ENDS_MEET_M, "a join at {t} misses by {gap} m");
    }
    let log = FlightLog {
        pieces: ps.clone(),
        events: vec![],
        ..l.clone()
    };
    let off = |n: &str, t: i64| norm(sub(log.at(t, &sys).r_m.unwrap(), at(&sys, n, t)));
    let (earth, jup, w) = (
        sys.body("Earth").unwrap(),
        sys.body("Jupiter").unwrap(),
        sys.body(&v.body).unwrap(),
    );
    assert!((off("Earth", leave) - s.parking_radii * earth.radius_m).abs() <= ENDS_MEET_M);
    assert!((off("Jupiter", arrive) - s.parking_radii * jup.radius_m).abs() <= ENDS_MEET_M);
    // Closest at the pass, and no lower than the planner's lowest pass.
    let t_pass = ps[4].from_s;
    assert_eq!(t_pass, leave + v.at_s.round() as i64);
    let rp = off(&w.name, t_pass);
    assert!(rp >= s.parking_radii * w.radius_m - 1.0, "{rp}");
    for dt in [-3600, 3600] {
        assert!(off(&w.name, t_pass + dt) > rp);
    }
    // Marks: the leaving burn, the pass, the capture.
    let marks = log.end_burns(&sys);
    assert_eq!(
        marks.iter().map(|b| b.kind.as_str()).collect::<Vec<_>>(),
        ["burn", "flyby", "capture"]
    );
    assert!(
        marks[1]
            .words
            .starts_with(&format!("slingshot past {}", w.name)),
        "{}",
        marks[1].words
    );
    // The push is the planner's to within the patched-conic rounding of a day's ephemeris.
    let push = marks[1].dv_m_s.unwrap();
    assert!(
        (push - v.dv_m_s).abs() < 0.05 * v.dv_m_s.max(200.0),
        "{push} against {}",
        v.dv_m_s
    );
    let words = log.at(t_pass - 3600, &sys).words;
    assert!(words.contains("slingshot"), "{words}");
}

/// TP2: an unsolved planned leg (a place the solver cannot reach) is still at
/// its starting place until it leaves: the second a ship arrives and starts
/// such a leg, it is where it arrived, not missing from the chart.
#[test]
fn an_unsolved_leg_is_at_its_start_until_it_leaves() {
    let sys = sol();
    let leave = T0 + 100 * D;
    let l = planned(
        "Mars",
        "belt:nowhere",
        "hohmann",
        leave,
        leave + 300 * D,
        2.0,
    );
    let mars = at(&sys, "Mars", leave);
    let a = l.at(leave, &sys);
    let r = a.r_m.expect("placed at its start");
    assert!(norm(sub(r, mars)) < 1.0, "{a:?}");
    assert!(a.words.starts_with("waiting at"), "{}", a.words);
    let d = l.at(leave + 2 * D, &sys);
    assert!(d.words.starts_with("leaving"), "{}", d.words);
    assert!(d.r_m.is_some());
    // Once on its way, an unsolved leg is not drawn: nothing is made up.
    let gone = l.at(leave + 2 * D + 1, &sys);
    assert!(gone.r_m.is_none(), "{gone:?}");
    assert_eq!(gone.words, "on a planned course");
}

#[test]
fn a_craft_is_ended_from_its_end_of_mission_stop() {
    let log: FlightLog = serde_json::from_value(json!({
        "construct": "probe", "name": "Probe", "pieces": [],
        "events": [{ "at_s": 100, "kind": "stop", "type": "end_of_mission", "mark": "recorded" }]
    }))
    .unwrap();
    assert!(!log.ended_by(99));
    assert!(log.ended_by(100));
}

/// The second a ship leaves its parking orbit it is at that hyperbola's
/// closest approach, so r·v there is rounding of either sign: it climbs
/// out, on every date, and never reads as falling past for a slingshot.
#[test]
fn a_ship_leaving_is_never_said_to_fall_past_its_own_world() {
    let sys = sol();
    let s = crate::scenario::settings();
    let first = window(&sys);
    for k in 0..40 {
        let (leave, arrive) = (first + k * 5_003, first + 250 * D);
        let l = planned("Earth", "Mars", "lambert", leave, arrive, 0.0);
        let pieces = solve_leg(
            &leg_of(&l.pieces[1]),
            &l.pieces[1],
            &sys,
            Some(s.parking_radii),
            None,
        )
        .unwrap();
        let log = FlightLog {
            pieces,
            events: vec![],
            ..l
        };
        for t in [leave, leave + 1, leave + 60] {
            let words = log.at(t, &sys).words;
            assert!(words.contains("climbing out of Earth's pull"), "{words}");
        }
    }
}

/// A leg out and a leg that stops before it turns (the Hail Mary pack's own two) say what happens on the way, in order.
#[test]
fn a_flight_between_the_stars_marks_its_track() {
    let marks = |from_s: i64,
                 to_s: i64,
                 leg: serde_json::Value,
                 then: Option<serde_json::Value>| {
        let mut pieces = vec![
            json!({ "from_s": from_s, "to_s": to_s, "mark": "planned", "state": { "kind": "between_stars", "leg": leg } }),
        ];
        pieces.extend(then);
        let log: crate::flightlog::FlightLog = serde_json::from_value(
            json!({ "construct": "u:a/sys:b/ship:c", "name": "C", "pieces": pieces }),
        )
        .unwrap();
        let sys = sol();
        log.track(&sys, from_s, to_s, from_s, 8)
            .marks
            .into_iter()
            .map(|m| {
                (
                    m.kind,
                    (m.at_s - from_s) as f64 / (to_s - from_s) as f64,
                    m.words,
                )
            })
            .collect::<Vec<_>>()
    };
    let out = json!({ "coast": true, "distance_pc": 3.651712758559487, "from_pc": [-326.53104581504846, 7062.485858176082, 0.0],
        "home_days": 4798.910289366063, "means": "flight", "peak_beta": 0.9951851913792854, "ship_days": 1422.5720158740799,
        "to_pc": [-326.7044702554313, 7063.511844140195, 3.5003261042290825] });
    let m = marks(0, 414625920, out.clone(), None);
    let kinds: Vec<&str> = m.iter().map(|x| x.0.as_str()).collect();
    assert_eq!(kinds, ["depart", "turnover", "arrive"], "{m:?}");
    assert_eq!(m[0].2, "11.9 light years to go");
    assert!((m[1].1 - 0.5).abs() < 0.001, "half way: {}", m[1].1);
    assert_eq!(
        m[1].2,
        "turns and brakes at 99.5% of light's speed: 6.6 years at home and 711 days aboard"
    );
    assert_eq!(
        m[2].2,
        "at rest at its star: 13.1 years at home and 3.9 years aboard"
    );
    // Called off on the way, it never turns.
    let off = json!({ "from_s": 47840000, "mark": "planned", "state": { "kind": "adrift", "at_pc": [0.0, 0.0, 0.0], "epoch_s": 47840000, "v_km_s": [1.0, 0.0, 0.0] } });
    let m = marks(0, 414625920, out, Some(off));
    assert_eq!(
        m.iter().map(|x| x.0.as_str()).collect::<Vec<_>>(),
        ["depart"]
    );
    let on = json!({ "coast": true, "distance_pc": 3.5134855052555207, "from_pc": [-326.6929577278481, 7063.425143112137, 3.205671718540511],
        "home_days": 4843.97272524682, "means": "flight", "peak_beta": 0.9766354004714912, "ship_days": 1882.9728037917062,
        "leaves": { "accel_m_s2": 14.708451964565691, "v_km_s": [13129.271138810907, -77473.51410174412, -264372.9219807855],
            "stops": { "at_pc": [-326.67833422061346, 7063.338852374291, 2.911210640209979], "distance_pc": 0.3071925537078958, "home_days": 553.7007394193882, "ship_days": 374.83331295367776 } },
        "to_pc": [-325.30700434606126, 7066.2316074127575, 3.0893598858688107] });
    let m = marks(1328628935, 1747148295, on, None);
    eprintln!("{m:?}");
    assert_eq!(m[0].0, "depart");
    assert_eq!(m[1].0, "stop");
    assert_eq!(
        m[1].2,
        "at rest, and turns for its star: 554 days at home and 375 days aboard"
    );
    assert_eq!(
        m.last().unwrap().2,
        "at rest at its star: 13.3 years at home and 5.2 years aboard"
    );
}
