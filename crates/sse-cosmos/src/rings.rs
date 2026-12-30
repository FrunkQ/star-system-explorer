//! R: rings and what died here before (galaxy design section 6, stage G3).
//!
//! A disc split into radial rings (default 24, log-spaced in units of the
//! disc scale length), classic multi-zone chemical evolution with no
//! particles (Matteucci and Francois 1989; Chiappini et al. 1997, 2001).
//! Per ring, per step (default 50 Myr, five galaxy steps):
//! - infall: each step's gas lands as an exponential disc as wide as its own
//!   turning holds it (`landing`, AM2), so discs grow inside out because later
//!   gas turns more;
//!   it carries the metals of the hot gas round the galaxy, where the winds'
//!   metals have mixed in, and turning slower than the disc it drags the
//!   disc's gas inwards;
//! - star formation: from the cold clouds the disc's own weight squeezes its
//!   gas into (`sse.galaxy.stars_from_clouds`);
//! - winds: the galaxy's mass loading at that time, lifting gas into the hot
//!   gas round it with most of the metals of the stars that drive it;
//! - stirring: churning gas spreads metals from ring to ring
//!   (`sse.galaxy.metal_stirring`);
//! - element groups, each a conserved budget in solar units (mass / solar
//!   mass fraction, Asplund et al. 2009), so [X/H] = log10(units / gas):
//!   alpha (oxygen as tracer) from core-collapse supernovae, prompt;
//!   iron peak from core collapse (prompt) and type Ia (delay-time
//!   distribution proportional to 1/t from 40 Myr, Maoz and Mannucci 2012);
//!   C and N and the s-process from dying intermediate stars (AGB, 1/t
//!   from 100 Myr); r-process from neutron-star mergers (1/t from 30 Myr),
//!   rare enough to be a keyed Poisson draw per ring and step, so one ring
//!   can be uranium-rich and the next poor; K-40 from core collapse,
//!   decaying with its 1.248 Gyr half-life.
//! - the ledger: per ring, the stars formed in each step with the gas
//!   abundances they were born from, and the counts of each kind of death.
//!
//! Al-26 needs a supernova within about a megayear of a birth cluster: it
//! belongs to the patch and cluster stages (G4, G5), not to rings.

use crate::galaxy::{Galaxy, GalaxyParams};
use crate::haloes::poisson;
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Stream};
use sse_core::math as m;
use sse_core::{Address, Seed};

/// Element groups, in this order everywhere.
pub const GROUPS: [&str; 6] = ["alpha", "fe", "cn", "s", "r", "k40"];
pub const ALPHA: usize = 0;
pub const FE: usize = 1;
pub const CN: usize = 2;
pub const S: usize = 3;
pub const R: usize = 4;
pub const K40: usize = 5;

/// Pack settings (`provides.other.cosmology.rings`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingParams {
    pub rings: u32,
    /// Inner and outer ring edges, in the scale length a disc holding its
    /// halo's spin would have.
    pub inner_rd: f64,
    pub outer_rd: f64,
    /// Galaxy steps per ring step.
    pub every: u32,
    pub return_fraction: f64,
    /// Yields in solar units per solar mass of stars formed.
    pub yield_alpha: f64,
    pub yield_fe_cc: f64,
    pub yield_cn: f64,
    pub yield_s: f64,
    pub yield_k40: f64,
    /// Type Ia: events per solar mass formed, iron per event (solar units), delay range (Gyr).
    pub ia_per_mass: f64,
    pub ia_fe: f64,
    pub ia_min_gyr: f64,
    /// AGB delay range (Gyr).
    pub agb_min_gyr: f64,
    /// Neutron-star mergers: events per solar mass formed, r-process per event (solar units), minimum delay (Gyr).
    pub nsm_per_mass: f64,
    pub nsm_r: f64,
    pub nsm_min_gyr: f64,
    /// Core-collapse supernovae per solar mass formed (8 to 40 solar masses of a Chabrier IMF).
    pub cc_per_mass: f64,
    pub k40_half_life_gyr: f64,
}

