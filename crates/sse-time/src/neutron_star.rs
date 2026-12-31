//! B3c (star census B3; MF11 part 1): a neutron star's spin and field at any
//! date, and whether it still shines as a radio pulsar.
//!
//! - **Size.** A radius from the settings (`radius_m`, NICER's measured
//!   radius near 1.4 solar masses: a stand-in for an equation of state
//!   table) and the moment of inertia from it
//!   (`sse.remnant.neutron_star_inertia`; Lattimer and Schutz 2005).
//! - **Birth.** Its spin period and field are drawn from the seed (stream
//!   `time.ns.birth.v1`, keyed by the star's address) from the birth
//!   distributions fitted to the radio pulsars (Faucher-Giguère and Kaspi
//!   2006): a normal period, a log-normal field. A draw from a fitted
//!   population, in the fudge register (F-NS1), until the collapse itself
//!   sets them.
//! - **Spin-down.** Magnetic dipole braking with the field held
//!   (`sse.remnant.dipole_spindown`): P, Pdot, spin-down power,
//!   characteristic age and light cylinder at each age.
//! - **Death.** Below the death line (`sse.remnant.death_line`; Chen and
//!   Ruderman 1993) the radio beam is off for good.
//!
//! - **Field decay and magnetars** (part 2b). A share is born with a
//!   magnetar's field (F-NS3); every field wears away by Hall drift towards
//!   what deeper currents keep (`sse.remnant.field_decay`), and the energy it
//!   gives up comes out in bursts and giant flares
//!   (`sse.magnetar.burst_rate`), listed as dated events in a window.
//! - **Glitches** (part 2a, `sse.pulsar.glitch`), listed in a window.
//!
//! Every block runs through the physics in force (no Rust copies).
//! Recycling by a companion (B3d) and whether a beam sweeps a given
//! observer (XO10) are later packages. Figures written
//! from memory are unverified until the paper search returns (1 Dec 2026).

use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::{G, GM_SUN, JULIAN_YEAR};
use sse_core::time::Instant;
use sse_core::Address;
use sse_formation::hurley::Fits;
use sse_formation::lifeline::{LifeLine, Phase};
use std::collections::BTreeMap;

const M_SUN: f64 = GM_SUN / G;
const MYR: f64 = 1e6 * JULIAN_YEAR;
/// The stream a neutron star's birth spin and field are drawn from.
pub const BIRTH_STREAM: &str = "time.ns.birth.v1";
/// Most ages one read may ask for.
pub const MAX_AGES: usize = 64;
/// The stream a neutron star's glitches are drawn from.
pub const GLITCH_STREAM: &str = "time.ns.glitch.v1";
/// The stream a neutron star's bursts are drawn from.
pub const BURST_STREAM: &str = "time.ns.burst.v1";
/// Longest burst window, years.
pub const MAX_BURST_YEARS: f64 = 1000.0;
/// Most bursts one read lists.
pub const MAX_BURSTS: usize = 2000;
/// Burst energies are drawn in fixed bins of a tenth of a decade.
const BURST_BINS_PER_DECADE: f64 = 10.0;
/// The highest burst energy bin's top, log10 J (the block caps the largest flare below it).
const BURST_TOP_LOG_J: i64 = 41;
/// Longest glitch window, years.
pub const MAX_GLITCH_YEARS: f64 = 1000.0;
/// Most glitches one read lists.
pub const MAX_GLITCHES: usize = 2000;
/// Glitches are drawn in bins of this many seconds (about a year), counted
/// from the star's birth, so a glitch's date does not depend on the window asked.
const GLITCH_BIN_S: i64 = 1 << 25;

