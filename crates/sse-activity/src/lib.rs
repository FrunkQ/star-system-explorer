//! O10: stellar activity (nebulae-and-light design section 4A). From a
//! star's conditions (mass, radius, temperature, power, age and spin, or a
//! close companion's orbit) this crate gives its activity level, cycle,
//! spots and coronal X-rays, and lays out its flares and mass ejections as
//! keyed events on the timeline, each with a light description and, for an
//! ejection, a hit or miss on every planet by geometry.
//!
//! The scalar physics lives in the `sse.activity` blocks; this
//! crate decides which apply, from conditions, never from a star "kind".
//!
//! Flares are a Poisson process thinned by the cycle, laid out in fixed time
//! bins per energy decade. Every bin has its own draws, so any window of
//! time, and any lowest energy asked for, gives the same flares where they
//! overlap, on every device.

use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::*;
use sse_core::time::Instant;
use sse_core::{Address, Seed};
use sse_flow::Reference;
use sse_light::{LightDescription, Part};

#[cfg(test)]
mod block_reach_tests;
pub mod prominence;
pub mod pulse;
#[cfg(test)]
mod pulse_tests;
pub mod regions;
pub mod scenario;
#[cfg(test)]
mod tests;

pub const M_SUN: f64 = GM_SUN / G;
const KEV_M: f64 = sse_core::sheet::H * sse_core::sheet::C / (1e3 * sse_core::sheet::E);

const PALL81: &str = "Pallavicini, R. et al. 1981, Relations among stellar X-ray emission observed from Einstein, stellar rotation and bolometric luminosity, ApJ 248, 279: hot (O and B) stars give L_X ≈ 10⁻⁷ L_bol from their winds, independent of rotation. doi:10.1086/159152";
const SKUM72: &str = "Skumanich, A. 1972, Time scales for Ca II emission decay, rotational braking, and lithium depletion, ApJ 171, 565: rotation and Ca II emission fall as the inverse square root of age (so the spin period grows as its square root), calibrated on a Hyades age of 0.4 Gyr. doi:10.1086/151310";
/// The longest bin of a flare list: 2⁶¹ seconds, a power of two that whole-second dates can count.
const LONGEST_BIN_S: f64 = (1u64 << 61) as f64;
const CEILLIER17: &str = "Ceillier, T. et al. 2017, Surface rotation of Kepler red giant stars, A&A 605, A111: spots show a spin in only 2.08 per cent of 17,377 red giants, and those above two solar masses turn, if anything, slower than kept angular momentum alone would have them. https://arxiv.org/abs/1707.05989";
const SHIB13_T: &str = "Shibayama, T. et al. 2013, Superflares on solar-type stars observed with Kepler I, ApJS 209, 5: flare light as a 10 000 K black body. https://arxiv.org/abs/1308.1480";
const YASHIRO06: &str = "Yashiro, S. et al. 2006, Different power-law indices in the frequency distributions of flares with and without coronal mass ejections, ApJ 650, L143: the share of flares with ejections rises with flare size, to nearly all of the largest. doi:10.1086/508876";

/// The Sun's X-ray fraction (Judge et al. 2003, as used by Wright et al. 2011).
pub const SUN_LOG_RX: f64 = -6.24;

/// A one-answer block in force.
fn run(id: &str, x: &[f64]) -> Result<f64, String> {
    sse_physics::run(id, x).map(|v| v[0])
}

/// Convective turnover time, s. Outside 0.09 to 1.36 solar masses the fit is
/// extrapolated; the caller says so.
fn turnover(mass_kg: f64) -> Result<f64, String> {
    run("sse.activity.convective_turnover_time", &[mass_kg])
}

/// Adiabatic sound speed of a monatomic ideal gas, m/s.
fn sound_speed(t_k: f64, mu: f64) -> f64 {
    let k = |id: &str| sse_physics::constant_or_base(id).unwrap_or(f64::NAN);
    m::sqrt(5.0 / 3.0 * k("k_B") * t_k / (mu * k("m_u")))
}

fn r(text: &str) -> Reference {
    Reference::parse(text)
}

