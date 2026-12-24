//! BX5: the flow between two stars at a date (op `pair_flow`).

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

fn pair(sys: u32, ma: f64, mb: f64, sep: f64) -> Value {
    json!({"node": "pair",
        "a": {"node": "star", "address": format!("u:f/sys:{sys}/star:0"), "mass_msun": ma},
        "b": {"node": "star", "address": format!("u:f/sys:{sys}/star:1"), "mass_msun": mb},
        "separation_au": sep})
}

fn flow_at(k: &mut crate::Kernel, node: &Value, t: f64) -> Value {
    let r = send(k, json!({"op": "pair_flow", "node": node, "age_myr": t}));
    assert_eq!(r["type"], "pair_flowed", "{r}");
    r["flows"]["flows"][0].clone()
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

/// An Algol-like pair (3 and 1.5 solar masses, 0.08 au): while the bigger
/// star spills onto the smaller, the stream leaves the inner Lagrange point
/// the line puts between them and ends at the disc's rim, glowing there with
/// the stream's kinetic energy.
#[test]
fn an_algol_streams_from_its_inner_lagrange_point() {
    let mut k = kernel();
    let node = pair(0, 3.0, 1.5, 0.08);
    let before = flow_at(&mut k, &node, 378.0);
    assert!(before.get("stream").is_none(), "{before}");
    assert!(num(&before["fill"][0]) < 1.0);
    let mut discs = 0;
    for t in [380.5, 381.0, 381.5, 382.0, 384.0, 388.0] {
        let f = flow_at(&mut k, &node, t);
        let s = &f["stream"];
        assert_eq!(s["donor"], "u:f/sys:0/star:0", "{f}");
        assert!(num(&f["fill"][0]) >= 1.0, "{f}");
        // L1 from each star adds up to the separation.
        let sep = num(&f["separation_au"]);
        let l1_fed = num(&s["points_au"][0][0]);
        assert!(
            (num(&f["l1_from_a_au"]) + l1_fed - sep).abs() < 1e-9 * sep,
            "{f}"
        );
        let spot = &s["hot_spot"];
        if s["ends"] == "disc" {
            discs += 1;
            let r = sse_core::math::hypot(num(&spot["at_au"][0]), num(&spot["at_au"][1]));
            let rim = num(&s["disc"]["outer_au"]);
            assert!((r / rim - 1.0).abs() < 0.02, "spot at {r}, rim {rim}");
        }
        // The spot glows with half the stream's kinetic energy per second.
        let md = num(&s["rate_msun_yr"]) * 1.98847e30 / (365.25 * 86400.0);
        let v = num(&spot["speed_kms"]) * 1e3;
        let l = num(&spot["luminosity_w"]);
        assert!((l / (0.5 * md * v * v) - 1.0).abs() < 1e-3, "{l}");
        assert!(v > 2e4 && v < 2e6, "{v}");
    }
    assert!(discs >= 4, "{discs}");
}

/// A cataclysmic variable (a white dwarf fed by a 2.2 solar mass subgiant):
/// the stream curls round the white dwarf into a disc whose inner edge is
/// its surface and whose hottest ring is over a hundred thousand kelvin.
#[test]
fn a_white_dwarf_is_fed_through_a_hot_disc() {
    let mut k = kernel();
    let f = flow_at(&mut k, &pair(1, 5.0, 2.2, 5.0), 892.75);
    let s = &f["stream"];
    assert_eq!(s["fed"], "u:f/sys:1/star:0", "{f}");
    assert_eq!(s["ends"], "disc", "{f}");
    let d = &s["disc"];
    assert_eq!(d["inner_set_by"], "surface", "{d}");
    let hot = num(&d["hottest_k"]);
    assert!(hot > 1e5 && hot < 3e5, "hottest ring {hot} K");
    assert!(num(&d["rim_k"]) < hot);
    assert!(num(&s["circularisation_au"]) < num(&d["outer_au"]), "{s}");
    // At 2e-7 solar masses a year it burns the gas as it lands (BX4).
    assert_eq!(f["accretion"]["kind"], "steady_burning", "{f}");
}

/// Ages are refused below zero.
#[test]
fn a_flow_needs_an_age() {
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op": "pair_flow", "node": pair(2, 1.0, 0.5, 1.0), "age_myr": -1}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

#[test]
#[ignore]
fn show_flows() {
    let mut k = kernel();
    let node = pair(0, 3.0, 1.5, 0.08);
    let mut t = 378.0;
    while t < 392.0 {
        let r = send(
            &mut k,
            json!({"op": "pair_flow", "node": node, "age_myr": t}),
        );
        let f = &r["flows"]["flows"][0];
        let s = &f["stream"];
        println!(
            "{t:.1} row {} sep {:.4} q {} rc {} ends {} fill {}",
            f["age_myr"],
            f["separation_au"].as_f64().unwrap_or(0.0),
            s["mass_ratio"],
            s["circularisation_au"],
            s["ends"],
            f["fill"]
        );
        t += 0.5;
    }
}

#[test]
#[ignore]
fn dump_cv_line() {
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op": "age_pair", "node": pair(1, 5.0, 2.2, 5.0), "to_myr": 1500}),
    );
    std::fs::write(std::env::var("DUMP").unwrap(), r.to_string()).unwrap();
}

/// GP5 (op `pair_now`): a hand-placed pair with no history. A Sun-like star
/// slid to 0.02 au from a 10 Msun black hole fills its lobe, is drawn out
/// toward the hole, and feeds a disc round it; a bad pair is refused.
#[test]
fn a_hand_placed_pair_feeds_from_its_facts_alone() {
    let mut k = kernel();
    let r = send(
        &mut k,
        json!({"op": "pair_now", "pairs": [{
            "a": {"address": "u:h/sys:0/star:0", "mass_msun": 10.0, "radius_rsun": 0.0, "phase": "black hole"},
            "b": {"address": "u:h/sys:0/star:1", "mass_msun": 1.0, "radius_rsun": 1.0, "phase": "main sequence"},
            "separation_au": 0.02}]}),
    );
    assert_eq!(r["type"], "pair_flowed", "{r}");
    let f = &r["flows"]["flows"][0];
    assert!(num(&f["fill"][1]) > 1.0, "{f}");
    assert!(f["shapes"][0].is_null());
    assert_eq!(f["shapes"][1]["fill"], 1.0);
    let s = &f["stream"];
    assert_eq!(s["fed"], "u:h/sys:0/star:0");
    assert!(num(&s["rate_msun_yr"]) > 0.0);
    let d = &s["disc"];
    assert!(num(&d["outer_au"]) > num(&d["inner_au"]), "{s}");
    assert!(num(&d["hottest_k"]) > 1e6, "{d}");
    let bad = send(
        &mut k,
        json!({"op": "pair_now", "pairs": [{
            "a": {"address": "a", "mass_msun": 1.0, "radius_rsun": 1.0, "phase": "main sequence"},
            "b": {"address": "b", "mass_msun": 1.0, "radius_rsun": 1.0, "phase": "main sequence"},
            "separation_au": 0.0}]}),
    );
    assert_eq!(bad["type"], "error", "{bad}");
    assert_eq!(bad["code"], "bad_pair", "{bad}");
}

/// GP4: the Black holes view's showcase pairs are pack data fed by their
/// own flow, never a stated rate.
#[test]
fn the_showcase_pairs_are_fed_by_their_own_flow() {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("packs/base-physics/pack.json"), pack("packs/base-time/pack.json"), pack("packs/base-cosmology/pack.json")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = send(
        &mut k,
        json!({"op": "read_light_paths", "fixture": "black-holes"}),
    );
    assert_eq!(r["type"], "light_paths_read", "{r}");
    let paths = r["paths"].as_array().unwrap();
    let by = |a: &str| {
        paths
            .iter()
            .find(|p| p["address"] == a)
            .unwrap_or_else(|| panic!("no {a}"))
    };
    assert_eq!(paths[0]["address"], "fixture/stellar-hole");
    let x1 = by("fixture/stellar-hole");
    assert!(!x1["feed"].is_null(), "{x1}");
    // Cygnus X-1 as measured last (Ramachandran et al. 2025): its partner
    // overfills the Roche lobe drawn without its own light's push, so it
    // spills over here (fudge register F-GP5), and the words say so.
    let cyg = by("fixture/cygnus-x-1");
    assert!(!cyg["feed"].is_null(), "{cyg}");
    let about = cyg["about"].as_str().unwrap();
    assert!(about.contains("F-GP5"), "{about}");
    assert!(paths.iter().any(|p| p["address"] == "fixture/quasar"));
    assert_eq!(paths.len(), 4);
}

/// GP5: a star read with its partner has its spin held to their orbit by
/// tides (the period from `sse.orbit.period`), so a close pair's giver is as
/// active as a young star; alone, it spins down with age.
#[test]
fn a_partner_holds_a_stars_spin_to_the_orbit() {
    let mut k = kernel();
    let star = |partner: Option<Value>| {
        let mut s = json!({"address": "u:p/sys:x/star:0", "mass_kg": 0.5 * 1.98847e30, "radius_m": 0.48 * 6.957e8,
            "luminosity_w": 1.5e25, "teff_k": 3700.0, "age_s": 3.0e17});
        if let Some(p) = partner {
            s["partner"] = p;
        }
        s
    };
    let read = |k: &mut crate::Kernel, s: Value| {
        let r = send(k, json!({"op": "read_activity", "stars": [s]}));
        assert_eq!(r["type"], "activity_read", "{r}");
        r["stars"][0]["activity"].clone()
    };
    let alone = read(&mut k, star(None));
    assert_eq!(alone["rotation_from"], "age", "{alone}");
    // 0.012 au from an 8 solar-mass black hole: about 0.16 days round.
    let held = read(
        &mut k,
        star(Some(
            json!({"semi_major_axis_m": 0.012 * 1.495978707e11, "mass_kg": 8.0 * 1.98847e30}),
        )),
    );
    assert_eq!(held["rotation_from"], "tides", "{held}");
    let p = held["rotation_period_s"].as_f64().unwrap() / 86400.0;
    assert!((p - 0.1647).abs() < 0.002, "{p}");
}
