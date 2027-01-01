//! Position on every piece of a flight log (TV1, ship flight design section
//! 6) and the reads that draw one (TV3, section 7).
//!
//! The plan is the state: a planned leg is solved once, when it is written,
//! into pieces that keep the numbers giving the ship's place at any second
//! of their span (an arc's elements, a torch flight's line and burn, a
//! spiral's ends and sweep). A read is one closed-form solve, so a ship is
//! worked out again only when its plan changes, an unseen ship costs
//! nothing, and the answer never depends on who was watching or how the
//! clock got there.
//!
//! Honest limits, each in the fudge register: two-body conics patched at the
//! ends (no n-body for ships); burns at the ends of a coast are instant
//! kicks; a torch flies a straight line; the small gap at each end of a
//! drawn coast is closed in a straight line across the flight.

use crate::flightlog::{elements_from_state, At};
use crate::flightlog::{
    Course, Ephemeris, FlightLog, LogEvent, Mark, OrbitElements, Piece, State, What,
};
use crate::kepler::{add, cross, dot, lambert, norm, scale, sub, V3};
use crate::star_burns::{carrying_on, leaves_of, stopping, Leaves, Stops};
use serde::Serialize;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::time::Instant;

pub(crate) const DAY_S: f64 = sse_core::sheet::DAY;
const PC_M: f64 = sse_core::sheet::PC;

/// How close the ends of a solved leg must meet the worlds they join, in
/// metres. Absolute on purpose (engine map PHY-34): a ratio would pass a
/// leg that misses Neptune by a thousand kilometres.
pub const ENDS_MEET_M: f64 = 1.0;

fn lerp(a: V3, b: V3, f: f64) -> V3 {
    add(scale(a, 1.0 - f), scale(b, f))
}

fn unit(v: V3) -> V3 {
    let n = norm(v);
    if n > 0.0 {
        scale(v, 1.0 / n)
    } else {
        [0.0; 3]
    }
}

/// The share of a piece's span gone by `t_s` (0 at its start, 1 at its end).
fn share(p: &Piece, t_s: i64) -> (f64, f64) {
    let span = p.to_s.map(|e| (e - p.from_s) as f64).unwrap_or(0.0);
    if span <= 0.0 {
        return (1.0, 0.0);
    }
    (((t_s - p.from_s) as f64 / span).clamp(0.0, 1.0), span)
}

/// Where a solved course puts the craft at `t_s` (closed forms only).
pub(crate) fn at_solved(c: &Course, p: &Piece, t_s: i64, eph: &dyn Ephemeris) -> At {
    let (f, span) = share(p, t_s);
    let done = |r: Option<V3>, v: Option<V3>, to: &Option<String>, how: &str| At {
        kind: "course".into(),
        r_m: r,
        v_m_s: v,
        with: to.clone(),
        mark: Some(p.mark),
        words: match to {
            Some(t) => format!("{how} on its way to {}", eph.name_of(t)),
            None => format!("{how} on its way"),
        },
        progress: None,
        at_pc: None,
        v_km_s: None,
        times_light: None,
    };
    match c {
        Course::Coast {
            around,
            elements,
            to,
            from_off_m,
            to_off_m,
        } => {
            let t = Instant::seconds(t_s);
            let Some((rb, vb, mu)) = eph.place(around, t) else {
                return done(None, None, to, "coasting");
            };

            let (r, v) = elements.state(mu, (t_s - elements.epoch_s) as f64);
            let off = lerp(*from_off_m, *to_off_m, f);
            // Round a world (TV2): the hyperbola out after the leaving burn, or in to the capture burn.
            // On to a moon of the planet it is near (RM2).
            let moon_here = || {
                to.as_deref()
                    .and_then(|m| eph.moon_round(&eph.moon(m)?))
                    .is_some_and(|p| eph.name_of(&p) == eph.name_of(around))
            };
            let how = if around == "star" {
                "coasting".to_string()
            } else if moon_here() {
                if elements.e < 1.0 {
                    format!("coasting round {}", eph.name_of(around))
                } else {
                    format!("falling in past {}", eph.name_of(around))
                }
            } else if to.as_deref() == Some(around.as_str()) {
                "falling in".to_string()
            } else if elements.e < 1.0 && dot(r, v) < -dot(v, v) {
                // Still held by the world, so not passing it: out of its orbit and on the way down to the air (TV13).
                format!("falling from orbit towards {}", eph.name_of(around))
            } else if dot(r, v) < -dot(v, v) {
                // Falling towards a world it is not going to: a slingshot pass (TV16). Its closest approach is more than
                // the clock's own second away, so a ship leaving from there (r·v = 0 but for rounding) is not falling.
                format!("falling past {} for a slingshot", eph.name_of(around))
            } else {
                format!("climbing out of {}'s pull", eph.name_of(around))
            };
            let how = how.as_str();
            let dv = if span > 0.0 {
                scale(sub(*to_off_m, *from_off_m), 1.0 / span)
            } else {
                [0.0; 3]
            };
            let mut a = done(
                Some(add(add(rb, r), off)),
                Some(add(add(vb, v), dv)),
                to,
                how,
            );
            if how == "falling in" {
                a.words = format!("falling in to {} for its capture burn", eph.name_of(around));
            }
            a
        }
        Course::TwoBurns {
            from_m, v_m_s, to, ..
        } => {
            let t = f * span;
            let flown = burns_of(c, span).and_then(|b| Some((b.at(*v_m_s, t).ok()?, b.push_at(t))));
            let Some(((way, v), push)) = flown else {
                return done(None, None, to, "travelling");
            };
            // The first burn sets it on its way, the second matches the speed of what it meets. Its speed round the
            // star says neither: leaving against its own world's motion it slows there while it speeds up from it.
            let how = if push == [0.0; 3] {
                "coasting"
            } else if t < 0.5 * span {
                "under thrust"
            } else {
                "braking"
            };
            done(Some(add(*from_m, way)), Some(v), to, how)
        }
        Course::Spiral {
            from_m,
            to_m,
            sweep_deg,
            around,
            normal,
            to,
        } => {
            let how = "spiralling under low thrust";
            let Some(around) = around else {
                let (r, v) = spiral_at(*from_m, *to_m, *sweep_deg, eph.star_mu(), span, f);
                return done(Some(r), Some(v), to, how);
            };
            let Some((rb, vb, mu)) = eph.place(around, Instant::seconds(t_s)) else {
                return done(None, None, to, how);
            };
            let flat = Flat::of(normal.unwrap_or([0.0, 0.0, 1.0]));
            let (a, b) = (flat.lay(*from_m), flat.lay(*to_m));
            let (r, v) = spiral_at(a, b, *sweep_deg, mu, span, f);
            let (r, v) = (flat.stand(r), flat.stand(v));
            done(Some(add(rb, r)), Some(add(vb, v)), to, how)
        }
        _ => done(None, None, &None, "travelling"),
    }
}

/// A course of two burns as its numbers, over the `span` its piece lasts.
pub fn burns_of(c: &Course, span: f64) -> Option<crate::burns::TwoBurns> {
    match c {
        Course::TwoBurns {
            burn_s,
            first_m_s2,
            second_m_s2,
            ..
        } => Some(crate::burns::TwoBurns {
            span_s: span,
            burn_s: *burn_s,
            first: *first_m_s2,
            second: *second_m_s2,
        }),
        _ => None,
    }
}

/// A plane laid flat: its own x, y and z, to work in and come back from.
pub(crate) struct Flat([V3; 3]);

impl Flat {
    pub(crate) fn of(normal: V3) -> Flat {
        let z = unit(normal);
        // Any way along it will do for x: the one nearest the x axis, or y where that is square to it.
        let mut x = sub([1.0, 0.0, 0.0], scale(z, z[0]));
        if norm(x) < 1e-6 {
            x = sub([0.0, 1.0, 0.0], scale(z, z[1]));
        }
        let x = unit(x);
        Flat([x, cross(z, x), z])
    }
    pub(crate) fn lay(&self, r: V3) -> V3 {
        self.0.map(|a| dot(a, r))
    }
    pub(crate) fn stand(&self, r: V3) -> V3 {
        let [x, y, z] = self.0;
        add(add(scale(x, r[0]), scale(y, r[1])), scale(z, r[2]))
    }
}

/// Edelbaum's constant-thrust spiral between two circles: the speed changes
/// evenly from one circular speed to the other, so the radius is μ/v² and
/// the angle turned grows as (v⁴ − v₀⁴). Planar in the ecliptic; the height
/// out of it is taken evenly from one end to the other.
fn spiral_at(from: V3, to: V3, sweep_deg: f64, mu: f64, span: f64, f: f64) -> (V3, V3) {
    let (r0, r1) = (m::hypot(from[0], from[1]), m::hypot(to[0], to[1]));
    if !(r0 > 0.0 && r1 > 0.0 && mu > 0.0) {
        return (lerp(from, to, f), [0.0; 3]);
    }
    let (v0, v1) = (m::sqrt(mu / r0), m::sqrt(mu / r1));
    let v = v0 + (v1 - v0) * f;
    let r = mu / (v * v);
    let q = |x: f64| x * x * x * x;
    let g = if (q(v1) - q(v0)).abs() > 0.0 {
        (q(v) - q(v0)) / (q(v1) - q(v0))
    } else {
        f
    };
    let th = m::atan2(from[1], from[0]) + sweep_deg.to_radians() * g;
    let z = from[2] + (to[2] - from[2]) * f;
    let (c, s) = (m::cos(th), m::sin(th));
    let dr = if span > 0.0 {
        -2.0 * mu / (v * v * v) * (v1 - v0) / span
    } else {
        0.0
    };
    let vel = [-v * s + dr * c, v * c + dr * s, 0.0];
    ([r * c, r * s, z], vel)
}

/// The angle a spiral turns: Edelbaum's natural sweep, T (v₁⁴ − v₀⁴) / (4μ (v₁ − v₀)),
/// rounded to the nearest that ends where the far world is, so the ends meet.
fn spiral_sweep(from: V3, to: V3, mu: f64, span: f64) -> f64 {
    let (r0, r1) = (m::hypot(from[0], from[1]), m::hypot(to[0], to[1]));
    let (v0, v1) = (m::sqrt(mu / r0), m::sqrt(mu / r1));
    let natural = if (v1 - v0).abs() > 1e-9 {
        let q = |x: f64| x * x * x * x;
        span * (q(v1) - q(v0)) / (4.0 * mu * (v1 - v0))
    } else {
        span * v0 * v0 * v0 / mu
    };
    let mut gap = m::atan2(to[1], to[0]) - m::atan2(from[1], from[0]);
    gap = m::fmod(gap, m::TAU);
    if gap < 0.0 {
        gap += m::TAU;
    }
    let turns = m::round((natural - gap) / m::TAU).max(0.0);
    (gap + turns * m::TAU).to_degrees()
}

