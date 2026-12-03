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
use crate::flightlog::{Course, Ephemeris, FlightLog, Mark, OrbitElements, Piece, State, What};
use crate::kepler::{add, cross, dot, lambert, norm, scale, sub, V3};
use serde::Serialize;
use sse_core::math as m;
use sse_core::time::Instant;

const DAY_S: f64 = sse_core::sheet::DAY;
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
            let Some((rb, vb, mu)) = eph.body(around, t) else {
                return done(None, None, to, "coasting");
            };
            let (r, v) = elements.state(mu, (t_s - elements.epoch_s) as f64);
            let off = lerp(*from_off_m, *to_off_m, f);
            let dv = if span > 0.0 {
                scale(sub(*to_off_m, *from_off_m), 1.0 / span)
            } else {
                [0.0; 3]
            };
            done(
                Some(add(add(rb, r), off)),
                Some(add(add(vb, v), dv)),
                to,
                "coasting",
            )
        }
        Course::Torch {
            from_m,
            to_m,
            accel_m_s2,
            burn_s,
            to,
        } => {
            let (s, v) = torch_profile(norm(sub(*to_m, *from_m)), *accel_m_s2, *burn_s, span, f);
            let u = unit(sub(*to_m, *from_m));
            let how = if f * span < *burn_s {
                "under thrust"
            } else if f * span > span - burn_s {
                "braking"
            } else {
                "coasting"
            };
            done(Some(add(*from_m, scale(u, s))), Some(scale(u, v)), to, how)
        }
        Course::Spiral {
            from_m,
            to_m,
            sweep_deg,
            to,
        } => {
            let (r, v) = spiral_at(*from_m, *to_m, *sweep_deg, eph.star_mu(), span, f);
            done(Some(r), Some(v), to, "spiralling under low thrust")
        }
        _ => done(None, None, &None, "travelling"),
    }
}

/// Distance along and speed on a torch flight at share `f` of `span`.
fn torch_profile(d: f64, a: f64, burn: f64, span: f64, f: f64) -> (f64, f64) {
    let t = f * span;
    if a.is_nan() || a <= 0.0 || span <= 0.0 {
        return (d * f, 0.0);
    }
    let top = a * burn;
    if t <= burn {
        (0.5 * a * t * t, a * t)
    } else if t <= span - burn {
        (0.5 * a * burn * burn + top * (t - burn), top)
    } else {
        let left = span - t;
        (d - 0.5 * a * left * left, a * left)
    }
}

