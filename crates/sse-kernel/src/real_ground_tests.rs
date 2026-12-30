//! L7 real ground: the catalogued Solar System's worlds read their measured heights (packs/base-sol/ground) in
//! every tile, generated worlds do not, and finer than the map the tiles say the ground is generated fill.

use crate::sol_tests::open_sol;
use sse_core::math as m;

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

const SOL: &str = "u:home/sys:sol";

fn address_of(k: &mut crate::Kernel, name: &str) -> String {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"))
}

/// The tile key holding a place at a level, and the sample index in it.
fn key_at(lat_deg: f64, lon_deg: f64, level: u8, samples: u32) -> (u8, u32, u32, usize) {
    let (la, lo) = (lat_deg.to_radians(), lon_deg.to_radians());
    let d = [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)];
    let (f, u, v) = sse_surface::atlas::face_of(d);
    let n = (samples << level) as f64;
    let (ci, cj) = (((u + 1.0) * 0.5 * n) as u32, ((v + 1.0) * 0.5 * n) as u32);
    let (x, y) = (ci / samples, cj / samples);
    let idx = ((cj % samples) * samples + ci % samples) as usize;
    (f, x, y, idx)
}

fn tile(k: &mut crate::Kernel, body: &str, key: (u8, u32, u32), level: u8) -> serde_json::Value {
    let r = send(
        k,
        serde_json::json!({"op":"resolved_system","system":SOL,"tiles_only":true,
            "tiles":[{"body":body,"face":key.0,"level":level,"x":key.1,"y":key.2}]}),
    );
    assert_eq!(r["type"], "system_resolved", "{r}");
    assert!(
        r["refused"].as_array().unwrap().is_empty(),
        "{}",
        r["refused"]
    );
    r["tiles"][0].clone()
}

fn tags(t: &serde_json::Value) -> Vec<String> {
    t["tags"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_str().unwrap().to_string())
        .collect()
}

/// Root mean square of a tile's heights minus the mean of their 3 x 3 neighbours, m: how rough the ground is at
/// the tile's own spacing.
fn roughness_m(t: &serde_json::Value, samples: usize) -> f64 {
    let h: Vec<f64> = t["elevation_dm"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_f64().unwrap() / 10.0)
        .collect();
    let (mut sum, mut n) = (0.0, 0.0);
    for j in 1..samples - 1 {
        for i in 1..samples - 1 {
            let mut mean = 0.0;
            for dj in 0..3 {
                for di in 0..3 {
                    mean += h[(j + dj - 1) * samples + i + di - 1];
                }
            }
            let r = h[j * samples + i] - mean / 9.0;
            sum += r * r;
            n += 1.0;
        }
    }
    m::sqrt(sum / n)
}

/// Finer than Earth's map (19.5 km), the generated fill is as rough as the measured ground is steep: at 76 m the
/// Himalaya by Everest come out rough and central Kansas smooth, absolute in metres (real ground at 76 m from SRTM:
/// 7.9 m and 0.4 m on this measure, the kernel 9.1 m and 0.1 m; the fill was fitted to what the map misses, fudge
/// L7-fill). Went red with the fill gain at 0 (Everest 0.03 m).
#[test]
fn fill_is_as_rough_as_the_map_is_steep() {
    let mut k = open_sol(&[]);
    let earth = address_of(&mut k, "Earth");
    let rough = |k: &mut crate::Kernel, lat: f64, lon: f64| {
        let (f, x, y, _) = key_at(lat, lon, 9, 256);
        roughness_m(&tile(k, &earth, (f, x, y), 9), 256)
    };
    let everest = rough(&mut k, 27.988, 86.925);
    let kansas = rough(&mut k, 38.5, -98.5);
    eprintln!("roughness at 76 m: Everest {everest:.2} m, Kansas {kansas:.2} m");
    assert!(everest > 3.0, "Everest's ground is too smooth: {everest} m");
    assert!(kansas < 1.0, "Kansas's ground is too rough: {kansas} m");
}

