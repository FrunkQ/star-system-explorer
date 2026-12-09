//! YD17a: the mix door against the textbook figures, and the stores of the
//! old fuel ids unchanged.
use super::*;
use crate::power::EngineDef;

const MEV_J: f64 = 1.602176634e-13;
const U_KG: f64 = 1.66053906660e-27;

fn base() -> Reference {
    Reference::base()
}

/// The shipped sheet in force for this test (outside a kernel call the
/// physics in force has no sheet).
pub(crate) fn base_in_force() -> sse_physics::Scope {
    sse_physics::Scope::new(&Arc::new(sse_physics::Physics::bare(Arc::new(base()))))
}

fn engine(v: serde_json::Value) -> EngineDef {
    serde_json::from_value(v).unwrap()
}

#[test]
fn every_mix_gives_an_ideal() {
    let r = base();
    let ids = r.mix_ids();
    assert!(ids.len() >= 30, "{}", ids.len());
    for id in &ids {
        let i = ideal_in(&r, id).unwrap_or_else(|e| panic!("{id}: {e}"));
        assert!(
            i.j_per_kg >= 0.0 && i.j_per_kg.is_finite(),
            "{id} {}",
            i.j_per_kg
        );
        assert!(i.exhaust_m_s <= 299_792_458.0, "{id}");
        if i.kind != Kind::ReactionMass && i.kind != Kind::Fictional {
            assert!(i.j_per_kg > 0.0, "{id}");
        }
    }
}

#[test]
fn deuterium_tritium_gives_17_6_mev() {
    // 17.59 MeV per reaction (Fitzpatrick, Plasma Physics, 1.2).
    let i = ideal_in(&base(), "deuterium-tritium").unwrap();
    let per_kg = 17.589 * MEV_J / ((2.014101778 + 3.016049281) * U_KG);
    assert!(
        (i.j_per_kg / per_kg - 1.0).abs() < 2e-3,
        "{} vs {per_kg}",
        i.j_per_kg
    );
    assert!(!i.stated);
}

#[test]
fn proton_lithium_6_gives_4_0_mev() {
    // p + Li-6 -> He-3 + He-4 releases 4.02 MeV (AME2020 masses); the fuel of
    // Atomic Rockets' hydrogen-lithium-6 fusor.
    let i = ideal_in(&base(), "proton-lithium-6").unwrap();
    let per_kg = 4.0216 * MEV_J / ((1.007825032 + 6.015122887) * U_KG);
    assert!(
        (i.j_per_kg / per_kg - 1.0).abs() < 2e-3,
        "{} vs {per_kg}",
        i.j_per_kg
    );
    assert!(!i.stated);
}

#[test]
fn antimatter_is_all_its_mass() {
    let i = ideal_in(&base(), "antimatter").unwrap();
    let c = 299_792_458.0_f64;
    assert!((i.j_per_kg / (c * c) - 1.0).abs() < 1e-9);
    // All of the mass: the exhaust could reach the speed of light.
    assert!(i.exhaust_m_s > 0.99 * c);
}

#[test]
fn hydrogen_and_oxygen_burn_as_the_tables_say() {
    // 2 H2 + O2 -> 2 H2O (gas): 241.8 kJ per mole of water over 18.0 g of
    // propellant, about 13.4 MJ/kg at the ideal ratio; at the engines' 6:1
    // the excess hydrogen is carried unburned, so a little less.
    let r = base();
    let mut stoich = r.mix("hydrogen-oxygen").unwrap().clone();
    stoich.usual = None;
    let ideal_ratio = 241_826.0 / (2.01588e-3 + 15.9994e-3);
    let i = ideal_in(&r, "hydrogen-oxygen").unwrap();
    assert!(
        i.j_per_kg < ideal_ratio && i.j_per_kg > 0.9 * ideal_ratio,
        "{}",
        i.j_per_kg
    );
    assert!(i.how.contains("heats of formation"));
}

#[test]
fn kerosene_is_worked_from_its_heating_value() {
    let i = ideal_in(&base(), "kerosene-oxygen").unwrap();
    // About 9.2 MJ per kilogram of RP-1 and oxygen at 2.56:1 (stoichiometric
    // here; the usual ratio is richer).
    assert!(i.j_per_kg > 8.0e6 && i.j_per_kg < 1.05e7, "{}", i.j_per_kg);
}

