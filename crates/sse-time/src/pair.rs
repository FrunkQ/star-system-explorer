//! BX1: a pair of stars aged together, in one window, as one dated line.
//!
//! Track BX (status `handover/status/binaries.md`), Alex's rulings of 26 Nov:
//! any number of stars as nested pairs of mass centres (ruling 3), what one
//! star gives the other taken from its own budget. F7's rule table
//! (`binary.rs`) told the story of a contact but carried nothing forward;
//! here both stars keep the masses they really have, step by step:
//!
//! - each star reads its own life line (`star.rs`) at its own effective age,
//!   with its own winds; the orbit widens as winds carry mass off (a·M kept,
//!   Jeans 1924);
//! - each step the donor's radius is set against its Roche lobe
//!   (`sse.orbit.roche_lobe`, Eggleton 1983) at periastron;
//! - at first contact the critical mass ratio (Hurley, Tout and Pols 2002,
//!   `binary::q_crit`) decides: stable transfer, or a common envelope
//!   (Webbink 1984) or a merger as F7 does;
//! - stable transfer runs at the overflow rate (`sse.orbit.overflow_rate`),
//!   no faster than the donor's thermal timescale lets its envelope go
//!   (`sse.star.thermal_timescale`); the accretor takes what its own thermal
//!   timescale allows and the rest leaves the pair from beside it, carrying
//!   its orbital angular momentum; the orbit follows the angular momentum
//!   (circularised at first contact, as tides do);
//! - a main-sequence star that gains or loses mass is rebuilt at its new mass
//!   keeping its share of the main sequence (an accretor's share falls as its
//!   core mixes in fresh fuel: Hurley, Tout and Pols 2002 section 7.1);
//!   a giant keeps its core and its line, its envelope the mass it has; a
//!   donor stripped to its core becomes a white dwarf of that core;
//! - a planet round either star is swallowed when the star swells past it;
//! - BX3: gravitational waves (`sse.orbit.gw_decay`, Peters 1964) and, for a
//!   tidally locked main-sequence star with a convective envelope over a
//!   radiative core, magnetic braking (`sse.star.magnetic_braking`) drain the
//!   orbit; a red or brown dwarf so brought into touch with a white dwarf
//!   gives just what keeps it at its lobe (a cataclysmic variable), and a
//!   main-sequence donor onto a compact star has its own critical ratio.
//! - two remnants drawn together: a white dwarf fills its lobe at its cold
//!   radius and gives steadily below the critical ratio (an AM CVn star or an
//!   ultracompact X-ray binary) or is torn apart above it (Hurley, Tout and
//!   Pols 2002); two neutron stars or black holes merge when they touch, a
//!   black hole if the sum passes the heaviest neutron star.
//!
//! A node is a star or a pair of nodes; a pair inside a pair acts one level
//! up as one body at its centre of mass, its mass the sum it has at each
//! moment (computed, never stored). Only two stars side by side trade gas in
//! this step.
//!
//! BX2: a star whose core collapses (a neutron star or black hole) loses its
//! mass at once and its remnant is kicked (`sse.orbit.kick_jump`): the orbit
//! jumps to a new size and shape, or the two fly apart; each planet round
//! the dying star jumps the same way. A massive donor stripped of its
//! envelope lives on as a helium star and still explodes.
//!
//! Times are millions of years of the pair's age, like F7's events (TP1
//! converts both together); masses solar, lengths au.

use crate::binary::{common_envelope_separation, q_crit, BinaryRules};
use crate::epoch::TimeEvent;
use crate::star::{AgeingStar, StarSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::quantity::consts::*;
use sse_core::Address;
use sse_flow::Reference;
use sse_formation::lifeline::{
    helium_star_luminosity, helium_star_mass, helium_star_radius, teff, white_dwarf_radius_rsun,
    LifeLine, Phase,
};
use std::collections::BTreeMap;

/// Settings for the pair stepper (stand-ins in the fudge register).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PairSettings {
    /// Largest change in a star's radius in one step (share).
    pub radius_step: f64,
    /// Largest share of the donor's envelope given in one step.
    pub transfer_step: f64,
    /// Steps across a main sequence at the least.
    pub main_sequence_steps: u32,
    /// A step that brings a star to its lobe may overshoot it by this share.
    pub contact_step: f64,
    /// The accretor takes at most this many times its own mass over its thermal timescale.
    pub accretor_thermal_factor: f64,
    /// A main-sequence star is rebuilt at its new mass after this share changes.
    pub rebuild_share: f64,
    /// A donor's envelope below this share of its core is gone: it is stripped.
    pub strip_share: f64,
    pub max_steps: u32,
    /// Rows kept: a new row when a mass or the separation moves by this share, or a phase changes.
    pub row_share: f64,
    /// BX3: main-sequence stars between these masses (solar) have a convective
    /// envelope over a radiative core and brake; below the lower one a star is
    /// convective through and its field no longer brakes it (the period gap).
    pub braking_mass_msun: [f64; 2],
    /// BX3: tides hold a star's spin to the orbit (so braking drains the orbit)
    /// when the period is shorter than this many days.
    pub lock_period_days: f64,
    /// BX3: a main-sequence star feeding a compact one may give up to this many
    /// times its own thermal rate when the orbit's loss drives it.
    pub driven_thermal_factor: f64,
    /// BX3: a low-mass dwarf's radius goes as its mass to this power while it
    /// gives gas away (it is assumed to stay in balance).
    pub donor_radius_exponent: f64,
    /// BX3: a brown dwarf donor's radius goes as its mass to this power (−1/3,
    /// a degenerate body): the orbit then widens again (the period bounce).
    pub degenerate_radius_exponent: f64,
    /// BX2: the spread of a newborn neutron star's kick, km/s (each of three
    /// directions; Hobbs et al. 2005's Maxwellian).
    pub kick_sigma_kms: f64,
    /// BX2: a black hole's kick is the neutron star's spread scaled by this
    /// mass (solar) over its own (the same momentum, a stand-in for fallback).
    pub kick_reference_msun: f64,
    /// BX4: a white dwarf grown to this mass (solar) ignites its carbon and
    /// explodes as a type Ia supernova (just below the Chandrasekhar mass).
    pub type_ia_msun: f64,
    /// BX4: a neutron star's radius, km: the depth its gas falls, so the share
    /// of the gas's rest energy given off as X-rays.
    pub neutron_star_radius_km: f64,
    /// BX4: the share of rest energy a black hole's disc gives off.
    pub black_hole_efficiency: f64,
    /// The heaviest a neutron star can be (the Tolman-Oppenheimer-Volkoff
    /// mass, solar): 2.16 (Rezzolla, Most and Weih 2018, ApJL 852, L25). Two
    /// remnants merging into more become a black hole.
    pub neutron_star_max_msun: f64,
    /// GP6: the gas a pair sits in, which its jets push into, when nothing
    /// says otherwise: hydrogen atoms per m³ and its sound speed, m/s (the
    /// warm neutral medium, about one atom per cm³ at about 8,000 K: Ferrière
    /// 2001, Rev. Mod. Phys. 73, 1031).
    pub surroundings_h_m3: f64,
    pub surroundings_sound_m_s: f64,
    /// B3d: a neutron star's birth and size, for one a companion spins up.
    /// The kernel passes the base-time pack's `time.neutron_star`.
    #[serde(skip)]
    pub neutron_star: crate::neutron_star::NeutronStarSettings,
}

impl PairSettings {
    pub fn is_default(&self) -> bool {
        *self == PairSettings::default()
    }
}

impl Default for PairSettings {
    fn default() -> Self {
        PairSettings {
            radius_step: 0.02,
            transfer_step: 0.01,
            main_sequence_steps: 200,
            contact_step: 1e-3,
            accretor_thermal_factor: 10.0,
            rebuild_share: 0.01,
            strip_share: 0.01,
            max_steps: 400_000,
            row_share: 0.02,
            braking_mass_msun: [0.35, 1.25],
            lock_period_days: 10.0,
            driven_thermal_factor: 100.0,
            donor_radius_exponent: 0.8,
            degenerate_radius_exponent: -1.0 / 3.0,
            kick_sigma_kms: 265.0,
            kick_reference_msun: 1.4,
            type_ia_msun: 1.38,
            neutron_star_radius_km: 12.0,
            black_hole_efficiency: 0.1,
            neutron_star_max_msun: 2.16,
            surroundings_h_m3: 1e6,
            surroundings_sound_m_s: 1e4,
            neutron_star: crate::neutron_star::NeutronStarSettings::default(),
        }
    }
}

/// A star or a pair of nodes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "node", rename_all = "snake_case")]
pub enum Node {
    Star {
        address: String,
        mass_msun: f64,
    },
    Pair {
        a: Box<Node>,
        b: Box<Node>,
        separation_au: f64,
        #[serde(default)]
        eccentricity: f64,
    },
}

/// A planet circling one star of a pair.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlanetIn {
    pub address: String,
    pub host: String,
    pub semi_major_axis_au: f64,
}

/// One star at one row.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SideRow {
    pub address: String,
    pub phase: String,
    pub mass_msun: f64,
    pub core_msun: f64,
    pub radius_rsun: f64,
    pub luminosity_lsun: f64,
    pub teff_k: f64,
    /// Its radius over its Roche lobe's at periastron (0 for a pair acting as one body).
    pub lobe_fill: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PairRow {
    pub age_myr: f64,
    pub a: SideRow,
    /// None once the two have merged.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub b: Option<SideRow>,
    pub separation_au: f64,
    pub eccentricity: f64,
    pub period_days: f64,
    /// Gas leaving the donor now, solar masses a year.
    pub transfer_msun_yr: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub donor: Option<String>,
    /// Mass that has left the pair altogether so far (beyond winds), solar masses.
    pub lost_msun: f64,
    /// BX2: true once a death has unbound the two; each then ages alone.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub apart: bool,
    /// BX4: what a white dwarf, neutron star or black hole does with the gas
    /// it is given now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accretion: Option<Accretion>,
}

/// BX4: a compact star fed by its partner.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Accretion {
    /// "novae", "steady_burning", "wind_burning" (a white dwarf) or "x_ray" (a
    /// neutron star or black hole).
    pub kind: String,
    pub accretor: String,
    /// Share of the gas it is given that it keeps.
    pub kept_share: f64,
    /// Novae: the time from one to the next, years; the hydrogen layer's mass
    /// when it ignites, solar masses; the peak's absolute magnitude and
    /// light (W); days to fade three magnitudes.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub recurrence_yr: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub ignition_msun: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub peak_magnitude: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub peak_luminosity_w: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub decline_days: f64,
    /// X-rays: the disc's light, W.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub luminosity_w: f64,
    /// B3d: a fed neutron star's spin period now and the period the gas
    /// pushes it towards, s, and its field, T, as the gas buries it.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub spin_period_s: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub equilibrium_period_s: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub field_t: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlanetFate {
    pub address: String,
    pub host: String,
    pub fate: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at_myr: Option<f64>,
    pub semi_major_axis_au: f64,
    /// BX2: what a host's death left the orbit (0 while it is a circle).
    #[serde(default, skip_serializing_if = "is_zero")]
    pub eccentricity: f64,
}

fn is_zero(x: &f64) -> bool {
    *x == 0.0
}

/// A pair's life as one dated line.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PairLine {
    pub to_myr: f64,
    pub rows: Vec<PairRow>,
    pub events: Vec<TimeEvent>,
    pub planets: Vec<PlanetFate>,
    /// The pairs inside this one, each with its own line.
    pub inner: Vec<PairLine>,
    pub why: Vec<String>,
    pub stand_ins: Vec<String>,
    pub references: Vec<Reference>,
}

/// BX3: the share of its mass a driven dwarf is probed at to read how its
/// radius follows its mass from the star model.
const DRIVEN_PROBE: f64 = 0.99;

const G_AU: f64 = 4.0 * m::PI * m::PI; // au³ per solar mass per year², by Kepler's law in these units

pub(crate) fn msun_kg() -> f64 {
    GM_SUN / G
}
fn rsun_au() -> f64 {
    R_SUN / AU
}

/// BX2: a line ending in a neutron star or black hole ends in a collapse.
pub(crate) fn collapses(p: Phase) -> bool {
    matches!(p, Phase::NeutronStar | Phase::BlackHole)
}

/// One star of a pair, with the mass it really has.
#[derive(Clone)]
struct Star {
    address: String,
    z: f64,
    settings: StarSettings,
    star: AgeingStar,
    /// Effective age minus the pair's age, Myr.
    offset: f64,
    mass: f64,
    /// The life line's own wind mass at the last step, to apply its winds.
    wind_ref: f64,
    /// Mass at the last rebuild.
    built_at: f64,
    /// A stripped core's own line (a white dwarf from the moment it was bared).
    bare: Option<LifeLine>,
    /// BX2: its core has collapsed (its age is never before its line's end again).
    collapsed: bool,
    /// B3d: a neutron star being spun up by its partner's gas.
    recycle: Option<Recycle>,
}

