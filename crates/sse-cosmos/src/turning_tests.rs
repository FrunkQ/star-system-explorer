//! AM1: a galaxy's books of turning close, and agree with its own history.

use crate::accounts::UNIT_MSUN;
use crate::galaxy::GalaxyParams;
use crate::gh3_tests::{fed, haloes, world, World};
use crate::turning::{self, turn_of, Turning, POOLS, UNIT_TURN};
use sse_core::{Address, Seed};
use sse_resolve::books::{Account, Books};
use sse_resolve::harness::two_ends;
use sse_resolve::Levels;

fn rows() -> Levels {
    Levels::load(
        &[sse_builtin::text("packs/base-cosmos/levels.json")],
        &|_| true,
    )
    .unwrap()
}

fn kept(w: &World, seed: &str, mass: f64, name: &str) -> (crate::feed::Fed, Turning, Books) {
    let f = fed(w, seed, mass, name);
    let h = haloes(w, seed).median(mass, name);
    let gp = GalaxyParams::default();
    let (t, b) = turning::books(
        &w.c,
        &gp,
        &h,
        &f,
        &crate::rings::RingParams::default(),
        Seed::from_text(seed),
    )
    .unwrap();
    assert_eq!(
        t,
        turning::of(
            &w.c,
            &gp,
            &h,
            &f,
            &crate::rings::RingParams::default(),
            Seed::from_text(seed)
        )
    );
    (f, t, b)
}

/// The galaxy engine's row names the stages a galaxy goes through, in order.
#[test]
fn the_engine_row_is_what_a_galaxy_runs() {
    let w = world();
    let (f, t, _) = kept(&w, "am1", 2.0e11, "s0");
    let ran = [
        ("supply", f.galaxy.history.last().unwrap().halo > 0.0),
        ("tree", !f.tree.progenitors.is_empty()),
        ("companions", !f.members.is_empty()),
        ("growth", f.galaxy.now.stars > 0.0),
        ("books", !t.rows.is_empty()),
    ];
    let row = sse_physics::starts::engine(sse_physics::starts::GALAXY).unwrap();
    let (last, own) = row.stages.split_last().unwrap();
    assert_eq!(
        own.iter().map(|s| s.id).collect::<Vec<_>>(),
        ran.map(|r| r.0)
    );
    assert!(ran.iter().all(|r| r.1), "{ran:?}");
    assert_eq!(last.id, "sse.base.galaxy-turning");
}

/// Read by hand: `cargo test --release -p sse-cosmos am1_report -- --ignored --nocapture`.
#[test]
#[ignore]
fn am1_report() {
    let w = world();
    for mass in [2.0e11, 1.0e12, 3.0e12] {
        let mut each: Vec<Vec<f64>> = vec![];
        for i in 0..20 {
            let name = format!("s{i}");
            let (f, t, b) = kept(&w, "am1", mass, &name);
            let r = t.rows.last().unwrap();
            let n = &f.galaxy.now;
            let a = 1.0 / (1.0 + n.z);
            let (edge, v) = GalaxyParams::default().virial(&w.c, n.halo, a);
            let halo = &r.pools[1];
            let lam =
                turn_of(halo) * UNIT_TURN / (2f64.sqrt() * halo[0] as f64 * UNIT_MSUN * edge * v);
            let size = r.disc_gross * UNIT_TURN / (2.0 * r.pools[4][0] as f64 * UNIT_MSUN * v);
            let off: i64 = t.brought.iter().map(|b| b.beyond).sum();
            let bary = (r.pools[3][0] + r.pools[4][0] + r.pools[5][0] + r.pools[6][0]) as f64;
            each.push(vec![
                lam,
                size / n.disc_kpc,
                off as f64 / bary,
                b.transfers().count() as f64,
                t.brought.len() as f64,
                turn_of(&r.pools[4]) / r.disc_gross,
                (r.pools[3][0] as f64 * UNIT_MSUN) / n.gas,
                (r.pools[4][0] + r.pools[5][0] + r.pools[6][0]) as f64 * UNIT_MSUN / n.stars,
                r.pools[5][0] as f64 * UNIT_MSUN / n.bulge.max(1.0),
                r.pools[7][0] as f64 * UNIT_MSUN / f.galaxy.ejected_now.max(1.0),
                (0..POOLS.len())
                    .map(|p| r.pools[p][0].min(0))
                    .skip(1)
                    .sum::<i64>() as f64,
            ]);
        }
        println!("{mass:.0e}");
        for (q, n) in [
            "halo spin",
            "disc over today's",
            "beyond",
            "lines",
            "companions",
            "one way",
            "gas ok",
            "stars ok",
            "bulge ok",
            "out ok",
            "below zero",
        ]
        .iter()
        .enumerate()
        {
            let mut v: Vec<f64> = each.iter().map(|e| e[q]).collect();
            v.sort_by(f64::total_cmp);
            println!(
                "  {n:18} {:.4} {:.4} {:.4}  ({:.4} to {:.4})",
                v[3], v[10], v[16], v[0], v[19]
            );
        }
    }
    // What it costs beside growing the galaxy (read, not held).
    let clock = |name: &str, run: &mut dyn FnMut()| {
        let before = std::fs::read_to_string("/proc/thread-self/schedstat").unwrap_or_default();
        run();
        let after = std::fs::read_to_string("/proc/thread-self/schedstat").unwrap_or_default();
        let ns = |s: &str| s.split(' ').next().and_then(|x| x.parse::<f64>().ok());
        if let (Some(a), Some(b)) = (ns(&before), ns(&after)) {
            println!("{name}: {:.2} ms", (b - a) / 1e6);
        }
    };
    let h = haloes(&w, "am1").median(1.0e12, "s1");
    let mut f = None;
    clock("grow", &mut || f = Some(fed(&w, "am1", 1.0e12, "s1")));
    let (f, gp, seed) = (f.unwrap(), GalaxyParams::default(), Seed::from_text("am1"));
    clock("books", &mut || {
        drop(turning::of(
            &w.c,
            &gp,
            &h,
            &f,
            &crate::rings::RingParams::default(),
            seed,
        ))
    });
    clock("every line", &mut || {
        drop(turning::books(
            &w.c,
            &gp,
            &h,
            &f,
            &crate::rings::RingParams::default(),
            seed,
        ))
    });
}

