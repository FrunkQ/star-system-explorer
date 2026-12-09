//! R: rings and what died here before (galaxy design section 6, stage G3).
//!
//! The rings are where every galaxy forms its disc stars: the galaxy
//! (`galaxy.rs`) steps their gas (`DiscGas`) inside its own loop, so there
//! is one star formation law, one wind and one return of wind gas, ring by
//! ring. `evolve` steps the same rings again from the steps the galaxy
//! recorded, adding the elements and the deaths (too costly for the
//! thousands of galaxies a sky draws, and they never feed back on the gas).
//!
//! A disc split into radial rings (default 24, log-spaced in units of the
//! disc scale length), classic multi-zone chemical evolution with no
//! particles (Matteucci and Francois 1989; Chiappini et al. 1997, 2001).
//! Per ring, per step (default 50 Myr, five galaxy steps):
//! - infall: the galaxy's inflow lands in an exponential disc of the scale
//!   length the halo gives it at that time, R_d = f (spin / sqrt 2) R_vir(t)
//!   (Mo, Mao and White 1998), so the disc grows inside-out as its halo
//!   grows (as in Dutton and van den Bosch 2009), on rings fixed at today's
//!   disc;
//!   landing gas has the hot halo's metal fraction and the disc's mean
//!   abundance pattern (its metals are earlier wind material);
//! - star formation from molecular gas: Sigma_SFR = f_H2 Sigma_gas / t_dep
//!   with t_dep about 2 Gyr today (Bigiel et al. 2008; Leroy et al. 2008),
//!   shorter in the past as (1+z)^-0.62 (Tacconi et al. 2018), the molecular
//!   share set by the midplane pressure, Sigma_H2 / Sigma_HI = (P / P0)^alpha
//!   (Blitz and Rosolowsky 2006), the pressure from the gas and the stars'
//!   weight P = (pi/2) G Sigma_gas (Sigma_gas + (sigma_g / sigma_*) Sigma_*)
//!   (Elmegreen 1989), the stars' dispersion from their scale height
//!   h_* = R_d / 7.3 (Kregel et al. 2002), as Leroy et al. 2008 sec. 3.3 do.
//!   Thin gas is mostly atomic and forms few stars, so no threshold is
//!   needed, and small galaxies are slow to form stars by the same rule;
//! - winds: the galaxy's mass loading at that time, rising outwards; the
//!   wind gas joins the galaxy's ejected reservoir, falls back into the hot
//!   halo by the galaxy's reincorporation law and cools from there;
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
    /// Inner and outer ring edges, in today's landing scale lengths (spin
    /// over root 2 times the virial radius): a numerical layout, wide enough
    /// that the stellar disc (about 0.4 of that scale) sits well inside.
    pub inner_rd: f64,
    pub outer_rd: f64,
    /// Galaxy steps per ring step.
    pub every: u32,
    /// Depletion time of molecular gas today, Gyr (Bigiel et al. 2008: about
    /// 2 Gyr; Leroy et al. 2008: 1.9 Gyr), and its fall with redshift,
    /// t_dep times (1+z)^-k (Tacconi et al. 2018, Table 3: k = 0.62 +- 0.13).
    pub h2_depletion_gyr: f64,
    pub h2_depletion_z_slope: f64,
    /// Blitz and Rosolowsky 2006: the pressure (P / k, K cm^-3) at which
    /// the gas is half molecular, and the power of the ratio.
    pub h2_pressure_k: f64,
    pub h2_pressure_power: f64,
    /// The gas's velocity dispersion, km/s (Leroy et al. 2008: 11).
    pub gas_dispersion_kms: f64,
    /// Stellar disc flattening, scale length over scale height (Kregel,
    /// van der Kruit and de Grijs 2002: 7.3).
    pub disc_flattening: f64,
    /// Winds leave the thin outer disc more easily: ring mass loading rises as
    /// exp(k R/R_d), R_d the scale the halo gives the landing gas (on the
    /// stars' own, shorter scale the outer winds strip the disc ever
    /// smaller: a feedback the stand-in can't carry), shared so the rings' outflow over their star formation is
    /// the galaxy's loading (radially rising loading is what observed
    /// gradients need, Belfiore et al. 2019).
    pub eta_radial: f64,
    /// Stars' radial migration (churning at spiral corotation, Sellwood and
    /// Binney 2002): guide radii spread by `mig_sigma_kpc` after `mig_ref_gyr`,
    /// growing as sqrt(time) (Frankel et al. 2018, measured in the Milky Way;
    /// in Milky Way kiloparsecs, scaled by disc length elsewhere).
    pub mig_sigma_kpc: f64,
    pub mig_ref_gyr: f64,
    /// Slow inward gas drift, km/s (Lacey and Fall 1985; Spitoni and Matteucci 2011
    /// find about 1 km/s steepens the gradient as observed). Gas drifting out of the
    /// innermost ring feeds the nucleus.
    pub drift_kms: f64,
    /// Yields in solar units per solar mass of stars formed. Oxygen (alpha)
    /// and core-collapse iron are Weinberg, Andrews and Freudenburg 2017's
    /// IMF-averaged yields (Kroupa IMF, 0.1 to 100 suns): 0.015 and 0.0012
    /// over the Sun's mass shares 0.00573 and 0.00129 (Asplund et al. 2009).
    /// Carbon (the CN channel; carbon is about four fifths of it in the Sun)
    /// is Boyea, Johnson and Weinberg 2025's (arXiv:2511.20752) best fit with
    /// FRUITY AGB yields: massive stars 22.3e-4 and AGB stars 4.8e-4 (FRUITY
    /// 3.11e-4 times 1.55) per sun formed, against their oxygen 71.3e-4, so
    /// 0.31 and 0.067 of the oxygen yield by mass; in solar units (their
    /// Magg 2022 Sun, C 33.9e-4, O 73.3e-4) prompt carbon is 0.68 and AGB
    /// carbon 0.146 of the oxygen yield, times our 2.62. The s-process keeps
    /// its old ratio to oxygen (fudge register: no published set read yet).
    pub yield_alpha: f64,
    pub yield_fe_cc: f64,
    /// Carbon from massive stars, prompt (solar units per sun formed).
    pub yield_cn_cc: f64,
    /// Carbon from AGB stars, delayed (solar units per sun formed).
    pub yield_cn: f64,
    pub yield_s: f64,
    pub yield_k40: f64,
    /// Type Ia: events per solar mass formed, iron per event (solar units), delay range (Gyr).
    /// Weinberg et al. 2017: 0.0017 suns of iron per sun formed at 0.77 per event
    /// (Iwamoto et al. 1999 W70), so 2.2e-3 events and 597 solar units each.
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
            outer_rd: 4.8,
            every: 5,
            // Chiappini et al. 2001 in units of the Milky Way's R_d = 2.6 kpc.
            h2_depletion_gyr: 2.0,
            h2_depletion_z_slope: 0.62,
            h2_pressure_k: 4.3e4,
            h2_pressure_power: 0.92,
            gas_dispersion_kms: 11.0,
            disc_flattening: 7.3,
            eta_radial: 0.6,
            mig_sigma_kpc: 3.6,
            mig_ref_gyr: 8.0,
            drift_kms: 1.0,
            yield_alpha: 2.62,
            yield_fe_cc: 0.93,
            yield_cn_cc: 1.77,
            yield_cn: 0.38,
            yield_s: 1.97,
            yield_k40: 1.5,
            ia_per_mass: 2.2e-3,
            ia_fe: 597.0,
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
    /// Stars here now (formed here or wandered in), less the share returned
    /// to the gas.
    pub stars: f64,
    /// Of those, the ones born in each ring step (solar masses): the birth
    /// history of the stars found here now, migrants included.
    pub found: Vec<f64>,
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
    /// The stars' migration in this disc: guide-radius spread (kpc, scaled
    /// to the disc) after a time (Gyr).
    pub mig_sigma_kpc: f64,
    pub mig_ref_gyr: f64,
    /// The stellar disc's scale length each step's star formation and
    /// migration used, kpc (the rings' stars measured, or the landing
    /// scale before there were any).
    pub disc_kpc: Vec<f64>,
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

