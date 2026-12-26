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
