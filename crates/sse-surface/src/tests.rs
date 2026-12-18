use crate::scenario::{fixtures, golden, settings};
use crate::sketch::{hemispheric_split, hypsometry};
use crate::*;
use sse_core::draw::Seed;

fn check_golden(name: &str, got: &serde_json::Value) {
    let path = format!("{}/../../tests/golden/{name}", env!("CARGO_MANIFEST_DIR"));
    let text = serde_json::to_string_pretty(got).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path)
        .unwrap_or_else(|_| panic!("missing {path}; run with SSE_BLESS=1"));
    assert_eq!(
        text.replace("\r\n", "\n"),
        want.replace("\r\n", "\n"),
        "golden {name} changed"
    );
}

#[test]
fn fixture_worlds_are_classed_correctly() {
    let s = settings();
    let mut wrong = vec![];
    for f in fixtures() {
        let e = envelope(&s, &f.body);
        if e.regime_now != f.expect {
            wrong.push(format!(
                "{}: got {}, want {}",
                f.body.label, e.regime_now, f.expect
            ));
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

#[test]
fn gravity_rounds_ice_sooner_than_rock() {
    // Lineweaver and Norman 2010: about 200 km for ice, 300 km for rock.
    let s = settings();
    let f = fixtures();
    let get = |n: &str| f.iter().find(|x| x.body.label == n).unwrap().body.clone();
    for (n, round) in [("Enceladus", true), ("Miranda", true), ("Vesta", false)] {
        let b = get(n);
        let r = round_ratio(&b);
        assert_eq!(r > 1.0, round, "{n}: {r:.2}");
        assert_eq!(envelope(&s, &b).regime_now == "small-body", !round, "{n}");
    }
    assert!(round_ratio(&get("Earth")) > 10.0);
}

#[test]
fn ice_shells_are_active_only_when_cracks_cross_them() {
    // Europa's shell is thin (tidal heat); Callisto's is thick and cold.
    let eu = shell_activity(102.0, 0.058);
    let ca = shell_activity(134.0, 0.0074);
    assert!(eu > 0.7 && ca < 0.01, "Europa {eu:.3}, Callisto {ca:.3}");
    assert_eq!(shell_activity(280.0, 0.1), 0.0);
    // Smooth: more heat, a thinner shell, more activity.
    assert!(shell_activity(102.0, 0.03) < shell_activity(102.0, 0.04));
}

#[test]
fn regime_changes_have_dated_causes() {
    let s = settings();
    let earth = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    let e = envelope(&s, &earth);
    // Magma ocean, then plates from the moment it solidified.
    assert_eq!(e.timeline.first().unwrap().regime, "magma-ocean");
    assert_eq!(e.events.len(), 1, "{:#?}", e.events);
    assert_eq!(e.events[0].to, "mobile-lid");
    assert!((e.events[0].t_gyr - 0.1).abs() < 1e-12);
    assert!(
        e.events[0].cause.contains("magma ocean solidified"),
        "{}",
        e.events[0].cause
    );
    // Spans tile the life without gaps.
    for w in e.timeline.windows(2) {
        assert_eq!(w[0].to_gyr, w[1].from_gyr);
    }
    assert_eq!(e.timeline.last().unwrap().to_gyr, earth.age_gyr);
    // Earth ten billion years on: radiogenic heat falls below the critical
    // flow and the plates stop, at a bisected date with the reason given.
    let mut old = earth.clone();
    old.age_gyr = 14.0;
    let e = envelope(&s, &old);
    let last = e.events.last().unwrap();
    assert_eq!(
        (last.from.as_str(), last.to.as_str()),
        ("mobile-lid", "stagnant-lid")
    );
    assert!(last.t_gyr > 8.0 && last.t_gyr < 13.0, "{}", last.t_gyr);
    assert!(last.cause.contains("critical value"), "{}", last.cause);
    for ev in &e.events {
        let rule = s.rules.iter().find(|r| r.regime == ev.to).unwrap();
        assert!(ev.cause.contains(&rule.because));
    }
}

#[test]
fn envelopes_are_pure() {
    let s = settings();
    for f in fixtures() {
        assert_eq!(envelope(&s, &f.body), envelope(&s, &f.body));
    }
}

#[test]
fn sketch_globes_are_of_their_kind() {
    let s = settings();
    let seed = Seed::from_text("sse4-surface-tests");
    let by = |name: &str| {
        let b = fixtures()
            .into_iter()
            .find(|f| f.body.label == name)
            .unwrap()
            .body;
        let e = envelope(&s, &b);
        sketch(&s, &e, &seed, SurveyState::Scanned)
    };
    let earth = by("Earth");
    let venus = by("Venus");
    let mars = by("Mars");
    let (_, _, b_earth) = hypsometry(&earth);
    let (_, sd_venus, b_venus) = hypsometry(&venus);
    let (_, sd_mars, _) = hypsometry(&mars);
    // Earth-like: two peaks (continents and ocean floor), about 30% land.
    assert!(b_earth > 5.0 / 9.0, "earth bimodality {b_earth}");
    let land = earth.liquid.iter().filter(|l| !**l).count() as f64 / earth.liquid.len() as f64;
    assert!(land > 0.15 && land < 0.5, "land {land}");
    // Venus-like: one narrow peak.
    assert!(b_venus < 5.0 / 9.0, "venus bimodality {b_venus}");
    assert!(sd_venus < sd_mars);
    // Mars-like: a hemispheric split of kilometres.
    let split = hemispheric_split(&mars);
    assert!(split > 1500.0, "mars split {split}");
    assert!(hemispheric_split(&venus) < split / 3.0);
    // Giant: no heights, albedo bands.
    let jup = by("Jupiter");
    assert!(jup.height_m.iter().all(|h| *h == 0));
    assert!(jup.albedo.iter().max() > jup.albedo.iter().min());
    // Same call, same globe; different worlds, different globes.
    assert_eq!(by("Earth"), earth);
    assert_ne!(earth.albedo, venus.albedo);
}

#[test]
fn disclosure_sharpens_the_sketch() {
    let s = settings();
    let seed = Seed::from_text("sse4-surface-tests");
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    let e = envelope(&s, &b);
    let un = sketch(&s, &e, &seed, SurveyState::Unexamined);
    let sc = sketch(&s, &e, &seed, SurveyState::Scanned);
    assert!(un.height_m.is_empty() && !un.albedo.is_empty());
    assert!(sc.height_m.len() == (sc.nlat * sc.nlon) as usize);
    assert!(sc.nlat > un.nlat);
}

#[test]
fn generated_worlds_get_envelopes() {
    let s = settings();
    let mut seen = std::collections::BTreeMap::<String, usize>::new();
    let mut n = 0;
    for h in sse_formation::scenario::solar_patch()
        .into_iter()
        .flatten()
        .take(12)
    {
        let run = sse_formation::pipeline::run(h, sse_formation::pipeline::Block::Modern);
        let bodies = bodies_of(&run, &s);
        for (b, e) in bodies.iter().zip(envelopes_of(&run, &s)) {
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
}

#[test]
fn tides_lock_close_worlds() {
    let s = settings();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    let o = Orbit {
        a_au: 1.0,
        e: 0.0,
        host_msun: 1.0,
        angles: None,
    };
    assert!(lock_time_gyr(&s.envelope_settings(), &b, &o) > 100.0);
    let close = Orbit {
        a_au: 0.05,
        ..o.clone()
    };
    assert!(lock_time_gyr(&s.envelope_settings(), &b, &close) < 1.0);
    b.orbit = Some(Orbit { e: 0.1, ..close });
    let e = envelope(&s, &b);
    assert!(e.locked);
    assert!(e.tidal_w_m2 > 0.0);
}

#[test]
fn settings_reject_bad_packs() {
    let mut v: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-surface/pack.json")).unwrap();
    v["provides"]["other"]["surface"]["rules"][0]["when"] =
        serde_json::json!({"no_such_quantity": {"min": 1}});
    let p = sse_pack::PackManifest::from_json(&v.to_string()).unwrap();
    assert!(SurfaceSettings::from_packs(&[p]).is_err());
}

#[test]
fn golden_surface() {
    check_golden("surface.json", &golden());
}

/// B1b: a companion star's light adds to the host's (fluxes add, so the
/// fourth power of the temperature does).
#[test]
fn companion_light_warms_a_world() {
    use sse_formation::hurley::Fits;
    use sse_formation::lifeline::LifeLine;
    let s = settings();
    let fits = Fits::new(0.0142);
    let sun = LifeLine::new(&fits, 1.0).unwrap();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    b.climate = Climate::Star {
        life: Box::new(sun.clone()),
        z: 0.0142,
        a_au: 1.0,
        albedo: 0.3,
        formed_myr: 50.0,
        others: vec![],
    };
    let alone = envelope(&s, &b).t_surface_now_k;
    if let Climate::Star { others, .. } = &mut b.climate {
        // An identical twin at the same orbit-averaged distance doubles the
        // flux: T rises by 2^(1/4).
        others.push(OtherLight {
            life: Box::new(sun),
            d_au: 1.0,
        });
    }
    let twin = envelope(&s, &b).t_surface_now_k;
    let r = twin / alone;
    assert!((r - m::pow(2.0, 0.25)).abs() < 1e-9, "{alone} {twin}");
}

/// HV2c: a moon's sunlight is read at its planet's distance from the star,
/// never at its own orbit round the planet (which gave our Moon 150,000
/// times Earth's sunlight).
#[test]
fn a_moon_gets_sunlight_at_its_planets_distance() {
    let s = settings();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Moon")
        .unwrap()
        .body;
    b.orbit = Some(Orbit {
        a_au: 0.002_57,
        e: 0.055,
        host_msun: 3.0e-6,
        angles: None,
    });
    b.star_au = Some(1.0);
    let e = envelope(&s, &b);
    let (c, _) = climate::conditions(&s, &b, &e, &Default::default());
    // Absolute: the Sun's constant at 1 AU, to a milliwatt per square metre.
    assert!(
        (c.flux_w_m2 - sse_core::sheet::S_SUN).abs() < 1e-3,
        "{}",
        c.flux_w_m2
    );
}

/// GH1: a giant grown by formation carries the heat left from its birth: its
/// weather reads it, and it is warmer young than old (before, every grown
/// giant read no heat of its own and the same equilibrium temperature). A
/// thin envelope on a small world holds none.
#[test]
fn grown_giants_carry_their_own_heat() {
    // In force as a kernel call puts it: outside a call there is no
    // starlight to set the giant's own heat against.
    let p = crate::starlight_tests::physics();
    sse_physics::with(&p, sse_core::constants::Constants::REAL, grown_giant_heat);
}

fn grown_giant_heat() {
    let s = settings();
    let bodies: Vec<Body> = sse_formation::scenario::solar_patch()
        .into_iter()
        .flatten()
        .take(12)
        .flat_map(|h| {
            let run = sse_formation::pipeline::run(h, sse_formation::pipeline::Block::Modern);
            bodies_of(&run, &s)
        })
        .collect();
    // A small world keeping a thin envelope has no giant's heat.
    let small = bodies
        .iter()
        .find(|b| b.deep_envelope && b.mass_earth < 5.0)
        .expect("a small world with a thin envelope");
    assert_eq!(crate::giant_field::own_heat_w_m2(small, small.age_gyr), 0.0);
    // A grown world, grown on into Jupiter's mass and radius.
    let mut b = bodies.last().expect("a world").clone();
    b.deep_envelope = true;
    b.mass_earth = 317.8;
    b.radius_earth = 11.21;
    b.age_gyr = 4.57;
    let q = crate::giant_field::own_heat_w_m2(&b, b.age_gyr);
    // Burrows et al. 2001 eq. 1 gives Jupiter about a fifth of its measured
    // 5.4 W/m² (fudge register): between 0.5 and 2.
    assert!(q > 0.5 && q < 2.0, "{q}");
    let young = crate::giant_field::own_heat_w_m2(&b, 0.01);
    let want = sse_core::math::pow(b.age_gyr / 0.01, 1.3);
    assert!((young / q / want - 1.0).abs() < 1e-9, "{young} {q}");
    let e = envelope(&s, &b);
    let (c, said) = crate::climate::conditions(&s, &b, &e, &Default::default());
    assert_eq!(c.internal_flux_w_m2, q);
    assert!(said.iter().any(|x| x.contains("own heat")), "{said:?}");
    let now = t_surface_at(&s, &b, b.age_gyr);
    let then = t_surface_at(&s, &b, 0.01);
    assert!(then > now + 100.0, "{then} K at 10 Myr, {now} K now");
    let mut cold = b.clone();
    cold.deep_envelope = false;
    assert!(
        now > t_surface_at(&s, &cold, cold.age_gyr),
        "own heat warms it today too"
    );
}

/// Re-roll fault F5: starlight is known outside a physics call too (the
/// shipped sheet's L_sun), so a giant's own heat adds to its starlight
/// instead of the glow falling back to the warmer of the two.
#[test]
fn starlight_is_known_outside_a_physics_call() {
    let s = settings();
    let mut b = sse_formation::scenario::solar_patch()
        .into_iter()
        .flatten()
        .take(12)
        .flat_map(|h| {
            let run = sse_formation::pipeline::run(h, sse_formation::pipeline::Block::Modern);
            bodies_of(&run, &s)
        })
        .last()
        .expect("a world");
    assert!(
        sse_physics::now().is_none(),
        "this test runs outside a call"
    );
    let light = crate::starlight::starlight_w_m2(&b, b.age_gyr).expect("starlight known");
    assert!(light > 0.0, "{light}");
    // Grown on into a Jupiter: its own heat and its starlight add as
    // fluxes, so it glows warmer than either alone gives.
    b.deep_envelope = true;
    b.mass_earth = 317.8;
    b.radius_earth = 11.21;
    let g = crate::giant_field::glow_k;
    let both = g(&b, 0.3, b.age_gyr, true).expect("glows");
    let lit = g(&b, 0.3, b.age_gyr, false).expect("starlight alone glows");
    assert!(both > lit, "{both} K with own heat, {lit} K without");
}
