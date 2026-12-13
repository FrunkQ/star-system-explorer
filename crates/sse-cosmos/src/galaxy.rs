//! Gx: one galaxy as a regulated reservoir (galaxy design section 5, stage G3).
//!
//! A small set of rate equations per galaxy, stepped on a fixed grid (default
//! 10 Myr) from z = 20 to now: the "bathtub" or regulator model (Bouche et
//! al. 2010; Lilly et al. 2013; Dave et al. 2012).
//! - Gas supply restores the baryons a halo may hold: the cosmic fraction,
//!   less what reionisation keeps out of small haloes (Gnedin 2000 with
//!   Okamoto et al. 2008's filtering mass, as Henriques et al. 2015).
//!   It joins the halo's hot gas, which cools onto the disc by its cooling
//!   radius (`cooling.rs`): all at once in small haloes, as a slow cooling
//!   flow in big ones (White and Frenk 1991; Henriques et al. 2015).
//! - Star formation happens only in the disc's rings (`rings.rs`), which the
//!   galaxy steps inside its own loop: one law (from molecular gas), one
//!   wind and one return, ring by ring; the galaxy's gas, stars, rate and
//!   metals are the rings' sums.
//! - Supernova feedback as Henriques et al. 2015 (S18 to S22, Table S1):
//!   winds reheat eta x star formation into the hot halo (eta from the halo's
//!   V_max, rising outwards ring by ring); the supernova energy reheating
//!   leaves over lifts hot gas out of the halo, which falls back on
//!   t = gamma (1e10 / M_h), gamma = 30 Gyr, and must cool from there. Small
//!   haloes lose most of their gas this way; no separate preventive term.
//! - Gas returned by dying stars: an instantaneous fraction R (the delays are
//!   in the rings' elements, section 6).
//! - Metals: a yield per mass formed; outflows carry gas-phase metals out.
//! - Major mergers bring the incoming galaxy's stars into the bulge (ex-situ
//!   growth, ratio^2 of the host's stars; in big haloes the smooth ex-situ
//!   term below counts the satellites instead).
//! - Black hole: seeded, grows in merger-driven bursts (quasar mode), and
//!   swallows hot gas whose jets stop the hot halo cooling (radio mode,
//!   Croton et al. 2006).
//! - Shape: gas lands with the scale length spin and virial radius give it
//!   (Mo, Mao and White 1998), and the disc's scale length is measured off
//!   the stars the rings hold; a major merger moves stars into a bulge and triggers
//!   a starburst; a disc heavy for its halo grows a bar (Efstathiou, Lake and
//!   Negroponte 1982). Morphology is a classification rule over these numbers.

use crate::cosmology::{Cosmology, YEAR_S};
use crate::haloes::Halo;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// G in kpc (km/s)^2 per solar mass.
pub const G_KPC: f64 = sse_core::sheet::GM_SUN / (1e3 * sse_core::sheet::PC) / 1e6;

