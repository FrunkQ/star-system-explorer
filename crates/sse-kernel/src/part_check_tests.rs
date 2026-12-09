//! YD1: `check_part` and `check_set` judge stated figures against the
//! setting's marks and balances, and never refuse a part for its physics.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn pack(p: &str) -> J {
    serde_json::from_str(sse_builtin::text(p)).unwrap()
}

fn kernel() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-reference/pack.json"), pack("packs/base-tech/pack.json")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

fn part(id: &str) -> J {
    pack("packs/base-parts/pack.json")["provides"]["other"]["palette"]["parts"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == id)
        .unwrap()
        .clone()
}

fn check(k: &mut Kernel, p: J) -> J {
    let r = ask(k, json!({"op": "check_part", "part": p}));
    assert_eq!(r["type"], "part_checked", "{r}");
    r["check"].clone()
}

/// A maker's engine: thrust and exhaust stated, burning hydrogen and oxygen.
fn engine(exhaust_km_s: f64) -> J {
    let mut p = part("engine-j-2");
    p["id"] = json!("acme.burner");
    p["figures"] = json!({
        "thrust_n": {"v": 1.0e6, "unit": "N", "src": "maker", "mark": "authored"},
        "exhaust_km_s": {"v": exhaust_km_s, "unit": "km s-1", "src": "maker", "mark": "authored"},
    });
    p
}

#[test]
fn a_flown_engine_is_real_and_says_why() {
    let mut k = kernel();
    let c = check(&mut k, part("engine-j-2"));
    assert_eq!(c["verdict"], "real", "{c}");
    assert_eq!(c["fuel"], "hydrogen-oxygen", "{c}");
    let exhaust = c["judged"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["figure"] == "exhaust_km_s")
        .unwrap();
    assert_eq!(exhaust["verdict"], "real", "{exhaust}");
    // Its fuel's energy pays for its exhaust, by the balance block.
    let b = c["balances"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["balance"] == "energy-pays-exhaust")
        .unwrap();
    assert_eq!(b["closes"], true, "{b}");
}

#[test]
fn a_chemical_engine_with_a_torch_exhaust_is_fictional_by_arithmetic() {
    let mut k = kernel();
    let c = check(&mut k, engine(50.0));
    assert_eq!(c["verdict"], "fictional", "{c}");
    let b = c["balances"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["balance"] == "energy-pays-exhaust")
        .unwrap();
    assert_eq!(b["closes"], false, "{b}");
    assert!(
        b["words"]
            .as_str()
            .unwrap()
            .contains("conservation of energy"),
        "{b}"
    );
    // A fictional part is asked where its heat, light and momentum go.
    assert_eq!(c["where"].as_array().unwrap().len(), 4, "{c}");
    // Past what was built but within the fuel's ceiling: plausible, not refused.
    let c = check(&mut k, engine(5.0));
    assert_eq!(c["verdict"], "plausible", "{c}");
}

#[test]
fn a_future_drive_is_plausible_and_ahead_of_an_early_year() {
    let mut k = kernel();
    let c = check(&mut k, part("tech-fusion-torch"));
    assert_eq!(c["verdict"], "plausible", "{c}");
    let r = ask(
        &mut k,
        json!({"op": "check_part", "part": part("tech-fusion-torch"), "year": 2030}),
    );
    let y = &r["check"]["year"];
    assert_eq!(y["ahead"], true, "{y}");
    assert!(y["ways_out"][0].as_str().unwrap().contains("2080"), "{y}");
    let r = ask(
        &mut k,
        json!({"op": "check_part", "part": part("tech-fusion-torch"), "year": 2120}),
    );
    assert_eq!(r["check"]["year"]["ahead"], false);
}

#[test]
fn a_reactionless_drive_is_a_fine_fictional_part() {
    let mut k = kernel();
    let mut p = engine(4.0);
    p["figures"] = json!({"unthrown_n_per_w": {"v": 0.001, "unit": "N W-1", "src": "maker", "mark": "authored"}});
    p["where"] = json!({"momentum": "the nearest large mass"});
    let c = check(&mut k, p);
    assert_eq!(c["verdict"], "fictional", "{c}");
    let w = c["where"].as_array().unwrap();
    assert!(
        w.iter()
            .any(|q| q["id"] == "momentum" && q["answer"] == "the nearest large mass"),
        "{c}"
    );
}

