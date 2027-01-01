//! `plan_route`: NAV (T3) through the kernel. The system comes from a NAV
//! fixture (`sol`), an inline `nav` system, or an adopted system in the open
//! universe, read at `at_s` like `resolved_system` (planets from its
//! SystemSpec, radii from the surface bodies, the star from its facts).

use crate::adopt::worlds_at;
use crate::err;
use crate::protocol::Response;
use sse_chronicle::Chronicle;
use sse_core::quantity::consts::{L_SUN, R_EARTH, R_SUN};
use sse_core::{math as m, Address};
use sse_formation::pipeline::SystemRun;
use sse_nav::{Belt, NavBody, NavSettings, NavSystem, RouteRequest, Ship};
use std::collections::BTreeMap;

pub(crate) enum Source<'a> {
    Fixture(&'a str),
    Inline(&'a NavSystem),
    System {
        ch: &'a Chronicle,
        system: &'a Address,
        at_s: Option<i64>,
        run: Option<&'a SystemRun>,
        ports: &'a [String],
        /// Read each body's air too (a ship at a world).
        air: bool,
        /// The universe's seed: a body with no dated phase is placed by the
        /// same draw `orbits_at` makes, so NAV and the chart agree.
        seed: &'a sse_core::Seed,
    },
}

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

/// A ship given as a template id or in full.
/// A ship as a request names it: a template id from the pack (`"far-trader"`)
/// or a whole sse-nav `Ship`.
#[derive(Clone, Debug, serde::Serialize)]
#[serde(untagged)]
pub enum ShipArg {
    Template(String),
    Built(Box<Ship>),
}

impl<'de> serde::Deserialize<'de> for ShipArg {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        match <serde_json::Value as serde::Deserialize>::deserialize(d)? {
            serde_json::Value::String(id) => Ok(ShipArg::Template(id)),
            other => serde_json::from_value(other)
                .map(|s| ShipArg::Built(Box::new(s)))
                .map_err(serde::de::Error::custom),
        }
    }
}

/// The ship a request names: its template from the settings, or as given.
pub(crate) fn ship(s: &NavSettings, v: &ShipArg) -> Result<Ship, Response> {
    match v {
        ShipArg::Template(id) => s.ships.get(id).cloned().ok_or_else(|| {
            err(
                "unknown_ship",
                format!(
                    "no ship template {id}; templates: {}",
                    s.ships.keys().cloned().collect::<Vec<_>>().join(", ")
                ),
            )
        }),
        ShipArg::Built(b) => Ok((**b).clone()),
    }
}

/// As `ship`, for a ship inside a larger untyped value.
pub(crate) fn ship_value(s: &NavSettings, v: &serde_json::Value) -> Result<Ship, Response> {
    let a: ShipArg = serde_json::from_value(v.clone()).map_err(|e| bad(format!("ship: {e}")))?;
    ship(s, &a)
}

/// A ship given inside an untyped value, as a request would give it.
pub(crate) fn ship_arg(v: serde_json::Value) -> Result<ShipArg, Response> {
    serde_json::from_value(v).map_err(|e| bad(format!("ship: {e}")))
}

/// A kept design's ship or build, as a request would give them: a pack ship by
/// id, a ship record, or a build recipe.
pub(crate) fn made(
    d: &sse_nav::design::Design,
) -> Result<(Option<ShipArg>, Option<serde_json::Value>), Response> {
    let (ship, build) = d.ship_or_build();
    Ok((ship.map(ship_arg).transpose()?, build))
}

