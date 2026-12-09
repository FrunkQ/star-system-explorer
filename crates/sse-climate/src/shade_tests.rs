//! SH1: the starlight bodies and rings in the way take.
//!
//! Figures checked against: Io's eclipse lasts about 2 h 15 min of its
//! 42.46 h orbit, about 5.3 % (a cylinder shadow gives asin(R_J / a) / π);
//! Callisto goes uneclipsed for years round Jupiter's solstices because
//! Jupiter's 3.1° tilt lifts the Sun past its shadow; Saturn's rings throw
//! a broad shadow over the winter hemisphere (Brinkman and McGregor 1979).
//! **Unverified** at source until the paper search returns (1 Dec 2026):
//! the tests guard ranges a cylinder shadow and the slant law give, not
//! tuned values.

use crate::shade::{band_sunlight, year_kept, Body, Ring, Shade};
use crate::*;
use serde::Deserialize;
use sse_core::math as m;

#[derive(Deserialize)]
struct Fx {
    conditions: Conditions,
}
#[derive(Deserialize)]
struct Fxs {
    worlds: Vec<Fx>,
}

fn world(label: &str) -> Conditions {
    let f: Fxs =
        serde_json::from_str(include_str!("../../../tests/fixtures/weather/worlds.json")).unwrap();
    f.worlds
        .into_iter()
        .find(|w| w.conditions.label == label)
        .unwrap()
        .conditions
}

const R_J: f64 = 69_911e3;

/// A Galilean moon: the Moon fixture moved to Jupiter, in Jupiter's shadow.
fn galilean(radius_m: f64, orbit_m: f64, incl_deg: f64) -> Conditions {
    let mut c = world("Moon");
    c.radius_m = radius_m;
    c.flux_w_m2 = 50.26;
    c.year_days = 4332.6;
    c.obliquity_deg = 0.0;
    c.eccentricity = 0.0;
    c.shade = Shade {
        bodies: vec![Body {
            label: "Jupiter's shadow".into(),
            radius_m: R_J,
            orbit_m,
            equator_tilt_deg: Some(3.13),
            inclination_deg: incl_deg,
        }],
        ..Default::default()
    };
    c
}

/// Saturn with its main rings (base-sol's NSSDCA bands).
fn saturn(rings: bool) -> Conditions {
    let mut c = world("Jupiter");
    c.radius_m = 58_232e3;
    c.obliquity_deg = 26.73;
    c.flux_w_m2 = 14.82;
    c.year_days = 10_759.0;
    c.eccentricity = 0.0;
    if rings {
        let ring = |label: &str, i: f64, o: f64, tau: f64| Ring {
            label: label.into(),
            inner_m: i,
            outer_m: o,
            tau,
        };
        c.shade.rings = vec![
            ring("C", 74_658e3, 91_975e3, 0.2),
            ring("B", 91_975e3, 117_507e3, 1.45),
            ring("Cassini", 117_507e3, 122_340e3, 0.05),
            ring("A", 122_340e3, 136_780e3, 0.7),
        ];
    }
    c
}

/// Mean of a band's light over the year.
fn year_mean(cs: &ClimateSettings, c: &Conditions, lat: f64) -> f64 {
    let n = 96;
    (0..n)
        .map(|k| band_sunlight(cs, c, &[lat], (k as f64 + 0.5) / n as f64)[0])
        .sum::<f64>()
        / n as f64
}

#[test]
fn io_spends_about_a_twentieth_of_its_time_in_jupiters_shadow() {
    let cs = base_settings();
    let io = galilean(1_821.5e3, 421_800e3, 0.04);
    let lost = 1.0 - year_kept(&cs, &io);
    // Cylinder shadow: asin(R_J / a) / π = 0.0530; the moon's own size
    // smears the edges, not the mean.
    assert!((0.050..0.056).contains(&lost), "Io loses {lost}");
    // The same share at every latitude, every season.
    let q0 = band_sunlight(&cs, &io, &[0.0, 45.0], 0.3);
    let bare = Conditions {
        shade: Shade::default(),
        ..io.clone()
    };
    let q1 = band_sunlight(&cs, &bare, &[0.0, 45.0], 0.3);
    let r = (q0[0] / q1[0], q0[1] / q1[1]);
    assert!((r.0 - r.1).abs() < 1e-12, "{r:?}");
    assert!((r.0 - (1.0 - 0.053)).abs() < 0.004, "{r:?}");
}

