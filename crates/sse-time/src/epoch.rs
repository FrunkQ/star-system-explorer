//! Epoch stepping (handoff 6.3): quiet stretches advance analytically, and
//! transitions open detailed windows.
//!
//! Each step: the star from its life line and wind table; orbits widen as
//! the star loses mass (a M constant, the adiabatic invariant for slow mass
//! loss: Jeans 1924; Hadjidemetriou 1963); a giant's tides drag close
//! planets in (Zahn 1977 equilibrium tide in the form of Villaver and Livio
//! 2009, ApJ 705, L81, eqs. 7 and 8 of the arXiv version, with f = (P / 2 tau)^2
//! capped at 1: Verbunt and Phinney 1995); eccentricities and inclinations follow Laplace-Lagrange secular
//! theory, its frequencies scaled with the star's mass; and named
//! transitions are dated, each with its reason.

use crate::kepler::Elements;
use crate::nbody::{Order, Window};
use crate::pair;
use crate::secular::{Planet, Secular};
use crate::star::{blackbody_rgb, colour_name, AgeingStar, StarSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::Seed;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::{AU, G, GM_EARTH, JULIAN_YEAR};
use sse_formation::hurley::Fits;
use sse_formation::lifeline::{LifeLine, Phase};
use std::collections::BTreeMap;

const AU_RSUN: f64 = sse_core::sheet::AU / sse_core::sheet::R_SUN;
const ME_MSUN: f64 = sse_core::sheet::GM_EARTH / sse_core::sheet::GM_SUN;
const DEG: f64 = m::PI / 180.0;
/// BX2: the stream a lone star's kick and each planet's place are drawn from.
const KICK_STREAM: &str = "time.lone.kick.v1";

/// Pack settings (`provides.other.time`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TimeSettings {
    pub star: StarSettings,
    pub main_sequence_step_myr: f64,
    pub subgiant_steps: u32,
    pub giant_steps: u32,
    pub tide_substeps: u32,
    pub white_dwarf_steps: u32,
    /// What a star sheds when it dies is gone within thousands of years, far
    /// inside one step of the remnant's cooling, so the years after the death
    /// get steps of their own: this many, even in the log of the time since,
    /// from the first of `outflow_s` to the last.
    #[serde(default)]
    pub outflow_steps: u32,
    #[serde(default)]
    pub outflow_s: [f64; 2],
    /// Dates the asker wants a step at besides the run's own, seconds after
    /// the star's birth: a film has one for every picture. They are read off
    /// the same run, so asking for more of them changes nothing it says.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub also_s: Vec<f64>,
    /// A pair closer than this many mutual Hill radii opens a detailed window.
    pub window_hill: f64,
    pub window_years: f64,
    pub window_steps_per_orbit: f64,
    /// A window rewrites the orbits only when some semi-major axis changed by
    /// more than this fraction.
    pub window_rewrite_da: f64,
    /// Beyond this many Myr after the start, futures are "one plausible future".
    pub horizon_myr: f64,
    /// White dwarf colour bands: lower Teff bound and name, hottest first.
    pub colours: Vec<(f64, String)>,
    pub pollution_delay_myr: f64,
    /// GP3: how two stars side by side are aged together (`pair.rs`), the
    /// newborn remnant's kick included (a lone star's too: BX2). The shipped
    /// values are the default, as for white dwarfs and neutron stars.
    #[serde(default, skip_serializing_if = "crate::pair::PairSettings::is_default")]
    pub pairs: crate::pair::PairSettings,
    /// GP3: the rule table at first contact (`binary.rs`: critical mass
    /// ratios, the common envelope's budget), the same way.
    #[serde(
        default,
        skip_serializing_if = "crate::binary::BinaryRules::is_default"
    )]
    pub pair_rules: crate::binary::BinaryRules,
    /// B3a: white dwarf surfaces (`white_dwarf.rs`); the shipped values are
    /// the default, so a stack without them reads the same.
    #[serde(
        default,
        skip_serializing_if = "crate::white_dwarf::WhiteDwarfSettings::is_default"
    )]
    pub white_dwarf: crate::white_dwarf::WhiteDwarfSettings,
    /// B3c: neutron stars (`neutron_star.rs`), the same way.
    #[serde(
        default,
        skip_serializing_if = "crate::neutron_star::NeutronStarSettings::is_default"
    )]
    pub neutron_star: crate::neutron_star::NeutronStarSettings,
    /// GD2: how the accounts of the worlds' seas and air are kept
    /// (`worlds.rs`); a stack without them keeps none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worlds: Option<crate::worlds::WorldSettings>,
    #[serde(default)]
    pub sources: BTreeMap<String, String>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PlanetSpec {
    pub name: String,
    pub address: String,
    pub mass_me: f64,
    pub a_au: f64,
    pub e: f64,
    pub i_deg: f64,
    pub node_deg: f64,
    pub varpi_deg: f64,
    pub mean_longitude_deg: f64,
    /// Has surface oceans that a runaway greenhouse would boil away.
    #[serde(default)]
    pub oceans: bool,
    /// BV4: the bodies that go round this planet, at any depth (its moons,
    /// their moons), by address. They step with it: swallowed when it is
    /// swallowed, carried where it is carried. The kernel fills them from the
    /// one body view (`sse_core::body::Bodies::year_of`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub moons: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DebrisSpec {
    pub name: String,
    pub address: String,
    pub a_in_au: f64,
    pub a_out_au: f64,
    pub mass_me: f64,
    /// The universe second it was stirred up, so that it falls inward from
    /// then on, where the record says (`belt.disturbed`): a passing star, a
    /// late instability. Left out, the run's own rule dates it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disturbed_s: Option<i64>,
}

