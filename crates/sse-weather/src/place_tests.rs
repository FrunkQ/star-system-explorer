//! WX0: the weather at a pressed place.

use crate::contract::*;
use crate::formations::distance_km;
use crate::place::{place, reach_km, seldom, Ground, PlaceWeather};
use crate::scenario::{block, fixture, fixtures};
use crate::Conditions;

fn at(c: &Conditions, day: f64, lat: f64, lon: f64, g: Option<Ground>) -> PlaceWeather {
    place(&block(), c, Date { day }, lat, lon, g, &[], None).0
}

fn land(height_m: f64) -> Option<Ground> {
    Some(Ground {
        height_m,
        sea: false,
        rain_share: None,
    })
}

const SEA: Option<Ground> = Some(Ground {
    height_m: 0.0,
    sea: true,
    rain_share: None,
});

#[test]
fn a_summit_is_colder_and_thinner_than_the_plain_below_it() {
    let e = fixture("Earth");
    let low = at(&e, 100.0, 28.0, 87.0, land(0.0)).now;
    let top = at(&e, 100.0, 28.0, 87.0, land(8849.0)).now;
    // West 1999: 0.33 bar measured on Everest.
    assert!((0.28..0.38).contains(&top.pressure_bar), "{top:?}");
    let drop = low.temperature_k - top.temperature_k;
    assert!((40.0..75.0).contains(&drop), "{drop} K up 8.8 km");
}

#[test]
fn the_sea_keeps_a_milder_year_than_the_land() {
    let e = fixture("Earth");
    let span = |g| {
        let y = at(&e, 100.0, 50.0, 0.0, g).year;
        let t: Vec<f64> = y.iter().map(|s| s.temperature_k).collect();
        t.iter().cloned().fold(f64::MIN, f64::max) - t.iter().cloned().fold(f64::MAX, f64::min)
    };
    assert!(
        span(SEA) + 3.0 < span(land(0.0)),
        "{} {}",
        span(SEA),
        span(land(0.0))
    );
}

/// The forecast and the weather are one thing: every storm said to arrive is
/// here on the day it was said to, and gone when it was said to go.
#[test]
fn a_forecast_storm_arrives_and_leaves_when_it_was_said_to() {
    // Jupiter's storms drift slowly against its size: ask half a drift beyond the edge of the one that
    // drifts furthest in eight days, on the side it is going.
    let j = fixture("Jupiter");
    let on = |day| block().systems(&j, Date { day }, &[]);
    let later = on(1508.0);
    let ahead = on(1500.0)
        .iter()
        .filter_map(|s| {
            let x = later.iter().find(|x| x.id == s.id)?;
            let turn = x.lon_deg - s.lon_deg;
            let a_degree = distance_km(&j, (s.lat_deg, 0.0), (s.lat_deg, 1.0));
            (turn.abs() < 90.0 && a_degree > 100.0).then(|| {
                let edge = reach_km(&j, s) / a_degree * turn.signum();
                (turn.abs(), s.lat_deg, s.lon_deg + edge + 0.5 * turn)
            })
        })
        .max_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, lat, lon)| (lat, lon))
        .expect("a storm that drifts");
    let earth = vec![
        (100.0, 48.0, 0.0),
        (103.0, 48.0, 60.0),
        (300.0, 48.0, 310.0),
    ];
    for (label, places) in [
        ("Earth", earth),
        ("Jupiter", vec![(1500.0, ahead.0, ahead.1)]),
    ] {
        let (c, mut met) = (fixture(label), 0);
        for (day, lat, lon) in places {
            let first = at(&c, day, lat, lon, None);
            assert!(first
                .coming
                .windows(2)
                .all(|w| w[0].in_days <= w[1].in_days));
            for s in first.coming.iter().filter(|s| !s.here) {
                let here = |d: f64| {
                    let then = at(&c, day + d, lat, lon, None).coming;
                    then.iter().any(|x| x.id == s.id && x.here)
                };
                assert!(here(s.in_days), "{label}: {s:?} did not arrive");
                assert!(!here(s.in_days - 0.25), "{label}: {s:?} was early");
                if let Some(u) = s.until_days {
                    assert!(u > s.in_days && !here(u), "{label}: {s:?} stayed");
                }
                met += 1;
            }
        }
        assert!(met > 0, "{label}: no storm in its forecasts");
    }
}