/// The rings of a disc of scale length `rd` kpc: edges, middles and areas.
#[derive(Clone, PartialEq, Debug)]
pub struct Geometry {
    pub rd: f64,
    pub edges: Vec<f64>,
    pub mid: Vec<f64>,
    /// Ring areas, pc^2.
    pub area: Vec<f64>,
}

impl Geometry {
    pub fn new(p: &RingParams, rd_kpc: f64) -> Self {
        let rd = rd_kpc.max(0.1);
        let nr = p.rings.max(1) as usize;
        let edges: Vec<f64> = (0..=nr)
            .map(|i| rd * p.inner_rd * m::pow(p.outer_rd / p.inner_rd, i as f64 / nr as f64))
            .collect();
        let mid: Vec<f64> = (0..nr).map(|i| m::sqrt(edges[i] * edges[i + 1])).collect();
        let area: Vec<f64> = (0..nr)
            .map(|i| m::PI * (edges[i + 1] * edges[i + 1] - edges[i] * edges[i]) * 1.0e6)
            .collect();
        Geometry {
            rd,
            edges,
            mid,
            area,
        }
    }

    pub fn len(&self) -> usize {
        self.mid.len()
    }

    pub fn is_empty(&self) -> bool {
        self.mid.is_empty()
    }

    /// Shares of gas landing now in a disc of scale length `rd_kpc`: each
    /// ring's area times exp(-R / R_d).
    pub fn landing(&self, rd_kpc: f64) -> Vec<f64> {
        let rd = rd_kpc.max(1.0e-3);
        (0..self.len())
            .map(|i| self.area[i] * m::exp(-self.mid[i] / rd))
            .collect()
    }

