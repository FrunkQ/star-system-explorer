//! MP1: the plane a body's orbit is read on.
//!
//! A body that goes round a star reads its elements on the system's own
//! plane. One that goes round anything that itself has an orbit (a moon, a
//! station, a moon's moon) reads them on the plane its orbit keeps to: its
//! planet's equator close in, its planet's orbit far out, and between them
//! the Laplace plane, worked out by the flow that starts when a world's facts
//! are and publishes `plane.tilt` (shipped: `sse.base.moon-plane`). So a moon
//! of no inclination round a world on its side goes over and under it.
//!
//! The plane is given by its pole in the system's frame, and its directions
//! are the system's turned by the shortest way that takes z to that pole
//! (`sse_time::moons::on_plane`), so a level plane changes nothing. It does
//! not itself turn with time: the slow turning of an orbit's node round it is
//! left out unless a moon is measured (fudge MP-still-node).

use super::*;
use sse_time::moons::{off_plane, on_plane};

/// What a planet's orbit and shape say about the planes round it.
struct Round {
    /// The pole it spins about, right-handed, and its orbit's.
    spin: [f64; 3],
    orbit: [f64; 3],
    /// The angle between them, radians.
    tilt: f64,
    /// Each thing round it, innermost first: its orbit's size, and the sum of
    /// mass times size squared up to and with it, kg m2.
    inner: Vec<(f64, f64)>,
}

/// A world's J2: on record, else from its day, size and mass (with its own
/// moment factor; a giant's from the giant block, a solid world's a uniform
/// ball's 0.4, as the tides' lock takes it). A world with no day on record
/// turns once an orbit.
fn j2_of(row: &BTreeMap<String, Value>, orbit_s: f64) -> Option<f64> {
    let get = |k: &str| row.get(k).and_then(num).filter(|x| x.is_finite());
    if let Some(j) = get("body.j2") {
        return Some(j);
    }
    let run = |id: &str, x: &[f64]| sse_physics::run(id, x).ok();
    let (mass, radius) = (get("body.mass")?, get("body.radius")?);
    let day = get("body.rotation_period")
        .filter(|d| *d != 0.0)
        .unwrap_or(orbit_s);
    let c = get("body.moment_of_inertia_factor")
        .filter(|c| *c > 0.0)
        .or_else(|| {
            sse_core::body::deep_envelope(row)
                .then(|| {
                    let z = sse_formation::hurley::Z_SUN;
                    let share = run("sse.composition.heavy_element_share", &[z, mass])?;
                    run("sse.interior.inertia_giant", &[share[0]])
                })
                .flatten()
                .map(|o| o[0])
        })
        .unwrap_or(0.4);
    let s = run("sse.shape.spin_flattening", &[mass, radius, day, c])?;
    run("sse.plane.bulge", &[s[0], s[3]])?.first().copied()
}

/// How far the plane of an orbit of size `a_m` round `planet` leans from the
/// planet's equator toward its orbit, radians. `tilt` is the planet's own
/// between the two, `inner` the sum of mass times orbit squared of what goes
/// round it further in, kg m2. 0 (the equator) where the planet's record
/// lacks what the sum needs, or the flow does not start.
pub(crate) fn lean(
    facts: &Facts,
    planet: &Address,
    thing: &Address,
    a_m: f64,
    tilt: f64,
    inner: f64,
) -> f64 {
    use sse_physics::starts;
    let worked = || -> Option<f64> {
        let row = facts.get(planet)?;
        let get = |k: &str| row.get(k).and_then(num);
        let star = sse_core::body::host_of(planet, Some(row))?;
        let outer_mass = facts.get(&star)?.get("body.mass").and_then(num)?;
        let (mass, d) = (get("body.mass")?, get("orbit.semi_major_axis")?);
        let year = sse_physics::run("sse.orbit.period", &[d, outer_mass + mass]).ok()?[0];
        let ins = [
            ("bulge", j2_of(row, year)?),
            ("planet_radius", get("body.radius")?),
            ("inner_moons", inner / mass),
            ("planet_mass", mass),
            ("outer_mass", outer_mass),
            ("outer_orbit", d),
            (
                "outer_eccentricity",
                get("orbit.eccentricity").unwrap_or(0.0),
            ),
            ("moon_orbit", a_m),
            ("equator_tilt", tilt),
        ]
        .map(|(k, v)| (k.to_string(), v));
        starts::base(
            "sse-kernel.moon-plane",
            starts::WORLD_RESOLVED,
            starts::PLANE_TILT,
        )
        .run(&BTreeMap::from(ins), &[], &thing.to_string())
        .ok()?
        .published(starts::PLANE_TILT)
        .filter(|x| x.is_finite())
    };
    // A planet upright on its orbit has one plane for both.
    if tilt.abs() < 1e-9 {
        0.0
    } else {
        worked().unwrap_or(0.0)
    }
}