#[test]
fn callisto_escapes_eclipses_round_jupiters_solstices() {
    let cs = base_settings();
    let cal = galilean(2_410.3e3, 1_882_700e3, 0.0);
    let bare = Conditions {
        shade: Shade::default(),
        ..cal.clone()
    };
    let kept = |phase: f64| {
        band_sunlight(&cs, &cal, &[0.0], phase)[0] / band_sunlight(&cs, &bare, &[0.0], phase)[0]
    };
    // Phase 0 is the northern spring equinox, 0.25 the solstice.
    assert!(kept(0.0) < 0.99, "equinox {}", kept(0.0));
    assert_eq!(kept(0.25), 1.0, "solstice");
    assert_eq!(kept(0.75), 1.0, "other solstice");
    let lost = 1.0 - year_kept(&cs, &cal);
    // Shadow half-width asin(R_J / a) = 2.13° against Jupiter's 3.13° tilt:
    // eclipses about half the years, about 1.2 % of the orbit while they run.
    assert!((0.002..0.008).contains(&lost), "Callisto loses {lost}");
}

#[test]
fn saturns_rings_shade_its_winter_hemisphere() {
    let cs = base_settings();
    let (ringed, bare) = (saturn(true), saturn(false));
    // Northern winter solstice: the Sun over the south (phase 0.75).
    let lat = [-35.0, 0.0, 20.0, 35.0, 50.0];
    let a = band_sunlight(&cs, &ringed, &lat, 0.75);
    let b = band_sunlight(&cs, &bare, &lat, 0.75);
    // The summer hemisphere and the equator see the Sun clear of the rings.
    assert_eq!(a[0], b[0], "southern summer");
    assert_eq!(a[1], b[1], "equator");
    // The B ring (tau 1.45, slant 1/sin 26.7°) stops almost all the light
    // where its shadow falls; somewhere in the northern mid-latitudes most
    // of the day's light is gone.
    let kept: Vec<f64> = (2..5).map(|j| a[j] / b[j]).collect();
    assert!(
        kept.iter().cloned().fold(1.0, f64::min) < 0.3,
        "northern winter keeps {kept:?}"
    );
    // At the equinox the Sun is in the ring plane and no shadow falls.
    let e = band_sunlight(&cs, &ringed, &lat, 0.0);
    let f = band_sunlight(&cs, &bare, &lat, 0.0);
    for j in 0..lat.len() {
        assert!(
            (e[j] - f[j]).abs() <= 1e-9 * f[j].max(1.0),
            "equinox band {j}"
        );
    }
    // Over the year the shadow takes several per cent of the planet's light
    // (11 % on 28 Nov 2026), the low latitudes it sweeps across lose far more
    // than the planet as a whole (20 % at 15°), and the poles none.
    let lost = 1.0 - year_kept(&cs, &ringed);
    assert!((0.02..0.15).contains(&lost), "Saturn loses {lost}");
    let band = |l: f64| 1.0 - year_mean(&cs, &ringed, l) / year_mean(&cs, &bare, l);
    assert!(
        band(15.0) > lost,
        "15° loses {}, the planet {lost}",
        band(15.0)
    );
    assert!(band(-15.0) > lost, "-15° loses {}", band(-15.0));
    assert_eq!(band(75.0), 0.0, "pole");
}

