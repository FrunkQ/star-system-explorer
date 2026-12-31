//! `float_craft`, and the liquid as somewhere to land and launch (FL1, FL2).
//! The liquid is the world's own: its name and level from the ground's report
//! at the place, its density from the data sheet at the climate's own
//! temperature there, its pull the world's. NAV's float then says what any
//! hull does in it. Seas, lakes and rivers of any liquid are one thing here.

use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, From, Kept};
use serde::{Deserialize, Serialize};
use sse_nav::descent::{level, Deck, DeckAfloat, Hazard, Lander};
use sse_nav::figures::{Face, Figures};
use sse_nav::float::{afloat, ballast, hit, rides, settle, Hull, Liquid, Passing, Rest, Wave};
use sse_surface::site::{site_over, SiteLimits, SiteReport};

/// A craft coming down on a liquid: the hull that meets it, and how far it
/// hangs from straight up as it does.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Splash {
    pub hull: Hull,
    #[serde(default)]
    pub lean_deg: f64,
}

impl Splash {
    /// How a craft meets a liquid, off its own parts and the way it comes down: on the shield that faced the air, on
    /// its belly, or on its foot.
    pub fn of(f: &Figures, v: &Lander, propellant_kg: f64) -> Option<Self> {
        let face = f.shield.as_ref().map(|s| s.face);
        let hung = v.chute.as_ref().map_or(0.0, |c| c.hangs_deg);
        Some(Self {
            hull: Hull::of_parts(f, propellant_kg)?,
            lean_deg: match face {
                _ if v.belly_down => 90.0,
                Some(Face::Nose) => 180.0 - hung,
                _ => hung,
            },
        })
    }
}

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub quick: bool,
    pub hull: &'a Hull,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub lean_deg: Option<f64>,
    pub speed_m_s: Option<f64>,
    pub waves: &'a [Passing],
    pub works: &'a dyn Fn(f64) -> sse_record::groundlay::Groundworks,
}

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

/// The liquid over a place. None: the place is dry, or its sea is frozen over.
pub(crate) fn liquid_here(sv: &Kept, rep: &SiteReport) -> Option<Liquid> {
    let name = rep.under_liquid.as_ref()?;
    let cl = &sv.atlas.layers()?.climate.world.climate;
    let sheet = sse_physics::sheet_with("substances");
    let t = cl.lerp(&cl.t_k, rep.lat_deg);
    let density_kg_m3 = crate::sea::liquid(&sheet, &sv.settings.climate, name, t)
        .map_or(cl.liquid_kg_m3, |l| l.rho);
    (density_kg_m3 > 0.0).then(|| Liquid {
        name: name.clone(),
        density_kg_m3,
        gravity_m_s2: sv.envelope.gravity_m_s2,
        depth_m: Some((rep.surface_m - rep.height_m).max(0.0)),
    })
}

/// The hull standing on its foot in the liquid, held up by ballast where it needs it.
pub(crate) struct Stood {
    pub hull: Hull,
    pub ballast_kg: f64,
    pub rest: Rest,
    /// The zero of the hull's frame, a rocket's engine mouths, under the surface, m.
    pub mouth_m: f64,
}

pub(crate) fn stand(hull: &Hull, q: &Liquid) -> Result<Stood, String> {
    let nav = sse_nav::settings();
    let hung = ballast(&nav.float, hull, q)?;
    let whole = hung
        .as_ref()
        .map_or_else(|| hull.clone(), |b| hull.with(b.wet_kg, b.at_m, 0.0));
    let a = afloat(&nav.float, &whole, q)?;
    let rest = a
        .from(0.0)
        .filter(|r| r.way == "upright")
        .cloned()
        .ok_or_else(|| {
            format!(
                "it cannot stand upright afloat here: {}",
                a.why
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "it falls over".into())
            )
        })?;
    Ok(Stood {
        mouth_m: whole.mass_at_m - rest.mass_over_m,
        hull: whole,
        ballast_kg: hung.map_or(0.0, |b| b.wet_kg),
        rest,
    })
}

