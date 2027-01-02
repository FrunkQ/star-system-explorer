//! `plan_hop`: HP1's flight between two places on one world. Both places and
//! the ground between them are read from the world's one height map (as
//! `plan_descent` reads a site), and NAV flies the craft up from the first,
//! over, and down at the second through the world's own air.

use crate::ascent::air_over;
use crate::descent::{heating_k, lander_of};
use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, From};
use sse_nav::ascent::{spin_along, Engines};
use sse_nav::descent::Hazard;
use sse_nav::hop::{
    fill, fill_both, hazards, hop_near, leg_path, reach, reach_both, Arc, Arms, Back, Hop, HopPack,
    HopTelemetry, Hopper, Load, Over, Rules, Slows, Start,
};
use sse_surface::site::{site_over, SiteLimits, SiteReport};

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub quick: bool,
    pub craft: &'a serde_json::Value,
    pub burn: Option<Vec<Engines>>,
    pub land: Option<Vec<Slows>>,
    pub least_thrust: Option<f64>,
    pub arms: Option<Arms>,
    pub cargo_kg: f64,
    pub propellant_kg: Option<f64>,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub to: Option<(f64, f64)>,
    pub start: Option<&'a Start>,
    pub reserve: Option<f64>,
    /// It comes back too, with this much cargo in it.
    pub back_cargo_kg: Option<f64>,
    /// What was dug out or filled in on the world by then, on its radius.
    pub works: &'a dyn Fn(f64) -> sse_record::groundlay::Groundworks,
}

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

fn rules<'a>(nav: &'a sse_nav::NavSettings, how: &'a HopPack) -> Rules<'a> {
    Rules {
        hop: how,
        ascent: &nav.ascent,
        descent: &nav.descent,
    }
}

/// Places looked at along the way for ground in it.
const BETWEEN: u32 = 240;
/// How often a steeper way is tried over ground that is in it, and how much steeper each time, degrees.
const STEEPER: (u32, f64) = (8, 8.0);

/// Where the ground comes nearest under the path, or stands in it: (metres clear, km along, ground's height).
// plumbing: the flown path held against the height map.
pub(crate) fn nearest(path: &[HopTelemetry], ground: &[(f64, f64)]) -> Option<(f64, f64, f64)> {
    let mut best: Option<(f64, f64, f64)> = None;
    for &(km, h) in ground {
        let Some(w) = path
            .windows(2)
            .find(|w| w[0].downrange_km <= km && w[1].downrange_km >= km)
        else {
            continue;
        };
        let gap = (w[1].downrange_km - w[0].downrange_km).max(1e-12);
        let f = (km - w[0].downrange_km) / gap;
        let clear = w[0].height_m + f * (w[1].height_m - w[0].height_m) - h;
        if best.is_none_or(|b| clear < b.0) {
            best = Some((clear, km, h));
        }
    }
    best
}

/// The hop, flown more steeply while ground stands in its way and the steeper way still gets there: the settings it
/// was flown by, the flight, and where it passes nearest the ground.
pub(crate) type Cleared = (HopPack, Hop, Option<(f64, f64, f64)>);

pub(crate) fn clear_of(
    pack: &HopPack,
    ground: &[(f64, f64)],
    fly: &dyn Fn(&HopPack) -> Result<Hop, Response>,
) -> Result<Cleared, Response> {
    let least = |deg: f64| {
        let mut how = pack.clone();
        how.burn_pitch_deg[0] = deg.min(pack.burn_pitch_deg[1]);
        how.rising_pitch_deg[0] = deg.min(pack.rising_pitch_deg[1]);
        how
    };
    let mut how = pack.clone();
    let mut out = fly(&how)?;
    let mut low = nearest(&out.telemetry, ground);
    let clears = |low: &Option<(f64, f64, f64)>| low.is_none_or(|l| l.0 >= pack.clear_m);
    // Up in even steps until it clears, then back by halves toward the last that did not.
    let mut blocked = out.outcome.burn_pitch_deg;
    let mut step = STEEPER.1;
    for _ in 0..STEEPER.0 {
        if !down(&out) || (clears(&low) && how == *pack) {
            break;
        }
        let over = clears(&low);
        if over {
            step *= 0.5;
        }
        let next = least(blocked + step);
        let try_it = fly(&next)?;
        let near = nearest(&try_it.telemetry, ground);
        if !down(&try_it) {
            break;
        }
        if clears(&near) || !over {
            (how, out, low) = (next, try_it, near);
        }
        if !clears(&near) {
            blocked += step;
        }
    }
    Ok((how, out, low))
}