/// An adopted system as NAV reads it.
#[allow(clippy::too_many_arguments)]
fn from_system(
    ch: &Chronicle,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    ports: &[String],
    with_air: bool,
    seed: &sse_core::Seed,
) -> Result<(NavSystem, Option<f64>), Response> {
    let ss = sse_surface::settings();
    let w = worlds_at(ch, seed, system, at_s, run, &ss)?;
    let docks = crate::forms::docks_in(&w, seed);
    let spec = w.spec.ok_or_else(|| {
        err(
            "no_orbits",
            format!("{system} has no star mass and age, so no orbits to fly"),
        )
    })?;
    // BV5: each body's own numbers from the one body view (its row, in SI);
    // the spec gives only the list and the elements `one_ephemeris` starts from.
    let view = sse_core::body::Bodies::of(&w.facts, system);
    let star = spec
        .star_address
        .parse::<Address>()
        .ok()
        .and_then(|a| view.get(&a));
    // The star's one light and size (`starshine`); a rough guess from its
    // mass where nothing says.
    let lum = star
        .and_then(|v| crate::starshine::of(v.row))
        .map(|l| l / L_SUN)
        .unwrap_or(m::pow(spec.star_mass, 4.0));
    let radius = star
        .and_then(|v| v.num("body.radius"))
        .filter(|r| *r > 0.0)
        .map_or_else(|| m::pow(spec.star_mass, 0.8), |r| r / R_SUN);
    // The physics in force's Earth mass: NAV's bodies are in Earth masses.
    let earth_kg = sse_physics::constant_or_base("M_earth");
    // RF2: what a ship could make fuel of at each world, off its makeup.
    let sheet = sse_physics::sheet_with("elements");
    let mut sources = crate::inventory::sources_of(
        &w.bodies,
        run,
        spec.z,
        &sse_nav::settings().voyage.refuel,
        &sheet,
    )?;
    let bodies = spec
        .planets
        .iter()
        .filter_map(|p| {
            let me = p.address.parse::<Address>().ok().and_then(|a| view.get(&a));
            // Swallowed or set loose: no longer anywhere to fly to.
            if me.is_some_and(|v| !v.here()) {
                return None;
            }
            let surface = w.bodies.iter().find(|b| b.address.to_string() == p.address);
            let air = surface.filter(|_| with_air).and_then(|b| air_of(&ss, b));
            let mass_earth = me
                .and_then(|v| v.mass_kg())
                .zip(earth_kg)
                .map_or(p.mass_me, |(kg, e)| kg / e);
            // The built world's radius (solid where it has ground), else the
            // row's, else mass-radius (Chen and Kipping 2017, rocky branch).
            let rad = surface
                .map(|b| b.radius_earth * R_EARTH)
                .or_else(|| me.and_then(|v| v.radius_m()))
                .unwrap_or(R_EARTH * m::pow(mass_earth.max(1e-6), 0.28));
            Some(NavBody {
                address: p.address.clone(),
                name: p.name.clone(),
                mass_earth,
                radius_m: rad,
                a_au: p.a_au,
                e: p.e,
                i_deg: p.i_deg,
                node_deg: p.node_deg,
                varpi_deg: p.varpi_deg,
                mean_longitude_deg: p.mean_longitude_deg,
                port: ports.contains(&p.address),
                stock: vec![],
                sources: sources.remove(&p.address),
                magnetic_moment_a_m2: me
                    .and_then(|v| v.num("body.magnetic_moment"))
                    .filter(|x| x.is_finite() && *x > 0.0),
                belts: None,
                air,
                // The record's day; its sign (a backwards turn) is not kept there.
                day_s: me
                    .and_then(|v| v.num("body.rotation_period"))
                    .filter(|d| d.is_finite() && *d != 0.0),
                // Set with its elements below, from where the chart places it.
                motion: None,
            })
        })
        .collect::<Vec<NavBody>>();
    // A world with no orbit to fly to (one whose figures are not known here) still goes by its name.
    let unplaced = view
        .iter()
        .filter(|v| !bodies.iter().any(|b| b.address == v.address.to_string()))
        .filter_map(|v| Some((v.address.to_string(), v.text("name")?.to_string())))
        .collect();
    let now_s = crate::adopt::present_of(&spec) as f64;
    let t_read = (w.at_s != i64::MAX).then_some(w.at_s as f64);
    let mut sys = NavSystem {
        name: spec.name.clone(),
        star_name: star
            .and_then(|v| {
                v.text("name.common")
                    .or_else(|| v.text("name"))
                    .or_else(|| v.text("v3.name"))
            })
            .filter(|n| *n != spec.name)
            .map(str::to_string),
        star_mass_msun: spec.star_mass,
        star_luminosity_lsun: lum,
        star_radius_rsun: radius,
        t0_s: now_s,
        bodies,
        belts: spec
            .debris
            .iter()
            .map(|d| Belt {
                name: d.name.clone(),
                a_in_au: d.a_in_au,
                a_out_au: d.a_out_au,
            })
            .collect(),
        structures: vec![],
        system_names: unplaced,
        moons: None,
        near: vec![],
    };
    one_ephemeris(&mut sys, &w.facts, system, Some(seed));
    if !docks.is_empty() {
        sys.structures = structures(docks, &w.facts, system, sys.t0_s as i64, seed);
    }
    let held: Vec<(Address, String)> = sys
        .bodies
        .iter()
        .filter_map(|b| Some((b.address.parse().ok()?, b.name.clone())))
        .collect();
    let Some(moons) = crate::orbits::MoonPlaces::read(&w.facts, system, Some(seed), &held) else {
        return Ok((sys, t_read));
    };
    // RM1: each moon as a place to go, off the same body view as the worlds it goes round.
    let now = sse_core::time::Instant::seconds(sys.t0_s as i64);
    for (address, planet) in moons.all() {
        use sse_nav::Moons as _;
        let key = address.to_string();
        let (Some(at), Some(host), Some(me)) =
            (moons.at(&key, now), sys.held(&planet), view.get(address))
        else {
            continue;
        };
        let surface = w.bodies.iter().find(|b| b.address == *address);
        let radius = surface
            .map(|b| b.radius_earth * R_EARTH)
            .or_else(|| me.radius_m());
        let (Some(radius_m), Some(mass_earth)) = (
            radius.filter(|r| *r > 0.0),
            me.mass_kg()
                .zip(earth_kg)
                .map(|(kg, e)| kg / e)
                .filter(|m| *m > 0.0),
        ) else {
            continue;
        };
        // How far out it is: half the long axis of the path it is on.
        let (r, v) = (
            sse_nav::kepler::norm(at.r_m),
            sse_nav::kepler::norm(at.v_m_s),
        );
        let a_m = 1.0 / (2.0 / r - v * v / host.mu());
        let body = NavBody {
            address: key.clone(),
            name: moons.name(&key).unwrap_or_else(|| key.clone()),
            mass_earth,
            radius_m,
            port: ports.contains(&key),
            stock: vec![],
            sources: sources.remove(&key),
            magnetic_moment_a_m2: me
                .num("body.magnetic_moment")
                .filter(|x| x.is_finite() && *x > 0.0),
            belts: None,
            air: surface.filter(|_| with_air).and_then(|b| air_of(&ss, b)),
            day_s: me
                .num("body.rotation_period")
                .filter(|d| d.is_finite() && *d != 0.0),
            ..host.clone()
        };
        sys.near.push(sse_nav::moons::NavMoon {
            body,
            planet,
            a_m: if a_m.is_finite() && a_m > 0.0 { a_m } else { r },
        });
    }
    sys.moons = Some(sse_nav::MoonsKnown(std::rc::Rc::new(moons)));
    Ok((sys, t_read))
}

