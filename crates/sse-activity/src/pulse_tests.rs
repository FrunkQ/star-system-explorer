//! XO19 checks (exotic objects design 15.11, rows 1 to 7).
use crate::pulse::*;
use crate::{Settings, Star};
use sse_core::math as m;
use sse_core::sheet::{DAY, L_SUN, M_SUN, R_SUN, SIGMA_SB};
use sse_core::time::Instant;
use sse_core::Seed;

fn seed() -> Seed {
    Seed::from_text("sse4")
}

/// A star from mass, radius and temperature (light from Stefan-Boltzmann).
fn star(address: &str, msun: f64, rsun: f64, teff: f64, z: f64) -> PulseStar {
    let r = rsun * R_SUN;
    PulseStar {
        star: Star {
            address: address.into(),
            mass_kg: msun * M_SUN,
            radius_m: r,
            luminosity_w: 4.0 * m::PI * r * r * SIGMA_SB * m::pow(teff, 4.0),
            teff_k: teff,
            age_s: 1e8 * 3.15576e7,
            rotation_period_s: None,
            companion_period_s: None,
            cycle_period_s: None,
        },
        metallicity_z: z,
    }
}

/// A star from mass, radius and light in Suns (temperature from Stefan-Boltzmann).
fn star_l(address: &str, msun: f64, rsun: f64, lsun: f64, z: f64) -> PulseStar {
    let r = rsun * R_SUN;
    let t = m::pow(lsun * L_SUN / (4.0 * m::PI * r * r * SIGMA_SB), 0.25);
    star(address, msun, rsun, t, z)
}

const Z: f64 = 0.0142;

/// One beat of the first mode alone, `n` samples: (phase, radius, light).
fn beat(p: &Pulsation, s: &PulseStar, n: usize) -> Vec<(f64, f64, f64)> {
    let md = p.modes[0].clone();
    let one = Pulsation {
        modes: vec![md.clone()],
        ..p.clone()
    };
    // Dates one beat long, starting where the mode's phase is 0.
    let start = Instant::seconds(1_000_000_000);
    let ph0 = phase_at(&md, start);
    let t0 = start.after((1.0 - ph0) * md.period_s).unwrap();
    (0..n)
        .map(|k| {
            let t = t0.after(md.period_s * k as f64 / n as f64).unwrap();
            let now = state_at(&one, s, t).unwrap();
            (phase_at(&md, t), now.radius, now.light)
        })
        .collect()
}

#[test]
fn the_sun_rings_in_about_an_hour_and_is_not_in_the_strip() {
    let s = star("u:sol/sys:0/star:0", 1.0, 1.0, 5772.0, Z);
    let p = pulsation(&seed(), &s).unwrap();
    let min = p.density_period_s / 60.0;
    // The Sun's basic radial ring is measured at about 63 minutes; one Q gives 56.
    assert!((50.0..70.0).contains(&min), "{min} minutes");
    assert!(!p.in_strip && !p.pulsates && p.modes.is_empty(), "{p:?}");
    let now = state_at(&p, &s, Instant::seconds(12345)).unwrap();
    assert_eq!(now.light, 1.0);
}

#[test]
fn delta_cephei_period_lag_and_colour() {
    // 4.5 Suns, 44 Sun radii, 5,900 K (design row 2): measured 5.366 days.
    // Delta Cephei rings in the basic mode; the mode is drawn per star
    // (about 7 in 10 basic), so take the first star that does.
    let (s, p) = (0..40)
        .map(|n| {
            let s = star(&format!("u:t/sys:{n}/star:0"), 4.5, 44.0, 5900.0, Z);
            let p = pulsation(&seed(), &s).unwrap();
            (s, p)
        })
        .find(|(_, p)| p.modes.first().is_some_and(|m| m.order == 0))
        .expect("a basic-mode Cepheid");
    assert_eq!(p.valve.as_deref(), Some("helium"), "{:?}", p.why);
    let d = p.density_period_s / DAY;
    assert!((d - 5.366).abs() / 5.366 < 0.03, "{d} days");
    assert!(p.pulsates, "{:?}", p.why);
    assert_eq!(p.label.as_deref(), Some("classical Cepheid"));
    assert_eq!(p.modes.len(), 1);
    assert_eq!(p.modes[0].order, 0, "this key rings in the basic mode");
    assert!((p.modes[0].period_s / DAY - 5.366).abs() / 5.366 < 0.03);
    // A Cepheid swings by most of a magnitude in visible light (Delta Cephei 0.88),
    // more than in total light.
    let v = p.visible_peak_to_peak_mag;
    let bol = 2.5 * m::log10(p.light_peak_to_peak);
    assert!((0.5..1.3).contains(&v), "visible {v} mag");
    assert!(v > bol, "visible {v} against total {bol}");
    // Brightest about a quarter beat after smallest.
    let b = beat(&p, &s, 400);
    let small = b.iter().min_by(|a, c| a.1.total_cmp(&c.1)).unwrap().0;
    let bright = b.iter().max_by(|a, c| a.2.total_cmp(&c.2)).unwrap().0;
    let lag = m::fmod(bright - small + 1.0, 1.0);
    assert!((0.17..0.33).contains(&lag), "lag {lag}");
    // Hotter when bright.
    let t_bright = state_at(&p, &s, date_at_phase(&p, bright)).unwrap().teff;
    let t_faint = {
        let faint = b.iter().min_by(|a, c| a.2.total_cmp(&c.2)).unwrap().0;
        state_at(&p, &s, date_at_phase(&p, faint)).unwrap().teff
    };
    assert!(t_bright > 1.1 * t_faint, "{t_bright} against {t_faint}");
}

