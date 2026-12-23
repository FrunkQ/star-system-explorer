//! Reaction energetics (track E, stage E0): the free energy a reaction
//! releases under local conditions. The life suite's gradient catalogue (E1)
//! is built on these two blocks.

use sse_core::math as m;
use sse_core::Dimension as D;
use sse_flow::Atom;

/// Molar gas constant, J mol^-1 K^-1: the data sheet row (N_A k_B, exact).
pub const R_GAS: f64 = sse_core::sheet::R_GAS;
/// The temperature standard values are tabulated at, K.
pub const T_REF_K: f64 = 298.15;

/// J mol^-1.
pub const MOLAR_ENERGY: D = D([2, 1, -2, 0, 0, -1, 0]);

/// ln Q from activities and stoichiometric coefficients (negative for
/// reactants, positive for products).
pub fn ln_quotient(terms: &[(f64, f64)]) -> Result<f64, String> {
    let mut s = 0.0;
    for (nu, a) in terms {
        if *a <= 0.0 || !a.is_finite() {
            return Err(format!("activity must be positive, got {a}"));
        }
        s += nu * m::ln(*a);
    }
    Ok(s)
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    vec![]
}
