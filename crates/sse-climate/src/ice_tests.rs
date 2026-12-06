//! IC1: seasonal frost's own albedo, dry worlds radiating as σT⁴, and ice
//! that lasts the year by vapour stability.
use crate::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct Fx {
    conditions: Conditions,
}
#[derive(Deserialize)]
struct Fxs {
    worlds: Vec<Fx>,
}

fn world(label: &str) -> Conditions {
    let f: Fxs =
        serde_json::from_str(include_str!("../../../tests/fixtures/weather/worlds.json")).unwrap();
    f.worlds
        .into_iter()
        .map(|w| w.conditions)
        .find(|c| c.label == label)
        .unwrap()
}

/// Mars keeps water ice all year round its north pole only: poleward of
/// 70° N (the residual cap reaches about 80° N, with outlying ice in Louth
/// crater at 70° N and Korolev at 73° N), nothing in the south (whose summer
/// is the hotter), nothing at mid latitudes however cold their winters.
/// Before IC1 a 165 K mean temperature rule gave ice to 69° in both
/// hemispheres, and with no rule there is no lasting ice at all.
#[test]
fn mars_keeps_water_ice_at_its_north_pole_only() {
    let cs = base_settings();
    let k = orbit(&cs, &world("Mars"), 0.0);
    let li = k
        .lasting_ice
        .iter()
        .find(|l| l.gas == "h2o")
        .expect("Mars keeps water ice somewhere");
    let kept: Vec<f64> = k
        .lat_deg
        .iter()
        .zip(&li.lasts)
        .filter(|(_, x)| **x)
        .map(|(l, _)| *l)
        .collect();
    assert!(
        !kept.is_empty() && kept.iter().all(|l| *l > 70.0),
        "{kept:?}"
    );
    // Where the ice lasts, its warmest season stays below water's triple
    // point, and the why says where and why.
    assert!(li
        .t_ice_max_k
        .iter()
        .zip(&li.lasts)
        .all(|(t, x)| !*x || *t < 273.16));
    assert!(
        k.why.iter().any(|w| w.contains("water ice lasts the year")),
        "{:?}",
        k.why
    );
}

/// Seasonal CO2 frost reflects with its own albedo (0.45): the polar
/// bands' year is brighter than the frost-free tropics'.
#[test]
fn seasonal_frost_brightens_the_poles() {
    let cs = base_settings();
    let k = orbit(&cs, &world("Mars"), 0.0);
    let n = k.lat_deg.len();
    assert!(k.exchange.is_some());
    let tropics = k.albedo[n / 2];
    assert!(k.albedo[0] > tropics + 0.05, "{:?}", k.albedo);
    assert!(k.albedo[n - 1] > tropics + 0.05, "{:?}", k.albedo);
}

/// No lasting ice where the gas is the surface liquid (Earth: rain and snow
/// carry water) or where the ground is above the ice's triple point all year
/// (Venus).
#[test]
fn no_lasting_ice_where_it_cannot_be_ice() {
    let cs = base_settings();
    for w in ["Earth", "Venus"] {
        let k = orbit(&cs, &world(w), 0.0);
        assert!(k.lasting_ice.is_empty(), "{w}: {:?}", k.lasting_ice);
    }
}