/// The structures a ship can hold to, each dock placed by the axes the chart
/// draws its world turned to, so a held ship is where the structure is drawn.
fn structures(
    docks: Vec<(Address, String, Address, Vec<sse_nav::forms::Dock>)>,
    facts: &crate::adopt::Facts,
    system: &Address,
    t0: i64,
    seed: &sse_core::Seed,
) -> Vec<sse_nav::docks::Structure> {
    let zero_s = crate::clock::present_s();
    docks
        .into_iter()
        .map(|(a, name, at, docks)| {
            let star = facts.get(&at).is_some_and(sse_core::body::is_star);
            let day = docks
                .iter()
                .find(|d| matches!(d.way, sse_nav::forms::DockWay::Ground { .. }))
                .map_or(0.0, |d| d.turn_s);
            let stand = if star {
                None
            } else {
                turning(facts, system, &at, day, t0, seed)
            }
            .unwrap_or(sse_nav::docks::Stand {
                x: [1.0, 0.0, 0.0],
                z: [0.0, 0.0, 1.0],
                turn_s: day,
                from_s: t0,
                zero_s,
            });
            sse_nav::docks::Structure {
                address: a.to_string(),
                name,
                around: if star { "star".into() } else { at.to_string() },
                docks: docks
                    .iter()
                    .map(|d| sse_nav::docks::Place::of(d, &stand))
                    .collect(),
            }
        })
        .collect()
}

/// How far from the date its docks were placed at a system still answers for
/// them, s: a turn timed over a thousand turns is out by a degree in centuries.
const DOCKS_HOLD_S: i64 = 3_000_000_000;

/// A system's docks placed again by its worlds' axes about `at_s`, when that
/// is far from its present. Nothing to do in a system without structures.
pub(crate) fn docks_near(
    sys: &mut NavSystem,
    u: &crate::Universe,
    system: Option<&str>,
    at_s: i64,
) -> Result<(), Response> {
    let far = at_s.abs_diff(sys.t0_s as i64) > DOCKS_HOLD_S as u64;
    let Some(a) = system.filter(|_| far && !sys.structures.is_empty()) else {
        return Ok(());
    };
    let a = crate::in_universe(&u.root, a)?;
    let ss = sse_surface::settings();
    let run = u.runs.get(&a.to_string());
    let w = worlds_at(&u.chronicle, &u.seed, &a, None, run, &ss)?;
    let docks = crate::forms::docks_in(&w, &u.seed);
    sys.structures = structures(docks, &w.facts, &a, at_s, &u.seed);
    Ok(())
}

/// How many turns a world's own axes are followed to time one of them.
const TURNS_TIMED: f64 = 1000.0;

/// A world's axes at `t0` and how long it takes to turn once, timed by the
/// axes the chart draws it by: `day_s`, its day as it is written, only says
/// how many turns to count. Negative when it turns backwards.
// plumbing: turns counted between two dates
fn turning(
    facts: &crate::adopt::Facts,
    system: &Address,
    at: &Address,
    day_s: f64,
    t0: i64,
    seed: &sse_core::Seed,
) -> Option<sse_nav::docks::Stand> {
    let far = m::round(TURNS_TIMED * day_s.abs()) as i64;
    let placed = crate::orbits::orbits_at(
        facts,
        system,
        &[t0, t0 + m::round(day_s.abs() / 8.0) as i64, t0 + far],
        Some(seed),
    );
    let me = placed.iter().find(|p| p.address == at.to_string())?;
    let [x, z] = me.at.first()?.axes?;
    // How far round its own axis longitude 0 has gone since.
    let gone = |i: usize| -> Option<f64> {
        let [q, _] = me.at.get(i)?.axes?;
        let y = [
            z[1] * x[2] - z[2] * x[1],
            z[2] * x[0] - z[0] * x[2],
            z[0] * x[1] - z[1] * x[0],
        ];
        let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        Some(m::atan2(dot(q, y), dot(q, x)))
    };
    let turn_s = if far > 0 {
        let way = if gone(1)? < 0.0 { -1.0 } else { 1.0 };
        far as f64 / (way * TURNS_TIMED + gone(2)? / m::TAU)
    } else {
        0.0
    };
    Some(sse_nav::docks::Stand {
        x,
        z,
        turn_s,
        from_s: t0,
        zero_s: crate::clock::present_s(),
    })
}

/// How far either side of NAV's reference time a planet is placed to read its
/// velocity, s.
const STATE_STEP_S: i64 = 60;

