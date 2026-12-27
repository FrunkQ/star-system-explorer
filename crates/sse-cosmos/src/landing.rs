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
    /// What winds threw out of each bin, not yet back.
    out: [f64; BINS],
    /// The disc's stars, by the turning they were born with.
    stars: [f64; BINS],
    edges: [f64; BINS + 1],
    mid: [f64; BINS],
    /// Share of each bin's gas made into stars a year, when last looked.
    rate: [f64; BINS],
    /// Wind thrown out for each mass of stars made there.
    wind: [f64; BINS],
    looked: usize,
}

impl Gas {
    // plumbing: lays out the bins.
    pub fn new() -> Gas {
        let at = |i: f64| LEAST * m::pow(MOST / LEAST, i / BINS as f64);
        Gas {
            msun: [0.0; BINS],
            out: [0.0; BINS],
            stars: [0.0; BINS],
            edges: core::array::from_fn(|i| at(i as f64)),
            mid: core::array::from_fn(|i| at(i as f64 + 0.5)),
            rate: [0.0; BINS],
            wind: [0.0; BINS],
            looked: 0,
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
        spread(&mut self.msun, &self.edges, msun, each);
    }

    /// `msun` of what the winds threw out falls back, each part to where it
    /// left: it kept its turning.
    // plumbing: moves an even share of every bin back.
    pub fn fall_back(&mut self, msun: f64) {
        let had: f64 = self.out.iter().sum();
        if had > 0.0 {
            let share = (msun / had).min(1.0);
            for (gas, out) in self.msun.iter_mut().zip(&mut self.out) {
                *gas += *out * share;
                *out -= *out * share;
            }
        }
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
        let law = &p.gas_law;
        if self.looked % LOOK == 0 {
            let kpc = 1.0 / speed.max(1.0);
            for i in 0..BINS {
                let (a, b) = (self.edges[i] * kpc, self.edges[i + 1] * kpc);
                let pc2 = m::PI * (b * b - a * a) * 1.0e6;
                self.rate[i] = if self.msun[i] > 0.0 {
                    law.stars_per_year(self.msun[i] / pc2) * pc2 / self.msun[i]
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
                    .zip(RingParams::wind_shares(&places, reach, p.eta_slope))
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
            self.out[i] += stars * self.wind[i];
            for (x, msun) in [(&mut made, stars), (&mut blown, stars * self.wind[i])] {
                x.msun += msun;
                x.turn += msun * self.mid[i];
            }
        }
        [made, blown]
    }

    /// How wide the disc's stars lie: their scale length, kpc.
    // plumbing: their mean turning over twice the speed.
    pub fn stars_kpc(&self, speed: f64) -> Option<f64> {
        let msun: f64 = self.stars.iter().sum();
        let turn: f64 = self.stars.iter().zip(&self.mid).map(|(a, j)| a * j).sum();
        (msun > 0.0).then(|| turn / msun / (2.0 * speed.max(1.0)))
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
        // A disc's own pull peaks 2.2 scale lengths out, at 0.387 of G M / R_d
        // (Freeman 1970).
        let steady = |this: &Gas, msun: f64, turn: f64| {
            let kpc = turn / msun.max(1.0e-30) / (2.0 * speed.max(1.0));
            let own = crate::galaxy::G_KPC * msun / kpc.max(1.0e-9);
            let r = 2.2 * kpc;
            let gas: f64 = (this.msun.iter().zip(&this.mid))
                .filter(|(_, j)| **j <= r * speed)
                .map(|(gas, _)| gas)
                .sum();
            held(r) + crate::galaxy::G_KPC * gas / r.max(1.0e-9) + 0.387 * own
                >= least * least * own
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
        for (bins, want) in [(&mut self.msun, msun), (&mut self.out, thrown)] {
            let had: f64 = bins.iter().sum();
            if want > had {
                spread(bins, &self.edges, want - had, each);
            } else if had > 0.0 {
                *bins = bins.map(|x| x * want / had);
            }
        }
    }
}

/// Spreads `msun` over the bins as an exponential disc turning `each` per mass.
fn spread(bins: &mut [f64; BINS], edges: &[f64; BINS + 1], msun: f64, each: f64) {
    if msun <= 0.0 {
        return;
    }
    let half = (0.5 * each).max(0.5 * LEAST);
    let inside = |j: f64| 1.0 - (1.0 + j / half) * m::exp(-j / half);
    let mut low = 0.0;
    for (i, bin) in bins.iter_mut().enumerate() {
        let high = if i + 1 == BINS {
            1.0
        } else {
            inside(edges[i + 1])
        };
        *bin += msun * (high - low);
        low = high;
    }
}
