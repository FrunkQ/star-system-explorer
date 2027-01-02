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

/// Lowest and highest ground of a catalogued world, km from its mean, on an
/// even grid `step` degrees apart.
fn relief_km(k: &mut crate::Kernel, name: &str, step: usize) -> (f64, f64) {
    let at = world(k, name)["address"].as_str().unwrap().to_string();
    let (sys, body) = (SOL.parse().unwrap(), at.parse().unwrap());
    k.on_world(&sys, &body, |w| {
        let mut ground = w.sv.atlas.heights(2);
        let (mut low, mut high) = (f64::MAX, f64::MIN);
        for la in (-88..=88).step_by(step) {
            for lo in (0..360).step_by(step) {
                let v = sse_core::sphere::from_lat_lon(la as f64, lo as f64);
                let h = ground.at(v) / 1000.0;
                (low, high) = (low.min(h), high.max(h));
            }
        }
        Ok((low, high))
    })
    .unwrap()
}

/// Her craters are made in ice, which slumps far sooner than rock. Before
/// they were, her lowest ground lay 39 km down and her highest stood 16 up.
#[test]
fn mirandas_craters_do_not_reach_halfway_to_her_middle() {
    let (low, high) = relief_km(&mut open_sol(&[]), "Miranda", 6);
    eprintln!("Miranda's ground: {low:.1} to {high:.1} km");
    assert!(low > -20.0 && low < -5.0, "{low}");
    assert!(high < 15.0, "{high}");
}

/// A world just too small to count as round is still nearly a ball: its
/// ground stood from 64 km down to 67 up when every such world was given
/// lumps an eighth of its radius tall. Herschel's own floor lies about 11 km
/// down.
#[test]
fn mimas_is_an_egg_and_no_sponge() {
    let (low, high) = relief_km(&mut open_sol(&[]), "Mimas", 6);
    eprintln!("Mimas's ground: {low:.1} to {high:.1} km");
    assert!(low > -20.0, "{low}");
    assert!(high < 15.0, "{high}");
}
