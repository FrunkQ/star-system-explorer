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

/// One rule for "keeps one face": a known turn that is the orbit's is locked,
/// one held in a resonance is not, and any other leaves it to the tides.
#[test]
fn a_known_turn_speaks_where_it_is_the_orbits_or_held_by_it() {
    let s = settings();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Mercury")
        .unwrap()
        .body;
    let orbit = |a_au: f64, e: f64| Orbit {
        a_au,
        e,
        host_msun: 1.0,
        angles: None,
    };
    let locked = |b: &Body| envelope(&s, b).locked;
    b.locked = None;
    b.orbit = Some(orbit(0.387098, 0.205630));
    b.spin_hours = Some(1407.6);
    assert!(
        lock_time_gyr(&s.envelope_settings(), &b, b.orbit.as_ref().unwrap()) < b.age_gyr,
        "the tides have had time, or this proves nothing"
    );
    assert!(!locked(&b), "Mercury turns three times in two orbits");
    b.spin_hours = Some(-1407.6);
    assert!(!locked(&b));
    // Nothing holds three turns in two on a round orbit.
    b.spin_hours = Some(1407.6);
    b.orbit = Some(orbit(0.387098, 0.0));
    assert!(locked(&b));
    // Born turning in five hours, or moved in from further out: the day in
    // the record is older than the orbit, and the tides have stopped it.
    b.orbit = Some(orbit(0.387098, 0.205630));
    b.spin_hours = Some(5.0);
    assert!(locked(&b));
    // Set by hand, it is the day, and the tides' own time is said beside it.
    b.spin_held = true;
    let held = envelope(&s, &b);
    assert!(!held.locked);
    let tides = lock_time_gyr(&s.envelope_settings(), &b, b.orbit.as_ref().unwrap());
    assert!((held.held_from_lock_s.unwrap() / GYR_S / tides - 1.0).abs() < 1e-12);
    let (days, _) = starlight::period_days(0.387098, 1.0, b.mass_earth);
    b.spin_hours = Some(days * 24.0);
    assert!(locked(&b), "set to once an orbit");
    b.spin_held = false;
    b.spin_hours = Some(5.0);
    assert_eq!(envelope(&s, &b).held_from_lock_s, None);
    b.spin_hours = None;
    assert!(locked(&b));
    // Turning once an orbit is locked, however slow the tides are.
    b.orbit = Some(orbit(5.0, 0.0));
    let (days, _) = starlight::period_days(5.0, 1.0, b.mass_earth);
    b.spin_hours = Some(5.0);
    assert!(!locked(&b));
    b.spin_hours = Some(days * 24.0);
    assert!(locked(&b));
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
        brightness: 1.0,
        others: vec![],
    };
    let alone = envelope(&s, &b).t_surface_now_k;
    if let Climate::Star { others, .. } = &mut b.climate {
        // An identical twin at the same orbit-averaged distance doubles the
        // flux: T rises by 2^(1/4).
        others.push(OtherLight {
            star: String::new(),
            life: Box::new(sun),
            d_au: 1.0,
            brightness: 1.0,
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

/// A moon locked to its planet has days and nights a month long, however its
/// address is written (a catalogue's moon is `body:301`); the same world
/// locked on its own orbit round the star has one endless day.
/// A locked moon's day is its month, worked out from both masses: the Moon's
/// is 655.7 h, and leaving its own mass out of it gives 659.
#[test]
fn a_locked_moons_day_counts_its_own_mass() {
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Moon")
        .unwrap()
        .body;
    b.locked = Some(true);
    b.spin_hours = None;
    b.orbit = Some(Orbit {
        a_au: 0.002_57,
        e: 0.055,
        host_msun: 3.003e-6,
        angles: None,
    });
    let mut e = envelope(&settings(), &b);
    let day = crate::survey::day_hours(&e, &b, None).unwrap();
    assert!((day - 655.7).abs() < 1.5, "{day} h");
    // A day it is told wins, and one that is not locked has none to give.
    assert_eq!(crate::survey::day_hours(&e, &b, Some(20.0)), Some(20.0));
    e.locked = false;
    assert_eq!(crate::survey::day_hours(&e, &b, None), None);
}

#[test]
fn a_locked_moon_still_turns_to_its_star() {
    let s = settings();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Moon")
        .unwrap()
        .body;
    b.address = "u:sol/sys:0/body:301".parse().unwrap();
    b.locked = Some(true);
    b.orbit = Some(Orbit {
        a_au: 0.002_57,
        e: 0.055,
        host_msun: 3.0e-6,
        angles: None,
    });
    b.star_au = Some(1.0);
    let e = envelope(&s, &b);
    let (c, _) = climate::conditions(&s, &b, &e, &Default::default());
    // Absolute: the Moon's synodic month, 29.5 days (708.7 h).
    assert!(!c.star_locked);
    let day_h = c.solar_day_hours();
    assert!((day_h - 708.7).abs() < 15.0, "{day_h} h");
    // Round the star itself, one face is always lit.
    b.star_au = None;
    b.orbit = Some(Orbit {
        a_au: 0.05,
        e: 0.0,
        host_msun: 0.1,
        angles: None,
    });
    let e = envelope(&s, &b);
    let (c, _) = climate::conditions(&s, &b, &e, &Default::default());
    assert!(c.star_locked && c.solar_day_hours().is_infinite());
}

/// A sea freezes from its poles, not all at once when the world's mean passes its freezing point (271 K for Earth's
/// sea): Earth's air cooled from 273 K to 268 K keeps its sea and most of its rain, for its equator is still well above
/// freezing. Judged by the mean alone the sea, and every drop of rain, went at once. Frozen from pole to pole at 215 K,
/// it has none.
#[test]
fn a_cooling_world_keeps_its_sea_until_it_freezes_over() {
    let s = settings();
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    let at = |t: f64| {
        let mut e = envelope(&s, &b);
        e.t_surface_now_k = t;
        let (c, _) = climate::conditions(&s, &b, &e, &Default::default());
        let w = climate::world_climate(&s, &b, &e, &Default::default(), 0.0);
        let p = &w.climate.precip_m_yr;
        let rain = p.iter().sum::<f64>() / p.len() as f64;
        let warmest = w.climate.t_k.iter().copied().fold(0.0, f64::max);
        (c.liquid, c.ocean_fraction, rain, warmest)
    };
    let (warm, cool, ice) = (at(273.0), at(268.0), at(215.0));
    assert_eq!(cool.0.as_deref(), Some("water"));
    assert_eq!(cool.1, warm.1);
    assert!(cool.3 > 275.0, "the equator at {} K", cool.3);
    // Absolute: a tenth of a metre a year at least; and no more than half lost in 5 K.
    assert!(cool.2 > 0.1 && cool.2 > 0.5 * warm.2, "{cool:?} {warm:?}");
    assert_eq!(ice.0, None, "{ice:?}");
    assert_eq!(ice.1, 0.0);
}

/// A world frozen all over stays frozen. Earth under ice (Bond albedo 0.6) with its air's warming kept has a mean of
/// about 250 K, and no band above freezing: it is given no sea, now or later, whatever a sea would have done for its
/// equator. Cooling further never brings one back, and the ice's own balance decides: at the mean where the sea goes,
/// the frozen world's warmest band is at the freezing point, to within the step.
#[test]
fn a_world_frozen_all_over_stays_frozen() {
    let s = settings();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    let freeze = climate::sea_of(&s, &b).unwrap().freeze_k;
    let at = |b: &Body, t: f64| {
        let mut e = envelope(&s, b);
        e.t_surface_now_k = t;
        climate::conditions(&s, b, &e, &Default::default()).0
    };
    // One line between sea and ice as the mean falls, and it is not crossed back.
    let wet: Vec<bool> = (210..=280)
        .map(|mean_k| at(&b, mean_k as f64).liquid.is_some())
        .collect();
    assert_eq!(wet.windows(2).filter(|w| w[0] != w[1]).count(), 1);
    let first = 210.0 + wet.iter().position(|w| *w).unwrap() as f64;
    assert!((255.0..268.0).contains(&first), "sea from {first} K");
    let warmest = |t: f64| {
        let c = sse_climate::Conditions {
            liquid: None,
            ..at(&b, t)
        };
        let k = sse_climate::orbit(&s.climate, &c, 0.0).t_k;
        k.iter().copied().fold(0.0, f64::max)
    };
    let (below, above) = (warmest(first - 1.0), warmest(first));
    assert!(
        below < freeze + 1.0 && above > freeze - 1.0,
        "{below} {above} {freeze}"
    );
    // Under its own ice, at every age asked.
    b.bond_albedo = Some(0.6);
    for age in [1.0, 4.5, 4.6, 5.5] {
        b.age_gyr = age;
        let c = at(&b, 250.0);
        assert_eq!((c.liquid, c.ocean_fraction), (None, 0.0), "at {age} Gyr");
    }
}

/// A world of three Earth masses keeping a thin envelope, under an ageing
/// Sun from the day it formed, as the kernel's one builder hands a grown world
/// over (Earth's fixture with a star's climate).
fn thin_envelope_world() -> Body {
    use sse_formation::hurley::Fits;
    use sse_formation::lifeline::LifeLine;
    let fits = Fits::new(0.0142);
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    b.climate = Climate::Star {
        life: Box::new(LifeLine::new(&fits, 1.0).unwrap()),
        z: 0.0142,
        a_au: 1.0,
        albedo: 0.3,
        formed_myr: 30.0,
        brightness: 1.0,
        others: vec![],
    };
    b.deep_envelope = true;
    b.mass_earth = 3.0;
    b.radius_earth = 1.4;
    b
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
    let small = thin_envelope_world();
    // A small world keeping a thin envelope has no giant's heat.
    assert_eq!(
        crate::giant_field::own_heat_w_m2(&small, small.age_gyr),
        0.0
    );
    // A world under its ageing star, grown on into Jupiter's mass and radius.
    let mut b = small.clone();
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
    let mut b = thin_envelope_world();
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

/// RN1 beside FE3d: on a world cooled until most of its sea is ice, the open belt still waters its land. As much falls
/// as rises, inland ground keeps over half its band's rain, and no share is lost to the solver.
#[test]
fn a_half_frozen_sea_still_waters_its_land() {
    let s = settings();
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Earth")
        .unwrap()
        .body;
    let g = crate::plates::Grid::new(24);
    // Two wide continents from pole to pole.
    let land: Vec<bool> = g.dirs.iter().map(|d| d[0] * d[1] > 0.2).collect();
    let height: Vec<f64> = land
        .iter()
        .map(|l| if *l { 400.0 } else { -3000.0 })
        .collect();
    for t in [272.0, 268.0] {
        let mut e = envelope(&s, &b);
        e.t_surface_now_k = t;
        let w = climate::world_climate(&s, &b, &e, &Default::default(), 0.0);
        let year = &w.climate.annual;
        let (rain, rise) = (
            w.climate.mean_of(&year.precip),
            w.climate.mean_of(&year.evap),
        );
        assert!(
            rain > 0.0 && (rain / rise - 1.0).abs() < 1e-6,
            "{t} K: {rain} {rise}"
        );
        let share = crate::rain::on_cells(&s, &w, e.reference_radius_m, &g, &height, &land);
        assert!(share.iter().all(|x| x.is_finite() && *x >= 0.0), "{t} K");
        let on_land: Vec<f64> = share
            .iter()
            .zip(&land)
            .filter(|x| *x.1)
            .map(|x| *x.0)
            .collect();
        let mean = on_land.iter().sum::<f64>() / on_land.len() as f64;
        assert!(
            mean > 0.5 && mean < 1.2,
            "{t} K: land gets {mean} of its bands' rain"
        );
    }
}
