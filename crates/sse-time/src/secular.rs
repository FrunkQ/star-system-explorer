//! Secular orbit changes for quiet stretches: Laplace-Lagrange theory
//! (Murray and Dermott 1999, sections 7.2 to 7.4, eqs. 7.9 to 7.10).
//!
//! Eccentricity and pericentre (h = e sin varpi, k = e cos varpi) and
//! inclination and node (p = I sin Omega, q = I cos Omega) each follow
//! linear equations dh/dt = A k, dk/dt = -A h (B for p and q). Weighted by
//! sqrt(m sqrt(a)) the matrices are symmetric; a fixed-sweep Jacobi
//! rotation diagonalises them, and the solution at any time is a rotation
//! of each mode by its frequency. No step size: any interval in one call.
//!
//! Three things keep the theory inside its range (thread "Fix orbits pumped
//! past their valid range", 6 Dec 2026):
//! - the variables are Poincare's canonical ones, x = sqrt(2 Gamma / Lambda)
//!   with Gamma = Lambda (1 - sqrt(1 - e^2)) and y the same for the tilt
//!   (Laskar 1997; Laskar and Petit 2017), so the angular momentum deficit is
//!   kept exactly and e can never pass 1;
//! - general relativity's apsidal precession joins each world's own rate
//!   (Einstein 1915; in secular theory Adams and Laughlin 2006): it detunes
//!   close-in worlds from the giants' modes, as it does Mercury (Laskar and
//!   Gastineau 2009);
//! - each world's own rates are taken at its own e and I, from the fourth-order
//!   self terms of every other world's ring (`ring_terms`), settled by a fixed
//!   number of passes. A first-order theory has no such shift, so a world near a
//!   secular resonance is pumped without bound; with it, the resonance detunes
//!   itself as e grows (the second fundamental model of resonance: Henrard and
//!   Lemaitre 1983). Fudge register row `secular-self-detuning`.

use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Laplace coefficient b_s^(j)(alpha) = (1/pi) integral over 0..2pi of
/// cos(j psi) / (1 - 2 alpha cos psi + alpha^2)^s, by the trapezoid rule on
/// 1024 points (exponentially convergent for a periodic integrand).
pub fn laplace(s: f64, j: f64, alpha: f64) -> f64 {
    let n = 1024;
    let mut sum = 0.0;
    for k in 0..n {
        let psi = 2.0 * m::PI * k as f64 / n as f64;
        sum += m::cos(j * psi) / m::pow(1.0 - 2.0 * alpha * m::cos(psi) + alpha * alpha, s);
    }
    2.0 * sum / n as f64
}

/// Passes that settle each world's own rate at its own amplitude: across the
/// twelve generated Sun-like systems the largest e and tilt change by under
/// a tenth between 12 and 24 passes.
const SETTLE_PASSES: usize = 12;

/// The speed of light in au per Julian year, from the sheet in force.
fn c_au_per_yr() -> f64 {
    let c = sse_physics::constant_or_base("c").expect("sheet row c");
    let yr = sse_physics::constant_or_base("yr_julian").expect("sheet row yr_julian");
    c * yr / sse_core::quantity::consts::AU
}

/// General relativity's apsidal precession, rad/yr (Einstein 1915):
/// 3 (G M)^(3/2) / (c^2 a^(5/2) (1 - e^2)), with `one_minus_e2` = 1 - e^2
/// and `c` in au per year.
pub fn gr_precession(mass: f64, a: f64, one_minus_e2: f64, c: f64) -> f64 {
    let gm = crate::kepler::G * mass;
    3.0 * gm * m::sqrt(gm) / (c * c * a * a * m::sqrt(a) * one_minus_e2.max(1.0e-6))
}

