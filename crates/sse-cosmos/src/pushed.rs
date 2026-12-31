//! Dated pushes on a star's path through its galaxy (stellar engines).
//!
//! A star's own orbit is closed form (`stars::Orbit`). A push is a dated
//! acceleration, from anything: an engine is one source, nothing here knows
//! of engines. From the first push on, what is stepped is the *difference*
//! from the undisturbed orbit, in the galaxy's own pull (Encke's
//! method, 1852), so
//!
//! - a star with no push is exactly where it always was, and costs one test;
//! - a metre's change is kept, though the star is kiloparsecs out;
//! - after the push ends the star keeps the path it was given.
//!
//! The steps lie on a grid fixed by the pushes alone, and each is worked out
//! once and kept, so any date asked in any order gives the same place.
//! The pull is the block `sse.galaxy.pull`.

use crate::stars::Orbit;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sheet::PC;
use std::sync::{Arc, Mutex};

/// A step of the path, Myr: a hundredth of the shortest swing of a star near
/// the Sun is about this long.
const STEP_MYR: f64 = 0.5;
/// Steps kept at most (50 Gyr): past it a star keeps its last difference.
const MOST_STEPS: usize = 100_000;
pub(crate) const MYR_S: f64 = 1e6 * sse_core::sheet::YR_JULIAN;
/// m/s² in pc/Myr².
const ACC: f64 = MYR_S * MYR_S / PC;

/// One dated push: how hard at each date, straight between the dates and
/// nothing outside them, along a direction held in the star's own frame.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Push {
    /// Toward the galaxy's centre, along its turning, and north. A unit
    /// vector is made of it; all zero pushes nowhere.
    pub aim: [f64; 3],
    /// (date, seconds on the galaxy's own line; push, m/s²), in date order.
    pub rows: Vec<(f64, f64)>,
}

impl Push {
    fn at(&self, t: f64) -> f64 {
        let r = &self.rows;
        let i = r.partition_point(|x| x.0 <= t);
        if i == 0 {
            return 0.0;
        }
        let a = r[i - 1];
        match r.get(i) {
            Some(b) => a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0),
            None if t == a.0 => a.1,
            None => 0.0,
        }
    }
    // plumbing: a direction to length one.
    fn unit(&self) -> [f64; 3] {
        let n = m::sqrt(dot(self.aim, self.aim));
        if n > 0.0 {
            self.aim.map(|x| x / n)
        } else {
            [0.0; 3]
        }
    }
}

/// The difference from the undisturbed path at a date: place (pc) and speed
/// (pc/Myr).
#[derive(Clone, Copy, Debug)]
struct Row {
    t: f64,
    d: [f64; 3],
    v: [f64; 3],
}

/// A star's pushes and the path they give it, kept as it is worked out.
#[derive(Debug)]
pub struct Pushed {
    /// Their dates in Myr, as the orbit counts.
    pushes: Vec<Push>,
    aims: Vec<[f64; 3]>,
    pull: Pull,
    /// Dates a step must land on, in order: where a push starts, ends or
    /// changes its slope.
    edges: Vec<f64>,
    rows: Mutex<Vec<Row>>,
}

/// Two are the same when their pushes are: the path follows from them.
impl PartialEq for Pushed {
    fn eq(&self, o: &Self) -> bool {
        self.pushes == o.pushes
    }
}

#[derive(Debug)]
struct Pull {
    law: sse_physics::Law,
    /// Circular speed (m/s) at the home radius (m), its slope, and the rate
    /// of bobbing (1/s).
    v: f64,
    home: f64,
    slope: f64,
    nu: f64,
}

impl Pull {
    /// The pull whose nearly round orbits swing as this one does.
    // plumbing: reads the orbit's own rates back as the pull that gives them (k² = 2 w² (1 + s)).
    fn of(o: &Orbit) -> Result<Self, String> {
        let turn = 2.0 * o.omega * o.omega;
        let s = if turn > 0.0 {
            o.kappa * o.kappa / turn - 1.0
        } else {
            f64::INFINITY
        };
        // A halo star turns slower than a circular orbit does, so its rates
        // say nothing of the slope: its own orbit was drawn in a flat curve.
        let (v, slope) = if s <= 1.0 {
            (o.omega * o.r_guide_pc, s)
        } else {
            (o.kappa * o.r_guide_pc / m::sqrt(2.0), 0.0)
        };
        Ok(Pull {
            law: sse_physics::law("sse.galaxy.pull")?,
            v: v.abs() * PC / MYR_S,
            home: o.r_guide_pc * PC,
            slope,
            nu: o.nu / MYR_S,
        })
    }
    /// pc/Myr², at a place in pc.
    // plumbing: hands a place to the pull's block and turns its answer into x, y and z.
    fn at(&self, p: [f64; 3]) -> [f64; 3] {
        let mut out = [0.0; 2];
        let r = m::hypot(p[0], p[1]);
        self.law
            .run_into(
                &[r * PC, p[2] * PC, self.v, self.home, self.slope, self.nu],
                &mut out,
            )
            .unwrap_or_else(|e| panic!("{e}"));
        let k = MYR_S * MYR_S;
        [-out[0] * k * p[0], -out[0] * k * p[1], -out[1] * k * p[2]]
    }
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn add(a: [f64; 3], b: [f64; 3], k: f64) -> [f64; 3] {
    [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]
}

/// A direction in a star's frame (toward the centre, along the turning,
/// north) as x, y, z at the place `p`.
// plumbing: turns a direction from the star's frame to the galaxy's.
pub fn to_galaxy(p: [f64; 3], aim: [f64; 3]) -> [f64; 3] {
    let r = m::hypot(p[0], p[1]);
    let (c, s) = if r > 0.0 {
        (p[0] / r, p[1] / r)
    } else {
        (1.0, 0.0)
    };
    [-c * aim[0] - s * aim[1], -s * aim[0] + c * aim[1], aim[2]]
}

impl Pushed {
    /// The pushes on a star whose undisturbed path is `o`; none when they
    /// push nothing. An error says which push cannot be read.
    pub fn new(o: &Orbit, pushes: &[Push]) -> Result<Option<Arc<Self>>, String> {
        for p in pushes {
            let ok = p.rows.windows(2).all(|w| w[0].0 < w[1].0)
                && p.rows.iter().all(|r| r.0.is_finite() && r.1.is_finite())
                && p.aim.iter().all(|x| x.is_finite());
            if !ok {
                return Err("a push's dates must rise, and its figures be numbers".into());
            }
        }
        let pushes: Vec<Push> = pushes
            .iter()
            .filter(|p| p.rows.len() > 1 && p.rows.iter().any(|r| r.1 != 0.0) && p.aim != [0.0; 3])
            .map(|p| Push {
                aim: p.aim,
                rows: p.rows.iter().map(|r| (r.0 / MYR_S, r.1)).collect(),
            })
            .collect();
        let mut edges: Vec<f64> = pushes
            .iter()
            .flat_map(|p| p.rows.iter().map(|r| r.0))
            .collect();
        edges.order_by(f64::total_cmp);
        edges.dedup();
        let Some(&t) = edges.first() else {
            return Ok(None);
        };
        Ok(Some(Arc::new(Pushed {
            aims: pushes.iter().map(Push::unit).collect(),
            pushes,
            pull: Pull::of(o)?,
            edges,
            rows: Mutex::new(vec![Row {
                t,
                d: [0.0; 3],
                v: [0.0; 3],
            }]),
        })))
    }

