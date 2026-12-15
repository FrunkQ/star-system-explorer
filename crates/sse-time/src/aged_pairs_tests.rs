//! GP3: a formed multiple's stars aged together.
use crate::aged_pairs::aged_stars;
use sse_formation::history::{FormationHistory, Manifest};
use sse_formation::pipeline::{run, Block, SystemRun};
use sse_formation::stars::{CompanionPin, StarPins};

fn formed(seed: &str, primary: f64, companions: &[(f64, f64)]) -> SystemRun {
    let mut man = Manifest::new(
        seed,
        format!("u:gp3/sys:{}", companions.len()).parse().unwrap(),
        sse_formation::scenario::envelope(),
    );
    man.star_pins = StarPins {
        primary_mass: Some(primary),
        count: companions.is_empty().then_some(1),
        companions: companions
            .iter()
            .map(|(mass, a_au)| CompanionPin {
                mass: *mass,
                a_au: *a_au,
                e: Some(0.0),
            })
            .collect(),
    };
    run(FormationHistory::form(man).expect("forms"), Block::Modern)
}

/// A lone star has nothing to trade with: it is left to its own line.
#[test]
fn a_lone_star_is_not_aged_as_a_pair() {
    let r = formed("gp3-lone", 1.0, &[]);
    assert!(aged_stars(&r, &crate::scenario::settings())
        .unwrap()
        .is_none());
}

/// Two stars far apart barely touch: each ends as it would alone, on the
/// orbit it was born on (widened only by what winds carried off).
#[test]
fn a_wide_pair_lives_as_two_lone_stars() {
    let r = formed("gp3-wide", 1.0, &[(0.6, 2000.0)]);
    let fits = sse_formation::hurley::Fits::new(r.history.inheritance.z);
    let age = crate::generated::spec_from_run(&r).age_myr;
    let a = aged_stars(&r, &crate::scenario::settings())
        .unwrap()
        .unwrap();
    for s in &r.history.stars {
        let alone = s.life.state_at(&fits, age);
        let x = &a.stars[&s.address.to_string()];
        assert_eq!(x.now.phase, alone.phase.label(), "{}", s.address);
        assert!(!x.merged && !x.unbound);
        assert!(x.history.is_empty(), "{:?}", x.history);
    }
    let c = &a.stars[&r.history.stars[1].address.to_string()];
    let (sep, _, _) = c.orbit.expect("still bound");
    assert!((2000.0..2300.0).contains(&sep), "{sep}");
}

/// Two massive stars born close cannot both keep their gas: the first to
/// swell pours it onto the other or shares an envelope with it, and the
/// pair the system shows today is not the pair it was born as. Left to
/// their own lines (as before GP3) both would keep their birth masses'
/// stories and their birth orbit.
#[test]
fn a_close_massive_pair_has_a_shared_history() {
    let r = formed("gp3-close", 12.0, &[(8.0, 0.3)]);
    let time = crate::scenario::settings();
    let a = aged_stars(&r, &time).unwrap().unwrap();
    let b = aged_stars(&r, &time).unwrap().unwrap();
    assert_eq!(a, b, "the same system ages the same way");
    let p = &a.stars[&r.history.stars[0].address.to_string()];
    let c = &a.stars[&r.history.stars[1].address.to_string()];
    let shared = ["stable-mass-transfer", "common-envelope", "merger"];
    assert!(
        p.episodes
            .iter()
            .chain(&c.episodes)
            .any(|k| shared.contains(&k.as_str())),
        "a close pair trades gas: {p:?} {c:?}"
    );
    assert_eq!(p.initial_mass_msun, 12.0);
    // What the system shows is not what it was born as: an orbit moved, a
    // mass changed, or the two merged or flew apart.
    let moved = c.merged
        || c.unbound
        || c.orbit
            .is_some_and(|(s, _, _)| (s / 0.3 - 1.0).abs() > 0.05)
        || (p.now.mass_msun + c.now.mass_msun - 20.0).abs() > 0.5;
    assert!(moved, "{p:?} {c:?}");
}