/// Pack settings (`provides.other.cosmology.galaxy`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GalaxyParams {
    pub step_myr: f64,
    pub z_start: f64,
    /// Reionisation keeps gas out of small haloes: a halo of mass M holds
    /// f_b [1 + (2^(alpha/3) - 1)(M_F / M)^alpha]^(-3/alpha) of its baryons,
    /// alpha 2 (Gnedin 2000), with the filtering mass M_F(z) from Okamoto,
    /// Gao and Theuns 2008's simulations as Henriques et al. 2015 S2 use it:
    /// (z, log10 M_F in h^-1 suns), the L-Galaxies table `input/Mc.txt`,
    /// 6.5e9 h^-1 today. Above the table's top redshift, its top value.
    pub filtering: Vec<(f64, f64)>,
    pub filtering_alpha: f64,
    /// The hot halo's cooling and the black hole's radio mode.
    #[serde(default)]
    pub cooling: crate::cooling::CoolingParams,
    /// Supernova wind mass loading, Henriques et al. 2015 S18 (their
    /// reheating, Table S1): eta = eta_reheat (0.5 + (V_max / eta_v)^-eta_slope),
    /// at most eta_max; V_max is the dark halo's NFW peak.
    pub eta_reheat: f64,
    pub eta_v: f64,
    pub eta_slope: f64,
    pub eta_max: f64,
    /// Supernova energy that reheating leaves over ejects hot gas from the halo
    /// (Henriques et al. 2015 S19 to S21, Table S1): energy
    /// eps_halo 0.5 dM* v_sn^2, eps_halo = eject_eff (0.5 + (V_vir / eject_v)^-eject_slope)
    /// at most 1; what reheating used (0.5 dM_reheat V_vir^2) is taken off, the
    /// rest lifts hot gas out at 0.5 V_vir^2 a mass.
    #[serde(default = "d_eject_eff")]
    pub eject_eff: f64,
    #[serde(default = "d_eject_v")]
    pub eject_v: f64,
    #[serde(default = "d_eject_slope")]
    pub eject_slope: f64,
    #[serde(default = "d_v_sn")]
    pub v_sn: f64,
    /// Ejected gas falls back on t = gamma (1e10 / M_h) (Henriques et al. 2015,
    /// Supplementary Material eq. S22 and Table S1: gamma = 3.0e10 yr, 2-sigma
    /// 2.6 to 3.6e10), so small galaxies form their stars late, as observed.
    pub reinc_gamma_gyr: f64,
    pub return_fraction: f64,
    /// Metal yield per mass of stars formed (all metals): Weinberg et al.
    /// 2017's oxygen yield 0.015 over oxygen's share of the Sun's metals,
    /// 0.43 (Asplund et al. 2009).
    pub yield_z: f64,
    /// Smooth ex-situ growth in big haloes: satellites sinking by dynamical
    /// friction bring a fraction of the halo's new mass times a typical
    /// stellar-to-halo ratio, weighted by (1 - hot-halo factor). Massive
    /// galaxies are mostly built this way (Rodriguez-Gomez et al. 2016).
    pub exsitu_fraction: f64,
    pub exsitu_ratio: f64,
    pub seed_black_hole: f64,
    /// Quasar mode: a merger drives gas to the centre and the black hole
    /// gains f (M_sat / M_cen) M_cold / (1 + (V_bh / V_vir)^2) (Croton et
    /// al. 2006, equations 8 and 9, Table 1: f 0.03, plausible 0.02 to
    /// 0.04; V_bh 280 km/s; the same paper's radio mode is calibrated on
    /// the holes this grows). An authored starburst feeds it the same
    /// way, its gas share standing for the mass ratio. Between mergers the
    /// hole grows only by the hot gas it swallows (`cooling.rs`).
    pub black_hole_quasar: f64,
    pub black_hole_quasar_v: f64,
    /// Black holes brought in with ex-situ stars: the merging galaxies' holes
    /// sink with their stars and coalesce, at this hole-to-stars ratio: the
    /// bulge ratio of Kormendy and Ho 2013 (Reines and Volonteri 2015 find
    /// 2.5e-4 against total stellar mass, so it runs high for disc-rich
    /// arrivals). This is how the
    /// biggest galaxies get billion-sun holes.
    #[serde(default = "exsitu_black_hole_default")]
    pub exsitu_black_hole: f64,
    /// Gas turned into stars in a major merger, times the mass ratio and the
    /// share of the disc that is not gas (Hopkins et al. 2009).
    pub burst_fraction: f64,
    /// A galaxy counts as quenched below this specific star formation rate, per year.
    pub quenched_ssfr: f64,
    /// Bar instability below this Efstathiou-Lake-Negroponte value.
    pub bar_threshold: f64,
    /// A stellar disc is unstable above V_max^2 R / G with R this many
    /// scale lengths (Guo et al. 2011; Henriques et al. 2015 S1.13: 3).
    #[serde(default = "instability_radii_default")]
    pub instability_radii: f64,
    /// Steps between stored history points.
    pub history_every: u32,
    /// DM4: the dark matter profile and the rotation curve.
    #[serde(default)]
    pub structure: crate::structure::StructureParams,
    /// The disc's rings, where all its stars form.
    #[serde(default)]
    pub rings: crate::rings::RingParams,
}

fn instability_radii_default() -> f64 {
    3.0
}

fn exsitu_black_hole_default() -> f64 {
    1.0e-3
}

impl Default for GalaxyParams {
    fn default() -> Self {
        GalaxyParams {
            step_myr: 10.0,
            z_start: 20.0,
            filtering: vec![
                (0.0, 9.8117),
                (0.0472941, 9.8005),
                (0.096825, 9.7828),
                (0.148698, 9.7698),
                (0.203025, 9.7672),
                (0.259921, 9.7539),
                (0.319508, 9.7359),
                (0.381913, 9.7262),
                (0.447269, 9.7261),
                (0.515717, 9.7054),
                (0.587401, 9.6576),
                (0.662476, 9.6307),
                (0.741101, 9.6128),
                (0.823445, 9.6001),
                (0.909683, 9.5878),
                (1.0, 9.5671),
                (1.09459, 9.5435),
                (1.19365, 9.5175),
                (1.2974, 9.4850),
                (1.40605, 9.4608),
                (1.51984, 9.4410),
                (1.63902, 9.4114),
                (1.76383, 9.3762),
                (1.89454, 9.3506),
                (2.03143, 9.3138),
                (2.09434, 9.2764),
                (2.28634, 9.2108),
                (2.49024, 9.1769),
                (2.70681, 9.1150),
                (2.9368, 9.0216),
                (3.18107, 8.9407),
                (3.4405, 8.8772),
                (3.71602, 8.8179),
                (4.00864, 8.7467),
                (4.31941, 8.6620),
                (4.64946, 8.5834),
                (5.0, 8.5119),
                (5.37228, 8.4267),
                (5.76767, 8.2920),
                (6.18759, 8.1925),
                (6.63356, 8.0450),
                (7.1072, 7.9073),
                (7.61023, 7.7476),
                (8.14448, 7.4071),
                (8.71187, 6.6567),
            ],
            filtering_alpha: 2.0,
            cooling: Default::default(),
            eta_reheat: 2.6,
            eta_v: 480.0,
            eta_slope: 0.72,
            eta_max: 60.0,
            eject_eff: d_eject_eff(),
            eject_v: d_eject_v(),
            eject_slope: d_eject_slope(),
            v_sn: d_v_sn(),
            reinc_gamma_gyr: 30.0,
            return_fraction: 0.4,
            yield_z: 0.035,
            exsitu_fraction: 0.3,
            exsitu_ratio: 0.02,
            seed_black_hole: 1.0e5,
            black_hole_quasar: 0.03,
            black_hole_quasar_v: 280.0,
            exsitu_black_hole: exsitu_black_hole_default(),
            burst_fraction: 0.5,
            quenched_ssfr: 1.0e-11,
            bar_threshold: 1.1,
            instability_radii: instability_radii_default(),
            history_every: 5,
            structure: Default::default(),
            rings: Default::default(),
        }
    }
}

