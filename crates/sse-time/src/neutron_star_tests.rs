use crate::neutron_star::*;
use sse_core::draw::Seed;

fn input(ages: &[f64], address: &str) -> NeutronStarIn {
    NeutronStarIn {
        mass_msun: 15.0,
        z: 0.0142,
        ages_myr: ages.to_vec(),
        address: address.into(),
        glitches: None,
        bursts: None,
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
    // Size: about 1.7e38 kg m2 at 1.4 solar masses and 12.4 km (Lattimer and
    // Schutz 2005); the remnant rule gives this star its own mass, so the
    // moment is set against that mass's: I/(M R^2) of 0.3 to 0.5 for real
    // neutron stars (their fig. 1), and the 1.4 figure scaled by mass.
    let msun = 1.989e30;
    let shape = r.moment_of_inertia / (r.mass_msun * msun * r.radius_m * r.radius_m);
    assert!(shape > 0.3 && shape < 0.5, "{shape}");
    let scaled = r.moment_of_inertia * 1.4 / r.mass_msun;
    assert!(
        scaled > 1.2e38 && scaled < 2.2e38,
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
    // The mean birth field of the whole population: ordinary and magnetar
    // births in their shares (the old target left the magnetars out, a 0.19
    // dex miss it passed by luck; found at the draw change, 6 Dec 2026).
    let mean = logs / n as f64;
    let want =
        (1.0 - s.magnetar_share) * s.log_field_t[0] + s.magnetar_share * s.magnetar_log_field_t[0];
    assert!((mean - want).abs() < 0.15, "{mean} against {want}");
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

/// A population claim (narrowed with Alex's yes, 7 Dec 2026): birth spins
/// and fields are drawn, so a quarter of 20-kyr pulsars expect fewer than
/// five glitches in 300 years (100 of 400 in a sweep). Every pulsar's count
/// follows its own rate; most young ones glitch often; old ones almost never
/// (400 of 400 expect under half a glitch in 300 years at 100 Myr).
#[test]
fn young_pulsars_glitch_and_old_ones_almost_never() {
    let b = born();
    let mut often = 0;
    let stars = 40;
    for i in 0..stars {
        let at = format!("u:ns/sys:{i}/star:0");
        let young = with_glitches(b + 0.02, 300.0, &at);
        let w = young.glitches.as_ref().unwrap();
        let n = w.glitches.len() as f64;
        let expected = w.rate_per_yr * 300.0;
        often += usize::from(expected > 5.0);
        // Within five Poisson spreads of the expectation (the rate falls a
        // little across the window).
        assert!(
            (n - expected).abs() < 5.0 * expected.sqrt() + 1.0,
            "{at}: {n} {expected}"
        );
        for g in &w.glitches {
            assert!(g.step > 1e-8 && g.step < 1e-4, "{}", g.step);
            assert!(g.at_myr >= b + 0.02 && g.at_myr <= b + 0.02 + 300e-6 + 1e-9);
        }
        assert!(w.glitches.windows(2).all(|x| x[0].at <= x[1].at));
        let old = with_glitches(b + 100.0, 300.0, &at);
        let w = old.glitches.as_ref().unwrap();
        assert!(w.rate_per_yr * 300.0 < 0.5, "{at}: {}", w.rate_per_yr);
    }
    assert!(
        often * 2 >= stars,
        "{often} of {stars} young pulsars glitch often"
    );
}

#[test]
fn a_glitch_keeps_its_date_whatever_window_is_asked() {
    // The first star with a glitch in the short window: about one young
    // pulsar in five has none in 50 years (83 of 400 in a sweep).
    let b = born();
    let (l, s) = (0..40)
        .map(|n| {
            let at = format!("u:ns/sys:{n}/star:0");
            let long = with_glitches(b + 0.02, 500.0, &at);
            let short = with_glitches(b + 0.02 + 100e-6, 50.0, &at);
            (
                long.glitches.unwrap().glitches,
                short.glitches.unwrap().glitches,
            )
        })
        .find(|(_, s)| !s.is_empty())
        .expect("a young pulsar with a glitch in 50 years");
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

/// The first address among a few hundred whose star is born a magnetar.
fn magnetar_address() -> String {
    let b = born();
    (0..400)
        .map(|i| format!("u:ns/sys:{i}/star:0"))
        .find(|a| {
            read(
                &input(&[b + 0.001], a),
                &Seed::from_text("sse4"),
                &NeutronStarSettings::default(),
            )
            .unwrap()
            .magnetar_birth
        })
        .expect("a tenth are born magnetars")
}

#[test]
fn about_a_tenth_are_born_magnetars() {
    let b = born();
    let n = (0..400)
        .filter(|i| {
            read(
                &input(&[b + 0.001], &format!("u:ns/sys:{i}/star:0")),
                &Seed::from_text("sse4"),
                &NeutronStarSettings::default(),
            )
            .unwrap()
            .magnetar_birth
        })
        .count();
    assert!((20..70).contains(&n), "{n} of 400");
}

#[test]
fn a_magnetars_field_is_mostly_gone_in_a_million_years() {
    // Absolute, on the block: a 1e15 G field falls to within a factor of 3
    // of the 1e13 G the deep currents keep by a million years; a usual
    // pulsar's field does not change.
    let yr = sse_core::quantity::consts::JULIAN_YEAR;
    let b = sse_physics::run("sse.remnant.field_decay", &[1e11, 1e6 * yr]).unwrap();
    assert!(b[0] > 1e9 && b[0] < 3e9, "{}", b[0]);
    let early = sse_physics::run("sse.remnant.field_decay", &[1e11, 1e3 * yr]).unwrap();
    assert!(early[0] > 0.8e11, "{}", early[0]);
    let usual = sse_physics::run("sse.remnant.field_decay", &[4.5e8, 1e8 * yr]).unwrap();
    assert_eq!(usual[0], 4.5e8);
    assert_eq!(usual[1], 0.0);
    // The field-weighted age is the age when the field is held.
    assert!((usual[2] / (1e8 * yr) - 1.0).abs() < 1e-12);
}

#[test]
fn a_magnetar_turns_slowly_and_loses_its_label_as_its_field_fades() {
    let b = born();
    let a = magnetar_address();
    let r = read(
        &input(&[b + 0.01, b + 0.1, b + 10.0], &a),
        &Seed::from_text("sse4"),
        &NeutronStarSettings::default(),
    )
    .unwrap();
    let young = &r.rows[0];
    assert_eq!(young.state, "magnetar");
    // Magnetars turn once in 2 to 12 seconds (here 1 to 30 s for the spread).
    assert!(
        young.period_s > 1.0 && young.period_s < 30.0,
        "{}",
        young.period_s
    );
    assert!(r.rows[2].field_t < young.field_t / 10.0);
    assert_ne!(r.rows[2].state, "magnetar");
    // Braking with a fading field: P Pdot falls as the field squared.
    let k = |x: &NeutronStarRow| x.period_s * x.period_derivative / (x.field_t * x.field_t);
    assert!((k(&r.rows[0]) / k(&r.rows[2]) - 1.0).abs() < 1e-9);
}

fn with_bursts(a: &str, age: f64, years: f64, min_j: f64) -> Result<NeutronStarRead, String> {
    let mut i = input(&[age], a);
    i.bursts = Some(BurstWindowIn {
        from_myr: age,
        years,
        min_energy_j: min_j,
    });
    read(
        &i,
        &Seed::from_text("sse4"),
        &NeutronStarSettings::default(),
    )
}

/// A population claim (narrowed with Alex's yes, 7 Dec 2026): the birth
/// field is drawn, so the burst rate spans about three decades from one
/// magnetar to the next and the busiest ask past the 2,000-burst limit (5
/// of 40 in a sweep). Each magnetar keeps its own books; the population
/// sits in the observed bands.
#[test]
fn a_young_magnetar_bursts_and_now_and_then_flares() {
    let b = born();
    let mags: Vec<String> = (0..400)
        .map(|i| format!("u:ns/sys:{i}/star:0"))
        .filter(|a| {
            read(
                &input(&[b + 0.001], a),
                &Seed::from_text("sse4"),
                &NeutronStarSettings::default(),
            )
            .unwrap()
            .magnetar_birth
        })
        .take(16)
        .collect();
    assert_eq!(mags.len(), 16, "a tenth are born magnetars");
    let (mut power, mut flares, mut all, mut big_all, mut refused) = (vec![], vec![], 0.0, 0.0, 0);
    for a in &mags {
        let Ok(r) = with_bursts(a, b + 0.002, 1000.0, 1e34) else {
            // Too busy for the window: refused with the way out, not cut.
            let e = with_bursts(a, b + 0.002, 1000.0, 1e34).unwrap_err();
            assert!(format!("{e:?}").contains("at most"), "{e:?}");
            refused += 1;
            continue;
        };
        let w = r.bursts.unwrap();
        power.push(w.field_power_w);
        flares.push(w.giant_flares_per_yr);
        let n = w.bursts.len() as f64;
        let expected = w.rate_per_yr * 1000.0;
        assert!(
            (n - expected).abs() < 5.0 * expected.sqrt() + 2.0,
            "{a}: {n} {expected}"
        );
        all += n;
        big_all += w.bursts.iter().filter(|x| x.energy_j >= 1e35).count() as f64;
        assert!(w
            .bursts
            .iter()
            .all(|x| (x.kind == "giant flare") == (x.energy_j >= 1e37)));
        // The rate falls as the field fades.
        let later = with_bursts(a, b + 0.5, 1000.0, 1e34)
            .unwrap()
            .bursts
            .unwrap();
        assert!(later.rate_per_yr < w.rate_per_yr / 3.0, "{a}");
        // The same bursts whatever window or lowest energy is asked.
        let part = with_bursts(a, b + 0.002, 300.0, 1e35)
            .unwrap()
            .bursts
            .unwrap();
        for x in &part.bursts {
            assert!(w.bursts.contains(x), "{x:?}");
        }
    }
    assert!(refused * 4 <= mags.len(), "{refused} refused");
    let median = |v: &mut Vec<f64>| {
        v.sort_by(f64::total_cmp);
        v[v.len() / 2]
    };
    // The decaying field glows at 1e26 to 1e30 W (1e33 to 1e37 erg/s).
    assert!(power.iter().all(|p| *p > 1e26 && *p < 1e30), "{power:?}");
    // Giant flares about once in a few hundred to ten thousand years.
    let gf = median(&mut flares);
    assert!(gf > 1e-4 && gf < 1e-2, "{gf}");
    // Ten times the energy, about a fifth as often (slope 0.66).
    assert!(all > 200.0, "{all}");
    assert!(
        big_all < all / 2.0 && big_all > all / 15.0,
        "{big_all} {all}"
    );
}

#[test]
fn a_usual_pulsar_gives_no_bursts_and_too_many_are_refused() {
    let b = born();
    // A star not born a magnetar with a usual field: nothing decays.
    let usual = (0..50)
        .map(|i| format!("u:ns/sys:{i}/star:0"))
        .find_map(|a| {
            let r = with_bursts(&a, b + 0.01, 100.0, 1e30).unwrap();
            (!r.magnetar_birth && r.field_t < 1e9).then_some(r)
        })
        .unwrap();
    let w = usual.bursts.unwrap();
    assert!(w.bursts.is_empty());
    assert_eq!(w.field_power_w, 0.0);
    let a = magnetar_address();
    assert!(with_bursts(&a, b + 0.002, 1000.0, 1e29).is_err());
    assert!(with_bursts(&a, b + 0.002, 0.0, 1e35).is_err());
    assert!(with_bursts(&a, b + 0.002, 10.0, 0.0).is_err());
}
