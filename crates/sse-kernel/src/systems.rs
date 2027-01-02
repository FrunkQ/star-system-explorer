//! Kernel ops backed by the physics track: `import_v3` (P3, F9) and
//! `run_formation` (formation pipeline, F9 pins, S0 surface envelopes).
//! Both are pure: the same request gives the same response on every device,
//! and nothing is written to an open universe.

use crate::err;
use crate::protocol::Response;
use sse_core::Address;
use sse_formation::history::{FormationHistory, Manifest, Source};
use sse_formation::pins::{self, Pins};
use sse_formation::pipeline::{self, Block};
use sse_surface::scenario as surface;

type Out = Result<Response, Response>;

/// The light model of the physics in force.
pub(crate) fn light_model() -> std::sync::Arc<sse_light::emit::Model> {
    sse_light::emit::Model::base()
}

fn to_json<T: serde::Serialize>(t: &T) -> serde_json::Value {
    serde_json::to_value(t).expect("plain data")
}

pub(crate) fn import_v3(save: &str, universe_id: Option<&str>, reconstruct: Option<u32>) -> Out {
    let im = sse_import_v3::import_json(save, universe_id.unwrap_or("v3-import"))
        .map_err(|e| err("import_failed", e.0))?;
    let mut reconstructed = vec![];
    if let Some(tries) = reconstruct {
        let tries = tries.clamp(1, 64);
        for k in sse_import_v3::reconstruct::known_systems(&im) {
            match sse_import_v3::reconstruct::reconstruct(&k, tries) {
                Ok(r) => {
                    let mut v = sse_import_v3::reconstruct::summary(&k, &r);
                    v["run"] = to_json(&r.run);
                    v["matches"] = to_json(&r.matches);
                    reconstructed.push(v);
                }
                Err(e) => reconstructed.push(serde_json::json!({
                    "system": k.system.to_string(), "error": e,
                })),
            }
        }
    }
    let mut v = im.to_value();
    Ok(Response::V3Imported {
        universe: im.universe.to_string(),
        facts: v["facts"].take(),
        report: v["report"].take(),
        record: v["record"].take(),
        reconstructed,
    })
}

pub(crate) struct FormArgs {
    pub seed: String,
    pub system: Option<String>,
    pub block: Option<String>,
    pub birth: Option<serde_json::Value>,
    pub now_gyr: Option<f64>,
    pub envelope: Option<serde_json::Value>,
    pub inherit_pins: Option<serde_json::Value>,
    pub star_pins: Option<serde_json::Value>,
    pub pins: Option<serde_json::Value>,
}

fn parse<T: serde::de::DeserializeOwned>(what: &str, v: serde_json::Value) -> Result<T, Response> {
    serde_json::from_value(v).map_err(|e| err("bad_request", format!("{what}: {e}")))
}

impl From<crate::protocol::FormationRequest> for FormArgs {
    fn from(r: crate::protocol::FormationRequest) -> Self {
        FormArgs {
            seed: r.seed,
            system: r.system,
            block: r.block,
            birth: r.birth,
            now_gyr: r.now_gyr,
            envelope: r.envelope,
            inherit_pins: r.inherit_pins,
            star_pins: r.star_pins,
            pins: r.pins,
        }
    }
}

pub(crate) fn run_formation(a: FormArgs) -> Out {
    let (system, run, pinned) = form(a)?;
    let s = surface::settings();
    let surfaces = crate::adopt::run_bodies(&run, &s)
        .iter()
        .map(|b| to_json(&sse_surface::envelope(&s, b)))
        .collect();
    Ok(Response::FormationRan {
        system: system.to_string(),
        pipeline: pipeline::PIPELINE_VERSION.to_string(),
        run: to_json(&run),
        pinned,
        surfaces,
    })
}

/// The pipeline run behind `run_formation` and `adopt`.
pub(crate) fn form(
    a: FormArgs,
) -> Result<(Address, pipeline::SystemRun, Option<serde_json::Value>), Response> {
    let system: Address = a
        .system
        .as_deref()
        .unwrap_or("u:generated/sys:0")
        .parse()
        .map_err(|e| err("bad_address", format!("{e}")))?;
    let block = match a.block.as_deref().unwrap_or("modern") {
        "modern" => Block::Modern,
        "classic" => Block::Classic,
        "classic-corrected" => Block::ClassicCorrected,
        other => {
            return Err(err(
                "bad_request",
                format!("block {other}: use modern, classic or classic-corrected"),
            ))
        }
    };
    let mut man = match (a.birth, a.envelope) {
        (Some(_), Some(_)) => {
            return Err(err("bad_request", "give a birth or an envelope, not both"))
        }
        (Some(b), None) => {
            let birth: sse_cosmos::SystemBirth = parse("birth", b)?;
            let mut m = Manifest::new(&a.seed, system.clone(), sse_formation::scenario::envelope());
            m.source = Source::Birth {
                birth,
                now_gyr: match a.now_gyr {
                    Some(n) => n,
                    None => crate::cosmos::now_gyr()?,
                },
            };
            m
        }
        (None, Some(e)) => Manifest::new(&a.seed, system.clone(), parse("envelope", e)?),
        (None, None) => Manifest::new(&a.seed, system.clone(), sse_formation::scenario::envelope()),
    };
    if let Some(p) = a.inherit_pins {
        man.inherit_pins = parse("inherit_pins", p)?;
    }
    if let Some(p) = a.star_pins {
        man.star_pins = parse("star_pins", p)?;
    }
    let (run, pinned) = match a.pins {
        Some(p) => {
            let pins: Pins = parse("pins", p)?;
            let r = pins::solve(man, &pins, block).map_err(|e| err("formation_failed", e.0))?;
            let fit = serde_json::json!({
                "attempt": r.attempt, "seed": r.seed, "fit": r.fit, "fit_first": r.fit_first,
                "matches": to_json(&r.matches), "removed": to_json(&r.removed),
            });
            (r.run, Some(fit))
        }
        None => {
            let h = FormationHistory::form(man).map_err(|e| err("formation_failed", e.0))?;
            (pipeline::run(h, block), None)
        }
    };
    Ok((system, run, pinned))
}

/// A body's world stack, its ladder and physics notes: built from the
/// body's own results (`Kernel::world_stack`), or a given `stack` checked.
pub(crate) fn read_world_stack(
    k: &mut crate::Kernel,
    body: Option<&str>,
    stack: Option<sse_world::WorldStack>,
) -> Out {
    let (ws, source, raw, held) = if let Some(ws) = stack {
        // Echo the stack as parsed (numbers as f64), so every caller gets the same bytes.
        let raw = serde_json::to_value(&ws).expect("plain data");
        (ws, "given".to_string(), raw, vec![])
    } else {
        let Some(b) = body else {
            return Err(err(
                "no_world_stack",
                "give `body` (a world on the chart) or a `stack` to check",
            ));
        };
        let (ws, held) = k.world_stack(b)?;
        let raw = serde_json::to_value(&ws).expect("plain data");
        (ws, "built".to_string(), raw, held)
    };
    if ws.format != sse_world::FORMAT {
        return Err(err(
            "bad_world_stack",
            format!("format {} is not {}", ws.format, sse_world::FORMAT),
        ));
    }
    let issue = |i: &sse_world::Issue| serde_json::json!({"at": i.at, "message": i.message});
    let (notes, problems) = ws.physics_notes();
    Ok(Response::WorldStackRead {
        body: ws.body.clone(),
        source,
        ladder: ws
            .ladder()
            .iter()
            .map(|l| serde_json::to_value(l).expect("plain data"))
            .collect(),
        invalid: ws.validate().iter().map(issue).collect(),
        problems: problems.iter().map(issue).collect(),
        notes,
        held,
        stack: raw,
    })
}

