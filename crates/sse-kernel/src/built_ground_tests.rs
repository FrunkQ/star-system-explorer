//! MG16: designed ground by the catalogued Sun, against figures from outside
//! the code.

use crate::sol_tests::{open_sol, send, SOL};
use serde_json::{json, Value as J};

fn tried(k: &mut crate::Kernel, form: J) -> (J, String) {
    let sun = format!("{SOL}/star:sun");
    let r = send(
        k,
        json!({"op":"built_ground","system":SOL,"try_at":sun,"try_form":form}),
    );
    assert_eq!(r["type"], "built_ground_is", "{r}");
    (
        r["ground"].clone(),
        r["map"].as_str().unwrap_or("").to_string(),
    )
}

fn near(got: &J, want: f64, share: f64) {
    let x = got.as_f64().unwrap_or(f64::NAN);
    assert!((x / want - 1.0).abs() < share, "{x} is not {want}");
}

fn share(g: &J, label: &str) -> f64 {
    let kinds = g["kinds"].as_array().unwrap();
    let k = kinds.iter().find(|k| k["label"] == label);
    k.map_or(0.0, |k| k["share"].as_f64().unwrap())
}

#[test]
fn a_ringworlds_floor_is_mild_green_and_feeds_more_than_anyone_can_count() {
    let mut k = open_sol(&[]);
    let (g, map) = tried(&mut k, json!({"type":"ringworld"}));
    assert_eq!(g["lie"], "ring");
    // 1.2 of the Sun's warm orbit round and 1.6 million km wide.
    let round = g["round_m"].as_f64().unwrap();
    near(&g["area_m2"], round * 1.6e9, 1e-9);
    // One stretch in base64: four letters for three cells.
    assert_eq!(map.len(), (1024 * 128usize).div_ceil(3) * 4);
    // The middle belt from its light by hand: (0.7 S / 0.61 sigma)^(1/4).
    let b = &g["belts"][0];
    let s = b["light_w_m2"].as_f64().unwrap();
    near(
        &b["t_k"],
        (0.7 * s / 0.61 / 5.670374e-8).sqrt().sqrt(),
        1e-4,
    );
    // Laid out for varied life its edges are colder.
    let edge = g["belts"][5]["t_k"].as_f64().unwrap();
    assert!(edge < b["t_k"].as_f64().unwrap() - 10.0, "{edge}");
    assert_eq!(g["says"], J::Null, "{g}");
    // The Sun's plants are green.
    let rgb = &g["plants"]["rgb"];
    assert!(rgb[1].as_f64() > rgb[0].as_f64() && rgb[1].as_f64() > rgb[2].as_f64());
    // Three thousand million Earths' worth of crops could not feed fewer.
    assert!(g["people"].as_f64().unwrap() > 1e17, "{}", g["people"]);
    let all: f64 = (g["zones"].as_array().unwrap().iter())
        .map(|z| z["share"].as_f64().unwrap())
        .sum();
    assert!((all - 1.0).abs() < 1e-9, "{all}");
    near(
        &json!(share(&g, "sea") + share(&g, "frozen sea")),
        0.35,
        1e-9,
    );
}

#[test]
fn the_efficient_plan_feeds_more_and_the_varied_one_has_more_kinds_of_country() {
    let mut k = open_sol(&[]);
    let mut at = |v: f64| tried(&mut k, json!({"type":"ringworld","settings":{"varied":v}})).0;
    let (lean, wild) = (at(0.0), at(1.0));
    let of = |g: &J| {
        (
            g["people"].as_f64().unwrap(),
            g["kinds"].as_array().unwrap().len(),
        )
    };
    assert!(
        of(&lean).0 > 4.0 * of(&wild).0,
        "{:?} {:?}",
        of(&lean),
        of(&wild)
    );
    assert!(
        of(&wild).1 > of(&lean).1,
        "{} {}",
        lean["kinds"],
        wild["kinds"]
    );
}

