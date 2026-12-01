//! PL1: the supply side of a magnetosphere's plasma ledger (plasma design,
//! `handover/design/SSE4-magnetospheric-plasma-design.md`, sections 4.1 to
//! 4.4). Gas leaving a moon inside a spinning field is ionised and swept up
//! to the field's spin; a share of it stays as plasma and works its way out
//! as a disc. Each step is one multiplication per moon, once per read.
//!
//! The blocks are formulas in `packs/base-physics/formulas/plasma.json`;
//! these functions are the same sums for the field read, checked against
//! the blocks by test.
//!
//! Two steps are not derived and are cited rows (fudge register): the share
//! of the gas that becomes plasma, and how long the gas lasts, each read
//! against the energy an ion gains when picked up, between the two
//! measured anchors (Io at Jupiter, Enceladus at Saturn). Outside the
//! anchors each holds the nearer anchor's value: two anchors are too thin
//! to extrapolate on.

use sse_core::math as m;

/// Cited by the blocks in `packs/base-physics/formulas/plasma.json`; kept here for the compiled path's docs.
#[allow(dead_code)]
const BD11: &str = "Bagenal, F. and Delamere, P. A. 2011, Flow of mass and energy in the magnetospheres of Jupiter and Saturn, J. Geophys. Res. 116, A05209: at Jupiter a third to a half of Io's gas becomes plasma, at Saturn 17 to 38 per cent of Enceladus's; Jupiter holds 1.5 million tonnes of plasma to 70 thousand of neutral gas, Saturn 83 thousand of plasma to a million of gas; plasma moves outward in one to nine weeks; rotation energy 7.5e18 J at Jupiter, 8e16 J at Saturn (Table 5). doi:10.1029/2010JA016294";
#[allow(dead_code)]
const DEL07: &str = "Delamere, P. A., Bagenal, F., Dols, V. and Ray, L. C. 2007, Saturn's neutral torus versus Jupiter's plasma torus, Geophys. Res. Lett. 34, L09105: new ions are picked up at the field's spin speed less the moon's orbital speed, 57 km/s at Io and 26 km/s at Enceladus; the lower pickup energy at Enceladus leaves electrons too cool to ionise, so Saturn's torus stays mostly neutral. doi:10.1029/2007GL029437";
#[allow(dead_code)]
const DB13: &str = "Delamere, P. A. and Bagenal, F. 2013, Magnetotail structure of the giant magnetospheres: implications of the viscous interaction with the solar wind, J. Geophys. Res. Space Physics 118, 7045: radial transport times of 20 to 60 days in the inner magnetospheres of Jupiter and Saturn. doi:10.1002/2013JA019179";

/// The two measured anchors of the cited rows, by pickup energy (J): Io's
/// gas (mean ion 22 u at 57 km/s, about 370 eV) and Enceladus's (water group
/// 17 u at 26 km/s, about 60 eV). Shares are the middles of the measured
/// ranges (a third to a half; 17 to 38 per cent). Lifetimes are the neutral
/// mass over the supply: 1 Mt over 200 kg/s at Saturn (5.0e6 s, 58 days),
/// 70 kt over 1250 kg/s at Jupiter (5.6e4 s, 0.65 days).
pub const ANCHOR_LOW_EV: f64 = 60.0;
pub const ANCHOR_HIGH_EV: f64 = 370.0;
pub const SHARE_LOW: f64 = 0.27;
pub const SHARE_HIGH: f64 = 0.42;
pub const LIFETIME_LOW_S: f64 = 5.0e6;
pub const LIFETIME_HIGH_S: f64 = 5.6e4;
/// Time plasma takes to work its way outward, s (20 to 60 days typical).
pub const TRANSPORT_S: f64 = 40.0 * sse_core::quantity::consts::DAY;

/// Speed of new ions against the gas they came from, m/s: the field's spin
/// speed at the orbit less the orbital speed there.
pub fn pickup_speed(spin_period_s: f64, orbit_m: f64, gm: f64) -> f64 {
    if spin_period_s <= 0.0 || orbit_m <= 0.0 || gm <= 0.0 {
        return 0.0;
    }
    let corot = 2.0 * m::PI * orbit_m / spin_period_s;
    let kepler = m::sqrt(gm / orbit_m);
    (corot - kepler).abs()
}

/// Energy one ion of `ion_mass_kg` gains when picked up at `speed`, J.
pub fn pickup_energy(ion_mass_kg: f64, speed: f64) -> f64 {
    0.5 * ion_mass_kg * speed * speed
}

/// Linear in the log of energy between two anchors, held flat outside them.
fn between(e: f64, e_lo: f64, y_lo: f64, e_hi: f64, y_hi: f64, log_y: bool) -> f64 {
    if e <= e_lo || e_hi <= e_lo {
        return y_lo;
    }
    if e >= e_hi {
        return y_hi;
    }
    let t = m::ln(e / e_lo) / m::ln(e_hi / e_lo);
    if log_y {
        y_lo * m::exp(t * m::ln(y_hi / y_lo))
    } else {
        y_lo + t * (y_hi - y_lo)
    }
}

/// Share of the gas that becomes plasma, against pickup energy (J).
pub fn ionised_share(e_j: f64, e_lo: f64, s_lo: f64, e_hi: f64, s_hi: f64) -> f64 {
    between(e_j, e_lo, s_lo, e_hi, s_hi, false).clamp(0.0, 1.0)
}

/// How long the gas lasts before it is lost, s, against pickup energy (J).
pub fn gas_lifetime(e_j: f64, e_lo: f64, t_lo: f64, e_hi: f64, t_hi: f64) -> f64 {
    between(e_j, e_lo, t_lo, e_hi, t_hi, true)
}

/// The disc a plasma rate fills: mass, kg, and energy of rotation, J, for
/// plasma corotating at `speed`.
pub fn disc(rate_kg_s: f64, transport_s: f64, speed: f64) -> (f64, f64) {
    let mass = rate_kg_s.max(0.0) * transport_s.max(0.0);
    (mass, 0.5 * mass * speed * speed)
}
