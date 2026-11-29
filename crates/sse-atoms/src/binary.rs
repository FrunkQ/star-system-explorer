//! BX1: Rust copies of the pair blocks (`sse.orbit.roche_lobe`,
//! `sse.orbit.overflow_rate`, `sse.star.thermal_timescale`), held to them by
//! `pair_blocks_match_their_sums`.

use sse_core::math as m;
use sse_core::quantity::consts::*;

/// Eggleton 1983: Roche lobe radius for mass ratio `q` (this star over its
/// partner) at separation `a`, in a's unit.
pub fn roche_lobe(q: f64, a: f64) -> f64 {
    let q3 = m::cbrt(q);
    let q23 = q3 * q3;
    a * 0.49 * q23 / (0.6 * q23 + m::ln(1.0 + q3))
}

/// Hurley, Tout and Pols 2002 eq. 58: kg/s off a star of `mass_kg` whose
/// radius is `fill` times its lobe's; the rate stops growing above `cap_msun`.
pub fn overflow_rate(mass_kg: f64, fill: f64, cap_msun: f64) -> f64 {
    let msun = sse_core::sheet::M_SUN;
    let mc = (mass_kg / msun).min(cap_msun);
    let over = m::ln(fill.max(1.0));
    3e-6 * mc * mc * over * over * over * msun / JULIAN_YEAR
}

/// Thermal (Kelvin-Helmholtz) timescale, s: `share` G M (M − Mc) / (R L).
pub fn thermal_timescale(mass: f64, core: f64, radius: f64, lum: f64, share: f64) -> f64 {
    share * G * mass * (mass - core).max(0.0) / (radius * lum)
}

/// BX3: Peters 1964: m/s at which a circular orbit of separation `a` shrinks
/// by gravitational waves (negative), masses in kg.
pub fn gw_decay(m1: f64, m2: f64, a: f64, k: f64) -> f64 {
    let c = C;
    let c5 = c * c * c * c * c;
    -k * G * G * G * m1 * m2 * (m1 + m2) / (c5 * a * a * a)
}

/// BX3: Hurley, Tout and Pols 2002 eq. 50 (after Rappaport, Verbunt and Joss
/// 1983): kg m² s⁻² of spin carried off by a magnetised wind (negative), for
/// a star of `mass` with `envelope` of it convective, radius `radius` m,
/// turning at `omega` rad/s.
pub fn magnetic_braking(mass: f64, envelope: f64, radius: f64, omega: f64, k: f64) -> f64 {
    let msun = sse_core::sheet::M_SUN;
    let yr = JULIAN_YEAR;
    let rw = radius / R_SUN * omega * yr;
    -k * (envelope / mass) * rw * rw * rw * msun * R_SUN * R_SUN / (yr * yr)
}

/// BX2: Blaauw 1961, Brandt and Podsiadlowski 1995: the orbit right after one
/// of two bodies loses mass at once and is kicked. `ma` is the two's mass
/// after (kg), `r` the distance between them (m), (`vt`, `vr`) the relative
/// speed across the line between them and along it just before, and the kick
/// is (`kt` along the motion, `kr` outward, `kz` out of the plane), m/s.
/// Returns (new semi-major axis, negative when they come apart, and new
/// eccentricity).
pub fn kick_jump(ma: f64, r: f64, vt: f64, vr: f64, k: [f64; 3]) -> (f64, f64) {
    let ut = vt + k[0];
    let ur = vr + k[1];
    let v2 = ut * ut + ur * ur + k[2] * k[2];
    let inv = 2.0 / r - v2 / (G * ma);
    let h2 = r * r * (ut * ut + k[2] * k[2]);
    (1.0 / inv, m::sqrt((1.0 - h2 * inv / (G * ma)).max(0.0)))
}

