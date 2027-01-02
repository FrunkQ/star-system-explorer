//! `survey_surface`: one world's surveyed surface, every stage in order
//! (S2 plates, S3 wear, S4 impacts, S6 regime landforms, S7 cover, deposits,
//! built layer, GM edits and the feature register), with the aerostat band
//! and any tiles asked for. A fixture world needs no universe; a body of an
//! adopted system is read at the system's date like `resolved_system`.

use crate::adopt::{worlds_at, MAX_TILES};
use crate::err;
use crate::protocol::{Response, SurfaceTile};
use sse_chronicle::Chronicle;
use sse_core::order::Order as _;
use sse_core::{Address, Seed};
use sse_formation::pipeline::SystemRun;
use sse_surface::atlas::TileKey;
use sse_surface::survey::{Survey, SurveyOptions};
use sse_surface::{Body, SurveyState};
use std::collections::BTreeMap;

/// The seed fixture worlds are surveyed under (no universe needed).
pub const FIXTURE_SEED: &str = "sse.survey-fixture";

/// Where the world comes from.
#[derive(Clone, Copy)]
pub(crate) enum From<'a> {
    Fixture(&'a str),
    System {
        ch: &'a Chronicle,
        seed: &'a Seed,
        system: &'a Address,
        body: &'a str,
        at_s: Option<i64>,
        run: Option<&'a SystemRun>,
    },
}

pub(crate) struct Request<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub tiles: &'a [SurfaceTile],
    pub quick: bool,
    /// Most features and deposits listed (0: all).
    pub limit: usize,
    /// Whether the feature register is read (GA2: the climate and heat
    /// panels read none).
    pub register: bool,
    /// Another date of its star's life for its climate; none for as it is.
    pub date: Option<crate::world_date::WorldDate>,
    /// The master data sheet, for what the deposits hold (MP8).
    pub reference: &'a sse_reference::Reference,
}

/// A world's ground read (its one atlas from the kernel's store, stage
/// `surface.atlas`, or worked out and kept): where it came from, the body,
/// the time read, the ground, and the moons raising tides and steering the
/// spin axis.
pub(crate) type Surveyed = (
    String,
    Body,
    Option<i64>,
    Kept,
    Vec<sse_climate::forcing::MoonPull>,
    Record,
);

/// What the record says about a world's features, read at the date and
/// applied when a read is answered (never part of the survey, so a rename
/// costs no new survey): how finely its pack says it is charted, and the
/// names typed over its features with `rename` (the one path for every
/// named thing, a feature's address being the body's child `feature:<id>`).
#[derive(Clone, Debug, Default, serde::Serialize)]
pub(crate) struct Record {
    /// `surface.charted`: features this size or larger start known.
    pub charted_m: Option<f64>,
    /// Typed common names by feature id.
    pub typed: BTreeMap<String, String>,
    /// The generated features the engine keeps here, by id. Read over a
    /// stage's answer, never by a stage, so keeping one re-works nothing.
    #[serde(skip)]
    pub kept: BTreeMap<String, sse_resolve::Thing>,
}

impl Record {
    fn of(facts: &crate::adopt::Facts, body: &Address) -> Self {
        let charted_m = facts
            .get(body)
            .and_then(|r| r.get("surface.charted"))
            .and_then(crate::adopt::as_f64);
        let features = || {
            facts
                .iter()
                .filter(|(a, _)| a.last().kind() == "feature" && a.parent().as_ref() == Some(body))
        };
        let id = |a: &Address| a.last().key().to_string();
        let typed = features()
            .filter_map(|(a, r)| Some((id(a), crate::names::typed_common(r)?)))
            .collect();
        let kept = features()
            .filter(|(a, _)| !a.last().is_authored())
            .filter_map(|(a, r)| Some((id(a), sse_resolve::Thing::from_facts(a, r)?)))
            .collect();
        Record {
            charted_m,
            typed,
            kept,
        }
    }

    /// The name shown for a feature: a typed one wins over every other.
    pub fn name(&self, id: &str, shown: String) -> String {
        self.typed.get(id).cloned().unwrap_or(shown)
    }
}

