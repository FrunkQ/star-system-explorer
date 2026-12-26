//! What falls at a place, as the ground view draws it (WX1): the drops of
//! the world's own liquid through its own air. A handful of numbers, worked
//! out once for a place and date; every streak, slant and splash is the
//! shader's. Alex, 25 Dec 2026: "rain is not necessarily water - do liquids
//! justice - shortcuts - not full modelling but has it behave as it would".

use serde::Serialize;
use sse_weather::conditions::Conditions;
use sse_weather::place::Now;
use sse_weather::WeatherSettings;

/// What falls here now; lengths in metres, speeds in metres a second.
#[derive(Clone, Debug, Serialize)]
pub(crate) struct Falls {
    /// `rain`, `drizzle` or `snow`.
    pub kind: String,
    pub of: String,
    /// Depth of liquid while it falls, mm an hour.
    pub rate_mm_h: f64,
    /// Width of the drops that carry most of it.
    pub width_m: f64,
    pub largest_m: f64,
    pub fall_m_s: f64,
    /// Falling drops in a cubic metre of air.
    pub count_m3: f64,
    /// Share of a sightline's light they take out each metre.
    pub extinction_m: f64,
    /// Above 1 a drop breaks up where it lands; below, it spreads.
    pub splash: f64,
    pub splash_height_m: f64,
    pub density_kg_m3: f64,
    pub viscosity_pa_s: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refractive_index: Option<f64>,
    /// Lightning while it falls: the day's flashes come in its showers.
    pub flashes_m2_s: f64,
}

fn run(id: &str, x: &[f64]) -> Option<Vec<f64>> {
    sse_physics::run(id, x).ok()
}

/// None where nothing falls, there is no air to fall through, or the sheet
/// has no numbers for the liquid.
pub(crate) fn falls(
    sheet: &sse_reference::Reference,
    s: &WeatherSettings,
    c: &Conditions,
    now: &Now,
) -> Option<Falls> {
    let kind = now.falling.as_str();
    if !matches!(kind, "rain" | "drizzle" | "snow") || now.falling_mm_day <= 0.0 {
        return None;
    }
    let cs = &s.climate;
    let t = now.temperature_k;
    let l = crate::sea::liquid(sheet, cs, &now.falling_of, t)?;
    let air = sse_physics::run(
        "sse.air.ideal_gas_density",
        &[now.pressure_bar * 1e5, c.mean_molar_kg, t],
    )
    .ok()?[0];
    let mu = sse_climate::saltation::viscosity(&cs.saltation, &c.gases, c.mean_molar_kg, t);
    let f = &s.falling;
    let g = c.gravity_m_s2;
    let share = if now.flashes_m2_s > 0.0 {
        f.shower_share
    } else {
        f.wet_share
    };
    let rate_mm_h = now.falling_mm_day / (24.0 * share);
    let rate = rate_mm_h / 3.6e6;
    let largest = run("sse.weather.largest_drop", &[l.rho, air, g, l.sigma])?[0];
    let (width, density) = if kind == "snow" {
        (f.flake_width_m, l.rho * f.flake_fill)
    } else {
        let d = run("sse.weather.rain_drop_width", &[largest, rate])?[0];
        let share = if kind == "drizzle" {
            f.drizzle_share
        } else {
            1.0
        };
        (d * share, l.rho)
    };
    let fall = run("sse.weather.drop_fall", &[width, density, air, g, mu])?[0];
    // A flake holds its own bulk: the same liquid as snow fills more air.
    let bulk = rate * l.rho / density;
    let veil = run("sse.weather.rain_veil", &[bulk, width, fall])?;
    let splash = if kind == "snow" {
        vec![0.0, 0.0]
    } else {
        run(
            "sse.weather.drop_splash",
            &[width, l.rho, fall, l.sigma, l.mu, g],
        )?
    };
    let refractive_index =
        crate::sea::optics(sheet, cs, &now.falling_of)["refractive_index"].as_f64();
    Some(Falls {
        kind: kind.into(),
        of: now.falling_of.clone(),
        rate_mm_h,
        width_m: width,
        largest_m: largest,
        fall_m_s: fall,
        count_m3: veil[1],
        extinction_m: veil[0],
        splash: splash[0],
        splash_height_m: splash[1],
        density_kg_m3: density,
        viscosity_pa_s: l.mu,
        refractive_index,
        flashes_m2_s: now.flashes_m2_s / share,
    })
}
