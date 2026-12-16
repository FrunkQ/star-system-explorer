//! GP6 (op `pair_now`): what a hand-placed pair gives, the jets anything that
//! feeds launches, the thick disc past the limit and the giver's face warmed.

use serde_json::{json, Value};
use std::path::PathBuf;

fn pack(p: &str) -> Value {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
}

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn kernel() -> crate::Kernel {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-time/pack.json")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

fn star(a: &str, m: f64, r: f64, phase: &str, t: Option<f64>) -> Value {
    let mut v = json!({"address": a, "mass_msun": m, "radius_rsun": r, "phase": phase});
    if let Some(t) = t {
        v["teff_k"] = json!(t);
    }
    v
}

fn now(k: &mut crate::Kernel, a: Value, b: Value, sep: f64) -> Value {
    let r = send(
        k,
        json!({"op": "pair_now", "pairs": [{"a": a, "b": b, "separation_au": sep}]}),
    );
    assert_eq!(r["type"], "pair_flowed", "{r}");
    r["flows"]["flows"][0].clone()
}

fn band(j: &Value, key: &str, b: &str) -> f64 {
    j[key]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["band"] == b)
        .map_or(0.0, |x| x["power_w"].as_f64().unwrap())
}

/// A red dwarf at its lobe beside an 8 Sun hole: fed about 0.3% of Eddington,
/// mostly through the hot flow, the hole fires two jets at more than half the
/// speed of light (the escape speed from the last stable orbit), reaching
/// parsecs into the gas round it; they shine in radio and the infrared, not
/// in visible light. The feed's light warms the dwarf's facing side and the
/// disc's rim.
#[test]
fn a_fed_hole_fires_jets_that_shine_in_radio_and_warms_its_partner() {
    let mut k = kernel();
    let f = now(
        &mut k,
        star("hole", 8.0, 0.0, "black hole", None),
        star("rd", 0.5, 0.47, "main sequence", Some(3800.0)),
        0.012,
    );
    let d = &f["stream"]["disc"];
    let j = &d["jet"];
    let beta = j["speed_m_s"].as_f64().unwrap() / 299_792_458.0;
    assert!(beta > 0.5 && beta < 0.6, "{beta}");
    let pc = 3.0857e16;
    let length = j["length_m"].as_f64().unwrap();
    assert!(length > 0.1 * pc && length < 100.0 * pc, "{length}");
    assert!(j["bubble_m"].as_f64().unwrap() > 0.0);
    assert!(band(j, "beam_bands", "radio") > 0.0);
    assert_eq!(band(j, "beam_bands", "visible"), 0.0);
    assert_eq!(band(j, "beam_bands", "xray"), 0.0);
    // Beaming: toward the eye brighter than away.
    let boost = j["boost"].as_array().unwrap();
    let (away, toward) = (boost[0][1].as_f64().unwrap(), boost[8][1].as_f64().unwrap());
    assert!(toward > 1.0 && away < 1.0, "{away} {toward}");
    assert!(d["thick"].is_null());
    assert!(num(&d["rim_k"]) > num(&d["rim_own_k"]) + 100.0, "{d}");
    let shape = f["shapes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| !s.is_null())
        .unwrap();
    let hottest = shape["heated_k"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap())
        .fold(0.0, f64::max);
    assert!(hottest > 1.5 * 3800.0, "{hottest}");
}

/// The same hole fed near its limit through a thin disc launches far less
/// jet per gram fed (the thin disc quenches it, Fender, Belloni and Gallo
/// 2004); fed past its limit by a 15 Sun star the disc swells thick and blows
/// a wind, opaque out past its thick middle (the SS 433 kind).
#[test]
fn a_thin_disc_quenches_jets_and_a_disc_fed_past_its_limit_swells() {
    let mut k = kernel();
    let jet_per_feed = |k: &mut crate::Kernel, rate: f64| {
        let mut b = star("rd", 0.5, 0.47, "main sequence", Some(3800.0));
        b["transfer_msun_yr"] = json!(rate);
        let f = now(k, star("hole", 8.0, 0.0, "black hole", None), b, 0.012);
        num(&f["stream"]["disc"]["jet"]["power_w"]) / rate
    };
    let hard = jet_per_feed(&mut k, 1e-9);
    let soft = jet_per_feed(&mut k, 5e-8);
    assert!(soft < 0.05 * hard, "{soft} {hard}");
    let f = now(
        &mut k,
        star("hole", 10.0, 0.0, "black hole", None),
        star("o", 15.0, 6.5, "main sequence", Some(30000.0)),
        0.068,
    );
    let d = &f["stream"]["disc"];
    assert!(num(&d["eddington_share"]) > 100.0, "{d}");
    let t = &d["thick"];
    assert!(num(&t["photosphere_m"]) > num(&t["spherisation_m"]), "{t}");
    assert!(
        num(&t["wind_kg_s"]) > 0.9 * num(&f["stream"]["rate_msun_yr"]) * 1.989e30 / 3.156e7,
        "{t}"
    );
    assert!(!d["jet"].is_null());
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

/// The hand-placed pairs the trailer uses, by hand: rates, jets, thick discs.
#[test]
#[ignore]
fn show_feeds_now() {
    let mut k = kernel();
    for (name, a, b, sep) in [
        (
            "red dwarf onto 8 Sun hole",
            star("hole", 8.0, 0.0, "black hole", None),
            star("rd", 0.5, 0.47, "main sequence", Some(3800.0)),
            0.012,
        ),
        (
            "CV",
            star("wd", 0.8, 0.012, "white dwarf", None),
            star("rd", 0.25, 0.27, "main sequence", Some(3300.0)),
            0.0042,
        ),
        (
            "SS 433-like",
            star("hole", 10.0, 0.0, "black hole", None),
            star("o", 15.0, 6.5, "main sequence", Some(30000.0)),
            0.068,
        ),
        (
            "neutron star and giant",
            star("ns", 1.4, 0.0, "neutron star", None),
            star("g", 1.0, 6.0, "giant", Some(4500.0)),
            0.06,
        ),
    ] {
        let f = now(&mut k, a, b, sep);
        let s = &f["stream"];
        let d = &s["disc"];
        println!(
            "== {name}: rate {} giving {}",
            s["rate_msun_yr"], f["giving"]
        );
        println!(
            "   disc rim own {} rim {} round {} thin {} share {}",
            d["rim_own_k"], d["rim_k"], d["round_w"], d["thin_w"], d["eddington_share"]
        );
        println!("   thick {}", d["thick"]);
        let j = &d["jet"];
        println!(
            "   jet speed/c {} power {} length {} bubble {} age {} beam {:?}",
            j["speed_m_s"].as_f64().unwrap_or(0.0) / 3e8,
            j["power_w"],
            j["length_m"],
            j["bubble_m"],
            j["age_s"],
            j["beam_bands"].as_array().map(|b| b
                .iter()
                .map(|x| format!("{}={:.2e}", x["band"], x["power_w"].as_f64().unwrap_or(0.0)))
                .collect::<Vec<_>>())
        );
        let shapes = f["shapes"].as_array().unwrap();
        for sh in shapes.iter().filter(|x| !x.is_null()) {
            let h = sh["heated_k"]
                .as_array()
                .map(|v| v.iter().map(|x| x.as_f64().unwrap()).fold(0.0, f64::max));
            println!("   hottest heated point {h:?}");
        }
    }
}