/// A world's kept ground atlas, the season of the date it was asked for, and
/// the GM's names and renames its register is read with. The atlas is
/// shared and never changed (KR2), so the season goes with each tile read
/// ([`Kept::tile`]) and the names with the register read ([`Kept::register`]).
pub(crate) struct Kept {
    survey: sse_kept::Keyed<Result<Survey, String>>,
    /// PQ15: the mean anomaly of the orbit that makes the world's year on
    /// the date read (none without a date: the year's mean).
    season: Option<f64>,
    /// VE3: its map's north is the far end of the axis it spins about.
    pub turned: bool,
    names: Vec<sse_surface::named::AuthoredName>,
    renames: Vec<sse_surface::named::Rename>,
}

impl std::ops::Deref for Kept {
    type Target = Survey;
    fn deref(&self) -> &Survey {
        self.survey
            .as_ref()
            .expect("a refused survey is answered before a Kept is made")
    }
}

impl Kept {
    /// The mean anomaly of the world's year on the date read (none without
    /// a date).
    pub fn season(&self) -> Option<f64> {
        self.season
    }

    /// One tile of the world's atlas at the asked date's season, kept in
    /// the store (stage `surface.tile`), named by the atlas it is cut from.
    pub fn tile(
        &self,
        key: TileKey,
        state: SurveyState,
    ) -> std::sync::Arc<Result<sse_surface::atlas::Tile, sse_surface::atlas::Refusal>> {
        let ask = sse_surface::kept::TileAsk::of_survey(&self.survey, key, state, self.season)
            .expect("a refused survey is answered before a Kept is made");
        sse_surface::kept::tile(&ask)
    }

    /// The world's feature register: a reading of its atlas with the GM's
    /// names and renames (stage `surface.register`); None for a giant.
    pub fn register(&self) -> std::sync::Arc<Option<Result<sse_surface::named::Register, String>>> {
        let ask = sse_surface::kept::RegisterAsk::of(&self.survey, &self.names, &self.renames)
            .expect("a refused survey is answered before a Kept is made");
        sse_surface::kept::register(&ask)
    }

    /// The register's key in the store (none with keeping off, outside a
    /// call, or for a refused atlas), for a later stage's record to name it
    /// by (`ground.site`).
    pub fn register_key(&self) -> Option<sse_kept::Key> {
        let ask =
            sse_surface::kept::RegisterAsk::of(&self.survey, &self.names, &self.renames).ok()?;
        sse_kept::key::<sse_surface::kept::FeatureRegister>(&ask)
    }

    /// The kept atlas itself, with its key (for readers that cut their own
    /// floor tiles from the store: the ground character's landforms).
    pub fn keyed(&self) -> &sse_kept::Keyed<Result<Survey, String>> {
        &self.survey
    }
}

pub(crate) fn surveyed(
    from: From,
    options: Option<&sse_surface::survey::SurveyOptions>,
    quick: bool,
) -> Result<Surveyed, Response> {
    let w = resolve(from, options, quick)?;
    let moons = w.opts.moons.clone();
    let survey = crate::adopt::ground_of(
        &w.settings,
        w.level,
        &w.body,
        &w.seed,
        w.epoch_gyr,
        &w.opts,
        // L7: a real world's measured heights (by id, loaded by `resolve`, with its IAU names).
        w.measured.as_ref().map(|m| m.world.as_str()),
    );
    if let Err(e) = survey.as_ref() {
        return Err(err("survey_refused", e.clone()));
    }
    let sv = Kept {
        survey,
        // PQ15: the season is the date's, never the kept atlas's.
        season: w.year_mean_anomaly,
        turned: w.turned,
        names: w.opts.names,
        renames: w.opts.renames,
    };
    Ok((w.source, w.body, w.at_s, sv, moons, w.record))
}

/// A world to read: where it came from, the body, its seed and epoch, the
/// time read, the survey options, the stack's settings and the detail level
/// (Orbit, the one atlas every screen reads, when quick).
pub(crate) struct Resolved {
    pub source: String,
    pub body: Body,
    pub seed: Seed,
    pub epoch_gyr: f64,
    pub at_s: Option<i64>,
    pub opts: SurveyOptions,
    pub settings: sse_surface::SurfaceSettings,
    pub level: sse_surface::detail::Level,
    /// SF1: the orbit track over the window that ends at the epoch (the
    /// survey's own track starts there), for dating past ice ages.
    pub track_before: Option<sse_climate::forcing::OrbitTrack>,
    /// PQ15: the mean anomaly of the orbit that makes the world's year on
    /// the date read, radians (none without a date).
    pub year_mean_anomaly: Option<f64>,
    /// VE3: its spin model names as north the pole it turns backwards about.
    pub turned: bool,
    pub record: Record,
    /// L7: the world's measured heights, if its record names them.
    pub measured: Option<std::sync::Arc<sse_surface::measured::Measured>>,
}

