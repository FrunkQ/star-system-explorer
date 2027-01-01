//! TS1: seas and lakes that are landforms (a methane sea on Titan, a tar sea
//! on a carbon world) stand level. A pool is a round regime landform whose
//! cover is a liquid. It fills to the lowest ground round it, where it would
//! run out, so its whole surface is at one height; its bed is held under that
//! height, its banks over it, and the shore between is drawn by the ground
//! itself. Pools whose shores can meet are one body at one height.
//!
//! A sea of the plate or climate chain (an ocean at the datum, a lake in a
//! worn basin) is not one of these: those already have their level.

use super::{Atlas, COVERS};
use crate::profiles;
use crate::regimes::Landform;
use sse_core::math as m;
use sse_core::sphere;

/// One pool, as the ground under and round it reads it.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) struct Pool {
    pub dir: [f64; 3],
    half_km: f64,
    depth_m: f64,
    /// Where its surface stands, m from the datum, to a whole decimetre as
    /// tiles say heights.
    pub level_m: f64,
    /// The most it moves the ground, m.
    moves_m: f64,
    /// Pools that touch share one number (the first of them).
    body: u32,
    cover: u8,
    /// Whether it shapes the ground: not where a real world's map already
    /// holds its basin.
    shapes: bool,
    pub reach_cos: f64,
    /// How far its banks go, an angle.
    reach: f64,
}

impl Pool {
    /// Whether it reaches an area `half` (an angle) round a place.
    pub(crate) fn near(&self, centre: [f64; 3], half: f64) -> bool {
        sphere::angle(self.dir, centre) <= half + self.reach
    }
}

/// Places asked round a pool for the lowest ground on its rim.
const ROUND: u32 = 48;

/// The liquid a landform is a pool of, if it is one.
pub(crate) fn liquid_of(l: &Landform) -> Option<u8> {
    let c = COVERS.iter().position(|x| Some(*x) == l.cover.as_deref())?;
    (l.axis.is_none() && matches!(COVERS[c], "water" | "magma" | "hydrocarbon")).then_some(c as u8)
}

/// A place `x` half widths from a pool's middle, along `turn` of its rim.
// plumbing: a point on a circle round a place
fn round_at(dir: [f64; 3], ang: f64, turn: f64) -> [f64; 3] {
    let up = if dir[2].abs() < 0.9 {
        [0.0, 0.0, 1.0]
    } else {
        [1.0, 0.0, 0.0]
    };
    let e = sphere::unit(sphere::cross(up, dir));
    let n = sphere::cross(dir, e);
    let (c, s) = (m::cos(ang), m::sin(ang));
    let (a, b) = (s * m::cos(m::TAU * turn), s * m::sin(m::TAU * turn));
    [
        c * dir[0] + a * e[0] + b * n[0],
        c * dir[1] + a * e[1] + b * n[1],
        c * dir[2] + a * e[2] + b * n[2],
    ]
}

