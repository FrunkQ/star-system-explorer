//! Gx: one galaxy as a regulated reservoir (galaxy design section 5, stage G3).
//!
//! A small set of rate equations per galaxy, stepped on a fixed grid (default
//! 10 Myr) from z = 20 to now: the "bathtub" or regulator model (Bouche et
//! al. 2010; Lilly et al. 2013; Dave et al. 2012).
//! - Gas supply: the baryon share of what the halo takes in, but a halo too
//!   small to hold gas against the light between galaxies leaves it outside
//!   until it is bigger (`sse.galaxy.gas_falling_in`, `lightest_halo`).
//! - It joins the hot gas round the galaxy, which cools and falls to the disc
//!   (`halo_gas_cools`) unless the black hole keeps it hot (`hole_keeps_hot`).
//! - Star formation where the disc's gas is dense: gas lands where its own
//!   turning holds it and makes stars by the rings' law (`landing`, AM2), so
//!   how fast a galaxy uses its gas up, and how wide its disc is, follow.
//! - Winds lift gas out of the disc into the hot gas (`wind_lifted`), and push
//!   some of the hot gas out of the halo (`wind_thrown_out`), whence it comes
//!   back over billions of years (`wind_comes_back`).
//! - Gas returned by dying stars: an instantaneous fraction R (the delays are
//!   in the rings, section 6).
//! - Metals: a yield per mass formed; winds carry off most of what the stars
//!   driving them made (`wind_metals`).
//! - Mergers stir the disc's stars into the bulge and burn some of its gas at
//!   once (`merger_burst`), by how big the newcomer is and how much gas there is.
//! - Black hole: seeded; it grows with the stars (`hole_grows`) and gorges in
//!   mergers (`hole_gorges`), each galaxy's own a little faster or slower.
//! - Shape: disc scale length from spin and virial radius (Mo, Mao and White
//!   1998, simplified); a major merger moves stars into a bulge and triggers
//!   a starburst; a disc heavy for its halo grows a bar (Efstathiou, Lake and
//!   Negroponte 1982). Morphology is a classification rule over these numbers.

use crate::cosmology::{Cosmology, YEAR_S};
use crate::haloes::Halo;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;

/// G in kpc (km/s)^2 per solar mass.
pub const G_KPC: f64 = sse_core::sheet::GM_SUN / (1e3 * sse_core::sheet::PC) / 1e6;

/// Pack settings (`provides.other.cosmology.galaxy`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GalaxyParams {
    pub step_myr: f64,
    pub z_start: f64,
    /// Reionisation redshift (from G1's epochs).
    pub z_reion: f64,
    /// Above this halo mass satellites sinking in bring the stars from
    /// elsewhere, not the great mergers: 1 / (1 + (M_h / M_hot)^k) goes to 0.
    pub hot_mass: f64,
    pub hot_slope: f64,
    pub return_fraction: f64,
    /// Metal yield per mass of stars formed (all metals).
    pub yield_z: f64,
    /// Smooth ex-situ growth in big haloes: satellites sinking by dynamical
    /// friction bring a fraction of the halo's new mass times a typical
    /// stellar-to-halo ratio, weighted by (1 - hot-halo factor). Massive
    /// galaxies are mostly built this way (Rodriguez-Gomez et al. 2016).
    pub exsitu_fraction: f64,
    pub exsitu_ratio: f64,
    /// Share of its cold gas a companion still holds when it reaches the
    /// middle: what galaxies grown with companions (`feed`) come to, for those
    /// grown alone.
    pub companion_gas: f64,
    pub seed_black_hole: f64,
    /// How far each galaxy's own black hole growth scatters about the average
    /// law, powers of ten (0.45 to 0.65 whatever the date, Guia and Pacucci
    /// 2024, doi:10.3847/2515-5172/ad530c). The law is an average over
    /// galaxies, so the middle one grows its hole slower than that.
    pub black_hole_spread: f64,
    /// How brightly hot gas shines its heat away.
    pub cooling_curve: crate::landing::CoolingCurve,
    /// Gas a near miss turns into stars, times the mass ratio.
    pub pass_burst: f64,
    /// A galaxy counts as quenched below this specific star formation rate, per year.
    pub quenched_ssfr: f64,
    /// Bar instability below this Efstathiou-Lake-Negroponte value.
    pub bar_threshold: f64,
    /// The same measure below which a disc cannot last: its middle becomes
    /// bulge (Lacey et al. 2016, doi:10.1093/mnras/stw1888: 0.9; a disc with
    /// nothing round it has 0.61). Between the two it keeps its bar, as the
    /// Milky Way does at about 0.96.
    pub settle_threshold: f64,
    /// Steps between stored history points.
    pub history_every: u32,
    /// DM4: the dark matter profile and the rotation curve.
    #[serde(default)]
    pub structure: crate::structure::StructureParams,
}

