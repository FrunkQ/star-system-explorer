//! TX2a: the catalogued Miranda as the app reads it. Her past heat is a fact
//! on her record; her giant cliffs come from it, and go with it.

use crate::sol_tests::{open_sol, world, SOL};

/// The fault cliffs of Miranda as surveyed from orbit: height (m) and cause.
fn cliffs(k: &mut crate::Kernel) -> Vec<(f64, String)> {
    let at = world(k, "Miranda")["address"].as_str().unwrap().to_string();
    let (sys, body) = (SOL.parse().unwrap(), at.parse().unwrap());
    k.on_world(&sys, &body, |w| {
        let ground = w.sv.atlas.regime_surface().expect("Miranda has ground");
        Ok(ground
            .landforms
            .iter()
            .filter(|l| l.bend_km.is_some())
            .map(|l| (l.height_m, l.cause.clone()))
            .collect())
    })
    .unwrap()
}

#[test]
fn mirandas_cliffs_come_from_her_past_heat() {
    let mut k = open_sol(&[]);
    let v = cliffs(&mut k);
    let tallest = v.iter().map(|x| x.0).fold(0.0, f64::max);
    assert!((5e3..20e3).contains(&tallest), "{v:?}");
    // Take the heat away and nothing ever stretched her ice.
    let mut cold = open_sol(&[("miranda", "interior.past_heat_flow", 0.0.into())]);
    assert_eq!(cliffs(&mut cold).len(), 0);
}
