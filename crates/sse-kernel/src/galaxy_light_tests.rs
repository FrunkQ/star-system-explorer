//! UR2: a galaxy's light as a scene node. Its summary is the sum of its
//! parts, its parts close on the galaxy's own history, its light sits where
//! measured galaxies put it, and a torn satellite's stars shine.

use crate::Kernel;
use serde_json::{json, Value};
use sse_core::math;

fn open(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = k.handle_json(&format!(
        r#"{{"op":"open_universe","id":"{seed}","seed":"{seed}"}}"#
    ));
    assert!(r.contains("universe_opened"), "{r}");
    k
}

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

#[test]
fn the_summary_is_its_parts_and_the_parts_close_on_the_history() {
    let mut k = open("g3");
    let r = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":1}),
    );
    assert_eq!(r["type"], "scene_noded", "{r}");
    let n = &r["node"];
    assert_eq!(n["kind"], "galaxy");
    let sum = f(&n["summary"]["seen_w"]);
    let mut parts = 0.0;
    let (mut rings, mut remains, mut sats) = (0, 0, 0);
    for c in n["children"].as_array().unwrap() {
        match c["part"].as_str().unwrap() {
            "ring" => {
                rings += 1;
                parts += f(&c["young"]["seen_w"]) + f(&c["old"]["seen_w"]);
            }
            "bulge" => parts += f(&c["light"]["seen_w"]),
            "remains" => {
                remains += 1;
                parts += f(&c["per_msun"]["seen_w"]) * f(&c["stars_msun"]);
            }
            "satellite" => {
                sats += 1;
                parts += f(&c["light"]["seen_w"]);
                // A whole dwarf sits round its host, inside a few hundred kpc.
                let at = c["at_kpc"].as_array().unwrap();
                let r = at.iter().map(|x| f(x) * f(x)).sum::<f64>().sqrt();
                assert!(r < 1000.0 && f(&c["half_kpc"]) > 0.0, "{c}");
            }
            // A dark halo with no galaxy lit in it gives no light.
            "dark_satellite" => assert!(c.get("light").is_none(), "{c}"),
            p => panic!("unknown part {p}"),
        }
    }
    assert!(rings >= 10, "{rings} rings");
    // Exact up to rounding: the summary is made from the same parts.
    assert!(
        (parts / sum - 1.0).abs() < 1.0e-9,
        "parts {parts} vs summary {sum}"
    );
    // Closure: the rings and bulge before dust against the galaxy's history.
    let share = f(&n["closure"]["share"]);
    assert!(
        (0.8..1.25).contains(&share),
        "closure {share}: {}",
        n["closure"]
    );
    // A Milky-Way-like galaxy shines at a few times 10¹⁰ L☉ in visible
    // light (Licquia, Newman and Bershady 2016, about 3e10 L☉ in V; a wide
    // window, since this galaxy is grown, not measured). The Sun as the eye
    // weighs it: 3.828e26 W × 93 lm/W over 683 lm/W.
    let l_sun_seen = 3.828e26 * 93.0 / 683.0;
    let l = sum / l_sun_seen;
    assert!(
        (3.0e9..2.0e11).contains(&l),
        "{l:e} L☉ seen, after dust; remains {remains}"
    );
    eprintln!(
        "home: {l:e} L☉ seen, closure {share}, {rings} rings, {remains} remains, {sats} satellites"
    );
    // A Milky-Way-sized host keeps some whole dwarfs round it (the Milky Way
    // has dozens; Drlica-Wagner et al. 2020).
    assert!(sats >= 1, "no satellites");
}

#[test]
fn a_named_galaxy_and_a_summary_alone_agree_and_bad_asks_are_refused() {
    let mut k = open("g3");
    let a = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/halo:milky-way-like"}),
    );
    assert_eq!(a["type"], "scene_noded", "{a}");
    assert!(a["node"].get("children").is_none(), "detail 0 has no parts");
    let b = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/halo:milky-way-like","detail":1}),
    );
    assert_eq!(a["node"]["summary"], b["node"]["summary"]);
    // Earlier, fewer stars have formed and the young share is larger.
    let early = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/halo:milky-way-like","at_s":126230400000000000_i64}),
    );
    assert!(f(&early["node"]["summary"]["stars_msun"]) < f(&a["node"]["summary"]["stars_msun"]));
    let bad = send(&mut k, json!({"op":"scene_node","address":"sys:sol"}));
    assert_eq!(bad["code"], "bad_address", "{bad}");
    let deep = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":2}),
    );
    assert_eq!(deep["code"], "bad_request", "{deep}");
}

