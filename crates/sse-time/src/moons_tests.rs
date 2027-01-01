//! Measured moons stand where JPL Horizons puts them.

use crate::series::{models, J2000_JD};
use sse_core::math as m;

fn apart_deg(a: [f64; 3], b: [f64; 3]) -> f64 {
    let c = [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ];
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    m::atan2(m::sqrt(c[0] * c[0] + c[1] * c[1] + c[2] * c[2]), dot) * 180.0 / m::PI
}

/// Horizons' places (read 12 Dec 2026, its ephemerides newer than the ones
/// the table is fitted to) for every moon on three dates. The big moons must
/// be within 0.2 degrees of them; the ring moons, jostled without a pattern,
/// within 5.
#[test]
fn every_moon_stands_where_horizons_puts_it() {
    let text =
        std::fs::read_to_string("../../tests/fixtures/sol/moons-horizons.json").expect("fixture");
    let h: serde_json::Value = serde_json::from_str(&text).expect("json");
    let jostled = [
        "atlas",
        "prometheus",
        "pandora",
        "janus",
        "epimetheus",
        "daphnis",
    ];
    let mut n = 0;
    for (name, row) in h["moons"].as_object().expect("moons") {
        let s = &models()[&format!("jpl-moons.{name}")];
        for at in row["at"].as_array().expect("dates") {
            let x: Vec<f64> = (0..4).map(|i| at[i].as_f64().expect("number")).collect();
            let p = s.position_m(x[0]);
            let off = apart_deg(p, [x[1], x[2], x[3]]);
            let most = match name.as_str() {
                x if jostled.contains(&x) => 5.0,
                "kerberos" => 0.5,
                _ => 0.2,
            };
            assert!(off < most, "{name} on {}: {off:.3} degrees away", x[0]);
            let far = m::sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2])
                / m::sqrt(x[1] * x[1] + x[2] * x[2] + x[3] * x[3])
                / 1000.0;
            assert!((far - 1.0).abs() < 0.01, "{name}: {far} of its distance");
            n += 1;
        }
    }
    assert_eq!(n, 31 * 3);
}

/// Long after and long before its span a moon is still on its own orbit.
#[test]
fn a_moon_keeps_its_orbit_past_its_span() {
    for (id, s) in models()
        .iter()
        .filter(|(id, _)| id.starts_with("jpl-moons."))
    {
        assert!(s.runs_on());
        let size = |jd: f64| {
            let p = s.position_m(jd);
            m::sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2])
        };
        let now = size(J2000_JD);
        for years in [-4.5e9, -1e5, 1e5, 5e9] {
            let r = size(J2000_JD + years * 365.25) / now;
            assert!((0.9..1.1).contains(&r), "{id} after {years} years: {r}");
        }
    }
}

/// A plane's turn and its way back undo each other, even turned right over.
#[test]
fn a_plane_reads_both_ways() {
    for pole in [
        [0.0, 0.0, 1.0],
        [0.6, 0.0, 0.8],
        [0.0, -0.8, -0.6],
        [0.0, 0.0, -1.0],
    ] {
        let v = [0.3, -1.2, 2.5];
        let b = super::moons::off_plane(pole, super::moons::on_plane(pole, v));
        for i in 0..3 {
            assert!((b[i] - v[i]).abs() < 1e-12, "{pole:?}: {b:?}");
        }
        let z = super::moons::on_plane(pole, [0.0, 0.0, 1.0]);
        for i in 0..3 {
            assert!((z[i] - pole[i]).abs() < 1e-12);
        }
    }
}
