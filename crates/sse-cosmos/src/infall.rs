//! GH2 (galaxy histories design 7.3): what happens to a halo after it falls
//! into a bigger one. Each progenitor of the host's assembly tree (GH1) is
//! one test body on an orbit in the host's smooth, slowly growing potential
//! (DM4's structure: dark halo, hot gas, disc, bulge, black hole), and four
//! processes act on it at every step, each with its own strength from its
//! governing ratio. There are no gates: fate is a label read afterwards.
//!
//! - **Sinking**: Chandrasekhar's dynamical friction (Chandrasekhar 1943,
//!   doi:10.1086/144517), Coulomb logarithm ln(1 + M/m), at the strength that
//!   sinks heavy haloes as whole-merger particle runs do (Boylan-Kolchin, Ma
//!   and Quataert 2008, doi:10.1111/j.1365-2966.2007.12530.x).
//! - **Tidal stripping**: the satellite loses the mass outside its tidal
//!   radius (King 1962, doi:10.1086/108756) on the host's dynamical time
//!   where it is (the SatGen method, Jiang et al. 2021,
//!   doi:10.1093/mnras/staa4034). What is left is its old halo cut off more
//!   and more sharply, so it grows denser as it shrinks and its core holds on
//!   (Errani and Navarro 2021, doi:10.1093/mnras/stab1215; [`Loosened`]).
//!   Stars go with the dark matter around them once the tidal radius reaches
//!   into them (fudge F46).
//! - **Gas stripping**: the host's hot gas pushes on the satellite's gas as
//!   it moves (ram pressure ρ v²), and the tide pulls at what lies outside its
//!   reach. The orbit says how hard, step by step ([`Push`]); the satellite's
//!   own galaxy says which parts of its disc let go (`landing::Gas::pushed`)
//!   and goes on making stars from the rest. Small ones stop fast, big ones
//!   keep going (Fillingham et al. 2015, doi:10.1093/mnras/stv2058).
//! - **Shock heating**: each pass through the host's disc heats the
//!   satellite impulsively (Garrison-Kimmel et al. 2017,
//!   doi:10.1093/mnras/stx1710) and frees the loosely held part of it at
//!   once. Its middle takes little of the heat, so even heat past its whole
//!   binding does not tear it apart: that much frees a fifth of it (van den
//!   Bosch et al. 2018, doi:10.1093/mnras/stx2956).
//!
//! The orbit is a fixed-step kick-drift-kick leapfrog in the kernel's pinned
//! maths, written fresh from the SatGen paper's description, not from its
//! code. It is not a particle simulation: bodies do not pull on each other.
//!
//! The three cuts of design section 10, each kept inside its condition:
//! 1. A body is stepped only from its infall.
//! 2. Its step is sized from its own orbit near closest approach, worked
//!    out once at infall from its initial conditions and the host at that
//!    time, so it is a function of the body alone: the same body takes the
//!    same path at Chart and at Survey and on every machine.
//! 3. The host's pull, density, spread of speeds and hot gas are read from
//!    one radial table per stored time slice ([`Host`]), built once and used
//!    at every level, and checked against the direct formulas in the tests.
//!    The drag's speed factor is read from one fixed table too.

use crate::cosmology::Cosmology;
use crate::galaxy::{Galaxy, GalaxyParams, GalaxyState, G_KPC};
use crate::haloes::Halo;
use crate::structure::Structure;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Kilometres per second in kiloparsecs per gigayear (the factor `origin`
/// already uses).
pub fn kms() -> f64 {
    crate::origin::kms_kpc_gyr()
}

/// Seconds in a billion years: the unit the orbits are followed in.
pub const GYR: f64 = 1.0e9 * sse_core::sheet::YR_JULIAN;

/// How companions of one range of mass fall in (Jiang, Cole, Sawala and Frenk
/// 2015, doi:10.1093/mnras/stv053, table 2, their hosts of 10¹² M☉): what the
/// blocks `sse.galaxy.infall_headlong_share` and `infall_speed_share` take.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Fall {
    /// For companions under this share of the host's mass.
    pub under: f64,
    /// How strongly they lean to head-on falls (their B).
    pub headlong: f64,
    /// The spread of speeds, over the host's: its wings (γ), its round hump
    /// (σ) and its middle (μ).
    pub speed_wings: f64,
    pub speed_round: f64,
    pub speed: f64,
}

/// The processes' settings (in `SkyParams.satellites`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct OrbitParams {
    /// How companions fall in, lightest first.
    pub falls: Vec<Fall>,
    /// Steps taken over the time a body spends near closest approach
    /// (pericentre distance over speed there). About 25 keeps leapfrog's
    /// energy error under a thousandth over a Hubble time (tested).
    pub steps_near_peri: f64,
    /// The smallest and largest step allowed, Gyr.
    pub step_range_gyr: [f64; 2],
    /// Host time slices, Gyr apart.
    pub slice_gyr: f64,
    /// Radial table: points from `table_kpc[0]` to `table_kpc[1]`.
    pub table_points: u32,
    pub table_kpc: [f64; 2],
    /// Tidal stripping rate: this share of the mass outside the tidal radius
    /// goes in each of the host's dynamical times where the satellite is,
    /// √(3π / 16 G ρ̄). A fitted number (fudge F46): 1.0 follows the N-body
    /// dwarfs of van den Bosch et al. 2018 (doi:10.1093/mnras/stx2956,
    /// Table 1) to a tenth, on orbits of every roundness; 0.55 (SatGen) leaves them
    /// half as much again too heavy.
    pub strip_alpha: f64,
    /// The drag over Chandrasekhar's with a Coulomb logarithm of ln(1 + M/m), M
    /// the host's mass inside the body's distance. A fitted number (fudge
    /// F46): 1.2 brings haloes of a tenth to three tenths of their host's
    /// mass to the middle when particle runs of whole mergers do
    /// (Boylan-Kolchin, Ma and Quataert 2008,
    /// doi:10.1111/j.1365-2966.2007.12530.x).
    pub drag: f64,
    /// How much of what came loose over the last orbit still counts in the
    /// drag: it goes along with the body and adds to its wake. Half (Fellhauer
    /// and Lin 2007's particle runs, doi:10.1111/j.1365-2966.2006.11308.x).
    pub debris_drags: f64,
    /// For a body with no stellar scale only (GH4 strips stars by the tidal
    /// radius over the galaxy's own scale): stars start to leave once the
    /// bound dark matter falls below this share of its infall mass
    /// (Peñarrubia et al. 2008: about a tenth).
    pub stars_leave_below: f64,
    /// Torn apart: bound mass under this share of the infall mass.
    pub disrupt_below: f64,
    /// Reached the centre: closer than this share of the host's r200.
    pub merge_radius_frac: f64,
    /// Disc passes count for shock heating inside this many disc scale
    /// lengths.
    pub disc_reach: f64,
    /// A torn body that left no stars to follow is called mixed remains once
    /// this much time has passed, Gyr. (Where there are stars, their strands'
    /// own crossings say when they are mixed: `remains`.)
    pub mix_gyr: f64,
    /// Remains on an orbit with closest over farthest approach under this
    /// are called shells (radial orbits), above it streams. Only a name: both
    /// are laid out by the same rule.
    pub shell_below: f64,
    /// The finer path a stream is drawn along, points this far apart, Gyr.
    pub path_gyr: f64,
}

impl Default for OrbitParams {
    fn default() -> Self {
        OrbitParams {
            falls: [
                (0.005, 0.049, 0.109, 0.077, 1.220),
                (0.05, 1.044, 0.098, 0.073, 1.181),
                (1.0e9, 2.878, 0.071, 0.091, 1.100),
            ]
            .map(|(under, headlong, speed_wings, speed_round, speed)| Fall {
                under,
                headlong,
                speed_wings,
                speed_round,
                speed,
            })
            .to_vec(),
            steps_near_peri: 25.0,
            step_range_gyr: [1.0e-4, 0.01],
            slice_gyr: 0.25,
            table_points: 96,
            table_kpc: [0.05, 2000.0],
            strip_alpha: 1.0,
            drag: 1.2,
            debris_drags: 0.5,
            stars_leave_below: 0.1,
            disrupt_below: 1.0e-3,
            merge_radius_frac: 0.01,
            disc_reach: 5.0,
            mix_gyr: 5.0,
            shell_below: 0.1,
            path_gyr: 0.02,
        }
    }
}

