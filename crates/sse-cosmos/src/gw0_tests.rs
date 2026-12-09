//! GW0: measure the web's signal before anything is wired (design section
//! 11). `the_web_s_numbers_are_pure` runs always; `gw0_report` is the
//! measurement over the 125 cells round the origin (run with --ignored
//! --nocapture); its numbers go in the package log GW0.

use crate::haloes::{Halo, HaloParams, Haloes};
use crate::supply::web_numbers;
use crate::web::{Cache, Environment};
use sse_core::math as m;
use sse_core::{Address, Seed};

fn haloes<'a>(w: &'a crate::gh3_tests::World) -> Haloes<'a> {
    Haloes {
        cosmo: &w.c,
        web: &w.w,
        params: HaloParams::default(),
        seed: Seed::from_text("gw0"),
        universe: Address::universe("gw0").unwrap(),
    }
}

#[test]
fn the_web_s_numbers_are_pure() {
    let w = crate::gh3_tests::world();
    let hs = haloes(&w);
    let cell = hs.cell_lean([0, 0, 0]);
    let some: Vec<&Halo> = cell.haloes.iter().take(6).collect();
    assert!(!some.is_empty());
    // Same numbers alone, in a shared cache, and in reverse order.
    let alone: Vec<_> = some
        .iter()
        .map(|h| web_numbers(&hs, &mut Cache::default(), h))
        .collect();
    let mut cache = Cache::default();
    let mut back: Vec<_> = some
        .iter()
        .rev()
        .map(|h| web_numbers(&hs, &mut cache, h))
        .collect();
    back.reverse();
    assert_eq!(alone, back);
    for n in &alone {
        // Eigenvalues sum to delta and come largest first.
        for s in &n.shells {
            assert!(
                (s.lambda.iter().sum::<f64>() - s.delta).abs() < 1.0e-6 * (1.0 + s.delta.abs())
            );
            assert!(s.lambda[0] >= s.lambda[1] && s.lambda[1] >= s.lambda[2]);
        }
        // The walk's mass never falls.
        assert!(n
            .walk
            .windows(2)
            .all(|p| p[1].1 >= p[0].1 && p[1].0 >= p[0].0));
    }
}

