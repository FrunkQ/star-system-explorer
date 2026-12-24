//! V9w6: the web's fine strands, for the Dark matter and gas lens.
//!
//! `Web::volume` moves matter by the field smoothed where its spread reaches
//! about one (Coles, Melott and Shandarin 1993), which today is 16 Mpc: every
//! finer octave the seed holds is left out, so the web has no strand thinner
//! than that. Here each octave carries matter by a growth of its own, held
//! where that size of structure collapsed (block `sse.web.held_growth`), so
//! the finer strands are drawn from the same seed without flying apart.
//! Octaves above the truncation move exactly as they did.
//!
//! How hot the gas is, and how strongly it marks the light behind it, come
//! from the blocks `sse.web.gas_temperature`, `sse.web.halo_gas_temperature`
//! and `sse.web.gas_pressure_mark`, tabled once per cube.

use crate::cosmology::Cosmology;
use crate::web::{cr_weights, Cache, Web};
use sse_core::math as m;

/// The finest octave worth reading has a lattice this many parcels apart.
const FINEST_PARCELS: f64 = 1.5;

impl Web {
    /// How far each octave down to `upto` has carried matter at growth D.
    pub fn octave_growths(&self, growth: f64, upto: u32) -> Vec<f64> {
        let law = sse_physics::law("sse.web.held_growth").unwrap_or_else(|e| panic!("{e}"));
        (0..=upto.min(self.params.octaves - 1))
            .map(|j| {
                // plumbing: a variance to a spread.
                let spread = m::sqrt(self.variance[j as usize]);
                law.run1(&[growth, spread])
                    .unwrap_or_else(|e| panic!("{e}"))
            })
            .collect()
    }

    /// The finest octave a grid of parcels `cell` Mpc apart can show.
    pub fn finest_octave(&self, cell: f64) -> u32 {
        (1..self.params.octaves)
            .take_while(|&j| self.spacing(j) >= FINEST_PARCELS * cell)
            .last()
            .unwrap_or(0)
    }

    /// Where the matter that started at q is, each octave carrying it by its
    /// own growth (`octave_growths`): `strands` for one place.
    // plumbing: central differences of the seed's own noise.
    pub fn stranded(&self, cache: &mut Cache, q: [f64; 3], growths: &[f64]) -> [f64; 3] {
        let mut out = q;
        for (j, dj) in growths.iter().enumerate() {
            let j = j as u32;
            let s = self.spacing(j);
            let k = m::PI / s;
            let h = 0.25 * s;
            for d in 0..3 {
                let (mut a, mut b) = (q, q);
                a[d] += h;
                b[d] -= h;
                let diff = self.octave(cache, j, a) - self.octave(cache, j, b);
                out[d] += dj * self.amplitude[j as usize] * diff / (k * k * 2.0 * h);
            }
        }
        out
    }

    /// A cube of the web with its fine strands: where each of n^3 parcels (x
    /// fastest) has gone, comoving Mpc from `centre`, each octave carrying it
    /// by its own growth. The grid is regular, so each octave is interpolated
    /// one axis at a time (96^3 parcels in about 25 ms).
    // plumbing: interpolation and central differences of the seed's own noise.
    pub fn strands(&self, centre: [f64; 3], extent: f64, n: u32, growths: &[f64]) -> Vec<f32> {
        let g = n as usize + 2;
        let h = extent / f64::from(n);
        let mut phi = vec![0.0_f64; g * g * g];
        let four =
            |w: &[f64; 4], v: [f64; 4]| w[0] * v[0] + w[1] * v[1] + w[2] * v[2] + w[3] * v[3];
        for (j, dj) in growths.iter().enumerate() {
            let s = self.spacing(j as u32);
            let k = m::PI / s;
            let amp = -dj * self.amplitude[j] / (k * k);
            // Along each axis: the first lattice line needed, how many, and
            // each grid point's first line and four weights.
            let mut lo = [0_i64; 3];
            let mut len = [0_usize; 3];
            let mut at = [vec![], vec![], vec![]];
            for d in 0..3 {
                let u = |i: usize| (centre[d] + h * (i as f64 - 0.5) - 0.5 * extent) / s;
                lo[d] = m::floor(u(0)) as i64 - 1;
                len[d] = (m::floor(u(g - 1)) as i64 + 3 - lo[d]) as usize;
                at[d] = (0..g)
                    .map(|i| {
                        let f = m::floor(u(i));
                        ((f as i64 - 1 - lo[d]) as usize, cr_weights(u(i) - f))
                    })
                    .collect::<Vec<_>>();
            }
            let mut px = Vec::with_capacity(g * len[1] * len[2]);
            for z in 0..len[2] {
                for y in 0..len[1] {
                    let line: Vec<f64> = (0..len[0])
                        .map(|x| {
                            let c = |d: usize, i: usize| lo[d] + i as i64;
                            self.lattice_value(j as u32, c(0, x), c(1, y), c(2, z))
                        })
                        .collect();
                    px.extend(
                        at[0].iter().map(|(b, w)| {
                            four(w, [line[*b], line[b + 1], line[b + 2], line[b + 3]])
                        }),
                    );
                }
            }
            let mut py = Vec::with_capacity(g * g * len[2]);
            for z in 0..len[2] {
                for (b, w) in &at[1] {
                    for x in 0..g {
                        let v = |o: usize| px[(z * len[1] + b + o) * g + x];
                        py.push(four(w, [v(0), v(1), v(2), v(3)]));
                    }
                }
            }
            let mut i = 0;
            for (b, w) in &at[2] {
                for xy in 0..g * g {
                    let v = |o: usize| py[(b + o) * g * g + xy];
                    phi[i] += amp * four(w, [v(0), v(1), v(2), v(3)]);
                    i += 1;
                }
            }
        }
        let nn = n as usize;
        let mut out = Vec::with_capacity(3 * nn * nn * nn);
        let step = [1, g, g * g];
        for z in 1..=nn {
            for y in 1..=nn {
                for x in 1..=nn {
                    let i = (z * g + y) * g + x;
                    for (d, c) in [x, y, z].into_iter().enumerate() {
                        let grad = (phi[i + step[d]] - phi[i - step[d]]) / (2.0 * h);
                        out.push((h * (c as f64 - 0.5) - 0.5 * extent - grad) as f32);
                    }
                }
            }
        }
        out
    }
}

