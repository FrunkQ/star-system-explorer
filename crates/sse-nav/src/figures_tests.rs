//! LA1: every craft in every pack, judged on four kinds of world.

use super::*;
use crate::build::{layer_of, totals, Sheet, ShipParts};
use crate::descent::{DescentPack, EntryState, World};
use crate::design::Made;
use crate::landing::{comes_down, Can, Craft, There, Way};
use crate::sums::StoredPart;
use std::path::{Path, PathBuf};

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn json(p: &Path) -> serde_json::Value {
    serde_json::from_str(&std::fs::read_to_string(p).expect("file")).expect("json")
}

/// The base packs and every store pack, one over the other, with the part files they hold.
fn every_pack() -> ShipParts {
    let mut files = vec![
        root().join("packs/base-parts/pack.json"),
        root().join("packs/base-ships/pack.json"),
    ];
    let mut store: Vec<_> = std::fs::read_dir(root().join("store-packs"))
        .unwrap()
        .map(|e| e.unwrap().path().join("pack.json"))
        .filter(|p| p.exists())
        .collect();
    store.sort();
    files.extend(store);
    let mut layers = vec![];
    for f in files {
        let v = json(&f);
        let mut other: BTreeMap<String, serde_json::Value> =
            serde_json::from_value(v["provides"]["other"].clone()).unwrap_or_default();
        let held: serde_json::Map<_, _> = other
            .get("builds")
            .and_then(|b| b["parts"].as_array().cloned())
            .into_iter()
            .flatten()
            .filter_map(|p| p.as_str().map(String::from))
            .map(|p| {
                let v = json(&f.parent().unwrap().join(&p));
                (p, v)
            })
            .collect();
        if !held.is_empty() {
            other.insert("contents".into(), held.into());
        }
        layers.push(other);
    }
    let _ = layer_of;
    ShipParts::from_stack(layers.iter())
}

fn stores_of(r: &Recipe) -> Stores {
    let sheet = crate::mix::sheet();
    r.fuels
        .iter()
        .cloned()
        .chain(r.parts.iter().filter_map(|p| p.fuel.clone()))
        .filter_map(|f| {
            let s = crate::mix::stores(&sheet, &f)?
                .into_iter()
                .map(|s| StoredPart {
                    name: s.name,
                    share: s.share,
                    kg_m3: s.kg_m3,
                    src: s.src,
                })
                .collect();
            Some((f, s))
        })
        .collect()
}

fn built(parts: &ShipParts, id: &str) -> Option<Craft> {
    let Made::Build(b) = &parts.designs[id].made else {
        return None;
    };
    let r: Recipe = serde_json::from_value(b.clone()).unwrap();
    let stores = stores_of(&r);
    let sheet = Sheet {
        stores: &stores,
        alloys: &|_| None,
    };
    let t = totals(&r, &parts.palette, &sheet, 2026.0);
    let ship = crate::build::record(&r, &t, &parts.palette, &parts.rules, &stores);
    let rules = parts.rules.abilities.as_ref().expect("base-ships has them");
    Some(Craft {
        figures: figures(&r, &t, &parts.palette, &stores, rules)?,
        ship,
    })
}

