//! MF1: core heat histories against what the planets show.

use crate::scenario::{fixtures, settings};
use sse_core::math as m;

fn core_of(name: &str) -> crate::core::CoreHistory {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .expect("fixture")
        .body;
    crate::envelope(&settings(), &b).core.expect("an iron core")
}

fn ago(c: &crate::core::CoreHistory, kind: &str) -> Vec<f64> {
    let age = c.steps.last().expect("steps").t_gyr;
    c.events
        .iter()
        .filter(|e| e.kind == kind)
        .map(|e| age - e.t_gyr)
        .collect()
}

#[test]
fn cores_are_iron_squeezed_by_their_planets() {
    // Earth 3,480 km, Mars 1,830 km (InSight), Mercury 2,020 km, Moon about 350 km.
    for (w, want, tol) in [
        ("Earth", 3480.0, 0.03),
        ("Mars", 1830.0, 0.05),
        ("Mercury", 2020.0, 0.08),
        ("Moon", 350.0, 0.15),
    ] {
        let c = core_of(w);
        let r = c.core_radius_km;
        assert!((r / want - 1.0).abs() < tol, "{w}: core radius {r:.0} km");
    }
    let e = core_of("Earth");
    assert!(
        (110.0..150.0).contains(&e.cmb_pressure_gpa),
        "{}",
        e.cmb_pressure_gpa
    );
}

#[test]
fn earths_field_never_stops_and_its_inner_core_is_young() {
    let c = core_of("Earth");
    assert!(c.dynamo_now, "{}", c.why_now);
    assert!(ago(&c, "dynamo-death").is_empty(), "{:?}", c.events);
    let started = ago(&c, "dynamo-start");
    assert!(started[0] > 3.5, "{started:?}");
    let born = ago(&c, "inner-core-birth");
    assert_eq!(born.len(), 1, "{:?}", c.events);
    assert!(
        (0.5..1.5).contains(&born[0]),
        "inner core born {} Gyr ago",
        born[0]
    );
    // The core's top stays liquid.
    let now = c.steps.last().expect("steps");
    assert!(
        now.inner_core_km < c.core_radius_km * 0.95,
        "{}",
        now.inner_core_km
    );
}

#[test]
fn mars_field_dies_young() {
    let c = core_of("Mars");
    assert!(!c.dynamo_now);
    let died = ago(&c, "dynamo-death");
    assert_eq!(died.len(), 1, "{:?}", c.events);
    assert!((3.6..4.1).contains(&died[0]), "died {} Gyr ago", died[0]);
    assert!(
        c.steps.iter().all(|s| s.inner_core_km == 0.0),
        "Mars' core stays liquid"
    );
}

#[test]
fn venus_has_no_field_because_its_core_is_not_cooling() {
    let c = core_of("Venus");
    assert!(!c.dynamo_now);
    assert!(c.why_now.contains("not cooling"), "{}", c.why_now);
    let now = c.steps.last().expect("steps");
    assert!(now.q_cmb_w_m2 < now.q_adiabat_w_m2);
    assert!(ago(&c, "dynamo-death")[0] > 0.5);
}

#[test]
fn every_change_has_a_dated_reason() {
    for w in ["Earth", "Mars", "Venus", "Mercury", "Moon"] {
        let c = core_of(w);
        for e in &c.events {
            assert!(e.why.contains("Gyr ago"), "{w}: {}", e.why);
        }
        assert!(c.steps.windows(2).all(|p| p[1].t_gyr > p[0].t_gyr), "{w}");
    }
}

#[test]
fn the_ledger_makes_earths_field_by_outrunning_the_leak() {
    // MF2: Earth's core flows at about a millimetre a second (0.1 to 1 mm/s
    // from secular variation) with a magnetic Reynolds number in the
    // hundreds to thousands, well past onset; every running step has Rm
    // past the threshold and every dead one an onset of zero.
    let e = core_of("Earth");
    let now = e.steps.last().expect("steps");
    assert!(
        (5e-5..5e-3).contains(&now.flow_m_s),
        "flow {} m/s",
        now.flow_m_s
    );
    assert!((100.0..2e4).contains(&now.rm), "Rm {}", now.rm);
    assert_eq!(now.onset, 1.0);
    for w in ["Earth", "Mars", "Venus", "Moon", "Mercury"] {
        for st in &core_of(w).steps {
            assert_eq!(st.field_ut > 0.0, st.onset > 0.0, "{w} at {} Gyr", st.t_gyr);
            if st.onset > 0.0 {
                assert!(st.rm >= crate::core::onset_from(), "{w}: Rm {}", st.rm);
            }
        }
    }
}

