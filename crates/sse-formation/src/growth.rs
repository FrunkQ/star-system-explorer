//! Stages 4 and 5, the modern growth block (F3): planetesimal rings, pebble
//! growth, gas capture, gaps, migration and resonant chains, stepped in time
//! on the F1 disc. Standard level: published rate laws per step, keyed draws
//! where outcomes are chaotic.
//!
//! Budgets: every unit of solid and gas comes from an F1 band and goes
//! somewhere (a body, a ring, sublimated, into the star), in integer budget
//! units, so the books close exactly. Each body's ledger lists every claim:
//! when, from which band, how much of each element group.

use crate::disc::{Disc, GROUPS, MASS_UNIT};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};

pub const REF_LJ14: &str = "Lambrechts, M. and Johansen, A. 2014, A&A 572, A107: pebble flux and accretion, 2D Hill rate 2 (St/0.1)^(2/3) Omega R_H^2 Sigma_p";
pub const REF_BITSCH18: &str = "Bitsch, B. et al. 2018, A&A 612, A30: pebble isolation mass 25 Earth masses (h/0.05)^3 (0.34 (log 0.001 / log alpha)^4 + 0.66) (eqs. 10-11) plus the diffusion term alpha/(2 St)/lambda (eq. 26); the (M/M_sun) scaling is an extrapolation. arXiv:1801.02341";
pub const REF_DA17: &str = "Drazkowska, J. and Alibert, Y. 2017, A&A 608, A92: planetesimals form first at the water ice line";
pub const REF_LC15: &str = "Lee, E. J. and Chiang, E. 2015, ApJ 811, 41: dusty envelopes in a gas-rich disc, GCR = 0.16 (f/3) (t/1 Myr)^0.4 (0.02/Z)^0.4 (M_core/5 M_earth)^1.7 (eq. 20; f = 3, 2, 1.8 at 0.1, 1, 5 AU); runaway once GCR reaches about 0.5, where the envelope's own gravity matters";
pub const REF_TT16: &str = "Tanigawa, T. and Tanaka, H. 2016, ApJ 823, 48: gas accretion through a gap, 0.29 h^-2 q^(4/3) Sigma_gap r^2 Omega";
pub const REF_LD06: &str = "Lubow, S. H. and D'Angelo, G. 2006, ApJ 641, 526: a gap-opening giant takes up to about 80 percent of the disc's accretion flow";
pub const REF_PBK11: &str = "Paardekooper, S.-J., Baruteau, C. and Kley, W. 2011, MNRAS 410, 293: the type I torque with Lindblad, barotropic and entropy-related corotation parts and their saturation by viscosity and thermal diffusion (eqs. 3-7, 23-31; as summarised by Coleman, G. A. L. and Nelson, R. P. 2014, MNRAS 445, 479)";
pub const REF_HERBST02: &str = "Herbst, W. et al. 2002, A&A 396, 513: Orion Nebula Cluster rotation periods are bimodal (about 2 and 8 days, two thirds in the slow peak) for stars of 0.25 solar masses and up, and unimodal and fast below";
pub const REF_KANAGAWA18: &str = "Kanagawa, K. D., Tanaka, H. and Szuszkiewicz, E. 2018, ApJ 861, 140: migration in a gap is type I divided by 1 + 0.04 K, K = q^2 h^-5 / alpha (alpha the midplane turbulence, DiscParams.alpha_turb)";
pub const REF_OK13: &str = "Ogihara, M. and Kobayashi, H. 2013, ApJ 775, 34: a converging pair is captured in a first-order resonance only if their relative migration is slower than t_crit = C (M1/M_earth)^-4/3 (M_star/M_sun)^4/3 T_K (eq. 6), C by resonance and mass ratio (Table 2); the switch is sharp at low eccentricity";
/// Ogihara and Kobayashi 2013's Table 2: resonance (p, q) and C for
/// comparable masses (M2/M1 about 1) and for a light partner (under 0.1).
pub const OK13_C: [((u32, u32), f64, f64); 5] = [
    ((2, 1), 1.0e6, 1.0e7),
    ((3, 2), 2.0e5, 5.0e5),
    ((4, 3), 1.0e5, 2.0e5),
    ((5, 4), 5.0e4, 1.0e5),
    ((6, 5), 5.0e4, 1.0e5),
];
pub const REF_IZIDORO17: &str = "Izidoro, A. et al. 2017, MNRAS 470, 1750; Izidoro et al. 2021, A&A 650, A152: migration piles super-Earths into resonant chains at the disc's inner edge";
pub const REF_LC17: &str = "Lee, E. J. and Chiang, E. 2017, ApJ 842, 40: discs truncated at their young star's corotation radius, periods drawn from measured T Tauri rotation (about 0.2 to 20 days), explain the fall-off of Kepler planets inside about 10-day orbits";
pub const REF_GLADMAN93: &str = "Gladman, B. 1993, Icarus 106, 247: two orbits closer than 2 sqrt(3) mutual Hill radii cannot stay apart";

const G: f64 = sse_core::sheet::G;
const K_B: f64 = sse_core::sheet::K_B;
const M_H: f64 = sse_core::sheet::atomic_weight::H * 1e-3 / sse_core::sheet::N_A;
const MU: f64 = 2.34;
const AU_M: f64 = sse_core::sheet::AU;
const MSUN_KG: f64 = sse_core::sheet::M_SUN;
const YR_S: f64 = sse_core::sheet::YR_JULIAN;
pub const MSUN_IN_EARTH: f64 = sse_core::sheet::GM_SUN / sse_core::sheet::GM_EARTH;