/// name, radius m, gravity, air at the ground kg/m³, its scale height m, Sutton and Graves' k, pressure at the ground Pa.
type At = (&'static str, f64, f64, f64, f64, f64, f64);
const WORLDS: [At; 4] = [
    ("Moon", 1.7374e6, 1.62, 0.0, 1.0, 1.75e-4, 0.0),
    ("Mars", 3.3895e6, 3.72, 0.02, 11_100.0, 1.9027e-4, 610.0),
    ("Earth", 6.371e6, 9.81, 1.225, 8_500.0, 1.7415e-4, 101_325.0),
    ("Titan", 2.575e6, 1.352, 5.4, 21_000.0, 1.7e-4, 146_700.0),
];

fn down(
    parts: &ShipParts,
    b: &Craft,
    w: At,
) -> (
    crate::landing::Verdict,
    crate::descent::Lander,
    crate::descent::Descent,
) {
    let nav: serde_json::Value = json(&root().join("packs/base-nav/pack.json"));
    fn find<'a>(v: &'a serde_json::Value, k: &str) -> Option<&'a serde_json::Value> {
        match v {
            serde_json::Value::Object(o) => o
                .get(k)
                .filter(|x| x.is_object())
                .or_else(|| o.values().find_map(|x| find(x, k))),
            _ => None,
        }
    }
    let d: DescentPack = serde_json::from_value(find(&nav, "descent").unwrap().clone()).unwrap();
    let s: crate::entry::EntrySettings =
        serde_json::from_value(find(&nav, "entry").unwrap().clone()).unwrap();
    let (name, radius_m, g, rho, h, k, p) = w;
    let air = move |z: f64| (rho * m::exp(-z / h), 300.0);
    let top = if rho > 0.0 {
        h * m::ln(rho / d.run.top_density)
    } else {
        15_000.0
    };
    let world = World {
        name: name.into(),
        radius_m,
        gravity_m_s2: g,
        ground_m: 0.0,
        air: &air,
        sutton_graves_k: k,
        surface_wind_m_s: 0.0,
    };
    let e = EntryState {
        altitude_m: top,
        speed_m_s: m::sqrt(g * radius_m * radius_m / (radius_m + top)),
        flight_path_deg: if rho > 0.0 { d.entry_fpa_deg } else { 0.0 },
    };
    let rules = parts.rules.abilities.as_ref().unwrap();
    let (v, l, _, o) = comes_down(
        b,
        rules,
        &s,
        &d,
        &world,
        &Way::FromOrbit(e),
        There {
            pressure_pa: p,
            held: false,
        },
    );
    (v, l, o)
}