/// One ephemeris for flights and the chart: each planet's elements at NAV's
/// reference time are the osculating elements of where `orbits_at` puts it
/// then and how it moves (a measured motion model, a dated phase at its own
/// epoch, or the seed's draw), so a course solved to a world arrives where the
/// chart draws that world. The raw facts alone miss both: a world on a motion
/// model (the real Sol's VSOP87 planets) has no elements written, and a
/// dated phase is at its own epoch, not at the system's present. A plain
/// orbit is then two-body from there, exactly as the chart draws it; a body
/// on a motion model also carries the model, so NAV reads the series at
/// every date as the chart does (`NavSystem::at_date`) and a decades-long
/// flight's fly-bys meet the world. A planet `orbits_at` cannot place, or
/// whose state is not a bound orbit, keeps the facts' elements.
fn one_ephemeris(
    sys: &mut NavSystem,
    facts: &crate::adopt::Facts,
    system: &Address,
    seed: Option<&sse_core::Seed>,
) {
    let t0 = sys.t0_s as i64;
    let placed = crate::orbits::orbits_at(
        facts,
        system,
        &[t0 - STATE_STEP_S, t0, t0 + STATE_STEP_S],
        seed,
    );
    let star_mu = sys.mu();
    for b in &mut sys.bodies {
        let Some(p) = placed
            .iter()
            .find(|p| p.placed && p.address == b.address && p.at.len() == 3)
        else {
            continue;
        };
        let until_s = p
            .address
            .parse::<Address>()
            .ok()
            .and_then(|a| facts.get(&a))
            .and_then(crate::motion::by_hand_since);
        // A body on a motion model is placed by that model at every date,
        // as the chart places it (its elements below stay for sizes: Hill
        // radius, parking orbits).
        if let Some(note) = p.motion.as_ref().filter(|n| n.unused.is_none()) {
            b.motion = p
                .address
                .parse::<Address>()
                .ok()
                .and_then(|a| crate::orbits::anchor_of(facts, &a))
                .map(|anchor_s| sse_nav::NavMotion {
                    model: note.model.clone(),
                    anchor_s,
                    until_s,
                });
        }
        // An orbit set by hand that takes over after the reference time: its
        // elements are read on that day and run back, since they are only
        // used from then on (the model places the world until then).
        let ahead = until_s.filter(|u| *u > t0).and_then(|u| {
            let at = [u, u + STATE_STEP_S, u + 2 * STATE_STEP_S];
            let own = crate::orbits::orbits_at(facts, system, &at, seed);
            let q = own.into_iter().find(|q| q.address == b.address)?;
            (q.at.len() == 3).then_some((q, (u + STATE_STEP_S - t0) as f64))
        });
        let (p, since_s) = ahead.as_ref().map_or((p, 0.0), |(q, s)| (q, *s));
        let (before, now, after) = (&p.at[0], &p.at[1], &p.at[2]);
        let v = [0, 1, 2].map(|k| (after.r_m[k] - before.r_m[k]) / (2 * STATE_STEP_S) as f64);
        let Some([a, e, inc, node, peri, mean]) =
            crate::orbits::elements_from_state(now.r_m, v, star_mu + b.mu())
        else {
            continue;
        };
        let deg = 180.0 / m::PI;
        let wrap = |x: f64| x.rem_euclid(360.0);
        let mean = if since_s > 0.0 {
            let mass_kg = (star_mu + b.mu()) / sse_core::quantity::consts::G;
            let Ok(period) = sse_physics::run("sse.orbit.period", &[a, mass_kg]) else {
                continue;
            };
            mean - m::TAU * since_s / period[0]
        } else {
            mean
        };
        b.a_au = a / sse_core::quantity::consts::AU;
        b.e = e.min(0.9);
        b.i_deg = inc * deg;
        b.node_deg = wrap(node * deg);
        b.varpi_deg = wrap((node + peri) * deg);
        b.mean_longitude_deg = wrap((node + peri + mean) * deg);
    }
}

/// A surface body's air as the entry checks read it: S7's guess from its
/// pressure and temperature (the same gas the descent and the cover use).
fn air_of(ss: &sse_surface::SurfaceSettings, b: &sse_surface::Body) -> Option<sse_nav::entry::Air> {
    let env = sse_surface::envelope(ss, b);
    // BV6: a giant by its computed envelope depth, not the surface's label.
    let giant = b.deep_envelope;
    if b.pressure_bar <= 0.0 && !giant {
        // Known to be airless.
        return Some(sse_nav::entry::Air {
            pressure_pa: 0.0,
            temperature_k: env.t_surface_now_k,
            molar_kg: 0.0,
            scale_height_m: None,
            gas: String::new(),
            ground: !giant,
        });
    }
    let a = sse_surface::cover::Air::of(ss, &env, b, None);
    Some(sse_nav::entry::Air {
        pressure_pa: a.pressure_bar * 1.0e5,
        temperature_k: a.t_surface_k,
        molar_kg: a.molar_kg,
        scale_height_m: None,
        gas: a.gas,
        ground: !giant,
    })
}