/// BX4: a white dwarf of `m` kg and radius `r` m fed `md` kg/s ignites its
/// hydrogen layer when the layer's base pressure reaches `pc` Pa (Fujimoto
/// 1982; Truran and Livio 1986; Townsley and Bildsten 2004,
/// `sse.star.nova_ignition`). Returns (the
/// layer's mass at ignition, kg; the time between novae, s, 0 unfed).
pub fn nova_ignition(m: f64, r: f64, md: f64, pc: f64) -> (f64, f64) {
    let r2 = r * r;
    let dm = 4.0 * m::PI * r2 * r2 * pc / (G * m);
    (dm, if md <= 0.0 { 0.0 } else { dm / md })
}

/// BX4: the Eddington luminosity (W) of a body of mass `m` kg and the feeding
/// rate (kg/s) that gives it at efficiency `eta` (`sse.feed.eddington`).
pub fn eddington(m: f64, eta: f64) -> (f64, f64) {
    let le = 4.0 * m::PI * G * m * sse_core::sheet::M_P * C / sse_core::sheet::SIGMA_T;
    (le, if eta <= 0.0 { 0.0 } else { le / (eta * C * C) })
}

/// BX5: where gas leaving the inner Lagrange point `b1` from the fed star
/// settles into a ring round it (`sse.orbit.circularisation_radius`); `q`
/// is the donor's mass over the fed star's, `a` the separation.
pub fn circularisation_radius(q: f64, a: f64, b1: f64) -> f64 {
    let x = b1 / a;
    a * (1.0 + q.max(0.0)) * x * x * x * x
}

/// BX5: the light (W) where a stream carrying `md` kg/s strikes at `v` m/s
/// (`sse.feed.hot_spot`).
pub fn hot_spot(md: f64, v: f64) -> f64 {
    0.5 * md.max(0.0) * v * v
}

/// BX4: a nova's peak absolute magnitude, its decline time (s, three
/// magnitudes) and its peak luminosity (W) from its white dwarf's mass `m`
/// kg (Livio 1992, `sse.star.nova_peak`). `p` holds the block's models in
/// order (a, b, t0 days, L0 W, Mch solar masses).
pub fn nova_peak(m: f64, p: [f64; 5]) -> (f64, f64, f64) {
    let [a, b, t0, l0, mch] = p;
    let mm = m / sse_core::sheet::M_SUN;
    let x = mm / mch;
    let mb = a + b * m::log10(mm);
    let t3 = t0
        * DAY
        * m::pow(mm, -0.5)
        * m::pow((m::pow(x, -2.0 / 3.0) - m::pow(x, 2.0 / 3.0)).max(0.0), 1.5);
    (mb, t3, l0 * m::pow(10.0, -0.4 * mb))
}

/// BX4: the nova blocks' models as shipped (`sse.star.nova_peak`).
pub const NOVA_PEAK: [f64; 5] = [-8.3, -10.0, 51.3, 3.0128e28, 1.4];
/// BX4: the ignition pressure as shipped (`sse.star.nova_ignition`), Pa.
pub const NOVA_IGNITION_PA: f64 = 2e18;

/// BX4: what a white dwarf of `m` kg keeps of gas given at `md` kg/s, and how
/// it burns it (0 novae, 1 steady, 2 with a wind; Hachisu, Kato and Nomoto
/// 1996; Nomoto et al. 2007, `sse.star.white_dwarf_burning`). `p` holds the
/// block's models (k, m0, s).
pub fn white_dwarf_burning(m: f64, md: f64, p: [f64; 3]) -> (f64, u8) {
    let [k, m0, s] = p;
    let msun = sse_core::sheet::M_SUN;
    let up = k * (m / msun - m0).max(0.0) * msun / sse_core::sheet::YR_JULIAN;
    let lo = s * up;
    if md <= lo {
        (0.0, 0)
    } else if md <= up {
        (1.0, 1)
    } else {
        (up / md, 2)
    }
}

/// BX4: the burning block's models as shipped.
pub const WHITE_DWARF_BURNING: [f64; 3] = [7.5e-7, 0.4, 0.5];