/// Every craft on every world, worked out on as many threads as there are.
fn all_down(parts: &ShipParts) -> BTreeMap<String, (Craft, [crate::landing::Verdict; 4])> {
    let ids: Vec<&String> = parts.designs.keys().collect();
    let n = std::thread::available_parallelism().map_or(1, |n| n.get());
    std::thread::scope(|s| {
        let runs: Vec<_> = (0..n)
            .map(|k| {
                let mine: Vec<&String> = ids.iter().skip(k).step_by(n).copied().collect();
                s.spawn(move || {
                    mine.into_iter()
                        .filter_map(|id| {
                            let b = built(parts, id)?;
                            let v = WORLDS.map(|w| down(parts, &b, w).0);
                            Some((id.clone(), (b, v)))
                        })
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        runs.into_iter().flat_map(|r| r.join().unwrap()).collect()
    })
}

/// `cargo test -p sse-nav --lib --release census -- --ignored --nocapture`: the whole table.
#[test]
#[ignore = "prints the table"]
fn census() {
    for (id, (b, v)) in all_down(&every_pack()) {
        let f = &b.figures;
        println!(
            "{id}: {:.1}/{:.1} t, {:.1}x{:.1} m, front {:.0} belly {:.0} m2, shut {:.0} of {:.0} m3, {:?} {} aft {:.2e} N down {:.2e} N, {:?}",
            f.dry_kg / 1e3, f.propellant_kg / 1e3, f.length_m, f.width_m, f.front_m2, f.belly_m2,
            f.closed_m3, f.outside_m3, f.stands, f.legs, f.astern.thrust_n, f.down.thrust_n,
            f.shield.as_ref().map(|s| (s.face, s.nose_radius_m))
        );
        for (w, v) in WORLDS.iter().zip(&v) {
            println!("    {}: {}", w.0, v.words);
        }
        let _ = Can::Yes;
    }
}

/// Every craft gets a flight and a plain answer everywhere, and the ones known to land do.
#[test]
fn any_craft_on_any_world_gets_a_plain_answer() {
    let parts = every_pack();
    let all = all_down(&parts);
    // Only a design none of whose parts is in any pack has nothing to go by.
    let left: Vec<_> = parts
        .designs
        .iter()
        .filter(|(id, d)| matches!(d.made, Made::Build(_)) && !all.contains_key(*id))
        .map(|(id, _)| id)
        .collect();
    assert!(left.is_empty(), "no answer for {left:?}");
    assert!(all.len() > 500, "{} craft", all.len());
    for (id, (b, v)) in &all {
        let f = &b.figures;
        assert!(
            f.length_m > 0.0 && f.front_m2 > 0.0 && f.belly_m2 > 0.0,
            "{id}: {f:?}"
        );
        assert!(f.closed_m3 <= f.outside_m3 * 1.001, "{id}");
        for (w, v) in WORLDS.iter().zip(v) {
            let at = format!("{id} on {}: {}", w.0, v.words);
            assert!(!v.words.contains("NaN") && !v.words.contains("inf"), "{at}");
            match v.can {
                Can::Yes => assert!(v.fails.is_empty() && f.unknown.is_empty(), "{at}"),
                Can::No => assert!(!v.fails.is_empty(), "{at}"),
                Can::Unknown => assert!(!f.unknown.is_empty(), "{at}"),
            }
            // Nothing lands with nothing to stand on.
            assert!(v.can != Can::Yes || f.stands != Stands::Nothing, "{at}");
        }
    }
    let can = |id: &str| all[id].1.each_ref().map(|v| v.can);
    let craft = |s: &str| format!("fan.starship-to-mars-craft.{s}");
    for id in ["mars-crew", "mars-cargo", "mars-cargo-v4", "mars-ship"] {
        assert_eq!(can(&craft(id)), [Can::Yes; 4], "{id}");
    }
    // The Moon lander has no heat shield: Earth's air burns it.
    assert_eq!(
        can(&craft("moon-lander")),
        [Can::Yes, Can::Yes, Can::No, Can::Yes]
    );
    // Stations and bare stages do not land.
    for id in ["almaz", "bigelow", "agena-target"] {
        assert_eq!(can(id), [Can::No; 4], "{id}");
    }
}

/// A craft with no legs comes down where a tower takes hold of it, and the parts agree with the maker's own figures.
#[test]
fn starship_from_its_parts_is_the_starship_its_pack_states() {
    let parts = every_pack();
    let b = built(&parts, "starship-v3").unwrap();
    let (open, l, _) = down(&parts, &b, WORLDS[2]);
    assert_eq!(open.can, Can::No);
    assert!(
        open.words.contains("something catches it"),
        "{}",
        open.words
    );
    let said = parts.designs["starship-v3"].lander.as_ref().unwrap();
    let near = |a: f64, b: f64, within: f64| assert!((a / b - 1.0).abs() < within, "{a} {b}");
    near(l.area_m2, said.area_m2, 0.15);
    near(l.nose_radius_m, said.nose_radius_m, 0.05);
    near(
        b.figures.front_m2,
        said.flip.as_ref().unwrap().area_m2,
        0.05,
    );
    assert!(l.steered && l.flip.is_some());
}

/// Air as thick as Venus's stops an engine made for thinner air from pushing at all, and the answer says so.
#[test]
fn thick_air_smothers_an_engine() {
    let parts = every_pack();
    let b = built(&parts, "fan.starship-to-mars-craft.mars-crew").unwrap();
    let venus = ("Venus", 6.0518e6, 8.87, 65.0, 15_900.0, 1.9e-4, 9.2e6);
    let (v, l, _) = down(&parts, &b, venus);
    assert!(l.engine.is_none(), "{:?}", l.engine);
    assert_eq!(v.can, Can::No);
    assert!(v.words.contains("too thick for its engines"), "{}", v.words);
}
