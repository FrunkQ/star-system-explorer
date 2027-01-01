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

/// A star's ejection that has reached a world, as a caller hands it in
/// (`read_activity` says which ejections hit what, and when).
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, ts_rs::TS)]
pub struct StormAt {
    /// The world's address.
    pub world: String,
    pub speed_m_s: f64,
    pub mass_kg: f64,
    pub half_width_rad: f64,
    /// Seconds since its front arrived.
    pub arrived_s: f64,
}

/// Puts the strongest storm now blowing past `address` in place of the
/// body's everyday wind. Says which, if one is.
fn take_storm(
    body: &mut sse_field::Body,
    address: &str,
    distance_m: f64,
    storms: &[StormAt],
) -> Result<Option<sse_field::Storm>, Response> {
    let here: Vec<_> = storms
        .iter()
        .filter(|s| s.world == address)
        .map(|s| sse_field::Ejection {
            speed_m_s: s.speed_m_s,
            mass_kg: s.mass_kg,
            half_width_rad: s.half_width_rad,
            arrived_s: s.arrived_s,
        })
        .collect();
    let storm =
        sse_field::storm_of(&body.wind, distance_m, &here).map_err(|e| err("bad_field", e))?;
    if let Some(s) = &storm {
        body.calm_wind = Some(std::mem::replace(&mut body.wind, s.wind));
    }
    Ok(storm)
}

/// The high air of a world from its own gases and its own air, warmed by its
/// star above its weather (`air_above`): none without air.
fn upper_air(
    ss: &sse_surface::SurfaceSettings,
    env: &sse_surface::SurfaceEnvelope,
    b: &sse_surface::Body,
) -> Option<sse_field::UpperAir> {
    let air = sse_surface::cover::Air::of(ss, env, b, None);
    let g = env.gravity_m_s2;
    if air.pressure_bar <= 0.0 || g <= 0.0 || air.molar_kg <= 0.0 {
        return None;
    }
    let low = if !b.air.is_empty() {
        b.air.clone()
    } else if b.deep_envelope {
        sse_surface::climate::giant_air(&ss.climate.defaults, b).0
    } else {
        ss.climate.defaults.gases.clone()
    };
    let gases = sse_field::glow::high_gases(&low).ok()?;
    let r_gas = sse_physics::constant_or_shipped("R_gas")?;
    let k_b = sse_physics::constant_or_shipped("k_B")?;
    let m_u = sse_physics::constant_or_shipped("m_u")?;
    let avogadro = r_gas / k_b;
    let star_k = crate::life::star_teff(b, b.age_gyr * 1.0e3 * crate::life::MYR_S);
    let c = sse_surface::climate::conditions(ss, b, env, &Default::default()).0;
    let above = sse_surface::air_above::AirAbove::of(&air, &ss.cover, &ss.climate, &c, star_k)?;
    let h = r_gas * air.t_surface_k / (air.molar_kg * g);
    // Up to where the air is too thin to glow: forty of its scale heights.
    let profile: Vec<_> = (0..=160)
        .map(|i| {
            let z = h * f64::from(i) / 4.0;
            let (t, p) = above.at(z);
            sse_field::AirLevel {
                height_m: z,
                number_density_m3: p * 1e5 / (k_b * t),
                mean_mass_u: air.molar_kg / (avogadro * m_u),
            }
        })
        .take_while(|l| l.number_density_m3 > 1e6 && l.number_density_m3.is_finite())
        .collect();
    (profile.len() > 1 && !gases.is_empty()).then_some(sse_field::UpperAir {
        gases,
        profile,
        base_pressure_pa: None,
        scale_height_m: None,
        gravity_m_s2: None,
        source: String::new(),
    })
}

pub(crate) fn read_system(
    ch: &Chronicle,
    seed: &sse_core::Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    sheet: &sse_reference::Reference,
    storms: &[StormAt],
) -> Result<Response, Response> {
    let ss = sse_surface::settings();
    let w = worlds_at(ch, seed, system, at_s, run, &ss)?;
    let bodies = read_worlds_in(&w, seed, system, sheet, &|_| true, storms)?;
    Ok(Response::FieldRead { bodies })
}

/// The field reads of the planets asked for by address, from a system's
/// worlds already in hand, in the star's everyday wind.
pub(crate) fn read_worlds(
    w: &crate::adopt::Worlds,
    seed: &sse_core::Seed,
    system: &Address,
    sheet: &sse_reference::Reference,
    wanted: &dyn Fn(&str) -> bool,
) -> Result<Vec<serde_json::Value>, Response> {
    read_worlds_in(w, seed, system, sheet, wanted, &[])
}

