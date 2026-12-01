//! The rotation elements table (`packs/base-sol/motion/iau-wgccre.json`).

use crate::earth::EarthOrientation;
use crate::series::J2000_JD;
use crate::spin::SpinTable;
use sse_core::math as m;

fn table() -> SpinTable {
    SpinTable::from_json(include_str!(
        "../../../packs/base-sol/motion/iau-wgccre.json"
    ))
    .unwrap()
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn deg_between(a: [f64; 3], b: [f64; 3]) -> f64 {
    m::acos(dot(a, b).clamp(-1.0, 1.0)) * 180.0 / m::PI
}

/// Every entry's axes are a right-handed pair of unit vectors at right
/// angles, at any date.
#[test]
fn every_world_has_square_axes() {
    let t = table();
    let mut n = 0;
    for e in t.bodies() {
        for jd in [J2000_JD - 36_525.0, J2000_JD, J2000_JD + 9_000.5] {
            let [x, z] = t.axes(e, jd);
            assert!((dot(x, x) - 1.0).abs() < 1e-12, "{}", e.id);
            assert!((dot(z, z) - 1.0).abs() < 1e-12, "{}", e.id);
            assert!(dot(x, z).abs() < 1e-12, "{}", e.id);
        }
        n += 1;
    }
    assert!(n >= 30, "{n} worlds");
}

/// The table's Earth against the Earth model the kernel turns the Earth by
/// (sidereal time from UT1 and IAU 2006 precession): the two are separate
/// sources, so their agreement checks the table's frame (pole from the ICRF
/// equator, W from the node, the turn to the ecliptic). They differ by the
/// table's W running on TDB, not UT1 (Delta T, about 64 s or 0.27 degrees at
/// J2000), and by precession, so within 0.5 degrees near J2000.
#[test]
fn the_tables_earth_agrees_with_the_earth_model() {
    let t = table();
    let e = t.body("earth").unwrap();
    let model = EarthOrientation::from_json(include_str!(
        "../../../packs/base-sol/motion/earth-orientation.json"
    ))
    .unwrap();
    for jd in [
        J2000_JD,
        J2000_JD + 3_652.25,
        J2000_JD + 9_461.0,
        J2000_JD - 2_000.3,
    ] {
        let [x, z] = t.axes(e, jd);
        let mx = model.from_earth_fixed([1.0, 0.0, 0.0], jd);
        let mz = model.from_earth_fixed([0.0, 0.0, 1.0], jd);
        assert!(
            deg_between(z, mz) < 0.05,
            "pole {} deg apart at {jd}",
            deg_between(z, mz)
        );
        assert!(
            deg_between(x, mx) < 0.5,
            "Greenwich {} deg apart at {jd}",
            deg_between(x, mx)
        );
    }
}

/// A table whose term reads an angle it does not define is refused.
#[test]
fn an_unknown_angle_is_refused() {
    let bad = r#"{"format":"sse.spin-elements/1","id":"x","obliquity_j2000_arcsec":84381.406,"angles":{},
        "bodies":[{"id":"a","ra0":0,"dec0":90,"w0":0,"w_per_day":1,"src":"s","terms":[{"angle":"Q","w":1}]}]}"#;
    assert!(SpinTable::from_json(bad)
        .unwrap_err()
        .contains("unknown angle Q"));
}