/// The poles round `planet`, when it has an orbit round something: none
/// for a star, or a world that goes round nothing.
// plumbing: the arrows of its spin and its orbit, and the angle between them.
fn round(facts: &Facts, orbits: &BTreeMap<Address, Orbit>, planet: &Address) -> Option<Round> {
    let o = orbits.get(planet)?;
    if facts
        .get(planet)
        .and_then(crate::adopt::star_class)
        .is_some()
    {
        return None;
    }
    let held = o
        .measured
        .as_ref()
        .filter(|ms| ms.until.is_none())
        .and_then(|ms| crate::motion::orbit_pole(&ms.series.id));
    let orbit = held.or_else(|| {
        let col = |j: usize| [o.rot[0][j], o.rot[1][j], o.rot[2][j]];
        unit(cross(col(0), col(1)))
    })?;
    let spin = o
        .spin
        .model
        .as_ref()
        .and_then(|(id, anchor)| {
            let [_, north] = crate::motion::axes(id, *anchor, *anchor)?;
            Some(if crate::motion::spins_backwards(id) {
                scale(north, -1.0)
            } else {
                north
            })
        })
        .or_else(|| tipped(orbit, o.spin.tilt))?;
    let mut inner: Vec<(f64, f64)> = orbits
        .values()
        .filter(|x| x.host == *planet)
        .map(|x| (x.a_m, x.mass * x.a_m * x.a_m))
        .collect();
    inner.order_by(|x, y| x.0.total_cmp(&y.0));
    let mut sum = 0.0;
    for x in &mut inner {
        sum += x.1;
        x.1 = sum;
    }
    let c = cross(spin, orbit);
    Some(Round {
        spin,
        orbit,
        tilt: m::atan2(norm(c), dot(spin, orbit)),
        inner,
    })
}

/// The pole of the plane an orbit of size `a_m` round `planet` keeps to.
// plumbing: one arrow leant toward another by the flow's angle.
fn pole_at(facts: &Facts, planet: &Address, r: &Round, thing: &Address, a_m: f64) -> [f64; 3] {
    let n = r.inner.partition_point(|x| x.0 < a_m);
    let inner = n.checked_sub(1).map_or(0.0, |i| r.inner[i].1);
    let lean = lean(facts, planet, thing, a_m, r.tilt, inner);
    let toward = unit(sub(r.orbit, scale(r.spin, dot(r.orbit, r.spin))));
    toward
        .filter(|_| lean != 0.0)
        .and_then(|u| unit(add(scale(r.spin, m::cos(lean)), scale(u, m::sin(lean)))))
        .unwrap_or(r.spin)
}

/// The pole of the plane an orbit of size `a_m` of `thing` round `host` is
/// read on, in the system's frame; None for the system's own plane.
pub(super) fn plane_of(
    facts: &Facts,
    orbits: &BTreeMap<Address, Orbit>,
    host: &Address,
    thing: &Address,
    a_m: f64,
) -> Option<[f64; 3]> {
    let r = round(facts, orbits, host)?;
    Some(pole_at(facts, host, &r, thing, a_m))
}

/// [`plane_of`] from the facts alone, for elements typed for `thing`.
pub(crate) fn pole_for(
    facts: &Facts,
    system: &Address,
    host: &Address,
    thing: &Address,
    a_m: f64,
    seed: &Seed,
) -> Option<[f64; 3]> {
    let (_, mut orbits, _, _) = read_orbits(facts, system, Some(seed));
    orbits.remove(thing);
    plane_of(facts, &orbits, host, thing, a_m)
}

/// Put every orbit round something that has one on its own plane, from the
/// outside in: a moon's plane hangs on its planet's orbit, a moon's moon's on
/// the moon's. What a hand that took over a measured body left unsaid is
/// read off the model on that same plane.
pub(super) fn settle(facts: &Facts, orbits: &mut BTreeMap<Address, Orbit>) {
    let depth = |a: &Address| {
        let mut at = &orbits[a].host;
        for n in 0..=64 {
            match orbits.get(at) {
                Some(o) => at = &o.host,
                None => return Some(n),
            }
        }
        None
    };
    let mut by_depth: Vec<(usize, Address)> = orbits
        .keys()
        .filter_map(|a| depth(a).filter(|n| *n > 0).map(|n| (n, a.clone())))
        .collect();
    by_depth.sort_unstable();
    let mut rounds: BTreeMap<Address, Option<Round>> = BTreeMap::new();
    for (_, a) in by_depth {
        let host = orbits[&a].host.clone();
        let r = rounds
            .entry(host.clone())
            .or_insert_with(|| round(facts, orbits, &host));
        let Some(r) = r else { continue };
        let pole = pole_at(facts, &host, r, &a, orbits[&a].a_m);
        let o = orbits.get_mut(&a).expect("it is listed");
        o.turn_onto(pole);
    }
}

impl Orbit {
    /// Read its elements on the plane with this pole.
    fn turn_onto(&mut self, pole: [f64; 3]) {
        self.pole = Some(pole);
        let [mut inc, mut node, mut peri] = self.said.map(|x| x.unwrap_or(0.0));
        let taken = self.measured.as_ref().and_then(|ms| {
            let (r, v) = ms.state_at(ms.until?)?;
            elements_from_state(off_plane(pole, r), off_plane(pole, v), ms.mu)
        });
        if let Some(el) = taken {
            inc = self.said[0].unwrap_or(el[2]);
            node = self.said[1].unwrap_or(el[3]);
            peri = self.said[2].unwrap_or(el[4]);
            if self.phase_from_model {
                self.m0 = el[5];
            }
        }
        let flat = rotation(inc, node, peri);
        let col = |j: usize| on_plane(pole, [flat[0][j], flat[1][j], flat[2][j]]);
        let (x, y) = (col(0), col(1));
        self.rot = [[x[0], y[0]], [x[1], y[1]], [x[2], y[2]]];
    }
}
