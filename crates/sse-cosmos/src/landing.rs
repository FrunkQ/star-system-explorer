//! AM2: where a disc's gas lies, by how much each part of it turns.
//!
//! Gas that comes in lands where its own turning holds it: an exponential
//! disc whose scale is its turning over twice the circular speed (Mo, Mao
//! and White 1998). It keeps its turning, so when the galaxy's pull changes
//! it moves with it. Stars form where the gas is dense, by the rings' own
//! law, so they take the slow gas of the middle and the fast gas stays
//! outside; what their winds throw out leaves with the turning it had there.

use crate::galaxy::GalaxyParams;
use crate::rings::RingParams;
use sse_core::math as m;
use sse_core::sheet::{PC, YR_JULIAN};
use sse_physics::Law;

const KPC: f64 = 1.0e3 * PC;
const KMS: f64 = 1.0e3;

/// The laws of a disc's gas and stars, from the physics in force.
pub(crate) struct Laws {
    lands: Law,
    made: Law,
    ease: Law,
    size: Law,
    own: Law,
    steady: Law,
    cooled: Law,
    among: Law,
    inward: Law,
    richer: Law,
    sun: f64,
}

impl Laws {
    pub fn held() -> Laws {
        let law = |id: &str| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        Laws {
            lands: law("sse.galaxy.landed_share"),
            made: law("sse.galaxy.stars_from_gas"),
            ease: law("sse.galaxy.wind_ease"),
            size: law("sse.galaxy.disc_size_from_turning"),
            own: law("sse.galaxy.disc_own_speed"),
            steady: law("sse.galaxy.disc_steadiness"),
            cooled: law("sse.galaxy.cooled_turning"),
            among: law("sse.galaxy.lands_among"),
            inward: law("sse.galaxy.inward_flow"),
            richer: law("sse.galaxy.inflow_enrichment"),
            sun: sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun"),
        }
    }

    /// Share of what comes in, turning `mean` per mass (kpc km/s), that lands
    /// between each two of `edges`; the last takes all that lies further out.
    pub fn landed(&self, edges: &[f64], mean: f64) -> Vec<f64> {
        let at: Vec<f64> = edges[1..].iter().map(|j| j * KPC * KMS).collect();
        let mut below = vec![0.0; at.len()];
        self.lands
            .run_many(&[&at, &[mean * KPC * KMS]], &mut below)
            .unwrap_or_else(|e| panic!("{e}"));
        if let Some(last) = below.last_mut() {
            *last = 1.0;
        }
        let mut low = 0.0;
        below
            .iter()
            .map(|high| high - core::mem::replace(&mut low, *high))
            .collect()
    }

    /// How much the disc turns per mass where gas turning `mean` comes down.
    pub fn among(&self, mean: f64) -> f64 {
        let place = self.among.run1(&[mean * KPC * KMS]);
        place.unwrap_or_else(|e| panic!("{e}")) / (KPC * KMS)
    }

