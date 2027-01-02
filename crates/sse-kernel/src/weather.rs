//! The `weather` op (weather track, W5): one op for every reader of the
//! rule-based weather block. `want` picks what comes back.

use crate::err;
use crate::protocol::Response;
use sse_surface::atlas::TileKey;
use sse_weather::{Conditions, Date, Pin, WeatherBlock};

type Out = Result<Response, Response>;

/// What `want` may be, as the refusal names them.
const WANTS: &str = "climate, systems, field, patch, glint, report, column, from_here or sound";

fn to_json<T: serde::Serialize>(t: &T) -> serde_json::Value {
    serde_json::to_value(t).expect("plain data")
}

pub(crate) struct Ask {
    pub want: String,
    pub world: Option<String>,
    pub conditions: Option<serde_json::Value>,
    pub day: f64,
    pub tile: Option<[u32; 4]>,
    pub n: Option<u32>,
    pub lat: f64,
    pub lon: f64,
    pub half_km: Option<f64>,
    pub span_days: f64,
    pub pins: Vec<serde_json::Value>,
    pub sources: Option<serde_json::Value>,
    pub block: Option<serde_json::Value>,
    /// The epoch the climate is kept under (a body's age, Myr; 0 otherwise).
    pub epoch_myr: f64,
    /// The body and its moons, when asked by system and body (tides).
    pub raisers: Option<(sse_surface::Body, Vec<sse_climate::forcing::MoonPull>)>,
    /// A day the world's northern spring began on (`Conditions::spring_day`), when asked by system, body and date.
    pub spring_day: Option<f64>,
    /// The data sheet (the sea's optics, a giant's colours).
    pub sheet: std::sync::Arc<sse_reference::Reference>,
    /// `field` and `patch`: each cell's colour seen from above (P2).
    pub colour: bool,
    /// With `colour`: only what the picture from above is drawn from.
    pub seen_only: bool,
    pub light_t_k: Option<f64>,
    /// `place`: the ground pressed on, its height above the datum and
    /// whether it is under the sea.
    pub ground: Option<sse_weather::place::Ground>,
    /// `place`: that sea is frozen over there, so it has no waves to tell.
    pub frozen_sea: bool,
    pub atlas: std::sync::Arc<sse_sift::Atlas>,
    /// `place`: radiation on the world's open ground, Sv/s, where known.
    pub dose_sv_s: Option<f64>,
    /// The world's own land and sea, when asked by system and body.
    pub map: Option<sse_surface::kept::BroadMap>,
}

/// Adds each cell's colour from above to a field or patch read, and what
/// was stood in for.
fn with_colour(
    gs: &sse_weather::giants::GiantSettings,
    mut out: serde_json::Value,
    cells: &[sse_weather::contract::Cell],
    c: &Conditions,
    a_sheet: &sse_reference::Reference,
    light_t_k: Option<f64>,
    seen_only: bool,
) -> Result<serde_json::Value, Response> {
    let k = crate::giant_colour::colour_cells(gs, c, a_sheet, light_t_k, cells)
        .map_err(|e| err("no_colour", e))?;
    if seen_only {
        out["cells"] = cells.iter().map(seen_from_above).collect();
    }
    if let Some(list) = out.get_mut("cells").and_then(|v| v.as_array_mut()) {
        for (cell, rgb) in list.iter_mut().zip(&k.seen) {
            cell["seen_rgb"] = serde_json::json!(rgb);
        }
    }
    out["colour_said"] = serde_json::json!(k.said);
    Ok(out)
}

/// A cell as its picture from above reads it (`seen_only`): its place, and the topmost layer thick enough to stop the
/// eye (else the top one), whose wind carries what is seen. The renderer finds the same layer in the whole cell
/// (true-air.ts `seenStack`).
fn seen_from_above(c: &sse_weather::contract::Cell) -> serde_json::Value {
    let stops = |l: &&sse_weather::contract::Layer| l.cloud_cover > 0.05 && l.optical_depth > 0.1;
    let seen = c.layers.iter().rev().find(stops).or(c.layers.last());
    let layers: Vec<_> = seen
        .map(|l| {
            serde_json::json!({
                "cloud_cover": l.cloud_cover,
                "optical_depth": l.optical_depth,
                "wind_m_s": l.wind_m_s,
            })
        })
        .into_iter()
        .collect();
    serde_json::json!({"lat_deg": c.lat_deg, "lon_deg": c.lon_deg, "layers": layers})
}