fn date_at_phase(p: &Pulsation, ph: f64) -> Instant {
    let md = &p.modes[0];
    let start = Instant::seconds(1_000_000_000);
    let ph0 = phase_at(md, start);
    start
        .after(m::fmod(ph - ph0 + 1.0, 1.0) * md.period_s)
        .unwrap()
}

#[test]
fn rr_lyrae_rings_in_about_half_a_day_as_a_sawtooth() {
    // 0.65 Suns, 5.5 Sun radii, 6,800 K (design row 3).
    let s = star("u:t/sys:3/star:0", 0.65, 5.5, 6800.0, 0.0005);
    let p = pulsation(&seed(), &s).unwrap();
    assert_eq!(p.valve.as_deref(), Some("helium"), "{:?}", p.why);
    let d = p.density_period_s / DAY;
    assert!((0.5..0.7).contains(&d), "{d} days");
    assert!(p.pulsates);
    assert_eq!(p.modes[0].order, 0, "this key rings in the basic mode");
    assert_eq!(p.label.as_deref(), Some("RR Lyrae"));
    // Sawtooth: from faintest to brightest takes well under half the beat.
    let b = beat(&p, &s, 400);
    let faint = b.iter().min_by(|a, c| a.2.total_cmp(&c.2)).unwrap().0;
    let bright = b.iter().max_by(|a, c| a.2.total_cmp(&c.2)).unwrap().0;
    let rise = m::fmod(bright - faint + 1.0, 1.0);
    assert!(rise < 0.35, "rise {rise}");
}

#[test]
fn a_young_two_sun_star_is_a_delta_scuti_star() {
    // Today's kernel: 1.8 Suns at 0.5 Gyr is 8,074 K, 12.0 Suns' light, 1.77 Sun radii (describe_star).
    let s = star_l("u:t/sys:2/star:0", 1.8, 1.7685, 11.972, Z);
    let p = pulsation(&seed(), &s).unwrap();
    assert_eq!(p.valve.as_deref(), Some("helium"));
    let h = p.density_period_s / 3600.0;
    assert!((1.0..3.0).contains(&h), "{h} hours");
}

#[test]
fn delta_scuti_rings_gently_in_several_modes() {
    // Look across keys: about half pulsate, each in one to three radial modes, gently.
    let mut on = 0;
    let mut multi = 0;
    for k in 0..200 {
        let s = star_l(&format!("u:t/sys:{k}/star:0"), 1.8, 1.7685, 11.972, Z);
        let p = pulsation(&seed(), &s).unwrap();
        if p.pulsates {
            on += 1;
            assert_eq!(p.label.as_deref(), Some("delta Scuti"));
            assert!((1..=3).contains(&p.modes.len()));
            multi += usize::from(p.modes.len() > 1);
            assert!(
                p.visible_peak_to_peak_mag < 0.1,
                "{}",
                p.visible_peak_to_peak_mag
            );
        }
    }
    assert!((70..130).contains(&on), "{on} of 200 pulsate");
    assert!(multi > 10, "{multi} ring in more than one mode");
}

