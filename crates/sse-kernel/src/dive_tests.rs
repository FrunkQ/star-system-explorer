//! `plan_dive` (DV1): real craft over real worlds.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, world: &str, bar: f64, design: &str, more: J) -> J {
    let mut v = json!({"op": "plan_dive", "world": world, "bar": bar,
        "craft": {"design": design}, "docked": true, "takes_t": 1e6});
    for (key, x) in more.as_object().unwrap() {
        v[key] = x.clone();
    }
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// The Solar System, with the parts and two sets of ships.
fn sol() -> Kernel {
    let packs: Vec<J> = ["near-future", "space-opera"]
        .iter()
        .map(|p| {
            let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs");
            let text = std::fs::read_to_string(root.join(p).join("pack.json")).unwrap();
            serde_json::from_str(&text).unwrap()
        })
        .collect();
    crate::sol_tests::open_sol_with(&packs, &[])
}

/// A world of the Solar System, or a fixture.
fn at(w: &str) -> String {
    format!("{}/body:{w}", crate::sol_tests::SOL)
}

/// Every craft with engines the packs have, over every deep air: for a look, not a check.
#[test]
#[ignore]
fn census() {
    let mut k = sol();
    let parts = sse_physics::read::<sse_nav::build::ShipParts>();
    for (w, bar) in [
        ("venus", 0.55),
        ("saturn", 1.0),
        ("jupiter", 1.0),
        ("saturn/body:titan", 1.0),
    ] {
        for id in parts
            .designs
            .keys()
            .filter(|d| std::env::var("ONLY").map_or(true, |o| *d == &o))
        {
            let t = std::time::Instant::now();
            let r = ask(&mut k, &at(w), bar, id, json!({"true_limit": true}));
            let p = &r["dive"]["pressed"];
            let words = r["dive"]["words"].to_string();
            if !words.contains("no engine")
                && !words.contains("too little")
                && !words.contains("too weak")
            {
                println!(
                    "{w} {id}: {words} {} | {} {} {} | strain {:.2} heat {:.3} {} ms",
                    r["message"],
                    r["dive"]["down"],
                    r["dive"]["up"],
                    r["dive"]["full_kg"],
                    p["strain"].as_f64().unwrap_or(f64::NAN),
                    p["heat"].as_f64().unwrap_or(f64::NAN),
                    t.elapsed().as_millis()
                );
            }
        }
    }
}

#[test]
fn it_refuses_what_it_cannot_answer() {
    let mut k = Kernel::new();
    for (world, bar, design, code) in [
        ("Venus", 200.0, "kittiwake", "bad_value"),
        ("Venus", 1.0, "no-such-ship", "unknown_design"),
        ("Moon", 1.0, "kittiwake", "no_air"),
    ] {
        let r = ask(&mut k, world, bar, design, json!({}));
        assert_eq!(r["code"], code, "{r}");
    }
}

/// The drop ship goes down to Venus's clouds and back on a full load, and its true limit is the GM's alone.
#[test]
fn a_drop_ship_dives_to_the_clouds_of_venus_and_back() {
    let mut k = sol();
    let r = ask(&mut k, &at("venus"), 0.55, "kittiwake", json!({}));
    let d = &r["dive"];
    assert_eq!(d["can"], true, "{r}");
    assert!(d["pressed"]["breaks_pa"].is_null(), "{d}");
    assert!(d["pressed"]["rated_pa"].as_f64().unwrap() > 1e5);
    let n = |v: &J| v.as_f64().unwrap();
    assert!((n(&d["level"]["p_bar"]) - 0.55).abs() < 1e-9);
    assert!((n(&d["full_kg"]) - n(&d["down"]["spent_kg"]) - n(&d["at_level_kg"])).abs() < 1.0);
    let gm = ask(
        &mut k,
        &at("venus"),
        0.55,
        "kittiwake",
        json!({"true_limit": true}),
    );
    assert!(n(&gm["dive"]["pressed"]["breaks_pa"]) > n(&d["pressed"]["rated_pa"]));
}

/// Deep on Venus the hull is past its rating by tens of times: told as a danger, and it still gets there.
#[test]
fn deep_on_venus_is_a_warning() {
    let mut k = sol();
    let r = ask(&mut k, &at("venus"), 60.0, "kittiwake", json!({}));
    let d = &r["dive"];
    assert!(d["pressed"]["strain"].as_f64().unwrap() > 20.0, "{r}");
    assert_eq!(d["gets_down"], true, "{r}");
    let h = d["hazards"].as_array().unwrap();
    assert!(
        h.iter()
            .any(|x| x["kind"] == "pressure" && x["level"] == "danger"),
        "{d}"
    );
}
