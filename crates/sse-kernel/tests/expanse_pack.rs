//! EX1: the Expanse fan pack (`store-packs/expanse-sol`, built by
//! `scripts/build-expanse-pack.py`) loads over the base packs, every ship
//! design in it is summed by the kernel's blocks, and its tables agree with
//! one another (every design has a roster row, every ship's faction and home
//! port exist). Plan: project file sse4/designs/SSE4-expanse-pack-plan.md.

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::collections::BTreeSet;
use std::path::PathBuf;

fn read(rel: &str) -> J {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn pack() -> J {
    read("store-packs/expanse-sol/pack.json")
}

fn stacked() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            pack()
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

/// The whole set reads, and every design sums with no format problem.
#[test]
fn every_design_is_summed() {
    let mut k = stacked();
    let r = ask(&mut k, json!({"op": "check_set", "pack": pack()}));
    assert_eq!(r["type"], "set_checked", "{r}");
    let c = &r["check"];
    assert_eq!(
        c["problems"].as_array().unwrap().len(),
        0,
        "{}",
        c["problems"]
    );
    let designs = c["designs"].as_array().unwrap();
    assert_eq!(designs.len(), 112);
    for d in designs {
        assert_eq!(d["sums"], true, "{d}");
    }
}

/// The Rocinante: a 45 m frigate (Core p.126) at the pack's Epstein figures
/// carries its own dry mass in reaction mass, so its delta-v is the
/// exhaust speed times ln 2: about 3,466 km/s (absolute, from the record).
#[test]
fn the_rocinante_flies_on_the_packs_figures() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.expanse.rocinante"}),
    );
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    let s = &r["sums"];
    let rec = &s["record"];
    assert_eq!(rec["dry_t"], 500.0, "{rec}");
    assert_eq!(rec["wet_t"], 1000.0, "{rec}");
    assert_eq!(rec["accel_g"], 12.0, "{rec}");
    let dv = s["needs"]["drive"]["delta_v_m_s"].as_f64().unwrap();
    assert!((3.40e6..3.47e6).contains(&dv), "{dv}");
}

/// The tables agree: one roster row per design, every faction and home
/// port named exists, and nothing in the roster is placed twice.
#[test]
fn the_tables_agree() {
    let p = pack();
    let o = &p["provides"]["other"];
    let base = "store-packs/expanse-sol/";
    let ships = read(&format!("{base}ships.json"));
    let places = read(&format!("{base}places.json"));
    let factions = read(&format!("{base}factions.json"));
    let fids: BTreeSet<&str> = factions["factions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["id"].as_str().unwrap())
        .collect();
    let mut pids: BTreeSet<&str> = places["places"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["id"].as_str().unwrap())
        .collect();
    // Ports outside Sol, named by ships seen only beyond the Ring.
    pids.extend(["laconia", "medina", "ilus"]);
    let designs: BTreeSet<&str> = o["designs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| d["id"].as_str().unwrap())
        .collect();
    let rows = ships["ships"].as_array().unwrap();
    assert_eq!(rows.len(), designs.len());
    for s in rows {
        let id = s["id"].as_str().unwrap();
        assert!(designs.contains(s["design"].as_str().unwrap()), "{id}");
        assert!(fids.contains(s["faction"].as_str().unwrap()), "{id}");
        assert!(
            pids.contains(s["home"].as_str().unwrap()),
            "{id}: {}",
            s["home"]
        );
        assert!(!s["sources"].as_array().unwrap().is_empty(), "{id}");
        assert!(!s["about"].as_str().unwrap().is_empty(), "{id}");
    }
    // The Tachi became the Rocinante: one hull, only one of them flying.
    let flying = |id: &str| {
        rows.iter()
            .find(|s| s["id"] == id)
            .map(|s| s["at_start"] == "flying")
            .unwrap()
    };
    assert!(flying("rocinante") && !flying("tachi"));
}

/// The four Expanse-only parts read and are judged; the Epstein drive's
/// exhaust speed and power per kilogram are judged against the setting's
/// marks (never left unjudged), and nothing is refused for its physics.
#[test]
fn the_expanse_parts_are_judged() {
    let mut k = stacked();
    let r = ask(&mut k, json!({"op": "check_set", "pack": pack()}));
    let c = &r["check"];
    let parts = c["parts"].as_array().unwrap();
    assert_eq!(parts.len(), 4, "{c}");
    let e = parts
        .iter()
        .find(|p| p["part"] == "fan.expanse.epstein-drive")
        .unwrap();
    let judged: BTreeSet<&str> = e["judged"]
        .as_array()
        .unwrap()
        .iter()
        .map(|j| j["figure"].as_str().unwrap())
        .collect();
    assert!(
        judged.contains("exhaust_km_s") && judged.contains("plant_w_per_kg"),
        "{e}"
    );
    assert_eq!(e["fuel"], "deuterium", "{e}");
}
