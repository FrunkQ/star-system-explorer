//! Planning trips that start or end at a moon (RM1): what each coast, burn
//! and spiral of [`crate::moons`] costs, and on which day it is flown.

use crate::burns::{self, Task};
use crate::courses::{
    arcs, end_burn, hohmann_time, offered, parking_speed, spiral_in, Arc, Ctx, Offer, Well, OFFERS,
};
use crate::hazards::Sample;
use crate::kepler::{self, add, cross, norm, scale, sub, V3};
use crate::moons::{at_way_out, lap, near_burn, near_path, NearEnd};
use crate::{Burn, Course, Endpoint, NavBody, NavSettings, NavSystem, Refused, G0};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::DAY;
use sse_core::time::Instant;

/// Places looked at round one lap of a moon before looking closer.
const LAP_STEPS: u32 = 16;
/// The best arcs of the grid tried for an offer before it is given up.
const TRIES: usize = 12;
/// How long a day for leaving is looked for between moons, in the time the
/// two take to come to the same place again: one whole turn, and some over.
const TURNS_WATCHED: f64 = 1.5;
/// Of one lap, or of this share of the flight, whichever is less: how far a
/// day is moved for the moon's sake.
const MOVED: f64 = 0.1;

fn second(t: f64) -> Option<Instant> {
    Instant::from_seconds_f64(m::round(t)).ok()
}

/// What one end costs on a day, and the speed to spare there: for a moon,
/// the speed the way out (or in) asks for against the moon's own.
fn end_cost(
    s: &NavSettings,
    sys: &NavSystem,
    b: Option<&NavBody>,
    v_inf: V3,
    t: f64,
    out: bool,
) -> Option<(f64, f64)> {
    let Some((b, x)) = b.and_then(|b| Some((b, sys.as_moon(b)?))) else {
        return Some((end_burn(s, b, norm(v_inf)), norm(v_inf)));
    };
    let planet = sys.planet_of(b);
    let (r, vm) = sys.round_planet(x, second(t)?)?;
    let (v, low) = at_way_out(planet.mu(), r, v_inf, out)?;
    let over = norm(sub(v, vm));
    (low > planet.radius_m).then(|| (end_burn(s, Some(b), over), over))
}

/// The coasts offered between planets where a moon is at either end: each of
/// the grid's best, on the day within a lap of the moon that costs least.
#[allow(clippy::too_many_arguments)]
pub(crate) fn settled(
    s: &NavSettings,
    sys: &NavSystem,
    (fb, tb): (Option<&NavBody>, Option<&NavBody>),
    grid: &[Arc],
    t0: f64,
    usable: f64,
    end: &dyn Fn(&Endpoint, f64) -> (V3, V3),
    (from, to): (&Endpoint, &Endpoint),
) -> Vec<Offer> {
    let mu = sys.mu();
    let exact = |td: f64, ta: f64| -> Option<Arc> {
        let (td, ta) = (m::round(td), m::round(ta));
        if td < t0 || ta <= td {
            return None;
        }
        let (ra, va) = end(from, td);
        let (rb, vb) = end(to, ta);
        let (v1, v2) = kepler::lambert(ra, rb, ta - td, mu)?;
        let (dep, _) = end_cost(s, sys, fb, sub(v1, va), td, true)?;
        let (arr, v_inf) = end_cost(s, sys, tb, sub(v2, vb), ta, false)?;
        Some(Arc {
            td,
            tof: ta - td,
            dep,
            arr,
            v_inf,
            r: ra,
            v: v1,
        })
    };
    // Half the stretch of days looked at, for an end.
    let half = |b: Option<&NavBody>, tof: f64| {
        b.and_then(|b| Some((sys.planet_of(b).mu(), sys.as_moon(b)?)))
            .map_or(0.0, |(mu, x)| (0.5 * lap(mu, x.a_m)).min(MOVED * tof))
    };
    let settle = |p: &Arc| -> Option<Arc> {
        let (hd, ha) = (half(fb, p.tof), half(tb, p.tof));
        // Never before the day asked for.
        let (td, ta) = (p.td.max(t0 + hd), p.td + p.tof);
        let mut best: Option<Arc> = None;
        let mut look = |td: f64, ta: f64| {
            if let Some(q) = exact(td, ta) {
                if best.is_none_or(|b| q.dep + q.arr < b.dep + b.arr) {
                    best = Some(q);
                }
            }
            best
        };
        let (nd, na) = (
            if hd > 0.0 { LAP_STEPS } else { 0 },
            if ha > 0.0 { LAP_STEPS } else { 0 },
        );
        let at = |k: u32, n: u32| {
            if n == 0 {
                0.0
            } else {
                2.0 * k as f64 / n as f64 - 1.0
            }
        };
        for i in 0..=nd {
            for j in 0..=na {
                look(td + hd * at(i, nd), ta + ha * at(j, na));
            }
        }
        let mut now = look(td, ta)?;
        let (mut sd, mut sa) = (hd / LAP_STEPS as f64, ha / LAP_STEPS as f64);
        while sd.max(sa) >= 1.0 {
            let (d, a) = (now.td, now.td + now.tof);
            for i in -1i32..=1 {
                for j in -1i32..=1 {
                    now = look(d + sd * i as f64, a + sa * j as f64)?;
                }
            }
            sd *= 0.5;
            sa *= 0.5;
        }
        Some(now)
    };
    let mut out: Vec<Offer> = vec![];
    for (score, need_budget, id, label) in OFFERS {
        let mut by: Vec<&Arc> = grid
            .iter()
            .filter(|p| !need_budget || p.dep + p.arr <= usable)
            .collect();
        by.order_by(|a, b| score(a).total_cmp(&score(b)));
        let found = by
            .into_iter()
            .take(TRIES)
            .filter_map(settle)
            .find(|p| !need_budget || p.dep + p.arr <= usable);
        if let Some(p) = found {
            if !out.iter().any(|(q, ..)| q.td == p.td && q.tof == p.tof) {
                out.push((p, id, label));
            }
        }
    }
    out
}

