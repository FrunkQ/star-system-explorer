//! AM3: which way a galaxy's disc leans through time, and turning a frame.
//!
//! A galaxy's frame is that of its disc as it is today: +z is the axis the
//! disc turns about now. Before that the disc leaned some other way, for every
//! companion that fell in, or swung by, tipped it.

use crate::tails::{cross, dot, unit};
use sse_core::math as m;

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
    // plumbing: Rodrigues' formula.
    pub fn upright(a: [f64; 3]) -> Turn {
        let (v, c) = (cross(a, UP), dot(a, UP));
        if c < -1.0 + 1.0e-12 {
            return Turn([[1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, -1.0]]);
        }
        let k = 1.0 / (1.0 + c);
        let [x, y, z] = v;
        Turn([
            [c + k * x * x, k * x * y - z, k * x * z + y],
            [k * x * y + z, c + k * y * y, k * y * z - x],
            [k * x * z - y, k * y * z + x, c + k * z * z],
        ])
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

/// The angle between two arrows, degrees.
// plumbing: from their sine and cosine.
pub fn degrees(a: [f64; 3], b: [f64; 3]) -> f64 {
    let n = cross(a, b);
    m::atan2(m::sqrt(dot(n, n)), dot(a, b)) * 180.0 / m::PI
}
