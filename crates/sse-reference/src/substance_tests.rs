//! The one substance door: melting and boiling lines from each row's phase
//! table, and a mixture's freezing point.

use crate::substance::{freezing, Solvent};
use crate::Reference;
use std::collections::BTreeMap;

const ATM: f64 = 101_325.0;

fn ideal(x: f64, phi: f64, t0: f64, l: f64) -> Result<f64, String> {
    // The block's formula, so these tests need no physics stack.
    Ok(1.0 / (1.0 / t0 - 8.314_462_618 * phi * sse_core::math::ln(x) / l))
}

fn sea(r: &Reference, solvent: &str, d: &[(&str, f64)]) -> f64 {
    let s = r.solvent(solvent, ATM).unwrap();
    let d: BTreeMap<String, f64> = d.iter().map(|(k, w)| (k.to_string(), *w)).collect();
    freezing(solvent, s, &r.solutions().unwrap(), &d, &ideal).t_k
}

#[test]
fn water_melts_on_its_iapws_line_and_boils_on_its_curve() {
    let r = Reference::base();
    let (m, why) = r.melting_k("h2o", ATM).unwrap();
    assert!((m - 273.15).abs() < 0.01, "{m} {why}");
    assert!(why.contains("melting line"), "{why}");
    let (b, why) = r.boiling_k("h2o", ATM).unwrap();
    assert!((b - 373.12).abs() < 0.5, "{b} {why}");
}

#[test]
fn a_row_with_only_a_triple_point_has_the_simple_table() {
    let r = Reference::base();
    let (m, why) = r.melting_k("ch4", ATM).unwrap();
    assert!((m - 90.69).abs() < 0.05, "{m}");
    assert!(why.contains("simple phase table"), "{why}");
    // Methane boils near 111.7 K at one atmosphere.
    let (b, _) = r.boiling_k("ch4", ATM).unwrap();
    assert!((b - 111.7).abs() < 2.0, "{b}");
    // Helium has no solid at low pressure.
    assert!(r.melting_k("he", ATM).is_none());
}

#[test]
fn earths_sea_freezes_near_271_k_by_the_measured_liquidus() {
    let r = Reference::base();
    let t = sea(&r, "h2o", &[("nacl", 0.035)]);
    assert!((t - 271.05).abs() < 0.05, "{t}");
    // The ideal law with NaCl's osmotic coefficient agrees within 0.1 K.
    let s = r.solvent("h2o", ATM).unwrap();
    let mut sols = r.solutions().unwrap();
    for x in &mut sols {
        x.liquidus.clear();
    }
    let d: BTreeMap<String, f64> = [("nacl".to_string(), 0.035)].into();
    let law = freezing("h2o", s, &sols, &d, &ideal).t_k;
    assert!((law - t).abs() < 0.1, "{law} {t}");
}

#[test]
fn ammonia_keeps_water_liquid_down_to_its_eutectic() {
    let r = Reference::base();
    let t30 = sea(&r, "h2o", &[("nh3", 0.30)]);
    assert!((t30 - 189.09).abs() < 0.05, "{t30}");
    let te = sea(&r, "h2o", &[("nh3", 0.326)]);
    assert!((te - 176.2).abs() < 0.1, "{te}");
    // Past the eutectic the sheet holds the eutectic.
    let past = sea(&r, "h2o", &[("nh3", 0.4)]);
    assert!((past - 176.2).abs() < 0.1, "{past}");
}

#[test]
fn two_solutes_go_through_the_ideal_law_and_stop_at_the_eutectic() {
    let r = Reference::base();
    let both = sea(&r, "h2o", &[("nacl", 0.035), ("nh3", 0.05)]);
    let salt = sea(&r, "h2o", &[("nacl", 0.035)]);
    assert!(both < salt - 4.0 && both > 176.2, "{both}");
}

#[test]
fn a_solvent_with_no_heat_of_fusion_says_so() {
    let s = Solvent {
        melt_k: 90.0,
        fusion_j_mol: None,
        molar_kg: 0.016,
    };
    let d: BTreeMap<String, f64> = [("c2h6".to_string(), 0.2)].into();
    let f = freezing("ch4", s, &[], &d, &ideal);
    assert_eq!(f.t_k, 90.0);
    assert!(f.why.contains("no heat of fusion"), "{}", f.why);
}
