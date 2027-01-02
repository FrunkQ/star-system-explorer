//! `plan_descent`: S5's descent scene. A world is surveyed (through the same
//! cache as `survey_surface`), the landing site is judged on its one height
//! map, and NAV's descent flies a lander from the top of the air (or low
//! orbit on an airless world) to the ground there.

use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, From};
use sse_core::math as m;
use sse_nav::descent::{
    hazards, level, plan_down, plan_from_orbit, ride, Deck, EntryState, Hazard, Lander, RoughAir,
    World,
};
use sse_nav::figures::AbilityRules;
use sse_nav::landing::{comes_down, push_kept, Can, Craft, There, Way};
use sse_surface::site::{site_over, SiteLimits};

/// Highest entry interface searched for, m.
const TOP_SEARCH_M: f64 = 1.0e6;
/// Entry height on an airless world, m above the site.
pub const AIRLESS_ENTRY_M: f64 = 15_000.0;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub quick: bool,
    pub lander: &'a Flies,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub entry: Option<&'a EntryState>,
    /// A built deck at the site, landed on in place of the bare ground (GC2).
    pub deck: Option<&'a Deck>,
    /// What was dug out or filled in on the world by then, on its radius.
    pub works: &'a dyn Fn(f64) -> sse_record::groundlay::Groundworks,
    /// The rough air on the way down: how the craft rides through it is added to the answer.
    pub rough: Option<&'a [RoughAir]>,
    /// The ship's nozzles and feet: what they do to open ground is added to the answer (LB1).
    pub blast: Option<&'a sse_nav::blast::Blaster>,
    /// The hull that meets a liquid, where the place is one (FL1).
    pub splash: Option<&'a crate::afloat::Splash>,
    /// Flown at a range of loads in place of once (FU1).
    pub loads: Option<&'a sse_nav::fuelling::Ask>,
    /// It starts from a parking orbit and burns to leave it (LA10).
    pub parked: Option<Parked>,
}

/// The round orbit a craft waits in: this high over the mean radius, m, or where the planner of trips between worlds
/// parks it, and never lower than an orbit lasts in the air there.
#[derive(Clone, Copy)]
pub(crate) struct Parked {
    pub orbit_m: Option<f64>,
}

/// What comes down: a craft on given landing figures, a craft judged from its own parts (LA1), or both. Where both are
/// there it flies on the figures its maker gives, and its parts say whether it can land.
pub(crate) struct Flies {
    pub given: Option<Lander>,
    pub parts: Option<(Craft, AbilityRules)>,
    /// Whether it ends in one late, hard burn (LA8). None: as its maker has it.
    pub last_blast: Option<bool>,
}

impl Flies {
    /// The engines it leaves an orbit on, with no air round them: how fast their exhaust goes, m/s.
    fn out_there(&self) -> Option<f64> {
        let parts = self.parts.as_ref().map(|(c, _)| &c.figures);
        let on = parts.map(|f| if f.astern.n > 0 { f.astern } else { f.down });
        on.filter(|p| p.n > 0 && p.exhaust_m_s > 0.0)
            .map(|p| p.exhaust_m_s)
            .or_else(|| {
                let e = self.given.as_ref()?.engine.as_ref()?;
                (!e.on_air).then(|| e.vacuum_isp_s.unwrap_or(e.isp_s) * sse_nav::G0)
            })
    }

    /// What it weighs with what is aboard, kg.
    fn mass_kg(&self) -> f64 {
        match (&self.given, &self.parts) {
            (Some(l), _) => l.mass_kg,
            (None, Some((c, _))) => c.figures.dry_kg + c.figures.propellant_kg,
            (None, None) => 0.0,
        }
    }

    /// The same craft with this much burned.
    fn lighter(&self, kg: f64) -> Flies {
        let mut f = Flies {
            given: self.given.clone(),
            parts: self.parts.clone(),
            last_blast: self.last_blast,
        };
        if let Some(l) = f.given.as_mut() {
            l.mass_kg -= kg;
            if let Some(e) = l.engine.as_mut() {
                e.propellant_kg = (e.propellant_kg - kg).max(0.0);
            }
        }
        if let Some((c, _)) = f.parts.as_mut() {
            c.figures.propellant_kg = (c.figures.propellant_kg - kg).max(0.0);
        }
        f
    }

