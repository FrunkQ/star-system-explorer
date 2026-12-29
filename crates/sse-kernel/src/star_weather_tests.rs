//! A world with no air has star weather and no other: the catalogued Solar
//! System read as the card reads it.

use crate::sol_tests::{open_sol, send, SOL};
use serde_json::{json, Value};

fn place(k: &mut crate::Kernel, name: &str, lat: f64, lon: f64) -> Value {
    let r = send(k, json!({"op":"resolved_system","system":SOL}));
    let body = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .unwrap_or_else(|| panic!("no {name}"))
        .0
        .clone();
    let r = send(
        k,
        json!({"op":"weather","want":"place","system":SOL,"body":body,"lat":lat,"lon":lon,"day":10.0,"height_m":0.0}),
    );
    assert_eq!(r["type"], "weather_read", "{name}: {r}");
    println!(
        "{name}: {} K, {}",
        r["data"]["now"]["temperature_k"], r["data"]["airless"]
    );
    r["data"].clone()
}

#[test]
fn the_moon_has_a_hot_noon_no_storm_and_what_space_sends_it() {
    let mut k = open_sol(&[]);
    let d = place(&mut k, "Moon", 5.0, 24.7);
    assert_eq!(d["coming"], json!([]));
    assert_eq!(d["now"]["falling_mm_day"], 0.0);
    let a = &d["airless"];
    let t: Vec<f64> = serde_json::from_value(a["ground_k"].clone()).unwrap();
    let noon = t[t.len() / 2];
    let coldest = t.iter().fold(f64::INFINITY, |a, x| a.min(*x));
    // Diviner's equator: 387 to 397 K at noon, about 95 K before dawn (Williams et al. 2017).
    assert!((365.0..400.0).contains(&noon), "{noon}");
    assert!((80.0..130.0).contains(&coldest), "{coldest}");
    // Measured on the Moon's far side: 1.37 mSv a day (Zhang et al. 2020).
    let dose = a["dose_sv_s"].as_f64().unwrap() * 86_400.0 * 1000.0;
    assert!((0.6..2.5).contains(&dose), "{dose} mSv a day");
    assert!((2.0e5..8.0e5).contains(&a["wind"]["speed_m_s"].as_f64().unwrap()));
    // A suit at every hour, too cold without it by night and too hot by day, and the radiation is counted.
    let o = &d["outside"];
    assert_eq!(o["class"], "habitable/pressure-suit", "{o}");
    assert_eq!(o["not_counted"], json!([]));
    let each = o["by_hour"].as_array().unwrap();
    assert!(
        each.len() > 1 && each.iter().all(|v| v["class"] == o["class"]),
        "{o}"
    );
    // Outside Earth's bubble for most of its month.
    assert!(a["wind"].get("kept_off_by").is_none(), "{a}");
    assert!(a["dust"]["kg_m2_s"].as_f64().unwrap() > 0.0);
    // New craters of 10 m or more over the whole Moon: about 180 a year seen (Speyerer et al. 2016); the history's
    // plain cube law gives fewer.
    let year = a["craters"]["per_km2_s"].as_f64().unwrap() * 3.793e7 * 3.15576e7;
    assert!((10.0..1000.0).contains(&year), "{year} a year");
}

#[test]
fn the_pressure_decides_and_never_the_name() {
    let mut k = open_sol(&[]);
    for name in ["Mars", "Titan", "Earth"] {
        assert!(place(&mut k, name, 5.0, 0.0).get("airless").is_none());
    }
    let mercury = place(&mut k, "Mercury", 5.0, 0.0);
    assert!(mercury["airless"]["ground_k"][24].as_f64().unwrap() > 500.0);
    // Its noon is past what a suit takes; its night is not.
    let o = &mercury["outside"];
    let at = |h: usize| &o["by_hour"][o["hour"][h].as_u64().unwrap() as usize]["class"];
    assert_eq!(o["class"], "habitable/sealed-habitat", "{o}");
    assert_eq!(at(24), "habitable/sealed-habitat", "{o}");
    assert_eq!(at(0), "habitable/pressure-suit", "{o}");
    // Europa rides inside Jupiter's belts, whose dose nothing here counts, so none is claimed.
    let europa = place(&mut k, "Europa", 5.0, 0.0);
    let dose = json!(["surface radiation dose"]);
    assert_eq!(europa["outside"]["not_counted"], dose);
    let europa = &europa["airless"];
    assert_eq!(europa["belts_of"], "Jupiter");
    assert!(europa.get("dose_sv_s").is_none());
    assert_eq!(europa["wind"]["kept_off_by"], "Jupiter");
    // The Moon given air has weather again.
    let mut k = open_sol(&[("moon", "atmosphere.surface_pressure", 5.0e4.into())]);
    assert!(place(&mut k, "Moon", 5.0, 24.7).get("airless").is_none());
}

/// The ground under that Moon is broken by the same day: its swing is the day's, not nothing and not a guess.
#[test]
fn the_ground_swings_by_the_same_day() {
    let mut k = open_sol(&[]);
    let r = send(&mut k, json!({"op":"resolved_system","system":SOL}));
    let facts = r["facts"].as_object().unwrap();
    for (name, low, high) in [("Moon", 130.0, 190.0), ("Europa", 5.0, 60.0)] {
        let body = facts.iter().find(|(_, f)| f["name"] == name).unwrap().0;
        let r = send(
            &mut k,
            json!({"op":"read_ground_character","system":SOL,"body":body,"quick":true,"points":[[5.0, 24.7]]}),
        );
        let swing = r["ground"]["points"][0]["character"]["swing_k"].as_f64();
        let swing = swing.unwrap_or_else(|| panic!("{name}: {r}"));
        println!("{name}: swing {swing} K");
        assert!((low..high).contains(&swing), "{name}: {swing}");
    }
}