impl DebrisSpec {
    pub fn mass_kg(&self) -> f64 {
        self.mass_me * GM_EARTH / G
    }
}

/// The least mass, in Earth masses, of a giant that scatters a belt inward.
pub const GIANT_ME: f64 = 30.0;

/// The system to age.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SystemSpec {
    pub name: String,
    pub system: String,
    pub star_address: String,
    pub star_mass: f64,
    pub z: f64,
    /// The star's age now, Myr.
    pub age_myr: f64,
    /// The universe second the star was born: whole seconds from the
    /// origin on the one axis (time design section 4, `system.birth`).
    /// Read from digits too, so a web page can hand it back exact.
    #[serde(deserialize_with = "sse_core::time::whole_seconds")]
    pub birth_s: i64,
    pub planets: Vec<PlanetSpec>,
    #[serde(default)]
    pub debris: Option<DebrisSpec>,
    #[serde(default)]
    pub sources: String,
    /// GD2: the worlds with a sea or air to lose, moons too. The kernel fills
    /// them from the open universe's facts, as it does the moons.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub worlds: Vec<crate::worlds::WorldSpec>,
    /// BX2: the seed the death's kick is drawn from (keyed by each body's
    /// address); none is the kernel's default, "sse4".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seed: Option<String>,
    /// Engines that push the star (`engines.rs`). The kernel fills them from
    /// the open universe's facts, as it does the moons.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub engines: Vec<crate::engines::EngineSpec>,
}

impl SystemSpec {
    /// The age at which the belt begins to fall onto the dead star (Myr):
    /// when the record says it was stirred, or a while after the star died.
    fn belt_falls(&self, life: &LifeLine, time: &TimeSettings) -> f64 {
        match self.debris.as_ref().and_then(|d| d.disturbed_s) {
            Some(at) => ((at - self.birth_s) as f64 / (1.0e6 * JULIAN_YEAR)).max(life.t_end),
            None => life.t_end + time.pollution_delay_myr,
        }
    }

    /// The belt falling onto the star at its age now, if one is: its mass
    /// (kg), and how long ago that began (s). The ageing run's own rule: a
    /// giant outside the belt scatters it inward once the star has died.
    /// `born_msun`: the star's mass at birth.
    pub fn fed_now(&self, born_msun: f64, time: &TimeSettings) -> Option<(f64, f64)> {
        let belt = self.debris.as_ref()?;
        if belt.disturbed_s.is_none() {
            self.planets
                .iter()
                .find(|p| p.mass_me > GIANT_ME && p.a_au > belt.a_out_au)?;
        }
        let life = LifeLine::new(&Fits::new(self.z), born_msun).ok()?;
        let since = self.age_myr - self.belt_falls(&life, time);
        (since > 0.0).then_some((belt.mass_kg(), since * 1.0e6 * JULIAN_YEAR))
    }
}

/// BV4: one planet at one step: the one shape the ageing run, the
/// chronicle's snapshots, the write-back and the screens all read (the
/// protocol's `FatePlanet` is this type).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export, rename = "FatePlanet"))]
pub struct PlanetNow {
    pub name: String,
    /// Its address, as its spec gives it: what a screen matches it by.
    pub address: String,
    pub a_au: f64,
    pub e: f64,
    pub i_deg: f64,
    /// Engulfed by the star (no longer evolves).
    pub engulfed: bool,
    /// BX2: set loose by the star's collapse (its orbit no longer bound).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub unbound: bool,
}

/// BV4: the star at one step, in solar units (the protocol's `FateStar` is
/// this type).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export, rename = "FateStar"))]
pub struct StarNow {
    pub phase: String,
    /// Solar units.
    pub luminosity: f64,
    pub radius_rsun: f64,
    pub teff: f64,
    pub mass: f64,
    pub colour: String,
    pub rgb: [u8; 3],
    /// ND2: the share of its glow's own red, green and blue that its air lets
    /// out, where the chain in force takes some away (the kernel says it of a
    /// step it shows; a run keeps none).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub light_left: Option<[f64; 3]>,
}

/// The system at one step (the protocol's `FateSnapshot` is this type).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export, rename = "FateSnapshot"))]
pub struct Snapshot {
    pub age_myr: f64,
    /// When, whole universe seconds from the origin: the star's birth
    /// second plus its age (`branch::universe_time`). Past 2^53: read it
    /// from the digits.
    #[cfg_attr(feature = "ts", ts(type = "bigint"))]
    pub at_s: i64,
    pub star: StarNow,
    pub planets: Vec<PlanetNow>,
    /// GD2: what each world with a sea or air has left of them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(
        feature = "ts",
        ts(as = "Option<Vec<crate::worlds::WorldNow>>", optional)
    )]
    pub worlds: Vec<crate::worlds::WorldNow>,
}

/// A dated transition with its reason.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TimeEvent {
    pub age_myr: f64,
    pub kind: String,
    /// Addresses it concerns.
    pub subjects: Vec<String>,
    /// Plain answer to "why?".
    pub why: String,
    /// Fidelity of the model behind it (sketch, standard).
    pub level: String,
    /// Beyond the predictability horizon: one plausible future.
    pub plausible_future: bool,
    pub numbers: BTreeMap<String, f64>,
}

