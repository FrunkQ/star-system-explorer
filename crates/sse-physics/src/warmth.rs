//! A world's temperature from its light, run through the blocks in force
//! (BE6, the first of the ten headline relations).
//!
//! There is one writing of how warm a world is: the block
//! `sse.climate.equilibrium_temperature` (T = (f S (1 − A) / σ)^¼, its
//! redistribution `f` a setting). A world's own heat goes on top of it
//! through `sse.light.effective_temperature` (T⁴ = T_eq⁴ + q / σ). Compiled
//! code asks these two and holds no copy, so a GM's edit to either (a new
//! working, a table, a factor, a setting) reaches every place a world's
//! temperature is worked out: the surface, the climate, the weather,
//! adoption of catalogued worlds and the small bodies.
//!
//! Outside a kernel call the shipped blocks answer, as [`crate::run`] does.

use sse_core::math as m;

/// How warm a bare world is, K, in `flux_w_m2` of starlight with Bond
/// albedo `albedo`: the block `sse.climate.equilibrium_temperature` in force. A flux below zero or not a
/// number is no starlight. An albedo outside 0 to 1 is held to it.
pub fn bare_k(flux_w_m2: f64, albedo: f64) -> f64 {
    if flux_w_m2.is_nan() || flux_w_m2 < 0.0 {
        return 0.0;
    }
    let a = if albedo.is_finite() {
        albedo.clamp(0.0, 1.0)
    } else {
        0.0
    };
    first(crate::run(
        "sse.climate.equilibrium_temperature",
        &[flux_w_m2, a],
    ))
    .unwrap_or(0.0)
}

/// How warm a world glows, K: its bare temperature ([`bare_k`]) with its own
/// heat `internal_w_m2` welling up from inside, through the block `sse.light.effective_temperature`.
pub fn glow_k(flux_w_m2: f64, albedo: f64, internal_w_m2: f64) -> f64 {
    glow_over_k(bare_k(flux_w_m2, albedo), internal_w_m2)
}

/// A bare temperature `bare_k` warmed by a world's own heat, K (the block
/// `sse.light.effective_temperature`); the bare temperature itself when the block cannot say.
pub fn glow_over_k(bare_k: f64, internal_w_m2: f64) -> f64 {
    first(crate::run(
        "sse.light.effective_temperature",
        &[bare_k.max(0.0), internal_w_m2.max(0.0)],
    ))
    .unwrap_or(bare_k)
}

/// BE6b: the infrared optical depth of an air of `pressure_pa` at the
/// ground (block `sse.climate.infrared_optical_depth`); 0 for no air.
pub fn optical_depth(pressure_pa: f64) -> f64 {
    if pressure_pa.is_nan() || pressure_pa <= 0.0 {
        return 0.0;
    }
    first(crate::run(
        "sse.climate.infrared_optical_depth",
        &[pressure_pa],
    ))
    .unwrap_or(0.0)
    .max(0.0)
}

/// BE6b: how warm the ground is, K, under an air of infrared optical depth
/// `tau` over a bare temperature `bare_k` (block
/// `sse.climate.grey_surface_temperature`); the bare temperature when the
/// block cannot say.
pub fn grey_k(bare_k: f64, tau: f64) -> f64 {
    if bare_k.is_nan() || bare_k <= 0.0 {
        return 0.0;
    }
    first(crate::run(
        "sse.climate.grey_surface_temperature",
        &[bare_k, tau.max(0.0)],
    ))
    .unwrap_or(bare_k)
}

/// BE6b: how warm the ground is, K, under an air of `pressure_pa` over a
/// bare temperature `bare_k`: the two blocks above.
pub fn under_air_k(bare_k: f64, pressure_pa: f64) -> f64 {
    grey_k(bare_k, optical_depth(pressure_pa))
}

/// BE6b: how much warmer than bare the ground is under an air of optical
/// depth `tau`, T_s / T_eq (the grey block run on 1 K), for asking it
/// backwards.
pub fn grey_factor(tau: f64) -> f64 {
    grey_k(1.0, tau)
}

