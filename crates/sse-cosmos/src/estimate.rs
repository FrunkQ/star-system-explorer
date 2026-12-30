//! GW2: the quick estimate of a galaxy nobody has opened (design
//! SSE4-galaxies-fed-by-the-web, section 7).
//!
//! What a galaxy holds follows from its halo's mass, from how early that mass
//! came together, from how fast it turns, for gas that turns fast settles wide
//! and thin and makes its stars slowly, and from how fast its black hole grows,
//! for a big one keeps its gas too hot to cool. So the full working is run once
//! on a grid of the four, and any galaxy's stars, gas, metals and black hole are read off it at any
//! date. One table, read by the web's light, the matter ledger and the home
//! search alike.
//!
//! The grid's haloes grow as the web feeds them (`supply`), each starved at
//! its own date, turning slowly and turning fast, with a slow, a middling and
//! a fast hole. Each is worked `PASTS` times over with a different drawn list of great collisions, and the mean kept, so
//! the estimate holds what collisions do on average; which ones a galaxy
//! really had is the full working's. What that costs is measured in `estimate_tests.rs`, and is the
//! "about" to show beside an estimate.

use crate::galaxy::{grow, GalaxyParams, GalaxyState, Line};
use crate::haloes::{Halo, Haloes};
use crate::landing::Laws;
use crate::supply::Supply;
use sse_core::math as m;
use std::cell::OnceCell;

/// Steps of halo mass today, decades.
const STEP: f64 = 0.25;
/// When the web stopped feeding each halo of a mass, as redshifts. The first
/// is still fed; earlier than the last there are next to none.
const STARVED_Z: [f64; 7] = [0.0, 0.3, 0.7, 1.3, 2.2, 3.5, 6.0];

/// Drawn pasts behind each template.
const PASTS: u32 = 4;

/// The two spins, and the slow and fast draws of its hole's growth, each halo
/// is worked at: this many spreads either side of the middle. Four haloes in
/// five lie between.
const SPREADS: f64 = 1.28;

/// One template halo turning slowly and turning fast, and at each with a slow
/// hole, a middling one and a fast one.
struct Template {
    /// The universe's size when it had half its mass (1: today).
    half_a: f64,
    by_spin: [[Grown; 3]; 2],
}

/// A template halo's galaxy through time, as shares of its halo then.
struct Grown {
    line: Vec<Shares>,
    /// Gas its winds threw out and not yet back, today.
    thrown_out: f64,
}

/// What a galaxy holds, as shares of its halo's mass at the same date.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Shares {
    /// The universe's size at that date (1: today).
    pub a: f64,
    pub stars: f64,
    pub bulge: f64,
    pub gas: f64,
    /// Metals in that gas.
    pub metals: f64,
    pub black_hole: f64,
    /// Star formation, per year.
    pub sfr: f64,
}

impl Template {
    /// The mean galaxies of a halo of `mass` starved at the grid's `i`th date.
    // plumbing: the full working, run at each corner.
    fn new(hs: &Haloes, gp: &GalaxyParams, mass: f64, i: usize, row: u32) -> Self {
        let supply = Supply::starved_at(hs.cosmo, hs.web, mass, STARVED_Z[i]);
        let mut pasts = vec![];
        for p in 0..PASTS {
            let key = format!("estimate-{row}-{i}-{p}");
            let addr = hs.universe.child_key("halo", &key).expect("valid key");
            pasts.push(hs.fed_at(mass, supply.clone(), &addr));
        }
        // Fed alike, they share one line.
        let laws = Laws::held();
        let line = Line::new(hs.cosmo, gp, &pasts[0], &laws);
        let with = (&line, &laws);
        Template {
            half_a: 1.0 / (1.0 + pasts[0].z_half),
            by_spin: spins(hs).map(|spin| {
                [-SPREADS, 0.0, SPREADS].map(|hole| Grown::new(hs, gp, &pasts, with, (spin, hole)))
            }),
        }
    }
}

/// The slow spin and the fast one.
// plumbing: two places on the pack's spread.
fn spins(hs: &Haloes) -> [f64; 2] {
    let p = &hs.params;
    [-SPREADS, SPREADS].map(|x| p.spin_median * m::exp(p.spin_sigma_ln * x))
}

