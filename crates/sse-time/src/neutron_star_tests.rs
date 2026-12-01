use crate::neutron_star::*;
use sse_core::draw::Seed;

fn input(ages: &[f64], address: &str) -> NeutronStarIn {
    NeutronStarIn {
        mass_msun: 15.0,
        z: 0.0142,
        ages_myr: ages.to_vec(),
        address: address.into(),
        glitches: None,
    }
}

fn born() -> f64 {
    read(
        &input(&[1e4], "u:ns/sys:0/star:0"),
        &Seed::from_text("sse4"),
        &NeutronStarSettings::default(),
    )
    .unwrap()
    .born_myr
}

#[test]
fn shipped_pack_matches_the_defaults() {
    if std::env::var("SSE_PRINT_NS").is_ok() {
        println!(
            "{}",
            serde_json::to_string_pretty(&NeutronStarSettings::default()).unwrap()
        );
    }
    assert_eq!(
        crate::scenario::settings().neutron_star,
        NeutronStarSettings::default()
    );
}

#[test]
fn a_pulsar_slows_and_its_age_reads_true_once_old() {
    let s = NeutronStarSettings::default();
    let b = born();
    let r = read(
        &input(&[b + 0.001, b + 1.0, b + 100.0], "u:ns/sys:1/star:0"),
        &Seed::from_text("sse4"),
        &s,
    )
    .unwrap();
    // Size: about 1.7e38 kg m2 at 1.4 solar masses and 12.4 km (Lattimer and Schutz 2005).
    assert!(
        r.moment_of_inertia > 1.2e38 && r.moment_of_inertia < 2.2e38,
        "{}",
        r.moment_of_inertia
    );
    let p: Vec<f64> = r.rows.iter().map(|x| x.period_s).collect();
    assert!(p[0] < p[1] && p[1] < p[2], "{p:?}");
    let pd: Vec<f64> = r.rows.iter().map(|x| x.period_derivative).collect();
    assert!(pd[0] > pd[2]);
    // Constant field: P Pdot is the same at every age (absolute).
    let k0 = p[0] * pd[0];
    for x in &r.rows {
        assert!((x.period_s * x.period_derivative / k0 - 1.0).abs() < 1e-9);
    }
    // Once the period has grown far past its birth value, P / 2 Pdot is the true age.
    let old = &r.rows[2];
    if old.period_s > 10.0 * r.birth_period_s {
        assert!(
            (old.characteristic_age_myr / old.since_birth_myr - 1.0).abs() < 0.05,
            "{old:?}"
        );
    }
    // The usual inferred field, 3.2e19 sqrt(P Pdot) gauss for a 10 km, 1e45 g cm2
    // star, comes back within a factor of 2 of the field it was given.
    let inferred_t = 3.2e15 * sse_core::math::sqrt(k0);
    assert!(
        inferred_t / r.field_t > 0.5 && inferred_t / r.field_t < 2.0,
        "{inferred_t} {}",
        r.field_t
    );
    // Spin-down power is 4 pi^2 I Pdot / P^3.
    let x = &r.rows[0];
    let e =
        4.0 * sse_core::math::PI * sse_core::math::PI * r.moment_of_inertia * x.period_derivative
            / (x.period_s * x.period_s * x.period_s);
    assert!((x.spin_down_w / e - 1.0).abs() < 1e-9);
}

#[test]
fn most_are_pulsars_young_and_dead_old() {
    let s = NeutronStarSettings::default();
    let b = born();
    let (mut young, mut old, n) = (0, 0, 200);
    let mut logs = 0.0;
    for i in 0..n {
        let r = read(
            &input(&[b + 0.1, b + 1000.0], &format!("u:ns/sys:{i}/star:0")),
            &Seed::from_text("sse4"),
            &s,
        )
        .unwrap();
        assert!(r.birth_period_s >= s.shortest_birth_period_s);
        logs += sse_core::math::log10(r.field_t);
        if r.rows[0].state == "radio pulsar" {
            young += 1;
        }
        if r.rows[1].state == "radio pulsar" {
            old += 1;
        }
    }
    assert!(young > n * 8 / 10, "{young}");
    assert!(old < n / 10, "{old}");
    let mean = logs / n as f64;
    assert!((mean - s.log_field_t[0]).abs() < 0.15, "{mean}");
}

