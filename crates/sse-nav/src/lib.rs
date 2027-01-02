//! SSE4 NAV (T3, design handoff 6.8): the astrogation service. Given a
//! ship's capabilities, an origin, a destination, a departure window and a
//! preference, it returns a small set of candidate courses, each with its
//! burns, time, propellant and reserve, peak acceleration, radiation dose,
//! heat load, gravity and debris hazards, communication delays and a
//! difficulty rating with reasons. "Ship not under power" is the same
//! service asked for ways out of a drifting state.
//!
//! The model (honest about its edges): two-body conics around the star,
//! with each planet's own gravity only at the ends of a course (patched
//! conics: escape from and capture into a parking orbit). Coasting courses
//! are Lambert arcs; torch courses (continuous thrust) fly straight lines,
//! with the star's pull checked against the thrust and flagged when it is
//! not small. Moons and planets' pulls along the way come later.

pub mod ascent;
pub mod balloon;
pub mod base;
pub mod blast;
pub mod breakup;
pub mod build;
pub mod burns;
pub mod canfly;
pub mod company;
pub mod computer;
pub mod courses;
pub mod descent;
pub mod design;
pub mod dive;
pub mod docks;
pub mod doors;
pub mod drift;
pub mod endurance;
pub mod entry;
pub mod figures;
pub mod fleet;
pub mod flightlog;
pub mod flightplan;
pub mod float;
pub mod forms;
pub mod ftl;
pub mod fuelling;
pub mod glide;
pub mod ground;
pub mod hang;
pub mod hazards;
pub mod hop;
pub mod insystem;
pub mod jets;
pub mod kepler;
pub mod landing;
pub mod links;
pub mod mix;
mod moonlegs;
pub mod moons;
pub mod pair;
pub mod part;
pub mod places;
pub mod power;
pub mod push;
pub mod refuel;
pub mod scenario;
pub mod skins;
pub mod sky;
pub mod star_burns;
pub mod states;
pub mod station;
pub mod sums;
pub mod tow;
pub mod voyage;

use kepler::{Elements, V3};
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;
use sse_core::quantity::consts::{AU, G, L_SUN, R_SUN};
use std::collections::BTreeMap;

pub const NAV_VERSION: &str = "nav-v1";
pub const M_SUN_KG: f64 = sse_core::sheet::M_SUN;
pub const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
pub const G0: f64 = sse_core::sheet::G0;

// ------------------------------------------------------------------ settings

