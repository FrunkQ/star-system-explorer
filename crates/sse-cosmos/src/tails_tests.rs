//! GH6: tails and bridges.

use crate::aftermath::{heavy, RemainsWith};
use crate::feed::ResponseParams;
use crate::galaxy::{Galaxy, GalaxyParams};
use crate::gh3_tests::{haloes, world, World};
use crate::infall::{OrbitParams, GYR};
use crate::remains::RemainsParams;
use crate::rings::RingParams;
use crate::tails::{meetings, Meeting, Sheet, TailParams};
use sse_core::math as m;

pub(crate) fn grown(w: &World, mass: f64, name: &str) -> Galaxy {
    let hs = haloes(w, "tails");
    let h = hs.median(mass, name);
    let gp = GalaxyParams::default();
    let now = crate::patch::gyr_time(crate::galaxy::evolve(&w.c, &gp, &h).now.t_gyr);
    let with = RemainsWith {
        rings: &RingParams::default(),
        remains: &RemainsParams::default(),
    };
    let (op, rp) = (OrbitParams::default(), ResponseParams::default());
    heavy(&w.c, &hs, &gp, &op, &rp, with, &h, now).unwrap()
}

pub(crate) fn settings() -> TailParams {
    (*sse_physics::read::<TailParams>()).clone()
}

/// The six with the longest tails of the survey below (run again when the
/// galaxies' histories were redrawn, GW1, and when discs grew, AM2b).
const TAILED: [(&str, f64); 6] = [
    ("t134", 3.0e12),
    ("t5", 3.0e12),
    ("t55", 1.0e12),
    ("t130", 1.0e12),
    ("t17", 3.0e12),
    ("t47", 3.0e12),
];

/// Those, grown once for all the tests here.
pub(crate) fn tailed() -> &'static [(&'static str, Galaxy)] {
    static KEPT: std::sync::OnceLock<Vec<(&str, Galaxy)>> = std::sync::OnceLock::new();
    KEPT.get_or_init(|| {
        let w = world();
        std::thread::scope(|sc| {
            let hs = TAILED.map(|(n, mass)| {
                (n, {
                    let w = &w;
                    sc.spawn(move || grown(w, mass, n))
                })
            });
            hs.map(|(n, h)| (n, h.join().unwrap())).into()
        })
    })
}

/// Each cell's middle at a date, its stars, and its galaxy's middle then.
fn cells(g: &Galaxy, mt: &Meeting, s: &Sheet, t: f64) -> Vec<(f64, f64, usize)> {
    let sat = &g.assembled.as_ref().unwrap().satellites[mt.with];
    let whole = s.arriving && t < sat.fate.ended().0;
    let centre = if whole {
        sat.fate.motion_at(t).unwrap().0
    } else {
        [0.0; 3]
    };
    let tick = (t - s.from) * GYR / s.tick_s;
    let mut out = vec![];
    for ring in 0..s.each.len() {
        for spoke in 0..s.spokes {
            let n = (spoke + 1) % s.spokes;
            let ends = [(ring, spoke), (ring, n), (ring + 1, spoke), (ring + 1, n)];
            let x = ends.map(|(r, c)| s.corner(r * s.spokes + c, tick));
            let d = [0, 1, 2].map(|j| x.iter().map(|x| x[j]).sum::<f64>() / 4.0 - centre[j]);
            let r = m::sqrt(d.iter().map(|c| c * c).sum());
            out.push((r, s.each[ring][0], ring));
        }
    }
    out
}

/// How far out the farthest tenth of the thrown stars begins, kpc.
fn length(g: &Galaxy, mt: &Meeting, s: &Sheet, t: f64) -> f64 {
    let mut out = cells(g, mt, s, t);
    let mut i = 0;
    out.retain(|_| {
        i += 1;
        s.thrown[i - 1]
    });
    out.sort_by(|a, b| b.0.total_cmp(&a.0));
    let tenth = 0.1 * out.iter().map(|c| c.1).sum::<f64>();
    let mut sum = 0.0;
    for (r, stars, _) in &out {
        sum += stars;
        if sum >= tenth {
            return *r;
        }
    }
    0.0
}

