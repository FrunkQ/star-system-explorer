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
            read("packs/base-parts/pack.json"),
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

/// The Rocinante (EX3b) is built from parts: crew decks, a water tank and
/// the pack's Epstein drive. The kernel's sums of those parts land near the
/// RPG's 500 t frigate (Core p.115, p.126) flying at 12 g, carrying its own
/// dry mass in water, so its delta-v is the exhaust speed times ln 2: about
/// 3,466 km/s (absolute bounds, from the parts).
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
    let dry = rec["dry_t"].as_f64().unwrap();
    let wet = rec["wet_t"].as_f64().unwrap();
    let g = rec["accel_g"].as_f64().unwrap();
    assert!((450.0..550.0).contains(&dry), "{rec}");
    assert!((1.95..2.05).contains(&(wet / dry)), "{rec}");
    assert!((11.5..12.5).contains(&g), "{rec}");
    let dv = s["needs"]["drive"]["delta_v_m_s"].as_f64().unwrap();
    assert!((3.40e6..3.47e6).contains(&dv), "{dv}");
    // At 12 g her tanks last under six hours, but her crew take 3 g: a day's burn, a torch ship by her own parts (VS4).
    assert_eq!(rec["sustained"], true, "{rec}");
}

/// Every warship and ice hauler is a build of parts, and the kernel flies it
/// at its class's push (Core p.125-129 classes, pack table) with nothing
/// unmassed and no part off the palette; the rest stay stated.
#[test]
fn the_warships_and_haulers_are_built_from_parts() {
    let mut k = stacked();
    let p = pack();
    let ships = read("store-packs/expanse-sol/ships.json");
    let mut built = 0;
    for d in p["provides"]["other"]["designs"].as_array().unwrap() {
        let id = d["id"].as_str().unwrap();
        let row = ships["ships"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["design"] == id)
            .unwrap();
        let push = match (
            row["rpg_class"].as_str().unwrap(),
            row["role"].as_str().unwrap(),
        ) {
            ("frigate", _) => 12.0,
            ("destroyer", _) => 10.0,
            ("cruiser", _) => 8.0,
            ("battleship", _) => 7.0,
            (_, "ice-hauler") => 0.5,
            _ => {
                assert!(d["made"].get("stated").is_some(), "{id}");
                continue;
            }
        };
        assert!(d["made"].get("build").is_some(), "{id}");
        built += 1;
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{id}: {r}");
        let t = &r["sums"]["totals"];
        assert_eq!(t["gaps"], json!([]), "{id}: {t}");
        let g = r["sums"]["record"]["accel_g"].as_f64().unwrap();
        assert!((g / push - 1.0).abs() < 0.02, "{id}: {g} g");
    }
    assert_eq!(built, 62);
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
