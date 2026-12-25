//! `life_view` for a world on the chart (L3): the body's physical description,
//! as the surface and climate suites resolve it for the weather and the
//! survey (`body_conditions`), handed to the life suite's
//! `world_life::life`. Any system on the chart counts: catalogued, imported
//! from V3, grown by formation or typed in.

use crate::protocol::Response;
use crate::{adopt, err};
use sse_core::Address;
use std::collections::BTreeMap;

/// The outermost `sys` above `a` (the system a body belongs to).
fn system_of(a: &Address) -> Option<Address> {
    let mut chain = vec![a.clone()];
    while let Some(p) = chain.last().and_then(|x| x.parent()) {
        chain.push(p);
    }
    chain.into_iter().rev().find(|x| x.last().kind() == "sys")
}

pub(crate) fn code_of(r: &Response) -> String {
    serde_json::to_value(r)
        .ok()
        .and_then(|v| v["code"].as_str().map(str::to_string))
        .unwrap_or_default()
}

/// The life pack in force for a world's life and its world stack: one read
/// for both, until the settings door hands over the loaded stack's.
pub(crate) fn life_packs() -> [sse_pack::PackManifest; 1] {
    [sse_life::scenario::base_life_pack()]
}

/// The surface settings in force for the same two reads.
pub(crate) fn surface_settings() -> sse_surface::SurfaceSettings {
    (*sse_surface::settings()).clone()
}

/// Seconds in a million years.
const MYR_S: f64 = 1.0e6 * sse_core::sheet::YR_JULIAN;

/// The lineages a world's record may name a pigment for, as
/// `life.pigment.<lineage>` (VG1): what is seen there outranks the draw.
const LINEAGES: [&str; 3] = ["mat", "flora", "second"];

/// The record of a world's life: what the suite reads of it, the life packs
/// and climate settings in force, and its seed.
#[derive(serde::Serialize)]
pub(crate) struct LifeAsk<'a> {
    reading: sse_life::world_life::WorldReading,
    packs: [sse_pack::PackManifest; 1],
    climate: &'a sse_climate::ClimateSettings,
    seed: String,
}

/// A world's life worked out, or why it could not be.
#[derive(serde::Serialize)]
pub(crate) struct WorldLived(Result<sse_life::world_life::WorldLife, String>);
sse_kept::weigh_by_serde!(WorldLived);

/// The life itself (a refused one is answered in `kept_life`).
pub(crate) fn whole(w: &WorldLived) -> &sse_life::world_life::WorldLife {
    w.0.as_ref()
        .expect("a refused life is answered before it is handed on")
}

/// The host star's temperature on the date a world's ground is read at.
pub(crate) fn star_teff_of(b: &sse_surface::Body, a: &sse_surface::atlas::Atlas) -> Option<f64> {
    star_teff(b, a.epoch_myr as f64 * MYR_S)
}

/// The host star's temperature `age_s` into a world's life, K, where its
/// record carries the star's life line.
pub(crate) fn star_teff(b: &sse_surface::Body, age_s: f64) -> Option<f64> {
    use sse_formation::hurley::Fits;
    use sse_surface::Climate;
    let age = age_s / MYR_S;
    match &b.climate {
        Climate::Star {
            life,
            z,
            formed_myr,
            ..
        } => Some(life.state_at(&Fits::new(*z), formed_myr + age).teff),
        Climate::Fixed { then: Some(an), .. } => {
            Some(an.life.state_at(&Fits::new(an.z), an.formed_myr + age).teff)
        }
        Climate::Fixed { then: None, .. } => None,
    }
}

/// Stage `life.world`: the chart's life view and the living cover on its
/// ground read the same one.
struct World;

impl sse_kept::Stage for World {
    const ID: &'static str = "life.world";
    const VERSION: u32 = 1;
    type Ask<'a> = LifeAsk<'a>;
    type Out = WorldLived;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        WorldLived(sse_life::world_life::life(
            &a.reading, &a.packs, a.climate, &a.seed,
        ))
    };
}

impl crate::Kernel {
    /// A world's life: (source, view, what was held or left out).
    pub(crate) fn body_life(
        &mut self,
        body: &str,
    ) -> Result<(String, serde_json::Value, Vec<String>), Response> {
        let kept = self.kept_life(body)?;
        let life = whole(&kept);
        Ok((
            body.to_string(),
            serde_json::to_value(&life.view).expect("plain data"),
            life.held.clone(),
        ))
    }