pub(crate) fn resolve(
    from: From,
    options: Option<&sse_surface::survey::SurveyOptions>,
    quick: bool,
) -> Result<Resolved, Response> {
    let mut opts: SurveyOptions = options.cloned().unwrap_or_default();
    let s = (*sse_surface::settings()).clone();
    // Quick is the Orbit level (S16): the world's one ground atlas, the same
    // one its globe is drawn from (track GA). Without it, the refined run.
    let level = if quick {
        sse_surface::detail::Level::Orbit
    } else {
        sse_surface::detail::Level::Survey
    };
    let mut track_before = None;
    let mut year_mean_anomaly = None;
    let mut turned = false;
    let mut record = Record::default();
    let mut measured = None;
    let (source, body, seed, epoch_gyr, at_s): (String, Body, Seed, f64, Option<i64>) = match from {
        From::Fixture(name) => {
            let all = sse_surface::scenario::fixtures();
            let names: Vec<String> = all.iter().map(|f| f.body.label.clone()).collect();
            let b = all
                .into_iter()
                .map(|f| f.body)
                .find(|b| b.label.eq_ignore_ascii_case(name))
                .ok_or_else(|| {
                    err(
                        "unknown_fixture",
                        format!("no surface fixture {name}; fixtures: {}", names.join(", ")),
                    )
                })?;
            let age = b.age_gyr;
            (
                format!("fixture:{}", b.label),
                b,
                Seed::from_text(FIXTURE_SEED),
                age,
                None,
            )
        }
        From::System {
            ch,
            seed,
            system,
            body,
            at_s,
            run,
        } => {
            let w = worlds_at(ch, seed, system, at_s, run, &s)?;
            let b = w
                .bodies
                .iter()
                .find(|b| b.address.to_string() == body)
                .cloned()
                .ok_or_else(|| {
                    err(
                        "no_surface_body",
                        format!("{body} is not a surface body of {system}"),
                    )
                })?;
            let age = (b.age_gyr + w.shift_gyr).max(0.0);
            record = Record::of(&w.facts, &b.address);
            measured = crate::adopt::measured_of(w.facts.get(&b.address))
                .map_err(|e| err("needs_files", e))?;
            // L7: and its IAU names, before the survey that adopts them is asked for.
            if let Some(mw) = &measured {
                sse_surface::measured::names(&mw.world)
                    .map_err(|n| err("needs_files", n.to_string()))?;
            }
            // The options the world's system gives (its measured air, its
            // distance from the star, fresh ice, belt, plasma, orbit track
            // and moons), unless the caller gave them: the same function the
            // globe's tiles build theirs with, so both read one atlas.
            let envs: Vec<sse_surface::SurfaceEnvelope> = w
                .bodies
                .iter()
                .map(|x| sse_surface::envelope(&s, x))
                .collect();
            crate::adopt::ground_opts(&mut opts, &s, &w.facts, &w.bodies, &envs, &b, seed);
            track_before = crate::ice_ages::orbit_inputs_from(
                &s.climate,
                seed,
                &w.bodies,
                &b,
                -s.climate.forcing.window_yr,
            )
            .0;
            turned = w
                .facts
                .get(&b.address)
                .and_then(|r| r.get(crate::motion::SPIN_FIELD))
                .is_some_and(|v| {
                    crate::adopt::as_text(v).is_some_and(crate::motion::spins_backwards)
                });
            if let Some(t) = crate::adopt::season_date(w.at_s, w.spec.as_ref()) {
                year_mean_anomaly =
                    crate::orbits::year_mean_anomalies(&w.facts, system, t, Some(seed))
                        .get(&b.address)
                        .copied();
            }
            (
                w.source.to_string(),
                b,
                *seed,
                age,
                (w.at_s != i64::MAX).then_some(w.at_s),
            )
        }
    };
    Ok(Resolved {
        source,
        body,
        seed,
        epoch_gyr,
        at_s,
        opts,
        settings: s,
        measured,
        level,
        track_before,
        year_mean_anomaly,
        turned,
        record,
    })
}

