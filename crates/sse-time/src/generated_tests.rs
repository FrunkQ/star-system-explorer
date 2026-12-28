//! F7: generated systems aged through their long life.
use crate::generated::*;

use crate::scenario::{generated_runs as runs, sunlike, target};

#[test]
fn generated_systems_age_with_one_story() {
    let settings = crate::scenario::settings();
    let mut engulfed = 0;
    let mut oceans_lost = 0;
    for r in runs(10) {
        let t = target(&r);
        let a = long_life(&r, &settings, t).unwrap();
        let b = long_life(&r, &settings, t).unwrap();
        assert_eq!(
            serde_json::to_string(&a).unwrap(),
            serde_json::to_string(&b).unwrap()
        );
        // The primary's own worlds (BX6: a companion's worlds are its own
        // list); a run whose companion held worlds first showed with the
        // draw change of 6 Dec 2026.
        let own = r
            .protoplanets
            .iter()
            .zip(&r.worlds)
            .filter(|(p, _)| r.host_index(&p.address) == 0)
            .count();
        assert_eq!(a.spec.planets.len(), own);
        for w in a.story.windows(2) {
            assert!(
                w[0].age_myr <= w[1].age_myr,
                "{} then {}",
                w[0].kind,
                w[1].kind
            );
        }
        let ocean: Vec<&str> = a
            .spec
            .planets
            .iter()
            .filter(|p| p.oceans)
            .map(|p| p.address.as_str())
            .collect();
        for e in &a.run.events {
            match e.kind.as_str() {
                "engulfed" => engulfed += 1,
                "oceans_lost" => {
                    oceans_lost += 1;
                    assert!(
                        e.subjects.iter().any(|s| ocean.contains(&s.as_str())),
                        "{e:?}"
                    );
                }
                _ => {}
            }
        }
        // The formation story comes first: nothing from ageing predates now.
        let now = r.history.inheritance.age_gyr * 1000.0;
        assert!(a
            .story
            .iter()
            .filter(|s| s.from == "ageing")
            .all(|s| s.age_myr >= now - 1e-6));
    }
    eprintln!("F7 generated: engulfed {engulfed}, oceans lost {oceans_lost}");
}

#[test]
fn sunlike_systems_lose_their_inner_worlds() {
    let settings = crate::scenario::settings();
    let (mut close, mut swallowed, mut ocean_worlds, mut boiled) = (0, 0, 0, 0);
    for n in 0..12 {
        let r = sunlike(n);
        let a = long_life(&r, &settings, target(&r)).unwrap();
        // Metal-rich suns live longer: only systems whose star reaches its end
        // in the run can have lost worlds to it.
        if !a.run.events.iter().any(|e| e.kind == "planetary_nebula") {
            continue;
        }
        for p in &a.spec.planets {
            let gone = a
                .run
                .events
                .iter()
                .any(|e| e.kind == "engulfed" && e.subjects.contains(&p.address));
            if p.a_au * (1.0 - p.e) < 0.3 {
                close += 1;
                swallowed += usize::from(gone);
            }
            if p.a_au > 2.5 {
                assert!(!gone, "{} at {} au engulfed", p.address, p.a_au);
            }
            if p.oceans && p.a_au < 1.5 {
                ocean_worlds += 1;
                boiled += usize::from(
                    a.run
                        .events
                        .iter()
                        .any(|e| e.kind == "oceans_lost" && e.subjects.contains(&p.address)),
                );
            }
        }
    }
    eprintln!("F7 sun-like: {swallowed} of {close} close worlds engulfed; {boiled} of {ocean_worlds} inner ocean worlds boiled");
    assert!(close > 0 && swallowed == close, "{swallowed} of {close}");
    assert!(
        ocean_worlds == 0 || boiled == ocean_worlds,
        "{boiled} of {ocean_worlds}"
    );
}