/// Toomre and Toomre 1972: the same pass pulls long arms out of a disc that
/// turns with it and hardly marks one that turns against it. The orbits are
/// the galaxies' own; the disc is made to fill six tenths of the closest
/// distance, the reach at which they tried it.
#[test]
fn a_forward_pass_throws_out_more_than_a_backward_one() {
    let tp = TailParams {
        least: 0.0,
        // Both kept to the same date, however torn.
        loose: 1.0,
        ..settings()
    };
    let mut sums = [0.0; 2];
    let mut seen = 0;
    for (name, g) in tailed() {
        let mut g = g.clone();
        let n = g.assembled.as_ref().unwrap().satellites.len();
        for i in 0..n {
            let (first, spin, near) = {
                let s = &g.assembled.as_ref().unwrap().satellites[i];
                let heavy = |q: &&crate::infall::Pass| {
                    !q.disc && q.bound_msun >= tp.heavy * q.host_inside_msun
                };
                let Some(q) = s.fate.passes.iter().find(heavy) else {
                    continue;
                };
                if s.own.is_none()
                    || s.fate
                        .passes
                        .iter()
                        .any(|o| o.t_gyr > q.t_gyr && o.t_gyr < q.t_gyr + 0.3)
                {
                    continue;
                }
                let (x, v) = s.fate.motion_at(q.t_gyr).unwrap();
                let l = [
                    x[1] * v[2] - x[2] * v[1],
                    x[2] * v[0] - x[0] * v[2],
                    x[0] * v[1] - x[1] * v[0],
                ];
                let k = m::sqrt(l.iter().map(|c| c * c).sum());
                (q.t_gyr, l.map(|c| c / k), q.r_kpc)
            };
            seen += 1;
            for (k, turn) in [1.0, -1.0].into_iter().enumerate() {
                let a = g.assembled.as_mut().unwrap();
                // One at a time.
                for s in a.satellites.iter_mut().take(i) {
                    s.own = None;
                }
                let own = a.satellites[i].own.as_mut().unwrap();
                own.spin = spin.map(|c| turn * c);
                own.disc_kpc = 0.1 * near;
                let all = meetings(&g, &tp, None);
                let Some(mt) = all.iter().find(|mt| mt.with == i) else {
                    continue;
                };
                let on = |s: &&Sheet| s.arriving && s.from <= first && s.to() > first + 0.2;
                let Some(s) = mt.sheets.iter().find(on) else {
                    continue;
                };
                let out = cells(&g, mt, s, first + 0.2);
                let far = out.iter().filter(|c| c.0 > 2.0 * s.radii[c.2 + 1]);
                let out = far.map(|c| c.1).sum::<f64>() / s.disc_msun[0];
                println!("{name} {i} near {near:.0} kpc, {turn:+}: {out:.4}");
                sums[k] += out;
            }
        }
    }
    println!(
        "{seen} passes: forward {:.3}, backward {:.3}",
        sums[0], sums[1]
    );
    assert!(seen >= 5);
    assert!(sums[0] > 2.0 * sums[1], "{sums:?}");
}

/// The dates a path skips are where a cubic between its rows says, and half
/// the step tells the same story.
#[test]
fn a_path_told_in_few_rows_is_the_path_followed() {
    let tp = settings();
    let g = &tailed()[0].1;
    let same = |tp: &TailParams| meetings(g, tp, None);
    let few = same(&tp);
    let every = same(&TailParams {
        near_kpc: 0.0,
        ..tp.clone()
    });
    let fine = same(&TailParams {
        step_s: 0.5 * tp.step_s,
        near_kpc: 0.0,
        ..tp.clone()
    });
    assert_eq!(few.len(), every.len());
    for (a, (b, c)) in few.iter().zip(every.iter().zip(&fine)) {
        for (a, (b, c)) in a.sheets.iter().zip(b.sheets.iter().zip(&c.sheets)) {
            let mut off = vec![];
            for corner in 0..a.paths.len() {
                for (k, x) in &b.paths[corner] {
                    let there = a.corner(corner, *k as f64);
                    let d: f64 = (0..3)
                        .map(|j| (there[j] - x.0[j]) * (there[j] - x.0[j]))
                        .sum();
                    let near = tp.near_kpc;
                    assert!(d <= near * near * 1.0001, "{d}");
                }
                // A quarter of a Gyr on, before a close call with either
                // middle can part two runs for good.
                let k = 60.0;
                if (a.ticks as f64) > k
                    && (c.ticks as f64) > 2.0 * k
                    && c.paths.len() == a.paths.len()
                {
                    let (x, y) = (b.corner(corner, k), c.corner(corner, 2.0 * k));
                    off.push(m::sqrt((0..3).map(|j| (x[j] - y[j]) * (x[j] - y[j])).sum()));
                }
            }
            off.sort_by(f64::total_cmp);
            if let Some(most) = off.get(off.len() * 9 / 10) {
                println!("nine corners in ten within {most:.3} kpc at half the step");
                assert!(*most < 1.0, "{most}");
            }
        }
    }
}