/// Pack settings (`provides.other.time.neutron_star`). The shipped values are
/// this struct's default; `shipped_pack_matches_the_defaults` holds them together.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct NeutronStarSettings {
    /// Radius, m.
    pub radius_m: f64,
    /// Birth spin period, s: mean and spread of a normal.
    pub birth_period_s: [f64; 2],
    /// No neutron star is born spinning faster than this, s.
    pub shortest_birth_period_s: f64,
    /// log10 of the birth field, T: mean and spread.
    pub log_field_t: [f64; 2],
    /// Share of neutron stars born as magnetars.
    pub magnetar_share: f64,
    /// log10 of a magnetar's birth field, T: mean and spread.
    pub magnetar_log_field_t: [f64; 2],
    /// A star whose field is at least this is labelled a magnetar, T.
    pub magnetar_label_field_t: f64,
    /// A burst at least this energetic is labelled a giant flare, J.
    pub giant_flare_j: f64,
    /// log10 of a glitch's jump as a share of the spin rate: mean and spread.
    pub glitch_log_step: [f64; 2],
    /// Share of a glitch's jump that heals away afterwards.
    pub glitch_heals_share: f64,
    /// Days over which it heals.
    pub glitch_heals_days: f64,
    pub sources: BTreeMap<String, String>,
}

impl Default for NeutronStarSettings {
    fn default() -> Self {
        let src = |k: &str, v: &str| (k.to_string(), v.to_string());
        NeutronStarSettings {
            radius_m: 12400.0,
            birth_period_s: [0.3, 0.15],
            shortest_birth_period_s: 0.01,
            log_field_t: [8.65, 0.55],
            magnetar_share: 0.1,
            magnetar_log_field_t: [10.5, 0.3],
            magnetar_label_field_t: 4.414e9,
            giant_flare_j: 1e37,
            glitch_log_step: [-6.0, 0.5],
            glitch_heals_share: 0.1,
            glitch_heals_days: 30.0,
            sources: BTreeMap::from([
                src("radius_m", "Miller et al. 2021 (ApJL 918, L28) and Riley et al. 2021 (ApJL 918, L27): NICER and XMM give about 12.4 km at 1.4 solar masses; a stand-in for an equation of state table (radius nearly flat with mass across 1 to 2 solar masses, Lattimer and Prakash 2001). Unverified"),
                src("birth_period_s", "Faucher-Giguère and Kaspi 2006 (ApJ 643, 332): birth periods normal with mean 300 ms and spread 150 ms. Unverified"),
                src("shortest_birth_period_s", "a floor near the fastest young pulsars known (PSR J0537-6910, 16 ms) so the normal's tail gives no impossible spins. Unverified"),
                src("magnetar_share", "Kaspi and Beloborodov 2017 (ARA&A 55, 261): at least a tenth of neutron stars are born as magnetars; drawn from the seed until the collapse's own spin and dynamo decide (fudge F-NS3). Unverified"),
                src("magnetar_log_field_t", "Olausen and Kaspi 2014 (ApJS 212, 6, the McGill magnetar catalogue): spin-down fields of 1e14 to 1e15 G; a birth field near 3e14 G (log10 10.5 in tesla) with a spread of 0.3 dex stands in. Unverified"),
                src("magnetar_label_field_t", "the quantum critical field m_e² c² / (e ħ), 4.414e13 G, above which a neutron star is called a magnetar (Duncan and Thompson 1992): a label only, it feeds no physics"),
                src("giant_flare_j", "Hurley et al. 2005; Kaspi and Beloborodov 2017: the three giant flares seen gave out 1e44 to 2e46 erg; bursts from 1e37 J (1e44 erg) up are labelled giant flares, a label only"),
                src("glitch_log_step", "Espinoza et al. 2011 (MNRAS 414, 1679): the large glitches that carry most of the spin given back cluster near one to a few parts in a million (Vela about two); one log-normal for every pulsar, so the small frequent glitches of the youngest (the Crab's, near 1e-8) are missing (fudge F-NS2). Unverified"),
                src("glitch_heals_share", "Espinoza et al. 2011; Lyne et al. 2000: after a large glitch a part of the jump heals back, a few percent for Vela-like glitches and most of it for the Crab's; one share for all. Unverified"),
                src("glitch_heals_days", "Vela's recoveries run from hours to months; one time scale of a month stands in. Unverified"),
                src("log_field_t", "Faucher-Giguère and Kaspi 2006: log10 of the birth field normal with mean 12.65 and spread 0.55 in gauss (8.65 in tesla). Unverified"),
            ]),
        }
    }
}