/// B3d: a fed neutron star's spin and field.
#[derive(Clone)]
struct Recycle {
    spinner: crate::neutron_star::Spinner,
    period: f64,
    /// The field when the feeding began, T.
    field_before: f64,
    accreted_kg: f64,
}

struct Now {
    phase: Phase,
    radius_rsun: f64,
    lum: f64,
    teff: f64,
    core: f64,
}

impl Star {
    fn new(address: &str, mass: f64, z: f64, settings: &StarSettings) -> Result<Star, String> {
        let star = AgeingStar::new(mass, z, settings.clone())?;
        Ok(Star {
            address: address.into(),
            z,
            settings: settings.clone(),
            wind_ref: star.mass_at(0.0),
            star,
            offset: 0.0,
            mass,
            built_at: mass,
            bare: None,
            collapsed: false,
            recycle: None,
        })
    }

    fn te(&self, t: f64) -> f64 {
        if self.collapsed {
            (t + self.offset).max(self.line().t_end)
        } else {
            t + self.offset
        }
    }

    fn now(&self, t: f64) -> Now {
        if let Some(l) = &self.bare {
            // BX2: a stripped core bound to collapse is a helium star until then.
            if self.te(t) < l.t_end && collapses(l.remnant) {
                let lum = helium_star_luminosity(self.mass);
                let r = helium_star_radius(self.mass);
                return Now {
                    phase: Phase::WolfRayet,
                    radius_rsun: r,
                    lum,
                    teff: teff(lum, r),
                    core: self.mass,
                };
            }
            let st = l.state_at(&self.star.fits, self.te(t).max(l.t_end));
            return Now {
                phase: st.phase,
                radius_rsun: self.radius_of(st.phase, st.radius),
                lum: st.luminosity,
                teff: st.teff,
                core: self.mass,
            };
        }
        let te = self.te(t);
        let st = self.star.state_with_mass(te, self.mass);
        let core = if st.phase.is_remnant() {
            self.mass
        } else {
            let mut c = self.star.core_at(te);
            // BX2: past its main sequence a star bound to collapse has the
            // helium core of a helium star as bright as it (HPT00 eq. 77
            // inverted), not the sketch's share of its remnant.
            if collapses(self.star.line.remnant)
                && !matches!(st.phase, Phase::MainSequence | Phase::PreMainSequence)
            {
                c = c.max(helium_star_mass(st.luminosity));
            }
            c.min(self.mass)
        };
        Now {
            phase: st.phase,
            radius_rsun: self.radius_of(st.phase, st.radius),
            lum: st.luminosity,
            teff: st.teff,
            core,
        }
    }

    /// A white dwarf's radius is a cold one's at the mass it has now (it
    /// swells as it gives gas and shrinks as it gains it), not its line's.
    fn radius_of(&self, phase: Phase, line_radius: f64) -> f64 {
        if phase == Phase::WhiteDwarf {
            white_dwarf_radius_rsun(self.mass)
        } else {
            line_radius
        }
    }

    /// The star is now a remnant of `phase` and `mass` (two remnants merged).
    fn become_remnant(&mut self, t: f64, phase: Phase, mass: f64) {
        let te = self.te(t);
        let mut l = self.line().clone();
        l.remnant = phase;
        l.remnant_mass = mass;
        l.t_end = l.t_end.min(te);
        self.bare = Some(l);
        self.mass = mass;
        self.collapsed = collapses(phase);
    }

    fn remnant(&self, t: f64) -> bool {
        self.bare.is_some() || self.now(t).phase.is_remnant()
    }

    /// Apply the life line's own winds since the last step.
    fn winds(&mut self, t: f64) -> f64 {
        if self.bare.is_some() || self.collapsed {
            return 0.0;
        }
        let w = self.star.mass_at(self.te(t));
        let d = w - self.wind_ref;
        self.wind_ref = w;
        // A remnant has the life line's remnant mass, whatever the pair gave it.
        if self.now(t).phase.is_remnant() && self.mass > w && d < 0.0 {
            let lost = self.mass - self.mass.min(w.max(self.star.line.remnant_mass));
            self.mass -= lost;
            return -lost;
        }
        self.mass = (self.mass + d).max(1e-3);
        d
    }

    /// A main-sequence star whose mass has moved is rebuilt at its new mass,
    /// keeping its share of the main sequence (`fresh` below 1 for an
    /// accretor whose core mixes in new fuel).
    fn rebuild(&mut self, t: f64, accreting: bool) -> Result<(), String> {
        self.rebuild_past(t, accreting, 0.01)
    }

    /// `rebuild` once the mass has moved by more than `share` of it; a dwarf
    /// fed to a compact star by the orbit's loss is rebuilt at every step
    /// (share 0), so its radius never jumps at a rebuild and pulls it out of
    /// its lobe (BX3).
    fn rebuild_past(&mut self, t: f64, accreting: bool, share: f64) -> Result<(), String> {
        if self.bare.is_some()
            || self.mass == self.built_at
            || (self.mass - self.built_at).abs() < share * self.built_at
        {
            return Ok(());
        }
        let te = self.te(t);
        let ph = self.star.line.phase_at(te);
        if !matches!(ph, Phase::MainSequence | Phase::PreMainSequence) {
            return Ok(());
        }
        let share = (te / self.star.line.t_tms).clamp(0.0, 1.0);
        let fresh = if accreting {
            self.built_at / self.mass
        } else {
            1.0
        };
        let star = AgeingStar::new(self.mass, self.z, self.settings.clone())?;
        let te_new = (share * fresh).min(0.999) * star.line.t_tms;
        self.offset = te_new - t;
        self.wind_ref = star.mass_at(te_new);
        self.star = star;
        self.built_at = self.mass;
        Ok(())
    }

    /// BX3: the radius this star would have now if it were rebuilt at mass
    /// `m` (a donor losing mass, not accreting); the radius at its mass on its
    /// own line once it is past the main sequence.
    fn radius_rebuilt(&self, t: f64, m: f64) -> Result<f64, String> {
        let te = self.te(t);
        if self.bare.is_some()
            || !matches!(
                self.star.line.phase_at(te),
                Phase::MainSequence | Phase::PreMainSequence
            )
        {
            return Ok(self.star.state_with_mass(te, m).radius);
        }
        let share = (te / self.star.line.t_tms).clamp(0.0, 1.0);
        let star = AgeingStar::new(m, self.z, self.settings.clone())?;
        let te_new = share.min(0.999) * star.line.t_tms;
        Ok(star.state_with_mass(te_new, m).radius)
    }

    /// Bare the core: the rest of the envelope is gone. A core bound to become
    /// a white dwarf is one from now; one bound to collapse (BX2) burns on as
    /// a helium star to the line's end, then explodes.
    fn strip(&mut self, t: f64, core: f64) {
        let mut l = self.star.line.clone();
        // The bare core ends by its own mass (the one remnant rule): a
        // stripped star that would have made a black hole alone may leave
        // a neutron star, or a white dwarf.
        let feh = sse_core::math::log10(l.z / sse_formation::hurley::Z_SUN);
        let end = sse_cosmos::death::remnant(l.initial_mass, core, feh, Some(core));
        if !end.kind.collapses() || l.t_end <= self.te(t) {
            let te = self.te(t);
            l.remnant = Phase::WhiteDwarf;
            l.remnant_mass = core;
            // A white dwarf from now, whatever stage it was stripped in:
            // every earlier stage ends here (before, a main-sequence donor's
            // bare core read as a main-sequence star of its old size until
            // its old main sequence would have ended).
            l.t_zams = l.t_zams.min(te);
            l.t_tms = l.t_tms.min(te);
            l.t_bgb = l.t_bgb.min(te);
            l.t_strip = l.t_strip.min(te);
            l.t_end = te;
        } else {
            l.t_strip = self.te(t);
            l.remnant = if end.kind == sse_cosmos::death::Kind::BlackHole {
                Phase::BlackHole
            } else {
                Phase::NeutronStar
            };
            l.remnant_mass = end.mass_msun.min(core);
        }
        self.bare = Some(l);
        self.mass = core;
    }

    fn line(&self) -> &LifeLine {
        self.bare.as_ref().unwrap_or(&self.star.line)
    }

    /// BX2: the pair's age at which this star's core collapses, if it will.
    fn collapse_at(&self) -> Option<f64> {
        let l = self.line();
        (!self.collapsed && collapses(l.remnant)).then_some(l.t_end - self.offset)
    }

    /// BX2: the star dies now: its mass drops at once to its remnant's.
    /// Returns the mass it had.
    fn collapse(&mut self) -> f64 {
        let before = self.mass;
        self.mass = self.line().remnant_mass.min(before);
        self.collapsed = true;
        before
    }

    fn row(&self, t: f64, fill: f64) -> SideRow {
        let n = self.now(t);
        SideRow {
            address: self.address.clone(),
            phase: n.phase.label().into(),
            mass_msun: self.mass,
            core_msun: n.core,
            radius_rsun: n.radius_rsun,
            luminosity_lsun: n.lum,
            teff_k: n.teff,
            lobe_fill: fill,
        }
    }

    /// Mass over its thermal timescale, solar masses a year.
    fn thermal_rate(&self, t: f64, envelope_only: bool, laws: &PairLaws) -> Result<f64, String> {
        let n = self.now(t);
        let core = if envelope_only { n.core } else { 0.0 };
        let tau = laws.thermal.run1(&[
            self.mass * msun_kg(),
            core * msun_kg(),
            n.radius_rsun * R_SUN,
            n.lum.max(1e-6) * L_SUN,
        ])? / JULIAN_YEAR;
        let m = if envelope_only {
            self.mass - n.core
        } else {
            self.mass
        };
        Ok(m.max(0.0) / tau.max(1.0))
    }
}

/// What a donor can give, solar masses: its envelope over its core, or the
/// whole of a brown dwarf, which is degenerate through and through with no
/// core apart from itself (BX-reach: taking its "envelope" as nothing held it
/// to 1e-8 solar masses a step, so a period-bounce feed ran out of steps).
fn givable(mass: f64, n: &Now) -> f64 {
    if degenerate(n.phase) {
        mass
    } else {
        (mass - n.core).max(0.0)
    }
}

/// Held up by degeneracy, so it gives from its whole mass and swells as it
/// shrinks: a brown dwarf or a white dwarf.
fn degenerate(p: Phase) -> bool {
    matches!(p, Phase::BrownDwarf | Phase::WhiteDwarf)
}

/// BX3: a main-sequence star's convective envelope, solar masses: all of it
/// below the lower braking mass, a share falling to none at the upper one
/// (after Hurley, Pols and Tout 2000, `M_env,0`), none otherwise.
fn convective_envelope(mass: f64, phase: Phase, set: &PairSettings) -> f64 {
    let [lo, hi] = set.braking_mass_msun;
    if !matches!(phase, Phase::MainSequence | Phase::PreMainSequence) || mass >= hi {
        return 0.0;
    }
    if mass < lo {
        return mass;
    }
    let x = (hi - mass) / (hi - lo);
    lo * x * x
}

/// BX3: the orbit's angular momentum lost each year (solar masses au² a year,
/// as J = m1 m2 sqrt(G a / M) in those units), and the separation's own
/// rate from gravitational waves (au a year), both negative.
fn orbit_losses(
    s: &[Star; 2],
    t: f64,
    a: f64,
    laws: &PairLaws,
    set: &PairSettings,
    braking: &mut bool,
) -> Result<(f64, f64), String> {
    let mut sides = [Side::default(); 2];
    for k in 0..2 {
        let n = s[k].now(t);
        sides[k] = Side {
            mass: s[k].mass,
            radius_rsun: n.radius_rsun,
            // A bare core has no braking wind.
            envelope: if s[k].bare.is_some() {
                0.0
            } else {
                convective_envelope(s[k].mass, n.phase, set)
            },
        };
    }
    orbit_loss_rates(&sides, a, laws, set, braking)
}

/// GP6: what the orbit's losses need of one star: its mass and radius (solar)
/// and its convective envelope over a radiative core (solar; 0 for none).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Side {
    pub mass: f64,
    pub radius_rsun: f64,
    pub envelope: f64,
}