/// UR3: the galaxy's dark matter rides with its light. The whole is the
/// universe's mix of the halo's mass, the profile adds up to it, satellites
/// hold a part of it each, lit or not, and dust loses blue before red.
/// The dark mass in a galaxy's whole satellites, and how many are lit and not.
fn satellites(node: &Value) -> (f64, i32, i32) {
    let (mut held, mut lit, mut unlit) = (0.0, 0, 0);
    for c in node["children"].as_array().unwrap() {
        match c["part"].as_str().unwrap() {
            "satellite" => lit += 1,
            "dark_satellite" => unlit += 1,
            _ => continue,
        }
        assert!(f(&c["dark_msun"]) > 0.0, "{c}");
        held += f(&c["dark_msun"]);
    }
    (held, lit, unlit)
}

#[test]
fn the_dark_part_adds_up_and_dust_reddens() {
    let mut k = open("g3");
    let r = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":1}),
    );
    let n = &r["node"];
    let d = &n["dark"];
    let (dark, r200) = (f(&d["dark_msun"]), f(&d["r200_kpc"]));
    // A Milky-Way-like halo: about 1e12 suns inside about 200 kpc.
    assert!((3.0e11..5.0e12).contains(&dark), "{d}");
    assert!((130.0..350.0).contains(&r200), "{d}");
    // The profile's own mass inside r200, summed here on a log grid.
    let p = &d["profile"];
    let (al, be, ga) = (f(&p["alpha"]), f(&p["beta"]), f(&p["gamma"]));
    let (rs, rho_s) = (f(&p["scale_kpc"]), f(&p["at_scale_msun_kpc3"]));
    let shape = |q: f64| math::pow(q, -ga) * math::pow(1.0 + math::pow(q, al), (ga - be) / al);
    let steps = 4000;
    let (l0, l1) = (math::ln(1.0e-5 * r200), math::ln(r200));
    let dl = (l1 - l0) / f64::from(steps);
    let whole: f64 = (0..steps)
        .map(|i| {
            let r = math::exp(l0 + dl * (f64::from(i) + 0.5));
            4.0 * std::f64::consts::PI * r * r * r * rho_s * shape(r / rs) / shape(1.0) * dl
        })
        .sum();
    assert!((whole / dark - 1.0).abs() < 0.02, "{whole:e} vs {dark:e}");
    // Satellites: every whole one holds some; their sum is what is stated.
    let (held, lit, unlit) = satellites(n);
    assert!(lit > 0, "{lit} lit, {unlit} unlit");
    // The Milky Way's are all heavy enough for stars; a lighter galaxy's
    // smallest never made any.
    let small = send(
        &mut k,
        json!({"op":"scene_node","address":"u:g3/cell:30.31.30/halo:2","detail":1}),
    );
    let (dark_there, shine, never) = satellites(&small["node"]);
    assert!(shine > 0 && never > 0, "{shine} lit, {never} unlit");
    let told = f(&small["node"]["dark"]["in_satellites_msun"]);
    assert!((dark_there / told - 1.0).abs() < 1.0e-9);
    assert!((held / f(&d["in_satellites_msun"]) - 1.0).abs() < 1.0e-9);
    assert!(held < 0.5 * dark, "{held:e} of {dark:e}");
    let v = n["dust"]["visible"].as_array().unwrap();
    assert!(
        f(&v[2]) > f(&v[1]) && f(&v[1]) > f(&v[0]) && f(&v[0]) > f(&n["dust"]["infrared"]),
        "{}",
        n["dust"]
    );
    // Earlier the halo held less.
    let early = send(
        &mut k,
        json!({"op":"scene_node","address":"home","at_s":126230400000000000_i64}),
    );
    assert!(f(&early["node"]["dark"]["dark_msun"]) < dark);
    eprintln!(
        "dark {dark:e} in {r200} kpc, {held:e} in {lit} lit and {unlit} unlit satellites; dust {}",
        n["dust"]
    );
}