    /// Share of each ring's gas that drifts one ring in per step of `dt` Gyr.
    pub fn drift(&self, p: &RingParams, dt: f64) -> Vec<f64> {
        let reach = p.drift_kms * 1.0227 * dt; // kpc per step (1 km/s = 1.0227 kpc/Gyr)
        (0..self.len())
            .map(|i| (reach / (self.edges[i + 1] - self.edges[i])).min(0.5))
            .collect()
    }
}

/// Stars' radial migration over one ring step: diffusion of guide radii,
/// sigma^2 growing linearly in time (Frankel et al. 2018), stepped
/// implicitly (stable on the narrow inner rings), with no flux through the
/// disc's inner and outer edges. Linear, so a population's migration is
/// the sum of its parts': the galaxy moves all its stars at once, the
/// elements pass each birth step's stars separately.
#[derive(Clone, PartialEq, Debug)]
pub struct Migration {
    /// Thomas-algorithm factors of the step's matrix on masses.
    lower: Vec<f64>,
    diag: Vec<f64>,
    upper: Vec<f64>,
}

impl Migration {
    /// The step's operator in a disc whose stars' scale length is `rd_kpc`
    /// (Frankel et al.'s Milky Way spread scaled by it, R_d 2.6 kpc).
    pub fn new(geo: &Geometry, p: &RingParams, dt: f64, rd_kpc: f64) -> Self {
        let n = geo.len();
        let scale = rd_kpc / 2.6;
        let sig = p.mig_sigma_kpc * scale;
        // sigma^2 = 2 D t, so D = sigma_ref^2 / (2 t_ref), kpc^2 per Gyr.
        let d = sig * sig / (2.0 * p.mig_ref_gyr.max(1.0e-9));
        let width: Vec<f64> = (0..n).map(|i| geo.edges[i + 1] - geo.edges[i]).collect();
        // c at the face between ring i and i + 1.
        let c: Vec<f64> = (0..n.saturating_sub(1))
            .map(|i| d * dt / (geo.mid[i + 1] - geo.mid[i]))
            .collect();
        let mut lower = vec![0.0; n];
        let mut diag = vec![1.0; n];
        let mut upper = vec![0.0; n];
        for i in 0..n {
            if i + 1 < n {
                diag[i] += c[i] / width[i];
                upper[i] = -c[i] / width[i + 1];
            }
            if i > 0 {
                diag[i] += c[i - 1] / width[i];
                lower[i] = -c[i - 1] / width[i - 1];
            }
        }
        // Forward elimination once: the same matrix every step.
        for i in 1..n {
            let w = lower[i] / diag[i - 1];
            diag[i] -= w * upper[i - 1];
            lower[i] = w;
        }
        Migration { lower, diag, upper }
    }