/// The books close to the unit at every date, for galaxies of three sizes:
/// what the web gave is what the galaxy and its companions hold, in matter
/// and along each axis, and nobody spent what they did not have.
#[test]
fn a_galaxy_never_makes_or_loses_turning() {
    let w = world();
    let levels = rows();
    for (mass, name) in [(2.0e11, "s0"), (1.0e12, "s1"), (3.0e12, "s2")] {
        let (f, t, b) = kept(&w, "am1", mass, name);
        two_ends(&levels, &b).unwrap();
        let whole: Address = f.galaxy.halo.parse().unwrap();
        let last = t.rows.last().unwrap();
        let web = Account::new(&whole, POOLS[0]);
        for r in t.rows.iter().step_by(40).chain([last]) {
            let at = (r.t * crate::patch::GYR_S).round() as i64;
            let held = b.held(at, |a| *a != web);
            for (q, id) in turning::STOCKS.iter().enumerate() {
                let rows: i64 = r.pools[1..].iter().map(|p| p[q]).sum::<i64>() + r.orbits[q];
                assert_eq!(
                    held.get(*id).copied().unwrap_or(0),
                    i128::from(rows),
                    "{id}"
                );
                assert_eq!(rows, -r.pools[0][q], "{name} {id} at {}", r.t);
            }
        }
        // The galaxy's own history says the same of every pool it knows.
        let n = &f.galaxy.now;
        let near = |p: usize, msun: f64| {
            let off = last.pools[p][0] as f64 - msun / UNIT_MSUN;
            assert!(off.abs() < 60.0, "{name} {}: {off} units", POOLS[p]);
        };
        near(3, n.gas);
        near(5, n.bulge);
        near(7, f.galaxy.ejected_now);
        let halo_stars = f.galaxy.assembled.as_ref().unwrap().stellar_halo_msun;
        near(6, halo_stars);
        near(4, n.stars - n.bulge - halo_stars);
        // All the matter that ever came is the halo's mass, and no companion
        // gave more stars and gas than it had when it fell in.
        for b in &t.brought {
            assert_eq!(b.beyond, 0, "{name} {}", b.from);
        }
        let all = -last.pools[0][0] as f64 * UNIT_MSUN;
        assert!((all / n.halo - 1.0).abs() < 2.0e-3, "{name}");
    }
}