/// How a floating deck lies: deck up, and steady end to end and side to side. Its hull's own line above the surface, m.
pub(crate) fn deck_line(hull: &Hull, q: &Liquid) -> Result<(Rest, f64), String> {
    let a = afloat(&sse_nav::settings().float, hull, q)?;
    let r = a
        .from(90.0)
        .filter(|r| a.result == "floats" && r.way == "level" && r.side_metacentre_m > 0.0);
    match r {
        Some(r) => Ok((r.clone(), r.mass_over_m - hull.mass_up_m)),
        None => Err(a
            .why
            .first()
            .cloned()
            .unwrap_or_else(|| match a.result.as_str() {
                "aground" => "it lies aground here".into(),
                _ => "it turns over".into(),
            })),
    }
}

/// What a craft standing on a floating deck does to it, and what the waves do to the craft as it sets down.
pub(crate) fn on_deck(
    k: &Deck,
    f: &DeckAfloat,
    q: &Liquid,
    craft: (f64, f64),
    down: (f64, f64),
    slope_limit_deg: f64,
) -> Result<Vec<Hazard>, String> {
    let (craft_kg, middle_m) = craft;
    let (touchdown_m_s, limit_m_s) = down;
    let h = |kind: &str, lv: &str, why: String| Hazard {
        kind: kind.into(),
        level: lv.into(),
        source: "deck".into(),
        why,
    };
    let (before, _) = deck_line(&f.hull, q)?;
    let mut out = vec![];
    let loaded = f
        .hull
        .with(craft_kg, f.hull.mass_at_m, k.height_m + middle_m);
    match deck_line(&loaded, q) {
        Ok((r, _)) => out.push(h(
            "floating",
            "ok",
            format!(
                "{} floats {:.1} m deep in {} and {:.2} m deeper with the craft on it",
                k.name,
                before.under_m,
                q.name,
                r.under_m - before.under_m
            ),
        )),
        Err(why) => out.push(h(
            "floating",
            "danger",
            format!("with the craft on it, {}: {why}", k.name),
        )),
    }
    if f.waves.is_empty() {
        return Ok(out);
    }
    let w: Vec<_> = f
        .waves
        .iter()
        .map(|w| (w.wave.clone(), w.along_deg))
        .collect();
    let rides = rides(&sse_nav::settings().float, &f.hull, &before, &w)?;
    // plumbing: the worst moment, when every wave train adds up.
    let heave: f64 = rides
        .iter()
        .zip(&f.waves)
        .map(|(r, w)| r.rise_m.abs() * core::f64::consts::TAU / w.wave.period_s)
        .sum();
    let tips: f64 = rides
        .iter()
        .map(|r| r.lean_deg.abs().max(r.roll_deg.abs()))
        .sum();
    out.push(h(
        "heave",
        level(touchdown_m_s + heave, limit_m_s),
        format!(
            "waves lift the deck at up to {heave:.1} m/s, which adds to {touchdown_m_s:.1} m/s of its own, limit {limit_m_s:.0} m/s"
        ),
    ));
    out.push(h(
        "sway",
        level(tips, slope_limit_deg),
        format!("waves tip the deck by up to {tips:.1}°, limit {slope_limit_deg:.0}°"),
    ));
    Ok(out)
}

/// What becomes of a craft that comes down on a liquid.
pub(crate) struct Down {
    pub verdict: &'static str,
    pub hazards: Vec<Hazard>,
    pub answer: serde_json::Value,
}