/// Every star an arriving galaxy brought is drawn once at every date.
#[test]
fn the_sheet_the_body_and_the_strands_add_up() {
    let mut seen = 0;
    for (name, g) in tailed() {
        let a = g.assembled.as_ref().unwrap();
        for mt in meetings(g, &settings(), None) {
            let s = &a.satellites[mt.with];
            let c = a.components.iter().find(|c| c.from == s.from);
            let stars: f64 = s.births.iter().map(|b| b.stars).sum();
            for d in mt.sheets.iter().filter(|d| d.arriving) {
                let sheet = d.holds()[0] / stars;
                let mine = c.map_or(vec![], |c| d.stands_for(c));
                for r in d.shares(s, c, 24) {
                    let mut strands = 0.0;
                    for (i, b) in c.iter().flat_map(|c| c.batches.iter().enumerate()) {
                        let on = if mine.contains(&i) { r.strands } else { 1.0 };
                        strands += on * b.out_by(c.unwrap().since(r.t)) / stars;
                    }
                    // What the host counts as merged is its own but for the
                    // part on the sheet. One still there keeps its body, though
                    // the sheet's last step ends a little past the present.
                    let (ended, how) = s.fate.ended();
                    let kept = if r.t < ended || how == "survives" {
                        r.body
                    } else {
                        let out = c.map_or(0.0, |c| c.lost_by(r.t));
                        (1.0 - out / stars) - r.host
                    };
                    let all = sheet + strands + kept;
                    assert!((all - 1.0).abs() < 1.0e-6, "{name} {} {all} {r:?}", s.from);
                    seen += 1;
                }
            }
        }
    }
    assert!(seen > 100);
}

/// Tails of near-equal pairs are tens of kiloparsecs long and last hundreds
/// of millions of years (Toomre and Toomre 1972; the Antennae, the Mice and
/// NGC 7252 reach 50 to 100 kpc, D'Onghia et al. 2010,
/// doi:10.1088/0004-637X/725/1/353, after Hibbard and Mihos 1995). Nothing here was tuned to it.
#[test]
fn tails_are_as_long_as_those_seen() {
    let mut longest = vec![];
    for (name, g) in tailed() {
        for mt in meetings(g, &settings(), None) {
            for s in mt.sheets.iter().filter(|s| s.thrown_msun() > 1.0e9) {
                let pass = s.from + settings().lead_s / GYR;
                let at = [0.3, 0.5].map(|dt| (pass + dt).min(s.to()));
                let l = at.map(|t| length(g, &mt, s, t));
                println!(
                    "{name} {:.2} of {:.2} Gyr: {l:.0?} kpc",
                    s.from,
                    s.to() - s.from
                );
                longest.push((l[0].max(l[1]), s.to() - s.from));
            }
        }
    }
    assert!(
        longest
            .iter()
            .any(|l| l.0 > 50.0 && l.0 < 150.0 && l.1 > 0.5),
        "{longest:?}"
    );
    assert!(longest.iter().all(|l| l.0 < 300.0), "{longest:?}");
}

/// How many galaxies have tails, how long, and at what cost: print only.
#[test]
#[ignore = "a survey, about 20 s"]
fn survey() {
    let w = world();
    let tp = settings();
    let one = &|i: usize| {
        let mass = [2.0e11, 1.0e12, 3.0e12][i % 3];
        let g = grown(&w, mass, &format!("t{i}"));
        let mut out = String::new();
        for mt in meetings(&g, &tp, None) {
            for s in &mt.sheets {
                let half = 0.5 * (s.from + s.to());
                out += &format!(
                    "t{i} {mass:.0e} {} sense {:+.2} from {:.2} for {:.2} Gyr rows {} thrown {:.1e} of {:.1e} length {:.0} kpc\n",
                    if s.arriving { "arriving" } else { "host" },
                    s.prograde,
                    s.from,
                    s.to() - s.from,
                    s.paths.iter().map(Vec::len).sum::<usize>(),
                    s.thrown_msun(),
                    s.disc_msun[0],
                    length(&g, &mt, s, half),
                );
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