/// One host time slice: quantities on the fixed log-radius grid.
#[derive(Clone, Debug)]
struct Slice {
    t_gyr: f64,
    r200_kpc: f64,
    /// Inward pull g(r) = v_c²/r, kpc/Gyr².
    pull: Vec<f64>,
    /// Potential, (kpc/Gyr)², zero at the table's outer edge less GM/r beyond.
    phi: Vec<f64>,
    /// Dark matter and hot gas density, M☉/kpc³ (the drag's medium).
    rho: Vec<f64>,
    /// Hot gas density, M☉/kpc³ (ram pressure).
    hot: Vec<f64>,
    /// One-dimensional speed spread, kpc/Gyr.
    sigma: Vec<f64>,
    /// Enclosed mass, M☉, and its log slope.
    mass: Vec<f64>,
    slope: Vec<f64>,
    /// Disc mass and scale length for the disc's surface density.
    disc_msun: f64,
    disc_kpc: f64,
}

/// The host's potential through time.
#[derive(Clone, Debug)]
pub struct Host {
    slices: std::sync::Arc<Vec<Slice>>,
    l0: f64,
    dl: f64,
    n: usize,
    /// The grid's radii, kpc.
    radii: Vec<f64>,
    /// G in kpc³ M☉⁻¹ Gyr⁻².
    g: f64,
    /// Which way its disc leans through time (AM3).
    pub axis: crate::axis::Axis,
    /// Where some of its companions' orbits are known, what the others must
    /// add up to with them (GH7).
    pub given: Option<crate::axis::Given>,
}

/// What one step reads off the host at a radius.
#[derive(Clone, Copy, Debug)]
pub struct Here {
    pub pull: f64,
    pub phi: f64,
    pub rho: f64,
    pub hot: f64,
    pub sigma: f64,
    pub mass: f64,
    pub slope: f64,
    pub r200: f64,
    pub disc_msun: f64,
    pub disc_kpc: f64,
}

fn state_at(g: &Galaxy, t: f64) -> &GalaxyState {
    let i = g.history.partition_point(|s| s.date() <= t);
    if i == 0 {
        g.history.first().unwrap_or(&g.now)
    } else {
        &g.history[i - 1]
    }
}

impl Host {
    /// Slices of `halo` with its galaxy `galaxy` from `t_from` to `t_to`.
    pub fn new(
        c: &Cosmology,
        gp: &GalaxyParams,
        halo: &Halo,
        galaxy: &Galaxy,
        t_from: f64,
        t_to: f64,
        op: &OrbitParams,
    ) -> Host {
        let n = op.table_points.max(16) as usize;
        let (l0, l1) = (m::ln(op.table_kpc[0]), m::ln(op.table_kpc[1]));
        let dl = (l1 - l0) / (n - 1) as f64;
        let g = G_KPC * kms() * kms();
        // Slices fall on the same dates whoever fell in first, so a member's
        // orbit never turns on which others are followed with it.
        let slice = op.slice_gyr;
        let first = m::floor(t_from.max(0.0) / slice) as usize;
        let k = (m::ceil(t_to / slice) as usize).max(first);
        let mut slices = Vec::with_capacity(k - first + 1);
        for j in first..=k {
            let t = (slice * j as f64).min(t_to);
            let a = c.scale_of_time(t.max(1.0e-3)).min(1.0);
            let s = Structure::new(
                c,
                &gp.structure,
                &|z| halo.mass_at(z),
                state_at(galaxy, t),
                a,
            );
            slices.push(Self::slice(&s, t, l0, dl, n, g));
            if t >= t_to {
                break;
            }
        }
        Host {
            slices: slices.into(),
            l0,
            dl,
            n,
            radii: (0..n).map(|i| m::exp(l0 + dl * i as f64)).collect(),
            g,
            axis: Default::default(),
            given: None,
        }
    }

    fn slice(s: &Structure, t: f64, l0: f64, dl: f64, n: usize, g: f64) -> Slice {
        let r = |i: usize| m::exp(l0 + dl * i as f64);
        let mut pull = Vec::with_capacity(n);
        let mut rho = Vec::with_capacity(n);
        let mut hot = Vec::with_capacity(n);
        let mut sigma = Vec::with_capacity(n);
        let mut mass = Vec::with_capacity(n);
        let hot_share = if s.dark_msun > 0.0 {
            s.hot_msun / s.dark_msun
        } else {
            0.0
        };
        for i in 0..n {
            let ri = r(i);
            let v = s.speeds(ri).total * kms();
            pull.push(v * v / ri);
            let d = s.dark_density(ri);
            rho.push(d * (1.0 + hot_share));
            hot.push(d * hot_share);
            // An isothermal sphere's spread at the local circular speed
            // (Binney and Tremaine 2008, eq. 4.103): σ = v_c / √2.
            sigma.push(v / std::f64::consts::SQRT_2);
            mass.push(v * v * ri / g);
        }
        let slope: Vec<f64> = (0..n)
            .map(|i| {
                let (a, b) = (i.saturating_sub(1), (i + 1).min(n - 1));
                (m::ln(mass[b]) - m::ln(mass[a])) / (dl * (b - a) as f64)
            })
            .collect();
        // Φ(r) = −GM/r_out − ∫_r^r_out g dr, trapezium in ln r (dr = r d ln r).
        let mut phi = vec![0.0; n];
        phi[n - 1] = -g * mass[n - 1] / r(n - 1);
        for i in (0..n - 1).rev() {
            phi[i] = phi[i + 1] - 0.5 * (pull[i] * r(i) + pull[i + 1] * r(i + 1)) * dl;
        }
        Slice {
            t_gyr: t,
            r200_kpc: s.r200_kpc,
            pull,
            phi,
            rho,
            hot,
            sigma,
            mass,
            slope,
            disc_msun: s.disc_msun + s.gas_msun,
            disc_kpc: s.disc_kpc,
        }
    }

    /// G in the orbit's units, kpc³ M☉⁻¹ Gyr⁻².
    pub fn g(&self) -> f64 {
        self.g
    }

    /// The slices either side of `t` and how far it is from one to the other.
    // plumbing: finding a place in a table.
    fn about(&self, t: f64) -> (&Slice, &Slice, f64) {
        let ss = &self.slices;
        let j = ss
            .partition_point(|s| s.t_gyr <= t)
            .clamp(1, ss.len().max(2) - 1);
        let (a, b) = if ss.len() == 1 {
            (&ss[0], &ss[0])
        } else {
            (&ss[j - 1], &ss[j])
        };
        let (from, to) = (a.t_gyr, b.t_gyr);
        let w = if to > from {
            ((t - from) / (to - from)).clamp(0.0, 1.0)
        } else {
            0.0
        };
        (a, b, w)
    }

    /// The date of its last slice, on the galaxy's clock.
    pub fn last(&self) -> f64 {
        self.slices.last().map_or(0.0, |s| s.t_gyr)
    }