    /// How fast, kpc per Gyr, gas `mean` turning drags each place's gas in,
    /// given what lands there in a Gyr and what lies there (one unit of mass
    /// for both), and how far out it is (kpc).
    pub fn drags_in(&self, mean: f64, lands: &[f64], lies: &[f64], at: &[f64]) -> Vec<f64> {
        let turn = [mean * KPC * KMS];
        let place = [self.among(mean) * KPC * KMS];
        let gyr = 1.0e9 * YR_JULIAN;
        let rate: Vec<f64> = lands.iter().map(|x| x / gyr).collect();
        let far: Vec<f64> = at.iter().map(|r| r * KPC).collect();
        let mut out = vec![0.0; at.len()];
        self.inward
            .run_many(&[&turn, &place, &rate, lies, &far], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out.iter().map(|u| u * gyr / KPC).collect()
    }

    /// Metals in gas flowing into a galaxy over its halo gas's, for a halo
    /// of `halo` solar masses.
    pub fn richer(&self, halo: f64) -> f64 {
        let e = self.richer.run1(&[halo * self.sun]);
        e.unwrap_or_else(|e| panic!("{e}"))
    }

    /// How much gas turns per mass once it has cooled out of hot gas that
    /// turns `hot` per mass.
    pub fn cools(&self, hot: f64) -> f64 {
        let kept = self.cooled.run1(&[hot * KPC * KMS]);
        kept.unwrap_or_else(|e| panic!("{e}")) / (KPC * KMS)
    }

    /// Stars made a year on each square parsec, for the gas it holds (solar
    /// masses).
    pub fn stars_per_year(&self, p: &RingParams, gas: &[f64]) -> Vec<f64> {
        let column = self.sun / (PC * PC);
        let pace = p.ks_a * self.sun / YR_JULIAN / (KPC * KPC);
        let gas: Vec<f64> = gas.iter().map(|x| x * column).collect();
        let mut out = vec![0.0; gas.len()];
        let floor = [p.threshold * column];
        self.made
            .run_many(
                &[&gas, &[pace], &[p.ks_n], &floor, &[p.threshold_slope]],
                &mut out,
            )
            .unwrap_or_else(|e| panic!("{e}"));
        out.iter().map(|x| x * YR_JULIAN / column).collect()
    }

    /// How much more wind each place loses than the galaxy does, given how
    /// fast stars form at each and how far out it is (kpc), in a halo `reach`
    /// kpc across. The whole disc's wind is the galaxy's own, whatever its
    /// shape.
    pub fn wind_shares(&self, places: &[(f64, f64)], reach: f64, slope: f64) -> Vec<f64> {
        let at: Vec<f64> = places.iter().map(|p| p.1 * KPC).collect();
        let mut ease = vec![0.0; at.len()];
        self.ease
            .run_many(&[&at, &[reach * KPC], &[slope]], &mut ease)
            .unwrap_or_else(|e| panic!("{e}"));
        let made: f64 = places.iter().map(|p| p.0).sum();
        let lost: f64 = places.iter().zip(&ease).map(|(p, e)| p.0 * e).sum();
        let mean = if made > 0.0 { lost / made } else { 1.0 };
        ease.iter().map(|e| e / mean).collect()
    }

    /// Scale length, kpc, of `msun` of stars turning `turn` in all (solar
    /// masses kpc km/s) where they circle at `speed` km/s.
    pub fn disc_kpc(&self, turn: f64, msun: f64, speed: f64) -> f64 {
        let ins = [
            turn * self.sun * KPC * KMS,
            msun * self.sun,
            speed.max(1.0) * KMS,
        ];
        self.size.run1(&ins).unwrap_or_else(|e| panic!("{e}")) / KPC
    }

    /// The top speed a disc's own stars hold, km/s.
    pub fn own_speed(&self, msun: f64, kpc: f64) -> f64 {
        let v = self.own.run1(&[msun * self.sun, kpc * KPC]);
        v.unwrap_or_else(|e| panic!("{e}")) / KMS
    }

    /// How firmly a disc is held, where the top speed is `speed` km/s.
    pub fn steadiness(&self, speed: f64, msun: f64, kpc: f64) -> f64 {
        let ins = [speed * KMS, msun * self.sun, kpc * KPC];
        self.steady.run1(&ins).unwrap_or_else(|e| panic!("{e}"))
    }
}

/// Bins of turning per mass, kpc km/s, evenly spaced in its logarithm.
const BINS: usize = 28;
const LEAST: f64 = 3.0;
const MOST: f64 = 3.0e5;
/// Steps between two looks at how fast each bin makes stars.
const LOOK: usize = 5;

/// What left the gas in a step: solar masses, and with how much turning.
#[derive(Clone, Copy, PartialEq, Default, Debug)]
pub(crate) struct Left {
    pub msun: f64,
    pub turn: f64,
}

pub(crate) struct Gas {
    msun: [f64; BINS],
    /// What winds threw out, not yet back.
    out: Left,
    /// The disc's stars, by the turning they were born with.
    stars: [f64; BINS],
    edges: [f64; BINS + 1],
    mid: [f64; BINS],
    /// Share of each bin's gas made into stars a year, when last looked.
    rate: [f64; BINS],
    /// Wind thrown out for each mass of stars made there.
    wind: [f64; BINS],
    looked: usize,
    laws: Laws,
}

impl Gas {
    // plumbing: lays out the bins.
    pub fn new() -> Gas {
        let at = |i: f64| LEAST * m::pow(MOST / LEAST, i / BINS as f64);
        Gas {
            msun: [0.0; BINS],
            out: Left::default(),
            stars: [0.0; BINS],
            edges: core::array::from_fn(|i| at(i as f64)),
            mid: core::array::from_fn(|i| at(i as f64 + 0.5)),
            rate: [0.0; BINS],
            wind: [0.0; BINS],
            looked: 0,
            laws: Laws::held(),
        }
    }

