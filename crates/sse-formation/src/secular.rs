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
//! - each world's own rates are taken at its own e and I, from every other
//!   world's ring pull averaged over the orbit at all orders (`SelfTable`, the
//!   ring's potential in closed form by the arithmetic-geometric mean; its
//!   lowest terms are the fourth-order `ring_terms`), settled by a fixed
//!   number of passes. A first-order theory has no such shift, so a world near
//!   a secular resonance is pumped without bound; with it, the resonance
//!   detunes itself as e grows (the second fundamental model of resonance:
//!   Henrard and Lemaitre 1983). Fudge register row `secular-self-detuning`.
//!
//! Secular change can still bring two orbits to cross, or carry one through
//! e = 1, where the theory stops: formation judges each pair at the orbits
//! secular change takes it to (`Secular::reach`, used by the violent phase),
//! and the ageing engine sends an orbit carried past e = 1 into the star.
//! This module lives with formation for that reason; `sse_time::secular`
//! re-exports it.

#![allow(clippy::needless_range_loop)] // matrix sums read clearest by index

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

/// G in au^3 per solar mass per year^2: 4 pi^2 by the choice of units
/// (Kepler's third law), as `sse_time::kepler::G`.
const G_AU: f64 = 4.0 * m::PI * m::PI; // not-sheet: fixed by the units, not a measured value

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