impl NeutronStarSettings {
    pub fn is_default(&self) -> bool {
        *self == Self::default()
    }
}

/// What to read.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct NeutronStarIn {
    /// The star's mass at birth, solar.
    pub mass_msun: f64,
    pub z: f64,
    /// Ages from the star's birth, Myr.
    pub ages_myr: Vec<f64>,
    /// The star's address: what its draws are keyed by.
    pub address: String,
    /// A window to list glitches in, if wanted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glitches: Option<GlitchWindowIn>,
    /// A window to list bursts and giant flares in, if wanted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bursts: Option<BurstWindowIn>,
}

/// Where to list bursts: from an age (Myr from the star's birth) for some
/// years, at least this energetic.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BurstWindowIn {
    pub from_myr: f64,
    pub years: f64,
    pub min_energy_j: f64,
}

/// One burst or giant flare.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Burst {
    /// When, as a whole-second age from the star's birth.
    pub at: Instant,
    /// The same in Myr, for display only.
    pub at_myr: f64,
    pub energy_j: f64,
    /// "burst" or "giant flare" (a label read off the energy).
    pub kind: &'static str,
}

/// The bursts in a window.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct BurstWindow {
    pub from_myr: f64,
    pub years: f64,
    pub min_energy_j: f64,
    /// Energy the decaying field gives up each second at the window's start, W.
    pub field_power_w: f64,
    /// Bursts a year at least `min_energy_j` expected at the window's start.
    pub rate_per_yr: f64,
    /// Giant flares a year expected at the window's start.
    pub giant_flares_per_yr: f64,
    pub bursts: Vec<Burst>,
}

/// Where to list glitches: from an age (Myr from the star's birth) for some years.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GlitchWindowIn {
    pub from_myr: f64,
    pub years: f64,
}

/// One glitch: the spin suddenly jumps faster.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Glitch {
    /// When, as a whole-second age from the star's birth.
    pub at: Instant,
    /// The same in Myr, for display only.
    pub at_myr: f64,
    /// The jump in spin rate as a share of it (Δν/ν).
    pub step: f64,
}

/// The glitches in a window.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct GlitchWindow {
    pub from_myr: f64,
    pub years: f64,
    /// Glitches a year expected at the window's start.
    pub rate_per_yr: f64,
    pub mean_step: f64,
    /// Share of each jump that heals back, and over how many days.
    pub heals_share: f64,
    pub heals_days: f64,
    pub glitches: Vec<Glitch>,
}

/// The neutron star at one age.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct NeutronStarRow {
    pub age_myr: f64,
    /// Time since the collapse, Myr.
    pub since_birth_myr: f64,
    pub period_s: f64,
    pub period_derivative: f64,
    pub spin_down_w: f64,
    /// P / 2 Pdot, Myr.
    pub characteristic_age_myr: f64,
    pub light_cylinder_m: f64,
    /// The field at the magnetic equator now, T.
    pub field_t: f64,
    /// Above the death line (1 on it).
    pub death_margin: f64,
    /// "magnetar", "radio pulsar" or "dead neutron star" (labels read off the facts).
    pub state: &'static str,
}

/// The whole read.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct NeutronStarRead {
    pub address: String,
    pub initial_mass_msun: f64,
    pub mass_msun: f64,
    /// Age from birth at which the core collapsed, Myr.
    pub born_myr: f64,
    pub radius_m: f64,
    pub moment_of_inertia: f64,
    pub compactness: f64,
    pub birth_period_s: f64,
    /// The field at birth, T.
    pub field_t: f64,
    /// Born as a magnetar (F-NS3's draw).
    pub magnetar_birth: bool,
    pub rows: Vec<NeutronStarRow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub glitches: Option<GlitchWindow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bursts: Option<BurstWindow>,
    pub notes: Vec<String>,
    pub blocks: Vec<&'static str>,
}

fn block(id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
    sse_physics::run(id, inputs)
}

