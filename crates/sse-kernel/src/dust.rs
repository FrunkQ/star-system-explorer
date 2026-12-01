//! TX3: the system's dust as a fact of `resolved_system` (`dust`), and what
//! reaches each world (`body.meteoroid_mass_flux`, `body.meteoroid_speed`).
//! The physics is `sse_small::dust`; this file only gathers its inputs.
//!
//! A formation system's dust comes from the clouds its formation left; the
//! catalogued Solar System's from the measured reservoirs in the small-body
//! pack (`small_bodies.dust.sol`), chosen by its address (`.../sys:sol`).
//! Any other catalogued system has no reservoirs on record, so no dust
//! fact (said in the package log, TX3).

use crate::adopt::as_f64;
use sse_core::cbor::Value;
use sse_core::Address;
use sse_small::dust::{Dust, Planet};
use sse_small::Host;
use sse_time::epoch::SystemSpec;
use std::collections::BTreeMap;

type Facts = BTreeMap<Address, BTreeMap<String, Value>>;

/// A constant of the sheet in force (the shipped sheet outside a call).
fn sheet(id: &str) -> f64 {
    static BASE: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    sse_physics::constant(id)
        .or_else(|| {
            BASE.get_or_init(sse_reference::Reference::base)
                .constant(id)
        })
        .unwrap_or(f64::NAN)
}

/// The system's dust, when something makes it.
pub(crate) fn system_dust(
    run: Option<&sse_formation::pipeline::SystemRun>,
    spec: Option<&SystemSpec>,
    facts: &Facts,
    bodies: &[sse_surface::Body],
) -> Option<Dust> {
    let s = crate::small::settings();
    s.dust.as_ref()?;
    let (host, reservoirs) = match run {
        Some(run) => {
            let l = run.leftovers.as_ref()?;
            (
                crate::small::host_of(run),
                sse_small::dust::reservoirs_of(&l.clouds, &s),
            )
        }
        None => {
            let sp = spec?;
            // The catalogued Solar System sits at `.../sys:sol` (as the
            // renderer's aurora finds it); its spec is named by its address.
            if !sp.name.eq_ignore_ascii_case("sol") && !sp.system.ends_with("/sys:sol") {
                return None;
            }
            let star: Address = sp.star_address.parse().ok()?;
            let l_w = facts.get(&star)?.get("star.luminosity").and_then(as_f64)?;
            (
                Host {
                    luminosity_lsun: l_w / sheet("L_sun"),
                    mass_msun: sp.star_mass,
                    // The spec's age is already the date read.
                    age_myr: sp.age_myr,
                },
                sse_small::dust::sol_reservoirs(&s),
            )
        }
    };
    let planets: Vec<Planet> = bodies
        .iter()
        .filter_map(|b| {
            let o = b
                .orbit
                .as_ref()
                .filter(|o| o.host_msun >= sse_surface::weathering::STAR_MSUN)?;
            Some(Planet {
                name: b.label.clone(),
                a_au: o.a_au,
                mass_kg: b.mass_earth * sheet("M_earth"),
                radius_m: b.radius_earth * sheet("R_earth_mean"),
            })
        })
        .collect();
    sse_small::dust::dust(&reservoirs, &planets, &host, &s)
}

/// What reaches each world: mass per square metre of its ground each second
/// and the speed it arrives at (its own gravity focuses and speeds it), at
/// its distance from the star (a moon's is its planet's). Facts already on
/// record win.
pub(crate) fn world_facts(dust: &Dust, facts: &mut Facts, bodies: &[sse_surface::Body]) {
    for b in bodies {
        let Some(r_au) = crate::adopt::star_distance_au(bodies, b) else {
            continue;
        };
        let m = b.mass_earth * sheet("M_earth");
        let r = b.radius_earth * sheet("R_earth_mean");
        if r <= 0.0 {
            continue;
        }
        let v_esc = sse_core::math::sqrt(2.0 * sheet("G") * m / r);
        let Some((flux, speed)) = dust.on_world(r_au, v_esc) else {
            continue;
        };
        let row = facts.entry(b.address.clone()).or_default();
        row.entry("body.meteoroid_mass_flux".to_string())
            .or_insert(Value::Float(flux));
        row.entry("body.meteoroid_speed".to_string())
            .or_insert(Value::Float(speed));
    }
}
