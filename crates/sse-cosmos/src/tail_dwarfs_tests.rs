//! GH6: tidal dwarfs.

use crate::gh3_tests::world;
use crate::infall::Pass;
use crate::tail_dwarfs::dwarfs;
use crate::tails::{cross, dot, meetings};
use crate::tails_tests::{grown, settings, tailed};
use sse_core::math as m;

/// Bournaud and Duc 2006 (doi:10.1051/0004-6361:20065248) let 96 pairs of
/// spirals collide, each disc of 2 × 10¹¹ solar masses of stars with a tenth
/// as much gas, lighter ones smaller as the root of their mass. A forward
/// pass near the disc's plane left 1.3 dwarfs of over 10⁸ solar masses that
/// lasted a billion years, a backward one none, and about three quarters of
/// all that formed were gone within that time. Here such discs are put on our
/// own galaxies' orbits. Nothing was tuned to them.
#[test]
fn discs_like_those_simulated_make_as_many() {
    let tp = settings();
    let (mut made, mut lasting, mut discs) = ([0; 2], [0; 2], 0);
    for (name, g) in tailed() {
        let mut g = g.clone();
        let n = g.assembled.as_ref().unwrap().satellites.len();
        for i in 0..n {
            let (spin, fell) = {
                let s = &g.assembled.as_ref().unwrap().satellites[i];
                let heavy = |q: &&Pass| !q.disc && q.bound_msun >= tp.heavy * q.host_inside_msun;
                let Some(q) = s.fate.passes.iter().find(heavy) else {
                    continue;
                };
                if s.own.is_none() {
                    continue;
                }
                let (x, v) = s.fate.motion_at(q.date()).unwrap();
                let l = cross(x, v);
                let k = m::sqrt(dot(l, l));
                (l.map(|c| c / k), s.infall_msun)
            };
            discs += 1;
            for (k, turn) in [1.0, -1.0].into_iter().enumerate() {
                let a = g.assembled.as_mut().unwrap();
                // One at a time.
                for s in a.satellites.iter_mut().take(i) {
                    s.own = None;
                }
                let own = a.satellites[i].own.as_mut().unwrap();
                own.spin = spin.map(|c| turn * c);
                // Their dark halo at 280 kpc and 220 km/s is about 10¹² here
                // counted by infall mass; their disc ends at 15 kpc.
                let size = fell / 1.0e12;
                own.stars_msun = 2.0e11 * size;
                own.gas_msun = 0.1 * own.stars_msun;
                own.disc_kpc = 4.0 * m::sqrt(size);
                let all = meetings(&g, &tp, None);
                let Some(mt) = all.iter().find(|mt| mt.with == i) else {
                    continue;
                };
                let Some(s) = mt.sheets.iter().find(|s| s.arriving) else {
                    continue;
                };
                let ds = dwarfs(&g, mt, s, &tp);
                let last = ds.iter().filter(|d| d.to - d.born > 1.0).count();
                println!("{name} {i} {turn:+}: {} made, {last} lasting", ds.len());
                made[k] += ds.len();
                lasting[k] += last;
                for d in ds.iter().filter(|d| d.to - d.born > 1.0) {
                    // A few hundredths of their galaxy at the very most, where
                    // the two were as near in mass as those simulated (ten to
                    // one, their table 1): a lighter one may be pulled out whole into its tail.
                    let all = s.disc_msun[0] + s.disc_msun[1];
                    assert!(
                        fell < 0.1 * g.now.halo || d.gas_msun + d.stars_msun < 0.1 * all,
                        "{d:?}"
                    );
                }
            }
        }
    }
    println!("{discs} discs: forward and backward {made:?} made, {lasting:?} lasting");
    let each = lasting[0] as f64 / f64::from(discs);
    assert!((0.4..2.6).contains(&each), "{each}");
    assert!(4 * lasting[1] <= lasting[0], "{lasting:?}");
    let share = lasting[0] as f64 / made[0] as f64;
    assert!((0.1..0.6).contains(&share), "{share}");
}

/// A dwarf's gas and stars are ones the sheet had, each used once, and its
/// path begins where they were and ends when it does.
#[test]
fn a_dwarf_is_made_of_its_tail() {
    let tp = crate::tails::TailParams {
        // Ours have less gas than the ones above: small ones count here.
        dwarf_msun: 1.0e7,
        ..settings()
    };
    let mut seen = 0;
    for (_, g) in tailed() {
        for mt in meetings(g, &tp, None) {
            for s in &mt.sheets {
                let mut used = vec![0.0; s.thrown.len()];
                for d in dwarfs(g, &mt, s, &tp) {
                    let (mut gas, mut stars) = (0.0, 0.0);
                    for (cell, [of_stars, of_gas]) in &d.takes {
                        assert!(s.thrown[*cell] && of_stars <= of_gas);
                        used[*cell] += of_gas;
                        let each = s.each[cell / s.spokes];
                        stars += of_stars * each[0];
                        gas += of_gas * each[1];
                    }
                    assert!((gas / d.gas_msun - 1.0).abs() < 1.0e-9);
                    assert!((stars - d.stars_msun).abs() < 1.0e-6 * gas);
                    assert!(s.from < d.born && d.born <= s.to() + 1.0e-9);
                    assert_eq!(d.path[0].0, d.born);
                    assert!((d.path.last().unwrap().0 - d.to).abs() < 1.0e-9);
                    seen += 1;
                }
                assert!(used.iter().all(|u| *u <= 1.0), "{used:?}");
            }
        }
    }
    println!("{seen} dwarfs");
    assert!(seen > 0);
}

/// How many, how heavy, how long they last: print only.
#[test]
#[ignore = "a survey, about a minute"]
fn survey() {
    let w = world();
    let tp = settings();
    let one = &|i: usize| {
        let mass = [5.0e11, 1.0e12, 3.0e12][i % 3];
        let g = grown(&w, mass, &format!("t{i}"));
        let mut out = String::new();
        for mt in meetings(&g, &tp, None) {
            for s in &mt.sheets {
                let gas = s
                    .thrown
                    .iter()
                    .enumerate()
                    .filter(|c| *c.1)
                    .map(|(c, _)| s.each[c / s.spokes][1])
                    .sum::<f64>();
                out += &format!(
                    "S t{i} {mass:.0e} {} sense {:+.2} from {:.2} for {:.2} gas {:.2e} of {:.2e} stars {:.2e}\n",
                    if s.arriving { "arr" } else { "host" },
                    s.prograde, s.from, s.to() - s.from, gas, s.disc_msun[1], s.disc_msun[0],
                );
                let ds = dwarfs(&g, &mt, s, &tp);
                for d in ds {
                    let x = d.path[0].1 .0;
                    let r = sse_core::math::sqrt(x.iter().map(|c| c * c).sum());
                    out += &format!(
                        "D t{i} born {:.2} life {:.2} torn {} gas {:.2e} stars {:.2e} settled {:.1} at {r:.0} cells {} rows {}\n",
                        d.born, d.to - d.born, d.torn, d.gas_msun, d.stars_msun, d.settled_kpc, d.takes.len(), d.path.len(),
                    );
                }
            }
        }
        out
    };
    let parts = std::thread::scope(|sc| {
        let hs: Vec<_> = (0..4)
            .map(|k| sc.spawn(move || (k..150).step_by(4).map(one).collect::<String>()))
            .collect();
        hs.into_iter()
            .map(|h| h.join().unwrap())
            .collect::<String>()
    });
    println!("{parts}");
}
