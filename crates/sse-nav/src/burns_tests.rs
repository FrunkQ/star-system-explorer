//! VS2: steady burns from a drift, from the blocks to a flown leg.

use crate::burns::{for_date, soonest, within, Task};
use crate::flightlog::{Course, FlightLog, Mark, Piece, State};
use crate::flightplan::{burns_of, solve_leg, ENDS_MEET_M};
use crate::kepler::{add, dot, norm, scale, sub, V3};
use crate::scenario::sol;
use serde_json::json;

const G: f64 = 9.80665;
const T0: i64 = 63_117_921_600;

fn near(a: V3, b: V3, by: f64) -> bool {
    norm(sub(a, b)) <= by
}

#[test]
fn two_burns_meet_the_target_at_its_speed() {
    // Moving away at 2,000 km/s; to be 1e10 m the other way, moving at 30 km/s across, in ten days.
    let v = [2.0e6, 0.0, 0.0];
    let (to, vb) = ([-1.0e10, 3.0e9, 1.0e8], [0.0, 3.0e4, 0.0]);
    let t = 10.0 * 86400.0;
    let task = Task {
        miss: sub(to, scale(v, t)),
        speed_change: sub(vb, v),
    };
    let b = within(&task, t, G).unwrap().expect("a 1 g drive can");
    let (way, end) = b.at(v, t).unwrap();
    assert!(near(way, to, 1.0), "{way:?}");
    assert!(near(end, vb, 1e-3), "{end:?}");
    // The first burn stops it and sends it back: at the end of it the ship moves the other way.
    let (_, after) = b.at(v, b.burn_s).unwrap();
    assert!(dot(after, v) < 0.0, "{after:?}");
    // As short as the drive allows, and coasting between.
    assert!((b.hardest() - G).abs() < 1e-6 * G, "{}", b.hardest());
    assert!(b.burn_s < 0.4 * t);
    assert_eq!(b.push_at(0.5 * t), [0.0; 3]);
    // Integrated step by step, the pushes give the same place: not the block's word alone.
    let (n, mut r, mut w) = (200_000, [0.0; 3], v);
    let h = t / f64::from(n);
    for k in 0..n {
        let a = b.push_at((f64::from(k) + 0.5) * h);
        r = add(r, add(scale(w, h), scale(a, 0.5 * h * h)));
        w = add(w, scale(a, h));
    }
    assert!(near(r, to, 1e-3 * norm(to)), "{r:?}");
    assert!(near(w, vb, 100.0), "{w:?}");
    // A drive too weak for the date has no answer within its push, and the date's own push is told.
    assert!(within(&task, t, 1.0).unwrap().is_none());
    let hard = for_date(&task, t, Some(1.0)).unwrap();
    assert!(hard.hardest() > 1.0 && hard.burn_s == 0.5 * t);
}

#[test]
fn from_rest_the_soonest_is_the_textbook_flight() {
    // d = a t² / 4 each half: 2 √(d / a), all of it burning.
    let d = 1.5e11;
    let still = |_: f64| Task {
        miss: [d, 0.0, 0.0],
        speed_change: [0.0; 3],
    };
    let b = soonest(still, G, 1e12).unwrap().unwrap();
    let want = 2.0 * (d / G).sqrt();
    assert!((b.span_s - want).abs() < 0.01, "{} {want}", b.span_s);
    // Half the speed to spend: it coasts, d / v + v / a at half of it.
    let budget = 0.5 * (b.dv_m_s()[0] + b.dv_m_s()[1]);
    let c = soonest(still, G, budget).unwrap().unwrap();
    let want = d / (0.5 * budget) + 0.5 * budget / G;
    assert!((c.span_s - want).abs() < 0.01, "{} {want}", c.span_s);
    // No fuel to stop with: no date.
    let fast = |t: f64| Task {
        miss: [d - 1e6 * t, 0.0, 0.0],
        speed_change: [-1e6, 0.0, 0.0],
    };
    assert!(soonest(fast, G, 9e5).unwrap().is_none());
}

#[test]
fn a_planned_turn_back_is_flown_from_the_drift_it_has() {
    use crate::canfly::Aim;
    use crate::computer::{chart, Dials};
    let s = crate::scenario::settings();
    let sys = sol();
    let ship = s.ships["fusion-torch"].clone();
    // Outbound from the Sun past Mars's orbit at 500 km/s; back to Earth.
    let drift = json!({ "r_m": [2.4e11, 5.0e10, 1.0e9], "v_m_s": [5.0e5, 1.0e5, 0.0] });
    let req: crate::RouteRequest = serde_json::from_value(json!({
        "ship": ship, "from": drift, "to": "Earth", "depart_s": T0, "window_days": 0.0
    }))
    .unwrap();
    let (plan, _) = chart(&s, &sys, &req, Aim::Hold, &Dials::default()).unwrap();
    let c = plan
        .candidates
        .iter()
        .find(|c| c.id == "torch-100")
        .expect("a steady burn from the drift");
    assert!(
        c.burns[0].what.contains("against the drift"),
        "{:?}",
        c.burns
    );
    assert!(c.dv_m_s <= ship.usable_dv_m_s());
    let end = T0 + (c.arrive_s - c.depart_s).round() as i64;
    let p = Piece {
        from_s: T0,
        to_s: Some(end),
        state: State::Course {
            course: Course::Planned { course: json!({}) },
        },
        mark: Mark::Planned,
        src: None,
        why: None,
        writer: None,
    };
    let leg = json!({ "from": drift, "to": "Earth", "course": "torch", "wait_days": 0.0 });
    let ps = solve_leg(
        &leg,
        &p,
        &sys,
        Some(s.parking_radii),
        Some(ship.accel_m_s2()),
    )
    .unwrap();
    assert_eq!(ps.len(), 2, "the burns, then parked");
    let State::Course { course } = &ps[0].state else {
        panic!("{:?}", ps[0].state)
    };
    let b = burns_of(course, (end - T0) as f64).unwrap();
    // The plan's own push, to within the parking orbit's offset, and never quietly more than the drive has.
    assert!(b.hardest() <= ship.accel_m_s2() * 1.001, "{}", b.hardest());
    let flown = b.dv_m_s()[0] + b.dv_m_s()[1];
    assert!(
        (flown - c.dv_m_s).abs() < 0.02 * c.dv_m_s,
        "{flown} {}",
        c.dv_m_s
    );
    let log = FlightLog {
        construct: String::new(),
        name: String::new(),
        about: String::new(),
        pieces: ps,
        events: vec![],
    };
    // It leaves at the place and the speed it had, not from rest.
    let a = log.at(T0, &sys);
    assert!(near(a.r_m.unwrap(), [2.4e11, 5.0e10, 1.0e9], ENDS_MEET_M));
    assert!(near(a.v_m_s.unwrap(), [5.0e5, 1.0e5, 0.0], 1e-6));
    assert!(a.words.contains("under thrust"), "{}", a.words);
    assert!(log.at(end - 1, &sys).words.contains("braking"));
    // It meets Earth moving with it.
    let earth = sys.body("Earth").unwrap();
    let (_, ve) = sys.at(earth, end as f64);
    let last = log.at(end - 1, &sys);
    assert!(
        near(last.v_m_s.unwrap(), ve, 2.0 * ship.accel_m_s2()),
        "{:?} {ve:?}",
        last.v_m_s
    );
}
