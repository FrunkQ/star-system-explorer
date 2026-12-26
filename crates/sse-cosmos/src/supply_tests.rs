//! GW: what the web says about a halo's feeding (design
//! SSE4-galaxies-fed-by-the-web, section 4.1).
//!
//! A halo of mass M stands on a patch whose linear density, smoothed at M,
//! has just reached the collapse threshold: δ(M) = δc / D. In zoom simulations
//! (Borzyszkowski et al. 2017, doi:10.1093/mnras/stx873, eqs. 3 and 4) it
//! goes on growing only while the round part of the tide there beats the
//! lopsided part: δ > λ1 - λ3, the eigenvalues of the linear tidal tensor
//! smoothed at the same mass. Put together, the halo is fed until
//!
//! ```text
//! D_stall = δc / (λ1 - λ3)
//! ```
//!
//! No tuned number. The laws stand here, beside the measurement (GW0), until
//! GW1 brings them into the kernel as blocks. The ignored report prints the
//! figures `handover/packages/R6-galaxies-on-the-engine.md` quotes:
//! `cargo test -p sse-cosmos gw0_report -- --ignored --nocapture`.

use crate::cosmology::{Cosmology, DELTA_C};
use crate::haloes::{correa, Halo, HaloParams, Haloes};
use crate::infall::concentration_dm14;
use crate::web::{sym3_eigenvalues, tweb_draws, Cache, Web};
use sse_core::math as m;
use sse_core::{Address, Seed};

/// A halo's three tide numbers and the growth at which the web stops
/// feeding it.
#[derive(Clone, Copy, PartialEq, Debug)]
struct WebNumbers {
    /// Eigenvalues of the linear tidal tensor today, largest first, where
    /// the halo's matter started, smoothed at the halo's own mass.
    tide: [f64; 3],
    /// Growth factor (1 today) at which its loose supply ends. Above 1, it
    /// is still being fed now.
    stall_growth: f64,
    /// False where the web's finest octave is coarser than the halo, so the
    /// tide is missing the lumps between the two.
    resolved: bool,
}

/// The growth at which a tide wins over the halo it stretches.
fn stall_growth(tide: [f64; 3]) -> f64 {
    DELTA_C / (tide[0] - tide[2]).max(f64::MIN_POSITIVE)
}

impl Haloes<'_> {
    /// The web numbers of one halo: the same whoever asks, and in any order.
    fn web_numbers(&self, cache: &mut Cache, h: &Halo) -> WebNumbers {
        self.web_numbers_at(cache, h.position, h.mass)
    }

    /// As `web_numbers`, for any starting place and mass.
    fn web_numbers_at(&self, cache: &mut Cache, start: [f64; 3], mass: f64) -> WebNumbers {
        let s = self.cosmo.sigma_m(mass);
        let (upto, last) = octaves_to(self.web, s * s);
        let mut tide = sym3_eigenvalues(self.web.tidal_part(cache, start, upto, last));
        tide.sort_by(|a, b| b.total_cmp(a));
        WebNumbers {
            tide,
            stall_growth: stall_growth(tide),
            resolved: s * s <= self.web.variance[self.web.variance.len() - 1],
        }
    }
}