/// What a detailed window found.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WindowReport {
    pub age_myr: f64,
    pub reason: String,
    pub years: f64,
    pub steps: u64,
    pub energy_error: f64,
    /// Largest change of any planet's semi-major axis across the window
    /// (fraction, Jacobi osculating elements), and whose.
    pub max_da: f64,
    pub max_da_planet: String,
    /// The window's orbits replaced the mean orbits (a real change was found).
    pub written_back: bool,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AgeingRun {
    pub snapshots: Vec<Snapshot>,
    pub events: Vec<TimeEvent>,
    pub windows: Vec<WindowReport>,
    /// GD2: every transfer of sea and air, with its two ends.
    #[serde(default, skip_serializing_if = "sse_resolve::books::Page::is_empty")]
    pub books: sse_resolve::books::Page,
    /// Deterministic work units (steps, window steps), for progress.
    pub work: u64,
}

struct Live {
    spec: PlanetSpec,
    p: Planet,
    mean: f64,
    engulfed: bool,
    boiled: bool,
    /// BX2: set loose by the star's collapse.
    unbound: bool,
}

impl Live {
    /// Still circling the star: neither swallowed nor set loose.
    fn here(&self) -> bool {
        !self.engulfed && !self.unbound
    }
}

pub struct Ageing<'a> {
    pub settings: &'a TimeSettings,
    pub spec: &'a SystemSpec,
    pub star: AgeingStar,
    /// What the engines on the star do, when it has any.
    pub course: Option<crate::engines::Course>,
}

impl TimeSettings {
    /// GP3: the pair stepper's settings as the stack gives them, with the
    /// stack's neutron stars (a fed one's spin and field).
    pub fn pair_settings(&self) -> crate::pair::PairSettings {
        crate::pair::PairSettings {
            neutron_star: self.neutron_star.clone(),
            ..self.pairs.clone()
        }
    }

    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("time"))
            .ok_or("no pack provides time settings")?;
        serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("time settings: {e}"))
    }
}

/// SD1: time settings through the settings door (key `time`, no floor: a
/// stack without them has none). The kernel parses them when the stack loads
/// and refuses a pack whose block does not read, where it once dropped the
/// error.
impl sse_physics::Settings for TimeSettings {
    const KEY: &'static str = "time";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        TimeSettings::from_packs(stack)
    }
}

/// A world a detailed window set loose: address, name, semi-major axis before,
/// and the speed it keeps far from the star, km/s.
type Lost = (String, String, f64, f64);

impl<'a> Ageing<'a> {
    pub fn new(settings: &'a TimeSettings, spec: &'a SystemSpec) -> Result<Self, String> {
        let star = AgeingStar::new(spec.star_mass, spec.z, settings.star.clone())?;
        let course = crate::engines::course(&star, spec.birth_s, &spec.engines)?;
        Ok(Ageing {
            settings,
            spec,
            star: course.as_ref().map_or(star, |c| c.star.clone()),
            course,
        })
    }

    pub(crate) fn star_now(&self, t: f64) -> StarNow {
        let s = self.star.state_at(t);
        StarNow {
            phase: s.star.phase.label().into(),
            luminosity: s.star.luminosity,
            radius_rsun: s.star.radius,
            teff: s.star.teff,
            mass: s.mass,
            colour: colour_name(&self.settings.colours, s.star.teff),
            rgb: blackbody_rgb(s.star.teff),
            light_left: None,
        }
    }

    /// Step times from `t0` to `t1` (ages, Myr): even steps on the main
    /// sequence, the giant phase on the star's own clock, white dwarf
    /// cooling in log steps, every phase boundary included.
    fn schedule(&self, t0: f64, t1: f64) -> Vec<f64> {
        let s = self.settings;
        let l = &self.star.clock();
        let mut ts = vec![t0];
        let mut push = |t: f64| {
            if t > t0 && t < t1 && ts.last().is_some_and(|x| t > *x) {
                ts.push(t);
            }
        };
        let mut t = t0;
        while t + s.main_sequence_step_myr < l.t_tms {
            t += s.main_sequence_step_myr;
            push(t);
        }
        push(l.t_tms);
        for k in 1..=s.subgiant_steps {
            push(l.t_tms + (l.t_bgb - l.t_tms) * f64::from(k) / f64::from(s.subgiant_steps));
        }
        // Giant phase: steps even in log luminosity, through the star's clock.
        for k in 1..s.giant_steps {
            let u = f64::from(k) / f64::from(s.giant_steps);
            push(self.star.age_at_giant_fraction(u));
        }
        // The tip itself, where the star is largest.
        push(
            self.star
                .age_at_giant_fraction(1.0 - 1.0e-9)
                .min(l.t_end - 1.0e-6),
        );
        push(l.t_end);
        let [first, last] = s.outflow_s;
        if first > 0.0 && last > first {
            let n = s.outflow_steps.max(2) - 1;
            for k in 0..s.outflow_steps {
                let since_s = first * m::pow(last / first, f64::from(k) / f64::from(n));
                push(l.t_end + since_s / (1.0e6 * sse_core::time::YEAR_S as f64));
            }
        }
        let span = (t1 - l.t_end).max(1.0);
        for k in 0..=s.white_dwarf_steps {
            push(l.t_end + m::pow(span, f64::from(k) / f64::from(s.white_dwarf_steps)));
        }
        ts.push(t1);
        if let Some(c) = &self.course {
            ts.extend(c.dates().filter(|t| *t > t0 && *t < t1));
            ts.order_by(f64::total_cmp);
            ts.dedup();
        }
        ts
    }

