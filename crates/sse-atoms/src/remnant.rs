//! B3a: Rust copies of the white dwarf surface blocks
//! (`packs/base-physics/formulas/remnant.json`), held to them by
//! `remnant_blocks_match_their_sums`, and the few data sheet rows the white
//! dwarf reader needs (atomic weights, a CI chondrite's make-up), read here
//! so callers do not reach the sheet themselves.

use sse_core::math as m;
use sse_core::sheet;

/// `sse.remnant.hydrogen_layer` as shipped: (q0, m0, s).
pub const HYDROGEN_LAYER: [f64; 3] = [-4.0, 0.6, -3.0];
/// `sse.remnant.debris_supply` as shipped: (f, ts in s).
pub const DEBRIS_SUPPLY: [f64; 2] = [0.01, 3.15576e16];
/// `sse.remnant.carbon_dredge` as shipped: (c0, c1 per K, Th in K).
pub const CARBON_DREDGE: [f64; 3] = [-10.0, 4.5e-4, 12000.0];

fn ten_to(x: f64) -> f64 {
    m::exp(m::ln(10.0) * x)
}

/// The most hydrogen (kg) a white dwarf of `mass` kg keeps on top
/// (`sse.remnant.hydrogen_layer`; Renedo et al. 2010).
pub fn hydrogen_layer(mass: f64, p: [f64; 3]) -> f64 {
    let [q0, m0, s] = p;
    mass * ten_to(q0 + s * (mass / sheet::M_SUN - m0))
}

/// Pressure (Pa) and density (kg/m3) where the light leaves, at optical depth
/// 2/3 of a grey atmosphere (`sse.remnant.photosphere`).
pub fn photosphere(g: f64, kappa: f64, t: f64, mp: f64) -> (f64, f64) {
    let p = 2.0 * g / (3.0 * kappa);
    (p, p * mp / (sheet::K_B * t))
}

/// Rubble (kg/s) reaching a white dwarf `t` s after its belt of `belt` kg
/// began to be scattered inward (`sse.remnant.debris_supply`).
pub fn debris_supply(belt: f64, t: f64, p: [f64; 2]) -> f64 {
    let [f, ts] = p;
    if t < 0.0 {
        0.0
    } else {
        f * belt / ts * m::exp(-t / ts)
    }
}

/// Steady share by mass of an element arriving at `md` kg/s that sinks out
/// of a mixed layer of `mc` kg in `tau` s (`sse.remnant.settled_trace`;
/// Koester 2009).
pub fn settled_trace(md: f64, tau: f64, mc: f64) -> f64 {
    (md * tau / mc).min(1.0)
}

/// Carbon atoms per helium atom dredged to a helium surface at `t` K
/// (`sse.remnant.carbon_dredge`; Pelletier et al. 1986, Dufour et al. 2005).
pub fn carbon_dredge(t: f64, p: [f64; 3]) -> f64 {
    let [c0, c1, th] = p;
    if t > th {
        0.0
    } else {
        ten_to(c0 + c1 * t)
    }
}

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