#[test]
fn a_volume_its_shape_cannot_hold_is_named() {
    let mut k = kernel();
    let mut p = part("tank-2m");
    p["figures"]["volume_m3"]["v"] = json!(100.0);
    let c = check(&mut k, p);
    assert_eq!(c["shape"][0]["figure"], "volume_m3", "{c}");
    let c = check(&mut k, part("tank-2m"));
    assert_eq!(c["shape"].as_array().unwrap().len(), 0, "{c}");
}

#[test]
fn every_base_part_is_judged_and_a_bad_record_is_refused() {
    let mut k = kernel();
    for p in pack("packs/base-parts/pack.json")["provides"]["other"]["palette"]["parts"]
        .as_array()
        .unwrap()
    {
        let c = check(&mut k, p.clone());
        // Real hardware never reads as fictional.
        assert_ne!(c["verdict"], "fictional", "{}: {c}", p["id"]);
    }
    let r = ask(
        &mut k,
        json!({"op": "check_part", "part": {"id": "x", "name": "x"}}),
    );
    assert_eq!(r["code"], "bad_part", "{r}");
}

#[test]
fn a_set_is_counted_its_designs_summed_and_its_names_checked() {
    let mut k = kernel();
    let mut torch = part("tech-fusion-torch");
    torch["id"] = json!("acme.torch");
    let mut stray = part("tank-2m");
    stray["id"] = json!("tank-big");
    let set = json!({
        "format": "sse.pack/2", "id": "acme.fusion", "version": "1.0.0",
        "provides": {"other": {
            "palette": {"parts": [torch, engine(50.0), stray]},
            "designs": [
                {"format": "sse.design/1", "id": "acme.hopper", "year": 2040,
                 "made": {"build": {"name": "Hopper", "parts": [
                     {"key": "t", "part": "tank-2m"}, {"key": "e", "part": "acme.burner", "on": "t"}]}}},
                {"format": "sse.design/1", "id": "acme.ghost", "made": {"of": "no-such-ship"}}
            ]
        }}
    });
    let r = ask(&mut k, json!({"op": "check_set", "pack": set}));
    assert_eq!(r["type"], "set_checked", "{r}");
    let c = &r["check"];
    assert_eq!(c["counts"]["fictional"], 1, "{c}");
    assert_eq!(c["fictional_physics"], true);
    assert!(
        c["problems"]
            .as_array()
            .unwrap()
            .iter()
            .any(|p| p.as_str().unwrap().contains("tank-big")),
        "{c}"
    );
    let d = c["designs"].as_array().unwrap();
    assert_eq!(d[0]["sums"], true, "{c}");
    assert_eq!(d[0]["fictional"], true, "{c}");
    assert_eq!(d[1]["sums"], false, "{c}");
}

/// YD18: a burner that throws only its mix has its energy per kilogram from
/// the sheet's ideal, so the energy books run on its own figures; one that
/// also carries reaction mass says the ratio is missing; and a part whose
/// figures nothing reads is Unjudged, not Real.
#[test]
fn the_mix_feeds_the_energy_books_and_a_part_nothing_reads_is_unjudged() {
    let mut k = kernel();
    // Methane and oxygen: no base-tech advance gives its energy, so only
    // the sheet's mix can.
    let mut methalox = engine(3.7);
    methalox["mix"] = json!("methane-oxygen");
    methalox.as_object_mut().unwrap().remove("advance");
    let c = check(&mut k, methalox);
    let energy = c["balances"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["inputs"].get("fuel_j_per_kg").is_some())
        .unwrap_or_else(|| panic!("an energy balance reads the mix's energy: {c}"));
    let j = energy["inputs"]["fuel_j_per_kg"].as_f64().unwrap();
    assert!(
        j > 8.0e6 && j < 1.3e7,
        "methalox gives about 10 MJ/kg, got {j}"
    );

    let mut thrown = engine(4.4);
    thrown["carries"] = json!(["water"]);
    let c = check(&mut k, thrown);
    assert!(
        c["unchecked"]
            .as_array()
            .unwrap()
            .iter()
            .any(|u| u["name"] == "energy per kilogram thrown"),
        "carried reaction mass leaves the ratio unstated: {c}"
    );

    let mut gun = part("engine-j-2");
    gun["id"] = json!("acme.gun");
    gun["kind"] = json!("weapon");
    gun.as_object_mut().unwrap().remove("mix");
    gun.as_object_mut().unwrap().remove("advance");
    gun["figures"] =
        json!({"projectile_kg": {"v": 1.0, "unit": "kg", "src": "maker", "mark": "authored"}});
    let c = check(&mut k, gun);
    assert_eq!(c["verdict"], "unjudged", "{c}");
}
