//! `star_zones` (world histories design 2E): the lines round one star that the
//! system edit screen draws as ticks on its strip, worked out from the star's
//! present light.
//!
//! - **Condensation lines.** Formation's own condensation temperatures
//!   (`sse_formation::disc::LINES`: rock, soot, water, CO2, CO), each placed
//!   where a bare grain in the star's present light would sit at that
//!   temperature: the light at a distance through the light door (LD1) with
//!   the spreading law in force (`sse.climate.insolation`), and the grain's
//!   temperature from `sse.climate.equilibrium_temperature` with no
//!   reflection. No second copy of either sum: each distance is a fixed
//!   bisection on the two blocks in force, so an edited block moves the lines.
//! - **The liquid-water zone.** Kopparapu et al. 2014's runaway greenhouse
//!   (inner edge, an Earth-mass world) and maximum greenhouse (outer edge)
//!   fluxes, each a quartic in the star's temperature. The coefficients are
//!   pack data (`provides.other.water_zone`, base climate pack), so a pack can
//!   replace them; the distance is again a bisection through the door.
//!
//! Formation's lines are where things froze in the disc, which was hotter;
//! these are where they would freeze in the star's light today, as SSE3's
//! "today" circles were.

use serde::Deserialize;
use sse_core::math as m;
use sse_core::quantity::consts::{AU, L_SUN};

/// One edge of the liquid-water zone: S_eff = s_sun + a T + b T^2 + c T^3 + d T^4
/// in Earth's insolation, T = teff - t_origin.
#[derive(Clone, Debug, Deserialize)]
pub struct Edge {
    pub name: String,
    pub s_sun: f64,
    pub coefficients: [f64; 4],
}

/// `provides.other.water_zone`.
#[derive(Clone, Debug, Deserialize)]
pub struct WaterZone {
    /// The temperatures the fits cover, K; a star outside is read at the
    /// nearer end and said so.
    pub teff_k: [f64; 2],
    /// The fits' own origin, K (Kopparapu et al.'s 5780 K).
    pub t_origin: f64,
    pub inner: Edge,
    pub outer: Edge,
    pub references: Vec<serde_json::Value>,
}

/// The last pack in the stack that provides `water_zone`.
pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Option<serde_json::Value> {
    stack
        .iter()
        .rev()
        .find_map(|p| p.provides.other.get("water_zone"))
        .and_then(|v| serde_json::to_value(v).ok())
}

/// The stack's settings; none when no stacked pack provides them.
pub fn settings(from_stack: Option<&serde_json::Value>) -> Result<Option<WaterZone>, String> {
    let Some(v) = from_stack else {
        return Ok(None);
    };
    let s: WaterZone = serde_json::from_value(v.clone()).map_err(|e| format!("water_zone: {e}"))?;
    if !(s.teff_k[0] > 0.0 && s.teff_k[1] > s.teff_k[0]) {
        return Err("water_zone: teff_k must be a rising pair of temperatures".into());
    }
    Ok(Some(s))
}

fn run(id: &str, inputs: &[f64]) -> Result<f64, String> {
    sse_physics::run(id, inputs)?
        .first()
        .copied()
        .ok_or_else(|| format!("{id} gave nothing"))
}

/// Starlight at `d_m` from a star of `l_w`, through the light door with the
/// law in force.
fn light(l_w: f64, d_m: f64) -> f64 {
    sse_light_door::Door::open().whole_w_m2(
        &[sse_light_door::Source::new(l_w, d_m)],
        &sse_surface::starlight::law_in_force,
    )
}

/// The distance, au, where `f(d)` (falling with distance) comes down to
/// `target`: a fixed number of halvings of the log distance between 1e-5 and
/// 1e7 au, so every device gives the same answer.
fn where_falls(target: f64, f: impl Fn(f64) -> Result<f64, String>) -> Result<f64, String> {
    let (mut lo, mut hi) = (-5.0_f64, 7.0_f64);
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if f(m::pow(10.0, mid) * AU)? > target {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Ok(m::pow(10.0, 0.5 * (lo + hi)))
}

fn seff(e: &Edge, t: f64) -> f64 {
    let [a, b, c, d] = e.coefficients;
    e.s_sun + t * (a + t * (b + t * (c + t * d)))
}

/// The answer to `star_zones`.
pub fn star_zones(
    l_w: f64,
    teff_k: f64,
    s: Option<&WaterZone>,
) -> Result<serde_json::Value, String> {
    if !(l_w > 0.0 && l_w.is_finite()) {
        return Err("luminosity_w must be above zero".into());
    }
    if !(teff_k > 0.0 && teff_k.is_finite()) {
        return Err("teff_k must be above zero".into());
    }
    let mut lines = Vec::new();
    for (key, name, temp, _) in sse_formation::disc::LINES {
        let au = where_falls(temp, |d| {
            run("sse.climate.equilibrium_temperature", &[light(l_w, d), 0.0])
        })?;
        lines.push(serde_json::json!({"key": key, "name": name, "temperature_k": temp, "au": au}));
    }
    // Earth's insolation, through the same door: the Sun's light at 1 au.
    let mut notes = vec![
        "Condensation lines: where a bare grain in the star's light today would sit at formation's condensation temperatures (no reflection, heat shared round the grain).".to_string(),
    ];
    let (water_zone, references) = match s {
        None => {
            notes.push("No pack in the stack gives the liquid-water zone's fits (provides.other.water_zone, the base climate pack), so it is not drawn.".into());
            (serde_json::Value::Null, serde_json::json!([]))
        }
        Some(s) => {
            // Earth's insolation, through the same door: the Sun's light at 1 au. The sheet's
            // L_sun when a stack is loaded; the IAU nominal value otherwise.
            let l_sun = sse_physics::constant("L_sun").unwrap_or(L_SUN);
            let s_earth = light(l_sun, AU);
            let fitted = teff_k.clamp(s.teff_k[0], s.teff_k[1]);
            let t = fitted - s.t_origin;
            let edge = |e: &Edge| -> Result<serde_json::Value, String> {
                let rel = seff(e, t);
                if rel.is_nan() || rel <= 0.0 {
                    return Err(format!("the {} fit gives no flux at {fitted} K", e.name));
                }
                let au = where_falls(rel * s_earth, |d| Ok(light(l_w, d)))?;
                Ok(serde_json::json!({"name": e.name, "earth_flux": rel, "au": au}))
            };
            let (inner, outer) = (edge(&s.inner)?, edge(&s.outer)?);
            let outside = teff_k < s.teff_k[0] || teff_k > s.teff_k[1];
            if outside {
                notes.push(format!(
                    "The liquid-water zone's fits cover stars of {} to {} K; this star ({} K) is read as one of {} K.",
                    s.teff_k[0], s.teff_k[1], teff_k.round(), fitted
                ));
            }
            (
                serde_json::json!({
                    "inner_au": inner["au"],
                    "outer_au": outer["au"],
                    "inner": inner,
                    "outer": outer,
                    "teff_fitted": fitted,
                    "outside_fits": outside,
                }),
                serde_json::Value::Array(s.references.clone()),
            )
        }
    };
    Ok(serde_json::json!({
        "lines": lines,
        "water_zone": water_zone,
        "notes": notes,
        "references": references,
    }))
}