/// Pack settings (`provides.other.nav` in `packs/base-nav`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct NavSettings {
    /// Departure times tried across the window.
    pub departures: u32,
    /// Flight times tried per departure, as fractions of the Hohmann time.
    pub tof_fractions: [f64; 2],
    pub tofs: u32,
    /// Rounds of refinement around the cheapest grid point.
    pub refine: u32,
    /// Parking orbit radius in body radii, for escape and capture burns.
    pub parking_radii: f64,
    /// Samples along each course for hazards.
    pub samples: u32,
    /// Torch courses: cruise speeds tried, as fractions of the usable Δv.
    pub torch_fractions: Vec<f64>,
    /// Fixed-point steps for a moving target.
    pub target_steps: u32,
    /// Coasting courses treat their burns as short kicks; past this share of
    /// the flight spent burning, that is no longer true and the course is flown
    /// as a slow spiral instead (RK5).
    #[serde(default = "impulsive_burn_max")]
    pub impulsive_burn_max: f64,
    pub radiation: RadiationSettings,
    pub hazards: HazardSettings,
    pub difficulty: DifficultySettings,
    pub drift: DriftSettings,
    pub descent: descent::DescentPack,
    /// A rocket's climb to orbit (LP1).
    pub ascent: ascent::AscentPack,
    /// What a jet and feet do to open ground (LB1).
    pub blast: blast::BlastPack,
    /// How a hull floats, in any liquid (FL1).
    pub float: float::FloatPack,
    /// A landed craft's hop to another place on its world (HP1).
    pub hop: hop::HopPack,
    /// How closely fuel loads are looked at (FU1).
    pub fuelling: fuelling::FuellingPack,
    /// A ship at a world: aerocapture, entry, landing and take-off.
    pub entry: entry::EntrySettings,
    /// Ship templates by id.
    pub ships: BTreeMap<String, Ship>,
    pub sources: BTreeMap<String, String>,
    /// The Window's sensors and brightness constants (V8).
    #[serde(default)]
    pub window: sky::WindowSettings,
    /// Voyages between stars (V8 part 3).
    #[serde(default)]
    pub voyage: voyage::VoyageSettings,
    /// The flight computer's course families and its rules (TV15).
    #[serde(default)]
    pub computer: computer::ComputerSettings,
    /// The slingshot search (TV16).
    #[serde(default)]
    pub flyby: courses::FlybySettings,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RadiationSettings {
    /// Galactic cosmic ray dose rate in cruise behind the reference shielding, mSv/day.
    pub gcr_msv_day: f64,
    pub gcr_ref_shield_g_cm2: f64,
    /// e-folding depth of the GCR dose with extra shielding, g/cm².
    pub gcr_atten_g_cm2: f64,
    /// Solar particle events per year at 1 au from a Sun-like star.
    pub spe_per_year_1au: f64,
    /// Dose of one large event behind the reference shielding at 1 au, mSv.
    pub spe_msv_1au: f64,
    /// A body with a dipole moment holds radiation belts when its
    /// magnetopause stands at least this many radii above its centre
    /// (MF0 stop-gap, magnetic fields design; MF7 replaces it).
    #[serde(default = "belt_min_standoff")]
    pub belt_min_standoff_radii: f64,
    /// Solar wind dynamic pressure at 1 au, Pa; it falls as the distance squared.
    #[serde(default = "wind_pressure")]
    pub wind_pressure_1au_pa: f64,
    /// Solar wind speed, m/s (slow wind near the ecliptic).
    #[serde(default = "wind_speed")]
    pub wind_speed_m_s: f64,
    /// With no moment known, bodies of at least this mass are taken to have
    /// belts (giants all have dynamos); a fallback until MF7.
    pub belt_min_mass_earth: f64,
    /// Belts reach out to this many radii, or the magnetopause if nearer.
    pub belt_radii: f64,
    /// Belt dose rate inside the belts, mSv/hour (Jupiter-like order).
    pub belt_msv_hour: f64,
    /// The equatorial surface field that `belt_msv_hour` belongs to, gauss (Jupiter's).
    #[serde(default = "belt_ref_field")]
    pub belt_ref_field_g: f64,
    /// A belt dose under this, mSv, is listed but adds no difficulty.
    #[serde(default = "belt_reason")]
    pub belt_reason_msv: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HazardSettings {
    /// A pass closer than this many radii of a body is a graze.
    pub graze_radii: f64,
    /// Closer than this many stellar radii is too close to the star.
    pub star_radii: f64,
    /// A torch course is flagged when the star's pull exceeds this fraction of the thrust.
    pub gravity_fraction: f64,
    /// Burns longer than this fraction of the trip lose efficiency (finite-burn losses).
    pub long_burn_fraction: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DifficultySettings {
    /// Points per reason.
    pub points: BTreeMap<String, f64>,
    /// Labels by lowest score, ascending.
    pub bands: Vec<(f64, String)>,
    /// Dose limit for one trip, mSv.
    pub dose_limit_msv: f64,
    pub long_trip_days: [f64; 2],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DriftSettings {
    /// How far ahead a drifting ship's encounters are looked for, years.
    pub horizon_years: f64,
    pub steps: u32,
    /// Encounters listed.
    pub encounters: u32,
    /// The rescue ship when none is given (a template id).
    pub rescue_ship: String,
}

impl NavSettings {
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("nav"))
            .ok_or("no pack provides nav settings")?;
        let s: NavSettings = serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("nav settings: {e}"))?;
        s.check()?;
        Ok(s)
    }

    pub fn check(&self) -> Result<(), String> {
        for k in self.difficulty.points.keys() {
            if !REASONS.contains(&k.as_str()) {
                return Err(format!("difficulty names unknown reason {k}"));
            }
        }
        for r in REASONS {
            if !self.difficulty.points.contains_key(*r) {
                return Err(format!("difficulty gives no points for {r}"));
            }
        }
        if self.departures == 0 || self.tofs < 2 || self.samples < 2 {
            return Err("departures, tofs and samples must be positive".into());
        }
        if !self.ships.contains_key(&self.drift.rescue_ship) {
            return Err(format!(
                "rescue ship {} is not a template",
                self.drift.rescue_ship
            ));
        }
        Ok(())
    }
}

/// Difficulty reasons the pack scores.
pub const REASONS: &[&str] = &[
    "fuel-tight",
    "fuel-close",
    "over-g",
    "dose",
    "dose-high",
    "heat",
    "graze",
    "star",
    "belts",
    "debris",
    "long-trip",
    "very-long-trip",
    "long-burns",
    "gravity-ignored",
];

// ------------------------------------------------------------------ inputs

