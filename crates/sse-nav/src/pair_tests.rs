//! Two craft on one line (AT2), against figures worked by hand and against
//! what must stay the same whatever the figures are.

use super::*;

const T0: i64 = 1000;

/// A long craft with a door on its nose, off to one side of its weight, and a small one held there by its tail.
fn pair() -> Pair {
    Pair {
        on: End {
            mass_kg: 3.0e5,
            mass_at_m: [-5.0, 0.0, 2.0],
            door_m: [30.0, 0.0, 6.0],
            gyration_m: 15.0,
            rooms_m: vec![],
        },
        held: End {
            mass_kg: 1.0e5,
            mass_at_m: [1.0, 0.0, 0.0],
            door_m: [-8.0, 0.0, 0.0],
            gyration_m: 5.0,
            rooms_m: vec![],
        },
        at_m: [38.0, 0.0, 6.0],
        x: [1.0, 0.0, 0.0],
        y: [0.0, 1.0, 0.0],
        made: Made {
            name: "Aramid fibre".into(),
            strength_j_kg: 2.083e6,
            kg_m: 10.0,
        },
        line: Ramp::still(0.0, T0),
        momentum: Ramp::still(0.0, T0),
        axis: None,
        turns: 0.0,
        from_s: T0,
    }
}
fn near(a: V3, b: V3, by: f64) {
    assert!(norm(sub(a, b)) < by, "{a:?} {b:?}");
}
/// The centre of mass and the momentum of the two as they stand.
fn both(p: &Pair, t: i64) -> (V3, V3) {
    let (a, b) = p.stands(t);
    let own = |s: &Stands, e: &End| {
        let q = e.mass_at_m;
        add(
            s.middle_m,
            add(
                add(scale(s.axes[0], q[0]), scale(s.axes[1], q[1])),
                scale(s.axes[2], q[2]),
            ),
        )
    };
    let (pa, pb) = (own(&a, &p.on), own(&b, &p.held));
    let h = 1e-3;
    let (a1, b1) = p.stands_x(p.x(t) + h);
    let (a0, b0) = p.stands_x(p.x(t) - h);
    let v = |x1: &Stands, x0: &Stands, e: &End| scale(sub(own(x1, e), own(x0, e)), 0.5 / h);
    let whole = p.on.mass_kg + p.held.mass_kg;
    (
        scale(
            add(scale(pa, p.on.mass_kg), scale(pb, p.held.mass_kg)),
            1.0 / whole,
        ),
        add(
            scale(v(&a1, &a0, &p.on), p.on.mass_kg),
            scale(v(&b1, &b0, &p.held), p.held.mass_kg),
        ),
    )
}

#[test]
fn docked_and_still_they_stand_as_their_berth_has_them() {
    let p = pair();
    p.check().unwrap();
    let (a, b) = p.stands(T0);
    near(a.middle_m, [0.0; 3], 1e-9);
    near(b.middle_m, p.at_m, 1e-9);
    near(a.axes[0], [1.0, 0.0, 0.0], 1e-12);
    near(b.axes[2], [0.0, 0.0, 1.0], 1e-12);
    assert_eq!(p.figures(T0).pull_n, 0.0);
}

#[test]
fn with_line_out_the_line_runs_through_both_centres_of_mass() {
    let p = pair().let_out(T0, 200.0, 600.0);
    let (a, b) = p.stands(T0 + 600);
    let put = |s: &Stands, q: V3| {
        add(
            s.middle_m,
            add(
                add(scale(s.axes[0], q[0]), scale(s.axes[1], q[1])),
                scale(s.axes[2], q[2]),
            ),
        )
    };
    let (ga, da) = (put(&a, p.on.mass_at_m), put(&a, p.on.door_m));
    let (gb, db) = (put(&b, p.held.mass_at_m), put(&b, p.held.door_m));
    // The doors are the line apart, and the four points lie along one line.
    assert!((norm(sub(db, da)) - 200.0).abs() < 1e-9);
    let along = scale(sub(gb, ga), 1.0 / norm(sub(gb, ga)));
    for q in [da, db] {
        let off = sub(q, ga);
        near(off, scale(along, dot(off, along)), 1e-9);
    }
    // By hand: its door is 4 m aside in 35 m from its weight, the other's weight 4 m aside in 44 m, so it leans by the difference.
    let lean = m::atan2(4.0, 35.0) - m::atan2(4.0, 44.0);
    assert!((a.axes[0][2] + m::sin(lean)).abs() < 1e-12, "{a:?}");
}