/// One point on a galaxy's history curves.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GalaxyState {
    pub t_gyr: f64,
    pub z: f64,
    pub halo: f64,
    pub gas: f64,
    pub stars: f64,
    pub bulge: f64,
    /// Star formation rate, solar masses per year.
    pub sfr: f64,
    /// Gas-phase metal mass fraction.
    pub z_gas: f64,
    pub black_hole: f64,
    /// The black hole's radio-mode accretion of hot gas, suns a year.
    #[serde(default)]
    pub radio_accretion: f64,
    pub quenched: bool,
    /// Virial circular speed, km/s.
    pub v_c: f64,
    /// Disc scale length, kpc.
    pub disc_kpc: f64,
    /// The gas disc's scale length, measured off the rings' gas, kpc (0 in
    /// states saved before it was kept: readers fall back on the structure
    /// block's ratio).
    #[serde(default)]
    pub gas_kpc: f64,
}

impl GalaxyState {
    /// The gas disc's scale over the stellar disc's: measured, or `fallback`.
    pub fn gas_scale(&self, fallback: f64) -> f64 {
        if self.gas_kpc > 0.0 && self.disc_kpc > 0.0 {
            self.gas_kpc / self.disc_kpc
        } else {
            fallback
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Morphology {
    Dwarf,
    Irregular,
    Disc,
    Barred,
    Lenticular,
    Elliptical,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Galaxy {
    pub halo: String,
    pub history: Vec<GalaxyState>,
    pub now: GalaxyState,
    pub morphology: Morphology,
    pub barred: bool,
    /// Active-nucleus episodes (universe time, Gyr; black hole mass gained).
    pub active_nuclei: Vec<(f64, f64)>,
    /// Every ring step's inputs, so `rings::evolve` can step the rings
    /// again with their elements; not carried on the wire.
    #[serde(default, skip_serializing)]
    pub disc: Vec<crate::rings::DiscStep>,
    /// Length of a ring step, Gyr.
    #[serde(default, skip_serializing)]
    pub ring_step_gyr: f64,
    /// The scale length the rings are laid out on (the landing scale today), kpc.
    #[serde(default, skip_serializing)]
    pub ring_rd_kpc: f64,
    /// The frame places in the disc are read in, kpc (`frame_kpc`).
    #[serde(default)]
    pub frame_kpc: f64,
    pub step_gyr: f64,
    pub t_start_gyr: f64,
    /// DM4: the circular speed now, (r kpc, v km/s) on log-spaced radii
    /// from 0.05 kpc to r200 (`structure::Structure::speeds`).
    #[serde(default)]
    pub rotation: Vec<(f64, f64)>,
    /// GH3: what its assembly tree brought, when it was fed by one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assembled: Option<crate::feed::Assembled>,
    /// DM3: gas thrown out by winds and not yet back, now (solar masses);
    /// the matter ledger reads it, the wire does not carry it.
    #[serde(default, skip_serializing)]
    pub ejected_now: f64,
}

fn d_eject_eff() -> f64 {
    0.62
}
fn d_eject_v() -> f64 {
    100.0
}
fn d_eject_slope() -> f64 {
    0.80
}
fn d_v_sn() -> f64 {
    630.0
}

/// a(t) on the galaxy's grid, by stepping the cosmology's time integral in log a.
pub fn time_table(c: &Cosmology, z_start: f64) -> Vec<(f64, f64)> {
    let a0 = 1.0 / (1.0 + z_start);
    let n = 2000;
    let la0 = m::ln(a0);
    let mut out = vec![];
    let mut t = c.time_of_scale(a0);
    let mut a_prev = a0;
    out.push((t, a0));
    for k in 1..=n {
        let a = m::exp(la0 + (0.2 - la0) * f64::from(k) / f64::from(n));
        t += crate::cosmology::quad(&|x| 1.0 / (x * c.e(x)), a_prev, a, 1) * c.hubble_time_gyr;
        out.push((t, a));
        a_prev = a;
    }
    out
}

pub fn a_of_t(table: &[(f64, f64)], t: f64) -> f64 {
    let i = table
        .partition_point(|r| r.0 <= t)
        .clamp(1, table.len() - 1);
    let (p, q) = (table[i - 1], table[i]);
    p.1 + (q.1 - p.1) * (t - p.0) / (q.0 - p.0)
}

impl GalaxyParams {
    /// Wind mass loading at the dark halo's peak speed v_max (km/s).
    /// The share of the cosmic baryon fraction a halo of `mh` suns holds at
    /// redshift z after reionisation (Gnedin 2000 with Okamoto et al. 2008).
    pub fn baryon_share(&self, c: &Cosmology, mh: f64, z: f64) -> f64 {
        let f = &self.filtering;
        let log_mf = if f.is_empty() {
            return 1.0;
        } else if z >= f[f.len() - 1].0 {
            f[f.len() - 1].1
        } else {
            let i = f.partition_point(|r| r.0 <= z).clamp(1, f.len() - 1);
            let (p, q) = (f[i - 1], f[i]);
            p.1 + (q.1 - p.1) * (z - p.0) / (q.0 - p.0)
        };
        let mf = m::pow(10.0, log_mf) / c.h;
        let al = self.filtering_alpha;
        m::pow(
            1.0 + (m::pow(2.0, al / 3.0) - 1.0) * m::pow(mf / mh.max(1.0), al),
            -3.0 / al,
        )
    }

    pub fn eta(&self, v_max: f64) -> f64 {
        (self.eta_reheat * (0.5 + m::pow(v_max.max(1.0) / self.eta_v, -self.eta_slope)))
            .min(self.eta_max)
    }

    /// The NFW concentration the halo's own growth gives at scale factor `a` (DM4).
    pub fn concentration(&self, c: &Cosmology, halo: &Halo, a: f64) -> f64 {
        crate::structure::concentration(c, &self.structure, &|zz| halo.mass_at(zz), a)
    }

    /// Quasar-mode growth when `driven` suns of cold gas (the mass ratio
    /// times the cold gas) fall to the centre of a halo of speed `v_c`.
    pub fn quasar(&self, driven: f64, v_c: f64) -> f64 {
        let x = self.black_hole_quasar_v / v_c.max(1.0);
        self.black_hole_quasar * driven / (1.0 + x * x)
    }

    pub fn virial(&self, c: &Cosmology, mh: f64, a: f64) -> (f64, f64) {
        // R_200 against the critical density at a; rho_crit0 in Msun / kpc^3.
        let rho_c = crate::cosmology::RHO_CRIT_H2 * c.h * c.h * 1.0e-9 * c.e(a) * c.e(a);
        let r = m::cbrt(3.0 * mh / (4.0 * m::PI * 200.0 * rho_c));
        (r, m::sqrt(G_KPC * mh / r))
    }
}

/// The dark halo's own NFW peak speed for V_200 and concentration `conc`.
pub fn v_max(v_200: f64, conc: f64) -> f64 {
    v_200 * m::sqrt(0.2162 * conc / crate::structure::mu(conc))
}

/// An authored change to a galaxy's history (galaxy design section 11:
/// "rewrite history in a few clicks"). Each edit acts from its own time
/// onward; everything before the earliest edit is bit-identical to the
/// unedited galaxy (the loop is causal and an edit adds no work before its time).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Edit {
    /// Ink a major merger at a universe time (Gyr) with a mass ratio (smaller over larger, up to 1).
    Merger { t_gyr: f64, ratio: f64 },
    /// Take out one of the halo's own mergers (its index in `halo.mergers`).
    RemoveMerger { index: usize },
    /// A starburst (a bar inflow, a fly-by): this fraction of the gas turns to
    /// disc stars at once, and the black hole feeds as in a merger burst.
    Starburst { t_gyr: f64, gas_fraction: f64 },
    /// The nucleus stays quiet from one time to another: no black hole growth, no active episodes.
    QuietNucleus { from_gyr: f64, to_gyr: f64 },
}

impl Edit {
    /// The earliest time this edit can change anything (Gyr).
    pub fn from_gyr(&self, halo: &Halo) -> f64 {
        match self {
            Edit::Merger { t_gyr, .. } | Edit::Starburst { t_gyr, .. } => *t_gyr,
            Edit::RemoveMerger { index } => {
                halo.mergers.get(*index).map_or(f64::INFINITY, |m| m.t_gyr)
            }
            Edit::QuietNucleus { from_gyr, .. } => *from_gyr,
        }
    }
}

/// Check a list of edits against a halo: ratios in (0, 1], fractions in [0, 1],
/// windows the right way round, merger indices that exist.
pub fn check_edits(halo: &Halo, edits: &[Edit]) -> Result<(), String> {
    for (i, e) in edits.iter().enumerate() {
        let bad = |why: &str| Err(format!("edit {i}: {why}"));
        match e {
            Edit::Merger { t_gyr, ratio } => {
                if !(*ratio > 0.0 && *ratio <= 1.0) || !t_gyr.is_finite() {
                    return bad("a merger needs a finite time and a ratio in (0, 1]");
                }
            }
            Edit::RemoveMerger { index } => {
                if *index >= halo.mergers.len() {
                    return bad("no such merger in this halo");
                }
            }
            Edit::Starburst {
                t_gyr,
                gas_fraction,
            } => {
                if !(0.0..=1.0).contains(gas_fraction) || !t_gyr.is_finite() {
                    return bad("a starburst needs a finite time and a gas fraction in [0, 1]");
                }
            }
            Edit::QuietNucleus { from_gyr, to_gyr } => {
                if from_gyr >= to_gyr || !from_gyr.is_finite() {
                    return bad("a quiet window must end after it starts");
                }
            }
        }
    }
    Ok(())
}

/// Evolve one galaxy in its halo.
pub fn evolve(c: &Cosmology, p: &GalaxyParams, halo: &Halo) -> Galaxy {
    evolve_with(c, p, halo, &[])
}

/// The merger times and ratios a galaxy evolves with: the halo's own, less any
/// removed, plus any inked, in time order.
pub fn mergers_with(halo: &Halo, edits: &[Edit]) -> Vec<(f64, f64)> {
    let removed = |i: usize| {
        edits
            .iter()
            .any(|e| matches!(e, Edit::RemoveMerger { index } if *index == i))
    };
    let mut mergers: Vec<(f64, f64)> = halo
        .mergers
        .iter()
        .enumerate()
        .filter(|(i, _)| !removed(*i))
        .map(|(_, mg)| (mg.t_gyr, mg.ratio))
        .collect();
    for e in edits {
        if let Edit::Merger { t_gyr, ratio } = e {
            mergers.push((*t_gyr, *ratio));
        }
    }
    mergers.sort_by(|a, b| a.0.total_cmp(&b.0));
    mergers
}

/// Evolve one galaxy in its halo with authored edits (call `check_edits` first).
pub fn evolve_with(c: &Cosmology, p: &GalaxyParams, halo: &Halo, edits: &[Edit]) -> Galaxy {
    evolve_feeding(c, p, halo, edits, None)
}

/// As `evolve_with`; with a feed (GH3), the tree's arrivals replace G3's
/// merger and smooth ex-situ stand-ins, and inked mergers keep G3's rule.
pub fn evolve_feeding(
    c: &Cosmology,
    p: &GalaxyParams,
    halo: &Halo,
    edits: &[Edit],
    feed: Option<(&crate::feed::ResponseParams, &[crate::feed::Arrival])>,
) -> Galaxy {
    let table = time_table(c, p.z_start);
    let t0 = table[0].0;
    let now = c.p.now_gyr;
    let dt = p.step_myr / 1000.0;
    let n = m::floor((now - t0) / dt) as u32;
    let fb = c.p.omega_b / c.p.omega_m;
    let (mut gas, mut stars, mut bulge, mut metals, mut bh) =
        (0.0_f64, 0.0_f64, 0.0_f64, 0.0_f64, p.seed_black_hole);
    let (mut ejected, mut ejected_metals) = (0.0_f64, 0.0_f64);
    let (mut hot_gas, mut hot_metals) = (0.0_f64, 0.0_f64);
    let mut supplied = 0.0_f64;
    let mut history = vec![];
    let mut agn = vec![];
    // The halo's own supply in step k: times, redshift, halo mass and
    // growth, virial radius and speed, and the share of new baryons that
    // can fall in.
    let supply = |k: u32| {
        let t = t0 + dt * f64::from(k);
        let a = a_of_t(&table, t);
        let z = 1.0 / a - 1.0;
        let a1 = a_of_t(&table, t + dt);
        let mh = halo.mass_at(z);
        let dmh = (halo.mass_at(1.0 / a1 - 1.0) - mh).max(0.0);
        let (r_vir, v_c) = p.virial(c, mh, a);
        let z1 = 1.0 / a1 - 1.0;
        // The baryons the halo may hold by the step's end (reionisation).
        let held = fb * p.baryon_share(c, halo.mass_at(z1), z1) * halo.mass_at(z1);
        (t, a, z, a1, mh, dmh, r_vir, v_c, held)
    };
    // The rings: fixed in kiloparsecs at today's disc scale length (the
    // same number the last state carries), stepped every `every` steps.
    let every = p.rings.every.max(1);
    let ring_dt = dt * f64::from(every);
    let rd_now = {
        let a_n = a_of_t(&table, t0 + dt * f64::from(n.max(1) - 1) + dt);
        let (r_vir, _) = p.virial(c, halo.mass_at(1.0 / a_n - 1.0), a_n);
        halo.spin / m::sqrt(2.0) * r_vir
    };
    let geo = crate::rings::Geometry::new(&p.rings, rd_now);
    let mut rings = crate::rings::DiscGas::new(&geo, &p.rings, ring_dt);
    let mut disc_steps = Vec::with_capacity((n / every) as usize);
    // Gas landed since the last ring step and its metals, and the factor
    // bursts have taken off the rings' gas since.
    let (mut pot, mut pot_metals, mut ring_scale) = (0.0_f64, 0.0_f64, 1.0_f64);
    let mut sfr_gyr = 0.0_f64;
    // Baryons the stand-in mergers brought that the supply still owes.
    let mut owed = 0.0_f64;
    let mergers = if feed.is_some() {
        let mut inked: Vec<(f64, f64)> = edits
            .iter()
            .filter_map(|e| match e {
                Edit::Merger { t_gyr, ratio } => Some((*t_gyr, *ratio)),
                _ => None,
            })
            .collect();
        inked.sort_by(|a, b| a.0.total_cmp(&b.0));
        inked
    } else {
        mergers_with(halo, edits)
    };
    let mut feeding = feed.map(|(rp, arrivals)| crate::feed::Feeding {
        rp,
        arrivals,
        next: 0,
        out: Default::default(),
        halo_metals: 0.0,
        exsitu_metals: 0.0,
        by_member: Default::default(),
        owed: 0.0,
        next_infall: 0,
    });
    let mut next_merger = 0;
    let mut bursts: Vec<(f64, f64)> = edits
        .iter()
        .filter_map(|e| match e {
            Edit::Starburst {
                t_gyr,
                gas_fraction,
            } => Some((*t_gyr, *gas_fraction)),
            _ => None,
        })
        .collect();
    bursts.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut next_burst = 0;
    let quiet = |t: f64| {
        edits.iter().any(
            |e| matches!(e, Edit::QuietNucleus { from_gyr, to_gyr } if t >= *from_gyr && t < *to_gyr),
        )
    };
    let mut state = None;
    for k in 0..n {
        let (t, a, z, a1, mh, dmh, r_vir, v_c, held) = supply(k);
        let t_ret = p.reinc_gamma_gyr * 1.0e10 / mh.max(1.0);
        // Wind gas falls back into the hot halo.
        let back = ejected * (dt / t_ret).min(1.0);
        let back_metals = if ejected > 0.0 {
            ejected_metals * back / ejected
        } else {
            0.0
        };
        ejected -= back;
        ejected_metals -= back_metals;
        // New baryons: what the halo may hold less what has come in so far
        // (Henriques et al. 2015 S1: the infall restores the reionisation-
        // limited baryon share; never negative).
        let mut fresh = (held - supplied).max(0.0);
        supplied += fresh;
        if let Some(f) = feeding.as_mut() {
            fresh = f.pay(t + dt, fresh);
        } else {
            // The stand-in's arrivals came with their share of the halo's
            // growth, whose baryons the supply above already counts: they
            // are paid for out of it, as a tree's infall is (`Feeding::pay`).
            let paid = owed.min(fresh);
            owed -= paid;
            fresh -= paid;
        }
        hot_gas += fresh + back;
        hot_metals += back_metals;
        // The hot halo cools onto the disc; the black hole's jets (none
        // while the nucleus is quiet) stop some of it, and it swallows some.
        let z_hot = if hot_gas > 0.0 {
            hot_metals / hot_gas
        } else {
            0.0
        };
        let hole = if quiet(t) { 0.0 } else { bh };
        let flow = p.cooling.flow(mh, r_vir, v_c, hot_gas, z_hot, hole);
        let inflow = (flow.cooling * dt).min(hot_gas);
        let swallowed = (flow.accretion * dt).min(hot_gas - inflow);
        bh += swallowed;
        hot_gas -= inflow + swallowed;
        hot_metals = (hot_metals - (inflow + swallowed) * z_hot).max(0.0);
        pot += inflow;
        pot_metals += inflow * z_hot;
        gas += inflow;
        metals += inflow * z_hot;
        // How far the halo is a cold one: the share of a full baryon share
        // of hot gas that would sit inside its cooling radius.
        let cold = p
            .cooling
            .flow(mh, r_vir, v_c, fb * mh, z_hot, 0.0)
            .reach
            .min(1.0);
        if feeding.is_none() {
            let smooth = p.exsitu_fraction * p.exsitu_ratio * (1.0 - cold) * dmh;
            stars += smooth;
            bulge += smooth;
            owed += smooth;
            bh += p.exsitu_black_hole * smooth;
        }
        let (gas_before, metals_before) = (gas, metals);
        let mut fed_inflow = 0.0;
        if let Some(f) = feeding.as_mut() {
            let mut pools = crate::feed::Pools {
                gas: &mut gas,
                stars: &mut stars,
                bulge: &mut bulge,
                metals: &mut metals,
                bh: &mut bh,
                hot: &mut hot_gas,
                hot_metals: &mut hot_metals,
                inflow: &mut fed_inflow,
                agn: &mut agn,
            };
            f.step(t + dt, mh, v_c, p, &quiet, &mut pools);
        }
        // Major mergers in this step: bulge, burst, black hole.
        while next_merger < mergers.len() && mergers[next_merger].0 < t + dt {
            let (tm, ratio) = mergers[next_merger];
            next_merger += 1;
            if tm < t0 {
                continue;
            }
            let moved = (stars - bulge).max(0.0) * ratio;
            bulge += moved;
            // The incoming galaxy's own stars join the bulge (ex-situ growth). Below the
            // hot-halo mass M* ~ M_h^2, so it brings ratio^2 of the host's stars; in big
            // haloes the smooth ex-situ term already counts the satellites.
            let accreted = stars * m::pow(ratio, 2.0) * cold;
            if feeding.is_none() {
                owed += accreted;
            }
            stars += accreted;
            bulge += accreted;
            bh += p.exsitu_black_hole * accreted;
            // Only gas that loses its angular momentum bursts: a gas-rich disc
            // mostly survives (Hopkins et al. 2009, the burst scales as 1 - f_gas).
            let f_gas = gas / (gas + stars).max(1.0);
            let burst = (p.burst_fraction * ratio * (1.0 - f_gas) * gas).min(gas);
            let feed = p.quasar(ratio.min(1.0) * gas, v_c);
            // The burst's gas takes its metals with it into stars.
            if gas > 0.0 {
                metals -= metals * burst / gas;
            }
            gas -= burst;
            let born = (1.0 - p.return_fraction) * burst;
            stars += born;
            bulge += born;
            if !quiet(tm) {
                bh += feed;
                agn.push((tm, feed));
            }
        }
        // Authored starbursts in this step: disc stars, and the black hole feeds.
        while next_burst < bursts.len() && bursts[next_burst].0 < t + dt {
            let (tb, f) = bursts[next_burst];
            next_burst += 1;
            if tb < t0 {
                continue;
            }
            let burst = f * gas;
            let feed = p.quasar(burst, v_c);
            // The burst's gas takes its metals with it into stars.
            if gas > 0.0 {
                metals -= metals * burst / gas;
            }
            gas -= burst;
            stars += (1.0 - p.return_fraction) * burst;
            if !quiet(tb) {
                bh += feed;
                agn.push((tb, feed));
            }
        }
        // Disc instability, checked each ring step: a stellar disc heavier
        // than its halo can hold up, M_crit = V_max^2 R_d / G with R_d three
        // scale lengths (Efstathiou, Lake and Negroponte 1982 in the form of
        // Guo et al. 2011 and Henriques et al. 2015 S1.13; Croton et al.
        // 2016 section 9 likewise), sheds the excess into the bulge. V_max is
        // the dark halo's own NFW peak, as theirs is the subhalo's.
        let ring_now = (k + 1) % every == 0;
        let conc = if ring_now {
            p.concentration(c, halo, a)
        } else {
            10.0
        };
        let v_max = v_max(v_c, conc);
        if ring_now {
            if let Some(rd) = rings.scale_length(&geo) {
                let m_crit = v_max * v_max * p.instability_radii * rd / G_KPC;
                let disc = (stars - bulge).max(0.0);
                if disc > m_crit {
                    // The excess disc stars move to the bulge; the move then
                    // acts as a merger of that share of the disc: it bursts and
                    // feeds the black hole with the merger recipe (Croton et al.
                    // 2016, whose instability feeds the hole by the unstable share).
                    let moved = disc - m_crit;
                    bulge += moved;
                    let ratio = moved / (disc + gas);
                    let f_gas = gas / (gas + stars).max(1.0);
                    let burst = (p.burst_fraction * ratio * (1.0 - f_gas) * gas).min(gas);
                    let feed = p.quasar(ratio * gas, v_c);
                    if gas > 0.0 {
                        metals -= metals * burst / gas;
                    }
                    gas -= burst;
                    let born = (1.0 - p.return_fraction) * burst;
                    stars += born;
                    bulge += born;
                    if !quiet(t) && feed > 0.0 {
                        bh += feed;
                        agn.push((t + dt, feed));
                    }
                }
            }
        }
        bulge = bulge.min(stars);
        // Gas brought by mergers lands with the rest; what bursts took comes
        // off every ring and the landing gas alike, metals with it.
        let added = fed_inflow.max(gas - gas_before);
        let base = gas_before + added;
        let sc = if base > 0.0 { gas / base } else { 1.0 };
        if added > 0.0 || sc != 1.0 {
            let added_metals = if sc > 0.0 {
                (metals / sc - metals_before).max(0.0)
            } else {
                0.0
            };
            pot = (pot + added) * sc;
            pot_metals = (pot_metals + added_metals) * sc;
            ring_scale *= sc;
        }
        // A ring step: the only star formation.
        if (k + 1) % every == 0 {
            let step = crate::rings::DiscStep {
                scale: ring_scale,
                inflow: pot,
                inflow_metals: pot_metals,
                rd_kpc: halo.spin / m::sqrt(2.0) * r_vir,
                eta: p.eta(v_max),
                z,
            };
            let o = rings.step(&geo, p, &step, ring_dt);
            let formed: f64 = o.formed.iter().sum();
            // Reheated gas joins the hot halo (Henriques et al. 2015 S18);
            // the supernova energy left over lifts hot gas out of the halo
            // (S19 to S21).
            hot_gas += o.ejected;
            hot_metals += o.ejected_metals;
            let eps_halo =
                (p.eject_eff * (0.5 + m::pow(v_c.max(1.0) / p.eject_v, -p.eject_slope))).min(1.0);
            let energy = eps_halo * formed * p.v_sn * p.v_sn;
            let lift =
                ((energy - o.ejected * v_c * v_c) / (v_c * v_c).max(1.0)).clamp(0.0, hot_gas);
            if lift > 0.0 {
                let zh = hot_metals / hot_gas;
                hot_gas -= lift;
                hot_metals = (hot_metals - lift * zh).max(0.0);
                ejected += lift;
                ejected_metals += lift * zh;
            }
            stars += (1.0 - p.return_fraction) * formed;
            sfr_gyr = formed / ring_dt;
            gas = rings.gas_total();
            metals = rings.metals_total();
            (pot, pot_metals, ring_scale) = (0.0, 0.0, 1.0);
            disc_steps.push(step);
        }
        let quenched = stars > 0.0 && sfr_gyr / 1.0e9 < p.quenched_ssfr * stars;
        // The state is the galaxy at the END of the step, after this step's
        // mergers and bursts, so it carries the end's time, redshift and halo
        // (re-roll fault F3: it was stamped with the step's start, so an
        // event 8 Myr after a grid point showed in the state "before" it).
        let z1 = 1.0 / a1 - 1.0;
        let mh1 = halo.mass_at(z1);
        let (r_vir1, v_c1) = p.virial(c, mh1, a1);
        // The disc's scale length: measured off its stars (an exponential
        // disc's mass-weighted mean radius is twice its scale length), or,
        // before it has any, the length its gas lands with.
        let disc = rings
            .scale_length(&geo)
            .unwrap_or(halo.spin / m::sqrt(2.0) * r_vir1);
        let st = GalaxyState {
            t_gyr: t + dt,
            z: z1,
            halo: mh1,
            gas,
            stars,
            bulge,
            sfr: sfr_gyr / 1.0e9,
            z_gas: if gas > 0.0 { metals / gas } else { 0.0 },
            black_hole: bh,
            radio_accretion: swallowed / (dt * 1.0e9),
            quenched,
            v_c: v_c1,
            disc_kpc: disc,
            gas_kpc: rings.gas_scale_length(&geo).unwrap_or(0.0),
        };
        if k % p.history_every == 0 || k + 1 == n {
            history.push(st.clone());
        }
        state = Some(st);
    }
    let now_state = state.expect("at least one step");
    let disc_mass = (now_state.stars - now_state.bulge) + now_state.gas;
    // The rotation curve now (DM4), and its peak for the bar test.
    let structure = crate::structure::Structure::new(
        c,
        &p.structure,
        &|z| halo.mass_at(z),
        &now_state,
        1.0 / (1.0 + now_state.z),
    );
    let rotation = crate::structure::curve_table(&structure);
    let v_max = rotation.iter().map(|e| e.1).fold(0.0, f64::max);
    // Efstathiou, Lake and Negroponte 1982: v_max / sqrt(G M_d / R_d) below about 1.1 is bar-unstable.
    let enl = v_max / m::sqrt(G_KPC * disc_mass.max(1.0) / now_state.disc_kpc.max(1.0e-3));
    let barred = enl < p.bar_threshold && now_state.stars > 1.0e9;
    let morphology = classify(&now_state, barred);
    let frame_kpc = if edits.is_empty() {
        now_state.disc_kpc
    } else {
        evolve_feeding(c, p, halo, &[], feed).frame_kpc
    };
    Galaxy {
        halo: halo.address.clone(),
        history,
        now: now_state,
        morphology,
        barred,
        active_nuclei: agn,
        disc: disc_steps,
        ring_step_gyr: ring_dt,
        ring_rd_kpc: rd_now,
        frame_kpc,
        step_gyr: dt,
        t_start_gyr: t0,
        rotation,
        assembled: feeding.map(crate::feed::Feeding::finish),
        ejected_now: ejected,
    }
}

/// Morphology as a rule over the numbers (pack-adjustable later).
impl Galaxy {
    /// The galaxy's frame length, kpc: its measured disc scale today, as
    /// it is with no authored edits. Places in the disc (the Sun's 8.2 kpc
    /// in Milky Way units, the spread of migration) are read in it, so an
    /// edit, which changes the measured disc after it, moves nothing before
    /// it (G6 locality): the edit changes the galaxy, not the map.
    pub fn frame_kpc(&self) -> f64 {
        if self.frame_kpc > 0.0 {
            self.frame_kpc
        } else {
            self.now.disc_kpc
        }
    }
}

pub fn classify(s: &GalaxyState, barred: bool) -> Morphology {
    let bt = if s.stars > 0.0 {
        s.bulge / s.stars
    } else {
        0.0
    };
    let ssfr = if s.stars > 0.0 { s.sfr / s.stars } else { 0.0 };
    if s.stars < 1.0e9 {
        if ssfr > 1.0e-10 {
            Morphology::Irregular
        } else {
            Morphology::Dwarf
        }
    } else if bt > 0.7 {
        Morphology::Elliptical
    } else if ssfr < 1.0e-11 {
        Morphology::Lenticular
    } else if barred {
        Morphology::Barred
    } else {
        Morphology::Disc
    }
}

/// Write the galaxy's active-nucleus episodes to the chronicle as dated
/// `galaxy.active_nucleus` events on the halo, in time order.
pub fn record(
    ch: &mut sse_chronicle::Chronicle,
    g: &Galaxy,
) -> Result<Vec<sse_core::ContentHash>, String> {
    use sse_chronicle::{Event, EventBody, Evidence, Payload, Publisher, UniverseTime};
    use sse_core::cbor::Value;
    let mut eps = g.active_nuclei.clone();
    eps.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut ids = vec![];
    for (t, gained) in eps {
        let at = UniverseTime::seconds(m::round(t * 1.0e9 * YEAR_S) as i64);
        let mut data = std::collections::BTreeMap::new();
        data.insert("black_hole_gain".into(), Value::Float(gained));
        data.insert(
            "why".into(),
            Value::Text(format!(
                "a major merger at {t:.2} Gyr drives gas to the centre; the black hole gains {gained:.1e} solar masses and shines as an active nucleus"
            )),
        );
        let e = Event::new(EventBody {
            kind: "galaxy.active_nucleus".into(),
            subject: vec![g.halo.parse().map_err(|e| format!("{e:?}"))?],
            occurred_at: at,
            activated_at: at,
            recognised_at: ch.next_stamp(),
            causes: vec![],
            payload: Payload {
                data: Some(Value::Map(data)),
                ..Default::default()
            },
            evidence: Evidence::Derived,
            publisher: Publisher::new("sse.base-cosmos", "galaxy", "1"),
        })
        .map_err(|e| format!("{e:?}"))?;
        ids.push(ch.append(e).map_err(|e| format!("{e:?}"))?);
    }
    Ok(ids)
}
