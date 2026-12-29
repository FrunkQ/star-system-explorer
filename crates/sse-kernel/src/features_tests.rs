//! R2 and R3: a world's craters, landforms, caves and rocks as things of the
//! one collapse engine: found from their key alone, kept once, read back.

use crate::sol_tests::{open_sol, SOL};
use serde_json::{json, Value};
use sse_core::Address;
use std::collections::{BTreeMap, BTreeSet};

fn ask(k: &mut crate::Kernel, req: Value) -> Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn world(name: &str) -> (crate::Kernel, String) {
    let mut k = open_sol(&[]);
    let r = ask(&mut k, json!({"op":"resolved_system","system":SOL}));
    let a = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap();
    (k, a)
}

fn kept(k: &mut crate::Kernel, a: &str) -> sse_resolve::Thing {
    let st = k
        .universe()
        .unwrap()
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(i64::MAX));
    sse_resolve::kept(&st, &a.parse().unwrap()).unwrap_or_else(|| panic!("{a} is not kept"))
}

fn keep(k: &mut crate::Kernel, a: &str, why: &str) -> Value {
    ask(k, json!({"op":"keep_thing","address":a,"reason":why}))
}

fn read(k: &mut crate::Kernel, body: &str, site: Value) -> Value {
    let r = ask(
        k,
        json!({"op":"read_ground_character","system":SOL,"body":body,"quick":true,"site":site}),
    );
    assert_eq!(r["type"], "ground_read", "{r}");
    r["ground"].clone()
}

/// The middle of one of a world's lava tube fields, where caves are.
fn over_tubes(k: &mut crate::Kernel, body: &str) -> (f64, f64) {
    let sv = ask(
        k,
        json!({"op":"survey_surface","system":SOL,"body":body,"quick":true,"limit":0}),
    );
    let d: Vec<f64> = sv["survey"]["tubes"][0]["dir"]
        .as_array()
        .expect("a tube field")
        .iter()
        .map(|x| x.as_f64().unwrap())
        .collect();
    (
        sse_core::math::asin(d[2]).to_degrees(),
        sse_core::math::atan2(d[1], d[0]).to_degrees(),
    )
}

/// A scan is one event of what stands out; each thing in it, asked for by its
/// address alone on a kernel that never scanned, is the same record: the
/// harness's order-of-looking rule on the levels' real paths.
fn scan_and_ask_again(on: &str, at: Option<(f64, f64)>, level: &str) {
    let (mut k, world_a) = world(on);
    let (lat, lon) = at.unwrap_or_else(|| over_tubes(&mut k, &world_a));
    let events = |k: &mut crate::Kernel| k.universe().unwrap().chronicle.len();
    let before = events(&mut k);
    let scan = json!({"op":"keep_scan","system":SOL,"body":world_a,
        "site":{"lat_deg":lat,"lon_deg":lon,"radius_m":60000,"min_size_m":400}});
    let r = ask(&mut k, scan.clone());
    assert_eq!(r["type"], "scan_kept", "{r}");
    let list: Vec<String> = r["addresses"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a.as_str().unwrap().to_string())
        .collect();
    assert!(!list.is_empty(), "{r}");
    assert_eq!(r["new"], list.len());
    assert!(list.len() <= crate::features::SCAN_KEEPS);
    assert_eq!(events(&mut k), before + 1, "one scan, one event");
    // Again: nothing new, nothing written.
    let again = ask(&mut k, scan);
    assert_eq!(
        (&again["new"], &again["state_hash"]),
        (&json!(0), &r["state_hash"])
    );
    assert_eq!(events(&mut k), before + 1);

    let (mut fresh, _) = world(on);
    let mut levels: BTreeMap<String, usize> = BTreeMap::new();
    let mut things = vec![];
    for a in list.iter().rev().step_by(1 + list.len() / 8) {
        let one = keep(&mut fresh, a, "scan");
        assert_eq!(one["type"], "thing_kept", "{one}");
        let (scanned, asked) = (kept(&mut k, a), kept(&mut fresh, a));
        assert_eq!(scanned, asked, "{a}");
        *levels.entry(asked.level.clone()).or_default() += 1;
        things.push(asked);
    }
    assert!(levels.contains_key(level), "{levels:?}");
    // No level here claims stock, and no flow is left with one end.
    for (level, _) in levels {
        let own: Vec<_> = things
            .iter()
            .filter(|t| t.level == level)
            .cloned()
            .collect();
        let row = crate::levels::levels().get(&level).unwrap();
        sse_resolve::harness::closure(row, &BTreeMap::new(), &own).unwrap();
        assert!(own.iter().all(|t| t.facts.keys().all(|f| row.owns_fact(f))));
    }
}

#[test]
fn a_scan_over_lava_keeps_caves_as_each_key_alone_finds_them() {
    scan_and_ask_again("Moon", None, "cave");
}

/// Io is charted to 3 km, so a scan finds the smaller landforms.
#[test]
fn a_scan_keeps_landforms_as_each_key_alone_finds_them() {
    scan_and_ask_again("Io", Some((15.1191, 120.0049)), "landform");
}