/// A coast from `r1` at the start to `r2` after `tof` seconds round the star.
/// Lambert's arc where the geometry allows; within a few degrees of opposite
/// points (a Hohmann transfer), the transfer ellipse leaving along the
/// departure world's motion, its miss closed across the flight. The arc is
/// solved in the departure world's own plane, so a half-turn is not tipped
/// out of it by the few degrees between the worlds' planes.
pub(crate) fn coast(
    r1: V3,
    normal: V3,
    r2: V3,
    tof: f64,
    mu: f64,
    epoch_s: i64,
) -> Option<(OrbitElements, V3, V3)> {
    let h = unit(normal);
    let flat = |r: V3| sub(r, scale(h, dot(r, h)));
    let (p1, p2) = (flat(r1), flat(r2));
    let turn = m::atan2(dot(cross(p1, p2), h), dot(p1, p2));
    // Lambert in the plane, rotated so the plane's normal is +z (lambert reads prograde from z).
    let (ex, ey) = {
        let ex = unit(p1);
        (ex, cross(h, ex))
    };
    let to_local = |r: V3| [dot(r, ex), dot(r, ey), 0.0];
    let from_local = |r: V3| add(scale(ex, r[0]), scale(ey, r[1]));
    let v1 = if m::sin(turn).abs() > 0.05 {
        lambert(to_local(p1), to_local(p2), tof, mu).map(|(v, _)| from_local(v))
    } else {
        None
    };
    let v1 = v1.or_else(|| {
        let (a1, a2) = (norm(p1), norm(p2));
        let a = 0.5 * (a1 + a2);
        let speed = m::sqrt(mu * (2.0 / a1 - 1.0 / a));
        Some(scale(unit(cross(h, p1)), speed))
    })?;
    let el = elements_from_state(p1, v1, mu, epoch_s)?;
    // Measured from the elements' own start and end, so the round trip through elements is closed too.
    let (start, _) = el.state(mu, 0.0);
    let (end, _) = el.state(mu, tof);
    Some((el, sub(r1, start), sub(r2, end)))
}

/// Where a craft with no world beside it is and how it moves, m and m/s in
/// the star's frame: what a leg leaves from when it leaves a drift.
#[derive(serde::Deserialize)]
struct Drift {
    r_m: V3,
    v_m_s: V3,
}

/// The plane of a coast from a drift: through the star and both ends, turned
/// the prograde way (the way the planner's Lambert solver reads it). The
/// drift's own plane, `r1` by `v1`, where the ends lie in line with the star.
pub(crate) fn transfer_plane(r1: V3, r2: V3, v1: V3) -> V3 {
    let n = cross(unit(r1), unit(r2));
    if norm(n) < 1e-9 {
        cross(r1, v1)
    } else if n[2] < 0.0 {
        scale(n, -1.0)
    } else {
        n
    }
}

/// One world's end of a leg (TV2, design section 6): the parking orbit the
/// planner prices escape and capture from (`parking_radii` body radii, as
/// `courses::end_burn` reads it), the world's GM, and the radius of its
/// sphere of influence round the star, r (μ / μ★)^(2/5) (Laplace), where
/// the flight's frame is handed over from the world to the star.
pub(crate) struct End {
    pub mu: f64,
    pub radius: f64,
    pub r_park: f64,
    pub r_soi: f64,
}

impl End {
    /// The end `d` from the middle of what it goes round, whose pull is `host`.
    pub(crate) fn new(mu: f64, radius: f64, parking_radii: f64, d: f64, host: f64) -> Option<End> {
        if !(mu > 0.0 && radius > 0.0 && d > 0.0 && host > 0.0 && parking_radii > 0.0) {
            return None;
        }
        Some(End {
            mu,
            radius,
            r_park: radius * parking_radii,
            r_soi: d * m::pow(mu / host, 0.4),
        })
    }
    /// The stand-in parking orbit where no flight sets its plane.
    pub(crate) fn flat(&self, epoch_s: i64) -> OrbitElements {
        flat_park(self.r_park, epoch_s)
    }
}

/// A circular parking orbit in the ecliptic, measured from the x axis at
/// `epoch_s` (the stand-in where no hyperbola sets the plane).
fn flat_park(r: f64, epoch_s: i64) -> OrbitElements {
    OrbitElements {
        a_m: r,
        e: 0.0,
        i_deg: 0.0,
        node_deg: 0.0,
        peri_deg: None,
        m0_deg: None,
        varpi_deg: None,
        mean_longitude_deg: None,
        epoch_s,
    }
}

/// One end's hyperbola round its world (TV2, patched conics): periapsis on
/// the parking orbit at `t_peri`, the asymptote along `v_inf` (outgoing
/// when leaving, incoming when arriving), in the plane through `v_inf`
/// nearest the ecliptic. The burn at periapsis is along the motion, so it
/// is the planner's own Oberth sum √(v∞² + 2μ/r) − √(μ/r).
pub(crate) struct Hyp {
    pub elements: OrbitElements,
    /// The circular parking orbit through periapsis, in the same plane.
    pub parked: OrbitElements,
    /// Seconds from periapsis to the sphere of influence.
    pub soi_s: i64,
    pub dv_m_s: f64,
}

pub(crate) fn hyperbola(v_inf: V3, e: &End, t_peri: i64, outgoing: bool) -> Option<Hyp> {
    let vi = norm(v_inf);
    if vi.is_nan() || vi < 1.0 || e.r_soi <= 2.0 * e.r_park {
        return None;
    }
    // |a| and e from the excess speed and the periapsis.
    let a = e.mu / (vi * vi);
    let ecc = 1.0 + e.r_park * vi * vi / e.mu;
    let u = scale(v_inf, 1.0 / vi);
    let mut h = sub([0.0, 0.0, 1.0], scale(u, u[2]));
    if norm(h) < 1e-6 {
        h = sub([1.0, 0.0, 0.0], scale(u, u[0]));
    }
    let h = unit(h);
    let s = cross(h, u);
    // Periapsis sits so the branch's asymptote, at true anomaly ±acos(−1/e), runs along `u`.
    let k = m::sqrt(ecc * ecc - 1.0) / ecc;
    let along = if outgoing { -1.0 / ecc } else { 1.0 / ecc };
    let p = sub(scale(u, along), scale(s, k));
    let q = cross(h, p);
    let vp = m::sqrt(vi * vi + 2.0 * e.mu / e.r_park);
    let vc = m::sqrt(e.mu / e.r_park);
    let r_p = scale(p, e.r_park);
    let elements = elements_from_state(r_p, scale(q, vp), e.mu, t_peri)?;
    let parked = elements_from_state(r_p, scale(q, vc), e.mu, t_peri)?;
    // Time from periapsis out to the sphere: r = |a| (e cosh H − 1), M = e sinh H − H.
    let big_h = m::acosh((e.r_soi / a + 1.0) / ecc);
    let mean = ecc * m::sinh(big_h) - big_h;
    let soi_s = m::round(mean / m::sqrt(e.mu / (a * a * a))) as i64;
    Some(Hyp {
        elements,
        parked,
        soi_s,
        dv_m_s: vp - vc,
    })
}

/// A slingshot pass round a world (TV16, patched conics): the incoming and
/// outgoing hyperbolas share one periapsis `rp` from the world's centre at
/// `t_peri`, in the plane through both excess velocities, so the course turns
/// from `v_in` towards `v_out`. Where the speeds differ the push at
/// periapsis makes up the difference (a powered flyby), along the motion.
/// The outgoing asymptote follows from the shared periapsis; any small miss
/// against `v_out` is closed by the next coast's end offset (TV1).
fn pass_pair(v_in: V3, v_out: V3, mu: f64, rp: f64, r_soi: f64, t_peri: i64) -> Option<(Hyp, Hyp)> {
    let (vi, vo) = (norm(v_in), norm(v_out));
    if vi.is_nan() || vo.is_nan() || vi < 1.0 || vo < 1.0 || r_soi <= 2.0 * rp {
        return None;
    }
    let (ui, uo) = (scale(v_in, 1.0 / vi), scale(v_out, 1.0 / vo));
    let mut h = cross(ui, uo);
    if norm(h) < 1e-9 {
        // No turn: any plane through the line; the one nearest the ecliptic.
        h = sub([0.0, 0.0, 1.0], scale(ui, ui[2]));
        if norm(h) < 1e-6 {
            h = sub([1.0, 0.0, 0.0], scale(ui, ui[0]));
        }
    }
    let h = unit(h);
    let ecc = 1.0 + rp * vi * vi / mu;
    let k = m::sqrt(ecc * ecc - 1.0) / ecc;
    let s = cross(h, ui);
    // The incoming branch's periapsis, as `hyperbola` places it, here in the shared plane.
    let p = sub(scale(ui, 1.0 / ecc), scale(s, k));
    let q = cross(h, p);
    let r_p = scale(p, rp);
    let one = |v: f64| -> Option<Hyp> {
        let vp = m::sqrt(v * v + 2.0 * mu / rp);
        let elements = elements_from_state(r_p, scale(q, vp), mu, t_peri)?;
        let a = mu / (v * v);
        let e = 1.0 + rp * v * v / mu;
        let big_h = m::acosh((r_soi / a + 1.0) / e);
        let mean = e * m::sinh(big_h) - big_h;
        Some(Hyp {
            elements,
            parked: elements,
            soi_s: m::round(mean / m::sqrt(mu / (a * a * a))) as i64,
            dv_m_s: vp,
        })
    };
    let (a, b) = (one(vi)?, one(vo)?);
    Some((a, b))
}

/// A world's place at a date (the pass's frame), or the origin where the system does not hold it.
fn rv_at(eph: &dyn Ephemeris, name: &str, t: i64) -> V3 {
    eph.body(name, Instant::seconds(t))
        .map_or([0.0; 3], |(r, _, _)| r)
}

/// Which way a moon goes round its planet: square to its path.
fn orbit_normal(moon: &str, planet: &str, t: i64, eph: &dyn Ephemeris) -> Option<V3> {
    let t = Instant::seconds(t);
    let (r, v, _) = eph.place(moon, t)?;
    let (rp, vp, _) = eph.body(planet, t)?;
    let n = cross(sub(r, rp), sub(v, vp));
    (norm(n) > 0.0).then(|| unit(n))
}

