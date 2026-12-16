//! BX6: discs and planets in systems of several stars.
use crate::history::{FormationHistory, Manifest};
use crate::multiple::*;
use crate::pipeline::{run, Block};
use crate::stars::{CompanionPin, StarPins};
use sse_core::Address;

fn system(n: u64) -> Address {
    format!("u:bx6/sys:{n}").parse().unwrap()
}

/// A system with given star masses and companion separations (AU).
fn pinned(seed: &str, n: u64, primary: f64, companions: &[(f64, f64)]) -> FormationHistory {
    let mut man = Manifest::new(seed, system(n), crate::scenario::envelope());
    man.star_pins = StarPins {
        primary_mass: Some(primary),
        // A lone star is one star; otherwise the companions set the count.
        count: companions.is_empty().then_some(1),
        companions: companions
            .iter()
            .map(|(mass, a_au)| CompanionPin {
                mass: *mass,
                a_au: *a_au,
                e: None,
            })
            .collect(),
    };
    FormationHistory::form(man).expect("forms")
}

fn host_of(r: &crate::pipeline::SystemRun, a: &Address) -> Address {
    r.history.stars[r.host_index(a)].address.clone()
}

/// A lone star has no list of discs: its disc and worlds are as before.
/// The star count is pinned to one: unpinned, it is drawn, and a draw
/// change once gave this seed a companion.
#[test]
fn a_lone_star_keeps_one_disc() {
    let mut man = Manifest::new("bx6-lone", system(0), crate::scenario::envelope());
    man.star_pins = StarPins {
        primary_mass: Some(1.0),
        count: Some(1),
        companions: vec![],
    };
    let h = FormationHistory::form(man).expect("forms");
    assert_eq!(h.stars.len(), 1);
    assert!(h.discs.is_empty());
    let r = run(h, Block::Modern);
    assert!(r.others.is_empty());
    for w in &r.worlds {
        assert_eq!(host_of(&r, &w.address), r.history.stars[0].address);
    }
}

/// A wide pair: each star has its own disc, cut by the other, and the
/// companion grows worlds of its own, all inside its lasting edge.
#[test]
fn a_wide_pair_grows_worlds_round_both_stars() {
    let mut companion_worlds = 0;
    for n in 0..8 {
        let h = pinned("bx6-wide", n, 1.0, &[(0.8, 300.0)]);
        assert_eq!(h.discs.len(), 2, "two discs, no disc round a 300 AU pair");
        let (main, other) = (&h.discs[0], &h.discs[1]);
        assert_eq!(main.namespace, h.manifest.system);
        assert_eq!(main.host, h.stars[0].address);
        assert_eq!(other.namespace, h.stars[1].address);
        assert_eq!(other.host, h.stars[1].address);
        // Each cut by the other: the lighter star's cut is the closer one.
        let (t0, t1) = (
            main.disc.params.truncation.unwrap(),
            other.disc.params.truncation.unwrap(),
        );
        assert!(t1 < t0, "{t1} < {t0}");
        let a = h.stars[1].orbit.as_ref().unwrap();
        assert!(t0 < a.semi_major_axis_au * (1.0 - a.eccentricity) * 0.5);
        // The gas is shared, never made twice.
        let shares: f64 = h.discs.iter().map(|d| d.share).sum();
        assert!(shares <= 1.0 + 1e-12, "{shares}");
        let r = run(h, Block::Modern);
        assert_eq!(r.others.len(), 1);
        for (w, p) in r.worlds.iter().zip(&r.protoplanets) {
            let host = host_of(&r, &w.address);
            let d = r
                .history
                .discs
                .iter()
                .find(|d| d.host == host && d.namespace.contains(&w.address))
                .expect("its disc");
            assert!(d.lasts(p.a_au), "{} at {} AU", w.address, p.a_au);
            if host == r.history.stars[1].address {
                companion_worlds += 1;
                assert_eq!(w.address.parent().unwrap(), r.history.stars[1].address);
            }
        }
        assert_eq!(r.worlds.len(), r.protoplanets.len());
        for o in &r.others {
            assert!(o.leftovers.budget.closes());
            assert!(o.upheaval.budget.closes());
        }
        assert!(r.leftovers.as_ref().unwrap().budget.closes());
    }
    assert!(
        companion_worlds > 0,
        "a 0.8 solar-mass companion grows some worlds"
    );
}

