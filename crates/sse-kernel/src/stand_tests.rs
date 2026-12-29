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

/// Told to come in over 1,000 s, from 400 m behind and 100 m below.
fn come_in(k: &mut Kernel) {
    done(
        k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"outside",
            "port":"lock-front","own_port":"tail","authored":true,"fixture":"sol","at_s":T0+100,
            "berth":{"at_m":[76.0,0.0,14.0],"x":[0.0,0.0,1.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0],
                "come":{"at_m":[-400.0,0.0,-100.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],
                    "clear_m":60.0,"over_s":1000.0}},
            "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
        "construct_mounted",
    );
}

#[test]
fn one_told_to_come_in_is_on_its_way_until_it_is_there() {
    let mut k = open();
    come_in(&mut k);
    let h = ship(&mut k, DROP, T0 + 100)["held"].clone();
    assert_eq!(h["come"]["left_s"], json!(1000.0), "{h}");
    // Where it is to stand is said plainly beside it.
    assert_eq!(h["berth"]["at_m"], json!([76.0, 0.0, 14.0]));
    assert_eq!(h["berth"]["come"], J::Null);
    let first = v3(&h["come"]["motion"][0]["at_m"]);
    let off = sub(first, [-400.0, 0.0, -100.0]);
    assert!(dot(off, off) < 1e-12, "{first:?}");
    // Half way through the last stretch it is straight out from its port.
    let h = ship(&mut k, DROP, T0 + 950)["held"].clone();
    let at = v3(&h["come"]["motion"][0]["at_m"]);
    assert!(
        (at[0] - 76.0).abs() < 1e-9 && (at[2] - 44.0).abs() < 1e-9,
        "{at:?}"
    );
    // There: held as if it had been put there.
    assert_eq!(ship(&mut k, DROP, T0 + 1100)["held"]["come"], J::Null);
}

#[test]
fn one_let_go_on_its_way_in_leaves_from_where_it_had_got_to_and_unpushed() {
    let mut k = open();
    come_in(&mut k);
    let t = T0 + 950;
    let r = ask(
        &mut k,
        json!({"op":"line_construct","address":DROP,"let_out_m":10.0,"at_s":t}),
    );
    assert!(
        r["message"].as_str().unwrap().contains("still coming in"),
        "{r}"
    );
    done(
        &mut k,
        json!({"op":"release_construct","address":DROP,"push_m_s":0.5,"fixture":"sol","at_s":t}),
        "construct_released",
    );
    let (b, d) = (ship(&mut k, BIG, t), ship(&mut k, DROP, t));
    let (r0, v0) = (v3(&b["near"]["r_m"]), v3(&b["near"]["v_m_s"]));
    let off = sub(v3(&d["near"]["r_m"]), r0);
    assert!((along(off, r0) - 44.0).abs() < 0.01, "{off:?}");
    let dv = sub(v3(&d["near"]["v_m_s"]), v0);
    let turn = dot(v0, v0).sqrt() / A_M;
    assert!((along(dv, r0) + 76.0 * turn).abs() < 1e-4, "{dv:?}");
}