/// What a planned leg (a voyage leg as Voyages writes it: `from`, `to`,
/// `course`, `wait_days`) becomes when solved (TV1, TV2): the wait in a
/// parking orbit round the world it leaves (the planner's own parking rule,
/// `parking_radii` body radii); for a coast, the leaving burn at periapsis
/// and the hyperbola out to the world's sphere of influence, the coast
/// round the star, and the hyperbola in to the capture burn; for a torch
/// flight or a spiral, the flight from parking orbit to parking orbit; then
/// the kept parking orbit round the world it reaches, open-ended (a later
/// piece takes over). With no parking rule, or a world whose size is not
/// known, that end is the world's centre, as before TV2.
///
/// A leg may leave from a drift instead of a world: `from` is then where the
/// craft is and how it moves in the star's frame at the leg's start
/// (`{r_m, v_m_s}`, the shape `plan_route` takes). It has no parking orbit,
/// and any wait is spent drifting on round the star.
pub fn solve_leg(
    leg: &serde_json::Value,
    p: &Piece,
    eph: &dyn Ephemeris,
    parking_radii: Option<f64>,
    accel_m_s2: Option<f64>,
) -> Result<Vec<Piece>, String> {
    let drift: Option<Drift> = serde_json::from_value(leg["from"].clone()).ok();
    let from = match &drift {
        Some(_) => "where it drifts",
        None => leg["from"]
            .as_str()
            .ok_or("the leg names no place it leaves")?,
    };
    let to = leg["to"]
        .as_str()
        .ok_or("the leg names no place it goes to")?;
    let end = p.to_s.ok_or("a planned leg needs its end date")?;
    let kind = leg["course"].as_str().unwrap_or("lambert");
    let depart = crate::flightlog::planned_departure(p, leg);
    let (t0, t1) = (Instant::seconds(depart), Instant::seconds(end));
    let mu = eph.star_mu();
    // The path a drifting craft waits on, round the star.
    let mut adrift: Option<OrbitElements> = None;
    let (r1, v1b) = match &drift {
        Some(d) if depart > p.from_s => {
            let el = elements_from_state(d.r_m, d.v_m_s, mu, p.from_s)
                .ok_or("the drift it starts from gives no path to wait on")?;
            adrift = Some(el);
            el.state(mu, (depart - p.from_s) as f64)
        }
        Some(d) => (d.r_m, d.v_m_s),
        None => {
            let (r, v, _) = eph
                .place(from, t0)
                .ok_or_else(|| format!("{from} is not in this system"))?;
            (r, v)
        }
    };
    let (r2, v2b, _) = eph
        .place(to, t1)
        .ok_or_else(|| format!("{to} is not in this system"))?;
    let tof = (end - depart) as f64;
    let ef = match drift {
        Some(_) => None,
        None => crate::moons::end_at(from, eph, parking_radii, depart),
    };
    let et = crate::moons::end_at(to, eph, parking_radii, end);
    // A moon at either end, and the planet the whole trip stays round where it does (RM2).
    let by_moon = eph.moon(to).is_some() || (drift.is_none() && eph.moon(from).is_some());
    let round = (by_moon && drift.is_none())
        .then(|| crate::moons::one_planet(from, to, eph))
        .flatten();
    if depart > p.from_s && drift.is_none() {
        let pr = parking_radii.ok_or("the stack gives no parking rule (base-nav parking_radii)")?;
        if ef.is_none() {
            return Err(format!(
                "{from}'s size is not known, so its parking orbit ({pr} radii) is not"
            ));
        }
    }
    let piece = |from_s: i64, to_s: Option<i64>, state: State, why: Option<String>| Piece {
        from_s,
        to_s,
        state,
        mark: p.mark,
        src: p.src.clone(),
        why: why.or_else(|| p.why.clone()),
        writer: p.writer.clone(),
    };
    // Where a parking orbit puts the craft at a date, in the star's frame.
    let on = |name: &str, el: &OrbitElements, e: &End, t: i64| -> Option<V3> {
        let (rb, _, _) = eph.place(name, Instant::seconds(t))?;
        Some(add(rb, el.state(e.mu, (t - el.epoch_s) as f64).0))
    };
    let mut wait_el = ef.as_ref().map(|e| flat_park(e.r_park, p.from_s));
    let mut arrive_el = et.as_ref().map(|e| flat_park(e.r_park, end));
    let to_s = Some(to.to_string());
    let mut flights: Vec<Piece> = vec![];
    // Flown straight or in a spiral round one planet, its parking orbit is left or joined on the side facing the moon.
    if let (Some(planet), "torch" | "spiral") = (&round, kind) {
        let near = |t: Instant, r: V3| eph.body(planet, t).map(|(p, _, _)| sub(r, p));
        for (e, el, name, t, seen) in [
            (&ef, &mut wait_el, from, depart, near(t1, r2)),
            (&et, &mut arrive_el, to, end, near(t0, r1)),
        ] {
            let (Some(e), Some(r), None) = (e, seen, eph.moon(name)) else {
                continue;
            };
            let moon = if name == from { to } else { from };
            let Some(n) = orbit_normal(moon, planet, t, eph) else {
                continue;
            };
            let r = scale(unit(r), e.r_park);
            let v = scale(unit(cross(n, r)), m::sqrt(e.mu / e.r_park));
            *el = elements_from_state(r, v, e.mu, t).or(*el);
        }
    }
    if tof > 0.0 {
        match kind {
            // It takes the craft as already going round the star in a circle, which a drift is not.
            "spiral" if drift.is_some() => {
                return Err(
                    "a slow spiral starts from a circle round the star, and a drift is not one"
                        .into(),
                );
            }
            // Two burns, each bending the speed it has (VS2): from its parking orbit, moving with its world, or
            // from a drift; to the parking orbit it reaches, moving with that world. The parking orbits' own
            // speeds are in the planner's price, not in the path (fudge register: F-TV2-torch-ends).
            "torch" => {
                let a = match (&ef, &wait_el) {
                    (Some(e), Some(el)) => on(from, el, e, depart).unwrap_or(r1),
                    _ => r1,
                };
                let b = match (&et, &arrive_el) {
                    (Some(e), Some(el)) => on(to, el, e, end).unwrap_or(r2),
                    _ => r2,
                };
                let task = crate::burns::Task {
                    miss: sub(sub(b, a), scale(v1b, tof)),
                    speed_change: sub(v2b, v1b),
                };
                let two = crate::burns::for_date(&task, tof, accel_m_s2)?;
                let course = Course::TwoBurns {
                    from_m: a,
                    v_m_s: v1b,
                    burn_s: two.burn_s,
                    first_m_s2: two.first,
                    second_m_s2: two.second,
                    to: to_s.clone(),
                };
                flights.push(piece(depart, Some(end), State::Course { course }, None));
            }
            "spiral" => {
                // From parking orbit to parking orbit; the flight itself is TV1's closed form.
                let a = match (&ef, &wait_el) {
                    (Some(e), Some(el)) => on(from, el, e, depart).unwrap_or(r1),
                    _ => r1,
                };
                let b = match (&et, &arrive_el) {
                    (Some(e), Some(el)) => on(to, el, e, end).unwrap_or(r2),
                    _ => r2,
                };
                let course = match &round {
                    None => Course::Spiral {
                        from_m: a,
                        to_m: b,
                        sweep_deg: spiral_sweep(a, b, mu, tof),
                        around: None,
                        normal: None,
                        to: to_s.clone(),
                    },
                    Some(planet) => {
                        let gone = || format!("{planet} is not in this system");
                        let (p0, _, mp) = eph.body(planet, t0).ok_or_else(gone)?;
                        let (p1, _, _) = eph.body(planet, t1).ok_or_else(gone)?;
                        let moon = if eph.moon(from).is_some() { from } else { to };
                        let n = orbit_normal(moon, planet, depart, eph)
                            .ok_or("the moon gives no path")?;
                        let (a, b) = (sub(a, p0), sub(b, p1));
                        let flat = Flat::of(n);
                        Course::Spiral {
                            from_m: a,
                            to_m: b,
                            sweep_deg: spiral_sweep(flat.lay(a), flat.lay(b), mp, tof),
                            around: Some(planet.clone()),
                            normal: Some(n),
                            to: to_s.clone(),
                        }
                    }
                };
                flights.push(piece(depart, Some(end), State::Course { course }, None));
            }
            // A moon's own pull, its planet's, and the star's where it goes that far (RM2).
            k if by_moon && k != "flyby" => {
                let f = crate::moons::fly(
                    from,
                    drift.as_ref().map(|_| (r1, v1b)),
                    to,
                    (depart, end),
                    eph,
                    parking_radii,
                )?;
                (wait_el, arrive_el) = (f.leaves.or(wait_el), f.reaches.or(arrive_el));
                for x in f.stretches {
                    flights.push(piece(x.from_s, Some(x.to_s), x.state(&to_s), x.words));
                }
            }
            "flyby" => {
                let via = leg
                    .get("via")
                    .ok_or("a slingshot leg names no world it passes")?;
                let vb = via["body"]
                    .as_str()
                    .ok_or("the slingshot names no world it passes")?;
                let at = via["at_s"]
                    .as_f64()
                    .ok_or("the slingshot gives no time for its pass")?;
                let t_pass = depart + m::round(at) as i64;
                if !(t_pass > depart && t_pass < end) {
                    return Err(format!("the pass of {vb} is not inside the flight"));
                }
                let (rv, vv, _) = eph
                    .body(vb, Instant::seconds(t_pass))
                    .ok_or_else(|| format!("{vb} is not in this system"))?;
                let mu_v = eph
                    .mu_of(vb)
                    .ok_or_else(|| format!("{vb}'s mass is not known"))?;
                let r_soi = norm(rv) * m::pow(mu_v / mu, 0.4);
                // The two arcs round the star, centre to centre (patched conics), each in its own world's plane.
                let plane = |r: V3, v: V3| {
                    let n = cross(r, v);
                    if norm(n) > 0.0 {
                        n
                    } else {
                        [0.0, 0.0, 1.0]
                    }
                };
                let (tof1, tof2) = ((t_pass - depart) as f64, (end - t_pass) as f64);
                let first = match &drift {
                    Some(_) => transfer_plane(r1, rv, v1b),
                    None => plane(r1, v1b),
                };
                let (el1, _, _) = coast(r1, first, rv, tof1, mu, depart)
                    .ok_or_else(|| format!("no coast from {from} meets {vb} in time"))?;
                let (el2, _, _) = coast(rv, plane(rv, vv), r2, tof2, mu, t_pass)
                    .ok_or_else(|| format!("no coast from {vb} meets {to} in time"))?;
                let (_, vc0) = el1.state(mu, 0.0);
                let (_, vin) = el1.state(mu, tof1);
                let (_, vout) = el2.state(mu, 0.0);
                let (_, vct) = el2.state(mu, tof2);
                let (v_in, v_out) = (sub(vin, vv), sub(vout, vv));
                // The closest approach that gives the turn, no lower than the lowest pass the planner allows.
                let r_min = eph
                    .radius_of(vb)
                    .map_or(0.0, |r| r * parking_radii.unwrap_or(1.1));
                let turn =
                    m::acos((dot(v_in, v_out) / (norm(v_in) * norm(v_out))).clamp(-1.0, 1.0));
                let (rp, push) = crate::courses::powered_pass(
                    mu_v,
                    norm(v_in),
                    norm(v_out),
                    turn,
                    r_min.max(1.0),
                    0.45 * r_soi,
                )
                .ok_or_else(|| {
                    format!("{vb} cannot turn the course that far, even at its lowest pass")
                })?;
                let (hin, hout) =
                    pass_pair(v_in, v_out, mu_v, rp, r_soi, t_pass).ok_or_else(|| {
                        format!("{vb}'s sphere of influence is too small for the pass")
                    })?;
                let dep = ef
                    .as_ref()
                    .and_then(|e| hyperbola(sub(vc0, v1b), e, depart, true));
                let arr = et
                    .as_ref()
                    .and_then(|e| hyperbola(sub(vct, v2b), e, end, false));
                let ta = depart + dep.as_ref().map_or(0, |h| h.soi_s);
                let tb = end - arr.as_ref().map_or(0, |h| h.soi_s);
                let (t_in, t_out) = (t_pass - hin.soi_s, t_pass + hout.soi_s);
                if !(ta < t_in && t_out < tb) {
                    return Err(format!("the pass of {vb} and the hand-overs at each end do not fit inside the flight"));
                }
                let near = |el: &OrbitElements, t: i64| -> V3 {
                    add(rv_at(eph, vb, t), el.state(mu_v, (t - el.epoch_s) as f64).0)
                };
                let start = match (&dep, &ef) {
                    (Some(h), Some(e)) => on(from, &h.elements, e, ta),
                    (None, Some(e)) => wait_el.as_ref().and_then(|w| on(from, w, e, depart)),
                    _ => Some(r1),
                }
                .ok_or("the leaving world gives no place")?;
                let finish = match (&arr, &et) {
                    (Some(h), Some(e)) => on(to, &h.elements, e, tb),
                    (None, Some(e)) => arrive_el.as_ref().and_then(|w| on(to, w, e, end)),
                    _ => Some(r2),
                }
                .ok_or("the world reached gives no place")?;
                let vname = eph.name_of(vb);
                if let (Some(h), Some(e)) = (&dep, &ef) {
                    wait_el = Some(h.parked);
                    flights.push(piece(
                        depart,
                        Some(ta),
                        State::Course {
                            course: Course::Coast {
                                around: from.to_string(),
                                elements: h.elements,
                                to: to_s.clone(),
                                from_off_m: [0.0; 3],
                                to_off_m: [0.0; 3],
                            },
                        },
                        Some(format!(
                            "climbing out of {}'s pull after a leaving burn of {:.2} km/s from its parking orbit, {:.0} km up",
                            eph.name_of(from),
                            h.dv_m_s / 1000.0,
                            (e.r_park - e.radius) / 1000.0
                        )),
                    ));
                }
                flights.push(piece(
                    ta,
                    Some(t_in),
                    State::Course {
                        course: Course::Coast {
                            around: "star".into(),
                            elements: el1,
                            to: Some(vb.to_string()),
                            from_off_m: sub(start, el1.state(mu, (ta - depart) as f64).0),
                            to_off_m: sub(
                                near(&hin.elements, t_in),
                                el1.state(mu, (t_in - depart) as f64).0,
                            ),
                        },
                    },
                    Some(format!("coasting to a pass of {vname}")),
                ));
                let up = (rp - eph.radius_of(vb).unwrap_or(0.0)) / 1000.0;
                flights.push(piece(
                    t_in,
                    Some(t_pass),
                    State::Course {
                        course: Course::Coast {
                            around: vb.to_string(),
                            elements: hin.elements,
                            to: to_s.clone(),
                            from_off_m: [0.0; 3],
                            to_off_m: [0.0; 3],
                        },
                    },
                    Some(format!(
                        "falling past {vname} for its slingshot, closest {up:.0} km up"
                    )),
                ));
                flights.push(piece(
                    t_pass,
                    Some(t_out),
                    State::Course {
                        course: Course::Coast {
                            around: vb.to_string(),
                            elements: hout.elements,
                            to: to_s.clone(),
                            from_off_m: [0.0; 3],
                            to_off_m: [0.0; 3],
                        },
                    },
                    Some(if push > 1.0 {
                        format!(
                            "swung on by {vname} with a push of {:.2} km/s at closest approach",
                            push / 1000.0
                        )
                    } else {
                        format!("swung on by {vname}, a free push")
                    }),
                ));
                flights.push(piece(
                    t_out,
                    Some(tb),
                    State::Course {
                        course: Course::Coast {
                            around: "star".into(),
                            elements: el2,
                            to: to_s.clone(),
                            from_off_m: sub(
                                near(&hout.elements, t_out),
                                el2.state(mu, (t_out - t_pass) as f64).0,
                            ),
                            to_off_m: sub(finish, el2.state(mu, (tb - t_pass) as f64).0),
                        },
                    },
                    None,
                ));
                if let (Some(h), Some(e)) = (&arr, &et) {
                    arrive_el = Some(h.parked);
                    flights.push(piece(
                        tb,
                        Some(end),
                        State::Course {
                            course: Course::Coast {
                                around: to.to_string(),
                                elements: h.elements,
                                to: to_s.clone(),
                                from_off_m: [0.0; 3],
                                to_off_m: [0.0; 3],
                            },
                        },
                        Some(format!(
                            "falling in to {} for a capture burn of {:.2} km/s into a parking orbit {:.0} km up",
                            eph.name_of(to),
                            h.dv_m_s / 1000.0,
                            (e.r_park - e.radius) / 1000.0
                        )),
                    ));
                }
            }
            _ => {
                let normal = match &drift {
                    Some(_) => transfer_plane(r1, r2, v1b),
                    None => cross(r1, v1b),
                };
                let normal = if norm(normal) > 0.0 {
                    normal
                } else {
                    [0.0, 0.0, 1.0]
                };
                // The arc round the star between the worlds' centres (patched conics: the spheres taken as points).
                let (el, _, _) = coast(r1, normal, r2, tof, mu, depart)
                    .ok_or_else(|| format!("no coast from {from} meets {to} in time"))?;
                let (_, vc0) = el.state(mu, 0.0);
                let (_, vct) = el.state(mu, tof);
                let dep = ef
                    .as_ref()
                    .and_then(|e| hyperbola(sub(vc0, v1b), e, depart, true));
                let arr = et
                    .as_ref()
                    .and_then(|e| hyperbola(sub(vct, v2b), e, end, false));
                // Both hand-overs fit inside the flight with most of it round the star, or neither is drawn.
                let used =
                    dep.as_ref().map_or(0, |h| h.soi_s) + arr.as_ref().map_or(0, |h| h.soi_s);
                let (dep, arr) = if used as f64 > 0.5 * tof {
                    (None, None)
                } else {
                    (dep, arr)
                };
                let ta = depart + dep.as_ref().map_or(0, |h| h.soi_s);
                let tb = end - arr.as_ref().map_or(0, |h| h.soi_s);
                let at_hyp = |name: &str, h: &Hyp, e: &End, t: i64| on(name, &h.elements, e, t);
                let start = match (&dep, &ef, &wait_el) {
                    (Some(h), Some(e), _) => at_hyp(from, h, e, ta),
                    (None, Some(e), Some(w)) => on(from, w, e, depart),
                    _ => Some(r1),
                }
                .ok_or("the leaving world gives no place")?;
                let finish = match (&arr, &et, &arrive_el) {
                    (Some(h), Some(e), _) => at_hyp(to, h, e, tb),
                    (None, Some(e), Some(w)) => on(to, w, e, end),
                    _ => Some(r2),
                }
                .ok_or("the world reached gives no place")?;
                if let (Some(h), Some(e)) = (&dep, &ef) {
                    wait_el = Some(h.parked);
                    flights.push(piece(
                        depart,
                        Some(ta),
                        State::Course {
                            course: Course::Coast {
                                around: from.to_string(),
                                elements: h.elements,
                                to: to_s.clone(),
                                from_off_m: [0.0; 3],
                                to_off_m: [0.0; 3],
                            },
                        },
                        Some(format!(
                            "climbing out of {}'s pull after a leaving burn of {:.2} km/s from its parking orbit, {:.0} km up",
                            eph.name_of(from),
                            h.dv_m_s / 1000.0,
                            (e.r_park - e.radius) / 1000.0
                        )),
                    ));
                }
                flights.push(piece(
                    ta,
                    Some(tb),
                    State::Course {
                        course: Course::Coast {
                            around: "star".into(),
                            elements: el,
                            to: to_s.clone(),
                            from_off_m: sub(start, el.state(mu, (ta - depart) as f64).0),
                            to_off_m: sub(finish, el.state(mu, (tb - depart) as f64).0),
                        },
                    },
                    None,
                ));
                if let (Some(h), Some(e)) = (&arr, &et) {
                    arrive_el = Some(h.parked);
                    flights.push(piece(
                        tb,
                        Some(end),
                        State::Course {
                            course: Course::Coast {
                                around: to.to_string(),
                                elements: h.elements,
                                to: to_s.clone(),
                                from_off_m: [0.0; 3],
                                to_off_m: [0.0; 3],
                            },
                        },
                        Some(format!(
                            "falling in to {} for a capture burn of {:.2} km/s into a parking orbit {:.0} km up",
                            eph.name_of(to),
                            h.dv_m_s / 1000.0,
                            (e.r_park - e.radius) / 1000.0
                        )),
                    ));
                }
            }
        }
    }
    let mut out = vec![];
    if let Some(elements) = adrift {
        out.push(piece(
            p.from_s,
            Some(depart),
            State::Orbit {
                around: "star".into(),
                elements,
            },
            Some(format!(
                "drifting on for {} days until the burn",
                m::round((depart - p.from_s) as f64 / DAY_S)
            )),
        ));
    } else if depart > p.from_s {
        let (e, el) = (ef.as_ref().expect("checked"), wait_el.expect("checked"));
        out.push(piece(
            p.from_s,
            Some(depart),
            State::Orbit {
                around: from.to_string(),
                elements: el,
            },
            Some(format!(
                "waiting {} days for the window, parked {} radii out, {:.0} km up (the planner's parking rule)",
                m::round((depart - p.from_s) as f64 / DAY_S),
                e.r_park / e.radius,
                (e.r_park - e.radius) / 1000.0
            )),
        ));
    }
    out.extend(flights);
    if tof > 0.0 {
        if let (Some(e), Some(el)) = (&et, arrive_el) {
            out.push(piece(
                end,
                None,
                State::Orbit {
                    around: to.to_string(),
                    elements: el,
                },
                Some(format!(
                    "parked on arrival {} radii out, {:.0} km up (the planner's parking rule)",
                    e.r_park / e.radius,
                    (e.r_park - e.radius) / 1000.0
                )),
            ));
        }
    }
    // Ends meet (design section 6), checked in metres: each piece starts where the one before it left the craft,
    // and the flight leaves and reaches its parking orbits (or, with none, the worlds' centres).
    let place = |q: &Piece, t: i64| -> Result<V3, String> {
        let one = FlightLog {
            construct: String::new(),
            name: String::new(),
            about: String::new(),
            pieces: vec![q.clone()],
            events: vec![],
        };
        one.at(t, eph)
            .r_m
            .ok_or_else(|| "the solved leg gives no place".into())
    };
    for w in out.windows(2) {
        let t = w[1].from_s;
        let gap = norm(sub(place(&w[0], t)?, place(&w[1], t)?));
        if gap.is_nan() || gap > ENDS_MEET_M {
            return Err(format!(
                "the solved leg's pieces miss each other by {gap:.0} m"
            ));
        }
    }
    if tof > 0.0 {
        let first = out
            .iter()
            .find(|q| q.from_s == depart && matches!(q.state, State::Course { .. }));
        let last = out
            .iter()
            .rev()
            .find(|q| matches!(q.state, State::Course { .. }));
        for (q, t, world, e) in [(first, depart, from, &ef), (last, end, to, &et)] {
            let Some(q) = q else { continue };
            let rb = match (&drift, t == depart) {
                (Some(_), true) => r1,
                _ => eph.place(world, Instant::seconds(t)).ok_or("no world")?.0,
            };
            let want = e.as_ref().map_or(0.0, |e| e.r_park);
            let gap = (norm(sub(place(q, t)?, rb)) - want).abs();
            if gap.is_nan() || gap > ENDS_MEET_M {
                return Err(format!("the solved leg misses {world} by {gap:.0} m"));
            }
        }
    }
    Ok(out)
}