/// A ship's capabilities (stock templates in the pack; the GM's own).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ship {
    #[serde(default)]
    pub name: String,
    /// Thrust acceleration, g. Torch courses need a sustained drive.
    pub accel_g: f64,
    /// Sustained: can hold one long burn (a torch, an ion drive); otherwise burns are short kicks.
    #[serde(default)]
    pub sustained: bool,
    /// Exhaust velocity, km/s (Isp × g0). Zero for a sail, which carries no reaction mass.
    pub exhaust_km_s: f64,
    /// Thrust that falls with sunlight (a sail, a solar-electric drive): `accel_g` is at 1 au from a star like the Sun,
    /// and NAV scales it by the starlight where the ship is (RK5).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub sunlit: bool,
    /// Mass with full tanks and without propellant, tonnes.
    pub wet_t: f64,
    pub dry_t: f64,
    /// Propellant now, tonnes (default: full).
    #[serde(default)]
    pub propellant_t: Option<f64>,
    /// Fraction of the Δv kept back.
    #[serde(default = "reserve")]
    pub reserve: f64,
    /// Crew limit, g, for hours or more.
    #[serde(default = "g_limit")]
    pub g_limit: f64,
    /// Areal shielding, g/cm².
    #[serde(default = "shield")]
    pub shield_g_cm2: f64,
    /// Most stellar flux the ship can shed, W/m².
    #[serde(default = "flux")]
    pub flux_limit_w_m2: f64,
    /// The ship's own faster-than-light drive, if it has one: which of the
    /// universe's rules it runs on, and its own numbers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ftl: Option<ftl::FtlDrive>,
    /// Fuels the engines burn ("hydrogen", "hydrogen-oxygen", "antimatter");
    /// a stop must give all of them (V8 part 3c).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fuels: Vec<String>,
    /// What the ship can refuel with ("scoop", "ice processor", "docking");
    /// none listed means any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refuel: Option<Vec<String>>,
    /// Heat shield, shape in air and landing gear (a ship at a world:
    /// `entry`). The renderer's ship designer writes them from the same
    /// numbers it draws.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shield: Option<entry::Shield>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aero: Option<entry::Aero>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub landing: Option<entry::LandingGear>,
    /// People aboard (0: an uncrewed probe; none given: crewed).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crew: Option<u32>,
    /// Cargo aboard, tonnes (inside `dry_t`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cargo_t: Option<f64>,
    /// Share of the propellant mass by fuel ("deuterium" 0.4, "helium-3" 0.6).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fuel_shares: Option<BTreeMap<String, f64>>,
    /// Most deceleration the hull bears, g (none given: not checked).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub structure_g: Option<f64>,
    /// Power sources, fitted engines and electric loads (RK9, `power`): the
    /// four-bus ledger. A ship with no `engines` keeps its typed
    /// `accel_g` and `exhaust_km_s`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub power: Vec<power::PowerSource>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub engines: Vec<power::EngineMount>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub loads: Vec<power::Load>,
    /// SN1: the sensors fitted, by kind (the stacked packs'
    /// `sensors.kinds`); what each sees and how far is the kernel's.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sensors: Vec<SensorMount>,
}

/// SN1: a sensor fitted to a ship: a kind from the stacked packs'
/// `sensors.kinds`, and how many.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SensorMount {
    pub kind: String,
    #[serde(default = "one_mount")]
    pub count: u32,
}

fn one_mount() -> u32 {
    1
}

impl SensorMount {
    /// Count one more of `kind` in a list.
    pub fn add(list: &mut Vec<SensorMount>, kind: &str) {
        match list.iter_mut().find(|m| m.kind == kind) {
            Some(m) => m.count += 1,
            None => list.push(SensorMount {
                kind: kind.into(),
                count: 1,
            }),
        }
    }
}

impl Ship {
    /// RK9 part 2: the ship as its fitted parts make it here and now. With
    /// `engines`, the four-bus ledger at `flux_w_m2` and `t_s` sets
    /// `accel_g` (thrust over the mass aboard) and `exhaust_km_s` (thrust
    /// weighted); with none, `None`, and the typed figures stand. Engine
    /// ids resolve against `defs` (the stacked packs' engines); an unknown
    /// one is named in the ledger's `why`.
    pub fn effective(
        &self,
        defs: &BTreeMap<String, power::EngineDef>,
        flux_w_m2: f64,
        t_s: i64,
    ) -> Option<(power::Ledger, Ship)> {
        if self.engines.is_empty() {
            return None;
        }
        let l = power::ledger(
            &self.power,
            &self.engines,
            &self.loads,
            defs,
            power::Conditions { flux_w_m2, t_s },
        );
        let (a, ve) = power::readings(&l, self.dry_t + self.propellant());
        let mut s = self.clone();
        s.accel_g = a;
        if ve > 0.0 {
            s.exhaust_km_s = ve;
        }
        Some((l, s))
    }
    /// Whether any power source follows the starlight where the ship is.
    pub fn sunlit_power(&self) -> bool {
        self.power
            .iter()
            .any(|p| matches!(p.law, power::Law::Sunlight { .. }))
    }
    /// Whether the ship has a refuelling capability.
    pub fn can(&self, capability: &str) -> bool {
        self.refuel
            .as_ref()
            .is_none_or(|r| r.iter().any(|c| c == capability))
    }
}
fn impulsive_burn_max() -> f64 {
    0.1
}
fn wind_speed() -> f64 {
    4.0e5
}
fn belt_reason() -> f64 {
    10.0
}
fn belt_ref_field() -> f64 {
    4.17
}
fn belt_min_standoff() -> f64 {
    2.0
}
fn wind_pressure() -> f64 {
    1.6e-9
}
fn reserve() -> f64 {
    0.1
}
fn g_limit() -> f64 {
    3.0
}
fn shield() -> f64 {
    20.0
}
fn flux() -> f64 {
    10_000.0
}