/// Light from bodies (O2): the Solar System fixture or given conditions.
pub(crate) fn read_light(
    fixture: Option<&str>,
    bodies: Option<Vec<sse_light::emit::Conditions>>,
) -> Out {
    let light_model = light_model();
    let model = &*light_model;
    let (source, conds) = match (fixture, bodies) {
        (_, Some(list)) => ("given".to_string(), list),
        (Some("solar-system"), None) => (
            "fixture:solar-system".to_string(),
            sse_light::emit::solar_system().bodies,
        ),
        (f, None) => {
            return Err(err(
                "no_light",
                format!(
                    "no light for {}; fixtures: solar-system, or give bodies",
                    f.unwrap_or("(nothing asked)")
                ),
            ))
        }
    };
    let lit = sse_light::emit::publish_all(&conds, model).map_err(|e| err("bad_conditions", e))?;
    let t = &model.table;
    Ok(Response::LightRead {
        source,
        table: serde_json::json!({ "bands": t.bands, "visible_slices": t.visible_slices, "lines": t.lines }),
        bodies: lit
            .iter()
            .map(|b| serde_json::to_value(b).expect("plain data"))
            .collect(),
    })
}

/// GP4: a showcase pair of stars, pack data (base-cosmology
/// `stars.showcase_pairs`): its two stars and orbit as they are now, and how
/// its hole is seen. What feeds the hole is the pair's own flow (`pair_now`),
/// never a stated rate.
#[derive(serde::Deserialize)]
struct ShowcasePair {
    address: String,
    name: String,
    #[serde(default)]
    about: Option<String>,
    /// The fed star (a black hole) and its partner.
    hole: sse_time::flow::PairStar,
    donor: sse_time::flow::PairStar,
    period_days: f64,
    #[serde(default)]
    eccentricity: f64,
    viewer: ShowcaseViewer,
}

#[derive(serde::Deserialize)]
struct ShowcaseViewer {
    distance_pc: f64,
    tilt_deg: f64,
}

/// The Black holes view's bodies: the pack's showcase pairs, each fed by its
/// partner as the pair's state gives, then the design's two galactic holes
/// (`sse_light::scenario::fixtures`, a quasar and a starved nucleus). The
/// light crate's own stellar column stays only as its tests' reference.
fn black_hole_fixtures() -> Result<Vec<sse_light::paths::PathsAsk>, String> {
    use sse_core::quantity::consts::{AU, DAY, G};
    use sse_light::feed::{Compact, FeedSource};
    let cosmology = sse_physics::settings("cosmology")
        .ok_or("no pack in the stack provides cosmology settings")?;
    let rows = serde_json::to_value(&cosmology)
        .map_err(|e| e.to_string())?
        .pointer("/stars/showcase_pairs")
        .cloned()
        .unwrap_or(serde_json::Value::Array(vec![]));
    let rows: Vec<ShowcasePair> =
        serde_json::from_value(rows).map_err(|e| format!("stars.showcase_pairs: {e}"))?;
    let msun = sse_physics::constant_or_base("M_sun").ok_or("no M_sun")?;
    let pc = sse_physics::constant_or_base("pc").ok_or("no pc")?;
    let mut out = vec![];
    for r in rows {
        // The orbit from its period (Kepler's third law).
        let total = (r.hole.mass_msun + r.donor.mass_msun) * msun;
        let p = r.period_days * DAY;
        let pi = sse_core::math::PI;
        let sep_m = sse_core::math::cbrt(G * total * p * p / (4.0 * pi * pi));
        let pair = sse_time::flow::PairNow {
            a: r.hole.clone(),
            b: r.donor.clone(),
            separation_au: sep_m / AU,
            eccentricity: r.eccentricity,
        };
        let read = sse_time::flow::flows_now(&[pair], &pair_settings(None), &feed_disc)
            .map_err(|e| format!("{}: {e}", r.address))?;
        let flow = read.flows.first();
        let fill = flow.map_or(0.0, |f| f.fill[1]);
        let feed = flow
            .and_then(|f| f.stream.as_ref())
            .map(|s| FeedSource::Companion {
                rate_kg_s: s.rate_msun_yr * msun / (365.25 * DAY),
                separation_m: sep_m,
                donor_mass_kg: r.donor.mass_msun * msun,
                donor: Some(format!("{} overflowing its lobe", r.donor.address)),
            });
        let mut about = r.about.unwrap_or_default();
        if feed.is_none() {
            about.push_str(&format!(
                " Its partner fills {:.0} percent of its lobe and passes no gas over it; the wind it is fed by waits for the massive-star winds block (fudge register F-GP3).",
                fill * 100.0
            ));
        }
        out.push(sse_light::paths::PathsAsk {
            address: r.address,
            name: Some(r.name),
            body: Compact {
                mass_kg: r.hole.mass_msun * msun,
                radius_m: 0.0,
                spin: 0.0,
                magnetic_moment_a_m2: 0.0,
            },
            feed,
            viewer: sse_light::paths::Viewer {
                distance_m: r.viewer.distance_pc * pc,
                tilt_deg: r.viewer.tilt_deg,
            },
            about: Some(about.trim().to_string()),
        });
    }
    let showcase = out.len();
    out.extend(
        sse_light::scenario::fixtures()
            .into_iter()
            .filter(|f| f.address != "fixture/stellar-hole"),
    );
    // The first showcase pair leads, as the view's first pick; the rest follow the galactic holes.
    if showcase > 1 {
        let rest: Vec<_> = out.drain(1..showcase).collect();
        out.extend(rest);
    }
    Ok(out)
}

/// Light near a mass (XO2, XO3): design 3.4's fixtures or given bodies.
pub(crate) fn read_light_paths(
    fixture: Option<&str>,
    bodies: Option<Vec<sse_light::paths::PathsAsk>>,
    table: bool,
) -> Out {
    let bad = |e: String| err("bad_light_paths", e);
    let (source, asks) = match (fixture, bodies) {
        (_, Some(list)) => ("given".to_string(), list),
        (Some("black-holes"), None) => (
            "fixture:black-holes".to_string(),
            black_hole_fixtures().map_err(bad)?,
        ),
        (f, None) => {
            return Err(bad(format!(
                "no light paths for {}; fixtures: black-holes, or give bodies",
                f.unwrap_or("(nothing asked)")
            )))
        }
    };
    let light = &light_model().table;
    let mut paths = vec![];
    for (i, a) in asks.iter().enumerate() {
        let p = sse_light::paths::read(a, light).map_err(|e| bad(format!("body {i}: {e}")))?;
        paths.push(serde_json::to_value(p).expect("plain data"));
    }
    let bend_table = if table {
        let t = sse_gravity::scenario::table();
        // Past the table's edge light bends by the weak-field block; its
        // answer there times that distance is the k of k / b.
        let edge = sse_gravity::bend::B_MAX;
        let far = sse_physics::run("sse.gravity.weak_bend", &[1.0, edge])
            .map_err(|e| bad(format!("far bend: {e}")))?[0];
        Some(serde_json::json!({
            "hash": t.hash().hex(),
            "rows": sse_gravity::bend::ROWS,
            "cols": sse_gravity::bend::COLS,
            "row_length": sse_gravity::bend::COLS + 4,
            "far_bend": far * edge,
            "flat": t.flat(),
        }))
    } else {
        None
    };
    Ok(Response::LightPathsRead {
        source,
        paths,
        bend_table,
    })
}