/// The secular self terms of a ring of unit G m (au^3/yr^2) at radius `ak`
/// on a world at radius `aj`, to fourth order: the orbit-averaged disturbing
/// function R = c2 e^2 + c4 e^4 for an eccentric coplanar orbit and
/// R = d2 s^2 + d4 s^4 for a circular orbit tilted by I (s = sin I).
///
/// The ring's potential Phi(r) = -(1/2 pi) integral of (r^2 + ak^2 -
/// 2 r ak cos psi)^(-1/2) d psi and its first four r-derivatives come from
/// one trapezoid sum (1024 points, as `laplace`). The eccentric average uses
/// the mean-anomaly moments <(r - a)^n> = a^n (e^2/2, e^2/2, 3e^4/8, 3e^4/8)
/// for n = 1..4; the tilted average expands Phi(R, z) about the plane with
/// Laplace's equation (Phi_zz = -(Phi'' + Phi'/R)) and <sin^2 u> = 1/2,
/// <sin^4 u> = 3/8. Derived in this module; `ring_terms_match_laplace_lagrange`
/// checks c2 and d2 against the classical first-order coefficient.
pub fn ring_terms(aj: f64, ak: f64) -> (f64, f64, f64, f64) {
    let n = 1024;
    let mut d = [0.0_f64; 5];
    for k in 0..n {
        let psi = 2.0 * m::PI * k as f64 / n as f64;
        let cp = m::cos(psi);
        let dd = aj * aj + ak * ak - 2.0 * aj * ak * cp;
        let u = aj - ak * cp;
        let inv = 1.0 / dd;
        let r1 = 1.0 / m::sqrt(dd);
        let r3 = r1 * inv;
        let r5 = r3 * inv;
        let r7 = r5 * inv;
        let r9 = r7 * inv;
        let u2 = u * u;
        d[0] += r1;
        d[1] += -u * r3;
        d[2] += -r3 + 3.0 * u2 * r5;
        d[3] += 9.0 * u * r5 - 15.0 * u2 * u * r7;
        d[4] += 9.0 * r5 - 90.0 * u2 * r7 + 105.0 * u2 * u2 * r9;
    }
    // Phi^(n)(aj) = -(1/2 pi) * (2 pi / n) * sum = -sum / n.
    let p: Vec<f64> = d.iter().map(|x| -x / n as f64).collect();
    let a = aj;
    let (a2, a3, a4) = (a * a, a * a * a, a * a * a * a);
    // R = -<Phi>.
    let c2 = -(a * p[1] / 2.0 + a2 * p[2] / 4.0);
    let c4 = -(a3 * p[3] / 16.0 + a4 * p[4] / 64.0);
    let d2 = -c2;
    let d4 = -(-a * p[1] / 8.0 + a2 * p[2] / 8.0 + a3 * p[3] / 8.0 + a4 * p[4] / 64.0);
    (c2, c4, d2, d4)
}

/// e^2 = x^2 (1 - x^2/4) and sqrt(1 - e^2) = 1 - x^2/2 for Poincare's x;
/// x^2 = 2 e^2 / (1 + sqrt(1 - e^2)) without cancellation at small e.
fn x_of_e(e: f64) -> f64 {
    let e = e.clamp(0.0, 1.0);
    m::sqrt(2.0 * e * e / (1.0 + m::sqrt(1.0 - e * e)))
}

/// One planet for secular theory.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Planet {
    /// Solar masses.
    pub mass: f64,
    pub a: f64,
    pub e: f64,
    /// Longitude of pericentre, radians.
    pub varpi: f64,
    /// Inclination to the reference plane, radians.
    pub i: f64,
    pub node: f64,
}

