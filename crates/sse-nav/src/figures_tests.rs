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
    let mut figures = figures(&r, &t, &parts.palette, &stores, rules)?;
    figures.flies = parts.designs[id]
        .vehicle
        .as_ref()
        .is_some_and(|v| v.moves == crate::design::Moves::FliesOnAir);
    Some(Craft { figures, ship })
}

/// name, radius m, gravity, air at the ground kg/m³, its scale height m, Sutton and Graves' k, pressure at the ground Pa.
type At = (&'static str, f64, f64, f64, f64, f64, f64);
const WORLDS: [At; 4] = [
    ("Moon", 1.7374e6, 1.62, 0.0, 1.0, 1.75e-4, 0.0),
    ("Mars", 3.3895e6, 3.72, 0.02, 11_100.0, 1.9027e-4, 610.0),
    ("Earth", 6.371e6, 9.81, 1.225, 8_500.0, 1.7415e-4, 101_325.0),
    ("Titan", 2.575e6, 1.352, 5.4, 21_000.0, 1.7e-4, 146_700.0),
];

fn down(parts: &ShipParts, b: &Craft, w: At) -> Down {
    come(parts, b, w, None, false)
}
type Down = (
    crate::landing::Verdict,
    crate::descent::Lander,
    crate::descent::Descent,
);
/// Out of orbit, or as said: to open ground, or where something takes hold of it.
fn come(parts: &ShipParts, b: &Craft, w: At, said: Option<EntryState>, held: bool) -> Down {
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
        spin_m_s: 0.0,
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
        &said.map_or(Way::FromOrbit(e), Way::Said),
        There {
            pressure_pa: p,
            wet: false,
            held,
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
                // On its wings it lands with its engines off: what they burn need not be known.
                Can::Yes => assert!(
                    v.fails.is_empty()
                        && (f.unknown.is_empty()
                            || f.wings.is_some() && f.wheels.is_some()
                            || f.home.is_some()),
                    "{at}"
                ),
                Can::No => assert!(!v.fails.is_empty(), "{at}"),
                Can::Unknown => assert!(v.fails.is_empty() && v.words.contains("not"), "{at}"),
            }
            // Nothing lands with nothing to stand on.
            assert!(
                v.can != Can::Yes || f.stands != Stands::Nothing || f.home.is_some(),
                "{at}"
            );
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
    // Stations do not land, and of a whole rocket only the capsule on its top does.
    assert_eq!(can("fan.for-all-mankind-parts.moonlab"), [Can::No; 4]);
    assert_eq!(
        can("saturn-v-apollo"),
        [Can::No, Can::No, Can::Yes, Can::Yes]
    );
    assert_eq!(
        all["saturn-v-apollo"].1[2].words,
        "Its Apollo command module can land on Earth. The rest is left behind to burn."
    );
    // Wings and wheels bring the orbiters home through any air thick enough.
    for id in ["space-shuttle-orbiter", "buran-orbiter"] {
        assert_eq!(can(id), [Can::No, Can::No, Can::Yes, Can::Yes], "{id}");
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
    assert!(l.steered);
    // SpaceX's flights take about five seconds from lighting to upright (watched on the webcasts, unverified).
    let turn_s = l.flip.as_ref().unwrap().s;
    println!("{turn_s} s {:?}", b.figures.end_over_end(0.0));
    assert!((3.0..8.0).contains(&turn_s), "{turn_s} s");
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

/// The packs whose record of flights the answers are held to: the real one, and the Mars plan.
const RECORDS: [(&str, usize); 2] = [("sol-today", 75), ("starship-to-mars", 5)];

/// Every (design, world) some craft came down on, from a pack's own logs: a piece that says "landed" after one that does not.
fn came_down(pack: &str) -> std::collections::BTreeSet<(String, String)> {
    let at = root().join("store-packs").join(pack);
    let flown = json(&at.join("craft-designs.json"));
    let mut out = std::collections::BTreeSet::new();
    let mut dirs = vec![at.join("logs")];
    while let Some(d) = dirs.pop() {
        for e in std::fs::read_dir(d).unwrap() {
            let p = e.unwrap().path();
            if p.is_dir() {
                dirs.push(p);
                continue;
            }
            let log = json(&p);
            let id = [&log["gcat"], &log["construct"]]
                .iter()
                .find_map(|k| flown["by_jcat"][k.as_str()?].as_str());
            let Some(id) = id.and_then(|i| i.strip_prefix("design:")) else {
                continue;
            };
            let pieces = log["pieces"].as_array().into_iter().flatten();
            let mut up = false;
            for s in pieces.map(|p| &p["state"]) {
                let down = s["kind"] == "landed";
                if down && up {
                    let on = s["body"].as_str().unwrap().rsplit(':').next().unwrap();
                    out.insert((id.to_string(), on.to_string()));
                }
                up = !down;
            }
        }
    }
    out
}

/// What really came down somewhere is never told that it cannot: the record of every flight against the answers.
#[test]
fn nothing_that_really_landed_is_told_it_cannot() {
    let parts = every_pack();
    let world = |on: &str| -> At {
        let named = WORLDS.iter().find(|w| w.0.eq_ignore_ascii_case(on));
        // Small bodies: about a kilometre across at a rubble pile's density.
        *named.unwrap_or(&match on {
            "venus" => ("Venus", 6.0518e6, 8.87, 65.0, 15_900.0, 1.9e-4, 9.2e6),
            _ => ("a small body", 1000.0, 5.6e-4, 0.0, 1.0, 1.7e-4, 0.0),
        })
    };
    let mut wrong = vec![];
    for (pack, least) in RECORDS {
        let all = came_down(pack);
        println!("{pack}: {} craft and worlds", all.len());
        assert!(all.len() > least, "{pack}: {}", all.len());
        for (id, on) in &all {
            let b = built(&parts, id).unwrap_or_else(|| panic!("{id} has no parts"));
            let v = down(&parts, &b, world(on)).0;
            // A rover or a helicopter is carried down, and the answer says so.
            let carried = (b.figures.drives || b.figures.blades.is_some())
                && v.words.contains("something has to carry it there");
            // Starship and its booster came down into a tower's arms or upright into the sea, the booster from where
            // it let go of the ship and not from orbit.
            let family = ["starship", "super-heavy", "booster", "tanker", "stack"];
            let caught = family
                .iter()
                .any(|s| id.rsplit('.').next().unwrap().starts_with(s))
                && {
                    assert!(v.words.contains("no legs"), "{id}: {}", v.words);
                    let thrown = id.contains("super-heavy") || id.contains("booster");
                    let from = thrown.then_some(EntryState {
                        // The top of Booster 23's way home (scripts/spaceflight/starship-16-booster-home.json).
                        altitude_m: 95_609.0,
                        speed_m_s: 903.0,
                        flight_path_deg: 0.0,
                    });
                    let v = come(&parts, &b, world(on), from, true).0;
                    assert!(v.can == Can::Yes, "{id}, caught: {}", v.words);
                    true
                };
            if v.can == Can::No && !carried && !caught {
                wrong.push(format!("{pack} {id} on {on}: {}", v.words));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

/// The Space Shuttle comes home to a runway from what its parts say (LA3). Its crews' manual (OI-25) has it touch at 195
/// to 205 knots (100 to 105 m/s) and at 3 ft/s, on tyres good to 225 knots, and Buran touched at 280 to 360 km/h (78 to
/// 100 m/s). None of that but the tyres is told to the sums.
#[test]
fn the_shuttle_glides_home_to_a_runway() {
    let parts = every_pack();
    for (id, kg, touches) in [
        ("space-shuttle-orbiter", 95_000.0, 88.0..108.0),
        ("buran-orbiter", 82_000.0, 78.0..100.0),
    ] {
        let mut b = built(&parts, id).unwrap();
        // As heavy as it came home.
        b.figures.dry_kg = kg;
        let [moon, mars, earth, titan] = WORLDS.map(|w| down(&parts, &b, w));
        println!(
            "{id} {:?}\n{:?}\n{:?}\n{:?}",
            b.figures.wings, earth.2.outcome, mars.0, titan.0
        );
        for e in &earth.2.events {
            println!("  {:.0} {}", e.t_s, e.text);
        }
        assert_eq!(earth.0.can, Can::Yes, "{id}: {}", earth.0.words);
        let o = &earth.2.outcome;
        let r = o.roll.as_ref().expect("it rolls");
        assert!(touches.contains(&r.speed_m_s), "{id}: {r:?}");
        assert!((0.3..2.0).contains(&o.touchdown_m_s), "{id}: {o:?}");
        assert!((1_200.0..3_500.0).contains(&r.distance_m), "{id}: {r:?}");
        assert!((10.0..22.0).contains(&r.approach_deg), "{id}: {r:?}");
        assert!(o.peak_g < 3.0, "{id}: {o:?}");
        let last = earth.2.telemetry.last().unwrap();
        assert!(last.phase == "roll" && last.speed_m_s < 0.01, "{last:?}");
        // Mars's air is too thin for these wings, and with none there is nothing to glide on. Titan's is thick.
        assert_eq!(mars.0.can, Can::No, "{id}: {}", mars.0.words);
        assert!(
            mars.0.words.contains("wings hold it up"),
            "{}",
            mars.0.words
        );
        assert_eq!(moon.0.can, Can::No, "{id}: {}", moon.0.words);
        assert_eq!(titan.0.can, Can::Yes, "{id}: {}", titan.0.words);
        assert!(titan.2.outcome.roll.as_ref().unwrap().speed_m_s < 30.0);
        // With its wheels not told, it is not known: with its wings gone, it falls.
        let mut c = b.clone();
        (c.figures.wheels, c.figures.stands) = (None, Stands::Nothing);
        assert_eq!(down(&parts, &c, WORLDS[2]).0.can, Can::Unknown);
    }
}

/// Each capsule comes home on its own shield and parachutes, about as fast as its agency says: the sums are not told.
#[test]
fn the_real_capsules_come_home_on_their_parachutes() {
    let parts = every_pack();
    for (id, real_m_s) in [
        ("mercury", 9.1),
        ("gemini", 9.1),
        ("apollo-cm", 9.8),
        ("soyuz-ms", 7.2),
        ("shenzhou", 7.0),
        ("dragon-2", 7.6),
        ("orion", 7.6),
    ] {
        let b = built(&parts, id).unwrap();
        let [moon, mars, earth, titan] = WORLDS.map(|w| down(&parts, &b, w));
        let o = &earth.2.outcome;
        println!(
            "{id}: {:.1} m/s (real {real_m_s}), {:.1} g, {:.0} W/cm2 of {:.0}, {:.0} s\n  {}\n  {}\n  {}\n  {}",
            o.touchdown_m_s, o.peak_g, o.peak_heat_w_cm2, earth.1.heat_limit_w_cm2, o.duration_s,
            earth.0.words, mars.0.words, moon.0.words, titan.0.words
        );
        for e in &earth.2.events {
            println!("    {:.0} {}", e.t_s, e.text);
        }
        assert_eq!(earth.0.can, Can::Yes, "{id}: {}", earth.0.words);
        // Where rockets take off the last of it (LA7), its speed is the one before they fire.
        let falls_m_s = match earth.1.brakes {
            Some(_) => o.chute_terminal_m_s.unwrap(),
            None => o.touchdown_m_s,
        };
        assert!((falls_m_s / real_m_s - 1.0).abs() < 0.16, "{id}: {o:?}");
        assert!(o.peak_g < 9.0, "{id}: {o:?}");
        let at = |kind: &str| {
            earth
                .2
                .events
                .iter()
                .find(|e| e.kind == kind)
                .map(|e| e.t_s)
        };
        assert!(at("drogue").unwrap() < at("chute").unwrap(), "{id}");
        // Mars's air is too thin for what was packed for Earth; Titan's is thick. The Moon has none: its engines decide.
        assert_eq!(mars.0.can, Can::No, "{id}: {}", mars.0.words);
        assert!(
            mars.0.words.contains("too thin for its parachutes"),
            "{}",
            mars.0.words
        );
        assert_eq!(titan.0.can, Can::Yes, "{id}: {}", titan.0.words);
        assert_ne!(moon.0.can, Can::Yes, "{id}: {}", moon.0.words);
        // Without its mains it is lost.
        let mut c = b.clone();
        c.figures.home.as_mut().unwrap().mains = None;
        assert_ne!(down(&parts, &c, WORLDS[2]).0.can, Can::Yes, "{id}");
    }
}