impl Default for RingParams {
    fn default() -> Self {
        RingParams {
            rings: 24,
            inner_rd: 0.06,
            outer_rd: 8.0,
            every: 5,
            return_fraction: 0.4,
            yield_alpha: 0.98,
            yield_fe_cc: 0.35,
            yield_cn: 0.735,
            yield_s: 0.735,
            yield_k40: 0.735,
            ia_per_mass: 1.1e-3,
            ia_fe: 540.0,
            ia_min_gyr: 0.04,
            agb_min_gyr: 0.1,
            nsm_per_mass: 1.0e-5,
            nsm_r: 7.35e4,
            nsm_min_gyr: 0.03,
            cc_per_mass: 0.0118,
            k40_half_life_gyr: 1.248,
        }
    }
}

/// What died here: counts of each kind of stellar death, cumulative.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Deaths {
    pub core_collapse: f64,
    pub type_ia: f64,
    pub neutron_star_mergers: u64,
    /// Gas returned by dying intermediate stars, solar masses.
    pub agb_returned: f64,
}

/// One ring at the end of the run, with its history.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ring {
    pub inner_kpc: f64,
    pub outer_kpc: f64,
    pub radius_kpc: f64,
    pub gas: f64,
    /// Gas abundances in solar units (see the module notes), by group.
    pub units: [f64; 6],
    /// Stars formed in each ring step (solar masses).
    pub formed: Vec<f64>,
    /// [Fe/H] of the gas each step's stars formed from.
    pub feh: Vec<f64>,
    /// [alpha/Fe] of that gas.
    pub alpha_fe: Vec<f64>,
    pub deaths: Deaths,
    /// Present rates per year: core collapse, type Ia.
    pub cc_rate: f64,
    pub ia_rate: f64,
}

impl Ring {
    pub fn abundance(&self, g: usize) -> f64 {
        if self.gas > 0.0 && self.units[g] > 0.0 {
            m::log10(self.units[g] / self.gas)
        } else {
            -9.0
        }
    }
    pub fn stars(&self) -> f64 {
        (1.0 - 0.4) * self.formed.iter().sum::<f64>()
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Disc {
    pub rings: Vec<Ring>,
    pub step_gyr: f64,
    pub t_start_gyr: f64,
    /// Ring-step [Fe/H] history per ring (gas), every step.
    pub feh_history: Vec<Vec<f64>>,
    /// Every ring at the end of every step: `states[ring][step]`.
    pub states: Vec<Vec<RingState>>,
}

/// One ring at the end of one step (abundances as [X/H] in dex, rates per year).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RingState {
    pub gas: f64,
    pub stars: f64,
    pub feh: f64,
    pub alpha_h: f64,
    pub cn_h: f64,
    pub s_h: f64,
    pub r_h: f64,
    pub k40_h: f64,
    pub sfr: f64,
    pub cc_rate: f64,
    pub ia_rate: f64,
    pub nsm_so_far: u64,
}

impl Disc {
    /// Time (Gyr) at the start of ring step k.
    pub fn time(&self, k: usize) -> f64 {
        self.t_start_gyr + self.step_gyr * k as f64
    }
    /// The ring holding radius r (kpc).
    pub fn ring_at(&self, r: f64) -> &Ring {
        let i = self
            .rings
            .partition_point(|g| g.outer_kpc < r)
            .min(self.rings.len() - 1);
        &self.rings[i]
    }
    pub fn core_collapse_rate(&self) -> f64 {
        self.rings.iter().map(|r| r.cc_rate).sum()
    }
    pub fn ia_rate(&self) -> f64 {
        self.rings.iter().map(|r| r.ia_rate).sum()
    }
}

/// Share of a 1/t delay-time distribution on [lo, hi] falling in each step of length dt.
fn dtd_weights(lo: f64, hi: f64, dt: f64, n: usize) -> Vec<f64> {
    let norm = m::ln(hi / lo);
    (0..n)
        .map(|j| {
            let a = (j as f64 * dt).max(lo);
            let b = ((j + 1) as f64 * dt).min(hi);
            if b > a {
                m::ln(b / a) / norm
            } else {
                0.0
            }
        })
        .collect()
}

/// Where the rings lie: their areas (pc²), edges and middles (kpc).
struct Rings<'a> {
    area: &'a [f64],
    edges: &'a [f64],
    mid: &'a [f64],
}

