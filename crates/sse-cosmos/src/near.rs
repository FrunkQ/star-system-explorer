//! GW3: a halo's real neighbours, through time (design
//! SSE4-galaxies-fed-by-the-web, section 4.3).
//!
//! Where two catalogued haloes are today, what they weigh and how old the
//! universe is fix when they meet (block `sse.web.falling_pair`), unless dark
//! energy keeps them apart (`sse.web.widest_bound`). The smaller falls in
//! when it crosses the bigger one's edge, and sinks to its middle in the time
//! simulations give (`sse.web.sinking_time`). One that fell in already is a
//! satellite: it stopped growing then, and it is a member of the bigger one's
//! tree like any other. No dice. Shortcuts: each pair on its own, straight in
//! and out, and only within one patch of the web (fudge GW3).

use crate::cosmology::Cosmology;
use crate::haloes::{Halo, Neighbour, Swallowed};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sheet::PC;

/// A halo's end as a galaxy of its own.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Fall {
    /// The bigger halo's address.
    pub into: String,
    /// When it crosses that one's edge: whole seconds from the origin, and
    /// its redshift (below 0: still to come).
    pub t_s: i64,
    pub z: f64,
    /// When it has sunk to the middle.
    pub merged_s: i64,
}

struct Laws {
    pair: sse_physics::Law,
    widest: sse_physics::Law,
    sinks: sse_physics::Law,
    edge: sse_physics::Law,
    /// Solar masses, megaparsecs and 1 km/s/Mpc in SI.
    sun: f64,
    mpc: f64,
    hubble: f64,
}

/// A pair's orbit: when they meet, and what fixes it.
struct Orbit {
    mass_kg: f64,
    meets_s: f64,
}

impl Laws {
    fn new() -> Self {
        let law = |id| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        let mpc = PC * 1.0e6;
        Laws {
            pair: law("sse.web.falling_pair"),
            widest: law("sse.web.widest_bound"),
            sinks: law("sse.web.sinking_time"),
            edge: law("sse.web.halo_edge"),
            sun: sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun"),
            mpc,
            hubble: 1.0e3 / mpc,
        }
    }