/// Every feature below the fact floor a site lists is the one its key names,
/// and two windows that share ground place the same features on it.
#[test]
fn small_landforms_are_their_keys_from_any_window() {
    let (mut k, mars) = world("Mars");
    let (lat, lon) = (-14.0, -59.0);
    let ids = |g: &Value| -> BTreeMap<String, Value> {
        g["landforms"]["landforms"]
            .as_array()
            .unwrap()
            .iter()
            .map(|l| {
                (
                    l["label"]["address"].as_str().unwrap().to_string(),
                    l.clone(),
                )
            })
            .collect()
    };
    let near = ids(&read(
        &mut k,
        &mars,
        json!({"lat_deg":lat,"lon_deg":lon,"radius_m":1500,"min_size_m":5}),
    ));
    let wide = ids(&read(
        &mut k,
        &mars,
        json!({"lat_deg":lat,"lon_deg":lon,"radius_m":3000,"min_size_m":5}),
    ));
    assert!(near.len() >= 5, "{} landforms", near.len());
    assert!(wide.len() > near.len());
    let missing: Vec<_> = near.keys().filter(|a| !wide.contains_key(*a)).collect();
    assert!(missing.is_empty(), "only in the small window: {missing:?}");
    for (a, l) in near.iter().step_by(1 + near.len() / 2) {
        let r = keep(&mut k, a, "visit");
        assert_eq!(r["level"], "landform", "{r}");
        let t = kept(&mut k, a);
        let f = |n: &str| crate::adopt::as_f64(&t.facts[n]).unwrap();
        assert_eq!(f("place.size"), l["size_m"].as_f64().unwrap(), "{a}");
        assert!((f("feature.height") - l["height_m"].as_f64().unwrap()).abs() < 1e-9);
        assert!((f("place.lat").to_degrees() - l["lat_deg"].as_f64().unwrap()).abs() < 1e-9);
    }
}

/// A kept landform is drawn from its record: what the GM changes shows, and
/// nothing else moves.
#[test]
fn a_kept_landform_is_drawn_as_its_record_says() {
    let (mut k, mars) = world("Mars");
    let site = json!({"lat_deg":-14.0,"lon_deg":-59.0,"radius_m":600,"min_size_m":5});
    let list = |g: &Value| g["landforms"]["landforms"].as_array().unwrap().clone();
    let before = list(&read(&mut k, &mars, site.clone()));
    let a = before[0]["label"]["address"].as_str().unwrap().to_string();
    let r = keep(&mut k, &a, "edit");
    assert_eq!(r["new"], true, "{r}");
    let same = list(&read(&mut k, &mars, site.clone()));
    assert_eq!(same[0]["size_m"], before[0]["size_m"]);
    assert_eq!(same[0]["kept"], true);
    let e = ask(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":a,"field":"feature.height","value":77.0}]}),
    );
    assert_eq!(e["type"], "authored", "{e}");
    let after = list(&read(&mut k, &mars, site));
    assert_eq!(after.len(), before.len());
    assert_eq!(after[0]["height_m"], 77.0, "the record, not the draw");
    assert_eq!(after[1..], before[1..]);
}

