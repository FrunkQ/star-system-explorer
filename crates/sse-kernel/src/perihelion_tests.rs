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

const DAY: f64 = 86_400.0;

/// The universe second `days` after J2000.0 (Sol's present).
fn at(days: f64) -> i64 {
    crate::clock::present_s() + (days * DAY) as i64
}

/// The weather's seasons start where the sky has them: northern spring of Earth on 20 March 2000, of Mars on 31 May
/// 2000 (Piqueux et al. 2015) and of Saturn and Titan on 11 August 2009, asked at dates up to 27 years off. Within
/// 1.5% of a year: the phase is read from the orbit as it is pulled about at that date (the Moon swings Earth, and
/// Jupiter and the Sun's own wobble move Saturn by up to 4 degrees), as the ground reads it. Until 1 Jan 2027 the
/// weather counted its years from the universe's origin, so every world had a season of no meaning.
#[test]
fn the_weathers_spring_falls_on_the_real_equinox() {
    let mut k = open_sol(&[]);
    let mut wrong = vec![];
    for (name, equinox, tol) in [
        ("Earth", 78.8, 3.0),
        ("Mars", 150.5, 2.0),
        ("Saturn", 3509.0, 150.0),
        ("Titan", 3509.0, 150.0),
    ] {
        let a = crate::sol_tests::world(&mut k, name)["address"]
            .as_str()
            .unwrap()
            .to_string();
        for days in [0.0, 6353.0, 9876.0] {
            let sys = crate::sol_tests::SOL;
            let (c, _, b, _, _, w) = k.body_weather(sys, &a, Some(at(days)), false).unwrap();
            let year = c["year_days"].as_f64().unwrap();
            let spring = k.spring_day(sys, &b, &c, &w, at(days)).unwrap();
            let off = spring - crate::clock::weather_day(at(equinox));
            let off = off - (off / year).round() * year;
            eprintln!("{name} asked {days}: northern spring {off:+.2} days from the published");
            if off.abs() >= tol {
                wrong.push(format!("{name} asked {days}: {off:.2} days off"));
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:?}");
}

/// And the weather op draws by it: Earth's winter polar vortex stands over the north pole in January and over the
/// south pole in July.
#[test]
fn earths_polar_vortex_keeps_to_the_winter_pole() {
    let mut k = open_sol(&[]);
    let a = crate::sol_tests::world(&mut k, "Earth")["address"]
        .as_str()
        .unwrap()
        .to_string();
    for (days, want) in [(9876.0, "-n-"), (9876.0 + 181.0, "-s-")] {
        let t = at(days);
        let r = crate::sol_tests::send(
            &mut k,
            serde_json::json!({"op":"weather","want":"systems","system":crate::sol_tests::SOL,"body":a,
                "at_s":t,"day":crate::clock::weather_day(t)}),
        );
        let ids: Vec<&str> = r["data"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|s| s["kind"] == "polar-vortex")
            .map(|s| s["id"].as_str().unwrap())
            .collect();
        assert!(ids.len() == 1 && ids[0].contains(want), "{days}: {ids:?}");
    }
}