/// The scale factor at which linear growth reaches `d` (bisection in ln a);
/// None if dark energy freezes growth first.
fn scale_of_growth(c: &Cosmology, d: f64) -> Option<f64> {
    let (mut lo, mut hi) = (m::ln(1.0e-3), m::ln(1.0e2));
    if c.growth_exact(m::exp(hi)) < d {
        return None;
    }
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if c.growth_exact(m::exp(mid)) < d {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Some(m::exp(0.5 * (lo + hi)))
}

/// How much a halo's quoted mass (inside 200 times the critical density)
/// rises from scale factor `a0` to `a1` when nothing falls in: its profile
/// stands still while the critical density falls, so the edge moves out
/// through matter that was already there
/// (Diemer et al. 2013, doi:10.1088/0004-637X/766/1/25).
/// NFW profile of concentration `conc` at `a0`.
fn settled_growth(c: &Cosmology, conc: f64, a0: f64, a1: f64) -> f64 {
    let mu = |x: f64| m::ln(1.0 + x) - x / (1.0 + x);
    let fall = m::pow(c.e(a1) / c.e(a0), 2.0);
    let target = mu(conc) / (conc * conc * conc) * fall;
    let (mut lo, mut hi) = (conc, conc * 100.0);
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if mu(mid) / (mid * mid * mid) > target {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    mu(0.5 * (lo + hi)) / mu(conc)
}

/// The share of haloes of mass spread `sigma` still being fed at growth
/// `d`: those whose tide has not yet won (`stall_growth` later than `d`).
/// `spreads` are sorted λ1 - λ3 of a unit Gaussian field's tidal tensor.
/// The lopsided part of a Gaussian tide does not depend on the density
/// (Doroshkevich 1970), so standing on a peak does not change the share.
fn fed_share(spreads: &[f64], sigma: f64, d: f64) -> f64 {
    let most = DELTA_C / (d * sigma);
    let n = spreads.partition_point(|x| *x < most);
    n.max(1) as f64 / spreads.len().max(1) as f64
}

/// How fast a halo still being fed grows, d ln M / d ln a, from closure:
/// the published average over all haloes is the fed ones' growth and the
/// settled ones' creep, each by its share.
fn fed_rate(average: f64, settled: f64, fed_share: f64) -> f64 {
    ((average - (1.0 - fed_share) * settled) / fed_share).max(average)
}

/// The octaves that make up a field smoothed to a variance `s2` (today's
/// linear one): every octave to the first of the pair, and the share of
/// its amplitude the last one joins at. Below the finest octave the web
/// holds no more, so the last octave whole is the answer.
fn octaves_to(web: &Web, s2: f64) -> (u32, f64) {
    let mut below = 0.0;
    for (j, v) in web.variance.iter().enumerate() {
        if *v >= s2 {
            let share = (s2 - below).max(0.0) / (v - below).max(f64::MIN_POSITIVE);
            return (j as u32, m::sqrt(share));
        }
        below = *v;
    }
    (web.params.octaves - 1, 1.0)
}

fn world(seed: &str) -> (Cosmology, Web, HaloParams) {
    let cp = crate::scenario::CosmologyPack::from_packs(&[crate::scenario::base_cosmology_pack()])
        .unwrap();
    let c = Cosmology::new(cp.params.clone());
    let w = Web::new(
        &c,
        cp.web.clone(),
        &Seed::from_text(seed),
        &Address::universe(seed).unwrap(),
    )
    .unwrap();
    (c, w, cp.haloes.clone())
}

/// A cell's linear overdensity today (its catalogue's `delta_l`).
fn cell_delta(hs: &Haloes, idx: [i64; 3]) -> f64 {
    let side = hs.params.cell_mpc;
    let j = (1..hs.web.params.octaves)
        .take_while(|j| hs.web.spacing(*j) >= side)
        .last()
        .unwrap_or(0);
    let centre = idx.map(|i| (i as f64 + 0.5) * side);
    hs.web.delta0(&mut Cache::default(), centre, j)
}

fn quantile(v: &mut [f64], q: f64) -> f64 {
    if v.is_empty() {
        return f64::NAN;
    }
    v.sort_by(f64::total_cmp);
    v[((v.len() - 1) as f64 * q) as usize]
}

fn rank_correlation(a: &[f64], b: &[f64]) -> f64 {
    let ranks = |v: &[f64]| {
        let mut i: Vec<usize> = (0..v.len()).collect();
        i.sort_by(|x, y| v[*x].total_cmp(&v[*y]));
        let mut r = vec![0.0; v.len()];
        for (k, j) in i.into_iter().enumerate() {
            r[j] = k as f64;
        }
        r
    };
    let (x, y) = (ranks(a), ranks(b));
    let mid = (a.len() as f64 - 1.0) / 2.0;
    let (mut xy, mut xx) = (0.0, 0.0);
    for (p, q) in x.iter().zip(&y) {
        xy += (p - mid) * (q - mid);
        xx += (p - mid) * (p - mid);
    }
    xy / xx
}

/// Half-mass redshift of a halo of `mass` today fed until `a_end`: the
/// average line up to its mass then, and the settled profile's creep after.
fn half_z(c: &Cosmology, mass: f64, a_end: f64) -> f64 {
    let z_end = (1.0 / a_end - 1.0).max(0.0);
    let mut fed = mass;
    let mut conc = 1.0;
    if z_end > 0.0 {
        for _ in 0..12 {
            conc = concentration_dm14(fed, z_end, c.h);
            fed = mass / settled_growth(c, conc, a_end, 1.0);
        }
    }
    let m0 = if z_end > 0.0 {
        crate::assembly::mass_today_for(c, fed, z_end)
    } else {
        mass
    };
    let (al, be) = correa(c, m0, 0.0);
    let at = |z: f64| {
        if z < z_end {
            fed * settled_growth(c, conc, a_end, 1.0 / (1.0 + z))
        } else {
            m0 * m::pow(1.0 + z, al) * m::exp(be * z)
        }
    };
    let (mut lo, mut hi) = (0.0, 20.0);
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if at(mid) > 0.5 * mass {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

/// As `half_z`, but the fed part of the line grows at the fed haloes' own
/// rate, so that fed and settled haloes together make the published average.
fn half_z_closed(c: &Cosmology, spreads: &[f64], mass: f64, a_end: f64) -> f64 {
    let z_end = 1.0 / a_end - 1.0;
    let mut fed = mass;
    let mut conc = 1.0;
    if z_end > 0.0 {
        for _ in 0..12 {
            conc = concentration_dm14(fed, z_end, c.h);
            fed = mass / settled_growth(c, conc, a_end, 1.0);
        }
    }
    if fed <= 0.5 * mass {
        // Half came by the creep alone.
        let (mut lo, mut hi) = (0.0, z_end);
        for _ in 0..40 {
            let mid = 0.5 * (lo + hi);
            if fed * settled_growth(c, conc, a_end, 1.0 / (1.0 + mid)) > 0.5 * mass {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        return 0.5 * (lo + hi);
    }
    let step = 0.02;
    let (mut ln_a, mut ln_m) = (m::ln(a_end), m::ln(fed));
    let half = m::ln(0.5 * mass);
    while ln_m > half && ln_a > -3.0 {
        let (a, mm) = (m::exp(ln_a), m::exp(ln_m));
        let r = rate(c, spreads, mm, a);
        if ln_m - r * step < half {
            ln_a -= (ln_m - half) / r;
            break;
        }
        ln_m -= r * step;
        ln_a -= step;
    }
    m::exp(-ln_a) - 1.0
}

fn rate(c: &Cosmology, spreads: &[f64], mass: f64, a: f64) -> f64 {
    let z = 1.0 / a - 1.0;
    let m0 = crate::assembly::mass_today_for(c, mass, z);
    let (al, be) = correa(c, m0, 0.0);
    let average = -(al + be * (1.0 + z));
    let conc = concentration_dm14(mass, z, c.h);
    let settled = m::ln(settled_growth(c, conc, a, a * m::exp(0.02))) / 0.02;
    fed_rate(
        average,
        settled,
        fed_share(spreads, c.sigma_m(mass), c.growth(a)),
    )
}

#[test]
fn a_field_smoothed_to_a_variance_has_it() {
    let (_, w, _) = world("gw0");
    for s2 in [0.3, 1.0, 2.5, 5.0] {
        let (j, last) = octaves_to(&w, s2);
        let below = if j == 0 {
            0.0
        } else {
            w.variance[j as usize - 1]
        };
        let got = below + last * last * (w.variance[j as usize] - below);
        assert!((got - s2).abs() < 1.0e-12 * s2, "{s2}: {got}");
    }
}

#[test]
fn growth_reaches_a_value_once_and_then_freezes() {
    let (c, _, _) = world("gw0");
    let a = scale_of_growth(&c, 0.6).unwrap();
    assert!((c.growth_exact(a) - 0.6).abs() < 1.0e-9);
    assert_eq!(scale_of_growth(&c, 1.5), None);
}

#[test]
fn fed_and_settled_haloes_together_make_the_average() {
    let spreads = [0.5, 1.0, 1.5, 2.0];
    let share = fed_share(&spreads, 1.0, 1.0);
    assert!((share - 0.75).abs() < 1.0e-12, "{share}");
    let fed = fed_rate(1.2, 0.3, share);
    assert!((share * fed + (1.0 - share) * 0.3 - 1.2).abs() < 1.0e-12);
}

#[test]
fn a_settled_halo_creeps_up_as_the_universe_thins() {
    let (c, _, _) = world("gw0");
    // Diemer et al. 2013: up to about a doubling from z = 1.
    let g = settled_growth(&c, 5.0, 0.5, 1.0);
    assert!(g > 1.2 && g < 2.0, "{g}");
    assert!((settled_growth(&c, 5.0, 1.0, 1.0) - 1.0).abs() < 1.0e-9);
}

#[test]
fn a_round_tide_never_stalls_and_a_lopsided_one_stalls_sooner() {
    assert!(stall_growth([1.0, 1.0, 1.0]) > 1.0e300);
    assert!(stall_growth([2.0, 1.0, -1.0]) < stall_growth([2.0, 1.0, 0.0]));
    // Borzyszkowski et al. eq. 4 at the moment of collapse.
    let t = [2.0, 0.5, -0.4];
    assert!((stall_growth(t) * (t[0] - t[2]) - 1.686).abs() < 1.0e-12);
}

#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn gw0_report() {
    let (c, w, hp) = world("gw0");
    let age = c.time_of_scale(1.0);
    println!(
        "octaves {} sigma {:?}",
        w.params.octaves,
        w.variance.iter().map(|v| m::sqrt(*v)).collect::<Vec<_>>()
    );

    // Is the web's tide the tide of a Gaussian field? Against Doroshkevich.
    let ideal = tweb_draws(&Seed::from_text("gw0"), &Address::universe("gw0").unwrap()).unwrap();
    let rms = |v: &[f64]| m::sqrt(v.iter().map(|x| x * x).sum::<f64>() / v.len() as f64);
    let spread: Vec<f64> = ideal.iter().map(|e| e[0] - e[2]).collect();
    println!("ideal: rms spread {:.3}", rms(&spread));
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: hp.clone(),
        seed: Seed::from_text("gw0"),
        universe: Address::universe("gw0").unwrap(),
    };
    for lm in [10.5, 11.0, 12.0, 13.0, 14.0] {
        let mass = m::pow(10.0, lm);
        let s = c.sigma_m(mass);
        let (mut tr, mut sp, mut de) = (vec![], vec![], vec![]);
        let mut k = Cache::default();
        for i in 0..3000 {
            let i = f64::from(i);
            let x = [
                m::fmod(i * 97.13, 1511.0),
                m::fmod(i * 61.7, 1213.0),
                m::fmod(i * 37.9, 997.0),
            ];
            let n = hs.web_numbers_at(&mut k, x, mass);
            tr.push((n.tide[0] + n.tide[1] + n.tide[2]) / s);
            sp.push((n.tide[0] - n.tide[2]) / s);
            let (j, _) = octaves_to(&w, s * s);
            de.push(w.delta0(&mut k, x, j));
        }
        println!("lm {lm}: sigma {s:.3} rms trace/sigma {:.3} (want 1) rms spread/sigma {:.3} rank(trace, delta) {:.3}", rms(&tr), rms(&sp), rank_correlation(&tr, &de));
    }

    // The haloes of 125 cells.
    struct Row {
        zc: f64,
        lm: f64,
        delta: f64,
        t: f64,
        z: f64,
        z_now: f64,
        resolved: bool,
    }
    let bins = hs.bin_table();
    let mut rows = vec![];
    let mut unit: Vec<f64> = spread.clone();
    unit.sort_by(f64::total_cmp);
    let table: Vec<(f64, f64)> = (0..=600)
        .map(|i| {
            let a = m::exp(-6.0 + 0.01 * f64::from(i));
            (c.growth(a), a)
        })
        .collect();
    let scale = |d: f64| {
        let i = table.partition_point(|t| t.0 < d);
        if i >= table.len() {
            1.0
        } else if i == 0 {
            table[0].1
        } else {
            let (p, q) = (table[i - 1], table[i]);
            p.1 + (q.1 - p.1) * (d - p.0) / (q.0 - p.0)
        }
    };
    let mut haloes = vec![];
    let (mut thin, mut work) = (0, vec![]);
    let t0 = std::time::Instant::now();
    let mut spent = std::time::Duration::ZERO;
    for x in -2..3 {
        for y in -2..3 {
            for z in -2..3 {
                let delta = cell_delta(&hs, [x, y, z]);
                let mut k = Cache::default();
                for h in hs.cell_above([x, y, z], &bins, 1.0e10) {
                    let t1 = std::time::Instant::now();
                    let n = hs.web_numbers(&mut k, &h);
                    spent += t1.elapsed();
                    let a = scale(n.stall_growth);
                    let small = h.mass < 1.0e11;
                    thin += 1;
                    if small && thin % 6 != 0 {
                        haloes.push(h);
                        continue;
                    }
                    work.push((h.mass, a));
                    rows.push(Row {
                        lm: m::log10(h.mass),
                        delta,
                        t: c.time_of_scale(a.min(1.0)) / age,
                        z: half_z(&c, h.mass, a),
                        zc: 0.0,
                        z_now: h.z_half,
                        resolved: n.resolved,
                    });
                    haloes.push(h);
                }
            }
        }
    }
    println!(
        "{} haloes in {:.1?}; web numbers {:.1?} each",
        rows.len(),
        t0.elapsed(),
        spent / haloes.len() as u32
    );
    let closed: Vec<f64> = std::thread::scope(|sc| {
        let hs: Vec<_> = work
            .chunks(work.len() / 4 + 1)
            .map(|w| {
                let (c, u) = (&c, &unit);
                sc.spawn(move || {
                    w.iter()
                        .map(|x| half_z_closed(c, u, x.0, x.1))
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        hs.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    for (r, z) in rows.iter_mut().zip(closed) {
        r.zc = z;
    }
    println!("closed lines done {:.1?}", t0.elapsed());
    println!("mass | n | resolved | stall/age 16 50 84 | still fed | half z: clock 16 50 84 | today's code 16 50 84 | Correa | rank(clock z, delta) | rank(code z, delta)");
    for (lo, hi) in [
        (10.0, 10.5),
        (10.5, 11.0),
        (11.0, 11.47),
        (11.47, 12.47),
        (12.47, 13.0),
        (13.0, 16.0),
    ] {
        let r: Vec<&Row> = rows.iter().filter(|r| r.lm >= lo && r.lm < hi).collect();
        if r.len() < 3 {
            continue;
        }
        let q = |f: &dyn Fn(&Row) -> f64| {
            let mut v: Vec<f64> = r.iter().map(|x| f(x)).collect();
            format!(
                "{:.2} {:.2} {:.2}",
                quantile(&mut v, 0.16),
                quantile(&mut v, 0.5),
                quantile(&mut v, 0.84)
            )
        };
        let col = |f: &dyn Fn(&Row) -> f64| r.iter().map(|x| f(x)).collect::<Vec<f64>>();
        let mut l = col(&|x| x.lm);
        let mid = m::pow(10.0, quantile(&mut l, 0.5));
        println!(
            "{lo}-{hi} | {} | {:.2} | {} | {:.3} | {} | CLOSED {} | {} | {:.2} | {:+.3} | {:+.3}",
            r.len(),
            r.iter().filter(|x| x.resolved).count() as f64 / r.len() as f64,
            q(&|x| x.t),
            r.iter().filter(|x| x.t >= 0.9999).count() as f64 / r.len() as f64,
            q(&|x| x.z),
            q(&|x| x.zc),
            q(&|x| x.z_now),
            half_z(&c, mid, 1.0),
            rank_correlation(&col(&|x| x.zc), &col(&|x| x.delta)),
            rank_correlation(&col(&|x| x.z_now), &col(&|x| x.delta))
        );
    }

    // Catalogued haloes inside a bigger one today.
    let gp = crate::galaxy::GalaxyParams::default();
    let mut k = Cache::default();
    let at: Vec<([f64; 3], f64, f64)> = haloes
        .iter()
        .map(|h| {
            (
                hs.place(&mut k, h, 1.0).position,
                h.mass,
                gp.virial(&c, h.mass, 1.0).0 / 1.0e3,
            )
        })
        .collect();
    let big: Vec<_> = at.iter().filter(|b| b.1 > 1.0e11).collect();
    let dist = |a: &[f64; 3], b: &[f64; 3]| {
        m::sqrt((0..3).map(|i| (a[i] - b[i]) * (a[i] - b[i])).sum::<f64>())
    };
    let inside = at
        .iter()
        .filter(|a| big.iter().any(|b| b.1 > a.1 && dist(&a.0, &b.0) < b.2))
        .count();
    println!("inside a bigger halo today: {inside} of {}", at.len());
}

/// Is the population's average growth the published one? Mean and median of
/// ln M(z) / M(today), against Correa's line, by mass.
#[test]
#[ignore]
fn gw0_growth_lines() {
    let (c, w, hp) = world("gw0");
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: hp,
        seed: Seed::from_text("gw0"),
        universe: Address::universe("gw0").unwrap(),
    };
    let mut unit: Vec<f64> = tweb_draws(&hs.seed, &hs.universe)
        .unwrap()
        .iter()
        .map(|e| e[0] - e[2])
        .collect();
    unit.sort_by(f64::total_cmp);
    let zs = [0.25, 0.5, 1.0, 2.0, 3.0, 5.0];
    std::thread::scope(|sc| {
        for lm in [10.3, 11.2, 12.0, 13.0] {
            let (c, hs, unit) = (&c, &hs, &unit);
            sc.spawn(move || {
                let mass = m::pow(10.0, lm);
                let mut k = Cache::default();
                let mut got: Vec<Vec<f64>> = vec![vec![]; zs.len()];
                for i in 0..250 {
                    let i = f64::from(i);
                    let x = [
                        m::fmod(i * 97.13, 1511.0),
                        m::fmod(i * 61.7, 1213.0),
                        m::fmod(i * 37.9, 997.0),
                    ];
                    let d = hs.web_numbers_at(&mut k, x, mass).stall_growth;
                    let a_end = if d >= 1.0 {
                        1.0
                    } else {
                        scale_of_growth(c, d).unwrap()
                    };
                    let z_end = 1.0 / a_end - 1.0;
                    let (mut fed, mut conc) = (mass, 1.0);
                    if z_end > 0.0 {
                        for _ in 0..12 {
                            conc = concentration_dm14(fed, z_end, c.h);
                            fed = mass / settled_growth(c, conc, a_end, 1.0);
                        }
                    }
                    let (mut ln_a, mut ln_m) = (m::ln(a_end), m::ln(fed));
                    for (j, z) in zs.iter().enumerate() {
                        let to = -m::ln(1.0 + z);
                        if to >= m::ln(a_end) {
                            let g = settled_growth(c, conc, a_end, m::exp(to));
                            got[j].push(m::ln(fed * g / mass));
                            continue;
                        }
                        while ln_a > to {
                            let h = (ln_a - to).min(0.03);
                            ln_m -= h * rate(c, unit, m::exp(ln_m), m::exp(ln_a));
                            ln_a -= h;
                        }
                        got[j].push(ln_m - m::ln(mass));
                    }
                }
                println!(
                    "lm {lm}: histories under a hundredth of Correa's at z 2: {} of 250",
                    got[3].iter().filter(|x| **x < -5.0).count()
                );
                let (al, be) = correa(c, mass, 0.0);
                for (j, z) in zs.iter().enumerate() {
                    let n = got[j].len() as f64;
                    let mean = got[j].iter().sum::<f64>() / n;
                    let whole = m::ln(got[j].iter().map(|x| m::exp(*x)).sum::<f64>() / n);
                    println!(
                        "lm {lm} z {z}: mean ln {mean:+.2} ln mean {whole:+.2} median {:+.2} Correa {:+.2}",
                        quantile(&mut got[j], 0.5),
                        al * m::ln(1.0 + z) + be * z
                    );
                }
            });
        }
    });
}