/// Sensing (O9).
pub(crate) fn detect(
    targets: Vec<serde_json::Value>,
    sensors: Vec<sse_sense::Sensor>,
    radar: Option<sse_sense::Radar>,
    bands: Vec<sse_sense::RangeBand>,
    sheet: &sse_reference::Reference,
) -> Out {
    let nature = match (sheet.constant("G"), sheet.constant("mu0")) {
        (Some(g), Some(mu0)) => Some(sse_sense::Nature { g, mu0 }),
        _ => None,
    };
    #[derive(serde::Deserialize)]
    struct Lit {
        #[serde(default)]
        conditions: Option<sse_light::emit::Conditions>,
        #[serde(default)]
        light: Option<sse_light::LightDescription>,
    }
    #[derive(serde::Deserialize)]
    struct Near {
        address: String,
        #[serde(flatten)]
        lit: Lit,
        distance_m: f64,
        separation_rad: f64,
    }
    #[derive(serde::Deserialize)]
    struct T {
        address: String,
        #[serde(flatten)]
        lit: Lit,
        distance_m: f64,
        #[serde(default)]
        extinction_av: f64,
        #[serde(default)]
        neighbours: Vec<Near>,
        #[serde(default)]
        magnetic_moment_a_m2: f64,
        #[serde(default)]
        mass_kg: f64,
        #[serde(default)]
        radar_cross_section_m2: Option<f64>,
    }
    let light_model = light_model();
    let model = &*light_model;
    let light_of = |l: Lit, what: &str| -> Result<sse_light::LightDescription, Response> {
        match (l.conditions, l.light) {
            (Some(c), _) => Ok(sse_light::emit::describe(&c, model)
                .map_err(|e| err("bad_conditions", e))?
                .0),
            (None, Some(d)) => Ok(d),
            (None, None) => Err(err(
                "bad_sensing",
                format!("{what}: give conditions or light"),
            )),
        }
    };
    let mut detections = vec![];
    for (n, v) in targets.into_iter().enumerate() {
        let t: T = serde_json::from_value(v)
            .map_err(|e| err("bad_sensing", format!("target {n}: {e}")))?;
        let mut neighbours = vec![];
        for nb in t.neighbours {
            neighbours.push(sse_sense::Neighbour {
                light: light_of(nb.lit, &nb.address)?,
                address: nb.address,
                distance_m: nb.distance_m,
                separation_rad: nb.separation_rad,
            });
        }
        // A target seen only on the field channels needs no light: it is dark.
        let fields_only = t.lit.conditions.is_none()
            && t.lit.light.is_none()
            && (t.magnetic_moment_a_m2 > 0.0 || t.mass_kg > 0.0);
        let light = if fields_only {
            sse_light::LightDescription::new(&t.address)
        } else {
            light_of(t.lit, &t.address)?
        };
        let seen = sse_sense::Seen {
            light,
            address: t.address,
            distance_m: t.distance_m,
            extinction_av: t.extinction_av,
            neighbours,
            magnetic_moment_a_m2: t.magnetic_moment_a_m2,
            mass_kg: t.mass_kg,
            radar_cross_section_m2: t.radar_cross_section_m2,
        };
        for s in &sensors {
            let d = sse_sense::detect_with(&seen, s, &model.table, nature.as_ref())
                .map_err(|e| err("bad_sensing", e))?;
            let mut v = serde_json::to_value(&d).expect("plain data");
            if !bands.is_empty() {
                let label = |x: f64| {
                    sse_sense::band_of(x, &bands)
                        .map(|b| serde_json::Value::String(b.label.clone()))
                        .unwrap_or(serde_json::Value::Null)
                };
                v["distance_band"] = label(seen.distance_m);
                v["range_band"] = label(d.range_m);
            }
            detections.push(v);
        }
    }
    let radar =
        radar.map(|r| serde_json::to_value(sse_sense::radar_ranges(&r)).expect("plain data"));
    Ok(Response::Detected { detections, radar })
}

/// Air optics (Rayleigh scattering) for planets' air.
pub(crate) fn read_air_optics(
    airs: Vec<sse_light::air::Air>,
    wavelengths_m: Option<Vec<f64>>,
) -> Out {
    let light_model = light_model();
    let table = &light_model.table;
    let wl = wavelengths_m.unwrap_or_else(|| vec![680e-9, 550e-9, 440e-9]);
    if wl.iter().any(|&l| !(1e-8..=1e-3).contains(&l)) {
        return Err(err(
            "bad_air",
            "wavelengths must lie between 10 nm and 1 mm",
        ));
    }
    let mut out = vec![];
    for a in &airs {
        let o = sse_light::air::optics(a, &wl, table).map_err(|e| err("bad_air", e))?;
        out.push(serde_json::to_value(o).expect("plain data"));
    }
    Ok(Response::AirOpticsRead { airs: out })
}

/// Light through gas (ND2), with the colour to the eye before and after.
pub(crate) fn read_bows(items: Vec<serde_json::Value>) -> Out {
    #[derive(serde::Deserialize)]
    struct In {
        id: String,
        #[serde(default)]
        n: Option<f64>,
        kind: String,
        /// Or a substance on the sheet and the colour to read it at.
        #[serde(default)]
        substance: Option<String>,
        #[serde(default)]
        wavelength_m: Option<f64>,
    }
    let sheet = sse_reference::Reference::base();
    let mut out = vec![];
    for (i, v) in items.into_iter().enumerate() {
        let bad = |e: String| err("bad_bow", format!("item {i}: {e}"));
        let x: In = serde_json::from_value(v).map_err(|e| bad(e.to_string()))?;
        let n = match (x.n, &x.substance) {
            (Some(n), _) => n,
            (None, Some(s)) => {
                let phase = if x.kind == "crystal" {
                    "solid"
                } else {
                    "liquid"
                };
                sse_light::scatter::sheet_index(&sheet, s, phase, x.wavelength_m.unwrap_or(5.5e-7))
                    .map_err(bad)?
                    .0
            }
            (None, None) => return Err(bad("give n, or a substance on the sheet".into())),
        };
        let b = sse_light::bows::bows(&x.id, n, &x.kind).map_err(bad)?;
        out.push(serde_json::to_value(b).expect("plain data"));
    }
    Ok(Response::BowsRead { items: out })
}

/// Phase tables per kind of particle (K-e), by Mie theory.
pub(crate) fn read_scattering(items: Vec<sse_light::scatter::Particle>) -> Out {
    let mut out = vec![];
    for (i, p) in items.iter().enumerate() {
        let bad = |e: String| err("bad_particle", format!("item {i}: {e}"));
        let s = sse_light::scatter::scattering(p).map_err(bad)?;
        out.push(serde_json::to_value(s).expect("plain data"));
    }
    Ok(Response::ScatteringRead { items: out })
}

/// The colour of light inside a world's shadow (VP-L3).
pub(crate) fn read_shadow_light(
    items: Vec<sse_light::shadow::ShadowAsk>,
    sheet: &sse_reference::Reference,
) -> Out {
    let base;
    let sheet = if sheet.row("constants", "c").is_some() {
        sheet
    } else {
        base = sse_reference::Reference::base();
        &base
    };
    let table = light_table();
    let mut out = vec![];
    for (i, a) in items.iter().enumerate() {
        let bad = |e: String| err("bad_shadow", format!("item {i}: {e}"));
        let s = sse_light::shadow::shadow_light(a, &table, sheet).map_err(bad)?;
        out.push(serde_json::to_value(s).expect("plain data"));
    }
    Ok(Response::ShadowLightRead { items: out })
}

/// An eclipse from the ground: the light left here and across the sky.
pub(crate) fn read_eclipse(items: Vec<sse_light::eclipse::EclipseAsk>) -> Out {
    let mut out = vec![];
    for (i, a) in items.iter().enumerate() {
        let e = sse_light::eclipse::eclipse(a)
            .map_err(|e| err("bad_eclipse", format!("item {i}: {e}")))?;
        out.push(serde_json::to_value(e).expect("plain data"));
    }
    Ok(Response::EclipseRead { items: out })
}

