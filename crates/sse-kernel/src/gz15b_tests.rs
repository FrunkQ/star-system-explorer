//! GZ15b: the neighbourhood's galaxies without their light, for Galaxies
//! nearby's coarse picture. The same galaxies at the same places as the
//! sky, with the light, dust and magnitude work left out.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn galaxies(r: &Value) -> Vec<Value> {
    r.as_object()
        .and_then(|o| o.values().find_map(|v| v.get("galaxies")))
        .and_then(Value::as_array)
        .unwrap_or_else(|| panic!("no galaxies in {r}"))
        .clone()
}

#[test]
fn without_light_the_same_galaxies_sit_at_the_same_places_nearest_first() {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "gz15b", "seed": "gz15b"}),
    );
    assert!(r["type"] != "error", "{r}");
    let reach = 4.0;
    let lit = galaxies(&send(
        &mut k,
        json!({"op": "sky_from_here", "stars": false, "limit_mag": 30.0, "galaxy_reach_mpc": reach}),
    ));
    let dark = galaxies(&send(
        &mut k,
        json!({"op": "sky_from_here", "stars": false, "galaxy_light": false, "galaxy_reach_mpc": reach}),
    ));
    assert!(lit.len() > 5, "{}", lit.len());
    // No light work: no magnitudes, colours or dust.
    for g in &dark {
        assert!(g.get("mag").is_none() && g.get("a_v").is_none(), "{g}");
        assert!(g["distance_mpc"].as_f64().unwrap() <= reach);
    }
    // Nearest first.
    let d: Vec<f64> = dark
        .iter()
        .map(|g| g["distance_mpc"].as_f64().unwrap())
        .collect();
    assert!(d.windows(2).all(|w| w[0] <= w[1]), "{d:?}");
    // Every galaxy the sky lights is listed, at the same place, drift and
    // type; the dark list may also hold the ones too faint for any limit.
    assert!(dark.len() >= lit.len());
    for g in &lit {
        let h = dark
            .iter()
            .find(|x| x["address"] == g["address"])
            .unwrap_or_else(|| panic!("{} not in the dark list", g["address"]));
        for f in [
            "distance_mpc",
            "dir",
            "drift_kms",
            "redshift",
            "morphology",
            "stellar_mass_msun",
            "halo_mass_msun",
            "axis_ratio",
        ] {
            assert_eq!(g[f], h[f], "{f} of {}", g["address"]);
        }
    }
    // A halo floor leaves out the light ones before they are grown.
    let floor = 1.0e11;
    let heavy = galaxies(&send(
        &mut k,
        json!({"op": "sky_from_here", "stars": false, "galaxy_light": false, "galaxy_reach_mpc": reach, "min_halo_msun": floor}),
    ));
    let want = dark
        .iter()
        .filter(|g| g["satellite"] == true || g["halo_mass_msun"].as_f64().unwrap() >= floor)
        .count();
    assert!(
        !heavy.is_empty() && heavy.len() < dark.len(),
        "{} of {}",
        heavy.len(),
        dark.len()
    );
    assert_eq!(heavy.len(), want);
}
