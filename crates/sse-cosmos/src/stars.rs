//! S: stars, identity and time (galaxy design section 8, stage G5).
//!
//! Space is cut into cubic cells (default 10 pc) in the galaxy's frame and
//! time into frames (default 1 Myr). The rule of section 8.3:
//! - **fill**: the unresolved systems of a cell in a frame are drawn from the
//!   G4 envelope at the cell's centre and the frame's start, keyed by (cell,
//!   frame): a Poisson count, then per system its birth time (from the ring's
//!   own star formation history), initial mass (Kroupa IMF), companions
//!   (the one starting table, `crate::pairs`), abundances (the gas at
//!   birth plus scatter), birth cluster mass, a place in the cell and an
//!   epicyclic orbit through it (dispersions rising with age);
//! - **pins**: a promoted system is permanent. Its orbit and life are closed
//!   form, so it is the same system at any time asked in any order. Pins in a
//!   cell claim their share of the frame's count first: a pin promoted from
//!   this cell and frame keeps its own slot, a pin that has drifted in
//!   replaces the last fill system, so nothing is counted twice;
//! - **promotion** is `promote(fill system)`: the same record, now a pin.
//!
//! Stellar evolution here is analytic (main-sequence power laws, a short
//! giant phase, remnants from the one remnant rule, `crate::death`); pack tables from published tracks replace it behind the same
//! `state_at`.

use crate::envelope::{GalaxyEnvelope, GreenParams, Place};
use crate::layers::{laplace_share, weigh_births, ByAge};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, Draws, Seed, Stream};
use std::sync::Arc;

/// Settings (`provides.other.cosmology.stars`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct StarParams {
    pub cell_pc: f64,
    pub frame_myr: f64,
    /// Kroupa 2001: dN/dM ~ M^-alpha between the edges (solar masses).
    pub imf_edges: Vec<f64>,
    pub imf_alphas: Vec<f64>,
    /// Main-sequence lifetime = sun_life_gyr x M^-lifetime_slope.
    pub sun_life_gyr: f64,
    pub lifetime_slope: f64,
    /// Giant phase length as a share of the main-sequence life.
    pub giant_share: f64,
    /// Giant luminosity = giant_l_factor x the main-sequence luminosity +
    /// giant_l_floor_lsun, at giant_teff_k (fudge F-S11). The floor is the
    /// red clump, where a low-mass giant spends most of its giant life:
    /// about 50 L☉ at 4,500 to 4,800 K (Girardi 2016,
    /// doi:10.1146/annurev-astro-081915-023354). A massive star leaves the
    /// main sequence about twice as bright as it began (Hurley, Pols and
    /// Tout 2000, doi:10.1046/j.1365-8711.2000.03426.x) and crosses to a
    /// supergiant at about that luminosity.
    pub giant_l_factor: f64,
    pub giant_l_floor_lsun: f64,
    pub giant_teff_k: f64,
    /// Hurley, Pols and Tout 2000's fits reach 100 M☉; above it the
    /// main-sequence luminosity grows as M^mlr_top_slope, which meets the
    /// Geneva tracks (Ekström et al. 2012, doi:10.1051/0004-6361/201117751:
    /// log L about 6.2 at 120 M☉).
    pub mlr_top_msun: f64,
    pub mlr_top_slope: f64,
    /// No cool supergiant is brighter than the Humphreys-Davidson limit,
    /// log L about 5.8 (Humphreys and Davidson 1979, doi:10.1086/157301):
    /// a star whose giant phase would pass it stays hot instead.
    pub cool_limit_lsun: f64,
    /// Companions: how many, at what periods, mass ratios and
    /// eccentricities, by primary mass. The one starting table formation
    /// reads too (`crate::pairs`).
    pub pairs: crate::pairs::PairStarts,
    pub feh_scatter: f64,
    /// Velocity dispersions at 10 Gyr (km/s) and their growth exponent with age.
    pub sigma_r_10: f64,
    pub sigma_z_10: f64,
    pub sigma_floor: f64,
    pub sigma_exponent: f64,
    /// Midplane density for vertical oscillation, solar masses per pc^3.
    pub midplane_density: f64,
    /// Birth cluster mass function ~ M^-2 between these (solar masses).
    pub cluster_min: f64,
    pub cluster_max: f64,
    /// Cells co-rotate with the galaxy at this angular speed (km/s/kpc), so
    /// nearby stars drift through them slowly. This is a frame convention,
    /// not a measured speed: the grid's turn fixes where every cell is at
    /// every time, so it stays at its first value (220 km/s at 8.2 kpc)
    /// whatever the galaxy's rotation curve says (DM4 log).
    pub cell_rotation_kms_kpc: f64,
    /// Version of the fill's draw keys. Raising it redraws every unpinned
    /// system (a change to the fill rules does the same); pins are read
    /// from the record and never move (night sky design, Y7a).
    #[serde(skip_serializing_if = "is_first_key")]
    pub key_version: u32,
    /// Y1, the count tree (`key_version` 2): luminosity class edges, L☉
    /// (`key_version` 3: half a magnitude apart, `half_magnitude_edges`);
    /// levels from a root block to a cell (6: 640 pc blocks of 10 pc cells);
    /// and the keyed attempts a leaf draw makes to find a star of its class.
    pub class_edges_lsun: Vec<f64>,
    pub tree_depth: u32,
    pub class_attempts: u64,
}

fn is_first_key(v: &u32) -> bool {
    *v == 1
}

/// Luminosity edges half a magnitude apart (a factor of 10^0.2), from `lo`
/// up to below `hi`, L☉; each decade's first edge is the decade itself, so
/// 1, 10, 1,000 L☉ are edges exactly.
///
/// Half a magnitude is the width that makes a sky walk cheap (one render
/// engine design, section 6, "The sky star read"): a class is walked out to
/// where its brightest member reaches the limit, and with classes this
/// narrow the volume walked for stars too faint to show is at most about
/// twice the volume that holds the shown ones (10^(0.2 x 1.5)), against
/// about 25 times with the old classes a factor of three to ten wide.
pub fn half_magnitude_edges(lo: f64, hi: f64) -> Vec<f64> {
    // 10^(k/5) for k = 0..5, written out so the decades stay exact.
    const STEPS: [f64; 5] = [
        1.0,
        1.584_893_192_461_113_5,
        2.511_886_431_509_58,
        3.981_071_705_534_972_5,
        6.309_573_444_801_933,
    ];
    let mut out = vec![];
    let mut decade = lo;
    while decade < hi {
        for f in STEPS {
            let e = decade * f;
            if e < hi {
                out.push(e);
            }
        }
        decade *= 10.0;
    }
    out
}

impl Default for StarParams {
    fn default() -> Self {
        StarParams {
            cell_pc: 10.0,
            frame_myr: 0.1,
            imf_edges: vec![0.08, 0.5, 150.0],
            imf_alphas: vec![1.3, 2.3],
            sun_life_gyr: 10.0,
            lifetime_slope: 2.5,
            giant_share: 0.1,
            giant_l_factor: 2.0,
            giant_l_floor_lsun: 50.0,
            giant_teff_k: 4500.0,
            mlr_top_msun: 100.0,
            mlr_top_slope: 1.5,
            cool_limit_lsun: 6.3e5,
            pairs: crate::pairs::PairStarts::default(),
            feh_scatter: 0.1,
            sigma_r_10: 40.0,
            sigma_z_10: 25.0,
            sigma_floor: 5.0,
            sigma_exponent: 0.35,
            midplane_density: 0.1,
            cluster_min: 50.0,
            cluster_max: 1.0e5,
            cell_rotation_kms_kpc: 26.83,
            key_version: 3,
            class_edges_lsun: half_magnitude_edges(0.1, 1.0e6),
            tree_depth: 6,
            class_attempts: 65536,
        }
    }
}

