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
