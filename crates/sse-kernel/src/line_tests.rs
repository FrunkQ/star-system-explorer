//! Two craft on one line (AT2), through the ops a screen calls: attached,
//! line let out, spun up, spun down and let go. What each does after it is
//! let go is read from its own flight log, with nothing of the pair left.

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

/// Nose to tail along the flight: the small one's tail door is on the big one's nose.
fn attach(k: &mut Kernel) {
    done(
        k,
        json!({"op":"mount_construct","address":DROP,"on":BIG,"place":"front",
            "authored":true,"fixture":"sol","at_s":T0+100,
            "berth":{"at_m":[60.0,0.0,0.0],"x":[1.0,0.0,0.0],"y":[0.0,1.0,0.0],"out":[1.0,0.0,0.0]},
            "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
        "construct_mounted",
    );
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

fn line(k: &mut Kernel, at: i64, more: J) -> J {
    let mut v = json!({"op":"line_construct","address":DROP,"fixture":"sol","at_s":at,
        "ends":{"on":{"mass_kg":1.0,"mass_at_m":[0.0,0.0,0.0],"door_m":[50.0,0.0,0.0],"gyration_m":20.0},
                "held":{"mass_kg":1.0,"mass_at_m":[0.0,0.0,0.0],"door_m":[-10.0,0.0,0.0],"gyration_m":6.0}},
        "made":{"name":"Aramid fibre","strength_j_kg":2.083e6,"kg_m":10.0}});
    for (a, b) in more.as_object().unwrap() {
        v[a] = b.clone();
    }
    done(k, v, "line_worked")
}
fn near(k: &mut Kernel, c: &str, t: i64) -> ([f64; 3], [f64; 3]) {
    let s = ship(k, c, t);
    (v3(&s["near"]["r_m"]), v3(&s["near"]["v_m_s"]))
}
fn len(a: [f64; 3]) -> f64 {
    dot(a, a).sqrt()
}

#[test]
fn line_out_then_a_turn_then_more_line_slows_it() {
    let mut k = open();
    attach(&mut k);
    let r = line(&mut k, T0 + 200, json!({"let_out_m":140.0,"over_s":300.0}));
    let f = &r["figures"];
    // 50 m and 10 m of hull beside the line.
    assert!((f["apart_m"].as_f64().unwrap() - 200.0).abs() < 1e-6, "{f}");
    assert_eq!(f["pull_n"], 0.0);
    assert_eq!(r["notes"], json!([]), "{r}");
    let r = line(&mut k, T0 + 600, json!({"rpm":1.0,"over_s":300.0}));
    let f = r["figures"].clone();
    assert!((f["rpm"].as_f64().unwrap() - 1.0).abs() < 1e-9, "{f}");
    // The record's own masses are used, not the ends' stand-ins: 4,000 t to 110 t.
    let share = f["held_m"].as_f64().unwrap() / 200.0;
    assert!((share - 4.0e6 / 4.11e6).abs() < 1e-9, "{f}");
    let w = 2.0 * std::f64::consts::PI / 60.0;
    let pull = f["pull_n"].as_f64().unwrap();
    assert!((pull - 1.1e5 * w * w * 200.0 * share).abs() < 1e-6 * pull);
    let r = line(&mut k, T0 + 1000, json!({"let_out_m":540.0,"over_s":300.0}));
    let slow = r["figures"]["rpm"].as_f64().unwrap();
    assert!(slow < 0.6 && slow > 0.1, "{r}");
    // The picture is handed the way there: rows until it settles, then one.
    let l = ship(&mut k, DROP, T0 + 1100)["held"]["line"].clone();
    assert_eq!(l["motion"].as_array().unwrap().len(), 65);
    let l = ship(&mut k, DROP, T0 + 1400)["held"]["line"].clone();
    assert_eq!(l["motion"].as_array().unwrap().len(), 1);
    assert!((l["motion"][0]["line_m"].as_f64().unwrap() - 540.0).abs() < 1e-9);
    // Once they turned they are held against the stars, about the orbit's pole.
    assert_eq!(ship(&mut k, BIG, T0 + 700)["heading"]["of"], "sky");
}

#[test]
fn let_go_while_they_turn_each_goes_off_at_its_own_speed() {
    let mut k = open();
    attach(&mut k);
    line(&mut k, T0 + 200, json!({"let_out_m":140.0,"over_s":300.0}));
    let f = line(&mut k, T0 + 600, json!({"rpm":1.0,"over_s":300.0}))["figures"].clone();
    let t = T0 + 1000;
    // Where the pair would have been, had it stayed together.
    let (rp, vp) = near(&mut k, BIG, t);
    let r = done(
        &mut k,
        json!({"op":"release_construct","address":DROP,"push_m_s":0.5,"fixture":"sol","at_s":t}),
        "construct_released",
    );
    assert_eq!(r["logged"].as_array().unwrap().len(), 3, "{r}");
    let ((rb, vb), (rd, vd)) = (near(&mut k, BIG, t), near(&mut k, DROP, t));
    assert!(
        (len(sub(rd, rb)) - 200.0).abs() < 0.01,
        "{}",
        len(sub(rd, rb))
    );
    // Both together go on as the pair did.
    let (m, n) = (4.0e6 / 4.11e6, 1.1e5 / 4.11e6);
    let mean = |a: [f64; 3], b: [f64; 3]| [0, 1, 2].map(|i| a[i] * m + b[i] * n);
    // The shared centre is 60 m of the small one's share ahead of the big one's middle.
    let off = sub(mean(rb, rd), rp);
    assert!((len(off) - 60.0 * n).abs() < 0.01, "{off:?}");
    let dv = sub(mean(vb, vd), vp);
    assert!(len(dv) < 0.01, "{dv:?}");
    // They part at the speed the figures gave, square to the line between them.
    let apart = sub(vd, vb);
    let said = f["on_m_s"].as_f64().unwrap() + f["held_m_s"].as_f64().unwrap();
    assert!((len(apart) - said).abs() < 0.01, "{} {said}", len(apart));
    assert!(along(apart, sub(rd, rb)).abs() < 0.01);
    // Each keeps the turn it had, about the pole.
    for c in [BIG, DROP] {
        let h = ship(&mut k, c, t)["heading"].clone();
        assert!(
            (h["turn"]["hz"].as_f64().unwrap() - 1.0 / 60.0).abs() < 1e-12,
            "{h}"
        );
        let half = ship(&mut k, c, t + 30)["heading"].clone();
        let (a, b) = (v3(&h["x"]), v3(&half["x"]));
        assert!((dot(a, b) + 1.0).abs() < 1e-9, "{a:?} {b:?}");
    }
}

#[test]
fn spun_down_and_brought_in_they_part_gently() {
    let mut k = open();
    attach(&mut k);
    line(&mut k, T0 + 200, json!({"let_out_m":140.0,"over_s":300.0}));
    line(&mut k, T0 + 600, json!({"rpm":1.0,"over_s":300.0}));
    line(&mut k, T0 + 1000, json!({"rpm":0.0,"over_s":300.0}));
    let r = line(&mut k, T0 + 1400, json!({"let_out_m":0.0,"over_s":300.0}));
    assert!((r["figures"]["apart_m"].as_f64().unwrap() - 60.0).abs() < 1e-9);
    let t = T0 + 1800;
    done(
        &mut k,
        json!({"op":"release_construct","address":DROP,"push_m_s":0.5,"fixture":"sol","at_s":t}),
        "construct_released",
    );
    let ((rb, vb), (rd, vd)) = (near(&mut k, BIG, t), near(&mut k, DROP, t));
    // Only the push parts them, shared by their masses.
    assert!((len(sub(vd, vb)) - 0.5).abs() < 1e-3, "{:?}", sub(vd, vb));
    assert!((along(sub(vd, vb), sub(rd, rb)) - 0.5).abs() < 1e-3);
    assert_eq!(ship(&mut k, DROP, t)["heading"]["turn"], J::Null);
}

#[test]
fn a_line_is_refused_with_the_way_out() {
    let mut k = open();
    let r = ask(
        &mut k,
        json!({"op":"line_construct","address":DROP,"let_out_m":10.0,"at_s":T0+50}),
    );
    assert_eq!(r["code"], "line_refused", "{r}");
    assert!(r["message"].as_str().unwrap().contains("attach it first"));
    attach(&mut k);
    let r = ask(
        &mut k,
        json!({"op":"line_construct","address":DROP,"let_out_m":10.0,"at_s":T0+150}),
    );
    assert!(r["message"].as_str().unwrap().contains("ends"), "{r}");
    // More than it can hold is said, never refused.
    let r = line(
        &mut k,
        T0 + 200,
        json!({"let_out_m":140.0,"rpm":60.0,"over_s":10.0}),
    );
    assert!(
        r["notes"][0].as_str().unwrap().contains("would part"),
        "{r}"
    );
}

/// The record keeps a line's dates to the second, however old its universe.
#[test]
fn a_line_kept_in_an_old_universe_keeps_its_dates_to_the_second() {
    let old = 435_000_000_000_000_007_i64;
    let end = json!({"mass_kg":1.0e5,"mass_at_m":[0,0,0],"door_m":[9,0,0],"gyration_m":5.0});
    let p: sse_nav::pair::Pair = serde_json::from_value(json!({
        "on": end, "held": end, "at_m": [18,0,0], "x": [1,0,0], "y": [0,1,0],
        "made": {"name":"Aramid fibre","strength_j_kg":2.0e6,"kg_m":1.0},
        "line": {"from":0.0,"to":50.0,"start_s":old,"over_s":60.0},
        "momentum": {"from":0.0,"to":1.0e6,"start_s":old+3,"over_s":60.0},
        "from_s": old+5,
    }))
    .unwrap();
    let kept = crate::flights::line_fact(&p).unwrap();
    assert_eq!(crate::flights::line_read(&kept), Some(p));
}
