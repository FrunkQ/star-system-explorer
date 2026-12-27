//! The web's pull as measured at one place, put into every universe there
//! (the fixed Milky Way, `handover/packages/R6-galaxies-on-the-engine.md`).
//!
//! The web is a random field, a sum of keyed draws. Of all the fields with a
//! given pull at one place, the one nearest a drawn field is the draw plus a
//! smooth correction (Hoffman and Ribak 1991, doi:10.1086/186160), and that
//! is a fair draw from the universes that have it. The correction dies away
//! within a few steps of the coarse octaves, so the rest of the universe is
//! as it was drawn.
//!
//! The axes are the supergalactic ones (SGX, SGY, SGZ), so a real galaxy's
//! supergalactic place can be written straight into the catalogue.

use crate::cosmology::Cosmology;
use crate::web::{cr_weights, Web};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

/// The pull of the web round one place.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Measured {
    /// Where, comoving Mpc from the web's origin.
    pub at_mpc: [f64; 3],
    /// The scale it was measured at, Mpc: the octave of that spacing and
    /// every coarser one are held to it.
    pub scale_mpc: f64,
    /// How fast matter closes in along each axis, over the Hubble rate
    /// (positive: closing), as the velocity shear is measured.
    pub shear: [f64; 3],
    /// Those axes, each near a unit vector.
    pub axes: [[f64; 3]; 3],
}

/// What is added to a lattice draw: by octave and place.
pub(crate) type Nudges = BTreeMap<(u32, i64, i64, i64), f64>;

/// What is held to the measurement: the six different terms of the tide, and
/// the density (the web's octaves are bands, not single waves, so its density
/// is only about the sum of its squeezes).
const HELD: usize = 7;
const TERMS: [(usize, usize); 6] = [(0, 0), (1, 1), (2, 2), (0, 1), (0, 2), (1, 2)];

impl Measured {
    /// The linear tide today it stands for: in linear theory matter closes in
    /// at the growth rate times the tide (Peebles 1980, section 14).
    pub fn pull(&self, c: &Cosmology) -> [[f64; 3]; 3] {
        let f = c.growing(1.0);
        let mut t = [[0.0; 3]; 3];
        for (s, e) in self.shear.iter().zip(&self.axes) {
            let n2: f64 = e.iter().map(|x| x * x).sum();
            for i in 0..3 {
                for j in 0..3 {
                    t[i][j] += s / f * e[i] * e[j] / n2;
                }
            }
        }
        t
    }

    /// The coarse octaves it speaks for.
    fn octave(&self, web: &Web) -> u32 {
        let mut j = 0;
        while web.spacing(j + 1) >= self.scale_mpc * 0.999 && j + 1 < web.params.octaves {
            j += 1;
        }
        j
    }

    /// How each lattice draw near the place bears on what is held there:
    /// `Web::tidal`'s central differences and `Web::delta0`, written out draw
    /// by draw.
    // plumbing: a finite-difference stencil times interpolation weights.
    fn bearings(&self, web: &Web) -> BTreeMap<(u32, i64, i64, i64), [f64; HELD]> {
        let top = self.octave(web);
        let h = 0.25 * web.spacing(top);
        let mut points: Vec<([f64; 3], [f64; HELD])> =
            vec![([0.0; 3], [-2.0, -2.0, -2.0, 0.0, 0.0, 0.0, 0.0])];
        for (n, &(i, j)) in TERMS.iter().enumerate() {
            for (a, b) in [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)] {
                let mut x = [0.0; 3];
                let mut w = [0.0; HELD];
                if i == j {
                    if a != b {
                        continue;
                    }
                    x[i] = a;
                    w[n] = 1.0;
                } else {
                    x[i] = a;
                    x[j] = b;
                    w[n] = 0.25 * a * b;
                }
                points.push((x, w));
            }
        }
        let mut out = BTreeMap::new();
        for oct in 0..=top {
            let s = web.spacing(oct);
            let k = m::PI / s;
            let amp = -web.amplitude_of(oct) / (k * k * h * h);
            for (x, w) in &points {
                let mut base = [0_i64; 3];
                let mut near = [[0.0; 4]; 3];
                for d in 0..3 {
                    let u = (self.at_mpc[d] + h * x[d]) / s;
                    base[d] = m::floor(u) as i64;
                    near[d] = cr_weights(u - m::floor(u));
                }
                for n in 0..64_usize {
                    let p = [n / 16, n / 4 % 4, n % 4];
                    let v = amp * near[0][p[0]] * near[1][p[1]] * near[2][p[2]];
                    let q = |d: usize| base[d] + p[d] as i64 - 1;
                    let row: &mut [f64; HELD] = out.entry((oct, q(0), q(1), q(2))).or_default();
                    for (r, w) in row.iter_mut().zip(w) {
                        *r += v * w;
                    }
                    if *x == [0.0; 3] {
                        row[HELD - 1] -= v * k * k * h * h;
                    }
                }
            }
        }
        out
    }

    /// The least change to the draws that gives the web this pull here.
    // plumbing: least squares, whose normal equations are few.
    pub(crate) fn nudges(&self, c: &Cosmology, web: &Web) -> Result<Nudges, String> {
        let bears = self.bearings(web);
        let want = self.pull(c);
        let mut short = [want[0][0] + want[1][1] + want[2][2]; HELD];
        for (s, (i, j)) in short.iter_mut().zip(TERMS) {
            *s = want[i][j];
        }
        let mut both = [[0.0; HELD]; HELD];
        for (&(j, x, y, z), row) in &bears {
            let drawn = web.lattice_value(j, x, y, z);
            for a in 0..HELD {
                short[a] -= row[a] * drawn;
                for b in 0..HELD {
                    both[a][b] += row[a] * row[b];
                }
            }
        }
        let y = solve(both, short).ok_or("measured: its axes and scale do not fix a pull")?;
        Ok(bears
            .into_iter()
            .map(|(at, row)| (at, row.iter().zip(&y).map(|(r, y)| r * y).sum()))
            .collect())
    }
}

/// `a x = b` for a symmetric positive `a`, by elimination.
// plumbing: linear algebra.
fn solve(mut a: [[f64; HELD]; HELD], mut b: [f64; HELD]) -> Option<[f64; HELD]> {
    for i in 0..HELD {
        if !(a[i][i] > 0.0 && b[i].is_finite()) {
            return None;
        }
        for r in i + 1..HELD {
            let k = a[r][i] / a[i][i];
            let above = a[i];
            for (x, y) in a[r].iter_mut().zip(&above) {
                *x -= k * y;
            }
            b[r] -= k * b[i];
        }
    }
    let mut x = [0.0; HELD];
    for i in (0..HELD).rev() {
        let known: f64 = (i + 1..HELD).map(|j| a[i][j] * x[j]).sum();
        x[i] = (b[i] - known) / a[i][i];
    }
    Some(x)
}
