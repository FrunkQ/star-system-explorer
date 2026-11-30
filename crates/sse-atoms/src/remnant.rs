//! B3a: the few data sheet rows the white dwarf reader needs (atomic
//! weights, a CI chondrite's make-up), read here so callers do not reach the
//! sheet themselves. Its physics is in formula blocks only
//! (`packs/base-physics/formulas/remnant.json`), run through the physics in
//! force; there are no Rust copies.

use sse_core::sheet;

/// The surface gases a white dwarf can show, with their atomic weights.
pub fn gas_weight(gas: &str) -> Option<f64> {
    Some(match gas {
        "h" => sheet::atomic_weight::H,
        "he" => sheet::atomic_weight::HE,
        _ => return None,
    })
}

/// Mass (kg) of one atom of atomic weight `a`.
pub fn particle_mass(a: f64) -> f64 {
    a * sheet::M_U
}

/// The elements a white dwarf's rubble brings, each with its share by mass
/// in a CI chondrite (the sheet's `ci_mass_fraction`) and its atomic weight.
/// The rubble is taken as CI chondrite until belts carry their own make-up.
pub fn debris_elements() -> [(&'static str, f64, f64); 7] {
    use sheet::atomic_weight as a;
    use sheet::element_ci_mass_fraction as ci;
    [
        ("c", ci::C, a::C),
        ("o", ci::O, a::O),
        ("na", ci::NA, a::NA),
        ("mg", ci::MG, a::MG),
        ("si", ci::SI, a::SI),
        ("ca", ci::CA, a::CA),
        ("fe", ci::FE, a::FE),
    ]
}

/// The carbon's atomic weight (for dredged carbon's share by mass).
pub const CARBON_WEIGHT: f64 = sheet::atomic_weight::C;

#[cfg(test)]
#[path = "remnant_tests.rs"]
mod tests;