/// L7b: Earth's tiles round Everest read the detail patch: the 305 m tile holding the summit rises above 8,500 m
/// (the globe alone gave 6.5 km there; red without the detail files).
#[test]
fn everest_stands_at_its_real_height() {
    let mut k = open_sol(&[]);
    let earth = address_of(&mut k, "Earth");
    let (f, x, y, _) = key_at(27.988, 86.925, 7, 256);
    let t = tile(&mut k, &earth, (f, x, y), 7);
    let top = t["elevation_dm"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_f64().unwrap() / 10.0)
        .fold(f64::MIN, f64::max);
    eprintln!("Everest's 305 m tile peaks at {top:.0} m");
    assert!(top > 8_500.0, "Everest's tile peaks at {top} m");
}

/// Utopia Planitia is smooth enough to land on, as Viking 2 and Zhurong did: the median roughness over 2 km
/// (heights less their best plane, as a landing site is judged) in the level-8 tile there is under 5 m, absolute (MOLA
/// at 463 m gives 2.8 m). Generated craters everywhere and an Earth-fitted fill made it 73 m (fudges L7-craters,
/// L7-fill); went red with the crater share and Mars's own fill gain removed.
#[test]
fn utopia_planitia_is_smooth_enough_to_land_on() {
    let mut k = open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let (f, x, y, _) = key_at(46.7, 117.5, 8, 256);
    let t = tile(&mut k, &mars, (f, x, y), 8);
    let h: Vec<f64> = t["elevation_dm"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_f64().unwrap() / 10.0)
        .collect();
    let r = 24usize; // 2 km at about 81 m
    let mut rough = vec![];
    let mut cy = r;
    while cy + r < 256 {
        let mut cx = r;
        while cx + r < 256 {
            let (mut n, mut sum, mut sx, mut sy, mut sxx, mut syy) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
            for j in cy - r..=cy + r {
                for i in cx - r..=cx + r {
                    let (dx, dy, v) = (i as f64 - cx as f64, j as f64 - cy as f64, h[j * 256 + i]);
                    n += 1.0;
                    sum += v;
                    sx += dx * v;
                    sy += dy * v;
                    sxx += dx * dx;
                    syy += dy * dy;
                }
            }
            let (mean, bx, by) = (sum / n, sx / sxx, sy / syy);
            let mut e2 = 0.0;
            for j in cy - r..=cy + r {
                for i in cx - r..=cx + r {
                    let (dx, dy) = (i as f64 - cx as f64, j as f64 - cy as f64);
                    let e = h[j * 256 + i] - (mean + bx * dx + by * dy);
                    e2 += e * e;
                }
            }
            rough.push(m::sqrt(e2 / n));
            cx += r;
        }
        cy += r;
    }
    rough.sort_by(f64::total_cmp);
    let median = rough[rough.len() / 2];
    eprintln!("Utopia Planitia: median roughness over 2 km {median:.1} m");
    assert!(
        median < 5.0,
        "Utopia Planitia is too rough to land on: {median} m"
    );
}

/// Olympus Mons stands where MOLA put it, in the globe tile the System view draws, absolute in metres; and the
/// Moon's South Pole-Aitken basin is a basin. Without the measured heights both are the generated ground's
/// (which has no idea where Olympus Mons is), so these fail.
#[test]
fn sol_worlds_draw_their_measured_heights() {
    let mut k = open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let (f, x, y, i) = key_at(18.65, 226.2 - 360.0, 1, 256);
    let t = tile(&mut k, &mars, (f, x, y), 1);
    assert!(
        tags(&t).iter().any(|s| s == "measured:mars-mola-463m"),
        "{:?}",
        tags(&t)
    );
    let top = t["elevation_dm"].as_array().unwrap()[i].as_i64().unwrap();
    assert!(top > 150_000, "Olympus Mons tile sample reads {top} dm");
    let moon = address_of(&mut k, "Moon");
    let (f, x, y, i) = key_at(-53.0, 191.0 - 360.0, 1, 256);
    let t = tile(&mut k, &moon, (f, x, y), 1);
    let floor = t["elevation_dm"].as_array().unwrap()[i].as_i64().unwrap();
    assert!(floor < -40_000, "South Pole-Aitken reads {floor} dm");
}