#[test]
fn a_flown_engine_is_less_than_ideal() {
    let _sheet = base_in_force();
    // RS-25: 4.44 km/s in vacuum on hydrogen and oxygen.
    let e = efficiency(&engine(serde_json::json!({
        "name": "RS-25", "mix": "hydrogen-oxygen", "thrust_n": 2.28e6,
        "exhaust_km_s": 4.44, "energy_from": "fuel"
    })));
    let v = e.value.unwrap();
    assert!(v > 0.6 && v < 0.9, "{v}");
    assert!(matches!(e.how, EfficiencyHow::FromMix { .. }));
}

#[test]
fn faster_than_the_energy_allows_is_above_one_not_refused() {
    let _sheet = base_in_force();
    let e = efficiency(&engine(serde_json::json!({
        "name": "magic", "mix": "hydrogen-oxygen", "thrust_n": 1.0,
        "exhaust_km_s": 9.0, "energy_from": "fuel"
    })));
    assert!(e.value.unwrap() > 1.0);
    assert_eq!(e.books(), Some(1.0));
}

#[test]
fn nothing_is_taken_as_one() {
    let _sheet = base_in_force();
    let no_mix = efficiency(&engine(serde_json::json!({
        "thrust_n": 1.0, "exhaust_km_s": 3.0, "energy_from": "fuel"
    })));
    assert_eq!(no_mix.value, None);
    let reaction_mass = efficiency(&engine(serde_json::json!({
        "mix": "hydrogen", "thrust_n": 1.0, "exhaust_km_s": 9.0, "energy_from": "fuel"
    })));
    assert_eq!(reaction_mass.value, None);
    let beam = efficiency(&engine(serde_json::json!({
        "thrust_n": 1.0, "exhaust_km_s": 9.0, "energy_from": "beam"
    })));
    assert!(matches!(beam.how, EfficiencyHow::Unknown { .. }));
    let stated = efficiency(&engine(serde_json::json!({
        "thrust_n": 1.0, "exhaust_km_s": 9.0, "energy_from": "beam", "efficiency": 0.3
    })));
    assert_eq!(stated.value, Some(0.3));
}

#[test]
fn the_old_fuel_ids_store_as_they_did() {
    let r = base();
    let h = stores(&r, "hydrogen-oxygen").unwrap();
    assert_eq!(h.len(), 2);
    assert_eq!(h[0].name, "liquid hydrogen");
    assert_eq!(h[0].share, 1.0 / 7.0);
    assert_eq!(h[1].name, "liquid oxygen");
    assert_eq!(h[1].share, 6.0 / 7.0);
    // As the old `fuel-<id>` rows had them: one substance each, named
    // "liquid" and its plain name.
    for (id, sub) in [("hydrogen", "h2"), ("deuterium", "d2"), ("helium-3", "he3")] {
        let plain = r.row("substances", sub).unwrap()["names"]["plain"]
            .as_str()
            .unwrap()
            .to_string();
        let s = stores(&r, id).unwrap_or_else(|| panic!("{id}"));
        assert_eq!(s.len(), 1, "{id}");
        assert_eq!(s[0].name, format!("liquid {plain}"), "{id}");
        assert_eq!(s[0].share, 1.0, "{id}");
    }
    assert!(stores(&r, "antimatter").is_none());
}

#[test]
fn a_mix_stored_apart_needs_a_line_each() {
    let r = base();
    assert_eq!(lines(&r, "hydrogen-oxygen", &[]), ["h2", "o2"]);
    assert_eq!(
        lines(&r, "uranium-235", &["hydrogen".into()])
            .last()
            .map(String::as_str),
        Some("h2")
    );
}

#[test]
fn reaction_mass_carried_besides_the_mix_leaves_efficiency_unknown() {
    let _sheet = base_in_force();
    // Pewee: a fission reactor heating hydrogen, 9.2 km/s.
    let e = efficiency(&engine(serde_json::json!({
        "name": "Pewee", "mix": "uranium-235", "carries": ["hydrogen"],
        "thrust_n": 111000.0, "exhaust_km_s": 9.2, "energy_from": "fuel"
    })));
    assert_eq!(e.value, None);
}

/// Prints every mix's ideal (cargo test -p sse-nav print_ideals -- --ignored --nocapture).
#[test]
#[ignore]
fn print_ideals() {
    let r = base();
    for id in r.mix_ids() {
        let i = ideal_in(&r, &id).unwrap();
        println!(
            "{id}\t{:?}\t{:.4e}\t{:.4}\t{}",
            i.kind,
            i.j_per_kg,
            i.exhaust_m_s / 1000.0,
            if i.stated { "stated" } else { "worked" }
        );
    }
}