    /// The host at radius `r` (kpc) and time `t` (Gyr), linear in ln r
    /// within a slice and in time between slices.
    pub fn at(&self, t: f64, r: f64) -> Here {
        let (a, b, w) = self.about(t);
        let x = ((m::ln(r.max(1.0e-9)) - self.l0) / self.dl).clamp(0.0, (self.n - 1) as f64);
        let i = (m::floor(x) as usize).min(self.n - 2);
        let f = x - i as f64;
        let lin = |v: &[f64]| v[i] + f * (v[i + 1] - v[i]);
        let mix = |p: f64, q: f64| p + w * (q - p);
        // Φ by cubic Hermite in ln r with dΦ/d ln r = g r at the grid points,
        // and the pull from the same cubic, so the force is exactly the
        // potential's slope and a body's energy holds in a still host.
        let (r_i, r_j) = (self.radii[i], self.radii[i + 1]);
        let (f2, f3) = (f * f, f * f * f);
        let hermite = |sl: &Slice| -> (f64, f64) {
            let (p0, p1) = (sl.phi[i], sl.phi[i + 1]);
            let (d0, d1) = (sl.pull[i] * r_i * self.dl, sl.pull[i + 1] * r_j * self.dl);
            let phi = (2.0 * f3 - 3.0 * f2 + 1.0) * p0
                + (f3 - 2.0 * f2 + f) * d0
                + (-2.0 * f3 + 3.0 * f2) * p1
                + (f3 - f2) * d1;
            let dphi = ((6.0 * f2 - 6.0 * f) * p0
                + (3.0 * f2 - 4.0 * f + 1.0) * d0
                + (-6.0 * f2 + 6.0 * f) * p1
                + (3.0 * f2 - 2.0 * f) * d1)
                / self.dl;
            (phi, dphi)
        };
        let (pa, ga) = hermite(a);
        let (pb, gb) = hermite(b);
        let inner = r < self.radii[0];
        let r_here = if inner {
            self.radii[0]
        } else {
            r.min(self.radii[self.n - 1])
        };
        // Inside the table's first point the pull falls with the enclosed
        // mass, taken as uniform there (ρ constant): g ∝ r.
        let shrink = if inner { r / self.radii[0] } else { 1.0 };
        Here {
            pull: mix(ga, gb) / r_here * shrink,
            phi: mix(pa, pb),
            rho: mix(lin(&a.rho), lin(&b.rho)),
            hot: mix(lin(&a.hot), lin(&b.hot)),
            sigma: mix(lin(&a.sigma), lin(&b.sigma)),
            mass: mix(lin(&a.mass), lin(&b.mass)) * shrink * shrink * shrink,
            slope: mix(lin(&a.slope), lin(&b.slope)),
            r200: mix(a.r200_kpc, b.r200_kpc),
            disc_msun: mix(a.disc_msun, b.disc_msun),
            disc_kpc: mix(a.disc_kpc, b.disc_kpc),
        }
    }
}

impl Host {
    /// The pull (kpc/Gyr²) and the mass inside (solar masses) alone, for the
    /// many test bodies of a disc pulled apart (`tails`): linear in ln r
    /// between the table's points and in time between slices.
    // plumbing: reading a table.
    pub fn pull_at(&self, t: f64, r: f64) -> (f64, f64) {
        let (a, b, w) = self.about(t);
        let x = ((m::ln(r.max(1.0e-9)) - self.l0) / self.dl).clamp(0.0, (self.n - 1) as f64);
        let i = (x as usize).min(self.n - 2);
        let f = x - i as f64;
        let mix = |p: &[f64], q: &[f64]| {
            let (p, q) = (p[i] + f * (p[i + 1] - p[i]), q[i] + f * (q[i + 1] - q[i]));
            p + w * (q - p)
        };
        // Inside the table's first point the mass is even, as in `at`.
        let k = (r / self.radii[0]).min(1.0);
        (mix(&a.pull, &b.pull) * k, mix(&a.mass, &b.mass) * k * k * k)
    }
}

/// The drag's speed factor F(X) = erf(X) − 2X/√π e^(−X²), X = v/(√2 σ),
/// read from one fixed table (cut 3), 0 ≤ X ≤ 8; F = 1 beyond.
struct DragTable(Vec<f64>);

const DRAG_X_MAX: f64 = 8.0;
const DRAG_N: usize = 512;

impl DragTable {
    fn new() -> DragTable {
        DragTable(
            (0..=DRAG_N)
                .map(|i| {
                    let x = DRAG_X_MAX * i as f64 / DRAG_N as f64;
                    m::erf(x) - 2.0 * x / m::sqrt(m::PI) * m::exp(-x * x)
                })
                .collect(),
        )
    }
    fn at(&self, x: f64) -> f64 {
        if x >= DRAG_X_MAX {
            return 1.0;
        }
        let u = x.max(0.0) / DRAG_X_MAX * DRAG_N as f64;
        let i = (m::floor(u) as usize).min(DRAG_N - 1);
        let f = u - i as f64;
        self.0[i] + f * (self.0[i + 1] - self.0[i])
    }
}

/// The satellite's own galaxy at infall: how its stars lie.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Grip {
    pub stars_msun: f64,
    pub disc_kpc: f64,
}

/// What an orbit did to a satellite's gas over a short while.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Push {
    /// The while's end, on the galaxy's clock.
    pub at: f64,
    /// The hardest push of the host's hot gas, ρ v² (M☉/kpc³ (kpc/Gyr)²).
    pub wind: f64,
    /// How far out the satellite still held things, kpc, and the share of
    /// what lay further that let go.
    pub reach: f64,
    pub gone: f64,
}

/// The longest while one [`Push`] stands for, Gyr.
const WHILE: f64 = 0.005;

/// A body at infall.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Body {
    pub address: String,
    pub t_infall_gyr: f64,
    pub mass_msun: f64,
    /// Its own NFW concentration at infall (Dutton and Macciò 2014).
    pub concentration: f64,
    /// Its r200 at infall, kpc.
    pub r200_kpc: f64,
    pub pos_kpc: [f64; 3],
    pub vel_kpc_gyr: [f64; 3],
    pub grip: Option<Grip>,
}

/// Dutton and Macciò 2014 (doi:10.1093/mnras/stu742), eqs. 10 to 12: the
/// median NFW concentration c200 at redshift z, mass in M☉ (h = 0.7 in the
/// pivot, as their fit is written per h⁻¹ M☉).
pub fn concentration_dm14(mass_msun: f64, z: f64, h: f64) -> f64 {
    let b = -0.101 + 0.026 * z;
    let a = 0.520 + (0.905 - 0.520) * m::exp(-0.617 * m::pow(z, 1.21));
    m::pow(10.0, a + b * m::log10(mass_msun * h / 1.0e12))
}

fn nfw_mu(x: f64) -> f64 {
    m::ln(1.0 + x) - x / (1.0 + x)
}

/// What is left inside a radius of a halo cut off nearer and nearer its middle
/// (the block `sse.galaxy.stripped_halo`: Errani and Navarro 2021,
/// doi:10.1093/mnras/stab1215), over what was there at infall. It shrinks
/// faster than it thins, so it grows denser as it loses more and at last
/// holds against the pull it is in: a cusp is never wholly undone by a steady
/// tide (Errani et al. 2022, doi:10.1093/mnras/stac476). One table for every
/// halo, in scale radii: a row for each place of the cut, then one uncut.
struct CutHalo {
    ratio: Vec<f64>,
}

/// The table's ends, as logarithms, and its points: the cut from a hundredth
/// to three hundred times r_s, the radius from a thousandth to sixty times.
const CUT_FROM: f64 = -4.605_170_185_988_091;
const CUT_TO: f64 = 5.703_782_474_656_201;
const CUT_N: usize = 32;
const OUT_FROM: f64 = -6.907_755_278_982_137;
const OUT_TO: f64 = 4.094_344_562_222_1;
const OUT_N: usize = 64;

/// The place of `x` scale radii between the table's radii, and how far to the
/// next.
// plumbing: finding a place in a table evenly spaced in the logarithm.
fn out_at(x: f64) -> (usize, f64) {
    let u = (m::ln(x.max(1.0e-300)) - OUT_FROM) / (OUT_TO - OUT_FROM);
    let u = u.clamp(0.0, 1.0) * (OUT_N - 1) as f64;
    let i = (m::floor(u) as usize).min(OUT_N - 2);
    (i, u - i as f64)
}

impl CutHalo {
    fn of_physics() -> std::sync::Arc<CutHalo> {
        sse_physics::memo("infall.cut_halo", CutHalo::new)
    }

    fn new() -> CutHalo {
        let left = sse_physics::law("sse.galaxy.stripped_halo").unwrap_or_else(|e| panic!("{e}"));
        let step = (OUT_TO - OUT_FROM) / (OUT_N - 1) as f64;
        let mut ratio = Vec::with_capacity((CUT_N + 1) * OUT_N);
        for j in 0..CUT_N {
            let cut = m::exp(CUT_FROM + (CUT_TO - CUT_FROM) * j as f64 / (CUT_N - 1) as f64);
            // ∫ H x / (1 + x)² dx and the same without H, trapezium in ln x;
            // inside the first point both go as x².
            let mut last = (0.0, 0.0);
            let (mut now, mut then) = (0.0, 0.0);
            for i in 0..OUT_N {
                let x = m::exp(OUT_FROM + step * i as f64);
                let was = x * x / ((1.0 + x) * (1.0 + x));
                let is = was * left.run1(&[x, cut]).unwrap_or_else(|e| panic!("{e}"));
                if i == 0 {
                    (now, then) = (0.5 * is, 0.5 * was);
                } else {
                    now += 0.5 * step * (is + last.0);
                    then += 0.5 * step * (was + last.1);
                }
                last = (is, was);
                ratio.push(now / then);
            }
        }
        ratio.resize((CUT_N + 1) * OUT_N, 1.0);
        CutHalo { ratio }
    }