/// A name keeps what it names, and the kept record holds the name the world
/// gave it: the typed one is the `rename` over it.
#[test]
fn a_name_keeps_the_feature_it_names() {
    let (mut k, moon) = world("Moon");
    let a = format!("{moon}/feature:crater@0");
    let r = ask(
        &mut k,
        json!({"op":"rename","address":a,"text":"Alpha Base Crater","at_s":0}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let t = kept(&mut k, &a);
    assert_eq!(t.level, "crater");
    assert_eq!(
        t.kept_by.iter().map(|w| w.name()).collect::<Vec<_>>(),
        ["name"]
    );
    assert!(
        !t.facts.contains_key("feature.name"),
        "a real world's ground: {t:?}"
    );
    // Nothing drawn at that key: still only a name.
    let b = format!("{moon}/feature:crater@99999");
    let r = ask(
        &mut k,
        json!({"op":"rename","address":b,"text":"Nowhere","at_s":0}),
    );
    assert_eq!(r["type"], "authored", "{r}");
}

/// Craters by number and by cell, a rock by its cell, and what is not there.
#[test]
fn craters_and_rocks_are_found_by_key_and_empty_cells_are_refused() {
    let (mut k, moon) = world("Moon");
    let sv = ask(
        &mut k,
        json!({"op":"survey_surface","system":SOL,"body":moon,"quick":true,"limit":0}),
    );
    let ids: BTreeSet<String> = sv["survey"]["register"]["features"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|f| f["kind"] == "crater")
        .filter_map(|f| f["address"].as_str().map(str::to_string))
        .collect();
    let mut asked: Vec<String> = ids
        .into_iter()
        .filter(|a| a.contains("/feature:crater@"))
        .take(2)
        .collect();
    let r = keep(&mut k, &format!("{moon}/feature:rock@0.24.0.0"), "look");
    assert_eq!(r["code"], "bad_request", "a look keeps no rock: {r}");
    // Rocks: walk the cells of one floor tile in the middle of face 0, class
    // by class, by the scatter's own rule.
    let (sys, body): (Address, Address) = (SOL.parse().unwrap(), moon.parse().unwrap());
    let rocks: Vec<(String, f64)> = k
        .on_world(&sys, &body, |w| {
            use sse_surface::rocks::{rock_of_cell, RockCell, RockGround};
            let gs = sse_surface::ground::settings();
            let g = sse_surface::ground::GroundWorld::of_kept(w.sv.keyed(), &gs).unwrap();
            let samples = w.sv.atlas.settings().tile_samples;
            let base = g.floor_level as u32 + samples.ilog2();
            let mut read = None;
            let mut out = vec![];
            for class in 6..11u32 {
                // A sample in from the tile's edge: a cell may read the sample beside its own.
                let mid = (1u32 << (base + class - 1)) + (1 << class);
                for i in 0..900 {
                    let key = [0, base + class, mid + i % 30, mid + i / 30];
                    let c = RockCell::of(key, g.floor_level, samples).unwrap();
                    let (tile, ground) = read.get_or_insert_with(|| {
                        let t = w.sv.tile(c.tile, sse_surface::SurveyState::Surveyed);
                        let t = t.as_ref().as_ref().ok().unwrap().clone();
                        let of = g.tile(&t);
                        (t, of)
                    });
                    assert_eq!(tile.key, c.tile, "one tile");
                    let cell_m = tile.spacing_m / f64::from(1u32 << class);
                    let rock = RockGround::of(tile, ground, c.sample).and_then(|of| {
                        rock_of_cell(w.sv.atlas.place_seed(), 0, class, c.i, c.j, cell_m, &of)
                    });
                    let [f, l, i, j] = key;
                    out.extend(
                        rock.map(|r| (format!("{moon}/feature:rock@{f}.{l}.{i}.{j}"), r.d_m)),
                    );
                }
            }
            Ok(out)
        })
        .unwrap_or_else(|_| panic!("the Moon"));
    assert!(rocks.len() >= 3, "{} rocks", rocks.len());
    let rocks: Vec<(String, f64)> = rocks.into_iter().take(3).collect();
    for (a, _) in &rocks {
        assert_eq!(keep(&mut k, a, "name")["type"], "thing_kept");
    }
    for (a, d_m) in &rocks {
        let t = kept(&mut k, a);
        let f = |n: &str| crate::adopt::as_f64(&t.facts[n]).unwrap();
        assert_eq!((t.level.as_str(), f("place.size")), ("rock", *d_m));
        // Absolute: a rock someone can see, no wider than a house, lying flat
        // enough to stand, where its cell is (the middle of face 0).
        let (d, h) = (f("place.size"), f("feature.height"));
        assert!(
            (0.05..20.0).contains(&d) && h > 0.2 * d && h < 0.6 * d,
            "{t:?}"
        );
        assert!(f("rock.length") >= d);
        assert!(f("place.lat").abs() < 0.01 && f("place.lon").abs() < 0.01);
    }
    asked.extend(rocks.iter().take(2).map(|r| r.0.clone()));
    let keys: Vec<Address> = asked.iter().map(|a| a.parse().unwrap()).collect();
    let (mut other, _) = world("Moon");
    sse_resolve::harness::order_free(&keys, |a| {
        let a = a.to_string();
        let r = keep(&mut other, &a, "name");
        if r["type"] != "thing_kept" {
            return Err(r.to_string());
        }
        Ok(kept(&mut other, &a))
    })
    .unwrap();
    for bad in [
        "crater@999999",
        "crater@1.9.0.0.0",
        "rock@0.5.0.0",
        "cave@1",
    ] {
        let r = keep(&mut k, &format!("{moon}/feature:{bad}"), "scan");
        assert!(
            r["code"] == "no_thing" || r["code"] == "no_level",
            "{bad}: {r}"
        );
    }
}

/// Every kind of a table a level names is that level's and no other's.
#[test]
fn a_kind_belongs_to_one_level() {
    for (id, level) in [
        ("crater@1", "crater"),
        ("shield@1.2", "landform"),
        ("cinder-cone@0.9.1.1", "landform"),
        ("double-ridge@3", "landform"),
        ("solution-cave@0.9.1.1", "cave"),
        ("lava-tube@0.1.1.1", "cave"),
        ("rock@0.9.1.1", "rock"),
        ("vent@0.1.1", "vent"),
    ] {
        assert_eq!(
            crate::features::level_of(id).map(|l| l.id.as_str()),
            Some(level),
            "{id}"
        );
    }
    assert!(crate::features::level_of("ocean@4.9").is_none());
    let rows = &sse_surface::landforms::table().rows;
    let regimes = &sse_surface::settings().regime_features.landforms;
    for r in regimes.values().flatten() {
        assert!(!rows.iter().any(|x| x.id == r.kind && x.shape == "passage"));
    }
}