/// Symmetric eigen-decomposition by cyclic Jacobi rotations, a fixed 60
/// sweeps (far more than an 8 by 8 needs). Returns (values, vectors by column).
pub fn jacobi(mut a: Vec<Vec<f64>>) -> (Vec<f64>, Vec<Vec<f64>>) {
    let n = a.len();
    let mut v = vec![vec![0.0; n]; n];
    for (i, row) in v.iter_mut().enumerate() {
        row[i] = 1.0;
    }
    for _ in 0..60 {
        for p in 0..n {
            for q in (p + 1)..n {
                if a[p][q] == 0.0 {
                    continue;
                }
                let theta = (a[q][q] - a[p][p]) / (2.0 * a[p][q]);
                let t = if theta >= 0.0 { 1.0 } else { -1.0 }
                    / (theta.abs() + m::sqrt(theta * theta + 1.0));
                let c = 1.0 / m::sqrt(t * t + 1.0);
                let s = t * c;
                for k in 0..n {
                    let (akp, akq) = (a[k][p], a[k][q]);
                    a[k][p] = c * akp - s * akq;
                    a[k][q] = s * akp + c * akq;
                }
                for k in 0..n {
                    let (apk, aqk) = (a[p][k], a[q][k]);
                    a[p][k] = c * apk - s * aqk;
                    a[q][k] = s * apk + c * aqk;
                }
                for row in v.iter_mut() {
                    let (vp, vq) = (row[p], row[q]);
                    row[p] = c * vp - s * vq;
                    row[q] = s * vp + c * vq;
                }
            }
        }
    }
    ((0..n).map(|i| a[i][i]).collect(), v)
}

/// The secular system: frequencies (rad/yr) and modes.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Secular {
    /// Eccentricity frequencies g and inclination frequencies f, rad/yr.
    pub g: Vec<f64>,
    pub f: Vec<f64>,
    weights: Vec<f64>,
    ve: Vec<Vec<f64>>,
    vi: Vec<Vec<f64>>,
}