/// BX3 and GP6: the orbit's losses from the two stars as they are, the one
/// path the stepper and a pair read as it is now (`giving_now`) share:
/// gravitational waves always, magnetic braking from each tidally locked star
/// with a convective envelope over a radiative core.
pub(crate) fn orbit_loss_rates(
    s: &[Side; 2],
    a: f64,
    laws: &PairLaws,
    set: &PairSettings,
    braking: &mut bool,
) -> Result<(f64, f64), String> {
    let (m1, m2) = (s[0].mass, s[1].mass);
    let ms = msun_kg();
    let adot = laws.waves.run1(&[m1 * ms, m2 * ms, a * AU])? / AU * JULIAN_YEAR;
    let mut jdot = 0.0;
    let p_days = kepler_days(a, m1 + m2);
    *braking = false;
    if p_days < set.lock_period_days {
        let omega = 2.0 * m::PI / (p_days * DAY);
        for side in s {
            let env = side.envelope;
            // A star convective through has no braking field (disrupted braking).
            if env <= 0.0 || env >= side.mass {
                continue;
            }
            let si =
                laws.braking
                    .run1(&[side.mass * ms, env * ms, side.radius_rsun * R_SUN, omega])?;
            // kg m2 s-2 to solar masses au2 per year, per year.
            jdot += si / (ms * AU * AU) * JULIAN_YEAR * JULIAN_YEAR;
            *braking = true;
        }
    }
    Ok((jdot, adot))
}

/// BX3 and GP6: a donor at radius `r0` (au) giving `dm` solar masses to a
/// partner that keeps `kept` of it, the rest leaving from beside the partner
/// with its orbital angular momentum: its radius over its Roche lobe after,
/// its radius going as its mass to the `zeta`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn fill_after_giving(
    laws: &PairLaws,
    md: f64,
    ma: f64,
    a: f64,
    r0: f64,
    zeta: f64,
    dm: f64,
    kept: f64,
) -> Result<f64, String> {
    let (md2, ma2) = (md - dm, ma + kept);
    let a2 = laws.transfer.run1(&[md, ma, a, dm, kept])?;
    let r2 = r0 * m::pow(md2 / md, zeta);
    Ok(r2 / crate::binary::roche_lobe(md2 / ma2, a2))
}

