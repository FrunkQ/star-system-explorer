//! W9 part 2: the orbit history a surveyed world reads its ice ages from.
//!
//! A planet's orbit wobbles because its siblings pull on it: T1's
//! Laplace-Lagrange secular theory (`sse_time::secular`) over the planets
//! that share its star gives its eccentricity, perihelion, inclination and
//! node through the window. Inclinations, nodes and perihelia are the ones
//! formation drew (it judged the orbits' secular change by them); a world that
//! came another way draws its own from its address (up to
//! `forcing.drawn_inclination_deg`, angles uniform), and the track's source
//! says which. A world with no siblings, or a moon, gets no track (no cycles).
//! Its moons pull on its bulge (the β of the precession constant).

use sse_climate::forcing::{MoonPull, OrbitTrack, TrackSample};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_surface::Body;

const M_EARTH_MSUN: f64 = sse_core::sheet::GM_EARTH / sse_core::sheet::GM_SUN;
const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
const AU_M: f64 = sse_core::sheet::AU;

/// The orbit track and moons for `body` among `bodies` (one system).
pub(crate) fn orbit_inputs(
    cs: &sse_climate::ClimateSettings,
    seed: &Seed,
    bodies: &[Body],
    body: &Body,
) -> (Option<OrbitTrack>, Vec<MoonPull>) {
    orbit_inputs_from(cs, seed, bodies, body, 0.0)
}

/// The world's moons as the tides read them: nested under the world, or a
/// sibling whose orbit's host is the world's own mass (an import that lists
/// moons flat). The weather's tides need only these, not the orbit track.
pub(crate) fn moon_pulls(bodies: &[Body], body: &Body) -> Vec<MoonPull> {
    bodies
        .iter()
        .filter(|b| {
            // Nested under the world, or a sibling whose orbit's host is the
            // world's own mass (an import that lists moons flat).
            let own = body.mass_earth * M_EARTH_MSUN;
            b.address.parent().as_ref() == Some(&body.address)
                || (b.address != body.address
                    && b.mass_earth < body.mass_earth
                    && b.orbit
                        .as_ref()
                        .is_some_and(|o| (o.host_msun - own).abs() <= 1e-3 * own))
        })
        .filter_map(|b| {
            let o = b.orbit.as_ref()?;
            Some(MoonPull {
                mass_kg: b.mass_earth * M_EARTH_KG,
                a_m: o.a_au * AU_M,
            })
        })
        .collect()
}

/// The same, with the window starting `start_yr` from the epoch (negative:
/// the window before it). The secular theory runs either way in time.
pub(crate) fn orbit_inputs_from(
    cs: &sse_climate::ClimateSettings,
    seed: &Seed,
    bodies: &[Body],
    body: &Body,
    start_yr: f64,
) -> (Option<OrbitTrack>, Vec<MoonPull>) {
    let moons = moon_pulls(bodies, body);
    let Some(own) = body.orbit.as_ref() else {
        return (None, moons);
    };
    if body
        .address
        .segments()
        .last()
        .is_none_or(|s| s.kind() != "body")
    {
        return (None, moons);
    }
    let parent = body.address.parent();
    let sibs: Vec<&Body> = bodies
        .iter()
        .filter(|b| {
            b.address.parent() == parent
                && b.address
                    .segments()
                    .last()
                    .is_some_and(|s| s.kind() == "body")
                && b.orbit
                    .as_ref()
                    .is_some_and(|o| o.host_msun == own.host_msun && o.a_au > 0.0)
        })
        .collect();
    if sibs.len() < 2 {
        return (None, moons);
    }
    let me = sibs
        .iter()
        .position(|b| b.address == body.address)
        .expect("in list");
    let ask = TrackAsk {
        forcing: &cs.forcing,
        seed,
        host_msun: own.host_msun,
        planets: sibs
            .iter()
            .map(|b| {
                let o = b.orbit.as_ref().expect("filtered");
                TrackPlanet {
                    address: &b.address,
                    mass_earth: b.mass_earth,
                    a_au: o.a_au,
                    e: o.e,
                    angles: o.angles,
                }
            })
            .collect(),
        me,
        start_yr,
    };
    (sse_kept::get::<TrackStage>(&ask).0.clone(), moons)
}

/// The record of a world's orbit track: exactly what the secular theory
/// reads (the forcing settings, the seed its angles are drawn from, the star,
/// each sibling's address, mass and orbit, which one is the world, and where
/// the window starts), so an edit to a radius or an air keeps it and an edit
/// to a sibling's mass or orbit is a new key (KR2c: the picture key reads it
/// for every world on every read).
#[derive(serde::Serialize)]
struct TrackAsk<'a> {
    forcing: &'a sse_climate::settings::ForcingSettings,
    seed: &'a Seed,
    host_msun: f64,
    planets: Vec<TrackPlanet<'a>>,
    me: usize,
    start_yr: f64,
}

#[derive(serde::Serialize)]
struct TrackPlanet<'a> {
    address: &'a sse_core::address::Address,
    mass_earth: f64,
    a_au: f64,
    e: f64,
    angles: Option<[f64; 3]>,
}

/// The track worked out.
#[derive(serde::Serialize)]
struct Track(Option<OrbitTrack>);
sse_kept::weigh_by_serde!(Track);

/// A world's orbit through the window (stage `climate.orbit_track`).
struct TrackStage;

impl sse_kept::Stage for TrackStage {
    const ID: &'static str = "climate.orbit_track";
    const VERSION: u32 = 1;
    type Ask<'a> = TrackAsk<'a>;
    type Out = Track;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| Track(Some(track_fresh(a)));
}

/// The secular theory over the record's planets, sampled through the window.
fn track_fresh(a: &TrackAsk<'_>) -> OrbitTrack {
    let f = a.forcing;
    let stream = Stream::new("climate.orbit.v1").expect("valid");
    let planets: Vec<sse_time::secular::Planet> = a
        .planets
        .iter()
        .map(|b| {
            let d = Draws::new(*a.seed, b.address.clone(), stream.clone());
            // Formation's own angles where it drew them (it judged the
            // orbits' secular change by them); otherwise drawn here.
            let [varpi, node, i] = b.angles.map_or(
                [
                    d.uniform(0, 0.0, m::TAU),
                    d.uniform(2, 0.0, m::TAU),
                    d.uniform(1, 0.0, f.drawn_inclination_deg) * m::PI / 180.0,
                ],
                |x| x.map(|v| v * m::PI / 180.0),
            );
            sse_time::secular::Planet {
                mass: b.mass_earth * M_EARTH_MSUN,
                a: b.a_au,
                e: b.e,
                varpi,
                i,
                node,
            }
        })
        .collect();
    let me = a.me;
    let sec = sse_time::secular::Secular::new(a.host_msun, &planets);
    let n = m::ceil(f.window_yr / f.sample_yr.max(1.0)).max(1.0) as usize;
    let samples = (0..=n)
        .map(|k| {
            let t = k as f64 * f.sample_yr;
            let p = sec.advance(&planets, a.start_yr + t)[me];
            TrackSample {
                t_yr: t,
                e: p.e,
                varpi: p.varpi,
                incl: p.i,
                node: p.node,
            }
        })
        .collect();
    OrbitTrack {
        samples,
        source: format!(
            "T1 secular theory over {} planets ({})",
            a.planets.len(),
            if a.planets.iter().all(|p| p.angles.is_some()) {
                "inclinations, nodes and perihelia as formation drew them"
            } else {
                "inclinations, nodes and perihelia drawn where formation gives none"
            }
        ),
    }
}
