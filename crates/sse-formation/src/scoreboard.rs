//! CF0: the formation scoreboard. Every population claim the close-in
//! formation design (`handover/design/SSE4-close-in-formation-design.md`) is
//! judged on, worked out from one run through the real pipeline: growth, the
//! violent phase, early life (envelope loss and radius).
//!
//! Each row carries its observed range and source. A row is either must-hold
//! (asserted) or logged short (printed with the gap, and a fudge register row
//! naming the shortfall). Rows move from short to must-hold as packages land,
//! never back without the owner's word (Alex, 9 Dec 2026). The list of
//! must-hold rows is `MUST_HOLD`; nothing else decides it.
//!
//! Runs are split across threads by system and folded back in system order,
//! so the board is the same on any machine.
use crate::growth::Growth;
use crate::growth_tests::one;
use crate::scenario::system;
use crate::violent::upheave;
use sse_core::math as m;
use sse_core::Seed;

/// Rows that must hold. A row joins when the package that makes it true
/// lands; leaving needs the owner's word.
pub const MUST_HOLD: &[&str] = &[
    "books_close",
    "no_world_inside_its_star",
    "systems_without_small_bodies",
];

#[derive(Clone, Debug)]
pub struct Row {
    pub key: &'static str,
    pub value: f64,
    pub lo: f64,
    pub hi: f64,
    /// What it counts, in words.
    pub what: &'static str,
    pub source: &'static str,
}

impl Row {
    pub fn holds(&self) -> bool {
        self.value >= self.lo && self.value <= self.hi
    }
    pub fn must(&self) -> bool {
        MUST_HOLD.contains(&self.key)
    }
}

/// One close-in planet as the board sees it.
#[derive(Clone, Copy, Debug, Default)]
struct Close {
    period_d: f64,
    /// Solid (core) mass, Earth masses.
    core: f64,
    /// Envelope share of total mass after loss.
    gas_share: f64,
    radius: f64,
    giant: bool,
    a_au: f64,
    /// Whole mass, Earth masses.
    mass: f64,
}

/// What one Sun-like system gives the board.
#[derive(Clone, Debug, Default)]
struct Sample {
    giant_growth: bool,
    giant: bool,
    hot: bool,
    giant_cores: Vec<f64>,
    close: Vec<Close>,
    ratios: Vec<f64>,
    hill: Vec<f64>,
    near: usize,
    no_cloud: bool,
    books: bool,
    inside_star: usize,
    hot_neptunes: usize,
}

fn period_days(a_au: f64, host: f64) -> f64 {
    365.25 * m::pow(a_au, 1.5) / m::sqrt(host)
}

const SUN_RADIUS_AU: f64 = 0.004_650_47;
const FIRST_ORDER: [f64; 4] = [2.0, 1.5, 4.0 / 3.0, 5.0 / 4.0];