#[test]
fn the_shadows_reach_the_climate_and_its_books() {
    let cs = base_settings();
    let mut io = galilean(1_821.5e3, 421_800e3, 0.04);
    io.shade.kept = Some(year_kept(&cs, &io));
    let bare = Conditions {
        shade: Shade::default(),
        ..io.clone()
    };
    let a = orbit(&cs, &io, 4500.0);
    let b = orbit(&cs, &bare, 4500.0);
    let (sa, sb) = (a.sunlight(), b.sunlight());
    assert!(sa.arriving_w_m2 < sb.arriving_w_m2);
    assert!((sa.arriving_w_m2 + sa.shaded_w_m2 - sb.arriving_w_m2).abs() < 1e-9);
    assert!(sa.absorbed_w_m2 < sb.absorbed_w_m2, "{sa:?} {sb:?}");
    assert!(
        a.why.iter().any(|w| w.contains("Jupiter's shadow")),
        "{:?}",
        a.why
    );
    assert_eq!(sb.shaded_w_m2, 0.0);
}

#[test]
fn nothing_in_the_way_changes_nothing() {
    let cs = base_settings();
    let earth = world("Earth");
    assert!(earth.shade.is_empty());
    assert_eq!(year_kept(&cs, &earth), 1.0);
    let lat = ebm::lats(&cs);
    let decl = ebm::declination_deg(&earth, 0.4);
    let near = ebm::orbit_at(&earth, 0.4).1;
    let q: Vec<f64> = lat
        .iter()
        .map(|l| ebm::insolation(earth.flux_w_m2 * near, *l, decl))
        .collect();
    assert_eq!(band_sunlight(&cs, &earth, &lat, 0.4), q);
}

/// GA2: a shade that takes less than `whole_year_below` of the year's light
/// (a Phobos in front of a Mars) is applied as its year's share: every
/// moment's light is the open light times the kept share, and the year's
/// light over the sphere is what the full sums give. A big shade (Io in
/// Jupiter's shadow) is still summed moment by moment.
#[test]
fn a_shade_that_takes_almost_nothing_is_applied_as_its_years_share() {
    let cs = base_settings();
    assert!(cs.shade.whole_year_below > 0.0);
    let mut mars = world("Earth");
    mars.radius_m = 3_389.5e3;
    mars.shade = Shade {
        bodies: vec![Body {
            label: "Phobos".into(),
            radius_m: 11.1e3,
            orbit_m: 9_376e3,
            equator_tilt_deg: None,
            inclination_deg: 1.1,
        }],
        ..Default::default()
    };
    let kept = year_kept(&cs, &mars);
    assert!(
        kept < 1.0 && 1.0 - kept < cs.shade.whole_year_below,
        "{kept}"
    );
    let summed = mars.clone();
    mars.shade.kept = Some(kept);
    let bare = Conditions {
        shade: Shade::default(),
        ..mars.clone()
    };
    let lat = ebm::lats(&cs);
    let w: Vec<f64> = lat.iter().map(|l| m::cos(l.to_radians())).collect();
    let n = 48;
    let (mut quick, mut full) = (0.0, 0.0);
    for k in 0..n {
        let phase = (k as f64 + 0.5) / n as f64;
        let q = band_sunlight(&cs, &mars, &lat, phase);
        let open = band_sunlight(&cs, &bare, &lat, phase);
        for (a, b) in q.iter().zip(&open) {
            assert_eq!(a.to_bits(), (b * kept).to_bits(), "phase {phase}");
        }
        quick += ebm::weighted_mean(&w, &q);
        full += ebm::weighted_mean(&w, &band_sunlight(&cs, &summed, &lat, phase));
    }
    assert!((quick - full).abs() <= 1e-9 * full, "{quick} vs {full}");
    // Io's shadow takes about 5 %: still summed moment by moment.
    let mut io = galilean(1_821.5e3, 421_800e3, 0.04);
    let k_io = year_kept(&cs, &io);
    assert!(1.0 - k_io > cs.shade.whole_year_below);
    let exact = band_sunlight(&cs, &io, &lat, 0.3);
    io.shade.kept = Some(k_io);
    assert_eq!(band_sunlight(&cs, &io, &lat, 0.3), exact);
}