/// A closed-form epicyclic orbit (flat rotation curve, harmonic vertical
/// oscillation), times in Myr of universe time.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Orbit {
    pub r_guide_pc: f64,
    pub amp_r_pc: f64,
    pub amp_z_pc: f64,
    pub phase_r: f64,
    pub phase_z: f64,
    pub phi0: f64,
    pub t0_myr: f64,
    /// Angular frequencies, per Myr.
    pub omega: f64,
    pub kappa: f64,
    pub nu: f64,
    /// What has pushed the star off this orbit, and the path that gave it
    /// (`crate::pushed`). Worked out from what pushes, never stored.
    #[serde(skip)]
    pub pushed: Option<std::sync::Arc<crate::pushed::Pushed>>,
}

impl Orbit {
    /// A path from its lengths (guide, sway, bob), its phases and its rates
    /// (round, in and out, up and down), as they are at `t`.
    pub(crate) fn of_parts(t: f64, long: [f64; 3], phase: [f64; 2], rate: [f64; 3]) -> Orbit {
        Orbit {
            r_guide_pc: long[0],
            amp_r_pc: long[1],
            amp_z_pc: long[2],
            phase_r: phase[0],
            phase_z: phase[1],
            phi0: 0.0,
            t0_myr: t,
            omega: rate[0],
            kappa: rate[1],
            nu: rate[2],
            pushed: None,
        }
    }
    /// This orbit with dated pushes on it, in place of any it had.
    pub fn with_pushes(mut self, pushes: &[crate::pushed::Push]) -> Result<Self, String> {
        self.pushed = crate::pushed::Pushed::new(&self, pushes)?;
        Ok(self)
    }
    /// The undisturbed orbit's galactocentric (R pc, phi rad, z pc) at
    /// universe time t (Myr).
    pub(crate) fn free_at(&self, t: f64) -> (f64, f64, f64) {
        let dt = t - self.t0_myr;
        let pr = self.kappa * dt + self.phase_r;
        let r = self.r_guide_pc + self.amp_r_pc * m::cos(pr);
        let phi = self.phi0 + self.omega * dt
            - 2.0 * self.omega / self.kappa * self.amp_r_pc / self.r_guide_pc * m::sin(pr);
        let z = self.amp_z_pc * m::cos(self.nu * dt + self.phase_z);
        (r, phi, z)
    }
    /// Where the star is at universe time t (Myr), pushes and all (pc).
    pub fn xyz(&self, t: f64) -> [f64; 3] {
        match &self.pushed {
            None => self.free_xyz(t),
            Some(p) => p.place(self, t),
        }
    }
    /// How it moves at universe time t (Myr), pushes and all (pc per Myr).
    pub fn velocity(&self, t: f64) -> [f64; 3] {
        match &self.pushed {
            None => self.free_velocity(t),
            Some(p) => p.moving(self, t),
        }
    }
    /// Where the star would be at universe time t (Myr) with nothing pushing it (pc).
    pub fn free_xyz(&self, t: f64) -> [f64; 3] {
        let (r, phi, z) = self.free_at(t);
        [r * m::cos(phi), r * m::sin(phi), z]
    }
    /// Galactocentric Cartesian velocity (pc per Myr) at universe time t
    /// (Myr), undisturbed: the time derivative of `free_xyz`, in closed form, so a star's
    /// motion is its own orbit's and never a difference of two reads.
    pub fn free_velocity(&self, t: f64) -> [f64; 3] {
        let dt = t - self.t0_myr;
        let pr = self.kappa * dt + self.phase_r;
        let (r, phi, _) = self.free_at(t);
        let dr = -self.amp_r_pc * self.kappa * m::sin(pr);
        let dphi = self.omega - 2.0 * self.omega * self.amp_r_pc / self.r_guide_pc * m::cos(pr);
        let dz = -self.amp_z_pc * self.nu * m::sin(self.nu * dt + self.phase_z);
        let (c, s) = (m::cos(phi), m::sin(phi));
        [dr * c - r * s * dphi, dr * s + r * c * dphi, dz]
    }
}

#[cfg(test)]
mod orbit_velocity_tests {
    use super::Orbit;

    #[test]
    fn the_velocity_is_the_orbits_own_rate_of_change() {
        let o = Orbit {
            r_guide_pc: 8_100.0,
            amp_r_pc: 420.0,
            amp_z_pc: 160.0,
            phase_r: 1.1,
            phase_z: -0.4,
            phi0: 0.3,
            t0_myr: 9_000.0,
            omega: 0.0285,
            kappa: 0.0381,
            nu: 0.072,
            pushed: None,
        };
        for t in [9_000.0, 11_234.5, 13_800.0] {
            let v = o.velocity(t);
            let h = 1.0e-4;
            let (a, b) = (o.xyz(t - h), o.xyz(t + h));
            for i in 0..3 {
                let fd = (b[i] - a[i]) / (2.0 * h);
                // Absolute, pc per Myr: a disc star moves about 230.
                assert!((v[i] - fd).abs() < 1.0e-4, "{t} {i}: {} vs {fd}", v[i]);
            }
        }
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Companion {
    pub mass_msun: f64,
    /// Around everything inside it (a triple's outer star round the pair).
    pub a_au: f64,
    #[serde(default)]
    pub e: f64,
}

/// One system: a fill draw or a pin (same record).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StarSystem {
    pub address: Address,
    /// Cell key and frame it was drawn in, and its slot there.
    pub cell: [i64; 3],
    pub frame: i64,
    pub slot: u64,
    pub birth_gyr: f64,
    pub mass_msun: f64,
    pub companions: Vec<Companion>,
    pub feh: f64,
    pub alpha_fe: f64,
    pub c_o: f64,
    pub r_fe: f64,
    pub k40_fe: f64,
    pub cluster_mass_msun: f64,
    pub orbit: Orbit,
    pub pinned: bool,
    /// GH4: a star of the stellar halo, born in a galaxy this one tore apart.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub born_in: Option<BornIn>,
    /// What something draws from the star while it lives, worked out from the
    /// record and laid on where a star is read. Never stored.
    #[serde(skip)]
    pub drawn: Option<Arc<Vec<DrawnAt>>>,
    /// What stands between its stars and a distant eye, laid on like `drawn`.
    /// Never stored, and never read by anything near the star: `Stars::at` is
    /// the star itself, `Stars::from_afar` what is seen of it.
    #[serde(skip)]
    pub afar: Option<Arc<Vec<Afar>>>,
}

/// How one star of a system looks from other systems.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Afar {
    /// 0 its own star, 1 the first of `companions`, and so on.
    pub star: usize,
    /// What stands round it, nearest first.
    pub veils: Vec<Veil>,
    /// Its look as somebody set it, whole or in part, over what is worked out.
    pub said_lsun: Option<f64>,
    pub said_k: Option<f64>,
}

/// A structure all round a star: some light goes no further, some comes back
/// out as its own heat.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Veil {
    /// Share of the light reaching it that it keeps.
    pub takes: f64,
    /// Heat it lets out, over the light reaching it.
    pub glows: f64,
    /// How warm it runs, K, with `at_lsun` reaching it.
    pub glow_k: f64,
    pub at_lsun: f64,
}