/// Between the stars: the share of the distance flown at `t_s` and the speed
/// then, m/s against the stars, from the relativistic closed form the voyage planner prices the leg with (steady
/// proper acceleration to the peak speed, an optional coast, the same
/// braking). A leg faster than light goes by its rule: steady at a speed,
/// and none for a jump, which has no place between its ends.
pub(crate) fn star_progress(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<(f64, f64)> {
    if leg["means"].as_str() == Some("jump") {
        return None;
    }
    let span = leg_span(leg, p)?;
    if let Some(l) = leaves_of(leg) {
        return from_drift(leg, &l, p, t_s).map(|x| (x.0, x.1));
    }
    if let Some(f) = ftl_leg(leg) {
        // Its speed against the stars is the one it carries through; the rest is the rule's.
        let share = f.share((t_s - p.from_s) as f64, span)?;
        return Some((share, norm(f.leaves_km_s()) * 1000.0));
    }
    let beta = leg["peak_beta"].as_f64()?;
    let d = leg["distance_pc"].as_f64()? * PC_M;
    if !(span > 0.0 && beta > 0.0 && beta < 1.0 && d > 0.0) {
        return None;
    }
    let t = ((t_s - p.from_s) as f64).clamp(0.0, span);
    // The speed of light in force (the physics door), so an edited sheet reaches the flight.
    let c = sse_physics::in_force().constants().c;
    let (a, ta) = steady_burn(leg, beta, d, span);
    let x = |t: f64| c * c / a * (m::sqrt(1.0 + (a * t / c) * (a * t / c)) - 1.0);
    let v = |t: f64| a * t / m::sqrt(1.0 + (a * t / c) * (a * t / c));
    let whole = 2.0 * x(ta) + beta * c * (span - 2.0 * ta);
    let (at, speed) = if t <= ta {
        (x(t), v(t))
    } else if t <= span - ta {
        (x(ta) + beta * c * (t - ta), beta * c)
    } else {
        (whole - x(span - t), v(span - t))
    };
    Some(((at / whole).clamp(0.0, 1.0), speed))
}

/// Where a leg between the stars puts the craft at `t_s` and how it moves,
/// in the galaxy frame of the star map (parsecs, km/s): the share flown laid
/// along the straight line between the leg's ends (`from_pc`, `to_pc`). None
/// for a jump, and for a leg that does not say where its ends are.
pub fn star_place(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<(V3, V3)> {
    if let Some(l) = leaves_of(leg) {
        return from_drift(leg, &l, p, t_s).map(|x| (x.2, x.3));
    }
    let (f, speed) = star_progress(leg, p, t_s)?;
    let end = |k: &str| serde_json::from_value::<V3>(leg.get(k)?.clone()).ok();
    let (a, b) = (end("from_pc")?, end("to_pc")?);
    let v = match ftl_leg(leg) {
        Some(f) => f.leaves_km_s(),
        None => scale(unit(sub(b, a)), speed / 1000.0),
    };
    Some((lerp(a, b, f), v))
}

/// The rest of a leg that first stopped (VS2): the same leg from where it came to rest, from the second it did.
fn once_stopped(
    leg: &serde_json::Value,
    s: &Stops,
    p: &Piece,
) -> Option<(serde_json::Value, Piece)> {
    let mut rest = leg.clone();
    let o = rest.as_object_mut()?;
    o.remove("leaves");
    o.insert("from_pc".into(), serde_json::to_value(s.at_pc).ok()?);
    o.insert(
        "distance_pc".into(),
        (leg["distance_pc"].as_f64()? - s.distance_pc).into(),
    );
    Some((
        rest,
        Piece {
            from_s: p.from_s + m::round(s.home_days * DAY_S) as i64,
            ..p.clone()
        },
    ))
}

/// The steady push of a leg that starts and ends at rest, m/s² felt aboard, and how long each of its two burns lasts,
/// seconds at home: from the span alone with no coast, else the one that fits both the distance and the span.
// plumbing: moved out of `star_progress`, which it was written in, so the pushes of a leg can be read by themselves
fn steady_burn(leg: &serde_json::Value, beta: f64, d: f64, span: f64) -> (f64, f64) {
    let c = sse_physics::in_force().constants().c;
    let w = m::atanh(beta);
    let (ch, sh) = (m::cosh(w), m::sinh(w));
    let mut a = 2.0 * c * sh / span;
    if leg["coast"].as_bool().unwrap_or(false) {
        let fit = c * c * 2.0 * (1.0 / ch - 1.0) / (d - beta * c * span);
        if fit.is_finite() && fit > 0.0 {
            a = fit;
        }
    }
    (a, (c / a * sh).min(0.5 * span))
}

/// A steady push on a craft between the stars, or none: for how long, seconds from its leg's start at home, and how
/// hard and which way.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct StarPush {
    pub begins_in_s: f64,
    pub ends_in_s: f64,
    /// Felt aboard, m/s², in the star map's frame; zero while it coasts.
    pub push_m_s2: V3,
}

/// Every push of a leg between the stars, in order, the coasts among them with none. None faster than light, and for a
/// leg that does not say where its ends are.
pub fn star_pushes(leg: &serde_json::Value, p: &Piece) -> Option<Vec<StarPush>> {
    if ftl_leg(leg).is_some() || leg["means"].as_str() == Some("jump") {
        return None;
    }
    let span = leg_span(leg, p)?;
    let end = |k: &str| serde_json::from_value::<V3>(leg.get(k)?.clone()).ok();
    let way = unit(sub(end("to_pc")?, end("from_pc")?));
    let three = |a: f64, t1: f64, t3: f64| {
        let all = [(0.0, t1, a), (t1, span - t3, 0.0), (span - t3, span, -a)];
        all.into_iter()
            .filter(|(x, y, _)| y > x)
            .map(|(begins_in_s, ends_in_s, by)| StarPush {
                begins_in_s,
                ends_in_s,
                push_m_s2: scale(way, by),
            })
            .collect::<Vec<_>>()
    };
    if let Some(l) = leaves_of(leg) {
        if let Some(s) = &l.stops {
            let (rest, q) = once_stopped(leg, s, p)?;
            let later = (q.from_s - p.from_s) as f64;
            let mut out = vec![StarPush {
                begins_in_s: 0.0,
                ends_in_s: later,
                push_m_s2: scale(unit(l.v_km_s), -l.accel_m_s2),
            }];
            out.extend(star_pushes(&rest, &q)?.into_iter().map(|b| StarPush {
                begins_in_s: b.begins_in_s + later,
                ends_in_s: b.ends_in_s + later,
                ..b
            }));
            return Some(out);
        }
        let [t1, t3] = crate::star_burns::turns(&l, leg["peak_beta"].as_f64()?);
        return Some(three(l.accel_m_s2, t1, t3));
    }
    let beta = leg["peak_beta"].as_f64()?;
    let d = leg["distance_pc"].as_f64()? * PC_M;
    if !(span > 0.0 && beta > 0.0 && beta < 1.0 && d > 0.0) {
        return None;
    }
    let (a, ta) = steady_burn(leg, beta, d, span);
    Some(three(a, ta, ta))
}

/// One stretch of a leg between the stars, for a craft's own display: its engine pushing, coasting or braking.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct StarStretch {
    /// `push`, `coast` or `brake`.
    pub kind: String,
    pub from_s: i64,
    pub to_s: i64,
    /// Felt aboard, m/s².
    pub push_m_s2: f64,
    /// The crew's own clock as it begins, seconds since they left.
    pub aboard_s: f64,
}

