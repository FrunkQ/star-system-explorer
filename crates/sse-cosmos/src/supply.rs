//! GW1: a halo's supply, from the web (design SSE4-galaxies-fed-by-the-web,
//! section 4.1; measured in `handover/packages/R6-galaxies-on-the-engine.md`).
//!
//! Where a halo's matter started, the web's own tide says how long it went on
//! being fed (block `sse.web.feeding_ends`). Until then it grows as a fed
//! halo does (`sse.web.fed_rate`): faster than the published average, because
//! that average holds the haloes no longer fed too. After it, nothing loose
//! falls in; its quoted mass still creeps up while the universe thins round
//! it (`sse.web.settled_creep`). Its galaxy's gas follows the quoted mass:
//! gas cools inward where dark matter does not (Wetzel and Nagai 2015,
//! doi:10.1088/0004-637X/808/1/40).
//!
//! No dice, and nothing tuned.

use crate::cosmology::Cosmology;
use crate::haloes::correa;
use crate::infall::concentration_dm14;
use crate::web::{sym3_eigenvalues, Cache, Web};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;

/// The mass line's grid in ln(1 + z): from far in the future to z = 20.
const U0: f64 = -3.0;
const STEP: f64 = 0.05;
const NODES: usize = 122;
/// The concentration fit (Dutton and Macciò 2014) runs from z = 0 to 5.
const FIT_Z: f64 = 5.0;

/// What feeds one halo, and the mass line it gives.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Supply {
    /// The linear tide's three squeezes today, strongest first, where the
    /// halo's matter started, smoothed at its own mass. None for a reference
    /// halo with no place in the web, which follows the average.
    pub tide: Option<[f64; 3]>,
    /// Redshift at which the web stopped feeding it (below 0: still to come).
    /// None: it never does, or there is no tide to say.
    pub fed_until_z: Option<f64>,
    /// When a bigger halo caught it: the gas round it is that one's from then.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caught_z: Option<f64>,
    /// ln M(z) / M(today) on the grid.
    line: Vec<f64>,
}

/// One law of the supply, from the physics in force.
fn law(id: &str) -> sse_physics::Law {
    sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"))
}

struct Laws<'a> {
    c: &'a Cosmology,
    creep: sse_physics::Law,
    average: sse_physics::Law,
    fed: sse_physics::Law,
}

impl Laws<'_> {
    /// How fast the expansion rate falls, -d ln H / d ln a, at ln(1 + z) = u.
    // plumbing: a centred difference of the expansion rate.
    fn thinning(&self, u: f64) -> f64 {
        let e = 1.0e-3;
        (m::ln(self.c.e(m::exp(-u - e))) - m::ln(self.c.e(m::exp(-u + e)))) / (2.0 * e)
    }

    /// The edge's and the mass's creep for one unit of ln a.
    fn creep(&self, conc: f64, u: f64) -> [f64; 2] {
        self.creep_at(conc, self.thinning(u))
    }

    /// As `creep`, where the expansion rate falls `t` per unit of ln a.
    fn creep_at(&self, conc: f64, t: f64) -> [f64; 2] {
        let mut out = [0.0; 2];
        self.creep
            .run_into(&[conc], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        [out[0] * t, out[1] * t]
    }

    /// Its concentration, by the fit of Dutton and Macciò, held to the fit's
    /// own range of dates.
    // plumbing: turns the grid's date into the fit's.
    fn conc(&self, mass: f64, u: f64) -> f64 {
        let z = (m::exp(u) - 1.0).clamp(0.0, FIT_Z);
        concentration_dm14(mass, z, self.c.h)
    }

    /// Settle a halo of ln concentration `lc` from `from` to a later `to`
    /// (smaller u): what ln mass it gains, and its ln concentration then.
    // plumbing: midpoint steps of the creep law.
    fn settle(&self, lc: f64, from: f64, to: f64) -> (f64, f64) {
        let (h, thins) = self.settling(from, to);
        self.settle_along(lc, h, &thins)
    }

    /// The steps from one date to a later one: their length, and how fast the
    /// expansion rate falls in the middle of each.
    // plumbing: cuts the way in even steps.
    fn settling(&self, from: f64, to: f64) -> (f64, Vec<f64>) {
        let n = m::ceil((from - to) / STEP).max(1.0);
        let h = (from - to) / n;
        let middle = |k: u32| from - (f64::from(k) + 0.5) * h;
        (h, (0..n as u32).map(|k| self.thinning(middle(k))).collect())
    }

    /// `settle`, along steps worked out before.
    // plumbing: midpoint steps of the creep law.
    fn settle_along(&self, mut lc: f64, h: f64, thins: &[f64]) -> (f64, f64) {
        let mut gain = 0.0;
        for t in thins {
            let half = self.creep_at(m::exp(lc), *t)[0] * 0.5 * h;
            let r = self.creep_at(m::exp(lc + half), *t);
            lc += r[0] * h;
            gain += r[1] * h;
        }
        (gain, lc)
    }
}