/// UR2b part 2: the rings' star-forming knots glow in hydrogen through the
/// one line glow block. Checked, not tuned, against the measured ratio of
/// Hα to star formation, about 1.26×10³⁴ W per M☉/yr before dust
/// (Kennicutt 1998, Salpeter IMF; a lighter-ended IMF gives up to ~1.8 times
/// more): the knots' unattenuated Hα, summed, sits within a factor of a few.
#[test]
fn rings_glow_in_hydrogen_by_their_young_stars() {
    let mut k = open("g3");
    let r = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":1}),
    );
    let n = &r["node"];
    let (mut q, mut sfr, mut ha) = (0.0, 0.0, 0.0);
    for c in n["children"].as_array().unwrap() {
        if c["part"] != "ring" {
            continue;
        }
        let g = &c["glow"];
        q += f(&g["ionising_per_s"]);
        sfr += f(&c["young"]["star_formation_kg_s"]);
        let lines = g["lines"].as_array().unwrap();
        let s: f64 = lines.iter().map(|l| f(&l["seen_w"])).sum();
        assert!(
            (s - f(&g["seen_w"])).abs() <= 1e-9 * s.abs().max(1.0),
            "{g}"
        );
        ha += lines
            .iter()
            .filter(|l| l["line"] == "ha")
            .map(|l| f(&l["power_w"]))
            .sum::<f64>();
    }
    assert!(
        q > 0.0 && sfr > 0.0,
        "a star-forming galaxy ionises its gas"
    );
    let g = &n["glow"];
    assert!((f(&g["ionising_per_s"]) - q).abs() <= 1e-9 * q);
    // Red: the mix is Hα's.
    let rgb = g["linear_srgb"].as_array().unwrap();
    assert_eq!(f(&rgb[0]), 1.0, "{g}");
    // Case B before dust: 0.45 Hα photons a recombination at 3.03e-19 J.
    let ha_bare = 0.450 * 3.026e-19 * q;
    assert!(ha <= ha_bare * 1.0001, "dust only dims");
    let msun_yr = sfr * 3.15576e7 / 1.989e30;
    let per = ha_bare / msun_yr;
    assert!(
        per > 1.26e34 / 4.0 && per < 1.26e34 * 4.0,
        "Hα per M☉/yr {per:e}"
    );
}

/// GA2: the rings' light, gas and dust add up to the galaxy's own, so one
/// whose gas is gone has no dust and no new stars, and its bar is as long as
/// measured bars are.
#[test]
fn the_rings_hold_what_the_galaxy_has() {
    // A great galaxy whose black hole keeps nearly all its gas out, by a pack,
    // and a disc still making stars.
    for (cell, halo, dead) in [
        ([-1, 0, 0], "u:gz/cell:-1.0.0/halo:0", true),
        ([0, 0, 0], "u:gz/cell:0.0.0/halo:1", false),
    ] {
        let mut k = open("gz");
        if dead {
            let text = include_str!("../../../packs/base-cosmology/pack.json");
            let mut pack: Value = serde_json::from_str(text).unwrap();
            pack["id"] = json!("test.quiet");
            let galaxy = &mut pack["provides"]["other"]["cosmology"]["galaxy"];
            assert!(galaxy["seed_black_hole"].is_number());
            galaxy["seed_black_hole"] = json!(1.6e7);
            let r = send(&mut k, json!({"op":"load_stack","packs":[pack]}));
            assert_eq!(r["type"], "stack_loaded", "{r}");
        }
        let c = send(&mut k, json!({"op":"galaxy_chart","halo":halo,"cell":cell}));
        let now = &c["chart"]["now"];
        assert!(now.is_object(), "{c}");
        let r = send(&mut k, json!({"op":"scene_node","address":halo,"detail":1}));
        let (mut gas, mut stars, mut born, mut dust) = (0.0, 0.0, 0.0, 0.0f64);
        for c in r["node"]["children"].as_array().unwrap() {
            match c["part"].as_str().unwrap() {
                "ring" => {
                    gas += f(&c["young"]["gas_msun"]);
                    stars += f(&c["young"]["stars_msun"]) + f(&c["old"]["stars_msun"]);
                    born += f(&c["young"]["star_formation_kg_s"]);
                    dust = dust.max(f(&c["tau_v"]));
                }
                "bulge" => stars += f(&c["light"]["stars_msun"]),
                _ => {}
            }
        }
        let near = |a: f64, b: f64, by: f64| (a / b - 1.0).abs() < by;
        assert!(near(gas, f(&now["gas"]), 0.01), "{halo}: gas {gas} {now}");
        assert!(near(stars, f(&now["stars"]), 0.05), "{halo}: {stars} {now}");
        // plumbing: solar masses a year in kg/s.
        let sfr = born * 3.15576e7 / 1.98840987e30;
        if dead {
            assert!(dust < 1.0e-2 && sfr < 1.0e-3, "{halo}: {dust} {sfr}");
        } else {
            assert!(near(sfr, f(&now["sfr"]), 0.2), "{halo}: {sfr} {now}");
            assert!(dust > 0.1, "{halo}: {dust}");
        }
    }
    let mut k = open("g3");
    let c = send(
        &mut k,
        json!({"op":"galaxy_chart","cell":[33, 30, 30],"halo":"u:g3/cell:33.30.30/halo:1"}),
    );
    let c = &c["chart"];
    assert_eq!(c["barred"], true, "{}", c["morphology"]);
    let (bar, scale) = (f(&c["bar_half_kpc"]), f(&c["disc_kpc"]));
    assert!((0.7..1.3).contains(&(bar / scale)), "{bar} of {scale}");
    // The arms leave from its ends.
    assert_eq!(c["arms"][0][0][0], c["bar_half_kpc"]);
}