fn site_hazards(r: &SiteReport, limits: &SiteLimits) -> Vec<Hazard> {
    let one = |kind: &str, level: &str, why: String| Hazard {
        kind: kind.into(),
        level: level.into(),
        source: "site".into(),
        why,
    };
    let mut out = vec![
        one(
            "slope",
            sse_nav::descent::level(r.slope_deg.max(r.local_slope_deg), limits.slope_limit_deg),
            format!(
                "{:.1}° across the site, {:.1}° locally, limit {:.0}°",
                r.slope_deg, r.local_slope_deg, limits.slope_limit_deg
            ),
        ),
        one(
            "roughness",
            sse_nav::descent::level(r.roughness_m, limits.roughness_limit_m),
            format!(
                "{:.1} m about the mean ground, limit {:.0} m",
                r.roughness_m, limits.roughness_limit_m
            ),
        ),
    ];
    if let Some(l) = &r.under_liquid {
        out.push(one("liquid", "danger", format!("the place lies under {l}")));
    }
    out
}

/// What a flight comes to, judged at the ground it ends on (none: held in arms, where it does not stand on it).
fn judged(
    out: &Hop,
    low: Option<(f64, f64, f64)>,
    end: Option<(&SiteReport, &SiteLimits)>,
    v: &Hopper,
    clear_m: f64,
    reserve: f64,
) -> (Vec<Hazard>, String) {
    // It stands where it leaves from already, so only the ground it is going to is judged.
    let mut hz = end.map_or(vec![], |(site, limits)| site_hazards(site, limits));
    hz.extend(hazards(v, out, reserve));
    if let Some((clear, km, h)) = low {
        hz.push(Hazard {
            kind: "terrain".into(),
            level: match clear {
                c if c <= 0.0 => "danger",
                c if c < clear_m => "caution",
                _ => "ok",
            }
            .into(),
            source: "ground".into(),
            why: if clear <= 0.0 {
                format!("ground {h:.0} m high stands in its way, {km:.0} km along")
            } else {
                format!("clears the ground by {clear:.0} m at the nearest, {km:.0} km along")
            },
        });
    }
    let verdict = match low {
        Some((clear, ..)) if down(out) && clear <= 0.0 => "ground-in-the-way",
        _ if down(out) && end.is_some_and(|e| !e.0.ok) => "landed-on-a-bad-site",
        _ => out.outcome.result.as_str(),
    };
    (hz, verdict.into())
}

fn down(h: &Hop) -> bool {
    matches!(h.outcome.result.as_str(), "landed" | "caught")
}

/// Ready for `commit_flight`: the caller says when it leaves, the places by name if it knows them, and the tanks.
fn leg(body: &str, from: (f64, f64), to: (f64, f64), out: &Hop) -> serde_json::Value {
    serde_json::json!({
        "duration_s": sse_core::math::ceil(out.outcome.duration_s) as i64,
        "state": sse_nav::flightlog::State::Hop {
            body: body.into(),
            lat_deg: from.0,
            lon_deg: from.1,
            to_lat_deg: to.0,
            to_lon_deg: to.1,
            path: leg_path(out),
            place: None,
            to_place: None,
            then: None,
        },
    })
}