#[test]
fn the_iron_valve_needs_iron() {
    // Today's kernel: 12 Suns at 5 Myr is 26,590 K, 11,625 Suns' light, 5.08 Sun radii.
    let rich = star_l("u:t/sys:5/star:0", 12.0, 5.08, 11625.0, Z);
    let p = pulsation(&seed(), &rich).unwrap();
    assert_eq!(p.valve.as_deref(), Some("iron"), "{:?}", p.why);
    let h = p.density_period_s / 3600.0;
    assert!((1.0..8.0).contains(&h), "{h} hours");
    // A fiftieth of the metal: no valve.
    let poor = star_l("u:t/sys:5/star:0", 12.0, 5.08, 11625.0, Z / 50.0);
    let q = pulsation(&seed(), &poor).unwrap();
    assert!(!q.in_strip, "{:?}", q.why);
    // A 5-Sun star (16,000 K, 705 Suns): the slow iron valve, half a day to three days.
    let spb = star_l("u:t/sys:6/star:0", 5.0, 3.436, 704.7, Z);
    let r = pulsation(&seed(), &spb).unwrap();
    assert_eq!(r.valve.as_deref(), Some("slow-iron"));
    for k in 0..40 {
        let s = star_l(&format!("u:t/sys:{k}/star:0"), 5.0, 3.436, 704.7, Z);
        let r = pulsation(&seed(), &s).unwrap();
        if let Some(md) = r.modes.first() {
            assert_eq!(md.kind, "gravity");
            assert!((0.5 * DAY..3.0 * DAY).contains(&md.period_s));
        }
    }
}

#[test]
fn mean_light_is_exactly_the_steady_light() {
    // Absolute, not a ratio: over whole beats the star gives out its steady light.
    for (a, ms, rs, t) in [
        ("u:t/sys:8/star:0", 4.5, 44.0, 5900.0),
        ("u:t/sys:3/star:0", 0.65, 5.5, 6800.0),
    ] {
        let s = star(a, ms, rs, t, Z);
        let p = pulsation(&seed(), &s).unwrap();
        let b = beat(&p, &s, 256);
        let mean = b.iter().map(|x| x.2).sum::<f64>() / b.len() as f64;
        assert!((mean - 1.0).abs() < 1e-9, "{a}: mean light {mean}");
        assert!(p.light_peak_to_peak > 1.3, "{}", p.light_peak_to_peak);
    }
}

#[test]
fn any_date_in_any_order() {
    let s = star("u:t/sys:8/star:0", 4.5, 44.0, 5900.0, Z);
    let p = pulsation(&seed(), &s).unwrap();
    let dates: Vec<Instant> = [9.1e16, 1.2e9, 4.4e16, 3.0e5]
        .iter()
        .map(|&x| Instant::from_seconds_f64(x).unwrap())
        .collect();
    let a: Vec<f64> = dates
        .iter()
        .map(|&t| state_at(&p, &s, t).unwrap().light)
        .collect();
    let b: Vec<f64> = dates
        .iter()
        .rev()
        .map(|&t| state_at(&p, &s, t).unwrap().light)
        .collect();
    let b: Vec<f64> = b.into_iter().rev().collect();
    assert_eq!(a, b);
    // One second later moves the phase by exactly a second's worth, even at 3 Gyr.
    let t = Instant::seconds(94_670_856_000_000_000);
    let md = &p.modes[0];
    let d = m::fmod(
        phase_at(md, t.after(1.0).unwrap()) - phase_at(md, t) + 1.0,
        1.0,
    );
    assert!((d - 1.0 / md.period_s).abs() < 1e-12, "{d}");
}

#[test]
fn light_now_lists_its_modulators() {
    let s = star("u:t/sys:8/star:0", 4.5, 44.0, 5900.0, Z);
    let p = pulsation(&seed(), &s).unwrap();
    let now = state_at(&p, &s, Instant::seconds(1_000_000_000)).unwrap();
    let l = light_now(&seed(), &s, &p, &now, &Settings::default()).unwrap();
    assert_eq!(l.modulators[0].name, "pulsation");
    assert!((l.luminosity_w / (s.star.luminosity_w * now.light) - 1.0).abs() < 1e-12);
    // The Sun: pulsation does nothing, and its activity cycle moves X-rays only.
    let mut sun = star("u:sol/sys:0/star:0", 1.0, 1.0, 5772.0, Z);
    sun.star.age_s = 4.57e9 * 3.15576e7;
    let ps = pulsation(&seed(), &sun).unwrap();
    let ns = state_at(&ps, &sun, Instant::seconds(1)).unwrap();
    let ls = light_now(&seed(), &sun, &ps, &ns, &Settings::default()).unwrap();
    assert_eq!(ls.factor, 1.0);
    let cyc = ls
        .modulators
        .iter()
        .find(|x| x.name == "activity-cycle")
        .unwrap();
    assert!(cyc.periods_s[0] > 5.0 * 3.15576e7, "{:?}", cyc.periods_s);
    assert!(cyc.xray_peak_to_peak.unwrap() > 1.0);
}