/// `ship_at_world`: what a ship can do at each of some worlds (aerocapture,
/// entry, landing, take-off), with the dangers, margins, what goes wrong and
/// rough chances. Arrival speed is the caller's, or a Hohmann transfer from
/// the next body in.
pub(crate) fn ship_at_world(
    source: Source,
    ship_v: &ShipArg,
    worlds: &[String],
    v_inf_m_s: Option<f64>,
) -> Result<serde_json::Value, Response> {
    let s = nav_settings();
    let (sys, _) = nav_system(source)?;
    let ship = ship(&s, ship_v)?;
    let mut rows = vec![];
    for w in worlds {
        let b = sys.body(w).ok_or_else(|| {
            err(
                "unknown_body",
                format!(
                    "no body {w} in {}; bodies: {}",
                    sys.name,
                    sys.bodies
                        .iter()
                        .map(|b| b.name.clone())
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
            )
        })?;
        let (v_inf, arrival) = match v_inf_m_s {
            Some(v) if v >= 0.0 && v.is_finite() => (v, "arriving at the given speed".to_string()),
            Some(_) => return Err(bad("v_inf_m_s: a speed of 0 or more")),
            None => sse_nav::entry::hohmann_arrival(&sys, b),
        };
        rows.push(sse_nav::entry::at_world(
            &s.entry,
            &s.descent,
            &ship,
            b,
            b.air.as_ref(),
            v_inf,
            arrival,
        ));
    }
    Ok(serde_json::json!({
        "system": sys.name,
        "ship": ship,
        "worlds": rows,
        "model": [
            "air: isothermal and exponential from the ground (or 1 bar on a giant)",
            "aerocapture: one ballistic grazing pass (Vinh, Busemann and Culp 1980), heating by Sutton and Graves 1971",
            "entry and landing: the descent scene's own flight (S5) with the ship's numbers",
            "powered landing and take-off: a low orbit's speed plus a gravity loss (stand-in)",
            "chances are stand-ins; nothing is rolled: the GM decides",
        ],
    }))
}

/// `jump_map`: where a pack's FTL rule lets a leg begin (or end) in the system at a time.
pub(crate) fn jump_map(
    source: Source,
    rule_v: &serde_json::Value,
    end: bool,
    at_s: Option<f64>,
) -> Result<serde_json::Value, Response> {
    let (sys, _) = nav_system(source)?;
    let rule: sse_nav::ftl::FtlRule =
        serde_json::from_value(rule_v.clone()).map_err(|e| bad(format!("rule: {e}")))?;
    let places = if end { &rule.end } else { &rule.start };
    let map = sse_nav::ftl::jump_map(&sys, places, at_s.unwrap_or(sys.t0_s));
    Ok(serde_json::json!({ "system": sys.name, "rule": rule, "map": map }))
}

/// Read each magnetised body's radiation belts from the field model (MF7,
/// `read_field`), at the star's wind for its orbit, so NAV's belt hazard is
/// the computed one. Bodies with no moment keep NAV's stand-in.
pub(crate) fn fill_belts(
    sys: &mut NavSystem,
    sheet: &sse_reference::Reference,
    s: &sse_nav::NavSettings,
) {
    let set = crate::systems::field_settings(sheet);
    let rs = &s.radiation;
    // The Solar System's own field reads (MF14a fixture: measured dipoles,
    // the wind at each planet, moons and their plasma), matched by name.
    let sol: Vec<sse_field::SolField> = if sys.name.eq_ignore_ascii_case("sol") {
        sheet
            .constant("m_p")
            .and_then(|mp| sse_field::solar_system(&set, mp).ok())
            .unwrap_or_default()
    } else {
        vec![]
    };
    for b in &mut sys.bodies {
        let read = match sol.iter().find(|f| f.name.eq_ignore_ascii_case(&b.name)) {
            Some(f) => Some(f.read.clone()),
            None => {
                let Some(mom) = b.magnetic_moment_a_m2.filter(|&m| m > 0.0) else {
                    continue;
                };
                let a = b.a_au.max(1e-3);
                let p = rs.wind_pressure_1au_pa / (a * a);
                let v = rs.wind_speed_m_s;
                serde_json::from_value::<sse_field::Body>(serde_json::json!({
                    "address": b.address,
                    "radius_m": b.radius_m,
                    "moment_a_m2": mom,
                    "wind": {"density_kg_m3": p / (v * v), "speed_m_s": v},
                }))
                .ok()
                .and_then(|fb| sse_field::read(&fb, &set).ok())
            }
        };
        if let Some(belts) = read.and_then(|r| r.belts) {
            b.belts = Some(sse_nav::BeltProfile {
                inner_m: belts.inner_m,
                outer_m: belts.outer_m,
                shields_g_cm2: belts.shields_kg_m2.iter().map(|k| k / 10.0).collect(),
                shells: belts
                    .shells
                    .iter()
                    .map(|sh| (sh.distance_m, sh.dose_sv_h.clone()))
                    .collect(),
                source: "electron belts filled after strong injections, MF7; no proton belt yet"
                    .into(),
            });
        }
    }
}

/// Starlight at a body of the system, W/m² (none: not a body there),
/// through the light door (LD1).
fn flux_at(sys: &NavSystem, place: &serde_json::Value) -> Option<f64> {
    let b = sys.body(place.as_str()?)?;
    let r = b.a_au * sse_core::quantity::consts::AU;
    (r > 0.0).then(|| sys.starlight_w_m2(r))
}

/// Tolerance of the power books: what the stated figures need may exceed
/// what the ledger gives by this share before the books are said not to
/// close (the same 2% as FT6's energy in against energy out).
pub(crate) const POWER_TOLERANCE: f64 = 0.02;

/// RK9 part 2: a ship as its fitted parts make it, at the dimmer of the
/// leg's ends (sunlight power is held at the dimmer end, not integrated
/// along the path: fudge register), with its power books. A ship with no
/// `engines` comes back as given, with no books.
pub(crate) fn powered(
    ship: Ship,
    defs: &BTreeMap<String, sse_nav::power::EngineDef>,
    fluxes: &[Option<f64>],
    t_s: f64,
) -> (Ship, Option<serde_json::Value>) {
    let known: Vec<f64> = fluxes.iter().flatten().copied().collect();
    let flux = known.iter().copied().fold(f64::INFINITY, f64::min);
    let flux = if flux.is_finite() { flux } else { 0.0 };
    let Some((l, s)) = ship.effective(defs, flux, t_s as i64) else {
        return (ship, None);
    };
    let mut b = books(&l, &s, flux);
    if ship.sunlit_power() && known.is_empty() {
        b["why"]
            .as_array_mut()
            .expect("a list")
            .push("no world to read the starlight at: sunlight power is taken as none".into());
    }
    (s, Some(b))
}

/// The ledger as the card reads it: the flows, spare power, heat, what came
/// from nowhere, and one balance shaped like `tech_reading`'s.
pub(crate) fn books(l: &sse_nav::power::Ledger, s: &Ship, flux: f64) -> serde_json::Value {
    let supply = l.engines.iter().map(|e| e.jet_w - e.nowhere_w).sum::<f64>();
    let demand = supply + l.nowhere_w;
    let closes = l.nowhere_w <= POWER_TOLERANCE * demand.max(0.0);
    let mut balance = serde_json::json!({
        "id": "power-books", "name": "Power the jets carry against power they are given",
        "demand": demand, "supply": supply, "unit": "W", "closes": "at_most",
        "tolerance": POWER_TOLERANCE, "ok": closes,
        "times": if supply > 0.0 { demand / supply } else if demand > 0.0 { f64::INFINITY } else { 1.0 },
        "inputs": {"made_w": l.made_w, "wanted_w": l.wanted_w, "nowhere_w": l.nowhere_w},
    });
    if !closes {
        balance["says"] = format!(
            "the books do not close by {} MW: {}",
            (l.nowhere_w / 1e4).round() / 100.0,
            l.why.join("; ")
        )
        .into();
    }
    serde_json::json!({
        "flux_w_m2": flux,
        "accel_g": s.accel_g,
        "exhaust_km_s": s.exhaust_km_s,
        "ledger": l,
        "balance": balance,
        "fictional": !closes,
        "why": l.why,
    })
}

/// The radiator panels a ship's heat needs at each temperature it leaves at,
/// each sized by the `sse.ship.radiator_area` block (RK3) with its working.
pub(crate) fn radiators(
    l: &sse_nav::power::Ledger,
    rule: &serde_json::Value,
) -> Result<serde_json::Value, Response> {
    let e = rule
        .get("emissivity")
        .and_then(serde_json::Value::as_f64)
        .ok_or_else(|| bad("radiator.emissivity: a number between 0 and 1"))?;
    let faces = if rule
        .get("two_sided")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(true)
    {
        2.0
    } else {
        1.0
    };
    // ER2: the block in force, run with its settings in force (none passed).
    let block = sse_physics::block(RADIATOR_BLOCK)
        .ok_or_else(|| err("eval", format!("{RADIATOR_BLOCK} is not loaded")))?;
    let d = block.decl();
    let params: [f64; 0] = [];
    let mut out = vec![];
    // Hottest first: the smallest panels.
    for (k, q) in l.heat_by_k.iter().rev() {
        let inputs = [*q, *k as f64, e, faces];
        let a = block
            .eval(&inputs, &params)
            .map_err(|x| err("eval", format!("{RADIATOR_BLOCK}: {}", x.0)))?;
        let ports: serde_json::Map<String, serde_json::Value> = d
            .inputs
            .iter()
            .zip(inputs)
            .map(|(p, v)| (p.name.clone(), v.into()))
            .collect();
        out.push(serde_json::json!({
            "reject_k": k,
            "heat_w": q,
            "area_m2": a.first().copied().unwrap_or(f64::NAN),
            "block": RADIATOR_BLOCK,
            "inputs": ports,
        }));
    }
    Ok(out.into())
}

/// The block that sizes radiator panels.
pub(crate) const RADIATOR_BLOCK: &str = "sse.ship.radiator_area";

pub(crate) struct Ask<'a> {
    pub source: Source<'a>,
    pub ship: &'a ShipArg,
    pub from: &'a serde_json::Value,
    pub to: Option<&'a serde_json::Value>,
    pub depart_s: Option<f64>,
    pub window_days: Option<f64>,
    pub prefer: Option<&'a str>,
    pub rescue: Option<&'a ShipArg>,
    /// The flight computer (TV15): the aim on arrival and the dials.
    pub aim: Option<&'a str>,
    pub dials: Option<&'a sse_nav::computer::Dials>,
    pub sheet: &'a sse_reference::Reference,
    pub engines: &'a BTreeMap<String, sse_nav::power::EngineDef>,
}