/// The carrier turns three times a minute; the small one is told to match it and join, over `over_s`.
fn match_and_join(k: &mut Kernel, over_s: f64) {
    let end = |kg: f64, door: [f64; 3]| json!({"mass_kg":kg,"mass_at_m":[0.0,0.0,0.0],"door_m":door,"gyration_m":12.0});
    done(
        k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"outside",
            "port":"lock-front","own_port":"tail","authored":true,"fixture":"sol","at_s":T0+100,
            "berth":{"at_m":[76.0,0.0,0.0],"x":[0.0,0.0,1.0],"y":[0.0,1.0,0.0],"out":[1.0,0.0,0.0],
                "come":{"at_m":[-400.0,0.0,-100.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],
                    "clear_m":60.0,"over_s":over_s}},
            "ends":{"on":end(1.0, [70.0,0.0,0.0]),"held":end(1.0, [0.0,0.0,6.0])},
            "made":{"name":"aramid","strength_j_kg":2.0e6,"kg_m":10.0},
            "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0],
                "turn":{"hz":0.05,"axis":[0.0,0.0,1.0],"from_s":T0+100}}}),
        "construct_mounted",
    );
}
/// A craft's middle and nose in the frame its orbit turns with, from the big one's place, at `t`.
fn stands_at(k: &mut Kernel, t: i64) -> ([f64; 3], [f64; 3]) {
    let (b, d) = (ship(k, BIG, t), ship(k, DROP, t));
    let h = &b["heading"];
    let (x, y) = (v3(&h["x"]), v3(&h["y"]));
    let z = [
        x[1] * y[2] - x[2] * y[1],
        x[2] * y[0] - x[0] * y[2],
        x[0] * y[1] - x[1] * y[0],
    ];
    let out = |p: [f64; 3]| [0, 1, 2].map(|i| x[i] * p[0] + y[i] * p[1] + z[i] * p[2]);
    // About the line of the turn, which both tests keep to the frame's third way.
    let round = |p: [f64; 3], turns: f64| {
        let (s, c) = (turns * std::f64::consts::TAU).sin_cos();
        [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]
    };
    let held = &d["held"];
    if let Some(row) = held["come"]["motion"].get(0) {
        let n = row["turns"].as_f64().unwrap();
        return (
            out(round(v3(&row["at_m"]), n)),
            out(round(v3(&row["x"]), n)),
        );
    }
    let l = &held["line"];
    let row = &l["motion"][0];
    let n = row["turns"].as_f64().unwrap();
    let c = v3(&l["centre_m"]);
    let at = round(v3(&row["held"]["middle_m"]), n);
    (
        out([c[0] + at[0], c[1] + at[1], c[2] + at[2]]),
        out(round(v3(&row["held"]["x"]), n)),
    )
}

#[test]
fn one_that_matches_a_turning_carrier_joins_its_turn_without_a_jerk() {
    let mut k = open();
    match_and_join(&mut k, 1000.0);
    // The carrier turns by itself until the other is there.
    assert_eq!(ship(&mut k, BIG, T0 + 600)["heading"]["turn"]["hz"], 0.05);
    assert_eq!(ship(&mut k, DROP, T0 + 1099)["held"]["line"], J::Null);
    let (b, d) = (ship(&mut k, BIG, T0 + 1100), ship(&mut k, DROP, T0 + 1100));
    assert_eq!(b["heading"]["turn"], J::Null, "{b}");
    // It goes on at the same rate, now about the mass they share: the records' own, not the builds'.
    let rpm = d["held"]["line"]["figures"]["rpm"].as_f64().unwrap();
    assert!((rpm - 3.0).abs() < 1e-9, "{rpm}");
    let c = v3(&d["held"]["line"]["centre_m"]);
    assert!((c[0] - 76.0 * 1.1e5 / 4.11e6).abs() < 1e-9, "{c:?}");
    // The same point is told on the way in, so that a picture can draw back to it.
    let way = ship(&mut k, DROP, T0 + 600);
    assert_eq!(v3(&way["held"]["come"]["about_m"]), c, "{way}");
    // A second is a twentieth of a turn, the same before it is there and after.
    let mut last = stands_at(&mut k, T0 + 1097);
    for t in 1098..1104 {
        let now = stands_at(&mut k, T0 + t);
        let turned = dot(last.0, now.0) / (dot(last.0, last.0) * dot(now.0, now.0)).sqrt();
        assert!(
            turned > sse_core::math::cos(0.055 * std::f64::consts::TAU),
            "{t}: {last:?} {now:?}"
        );
        last = now;
    }
    // Let go, both keep the turn, and it leaves at the speed it was going round at.
    let t = T0 + 1200;
    done(
        &mut k,
        json!({"op":"release_construct","address":DROP,"push_m_s":0.0,"fixture":"sol","at_s":t}),
        "construct_released",
    );
    let (b, d) = (ship(&mut k, BIG, t), ship(&mut k, DROP, t));
    for s in [&b, &d] {
        assert!(
            (s["heading"]["turn"]["hz"].as_f64().unwrap() - 0.05).abs() < 1e-12,
            "{s}"
        );
    }
    let dv = sub(v3(&d["near"]["v_m_s"]), v3(&b["near"]["v_m_s"]));
    let v = 0.05 * std::f64::consts::TAU * 76.0;
    assert!((dot(dv, dv).sqrt() - v).abs() < 0.1, "{dv:?} {v}");
}