/// As [`read_worlds`], with the star's ejections blowing past some worlds.
fn read_worlds_in(
    w: &crate::adopt::Worlds,
    seed: &sse_core::Seed,
    system: &Address,
    sheet: &sse_reference::Reference,
    wanted: &dyn Fn(&str) -> bool,
    storms: &[StormAt],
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
            let mut body = f.body.clone();
            let storm = take_storm(&mut body, &p.address, p.a_au * AU, storms)?;
            let read = match &storm {
                Some(_) => (*sse_kept::get::<sse_field::Read>(&(&body, &set)))
                    .clone()
                    .map_err(|e| err("bad_field", e))?,
                None => f.read.clone(),
            };
            let mut v = serde_json::to_value(&read).expect("serialisable");
            if let Some(s) = &storm {
                v["storm"] = serde_json::to_value(s).expect("serialisable");
            }
            v["address"] = serde_json::Value::String(p.address.clone());
            v["name"] = serde_json::Value::String(p.name.clone());
            v["glance"] = glance(&read, "measured", Some(true));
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
        let mut body = sse_field::Body {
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
            upper_air: env
                .zip(envl.as_ref())
                .filter(|_| !air_missing)
                .and_then(|(b, e)| upper_air(&ss, e, b)),
            rings_outer_m: 0.0,
            gm_m3_s2: 0.0,
            radial_diffusion_d0_per_s: 0.0,
            polarity: 0.0,
            calm_wind: None,
        };
        let storm = take_storm(&mut body, &p.address, p.a_au * AU, storms)?;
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
        if body.upper_air.is_some() {
            r.stand_ins.push("the high air is this world's own air column carried up at its cold steady warmth (no hot, thin top yet), with a third of its oxygen split into atoms, as over Earth (F-AU5)".into());
        }
        let mut v = serde_json::to_value(&r).expect("serialisable");
        if let Some(s) = &storm {
            v["storm"] = serde_json::to_value(s).expect("serialisable");
        }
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
        calm_wind: None,
    };
    let set = crate::systems::field_settings(sheet);
    let r = sse_kept::get::<sse_field::Read>(&(&body, &set));
    let shield = r.as_ref().as_ref().ok()?.shield.as_ref()?;
    Some(yearly_msv(shield).1 * per_s)
}

#[cfg(test)]
mod tests {
    /// AU3: a world's high air is worked out from its own gases and its own
    /// air column, and shines in those gases' own lines.
    #[test]
    fn the_high_air_shines_in_its_own_gases() {
        let s = sse_surface::scenario::settings();
        let f = sse_surface::scenario::fixtures();
        let world = |address: &str| f.iter().map(|f| &f.body).find(|b| b.label == address);
        let earth = world("Earth").expect("an Earth fixture");
        let lines = |b: &sse_surface::Body| {
            let air = super::upper_air(&s, &sse_surface::envelope(&s, b), b).expect("high air");
            for w in air.profile.windows(2) {
                assert!(w[1].height_m > w[0].height_m);
                assert!(w[1].number_density_m3 < w[0].number_density_m3);
            }
            let g = sse_field::glow::glow(1e11, 4e3, &air, None).expect("a glow");
            // The commonest auroral electrons stop a little over 100 km up (the
            // real green arc is brightest at 100 to 120 km): air held cold
            // all the way up let them down to about 95.
            let km = g.stops_at_m / 1000.0;
            assert!((100.0..130.0).contains(&km), "{km:.0} km");
            g.emissions
                .iter()
                .map(|e| e.line.clone())
                .collect::<Vec<_>>()
        };
        let mut own = earth.clone();
        own.air = [("n2".to_string(), 0.78), ("o2".to_string(), 0.21)].into();
        own.pressure_bar = 1.0;
        let green = lines(&own);
        assert!(green.iter().any(|l| l.contains("oi")), "{green:?}");
        // The same world with no oxygen has none of its lines.
        own.air = [("n2".to_string(), 1.0)].into();
        let blue = lines(&own);
        assert!(!blue.is_empty(), "nitrogen shines");
        assert!(!blue.iter().any(|l| l.contains("oi")), "{blue:?}");
        // No air, no high air.
        own.air.clear();
        own.pressure_bar = 0.0;
        assert!(super::upper_air(&s, &sse_surface::envelope(&s, &own), &own).is_none());
    }
}