impl Ship {
    pub fn propellant(&self) -> f64 {
        self.propellant_t
            .unwrap_or(self.wet_t - self.dry_t)
            .clamp(0.0, (self.wet_t - self.dry_t).max(0.0))
    }
    /// Δv with the propellant aboard, m/s: the one rocket law, the block
    /// [`sums::STAGE_DV`] (relativistic, Tsiolkovsky's at chemical speeds).
    pub fn dv_m_s(&self) -> f64 {
        // A sail spends no reaction mass: its Δv is limited by time, not tanks.
        if self.is_sail() {
            return f64::INFINITY;
        }
        let m0 = self.dry_t + self.propellant();
        if self.dry_t <= 0.0 || m0 <= self.dry_t {
            return 0.0;
        }
        sums::stage_dv(self.exhaust_km_s * 1000.0, m0, self.dry_t)
    }
    pub fn usable_dv_m_s(&self) -> f64 {
        self.dv_m_s() * (1.0 - self.reserve.clamp(0.0, 1.0))
    }
    /// A sail: thrust from sunlight and no reaction mass.
    pub fn is_sail(&self) -> bool {
        self.sunlit && self.exhaust_km_s <= 0.0
    }
    /// Thrust acceleration where the starlight is `flux_sun` times the Sun's at 1 au, m/s².
    pub fn accel_at(&self, flux_sun: f64) -> f64 {
        if self.sunlit {
            self.accel_m_s2() * flux_sun.max(0.0)
        } else {
            self.accel_m_s2()
        }
    }
    /// Propellant a burn of `dv` uses, tonnes: the mass aboard times the
    /// burned share of the block [`sums::MASS_RATIO`] (the one rocket law
    /// backwards). A burn to light's speed or past it would spend it all.
    pub fn propellant_for(&self, dv: f64) -> f64 {
        if self.is_sail() {
            return 0.0;
        }
        let m0 = self.dry_t + self.propellant();
        let ve = self.exhaust_km_s * 1000.0;
        if ve <= 0.0 {
            return f64::INFINITY;
        }
        m0 * sums::mass_ratio(dv.max(0.0), ve).1
    }
    pub fn accel_m_s2(&self) -> f64 {
        self.accel_g * G0
    }
}

/// Half the span, days, over which a measured body's velocity is read
/// (the chart's own step, kernel `orbits.rs` `Measured::fit`).
const STATE_HALF_DAY: f64 = 0.5;

/// A body NAV can fly between.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct NavBody {
    pub address: String,
    pub name: String,
    pub mass_earth: f64,
    pub radius_m: f64,
    pub a_au: f64,
    pub e: f64,
    #[serde(default)]
    pub i_deg: f64,
    #[serde(default)]
    pub node_deg: f64,
    #[serde(default)]
    pub varpi_deg: f64,
    /// Mean longitude at the system's reference time.
    #[serde(default)]
    pub mean_longitude_deg: f64,
    /// Has a port (rescue can come from here).
    #[serde(default)]
    pub port: bool,
    /// Fuels its port stocks beyond the pack's common list ("antimatter").
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub stock: Vec<String>,
    /// What each way of refuelling would really give here (RF2), where its
    /// makeup has been read; none: judged by its mass and the snow line.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sources: Option<Vec<refuel::SourceAt>>,
    /// Magnetic dipole moment, A m², where it is known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub magnetic_moment_a_m2: Option<f64>,
    /// The body's radiation belts from the field model (MF7 `read_field`
    /// `belts`), when it has been read; otherwise the MF0 stand-in applies.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub belts: Option<BeltProfile>,
    /// The body's air, where it has one (a ship at a world: `entry`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub air: Option<entry::Air>,
    /// Sidereal day, s (negative: it turns backwards), where it is known:
    /// the synchronous orbit (TV20 `places_for`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub day_s: Option<f64>,
    /// The measured motion it follows, where it names one (RW17, `orbit.motion`):
    /// inside the model's span NAV places it where the chart does; outside it
    /// hands over to a two-body orbit from the span's edge, as the chart does.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub motion: Option<NavMotion>,
}

/// A body's motion model as NAV reads it: the built-in series' id and the
/// universe second of J2000.0 in its system (the model's dates are read by it).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct NavMotion {
    pub model: String,
    pub anchor_s: i64,
    /// When an orbit set by hand takes over (`orbit.by_hand`), universe
    /// seconds: from then on the body is on its own elements.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_s: Option<i64>,
}