/// Side by side on one axle, like two wheels: the other comes in along the line
/// the carrier turns about, each turns about its own middle, and what joins
/// them is straight and carries nothing.
#[test]
fn one_that_joins_on_the_axle_turns_about_its_own_middle_with_no_load() {
    let mut k = open();
    // The carrier's crew are on an arm, 75 m out from the axle; the held one's are not told.
    let mut on =
        json!({"mass_kg":1.0,"mass_at_m":[0.0,0.0,0.0],"door_m":[0.0,0.0,20.0],"gyration_m":12.0});
    on["rooms_m"] = json!([[10.0, 0.0, 3.0], [75.0, 0.0, 5.0]]);
    let held =
        json!({"mass_kg":1.0,"mass_at_m":[0.0,0.0,0.0],"door_m":[0.0,0.0,-20.0],"gyration_m":12.0});
    done(
        &mut k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"outside",
            "port":"lock-top","own_port":"tail","authored":true,"fixture":"sol","at_s":T0+100,
            "berth":{"at_m":[0.0,0.0,40.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0],
                "come":{"at_m":[-100.0,0.0,300.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],
                    "clear_m":60.0,"over_s":1000.0}},
            "ends":{"on":on,"held":held},
            "made":{"name":"aramid","strength_j_kg":2.0e6,"kg_m":10.0},
            "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0],
                "turn":{"hz":0.0575,"axis":[0.0,0.0,1.0],"from_s":T0+100}}}),
        "construct_mounted",
    );
    let mid = ship(&mut k, DROP, T0 + 1000)["held"]["come"].clone();
    let at = v3(&mid["motion"][0]["at_m"]);
    assert!(
        at[0].abs() + at[1].abs() < 1e-6,
        "straight in along the axle: {mid}"
    );
    let d = ship(&mut k, DROP, T0 + 1200);
    let l = &d["held"]["line"];
    assert!(
        (l["figures"]["rpm"].as_f64().unwrap() - 3.45).abs() < 1e-9,
        "{l}"
    );
    let c = v3(&l["centre_m"]);
    let m = v3(&l["motion"][0]["held"]["middle_m"]);
    assert!(
        c[0].abs() + c[1].abs() + m[0].abs() + m[1].abs() < 1e-9,
        "{l}"
    );
    let f = l["figures"].clone();
    for none in ["pull_n", "on_m", "held_m_s2"] {
        assert!(f[none].as_f64().unwrap() < 1e-9, "{none}: {f}");
    }
    // Her crew feel what they did alone: 75 m out at 3.45 turns a minute is one g, near enough.
    let g = f["on_m_s2"].as_f64().unwrap();
    assert!((g - 9.789).abs() < 0.01, "{f}");
    // Drawn further apart along the axle, they go on at the same rate: nothing went round further out.
    done(
        &mut k,
        json!({"op":"line_construct","address":DROP,"let_out_m":30.0,"over_s":60.0,"fixture":"sol","at_s":T0+1300}),
        "line_worked",
    );
    let f = ship(&mut k, DROP, T0 + 1400)["held"]["line"]["figures"].clone();
    assert!((f["rpm"].as_f64().unwrap() - 3.45).abs() < 1e-9, "{f}");
    assert!((f["apart_m"].as_f64().unwrap() - 70.0).abs() < 1e-9, "{f}");
}

#[test]
fn one_joined_at_once_to_a_turning_carrier_turns_with_it_from_there() {
    let mut k = open();
    match_and_join(&mut k, 0.0);
    let (b, d) = (ship(&mut k, BIG, T0 + 100), ship(&mut k, DROP, T0 + 100));
    assert_eq!(b["heading"]["turn"], J::Null, "{b}");
    assert_eq!(d["held"]["come"], J::Null);
    let rpm = d["held"]["line"]["figures"]["rpm"].as_f64().unwrap();
    assert!((rpm - 3.0).abs() < 1e-9, "{rpm}");
    // One more matches the turn the two now make.
    let third = "u:sol/construct:third";
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":T0+110,"edits":[{"address":third,"field":"construct.mass","value":1.0e4}]}),
        "authored",
    );
    done(
        &mut k,
        json!({"op":"mount_construct","address":third,"on":BIG,"place":"outside","port":"lock-top",
            "authored":true,"fixture":"sol","at_s":T0+120,
            "berth":{"at_m":[0.0,0.0,20.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0],
                "come":{"at_m":[0.0,300.0,90.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],
                    "clear_m":60.0,"over_s":600.0}}}),
        "construct_mounted",
    );
    let c = ship(&mut k, third, T0 + 130)["held"]["come"].clone();
    assert!(
        (c["motion"][0]["hz"].as_f64().unwrap() + 0.05).abs() < 1e-3,
        "{c}"
    );
}

