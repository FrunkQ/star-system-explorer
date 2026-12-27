//! AM2: where a disc's gas lies, by how much each part of it turns.
//!
//! Gas that comes in lands where its own turning holds it: an exponential
//! disc whose scale is its turning over twice the circular speed (Mo, Mao
//! and White 1998). It stays at its turning, so when the galaxy's pull
//! changes it moves with it. Stars form where the gas is dense, by the rings'
//! own law, so they take the slow gas of the middle and the fast gas stays
//! outside. The books (`turning`) say how much comes, goes and forms; this
//! says from where, and so with how much turning.

use crate::rings::RingParams;
use sse_core::math as m;

/// Bins of turning per mass, kpc km/s, evenly spaced in its logarithm.
const BINS: usize = 60;
const LEAST: f64 = 1.0;
const MOST: f64 = 1.0e6;

pub(crate) struct Gas<'a> {
    law: &'a RingParams,
    /// Solar masses in each bin.
    msun: Vec<f64>,
    /// Edges and middle of each bin.
    edges: Vec<f64>,
    mid: Vec<f64>,
}

/// Which gas a flow takes.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Takes {
    /// The gas making stars.
    Dense,
    /// The same share of all of it.
    Even,
}

impl<'a> Gas<'a> {
    // plumbing: lays out the bins.
    pub fn new(law: &'a RingParams) -> Gas<'a> {
        let at = |i: f64| LEAST * m::pow(MOST / LEAST, i / BINS as f64);
        Gas {
            law,
            msun: vec![0.0; BINS],
            edges: (0..=BINS).map(|i| at(i as f64)).collect(),
            mid: (0..BINS).map(|i| at(i as f64 + 0.5)).collect(),
        }
    }

    pub fn total(&self) -> f64 {
        self.msun.iter().sum()
    }

    /// Its turning per mass, each part counted forward.
    // plumbing: a weighted mean.
    fn mean(&self) -> f64 {
        let turn: f64 = self.msun.iter().zip(&self.mid).map(|(a, j)| a * j).sum();
        turn / self.total().max(1.0e-30)
    }

    /// `msun` comes in, holding `turn` per mass.
    pub fn land(&mut self, msun: f64, turn: f64) {
        let half = (0.5 * turn).max(0.5 * LEAST);
        let inside = |j: f64| 1.0 - (1.0 + j / half) * m::exp(-j / half);
        for (i, a) in self.msun.iter_mut().enumerate() {
            let low = if i == 0 { 0.0 } else { inside(self.edges[i]) };
            let high = if i + 1 == BINS {
                1.0
            } else {
                inside(self.edges[i + 1])
            };
            *a += msun * (high - low);
        }
    }

    /// `msun` leaves. Says how much that gas turned, per mass, over the
    /// whole's. `turns` is how much the whole really turns (parts that turn
    /// against each other settle inwards together), `speed` a circular orbit's.
    pub fn take(&mut self, msun: f64, how: Takes, turns: f64, speed: f64) -> f64 {
        let whole = self.total();
        let mean = self.mean();
        let mut left = msun.min(whole);
        if left <= 0.0 || mean <= 0.0 {
            return 1.0;
        }
        let kpc = (turns / mean).min(1.0) / speed.max(1.0);
        let (mut gone, mut held) = (0.0, 0.0);
        for _ in 0..40 {
            let want: Vec<f64> = match how {
                Takes::Even => self.msun.clone(),
                Takes::Dense => (0..BINS)
                    .map(|i| {
                        let (a, b) = (self.edges[i] * kpc, self.edges[i + 1] * kpc);
                        let pc2 = m::PI * (b * b - a * a) * 1.0e6;
                        self.law.stars_per_year(self.msun[i] / pc2) * pc2
                    })
                    .collect(),
            };
            let sum: f64 = want.iter().sum();
            if sum <= 0.0 || left <= 1.0e-9 * msun {
                break;
            }
            // As much as the densest part can give before it halves, then look again.
            let step = (0..BINS)
                .filter(|i| want[*i] > 0.0)
                .map(|i| 0.5 * self.msun[i] * sum / want[i])
                .fold(left, f64::min);
            for i in 0..BINS {
                let x = (step * want[i] / sum).min(self.msun[i]);
                self.msun[i] -= x;
                gone += x;
                held += x * self.mid[i];
            }
            left -= step;
        }
        if left > 0.0 && gone < msun.min(whole) {
            // What is left to take comes evenly.
            let share = ((msun.min(whole) - gone) / self.total().max(1.0e-30)).min(1.0);
            for i in 0..BINS {
                let x = self.msun[i] * share;
                self.msun[i] -= x;
                gone += x;
                held += x * self.mid[i];
            }
        }
        held / gone.max(1.0e-30) / mean
    }
}