/// GH4b: what the picture needs to draw a galaxy being torn apart. Every
/// strand's blobs run in order along it, shells say where they are, and a
/// satellite's path ends where the scene has it now.
#[test]
fn torn_satellites_say_where_their_stars_and_paths_are() {
    let mut k = open("g3");
    let ask =
        json!({"op":"scene_node","address":"home","detail":1,"paths_from_s":0,"at_s":present()});
    let text = k.handle_json(&ask.to_string());
    println!("{} kB", text.len() / 1000);
    let r: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(r["type"], "scene_noded", "{r}");
    let parts = r["node"]["children"].as_array().unwrap();
    let of = |part: &'static str| parts.iter().filter(move |c| c["part"] == part);
    let mut on_strands = 0;
    for c in of("remains") {
        let rows = c["blobs"].as_array().unwrap();
        let stars: f64 = rows.iter().map(|b| f(&b[9])).sum();
        assert!((stars / f(&c["stars_msun"]) - 1.0).abs() < 2.0e-3, "{c}");
        for p in rows.windows(2) {
            if p[0][10] == p[1][10] && f(&p[0][10]) >= 0.0 {
                on_strands += 1;
                assert!(f(&p[1][11]) > f(&p[0][11]), "out of order: {p:?}");
            }
        }
        for s in c["shells"].as_array().into_iter().flatten() {
            assert!(f(&s["radius_kpc"]) > 0.0 && f(&s["half_angle_deg"]) < 180.0);
        }
    }
    assert!(on_strands > 0, "nothing on a strand");
    let paths = r["node"]["paths"].as_array().unwrap();
    for c in of("satellite") {
        let kept = f(&c["stars_kept"]);
        assert!(kept > 0.0 && kept <= 1.0, "{c}");
        let p = paths.iter().find(|p| p["address"] == c["address"]).unwrap();
        assert_eq!(p["fate"], "survives");
        let at = p["at_kpc"].as_array().unwrap();
        let end = at.last().unwrap();
        for j in 0..3 {
            let gap = (f(&end[j]) - f(&c["at_kpc"][j])).abs();
            assert!(gap < 0.5, "{} ends {gap} kpc off", c["address"]);
        }
        let kept: Vec<f64> = p["stars_kept"].as_array().unwrap().iter().map(f).collect();
        assert!(kept.windows(2).all(|w| w[1] <= w[0]), "stars came back");
        assert_eq!(kept.len(), at.len());
        assert!(at.len() <= 242);
    }
    assert!(paths.iter().any(|p| p["fate"] != "survives"), "none torn");
    // Backwards is refused, and unasked paths are not sent.
    let r = send(
        &mut k,
        json!({"op":"scene_node","address":"home","paths_from_s":present(),"paths_to_s":0}),
    );
    assert_eq!(r["type"], "error");
    let r = send(&mut k, json!({"op":"scene_node","address":"home"}));
    assert!(r["node"].get("paths").is_none());
}

