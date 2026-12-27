//! How craft stand (AT1): a held craft is where its berth on its carrier
//! says, a released one starts from there and keeps the way it was turned,
//! and `ships_at` hands a picture everything it needs to draw both.

use crate::Kernel;
use serde_json::{json, Value as J};

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const BIG: &str = "u:sol/construct:big";
const DROP: &str = "u:sol/construct:drop";
const A_M: f64 = 6.778e6;

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn done(k: &mut Kernel, v: J, kind: &str) -> J {
    let r = ask(k, v);
    assert_eq!(r["type"], kind, "{r}");
    r
}

fn open() -> Kernel {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let nav: J = serde_json::from_str(
        &std::fs::read_to_string(root.join("packs/base-nav/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = Kernel::new();
    done(
        &mut k,
        json!({"op":"load_stack","packs":[packs["base-physics"], nav]}),
        "stack_loaded",
    );
    done(
        &mut k,
        json!({"op":"open_universe","id":"sol","seed":"stand"}),
        "universe_opened",
    );
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":T0,"edits":[
            {"address":BIG,"field":"construct.mass","value":4.0e6},
            {"address":DROP,"field":"construct.mass","value":1.1e5}]}),
        "authored",
    );
    let orbit = json!({"from_s": T0, "state": {"kind": "orbit", "around": "Earth",
        "elements": {"a_m": A_M, "e": 0.0, "epoch_s": T0}}, "mark": "authored"});
    done(
        &mut k,
        json!({"op":"log_flight","construct":BIG,"piece":orbit,"at_s":T0}),
        "flight_logged",
    );
    k
}

/// The big ship flies nose along its flight, its top away from the world;
/// the small one stands on that top by its tail, its middle 76 m ahead of the big one's and 14 m above.
fn attach(k: &mut Kernel) -> J {
    done(
        k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"outside",
            "port":"lock-front","own_port":"tail","authored":true,"fixture":"sol","at_s":T0+100,
            "berth":{"at_m":[76.0,0.0,14.0],"x":[0.0,0.0,1.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0]},
            "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
        "construct_mounted",
    )
}

fn ship(k: &mut Kernel, c: &str, t: i64) -> J {
    let r = ask(k, json!({"op":"ships_at","fixture":"sol","at_s":t}));
    r["ships"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"))
        .iter()
        .find(|s| s["construct"] == c)
        .unwrap_or_else(|| panic!("no {c}: {r}"))
        .clone()
}
fn v3(x: &J) -> [f64; 3] {
    serde_json::from_value(x.clone()).unwrap_or_else(|_| panic!("no vector: {x}"))
}
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn along(a: [f64; 3], b: [f64; 3]) -> f64 {
    dot(a, b) / dot(b, b).sqrt()
}

#[test]
fn a_held_craft_says_where_it_is_held_and_what_it_goes_round() {
    let mut k = open();
    let m = attach(&mut k);
    assert_eq!(m["mount"]["berth"]["at_m"], json!([76.0, 0.0, 14.0]), "{m}");
    let (b, d) = (ship(&mut k, BIG, T0 + 500), ship(&mut k, DROP, T0 + 500));
    assert_eq!(b["heading"]["of"], "orbit", "{b}");
    assert_eq!(b["held"], J::Null);
    assert_eq!(d["held"]["on"], BIG, "{d}");
    assert_eq!(d["held"]["berth"]["x"], json!([0.0, 0.0, 1.0]), "{d}");
    assert_eq!(d["near"]["with"], b["with"], "{d}");
    assert_eq!(d["near"]["r_m"], b["near"]["r_m"]);
    // Before it was attached nothing held it.
    assert_eq!(ship(&mut k, BIG, T0 + 50)["heading"], J::Null);
}

#[test]
fn a_released_craft_starts_from_its_port_and_keeps_its_heading() {
    let mut k = open();
    attach(&mut k);
    let t = T0 + 1000;
    let r = done(
        &mut k,
        json!({"op":"release_construct","address":DROP,"push_m_s":0.5,"fixture":"sol","at_s":t}),
        "construct_released",
    );
    assert_eq!(r["notes"], json!([]), "{r}");
    let (b, d) = (ship(&mut k, BIG, t), ship(&mut k, DROP, t));
    assert_eq!(d["held"], J::Null, "{d}");
    // Its nose is still straight out from the world.
    assert_eq!(d["heading"]["of"], "orbit", "{d}");
    let nose = v3(&d["heading"]["x"]);
    assert!((nose[0] - 1.0).abs() < 1e-12, "{nose:?}");
    let (r0, v0) = (v3(&b["near"]["r_m"]), v3(&b["near"]["v_m_s"]));
    let off = sub(v3(&d["near"]["r_m"]), r0);
    assert!((along(off, v0) - 76.0).abs() < 0.01, "{off:?}");
    assert!((along(off, r0) - 14.0).abs() < 0.01, "{off:?}");
    // The port swings round the world with the ship: 14 m higher goes faster
    // by 14 m times the turn, 76 m ahead falls inward by 76 m times it.
    let dv = sub(v3(&d["near"]["v_m_s"]), v0);
    let turn = dot(v0, v0).sqrt() / A_M;
    assert!((along(dv, v0) - 14.0 * turn).abs() < 1e-4, "{dv:?}");
    assert!((along(dv, r0) - (0.5 - 76.0 * turn)).abs() < 1e-4, "{dv:?}");
    // Ten seconds on it has cleared the port by the push it was given.
    let (b, d) = (ship(&mut k, BIG, t + 10), ship(&mut k, DROP, t + 10));
    let off = sub(v3(&d["near"]["r_m"]), v3(&b["near"]["r_m"]));
    let up = along(off, v3(&b["near"]["r_m"]));
    assert!((up - 19.0).abs() < 0.1, "{up}");
}

#[test]
fn a_heading_already_held_is_kept_and_a_crooked_berth_is_refused() {
    let mut k = open();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":T0,"edits":[
            {"address":BIG,"field":"construct.heading","value":{"of":"star","x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0]}}]}),
        "authored",
    );
    let r = ask(
        &mut k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"outside","authored":true,"at_s":T0+100,
            "berth":{"at_m":[0.0,0.0,0.0],"x":[1.0,0.0,0.0],"y":[2.0,0.0,0.0],"out":[0.0,0.0,1.0]}}),
    );
    assert_eq!(r["code"], "mount_refused", "{r}");
    attach(&mut k);
    assert_eq!(ship(&mut k, BIG, T0 + 200)["heading"]["of"], "star");
}