/// One end of a trip round a planet.
struct Stop<'a> {
    b: &'a NavBody,
    /// Its distance from the planet's middle, m: a moon's, or the parking orbit's.
    a_m: f64,
    moon: Option<&'a crate::moons::NavMoon>,
}

impl Stop<'_> {
    fn end(&self, sys: &NavSystem, t: f64) -> Option<NearEnd> {
        Some(match self.moon {
            None => NearEnd::Park,
            Some(x) => {
                let (r, v) = sys.round_planet(x, second(t)?)?;
                NearEnd::Moon(r, v)
            }
        })
    }
    fn moon_body(&self) -> Option<&NavBody> {
        self.moon.map(|_| self.b)
    }
}

/// Every way from one end to the other round one planet, and the ones that cannot be flown.
pub(crate) fn round_planet(
    c: &Ctx,
    t0: f64,
    planet: &NavBody,
) -> Result<(Vec<Course>, Vec<Refused>), String> {
    let (s, sys, req) = (c.s, c.sys, c.req);
    let (mut out, mut refused) = (vec![], vec![]);
    let (mu, low) = (planet.mu(), planet.radius_m * s.parking_radii);
    let g = sse_physics::in_force().constants().g;
    let stop = |e: &Endpoint| -> Option<Stop> {
        let Endpoint::Body(a) = e else { return None };
        let b = sys.body(a)?;
        let moon = sys.as_moon(b);
        Some(Stop {
            b,
            a_m: moon.map_or(low, |x| x.a_m),
            moon,
        })
    };
    let (Some(f), Some(t)) = (stop(&req.from), stop(c.to)) else {
        return Err("a trip round a planet goes between it and its moons".into());
    };
    if !(mu > 0.0 && low > 0.0) {
        return Err(format!("{}'s mass or size is not known", planet.name));
    }
    let th = hohmann_time(mu, f.a_m, t.a_m);
    let between = f.moon.is_some() && t.moon.is_some();
    // From a parking orbit the ship picks its own place on it, so any day is as good as the next.
    let (window, fractions) = if between {
        let (p, q) = (lap(mu, f.a_m), lap(mu, t.a_m));
        let again = if p == q { p } else { p * q / (p - q).abs() };
        (
            (req.window_days.max(0.0) * DAY).min(TURNS_WATCHED * again),
            s.tof_fractions,
        )
    } else {
        (0.0, [s.tof_fractions[0], 1.0])
    };
    let eval = |td: f64, tof: f64| -> Option<Arc> {
        let (a, b) = (f.end(sys, td)?, t.end(sys, td + tof)?);
        let p = near_path(mu, low, a, b, tof)?;
        let over = match b {
            NearEnd::Moon(_, vm) => norm(sub(p.v_end, vm)),
            NearEnd::Park => {
                let [out] = crate::sums::run("sse.planet.escape_velocity", &[mu / g, low]);
                let v = norm(p.v_end);
                m::sqrt((v * v - out * out).max(0.0))
            }
        };
        Some(Arc {
            td,
            tof,
            dep: near_burn(s, mu, low, a, f.moon_body(), p.v),
            arr: near_burn(s, mu, low, b, t.moon_body(), p.v_end),
            v_inf: over,
            r: p.r,
            v: p.v,
        })
    };
    // The planet's own way round the star is under every place on the path.
    let carried = |td: f64, tau: f64, r: V3, v: V3| {
        let (rp, vp) = sys.at(planet, td + tau);
        Sample {
            t: td + tau,
            tau,
            r: add(rp, r),
            v: add(vp, v),
        }
    };
    let times = |span: f64| {
        let n = s.samples.max(2);
        (0..n).map(move |k| span * k as f64 / (n - 1) as f64)
    };
    let grid = arcs(s, t0, window, th, fractions, &eval);
    let picks = offered(&grid, req.ship.usable_dv_m_s());
    if picks.is_empty() {
        refused.push(Refused {
            kind: "lambert".into(),
            why: format!("no coast round {} joins the two", planet.name),
        });
    }
    for (p, id, label) in &picks {
        let why = vec![format!(
            "coasts round {}: leaves after {:.1} days, {:.2} days in flight ({:.2} × the Hohmann time); {:.2} km/s to leave, {:.2} km/s to arrive",
            planet.name,
            (p.td - t0) / DAY,
            p.tof / DAY,
            p.tof / th,
            p.dep / 1000.0,
            p.arr / 1000.0
        )];
        let samples = times(p.tof)
            .map(|tau| {
                let (r, v) = kepler::propagate(p.r, p.v, mu, tau);
                carried(p.td, tau, r, v)
            })
            .collect();
        out.push(c.coast_course(id, label, p, samples, why));
    }

    // Steady burns, in a straight line from the planet's point of view.
    let a = req.ship.accel_m_s2();
    if req.ship.sustained && a > 0.0 {
        let near = f.a_m.min(t.a_m);
        let [pull] = crate::sums::run("sse.planet.surface_gravity", &[mu / g, near]);
        if a <= pull {
            refused.push(Refused {
                kind: "torch".into(),
                why: format!(
                    "its push of {a:.4} m/s² is weaker than {}'s own pull of {pull:.4} m/s² where it starts or ends, so it cannot fly a straight line: it coasts on an orbit or climbs in a spiral",
                    planet.name
                ),
            });
        } else {
            let (flown, not) = straight(c, t0, planet, (&f, &t), &carried)?;
            out.extend(flown);
            refused.extend(not);
        }
    }

    // A gentle drive's burns are most of the flight: it climbs in a spiral instead.
    let max_share = s.impulsive_burn_max;
    out.retain(|x| {
        let burning: f64 = x.burns.iter().map(|b| b.duration_s).sum();
        let flight = (x.arrive_s - x.depart_s).max(1.0);
        let short = x.kind != "lambert" || burning <= max_share * flight;
        if !short {
            refused.push(Refused {
                kind: x.id.clone(),
                why: format!(
                    "its burns take {:.1} days of a {:.1}-day flight, so they are not short kicks; flown as a slow spiral instead",
                    burning / DAY,
                    flight / DAY
                ),
            });
        }
        short
    });
    let moon_at = |x: &Stop, t: f64| match x.end(sys, t) {
        Some(NearEnd::Moon(r, v)) => Some((r, v)),
        _ => None,
    };
    // The plane it spirals in: the moon's own, the one it leaves where there are two.
    let plane = moon_at(&f, t0).or_else(|| moon_at(&t, t0));
    let Some((r, v)) = plane else {
        return Ok((out, refused));
    };
    let n = scale(cross(r, v), 1.0 / norm(cross(r, v)).max(1.0));
    let ex = scale(r, 1.0 / norm(r));
    let ey = cross(n, ex);
    let well = Well {
        mu,
        ra: f.a_m,
        rb: t.a_m,
        out_dv: parking_speed(s, f.moon_body()),
        in_dv: parking_speed(s, t.moon_body()),
        kicks: picks.first().map_or([0.0; 2], |(p, ..)| [p.dep, p.arr]),
        near: [&f.b.name, &t.b.name],
        from: &|t| moon_at(&f, t),
        to: &|x| moon_at(&t, x),
        lon: &|r| m::atan2(kepler::dot(r, ey), kepler::dot(r, ex)),
        place: &|r, ang, sp| {
            let (c, s) = (m::cos(ang), m::sin(ang));
            (
                add(scale(ex, r * c), scale(ey, r * s)),
                add(scale(ex, -sp * s), scale(ey, sp * c)),
            )
        },
        carried: &|t| sys.at(planet, t),
    };
    if let Some(x) = spiral_in(c, &well, t0, window, max_share) {
        out.push(x);
    }
    Ok((out, refused))
}