/// One light of a system: how much, and how hot what gives it is.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Shine {
    pub lsun: f64,
    pub teff_k: f64,
}

impl Afar {
    /// What is seen of one star's light, the brightest first.
    // plumbing: shares of the light from the structure's own flow; the same
    // surface giving out more runs hotter as the fourth root (sigma T^4).
    fn seen(&self, own: Shine) -> Vec<Shine> {
        let mut out = vec![own];
        for v in &self.veils {
            let reaches: f64 = out.iter().map(|x| x.lsun).sum();
            for x in &mut out {
                x.lsun *= 1.0 - v.takes;
            }
            let hotter = m::pow(reaches / v.at_lsun, 0.25);
            out.push(Shine {
                lsun: reaches * v.glows,
                teff_k: v.glow_k * hotter,
            });
        }
        out.retain(|x| x.lsun > 0.0 && x.teff_k > 0.0);
        out.order_by(|a, b| b.lsun.total_cmp(&a.lsun));
        if self.said_lsun.is_none() && self.said_k.is_none() {
            return out;
        }
        let whole = one_light(&out);
        vec![Shine {
            lsun: self.said_lsun.unwrap_or(whole.lsun),
            teff_k: self.said_k.unwrap_or(whole.teff_k),
        }]
    }
}

impl Afar {
    /// The same as one light.
    pub fn look(&self, own: Shine) -> Shine {
        one_light(&self.seen(own))
    }
}

/// Several lights as one figure each: all the light there is, and how hot
/// what gives most of it is.
fn one_light(of: &[Shine]) -> Shine {
    let most = of.iter().max_by(|a, b| a.lsun.total_cmp(&b.lsun));
    Shine {
        lsun: of.iter().map(|x| x.lsun).sum(),
        teff_k: most.map_or(0.0, |x| x.teff_k),
    }
}

/// A star something draws gas from, at one date.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct DrawnAt {
    /// Seconds on the galaxy's own line.
    pub at_s: i64,
    pub mass_msun: f64,
    /// Its age on the line of a star of that mass, less its age from birth, seconds.
    pub older_s: f64,
}

impl StarSystem {
    /// Its mass at a date (seconds on the galaxy's own line), and how much
    /// older than its age from birth a star of that mass is read; None where
    /// nothing has drawn on it by then.
    // plumbing: a straight line between two kept rows.
    fn drawn_to(&self, at: i64) -> Option<(f64, f64)> {
        let r = self.drawn.as_ref().filter(|r| r.len() > 1)?;
        if at <= r[0].at_s {
            return None;
        }
        let i = r.partition_point(|x| x.at_s <= at).clamp(1, r.len() - 1);
        let (a, b) = (r[i - 1], r[i]);
        let into = at.saturating_sub(a.at_s) as f64;
        let long = b.at_s.saturating_sub(a.at_s).max(1) as f64;
        let u = (into / long).min(1.0);
        Some((
            a.mass_msun + (b.mass_msun - a.mass_msun) * u,
            a.older_s + (b.older_s - a.older_s) * u,
        ))
    }
}

fn afar_of(s: &StarSystem, star: usize) -> Option<&Afar> {
    s.afar.as_ref()?.iter().find(|a| a.star == star)
}

/// Where a halo star was born (GH4): the galaxy it came from, and what is
/// left of that galaxy here.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BornIn {
    /// The progenitor's address in the assembly tree.
    pub galaxy: String,
    pub fell_gyr: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub torn_gyr: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub merged_gyr: Option<f64>,
    /// Its stars' total in the host now, M☉.
    pub galaxy_stars_msun: f64,
    /// `stream`, `shell` or `mixed remains` where the star is.
    pub remains: String,
    /// The card's line: "born in a dwarf galaxy that fell in 9.6 Gyr ago
    /// and was torn apart 7.2 Gyr ago".
    pub says: String,
}

/// What a star is at a time.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StarState {
    /// `unborn`, `main sequence`, `giant`, `white dwarf`, `neutron star`, `black hole`.
    pub phase: String,
    pub mass_msun: f64,
    pub luminosity_lsun: f64,
    pub teff_k: f64,
    pub age_gyr: f64,
}

/// Everything about a system at a time: where it is and what its star is.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SystemAt {
    pub xyz_pc: [f64; 3],
    pub state: StarState,
}

pub struct Stars<'a> {
    pub env: &'a GalaxyEnvelope<'a>,
    pub green: GreenParams,
    pub params: StarParams,
    pub seed: Seed,
    pub galaxy: Address,
}

const KMS_PC_MYR: f64 = 1e3 * 1e6 * sse_core::sheet::YR_JULIAN / sse_core::sheet::PC;
const G_PC3: f64 = sse_core::sheet::GM_SUN
    * (1e6 * sse_core::sheet::YR_JULIAN)
    * (1e6 * sse_core::sheet::YR_JULIAN)
    / (sse_core::sheet::PC * sse_core::sheet::PC * sse_core::sheet::PC);

/// Share of a cumulative history's births by `t` (the one rule: the count
/// tree, the glow mix and the draws all read it).
pub(crate) fn birth_share(cdf: &[(f64, f64)], acc: f64, t: f64) -> f64 {
    if acc <= 0.0 {
        return 0.0;
    }
    // The first step whose end is at or past t (times rise, so a halving
    // search finds the same step a scan would).
    let k = cdf
        .get(1..)
        .map_or(0, |rest| rest.partition_point(|e| e.0 < t));
    let v = match cdf.get(k..k + 2) {
        None => acc,
        Some(w) if t <= w[0].0 => w[0].1,
        Some(w) => {
            let f = (t - w[0].0) / (w[1].0 - w[0].0).max(1e-300);
            w[0].1 + f * (w[1].1 - w[0].1)
        }
    };
    (v / acc).clamp(0.0, 1.0)
}

/// A birth time from the cumulative star formation and a unit draw.
pub(crate) fn birth_from(cdf: &[(f64, f64)], acc: f64, u: f64, t_now_gyr: f64) -> f64 {
    let target = u * acc;
    // The first step whose end has `target` births (the sums never fall, so
    // a halving search finds the same step a scan would).
    let k = cdf
        .get(1..)
        .map_or(0, |rest| rest.partition_point(|e| e.1 < target));
    cdf.get(k..k + 2).map_or(t_now_gyr, |w| {
        let f = if w[1].1 > w[0].1 {
            (target - w[0].1) / (w[1].1 - w[0].1)
        } else {
            0.0
        };
        w[0].0 + f * (w[1].0 - w[0].0)
    })
}

pub fn imf_quantile(p: &StarParams, u: f64) -> f64 {
    // Piecewise power law by number.
    let e = &p.imf_edges;
    let a = &p.imf_alphas;
    let seg = |k: usize| {
        let (lo, hi, al) = (e[k], e[k + 1], a[k]);
        // Continuity: scale each piece to join the last.
        let mut c = 1.0;
        for j in 0..k {
            c *= m::pow(e[j + 1], a[j + 1] - a[j]);
        }
        let int = |x: f64| c * m::pow(x, 1.0 - al) / (1.0 - al);
        (int(hi) - int(lo), lo, al, c)
    };
    let pieces: Vec<(f64, f64, f64, f64)> = (0..a.len()).map(seg).collect();
    let total: f64 = pieces.iter().map(|x| x.0).sum();
    let mut target = u * total;
    for (w, lo, al, c) in &pieces {
        if target <= *w {
            let base = m::pow(*lo, 1.0 - al);
            return m::pow(base + target * (1.0 - al) / c, 1.0 / (1.0 - al));
        }
        target -= w;
    }
    *e.last().unwrap()
}