/// A close pair: the main disc is the one round both stars, and none of its
/// worlds sits inside the nearest lasting orbit.
#[test]
fn a_close_pair_grows_round_both() {
    for n in 0..6 {
        let h = pinned("bx6-close", n, 1.0, &[(0.7, 0.2)]);
        let main = &h.discs[0];
        assert!(main.around_pair(), "{:?}", main.inside);
        assert_eq!(main.namespace, h.manifest.system);
        let edge = main.stable_from_au.expect("an inner edge");
        let r = run(h, Block::Modern);
        for p in &r.protoplanets {
            if p.address.parent().unwrap() == r.history.manifest.system {
                assert!(p.a_au > edge, "{} AU inside {edge}", p.a_au);
            }
        }
    }
}

/// A triple: one recursive mechanism; every star's disc is cut by every
/// pair above it, and the stable edges nest.
#[test]
fn a_triple_shares_its_disc_down_the_tree() {
    let h = pinned("bx6-triple", 0, 1.0, &[(0.6, 0.3), (0.5, 400.0)]);
    assert_eq!(h.stars.len(), 3);
    let star = |k: usize| h.stars[k].address.clone();
    let round = |k: usize| {
        h.discs
            .iter()
            .find(|d| d.inside == vec![star(k)])
            .expect("a disc round each star")
    };
    let outer = round(2);
    assert!(outer.stable_to_au.unwrap() < 400.0);
    let pair = h
        .discs
        .iter()
        .find(|d| d.inside.len() == 2)
        .expect("a disc round the close inner pair");
    // Cut by the outer star, and lasting orbits round the pair end inside it.
    assert!(pair.disc.params.truncation.is_some());
    assert!(pair.stable_to_au.unwrap() > pair.stable_from_au.unwrap());
    let shares: f64 = h.discs.iter().map(|d| d.share).sum();
    assert!((shares - 1.0).abs() < 1e-9, "{shares}");
    let r = run(h.clone(), Block::Modern);
    assert_eq!(r.others.len(), h.discs.len() - 1);
    let a = run(h, Block::Modern);
    assert_eq!(
        serde_json::to_string(&r).unwrap(),
        serde_json::to_string(&a).unwrap()
    );
}

/// The cut follows the Roche lobe: a third of closest approach for equal
/// stars (Artymowicz and Lubow 1994), wider round the heavier star.
#[test]
fn the_cut_scales_with_the_roche_lobe() {
    let eq = truncation_au(1.0, 1.0, 30.0, 0.0);
    assert!((eq - 10.0).abs() < 1e-9, "{eq}");
    assert!(truncation_au(1.0, 0.3, 30.0, 0.0) > eq);
    assert!(truncation_au(0.3, 1.0, 30.0, 0.0) < eq);
    assert!((truncation_au(1.0, 1.0, 30.0, 0.5) - 5.0).abs() < 1e-9);
    // Holman and Wiegert eq. 3 at mu = 0.5, e = 0: 0.464 - 0.19 = 0.274.
    let hw = widest_round_one(1.0, 1.0, 100.0, 0.0).unwrap();
    assert!((hw - 27.4).abs() < 1e-6, "{hw}");
    // Eq. 4 at mu = 0.5, e = 0: 1.6 + 2.06 - 1.2725 = 2.3875.
    let hw = nearest_round_both(1.0, 1.0, 1.0, 0.0).unwrap();
    assert!((hw - 2.3875).abs() < 1e-6, "{hw}");
}

/// The drawn systems of the G0 patch: how many multiples grow worlds round
/// a companion (printed for the package log; at least one must).
#[test]
fn drawn_multiples_grow_companion_worlds() {
    let (mut multiples, mut with) = (0, 0);
    for h in crate::scenario::solar_patch()
        .into_iter()
        .flatten()
        .take(40)
    {
        if h.stars.len() < 2 {
            continue;
        }
        multiples += 1;
        let r = run(h, Block::Modern);
        let primary = &r.history.stars[0].address;
        if r.worlds.iter().any(|w| &host_of(&r, &w.address) != primary) {
            with += 1;
        }
    }
    println!("{multiples} multiples, {with} with worlds round a companion");
    assert!(multiples > 0 && with > 0, "{multiples} {with}");
}
