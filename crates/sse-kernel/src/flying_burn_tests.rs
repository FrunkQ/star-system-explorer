//! TV12: `ships_at` says when a craft's engines burn, how hard and which way,
//! and what a craft under way is drawn beside, so a picture lights its
//! engines for the burn and no longer.

use crate::Kernel;
use serde_json::{json, Value as J};

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const D: i64 = 86_400;
const SHIP: &str = "u:sol/construct:beowulf";

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn done(k: &mut Kernel, v: J, kind: &str) -> J {
    let r = ask(k, v);
    assert_eq!(r["type"], kind, "{r}");
    r
}

/// A ship of this kind sent from Earth to Mars, leaving after a wait of twenty days.
fn flown(ship: Option<&str>, course: &str, a: i64, b: i64, accel_g: f64) -> Kernel {
    let mut k = Kernel::new();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let nav: J = serde_json::from_str(
        &std::fs::read_to_string(root.join("packs/base-nav/pack.json")).unwrap(),
    )
    .unwrap();
    done(
        &mut k,
        json!({"op": "load_stack", "packs": [nav]}),
        "stack_loaded",
    );
    done(
        &mut k,
        json!({"op": "open_universe", "id": "sol", "seed": "burning"}),
        "universe_opened",
    );
    if let Some(s) = ship {
        done(
            &mut k,
            json!({"op": "set_authored_batch", "occurred_at_s": 0,
                "edits": [{"address": SHIP, "field": "construct.nav_ship", "value": s}]}),
            "authored",
        );
    }
    let leg = json!({"from_s": a, "to_s": b, "mark": "planned", "state": {"kind": "course", "course": {"kind": "planned",
        "course": {"from": "Earth", "to": "Mars", "course": course, "wait_days": 20.0, "home_days": (b - a) as f64 / 86400.0, "means": "course"}}}});
    done(
        &mut k,
        json!({"op": "commit_flight", "construct": SHIP, "legs": [leg], "accel_g": accel_g, "at_s": 0, "fixture": "sol"}),
        "flight_committed",
    );
    k
}
fn at(k: &mut Kernel, t: i64) -> J {
    done(
        k,
        json!({"op": "ships_at", "at_s": t, "fixture": "sol"}),
        "ships_are",
    )["ships"][0]
        .clone()
}
fn v3(v: &J) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap())
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[test]
fn a_torch_burns_out_and_brakes_and_coasts_between() {
    let (a, b) = (T0 + 10 * D, T0 + 33 * D);
    let go = a + 20 * D;
    let mut k = flown(None, "torch", a, b, 1.0);
    assert!(at(&mut k, go - D)["burn"].is_null(), "parked");
    let s = at(&mut k, go + 600);
    let (r, v, along) = (
        v3(&s["near"]["r_m"]),
        v3(&s["near"]["v_m_s"]),
        v3(&s["burn"]["along"]),
    );
    assert_eq!(s["near"]["with"], "Earth", "just gone: {s}");
    assert!(dot(r, r).sqrt() < 1e8, "{s}");
    assert!((dot(along, along) - 1.0).abs() < 1e-9, "{s}");
    // It keeps Earth's motion (VS2), so it speeds up as seen from Earth, not always as seen from the Sun.
    assert!(dot(v, along) > 0.0, "speeding up: {s}");
    assert_eq!(s["words"], "under thrust on its way to Mars", "{s}");
    let s = at(&mut k, b - 600);
    assert_eq!(s["near"]["with"], "Mars", "{s}");
    assert!(
        dot(v3(&s["v_m_s"]), v3(&s["burn"]["along"])) < 0.0,
        "its engines ahead of it: {s}"
    );
    // Three days to Mars take 1.8 g, more than the 1 g it has: it burns the whole way, and at the middle it turns over.
    let half = go + (b - go) / 2;
    let push = |k: &mut Kernel, t: i64| {
        let s = at(k, t);
        assert_eq!(s["near"]["with"], "star", "{s}");
        dot(v3(&s["v_m_s"]), v3(&s["burn"]["along"]))
    };
    assert!(push(&mut k, half - 600) > 0.0);
    assert!(push(&mut k, half) < 0.0 && push(&mut k, half + 600) < 0.0);
    assert!(at(&mut k, b + D)["burn"].is_null(), "parked at Mars");
    // With 3 g it has push to spare, so it coasts between two short burns.
    let mut k = flown(None, "torch", a, b, 3.0);
    for t in [half - 3 * 3600, half, half + 3 * 3600] {
        let s = at(&mut k, t);
        assert_eq!(s["words"], "coasting on its way to Mars", "{s}");
        assert!(s["burn"].is_null(), "{s}");
    }
    assert!(!at(&mut k, go + 600)["burn"].is_null() && !at(&mut k, b - 600)["burn"].is_null());
}