/// Belt dose against distance and shielding, as the field model gives it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BeltProfile {
    pub inner_m: f64,
    pub outer_m: f64,
    /// Aluminium shields the doses are behind, g/cm², ascending.
    pub shields_g_cm2: Vec<f64>,
    /// Shells outward: distance from the centre, m, and dose, Sv an hour,
    /// behind each shield.
    pub shells: Vec<(f64, Vec<f64>)>,
    /// Where the numbers came from (shown with the hazard).
    #[serde(default)]
    pub source: String,
}

impl BeltProfile {
    /// Dose rate, Sv an hour, at distance `r_m` behind `shield_g_cm2`:
    /// log-linear between shells in distance, log-log between shields; zero
    /// outside the belts; the thickest shield's value beyond it (no
    /// extrapolation past the model's data).
    pub fn rate_sv_h(&self, r_m: f64, shield_g_cm2: f64) -> f64 {
        use sse_core::math as m;
        if self.shells.is_empty() || r_m < self.inner_m || r_m > self.outer_m {
            return 0.0;
        }
        let by_shield = |d: &[f64]| -> f64 {
            let s = &self.shields_g_cm2;
            if d.is_empty() || s.is_empty() {
                return 0.0;
            }
            let x = shield_g_cm2.max(s[0]);
            if x >= s[s.len() - 1] {
                return d[d.len().min(s.len()) - 1];
            }
            let i = s.iter().position(|&v| v > x).unwrap_or(s.len() - 1).max(1);
            let (a, b) = (d[i - 1].max(1e-300), d[i].max(1e-300));
            let f = (m::ln(x) - m::ln(s[i - 1])) / (m::ln(s[i]) - m::ln(s[i - 1]));
            m::exp(m::ln(a) + f * (m::ln(b) - m::ln(a)))
        };
        let sh = &self.shells;
        if r_m <= sh[0].0 {
            return by_shield(&sh[0].1);
        }
        if r_m >= sh[sh.len() - 1].0 {
            return by_shield(&sh[sh.len() - 1].1);
        }
        let i = sh
            .iter()
            .position(|s| s.0 > r_m)
            .unwrap_or(sh.len() - 1)
            .max(1);
        let (a, b) = (
            by_shield(&sh[i - 1].1).max(1e-300),
            by_shield(&sh[i].1).max(1e-300),
        );
        let f = (m::ln(r_m) - m::ln(sh[i - 1].0)) / (m::ln(sh[i].0) - m::ln(sh[i - 1].0));
        m::exp(m::ln(a) + f * (m::ln(b) - m::ln(a)))
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Belt {
    pub name: String,
    pub a_in_au: f64,
    pub a_out_au: f64,
}

/// A moon at a date, from its planet's centre.
#[derive(Clone, PartialEq, Debug)]
pub struct MoonState {
    /// The body of the system it goes round (a moon's own moon: the planet they both go round).
    pub planet: String,
    pub r_m: V3,
    pub v_m_s: V3,
    pub mu: f64,
}

/// A system's moons, as whoever knows the record places them: the kernel, by the sums the chart draws them from.
pub trait Moons: std::fmt::Debug {
    /// The moon a log means by `name`: its own address, one written for another copy of the system, or its name.
    fn find(&self, name: &str) -> Option<String>;
    fn at(&self, address: &str, t: sse_core::time::Instant) -> Option<MoonState>;
    fn name(&self, address: &str) -> Option<String>;
    /// The body of the system it goes round, whatever it goes round on the way.
    fn round(&self, address: &str) -> Option<String>;
}

/// The moons a system carries for the craft at them.
#[derive(Clone, Debug)]
pub struct MoonsKnown(pub std::rc::Rc<dyn Moons>);

impl PartialEq for MoonsKnown {
    fn eq(&self, o: &Self) -> bool {
        std::rc::Rc::ptr_eq(&self.0, &o.0)
    }
}

/// The system as NAV reads it, at a reference time `t0_s` (universe seconds).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct NavSystem {
    pub name: String,
    /// The star's own name ("Sun"), where the system's name is another ("Sol"): what a card says a craft circles.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub star_name: Option<String>,
    pub star_mass_msun: f64,
    pub star_luminosity_lsun: f64,
    #[serde(default = "one")]
    pub star_radius_rsun: f64,
    pub t0_s: f64,
    pub bodies: Vec<NavBody>,
    #[serde(default)]
    pub belts: Vec<Belt>,
    /// Structures a ship can hold to (MG1), with where each dock is.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub structures: Vec<docks::Structure>,
    /// Names by address of what is not among `bodies`, only for words: the campaign's own systems, for a craft between
    /// the stars, and this one's worlds with no orbit to fly to.
    #[serde(skip)]
    pub system_names: std::collections::BTreeMap<String, String>,
    /// Its moons, to place and name a craft that is at one. They are not among `bodies`, so a trip between planets is
    /// planned the same with them or without.
    #[serde(skip)]
    pub moons: Option<MoonsKnown>,
    /// The same moons as places to go (RM1): their size, mass and sources.
    #[serde(skip)]
    pub near: Vec<moons::NavMoon>,
}
fn one() -> f64 {
    1.0
}

impl NavSystem {
    pub fn mu(&self) -> f64 {
        G * self.star_mass_msun * M_SUN_KG
    }
    pub fn star_radius_m(&self) -> f64 {
        self.star_radius_rsun * R_SUN
    }
    pub fn luminosity_w(&self) -> f64 {
        self.star_luminosity_lsun * L_SUN
    }
    /// The star's light `r_m` from it, W/m², through the light door (LD1):
    /// every ship reading starlight (power, hull heat, a drifting orbit's
    /// periapsis) asks here, so what the door learns they all see.
    pub fn starlight_w_m2(&self, r_m: f64) -> f64 {
        sse_light_door::Door::open().whole_w_m2(
            &[sse_light_door::Source::new(self.luminosity_w(), r_m)],
            &sse_light_door::inverse_square,
        )
    }
    /// A world that goes round the star.
    pub fn held(&self, address: &str) -> Option<&NavBody> {
        self.bodies
            .iter()
            .find(|b| b.address == address || b.name.eq_ignore_ascii_case(address))
    }
    /// Anywhere a trip may go: a world that goes round the star, or one's moon.
    pub fn body(&self, address: &str) -> Option<&NavBody> {
        self.held(address).or_else(|| self.near_body(address))
    }
    /// A moon at a date: its planet's place and its own round it.
    fn moon_then(&self, x: &moons::NavMoon, t: sse_core::time::Instant) -> Option<(V3, V3)> {
        let (rp, vp) = self.at_date(self.held(&x.planet)?, t);
        let (r, v) = self.round_planet(x, t)?;
        Some((kepler::add(rp, r), kepler::add(vp, v)))
    }
    /// A body's position and velocity from the star's centre at universe
    /// time `t_s`. The two-body motion counts both masses (barycentre
    /// always), as the kernel's `orbits_at` does, so the chart and NAV put a
    /// world in the same place.
    pub fn at(&self, b: &NavBody, t_s: f64) -> (V3, V3) {
        if let Some(x) = self.as_moon(b) {
            // Its planet by the sum above; the moon itself by the whole second, where the chart draws it.
            let whole = sse_core::time::Instant::from_seconds_f64(sse_core::math::round(t_s)).ok();
            if let (Some(p), Some((r, v))) = (
                self.held(&x.planet),
                whole.and_then(|t| self.round_planet(x, t)),
            ) {
                let (rp, vp) = self.at(p, t_s);
                return (kepler::add(rp, r), kepler::add(vp, v));
            }
        }
        let el = Elements {
            a_m: b.a_au * AU,
            e: b.e,
            i_deg: b.i_deg,
            node_deg: b.node_deg,
            varpi_deg: b.varpi_deg,
            mean_longitude_deg: b.mean_longitude_deg,
        };
        kepler::state(&el, self.mu() + b.mu(), t_s - self.t0_s)
    }
    /// As `at`, at a whole-second date (TP1): the span from the elements'
    /// date is taken in integers and the angle formed exactly, so the body
    /// moves every second at any age. `t0_s` itself is read as the exact
    /// value of its double.
    pub fn at_date(&self, b: &NavBody, t: sse_core::time::Instant) -> (V3, V3) {
        if let Some(rv) = self.as_moon(b).and_then(|x| self.moon_then(x, t)) {
            return rv;
        }
        if let Some(rv) = self.measured_at(b, t) {
            return rv;
        }
        let el = Elements {
            a_m: b.a_au * AU,
            e: b.e,
            i_deg: b.i_deg,
            node_deg: b.node_deg,
            varpi_deg: b.varpi_deg,
            mean_longitude_deg: b.mean_longitude_deg,
        };
        let epoch = sse_core::time::Instant::from_seconds_f64(self.t0_s)
            .unwrap_or(sse_core::time::Instant::ORIGIN);
        kepler::state_at(&el, self.mu() + b.mu(), t, epoch)
    }