fn sun_like(n: u64) -> Sample {
    let fits = crate::hurley::Fits::new(crate::hurley::Z_SUN);
    let sun = crate::lifeline::LifeLine::new(&fits, 1.0).expect("the Sun has a life line");
    let (disc, g) = one(n, 1.0, 0.0);
    let mut s = Sample {
        giant_growth: g.bodies.iter().any(|b| b.is_giant() && b.a_au < 10.0),
        ..Default::default()
    };
    let sys = system(n);
    let u = upheave(&Seed::from_text("f3-population"), &sys, &disc, &g);
    s.books = g.budget_closes() && u.budget.closes();
    s.giant = u.worlds.iter().any(|w| w.is_giant() && w.a_au < 10.0);
    s.hot = u.worlds.iter().any(|w| w.is_giant() && w.a_au < 0.1);
    let r_star = fits.r_zams(1.0) * SUN_RADIUS_AU;
    s.inside_star = u
        .worlds
        .iter()
        .filter(|w| w.a_au * (1.0 - w.e) <= r_star)
        .count();
    let cloud: u64 = u
        .belts
        .iter()
        .map(|b| b.solid.iter().sum::<u64>())
        .chain(u.reservoirs.iter().map(|r| r.solid.iter().sum::<u64>()))
        .sum();
    s.no_cloud = cloud == 0;
    let protos = crate::violent::protoplanets(&u, &sys);
    for (w, p) in u.worlds.iter().zip(protos.iter()) {
        let period = period_days(w.a_au, 1.0);
        if w.is_giant() {
            s.giant_cores.push(w.solid_earth());
        }
        if period < 5.0 && (10.0..100.0).contains(&w.mass_earth()) {
            s.hot_neptunes += 1;
        }
        if period >= 400.0 || p.mass < 0.3 {
            continue;
        }
        let ws = crate::early::early_life(p, &fits, &sun);
        s.close.push(Close {
            period_d: period,
            core: p.mass,
            gas_share: ws.envelope_fraction,
            radius: ws.radius,
            giant: w.is_giant(),
            a_au: w.a_au,
            mass: w.mass_earth(),
        });
    }
    // Neighbours among Kepler-like planets (inside 400 days, over 1 Earth
    // radius): period ratio, spacing in mutual Hill radii, resonance.
    let seen: Vec<Close> = s
        .close
        .iter()
        .copied()
        .filter(|c| c.radius >= 1.0)
        .collect();
    for pair in seen.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        let r = b.period_d / a.period_d;
        s.ratios.push(r);
        let rh = m::cbrt((a.mass + b.mass) / (3.0 * crate::growth::MSUN_IN_EARTH))
            * 0.5
            * (a.a_au + b.a_au);
        s.hill.push((b.a_au - a.a_au) / rh);
        if FIRST_ORDER.iter().any(|q| r / q >= 1.0 && r / q < 1.03) {
            s.near += 1;
        }
    }
    s
}

/// Giant shares (inside 10 AU, at the end of the gas) of a population.
fn giant_share(k: u64, mass: f64, feh: f64, n: u64) -> f64 {
    let hits = par(n, |i| {
        let (_, g): (_, Growth) = one(100_000 * k + i, mass, feh);
        g.bodies.iter().any(|b| b.is_giant() && b.a_au < 10.0)
    });
    hits.iter().filter(|x| **x).count() as f64 / n as f64
}

/// Map `f` over 0..n on all cores, results in index order.
fn par<T: Send, F: Fn(u64) -> T + Sync>(n: u64, f: F) -> Vec<T> {
    let threads = std::thread::available_parallelism().map_or(1, |x| x.get()) as u64;
    let chunk = n.div_ceil(threads.max(1));
    std::thread::scope(|sc| {
        let hs: Vec<_> = (0..threads)
            .map(|t| {
                let f = &f;
                sc.spawn(move || {
                    let lo = t * chunk;
                    let hi = ((t + 1) * chunk).min(n);
                    (lo..hi).map(f).collect::<Vec<T>>()
                })
            })
            .collect();
        hs.into_iter()
            .flat_map(|h| h.join().expect("board thread"))
            .collect()
    })
}

fn median(v: &mut [f64]) -> f64 {
    if v.is_empty() {
        return f64::NAN;
    }
    v.sort_by(|a, b| a.total_cmp(b));
    v[v.len() / 2]
}

