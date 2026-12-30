//! GZ15 (grand zoom design 6.3 points 6 and 7): one place for each halo,
//! the same at every level, and the drift that place gives. GZ0 measured
//! the gap this closes: galaxies sat a few Mpc apart between the web cube
//! and the catalogue (`sse-cosmos` `gz0_tests`).

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn open(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": seed, "seed": seed}),
    );
    assert!(r["type"] != "error", "{r}");
    k
}

fn v3(v: &Value) -> [f64; 3] {
    serde_json::from_value(v.clone()).unwrap()
}

fn dist(a: [f64; 3], b: [f64; 3]) -> f64 {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    sse_core::math::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
}

#[test]
fn a_galaxy_sits_in_one_place_in_the_cell_the_cube_and_the_sky() {
    let mut k = open("gz15a");
    let home = send(&mut k, json!({"op": "home_galaxy"}))["home"].clone();
    let cell = home["cell"].clone();
    let hc = send(
        &mut k,
        json!({"op": "halo_cell", "cell": cell, "min_mass_msun": 1.0e11}),
    );
    assert_eq!(hc["type"], "halo_celled", "{hc}");
    let haloes = hc["cell"]["haloes"].as_array().unwrap().clone();
    assert!(haloes.len() > 2, "{}", haloes.len());
    // The home answer and the cell agree on home's place.
    let h0 = haloes
        .iter()
        .find(|h| h["address"] == home["halo"])
        .expect("home is in its own cell");
    assert_eq!(h0["position_mpc"], home["position_mpc"]);
    // The cell's place is moved off the catalogue's starting point: the
    // gap GZ0 measured is now carried, not dropped.
    let moved: Vec<f64> = haloes
        .iter()
        .map(|h| dist(v3(&h["position_mpc"]), v3(&h["start_mpc"])))
        .collect();
    assert!(moved.iter().any(|d| *d > 0.1), "{moved:?}");

    // The web cube's galaxies today, round the cell: each halo of the cell
    // is in the cube at the cell's place (matched by mass, which is exact).
    let side = hc["cell"]["side_mpc"].as_f64().unwrap();
    let origin = v3(&hc["cell"]["origin_mpc"]);
    let centre = origin.map(|x| x + 0.5 * side);
    let cube = send(
        &mut k,
        json!({"op": "web_slice", "cube": true, "haloes": true, "galaxy_floor_msun": 1.0e11,
               "centre": centre, "extent_mpc": side, "n": 8}),
    );
    let gals = cube
        .as_object()
        .and_then(|o| o.values().find_map(|v| v.get("galaxies")))
        .and_then(Value::as_array)
        .unwrap_or_else(|| panic!("no galaxies in {cube}"))
        .clone();
    let mut matched = 0;
    for h in &haloes {
        let m = h["mass_msun"].as_f64().unwrap();
        if let Some(g) = gals
            .iter()
            .find(|g| (g["halo_msun"].as_f64().unwrap() / m - 1.0).abs() < 1e-12)
        {
            assert!(
                dist(v3(&g["position"]), v3(&h["position_mpc"])) < 1e-9,
                "{} at {} in the cube, {} in the cell",
                h["address"],
                g["position"],
                h["position_mpc"]
            );
            matched += 1;
        }
    }
    assert!(matched > 2, "{matched} haloes matched");

    // The sky: every galaxy seen is at its place from home's place.
    let sky = send(
        &mut k,
        json!({"op": "sky_from_here", "galaxies": true, "stars": false, "limit_mag": 12.0}),
    );
    let seen = sky
        .as_object()
        .and_then(|o| o.values().find_map(|v| v.get("galaxies")))
        .and_then(Value::as_array)
        .unwrap_or_else(|| panic!("no galaxies in {sky}"))
        .clone();
    let near: Vec<&Value> = seen
        .iter()
        .filter(|g| g["satellite"] != true && !g["start_mpc"].is_null())
        .collect();
    assert!(!near.is_empty(), "no galaxies beyond home's own");
    for g in near.into_iter().take(3) {
        let addr = g["address"].as_str().unwrap();
        let cell_key = addr
            .rsplit_once("/halo:")
            .unwrap()
            .0
            .rsplit_once("cell:")
            .unwrap()
            .1;
        let idx: Vec<i64> = cell_key.split('.').map(|x| x.parse().unwrap()).collect();
        let c = send(
            &mut k,
            json!({"op": "halo_cell", "cell": idx, "min_mass_msun": 1.0e10, "limit": 1000}),
        );
        let h = c["cell"]["haloes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|h| h["address"] == addr)
            .unwrap_or_else(|| panic!("{addr} not in its cell"));
        let d = dist(v3(&h["position_mpc"]), v3(&home["position_mpc"]));
        let seen_d = g["distance_mpc"].as_f64().unwrap();
        // From home's centre; the observer sits at the Sun's place, about
        // 8 kpc off it. Before GZ15 the sky read the starting points, a few
        // Mpc from here.
        assert!(
            (d - seen_d).abs() < 0.02,
            "{addr}: {seen_d} Mpc seen, {d} by the cells"
        );
    }
}

#[test]
fn every_galaxy_drifts_and_the_drift_shifts_its_light() {
    let mut k = open("gz15b");
    let home = send(&mut k, json!({"op": "home_galaxy"}))["home"].clone();
    let hc = send(
        &mut k,
        json!({"op": "halo_cell", "cell": home["cell"], "min_mass_msun": 1.0e11}),
    );
    let speeds: Vec<f64> = hc["cell"]["haloes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|h| {
            let v = v3(&h["drift_kms"]);
            sse_core::math::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
        })
        .collect();
    // Linear-theory peculiar velocities are hundreds of km/s (the Local
    // Group moves at about 630 km/s against the CMB).
    for s in &speeds {
        assert!(*s > 10.0 && *s < 3000.0, "{speeds:?}");
    }
    let sky = send(
        &mut k,
        json!({"op": "sky_from_here", "galaxies": true, "stars": false, "limit_mag": 12.0}),
    );
    let seen = sky
        .as_object()
        .and_then(|o| o.values().find_map(|v| v.get("galaxies")))
        .and_then(Value::as_array)
        .unwrap()
        .clone();
    let c_kms = 299_792.458;
    let mut checked = 0;
    for g in seen.iter().filter(|g| !g["radial_kms"].is_null()) {
        let z = g["redshift"].as_f64().unwrap();
        let zc = g["redshift_expansion"].as_f64().unwrap();
        let vr = g["radial_kms"].as_f64().unwrap();
        assert!(((1.0 + z) / (1.0 + zc) - 1.0 - vr / c_kms).abs() < 1e-12);
        checked += 1;
    }
    assert!(checked > 0, "no galaxy beyond home's own");
}