    /// Where a body on a motion model is at `t`, as the chart places it
    /// (kernel `orbits.rs` `Measured`): the series inside its span, a two-body
    /// orbit from the span's edge outside it. None for a body with no model,
    /// or one the built-in table does not hold (it keeps its elements).
    fn measured_at(&self, b: &NavBody, t: sse_core::time::Instant) -> Option<(V3, V3)> {
        let mo = b.motion.as_ref()?;
        if mo
            .until_s
            .is_some_and(|u| t >= sse_core::time::Instant::seconds(u))
        {
            return None;
        }
        let series = sse_time::series::model(&mo.model)?;
        let jd = sse_time::series::jd_since_j2000(
            t.since(sse_core::time::Instant::seconds(mo.anchor_s)),
        );
        if series.covers(jd) {
            return Some(series.state_m(jd, STATE_HALF_DAY));
        }
        let edge = series.clamp(jd);
        let (r, v) = series.state_m(edge, STATE_HALF_DAY);
        Some(kepler::propagate(
            r,
            v,
            self.mu() + b.mu(),
            sse_time::series::seconds_since_j2000(jd) - sse_time::series::seconds_since_j2000(edge),
        ))
    }
}

impl NavBody {
    pub fn mu(&self) -> f64 {
        G * self.mass_earth * M_EARTH_KG
    }
    /// Hill radius around the star, m.
    /// BE6h: block `sse.orbit.hill_radius` (Hamilton and Burns, at
    /// periapsis); none (zero) where it refuses.
    pub fn hill_m(&self, star_msun: f64) -> f64 {
        sse_physics::run(
            "sse.orbit.hill_radius",
            &[
                self.a_au * AU,
                self.e,
                self.mass_earth * M_EARTH_KG,
                star_msun * M_SUN_KG,
            ],
        )
        .map(|v| v[0])
        .unwrap_or(0.0)
    }
}

/// Where a course starts or ends.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Endpoint {
    /// A body by address or name; the ship sits in its parking orbit.
    Body(String),
    /// A state around the star (a drifting ship, a point in space).
    State { r_m: V3, v_m_s: V3 },
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum Prefer {
    Fastest,
    SaveFuel,
    #[default]
    Balanced,
}

/// One NAV question.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RouteRequest {
    pub ship: Ship,
    pub from: Endpoint,
    /// Absent: the ship is drifting and asks for ways out.
    #[serde(default)]
    pub to: Option<Endpoint>,
    /// Earliest departure, universe seconds (default the system's t0).
    #[serde(default)]
    pub depart_s: Option<f64>,
    #[serde(default = "window")]
    pub window_days: f64,
    #[serde(default)]
    pub prefer: Prefer,
    /// A ship to come to the rescue (drift); the pack's rescue template otherwise.
    #[serde(default)]
    pub rescue: Option<Ship>,
    /// Also search slingshots past a third world (TV16; the flight computer asks for them).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub flybys: bool,
}
fn window() -> f64 {
    365.0
}

