//! BV3, one builder for every world: a grown world's surface record is built
//! from the facts formation hands over, through the same builder as a
//! catalogued world's (`adopt::bodies_from_facts`).

use crate::sol_tests::send;

/// Runs `f` with the kernel's physics and kept-results store in force, as a
/// kernel call has them.
fn in_call<T>(f: impl FnOnce() -> T) -> T {
    let k = crate::Kernel::new();
    let physics = k.physics.clone();
    let ctx = sse_kept::Context {
        stamp: k.stamp.clone(),
        physics: sse_kept::Key(physics.hash().0),
    };
    let kept = k.kept.clone();
    sse_physics::with(&physics, physics.constants(), || {
        sse_kept::with(&kept, ctx, f)
    })
}

fn runs(n: usize) -> Vec<sse_formation::pipeline::SystemRun> {
    sse_formation::scenario::solar_patch()
        .into_iter()
        .flatten()
        .take(n)
        .map(|h| sse_formation::pipeline::run(h, sse_formation::pipeline::Block::Modern))
        .collect()
}

/// What only formation knows reaches the built world through its facts: its
/// makeup, its water, when it formed and its magma ocean froze, its mantle's
/// water, its largest merger, its settled spin, and a climate that follows
/// its star from the day it formed. Before BV3 the facts carried none of
/// these, and only a second builder reading the run had them.
#[test]
fn a_grown_world_is_built_from_its_facts() {
    in_call(|| {
        let s = sse_surface::scenario::settings();
        let mut spun = 0;
        let mut n = 0;
        for run in runs(6) {
            let bodies = crate::adopt::run_bodies(&run, &s);
            let now_myr = run.history.inheritance.age_gyr * 1000.0;
            let seas = seas_today(&run);
            for (w, p) in run.worlds.iter().zip(&run.protoplanets) {
                let Some(b) = bodies.iter().find(|b| b.address == w.address) else {
                    continue;
                };
                n += 1;
                let near = |a: f64, b: f64| (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0);
                assert_eq!(b.core_mass_fraction, w.core_mass_fraction, "{}", b.label);
                assert_eq!(b.water_fraction, w.water_fraction, "{}", b.label);
                assert!(!b.water_from_density, "{}", b.label);
                assert_eq!(b.mantle_water_kg, Some(w.mantle_water_kg), "{}", b.label);
                assert_eq!(b.giant_impact_share, Some(w.giant_impact_share));
                // AG2: the sea it has today, never more than it was born with.
                assert!(near(b.oceans, seas[&w.address]), "{}", b.label);
                assert!(
                    b.oceans <= w.surface_water_oceans * (1.0 + 1e-9),
                    "{}",
                    b.label
                );
                assert!(near(b.radius_earth, w.solid_radius), "{}", b.label);
                assert!(
                    near(b.age_gyr, ((now_myr - p.formed_myr) / 1000.0).max(0.0)),
                    "{}: age {}",
                    b.label,
                    b.age_gyr
                );
                assert!(
                    near(
                        b.magma_end_myr,
                        (w.magma_ocean_end_myr - p.formed_myr).max(0.0)
                    ),
                    "{}",
                    b.label
                );
                assert_eq!(b.c_o, run.history.inheritance.c_o);
                assert_eq!(b.k40_rel, run.history.inheritance.k40_rel);
                match &b.climate {
                    sse_surface::Climate::Star {
                        formed_myr, life, ..
                    } => {
                        assert!(near(*formed_myr, p.formed_myr), "{}", b.label);
                        let own = &run.history.stars[run.host_index(&w.address)];
                        assert!(near(life.initial_mass, own.life.initial_mass));
                    }
                    c => panic!(
                        "{}: a grown world's climate follows its star, got {c:?}",
                        b.label
                    ),
                }
                if b.spin_hours.is_some() {
                    spun += 1;
                    assert_eq!(b.spin_source.as_deref(), Some("formation"), "{}", b.label);
                }
            }
        }
        assert!(n > 10, "{n} worlds");
        assert!(spun > 0, "no settled spins among {n} worlds");
    });
}

/// A grown system's stars are written as its own history has them today: a
/// lone star's light and heat are its life line's at the system's age.
#[test]
fn a_grown_systems_stars_are_written_at_its_age() {
    in_call(|| {
        let mut alone = 0;
        for run in runs(6) {
            let facts = crate::adopt::run_facts(&run);
            let fits = sse_formation::hurley::Fits::new(run.history.inheritance.z);
            let age_myr = sse_time::generated::spec_from_run(&run).age_myr;
            for star in &run.history.stars {
                let row = &facts[&star.address];
                let heat = |k: &str| crate::adopt::as_f64(&row[k]).unwrap();
                let mass = heat("body.mass") / sse_core::sheet::M_SUN;
                assert!(mass <= star.mass * 1.001, "{}: {mass}", star.address);
                if run.history.stars.len() > 1 {
                    continue;
                }
                alone += 1;
                let now = star.life.state_at(&fits, age_myr);
                let t = heat("star.effective_temperature");
                assert!((t / now.teff - 1.0).abs() < 1e-9, "{t} {}", now.teff);
            }
        }
        assert!(alone > 0, "no lone star among them");
    });
}