/// Finer than the map the ground is generated fill, and the tile says so; at the map's own levels it does not.
#[test]
fn finer_than_the_map_is_labelled_fill() {
    let mut k = open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let (f, x, y, _) = key_at(-4.6, 137.4, 1, 256);
    assert!(!tags(&tile(&mut k, &mars, (f, x, y), 1))
        .iter()
        .any(|s| s.starts_with("fill:")));
    let (f, x, y, _) = key_at(-4.6, 137.4, 4, 256);
    let fine = tags(&tile(&mut k, &mars, (f, x, y), 4));
    assert!(
        fine.iter().any(|s| s.starts_with("fill:generated-below-")),
        "{fine:?}"
    );
}

/// Real places carry their IAU names through the one register and rename path: Olympus Mons is in Mars's
/// register under its Gazetteer id, a typed rename wins over it, and no generated feature the map holds (wider than
/// it resolves) keeps an invented name.
#[test]
fn real_places_carry_their_iau_names() {
    let mut k = open_sol(&[]);
    let mars = address_of(&mut k, "Mars");
    let read = |k: &mut crate::Kernel| {
        let r = send(
            k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":mars,"limit":0}),
        );
        assert_eq!(r["type"], "surface_surveyed", "{r}");
        r["survey"]["register"].clone()
    };
    let reg = read(&mut k);
    let feats = reg["features"].as_array().unwrap();
    let olympus = feats
        .iter()
        .find(|f| f["original_name"] == "Olympus Mons")
        .unwrap_or_else(|| panic!("no Olympus Mons in {} features", feats.len()));
    assert_eq!(olympus["kind"], "peak");
    let id = olympus["id"].as_str().unwrap().to_string();
    assert!(id.starts_with("iau@"), "{id}");
    assert!(
        (olympus["lat_deg"].as_f64().unwrap() - 18.65).abs() < 0.5,
        "{olympus}"
    );
    assert!(
        feats.len() >= 2000,
        "every adopted Mars name: {}",
        feats.len()
    );
    // The climate's extremes are named for what they are (Hottest place), never invented.
    for f in feats {
        let id = f["id"].as_str().unwrap();
        if !id.starts_with("iau@") && !id.starts_with("climate@") {
            assert!(
                f["extent_km"].as_f64().unwrap() < 42.0,
                "invented name kept for a mapped feature: {f}"
            );
        }
    }
    // The one rename path: a typed name on the feature's address wins at the next read.
    let addr = olympus["address"].as_str().unwrap().to_string();
    let r = send(
        &mut k,
        serde_json::json!({"op":"rename","address":addr,"text":"Nix Olympica","at_s":0}),
    );
    assert!(r["type"] != "error", "{r}");
    let reg = read(&mut k);
    let typed = reg["renames"]
        .as_array()
        .unwrap()
        .iter()
        .any(|x| x["feature"] == id.as_str() && x["name"] == "Nix Olympica");
    assert!(typed, "{}", reg["renames"]);
}

/// Below the kernel's floor a real mountain face is drawn as rough as the measured map's own slopes make it (the
/// L7 fill), not with a material's half-metre bumps (the live Everest finding of 10 Dec: Land drew a flat tilted
/// slab with straight edges). The Khumbu face is tens of metres rough at the floor; the Kansas plains stay small.
/// Without `character_at` both read the material's own roughness, under a metre, and this fails.
#[test]
fn real_mountains_stay_rough_below_the_floor() {
    let mut k = open_sol(&[]);
    let earth = address_of(&mut k, "Earth");
    let r = send(
        &mut k,
        serde_json::json!({"op":"read_ground_character","system":SOL,"body":earth,"quick":true,
            "points":[[27.85, 86.925], [38.5, -98.5]]}),
    );
    assert_eq!(r["type"], "ground_read", "{r}");
    let p = &r["ground"]["points"];
    let rough = |i: usize| p[i]["character"]["roughness_m"].as_f64().unwrap_or(0.0);
    println!(
        "roughness at the floor: Everest {:.1} m, Kansas {:.2} m",
        rough(0),
        rough(1)
    );
    assert!(rough(0) > 10.0, "Everest at the floor: {}", p[0]);
    assert!(
        p[0]["why"][0].as_str().unwrap().contains("L7 fill"),
        "{}",
        p[0]
    );
    assert!(
        rough(1) < rough(0) / 5.0,
        "Kansas {} vs Everest {}",
        p[1],
        p[0]
    );
}