pub(crate) fn fog_of_war(seats: Vec<serde_json::Value>) -> Out {
    #[derive(serde::Deserialize)]
    struct FitAsk {
        tech: String,
        hull_length_m: f64,
    }
    #[derive(serde::Deserialize)]
    struct Seat {
        seat: String,
        #[serde(default)]
        sensors: Option<Vec<sse_sense::Sensor>>,
        #[serde(default)]
        fit: Option<FitAsk>,
        #[serde(default)]
        own: Option<sse_sense::fog::Craft>,
        #[serde(default)]
        contacts: Vec<sse_sense::fog::Contact>,
    }
    let light_model = light_model();
    let model = &*light_model;
    let fits = sse_sense::fog::base_fits().map_err(|e| err("bad_light", e))?;
    let mut out = vec![];
    for (n, v) in seats.into_iter().enumerate() {
        let bad = |e: String| err("bad_seat", format!("seat {n}: {e}"));
        let s: Seat = serde_json::from_value(v).map_err(|e| bad(e.to_string()))?;
        let sensors = match (s.sensors, s.fit) {
            (Some(x), _) => x,
            (None, Some(f)) => {
                sse_sense::fog::default_fit(&fits, &f.tech, f.hull_length_m).map_err(bad)?
            }
            (None, None) => {
                return Err(bad(
                    "give sensors, or fit {tech, hull_length_m} for the default set".into(),
                ))
            }
        };
        let noticed = match &s.own {
            Some(c) => Some(sse_sense::fog::noticed_to(c, &sensors, model).map_err(bad)?),
            None => None,
        };
        let marks = s
            .contacts
            .iter()
            .map(|c| sse_sense::fog::mark(c, &sensors, model))
            .collect::<Result<Vec<_>, _>>()
            .map_err(bad)?;
        out.push(serde_json::json!({
            "seat": s.seat,
            "sensors": sensors,
            "noticed_to_m": noticed,
            "marks": marks,
        }));
    }
    Ok(Response::FogRead { seats: out })
}

pub(crate) fn read_limb(discs: Vec<serde_json::Value>) -> Out {
    #[derive(serde::Deserialize)]
    struct In {
        #[serde(default)]
        teff_k: Option<f64>,
        #[serde(default)]
        minnaert_k: Option<Vec<f64>>,
        #[serde(default)]
        mu0: Option<f64>,
        mus: Vec<f64>,
        #[serde(default)]
        wavelengths_m: Option<Vec<f64>>,
    }
    let light_model = light_model();
    let table = &light_model.table;
    let eye = table
        .eye
        .as_ref()
        .ok_or_else(|| err("bad_light", "the light table has no eye"))?;
    let mut out = vec![];
    for (n, v) in discs.into_iter().enumerate() {
        let bad = |e: String| err("bad_disc", format!("disc {n}: {e}"));
        let i: In = serde_json::from_value(v).map_err(|e| bad(e.to_string()))?;
        let points = match (i.teff_k, i.minnaert_k) {
            (Some(t), None) => {
                let wl = i.wavelengths_m.unwrap_or_else(|| eye.wavelengths_m());
                sse_light::limb::glowing(t, &i.mus, &wl, eye).map_err(bad)?
            }
            (None, Some(k)) => {
                sse_light::limb::lit(&k, i.mu0.unwrap_or(1.0), &i.mus).map_err(bad)?
            }
            _ => {
                return Err(bad(
                    "give teff_k for a glowing disc or minnaert_k for a lit one".into(),
                ))
            }
        };
        out.push(serde_json::json!({
            "points": points,
            "references": sse_light::limb::references(),
        }));
    }
    Ok(Response::LimbRead { discs: out })
}

pub(crate) fn effect_at_range(
    asks: Vec<sse_sense::reach::Ask>,
    sheet: &sse_reference::Reference,
) -> Out {
    // The stack's sheet when it carries nature's constants, else the base.
    let base;
    let sheet = if sheet.row("constants", "c").is_some() {
        sheet
    } else {
        base = sse_reference::Reference::base();
        &base
    };
    let mut effects = vec![];
    for (n, a) in asks.iter().enumerate() {
        let bad = |e: String| err("bad_ask", format!("ask {n}: {e}"));
        let e = sse_sense::reach::effect_at_range(a, sheet).map_err(bad)?;
        effects.push(serde_json::to_value(e).map_err(|e| bad(e.to_string()))?);
    }
    Ok(Response::EffectsAtRange { effects })
}

/// The Hazard map's reading (XO18): explicit asks, or a measured Solar
/// System body.
pub(crate) fn hazard_map(
    asks: Vec<sse_hazard::Ask>,
    fixture: Option<&str>,
    body: Option<&str>,
    ship: Option<sse_hazard::Ship>,
    line: Option<&str>,
    sheet: &sse_reference::Reference,
) -> Out {
    let base;
    let sheet = if sheet.row("constants", "c").is_some() {
        sheet
    } else {
        base = sse_reference::Reference::base();
        &base
    };
    let bad = |e: String| err("bad_hazard", e);
    let line: sse_hazard::Line = match line {
        None => sse_hazard::Line::Equator,
        Some(l) => serde_json::from_value(serde_json::Value::String(l.into()))
            .map_err(|_| bad(format!("no line {l}; lines: equator, poles")))?,
    };
    let asks: Vec<sse_hazard::Ask> = match (fixture, body, asks.is_empty()) {
        (Some("solar-system"), Some(b), true) => {
            vec![sse_hazard::solar_system_ask(b, ship, line, sheet).map_err(bad)?]
        }
        (Some(f), _, _) if f != "solar-system" => {
            return Err(bad(format!(
                "no hazard fixture {f}; fixtures: solar-system, with body"
            )))
        }
        (None, None, false) => asks,
        _ => return Err(bad("give asks, or fixture: solar-system with a body".into())),
    };
    let mut maps = vec![];
    for (n, a) in asks.iter().enumerate() {
        let m = sse_hazard::hazard_map(a, sheet).map_err(|e| bad(format!("ask {n}: {e}")))?;
        maps.push(serde_json::to_value(m).expect("serialisable"));
    }
    Ok(Response::HazardMaps { maps })
}