/// BX3 and GP6: the gas a donor driven by the orbit's loss gives to stay at its
/// lobe: the least of `cap` that brings `fill_after` back to 1, or all of
/// `cap` when even that does not.
pub(crate) fn hold_at_lobe(
    cap: f64,
    fill_after: impl Fn(f64) -> Result<f64, String>,
) -> Result<f64, String> {
    if fill_after(cap)? > 1.0 {
        return Ok(cap);
    }
    let (mut lo, mut hi) = (0.0, cap);
    for _ in 0..40 {
        let mid = 0.5 * (lo + hi);
        if fill_after(mid)? > 1.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Ok(hi)
}

/// GP6: a star's phase from the word its facts carry (`Phase::label`), main
/// sequence when the word is not one of them.
pub fn phase_of(word: &str) -> Phase {
    use Phase::*;
    [
        PreMainSequence,
        MainSequence,
        HertzsprungGap,
        Giant,
        WolfRayet,
        BrownDwarf,
        WhiteDwarf,
        NeutronStar,
        BlackHole,
    ]
    .into_iter()
    .find(|p| p.label() == word)
    .unwrap_or(MainSequence)
}

/// The blocks a pair runs by, held for the stepper's loop: how fast gas crosses
/// and how fast a star can let it go; what drains the orbit; the jump at a
/// death; what a compact star can swallow; and what a fed white dwarf keeps of
/// its gas, when its hydrogen layer goes off and how bright that nova is.
pub(crate) struct PairLaws {
    overflow: sse_physics::Law,
    thermal: sse_physics::Law,
    waves: sse_physics::Law,
    braking: sse_physics::Law,
    kick: KickLaw,
    eddington: sse_physics::Law,
    burning: sse_physics::Law,
    ignition: sse_physics::Law,
    peak: sse_physics::Law,
    /// RB5: the orbit after gas is given, after its losses, after winds.
    transfer: sse_physics::Law,
    drain: sse_physics::Law,
    wind: sse_physics::Law,
}

impl PairLaws {
    /// The blocks in force; take it inside the call that installed them.
    pub(crate) fn in_force() -> Result<Self, String> {
        Ok(PairLaws {
            overflow: sse_physics::law("sse.orbit.overflow_rate")?,
            thermal: sse_physics::law("sse.star.thermal_timescale")?,
            waves: sse_physics::law("sse.orbit.gw_decay")?,
            braking: sse_physics::law("sse.star.magnetic_braking")?,
            kick: KickLaw::in_force()?,
            eddington: sse_physics::law("sse.feed.eddington")?,
            burning: sse_physics::law("sse.star.white_dwarf_burning")?,
            ignition: sse_physics::law("sse.star.nova_ignition")?,
            peak: sse_physics::law("sse.star.nova_peak")?,
            transfer: sse_physics::law("sse.orbit.separation_after_transfer")?,
            drain: sse_physics::law("sse.orbit.separation_after_drain")?,
            wind: sse_physics::law("sse.orbit.separation_after_wind")?,
        })
    }

    /// Gas (kg/s) off a star of `mass` solar masses at `fill` times its lobe.
    fn overflow_kg_s(&self, mass: f64, fill: f64) -> Result<f64, String> {
        self.overflow.run1(&[mass * msun_kg(), fill])
    }

    /// The feeding rate (kg/s) at which a compact star's own light holds the gas off.
    fn eddington_rate(&self, m_kg: f64, efficiency: f64) -> Result<f64, String> {
        let mut out = [0.0; 2];
        self.eddington.run_into(&[m_kg, efficiency], &mut out)?;
        Ok(out[1])
    }
}

/// BX2: the orbit's jump when one of two bodies loses mass at once and is
/// kicked (`sse.orbit.kick_jump`), held for a loop over a dying star's planets.
pub(crate) struct KickLaw(sse_physics::Law);

impl KickLaw {
    /// The block in force; take it inside the call that installed it.
    pub(crate) fn in_force() -> Result<Self, String> {
        sse_physics::law("sse.orbit.kick_jump").map(KickLaw)
    }

    /// `ma_kg` is the two's mass after, `r` the distance between them (m),
    /// (`vt`, `vr`) the relative speed along the motion and outward just before,
    /// `k` the kick along the motion, outward and out of the plane (m/s).
    /// Gives the new semi-major axis (m, negative when they come apart) and
    /// eccentricity.
    pub(crate) fn jump(
        &self,
        ma_kg: f64,
        (r, vt, vr): (f64, f64, f64),
        k: [f64; 3],
    ) -> Result<(f64, f64), String> {
        let mut out = [0.0; 2];
        self.0
            .run_into(&[ma_kg, r, vt, vr, k[0], k[1], k[2]], &mut out)?;
        Ok((out[0], out[1]))
    }
}

/// BX4 and GP6: the share of gas a compact star keeps when fed at `rate_kg_s`:
/// a white dwarf as its burning allows (`sse.star.white_dwarf_burning`; all of
/// it lost again in novae below steady burning), a neutron star or black hole
/// up to its Eddington rate. 0 for anything else (a star's own share is its
/// thermal timescale's, the stepper's affair).
pub(crate) fn compact_keeps(
    phase: Phase,
    mass_msun: f64,
    rate_kg_s: f64,
    laws: &PairLaws,
    set: &PairSettings,
) -> Result<f64, String> {
    let m_kg = mass_msun * msun_kg();
    Ok(match phase {
        Phase::WhiteDwarf => laws.burning.run1(&[m_kg, rate_kg_s])?,
        Phase::NeutronStar | Phase::BlackHole => {
            let eta = if phase == Phase::BlackHole {
                set.black_hole_efficiency
            } else {
                G * m_kg / (set.neutron_star_radius_km * 1e3 * C * C)
            };
            let edd = laws.eddington_rate(m_kg, eta)?;
            if rate_kg_s > 0.0 {
                rate_kg_s.min(edd) / rate_kg_s
            } else {
                1.0
            }
        }
        _ => 0.0,
    })
}

/// GP6: one star of a pair as its facts give it now.
#[derive(Clone, Debug, PartialEq)]
pub struct StarFacts {
    pub phase: Phase,
    pub mass_msun: f64,
    pub radius_rsun: f64,
    /// Surface temperature, K; its thermal timescale needs it.
    pub teff_k: Option<f64>,
}

/// GP6: the blocks `giving_now` reads by, for a read to name: the overflow fit
/// and thermal timescale it runs, the orbit's loss it shares with the stepper.
pub const GIVING_BLOCKS: &[&str] = &[
    "sse.orbit.roche_lobe",
    "sse.orbit.overflow_rate",
    "sse.star.thermal_timescale",
    "sse.orbit.gw_decay",
    "sse.star.magnetic_braking",
];

/// GP6: what a star overfilling its lobe gives now, and why.
#[derive(Clone, Debug, PartialEq)]
pub struct GivingNow {
    /// Solar masses a year.
    pub rate_msun_yr: f64,
    /// "driven" (held at its lobe by the orbit's loss), "thermal" (the donor
    /// heavier than the lobe's shrinking lets it keep up with, giving on its
    /// thermal timescale) or "overflow" (the overflow fit, no faster than the
    /// thermal timescale: a swelling giant, or a star overfilling past
    /// what the orbit's loss alone would drive).
    pub regime: &'static str,
    pub why: String,
}

/// A rate in solar masses a year, as words: 1.2e-9.
fn sci(x: f64) -> String {
    format!("{x:.1e}")
}

/// GP6: the rate a pair read as it is now gives at, from its facts alone, by
/// the stepper's own rules (one path): a main-sequence or brown dwarf donor
/// is held at its lobe by what the orbit loses (`orbit_loss_rates`,
/// `fill_after_giving`, `hold_at_lobe`) up to the stepper's driven cap; one
/// whose lobe shrinks faster than it does as it gives gives on its thermal
/// timescale; a giant at the overflow fit no faster than its thermal
/// timescale (its swelling, the real driver, needs its history). A star
/// overfilling further than its lobe gives at the larger of the driven rate
/// and the overflow fit. `fill` is the donor's radius over its lobe now.
pub fn giving_now(
    d: &StarFacts,
    acc: &StarFacts,
    a: f64,
    fill: f64,
    set: &PairSettings,
) -> Result<GivingNow, String> {
    let none = |why: &str| GivingNow {
        rate_msun_yr: 0.0,
        regime: "none",
        why: why.into(),
    };
    if fill < 1.0 || d.mass_msun <= 0.0 || acc.mass_msun <= 0.0 || a <= 0.0 {
        return Ok(none("The star sits inside its Roche lobe: no gas crosses."));
    }
    let (md, ma) = (d.mass_msun, acc.mass_msun);
    let laws = PairLaws::in_force()?;
    let over = laws.overflow_kg_s(md, fill)? / msun_kg() * JULIAN_YEAR;
    // Its thermal rate: all of it over its Kelvin-Helmholtz time, its light
    // from its size and surface temperature (no core is in its facts).
    let thermal = match d.teff_k.filter(|t| *t > 0.0 && d.radius_rsun > 0.0) {
        Some(t) => {
            let lum = 4.0
                * m::PI
                * m::pow(d.radius_rsun * R_SUN, 2.0)
                * STEFAN_BOLTZMANN
                * m::pow(t, 4.0);
            let tau = laws
                .thermal
                .run1(&[md * msun_kg(), 0.0, d.radius_rsun * R_SUN, lum])?
                / JULIAN_YEAR;
            Some(md / tau.max(1.0))
        }
        None => None,
    };
    let dwarf = d.phase == Phase::BrownDwarf;
    let main_seq = matches!(d.phase, Phase::MainSequence | Phase::PreMainSequence);
    // Crossing the Hertzsprung gap a star swells on its thermal timescale, and
    // gives at that pace.
    if let (Phase::HertzsprungGap, Some(th)) = (d.phase, thermal) {
        return Ok(GivingNow {
            rate_msun_yr: th,
            regime: "thermal",
            why: format!(
                "Crossing the Hertzsprung gap it swells on its thermal timescale and gives at that pace: {} solar masses a year.",
                sci(th)
            ),
        });
    }
    if !(dwarf || main_seq) {
        let rate = thermal.map_or(over, |th| over.min(th));
        return Ok(GivingNow {
            rate_msun_yr: rate,
            regime: "overflow",
            why: format!(
                "The {} overfills its lobe {:.0}% and gives {} solar masses a year at the overflow fit{} (its swelling, which really drives it, needs its history).",
                d.phase.label(),
                (fill - 1.0) * 100.0,
                sci(rate),
                if thermal.is_some_and(|th| th < over) { ", held to its thermal timescale" } else { "" }
            ),
        });
    }
    // Held at its lobe: a short span of the orbit's loss, the gas that puts
    // it back at its lobe, over the span.
    let sides = [
        Side {
            mass: md,
            radius_rsun: d.radius_rsun,
            envelope: if dwarf {
                0.0
            } else {
                convective_envelope(md, d.phase, set)
            },
        },
        Side {
            mass: ma,
            radius_rsun: acc.radius_rsun,
            envelope: if acc.phase.is_remnant() {
                0.0
            } else {
                convective_envelope(ma, acc.phase, set)
            },
        },
    ];
    let mut braking = false;
    let (jdot, adot) = orbit_loss_rates(&sides, a, &laws, set, &mut braking)?;
    let mt = md + ma;
    let j = md * ma * m::sqrt(G_AU * a / mt);
    // A span short against the orbit's own time to drain (years).
    let drain = (j / (-jdot).max(1e-300)).min(a / (-adot).max(1e-300));
    let span = 1e-6 * drain.min(1e12);
    let a2 = laws.drain.run1(&[md, ma, a, jdot * span, adot * span])?;
    let r0 = crate::binary::roche_lobe(md / ma, a);
    let zeta = if dwarf {
        set.degenerate_radius_exponent
    } else {
        set.donor_radius_exponent
    };
    let compact = acc.phase.is_remnant();
    let fill_after = |dm: f64| -> Result<f64, String> {
        let kept = if compact {
            let rate = dm * msun_kg() / (span * JULIAN_YEAR);
            dm * compact_keeps(acc.phase, ma, rate, &laws, set)?
        } else {
            0.0
        };
        fill_after_giving(&laws, md, ma, a2, r0, zeta, dm, kept)
    };
    // Whether giving brings it back inside: if its lobe shrinks faster than
    // the star as it gives, no rate holds it there.
    let probe = 1e-9 * md;
    let stable = fill_after(probe)? < fill_after(0.0)?;
    if !stable {
        let rate = thermal.unwrap_or(over);
        return Ok(GivingNow {
            rate_msun_yr: rate,
            regime: "thermal",
            why: format!(
                "At {:.2} times its partner's mass its lobe shrinks faster than it does as it gives, so it pours its gas out as fast as its own heat lets it adjust: {} solar masses a year, on its thermal timescale.",
                md / ma,
                sci(rate)
            ),
        });
    }
    let cap = if dwarf {
        set.transfer_step * md
    } else {
        thermal.map_or(set.transfer_step * md, |th| {
            th * set.driven_thermal_factor * span
        })
    };
    let driven = hold_at_lobe(cap, fill_after)? / span;
    let pushed = thermal.map_or(over, |th| over.min(th));
    let rate = driven.max(pushed);
    let why_drive = if braking {
        "magnetic braking and gravitational waves"
    } else {
        "gravitational waves"
    };
    Ok(GivingNow {
        rate_msun_yr: rate,
        regime: if driven >= pushed {
            "driven"
        } else {
            "overflow"
        },
        why: if driven >= pushed {
            format!("As {why_drive} draw the orbit in, the star gives just what keeps it at its lobe: {} solar masses a year.", sci(rate))
        } else {
            format!("The star overfills its lobe {:.0}%, past what the orbit's loss alone would hold it at ({} solar masses a year), and gives {} at the overflow fit.", (fill - 1.0) * 100.0, sci(driven), sci(rate))
        },
    })
}

// plumbing: Kepler's period in au, solar masses and days
fn kepler_days(a_au: f64, m: f64) -> f64 {
    m::sqrt(a_au * a_au * a_au / m.max(1e-9)) * JULIAN_YEAR / DAY
}

/// Lobe fill of `d` against `acc` at periastron.
fn fill(d: &Star, acc: &Star, t: f64, peri: f64) -> f64 {
    let n = d.now(t);
    // A white dwarf fills its lobe like any star once the orbit is close
    // enough (the cold radius it has); other remnants and bare helium
    // stars do not.
    if n.phase != Phase::WhiteDwarf && (n.phase.is_remnant() || d.bare.is_some()) {
        return 0.0;
    }
    n.radius_rsun * rsun_au() / crate::binary::roche_lobe(d.mass / acc.mass, peri)
}

/// BX2: the draws for one body's death or jump, keyed by its address.
fn kick_draws(seed: &Seed, address: &str) -> Draws {
    draws_on(seed, address, "time.pair.kick.v1")
}

/// BX2: the draws for one body on a named stream, keyed by its address.
pub(crate) fn draws_on(seed: &Seed, address: &str, stream: &str) -> Draws {
    let at = address
        .parse::<Address>()
        .unwrap_or_else(|_| Address::universe("pair").expect("a valid address"));
    Draws::new(*seed, at, Stream::new(stream).expect("a valid stream"))
}

/// BX2: where a body is on an orbit of `a_au` and `e` round `m_msun` at the
/// mean anomaly `turn` (a share of the orbit): the distance (m) and the
/// relative speed across and along the line between them (m/s).
// plumbing: a place on a Kepler orbit
pub(crate) fn place(a_au: f64, e: f64, m_msun: f64, turn: f64) -> (f64, f64, f64) {
    let mean = 2.0 * m::PI * turn;
    let mut ea = if e > 0.8 { m::PI } else { mean };
    for _ in 0..50 {
        ea -= (ea - e * m::sin(ea) - mean) / (1.0 - e * m::cos(ea));
    }
    let am = a_au * AU;
    let gm = G * m_msun * msun_kg();
    let r = am * (1.0 - e * m::cos(ea));
    let vr = m::sqrt(gm * am) * e * m::sin(ea) / r;
    let vt = m::sqrt(gm * am * (1.0 - e * e)) / r;
    (r, vt, vr)
}

/// BX2: a kick (m/s, in the orbits' plane and out of it) seen from an orbit
/// whose line between the two points at `angle` (radians): (along the
/// motion, outward, out of the plane).
// plumbing: turning a vector to the orbit's own axes
pub(crate) fn kick_on(k: [f64; 3], angle: f64, sign: f64) -> [f64; 3] {
    let (c, sn) = (m::cos(angle), m::sin(angle));
    [
        sign * (-k[0] * sn + k[1] * c),
        sign * (k[0] * c + k[1] * sn),
        sign * k[2],
    ]
}

/// BX4: what a compact accretor keeps of `dm` solar masses given over `step`
/// Myr, and what it does with it: a white dwarf saves it for novae, burns it
/// steadily or blows a wind (`sse.star.white_dwarf_burning`); a neutron star or
/// black hole takes up to its Eddington rate and shines in X-rays.
fn compact_takes(
    acc: &Star,
    t: f64,
    dm: f64,
    step: f64,
    laws: &PairLaws,
    set: &PairSettings,
) -> Result<(f64, Accretion), String> {
    let secs = step * 1e6 * JULIAN_YEAR;
    let m_kg = acc.mass * msun_kg();
    let rate = dm * msun_kg() / secs.max(1e-30);
    let phase = acc.now(t).phase;
    let mut out = Accretion {
        kind: String::new(),
        accretor: acc.address.clone(),
        kept_share: 0.0,
        recurrence_yr: 0.0,
        ignition_msun: 0.0,
        peak_magnitude: 0.0,
        peak_luminosity_w: 0.0,
        decline_days: 0.0,
        luminosity_w: 0.0,
        spin_period_s: 0.0,
        equilibrium_period_s: 0.0,
        field_t: 0.0,
    };
    if phase == Phase::WhiteDwarf {
        let mut burns = [0.0; 2];
        laws.burning.run_into(&[m_kg, rate], &mut burns)?;
        let [eta, regime] = burns;
        out.kept_share = eta;
        out.kind = if regime == 0.0 {
            "novae"
        } else if regime == 1.0 {
            "steady_burning"
        } else {
            "wind_burning"
        }
        .into();
        if regime == 0.0 {
            let r = white_dwarf_radius_rsun(acc.mass) * R_SUN;
            let mut layer = [0.0; 2];
            laws.ignition.run_into(&[m_kg, r, rate], &mut layer)?;
            let [ign, trec] = layer;
            let mut flare = [0.0; 3];
            laws.peak.run_into(&[m_kg], &mut flare)?;
            let [mb, t3, lp] = flare;
            out.recurrence_yr = trec / JULIAN_YEAR;
            out.ignition_msun = ign / msun_kg();
            out.peak_magnitude = mb;
            out.peak_luminosity_w = lp;
            out.decline_days = t3 / DAY;
        }
        return Ok((dm * eta, out));
    }
    // A neutron star or black hole: the gas falls to its surface or its disc's
    // inner edge, giving off a share of its rest energy; no faster than its
    // own light allows (Eddington).
    let c2 = C * C;
    let eta = if phase == Phase::BlackHole {
        set.black_hole_efficiency
    } else {
        G * m_kg / (set.neutron_star_radius_km * 1e3 * c2)
    };
    let edd = laws.eddington_rate(m_kg, eta)?;
    let kept_rate = rate.min(edd);
    out.kind = "x_ray".into();
    out.kept_share = if rate > 0.0 { kept_rate / rate } else { 0.0 };
    out.luminosity_w = eta * kept_rate * c2;
    Ok((dm * out.kept_share, out))
}

/// B3d: a neutron star swallowing `kept` solar masses over `step` Myr is spun
/// up by it and its field buried (`sse.remnant.field_burial`,
/// `sse.remnant.magnetosphere`, `sse.remnant.gravitational_wave_spin_limit`,
/// `sse.remnant.accretion_spin_up`). It starts
/// from its own birth and spin-down (`neutron_star::birth`) the first time it
/// is fed; the torque turns over at equilibrium, so a weakening feed spins
/// it down again. Its dipole braking after the feed ends is not yet carried.
fn spin_up(
    st: &mut Star,
    t: f64,
    kept: f64,
    step: f64,
    seed: &Seed,
    set: &PairSettings,
    acc: &mut Accretion,
) -> Result<(), String> {
    let run = sse_physics::run;
    if st.recycle.is_none() {
        let at: sse_core::Address = st.address.parse().map_err(|e| format!("address: {e:?}"))?;
        let (sp, _, _) = crate::neutron_star::birth(&at, seed, st.mass, &set.neutron_star)?;
        let since = (st.te(t) - st.line().t_end).max(0.0) * 1e6 * JULIAN_YEAR;
        let now = sp.at(since)?;
        st.recycle = Some(Recycle {
            spinner: sp,
            period: now.period,
            field_before: now.field,
            accreted_kg: 0.0,
        });
    }
    let m_kg = st.mass * msun_kg();
    let r = st.recycle.as_mut().expect("set above");
    let dm = kept * msun_kg();
    r.accreted_kg += dm;
    let b = run("sse.remnant.field_burial", &[r.field_before, r.accreted_kg])?[0];
    let rate = dm / (step * 1e6 * JULIAN_YEAR).max(1e-30);
    if rate > 0.0 {
        let mg = run("sse.remnant.magnetosphere", &[b, r.spinner.r, m_kg, rate])?;
        // The spin the gas pushes it to: co-rotation with the disc's edge,
        // or slower where the star's gravitational waves brake it as hard as
        // the gas spins it (Bildsten 1998), whichever is slower.
        let gw = run(
            "sse.remnant.gravitational_wave_spin_limit",
            &[r.spinner.inertia, m_kg, mg[0], rate],
        )?[0];
        let p_eq = mg[1].max(gw);
        r.period = run(
            "sse.remnant.accretion_spin_up",
            &[r.period, r.spinner.inertia, m_kg, mg[0], p_eq, dm],
        )?[0];
        acc.equilibrium_period_s = p_eq;
    }
    acc.spin_period_s = r.period;
    acc.field_t = b;
    Ok(())
}

/// BX4: the event kind and the words for what a compact accretor starts doing.
fn accretion_words(acc: &Accretion, mass: f64, what: &str) -> (&'static str, String) {
    match acc.kind.as_str() {
        "novae" => {
            let which = if acc.recurrence_yr < 100.0 { "recurrent novae" } else { "classical novae" };
            ("novae", format!(
                "The {mass:.2} solar mass white dwarf saves the gas it is given: at its busiest, every {} years its {:.1e} solar mass hydrogen layer ignites and it flares as a nova ({which}), peaking at absolute magnitude {:.1} and fading three magnitudes in {:.0} days, blowing off about what it gathered (Townsley and Bildsten 2004; Livio 1992).",
                sig(acc.recurrence_yr), acc.ignition_msun, acc.peak_magnitude, acc.decline_days
            ))
        }
        "steady_burning" => ("steady_burning", format!(
            "The {mass:.2} solar mass white dwarf burns the hydrogen as it arrives and grows: a supersoft X-ray source (Nomoto et al. 2007)."
        )),
        "wind_burning" => ("wind_burning", format!(
            "The {mass:.2} solar mass white dwarf is fed faster than it can burn: it keeps {:.0} per cent and a wind blows off the rest (Hachisu, Kato and Nomoto 1996).",
            acc.kept_share * 100.0
        )),
        _ => ("x_ray_binary", format!(
            "Gas falling onto the {mass:.2} solar mass {what} heats a disc that shines in X-rays, at its brightest {:.1e} W (an X-ray binary), keeping {:.0} per cent of what it is given (Frank, King and Raine 2002).{}",
            acc.luminosity_w, acc.kept_share * 100.0,
            if acc.spin_period_s > 0.0 {
                format!(
                    " The gas spins it up, to a period of {} ms then, towards {} ms, while burying its field to {:.1e} G (Ghosh and Lamb 1979; Shibazaki et al. 1989).",
                    sig(acc.spin_period_s * 1e3), sig(acc.equilibrium_period_s * 1e3), acc.field_t * 1e4
                )
            } else {
                String::new()
            }
        )),
    }
}

/// Two significant figures, as words write a year count.
// plumbing: rounding for words
fn sig(x: f64) -> String {
    if x >= 100.0 {
        let p = m::pow(10.0, m::floor(m::log10(x)) - 1.0);
        format!("{:.0}", m::round(x / p) * p)
    } else {
        format!("{x:.1}")
    }
}

/// A planet followed through the pair's life.
struct World {
    p: PlanetIn,
    gone: Option<f64>,
    fate: &'static str,
    e: f64,
}

const REF_HOBBS: &str = "Hobbs, G., Lorimer, D. R., Lyne, A. G. and Kramer, M. 2005, A statistical study of 233 pulsar proper motions, MNRAS 360, 974: newborn neutron stars are kicked with a Maxwellian spread of 265 km/s in each direction. Unverified until the paper search returns. doi:10.1111/j.1365-2966.2005.09087.x";

const REF_WHELAN_IBEN: &str = "Whelan, J. and Iben, I. Jr. 1973, Binaries and supernovae of type I, ApJ 186, 1007: a white dwarf fed by its companion to the Chandrasekhar mass explodes. doi:10.1086/152565";

const REF_JEANS: &str = "Jeans, J. H. 1924, Cosmogonic problems associated with a secular decrease of mass, MNRAS 85, 2: an orbit widens as a·M stays constant while the pair slowly loses mass. doi:10.1093/mnras/85.1.2";

/// Age a pair of two stars together from birth to `to_myr`.
#[allow(clippy::too_many_arguments)]
fn age_two(
    a_addr: &str,
    a_mass: f64,
    b_addr: &str,
    b_mass: f64,
    sep_au: f64,
    e0: f64,
    z: f64,
    to_myr: f64,
    planets: &[PlanetIn],
    star_set: &StarSettings,
    rules: &BinaryRules,
    set: &PairSettings,
    seed: &Seed,
) -> Result<PairLine, String> {
    let laws = PairLaws::in_force()?;
    let mut s = [
        Star::new(a_addr, a_mass, z, star_set)?,
        Star::new(b_addr, b_mass, z, star_set)?,
    ];
    let mut out = PairLine {
        to_myr,
        rows: vec![],
        events: vec![],
        planets: vec![],
        inner: vec![],
        why: vec![],
        stand_ins: stand_ins(set),
        references: references(),
    };
    let (mut a, mut e) = (sep_au, e0);
    let mut merged = false;
    // BX2: a death has unbound the two.
    let mut apart = false;
    let mut lost = 0.0;
    let mut donor: Option<usize> = None;
    // The donor of the last stable episode (a pause in the flow is not a new contact).
    let mut episode: Option<usize> = None;
    let mut worlds: Vec<World> = planets
        .iter()
        .filter(|p| p.host == a_addr || p.host == b_addr)
        .map(|p| World {
            p: p.clone(),
            gone: None,
            fate: "kept",
            e: 0.0,
        })
        .collect();
    let mut t = 0.0;
    let mut dt = (s[0].star.line.t_tms.min(s[1].star.line.t_tms)
        / f64::from(set.main_sequence_steps))
    .min(to_myr.max(1e-6));
    let mut last_r = [s[0].now(0.0).radius_rsun, s[1].now(0.0).radius_rsun];
    let mut steps = 0u32;
    let mut rate_now = 0.0;
    // The rate the donor would give if the step allowed it: it paces the
    // next step, so a step that was capped is followed by a shorter one
    // rather than by the same length again.
    let mut rate_pace: f64;
    let mut last_row: Option<(f64, f64, f64, String, String, bool)> = None;
    // BX3: how far angular momentum loss has drawn the orbit in since the last
    // episode, whether a star is braking, and the share of the orbit lost a year.
    let mut drawn_in = 0.0;
    let mut braking = false;
    let mut loss_rate = 0.0;
    let mut a_episode = sep_au;
    // BX4: what a compact accretor does with its gas now, and the kind last told.
    let mut accreting: Option<Accretion> = None;
    // Each kind told once: (kind, its event, the rate it was told at).
    let mut told: Vec<(String, usize, f64)> = vec![];
    loop {
        // A row when something has moved enough.
        let fills = if merged || apart {
            [0.0, 0.0]
        } else {
            let peri = a * (1.0 - e);
            [fill(&s[0], &s[1], t, peri), fill(&s[1], &s[0], t, peri)]
        };
        let key = (
            s[0].mass,
            if merged { 0.0 } else { s[1].mass },
            a,
            s[0].now(t).phase.label().to_string(),
            if merged {
                String::new()
            } else {
                s[1].now(t).phase.label().to_string()
            },
            donor.is_some(),
        );
        let moved = match &last_row {
            None => true,
            Some(k) => {
                (k.0 - key.0).abs() > set.row_share * k.0
                    || (k.1 - key.1).abs() > set.row_share * k.1.max(1e-3)
                    || (k.2 - key.2).abs() > set.row_share * k.2.max(1e-9)
                    || k.3 != key.3
                    || k.4 != key.4
                    || k.5 != key.5
            }
        };
        if moved || t >= to_myr {
            out.rows.push(PairRow {
                age_myr: t,
                a: s[0].row(t, fills[0]),
                b: (!merged).then(|| s[1].row(t, fills[1])),
                separation_au: if merged || apart { 0.0 } else { a },
                eccentricity: if merged || apart { 0.0 } else { e },
                period_days: if merged || apart {
                    0.0
                } else {
                    kepler_days(a, s[0].mass + s[1].mass)
                },
                transfer_msun_yr: rate_now,
                donor: donor.map(|d| s[d].address.clone()),
                lost_msun: lost,
                apart,
                accretion: accreting.clone(),
            });
            last_row = Some(key);
        }
        if t >= to_myr {
            break;
        }
        steps += 1;
        if steps > set.max_steps {
            out.why.push(format!(
                "The line stops at {t:.1} million years: more than {} steps were needed.",
                set.max_steps
            ));
            break;
        }
        let mut t1 = (t + dt).min(to_myr);
        // BX2: a step ends at the moment a core collapses.
        let mut dying = None;
        for k in 0..if merged { 1 } else { 2 } {
            if let Some(td) = s[k].collapse_at() {
                if td > t && td <= t1 {
                    t1 = td;
                    dying = Some(k);
                }
            }
        }
        let step = t1 - t;
        // Winds: the orbit widens as a·M stays constant.
        let m_before = s[0].mass + if merged { 0.0 } else { s[1].mass };
        let mut hosts_before = [s[0].mass, s[1].mass];
        for k in 0..if merged { 1 } else { 2 } {
            if dying != Some(k) {
                s[k].winds(t1);
            }
        }
        let m_after = s[0].mass + if merged { 0.0 } else { s[1].mass };
        if !merged && !apart {
            a = laws.wind.run1(&[a, m_before, m_after])?;
            // BX3: gravitational waves and magnetic braking draw the orbit in.
            let (jdot, adot) = orbit_losses(&s, t1, a, &laws, set, &mut braking)?;
            let a0 = a;
            a = laws.drain.run1(&[
                s[0].mass,
                s[1].mass,
                a,
                jdot * step * 1e6,
                adot * step * 1e6,
            ])?;
            drawn_in += (a0 - a).max(0.0);
            loss_rate = ((a0 - a) / a0).max(0.0) / (step * 1e6).max(1e-30);
        }
        rate_now = 0.0;
        rate_pace = 0.0;
        accreting = None;
        if let Some(k) = dying {
            let before = s[k].collapse();
            let rem = s[k].mass;
            lost += before - rem;
            let what = s[k].now(t1).phase;
            let d = kick_draws(seed, &s[k].address);
            let sigma = set.kick_sigma_kms
                * 1e3
                * if what == Phase::BlackHole {
                    set.kick_reference_msun / rem
                } else {
                    1.0
                };
            let kick = [
                sigma * d.normal(0),
                sigma * d.normal(1),
                sigma * d.normal(2),
            ];
            let kick_kms = m::sqrt(kick[0] * kick[0] + kick[1] * kick[1] + kick[2] * kick[2]) / 1e3;
            let mut numbers = BTreeMap::new();
            numbers.insert("mass_before".into(), before);
            numbers.insert("remnant_mass".into(), rem);
            numbers.insert("kick_kms".into(), kick_kms);
            let made = what.label();
            // Each planet round the dying star feels the same loss and kick.
            let mut planets_said = vec![];
            for w in worlds.iter_mut() {
                let hi = if merged || w.p.host == s[0].address {
                    0
                } else {
                    1
                };
                if w.gone.is_some() || hi != k {
                    continue;
                }
                let pd = kick_draws(seed, &w.p.address);
                let at = place(w.p.semi_major_axis_au, w.e, before, pd.unit(0));
                let kp = kick_on(kick, 2.0 * m::PI * pd.unit(1), -1.0);
                let (an, en) = laws.kick.jump(rem * msun_kg(), at, kp)?;
                if an > 0.0 && en < 1.0 {
                    w.p.semi_major_axis_au = an / AU;
                    w.e = en;
                } else {
                    w.gone = Some(t1);
                    w.fate = "unbound";
                    planets_said.push(w.p.address.clone());
                }
            }
            hosts_before[k] = rem;
            let mut why = format!("The {before:.2} solar mass star's core collapsed into a {rem:.2} solar mass {made}; the rest was blown off at once and the {made} was kicked at {kick_kms:.0} km/s.");
            let mut came_apart = false;
            if !merged && !apart {
                let o = 1 - k;
                let (mb, ma) = (before + s[o].mass, rem + s[o].mass);
                let at = place(a, e, mb, d.unit(6));
                let kp = kick_on(kick, 2.0 * m::PI * d.unit(7), 1.0);
                let (an, en) = laws.kick.jump(ma * msun_kg(), at, kp)?;
                numbers.insert("separation_before_au".into(), a);
                numbers.insert("eccentricity_before".into(), e);
                if an > 0.0 && en < 1.0 {
                    numbers.insert("separation_after_au".into(), an / AU);
                    numbers.insert("eccentricity_after".into(), en);
                    why += &format!(" The pair held together: the orbit jumped from {a:.3} au to {:.3} au across, eccentricity {en:.2}.", an / AU);
                    a = an / AU;
                    e = en;
                } else {
                    let away = m::sqrt(G * ma * msun_kg() / -an) / 1e3;
                    numbers.insert("speed_apart_kms".into(), away);
                    why += &format!(" The pair came apart: the two fly away from each other at {away:.0} km/s and age alone from now.");
                    apart = true;
                    came_apart = true;
                    donor = None;
                }
            }
            why += match planets_said.len() {
                0 => String::new(),
                1 => " A planet round it was set loose.".into(),
                n => format!(" {n} planets round it were set loose."),
            }
            .as_str();
            let other = if merged {
                ""
            } else {
                s[1 - k].address.as_str()
            };
            let mut ev = event(t1, "supernova", &s[k].address, other, why, numbers);
            ev.subjects.retain(|x| !x.is_empty());
            out.events.push(ev);
            if came_apart {
                out.events.push(event(
                    t1,
                    "unbound",
                    &s[k].address,
                    other,
                    "The supernova unbound the pair.".into(),
                    BTreeMap::new(),
                ));
            }
        }
        if !merged && !apart {
            let peri = a * (1.0 - e);
            let f = [fill(&s[0], &s[1], t1, peri), fill(&s[1], &s[0], t1, peri)];
            let d = if f[0] >= 1.0 && f[0] >= f[1] {
                Some(0)
            } else if f[1] >= 1.0 {
                Some(1)
            } else {
                None
            };
            // Two neutron stars or black holes drawn together by gravitational
            // waves (Peters 1964) merge when they touch; neither ever fills a
            // lobe. More than the heaviest neutron star becomes a black hole.
            let hard =
                |k: usize| matches!(s[k].now(t1).phase, Phase::NeutronStar | Phase::BlackHole);
            let touch = (s[0].now(t1).radius_rsun + s[1].now(t1).radius_rsun) * rsun_au();
            if d.is_none() && hard(0) && hard(1) && peri <= touch {
                let (m0, m1) = (s[0].mass, s[1].mass);
                let total = m0 + m1;
                let phase = if s[0].now(t1).phase == Phase::BlackHole
                    || s[1].now(t1).phase == Phase::BlackHole
                    || total > set.neutron_star_max_msun
                {
                    Phase::BlackHole
                } else {
                    Phase::NeutronStar
                };
                let keep = if m0 >= m1 { 0 } else { 1 };
                let mut numbers = BTreeMap::new();
                numbers.insert("total_mass".into(), total);
                let (p0, p1) = (s[0].now(t1).phase.label(), s[1].now(t1).phase.label());
                out.events.push(event(
                    t1,
                    "merger",
                    &s[0].address,
                    &s[1].address,
                    format!("Gravitational waves drew the {m0:.2} solar mass {p0} and the {m1:.2} solar mass {p1} together until they touched and merged into a {} of about {total:.2} solar masses, in a last chirp of gravitational waves (the few per cent of the mass those waves carry off is not taken yet).", phase.label()),
                    numbers,
                ));
                s[keep].become_remnant(t1, phase, total);
                if keep == 1 {
                    s.swap(0, 1);
                }
                merged = true;
                donor = None;
                t = t1;
                continue;
            }
            match d {
                None => donor = None,
                Some(di) => {
                    let ai = 1 - di;
                    let nd = s[di].now(t1);
                    let (md, ma) = (s[di].mass, s[ai].mass);
                    // A new contact (or the other star's turn): the critical ratio decides again.
                    let new_contact = donor.is_none() && episode != Some(di);
                    // Re-roll fault F7: at a new contact, a companion whose orbit,
                    // once tides round it off, lies inside the donor itself (a kick
                    // throwing it in) is engulfed whatever the mass ratio says: a
                    // common envelope, or a merger inside it. Before, stable transfer
                    // began with the companion inside the star, the orbit ran on to
                    // its 1e-9 au floor and the step limit stopped the line.
                    let engulfed = new_contact && a * (1.0 - e * e) < nd.radius_rsun * rsun_au();
                    if new_contact {
                        let q = md / ma;
                        let main_seq =
                            matches!(nd.phase, Phase::MainSequence | Phase::PreMainSequence);
                        // BX3: a low-mass dwarf feeding a compact star has its own limit.
                        let onto_compact = s[ai].remnant(t1);
                        let qc = q_crit(rules, nd.phase, md, nd.core, onto_compact);
                        let mut numbers = BTreeMap::new();
                        numbers.insert("donor_mass".into(), md);
                        numbers.insert("accretor_mass".into(), ma);
                        numbers.insert("mass_ratio".into(), q);
                        numbers.insert("critical_ratio".into(), qc);
                        numbers.insert("separation_au".into(), a);
                        let phase = nd.phase.label();
                        let unstable = q >= qc || engulfed;
                        if unstable && main_seq && !onto_compact {
                            // Two main-sequence stars run away into one.
                            let total = md + ma;
                            let keep = if md >= ma { di } else { ai };
                            out.events.push(event(
                                t1,
                                "merger",
                                &s[di].address,
                                &s[ai].address,
                                if q >= qc {
                                    format!("The {phase} star filled its Roche lobe with a mass ratio of {q:.2}, above the critical {qc:.2}: the transfer ran away and the two stars merged into one of about {total:.2} solar masses.")
                                } else {
                                    format!("The orbit drew in until the {phase} star's companion lay inside it (mass ratio {q:.2}, under the critical {qc:.2}): the two stars merged into one of about {total:.2} solar masses.")
                                },
                                numbers,
                            ));
                            s[keep].mass = total;
                            s[keep].rebuild(t1, true)?;
                            if keep == 1 {
                                s.swap(0, 1);
                            }
                            merged = true;
                            donor = None;
                            t = t1;
                            continue;
                        }
                        if unstable && nd.phase == Phase::WhiteDwarf {
                            // A white dwarf has no envelope to throw off: given
                            // faster than the orbit can widen, it is torn apart
                            // within a few orbits (Hurley, Tout and Pols 2002,
                            // section 2.6.1; Bobrick, Davies and Church 2017).
                            let acc = s[ai].now(t1).phase;
                            let total = md + ma;
                            let ratio = if q >= qc {
                                format!("mass ratio {q:.2}, above the critical {qc:.2}")
                            } else {
                                format!("already inside it: mass ratio {q:.2}, under the critical {qc:.2}, too late to matter")
                            };
                            numbers.insert("total_mass".into(), total);
                            if acc == Phase::WhiteDwarf && total >= set.type_ia_msun {
                                out.events.push(event(
                                    t1,
                                    "type_ia",
                                    &s[di].address,
                                    &s[ai].address,
                                    format!("Gravitational waves drew the two white dwarfs together until the {md:.2} solar mass one filled its Roche lobe ({ratio}) and was torn apart onto its {ma:.2} solar mass companion. Together past {:.2} solar masses, the merged white dwarf ignited its carbon and blew itself apart as a type Ia supernova, leaving nothing behind (Webbink 1984; Iben and Tutukov 1984).", set.type_ia_msun),
                                    numbers,
                                ));
                                out.why.push(format!(
                                    "Nothing is left after {t1:.1} million years: the two white dwarfs merged and exploded."
                                ));
                                break;
                            }
                            let why = if acc == Phase::WhiteDwarf {
                                s[ai].become_remnant(t1, Phase::WhiteDwarf, total);
                                format!("Gravitational waves drew the two white dwarfs together until the {md:.2} solar mass one filled its Roche lobe ({ratio}) and was torn apart onto its companion: they merged into one white dwarf of about {total:.2} solar masses (Webbink 1984).")
                            } else {
                                // The torn white dwarf's gas comes in far above the
                                // Eddington rate: nearly all of it is blown away and
                                // the compact star keeps its mass (Bobrick et al. 2017).
                                lost += md;
                                let what = acc.label();
                                format!("Gravitational waves drew the {md:.2} solar mass white dwarf in until it filled its Roche lobe ({ratio}) and was torn apart round its {ma:.2} solar mass {what} companion; the gas fell in far faster than the {what} could take it, and nearly all of it was blown away (Bobrick, Davies and Church 2017).")
                            };
                            out.events.push(event(
                                t1,
                                "merger",
                                &s[di].address,
                                &s[ai].address,
                                why,
                                numbers,
                            ));
                            if ai == 1 {
                                s.swap(0, 1);
                            }
                            merged = true;
                            donor = None;
                            t = t1;
                            continue;
                        }
                        if unstable {
                            // A common envelope, or a merger inside it.
                            let r_d = nd.radius_rsun * rsun_au();
                            let a_f = common_envelope_separation(md, nd.core, ma, a, r_d, rules);
                            let r_acc = s[ai].now(t1).radius_rsun * rsun_au();
                            let fits =
                                r_acc < crate::binary::roche_lobe(ma / nd.core.max(1e-3), a_f);
                            numbers.insert("separation_after_au".into(), a_f);
                            if fits {
                                let menv = md - nd.core;
                                out.events.push(event(
                                    t1,
                                    "common-envelope",
                                    &s[di].address,
                                    &s[ai].address,
                                    format!("{} The companion was engulfed; drag pulled the orbit in from {a:.3} to {a_f:.4} au and the released energy blew the {menv:.2} solar mass envelope away, leaving the bare {:.2} solar mass core.", if q >= qc {
                                        format!("The {phase} star overflowed its Roche lobe faster than its {ma:.2} solar mass companion could take the gas (mass ratio {q:.2}, critical {qc:.2}).")
                                    } else {
                                        format!("The orbit drew in until the {phase} star's {ma:.2} solar mass companion lay inside it (mass ratio {q:.2}, under the critical {qc:.2}).")
                                    }, nd.core),
                                    numbers,
                                ));
                                lost += menv;
                                s[di].strip(t1, nd.core);
                                if episode == Some(di) {
                                    episode = None;
                                }
                                a = a_f;
                                e = 0.0;
                                drawn_in = 0.0;
                                a_episode = a;
                                donor = None;
                                t = t1;
                                dt = dt.min(1e-3);
                                continue;
                            }
                            let total = md + ma;
                            out.events.push(event(
                                t1,
                                "merger",
                                &s[di].address,
                                &s[ai].address,
                                format!("The {phase} star's envelope swallowed its companion; the orbit's energy could not blow it away before the companion reached the core, and the two merged into one of about {total:.2} solar masses."),
                                numbers,
                            ));
                            s[di].mass = total;
                            if di == 1 {
                                s.swap(0, 1);
                            }
                            merged = true;
                            donor = None;
                            t = t1;
                            continue;
                        }
                        // Stable: tides round the orbit off first (angular momentum kept).
                        a *= 1.0 - e * e;
                        e = 0.0;
                        episode = Some(di);
                        // BX3: brought into touch by the orbit shrinking, not the star swelling.
                        let pulled = drawn_in > 0.1 * a;
                        let how = if pulled {
                            let why = if braking {
                                "magnetic braking and gravitational waves"
                            } else {
                                "gravitational waves"
                            };
                            format!("{why} drew the orbit in from {a_episode:.4} to {a:.4} au until the {phase} star filled its Roche lobe")
                        } else {
                            format!("The {phase} star swelled to fill its Roche lobe")
                        };
                        let how = {
                            let mut c = how.chars();
                            c.next().map_or(String::new(), |f| {
                                f.to_uppercase().collect::<String>() + c.as_str()
                            })
                        };
                        let feeds_dwarf = s[ai].remnant(t1)
                            && s[ai].now(t1).phase == Phase::WhiteDwarf
                            && main_seq;
                        numbers.insert("period_days".into(), kepler_days(a, md + ma));
                        out.events.push(if nd.phase == Phase::WhiteDwarf {
                            let (kind, name) = if s[ai].now(t1).phase == Phase::WhiteDwarf {
                                ("am-cvn", "an AM CVn star")
                            } else {
                                ("ultracompact-x-ray-binary", "an ultracompact X-ray binary")
                            };
                            event(
                                t1,
                                kind,
                                &s[di].address,
                                &s[ai].address,
                                format!("{how}, and began giving its gas to its {ma:.2} solar mass companion: {name}, with a period of {:.1} minutes. The mass ratio {q:.2} is below the critical {qc:.2}, so the flow is steady, the white dwarf swelling as it shrinks.", kepler_days(a, md + ma) * 1440.0),
                                numbers,
                            )
                        } else if feeds_dwarf {
                            event(
                                t1,
                                "cataclysmic-variable",
                                &s[di].address,
                                &s[ai].address,
                                format!("{how}, and began feeding its {ma:.2} solar mass white dwarf companion: a cataclysmic variable, with a period of {:.2} hours. The mass ratio {q:.2} is below the critical {qc:.2}, so the flow is stable; what the white dwarf does with the gas (novae) is not worked out yet.", kepler_days(a, md + ma) * 24.0),
                                numbers,
                            )
                        } else {
                            event(
                                t1,
                                "stable-mass-transfer",
                                &s[di].address,
                                &s[ai].address,
                                format!("{how} and began pouring gas onto its {ma:.2} solar mass companion. The mass ratio {q:.2} is below the critical {qc:.2}, so the flow is stable."),
                                numbers,
                            )
                        });
                        drawn_in = 0.0;
                        a_episode = a;
                    }
                    donor = Some(di);
                    // The overflow rate, no faster than the envelope can adjust.
                    let fl = f[di];
                    let over = laws.overflow_kg_s(md, fl)? / msun_kg() * JULIAN_YEAR;
                    let thermal = s[di].thermal_rate(t1, true, &laws)?;
                    let dwarf = degenerate(nd.phase);
                    let giant =
                        !dwarf && !matches!(nd.phase, Phase::MainSequence | Phase::PreMainSequence);
                    let rate = if giant {
                        over.min(thermal)
                    } else {
                        over.min(s[di].thermal_rate(t1, false, &laws)?)
                    };
                    let envelope = givable(md, &nd);
                    let mut dm = (rate * step * 1e6).min(envelope);
                    // BX3: a dwarf fed to a compact star by the orbit's loss gives just
                    // what keeps it at its lobe: the gas lost from beside the accretor
                    // and the dwarf shrinking with its mass widen the lobe back to it.
                    let driven = !giant && s[ai].remnant(t1);
                    // Solar masses this step's donor would give if a step might
                    // let that much through, where that is more than it gives.
                    let mut wants = 0.0;
                    if driven {
                        // The dwarf's radius as the star model gives it at its new
                        // mass (rebuilt, as it will be after the step), so the step
                        // ends with it at its lobe by the same model the next step
                        // reads. A brown dwarf is held up by degeneracy: it swells
                        // as it shrinks.
                        // The radius the next step will read for the donor at mass
                        // `mm`: a white dwarf's cold one, anything else its star
                        // model rebuilt at that mass.
                        let radius_at = |mm: f64| -> Result<f64, String> {
                            if nd.phase == Phase::WhiteDwarf {
                                Ok(white_dwarf_radius_rsun(mm))
                            } else {
                                s[di].radius_rebuilt(t1, mm)
                            }
                        };
                        let r0 = radius_at(md)?;
                        let slope = |mm: f64, r: f64| {
                            if r0 > 0.0 && r > 0.0 && mm > 0.0 && mm < md {
                                Some(m::ln(r / r0) / m::ln(mm / md))
                            } else {
                                None
                            }
                        };
                        let first = slope(md * DRIVEN_PROBE, radius_at(md * DRIVEN_PROBE)?)
                            .unwrap_or(if dwarf {
                                set.degenerate_radius_exponent
                            } else {
                                set.donor_radius_exponent
                            });
                        let r0 = r0 * rsun_au();
                        let fill_after = |dm: f64, zeta: f64| -> Result<f64, String> {
                            // BX4: the share the fed star keeps stays with it; the
                            // rest leaves from beside it.
                            let rate = dm * msun_kg() / (step * 1e6 * JULIAN_YEAR).max(1e-30);
                            let phase = s[ai].now(t1).phase;
                            let kept = dm * compact_keeps(phase, s[ai].mass, rate, &laws, set)?;
                            fill_after_giving(&laws, md, ma, a, r0, zeta, dm, kept)
                        };
                        // A degenerate dwarf has no thermal brake on how fast it can give.
                        let thermal_cap = if dwarf {
                            f64::INFINITY
                        } else {
                            s[di].thermal_rate(t1, false, &laws)?
                                * set.driven_thermal_factor
                                * step
                                * 1e6
                        };
                        let cap = thermal_cap.min(set.transfer_step * envelope.max(1e-6));
                        // Whether giving brings it back inside, as `giving_now`
                        // asks. A donor well above its partner's mass has a lobe
                        // that shrinks faster than it does: no rate holds it
                        // there, and it pours its gas out as its own heat lets it
                        // (`dm` as set above, no faster than its thermal rate)
                        // until the masses even out (Hurley, Tout and Pols 2002,
                        // eqs. 58 and 61).
                        let probe = 1e-9 * md;
                        let held = dwarf || fill_after(probe, first)? < fill_after(0.0, first)?;
                        if held {
                            dm = hold_at_lobe(cap, |x| fill_after(x, first))?;
                            // Once more with the radius slope over the mass really
                            // given, so the step ends at the lobe by the very radius
                            // the next step reads (a slope probed over a smaller
                            // change left it a little over its lobe on long steps).
                            let z = slope(md - dm, radius_at(md - dm)?).unwrap_or(first);
                            dm = hold_at_lobe(cap, |x| fill_after(x, z))?;
                            // All a step lets through left it over its lobe: the
                            // next step is paced by what would bring it back
                            // (below), not by what this one let through.
                            if !dwarf && cap < thermal_cap && dm >= cap {
                                let most = thermal_cap.min(0.5 * envelope);
                                wants = hold_at_lobe(most, |x| fill_after(x, z))?;
                            }
                        }
                    }
                    // Keep each step small: take what the step allows, and shorten the next.
                    let most = set.transfer_step * envelope.max(1e-6);
                    rate_pace = dm.max(wants) / (step * 1e6);
                    if dm > most {
                        dm = most;
                    }
                    rate_now = dm / (step * 1e6);
                    let compact = matches!(
                        s[ai].now(t1).phase,
                        Phase::WhiteDwarf | Phase::NeutronStar | Phase::BlackHole
                    );
                    let take = if compact {
                        let (kept, mut acc) = compact_takes(&s[ai], t1, dm, step, &laws, set)?;
                        if s[ai].now(t1).phase == Phase::NeutronStar {
                            spin_up(&mut s[ai], t1, dm.min(kept), step, seed, set, &mut acc)?;
                        }
                        accreting = Some(acc);
                        kept
                    } else if s[ai].remnant(t1) {
                        0.0
                    } else {
                        s[ai].thermal_rate(t1, false, &laws)?
                            * set.accretor_thermal_factor
                            * step
                            * 1e6
                    };
                    let kept = dm.min(take);
                    let gone = dm - kept;
                    // The lost gas leaves from beside the accretor.
                    let (md2, ma2) = (md - dm, ma + kept);
                    a = laws.transfer.run1(&[md, ma, a, dm, kept])?;
                    s[di].mass = md2;
                    s[ai].mass = ma2;
                    lost += gone;
                    s[di].rebuild_past(t1, false, if driven { 0.0 } else { 0.01 })?;
                    s[ai].rebuild(t1, true)?;
                    // BX4: tell each thing a compact accretor does once, at its busiest.
                    if let Some(acc) = accreting.as_ref() {
                        let (kind, why) = accretion_words(acc, ma2, s[ai].now(t1).phase.label());
                        let mut numbers = BTreeMap::new();
                        numbers.insert("accretor_mass".into(), ma2);
                        numbers.insert("transfer_msun_yr".into(), rate_now);
                        numbers.insert("kept_share".into(), acc.kept_share);
                        for (k, v) in [
                            ("recurrence_yr", acc.recurrence_yr),
                            ("ignition_msun", acc.ignition_msun),
                            ("peak_magnitude", acc.peak_magnitude),
                            ("peak_luminosity_w", acc.peak_luminosity_w),
                            ("decline_days", acc.decline_days),
                            ("luminosity_w", acc.luminosity_w),
                            ("spin_period_s", acc.spin_period_s),
                            ("equilibrium_period_s", acc.equilibrium_period_s),
                            ("field_t", acc.field_t),
                        ] {
                            if v != 0.0 {
                                numbers.insert(k.into(), v);
                            }
                        }
                        let ev = event(t1, kind, &s[ai].address, &s[di].address, why, numbers);
                        match told.iter().position(|(k, _, _)| *k == acc.kind) {
                            None => {
                                told.push((acc.kind.clone(), out.events.len(), rate_now));
                                out.events.push(ev);
                            }
                            Some(i) if rate_now > told[i].2 => {
                                // Busier than when told: the words and numbers at this rate,
                                // dated when it began.
                                let at = &mut out.events[told[i].1];
                                at.why = ev.why;
                                at.numbers = ev.numbers;
                                told[i].2 = rate_now;
                            }
                            Some(_) => {}
                        }
                    }
                    // BX4: a white dwarf grown to the Chandrasekhar mass explodes.
                    if s[ai].now(t1).phase == Phase::WhiteDwarf && s[ai].mass >= set.type_ia_msun {
                        let mt = s[ai].mass + s[di].mass;
                        let v_rel = m::sqrt(G * mt * msun_kg() / (a * AU));
                        let flung = v_rel * s[ai].mass / mt / 1e3;
                        let mut numbers = BTreeMap::new();
                        numbers.insert("white_dwarf_mass".into(), s[ai].mass);
                        numbers.insert("companion_mass".into(), s[di].mass);
                        numbers.insert("companion_speed_kms".into(), flung);
                        out.events.push(event(
                            t1,
                            "type_ia",
                            &s[ai].address,
                            &s[di].address,
                            format!(
                                "The white dwarf, fed to {:.2} solar masses, ignited its carbon and blew itself apart as a type Ia supernova, leaving nothing behind (Whelan and Iben 1973). Its {:.2} solar mass companion flies off at the {flung:.0} km/s it was orbiting with.",
                                s[ai].mass, s[di].mass
                            ),
                            numbers,
                        ));
                        lost += s[ai].mass;
                        if di == 1 {
                            s.swap(0, 1);
                        }
                        merged = true;
                        donor = None;
                        accreting = None;
                        t = t1;
                        continue;
                    }
                    let core_now = s[di].now(t1).core;
                    if giant && s[di].mass - core_now < set.strip_share * core_now {
                        let core = core_now;
                        s[di].strip(t1, core);
                        let then = if s[di].collapse_at().is_some() {
                            "a helium star that will collapse at its end"
                        } else {
                            "a white dwarf from now"
                        };
                        out.events.push(event(
                            t1,
                            "stripped",
                            &s[di].address,
                            &s[ai].address,
                            format!("The donor has given away its whole envelope: its bare {core:.2} solar mass core is left, {then}."),
                            BTreeMap::new(),
                        ));
                        donor = None;
                        // The bare core is a new body: its own contact, if it
                        // ever fills its lobe, is decided afresh.
                        episode = None;
                    }
                }
            }
        }
        // Planets: orbits widen as their star loses mass; swallowed when it swells past them.
        for w in worlds.iter_mut() {
            if w.gone.is_some() {
                continue;
            }
            let p = &mut w.p;
            // After a merger every planet circles the one star left.
            let hi = if merged || p.host == s[0].address {
                0
            } else {
                1
            };
            let before = hosts_before[hi];
            p.semi_major_axis_au *= before / s[hi].mass.max(1e-6);
            let r = s[hi].now(t1).radius_rsun * rsun_au();
            if r >= p.semi_major_axis_au * (1.0 - w.e) {
                w.gone = Some(t1);
                w.fate = "engulfed";
                out.events.push(event(
                    t1,
                    "engulfed",
                    &p.address,
                    &s[hi].address,
                    format!("The star swelled to {:.2} au and swallowed the planet orbiting at {:.2} au.", r, p.semi_major_axis_au),
                    BTreeMap::new(),
                ));
            }
        }
        // The next step: no star's radius moves too much at once.
        let r_now = [s[0].now(t1).radius_rsun, s[1].now(t1).radius_rsun];
        let mut grow: f64 = 2.0;
        for k in 0..2 {
            if merged && k == 1 {
                continue;
            }
            let ch = m::ln((r_now[k] / last_r[k].max(1e-9)).max(1e-12)).abs();
            if ch > 0.0 {
                grow = grow.min(set.radius_step / ch);
            }
        }
        // A living star's main sequence paces the steps. A dead one's does
        // not: a 30 solar mass star's lasts 6 million years, and pacing by it
        // after its death held its small companion's whole life to steps of
        // 0.03 million years, until the step limit stopped the line. What
        // moves faster (radii, orbit, contact, the feed) sets its own limit.
        let pace = |k: usize| {
            if s[k].remnant(t1) {
                f64::INFINITY
            } else {
                s[k].star.line.t_tms
            }
        };
        let ms_step = pace(0).min(if merged { f64::INFINITY } else { pace(1) })
            / f64::from(set.main_sequence_steps);
        dt = (step * grow.clamp(0.25, 2.0)).min(ms_step.max(1e-6));
        // A star nearing its lobe is stepped to touch it, not past it: a step
        // that jumps the contact starts the feed late and with a false burst.
        if !merged && !apart && donor.is_none() && step > 0.0 {
            let peri = a * (1.0 - e);
            let f_now = [fill(&s[0], &s[1], t1, peri), fill(&s[1], &s[0], t1, peri)];
            for k in 0..2 {
                if fills[k] > 0.0 && f_now[k] > fills[k] && f_now[k] < 1.0 {
                    let pace = m::ln(f_now[k] / fills[k]) / step;
                    dt = dt.min((set.contact_step - m::ln(f_now[k])) / pace);
                }
            }
        }
        if let (Some(d), true) = (donor, rate_pace > 0.0) {
            // Paced by the rate the donor would give, not the rate the capped
            // step let through: pacing by the capped one held every later
            // step at the cap, so the rate stayed at its first step's value
            // whatever the star did (a fed white dwarf read 1.5e-7 M☉/yr
            // where its subgiant gave 6e-7 at its thermal rate).
            let envelope = givable(s[d].mass, &s[d].now(t1)).max(1e-6);
            dt = dt.min(set.transfer_step * envelope / rate_pace / 1e6);
        }
        if !merged && !apart && loss_rate > 0.0 {
            dt = dt.min(set.radius_step / loss_rate / 1e6);
        }

        dt = dt.max(1e-9);
        last_r = r_now;
        t = t1;
    }
    for w in worlds {
        out.planets.push(PlanetFate {
            address: w.p.address,
            host: w.p.host,
            fate: w.fate.into(),
            at_myr: w.gone,
            semi_major_axis_au: w.p.semi_major_axis_au,
            eccentricity: w.e,
        });
    }
    out.why.push(if out.events.is_empty() {
        "The two stars never came close enough to touch: each aged as if alone, the orbit widening as winds carried mass away.".into()
    } else {
        format!(
            "Their story: {}.",
            out.events
                .iter()
                .map(|e| e.kind.as_str())
                .collect::<Vec<_>>()
                .join(", then ")
        )
    });
    Ok(out)
}

fn event(
    t: f64,
    kind: &str,
    a: &str,
    b: &str,
    why: String,
    numbers: BTreeMap<String, f64>,
) -> TimeEvent {
    TimeEvent {
        age_myr: t,
        kind: kind.into(),
        subjects: vec![a.into(), b.into()],
        why,
        level: "standard".into(),
        plausible_future: false,
        numbers,
    }
}

fn stand_ins(set: &PairSettings) -> Vec<String> {
    vec![
        format!("steps keep each star's radius within {} and each transfer step within {} of the envelope; rows every {} change", set.radius_step, set.transfer_step, set.row_share),
        format!("the accretor keeps at most {} times its own thermal rate, the rest leaving from beside it with its orbital angular momentum", set.accretor_thermal_factor),
        "a white dwarf below its steady band keeps none of the gas it is given: each nova blows off about what was gathered (Yaron et al. 2005 find a little more or less by rate and mass)".into(),
        format!("a white dwarf explodes as a type Ia at {} solar masses; the steady band's floor is half its top (a stand-in); a neutron star of {} km and a black hole's disc at {} of rest energy take gas up to their Eddington rate", set.type_ia_msun, set.neutron_star_radius_km, set.black_hole_efficiency),
        "a white dwarf's radius is a cold one's from its mass (Nauenberg-type law), smaller than a hot accreting one's".into(),
        "a donor stripped to its core is a white dwarf of that core from then (a helium star stage is left out)".into(),
        "a main-sequence star rebuilt at its new mass keeps its share of the main sequence; an accretor's share falls as the mass ratio (fresh fuel mixed into its core)".into(),
        "a pair acting as one body one level up trades no gas, and a death inside it is still slow mass loss to the orbit one level up (BX2 jumps only the pair the star is in)".into(),
        format!("a core's collapse loses the mass at once and kicks the remnant, each of three directions drawn with a spread of {} km/s for a neutron star (Hobbs et al. 2005) and that times {} solar masses over the remnant's for a black hole (the same momentum; fallback stands in); the blast's push on the companion and planets is left out, and a planet's orbit lies in the pair's plane", set.kick_sigma_kms, set.kick_reference_msun),
        "a massive donor stripped of its envelope is a helium star of its core's mass (Hurley, Pols and Tout 2000 eqs. 77-78) until its line's end, then collapses".into(),
        format!("orbits shrink by gravitational waves (Peters 1964) and, below a {}-day period where tides lock spin to orbit, by magnetic braking of main-sequence stars between {} and {} solar masses (Hurley, Tout and Pols 2002 eq. 50); a star convective through brakes no more", set.lock_period_days, set.braking_mass_msun[0], set.braking_mass_msun[1]),
        format!("a dwarf feeding a compact star gives just what keeps it at its lobe, its radius going as its mass to the {} (a brown or white dwarf's to the {:.2}), up to {} times its thermal rate; it never swells out of balance, so it does not detach at the period gap's top", set.donor_radius_exponent, set.degenerate_radius_exponent, set.driven_thermal_factor),
        "ages in millions of years like F7's events, until the time scales design (TP1) converts both".into(),
    ]
}

fn references() -> Vec<Reference> {
    let mut out = vec![
        Reference::parse(crate::binary::REF_HTP02),
        Reference::parse(crate::binary::REF_WEBBINK),
        Reference::parse(REF_JEANS),
        Reference::parse(REF_HOBBS),
        Reference::parse(REF_WHELAN_IBEN),
    ];
    for d in sse_atoms::decls_of(&[
        "sse.orbit.roche_lobe",
        "sse.orbit.overflow_rate",
        "sse.star.thermal_timescale",
        "sse.orbit.kick_jump",
        "sse.star.nova_ignition",
        "sse.star.nova_peak",
        "sse.star.white_dwarf_burning",
        "sse.feed.eddington",
    ]) {
        for r in d.references {
            if !out.contains(&r) {
                out.push(r);
            }
        }
    }
    out
}

/// The mass of a node at an age, from its line (a star alone keeps its own).
fn mass_on(line: &PairLine, t: f64) -> f64 {
    let rows = &line.rows;
    let i = rows
        .partition_point(|r| r.age_myr <= t)
        .clamp(1, rows.len().max(1))
        - 1;
    let r = &rows[i.min(rows.len() - 1)];
    r.a.mass_msun + r.b.as_ref().map_or(0.0, |b| b.mass_msun)
}

/// Age any node from birth to `to_myr`: a star alone, two stars side by
/// side trading gas, or a pair whose sides are nodes acting as one body each.
/// `seed` keys what is drawn (BX2: where on the orbit a death falls, and its kick).
#[allow(clippy::too_many_arguments)]
pub fn age_node(
    node: &Node,
    z: f64,
    to_myr: f64,
    planets: &[PlanetIn],
    star_set: &StarSettings,
    rules: &BinaryRules,
    set: &PairSettings,
    seed: &Seed,
) -> Result<PairLine, String> {
    if to_myr.is_nan() || to_myr < 0.0 {
        return Err("the age must not be negative".into());
    }
    match node {
        Node::Star { address, mass_msun } => {
            // A star alone: a pair with nothing to touch.
            let s = Star::new(address, *mass_msun, z, star_set)?;
            let mut out = PairLine {
                to_myr,
                rows: vec![],
                events: vec![],
                planets: vec![],
                inner: vec![],
                why: vec!["A star alone.".into()],
                stand_ins: vec![],
                references: vec![],
            };
            let mut st = s;
            let n = 200;
            for k in 0..=n {
                let t = to_myr * f64::from(k) / f64::from(n);
                st.winds(t);
                out.rows.push(PairRow {
                    age_myr: t,
                    a: st.row(t, 0.0),
                    b: None,
                    separation_au: 0.0,
                    eccentricity: 0.0,
                    period_days: 0.0,
                    transfer_msun_yr: 0.0,
                    donor: None,
                    lost_msun: 0.0,
                    apart: false,
                    accretion: None,
                });
            }
            Ok(out)
        }
        Node::Pair {
            a,
            b,
            separation_au,
            eccentricity,
        } => match (a.as_ref(), b.as_ref()) {
            (
                Node::Star {
                    address: aa,
                    mass_msun: ma,
                },
                Node::Star {
                    address: ba,
                    mass_msun: mb,
                },
            ) => age_two(
                aa,
                *ma,
                ba,
                *mb,
                *separation_au,
                *eccentricity,
                z,
                to_myr,
                planets,
                star_set,
                rules,
                set,
                seed,
            ),
            _ => {
                // Each side acts as one body at its centre of mass.
                let la = age_node(a, z, to_myr, planets, star_set, rules, set, seed)?;
                let lb = age_node(b, z, to_myr, planets, star_set, rules, set, seed)?;
                let m0 = mass_on(&la, 0.0) + mass_on(&lb, 0.0);
                let side = |l: &PairLine, n: &Node, t: f64| -> SideRow {
                    let mass = mass_on(l, t);
                    SideRow {
                        address: match n {
                            Node::Star { address, .. } => address.clone(),
                            Node::Pair { .. } => "pair".into(),
                        },
                        phase: if matches!(n, Node::Pair { .. }) {
                            "pair".into()
                        } else {
                            l.rows
                                .iter()
                                .rev()
                                .find(|r| r.age_myr <= t)
                                .map_or(String::new(), |r| r.a.phase.clone())
                        },
                        mass_msun: mass,
                        core_msun: 0.0,
                        radius_rsun: 0.0,
                        luminosity_lsun: 0.0,
                        teff_k: 0.0,
                        lobe_fill: 0.0,
                    }
                };
                let mut out = PairLine {
                    to_myr,
                    rows: vec![],
                    events: vec![],
                    planets: vec![],
                    inner: vec![],
                    why: vec!["Each side acts as one body at its centre of mass; the orbit between them widens as they lose mass (a·M kept).".into()],
                    stand_ins: stand_ins(set),
                    references: references(),
                };
                let n = 200;
                for k in 0..=n {
                    let t = to_myr * f64::from(k) / f64::from(n);
                    let (sa, sb) = (side(&la, a, t), side(&lb, b, t));
                    let mt = sa.mass_msun + sb.mass_msun;
                    let sep = separation_au * m0 / mt.max(1e-9);
                    out.rows.push(PairRow {
                        age_myr: t,
                        a: sa,
                        b: Some(sb),
                        separation_au: sep,
                        eccentricity: *eccentricity,
                        period_days: kepler_days(sep, mt),
                        transfer_msun_yr: 0.0,
                        donor: None,
                        lost_msun: 0.0,
                        apart: false,
                        accretion: None,
                    });
                }
                for l in [la, lb] {
                    if l.rows.first().is_some_and(|r| r.b.is_some()) || !l.inner.is_empty() {
                        out.inner.push(l);
                    }
                }
                Ok(out)
            }
        },
    }
}

/// BX4: one nova going off.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Outburst {
    /// The pair's age at the peak, Myr.
    pub age_myr: f64,
    pub white_dwarf: String,
    pub peak_magnitude: f64,
    pub peak_luminosity_w: f64,
    pub decline_days: f64,
    pub recurrence_yr: f64,
}

