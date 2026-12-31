//! How thick a layer the disc's stars of each age lie in.
//!
//! Stars are born near the middle of the disc and wander from it as they
//! age, so the young and bright lie in a thin layer inside the old ones'
//! thick one (block `sse.galaxy.star_layer`, measured round the Sun). A
//! ring's stars are shared among spans of age by when they were born, each
//! span lying as thick as its middle age says; what a place holds is the
//! spans summed there. The count tree, the glow and the home's own numbers
//! all read this one account.
//!
//! Ages are in seconds; dates (`t`) are on the galaxy's own clock, billions
//! of years, as everywhere in the envelope.

use crate::envelope::{GalaxyEnvelope, Place};
use crate::infall::GYR;
use sse_core::math as m;
use sse_core::order::Order as _;
use std::cell::RefCell;
use std::rc::Rc;

/// Where each span of age starts, seconds; the last has no end.
pub const AGES_S: [f64; 9] = [
    0.0,
    0.1 * GYR,
    0.25 * GYR,
    0.5 * GYR,
    GYR,
    2.0 * GYR,
    3.5 * GYR,
    6.0 * GYR,
    9.0 * GYR,
];

/// One number for each span of age.
pub type ByAge = [f64; AGES_S.len()];

/// The layers at one time.
struct Then {
    t: f64,
    heights_pc: ByAge,
    /// Of each ring's stars, the share in each span.
    rings: Vec<ByAge>,
}

/// The layers at the last few times asked.
#[derive(Default)]
pub struct Kept(RefCell<Vec<Rc<Then>>>);

/// The span an age (seconds) falls in.
// plumbing: a search in a list.
pub fn span_of(age_s: f64) -> usize {
    AGES_S.partition_point(|a| *a <= age_s).max(1) - 1
}

/// Ends of `n` bins of age up to `oldest` (seconds), spaced in log so
/// the short lives of bright stars are resolved, and cut again where a span
/// starts, so each bin lies in one.
// plumbing: a grid.
pub(crate) fn age_edges(oldest: f64, n: usize) -> Vec<f64> {
    let first = 1.0e-4 * GYR;
    let step = |k: usize| first * m::pow(oldest / first, k as f64 / (n - 1) as f64);
    let mut out: Vec<f64> = (0..n).map(step).collect();
    out.extend(AGES_S.iter().filter(|a| **a < oldest));
    out.order_by(f64::total_cmp);
    out.dedup();
    out
}

/// The share of a two-sided exponential profile (scale h) between heights a and b.
// plumbing: the integral of an exponential.
pub(crate) fn laplace_share(h: f64, a: f64, b: f64) -> f64 {
    let cdf = |z: f64| {
        if z >= 0.0 {
            1.0 - 0.5 * m::exp(-z / h)
        } else {
            0.5 * m::exp(z / h)
        }
    };
    (cdf(b) - cdf(a)).max(0.0)
}

/// A cumulative birth history (dates in billion years, births so far) with
/// each span of age weighed by `by_age`, and its new total: the births of
/// the stars at one height, from those of the whole column.
// plumbing: a running sum weighed span by span.
pub(crate) fn weigh_births(
    cdf: &[(f64, f64)],
    t_now: f64,
    by_age: &ByAge,
) -> (Vec<(f64, f64)>, f64) {
    let Some(first) = cdf.first() else {
        return (vec![], 0.0);
    };
    let mut out = Vec::with_capacity(cdf.len() + AGES_S.len());
    let mut sum = 0.0;
    out.push((first.0, 0.0));
    for w in cdf.windows(2) {
        let ((t0, b0), (t1, b1)) = (w[0], w[1]);
        let mut from = t0;
        // The spans' edges inside this step, oldest first, then its end.
        let edges = AGES_S.iter().rev().map(|a| t_now - a / GYR);
        for to in edges.filter(|e| *e > t0 && *e < t1).chain([t1]) {
            let part = (to - from) / (t1 - t0).max(1.0e-300);
            sum += (b1 - b0) * part * by_age[span_of((t_now - 0.5 * (from + to)) * GYR)];
            out.push((to, sum));
            from = to;
        }
    }
    (out, sum)
}