pub(crate) fn light_through_gas(
    passages: Vec<serde_json::Value>,
    sheet: &sse_reference::Reference,
) -> Out {
    use sse_light::gas::{pass, GasOptics, Passage};
    // The stack's sheet when it carries nature's constants, else the base
    // sheet (as the light table does for its gases).
    let base;
    let sheet = if sheet.row("constants", "c").is_some() {
        sheet
    } else {
        base = sse_reference::Reference::base();
        &base
    };
    #[derive(serde::Deserialize)]
    struct In {
        #[serde(flatten)]
        passage: Passage,
        #[serde(default)]
        light: Option<sse_light::LightDescription>,
        #[serde(default)]
        t_k: Option<f64>,
        #[serde(default)]
        wavelengths_m: Option<Vec<f64>>,
        /// TA2: layers of particles (haze, cloud) under the gas, bottom
        /// first, over a floor of one reflectance; what they send back is
        /// `reflected`.
        #[serde(default)]
        particles: Vec<sse_light::haze::Particles>,
        #[serde(default)]
        floor: f64,
    }
    let light_model = light_model();
    let table = &light_model.table;
    let eye = table
        .eye
        .as_ref()
        .ok_or_else(|| err("bad_light", "the light table has no eye"))?;
    let eye_wl = eye.wavelengths_m();
    let mut out = vec![];
    for (n, v) in passages.into_iter().enumerate() {
        let bad = |e: String| err("bad_gas", format!("passage {n}: {e}"));
        let i: In = serde_json::from_value(v).map_err(|e| bad(e.to_string()))?;
        let sample = |wl: &[f64]| -> Result<Vec<f64>, Response> {
            match (&i.light, i.t_k) {
                (Some(d), _) => Ok(wl
                    .iter()
                    .map(|l| sse_light::spectral_luminosity(d, *l, table))
                    .collect()),
                (None, Some(t)) if t > 0.0 => {
                    Ok(wl.iter().map(|l| sse_light::planck(*l, t)).collect())
                }
                _ => Err(bad(
                    "give light (a light description) or t_k (a black body above 0 K)".into(),
                )),
            }
        };
        let mut gases: Vec<GasOptics> = vec![];
        for layer in &i.passage.layers {
            for a in &layer.gases {
                if !gases.iter().any(|g| g.gas == a.gas) {
                    gases.push(GasOptics::from_sheet(sheet, &a.gas).map_err(bad)?);
                }
            }
        }
        let wl = match &i.wavelengths_m {
            Some(w) => {
                if w.is_empty() || w.iter().any(|l| !(1e-8..=1e-3).contains(l)) {
                    return Err(bad("wavelengths must lie between 10 nm and 1 mm".into()));
                }
                w.clone()
            }
            None => eye_wl.clone(),
        };
        let light = sample(&wl)?;
        let passed = pass(&i.passage, &gases, &wl, &light, sheet).map_err(bad)?;
        let (seen_in, seen_out) = if i.wavelengths_m.is_some() {
            let l = sample(&eye_wl)?;
            let p = pass(&i.passage, &gases, &eye_wl, &l, sheet).map_err(bad)?;
            (l, p.light_out)
        } else {
            (passed.light_in.clone(), passed.light_out.clone())
        };
        let colour_in = sse_light::colour::colour_of(eye, &seen_in).map_err(bad)?;
        let colour_out = sse_light::colour::colour_of(eye, &seen_out).map_err(bad)?;
        let mut o = serde_json::json!({
            "passed": passed,
            "colour_in": colour_in,
            "colour_out": colour_out,
            "colour_references": sse_light::colour::references(eye),
        });
        if !i.particles.is_empty() {
            let r = sse_light::haze::reflect(sheet, eye, &i.particles, i.floor, &seen_in)
                .map_err(bad)?;
            o["reflected"] = serde_json::to_value(r).map_err(|e| bad(e.to_string()))?;
        }
        out.push(o);
    }
    Ok(Response::GasPassed { passages: out })
}

/// Spectrum as it reaches an observer (O12).
pub(crate) fn read_spectrum(
    targets: Vec<serde_json::Value>,
    observer: Option<serde_json::Value>,
) -> Out {
    use sse_light::observe::*;
    #[derive(serde::Deserialize)]
    struct In {
        #[serde(default)]
        conditions: Option<sse_light::emit::Conditions>,
        #[serde(default)]
        light: Option<sse_light::LightDescription>,
        #[serde(default)]
        radial_velocity_m_s: f64,
        #[serde(default)]
        photosphere_k: Option<f64>,
    }
    #[derive(serde::Deserialize)]
    struct T {
        address: String,
        #[serde(default)]
        name: Option<String>,
        distance_m: f64,
        components: Vec<In>,
    }
    let light_model = light_model();
    let model = &*light_model;
    let o: Observer = match observer {
        Some(v) => {
            serde_json::from_value(v).map_err(|e| err("bad_spectrum", format!("observer: {e}")))?
        }
        None => Observer {
            coverage: vec![],
            resolving_power: 5000.0,
        },
    };
    let mut spectra = vec![];
    for (n, v) in targets.into_iter().enumerate() {
        let t: T = serde_json::from_value(v)
            .map_err(|e| err("bad_spectrum", format!("target {n}: {e}")))?;
        let mut comps = vec![];
        for (k, c) in t.components.into_iter().enumerate() {
            let (light, photo) = match (c.conditions, c.light) {
                (Some(cond), _) => {
                    let (d, facts) = sse_light::emit::describe(&cond, model)
                        .map_err(|e| err("bad_conditions", e))?;
                    // A glowing photosphere (2000 K or hotter) shows absorption lines.
                    let tk = facts.effective_temperature_k;
                    (
                        d,
                        c.photosphere_k
                            .or(if cond.own_luminosity_w > 0.0 && tk >= 2000.0 {
                                Some(tk)
                            } else {
                                None
                            }),
                    )
                }
                (None, Some(d)) => (d, c.photosphere_k),
                (None, None) => {
                    return Err(err(
                        "bad_spectrum",
                        format!("target {n} component {k}: give conditions or light"),
                    ))
                }
            };
            comps.push(Component {
                light,
                radial_velocity_m_s: c.radial_velocity_m_s,
                photosphere_k: photo,
            });
        }
        let tg = Target {
            address: t.address,
            name: t.name,
            distance_m: t.distance_m,
            components: comps,
        };
        let s = observe(&tg, &o, &model.table).map_err(|e| err("bad_spectrum", e))?;
        spectra.push(serde_json::to_value(s).expect("plain data"));
    }
    Ok(Response::SpectrumRead { spectra })
}

/// The field model's settings, with the electron's constants from the data sheet.
pub(crate) fn field_settings(sheet: &sse_reference::Reference) -> sse_field::Settings {
    let electron = match (
        sheet.constant("m_e"),
        sheet.constant("e"),
        sheet.constant("eps0"),
    ) {
        (Some(mass_kg), Some(charge_c), Some(eps0)) => Some(sse_field::Electron {
            mass_kg,
            charge_c,
            eps0,
        }),
        _ => None,
    };
    sse_field::Settings {
        electron,
        ..sse_field::Settings::default()
    }
}

/// What stops the wind at each body (MF6 part 1), its shielding (MF7) and
/// belts (MF7 part 2, with the electron's constants from the data sheet).
pub(crate) fn read_field(
    bodies: Vec<serde_json::Value>,
    fixture: Option<&str>,
    sheet: &sse_reference::Reference,
) -> Out {
    let set = field_settings(sheet);
    match (fixture, bodies.is_empty()) {
        (Some("solar-system"), true) => {
            let mp = sheet
                .constant("m_p")
                .ok_or_else(|| err("bad_field", "the data sheet has no proton mass"))?;
            // Kept (stage `field.solar_system`): the same answer every time
            // the screens ask (audit `slow-work-2026-12-06` item 13).
            let kept = sse_kept::get::<sse_field::SolarSystem>(&(&set, mp));
            let all = kept
                .as_ref()
                .as_ref()
                .map_err(|e| err("bad_field", e.clone()))?;
            let out = all
                .0
                .iter()
                .map(|b| {
                    let mut v = serde_json::to_value(&b.read).expect("serialisable");
                    v["name"] = serde_json::Value::String(b.name.clone());
                    v["field"] = serde_json::to_value(&b.field).expect("serialisable");
                    v["wind_field"] = serde_json::to_value(&b.wind_field).expect("serialisable");
                    v
                })
                .collect();
            return Ok(Response::FieldRead { bodies: out });
        }
        (Some(f), _) => {
            return Err(err(
                "bad_field",
                format!("no field fixture {f}; fixtures: solar-system, given without bodies"),
            ))
        }
        (None, true) => return Err(err("bad_field", "give bodies or fixture: solar-system")),
        _ => {}
    }
    let mut out = vec![];
    for (n, v) in bodies.into_iter().enumerate() {
        let b: sse_field::Body =
            serde_json::from_value(v).map_err(|e| err("bad_field", format!("body {n}: {e}")))?;
        let f = sse_kept::get::<sse_field::Read>(&(&b, &set));
        let f = f
            .as_ref()
            .as_ref()
            .map_err(|e| err("bad_field", e.clone()))?;
        out.push(serde_json::to_value(f).expect("serialisable"));
    }
    Ok(Response::FieldRead { bodies: out })
}