/// A star's conditions. Any body with a churning outer layer qualifies; the
/// crate decides from temperature and size, never from a name.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Star {
    pub address: String,
    pub mass_kg: f64,
    pub radius_m: f64,
    pub luminosity_w: f64,
    pub teff_k: f64,
    /// Time since the star was born.
    pub age_s: f64,
    /// Spin period if the life line knows it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rotation_period_s: Option<f64>,
    /// Orbital period of a close companion, which spins the star up by tides.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub companion_period_s: Option<f64>,
    /// An authored cycle length, which wins over the relation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cycle_period_s: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Cool enough to have a churning outer layer below this temperature (the Kraft break).
    pub convective_below_k: f64,
    /// Hot-star winds give L_X/L_bol = 1e-7 above this temperature.
    pub hot_wind_above_k: f64,
    pub hot_rx: f64,
    /// Compact remnants (radius below this share of the Sun's) have no dynamo of this kind.
    pub compact_below_rsun: f64,
    /// Spin at birth (disc-locked), days; spin-down never goes faster than this.
    pub birth_period_d: f64,
    /// A companion closer than this (orbital period, days) locks the star's spin to its orbit.
    pub tidal_lock_below_d: f64,
    /// Stars above this L_X/L_bol cycle on the active branch, below it on the inactive one.
    pub active_branch_above_rx: f64,
    /// Peak-to-mean amplitude of the cycle in X-rays and flare rate.
    pub cycle_amplitude: f64,
    /// Spot coverage of the Sun's mean, and the cap.
    pub sun_spot_coverage: f64,
    pub max_spot_coverage: f64,
    /// Largest flare a star can have, J.
    pub max_flare_j: f64,
    /// Flare decay time at 10²⁵ J, s, and its growth with energy (τ ∝ E^0.39).
    pub decay_at_1e25_s: f64,
    pub decay_exponent: f64,
    pub flare_temperature_k: f64,
    /// Share of a flare's energy in soft X-rays, on top of the white-light flash.
    pub flare_xray_share: f64,
    /// Ejection: share of flares with one at 10²³ J and at 10²⁵ J (linear in log energy between).
    pub cme_share: [f64; 2],
    /// Ejection speed at 10²³ J, km/s, its growth with energy, and the cap.
    pub cme_speed_km_s: f64,
    pub cme_speed_exponent: f64,
    pub cme_max_km_s: f64,
    /// Ejection mass at 10²³ J, kg, and its growth with energy.
    pub cme_mass_kg: f64,
    pub cme_mass_exponent: f64,
    /// Half-width of an ejection's cone, degrees.
    pub cme_half_width_deg: f64,
    /// Ejections leave from within this latitude of the star's equator, degrees.
    pub active_latitude_deg: f64,
    /// Most flares listed in one answer; smaller ones are summarised.
    pub max_flares: usize,
    /// SG7: active regions.
    pub regions: regions::RegionSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            convective_below_k: 6900.0,
            hot_wind_above_k: 10_000.0,
            hot_rx: 1e-7,
            compact_below_rsun: 0.05,
            birth_period_d: 1.0,
            tidal_lock_below_d: 10.0,
            active_branch_above_rx: 1e-5,
            cycle_amplitude: 0.7,
            sun_spot_coverage: 0.003,
            max_spot_coverage: 0.5,
            max_flare_j: 1e29,
            decay_at_1e25_s: 600.0,
            decay_exponent: 0.39,
            flare_temperature_k: 10_000.0,
            flare_xray_share: 0.1,
            cme_share: [0.2, 1.0],
            cme_speed_km_s: 400.0,
            cme_speed_exponent: 0.2,
            cme_max_km_s: 4000.0,
            cme_mass_kg: 1e12,
            cme_mass_exponent: 0.6,
            cme_half_width_deg: 30.0,
            active_latitude_deg: 30.0,
            max_flares: 2000,
            regions: regions::RegionSettings::default(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Cycle {
    pub period_s: f64,
    /// "inactive", "active" or "authored".
    pub branch: String,
    /// Cycle phase at age zero, 0 to 1 (drawn).
    pub phase_offset: f64,
}

/// A star's activity: the fact the rest of the model reads.
/// Surface convection: granules and supergranules (what the renderer animates,
/// and the network that spots and flares rise through).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Convection {
    pub surface_gravity_m_s2: f64,
    pub pressure_scale_height_m: f64,
    pub granule_size_m: f64,
    pub speed_m_s: f64,
    pub sound_speed_m_s: f64,
    pub granule_lifetime_s: f64,
    pub supergranule_size_m: f64,
    pub supergranule_lifetime_s: f64,
    /// Granules across the star's diameter, and supergranules (network cells)
    /// over its whole surface.
    pub granules_across: f64,
    pub network_cells: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Activity {
    pub address: String,
    /// saturated, active, moderate, quiet, hot-wind, no-corona or compact.
    pub regime: String,
    pub rotation_period_s: f64,
    /// Where the spin came from: given, tides or age.
    pub rotation_from: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turnover_s: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rossby: Option<f64>,
    pub xray_fraction: f64,
    /// Mean coronal X-ray power, W (feeds `corona_xray_w` in light).
    pub xray_w: f64,
    pub spot_coverage: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cycle: Option<Cycle>,
    /// The churning surface, if it has one (any body cooler than the
    /// granulation boundary, remnants included).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub convection: Option<Convection>,
    pub flares: bool,
    pub why: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub stand_ins: Vec<String>,
    pub references: Vec<Reference>,
}

fn addr(a: &str) -> Result<Address, String> {
    a.parse().map_err(|e| format!("{a}: {e:?}"))
}

/// How many times a star has swollen past its size at the end of its steady
/// life (Hurley, Pols and Tout 2000 eq. 9, for the Sun's metals), 1 before
/// that. A star younger than the time its light takes to spend its own
/// gravity's energy (Kelvin and Helmholtz) is large because it is still
/// shrinking, not because it has swollen: 1 too.
fn swollen(s: &Star) -> f64 {
    let shrinking_s = G * s.mass_kg * s.mass_kg / (s.radius_m * s.luminosity_w);
    if s.age_s <= shrinking_s {
        return 1.0;
    }
    let then = sse_atoms::hurley::fits_for(sse_atoms::hurley::Z_SUN).r_tms(s.mass_kg / M_SUN);
    (s.radius_m / (then * R_SUN)).max(1.0)
}

/// The star's activity level and cycle.
pub fn activity(seed: &Seed, s: &Star, set: &Settings) -> Result<Activity, String> {
    if !(s.mass_kg > 0.0 && s.radius_m > 0.0 && s.luminosity_w > 0.0 && s.teff_k > 0.0) {
        return Err(format!(
            "{}: mass, radius, power and temperature must be positive",
            s.address
        ));
    }
    let mut why = vec![];
    let mut stand_ins = vec![];
    let mut refs = vec![];
    let (rotation_period_s, rotation_from) = match (s.companion_period_s, s.rotation_period_s) {
        (Some(p), _) if p < set.tidal_lock_below_d * DAY => {
            why.push(format!("A companion only {:.1} days round holds the star's spin to its orbit by tides, so it stays active at any age.", p / DAY));
            stand_ins.push(format!("tidal locking is assumed for companions closer than {} days, rather than computed from tidal theory", set.tidal_lock_below_d));
            (p, "tides")
        }
        (_, Some(p)) => (p, "given"),
        _ => {
            let tau = turnover(s.mass_kg.clamp(0.09 * M_SUN, 1.36 * M_SUN))?;
            let tau_sun = turnover(M_SUN)?;
            let p = (26.09 * DAY * tau / tau_sun
                * m::sqrt(s.age_s.max(0.0) / (4.57e9 * JULIAN_YEAR)))
            .max(set.birth_period_d * DAY);
            why.push(format!("Spun down with age, the spin period growing as the square root of time (Skumanich), from the Sun's 26.1 days at 4.57 billion years: about {:.1} days now.", p / DAY));
            stand_ins.push("spin from age is a Skumanich law scaled by turnover time, never faster than a 1-day birth spin; the life line's own spin wins when it has one (F7)".into());
            refs.push(r(SKUM72));
            let swell = swollen(s);
            if swell > 1.0 {
                why.push(format!("It has swollen to {:.1} times its size at the end of its steady life, and keeps its spin as it does, so it turns {:.0} times slower: once in {:.0} days.", swell, swell * swell, p * swell * swell / DAY));
                stand_ins.push("a swollen star turns as one body with its mass laid out as before, so its period grows as its radius squared; the wind's own braking of it, and a core left spinning faster, are left out".into());
                refs.push(r(CEILLIER17));
            }
            (p * swell * swell, "age")
        }
    };
    let compact = s.radius_m < set.compact_below_rsun * R_SUN;
    let convection = surface_convection(s, set)?;
    if let Some(c) = &convection {
        why.push(surface_why(c, s));
        stand_ins.push("granules are ten pressure scale heights across and live half a crossing time; supergranules 25 granules across with flows a fifth of the granule speed; convective speed from flux with a fixed photospheric opacity (all fitted on the Sun)".into());
        for x in sse_atoms::decls_of(&[
            "sse.convection.granule_size",
            "sse.convection.speed",
            "sse.convection.cell_lifetime",
            "sse.convection.supergranule_size",
            "sse.convection.supergranule_lifetime",
        ])
        .into_iter()
        .flat_map(|d| d.references)
        {
            if !refs.contains(&x) {
                refs.push(x);
            }
        }
    }
    let refs_w11 = || sse_atoms::decl_of("sse.activity.convective_turnover_time").references;
    let base =
        |regime: &str, rx: f64, why: Vec<String>, stand_ins: Vec<String>, refs: Vec<Reference>| {
            Activity {
                address: s.address.clone(),
                regime: regime.into(),
                rotation_period_s,
                rotation_from: rotation_from.into(),
                turnover_s: None,
                rossby: None,
                xray_fraction: rx,
                xray_w: rx * s.luminosity_w,
                spot_coverage: 0.0,
                cycle: None,
                convection: convection.clone(),
                flares: false,
                why,
                stand_ins,
                references: refs,
            }
        };
    if compact {
        why.push("A compact remnant: no churning outer layer, so no spots, cycles or flares of this kind.".into());
        return Ok(base("compact", 0.0, why, stand_ins, refs));
    }
    if s.teff_k >= set.convective_below_k {
        if s.teff_k >= set.hot_wind_above_k {
            why.push(format!("At {:.0} K the star has no churning outer layer; its X-rays come from shocks in its fast line-driven wind, about a ten-millionth of its power.", s.teff_k));
            refs.push(r(PALL81));
            return Ok(base("hot-wind", set.hot_rx, why, stand_ins, refs));
        }
        why.push(format!("At {:.0} K the star's outer layer barely churns: almost no corona, no spots, no flares.", s.teff_k));
        return Ok(base("no-corona", 0.0, why, stand_ins, refs));
    }
    if s.mass_kg < 0.09 * M_SUN || s.mass_kg > 1.36 * M_SUN {
        stand_ins.push(
            "turnover time extrapolated outside the 0.09 to 1.36 solar-mass range of its fit"
                .into(),
        );
    }
    let tau = turnover(s.mass_kg)?;
    let ro = run("sse.activity.rossby_number", &[rotation_period_s, tau])?;
    let rx = run("sse.activity.xray_fraction", &[ro])?;
    let regime = if ro <= sse_physics::setting("sse.activity.xray_fraction", "ro_sat")? {
        "saturated"
    } else if rx > 1e-4 {
        "active"
    } else if rx > 3e-7 {
        "moderate"
    } else {
        "quiet"
    };
    why.push(format!(
        "Its outer layer turns over in {:.1} days and it spins in {:.1}: Rossby number {:.3}, so {}; X-rays are {:.1e} of its power ({:.2e} W).",
        tau / DAY,
        rotation_period_s / DAY,
        ro,
        match regime {
            "saturated" => "saturated: heavily spotted, flaring constantly",
            "active" => "very active",
            "moderate" => "moderately active, with a cycle",
            _ => "quiet",
        },
        rx,
        rx * s.luminosity_w
    ));
    for x in refs_w11() {
        refs.push(x);
    }
    let rx_sun = m::pow(10.0, SUN_LOG_RX);
    let spot = (set.sun_spot_coverage * m::sqrt(rx / rx_sun)).min(set.max_spot_coverage);
    stand_ins.push("regime words: active above 10⁻⁴ of the star's power in X-rays, moderate above 3×10⁻⁷, quiet below (labels only; the numbers carry the physics)".into());
    stand_ins.push("spot coverage scales as the square root of the X-ray fraction from the Sun's 0.3 %, capped at half the disc".into());
    let d = Draws::new(
        *seed,
        addr(&s.address)?,
        Stream::new("activity.cycle.v1").map_err(|e| e.0)?,
    );
    let cycle = if let Some(p) = s.cycle_period_s {
        Some(Cycle {
            period_s: p,
            branch: "authored".into(),
            phase_offset: d.unit(0),
        })
    } else if regime == "saturated" {
        why.push("Saturated stars show no clean cycle; their activity is steady and high.".into());
        None
    } else {
        let active = rx > set.active_branch_above_rx;
        let p = if active {
            run("sse.activity.cycle_period_active", &[rotation_period_s])?
        } else {
            run("sse.activity.cycle_period_inactive", &[rotation_period_s])?
        };
        why.push(format!(
            "Its spots and flares wax and wane over a {:.1}-year cycle ({} branch).",
            p / JULIAN_YEAR,
            if active { "active" } else { "inactive" }
        ));
        for x in sse_atoms::decl_of("sse.activity.cycle_period_inactive").references {
            refs.push(x);
        }
        stand_ins.push("the cycle is a sine of fixed amplitude; real cycles vary in length and strength, with grand minima".into());
        Some(Cycle {
            period_s: p,
            branch: if active { "active" } else { "inactive" }.into(),
            phase_offset: d.unit(0),
        })
    };
    let mut a = base(regime, rx, why, stand_ins, refs);
    a.turnover_s = Some(tau);
    a.rossby = Some(ro);
    a.spot_coverage = spot;
    a.cycle = cycle;
    a.flares = true;
    Ok(a)
}

/// Surface convection from the star's own temperature, gravity and size;
/// `None` above the granulation boundary.
pub fn surface_convection(s: &Star, set: &Settings) -> Result<Option<Convection>, String> {
    if s.teff_k >= set.convective_below_k {
        return Ok(None);
    }
    // The photosphere's mean molecular weight is the speed block's own setting.
    let mu = sse_physics::setting("sse.convection.speed", "mu")?;
    let g = sse_core::quantity::consts::G * s.mass_kg / (s.radius_m * s.radius_m);
    // BE6c: block `sse.air.scale_height`.
    let h = run(
        "sse.air.scale_height",
        &[s.teff_k, mu * sse_atoms::air::AMU, g],
    )?;
    let d = run("sse.convection.granule_size", &[h])?;
    let v = run("sse.convection.speed", &[s.teff_k, g])?;
    let big = run("sse.convection.supergranule_size", &[d])?;
    let area = 4.0 * m::PI * s.radius_m * s.radius_m;
    Ok(Some(Convection {
        surface_gravity_m_s2: g,
        pressure_scale_height_m: h,
        granule_size_m: d,
        speed_m_s: v,
        sound_speed_m_s: sound_speed(s.teff_k, mu),
        granule_lifetime_s: run("sse.convection.cell_lifetime", &[d, v])?,
        supergranule_size_m: big,
        supergranule_lifetime_s: run("sse.convection.supergranule_lifetime", &[big, v])?,
        granules_across: 2.0 * s.radius_m / d,
        network_cells: area / (big * big),
    }))
}

fn span(t: f64) -> String {
    if t < 3600.0 {
        format!("{:.0} minutes", t / 60.0)
    } else if t < 2.0 * DAY {
        format!("{:.0} hours", t / 3600.0)
    } else if t < 2.0 * JULIAN_YEAR {
        format!("{:.0} days", t / DAY)
    } else {
        format!("{:.1} years", t / JULIAN_YEAR)
    }
}

fn length(x: f64) -> String {
    if x < 1e6 {
        format!("{:.0} km", x / 1e3)
    } else if x < 0.1 * R_SUN {
        format!("{:.0} thousand km", x / 1e6)
    } else {
        format!("{:.1} Sun-widths", x / (2.0 * R_SUN))
    }
}

fn surface_why(c: &Convection, s: &Star) -> String {
    let near_sound = c.speed_m_s >= 0.99 * c.sound_speed_m_s;
    format!(
        "Its {:.0} K surface boils in granules about {} across, each living about {}{}, about {:.0} across the star; larger cells about {} wide, lasting about {}, sweep its magnetic field into a net of about {:.0} cells.",
        s.teff_k,
        length(c.granule_size_m),
        span(c.granule_lifetime_s),
        if near_sound { " and churning near the speed of sound" } else { "" },
        c.granules_across,
        length(c.supergranule_size_m),
        span(c.supergranule_lifetime_s),
        c.network_cells
    )
}

/// How far through its cycle the star is at age `t`, in turns [0, 1):
/// t/P + φ, with t/P formed exactly from the whole-second date (TP1), so
/// the phase still moves by the second at a star's age.
fn cycle_turns(c: &Cycle, t: Instant) -> f64 {
    let turned = t.angle_since(Instant::ORIGIN, m::TAU / c.period_s) / m::TAU;
    m::fmod(turned + m::fmod(c.phase_offset, 1.0) + 1.0, 1.0)
}

/// The activity multiplier at age `t`: 1 + A sin(2π (t/P + φ)), or 1 without a cycle.
pub fn cycle_factor(a: &Activity, t: Instant, set: &Settings) -> f64 {
    match &a.cycle {
        Some(c) => 1.0 + set.cycle_amplitude * m::sin(m::TAU * cycle_turns(c, t)),
        None => 1.0,
    }
}

/// The star at one moment.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Moment {
    /// The age read, as a whole-second date.
    pub at: Instant,
    /// The same age in seconds as a double, for display only.
    pub at_s: f64,
    pub cycle_phase: Option<f64>,
    pub xray_w: f64,
    pub spot_coverage: f64,
    /// Flares per year above 10³² erg (10²⁵ J, about the Sun's largest class) and above 10³⁴ erg.
    pub flares_per_year_above_1e25_j: f64,
    pub flares_per_year_above_1e27_j: f64,
}