    /// A world's whole life, kept (stage `life.world`).
    pub(crate) fn kept_life(&mut self, body: &str) -> Result<std::sync::Arc<WorldLived>, Response> {
        self.kept_life_and_record(body).map(|(l, _)| l)
    }

    /// As `kept_life`, with the pigments the world's record names, by lineage.
    pub(crate) fn kept_life_and_record(
        &mut self,
        body: &str,
    ) -> Result<(std::sync::Arc<WorldLived>, BTreeMap<String, String>), Response> {
        let (reading, seed) = self.body_reading(body)?;
        let recorded = reading.pigment_pins.clone();
        let s = surface_settings();
        let ask = LifeAsk {
            reading,
            packs: life_packs(),
            climate: &s.climate,
            seed,
        };
        let kept = sse_kept::get::<World>(&ask);
        match &kept.0 {
            Ok(_) => Ok((kept, recorded)),
            Err(e) => Err(err("life_failed", format!("{body}: {e}"))),
        }
    }

    /// What a world's record says its land's plants are (VG7).
    pub(crate) fn plants_chosen(&self, body: &str) -> Result<sse_life::plants::Chosen, Response> {
        let mut out = sse_life::plants::Chosen::default();
        let (Some(u), Ok(a)) = (self.universe.as_ref(), body.parse::<Address>()) else {
            return Ok(out);
        };
        let Some(sys) = system_of(&a) else {
            return Ok(out);
        };
        let runs = u.runs.get(&sys.to_string());
        let s = surface_settings();
        let w = adopt::worlds_at(&u.chronicle, &u.seed, &sys, None, runs, &s)?;
        if let Some(f) = w.facts.get(&a) {
            let said = |k: &str| f.get(k).and_then(adopt::as_text).map(str::to_string);
            out.growth = said("life.plants.growth");
            out.shapes = said("life.plants.shapes");
        }
        Ok(out)
    }

    /// What the life suite reads of a world now, and its seed text.
    pub(crate) fn body_reading(
        &mut self,
        body: &str,
    ) -> Result<(sse_life::world_life::WorldReading, String), Response> {
        self.body_reading_core(body).map(|(r, s, _)| (r, s))
    }