#[test]
fn a_spun_dyson_sphere_has_a_strip_and_a_still_one_has_no_ground() {
    let mut k = open_sol(&[]);
    let (none, map) = tried(&mut k, json!({"type":"dyson-sphere"}));
    assert!(none.is_null() && map.is_empty());
    let form = |au: f64| json!({"type":"dyson-sphere","settings":{"gravity_g":1.0,"radius_m":au * 1.495978707e11}});
    let (g, _) = tried(&mut k, form(2.8));
    assert_eq!(g["lie"], "strip");
    // Up the side to half the air: the climb is H ln 2, and the way there
    // sqrt(2 R h), from each side of the middle.
    let h = g["thins_m"].as_f64().unwrap() * std::f64::consts::LN_2;
    near(
        &g["wide_m"],
        2.0 * (2.0 * 2.8 * 1.495978707e11 * h).sqrt(),
        0.002,
    );
    // The air at its edge is half as thick and it is cold up there.
    let e = &g["belts"][5];
    assert!(e["air"].as_f64().unwrap() < 0.6 && e["air"].as_f64().unwrap() > 0.5);
    // Closer in, the rest of the shell shines back and it is an oven.
    let (hot, _) = tried(&mut k, form(1.5));
    assert!(
        hot["says"][0].as_str().unwrap().contains("too hot"),
        "{}",
        hot["says"]
    );
}

#[test]
fn a_birch_planet_lives_by_its_lamps() {
    let mut k = open_sol(&[]);
    let mut lit = |w: f64| {
        tried(
            &mut k,
            json!({"type":"birch-planet","settings":{"lamps_w_m2":w}}),
        )
        .0
    };
    let g = lit(340.0);
    assert_eq!(g["lie"], "ball");
    near(&g["gravity_m_s2"], 9.80665, 0.2);
    // This close round the Sun its heat comes up from below: nothing grows there.
    assert_eq!(g["people"], 0.0);
    assert!(share(&g, "bare hot ground") > 0.9);
    // It is told that going out to where it is mild leaves nobody any weight.
    let said = g["says"][0].as_str().unwrap().to_string();
    assert!(
        said.contains("too hot") && said.contains("almost nothing (0.0001"),
        "{said}"
    );
    let far = |k: &mut crate::Kernel, au: f64| {
        let f = json!({"type":"birch-planet","settings":{"radius_m":au * 1.495978707e11}});
        tried(k, f).0["says"].to_string()
    };
    let dark = lit(0.0);
    assert!(dark["belts"][0]["t_k"].as_f64() < g["belts"][0]["t_k"].as_f64());
    let out = far(&mut k, 2.4);
    assert!(out.contains("weigh almost nothing here"), "{out}");
    // Out there the Sun's own light is less than the lamps give.
    assert!(out.contains("more light than all the heat"), "{out}");
    assert!(!said.contains("more light than all the heat") && said.contains("round a black hole"));
    assert!(!far(&mut k, 0.03).contains("almost nothing here"));
}

/// Alex, 31 Dec 2026: round a black hole, or a star that has gone cold. The
/// test is light for its mass: at 1 g, a sun giving 4.1e22 W warms the ground
/// by 240 W/m2, what the Earth takes in.
#[test]
fn round_something_heavy_and_dark_a_birch_planet_is_mild_at_one_g() {
    for (watts, t_k, lamps) in [(0.0, 0.0, 340.0), (4.1e22, 4000.0, 100.0)] {
        let mut k = open_sol(&[]);
        let sun = format!("{SOL}/star:sun");
        for (field, value) in [
            ("star.luminosity", watts),
            ("star.effective_temperature", t_k),
        ] {
            let r = send(
                &mut k,
                json!({"op":"set_authored","edit":{"address":sun,"field":field,"value":value,"occurred_at_s":0}}),
            );
            assert_eq!(r["type"], "authored", "{r}");
        }
        let form = json!({"type":"birch-planet","settings":{"lamps_w_m2":lamps}});
        let g = tried(&mut k, form).0;
        near(&g["gravity_m_s2"], 9.80665, 0.2);
        assert_eq!(
            g["says"].as_array().map_or(0, Vec::len),
            0,
            "{watts}: {} {}",
            g["says"],
            g["belts"]
        );
        assert!(g["people"].as_f64().unwrap() > 1e12, "{}", g["people"]);
    }
}