impl Default for GalaxyParams {
    fn default() -> Self {
        GalaxyParams {
            step_myr: 10.0,
            z_start: 20.0,
            z_reion: 7.7,
            hot_mass: 5.0e11,
            hot_slope: 2.0,
            return_fraction: 0.4,
            yield_z: 0.0137,
            exsitu_fraction: 0.3,
            exsitu_ratio: 0.02,
            companion_gas: 0.3,
            seed_black_hole: 1.0e3,
            black_hole_spread: 0.5,
            cooling_curve: Default::default(),
            pass_burst: 0.5,
            quenched_ssfr: 1.0e-11,
            bar_threshold: 1.1,
            settle_threshold: 0.9,
            history_every: 5,
            structure: Default::default(),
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
    pub quenched: bool,
    /// Virial circular speed, km/s.
    pub v_c: f64,
    /// Disc scale length, kpc.
    pub disc_kpc: f64,
    /// The cold gas's own scale length, kpc (0: not known).
    #[serde(default, skip_serializing)]
    pub gas_kpc: f64,
    /// Hot gas held in the halo, solar masses (0: not known).
    #[serde(default, skip_serializing)]
    pub hot_msun: f64,
}

impl GalaxyState {
    /// How much wider its gas lies than its stars: its own, or what is
    /// `taken` where that is not known.
    // plumbing: a ratio.
    pub fn gas_scale(&self, taken: f64) -> f64 {
        if self.gas_kpc > 0.0 && self.disc_kpc > 0.0 {
            self.gas_kpc / self.disc_kpc
        } else {
            taken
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
    /// Gas inflow per step (for the rings), solar masses, and the part of it
    /// that is earlier wind material falling back (enriched).
    pub inflow: Vec<f64>,
    pub returned: Vec<f64>,
    /// Hot gas round the galaxy in each step, before any of it cools.
    #[serde(default, skip_serializing)]
    pub hot_gas: Vec<f64>,
    /// AM5: what the winds did in each step: gas lifted for each solar mass of
    /// stars made, gas pushed out of the halo (solar masses), and the share of
    /// the hot gas that was.
    #[serde(default, skip_serializing)]
    pub winds: Vec<[f64; 3]>,
    /// AM2: how wide the disc is (scale length, kpc) that each step's new gas
    /// lands in; and the rings' unit of length, which is
    /// the halo's and so no edit's.
    #[serde(default, skip_serializing)]
    pub landed_kpc: Vec<f64>,
    #[serde(default, skip_serializing)]
    pub ring_unit_kpc: f64,
    pub step_gyr: f64,
    pub t_start_gyr: f64,
    /// DM4: the circular speed now, (r kpc, v km/s) on log-spaced radii
    /// from 0.05 kpc to r200 (`structure::Structure::speeds`).
    #[serde(default)]
    pub rotation: Vec<(f64, f64)>,
    /// GA1: the disc through its life and the halo it grew in, which its arms
    /// are read from (`arms`). Not sent.
    #[serde(skip)]
    pub growth: Option<std::sync::Arc<crate::arms::Growth>>,
    /// GH3: what its assembly tree brought, when it was fed by one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assembled: Option<crate::feed::Assembled>,
    /// DM3: gas thrown out by winds and not yet back, now (solar masses);
    /// the matter ledger reads it, the wire does not carry it.
    #[serde(default, skip_serializing)]
    pub ejected_now: f64,
    /// AM6: a companion's life after it fell in: what its orbit took (not sent).
    #[serde(skip)]
    pub caught: Option<Caught>,
}

/// A companion from the step it fell in, on what it held then, hot gas and
/// all, and nothing more. What it loses is the bigger galaxy's.
#[derive(Clone, PartialEq, Debug)]
pub struct Caught {
    /// As it fell in.
    pub fell: GalaxyState,
    /// Gas lost, step by step: the date, solar masses, its metals', and how
    /// much of it was cold.
    pub lost: Vec<[f64; 4]>,
    /// Where in its disc the orbit took it from.
    pub taken: Vec<crate::landing::Taken>,
    /// When it stopped making stars.
    pub stopped: Option<f64>,
    /// Metals in the hot gas it still has, solar masses.
    pub hot_metals: f64,
}

/// How a companion is caught: the date, and what follows its orbit from there,
/// given the galaxy it was, to say what its gas goes through and when its
/// story ends.
pub(crate) struct Catch<'a> {
    pub at: f64,
    pub follow: &'a mut dyn FnMut(&GalaxyState) -> (Vec<crate::infall::Push>, f64),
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

/// A galaxy's steps from its first date `t0` to the present: how long each is
/// (Gyr), and how many whole ones fit.
// plumbing: whole steps from the first date to the present.
fn whole_steps(c: &Cosmology, p: &GalaxyParams, t0: f64) -> (f64, f64) {
    let dt = p.step_myr / 1000.0;
    (dt, m::floor((c.p.now_gyr - t0) / dt))
}

/// The date a galaxy's own line ends on, Gyr: the end of its last whole step
/// before the present, so up to one step short of it. `Galaxy::now` is here,
/// and star paths are dated from it.
pub fn grown_to(c: &Cosmology, p: &GalaxyParams) -> f64 {
    let t0 = c.time_of_scale(1.0 / (1.0 + p.z_start));
    let (dt, n) = whole_steps(c, p, t0);
    t0 + dt * (n - 1.0) + dt
}

pub fn a_of_t(table: &[(f64, f64)], t: f64) -> f64 {
    let i = table
        .partition_point(|r| r.0 <= t)
        .clamp(1, table.len() - 1);
    let (p, q) = (table[i - 1], table[i]);
    p.1 + (q.1 - p.1) * (t - p.0) / (q.0 - p.0)
}

impl GalaxyParams {
    /// How fast a galaxy's black hole grows, over the average law's, for its
    /// own draw (`Halo::hole`): a lognormal's place about its mean.
    // plumbing: a draw turned into its distribution.
    pub fn hole_growth(&self, draw: f64) -> f64 {
        let s = self.black_hole_spread;
        m::pow(10.0, s * draw - 0.5 * m::ln(10.0) * s * s)
    }

    pub fn virial(&self, c: &Cosmology, mh: f64, a: f64) -> (f64, f64) {
        // R_200 against the critical density at a; rho_crit0 in Msun / kpc^3.
        let rho_c = crate::cosmology::RHO_CRIT_H2 * c.h * c.h * 1.0e-9 * c.e(a) * c.e(a);
        let r = m::cbrt(3.0 * mh / (4.0 * m::PI * 200.0 * rho_c));
        (r, m::sqrt(G_KPC * mh / r))
    }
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
    mergers.order_by(|a, b| a.0.total_cmp(&b.0));
    mergers
}

/// Evolve one galaxy in its halo with authored edits (call `check_edits` first).
pub fn evolve_with(c: &Cosmology, p: &GalaxyParams, halo: &Halo, edits: &[Edit]) -> Galaxy {
    evolve_feeding(c, p, halo, edits, None, None)
}

/// A halo's line at each step of its galaxy's life, and what the laws say of
/// it alone. Haloes fed alike share one, however fast they turn and whatever
/// merges in them (`estimate`).
pub(crate) struct Line {
    steps: Vec<Step>,
    along: crate::landing::Along,
    /// What the hole of a typical small companion brings, over the stars that
    /// come with it: for a galaxy grown on its own.
    brought: std::cell::OnceCell<Vec<f64>>,
    t0: f64,
    dt: f64,
}

struct Step {
    /// The universe's age (Gyr) at the step's start, and its redshift.
    t: f64,
    z: f64,
    /// The halo's mass then, what it gains in the step, its edge (kpc), how
    /// fast that circles (km/s) and how closely packed its middle is.
    mh: f64,
    dmh: f64,
    r_vir: f64,
    v_c: f64,
    c200: f64,
    /// At the step's end: redshift, mass and edge speed.
    end: [f64; 3],
}

impl Line {
    // plumbing: reads the halo's line on the galaxy's own steps.
    pub fn new(c: &Cosmology, p: &GalaxyParams, halo: &Halo, laws: &crate::landing::Laws) -> Line {
        // One table for every galaxy of a universe.
        let given = (c.p.clone(), p.z_start);
        let table = sse_physics::memo_for("cosmos.galaxy.time_table", &given, || {
            time_table(c, p.z_start)
        });
        let t0 = table[0].0;
        let (dt, n) = whole_steps(c, p, t0);
        let n = n as u32;
        let step = |k: u32| {
            let t = t0 + dt * f64::from(k);
            let a = a_of_t(&table, t);
            let z = 1.0 / a - 1.0;
            let a1 = a_of_t(&table, t + dt);
            let mh = halo.mass_at(z);
            let z1 = 1.0 / a1 - 1.0;
            let mh1 = halo.mass_at(z1);
            // A caught halo keeps the shape it had, whatever the sky does.
            let shut = (halo.supply.caught_z).map_or(f64::INFINITY, |z| 1.0 / (1.0 + z));
            let (r_vir, v_c) = p.virial(c, mh, a.min(shut));
            Step {
                t,
                z,
                mh,
                dmh: (mh1 - mh).max(0.0),
                r_vir,
                v_c,
                c200: crate::infall::concentration_dm14(mh, z.max(1.0 / shut - 1.0).max(0.0), c.h),
                end: [z1, mh1, p.virial(c, mh1, a1.min(shut)).1],
            }
        };
        let steps: Vec<Step> = (0..n).map(step).collect();
        let at: Vec<[f64; 4]> = steps.iter().map(|s| [s.mh, s.v_c, s.z, s.t]).collect();
        Line {
            along: laws.along(p, &at),
            brought: Default::default(),
            steps,
            t0,
            dt,
        }
    }

    /// `brought` at step `k`. The typical companion has a tenth of the halo's
    /// mass (Rodriguez-Gomez et al. 2016).
    fn brought(&self, p: &GalaxyParams, laws: &crate::landing::Laws, k: usize) -> f64 {
        self.brought.get_or_init(|| {
            let of = |s: &Step| (0.1 * p.exsitu_ratio * s.mh, s.z);
            let (stars, z): (Vec<f64>, Vec<f64>) = self.steps.iter().map(of).unzip();
            laws.holes_brought(&stars, &z, p.return_fraction)
        })[k]
    }
}

/// A galaxy grown to today, before its look and its rotation are worked out.
pub(crate) struct Grown {
    pub history: Vec<GalaxyState>,
    /// Gas thrown out of the halo and not yet back, or never let in.
    pub outside: f64,
    pub now: GalaxyState,
    agn: Vec<(f64, f64)>,
    inflow: Vec<f64>,
    returned: Vec<f64>,
    hot_gas: Vec<f64>,
    winds: Vec<[f64; 3]>,
    landed: Vec<f64>,
    ring_unit: f64,
    arm_discs: Vec<(GalaxyState, Option<f64>)>,
    assembled: Option<crate::feed::Assembled>,
    caught: Option<Caught>,
}

/// As `evolve_with`; with a feed (GH3), the tree's arrivals replace G3's
/// merger and smooth ex-situ stand-ins, and inked mergers keep G3's rule.
pub fn evolve_feeding(
    c: &Cosmology,
    p: &GalaxyParams,
    halo: &Halo,
    edits: &[Edit],
    feed: Option<(&crate::feed::ResponseParams, &[crate::feed::Arrival])>,
    turns: Option<&dyn Fn(f64) -> f64>,
) -> Galaxy {
    let laws = crate::landing::Laws::held();
    let line = Line::new(c, p, halo, &laws);
    let g = grow(c, p, halo, (&line, &laws), edits, feed, turns, None);
    dressed(c, p, halo, &laws, &line, g)
}

/// A companion's galaxy: it grows on its own until it is caught, and lives on
/// what it held from there to the end of its story.
pub(crate) fn evolve_caught(c: &Cosmology, p: &GalaxyParams, halo: &Halo, catch: Catch) -> Galaxy {
    let laws = crate::landing::Laws::held();
    let line = Line::new(c, p, halo, &laws);
    let g = grow(c, p, halo, (&line, &laws), &[], None, None, Some(catch));
    dressed(c, p, halo, &laws, &line, g)
}

/// A grown galaxy with its look and its rotation.
fn dressed(
    c: &Cosmology,
    p: &GalaxyParams,
    halo: &Halo,
    laws: &crate::landing::Laws,
    line: &Line,
    g: Grown,
) -> Galaxy {
    let now_state = g.now;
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
    let firm = laws.steadiness(v_max, disc_mass.max(1.0), now_state.disc_kpc.max(1.0e-3));
    let barred = firm < p.bar_threshold;
    let morphology = classify(&now_state, barred);
    Galaxy {
        halo: halo.address.clone(),
        history: g.history,
        now: now_state,
        morphology,
        barred,
        active_nuclei: g.agn,
        inflow: g.inflow,
        returned: g.returned,
        hot_gas: g.hot_gas,
        winds: g.winds,
        landed_kpc: g.landed,
        ring_unit_kpc: g.ring_unit,
        step_gyr: line.dt,
        t_start_gyr: line.t0,
        rotation,
        growth: Some(std::sync::Arc::new(crate::arms::Growth::new(
            c,
            &p.structure,
            halo,
            g.arm_discs,
        ))),
        assembled: g.assembled,
        ejected_now: g.outside,
        caught: g.caught,
    }
}

/// A galaxy's life, step by step, on its halo's `line`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn grow(
    c: &Cosmology,
    p: &GalaxyParams,
    halo: &Halo,
    (line, laws): (&Line, &crate::landing::Laws),
    edits: &[Edit],
    feed: Option<(&crate::feed::ResponseParams, &[crate::feed::Arrival])>,
    turns: Option<&dyn Fn(f64) -> f64>,
    mut catch: Option<Catch>,
) -> Grown {
    let (t0, dt, n) = (line.t0, line.dt, line.steps.len() as u32);
    let fb = c.p.omega_b / c.p.omega_m;
    let loose = feed.map_or(1.0, |(_, arrivals)| crate::feed::loose_share(arrivals));
    let (mut gas, mut stars, mut bulge, mut metals, mut bh) =
        (0.0_f64, 0.0_f64, 0.0_f64, 0.0_f64, p.seed_black_hole);
    let (mut ejected, mut ejected_metals) = (0.0_f64, 0.0_f64);
    // Gas a small halo cannot pull in yet: it waits outside.
    let mut waits = 0.0_f64;
    let mut lie = crate::landing::Gas::new();
    // What the hole gains for each solar mass of stars made.
    let own_growth = p.hole_growth(halo.hole);
    let hole_eats = |stars: f64, z: f64| laws.hole_grows(stars, z) * own_growth;
    // The hot gas of a galaxy grown on its own, and all that ever came in.
    let mut warm = crate::landing::Left::default();
    let mut warm_seen = crate::landing::Left::default();
    let (mut halo_gas, mut halo_metals) = (fb * loose * halo.mass_at(p.z_start), 0.0);
    let mut hot_gas = vec![];
    let mut winds = vec![];
    let mut history = vec![];
    let mut arm_discs = vec![];
    let mut inflow_steps = vec![];
    let mut returned_steps = vec![];
    let mut landed = vec![];
    let mut ring_unit = 0.0;
    let mut agn = vec![];
    let mergers = if feed.is_some() {
        let mut inked: Vec<(f64, f64)> = edits
            .iter()
            .filter_map(|e| match e {
                Edit::Merger { t_gyr, ratio } => Some((*t_gyr, *ratio)),
                _ => None,
            })
            .collect();
        inked.order_by(|a, b| a.0.total_cmp(&b.0));
        inked
    } else {
        mergers_with(halo, edits)
    };
    let mut feeding = feed.map(|(rp, arrivals)| crate::feed::Feeding {
        rp,
        laws,
        hole_growth: own_growth,
        arrivals,
        next: 0,
        out: Default::default(),
        halo_metals: 0.0,
        exsitu_metals: 0.0,
        by_member: Default::default(),
        next_infall: 0,
    });
    // AM1: what moved where, for the galaxy's own books (`turning`).
    let mut moves = feed.is_some().then(crate::turning::Moves::default);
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
    bursts.order_by(|a, b| a.0.total_cmp(&b.0));
    let mut next_burst = 0;
    let quiet = |t: f64| {
        edits.iter().any(
            |e| matches!(e, Edit::QuietNucleus { from_gyr, to_gyr } if t >= *from_gyr && t < *to_gyr),
        )
    };
    let mut state = None;
    // A companion once caught: its story, the pushes it goes through, the next
    // of them, and its last step.
    let mut caught: Option<Caught> = None;
    let mut pushes: Vec<crate::infall::Push> = vec![];
    let mut next_push = 0;
    // How far out its hot gas goes, kpc.
    let mut hot_reach: Option<f64> = None;
    let mut last = n.saturating_sub(1);
    for (k, at) in (0..n).zip(&line.steps) {
        let &Step {
            t,
            z,
            mh,
            dmh,
            r_vir,
            v_c,
            c200,
            end: [z1, mh1, v_c1],
        } = at;
        let along = |x: &[f64]| x[k as usize];
        // Gas a small halo leaves outside falls in once it is big enough.
        let even = fb * loose * dmh;
        let smooth_in = (even * along(&line.along.falls)).min(even + waits);
        waits += even - smooth_in;
        // How much what cools now turns. Fed by its tree, its books say; grown
        // on its own, its halo keeps one spin, so its gas brings in what that
        // takes, mixes with the hot gas there, and cools from the mixture.
        let each = match turns {
            Some(f) => f(t),
            None => {
                let come = fb * loose * mh - waits;
                let whole = m::sqrt(2.0) * halo.spin * r_vir * v_c * come;
                warm.turn += (whole - warm_seen.turn).max(0.0);
                warm.msun += (come - warm_seen.msun).max(0.0);
                warm_seen = crate::landing::Left {
                    msun: come,
                    turn: whole,
                };
                laws.cools(warm.turn / warm.msun.max(1.0e-30))
            }
        };
        let hot = 1.0 / (1.0 + m::pow(mh / p.hot_mass, p.hot_slope));
        // Winds' gas falls back into the halo it left.
        let back = ejected * (dt / along(&line.along.back)).min(1.0);
        let back_metals = if ejected > 0.0 {
            ejected_metals * back / ejected
        } else {
            0.0
        };
        ejected -= back;
        ejected_metals -= back_metals;
        // What the winds threw out mixes into all the hot gas, metals and
        // all, before any of it cools again.
        let brought = feeding.as_mut().map_or([0.0; 2], |f| f.brought(t + dt));
        halo_gas += smooth_in + brought[0] + back;
        halo_metals += brought[1] + back_metals;
        hot_gas.push(halo_gas);
        // It cools by its own light, less what the black hole keeps hot; none
        // falls on itself in a halo the sky's ultraviolet can empty.
        let cools = line.along.shines[k as usize].map_or(0.0, |shines| {
            laws.hot_gas_cools(
                p,
                &crate::landing::Hot {
                    msun: halo_gas,
                    reach: hot_reach.unwrap_or(r_vir),
                    speed: v_c,
                    metals: halo_metals / halo_gas.max(1.0),
                    shines,
                    hole: bh,
                },
            )
        });
        let inflow = (cools * dt).min(0.9 * halo_gas);
        let share = inflow / halo_gas.max(1.0e-30);
        metals += halo_metals * share;
        halo_metals -= halo_metals * share;
        halo_gas -= inflow;
        let joins = lie.gives_back(back);
        warm.turn += joins.turn;
        warm.msun += joins.msun;
        let cooled = inflow.min(warm.msun);
        warm.turn -= cooled * each;
        warm.msun -= cooled;
        let (eta, throws) = (along(&line.along.lifted), along(&line.along.thrown));
        lie.land(inflow, each);
        let whole = lie.turn() / lie.total().max(1.0e-30);
        let [made, blown] = lie.form(p.return_fraction, eta, v_c, z, dt * 1.0e9);
        let formed = made.msun;
        let sfr_gyr = formed / dt; // solar masses per Gyr
        let over = |x: crate::landing::Left| {
            if x.msun > 0.0 && whole > 0.0 {
                x.turn / x.msun / whole
            } else {
                1.0
            }
        };
        let zg = if gas + inflow > 0.0 {
            metals / (gas + inflow)
        } else {
            0.0
        };
        // The wind is fresh from the supernovae, so it carries more metals than
        // the gas it lifts.
        let new = p.yield_z * formed;
        let carried = (laws.carried(stars) * new).min(0.95 * (metals + new));
        metals = (metals + new - zg * (1.0 - p.return_fraction) * formed - carried).max(0.0);
        halo_gas += blown.msun;
        halo_metals += carried;
        warm.turn += blown.turn;
        warm.msun += blown.msun;
        // The same winds push some of the hot gas out of the halo.
        let mut driven = (formed * throws).min(0.99 * halo_gas);
        let from = next_push;
        while next_push < pushes.len() && (k == last || pushes[next_push].at < t + dt) {
            next_push += 1;
        }
        let by = &pushes[from..next_push];
        if let Some(reach) = hot_reach.as_mut() {
            // A caught galaxy's orbit strips its hot gas from outside in, and
            // the rest stays as thick as it was.
            let left = laws.hot_gas_left(*reach, halo_gas, v_c, dt, by);
            *reach *= left;
            driven += (halo_gas - driven) * (1.0 - left);
        }
        let driven_share = driven / halo_gas.max(1.0e-30);
        halo_gas -= driven;
        if let Some(x) = caught.as_mut() {
            // It never comes back: it is the bigger galaxy's hot gas now.
            x.lost
                .push([t + dt, driven, halo_metals * driven_share, 0.0]);
        } else {
            ejected += driven;
            ejected_metals += halo_metals * driven_share;
        }
        halo_metals *= 1.0 - driven_share;
        let part = (driven / warm.msun.max(1.0e-30)).min(0.99);
        lie.thrown_out(crate::landing::Left {
            msun: driven,
            turn: warm.turn * part,
        });
        warm.turn *= 1.0 - part;
        warm.msun *= 1.0 - part;
        winds.push([eta, driven, driven_share]);
        if let Some(x) = caught.as_mut() {
            let (taken, msun) = lie.pushed(v_c, k as usize, by);
            if msun > 0.0 {
                let with = metals * (msun / (msun + lie.total())).min(1.0);
                metals -= with;
                if let Some(row) = x.lost.last_mut() {
                    row[1] += msun;
                    row[2] += with;
                    row[3] += msun;
                }
                x.taken.push(taken);
            }
        }
        gas = lie.total();
        stars += (1.0 - p.return_fraction) * formed;
        let lies = (moves.is_some()).then(|| lie.stars_kpc(v_c).unwrap_or(0.0) * 2.0 * v_c);
        let settled = {
            let mu = |x: f64| m::ln(1.0 + x) - x / (1.0 + x);
            let all = mu(c200);
            let halo = |r: f64| v_c * v_c * mu(c200 * r / r_vir) / all * r_vir / r.max(1.0e-6);
            let held = |r: f64| halo(r) + G_KPC * bulge / r.max(1.0e-6);
            lie.settle(v_c, p.settle_threshold, &held)
        };
        bulge += settled.msun;
        if let Some(mv) = moves.as_mut() {
            use crate::turning::Way::*;
            mv.add(FallsBack, back);
            mv.add(Loose, loose * dmh);
            mv.add(Waits, (even - smooth_in).max(0.0));
            mv.add(Enters, (smooth_in - even).max(0.0));
            mv.add(Cools, inflow);
            mv.from_disc(Forms, (1.0 - p.return_fraction) * formed, over(made));
            mv.from_disc(Blown, blown.msun, over(blown));
            mv.add(Driven, driven);
            if settled.msun > 0.0 {
                let over = settled.turn / settled.msun / lies.unwrap_or(0.0).max(1.0e-30);
                mv.from_disc(Settles, settled.msun, over);
            }
        }
        if !quiet(t) {
            bh += hole_eats(stars, z) * formed;
        }
        if feeding.is_none() {
            let smooth = p.exsitu_fraction * p.exsitu_ratio * (1.0 - hot) * dmh;
            stars += smooth;
            bulge += smooth;
            bh += smooth * line.brought(p, laws, k as usize);
        }
        let mut fed_inflow = 0.0;
        if let Some(f) = feeding.as_mut() {
            let mut pools = crate::feed::Pools {
                gas: &mut gas,
                stars: &mut stars,
                bulge: &mut bulge,
                metals: &mut metals,
                bh: &mut bh,
                inflow: &mut fed_inflow,
                agn: &mut agn,
                moves: moves.as_mut().expect("a fed galaxy keeps its moves"),
            };
            // What arrives at the very date it is read at has arrived: the last
            // step's end is that date, but for rounding.
            let end = if k + 1 == n { 1.0 + 1.0e-9 } else { 1.0 };
            f.step((t + dt) * end, (mh, v_c, z), p, &quiet, &mut pools);
        }
        // Major mergers in this step: bulge, burst, black hole.
        while next_merger < mergers.len() && mergers[next_merger].0 < t + dt {
            let (tm, ratio) = mergers[next_merger];
            next_merger += 1;
            if tm < t0 {
                continue;
            }
            // Below the hot-halo mass M* ~ M_h^2, so it brings ratio^2 of the
            // host's stars; in big haloes the smooth ex-situ term already
            // counts the satellites. Cold gas goes about as the halo, but most
            // is pulled off on the way in.
            let whole = stars + gas;
            let accreted = stars * m::pow(ratio, 2.0) * hot;
            let came = accreted + p.companion_gas * ratio * gas;
            // No orbit is known, so it goes round neither with the disc nor against it.
            let [share, moved] = laws.merger((stars - bulge).max(0.0), gas, whole, came, 0.0);
            bulge += moved;
            // The incoming galaxy's own stars join the bulge (ex-situ growth).
            stars += accreted;
            bulge += accreted;
            bh += accreted * laws.hole_brought(accreted, z, p.return_fraction);
            let burst = share * gas;
            // The burst's gas takes its metals with it into stars.
            if gas > 0.0 {
                metals -= metals * burst / gas;
            }
            gas -= burst;
            let born = (1.0 - p.return_fraction) * burst;
            stars += born;
            bulge += born;
            if let Some(mv) = moves.as_mut() {
                use crate::turning::Way::*;
                mv.at(tm, &[(Stirred, moved), (Inked, accreted), (Bursts, born)]);
                mv.at(tm, &[(Spent, burst - born)]);
            }
            let feed = hole_eats(stars, z) * burst
                + own_growth * laws.hole_gorges(came / whole.max(1.0), gas + burst, v_c);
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
            // The burst's gas takes its metals with it into stars.
            if gas > 0.0 {
                metals -= metals * burst / gas;
            }
            gas -= burst;
            let born = (1.0 - p.return_fraction) * burst;
            stars += born;
            if let Some(mv) = moves.as_mut() {
                use crate::turning::Way::*;
                mv.at(tb, &[(Forms, born), (Spent, burst - born)]);
            }
            let feed = hole_eats(stars, z) * burst;
            if !quiet(tb) {
                bh += feed;
                agn.push((tb, feed));
            }
        }
        bulge = bulge.min(stars);
        lie.now_holds(gas, ejected, each);
        lie.now_has_stars(stars - bulge);
        let quenched = stars > 0.0 && sfr_gyr / 1.0e9 < p.quenched_ssfr * stars;
        inflow_steps.push(inflow + fed_inflow);
        returned_steps.push(back);
        landed.push((each / (2.0 * v_c.max(1.0))).max(1.0e-3));
        ring_unit = halo.spin * r_vir / m::sqrt(2.0);
        // The state is the galaxy at the END of the step, after this step's
        // mergers and bursts, so it carries the end's time, redshift and halo
        // (re-roll fault F3: it was stamped with the step's start, so an
        // event 8 Myr after a grid point showed in the state "before" it).
        let kept = k % p.history_every == 0 || k == last;
        let arms = f64::from(k + 1) * dt >= crate::arms::STEP * arm_discs.len() as f64;
        let falls = catch.as_ref().is_some_and(|x| t + dt >= x.at || k == last);
        if !kept && !arms && !falls {
            continue;
        }
        let disc = lie.stars_kpc(v_c1).unwrap_or(each / (2.0 * v_c1));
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
            quenched,
            v_c: v_c1,
            disc_kpc: disc,
            gas_kpc: lie.gas_kpc(v_c1).unwrap_or(0.0),
            hot_msun: halo_gas,
        };
        if kept {
            history.push(st.clone());
            if let Some(mv) = moves.as_mut() {
                mv.date(t + dt);
            }
        }
        if arms {
            let heated = feeding.as_ref().map(|f| f.out.thick_disc_msun);
            arm_discs.push((st.clone(), heated));
        }
        if let Some(x) = caught.as_mut() {
            x.stopped = x
                .stopped
                .filter(|_| quenched)
                .or(quenched.then_some(t + dt));
        }
        if let Some(x) = catch.take_if(|_| falls) {
            let ends;
            (pushes, ends) = (x.follow)(&st);
            last = last.min(k + m::ceil(((ends - t - dt) / dt).max(0.0)) as u32);
            // A halo the sky's ultraviolet can empty holds on to no hot gas in
            // another's: that joins the bigger halo's as it falls in.
            let mut lost = vec![];
            if line.along.shines[k as usize].is_none() && halo_gas > 0.0 {
                lost.push([t + dt, halo_gas, halo_metals, 0.0]);
                (halo_gas, halo_metals) = (0.0, 0.0);
            }
            caught = Some(Caught {
                fell: st.clone(),
                lost,
                taken: vec![],
                stopped: None,
                hot_metals: 0.0,
            });
            // What it threw out, or never let in, is the host's now.
            (ejected, ejected_metals, waits) = (0.0, 0.0, 0.0);
            hot_reach = Some(r_vir);
        }
        state = Some(st);
        if let Some(x) = caught.as_mut() {
            x.hot_metals = halo_metals;
        }
        if k >= last {
            break;
        }
    }
    Grown {
        history,
        outside: ejected + waits,
        now: state.expect("at least one step"),
        agn,
        inflow: inflow_steps,
        returned: returned_steps,
        hot_gas,
        winds,
        landed,
        ring_unit,
        arm_discs,
        assembled: feeding.map(|f| crate::feed::Assembled {
            moves: moves.unwrap_or_default(),
            ..f.finish()
        }),
        caught,
    }
}

/// Morphology as a rule over the numbers (pack-adjustable later).
pub fn classify(s: &GalaxyState, barred: bool) -> Morphology {
    let bt = if s.stars > 0.0 {
        s.bulge / s.stars
    } else {
        0.0
    };
    let ssfr = if s.stars > 0.0 { s.sfr / s.stars } else { 0.0 };
    if s.stars < 1.0e9 {
        // A small disc is irregular because its own pull is too weak to hold a
        // pattern: one heavy enough for a bar is a small barred spiral.
        if ssfr > 1.0e-10 {
            if barred {
                Morphology::Barred
            } else {
                Morphology::Irregular
            }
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
    eps.order_by(|a, b| a.0.total_cmp(&b.0));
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