pub(crate) fn plan_hop(a: Ask) -> Result<serde_json::Value, Response> {
    let nav = sse_nav::settings();
    let mut craft = Hopper {
        lander: lander_of(&nav, a.craft)?,
        burn: a.burn.unwrap_or_default(),
        land: a.land.unwrap_or_default(),
        least_thrust: a.least_thrust,
    };
    let good = |lat: f64, lon: f64| (-90.0..=90.0).contains(&lat) && lon.is_finite();
    if !good(a.lat_deg, a.lon_deg) || a.to.is_some_and(|t| !good(t.0, t.1)) {
        return Err(bad("places: lat_deg in -90..90 and a finite lon_deg"));
    }
    if !(a.cargo_kg.is_finite() && a.cargo_kg >= 0.0) {
        return Err(bad("cargo_kg is zero or more"));
    }
    let reserve = a.reserve.unwrap_or(nav.hop.reserve);
    if !(0.0..1.0).contains(&reserve) {
        return Err(bad("reserve is a share of what is put in, 0 to 1"));
    }
    if a.arms.as_ref().is_some_and(|x| {
        let good = |v: f64| v.is_finite() && v >= 0.0;
        !(good(x.fitting_m) && good(x.rail_m - x.fitting_m) && good(x.within_m))
    }) {
        return Err(bad(
            "arms: rail_m no lower than fitting_m, and within_m, all zero or more",
        ));
    }
    if a.back_cargo_kg
        .is_some_and(|x| !(x.is_finite() && x >= 0.0))
    {
        return Err(bad("back_cargo_kg is zero or more"));
    }
    if a.back_cargo_kg.is_some() && (a.start.is_some() || a.arms.is_some()) {
        return Err(bad(
            "a trip back starts and ends on the ground: no start in flight, no arms",
        ));
    }
    let mut light = craft.clone();
    light.lander.mass_kg += a.back_cargo_kg.unwrap_or(0.0);
    craft.lander.mass_kg += a.cargo_kg;
    let holds = craft
        .lander
        .engine
        .as_ref()
        .map_or(0.0, |e| e.propellant_kg);
    if let Some(kg) = a.propellant_kg {
        if !(kg.is_finite() && kg >= 0.0) {
            return Err(bad("propellant_kg is zero or more"));
        }
        craft = craft.filled(kg);
    }
    let holds = holds.max(a.propellant_kg.unwrap_or(0.0));
    let (source, body, at_s, sv, _, _) = surveyed(a.from, a.options, a.quick)?;
    let layers = sv.atlas.layers().ok_or_else(|| {
        err(
            "no_ground",
            format!("{} has no ground to leave or land on", body.label),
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
    let over = |d: [f64; 3], h: f64| works.over(d, h);
    let look = |lat, lon| site_over(&sv.atlas, lat, lon, &limits, &over);
    let here = look(a.lat_deg, a.lon_deg);
    let there = a.to.map(|t| look(t.0, t.1));
    let arc = a.to.map(|t| Arc::between((a.lat_deg, a.lon_deg), t));
    let g = sv.envelope.gravity_m_s2;
    let air = air_over(&sv, layers, crate::life::star_teff_of(&body, &sv.atlas));
    // With no place to go to, the reach is over still ground: it differs by the way it goes.
    let spin = match (&sv.climate, &arc) {
        (Some(c), Some(x)) => {
            let day = c.climate.conditions.rotation_hours * 3600.0;
            spin_along(radius, day, a.lat_deg, x.heading_deg)
        }
        _ => 0.0,
    };
    let world = Over {
        name: body.label.clone(),
        radius_m: radius,
        gravity_m_s2: g,
        from_m: here.height_m,
        to_m: there.as_ref().unwrap_or(&here).height_m,
        arms: a.to.and(a.arms),
        spin_m_s: spin,
        air: &air,
        sutton_graves_k: heating_k(d, &layers.air.gas),
    };
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "craft": craft,
        "from": here,
        "gravity_m_s2": g,
        "radius_m": radius,
        "reserve": reserve,
    });
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }

    let (Some(there), Some(arc)) = (there, arc) else {
        let far = reach(rules(&nav, &nav.hop), &world, &craft, reserve).map_err(bad)?;
        if a.back_cargo_kg.is_some() {
            let back = Back {
                over: &world,
                craft: &light,
            };
            let both = reach_both(rules(&nav, &nav.hop), &world, &craft, back, &far, reserve);
            o["reach_back"] = serde_json::to_value(both.map_err(bad)?).expect("plain");
        }
        o["reach"] = serde_json::to_value(far).expect("plain");
        return Ok(o);
    };
    let want_m = arc.turn * radius;
    let level = sv
        .atlas
        .level_for((want_m / f64::from(BETWEEN)).max(limits.site_radius_m / 3.0));
    // The two places themselves are judged as sites; this is the ground between.
    // One reader for the whole way: it crosses a few tiles, and gathering a tile is the slow part.
    let mut heights = sv.atlas.heights(level);
    let ground: Vec<(f64, f64)> = (1..BETWEEN)
        .map(|i| arc.turn * f64::from(i) / f64::from(BETWEEN))
        .filter(|t| (t * radius).min((arc.turn - t) * radius) > limits.site_radius_m)
        .map(|t| {
            let d = arc.at(t);
            (t * radius / 1000.0, over(d, heights.at(d)))
        })
        .collect();
    let fly = |how: &HopPack| {
        hop_near(rules(&nav, how), &world, &craft, a.start, want_m, None).map_err(bad)
    };
    let (_, out, low) = clear_of(&nav.hop, &ground, &fly)?;
    // Every flight after this one is the same trip with another load, or the other way about.
    let near = down(&out).then_some(out.outcome.burn_pitch_deg);
    let load = Load {
        most_kg: holds,
        reserve,
        near_deg: near,
    };
    let end = world.arms.is_none().then_some((&there, &limits));
    let (hz, verdict) = judged(&out, low, end, &craft, nav.hop.clear_m, reserve);
    let address = body.address.to_string();
    let (from, to) = ((a.lat_deg, a.lon_deg), a.to.expect("a place to go to"));
    o["to"] = serde_json::to_value(&there).expect("plain");
    o["distance_km"] = (want_m / 1000.0).into();
    o["heading_deg"] = arc.heading_deg.into();
    o["spin_m_s"] = spin.into();
    o["verdict"] = verdict.into();
    o["hazards"] = serde_json::to_value(&hz).expect("plain");
    let leaves = out.outcome.result != "stays-on-the-ground";
    // Lighter than it stands now it may clear the ground another way, so each load is flown over it too.
    if let Some(kg) = a.back_cargo_kg {
        let home = Arc::between(to, from);
        let day = sv
            .climate
            .as_ref()
            .map_or(0.0, |c| c.climate.conditions.rotation_hours * 3600.0);
        let world_home = Over {
            name: world.name.clone(),
            from_m: world.to_m,
            to_m: world.from_m,
            arms: None,
            spin_m_s: spin_along(radius, day, to.0, home.heading_deg),
            ..world
        };
        let ground_home: Vec<(f64, f64)> = ground
            .iter()
            .rev()
            .map(|g| (want_m / 1000.0 - g.0, g.1))
            .collect();
        let flown = |v: &Hopper| {
            let fly = |how: &HopPack| {
                hop_near(rules(&nav, how), &world_home, v, None, want_m, near).map_err(bad)
            };
            clear_of(&nav.hop, &ground_home, &fly)
        };
        if down(&out) {
            let v = light.filled(out.outcome.propellant_left_kg);
            let (_, h, low) = flown(&v)?;
            let end = Some((&here, &limits));
            // The reserve is a share of what was put in for both trips, not of what is left for this one.
            let share = reserve * craft.fuel() / v.fuel().max(1e-9);
            let (hz, verdict) = judged(&h, low, end, &v, nav.hop.clear_m, share.min(1.0));
            o["back"] = serde_json::json!({
                "cargo_kg": kg,
                "propellant_kg": v.fuel(),
                "heading_deg": home.heading_deg,
                "hazards": hz,
                "verdict": verdict,
                "hop": h,
            });
            if down(&h) {
                o["back"]["leg"] = leg(&address, to, from, &h);
            }
        }
        if leaves {
            let need = |there: &HopPack, home: &HopPack| {
                let back = Back {
                    over: &world_home,
                    craft: &light,
                };
                let r = (rules(&nav, there), rules(&nav, home));
                fill_both(r, &world, &craft, back, want_m, load).map_err(bad)
            };
            let mut f = need(&nav.hop, &nav.hop)?;
            if let Some(first) = &f {
                let v = craft.filled(first.put_in_kg);
                let fly = |how: &HopPack| {
                    hop_near(rules(&nav, how), &world, &v, None, want_m, near).map_err(bad)
                };
                let (there, h, _) = clear_of(&nav.hop, &ground, &fly)?;
                let (home, ..) = flown(&light.filled(h.outcome.propellant_left_kg))?;
                if there != nav.hop || home != nav.hop {
                    f = need(&there, &home)?;
                }
            }
            o["fill_back"] = serde_json::to_value(f).expect("plain");
        }
    } else if leaves {
        let need = |how: &HopPack| {
            let r = rules(&nav, how);
            fill(r, &world, &craft, a.start, want_m, load).map_err(bad)
        };
        let mut f = need(&nav.hop)?;
        if let Some(first) = &f {
            let v = craft.filled(first.put_in_kg);
            let fly = |how: &HopPack| {
                hop_near(rules(&nav, how), &world, &v, a.start, want_m, near).map_err(bad)
            };
            let (how, ..) = clear_of(&nav.hop, &ground, &fly)?;
            if how != nav.hop {
                f = need(&how)?;
            }
        }
        o["fill"] = serde_json::to_value(f).expect("plain");
    }
    if down(&out) {
        o["leg"] = leg(&address, from, to, &out);
    }
    o["hop"] = serde_json::to_value(&out).expect("plain");
    Ok(o)
}
