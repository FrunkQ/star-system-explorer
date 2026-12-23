//! HF6.1: each catalogued moon's tide budget (tidal orbits design sections
//! 3.1 to 3.6), against the design's hand checks from measured values.

use super::sol_tests::open_sol;

const SOL: &str = "u:home/sys:sol";
const GYR_S: f64 = 1e9 * 365.25 * 86400.0;

/// Every surface of catalogued Sol by name.
fn surfaces() -> std::collections::BTreeMap<String, serde_json::Value> {
    surfaces_of(&mut open_sol(&[]))
}

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

/// Each body of Sol's address by name.
fn names(k: &mut crate::Kernel) -> std::collections::BTreeMap<String, String> {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    assert_eq!(r["type"], "system_resolved", "{r}");
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .filter_map(|(a, f)| Some((a.clone(), f["name"].as_str()?.to_string())))
        .collect()
}

/// Every surface of the system as the kernel holds it now, by name.
fn surfaces_of(k: &mut crate::Kernel) -> std::collections::BTreeMap<String, serde_json::Value> {
    let names = names(k);
    let r = send(
        k,
        serde_json::json!({"op":"resolved_system","system":SOL,"core_steps":true}),
    );
    r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| Some((names.get(s["address"].as_str()?)?.clone(), s.clone())))
        .collect()
}

/// A plain system read leaves each core history's steps out (audit
/// `slow-work-2026-12-06` item 2: they were 93% of Sol's answer and no system
/// reader draws them); asked for, they come, and nothing else changes.
#[test]
fn a_system_read_leaves_the_core_steps_out_unless_asked() {
    let mut k = open_sol(&[]);
    let lean = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL}),
    );
    let full = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":SOL,"core_steps":true}),
    );
    let (ls, fs) = (
        lean["surfaces"].as_array().unwrap(),
        full["surfaces"].as_array().unwrap(),
    );
    assert_eq!(ls.len(), fs.len());
    let mut with_steps = 0;
    for (l, f) in ls.iter().zip(fs) {
        assert!(l["core"].get("steps").is_none(), "{}", l["address"]);
        let mut f = f.clone();
        if let Some(c) = f.get_mut("core").and_then(|c| c.as_object_mut()) {
            if c.remove("steps")
                .is_some_and(|v| !v.as_array().unwrap().is_empty())
            {
                with_steps += 1;
            }
        }
        assert_eq!(*l, f, "only the steps differ for {}", l["address"]);
    }
    assert!(
        with_steps > 5,
        "Sol's worlds carry core histories when asked"
    );
    let (lb, fb) = (lean.to_string().len(), full.to_string().len());
    assert!(lb * 5 < fb, "the plain read is {lb} bytes, the full {fb}");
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

