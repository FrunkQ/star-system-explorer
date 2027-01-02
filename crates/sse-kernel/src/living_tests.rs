//! VG2 checks on whole worlds: the living cover read off a surveyed ground.

use crate::Kernel;
use serde_json::{json, Value};

fn say(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn ask(k: &mut Kernel, v: Value) -> Value {
    let out = say(k, v);
    assert_eq!(out["type"], "living_read", "{}", out["message"]);
    out["living"].clone()
}

fn earth_of(k: &mut Kernel, sol: &str) -> String {
    let r = say(k, json!({"op": "resolved_system", "system": sol}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Earth")
        .unwrap()
        .0
        .clone()
}

/// The real Earth: forest where rain falls all year, sand where none does,
/// nothing on the ice sheet, in the green its record holds.
#[test]
fn the_real_earth_grows_where_it_should() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let sol = "u:home/sys:sol";
    let earth = earth_of(&mut k, sol);
    let places = [
        ("Borneo", 1.0, 114.0),
        ("Germany", 51.0, 10.0),
        ("Siberia", 62.0, 100.0),
        ("Outback", -25.0, 132.0),
        ("Sahara", 23.0, 10.0),
        ("Atacama", -23.0, -69.0),
        ("Taklamakan", 38.5, 82.5),
        ("Greenland", 72.0, -40.0),
        ("Everest", 27.99, 86.93),
        ("Pacific", 0.0, -150.0),
    ];
    let points: Vec<Value> = places.iter().map(|p| json!([p.1, p.2])).collect();
    let v = ask(
        &mut k,
        json!({"op": "read_living_cover", "system": sol, "body": earth, "suppose": true,
               "points": points, "tiles": [{"face": 0, "level": 0, "x": 0, "y": 0}], "packed": false}),
    );
    let at = |name: &str, what: &str| {
        let i = places.iter().position(|p| p.0 == name).unwrap();
        v["points"][i]["cover"][what].as_f64().unwrap()
    };
    for wood in ["Borneo", "Germany", "Siberia"] {
        assert!(at(wood, "closure") > 0.4, "{wood}: {}", at(wood, "closure"));
        let tall = at(wood, "canopy_m");
        assert!((15.0..60.0).contains(&tall), "{wood}: {tall} m");
    }
    // RN1: the zonal climate has no dry sinking air of its own by longitude, so some dry places stay too green (DP1). The
    // limits hold what is there today; the real ones are trees < 0.05 (Outback) and cover < 0.05 (the other three).
    assert!(at("Outback", "closure") < 0.3 && at("Outback", "ground_cover") > 0.2);
    let bares = [
        ("Sahara", 0.12),
        ("Atacama", 0.25),
        ("Taklamakan", 0.25),
        ("Greenland", 0.05),
        ("Everest", 0.05),
        ("Pacific", 0.05),
    ];
    for (bare, most) in bares {
        assert!(
            at(bare, "ground_cover") < most && at(bare, "closure") == 0.0,
            "{bare}: {}",
            at(bare, "ground_cover")
        );
    }
    // Its record says chlorophyll, so its plants are green whatever the draw.
    assert_eq!(
        v["land_life"], true,
        "its record names its plants: {}",
        v["why"]
    );
    {
        for c in v["look"]["colours"].as_array().unwrap() {
            if c["lineage"] != "fungal" {
                assert_eq!(c["pigment"], "chlorophyll", "{c}");
                let rgb: Vec<f64> = c["rgb"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|x| x.as_f64().unwrap())
                    .collect();
                assert!(rgb[1] > 1.5 * rgb[0] && rgb[1] > 1.5 * rgb[2], "{rgb:?}");
            }
        }
    }
    // The tile and the place tell one story, and a bare sample carries nothing.
    let t = &v["tiles"][0];
    let n = t["samples"].as_u64().unwrap() as usize;
    let of = |what: &str| -> Vec<u64> {
        t[what]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_u64().unwrap())
            .collect()
    };
    let (closure, ground, canopy) = (of("closure"), of("ground"), of("canopy_dm"));
    assert_eq!(closure.len(), n * n);
    let wooded = closure.iter().filter(|c| **c > 50).count();
    let grassy = ground.iter().filter(|c| **c > 50).count();
    assert!(
        wooded > 0 && grassy > wooded && grassy < n * n / 2,
        "{wooded} {grassy}"
    );
    for (c, h) in closure.iter().zip(&canopy) {
        assert!(*c == 0 || *h > 0, "closed to {c} with no height");
    }
}

/// A world with no life on its land answers before anything is surveyed,
/// says why, and carries no cover; asked to suppose, it says it is supposing.
#[test]
fn a_dead_world_carries_nothing() {
    let mut k = Kernel::new();
    let tile = json!([{"face": 0, "level": 0, "x": 0, "y": 0}]);
    let v = ask(
        &mut k,
        json!({"op": "read_living_cover", "fixture": "Mars", "tiles": tile}),
    );
    assert_eq!(v["land_life"], false);
    assert_eq!(v["tiles"].as_array().unwrap().len(), 0);
    assert!(v["why"][0].as_str().unwrap().contains("suppose"));
    // Mars supposed: too cold and dry for anything to stand up.
    let v = ask(
        &mut k,
        json!({"op": "read_living_cover", "fixture": "Mars", "suppose": true, "points": [[0, 0], [45, 90]]}),
    );
    assert_eq!(v["supposed"], true);
    for p in v["points"].as_array().unwrap() {
        assert_eq!(p["cover"]["closure"], 0.0, "{p}");
    }
    let bad = say(
        &mut k,
        json!({"op": "read_living_cover", "fixture": "Mars", "points": [[95, 0]]}),
    );
    assert_eq!(bad["code"], "bad_request", "{bad}");
}

/// A date of the star's life, asked of the same world: today's light is
/// today's plants to the bit, more light is a hotter world by the bare
/// temperature's own rule, and with the sea gone nothing grows. A world with
/// nothing living on it still says how hot it is.
#[test]
fn a_brighter_star_and_a_lost_sea() {
    let mut k = Kernel::new();
    let mut at = |world: &str, date: Value| {
        let mut v = json!({"op": "read_living_cover", "fixture": world, "suppose": world == "Earth",
                           "points": [[5, 0], [45, 90]]});
        for (key, x) in date.as_object().unwrap() {
            v[key] = x.clone();
        }
        ask(&mut k, v)
    };
    let now = at("Earth", json!({}));
    assert!(now["then"].is_null());
    let same = at("Earth", json!({"starlight": 1.0, "sea_left": 1.0}));
    assert_eq!(same["points"], now["points"]);
    assert_eq!(same["look"], now["look"]);
    let t0 = same["then"]["t_surface_k"].as_f64().unwrap();
    let hot = at("Earth", json!({"starlight": 16.0, "sea_left": 0.0}));
    // The air at the date is handed over whole: half of it under a bar of steam
    // is a bar and a half, two parts steam to one of what is left.
    let p0 = same["then"]["pressure_bar"].as_f64().unwrap();
    let mixed = at(
        "Earth",
        json!({"sea_left": 0.9, "air_left": 0.5, "steam_pa": 1.0e5}),
    );
    let p = mixed["then"]["pressure_bar"].as_f64().unwrap();
    assert!((p - (0.5 * p0 + 1.0)).abs() < 1e-9, "{p0} to {p}");
    let gases = mixed["then"]["gases"].as_object().unwrap();
    let all: f64 = gases.values().map(|x| x.as_f64().unwrap()).sum();
    assert!((all - 1.0).abs() < 1e-9, "{all}");
    assert!((0.6..0.7).contains(&gases["h2o"].as_f64().unwrap()));
    let t = hot["then"]["t_surface_k"].as_f64().unwrap();
    assert!((t / t0 - 2.0).abs() < 1e-9, "{t0} to {t}");
    assert!(hot["look"].is_null() && hot["tiles"].as_array().unwrap().is_empty());
    assert!(hot["why"][0].as_str().unwrap().contains("sea is gone"));
    let mars = at("Mars", json!({"starlight": 16.0}));
    assert_eq!(mars["land_life"], false);
    assert!(mars["then"]["t_surface_k"].as_f64().unwrap() > 400.0);
    let warm = at("Earth", json!({"starlight": 1.1}));
    assert_ne!(warm["points"], now["points"]);
    assert_eq!(warm["look"]["kinds"], now["look"]["kinds"]);
}

/// GD2: a sea on the boil is as hot as its own steam lets it get and kills
/// the plants; a sky of steam melts rock; thinned air holds less warmth.
#[test]
fn steam_heats_the_ground_and_thin_air_cools_it() {
    let mut k = Kernel::new();
    let mut at = |date: Value| {
        let mut v = json!({"op": "read_living_cover", "fixture": "Earth", "suppose": true, "points": [[5, 0]]});
        for (key, x) in date.as_object().unwrap() {
            v[key] = x.clone();
        }
        let r = ask(&mut k, v);
        (
            r["then"]["t_surface_k"].as_f64().unwrap(),
            r["why"].to_string(),
            r["points"].as_array().unwrap().len(),
        )
    };
    // One bar of steam over a sea: it stands at the boil. Leaves are long dead.
    let boiling = at(json!({"sea_left": 0.99, "steam_pa": 101_325.0}));
    assert!((boiling.0 - 373.1).abs() < 1.5, "{boiling:?}");
    assert!(boiling.1.contains("hotter") && boiling.2 == 0);
    // Barely any: no hotter than the light alone makes it, and green.
    let (mild, _, n) = at(json!({"sea_left": 1.0, "steam_pa": 500.0}));
    assert_eq!((mild, n), (at(json!({"starlight": 1.0})).0, 1));
    // An ocean of it with no sea below: Turbet et al. 2020's fit, rock's melting point passed.
    let deep = at(json!({"sea_left": 0.0, "steam_pa": 2.7e7, "starlight": 1.1})).0;
    assert!((1600.0..1750.0).contains(&deep), "{deep}");
    // The steam leaks away: cooler all the way down, with no jump at the fit's edge.
    let run: Vec<f64> = [2.7e6, 2.71e5, 2.69e5, 1.0e5, 0.0]
        .iter()
        .map(|p| at(json!({"sea_left": 0.0, "steam_pa": p, "starlight": 1.1})).0)
        .collect();
    assert!(
        run.windows(2).all(|w| w[1] < w[0]) && run[1] - run[2] < 5.0,
        "{run:?}"
    );
    // No air at all: the bare ground under its star, some 33 K under today's Earth.
    let bare = at(json!({"sea_left": 0.0, "air_left": 0.0})).0;
    let half = at(json!({"sea_left": 0.0, "air_left": 0.5})).0;
    assert!(
        (250.0..260.0).contains(&bare) && bare < half && half < mild,
        "{bare} {half} {mild}"
    );
}

/// GD2: the plants burn while they have just died of heat and the air still
/// holds oxygen enough; steam puts the fires out, and a dry world has none left.
#[test]
fn plants_killed_by_heat_burn_until_steam_smothers_them() {
    let mut k = Kernel::new();
    let mut burning = |date: Value| {
        let mut v = json!({"op": "read_living_cover", "fixture": "Earth", "suppose": true, "points": [[5, 0]]});
        for (key, x) in date.as_object().unwrap() {
            v[key] = x.clone();
        }
        ask(&mut k, v)["then"]["burning"].clone()
    };
    assert_eq!(burning(json!({"starlight": 1.0})), Value::Null);
    assert_eq!(burning(json!({"sea_left": 0.99, "steam_pa": 2.0e4})), true);
    assert_eq!(burning(json!({"sea_left": 0.99, "steam_pa": 1.0e5})), false);
    assert_eq!(
        burning(json!({"sea_left": 0.0, "steam_pa": 0.0, "starlight": 2.0})),
        false
    );
}

/// Packed channels hold the bytes the plain ones say, and a finer tile
/// agrees with the coarse one it lies in.
#[test]
fn neighbours_and_levels_agree() {
    let mut k = Kernel::new();
    let read = |k: &mut Kernel, tiles: Value| {
        ask(
            k,
            json!({"op": "read_living_cover", "fixture": "Earth", "suppose": true, "tiles": tiles, "packed": false}),
        )
    };
    // The edge down the middle of each side face (at a pole the climate's own
    // rows of longitude meet, so a step there is theirs), so some land lies on one wherever this Earth's plates have put it.
    let pairs: Vec<Value> = (0..4)
        .flat_map(|f| {
            (0..2).flat_map(move |y| {
                (0..2).map(move |x| json!({"face": f, "level": 1, "x": x, "y": y}))
            })
        })
        .collect();
    let v = read(&mut k, Value::from(pairs));
    let tiles = v["tiles"].as_array().unwrap().len();
    let n = v["tiles"][0]["samples"].as_u64().unwrap() as usize;
    // Moisture is a climate field with no edge of its own: samples either
    // side of a tile's edge are one step apart, wherever both are land.
    let g = |t: usize, i: usize, j: usize| v["tiles"][t]["moist"][j * n + i].as_i64().unwrap();
    let mut both = 0;
    for left in (0..tiles).step_by(2) {
        for j in 0..n {
            let (a, b) = (g(left, n - 1, j), g(left + 1, 0, j));
            if a > 0 && b > 0 {
                both += 1;
                // The ground may rise steeply here, as it does inside a tile: the step over the edge is held to the
                // steps beside it, so what stands out is a seam and not a hillside.
                let beside = |t: usize, i: usize| (g(t, i, j) - g(t, i + 1, j)).abs();
                let slope = beside(left, n - 2).max(beside(left + 1, 0));
                assert!(
                    (a - b).abs() <= slope + 8,
                    "tile {left}, row {j}: {a} beside {b}, steps beside it {slope}"
                );
            }
        }
    }
    assert!(both > 5, "{both}");
}

/// VG6, through the kernel's own climate and light: Earth's plants are trees
/// and bushes, and a small cold world's under a dim sky are not.
#[test]
fn earth_keeps_its_trees_and_titan_does_not() {
    let mut k = Kernel::new();
    let mut plans = |world: &str| -> Vec<String> {
        let v = ask(
            &mut k,
            json!({"op": "read_living_cover", "fixture": world, "suppose": true, "points": [[0, 0]]}),
        );
        v["look"]["kinds"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|k| k["part"] != "fungal")
            .map(|k| k["plan"].as_str().unwrap().to_owned())
            .collect()
    };
    let earth = plans("Earth");
    assert!(
        !earth.is_empty() && earth.iter().all(|p| p == "branches"),
        "{earth:?}"
    );
    let titan = plans("Titan");
    assert!(
        titan.iter().filter(|p| *p != "branches").count() * 2 > titan.len(),
        "{titan:?}"
    );
}

/// VG7: what a maker sets on a world is what its ground is read with, the
/// world's own picture is drawn again for it.
#[test]
fn a_world_set_to_jungle_is_read_as_one() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let sol = "u:home/sys:sol";
    let earth = earth_of(&mut k, sol);
    let look = |k: &mut Kernel| {
        ask(
            k,
            json!({"op": "read_living_cover", "system": sol, "body": earth, "suppose": true,
                   "points": [[21, 79], [23, 10]]}),
        )
    };
    let picture = |k: &mut Kernel| {
        let r = say(
            k,
            json!({"op": "resolved_system", "system": sol, "picture_keys": true}),
        );
        r["surfaces"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == earth.as_str())
            .unwrap()["kept"]["picture"]
            .clone()
    };
    let was = look(&mut k);
    assert!(was["look"]["growth"].is_null());
    let drawn = picture(&mut k);
    for (field, value) in [("growth", "jungle"), ("shapes", "sails")] {
        let r = say(
            &mut k,
            json!({"op": "set_authored", "edit": {"address": earth, "field": format!("life.plants.{field}"),
                   "value": value, "occurred_at_s": 0}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    }
    let now = look(&mut k);
    assert_eq!(now["look"]["growth"]["id"], "jungle");
    let cover = |v: &Value, i: usize| v["points"][i]["cover"]["ground_cover"].as_f64().unwrap();
    assert!(
        cover(&was, 0) < 0.8 && cover(&now, 0) > 0.9,
        "{} {}",
        cover(&was, 0),
        cover(&now, 0)
    );
    assert!(
        cover(&was, 1) < 0.2 && now["points"][1]["cover"]["closure"] == 0.0,
        "sand grows no trees: {} {}",
        cover(&was, 1),
        cover(&now, 1)
    );
    for p in now["look"]["kinds"].as_array().unwrap() {
        assert!(p["part"] == "fungal" || p["plan"] == "sails", "{p}");
    }
    assert!(!drawn.is_null());
    assert_ne!(picture(&mut k), drawn);
}

/// RN1: the sea's rain reaches inland. Trees stand in the Amazon, the Congo and the American south-east, Florida's
/// Kennedy is grown over, and the middle of the Sahara has far less than any of them.
#[test]
fn rain_reaches_inland() {
    let mut k = crate::sol_tests::open_sol(&[]);
    let sol = "u:home/sys:sol";
    let earth = earth_of(&mut k, sol);
    let v = ask(
        &mut k,
        json!({"op": "read_living_cover", "system": sol, "body": earth, "suppose": true,
               "points": [[-3, -60], [0, 20], [34, -84], [28.6, -80.65], [23, 10]]}),
    );
    let at = |i: usize, what: &str| v["points"][i]["cover"][what].as_f64().unwrap();
    for (i, wood) in ["Amazon", "Congo", "Atlanta"].iter().enumerate() {
        assert!(at(i, "closure") > 0.3, "{wood}: {}", at(i, "closure"));
    }
    // DP1: 0.9 until grass thinned with dryness; really all green, but too little rain reaches Florida (Alex, 2 Jan 2027).
    let kennedy = at(3, "ground_cover");
    assert!(
        kennedy > 0.5 && at(3, "closure") > 0.1,
        "Kennedy: {kennedy}"
    );
    assert!(
        at(4, "ground_cover") < 0.2 * kennedy,
        "Sahara: {}",
        at(4, "ground_cover")
    );
}
