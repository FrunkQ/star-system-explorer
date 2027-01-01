//! What falls (WX1): each world's own liquid through its own air.

use crate::falling::falls;
use crate::sol_tests::SOL;
use sse_weather::place::Now;
use sse_weather::{scenario, Conditions};

fn now(c: &Conditions, kind: &str, of: &str, t: f64, mm_day: f64) -> Now {
    Now {
        temperature_k: t,
        pressure_bar: c.pressure_bar,
        wind_m_s: 5.0,
        wind_from_deg: 0.0,
        gustiness: 0.2,
        clouds: vec![],
        cloud_cover: 1.0,
        falling: kind.into(),
        falling_of: of.into(),
        falling_mm_day: mm_day,
        visibility_km: 5.0,
        flashes_m2_s: 0.0,
        in_the_air: vec![],
    }
}

#[test]
fn each_liquid_falls_as_it_would() {
    let s = scenario::settings();
    let sheet = sse_reference::Reference::base();
    let earth = scenario::fixture("Earth");
    let titan = scenario::fixture("Titan");
    let rain = falls(
        &sheet,
        &s,
        &earth,
        &now(&earth, "rain", "water", 288.0, 48.0),
    )
    .unwrap();
    let methane = falls(
        &sheet,
        &s,
        &titan,
        &now(&titan, "rain", "methane", 94.0, 48.0),
    )
    .unwrap();
    // Ten millimetres an hour of water: drops near a millimetre and a half falling at about 5 m/s.
    assert!((rain.rate_mm_h - 10.0).abs() < 1e-9, "{rain:?}");
    assert!((0.001..0.003).contains(&rain.width_m), "{rain:?}");
    assert!((4.0..8.0).contains(&rain.fall_m_s), "{rain:?}");
    // Kilometres to see through, not metres.
    let see = 3.912 / rain.extinction_m;
    assert!((1500.0..8000.0).contains(&see), "{see} m");
    assert!(
        rain.splash > 1.0 && rain.splash_height_m > 0.002,
        "{rain:?}"
    );
    // The same day's rain under a thundery sky comes in a quarter of the time.
    let mut n = now(&earth, "rain", "water", 288.0, 48.0);
    n.flashes_m2_s = 1e-12;
    let shower = falls(&sheet, &s, &earth, &n).unwrap();
    assert!((shower.rate_mm_h - 40.0).abs() < 1e-9, "{shower:?}");
    assert!(shower.width_m > rain.width_m && (shower.flashes_m2_s - 2e-11).abs() < 1e-20);
    // Titan's drops are bigger and drift down at walking pace (Lorenz 1993: about a centimetre, 1.6 m/s).
    assert!((0.008..0.014).contains(&methane.largest_m), "{methane:?}");
    assert!((0.5..2.0).contains(&methane.fall_m_s), "{methane:?}");
    // Slower rain of the same depth fills more of the air.
    assert!(methane.extinction_m > rain.extinction_m, "{methane:?}");
    assert!(rain
        .refractive_index
        .is_some_and(|n| (1.32..1.35).contains(&n)));
}

#[test]
fn snow_drifts_and_dry_or_airless_places_have_nothing() {
    let s = scenario::settings();
    let sheet = sse_reference::Reference::base();
    let c = scenario::fixture("Earth");
    let snow = falls(&sheet, &s, &c, &now(&c, "snow", "water", 268.0, 10.0)).unwrap();
    assert!((0.5..3.0).contains(&snow.fall_m_s), "{snow:?}");
    assert_eq!(snow.splash, 0.0);
    assert!(falls(&sheet, &s, &c, &now(&c, "none", "water", 288.0, 0.0)).is_none());
    let mut n = now(&c, "rain", "water", 288.0, 10.0);
    n.pressure_bar = 0.0;
    assert!(falls(&sheet, &s, &c, &n).is_none());
}

/// Earth's air over the same land with this share of its band's rain.
fn earth_at(lat: f64, rain_share: f64) -> Now {
    let g = sse_weather::place::Ground {
        height_m: 100.0,
        sea: false,
        rain_share: Some(rain_share),
    };
    let c = scenario::fixture("Earth");
    let day = sse_weather::Date { day: 110.0 };
    sse_weather::place::place(&scenario::block(), &c, day, lat, 0.0, Some(g), &[], None)
        .0
        .now
}

#[test]
fn rain_over_dry_ground_dries_up_on_its_way_down() {
    let s = scenario::settings();
    let sheet = sse_reference::Reference::base();
    let c = scenario::fixture("Earth");
    let wet = falls(&sheet, &s, &c, &earth_at(40.0, 1.0)).unwrap();
    let dry = falls(&sheet, &s, &c, &earth_at(40.0, 0.1)).unwrap();
    assert_eq!((wet.kind.as_str(), dry.kind.as_str()), ("rain", "virga"));
    let (wet, dry) = (wet.way.unwrap(), dry.way.unwrap());
    // Drier air has to rise farther before it makes cloud, and what falls out of that dries over the ground.
    assert!(
        dry.base_m > 3.0 * wet.base_m,
        "{} {}",
        dry.base_m,
        wet.base_m
    );
    assert!(wet.dries_m.is_none() && wet.rows.last().unwrap().left > 0.9);
    assert!(dry.dries_m.is_some_and(|z| z > 200.0 && z < dry.base_m));
}

#[test]
fn methane_snow_and_rain_go_by_their_own_melting_point() {
    use sse_weather::formations::falls_as;
    assert_eq!(falls_as(94.0, 90.7, "methane rain"), "rain");
    assert_eq!(falls_as(85.0, 90.7, "methane rain"), "snow");
    assert_eq!(falls_as(275.0, 273.15, "drizzle"), "drizzle");
}

/// The Solar System's own Titan, off its record: it has the seas measured there, so it has weather, and the place its
/// card points to is under a methane downpour of drops a centimetre across that reach the ground.
#[test]
fn titan_as_measured_has_its_methane_storms() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let mut ask = |lat: serde_json::Value, lon: serde_json::Value, day: f64| {
        crate::sol_tests::send(
            &mut k,
            serde_json::json!({"op":"weather","want":"place","system":SOL,"body":format!("{SOL}/body:saturn/body:titan"),
                "lat":lat,"lon":lon,"day":day}),
        )["data"]
            .clone()
    };
    let mut seen = 0;
    for day in [0.0, 30.0, 60.0, 90.0] {
        let here = ask(10.0.into(), 20.0.into(), day);
        assert_eq!(here["now"]["falling"], "none", "{here}");
        let s = &here["storm_away"];
        if s.is_null() {
            continue;
        }
        seen += 1;
        let there = ask(
            s["lat_deg"].clone(),
            s["lon_deg"].clone(),
            day + s["in_days"].as_f64().unwrap(),
        );
        println!("{s} {}", there["now"]);
        let f = &there["now"]["falls"];
        assert_eq!(f["kind"], "rain", "{there}");
        assert_eq!(f["of"], "methane");
        assert!(f["width_m"].as_f64().unwrap() > 0.005, "{f}");
    }
    assert!(
        seen > 0,
        "a storm somewhere within ten days of one of these"
    );
}