/// A steady burn, coast and steady brake across `d` metres in `span`
/// seconds at `a` m/s² (accel, burn seconds). When `a` cannot cross in time,
/// or is not known, the flight is taken as burning to the midpoint and
/// braking from it at the acceleration that just makes it.
pub fn torch_shape(d: f64, span: f64, a: Option<f64>) -> (f64, f64) {
    let least = 4.0 * d / (span * span);
    match a {
        Some(a) if a > least => {
            // d = a b (T − b): the burn b that crosses d in T.
            let b = 0.5 * (span - m::sqrt(span * span - 4.0 * d / a));
            (a, b)
        }
        _ => (least, 0.5 * span),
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
fn coast(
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

/// What a planned leg (a voyage leg as Voyages writes it: `from`, `to`,
/// `course`, `wait_days`) becomes when solved: the wait in a parking orbit
/// round the world it leaves (the planner's own parking rule, `parking_radii`
/// body radii), then the flight, with the numbers that place it kept.
pub fn solve_leg(
    leg: &serde_json::Value,
    p: &Piece,
    eph: &dyn Ephemeris,
    parking_radii: Option<f64>,
    accel_m_s2: Option<f64>,
) -> Result<Vec<Piece>, String> {
    let from = leg["from"]
        .as_str()
        .ok_or("the leg names no place it leaves")?;
    let to = leg["to"]
        .as_str()
        .ok_or("the leg names no place it goes to")?;
    let end = p.to_s.ok_or("a planned leg needs its end date")?;
    let kind = leg["course"].as_str().unwrap_or("lambert");
    let wait = leg["wait_days"].as_f64().unwrap_or(0.0).max(0.0);
    let depart = (p.from_s + m::round(wait * DAY_S) as i64).min(end);
    let (t0, t1) = (Instant::seconds(depart), Instant::seconds(end));
    let (r1, v1b, _) = eph
        .body(from, t0)
        .ok_or_else(|| format!("{from} is not in this system"))?;
    let (r2, _, _) = eph
        .body(to, t1)
        .ok_or_else(|| format!("{to} is not in this system"))?;
    let mu = eph.star_mu();
    let tof = (end - depart) as f64;
    let mut out = vec![];
    let piece = |from_s: i64, to_s: i64, state: State, why: Option<String>| Piece {
        from_s,
        to_s: Some(to_s),
        state,
        mark: p.mark,
        src: p.src.clone(),
        why: why.or_else(|| p.why.clone()),
        writer: p.writer.clone(),
    };
    if depart > p.from_s {
        let parking_radii =
            parking_radii.ok_or("the stack gives no parking rule (base-nav parking_radii)")?;
        let radius = eph
            .radius_of(from)
            .ok_or_else(|| format!("{from}'s size is not known, so its parking orbit is not"))?;
        out.push(piece(
            p.from_s,
            depart,
            State::Orbit {
                around: from.to_string(),
                elements: OrbitElements {
                    a_m: radius * parking_radii,
                    e: 0.0,
                    i_deg: 0.0,
                    node_deg: 0.0,
                    peri_deg: None,
                    m0_deg: None,
                    varpi_deg: None,
                    mean_longitude_deg: None,
                    epoch_s: p.from_s,
                },
            },
            Some(format!(
                "waiting {} days for the window, parked {parking_radii} radii out (the planner's parking rule)",
                m::round(wait)
            )),
        ));
    }
    if tof <= 0.0 {
        return Ok(out);
    }
    let to_s = Some(to.to_string());
    let course = match kind {
        "torch" => {
            let d = norm(sub(r2, r1));
            let (a, b) = torch_shape(d, tof, accel_m_s2);
            Course::Torch {
                from_m: r1,
                to_m: r2,
                accel_m_s2: a,
                burn_s: b,
                to: to_s,
            }
        }
        "spiral" => Course::Spiral {
            from_m: r1,
            to_m: r2,
            sweep_deg: spiral_sweep(r1, r2, mu, tof),
            to: to_s,
        },
        _ => {
            let normal = cross(r1, v1b);
            let normal = if norm(normal) > 0.0 {
                normal
            } else {
                [0.0, 0.0, 1.0]
            };
            let (el, a, b) = coast(r1, normal, r2, tof, mu, depart)
                .ok_or_else(|| format!("no coast from {from} meets {to} in time"))?;
            Course::Coast {
                around: "star".into(),
                elements: el,
                to: to_s,
                from_off_m: a,
                to_off_m: b,
            }
        }
    };
    let flight = piece(depart, end, State::Course { course }, None);
    // Ends meet (design section 6), checked in metres.
    let probe = FlightLog {
        construct: String::new(),
        name: String::new(),
        about: String::new(),
        pieces: vec![flight.clone()],
        events: vec![],
    };
    for (t, want, what) in [(depart, r1, from), (end, r2, to)] {
        let got = probe
            .at(t, eph)
            .r_m
            .ok_or("the solved leg gives no place")?;
        let gap = norm(sub(got, want));
        if gap.is_nan() || gap > ENDS_MEET_M {
            return Err(format!("the solved leg misses {what} by {:.0} m", gap));
        }
    }
    out.push(flight);
    Ok(out)
}

/// Between the stars: the share of the distance flown at `t_s`, from the
/// relativistic closed form the voyage planner prices the leg with (steady
/// proper acceleration to the peak speed, an optional coast, the same
/// braking). A jump gives none: the pack's rule says it has no place.
pub(crate) fn star_progress(leg: &serde_json::Value, p: &Piece, t_s: i64) -> Option<f64> {
    if leg["means"].as_str() == Some("jump") {
        return None;
    }
    let span = match p.to_s {
        Some(e) => (e - p.from_s) as f64,
        None => leg["home_days"].as_f64()? * DAY_S,
    };
    let beta = leg["peak_beta"].as_f64()?;
    let d = leg["distance_pc"].as_f64()? * PC_M;
    if !(span > 0.0 && beta > 0.0 && beta < 1.0 && d > 0.0) {
        return None;
    }
    let t = ((t_s - p.from_s) as f64).clamp(0.0, span);
    // The speed of light in force (the physics door), so an edited sheet reaches the flight.
    let c = sse_physics::in_force().constants().c;
    let w = m::atanh(beta);
    let (ch, sh) = (m::cosh(w), m::sinh(w));
    let coasting = leg["coast"].as_bool().unwrap_or(false);
    // Proper acceleration: from the span alone with no coast, else the one that fits both the distance and the span.
    let mut a = 2.0 * c * sh / span;
    if coasting {
        let fit = c * c * 2.0 * (1.0 / ch - 1.0) / (d - beta * c * span);
        if fit.is_finite() && fit > 0.0 {
            a = fit;
        }
    }
    let ta = (c / a * sh).min(0.5 * span);
    let x = |t: f64| c * c / a * (m::sqrt(1.0 + (a * t / c) * (a * t / c)) - 1.0);
    let whole = 2.0 * x(ta) + beta * c * (span - 2.0 * ta);
    let at = if t <= ta {
        x(t)
    } else if t <= span - ta {
        x(ta) + beta * c * (t - ta)
    } else {
        whole - x(span - t)
    };
    Some((at / whole).clamp(0.0, 1.0))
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
                    let end = eph.body(to, Instant::seconds(*arrive_s));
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
    fn voyages(&self) -> Vec<(usize, usize)> {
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
    pub fn track_span(&self, now_s: i64) -> Option<(i64, i64)> {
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
        let end_of = |i: usize| {
            self.pieces[i]
                .to_s
                .or_else(|| self.pieces.get(i + 1).map(|p| p.from_s))
                .unwrap_or(self.pieces[i].from_s)
        };
        Some((self.pieces[first.0].from_s, end_of(last.1)))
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
            let end = p
                .to_s
                .or_else(|| self.pieces.get(i + 1).map(|q| q.from_s))
                .unwrap_or(p.from_s);
            let (a, b) = (p.from_s.max(from_s), end.min(to_s));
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
                    if let Some(r) = place(t) {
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
            });
        }
        // Leaving a parking orbit for a flight is a burn, marked where the ship was in that orbit, unless the log
        // already records a burn then.
        for (i, p) in self.pieces.iter().enumerate().skip(1) {
            let t = p.from_s;
            if !travels(&p.state)
                || t < from_s
                || t > to_s
                || marks.iter().any(|m| m.at_s == t && m.kind == "burn")
            {
                continue;
            }
            if let State::Orbit { around, .. } = &self.pieces[i - 1].state {
                if !travels(&self.pieces[i - 1].state) {
                    marks.push(TrackMark {
                        at_s: t,
                        kind: "burn".into(),
                        r_m: place(t - 1),
                        words: format!("leaves its parking orbit round {}", eph.name_of(around)),
                        mark: p.mark,
                    });
                }
            }
        }
        // Turnover on a torch flight is a mark of its own.
        for p in &self.pieces {
            if let State::Course {
                course: Course::Torch { burn_s, .. },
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
                            });
                        }
                    }
                }
            }
        }
        marks.sort_by(|a, b| a.at_s.cmp(&b.at_s).then(a.kind.cmp(&b.kind)));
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
    /// Whether `name` is drawn at a host standing in for it.
    pub fn stood_in(&self, name: &str) -> bool {
        self.resolve(name).is_some_and(|(_, s)| s)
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
        let (n, _) = self.resolve(name)?;
        self.inner.radius_of(&n)
    }
    fn name_of(&self, name: &str) -> String {
        match self.resolve(name) {
            // A moon drawn at its planet keeps its own name in words.
            Some((n, false)) => self.inner.name_of(&n),
            _ => name.to_string(),
        }
    }
}

#[cfg(test)]
#[path = "flightplan_tests.rs"]
mod flightplan_tests;