#[test]
fn it_refuses_what_is_not_a_neutron_star() {
    let s = NeutronStarSettings::default();
    let seed = Seed::from_text("sse4");
    let mut i = input(&[1e4], "u:ns/sys:0/star:0");
    i.mass_msun = 2.0;
    assert!(read(&i, &seed, &s).is_err());
    assert!(read(&input(&[1.0], "u:ns/sys:0/star:0"), &seed, &s).is_err());
}

fn with_glitches(age: f64, years: f64, address: &str) -> NeutronStarRead {
    let mut i = input(&[age], address);
    i.glitches = Some(GlitchWindowIn {
        from_myr: age,
        years,
    });
    read(
        &i,
        &Seed::from_text("sse4"),
        &NeutronStarSettings::default(),
    )
    .unwrap()
}

#[test]
fn a_vela_like_pulsar_glitches_every_few_years() {
    // Absolute: Vela (P 89.3 ms, Pdot 1.25e-13) glitches about every three
    // years with jumps near two parts in a million.
    let g = sse_physics::run("sse.pulsar.glitch", &[0.0893, 1.25e-13, -6.0, 0.5]).unwrap();
    let every_yr = 1.0 / (g[0] * sse_core::quantity::consts::JULIAN_YEAR);
    assert!((2.0..5.0).contains(&every_yr), "{every_yr}");
    assert!(g[1] > 1e-6 && g[1] < 3e-6, "{}", g[1]);
}

#[test]
fn young_pulsars_glitch_and_old_ones_almost_never() {
    let b = born();
    let young = with_glitches(b + 0.02, 300.0, "u:ns/sys:1/star:0");
    let w = young.glitches.as_ref().unwrap();
    let n = w.glitches.len() as f64;
    let expected = w.rate_per_yr * 300.0;
    assert!(expected > 5.0, "{expected}");
    // Within five Poisson spreads of the expectation (the rate falls a
    // little across the window).
    assert!(
        (n - expected).abs() < 5.0 * expected.sqrt() + 1.0,
        "{n} {expected}"
    );
    for g in &w.glitches {
        assert!(g.step > 1e-8 && g.step < 1e-4, "{}", g.step);
        assert!(g.at_myr >= b + 0.02 && g.at_myr <= b + 0.02 + 300e-6 + 1e-9);
    }
    assert!(w.glitches.windows(2).all(|x| x[0].at <= x[1].at));
    let old = with_glitches(b + 100.0, 300.0, "u:ns/sys:1/star:0");
    let w = old.glitches.as_ref().unwrap();
    assert!(w.rate_per_yr * 300.0 < 0.5, "{}", w.rate_per_yr);
}

#[test]
fn a_glitch_keeps_its_date_whatever_window_is_asked() {
    let b = born();
    let long = with_glitches(b + 0.02, 500.0, "u:ns/sys:2/star:0");
    let short = with_glitches(b + 0.02 + 100e-6, 50.0, "u:ns/sys:2/star:0");
    let (l, s) = (
        long.glitches.unwrap().glitches,
        short.glitches.unwrap().glitches,
    );
    assert!(!s.is_empty());
    for g in &s {
        assert!(l.contains(g), "{g:?}");
    }
    let lo = s[0].at;
    let inside: Vec<_> = l
        .iter()
        .filter(|g| g.at >= lo && g.at <= s[s.len() - 1].at)
        .collect();
    assert_eq!(inside.len(), s.len());
}

#[test]
fn a_glitch_window_must_be_sensible() {
    let b = born();
    let mut i = input(&[b + 1.0], "u:ns/sys:0/star:0");
    let seed = Seed::from_text("sse4");
    let s = NeutronStarSettings::default();
    for (from, years) in [(b + 1.0, 0.0), (b + 1.0, 2000.0), (b - 1.0, 10.0)] {
        i.glitches = Some(GlitchWindowIn {
            from_myr: from,
            years,
        });
        assert!(read(&i, &seed, &s).is_err(), "{from} {years}");
    }
}
