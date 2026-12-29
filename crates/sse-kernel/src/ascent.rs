//! `plan_ascent`: LP1's climb, the landing's mirror. A world is surveyed
//! (through the same cache as `plan_descent`), the pad stands on its one
//! height map, and NAV flies a rocket from it to orbit through the world's
//! own air, with the world's own spin under it.

use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, From};
use sse_nav::ascent::{ascend, hazards, spin_along, AirAt, Rocket, Site};
use sse_surface::site::{site_over, SiteLimits};

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub quick: bool,
    pub rocket: &'a serde_json::Value,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub heading_deg: f64,
    pub orbit_m: Option<f64>,
    pub pad_height_m: f64,
    pub works: &'a dyn Fn(f64) -> sse_record::groundlay::Groundworks,
}

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

/// First answer of a block in force; NaN when it refuses.
fn first(id: &str, x: &[f64]) -> f64 {
    sse_physics::run(id, x).map_or(f64::NAN, |v| v[0])
}

/// A world's air by height, as a flight up or across reads it: nothing where it has none.
pub(crate) fn air_over<'a>(
    air: &'a sse_surface::cover::Air,
    cover: &'a sse_surface::cover::CoverSettings,
    g: f64,
) -> impl Fn(f64) -> AirAt + 'a {
    let molar = air.molar_kg.max(1e-4);
    move |z: f64| -> AirAt {
        if air.pressure_bar <= 0.0 {
            return AirAt::default();
        }
        let (t, p_bar) = air.profile(cover, g, z);
        let (t, p) = (t.max(1.0), p_bar * 1.0e5);
        AirAt {
            density_kg_m3: first("sse.air.ideal_gas_density", &[p, molar, t]),
            sound_m_s: sse_physics::run("sse.launch.sound_speed", &[t, molar, air.cp_j_kg_k])
                .map_or(f64::NAN, |v| v[0]),
            pressure_pa: p,
        }
    }
}

pub(crate) fn plan_ascent(a: Ask) -> Result<serde_json::Value, Response> {
    let nav = sse_nav::settings();
    let rocket: Rocket = match a.rocket {
        serde_json::Value::Object(o) if o.contains_key("ship") => {
            let ship = crate::nav::ship_value(&nav, &o["ship"])?;
            sse_nav::ascent::ship_as_rocket(&nav.entry, &ship).map_err(bad)?
        }
        other => serde_json::from_value(other.clone()).map_err(|e| bad(format!("rocket: {e}")))?,
    };
    rocket.check().map_err(bad)?;
    if !(-90.0..=90.0).contains(&a.lat_deg) || !a.lon_deg.is_finite() || !a.heading_deg.is_finite()
    {
        return Err(bad(
            "pad: lat_deg in -90..90, a finite lon_deg and heading_deg",
        ));
    }
    if !(0.0..=1.0e3).contains(&a.pad_height_m) {
        return Err(bad("pad_height_m is 0 to 1000"));
    }
    if a.orbit_m.is_some_and(|h| !(h.is_finite() && h > 0.0)) {
        return Err(bad("orbit_m is above zero"));
    }
    let (source, body, at_s, sv, _, _) = surveyed(a.from, a.options, a.quick)?;
    let layers = sv.atlas.layers().ok_or_else(|| {
        err(
            "no_ground",
            format!("{} has no ground to launch from", body.label),
        )
    })?;
    let d = &nav.descent;
    let limits = SiteLimits {
        slope_limit_deg: d.slope_limit_deg,
        roughness_limit_m: d.roughness_limit_m,
        site_radius_m: d.site_radius_m,
    };
    let radius = sv.atlas.radius_m;
    let works = (a.works)(radius);
    let ground = site_over(&sv.atlas, a.lat_deg, a.lon_deg, &limits, &|d, h| {
        works.over(d, h)
    });
    // Over a sea the pad stands on a platform at its surface, the datum.
    let stands_m = if ground.under_liquid.is_some() {
        0.0
    } else {
        ground.height_m
    };
    let g = sv.envelope.gravity_m_s2;
    let air_fn = air_over(&layers.air, &sv.settings.cover, g);
    // The day the climate reads, its sense with it.
    let spin = sv.climate.as_ref().map_or(0.0, |c| {
        let h = c.climate.conditions.rotation_hours;
        spin_along(radius, h * 3600.0, a.lat_deg, a.heading_deg)
    });
    let site = Site {
        name: body.label.clone(),
        radius_m: radius,
        gravity_m_s2: g,
        ground_m: stands_m + a.pad_height_m,
        spin_m_s: spin,
        air: &air_fn,
    };
    let out = ascend(&nav.ascent, &site, &rocket, a.orbit_m).map_err(bad)?;
    let mut hz = hazards(&nav.ascent, &rocket, &out.outcome);
    if let Some(l) = &ground.under_liquid {
        hz.push(sse_nav::descent::Hazard {
            kind: "liquid".into(),
            level: "caution".into(),
            source: "site".into(),
            why: format!(
                "the pad stands on a platform over {:.0} m of {l}",
                -ground.height_m
            ),
        });
    }
    let at_pad = air_fn(site.ground_m);
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "rocket": rocket,
        "mass_kg": rocket.mass_kg(),
        "site": ground,
        "air_at_pad": {"density_kg_m3": at_pad.density_kg_m3, "pressure_pa": at_pad.pressure_pa, "sound_m_s": at_pad.sound_m_s},
        "gravity_m_s2": g,
        "radius_m": radius,
        "spin_m_s": spin,
        "heading_deg": a.heading_deg,
        "hazards": hz,
        "verdict": out.outcome.result,
        "ascent": out,
    });
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}