/// A neutron star's birth facts, enough to give its spin at any age.
#[derive(Clone, Copy, Debug)]
pub struct Spinner {
    pub p0: f64,
    pub field: f64,
    pub r: f64,
    pub inertia: f64,
}

/// Spin and field at one age.
#[derive(Clone, Copy, Debug)]
pub struct Spin {
    pub period: f64,
    pub period_derivative: f64,
    pub spin_down_w: f64,
    pub characteristic_age_s: f64,
    pub light_cylinder_m: f64,
    pub field: f64,
    pub field_loss_t_s: f64,
}

impl Spinner {
    /// At `since` seconds after the collapse: the field from
    /// `sse.remnant.field_decay`; the period from `sse.remnant.dipole_spindown`
    /// with the birth field over the field-weighted age; the rest from the
    /// same block at that period with the field now.
    pub fn at(&self, since: f64) -> Result<Spin, String> {
        let fd = block("sse.remnant.field_decay", &[self.field, since])?;
        let p = block(
            "sse.remnant.dipole_spindown",
            &[self.p0, self.field, self.r, self.inertia, fd[2]],
        )?[0];
        let sp = block(
            "sse.remnant.dipole_spindown",
            &[p, fd[0], self.r, self.inertia, 0.0],
        )?;
        Ok(Spin {
            period: sp[0],
            period_derivative: sp[1],
            spin_down_w: sp[2],
            characteristic_age_s: sp[3],
            light_cylinder_m: sp[4],
            field: fd[0],
            field_loss_t_s: fd[1],
        })
    }
}

/// A neutron star's birth from its seed: spin period and field (born a
/// magnetar or not, F-NS1 and F-NS3), radius and moment of inertia. Returns
/// the star, whether it was born a magnetar, and its compactness. Also used
/// by the pair's feed (B3d) for a neutron star a companion spins up.
pub fn birth(
    at: &Address,
    seed: &Seed,
    mass_msun: f64,
    s: &NeutronStarSettings,
) -> Result<(Spinner, bool, f64), String> {
    let d = Draws::new(
        *seed,
        at.clone(),
        Stream::new(BIRTH_STREAM).expect("a valid stream"),
    );
    let p0 =
        (s.birth_period_s[0] + s.birth_period_s[1] * d.normal(0)).max(s.shortest_birth_period_s);
    // Born a magnetar or not (F-NS3); the field from the matching spread.
    // Draw indices: normal(0) reads draws 0 and 1, the magnetar test draw 2,
    // normal(2) draws 4 and 5, normal(3) draws 6 and 7 (normal(1) would read
    // draw 2 again and tie the field to the magnetar test).
    let magnetar_birth = d.unit(2) < s.magnetar_share;
    let log_b = if magnetar_birth {
        s.magnetar_log_field_t[0] + s.magnetar_log_field_t[1] * d.normal(3)
    } else {
        s.log_field_t[0] + s.log_field_t[1] * d.normal(2)
    };
    let field = m::exp(m::ln(10.0) * log_b);
    let r = s.radius_m;
    let ib = block("sse.remnant.neutron_star_inertia", &[mass_msun * M_SUN, r])?;
    Ok((
        Spinner {
            p0,
            field,
            r,
            inertia: ib[0],
        },
        magnetar_birth,
        ib[1],
    ))
}