/// How crowded each parcel of `strands` is now, over the mean: the parcels'
/// matter laid on a grid as fine as their own (each shared among the eight
/// cells round it), and read back at each parcel. 0 for one carried out of
/// the cube.
// plumbing: counting.
pub fn crowding(at: &[f32], extent: f64, n: u32) -> Vec<f32> {
    let grid = grid_of(at, extent, n);
    at.chunks_exact(3)
        .map(|p| {
            let e = eight(p, extent, n);
            // At a face only the cells inside are read.
            let (sum, share) = e
                .iter()
                .filter(|(i, _)| *i != usize::MAX)
                .fold((0.0, 0.0), |(s, t), (i, w)| (s + grid[*i] * w, t + w));
            if share > 0.0 {
                sum / share
            } else {
                0.0
            }
        })
        .collect()
}

/// The parcels' matter over the mean, cell by cell (x fastest).
// plumbing: counting.
pub(crate) fn grid_of(at: &[f32], extent: f64, n: u32) -> Vec<f32> {
    let g = n as usize;
    let mut grid = vec![0.0_f32; g * g * g];
    for p in at.chunks_exact(3) {
        for (i, w) in eight(p, extent, n) {
            if i != usize::MAX {
                grid[i] += w;
            }
        }
    }
    grid
}

/// The eight cells round a place and its share in each (`usize::MAX` for one
/// outside the cube).
// plumbing: counting.
fn eight(p: &[f32], extent: f64, n: u32) -> [(usize, f32); 8] {
    let g = n as usize;
    let cell = extent / f64::from(n);
    let mut out = [(usize::MAX, 0.0_f32); 8];
    let mut lo = [0_i64; 3];
    let mut f = [0.0_f64; 3];
    for d in 0..3 {
        let u = (f64::from(p[d]) + 0.5 * extent) / cell - 0.5;
        let b = m::floor(u);
        (lo[d], f[d]) = (b as i64, u - b);
    }
    for (c, o) in out.iter_mut().enumerate() {
        let (mut i, mut w) = (0, 1.0);
        let mut inside = true;
        for d in (0..3).rev() {
            let up = c >> d & 1;
            let x = lo[d] + up as i64;
            inside &= x >= 0 && x < g as i64;
            i = i * g + x.max(0) as usize;
            w *= if up == 1 { f[d] } else { 1.0 - f[d] };
        }
        if inside {
            *o = (i, w as f32);
        }
    }
    out
}

/// What the gas does, tabled evenly in the logarithm of what it depends on.
#[derive(Clone, PartialEq, Debug, serde::Serialize)]
pub struct GasTable {
    /// log10 of the first row, and between rows: density over the mean, or a
    /// halo's mass in solar masses.
    pub from: f64,
    pub step: f64,
    pub temperature_k: Vec<f64>,
    /// Square metres of pressure mark (`sse.web.gas_pressure_mark`) for each
    /// solar mass of gas.
    pub mark_m2: Vec<f64>,
}

fn table(from: f64, step: f64, rows: u32, temperature: &dyn Fn(f64) -> f64) -> GasTable {
    let mark = sse_physics::law("sse.web.gas_pressure_mark").unwrap_or_else(|e| panic!("{e}"));
    let sun = sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
    let temperature_k: Vec<f64> = (0..rows)
        // plumbing: a table's rows.
        .map(|i| temperature(m::pow(10.0, from + step * f64::from(i))))
        .collect();
    let mark_m2 = temperature_k
        .iter()
        .map(|t| mark.run1(&[sun, *t]).unwrap_or_else(|e| panic!("{e}")))
        .collect();
    GasTable {
        from,
        step,
        temperature_k,
        mark_m2,
    }
}

/// The gas between haloes, by density over the mean, 10^-2 to 10^4.
pub fn thin_gas() -> GasTable {
    let law = sse_physics::law("sse.web.gas_temperature").unwrap_or_else(|e| panic!("{e}"));
    table(-2.0, 0.1, 61, &|x| {
        law.run1(&[x]).unwrap_or_else(|e| panic!("{e}"))
    })
}

/// The gas inside haloes of 10^8 to 10^16 solar masses at scale factor `a`.
pub fn halo_gas(cosmo: &Cosmology, a: f64) -> GasTable {
    let law = sse_physics::law("sse.web.halo_gas_temperature").unwrap_or_else(|e| panic!("{e}"));
    let sun = sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
    // plumbing: km/s per Mpc to per second.
    let hubble = cosmo.p.h0 * cosmo.e(a) / (1000.0 * sse_core::sheet::PC);
    table(8.0, 0.25, 33, &|mass| {
        law.run1(&[mass * sun, hubble])
            .unwrap_or_else(|e| panic!("{e}"))
    })
}