/// The NAV system a source names, and the time it was read at (a system's).
pub(crate) fn nav_system(source: Source) -> Result<(NavSystem, Option<f64>), Response> {
    Ok(match source {
        Source::Fixture(name) => (
            sse_nav::scenario::fixture(name).ok_or_else(|| {
                err(
                    "unknown_fixture",
                    format!("no NAV fixture {name}; fixtures: sol"),
                )
            })?,
            None,
        ),
        Source::Inline(v) => (v.clone(), None),
        Source::System {
            ch,
            system,
            at_s,
            run,
            ports,
            air,
            seed,
        } => from_system(ch, system, at_s, run, ports, air, seed)?,
    })
}

pub(crate) fn plan_route(a: Ask) -> Result<serde_json::Value, Response> {
    let s = nav_settings();
    let (mut sys, t_read) = nav_system(a.source)?;
    fill_belts(&mut sys, a.sheet, &s);
    let t0 = a.depart_s.or(t_read).unwrap_or(sys.t0_s);
    let fluxes = [Some(a.from), a.to].map(|p| p.and_then(|p| flux_at(&sys, p)));
    let (fitted, power) = powered(ship(&s, a.ship)?, a.engines, &fluxes, t0);
    let mut req = serde_json::json!({
        "ship": fitted,
        "from": a.from,
        "window_days": a.window_days.unwrap_or(365.0),
    });
    if let Some(t) = a.to {
        req["to"] = t.clone();
    }
    if let Some(d) = a.depart_s.or(t_read) {
        req["depart_s"] = d.into();
    }
    if let Some(p) = a.prefer {
        req["prefer"] = p.into();
    }
    if let Some(r) = a.rescue {
        req["rescue"] = serde_json::to_value(ship(&s, r)?).expect("plain data");
    }
    let req: RouteRequest = serde_json::from_value(req).map_err(|e| bad(format!("route: {e}")))?;
    let mut offer = None;
    let plan = if a.aim.is_some() || a.dials.is_some() {
        let aim: sse_nav::canfly::Aim = serde_json::from_value(a.aim.unwrap_or("hold").into())
            .map_err(|_| bad("aim is one of hold, dock, land, fly_past"))?;
        let dials = a.dials.cloned().unwrap_or_default();
        if let Some(r) = dials.risk.as_deref() {
            if !matches!(r, "safe" | "some" | "any") {
                return Err(bad("dials.risk is one of safe, some, any"));
            }
        }
        let (plan, o) = sse_nav::computer::chart(&s, &sys, &req, aim, &dials)
            .map_err(|e| err("route_refused", e))?;
        offer = Some(o);
        plan
    } else {
        sse_nav::plan(&s, &sys, &req).map_err(|e| err("route_refused", e))?
    };
    let mut v = serde_json::to_value(plan).expect("plain data");
    if let (Some(p), Some(o)) = (power, v.as_object_mut()) {
        o.insert("power".into(), p);
    }
    if let (Some(c), Some(o)) = (offer, v.as_object_mut()) {
        o.insert(
            "computer".into(),
            serde_json::to_value(c).expect("plain data"),
        );
    }
    Ok(v)
}