pub(crate) fn survey_surface(r: Request) -> Result<serde_json::Value, Response> {
    if r.tiles.len() > MAX_TILES {
        return Err(err(
            "too_many_tiles",
            format!("at most {MAX_TILES} tiles per request"),
        ));
    }
    let run = match &r.from {
        From::System { run, .. } => *run,
        From::Fixture(_) => None,
    };
    let (source, body, at_s, sv, moons, record) = surveyed(r.from, r.options, r.quick)?;
    // The register is a reading of the atlas (stage `surface.register`); a
    // refused one refuses the survey, as it always did.
    let register = if r.register {
        sv.register()
    } else {
        std::sync::Arc::new(None)
    };
    let register = match register.as_ref() {
        Some(Err(e)) => return Err(err("survey_refused", e.clone())),
        Some(Ok(reg)) => Some(reg),
        None => None,
    };
    let mut stages = sv.stages.clone();
    if register.is_some() {
        stages.push("register".into());
    }
    let mut tiles = vec![];
    let mut refused = vec![];
    for t in r.tiles {
        let why = match TileKey::new(t.face, t.level, t.x, t.y) {
            None => Some("bad tile key".to_string()),
            Some(key) => match sv.tile(key, SurveyState::Surveyed).as_ref() {
                Ok(tile) => {
                    tiles.push(serde_json::to_value(tile).expect("plain data"));
                    None
                }
                Err(e) => Some(format!("{e:?}")),
            },
        };
        if let Some(why) = why {
            refused.push(serde_json::json!({
                "face": t.face, "level": t.level, "x": t.x, "y": t.y, "why": why,
            }));
        }
    }
    let ly = sv.atlas.layers();
    let (aerostat, aerostat_refused) = match &sv.aerostat {
        Ok(b) => (Some(v(b)), None),
        Err(e) => (None, Some(e.clone())),
    };
    let mut out = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "version": sse_surface::survey::SURVEY_VERSION,
        "epoch_myr": sv.atlas.epoch_myr,
        "stages": stages,
        "envelope": v(&sv.envelope),
        "deposit_kinds": sse_surface::cover::DEPOSITS,
        "tubes": v(&sv.tubes),
        // SW1: how its bare ground weathers (tiles carry each sample's
        // maturity); absent where nothing from space reaches the ground.
        "weathering": v(&sv.weathering.as_ref().filter(|w| w.active)),
        // IG1: whether and why its bare ground is ice.
        "ice_ground": v(&sv.ice_ground),
        "tiles": tiles,
        "refused": refused,
    });
    let o = out.as_object_mut().expect("object");
    if let Some(a) = at_s {
        o.insert("at_s".into(), a.into());
    }
    if let Some(a) = aerostat {
        o.insert("aerostat".into(), a);
    }
    if let Some(a) = aerostat_refused {
        o.insert("aerostat_refused".into(), a.into());
    }
    // L5: its active vents (level `vent`), drawn or read back from their records.
    if let Some(vs) = sv.atlas.vents() {
        o.insert("vents".into(), v(vs));
    }
    if let Some(l) = ly {
        // The one climate, summarised (the full climate comes from the
        // `weather` op's `climate` want): its key, cells and why; or that of
        // the date asked for, on the same ground (TP11).
        let cs = &sse_surface::settings().climate;
        let then = r.date.map(|d| d.climate(l, cs));
        let climate = then.as_ref().unwrap_or(&l.climate);
        let sea_left = r.date.is_none_or(|d| d.sea_left > 0.0);
        let zones = match &then {
            Some(c) => sse_surface::survey::climate_map_under(&sv, &c.world, sea_left),
            None => sv.climate_map.clone(),
        };
        let k = &climate.world.climate;
        // W9: what each band receives at the datum, and its area label.
        let ss = &cs.saltation;
        let places: Vec<serde_json::Value> = k
            .lat_deg
            .iter()
            .map(|&lat| {
                let w = climate.world.water_at(cs, lat, 0.0);
                let sa = sse_climate::saltation::at(ss, k, lat, sse_climate::saltation::grain_for(ss, w.t_k));
                let (area, because) = sse_climate::water::area(cs, &w);
                let ia = l
                    .climate
                    .world
                    .ice_ages
                    .as_ref()
                    .map(|m| m.at(cs, k, climate.world.lapse_k_km, lat, 0.0));
                serde_json::json!({
                    "lat_deg": lat,
                    "area": area,
                    "label": cs.areas.labels.get(area).cloned().unwrap_or_default(),
                    "because": because,
                    "rain_m_yr": w.rain_m_yr,
                    "snow_m_yr": w.snow_m_yr,
                    "runoff_m_yr": w.runoff_m_yr,
                    "ice_balance_m_yr": w.ice_balance_m_yr,
                    "sand_moving": sa.transport_share,
                    "dunes": sse_climate::saltation::dune_activity(ss, sa.transport_share, w.aridity),
                    "ice_share": ia.as_ref().map(|x| x.glaciated_share),
                    "glacial_advances_per_myr": ia.as_ref().map(|x| x.advances_per_myr),
                })
            })
            .collect();
        o.insert(
            "climate".into(),
            serde_json::json!({
                "key": k.key,
                "regime": k.circulation.regime,
                "cells": k.circulation.cells,
                "hadley_edge_deg": k.circulation.hadley_edge_deg,
                "lat_deg": k.lat_deg,
                "t_k": k.t_k,
                "precip_m_yr": k.precip_m_yr,
                "lapse_k_km": climate.world.lapse_k_km,
                "liquid": climate.liquid,
                "water": climate.water,
                "pressure_bar": climate.pressure_bar,
                // HV2: what arrives, is reflected and absorbed, and leaves as infrared, W/m².
                "sunlight": k.sunlight(),
                "assumed": climate.world.assumed,
                "why": climate.why,
                "places": places,
                "ice_ages": climate.world.ice_ages.as_ref().map(|m| {
                    let (lo, hi) = m.obliquity_range();
                    serde_json::json!({
                        "source": m.source,
                        "obliquity_min_deg": lo,
                        "obliquity_max_deg": hi,
                        "window_yr": m.spin.last().map(|x| x.t_yr).unwrap_or(0.0),
                    })
                }),
                // OC1: the gyres' warm and cold current lines (empty without gyres).
                "currents": if sea_left { &l.currents[..] } else { &[] },
                // Climate zones on the wear's cube grid (one character a cell, `.`
                // under the sea) and the climate's extremes, the same places the
                // register lists as `climate@<role>`.
                "zones": zones.as_ref().map(|cm| zones_json(cs, cm)),
                // Tides and wind waves, from the formula blocks.
                "sea": crate::sea::summary(r.reference, cs, &body, k, &moons),
                // W8: the main gas's ice moving between ground and air.
                "volatile": k.exchange.as_ref().map(|e| {
                    serde_json::json!({
                        "gas": e.gas,
                        "name": e.name,
                        "p_mean_pa": e.p_mean_pa,
                        "p_min_pa": e.p_min_pa,
                        "p_max_pa": e.p_max_pa,
                        "p_swing": e.p_swing,
                        "p_pa": e.seasons.iter().map(|x| x.p_pa).collect::<Vec<_>>(),
                        "frost_k": e.seasons.iter().map(|x| x.frost_k).collect::<Vec<_>>(),
                        "ice_kg_m2": e.ice_mean_kg_m2,
                        "perennial": e.perennial,
                        "buffered": e.buffered,
                    })
                }),
            }),
        );
        // MG1: what sunshades and mirrors do to its light, when there are any.
        if !k.conditions.built.is_empty() {
            o["climate"]["built"] = v(&k.conditions.built);
        }
        o.insert("air".into(), v(&l.air));
        let total = l.deposits.len();
        let mut order: Vec<usize> = (0..total).collect();
        order.order_by(|&a, &b| {
            l.deposits[b]
                .radius_km
                .total_cmp(&l.deposits[a].radius_km)
                .then(a.cmp(&b))
        });
        let kept = keep(&order, r.limit);
        let d: Vec<_> = kept.iter().map(|&i| &l.deposits[i]).collect();
        o.insert("deposits".into(), v(&d));
        o.insert("deposits_total".into(), total.into());
        // MP8: what the deposits hold, drawn from the crust.
        let mut h = crate::composition::holdings(&body, run, l, r.reference)?;
        let kept_ids: Vec<&str> = d.iter().map(|x| x.id.as_str()).collect();
        // Every kept point deposit, and as many of the provinces of each kind.
        let mut of_kind: std::collections::BTreeMap<String, usize> = Default::default();
        h.places.retain(|p| {
            if p.id.contains("@cell-") {
                let n = of_kind.entry(p.kind.clone()).or_default();
                *n += 1;
                return r.limit == 0 || *n <= r.limit;
            }
            kept_ids.contains(&p.id.as_str())
        });
        o.insert("holdings".into(), v(&h));
        o.insert("built".into(), v(&l.built));
        o.insert("built_kinds".into(), v(&l.built_kinds));
        o.insert("applied".into(), v(&l.applied));
    }
    if let Some(reg) = register.as_ref() {
        // The remarkable first, then the named landscape, then craters by size.
        let f = &reg.features;
        let rank = |i: usize| -> (u8, f64) {
            let x = &f[i];
            let tier = if !x.remarkable.is_empty() {
                0
            } else if x.kind != "crater" {
                1
            } else {
                2
            };
            (tier, -x.extent_km)
        };
        let mut order: Vec<usize> = (0..f.len()).collect();
        order.order_by(|&a, &b| {
            let (ta, ea) = rank(a);
            let (tb, eb) = rank(b);
            ta.cmp(&tb).then(ea.total_cmp(&eb)).then(a.cmp(&b))
        });
        let kept = keep(&order, r.limit);
        let mut reg_json = v(reg);
        reg_json["features"] = v(&kept.iter().map(|&i| &f[i]).collect::<Vec<_>>());
        // Names typed over features (`rename` on the feature's address) win:
        // listed last among the renames, at the register's date.
        if let Some(list) = reg_json["renames"].as_array_mut() {
            for (id, name) in &record.typed {
                list.push(v(&sse_surface::named::Rename {
                    feature: id.clone(),
                    name: name.clone(),
                    at_myr: reg.epoch_myr,
                    audience: None,
                    by: "typed".into(),
                    restore: false,
                }));
            }
        }
        reg_json["features_total"] = f.len().into();
        o.insert("register".into(), reg_json);
    }
    Ok(out)
}