/// A leg between the stars as its own crew reads it at a second (RG2): how far, how fast, and both clocks.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct StarCourse {
    pub from_s: i64,
    pub to_s: i64,
    pub whole_m: f64,
    /// Absent for a jump, which has no place between its ends.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gone_m: Option<f64>,
    /// Against the stars, m/s and as a share of light's; for a leg faster than light, the speed it carries through.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed_m_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub of_light: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub times_light: Option<f64>,
    /// Seconds aboard since it left, for the whole leg, and in each second at home now.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aboard_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aboard_whole_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aboard_rate: Option<f64>,
    pub stretches: Vec<StarStretch>,
}

/// The leg between the stars a piece flies, as its crew reads it at `t_s`. None for a leg that says neither how far
/// it goes nor how long it takes.
pub fn star_course(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<StarCourse> {
    let span = leg_span(leg, p)?;
    let whole_m = leg["distance_pc"].as_f64()? * PC_M;
    let to_s = p.from_s + m::round(span) as i64;
    let at = t_s.clamp(p.from_s, to_s);
    let light = sse_physics::in_force().constants().c;
    let now = star_progress(leg, p, at);
    let pushes = star_pushes(leg, p);
    // Each push run by the block from the speed the one before it left: its clock is the crew's.
    let clock = |until: f64| -> Option<(f64, f64)> {
        let mut u = leaves_of(leg).map_or(0.0, |l| {
            crate::star_burns::proper(norm(l.v_km_s) * 1000.0 / light)
        });
        let mut aboard = 0.0;
        for (k, b) in pushes.as_ref()?.iter().enumerate() {
            let t = (until.min(b.ends_in_s) - b.begins_in_s).max(0.0);
            let by = signed(leg, pushes.as_ref()?, k);
            let [w, _, y] = crate::star_burns::pushed(by, u, t);
            (u, aboard) = (w, aboard + y);
        }
        Some((u, aboard))
    };
    let done = clock((at - p.from_s) as f64);
    let stretches = pushes.as_ref().map_or(vec![], |all| {
        all.iter()
            .enumerate()
            .map(|(k, b)| {
                let by = signed(leg, all, k);
                StarStretch {
                    kind: if by > 0.0 {
                        "push"
                    } else if by < 0.0 {
                        "brake"
                    } else {
                        "coast"
                    }
                    .into(),
                    from_s: p.from_s + m::round(b.begins_in_s) as i64,
                    to_s: p.from_s + m::round(b.ends_in_s) as i64,
                    push_m_s2: norm(b.push_m_s2),
                    aboard_s: clock(b.begins_in_s).map_or(0.0, |x| x.1),
                }
            })
            .filter(|s| s.to_s > s.from_s)
            .collect()
    });
    Some(StarCourse {
        from_s: p.from_s,
        to_s,
        whole_m,
        gone_m: now.map(|x| x.0 * whole_m),
        speed_m_s: now.map(|x| x.1),
        of_light: now.map(|x| x.1 / light),
        times_light: faster_than_light(leg, p, at),
        aboard_s: done.map(|x| x.1),
        aboard_whole_s: clock(span)
            .map(|x| x.1)
            .or_else(|| leg["ship_days"].as_f64().map(|d| d * DAY_S)),
        aboard_rate: done.map(|x| crate::star_burns::pushed(0.0, x.0, 1.0)[2]),
        stretches,
    })
}

/// A coast shorter than this share of a leg is the time its turn round takes, not a stretch of its own.
// plumbing: which moments of a leg get a mark; no figure of the flight depends on it
const TURN_SHARE: f64 = 0.01;

/// The moments of a leg between the stars worth a mark on its track: setting out, each change of its engines (a long
/// coast begun and ended, the turn round, a stop before it turns), and arriving, with its speed and both clocks. None
/// for a jump, and for a leg that does not say where its ends are.
fn star_marks(leg: &serde_json::Value, p: &Piece) -> Vec<TrackMark> {
    let read = |t: i64| star_course(leg, p, t);
    let Some(whole) = read(p.from_s).filter(|c| !c.stretches.is_empty()) else {
        return vec![];
    };
    let light_year_m = sse_physics::in_force().constants().c * 365.25 * DAY_S;
    let years = |s: f64| crate::voyage::span_words(s / DAY_S);
    let speed = |t: i64| {
        read(t).and_then(|c| c.of_light).map_or(String::new(), |b| {
            format!(" at {:.1}% of light's speed", b * 100.0)
        })
    };
    let aboard = |s: f64, t: i64| {
        let home = (t - p.from_s) as f64;
        format!("{} at home and {} aboard", years(home), years(s))
    };
    let mark = |at_s: i64, kind: &str, words: String| TrackMark {
        at_s,
        kind: kind.into(),
        r_m: None,
        words,
        mark: p.mark,
        dv_m_s: None,
    };
    let mut out = vec![mark(
        whole.from_s,
        "depart",
        format!(
            "{:.1} light years to go{}",
            whole.whole_m / light_year_m,
            if leaves_of(leg).is_some() {
                format!(", under way{}", speed(whole.from_s))
            } else {
                String::new()
            }
        ),
    )];
    // Short coasts are part of the turn they are flown for.
    let span = (whole.to_s - whole.from_s) as f64;
    let long: Vec<&StarStretch> = whole
        .stretches
        .iter()
        .filter(|s| s.kind != "coast" || (s.to_s - s.from_s) as f64 > TURN_SHARE * span)
        .collect();
    for w in long.windows(2) {
        let (was, now) = (w[0], w[1]);
        let at = was.to_s + (now.from_s - was.to_s) / 2;
        let clocks = aboard(
            read(at).and_then(|c| c.aboard_s).unwrap_or(now.aboard_s),
            at,
        );
        out.push(match (was.kind.as_str(), now.kind.as_str()) {
            ("brake", _) => mark(
                at,
                "stop",
                format!("at rest, and turns for its star: {clocks}"),
            ),
            (_, "coast") => mark(
                at,
                "burn",
                format!("engines off, coasting{}: {clocks}", speed(at)),
            ),
            _ => mark(
                at,
                "turnover",
                format!("turns and brakes{}: {clocks}", speed(at)),
            ),
        });
    }
    if let Some(s) = whole.aboard_whole_s {
        out.push(mark(
            whole.to_s,
            "arrive",
            format!("at rest at its star: {}", aboard(s, whole.to_s)),
        ));
    }
    out
}

/// A push of a leg along the way the craft moves: above zero speeds it up, below zero slows it. The stop before a turn
/// comes first and slows it whatever way it lies.
fn signed(leg: &serde_json::Value, all: &[StarPush], k: usize) -> f64 {
    let by = norm(all[k].push_m_s2);
    let end = |k: &str| serde_json::from_value::<V3>(leg.get(k)?.clone()).ok();
    let stops = leaves_of(leg).and_then(|l| l.stops);
    let from = stops.as_ref().map(|s| s.at_pc).or(end("from_pc"));
    let ahead = from
        .zip(end("to_pc"))
        .is_some_and(|(a, b)| dot(sub(b, a), all[k].push_m_s2) > 0.0);
    if ahead && !(stops.is_some() && k == 0) {
        by
    } else {
        -by
    }
}

/// A leg that left a drift (VS2): the share of its way flown at `t_s`, its speed then (m/s), and its place and motion
/// (parsecs, km/s). First the stop, along the drift; then the flight from there; or one flight, carrying on.
fn from_drift(
    leg: &serde_json::Value,
    l: &Leaves,
    p: &Piece,
    t_s: i64,
) -> Option<(f64, f64, V3, V3)> {
    let end = |k: &str| serde_json::from_value::<V3>(leg.get(k)?.clone()).ok();
    let (a, b) = (end("from_pc")?, end("to_pc")?);
    let c = sse_physics::in_force().constants().c;
    let t = (t_s - p.from_s) as f64;
    let whole = leg["distance_pc"].as_f64()?;
    let (way, beta, along) = match &l.stops {
        None => {
            let peak = leg["peak_beta"].as_f64()?;
            let (way, beta) = carrying_on(l, peak, leg_span(leg, p)?, whole * PC_M, t);
            (way, beta, unit(sub(b, a)))
        }
        Some(s) if t < s.home_days * DAY_S => {
            let (way, beta) = stopping(l, t);
            (way, beta, unit(l.v_km_s))
        }
        Some(s) => {
            let (rest, q) = once_stopped(leg, s, p)?;
            let (f, speed) = star_progress(&rest, &q, t_s)?;
            let (at, v) = star_place(&rest, &q, t_s)?;
            let flown = s.distance_pc + f * (whole - s.distance_pc);
            return Some((flown / whole, speed, at, v));
        }
    };
    let speed = beta * c;
    Some((
        way / (whole * PC_M),
        speed,
        add(a, scale(along, way / PC_M)),
        scale(along, speed / 1000.0),
    ))
}

fn leg_span(leg: &serde_json::Value, p: &Piece) -> Option<f64> {
    match p.to_s {
        Some(e) => Some((e - p.from_s) as f64),
        None => Some(leg["home_days"].as_f64()? * DAY_S),
    }
}

/// What a leg between the stars keeps of its faster-than-light rule, if it has one.
fn ftl_leg(leg: &serde_json::Value) -> Option<crate::ftl::FtlLeg> {
    serde_json::from_value(leg.get("ftl")?.clone()).ok()
}

/// The share of a leg's propellant burned by `t_s` (VS2): each change of speed so far against all of them, by the
/// relativistic rocket at `exhaust_m_s`. None for a leg not flown on the ship's engines, or one with no speeds.
pub fn propellant_share(
    leg: &serde_json::Value,
    p: &Piece,
    t_s: i64,
    exhaust_m_s: f64,
) -> Option<f64> {
    let end = p.to_s?;
    let left = |t: i64| -> Option<f64> {
        let mut mass = 1.0;
        for w in speeds_so_far(leg, p, t)?.windows(2) {
            let [f] = crate::sums::run(crate::star_burns::FUEL, &[w[0], w[1], exhaust_m_s]);
            mass *= 1.0 - f;
        }
        Some(mass)
    };
    let (whole, now) = (1.0 - left(end)?, 1.0 - left(t_s.clamp(p.from_s, end))?);
    (whole > 0.0).then(|| (now / whole).clamp(0.0, 1.0))
}

/// The speeds a leg has turned at by `t_s`, the last one its speed then: each step between them is a burn (proper
/// speeds, in light speeds).
fn speeds_so_far(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<Vec<f64>> {
    let c = sse_physics::in_force().constants().c;
    let proper = crate::star_burns::proper;
    let now = || Some(proper(star_progress(leg, p, t_s)?.1 / c));
    let t = (t_s - p.from_s) as f64;
    let peak = || Some(proper(leg["peak_beta"].as_f64()?));
    let Some(l) = leaves_of(leg) else {
        if ftl_leg(leg).is_some() || leg["means"].as_str() == Some("jump") {
            return Some(vec![0.0]);
        }
        return Some(if t <= 0.5 * leg_span(leg, p)? {
            vec![0.0, now()?]
        } else {
            vec![0.0, peak()?, now()?]
        });
    };
    let start = proper(norm(l.v_km_s) * 1000.0 / c);
    Some(match &l.stops {
        Some(s) if t < s.home_days * DAY_S => vec![start, now()?],
        Some(s) => {
            let (rest, q) = once_stopped(leg, s, p)?;
            let mut out = vec![start];
            out.extend(speeds_so_far(&rest, &q, t_s)?);
            out
        }
        None if t < leg_span(leg, p)? - c * peak()? / l.accel_m_s2 => vec![start, now()?],
        None => vec![start, peak()?, now()?],
    })
}

/// The share of a faster-than-light leg's own fuel spent by `t_s`: none before it goes in; by the way covered at a
/// speed; all of it once a jump has begun.
pub fn ftl_fuel_share(leg: &serde_json::Value, p: &Piece, t_s: i64) -> f64 {
    match called_off(leg, p, t_s) {
        None | Some(CalledOff::NotYetIn) => 0.0,
        Some(CalledOff::DropsOut) => star_progress(leg, p, t_s).map_or(1.0, |x| x.0),
        Some(CalledOff::RunsOn) => 1.0,
    }
}

/// How many times light a leg covers the way at, while it is under way (not while it gets clear at either end).
pub(crate) fn faster_than_light(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<f64> {
    match called_off(leg, p, t_s)? {
        CalledOff::DropsOut => ftl_leg(leg)?.times_light,
        _ => None,
    }
}

/// What calling a faster-than-light leg off at a date does, by its rule.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum CalledOff {
    /// It has not gone in yet: it stays by the star it was leaving.
    NotYetIn,
    /// It comes out where it is.
    DropsOut,
    /// It cannot be stopped, or is out already: it ends where the leg ends.
    RunsOn,
}

/// None for a leg that is not faster than light. A jump with no rule written on it (an imported one) runs on.
pub fn called_off(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<CalledOff> {
    // Still stopping before it goes faster than light, or past that and read from there.
    if let Some(s) = leaves_of(leg).and_then(|l| l.stops) {
        ftl_leg(leg)?;
        let (rest, q) = once_stopped(leg, &s, p)?;
        return if t_s < q.from_s {
            None
        } else {
            called_off(&rest, &q, t_s)
        };
    }
    let Some(f) = ftl_leg(leg) else {
        return (leg["means"].as_str() == Some("jump")).then_some(CalledOff::RunsOn);
    };
    let [a, b] = f.clear_days.unwrap_or_default().map(|d| d * DAY_S);
    let t = (t_s - p.from_s) as f64;
    Some(if t < a {
        CalledOff::NotYetIn
    } else if f.stopping == crate::ftl::Stopping::Never || t >= leg_span(leg, p)? - b {
        CalledOff::RunsOn
    } else {
        CalledOff::DropsOut
    })
}

impl FlightLog {
    /// The log with every course that can be solved kept as its numbers
    /// (TV1): a recorded arc between two dated meetings (`lambert`) becomes
    /// its coast's elements, solved once from where the piece before left
    /// the craft; a planned voyage leg becomes its wait and its flight.
    /// Reads of the result are closed forms. What cannot be solved stays as
    /// it was, with the reason in the notes.
    pub fn solved(
        &self,
        eph: &dyn Ephemeris,
        parking_radii: Option<f64>,
        accel_m_s2: Option<f64>,
    ) -> (FlightLog, Vec<String>) {
        let mut out = FlightLog {
            pieces: Vec::with_capacity(self.pieces.len()),
            ..self.clone()
        };
        let mut notes = vec![];
        for (i, p) in self.pieces.iter().enumerate() {
            match &p.state {
                State::Course {
                    course: Course::Lambert { to, arrive_s },
                } => {
                    let start = out.pieces.last().filter(|_| i > 0).and_then(|_| {
                        let mut one = out.clone();
                        if let Some(l) = one.pieces.last_mut() {
                            l.to_s = None;
                        }
                        one.at(p.from_s, eph).r_m
                    });
                    let end = eph.place(to, Instant::seconds(*arrive_s));
                    let tof = (*arrive_s - p.from_s) as f64;
                    let mu = eph.star_mu();
                    let el = match (start, end) {
                        (Some(r1), Some((r2, _, _))) if tof > 0.0 => lambert(r1, r2, tof, mu)
                            .and_then(|(v1, _)| elements_from_state(r1, v1, mu, p.from_s)),
                        _ => None,
                    };
                    match el {
                        Some(elements) => out.pieces.push(Piece {
                            state: State::Course {
                                course: Course::Coast {
                                    around: "star".into(),
                                    elements,
                                    to: Some(to.clone()),
                                    from_off_m: [0.0; 3],
                                    to_off_m: [0.0; 3],
                                },
                            },
                            ..p.clone()
                        }),
                        None => {
                            notes.push(format!(
                                "the arc from {} to {to} could not be solved here",
                                p.from_s
                            ));
                            out.pieces.push(p.clone());
                        }
                    }
                }
                State::Course {
                    course: Course::Planned { course },
                } if course.is_object() => {
                    match solve_leg(course, p, eph, parking_radii, accel_m_s2) {
                        Ok(ps) if !ps.is_empty() => out.pieces.extend(ps),
                        Ok(_) => out.pieces.push(p.clone()),
                        Err(e) => {
                            notes.push(e);
                            out.pieces.push(p.clone());
                        }
                    }
                }
                _ => out.pieces.push(p.clone()),
            }
        }
        (out, notes)
    }
}

// ------------------------------------------------------------------ TV3: tracks

/// One drawn point of a track.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct TrackPoint {
    pub t_s: i64,
    pub r_m: V3,
}

/// One stretch of a track: one piece's travel, drawn in ink where the clock
/// has carried the ship (behind the date read) or in pencil where it is
/// still the plan (ahead), or a join the log does not record (`recorded`
/// false: a stretch with words only).
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct TrackRun {
    pub from_s: i64,
    pub to_s: i64,
    /// "ink" (behind the date read), "pencil" (ahead of it).
    pub pen: String,
    pub recorded: bool,
    pub mark: Mark,
    pub points: Vec<TrackPoint>,
    pub words: String,
}

/// A named moment along a track.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct TrackMark {
    pub at_s: i64,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r_m: Option<V3>,
    pub words: String,
    pub mark: Mark,
    /// A burn's size, where the pieces either side say it (TV2).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dv_m_s: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Track {
    pub construct: String,
    pub name: String,
    pub from_s: i64,
    pub to_s: i64,
    pub runs: Vec<TrackRun>,
    pub marks: Vec<TrackMark>,
    /// Points at even steps of time, so speed reads from their spacing.
    pub ticks: Vec<TrackPoint>,
    pub tick_s: i64,
    /// Stretches, from and to, where the craft is under way and nothing is drawn: the log has only words, or it flies over
    /// a world's ground.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub gaps: Vec<[i64; 2]>,
    pub notes: Vec<String>,
}

fn travels(s: &State) -> bool {
    match s {
        State::Course { .. } | State::BetweenStars { .. } => true,
        // An orbit round the star is a cruise (a probe between worlds, a craft leaving the system), drawn as a track;
        // an orbit round a world is a stay there.
        State::Orbit { around, .. } => {
            around == "star"
                || around
                    .rsplit('/')
                    .next()
                    .is_some_and(|l| l.starts_with("sys:"))
        }
        _ => false,
    }
}

/// A nice step for `span` seconds giving about `n` ticks.
fn tick_step(span: f64, n: f64) -> i64 {
    const STEPS: [f64; 12] = [
        3600.0,
        6.0 * 3600.0,
        DAY_S,
        2.0 * DAY_S,
        5.0 * DAY_S,
        10.0 * DAY_S,
        30.0 * DAY_S,
        60.0 * DAY_S,
        100.0 * DAY_S,
        182.5 * DAY_S,
        365.25 * DAY_S,
        3652.5 * DAY_S,
    ];
    let want = span / n;
    for s in STEPS {
        if s >= want {
            return s as i64;
        }
    }
    (want as i64).max(1)
}

impl FlightLog {
    /// The voyages of the log: runs of travelling pieces between stops, as
    /// (first piece, last piece) indices.
    pub fn voyages(&self) -> Vec<(usize, usize)> {
        let mut out: Vec<(usize, usize)> = vec![];
        let mut open: Option<usize> = None;
        for (i, p) in self.pieces.iter().enumerate() {
            match (travels(&p.state), open) {
                (true, None) => open = Some(i),
                (false, Some(s)) => {
                    out.push((s, i - 1));
                    open = None;
                }
                _ => {}
            }
        }
        if let Some(s) = open {
            out.push((s, self.pieces.len() - 1));
        }
        out
    }

    /// The span a track draws by default: the voyage under way at `now_s`
    /// (or the last before it) and the one before that, with any plan ahead.
    /// A craft that has circled the star a full lap or more since it was last steered is drawn on that orbit alone
    /// (Alex, 15 Dec 2026: Venera-2 in 1971 "should really show its current orbit", not the transfer it once flew).
    pub fn track_span(&self, now_s: i64, eph: &dyn Ephemeris) -> Option<(i64, i64)> {
        if let Some(i) = self.pieces.iter().rposition(|p| p.from_s <= now_s) {
            let p = &self.pieces[i];
            let lap = self.lap_s(i, eph);
            if travels(&p.state) && lap < i64::MAX && now_s.saturating_sub(p.from_s) >= lap {
                return Some((p.from_s, self.drawn_end(i, now_s)));
            }
        }
        let vs = self.voyages();
        let begun: Vec<&(usize, usize)> = vs
            .iter()
            .filter(|(s, _)| self.pieces[*s].from_s <= now_s)
            .collect();
        let first = match begun.len() {
            0 => vs.first()?,
            1 => begun[0],
            n => begun[n - 2],
        };
        let last = vs.last()?;
        Some((self.pieces[first.0].from_s, self.drawn_end(last.1, now_s)))
    }

    /// Where piece `i` stops being drawn: its own end, the next piece's start, or (the last piece, open-ended, such
    /// as a probe left circling the Sun) the date read, so a track always reaches the craft's mark.
    fn drawn_end(&self, i: usize, now_s: i64) -> i64 {
        let p = &self.pieces[i];
        p.to_s
            .or_else(|| self.pieces.get(i + 1).map(|q| q.from_s))
            .unwrap_or(now_s.max(p.from_s))
    }

    /// How long piece `i` may be drawn for: one lap of a closed orbit round the star (Alex, 15 Dec 2026: "at least
    /// one full loop to it makes the connection"; more scribbles over it), the flown part behind the craft first and
    /// the plan ahead filling the lap out. Anything else is drawn whole.
    fn lap_s(&self, i: usize, eph: &dyn Ephemeris) -> i64 {
        let State::Orbit { elements, .. } = &self.pieces[i].state else {
            return i64::MAX;
        };
        let mu = eph.star_mu();
        if elements.e >= 1.0 || elements.a_m <= 0.0 || mu <= 0.0 {
            return i64::MAX;
        }
        // The orbit period block (sse.orbit.period: a, total mass), so an edit to it in the block editor reaches the
        // track; the star's mass is the ephemeris's mu over G in force.
        let g = sse_physics::in_force().constants().g;
        match sse_physics::run("sse.orbit.period", &[elements.a_m, mu / g]) {
            Ok(v) if v.first().is_some_and(|p| p.is_finite() && *p > 0.0) => m::round(v[0]) as i64,
            _ => i64::MAX,
        }
    }

    /// Whether the craft's mission has ended by `t_s` (a `stop` of type `end_of_mission` at or before it): from then
    /// on it drifts, dead, and the chart greys it.
    pub fn ended_by(&self, t_s: i64) -> bool {
        self.ended_at(t_s).is_some()
    }

    /// The end of mission that has passed by `t_s`, the earliest: its mark
    /// says whether a source dates it or it is an estimate.
    pub fn ended_at(&self, t_s: i64) -> Option<&LogEvent> {
        self.events.iter().find(|e| {
            e.at_s <= t_s && matches!(&e.what, What::Stop(s) if s.kind == "end_of_mission")
        })
    }

    /// The burns where a stay in orbit round a world meets a flight (TV2):
    /// leaving the parking orbit, and the capture into one at the far end,
    /// each marked where the ship was. Where the flight is a conic (a coast
    /// or its hyperbolas) the burn's size is the jump in velocity between
    /// the two pieces at that second, so it is the planner's own Oberth sum;
    /// a torch flight or a spiral flies straight from the orbit and is given
    /// no size (fudge register: "torch flights fly straight").
    pub fn end_burns(&self, eph: &dyn Ephemeris) -> Vec<TrackMark> {
        let one = |q: &Piece, t: i64| {
            FlightLog {
                construct: String::new(),
                name: String::new(),
                about: String::new(),
                pieces: vec![q.clone()],
                events: vec![],
            }
            .at(t, eph)
        };
        let conic = |s: &State| {
            matches!(
                s,
                State::Course {
                    course: Course::Coast { .. }
                }
            )
        };
        let mut out = vec![];
        for w in self.pieces.windows(2) {
            let (a, b) = (&w[0], &w[1]);
            let t = b.from_s;
            // A slingshot pass (TV16): two arcs round the same world meeting at closest approach.
            if let (
                State::Course {
                    course: Course::Coast { around: wa, .. },
                },
                State::Course {
                    course: Course::Coast { around: wb, .. },
                },
            ) = (&a.state, &b.state)
            {
                if wa == wb && wa != "star" && a.to_s == Some(t) {
                    let (x, y) = (one(a, t), one(b, t));
                    let dv = match (x.v_m_s, y.v_m_s) {
                        (Some(u), Some(v)) => norm(sub(v, u)),
                        _ => 0.0,
                    };
                    let up = match (y.r_m, eph.body(wa, Instant::seconds(t))) {
                        (Some(r), Some((rb, _, _))) => {
                            format!(
                                ", closest {:.0} km up",
                                (norm(sub(r, rb)) - eph.radius_of(wa).unwrap_or(0.0)) / 1000.0
                            )
                        }
                        _ => String::new(),
                    };
                    let push = if dv >= 1.0 {
                        format!(" with a push of {:.2} km/s", dv / 1000.0)
                    } else {
                        ", a free push".into()
                    };
                    out.push(TrackMark {
                        at_s: t,
                        kind: "flyby".into(),
                        r_m: y.r_m,
                        words: format!("slingshot past {}{up}{push}", eph.name_of(wa)),
                        mark: b.mark,
                        dv_m_s: Some(if dv >= 1.0 { dv } else { 0.0 }),
                    });
                    continue;
                }
            }
            let (leaving, world, flight) = match (&a.state, &b.state) {
                (State::Orbit { around, .. }, s) if !travels(&a.state) && travels(s) => {
                    (true, around, b)
                }
                (s, State::Orbit { around, .. }) if travels(s) && !travels(&b.state) => {
                    (false, around, a)
                }
                _ => continue,
            };
            let (x, y) = (one(a, t), one(b, t));
            let (u, v) = (x.v_m_s, y.v_m_s);
            let dv = match (u, v) {
                (Some(u), Some(v)) if conic(&flight.state) => Some(norm(sub(v, u))),
                _ => None,
            };
            let size = dv.map_or(String::new(), |d| {
                format!(": a burn of {:.2} km/s", d / 1000.0)
            });
            out.push(TrackMark {
                at_s: t,
                kind: if leaving { "burn" } else { "capture" }.into(),
                r_m: if leaving { x.r_m } else { y.r_m },
                words: if leaving {
                    format!(
                        "leaves its parking orbit round {}{size}",
                        eph.name_of(world)
                    )
                } else {
                    format!(
                        "captured into a parking orbit round {}{size}",
                        eph.name_of(world)
                    )
                },
                mark: b.mark,
                dv_m_s: dv,
            });
        }
        out
    }

    /// The track between two dates (TV3, design 9.1): each travelling piece
    /// sampled `per_piece` times, in ink behind `now_s` and in pencil
    /// ahead of it; a stretch with words only joins
    /// the places either side as a "not recorded" run. Burns, flybys,
    /// launches, landings, splits and stops are marks with their places.
    /// Call on a solved log (`solved`) so every read is a closed form.
    pub fn track(
        &self,
        eph: &dyn Ephemeris,
        from_s: i64,
        to_s: i64,
        now_s: i64,
        per_piece: usize,
    ) -> Track {
        let mut runs = vec![];
        let mut notes = vec![];
        let per = per_piece.clamp(2, 512);
        let place = |t: i64| self.at(t, eph).r_m;
        for (i, p) in self.pieces.iter().enumerate() {
            if !travels(&p.state) {
                continue;
            }
            let end = self.drawn_end(i, now_s);
            let lap = self.lap_s(i, eph);
            let a = p.from_s.max(from_s).max(end.min(now_s).saturating_sub(lap));
            // The plan ahead on the same orbit fills the lap out, never more.
            let b = end.min(to_s).min(a.saturating_add(lap));
            if b <= a {
                continue;
            }
            // Pieces of one track split at the date read: ink behind it, pencil ahead.
            let cuts: Vec<(i64, i64, bool)> = if now_s > a && now_s < b {
                vec![(a, now_s, true), (now_s, b, false)]
            } else {
                vec![(a, b, b <= now_s)]
            };
            for (a, b, flown) in cuts {
                let mut pts = vec![];
                for k in 0..per {
                    let t = a + (((b - a) as f64) * k as f64 / (per - 1) as f64) as i64;
                    let t = if k + 1 == per { b } else { t };
                    // Its last moment is the next piece's: where that one has no place here, this one's own end stands.
                    let own = || self.at_piece(i, t, eph).filter(|_| t == end);
                    if let Some(r) = place(t).or_else(own) {
                        pts.push(TrackPoint { t_s: t, r_m: r });
                    }
                }
                let recorded = pts.len() == per;
                if !recorded {
                    // A stretch the log has only words for: a straight join between where the craft was either side.
                    pts.clear();
                    let before = place(a - 1).or_else(|| place(a));
                    let after = place(b + 1).or_else(|| place(b));
                    if let (Some(x), Some(y)) = (before, after) {
                        pts.push(TrackPoint { t_s: a, r_m: x });
                        pts.push(TrackPoint { t_s: b, r_m: y });
                    }
                }
                if pts.is_empty() {
                    continue;
                }
                runs.push(TrackRun {
                    from_s: a,
                    to_s: b,
                    pen: if flown { "ink" } else { "pencil" }.into(),
                    recorded,
                    mark: p.mark,
                    points: pts,
                    words: if recorded {
                        self.at(a, eph).words
                    } else {
                        match &p.state {
                            State::Course {
                                course: Course::Planned { course },
                            } => format!(
                                "not recorded: {}",
                                course
                                    .as_str()
                                    .or(p.why.as_deref())
                                    .unwrap_or("the log has words only here")
                            ),
                            _ => "not recorded".into(),
                        }
                    },
                });
            }
        }
        let mut marks = vec![];
        for e in self.events_between(from_s, to_s) {
            let (kind, words) = match &e.what {
                What::Burn { dv_m_s, .. } => {
                    ("burn", format!("burn of {:.2} km/s", dv_m_s / 1000.0))
                }
                What::Flyby { body, .. } => ("flyby", format!("flew by {}", eph.name_of(body))),
                What::Split { into } => ("split", format!("split: {}", into.join(", "))),
                What::Join { with } => ("join", format!("joined {with}")),
                What::Entry => ("entry", "entered the air".into()),
                What::Landing => ("landing", "landed".into()),
                What::Launch => ("launch", "launched".into()),
                What::Stop(s) => (
                    "stop",
                    match &s.place_id {
                        Some(pl) => format!("{} at {pl}", s.kind),
                        None => s.kind.clone(),
                    },
                ),
            };
            marks.push(TrackMark {
                at_s: e.at_s,
                kind: kind.into(),
                r_m: place(e.at_s),
                words,
                mark: e.mark,
                dv_m_s: match &e.what {
                    What::Burn { dv_m_s, .. } => Some(*dv_m_s),
                    _ => None,
                },
            });
        }
        // Leaving a parking orbit and capture into one are burns (TV2), unless the log already records a burn then.
        for b in self.end_burns(eph) {
            if b.at_s >= from_s
                && b.at_s <= to_s
                && !marks
                    .iter()
                    .any(|m| m.at_s == b.at_s && matches!(m.kind.as_str(), "burn" | "capture"))
            {
                marks.push(b);
            }
        }
        // Turnover on a torch flight is a mark of its own.
        for p in &self.pieces {
            if let State::Course {
                course: Course::TwoBurns { burn_s, .. },
            } = &p.state
            {
                if let Some(end) = p.to_s {
                    let span = (end - p.from_s) as f64;
                    if *burn_s >= 0.5 * span - 1.0 {
                        let t = p.from_s + (end - p.from_s) / 2;
                        if t >= from_s && t <= to_s {
                            marks.push(TrackMark {
                                at_s: t,
                                kind: "turnover".into(),
                                r_m: place(t),
                                words: "turnover: the ship turns and brakes".into(),
                                mark: p.mark,
                                dv_m_s: None,
                            });
                        }
                    }
                }
            }
        }
        for (i, p) in self.pieces.iter().enumerate() {
            if let State::BetweenStars { leg } = &p.state {
                // One called off on the way has only the marks it reached.
                let until = self.pieces.get(i + 1).map_or(i64::MAX, |n| n.from_s);
                marks.extend(
                    star_marks(leg, p)
                        .into_iter()
                        .filter(|k| k.at_s >= from_s && k.at_s <= to_s.min(until)),
                );
            }
        }
        marks.order_by(|a, b| a.at_s.cmp(&b.at_s).then(a.kind.cmp(&b.kind)));
        let step = tick_step((to_s - from_s).max(1) as f64, 24.0);
        let mut ticks = vec![];
        let first = from_s.div_euclid(step) * step + step;
        let mut t = first;
        while t < to_s && ticks.len() < 400 {
            if self.piece_at(t).is_some_and(|(_, p)| travels(&p.state)) {
                if let Some(r) = place(t) {
                    ticks.push(TrackPoint { t_s: t, r_m: r });
                }
            }
            t += step;
        }
        let gaps = self
            .pieces
            .iter()
            .filter(|p| {
                matches!(
                    &p.state,
                    // A hop is known over its world's ground, and the track draws no ground.
                    State::Hop { .. }
                        | State::Course {
                            course: Course::Planned { .. }
                        }
                )
            })
            .map(|p| {
                let hop = matches!(&p.state, State::Hop { .. });
                (p.from_s.max(from_s), p.to_s.unwrap_or(to_s).min(to_s), hop)
            })
            .filter(|&(a, b, hop)| a < b && (hop || place(a + (b - a) / 2).is_none()))
            .map(|(a, b, _)| [a, b])
            .collect();
        if runs.iter().any(|r| !r.recorded) {
            notes.push("dashed joins are stretches the log has words for but no path".into());
        }
        Track {
            construct: self.construct.clone(),
            name: self.name.clone(),
            from_s,
            to_s,
            runs,
            marks,
            ticks,
            tick_s: step,
            gaps,
            notes,
        }
    }
}

/// An ephemeris that finds a body by its address, its name, or the last key
/// of an address written for another copy of the system
/// (`u:sol/sys:sun/body:earth` finds Earth wherever it is held), and a moon
/// the system does not hold at its planet (where it is drawn on a system's
/// scale; said in `stood_in`).
pub struct Lenient<'a> {
    pub inner: &'a dyn Ephemeris,
}

