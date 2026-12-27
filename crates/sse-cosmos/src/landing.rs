//! AM2: where a disc's gas lies, by how much each part of it turns.
//!
//! Gas that comes in lands where its own turning holds it: an exponential
//! disc whose scale is its turning over twice the circular speed (Mo, Mao
//! and White 1998). It keeps its turning, so when the galaxy's pull changes
//! it moves with it. Stars form where the gas is dense, by the rings' own
//! law, so they take the slow gas of the middle and the fast gas stays
//! outside; what their winds throw out leaves with the turning it had there.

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
    edges: [f64; BINS + 1],
    mid: [f64; BINS],
    /// Share of each bin's gas made into stars a year, when last looked.
    rate: [f64; BINS],
    looked: usize,
}

impl Gas {
    // plumbing: lays out the bins.
    pub fn new() -> Gas {
        let at = |i: f64| LEAST * m::pow(MOST / LEAST, i / BINS as f64);
        Gas {
            msun: [0.0; BINS],
            edges: core::array::from_fn(|i| at(i as f64)),
            mid: core::array::from_fn(|i| at(i as f64 + 0.5)),
            rate: [0.0; BINS],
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
        if msun <= 0.0 {
            return;
        }
        let half = (0.5 * each).max(0.5 * LEAST);
        let inside = |j: f64| 1.0 - (1.0 + j / half) * m::exp(-j / half);
        let mut low = 0.0;
        for i in 0..BINS {
            let high = if i + 1 == BINS {
                1.0
            } else {
                inside(self.edges[i + 1])
            };
            self.msun[i] += msun * (high - low);
            low = high;
        }
    }

    /// Stars form for `years`: for each mass of them, `out` leaves the gas.
    /// Says what was made (its own mass, and the turning of the gas it came
    /// from).
    // plumbing: an implicit step of the rings' law in each bin.
    pub fn form(&mut self, law: &RingParams, speed: f64, years: f64, out: f64) -> Left {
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
        }
        self.looked += 1;
        let mut made = Left::default();
        for i in 0..BINS {
            let left = self.msun[i] / (1.0 + self.rate[i] * years * out);
            let stars = left * self.rate[i] * years;
            self.msun[i] = left;
            made.msun += stars;
            made.turn += stars * self.mid[i];
        }
        made
    }

    /// Something else changed how much gas there is: an even share leaves, or
    /// more comes turning `each`.
    // plumbing: scales the bins.
    pub fn now_holds(&mut self, msun: f64, each: f64) {
        let had = self.total();
        if msun > had {
            self.land(msun - had, each);
        } else if had > 0.0 {
            let keep = msun / had;
            self.msun = self.msun.map(|x| x * keep);
        }
    }
}
