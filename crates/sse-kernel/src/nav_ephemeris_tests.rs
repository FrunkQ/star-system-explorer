//! One ephemeris for flights and the chart: a course NAV solves to a world
//! arrives where `orbits_at` (the chart) puts that world. The real Sol's
//! planets follow measured motion models with no elements written, and its
//! small bodies' elements are dated at their own epoch; NAV used to read the
//! raw facts and put Jupiter some hundred degrees from the chart's Jupiter at
//! Voyager 2's fly-by.

use crate::sol_tests::{open_sol, root, send, SOL};
use serde_json::json;

const AU: f64 = 1.495_978_707e11;

fn dist(a: &serde_json::Value, b: &serde_json::Value) -> f64 {
    (0..3)
        .map(|i| {
            let d = a[i].as_f64().unwrap() - b[i].as_f64().unwrap();
            d * d
        })
        .sum::<f64>()
        .sqrt()
}

/// The world `orbits_at` names `name`, placed at `t`: its position from the Sun.
fn chart_place(k: &mut crate::Kernel, name: &str, t: i64) -> serde_json::Value {
    let r = send(k, json!({"op":"resolved_system","system":SOL}));
    let addr = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"));
    let o = send(k, json!({"op":"orbits_at","system":SOL,"at_s":[t]}));
    o["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["address"] == addr.as_str())
        .unwrap_or_else(|| panic!("{name} not placed: {o}"))["at"][0]["r_m"]
        .clone()
}

#[test]
fn a_pack_flights_fly_by_lands_at_the_planet_the_chart_draws() {
    let mut k = open_sol(&[]);
    let log: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("store-packs/sol-today/logs/voyager-2.json")).unwrap(),
    )
    .unwrap();
    // The pack counts from the universe's present, as the app holds it.
    let r = send(
        &mut k,
        json!({"op":"hold_flights","source":"sol-today","system":SOL,"logs":[log.clone()],"count_from":"present"}),
    );
    assert_eq!(r["held"], 1, "{r}");
    let present = crate::clock::present_s();
    // Each fly-by in the log: where the craft is at that second, beside where the chart draws the world.
    let pieces = log["pieces"].as_array().unwrap();
    let mut checked = 0;
    for (to, name) in [
        ("jupiter", "Jupiter"),
        ("saturn", "Saturn"),
        ("uranus", "Uranus"),
        ("neptune", "Neptune"),
    ] {
        let p = pieces
            .iter()
            .find(|p| {
                p["state"]["course"]["to"]
                    .as_str()
                    .is_some_and(|x| x.ends_with(to))
            })
            .unwrap_or_else(|| panic!("no leg to {to}"));
        let t = present + p["state"]["course"]["arrive_s"].as_i64().unwrap();
        let s = send(&mut k, json!({"op":"ships_at","at_s":t,"system":SOL}));
        let v2 = s["ships"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["construct"] == "voyager-2")
            .unwrap_or_else(|| panic!("Voyager 2 not placed at the {name} fly-by: {s}"));
        let planet = chart_place(&mut k, name, t);
        let off = dist(&v2["r_m"], &planet) / AU;
        // A fly-by passes within a few planet radii; 0.005 AU (750,000 km) is well inside every Hill sphere here.
        // The raw facts put Voyager 2 3 AU from the chart's Jupiter; elements alone, without the motion model,
        // 0.32 AU from its Saturn after the decade of two-body drift.
        assert!(
            off < 0.005,
            "Voyager 2 is {off} AU from the chart's {name} at its fly-by"
        );
        checked += 1;
    }
    assert_eq!(checked, 4);
}
