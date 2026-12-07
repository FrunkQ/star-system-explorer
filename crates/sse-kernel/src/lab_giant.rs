//! `lab_giants` (SSE3 parity P4, row A7, package 8 of the next-builder list): the giant lab's worlds. Each is a giant
//! made from dials alone (its gas mix, its temperature at a depth, or its age) on a base giant from the weather's own
//! worlds (Jupiter by default), returned as the weather conditions the `weather` op takes. Nothing is drawn or kept
//! here, and nothing in the universe moves: a view asks `weather` with each cell's conditions and draws it with the
//! same True door every giant uses, so which decks form, how high and how thick, and what colour the planet ends up,
//! are the weather's and the light's own answers. If a row looks wrong, the physics is wrong.
//!
//! What a dial sets, and how:
//! - `gases`: the mix by volume (made to sum to one); the mean molar mass from the sheet's molar masses.
//! - `t_k` at `at_bar` (default 1 bar): the temperature at that depth, carried to the 1 bar level the weather reads
//!   along the dry adiabat of the mix, T₁ = T (1 bar / p)^κ (the weather's own κ). The starlight is then whatever
//!   gives that temperature with the base's own heat, through `sse.light.effective_temperature` (SSE4's grown giants
//!   take their 1 bar temperature from the same energy balance).
//! - `own_heat_w_m2`: its own heat in place of the base's (an ice giant's is a tenth of Jupiter's or less).
//! - `age_myr`: the base's own heat scaled by the cooling law's ratio, L(age) / L(base age) (Burrows et al. 2001
//!   eq. 3, `sse_formation::body::cooling_luminosity`), so its measured heat today is kept and only the age moves it.
//!   With no `t_k`, its 1 bar temperature moves with its emission temperature, the shape of its air held (fudge
//!   `lab-age-profile`).

use crate::err;
use crate::protocol::Response;
use sse_core::math as m;
use sse_weather::Conditions;
use std::collections::BTreeMap;

type Out = Result<Response, Response>;

/// One cell of a sweep row, as asked.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Cell {
    label: String,
    gases: BTreeMap<String, f64>,
    #[serde(default)]
    t_k: Option<f64>,
    #[serde(default)]
    at_bar: Option<f64>,
    #[serde(default)]
    age_myr: Option<f64>,
    #[serde(default)]
    own_heat_w_m2: Option<f64>,
    /// TC1: its own factors on the colourants its air makes (the Air box's `atmosphere.colourant.<id>`).
    #[serde(default)]
    colourants: Option<BTreeMap<String, f64>>,
    /// TC1: its star's metals, [Fe/H]: the gases are then the base's mass of grown giant's own air round such a
    /// star (the climate's protosolar mix scaled by `sse.atmosphere.giant_enrichment`), in place of `gases`.
    #[serde(default)]
    star_feh: Option<f64>,
}