/// A torch flight between two places round one planet, for each share of the fuel tried.
fn straight(
    c: &Ctx,
    t0: f64,
    planet: &NavBody,
    (f, t): (&Stop, &Stop),
    carried: &dyn Fn(f64, f64, V3, V3) -> Sample,
) -> Result<(Vec<Course>, Vec<Refused>), String> {
    let (s, sys, req) = (c.s, c.sys, c.req);
    let a = req.ship.accel_m_s2();
    let ends = end_burn(s, Some(f.b), 0.0) + end_burn(s, Some(t.b), 0.0);
    let task = |x: f64| -> Task {
        let at = |e: &Stop, t: f64| match e.end(sys, t) {
            Some(NearEnd::Moon(r, v)) => Some((r, v)),
            _ => None,
        };
        let (from, to) = (at(f, t0), at(t, t0 + x));
        // A parking orbit is left, or reached, on the side that faces the moon.
        let facing = |r: V3, a: f64| (scale(r, a / norm(r).max(1.0)), [0.0; 3]);
        let (ra, va) = from
            .or_else(|| to.map(|(r, _)| facing(r, f.a_m)))
            .unwrap_or_default();
        let (rb, vb) = to
            .or_else(|| from.map(|(r, _)| facing(r, t.a_m)))
            .unwrap_or_default();
        Task {
            miss: sub(sub(rb, ra), scale(va, x)),
            speed_change: sub(vb, va),
        }
    };
    let start = |x: f64| -> (V3, V3) {
        match (f.end(sys, t0), t.end(sys, t0 + x)) {
            (Some(NearEnd::Moon(r, v)), _) => (r, v),
            (_, Some(NearEnd::Moon(r, _))) => (scale(r, f.a_m / norm(r).max(1.0)), [0.0; 3]),
            _ => ([0.0; 3], [0.0; 3]),
        }
    };
    let (mut out, mut refused) = (vec![], vec![]);
    let mut last_dv = -1.0;
    for &frac in &s.torch_fractions {
        let id = format!("torch-{:.0}", frac * 100.0);
        let budget = req.ship.usable_dv_m_s() * frac - ends;
        let Some(b) = burns::soonest(task, a, budget)? else {
            refused.push(Refused {
                kind: id,
                why: format!(
                    "the burns and the escape and capture take more than {:.0}% of the fuel",
                    frac * 100.0
                ),
            });
            continue;
        };
        let [dv1, dv2] = b.dv_m_s();
        let dv = dv1 + dv2 + ends;
        if (dv - last_dv).abs() < 1e-6 * dv.max(1.0) {
            continue;
        }
        last_dv = dv;
        let (r0, v0) = start(b.span_s);
        let n = s.samples.max(2);
        let mut samples = vec![];
        let mut lowest = f64::INFINITY;
        for k in 0..n {
            let tau = b.span_s * k as f64 / (n - 1) as f64;
            let (way, v) = b.at(v0, tau)?;
            let r = add(r0, way);
            lowest = lowest.min(norm(r));
            samples.push(carried(t0, tau, r, v));
        }
        if lowest < planet.radius_m {
            refused.push(Refused {
                kind: id,
                why: format!("the straight way goes through {}", planet.name),
            });
            continue;
        }
        let coast = b.span_s - 2.0 * b.burn_s;
        let cruise = burns::cruise_m_s(&b, v0) / 1000.0;
        let burn = |at_s, dv_m_s, duration_s, what: String| Burn {
            at_s,
            dv_m_s,
            duration_s,
            what,
        };
        let mut burns = vec![burn(0.0, dv1 + 0.5 * ends, b.burn_s, "accelerate".into())];
        if coast > 1.0 {
            burns.push(burn(
                b.burn_s,
                0.0,
                coast,
                format!("coast at {cruise:.1} km/s"),
            ));
        }
        burns.push(burn(
            b.span_s - b.burn_s,
            dv2 + 0.5 * ends,
            b.burn_s,
            "turn over and brake".into(),
        ));
        let label = if coast > 1.0 {
            format!("Torch: cruise at {cruise:.1} km/s")
        } else {
            "Torch: burn all the way, turn over at midpoint".into()
        };
        let why = vec![format!(
            "two burns of {:.1} hours each at up to {:.2} g, and {:.2} km/s to leave and enter parking orbits",
            b.burn_s / 3600.0,
            b.hardest() / G0,
            ends / 1000.0
        )];
        out.push(c.course(
            &id,
            "torch",
            &label,
            t0,
            t0 + b.span_s,
            dv,
            b.hardest() / G0,
            burns,
            samples,
            why,
            true,
        ));
    }
    Ok((out, refused))
}