/// BX4: a span of a pair's line in which its white dwarf flares as novae.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct NovaSpan {
    pub from_myr: f64,
    pub to_myr: f64,
    pub white_dwarf: String,
    pub recurrence_yr: f64,
    pub peak_magnitude: f64,
    pub peak_luminosity_w: f64,
    pub decline_days: f64,
    /// Novae that go off in the span.
    pub count: u64,
}

/// BX4: the novae of a pair's line between two ages.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct NovaRead {
    pub from_myr: f64,
    pub to_myr: f64,
    /// Every span of novae inside the window, with its recurrence and peak.
    pub spans: Vec<NovaSpan>,
    /// The first `limit` novae in date order.
    pub outbursts: Vec<Outburst>,
    /// How many go off in the window in all.
    pub total: u64,
}

/// BX4: the novae of `line` (and the pairs inside it) between `from_myr` and
/// `to_myr`. Between two rows a white dwarf saving gas fills its layer at the
/// first row's rate and goes off each time it is whole (once a recurrence);
/// how full it starts is drawn from `seed` by the white dwarf's address
/// (stream `time.pair.nova.v1`), and the layer carries from row to row.
pub fn novae_in(
    line: &PairLine,
    from_myr: f64,
    to_myr: f64,
    seed: &Seed,
    limit: usize,
) -> NovaRead {
    let mut spans: Vec<NovaSpan> = vec![];
    let mut all: Vec<Outburst> = vec![];
    let mut total = 0u64;
    let mut stack = vec![line];
    while let Some(l) = stack.pop() {
        stack.extend(l.inner.iter());
        // Each white dwarf's layer, as a share of what ignites, and the row it was
        // last fed in: the layer grows by mass, so a nova follows the gas, not a clock.
        let mut layer: Vec<(String, f64, usize)> = vec![];
        for (i, w) in l.rows.windows(2).enumerate() {
            let (r, r1) = (&w[0], &w[1]);
            let Some(acc) = r
                .accretion
                .as_ref()
                .filter(|a| a.kind == "novae" && a.recurrence_yr > 0.0)
            else {
                continue;
            };
            let rec = acc.recurrence_yr / 1e6;
            let (t0, t1) = (r.age_myr, r1.age_myr);
            let at = match layer.iter().position(|(a, _, _)| *a == acc.accretor) {
                Some(j) => j,
                None => {
                    let u = draws_on(seed, &acc.accretor, "time.pair.nova.v1").unit(0);
                    layer.push((acc.accretor.clone(), u, i));
                    layer.len() - 1
                }
            };
            // A pause in the saving (no flow, or burnt steadily): the layer starts again.
            if layer[at].2 + 1 < i {
                layer[at].1 = 0.0;
            }
            layer[at].2 = i;
            let phi = layer[at].1;
            let grown = phi + (t1 - t0) / rec;
            let n = m::floor(grown) as u64;
            // The k-th nova of the span (from 1) goes off when the layer is whole.
            let date = |k: u64| t0 + (k as f64 - phi) * rec;
            let lo = from_myr.max(t0);
            let hi = to_myr.min(t1);
            if hi > lo && n > 0 {
                let k0 = (m::ceil((lo - t0) / rec + phi).max(1.0)) as u64;
                let k1 = (m::ceil((hi - t0) / rec + phi) as u64).min(n + 1);
                let count = k1.saturating_sub(k0);
                if count > 0 {
                    total += count;
                    match spans
                        .last_mut()
                        .filter(|s| s.white_dwarf == acc.accretor && s.to_myr == lo)
                    {
                        Some(s) => {
                            s.to_myr = hi;
                            s.count += count;
                            s.recurrence_yr = s.recurrence_yr.min(acc.recurrence_yr);
                        }
                        None => spans.push(NovaSpan {
                            from_myr: lo,
                            to_myr: hi,
                            white_dwarf: acc.accretor.clone(),
                            recurrence_yr: acc.recurrence_yr,
                            peak_magnitude: acc.peak_magnitude,
                            peak_luminosity_w: acc.peak_luminosity_w,
                            decline_days: acc.decline_days,
                            count,
                        }),
                    }
                    for k in k0..k1.min(k0 + limit as u64) {
                        all.push(Outburst {
                            age_myr: date(k),
                            white_dwarf: acc.accretor.clone(),
                            peak_magnitude: acc.peak_magnitude,
                            peak_luminosity_w: acc.peak_luminosity_w,
                            decline_days: acc.decline_days,
                            recurrence_yr: acc.recurrence_yr,
                        });
                    }
                }
            }
            layer[at].1 = grown - n as f64;
        }
    }
    all.sort_by(|a, b| {
        a.age_myr
            .total_cmp(&b.age_myr)
            .then(a.white_dwarf.cmp(&b.white_dwarf))
    });
    all.truncate(limit);
    NovaRead {
        from_myr,
        to_myr,
        spans,
        outbursts: all,
        total,
    }
}