    /// Row `j` at the place `at` between its radii.
    fn row(&self, j: usize, (i, f): (usize, f64)) -> f64 {
        let k = j * OUT_N + i;
        self.ratio[k] + f * (self.ratio[k + 1] - self.ratio[k])
    }
}

/// The mass inside a radius of one halo that has lost part of its own: how
/// far its cut has come follows from the share still bound.
struct Loosened {
    /// Its mass (its stars left out) and scale radius at infall, and the NFW
    /// sum to its edge.
    m0: f64,
    rs: f64,
    mu_c: f64,
    cut: std::sync::Arc<CutHalo>,
    /// The share still bound at each row of the table, least first, up to
    /// the whole halo.
    bound: Vec<f64>,
}

impl Loosened {
    fn new(b: &Body, m0: f64) -> Loosened {
        let c = b.concentration.max(1.0e-3);
        let cut = CutHalo::of_physics();
        let edge = out_at(c);
        Loosened {
            m0,
            rs: b.r200_kpc / c,
            mu_c: nfw_mu(b.concentration),
            bound: (0..=CUT_N).map(|j| cut.row(j, edge)).collect(),
            cut,
        }
    }

    /// What is inside `x` scale radii over what was at infall, when `bound`
    /// of its mass is left.
    fn share_of(&self, x: f64, bound: f64) -> f64 {
        let j = self.bound.partition_point(|b| *b <= bound).clamp(1, CUT_N) - 1;
        let (from, to) = (self.bound[j], self.bound[j + 1]);
        let w = ((bound - from) / (to - from)).clamp(0.0, 1.0);
        let at = out_at(x);
        let (near, far) = (self.cut.row(j, at), self.cut.row(j + 1, at));
        near + w * (far - near)
    }

    /// Its mass inside `r` kpc when `mass` of it is still bound.
    fn inside(&self, r: f64, mass: f64) -> f64 {
        let x = r / self.rs;
        (self.m0 * nfw_mu(x) / self.mu_c * self.share_of(x, mass / self.m0)).min(mass)
    }
}

