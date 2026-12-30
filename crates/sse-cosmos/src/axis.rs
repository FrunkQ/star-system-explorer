//! AM3: which way a galaxy's disc leans through time, and turning a frame.
//!
//! A galaxy's frame is that of its disc as it is today: +z is the axis the
//! disc turns about now. Before that the disc leaned some other way, for every
//! companion that fell in, or swung by, tipped it.

use crate::tails::{cross, dot, unit};
use sse_core::math as m;
use std::collections::BTreeMap;

const UP: [f64; 3] = [0.0, 0.0, 1.0];

/// The way a disc's axis points, by date (Gyr, on the galaxy's clock). One
/// that says nothing stays at +z.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Axis(pub Vec<(f64, [f64; 3])>);

impl Axis {
    /// The axis at a date, straight between those it knows.
    // plumbing: a line between two arrows.
    pub fn at(&self, t: f64) -> [f64; 3] {
        let k = self.0.partition_point(|a| a.0 <= t);
        let (Some(a), Some(b)) = (
            self.0.get(k.max(1) - 1),
            self.0.get(k.min(self.0.len().max(1) - 1)),
        ) else {
            return UP;
        };
        if b.0 <= a.0 {
            return a.1;
        }
        let f = ((t - a.0) / (b.0 - a.0)).clamp(0.0, 1.0);
        let mid = [0, 1, 2].map(|j| a.1[j] + f * (b.1[j] - a.1[j]));
        if dot(mid, mid) > 1.0e-12 {
            unit(mid)
        } else {
            b.1
        }
    }

    pub fn turned(&self, q: &Turn) -> Axis {
        Axis(self.0.iter().map(|(t, a)| (*t, q.of(*a))).collect())
    }
}

/// A turn of the whole frame.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Turn([[f64; 3]; 3]);

impl Turn {
    /// The shortest turn that stands `a` (one long) up along +z.
    pub fn upright(a: [f64; 3]) -> Turn {
        Turn::between(a, UP)
    }

    /// The shortest turn that takes one arrow (one long) to another.
    // plumbing: Rodrigues' formula.
    pub fn between(a: [f64; 3], b: [f64; 3]) -> Turn {
        let (v, c) = (cross(a, b), dot(a, b));
        if c < -1.0 + 1.0e-12 {
            // Half a turn, about any axis across it.
            let across = if a[0].abs() < 0.9 {
                [1.0, 0.0, 0.0]
            } else {
                [0.0, 1.0, 0.0]
            };
            let n = unit(cross(cross(a, across), a));
            return Turn(std::array::from_fn(|i| {
                std::array::from_fn(|j| 2.0 * n[i] * n[j] - f64::from(u8::from(i == j)))
            }));
        }
        let k = 1.0 / (1.0 + c);
        let [x, y, z] = v;
        Turn([
            [c + k * x * x, k * x * y - z, k * x * z + y],
            [k * x * y + z, c + k * y * y, k * y * z - x],
            [k * x * z - y, k * y * z + x, c + k * z * z],
        ])
    }

    /// The turn that undoes this one.
    // plumbing: a matrix on its side.
    pub fn back(&self) -> Turn {
        Turn(std::array::from_fn(|i| {
            std::array::from_fn(|j| self.0[j][i])
        }))
    }

    /// This turn, then `next`.
    // plumbing: two matrices as one.
    pub fn then(&self, next: &Turn) -> Turn {
        let mut out = [[0.0; 3]; 3];
        for (i, row) in out.iter_mut().enumerate() {
            for (j, x) in row.iter_mut().enumerate() {
                *x = (0..3).map(|k| next.0[i][k] * self.0[k][j]).sum();
            }
        }
        Turn(out)
    }

    // plumbing: a matrix times an arrow.
    pub fn of(&self, x: [f64; 3]) -> [f64; 3] {
        self.0.map(|row| dot(row, x))
    }
}

impl Default for Turn {
    fn default() -> Turn {
        Turn([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]])
    }
}

/// How the companions of a galaxy whose past is partly known stand in its
/// frame.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Stood {
    /// First each of those whose orbit was drawn, by its address.
    pub drawn: BTreeMap<String, Turn>,
    /// Then all of them.
    pub all: Turn,
}

/// The orbits nobody has seen, drawn given what is known (GH7). Some
/// companions' orbits are measured, and so is what they all left behind: the
/// disc, the way it turns and how much. The rest came from anywhere, but not
/// from just anywhere: only from where they and the known ones make that disc.
/// Each keeps its draw, and its draw is read from the spread of directions
/// that is evenest and still adds up (Fisher 1953's,
/// doi:10.1098/rspa.1953.0064, the more leaning the more it brought), the way
/// a patch of the web is drawn round the galaxies known to be there (Hoffman
/// and Ribak 1991, doi:10.1086/186160).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Given {
    /// What each drawn one would add to the disc's turning as it was drawn.
    pub drawn: Vec<(String, [f64; 3])>,
    /// What the known ones add.
    pub known: [f64; 3],
    /// What the disc has.
    pub want: [f64; 3],
}