/// `window_view`: what a sensor sees from beside a body or a point, in a fixture or inline system.
pub(crate) fn window_view(
    fixture: Option<&str>,
    nav: Option<&NavSystem>,
    at_s: Option<f64>,
    from: Option<&str>,
    at_au: Option<[f64; 3]>,
    offset_au: Option<[f64; 3]>,
    sensor: Option<&str>,
) -> Result<serde_json::Value, Response> {
    let s = nav_settings();
    let sys: NavSystem = match (fixture, nav) {
        (Some(name), None) => sse_nav::scenario::fixture(name).ok_or_else(|| {
            err(
                "unknown_fixture",
                format!("no NAV fixture {name}; fixtures: sol"),
            )
        })?,
        (None, Some(v)) => v.clone(),
        _ => return Err(bad("give a fixture or a nav system")),
    };
    let au = |p: [f64; 3]| p.map(|x| x * sse_core::quantity::consts::AU);
    let vp = match (from, at_au, offset_au) {
        (Some(b), None, None) => sse_nav::sky::Viewpoint::Body(b.into()),
        (Some(b), None, Some(o)) => sse_nav::sky::Viewpoint::Near(b.into(), au(o)),
        (None, Some(p), None) => sse_nav::sky::Viewpoint::Point(au(p)),
        (None, None, Some(_)) => return Err(bad("offset_au is from a body: give from too")),
        _ => return Err(bad("give a body to look from or a point at_au, not both")),
    };
    let v = sse_nav::sky::window(
        &s.window,
        &sys,
        &vp,
        at_s.unwrap_or(sys.t0_s),
        sensor.unwrap_or("eye"),
    )
    .map_err(|e| err("window_refused", e))?;
    Ok(serde_json::to_value(v).expect("plain data"))
}

/// `plan_voyage` inside one system (V8 part 3b): the voyage finder over the
/// system's bodies and belts, legs priced by NAV's courses.
pub(crate) struct VoyageAsk<'a> {
    pub ship: &'a ShipArg,
    pub from: &'a str,
    pub to: Option<&'a str>,
    pub depart_s: Option<f64>,
    pub minimise: sse_nav::voyage::Minimise,
    pub visited: &'a [String],
    pub sheet: &'a sse_reference::Reference,
    pub engines: &'a BTreeMap<String, sse_nav::power::EngineDef>,
}

pub(crate) fn plan_voyage(source: Source, a: VoyageAsk) -> Result<serde_json::Value, Response> {
    use sse_nav::voyage::{Goal, Options};
    let s = nav_settings();
    let (mut sys, t_read) = nav_system(source)?;
    fill_belts(&mut sys, a.sheet, &s);
    let t0 = a.depart_s.or(t_read).unwrap_or(sys.t0_s);
    let ends =
        [Some(a.from), a.to].map(|p| p.and_then(|p| flux_at(&sys, &serde_json::Value::from(p))));
    let (ship, power) = powered(ship(&s, a.ship)?, a.engines, &ends, t0);
    let home = sys
        .body(a.from)
        .map(|b| [b.a_au / sse_nav::insystem::AU_PER_PC, 0.0, 0.0])
        .unwrap_or([0.0; 3]);
    let goal = match a.to {
        Some(t) => Goal::To(t.to_string()),
        None => Goal::NearestUnvisited {
            visited: a
                .visited
                .iter()
                .cloned()
                .chain([a.from.to_string()])
                .collect(),
            home,
        },
    };
    let o = Options {
        minimise: a.minimise,
        gambles: false,
        settings: s.voyage.clone(),
    };
    let result = sse_nav::insystem::plan_in_system(&s, &sys, &ship, a.from, &goal, t0, &o);
    // The worlds and belts, and the moons this voyage names or calls at.
    let mut named = vec![a.from];
    named.extend(a.to);
    if let Ok((v, _)) = &result {
        named.extend(v.legs.iter().map(|l| l.to.as_str()));
    }
    let places = sse_nav::insystem::places_with(&sys, &s.voyage.in_system, &named);
    let rows: Vec<serde_json::Value> = places
        .iter()
        .map(|p| {
            serde_json::json!({
                "address": p.id, "name": p.name,
                "a_au": p.xyz_pc[0] * sse_nav::insystem::AU_PER_PC,
                "fuel": p.fuel,
                "belt": p.id.starts_with("belt:"),
                "visited": a.visited.contains(&p.id) || a.visited.contains(&p.name),
            })
        })
        .collect();
    let (voyage, refusals) = match result {
        Ok((v, _)) => (serde_json::to_value(v).expect("plain data"), vec![]),
        Err(r) => (serde_json::Value::Null, r),
    };
    let mut out = serde_json::json!({
        "scale": "system",
        "system": sys.name,
        "ship": ship.name,
        "depart_s": t0,
        "places": rows,
        "voyage": voyage,
        "refusals": refusals,
        "model": [
            "places: the system's bodies and belts; fuel where a world holds what the ship burns, or what it can make its fuel of, off the world's own makeup; at a belt by the pack's rules (ice beyond the snow line at 2.7 au times the square root of the star's luminosity, Ida and Lin 2004, https://arxiv.org/abs/astro-ph/0312144)",
            "a moon is a place when it is named as an end, or when a ship that cannot get there otherwise can fill its tanks at one",
            "body to body: NAV's courses (Hohmann and Lambert transfers with their launch windows, torch courses), the quickest and the cheapest of each kept",
            "belts: Hohmann transfers or torch flights to the belt's middle radius, met anywhere on the ring with no window",
            "the same search as between the stars: fuel carried, refuel where fuel is known, the chosen measure minimised",
        ],
    });
    if let Some(p) = power {
        out["power"] = p;
    }
    Ok(out)
}