#[test]
fn the_shared_centre_of_mass_never_moves() {
    let p = pair()
        .let_out(T0, 200.0, 600.0)
        .turn(T0 + 100, 2.0, 900.0, [0.0, 0.0, 1.0]);
    let c = p.centre_m();
    // By hand: 38+1 m and -5 m, three to one: 6; 6 m and 2 m: 3.
    near(c, [6.0, 0.0, 3.0], 1e-9);
    for t in [T0 + 101, T0 + 300, T0 + 599, T0 + 900, T0 + 5000] {
        let (at, mom) = both(&p, t);
        near(at, c, 1e-8);
        assert!(norm(mom) < 1.0, "{t}: {mom:?} kg m/s of 4e5 kg");
    }
}

#[test]
fn letting_out_line_while_they_turn_slows_the_turn() {
    let spun = pair()
        .let_out(T0, 100.0, 100.0)
        .turn(T0 + 100, 2.0, 100.0, [0.0, 0.0, 1.0]);
    let t = T0 + 300;
    assert!((spun.figures(t).rpm - 2.0).abs() < 1e-9);
    let out = spun.let_out(t, 300.0, 400.0);
    let (a, b) = (spun.figures(t), out.figures(t + 400));
    // By hand: reduced mass 75,000 kg; own inertia 3e5*225 + 1e5*25 = 7e7.
    let i = |d: f64| 7.5e4 * d * d + 7.0e7;
    let want = 2.0 * i(a.apart_m) / i(b.apart_m);
    assert!((b.rpm - want).abs() < 1e-9, "{} {want}", b.rpm);
    assert!(b.rpm < 0.4, "{}", b.rpm);
    // Taken in again it is back where it was.
    let back = out.let_out(t + 400, 100.0, 400.0);
    assert!((back.figures(t + 800).rpm - 2.0).abs() < 1e-9);
}

#[test]
fn the_pull_is_the_same_from_either_end_and_is_the_weight_felt() {
    let p = pair()
        .let_out(T0, 200.0, 0.0)
        .turn(T0, 2.0, 60.0, [0.0, 0.0, 1.0]);
    let f = p.figures(T0 + 60);
    assert!((f.pull_n - 3.0e5 * f.on_m_s2).abs() < 1e-6 * f.pull_n);
    assert!((f.pull_n - 1.0e5 * f.held_m_s2).abs() < 1e-6 * f.pull_n);
    assert!((f.on_m * 3.0 - f.held_m).abs() < 1e-9 * f.held_m);
    // By hand: 2 rpm is 0.20944 rad/s.
    assert!(
        (f.held_m_s2 - 0.209_439_510_239_319_55 * 0.209_439_510_239_319_55 * f.held_m).abs() < 1e-9
    );
    assert!((f.strength_n - 2.083e7).abs() < 1.0);
}

