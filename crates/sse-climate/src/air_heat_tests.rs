//! VC1: gases' heat capacities off the master data sheet, and the dry adiabat.
use crate::air_heat::*;
use crate::*;

const R: f64 = sse_core::sheet::R_GAS;

#[test]
fn the_sheet_gives_each_gas_its_heat_capacity() {
    let cs = base_settings();
    // Carbon dioxide from JANAF C-095: 49.564 at 700 K, 51.434 at 800 K.
    let co2 = &cs.gas_cp["co2"];
    let want = 49.564 + (51.434 - 49.564) * 0.37;
    assert!((co2.at(737.0) - want).abs() < 1e-9, "{}", co2.at(737.0));
    // Ends held: no running away outside the table.
    assert_eq!(co2.at(50.0), co2.at(100.0));
    assert_eq!(co2.at(5000.0), co2.at(1000.0));
    // A two-atom gas at room temperature is 7/2 R within half a per cent (JANAF N2).
    assert!((cs.gas_cp["n2"].at(288.0) / (3.5 * R) - 1.0).abs() < 0.005);
    // A one-atom gas is 5/2 R exactly, with no table.
    for g in ["ar", "he", "ne"] {
        assert_eq!(cs.gas_cp[g], GasCp::Fixed(2.5 * R), "{g}");
    }
    // Sulphuric acid's gas has its own table (JANAF H-076).
    assert!(matches!(cs.gas_cp["h2so4"], GasCp::Table(_)));
}

#[test]
fn a_gas_without_a_table_takes_its_rigid_value() {
    assert_eq!(GasCp::rigid(1), GasCp::Fixed(2.5 * R));
    assert_eq!(GasCp::rigid(2), GasCp::Fixed(3.5 * R));
    assert_eq!(GasCp::rigid(5), GasCp::Fixed(4.0 * R));
}

#[test]
fn sulphuric_acid_condenses_from_the_sheet() {
    let cs = base_settings();
    let acid = cs
        .substances
        .iter()
        .find(|s| s.gas == "h2so4")
        .expect("sulphuric acid is a volatile");
    assert_eq!(acid.name, "sulphuric acid");
    // From JANAF: about 0.04 Pa over the liquid at 298.15 K, near 100 Pa at 400 K.
    let p298 = ebm::p_sat(acid, 298.15);
    assert!((0.03..0.05).contains(&p298), "{p298}");
    let p400 = ebm::p_sat(acid, 400.0);
    assert!((80.0..160.0).contains(&p400), "{p400}");
}