    /// Migrate masses per ring over one step, in place.
    pub fn apply(&self, v: &mut [f64]) {
        let n = v.len();
        for i in 1..n {
            v[i] -= self.lower[i] * v[i - 1];
        }
        if n == 0 {
            return;
        }
        v[n - 1] /= self.diag[n - 1];
        for i in (0..n - 1).rev() {
            v[i] = (v[i] - self.upper[i] * v[i + 1]) / self.diag[i];
        }
    }
}

/// One ring step's inputs as the galaxy recorded them: everything the rings
/// need to be stepped again, bit for bit, with the elements (`evolve`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DiscStep {
    /// Every ring's gas was multiplied by this since the last step (gas
    /// taken by bursts in mergers, fly-bys and authored starbursts).
    pub scale: f64,
    /// Gas landing this step (cooled from the hot halo, and brought by
    /// mergers), and its metals.
    pub inflow: f64,
    pub inflow_metals: f64,
    /// The disc scale length the halo gives the landing gas, kpc.
    pub rd_kpc: f64,
    /// The galaxy's wind mass loading and redshift at the step.
    pub eta: f64,
    pub z: f64,
}

/// What one ring step did to each ring (the gas side).
pub struct StepOut {
    pub added: Vec<f64>,
    /// Each ring's gas after landing, before stars and winds.
    pub gas_in: Vec<f64>,
    pub formed: Vec<f64>,
    /// Share of each ring's gas kept after stars and winds took theirs.
    pub keep: Vec<f64>,
    pub ejected: f64,
    pub ejected_metals: f64,
}

/// The share of a ring's gas that is molecular, from its midplane pressure
/// (Blitz and Rosolowsky 2006; Leroy et al. 2008 sec. 3.3): gas and stars in
/// solar masses per pc^2, the disc's scale length in kpc.
pub fn molecular_share(p: &RingParams, gas_pc2: f64, stars_pc2: f64, rd_kpc: f64) -> f64 {
    if gas_pc2 <= 0.0 {
        return 0.0;
    }
    use sse_core::sheet::{GM_SUN, K_B, PC};
    // G in pc (km/s)^2 per solar mass.
    let g = GM_SUN / PC / 1.0e6;
    // Solar masses (km/s)^2 per pc^3 as P / k in K cm^-3.
    let m_sun_kg = GM_SUN / sse_core::sheet::G;
    let k_per = m_sun_kg * 1.0e6 / (PC * PC * PC) / K_B * 1.0e-6;
    let h_star = rd_kpc * 1000.0 / p.disc_flattening.max(1.0e-6);
    let sigma_star = m::sqrt(2.0 * m::PI * g * h_star * stars_pc2.max(0.0));
    let stars = if sigma_star > 0.0 {
        p.gas_dispersion_kms / sigma_star * stars_pc2
    } else {
        0.0
    };
    let pressure = 0.5 * m::PI * g * gas_pc2 * (gas_pc2 + stars) * k_per;
    let ratio = m::pow(pressure / p.h2_pressure_k, p.h2_pressure_power);
    ratio / (1.0 + ratio)
}

/// The gas side of a disc's rings: what the galaxy steps every ring step,
/// and the only place any galaxy forms its disc stars.
#[derive(Clone, PartialEq, Debug)]
pub struct DiscGas {
    pub gas: Vec<f64>,
    /// All metals, solar masses (the galaxy's gas metallicity).
    pub metals: Vec<f64>,
    /// Stars here, formed here or wandered in (`Migration`), still shining
    /// or left as remnants (less the returned share).
    pub stars: Vec<f64>,
    drift: Vec<f64>,
    /// The last step's migration (the replay moves its cohorts by it).
    pub(crate) migration: Migration,
    /// The stellar scale length the last step used, kpc.
    pub(crate) rd_used: f64,
}