    fn aboard_kg(&self) -> f64 {
        let own = self.given.as_ref().and_then(|l| l.engine.as_ref());
        let own = own.map(|e| e.propellant_kg);
        own.or(self.parts.as_ref().map(|(c, _)| c.figures.propellant_kg))
            .unwrap_or(0.0)
    }
}

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

/// A craft that lands, as a request gives one: a template's id, a ship on its own numbers, or the numbers themselves.
pub(crate) fn lander_of(
    nav: &sse_nav::NavSettings,
    v: &serde_json::Value,
) -> Result<Lander, Response> {
    let d = &nav.descent;
    Ok(match v {
        serde_json::Value::String(id) => d.landers.get(id).cloned().ok_or_else(|| {
            err(
                "unknown_lander",
                format!(
                    "no lander template {id}; templates: {}",
                    d.landers.keys().cloned().collect::<Vec<_>>().join(", ")
                ),
            )
        })?,
        // The party's own ship (`{ship: <id or nav ship>}`): landed on its own numbers.
        serde_json::Value::Object(o) if o.contains_key("ship") => {
            sse_nav::entry::ship_as_lander(&nav.entry, &crate::nav::ship_value(nav, &o["ship"])?)
        }
        other => serde_json::from_value(other.clone()).map_err(|e| bad(format!("lander: {e}")))?,
    })
}

/// How hard this gas heats a nose that meets it fast: its own figure, or the usual one.
pub(crate) fn heating_k(d: &sse_nav::descent::DescentPack, gas: &str) -> f64 {
    d.sutton_graves
        .get(gas)
        .or_else(|| {
            gas.split_whitespace()
                .next()
                .and_then(|g| d.sutton_graves.get(g))
        })
        .copied()
        .unwrap_or(d.sutton_graves_default)
}

/// Engines push less in thick air, whatever figure their maker gives: no more than its own parts' engines keep of theirs.
// plumbing: one share laid on another's figure; the push in air is a block's, asked for the parts
pub(crate) fn thinned_by_air(l: &mut Lander, keeps: f64) {
    let Some(e) = l.engine.as_mut().filter(|e| !e.on_air) else {
        return;
    };
    let most = keeps * e.vacuum_thrust_n.unwrap_or(e.thrust_n);
    if most <= 0.0 {
        l.engine = None;
    } else if most < e.thrust_n {
        // As much is burned for less push.
        e.vacuum_thrust_n = e.vacuum_thrust_n.or(Some(e.thrust_n));
        e.vacuum_isp_s = e.vacuum_isp_s.or(Some(e.isp_s));
        e.isp_s *= most / e.thrust_n;
        e.thrust_n = most;
    }
}

/// How high a round orbit must be for the air there to be too thin to drag it down, m over the mean radius.
// plumbing: a search up through the air by even steps; the air is a block's
pub(crate) fn clear_of_air(over: &impl Fn(f64) -> sse_nav::ascent::AirAt) -> f64 {
    let thin = sse_nav::settings().ascent.orbit_density;
    let mut z = 0.0;
    while z < TOP_SEARCH_M && over(z).density_kg_m3 > thin {
        z += 1000.0;
    }
    z
}

/// How high craft park over a world, m over its mean radius: where trips between worlds park, raised clear of its air.
// plumbing: the higher of two heights, both read
pub(crate) fn parking_height(
    sv: &sse_surface::survey::Survey,
    layers: &sse_surface::cover::Layers,
    star_k: Option<f64>,
) -> f64 {
    let radii = crate::flights::parking_radii().unwrap_or(1.0);
    let planned = (radii - 1.0) * sv.atlas.radius_m;
    planned.max(clear_of_air(&crate::ascent::air_over(sv, layers, star_k)))
}