    pub fn pushes(&self) -> &[Push] {
        &self.pushes
    }

    /// What changes the difference's speed at a date: the pull there less
    /// the pull on the undisturbed star, and the pushes.
    fn change(&self, o: &Orbit, t: f64, d: [f64; 3], late: bool) -> [f64; 3] {
        let p0 = o.free_xyz(t);
        let p = add(p0, d, 1.0);
        let mut a = add(self.pull.at(p), self.pull.at(p0), -1.0);
        for (push, aim) in self.pushes.iter().zip(&self.aims) {
            // A push that starts or stops at `t` counts on its own side.
            let (from, to) = (push.rows[0].0, push.rows[push.rows.len() - 1].0);
            if (late && t == from) || (!late && t == to) {
                continue;
            }
            let k = push.at(t) * ACC;
            if k != 0.0 {
                a = add(a, to_galaxy(p, *aim), k);
            }
        }
        a
    }

    /// The end of the step from `t`: one step on, or the next edge.
    fn next(&self, t: f64) -> f64 {
        let i = self.edges.partition_point(|e| *e <= t);
        let base = self.edges[i.saturating_sub(1)];
        let k = m::floor((t - base) / STEP_MYR + 1e-9) + 1.0;
        let on = base + k * STEP_MYR;
        match self.edges.get(i) {
            Some(e) if on + 1e-6 * STEP_MYR >= *e => *e,
            _ => on,
        }
    }

    /// The difference at a date, stepping on to it if nobody has yet.
    // plumbing: steps the difference by kick, drift and kick, and reads between two kept steps; the pull is a block.
    pub(crate) fn off(&self, o: &Orbit, t: f64) -> ([f64; 3], [f64; 3]) {
        if t <= self.edges[0] {
            return ([0.0; 3], [0.0; 3]);
        }
        let mut rows = self.rows.lock().expect("path lock");
        while rows[rows.len() - 1].t < t && rows.len() <= MOST_STEPS {
            let a = rows[rows.len() - 1];
            let end = self.next(a.t);
            let h = end - a.t;
            let half = add(a.v, self.change(o, a.t, a.d, false), 0.5 * h);
            let d = add(a.d, half, h);
            let v = add(half, self.change(o, end, d, true), 0.5 * h);
            rows.push(Row { t: end, d, v });
        }
        let i = rows.partition_point(|r| r.t < t);
        let Some(b) = rows.get(i).copied() else {
            let last = rows[rows.len() - 1];
            return (last.d, [0.0; 3]);
        };
        let a = rows[i - 1];
        drop(rows);
        // The cubic through both ends with both ends' speeds.
        let h = b.t - a.t;
        let u = (t - a.t) / h;
        let (u2, u3) = (u * u, u * u * u);
        let mut d = [0.0; 3];
        let mut v = [0.0; 3];
        for k in 0..3 {
            let jump = a.d[k] - b.d[k];
            d[k] = a.d[k]
                + (3.0 * u2 - 2.0 * u3) * (b.d[k] - a.d[k])
                + (u3 - 2.0 * u2 + u) * h * a.v[k]
                + (u3 - u2) * h * b.v[k];
            v[k] = (6.0 * u2 - 6.0 * u) * jump / h
                + (3.0 * u2 - 4.0 * u + 1.0) * a.v[k]
                + (3.0 * u2 - 2.0 * u) * b.v[k];
        }
        (d, v)
    }

    pub(crate) fn place(&self, o: &Orbit, t: f64) -> [f64; 3] {
        add(o.free_xyz(t), self.off(o, t).0, 1.0)
    }
    pub(crate) fn moving(&self, o: &Orbit, t: f64) -> [f64; 3] {
        add(o.free_velocity(t), self.off(o, t).1, 1.0)
    }
}