impl GalaxyEnvelope<'_> {
    /// The layers at `t` (billion years), worked out once a time.
    fn layers_then(&self, t: f64) -> Rc<Then> {
        const KEEP: usize = 4;
        if let Some(k) = self.layers.0.borrow().iter().find(|k| k.t == t) {
            return k.clone();
        }
        let law = sse_physics::law("sse.galaxy.star_layer").unwrap_or_else(|e| panic!("{e}"));
        let wide = self.disc_kpc(t) / self.params.heights_disc_kpc;
        let oldest = (t - self.disc.time(0)) * GYR;
        let mut heights_pc = ByAge::default();
        for (k, h) in heights_pc.iter_mut().enumerate() {
            // A span's middle; the last reaches as far back as the disc does.
            let end = AGES_S.get(k + 1).copied().unwrap_or(f64::INFINITY);
            let end = end.min(oldest.max(AGES_S[k]));
            let age = 0.5 * (AGES_S[k] + end);
            *h = law.run1(&[age]).unwrap_or_else(|e| panic!("{e}")) / sse_core::sheet::PC * wide;
        }
        let rings = (0..self.disc.rings.len())
            .map(|i| self.ring_ages(i, t))
            .collect();
        let then = Rc::new(Then {
            t,
            heights_pc,
            rings,
        });
        let mut kept = self.layers.0.borrow_mut();
        if kept.len() >= KEEP {
            kept.remove(0);
        }
        kept.push(then.clone());
        then
    }

    /// Of a ring's stars at `t`, the share in each span of age.
    // plumbing: births summed between dates.
    fn ring_ages(&self, i: usize, t: f64) -> ByAge {
        let mut out = ByAge::default();
        for (k, s) in self.disc.states[i].iter().enumerate() {
            let (from, to) = (self.disc.time(k), self.disc.time(k + 1));
            if from >= t {
                break;
            }
            for (n, o) in out.iter_mut().enumerate() {
                let old = AGES_S.get(n + 1).map_or(f64::NEG_INFINITY, |a| t - a / GYR);
                let young = t - AGES_S[n] / GYR;
                *o += s.sfr.max(0.0) * (to.min(young) - from.max(old)).max(0.0);
            }
        }
        let all: f64 = out.iter().sum();
        if all > 0.0 {
            out.iter_mut().for_each(|o| *o /= all);
        } else {
            // Stars from nowhere on record are as old as the disc.
            out[span_of((t - self.disc.time(0)) * GYR)] = 1.0;
        }
        out
    }

    /// Scale heights at `t` (billion years) of the layers the disc's stars
    /// lie in, pc, youngest first.
    pub fn star_heights_pc(&self, t: f64) -> ByAge {
        self.layers_then(t).heights_pc
    }

    /// Of the stars at radius `r_kpc`, the share in each span of age, linear
    /// between ring centres.
    // plumbing: a line between two rows.
    pub fn star_ages(&self, r_kpc: f64, t: f64) -> ByAge {
        let then = self.layers_then(t);
        let rings = &self.disc.rings;
        let i = rings.partition_point(|g| g.radius_kpc < r_kpc);
        if i == 0 || i >= rings.len() {
            return then.rings[i.min(rings.len() - 1)];
        }
        let (a, b) = (rings[i - 1].radius_kpc, rings[i].radius_kpc);
        let w = (r_kpc - a) / (b - a);
        let mut out = then.rings[i - 1];
        for (o, x) in out.iter_mut().zip(&then.rings[i]) {
            *o += (x - *o) * w;
        }
        out
    }

    /// The disc's stars in each span of age at a place, per pc of height,
    /// as shares of the column's.
    // plumbing: each layer's profile by its share.
    pub(crate) fn star_layers(&self, p: &Place) -> ByAge {
        let t = p.clock();
        let mut out = self.star_ages(p.r_kpc, t);
        for (o, h) in out.iter_mut().zip(self.star_heights_pc(t)) {
            *o *= m::exp(-p.z_pc.abs() / h) / (2.0 * h);
        }
        out
    }

    /// Systems per pc³ in each span of age at a place.
    // plumbing: the column's stars by those shares.
    pub fn systems_by_age(&self, p: Place) -> ByAge {
        let column = self.surface(p.r_kpc, p.clock()).stars / self.params.mean_star_msun;
        self.star_layers(&p).map(|x| x * column)
    }
}
