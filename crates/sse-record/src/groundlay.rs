//! Groundworks laid over a world's ground: what someone dug out or filled in
//! ([`crate::groundworks`] keeps them). The world's own heights are never
//! changed; a reader that wants the ground as it stands asks its own height
//! first and lays the works over it, in the order they were made.
//!
//! The sum is only +, x, / and square root on directions worked out once per
//! work, and the renderer does the same one (`packages/renderer/src/
//! ground-works.ts`), so what is drawn and what is landed on agree.
//! `tests/fixtures/groundworks.json` holds both to the same numbers.

use crate::groundworks::{Change, GroundShape, Only};
use sse_core::math as m;

#[derive(Clone, Debug)]
struct Work {
    shape: GroundShape,
    points: Vec<[f64; 3]>,
    /// A cap that holds the whole work: its middle, and the straight distance
    /// from it that reaches past the last of it, in radii, squared.
    middle: [f64; 3],
    reach2: f64,
}

/// A world's groundworks, ready to lay over its heights.
#[derive(Clone, Debug, Default)]
pub struct Groundworks {
    works: Vec<Work>,
    radius_m: f64,
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

// plumbing: geometry, a vector made one long.
fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = m::sqrt(dot(a, a));
    [a[0] / l, a[1] / l, a[2] / l]
}

// plumbing: geometry, a latitude and longitude as a direction.
fn dir(p: [f64; 2]) -> [f64; 3] {
    let (la, lo) = (p[0].to_radians(), p[1].to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

impl Work {
    // plumbing: geometry, the cap round a line of points.
    fn new(shape: GroundShape, radius_m: f64) -> Self {
        let points: Vec<[f64; 3]> = shape.line.iter().map(|p| dir(*p)).collect();
        let mut sum = [0.0; 3];
        for p in &points {
            for k in 0..3 {
                sum[k] += p[k];
            }
        }
        // Points that cancel out (a line round the whole world) have no
        // middle: every reader then asks the line itself.
        let whole = dot(sum, sum) < 1e-6;
        let middle = if whole { points[0] } else { unit(sum) };
        let far = points
            .iter()
            .map(|p| m::sqrt(dot(sub(*p, middle), sub(*p, middle))))
            .fold(0.0, f64::max);
        let out = shape.ruts_m.unwrap_or(0.0) / 2.0;
        let reach = far + (out + shape.half_width_m + shape.side_m) / radius_m;
        Work {
            reach2: if whole { 4.0 } else { reach * reach },
            shape,
            points,
            middle,
        }
    }

    /// How much of the change reaches `d` (0 to 1), and where along the line
    /// it is nearest: the point before, and how far on to the next.
    // plumbing: geometry, how far a point is from a line, and the fade at its side.
    fn share(&self, d: [f64; 3], radius_m: f64) -> (f64, usize, f64) {
        let from = sub(d, self.middle);
        if dot(from, from) > self.reach2 {
            return (0.0, 0, 0.0);
        }
        if let Some(apart) = self.shape.ruts_m {
            let past = self.rut(d, 0.5 * apart / radius_m) * radius_m - self.shape.half_width_m;
            return (self.fade(past), 0, 0.0);
        }
        let (mut best, mut at, mut along) = (f64::INFINITY, 0, 0.0);
        // Spots stand alone: each point is a run of no length.
        let joined = usize::from(!self.shape.spots);
        for k in 0..self.points.len().max(1 + joined) - joined {
            let a = self.points[k];
            let b = *self.points.get(k + joined).unwrap_or(&a);
            let ab = sub(b, a);
            let l2 = dot(ab, ab);
            let t = if l2 > 0.0 {
                (dot(sub(d, a), ab) / l2).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let q = unit([a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]);
            let e = sub(d, q);
            let e2 = dot(e, e);
            if e2 < best {
                (best, at, along) = (e2, k, t);
            }
        }
        let past = m::sqrt(best) * radius_m - self.shape.half_width_m;
        (self.fade(past), at, along)
    }

    /// The share of the change that reaches `past` metres beyond its full width.
    // plumbing: geometry, the fade at a work's side.
    fn fade(&self, past: f64) -> f64 {
        if past <= 0.0 {
            1.0
        } else if past >= self.shape.side_m {
            0.0
        } else {
            let x = 1.0 - past / self.shape.side_m;
            x * x * (3.0 - 2.0 * x)
        }
    }

    /// How far `d` is from the middle of the nearest of a pair of ruts, each
    /// `out` to one side of the line, in radii. Where the line crosses itself
    /// every run's ruts count; past its ends there are none, and round the
    /// outside of a corner they bend.
    // plumbing: geometry, how far a point is from two lines beside a line.
    fn rut(&self, d: [f64; 3], out: f64) -> f64 {
        let mut best = f64::INFINITY;
        // How far the run before went past its own end, for a corner's outside.
        let mut before = -1.0;
        for k in 0..self.points.len() - 1 {
            let (a, ab) = (self.points[k], sub(self.points[k + 1], self.points[k]));
            let l2 = dot(ab, ab);
            if l2 <= 0.0 {
                continue;
            }
            let t = dot(sub(d, a), ab) / l2;
            let q = if t < 0.0 {
                // The corner itself, only from between the two runs.
                if before <= 1.0 {
                    before = t;
                    continue;
                }
                a
            } else if t > 1.0 {
                before = t;
                continue;
            } else {
                unit([a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]])
            };
            before = t;
            let e = sub(d, q);
            best = best.min((m::sqrt(dot(e, e)) - out).abs());
        }
        best
    }

    /// The metres it changes ground standing at `h`.
    fn change(&self, d: [f64; 3], h: f64, radius_m: f64) -> f64 {
        // A hollow under the ground leaves the ground over it as it was.
        if self.shape.under.is_some() {
            return 0.0;
        }
        let (w, k, t) = self.share(d, radius_m);
        if w <= 0.0 {
            return 0.0;
        }
        match &self.shape.change {
            Change::ByM(x) => w * x,
            Change::ToM(z) => {
                let a = *z.get(k).unwrap_or(&z[0]);
                let b = *z.get(k + 1).unwrap_or(&a);
                let by = w * (a + t * (b - a) - h);
                match self.shape.only {
                    Some(Only::Dig) => by.min(0.0),
                    Some(Only::Fill) => by.max(0.0),
                    None => by,
                }
            }
        }
    }
}

impl Groundworks {
    /// The works in the order they were made, on a world of this radius.
    pub fn new(shapes: impl IntoIterator<Item = GroundShape>, radius_m: f64) -> Self {
        Groundworks {
            works: shapes
                .into_iter()
                .filter(|s| !s.line.is_empty())
                .map(|s| Work::new(s, radius_m))
                .collect(),
            radius_m,
        }
    }

    pub fn is_empty(&self) -> bool {
        self.works.is_empty()
    }

    /// The ground at `d` once every work is laid over its own height `h`, m.
    pub fn over(&self, d: [f64; 3], h: f64) -> f64 {
        let mut z = h;
        for w in &self.works {
            z += w.change(d, z, self.radius_m);
        }
        z
    }

    /// What each work that reaches `d` did there, in the order made: its
    /// place in the list and the metres it added or took.
    pub fn at(&self, d: [f64; 3], h: f64) -> Vec<(usize, f64)> {
        let mut z = h;
        let mut out = vec![];
        for (i, w) in self.works.iter().enumerate() {
            let by = w.change(d, z, self.radius_m);
            if by != 0.0 {
                out.push((i, by));
                z += by;
            }
        }
        out
    }
}

#[cfg(test)]
#[path = "groundlay_tests.rs"]
mod tests;