/// The main sequence of one composition as a table, worked once and read by
/// the cosmos for every star it draws ("save the middle work"): log L and
/// log R of Hurley, Pols and Tout 2000 (`sse.star.ms_luminosity`'s code
/// block) on a grid of log mass (0.07 to 100 suns) and share of the main
/// sequence, read bilinearly. The fits themselves are a few hundred sums a
/// star; the table is two exponentials. Its grid is fine enough that a star's
/// light moves by under 1 percent away from the hook of the heaviest stars.
struct MsTable {
    l: Vec<f64>,
    r: Vec<f64>,
}

const MS_LO: f64 = 0.07;
const MS_HI: f64 = 100.0;
const MS_NM: usize = 64;
const MS_NS: usize = 32;

impl MsTable {
    // plumbing: tabulating the code block's answers on a grid, and reading the grid
    fn new(fits: &sse_atoms::hurley::Fits) -> Self {
        let (lo, hi) = (m::ln(MS_LO), m::ln(MS_HI));
        let mut l = Vec::with_capacity(MS_NM * MS_NS);
        let mut r = Vec::with_capacity(MS_NM * MS_NS);
        for i in 0..MS_NM {
            let mass = m::exp(lo + (hi - lo) * i as f64 / (MS_NM - 1) as f64);
            let tm = fits.t_ms(mass);
            for j in 0..MS_NS {
                let share = (j as f64 / (MS_NS - 1) as f64).min(1.0 - 1e-9);
                let (lj, rj, _) = sse_atoms::star::main_sequence_with(fits, mass, share * tm)
                    .unwrap_or_else(|| (fits.l_zams(mass), fits.r_zams(mass), 0.0));
                l.push(m::ln(lj));
                r.push(m::ln(rj));
            }
        }
        MsTable { l, r }
    }

    // plumbing: bilinear reading of the table above
    fn at(&self, mass: f64, share: f64) -> (f64, f64) {
        let (lo, hi) = (m::ln(MS_LO), m::ln(MS_HI));
        let x = ((m::ln(mass.clamp(MS_LO, MS_HI)) - lo) / (hi - lo) * (MS_NM - 1) as f64)
            .clamp(0.0, (MS_NM - 1) as f64);
        let y = (share.clamp(0.0, 1.0) * (MS_NS - 1) as f64).clamp(0.0, (MS_NS - 1) as f64);
        let (i, j) = ((x as usize).min(MS_NM - 2), (y as usize).min(MS_NS - 2));
        let (fx, fy) = (x - i as f64, y - j as f64);
        let read = |v: &[f64]| {
            let k = i * MS_NS + j;
            let a = v[k] + (v[k + 1] - v[k]) * fy;
            let b = v[k + MS_NS] + (v[k + MS_NS + 1] - v[k + MS_NS]) * fy;
            m::exp(a + (b - a) * fx)
        };
        (read(&self.l), read(&self.r))
    }
}

/// The table for [Fe/H] `feh`, read at the nearest 0.1 dex from -3 to +1
/// (41 compositions, each worked the first time a star asks for it and kept
/// for the session; about 32 KB each).
// plumbing: a cache of tables by composition ([Fe/H] to a metal share is a unit change)
fn ms_table(feh: f64) -> std::rc::Rc<MsTable> {
    use std::cell::RefCell;
    use std::rc::Rc;
    const STEPS: usize = 41;
    thread_local! {
        static KEPT: RefCell<Vec<Option<Rc<MsTable>>>> = RefCell::new(vec![None; STEPS]);
    }
    let i = m::round((feh.clamp(-3.0, 1.0) + 3.0) * 10.0) as usize;
    let i = i.min(STEPS - 1);
    KEPT.with(|k| {
        let mut k = k.borrow_mut();
        if let Some(t) = &k[i] {
            return t.clone();
        }
        let step = i as f64 / 10.0 - 3.0;
        let z = sse_atoms::hurley::Z_SUN * m::pow(10.0, step);
        let t = Rc::new(MsTable::new(&sse_atoms::hurley::Fits::new(z)));
        k[i] = Some(t.clone());
        t
    })
}

impl StarParams {
    pub fn lifetime_gyr(&self, mass: f64) -> f64 {
        (self.sun_life_gyr * m::pow(mass, -self.lifetime_slope)).max(0.003)
    }
    /// The primary's state at an age, at solar metallicity (the class
    /// draws pick a mass before its metals; a dead star's luminosity barely
    /// depends on them).
    pub fn state(&self, mass: f64, age_gyr: f64) -> StarState {
        self.state_at_feh(mass, age_gyr, 0.0)
    }
    /// The primary's state at an age and [Fe/H] (analytic stand-in for pack tracks).
    pub fn state_at_feh(&self, mass: f64, age_gyr: f64, feh: f64) -> StarState {
        let life = self.lifetime_gyr(mass);
        // BE6d: brightness and size on the main sequence by Hurley, Pols and
        // Tout 2000 (the one law everywhere), at the same share of its life
        // as this population's lifetime gives; above the fits' top mass the
        // luminosity grows as M^mlr_top_slope.
        // Worked only where a phase reads it (a remnant needs none), from the
        // composition's table, read at the nearest 0.1 dex of [Fe/H] (a soft
        // edge for speed: each star of the cosmos has its own metal share).
        let ms = || {
            let top = mass.min(self.mlr_top_msun);
            let share = (age_gyr / life).clamp(0.0, 1.0 - 1e-9);
            let (l, r) = ms_table(feh).at(top, share);
            if mass > self.mlr_top_msun {
                (l * m::pow(mass / self.mlr_top_msun, self.mlr_top_slope), r)
            } else {
                (l, r)
            }
        };
        let teff = |l: f64, r: f64| sse_core::sheet::T_SUN * m::pow(l / (r * r), 0.25);
        if age_gyr < 0.0 {
            return StarState {
                phase: "unborn".into(),
                mass_msun: mass,
                luminosity_lsun: 0.0,
                teff_k: 0.0,
                age_gyr,
            };
        }
        if age_gyr < life {
            let (ms_l, ms_r) = ms();
            return StarState {
                phase: "main sequence".into(),
                mass_msun: mass,
                luminosity_lsun: ms_l,
                teff_k: teff(ms_l, ms_r),
                age_gyr,
            };
        }
        if age_gyr < life * (1.0 + self.giant_share) {
            let (ms_l, ms_r) = ms();
            let l = ms_l * self.giant_l_factor + self.giant_l_floor_lsun;
            let cool = l <= self.cool_limit_lsun;
            return StarState {
                phase: if cool { "giant" } else { "hot supergiant" }.into(),
                mass_msun: mass,
                luminosity_lsun: l,
                teff_k: if cool {
                    self.giant_teff_k
                } else {
                    teff(ms_l, ms_r)
                },
                age_gyr,
            };
        }
        let cool = age_gyr - life * (1.0 + self.giant_share);
        // The one remnant rule (`crate::death`), at the star's metallicity.
        let r = crate::death::lone(mass, feh);
        if r.kind == crate::death::Kind::WhiteDwarf {
            let wd = r.mass_msun;
            // Mestel cooling with the core's own ions: the same blocks as the
            // life line (`sse.remnant.core_ion_mass`, `sse.remnant.mestel_cooling`).
            let l = {
                let sheet = |id: &str| {
                    sse_physics::constant_or_base(id).unwrap_or_else(|| panic!("no {id}"))
                };
                let (m_sun, l_sun, yr) = (sheet("M_sun"), sheet("L_sun"), sheet("yr_julian"));
                let run = |id: &str, inputs: &[f64]| {
                    sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))
                };
                let kg = wd * m_sun;
                let a = run("sse.remnant.core_ion_mass", &[kg])[0];
                let t = cool.max(0.0) * 1e9 * yr;
                run("sse.remnant.mestel_cooling", &[kg, t, a])[0] / l_sun
            };
            return StarState {
                phase: "white dwarf".into(),
                mass_msun: wd,
                luminosity_lsun: l,
                teff_k: teff(l, 0.0126),
                age_gyr,
            };
        }
        StarState {
            phase: r.kind.label().into(),
            mass_msun: r.mass_msun,
            luminosity_lsun: 0.0,
            teff_k: 0.0,
            age_gyr,
        }
    }
}