pub fn moment(a: &Activity, t: Instant, set: &Settings) -> Result<Moment, String> {
    let f = cycle_factor(a, t, set);
    let lx = a.xray_w * f;
    let rate = |e: f64| -> Result<f64, String> {
        if a.flares {
            Ok(run("sse.activity.flare_rate_above", &[lx, e])? * JULIAN_YEAR)
        } else {
            Ok(0.0)
        }
    };
    Ok(Moment {
        at: t,
        at_s: t.since(Instant::ORIGIN),
        cycle_phase: a.cycle.as_ref().map(|c| cycle_turns(c, t)),
        xray_w: lx,
        spot_coverage: (a.spot_coverage * f).min(set.max_spot_coverage),
        flares_per_year_above_1e25_j: rate(1e25)?,
        flares_per_year_above_1e27_j: rate(1e27)?,
    })
}

/// Something an ejection may hit: a planet on a circular orbit in the star's equator.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Target {
    pub address: String,
    pub distance_m: f64,
    /// Orbital period; without one the target stays put.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub period_s: Option<f64>,
    /// Angle round the star at age zero, radians.
    #[serde(default)]
    pub phase_rad: f64,
}

impl Target {
    /// Where the target is seen from the star at age `t`.
    pub fn direction(&self, t: Instant) -> [f64; 3] {
        let a = self.phase_rad
            + self
                .period_s
                .map_or(0.0, |p| t.angle_since(Instant::ORIGIN, m::TAU / p));
        [m::cos(a), m::sin(a), 0.0]
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Hit {
    pub target: String,
    /// When the ejection arrives (age), as a whole-second date.
    pub arrives: Instant,
    /// The same in seconds as a double, for display only.
    pub arrives_s: f64,
    /// Warning: the flare's light arrives this long before the particles.
    pub warning_s: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Ejection {
    pub speed_m_s: f64,
    pub mass_kg: f64,
    /// Unit vector from the star (z is its spin axis).
    pub direction: [f64; 3],
    pub half_width_rad: f64,
    pub hits: Vec<Hit>,
    pub misses: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Flare {
    pub address: String,
    /// Peak time (age), as a whole-second date.
    pub at: Instant,
    /// The same in seconds as a double, for display only.
    pub at_s: f64,
    pub energy_j: f64,
    pub rise_s: f64,
    pub decay_s: f64,
    pub peak_w: f64,
    /// Light at the peak.
    pub light: LightDescription,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ejection: Option<Ejection>,
    /// SG7: where on the star it goes off (its active region), in the star's frame at its peak.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub site: Option<regions::Site>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Flares {
    pub star: String,
    /// The window asked for (ages), as whole-second dates.
    pub from: Instant,
    pub to: Instant,
    /// The same in seconds as doubles, for display only.
    pub from_s: f64,
    pub to_s: f64,
    /// Lowest energy listed, J (raised above what was asked if the list would be too long).
    pub listed_above_j: f64,
    pub flares: Vec<Flare>,
    /// Expected number and energy of the flares between the energy asked for and `listed_above_j`.
    pub summarised_count: f64,
    pub summarised_energy_j: f64,
    pub why: Vec<String>,
    pub stand_ins: Vec<String>,
    pub references: Vec<Reference>,
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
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

/// Flare energy released per second by flares in [e_lo, e_hi):
/// with N(>E) = C E^(1−α), the integral of E dN is (α−1) C ∫ E^(1−α) dE.
/// C and α are read off the block's own rates at the two ends, so an edit to
/// `sse.activity.flare_rate_above` is followed.
fn energy_between(lx: f64, e_lo: f64, e_hi: f64) -> Result<f64, String> {
    let a = flare_index(e_lo, e_hi)?;
    // N(>e_lo) e_lo = C e_lo^(2−α), the scale of the integral.
    let at = run("sse.activity.flare_rate_above", &[lx, e_lo])? * e_lo;
    let r = m::ln(e_hi / e_lo);
    Ok(if (a - 2.0).abs() < 1e-9 {
        at * r
    } else {
        (a - 1.0) * at * (m::exp((2.0 - a) * r) - 1.0) / (2.0 - a)
    })
}

/// The energy spread's index α between two energies, dN/dE ∝ E^−α, as the
/// flare block has it: N(>E) ∝ E^(1−α). The rates scale with X-rays alike at
/// both ends, so any star's power gives the same index.
fn flare_index(e_lo: f64, e_hi: f64) -> Result<f64, String> {
    let at = |e: f64| run("sse.activity.flare_rate_above", &[1.0, e]);
    let a = 1.0 - m::ln(at(e_hi)? / at(e_lo)?) / m::ln(e_hi / e_lo);
    // The block's own index comes back with a rounding in its last digits.
    Ok(m::round(a * 1e12) / 1e12)
}

/// Expected flares in [e_lo, e_hi) per second at mean X-ray power.
fn decade_rate(lx: f64, e_lo: f64, e_hi: f64) -> Result<f64, String> {
    Ok(run("sse.activity.flare_rate_above", &[lx, e_lo])?
        - run("sse.activity.flare_rate_above", &[lx, e_hi])?)
}

/// Flares between `from` and `to` (ages) with at least `min_energy_j`.
pub fn flares(
    seed: &Seed,
    a: &Activity,
    from: Instant,
    to: Instant,
    min_energy_j: f64,
    targets: &[Target],
    set: &Settings,
) -> Result<Flares, String> {
    if !(to >= from && min_energy_j > 0.0) {
        return Err("the window must not run backwards and the energy must be positive".into());
    }
    // The window's length is a span, so a double holds it well.
    let span_s = to.since(from);
    let mut out = Flares {
        star: a.address.clone(),
        from,
        to,
        from_s: from.since(Instant::ORIGIN),
        to_s: to.since(Instant::ORIGIN),
        listed_above_j: min_energy_j,
        flares: vec![],
        summarised_count: 0.0,
        summarised_energy_j: 0.0,
        why: vec![],
        stand_ins: vec![
            format!("flare durations scale as E^{} from {} s at 10²⁵ J; rise is a tenth of decay", set.decay_exponent, set.decay_at_1e25_s),
            format!("flare light is a {} K black body plus {} % extra in soft X-rays; no radio burst yet", set.flare_temperature_k, set.flare_xray_share * 100.0),
            "ejection share, speed and mass grow with flare energy by stated power laws; cone half-width 30°, leaving from over the flare's active region (anywhere within 30° of the equator in a spell with none); planets on circular orbits in that equator".into(),
            format!("largest possible flare {:.0e} J", set.max_flare_j),
        ],
        references: sse_atoms::decl_of("sse.activity.flare_rate_above").references,
    };
    out.references.push(r(SHIB13_T));
    out.references.push(r(YASHIRO06));
    if !a.flares {
        out.why
            .push("This star does not flare: no churning outer layer.".into());
        return Ok(out);
    }
    let peak = 1.0
        + if a.cycle.is_some() {
            set.cycle_amplitude
        } else {
            0.0
        };
    let lx_max = a.xray_w * peak;
    let d_lo = m::floor(m::log10(min_energy_j)) as i32;
    let d_hi = m::ceil(m::log10(set.max_flare_j)) as i32;
    let star = addr(&a.address)?;
    let mut listed_above = min_energy_j;
    let mut unsited = 0usize;
    // From the largest flares down, so a cap on the list drops the smallest.
    let mut decade = d_hi - 1;
    while decade >= d_lo {
        let (e_lo, e_hi) = (
            m::pow(10.0, decade as f64).max(min_energy_j),
            m::pow(10.0, (decade + 1) as f64).min(set.max_flare_j),
        );
        if e_lo >= e_hi {
            decade -= 1;
            continue;
        }
        let edge_lo = m::pow(10.0, decade as f64);
        let rate_max = decade_rate(
            lx_max,
            edge_lo,
            m::pow(10.0, (decade + 1) as f64).min(set.max_flare_j),
        )?;
        let expected = decade_rate(a.xray_w, e_lo, e_hi)? * span_s;
        if out.flares.len() as f64 + expected > set.max_flares as f64 {
            // Summarise this decade and everything below.
            out.summarised_count = decade_rate(a.xray_w, min_energy_j, e_hi)? * span_s;
            out.summarised_energy_j = energy_between(a.xray_w, min_energy_j, e_hi)? * span_s;
            listed_above = e_hi;
            break;
        }
        // Bins of fixed length for this star and decade: about one flare per bin at the cycle peak.
        // A star that hardly ever flares (a slow giant) keeps the longest bin that dates can count, 7 × 10¹⁰ years,
        // and a mean far below one in it: "almost never" is an answer, not a refusal.
        let bin = m::pow(2.0, m::round(m::log2(1.0 / rate_max))).clamp(60.0, LONGEST_BIN_S);
        let stream = Stream::new(&format!("activity.flares.e{}.v1", decade)).map_err(|e| e.0)?;
        let dr = Draws::new(*seed, star.clone(), stream);
        // Bins are whole seconds (a power of two, or a minute), so they are
        // counted in integers from the whole-second dates (TP1).
        let bin_s = bin as i64;
        let (b0, b1) = (from.s.div_euclid(bin_s), to.s.div_euclid(bin_s));
        if rate_max * bin > 60.0 {
            return Err(format!(
                "flares near {:.0e} J come too often to list one by one: ask for larger flares",
                e_lo
            ));
        }
        if b1 - b0 > 5_000_000 {
            return Err(format!(
                "{:.0e} bins for flares near {:.0e} J: ask for a shorter window or larger flares",
                (b1 - b0) as f64,
                e_lo
            ));
        }
        // Truncated power law within the decade: N(>E) ∝ E^(1−α).
        let top = m::pow(10.0, (decade + 1) as f64).min(set.max_flare_j);
        let g = 1.0 - flare_index(edge_lo, top)?;
        for b in b0..=b1 {
            let base = (b as u64).wrapping_mul(1024);
            let n = poisson(rate_max * bin, dr.unit(base + 1023), 126);
            for k in 0..n {
                let i = base + k * 8;
                let Ok(t) = b
                    .checked_mul(bin_s)
                    .map(Instant::seconds)
                    .ok_or(())
                    .and_then(|start| start.after(dr.unit(i) * bin).map_err(|_| ()))
                else {
                    continue;
                };
                if t < from || t > to {
                    continue;
                }
                if dr.unit(i + 1) * peak > cycle_factor(a, t, set) {
                    continue;
                }
                let u = dr.unit(i + 2);
                let e = m::pow(
                    m::pow(edge_lo, g) + u * (m::pow(top, g) - m::pow(edge_lo, g)),
                    1.0 / g,
                );
                if e < min_energy_j {
                    continue;
                }
                // SG7: it goes off in an active region alive now, picked by its spot area.
                // Regions still keep double dates, like prominences (TP1 follow-up).
                let site =
                    regions::site_at(seed, a, t.since(Instant::ORIGIN), dr.unit(i + 6), set)?
                        .map(|x| x.0);
                if site.is_none() {
                    unsited += 1;
                }
                out.flares
                    .push(flare(a, t, e, &dr, i, targets, set, out.flares.len(), site));
            }
        }
        decade -= 1;
    }
    out.listed_above_j = listed_above;
    if unsited > 0 {
        out.why.push(format!(
            "{unsited} flares came when no active region was alive (a quiet spell): placed anywhere in the active belt."
        ));
    }
    out.flares.order_by_key(|f| f.at);
    for (n, f) in out.flares.iter_mut().enumerate() {
        f.address = format!("{}/flare:{}", a.address, n);
        f.light.address = f.address.clone();
    }
    out.why.push(format!(
        "{} flares above {:.1e} J in {:.2} years; ten times the energy comes about a tenth as often.",
        out.flares.len(),
        listed_above,
        span_s / JULIAN_YEAR
    ));
    if out.summarised_count > 0.0 {
        out.why.push(format!(
            "About {:.3e} smaller flares are summarised rather than listed.",
            out.summarised_count
        ));
    }
    Ok(out)
}

#[allow(clippy::too_many_arguments)]
fn flare(
    a: &Activity,
    t: Instant,
    e: f64,
    dr: &Draws,
    i: u64,
    targets: &[Target],
    set: &Settings,
    n: usize,
    site: Option<regions::Site>,
) -> Flare {
    let decay = set.decay_at_1e25_s * m::pow(e / 1e25, set.decay_exponent);
    let rise = 0.1 * decay;
    let peak_w = e / (0.5 * rise + decay);
    let tk = set.flare_temperature_k;
    let area = peak_w / (sse_light::SIGMA * tk * tk * tk * tk);
    let mut light = LightDescription::new(&format!("{}/flare:{}", a.address, n));
    light.parts.push(Part::Thermal {
        t_k: tk,
        area_m2: area,
        emissivity: 1.0,
        cause: "flare".into(),
    });
    light.parts.push(Part::PowerLaw {
        power_w: set.flare_xray_share * peak_w,
        from_m: 10.0 * KEV_M / 100.0,
        to_m: KEV_M / 0.1,
        alpha: 0.0,
        cause: "flare X-rays".into(),
    });
    light.why.push(format!(
        "A flare of {:.1e} J: a white-hot flash ({:.0} K over {:.1e} m²) peaking at {:.1e} W, rising in {:.0} s and fading over {:.0} s, with a burst of X-rays.",
        e, tk, area, peak_w, rise, decay
    ));
    // Share with an ejection: linear in log energy through the two stated points, 0 to 1.
    let lg = m::log10(e / 1e23) / 2.0;
    let share = (set.cme_share[0] + (set.cme_share[1] - set.cme_share[0]) * lg).clamp(0.0, 1.0);
    let ejection = {
        if dr.unit(i + 3) < share {
            let x = e / 1e23;
            let v = (set.cme_speed_km_s * m::pow(x, set.cme_speed_exponent)).min(set.cme_max_km_s)
                * 1e3;
            let mass = set.cme_mass_kg * m::pow(x, set.cme_mass_exponent);
            // From its region: the place on the star turned into the frame fixed
            // in space at the flare's peak (the star's frame turns once a spin,
            // the way its planets go round: regions::space_lon_deg).
            let (lon, lat) = match &site {
                Some(p) => (
                    regions::space_lon_deg(
                        p.lon_deg,
                        a.rotation_period_s,
                        t.since(Instant::ORIGIN),
                    ) * m::PI
                        / 180.0,
                    p.lat_deg * m::PI / 180.0,
                ),
                None => (
                    dr.uniform(i + 4, 0.0, m::TAU),
                    dr.uniform(i + 5, -1.0, 1.0) * set.active_latitude_deg * m::PI / 180.0,
                ),
            };
            let dir = [
                m::cos(lat) * m::cos(lon),
                m::cos(lat) * m::sin(lon),
                m::sin(lat),
            ];
            let hw = set.cme_half_width_deg * m::PI / 180.0;
            let (mut hits, mut misses) = (vec![], vec![]);
            for tg in targets {
                let travel = tg.distance_m / v;
                // Aim at where the planet will be when the ejection gets there.
                let arrives = t.after(travel).unwrap_or(t);
                let there = tg.direction(arrives);
                if dot(dir, there) >= m::cos(hw) {
                    hits.push(Hit {
                        target: tg.address.clone(),
                        arrives,
                        arrives_s: arrives.since(Instant::ORIGIN),
                        warning_s: travel - tg.distance_m / C,
                    });
                } else {
                    misses.push(tg.address.clone());
                }
            }
            Some(Ejection {
                speed_m_s: v,
                mass_kg: mass,
                direction: dir,
                half_width_rad: hw,
                hits,
                misses,
            })
        } else {
            None
        }
    };
    Flare {
        address: String::new(),
        at: t,
        at_s: t.since(Instant::ORIGIN),
        energy_j: e,
        rise_s: rise,
        decay_s: decay,
        peak_w,
        light,
        ejection,
        site,
    }
}
