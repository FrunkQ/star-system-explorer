//! DS1: a craft the game master destroys, and what everybody then sees.

use crate::Kernel;
use serde_json::{json, Value as J};

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const SHIP: &str = "u:sol/construct:hauler";
const POD: &str = "u:sol/construct:pod";

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn done(k: &mut Kernel, v: J, kind: &str) -> J {
    let r = ask(k, v);
    assert_eq!(r["type"], kind, "{r}");
    r
}

/// The ship as players have it, who have been shown it.
fn as_players(k: &mut Kernel, t: i64) -> J {
    let Ok((nav, key)) = k.flight_nav(Some("sol"), None, None) else {
        panic!("no Sol fixture")
    };
    let Ok(u) = k.universe() else {
        panic!("no universe")
    };
    let shown = [SHIP.to_string()];
    let (ships, ..) = crate::flights::ships_at(
        u,
        &nav,
        key.as_deref(),
        None,
        t,
        Some(shown.as_slice()),
        None,
    );
    ships[0].clone()
}

/// A hauler in orbit: engine, tank, truss and cabin in a row, burning `fuel`.
fn open(fuel: &str) -> Kernel {
    open_at(fuel, T0)
}
fn open_at(fuel: &str, t0: i64) -> Kernel {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let read = |p: &str| -> J {
        serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
    };
    let (nav, sheet) = (
        read("packs/base-nav/pack.json"),
        read("packs/base-reference/pack.json"),
    );
    let mut k = Kernel::new();
    done(
        &mut k,
        json!({"op":"load_stack","packs":[packs["base-physics"], sheet, nav]}),
        "stack_loaded",
    );
    done(
        &mut k,
        json!({"op":"open_universe","id":"sol","seed":"stand"}),
        "universe_opened",
    );
    done(
        &mut k,
        json!({"op":"keep_design","at_s":t0,"design":{"format":"sse.design/1","id":"hauler","name":"Hauler",
            "made":{"build":{"name":"Hauler","fuels":[fuel],"parts":[
                {"key":"engine","part":"engine-rl10a-3"},
                {"key":"tank","part":"tank-4m","on":"engine","place":"front"},
                {"key":"truss","part":"truss","on":"tank","place":"front"},
                {"key":"cabin","part":"habitat-4m","on":"truss","place":"front"}]}}}}),
        "design_kept",
    );
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t0,"edits":[
            {"address":SHIP,"field":"construct.design","value":{"design":"hauler"}},
            {"address":POD,"field":"construct.mass","value":2.0e3}]}),
        "authored",
    );
    let orbit = json!({"from_s": t0, "state": {"kind": "orbit", "around": "Earth",
        "elements": {"a_m": 7.0e6, "e": 0.0, "epoch_s": t0}}, "mark": "authored"});
    done(
        &mut k,
        json!({"op":"log_flight","construct":SHIP,"piece":orbit,"at_s":t0}),
        "flight_logged",
    );
    k
}