#[test]
fn rocky_worlds_publish_their_field_facts() {
    // MF2: the ledger's facts now. Earth's dipole moment within a factor of
    // 3 of the measured 7.7e22 A m² (IGRF-13; the dipole ratio is still the
    // F-S29 stand-in until MF3); Mars, Venus and the Moon publish zero.
    let s = settings();
    let fx = fixtures();
    let facts = |name: &str| {
        let b = fx
            .iter()
            .find(|f| f.body.label == name)
            .expect("fixture")
            .body
            .clone();
        let e = crate::envelope(&s, &b);
        crate::core::field_facts(&e, &b).expect("an iron core")
    };
    let get = |ff: &[(&str, f64)], k: &str| ff.iter().find(|x| x.0 == k).expect(k).1;
    let earth = facts("Earth");
    let m = get(&earth, "body.magnetic_moment");
    eprintln!(
        "Earth moment {m:.3e} A m2, surface {:.1} uT",
        get(&earth, "body.surface_magnetic_field") * 1e6
    );
    assert!(
        (7.7e22 / 3.0..7.7e22 * 3.0).contains(&m),
        "Earth moment {m:e}"
    );
    for w in ["Mars", "Venus", "Moon"] {
        assert_eq!(get(&facts(w), "body.magnetic_moment"), 0.0, "{w}");
    }
}

#[test]
fn heat_fields_close_at_every_step() {
    // HF4b.1, melt design section 7: the published heat fields close on each
    // other at every step of every fixture with a core history, to
    // round-off: 1e-12 of the largest flow in the sum.
    let mut seen = 0;
    for f in fixtures() {
        let Some(c) = crate::envelope(&settings(), &f.body).core else {
            continue;
        };
        for st in &c.steps {
            let w = &f.body.label;
            let scale = 1.0
                + st.heat_lost.abs()
                + st.heat_made.abs()
                + st.mantle_cooling.abs()
                + st.lid_cooling.abs()
                + st.core_heat.abs();
            let near = |a: f64, b: f64, what: &str| {
                assert!(
                    (a - b).abs() < 1e-12 * scale,
                    "{w} at {} Gyr: {what}: {a} vs {b}",
                    st.t_gyr
                )
            };
            near(st.heat_lost, st.heat_conducted + st.heat_erupted, "lost");
            near(st.heat_made, st.heat_radiogenic + st.heat_tidal, "made");
            near(
                st.heat_lost,
                st.heat_made + st.mantle_cooling + st.lid_cooling + st.core_heat,
                "books",
            );
            near(st.core_heat, st.core_freezing + st.core_cooling, "core");
            assert!(st.lid_km > 0.0, "{w}: lid {}", st.lid_km);
        }
        seen += 1;
    }
    assert!(seen >= 4, "only {seen} fixtures have a core history");
}

#[test]
fn a_young_lid_cools_as_a_half_space() {
    // HF4b.1, melt design 3.2: a young stagnant lid grows as √t, so its
    // surface heat falls as 1/√t, while the mantle under it loses only what
    // convection brings (heat_conducted − lid_cooling) and barely changes.
    // Under HF1 the surface lost the mantle's own flux and this fails.
    // HF4b.2: started too cold to melt, so no lava buries or thins the lid
    // and the lid's own rule is what is seen.
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Mars")
        .expect("Mars")
        .body;
    let s = crate::core::CoreSettings {
        t_mantle_start_k: 1300.0,
        ..Default::default()
    };
    let env = crate::envelope(&settings(), &b);
    let c = crate::core::core_history(&s, &b, &env, &|_| (0.02, 0.0), None).expect("core");
    assert!(c.steps.iter().take(40).all(|s| s.melt_made == 0.0));
    let t0 = c.steps[0].t_gyr;
    let at = |dt: f64| {
        c.steps
            .iter()
            .find(|s| s.t_gyr - t0 >= dt)
            .expect("a young step")
    };
    let (a, b) = (at(0.002), at(0.015));
    let (ta, tb) = (a.t_gyr - t0, b.t_gyr - t0);
    let want = m::sqrt(tb / ta);
    let got = a.heat_conducted / b.heat_conducted;
    assert!(
        (got / want - 1.0).abs() < 0.15,
        "surface heat fell {got:.2} times from {ta} to {tb} Gyr, a half-space falls {want:.2}"
    );
    let (ma, mb) = (
        a.heat_conducted - a.lid_cooling,
        b.heat_conducted - b.lid_cooling,
    );
    assert!((ma / mb - 1.0).abs() < 0.1, "mantle loss {ma} then {mb}");
    assert!(
        a.lid_km < 50.0 && b.lid_km > a.lid_km,
        "lid {} then {} km",
        a.lid_km,
        b.lid_km
    );
}

#[test]
fn read_at_a_date_equals_the_line_read_there() {
    // HF4b.1, melt design 6.1 and the time design's two-legs test: the grid
    // is the body's own, so a history read at an earlier age is the longer
    // history's line up to that age, read between its grid points, bit for
    // bit.
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Mars")
        .expect("fixture")
        .body;
    let long = crate::envelope(&settings(), &b).core.expect("core");
    let mut young = b.clone();
    young.age_gyr = 3.0;
    let short = crate::envelope(&settings(), &young).core.expect("core");
    let n = short.steps.len();
    assert_eq!(short.steps[..n - 1], long.steps[..n - 1]);
    let (p, q) = (&long.steps[n - 2], &long.steps[n - 1]);
    let f = (3.0 - p.t_gyr) / (q.t_gyr - p.t_gyr);
    let read = crate::core::CoreStep::between(p, q, f);
    assert_eq!(short.steps[n - 1], read);
}