/// `can_fly` (TV14): the verdict for a ship flying an itinerary from a place,
/// on the same planner and the same checks at a world as everything else
/// (`sse_nav::canfly`). `cargo_t` replaces the cargo aboard (it is inside the
/// ship's dry mass), so the same ship emptied gets its own honest answer.
pub(crate) struct FlyAsk<'a> {
    pub ship: &'a ShipArg,
    pub from: &'a str,
    pub stops: &'a [sse_nav::canfly::Stop],
    pub cargo_t: Option<f64>,
    pub depart_s: Option<f64>,
    /// How long a stop may wait for its window, days (`can_fly`), when
    /// shorter than the pack's.
    pub window_days: Option<f64>,
    /// One leg per stop, no stops between (`can_fly`).
    pub direct: bool,
    pub sheet: &'a sse_reference::Reference,
    pub engines: &'a BTreeMap<String, sse_nav::power::EngineDef>,
}

/// The settings, system, fitted ship and departure a flight question reads.
fn fly_prep(
    source: Source,
    a: &FlyAsk,
    to: Option<&str>,
) -> Result<(sse_nav::NavSettings, NavSystem, sse_nav::Ship, f64), Response> {
    let mut s = nav_settings();
    if let Some(w) = a.window_days {
        if !(w.is_finite() && w >= 0.0) {
            return Err(bad("window_days: days, 0 or more"));
        }
        let own = &mut s.voyage.in_system.window_days;
        *own = own.min(w);
    }
    s.voyage.in_system.direct = a.direct;
    let (mut sys, t_read) = nav_system(source)?;
    fill_belts(&mut sys, a.sheet, &s);
    let t0 = a.depart_s.or(t_read).unwrap_or(sys.t0_s);
    let mut base = ship(&s, a.ship)?;
    if let Some(c) = a.cargo_t {
        if !(c.is_finite() && c >= 0.0) {
            return Err(bad("cargo_t: tonnes, 0 or more"));
        }
        let was = base.cargo_t.unwrap_or(0.0);
        base.dry_t += c - was;
        base.wet_t += c - was;
        base.cargo_t = Some(c);
    }
    let ends =
        [Some(a.from), to].map(|p| p.and_then(|p| flux_at(&sys, &serde_json::Value::from(p))));
    let (ship, _) = powered(base, a.engines, &ends, t0);
    Ok((s, sys, ship, t0))
}

pub(crate) fn can_fly(source: Source, a: FlyAsk) -> Result<serde_json::Value, Response> {
    let to = a.stops.first().map(|s| s.to.as_str());
    let (s, sys, ship, t0) = fly_prep(source, &a, to)?;
    let v = sse_nav::canfly::can_fly(&s, &sys, &ship, a.from, a.stops, t0);
    let mut out = serde_json::to_value(&v).expect("plain");
    out["ship"] = ship.name.clone().into();
    out["system"] = sys.name.clone().into();
    out["depart_s"] = t0.into();
    Ok(out)
}

/// `places_for` (TV20): the places of `body` with the verdict for this ship on each.
pub(crate) fn places_for(
    source: Source,
    a: FlyAsk,
    body: &str,
    known: &[sse_nav::places::Known],
    dials: Option<&sse_nav::computer::Dials>,
    window_days: Option<f64>,
) -> Result<serde_json::Value, Response> {
    let (s, sys, ship, t0) = fly_prep(source, &a, Some(body))?;
    let dials = dials.cloned().unwrap_or_default();
    let ask = sse_nav::places::PlaceAsk {
        known,
        t0_s: t0,
        dials,
        window_days,
    };
    let p = sse_nav::places::places_for(&s, &sys, &ship, a.from, body, &ask)
        .map_err(|e| err("unknown_body", e))?;
    let mut out = serde_json::to_value(&p).expect("plain");
    out["ship"] = ship.name.clone().into();
    out["depart_s"] = t0.into();
    Ok(out)
}

/// The nav settings in force (the settings door: the stack's `nav`,
/// base-nav as the floor): the one place this file reads them, so an edit to
/// the stack reaches every NAV op.
pub(crate) fn nav_settings() -> sse_nav::NavSettings {
    (*sse_nav::settings()).clone()
}