    /// Age the system from now to `target_myr` (star age).
    pub fn run(&self, target_myr: f64) -> Result<AgeingRun, String> {
        self.run_with(target_myr, &mut |_| true)?
            .ok_or_else(|| "the run stopped early".to_string())
    }

    /// As `run`, reporting the work done so far (deterministic work units,
    /// never wall clock) after every epoch step; `go` returning false
    /// cancels the run, which then returns `None` and leaves nothing behind.
    /// A block that cannot answer stops the run with its reason.
    pub fn run_with(
        &self,
        target_myr: f64,
        go: &mut dyn FnMut(u64) -> bool,
    ) -> Result<Option<AgeingRun>, String> {
        let s = self.settings;
        let t0 = self.spec.age_myr;
        let mut live: Vec<Live> = self
            .spec
            .planets
            .iter()
            .map(|p| Live {
                spec: p.clone(),
                p: Planet {
                    mass: p.mass_me * ME_MSUN,
                    a: p.a_au,
                    e: p.e,
                    varpi: p.varpi_deg * DEG,
                    i: p.i_deg * DEG,
                    node: p.node_deg * DEG,
                },
                mean: (p.mean_longitude_deg - p.varpi_deg) * DEG,
                engulfed: false,
                boiled: false,
                unbound: false,
            })
            .collect();
        let mut run = AgeingRun {
            snapshots: vec![],
            events: vec![],
            windows: vec![],
            books: Default::default(),
            work: 0,
        };
        let m0 = self.star.mass_at(t0);
        let ev = |run: &mut AgeingRun,
                  t: f64,
                  kind: &str,
                  subj: Vec<String>,
                  why: String,
                  level: &str,
                  nums: &[(&str, f64)]| {
            run.events.push(self.event(t, kind, subj, why, level, nums));
        };
        let ts = self.schedule(t0, target_myr);
        let l = self.star.clock();
        let mut phase = self.star.phase_at(t0);
        let mut last_hill: Option<f64> = None;
        let mut colour = self.star_now(t0).colour;
        let mut polluted = false;
        let mut r_max = 0.0_f64;
        run.snapshots.push(self.snapshot(t0, &live));
        for w in ts.windows(2) {
            let (ta, tb) = (w[0], w[1]);
            run.work += 1;
            let (ma, mb) = (self.star.mass_at(ta), self.star.mass_at(tb));
            let st_b = self.star.state_at(tb);
            // BX2 (Alex's ruling 5): a core's collapse is a jump, the mass
            // lost at once and the remnant kicked (Blaauw 1961; Brandt
            // 1995, with Podsiadlowski: `sse.orbit.kick_jump`). Every other loss
            // (winds, a planetary nebula over thousands of orbits) is slow:
            // orbits widen as a·M stays constant (Jeans 1924).
            let collapse = ta < l.t_end && tb >= l.t_end && pair::collapses(l.phase_at(tb));
            if collapse {
                let jumped = self.collapse(ma, mb, tb, &mut live)?;
                run.events.extend(jumped);
            } else {
                for lp in live.iter_mut().filter(|x| x.here()) {
                    lp.p.a *= ma / mb;
                }
            }
            // Giant tides, in fixed substeps at each substep's star.
            if matches!(self.star.phase_at(tb), Phase::Giant | Phase::HertzsprungGap) {
                let n = s.tide_substeps.max(1);
                for k in 0..n {
                    let tm = ta + (tb - ta) * (f64::from(k) + 0.5) / f64::from(n);
                    let st = self.star.state_at(tm);
                    let r_au = st.star.radius / AU_RSUN;
                    let menv = (st.mass - st.core_mass).max(0.0);
                    if menv <= 0.0 {
                        continue;
                    }
                    // Convective turnover time (yr) = (Menv (R - Renv)^2 / (3 L))^(1/3), Renv ~ 0.
                    let msun = sse_core::sheet::M_SUN;
                    let r_m = st.star.radius * sse_core::sheet::R_SUN;
                    let tau_s = m::cbrt(
                        menv * msun * r_m * r_m
                            / (3.0 * st.star.luminosity * sse_core::sheet::L_SUN),
                    );
                    let tau = tau_s / sse_core::sheet::YR_JULIAN;
                    for lp in live.iter_mut().filter(|x| x.here()) {
                        let a = lp.p.a;
                        let period = m::sqrt(a * a * a / st.mass);
                        // Villaver and Livio 2009 eq. 7: f = (P / 2 tau)^2 when tau > P/2, else 1.
                        let f = (period / (2.0 * tau) * (period / (2.0 * tau))).min(1.0);
                        let q = lp.p.mass / st.mass;
                        let rate = f / tau * menv / st.mass * q * (1.0 + q) * m::pow(r_au / a, 8.0);
                        let dt_yr = (tb - ta) / f64::from(n) * 1.0e6;
                        // A planet dragged inside the star stops at half its radius, so the
                        // engulfment test below catches it (a fast decay would otherwise reach
                        // a = 0 and turn the next substep into NaN).
                        lp.p.a = (a * m::exp(-rate * dt_yr)).max(0.5 * r_au);
                    }
                }
            }
            // Secular change, the modes rebuilt for this step's star and orbits.
            let alive: Vec<Planet> = live.iter().filter(|x| x.here()).map(|x| x.p).collect();
            if alive.len() >= 2 {
                let next = Secular::new(mb, &alive).advance(&alive, (tb - ta) * 1.0e6);
                for (lp, np) in live.iter_mut().filter(|x| x.here()).zip(next) {
                    if !(np.e.is_finite()
                        && np.i.is_finite()
                        && np.varpi.is_finite()
                        && np.node.is_finite())
                    {
                        continue;
                    }
                    // Secular change can carry an orbit through e = 1 (`Secular::
                    // advance`): it falls into the star. Formation resolves pairs
                    // that secular change brings to cross, so this is the rare
                    // world the rest of the system drives straight inward.
                    if np.e >= 1.0 {
                        lp.engulfed = true;
                        ev(
                            &mut run,
                            tb,
                            "engulfed",
                            vec![lp.spec.address.clone(), self.spec.star_address.clone()],
                            format!(
                                "the slow pull of the other worlds stretched {}'s orbit at {:.2} au until it plunged into {} (secular change near a secular resonance, as the nu6 resonance drives asteroids into the Sun: Farinella et al. 1994)",
                                lp.spec.name, lp.p.a, self.spec.name
                            ),
                            "sketch",
                            &[("orbit_au", lp.p.a), ("star_mass", mb)],
                        );
                        continue;
                    }
                    lp.p.e = np.e;
                    lp.p.varpi = np.varpi;
                    lp.p.i = np.i;
                    lp.p.node = np.node;
                }
            }
            // Transitions.
            let r_au = st_b.star.radius / AU_RSUN;
            r_max = r_max.max(r_au);
            for lp in live.iter_mut().filter(|x| x.here()) {
                if lp.p.a * (1.0 - lp.p.e) <= r_au {
                    lp.engulfed = true;
                    let a0 = lp.spec.a_au;
                    ev(
                        &mut run,
                        tb,
                        "engulfed",
                        vec![lp.spec.address.clone(), self.spec.star_address.clone()],
                        format!(
                            "{}'s surface reached {}: the star's radius grew to {:.2} au while the orbit, widened by the star's mass loss from {:.2} to {:.3} au and dragged in by tides, closed to {:.3} au at its nearest",
                            self.spec.name, lp.spec.name, r_au, a0, a0 * m0 / mb, lp.p.a * (1.0 - lp.p.e)
                        ),
                        "sketch",
                        &[("star_radius_au", r_au), ("orbit_au", lp.p.a), ("star_mass", mb)],
                    );
                }
            }
            for lp in live
                .iter_mut()
                .filter(|x| x.here() && x.spec.oceans && !x.boiled)
            {
                let flux = |t: f64, a: f64| self.star.state_at(t).star.luminosity / (a * a);
                let runaway = sse_physics::run("sse.early.runaway_limit", &[lp.spec.mass_me])
                    .map_err(|e| format!("sse.early.runaway_limit: {e}"))?[0];
                if flux(tb, lp.p.a) >= runaway {
                    // Date the crossing by fixed bisection (orbit taken at the step's end).
                    let (mut lo, mut hi) = (ta, tb);
                    for _ in 0..60 {
                        let mid = 0.5 * (lo + hi);
                        if flux(mid, lp.p.a) >= runaway {
                            hi = mid;
                        } else {
                            lo = mid;
                        }
                    }
                    lp.boiled = true;
                    let lum = self.star.state_at(hi).star.luminosity;
                    ev(
                        &mut run,
                        hi,
                        "oceans_lost",
                        vec![lp.spec.address.clone()],
                        format!(
                            "{} has brightened to {:.3} times the Sun's present luminosity, so {} receives {:.2} times the sunlight that reaches Earth today; above {:.2} an ocean world's water vapour greenhouse runs away and the oceans boil off (Kopparapu et al. 2014)",
                            self.spec.name, lum, lp.spec.name, lum / (lp.p.a * lp.p.a), runaway
                        ),
                        "standard",
                        &[("luminosity", lum), ("flux", lum / (lp.p.a * lp.p.a))],
                    );
                }
            }
            let ph = self.star.phase_at(tb);
            if ph != phase {
                let sn = self.star_now(tb);
                let (kind, why) = match ph {
                    Phase::HertzsprungGap => ("leaves_main_sequence", format!(
                        "hydrogen in {}'s core has run out after {:.2} Gyr; the core contracts and a hydrogen-burning shell takes over (Hurley, Pols and Tout 2000)",
                        self.spec.name, l.t_tms / 1000.0)),
                    Phase::Giant => ("red_giant", format!(
                        "{}'s envelope swells into a red giant as the helium core grows; its luminosity rises from {:.1} towards {:.0} times the Sun's (core mass-luminosity relation, Boothroyd and Sackmann 1988)",
                        self.spec.name, l.l_bgb, l.l_tip)),
                    Phase::WhiteDwarf => ("planetary_nebula", format!(
                        "{} throws off its remaining envelope as a planetary nebula; the {:.3} solar-mass carbon-oxygen core is left as a white dwarf (Cummings et al. 2018). With {:.3} of its {:.3} solar masses gone, every surviving orbit has widened by {:.2} times. The giant reached {:.2} au at its largest. The newborn white dwarf is at {:.0} K and glows {}",
                        self.spec.name, l.remnant_mass, m0 - l.remnant_mass, m0, m0 / l.remnant_mass, r_max, sn.teff, sn.colour)),
                    Phase::WolfRayet => ("stripped", format!(
                        "{} has grown brighter than any cool supergiant can be ({:.0} times the Sun, the Humphreys-Davidson limit); eruptions and winds strip its hydrogen envelope and it burns on as a small, hot Wolf-Rayet star (Humphreys and Davidson 1979)",
                        self.spec.name, sse_formation::lifeline::brightest_cool_star())),
                    _ => ("phase", format!("{} is now a {}", self.spec.name, sn.phase)),
                };
                let at = match ph {
                    Phase::HertzsprungGap => l.t_tms,
                    Phase::Giant => l.t_bgb,
                    Phase::WolfRayet => l.t_strip,
                    _ => l.t_end,
                };
                // A collapse has told its own story (the supernova event).
                if !pair::collapses(ph) {
                    ev(
                        &mut run,
                        at,
                        kind,
                        vec![self.spec.star_address.clone()],
                        why,
                        "sketch",
                        &[
                            ("luminosity", sn.luminosity),
                            ("mass", sn.mass),
                            ("radius_rsun", sn.radius_rsun),
                        ],
                    );
                }
                // Transitions open a detailed window.
                let reason = format!("{kind}: check the orbits directly");
                if let Some((wr, lost)) = self.window(tb, &mut live, &reason) {
                    run.work += wr.steps;
                    run.windows.push(wr);
                    for (who, name, a0, away) in lost {
                        ev(
                                &mut run,
                                tb,
                                "unbound",
                                vec![who, self.spec.star_address.clone()],
                                format!("a close passage in the detailed window threw {name} out of the system from {a0:.2} au"),
                                "sketch",
                                &[("orbit_au", a0), ("speed_away_kms", away)],
                            );
                    }
                }
                if ph == Phase::WhiteDwarf {
                    colour = sn.colour.clone();
                }
                phase = ph;
            }
            // Close pairs open a detailed window too: once, and again only if
            // the pair has closed in further by a tenth since (a generated
            // system can be born with a tight but stable pair; checking it at
            // every step would cost much and show nothing new).
            if let Some((x, y, d)) = Self::closest_pair(mb, &live) {
                if d < s.window_hill && last_hill.is_none_or(|h| d < 0.9 * h) {
                    last_hill = Some(d);
                    let reason = format!("{x} and {y} are {d:.2} mutual Hill radii apart");
                    if let Some((wr, lost)) = self.window(tb, &mut live, &reason) {
                        run.work += wr.steps;
                        run.windows.push(wr);
                        for (who, name, a0, away) in lost {
                            ev(
                                    &mut run,
                                    tb,
                                    "unbound",
                                    vec![who, self.spec.star_address.clone()],
                                    format!("a close passage in the detailed window threw {name} out of the system from {a0:.2} au"),
                                    "sketch",
                                    &[("orbit_au", a0), ("speed_away_kms", away)],
                                );
                        }
                    }
                }
            }
            if ph == Phase::WhiteDwarf {
                let sn = self.star_now(tb);
                if sn.colour != colour {
                    // Date the colour change by fixed bisection on Teff.
                    let bound = s
                        .colours
                        .iter()
                        .find(|(_, n)| *n == colour)
                        .map_or(0.0, |b| b.0);
                    let (mut lo, mut hi) = (ta.max(l.t_end), tb);
                    for _ in 0..60 {
                        let mid = 0.5 * (lo + hi);
                        if self.star.state_at(mid).star.teff < bound {
                            hi = mid;
                        } else {
                            lo = mid;
                        }
                    }
                    let st = self.star_now(hi);
                    ev(&mut run, hi, "cooling_colour", vec![self.spec.star_address.clone()], format!(
                        "the white dwarf has cooled to {:.0} K and now looks {} (it shines only by stored heat, fading as Mestel's law says: Hurley, Pols and Tout 2000 eq. 90)",
                        st.teff, sn.colour), "standard", &[("teff", st.teff), ("luminosity", st.luminosity)]);
                    colour = sn.colour.clone();
                }
                if !polluted && tb >= self.spec.belt_falls(&l, s) {
                    if let Some(d) = &self.spec.debris {
                        let giant = live
                            .iter()
                            .filter(|x| x.here() && x.p.mass > GIANT_ME * ME_MSUN)
                            .find(|x| x.spec.a_au > d.a_out_au);
                        // A record that says it was stirred needs no giant to have done it.
                        let why = match (d.disturbed_s, giant) {
                            (Some(_), _) => Some(format!(
                                "the {} had been stirred up, as its record says; asteroids sent inward are torn apart and rain metals onto the white dwarf, as seen in about a third of white dwarfs (Koester et al. 2014)",
                                d.name)),
                            (None, Some(g)) => Some(format!(
                                "the {} widened with the star's mass loss while {}'s resonances shifted; asteroids scattered inward are torn apart and rain metals onto the white dwarf, as seen in about a third of white dwarfs (Debes and Sigurdsson 2002; Bonsor, Mustill and Wyatt 2011; Koester et al. 2014)",
                                d.name, g.spec.name)),
                            (None, None) => None,
                        };
                        if let Some(why) = why {
                            polluted = true;
                            let at = self.spec.belt_falls(&l, s);
                            ev(
                                &mut run,
                                at,
                                "pollution",
                                vec![self.spec.star_address.clone(), d.address.clone()],
                                why,
                                "sketch",
                                &[
                                    ("belt_inner_au", d.a_in_au * m0 / l.remnant_mass),
                                    ("belt_outer_au", d.a_out_au * m0 / l.remnant_mass),
                                ],
                            );
                        }
                    }
                }
            }
            run.snapshots.push(self.snapshot(tb, &live));
            if !go(run.work) {
                return Ok(None);
            }
        }
        let mut books = crate::worlds::account(self, &mut run)?;
        crate::engines::tell(self, &mut run, &mut books)?;
        run.books = books.page();
        run.events
            .order_by(|a, b| a.age_myr.total_cmp(&b.age_myr).then(a.kind.cmp(&b.kind)));
        Ok(Some(run))
    }

