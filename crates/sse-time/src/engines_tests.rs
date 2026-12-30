//! Engines that push a star.

use crate::engines::{course, follow, stirs_in, Course, EngineSpec, Runs};
use crate::epoch::{Ageing, SystemSpec};
use crate::scenario;
use crate::star::AgeingStar;
use sse_core::predicate::Predicate;
use sse_core::sheet::{M_SUN, YR_JULIAN};
use sse_formation::hurley::Z_SUN;
use sse_formation::lifeline::Phase;

const MYR: f64 = 1e6 * YR_JULIAN;

fn engine(form: &str, figures: &[(&str, f64)]) -> EngineSpec {
    EngineSpec {
        address: format!("{}/built:{form}", scenario::solar_system().system),
        name: "The engine".into(),
        form: form.into(),
        settings: figures.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
        runs: Runs::default(),
    }
}

fn sun() -> AgeingStar {
    AgeingStar::new(1.0, Z_SUN, scenario::settings().star.clone()).unwrap()
}

/// Universe seconds at an age of a star born at zero.
fn at(age: f64) -> Option<i64> {
    Some((age * MYR) as i64)
}

fn one(e: &EngineSpec) -> Course {
    course(&sun(), 0, std::slice::from_ref(e)).unwrap().unwrap()
}

#[test]
fn a_mirror_pushes_as_its_paper_says_and_takes_nothing() {
    let mut e = engine("shkadov-thruster", &[("coverage", 90.0), ("reflect", 1.0)]);
    e.runs.from_s = at(4_567.0);
    let c = one(&e);
    assert!(c.faults.is_empty(), "{:?}", c.faults);
    assert_eq!(c.spans.len(), 1);
    let r = c.spans[0].rows[0];
    // L/2c on the Sun: 6.4e17 N and 3.2e-13 m/s², ten metres a second in a
    // million years.
    assert!((r.thrust / 6.38e17 - 1.0).abs() < 0.05, "{r:?}");
    assert!((r.push / 3.21e-13 - 1.0).abs() < 0.05, "{r:?}");
    assert!((r.brightening - 2.0).abs() < 1e-9, "{r:?}");
    assert!((r.push * MYR - 10.1).abs() < 0.6);
    // It takes no gas, so the star is the same to the bit, and it runs on
    // through the giant's days until the star dies.
    assert!(c.star.drawn.is_none() && c.taken.is_empty());
    let last = c.spans[0].rows.last().unwrap();
    assert_eq!(c.spans[0].ended, "the star died");
    assert!((last.age_s / MYR - sun().line.t_end).abs() < 1e-6);
    let most = c.spans[0].rows.iter().fold(0.0_f64, |a, r| a.max(r.push));
    assert!(most > 300.0 * r.push, "{most}: a giant's light pushes hard");
}

#[test]
fn a_jet_takes_its_gas_from_the_star_and_the_star_lives_longer() {
    let mut e = engine(
        "caplan-thruster",
        &[("mass_flow_kg_s", 5.0e13), ("jet_speed_m_s", 1.0e7)],
    );
    e.runs.from_s = at(4_567.0);
    e.runs.to_s = at(4_667.0);
    let c = one(&e);
    let s = &c.spans[0];
    let r = s.rows[0];
    assert!((r.push / 2.515e-10 - 1.0).abs() < 0.01, "{r:?}");
    assert_eq!(s.ended, "its time was up");
    assert!((s.rows.last().unwrap().age_s / MYR - 4_667.0).abs() < 1e-6);
    // A hundred million years at 5e13 kg/s: 1.58e29 kg, 0.079 of a Sun.
    let want = 5e13 * 100.0 * MYR / M_SUN;
    let left = c.star.mass_at(4_667.0);
    assert!((1.0 - left - want).abs() < 1e-6, "{left} {want}");
    assert!((c.taken.last().unwrap().1 - want).abs() < 1e-6);
    // Before it starts the star is what it was; after, fainter, cooler, and
    // with more of its life to come.
    let was = sun();
    assert_eq!(c.star.state_at(4_000.0), was.state_at(4_000.0));
    let (a, b) = (was.state_at(4_667.0), c.star.state_at(4_667.0));
    assert!(b.star.luminosity < 0.8 * a.star.luminosity, "{b:?}");
    assert!(b.star.teff < a.star.teff - 100.0);
    assert!(c.star.clock().t_tms > was.line.t_tms + 2_000.0);
    assert_eq!(c.star.phase_at(was.line.t_end + 100.0), Phase::MainSequence);
    // Nothing jumps where the draw starts and ends.
    for t in [4_567.0, 4_667.0] {
        let (x, y) = (c.star.state_at(t - 1e-6), c.star.state_at(t + 1e-6));
        assert!(
            (x.star.luminosity / y.star.luminosity - 1.0).abs() < 1e-3,
            "{t}"
        );
        assert!((x.mass - y.mass).abs() < 1e-6, "{t}");
    }
}

