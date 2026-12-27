//! Star weather: what stands in for weather on a world with no air to have
//! any (Alex, 27 Dec 2026). The `place` read of a world whose own pressure is
//! below the ground's least for air (`air_min_bar`, base-surface) gains
//! `airless`: the bare ground's heat through its day, and what reaches it from
//! space. The star's dated flares and ejections are `read_activity`'s, asked
//! for beside this by the same card (`packages/renderer/src/live-star.ts`).
//!
//! Nothing here is new physics: each number is an engine's own answer for the
//! world, and one that has none is left out.

use crate::Kernel;
use serde_json::{json, Value};
use sse_climate::{ClimateSettings, Conditions};

/// Craters counted from this size, m: about the smallest seen to form on the
/// Moon from orbit (Speyerer et al. 2016).
const CRATER_M: f64 = 10.0;

/// Whether a world has ground and no air worth the name over it.
pub(crate) fn bare(c: &Conditions) -> bool {
    c.solid_surface && c.pressure_bar < sse_surface::ground::settings().air_min_bar
}

/// The bare ground through its day at a place and time of year.
pub(crate) fn ground(
    cs: &ClimateSettings,
    c: &Conditions,
    lat: f64,
    lon: f64,
    year_phase: f64,
) -> Result<Value, String> {
    let day = sse_climate::airless::ground_day(cs, c, lat, lon, year_phase)?;
    let (least, most) = sse_climate::airless::hottest_through_year(cs, c, lat, lon)?;
    Ok(json!({
        // Evenly through the local day, midnight first.
        "ground_k": day.ground_k,
        "sun_w_m2": day.sun_w_m2,
        "hottest_through_year_k": [least, most],
    }))
}

impl Kernel {
    /// What reaches a bare world's ground from space, laid into `out`.
    pub(crate) fn star_weather_into(
        &self,
        system: &str,
        b: &sse_surface::Body,
        c: &Conditions,
        out: &mut Value,
    ) {
        let (Some(u), Ok(a)) = (self.universe.as_ref(), system.parse()) else {
            return;
        };
        let run = u.runs.get(system);
        let sheet = &self.observe.reference;
        let me = b.address.to_string();
        let ss = sse_surface::settings();
        let Ok(w) = crate::adopt::worlds_at(&u.chronicle, &u.seed, &a, None, run, &ss) else {
            return;
        };
        let fields = match crate::fields::read_system(&u.chronicle, &u.seed, &a, None, run, sheet) {
            Ok(crate::protocol::Response::FieldRead { bodies }) => bodies,
            _ => vec![],
        };
        // Whose magnetic field it sits in: its own, or its planet's where its
        // orbit runs inside that bubble.
        // The orbit says which planet: an imported moon's address does not.
        let round = w
            .facts
            .get(&b.address)
            .and_then(|r| r.get("orbit.host"))
            .and_then(crate::adopt::as_text)
            .map(str::to_string);
        let around = round.or_else(|| b.address.parent().map(|p| p.to_string()));
        let au = sse_core::sheet::AU;
        let orbit_m = b.orbit.as_ref().map(|o| o.a_au * au);
        let own = fields.iter().find(|f| f["address"] == me);
        let host = fields
            .iter()
            .find(|f| own.is_none() && around.as_deref() == f["address"].as_str());
        let inside = |to: &Value| orbit_m.zip(to.as_f64()).is_some_and(|(r, far)| r < far);
        let kept_off_by = if own.is_some_and(|f| f["glance"]["shielded"] == true) {
            Some("its own")
        } else {
            host.filter(|f| f["glance"]["shielded"] == true && inside(&f["glance"]["bubble_m"]))
                .and_then(|f| f["name"].as_str())
        };
        // A moon in its planet's belts: the dose below leaves those out
        // (fudge BM1-moon-dose), so none is given.
        let belts = host
            .filter(|f| inside(&f["glance"]["belts_m"][1]))
            .and_then(|f| f["name"].as_str());
        if let Some(name) = belts {
            out["belts_of"] = name.into();
        } else if let Some(d) =
            crate::fields::ground_dose_sv_s(&u.chronicle, &u.seed, &a, run, sheet, &me, c)
        {
            out["dose_sv_s"] = d.into();
        }
        let planet = w
            .bodies
            .iter()
            .find(|x| around.as_deref() == Some(x.address.to_string().as_str()));
        let far = crate::adopt::star_distance_au(&w.bodies, b)
            .or_else(|| crate::adopt::star_distance_au(&w.bodies, planet?));
        if let Some(wind) = far.and_then(|r| crate::fields::wind_at(r * au)) {
            out["wind"] = json!({"speed_m_s": wind.speed_m_s, "density_kg_m3": wind.density_kg_m3});
            if let Some(by) = kept_off_by {
                out["wind"]["kept_off_by"] = by.into();
            }
        }
        let mut facts = w.facts.clone();
        if let Some(d) = crate::dust::system_dust(run, w.spec.as_ref(), &facts, &w.bodies) {
            crate::dust::world_facts(&d, &mut facts, &w.bodies);
        }
        let fact = |k: &str| {
            facts
                .get(&b.address)
                .and_then(|r| r.get(k))
                .and_then(crate::adopt::as_f64)
        };
        if let (Some(m), Some(v)) = (
            fact("body.meteoroid_mass_flux"),
            fact("body.meteoroid_speed"),
        ) {
            out["dust"] = json!({"kg_m2_s": m, "speed_m_s": v});
        }
        // The rate its own impact history runs at now, the one its craters
        // were drawn from.
        let from = crate::survey::From::System {
            ch: &u.chronicle,
            seed: &u.seed,
            system: &a,
            body: &me,
            at_s: None,
            run,
        };
        if let Ok((_, _, _, sv, _, _)) = crate::survey::surveyed(from, None, true) {
            if let Some(f) = sv.atlas.crater_field() {
                out["craters"] =
                    json!({"from_m": CRATER_M, "per_km2_s": f.made_now_km2_s(CRATER_M / 1000.0)});
            }
        }
    }
}