/// Scale factor at growth D (bisection; D rises with a).
fn a_of_growth(c: &crate::cosmology::Cosmology, d: f64) -> f64 {
    let (mut lo, mut hi) = (1.0e-4_f64, 4.0_f64);
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if c.growth(mid) < d {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

fn median(v: &mut [f64]) -> f64 {
    if v.is_empty() {
        return f64::NAN;
    }
    v.sort_by(f64::total_cmp);
    v[v.len() / 2]
}

/// Spread as half the 16 to 84 per cent range.
fn spread(v: &mut [f64]) -> f64 {
    if v.len() < 3 {
        return f64::NAN;
    }
    v.sort_by(f64::total_cmp);
    let q = |f: f64| v[((v.len() - 1) as f64 * f) as usize];
    0.5 * (q(0.84) - q(0.16))
}

/// One halo in the report: log M, walk mass over catalogue mass, stalled,
/// walk z_half, Correa z_half, class, e of the next shell, its margin, cell delta_l.
type Row = (f64, f64, bool, f64, f64, Environment, f64, f64, f64);

#[test]
#[ignore]
#[allow(clippy::disallowed_methods)]
fn gw0_report() {
    let w = crate::gh3_tests::world();
    let hs = haloes(&w);
    let c = &w.c;
    let gp = crate::galaxy::GalaxyParams::default();
    let bins: [(f64, f64, &str); 4] = [
        (10.5, 11.5, "1e10.5-1e11.5"),
        (11.5, 12.5, "1e11.5-1e12.5"),
        (12.5, 13.5, "1e12.5-1e13.5"),
        (13.5, 16.0, "above 1e13.5"),
    ];
    // Per halo: (log M, walk mass ratio, stalled, z_half walk, z_half Correa median, env, e_next).
    let mut rows: Vec<Row> = vec![];
    let mut lumpy: Vec<(f64, f64)> = vec![];
    let mut inside = (0usize, 0usize);
    let mut cost = std::time::Duration::ZERO;
    let mut timed = 0usize;
    for d in 0..=2 {
        for idx in crate::home::shell(d) {
            let cell = hs.cell_lean(idx);
            lumpy.push((cell.delta_l, cell.halo_mass / cell.mass));
            let mut cache = Cache::default();
            let big: Vec<&Halo> = cell.haloes.iter().filter(|h| h.mass >= 3.0e10).collect();
            // Satellites today: inside a bigger catalogued halo's virial radius.
            let places: Vec<[f64; 3]> = big
                .iter()
                .map(|h| hs.place(&mut cache, h, 1.0).position)
                .collect();
            for (i, h) in big.iter().enumerate() {
                inside.1 += 1;
                let sat = big.iter().enumerate().any(|(j, o)| {
                    if o.mass <= h.mass {
                        return false;
                    }
                    // R_200c today, kpc (comoving and physical agree at a = 1).
                    let r_mpc = gp.virial(c, o.mass, 1.0).0 / 1.0e3;
                    let dd: f64 = (0..3)
                        .map(|k| (places[i][k] - places[j][k]) * (places[i][k] - places[j][k]))
                        .sum();
                    m::sqrt(dd) < r_mpc
                });
                inside.0 += usize::from(sat);
            }
            for h in big {
                let lm = m::log10(h.mass);
                if lm < 10.5 {
                    continue;
                }
                let t0 = std::time::Instant::now();
                let n = web_numbers(&hs, &mut cache, h);
                cost += t0.elapsed();
                timed += 1;
                let zw = n
                    .half_growth
                    .map_or(f64::NAN, |g| 1.0 / a_of_growth(c, g) - 1.0);
                let zc = crate::haloes::half_mass_z(&hs.median(h.mass, "gw0"));
                let stalled = n.stall_growth.is_some() && n.e_next >= crate::supply::E_MAX;
                rows.push((
                    lm,
                    n.walk_mass / h.mass,
                    stalled,
                    zw,
                    zc,
                    n.environment,
                    n.e_next,
                    n.margin_next,
                    cell.delta_l,
                ));
            }
        }
    }
    println!(
        "GW0: {} haloes above 1e10.5 in 125 cells; web numbers {:.2} ms a halo (native, shared cell cache)",
        rows.len(),
        cost.as_secs_f64() * 1.0e3 / timed.max(1) as f64
    );
    println!(
        "satellites today: {} of {} haloes above 3e10 sit inside a bigger catalogued one's R_200c",
        inside.0, inside.1
    );
    for (lo, hi, name) in bins {
        let sel: Vec<_> = rows.iter().filter(|r| r.0 >= lo && r.0 < hi).collect();
        if sel.is_empty() {
            continue;
        }
        let nn = sel.len() as f64;
        let mut ratio: Vec<f64> = sel
            .iter()
            .filter(|r| r.1 > 0.0)
            .map(|r| m::log10(r.1))
            .collect();
        let collapsed = ratio.len() as f64 / nn;
        let stalled = sel.iter().filter(|r| r.2).count() as f64 / nn;
        let mut zw: Vec<f64> = sel
            .iter()
            .map(|r| r.3)
            .filter(|z| z.is_finite())
            .map(|z| m::ln(1.0 + z))
            .collect();
        let mut zc: Vec<f64> = sel.iter().map(|r| m::ln(1.0 + r.4)).collect();
        let mut e: Vec<f64> = sel.iter().map(|r| r.6).filter(|e| e.is_finite()).collect();
        println!(
            "{name}: n {} | walk collapsed by today {:.2}, log10(walk/catalogue) median {:.2} spread {:.2} | stalled {:.2} | e_next median {:.2} | ln(1+z_half) walk median {:.2} spread {:.2}, Correa median {:.2}",
            sel.len(), collapsed, median(&mut ratio.clone()), spread(&mut ratio), stalled,
            median(&mut e), median(&mut zw.clone()), spread(&mut zw), median(&mut zc)
        );
        for env in [
            Environment::Void,
            Environment::Sheet,
            Environment::Filament,
            Environment::Knot,
        ] {
            let es: Vec<_> = sel.iter().filter(|r| r.5 == env).collect();
            if es.len() < 5 {
                continue;
            }
            let mut z: Vec<f64> = es
                .iter()
                .map(|r| r.3)
                .filter(|z| z.is_finite())
                .map(|z| m::ln(1.0 + z))
                .collect();
            let st = es.iter().filter(|r| r.2).count() as f64 / es.len() as f64;
            let mut mg: Vec<f64> = es.iter().map(|r| r.7).collect();
            let below = mg.iter().filter(|x| **x < 0.0).count() as f64 / mg.len() as f64;
            println!("    {env:?}: n {} stalled {:.2} ln(1+z_half) walk median {:.2} margin median {:.2} (share below 0: {:.2})", es.len(), st, median(&mut z), median(&mut mg), below);
        }
    }
    // Does the margin follow the cell's overdensity (Spearman, small haloes)?
    let small: Vec<(f64, f64)> = rows
        .iter()
        .filter(|r| r.0 < 11.5)
        .map(|r| (r.7, r.8))
        .collect();
    let rank = |k: usize| {
        let mut idx: Vec<usize> = (0..small.len()).collect();
        idx.sort_by(|&a, &b| {
            let (x, y) = if k == 0 {
                (small[a].0, small[b].0)
            } else {
                (small[a].1, small[b].1)
            };
            x.total_cmp(&y)
        });
        let mut r = vec![0.0; small.len()];
        for (i, &j) in idx.iter().enumerate() {
            r[j] = i as f64;
        }
        r
    };
    let (ra, rb) = (rank(0), rank(1));
    let nn = small.len() as f64;
    let d2: f64 = ra.iter().zip(&rb).map(|(a, b)| (a - b) * (a - b)).sum();
    println!(
        "margin against cell delta_l, small haloes: Spearman {:.2}",
        1.0 - 6.0 * d2 / (nn * (nn * nn - 1.0))
    );
    lumpy.sort_by(|a, b| a.0.total_cmp(&b.0));
    let third = lumpy.len() / 3;
    for (k, part) in lumpy.chunks(third.max(1)).enumerate() {
        let dl: f64 = part.iter().map(|p| p.0).sum::<f64>() / part.len() as f64;
        let f: f64 = part.iter().map(|p| p.1).sum::<f64>() / part.len() as f64;
        println!(
            "cells tercile {k}: mean delta_l {dl:.2}, share of matter in catalogued haloes {f:.3}"
        );
    }
}