/// Churning gas swaps metals between neighbouring rings for `dt` Gyr, and no
/// gas on balance.
// plumbing: an implicit step of diffusion, solved ring by ring.
fn stir(
    laws: &crate::landing::Laws,
    gas: &[f64],
    units: &mut [[f64; 6]],
    stars: &[f64],
    at: &Rings,
    z: f64,
    dt: f64,
) {
    let nr = gas.len();
    // Half way between two rings, at the edge they share.
    let between = |x: &[f64]| -> Vec<f64> {
        let on = |i: usize| x[i] / at.area[i];
        (1..nr).map(|i| 0.5 * (on(i) + on(i - 1))).collect()
    };
    let column = between(gas);
    let spread = laws.stirs(&column, &between(stars), &at.edges[1..nr], z);
    // Gas that changes places with its like across each edge, solar masses.
    let swap: Vec<f64> = (1..nr)
        .map(|i| {
            let round = 2.0 * m::PI * at.edges[i] / (at.mid[i] - at.mid[i - 1]);
            spread[i - 1] * dt * column[i - 1] * 1.0e6 * round
        })
        .collect();
    let holds: Vec<f64> = gas.iter().map(|g| g.max(1.0)).collect();
    let inner = |i: usize| if i > 0 { swap[i - 1] } else { 0.0 };
    let outer = |i: usize| swap.get(i).copied().unwrap_or(0.0);
    let (mut c, mut d) = (vec![0.0; nr], vec![[0.0; 6]; nr]);
    for i in 0..nr {
        let (pc, pd) = if i > 0 {
            (c[i - 1], d[i - 1])
        } else {
            (0.0, [0.0; 6])
        };
        let w = holds[i] + inner(i) * (1.0 - pc) + outer(i);
        c[i] = outer(i) / w;
        d[i] = core::array::from_fn(|g| (units[i][g] + inner(i) * pd[g]) / w);
    }
    let mut share = [0.0; 6];
    for i in (0..nr).rev() {
        share = core::array::from_fn(|g| d[i][g] + c[i] * share[g]);
        units[i] = share.map(|x| x * holds[i]);
    }
}

