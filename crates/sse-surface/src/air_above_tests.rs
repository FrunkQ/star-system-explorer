use super::*;
use crate::{envelope, scenario::fixtures, settings};

const SUN_K: f64 = 5772.0;

/// A known world's air by height, its gases and light as the climate has them.
fn above(label: &str) -> AirAbove {
    let s = settings();
    let worlds: serde_json::Value =
        serde_json::from_str(include_str!("../../../tests/fixtures/weather/worlds.json")).unwrap();
    let all = worlds["worlds"].as_array().unwrap().iter();
    let c = all.map(|w| &w["conditions"]).find(|c| c["label"] == label);
    let c: Conditions = serde_json::from_value(c.unwrap().clone()).unwrap();
    let b = fixtures().into_iter().find(|f| f.body.label == label);
    let air = b.map_or_else(
        || panic!("no body {label}"),
        |f| Air::of(&s, &envelope(&s, &f.body), &f.body, Some(&c.gases)),
    );
    AirAbove::of(&air, &s.cover, &s.climate, &c, Some(SUN_K)).unwrap()
}

/// How hard Earth's air presses, height by height (US Standard Atmosphere
/// 1976). Held at its coldest from 16 km up it was a fifth of this at 52 km.
#[test]
fn earths_air_is_as_thick_as_measured_all_the_way_up() {
    let a = above("Earth");
    eprintln!("{:?}", a.weather_ends());
    for (km, pa) in [
        (5.0, 54020.0),
        (11.0, 22632.0),
        (20.0, 5475.0),
        (30.0, 1172.0),
        (40.0, 277.5),
        (52.4, 58.9),
        (70.0, 4.63),
    ] {
        let (t, p) = a.at(km * 1000.0);
        eprintln!(
            "{km} km: {t:.0} K {:.1} Pa, {:.2} of measured",
            p * PA,
            p * PA / pa
        );
        assert!(
            (0.75..1.33).contains(&(p * PA / pa)),
            "{km} km: {:.1} Pa, measured {pa}",
            p * PA
        );
    }
}

/// Thin air churns too: Mars cools with height until its own glow holds it.
#[test]
fn mars_cools_with_height() {
    let a = above("Mars");
    eprintln!("{:?} {:?}", a.weather_ends(), a.at(30000.0));
    assert!(a.at(30000.0).0 < a.at(0.0).0 - 15.0);
}

/// Warmth and pressure run on without a step where the churning stops, and
/// past the last level.
#[test]
fn the_air_has_no_step_in_it() {
    for label in ["Earth", "Mars", "Titan", "Venus"] {
        let a = above(label);
        eprintln!("{label} {:?}", a.weather_ends());
        let mut last = a.at(0.0);
        for i in 1..3000 {
            let now = a.at(i as f64 * 100.0);
            assert!(
                now.1 < last.1 && (now.0 - last.0).abs() < 2.5,
                "{label} at {} m: {last:?} {now:?}",
                i * 100
            );
            last = now;
        }
    }
}