/// HF4b.2 (melt design 3.8): every joule the march moves is accounted for.
/// Over each world's whole life the change in the mantle's, lid's and core's
/// stored heat (the retained melt's latent heat included) equals the heat
/// made less the heat lost through the surface, to 1 part in a million of
/// all the heat that passed. Absolute, not a ratio of two runs.
#[test]
fn energy_is_conserved_over_a_life() {
    let mut checked = 0;
    for f in fixtures() {
        let mut core = None;
        let kept = crate::core::energy_ledger::kept(|| {
            core = crate::envelope_fresh(settings().envelope_settings(), &f.body).core;
        });
        if core.is_none() {
            continue;
        }
        assert!(!kept.is_empty(), "{}: no steps kept", f.body.label);
        let (mut gap, mut scale) = (0.0_f64, 0.0_f64);
        for [stores, flows, s] in &kept {
            gap += stores - flows;
            scale += s;
        }
        assert!(scale > 0.0, "{}", f.body.label);
        assert!(
            gap.abs() <= 1e-6 * scale,
            "{}: stored heat and the heat sum differ by {gap:.3e} J of {scale:.3e} J",
            f.body.label
        );
        checked += 1;
    }
    assert!(checked >= 5, "{checked} worlds with a core");
}

/// A world that makes no heat and starts too cold to melt makes no melt.
#[test]
fn a_world_with_no_heat_makes_no_melt() {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Mars")
        .expect("Mars")
        .body;
    let s = crate::core::CoreSettings {
        t_mantle_start_k: 1300.0,
        ..Default::default()
    };
    let env = crate::envelope(&settings(), &b);
    let c = crate::core::core_history(&s, &b, &env, &|_| (0.0, 0.0), None).expect("core");
    for st in &c.steps {
        assert_eq!(st.melt_made, 0.0, "melt at {} Gyr", st.t_gyr);
        assert_eq!(st.heat_erupted, 0.0);
        assert_eq!(st.crust_km, 0.0);
    }
    assert!(c.events.iter().all(|e| e.kind != "melting-start"));
}

/// The crust is made of the mantle's basalt: never thicker than its lid,
/// and never more than the melt the mantle has made.
#[test]
fn crust_never_exceeds_its_lid_or_the_melt_made() {
    for w in ["Mars", "Moon", "Mercury", "Venus"] {
        let c = core_of(w);
        let mut made_km = 0.0;
        for p in c.steps.windows(2) {
            let (a, b) = (&p[0], &p[1]);
            made_km += a.melt_made.max(b.melt_made) * (b.t_gyr - a.t_gyr) * 1000.0 / 1000.0;
            assert!(
                b.crust_km <= b.lid_km * (1.0 + 1e-9),
                "{w} at {} Gyr: crust {} lid {}",
                b.t_gyr,
                b.crust_km,
                b.lid_km
            );
            assert!(b.fertile > 0.0 && b.fertile <= 1.0, "{w}");
            // HF7.1: water is ppm of the mantle's mass.
            assert!(b.water >= 0.0 && b.water <= 1e6, "{w}");
        }
        let now = c.steps.last().expect("steps");
        // Melt made is m of rock over the surface per Myr; the crust holds it
        // at basalt's density (denser than the melt), so it is thinner.
        assert!(
            now.crust_km <= made_km * 1.0 + 1e-9,
            "{w}: crust {} km from {made_km} km of melt",
            now.crust_km
        );
    }
}

#[test]
fn iron_melts_on_anzellinis_lines() {
    // Anzellini et al. 2013: the triple point at 98.5 GPa and 3,712 K, and
    // hexagonal iron melting at 6,230 K at the inner core boundary's 330 GPa.
    let t = |p: f64| crate::core::iron_melt_k(p);
    assert!((t(98.5) - 3712.0).abs() < 5.0, "{}", t(98.5));
    assert!((t(330.0) - 6230.0).abs() < 30.0, "{}", t(330.0));
    assert!(t(364.0) > t(330.0) && t(50.0) < t(98.5));
}

#[test]
fn a_lava_world_never_cools_its_mantle_below_its_surface() {
    // A small rocky world close to a bright star (found by the field draw
    // re-roll: 0.03 Earth masses at 0.29 AU from a 5 solar-mass star): its
    // surface at 3,590 K is hotter than the mantle's start. The mantle can
    // neither start colder than its surface nor be cooled below it.
    let mut b = crate::scenario::fixtures()
        .into_iter()
        .find(|f| f.body.label == "Moon")
        .expect("fixture")
        .body;
    b.climate = crate::Climate::Fixed {
        t_surface_k: 3590.0,
        then: None,
    };
    let c = crate::envelope(&crate::scenario::settings(), &b)
        .core
        .expect("an iron core");
    for st in &c.steps {
        assert!(
            st.t_mantle_k >= 3590.0,
            "mantle {:.0} K at {:.3} Gyr",
            st.t_mantle_k,
            st.t_gyr
        );
    }
}