#[test]
fn a_chemical_ship_burns_for_as_long_as_its_thrust_takes_and_no_longer() {
    use sse_nav::flightlog::Ephemeris;
    let (sys, _) = crate::nav::nav_system(crate::nav::Source::Fixture("sol")).unwrap();
    let ang = |n: &str, t: i64| {
        let (r, _, _) = Ephemeris::body(&sys, n, sse_core::time::Instant::seconds(t)).unwrap();
        sse_core::math::atan2(r[1], r[0]).to_degrees()
    };
    let go = (22..900)
        .map(|d| T0 + d * D)
        .find(|&t| ((ang("Mars", t) - ang("Earth", t)).rem_euclid(360.0) - 44.0).abs() < 1.0)
        .unwrap();
    let mut k = flown(
        Some("chemical-transfer"),
        "hohmann",
        go - 20 * D,
        go + 259 * D,
        0.3,
    );
    let lit = |k: &mut Kernel, t: i64| !at(k, t)["burn"].is_null();
    assert!(lit(&mut k, go) && lit(&mut k, go + 60) && lit(&mut k, go - 60));
    // About 3.6 km/s at 0.3 g, lightening as it goes: some fifteen minutes in all, by the burn-time block.
    let long = (0..240).filter(|i| lit(&mut k, go - 3600 + i * 30)).count() as i64 * 30;
    assert!((600..1500).contains(&long), "{long} s");
    assert!(!lit(&mut k, go + 3600) && !lit(&mut k, go + 100 * D));
    let s = at(&mut k, go + 60);
    assert_eq!(s["near"]["with"], "Earth", "{s}");
    assert!(
        dot(v3(&s["near"]["v_m_s"]), v3(&s["burn"]["along"])) > 0.0,
        "{s}"
    );
    assert!(s["kick"].is_null(), "the instant is the kernel's own: {s}");
    // With no ship to its name there is nothing to time it by.
    let mut bare = flown(None, "hohmann", go - 20 * D, go + 259 * D, 0.3);
    assert!(at(&mut bare, go)["burn"].is_null());
}

/// A lander leaves its low orbit with one burn against its motion, and falls
/// to the air on the arc that leaves it (the jungle landing's opening).
#[test]
fn a_burn_out_of_low_orbit_is_timed_and_points_back_along_the_way_it_flies() {
    let mu = 3.986_004e14;
    let (r, dv) = (6_678_000.0f64, 140.0);
    let v = (mu / r).sqrt() - dv;
    let a = 1.0 / (2.0 / r - v * v / mu);
    let e = r / a - 1.0;
    let mut k = flown(
        Some("chemical-transfer"),
        "hohmann",
        T0 + 100 * D,
        T0 + 359 * D,
        0.3,
    );
    let t = T0 + 3600;
    let el = |a: f64, e: f64, m0: f64| json!({"a_m": a, "e": e, "peri_deg": 180.0, "m0_deg": m0, "epoch_s": t});
    for (from, to, state) in [
        (
            T0,
            t,
            json!({"kind": "orbit", "around": "Earth", "elements": el(r, 0.0, 180.0)}),
        ),
        (
            t,
            t + 1080,
            json!({"kind": "course", "course": {"kind": "coast", "around": "Earth", "elements": el(a, e, 180.0)}}),
        ),
    ] {
        done(
            &mut k,
            json!({"op": "log_flight", "construct": SHIP, "at_s": from,
                "piece": {"from_s": from, "to_s": to, "mark": "authored", "state": state}}),
            "flight_logged",
        );
    }
    let lit: Vec<i64> = (-60..60)
        .filter(|s| !at(&mut k, t + s)["burn"].is_null())
        .collect();
    let s = at(&mut k, t);
    assert!(!lit.is_empty(), "{s}");
    assert!(
        dot(v3(&s["near"]["v_m_s"]), v3(&s["burn"]["along"])) < 0.0,
        "{s}"
    );
    let later = at(&mut k, t + 1000);
    assert!(
        later
            .to_string()
            .contains("falling from orbit towards Earth"),
        "{later}"
    );
}

/// A historic craft's parts are in files its pack holds, not in the parts
/// palette: its engines are found there too.
#[test]
fn a_historic_crafts_engine_is_found_in_the_files_its_pack_holds() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let read = |p: &str| -> J {
        serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
    };
    let dir = "store-packs/spaceflight-parts";
    let mut pack = read(&format!("{dir}/pack.json"));
    let other = &mut pack["provides"]["other"];
    let files = other["builds"]["parts"].as_array().unwrap().clone();
    let held: serde_json::Map<String, J> = files
        .iter()
        .map(|f| f.as_str().unwrap())
        .map(|f| (f.to_string(), read(&format!("{dir}/{f}"))))
        .collect();
    other["contents"] = J::Object(held);
    let build = other["designs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == "apollo-csm")
        .unwrap()["made"]["build"]
        .clone();
    let mut k = Kernel::new();
    let packs = json!([read("packs/base-parts/pack.json"), pack]);
    done(
        &mut k,
        json!({"op": "load_stack", "packs": packs}),
        "stack_loaded",
    );
    let r = ask(&mut k, json!({"op": "ship_sums", "build": build}));
    let jets = r["sums"]["jets"].as_array().expect("Apollo's engine");
    assert_eq!(jets[0]["key"], "engine", "{r}");
    let hot = jets[0]["wall_k"].as_f64().unwrap();
    assert!((700.0..1800.0).contains(&hot), "its thin bell, {hot} K");
    // A big launcher engine burning hydrogen keeps its bell cold; a solid's is lined.
    for part in ["lv-engine-ssme", "lv-engine-srm"] {
        let one =
            json!({"format": "sse.build/1", "name": "T", "parts": [{"key": "e", "part": part}]});
        let r = ask(&mut k, json!({"op": "ship_sums", "build": one}));
        let j = &r["sums"]["jets"][0];
        assert!(j["wall_k"].is_null(), "{part}: {r}");
        assert!(!j["throat"].is_null(), "{part}: {r}");
    }
}