/// How lopsided the tide is that ends the feeding at a redshift.
// plumbing: the stall law read the other way round.
fn lopsided(c: &Cosmology, fed_until_z: f64) -> f64 {
    let unit = law("sse.web.feeding_ends").run1(&[1.0, 0.0]);
    unit.unwrap_or_else(|e| panic!("{e}")) / c.growth(1.0 / (1.0 + fed_until_z))
}

/// The average halo's ln M(z) / M(today) and its growth rate at ln(1 + z) = u.
fn average_growth(law: &sse_physics::Law, u: f64, al: f64, be: f64) -> [f64; 2] {
    let mut out = [0.0; 2];
    law.run_into(&[u, al, be], &mut out)
        .unwrap_or_else(|e| panic!("{e}"));
    out
}

impl Supply {
    /// The published average for haloes of this mass (Correa et al. 2015):
    /// for a reference halo, or one swallowed long ago whose place is gone.
    // plumbing: reads the growth law along the grid.
    pub fn average(c: &Cosmology, mass: f64) -> Self {
        let (al, be) = correa(c, mass);
        let grows = law("sse.web.average_growth");
        let mut line = vec![0.0; NODES];
        for (k, x) in line.iter_mut().enumerate().skip(today()) {
            *x = average_growth(&grows, U0 + STEP * k as f64, al, be)[0];
        }
        let mut s = Supply {
            tide: None,
            fed_until_z: None,
            caught_z: None,
            line,
        };
        s.forward(|u| average_growth(&grows, u, al, be)[1]);
        s
    }

    /// Fill the line's future by a growth rate, d ln M / d ln a at u.
    // plumbing: midpoint steps along the grid.
    fn forward(&mut self, rate: impl Fn(f64) -> f64) {
        for k in (0..today()).rev() {
            let u = U0 + STEP * (k as f64 + 0.5);
            self.line[k] = self.line[k + 1] + STEP * rate(u);
        }
    }

    /// A catalogued halo's supply: the web's tide where its matter started.
    pub fn from_web(
        c: &Cosmology,
        web: &Web,
        cache: &mut Cache,
        start: [f64; 3],
        mass: f64,
    ) -> Self {
        let tide = Self::pull_at(c, web, cache, start, mass);
        Self::with_tide(c, web, mass, tide)
    }

    /// The linear tide where a halo's matter started, strongest squeeze first.
    // plumbing: the web's tide at the halo's own scale, sorted.
    fn pull_at(
        c: &Cosmology,
        web: &Web,
        cache: &mut Cache,
        start: [f64; 3],
        mass: f64,
    ) -> [f64; 3] {
        let s0 = c.sigma_m(mass);
        let mut tide = sym3_eigenvalues(web.tide_smoothed(cache, start, s0 * s0));
        tide.order_by(|a, b| b.total_cmp(a));
        tide
    }

    /// A fixed halo's supply: the web's tide there, its lopsidedness made
    /// what ended the feeding at the date known for it.
    // plumbing: the stall law read the other way round.
    pub fn stopped_at(
        c: &Cosmology,
        web: &Web,
        cache: &mut Cache,
        (start, mass): ([f64; 3], f64),
        fed_until_z: f64,
    ) -> Self {
        let mut tide = Self::pull_at(c, web, cache, start, mass);
        let lopsided = lopsided(c, fed_until_z);
        let mean = (tide[0] + tide[1] + tide[2]) / 3.0;
        let stretch = lopsided / (tide[0] - tide[2]);
        tide = tide.map(|t| mean + (t - mean) * stretch);
        Self::with_tide(c, web, mass, tide)
    }

    /// A halo of the estimate's grid: fed as the web feeds one of its mass,
    /// until a date.
    pub fn starved_at(c: &Cosmology, web: &Web, mass: f64, fed_until_z: f64) -> Self {
        Self::with_tide(c, web, mass, [lopsided(c, fed_until_z), 0.0, 0.0])
    }