impl Lenient<'_> {
    fn keys(name: &str) -> Vec<&str> {
        name.split('/')
            .filter_map(|seg| seg.strip_prefix("body:"))
            .collect()
    }
    /// The name this ephemeris answers for `name`, and whether it is a host
    /// standing in for a body the system does not hold.
    pub fn resolve(&self, name: &str) -> Option<(String, bool)> {
        let keys = Self::keys(name);
        // A system's address (`u:sol/sys:sun`) is its star, whichever copy of the system wrote it, even where the
        // flight figures also know the star by that address: callers tell the star from a world by this name.
        if keys.is_empty()
            && name
                .rsplit('/')
                .next()
                .is_some_and(|l| l.starts_with("sys:"))
        {
            return Some(("star".into(), false));
        }
        if self.inner.mu_of(name).is_some() {
            return Some((name.to_string(), false));
        }
        for (n, k) in keys.iter().rev().enumerate() {
            if self.inner.mu_of(k).is_some() {
                return Some((k.to_string(), n > 0));
            }
        }
        None
    }
    /// Whether a craft at `name` is drawn at a host standing in for it.
    pub fn stood_in(&self, name: &str) -> bool {
        self.resolve(name).is_some_and(|(_, s)| s) && self.moon(name).is_none()
    }
}