#[test]
fn secular_change_keeps_worlds_in_range() {
    // Twelve generated Sun-like systems aged to their end. Secular change in
    // a nearly flat system can neither drive a world onto a radial orbit nor
    // turn it over: both need a world already far out of range. A first-order
    // theory, with no shift of a world's own rate as its e and tilt grow, did
    // both near a secular resonance (e 0.99, tilts to 180 degrees).
    let settings = crate::scenario::settings();
    let (mut e_top, mut i_top) = (0.0_f64, 0.0_f64);
    for n in 0..12 {
        let r = sunlike(n);
        let a = long_life(&r, &settings, target(&r)).unwrap();
        for s in &a.run.snapshots {
            for p in s.planets.iter().filter(|p| !p.engulfed && !p.unbound) {
                e_top = e_top.max(p.e);
                i_top = i_top.max(p.i_deg);
            }
        }
    }
    eprintln!("sun-like secular: largest e {e_top:.3}, largest tilt {i_top:.1} deg");
    assert!(e_top < 0.9, "e {e_top}");
    assert!(i_top < 90.0, "tilt {i_top}");
}

/// The ageing engine weighs a world as formation hands it on: a giant's gas
/// is counted once.
#[test]
fn a_world_ages_at_the_mass_it_formed_with() {
    let mut giants = 0;
    for n in 0..100 {
        let run = sunlike(n);
        for (p, w) in run.protoplanets.iter().zip(&run.worlds) {
            let told = w
                .facts
                .iter()
                .find(|f| f.kind == "body.mass")
                .unwrap()
                .value;
            let aged = planet_spec(&run, p, w).mass_me * sse_formation::early::M_EARTH_KG;
            assert!(
                (aged / told - 1.0).abs() < 1.0e-9,
                "sunlike {n}, {}: ages at {aged:e} kg, formed with {told:e} kg",
                p.address
            );
            giants += (w.envelope == sse_formation::early::Envelope::Giant) as usize;
        }
    }
    assert!(giants >= 10, "only {giants} giants");
}

#[test]
fn secular_change_never_makes_orbits_cross() {
    // A hundred generated Sun-like systems as formation hands them on. Secular
    // change swings each neighbour pair's orbits against each other by at most
    // the sum of its modes' shares of the difference; no pair may be brought to
    // cross there, and no world driven onto a radial orbit or turned over. Formation once judged pairs by today's
    // orbits only, and 60 of 150 systems held a pair the rest of the system
    // would bring to cross (sunlike 36: a 0.005 Earth-mass world at 0.23 au
    // pumped to tilts of 50 degrees, as the n-body integrator also shows).
    let me = sse_core::sheet::GM_EARTH / sse_core::sheet::GM_SUN;
    let d = std::f64::consts::PI / 180.0;
    let mut worst = (f64::INFINITY, 0.0_f64, 0.0_f64);
    for n in 0..100 {
        let spec = crate::generated::spec_from_run(&sunlike(n));
        let mut pl = spec.planets.clone();
        pl.sort_by(|a, b| a.a_au.total_cmp(&b.a_au));
        if pl.len() < 2 {
            continue;
        }
        let ps: Vec<crate::secular::Planet> = pl
            .iter()
            .map(|p| crate::secular::Planet {
                mass: p.mass_me * me,
                a: p.a_au,
                e: p.e,
                varpi: p.varpi_deg * d,
                i: p.i_deg * d,
                node: p.node_deg * d,
            })
            .collect();
        let s = crate::secular::Secular::new(spec.star_mass, &ps);
        let (e, i, swing) = (s.reach(&ps), s.tilt_reach(&ps), s.pair_reach(&ps));
        for k in 0..ps.len() - 1 {
            let gap = ps[k + 1].a - ps[k].a - swing[k];
            assert!(
                gap > 0.0,
                "sunlike {n}: worlds {k} and {} cross (swing {:.3} au)",
                k + 1,
                swing[k]
            );
            worst.0 = worst.0.min(gap / ps[k].a);
        }
        worst.1 = worst.1.max(e.iter().copied().fold(0.0, f64::max));
        worst.2 = worst.2.max(i.iter().copied().fold(0.0, f64::max) / d);
    }
    eprintln!(
        "secular reach: closest gap {:.3} of the inner a, largest e {:.3}, largest tilt {:.1} deg",
        worst.0, worst.1, worst.2
    );
    assert!(worst.1 < 0.9, "e {}", worst.1);
    assert!(worst.2 < 90.0, "tilt {}", worst.2);
}

#[test]
fn generated_golden() {
    let path = format!(
        "{}/../../tests/golden/time-generated.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string_pretty(&crate::scenario::generated_golden()).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
    }
    let want = std::fs::read_to_string(&path).expect("run with SSE_BLESS=1");
    assert_eq!(
        text,
        want.replace("\r\n", "\n"),
        "golden time-generated.json changed"
    );
}