impl Grown {
    /// The mean galaxy of a halo with each of these pasts, turning so fast,
    /// its hole growing so fast.
    // plumbing: the full working, run and averaged.
    fn new(
        hs: &Haloes,
        gp: &GalaxyParams,
        pasts: &[Halo],
        with: (&Line, &Laws),
        (spin, hole): (f64, f64),
    ) -> Self {
        let each = 1.0 / pasts.len() as f64;
        let (mut line, mut thrown_out) = (vec![], 0.0);
        for h in pasts {
            let mut h = h.clone();
            (h.spin, h.hole) = (spin, hole);
            let g = grow(hs.cosmo, gp, &h, with, &[], None, None, None);
            thrown_out += g.outside / g.now.halo.max(1.0) * each;
            if line.is_empty() {
                line = vec![Shares::default(); g.history.len()];
            }
            for (sum, s) in line.iter_mut().zip(&g.history) {
                *sum = sum.plus(&Shares::of(s), each);
            }
        }
        Grown { line, thrown_out }
    }
}

impl Shares {
    /// Whether it has stopped making stars, by the full working's own test.
    // plumbing: the galaxy's rate per star against the pack's limit.
    pub fn quenched(&self, gp: &GalaxyParams) -> bool {
        self.stars > 0.0 && self.sfr < gp.quenched_ssfr * self.stars
    }

    // plumbing: a weighted sum.
    fn plus(&self, o: &Shares, k: f64) -> Shares {
        Shares {
            a: self.a + k * o.a,
            stars: self.stars + k * o.stars,
            bulge: self.bulge + k * o.bulge,
            gas: self.gas + k * o.gas,
            metals: self.metals + k * o.metals,
            black_hole: self.black_hole + k * o.black_hole,
            sfr: self.sfr + k * o.sfr,
        }
    }

    // plumbing: one state over its halo.
    fn of(s: &GalaxyState) -> Self {
        let k = 1.0 / s.halo.max(1.0);
        Shares {
            a: 1.0 / (1.0 + s.z),
            stars: s.stars * k,
            bulge: s.bulge * k,
            gas: s.gas * k,
            metals: s.gas * s.z_gas * k,
            black_hole: s.black_hole * k,
            sfr: s.sfr * k,
        }
    }

    // plumbing: straight between two.
    fn between(&self, o: &Shares, f: f64) -> Shares {
        Shares::default().plus(self, 1.0 - f).plus(o, f)
    }
}

/// The grid: mass today by when half of it was in place, by spin, by hole.
pub struct Estimates {
    lm0: f64,
    /// The slow spin and the fast one, as logs.
    ln_spin: [f64; 2],
    /// One row a mass, worked out when first asked for (`work_out`).
    rows: Vec<OnceCell<Vec<Template>>>,
}

impl Estimates {
    /// The full working on the grid's haloes, from `lo` to `hi` solar masses.
    // plumbing: lays out the grid and works it all.
    pub fn new(hs: &Haloes, gp: &GalaxyParams, lo: f64, hi: f64) -> Self {
        let all = Self::later(hs, lo, hi);
        all.work_out_all(hs, gp);
        all
    }

    /// The same grid with nothing worked yet. Each mass takes about a third of
    /// a second in a browser, so a reader works out those it reads.
    // plumbing: lays out the grid.
    pub fn later(hs: &Haloes, lo: f64, hi: f64) -> Self {
        let lm0 = m::log10(lo);
        let n = m::ceil((m::log10(hi) - lm0) / STEP) as usize + 1;
        Estimates {
            lm0,
            ln_spin: spins(hs).map(m::ln),
            rows: (0..n).map(|_| OnceCell::new()).collect(),
        }
    }

    /// Work out what is read for a halo of `mass`, if it has not been. The
    /// grid's haloes and physics must be the ones it was laid out for.
    // plumbing: fills the rows either side.
    pub fn work_out(&self, hs: &Haloes, gp: &GalaxyParams, mass: f64) {
        let (i, j, _) = self.rows_at(mass);
        for k in [i, j] {
            self.row(hs, gp, k);
        }
    }

    /// Work out every mass.
    // plumbing: fills the rows.
    pub fn work_out_all(&self, hs: &Haloes, gp: &GalaxyParams) {
        for k in 0..self.rows.len() {
            self.row(hs, gp, k);
        }
    }

