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
    let (mut held, mut lit, mut unlit) = (0.0, 0, 0);
    for c in n["children"].as_array().unwrap() {
        match c["part"].as_str().unwrap() {
            "satellite" => lit += 1,
            "dark_satellite" => unlit += 1,
            _ => continue,
        }
        assert!(f(&c["dark_msun"]) > 0.0, "{c}");
        held += f(&c["dark_msun"]);
    }
    assert!(lit > 0 && unlit > 0, "{lit} lit, {unlit} unlit");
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
    let mut k = open("gz");
    // An elliptical, and a disc still making stars.
    for (cell, halo, dead) in [
        ([-1, 0, 0], "u:gz/cell:-1.0.0/halo:0", true),
        ([0, 0, 0], "u:gz/cell:0.0.0/halo:1", false),
    ] {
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
            assert!(dust < 1.0e-6 && sfr < 1.0e-3, "{halo}: {dust} {sfr}");
        } else {
            assert!(near(sfr, f(&now["sfr"]), 0.2), "{halo}: {sfr} {now}");
            assert!(dust > 0.1, "{halo}: {dust}");
        }
    }
    let mut k = open("g3");
    let c = send(
        &mut k,
        json!({"op":"galaxy_chart","cell":[0, 0, 1],"halo":"u:g3/cell:0.0.1/halo:1"}),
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

fn present() -> i64 {
    crate::cosmos::present_s()
}