// ------------------------------------------------------------------ outputs

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Burn {
    /// Seconds after departure.
    pub at_s: f64,
    pub dv_m_s: f64,
    pub duration_s: f64,
    pub what: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Hazard {
    pub kind: String,
    pub text: String,
    /// Seconds after departure, where it matters.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at_s: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Difficulty {
    pub score: f64,
    pub label: String,
    pub reasons: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Course {
    pub id: String,
    /// hohmann, lambert or torch.
    pub kind: String,
    pub label: String,
    pub depart_s: f64,
    pub arrive_s: f64,
    pub days: f64,
    pub dv_m_s: f64,
    pub propellant_t: f64,
    /// Fraction of the propellant left on arrival.
    pub reserve_left: f64,
    pub peak_g: f64,
    pub burns: Vec<Burn>,
    pub dose_msv: f64,
    /// Chance of a large solar particle event during the trip.
    pub spe_chance: f64,
    pub peak_flux_w_m2: f64,
    pub closest_star_au: f64,
    /// One-way light delay to the origin at arrival, and the longest on the way, s.
    pub delay_home_s: f64,
    pub delay_max_s: f64,
    pub hazards: Vec<Hazard>,
    pub difficulty: Difficulty,
    pub why: Vec<String>,
    /// Course positions around the star at the samples, m (for drawing).
    pub track: Vec<V3>,
    /// Speed over escape at the destination before the arrival burn, m/s: what an
    /// aerocapture would shed instead (0 for a torch flight braked by its drive).
    #[serde(default)]
    pub arrive_v_inf_m_s: f64,
    /// A slingshot's pass of a third world (TV16), on `flyby` courses.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<courses::Via>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Refused {
    pub kind: String,
    pub why: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RoutePlan {
    pub version: String,
    pub system: String,
    pub from: String,
    pub to: String,
    pub prefer: Prefer,
    pub ship: Ship,
    pub dv_budget_m_s: f64,
    pub usable_dv_m_s: f64,
    /// Candidates, best first by the preference.
    pub candidates: Vec<Course>,
    /// The candidate to recommend (an index into candidates).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recommended: Option<usize>,
    pub refused: Vec<Refused>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drift: Option<drift::DriftReport>,
    pub model: Vec<String>,
}

pub const MODEL_NOTES: &[&str] = &[
    "two-body conics around the star; planets pull only at the ends (escape and capture burns from a parking orbit)",
    "coasting courses are single-revolution Lambert arcs found on a grid of departure and flight times",
    "torch courses fly a straight line with a turnover, the star's pull checked against the thrust",
    "radiation: cosmic rays by days and shielding, solar storms by time spent close to the star; rough",
];

/// Answer one NAV question.
pub fn plan(s: &NavSettings, sys: &NavSystem, req: &RouteRequest) -> Result<RoutePlan, String> {
    let t0 = req.depart_s.unwrap_or(sys.t0_s);
    let name = |e: &Endpoint| -> Result<String, String> {
        match e {
            Endpoint::Body(a) => sys
                .body(a)
                .map(|b| b.address.clone())
                .ok_or_else(|| format!("{a} is not a body NAV knows in {}", sys.name)),
            Endpoint::State { .. } => Ok("state".into()),
        }
    };
    let from = name(&req.from)?;
    let mut out = RoutePlan {
        version: NAV_VERSION.into(),
        system: sys.name.clone(),
        from,
        to: String::new(),
        prefer: req.prefer,
        ship: req.ship.clone(),
        dv_budget_m_s: req.ship.dv_m_s(),
        usable_dv_m_s: req.ship.usable_dv_m_s(),
        candidates: vec![],
        recommended: None,
        refused: vec![],
        drift: None,
        model: MODEL_NOTES.iter().map(|x| x.to_string()).collect(),
    };
    match &req.to {
        None => {
            let (r, v) = match &req.from {
                Endpoint::State { r_m, v_m_s } => (*r_m, *v_m_s),
                Endpoint::Body(_) => {
                    return Err("ways out need the drifting ship's state {r_m, v_m_s}".into())
                }
            };
            out.to = "ways out".into();
            out.drift = Some(drift::ways_out(
                s,
                sys,
                &req.ship,
                req.rescue.as_ref(),
                r,
                v,
                t0,
            )?);
        }
        Some(to) => {
            out.to = name(to)?;
            if out.to == out.from && out.from != "state" {
                return Err("origin and destination are the same body".into());
            }
            let (cands, mut refused) = courses::candidates(s, sys, req, t0, to)?;
            let usable = req.ship.usable_dv_m_s();
            let (ok, over): (Vec<Course>, Vec<Course>) =
                cands.into_iter().partition(|c| c.dv_m_s <= usable);
            refused.extend(over.into_iter().map(|c| Refused {
                kind: c.id,
                why: format!(
                    "needs {:.2} km/s; the ship has {:.2} km/s usable",
                    c.dv_m_s / 1000.0,
                    usable / 1000.0
                ),
            }));
            out.refused = refused;
            out.candidates = order(ok, req.prefer);
            out.recommended = (!out.candidates.is_empty()).then_some(0);
        }
    }
    Ok(out)
}

/// Best first by the preference; ties by id.
fn order(mut c: Vec<Course>, p: Prefer) -> Vec<Course> {
    let key = |x: &Course| -> f64 {
        match p {
            Prefer::Fastest => x.days,
            Prefer::SaveFuel => x.dv_m_s,
            Prefer::Balanced => x.days * x.dv_m_s,
        }
    };
    c.order_by(|a, b| {
        let fa = a.difficulty.label == "impossible";
        let fb = b.difficulty.label == "impossible";
        fa.cmp(&fb)
            .then(key(a).total_cmp(&key(b)))
            .then(a.id.cmp(&b.id))
    });
    c
}

#[cfg(test)]
mod ascent_tests;
#[cfg(test)]
mod balloon_tests;
#[cfg(test)]
mod blast_tests;
#[cfg(test)]
mod burns_tests;
#[cfg(test)]
mod descent_tests;
#[cfg(test)]
mod dive_tests;
#[cfg(test)]
mod entry_tests;
#[cfg(test)]
mod fleet_tests;
#[cfg(test)]
mod flightlog_tests;
#[cfg(test)]
mod float_tests;
#[cfg(test)]
mod ftl_tests;
#[cfg(test)]
mod hang_tests;
#[cfg(test)]
mod hop_tests;
#[cfg(test)]
mod links_tests;
#[cfg(test)]
mod mission_tests;
#[cfg(test)]
mod moons_tests;
#[cfg(test)]
mod part_tests;
#[cfg(test)]
mod power_tests;
#[cfg(test)]
mod ride_tests;
#[cfg(test)]
mod settled_tests;
#[cfg(test)]
mod spiral_tests;
#[cfg(test)]
mod star_burns_tests;
#[cfg(test)]
mod tests;

/// SD4 (nav): nav settings through the settings door (key `nav`, floor base-nav).
impl sse_physics::Settings for NavSettings {
    const KEY: &'static str = "nav";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        NavSettings::from_packs(stack)
    }
}

/// The nav settings in force (the settings door): the stack's `nav` block,
/// base-nav's where it carries none; the built-in settings outside a call.
pub fn settings() -> std::sync::Arc<NavSettings> {
    sse_physics::read::<NavSettings>()
}
