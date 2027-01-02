//! `plan_ascent`: LP1's climb, the landing's mirror. A world is surveyed
//! (through the same cache as `plan_descent`), the pad stands on its one
//! height map, and NAV flies a rocket from it to orbit through the world's
//! own air, with the world's own spin under it.

use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, From};
use sse_nav::ascent::{ascend_from, hazards, spin_along, AirAt, Rocket, Site, Wet};
use sse_surface::air_above::AirAbove;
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
    /// It leaves from the liquid there, floating on its own hull (FL2).
    pub afloat: bool,
    /// It leaves from under a balloon, this high over the ground or where the craft's own gas bag holds it (LA5).
    pub aloft: Option<&'a Aloft>,
    pub works: &'a dyn Fn(f64) -> sse_record::groundlay::Groundworks,
    /// Flown at a range of loads in place of once (FU1).
    pub loads: Option<&'a sse_nav::fuelling::Ask>,
}

/// Where a launch from the air begins.
pub(crate) enum Aloft {
    At(f64),
    Craft(Box<crate::descent::Flies>),
}

/// Highest a balloon is looked for, m: where the air is thinner than this none has ever hung, kg/m³.
const NO_BALLOON_KG_M3: f64 = 1.0e-5;

/// Where a craft's gas bag holds it up over this ground, in this world's air.
// plumbing: looks up for the height where the air is too thin for any bag; the lift is a block's
pub(crate) fn held_over(
    f: &sse_nav::figures::Figures,
    sv: &sse_surface::survey::Survey,
    layers: &sse_surface::cover::Layers,
    star_k: Option<f64>,
    ground_m: f64,
) -> Option<sse_nav::balloon::Held> {
    let bag = f.bag.as_ref()?;
    let over = air_over(sv, layers, star_k);
    let above = air_above(sv, layers, star_k);
    let here = |z: f64| sse_nav::balloon::AirHere {
        pressure_pa: over(z).pressure_pa,
        temperature_k: above.as_ref().map_or(1.0, |a| a.at(z).0.max(1.0)),
        density_kg_m3: over(z).density_kg_m3,
    };
    let mut top = ground_m;
    while top < 1.0e6 && here(top).density_kg_m3 > NO_BALLOON_KG_M3 {
        top += 1000.0;
    }
    Some(sse_nav::balloon::held(
        bag,
        f.dry_kg + f.propellant_kg,
        sv.envelope.gravity_m_s2,
        ground_m,
        top,
        &here,
    ))
}

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

/// First answer of a block in force; NaN when it refuses.
fn first(id: &str, x: &[f64]) -> f64 {
    sse_physics::run(id, x).map_or(f64::NAN, |v| v[0])
}

/// A world's own air, warm where its star's light is taken up high in it; none where it has none.
fn air_above(
    sv: &sse_surface::survey::Survey,
    layers: &sse_surface::cover::Layers,
    star_k: Option<f64>,
) -> Option<AirAbove> {
    let c = &sv.climate.as_ref()?.climate.conditions;
    let s = &sv.settings;
    AirAbove::of(&layers.air, &s.cover, &s.climate, c, star_k)
}

