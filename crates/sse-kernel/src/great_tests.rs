//! VE4: a great eruption's haze cools the ground of the world it is on.

use super::*;
use crate::sol_tests::{open_sol, send, world, SOL};

const YEAR: i64 = 31_557_600;

fn at(s: i64) -> i64 {
    crate::clock::present_s() + s
}

fn address(k: &mut Kernel, name: &str) -> String {
    world(k, name)["address"].as_str().unwrap().to_string()
}

/// A world's great eruptions whose haze hangs at a date.
fn told(k: &mut Kernel, addr: &str, t: i64) -> Vec<Great> {
    let (c, e, b, _, _, w) = k.body_weather(SOL, addr, Some(t), false).unwrap();
    let c = serde_json::from_value(c).unwrap();
    k.great_eruptions(&b, &w, &c, e * 1e6 * YEAR as f64, t, 0.0)
        .unwrap()
}

/// How much cooler the whole world is for them, degrees.
fn cooling(k: &mut Kernel, addr: &str, t: i64) -> f64 {
    let all = told(k, addr, t);
    let (c, _, _, _) = k.body_conditions(SOL, addr, Some(t)).unwrap();
    let c: sse_climate::Conditions = serde_json::from_value(c).unwrap();
    let block = crate::weather::rule_block();
    let day = crate::clock::weather_day(t);
    let date = sse_weather::Date { day };
    let k = |lat: f64| {
        sse_weather::aerosols::veil_cooling_k(
            &block.aerosols,
            &block.settings,
            &c,
            date,
            &sources(&all, t, day),
            lat,
        )
    };
    // By area: the sine of latitude in equal steps.
    -(0..20)
        .map(|i| k(sse_core::math::asin((i as f64 + 0.5) / 10.0 - 1.0).to_degrees()))
        .sum::<f64>()
        / 20.0
}

#[test]
fn earths_past_holds_its_recorded_eruptions_and_no_others() {
    let mut k = open_sol(&[]);
    let earth = address(&mut k, "Earth");
    let ids = |k: &mut Kernel, day: &str, s: i64| -> Vec<String> {
        let mut v: Vec<_> = told(k, &earth, at(s)).into_iter().map(|g| g.id).collect();
        v.sort();
        assert!(v.iter().all(|i| !i.starts_with("great@")), "{day}: {v:?}");
        v
    };
    // June 1992, a year after Pinatubo.
    let june_1992 = -(7 * YEAR + YEAR / 2);
    let v = ids(&mut k, "1992", june_1992);
    assert!(v.contains(&"pinatubo-1991".to_string()), "{v:?}");
    assert!(!v.contains(&"tambora-1815".to_string()), "{v:?}");
    // Before it there was nothing of it.
    let v = ids(&mut k, "1990", -(9 * YEAR + YEAR / 2));
    assert!(!v.contains(&"pinatubo-1991".to_string()), "{v:?}");
    // The world was about 0.4 degrees cooler in 1992 (Hansen et al. 1996: 0.3 to 0.5), and has its own warmth again.
    let c = cooling(&mut k, &earth, at(june_1992));
    assert!((0.2..0.7).contains(&c), "{c}");
    let now = cooling(&mut k, &earth, at(0));
    assert!(now < 0.02, "{now}");
    // Tambora's was worse: the year without a summer.
    let t = cooling(&mut k, &earth, at(-(183 * YEAR + YEAR / 2)));
    assert!(t > c * 1.5 && t < 2.5, "{t} against {c}");
}

#[test]
fn the_weather_a_place_has_is_cooler_under_it() {
    let mut k = open_sol(&[]);
    let earth = address(&mut k, "Earth");
    let t = at(-(7 * YEAR + YEAR / 2));
    let mut ask = |sources: serde_json::Value| {
        let mut m = serde_json::json!({"op":"weather","want":"place","system":SOL,"body":earth,"lat":10.0,"lon":20.0,"at_s":t});
        if !sources.is_null() {
            m["sources"] = sources;
        }
        let r = send(&mut k, m);
        assert_eq!(r["type"], "weather_read", "{r:.600}");
        r["data"].clone()
    };
    let with = ask(serde_json::Value::Null);
    let without = ask(serde_json::json!({"eruptions": []}));
    let air = |v: &serde_json::Value| {
        (v.pointer("/now/temperature_k")
            .or(v.pointer("/temperature_k")))
        .and_then(|x| x.as_f64())
        .unwrap_or_else(|| panic!("{v:.1500}"))
    };
    let d = air(&without) - air(&with);
    assert!((0.1..1.5).contains(&d), "{d}");
    // The day alone is a date too, and a day of no year has no eruptions.
    let day = crate::clock::weather_day(t);
    assert!((date_of(None, Some(day), 4.5e9 * YEAR as f64).unwrap() - t).abs() < 60);
    assert_eq!(date_of(None, Some(10.0), 4.5e9 * YEAR as f64), None);
}

/// What a game master writes on any world is its own: a great eruption on
/// Mars's thicker twin needs no name known to the app.
#[test]
fn a_great_eruption_written_on_any_world_cools_it() {
    let f = |k: &str, v: f64| ("titan", format!("great_eruption.ours.{k}"), v);
    let facts = [
        f("from_present", -(YEAR as f64)),
        f("latitude", 0.1),
        f("longitude", 1.0),
        f("mass", 1e14),
        f("so2_mass", 1e11),
    ];
    let extra: Vec<_> = (facts.iter())
        .map(|(id, k, v)| (*id, k.as_str(), serde_json::json!(v)))
        .collect();
    let mut k = open_sol(&extra);
    let titan = address(&mut k, "Titan");
    assert!(told(&mut k, &titan, at(0)).iter().any(|g| g.id == "ours"));
    assert!(cooling(&mut k, &titan, at(0)) > 0.05);
}