impl DiscGas {
    pub fn new(geo: &Geometry, p: &RingParams, dt: f64) -> Self {
        let n = geo.len();
        DiscGas {
            gas: vec![0.0; n],
            metals: vec![0.0; n],
            stars: vec![0.0; n],
            drift: geo.drift(p, dt),
            migration: Migration::new(geo, p, dt, geo.rd),
            rd_used: geo.rd,
        }
    }

    /// The stellar disc's scale length, kpc: half its stars' mass-weighted
    /// mean radius (exact for an exponential disc), if it has stars.
    pub fn scale_length(&self, geo: &Geometry) -> Option<f64> {
        let ms: f64 = self.stars.iter().sum();
        if ms <= 0.0 {
            return None;
        }
        let mr: f64 = self.stars.iter().zip(&geo.mid).map(|(s, r)| s * r).sum();
        Some(0.5 * mr / ms)
    }

    /// The gas disc's scale length, measured as the stars' (half the
    /// mass-weighted mean radius).
    pub fn gas_scale_length(&self, geo: &Geometry) -> Option<f64> {
        let mg: f64 = self.gas.iter().sum();
        if mg <= 0.0 {
            return None;
        }
        let mr: f64 = self.gas.iter().zip(&geo.mid).map(|(s, r)| s * r).sum();
        Some(0.5 * mr / mg)
    }

    pub fn gas_total(&self) -> f64 {
        self.gas.iter().sum()
    }

    pub fn metals_total(&self) -> f64 {
        self.metals.iter().sum()
    }

    /// One ring step of `dt` Gyr: scale, landing, star formation from
    /// molecular gas, winds, prompt metals, inward drift.
    pub fn step(&mut self, geo: &Geometry, gp: &GalaxyParams, s: &DiscStep, dt: f64) -> StepOut {
        let p = &gp.rings;
        let n = geo.len();
        for i in 0..n {
            self.gas[i] *= s.scale;
            self.metals[i] *= s.scale;
        }
        // The stars' scale length (their thickness and their migration go
        // by it): measured, or the landing scale before there are any.
        let rd = self.scale_length(geo).unwrap_or(s.rd_kpc);
        let wts = geo.landing(s.rd_kpc);
        let wsum: f64 = wts.iter().sum();
        let t_h2 = p.h2_depletion_gyr * m::pow(1.0 + s.z, -p.h2_depletion_z_slope);
        let mut out = StepOut {
            added: vec![0.0; n],
            gas_in: vec![0.0; n],
            formed: vec![0.0; n],
            keep: vec![1.0; n],
            ejected: 0.0,
            ejected_metals: 0.0,
        };
        // Land the gas, then each ring's rate from its molecular gas.
        let mut rate = vec![0.0; n];
        for i in 0..n {
            let share = if wsum > 0.0 { wts[i] / wsum } else { 0.0 };
            let add = s.inflow * share;
            out.added[i] = add;
            self.gas[i] += add;
            self.metals[i] += s.inflow_metals * share;
            out.gas_in[i] = self.gas[i];
            let f_h2 = molecular_share(
                p,
                self.gas[i] / geo.area[i],
                self.stars[i] / geo.area[i],
                rd,
            );
            rate[i] = f_h2 * self.gas[i] / t_h2; // solar masses per Gyr
        }
        // Winds: the galaxy's loading (total outflow over total star formation),
        // shared out rising as exp(k R / R_d) and normalised on this step's star
        // formation, so the rings throw out what the galaxy's law says in all.
        let rise: Vec<f64> = (0..n)
            // (capped: rings far outside a young, small disc form no stars,
            // and an overflow would poison the normalisation)
            .map(|i| m::exp((p.eta_radial * geo.mid[i] / s.rd_kpc.max(1.0e-3)).min(50.0)))
            .collect();
        let rsum: f64 = rate.iter().sum();
        let mean_rise = if rsum > 0.0 {
            (0..n).map(|i| rate[i] * rise[i]).sum::<f64>() / rsum
        } else {
            1.0
        };
        for i in 0..n {
            let gas = self.gas[i];
            let eta = (s.eta * rise[i] / mean_rise).min(gp.eta_max);
            let loss = 1.0 - gp.return_fraction + eta;
            let sf = (rate[i] * dt).min(gas / loss * 0.9);
            out.formed[i] = sf;
            // Gas leaves into stars and winds, carrying its metals.
            let keep = if gas > 0.0 {
                (1.0 - loss * sf / gas).max(0.0)
            } else {
                0.0
            };
            out.keep[i] = keep;
            let zg = if gas > 0.0 { self.metals[i] / gas } else { 0.0 };
            out.ejected += eta * sf;
            out.ejected_metals += zg * eta * sf;
            self.gas[i] *= keep;
            self.metals[i] = self.metals[i] * keep + gp.yield_z * sf;
            self.stars[i] += (1.0 - gp.return_fraction) * sf;
        }
        // Stars wander in radius.
        self.migration = Migration::new(geo, p, dt, rd);
        self.rd_used = rd;
        self.migration.apply(&mut self.stars);
        // Inward drift: a share of each ring's gas moves one ring in; out of the
        // innermost ring it feeds the nucleus.
        for i in 0..n {
            let moved = self.gas[i] * self.drift[i];
            let mz = self.metals[i] * self.drift[i];
            self.gas[i] -= moved;
            self.metals[i] -= mz;
            if i > 0 {
                self.gas[i - 1] += moved;
                self.metals[i - 1] += mz;
            }
        }
        out
    }
}