    /// BX2: the star's core collapses at `t`, from `before` to `rem` solar
    /// masses at once, and the remnant is kicked; each planet feels the same
    /// loss and the kick (the other way) at its own drawn place on its orbit,
    /// and is kept on its new orbit or set loose. The events say what happened.
    fn collapse(
        &self,
        before: f64,
        rem: f64,
        t: f64,
        live: &mut [Live],
    ) -> Result<Vec<TimeEvent>, String> {
        let s = self.settings;
        let seed = Seed::from_text(self.spec.seed.as_deref().unwrap_or("sse4"));
        let star = &self.spec.star_address;
        let what = self.star.phase_at(t);
        let d = pair::draws_on(&seed, star, KICK_STREAM);
        let kick_law = pair::KickLaw::in_force()?;
        let sigma = s.pairs.kick_sigma_kms
            * 1e3
            * if what == Phase::BlackHole {
                s.pairs.kick_reference_msun / rem
            } else {
                1.0
            };
        let kick = [
            sigma * d.normal(0),
            sigma * d.normal(1),
            sigma * d.normal(2),
        ];
        let kick_kms = m::sqrt(kick[0] * kick[0] + kick[1] * kick[1] + kick[2] * kick[2]) / 1e3;
        let made = what.label();
        let mut out = vec![];
        let (mut kept, mut loose) = (0, 0);
        for lp in live.iter_mut().filter(|x| x.here()) {
            let pd = pair::draws_on(&seed, &lp.spec.address, KICK_STREAM);
            let at = pair::place(lp.p.a, lp.p.e, before, pd.unit(0));
            let kp = pair::kick_on(kick, 2.0 * m::PI * pd.unit(1), -1.0);
            let (an, en) = kick_law.jump(rem * pair::msun_kg(), at, kp)?;
            let (a0, e0) = (lp.p.a, lp.p.e);
            if an > 0.0 && en < 1.0 {
                kept += 1;
                lp.p.a = an / AU;
                lp.p.e = en;
            } else {
                loose += 1;
                lp.unbound = true;
                let away = m::sqrt(G * rem * pair::msun_kg() / -an) / 1e3;
                let mut numbers = BTreeMap::new();
                numbers.insert("orbit_au".into(), a0);
                numbers.insert("eccentricity".into(), e0);
                numbers.insert("speed_away_kms".into(), away);
                out.push(TimeEvent {
                    age_myr: t,
                    kind: "unbound".into(),
                    subjects: vec![lp.spec.address.clone(), star.clone()],
                    why: format!(
                        "{}'s collapse set {} loose: with {:.2} of its {:.2} solar masses blown off at once, the planet at {:.2} au moved too fast to stay bound and leaves at {:.1} km/s (Blaauw 1961)",
                        self.spec.name, lp.spec.name, before - rem, before, a0, away
                    ),
                    level: "sketch".into(),
                    plausible_future: false,
                    numbers,
                });
            }
        }
        let mut why = format!(
            "{}'s {before:.2} solar mass core collapsed into a {rem:.2} solar mass {made}; the rest was blown off at once in a supernova and the {made} was kicked at {kick_kms:.0} km/s (Hobbs et al. 2005).",
            self.spec.name
        );
        why += &match (kept, loose) {
            (0, 0) => String::new(),
            (k, 0) => format!(
                " {k} planet{} stayed bound on wider, eccentric orbits.",
                if k == 1 { "" } else { "s" }
            ),
            (0, n) => format!(
                " {n} planet{} set loose.",
                if n == 1 { " was" } else { "s were" }
            ),
            (k, n) => format!(
                " {k} planet{} stayed bound on wider, eccentric orbits and {n} {} set loose.",
                if k == 1 { "" } else { "s" },
                if n == 1 { "was" } else { "were" }
            ),
        };
        let mut numbers = BTreeMap::new();
        numbers.insert("mass_before".into(), before);
        numbers.insert("remnant_mass".into(), rem);
        numbers.insert("kick_kms".into(), kick_kms);
        out.insert(
            0,
            TimeEvent {
                age_myr: t,
                kind: "supernova".into(),
                subjects: vec![star.clone()],
                why,
                level: "sketch".into(),
                plausible_future: false,
                numbers,
            },
        );
        // All of it happens on the one date.
        for e in out.iter_mut() {
            e.plausible_future = t > self.spec.age_myr + s.horizon_myr;
        }
        Ok(out)
    }