/// Magnitudes in photometric bands, through dust (night sky Y2, light side).
pub(crate) fn read_photometry(stars: Vec<serde_json::Value>, bands: Vec<String>) -> Out {
    use sse_light::photometry::*;
    #[derive(serde::Deserialize)]
    struct In {
        #[serde(flatten)]
        photosphere: Photosphere,
        #[serde(flatten)]
        sight: Sight,
    }
    let table = light_table();
    let pb = bands_of(&table, &bands).map_err(|e| err("bad_photometry", e))?;
    let mut out = vec![];
    for (n, v) in stars.into_iter().enumerate() {
        let s: In = serde_json::from_value(v)
            .map_err(|e| err("bad_photometry", format!("star {n}: {e}")))?;
        let p = star_photometry(&s.photosphere, &s.sight, &pb)
            .map_err(|e| err("bad_photometry", format!("star {n}: {e}")))?;
        out.push(serde_json::to_value(p).expect("plain data"));
    }
    Ok(Response::PhotometryRead {
        stars: out,
        references: references()
            .into_iter()
            .map(|r| serde_json::to_value(r).expect("plain data"))
            .collect(),
    })
}

/// Stellar activity (O10).
pub(crate) fn read_activity(
    stars: Vec<serde_json::Value>,
    seed: Option<&str>,
    at_s: Option<sse_core::time::Seconds>,
    window: Option<serde_json::Value>,
    prominences: Option<serde_json::Value>,
) -> Out {
    use sse_activity::*;
    use sse_core::time::Instant;
    /// GP5: the star's nearest partner, so its spin can be held to their
    /// orbit by tides (the period from `sse.orbit.period`).
    #[derive(serde::Deserialize)]
    struct Partner {
        semi_major_axis_m: f64,
        mass_kg: f64,
    }
    #[derive(serde::Deserialize)]
    struct Item {
        #[serde(flatten)]
        star: Star,
        #[serde(default)]
        targets: Vec<Target>,
        #[serde(default)]
        partner: Option<Partner>,
    }
    #[derive(serde::Deserialize)]
    struct Window {
        #[serde(deserialize_with = "sse_core::time::seconds")]
        from_s: Instant,
        #[serde(deserialize_with = "sse_core::time::seconds")]
        to_s: Instant,
        #[serde(default = "min_e")]
        min_energy_j: f64,
    }
    fn min_e() -> f64 {
        1e25
    }
    let seed = sse_core::Seed::from_text(seed.unwrap_or("sse4"));
    let set = Settings::default();
    let window: Option<Window> = window
        .map(|w| serde_json::from_value(w).map_err(|e| err("bad_activity", format!("window: {e}"))))
        .transpose()?;
    #[derive(serde::Deserialize)]
    struct Span {
        from_s: f64,
        to_s: f64,
    }
    let span: Option<Span> = prominences
        .map(|w| {
            serde_json::from_value(w).map_err(|e| err("bad_activity", format!("prominences: {e}")))
        })
        .transpose()?;
    let mut out = vec![];
    for (n, v) in stars.into_iter().enumerate() {
        let mut it: Item =
            serde_json::from_value(v).map_err(|e| err("bad_activity", format!("star {n}: {e}")))?;
        if let (None, Some(p)) = (it.star.companion_period_s, &it.partner) {
            if p.semi_major_axis_m > 0.0 && p.mass_kg > 0.0 {
                let got = sse_physics::run(
                    "sse.orbit.period",
                    &[p.semi_major_axis_m, it.star.mass_kg + p.mass_kg],
                )
                .map_err(|e| err("bad_activity", format!("star {n}: partner: {e}")))?;
                it.star.companion_period_s = got.first().copied();
            }
        }
        let a = activity(&seed, &it.star, &set).map_err(|e| err("bad_activity", e))?;
        let age = match at_s {
            Some(t) => t.0,
            None => Instant::from_seconds_f64(it.star.age_s)
                .map_err(|e| err("bad_activity", format!("star {n}: age: {e}")))?,
        };
        let mo = moment(&a, age, &set).map_err(|e| err("bad_activity", e))?;
        let fl = match &window {
            Some(w) => Some(
                flares(
                    &seed,
                    &a,
                    w.from_s,
                    w.to_s,
                    w.min_energy_j,
                    &it.targets,
                    &set,
                )
                .map_err(|e| err("bad_activity", e))?,
            ),
            None => None,
        };
        let mut one = serde_json::json!({ "activity": a, "moment": mo, "flares": fl });
        if let Some(w) = &span {
            let p = prominence::prominences(
                &seed,
                &it.star,
                &a,
                w.from_s,
                w.to_s,
                &prominence::ProminenceSettings::default(),
                &set,
            )
            .map_err(|e| err("bad_activity", e))?;
            one["prominences"] = serde_json::to_value(p).expect("plain data");
            // SG7: the active regions over the same span (the spots, and where flares and prominences sit).
            let g = regions::regions(&seed, &a, w.from_s, w.to_s, &set)
                .map_err(|e| err("bad_activity", e))?;
            one["regions"] = serde_json::to_value(g).expect("plain data");
        }
        out.push(one);
    }
    Ok(Response::ActivityRead { stars: out })
}

/// A star's light now and its light curve (XO19).
pub(crate) fn read_light_curve(
    stars: Vec<serde_json::Value>,
    seed: Option<&str>,
    at_s: Option<sse_core::time::Instant>,
    from_s: Option<sse_core::time::Instant>,
    to_s: Option<sse_core::time::Instant>,
    samples: usize,
) -> Out {
    use sse_activity::pulse::*;
    use sse_core::time::Instant;
    let bad = |e: String| err("bad_light_curve", e);
    if samples > MAX_SAMPLES {
        return Err(bad(format!("at most {MAX_SAMPLES} samples")));
    }
    let span = match (from_s, to_s, samples) {
        (_, _, 0) => None,
        (Some(a), Some(b), n) if b.since(a) >= 0.0 => Some((a, b.since(a), n)),
        (Some(_), Some(_), _) => return Err(bad("to_s comes before from_s".into())),
        _ => return Err(bad("samples need from_s and to_s".into())),
    };
    let seed = sse_core::Seed::from_text(seed.unwrap_or("sse4"));
    let set = sse_activity::Settings::default();
    let table = light_table();
    let vis = table.band("visible").map(|b| (b.from_m, b.to_m));
    let visible = |r_m: f64, t_k: f64| -> Option<f64> {
        let (a, b) = vis?;
        let p = sse_light::Part::Thermal {
            t_k,
            area_m2: 4.0 * sse_core::math::PI * r_m * r_m,
            emissivity: 1.0,
            cause: "photosphere".into(),
        };
        Some(sse_light::part_power(&p, a, b, &table))
    };
    let mut out = vec![];
    for (n, mut v) in stars.into_iter().enumerate() {
        let assumed_z = v.get("metallicity_z").is_none();
        if assumed_z {
            v["metallicity_z"] = serde_json::json!(crate::adopt::DEFAULT_Z);
        }
        let s: PulseStar = serde_json::from_value(v).map_err(|e| bad(format!("star {n}: {e}")))?;
        let mut p = pulsation(&seed, &s).map_err(bad)?;
        if assumed_z {
            p.stand_ins
                .push("no metal content was given, so the Sun's is assumed".into());
        }
        let at = match at_s {
            Some(t) => t,
            None => Instant::from_seconds_f64(s.star.age_s)
                .map_err(|e| bad(format!("star {n}: age: {e}")))?,
        };
        let now = state_at(&p, &s, at).map_err(bad)?;
        let ln = light_now(&seed, &s, &p, &now, &set).map_err(bad)?;
        let curve = p.modes.first().map(|md| {
            let ph = phase_at(md, at);
            serde_json::json!({
                "period_s": md.period_s,
                "phase_offset": md.phase_offset,
                "phase": ph,
                "epoch_s": now.at_s - ph * md.period_s,
                "light_peak_to_peak": p.light_peak_to_peak,
                "visible_peak_to_peak_mag": p.visible_peak_to_peak_mag,
                "modes": p.modes.len(),
            })
        });
        let mut one = serde_json::json!({
            "address": s.star.address,
            "pulsation": p,
            "now": now,
            "light_now": ln,
            "light_curve": curve,
        });
        if let Some((a, len, k)) = span {
            let base = visible(s.star.radius_m, s.star.teff_k);
            let mut rows = Vec::with_capacity(k);
            for i in 0..k {
                let f = if k > 1 {
                    i as f64 / (k - 1) as f64
                } else {
                    0.0
                };
                let t = a.after(len * f).map_err(|e| bad(format!("sample: {e}")))?;
                let st = state_at(&p, &s, t).map_err(bad)?;
                let vis_share = match (base, visible(st.radius_m, st.teff_k)) {
                    (Some(b), Some(x)) if b > 0.0 => Some(x / b),
                    _ => None,
                };
                rows.push(serde_json::json!({
                    "t_s": st.at_s,
                    "light": st.light,
                    "radius": st.radius,
                    "teff": st.teff,
                    "visible": vis_share,
                }));
            }
            one["samples"] = serde_json::Value::Array(rows);
        }
        out.push(one);
    }
    Ok(Response::LightCurveRead { stars: out })
}