/// The board: `n` Sun-like systems through the whole pipeline, `n` more per
/// comparison population through growth.
pub fn board(n: u64) -> Vec<Row> {
    let samples = par(n, |i| sun_like(100_000 + i));
    let nf = n as f64;
    let count = |f: &dyn Fn(&Sample) -> bool| samples.iter().filter(|s| f(s)).count() as f64;
    let mut rows = vec![];
    let mut row = |key, value, lo, hi, what, source| {
        rows.push(Row {
            key,
            value,
            lo,
            hi,
            what,
            source,
        })
    };

    // Absolute rows.
    row(
        "books_close",
        count(&|s| s.books) / nf,
        1.0,
        1.0,
        "share of systems whose growth and violent-phase books both close",
        "mass is conserved",
    );
    row(
        "no_world_inside_its_star",
        samples.iter().map(|s| s.inside_star).sum::<usize>() as f64,
        0.0,
        0.0,
        "worlds whose pericentre lies inside the star",
        "a world inside its star is gone",
    );
    row(
        "systems_without_small_bodies",
        count(&|s| s.no_cloud) / nf,
        0.0,
        0.10,
        "share of systems with no belt or reservoir after the violent phase",
        "debris discs round about 20% of Sun-like stars are a floor (Eiroa et al. 2013, A&A 555, A11)",
    );

    // Kepler-like planets: over 1 Earth radius, inside 400 days.
    let kep = |s: &Sample| s.close.iter().filter(|c| c.radius >= 1.0).count();
    let hosts = count(&|s| kep(s) > 0);
    row(
        "kepler_like_hosts",
        hosts / nf,
        0.24,
        0.36,
        "share of Sun-like stars with a planet over 1 Earth radius inside 400 days",
        "30 +- 3% (Zhu et al. 2018, ApJ 860, 101); two standard errors",
    );
    row(
        "planets_per_kepler_host",
        samples.iter().map(kep).sum::<usize>() as f64 / hosts.max(1.0),
        2.4,
        3.6,
        "such planets per host",
        "3.0 +- 0.3 (Zhu et al. 2018, ApJ 860, 101); two standard errors",
    );

    // Close-in cores, under 100 days, 1 Earth mass and up, not giants.
    let inner: Vec<Close> = samples
        .iter()
        .flat_map(|s| s.close.iter().copied())
        .filter(|c| c.period_d < 100.0 && c.core >= 1.0 && !c.giant)
        .collect();
    let mut cores: Vec<f64> = inner.iter().map(|c| c.core).collect();
    row(
        "close_in_core_median",
        median(&mut cores),
        2.0,
        8.0,
        "median core mass of non-giant planets inside 100 days, Earth masses",
        "core masses peak near 4 Earth masses (Rogers and Owen 2021, MNRAS 503, 1526)",
    );
    let mut gas48: Vec<f64> = inner
        .iter()
        .filter(|c| (4.0..8.0).contains(&c.core))
        .map(|c| c.gas_share)
        .collect();
    row(
        "close_in_gas_share_4_to_8",
        median(&mut gas48),
        0.005,
        0.04,
        "median envelope share of 4 to 8 Earth-mass cores inside 100 days, today",
        "a few percent at birth, 1 to 3% today (Rogers and Owen 2021; Owen and Wu 2017, ApJ 847, 29)",
    );
    let over4 = inner.iter().filter(|c| c.radius >= 4.0).count() as f64;
    row(
        "close_in_over_4_radii",
        over4 / (inner.len().max(1) as f64),
        0.0,
        0.10,
        "share of non-giant planets inside 100 days over 4 Earth radii",
        "sub-Saturns are rare next to super-Earths and sub-Neptunes (Fulton et al. 2017, AJ 154, 109)",
    );
    // The radius gap: 0.2 Earth-radius bins from 0.8, inside 100 days, 1 Earth mass and up.
    let mut bins = [0usize; 16];
    for c in &inner {
        let b = ((c.radius - 0.8) / 0.2) as i64;
        if (0..16).contains(&b) {
            bins[b as usize] += 1;
        }
    }
    let mean = |a: usize, b: usize| bins[a..b].iter().sum::<usize>() as f64 / (b - a) as f64;
    let (peak, valley, hump) = (mean(2, 4), mean(5, 8), mean(9, 11));
    eprintln!("board radii 0.8 to 4.0 by 0.2 inside 100 d: {bins:?}");
    row(
        "radius_gap_hump",
        hump / valley.max(0.5),
        1.5,
        f64::INFINITY,
        "planets 2.6 to 3.0 Earth radii against 1.8 to 2.4, per bin",
        "about 2 (Fulton and Petigura 2018, AJ 156, 264)",
    );
    row(
        "radius_gap_peak",
        peak / valley.max(0.5),
        1.5,
        f64::INFINITY,
        "planets 1.2 to 1.6 Earth radii against 1.8 to 2.4, per bin",
        "a valley near 1.8 Earth radii (Fulton et al. 2017, AJ 154, 109)",
    );
    row(
        "hot_neptunes_per_star",
        samples.iter().map(|s| s.hot_neptunes).sum::<usize>() as f64 / nf,
        0.0,
        0.01,
        "10 to 100 Earth-mass planets inside 5 days, per star",
        "a dearth of Neptunes inside about 5 days (Mazeh, Holczer and Faigler 2016, A&A 589, A75); the ceiling is a reading, not a quoted rate",
    );

    // Giants.
    row(
        "hot_jupiters",
        count(&|s| s.hot) / nf,
        0.004,
        0.016,
        "share of Sun-like stars with a giant inside 0.1 AU",
        "1.2 +- 0.38% (Wright et al. 2012, ApJ 753, 160); 0.4 to 0.6% from Kepler",
    );
    let giants = count(&|s| s.giant) / nf;
    row(
        "giants_inside_10_au",
        giants,
        0.10,
        0.20,
        "share of Sun-like stars with a giant inside 10 AU, after the violent phase",
        "10 to 20% (Cumming et al. 2008, PASP 120, 531; Fulton et al. 2021, ApJS 255, 14)",
    );
    let mut gcores: Vec<f64> = samples
        .iter()
        .flat_map(|s| s.giant_cores.iter().copied())
        .collect();
    row(
        "giant_core_median",
        median(&mut gcores),
        8.0,
        25.0,
        "median heavy-element mass of a giant, Earth masses",
        "about 10 to 20 (Jupiter and Saturn interiors; Bitsch et al. 2019, A&A 623, A88)",
    );
    let g0 = count(&|s| s.giant_growth) / nf;
    let gu = giant_share(2, 1.0, 0.3, n);
    let gd = giant_share(3, 1.0, -0.3, n);
    let gm = giant_share(4, 0.4, 0.0, n);
    let gf = giant_share(5, 1.6, 0.0, n);
    let r = |x: f64, y: f64| x / y.max(1.0 / nf);
    row(
        "giants_metal_rich",
        r(gu, g0),
        1.5,
        3.5,
        "giants at +0.3 dex against solar, end of the gas",
        "10^(1.2 [Fe/H]) gives 2.3 times (Johnson et al. 2010, PASP 122, 905)",
    );
    row(
        "giants_metal_poor",
        r(g0, gd),
        1.5,
        3.5,
        "giants at solar against -0.3 dex, end of the gas",
        "10^(1.2 [Fe/H]) gives 2.3 times (Johnson et al. 2010, PASP 122, 905)",
    );
    row(
        "giants_f_a_stars",
        r(gf, g0),
        1.4,
        1.8,
        "giants at 1.6 solar masses against 1.0",
        "proportional to M^(1.0 +- 0.3) (Johnson et al. 2010, PASP 122, 905)",
    );
    row(
        "giants_m_dwarfs",
        r(gm, g0),
        0.25,
        0.6,
        "giants at 0.4 solar masses against 1.0",
        "proportional to M^(1.0 +- 0.3) (Johnson et al. 2010, PASP 122, 905)",
    );

    // Spacing.
    let mut ratios: Vec<f64> = samples
        .iter()
        .flat_map(|s| s.ratios.iter().copied())
        .collect();
    let mut hill: Vec<f64> = samples
        .iter()
        .flat_map(|s| s.hill.iter().copied())
        .collect();
    let pairs = ratios.len().max(1) as f64;
    let near = samples.iter().map(|s| s.near).sum::<usize>() as f64;
    row(
        "period_ratio_median",
        median(&mut ratios),
        1.9,
        2.2,
        "median period ratio of neighbouring Kepler-like planets",
        "a broad peak between 1.5 and 2 with a tail beyond (Steffen and Hwang 2015, MNRAS 448, 1956); the range is read from that histogram, no paper quotes a median",
    );
    row(
        "hill_spacing_median",
        median(&mut hill),
        15.0,
        25.0,
        "median spacing of neighbouring Kepler-like planets, mutual Hill radii",
        "about 20 most common, 93% over 10 (Weiss et al. 2018, AJ 155, 48)",
    );
    row(
        "pairs_near_resonance",
        near / pairs,
        0.11,
        0.19,
        "share of neighbouring pairs within 3% wide of a first-order resonance",
        "15 +- 2% of mature pairs (Dai et al. 2024, AJ 168, 239); two standard errors",
    );
    rows
}