impl Given {
    /// How each drawn one turns so that all together make `want`.
    // plumbing: Newton's method in three directions.
    pub fn turns(&self, want: [f64; 3]) -> BTreeMap<String, Turn> {
        let sizes: Vec<f64> = self.drawn.iter().map(|x| size(x.1)).collect();
        let whole: f64 = sizes.iter().sum();
        if whole <= 0.0 {
            return BTreeMap::new();
        }
        let goal = [0, 1, 2].map(|j| (want[j] - self.known[j]) / whole);
        let sum = |pull: [f64; 3]| {
            let mut out = [0.0; 3];
            for (x, s) in self.drawn.iter().zip(&sizes) {
                let part = s / whole;
                let to = leant(x.1, *s, pull.map(|p| p * part));
                out = [0, 1, 2].map(|j| out[j] + part * to[j]);
            }
            out
        };
        let mut pull = [0.0; 3];
        for _ in 0..40 {
            let now = sum(pull);
            let off = [0, 1, 2].map(|j| goal[j] - now[j]);
            if size(off) < 1.0e-6 {
                break;
            }
            let h = 1.0e-3 * (1.0 + size(pull));
            let slope: [[f64; 3]; 3] = std::array::from_fn(|k| {
                let mut p = pull;
                p[k] += h;
                let up = sum(p);
                [0, 1, 2].map(|j| (up[j] - now[j]) / h)
            });
            let det = dot(slope[0], cross(slope[1], slope[2]));
            if det.abs() < 1.0e-30 {
                break;
            }
            let step = [
                dot(off, cross(slope[1], slope[2])) / det,
                dot(slope[0], cross(off, slope[2])) / det,
                dot(slope[0], cross(slope[1], off)) / det,
            ];
            // Never more than doubles the pull at once: past what they can
            // give together, it only grows.
            let most = 1.0 + size(pull);
            let by = (most / size(step).max(1.0e-30)).min(1.0);
            pull = [0, 1, 2].map(|j| pull[j] + by * step[j]);
            let long = size(pull);
            if long > MOST_PULL {
                pull = pull.map(|p| p * MOST_PULL / long);
                break;
            }
        }
        let each = self.drawn.iter().zip(&sizes).map(|(x, s)| {
            let to = leant(x.1, *s, pull.map(|p| p * s / whole));
            let q = if *s > 0.0 {
                Turn::between(x.1.map(|c| c / s), to)
            } else {
                Turn::default()
            };
            (x.0.clone(), q)
        });
        each.collect()
    }
}

/// The pull at which even a companion of a hundredth part leans all the way.
const MOST_PULL: f64 = 1.0e4;

// plumbing: Pythagoras.
fn size(a: [f64; 3]) -> f64 {
    m::sqrt(dot(a, a))
}

/// The direction of `x` (of length `s`), drawn from all directions alike,
/// read as the same draw from Fisher's spread about `pull`, as tight as it is
/// long.
// plumbing: the draw's place in one spread is its place in the other.
fn leant(x: [f64; 3], s: f64, pull: [f64; 3]) -> [f64; 3] {
    let tight = size(pull);
    if s <= 0.0 {
        return [0.0; 3];
    }
    let a = x.map(|c| c / s);
    if tight < 1.0e-9 {
        return a;
    }
    let e = pull.map(|c| c / tight);
    let along = dot(a, e).clamp(-1.0, 1.0);
    let place = 0.5 * (1.0 + along);
    let new = (1.0 + m::ln(place + (1.0 - place) * m::exp(-2.0 * tight)) / tight).clamp(-1.0, 1.0);
    let side = [0, 1, 2].map(|j| a[j] - along * e[j]);
    let wide = size(side);
    if wide < 1.0e-12 {
        return e.map(|c| c * new.signum());
    }
    let k = m::sqrt((1.0 - new * new).max(0.0)) / wide;
    [0, 1, 2].map(|j| new * e[j] + k * side[j])
}

/// The angle between two arrows, degrees.
// plumbing: from their sine and cosine.
pub fn degrees(a: [f64; 3], b: [f64; 3]) -> f64 {
    let n = cross(a, b);
    m::atan2(m::sqrt(dot(n, n)), dot(a, b)) * 180.0 / m::PI
}