/// Planet finding from afar (O13).
pub(crate) fn survey_planets(survey: serde_json::Value) -> Out {
    let sv: sse_survey::Survey =
        serde_json::from_value(survey).map_err(|e| err("bad_survey", e.to_string()))?;
    if sv.star.mass_kg <= 0.0 || sv.observer.distance_m <= 0.0 || sv.watch_s < 0.0 {
        return Err(err(
            "bad_survey",
            "star mass and observer distance must be positive, watch time not negative",
        ));
    }
    let result = sse_survey::run(&sv);
    Ok(Response::PlanetsSurveyed {
        result: serde_json::to_value(result).expect("plain data"),
    })
}

/// Nebulae at a date (O3).
#[allow(clippy::too_many_arguments)]
pub(crate) fn read_nebulae(
    at_s: f64,
    seed: Option<&str>,
    deaths: Option<Vec<sse_nebula::Death>>,
    planetary: Option<Vec<sse_nebula::PnInput>>,
    remnants: Option<Vec<sse_nebula::SnrInput>>,
    glows: Option<Vec<sse_nebula::GlowInput>>,
    giants: Option<Vec<sse_nebula::outflow::GiantInput>>,
    young: Option<Vec<sse_nebula::outflow::YoungStarInput>>,
) -> Out {
    use sse_nebula::*;
    let seed = sse_core::Seed::from_text(seed.unwrap_or("sse4"));
    let deaths: Vec<Death> = deaths.unwrap_or_default();
    let mut pns: Vec<PnInput> = deaths.iter().map(PnInput::from_death).collect();
    pns.extend(planetary.unwrap_or_default());
    let snrs: Vec<SnrInput> = remnants.unwrap_or_default();
    let gl: Vec<GlowInput> = glows.unwrap_or_default();
    let (mut nebulae, mut absent) = (vec![], vec![]);
    let mut put = |addr: &str, d: Result<Option<Descriptor>, String>| -> Result<(), Response> {
        match d.map_err(|e| err("bad_nebula", e))? {
            Some(d) => nebulae.push(serde_json::to_value(d).expect("plain data")),
            None => absent.push(addr.to_string()),
        }
        Ok(())
    };
    for p in &pns {
        put(
            &p.address,
            planetary_nebula(&seed, p, &PnSettings::default(), at_s),
        )?;
    }
    for p in &snrs {
        put(
            &p.address,
            supernova_remnant(&seed, p, &SnrSettings::default(), at_s),
        )?;
    }
    for p in &gl {
        put(&p.address, star_forming_glow(&seed, p, at_s))?;
    }
    let gi: Vec<outflow::GiantInput> = giants.unwrap_or_default();
    for p in &gi {
        put(&p.address, outflow::dust_shell(&seed, p, at_s))?;
    }
    let yo: Vec<outflow::YoungStarInput> = young.unwrap_or_default();
    for p in &yo {
        put(&p.address, outflow::young_jet(&seed, p, at_s))?;
    }
    Ok(Response::NebulaeRead {
        at_s,
        nebulae,
        absent,
    })
}

/// BX5: the flow between the stars of each pair at one of its ages.
pub(crate) fn pair_flow(
    node: sse_time::pair::Node,
    age_myr: f64,
    z: Option<f64>,
    seed: Option<String>,
    time: Option<&sse_time::epoch::TimeSettings>,
) -> Out {
    use sse_time::flow::flows_at;
    use sse_time::pair::*;
    if !(age_myr.is_finite() && age_myr >= 0.0) {
        return Err(err("bad_age", "age_myr must be an age of 0 or more"));
    }
    let time = time.ok_or_else(|| {
        err(
            "no_time_settings",
            "no pack in the stack provides time settings",
        )
    })?;
    let line = age_node(
        &node,
        z.unwrap_or(crate::adopt::DEFAULT_Z),
        age_myr,
        &[],
        &time.star,
        &time.pair_rules,
        &time.pair_settings(),
        &sse_core::Seed::from_text(seed.as_deref().unwrap_or("sse4")),
    )
    .map_err(|e| err("bad_pair", e))?;
    let read = flows_at(
        &line,
        age_myr,
        sse_time::flow::Around::of(&time.pair_settings()).map_err(|e| err("bad_pair", e))?,
        &feed_disc,
    )
    .map_err(|e| err("bad_pair", e))?;
    Ok(Response::PairFlowed {
        flows: serde_json::to_value(read).expect("plain data"),
    })
}

/// The disc round a fed star is the feed's (XO2): its edges, flows and
/// light; its temperatures are the thin disc's law, its rim warmed by the
/// inner disc's light (`sse.light.neighbour_heating`, grazing at the rim's
/// own flaring); thick past the limit and with jets where a flow launches
/// them (GP6).
fn feed_disc(ask: &sse_time::flow::DiscAsk) -> Option<sse_time::flow::Disc> {
    use sse_light::feed::*;
    use sse_time::flow::Disc;
    let feed = describe(&ask.feed).ok()?;
    let mass_kg = ask.feed.body.mass_kg;
    let (r_in, r_out) = (feed.disc.inner_m, feed.disc.outer_m);
    if r_out <= r_in {
        return None;
    }
    let t = |r: f64| sse_light::disc_temperature(mass_kg, feed.rate_kg_s, r_in, r);
    let au = sse_core::quantity::consts::AU;
    let strength = |k: FlowKind| {
        feed.flows
            .iter()
            .find(|f| f.kind == k)
            .map_or(0.0, |f| f.strength)
    };
    // Light leaving evenly (the hot flow's and the thick disc's) and the thin
    // disc's own, which leaves from its faces.
    let thin_w =
        strength(FlowKind::Thin) * feed.rate_kg_s * feed.efficiency * sse_light::C * sse_light::C;
    let round_w = (feed.luminosity_w - thin_w).max(0.0);
    // The rim's own heat, then warmed: the inner disc's light strikes the
    // rim's flared face at about 2/7 of its height over its radius (Chiang
    // and Goldreich 1997), the height from the gas's sound speed over its
    // orbital speed there.
    let rim_own = t(r_out);
    let cs = sse_core::math::sqrt(constant("k_B")? * rim_own.max(1.0) / (0.6 * constant("m_p")?));
    let vk = sse_core::math::sqrt(sse_core::quantity::consts::G * mass_kg / r_out);
    let h = cs / vk;
    let rim = sse_physics::run(
        "sse.light.neighbour_heating",
        &[rim_own, round_w + thin_w * 2.0 * h, r_out, 2.0 / 7.0 * h],
    )
    .map_or(rim_own, |v| v[0]);
    let table = light_table();
    let jet = jet(
        &feed,
        mass_kg,
        Surroundings {
            density_kg_m3: ask.around.density_kg_m3,
            sound_m_s: ask.around.sound_m_s,
        },
        ask.feeding_s,
        &table,
    )
    .ok()
    .flatten();
    let mut blocks = feed.blocks.clone();
    blocks.push("sse.light.neighbour_heating".into());
    let mut stand_ins = feed.stand_ins.clone();
    if let Some(j) = &jet {
        blocks.push("sse.outflow.jet".into());
        blocks.push("sse.outflow.jet_reach".into());
        stand_ins.extend(j.stand_ins.iter().cloned());
    }
    Some(Disc {
        inner_au: r_in / au,
        inner_set_by: serde_json::to_value(feed.disc.inner_set_by)
            .ok()?
            .as_str()?
            .to_string(),
        outer_au: r_out / au,
        hottest_k: t((49.0 / 36.0 * r_in).min(r_out)),
        rim_k: rim,
        luminosity_w: feed.luminosity_w,
        eddington_share: feed.eddington_share,
        flows: serde_json::to_value(&feed.flows).ok()?,
        round_w,
        thin_w,
        rim_own_k: rim_own,
        thick: feed
            .thick
            .as_ref()
            .and_then(|t| serde_json::to_value(t).ok()),
        jet: jet.as_ref().and_then(|j| serde_json::to_value(j).ok()),
        blocks,
        stand_ins,
    })
}

