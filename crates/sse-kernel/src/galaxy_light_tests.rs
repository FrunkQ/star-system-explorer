//! UR2: a galaxy's light as a scene node. Its summary is the sum of its
//! parts, its parts close on the galaxy's own history, its light sits where
//! measured galaxies put it, and a torn satellite's stars shine.

use crate::Kernel;
use serde_json::{json, Value};

fn open(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = k.handle_json(&format!(
        r#"{{"op":"open_universe","id":"{seed}","seed":"{seed}"}}"#
    ));
    assert!(r.contains("universe_opened"), "{r}");
    k
}

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

#[test]
fn the_summary_is_its_parts_and_the_parts_close_on_the_history() {
    let mut k = open("g3");
    let r = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":1}),
    );
    assert_eq!(r["type"], "scene_noded", "{r}");
    let n = &r["node"];
    assert_eq!(n["kind"], "galaxy");
    let sum = f(&n["summary"]["seen_w"]);
    let mut parts = 0.0;
    let (mut rings, mut remains, mut sats) = (0, 0, 0);
    for c in n["children"].as_array().unwrap() {
        match c["part"].as_str().unwrap() {
            "ring" => {
                rings += 1;
                parts += f(&c["young"]["seen_w"]) + f(&c["old"]["seen_w"]);
            }
            "bulge" => parts += f(&c["light"]["seen_w"]),
            "remains" => {
                remains += 1;
                parts += f(&c["per_msun"]["seen_w"]) * f(&c["stars_msun"]);
            }
            "satellite" => {
                sats += 1;
                parts += f(&c["light"]["seen_w"]);
                // A whole dwarf sits round its host, inside a few hundred kpc.
                let at = c["at_kpc"].as_array().unwrap();
                let r = at.iter().map(|x| f(x) * f(x)).sum::<f64>().sqrt();
                assert!(r < 1000.0 && f(&c["half_kpc"]) > 0.0, "{c}");
            }
            p => panic!("unknown part {p}"),
        }
    }
    assert!(rings >= 10, "{rings} rings");
    // Exact up to rounding: the summary is made from the same parts.
    assert!(
        (parts / sum - 1.0).abs() < 1.0e-9,
        "parts {parts} vs summary {sum}"
    );
    // Closure: the rings and bulge before dust against the galaxy's history.
    let share = f(&n["closure"]["share"]);
    assert!(
        (0.8..1.25).contains(&share),
        "closure {share}: {}",
        n["closure"]
    );
    // A Milky-Way-like galaxy shines at a few times 10¹⁰ L☉ in visible
    // light (Licquia, Newman and Bershady 2016, about 3e10 L☉ in V; a wide
    // window, since this galaxy is grown, not measured). The Sun as the eye
    // weighs it: 3.828e26 W × 93 lm/W over 683 lm/W.
    let l_sun_seen = 3.828e26 * 93.0 / 683.0;
    let l = sum / l_sun_seen;
    assert!(
        (3.0e9..2.0e11).contains(&l),
        "{l:e} L☉ seen, after dust; remains {remains}"
    );
    eprintln!(
        "home: {l:e} L☉ seen, closure {share}, {rings} rings, {remains} remains, {sats} satellites"
    );
    // A Milky-Way-sized host keeps some whole dwarfs round it (the Milky Way
    // has dozens; Drlica-Wagner et al. 2020).
    assert!(sats >= 1, "no satellites");
}

#[test]
fn a_named_galaxy_and_a_summary_alone_agree_and_bad_asks_are_refused() {
    let mut k = open("g3");
    let a = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/halo:milky-way-like"}),
    );
    assert_eq!(a["type"], "scene_noded", "{a}");
    assert!(a["node"].get("children").is_none(), "detail 0 has no parts");
    let b = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/halo:milky-way-like","detail":1}),
    );
    assert_eq!(a["node"]["summary"], b["node"]["summary"]);
    // Earlier, fewer stars have formed and the young share is larger.
    let early = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/halo:milky-way-like","at_s":126230400000000000_i64}),
    );
    assert!(f(&early["node"]["summary"]["stars_msun"]) < f(&a["node"]["summary"]["stars_msun"]));
    let bad = send(&mut k, json!({"op":"scene_node","address":"sys:sol"}));
    assert_eq!(bad["code"], "bad_address", "{bad}");
    let deep = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":2}),
    );
    assert_eq!(deep["code"], "bad_request", "{deep}");
}