pub(crate) fn come_down(
    s: &Splash,
    v: &Lander,
    left_kg: f64,
    q: &Liquid,
    speed_m_s: f64,
) -> Result<Down, String> {
    let nav = sse_nav::settings();
    let p = &nav.float;
    // What it weighs as it gets there.
    let hull = Hull {
        mass_kg: left_kg,
        ..s.hull.clone()
    };
    let h = hit(p, &hull, q, s.lean_deg, speed_m_s)?;
    let a = afloat(p, &hull, q)?;
    let of = |kind: &str, level: &str, why: String| Hazard {
        kind: kind.into(),
        level: level.into(),
        source: "liquid".into(),
        why,
    };
    let mut hazards = vec![of(
        "splash",
        level(h.peak_g, v.g_limit),
        format!(
            "{} stops it at up to {:.1} g, limit {:.0} g",
            q.name, h.peak_g, v.g_limit
        ),
    )];
    let rest = a.from(s.lean_deg).cloned();
    hazards.push(of(
        "floating",
        match (a.result.as_str(), &rest) {
            ("sinks", _) => "danger",
            (_, Some(r)) if r.way == "upright" || r.way == "level" => "ok",
            _ => "caution",
        },
        a.why.first().cloned().unwrap_or_default(),
    ));
    let verdict = if h.peak_g > v.g_limit {
        "broken-by-the-splash"
    } else if a.result == "sinks" {
        "sinks"
    } else {
        "splashed-down"
    };
    let settling = match &rest {
        Some(r) => settle(p, &hull, q, r, s.lean_deg, h.speed_m_s)?,
        None => vec![],
    };
    Ok(Down {
        verdict,
        hazards,
        answer: serde_json::json!({
            "liquid": q, "hull": hull, "hit": h, "afloat": a, "rest": rest, "settling": settling,
        }),
    })
}

pub(crate) fn float_craft(a: Ask) -> Result<serde_json::Value, Response> {
    let nav = sse_nav::settings();
    a.hull.check().map_err(bad)?;
    if !(-90.0..=90.0).contains(&a.lat_deg) || !a.lon_deg.is_finite() {
        return Err(bad("place: lat_deg in -90..90 and a finite lon_deg"));
    }
    let good = |v: Option<f64>, most: f64| v.is_none_or(|v| v.is_finite() && v.abs() <= most);
    if !good(a.lean_deg, 180.0) || !good(a.speed_m_s, 1.0e4) || a.speed_m_s.is_some_and(|v| v < 0.0)
    {
        return Err(bad(
            "lean_deg is -180 to 180, speed_m_s is from zero to 10,000",
        ));
    }
    if a.waves.len() > 32
        || a.waves
            .iter()
            .any(|w| !(w.wave.wavelength_m > 0.0 && w.wave.period_s > 0.0))
    {
        return Err(bad("waves: at most 32, each with a length and a period"));
    }
    let (_, body, at_s, sv, _, _) = surveyed(a.from, a.options, a.quick)?;
    if sv.atlas.layers().is_none() {
        return Err(err(
            "no_ground",
            format!("{} has no surface for a liquid to lie on", body.label),
        ));
    }
    let d = &nav.descent;
    let limits = SiteLimits {
        slope_limit_deg: d.slope_limit_deg,
        roughness_limit_m: d.roughness_limit_m,
        site_radius_m: d.site_radius_m,
    };
    let works = (a.works)(sv.atlas.radius_m);
    let rep = site_over(&sv.atlas, a.lat_deg, a.lon_deg, &limits, &|d, h| {
        works.over(d, h)
    });
    let q = liquid_here(&sv, &rep).ok_or_else(|| {
        err(
            "no_liquid",
            format!("there is no open liquid at this place on {}", body.label),
        )
    })?;
    let p = &nav.float;
    let f = afloat(p, a.hull, &q).map_err(bad)?;
    let lean = a
        .lean_deg
        .or(f.rests.first().map(|r| r.lean_deg))
        .unwrap_or(0.0);
    let rest = f.from(lean).cloned();
    let waves: Vec<(Wave, f64)> = a
        .waves
        .iter()
        .map(|w| (w.wave.clone(), w.along_deg))
        .collect();
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "liquid": q,
        "level_m": rep.surface_m,
        "afloat": f,
        "rest": rest,
        "ballast": ballast(p, a.hull, &q).map_err(bad)?,
    });
    if let Some(r) = &rest {
        o["rides"] =
            serde_json::to_value(rides(p, a.hull, r, &waves).map_err(bad)?).expect("plain");
    }
    if let Some(v) = a.speed_m_s {
        o["hit"] = serde_json::to_value(hit(p, a.hull, &q, lean, v).map_err(bad)?).expect("plain");
        if let Some(r) = &rest {
            o["settling"] = serde_json::to_value(settle(p, a.hull, &q, r, lean, v).map_err(bad)?)
                .expect("plain");
        }
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}