#[test]
fn the_turns_add_up_however_they_are_read() {
    let p = pair()
        .let_out(T0, 200.0, 600.0)
        .turn(T0 + 100, 2.0, 900.0, [0.0, 0.0, 1.0]);
    let end = T0 + 5000;
    // Told the same thing again on the way, it comes to the same place.
    let q = p.from(T0 + 777);
    assert!((p.turns_at(end) - q.turns_at(end)).abs() < 1e-6);
    let rows = p.motion(T0 + 100, 65);
    assert_eq!(rows.len(), 65);
    let last = rows.last().unwrap();
    let off = last.turns - p.turns_x(p.x(T0 + 100) + last.after_s);
    assert!(off.abs() < 1e-6, "{off} turns");
    // After the last change it is a steady 2 a minute.
    let on = p.turns_at(end) - p.turns_at(end - 60);
    assert!((on - 2.0).abs() < 1e-9, "{on}");
    assert_eq!(p.motion(end, 65).len(), 1);
}

#[test]
fn spun_down_they_stop_and_a_free_end_flies_off_at_its_own_speed() {
    let p = pair()
        .let_out(T0, 200.0, 0.0)
        .turn(T0, 2.0, 60.0, [0.0, 0.0, 1.0]);
    let t = T0 + 500;
    let (a, b) = p.stands(t);
    let h = 1e-3;
    for (s, k) in [(a, 0), (b, 1)] {
        let at = |x: f64| {
            let (x, y) = p.stands_x(p.x(t) + x);
            [x, y][k].middle_m
        };
        near(
            s.v_m_s,
            scale(sub(at(h), at(-h)), 0.5 / h),
            1e-5 * norm(s.v_m_s),
        );
    }
    let still = p.turn(T0 + 500, 0.0, 60.0, [0.0, 0.0, 1.0]);
    let (a, b) = still.stands(T0 + 560);
    assert_eq!((a.v_m_s, b.v_m_s), ([0.0; 3], [0.0; 3]));
}

#[test]
fn two_that_join_matched_keep_the_turn_and_slow_as_the_line_runs_out() {
    let p = pair().joined(T0 + 60, 0.05, [0.0, 0.0, -2.0]);
    let t = T0 + 60;
    // Nothing jerks: the same rate, the carrier's own line, and both where they stood.
    assert!((p.hz(t) - 0.05).abs() < 1e-12, "{}", p.hz(t));
    assert_eq!((p.axis, p.turns_at(t)), (Some([0.0, 0.0, -1.0]), 0.0));
    let (on, held) = p.stands(t);
    near(on.middle_m, [0.0; 3], 1e-9);
    near(held.middle_m, p.at_m, 1e-9);
    // The mass they share stays put, and they carry each other round it.
    let (mass, going) = both(&p, t + 7);
    near(mass, p.centre_m(), 1e-6);
    assert!(norm(going) < 1.0, "{going:?}");
    let q = p.let_out(T0 + 100, 100.0, 60.0);
    assert!(q.hz(t + 200) < 0.02, "{}", q.hz(t + 200));
    // The other way round is the same turn about the line turned over.
    let r = pair().joined(T0 + 60, -0.05, [0.0, 0.0, 1.0]);
    assert_eq!((r.axis, r.momentum), (p.axis, p.momentum));
}

/// A campaign's seconds are counted from the start of its universe, where a
/// double steps 64 s at a time: what two craft do there is what they do here.
#[test]
fn a_turn_runs_as_smoothly_at_the_age_of_a_universe() {
    let told = |t0: i64| {
        let mut p = pair();
        for r in [&mut p.line, &mut p.momentum] {
            r.start_s = t0;
        }
        p.from_s = t0;
        p.let_out(t0, 200.0, 60.0)
            .turn(t0 + 10, 2.0, 90.0, [0.0, 0.0, 1.0])
    };
    let old = 435_000_000_000_000_007;
    let (now, then) = (told(T0), told(old));
    for s in [0, 1, 11, 37, 63, 100, 1000] {
        assert_eq!(now.stands(T0 + s), then.stands(old + s), "{s} s on");
        assert_eq!(now.left_s(T0 + s), then.left_s(old + s));
    }
    assert_eq!(now.motion(T0 + 20, 33), then.motion(old + 20, 33));
    assert!(then.turns_at(old + 101) > then.turns_at(old + 100));
}