fn at_m() -> J {
    json!({"engine":[-14.0,0.0,0.0],"tank":[-9.0,0.0,0.0],"truss":[0.0,0.0,0.0],"cabin":[9.0,0.0,0.0]})
}
fn destroy(k: &mut Kernel, cause: &str, more: J) -> J {
    let mut v = json!({"op":"destroy_craft","address":SHIP,"cause":cause,"at_m":at_m(),"fixture":"sol","at_s":T0+1000,
        "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}});
    v.as_object_mut()
        .unwrap()
        .extend(more.as_object().unwrap().clone());
    ask(k, v)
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
fn size(a: [f64; 3]) -> f64 {
    (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt()
}

#[test]
fn a_self_destruct_leaves_pieces_that_go_their_own_ways() {
    let mut k = open("hydrogen-oxygen");
    let whole = ship(&mut k, SHIP, T0 + 1600);
    let r = destroy(&mut k, "self_destruct", json!({}));
    assert_eq!(r["type"], "craft_broken", "{r}");
    assert_eq!(
        r["broken"]["cloud"]["reacted"]["mix"], "hydrogen-oxygen",
        "{r}"
    );
    assert_eq!(ship(&mut k, SHIP, T0 + 999)["broken"], J::Null);
    let first = ship(&mut k, SHIP, T0 + 1000);
    let pieces = first["broken"]["pieces"].as_array().unwrap().clone();
    // Its engine is too small to be cut off by itself, so it goes with the tank.
    assert_eq!(pieces.len(), 3, "{first}");
    // Forward is along its flight, its cabin 9 m ahead.
    let v = v3(&first["near"]["v_m_s"]);
    let cabin = pieces.iter().find(|p| p["keys"][0] == "cabin").unwrap();
    let ahead: f64 = (0..3).map(|i| v3(&cabin["r_m"])[i] * v[i] / size(v)).sum();
    assert!((ahead - 9.0).abs() < 1e-3, "{ahead}");
    // Ten seconds on, each has gone as far as its speed says.
    let then = ship(&mut k, SHIP, T0 + 1010);
    for (a, b) in pieces
        .iter()
        .zip(then["broken"]["pieces"].as_array().unwrap())
    {
        let went: Vec<f64> = (0..3)
            .map(|i| v3(&b["r_m"])[i] - v3(&a["r_m"])[i])
            .collect();
        let speed = size(v3(&a["v_m_s"]));
        assert!(
            (size([went[0], went[1], went[2]]) / 10.0 - speed).abs() < 0.02 * speed + 0.1,
            "{b}"
        );
    }
    // The middle of its mass goes on as the ship would have.
    let on = ship(&mut k, SHIP, T0 + 1600);
    for i in 0..3 {
        assert!((v3(&on["near"]["r_m"])[i] - v3(&whole["near"]["r_m"])[i]).abs() < 1.0);
    }
}

#[test]
fn it_is_the_same_break_every_time_and_can_be_taken_back() {
    let (mut a, mut b) = (open("hydrogen"), open("hydrogen"));
    let before = ship(&mut a, SHIP, T0 + 1200);
    let (x, y) = (
        destroy(&mut a, "hull", json!({})),
        destroy(&mut b, "hull", json!({})),
    );
    assert_eq!(x, y);
    assert_eq!(x["broken"]["cloud"].get("reacted"), None, "{x}");
    let again = destroy(&mut a, "hull", json!({}));
    assert_eq!(again["code"], "craft_refused", "{again}");
    // Until they are told, players see it as they last knew it.
    assert_eq!(as_players(&mut a, T0 + 1200), before);
    // Told, or taken back, long after: both are of the second it broke.
    done(
        &mut a,
        json!({"op":"amend_break","address":SHIP,"told":true,"at_s":T0+5000}),
        "break_amended",
    );
    assert_eq!(ship(&mut a, SHIP, T0 + 1200)["broken"]["told"], true);
    assert_eq!(as_players(&mut a, T0 + 1200)["broken"]["told"], true);
    done(
        &mut a,
        json!({"op":"amend_break","address":SHIP,"at_s":T0+6000}),
        "break_amended",
    );
    assert_eq!(ship(&mut a, SHIP, T0 + 1200), before);
    assert_eq!(ship(&mut a, SHIP, T0 + 9000)["broken"], J::Null);
}

#[test]
fn what_it_carries_is_let_go_first_and_a_held_craft_is_not_broken() {
    let mut k = open("hydrogen-oxygen");
    let mount = |k: &mut Kernel, a: &str, on: &str| {
        done(
            k,
            json!({"op":"mount_construct","address":a,"on":on,"place":"outside","authored":true,"fixture":"sol","at_s":T0+100,
                "berth":{"at_m":[0.0,0.0,14.0],"x":[0.0,0.0,1.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0]},
                "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
            "construct_mounted",
        )
    };
    mount(&mut k, POD, SHIP);
    let r = destroy(&mut k, "self_destruct", json!({}));
    assert_eq!(r["let_go"], json!([POD]), "{r}");
    let pod = ship(&mut k, POD, T0 + 1100);
    assert_eq!(pod["held"], J::Null, "{pod}");
    assert_eq!(pod["broken"], J::Null);
    // Nothing is attached to a wreck.
    let r = ask(
        &mut k,
        json!({"op":"mount_construct","address":POD,"on":SHIP,"place":"outside","authored":true,"fixture":"sol","at_s":T0+1200}),
    );
    assert!(r["message"].as_str().unwrap().contains("broken up"), "{r}");

    let mut k = open("hydrogen-oxygen");
    let orbit = json!({"from_s": T0, "state": {"kind": "orbit", "around": "Earth",
        "elements": {"a_m": 7.0e6, "e": 0.0, "epoch_s": T0}}, "mark": "authored"});
    done(
        &mut k,
        json!({"op":"log_flight","construct":POD,"piece":orbit,"at_s":T0}),
        "flight_logged",
    );
    mount(&mut k, SHIP, POD);
    let r = destroy(&mut k, "self_destruct", json!({}));
    assert_eq!(r["code"], "craft_refused", "{r}");
    assert!(r["message"].as_str().unwrap().contains("detach"), "{r}");
}

#[test]
fn its_limits_come_from_its_own_joints() {
    let mut k = open("hydrogen-oxygen");
    let ask_at = |k: &mut Kernel, more: J| {
        let mut v = json!({"op":"craft_limits","address":SHIP,"at_m":at_m(),"at_s":T0+1000});
        v.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        done(k, v, "craft_limits_are")["limits"].clone()
    };
    let l = ask_at(&mut k, json!({}));
    assert_eq!(l["joints"].as_array().unwrap().len(), 3, "{l}");
    let (rated, breaks) = (
        l["rated_m_s2"].as_f64().unwrap(),
        l["breaks_m_s2"].as_f64().unwrap(),
    );
    assert!(l["own_push_m_s2"].as_f64().unwrap() <= rated && rated < breaks);
    // Turning, it is nearer its limit.
    done(
        &mut k,
        json!({"op":"point_construct","address":SHIP,"rpm":6.0,"axis":[0.0,0.0,1.0],"at_s":T0+900,
            "heading":{"of":"orbit","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
        "construct_pointed",
    );
    let t = ask_at(&mut k, json!({}));
    assert!(t["breaks_m_s2"].as_f64().unwrap() < breaks, "{t}");
    let r = ask(
        &mut k,
        json!({"op":"craft_limits","address":SHIP,"push_m_s2":-1.0,"at_s":T0+1000}),
    );
    assert_eq!(r["code"], "bad_value", "{r}");
}

#[test]
fn a_craft_with_no_build_or_that_really_flew_is_refused() {
    let mut k = open("hydrogen-oxygen");
    let r = ask(
        &mut k,
        json!({"op":"craft_limits","address":POD,"at_s":T0+1000}),
    );
    assert_eq!(r["code"], "craft_refused", "{r}");
    assert!(r["message"].as_str().unwrap().contains("design"), "{r}");
}

/// A campaign's own dates are 13.8 billion years on, where a double steps
/// 64 s: the break is still found, told of and taken back on its very second.
#[test]
fn a_break_keeps_its_very_second_however_far_from_the_big_bang() {
    for t in [435_494_880_851_679_829, 435_494_880_851_679_849] {
        let mut k = open_at("hydrogen-oxygen", t - 5);
        let r = destroy(&mut k, "self_destruct", json!({"at_s": t}));
        assert_eq!(r["type"], "craft_broken", "{r}");
        assert_eq!(ship(&mut k, SHIP, t - 1)["broken"], J::Null);
        let b = ship(&mut k, SHIP, t)["broken"].clone();
        assert_eq!(
            (b["at_s"].as_i64(), &b["after_s"]),
            (Some(t), &json!(0.0)),
            "{b}"
        );
        let r = ask(
            &mut k,
            json!({"op":"amend_break","address":SHIP,"told":true,"at_s":b["at_s"]}),
        );
        assert_eq!(r["type"], "break_amended", "{r}");
        assert_eq!(as_players(&mut k, t)["broken"]["at_s"], json!(t));
    }
}