/// A disc is seen as its axis has it: a circle face on, a line edge on lying
/// across its axis, and the angle grows the way longitude does.
#[test]
fn a_disc_is_seen_tilted_by_its_axis() {
    use crate::galaxies::seen_tilt;
    let (dir, north) = ([1.0, 0.0, 0.0], [0.0, 0.0, 1.0]);
    assert!((seen_tilt([-1.0, 0.0, 0.0], dir, north).0 - 1.0).abs() < 1e-12);
    // Turning about north: its long axis lies east.
    let (c, pa) = seen_tilt(north, dir, north);
    assert!(c.abs() < 1e-12 && (pa - 90.0).abs() < 1e-9, "{c} {pa}");
    // Turning about east (+y, where longitude grows from +x): it stands north.
    let (_, pa) = seen_tilt([0.0, 1.0, 0.0], dir, north);
    assert!(!(1e-9..=180.0 - 1e-9).contains(&pa), "{pa}");
    // Its axis 30 degrees west of north: its long axis 60 degrees east of it.
    let (s, c) = (0.5, 3.0_f64.sqrt() / 2.0);
    for n in [[0.0, -s, c], [0.0, s, -c]] {
        let (_, pa) = seen_tilt(n, dir, north);
        assert!((pa - 60.0).abs() < 1e-9, "{pa}");
    }
}

/// One companion, one axis: the sky from home and the galaxy's own picture
/// tilt it alike.
#[test]
fn a_companion_leans_the_same_in_the_sky_and_in_the_galaxy_picture() {
    let mut k = open("g3");
    let r = send(
        &mut k,
        json!({"op":"sky_from_here","limit_mag":30,"bands":["V"],"stars":false}),
    );
    let sky = &r["sky"];
    let o: Vec<f64> = sky["observer"]["xyz_pc"]
        .as_array()
        .expect("where it is seen from")
        .iter()
        .map(|x| f(x) / 1000.0)
        .collect();
    let scene = send(
        &mut k,
        json!({"op":"scene_node","address":"home","detail":1}),
    );
    let played = send(&mut k, json!({"op":"galaxy_motion","address":"home"}));
    let all = scene["node"]["children"].as_array().unwrap();
    let mut met = 0;
    for g in sky["galaxies"].as_array().unwrap() {
        let same = |c: &&Value| c["part"] == "satellite" && c["address"] == g["address"];
        let Some(c) = all.iter().find(same) else {
            continue;
        };
        let to: Vec<f64> = (0..3).map(|j| f(&c["at_kpc"][j]) - o[j]).collect();
        let far = to.iter().map(|x| x * x).sum::<f64>().sqrt();
        let cos: f64 = (0..3).map(|j| f(&c["spin"][j]) * to[j] / far).sum();
        let seen = math::cos(f(&g["inclination_deg"]).to_radians());
        assert!((cos.abs() - seen).abs() < 0.02, "{cos} {seen} {g}");
        // Its long axis, laid out as the sky picture lays it (sky-dome.ts):
        // it lies across the axis the disc turns about.
        let ax = sse_sky::glow::sky_axes([o[0], o[1], o[2]]);
        let n: Vec<f64> = ax
            .iter()
            .map(|a| (0..3).map(|j| a[j] * f(&c["spin"][j])).sum())
            .collect();
        let d: Vec<f64> = (0..3).map(|j| f(&g["dir"][j])).collect();
        let flat = math::hypot(d[0], d[1]);
        let north = [-d[2] * d[0] / flat, -d[2] * d[1] / flat, flat];
        let east = [-d[1] / flat, d[0] / flat, 0.0];
        let pa = f(&g["position_angle_deg"]).to_radians();
        let long: f64 = (0..3)
            .map(|j| n[j] * (north[j] * math::cos(pa) + east[j] * math::sin(pa)))
            .sum();
        assert!(long.abs() < 0.02, "{long} {g}");
        let rows = played["motion"]["satellites"].as_array().unwrap();
        if let Some(s) = rows.iter().find(|s| s["address"] == c["address"]) {
            assert_eq!(s["spin"], c["spin"]);
        }
        met += 1;
    }
    assert!(met > 3, "{met} companions met");
}