/// HF6.2 (design section 3.2): a lone moon nothing measured was born on the
/// orbit it has, and its own tides round it off over its age, so a moon
/// placed close in on a stretched orbit has lost nearly all its stretch and
/// its heat. A measured lone moon (the Moon, Callisto as catalogued) keeps
/// its measured stretch and heat.
#[test]
fn a_lone_moons_heat_dies_away_as_its_orbit_rounds_off() {
    let mut k = open_sol(&[]);
    let s = surfaces_of(&mut k);
    for n in ["Moon", "Callisto", "Titan"] {
        let t = tide(&s, n);
        assert!(t.get("eccentricity_now").is_none(), "{n}: {t}");
        assert_eq!(
            t["heat_w"], t["model_heat_w"],
            "{n} keeps its measured stretch"
        );
    }
    // Callisto moved in to 2.6e8 m (inside Io, off any whole-number ratio
    // with it) on a 0.05 stretch: alone and not measured.
    let callisto = names(&mut k)
        .into_iter()
        .find(|(_, n)| n == "Callisto")
        .map(|(a, _)| a)
        .unwrap();
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "evidence":"authored","source":"test","edits":[
                {"address":callisto,"field":"orbit.semi_major_axis","value":2.6e8},
                {"address":callisto,"field":"orbit.eccentricity","value":0.05}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let s = surfaces_of(&mut k);
    let t = tide(&s, "Callisto");
    eprintln!("Callisto moved in: {t}");
    assert_eq!(t["in_step_with"].as_array().unwrap().len(), 0, "{t}");
    let tau = t["rounding_time_gyr"].as_f64().unwrap();
    assert!(tau < 0.01, "Callisto close in rounds off in {tau} Gyr");
    let e_now = t["eccentricity_now"].as_f64().expect("rounded off");
    assert!(e_now < 1e-6, "Callisto's stretch now {e_now}");
    // On its birth stretch so close in it would make far more than Io's
    // 1e14 W; rounded off, almost nothing.
    let heat = t["heat_w"].as_f64().unwrap();
    assert!(heat < 1e3, "Callisto's tidal heat now {heat} W");
    // The surface reads the same: nearly no tidal heat now.
    let w = s["Callisto"]["tidal_w_m2"].as_f64().unwrap();
    assert!(w < 1e-12, "Callisto's tidal heat now {w} W/m2");
}

/// HF4c.1 (melt design 4.1, 4.2a): each world's thermal history heats it by
/// its own tidal response at each step's state, not one shared k2/Q. Small,
/// cold Mimas flexes almost not at all, so it no longer outheats Enceladus
/// (161 GW from the shared response before). The Moon's own response
/// (nothing about its heat was fitted) lands near its measured k2/Q of
/// about 6e-4 (lunar laser ranging: k2 0.024, Q 38; Williams et al. 2014).
#[test]
fn each_world_is_heated_by_its_own_tidal_response() {
    let s = surfaces();
    let now = |n: &str| {
        s[n]["core"]["steps"]
            .as_array()
            .and_then(|v| v.last())
            .cloned()
            .unwrap_or_else(|| panic!("{n} has no thermal history"))
    };
    let mimas = s["Mimas"]["tide_orbit"]["heat_w"].as_f64().unwrap();
    let enceladus = s["Enceladus"]["tide_orbit"]["heat_w"].as_f64().unwrap();
    assert!(mimas < 1e9, "Mimas's tidal heat {mimas} W");
    assert!(
        mimas < enceladus,
        "Mimas {mimas} W, Enceladus {enceladus} W"
    );
    let k = now("Moon")["im_k2"].as_f64().unwrap();
    assert!(k > 2e-4 && k < 2e-3, "the Moon's own Im k2 {k}");
    // Io's measured heat still heats it; its own response is shown beside
    // it, and is far lower (the orbit's doing, melt design 4.3).
    let io = now("Io");
    assert!((io["heat_tidal"].as_f64().unwrap() - 2.24).abs() < 1e-9);
    let own = io["tidal_own"].as_f64().unwrap();
    assert!(
        own > 0.0 && own < 2.24,
        "Io's own response gives {own} W/m2"
    );
}

/// HF4c.1 closing the classifier's shared copy: the regime timeline, whose
/// heat flow the plumes read, now takes each world's own tidal heat from its
/// thermal history. Cold, stiff Mimas has no plumes; Enceladus, whose
/// measured heat holds an ocean under a cracked south pole, has them.
#[test]
fn geysers_rise_where_the_tidal_heat_is() {
    let s = surfaces();
    let has = |n: &str| s[n].get("plumes").is_some_and(|p| !p.is_null());
    assert!(!has("Mimas"), "Mimas has plumes: {}", s["Mimas"]["plumes"]);
    assert!(has("Enceladus"), "Enceladus has no plumes");
    let q = s["Mimas"]["timeline"].as_array().unwrap().last().unwrap()["heat_flow_w_m2"][1]
        .as_f64()
        .unwrap();
    assert!(q < 0.01, "Mimas's heat flow now {q} W/m2");
}

/// RB8: the most a host's spin can pay a moon (`sse.tides.host_power_ceiling`),
/// beside what the moon makes. Io makes 1e14 W; Jupiter's spin can pay a
/// little over that and no more, by its measured k2/Q.
#[test]
fn a_hosts_spin_caps_what_its_moon_can_make() {
    let s = surfaces();
    let io = tide(&s, "Io")["host_ceiling_w"].as_f64().unwrap();
    assert!((0.8e14..2.0e14).contains(&io), "Io's ceiling is {io} W");
    // Triton goes round backwards, so its host's spin feeds it nothing.
    assert!(tide(&s, "Triton")["host_ceiling_w"].is_null());
}
