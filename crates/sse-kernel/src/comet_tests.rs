//! SB5: Halley's comet in the catalogued Solar System, held to what was seen
//! in 1986. Nothing in the kernel knows its name: it has a size, a mass, ice
//! and an orbit, like any other body.

use serde_json::{json, Value as J};

fn root() -> std::path::PathBuf {
    std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn ask(k: &mut crate::Kernel, req: J) -> J {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

/// The Solar System, Halley's address and the second of a Julian date.
fn sol() -> (crate::Kernel, String, String, impl Fn(f64) -> i64) {
    let pack = |p: &str| -> J {
        serde_json::from_str(
            &std::fs::read_to_string(root().join("packs").join(p).join("pack.json")).unwrap(),
        )
        .unwrap()
    };
    let mut k = crate::Kernel::new();
    let packs: Vec<J> = [
        "base-reference",
        "base-time",
        "base-physics",
        "base-small-bodies",
        "base-sol",
    ]
    .iter()
    .map(|p| pack(p))
    .collect();
    let r = ask(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    ask(
        &mut k,
        json!({"op": "open_universe", "id": "halley", "seed": "halley"}),
    );
    let sys = "u:halley/sys:sol".to_string();
    let r = ask(
        &mut k,
        json!({"op": "enter_sheet", "system": sys, "title": "Solar System", "pack": "sse.base-sol", "id": "sol", "apply": true}),
    );
    assert_eq!(r["type"], "sheet_entered", "{r}");
    let r = ask(&mut k, json!({"op": "resolved_system", "system": sys}));
    let me = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Halley's Comet")
        .expect("Halley is in the catalogue")
        .0
        .clone();
    let anchor = crate::clock::present_s();
    (k, sys, me, move |jd| crate::motion::at_s(jd, anchor))
}

fn light(k: &mut crate::Kernel, sys: &str, body: &str, at_s: i64) -> J {
    let r = ask(
        k,
        json!({"op": "comet_light", "system": sys, "body": body, "at_s": at_s}),
    );
    assert_eq!(r["type"], "comet_lit", "{r}");
    r["comet"].clone()
}

fn v3(x: &J) -> [f64; 3] {
    [0, 1, 2].map(|i| x[i].as_f64().unwrap())
}
fn size(a: [f64; 3]) -> f64 {
    a.iter().map(|x| x * x).sum::<f64>().sqrt()
}

const AU: f64 = 1.495978707e11;

/// Giotto flew by on 14 March 1986, 0.89 au from the Sun and 0.96 au from the
/// Earth, and the comet passed the Earth at 0.42 au on 11 April (0.417).
#[test]
fn halley_is_where_it_was_in_1986() {
    let (mut k, sys, me, at) = sol();
    let when = [at(2446503.5), at(2446531.5)];
    let r = ask(
        &mut k,
        json!({"op": "orbits_at", "system": sys, "at_s": when}),
    );
    let names = ask(&mut k, json!({"op": "resolved_system", "system": sys}));
    let earth = names["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == "Earth")
        .unwrap()
        .0
        .clone();
    let place = |a: &str, i: usize| {
        let b = r["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["address"] == a)
            .unwrap();
        v3(&b["at"][i]["r_m"])
    };
    for (i, sun, from_earth) in [(0, 0.90, 0.96), (1, 1.32, 0.417)] {
        let (h, e) = (place(&me, i), place(&earth, i));
        let d = size([0, 1, 2].map(|j| h[j] - e[j])) / AU;
        let r = size(h) / AU;
        assert!((r - sun).abs() < 0.03, "{i}: {r} au from the Sun");
        assert!((d - from_earth).abs() < 0.04, "{i}: {d} au from the Earth");
    }
}

#[test]
fn halley_wakes_near_the_sun_and_sleeps_far_from_it() {
    let (mut k, sys, me, at) = sol();
    let giotto = light(&mut k, &sys, &me, at(2446503.5));
    let a = &giotto["activity"];
    assert_eq!(
        (&a["active"], &a["dominant"]),
        (&json!(true), &json!("h2o"))
    );
    let water = a["volatiles"][0]["production_per_s"].as_f64().unwrap();
    assert!(
        (2.5e29..1.0e30).contains(&water),
        "Giotto: 5 to 7e29 a second; {water:e}"
    );
    let speed = a["gas_speed_m_s"].as_f64().unwrap();
    assert!(
        (750.0..1000.0).contains(&speed),
        "Giotto: 800 to 900 m/s; {speed}"
    );
    // Tails: both away from the Sun, the gas straighter than the dust.
    let sun = v3(&giotto["r_m"]);
    let behind = |of: &str| {
        giotto["puffs"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|p| p["of"] == of)
            .map(|p| v3(&p["at_m"]))
            // The finest dust of two months ago went straight out from the Sun as it stood then, half a turn back.
            .filter(|p| size(*p) < 7.5e10)
            .max_by(|a, b| size(*a).total_cmp(&size(*b)))
            .map(|p| (p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2]) / size(p) / size(sun))
            .unwrap()
    };
    assert!(behind("h2o+") > 0.98, "{}", behind("h2o+"));
    assert!(
        behind("dust") > 0.0 && behind("dust") < behind("h2o+"),
        "{}",
        behind("dust")
    );
    // 2023: near its farthest, 35 au out. Water and carbon dioxide sleep.
    let far = light(&mut k, &sys, &me, at(2460288.0));
    for v in &far["activity"]["volatiles"].as_array().unwrap()[..2] {
        assert!(v["production_per_s"].as_f64().unwrap() < 1e22, "{v}");
    }
}

/// Ice alone wakes nothing: Europa, Pluto and the Earth, each given ice, are
/// too heavy to let the gas go.
#[test]
fn a_heavy_icy_world_grows_no_tail() {
    let (mut k, sys, _, at) = sol();
    let row = json!({"body.radius": 1.56e6, "body.mass": 4.8e22, "body.albedo_geometric": 0.1, "body.active_fraction": 1.0,
        "makeup.ice": 0.5, "orbit.semi_major_axis": AU, "orbit.eccentricity": 0.0});
    let r = ask(
        &mut k,
        json!({"op": "comet_light", "system": sys, "body": format!("{sys}/body:moved"), "at_s": at(2446503.5), "facts": row}),
    );
    assert_eq!(r["comet"]["activity"]["active"], false, "{r}");
    assert_eq!(r["comet"]["puffs"].as_array().unwrap().len(), 0, "{r}");
}

/// A body added by hand carries a mass, a size and an orbit, and nothing says
/// what it is made of. Light enough to be ice, and sent on a long loop, it is a
/// comet near its star and a dark lump far from it. The same lump in a small
/// round orbit there has lost its surface ice; one as dense as rock has none.
#[test]
fn any_small_icy_body_sent_near_the_star_becomes_a_comet() {
    let (mut k, sys, _, at) = sol();
    let mut see = |density: f64, a_au: f64, e: f64, mean_deg: f64| {
        let r_m = 4.0e3_f64;
        let row = json!({"body.radius": r_m, "body.mass": density * 4.18879 * r_m * r_m * r_m,
            "orbit.semi_major_axis": a_au * AU, "orbit.eccentricity": e, "orbit.inclination": 0.35,
            "orbit.ascending_node": 0.7, "orbit.argument_of_periapsis": 1.2, "orbit.mean_anomaly_at_epoch": mean_deg.to_radians()});
        let r = ask(
            &mut k,
            json!({"op": "comet_light", "system": sys, "body": format!("{sys}/body:lump"), "at_s": at(2451545.0), "facts": row}),
        );
        assert_eq!(r["type"], "comet_lit", "{r}");
        let c = &r["comet"];
        (
            size(v3(&c["r_m"])) / AU,
            c["activity"]["active"] == true,
            c["puffs"].as_array().unwrap().len(),
        )
    };
    let near = see(900.0, 20.0, 0.96, 0.0);
    assert!(near.0 < 1.0 && near.1 && near.2 > 0, "{near:?}");
    let far = see(900.0, 20.0, 0.96, 180.0);
    assert!(far.0 > 39.0 && far.2 < near.2, "{far:?}");
    let warm = see(900.0, 0.8, 0.0, 0.0);
    assert!(!warm.1 && warm.2 == 0, "{warm:?}");
    let rock = see(3300.0, 20.0, 0.96, 0.0);
    assert!(!rock.1 && rock.2 == 0, "{rock:?}");
}
