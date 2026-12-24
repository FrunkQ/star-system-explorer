//! IC2: each world's perihelion season from the kernel's own orbits and spin axes.

use crate::sol_tests::open_sol;

fn seasons() -> std::collections::BTreeMap<String, f64> {
    let mut k = open_sol(&[]);
    let u = k.universe().ok().unwrap();
    let sys: sse_core::Address = "u:home/sys:sol".parse().unwrap();
    let s = sse_surface::scenario::settings();
    let w = crate::adopt::worlds_at(&u.chronicle, &u.seed, &sys, None, None, &s).unwrap();
    let name = |a: &sse_core::Address| {
        w.facts
            .get(a)
            .and_then(|r| r.get("name"))
            .and_then(crate::adopt::as_text)
            .unwrap_or_default()
            .to_string()
    };
    w.bodies
        .iter()
        .filter_map(|b| b.perihelion_ls_deg.map(|l| (name(&b.address), l)))
        .collect()
}

/// The kernel's own placing gives the published solar longitudes of
/// perihelion: Earth 282.9 (the Sun's longitude at perihelion, J2000), Mars
/// 251 (Piqueux et al. 2015), Saturn about 279 (Titan's year shares it,
/// as its pole is Saturn's to a degree), Pluto a few degrees (its northern
/// spring equinox in 1988, perihelion in September 1989, moving about 2.5
/// degrees a year then; the orbit's orientation is the NSSDCA sheet's).
#[test]
fn perihelion_falls_in_the_published_season() {
    let ls = seasons();
    for (k, v) in &ls {
        eprintln!("LS {k} {v:.1}");
    }
    let near = |k: &str, want: f64, tol: f64| {
        let got = ls[k];
        let d = (got - want + 540.0) % 360.0 - 180.0;
        assert!(d.abs() < tol, "{k}: {got:.1} against {want}");
    };
    near("Earth", 282.9, 0.5);
    near("Mars", 251.0, 1.0);
    near("Saturn", 279.0, 4.0);
    near("Titan", ls["Saturn"], 3.0);
    near("Pluto", 4.0, 4.0);
}

/// The climate the weather op hands out reads that timing: Mars's
/// conditions carry its perihelion at about 251 degrees, not the old
/// default of its northern spring equinox.
#[test]
fn the_climate_reads_the_perihelion_season() {
    use crate::sol_tests::{send, world, SOL};
    let mut k = open_sol(&[]);
    let w = world(&mut k, "Mars");
    let c = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"climate","system":SOL,"body":w["address"]}),
    );
    let ls = c["data"]["core"]["conditions"]["perihelion_lon_deg"]
        .as_f64()
        .unwrap_or_else(|| panic!("{c:.400}"));
    assert!((ls - 251.0).abs() < 1.0, "Mars perihelion at Ls {ls}");
}