    /// Separation, widest separation and meeting date of a pair that set
    /// out `age_s` ago.
    fn at(&self, phase: f64, mass_kg: f64, age_s: f64) -> [f64; 3] {
        let mut out = [0.0; 3];
        self.pair
            .run_into(&[phase, mass_kg, age_s], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out
    }

    /// The orbit of a pair now `apart_m` from each other. None: they never
    /// fall back.
    // plumbing: solves the orbit for its phase, which only closes the gap.
    fn orbit(&self, c: &Cosmology, mass_kg: f64, apart_m: f64, age_s: f64) -> Option<Orbit> {
        let phase = bisect(0.05, 2.0 * m::PI, |e| {
            self.at(e, mass_kg, age_s)[0] > apart_m
        })?;
        let [_, widest, meets_s] = self.at(phase, mass_kg, age_s);
        let dark = c.p.h0 * m::sqrt(c.omega_l) * self.hubble;
        let most = self.widest.run1(&[mass_kg, dark]);
        (widest < most.unwrap_or_else(|e| panic!("{e}"))).then_some(Orbit { mass_kg, meets_s })
    }

    /// When a pair, on its way in, was or will be `apart_m` from each other;
    /// its widest date when it is never that far.
    // plumbing: the same orbit solved for a separation. Its date goes with
    // the meeting date, so a unit age gives the share of the way there.
    fn when(&self, o: &Orbit, apart_m: f64) -> f64 {
        let t = |e: f64| o.meets_s / self.at(e, o.mass_kg, 1.0)[2];
        let far = |e: f64| self.at(e, o.mass_kg, t(e))[0] > apart_m;
        t(bisect(m::PI, 2.0 * m::PI, far).unwrap_or(m::PI))
    }
}

/// Where `yes` turns to no between `lo` and `hi`; None when it is no at `lo`.
fn bisect(mut lo: f64, mut hi: f64, yes: impl Fn(f64) -> bool) -> Option<f64> {
    if !yes(lo) {
        return None;
    }
    for _ in 0..48 {
        let mid = 0.5 * (lo + hi);
        if yes(mid) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Some(lo)
}

/// Join one patch's haloes to each other: each one's bigger neighbour within
/// `reach_mpc`, when it falls into it, and for the bigger one what it took.
/// `at` is where each is today. Biggest first, so what is read from any mass
/// up is the same whatever is read below it.
// plumbing: pairs them off and hands the numbers to the laws.
pub(crate) fn join(c: &Cosmology, reach_mpc: f64, haloes: &mut [Halo], at: &[[f64; 3]]) {
    let laws = Laws::new();
    let now_s = c.date_at(1.0);
    let rate_now = c.p.h0 * laws.hubble;
    let mut order: Vec<usize> = (0..haloes.len()).collect();
    order.order_by(|a, b| {
        let (a, b) = (&haloes[*a], &haloes[*b]);
        b.mass
            .total_cmp(&a.mass)
            .then_with(|| a.address.cmp(&b.address))
    });
    for (k, &i) in order.iter().enumerate() {
        let small = haloes[i].mass;
        let mut nearest: Option<(f64, usize)> = None;
        let mut first: Option<(f64, f64, usize, f64)> = None;
        for &j in &order[..k] {
            let d = m::sqrt((0..3).map(|q| at[i][q] - at[j][q]).map(|x| x * x).sum());
            if d >= reach_mpc {
                continue;
            }
            if nearest.is_none_or(|x| d < x.0) {
                nearest = Some((d, j));
            }
            let pair = (haloes[j].mass + small) * laws.sun;
            let Some(o) = laws.orbit(c, pair, d * laws.mpc, now_s) else {
                continue;
            };
            let edge = laws.edge.run1(&[haloes[j].mass * laws.sun, rate_now]);
            let mut falls = laws.when(&o, edge.unwrap_or_else(|e| panic!("{e}")));
            // One past half the bigger one's weight cannot have been taken
            // and left it so light: the two are only now coming together.
            if small > 0.5 * haloes[j].mass {
                falls = falls.max(now_s);
            }
            if first.is_none_or(|x| falls < x.0) {
                first = Some((falls, o.meets_s, j, d));
            }
        }
        haloes[i].neighbour = match (first, nearest) {
            (Some((_, meets, j, d)), _) => Some(Neighbour::new(&haloes[j], d, Some(meets - now_s))),
            (None, Some((d, j))) => Some(Neighbour::new(&haloes[j], d, None)),
            _ => None,
        };
        let Some((falls, _, j, _)) = first else {
            continue;
        };
        let a = c.scale_of_time(falls / crate::patch::GYR_S);
        let z = 1.0 / a - 1.0;
        let rate = c.p.h0 * c.e(a) * laws.hubble;
        let sink = laws
            .sinks
            .run1(&[haloes[j].mass * laws.sun, small * laws.sun, rate])
            .unwrap_or_else(|e| panic!("{e}"));
        haloes[i].falls = Some(Fall {
            into: haloes[j].address.clone(),
            t_s: m::round(falls) as i64,
            z,
            merged_s: m::round(falls + sink) as i64,
        });
        haloes[i].supply.end(z);
        let key = haloes[i].address.rsplit_once("/halo:");
        let key = key.map_or("", |x| x.1).to_string();
        haloes[j].took.push(Swallowed {
            key,
            mass_msun: small,
            z,
            came: None,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The timing argument's own numbers: a pair as heavy and as far apart
    /// as the Milky Way and Andromeda are closing at about 100 km/s need
    /// 4 to 5 times 10^12 suns (Li and White 2008, doi:10.1111/j.1365-2966.2007.12748.x:
    /// 5.27 at 784 kpc, 130 km/s and 13.7 Gyr).
    #[test]
    fn the_timing_argument_gives_the_published_mass() {
        let c = Cosmology::new(crate::cosmology::Params::default());
        let laws = Laws::new();
        let now = 13.73 * crate::patch::GYR_S;
        let kg = 5.27e12 * laws.sun;
        let o = laws.orbit(&c, kg, 0.784 * laws.mpc, now).unwrap();
        // Its speed, from where the same orbit is a little either side.
        let near = laws.when(&o, 0.774 * laws.mpc);
        let far = laws.when(&o, 0.794 * laws.mpc);
        let kms = 0.02 * laws.mpc / (near - far) / 1.0e3;
        assert!((kms - 130.0).abs() < 5.0, "{kms}");
        assert!(((near + far) / 2.0 / now - 1.0).abs() < 1.0e-3);
    }

    /// Too far for its mass: never. Dark energy is what stops it first.
    #[test]
    fn a_wide_pair_never_falls_back() {
        let c = Cosmology::new(crate::cosmology::Params::default());
        let laws = Laws::new();
        let now = c.date_at(1.0);
        let falls = |mpc: f64| laws.orbit(&c, 3.0e12 * laws.sun, mpc * laws.mpc, now);
        assert!(falls(0.8).is_some());
        assert!(falls(3.0).is_none());
        // The plain orbit would still turn back here.
        assert!(falls(1.6).is_none());
        assert!(laws.at(0.05, 3.0e12 * laws.sun, now)[0] > 1.6 * laws.mpc);
    }
}
