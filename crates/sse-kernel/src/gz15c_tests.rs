//! GZ15c: the neighbourhood's halo cells and grown galaxies are kept between
//! reads, and keeping them changes no answer.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// The reads, in one kernel on the calling thread.
fn reads() -> Vec<Value> {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "gz15c", "seed": "gz15c"}),
    );
    assert!(r["type"] != "error", "{r}");
    let cell = send(&mut k, json!({"op": "home_galaxy"}))["home"]["cell"].clone();
    let sky =
        json!({"op": "sky_from_here", "stars": false, "limit_mag": 30.0, "galaxy_reach_mpc": 4.0});
    let dark = json!({"op": "sky_from_here", "stars": false, "galaxy_light": false, "galaxy_reach_mpc": 4.0});
    let hc = json!({"op": "halo_cell", "cell": cell, "min_mass_msun": 1.0e10, "limit": 1000});
    [sky.clone(), dark, hc, sky]
        .into_iter()
        .map(|q| send(&mut k, q))
        .collect()
}

#[test]
fn kept_cells_and_galaxies_give_the_same_answers_as_fresh_ones() {
    // Each answer read with the neighbourhood kept from the reads before it.
    let kept = reads();
    assert_eq!(kept[0], kept[3], "the sky read again from what was kept");
    // Each read again on a fresh thread, where nothing is kept yet: the
    // same answers.
    for (i, q) in [0usize, 1, 2].into_iter().enumerate() {
        let fresh = std::thread::spawn(move || reads()[q].clone())
            .join()
            .unwrap();
        assert_eq!(fresh, kept[q], "read {i}");
    }
    assert!(kept.iter().all(|r| r["type"] != "error"), "{kept:?}");
}