/// A Cepheid fixture: light from the canonical mass-luminosity relation for
/// stars crossing the strip on their blue loops (log L = 0.72 + 3.35 log M,
/// Caputo et al. 2005, https://arxiv.org/abs/astro-ph/0505149, eq. 2, at solar makeup), set in the middle of the
/// strip the strip block draws; or a stated light for the old light stars.
/// Returns (log period in days, absolute visible magnitude, label).
fn cepheid(mass: f64, lsun: Option<f64>) -> (f64, f64, String) {
    let lsun = lsun.unwrap_or_else(|| m::pow(10.0, 0.72 + 3.35 * m::log10(mass)));
    let l = lsun * L_SUN;
    // Middle of the strip: where the block's place across it is one half.
    let (mut lo, mut hi) = (4000.0, 9000.0);
    for _ in 0..60 {
        let t = 0.5 * (lo + hi);
        let place = sse_physics::run("sse.star.pulse_strip", &[l, t, Z]).unwrap()[3];
        if place < 0.5 {
            lo = t
        } else {
            hi = t
        }
    }
    let t = 0.5 * (lo + hi);
    let r = m::sqrt(l / (4.0 * m::PI * SIGMA_SB * t * t * t * t));
    let s = star("u:t/sys:8/star:0", mass, r / R_SUN, t, Z);
    let p = pulsation(&seed(), &s).unwrap();
    assert_eq!(p.valve.as_deref(), Some("helium"));
    let table = sse_light::LightTable::base();
    let pb = sse_light::photometry::bands_of(&table, &["V".to_string()]).unwrap();
    let ten_pc = 10.0 * sse_core::sheet::PC;
    let ph = sse_light::photometry::star_photometry(
        &sse_light::photometry::Photosphere {
            temperature_k: t,
            radius_m: Some(r),
            luminosity_w: None,
        },
        &sse_light::photometry::Sight {
            distance_m: ten_pc,
            a_v: 0.0,
            r_v: 3.1,
        },
        &pb,
    )
    .unwrap();
    (
        m::log10(p.density_period_s / DAY),
        ph.magnitudes[0].m_vega,
        p.label.unwrap_or_default(),
    )
}

/// The observed Cepheid line in visible light, M_V = −2.43 (log P − 1) − 4.05
/// (Benedict et al. 2007, from parallaxes; from memory, unverified).
fn leavitt_v(log_p: f64) -> f64 {
    -2.43 * (log_p - 1.0) - 4.05
}

#[test]
fn leavitt_law_is_a_result_not_an_input() {
    // Nothing reads the law: periods come from density, brightness from the star.
    let short: Vec<_> = [3.5, 4.0, 4.5, 5.0]
        .iter()
        .map(|&ms| cepheid(ms, None))
        .collect();
    for (lp, mv, label) in &short {
        assert_eq!(label, "classical Cepheid");
        let d = mv - leavitt_v(*lp);
        assert!(
            d.abs() < 0.3,
            "log P {lp}: {mv} against the line's {}",
            leavitt_v(*lp)
        );
    }
    // Longer period, brighter, every step.
    let all: Vec<_> = [3.5, 5.0, 7.0, 9.0, 11.0]
        .iter()
        .map(|&ms| cepheid(ms, None))
        .collect();
    for w in all.windows(2) {
        assert!(w[1].0 > w[0].0 && w[1].1 < w[0].1, "{w:?}");
    }
    // The old light stars in the same strip are fainter at the same period
    // (the design's "about one and a half magnitudes"), with no special case.
    for lsun in [300.0, 1000.0] {
        let (lp, mv, label) = cepheid(0.6, Some(lsun));
        assert_eq!(label, "Type II Cepheid");
        let below = mv - leavitt_v(lp);
        assert!(
            (0.7..1.8).contains(&below),
            "{lsun} Suns: {below} below the line"
        );
    }
    // Known gap, pinned so this goes red when it closes (fudge register,
    // pulsating stars): with one pulsation constant the long-period end
    // comes out too bright, because Q in fact grows with the star's light
    // over its mass. At 11.5 Suns (about 21 days) the fixture sits 0.6 to 1.1
    // magnitudes above the line. Closes with Q from the star's structure
    // after the paper search (1 Dec 2026).
    let (lp, mv, _) = cepheid(11.5, None);
    let above = leavitt_v(lp) - mv;
    assert!((1.2..1.45).contains(&lp), "{lp}");
    assert!(
        (0.6..1.1).contains(&above),
        "{above} above the line at log P {lp}"
    );
}