    pub fn total(&self) -> f64 {
        self.msun.iter().sum()
    }

    /// How much all of it turns, each part counted forward.
    // plumbing: a weighted sum.
    pub fn turn(&self) -> f64 {
        self.msun.iter().zip(&self.mid).map(|(a, j)| a * j).sum()
    }

    /// `msun` comes in, turning `each` per mass.
    pub fn land(&mut self, msun: f64, each: f64) {
        spread(&self.laws, &mut self.msun, &self.edges, msun, each);
    }

    /// `msun` of what the winds threw out joins the hot gas round the galaxy,
    /// with its share of the turning it left with.
    // plumbing: takes an even share.
    pub fn gives_back(&mut self, msun: f64) -> Left {
        let share = (msun / self.out.msun.max(1.0e-30)).min(1.0);
        let gone = Left {
            msun: self.out.msun * share,
            turn: self.out.turn * share,
        };
        self.out.msun -= gone.msun;
        self.out.turn -= gone.turn;
        gone
    }

    /// Stars form for `years` in a disc whose halo is `reach` kpc across.
    /// Says what was made (its own mass, and the turning of the gas it came
    /// from), and what the winds threw out.
    // plumbing: an implicit step of the rings' law in each bin.
    pub fn form(
        &mut self,
        p: &GalaxyParams,
        eta: f64,
        speed: f64,
        reach: f64,
        years: f64,
    ) -> [Left; 2] {
        if self.looked.is_multiple_of(LOOK) {
            let kpc = 1.0 / speed.max(1.0);
            let pc2: [f64; BINS] = core::array::from_fn(|i| {
                let (a, b) = (self.edges[i] * kpc, self.edges[i + 1] * kpc);
                m::PI * (b * b - a * a) * 1.0e6
            });
            let column: [f64; BINS] = core::array::from_fn(|i| self.msun[i] / pc2[i]);
            let made = self.laws.stars_per_year(&p.gas_law, &column);
            for (i, made) in made.iter().enumerate() {
                self.rate[i] = if self.msun[i] > 0.0 {
                    made * pc2[i] / self.msun[i]
                } else {
                    0.0
                };
            }
            let places: Vec<(f64, f64)> = (0..BINS)
                .map(|i| (self.rate[i] * self.msun[i], self.mid[i] * kpc))
                .collect();
            for (w, share) in
                self.wind
                    .iter_mut()
                    .zip(self.laws.wind_shares(&places, reach, p.eta_slope))
            {
                *w = (eta * share).min(p.eta_max);
            }
        }
        self.looked += 1;
        let (mut made, mut blown) = (Left::default(), Left::default());
        for i in 0..BINS {
            let out = 1.0 - p.return_fraction + self.wind[i];
            let left = self.msun[i] / (1.0 + self.rate[i] * years * out);
            let stars = left * self.rate[i] * years;
            self.msun[i] = left;
            self.stars[i] += (1.0 - p.return_fraction) * stars;
            for (x, msun) in [(&mut made, stars), (&mut blown, stars * self.wind[i])] {
                x.msun += msun;
                x.turn += msun * self.mid[i];
            }
        }
        self.out.msun += blown.msun;
        self.out.turn += blown.turn;
        [made, blown]
    }