/// V9w6: a cube of strands answers packed on the lane, its gas by table, its
/// haloes moved onto the strands; an ask without strands keeps its old limit.
#[test]
fn a_cube_of_strands_comes_on_the_lane() {
    let mut k = open("v9w6");
    let ask = |extra: Value| {
        let mut a = json!({"op": "web_slice", "cube": true, "strands": true,
            "centre": [0.0, 0.0, 0.0], "extent_mpc": 60.0, "n": 16});
        for (key, v) in extra.as_object().unwrap() {
            a[key] = v.clone();
        }
        a.to_string()
    };
    let slice = |text: &str| -> Value {
        let v: Value = serde_json::from_str(text).unwrap();
        v.as_object()
            .and_then(|o| o.values().find(|v| v.get("extent").is_some()).cloned())
            .unwrap_or_else(|| panic!("no slice in {v}"))
    };
    let (text, segs) = k.handle_lane(&ask(json!({})));
    let s = slice(&text);
    let seg = |key: &str| &segs[s[key]["$lane"].as_u64().unwrap() as usize];
    assert_eq!(seg("place").bytes.len(), 16 * 16 * 16 * 3 * 2);
    assert_eq!(seg("crowding").bytes.len(), 16 * 16 * 16 * 2);
    // The cube's matter is its parcels': the mean density over its volume.
    let mass = s["parcel_msun"].as_f64().unwrap() * 4096.0;
    assert!((60.0_f64 * 60.0 * 60.0 * 3.0e10..60.0 * 60.0 * 60.0 * 5.0e10).contains(&mass));
    assert!(s["finest_mpc"].as_f64().unwrap() < 16.0);
    for (extra, ok) in [
        (json!({"n": 129}), false),
        (json!({"cube": false}), false),
        (json!({"strands": false, "n": 49}), false),
        (json!({"strands": false, "n": 48}), true),
    ] {
        let r: Value = serde_json::from_str(&k.handle_json(&ask(extra.clone()))).unwrap();
        assert_eq!(r.to_string().contains("bad_request"), !ok, "{extra}");
    }
    // The same galaxies, moved.
    let mut galaxies = |strands: bool, t_gyr: f64| {
        let r = k.handle_json(&ask(json!({"strands": strands, "haloes": true,
            "t_gyr": t_gyr, "galaxy_floor_msun": 1.0e12})));
        slice(&r)["galaxies"].as_array().unwrap().clone()
    };
    let (fine, plain) = (galaxies(true, 13.0), galaxies(false, 13.0));
    assert!(fine.len() > 10 && plain.len() > 10);
    assert_ne!(fine[0]["position"], plain[0]["position"]);
    // Their haloes are found once for every time and both ways of moving them
    // (the tests' store works each reuse out again and compares).
    assert!(galaxies(false, 6.0).len() < plain.len());
    let kept = k.kept().counts()["web.cube_haloes"].clone();
    assert_eq!((kept.misses, kept.hits), (1, 2), "{kept:?}");
}