/// The pools among a regime's landforms, each at its level on this ground.
pub(crate) fn pools(a: &Atlas, landforms: &[Landform]) -> Vec<Pool> {
    let rk = a.radius_m / 1000.0;
    let mut out: Vec<Pool> = landforms
        .iter()
        .filter_map(|l| {
            Some(Pool {
                dir: l.dir,
                half_km: 0.5 * l.width_km.max(1e-9),
                depth_m: l.height_m.abs(),
                level_m: 0.0,
                moves_m: 0.0,
                body: 0,
                cover: liquid_of(l)?,
                shapes: a.fills_at(l.width_km.max(l.size_km), l.dir),
                reach_cos: crate::regimes::landform_reach_cos(l, rk),
                reach: profiles::POOL_REACH * 0.5 * l.width_km.max(1e-9) / rk,
            })
        })
        .collect();
    for i in 0..out.len() {
        out[i].body = i as u32;
        for j in 0..i {
            let near = profiles::POOL_REACH * (out[i].half_km + out[j].half_km);
            if sphere::angle(out[i].dir, out[j].dir) * rk < near && out[i].body != out[j].body {
                let (x, y) = (out[i].body, out[j].body);
                for p in out[..=i].iter_mut().filter(|p| p.body == x || p.body == y) {
                    p.body = x.min(y);
                }
            }
        }
    }
    // The lowest ground on each body's rim, and how far its ground ranges.
    // The ground is the broad land a pool of its size lies in, so a level
    // never depends on how closely anyone looks.
    let mut low = vec![f64::MAX; out.len()];
    let mut span = vec![[f64::MAX, f64::MIN]; out.len()];
    for p in &out {
        for ring in [0.0, 0.5, profiles::POOL_SHORE, profiles::POOL_REACH] {
            for k in 0..ROUND {
                let d = round_at(p.dir, ring * p.half_km / rk, k as f64 / ROUND as f64);
                let h = a.flood_ground(d, 2.0 * p.half_km);
                let s = &mut span[p.body as usize];
                *s = [s[0].min(h), s[1].max(h)];
                let inside = |q: &Pool| {
                    q.body == p.body
                        && q != p
                        && sphere::angle(q.dir, d) * rk < profiles::POOL_SHORE * q.half_km
                };
                if ring == profiles::POOL_SHORE && !out.iter().any(inside) {
                    low[p.body as usize] = low[p.body as usize].min(h);
                }
            }
        }
    }
    let fine = a.fine_relief_m();
    for p in &mut out {
        let b = p.body as usize;
        // A rim wholly inside its neighbours' has no way out of its own.
        let l = if low[b] < f64::MAX {
            low[b]
        } else {
            span[b][0]
        };
        p.level_m = m::round(l * 10.0) / 10.0;
        p.moves_m = (span[b][1] - l).max(l - span[b][0]) + p.depth_m + fine;
    }
    out
}

/// The body of liquid whose bank or bed a place lies on: how many half
/// widths out, how far its bowl lies under or over its level, and a pool of it.
fn body_at<'p>(
    near: impl Iterator<Item = &'p Pool>,
    d: [f64; 3],
    rk: f64,
) -> Option<(f64, f64, &'p Pool)> {
    let mut at: Option<(f64, f64, &Pool)> = None;
    for p in near {
        let r = sphere::angle(p.dir, d) * rk / p.half_km;
        if r >= profiles::POOL_REACH {
            continue;
        }
        let b = profiles::bowl(r, p.depth_m);
        at = Some(match at {
            Some((r0, b0, q)) => (r0.min(r), b0.min(b), q),
            None => (r, b, p),
        });
    }
    at
}

/// The ground at a place once the pool there has settled it, m. `by_hand` is
/// the share of `h` the GM laid (pins, ranges): that stands as laid.
pub(crate) fn settle<'p>(
    near: impl Iterator<Item = &'p Pool>,
    d: [f64; 3],
    rk: f64,
    h: f64,
    by_hand: impl FnOnce() -> f64,
) -> f64 {
    match body_at(near, d, rk) {
        Some((r, bowl, p)) if p.shapes => {
            let laid = by_hand();
            p.level_m + profiles::shore(r, bowl, h - laid - p.level_m) + laid
        }
        _ => h,
    }
}

/// The liquid standing over ground at `h` here, and its level: at least a
/// decimetre of it, the least depth a tile can say.
pub(crate) fn over<'p>(
    near: impl Iterator<Item = &'p Pool>,
    d: [f64; 3],
    rk: f64,
    h: f64,
) -> Option<(u8, f64)> {
    let (r, _, p) = body_at(near, d, rk)?;
    (r < profiles::POOL_SHORE && m::round(h * 10.0) < m::round(p.level_m * 10.0))
        .then_some((p.cover, p.level_m))
}

/// Whether a place lies in a pool, its bank left out.
// plumbing: a place against discs
pub(crate) fn holds(pools: &[Pool], d: [f64; 3], rk: f64) -> bool {
    pools
        .iter()
        .any(|p| sphere::angle(p.dir, d) * rk < p.half_km)
}

/// How far a child level's ground may stand from its parent's by the pools, m.
// plumbing: how closely a drawn level must follow a bank, a drawing limit
pub(crate) fn tolerance_m(pools: &[Pool], parent_spacing_m: f64) -> f64 {
    pools
        .iter()
        .filter(|p| p.shapes)
        .map(|p| {
            let x = parent_spacing_m / (p.half_km * 1000.0);
            p.moves_m * (2.0 * x * x).min(1.2)
        })
        .fold(0.0, f64::max)
}

#[cfg(test)]
#[path = "pools_tests.rs"]
mod tests;