impl<'a> Stars<'a> {
    /// Rotation angle of the cell grid at a time (Myr).
    fn grid_angle(&self, t_myr: f64) -> f64 {
        self.params.cell_rotation_kms_kpc * KMS_PC_MYR / 1000.0 * t_myr
    }
    /// The cell holding a galactic position at a time (co-rotating grid).
    pub fn cell_at(&self, xyz: [f64; 3], t_myr: f64) -> [i64; 3] {
        let a = -self.grid_angle(t_myr);
        let (x, y) = (
            xyz[0] * m::cos(a) - xyz[1] * m::sin(a),
            xyz[0] * m::sin(a) + xyz[1] * m::cos(a),
        );
        let c = self.params.cell_pc;
        [
            m::floor(x / c) as i64,
            m::floor(y / c) as i64,
            m::floor(xyz[2] / c) as i64,
        ]
    }
    /// Galactic position of a point given in grid coordinates at a time.
    pub fn from_grid(&self, g: [f64; 3], t_myr: f64) -> [f64; 3] {
        let a = self.grid_angle(t_myr);
        [
            g[0] * m::cos(a) - g[1] * m::sin(a),
            g[0] * m::sin(a) + g[1] * m::cos(a),
            g[2],
        ]
    }
    pub fn frame_of(&self, t_myr: f64) -> i64 {
        m::floor(t_myr / self.params.frame_myr) as i64
    }
    /// How far a disc's old stars have typically strayed (pc) by `t_myr` from
    /// where their frame laid them. A read that is to hold every star near a
    /// place walks the grid this much farther.
    // plumbing: a speed times a time.
    pub fn strayed_pc(&self, t_myr: f64) -> f64 {
        self.params.sigma_r_10 * KMS_PC_MYR * self.laid(t_myr).1
    }
    /// When the frame in force began, and how long ago that was.
    // plumbing: a date to the start of its step.
    pub(crate) fn laid(&self, t: f64) -> (f64, f64) {
        let start = self.frame_span(self.frame_of(t)).0;
        (start, t - start)
    }
    /// When a frame's stars begin, and when the next frame's take their place.
    pub fn frame_span(&self, frame: i64) -> (f64, f64) {
        let at = |f: i64| f as f64 * self.params.frame_myr;
        (at(frame), at(frame + 1))
    }
    pub(crate) fn cell_address(&self, cell: [i64; 3]) -> Result<Address, String> {
        self.galaxy
            .child_key("cell", &format!("{}_{}_{}", cell[0], cell[1], cell[2]))
            .map_err(|e| format!("{e:?}"))
    }
    /// Expected systems in a cell at a frame (the envelope at its centre).
    pub fn expected(&self, cell: [i64; 3], frame: i64) -> f64 {
        let c = self.params.cell_pc;
        let t0 = frame as f64 * self.params.frame_myr;
        self.expected_in(cell, c, t0).iter().sum()
    }

    /// Expected systems in each span of age (`layers`) in the grid's box
    /// `ix` of side `size` (pc) at `t0` (Myr): the disc's column at the
    /// box's middle, which varies over kiloparsecs, by what of each layer
    /// lies between its floor and its roof.
    // plumbing: a column's stars by each layer's integral.
    pub(crate) fn expected_in(&self, ix: [i64; 3], size: f64, t0: f64) -> ByAge {
        let [x, y] = [ix[0], ix[1]].map(|i| (i as f64 + 0.5) * size);
        let (r_kpc, t_gyr) = (m::hypot(x, y) / 1000.0, t0 / 1000.0);
        let column = self.env.surface(r_kpc, t_gyr).stars / self.env.params.mean_star_msun;
        let within = self.share_within(ix[2], size, t_gyr);
        let mut out = self.env.star_ages(r_kpc, t_gyr);
        for (o, w) in out.iter_mut().zip(within) {
            *o *= column * size * size * w;
        }
        out
    }

    /// Of each layer, the share in the grid's slab `iz` of height `size` (pc).
    // plumbing: each layer's integral.
    fn share_within(&self, iz: i64, size: f64, t_gyr: f64) -> ByAge {
        let floor = iz as f64 * size;
        self.env
            .star_heights_pc(t_gyr)
            .map(|h| laplace_share(h, floor, floor + size))
    }

    /// The births of the stars that lie at a cell's height, from its ring's
    /// `cdf` (`birth_cdf`).
    // plumbing: the ring's births by each layer's share.
    pub(crate) fn births_in(
        &self,
        cell: [i64; 3],
        cdf: &[(f64, f64)],
        t_now_gyr: f64,
    ) -> (Vec<(f64, f64)>, f64) {
        let within = self.share_within(cell[2], self.params.cell_pc, t_now_gyr);
        weigh_births(cdf, t_now_gyr, &within)
    }

    /// GH4: whether this galaxy holds the remains of others.
    pub(crate) fn has_remains(&self) -> bool {
        self.env
            .galaxy
            .assembled
            .as_ref()
            .is_some_and(|a| !a.components.is_empty() && a.shapes_with.is_some())
    }

    /// GH4: each component's systems per pc³ at a point of the grid (pc) at
    /// `t0` (Myr).
    pub(crate) fn remains_weights_at(&self, g: [f64; 3], t0: f64) -> Vec<(usize, f64)> {
        if !self.has_remains() {
            return vec![];
        }
        let [x, y, z] = self.from_grid(g, t0);
        let k = 1.0 / self.env.params.mean_star_msun;
        self.env
            .remains_at(Place {
                r_kpc: m::hypot(x, y) / 1000.0,
                phi: m::atan2(y, x),
                z_pc: z,
                t_gyr: t0 / 1000.0,
            })
            .into_iter()
            .map(|(i, d)| (i, d * k))
            .collect()
    }

    /// GH4: the remains' systems per pc³ at a point of the grid.
    pub(crate) fn remains_density_at(&self, g: [f64; 3], t0: f64) -> f64 {
        if !self.has_remains() {
            return 0.0;
        }
        let [x, y, z] = self.from_grid(g, t0);
        let key = [x, y, z, t0, self.env.params.mean_star_msun];
        self.env.remains.kept(key, || {
            self.remains_weights_at(g, t0).iter().map(|w| w.1).sum()
        })
    }

    /// GH4: the earliest birth any component holds (every remains history
    /// starts there, so the class grid is one for the walk).
    fn remains_first_gyr(&self) -> f64 {
        self.env
            .galaxy
            .assembled
            .as_ref()
            .map_or(0.0, |a| {
                a.components
                    .iter()
                    .filter_map(|c| c.births.first().map(|b| b.t_gyr))
                    .fold(f64::INFINITY, f64::min)
            })
            .min(self.env.disc.t_start_gyr)
            - 0.05
    }