impl Secular {
    /// Matrices for planets around a star of `star_mass` (solar masses),
    /// each world's own rates taken at its own amplitude.
    pub fn new(star_mass: f64, ps: &[Planet]) -> Self {
        let n = ps.len();
        let mut a = vec![vec![0.0; n]; n];
        let mut b = vec![vec![0.0; n]; n];
        // Each world's own-rate shift per unit x^2 (eccentricity) and y^2 (tilt).
        let mut ke = vec![0.0; n];
        // Tilt: by pair, on the mutual tilt, so the invariable plane stays a
        // mode of zero frequency (the total angular momentum is kept).
        let mut ki = vec![vec![0.0; n]; n];
        for j in 0..n {
            let nj = m::sqrt(
                crate::kepler::G * (star_mass + ps[j].mass) / (ps[j].a * ps[j].a * ps[j].a),
            );
            for k in 0..n {
                if j == k {
                    continue;
                }
                let (al, albar) = if ps[j].a < ps[k].a {
                    let x = ps[j].a / ps[k].a;
                    (x, x)
                } else {
                    (ps[k].a / ps[j].a, 1.0)
                };
                let f = nj * 0.25 * ps[k].mass / (star_mass + ps[j].mass) * al * albar;
                let b1 = laplace(1.5, 1.0, al);
                let b2 = laplace(1.5, 2.0, al);
                a[j][j] += f * b1;
                a[j][k] = -f * b2;
                b[j][j] -= f * b1;
                b[j][k] = f * b1;
                // Fourth-order self terms. In Poincare's variables (e^2 =
                // x^2 (1 - x^2/4), s^2 = y^2 (1 - y^2/4) for a lone tilt)
                // R = c2 x^2 + (c4 - c2/4) x^4, so the own rate is
                // (2 c2 + (4 c4 - c2) x^2) / (n a^2); the same for the tilt.
                let gm = crate::kepler::G * ps[k].mass;
                let (c2, c4, d2, d4) = ring_terms(ps[j].a, ps[k].a);
                let na2 = nj * ps[j].a * ps[j].a;
                ke[j] += gm * (4.0 * c4 - c2) / na2;
                ki[j][k] = gm * (4.0 * d4 - d2) / na2;
            }
        }
        // Symmetrise with w_j = sqrt(m_j sqrt(a_j)): S = W A W^-1.
        let w: Vec<f64> = ps.iter().map(|p| m::sqrt(p.mass * m::sqrt(p.a))).collect();
        let sym = |x: &Vec<Vec<f64>>| -> Vec<Vec<f64>> {
            (0..n)
                .map(|j| {
                    (0..n)
                        .map(|k| 0.5 * (w[j] * x[j][k] / w[k] + w[k] * x[k][j] / w[j]))
                        .collect()
                })
                .collect()
        };
        let (xs, ys) = canonical(ps);
        let c = c_au_per_yr();
        // Mean squared amplitude of each world (and mutual tilt of each pair)
        // over its cycle, settled from the present orbits by a fixed number
        // of passes, each moving 1/(pass + 2) of the way: the running mean of
        // the answers, which settles where plain repetition swings about a
        // resonance.
        let mut x2: Vec<f64> = xs.iter().map(|(k, h)| k * k + h * h).collect();
        let mut y2: Vec<Vec<f64>> = (0..n)
            .map(|j| {
                (0..n)
                    .map(|k| {
                        let (dq, dp) = (ys[j].0 - ys[k].0, ys[j].1 - ys[k].1);
                        dq * dq + dp * dp
                    })
                    .collect()
            })
            .collect();
        let mut out = (vec![], vec![], vec![], vec![]);
        for pass in 0..=SETTLE_PASSES {
            let mut ae = a.clone();
            let mut bi = b.clone();
            for j in 0..n {
                let x2j = x2[j].min(2.0);
                let s1e2 = 1.0 - 0.5 * x2j;
                ae[j][j] +=
                    ke[j] * x2j + gr_precession(star_mass + ps[j].mass, ps[j].a, s1e2 * s1e2, c);
                for k in 0..n {
                    if k != j {
                        let t = ki[j][k] * y2[j][k].min(2.0);
                        bi[j][j] += t;
                        bi[j][k] -= t;
                    }
                }
            }
            let (g, ve) = jacobi(sym(&ae));
            let (f, vi) = jacobi(sym(&bi));
            if pass < SETTLE_PASSES {
                let step = 1.0 / (pass as f64 + 2.0);
                let ux = mode_shares(&w, &ve, &xs);
                let uy = mode_shares(&w, &vi, &ys);
                for j in 0..n {
                    let mx: f64 = ux[j].iter().map(|(r, i)| r * r + i * i).sum();
                    x2[j] += (mx.min(2.0) - x2[j]) * step;
                    for k in 0..n {
                        let my: f64 = uy[j]
                            .iter()
                            .zip(&uy[k])
                            .map(|(a, b)| (a.0 - b.0) * (a.0 - b.0) + (a.1 - b.1) * (a.1 - b.1))
                            .sum();
                        y2[j][k] += (my.min(2.0) - y2[j][k]) * step;
                    }
                }
            }
            out = (g, f, ve, vi);
        }
        Secular {
            g: out.0,
            f: out.1,
            weights: w,
            ve: out.2,
            vi: out.3,
        }
    }

    /// Rotate (k, h) pairs by the modes for `dt` years.
    fn evolve(
        w: &[f64],
        vals: &[f64],
        vecs: &[Vec<f64>],
        kh: &[(f64, f64)],
        dt: f64,
    ) -> Vec<(f64, f64)> {
        let n = w.len();
        // c = k + i h, in weighted coordinates; modes z = V^T c; z(t) = exp(i g t) z.
        let cw: Vec<(f64, f64)> = (0..n).map(|j| (w[j] * kh[j].0, w[j] * kh[j].1)).collect();
        let mut out = vec![(0.0, 0.0); n];
        for i in 0..n {
            let (mut zr, mut zi) = (0.0, 0.0);
            for j in 0..n {
                zr += vecs[j][i] * cw[j].0;
                zi += vecs[j][i] * cw[j].1;
            }
            let (c, s) = (m::cos(vals[i] * dt), m::sin(vals[i] * dt));
            let (nr, ni) = (zr * c - zi * s, zr * s + zi * c);
            for j in 0..n {
                out[j].0 += vecs[j][i] * nr;
                out[j].1 += vecs[j][i] * ni;
            }
        }
        (0..n).map(|j| (out[j].0 / w[j], out[j].1 / w[j])).collect()
    }