/// Each world's sea today by the one sum of air and seas, in Earth's oceans.
fn seas_today(
    run: &sse_formation::pipeline::SystemRun,
) -> std::collections::BTreeMap<sse_core::Address, f64> {
    let born = &run.history.inheritance;
    let fits = sse_formation::hurley::Fits::new(born.z);
    let age_s =
        sse_time::generated::spec_from_run(run).age_myr * 1.0e6 * sse_core::sheet::YR_JULIAN;
    let sea = |p, w: &sse_formation::early::WorldStart| {
        let star = &run.history.stars[run.host_index(&w.address)];
        sse_formation::early::air_now(
            p,
            w,
            (&fits, &star.life),
            [born.k40_rel, born.r_process_rel],
            sse_surface::scenario::settings().albedo_default,
            age_s,
        )
        .unwrap()
        .map_or(w.surface_water_oceans, |now| {
            now.held.sea / sse_formation::early::EARTH_OCEAN_KG
        })
    };
    let worlds = run.protoplanets.iter().zip(&run.worlds);
    worlds
        .map(|(p, w)| (w.address.clone(), sea(p, w)))
        .collect()
}

/// The envelopes of grown worlds (moved here from the surface crate, which
/// no longer builds worlds from a run).
#[test]
fn generated_worlds_get_envelopes() {
    in_call(|| {
        let s = sse_surface::scenario::settings();
        let mut seen = std::collections::BTreeMap::<String, usize>::new();
        let mut n = 0;
        for run in runs(12) {
            for b in crate::adopt::run_bodies(&run, &s) {
                let e = sse_surface::envelope(&s, &b);
                n += 1;
                *seen.entry(e.regime_now.clone()).or_default() += 1;
                assert!(!e.timeline.is_empty());
                assert!(e
                    .events
                    .iter()
                    .all(|x| !x.cause.is_empty() && x.t_gyr >= 0.0 && x.t_gyr <= b.age_gyr));
                if b.deep_envelope {
                    assert_eq!(e.regime_now, "cloud-deck");
                }
                if !b.deep_envelope
                    && b.mass_earth < 0.3
                    && b.water_fraction < 0.05
                    && e.t_surface_now_k < 1400.0
                {
                    assert!(
                        ["stagnant-lid", "small-body", "heat-pipe", "carbon-rich"]
                            .contains(&e.regime_now.as_str()),
                        "{} {} M {}",
                        b.label,
                        e.regime_now,
                        b.mass_earth
                    );
                }
            }
        }
        assert!(n > 20, "{n} worlds");
        assert!(seen.len() >= 3, "{seen:?}");
    });
}

/// A hand edit to what formation alone used to know reaches the world: a
/// grown world's core share, typed, is the core its ground is built on.
/// Before BV3 the core share came from the run, so the edit changed the
/// stored fact and nothing worked out from it.
#[test]
fn a_hand_edit_to_a_grown_worlds_makeup_reaches_it() {
    let mut k = crate::Kernel::new();
    send(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"bv3","seed":"bv3"}),
    );
    let system = "u:bv3/sys:0";
    let a = send(
        &mut k,
        serde_json::json!({"op":"adopt","formation":{"seed":"bv3-0","system":system}}),
    );
    assert!(a["events"].is_array(), "{a}");
    let sys: sse_core::Address = system.parse().unwrap();
    let worlds = |k: &mut crate::Kernel| {
        let u = k.universe().ok().unwrap();
        let s = sse_surface::scenario::settings();
        let run = crate::systems::form(crate::systems::FormArgs {
            seed: "bv3-0".into(),
            system: Some(system.into()),
            block: None,
            birth: None,
            now_gyr: None,
            envelope: None,
            inherit_pins: None,
            star_pins: None,
            pins: None,
        })
        .ok()
        .unwrap()
        .1;
        crate::adopt::worlds_at(&u.chronicle, &u.seed, &sys, None, Some(&run), &s)
            .ok()
            .unwrap()
            .bodies
    };
    let before = in_call(|| worlds(&mut k));
    let w = before.first().expect("a grown world").clone();
    let typed = if w.core_mass_fraction > 0.5 { 0.1 } else { 0.6 };
    let e = send(
        &mut k,
        serde_json::json!({"op":"set_authored","edit":{"address":w.address.to_string(),
            "field":"interior.core_mass_fraction","value":typed,"occurred_at_s":0}}),
    );
    assert_eq!(e["type"], "authored", "{e}");
    let after = in_call(|| worlds(&mut k));
    let got = after
        .iter()
        .find(|b| b.address == w.address)
        .unwrap()
        .core_mass_fraction;
    assert_eq!(
        got, typed,
        "{}: core share {} before",
        w.label, w.core_mass_fraction
    );
}