pub(crate) fn plan_descent(a: Ask) -> Result<serde_json::Value, Response> {
    let nav = sse_nav::settings();
    let d = &nav.descent;
    if !(-90.0..=90.0).contains(&a.lat_deg) || !a.lon_deg.is_finite() {
        return Err(bad("site: lat_deg in -90..90 and a finite lon_deg"));
    }
    if let Some(k) = a.deck {
        k.check().map_err(bad)?;
    }
    if let Some(b) = a.blast {
        b.check().map_err(bad)?;
    }
    let (source, body, at_s, sv, _, _) = surveyed(a.from, a.options, a.quick)?;
    let layers = sv.atlas.layers().ok_or_else(|| {
        err(
            "no_ground",
            format!("{} has no surface to land on", body.label),
        )
    })?;
    let limits = SiteLimits {
        slope_limit_deg: d.slope_limit_deg,
        roughness_limit_m: d.roughness_limit_m,
        site_radius_m: d.site_radius_m,
    };
    let works = (a.works)(sv.atlas.radius_m);
    let rep = site_over(&sv.atlas, a.lat_deg, a.lon_deg, &limits, &|d, h| {
        works.over(d, h)
    });
    let g = sv.envelope.gravity_m_s2;
    // Over a sea the craft meets its surface, or its ice: never the air worked out down at its floor.
    let under = crate::afloat::liquid_here(&sv, &rep);
    // A floating deck is as high over the liquid as its hull holds it.
    let line_m = match (a.deck.and_then(|k| k.afloat.as_ref()), &under) {
        (Some(f), Some(q)) => crate::afloat::deck_line(&f.hull, q).map(|(_, m)| m),
        (Some(_), None) => Err("no open liquid here to float on".into()),
        (None, _) => Ok(0.0),
    };
    let ground_m = rep.surface_m
        + a.deck.map_or(0.0, |k| k.height_m)
        + line_m.as_ref().copied().unwrap_or(0.0);
    let radius = sv.atlas.radius_m;
    let air = &layers.air;
    let has_air = air.pressure_bar > 0.0;
    let star_k = crate::life::star_teff_of(&body, &sv.atlas);
    let over = crate::ascent::air_over(&sv, layers, star_k);
    let air_fn = |z: f64| -> (f64, f64) {
        let a = over(z);
        (a.density_kg_m3, a.sound_m_s)
    };
    let k = heating_k(d, &air.gas);
    let w = World {
        name: body.label.clone(),
        radius_m: radius,
        gravity_m_s2: g,
        ground_m,
        air: &air_fn,
        sutton_graves_k: k,
        surface_wind_m_s: 0.0,
        // It comes in heading east.
        spin_m_s: sv.climate.as_ref().map_or(0.0, |c| {
            let h = c.climate.conditions.rotation_hours;
            sse_nav::ascent::spin_along(radius, h * 3600.0, a.lat_deg, 90.0)
        }),
    };
    // Out of its parking orbit first: down to where the air, or its own engines, take over.
    let mut left_orbit = None;
    let (mut entry_m_s, mut burned) = (None, None);
    if let Some(p) = a.parked {
        let orbit_m = match p.orbit_m {
            Some(h) => h.max(clear_of_air(&over)),
            None => parking_height(&sv, layers, star_k),
        };
        let low = if has_air {
            ground_m
        } else {
            rep.surface_m.max(0.0) + AIRLESS_ENTRY_M
        };
        let orbit_m = orbit_m.max(low);
        let (dv, fast) =
            sse_nav::sums::leaving_orbit(g * radius * radius, radius + orbit_m, radius + low);
        let kg = a
            .lander
            .out_there()
            .map(|v| sse_nav::sums::mass_ratio(dv, v).1 * a.lander.mass_kg());
        let short = kg.is_some_and(|kg| kg > a.lander.aboard_kg());
        left_orbit = Some(
            serde_json::json!({"orbit_m": orbit_m, "burn_m_s": dv, "propellant_kg": kg, "too_little": short}),
        );
        entry_m_s = (!has_air).then_some(fast);
        burned = kg.filter(|_| !short);
    }
    let flies = burned.map(|kg| a.lander.lighter(kg));
    let flies = flies.as_ref().unwrap_or(a.lander);
    let way = match a.entry {
        Some(e) => Way::Said(e.clone()),
        None => {
            // The top of the air, else a low orbit over the site.
            let mut z = rep.surface_m.max(0.0);
            if has_air {
                while z < TOP_SEARCH_M && air_fn(z).0 > d.run.top_density {
                    z += 1000.0;
                }
            } else {
                z += AIRLESS_ENTRY_M;
            }
            let mu = g * radius * radius;
            Way::FromOrbit(EntryState {
                altitude_m: z,
                speed_m_s: entry_m_s.unwrap_or(m::sqrt(mu / (radius + z))),
                flight_path_deg: if has_air { d.entry_fpa_deg } else { 0.0 },
            })
        }
    };
    let pressure_pa = if has_air {
        over(ground_m).pressure_pa
    } else {
        0.0
    };
    // Nothing built there to stand on, and open liquid: a craft comes down on that, on its own hull.
    let liquid = match a.deck {
        None => under.clone(),
        Some(_) => None,
    };
    // A tower's arms, or a liquid to a craft whose hull is given: it needs nothing to stand on.
    let held = match a.deck {
        Some(k) => k.catches,
        None => a.splash.is_some() && liquid.is_some(),
    };
    if let Some(ask) = a.loads {
        let world = crate::fuelling::Down {
            nav: &nav,
            w: &w,
            way: &way,
            pressure_pa,
        };
        let mut o = serde_json::json!({
            "body": body.address.to_string(), "label": body.label, "source": source, "site": rep,
            "gravity_m_s2": g, "fuelling": crate::fuelling::down(&world, a.lander, ask)?,
        });
        if let Some(t) = at_s {
            o["at_s"] = t.into();
        }
        return Ok(o);
    }
    let judged = flies.parts.as_ref().map(|(c, rules)| {
        comes_down(
            c,
            rules,
            &nav.entry,
            d,
            &w,
            &way,
            There {
                pressure_pa,
                held,
                wet: liquid.is_some() && c.figures.closed_m3 > 0.0,
            },
        )
    });
    let (mut can, lander, entry, out) = match (&flies.given, judged) {
        (Some(l), judged) => {
            // Stated figures, but how long its turn takes is worked out where its parts say.
            let mut l = l.clone();
            // Flown evenly first: a last blast is weighed against that.
            l.last_blast = false;
            let own = judged.as_ref().and_then(|j| j.1.flip.as_ref());
            if let (Some(f), Some(own)) = (l.flip.as_mut(), own) {
                f.s = own.s;
            }
            let parts = flies.parts.as_ref();
            if let Some(k) = parts.and_then(|(c, _)| push_kept(&c.figures, pressure_pa)) {
                thinned_by_air(&mut l, k);
            }
            let l = &l;
            let (e, out) = match way {
                Way::Said(e) => {
                    let out = plan_down(&d.run, &w, l, &e);
                    (e, out)
                }
                Way::FromOrbit(e) => plan_from_orbit(&d.run, &w, l, e),
            };
            let down = out.outcome.result == "landed"
                && hazards(l, &out.outcome).iter().all(|h| h.level != "danger");
            match judged {
                // It can, though not as heavy as its maker's figures have it here: it flies the load it was judged on.
                Some((v, own, own_e, own_out)) if v.can == Can::Yes && !down => {
                    (Some(v), own, own_e, own_out)
                }
                // Parts that do not say enough have nothing to add to figures that do, nor has a way down they find
                // wanting where those figures come down well.
                Some((v, ..))
                    if v.can == Can::Unknown
                        || down && v.fails.len() > v.on_the_ground().count() =>
                {
                    (None, l.clone(), e, out)
                }
                j => (j.map(|j| j.0), l.clone(), e, out),
            }
        }
        (None, Some((v, l, e, out))) => (Some(v), l, e, out),
        (None, None) => return Err(bad("lander: nothing to fly")),
    };
    let (mut lander, mut out) = (lander, out);
    let makers = flies.given.as_ref().is_some_and(|l| l.last_blast);
    if flies.last_blast.unwrap_or(makers) {
        out = sse_nav::descent::with_last_blast(&d.run, &w, &mut lander, &entry, out);
    }
    let landed = matches!(out.outcome.result.as_str(), "landed");
    let (rho_g, a_g) = air_fn(rep.surface_m);
    let site_h = |kind: &str, lv: &str, why: String| Hazard {
        kind: kind.into(),
        level: lv.into(),
        source: "site".into(),
        why,
    };
    // One that rolls to a stop needs the ground level all along it: it comes in from the west and stops at the site.
    let strip = out
        .outcome
        .roll
        .as_ref()
        .filter(|r| r.distance_m > 0.0)
        .map(|r| {
            let half = 0.5 * r.distance_m;
            let round = radius * m::cos(a.lat_deg.to_radians()).max(1e-3);
            let limits = SiteLimits {
                slope_limit_deg: d.roll_slope_limit_deg,
                site_radius_m: half.max(d.site_radius_m),
                ..limits
            };
            let over = site_over(
                &sv.atlas,
                a.lat_deg,
                a.lon_deg - (half / round).to_degrees(),
                &limits,
                &|d, h| works.over(d, h),
            );
            (r.distance_m, over)
        });
    let mut hz = match a.deck {
        // The deck's own flatness and strength stand in for the ground's.
        Some(k) => {
            let kg = (lander.mass_kg - out.outcome.propellant_used_kg).max(0.0);
            let mut all = k.hazards(kg, g);
            if let Some((rolls, _)) = strip.as_ref().filter(|_| !k.catches) {
                let (long_m, way) = match k.length_m {
                    Some(l) => (l, "long"),
                    None => (2.0 * k.radius_m, "across"),
                };
                all.push(site_h(
                    "length",
                    level(*rolls, long_m),
                    format!(
                        "it rolls {:.0} m before it stops, {} is {:.0} m {way}",
                        rolls, k.name, long_m
                    ),
                ));
            }
            all
        }
        None if strip.is_some() => strip
            .iter()
            .flat_map(|(rolls, over)| {
                let km = rolls / 1000.0;
                [
                    site_h(
                        "slope",
                        level(over.slope_deg, d.roll_slope_limit_deg),
                        format!(
                            "{:.1}° along the {km:.1} km it rolls, limit {:.0}°",
                            over.slope_deg, d.roll_slope_limit_deg
                        ),
                    ),
                    site_h(
                        "roughness",
                        level(over.roughness_m, d.roughness_limit_m),
                        format!(
                            "{:.1} m about the mean ground along the {km:.1} km it rolls, limit {:.0} m{}",
                            over.roughness_m,
                            d.roughness_limit_m,
                            if over.roughness_m > d.roughness_limit_m {
                                ": it needs a runway laid level there"
                            } else {
                                ""
                            }
                        ),
                    ),
                ]
            })
            .collect(),
        None => vec![
            site_h(
                "slope",
                level(rep.slope_deg.max(rep.local_slope_deg), d.slope_limit_deg),
                format!(
                    "{:.1}° across the site, {:.1}° locally, limit {:.0}°",
                    rep.slope_deg, rep.local_slope_deg, d.slope_limit_deg
                ),
            ),
            site_h(
                "roughness",
                level(rep.roughness_m, d.roughness_limit_m),
                format!(
                    "{:.1} m about the mean ground, limit {:.0} m",
                    rep.roughness_m, d.roughness_limit_m
                ),
            ),
        ],
    };
    // What came down is as heavy as what is left of it.
    let down_kg = (lander.mass_kg - out.outcome.propellant_used_kg).max(1.0);
    let reached = matches!(
        out.outcome.result.as_str(),
        "landed" | "hard-landing" | "crash"
    );
    // The hull that meets it: as it was given, or off the craft's own parts.
    let hull = a.splash.cloned().or_else(|| {
        let (c, _) = a.lander.parts.as_ref()?;
        // Through air, only its capsule where it has one: the rest was left behind to burn.
        let alone = c
            .figures
            .alone()
            .filter(|_| air_fn(ground_m).0 > d.run.top_density);
        let f = alone.as_ref().unwrap_or(&c.figures);
        crate::afloat::Splash::of(f, &lander, down_kg - f.dry_kg)
    });
    if let Some((k, f)) = a.deck.and_then(|k| Some((k, k.afloat.as_ref()?))) {
        match (&line_m, &under) {
            (Ok(_), Some(q)) => {
                let middle_m = a.lander.parts.as_ref().map_or(0.0, |(c, _)| {
                    let of = &c.figures.middle_dry_m;
                    of[if lander.belly_down { 2 } else { 0 }].max(0.0)
                });
                hz.extend(
                    crate::afloat::on_deck(
                        k,
                        f,
                        q,
                        (down_kg, middle_m),
                        (out.outcome.touchdown_m_s, lander.touchdown_m_s),
                        d.slope_limit_deg,
                    )
                    .map_err(bad)?,
                );
            }
            (Err(why), _) => hz.push(site_h("floating", "danger", format!("{}: {why}", k.name))),
            _ => {}
        }
    }
    let mut splash = None;
    if let Some(l) = &rep.under_liquid {
        match (a.deck, &hull, &liquid) {
            // The deck keeps it out of the liquid.
            (Some(k), _, _) => hz.push(site_h(
                "liquid",
                "caution",
                format!(
                    "the deck of {} is over {:.0} m of {l}",
                    k.name,
                    rep.surface_m - rep.height_m
                ),
            )),
            (None, Some(s), Some(q)) if reached => {
                let s = crate::afloat::come_down(s, &lander, down_kg, q, out.outcome.touchdown_m_s)
                    .map_err(bad)?;
                // Nothing here stands on the ground under it.
                hz = s.hazards.clone();
                if let (Some(c), Some(h)) = (can.as_mut(), hz.iter().find(|h| h.level == "danger"))
                {
                    c.undone(l, h.why.clone());
                }
                splash = Some(s);
            }
            _ => hz.push(site_h(
                "liquid",
                "danger",
                format!("the site lies under {l}"),
            )),
        }
    }
    let good = match a.deck {
        Some(_) => hz.iter().all(|h| h.level != "danger"),
        None if strip.is_some() => hz.iter().all(|h| h.level != "danger"),
        None => rep.ok,
    };
    let verdict = match (landed, good) {
        _ if splash.is_some() => splash.as_ref().map_or("", |s| s.verdict),
        (true, true) => "landed",
        (true, false) => "landed-on-a-bad-site",
        _ => out.outcome.result.as_str(),
    };
    // Flown without what its parts do not say, a bad end is only what would happen if there were nothing more to it.
    let unsure = can.as_ref().is_some_and(|v| v.can == Can::Unknown);
    hz.extend(
        hazards(&lander, &out.outcome)
            .into_iter()
            // How hard a liquid stops it is said above, in place of the speed its legs bear.
            .filter(|h| splash.is_none() || h.kind != "touchdown")
            .map(|mut h| {
                if unsure && h.level == "danger" {
                    h.level = "caution".into();
                }
                h
            }),
    );
    // What it stands on, and which way it faces: no flight says that.
    let on_ground = can.iter().filter(|_| splash.is_none());
    for f in on_ground.flat_map(|v| v.on_the_ground()) {
        hz.push(Hazard {
            kind: "craft".into(),
            level: "danger".into(),
            source: "craft".into(),
            why: f.why.clone(),
        });
    }
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "lander": lander,
        "entry": entry,
        "site": rep,
        "air_at_site": {"density_kg_m3": rho_g, "sound_m_s": a_g, "gas": has_air.then_some(&air.gas)},
        "gravity_m_s2": g,
        "hazards": hz,
        "verdict": verdict,
        "descent": &out,
    });
    if let (Some(v), Some((craft, _))) = (&can, &flies.parts) {
        o["can_land"] = serde_json::to_value(v).expect("plain");
        o["figures"] = serde_json::to_value(&craft.figures).expect("plain");
    }
    // Where its gas bag would hold it up instead, whether or not it can land (LA5).
    if let Some((craft, _)) = &flies.parts {
        let held = crate::ascent::held_over(&craft.figures, &sv, layers, star_k, ground_m);
        if let Some(h) = held {
            o["held_up"] = serde_json::json!({"words": h.words(&body.label, ground_m), "held": h});
        }
    }
    if let Some(rough) = a.rough {
        let r = ride(&d.ride, &w, &lander, &out.telemetry, rough);
        o["ride"] = serde_json::to_value(r).expect("plain");
    }
    if let Some(b) = a.blast {
        let mark = match (&lander.engine, a.deck, landed) {
            // A deck takes the jet itself, and a craft that did not land under its engines leaves none.
            (Some(e), None, true) if !e.on_air => {
                let air = (rho_g, air.pressure_bar.max(0.0) * 1.0e5);
                match crate::blast::soil(&sv, &works, a.lat_deg, a.lon_deg, air) {
                    Some(soil) => Some({
                        let high = lander
                            .sets_down_on
                            .as_ref()
                            .map(|h| h.burning(&out.closing));
                        sse_nav::blast::scar(
                            &nav.blast,
                            (nav.ascent.exit_mach, nav.ascent.exhaust_gamma),
                            b,
                            &soil,
                            high.as_deref().unwrap_or(&out.closing),
                            e.isp_s * sse_nav::G0,
                            (lander.mass_kg - out.outcome.propellant_used_kg).max(0.0),
                            out.outcome.touchdown_m_s,
                        )
                        .map_err(bad)?
                    }),
                    None => None,
                }
            }
            _ => None,
        };
        o["blast"] = serde_json::to_value(mark).expect("plain");
    }
    if let Some(s) = splash {
        o["splash"] = s.answer;
    }
    if let Some(l) = left_orbit {
        o["left_orbit"] = l;
    }
    if let Some(k) = a.deck {
        o["deck"] = serde_json::to_value(k).expect("plain");
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}