/// How much of a halo a jolt leaves bound (the block `sse.galaxy.jolt_kept`:
/// van den Bosch et al. 2018, doi:10.1093/mnras/stx2956), by the heat over
/// its binding energy.
fn unshaken() -> impl Fn(f64) -> f64 {
    let kept = sse_physics::law("sse.galaxy.jolt_kept").unwrap_or_else(|e| panic!("{e}"));
    move |heat| kept.run1(&[heat]).unwrap_or_else(|e| panic!("{e}"))
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Where a rising law reaches the share `u` of the way from `lo` to `hi`.
// plumbing: finds the place by halving.
pub(crate) fn where_share(below: impl Fn(f64) -> f64, lo: f64, hi: f64, u: f64) -> f64 {
    let (a, b) = (below(lo), below(hi));
    let (mut lo, mut hi) = (lo, hi);
    for _ in 0..40 {
        let mid = 0.5 * (lo + hi);
        if below(mid) < a + u * (b - a) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

/// One law of the fall with everything but its first input fixed.
fn of_first(law: Result<sse_physics::Law, String>, rest: &[f64]) -> impl Fn(f64) -> f64 {
    let ins: Vec<Option<f64>> = core::iter::once(None)
        .chain(rest.iter().map(|x| Some(*x)))
        .collect();
    let held = law
        .and_then(|l| l.fixed(&ins))
        .unwrap_or_else(|e| panic!("{e}"));
    move |x| {
        let mut out = [0.0];
        held.run_into(&[x], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out[0]
    }
}

/// A body's speed over the host's and the share of it that points at the
/// middle, from two unit draws, for its mass over the host's.
fn drawn(op: &OrbitParams, ratio: f64, u: [f64; 2]) -> [f64; 2] {
    let row = op
        .falls
        .iter()
        .find(|r| ratio < r.under)
        .or(op.falls.last())
        .expect("the pack lists how companions fall in");
    let width = sse_physics::run("sse.gas.voigt_width", &[row.speed_round, row.speed_wings])
        .unwrap_or_else(|e| panic!("{e}"));
    let slower = of_first(
        sse_physics::law("sse.galaxy.infall_speed_share"),
        &[row.speed, width[0], width[1]],
    );
    let gentler = of_first(
        sse_physics::law("sse.galaxy.infall_headlong_share"),
        &[row.headlong],
    );
    [
        where_share(slower, 0.5, 2.0, u[0]),
        where_share(gentler, 0.0, 1.0, u[1]),
    ]
}

/// Place a body at infall: on the host's r200 at that time, in the
/// direction (`u_cos`, `u_phi`), moving inward at `u_speed` of the host's
/// virial speed with `u_radial` choosing the radial share and `u_turn` the
/// direction of the sideways part. All `u` are unit draws.
#[allow(clippy::too_many_arguments)]
pub fn infall(
    c: &Cosmology,
    gp: &GalaxyParams,
    op: &OrbitParams,
    host_mass_at_infall: f64,
    address: &str,
    mass_msun: f64,
    z_infall: f64,
    t_infall_gyr: f64,
    u: [f64; 5],
    grip: Option<Grip>,
) -> Body {
    let a = 1.0 / (1.0 + z_infall);
    let (r200, v200) = gp.virial(c, host_mass_at_infall, a);
    let (sr200, _) = gp.virial(c, mass_msun, a);
    let cos_t = 2.0 * u[0] - 1.0;
    let sin_t = m::sqrt((1.0 - cos_t * cos_t).max(0.0));
    let phi = 2.0 * m::PI * u[1];
    let n = [sin_t * m::cos(phi), sin_t * m::sin(phi), cos_t];
    let pos = [n[0] * r200, n[1] * r200, n[2] * r200];
    let [speed, rad] = drawn(op, mass_msun / host_mass_at_infall.max(1.0), [u[2], u[3]]);
    let v = v200 * kms() * speed;
    let side = m::sqrt((1.0 - rad * rad).max(0.0));
    // Two directions at right angles to n.
    let e1 = if n[2].abs() < 0.9 {
        let k = m::sqrt(n[0] * n[0] + n[1] * n[1]);
        [-n[1] / k, n[0] / k, 0.0]
    } else {
        let k = m::sqrt(n[1] * n[1] + n[2] * n[2]);
        [0.0, -n[2] / k, n[1] / k]
    };
    let e2 = [
        n[1] * e1[2] - n[2] * e1[1],
        n[2] * e1[0] - n[0] * e1[2],
        n[0] * e1[1] - n[1] * e1[0],
    ];
    let turn = 2.0 * m::PI * u[4];
    let (ct, st) = (m::cos(turn), m::sin(turn));
    let vel = [
        v * (-rad * n[0] + side * (ct * e1[0] + st * e2[0])),
        v * (-rad * n[1] + side * (ct * e1[1] + st * e2[1])),
        v * (-rad * n[2] + side * (ct * e1[2] + st * e2[2])),
    ];
    Body {
        address: address.to_string(),
        t_infall_gyr,
        mass_msun,
        concentration: concentration_dm14(mass_msun, z_infall, c.h),
        r200_kpc: sr200,
        pos_kpc: pos,
        vel_kpc_gyr: vel,
        grip,
    }
}

/// What became of a body, read at a time.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Fate {
    pub address: String,
    pub t_gyr: f64,
    pub pos_kpc: [f64; 3],
    pub vel_kpc_gyr: [f64; 3],
    pub r_kpc: f64,
    /// Bound dark matter over its infall mass.
    pub dark_kept: f64,
    /// Stars kept over its stars at infall.
    pub stars_kept: f64,
    /// Heat from disc passes over its binding energy.
    pub heat: f64,
    /// How far it tipped its host's disc over since its last pass, degrees
    /// (AM3).
    #[serde(skip)]
    pub last_tip_deg: f64,
    /// When its star formation stopped, if it has: its own galaxy says
    /// (`feed::members`).
    pub quench_gyr: Option<f64>,
    /// When it reached the centre, if it has.
    pub merged_gyr: Option<f64>,
    /// When it was torn apart, if it has been.
    pub disrupted_gyr: Option<f64>,
    pub pericentres: u32,
    pub peri_kpc: f64,
    pub apo_kpc: f64,
    pub disc_passes: u32,
    pub step_gyr: f64,
    pub steps: u64,
    /// Read off the results (design 7.3): `satellite`, `being torn apart`,
    /// `stream`, `shell`, `mixed remains`, `merged`. A thing can be two.
    pub labels: Vec<String>,
    /// Where it was at each host slice from infall on: (Gyr, kpc).
    pub track: Vec<(f64, [f64; 3])>,
    /// Its stars kept (over those at infall) at each point of `track`.
    pub kept: Vec<f64>,
    /// Its bound mass over that at infall at each point of `track` (UR3: the
    /// dark part of a galaxy's node; not sent).
    #[serde(skip)]
    pub bound: Vec<f64>,
    /// Where it was every `path_gyr` (GH4 draws streams along it; not sent).
    #[serde(skip)]
    pub path: Vec<(f64, [f64; 3])>,
    /// How fast it was going at each point of `path`, kpc/Gyr (not sent).
    #[serde(skip)]
    pub path_v: Vec<[f64; 3]>,
    /// The stars that left, in batches that set off together (not sent).
    #[serde(skip)]
    pub leaving: Vec<Leaving>,
    /// What its gas went through (`feed::members` takes it; not sent).
    #[serde(skip)]
    pub pushes: Vec<Push>,
    /// Each closest approach and each pass through the disc while bound
    /// (GH3 reads the host's responses off these).
    pub passes: Vec<Pass>,
}

/// Stars a body lost together: a batch, let go where the loss was fastest,
/// which is close to the nearest approach (Johnston 1998 lets them go at the
/// nearest approach itself). A new one starts every `BATCH_SHARE` of the
/// body's stars or `slice_gyr`, so stars lost early keep their early orbit
/// though the body sinks on.
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Leaving {
    /// They left evenly between these times (seconds after it fell in).
    pub starts_s: f64,
    pub ends_s: f64,
    /// When they were let go.
    pub leaves_s: f64,
    /// Share of the body's stars at infall.
    pub share: f64,
    pub pos_kpc: [f64; 3],
    pub vel_kms: [f64; 3],
    /// The body's mass inside the outermost stars it still held then, where
    /// the next to go sit (its tidal radius, or further out when it plunges
    /// faster than it can shed them), and the host's inside its distance.
    pub held_msun: f64,
    pub host_inside_msun: f64,
    /// They were let go as the body came apart, not pulled off a body that
    /// went on.
    pub torn: bool,
}

/// What became of a satellite.
pub const TORN: &str = "torn apart";
pub const MERGED: &str = "merged";
pub const SURVIVES: &str = "survives";

/// The most of a body's stars in one batch, unless it comes apart at once.
const BATCH_SHARE: f64 = 0.05;

impl Leaving {
    /// The share of the body's stars out in this batch `t` seconds after it fell in.
    pub fn out_by(&self, t: f64) -> f64 {
        if t >= self.ends_s {
            self.share
        } else if t <= self.starts_s {
            0.0
        } else {
            self.share * (t - self.starts_s) / (self.ends_s - self.starts_s)
        }
    }
}

/// Where something is, kpc, and how fast it goes, kpc/Gyr.
pub type Motion = ([f64; 3], [f64; 3]);

/// Between two points of a path with their speeds (cubic Hermite).
// plumbing: interpolation.
pub(crate) fn between(a: (f64, Motion), b: (f64, Motion), t: f64) -> Motion {
    let h = b.0 - a.0;
    if h <= 0.0 {
        return a.1;
    }
    let u = ((t - a.0) / h).clamp(0.0, 1.0);
    let (u2, u3) = (u * u, u * u * u);
    let (mut x, mut v) = ([0.0; 3], [0.0; 3]);
    for k in 0..3 {
        let (p, q, m0, m1) = (a.1 .0[k], b.1 .0[k], h * a.1 .1[k], h * b.1 .1[k]);
        x[k] = (2.0 * u3 - 3.0 * u2 + 1.0) * p
            + (u3 - 2.0 * u2 + u) * m0
            + (3.0 * u2 - 2.0 * u3) * q
            + (u3 - u2) * m1;
        v[k] = ((6.0 * u2 - 6.0 * u) * (p - q)
            + (3.0 * u2 - 4.0 * u + 1.0) * m0
            + (3.0 * u2 - 2.0 * u) * m1)
            / h;
    }
    (x, v)
}

impl Fate {
    /// When it reaches the middle, if it does.
    pub fn merges(&self) -> Option<f64> {
        self.merged_gyr
    }

    /// Where it ends up and how it moves, if it never reached the middle.
    pub fn motion(&self) -> Option<Motion> {
        let there = (self.pos_kpc, self.vel_kpc_gyr);
        self.merges().is_none().then_some(there)
    }

    /// The same fall seen from a turned frame.
    // plumbing: turns every place and speed.
    pub fn turned(&mut self, q: &crate::axis::Turn) {
        for x in [&mut self.pos_kpc, &mut self.vel_kpc_gyr] {
            *x = q.of(*x);
        }
        for p in self.track.iter_mut().chain(&mut self.path) {
            p.1 = q.of(p.1);
        }
        for v in &mut self.path_v {
            *v = q.of(*v);
        }
        for l in &mut self.leaving {
            (l.pos_kpc, l.vel_kms) = (q.of(l.pos_kpc), q.of(l.vel_kms));
        }
    }

    /// Read each pass against the way the disc leaned then: how far it went
    /// round with the disc.
    // plumbing: the angle between two arrows.
    pub fn faces(&mut self, axis: &crate::axis::Axis) {
        for k in 0..self.passes.len() {
            let t = self.passes[k].date();
            if let Some((x, v)) = self.motion_at(t) {
                let turns = crate::tails::cross(x, v);
                let l = m::sqrt(dot(turns, turns));
                if l > 0.0 {
                    self.passes[k].prograde = dot(turns, axis.at(t)) / l;
                }
            }
        }
    }

    /// When it stopped being a satellite and how: torn apart, merged, or (at
    /// the end of its follow) neither yet.
    pub fn ended(&self) -> (f64, &'static str) {
        match (self.disrupted_gyr, self.merges()) {
            (Some(d), m) if m.is_none_or(|m| d <= m) => (d, TORN),
            (_, Some(m)) => (m, MERGED),
            _ => (self.t_gyr, SURVIVES),
        }
    }

    /// Where it was and how fast it went at `t`, on its whole path, bound or not.
    pub fn motion_at(&self, t: f64) -> Option<Motion> {
        let p = &self.path;
        let i = p.partition_point(|q| q.0 <= t);
        let at = |i: usize| Some((p.get(i)?.0, (p[i].1, *self.path_v.get(i)?)));
        let a = at(i.max(1) - 1)?;
        Some(between(a, at(i.max(1)).unwrap_or(a), t))
    }

    /// The slice `t` falls in and how far through it is; the last slice of a
    /// torn body ends when it came apart.
    fn slice_at(&self, t: f64) -> (usize, f64) {
        let i = self.track.partition_point(|q| q.0 <= t).max(1) - 1;
        let Some(next) = self.track.get(i + 1) else {
            return (i, 0.0);
        };
        let from = self.track[i].0;
        let until = next.0.min(self.ended().0);
        let w = if until > from {
            ((t - from) / (until - from)).clamp(0.0, 1.0)
        } else {
            1.0
        };
        (i, w)
    }

    /// Where it was (kpc, the host's frame) and the share of its stars at
    /// infall still bound, at `t` on the galaxy's clock, while it was a
    /// satellite: from infall until it merged, was torn apart or the follow
    /// ended (UR2b: the satellites in a galaxy's light).
    pub fn bound_at(&self, t: f64) -> Option<([f64; 3], f64)> {
        let first = self.track.first()?;
        let (end, how) = self.ended();
        if t < first.0 || t > end || (t >= end && how != SURVIVES) {
            return None;
        }
        let at = self.motion_at(t)?.0;
        let since = (t - first.0) * GYR;
        let kept = 1.0 - self.leaving.iter().map(|l| l.out_by(since)).sum::<f64>();
        (kept > 0.0).then_some((at, kept))
    }

    /// The share of its mass at infall still bound at `t`, over the same span
    /// as `bound_at`, whether or not any star lights it.
    pub fn bound_mass_at(&self, t: f64) -> f64 {
        let (i, w) = self.slice_at(t);
        let a = self.bound.get(i).copied().unwrap_or(self.dark_kept);
        let b = self.bound.get(i + 1).copied().unwrap_or(a);
        a + w * (b - a)
    }
}

/// The orbit of something let go in the host: no drag, no mass of its own.
/// One lap in and out is followed; in a round host every lap after it is the
/// same one turned about the orbit's axis. The host's growth since is left
/// out (fudge row).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Coast {
    /// Nearest and farthest distance, kpc, the time from one nearest approach
    /// to the next, seconds, and the mean speed, kpc/Gyr.
    pub peri_kpc: f64,
    pub apo_kpc: f64,
    pub period_s: f64,
    pub speed: f64,
    /// Its axis (a unit vector) and how far round each lap is from the last,
    /// radians.
    axis: [f64; 3],
    turn: f64,
    /// The first lap at even steps.
    lap: Vec<Motion>,
}

/// Points kept on a lap.
const LAP_POINTS: usize = 48;

impl Coast {
    /// Its axis, how far round each lap is from the last (radians), and the
    /// first lap at even steps (kpc, kpc/Gyr): what `at` reads.
    pub fn table(&self) -> ([f64; 3], f64, &[Motion]) {
        (self.axis, self.turn, &self.lap)
    }

    /// Where it is `s` seconds after it was let go.
    // plumbing: reading a table, and a turn about an axis (Rodrigues).
    pub fn at(&self, s: f64) -> [f64; 3] {
        if self.lap.len() < 2 {
            return self.lap.first().map_or([0.0; 3], |p| p.0);
        }
        // plumbing: the lap's speeds are per Gyr.
        let (s, period) = (s.max(0.0) / GYR, self.period_s / GYR);
        let step = period / LAP_POINTS as f64;
        let laps = m::floor(s / period);
        let into = s - laps * period;
        let i = (m::floor(into / step) as usize).min(LAP_POINTS - 1);
        let t = step * i as f64;
        let x = between((t, self.lap[i]), (t + step, self.lap[i + 1]), into).0;
        let (c, n) = (m::cos(laps * self.turn), m::sin(laps * self.turn));
        let k = cross(self.axis, x);
        [0, 1, 2].map(|j| c * x[j] + n * k[j])
    }
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// Follow something let go at `t0` until it has gone once in and out.
// plumbing: the same leapfrog as `follow_with`, with the host's pull alone.
pub fn coast(host: &Host, t0: f64, (x0, v0): Motion, op: &OrbitParams) -> Coast {
    let dt = step_from(host, t0, (x0, v0), op);
    let pull = |x: [f64; 3]| {
        let r = m::sqrt(dot(x, x)).max(1.0e-6);
        let g = host.at(t0, r).pull / r;
        [-g * x[0], -g * x[1], -g * x[2]]
    };
    let (mut x, mut v, mut t, mut a) = (x0, v0, 0.0, pull(x0));
    let r0 = m::sqrt(dot(x, x));
    let (mut lo, mut hi, mut way) = (r0, r0, 0.0);
    // Three turning points, and the time from the first to the third.
    let mut turns: Vec<f64> = vec![];
    let mut out = dot(x, v);
    let mut went: Vec<(f64, Motion)> = vec![(t, (x, v))];
    // An orbit slower than this is taken as going round once in it.
    let slowest = 20.0;
    while turns.len() < 3 && t < slowest {
        for k in 0..3 {
            v[k] += 0.5 * dt * a[k];
            x[k] += dt * v[k];
        }
        t += dt;
        a = pull(x);
        for k in 0..3 {
            v[k] += 0.5 * dt * a[k];
        }
        way += dt * m::sqrt(dot(v, v));
        let r = m::sqrt(dot(x, x));
        (lo, hi) = (lo.min(r), hi.max(r));
        let now = dot(x, v);
        if (now > 0.0) != (out > 0.0) {
            turns.push(t - dt * now / (now - out));
        }
        out = now;
        went.push((t, (x, v)));
    }
    let period = if turns.len() == 3 {
        turns[2] - turns[0]
    } else {
        t
    };
    let read = |s: f64| {
        let i = went.partition_point(|w| w.0 <= s).clamp(1, went.len() - 1);
        between(went[i - 1], went[i], s)
    };
    let lap: Vec<Motion> = (0..=LAP_POINTS)
        .map(|k| read(period * k as f64 / LAP_POINTS as f64))
        .collect();
    let l = cross(x0, v0);
    let size = m::sqrt(dot(l, l)).max(1.0e-300);
    let axis = l.map(|c| c / size);
    let end = lap[LAP_POINTS].0;
    let turn = m::atan2(dot(cross(x0, end), axis), dot(x0, end));
    Coast {
        peri_kpc: lo,
        apo_kpc: hi,
        period_s: period * GYR,
        speed: way / t,
        axis,
        turn,
        lap,
    }
}

/// One close moment of an orbit: a closest approach or a pass through the
/// host's disc plane inside the disc's reach.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Pass {
    pub t_gyr: f64,
    /// `true` for a crossing of the disc plane, `false` for a closest approach.
    pub disc: bool,
    pub r_kpc: f64,
    /// Distance from the axis in the disc plane.
    pub big_r_kpc: f64,
    pub speed_kms: f64,
    /// Speed across the disc plane.
    pub vz_kms: f64,
    /// Angular momentum along the disc's spin (+z) over its size: +1 with
    /// the disc's turning, −1 against it.
    pub prograde: f64,
    /// Bound mass then.
    pub bound_msun: f64,
    /// The host's circular speed and mass inside r then.
    pub v_c_kms: f64,
    pub host_inside_msun: f64,
    pub disc_msun: f64,
    pub disc_kpc: f64,
    /// Of a pass through the disc: the body's mass over the host's, both
    /// inside `BRIGHT_SCALES` disc scale lengths, and the speed of a circular
    /// orbit there over the body's own.
    pub inner_share: f64,
    pub slowness: f64,
    /// How far it tipped the disc over, degrees (AM3).
    #[serde(default)]
    pub tips_deg: f64,
}

impl Pass {
    /// When it was, on the galaxy's clock.
    pub fn date(&self) -> f64 {
        self.t_gyr
    }
}

impl Body {
    /// When it starts, from where and how fast.
    pub fn starts(&self) -> (f64, Motion) {
        (self.t_infall_gyr, (self.pos_kpc, self.vel_kpc_gyr))
    }

    /// The same body starting from another place at another speed.
    pub fn starting(mut self, (x, v): Motion) -> Body {
        (self.pos_kpc, self.vel_kpc_gyr) = (x, v);
        self
    }
}

/// Where a disc is at its brightest for its size: an exponential disc's own
/// circular speed peaks 2.2 scale lengths out (Freeman 1970).
const BRIGHT_SCALES: f64 = 2.2;

/// The step a body takes, from its own orbit near closest approach in the
/// host at infall (cut 2): a function of the body alone.
pub fn step_for(host: &Host, b: &Body, op: &OrbitParams) -> f64 {
    let (t, motion) = b.starts();
    step_from(host, t, motion, op)
}

fn step_from(host: &Host, t: f64, (x0, v0): Motion, op: &OrbitParams) -> f64 {
    let r0 = m::sqrt(dot(x0, x0));
    let v2 = dot(v0, v0);
    let e = 0.5 * v2 + host.at(t, r0).phi;
    let lx = x0[1] * v0[2] - x0[2] * v0[1];
    let ly = x0[2] * v0[0] - x0[0] * v0[2];
    let lz = x0[0] * v0[1] - x0[1] * v0[0];
    let l2 = lx * lx + ly * ly + lz * lz;
    // Closest approach: 2(E − Φ(r)) r² = L², bisected in ln r below r0.
    let f = |r: f64| 2.0 * (e - host.at(t, r).phi) * r * r - l2;
    let (mut lo, mut hi) = (m::ln(1.0e-3), m::ln(r0));
    if f(m::exp(lo)) > 0.0 {
        hi = lo;
    } else {
        for _ in 0..50 {
            let mid = 0.5 * (lo + hi);
            if f(m::exp(mid)) < 0.0 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
    }
    let rp = m::exp(hi);
    let vp = m::sqrt((2.0 * (e - host.at(t, rp).phi)).max(1.0e-12));
    (rp / vp / op.steps_near_peri).clamp(op.step_range_gyr[0], op.step_range_gyr[1])
}

/// Follow a body from its infall to `t_to` under the four processes.
pub fn follow(host: &Host, b: &Body, t_to: f64, op: &OrbitParams) -> Fate {
    follow_with(host, b, t_to, op, true)
}

/// As [`follow`]; `processes` false gives the bare orbit (tests).
pub fn follow_with(host: &Host, b: &Body, t_to: f64, op: &OrbitParams, processes: bool) -> Fate {
    let drag = DragTable::new();
    let g = host.g();
    let dt = step_for(host, b, op);
    let (mut t, (mut x, mut v)) = b.starts();
    let m0 = b.mass_msun;
    // Its stars lie in an exponential disc of the galaxy's own scale, the rest
    // of it in its halo. Deep in, the stars hold themselves together.
    let stars0 = b.grip.map_or(0.0, |gr| gr.stars_msun.clamp(0.0, 0.5 * m0));
    let dark0 = m0 - stars0;
    let halo = Loosened::new(b, dark0);
    let unshaken = unshaken();
    let star_scale = b.grip.map(|gr| gr.disc_kpc.max(1.0e-3));
    // The share of its stars inside r at infall: 1 − (1 + x) e^(−x), x = r / R_d.
    let within = |r: f64| {
        star_scale.map_or(1.0, |rd| {
            let x = r / rd;
            1.0 - (1.0 + x) * m::exp(-x)
        })
    };
    // Its mass inside r with `dark` of its halo and `held` of its stars left.
    let inside_of =
        |r: f64, dark: f64, held: f64| halo.inside(r, dark) + stars0 * within(r).min(held);
    let mut dark = dark0;
    let mut held = 1.0_f64;
    // Its tidal radius, and its mass inside that.
    let mut rt = b.r200_kpc;
    let mut inside_rt = m0;
    let mut heat = 0.0;
    let mut pushes: Vec<Push> = vec![];
    let calm = |at: f64| Push {
        at,
        wind: 0.0,
        reach: f64::INFINITY,
        gone: 0.0,
    };
    let mut push = calm(t);
    let mut merged = None;
    let mut disrupted = None;
    let (mut peri_n, mut passes_n) = (0u32, 0u32);
    let r_start = m::sqrt(dot(x, x));
    let (mut peri, mut apo) = (r_start, r_start);
    let mut track = vec![(t, x)];
    let mut path = vec![(t, x)];
    let mut path_v = vec![v];
    let mut leaving: Vec<Leaving> = vec![];
    // The batch leaving now, its fastest loss so far, and the stars left.
    let mut batch = Leaving::default();
    let mut fastest = 0.0;
    let mut k_last = 1.0;
    // What has come loose in about the last orbit and still goes along with it.
    let mut near = 0.0;
    let mut next_path = t + op.path_gyr;
    let mut passes: Vec<Pass> = vec![];
    let kms_k = kms();
    let pass_at =
        |t: f64, disc: bool, x: [f64; 3], v: [f64; 3], (dark, held): (f64, f64), h: &Here| {
            let r = m::sqrt(dot(x, x));
            let s = m::sqrt(dot(v, v));
            let up = host.axis.at(t);
            let off = dot(x, up);
            let turns = crate::tails::cross(x, v);
            let l = m::sqrt(dot(turns, turns));
            let (inner_share, slowness) = if disc {
                let edge = (BRIGHT_SCALES * h.disc_kpc).max(1.0e-3);
                let there = host.at(t, edge).mass.max(1.0);
                (
                    inside_of(edge, dark, held) / there,
                    m::sqrt(g * there / edge) / s.max(1.0e-9),
                )
            } else {
                (0.0, 0.0)
            };
            Pass {
                t_gyr: t,
                disc,
                inner_share,
                slowness,
                r_kpc: r,
                big_r_kpc: m::sqrt((r * r - off * off).max(0.0)),
                speed_kms: s / kms_k,
                vz_kms: dot(v, up).abs() / kms_k,
                prograde: if l > 0.0 { dot(turns, up) / l } else { 0.0 },
                tips_deg: 0.0,
                bound_msun: dark + stars0 * held,
                v_c_kms: m::sqrt(g * h.mass.max(0.0) / r.max(1.0e-6)) / kms_k,
                host_inside_msun: h.mass,
                disc_msun: h.disc_msun,
                disc_kpc: h.disc_kpc,
            }
        };
    // GH4: stars outside the tidal radius leave, at the same rate as the
    // dark matter outside it, and a star once lost stays lost. Deep in its
    // dark halo they go only once most of the dark matter has (Peñarrubia,
    // Navarro and McConnachie 2008). With no stellar scale (a body with no
    // galaxy), F46's share of the dark matter stands in.
    let kept_of = |held: f64, dark: f64, gone: bool| {
        if gone {
            0.0
        } else if star_scale.is_some() {
            held
        } else {
            (dark / dark0 / op.stars_leave_below).min(1.0)
        }
    };
    let mut kept = vec![1.0];
    let mut bound_mass = vec![1.0];
    let slice = op.slice_gyr;
    let mut next_slice = t + slice;
    let mut steps = 0u64;
    // Acceleration: the host's pull, and the drag while bound.
    let accel = |x: [f64; 3], v: [f64; 3], t: f64, mass: f64, bound: bool| -> ([f64; 3], Here) {
        let r = m::sqrt(dot(x, x)).max(1.0e-6);
        let h = host.at(t, r);
        let mut a = [-h.pull * x[0] / r, -h.pull * x[1] / r, -h.pull * x[2] / r];
        if processes && bound {
            let s = m::sqrt(dot(v, v)).max(1.0e-9);
            let xx = s / (std::f64::consts::SQRT_2 * h.sigma.max(1.0e-9));
            let ln_l = op.drag * m::ln(1.0 + h.mass / mass.max(1.0));
            let k = 4.0 * m::PI * g * g * mass * h.rho * ln_l * drag.at(xx) / (s * s * s);
            a[0] -= k * v[0];
            a[1] -= k * v[1];
            a[2] -= k * v[2];
        }
        (a, h)
    };
    let mut bound = true;
    let (mut a, _) = accel(x, v, t, m0, bound);
    let mut r_prev = r_start;
    let mut dr_prev = -1.0;
    // How far out its outermost stars are: for a disc of stars, the radius
    // that holds `held` of them.
    // plumbing: an exponential disc's mass inside a radius, turned round by
    // halving.
    let edge = |held: f64, rt: f64| {
        let Some(rd) = star_scale else {
            return rt;
        };
        let (mut lo, mut hi) = (0.0, 20.0);
        for _ in 0..30 {
            let y = 0.5 * (lo + hi);
            if 1.0 - (1.0 + y) * m::exp(-y) < held {
                lo = y;
            } else {
                hi = y;
            }
        }
        rt.max(hi * rd)
    };
    while t < t_to && merged.is_none() {
        let h = (t_to - t).min(dt);
        let mass = dark + stars0 * held;
        // Kick, drift, kick.
        for k in 0..3 {
            v[k] += 0.5 * h * a[k];
        }
        let up = host.axis.at(t + h);
        let z_before = dot(x, up);
        for k in 0..3 {
            x[k] += h * v[k];
        }
        t += h;
        steps += 1;
        // The host here is read once a step, at the new position (the drag
        // uses the half-kicked speed, as kick-drift-kick does).
        let (a_new, here) = accel(x, v, t, mass + op.debris_drags * near, bound);
        a = a_new;
        for k in 0..3 {
            v[k] += 0.5 * h * a[k];
        }
        let r = m::sqrt(dot(x, x));
        // Closest and farthest approach.
        let dr = r - r_prev;
        if dr_prev < 0.0 && dr >= 0.0 {
            peri_n += 1;
            peri = peri.min(r_prev);
            if processes && bound {
                passes.push(pass_at(t, false, x, v, (dark, held), &here));
            }
        }
        if dr_prev > 0.0 && dr <= 0.0 {
            apo = apo.max(r_prev);
        }
        r_prev = r;
        if dr != 0.0 {
            dr_prev = dr;
        }
        if r < op.merge_radius_frac * here.r200 {
            merged = Some(t);
            peri = peri.min(r);
        }
        if processes && bound {
            // Tidal radius (King 1962), with the pull outward of its own
            // circling: r_t = r (m(<r_t) / ((2 − dlnM/dlnr + v_t²/v_c²)
            // M(<r)))^(1/3), one fixed-point step a step from the last one (it
            // moves slowly next to the step, so it follows the root closely).
            let v_r = dot(x, v) / r.max(1.0e-6);
            let v_c2 = g * here.mass.max(1.0) / r.max(1.0e-6);
            let circling = (dot(v, v) - v_r * v_r).max(0.0) / v_c2;
            let denom = ((2.0 - here.slope + circling).max(1.0e-3) * here.mass).max(1.0);
            rt = r * m::cbrt(inside_rt / denom);
            // The host's dynamical time here, √(3π / 16 G ρ̄(<r)): a quarter
            // of a circular orbit (Jiang et al. 2021). First order in the
            // step: the share gone in one is small.
            let t_dyn = 0.5 * m::PI * m::sqrt(r * r * r / (g * here.mass.max(1.0)));
            let gone = (op.strip_alpha * h / t_dyn).min(1.0);
            let (dark_in, held_in) = (halo.inside(rt, dark), within(rt).min(held));
            inside_rt = dark_in + stars0 * held_in;
            let had = dark + stars0 * held;
            dark -= (dark - dark_in).max(0.0) * gone;
            if star_scale.is_some() {
                held -= (held - held_in) * gone;
            }
            near = near * m::exp(-0.25 * h / t_dyn) + had - (dark + stars0 * held);
            push.wind = push.wind.max(here.hot * dot(v, v));
            push.reach = push.reach.min(rt);
            push.gone = 1.0 - (1.0 - push.gone) * (1.0 - gone);
            // A pass through the disc (impulsive heating, design 7.3).
            let z = dot(x, up);
            let big_r = m::sqrt((r * r - z * z).max(0.0));
            if z_before * z < 0.0 && big_r < op.disc_reach * here.disc_kpc {
                passes_n += 1;
                passes.push(pass_at(t, true, x, v, (dark, held), &here));
                let sigma_d = here.disc_msun / (2.0 * m::PI * here.disc_kpc * here.disc_kpc)
                    * m::exp(-big_r / here.disc_kpc);
                let g_m = 2.0 * m::PI * g * sigma_d;
                // The radius that holds a share of what is still bound.
                let mass = dark + stars0 * held;
                let holding = |share: f64| {
                    let (mut lo, mut hi) = (0.0, b.r200_kpc);
                    for _ in 0..40 {
                        let y = 0.5 * (lo + hi);
                        if inside_of(y, dark, held) < share * mass {
                            lo = y;
                        } else {
                            hi = y;
                        }
                    }
                    hi
                };
                let rh = holding(0.5);
                let vz = dot(v, up).abs().max(1.0e-6);
                let de = 2.0 * g_m * g_m * rh * rh / (3.0 * vz * vz);
                let bind = 0.5 * g * mass / rh.max(1.0e-6);
                let jolt = de / bind.max(1.0e-30);
                heat += jolt;
                // It frees the outermost, which it heats most (∝ r²) and
                // which are held least.
                let kept = unshaken(jolt);
                let out = holding(kept);
                dark = dark.min(halo.inside(out, dark));
                pushes.push(Push {
                    reach: out,
                    gone: 1.0,
                    ..calm(t)
                });
                if star_scale.is_some() {
                    held = held.min(within(out));
                }
            }
            if dark + stars0 * held < op.disrupt_below * m0 {
                disrupted = Some(t);
                bound = false;
            }
            if t - push.at >= WHILE || !bound {
                pushes.push(Push { at: t, ..push });
                push = calm(t);
            }
        }
        let k_now = kept_of(held, dark, disrupted.is_some());
        let gone = k_last - k_now;
        let since = (t - track[0].0) * GYR;
        // Coming apart is a batch of its own.
        let torn = disrupted == Some(t);
        if batch.share > 0.0 && torn {
            leaving.push(batch);
            batch = Leaving::default();
            fastest = 0.0;
        }
        if gone > 0.0 {
            if batch.share <= 0.0 {
                batch.starts_s = if torn { since } else { since - h * GYR };
            }
            batch.share += gone;
            batch.ends_s = since;
            if gone > fastest {
                fastest = gone;
                batch.leaves_s = since;
                (batch.pos_kpc, batch.vel_kms) = (x, v.map(|c| c / kms()));
                let out = edge(k_last, rt);
                batch.held_msun = inside_of(out, dark, k_last);
                batch.host_inside_msun = here.mass;
                batch.torn = torn;
            }
        }
        k_last = k_now;
        if batch.share >= BATCH_SHARE
            || (batch.share > 0.0 && since >= batch.starts_s + slice * GYR)
        {
            leaving.push(batch);
            batch = Leaving::default();
            fastest = 0.0;
        }
        if t >= next_path {
            path.push((t, x));
            path_v.push(v);
            next_path += op.path_gyr;
        }
        if t >= next_slice {
            track.push((t, x));
            kept.push(k_now);
            bound_mass.push((dark + stars0 * held) / m0);
            next_slice += slice;
        }
    }
    if path.last().is_some_and(|l| l.0 < t) {
        path.push((t, x));
        path_v.push(v);
    }
    if track.last().is_some_and(|l| l.0 < t) {
        track.push((t, x));
        kept.push(kept_of(held, dark, disrupted.is_some()));
        bound_mass.push((dark + stars0 * held) / m0);
    }
    if batch.share > 0.0 {
        leaving.push(batch);
    }
    let dark_kept = dark / dark0;
    let stars_kept = if disrupted.is_some() {
        0.0
    } else {
        kept_of(held, dark, false)
    };
    let r = m::sqrt(dot(x, x));
    let mut labels = vec![];
    if merged.is_some() {
        labels.push("merged".to_string());
    } else if let Some(td) = disrupted {
        let ratio = if apo > 0.0 { peri / apo } else { 1.0 };
        if t - td > op.mix_gyr {
            labels.push("mixed remains".into());
        } else if ratio < op.shell_below {
            labels.push("shell".into());
        } else {
            labels.push("stream".into());
        }
    } else {
        labels.push(if stars_kept < 1.0 {
            "being torn apart".into()
        } else {
            "satellite".into()
        });
        if stars_kept < 1.0 {
            labels.push("stream".into());
        }
    }
    Fate {
        address: b.address.clone(),
        t_gyr: t,
        pos_kpc: x,
        vel_kpc_gyr: v,
        r_kpc: r,
        dark_kept,
        stars_kept,
        heat,
        last_tip_deg: 0.0,
        quench_gyr: None,
        merged_gyr: merged,
        disrupted_gyr: disrupted,
        pericentres: peri_n,
        peri_kpc: peri,
        apo_kpc: apo,
        disc_passes: passes_n,
        step_gyr: dt,
        steps,
        labels,
        track,
        kept,
        bound: bound_mass,
        path,
        path_v,
        leaving,
        pushes,
        passes,
    }
}

/// The energy per unit mass of a body (tests and the drift bound).
pub fn energy(host: &Host, t: f64, x: [f64; 3], v: [f64; 3]) -> f64 {
    0.5 * dot(v, v) + host.at(t, m::sqrt(dot(x, x))).phi
}

#[cfg(test)]
#[path = "gh2_tests.rs"]
mod gh2_tests;