/// Pebble flux as a fraction of the gas accretion flow, per unit of solid mass
/// fraction (Lambrechts and Johansen 2014 find pebble fluxes of about 100 Earth
/// masses a Myr when the gas flows at about 1e-8 solar masses a year).
pub const PEBBLE_FLUX_PER_Z: f64 = 1.0;
/// Stokes number of drifting pebbles.
pub const STOKES: f64 = 0.1;
/// Adiabatic index of the disc gas for the torque.
pub const GAMMA_GAS: f64 = 1.4;
/// The young star's rotation (Herbst et al. 2002): the slow and fast peaks,
/// days, the share in the slow peak, and the mass below which only the fast
/// peak is seen. The peaks' width, 0.15 dex, is read off their figure 3, not
/// quoted (docs/fudges.md).
pub const SPIN_PEAKS_DAYS: (f64, f64) = (8.0, 2.0);
pub const SPIN_SLOW_SHARE: f64 = 2.0 / 3.0;
pub const SPIN_BIMODAL_MSUN: f64 = 0.25;
pub const SPIN_PEAK_DEX: f64 = 0.15;
/// Share of the disc flow a gap-opening giant can take.
pub const GIANT_FLOW_SHARE: f64 = 0.8;
/// Steps in log time from the first planetesimals to the disc's end.
pub const STEPS: usize = 80;
pub const T_START_MYR: f64 = 0.05;

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Claim {
    pub t_myr: f64,
    /// F1 band key the material came from.
    pub band: String,
    pub solid: [u64; 6],
    pub gas: u64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum GrowthEntry {
    Claim(Claim),
    Merged { body: Box<GrowthLedger> },
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GrowthLedger {
    pub id: String,
    pub entries: Vec<GrowthEntry>,
}

impl GrowthLedger {
    pub fn solid(&self) -> [u64; 6] {
        let mut s = [0u64; 6];
        for e in &self.entries {
            let x = match e {
                GrowthEntry::Claim(c) => c.solid,
                GrowthEntry::Merged { body } => body.solid(),
            };
            for g in 0..6 {
                s[g] += x[g];
            }
        }
        s
    }
    pub fn gas(&self) -> u64 {
        self.entries
            .iter()
            .map(|e| match e {
                GrowthEntry::Claim(c) => c.gas,
                GrowthEntry::Merged { body } => body.gas(),
            })
            .sum()
    }
    /// Solid units by source band, over the whole tree, in band order of first appearance.
    pub fn by_band(&self, out: &mut Vec<(String, u64)>) {
        for e in &self.entries {
            match e {
                GrowthEntry::Claim(c) => {
                    let s: u64 = c.solid.iter().sum();
                    match out.iter_mut().find(|(k, _)| *k == c.band) {
                        Some(x) => x.1 += s,
                        None => out.push((c.band.clone(), s)),
                    }
                }
                GrowthEntry::Merged { body } => body.by_band(out),
            }
        }
    }
    pub fn last_claim(&self) -> f64 {
        let mut t: f64 = 0.0;
        for e in &self.entries {
            t = t.max(match e {
                GrowthEntry::Claim(c) => c.t_myr,
                GrowthEntry::Merged { body } => body.last_claim(),
            });
        }
        t
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GrownBody {
    pub id: String,
    pub born_myr: f64,
    pub born_au: f64,
    pub born_band: String,
    pub a_au: f64,
    pub e: f64,
    pub solid: [u64; 6],
    pub gas: u64,
    pub ledger: GrowthLedger,
    /// Reached pebble isolation (stopped the pebble flow inward).
    pub isolated: bool,
    pub opened_gap: bool,
    /// Index (in `bodies`) of the inner neighbour it is held in resonance with, and the ratio p:q.
    pub resonance: Option<(usize, u32, u32)>,
}

impl GrownBody {
    pub fn solid_earth(&self) -> f64 {
        self.solid.iter().sum::<u64>() as f64 * MASS_UNIT * MSUN_IN_EARTH
    }
    pub fn gas_earth(&self) -> f64 {
        self.gas as f64 * MASS_UNIT * MSUN_IN_EARTH
    }
    pub fn mass_earth(&self) -> f64 {
        self.solid_earth() + self.gas_earth()
    }
    pub fn is_giant(&self) -> bool {
        self.gas_earth() > self.solid_earth() && self.mass_earth() > 30.0
    }
}

/// Where the solids went: initial + condensed = bands + bodies + rings + sublimated + star, per group, exactly;
/// and the gas: initial = bands + bodies.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GrowthBudget {
    pub solid_initial: [u64; 6],
    /// Band vapour that condensed as the disc cooled (added to the solids).
    pub solid_condensed: [u64; 6],
    pub solid_in_bands: [u64; 6],
    pub solid_in_bodies: [u64; 6],
    /// Pebbles held up outside isolated planets: the rings F5 turns into belts.
    pub solid_in_rings: [u64; 6],
    /// Ices that turned to vapour as pebbles drifted inside their lines.
    pub solid_sublimated: [u64; 6],
    /// Pebbles that drifted past every body into the star.
    pub solid_to_star: [u64; 6],
    pub gas_initial: u64,
    pub gas_in_bands: u64,
    pub gas_in_bodies: u64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ring {
    /// Just outside the body that holds it up.
    pub a_au: f64,
    pub held_by: String,
    pub solid: [u64; 6],
}

/// Solids a band still holds when the gas has gone: planetesimals and dust
/// no pebble stream or embryo took. They stay in the system (stage 6 sorts
/// them into belts, planets' feeding zones and scattered reservoirs).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BandLeftover {
    /// F1 band key.
    pub band: String,
    /// The band's edges at t = 0, AU (the outermost band runs to `f64::MAX`).
    pub inner_au: f64,
    pub outer_au: f64,
    pub solid: [u64; 6],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum GrowthEvent {
    EmbryoForms {
        t_myr: f64,
        id: String,
        a_au: f64,
        band: String,
    },
    PebbleIsolation {
        t_myr: f64,
        id: String,
        mass_earth: f64,
    },
    RunawayGas {
        t_myr: f64,
        id: String,
        core_earth: f64,
    },
    GapOpens {
        t_myr: f64,
        id: String,
    },
    CapturedInResonance {
        t_myr: f64,
        id: String,
        inner: String,
        p: u32,
        q: u32,
    },
    EmbryosMerge {
        t_myr: f64,
        into: String,
        from: [String; 2],
    },
    ParkedAtInnerEdge {
        t_myr: f64,
        id: String,
        a_au: f64,
    },
    GasGone {
        t_myr: f64,
    },
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Growth {
    /// Sorted by semi-major axis.
    pub bodies: Vec<GrownBody>,
    pub rings: Vec<Ring>,
    /// What each band still holds at the end (sums to `budget.solid_in_bands`).
    #[serde(default)]
    pub leftover: Vec<BandLeftover>,
    pub budget: GrowthBudget,
    pub events: Vec<GrowthEvent>,
    pub inner_edge_au: f64,
    pub end_myr: f64,
}

impl Growth {
    /// Resonant chains: runs of three or more bodies each held by its inner neighbour.
    pub fn budget_closes(&self) -> bool {
        let b = &self.budget;
        (0..6).all(|g| {
            b.solid_initial[g] + b.solid_condensed[g]
                == b.solid_in_bands[g]
                    + b.solid_in_bodies[g]
                    + b.solid_in_rings[g]
                    + b.solid_sublimated[g]
                    + b.solid_to_star[g]
        }) && b.gas_initial == b.gas_in_bands + b.gas_in_bodies
    }
    pub fn chains(&self) -> Vec<Vec<usize>> {
        let mut out = vec![];
        let mut run: Vec<usize> = vec![];
        for (i, b) in self.bodies.iter().enumerate() {
            match b.resonance {
                Some((j, _, _))
                    if j + 1 == i && !run.is_empty() && *run.last().expect("run") == j =>
                {
                    run.push(i)
                }
                Some((j, _, _)) if j + 1 == i => run = vec![j, i],
                _ => {
                    if run.len() >= 3 {
                        out.push(std::mem::take(&mut run));
                    }
                    run.clear();
                }
            }
        }
        if run.len() >= 3 {
            out.push(run);
        }
        out
    }
}

struct Embryo {
    body: GrownBody,
    t_form: f64,
    formed: bool,
    /// Where it was when this step's migration began, AU.
    prev_a: f64,
    gap_mass_checked: bool,
    parked: bool,
    /// Myr the envelope has cooled for (Lee and Chiang 2015's t).
    env_clock: f64,
    /// Past GCR 0.5: gas now comes as fast as the disc can supply it.
    ran_away: bool,
}

/// Paardekooper et al. 2011's saturation function F (eq. 23).
fn sat_f(p: f64) -> f64 {
    1.0 / (1.0 + (p / 1.3) * (p / 1.3))
}

/// Their G (c = 8, eq. 30) and K (c = 28, eq. 31): (16/25)(45 pi / c)^(3/4)
/// p^(3/2) below sqrt(c / 45 pi), 1 - (9/25)(c / 45 pi)^(4/3) p^(-8/3) above.
fn sat_gk(p: f64, c: f64) -> f64 {
    let x = c / (45.0 * m::PI);
    if p < m::sqrt(x) {
        16.0 / 25.0 * m::pow(1.0 / x, 0.75) * m::pow(p, 1.5)
    } else {
        1.0 - 9.0 / 25.0 * m::pow(x, 4.0 / 3.0) * m::pow(p, -8.0 / 3.0)
    }
}

/// The type I torque on a planet of mass ratio `q` at `r` AU, in units of
/// Gamma_0 = (q/h)^2 Sigma r^4 Omega^2 (Paardekooper et al. 2011): Lindblad
/// plus the barotropic and entropy-related corotation torques, each part
/// saturating as turbulence and radiative diffusion fail to refresh the
/// horseshoe region. Positive is outward. Slopes are read off the disc, so a
/// trap is wherever the sum changes sign, never a named place.
pub fn type_i_torque(disc: &Disc, r: f64, t: f64, q: f64) -> f64 {
    let g = GAMMA_GAS;
    let (r1, r2) = (r * 0.98, r * 1.02);
    let dl = m::ln(r2 / r1);
    let s1 = disc.sigma_at(r1, t).max(1e-300);
    let s2 = disc.sigma_at(r2, t).max(1e-300);
    let alpha_s = -m::ln(s2 / s1) / dl;
    let beta_t = -m::ln(disc.temperature_at(r2, t) / disc.temperature_at(r1, t)) / dl;
    let xi = beta_t - (g - 1.0) * alpha_s;
    let gl = (-2.5 - 1.7 * beta_t + 0.1 * alpha_s) / g;
    let hs_baro = 1.1 * (1.5 - alpha_s) / g;
    let hs_ent = 7.9 * xi / g / g;
    let lin_baro = 0.7 * (1.5 - alpha_s) / g;
    let lin_ent = (2.2 - 1.4 / g) * xi / g;
    // Saturation: horseshoe half-width against turbulent viscosity and
    // thermal diffusivity.
    let h = scale_height(disc, r, t);
    let xs = 1.1 / m::sqrt(m::sqrt(g)) * m::sqrt(q / h);
    let rm = r * AU_M;
    let om = omega(disc, r);
    let hm = h * rm;
    let nu = disc.params.alpha_turb * h * h * rm * rm * om;
    let sigma = disc.sigma_at(r, t) * 10.0; // kg/m^2
    let rho = sigma / (m::sqrt(2.0 * m::PI) * hm);
    let temp = disc.temperature_at(r, t);
    // Rosseland opacity as the disc's own accretion heating uses, m^2/kg.
    let dust = disc.params.mix[0] + disc.params.mix[1];
    let kappa =
        disc.params.kappa * dust / (crate::disc::SOLAR_MIX[0] + crate::disc::SOLAR_MIX[1]) * 0.1;
    let sb = sse_core::sheet::SIGMA_SB;
    let chi = 16.0 * g * (g - 1.0) * sb * temp * temp * temp * temp
        / (3.0 * kappa * rho * rho * hm * hm * om * om);
    let base = rm * rm * om * xs * xs * xs / (2.0 * m::PI);
    let p_nu = 2.0 / 3.0 * m::sqrt(base / nu);
    let p_chi = m::sqrt(base / chi.max(1e-30));
    let (f_nu, f_chi) = (sat_f(p_nu), sat_f(p_chi));
    let (g_nu, g_chi) = (sat_gk(p_nu, 8.0), sat_gk(p_chi, 8.0));
    let (k_nu, k_chi) = (sat_gk(p_nu, 28.0), sat_gk(p_chi, 28.0));
    gl + hs_baro * f_nu * g_nu
        + (1.0 - k_nu) * lin_baro
        + hs_ent * f_nu * f_chi * m::sqrt(g_nu * g_chi)
        + m::sqrt((1.0 - k_nu) * (1.0 - k_chi)) * lin_ent
}

/// The young star's rotation period, days: a keyed draw from Herbst et
/// al. 2002's peaks (log-normal about each).
pub fn young_spin_days(seed: &Seed, system: &Address, host: f64) -> f64 {
    let d = Draws::new(
        *seed,
        system.clone(),
        Stream::new("formation.young_spin.v1").expect("valid"),
    );
    let slow = host >= SPIN_BIMODAL_MSUN && d.unit(0) < SPIN_SLOW_SHARE;
    let peak = if slow {
        SPIN_PEAKS_DAYS.0
    } else {
        SPIN_PEAKS_DAYS.1
    };
    let z = sse_resolve::dist::std_normal_quantile(d.unit(1).clamp(1e-12, 1.0 - 1e-12));
    peak * m::pow(10.0, SPIN_PEAK_DEX * z.clamp(-3.0, 3.0))
}

/// Corotation radius, AU, of a star of `host` solar masses spinning in `days`.
pub fn corotation_au(host: f64, days: f64) -> f64 {
    let yr = days / 365.25;
    m::cbrt(host * yr * yr)
}

fn scale_height(disc: &Disc, r: f64, t: f64) -> f64 {
    let temp = disc.temperature_at(r, t);
    let cs = m::sqrt(K_B * temp / (MU * M_H));
    let vk = m::sqrt(G * disc.params.host_mass * MSUN_KG / (r * AU_M));
    cs / vk
}

fn omega(disc: &Disc, r: f64) -> f64 {
    let rm = r * AU_M;
    m::sqrt(G * disc.params.host_mass * MSUN_KG / (rm * rm * rm))
}

/// Pebble isolation mass, Earth masses (Bitsch et al. 2018 eq. 26: eqs. 10-11's
/// 25 f_fit plus the turbulent-diffusion term Pi_crit / lambda, Pi_crit =
/// alpha / (2 St), lambda = 0.00476 / f_fit; the pressure-gradient factor is
/// near 1 for these discs). The paper fits a solar-mass star; the host-mass
/// factor is an extrapolation (docs/fudges.md).
pub fn isolation_mass(h: f64, host_mass: f64, alpha: f64) -> f64 {
    let la = m::log10(0.001) / m::log10(alpha);
    let visc = 0.34 * la * la * la * la + 0.66;
    let f_fit = m::pow(h / 0.05, 3.0) * visc;
    let diffusion = alpha / (2.0 * STOKES) / 0.00476;
    (25.0 + diffusion) * f_fit * host_mass
}

/// Share of the passing pebble flux a body of `mass_earth` takes (2D Hill
/// regime, Lambrechts and Johansen 2014): (St/0.1)^(2/3) (q/3)^(2/3) / (2 pi St eta), eta = h^2.
pub fn pebble_efficiency(mass_earth: f64, host_mass: f64, h: f64) -> f64 {
    let q = mass_earth / MSUN_IN_EARTH / host_mass;
    let eta = h * h;
    (m::pow(STOKES / 0.1, 2.0 / 3.0) * m::pow(q / 3.0, 2.0 / 3.0) / (2.0 * m::PI * STOKES * eta))
        .min(1.0)
}

/// Lee and Chiang 2015's fitted f by distance (eq. 20): 3 at 0.1 AU, 2 at
/// 1 AU, 1.8 at 5 AU; read flat outside, straight in log distance between.
pub const LC15_F: [(f64, f64); 3] = [(0.1, 3.0), (1.0, 2.0), (5.0, 1.8)];
pub const REF_IL04: &str = "Ida, S. and Lin, D. N. C. 2004, ApJ 604, 388: past runaway the envelope contracts on tau_KH = 10^b (M/M_earth)^-c yr (eq. 29, after Ikoma et al. 2000, ApJ 537, 1013: b 8 to 10, c 2.5 to 3.5 by opacity); they adopt b = 9, c = 3 (eq. 34)";
/// Kelvin-Helmholtz time of a planet past runaway, years: Ida and Lin
/// 2004's adopted 1e9 (M/M_earth)^-3 (eq. 34).
pub fn kh_time(mass_earth: f64) -> f64 {
    1.0e9 * m::pow(mass_earth.max(1e-3), -3.0)
}

pub const REF_LC16: &str = "Lee, E. J. and Chiang, E. 2016, ApJ 817, 90: the final GCR changes by only about a factor of 2 as the nebula is depleted 1e2 to 1e7 times below the MMEN, Sigma_MMEN = 4e5 (a/0.1 AU)^-1.6 g/cm^2; their fig. 4 fits GCR proportional to (Sigma/Sigma_MMEN)^0.12";
/// Lee and Chiang 2016's fitted dependence of GCR on the gas left (fig. 4).
pub const LC16_DEPLETION_EXP: f64 = 0.12;
/// Their minimum-mass extrasolar nebula at 0.1 AU, g/cm^2, and its slope.
pub const SIGMA_MMEN_01AU: f64 = 4.0e5;
pub const MMEN_SLOPE: f64 = -1.6;

/// Their runaway point: envelope self-gravity matters past GCR about 0.5.
pub const LC15_RUNAWAY_GCR: f64 = 0.5;

fn lc15_f(a_au: f64) -> f64 {
    let (lo, hi) = (LC15_F[0], LC15_F[2]);
    if a_au <= lo.0 {
        return lo.1;
    }
    if a_au >= hi.0 {
        return hi.1;
    }
    let (p, q) = if a_au < LC15_F[1].0 {
        (LC15_F[0], LC15_F[1])
    } else {
        (LC15_F[1], LC15_F[2])
    };
    let x = m::ln(a_au / p.0) / m::ln(q.0 / p.0);
    p.1 + (q.1 - p.1) * x
}

/// Gas-to-core ratio of a dusty envelope that has cooled for `clock_myr`
/// (Lee and Chiang 2015, eq. 20), envelope metallicity `z`, in gas `sigma`
/// g/cm^2 (Lee and Chiang 2016: a thinner nebula leaves a little less).
pub fn core_gas_fraction(core_earth: f64, clock_myr: f64, a_au: f64, z: f64, sigma: f64) -> f64 {
    let mmen = SIGMA_MMEN_01AU * m::pow(a_au / 0.1, MMEN_SLOPE);
    let depleted = m::pow((sigma / mmen).clamp(1e-7, 1.0), LC16_DEPLETION_EXP);
    0.16 * (lc15_f(a_au) / 3.0)
        * depleted
        * m::pow(clock_myr.max(0.0), 0.4)
        * m::pow(0.02 / z.max(1e-6), 0.4)
        * m::pow(core_earth / 5.0, 1.7)
}

/// The cooling time an envelope of `gcr` round `core_earth` has had: the
/// inverse of `core_gas_fraction`. Used to carry the envelope as a state when
/// the core grows: the envelope mass stays, its clock is rewound.
pub fn envelope_clock(core_earth: f64, gcr: f64, a_au: f64, z: f64, sigma: f64) -> f64 {
    let at_one = core_gas_fraction(core_earth, 1.0, a_au, z, sigma);
    if at_one <= 0.0 || gcr <= 0.0 {
        return 0.0;
    }
    m::pow(gcr / at_one, 2.5)
}

fn band_index(disc: &Disc, r: f64) -> usize {
    disc.bands
        .iter()
        .position(|b| r >= b.inner_au && r < b.outer_au)
        .unwrap_or(disc.bands.len() - 1)
}

fn take_fraction(from: &mut [u64; 6], want: u64, allowed: &[bool; 6]) -> [u64; 6] {
    let total: u64 = (0..6).filter(|g| allowed[*g]).map(|g| from[g]).sum();
    let mut out = [0u64; 6];
    if total == 0 || want == 0 {
        return out;
    }
    for g in 0..6 {
        if !allowed[g] {
            continue;
        }
        let x = if want >= total {
            from[g]
        } else {
            ((from[g] as u128 * want as u128) / total as u128) as u64
        };
        out[g] = x;
        from[g] -= x;
    }
    out
}

fn add(a: &mut [u64; 6], b: &[u64; 6]) {
    for g in 0..6 {
        a[g] += b[g];
    }
}

/// Run the modern growth block on a system's disc. `host_mass` is the disc's host.
pub fn grow(seed: &Seed, system: &Address, disc: &Disc) -> Growth {
    let d = Draws::new(
        *seed,
        system.clone(),
        Stream::new("formation.growth.v1").expect("valid"),
    );
    let host = disc.params.host_mass;
    let mut bands = disc.bands.clone();
    let solid_initial = {
        let mut s = [0u64; 6];
        for b in &bands {
            add(&mut s, &b.solid);
        }
        s
    };
    let gas_initial: u64 = bands.iter().map(|b| b.gas).sum();
    let mut budget = GrowthBudget {
        solid_initial,
        solid_condensed: [0; 6],
        solid_in_bands: [0; 6],
        solid_in_bodies: [0; 6],
        solid_in_rings: [0; 6],
        solid_sublimated: [0; 6],
        solid_to_star: [0; 6],
        gas_initial,
        gas_in_bands: 0,
        gas_in_bodies: 0,
    };
    let mut events = vec![];
    let mut rings: Vec<Ring> = vec![];
    // Inner edge: the magnetospheric cavity at the young star's corotation
    // radius, its spin drawn from measured T Tauri rotation (Lee and Chiang
    // 2017; Herbst et al. 2002), or a circumbinary cavity.
    let spin_days = young_spin_days(seed, system, host);
    let inner_edge = corotation_au(host, spin_days).max(disc.params.inner_edge * 1.05);
    let outer = disc
        .params
        .truncation
        .unwrap_or(f64::MAX)
        .min(disc.params.rc0 * 1.5);
    let t_end = disc.t_disperse.max(T_START_MYR * 1.5);
    let water_line = disc.line_at(135.0, 0.2);

    // Embryos: a geometric ladder of planetesimal belts, spacing drawn, with the
    // first and largest ring at the water line (Drazkowska and Alibert 2017).
    let mut embryos: Vec<Embryo> = vec![];
    let mut r = inner_edge * (1.5 + d.unit(0));
    let mut k = 1u64;
    while r < outer && embryos.len() < 40 {
        let u = d.unit(10 * k);
        let at_line = (r / water_line).max(water_line / r) < 1.2;
        let rr = if at_line { water_line } else { r };
        let t_form = if at_line {
            0.1 + 0.2 * u
        } else {
            0.2 + 1.0 * u
        };
        let id = format!("embryo-{k:02}");
        embryos.push(Embryo {
            body: GrownBody {
                id: id.clone(),
                born_myr: t_form,
                born_au: rr,
                born_band: String::new(),
                a_au: rr,
                e: 0.002 + 0.008 * d.unit(10 * k + 2),
                solid: [0; 6],
                gas: 0,
                ledger: GrowthLedger {
                    id,
                    entries: vec![],
                },
                isolated: false,
                opened_gap: false,
                resonance: None,
            },
            t_form,
            formed: false,
            prev_a: rr,
            gap_mass_checked: false,
            parked: false,
            env_clock: 0.0,
            ran_away: false,
        });
        r = rr * (1.35 + 0.35 * d.unit(10 * k + 3));
        k += 1;
    }
    // Solid mass fraction of the disc's material (sets the pebble flux).
    let z: f64 = disc.params.mix.iter().sum();

    let mut t_prev = T_START_MYR;
    for step in 1..=STEPS {
        let t = T_START_MYR * m::pow(t_end / T_START_MYR, step as f64 / STEPS as f64);
        let dt_yr = (t - t_prev) * 1.0e6;
        let tm = 0.5 * (t + t_prev);
        // 1. Embryos that form now claim their seed mass from the local band.
        for e in embryos.iter_mut() {
            if e.formed || e.t_form > t {
                continue;
            }
            let rr = e.body.a_au;
            let temp = disc.temperature_at(rr, tm);
            let allowed = GROUPS.map(|g| temp < g.condenses_below());
            let bi = band_index(disc, rr);
            // Vapour in this band condenses once the disc here has cooled enough.
            for (g, ok) in allowed.iter().enumerate() {
                if *ok && bands[bi].vapour[g] > 0 {
                    let v = bands[bi].vapour[g];
                    bands[bi].vapour[g] = 0;
                    bands[bi].solid[g] += v;
                    budget.solid_condensed[g] += v;
                }
            }
            let m0 =
                (0.01 * m::sqrt(rr)).clamp(0.002, 0.05) * if rr == water_line { 3.0 } else { 1.0 };
            let want = m::round(m0 / MSUN_IN_EARTH / MASS_UNIT) as u64;
            let got = take_fraction(&mut bands[bi].solid, want, &allowed);
            if got.iter().sum::<u64>() < want / 2 {
                // Too hot or too poor here yet: what it gathered stays in the band.
                add(&mut bands[bi].solid, &got);
                continue;
            }
            e.formed = true;
            e.body.born_band = bands[bi].key.clone();
            e.body.born_myr = t;
            add(&mut e.body.solid, &got);
            e.body.ledger.entries.push(GrowthEntry::Claim(Claim {
                t_myr: t,
                band: bands[bi].key.clone(),
                solid: got,
                gas: 0,
            }));
            events.push(GrowthEvent::EmbryoForms {
                t_myr: t,
                id: e.body.id.clone(),
                a_au: rr,
                band: bands[bi].key.clone(),
            });
        }
        // 2. The pebble stream: drawn from the outermost bands first, drifting inward.
        let want = m::round(PEBBLE_FLUX_PER_Z * z * disc.mdot_at(tm) * dt_yr / MASS_UNIT) as u64;
        let mut stream: Vec<(usize, [u64; 6])> = vec![];
        let mut need = want;
        for bi in (0..bands.len()).rev() {
            if need == 0 {
                break;
            }
            let got = take_fraction(&mut bands[bi].solid, need, &[true; 6]);
            let s: u64 = got.iter().sum();
            if s > 0 {
                stream.push((bi, got));
                need = need.saturating_sub(s);
            }
        }
        embryos.sort_by(|x, y| y.body.a_au.partial_cmp(&x.body.a_au).expect("finite"));
        for e in embryos.iter_mut().filter(|e| e.formed) {
            let rr = e.body.a_au;
            let temp = disc.temperature_at(rr, tm);
            // Ices sublimate as the stream passes inside their lines.
            for (_, c) in stream.iter_mut() {
                for (g, grp) in GROUPS.iter().enumerate() {
                    if temp >= grp.condenses_below() && c[g] > 0 {
                        budget.solid_sublimated[g] += c[g];
                        c[g] = 0;
                    }
                }
            }
            let h = scale_height(disc, rr, tm);
            if e.body.isolated {
                // Pebbles pile up in the pressure bump outside: a ring.
                let mut held = [0u64; 6];
                for (_, c) in stream.drain(..) {
                    add(&mut held, &c);
                }
                if held.iter().any(|x| *x > 0) {
                    add(&mut budget.solid_in_rings, &held);
                    match rings
                        .iter_mut()
                        .find(|x: &&mut Ring| x.held_by == e.body.id)
                    {
                        Some(ring) => add(&mut ring.solid, &held),
                        None => rings.push(Ring {
                            a_au: rr * 1.2,
                            held_by: e.body.id.clone(),
                            solid: held,
                        }),
                    }
                }
                break;
            }
            let eff = pebble_efficiency(e.body.solid_earth(), host, h);
            for (bi, c) in stream.iter_mut() {
                let taken: [u64; 6] = std::array::from_fn(|g| m::floor(c[g] as f64 * eff) as u64);
                if taken.iter().sum::<u64>() == 0 {
                    continue;
                }
                for g in 0..6 {
                    c[g] -= taken[g];
                }
                add(&mut e.body.solid, &taken);
                e.body.ledger.entries.push(GrowthEntry::Claim(Claim {
                    t_myr: t,
                    band: bands[*bi].key.clone(),
                    solid: taken,
                    gas: 0,
                }));
            }
            if e.body.mass_earth() >= isolation_mass(h, host, disc.params.alpha_turb) {
                e.body.isolated = true;
                events.push(GrowthEvent::PebbleIsolation {
                    t_myr: t,
                    id: e.body.id.clone(),
                    mass_earth: e.body.solid_earth(),
                });
            }
        }
        for (_, c) in stream {
            add(&mut budget.solid_to_star, &c);
        }
        // 3. Gas: one envelope, kept as a state from first gas to runaway. It
        // cools and grows by Lee and Chiang 2015's law for its present core;
        // when the core grows the envelope's mass is kept and its clock
        // rewound to match. Past GCR 0.5 it runs away, limited by what the
        // disc can bring through the planet's gap (Tanigawa and Tanaka 2016)
        // and by how fast the envelope contracts (Ida and Lin 2004).
        let z_env =
            0.02 * disc.params.mix.iter().sum::<f64>() / crate::disc::SOLAR_MIX.iter().sum::<f64>();
        for e in embryos.iter_mut().filter(|e| e.formed) {
            let core = e.body.solid_earth();
            let env = e.body.gas_earth();
            let rr = e.body.a_au;
            let sigma_here = disc.sigma_at(rr, tm);
            if !e.ran_away {
                e.env_clock = envelope_clock(core, env / core.max(1e-12), rr, z_env, sigma_here)
                    + dt_yr / 1.0e6;
            }
            let gcr = core_gas_fraction(core, e.env_clock, rr, z_env, sigma_here);
            if gcr >= LC15_RUNAWAY_GCR || env >= LC15_RUNAWAY_GCR * core {
                e.ran_away = true;
            }
            let target = if e.ran_away {
                let total = core + env;
                // Supply: a share of the disc's flow, and what reaches the planet
                // through its gap (Tanigawa and Tanaka 2016).
                let h = scale_height(disc, rr, tm);
                let q = total / MSUN_IN_EARTH / host;
                let kk = q * q / (h * h * h * h * h) / disc.params.alpha_turb;
                let sigma_gap = disc.sigma_at(rr, tm) * 10.0 / (1.0 + 0.04 * kk);
                let gap_rate = 0.29 / (h * h)
                    * m::pow(q, 4.0 / 3.0)
                    * sigma_gap
                    * (rr * AU_M)
                    * (rr * AU_M)
                    * omega(disc, rr);
                let cap = (GIANT_FLOW_SHARE * disc.mdot_at(tm) * MSUN_IN_EARTH)
                    .min(gap_rate * YR_S / (MSUN_KG / MSUN_IN_EARTH))
                    * dt_yr;
                env + (total / kh_time(total) * dt_yr).min(cap)
            } else {
                gcr * core
            };
            if target > env {
                let bi = band_index(disc, e.body.a_au);
                let want = m::round((target - env) / MSUN_IN_EARTH / MASS_UNIT) as u64;
                let got = want.min(bands[bi].gas);
                if got > 0 {
                    bands[bi].gas -= got;
                    let before_runaway = env < core;
                    e.body.gas += got;
                    e.body.ledger.entries.push(GrowthEntry::Claim(Claim {
                        t_myr: t,
                        band: bands[bi].key.clone(),
                        solid: [0; 6],
                        gas: got,
                    }));
                    if before_runaway && e.body.gas_earth() >= core {
                        events.push(GrowthEvent::RunawayGas {
                            t_myr: t,
                            id: e.body.id.clone(),
                            core_earth: core,
                        });
                    }
                }
            }
        }
        // 4. Migration: one torque (Paardekooper et al. 2011) divided by the
        // gap depth (Kanagawa et al. 2018), then resonances and merges.
        for e in embryos.iter_mut().filter(|e| e.formed) {
            let rr = e.body.a_au;
            e.prev_a = rr;
            let h = scale_height(disc, rr, tm);
            let q = e.body.mass_earth() / MSUN_IN_EARTH / host;
            // A gap is open past K = q^2 h^-5 / alpha = 25.
            let kk = q * q / (h * h * h * h * h) / disc.params.alpha_turb;
            if kk > 25.0 && !e.gap_mass_checked {
                e.gap_mass_checked = true;
                e.body.opened_gap = true;
                events.push(GrowthEvent::GapOpens {
                    t_myr: t,
                    id: e.body.id.clone(),
                });
            }
            // da/dt = 2 a Gamma / L; substeps of at most 5 percent in a keep
            // a planet from leaping a place where the torque changes sign.
            let mut na = rr;
            let mut left = dt_yr * YR_S;
            for _ in 0..64 {
                if left <= 0.0 || na <= inner_edge {
                    break;
                }
                let hh = scale_height(disc, na, tm);
                let kq = q * q / (hh * hh * hh * hh * hh) / disc.params.alpha_turb;
                let local =
                    disc.sigma_at(na, tm) * 10.0 * (na * AU_M) * (na * AU_M) / (host * MSUN_KG);
                let rate = 2.0 * type_i_torque(disc, na, tm, q) * q * local / (hh * hh)
                    * omega(disc, na)
                    / (1.0 + 0.04 * kq);
                let step = if rate.abs() * left > 0.05 {
                    0.05 / rate.abs()
                } else {
                    left
                };
                na *= m::exp(rate * step);
                left -= step;
            }
            e.body.a_au = na.max(inner_edge);
            if na < inner_edge && rr > inner_edge && !e.parked {
                e.parked = true;
                events.push(GrowthEvent::ParkedAtInnerEdge {
                    t_myr: t,
                    id: e.body.id.clone(),
                    a_au: inner_edge,
                });
            }
        }
        embryos.sort_by(|x, y| x.body.a_au.partial_cmp(&y.body.a_au).expect("finite"));
        let mut i = 1;
        while i < embryos.len() {
            if !embryos[i].formed || !embryos[i - 1].formed {
                i += 1;
                continue;
            }
            let (ai, ao) = (embryos[i - 1].body.a_au, embryos[i].body.a_au);
            let mi = embryos[i - 1].body.mass_earth() / MSUN_IN_EARTH / host;
            let mo = embryos[i].body.mass_earth() / MSUN_IN_EARTH / host;
            let rh = 0.5 * (ai + ao) * m::pow((mi + mo) / 3.0, 1.0 / 3.0);
            // Which resonance holds the pair: the one already holding it, or
            // the first one crossed this step that their relative migration
            // is slow enough to be caught in (Ogihara and Kobayashi 2013).
            let held = embryos[i].body.resonance.map(|(_, p, q)| (p, q));
            let caught = held.or_else(|| {
                let (pi, po) = (embryos[i - 1].prev_a, embryos[i].prev_a);
                let before = m::pow(po / pi, 1.5);
                let now = m::pow(ao / ai, 1.5);
                if now >= before {
                    return None;
                }
                let t_a_yr = dt_yr / m::ln(before / now) / 1.5;
                let t_k_yr = m::pow(ai, 1.5) / m::sqrt(host);
                let (big, small) = (mi.max(mo), mi.min(mo));
                OK13_C
                    .iter()
                    .find(|((p, q), c_eq, c_light)| {
                        let res = *p as f64 / *q as f64;
                        if !(before >= res && now < res) {
                            return false;
                        }
                        let c = if small / big > 0.1 { *c_eq } else { *c_light };
                        let crit = c
                            * m::pow(big * MSUN_IN_EARTH * host, -4.0 / 3.0)
                            * m::pow(host, 4.0 / 3.0)
                            * t_k_yr;
                        t_a_yr >= crit
                    })
                    .map(|(pq, _, _)| *pq)
            });
            let (p, qq) = caught.unwrap_or((1, 1));
            let res_a = ai * m::pow(p as f64 / qq as f64, 2.0 / 3.0);
            if caught.is_some() && ao < res_a && res_a - ai >= 2.0 * m::sqrt(3.0) * rh {
                // Convergent migration captures the outer body in resonance.
                if embryos[i].body.resonance.is_none() {
                    events.push(GrowthEvent::CapturedInResonance {
                        t_myr: t,
                        id: embryos[i].body.id.clone(),
                        inner: embryos[i - 1].body.id.clone(),
                        p,
                        q: qq,
                    });
                }
                embryos[i].body.a_au = res_a;
                embryos[i].body.resonance = Some((i - 1, p, qq));
                i += 1;
                continue;
            }
            if ao - ai < 2.0 * m::sqrt(3.0) * rh {
                // Too close to stay apart: they merge (Gladman 1993).
                let outer_e = embryos.remove(i);
                let inner_e = &mut embryos[i - 1];
                let w = (mi * ai + mo * ao) / (mi + mo);
                let id = format!("{}+{}", inner_e.body.id, outer_e.body.id);
                let from = [inner_e.body.id.clone(), outer_e.body.id.clone()];
                let old = std::mem::replace(
                    &mut inner_e.body.ledger,
                    GrowthLedger {
                        id: id.clone(),
                        entries: vec![],
                    },
                );
                inner_e.body.ledger.entries.push(GrowthEntry::Merged {
                    body: Box::new(old),
                });
                inner_e.body.ledger.entries.push(GrowthEntry::Merged {
                    body: Box::new(outer_e.body.ledger),
                });
                add(&mut inner_e.body.solid, &outer_e.body.solid);
                inner_e.body.gas += outer_e.body.gas;
                inner_e.body.a_au = w;
                inner_e.body.isolated |= outer_e.body.isolated;
                inner_e.body.opened_gap |= outer_e.body.opened_gap;
                inner_e.body.id = id.clone();
                events.push(GrowthEvent::EmbryosMerge {
                    t_myr: t,
                    into: id,
                    from,
                });
                continue;
            }
            i += 1;
        }
        t_prev = t;
    }
    events.push(GrowthEvent::GasGone { t_myr: t_end });
    let mut bodies: Vec<GrownBody> = embryos
        .into_iter()
        .filter(|e| e.formed)
        .map(|e| e.body)
        .collect();
    bodies.sort_by(|x, y| x.a_au.partial_cmp(&y.a_au).expect("finite"));
    // Resonance links point at the inner neighbour by index after sorting; refresh them.
    for i in 0..bodies.len() {
        if let Some((_, p, q)) = bodies[i].resonance {
            let ok = i > 0 && {
                let ratio = m::pow(bodies[i].a_au / bodies[i - 1].a_au, 1.5);
                // Held near commensurability (the last step of gas drag moves it slightly).
                (ratio / (p as f64 / q as f64) - 1.0).abs() < 0.02
            };
            bodies[i].resonance = if ok { Some((i - 1, p, q)) } else { None };
        }
    }
    let mut leftover = vec![];
    for b in &bands {
        add(&mut budget.solid_in_bands, &b.solid);
        budget.gas_in_bands += b.gas;
        if b.solid.iter().any(|x| *x > 0) {
            leftover.push(BandLeftover {
                band: b.key.clone(),
                inner_au: b.inner_au,
                outer_au: b.outer_au,
                solid: b.solid,
            });
        }
    }
    for b in &bodies {
        add(&mut budget.solid_in_bodies, &b.solid);
        budget.gas_in_bodies += b.gas;
    }
    Growth {
        bodies,
        rings,
        leftover,
        budget,
        events,
        inner_edge_au: inner_edge,
        end_myr: t_end,
    }
}

/// The hand-over to stage 8 (F6) for every grown body.
pub fn protoplanets(g: &Growth, system: &Address) -> Vec<crate::early::Protoplanet> {
    let k = MASS_UNIT * MSUN_IN_EARTH;
    g.bodies
        .iter()
        .enumerate()
        .map(|(i, b)| {
            let by = b.solid.map(|u| u as f64 * k);
            crate::early::Protoplanet {
                address: system.child("body", i as u64).expect("valid"),
                mass: by.iter().sum(),
                a_au: b.a_au,
                e: b.e,
                formed_myr: b.ledger.last_claim(),
                by_group: by,
                gas: b.gas as f64 * k,
                giant_share: 0.0,
                angles: None,
            }
        })
        .collect()
}
