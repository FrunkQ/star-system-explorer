//! Built things on a world's ground (CP1, CP2, GC2): where a landed craft
//! stands is said with it, a wreck says what brought it down, a craft taken
//! back is nowhere, and a deck is judged in place of the bare ground.

use serde_json::json;
use std::path::PathBuf;

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn kernel() -> crate::Kernel {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op":"load_stack","packs":[packs["rpg-templates"]]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        json!({"op":"open_universe","id":"kestrel","seed":"k"}),
    );
    k
}

#[test]
fn a_landed_craft_says_where_it_stands_and_a_wreck_what_wrecked_it() {
    let mut k = kernel();
    let c = send(
        &mut k,
        json!({"op":"create","template":"freighter","under":"u:kestrel/sys:0","name":"Dry Heron","at_s":0}),
    );
    let c = c["address"]
        .as_str()
        .unwrap_or_else(|| panic!("{c}"))
        .to_string();
    let place = "Mars/feature:@heron-field";
    let r = send(
        &mut k,
        json!({"op":"log_flight","construct":c,"at_s":100,"piece":{"from_s":100,"mark":"authored",
            "state":{"kind":"landed","body":"Mars","lat_deg":12.5,"lon_deg":-40.25,"place":place,"wrecked":"came down in a dust storm"}}}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let at = |k: &mut crate::Kernel| {
        send(k, json!({"op":"ships_at","at_s":200,"fixture":"sol"}))["ships"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["construct"] == c.as_str())
            .cloned()
    };
    let s = at(&mut k).expect("it is there");
    assert_eq!(
        s["ground"],
        json!({"lat_deg":12.5,"lon_deg":-40.25,"place":place,"wrecked":"came down in a dust storm"})
    );
    assert!(s["words"].as_str().unwrap().starts_with("wrecked"), "{s}");
    // Undo withdraws it; Redo brings it back as it was.
    let w = send(&mut k, json!({"op":"withdraw","address":c,"at_s":300}));
    assert_ne!(w["type"], "error", "{w}");
    assert!(at(&mut k).is_none(), "taken back");
    let w = send(&mut k, json!({"op":"restore","address":c,"at_s":301}));
    assert_ne!(w["type"], "error", "{w}");
    assert!(at(&mut k).is_some(), "back again");
}

#[test]
fn what_stands_on_an_imported_moon_is_placed_there() {
    // An SSE3 save's moon has an address of its own that names no planet.
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op":"adopt","import_v3":include_str!("../../../tests/fixtures/v3/synthetic-sol.json")}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    let sys = "u:kestrel/sys:@sn-sol";
    let moon = format!("{sys}/body:@moon");
    let c = send(
        &mut k,
        json!({"op":"create","template":"freighter","under":moon,"name":"Carrier","at_s":0}),
    );
    let c = c["address"]
        .as_str()
        .unwrap_or_else(|| panic!("{c}"))
        .to_string();
    let r = send(
        &mut k,
        json!({"op":"log_flight","construct":c,"at_s":100,"piece":{"from_s":100,"mark":"authored",
            "state":{"kind":"landed","body":moon,"lat_deg":0.0,"lon_deg":0.0}}}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let r = send(&mut k, json!({"op":"ships_at","at_s":200,"system":sys}));
    let s = r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["construct"] == c.as_str())
        .unwrap_or_else(|| panic!("it is listed as elsewhere: {r}"));
    assert_eq!(s["with"], moon.as_str());
    assert!(s["stood_in"].is_null(), "at the moon, not its planet: {s}");
    assert!(s["ground"].is_object() && s["r_m"].is_array(), "{s}");
}

#[test]
fn a_driven_vehicle_is_along_its_way_and_then_where_it_stopped() {
    let mut k = kernel();
    let c = send(
        &mut k,
        json!({"op":"create","template":"freighter","under":"u:kestrel/sys:0","name":"Buggy","at_s":0}),
    );
    let c = c["address"].as_str().unwrap().to_string();
    let log = |k: &mut crate::Kernel, from: i64, state: serde_json::Value| {
        send(
            k,
            json!({"op":"log_flight","construct":c,"at_s":from,"piece":{"from_s":from,"mark":"authored","state":state}}),
        )
    };
    // Put down and driven off in the same second: the drive is what counts.
    let r = log(
        &mut k,
        100,
        json!({"kind":"landed","body":"Mars","lat_deg":0.0,"lon_deg":0.0,"faces_deg":90.0}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let r = log(
        &mut k,
        100,
        json!({"kind":"landed","body":"Mars","lat_deg":0.01,"lon_deg":0.0,"faces_deg":0.0,"drove":[[0.0,0.0,0.0],[600.0,0.01,0.0]],"drove_mj":0.06}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let at = |k: &mut crate::Kernel, t: i64| {
        send(k, json!({"op":"ships_at","at_s":t,"fixture":"sol"}))["ships"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["construct"] == c.as_str())
            .cloned()
            .expect("it is there")["ground"]
            .clone()
    };
    let half = at(&mut k, 400);
    assert_eq!(half["driving"], true, "{half}");
    assert!(
        (half["lat_deg"].as_f64().unwrap() - 0.005).abs() < 1e-9,
        "{half}"
    );
    assert_eq!(
        at(&mut k, 800),
        json!({"lat_deg":0.01,"lon_deg":0.0,"faces_deg":0.0})
    );
    // Flown there by hand (GV3): as high over the ground as it was then, and down at the end.
    let r = log(
        &mut k,
        1000,
        json!({"kind":"landed","body":"Mars","lat_deg":0.0,"lon_deg":0.0,"faces_deg":180.0,"drove":[[0.0,0.01,0.0],[100.0,0.005,0.0],[200.0,0.0,0.0]],"flew_m":[0.0,40.0,0.0]}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let up = at(&mut k, 1050)["up_m"].as_f64().unwrap();
    assert!((up - 20.0).abs() < 1e-9, "{up}");
    assert!(at(&mut k, 1300)["up_m"].is_null());
    let r = log(
        &mut k,
        1400,
        json!({"kind":"landed","body":"Mars","lat_deg":0.0,"lon_deg":0.0,"drove":[[0.0,0.0,0.0],[9.0,0.001,0.0]],"flew_m":[0.0]}),
    );
    assert_eq!(r["type"], "error", "a height for each point: {r}");
    let r = log(
        &mut k,
        900,
        json!({"kind":"landed","body":"Mars","lat_deg":0.0,"lon_deg":0.0,"drove":[[0.0,0.0,0.0]]}),
    );
    assert_eq!(r["type"], "error", "one point is no drive: {r}");
}

#[test]
fn something_afloat_keeps_its_level_and_goes_round_with_the_wind() {
    let mut k = kernel();
    let c = send(
        &mut k,
        json!({"op":"create","template":"freighter","under":"u:kestrel/sys:0","name":"Tern","at_s":0}),
    );
    let c = c["address"].as_str().unwrap().to_string();
    let r = send(
        &mut k,
        json!({"op":"log_flight","construct":c,"at_s":100,"piece":{"from_s":100,"mark":"authored",
            "state":{"kind":"aloft","body":"Saturn","lat_deg":10.0,"lon_deg":170.0,"epoch_s":100,"p_bar":7.0,"z_m":-90000.0,"drift_deg_day":20.0}}}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    let s = send(
        &mut k,
        json!({"op":"ships_at","at_s":100 + 86_400,"fixture":"sol"}),
    )["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["construct"] == c.as_str())
        .cloned()
        .expect("it is there");
    assert_eq!(s["kind"], "aloft");
    assert_eq!(s["with"], "Saturn");
    // Twenty degrees on in a day, past the far side of the world.
    assert_eq!(
        s["aloft"],
        json!({"lat_deg":10.0,"lon_deg":-170.0,"p_bar":7.0,"z_m":-90000.0})
    );
    assert!(s.get("ground").is_none(), "{s}");
    assert_eq!(s["words"], "afloat in the air of Saturn at 7 bar");
    let now = send(
        &mut k,
        json!({"op":"flight_now","construct":c,"at_s":200,"fixture":"sol"}),
    );
    assert_ne!(now["type"], "error", "{now}");
}

#[test]
fn a_design_can_be_placed_with_no_template() {
    let mut k = kernel();
    let make = |k: &mut crate::Kernel, ask: serde_json::Value| {
        let mut q = json!({"op":"create","under":"u:kestrel/sys:0","at_s":0});
        for (f, v) in ask.as_object().unwrap() {
            q[f] = v.clone();
        }
        send(k, q)
    };
    let c = make(
        &mut k,
        json!({"design":{"id":"landing-pad","kind":"site","label":"Landing pad"},"name":"Pad 2"}),
    );
    let a = c["address"].as_str().unwrap_or_else(|| panic!("{c}"));
    // The universe has sites of its own, so the table's stand under `@`.
    assert_eq!(a, "u:kestrel/sys:0/site:@1");
    let a = a.parse::<sse_core::Address>().unwrap();
    let u = k.universe().ok().unwrap();
    let st = u.chronicle.state_at(crate::UniverseTime::seconds(1));
    let f = format!("{:?}", st.get(&a, "construct.design"));
    assert!(f.contains("landing-pad"), "{f}");
    // One of its kind says what it is made of, and keeps that in place of a design's id (BM1).
    let c = make(
        &mut k,
        json!({"design":{"id":"base","kind":"site","label":"Base","made":{"build":{"format":"sse.build/1","name":"Base","parts":[{"key":"hub","part":"room-command"}]}}},"name":"Deep"}),
    );
    let b = c["address"].as_str().unwrap_or_else(|| panic!("{c}"));
    let b = b.parse::<sse_core::Address>().unwrap();
    let u = k.universe().ok().unwrap();
    let st = u.chronicle.state_at(crate::UniverseTime::seconds(1));
    let f = format!("{:?}", st.get(&b, "construct.design"));
    assert!(f.contains("room-command"), "{f}");
    // Both, or neither, is no ask at all; a kind that cannot be an address is refused.
    for bad in [
        json!({}),
        json!({"template":"freighter","design":{"id":"x","kind":"site","label":"X"}}),
        json!({"design":{"id":"x","kind":"Big Site","label":"X"}}),
    ] {
        assert_eq!(make(&mut k, bad.clone())["type"], "error", "{bad}");
    }
}

#[test]
fn a_deck_is_judged_in_place_of_the_bare_ground() {
    let mut k = crate::Kernel::new();
    let mut ask = |deck: serde_json::Value| {
        let mut q = json!({"op":"plan_descent","fixture":"Moon","quick":true,"lander":"moon-lander","lat_deg":-43.0,"lon_deg":-11.0});
        if !deck.is_null() {
            q["deck"] = deck;
        }
        send(&mut k, q)
    };
    let level = |r: &serde_json::Value, kind: &str| {
        r["descent"]["hazards"]
            .as_array()
            .unwrap_or_else(|| panic!("{r}"))
            .iter()
            .find(|h| h["kind"] == kind)
            .map(|h| h["level"].as_str().unwrap().to_string())
    };
    let bare = ask(serde_json::Value::Null);
    assert!(level(&bare, "roughness").is_some());
    assert!(level(&bare, "strength").is_none());
    let good = ask(json!({"name":"Pad 2","rated_kg":100000.0,"radius_m":12.0,"height_m":1.0}));
    assert_eq!(level(&good, "slope").as_deref(), Some("ok"));
    assert_eq!(level(&good, "strength").as_deref(), Some("ok"));
    assert!(level(&good, "roughness").is_none());
    assert_eq!(
        good["descent"]["verdict"], "landed",
        "{}",
        good["descent"]["verdict"]
    );
    assert_eq!(good["descent"]["deck"]["name"], "Pad 2");
    // Too weak a deck: a danger, said, never a refusal.
    let weak = ask(json!({"name":"Pad 2","rated_kg":100.0,"radius_m":12.0}));
    assert_eq!(level(&weak, "strength").as_deref(), Some("danger"));
    assert_eq!(weak["descent"]["verdict"], "landed-on-a-bad-site");
    let wrong = ask(json!({"name":"Pad 2","rated_kg":0.0,"radius_m":12.0}));
    assert_eq!(wrong["type"], "error");
}

/// DG1: a landing is judged on the ground as it has been worked, from the
/// date it was; taking the work away gives back the ground that was there.
#[test]
fn a_landing_is_judged_on_ground_as_dug_and_levelled() {
    let mut k = crate::Kernel::new();
    let base: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(crate::sol_tests::root().join("packs/base-physics/pack.json"))
            .unwrap(),
    )
    .unwrap();
    let mut ok = |q: serde_json::Value| {
        let r = send(&mut k, q);
        assert_ne!(r["type"], "error", "{r}");
        r
    };
    ok(json!({"op":"load_stack","packs":[base]}));
    ok(json!({"op":"open_universe","id":"dg1","seed":"dg1"}));
    let sys = "u:dg1/sys:40";
    ok(
        json!({"op":"adopt","formation":{"seed":"kernel-form-6","system":sys,"star_pins":{"primary_mass":1.0}}}),
    );
    let body = format!("{sys}/body:0");
    let slope = |r: &serde_json::Value| {
        let h = r["descent"]["hazards"].as_array().unwrap();
        h.iter().find(|h| h["kind"] == "slope").unwrap()["why"].to_string()
    };
    let plan = |at_s: i64| json!({"op":"plan_descent","system":sys,"body":body,"quick":true,"lander":"moon-lander","lat_deg":-43.0,"lon_deg":-11.0,"at_s":at_s});
    let bare = ok(plan(1000));
    // A dome with its flank under the site, then a wide floor levelled through it.
    ok(
        json!({"op":"set_groundwork","world":body,"id":"ground-1","shape":{"line":[[-43.0,-11.0]],"half_width_m":0.0,"side_m":400.0,"change":{"by_m":300.0}},"at_s":100}),
    );
    ok(
        json!({"op":"set_groundwork","world":body,"id":"ground-2","shape":{"line":[[-43.0,-11.0]],"half_width_m":3000.0,"side_m":100.0,"change":{"to_m":[50.0]}},"at_s":200}),
    );
    let domed = ok(plan(150));
    let floor = ok(plan(1000));
    assert_ne!(slope(&bare), slope(&domed));
    assert!(
        slope(&floor).starts_with("\"0.0° across"),
        "{}",
        slope(&floor)
    );
    assert_ne!(slope(&floor), slope(&domed));
    assert_eq!(slope(&ok(plan(50))), slope(&bare), "before anyone dug");
    for id in ["ground-1", "ground-2"] {
        ok(json!({"op":"set_groundwork","world":body,"id":id,"withdraw":true,"at_s":300}));
    }
    assert_eq!(ok(plan(1000))["descent"], bare["descent"]);
    println!("{} | {} | {}", slope(&bare), slope(&domed), slope(&floor));
}
