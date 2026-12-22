//! Air optics (track O, for the renderer's sky and the spectrum chart): how
//! strongly a planet's air scatters light by wavelength (Rayleigh), how
//! thick it is, and its optical depth. Gas data (refractivity and King
//! factor per gas) is pack data in `base-light`; the physics is the
//! `sse.air` blocks. These are the constants they are fed with.

/// Boltzmann constant, J/K.
pub const K_B: f64 = sse_core::sheet::K_B;
/// Atomic mass unit, kg.
pub const AMU: f64 = sse_core::sheet::M_U;
/// Number density at which dry-air refractivity (Peck and Reeder) is given: 288.15 K, 101325 Pa, m⁻³.
pub const N_S_288: f64 = 2.546_899e25;
/// Loschmidt's number, 273.15 K and 101325 Pa, m⁻³: p₀ / (k_B T₀) from the sheet.
pub const N_LOSCHMIDT: f64 = sse_core::sheet::ATM / (sse_core::sheet::K_B * sse_core::sheet::T0C);
