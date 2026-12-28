//! The secular build does no sum twice and no sweep that changes nothing, and
//! answers to the bit as if it did.

use crate::secular::{jacobi, laplace};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};

fn draws(stream: &str) -> Draws {
    Draws::new(
        Seed::from_text("secular-once"),
        Address::universe("secular-once").unwrap(),
        Stream::new(stream).unwrap(),
    )
}

/// One coefficient by itself, as each was summed before.
fn apart(s: f64, j: f64, alpha: f64) -> f64 {
    let n = 1024;
    let mut sum = 0.0;
    for k in 0..n {
        let psi = 2.0 * m::PI * k as f64 / n as f64;
        sum += m::cos(j * psi) / m::pow(1.0 - 2.0 * alpha * m::cos(psi) + alpha * alpha, s);
    }
    2.0 * sum / n as f64
}

#[test]
fn a_pair_of_laplace_coefficients_is_the_two_apart() {
    let d = draws("test.laplace.v1");
    let near = [0.0, 1.0e-9, 0.5, 0.999, 1.0 - 1.0e-12, 1.0];
    for al in near.into_iter().chain((0..300).map(|i| d.unit(i))) {
        let [one, two] = laplace(1.5, [1.0, 2.0], al);
        assert_eq!(one.to_bits(), apart(1.5, 1.0, al).to_bits(), "{al}");
        assert_eq!(two.to_bits(), apart(1.5, 2.0, al).to_bits(), "{al}");
    }
}

/// One sweep, as `jacobi` always made sixty of.
#[allow(clippy::needless_range_loop)] // the same loops, as written there
fn sweep(a: &mut [Vec<f64>], v: &mut [Vec<f64>]) {
    let n = a.len();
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

#[test]
fn stopping_jacobi_at_a_still_sweep_changes_no_bit() {
    let d = draws("test.jacobi.v1");
    let mut k = 0;
    let mut next = || {
        k += 1;
        d.unit(k)
    };
    for case in 0..400 {
        let n = 1 + case % 9;
        let mut a = vec![vec![0.0; n]; n];
        for (i, j) in (0..n).flat_map(|i| (i..n).map(move |j| (i, j))) {
            // Rates of worlds near and far, over many powers of ten; some pairs apart.
            let size = m::pow(10.0, -12.0 * next());
            let x = if next() < 0.1 {
                0.0
            } else {
                (next() - 0.5) * size
            };
            (a[i][j], a[j][i]) = (x, x);
        }
        let (vals, vecs) = jacobi(a.clone());
        let mut v = vec![vec![0.0; n]; n];
        for (i, row) in v.iter_mut().enumerate() {
            row[i] = 1.0;
        }
        for _ in 0..60 {
            sweep(&mut a, &mut v);
        }
        for i in 0..n {
            assert_eq!(vals[i].to_bits(), a[i][i].to_bits(), "case {case}");
            for j in 0..n {
                assert_eq!(vecs[i][j].to_bits(), v[i][j].to_bits(), "case {case}");
            }
        }
    }
}