    // plumbing: marches the laws along the grid, out from the stall both ways.
    fn with_tide(c: &Cosmology, web: &Web, mass: f64, tide: [f64; 3]) -> Self {
        let ends = law("sse.web.feeding_ends");
        let ends = |t: f64, u: f64| ends.run1(&[t, u]).unwrap_or_else(|e| panic!("{e}"));
        let laws = Laws {
            c,
            creep: law("sse.web.settled_creep"),
            average: law("sse.web.average_growth"),
            fed: law("sse.web.fed_rate"),
        };
        let stall = c.scale_of_growth(ends(tide[0], tide[2])).map(|a| -m::ln(a));
        let us = stall.unwrap_or(f64::NEG_INFINITY).max(U0 - 1.0);
        let (al, be) = correa(c, mass);
        // The growth that ends the feeding under a unit tide at this mass.
        let unit = ends(1.0, 0.0) / c.sigma_m(mass);
        // d ln M / d ln a of a halo still fed, now holding e^x of its mass.
        let fed = |x: f64, u: f64| {
            let average = average_growth(&laws.average, u, al, be)[1];
            let creep = laws.creep(laws.conc(mass * m::exp(x), u), u)[1];
            let share = web.fed_share(unit / c.growth(m::exp(-u)));
            laws.fed
                .run1(&[average, creep, share])
                .unwrap_or_else(|e| panic!("{e}"))
        };
        // One midpoint step from u, by h in u (back in time when positive).
        let step = |x: f64, u: f64, h: f64| {
            let mid = x - 0.5 * h * fed(x, u);
            x - h * fed(mid, u + 0.5 * h)
        };
        // Its mass when the feeding stopped, so that it has `mass` today.
        let mut at_stall = 0.0;
        if us > 0.0 {
            let (h, thins) = laws.settling(us, 0.0);
            for _ in 0..5 {
                let lc = m::ln(laws.conc(mass * m::exp(at_stall), us));
                at_stall = -laws.settle_along(lc, h, &thins).0;
            }
        }
        let node = |k: usize| U0 + STEP * k as f64;
        let mut line = vec![0.0; NODES];
        // Back from the stall, or from today when it is still being fed.
        let (mut x, mut u) = (at_stall, us.max(0.0));
        for (k, y) in line.iter_mut().enumerate() {
            if node(k) >= u {
                x = step(x, u, node(k) - u);
                u = node(k);
                *y = x;
            }
        }
        // On from today, fed until the stall.
        let (mut x, mut u) = (0.0, 0.0);
        if us < 0.0 {
            for k in (0..today()).rev() {
                let to = node(k).max(us);
                if to >= u {
                    break;
                }
                x = step(x, u, to - u);
                u = to;
                if node(k) >= us {
                    line[k] = x;
                }
            }
        } else {
            (x, u) = (at_stall, us);
        }
        // Settled after it.
        if us > U0 {
            let mut lc = m::ln(laws.conc(mass * m::exp(x), u));
            for k in (0..NODES).rev() {
                if node(k) < u {
                    let (gain, next) = laws.settle(lc, u, node(k));
                    x += gain;
                    lc = next;
                    u = node(k);
                    line[k] = x;
                }
            }
        }
        // The grid passes through today, which holds the catalogue's mass.
        line[today()] = 0.0;
        Supply {
            tide: Some(tide),
            fed_until_z: stall.map(|u| m::exp(u) - 1.0),
            caught_z: None,
            line,
        }
    }

    /// It fell into a bigger halo at redshift `z` and grew no more: what it
    /// held then is what it weighs.
    // plumbing: levels the grid off from a date.
    pub fn end(&mut self, z: f64) {
        let last = m::ln(self.share_at(z));
        // The node just after that date keeps its height, so the line still
        // reads true right up to it; `share_at` levels it there.
        let edge = m::ln((1.0 + z).max(1.0e-12)) - STEP;
        for (k, y) in self.line.iter_mut().enumerate() {
            let past = U0 + STEP * k as f64 <= edge;
            *y = if past { last } else { *y } - last.min(0.0);
        }
        self.caught_z = Some(z);
    }

    /// Its mass at redshift z over its mass today.
    // plumbing: reads the grid, straight in ln M against ln(1 + z).
    pub fn share_at(&self, z: f64) -> f64 {
        let u = m::ln((1.0 + z).max(1.0e-12));
        let y = ((u - U0) / STEP).max(0.0);
        let k = (y as usize).min(NODES - 2);
        let y = self.line[k] + (self.line[k + 1] - self.line[k]) * (y - k as f64);
        m::exp(if self.caught_z.is_some() {
            y.min(self.line[0])
        } else {
            y
        })
    }

    /// The redshift at which it held a share of today's mass (the line never
    /// falls, so there is one); the line's ends beyond them.
    // plumbing: the grid read the other way round.
    pub fn z_when(&self, share: f64) -> f64 {
        let y = m::ln(share.max(f64::MIN_POSITIVE));
        // The line falls along the grid, which runs back in time.
        let k = self.line.partition_point(|x| *x >= y).clamp(1, NODES - 1);
        let (a, b) = (self.line[k - 1], self.line[k]);
        let t = if a > b {
            ((a - y) / (a - b)).clamp(0.0, 1.0)
        } else {
            0.0
        };
        m::exp(U0 + STEP * ((k - 1) as f64 + t)) - 1.0
    }
}

/// The grid's node at z = 0.
fn today() -> usize {
    m::round(-U0 / STEP) as usize
}