#[test]
fn every_world_answers_with_plain_numbers() {
    for f in fixtures() {
        let c = f.conditions;
        for lat in [-89.0, -22.0, 0.0, 45.0] {
            let p = at(
                &c,
                1234.5,
                lat,
                77.0,
                c.solid_surface.then_some(land(1500.0)).flatten(),
            );
            let text = serde_json::to_string(&p).expect("json");
            // JSON writes a NaN or an infinity as null.
            assert!(!text.contains("null"), "{} {lat}: {text}", c.label);
            assert!(!p.year.is_empty() && p.season < p.year.len(), "{}", c.label);
            assert_eq!(p.solar_day_days.is_none(), c.star_locked, "{}", c.label);
        }
    }
}

#[test]
fn the_moon_has_no_weather_and_titan_rains_methane() {
    let moon = at(&fixture("Moon"), 10.0, 0.0, 0.0, land(0.0));
    assert!(
        moon.now.clouds.is_empty() && moon.coming.is_empty(),
        "{moon:?}"
    );
    assert_eq!(moon.now.falling_mm_day, 0.0);
    let t = at(&fixture("Titan"), 100.0, 70.0, 0.0, SEA);
    assert_eq!(t.now.falling_of, "methane");
}

/// A trace is dry, whatever the liquid: nothing is named as falling unless it would show in a gauge, and what would is.
#[test]
fn a_trace_of_rain_is_a_dry_day() {
    let (mut dry, mut wet, mut traces) = (0, 0, 0);
    for label in ["Earth", "Titan"] {
        let c = fixture(label);
        for i in 0..200 {
            let lat = -85.0 + (i % 18) as f64 * 10.0;
            let n = at(&c, 3.0 + i as f64 * 1.7, lat, i as f64 * 37.0, None).now;
            let named = n.falling != "none";
            assert_eq!(named, n.falling_mm_day > 0.2, "{label} {lat}: {n:?}");
            traces += (n.falling_mm_day > 0.0 && !named) as u32;
            if named {
                wet += 1
            } else {
                dry += 1
            }
        }
    }
    assert!(dry > 5 && wet > 5 && traces > 0, "{dry} {wet} {traces}");
}

/// Under the star of a locked world the storm keeps its place: here, with no end.
#[test]
fn a_standing_storm_is_here_and_has_no_end() {
    let c = fixture("Locked temperate world");
    let p = at(&c, 5.0, 0.0, 0.0, None);
    let s = p
        .coming
        .iter()
        .find(|s| s.kind == "substellar-storm")
        .expect("the standing storm");
    assert!(s.here && s.until_days.is_none(), "{s:?}");
    assert!(at(&c, 5.0, 0.0, 180.0, None)
        .coming
        .iter()
        .all(|s| s.kind != "substellar-storm"));
}

#[test]
fn a_dry_worlds_thin_rain_comes_in_storms_years_apart() {
    let b = crate::scenario::block();
    let c = crate::scenario::fixture("Titan");
    let at =
        |lat: f64, lon: f64, day: f64| place(&b, &c, Date { day }, lat, lon, None, &[], None).0;
    // Nothing here today; the card says where it is raining, and there it pours.
    let here = at(10.0, 20.0, 2770.0);
    assert_eq!(here.now.falling, "none");
    let s = here.storm_away.expect("somewhere on Titan");
    let there = at(s.lat_deg, s.lon_deg, 2770.0 + s.in_days);
    assert_eq!(
        (there.now.falling.as_str(), there.now.falling_of.as_str()),
        ("rain", "methane")
    );
    // Hueso and Sanchez-Lavega 2006: up to about 110 kg/m2 a storm.
    let kg_m2 = there.now.falling_mm_day * 0.45;
    assert!((80.0..140.0).contains(&kg_m2), "{kg_m2}");
    assert!(there
        .now
        .clouds
        .iter()
        .any(|l| l.kind == "cumulonimbus" && l.base_m > 1000.0));
    // Over a long time the storms bring the mean rain, no more: a few hundred to three thousand days between them anywhere.
    let p = b.prepare(&c, Date { day: 2770.0 });
    let wettest = (0..90)
        .filter_map(|i| seldom(&b, &c, &p, 2.0 * i as f64 - 89.0, 1.0))
        .map(|s| s.chance)
        .fold(0.0, f64::max);
    assert!((1.0e-4..3.0e-3).contains(&wettest), "{wettest}");
    // Earth's rain is no such thing.
    let e = crate::scenario::fixture("Earth");
    assert!(
        place(&b, &e, Date { day: 110.0 }, 10.0, 20.0, None, &[], None)
            .0
            .storm_away
            .is_none()
    );
}