    /// GH4: one component's cumulative births up to `t_now_gyr`.
    pub(crate) fn component_cdf(&self, i: usize, t_now_gyr: f64) -> (Vec<(f64, f64)>, f64) {
        let mut cdf = vec![(self.remains_first_gyr(), 0.0)];
        let mut acc = 0.0;
        if let Some(c) = self
            .env
            .galaxy
            .assembled
            .as_ref()
            .and_then(|a| a.components.get(i))
        {
            for b in c.births.iter().filter(|b| b.t_gyr <= t_now_gyr) {
                acc += b.stars;
                cdf.push((b.t_gyr, acc));
            }
        }
        (cdf, acc)
    }

    /// GH4: the remains' births at a point of the grid: each component's
    /// share of the stars there times its own history.
    pub(crate) fn remains_cdf_at(&self, g: [f64; 3], t0: f64) -> (Vec<(f64, f64)>, f64) {
        let t_now = t0 / 1000.0;
        let w = self.remains_weights_at(g, t0);
        let total: f64 = w.iter().map(|x| x.1).sum();
        let first = self.remains_first_gyr();
        let steps = 200;
        type Cdf = (f64, Vec<(f64, f64)>, f64);
        let cdfs: Vec<Cdf> = w
            .iter()
            .map(|(i, d)| {
                let (c, a) = self.component_cdf(*i, t_now);
                (*d, c, a)
            })
            .collect();
        let mut out = Vec::with_capacity(steps + 1);
        for k in 0..=steps {
            let t = first + (t_now - first) * k as f64 / steps as f64;
            let mut v = 0.0;
            for (d, c, a) in &cdfs {
                if *a > 0.0 && total > 0.0 {
                    let by = birth_share(c, *a, t);
                    v += d / total * by;
                }
            }
            out.push((t, v));
        }
        let acc = out.last().map_or(0.0, |p| p.1);
        (out, acc)
    }

    /// GH4: a halo star of component `comp`: everything but its mass and
    /// birth, with the abundances of the gas it was born from in its own
    /// galaxy and an orbit through the halo (fudge F49).
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn complete_remains(
        &self,
        d: &Draws,
        i: &dyn Fn(u64) -> u64,
        addr: &Address,
        cell: [i64; 3],
        frame: i64,
        k: u64,
        comp: usize,
        mass: f64,
        birth: f64,
    ) -> Result<StarSystem, String> {
        let mut s = self.complete(d, i, addr, cell, frame, k, mass, birth)?;
        let a = self
            .env
            .galaxy
            .assembled
            .as_ref()
            .ok_or("no remains here")?;
        let c = a.components.get(comp).ok_or("no such component")?;
        let b = c
            .births
            .iter()
            .min_by(|x, y| (x.t_gyr - birth).abs().total_cmp(&(y.t_gyr - birth).abs()))
            .ok_or("a component with no births")?;
        s.feh = b.feh + b.feh_sd * d.normal(i(13));
        s.alpha_fe = b.alpha_fe;
        s.c_o = 0.55 * m::pow(10.0, b.cn_alpha);
        s.r_fe = b.r_fe;
        s.k40_fe = b.k40_fe;
        // Its orbit: the closed form, with the halo's reach (F49). It turns
        // with the disc as far as its galaxy's orbit did, at half the
        // circular speed at most.
        let t0 = frame as f64 * self.params.frame_myr;
        let [x, y, z] = s.orbit.xyz(t0);
        let r0 = m::hypot(x, y).max(1.0);
        let (v_c, _) = self.env.circular(r0 / 1000.0);
        let v = v_c * KMS_PC_MYR;
        let rayleigh = |u: f64| m::sqrt(-2.0 * m::ln(u.max(1.0e-300)));
        let reach = 500.0 * (c.apo_kpc - c.peri_kpc).max(0.0);
        let amp_r = (reach * rayleigh(d.unit(i(17))) * 0.5).min(0.9 * r0);
        let phase_r = 2.0 * m::PI * d.unit(i(18));
        let r_guide = r0 - amp_r * m::cos(phase_r);
        let omega = 0.5 * c.prograde * v / r_guide.max(1.0);
        let kappa = m::sqrt(2.0) * v / r_guide.max(1.0);
        let r3 = m::sqrt(r0 * r0 + z * z).max(1.0);
        let nu = v / r3;
        let phi_now = m::atan2(y, x);
        let phi0 = if kappa > 0.0 {
            phi_now + 2.0 * omega / kappa * amp_r / r_guide.max(1.0) * m::sin(phase_r)
        } else {
            phi_now
        };
        let amp_z = (1000.0 * c.apo_kpc * 0.5 * d.unit(i(19))).max(z.abs() * (1.0 + 1.0e-12));
        let base = m::acos((z / amp_z).clamp(-1.0, 1.0));
        let phase_z = if d.unit(i(20)) < 0.5 { base } else { -base };
        s.orbit = Orbit {
            r_guide_pc: r_guide,
            amp_r_pc: amp_r,
            amp_z_pc: amp_z,
            phase_r,
            phase_z,
            phi0,
            t0_myr: t0,
            omega,
            kappa,
            nu,
            pushed: None,
        };
        let (op, rp) = a.shapes_with.as_ref().ok_or("no remains here")?;
        let kind = self.env.remains.kind_at(
            &a.components,
            op,
            rp,
            [x / 1000.0, y / 1000.0, z / 1000.0],
            t0 / 1000.0,
            comp,
        );
        s.address = addr
            .child_key("sys", &format!("f{frame}h{k}"))
            .map_err(|e| format!("{e:?}"))?;
        s.born_in = Some(BornIn {
            galaxy: c.from.clone(),
            fell_gyr: c.fell_gyr,
            torn_gyr: c.torn_gyr,
            merged_gyr: c.merged_gyr,
            galaxy_stars_msun: c.stars_msun,
            remains: kind.into(),
            says: format!("born in {}", crate::origin::born_in_words(c, t0 / 1000.0)),
        });
        Ok(s)
    }

    /// GH4: the remains' stars of a cell (none in a galaxy that tore none
    /// apart).
    pub(crate) fn draw_remains(
        &self,
        cell: [i64; 3],
        frame: i64,
        class: Option<usize>,
    ) -> Result<Vec<StarSystem>, String> {
        if self.params.key_version < 2 || !self.has_remains() {
            return Ok(vec![]);
        }
        crate::star_tree::TreeWalk::remains(self, frame).draw(cell, class)
    }

    /// Every system drawn for a cell and frame, before pins.
    pub(crate) fn draw_all(&self, cell: [i64; 3], frame: i64) -> Result<Vec<StarSystem>, String> {
        if self.params.key_version >= 2 {
            return self.draw_tree(cell, frame, None);
        }
        let p = &self.params;
        let addr = self.cell_address(cell)?;
        let count = Draws::new(
            self.seed,
            addr.clone(),
            Stream::new(&format!("cosmos.stars.count.v{}", p.key_version))
                .map_err(|e| e.to_string())?,
        );
        let n = crate::haloes::poisson(&count, frame as u64, self.expected(cell, frame));
        let d = Draws::new(
            self.seed,
            addr.clone(),
            Stream::new(&format!("cosmos.stars.v{}", p.key_version)).map_err(|e| e.to_string())?,
        );
        let t0 = frame as f64 * p.frame_myr;
        let (whole, _) = self.birth_cdf(cell, t0 / 1000.0);
        let (cdf, acc) = self.births_in(cell, &whole, t0 / 1000.0);
        let mut out = vec![];
        for k in 0..n {
            let i = |j: u64| {
                (frame as u64)
                    .wrapping_mul(1 << 20)
                    .wrapping_add(k * 64 + j)
            };
            let birth = birth_from(&cdf, acc, d.unit(i(3)), t0 / 1000.0);
            let mass = imf_quantile(p, d.unit(i(4)));
            out.push(self.complete(&d, &i, &addr, cell, frame, k, mass, birth)?);
        }
        Ok(out)
    }