/// GP6: the pair stepper's settings, from the stack's time settings, or the
/// ones in force when none are handed over, or the shipped defaults.
fn pair_settings(time: Option<&sse_time::epoch::TimeSettings>) -> sse_time::pair::PairSettings {
    if let Some(t) = time {
        return t.pair_settings();
    }
    sse_physics::settings("time")
        .and_then(|v| serde_json::to_value(&v).ok())
        .and_then(|v| serde_json::from_value::<sse_time::epoch::TimeSettings>(v).ok())
        .map(|t| t.pair_settings())
        .unwrap_or_default()
}

/// GP5: the flow between the stars of pairs as they are now (op `pair_now`).
pub(crate) fn pair_now(
    pairs: Vec<sse_time::flow::PairNow>,
    time: Option<&sse_time::epoch::TimeSettings>,
) -> Out {
    let set = pair_settings(time);
    let read =
        sse_time::flow::flows_now(&pairs, &set, &feed_disc).map_err(|e| err("bad_pair", e))?;
    Ok(Response::PairFlowed {
        flows: serde_json::to_value(read).expect("plain data"),
    })
}

/// BX1: a pair of stars aged together.
pub(crate) fn age_pair(
    node: sse_time::pair::Node,
    to_myr: f64,
    z: Option<f64>,
    planets: Option<Vec<sse_time::pair::PlanetIn>>,
    seed: Option<String>,
    time: Option<&sse_time::epoch::TimeSettings>,
) -> Out {
    use sse_time::pair::*;
    let planets: Vec<PlanetIn> = planets.unwrap_or_default();
    // The stack's time settings: its ageing star, the pair stepper's
    // settings and the rule table at first contact (GP3).
    let time = time.ok_or_else(|| {
        err(
            "no_time_settings",
            "no pack in the stack provides time settings",
        )
    })?;
    let star = time.star.clone();
    let line = age_node(
        &node,
        z.unwrap_or(crate::adopt::DEFAULT_Z),
        to_myr,
        &planets,
        &star,
        &time.pair_rules,
        &time.pair_settings(),
        &sse_core::Seed::from_text(seed.as_deref().unwrap_or("sse4")),
    )
    .map_err(|e| err("bad_pair", e))?;
    Ok(Response::PairAged {
        line: serde_json::to_value(line).expect("plain data"),
    })
}

/// BX4: the novae of a pair between two of its ages.
pub(crate) fn read_novae(
    node: sse_time::pair::Node,
    from_myr: f64,
    to_myr: f64,
    z: Option<f64>,
    seed: Option<String>,
    limit: Option<u32>,
    time: Option<&sse_time::epoch::TimeSettings>,
) -> Out {
    use sse_time::pair::*;
    if !(from_myr.is_finite() && to_myr.is_finite() && to_myr > from_myr && from_myr >= 0.0) {
        return Err(err(
            "bad_window",
            "from_myr and to_myr must be ages with from_myr < to_myr",
        ));
    }
    let time = time.ok_or_else(|| {
        err(
            "no_time_settings",
            "no pack in the stack provides time settings",
        )
    })?;
    let seed = sse_core::Seed::from_text(seed.as_deref().unwrap_or("sse4"));
    let line = age_node(
        &node,
        z.unwrap_or(crate::adopt::DEFAULT_Z),
        to_myr,
        &[],
        &time.star,
        &time.pair_rules,
        &time.pair_settings(),
        &seed,
    )
    .map_err(|e| err("bad_pair", e))?;
    let read = novae_in(
        &line,
        from_myr,
        to_myr,
        &seed,
        limit.unwrap_or(100) as usize,
    );
    Ok(Response::NovaeRead {
        novae: serde_json::to_value(read).expect("plain data"),
    })
}

/// B3a: a white dwarf's surface at its ages.
pub(crate) fn read_white_dwarf(
    mass_msun: f64,
    z: Option<f64>,
    ages_myr: Vec<f64>,
    address: String,
    belt: Option<sse_time::white_dwarf::BeltIn>,
    seed: Option<String>,
    time: Option<&sse_time::epoch::TimeSettings>,
) -> Out {
    use sse_time::white_dwarf::*;
    let time = time.ok_or_else(|| {
        err(
            "no_time_settings",
            "no pack in the stack provides time settings",
        )
    })?;
    let input = WhiteDwarfIn {
        mass_msun,
        z: z.unwrap_or(crate::adopt::DEFAULT_Z),
        ages_myr,
        address,
        belt,
    };
    let seed = sse_core::Seed::from_text(seed.as_deref().unwrap_or("sse4"));
    let r = read(&input, &seed, time.pollution_delay_myr, &time.white_dwarf)
        .map_err(|e| err("bad_white_dwarf", e))?;
    Ok(Response::WhiteDwarfRead {
        white_dwarf: serde_json::to_value(r).expect("plain data"),
    })
}

/// B3c: a neutron star's spin and field at its ages.
#[allow(clippy::too_many_arguments)]
pub(crate) fn read_neutron_star(
    mass_msun: f64,
    z: Option<f64>,
    ages_myr: Vec<f64>,
    address: String,
    glitches: Option<sse_time::neutron_star::GlitchWindowIn>,
    bursts: Option<sse_time::neutron_star::BurstWindowIn>,
    seed: Option<String>,
    time: Option<&sse_time::epoch::TimeSettings>,
) -> Out {
    use sse_time::neutron_star::*;
    let time = time.ok_or_else(|| {
        err(
            "no_time_settings",
            "no pack in the stack provides time settings",
        )
    })?;
    let input = NeutronStarIn {
        mass_msun,
        z: z.unwrap_or(crate::adopt::DEFAULT_Z),
        ages_myr,
        address,
        glitches,
        bursts,
    };
    let seed = sse_core::Seed::from_text(seed.as_deref().unwrap_or("sse4"));
    let r = read(&input, &seed, &time.neutron_star).map_err(|e| err("bad_neutron_star", e))?;
    Ok(Response::NeutronStarRead {
        neutron_star: serde_json::to_value(r).expect("plain data"),
    })
}

/// The light table the pair reads draw with: one place it is taken (the
/// shipped table, until the light door gives this file the one in force).
pub(crate) fn light_table() -> sse_light::LightTable {
    sse_light::LightTable::base()
}

/// A constant of the sheet in force (the shipped one outside a call).
fn constant(id: &str) -> Option<f64> {
    sse_physics::constant_or_base(id)
}
