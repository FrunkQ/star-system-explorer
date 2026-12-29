//! `read_field` with `system`: every world of an adopted system read for
//! what holds off the star's wind, how well its surface is shielded and
//! where its belts lie, so a chart can shade them all at once (gap item 7,
//! "which worlds are shielded, at a glance"; the Mag band at system scale,
//! MF14c, draws it).
//!
//! Each world is read from its facts: `body.magnetic_moment` (MF2: zero
//! when the dynamo is off, absent while unresolved), `field.tilt` (MF3,
//! 0 when absent), `atmosphere.surface_pressure`, `atmosphere.scale_height`
//! and `body.surface_gravity`, with the surface envelope's radius and
//! pressure where facts are missing. The wind is the `sse.light.stellar_wind`
//! block at each orbit. The Solar System's planets keep their measured
//! fields (the MF14a fixture), matched by name.

use crate::adopt::worlds_at;
use crate::err;
use crate::protocol::Response;
use sse_chronicle::Chronicle;
use sse_core::cbor::Value;
use sse_core::quantity::consts::{AU, R_EARTH};
use sse_core::Address;
use sse_formation::pipeline::SystemRun;

fn num(v: Option<&Value>) -> Option<f64> {
    match v? {
        Value::Float(x) => Some(*x),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}

/// The star's wind at `d` metres, from the stellar wind block's settings
/// in force.
pub(crate) fn wind_at(d: f64) -> Option<sse_field::Wind> {
    let out = sse_physics::run("sse.light.stellar_wind", &[d]).ok()?;
    Some(sse_field::Wind {
        density_kg_m3: out[0],
        speed_m_s: out[1],
        bz_t: 0.0,
    })
}

/// A shield's yearly doses, mSv: in open space here, and on the ground (the
/// mean over the globe).
fn yearly_msv(s: &sse_field::Shield) -> (f64, f64) {
    (s.free_space_msv_yr, s.surface_mean_msv_yr)
}

/// A one-line digest of a world's read, for shading a chart.
fn glance(r: &sse_field::FieldRead, field: &str, dynamo_now: Option<bool>) -> serde_json::Value {
    let share = r
        .shield
        .as_ref()
        .map(yearly_msv)
        .filter(|(open, _)| *open > 0.0)
        .map(|(open, ground)| ground / open);
    serde_json::json!({
        "held_off_by": r.obstacle.kind,
        "bubble_m": r.obstacle.standoff_m,
        "bubble_radii": r.obstacle.standoff_radii,
        "shielded": r.obstacle.kind == "field",
        "ground_dose_share": share,
        "belts_m": r.belts.as_ref().map(|b| [b.inner_m, b.outer_m]),
        "field": field,
        "dynamo_now": dynamo_now,
    })
}

pub(crate) fn read_system(
    ch: &Chronicle,
    seed: &sse_core::Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    sheet: &sse_reference::Reference,
) -> Result<Response, Response> {
    let ss = sse_surface::settings();
    let w = worlds_at(ch, seed, system, at_s, run, &ss)?;
    let bodies = read_worlds(&w, seed, system, sheet, &|_| true)?;
    Ok(Response::FieldRead { bodies })
}

/// The field reads of the planets asked for by address, from a system's
/// worlds already in hand.
pub(crate) fn read_worlds(
    w: &crate::adopt::Worlds,
    seed: &sse_core::Seed,
    system: &Address,
    sheet: &sse_reference::Reference,
    wanted: &dyn Fn(&str) -> bool,
) -> Result<Vec<serde_json::Value>, Response> {
    let ss = sse_surface::settings();
    let spec = w.spec.as_ref().ok_or_else(|| {
        err(
            "no_orbits",
            format!("{system} has no star mass and age, so no orbits to read the wind at"),
        )
    })?;
    let set = crate::systems::field_settings(sheet);
    // A catalogued system's spec is named by its address (`u:…/sys:sol`), as
    // the renderer's aurora matches it; a bare "sol" is kept for hand specs.
    let is_sol = spec.name.eq_ignore_ascii_case("sol") || spec.name.ends_with("/sys:sol");
    let sol: Vec<sse_field::SolField> = if is_sol {
        sheet
            .constant("m_p")
            .and_then(|mp| {
                (*sse_kept::get::<sse_field::SolarSystem>(&(&set, mp)))
                    .clone()
                    .ok()
                    .map(|f| f.0)
            })
            .unwrap_or_default()
    } else {
        vec![]
    };
    let mut out = vec![];
    for p in spec.planets.iter().filter(|p| wanted(&p.address)) {
        let addr: Address = p
            .address
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let facts = w.facts.get(&addr);
        let fact = |k: &str| facts.and_then(|r| num(r.get(k)));
        let env = w.bodies.iter().find(|b| b.address == addr);
        if let Some(f) = sol.iter().find(|f| f.name.eq_ignore_ascii_case(&p.name)) {
            let mut v = serde_json::to_value(&f.read).expect("serialisable");
            v["address"] = serde_json::Value::String(p.address.clone());
            v["name"] = serde_json::Value::String(p.name.clone());
            v["glance"] = glance(&f.read, "measured", Some(true));
            out.push(v);
            continue;
        }
        let Some(radius) = env.map(|b| b.radius_earth * R_EARTH).filter(|r| *r > 0.0) else {
            continue;
        };
        // The surface envelope (as `resolved_system` builds it) gives the
        // gravity and, from MF1, whether a dynamo runs now and why.
        let envl = env.map(|b| sse_surface::envelope(&ss, b));
        // MF2: the record's moment, else the ledger's from the core history.
        let ledger = env
            .zip(envl.as_ref())
            .and_then(|(b, e)| sse_surface::core::field_facts(e, b))
            .and_then(|ff| {
                ff.iter()
                    .find(|(k, _)| *k == "body.magnetic_moment")
                    .map(|x| x.1)
            });
        let (moment, field) = match fact("body.magnetic_moment").or(ledger) {
            Some(m) if m > 0.0 => (m, "computed"),
            Some(_) => (0.0, "none"),
            None => (0.0, "unresolved"),
        };
        let pressure = fact("atmosphere.surface_pressure")
            .or_else(|| env.map(|b| b.pressure_bar * 1e5))
            .unwrap_or(0.0);
        let air_missing =
            pressure <= 0.0 && !fact("atmosphere.surface_pressure").is_some_and(|x| x == 0.0);
        let air = (pressure > 0.0).then(|| sse_field::Air {
            surface_pressure_pa: pressure,
            scale_height_m: fact("atmosphere.scale_height").unwrap_or(0.0),
        });
        let Some(wind) = wind_at(p.a_au.max(1e-3) * AU) else {
            return Err(err("bad_field", "the stellar wind block is missing"));
        };
        let body = sse_field::Body {
            address: p.address.clone(),
            radius_m: radius,
            moment_a_m2: moment,
            air,
            wind,
            host: None,
            layers: vec![],
            surface_gravity_m_s2: fact("body.surface_gravity")
                .or_else(|| envl.as_ref().map(|e| e.gravity_m_s2))
                .unwrap_or(0.0),
            free_space_dose_msv_day: None,
            orbits_m: vec![],
            // MF3: the record's tilt, else the drawn one resolved_system gives.
            magnetic_tilt_deg: fact("field.tilt").unwrap_or_else(|| {
                if moment > 0.0 {
                    crate::adopt::drawn_tilt_deg(seed, &addr)
                } else {
                    0.0
                }
            }),
            plasma_source_kg_s: 0.0,
            pedersen_conductance_s: 0.0,
            moons: vec![],
            spin_period_s: fact("body.rotation_period")
                .or_else(|| env.and_then(|b| b.spin_hours).map(|h| h * 3600.0))
                .map(f64::abs)
                .unwrap_or(0.0),
            // The air's gases at height wait on the atmosphere stage; the
            // ovals carry a power and no lines until then (stand-in said).
            upper_air: None,
            rings_outer_m: 0.0,
            gm_m3_s2: 0.0,
            radial_diffusion_d0_per_s: 0.0,
            polarity: 0.0,
        };
        // Kept (stage `field.read`): the dose integrals were most of the op,
        // and the screens ask the same system again and again (audit
        // `slow-work-2026-12-06` item 13).
        let mut r = (*sse_kept::get::<sse_field::Read>(&(&body, &set)))
            .clone()
            .map_err(|e| err("bad_field", e))?;
        if field == "unresolved" {
            r.stand_ins.push("no magnetic moment fact yet (MF2 has not resolved this world), so it is read as having no field of its own".into());
        }
        // The core's history (MF1, with MF2's Make test) says why, field or none.
        if let Some(c) = envl.as_ref().and_then(|e| e.core.as_ref()) {
            r.why.push(format!(
                "Its core's own history (MF1) says the dynamo is {} now: {}",
                if c.dynamo_now { "running" } else { "off" },
                c.why_now
            ));
        }
        if air_missing {
            r.stand_ins.push("no air facts yet for this world, so it is read as airless (no ionopause, no air column over the ground)".into());
        }
        if facts.is_none_or(|f| !f.contains_key("atmosphere.scale_height")) && pressure > 0.0 {
            r.stand_ins.push("no air scale height fact: the air's top is taken at the surface for the ionopause and the belts' inner edge".into());
        }
        r.stand_ins.push("the star's wind is the stellar wind block's solar defaults at this orbit, until the star's own wind comes from its activity (O10)".into());
        let mut v = serde_json::to_value(&r).expect("serialisable");
        v["name"] = serde_json::Value::String(p.name.clone());
        let dynamo = envl
            .as_ref()
            .and_then(|e| e.core.as_ref())
            .map(|c| c.dynamo_now);
        v["glance"] = glance(&r, field, dynamo);
        out.push(v);
    }
    Ok(out)
}

/// The dose on a world's open ground, Sv a second (BM1): a planet's from its
/// system's field read; a moon's read here as a body of its own in the star's
/// wind, with its air and no field (its planet's field, which would turn some
/// rays aside and may bring belts of its own, is left out: fudge BM1-moon-dose).
pub(crate) fn ground_dose_sv_s(
    ch: &Chronicle,
    seed: &sse_core::Seed,
    system: &Address,
    run: Option<&SystemRun>,
    sheet: &sse_reference::Reference,
    world: &str,
    c: &sse_climate::Conditions,
) -> Option<f64> {
    let ss = sse_surface::settings();
    let fields = worlds_at(ch, seed, system, None, run, &ss)
        .and_then(|w| read_worlds(&w, seed, system, sheet, &|a| a == world))
        .unwrap_or_default();
    dose_among(&fields, sheet, world, c)
}

/// As [`ground_dose_sv_s`], with the system's field reads already in hand.
pub(crate) fn dose_among(
    fields: &[serde_json::Value],
    sheet: &sse_reference::Reference,
    world: &str,
    c: &sse_climate::Conditions,
) -> Option<f64> {
    // The field stage gives thousandths of a sievert over a Julian year.
    let per_s = 1.0e-3 / crate::clock::JULIAN_YEAR_S;
    if let Some(b) = fields.iter().find(|b| b["address"] == world) {
        let shield = serde_json::from_value(b["shield"].clone()).ok()?;
        return Some(yearly_msv(&shield).1 * per_s);
    }
    let body = sse_field::Body {
        address: world.to_string(),
        radius_m: c.radius_m,
        moment_a_m2: 0.0,
        air: (c.pressure_bar > 0.0).then(|| sse_field::Air {
            surface_pressure_pa: c.pressure_bar * 1e5,
            scale_height_m: c.scale_height_m(),
        }),
        // The wind shapes a bubble and no part of the dose: any orbit's serves.
        wind: wind_at(AU)?,
        host: None,
        layers: vec![],
        surface_gravity_m_s2: c.gravity_m_s2,
        free_space_dose_msv_day: None,
        orbits_m: vec![],
        magnetic_tilt_deg: 0.0,
        plasma_source_kg_s: 0.0,
        pedersen_conductance_s: 0.0,
        moons: vec![],
        spin_period_s: 0.0,
        upper_air: None,
        rings_outer_m: 0.0,
        gm_m3_s2: 0.0,
        radial_diffusion_d0_per_s: 0.0,
        polarity: 0.0,
    };
    let set = crate::systems::field_settings(sheet);
    let r = sse_kept::get::<sse_field::Read>(&(&body, &set));
    let shield = r.as_ref().as_ref().ok()?.shield.as_ref()?;
    Some(yearly_msv(shield).1 * per_s)
}