    /// The ring's cumulative star formation at a cell's radius up to
    /// `t_now_gyr`, for birth times.
    pub(crate) fn birth_cdf(&self, cell: [i64; 3], t_now_gyr: f64) -> (Vec<(f64, f64)>, f64) {
        self.birth_cdf_at(self.ring_kpc(self.ring_of(cell)), t_now_gyr)
    }

    /// The ring a cell's births are read at: its centre's radius to the
    /// nearest cell width (`key_version` 3), so the cells of one ring share
    /// one birth history and a walk works it out once (it is 200 reads of
    /// the disc's star formation). Star formation changes over
    /// kiloparsecs, so half a cell's radius makes no difference.
    pub(crate) fn ring_of(&self, cell: [i64; 3]) -> i64 {
        let c = self.params.cell_pc;
        m::round(m::hypot((cell[0] as f64 + 0.5) * c, (cell[1] as f64 + 0.5) * c) / c) as i64
    }

    /// A ring's radius, kpc.
    pub(crate) fn ring_kpc(&self, ring: i64) -> f64 {
        ring as f64 * self.params.cell_pc / 1000.0
    }

    pub(crate) fn birth_cdf_at(&self, rc: f64, t_now_gyr: f64) -> (Vec<(f64, f64)>, f64) {
        let steps = 200;
        let t_first = self.env.disc.t_start_gyr;
        let mut cdf = Vec::with_capacity(steps + 1);
        let mut acc = 0.0;
        cdf.push((t_first, 0.0));
        for k in 1..=steps {
            let t = t_first + (t_now_gyr - t_first) * k as f64 / steps as f64;
            acc += self.env.surface(rc, t).sfr.max(0.0);
            cdf.push((t, acc));
        }
        (cdf, acc)
    }