/// Run the rings of one galaxy (`address` is its halo's, for the lumpy draws).
pub fn evolve(
    gal: &Galaxy,
    gp: &GalaxyParams,
    p: &RingParams,
    seed: Seed,
    address: &Address,
) -> Disc {
    let every = p.every.max(1) as usize;
    let n = gal.inflow.len() / every;
    let dt = gal.step_gyr * every as f64;
    let unit = gal.ring_unit_kpc.max(0.1);
    let nr = p.rings.max(1) as usize;
    let mut edges: Vec<f64> = (0..=nr)
        .map(|i| unit * p.inner_rd * m::pow(p.outer_rd / p.inner_rd, i as f64 / nr as f64))
        .collect();
    let mid: Vec<f64> = (0..nr).map(|i| m::sqrt(edges[i] * edges[i + 1])).collect();
    // What lands inside the first ring's inner edge lies in it (below), so it
    // is the disc's middle, not a hoop round a hole.
    edges[0] = 0.0;
    // Area in pc^2 (for densities).
    let area: Vec<f64> = (0..nr)
        .map(|i| m::PI * (edges[i + 1] * edges[i + 1] - edges[i] * edges[i]) * 1.0e6)
        .collect();
    let ia_w = dtd_weights(p.ia_min_gyr, 13.8, dt, n);
    let agb_w = dtd_weights(p.agb_min_gyr, 13.8, dt, n);
    let nsm_w = dtd_weights(p.nsm_min_gyr, 13.8, dt, n);
    let decay = m::exp(-core::f64::consts::LN_2 * dt / p.k40_half_life_gyr);
    let draws = Draws::new(
        seed,
        address.clone(),
        Stream::new("cosmos.rings.nsm.v1").expect("stream"),
    );

    let mut gas = vec![0.0; nr];
    let mut units = vec![[0.0f64; 6]; nr];
    let (mut thrown, mut thrown_units, mut hot_units) = (0.0f64, [0.0f64; 6], [0.0f64; 6]);
    let mut formed = vec![vec![0.0f64; n]; nr];
    let mut feh = vec![vec![-9.0f64; n]; nr];
    let mut afe = vec![vec![0.0f64; n]; nr];
    let mut deaths = vec![Deaths::default(); nr];
    let mut rates = vec![(0.0, 0.0); nr];
    let mut feh_hist = vec![vec![]; nr];
    let mut states: Vec<Vec<RingState>> = vec![Vec::with_capacity(n); nr];
    let mut stars_so_far = vec![0.0f64; nr];
    let laws = crate::landing::Laws::held();
    for k in 0..n {
        let hist =
            &gal.history[(k * every / gp.history_every.max(1) as usize).min(gal.history.len() - 1)];
        // What the winds threw out mixes into all the hot gas, and its metals
        // come back with whatever of that cools.
        let steps = k * every..(k + 1) * every;
        let sum = |x: &[f64]| x[steps.clone()].iter().sum::<f64>();
        let winds = &gal.winds[steps.clone()];
        let eta = winds[0][0];
        let back = if thrown > 0.0 {
            (sum(&gal.returned) / thrown).min(1.0)
        } else {
            0.0
        };
        thrown *= 1.0 - back;
        // The share of the hot gas that cooled in these steps, and that the
        // winds pushed out of the halo.
        let left = |shares: &mut dyn Iterator<Item = f64>| {
            1.0 - shares.map(|x| 1.0 - x.min(1.0)).product::<f64>()
        };
        let cools = left(
            &mut steps
                .clone()
                .map(|q| gal.inflow[q] / gal.hot_gas[q].max(1.0e-30)),
        );
        let pushed = left(&mut winds.iter().map(|w| w[2]));
        let driven: f64 = winds.iter().map(|w| w[1]).sum();
        let mut lifted_units = [0.0f64; 6];
        let mut brings = [0.0; 6];
        for g in 0..6 {
            hot_units[g] += thrown_units[g] * back;
            thrown_units[g] *= 1.0 - back;
            brings[g] = hot_units[g] * cools;
            hot_units[g] -= brings[g];
        }
        // Each step's gas lies as wide as its own turning holds it (`landing`).
        let mut adds = vec![0.0f64; nr];
        for q in steps {
            let (msun, wide) = (gal.inflow[q], gal.landed_kpc[q]);
            if msun <= 0.0 {
                continue;
            }
            // Where all circle at one speed, turning goes as distance.
            for (a, share) in adds
                .iter_mut()
                .zip(laws.landed(&edges, laws.among(2.0 * wide)))
            {
                *a += msun * share;
            }
        }
        let came: f64 = adds.iter().sum();
        for ((g, add), units) in gas.iter_mut().zip(&adds).zip(&mut units) {
            *g += add;
            for (u, b) in units.iter_mut().zip(brings) {
                *u += b * add / came.max(1.0e-30);
            }
        }
        // What the orbit of a caught galaxy took from each place (AM6).
        let taken = gal.caught.as_ref().map_or(&[][..], |x| &x.taken);
        let within = |q: usize| taken.partition_point(|x| x.step < q);
        for x in &taken[within(k * every)..within((k + 1) * every)] {
            for ((g, units), r) in gas.iter_mut().zip(&mut units).zip(&mid) {
                let left = 1.0 - x.at(*r);
                *g *= left;
                *units = units.map(|u| u * left);
            }
        }
        let lies: Vec<f64> = gas.iter().map(|g| g.max(1.0)).collect();
        let column: Vec<f64> = gas.iter().zip(&area).map(|(g, a)| g / a).collect();
        let old: Vec<f64> = (0..nr).map(|i| stars_so_far[i] / area[i]).collect();
        let made = laws.stars_per_year(&column, &old, hist.disc_kpc, hist.z);
        let carried = laws.carried(hist.stars);
        for i in 0..nr {
            // Star formation this step.
            let rate = made[i] * area[i];
            let sf = (rate * dt * 1.0e9).min(gas[i] / (1.0 - p.return_fraction + eta) * 0.9);
            formed[i][k] = sf;
            feh[i][k] = if gas[i] > 0.0 && units[i][FE] > 0.0 {
                m::log10(units[i][FE] / gas[i])
            } else {
                -9.0
            };
            afe[i][k] = if units[i][FE] > 0.0 && units[i][ALPHA] > 0.0 {
                m::log10(units[i][ALPHA] / units[i][FE])
            } else {
                0.0
            };
            // Gas leaves into stars and winds, carrying its abundances.
            let out = (1.0 - p.return_fraction + eta) * sf;
            let keep = if gas[i] > 0.0 {
                (1.0 - out / gas[i]).max(0.0)
            } else {
                0.0
            };
            let blown = eta * sf / gas[i].max(1.0e-30);
            for g in 0..6 {
                lifted_units[g] += units[i][g] * blown;
            }
            // The wind is fresh from the supernovae: of what they made, enough
            // goes with it to bring its metals to its share of theirs.
            let new = p.yield_alpha * sf;
            let fresh = if new > 0.0 {
                (carried - units[i][ALPHA] * blown / new).clamp(0.0, 1.0)
            } else {
                0.0
            };
            gas[i] *= keep;
            for u in units[i].iter_mut() {
                *u *= keep;
            }
            // Prompt enrichment from this step's massive stars.
            for (g, y) in [
                (ALPHA, p.yield_alpha),
                (FE, p.yield_fe_cc),
                (K40, p.yield_k40),
            ] {
                units[i][g] += (1.0 - fresh) * y * sf;
                lifted_units[g] += fresh * y * sf;
            }
            deaths[i].core_collapse += p.cc_per_mass * sf;
            // Delayed channels: every earlier step's stars, through the delay-time weights.
            let (mut ia, mut agb, mut nsm) = (0.0, 0.0, 0.0);
            for j in 0..=k {
                let f = formed[i][k - j];
                if f > 0.0 {
                    ia += f * ia_w[j];
                    agb += f * agb_w[j];
                    nsm += f * nsm_w[j];
                }
            }
            let n_ia = p.ia_per_mass * ia;
            // These burst in the same churned gas, so as much of their iron leaves.
            units[i][FE] += (1.0 - fresh) * p.ia_fe * n_ia;
            lifted_units[FE] += fresh * p.ia_fe * n_ia;
            units[i][CN] += p.yield_cn * agb;
            units[i][S] += p.yield_s * agb;
            deaths[i].type_ia += n_ia;
            deaths[i].agb_returned += p.return_fraction * agb;
            let lambda = p.nsm_per_mass * nsm;
            let events = poisson(&draws, (k * nr + i) as u64, lambda);
            units[i][R] += p.nsm_r * events as f64;
            deaths[i].neutron_star_mergers += events;
            units[i][K40] *= decay;
            rates[i] = (p.cc_per_mass * sf / (dt * 1.0e9), n_ia / (dt * 1.0e9));
            let ab = |g: usize| {
                if gas[i] > 0.0 && units[i][g] > 0.0 {
                    m::log10(units[i][g] / gas[i])
                } else {
                    -9.0
                }
            };
            feh_hist[i].push(ab(FE));
            stars_so_far[i] += (1.0 - p.return_fraction) * sf;
            states[i].push(RingState {
                gas: gas[i],
                stars: stars_so_far[i],
                feh: ab(FE),
                alpha_h: ab(ALPHA),
                cn_h: ab(CN),
                s_h: ab(S),
                r_h: ab(R),
                k40_h: ab(K40),
                sfr: sf / (dt * 1.0e9),
                cc_rate: rates[i].0,
                ia_rate: rates[i].1,
                nsm_so_far: deaths[i].neutron_star_mergers,
            });
        }
        for g in 0..6 {
            hot_units[g] += lifted_units[g];
            thrown_units[g] += hot_units[g] * pushed;
            hot_units[g] *= 1.0 - pushed;
        }
        thrown += driven;
        // It lands turning slower than the disc there, and drags what it joins
        // inwards: a share of each ring's gas moves one ring in.
        let lands: Vec<f64> = adds.iter().map(|a| a / dt).collect();
        let speed = laws.drags_in(1.0, &lands, &lies, &mid);
        for i in 1..nr {
            let share = (speed[i] * dt / (edges[i + 1] - edges[i])).min(0.5);
            let moved = gas[i] * share;
            let mu: [f64; 6] = core::array::from_fn(|g| units[i][g] * share);
            gas[i] -= moved;
            for g in 0..6 {
                units[i][g] -= mu[g];
            }
            gas[i - 1] += moved;
            for g in 0..6 {
                units[i - 1][g] += mu[g];
            }
        }
        stir(
            &laws,
            &gas,
            &mut units,
            &stars_so_far,
            &Rings {
                area: &area,
                edges: &edges,
                mid: &mid,
            },
            hist.z,
            dt,
        );
    }
    let rings = (0..nr)
        .map(|i| Ring {
            inner_kpc: edges[i],
            outer_kpc: edges[i + 1],
            radius_kpc: mid[i],
            gas: gas[i],
            units: units[i],
            formed: formed[i].clone(),
            feh: feh[i].clone(),
            alpha_fe: afe[i].clone(),
            deaths: deaths[i].clone(),
            cc_rate: rates[i].0,
            ia_rate: rates[i].1,
        })
        .collect();
    Disc {
        rings,
        step_gyr: dt,
        t_start_gyr: gal.t_start_gyr,
        feh_history: feh_hist,
        states,
    }
}