/// The real Moon's maria and Mercury's smooth plains are lava rock (L7 with L5): the generated plains the measured
/// map resolves are dropped, so the plains come from the IAU's named units where the map is smooth. Mare Imbrium is
/// basalt and dark against the highland regolith; the southern highlands are not basalt; Mercury's Borealis
/// Planitia is basalt but not a dark sea (its iron went to its core). Without `lava_plains` no basalt is found at
/// all and this fails.
#[test]
fn real_maria_are_lava_rock() {
    let mut k = open_sol(&[]);
    let survey = |k: &mut crate::Kernel, body: &str, lat: f64, lon: f64| {
        let (f, x, y, i) = key_at(lat, lon, 1, 256);
        let s = send(
            k,
            serde_json::json!({"op":"survey_surface","system":SOL,"body":body,"limit":0,
                "tiles":[{"face":f,"level":1,"x":x,"y":y}]}),
        );
        assert_eq!(s["type"], "surface_surveyed", "{s}");
        (s["survey"]["tiles"][0].clone(), i)
    };
    let mean = |t: &serde_json::Value, want: u64| {
        let (mut sum, mut n) = (0.0, 0usize);
        for (a, m) in t["albedo"]
            .as_array()
            .unwrap()
            .iter()
            .zip(t["material"].as_array().unwrap())
        {
            if m.as_u64() == Some(want) {
                sum += a.as_f64().unwrap();
                n += 1;
            }
        }
        (sum / n.max(1) as f64, n)
    };
    let moon = address_of(&mut k, "Moon");
    let (t, i) = survey(&mut k, &moon, 32.8, -15.6);
    assert_eq!(t["material"][i], 0, "Mare Imbrium is basalt");
    let ((mare, nm), (high, nh)) = (mean(&t, 0), mean(&t, 2));
    assert!(nm > 1000 && nh > 1000, "both in the tile: {nm} {nh}");
    assert!(mare < 0.7 * high, "the real maria are dark: {mare} {high}");
    let (t, i) = survey(&mut k, &moon, -45.0, 10.0);
    assert_ne!(t["material"][i], 0, "the southern highlands are not mare");
    let mercury = address_of(&mut k, "Mercury");
    let (t, i) = survey(&mut k, &mercury, 67.0, 32.0);
    assert_eq!(t["material"][i], 0, "Borealis Planitia is lava plains");
    let ((plains, _), (high, _)) = (mean(&t, 0), mean(&t, 2));
    assert!(
        plains > 0.9 * high,
        "Mercury's plains are not dark seas: {plains} {high}"
    );
}