/// GE3b: played time. A star placed from a strand's tables is where the scene
/// has it, three billion years ago and today, with as many stars on the strand
/// and as wide; and a satellite's path passes through its place in the scene.
#[test]
fn a_torn_star_can_be_placed_at_any_time() {
    let mut k = open("g3");
    let text = k.handle_json(&json!({"op":"galaxy_motion","address":"home"}).to_string());
    println!("{} kB", text.len() / 1000);
    let r: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(r["type"], "galaxy_motion_read", "{r}");
    let m = &r["motion"];
    let nums = |v: &Value| -> Vec<f64> { v.as_array().unwrap().iter().map(f).collect() };
    let near = |a: &[f64], b: &[f64]| -> f64 {
        let d: f64 = (0..3).map(|j| (a[j] - b[j]) * (a[j] - b[j])).sum();
        d.sqrt()
    };
    // A table read in a straight line: rows of `(date, value)`.
    let line = |rows: &[(f64, f64)], t: f64| -> f64 {
        let i = rows.partition_point(|p| p.0 <= t).clamp(1, rows.len() - 1);
        let (a, b) = (rows[i - 1], rows[i]);
        a.1 + (b.1 - a.1) * ((t - a.0) / (b.0 - a.0)).clamp(0.0, 1.0)
    };
    // Between two rows of place and speed.
    let curve = |a: &[f64], b: &[f64], h: f64, u: f64| -> [f64; 3] {
        let (u2, u3) = (u * u, u * u * u);
        [0, 1, 2].map(|j| {
            (2.0 * u3 - 3.0 * u2 + 1.0) * a[j]
                + (u3 - 2.0 * u2 + u) * h * a[j + 3]
                + (3.0 * u2 - 2.0 * u3) * b[j]
                + (u3 - u2) * h * b[j + 3]
        })
    };
    let (mut placed, mut met) = (0, 0);
    for at_s in [present() - 94_672_800_000_000_000, present()] {
        let scene = send(
            &mut k,
            json!({"op":"scene_node","address":"home","detail":1,"at_s":at_s}),
        );
        // The date the scene is really of: the galaxy's last step is a little
        // before the present.
        let t = f(&scene["node"]["at_s"]);
        for c in scene["node"]["children"].as_array().unwrap() {
            if c["part"] == "satellite" {
                let all = m["satellites"].as_array().unwrap();
                let s = all.iter().find(|s| s["address"] == c["address"]).unwrap();
                let p = s["path"].as_array().unwrap();
                let i = p.partition_point(|p| f(&p[0]) <= t).clamp(1, p.len() - 1);
                let h = f(&p[i][0]) - f(&p[i - 1][0]);
                let u = ((t - f(&p[i - 1][0])) / h).clamp(0.0, 1.0);
                let x = curve(&nums(&p[i - 1][1]), &nums(&p[i][1]), h, u);
                let there = nums(&c["at_kpc"]);
                assert!(near(&x, &there) < 0.1, "{x:?} {there:?}");
                met += 1;
            }
            if c["part"] != "remains" {
                continue;
            }
            for b in c["blobs"].as_array().unwrap() {
                let b = nums(b);
                if b[10] < 0.0 {
                    continue;
                }
                let all = m["strands"].as_array().unwrap();
                let s = all
                    .iter()
                    .find(|s| s["from"] == c["from"] && f(&s["strand"]) == b[10])
                    .unwrap();
                let since = t - f(&s["leaves_s"]);
                if since < 0.0 {
                    continue;
                }
                let lams: Vec<(f64, f64)> = s["stars_by"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|r| (f(&r[0]), math::ln(f(&r[1]))))
                    .collect();
                let lam = math::exp(line(&lams, b[11]));
                let period = f(&s["period_s"]);
                let lap = s["lap"].as_array().unwrap();
                let step = period / (lap.len() - 1) as f64;
                let laps = (since / lam / period).floor();
                let into = since / lam - laps * period;
                let i = ((into / step) as usize).min(lap.len() - 2);
                let u = into / step - i as f64;
                let x = curve(&nums(&lap[i]), &nums(&lap[i + 1]), step, u);
                let (n, a) = (nums(&s["axis"]), laps * f(&s["turn"]));
                let side = [
                    n[1] * x[2] - n[2] * x[1],
                    n[2] * x[0] - n[0] * x[2],
                    n[0] * x[1] - n[1] * x[0],
                ];
                let x = [0, 1, 2].map(|j| lam * (math::cos(a) * x[j] + math::sin(a) * side[j]));
                let far = (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]).sqrt();
                // The scene's `along` has four figures: that much of its
                // orbit's time, at 500 km/s.
                let slack = since * b[11].abs() * 5.0e-4 * 1.6e-14;
                assert!(near(&x, &b) < 0.1 + 0.01 * far + slack, "{x:?} {b:?}");
                placed += 1;
            }
            // As many stars on each strand as the scene has.
            for s in m["strands"].as_array().unwrap() {
                if s["from"] != c["from"] {
                    continue;
                }
                let rows = c["blobs"].as_array().unwrap().iter();
                let on: f64 = rows
                    .filter(|b| f(&b[10]) == f(&s["strand"]))
                    .map(|b| f(&b[9]))
                    .sum();
                if on <= 0.0 {
                    continue;
                }
                let then: Vec<(f64, f64)> = s["then"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|r| (f(&r[0]), f(&r[1][0])))
                    .collect();
                let told = line(&then, t);
                let most = then.iter().fold(0.0, |a: f64, r| a.max(r.1));
                assert!((told - on).abs() < 0.02 * most, "{told} {on} of {most}");
            }
        }
    }
    println!("{placed} places, {met} satellites");
    assert!(placed > 200 && met > 20);
    // A floor leaves out what never held that many.
    let r = send(
        &mut k,
        json!({"op":"galaxy_motion","address":"home","over_msun":1e13}),
    );
    assert_eq!(r["motion"]["strands"], json!([]));
    let r = send(&mut k, json!({"op":"galaxy_motion","address":"sys:sol"}));
    assert_eq!(r["code"], "bad_address");
}

