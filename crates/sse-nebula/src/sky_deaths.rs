//! Y5n3 (sky nebulae design section 3): the light of star deaths seen from
//! afar. Planetary nebulae already carry their light (`planetary_nebula`);
//! a supernova remnant's light is worked out here from its shock, once the
//! gas behind the shock cools and glows (the radiative, snowplough phase).
//!
//! The light is Hβ from the shock models of Dopita and Sutherland (1996),
//! block `sse.nebula.shock_hbeta`, over the front's whole area, and Hα from
//! the case B ratio. The young, adiabatic remnant (free expansion and
//! Sedov-Taylor) is left dark: its Balmer-dominated rims are far fainter
//! (fudge register). Its metal lines ([S II], [O III]) come later with the
//! shock grid.

use super::*;

/// The remnant phase in which the swept gas cools and glows.
pub const RADIATIVE: &str = crate::PHASES[2];

/// The Hβ power of a radiative shock front of `radius_m` moving at
/// `speed_m_s` into hydrogen of `ambient_h_m3`, W.
pub fn shock_hbeta_w(radius_m: f64, speed_m_s: f64, ambient_h_m3: f64) -> Result<f64, String> {
    let per_m2 = sse_physics::run(
        "sse.nebula.shock_hbeta",
        &[speed_m_s.max(0.0), ambient_h_m3.max(0.0)],
    )?[0];
    // The front's whole face.
    let face = 4.0 * m::PI * radius_m * radius_m;
    Ok(per_m2 * face)
}

/// A supernova remnant's lines, from its blast wave: none until it turns
/// radiative.
pub fn remnant_light(d: &Descriptor) -> Result<LightDescription, String> {
    let mut light = LightDescription::new(&d.address);
    let Some(front) = d.shells.first() else {
        return Ok(light);
    };
    if d.phase != RADIATIVE {
        return Ok(light);
    }
    let hb = shock_hbeta_w(front.radius_m, front.speed_m_s, d.ambient_h_m3)?;
    if hb.is_nan() || hb <= 0.0 {
        return Ok(light);
    }
    let cause = "radiative shock (Dopita and Sutherland 1996)";
    light.lines.push(LineEmission {
        line: "ha".into(),
        power_w: hb * HA_OVER_HB,
        cause: cause.into(),
        zone: None,
    });
    light.lines.push(LineEmission {
        line: "hb".into(),
        power_w: hb,
        cause: cause.into(),
        zone: None,
    });
    Ok(light)
}

/// When a remnant turns radiative, s after the explosion: the first age its
/// motion says it is in the snowplough phase (bisection in ln t).
pub fn radiative_from_s(p: &SnrInput) -> Result<f64, String> {
    let blast = Blast::in_force()?;
    let (mut lo, mut hi) = (m::ln(YEAR_S), m::ln(1e9 * YEAR_S));
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if blast.motion(p, m::exp(mid))?.2 == RADIATIVE {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    Ok(m::exp(hi))
}

/// The most line light a remnant can give at `age_s` or later, W as seen
/// by the eye or the camera at their best, and its radius then, m: its
/// radiative glow fades as it slows (Hβ goes as v^2.41 R², about t^-1.1,
/// while its face grows as t^0.6), so the brightest moment from then on, and
/// the brightest per square degree, is the later of that age and the turn
/// to radiative.
pub fn remnant_bound_w(p: &SnrInput, age_s: f64) -> Result<(f64, f64), String> {
    let t = age_s.max(radiative_from_s(p)?);
    let (r, v, phase) = Blast::in_force()?.motion(p, t)?;
    if phase != RADIATIVE {
        return Ok((0.0, r));
    }
    let hb = shock_hbeta_w(r, v, p.ambient_h_m3)?;
    let mut l = LightDescription::new(&p.address);
    for (line, w) in [("ha", hb * HA_OVER_HB), ("hb", hb)] {
        l.lines.push(LineEmission {
            line: line.into(),
            power_w: w,
            cause: String::new(),
            zone: None,
        });
    }
    Ok((sky::lines_bound_w(&l), r))
}

/// The densities a remnant bound ranges over: `n_max` down to `n_min`, a
/// quarter decade apart, both ends included.
pub fn bound_densities(n_min: f64, n_max: f64) -> Vec<f64> {
    if n_max.is_nan() || n_max <= 0.0 {
        return vec![];
    }
    let lo = n_min.clamp(n_max * 1e-8, n_max);
    let steps = (4.0 * m::log10(n_max / lo)).ceil().max(0.0) as i64;
    let mut out: Vec<f64> = (0..steps)
        .map(|i| n_max * m::pow(10.0, -0.25 * i as f64))
        .collect();
    out.push(lo);
    out
}

/// A remnant-like explosion's light bound at `age_s` or later over every
/// density in `densities` (each with its fade age): the brightest it could be
/// in any of that gas where `keep(bound W, radius m)` still lets it be seen,
/// 0 once it has merged, or grown too faint for its size, in all of it.
pub fn remnant_bound_over_w(
    template: &SnrInput,
    densities: &[(f64, f64)],
    age_s: f64,
    keep: impl Fn(f64, f64) -> bool,
) -> Result<f64, String> {
    let mut top: f64 = 0.0;
    for (n, fades_s) in densities {
        if age_s > *fades_s {
            continue;
        }
        let p = SnrInput {
            ambient_h_m3: *n,
            ..template.clone()
        };
        let (w, r) = remnant_bound_w(&p, age_s)?;
        if keep(w, r) {
            top = top.max(w);
        }
    }
    Ok(top)
}

/// Each density with the age its remnant merges into the gas, s.
pub fn with_fades(
    template: &SnrInput,
    densities: &[f64],
    s: &SnrSettings,
) -> Result<Vec<(f64, f64)>, String> {
    densities
        .iter()
        .map(|n| {
            let p = SnrInput {
                ambient_h_m3: *n,
                ..template.clone()
            };
            Ok((*n, remnant_fades_after(&p, s)?))
        })
        .collect()
}