#[test]
fn a_dozen_are_held_at_once_each_at_its_own_berth_and_let_go_one_by_one() {
    let mut k = open();
    let name = |i: i64| format!("u:sol/construct:tanker-{i}");
    let berth = |i: i64| {
        json!([
            (i % 6 * 30 - 75) as f64,
            0.0,
            if i < 6 { 20.0 } else { -20.0 }
        ])
    };
    for i in 0..12 {
        done(
            &mut k,
            json!({"op":"set_authored_batch","occurred_at_s":T0,"edits":[{"address":name(i),"field":"construct.mass","value":1.0e5}]}),
            "authored",
        );
        done(
            &mut k,
            json!({"op":"mount_construct","address":name(i),"on":BIG,"place":"outside","port":format!("berth-{i}"),
                "authored":true,"fixture":"sol","at_s":T0+100+i,
                "berth":{"at_m":berth(i),"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],
                    "out":[0.0,0.0,if i < 6 { 1.0 } else { -1.0 }]},
                "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
            "construct_mounted",
        );
    }
    let t = T0 + 500;
    for i in 0..12 {
        let s = ship(&mut k, &name(i), t);
        assert_eq!(
            (&s["held"]["on"], &s["held"]["berth"]["at_m"]),
            (&json!(BIG), &berth(i)),
            "{s}"
        );
    }
    for i in [4, 9] {
        done(
            &mut k,
            json!({"op":"release_construct","address":name(i),"push_m_s":0.5,"fixture":"sol","at_s":t}),
            "construct_released",
        );
    }
    let held = (0..12)
        .filter(|i| ship(&mut k, &name(*i), t + 60)["held"] != J::Null)
        .count();
    assert_eq!(held, 10);
}

#[test]
fn a_free_craft_is_told_to_point_and_to_turn_and_goes_on_from_how_it_stands() {
    let mut k = open();
    let t = T0 + 200;
    let r = ask(
        &mut k,
        json!({"op":"point_construct","address":BIG,"rpm":2.0,"at_s":t}),
    );
    assert_eq!(r["code"], "point_refused", "{r}");
    // Told to point and, that very second, to turn: about its orbit's pole, which is its own second way here.
    done(
        &mut k,
        json!({"op":"point_construct","address":BIG,"at_s":t,"heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
        "construct_pointed",
    );
    let r = done(
        &mut k,
        json!({"op":"point_construct","address":BIG,"rpm":2.0,"over_s":60.0,"at_s":t}),
        "construct_pointed",
    );
    assert_eq!(r["heading"]["turn"]["axis"], json!([0.0, 1.0, 0.0]), "{r}");
    // Half way up it turns at half the rate; from the end, at all of it.
    let h = ship(&mut k, BIG, t + 30)["heading"].clone();
    assert_eq!(h["turn"]["from_hz"], json!(1.0 / 60.0), "{h}");
    let h = ship(&mut k, BIG, t + 60)["heading"].clone();
    assert_eq!(
        (&h["turn"]["hz"], &h["turn"]["over_s"]),
        (&json!(2.0 / 60.0), &J::Null),
        "{h}"
    );
    // One whole turn on the way up, so its nose is back along its flight.
    assert!((v3(&h["x"])[1] - 1.0).abs() < 1e-9, "{h}");
    done(
        &mut k,
        json!({"op":"point_construct","address":BIG,"rpm":0.0,"at_s":t+90}),
        "construct_pointed",
    );
    assert_eq!(ship(&mut k, BIG, t + 90)["heading"]["turn"], J::Null);
    // One that is held points as its carrier does.
    done(
        &mut k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"outside","authored":true,"fixture":"sol","at_s":t+100}),
        "construct_mounted",
    );
    let r = ask(
        &mut k,
        json!({"op":"point_construct","address":DROP,"rpm":1.0,"at_s":t+110}),
    );
    assert!(r["message"].as_str().unwrap().contains("is held by"), "{r}");
}

/// Let go between the stars, a craft has no part in what its carrier's engines do next: it drifts on at the speed they
/// had, and the carrier brakes and arrives without it.
#[test]
fn one_let_go_between_the_stars_drifts_on_at_the_speed_its_carrier_had() {
    let mut k = open();
    let (c, pc) = (sse_core::sheet::C, sse_core::sheet::PC);
    const D: i64 = 86_400;
    // 1 g to 0.8 c, a coast of 1,000 days, 1 g down.
    let (g, beta) = (9.80665, 0.8);
    let gamma = 1.0 / 0.6;
    let burn_s = gamma * beta * c / g;
    let coast_s = (1000 * D) as f64;
    let d_pc = (2.0 * (gamma - 1.0) * c * c / g + beta * c * coast_s) / pc;
    let a = T0 + 10 * D;
    let b = a + (2.0 * burn_s + coast_s).round() as i64;
    let leg = json!({ "from_s": a, "to_s": b, "mark": "planned",
        "state": { "kind": "between_stars", "leg": { "from": "u:sol/sys:a", "to": "u:sol/sys:b", "means": "flight",
            "from_pc": [1.0, 2.0, 3.0], "to_pc": [1.0, 2.0 + d_pc, 3.0], "distance_pc": d_pc, "peak_beta": beta, "coast": true } } });
    attach(&mut k);
    done(
        &mut k,
        json!({"op":"commit_flight","construct":BIG,"legs":[leg],"at_s":T0+200}),
        "flight_committed",
    );
    let now = |k: &mut Kernel, who: &str, t: i64| {
        ask(k, json!({"op":"flight_now","construct":who,"at_s":t}))["now"].clone()
    };
    let y = |w: &J| w["at_pc"][1].as_f64().unwrap() - 2.0;
    let mid = (a + b) / 2;
    let r = done(
        &mut k,
        json!({"op":"release_construct","address":DROP,"push_m_s":0.5,"at_s":mid}),
        "construct_released",
    );
    assert_eq!(r["notes"], json!([]), "{r}");
    let (big, drop) = (now(&mut k, BIG, mid), now(&mut k, DROP, mid));
    assert_eq!(big["stage"], "between_stars", "{big}");
    assert_eq!(drop["stage"], "adrift", "{drop}");
    assert_eq!(drop["at_pc"], big["at_pc"]);
    // Its speed is the carrier's and the half metre a second it was pushed off with, no more.
    let dv = scale(sub(v3(&drop["v_km_s"]), v3(&big["v_km_s"])), 1000.0);
    assert!((dot(dv, dv).sqrt() - 0.5).abs() < 1e-3, "{dv:?}");
    // A place in parsecs says they are in one spot; what it was let go at says how far apart they are, to the metre.
    let near = |k: &mut Kernel, who: &str, t: i64| {
        let r = ask(k, json!({"op":"ships_at","fixture":"sol","at_s":t}));
        let all = r["elsewhere"]
            .as_array()
            .unwrap_or_else(|| panic!("{r}"))
            .clone();
        let s = all.into_iter().find(|s| s["construct"] == who).unwrap();
        assert_eq!(s["near"]["with"], BIG, "{s}");
        (v3(&s["near"]["r_m"]), s)
    };
    let long = |r: [f64; 3]| dot(r, r).sqrt();
    let stood = (76.0_f64 * 76.0 + 14.0 * 14.0).sqrt();
    let (off, _) = near(&mut k, DROP, mid);
    assert!((long(off) - stood).abs() < 1e-6, "{off:?}");
    assert_eq!(near(&mut k, BIG, mid).0, [0.0; 3]);
    // Pushed off at half a metre a second by its own clock, the way its port faces.
    let (on, s) = near(&mut k, DROP, mid + 200);
    let went = long(sub(on, off));
    assert!((went - 0.5 * 200.0 / gamma).abs() < 1e-3, "{went}");
    assert_eq!(s["burn"], J::Null, "{s}");
    // The carrier's engines light to brake, and the one that has none goes on ahead of it.
    let braking = a + (burn_s + coast_s).round() as i64;
    let (_, big) = near(&mut k, BIG, braking + 100);
    assert_eq!(v3(&big["burn"]["along"]), [0.0, -1.0, 0.0], "{big}");
    // The carrier brakes and arrives; the other is long past.
    let t = b + 1000 * D;
    let on = beta * c * (t - mid) as f64 / pc;
    let far = now(&mut k, DROP, t);
    assert!((y(&far) - 0.5 * d_pc - on).abs() < 1e-6, "{far}");
}

fn scale(a: [f64; 3], by: f64) -> [f64; 3] {
    a.map(|x| x * by)
}