/// The rule block the weather op reads (the giant lab lays out its decks with the same one).
/// It is the block in force (the settings door, SD2): the stack's weather and climate blocks, base-weather and
/// base-climate as the floor, parsed once per physics.
pub(crate) fn rule_block() -> sse_weather::RuleBlock {
    (*sse_weather::rules::in_force()).clone()
}

/// A weather fixture's conditions, by its label.
pub(crate) fn fixture(w: &str) -> Result<Conditions, Response> {
    let all = sse_weather::scenario::fixtures();
    let names: Vec<String> = all.iter().map(|f| f.conditions.label.clone()).collect();
    all.into_iter()
        .find(|f| f.conditions.label.eq_ignore_ascii_case(w))
        .map(|f| f.conditions)
        .ok_or_else(|| {
            err(
                "no_weather_world",
                format!("no weather fixture {w}; try one of: {}", names.join(", ")),
            )
        })
}

pub(crate) fn weather(a: Ask) -> Out {
    if let Some(r) = crate::pool::cells(&a) {
        return r;
    }
    let sources: sse_weather::aerosols::Sources = match a.sources {
        Some(v) => serde_json::from_value(v)
            .map_err(|e| err("bad_sources", format!("not weather sources: {e}")))?,
        None => Default::default(),
    };
    let block = rule_block().with_sources(sources);
    let other: Option<Box<dyn WeatherBlock>> = match a.block {
        None => None,
        Some(v) => {
            let id: sse_weather::BlockId = serde_json::from_value(v)
                .map_err(|e| err("bad_block", format!("not a weather block id: {e}")))?;
            if id == block.id() {
                None
            } else {
                // The other block reads the settings in force too (the settings door).
                Some(
                    sse_weather::swap::block_for(sse_physics::in_force().stack(), &id)
                        .map_err(|e| err("unknown_block", e))?,
                )
            }
        }
    };
    let mut c: Conditions = match (a.conditions, a.world.as_deref()) {
        (Some(v), _) => serde_json::from_value(v)
            .map_err(|e| err("bad_conditions", format!("not weather conditions: {e}")))?,
        (None, Some(w)) => fixture(w)?,
        (None, None) => {
            return Err(err(
                "no_weather_world",
                "give `world` (a fixture label), `conditions`, or a `system` and `body`",
            ))
        }
    };
    c.spring_day = a.spring_day;
    let pins: Vec<Pin> = a
        .pins
        .into_iter()
        .map(serde_json::from_value)
        .collect::<Result<_, _>>()
        .map_err(|e| err("bad_pins", format!("not weather pins: {e}")))?;
    let date = Date { day: a.day };
    let chosen: &dyn WeatherBlock = match &other {
        Some(b) => b.as_ref(),
        None => &block,
    };
    let map = a
        .map
        .as_ref()
        .map(|x| x as &dyn sse_weather::formations::Terrain);
    let rule_only = |what: &str| -> Result<(), Response> {
        if other.is_some() {
            Err(err(
                "not_provided",
                format!("the chosen weather block does not provide `{what}`; the rule block does"),
            ))
        } else {
            Ok(())
        }
    };
    // The sea at the site asked about: waves under this wind, and the tides.
    let sea_here = |r: &sse_weather::Report| {
        let cs = &block.settings.climate;
        let kept = sse_climate::climate::orbit_kept(cs, &c, a.epoch_myr);
        let body = a.raisers.as_ref().map(|(b, m)| (b, m.as_slice()));
        crate::sea::site(
            &a.sheet,
            cs,
            &kept,
            a.lat,
            r.wind_km_h,
            r.wind_from_deg,
            body,
        )
    };
    let data = match a.want.as_str() {
        "climate" => {
            // The one climate (W7a), kept by key so a re-read reuses it.
            let kept = sse_climate::climate::orbit_kept(&block.settings.climate, &c, a.epoch_myr);
            let core = &*kept;
            let averages = match &other {
                Some(b) => b.climate(&c),
                None => sse_weather::circulation::averages(&block.settings, &c, core),
            };
            let mut out = serde_json::json!({
                "climate": to_json(&averages),
                "circulation": to_json(&core.circulation),
                "core": to_json(core),
            });
            // A giant's jets by latitude, for the curls and drift (K-a).
            if sse_weather::giants::is_giant(&c) {
                let gs = &block.giants;
                let l = sse_weather::giants::layout(gs, &c);
                out["jets"] = to_json(&sse_weather::giants::jet_profile(gs, &c, &l));
                // TC1: what colours it beyond its gases and clouds, and why the rest do not form (the Air box).
                out["colourants"] =
                    serde_json::Value::Array(crate::lab_giant::colourant_words(&l.colourants));
                out["colour_why_not"] = to_json(&l.colour_why_not);
            }
            out
        }
        "systems" => to_json(&chosen.systems(&c, date, &pins)),
        "field" => {
            let [face, level, x, y] = a.tile.unwrap_or([0, 0, 0, 0]);
            let key = TileKey::new(face as u8, level.min(30) as u8, x, y).ok_or_else(|| {
                err(
                    "bad_tile",
                    "tile is [face 0-5, level, x, y] inside the face",
                )
            })?;
            let n = a.n.unwrap_or(16).clamp(1, 64);
            let t = match &other {
                Some(b) => b.field(&c, date, key, n, &pins),
                None => block.field_with(&c, date, key, n, &pins, map),
            };
            if a.colour {
                let whole = if a.seen_only {
                    serde_json::json!({"key": t.key, "n": t.n})
                } else {
                    to_json(&t)
                };
                with_colour(
                    &block.giants,
                    whole,
                    &t.cells,
                    &c,
                    &a.sheet,
                    a.light_t_k,
                    a.seen_only,
                )?
            } else {
                to_json(&t)
            }
        }
        "flow" => {
            rule_only("flow")?;
            let t = block.flow(&c, date, a.span_days).ok_or_else(|| {
                err(
                    "not_a_giant",
                    "the flow table is a giant's: its jets, storms and eddies",
                )
            })?;
            to_json(&t)
        }
        "carry" => {
            rule_only("carry")?;
            // A giant's carry table, or any other world's flow (RC1): the same names for the common part, so the
            // folds read either.
            if let Some(t) = block.carry(&c, date) {
                to_json(&t)
            } else if let Some(t) = block.flow_table(&c, date, &pins) {
                to_json(&t)
            } else {
                return Err(err(
                    "no_flow",
                    "nothing carries cloud here: a giant's deck with no renewal time, an airless world, or air where nothing condenses",
                ));
            }
        }
        "mixing" => {
            rule_only("mixing")?;
            let t = block.mixing(&c, date).ok_or_else(|| {
                err(
                    "not_a_giant",
                    "a mixing profile is a giant's whose cloud is renewed: how its eddies spread old cloud between its jets",
                )
            })?;
            to_json(&t)
        }
        "stirred" => {
            rule_only("stirred")?;
            let half = a.half_km.filter(|h| *h > 0.0).ok_or_else(|| {
                err(
                    "bad_patch",
                    "a stirred patch needs `half_km` > 0 round `lat`, `lon`",
                )
            })?;
            // Each cell follows its cloud back up to two renewals through every eddy (seconds a cell on
            // Jupiter): a reference for a small patch, kept to 16 across.
            let n = a.n.unwrap_or(8).clamp(1, 16);
            let t = block
                .stirred(&c, date, a.lat, a.lon, half, n)
                .ok_or_else(|| {
                    err(
                        "not_a_giant",
                        "stirred cloud is a giant's: carried by its jets, storms and eddies",
                    )
                })?;
            to_json(&t)
        }
        "patch" => {
            rule_only("patch")?;
            let half = a.half_km.filter(|h| *h > 0.0).ok_or_else(|| {
                err(
                    "bad_patch",
                    "a patch needs `half_km` > 0 round `lat`, `lon`",
                )
            })?;
            let n = a.n.unwrap_or(16).clamp(1, 64);
            let t = block.patch(&c, date, a.lat, a.lon, half, n, &pins, map);
            if a.colour {
                let whole = if a.seen_only {
                    serde_json::json!({"lat_deg": t.lat_deg, "lon_deg": t.lon_deg, "half_km": t.half_km, "n": t.n})
                } else {
                    to_json(&t)
                };
                with_colour(
                    &block.giants,
                    whole,
                    &t.cells,
                    &c,
                    &a.sheet,
                    a.light_t_k,
                    a.seen_only,
                )?
            } else {
                to_json(&t)
            }
        }
        "report" => {
            rule_only("report")?;
            let r = block.report(&c, date, a.lat, a.lon, &pins, map);
            let mut out = to_json(&r);
            if let Some(sea) = sea_here(&r) {
                out["sea"] = sea;
            }
            out
        }
        "place" => {
            // The Weather section of the card (WX0).
            rule_only("place")?;
            let (p, r) =
                sse_weather::place::place(&block, &c, date, a.lat, a.lon, a.ground, &pins, map);
            let mut out = to_json(&p);
            if let Some(f) = crate::falling::falls(&a.sheet, &block.settings, &c, &p.now) {
                // What it is by the time it is down here: a flake may have melted on the way, or all of it dried.
                out["now"]["falling"] = f.kind.clone().into();
                out["now"]["falls"] = to_json(&f);
            }
            // Dry land has no sea state; ground nobody named might be either.
            if a.ground.is_none_or(|g| g.sea) && !a.frozen_sea {
                if let Some(sea) = sea_here(&r) {
                    out["sea"] = sea;
                }
            }
            let spot = crate::outside::Spot {
                temperature_k: p.now.temperature_k,
                pressure_bar: p.now.pressure_bar,
                gravity_m_s2: c.gravity_m_s2,
                solid_surface: c.solid_surface,
                gases: &c.gases,
                dose_sv_s: a.dose_sv_s,
            };
            let outside = if crate::star_weather::bare(&c) {
                // No air, no weather: the bare ground's day instead.
                let year = sse_weather::rules::year_phase(&c, date);
                let cs = &block.settings.climate;
                let day = sse_climate::airless::ground_day(cs, &c, a.lat, a.lon, year)
                    .map_err(|e| err("no_ground_day", e))?;
                let v = crate::outside::through_the_day(&a.atlas, &spot, &day.ground_k);
                out["airless"] = crate::star_weather::ground(cs, &c, a.lat, a.lon, day)
                    .map_err(|e| err("no_ground_day", e))?;
                v
            } else {
                crate::outside::verdict(&a.atlas, &spot)
            };
            if let Some(v) = outside {
                out["outside"] = v;
            }
            out
        }
        "glint" => {
            // The sun's glint off the seas, for the view's drawing (EC2).
            let cs = &block.settings.climate;
            let kept = sse_climate::climate::orbit_kept(cs, &c, a.epoch_myr);
            let core = &*kept;
            let g = crate::sea::glint(&a.sheet, cs, core);
            g.unwrap_or(serde_json::Value::Null)
        }
        "column" => {
            rule_only("column")?;
            to_json(&sse_weather::hooks::column(
                &block, &c, date, a.lat, a.lon, &pins, map,
            ))
        }
        "from_here" => {
            // What light is like at every level of a giant's air ("From here", FH1 to FH3).
            rule_only("from_here")?;
            to_json(
                &crate::from_here::read(
                    &block,
                    &c,
                    date,
                    a.lat,
                    a.lon,
                    &pins,
                    &a.sheet,
                    a.light_t_k,
                )
                .map_err(|e| err("no_column", e))?,
            )
        }
        "sound" => {
            rule_only("sound")?;
            to_json(&sse_weather::hooks::sound(
                &block, &c, date, a.lat, a.lon, &pins, None,
            ))
        }
        other => return Err(err("bad_want", format!("weather want {other}: {WANTS}"))),
    };
    Ok(Response::WeatherRead {
        want: a.want,
        world: c.label.clone(),
        provenance: to_json(&chosen.provenance()),
        data,
    })
}