/// Read a neutron star's spin at its ages.
pub fn read(
    input: &NeutronStarIn,
    seed: &Seed,
    s: &NeutronStarSettings,
) -> Result<NeutronStarRead, String> {
    if input.ages_myr.is_empty() || input.ages_myr.len() > MAX_AGES {
        return Err(format!("ask for 1 to {MAX_AGES} ages"));
    }
    if input.ages_myr.iter().any(|a| !a.is_finite()) {
        return Err("every age must be a number".into());
    }
    let fits = Fits::new(input.z);
    let line = LifeLine::new(&fits, input.mass_msun).map_err(|e| e.0)?;
    if line.remnant != Phase::NeutronStar {
        return Err(format!(
            "a star of {} solar masses ends as a {}, not a neutron star",
            input.mass_msun,
            line.remnant.label()
        ));
    }
    let at: Address = input
        .address
        .parse()
        .map_err(|e| format!("address: {e:?}"))?;
    let (star, magnetar_birth, beta) = birth(&at, seed, line.remnant_mass, s)?;
    let (p0, field, r, inertia) = (star.p0, star.field, star.r, star.inertia);
    let mut rows = Vec::with_capacity(input.ages_myr.len());
    for &age in &input.ages_myr {
        if age < line.t_end {
            return Err(format!(
                "at {age} Myr the star has not yet collapsed (it does at {:.2} Myr)",
                line.t_end
            ));
        }
        let sp = star.at((age - line.t_end) * MYR)?;
        let dm = block("sse.remnant.death_line", &[sp.period, sp.field])?[0];
        rows.push(NeutronStarRow {
            age_myr: age,
            since_birth_myr: age - line.t_end,
            period_s: sp.period,
            period_derivative: sp.period_derivative,
            spin_down_w: sp.spin_down_w,
            characteristic_age_myr: sp.characteristic_age_s / MYR,
            light_cylinder_m: sp.light_cylinder_m,
            field_t: sp.field,
            death_margin: dm,
            state: if sp.field >= s.magnetar_label_field_t {
                "magnetar"
            } else if dm >= 1.0 {
                "radio pulsar"
            } else {
                "dead neutron star"
            },
        });
    }
    let glitches = match &input.glitches {
        None => None,
        Some(w) => Some(glitches(w, &line, &at, seed, &star, s)?),
    };
    let bursts = match &input.bursts {
        None => None,
        Some(w) => Some(bursts(w, &line, &at, seed, &star, s)?),
    };
    Ok(NeutronStarRead {
        address: input.address.clone(),
        initial_mass_msun: input.mass_msun,
        mass_msun: line.remnant_mass,
        born_myr: line.t_end,
        radius_m: r,
        moment_of_inertia: inertia,
        compactness: beta,
        birth_period_s: p0,
        field_t: field,
        magnetar_birth,
        rows,
        glitches,
        bursts,
        notes: vec![
            "the field wears away by Hall drift towards what deeper currents keep (sse.remnant.field_decay), so a magnetar's field is mostly gone in about a million years and an ordinary pulsar's barely changes".into(),
            "birth spin and field are drawn from distributions fitted to radio pulsars (fudge F-NS1), and whether it is born a magnetar from a share (fudge F-NS3), not set by the collapse".into(),
            "the radius is one measured value for every mass, standing in for an equation of state table".into(),
            "whether the beam sweeps a given observer and spin-up by a companion are later packages (XO10, B3d)".into(),
            "glitch sizes come from one log-normal fitted to the large glitches (fudge F-NS2): the youngest pulsars' small frequent glitches are missing".into(),
            "every figure was written from memory and is unverified until the paper search returns (1 Dec 2026)".into(),
        ],
        blocks: vec![
            "sse.remnant.neutron_star_inertia",
            "sse.remnant.dipole_spindown",
            "sse.remnant.death_line",
            "sse.remnant.field_decay",
            "sse.pulsar.glitch",
            "sse.magnetar.burst_rate",
        ],
    })
}