/// The infrared optical depth that keeps the ground at `ground_k` over a bare
/// temperature `bare_k`: [`grey_k`] asked backwards ([`rising_to`]). 0 for a
/// ground no warmer than bare; None past any air's depth.
pub fn depth_for_k(bare_k: f64, ground_k: f64) -> Option<f64> {
    const THINNEST: f64 = 1e-9;
    const THICKEST: f64 = 1e9;
    if ground_k <= grey_k(bare_k, THINNEST) {
        return Some(0.0);
    }
    rising_to(ground_k, THINNEST, THICKEST, |tau| grey_k(bare_k, tau))
}

/// The spreading law in force: the block `sse.climate.insolation`
/// (S = L / 4πd²), handed to the light door. None when it cannot say.
pub fn law_in_force(l_w: f64, d_m: f64) -> Option<f64> {
    first(crate::run("sse.climate.insolation", &[l_w, d_m]))
}

/// Light arriving from stars of luminosity `l_w` (W) at `d_m` (m), W/m²,
/// through the light door (LD1) with the law in force.
pub fn starlight_w_m2(stars: &[(f64, f64)]) -> f64 {
    let sources: Vec<_> = stars
        .iter()
        .filter(|(l, d)| *l > 0.0 && *d > 0.0)
        .map(|&(l, d)| sse_light_door::Source::new(l, d))
        .collect();
    if sources.is_empty() {
        return 0.0;
    }
    sse_light_door::Door::open().whole_w_m2(&sources, &law_in_force)
}

/// The Sun's luminosity in force, W (the shipped sheet's outside a call).
pub fn l_sun_w() -> f64 {
    crate::constant_or_shipped("L_sun").expect("the data sheet's L_sun")
}

/// The astronomical unit in force, m (the shipped sheet's outside a call).
pub fn au_m() -> f64 {
    crate::constant_or_shipped("au").expect("the data sheet's au")
}

/// How warm a bare world is, K, `d_m` from one star of `l_w`: the light door
/// and [`bare_k`].
pub fn bare_at_k(l_w: f64, d_m: f64, albedo: f64) -> f64 {
    bare_k(starlight_w_m2(&[(l_w, d_m)]), albedo)
}

/// How far from one star of `l_w` (W) a bare world of Bond albedo `albedo`
/// is `t_k` warm, m: [`bare_at_k`] asked backwards ([`falling_to`]), so an
/// edited block moves the answer too. Held between 10⁻⁶ au and 10⁶ au: a
/// target warmer than anywhere in that range gives its inner end, a colder
/// one its outer end.
pub fn distance_for_k(t_k: f64, l_w: f64, albedo: f64) -> f64 {
    let au = au_m();
    let (lo, hi) = (1e-6 * au, 1e6 * au);
    let f = |d: f64| bare_at_k(l_w, d, albedo);
    if t_k.is_nan() {
        return hi;
    }
    if t_k >= f(lo) {
        return lo;
    }
    if t_k <= f(hi) {
        return hi;
    }
    falling_to(t_k, lo, hi, f).unwrap_or(hi)
}

/// Where a rising answer `f(x)` reaches `target`, for `x` between `lo` and
/// `hi` (both above zero), halving in log space: how compiled code asks a
/// block chain backwards ("how far out is a world this warm?") without a
/// second, inverted writing of it. `None` when the target lies outside what
/// `f` gives across the range. Deterministic: a fixed number of halvings.
pub fn rising_to(target: f64, lo: f64, hi: f64, f: impl Fn(f64) -> f64) -> Option<f64> {
    falling_to(-target, lo, hi, |x| -f(x))
}

/// Where a falling answer `f(x)` reaches `target` (see [`rising_to`]).
pub fn falling_to(target: f64, lo: f64, hi: f64, f: impl Fn(f64) -> f64) -> Option<f64> {
    if !(lo > 0.0 && hi > lo && target.is_finite()) {
        return None;
    }
    let (mut a, mut b) = (m::ln(lo), m::ln(hi));
    let (fa, fb) = (f(lo), f(hi));
    if !(fa >= target && target >= fb) {
        return None;
    }
    for _ in 0..100 {
        let mid = 0.5 * (a + b);
        if f(m::exp(mid)) > target {
            a = mid;
        } else {
            b = mid;
        }
    }
    Some(m::exp(0.5 * (a + b)))
}

fn first(ran: Result<Vec<f64>, String>) -> Option<f64> {
    ran.ok()?
        .first()
        .copied()
        .filter(|t| t.is_finite() && *t >= 0.0)
}