    fn closest_pair(mass: f64, live: &[Live]) -> Option<(String, String, f64)> {
        let mut alive: Vec<&Live> = live.iter().filter(|x| x.here()).collect();
        alive.order_by(|a, b| a.p.a.total_cmp(&b.p.a));
        alive
            .windows(2)
            .map(|w| {
                let (x, y) = (w[0], w[1]);
                let rh = m::cbrt((x.p.mass + y.p.mass) / (3.0 * mass)) * 0.5 * (x.p.a + y.p.a);
                (
                    x.spec.name.clone(),
                    y.spec.name.clone(),
                    (y.p.a - x.p.a) / rh,
                )
            })
            .min_by(|a, b| a.2.total_cmp(&b.2))
    }

    /// A detailed window at age `t`: the surviving planets integrated for
    /// the window's years with the star's mass following its wind table;
    /// the orbits are written back from the window's end.
    /// Worlds the window ends on escaping orbits are set loose and returned
    /// (address, name, semi-major axis before).
    fn window(&self, t: f64, live: &mut [Live], reason: &str) -> Option<(WindowReport, Vec<Lost>)> {
        let s = self.settings;
        // A planet the giant's tide has dragged to the star in this step is
        // engulfed by the check that follows; it is not integrated.
        let r_star = self.star.state_at(t).star.radius / AU_RSUN;
        let idx: Vec<usize> = (0..live.len())
            .filter(|&k| {
                live[k].here()
                    && live[k].p.a.is_finite()
                    && live[k].p.a * (1.0 - live[k].p.e) > r_star
            })
            .collect();
        if idx.is_empty() {
            return None;
        }
        let mass = self.star.mass_at(t);
        let planets: Vec<(String, f64, Elements)> = idx
            .iter()
            .map(|&k| {
                let lp = &live[k];
                (
                    lp.spec.name.clone(),
                    lp.p.mass,
                    Elements {
                        a: lp.p.a,
                        e: lp.p.e,
                        i: lp.p.i,
                        node: lp.p.node,
                        peri: lp.p.varpi - lp.p.node,
                        mean: lp.mean,
                    },
                )
            })
            .collect();
        let inner = planets.iter().map(|p| p.2.a).fold(f64::INFINITY, f64::min);
        let dt = m::sqrt(inner * inner * inner / mass) / s.window_steps_per_orbit;
        let mut w = Window::from_elements(mass, &planets, dt);
        let e0 = w.energy();
        if !(dt.is_finite() && dt > 0.0) {
            return None;
        }
        let n = m::ceil(s.window_years / dt) as u64;
        let star = &self.star;
        let mass_of = move |yr: f64| star.mass_at(t + yr / 1.0e6);
        w.run(n, Order::Fourth, &mass_of);
        let e1 = w.energy();
        let els: Vec<Elements> = (0..idx.len()).map(|j| w.elements(j + 1)).collect();
        let mut max_da = 0.0_f64;
        let mut max_da_planet = String::new();
        for (el, &k) in els.iter().zip(&idx) {
            let da = (el.a / live[k].p.a - 1.0).abs();
            if da > max_da {
                max_da = da;
                max_da_planet = live[k].spec.name.clone();
            }
        }
        // Osculating elements carry short-period terms (Saturn's near 5:2
        // with Jupiter swings its a by a few parts in a thousand), so the
        // mean orbits are kept unless the window found a real change.
        let written_back = max_da > s.window_rewrite_da;
        let mut lost = vec![];
        for (el, &k) in els.iter().zip(&idx) {
            let lp = &mut live[k];
            lp.mean = el.mean;
            if !(el.a > 0.0 && el.e < 1.0) {
                // Unbound, a is negative and the speed far away is √(GM/−a).
                let away = if el.a < 0.0 {
                    m::sqrt(G * mass * pair::msun_kg() / (-el.a * AU)) / 1e3
                } else {
                    0.0
                };
                lost.push((lp.spec.address.clone(), lp.spec.name.clone(), lp.p.a, away));
                lp.unbound = true;
                continue;
            }
            if written_back {
                lp.p.a = el.a;
                lp.p.e = el.e;
                lp.p.i = el.i;
                lp.p.node = el.node;
                lp.p.varpi = el.node + el.peri;
            }
        }
        Some((
            WindowReport {
                age_myr: t,
                reason: reason.into(),
                years: n as f64 * dt,
                steps: n,
                energy_error: ((e1 - e0) / e0).abs(),
                max_da,
                max_da_planet,
                written_back,
            },
            lost,
        ))
    }