    // plumbing: one row, once.
    fn row(&self, hs: &Haloes, gp: &GalaxyParams, k: usize) {
        self.rows[k].get_or_init(|| {
            let mass = m::pow(10.0, self.lm0 + STEP * k as f64);
            let fed = |i: usize| Template::new(hs, gp, mass, i, k as u32);
            (0..STARVED_Z.len()).map(fed).collect()
        });
    }

    // plumbing: a row that has been worked.
    fn worked(&self, k: usize) -> &[Template] {
        self.rows[k].get().expect("worked out before it is read")
    }

    /// A halo's galaxy at a date (told as the universe's size, 1: today), by
    /// its mass today, when half of that was in place (told alike), how fast it
    /// turns and how fast its hole grows (`Halo::hole`), as shares of its mass then. Nothing before the first date.
    // plumbing: reads the grid, straight between its lines.
    pub fn at(&self, mass: f64, half_a: f64, (spin, hole): (f64, f64), at: f64) -> Shares {
        let read = |r: &[Template]| {
            let (a, b, f) = between(r, half_a);
            let of = |t: &Template| {
                let [slow, fast] = t.by_spin.each_ref().map(|holes| {
                    let (small, big, f) = two_holes(holes, hole);
                    along(&small.line, at).between(&along(&big.line, at), f)
                });
                slow.between(&fast, self.fast(spin))
            };
            of(a).between(&of(b), f)
        };
        let (a, b, f) = self.rows_at(mass);
        read(self.worked(a)).between(&read(self.worked(b)), f)
    }

    /// The gas its winds threw out and that is not yet back today, as a share
    /// of its mass.
    // plumbing: the same read, of one number.
    pub fn thrown_out(&self, mass: f64, half_a: f64, (spin, hole): (f64, f64)) -> f64 {
        let mid = |a: f64, b: f64, f: f64| a + (b - a) * f;
        let read = |r: &[Template]| {
            let (a, b, f) = between(r, half_a);
            let of = |t: &Template| {
                let [slow, fast] = t.by_spin.each_ref().map(|holes| {
                    let (small, big, f) = two_holes(holes, hole);
                    mid(small.thrown_out, big.thrown_out, f)
                });
                mid(slow, fast, self.fast(spin))
            };
            mid(of(a), of(b), f)
        };
        let (a, b, f) = self.rows_at(mass);
        mid(read(self.worked(a)), read(self.worked(b)), f)
    }

    /// How far a spin lies from the slow one to the fast.
    // plumbing: a place between two logs.
    fn fast(&self, spin: f64) -> f64 {
        let [a, b] = self.ln_spin;
        ((m::ln(spin.max(1.0e-6)) - a) / (b - a)).clamp(0.0, 1.0)
    }

    // plumbing: the rows either side of a mass, and how far between.
    fn rows_at(&self, mass: f64) -> (usize, usize, f64) {
        let x = ((m::log10(mass.max(1.0)) - self.lm0) / STEP).max(0.0);
        let i = (x as usize).min(self.rows.len() - 1);
        let j = (i + 1).min(self.rows.len() - 1);
        (i, j, (x - i as f64).clamp(0.0, 1.0))
    }
}

/// The two hole growths a draw lies between, and how far from the slower.
// plumbing: finds a place in a table.
fn two_holes([slow, middle, fast]: &[Grown; 3], draw: f64) -> (&Grown, &Grown, f64) {
    let x = (draw / SPREADS).clamp(-1.0, 1.0);
    if x < 0.0 {
        (slow, middle, 1.0 + x)
    } else {
        (middle, fast, x)
    }
}

/// One mass's templates either side of a half-mass date, and how far between
/// (they run from the latest to the earliest).
// plumbing: finds a place in a table.
fn between(row: &[Template], half_a: f64) -> (&Template, &Template, f64) {
    let j = row
        .partition_point(|r| r.half_a > half_a)
        .clamp(1, row.len() - 1);
    let (a, b) = (&row[j - 1], &row[j]);
    let f = (a.half_a - half_a) / (a.half_a - b.half_a);
    (a, b, f.clamp(0.0, 1.0))
}

/// One template at a date, straight between its states.
// plumbing: a table read.
fn along(line: &[Shares], at: f64) -> Shares {
    let i = line.partition_point(|s| s.a <= at);
    match (i.checked_sub(1).map(|k| &line[k]), line.get(i)) {
        (Some(a), Some(b)) => a.between(b, (at - a.a) / (b.a - a.a)),
        (Some(a), None) => *a,
        _ => Shares::default(),
    }
}
