//! Every world turned to its real face by date: the axes `orbits_at` gives
//! each orbiting body, from one rule read off its record (a held spin model,
//! the tides' lock, or its own day and tilt). The screens turn the drawn
//! world by these axes, so a dated photograph's face is the face drawn.

use crate::sol_tests::open_sol;
use serde_json::{json, Value as J};
use sse_core::math as m;
use std::collections::BTreeMap;

const SOL: &str = "u:home/sys:sol";
/// The universe second of J2000.0 in base-sol: the universe's present
/// (base-sol's anchor is 0 s after it, time design 12A.1).
fn j2000_s() -> i64 {
    crate::clock::present_s()
}
const DAY: i64 = 86_400;

type V = [f64; 3];
fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V, b: V) -> V {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn unit(a: V) -> V {
    let r = dot(a, a).sqrt();
    [a[0] / r, a[1] / r, a[2] / r]
}
fn v3(x: &J) -> V {
    [
        x[0].as_f64().unwrap(),
        x[1].as_f64().unwrap(),
        x[2].as_f64().unwrap(),
    ]
}
fn deg(x: f64) -> f64 {
    x.to_degrees()
}

fn send(k: &mut crate::Kernel, req: J) -> J {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

struct Sol {
    k: crate::Kernel,
    /// Name to address, and each body's facts.
    at: BTreeMap<String, String>,
    facts: serde_json::Map<String, J>,
}

impl Sol {
    fn new() -> Sol {
        let mut k = open_sol(&[]);
        let r = send(&mut k, json!({"op":"resolved_system","system":SOL}));
        let facts = r["facts"].as_object().unwrap().clone();
        let at = facts
            .iter()
            .filter_map(|(a, f)| f["name"].as_str().map(|n| (n.to_string(), a.clone())))
            .collect();
        Sol { k, at, facts }
    }
    fn fact(&self, name: &str, field: &str) -> Option<f64> {
        self.facts[&self.at[name]][field].as_f64()
    }
    /// Each named body's reply at each time.
    fn placed(&mut self, times: &[i64]) -> BTreeMap<String, J> {
        let r = send(
            &mut self.k,
            json!({"op":"orbits_at","system":SOL,"at_s":times}),
        );
        let by: BTreeMap<String, J> = r["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .map(|b| (b["address"].as_str().unwrap().to_string(), b.clone()))
            .collect();
        self.at
            .iter()
            .filter_map(|(n, a)| by.get(a).map(|b| (n.clone(), b.clone())))
            .collect()
    }
}

/// The body's own axes at sample `i`: x, y, z.
fn axes(b: &J, i: usize) -> (V, V, V) {
    let a = &b["at"][i]["axes"];
    assert!(a.is_array(), "{} has no axes: {}", b["address"], b["at"][i]);
    let (x, z) = (v3(&a[0]), v3(&a[1]));
    (x, cross(z, x), z)
}

/// Longitude and latitude, degrees, of direction `d` on a world with axes.
fn on_world(d: V, (x, y, z): (V, V, V)) -> (f64, f64) {
    let d = unit(d);
    (deg(m::atan2(dot(d, y), dot(d, x))), deg(m::asin(dot(d, z))))
}

/// Every catalogued world turns by date, each by the rule its record gives:
/// a held model for the planets, the Moon, Ceres and Pluto; the tides' lock
/// for the moons whose places are drawn rather than measured.
#[test]
fn every_catalogued_world_turns() {
    let mut s = Sol::new();
    // Inside every model's span, and past the span of every moon but ours.
    let p = s.placed(&[j2000_s() + 9_000 * DAY, j2000_s() + 55_000 * DAY]);
    let rule_at = |n: &str, i: usize| {
        let x = p[n]["at"][i]["spin"].as_str().unwrap_or("none");
        x.to_string()
    };
    let rule = |n: &str| rule_at(n, 0);
    // Iapetus (BE6f): by its own cold, stiff interior (k2/Q about 1.5e-6 from
    // the Andrade response) the tides would take about 700 Gyr to stop it from
    // its break-up spin; that it is locked is the known Iapetus puzzle, which
    // needs a warm early interior (Castillo-Rogez et al. 2007). It turns by
    // its measured (synchronous) IAU model instead.
    for n in [
        "Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
        "Ceres", "Moon", "Iapetus",
    ] {
        assert_eq!(rule(n), "measured", "{n}");
    }
    for n in [
        "Io", "Europa", "Ganymede", "Callisto", "Titan", "Triton", "Charon", "Phobos", "Miranda",
    ] {
        // Where it is is measured, so which way it faces is too (MP2).
        assert_eq!(rule(n), "measured", "{n}");
        assert_eq!(rule_at(n, 1), "locked", "{n}");
    }
    let unturned: Vec<_> = p
        .iter()
        .filter(|(_, b)| b["placed"] == true && b["at"][0]["axes"].is_null())
        .map(|(n, _)| n.clone())
        .collect();
    eprintln!("not turned: {unturned:?}");
}

/// The Moon shows Earth its near side: the point under Earth stays within
/// the Moon's librations (about 8 degrees in longitude, 7 in latitude) of
/// longitude 0 through a month, and wanders (it is libration, not a face
/// glued to wherever Earth is drawn). Absolute.
#[test]
fn the_moon_shows_earth_its_near_side() {
    let mut s = Sol::new();
    // 1 to 30 January 2026, daily.
    let t0 = j2000_s() + 9_497 * DAY;
    let times: Vec<i64> = (0..30).map(|i| t0 + i * DAY).collect();
    let p = s.placed(&times);
    let moon = &p["Moon"];
    let (mut lo, mut hi) = (f64::MAX, f64::MIN);
    for i in 0..times.len() {
        let r = v3(&moon["at"][i]["r_m"]);
        let (lon, lat) = on_world([-r[0], -r[1], -r[2]], axes(moon, i));
        assert!(
            lon.abs() < 8.5 && lat.abs() < 7.5,
            "day {i}: Earth over {lon:.2}, {lat:.2}"
        );
        (lo, hi) = (lo.min(lon), hi.max(lon));
    }
    assert!(
        hi - lo > 4.0,
        "libration in longitude {:.2} degrees",
        hi - lo
    );
}

/// A locked moon keeps longitude 0 toward its planet where the planet is
/// drawn: Io (eccentricity 0.004, so within half a degree).
#[test]
fn io_faces_jupiter() {
    let mut s = Sol::new();
    // Past its orbit's span the lock holds it; inside it, both its place and
    // its face are measured, and the published meridian sits a quarter of a
    // degree off the middle of its wander.
    for (day, rule, most) in [(55_000, "locked", 0.6), (9_000, "measured", 1.0)] {
        let times: Vec<i64> = (0..12)
            .map(|i| j2000_s() + day * DAY + i * 4 * 3600)
            .collect();
        let p = s.placed(&times);
        for i in 0..times.len() {
            assert_eq!(p["Io"]["at"][i]["spin"], rule);
            let r = v3(&p["Io"]["at"][i]["r_m"]);
            let (lon, lat) = on_world([-r[0], -r[1], -r[2]], axes(&p["Io"], i));
            eprintln!("{rule} {i}: {lon:.3} {lat:.3}");
            assert!(
                lon.abs() < most && lat.abs() < 0.6,
                "{rule}, sample {i}: Jupiter over {lon:.3}, {lat:.3}"
            );
        }
    }
}

/// The rotation elements against the record's own measured tilt and day
/// (NSSDCA's sheets, a separate source): each modelled planet's spin axis
/// sits its `body.obliquity` from its orbit's pole, and turns once in its
/// `body.rotation_period`.
#[test]
fn the_models_match_each_worlds_tilt_and_day() {
    let mut s = Sol::new();
    let t = j2000_s() + 9_000 * DAY;
    let dt = 600;
    let p = s.placed(&[t, t + dt, t + 3600]);
    for n in [
        "Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
        "Ceres", "Moon",
    ] {
        let day = s.fact(n, "body.rotation_period").unwrap();
        let b = &p[n];
        let (x0, y0, z) = axes(b, 0);
        let (x1, _, _) = axes(b, 1);
        // Turned through dt of its day, either way about the north pole.
        let turned = m::atan2(dot(x1, y0), dot(x1, x0));
        let want = std::f64::consts::TAU * dt as f64 / day;
        // Neptune's elements take Karkoschka's 15.966 h from its cloud
        // features; its record keeps Voyager's 16.11 h radio period.
        let tol = if n == "Neptune" { 0.01 } else { 0.002 };
        assert!(
            (turned.abs() - want).abs() < tol * want,
            "{n}: turned {:.5} deg in {dt} s, its day says {:.5}",
            deg(turned),
            deg(want)
        );
        // Pluto's and Ceres's records give no inclination or node, so their
        // drawn orbits lie in the ecliptic (17 and 11 degrees from the real
        // ones): their tilt to that drawn orbit says nothing.
        if n == "Pluto" || n == "Ceres" {
            continue;
        }
        // The spin vector, and the orbit's pole from its motion.
        let spin = if turned > 0.0 {
            z
        } else {
            [-z[0], -z[1], -z[2]]
        };
        let r0 = v3(&b["at"][0]["r_m"]);
        let r2 = v3(&b["at"][2]["r_m"]);
        let normal = unit(cross(r0, r2));
        let tilt = deg(m::acos(dot(spin, normal).clamp(-1.0, 1.0)));
        let obl = deg(s.fact(n, "body.obliquity").unwrap());
        // The Moon's equator is 1.5 degrees from the ecliptic, 6.7 from its
        // own tilted orbit: its record's tilt is to the ecliptic.
        let tol = if n == "Moon" { 7.0 } else { 0.5 };
        assert!(
            (tilt - obl).abs() < tol,
            "{n}: axis {tilt:.2} deg from its orbit's pole, record {obl:.2}"
        );
    }
}

/// A generated world, with no model: its own day and tilt turn it, and a
/// close moon with no day of its own is held by the tides to face it.
#[test]
fn a_generated_world_turns_by_its_day_and_its_moon_is_locked() {
    let mut k = crate::Kernel::new();
    let au = 1.495_978_707e11;
    let sys = "u:x/sys:a";
    let r = send(
        &mut k,
        json!({"op":"orbits_at","system":sys,"at_s":[0, 9_000, 36_000],"bodies":[
            {"address": sys, "facts": {"system.age": 1.4e17}},
            {"address": "u:x/sys:a/body:0", "facts": {"body.mass": 2.0e30}},
            {"address": "u:x/sys:a/body:0/body:1", "facts": {"body.mass": 6.0e24, "body.radius": 6.4e6,
                "orbit.semi_major_axis": au, "orbit.mean_anomaly_at_epoch": 0.0,
                "body.rotation_period": 36_000.0, "body.obliquity": 0.5}},
            {"address": "u:x/sys:a/body:0/body:1/body:2", "facts": {"body.mass": 7.0e22, "body.radius": 1.7e6,
                "orbit.semi_major_axis": 4.0e8, "orbit.eccentricity": 0.05, "orbit.mean_anomaly_at_epoch": 1.0}},
            {"address": "u:x/sys:a/body:0/body:1/body:3", "facts": {"body.mass": 7.0e22, "body.radius": 1.7e6,
                "orbit.semi_major_axis": 2.0e10, "orbit.mean_anomaly_at_epoch": 1.0}}
        ]}),
    );
    let by = |a: &str| {
        r["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["address"] == a)
            .unwrap()
            .clone()
    };
    let planet = by("u:x/sys:a/body:0/body:1");
    assert_eq!(planet["at"][0]["spin"], "day", "{planet}");
    let (x0, y0, z) = axes(&planet, 0);
    // Tilted its obliquity from its orbit's pole (the frame's z here).
    assert!((m::acos(z[2]) - 0.5).abs() < 1e-9, "tilt {}", m::acos(z[2]));
    // A quarter of its day turns it a quarter turn; its whole day, a whole one.
    let (x1, _, _) = axes(&planet, 1);
    assert!((m::atan2(dot(x1, y0), dot(x1, x0)) - std::f64::consts::FRAC_PI_2).abs() < 1e-6);
    let (x2, _, _) = axes(&planet, 2);
    assert!((dot(x2, x0) - 1.0).abs() < 1e-9);

    let moon = by("u:x/sys:a/body:0/body:1/body:2");
    assert_eq!(moon["at"][0]["spin"], "locked", "{moon}");
    for i in 0..3 {
        let r = v3(&moon["at"][i]["r_m"]);
        let (lon, lat) = on_world([-r[0], -r[1], -r[2]], axes(&moon, i));
        // Eccentricity 0.05: libration in longitude up to 2e, 5.7 degrees.
        assert!(
            lon.abs() < 6.0 && lat.abs() < 1e-6,
            "sample {i}: planet over {lon:.3}, {lat:.3}"
        );
    }
    // Far out, the tides have not had time: no day in its record, no lock,
    // so it is not turned (the screen says its day is not known).
    let far = by("u:x/sys:a/body:0/body:1/body:3");
    assert!(far["at"][0]["axes"].is_null(), "{far}");
}