/// General relativity's apsidal precession, rad/yr, for a host and world of
/// `mass` (solar) at `a` (au) with `one_minus_e2` = 1 - e^2: the block
/// `sse.orbit.gr_precession` (Einstein 1915), in SI, read back per Julian year;
/// 1 - e^2 held above a millionth so a near-parabolic orbit stays finite.
pub fn gr_precession(mass: f64, a: f64, one_minus_e2: f64) -> f64 {
    let yr = sse_physics::constant_or_base("yr_julian").expect("sheet row yr_julian");
    let w = sse_physics::run(
        "sse.orbit.gr_precession",
        &[
            mass * sse_physics::constant_or_base("M_sun").expect("sheet row M_sun"),
            a * sse_core::quantity::consts::AU,
            one_minus_e2.max(1.0e-6),
        ],
    )
    .expect("gr precession block")[0];
    w * yr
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

/// A ring's potential at (R, z) about its axis, for unit G m and the ring at
/// radius `rho`: -1 / AGM(far, near), far and near the distances to the
/// ring's farthest and nearest points in the meridian plane. This is the
/// closed form -(2/pi) K(k) / far with K by the arithmetic-geometric mean
/// (Gauss); twelve steps reach double precision unless the point sits on the
/// ring itself, where the potential has its logarithmic spike.
pub fn ring_potential(r: f64, z: f64, rho: f64) -> f64 {
    let mut p = m::sqrt((r + rho) * (r + rho) + z * z);
    let mut q = m::sqrt((r - rho) * (r - rho) + z * z);
    for _ in 0..12 {
        let (np, nq) = (0.5 * (p + q), m::sqrt(p * q));
        p = np;
        q = nq;
    }
    -1.0 / p
}

/// Grid of the own-rate tables: x^2 (eccentricity) over [0, 2) and y^2 (mutual
/// tilt, y = 2 sin(I/2)) over [0, 4), each in this many steps, even in x and y.
const SELF_NODES: usize = 32;
const X2_TOP: f64 = 2.0;
const Y2_TOP: f64 = 4.0;

/// Each world's own rates from one other world's ring, at all orders in e and
/// tilt: the orbit-averaged disturbing function R(x^2) = -<Phi> over an
/// eccentric coplanar orbit (ring held circular), and R(y^2) over a circular
/// orbit tilted by I against the ring, both for unit G m with the world at
/// radius 1 and the ring at `rho`. `de[i]` and `dt[i]` are dR/d(x^2) and
/// dR/d(y^2) at node i, less their value at zero amplitude (which is the
/// first-order Laplace-Lagrange term, already in A and B).
#[derive(Clone, Debug)]
pub struct SelfTable {
    pub de: [f64; SELF_NODES + 1],
    pub dt: [f64; SELF_NODES + 1],
}

/// The disturbing function of a unit ring at `rho` on an orbit of radius 1
/// with Poincare x^2 (eccentric, coplanar): the mean over the mean anomaly,
/// taken as a sum over the eccentric anomaly E with weight 1 - e cos E.
pub fn ring_on_ecc(rho: f64, x2: f64) -> f64 {
    let e = m::sqrt((x2 * (1.0 - 0.25 * x2)).max(0.0));
    let n = 256;
    let mut s = 0.0;
    for k in 0..n {
        let ea = 2.0 * m::PI * (k as f64 + 0.5) / n as f64;
        let w = 1.0 - e * m::cos(ea);
        s += ring_potential(w, 0.0, rho) * w;
    }
    -s / n as f64
}

/// The same on a circular orbit of radius 1 tilted by I against the ring,
/// y^2 = 4 sin^2(I/2): the mean over the orbit of the potential at
/// R = sqrt(cos^2 u + sin^2 u cos^2 I), z = sin u sin I.
pub fn ring_on_tilt(rho: f64, y2: f64) -> f64 {
    let si2 = (0.25 * y2).clamp(0.0, 1.0);
    // cos I = 1 - 2 sin^2(I/2); sin I = 2 sin(I/2) cos(I/2).
    let ci = 1.0 - 2.0 * si2;
    let sn = 2.0 * m::sqrt(si2 * (1.0 - si2));
    let n = 64;
    let mut s = 0.0;
    for k in 0..n {
        let u = 2.0 * m::PI * (k as f64 + 0.5) / n as f64;
        let (cu, su) = (m::cos(u), m::sin(u));
        let r = m::sqrt(cu * cu + su * su * ci * ci);
        s += ring_potential(r, su * sn, rho);
    }
    -s / n as f64
}

/// d f / d v at `v` by a centred difference of step `h`, one-sided (second
/// order) at the ends of [0, top].
fn slope(f: &dyn Fn(f64) -> f64, v: f64, top: f64) -> f64 {
    let h = 1.0e-3;
    if v < h {
        (-3.0 * f(v) + 4.0 * f(v + h) - f(v + 2.0 * h)) / (2.0 * h)
    } else if v > top - h {
        (3.0 * f(v) - 4.0 * f(v - h) + f(v - 2.0 * h)) / (2.0 * h)
    } else {
        (f(v + h) - f(v - h)) / (2.0 * h)
    }
}

impl SelfTable {
    fn build(rho: f64) -> Self {
        let mut de = [0.0; SELF_NODES + 1];
        let mut dt = [0.0; SELF_NODES + 1];
        let fe = |v: f64| ring_on_ecc(rho, v);
        let ft = |v: f64| ring_on_tilt(rho, v);
        // Nodes in the square root of the amplitude, so they crowd at small e
        // and tilt, where most worlds sit and the shift bends fastest for a
        // near neighbour (a chord over even steps overstated Venus's own rate
        // by 2 percent); the last sits just short of x^2 = 2 and y^2 = 4.
        let ex = |i: usize| node(i, X2_TOP);
        let ty = |i: usize| node(i, Y2_TOP);
        let e0 = slope(&fe, 0.0, X2_TOP);
        let t0 = slope(&ft, 0.0, Y2_TOP);
        for i in 0..=SELF_NODES {
            de[i] = slope(&fe, ex(i), X2_TOP) - e0;
            dt[i] = slope(&ft, ty(i), Y2_TOP) - t0;
        }
        SelfTable { de, dt }
    }

    /// The own-rate shift per unit (G m / a) at eccentricity amplitude x^2.
    pub fn ecc(&self, x2: f64) -> f64 {
        lerp(&self.de, x2, X2_TOP)
    }

    /// The same for the mutual tilt, y^2.
    pub fn tilt(&self, y2: f64) -> f64 {
        lerp(&self.dt, y2, Y2_TOP)
    }
}

/// Node i of a table over [0, top): even in the square root of the amplitude.
fn node(i: usize, top: f64) -> f64 {
    let u = i as f64 / (SELF_NODES as f64 + 0.5);
    top * u * u
}

/// The table at amplitude `v`, straight between the nodes either side (in v).
fn lerp(t: &[f64; SELF_NODES + 1], v: f64, top: f64) -> f64 {
    let v = v.clamp(0.0, node(SELF_NODES, top));
    let u = m::sqrt(v / top) * (SELF_NODES as f64 + 0.5);
    let i = (m::floor(u) as usize).min(SELF_NODES - 1);
    let (lo, hi) = (node(i, top), node(i + 1, top));
    t[i] + (t[i + 1] - t[i]) * ((v - lo) / (hi - lo))
}

/// Step of the kept tables' grid in ln(rho): a part in a hundred of rho.
const LN_RHO_STEP: f64 = 0.01;

/// The table at grid point `key` (rho = exp(key LN_RHO_STEP)), built once and
/// kept: it depends on nothing else. The keep is a cache of a pure function,
/// so what it holds never changes an answer.
fn grid_table(key: i64) -> Arc<SelfTable> {
    static KEPT: Mutex<BTreeMap<i64, Arc<SelfTable>>> = Mutex::new(BTreeMap::new());
    if let Some(t) = KEPT.lock().ok().and_then(|k| k.get(&key).cloned()) {
        return t;
    }
    let t = Arc::new(SelfTable::build(m::exp(key as f64 * LN_RHO_STEP)));
    if let Ok(mut k) = KEPT.lock() {
        if k.len() >= 8192 {
            k.clear();
        }
        k.insert(key, t.clone());
    }
    t
}

/// The table for a ring at `rho` (in units of the world's own radius): the
/// kept grid tables either side, blended linearly in ln(rho). Every system
/// draws on the same few thousand grid points, so formation's population
/// runs and a star's mass loss (which widens every orbit alike) build almost
/// nothing new; the tables vary smoothly with rho away from rho = 1, where
/// the orbits would cross anyway.
pub fn self_table(rho: f64) -> SelfTable {
    let u = m::ln(rho) / LN_RHO_STEP;
    let lo = m::floor(u);
    let f = u - lo;
    let (a, b) = (grid_table(lo as i64), grid_table(lo as i64 + 1));
    let mut t = SelfTable {
        de: [0.0; SELF_NODES + 1],
        dt: [0.0; SELF_NODES + 1],
    };
    for i in 0..=SELF_NODES {
        t.de[i] = a.de[i] + (b.de[i] - a.de[i]) * f;
        t.dt[i] = a.dt[i] + (b.dt[i] - a.dt[i]) * f;
    }
    t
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
        Self::build(star_mass, ps, true)
    }

    /// The same without the own-rate shifts: first-order Laplace-Lagrange
    /// with relativity, the theory that classical secular solutions (Brouwer
    /// and van Woerkom 1950) are compared with.
    pub fn linear(star_mass: f64, ps: &[Planet]) -> Self {
        Self::build(star_mass, ps, false)
    }

    fn build(star_mass: f64, ps: &[Planet], own_rates: bool) -> Self {
        let n = ps.len();
        let mut a = vec![vec![0.0; n]; n];
        let mut b = vec![vec![0.0; n]; n];
        // Each pair's own-rate table and its scale. The tilt terms go by pair,
        // on the mutual tilt, so the invariable plane stays a mode of zero
        // frequency (the total angular momentum is kept).
        let mut selfs: Vec<Vec<Option<RingSelf>>> = vec![vec![None; n]; n];
        for j in 0..n {
            let nj = m::sqrt(G_AU * (star_mass + ps[j].mass) / (ps[j].a * ps[j].a * ps[j].a));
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
                // Own rates at all orders from this ring (`self_table`):
                // the shift is 2 dR/d(x^2) / (n a^2), R per unit G m / a.
                let gm = G_AU * ps[k].mass;
                let na2 = nj * ps[j].a * ps[j].a;
                selfs[j][k] = Some((self_table(ps[k].a / ps[j].a), 2.0 * gm / (ps[j].a * na2)));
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
        // Mean squared amplitude of each world (and mutual tilt of each pair)
        // over its cycle, settled by a fixed number of passes, each moving
        // 1/(pass + 1) of the way: the running mean of the answers, which
        // settles where plain repetition swings about a resonance. The first
        // pass has no own-rate shift, so the answer reads only the size of
        // each mode, never where the orbits are in their cycle: starting from
        // the present e (as T1b did) made each rebuild of the modes depend on
        // the phase, and the ageing engine, which rebuilds them every step,
        // walked a 0.01 Earth-mass world to e 0.87 that the theory itself
        // never takes past 0.27 (sunlike 3).
        let mut x2: Vec<f64> = vec![0.0; n];
        let mut y2: Vec<Vec<f64>> = vec![vec![0.0; n]; n];
        let mut out = (vec![], vec![], vec![], vec![]);
        for pass in 0..=SETTLE_PASSES {
            let mut ae = a.clone();
            let mut bi = b.clone();
            for j in 0..n {
                let x2j = x2[j].min(X2_TOP);
                let s1e2 = 1.0 - 0.5 * x2j;
                ae[j][j] += gr_precession(star_mass + ps[j].mass, ps[j].a, s1e2 * s1e2);
                for k in 0..n {
                    if let (true, Some((tab, scale))) = (own_rates, &selfs[j][k]) {
                        ae[j][j] += scale * tab.ecc(x2j);
                        let t = scale * tab.tilt(y2[j][k]);
                        bi[j][j] += t;
                        bi[j][k] -= t;
                    }
                }
            }
            let (g, ve) = jacobi(sym(&ae));
            let (f, vi) = jacobi(sym(&bi));
            if pass < SETTLE_PASSES {
                // Four plain passes from the linear answer, then the running
                // mean of the rest (the early answers would weigh it down).
                let step = if pass < 4 {
                    1.0
                } else {
                    1.0 / (pass as f64 - 2.0)
                };
                let ux = mode_shares(&w, &ve, &xs);
                let uy = mode_shares(&w, &vi, &ys);
                for j in 0..n {
                    let mx: f64 = ux[j].iter().map(|(r, i)| r * r + i * i).sum();
                    x2[j] += (mx.min(X2_TOP) - x2[j]) * step;
                    for k in 0..n {
                        let my: f64 = uy[j]
                            .iter()
                            .zip(&uy[k])
                            .map(|(a, b)| (a.0 - b.0) * (a.0 - b.0) + (a.1 - b.1) * (a.1 - b.1))
                            .sum();
                        y2[j][k] += (my.min(Y2_TOP) - y2[j][k]) * step;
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

    /// Each world's share of each eccentricity mode, as a size in Poincare's
    /// x (world by row, mode by column).
    pub fn shares(&self, ps: &[Planet]) -> Vec<Vec<f64>> {
        let (xs, _) = canonical(ps);
        mode_shares(&self.weights, &self.ve, &xs)
            .iter()
            .map(|sh| sh.iter().map(|(r, i)| m::sqrt(r * r + i * i)).collect())
            .collect()
    }

    /// The largest eccentricity each world reaches over its secular cycles:
    /// its modes' shares add in size when their phases line up, which
    /// quasi-periodic motion brings about in time (x_max = sum of |share|).
    /// A world whose shares sum past x^2 = 2 has no orbit there: secular
    /// change would take its angular momentum through zero, so it reaches
    /// e = 1 (it crosses its neighbours or the star first).
    pub fn reach(&self, ps: &[Planet]) -> Vec<f64> {
        self.shares(ps)
            .iter()
            .map(|sh| {
                let x: f64 = sh.iter().sum();
                let xx = x * x;
                if xx >= 2.0 {
                    1.0
                } else {
                    m::sqrt(xx * (1.0 - 0.25 * xx))
                }
            })
            .collect()
    }

    /// For each neighbour pair (j, j + 1) in the order given, the largest the
    /// difference of their eccentricity vectors, each times its semi-major
    /// axis, can grow: |a_o e_o - a_i e_i| (au), every mode's share of it
    /// added in size. Two orbits cross only where this passes a_o - a_i (to
    /// first order in e): neighbours that share a mode swing together, so a
    /// pair can be safe though each world alone reaches far (Laskar and Petit
    /// 2017 judge crossing the same way, by the pair).
    pub fn pair_reach(&self, ps: &[Planet]) -> Vec<f64> {
        let (xs, _) = canonical(ps);
        let sh = mode_shares(&self.weights, &self.ve, &xs);
        (0..ps.len().saturating_sub(1))
            .map(|j| {
                let (ai, ao) = (ps[j].a, ps[j + 1].a);
                sh[j]
                    .iter()
                    .zip(&sh[j + 1])
                    .map(|(i, o)| {
                        let (r, im) = (ao * o.0 - ai * i.0, ao * o.1 - ai * i.1);
                        m::sqrt(r * r + im * im)
                    })
                    .sum()
            })
            .collect()
    }

    /// The largest tilt each world reaches to the reference plane, radians,
    /// from its inclination modes' shares added in size (y = 2 sin(I/2) on a
    /// near-circular orbit); pi where they would sum past y = 2.
    pub fn tilt_reach(&self, ps: &[Planet]) -> Vec<f64> {
        let (_, ys) = canonical(ps);
        mode_shares(&self.weights, &self.vi, &ys)
            .iter()
            .map(|sh| {
                let y: f64 = sh.iter().map(|(r, i)| m::sqrt(r * r + i * i)).sum();
                if y >= 2.0 {
                    m::PI
                } else {
                    2.0 * m::asin(0.5 * y)
                }
            })
            .collect()
    }

    /// Years for each world's two largest eccentricity modes to come into
    /// line from any start: half their beat period, pi / |g_a - g_b|. Zero
    /// for a world one mode carries alone (its e hardly changes).
    pub fn line_up_years(&self, ps: &[Planet]) -> Vec<f64> {
        self.shares(ps)
            .iter()
            .map(|sh| {
                let mut idx: Vec<usize> = (0..sh.len()).collect();
                idx.sort_by(|a, b| sh[*b].total_cmp(&sh[*a]).then(a.cmp(b)));
                match idx.as_slice() {
                    [a, b, ..] if sh[*b] > 0.01 * sh[*a] => {
                        let dg = (self.g[*a] - self.g[*b]).abs();
                        if dg > 0.0 {
                            m::PI / dg
                        } else {
                            f64::INFINITY
                        }
                    }
                    _ => 0.0,
                }
            })
            .collect()
    }

    /// The planets after `dt` years (a and mass unchanged).
    pub fn advance(&self, ps: &[Planet], dt: f64) -> Vec<Planet> {
        let (xs, ys) = canonical(ps);
        let x2 = Self::evolve(&self.weights, &self.g, &self.ve, &xs, dt);
        let y2 = Self::evolve(&self.weights, &self.f, &self.vi, &ys, dt);
        ps.iter()
            .zip(x2.iter().zip(&y2))
            .map(|(p, ((k, h), (q, pp)))| {
                // A state past x^2 = 2, or with sin(I/2) past 1, has no orbit:
                // linear theory has taken the angular momentum through zero.
                // That orbit is radial, e = 1, and falls to the star (the
                // ageing engine says so); its tilt is not read from the
                // overflowing y, which is where a 180 degree tilt came from.
                let xx = k * k + h * h;
                let yy = q * q + pp * pp;
                let s1e2 = 1.0 - 0.5 * xx;
                // y = 2 sin(I/2) (1 - e^2)^(1/4).
                let si2 = if s1e2 > 0.0 {
                    yy / (4.0 * s1e2)
                } else {
                    f64::INFINITY
                };
                if si2 > 1.0 {
                    return Planet {
                        e: 1.0,
                        varpi: m::atan2(*h, *k),
                        ..*p
                    };
                }
                Planet {
                    e: m::sqrt(xx * (1.0 - 0.25 * xx)),
                    varpi: m::atan2(*h, *k),
                    i: 2.0 * m::asin(m::sqrt(si2)),
                    node: m::atan2(*pp, *q),
                    ..*p
                }
            })
            .collect()
    }
}

/// A ring's own-rate table and its scale.
type RingSelf = (SelfTable, f64);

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