impl Ephemeris for Lenient<'_> {
    fn body(&self, name: &str, t: Instant) -> Option<(V3, V3, f64)> {
        // A moon the system does not hold answers as its planet: an orbit round it sits at the planet.
        let (n, _) = self.resolve(name)?;
        self.inner.body(&n, t)
    }
    fn star_mu(&self) -> f64 {
        self.inner.star_mu()
    }
    fn radius_of(&self, name: &str) -> Option<f64> {
        if let Some(m) = self.moon(name) {
            return self.inner.radius_of(&m);
        }
        let (n, _) = self.resolve(name)?;
        self.inner.radius_of(&n)
    }
    fn dock(&self, to: &str, port: Option<&str>, t_s: i64) -> Option<crate::docks::Held> {
        self.inner.dock(to, port, t_s)
    }
    fn moon(&self, name: &str) -> Option<String> {
        match self.resolve(name) {
            Some((_, false)) => None,
            _ => self.inner.moon(name),
        }
    }
    fn moon_at(&self, address: &str, t: Instant) -> Option<(V3, V3, f64)> {
        self.inner.moon_at(address, t)
    }
    fn moon_round(&self, address: &str) -> Option<String> {
        self.inner.moon_round(address)
    }
    fn name_of(&self, name: &str) -> String {
        if let Some(m) = self.moon(name) {
            return self.inner.name_of(&m);
        }
        match self.resolve(name) {
            // A moon drawn at its planet keeps its own name in words.
            Some((n, false)) => self.inner.name_of(&n),
            _ => self.inner.name_of(name),
        }
    }
    fn system_name(&self, address: &str) -> String {
        self.inner.system_name(address)
    }
}

#[cfg(test)]
#[path = "flightplan_tests.rs"]
mod flightplan_tests;
