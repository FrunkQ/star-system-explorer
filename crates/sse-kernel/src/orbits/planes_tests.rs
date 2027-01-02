//! MP1, MP2: every moon goes round in the plane its planet holds it to, and
//! the Solar System's stand where JPL Horizons puts them.

use crate::sol_tests::{open_sol, root, send, SOL};
use serde_json::{json, Value as J};
use sse_core::math as m;
use std::collections::BTreeMap;

type V = [f64; 3];

fn v3(x: &J) -> V {
    [0, 1, 2].map(|i| x[i].as_f64().expect("number"))
}
fn cross(a: V, b: V) -> V {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn apart_deg(a: V, b: V) -> f64 {
    let c = cross(a, b);
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    m::atan2(m::sqrt(c[0] * c[0] + c[1] * c[1] + c[2] * c[2]), dot) * 180.0 / m::PI
}

/// Sol's worlds by lower-case name.
fn names(k: &mut crate::Kernel) -> BTreeMap<String, String> {
    let r = send(k, json!({"op": "resolved_system", "system": SOL}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .filter_map(|(a, f)| Some((f["name"].as_str()?.to_lowercase(), a.clone())))
        .collect()
}

fn placed(k: &mut crate::Kernel, at_s: &[i64]) -> BTreeMap<String, J> {
    let p = send(k, json!({"op": "orbits_at", "system": SOL, "at_s": at_s}));
    p["bodies"]
        .as_array()
        .unwrap_or_else(|| panic!("{p}"))
        .iter()
        .map(|b| (b["address"].as_str().unwrap().to_string(), b.clone()))
        .collect()
}

/// The pole of an orbit from two places on it, a small part of a lap apart.
fn pole(b: &J) -> V {
    cross(v3(&b["at"][0]["r_m"]), v3(&b["at"][1]["r_m"]))
}

/// All 31 through the kernel's own door, from the catalogue's facts, against
/// Horizons' places on three dates (two of them years apart). Before MP2
/// their phases were drawn, so they stood anywhere.
#[test]
fn sols_moons_stand_where_horizons_puts_them() {
    let mut k = open_sol(&[]);
    let text = std::fs::read_to_string(root().join("tests/fixtures/sol/moons-horizons.json"));
    let h: J = serde_json::from_str(&text.unwrap()).unwrap();
    let anchor = crate::clock::present_s();
    let names = names(&mut k);
    let moons = h["moons"].as_object().unwrap();
    assert_eq!(moons.len(), 31);
    for (name, row) in moons {
        let rows = row["at"].as_array().unwrap();
        let at: Vec<i64> = rows
            .iter()
            .map(|r| crate::motion::at_s(r[0].as_f64().unwrap(), anchor))
            .collect();
        let me = &placed(&mut k, &at)[&names[name]];
        assert_eq!(me["phase_source"], "measured", "{name}");
        // Saturn's ring moons are jostled without a pattern.
        let most = match name.as_str() {
            "atlas" | "prometheus" | "pandora" | "janus" | "epimetheus" | "daphnis" => 5.0,
            "kerberos" => 0.5,
            _ => 0.25,
        };
        let centre = name == "styx" || name == "nix" || name == "kerberos" || name == "hydra";
        for (r, got) in rows.iter().zip(me["at"].as_array().unwrap()) {
            let mut is = v3(&got["r_m"]);
            // Horizons gives Pluto's small moons from the pair's shared centre.
            if centre {
                let c = v3(&got["centre_m"]);
                is = [0, 1, 2].map(|i| is[i] - c[i]);
            }
            let want = [1, 2, 3].map(|i| r[i].as_f64().unwrap());
            let off = apart_deg(is, want);
            assert!(off < most, "{name} on JD {}: {off:.3} degrees away", r[0]);
        }
    }
}

/// Uranus lies on its side and its moons go round its equator: their orbits'
/// poles stand within their own small leans of its spin axis, and nearly
/// square to its path. Saturn's too, at its 27 degrees.
#[test]
fn moons_circle_their_planets_equators() {
    let mut k = open_sol(&[]);
    let names = names(&mut k);
    let now = crate::clock::present_s();
    let all = placed(&mut k, &[now, now + 3000]);
    let spin = |w: &str| v3(&all[&names[w]]["at"][0]["axes"][1]);
    for (planet, moon, most) in [
        ("uranus", "titania", 0.3),
        ("uranus", "miranda", 4.8),
        ("saturn", "rhea", 0.5),
        ("jupiter", "io", 0.2),
        ("mars", "deimos", 3.1),
    ] {
        let p = pole(&all[&names[moon]]);
        let off = apart_deg(p, spin(planet));
        // Uranus's north by the IAU's rule is the far end of its spin axis.
        let off = off.min(180.0 - off);
        assert!(
            off < most,
            "{moon}: {off:.2} degrees from {planet}'s equator"
        );
    }
    let uranus = apart_deg(pole(&all[&names["oberon"]]), pole(&all[&names["uranus"]]));
    assert!((97.0..98.6).contains(&uranus), "Oberon: {uranus}");
    // Ours keeps to Earth's path, not its equator.
    let ours = apart_deg(pole(&all[&names["moon"]]), pole(&all[&names["earth"]]));
    assert!((4.9..5.4).contains(&ours), "the Moon: {ours}");
}

/// The same with no model at all, for any system: a world tipped over, a
/// moon close in, one far out and a station, typed by hand.
fn tipped(extra: J) -> Vec<(String, V, V)> {
    let au = 1.495978707e11;
    let mut planet = json!({"body.kind": "planet", "body.mass": 8.7e25, "body.radius": 2.55e7,
        "body.rotation_period": 62000.0, "body.obliquity": 1.7, "orbit.host": "u:t/sys:0/star:0",
        "orbit.semi_major_axis": 19.0 * au, "orbit.inclination": 0.02, "orbit.ascending_node": 0.7,
        "orbit.mean_anomaly_at_epoch": 1.0});
    for (k, v) in extra.as_object().unwrap() {
        planet[k] = v.clone();
    }
    let moon = |a: f64, inc: f64| {
        json!({"body.mass": 1e20, "orbit.host": "u:t/sys:0/body:1", "orbit.semi_major_axis": a,
            "orbit.inclination": inc, "orbit.mean_anomaly_at_epoch": 2.0})
    };
    let bodies = json!([
        {"address": "u:t/sys:0/star:0", "facts": {"body.kind": "star", "body.mass": 1.98841e30}},
        {"address": "u:t/sys:0/body:1", "facts": planet},
        {"address": "u:t/sys:0/body:1/body:1", "facts": moon(3.0e8, 0.0)},
        {"address": "u:t/sys:0/body:1/body:2", "facts": moon(3.0e8, 0.1)},
        {"address": "u:t/sys:0/body:1/body:3", "facts": moon(1.5e10, 0.0)},
        {"address": "u:t/sys:0/body:1/body:1/body:1", "facts": {"body.mass": 1.0,
            "orbit.host": "u:t/sys:0/body:1/body:1", "orbit.semi_major_axis": 2.0e6, "orbit.mean_anomaly_at_epoch": 0.0}},
    ]);
    let mut k = open_sol(&[]);
    let r = send(
        &mut k,
        json!({"op": "orbits_at", "system": "u:t/sys:0", "at_s": [0, 600], "bodies": bodies}),
    );
    r["bodies"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"))
        .iter()
        .map(|b| {
            assert_eq!(b["placed"], true, "{b}");
            let spin = b["at"][0]["axes"][1].clone();
            let spin = if spin.is_null() { [0.0; 3] } else { v3(&spin) };
            (b["address"].as_str().unwrap().to_string(), pole(b), spin)
        })
        .collect()
}

#[test]
fn a_typed_moon_keeps_to_its_planets_plane_in_any_system() {
    let all = tipped(json!({}));
    let at = |a: &str| {
        let full = format!("u:t/sys:0/body:1{a}");
        all.iter().find(|x| x.0 == full).expect("placed")
    };
    let (_, path, spin) = at("");
    assert!((apart_deg(*path, *spin) - 1.7 * 180.0 / m::PI).abs() < 0.01);
    let near = apart_deg(at("/body:1").1, *spin);
    assert!(near < 0.1, "close in, its equator: {near}");
    let leant = apart_deg(at("/body:2").1, *spin);
    assert!((leant - 0.1 * 180.0 / m::PI).abs() < 0.1, "{leant}");
    // Far out the plane is the planet's path (this moon goes round it
    // backwards, as the planet spins).
    let far = apart_deg(at("/body:3").1, *path);
    assert!(far > 177.0, "far out, its path: {far}");
    // And what goes round a moon keeps to the moon's own plane.
    let moons = apart_deg(at("/body:1/body:1").1, at("/body:1").1);
    assert!(moons < 0.2, "{moons}");
    // A world upright on its orbit holds them on that orbit.
    let all = tipped(json!({"body.obliquity": 0.0}));
    let up = apart_deg(all[1].1, all[2].1);
    assert!(up < 1e-6, "{up}");
}

/// Moved by hand and told to keep its motion, a moon does not jump: the
/// orbit written is read back on the plane it was written for.
#[test]
fn a_moon_set_by_hand_keeps_its_plane() {
    let mut k = open_sol(&[]);
    let names = names(&mut k);
    let now = crate::clock::present_s();
    let t = now + 86_400 * 9000;
    let (titania, neptune) = (names["titania"].clone(), names["neptune"].clone());
    let before = placed(&mut k, &[t, t + 600]);
    // A longer stretch by hand leaves its plane alone.
    let r = send(
        &mut k,
        json!({"op": "set_authored_batch", "occurred_at_s": t, "edits": [
            {"address": titania, "field": "orbit.eccentricity", "value": 0.0012}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let after = placed(&mut k, &[t, t + 600]);
    let moved = apart_deg(
        v3(&before[&titania]["at"][0]["r_m"]),
        v3(&after[&titania]["at"][0]["r_m"]),
    );
    assert!(moved < 0.3, "{moved} degrees");
    let turned = apart_deg(pole(&before[&titania]), pole(&after[&titania]));
    assert!(turned < 0.05, "{turned} degrees");
    // Put round Neptune tidily, it starts where it was: a long way out, on
    // Neptune's own path. Brought in close, it goes round Neptune's equator.
    let r = send(
        &mut k,
        json!({"op": "rehost", "address": titania, "to": neptune, "at_s": t, "keep": "tidy"}),
    );
    assert!(r["type"] != "error", "{r}");
    let all = placed(&mut k, &[t, t + 86_400]);
    let off = apart_deg(pole(&all[&titania]), pole(&all[&neptune]));
    assert!(off < 1.0, "{off} degrees from Neptune's path");
    let r = send(
        &mut k,
        json!({"op": "set_authored_batch", "occurred_at_s": t, "edits": [
            {"address": titania, "field": "orbit.semi_major_axis", "value": 4.0e8}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let all = placed(&mut k, &[t, t + 600]);
    assert_eq!(all[&titania]["parent"], neptune.as_str());
    let off = apart_deg(pole(&all[&titania]), v3(&all[&neptune]["at"][0]["axes"][1]));
    assert!(off < 1.0, "{off} degrees from Neptune's equator");
}

/// A locked moon's face follows its measured orbit: its planet stays over the
/// middle of it, but for twice the orbit's stretch, inside the fitted span
/// and past it. By its published turning Phobos would be 17 degrees off in
/// 2090.
#[test]
fn a_locked_moon_faces_where_its_measured_orbit_is() {
    let mut k = open_sol(&[]);
    let names = names(&mut k);
    let now = crate::clock::present_s();
    for (moon, most) in [("io", 0.6), ("phobos", 2.0), ("triton", 0.1)] {
        for day in [-30_000, 9_000, 33_000, 55_000] {
            let at: Vec<i64> = (0..8).map(|i| now + 86_400 * day + i * 20_000).collect();
            let me = &placed(&mut k, &at)[&names[moon]];
            for p in me["at"].as_array().unwrap() {
                assert_eq!(p["spin"], "locked", "{moon}");
                let (r, x) = (v3(&p["r_m"]), v3(&p["axes"][0]));
                let off = apart_deg(r.map(|c| -c), x);
                assert!(off < most, "{moon}, day {day}: {off:.2} degrees");
            }
        }
    }
}

/// A moon's seasons come from its tilt to its planet's orbit, not to its own
/// (MP3): Titan leans with Saturn, Uranus's moons lie on their sides, the
/// Galileans stand nearly upright and ours, whose own obliquity is 6.7
/// degrees, leans 1.5. All against the worlds' published poles.
#[test]
fn a_moons_seasons_are_its_planets() {
    let mut k = open_sol(&[]);
    let names = names(&mut k);
    let u = k.universe().ok().unwrap();
    let sys: sse_core::Address = SOL.parse().unwrap();
    let set = sse_surface::scenario::settings();
    let w = crate::adopt::worlds_at(&u.chronicle, &u.seed, &sys, None, None, &set).unwrap();
    let tilt = |n: &str| {
        let b = w.bodies.iter().find(|b| b.address.to_string() == names[n]);
        b.and_then(|b| b.obliquity_deg).expect(n)
    };
    for (name, want, near) in [
        ("moon", 1.54, 0.1),
        ("phobos", 25.2, 2.0),
        ("io", 3.1, 0.2),
        ("europa", 3.1, 0.6),
        ("titan", 26.7, 0.7),
        ("enceladus", 26.7, 0.1),
        ("titania", 97.8, 0.5),
        ("charon", 119.6, 3.5),
        ("triton", 129.0, 2.0),
    ] {
        let got = tilt(name);
        assert!((got - want).abs() < near, "{name}: {got:.2}");
    }
    assert!(
        (tilt("saturn") - 26.73).abs() < 0.01,
        "a planet keeps its own"
    );
}

/// With its true 1.5 degrees to the Sun, the Moon's polar craters keep ice in
/// the dark; read at 6.7 degrees none could.
#[test]
fn the_moons_dark_craters_hold_ice() {
    let mut k = open_sol(&[]);
    let moon = names(&mut k)["moon"].clone();
    let s = send(
        &mut k,
        json!({"op": "survey_surface", "system": SOL, "body": moon, "limit": 0}),
    );
    let text = s["survey"].to_string();
    assert!(text.contains("ice-shadowed@"), "{text:.600}");
}
