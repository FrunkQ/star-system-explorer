//! AM0: why the orbits a halo swallowed add up to more spin than simulated
//! haloes have (angular momentum account design, package AM0). An ignored
//! scoreboard, nothing tuned:
//! `cargo test -p sse-cosmos am0_report -- --ignored --nocapture`.
//!
//! Simulated haloes: λ' median 0.035 to 0.045, spread in ln λ' about 0.5
//! (Bullock et al. 2001, doi:10.1086/321477).

use crate::assembly::{tree, Level};
use crate::galaxy::GalaxyParams;
use crate::gh3_tests::{haloes, world};
use crate::infall::{infall, kms, OrbitParams};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};

/// Jiang, Cole, Sawala and Frenk 2015 (doi:10.1093/mnras/stv053), Table 2,
/// their 10¹² M☉ hosts: B of the radial share's spread, and the total
/// speed's γ, σ and μ, by the satellite's mass over the host's.
fn jiang(ratio: f64) -> [f64; 4] {
    if ratio < 0.005 {
        [0.049, 0.109, 0.077, 1.220]
    } else if ratio < 0.05 {
        [1.044, 0.098, 0.073, 1.181]
    } else {
        [2.878, 0.071, 0.091, 1.100]
    }
}

/// Radial share drawn from their eq. 12, P(x) ∝ exp(B x) - 1 on 0 to 1.
fn radial(b: f64, u: f64) -> f64 {
    let below = |x: f64| (m::exp(b * x) - 1.0) / b - x;
    let (mut lo, mut hi) = (0.0, 1.0);
    for _ in 0..50 {
        let mid = 0.5 * (lo + hi);
        if below(mid) < u * below(1.0) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

#[test]
#[ignore]
fn am0_report() {
    let w = world();
    let hs = haloes(&w, "am0");
    let gp = GalaxyParams::default();
    let flat = OrbitParams::default();
    for mass in [2.0e11, 1.0e12, 3.0e12] {
        // Orbits: flat ranges or Jiang's; centre: the host's or the pair's.
        let mut lam: [Vec<f64>; 4] = Default::default();
        let mut over = 0;
        let mut top = vec![];
        for i in 0..400 {
            let h = hs.median(mass, &format!("s{i}"));
            let t = tree(&w.c, hs.seed, &h, 0.0, &hs.params.assembly, Level::Chart).unwrap();
            if t.accreted_psi > 1.0 {
                over += 1;
            }
            let d = Draws::new(
                Seed::from_text("am0"),
                h.address.parse::<Address>().unwrap(),
                Stream::new("cosmos.test.am0.v1").unwrap(),
            );
            let mut sum = [[0.0; 3]; 4];
            let mut each = vec![];
            for (k, p) in t.progenitors.iter().enumerate() {
                let k = k as u64 * 8;
                let host = h.mass_at(p.z_infall);
                let ms = p.mass_at_infall_msun;
                let rest = (host - ms).max(0.0);
                let [b, ga, si, mu] = jiang(ms / host);
                let speed =
                    (mu + si * d.normal(k + 5) + ga * m::tan(m::PI * (d.unit(k + 7) - 0.5)))
                        .clamp(0.5, 2.0);
                for law in 0..2 {
                    let (v, r) = if law == 0 {
                        (0.9 + 0.5 * d.unit(k + 2), 0.3 + 0.7 * d.unit(k + 3))
                    } else {
                        (speed, radial(b, d.unit(k + 3)))
                    };
                    let op = OrbitParams {
                        speed_range: [v, v],
                        radial_range: [r, r],
                        ..flat.clone()
                    };
                    let u = [d.unit(k), d.unit(k + 1), 0.0, 0.0, d.unit(k + 4)];
                    let o = infall(
                        &w.c,
                        &gp,
                        &op,
                        host,
                        &p.address,
                        ms,
                        p.z_infall,
                        p.t_infall_gyr,
                        u,
                        None,
                    );
                    let (x, y) = (o.pos_kpc, o.vel_kpc_gyr);
                    let l = [
                        x[1] * y[2] - x[2] * y[1],
                        x[2] * y[0] - x[0] * y[2],
                        x[0] * y[1] - x[1] * y[0],
                    ];
                    for pair in 0..2 {
                        let mm = if pair == 0 { ms } else { ms * rest / host };
                        for q in 0..3 {
                            sum[law * 2 + pair][q] += mm * l[q];
                        }
                    }
                    if law == 0 {
                        each.push(ms * ms * (l[0] * l[0] + l[1] * l[1] + l[2] * l[2]));
                    }
                }
            }
            let (r, v) = gp.virial(&w.c, mass, 1.0);
            let unit = m::sqrt(2.0) * mass * v * kms() * r;
            for q in 0..4 {
                let s = sum[q];
                lam[q].push(m::sqrt(s[0] * s[0] + s[1] * s[1] + s[2] * s[2]) / unit);
            }
            each.sort_by(|a, b| b.total_cmp(a));
            let all: f64 = each.iter().sum();
            top.push(each.iter().take(3).sum::<f64>() / all.max(f64::MIN_POSITIVE));
        }
        let names = ["flat, host", "flat, pair", "Jiang, host", "Jiang, pair"];
        top.sort_by(f64::total_cmp);
        println!(
            "{mass:.0e}: over budget {over} of 400; three biggest carry {:.2} of the summed square",
            top[200]
        );
        for (n, v) in names.iter().zip(lam.iter_mut()) {
            v.sort_by(f64::total_cmp);
            let q = |p: f64| v[(399.0 * p) as usize];
            println!(
                "  {n:12} median {:.4}  ln spread {:.2}  above 0.1: {:.3}",
                q(0.5),
                0.5 * m::ln(q(0.84) / q(0.16)),
                v.iter().filter(|x| **x > 0.1).count() as f64 / 400.0
            );
        }
    }
}