/// V9w7: a home picked from the web, the way in kept with it, and the way
/// along the strands between them.
#[test]
fn a_home_keeps_its_way_in_and_the_route_to_it() {
    let mut k = open("v9w7");
    let before = send(&mut k, json!({"op": "home_galaxy", "route": true}))["home"].clone();
    assert!(before["route"].is_null() && before.get("entry_mpc").is_none());
    let cube = send(
        &mut k,
        json!({"op": "web_slice", "cube": true, "haloes": true, "strands": true, "n": 64,
               "galaxy_floor_msun": 3.0e12, "centre": [0.0, 0.0, 0.0], "extent_mpc": 140.0}),
    );
    let far = cube["web"]["galaxies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|g| dist(v3(&g["position"]), [0.0; 3]) > 50.0)
        .unwrap()
        .clone();
    let safe = far["safe_share"].as_f64().unwrap();
    assert!(safe > 0.0 && safe <= 1.0);
    let set = send(
        &mut k,
        json!({"op": "set_home", "halo": far["address"], "entry": [2.0, 0.0, -1.0]}),
    );
    assert_eq!(set["type"], "home_set", "{set}");
    let home = send(&mut k, json!({"op": "home_galaxy", "route": true}))["home"].clone();
    assert_eq!(home["halo"], far["address"]);
    assert_eq!(home["entry_mpc"], json!([2.0, 0.0, -1.0]));
    let way = home["route"].as_array().unwrap();
    assert_eq!(v3(&way[0]), [2.0, 0.0, -1.0]);
    let end = v3(&way[way.len() - 1]);
    let off = dist(end, v3(&far["position"]));
    assert!(off < 3.0, "ends {off} Mpc from the galaxy as drawn");
    // A new home without a way in keeps the old one; a wild one is refused.
    let set = send(&mut k, json!({"op": "set_home"}));
    assert_eq!(set["home"]["entry_mpc"], json!([2.0, 0.0, -1.0]));
    let bad = send(
        &mut k,
        json!({"op": "set_home", "entry": [1.0e9, 0.0, 0.0]}),
    );
    assert_eq!(bad["code"], "bad_request");
}