    /// The planets after `dt` years (a and mass unchanged).
    pub fn advance(&self, ps: &[Planet], dt: f64) -> Vec<Planet> {
        let (xs, ys) = canonical(ps);
        let x2 = Self::evolve(&self.weights, &self.g, &self.ve, &xs, dt);
        let y2 = Self::evolve(&self.weights, &self.f, &self.vi, &ys, dt);
        ps.iter()
            .zip(x2.iter().zip(&y2))
            .map(|(p, ((k, h), (q, pp)))| {
                // x^2 <= 2 is e <= 1: the deficit cannot exceed Lambda.
                let xx = (k * k + h * h).min(2.0);
                let e = m::sqrt(xx * (1.0 - 0.25 * xx));
                let s1e2 = 1.0 - 0.5 * xx;
                // y = 2 sin(I/2) (1 - e^2)^(1/4).
                let yy = q * q + pp * pp;
                let si = (m::sqrt(yy) / (2.0 * m::sqrt(s1e2.max(1.0e-12)))).min(1.0);
                Planet {
                    e,
                    varpi: m::atan2(*h, *k),
                    i: 2.0 * m::asin(si),
                    node: m::atan2(*pp, *q),
                    ..*p
                }
            })
            .collect()
    }
}

/// One (cos, sin) pair per world.
type Pairs = Vec<(f64, f64)>;

/// Poincare's canonical pairs (k, h) = x (cos varpi, sin varpi) and
/// (q, p) = y (cos Omega, sin Omega), x^2 = 2 (1 - sqrt(1 - e^2)) and
/// y^2 = 2 sqrt(1 - e^2) (1 - cos I): Lambda (x^2 + y^2) / 2 is the angular
/// momentum deficit, exactly.
fn canonical(ps: &[Planet]) -> (Pairs, Pairs) {
    let xs = ps
        .iter()
        .map(|p| {
            let x = x_of_e(p.e);
            (x * m::cos(p.varpi), x * m::sin(p.varpi))
        })
        .collect();
    let ys = ps
        .iter()
        .map(|p| {
            let e = p.e.clamp(0.0, 1.0);
            let y = 2.0 * m::sin(0.5 * p.i) * m::sqrt(m::sqrt(1.0 - e * e));
            (y * m::cos(p.node), y * m::sin(p.node))
        })
        .collect();
    (xs, ys)
}

/// Each world's share of each mode, (k, h) by mode: with distinct
/// frequencies the shares add in power over a secular cycle, so the mean of
/// |x_j|^2 is the sum of |share|^2 and the mean of |y_j - y_k|^2 the sum of
/// |share_j - share_k|^2.
fn mode_shares(w: &[f64], vecs: &[Vec<f64>], kh: &[(f64, f64)]) -> Vec<Vec<(f64, f64)>> {
    let n = w.len();
    let cw: Vec<(f64, f64)> = (0..n).map(|j| (w[j] * kh[j].0, w[j] * kh[j].1)).collect();
    let z: Vec<(f64, f64)> = (0..n)
        .map(|i| {
            let (mut zr, mut zi) = (0.0, 0.0);
            for j in 0..n {
                zr += vecs[j][i] * cw[j].0;
                zi += vecs[j][i] * cw[j].1;
            }
            (zr, zi)
        })
        .collect();
    (0..n)
        .map(|j| {
            (0..n)
                .map(|i| (vecs[j][i] * z[i].0 / w[j], vecs[j][i] * z[i].1 / w[j]))
                .collect()
        })
        .collect()
}