    fn snapshot(&self, t: f64, live: &[Live]) -> Snapshot {
        let planets = live
            .iter()
            .map(|x| PlanetNow {
                name: x.spec.name.clone(),
                address: x.spec.address.clone(),
                a_au: x.p.a,
                e: x.p.e,
                i_deg: x.p.i / DEG,
                engulfed: x.engulfed,
                unbound: x.unbound,
            })
            .collect();
        self.step(t, planets)
    }

    /// One step of a run at a star age (Myr), with the planets it has then.
    pub(crate) fn step(&self, t: f64, planets: Vec<PlanetNow>) -> Snapshot {
        Snapshot {
            age_myr: t,
            at_s: crate::branch::universe_time(self.spec, t).s,
            star: self.star_now(t),
            planets,
            worlds: vec![],
        }
    }

    /// Something that happens at a star age (Myr), with its reason.
    pub(crate) fn event(
        &self,
        t: f64,
        kind: &str,
        subjects: Vec<String>,
        why: String,
        level: &str,
        numbers: &[(&str, f64)],
    ) -> TimeEvent {
        TimeEvent {
            age_myr: t,
            kind: kind.into(),
            subjects,
            why,
            level: level.into(),
            plausible_future: t > self.spec.age_myr + self.settings.horizon_myr,
            numbers: numbers.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
        }
    }
}
