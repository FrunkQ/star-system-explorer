//! R: rings and what died here before (galaxy design section 6, stage G3).
//!
//! A disc split into radial rings (default 24, log-spaced in units of the
//! disc scale length), classic multi-zone chemical evolution with no
//! particles (Matteucci and Francois 1989; Chiappini et al. 1997, 2001).
//! Per ring, per step (default 50 Myr, five galaxy steps):
//! - infall: each step's gas lands as an exponential disc as wide as its own
//!   turning holds it (`landing`, AM2), so discs grow inside out because later
//!   gas turns more;
//!   infall is primordial except for the share that is earlier wind
//!   material falling back, which carries the disc's mean abundances;
//! - star formation: Kennicutt-Schmidt, Sigma_SFR = A Sigma_gas^1.4
//!   (Kennicutt 1998), dropping steeply below a threshold density
//!   (Martin and Kennicutt 2001);
//! - winds: the galaxy's mass loading at that time;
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
    /// Kennicutt-Schmidt: A (solar masses per year per kpc^2 at 1 solar mass per pc^2) and n.
    pub ks_a: f64,
    pub ks_n: f64,
    /// Below this gas density (solar masses per pc^2) star formation falls as (Sigma / Sigma_th)^k extra.
    pub threshold: f64,
    pub threshold_slope: f64,
    pub return_fraction: f64,
    /// Slow inward gas drift, km/s (Lacey and Fall 1985; Spitoni and Matteucci 2011
    /// find about 1 km/s steepens the gradient as observed). Gas that
    /// has drifted to the innermost ring stays there and makes stars.
    pub drift_kms: f64,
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
            ks_a: 2.5e-4,
            ks_n: 1.4,
            threshold: 4.0,
            threshold_slope: 2.0,
            return_fraction: 0.4,
            drift_kms: 1.0,
            yield_alpha: 2.0,
            yield_fe_cc: 0.7,
            yield_cn: 1.5,
            yield_s: 1.5,
            yield_k40: 1.5,
            ia_per_mass: 2.0e-3,
            ia_fe: 540.0,
            ia_min_gyr: 0.04,
            agb_min_gyr: 0.1,
            nsm_per_mass: 1.0e-5,
            nsm_r: 1.5e5,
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

impl RingParams {
    /// How much more wind each place loses than the galaxy does, given how fast
    /// stars form at each place and how far out it is (kpc), in a halo `reach`
    /// kpc across. Winds answer to the speed needed to leave, as the galaxy's
    /// own do (`slope`), and in a halo whose stars circle at one speed that
    /// falls slowly outward: v_esc^2 = 2 v_c^2 (1 + ln(reach / r)). The whole
    /// disc's wind is the galaxy's own, whatever its shape.
    pub(crate) fn wind_shares(places: &[(f64, f64)], reach: f64, slope: f64) -> Vec<f64> {
        let ease = |r: f64| m::pow(1.0 + m::ln((reach / r).max(1.0)), -0.5 * slope);
        let made: f64 = places.iter().map(|(stars, _)| stars).sum();
        let lost: f64 = places.iter().map(|&(stars, r)| stars * ease(r)).sum();
        let mean = if made > 0.0 { lost / made } else { 1.0 };
        places.iter().map(|&(_, r)| ease(r) / mean).collect()
    }

    /// Stars made a year on each square parsec holding `sigma` of gas (solar
    /// masses).
    pub(crate) fn stars_per_year(&self, sigma: f64) -> f64 {
        let rate = self.ks_a * m::pow(sigma, self.ks_n) / 1.0e6;
        if sigma < self.threshold {
            rate * m::pow(sigma / self.threshold, self.threshold_slope)
        } else {
            rate
        }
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
    let mut thrown = vec![0.0; nr];
    let mut thrown_units = vec![[0.0f64; 6]; nr];
    let mut formed = vec![vec![0.0f64; n]; nr];
    let mut feh = vec![vec![-9.0f64; n]; nr];
    let mut afe = vec![vec![0.0f64; n]; nr];
    let mut deaths = vec![Deaths::default(); nr];
    let mut rates = vec![(0.0, 0.0); nr];
    let mut feh_hist = vec![vec![]; nr];
    let mut states: Vec<Vec<RingState>> = vec![Vec::with_capacity(n); nr];
    let mut stars_so_far = vec![0.0f64; nr];
    for k in 0..n {
        let hist =
            &gal.history[(k * every / gp.history_every.max(1) as usize).min(gal.history.len() - 1)];
        let eta = gp.eta(hist.v_c, hist.z);
        // What the winds threw out falls back to where it left, with its own
        // metals: it kept its turning.
        let back: f64 = gal.returned[k * every..(k + 1) * every].iter().sum();
        let away: f64 = thrown.iter().sum();
        if away > 0.0 {
            let share = (back / away).min(1.0);
            for i in 0..nr {
                gas[i] += thrown[i] * share;
                thrown[i] -= thrown[i] * share;
                for g in 0..6 {
                    units[i][g] += thrown_units[i][g] * share;
                    thrown_units[i][g] -= thrown_units[i][g] * share;
                }
            }
        }
        // Each step's gas lies as wide as its own turning holds it (`landing`).
        let mut adds = vec![0.0f64; nr];
        for q in k * every..(k + 1) * every {
            let (msun, wide) = (gal.inflow[q] - gal.returned[q], gal.landed_kpc[q]);
            if msun <= 0.0 {
                continue;
            }
            let inside = |r: f64| 1.0 - (1.0 + r / wide) * m::exp(-r / wide);
            let mut low = 0.0;
            for (i, a) in adds.iter_mut().enumerate() {
                let high = if i + 1 == nr {
                    1.0
                } else {
                    inside(edges[i + 1])
                };
                *a += msun * (high - low);
                low = high;
            }
        }
        for (g, add) in gas.iter_mut().zip(&adds) {
            *g += add;
        }
        let places: Vec<(f64, f64)> = (0..nr)
            .map(|i| (p.stars_per_year(gas[i] / area[i]) * area[i], mid[i]))
            .collect();
        let reach = crate::galaxy::G_KPC * hist.halo / (hist.v_c * hist.v_c).max(1.0);
        let share = RingParams::wind_shares(&places, reach, gp.eta_slope);
        for i in 0..nr {
            // Star formation this step.
            let rate = places[i].0;
            let eta = (eta * share[i]).min(gp.eta_max);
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
            thrown[i] += eta * sf;
            for g in 0..6 {
                thrown_units[i][g] += units[i][g] * blown;
            }
            gas[i] *= keep;
            for u in units[i].iter_mut() {
                *u *= keep;
            }
            // Prompt enrichment from this step's massive stars.
            units[i][ALPHA] += p.yield_alpha * sf;
            units[i][FE] += p.yield_fe_cc * sf;
            units[i][K40] += p.yield_k40 * sf;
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
            units[i][FE] += p.ia_fe * n_ia;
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
        // Inward drift: a share v dt / width of each ring's gas moves one ring in.
        let reach = p.drift_kms * 1.0227 * dt; // kpc per step (1 km/s = 1.0227 kpc/Gyr)
        for i in 1..nr {
            let share = (reach / (edges[i + 1] - edges[i])).min(0.5);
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