/// The climate zones on the real Earth sit close enough to the published Köppen map (Peel et al. 2007, land without
/// Antarctica: tropical 19%, arid 30%), on the measured land, not the generated plate run: rainforest along the
/// equator, deserts and steppe in the subtropics, ice caps over Antarctica. Known gaps, not checked: the climate has no
/// longitude, so continental interiors are too mild in winter (temperate too wide, continental too rare) and too cold
/// in summer (ice cap at 60 to 70 N where the real ground is boreal forest and tundra).
#[test]
fn earth_zones_sit_near_the_real_koppen_map() {
    let mut k = open_sol(&[]);
    let earth = address_of(&mut k, "Earth");
    let s = send(
        &mut k,
        serde_json::json!({"op":"survey_surface","system":SOL,"body":earth,"limit":0}),
    );
    let z = &s["survey"]["climate"]["zones"];
    let codes = z["codes"].as_str().unwrap();
    let n = z["n"].as_u64().unwrap() as u32;
    let areas: Vec<&str> = z["areas"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["area"].as_str().unwrap())
        .collect();
    let g = sse_surface::plates::Grid::new(n);
    // Land and each area's cells by 10-degree band of latitude.
    let mut bands = vec![std::collections::BTreeMap::<&str, usize>::new(); 18];
    let mut land = 0usize;
    for (c, ch) in codes.chars().enumerate() {
        if ch == '.' {
            continue;
        }
        land += 1;
        let lat = m::asin(g.dirs[c][2]).to_degrees();
        let b = (((lat + 90.0) / 10.0) as usize).min(17);
        *bands[b]
            .entry(areas[(ch as u8 - b'a') as usize])
            .or_default() += 1;
    }
    let share = |b0: usize, b1: usize, want: &[&str]| {
        let (mut hit, mut all) = (0usize, 0usize);
        for row in &bands[b0..b1] {
            for (a, v) in row {
                all += v;
                if want.contains(a) {
                    hit += v;
                }
            }
        }
        hit as f64 / all.max(1) as f64
    };
    let land_share = land as f64 / codes.len() as f64;
    assert!(
        (0.24..0.34).contains(&land_share),
        "land {land_share:.3} of the world (real 0.29)"
    );
    let tropical = share(3, 18, &["rainforest", "savanna"]);
    let arid = share(3, 18, &["desert", "steppe", "rainless"]);
    assert!(
        (0.10..0.28).contains(&tropical),
        "tropical {tropical:.3} of land without Antarctica (real 0.19)"
    );
    assert!(
        (0.20..0.38).contains(&arid),
        "arid {arid:.3} of land without Antarctica (real 0.30)"
    );
    let wet_equator = share(8, 10, &["rainforest", "savanna"]);
    assert!(
        wet_equator > 0.6,
        "rainforest and savanna {wet_equator:.2} of land 10 S to 10 N"
    );
    let dry_subtropics = share(10, 12, &["desert", "steppe", "rainless"]);
    assert!(
        dry_subtropics > 0.5,
        "desert and steppe {dry_subtropics:.2} of land 10 to 30 N"
    );
    let antarctica = share(0, 2, &["ice-cap"]);
    assert!(
        antarctica > 0.93,
        "ice cap {antarctica:.2} of land south of 70 S"
    );
    let hottest = z["extremes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["role"] == "hottest")
        .unwrap();
    assert!(
        hottest["lat_deg"].as_f64().unwrap().abs() < 30.0
            && hottest["height_m"].as_f64().unwrap() >= 0.0,
        "{hottest}"
    );
}

/// Where the six Apollo landers stand (Wagner et al. 2017, Icarus 283, 92, doi:10.1016/j.icarus.2016.05.011): name, latitude, longitude, and the ground's slope there over
/// 83 m on the measured map (SLDEM2015), degrees.
const APOLLO: [(&str, f64, f64, f64); 6] = [
    ("Apollo 11", 0.67416, 23.47314, 3.7),
    ("Apollo 12", -3.01281, -23.42157, 6.6),
    ("Apollo 14", -3.64589, -17.47194, 1.4),
    ("Apollo 15", 26.13222, 3.63386, 2.2),
    ("Apollo 16", -8.97341, 15.49859, 0.8),
    ("Apollo 17", 20.19080, 30.77168, 2.4),
];

/// L7b, HC11: the Apollo landers stand on ground about as level as the real ground (Alex, 28 Dec 2026: "better make sure it
/// does not land on a slope like that unless it did!"). Went red without the patches.
#[test]
fn apollo_landed_on_ground_as_level_as_it_was() {
    let mut k = open_sol(&[]);
    let moon = address_of(&mut k, "Moon");
    for (name, la, lo, real) in APOLLO {
        let key = key_at(la, lo, 7, 256);
        let t = tile(&mut k, &moon, (key.0, key.1, key.2), 7);
        let at = |v: &str, i: usize| t[v][i].as_f64().unwrap() / 10.0;
        let round: Vec<f64> = (-2i32..=2)
            .flat_map(|j| (-2i32..=2).map(move |i| (i, j)))
            .map(|(i, j)| (key.3 as i32 + j * 256 + i) as usize)
            .filter(|&i| i < 65536)
            .map(|i| at("slope_ddeg", i))
            .collect();
        let here = at("slope_ddeg", key.3);
        let most = round.iter().fold(0.0f64, |a, &b| a.max(b));
        eprintln!(
            "{name}: {here:.1} deg here (map {real}), at most {most:.1} within 170 m, {} m",
            at("elevation_dm", key.3)
        );
        assert!(
            (here - real).abs() < 2.5,
            "{name} stands on {here} deg, the real ground is {real}"
        );
        assert!(most < 9.0, "{name} has {most} deg beside it");
    }
}