fn present() -> i64 {
    crate::cosmos::present_s()
}

/// A galaxy that makes stars at an even pace, told in time bins, has as many
/// young ones at every date: no flare each time a bin's middle goes by.
#[test]
fn a_companion_told_in_time_bins_does_not_flare() {
    use sse_cosmos::remains::Birth;
    let births: Vec<Birth> = (0..40)
        .map(|i| Birth {
            t_gyr: 0.15 + 0.3 * i as f64,
            stars: 0.3e9,
            ..Default::default()
        })
        .collect();
    for k in 0..300 {
        let at = 5.0 + 0.01 * k as f64;
        let born = super::galaxy_light::taken_births(&births, at);
        let all: f64 = born.iter().map(|b| b.1).sum();
        assert!((all / (at * 1.0e9) - 1.0).abs() < 1.0e-9, "{at}: {all}");
        // Light goes about as one over the age: each date's sum is the same.
        let light: f64 = born.iter().map(|b| b.1 / (b.0 + 0.01)).sum();
        let whole = 1.0e9 * math::ln((at + 0.01) / 0.01);
        assert!((light / whole - 1.0).abs() < 0.12, "{at}: {light} {whole}");
        assert!(born.iter().all(|b| b.0 > 0.0));
    }
}

/// The disc's pattern turns as the chart's own arms do, and is where the chart
/// has it today.
#[test]
fn a_disc_turns_as_its_charts_arms_do() {
    let mut k = open("h2");
    // One whose own arms are much the stronger: where a companion's pass has
    // raised two more, the picture turns between the two sets' speeds.
    let address = "u:h2/cell:-1.-1.0/halo:0";
    let r = send(&mut k, json!({"op":"galaxy_motion","address":address}));
    let gyr = 3.15576e16;
    let turns: Vec<[f64; 3]> = r["motion"]["turns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| [0, 1, 2].map(|i| t[i].as_f64().unwrap()))
        .collect();
    assert!(turns.len() > 10 && turns.windows(2).all(|w| w[0][0] < w[1][0]));
    assert_eq!(turns.last().unwrap()[1], 0.0);
    let at = |t: f64| {
        let i = turns
            .partition_point(|r| r[0] <= t)
            .clamp(1, turns.len() - 1);
        let (a, b) = (turns[i - 1], turns[i]);
        let (h, x) = (b[0] - a[0], t - a[0]);
        a[1] + a[2] * x + (b[2] - a[2]) * x * x / (2.0 * h)
    };
    let mut arm = |t: f64| {
        let r = send(
            &mut k,
            json!({"op":"galaxy_chart","cell":[-1,-1,0],"halo":"halo:0","at_gyr":t}),
        );
        let first = &r["chart"]["arms"][0][0];
        (first[0].as_f64().unwrap(), first[1].as_f64().unwrap())
    };
    let ((r0, a), (r1, b)) = (arm(12.55), arm(12.95));
    assert_eq!(r0, r1);
    let turned = at(12.95 * gyr) - at(12.55 * gyr);
    println!("the crest goes {} and the pattern {turned}", b - a);
    assert!((b - a - turned).abs() < 0.02 && turned > 1.0);
}
