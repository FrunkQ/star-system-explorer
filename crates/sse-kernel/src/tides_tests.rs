//! HF6.1: each catalogued moon's tide budget (tidal orbits design sections
//! 3.1 to 3.6), against the design's hand checks from measured values.

use super::sol_tests::open_sol;

const SOL: &str = "u:home/sys:sol";
const GYR_S: f64 = 1e9 * 365.25 * 86400.0;

/// Every surface of catalogued Sol by name.
fn surfaces() -> std::collections::BTreeMap<String, serde_json::Value> {
    let mut k = open_sol(&[]);
    let r: serde_json::Value = serde_json::from_str(
        &k.handle_json(&serde_json::json!({"op":"resolved_system","system":SOL}).to_string()),
    )
    .unwrap();
    assert_eq!(r["type"], "system_resolved", "{r}");
    let names: std::collections::BTreeMap<String, String> = r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .filter_map(|(a, f)| Some((a.clone(), f["name"].as_str()?.to_string())))
        .collect();
    r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| Some((names.get(s["address"].as_str()?)?.clone(), s.clone())))
        .collect()
}

fn tide<'a>(
    s: &'a std::collections::BTreeMap<String, serde_json::Value>,
    n: &str,
) -> &'a serde_json::Value {
    let t = &s.get(n).unwrap_or_else(|| panic!("no {n}"))["tide_orbit"];
    assert!(t.is_object(), "{n} has no tide budget: {}", s[n]);
    t
}

#[test]
fn moons_held_in_step_share_what_their_host_pays() {
    let s = surfaces();
    for n in [
        "Io",
        "Europa",
        "Ganymede",
        "Callisto",
        "Mimas",
        "Enceladus",
        "Tethys",
        "Dione",
        "Rhea",
        "Titan",
        "Moon",
    ] {
        eprintln!("{n}: {}", s[n]["tide_orbit"]);
    }
    let step = |n: &str| tide(&s, n)["in_step_with"].as_array().unwrap().len();
    // The Laplace set, Enceladus with Dione; Callisto and the Moon alone, and
    // Rhea near 5:3 with Dione (1 per cent off a resonance too narrow to hold it).
    assert_eq!(step("Io"), 2);
    assert_eq!(step("Ganymede"), 2);
    assert_eq!(step("Callisto"), 0);
    assert_eq!(step("Moon"), 0);
    assert_eq!(step("Rhea"), 0);
    assert!(
        tide(&s, "Enceladus")["in_step_with"]
            .as_array()
            .unwrap()
            .len()
            == 1
    );
    // The design's hand checks (section 5): 6.5e13 W for the Laplace set with
    // Jupiter's measured k2/Q, 8 GW for Enceladus and Dione with Saturn's.
    let io = tide(&s, "Io");
    let h = io["set_heat_w"].as_f64().unwrap();
    assert!(h > 5.5e13 && h < 7.5e13, "Laplace set heat {h}");
    assert_eq!(io["host_response"], "measured");
    let en = tide(&s, "Enceladus")["set_heat_w"].as_f64().unwrap();
    assert!(en > 7e9 && en < 1.3e10, "Enceladus and Dione {en}");
    // Io's heat is its measured 2.24 W/m2 (about 9e13 W); the model's own
    // figure, beside it, is lower.
    let heat = io["heat_w"].as_f64().unwrap();
    assert!(heat > 8e13 && heat < 1.0e14, "Io {heat}");
    assert!(io["model_heat_w"].as_f64().unwrap() < heat);
    // Alone, Io's orbit would round off in well under a million years.
    let tau = io["rounding_time_gyr"].as_f64().unwrap();
    assert!(tau > 0.0 && tau < 1e-3, "Io rounds off in {tau} Gyr");
    // The Moon moves out 3.8 cm a year (measured; Williams and Boggs 2016).
    let moon = tide(&s, "Moon");
    let drift = moon["drift_time_gyr"].as_f64().unwrap() * GYR_S;
    let cm_yr = 3.844e8 / drift * 365.25 * 86400.0 * 100.0;
    assert!(
        (cm_yr - 3.82).abs() < 0.4,
        "the Moon moves out {cm_yr} cm a year"
    );
}

/// An icy moon's core is Earth's share of its rock, not of its whole mass:
/// Ganymede is about half ice by its density, so its iron core holds well
/// under Earth's 32 per cent of the moon (the thermal history read 0.32 of
/// the whole before).
#[test]
fn an_icy_moons_core_is_a_share_of_its_rock() {
    let s = surfaces();
    let c = &s["Ganymede"]["core"];
    let (rc, rho) = (
        c["core_radius_km"].as_f64().expect("Ganymede's core") * 1e3,
        c["core_density_kg_m3"].as_f64().unwrap(),
    );
    let share = rho * 4.0 / 3.0 * std::f64::consts::PI * rc * rc * rc / 1.4819e23;
    assert!(
        share > 0.1 && share < 0.25,
        "Ganymede's core is {share} of the moon"
    );
}