/// Starlight that gives the effective temperature `t` with own heat `internal` and Bond albedo `albedo`, W/m², found
/// by halving on the energy balance block itself (so an edited block moves it too). None when the own heat alone
/// already keeps the world warmer than `t`.
fn flux_for(t: f64, albedo: f64, internal: f64) -> Result<Option<f64>, String> {
    let teff = |f: f64| -> Result<f64, String> {
        sse_physics::run("sse.light.effective_temperature", &[f, albedo, internal]).map(|v| v[0])
    };
    if teff(0.0)? >= t {
        return Ok(None);
    }
    let mut hi = 1.0;
    while teff(hi)? < t {
        hi *= 2.0;
        if hi > 1e12 {
            return Err(format!("no starlight gives {t} K"));
        }
    }
    let mut lo = 0.0;
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if teff(mid)? < t {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Ok(Some(0.5 * (lo + hi)))
}

fn one(
    base: &Conditions,
    base_age_myr: Option<f64>,
    gs: &sse_weather::giants::GiantSettings,
    n: usize,
    v: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let mut cell: Cell = serde_json::from_value(v).map_err(|e| format!("not a lab cell: {e}"))?;
    let mut said = vec![];
    if let Some(feh) = cell.star_feh {
        if !feh.is_finite() {
            return Err(format!("a star's metals must be a number, got {feh}"));
        }
        // The protosolar mix in force (the stack's climate pack), as the climate's own giants read it.
        // Else the climate the weather op draws on (its shipped rules), as the giants' settings below fall back.
        let (protosolar, source): (BTreeMap<String, f64>, String) =
            match sse_physics::settings("climate") {
                Some(v) => {
                    let climate = serde_json::to_value(v).unwrap_or_default();
                    let mix = serde_json::from_value(climate["defaults"]["giant_gases"].clone())
                        .map_err(|e| format!("the climate pack's giant_gases: {e}"))?;
                    let source = climate["defaults"]["giant_gases_source"]
                        .as_str()
                        .unwrap_or("the climate pack")
                        .to_string();
                    (mix, source)
                }
                None => {
                    let d = crate::weather::kept_rule_block()
                        .settings
                        .climate
                        .defaults
                        .clone();
                    (d.giant_gases, d.giant_gases_source)
                }
            };
        let g_si = sse_physics::constant_or_shipped("G").ok_or("the data sheet has no G")?;
        let mass_kg = base.gravity_m_s2 * base.radius_m * base.radius_m / g_si;
        let z = sse_formation::hurley::Z_SUN * m::pow(10.0, feh);
        let (mix, why) =
            sse_surface::climate::giant_air_of(&protosolar, &source, mass_kg, Some(z), None);
        cell.gases = mix;
        said.push(format!("Its air is {why}."));
    }
    let total: f64 = cell
        .gases
        .values()
        .filter(|x| x.is_finite() && **x > 0.0)
        .sum();
    if total.is_nan() || total <= 0.0 {
        return Err("a lab giant needs a gas mix with something in it".into());
    }
    let gases: BTreeMap<String, f64> = cell
        .gases
        .iter()
        .filter(|(_, x)| x.is_finite() && **x > 0.0)
        .map(|(g, x)| (g.to_lowercase(), x / total))
        .collect();
    let mut c = base.clone();
    c.label = cell.label.clone();
    c.address = format!("{}/lab:{n}", base.address)
        .parse()
        .unwrap_or_else(|_| base.address.clone());
    c.gases = gases;
    c.mean_molar_kg = crate::atmos::mean_molar_mass(&c.gases);
    c.colourants = cell.colourants.clone().unwrap_or_default();
    // Its own heat: the base's, or moved by age along the cooling law.
    if let Some(h) = cell.own_heat_w_m2 {
        if h.is_nan() || h < 0.0 {
            return Err(format!("own heat must be zero or more, got {h} W/m²"));
        }
        c.internal_flux_w_m2 = h;
        said.push(format!("Its own heat is {h:.3} W/m², as asked."));
    }
    if let Some(age) = cell.age_myr {
        let Some(base_age) = base_age_myr.filter(|a| *a > 0.0) else {
            return Err("an age needs the base giant's own age (`base_age_myr`)".into());
        };
        if age.is_nan() || age <= 0.0 {
            return Err(format!("an age must be more than zero, got {age} Myr"));
        }
        // The law's mass term cancels in the ratio, so only the ages matter.
        let ratio = sse_formation::body::cooling_luminosity(1.0, age)
            / sse_formation::body::cooling_luminosity(1.0, base_age);
        c.internal_flux_w_m2 = base.internal_flux_w_m2 * ratio;
        said.push(format!(
            "Its own heat is {:.3} W/m²: {}'s {:.3} W/m² at {:.0} Myr, scaled by the cooling law to {:.0} Myr (Burrows et al. 2001).",
            c.internal_flux_w_m2, base.label, base.internal_flux_w_m2, base_age, age
        ));
    }
    let teff = |f: f64, internal: f64| -> Result<f64, String> {
        sse_physics::run("sse.light.effective_temperature", &[f, c.albedo, internal]).map(|v| v[0])
    };
    match cell.t_k {
        Some(t) => {
            if t.is_nan() || t <= 0.0 {
                return Err(format!("a temperature must be more than zero, got {t} K"));
            }
            let p = cell.at_bar.unwrap_or(1.0);
            if p.is_nan() || p <= 0.0 {
                return Err(format!("a depth must be more than zero, got {p} bar"));
            }
            let kappa = sse_weather::giants::kappa(&c);
            c.t_surface_k = t * m::pow(1.0 / p, kappa);
            if (p - 1.0).abs() > 1e-9 {
                said.push(format!(
                    "{t:.0} K at {p} bar is {:.0} K at the 1 bar level the weather reads, along its dry adiabat (κ {kappa:.3}).",
                    c.t_surface_k
                ));
            }
            match flux_for(c.t_surface_k, c.albedo, c.internal_flux_w_m2)? {
                Some(f) => {
                    c.flux_w_m2 = f;
                    said.push(format!(
                        "Its starlight is {f:.2} W/m², what gives {:.0} K with its own heat.",
                        c.t_surface_k
                    ));
                }
                None => {
                    c.flux_w_m2 = 0.0;
                    said.push(format!(
                        "Its own heat alone keeps it at {:.0} K or more, so it gets no starlight.",
                        teff(0.0, c.internal_flux_w_m2)?
                    ));
                }
            }
        }
        None if cell.age_myr.is_some() => {
            let then = teff(c.flux_w_m2, c.internal_flux_w_m2)?;
            let now = teff(base.flux_w_m2, base.internal_flux_w_m2)?;
            if now > 0.0 {
                c.t_surface_k = base.t_surface_k * then / now;
            }
            said.push(format!(
                "Its emission temperature is {then:.0} K against {now:.0} K today, so its 1 bar level is {:.0} K, the shape of its air held (fudge lab-age-profile).",
                c.t_surface_k
            ));
        }
        None => {}
    }
    let laid = sse_weather::giants::layout(gs, &c);
    let decks = laid.decks;
    if decks.is_empty() {
        said.push("Nothing in its air condenses, so it has no cloud deck.".into());
    }
    let teff_k = teff(c.flux_w_m2, c.internal_flux_w_m2)?;
    Ok(serde_json::json!({
        "label": cell.label,
        "conditions": serde_json::to_value(&c).map_err(|e| e.to_string())?,
        "t_k": c.t_surface_k,
        "teff_k": teff_k,
        // The light it is drawn under: a Sun-like star's (null when the stack has no data sheet).
        "star_t_k": sse_physics::constant("T_sun"),
        "decks": decks.iter().map(|d| serde_json::json!({
            "condensate": d.condensate,
            "gases": d.gases,
            "base_bar": d.base_bar,
            "top_bar": d.top_bar,
            "optical_depth": d.optical_depth,
            "from_mix": d.from_mix,
            "observed": d.observed,
            "why": d.why,
        })).collect::<Vec<_>>(),
        // TC1: what colours it beyond its gases and clouds, and why the rest do not form.
        "colourants": colourant_words(&laid.colourants),
        "colour_why_not": laid.colour_why_not,
        "said": said,
    }))
}

/// The `lab_giants` op: each cell's weather conditions, its decks and what was worked out, or why there are none.
pub(crate) fn lab_giants(
    base: Option<String>,
    base_age_myr: Option<f64>,
    cells: Vec<serde_json::Value>,
) -> Out {
    let label = base.unwrap_or_else(|| "Jupiter".into());
    let fixtures = sse_weather::scenario::fixtures();
    let Some(b) = fixtures
        .into_iter()
        .find(|f| f.conditions.label.eq_ignore_ascii_case(&label))
    else {
        return Err(err(
            "no_weather_world",
            format!("no weather world {label} to build the lab's giants on"),
        ));
    };
    let base = b.conditions;
    if base.solid_surface {
        return Err(err(
            "not_a_giant",
            format!(
                "{} has a surface; the lab's giants are built on a giant",
                base.label
            ),
        ));
    }
    // The giants' settings in force (the stack's `weather_giants`), else the shipped ones the weather op reads.
    let giants: sse_weather::giants::GiantSettings = match sse_physics::settings("weather_giants") {
        Some(v) => serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| err("bad_settings", format!("weather_giants settings: {e}")))?,
        None => crate::weather::kept_rule_block().giants.clone(),
    };
    let mut out = vec![];
    let mut refused = vec![];
    for (n, v) in cells.into_iter().enumerate() {
        let label = v["label"].as_str().unwrap_or("").to_string();
        match one(&base, base_age_myr, &giants, n, v) {
            Ok(x) => out.push(x),
            Err(why) => refused.push(serde_json::json!({"n": n, "label": label, "why": why})),
        }
    }
    Ok(Response::LabGiants {
        base: base.label,
        cells: out,
        refused,
    })
}

/// The colourants a giant's air makes, as the Giant lab and the Air box read them (TC1).
pub(crate) fn colourant_words(made: &[sse_weather::colourants::Made]) -> Vec<serde_json::Value> {
    made.iter()
        .map(|k| {
            serde_json::json!({
                "id": k.id,
                "name": k.name,
                "optical_depth": k.tau_belt,
                "at_nm": k.at_nm,
                "natural": k.natural_tau,
                "set_by_hand": k.set_by_hand,
                "why": k.why,
            })
        })
        .collect()
}