/// Glitches in a window: per bin of about a year a Poisson count at the
/// rate `sse.pulsar.glitch` gives at the bin's middle, each placed and sized
/// by draws keyed by the bin, so the same glitch has the same date whatever
/// window is asked.
fn glitches(
    w: &GlitchWindowIn,
    line: &LifeLine,
    at: &Address,
    seed: &Seed,
    star: &Spinner,
    s: &NeutronStarSettings,
) -> Result<GlitchWindow, String> {
    if !(w.years > 0.0 && w.years <= MAX_GLITCH_YEARS) || !w.from_myr.is_finite() {
        return Err(format!(
            "a glitch window runs from an age for more than 0 and at most {MAX_GLITCH_YEARS} years"
        ));
    }
    if w.from_myr < line.t_end {
        return Err(format!(
            "glitches start once the star has collapsed, at {:.2} Myr",
            line.t_end
        ));
    }
    let born = Instant::from_seconds_f64(line.t_end * MYR).map_err(|e| format!("{e:?}"))?;
    let from = Instant::from_seconds_f64(w.from_myr * MYR).map_err(|e| format!("{e:?}"))?;
    let to = from
        .after(w.years * JULIAN_YEAR)
        .map_err(|e| format!("{e:?}"))?;
    let [mu, sg] = s.glitch_log_step;
    let rate_at = |t: Instant| -> Result<(f64, f64), String> {
        let sp = star.at(t.since(born).max(0.0))?;
        let g = block(
            "sse.pulsar.glitch",
            &[sp.period, sp.period_derivative, mu, sg],
        )?;
        Ok((g[0], g[1]))
    };
    let (rate0, mean_step) = rate_at(from)?;
    let d = Draws::new(
        *seed,
        at.clone(),
        Stream::new(GLITCH_STREAM).expect("a valid stream"),
    );
    let mut out = Vec::new();
    let (b0, b1) = (
        from.s.div_euclid(GLITCH_BIN_S),
        to.s.div_euclid(GLITCH_BIN_S),
    );
    for b in b0..=b1 {
        let start = Instant::seconds(b * GLITCH_BIN_S);
        let mid = Instant::seconds(b * GLITCH_BIN_S + GLITCH_BIN_S / 2);
        if mid < born {
            continue;
        }
        let mu_bin = rate_at(mid)?.0 * GLITCH_BIN_S as f64;
        let base = (b as u64).wrapping_mul(4096);
        let n = poisson(mu_bin, d.unit(base + 4095), 2000);
        for k in 0..n {
            let i = base + 2 * k;
            let t = start
                .after(d.unit(i) * GLITCH_BIN_S as f64)
                .map_err(|e| format!("{e:?}"))?;
            if t < from || t > to || t < born {
                continue;
            }
            let step = m::exp(m::ln(10.0) * (mu + sg * d.normal(i + 1)));
            out.push(Glitch {
                at: t,
                at_myr: t.since(Instant::ORIGIN) / MYR,
                step,
            });
            if out.len() > MAX_GLITCHES {
                return Err(format!(
                    "more than {MAX_GLITCHES} glitches: ask for a shorter window"
                ));
            }
        }
    }
    out.order_by_key(|g| g.at);
    Ok(GlitchWindow {
        from_myr: w.from_myr,
        years: w.years,
        rate_per_yr: rate0 * JULIAN_YEAR,
        mean_step,
        heals_share: s.glitch_heals_share,
        heals_days: s.glitch_heals_days,
        glitches: out,
    })
}

/// Poisson count from a uniform draw (inverse CDF, capped).
fn poisson(mu: f64, u: f64, cap: u64) -> u64 {
    let mut k = 0;
    let mut p = m::exp(-mu);
    let mut c = p;
    while u > c && k < cap {
        k += 1;
        p *= mu / k as f64;
        c += p;
    }
    k
}