    /// How wide the disc's stars lie: their scale length, kpc.
    pub fn stars_kpc(&self, speed: f64) -> Option<f64> {
        let msun: f64 = self.stars.iter().sum();
        let turn: f64 = self.stars.iter().zip(&self.mid).map(|(a, j)| a * j).sum();
        (msun > 0.0).then(|| self.laws.disc_kpc(turn, msun, speed))
    }

    /// The disc's stars settle: where they are too heavy for what holds them
    /// to stay steady, a bar forms and their middle, the stars that turn
    /// least, becomes bulge until the rest is steady (Croton et al. 2006,
    /// doi:10.1111/j.1365-2966.2005.09675.x). Steady is Efstathiou, Lake and
    /// Negroponte's: the top speed round the disc is `least` of
    /// sqrt(G M / R_d) or more. `held(r)` is the square of the speed (km/s)
    /// that everything but the disc's stars and gas gives at r kpc. Says what left.
    // plumbing: takes the slowest bins one by one.
    pub fn settle(&mut self, speed: f64, least: f64, held: &dyn Fn(f64) -> f64) -> Left {
        let mut gone = Left::default();
        let mut msun: f64 = self.stars.iter().sum();
        let mut turn: f64 = self.stars.iter().zip(&self.mid).map(|(a, j)| a * j).sum();
        // Looked at where a disc's own pull peaks, 2.2 scale lengths out.
        let steady = |this: &Gas, msun: f64, turn: f64| {
            if msun <= 0.0 {
                return true;
            }
            let kpc = this.laws.disc_kpc(turn, msun, speed).max(1.0e-9);
            let own = this.laws.own_speed(msun, kpc);
            let r = 2.2 * kpc;
            let gas: f64 = (this.msun.iter().zip(&this.mid))
                .filter(|(_, j)| **j <= r * speed)
                .map(|(gas, _)| gas)
                .sum();
            let top = m::sqrt(held(r) + crate::galaxy::G_KPC * gas / r + own * own);
            this.laws.steadiness(top, msun, kpc) >= least
        };
        for i in 0..BINS {
            if steady(self, msun, turn) {
                break;
            }
            let (had, j) = (self.stars[i], self.mid[i]);
            // All of this bin, or the share of it that is enough.
            let (mut lo, mut hi) = (0.0, 1.0);
            if steady(self, msun - had, turn - had * j) {
                for _ in 0..20 {
                    let mid = 0.5 * (lo + hi);
                    if steady(self, msun - mid * had, turn - mid * had * j) {
                        hi = mid;
                    } else {
                        lo = mid;
                    }
                }
            }
            let took = hi * had;
            self.stars[i] -= took;
            (msun, turn) = (msun - took, turn - took * j);
            gone.msun += took;
            gone.turn += took * j;
        }
        gone
    }

    /// Something else changed how many stars the disc has: an even share goes.
    // plumbing: scales the bins.
    pub fn now_has_stars(&mut self, msun: f64) {
        let had: f64 = self.stars.iter().sum();
        if had > 0.0 {
            self.stars = self.stars.map(|x| x * msun.max(0.0) / had);
        }
    }

    /// Something else changed how much gas there is in the disc or thrown out
    /// of it: an even share leaves, or more comes turning `each`.
    // plumbing: scales the bins.
    pub fn now_holds(&mut self, msun: f64, thrown: f64, each: f64) {
        let had = self.total();
        if msun > had {
            spread(&self.laws, &mut self.msun, &self.edges, msun - had, each);
        } else if had > 0.0 {
            self.msun = self.msun.map(|x| x * msun / had);
        }
        if thrown > self.out.msun {
            self.out.turn += (thrown - self.out.msun) * each;
        } else if self.out.msun > 0.0 {
            self.out.turn *= thrown / self.out.msun;
        }
        self.out.msun = thrown;
    }
}

/// Spreads `msun` over the bins as an exponential disc turning `each` per mass.
fn spread(laws: &Laws, bins: &mut [f64; BINS], edges: &[f64; BINS + 1], msun: f64, each: f64) {
    if msun > 0.0 {
        for (bin, share) in bins.iter_mut().zip(laws.landed(edges, each.max(LEAST))) {
            *bin += msun * share;
        }
    }
}