    /// As `body_reading`, with the interior's own thermal history (its core's
    /// radius and inner core by age), which the world stack reads too.
    pub(crate) fn body_reading_core(
        &mut self,
        body: &str,
    ) -> Result<
        (
            sse_life::world_life::WorldReading,
            String,
            Option<sse_surface::core::CoreHistory>,
        ),
        Response,
    > {
        let no = |why: String| err("no_habitats", why);
        let a: Address = body
            .parse()
            .map_err(|e| no(format!("{body} is not an address: {e}")))?;
        let sys = system_of(&a)
            .ok_or_else(|| no(format!("{body} is not a world of a system on the chart")))?;
        let system = sys.to_string();
        let (cj, epoch_myr, b, _) = match self.body_conditions(&system, body, None) {
            Ok(x) => x,
            Err(r) => {
                let code = code_of(&r);
                return Err(match code.as_str() {
                    "no_universe" => r,
                    "no_surface_body" | "unknown_system" | "bad_address" => no(format!(
                        "{body} is not a world the surface suites resolve from the chart's facts (they need its star, mass and orbit), so it has no habitats to read"
                    )),
                    _ => r,
                });
            }
        };
        let conditions: sse_climate::Conditions = serde_json::from_value(cj)
            .map_err(|e| err("life_failed", format!("{body}: conditions: {e}")))?;
        let s = surface_settings();
        let env = sse_surface::envelope(&s, &b);
        let ice = sse_surface::ice_ground::ice_ground(&s, &b, &env, None);
        let climate = sse_climate::orbit(&s.climate, &conditions, epoch_myr);
        let age_gyr = epoch_myr / 1000.0;
        let heat = env
            .timeline
            .iter()
            .find(|x| x.from_gyr <= age_gyr && age_gyr <= x.to_gyr)
            .or(env.timeline.last())
            .map(|x| {
                let span = x.to_gyr - x.from_gyr;
                let f = if span > 0.0 {
                    ((age_gyr - x.from_gyr) / span).clamp(0.0, 1.0)
                } else {
                    1.0
                };
                x.heat_flow_w_m2[0] + f * (x.heat_flow_w_m2[1] - x.heat_flow_w_m2[0])
            })
            .unwrap_or(env.tidal_w_m2);
        // The share of it an ice shell makes in itself (HF4c.2): made in the
        // ice and leaving through it, it drives no vents.
        let shell_share = if heat > 0.0 {
            (shell_heat_at(&env, age_gyr) / heat).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let w = adopt::worlds_at(&u.chronicle, &u.seed, &sys, None, u.runs.get(&system), &s)?;
        let star_teff = star_teff(&b, epoch_myr * MYR_S)
            .filter(|t| t.is_finite() && *t > 0.0)
            .or_else(|| {
                let st: Address = w.spec.as_ref()?.star_address.parse().ok()?;
                w.facts
                    .get(&st)?
                    .get("star.effective_temperature")
                    .and_then(adopt::as_f64)
            })
            .unwrap_or(sse_physics::constant_or_base("T_sun").unwrap_or(f64::NAN));
        let birth_s = w.spec.as_ref().map(|sp| sp.birth_s).unwrap_or_default();
        let has_water = b.oceans > 0.0
            || b.water_fraction > 0.0
            || ice.as_ref().is_some_and(|i| i.ice_share > 0.0)
            || conditions.gases.get("h2o").is_some_and(|x| *x > 0.0);
        let heat_history = heat_lost_by_age(&env, conditions.radius_m);
        let air_passes = crate::living::air_passes(&conditions);
        // What its record says its light-feeders use, where one is known.
        let pigment_pins = LINEAGES
            .iter()
            .filter_map(|l| {
                let v = w.facts.get(&a)?.get(&format!("life.pigment.{l}"))?;
                Some((l.to_string(), crate::adopt::as_text(v)?.to_string()))
            })
            .collect();
        let reading = sse_life::world_life::WorldReading {
            body: body.to_string(),
            name: b.label.clone(),
            conditions,
            climate,
            age_myr: epoch_myr,
            habitable_from_myr: b.magma_end_myr.max(0.0),
            heat_flow_w_m2: heat,
            shell_share,
            star_teff_k: star_teff,
            regime: env.regime_now.clone(),
            oceans: b.oceans,
            ice_water_m: ice.filter(|i| i.ice).map(|i| i.shell_km * 1000.0),
            core_radius_m: env.core.as_ref().map(|h| h.core_radius_km * 1000.0),
            has_water,
            birth_s,
            heat_history,
            air_passes,
            pigment_pins,
        };
        let seed = format!("{}/life/{body}", u.seed.0.hex());
        Ok((reading, seed, env.core))
    }
}

/// A world's heat out of the top at each age, for life's deep-time history
/// (L3-heat): the interior's own thermal history (`core_history`), heat out
/// of the top over the surface. The one read of it, so the heat-flow
/// thread's coming `heat_lost` field (W/m² by age) and the time-scales
/// design's step times swap in here. Empty for a world without one.
/// The heat an ice shell makes in itself at `t_gyr`, W/m² (HF4c.2), read
/// linearly between the history's steps; 0 without a history.
fn shell_heat_at(env: &sse_surface::SurfaceEnvelope, t_gyr: f64) -> f64 {
    let Some(h) = env.core.as_ref() else {
        return 0.0;
    };
    let mut prev: Option<&sse_surface::core::CoreStep> = None;
    for x in &h.steps {
        if x.t_gyr >= t_gyr {
            return match prev {
                Some(a) if x.t_gyr > a.t_gyr => {
                    let f = (t_gyr - a.t_gyr) / (x.t_gyr - a.t_gyr);
                    a.shell_heat + f * (x.shell_heat - a.shell_heat)
                }
                _ => x.shell_heat,
            };
        }
        prev = Some(x);
    }
    prev.map_or(0.0, |x| x.shell_heat)
}

fn heat_lost_by_age(
    env: &sse_surface::SurfaceEnvelope,
    radius_m: f64,
) -> Vec<sse_life::world_life::HeatSample> {
    let area = 4.0 * sse_core::math::PI * radius_m * radius_m;
    match (&env.core, area > 0.0) {
        (Some(h), true) => h
            .steps
            .iter()
            .filter(|x| x.q_surface_tw.is_finite())
            .map(|x| sse_life::world_life::HeatSample {
                at_myr: x.t_gyr * 1000.0,
                heat_flow_w_m2: x.q_surface_tw * 1.0e12 / area,
            })
            .collect(),
        _ => vec![],
    }
}
