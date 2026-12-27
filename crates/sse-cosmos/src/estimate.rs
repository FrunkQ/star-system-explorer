//! GW2: the quick estimate of a galaxy nobody has opened (design
//! SSE4-galaxies-fed-by-the-web, section 7).
//!
//! What a galaxy holds follows from its halo's mass and from how early that
//! mass came together. So the full working is run once on a grid of the two,
//! and any galaxy's stars, gas, metals and black hole are read off it at any
//! date. One table, read by the web's light, the matter ledger and the home
//! search alike.
//!
//! The grid's haloes grow as the web feeds them (`supply`), each starved at
//! its own date. Each is worked `PASTS` times over with a different drawn list
//! of great collisions, and the mean kept, so the estimate holds what
//! collisions do on average; which ones a galaxy really had is the full
//! working's. What that costs is measured in `estimate_tests.rs`, and is the
//! "about" to show beside an estimate.

use crate::galaxy::{evolve, GalaxyParams, GalaxyState};
use crate::haloes::Haloes;
use crate::supply::Supply;
use sse_core::math as m;

/// Steps of halo mass today, decades.
const STEP: f64 = 0.25;
/// When the web stopped feeding each halo of a mass, as redshifts. The first
/// is still fed; earlier than the last there are next to none.
const STARVED_Z: [f64; 7] = [0.0, 0.3, 0.7, 1.3, 2.2, 3.5, 6.0];

/// Drawn pasts behind each template.
const PASTS: u32 = 2;

/// One template halo's galaxy through time, as shares of its halo then.
struct Template {
    /// The universe's size when it had half its mass (1: today).
    half_a: f64,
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
    /// The mean galaxy of a halo of `mass` starved at the grid's `i`th date.
    // plumbing: the full working, run and averaged.
    fn new(hs: &Haloes, gp: &GalaxyParams, mass: f64, i: usize, row: u32) -> Self {
        let supply = Supply::starved_at(hs.cosmo, hs.web, mass, STARVED_Z[i]);
        let (mut half_a, mut line, mut thrown_out) = (0.0, vec![], 0.0);
        for p in 0..PASTS {
            let key = format!("estimate-{row}-{i}-{p}");
            let addr = hs.universe.child_key("halo", &key).expect("valid key");
            let h = hs.fed_at(mass, supply.clone(), &addr);
            half_a = 1.0 / (1.0 + h.z_half);
            let g = evolve(hs.cosmo, gp, &h);
            thrown_out += g.ejected_now / g.now.halo.max(1.0) / f64::from(PASTS);
            if line.is_empty() {
                line = vec![Shares::default(); g.history.len()];
            }
            for (sum, s) in line.iter_mut().zip(&g.history) {
                *sum = sum.plus(&Shares::of(s), 1.0 / f64::from(PASTS));
            }
        }
        Template {
            half_a,
            line,
            thrown_out,
        }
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

/// The grid: mass today by when half of it was in place.
pub struct Estimates {
    lm0: f64,
    rows: Vec<Vec<Template>>,
}

impl Estimates {
    /// The full working on the grid's haloes, from `lo` to `hi` solar masses.
    // plumbing: lays out the grid.
    pub fn new(hs: &Haloes, gp: &GalaxyParams, lo: f64, hi: f64) -> Self {
        let lm0 = m::log10(lo);
        let n = m::ceil((m::log10(hi) - lm0) / STEP) as u32 + 1;
        let rows = (0..n)
            .map(|k| {
                let mass = m::pow(10.0, lm0 + STEP * f64::from(k));
                let fed = |i: usize| Template::new(hs, gp, mass, i, k);
                (0..STARVED_Z.len()).map(fed).collect()
            })
            .collect();
        Estimates { lm0, rows }
    }

    /// A halo's galaxy at a date, by its mass today and when half of it was
    /// in place, both dates told as the universe's size (1: today), as shares
    /// of its mass then. Nothing before the first date.
    // plumbing: reads the grid, straight between its lines.
    pub fn at(&self, mass: f64, half_a: f64, at: f64) -> Shares {
        let read = |r: &[Template]| {
            let (a, b, f) = between(r, half_a);
            along(&a.line, at).between(&along(&b.line, at), f)
        };
        let (a, b, f) = self.rows_at(mass);
        read(a).between(&read(b), f)
    }

    /// The gas its winds threw out and that is not yet back today, as a share
    /// of its mass.
    // plumbing: the same read, of one number.
    pub fn thrown_out(&self, mass: f64, half_a: f64) -> f64 {
        let read = |r: &[Template]| {
            let (a, b, f) = between(r, half_a);
            a.thrown_out + (b.thrown_out - a.thrown_out) * f
        };
        let (a, b, f) = self.rows_at(mass);
        read(a) + (read(b) - read(a)) * f
    }

    // plumbing: the rows either side of a mass, and how far between.
    fn rows_at(&self, mass: f64) -> (&[Template], &[Template], f64) {
        let x = ((m::log10(mass.max(1.0)) - self.lm0) / STEP).max(0.0);
        let i = (x as usize).min(self.rows.len() - 1);
        let j = (i + 1).min(self.rows.len() - 1);
        (&self.rows[i], &self.rows[j], (x - i as f64).clamp(0.0, 1.0))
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