/// Bursts and giant flares in a window. Per bin of about a year (the
/// glitches' bins) and per tenth of a decade of energy, a Poisson count at
/// the rate `sse.magnetar.burst_rate` gives at the bin's middle from the
/// field and its loss rate then; each placed in time and in log energy
/// within its bins by draws keyed by both, so a burst keeps its date and
/// energy whatever window or lowest energy is asked.
fn bursts(
    w: &BurstWindowIn,
    line: &LifeLine,
    at: &Address,
    seed: &Seed,
    star: &Spinner,
    s: &NeutronStarSettings,
) -> Result<BurstWindow, String> {
    if !(w.years > 0.0 && w.years <= MAX_BURST_YEARS) || !w.from_myr.is_finite() {
        return Err(format!(
            "a burst window runs from an age for more than 0 and at most {MAX_BURST_YEARS} years"
        ));
    }
    if !(w.min_energy_j > 0.0 && w.min_energy_j.is_finite()) {
        return Err("the lowest burst energy must be positive".into());
    }
    if w.from_myr < line.t_end {
        return Err(format!(
            "bursts start once the star has collapsed, at {:.2} Myr",
            line.t_end
        ));
    }
    let born = Instant::from_seconds_f64(line.t_end * MYR).map_err(|e| format!("{e:?}"))?;
    let from = Instant::from_seconds_f64(w.from_myr * MYR).map_err(|e| format!("{e:?}"))?;
    let to = from
        .after(w.years * JULIAN_YEAR)
        .map_err(|e| format!("{e:?}"))?;
    let rate = |t: Instant, e: f64| -> Result<(f64, f64), String> {
        let sp = star.at(t.since(born).max(0.0))?;
        let b = block(
            "sse.magnetar.burst_rate",
            &[sp.field, sp.field_loss_t_s, star.r, e],
        )?;
        Ok((b[1], b[0]))
    };
    let (n0, power) = rate(from, w.min_energy_j)?;
    let giant = rate(from, s.giant_flare_j)?.0;
    if n0 * w.years * JULIAN_YEAR > MAX_BURSTS as f64 {
        return Err(format!(
            "about {:.0} bursts: ask for larger bursts or a shorter window (at most {MAX_BURSTS})",
            n0 * w.years * JULIAN_YEAR
        ));
    }
    // Energy bins: tenths of a decade, from the one holding the lowest
    // energy asked to the top.
    let j0 = m::floor(m::log10(w.min_energy_j) * BURST_BINS_PER_DECADE) as i64;
    let j1 = BURST_TOP_LOG_J * BURST_BINS_PER_DECADE as i64;
    let edge = |j: i64| m::exp(m::ln(10.0) * j as f64 / BURST_BINS_PER_DECADE);
    let d = Draws::new(
        *seed,
        at.clone(),
        Stream::new(BURST_STREAM).expect("a valid stream"),
    );
    let mut out = Vec::new();
    let (b0, b1) = (
        from.s.div_euclid(GLITCH_BIN_S),
        to.s.div_euclid(GLITCH_BIN_S),
    );
    for b in b0..=b1 {
        let start = Instant::seconds(b * GLITCH_BIN_S);
        let mid = Instant::seconds(b * GLITCH_BIN_S + GLITCH_BIN_S / 2);
        if mid < born {
            continue;
        }
        let mut above = rate(mid, edge(j0))?.0;
        if above <= 0.0 {
            continue;
        }
        for j in j0..j1 {
            let next = rate(mid, edge(j + 1))?.0;
            let mu = (above - next).max(0.0) * GLITCH_BIN_S as f64;
            above = next;
            if mu > 0.0 {
                // Index: the time bin, then the energy bin, then the burst.
                let base = (b as u64).wrapping_mul(1 << 20) + (j.rem_euclid(512) as u64) * 2048;
                let n = poisson(mu, d.unit(base + 2047), 1000);
                for k in 0..n {
                    let i = base + 2 * k;
                    let t = start
                        .after(d.unit(i) * GLITCH_BIN_S as f64)
                        .map_err(|e| format!("{e:?}"))?;
                    let e =
                        m::exp(m::ln(10.0) * (j as f64 + d.unit(i + 1)) / BURST_BINS_PER_DECADE);
                    if t < from || t > to || t < born || e < w.min_energy_j {
                        continue;
                    }
                    out.push(Burst {
                        at: t,
                        at_myr: t.since(Instant::ORIGIN) / MYR,
                        energy_j: e,
                        kind: if e >= s.giant_flare_j {
                            "giant flare"
                        } else {
                            "burst"
                        },
                    });
                    if out.len() > MAX_BURSTS {
                        return Err(format!(
                            "more than {MAX_BURSTS} bursts: ask for larger bursts or a shorter window"
                        ));
                    }
                }
            }
            if next <= 0.0 {
                break;
            }
        }
    }
    out.order_by_key(|x| x.at);
    Ok(BurstWindow {
        from_myr: w.from_myr,
        years: w.years,
        min_energy_j: w.min_energy_j,
        field_power_w: power,
        rate_per_yr: n0 * JULIAN_YEAR,
        giant_flares_per_yr: giant * JULIAN_YEAR,
        bursts: out,
    })
}
