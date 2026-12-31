//! A structure by one star of two takes its share off that star's light
//! alone (it was off all the light a world gets).

use crate::sol_tests::send;
use serde_json::{json, Value as J};
use sse_surface::starlight::{direct_w_m2, each_w_m2, starlight_w_m2};

const SYSTEM: &str = "u:pair/sys:1";

fn pack(name: &str) -> J {
    let p = crate::sol_tests::root().join(format!("packs/{name}/pack.json"));
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

/// Two stars this far apart, au, and the worlds the first of them kept.
fn pair(a_au: f64) -> crate::Kernel {
    let mut k = crate::Kernel::new();
    let packs = [
        "base-reference",
        "base-physics",
        "base-time",
        "base-tech",
        "base-ships",
    ];
    let r = send(&mut k, json!({"op":"load_stack","packs":packs.map(pack)}));
    assert_ne!(r["type"], "error", "{r}");
    let r = send(
        &mut k,
        json!({"op":"open_universe","id":"pair","seed":"pair"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let r = send(
        &mut k,
        json!({"op":"adopt","formation":{"seed":"pair-7","system":SYSTEM,
            "star_pins":{"primary_mass":1.0,"companions":[{"mass":0.9,"a_au":a_au,"e":0.0}]}}}),
    );
    assert!(r["events"].is_array(), "{r}");
    k
}

fn put(k: &mut crate::Kernel, star: u8, form: J) {
    let r = send(
        k,
        json!({"op":"create","under":format!("{SYSTEM}/star:{star}"),"name":"It","at_s":0,
            "design":{"id":"form","kind":"construct","label":"It","made":{"form":form}}}),
    );
    assert_eq!(r["type"], "created", "{r}");
}

/// The worlds lit by both stars: each star's light and what arrives, W/m².
fn lit(k: &mut crate::Kernel) -> Vec<(String, Vec<f64>, f64)> {
    let all = k.worlds_for_tests(SYSTEM);
    let mut v = vec![];
    for b in &all {
        let Some(each) = each_w_m2(b, b.now()).filter(|e| e.len() == 2) else {
            continue;
        };
        let sum = direct_w_m2(b, b.now()).unwrap();
        assert!((each[0] + each[1] - sum).abs() < 1e-9 * sum);
        v.push((
            b.address.to_string(),
            each,
            starlight_w_m2(b, b.now()).unwrap(),
        ));
    }
    assert!(!v.is_empty(), "no world lit by two stars");
    v
}

fn near(got: f64, want: f64) {
    assert!((got / want - 1.0).abs() < 1e-9, "{got} is not {want}");
}

#[test]
fn a_swarm_round_one_star_of_two_leaves_the_others_light_alone() {
    for star in [0u8, 1] {
        let mut k = pair(60.0);
        put(
            &mut k,
            star,
            json!({"type":"dyson-swarm","settings":{"cover":0.5,"radius_m":3.0e9}}),
        );
        let mut told = std::collections::BTreeMap::new();
        for (at, each, got) in lit(&mut k) {
            // A world lit first by the second star has its lights the other way round.
            let b = k.worlds_for_tests(SYSTEM);
            let b = b.iter().find(|b| b.address.to_string() == at).unwrap();
            let l = b.built.first().expect("it reaches every world");
            let i = l.of.map_or(0, |i| i + 1);
            assert_eq!(b.built.len(), 1, "{:?}", b.built);
            assert!((l.takes - 0.5).abs() < 0.01, "{l:?}");
            // Its own star's light halved, warmed by what the swarm gives back; the other's whole.
            near(got, each[1 - i] + each[i] * (1.0 - l.takes + l.glows));
            told.insert(at, l.takes * each[i] / (each[0] + each[1]));
        }
        let r = send(&mut k, json!({"op":"built_forms","system":SYSTEM}));
        let worlds = r["forms"][0]["worlds"].as_array().unwrap();
        assert_eq!(worlds.len(), told.len(), "{r}");
        // Told as a share of all the light there.
        for w in worlds {
            near(
                w["takes"].as_f64().unwrap(),
                told[w["address"].as_str().unwrap()],
            );
        }
    }
}

#[test]
fn a_shell_round_a_close_pair_stands_in_both_stars_light() {
    let mut k = pair(0.05);
    put(
        &mut k,
        0,
        json!({"type":"dyson-swarm","settings":{"cover":0.5,"radius_m":1.5e10}}),
    );
    for (at, each, got) in lit(&mut k) {
        let b = k.worlds_for_tests(SYSTEM);
        let b = b.iter().find(|b| b.address.to_string() == at).unwrap();
        assert_eq!(b.built.len(), 2, "{:?}", b.built);
        let glows = b.built[0].glows;
        near(got, each[0] * (0.5 + glows) + each[1] * 0.5);
    }
}
