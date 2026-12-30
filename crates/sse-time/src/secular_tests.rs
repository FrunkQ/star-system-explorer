//! Secular theory kept in its range (thread "Fix orbits pumped past their
//! valid range"): the fourth-order ring terms against direct averages, and
//! the angular momentum deficit kept exactly.
use crate::secular::{Planet, Secular};
use sse_core::math as m;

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
fn ring_terms(aj: f64, ak: f64) -> (f64, f64, f64, f64) {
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

#[test]
fn ring_terms_match_laplace_lagrange() {
    // The fourth-order self terms' first-order parts are the classical
    // Laplace-Lagrange own rates: R = (G m' / a') (1/8) alpha b1 (e^2 - I^2)
    // for an inner world, (G m' / a) (1/8) alpha b1 (e^2 - I^2) for an outer.
    for (aj, ak) in [(1.0, 2.0), (5.2, 9.55), (10.0, 4.0), (0.39, 0.72)] {
        let (c2, _c4, d2, _d4) = ring_terms(aj, ak);
        let (al, a_out) = if aj < ak {
            (aj / ak, ak)
        } else {
            (ak / aj, aj)
        };
        let want = 0.125 * al * crate::secular::laplace(1.5, [1.0, 2.0], al)[0] / a_out;
        assert!(
            (c2 / want - 1.0).abs() < 1.0e-9,
            "{aj} {ak}: {c2} vs {want}"
        );
        assert!(
            (d2 / want + 1.0).abs() < 1.0e-9,
            "{aj} {ak}: {d2} vs {want}"
        );
    }
}

#[test]
fn ring_terms_fourth_order_against_direct_averages() {
    // c4 and d4 against the orbit average of the ring's potential worked out
    // directly (no series), at small e and I.
    let ring = |r: f64, z: f64, ak: f64| -> f64 {
        let n = 2048;
        let mut s = 0.0;
        for k in 0..n {
            let psi = 2.0 * m::PI * k as f64 / n as f64;
            s += 1.0 / m::sqrt(r * r + ak * ak - 2.0 * r * ak * m::cos(psi) + z * z);
        }
        -s / n as f64
    };
    let ecc = |aj: f64, ak: f64, e: f64| -> f64 {
        // Mean-anomaly average: dM = (1 - e cos E) dE.
        let n = 256;
        let mut s = 0.0;
        for k in 0..n {
            let ea = 2.0 * m::PI * k as f64 / n as f64;
            let w = 1.0 - e * m::cos(ea);
            s += ring(aj * w, 0.0, ak) * w;
        }
        -s / n as f64
    };
    let tilt = |aj: f64, ak: f64, si: f64| -> f64 {
        let ci = m::sqrt(1.0 - si * si);
        let n = 256;
        let mut s = 0.0;
        for k in 0..n {
            let u = 2.0 * m::PI * k as f64 / n as f64;
            let (x, y, z) = (aj * m::cos(u), aj * m::sin(u) * ci, aj * m::sin(u) * si);
            s += ring(m::hypot(x, y), z, ak);
        }
        -s / n as f64
    };
    for (aj, ak) in [(1.0, 2.0), (10.0, 4.85), (0.39, 0.72)] {
        let (c2, c4, d2, d4) = ring_terms(aj, ak);
        let h = 0.02;
        let fe = |e| ecc(aj, ak, e);
        let ft = |s| tilt(aj, ak, s);
        let c2n = (fe(h) - fe(0.0)) / (h * h);
        let c4n = (fe(2.0 * h) - 4.0 * fe(h) + 3.0 * fe(0.0)) / (12.0 * h * h * h * h);
        let d2n = (ft(h) - ft(0.0)) / (h * h);
        let d4n = (ft(2.0 * h) - 4.0 * ft(h) + 3.0 * ft(0.0)) / (12.0 * h * h * h * h);
        println!("{aj} {ak}: c2 {c2:.6e} {c2n:.6e} c4 {c4:.6e} {c4n:.6e} d2 {d2:.6e} {d2n:.6e} d4 {d4:.6e} {d4n:.6e}");
        assert!((c2n / c2 - 1.0).abs() < 0.01);
        assert!((d2n / d2 - 1.0).abs() < 0.01);
        assert!((c4n / c4 - 1.0).abs() < 0.03, "c4 {c4} vs {c4n}");
        assert!((d4n / d4 - 1.0).abs() < 0.03, "d4 {d4} vs {d4n}");
    }
}

#[test]
fn secular_change_keeps_the_angular_momentum_deficit() {
    // The deficit sum Lambda (1 - sqrt(1 - e^2) cos I), Lambda = m sqrt(a)
    // (in these units), is what secular change trades between worlds; in
    // Poincare's variables the theory keeps it exactly, at any e. A crowded
    // set with a large e and tilt, over many cycles.
    let ps: Vec<Planet> = [
        (3.0e-6, 0.4, 0.30, 0.2, 0.15, 1.0),
        (1.0e-5, 0.7, 0.05, 2.0, 0.02, 2.0),
        (3.0e-4, 2.0, 0.25, 4.0, 0.05, 4.5),
        (5.0e-5, 6.0, 0.40, 1.0, 0.30, 0.3),
    ]
    .iter()
    .map(|&(mass, a, e, varpi, i, node)| Planet {
        mass,
        a,
        e,
        varpi,
        i,
        node,
    })
    .collect();
    let amd = |ps: &[Planet]| -> f64 {
        ps.iter()
            .map(|p| p.mass * m::sqrt(p.a) * (1.0 - m::sqrt(1.0 - p.e * p.e) * m::cos(p.i)))
            .sum()
    };
    let sec = Secular::new(1.0, &ps);
    let c0 = amd(&ps);
    for k in 1..=50 {
        let q = sec.advance(&ps, f64::from(k) * 1.37e5);
        let c = amd(&q);
        assert!(
            (c / c0 - 1.0).abs() < 1.0e-9,
            "deficit {c} against {c0} at step {k}"
        );
    }
}

#[test]
fn ring_potential_is_the_direct_sum() {
    // The arithmetic-geometric mean form against the ring summed point by point.
    for (r, z, rho) in [
        (1.0, 0.0, 2.0),
        (1.0, 0.3, 0.6),
        (0.7, -0.2, 0.71),
        (3.0, 1.0, 1.0),
    ] {
        let n = 4096;
        let mut s = 0.0;
        for k in 0..n {
            let psi = 2.0 * m::PI * k as f64 / n as f64;
            s += 1.0 / m::sqrt(r * r + rho * rho - 2.0 * r * rho * m::cos(psi) + z * z);
        }
        let direct = -s / n as f64;
        let agm = crate::secular::ring_potential(r, z, rho);
        assert!(
            (agm / direct - 1.0).abs() < 1.0e-9,
            "{r} {z} {rho}: {agm} vs {direct}"
        );
    }
}

#[test]
fn all_order_averages_start_as_the_fourth_order_terms() {
    // At small amplitude the all-orders averages are the fourth-order series:
    // in Poincare's variables R = c2 x^2 + (c4 - c2/4) x^4 (the same for the
    // tilt with d2, d4 and y^2 = 4 sin^2(I/2)).
    use crate::secular::{ring_on_ecc, ring_on_tilt};
    for (aj, ak) in [(1.0, 2.0), (10.0, 4.85), (0.39, 0.72), (0.233, 0.342)] {
        let (c2, c4, d2, d4) = ring_terms(aj, ak);
        // ring_terms is per au with the world at aj; the averages at radius 1.
        let (c2, c4, d2, d4) = (c2 * aj, c4 * aj, d2 * aj, d4 * aj);
        let rho = ak / aj;
        let v = 0.001;
        let q2 = |f: &dyn Fn(f64) -> f64| (f(2.0 * v) - 2.0 * f(v) + f(0.0)) / (2.0 * v * v);
        let q1 = |f: &dyn Fn(f64) -> f64| (4.0 * f(v) - f(2.0 * v) - 3.0 * f(0.0)) / (2.0 * v);
        let fe = |x: f64| ring_on_ecc(rho, x);
        let ft = |y: f64| ring_on_tilt(rho, y);
        println!(
            "{aj} {ak}: c2 {:.5} {c2:.5} q {:.5} {:.5}; d2 {:.5} {d2:.5} q {:.5} {:.5}",
            q1(&fe),
            q2(&fe),
            c4 - 0.25 * c2,
            q1(&ft),
            q2(&ft),
            d4 - 0.25 * d2
        );
        assert!((q1(&fe) / c2 - 1.0).abs() < 0.01);
        assert!((q1(&ft) / d2 - 1.0).abs() < 0.01);
        assert!((q2(&fe) / (c4 - 0.25 * c2) - 1.0).abs() < 0.02);
        assert!((q2(&ft) / (d4 - 0.25 * d2) - 1.0).abs() < 0.02);
    }
}