/// The rings of one galaxy with their elements and what died there, from
/// the ring steps the galaxy recorded (`address` is its halo's, for the
/// lumpy draws). The gas and the stars are the galaxy's own, bit for bit.
pub fn evolve(gal: &Galaxy, gp: &GalaxyParams, seed: Seed, address: &Address) -> Disc {
    let p = &gp.rings;
    let geo = Geometry::new(p, gal.ring_rd_kpc);
    let n = gal.disc.len();
    let dt = gal.ring_step_gyr;
    let nr = geo.len();
    let ia_w = dtd_weights(p.ia_min_gyr, 13.8, dt, n);
    let agb_w = dtd_weights(p.agb_min_gyr, 13.8, dt, n);
    let nsm_w = dtd_weights(p.nsm_min_gyr, 13.8, dt, n);
    let decay = m::exp(-core::f64::consts::LN_2 * dt / p.k40_half_life_gyr);
    let draws = Draws::new(
        seed,
        address.clone(),
        Stream::new("cosmos.rings.nsm.v1").expect("stream"),
    );
    let rf = gp.return_fraction;
    let mut disc = DiscGas::new(&geo, p, dt);
    let mut units = vec![[0.0f64; 6]; nr];
    let mut formed = vec![vec![0.0f64; n]; nr];
    let mut feh = vec![vec![-9.0f64; n]; nr];
    let mut afe = vec![vec![0.0f64; n]; nr];
    let mut deaths = vec![Deaths::default(); nr];
    let mut rates = vec![(0.0, 0.0); nr];
    let mut feh_hist = vec![vec![]; nr];
    let mut states: Vec<Vec<RingState>> = vec![Vec::with_capacity(n); nr];
    // Each birth step's stars, ring by ring, as they wander.
    let mut cohorts: Vec<Vec<f64>> = Vec::with_capacity(n);
    let mut disc_kpc = Vec::with_capacity(n);
    for (k, s) in gal.disc.iter().enumerate() {
        for u in units.iter_mut() {
            for x in u.iter_mut() {
                *x *= s.scale;
            }
        }
        // Landing gas carries the disc's mean abundance pattern, scaled to
        // its own metal fraction: its metals are the disc's, thrown out by
        // winds and mixed with fresh gas in the hot halo (fresh gas is
        // pristine).
        let gsum: f64 = disc.gas.iter().map(|g| g * s.scale).sum();
        let zsum: f64 = disc.metals.iter().map(|z| z * s.scale).sum();
        let mut mean = [0.0f64; 6];
        if gsum > 0.0 && zsum > 0.0 && s.inflow > 0.0 {
            let k = (s.inflow_metals / s.inflow) / (zsum / gsum);
            for g in 0..6 {
                mean[g] = k * units.iter().map(|u| u[g]).sum::<f64>() / gsum;
            }
        }
        let o = disc.step(&geo, gp, s, dt);
        let drift = geo.drift(p, dt);
        for i in 0..nr {
            for g in 0..6 {
                units[i][g] += o.added[i] * mean[g];
            }
            let sf = o.formed[i];
            formed[i][k] = sf;
            // [Fe/H] of the gas this step's stars formed from.
            feh[i][k] = if o.gas_in[i] > 0.0 && units[i][FE] > 0.0 {
                m::log10(units[i][FE] / o.gas_in[i])
            } else {
                -9.0
            };
            afe[i][k] = if units[i][FE] > 0.0 && units[i][ALPHA] > 0.0 {
                m::log10(units[i][ALPHA] / units[i][FE])
            } else {
                0.0
            };
            for u in units[i].iter_mut() {
                *u *= o.keep[i];
            }
            // Prompt enrichment from this step's massive stars.
            units[i][ALPHA] += p.yield_alpha * sf;
            units[i][FE] += p.yield_fe_cc * sf;
            units[i][CN] += p.yield_cn_cc * sf;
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
            deaths[i].agb_returned += rf * agb;
            let lambda = p.nsm_per_mass * nsm;
            let events = poisson(&draws, (k * nr + i) as u64, lambda);
            units[i][R] += p.nsm_r * events as f64;
            deaths[i].neutron_star_mergers += events;
            units[i][K40] *= decay;
            rates[i] = (p.cc_per_mass * sf / (dt * 1.0e9), n_ia / (dt * 1.0e9));
        }
        for c in cohorts.iter_mut() {
            disc.migration.apply(c);
        }
        let mut born: Vec<f64> = (0..nr).map(|i| (1.0 - rf) * formed[i][k]).collect();
        disc.migration.apply(&mut born);
        disc_kpc.push(disc.rd_used);
        cohorts.push(born);
        // The elements drift with the gas.
        for i in 0..nr {
            let mu: [f64; 6] = core::array::from_fn(|g| units[i][g] * drift[i]);
            for g in 0..6 {
                units[i][g] -= mu[g];
            }
            if i > 0 {
                for g in 0..6 {
                    units[i - 1][g] += mu[g];
                }
            }
        }
        for i in 0..nr {
            let gas = disc.gas[i];
            let ab = |g: usize| {
                if gas > 0.0 && units[i][g] > 0.0 {
                    m::log10(units[i][g] / gas)
                } else {
                    -9.0
                }
            };
            feh_hist[i].push(ab(FE));
            states[i].push(RingState {
                gas,
                stars: disc.stars[i],
                feh: ab(FE),
                alpha_h: ab(ALPHA),
                cn_h: ab(CN),
                s_h: ab(S),
                r_h: ab(R),
                k40_h: ab(K40),
                sfr: formed[i][k] / (dt * 1.0e9),
                cc_rate: rates[i].0,
                ia_rate: rates[i].1,
                nsm_so_far: deaths[i].neutron_star_mergers,
            });
        }
    }
    let rings = (0..nr)
        .map(|i| Ring {
            inner_kpc: geo.edges[i],
            outer_kpc: geo.edges[i + 1],
            radius_kpc: geo.mid[i],
            gas: disc.gas[i],
            stars: disc.stars[i],
            found: cohorts.iter().map(|c| c[i]).collect(),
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
        mig_sigma_kpc: p.mig_sigma_kpc * gal.frame_kpc() / 2.6,
        mig_ref_gyr: p.mig_ref_gyr,
        disc_kpc,
    }
}