#[test]
fn a_greedy_jet_is_held_to_what_the_star_can_lift_and_leaves_a_star() {
    // A hundred thousand times what the Sun's light could lift.
    let c = one(&engine("caplan-thruster", &[("mass_flow_kg_s", 1.0e20)]));
    let s = &c.spans[0];
    // A tenth of the light over G M / R: about 2e14 kg/s at the most.
    assert!(s.rows.iter().all(|r| r.mass_flow < 3e14), "{:?}", s.rows[0]);
    // It starves itself: a small star gives little light to lift with.
    let end = s.rows.last().unwrap().age_s / MYR;
    let left = c.star.mass_at(end);
    assert!((0.08..0.5).contains(&left), "{left}");
    let (a, z) = (s.rows[0].mass_flow, s.rows.last().unwrap().mass_flow);
    assert!(z < 0.1 * a, "{a} {z}");
    assert!(!s.ended.is_empty());
}

#[test]
fn a_condition_a_date_and_off_all_stop_an_engine() {
    let mut e = engine("shkadov-thruster", &[]);
    // Only while the star is brighter than 1.2 Suns.
    e.runs.when = Some(Predicate::Range {
        field: "star.luminosity".into(),
        above: Some(1.2 * sse_core::sheet::L_SUN),
        below: None,
        min: None,
        max: None,
        margin: 0.0,
    });
    let c = one(&e);
    let first = c.spans[0].rows[0].age_s / MYR;
    let l = sun().state_at(first).star.luminosity;
    assert!((l - 1.2).abs() < 1e-3, "{first}: {l}");
    e.runs.off = true;
    assert!(one(&e).spans.is_empty());
    let mut e = engine("shkadov-thruster", &[]);
    e.runs.from_s = at(5_000.0);
    e.runs.to_s = at(5_010.0);
    let s = &one(&e).spans[0];
    assert!((s.rows[0].age_s / MYR - 5_000.0).abs() < 1e-6);
    assert!((s.rows.last().unwrap().age_s / MYR - 5_010.0).abs() < 1e-6);
    // A form that is no engine does nothing.
    assert!(course(&sun(), 0, &[engine("soletta", &[])])
        .unwrap()
        .is_none());
}

fn solar(e: EngineSpec) -> SystemSpec {
    let mut sp = scenario::solar_system();
    let mut e = e;
    let s = |age: f64| Some(crate::branch::universe_time(&sp, age).s);
    e.runs.from_s = s(sp.age_myr + 1.0);
    e.runs.to_s = s(sp.age_myr + 201.0);
    sp.engines = vec![e];
    sp
}

#[test]
fn the_worlds_the_books_and_the_story_follow() {
    let e = engine(
        "caplan-thruster",
        &[("mass_flow_kg_s", 1.0e14), ("jet_speed_m_s", 1.0e7)],
    );
    let (sp, plain) = (solar(e), scenario::solar_system());
    let set = scenario::settings();
    let to = sp.age_myr + 1_000.0;
    let a = Ageing::new(&set, &sp).unwrap();
    let r = a.run(to).unwrap();
    let p = Ageing::new(&set, &plain).unwrap().run(to).unwrap();
    let (z, q) = (r.snapshots.last().unwrap(), p.snapshots.last().unwrap());
    // a M stays the same: the orbits widen as the star's mass goes.
    let k = 1.0 / z.star.mass;
    assert!(k > 1.3, "{k}");
    for (x, y) in z.planets.iter().zip(&q.planets) {
        assert!((x.a_au / y.a_au / k - 1.0).abs() < 1e-3, "{}", x.name);
    }
    // The books: all the star lost, and no more, went to space by "lift".
    let b = r.books.books().unwrap();
    let kg: f64 = b
        .transfers()
        .filter(|t| t.flow == "lift")
        .map(|t| t.amounts["star_gas"] as f64 * 1e18)
        .sum();
    assert!((kg / M_SUN - (1.0 - z.star.mass)).abs() < 1e-6, "{kg}");
    assert!(b.overdrawn(|_| false).is_empty());
    // The story: it starts, it stops, and it warns of what it does to orbits.
    let has = |k: &str| r.events.iter().any(|e| e.kind == k);
    assert!(has("engine_starts") && has("engine_stops"));
    assert!(has("engine_stirs_orbits") && !has("engine_outruns_worlds"));
    // Every world out to hundreds of au goes with it.
    let f = follow(&a).unwrap().unwrap();
    assert!(f.holds_au > 500.0 && f.holds_au < 1_500.0, "{f:?}");
    // Neptune's round orbit: a few hundred thousand years at 1e-9 m/s².
    let n = stirs_in(1.0, 30.07, 1e-9).unwrap() / MYR;
    assert!((n - 0.18).abs() < 0.01, "{n}");
}

#[test]
fn a_push_past_the_stars_hold_is_said() {
    // A jet near light speed: strong enough to shed the outer worlds.
    let mut e = engine("caplan-thruster", &[("jet_speed_m_s", 2.9e8)]);
    e.settings.insert("mass_flow_kg_s".into(), 2.0e14);
    let mut sp = solar(e);
    let far = sp.planets.last_mut().unwrap();
    far.a_au = 600.0;
    let set = scenario::settings();
    let r = Ageing::new(&set, &sp)
        .unwrap()
        .run(sp.age_myr + 10.0)
        .unwrap();
    let e = r
        .events
        .iter()
        .find(|e| e.kind == "engine_outruns_worlds")
        .expect("said");
    assert!(e.why.contains("cannot be trusted"), "{}", e.why);
}
