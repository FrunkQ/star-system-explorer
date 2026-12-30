//! A sky's directions, and where a campaign system sees its sky from: every
//! `dir` agrees with its own l and b and with the star's place, and a system
//! put at a star sees that star's sky, turned by its own frame.

use crate::Kernel;
use serde_json::{json, Value};
use sse_core::math as m;

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn open() -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "seat", "seed": "seat"}),
    );
    assert!(r["type"] != "error", "{r}");
    k
}

fn v3(v: &Value) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap())
}

fn close(a: [f64; 3], b: [f64; 3], tol: f64, what: &str) {
    for i in 0..3 {
        assert!((a[i] - b[i]).abs() < tol, "{what}: {a:?} is not {b:?}");
    }
}

#[test]
fn a_direction_agrees_with_its_l_and_b_and_with_the_star_s_place() {
    let mut k = open();
    let sky = send(
        &mut k,
        json!({"op": "sky_from_here", "limit_mag": 6, "nebulae": true, "galaxy_reach_mpc": 1.5}),
    )["sky"]
        .clone();
    for list in ["stars", "galaxies", "nebulae"] {
        let rows = sky[list].as_array().unwrap();
        assert!(!rows.is_empty(), "no {list}");
        for s in rows {
            let (l, b) = (
                s["l_deg"].as_f64().unwrap().to_radians(),
                s["b_deg"].as_f64().unwrap().to_radians(),
            );
            let want = [m::cos(b) * m::cos(l), m::cos(b) * m::sin(l), m::sin(b)];
            close(v3(&s["dir"]), want, 1e-9, list);
        }
    }
    // Checked against the map of the same stars about the same place.
    let map = send(
        &mut k,
        json!({"op": "local_stars", "radius_pc": 30, "limit": 5000}),
    );
    let near = map["local"]["stars"].as_array().unwrap();
    let mut met = 0;
    for s in sky["stars"].as_array().unwrap() {
        let Some(n) = near.iter().find(|n| n["address"] == s["address"]) else {
            continue;
        };
        let (at, d) = (v3(&n["xyz_pc"]), n["distance_pc"].as_f64().unwrap());
        // To a hundredth: the sky shows it where it was when its light left.
        close(v3(&s["dir"]), at.map(|x| x / d), 1e-2, "place");
        met += 1;
    }
    assert!(met > 3, "{met} stars in both");
}

#[test]
fn a_system_put_at_a_star_sees_that_star_s_sky() {
    let mut k = open();
    let save = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");
    let r = send(&mut k, json!({"op": "adopt", "import_v3": save}));
    assert_eq!(r["type"], "adopted", "{r}");
    let sys = r["systems"][0].as_str().unwrap().to_string();
    let star = r["places"][0]["star"].as_str().unwrap().to_string();
    let ask = |who: Option<&str>| {
        let mut q = json!({"op": "sky_from_here", "limit_mag": 4, "bands": ["V"], "galaxies": false, "points": true});
        if let Some(w) = who {
            q["observer"] = json!(w);
        }
        q
    };
    let own = send(&mut k, ask(Some(&sys)))["sky"].clone();
    let at_star = send(&mut k, ask(Some(&star)))["sky"].clone();
    let sun = send(&mut k, ask(None))["sky"].clone();
    assert_eq!(own["observer"]["address"], sys.as_str());
    assert_eq!(own["observer"]["star"], star.as_str());
    assert_eq!(own["observer"]["xyz_pc"], at_star["observer"]["xyz_pc"]);
    assert_eq!(own["points"], at_star["points"]);
    assert_ne!(own["points"], sun["points"]);
    assert!(own["points"]["n"].as_u64().unwrap() > 10);
    // Its own star is its sun, not one of the stars in its sky.
    let seen = own["points"]["address"].as_array().unwrap();
    assert!(!seen.iter().any(|a| a == star.as_str()));
    // Turned by the system's frame, not its star's.
    assert_eq!(own["system_frame"]["evidence"], "drawn");
    assert_ne!(own["system_frame"], at_star["system_frame"]);
}

#[test]
fn the_solar_system_sees_the_sun_s_sky_at_its_measured_tilt() {
    let mut k = open();
    let ask = |who: Value| json!({"op": "sky_from_here", "observer": who, "limit_mag": 3, "galaxies": false, "points": true});
    let sol = send(&mut k, ask(json!("u:seat/sys:sol")))["sky"].clone();
    let sun = send(&mut k, ask(Value::Null))["sky"].clone();
    assert_eq!(sol["points"], sun["points"]);
    assert_eq!(sol["observer"]["star"], Value::Null);
    let f = &sol["system_frame"];
    assert_eq!(f["evidence"], "measured");
    // The ecliptic pole stands 29.8 degrees over the galaxy's plane.
    assert!(
        (f["pole_b_deg"].as_f64().unwrap() - 29.81).abs() < 0.02,
        "{f}"
    );
    // Any other system with no star of its own is still told so.
    let none = send(&mut k, ask(json!("u:seat/sys:nowhere")));
    assert_eq!(none["type"], "error", "{none}");
}

#[test]
fn the_sun_moves_toward_cygnus_and_real_stars_lie_where_they_are_published() {
    use crate::{frame, sky};
    // Where they stand from the ecliptic (J2000, longitude and latitude) and
    // their published galactic l and b (SIMBAD, ICRS).
    let sol = frame::sol();
    for (name, lon, lat, l, b) in [
        ("Sirius", 104.082, -39.605, 227.23, -8.89),
        ("Vega", 285.316, 61.733, 67.45, 19.24),
        ("Deneb", 335.329, 59.906, 84.28, 2.00),
        ("Large Magellanic Cloud", 312.509, -85.352, 280.47, -32.89),
    ] {
        let got = sol.galactic_of(lon, lat);
        assert!(
            (got.0 - l).abs() < 0.02 && (got.1 - b).abs() < 0.02,
            "{name} at {got:?}, not l {l} b {b}"
        );
    }
    // Stars at the Sun's distance go round the galaxy toward l 90, in
    // Cygnus, as the Sun does: their own two places say so, a tenth of a
    // million years apart. The middle one of five by speed, since any one may
    // be a stray (one in nine near home goes faster than 270 km/s).
    let mut k = open();
    let near = send(
        &mut k,
        json!({"op": "local_stars", "radius_pc": 12, "t_myr": 13787}),
    );
    let mut at = |star: &Value, t: f64| {
        let r = send(
            &mut k,
            json!({"op": "sky_from_here", "observer": star["address"], "t_myr": t, "limit_mag": -5, "band": "V", "galaxies": false}),
        );
        v3(&r["sky"]["observer"]["xyz_pc"])
    };
    let mut five = [0, 1, 2, 3, 4].map(|i| {
        let star = &near["local"]["stars"][i];
        let (p, q) = (at(star, 13787.0), at(star, 13787.1));
        let v = [0, 1, 2].map(|i| q[i] - p[i]);
        (m::sqrt(v.iter().map(|x| x * x).sum::<f64>()), p, v)
    });
    five.sort_by(|a, b| a.0.total_cmp(&b.0));
    let (speed, p, v) = five[2];
    // Parsecs in a tenth of a million years: 150 to 270 km/s.
    assert!((15.0..28.0).contains(&speed), "{speed}");
    let (l, b) = sky::lb(&sky::axes(p), v.map(|x| x / speed));
    assert!((l - 90.0).abs() < 20.0 && b.abs() < 15.0, "l {l} b {b}");
}
