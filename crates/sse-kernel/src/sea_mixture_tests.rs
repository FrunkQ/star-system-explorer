//! A sea of mixed liquids: a V3 water-ammonia world keeps its ammonia, and
//! the mixture's freezing point decides whether its sea is liquid.

use serde_json::{json, Value};

const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// Synthetic Sol with Earth moved out to `a_au` and its sea set to `sea`.
fn far_earth(a_au: f64, sea: &str) -> String {
    let mut d: Value = serde_json::from_str(SOL).unwrap();
    let e = &mut d["systems"][0]["system"]["nodes"][1];
    e["orbit"]["elements"]["a_AU"] = json!(a_au);
    e["orbit"]["n_rad_per_s"] = json!(1.99098659e-07 / (a_au * a_au * a_au).sqrt());
    e["hydrosphere"]["composition"] = json!(sea);
    e.as_object_mut().unwrap().remove("equilibriumTempK");
    d.to_string()
}

fn climate(save: &str) -> Value {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "sea", "seed": "sea"}),
    );
    assert!(r["type"] != "error", "{r}");
    let r = send(&mut k, json!({"op": "adopt", "import_v3": save}));
    assert_eq!(r["type"], "adopted", "{r}");
    let sys = r["systems"][0].as_str().unwrap().to_string();
    let earth = format!("{sys}/body:@earth");
    let w = send(
        &mut k,
        json!({"op": "weather", "want": "climate", "system": sys, "body": earth}),
    );
    w["data"]["core"]["conditions"].clone()
}

/// Before this change a V3 water-ammonia world came in as plain water and
/// froze: at 183 K neither sea was liquid. Now the ammonia is carried and its
/// measured liquidus keeps the sea liquid; plain water at 183 K still freezes.
/// (2 AU since AG1: at 2.5 the old greenhouse, by the weight of an air whatever
/// it was made of, held it at 191 K; nitrogen and oxygen hold it at 163.)
#[test]
fn a_v3_water_ammonia_world_keeps_its_sea_liquid() {
    let water = climate(&far_earth(2.0, "water"));
    let mixed = climate(&far_earth(2.0, "water-ammonia"));
    let t = mixed["t_surface_k"].as_f64().unwrap();
    assert!((176.2..200.0).contains(&t), "{mixed}");
    assert_eq!(water["liquid"], Value::Null, "{water}");
    assert_eq!(mixed["liquid"], "water", "{mixed}");
    assert_eq!(mixed["sea_dissolved"]["nh3"], 0.326, "{mixed}");
}

/// The same physics over another row: a V3 methane sea far out is liquid
/// methane, from methane's own melting and boiling lines, with no code of
/// its own. (9 AU since BE6b; since AG1 its air's nitrogen and the sea's own
/// vapour keep it at 95 K, 10 K over bare ground.)
#[test]
fn a_v3_methane_sea_is_liquid_between_its_own_lines() {
    let c = climate(&far_earth(9.0, "methane"));
    let t = c["t_surface_k"].as_f64().unwrap();
    assert!((90.7..111.0).contains(&t), "{c}");
    assert_eq!(c["liquid"], "methane", "{c}");
}

/// What Earth's page says of its sea, and how much of one face of it is under
/// open water.
fn sea_said(save: &str) -> (Option<String>, usize) {
    let mut k = crate::Kernel::new();
    let open = json!({"op": "open_universe", "id": "sea", "seed": "sea"});
    send(&mut k, open);
    let r = send(&mut k, json!({"op": "adopt", "import_v3": save}));
    let sys = r["systems"][0].as_str().unwrap().to_string();
    let earth = format!("{sys}/body:@earth");
    let tile = json!([{"body": earth, "face": 0, "level": 0, "x": 0, "y": 0}]);
    let r = send(
        &mut k,
        json!({"op": "resolved_system", "system": sys, "tiles": tile}),
    );
    let all = r["surfaces"].as_array().unwrap();
    let one = all.iter().find(|s| s["address"] == json!(earth)).unwrap();
    assert_eq!(one["sea"].is_null(), !one["sea_gone"].is_null(), "{one}");
    let cover = r["tiles"][0]["cover"].as_array().unwrap();
    let open = cover.iter().filter(|c| **c == json!(1)).count();
    (one["sea_gone"].as_str().map(str::to_string), open)
}

/// A world whose sea its own climate boils away, freezes or can't press down
/// says so, whatever the liquid; one with its sea says nothing. (A user's V3
/// ocean world at twice Earth's light and an acid sea far out came in with no
/// sea and no word why, 30 Dec 2026.)
#[test]
fn a_world_that_lost_its_sea_says_why() {
    let (said, open) = sea_said(&far_earth(1.0, "water"));
    assert_eq!(said, None);
    assert!(open > 0, "Earth has open water");
    // Its ground is dry (or ice) wherever the page says the sea is gone.
    let sea_said = |save: &str| {
        let (said, open) = sea_said(save);
        assert_eq!(open, 0, "{said:?}");
        said
    };
    let hot = sea_said(&far_earth(0.7, "water")).unwrap();
    assert!(hot.contains("Its water has boiled away"), "{hot}");
    assert!(hot.contains("2.04 times the light Earth does"), "{hot}");
    assert!(hot.contains("past about 1.11 times"), "{hot}");
    let acid = sea_said(&far_earth(2.0, "sulfuric-acid")).unwrap();
    assert!(acid.contains("Its sulphuric acid is frozen"), "{acid}");
    assert!(acid.contains("freezes at 10 °C"), "{acid}");
    let ice = sea_said(&far_earth(3.0, "water")).unwrap();
    assert!(ice.contains("Its water is frozen"), "{ice}");
    let mut bare: Value = serde_json::from_str(&far_earth(0.8, "water")).unwrap();
    bare["systems"][0]["system"]["nodes"][1]["atmosphere"] =
        json!({"pressure_bar": 0, "composition": {}});
    let bare = sea_said(&bare.to_string()).unwrap();
    assert!(bare.contains("no air over it"), "{bare}");
}

/// The sheet gives ethane by its saturated-liquid table alone, and the climate
/// passed it over: no ethane sea was ever liquid, at any warmth.
#[test]
fn a_v3_ethane_sea_is_liquid_between_its_own_lines() {
    let c = climate(&far_earth(7.0, "ethane"));
    let t = c["t_surface_k"].as_f64().unwrap();
    assert!((90.4..184.0).contains(&t), "{c}");
    assert_eq!(c["liquid"], "ethane", "{c}");
}

/// Sulphur dioxide had optical figures alone, so a V3 sea of it was never liquid. It melts at 197.7 K and boils near
/// 260 K under one bar (Gao et al. 2016): too warm at 1.5 AU, a sea at 1.7, ice at 2.5.
#[test]
fn a_v3_sulphur_dioxide_sea_is_liquid_between_its_own_lines() {
    let c = climate(&far_earth(1.7, "sulfur-dioxide"));
    let t = c["t_surface_k"].as_f64().unwrap();
    assert!((197.7..262.0).contains(&t), "{c}");
    assert_eq!(c["liquid"], "sulphur dioxide", "{c}");
    let (warm, _) = sea_said(&far_earth(1.5, "sulfur-dioxide"));
    let warm = warm.unwrap();
    assert!(warm.contains("Its sulphur dioxide has boiled"), "{warm}");
    let (cold, _) = sea_said(&far_earth(2.5, "sulfur-dioxide"));
    let cold = cold.unwrap();
    assert!(cold.contains("Its sulphur dioxide is frozen"), "{cold}");
}