/// Print the board; return the must-hold rows that fail.
pub fn print(rows: &[Row]) -> Vec<String> {
    let mut failed = vec![];
    for r in rows {
        let mark = match (r.must(), r.holds()) {
            (true, true) => "MUST ok",
            (true, false) => "MUST FAIL",
            (false, true) => "short? ok",
            (false, false) => "logged short",
        };
        eprintln!(
            "{:<32} {:>10.4}  [{} .. {}]  {:<12}  {} ({})",
            r.key, r.value, r.lo, r.hi, mark, r.what, r.source
        );
        if r.must() && !r.holds() {
            failed.push(format!(
                "{} = {} outside [{}, {}]",
                r.key, r.value, r.lo, r.hi
            ));
        }
    }
    failed
}

/// The scoreboard gate: every row printed, every must-hold row asserted.
/// `SB_N` sets systems per population (2,000 by default).
#[test]
fn formation_scoreboard() {
    let n: u64 = std::env::var("SB_N")
        .ok()
        .and_then(|x| x.parse().ok())
        .unwrap_or(2000);
    let rows = board(n);
    let failed = print(&rows);
    assert!(failed.is_empty(), "must-hold rows failed: {failed:?}");
}

#[test]
#[ignore]
fn probe_close_in_envelopes() {
    let fits = crate::hurley::Fits::new(crate::hurley::Z_SUN);
    let sun = crate::lifeline::LifeLine::new(&fits, 1.0).unwrap();
    let rows = par(1000, |i| {
        let n = 100_000 + i;
        let (disc, g) = one(n, 1.0, 0.0);
        let mut out = vec![];
        for b in &g.bodies {
            let p = 365.25 * m::pow(b.a_au, 1.5);
            if p < 100.0 && (4.0..8.0).contains(&b.solid_earth()) {
                out.push(("growth", b.gas_earth() / b.mass_earth(), 0.0, 0.0, b.a_au));
            }
        }
        let u = upheave(&Seed::from_text("f3-population"), &system(n), &disc, &g);
        for (w, pp) in u
            .worlds
            .iter()
            .zip(crate::violent::protoplanets(&u, &system(n)))
        {
            let p = 365.25 * m::pow(w.a_au, 1.5);
            if p < 100.0 && (4.0..8.0).contains(&w.solid_earth()) {
                let ws = crate::early::early_life(&pp, &fits, &sun);
                out.push((
                    "violent",
                    w.gas_earth() / w.mass_earth(),
                    ws.envelope_fraction,
                    ws.radius,
                    w.a_au,
                ));
            }
        }
        out
    });
    let all: Vec<_> = rows.into_iter().flatten().collect();
    for stage in ["growth", "violent"] {
        let mut v: Vec<(f64, f64, f64, f64)> = all
            .iter()
            .filter(|r| r.0 == stage)
            .map(|r| (r.1, r.2, r.3, r.4))
            .collect();
        v.sort_by(|a, b| a.0.total_cmp(&b.0));
        let q = |k: f64| v[((v.len() as f64 - 1.0) * k) as usize];
        eprintln!(
            "{stage}: n {} gas share p10 {:?} p50 {:?} p90 {:?}",
            v.len(),
            q(0.1),
            q(0.5),
            q(0.9)
        );
    }
}