    /// Everything about a system but its mass and birth, drawn with the
    /// star's own keys `i(0..=2)` and `i(5..=20)`.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn complete(
        &self,
        d: &Draws,
        i: &dyn Fn(u64) -> u64,
        addr: &Address,
        cell: [i64; 3],
        frame: i64,
        k: u64,
        mass: f64,
        birth: f64,
    ) -> Result<StarSystem, String> {
        let p = &self.params;
        let t0 = frame as f64 * p.frame_myr;
        let t_now_gyr = t0 / 1000.0;
        let c = p.cell_pc;
        let rc = m::hypot((cell[0] as f64 + 0.5) * c, (cell[1] as f64 + 0.5) * c) / 1000.0;
        let [x, y, z] = self.from_grid(
            [
                (cell[0] as f64 + d.unit(i(0))) * c,
                (cell[1] as f64 + d.unit(i(1))) * c,
                (cell[2] as f64 + d.unit(i(2))) * c,
            ],
            t0,
        );
        // The one starting table, on the star's own keys i(21..30).
        let companions: Vec<Companion> = p
            .pairs
            .draw(mass, None, &|k| d.unit(i(21 + k)))
            .into_iter()
            .map(|c| Companion {
                mass_msun: c.mass_msun,
                a_au: c.a_au,
                e: c.e,
            })
            .collect();
        // The gas's mix at its birth ring and time (`local`'s arithmetic,
        // without the hazards it also works out).
        let sb = self.env.surface(rc, birth);
        let feh = sb.feh + p.feh_scatter * d.normal(i(13));
        let cluster = {
            let u = d.unit(i(16));
            let (a, b) = (1.0 / p.cluster_min, 1.0 / p.cluster_max);
            1.0 / (a - u * (a - b))
        };
        // Orbit through (x, y, z) at t0.
        let r0 = m::hypot(x, y);
        let phi_now = m::atan2(y, x);
        let age = (t_now_gyr - birth).max(0.0);
        let grow = m::pow((age / 10.0).max(1.0e-3), p.sigma_exponent);
        let sr = (p.sigma_r_10 * grow).max(p.sigma_floor) * KMS_PC_MYR;
        let sz = (p.sigma_z_10 * grow).max(p.sigma_floor) * KMS_PC_MYR;
        // Angular and epicyclic frequencies from the galaxy's rotation
        // curve (DM4): κ² = 2 Ω² (1 + d ln v / d ln r).
        let (v_c, slope) = self.env.circular(r0 / 1000.0);
        let omega = v_c * KMS_PC_MYR / r0;
        let kappa = m::sqrt(2.0 * (1.0 + slope).max(0.05)) * omega;
        let nu = m::sqrt(4.0 * m::PI * G_PC3 * p.midplane_density);
        let rayleigh = |u: f64| m::sqrt(-2.0 * m::ln(u.max(1.0e-300)));
        let amp_r = sr / kappa * rayleigh(d.unit(i(17)));
        let phase_r = 2.0 * m::PI * d.unit(i(18));
        let r_guide = r0 - amp_r * m::cos(phase_r);
        let phi0 = phi_now + 2.0 * omega / kappa * amp_r / r_guide * m::sin(phase_r);
        let amp_z = (sz / nu * rayleigh(d.unit(i(19)))).max(z.abs() * (1.0 + 1.0e-12));
        let base = m::acos((z / amp_z).clamp(-1.0, 1.0));
        let phase_z = if d.unit(i(20)) < 0.5 { base } else { -base };
        Ok(StarSystem {
            address: addr
                .child_key("sys", &format!("f{frame}k{k}"))
                .map_err(|e| format!("{e:?}"))?,
            cell,
            frame,
            slot: k,
            birth_gyr: birth,
            mass_msun: mass,
            companions,
            feh,
            alpha_fe: sb.alpha_h - sb.feh,
            c_o: 0.55 * m::pow(10.0, sb.cn_h - sb.alpha_h),
            r_fe: sb.r_h - sb.feh,
            k40_fe: sb.k40_h - sb.feh,
            cluster_mass_msun: cluster,
            orbit: Orbit {
                r_guide_pc: r_guide,
                amp_r_pc: amp_r,
                amp_z_pc: amp_z,
                phase_r,
                phase_z,
                phi0,
                t0_myr: t0,
                omega,
                kappa,
                nu,
                pushed: None,
            },
            pinned: false,
            born_in: None,
            drawn: None,
            afar: None,
        })
    }

    /// The systems of a cell in a frame: fill drawn from the envelope, with
    /// the pins that are in the cell at the frame's start claiming their
    /// share first.
    pub fn cell(
        &self,
        cell: [i64; 3],
        frame: i64,
        pins: &[StarSystem],
    ) -> Result<Vec<StarSystem>, String> {
        let fill = self.draw_all(cell, frame)?;
        let rem = self.draw_remains(cell, frame, None)?;
        Ok(self.with_pins(cell, frame, pins, fill, rem))
    }

    /// Several cells in one frame, each exactly as `cell` gives it. The
    /// cells share one walk of the census tree, so the blocks and splits
    /// above them are worked out once (a voyage reads 27 cells).
    pub fn cells(
        &self,
        cells: &[[i64; 3]],
        frame: i64,
        pins: &[StarSystem],
    ) -> Result<Vec<Vec<StarSystem>>, String> {
        let walk =
            (self.params.key_version >= 2).then(|| crate::star_tree::TreeWalk::new(self, frame));
        let rwalk = (self.params.key_version >= 2 && self.has_remains())
            .then(|| crate::star_tree::TreeWalk::remains(self, frame));
        cells
            .iter()
            .map(|&c| {
                let fill = match &walk {
                    Some(w) => w.draw(c, None)?,
                    None => self.draw_all(c, frame)?,
                };
                let rem = match &rwalk {
                    Some(w) => w.draw(c, None)?,
                    None => vec![],
                };
                Ok(self.with_pins(c, frame, pins, fill, rem))
            })
            .collect()
    }

    fn with_pins(
        &self,
        cell: [i64; 3],
        frame: i64,
        pins: &[StarSystem],
        mut fill: Vec<StarSystem>,
        mut remains: Vec<StarSystem>,
    ) -> Vec<StarSystem> {
        let t0 = frame as f64 * self.params.frame_myr;
        let here: Vec<&StarSystem> = pins
            .iter()
            .filter(|s| self.cell_at(s.orbit.xyz(t0), t0) == cell)
            .collect();
        // Pins drawn from this cell and frame keep their slot; a disc pin
        // that moved here takes a disc star's place, a halo pin a halo
        // star's.
        let own = |halo: bool| -> Vec<u64> {
            here.iter()
                .filter(|s| s.cell == cell && s.frame == frame && s.born_in.is_some() == halo)
                .map(|s| s.slot)
                .collect()
        };
        for (list, halo) in [(&mut fill, false), (&mut remains, true)] {
            let mine = own(halo);
            list.retain(|s| !mine.contains(&s.slot));
            let of_kind = here.iter().filter(|s| s.born_in.is_some() == halo).count();
            let keep = list.len().saturating_sub(of_kind - mine.len());
            list.truncate(keep);
        }
        let mut out: Vec<StarSystem> = here.into_iter().cloned().collect();
        out.extend(fill);
        out.extend(remains);
        out.order_by(|a, b| a.address.cmp(&b.address));
        out
    }

    /// The fill system at `address` (`<galaxy>/cell:<x>_<y>_<z>/sys:f<frame>k<slot>`)
    /// as today's rules draw it, or `None` when the cell holds no such slot.
    pub fn draw_one(&self, address: &Address) -> Result<Option<StarSystem>, String> {
        let text = address.to_string();
        let (head, sys) = text
            .rsplit_once("/sys:")
            .ok_or_else(|| format!("{text}: not a star system address"))?;
        let (cell_head, key) = head
            .rsplit_once("/cell:")
            .ok_or_else(|| format!("{text}: no cell"))?;
        if cell_head != self.galaxy.to_string() {
            return Err(format!("{text}: not in galaxy {}", self.galaxy));
        }
        let n: Vec<i64> = key.split('_').filter_map(|x| x.parse().ok()).collect();
        let halo = sys.contains('h');
        let (f, k) = sys
            .strip_prefix('f')
            .and_then(|x| x.split_once(if halo { 'h' } else { 'k' }))
            .ok_or_else(|| format!("{text}: system key is f<frame>k<slot> or f<frame>h<slot>"))?;
        let (frame, slot): (i64, u64) = match (f.parse(), k.parse()) {
            (Ok(f), Ok(k)) => (f, k),
            _ => return Err(format!("{text}: system key is f<frame>k<slot>")),
        };
        if n.len() != 3 {
            return Err(format!("{text}: cell key is <x>_<y>_<z>"));
        }
        let cell = [n[0], n[1], n[2]];
        let all = if halo {
            let classes = self.params.class_edges_lsun.len() as u64 + 1;
            self.draw_remains(cell, frame, Some((slot % classes) as usize))?
        } else if self.params.key_version >= 2 {
            // The slot names its class (count tree slots interleave them).
            let classes = self.params.class_edges_lsun.len() as u64 + 1;
            self.draw_tree(cell, frame, Some((slot % classes) as usize))?
        } else {
            self.draw_all(cell, frame)?
        };
        Ok(all.into_iter().find(|s| s.slot == slot))
    }

    /// Look at a fill system: it becomes permanent.
    pub fn promote(&self, s: &StarSystem) -> StarSystem {
        StarSystem {
            pinned: true,
            ..s.clone()
        }
    }

    /// A system at any time: closed form, so the same in any order.
    pub fn at(&self, s: &StarSystem, t_myr: f64) -> SystemAt {
        let t = t_myr;
        let age = t / 1000.0 - s.birth_gyr;
        let (mass, age) = match s.drawn_to(m::round(t * crate::pushed::MYR_S) as i64) {
            Some((mass, older)) => (mass, age + older / crate::pushed::MYR_S / 1000.0),
            None => (s.mass_msun, age),
        };
        SystemAt {
            xyz_pc: s.orbit.xyz(t),
            state: self.params.state_at_feh(mass, age, s.feh),
        }
    }

    /// What a distant eye has of the system's own star, for a date its state
    /// is known at: the star, or what is let out by whatever stands round it.
    pub fn from_afar(&self, s: &StarSystem, own: &StarState) -> StarState {
        let Some(a) = afar_of(s, 0) else {
            return own.clone();
        };
        let x = a.look(Shine {
            lsun: own.luminosity_lsun,
            teff_k: own.teff_k,
        });
        StarState {
            luminosity_lsun: x.lsun,
            teff_k: x.teff_k,
            ..own.clone()
        }
    }

    /// Every light of the system a distant eye has at a date, its stars in
    /// order.
    pub fn lights_afar(&self, s: &StarSystem, t_myr: f64) -> Vec<Shine> {
        let age = t_myr / 1000.0 - s.birth_gyr;
        let mut out = vec![];
        for i in 0..=s.companions.len() {
            let x = match i {
                // What an engine has drawn from it is off its light too.
                0 if s.drawn.is_some() => self.at(s, t_myr).state,
                0 => self.params.state(s.mass_msun, age),
                _ => self.params.state(s.companions[i - 1].mass_msun, age),
            };
            let own = Shine {
                lsun: x.luminosity_lsun,
                teff_k: x.teff_k,
            };
            if !(own.teff_k > 0.0 && own.lsun > 0.0) {
                continue;
            }
            match afar_of(s, i) {
                Some(a) => out.extend(a.seen(own)),
                None => out.push(own),
            }
        }
        out
    }

    /// What the formation suite inherits (G0's `SystemBirth`).
    pub fn birth(&self, s: &StarSystem) -> crate::SystemBirth {
        let total: f64 = s.mass_msun + s.companions.iter().map(|c| c.mass_msun).sum::<f64>();
        crate::SystemBirth {
            address: s.address.clone(),
            population: if s.born_in.is_some() {
                "stellar halo".into()
            } else if s.birth_gyr < 3.0 {
                "thick disc".into()
            } else {
                "thin disc".into()
            },
            mass_msun: total,
            birth_gyr: s.birth_gyr,
            feh: s.feh,
            alpha_fe: s.alpha_fe,
            c_o: s.c_o,
            mg_si: 1.0,
            r_process_rel: m::pow(10.0, s.r_fe + s.feh),
            k40_rel: m::pow(10.0, s.k40_fe + s.feh),
            al26_rel: 1.0,
            cluster_mass_msun: s.cluster_mass_msun,
            cluster_fuv_g0: 10.0 * m::pow(s.cluster_mass_msun / 1000.0, 0.5),
        }
    }
}