/// Absolute: haloes turn as simulated ones do, though nothing here was set
/// to make them. Bullock et al. 2001: middle 0.035, 0.045 with satellites.
#[test]
fn haloes_turn_as_simulated_ones() {
    let w = world();
    let gp = GalaxyParams::default();
    let mut spins: Vec<f64> = (0..15)
        .map(|i| {
            let (f, t, _) = kept(&w, "am1", 1.0e12, &format!("s{i}"));
            let halo = t.rows.last().unwrap().pools[1];
            let n = &f.galaxy.now;
            let (edge, v) = gp.virial(&w.c, n.halo, 1.0 / (1.0 + n.z));
            let msun = halo[0] as f64 * UNIT_MSUN;
            turn_of(&halo) * UNIT_TURN / (2f64.sqrt() * msun * edge * v)
        })
        .collect();
    spins.sort_by(f64::total_cmp);
    assert!((0.02..0.07).contains(&spins[7]), "{spins:?}");
}

/// AM2's first question, read by hand: how a galaxy's disc turns for its
/// stars, beside those measured (Posti et al. 2018, doi:10.1051/0004-6361/201833091).
#[test]
#[ignore]
fn am2_report() {
    let w = world();
    for mass in [1.0e11, 2.0e11, 1.0e12, 3.0e12] {
        let mut each: Vec<Vec<f64>> = vec![];
        for i in 0..20 {
            let (f, t, _) = kept(&w, "am1", mass, &format!("s{i}"));
            let r = t.rows.last().unwrap();
            let n = &f.galaxy.now;
            let (edge, v) = GalaxyParams::default().virial(&w.c, n.halo, 1.0 / (1.0 + n.z));
            let vr = n.v_c.max(v);
            let per = |p: usize| {
                turn_of(&r.pools[p]) * UNIT_TURN / (r.pools[p][0].max(1) as f64 * UNIT_MSUN)
            };
            let disc = r.disc_gross * UNIT_TURN / (r.pools[4][0].max(1) as f64 * UNIT_MSUN);
            let seen =
                sse_core::math::pow(10.0, 0.55 * (sse_core::math::log10(n.stars) - 11.0) + 3.34);
            // Stars, gas and both: Mancera Piña et al. 2021, table 2.
            let law = |a: f64, b: f64, p: &[usize]| {
                let msun = p.iter().map(|p| r.pools[*p][0]).sum::<i64>() as f64 * UNIT_MSUN;
                let j = p.iter().map(|p| turn_of(&r.pools[*p])).sum::<f64>() * UNIT_TURN;
                let want = a * (sse_core::math::log10(msun) - 10.0) + b;
                j / msun / sse_core::math::pow(10.0, want)
            };
            each.push(vec![
                law(0.53, 2.71, &[4]),
                law(1.02, 3.64, &[3]),
                law(0.60, 2.77, &[3, 4]),
                r.pools[3][0] as f64 / r.pools[4][0] as f64,
                sse_core::math::log10(n.stars),
                disc / seen,
                2.0 * n.disc_kpc * vr / seen,
                per(1) / (edge * v),
                per(2) / (edge * v),
                per(3) / (edge * v),
                disc / (edge * v),
                turn_of(&r.pools[4]) / r.disc_gross,
                r.pools[2][0] as f64 / r.pools[1][0] as f64,
            ]);
        }
        println!("{mass:.0e}");
        for (q, n) in [
            "stars / measured",
            "gas / measured",
            "both / measured",
            "gas over stars",
            "log stars",
            "disc j / seen",
            "today's j / seen",
            "halo j/RV",
            "hot j/RV",
            "gas j/RV",
            "disc j/RV",
            "one way",
            "hot/halo",
        ]
        .iter()
        .enumerate()
        {
            let mut v: Vec<f64> = each.iter().map(|e| e[q]).collect();
            v.sort_by(f64::total_cmp);
            println!("  {n:18} {:.4} {:.4} {:.4}", v[3], v[10], v[16]);
        }
    }
}

