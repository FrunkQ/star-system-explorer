//! TX3 in the kernel: the catalogued Solar System, read as the app reads
//! it, carries its dust fact, and Earth's infall is within a factor of a
//! few of the measured 43 ± 14 t/day (Carrillo-Sánchez et al. 2016).

use crate::sol_tests::open_sol;

fn resolved(k: &mut crate::Kernel) -> serde_json::Value {
    let r: serde_json::Value = serde_json::from_str(&k.handle_json(
        &serde_json::json!({"op":"resolved_system","system":"u:home/sys:sol"}).to_string(),
    ))
    .unwrap();
    assert_eq!(r["type"], "system_resolved", "{r}");
    r
}

fn row<'a>(r: &'a serde_json::Value, name: &str) -> &'a serde_json::Value {
    r["facts"]
        .as_object()
        .unwrap()
        .values()
        .find(|f| f["name"] == name)
        .unwrap_or_else(|| panic!("no {name}"))
}

#[test]
fn sol_carries_its_dust_and_earth_its_infall() {
    let mut k = open_sol(&[]);
    let r = resolved(&mut k);
    let dust = &r["dust"];
    assert!(
        dust["profile"].as_array().is_some_and(|p| p.len() > 10),
        "{dust}"
    );
    let e = row(&r, "Earth");
    let flux = e["body.meteoroid_mass_flux"]
        .as_f64()
        .expect("Earth's dust infall");
    let speed = e["body.meteoroid_speed"].as_f64().expect("its entry speed");
    let radius = 6.371e6_f64;
    let t_day = flux * 4.0 * sse_core::math::PI * radius * radius * 86_400.0 / 1000.0;
    assert!(t_day > 43.0 / 3.0 && t_day < 43.0 * 3.0, "{t_day} t/day");
    assert!(speed > 11_186.0 && speed < 25_000.0, "{speed}");
    // The Moon is at Earth's distance; its weaker pull focuses less dust.
    let moon = row(&r, "Moon");
    let mf = moon["body.meteoroid_mass_flux"]
        .as_f64()
        .expect("the Moon's");
    assert!(mf > 0.0 && mf < flux, "{mf} against {flux}");
}

#[test]
fn a_typed_infall_wins() {
    let mut k = open_sol(&[("earth", "body.meteoroid_mass_flux", 1.0e-15.into())]);
    let r = resolved(&mut k);
    assert_eq!(row(&r, "Earth")["body.meteoroid_mass_flux"], 1.0e-15);
}