/// A world's climate zones and extremes for screens: the cube grid's size,
/// a code character per cell, each area's label, rule and share of the
/// land, and each extreme where it stands.
// plumbing: JSON for screens; directions to latitude and longitude is geometry.
fn zones_json(
    cs: &sse_climate::ClimateSettings,
    cm: &sse_surface::climate_map::ClimateMap,
) -> serde_json::Value {
    let shares = cm.shares();
    let areas: Vec<serde_json::Value> = cm
        .areas
        .iter()
        .zip(shares)
        .map(|(a, share)| {
            serde_json::json!({
                "area": a,
                "label": cs.areas.labels.get(a).cloned().unwrap_or_else(|| a.clone()),
                "because": cs.areas.rules.iter().find(|r| &r.area == a).map(|r| r.because.clone()).unwrap_or_default(),
                "share": share,
            })
        })
        .collect();
    let extremes: Vec<serde_json::Value> = cm
        .extremes
        .iter()
        .map(|x| {
            let name = sse_surface::climate_map::ROLES
                .iter()
                .find(|r| r.0 == x.role)
                .map(|r| r.1)
                .unwrap_or_default();
            serde_json::json!({
                "id": format!("climate@{}", x.role),
                "role": x.role,
                "name": name,
                "lat_deg": sse_core::math::asin(x.dir[2].clamp(-1.0, 1.0)).to_degrees(),
                "lon_deg": sse_core::math::atan2(x.dir[1], x.dir[0]).to_degrees(),
                "value": x.value,
                "height_m": x.height_m,
                "area": x.area,
                "because": x.because,
            })
        })
        .collect();
    serde_json::json!({
        "n": cm.n,
        "codes": cm.codes_text(),
        "areas": areas,
        "extremes": extremes,
    })
}

/// The first `limit` of `order` (all when 0), back in their original order.
fn keep(order: &[usize], limit: usize) -> Vec<usize> {
    let n = if limit == 0 {
        order.len()
    } else {
        limit.min(order.len())
    };
    let mut k = order[..n].to_vec();
    k.order();
    k
}

fn v<T: serde::Serialize>(x: &T) -> serde_json::Value {
    serde_json::to_value(x).expect("plain data")
}