/// AM2's second question, read by hand: gas lands where its own turning puts
/// it and makes stars where it is dense. How then do stars and gas turn?
#[test]
#[ignore]
fn am2_rings() {
    use sse_core::math as m;
    let w = world();
    let gp = GalaxyParams::default();
    let rp = crate::rings::RingParams::default();
    for mass in [1.0e11, 2.0e11, 1.0e12, 3.0e12] {
        for own in [false, true] {
            let drift = rp.drift_kms;
            let mut each: Vec<Vec<f64>> = vec![];
            for i in 0..20 {
                let (f, t, _) = kept(&w, "am1", mass, &format!("s{i}"));
                let g = &f.galaxy;
                let nr = 60;
                let edge = |i: usize| 0.05 * m::pow(6000.0, i as f64 / nr as f64);
                let mid: Vec<f64> = (0..nr).map(|i| m::sqrt(edge(i) * edge(i + 1))).collect();
                let area: Vec<f64> = (0..nr)
                    .map(|i| m::PI * (edge(i + 1) * edge(i + 1) - edge(i) * edge(i)) * 1.0e6)
                    .collect();
                let (mut gas, mut stars) = (vec![0.0f64; nr], vec![0.0f64; nr]);
                let mut out_of = [0.0f64; 2];
                let (every, dt) = (5, g.step_gyr * 5.0);
                for k in 0..g.inflow.len() / every {
                    let at = g.t_start_gyr + dt * (k as f64 + 0.5);
                    let h = crate::feed::state_at(g, at);
                    let r = t
                        .rows
                        .iter()
                        .rev()
                        .find(|r| r.t <= at)
                        .unwrap_or(&t.rows[0]);
                    let j = |p: usize| {
                        turn_of(&r.pools[p]) * UNIT_TURN / (r.pools[p][0].max(1) as f64 * UNIT_MSUN)
                    };
                    let all: f64 = g.inflow[k * every..(k + 1) * every].iter().sum();
                    let back: f64 = g.returned[k * every..(k + 1) * every].iter().sum();
                    let eta = gp.eta(h.v_c, h.z);
                    for (msun, j) in [
                        (all - back, j(2)),
                        (
                            back,
                            if own && out_of[0] > 0.0 {
                                out_of[1] / out_of[0]
                            } else {
                                j(7)
                            },
                        ),
                    ] {
                        let rd = (j / (2.0 * h.v_c)).max(0.02);
                        let inside = |x: f64| 1.0 - (1.0 + x / rd) * m::exp(-x / rd);
                        for i in 0..nr {
                            gas[i] += msun * (inside(edge(i + 1)) - inside(edge(i)));
                        }
                    }
                    if own && out_of[0] > 0.0 {
                        let left = (1.0 - back / out_of[0]).max(0.0);
                        out_of = out_of.map(|x| x * left);
                    }
                    for i in 0..nr {
                        let sigma = gas[i] / area[i];
                        let mut rate = rp.ks_a * m::pow(sigma, rp.ks_n) * area[i] / 1.0e6;
                        if sigma < rp.threshold {
                            rate *= m::pow(sigma / rp.threshold, rp.threshold_slope);
                        }
                        let out = 1.0 - rp.return_fraction + eta;
                        let sf = (rate * dt * 1.0e9).min(gas[i] / out * 0.9);
                        gas[i] -= out * sf;
                        out_of[0] += eta * sf;
                        out_of[1] += eta * sf * mid[i] * h.v_c;
                        stars[i] += (1.0 - rp.return_fraction) * sf;
                    }
                    for i in 0..nr {
                        let share = (drift * 1.0227 * dt / (edge(i + 1) - edge(i))).min(0.5);
                        let moved = gas[i] * share;
                        gas[i] -= moved;
                        if i > 0 {
                            gas[i - 1] += moved;
                        }
                    }
                }
                let v = g.now.v_c;
                let sum = |x: &[f64]| x.iter().sum::<f64>();
                let turn = |x: &[f64]| x.iter().zip(&mid).map(|(a, r)| a * r * v).sum::<f64>();
                let law = |a: f64, b: f64, msun: f64, turn: f64| {
                    turn / msun / m::pow(10.0, a * (m::log10(msun) - 10.0) + b)
                };
                let (gs, ss, gt, st) = (sum(&gas), sum(&stars), turn(&gas), turn(&stars));
                let mut acc = 0.0;
                let half = (0..nr).find(|i| {
                    acc += stars[*i];
                    acc > 0.5 * ss
                });
                each.push(vec![
                    law(0.53, 2.71, ss, st),
                    law(1.02, 3.64, gs, gt),
                    law(0.60, 2.77, gs + ss, gt + st),
                    gs / ss,
                    m::log10(ss),
                    m::log10(g.now.stars),
                    mid[half.unwrap_or(0)] / 1.68,
                    g.now.disc_kpc,
                ]);
            }
            println!("{mass:.0e} blown gas keeps its own turning: {own}");
            for (q, n) in [
                "stars / measured",
                "gas / measured",
                "both / measured",
                "gas over stars",
                "log stars",
                "log stars, galaxy",
                "scale length",
                "today's",
            ]
            .iter()
            .enumerate()
            {
                let mut v: Vec<f64> = each.iter().map(|e| e[q]).collect();
                v.sort_by(f64::total_cmp);
                println!("  {n:18} {:.4} {:.4} {:.4}", v[3], v[10], v[16]);
            }
        }
    }
}