/// A world's air by height, as a flight up, down or across reads it: nothing where it has none.
pub(crate) fn air_over(
    sv: &sse_surface::survey::Survey,
    layers: &sse_surface::cover::Layers,
    star_k: Option<f64>,
) -> impl Fn(f64) -> AirAt {
    let air = layers.air.clone();
    let molar = air.molar_kg.max(1e-4);
    let above = air_above(sv, layers, star_k);
    move |z: f64| -> AirAt {
        let Some(above) = &above else {
            return AirAt::default();
        };
        let (t, p_bar) = above.at(z);
        let (t, p) = (t.max(1.0), p_bar * 1.0e5);
        AirAt {
            density_kg_m3: first("sse.air.ideal_gas_density", &[p, molar, t]),
            sound_m_s: first("sse.launch.sound_speed", &[t, molar, air.cp_j_kg_k]),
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
    // Over a sea or a lake the pad stands on a platform at its surface, or on its ice.
    let stands_m = ground.surface_m;
    let g = sv.envelope.gravity_m_s2;
    let star_k = crate::life::star_teff_of(&body, &sv.atlas);
    let air_fn = air_over(&sv, layers, star_k);
    // The day the climate reads, its sense with it.
    let spin = sv.climate.as_ref().map_or(0.0, |c| {
        let h = c.climate.conditions.rotation_hours;
        spin_along(radius, h * 3600.0, a.lat_deg, a.heading_deg)
    });
    let liquid = crate::afloat::liquid_here(&sv, &ground);
    let hull = rocket.hull();
    let stood = match (a.afloat, &liquid) {
        (false, _) => None,
        (true, None) => {
            return Err(err(
                "no_liquid",
                format!(
                    "there is no open liquid at this place on {} to launch from",
                    body.label
                ),
            ))
        }
        (true, Some(q)) => {
            let s = crate::afloat::stand(&hull, q).map_err(|e| err("cannot_float", e))?;
            if q.depth_m.is_some_and(|d| d < s.mouth_m) {
                return Err(err(
                    "too_shallow",
                    format!(
                        "it needs {:.0} m of {} to stand in, and there are {:.0} m here",
                        s.mouth_m,
                        q.name,
                        q.depth_m.unwrap_or(0.0)
                    ),
                ));
            }
            Some((q, s))
        }
    };
    if a.afloat && a.aloft.is_some() {
        return Err(bad("it leaves from a liquid or from the air, not both"));
    }
    let held = match a.aloft {
        None => None,
        Some(Aloft::At(h)) if (0.0..=1.0e6).contains(h) => Some((*h, None)),
        Some(Aloft::At(_)) => return Err(bad("aloft: height_m is 0 to 1000000")),
        Some(Aloft::Craft(c)) => {
            let f = c.parts.as_ref().map(|(c, _)| &c.figures);
            let h = f.and_then(|f| held_over(f, &sv, layers, star_k, stands_m));
            let h = h.ok_or_else(|| err("no_gas_bag", "it has no gas bag to hang from"))?;
            match h {
                sse_nav::balloon::Held::Floats { height_m, .. } => {
                    Some((height_m - stands_m, Some(h)))
                }
                _ => return Err(err("cannot_float", h.words(&body.label, stands_m))),
            }
        }
    };
    let pad_height_m = if let Some((h, _)) = &held {
        *h
    } else if a.afloat {
        0.0
    } else {
        a.pad_height_m
    };
    let site = Site {
        name: body.label.clone(),
        radius_m: radius,
        gravity_m_s2: g,
        ground_m: stands_m + pad_height_m,
        spin_m_s: spin,
        air: &air_fn,
    };
    let wet = stood.as_ref().map(|(q, s)| Wet {
        liquid: q,
        hull: &hull,
        mouth_m: s.mouth_m,
        float: &nav.float,
    });
    if let Some(ask) = a.loads {
        let fly = |r: &Rocket| ascend_from(&nav.ascent, &site, wet.as_ref(), r, a.orbit_m);
        let mut o = serde_json::json!({
            "body": body.address.to_string(), "label": body.label, "source": source, "site": ground,
            "gravity_m_s2": g, "fuelling": crate::fuelling::up(&nav, &rocket, ask, &fly)?,
        });
        if let Some(t) = at_s {
            o["at_s"] = t.into();
        }
        return Ok(o);
    }
    let out = ascend_from(&nav.ascent, &site, wet.as_ref(), &rocket, a.orbit_m).map_err(bad)?;
    let mut hz = hazards(&nav.ascent, &rocket, &out.outcome);
    if let (Some(l), None, None) = (&ground.under_liquid, &stood, &held) {
        hz.push(sse_nav::descent::Hazard {
            kind: "liquid".into(),
            level: "caution".into(),
            source: "site".into(),
            why: format!(
                "the pad stands on a platform over {:.0} m of {l}",
                stands_m - ground.height_m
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
    if let Some((q, s)) = &stood {
        o["afloat"] = serde_json::json!({
            "liquid": q, "hull": hull, "rest": s.rest, "mouth_m": s.mouth_m, "ballast_kg": s.ballast_kg,
            "ballasted": s.hull,
        });
    }
    if let Some((h, by)) = &held {
        o["aloft"] = serde_json::json!({
            "over_ground_m": h, "held": by, "words": by.as_ref().map(|b| b.words(&body.label, stands_m)),
        });
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}
