//! S5: the descent scene's physics. A vehicle comes down from an entry
//! interface (or from orbit on an airless world): ballistic entry with
//! stagnation-point heating, a parachute where the air allows, and a powered
//! final descent where it must. The answer says whether parachutes work in
//! this air or engines must do it all, and gives a timed sequence of events.
//!
//! Planar equations of motion over a spherical world, integrated by
//! RK4 at a fixed step (deterministic). Heating: Sutton and Graves 1971,
//! q = k √(ρ / r_n) v³ (NASA TR R-376, https://ntrs.nasa.gov/citations/19720003329).
//! Drag: D = ½ ρ v² C_d A. Terminal speed under a canopy √(2 m g / (ρ C_d A)).

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;

use crate::G0;

/// Guidance time constant for the powered descent, s.
const GUIDE_TAU_S: f64 = 2.0;
/// How quickly a craft that steers by rolling flattens its path, s.
const LEVEL_TAU_S: f64 = 8.0;
/// Share of the spare thrust (thrust less weight) the braking profile plans
/// to use, keeping the rest for steering and errors.
const BRAKE_SHARE: f64 = 0.8;
/// The same for a last blast, which is short, so there is less to go wrong in.
const BLAST_SHARE: f64 = 0.95;
/// How many steps one is cut into while a last blast is flown.
const BLAST_STEPS: f64 = 10.0;
/// Guidance time constant in a last blast, s: a quarter of its usual length.
const BLAST_TAU_S: f64 = 0.5;
/// How near the height it is let go at counts as there, m.
const LET_GO_NEAR_M: f64 = 0.5;
/// How fast it is still falling there, m/s.
const LET_GO_M_S: f64 = 1.0;
/// How many steps one is cut into while rockets that fire in the last metre are flown.
const FINE_STEPS: f64 = 100.0;

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Parachute {
    pub area_m2: f64,
    pub cd: f64,
    /// Deploy only below this Mach number and dynamic pressure.
    pub max_mach: f64,
    pub max_q_pa: f64,
    /// Fill time: the canopy's drag area grows as (t / fill)² until it is full
    /// (Knacke 1992, Parachute Recovery Systems Design Manual, ch. 5).
    #[serde(default = "fill_s")]
    pub fill_s: f64,
    /// How far from straight up the craft hangs under it, so that an edge and not a flat face meets a liquid, degrees.
    #[serde(default, skip_serializing_if = "level_hung")]
    pub hangs_deg: f64,
    /// Not above this height over the ground, m. Absent: as soon as the air allows.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opens_below_m: Option<f64>,
}

fn level_hung(v: &f64) -> bool {
    *v == 0.0
}

fn fill_s() -> f64 {
    4.0
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Engine {
    pub thrust_n: f64,
    pub isp_s: f64,
    pub propellant_kg: f64,
    /// Thrust and specific impulse in vacuum, where they differ from those in
    /// the air it lands in: what a climb back to orbit reads.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vacuum_thrust_n: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vacuum_isp_s: Option<f64>,
    /// Blades that push on the air it lands in (LA7): they burn nothing, and do nothing high up. Off: a rocket.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub on_air: bool,
    /// The most it may push for a moment, as a share of its full thrust, and for how long, s (LA8).
    /// Absent: the pack's `last_blast`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub over_push: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub over_s: Option<f64>,
}

/// A late, hard last burn (LA8): what an engine that does not say may do for a moment.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct LastBlast {
    /// The most it pushes, as a share of its full thrust, and the longest it may push past full, s.
    pub push: f64,
    pub s: f64,
    /// How long it takes over the last of the way after it, s.
    pub settle_s: f64,
}

/// Solid rockets fired once, just over the ground, as a Soyuz's are (LA7).
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Brakes {
    /// All of them together, N, and how long they push, s.
    pub thrust_n: f64,
    pub burn_s: f64,
    /// The height over the ground they fire at, m.
    pub fires_m: f64,
}

/// A lander (stock templates in the pack).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Lander {
    #[serde(default)]
    pub name: String,
    pub mass_kg: f64,
    pub area_m2: f64,
    pub cd: f64,
    pub nose_radius_m: f64,
    #[serde(default)]
    pub chute: Option<Parachute>,
    /// A small one that opens first and is let go as the main one opens. Absent: the main one opens alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drogue: Option<Parachute>,
    #[serde(default)]
    pub engine: Option<Engine>,
    /// Heat shield limit, W/cm² at the stagnation point.
    #[serde(default = "heat")]
    pub heat_limit_w_cm2: f64,
    #[serde(default = "g_limit")]
    pub g_limit: f64,
    /// Fastest safe touchdown, m/s.
    #[serde(default = "touch")]
    pub touchdown_m_s: f64,
    /// Lift-to-drag ratio of the entry body, flown at a fixed bank angle
    /// (MSL flew about 0.24, Apollo about 0.3; a sphere 0).
    #[serde(default)]
    pub lift_to_drag: f64,
    /// Bank angle, degrees (0 is full lift up).
    #[serde(default)]
    pub bank_deg: f64,
    /// It steers by rolling (Apollo, the Shuttle, MSL and Starship do): its
    /// lift is turned up, aside or down to fly level where the air first
    /// bears it, in place of the fixed `bank_deg`, and its engines wait for
    /// the height its stop really needs, down its own slope. Off: a fixed bank.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub steered: bool,
    /// Mass dropped when the engines light under a parachute or after
    /// entry: heat shield and back shell.
    #[serde(default)]
    pub jettison_kg: f64,
    /// Its engines stop it at this height over the ground and let it go, and
    /// it falls the rest. Absent: they set it down.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub let_go_m: Option<f64>,
    /// What slows it at the last takes over at least this high over the ground, m. Absent: as late as is safe.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lights_m: Option<f64>,
    /// It falls for longer and stops in one late, hard burn, its engines pushed past full for a moment (LA8).
    /// Off: it slows evenly all the way down.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub last_blast: bool,
    /// Rockets that fire in the last metre. Absent: none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brakes: Option<Brakes>,
    /// It meets the air and stands on the ground belly down, its nose ahead,
    /// in place of base first on its tail: how it is drawn.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub belly_down: bool,
    /// It falls belly first; its engines light and swing it onto its tail, as
    /// Starship's do. Absent: it keeps one face to the wind all the way.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub flip: Option<Flip>,
    /// Engines of its own it changes over to for the last stretch, high up
    /// its sides, so the ground below is not blasted. Absent: it lands on the
    /// engines at its tail. The descent sums do not read it yet: they fly the
    /// main engines all the way down. The mark they leave does (`HighEngines::burning`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sets_down_on: Option<HighEngines>,
    /// Wings to glide in on and wheels to roll out on (LA3): a runway landing. Absent: it does not glide.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wings: Option<crate::glide::Wings>,
}
/// A ring of landing engines standing out round a craft, all pushing it up.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HighEngines {
    /// The height it changes over at, m.
    pub from_m: f64,
    pub n: u32,
    /// Each one's push, N.
    pub thrust_n: f64,
    /// Their mouths' height over its feet, and how far out they stand from its
    /// middle line, m.
    pub up_m: f64,
    pub out_m: f64,
    /// Each mouth's radius, m.
    pub mouth_m: f64,
}
impl HighEngines {
    /// The last of the way down as these engines fly it: below the height
    /// they take over at they push as the flight does, but no harder than
    /// they can (LB1; the flight itself is still the main engines').
    pub fn burning(&self, closing: &[crate::blast::Moment]) -> Vec<crate::blast::Moment> {
        let most = f64::from(self.n) * self.thrust_n;
        closing
            .iter()
            .filter(|c| c.height_m < self.from_m)
            .map(|c| crate::blast::Moment {
                thrust_n: c.thrust_n.min(most),
                ..*c
            })
            .collect()
    }
}
/// The turn from belly to tail, and what the air has to push on after it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Flip {
    /// How long the turn takes, s, from the moment its engines light.
    pub s: f64,
    pub area_m2: f64,
    pub cd: f64,
}
fn heat() -> f64 {
    500.0
}
fn g_limit() -> f64 {
    15.0
}
fn touch() -> f64 {
    10.0
}

/// The world's air and gravity as the descent reads them.
pub struct World<'a> {
    pub name: String,
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// Ground height at the site above the reference radius, m.
    pub ground_m: f64,
    /// Density (kg/m³) and speed of sound (m/s) at height above the reference radius.
    pub air: &'a dyn Fn(f64) -> (f64, f64),
    /// Sutton–Graves constant for this gas, kg^½ m⁻¹.
    pub sutton_graves_k: f64,
    pub surface_wind_m_s: f64,
    /// How fast the ground goes round along the way in, at the reference radius, m/s: its air goes with it (LA9).
    /// Zero: still air, or an entry whose speed is already the one through the air.
    pub spin_m_s: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct EntryState {
    /// Above the reference radius, m.
    pub altitude_m: f64,
    /// Seen from the stars.
    pub speed_m_s: f64,
    /// Below the horizon is negative.
    pub flight_path_deg: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DescentSettings {
    pub step_s: f64,
    pub max_steps: u32,
    /// Ignite when the stopping distance at full thrust, times this margin, reaches the ground.
    pub burn_margin: f64,
    /// A last hard burn, for a craft that chooses one.
    pub last_blast: LastBlast,
    /// Telemetry lines every this many seconds (and at every event).
    pub telemetry_s: f64,
    /// Entry interface height for air thinner than this many kg/m³ is the top of the air.
    pub top_density: f64,
}

/// Pack settings for descents (`nav.descent`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DescentPack {
    #[serde(flatten)]
    pub run: DescentSettings,
    /// Sutton–Graves k by gas name, kg^½ m⁻¹ (default for unknown gases).
    pub sutton_graves: std::collections::BTreeMap<String, f64>,
    pub sutton_graves_default: f64,
    /// Site hazards.
    pub slope_limit_deg: f64,
    pub roughness_limit_m: f64,
    /// The steepest ground a craft may roll out over on its wheels, degrees.
    pub roll_slope_limit_deg: f64,
    /// Site radius looked at, m.
    pub site_radius_m: f64,
    /// Default flight-path angle at the top of the air, degrees (a deorbit
    /// burn from a low orbit gives about −1 to −3).
    pub entry_fpa_deg: f64,
    /// How rough air rocks a craft.
    pub ride: RideSettings,
    /// How a line let down into the air hangs and shakes the ship (HL1).
    pub hang: crate::hang::HangSettings,
    pub landers: std::collections::BTreeMap<String, Lander>,
}

/// One landing hazard. Every hazard block (the site, the descent, and later
/// weather, quakes and stellar flares) adds entries of this one shape, so the
/// list grows without changing its readers.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Hazard {
    /// slope, roughness, liquid, heating, deceleration, touchdown, ...
    pub kind: String,
    /// ok, caution or danger.
    pub level: String,
    /// The block that raised it: site, descent, ...
    pub source: String,
    pub why: String,
}

/// Level for a value against a limit: danger over it, caution over 75% of it.
pub fn level(value: f64, limit: f64) -> &'static str {
    if value > limit {
        "danger"
    } else if value > 0.75 * limit {
        "caution"
    } else {
        "ok"
    }
}

/// A deck to come down on in place of the bare ground (GC2): a built thing's
/// flat top, as its part states it. The screen reads it from the design that
/// stands there; the verdict on it is worked out here.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Deck {
    pub name: String,
    /// The heaviest craft it is built for, kg, weighed at one standard gravity
    /// (its maker's figure, with the allowance for a hard set-down in it).
    pub rated_kg: f64,
    /// From its middle to its nearest edge, m.
    pub radius_m: f64,
    /// A runway: how long it is, m; `radius_m` is then half its width. What rolls to a stop has this much to do it in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub length_m: Option<f64>,
    /// Its top above the ground it stands on, m.
    #[serde(default)]
    pub height_m: f64,
    /// It takes hold of what comes down (a tower's arms): the craft needs nothing of its own to stand on.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub catches: bool,
    /// It floats (a barge): what holds it up. Its `height_m` is then above that hull's own line, and what the liquid
    /// here and the waves do to it is worked out (FL5).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub afloat: Option<DeckAfloat>,
}

/// What a floating deck lies on, and the waves going by.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DeckAfloat {
    pub hull: crate::float::Hull,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub waves: Vec<crate::float::Passing>,
}

impl Deck {
    pub fn check(&self) -> Result<(), String> {
        let ok = |v: f64| v.is_finite() && v > 0.0;
        if !ok(self.rated_kg) || !ok(self.radius_m) {
            return Err("deck: rated_kg and radius_m are above zero".into());
        }
        if self
            .length_m
            .is_some_and(|v| !(ok(v) && v >= 2.0 * self.radius_m))
        {
            return Err("deck: length_m is the long way, no less than twice radius_m".into());
        }
        if !(self.height_m.is_finite() && (0.0..=1.0e3).contains(&self.height_m)) {
            return Err("deck: height_m is 0 to 1000".into());
        }
        Ok(())
    }

    /// The deck's hazards for a craft of this mass on a world of this gravity.
    pub fn hazards(&self, mass_kg: f64, gravity_m_s2: f64) -> Vec<Hazard> {
        let h = |kind: &str, lv: &str, why: String| Hazard {
            kind: kind.into(),
            level: lv.into(),
            source: "deck".into(),
            why,
        };
        // plumbing: the craft's weight here, said as a mass at one standard gravity, the unit the deck is rated in.
        let weighs = mass_kg * gravity_m_s2 / crate::G0;
        vec![
            h("slope", "ok", format!("the deck of {} is level", self.name)),
            h(
                "strength",
                level(weighs, self.rated_kg),
                format!(
                    "the craft weighs {:.1} t (at one Earth gravity) here, the deck takes {:.0} t",
                    weighs / 1000.0,
                    self.rated_kg / 1000.0
                ),
            ),
        ]
    }
}

/// The descent's own hazards.
pub fn hazards(v: &Lander, o: &DescentOutcome) -> Vec<Hazard> {
    let h = |kind: &str, value: f64, limit: f64, why: String| Hazard {
        kind: kind.into(),
        level: level(value, limit).into(),
        source: "descent".into(),
        why,
    };
    let mut all = vec![
        h(
            "heating",
            o.peak_heat_w_cm2,
            v.heat_limit_w_cm2,
            format!(
                "peak heating {:.0} W/cm² against the shield's {:.0}",
                o.peak_heat_w_cm2, v.heat_limit_w_cm2
            ),
        ),
        h(
            "deceleration",
            o.peak_g,
            v.g_limit,
            format!(
                "peak {:.1} g against a limit of {:.0} g",
                o.peak_g, v.g_limit
            ),
        ),
        h(
            "touchdown",
            o.touchdown_m_s,
            v.touchdown_m_s,
            if o.result == "still-descending" {
                format!(
                    "it never comes down: still going at {:.0} m/s",
                    o.touchdown_m_s
                )
            } else {
                format!(
                    "touchdown at {:.1} m/s, safe up to {:.0}",
                    o.touchdown_m_s, v.touchdown_m_s
                )
            },
        ),
    ];
    if let Some(r) = &o.roll {
        all.push(h(
            "rolling",
            r.speed_m_s,
            r.wheels_speed_m_s,
            format!(
                "touches at {:.0} m/s over the ground, its wheels take {:.0}",
                r.speed_m_s, r.wheels_speed_m_s
            ),
        ));
    }
    all
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DescentEvent {
    pub t_s: f64,
    pub kind: String,
    pub text: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Telemetry {
    pub t_s: f64,
    pub altitude_m: f64,
    pub speed_m_s: f64,
    pub vertical_m_s: f64,
    pub downrange_km: f64,
    pub decel_g: f64,
    pub heat_w_cm2: f64,
    pub phase: String,
    pub thrust: f64,
    /// How far a winged craft's nose is above the wind it meets.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nose_up_deg: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DescentOutcome {
    /// landed, hard-landing, crash, burned-up, out-of-fuel.
    pub result: String,
    pub touchdown_m_s: f64,
    pub duration_s: f64,
    pub peak_g: f64,
    pub peak_heat_w_cm2: f64,
    pub heat_load_j_cm2: f64,
    pub propellant_used_kg: f64,
    pub downrange_km: f64,
    /// Parachute alone at the ground: the terminal speed, m/s (None without air or chute).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chute_terminal_m_s: Option<f64>,
    /// chute, engines, chute-and-engines, aerobrake-only.
    pub method: String,
    pub needs_engines: bool,
    pub why: Vec<String>,
    /// It came down on wings and wheels: `touchdown_m_s` is then how fast it sank.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roll: Option<crate::glide::Roll>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Descent {
    pub outcome: DescentOutcome,
    pub events: Vec<DescentEvent>,
    pub telemetry: Vec<Telemetry>,
    /// The last [`CLOSING_M`] of the way down, step by step, for what the jet
    /// does to the ground (LB1); never sent.
    #[serde(skip)]
    pub closing: Vec<crate::blast::Moment>,
}

/// Height above the ground from which a descent's steps are kept, m.
const CLOSING_M: f64 = 300.0;

/// How a craft answers rough air (`nav.descent.ride`; fudge register, FL-ride).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RideSettings {
    /// Speed of the gusts where the weather's turbulence is 1, m/s.
    pub gust_full_m_s: f64,
    /// Size of the swirls, m.
    pub eddy_m: f64,
    /// The air's turning push back to the line of flight, per radian.
    pub righting_slope: f64,
    /// The sideways push of a gust, per radian.
    pub lift_slope: f64,
    /// The wake's own shaking, as a share of the air's push.
    pub wake_shake: f64,
    /// How long the wake keeps its pattern, in craft lengths.
    pub wake_length: f64,
    /// How quickly its own steering turns it back, rad/s.
    pub steering_rad_s: f64,
    /// How quickly a swing dies away: 1 is with no swing back.
    pub damping: f64,
}

/// Rough air between two heights above the site, as the weather's column gives it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RoughAir {
    pub from_m: f64,
    pub to_m: f64,
    /// 0 still, 1 the worst.
    pub turbulence: f64,
}

/// What rough air and its own wake do to the craft at one telemetry line, root mean square.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RideSample {
    pub gust_m_s: f64,
    pub rock_deg: f64,
    pub swing_s: f64,
    pub jolt_g: f64,
    /// Share of the craft's limits it bears, 1 at its rating: what its hull creaks with.
    pub load: f64,
    /// What a usual jolt adds to `load`, either way.
    pub load_jolt: f64,
}

const W_M2_PER_W_CM2: f64 = 1.0e4;

/// How the craft rides at each telemetry line, through `rough` air (none: its own wake alone). It keeps its entry mass,
/// and the air pushes on its own face, not on its parachute's.
// plumbing: the width of a round face, the band the craft is in, and units; every law it uses is a block
pub fn ride(
    r: &RideSettings,
    w: &World,
    v: &Lander,
    telemetry: &[Telemetry],
    rough: &[RoughAir],
) -> Vec<RideSample> {
    use crate::sums::{air_spring, hull_load, rough_ride, shaking_followed};
    let length = 2.0 * m::sqrt(v.area_m2 / m::PI);
    telemetry
        .iter()
        .map(|t| {
            let worst = rough
                .iter()
                .filter(|a| (a.from_m..=a.to_m).contains(&t.altitude_m))
                .fold(0.0, |k: f64, a| k.max(a.turbulence.clamp(0.0, 1.0)));
            let gust = worst * r.gust_full_m_s;
            let (rho, _) = (w.air)(w.ground_m + t.altitude_m);
            let speed = t.speed_m_s;
            let [rate, share, swing] = air_spring([
                speed,
                rho,
                v.area_m2,
                length,
                v.mass_kg,
                r.righting_slope,
                r.steering_rad_s,
            ]);
            let follows =
                |over_m: f64| -> f64 { shaking_followed([speed, over_m, rate, r.damping]) };
            let [rock, jolt] = rough_ride([
                speed,
                rho,
                v.area_m2,
                v.mass_kg,
                gust,
                r.lift_slope,
                r.wake_shake,
                r.righting_slope,
                share,
                follows(r.eddy_m),
                follows(r.wake_length * length),
            ]);
            let [load, load_jolt] = hull_load([
                t.decel_g.abs() * G0,
                jolt,
                v.g_limit * G0,
                t.heat_w_cm2 * W_M2_PER_W_CM2,
                v.heat_limit_w_cm2 * W_M2_PER_W_CM2,
            ]);
            RideSample {
                gust_m_s: gust,
                rock_deg: rock * 180.0 / m::PI,
                swing_s: swing,
                jolt_g: jolt / G0,
                load,
                load_jolt,
            }
        })
        .collect()
}

/// Fly the descent: an entry through the air, the engines lit once the air
/// has done most of the braking.
pub fn descend(s: &DescentSettings, w: &World, v: &Lander, entry: &EntryState) -> Descent {
    fly(s, w, v, entry, false)
}

/// The last of a way down whose braking is already done: on its engines from the first step, no entry weighed against it.
pub(crate) fn on_engines(
    s: &DescentSettings,
    w: &World,
    v: &Lander,
    entry: &EntryState,
) -> Descent {
    fly(s, w, v, entry, true)
}

/// How good a descent's ending is, best first: landed, then a hard landing,
/// then the rest (a crash, out of fuel, burned up, still descending).
fn rank(o: &DescentOutcome) -> u8 {
    match o.result.as_str() {
        "landed" => 0,
        "hard-landing" => 1,
        "crash" | "out-of-fuel" => 2,
        _ => 3,
    }
}

/// The landing hazards a descent raises at danger level.
fn dangers(v: &Lander, o: &DescentOutcome) -> usize {
    hazards(v, o).iter().filter(|h| h.level == "danger").count()
}

/// Plan the way down as a crew would choose it (landing run-through LR1). The
/// entry is flown first. A lander whose engine can hold it up here (thrust over
/// its weight at the ground) is also flown down on its engines from the entry
/// interface, braking from orbital speed before the air is thick, the way
/// ship_at_world's "powered landing from orbit" reckons it. The powered way is
/// taken only when it ends better (a better result, or as good with fewer
/// dangers), so a lander that enters well keeps its entry, and one that truly
/// cannot get down keeps its honest verdict. The choice and its reason are in
/// the outcome's `why`; the method reads `engines-from-orbit`.
pub fn plan_down(s: &DescentSettings, w: &World, v: &Lander, entry: &EntryState) -> Descent {
    let first = fly(s, w, v, entry, false);
    let Some(e) = v.engine.as_ref() else {
        return first;
    };
    // Blades have nothing to push on up there.
    if e.on_air || e.thrust_n <= v.mass_kg * w.gravity_m_s2 || e.propellant_kg <= 0.0 {
        return first;
    }
    let mut powered = fly(s, w, v, entry, true);
    let better = (rank(&powered.outcome), dangers(v, &powered.outcome))
        < (rank(&first.outcome), dangers(v, &first.outcome));
    if !better {
        return first;
    }
    powered.outcome.method = "engines-from-orbit".into();
    powered.outcome.why.insert(
        0,
        format!(
            "flown down on its engines from {:.0} km, braking before the air thickens: an entry through the air would end {} ({:.0} W/cm² against {:.0}, touchdown {:.0} m/s)",
            entry.altitude_m / 1000.0,
            first.outcome.result.replace('-', " "),
            first.outcome.peak_heat_w_cm2,
            v.heat_limit_w_cm2,
            first.outcome.touchdown_m_s
        ),
    );
    powered
}

/// The way down when nobody has said how it comes in, and the entry it was
/// flown from. `entry` is the usual one: a few degrees below the horizon at
/// the speed of a circular orbit. On a small world whose thin air reaches far
/// up, that path's low point is still high above the ground, in air too thin
/// to brake anything, so the craft goes round and round. It then leaves its
/// orbit with a bigger burn, as a crew would: the same speed, steep enough
/// that the path's low point is the ground. A craft with neither air nor
/// engines to stop it stays up, as before.
pub fn plan_from_orbit(
    s: &DescentSettings,
    w: &World,
    v: &Lander,
    entry: EntryState,
) -> (EntryState, Descent) {
    from_orbit(w, v, entry, |e| plan_down(s, w, v, e))
}

/// [`plan_from_orbit`]'s way in, for a descent flown by `flown`: the usual
/// entry, or the steeper one where that never comes down.
// plumbing: the angle whose sine is a share (an ellipse's shape); where the path's low point lies is a block
pub(crate) fn from_orbit(
    w: &World,
    v: &Lander,
    entry: EntryState,
    flown: impl Fn(&EntryState) -> Descent,
) -> (EntryState, Descent) {
    let first = flown(&entry);
    let airless = (w.air)(w.ground_m).0 <= 0.0;
    if first.outcome.result != "still-descending" || (airless && v.engine.is_none()) {
        return (entry, first);
    }
    // At circular speed the distance is the orbit's own half length, and the sine of the path's angle its
    // eccentricity: the one that puts the low point on the ground, read off the low points of two orbits, one
    // round and one not (the block's low point falls evenly with the eccentricity).
    let a = w.radius_m + entry.altitude_m;
    let low = |e: f64| {
        let [q, _far] = crate::sums::run("sse.orbit.apsides", &[a, e]);
        q
    };
    let (round, half) = (low(0.0), low(0.5));
    let e = (0.5 * (round - (w.radius_m + w.ground_m)) / (round - half)).clamp(0.0, 1.0);
    let steep = EntryState {
        flight_path_deg: -m::atan2(e, m::sqrt(1.0 - e * e)).to_degrees(),
        ..entry.clone()
    };
    let mut down = flown(&steep);
    if down.outcome.result == "still-descending" {
        return (entry, first);
    }
    down.outcome.why.insert(
        0,
        format!(
            "it comes in {:.1}° below the horizon: at {:.1}° it would pass over the ground and stay in orbit, as the air up there is too thin to slow it",
            -steep.flight_path_deg, -entry.flight_path_deg
        ),
    );
    (steep, down)
}

/// The same way down with a late, hard last burn, where the craft ends no worse for it; else the steady one, and why.
pub fn with_last_blast(
    s: &DescentSettings,
    w: &World,
    v: &mut Lander,
    entry: &EntryState,
    steady: Descent,
) -> Descent {
    v.last_blast = false;
    let Some(e) = v.engine.as_ref().filter(|e| !e.on_air) else {
        return steady;
    };
    let keeps = |why: String| {
        let mut d = steady.clone();
        d.outcome.why.push(why);
        d
    };
    if v.let_go_m.is_some() {
        return keeps("no hoverslam: its engines let it go before the ground".into());
    }
    if e.over_push.unwrap_or(s.last_blast.push) < 1.0 {
        return keeps("no hoverslam: its engines may not push that hard".into());
    }
    v.last_blast = true;
    let d = if steady.outcome.method == "engines-from-orbit" {
        plan_down(s, w, v, entry)
    } else {
        fly(s, w, v, entry, false)
    };
    let fired = d.events.iter().any(|e| e.kind == "last-blast");
    let worse = (rank(&d.outcome), dangers(v, &d.outcome))
        > (rank(&steady.outcome), dangers(v, &steady.outcome));
    if fired && !worse {
        return d;
    }
    v.last_blast = false;
    keeps(if fired {
        format!(
            "no hoverslam: it would end in a {}, so it slows evenly",
            d.outcome.result.replace('-', " ")
        )
    } else {
        "no hoverslam: its engines cannot hold it up here with any push to spare".into()
    })
}

/// A last blast as one step plans it: how hard it may push, how hard that slows it, and where it begins and ends.
struct Blast {
    most: f64,
    slows: f64,
    from_m: f64,
    from_m_s: f64,
    settle_m: f64,
}

/// How far a craft goes while it brakes from `speed`, m: a steady push `a`
/// (m/s²) and air drag that starts at `drag` and falls with the square of the
/// speed (`sse.flight.braking_in_air`). Endless without a push.
fn stopping_distance(speed: f64, a: f64, drag: f64) -> f64 {
    if a <= 0.0 {
        return f64::INFINITY;
    }
    let [d] = crate::sums::run("sse.flight.braking_in_air", &[speed, a, drag]);
    d
}

/// [`stopping_distance`] for a craft whose last blast does the end of it.
// plumbing: one stretch's length less the part of it another burn does
fn before_blast(k: &Blast, speed: f64, a: f64, drag: f64) -> f64 {
    if speed > k.from_m_s {
        let then = k.from_m_s / speed;
        return k.from_m + stopping_distance(speed, a, drag)
            - stopping_distance(k.from_m_s, a, drag * then * then);
    }
    k.settle_m + stopping_distance(speed, k.slows, 0.0)
}

/// Whether the air below will by itself slow a craft to its steady fall before
/// the ground: the mass of air still under it, even straight down (for air that
/// thins evenly with height), takes its speed below the fall speed there
/// (`sse.flight.slowed_by_air`).
fn air_finishes(speed: f64, z: f64, rho: f64, rho0: f64, cd_a: f64, mass: f64, g: f64) -> bool {
    if rho0 <= rho || rho <= 0.0 {
        return false;
    }
    let [left, steady] = crate::sums::run(
        "sse.flight.slowed_by_air",
        &[speed, z.max(0.0), rho, rho0, mass / cd_a, g],
    );
    left <= steady
}

/// The upward lift, as a share of the drag, that brings a craft to level flight
/// and keeps it there (`sse.flight.level_lift`), flattening the path in
/// [`LEVEL_TAU_S`]. The craft rolls to give it, as far as its own lift goes.
fn level_lift(speed: f64, gamma: f64, r: f64, g: f64, drag: f64) -> f64 {
    let [share] = crate::sums::run(
        "sse.flight.level_lift",
        &[speed, gamma, r, g, drag, LEVEL_TAU_S],
    );
    share
}

/// What air that turns at `turns` (radians a second along the way) adds to a flight through it, m/s²: along its way,
/// and square to it, upward (`sse.flight.turning_air`).
fn turning_air(turns: f64, speed: f64, gamma: f64, r: f64) -> [f64; 2] {
    if turns == 0.0 {
        return [0.0, 0.0];
    }
    crate::sums::run("sse.flight.turning_air", &[turns, speed, gamma, r])
}

/// An entry's speed and slant as the turning air meets them: the air's own speed up there taken off the level part.
// plumbing: geometry of moving over a turning ball, as the climb's `around` has it
fn through_the_air(turns: f64, r: f64, speed: f64, gamma: f64) -> (f64, f64) {
    if turns == 0.0 {
        return (speed, gamma);
    }
    let (u, w) = (speed * m::cos(gamma) - turns * r, speed * m::sin(gamma));
    (m::hypot(u, w), m::atan2(w, u.abs()))
}

/// Fly one descent. `from_orbit`: the engines may light at the entry interface,
/// not only once the air has done most of the braking.
fn fly(
    s: &DescentSettings,
    w: &World,
    v: &Lander,
    entry: &EntryState,
    from_orbit: bool,
) -> Descent {
    let r0 = w.radius_m;
    let g_at = |h: f64| w.gravity_m_s2 * (r0 / (r0 + h)) * (r0 / (r0 + h));
    let mut h = entry.altitude_m;
    // All of it is flown as the air sees it, and the air goes round with the world.
    let turns = w.spin_m_s / r0;
    let (mut speed, mut gamma) = through_the_air(
        turns,
        r0 + h,
        entry.speed_m_s,
        entry.flight_path_deg.to_radians(),
    );
    let mut x = 0.0;
    let mut t = 0.0;
    let mut mass = v.mass_kg;
    let fuel0 = v.engine.as_ref().map(|e| e.propellant_kg).unwrap_or(0.0);
    let mut fuel = fuel0;
    let on_air = v.engine.as_ref().is_some_and(|e| e.on_air);
    let mut chute_open = false;
    let mut chute_t = 0.0;
    let mut drogue_t = None;
    let mut burning = false;
    let mut lit_t = 0.0;
    let mut chute_cut = false;
    // Where its engines bring it to rest: the ground, or where they let it go.
    let rest_m = v.let_go_m.unwrap_or(0.0);
    let mut let_go = false;
    let mut braked_from = None;
    let mut firing = false;
    let mut peak_drag: f64 = 0.0;
    let mut drag_peaked = false;
    let rho_ground = (w.air)(w.ground_m).0;
    let air_at_ground = rho_ground > 0.0;
    let mut said_dry = false;
    let mut events = vec![DescentEvent {
        t_s: 0.0,
        kind: "entry".into(),
        text: format!(
            "entry interface at {:.0} km, {:.2} km/s, {:.1}° below the horizon",
            h / 1000.0,
            entry.speed_m_s / 1000.0,
            -entry.flight_path_deg
        ) + &if turns == 0.0 {
            String::new()
        } else {
            let of = if air_at_ground {
                "through the turning air"
            } else {
                "over the turning ground"
            };
            format!(", {:.2} km/s {of}", speed / 1000.0)
        },
    }];
    let mut tel = vec![];
    let mut closing = vec![];
    let mut peak_g: f64 = 0.0;
    let mut peak_q: f64 = 0.0;
    let mut load = 0.0;
    let mut next_tel = 0.0;
    let mut result = String::new();
    let mut said_peak_heat = false;
    let mut last_q = 0.0;
    let ground = w.ground_m;
    let (cd_a_belly, rn) = (v.cd * v.area_m2, v.nose_radius_m.max(0.01));
    // On its engines a craft that has turned onto its tail meets the air with that.
    let cd_a_tail = v.flip.as_ref().map_or(cd_a_belly, |f| f.cd * f.area_m2);
    let mut glided = None;
    // The last blast, where it chooses one: how hard, and how much of its time is left.
    let past_full = v
        .engine
        .as_ref()
        .filter(|e| v.last_blast && !e.on_air && v.let_go_m.is_none())
        .map(|e| {
            (
                e.over_push.unwrap_or(s.last_blast.push).max(1.0),
                e.over_s.unwrap_or(s.last_blast.s).max(0.0),
            )
        });
    let mut over_s = 0.0;
    let mut blast_lit = None;
    for _ in 0..s.max_steps {
        let (rho, a_snd) = (w.air)(h.max(ground));
        if let Some(k) = v
            .wings
            .as_ref()
            .filter(|k| !burning && crate::glide::takes_over(k, w, mass, speed, a_snd))
        {
            let from = crate::glide::State {
                flown_s: t,
                h_m: h,
                speed_m_s: speed,
                gamma,
                x_m: x,
            };
            let mut d = crate::glide::bring_in(s, w, k, mass, v.touchdown_m_s, from);
            (t, h, x) = (d.at.flown_s, d.at.h_m, d.at.x_m);
            speed = d.sink_m_s;
            peak_g = peak_g.max(d.peak_g);
            events.append(&mut d.events);
            tel.append(&mut d.telemetry);
            let r = &d.roll;
            if h <= ground {
                result = if r.speed_m_s > r.wheels_speed_m_s || speed > 3.0 * v.touchdown_m_s {
                    "crash"
                } else if speed > v.touchdown_m_s {
                    "hard-landing"
                } else {
                    "landed"
                }
                .into();
                if result == "crash" {
                    events.push(DescentEvent {
                        t_s: t,
                        kind: "touchdown".into(),
                        text: format!(
                            "it meets the ground at {:.0} m/s, {:.1} m/s of it downward: crash",
                            r.speed_m_s, speed
                        ),
                    });
                }
            }
            glided = Some(d.roll);
            break;
        }
        let mach = speed / a_snd.max(1e-6);
        let qdyn = 0.5 * rho * speed * speed;
        // Its engines swing it onto its tail first, pushing along it as it turns and no harder than it weighs.
        let turn_s = v.flip.as_ref().map_or(0.0, |f| f.s);
        let turning = burning && (on_air || fuel > 0.0) && t - lit_t < turn_s;
        let (turned, cd_a_body) = if turning {
            let [h, c] = crate::sums::run(
                "sse.flight.turned_so_far",
                &[t - lit_t, turn_s, cd_a_belly, cd_a_tail],
            );
            (h, c)
        } else if burning {
            (1.0, cd_a_tail)
        } else {
            (0.0, cd_a_belly)
        };
        // A small parachute first, where it has one, let go as the main one opens.
        if let Some(c) = v.drogue.as_ref().filter(|c| {
            drogue_t.is_none()
                && !chute_open
                && !burning
                && rho > 0.0
                && mach < c.max_mach
                && qdyn < c.max_q_pa
                && c.opens_below_m.is_none_or(|top| h - ground < top)
                && h - ground > 50.0
        }) {
            drogue_t = Some(t);
            events.push(DescentEvent {
                t_s: t,
                kind: "drogue".into(),
                text: format!(
                    "small parachute out at {:.1} km, Mach {:.2}, {:.0} m/s, for up to {:.0} m²",
                    (h - ground) / 1000.0,
                    mach,
                    speed,
                    c.area_m2
                ),
            });
        }
        // Parachute.
        if let Some(c) = &v.chute {
            if !chute_open
                && !burning
                && rho > 0.0
                && mach < c.max_mach
                && qdyn < c.max_q_pa
                && c.opens_below_m.is_none_or(|top| h - ground < top)
                && speed > v.touchdown_m_s * 0.5
                && h - ground > 50.0
            {
                chute_open = true;
                chute_t = t;
                events.push(DescentEvent {
                    t_s: t,
                    kind: "chute".into(),
                    text: format!(
                        "parachute out at {:.1} km, Mach {:.2}, {:.0} m/s",
                        (h - ground) / 1000.0,
                        mach,
                        speed
                    ),
                });
            }
        }
        let cd_a = cd_a_body
            + match (&v.chute, chute_open) {
                (Some(c), true) if !chute_cut => {
                    let u = ((t - chute_t) / c.fill_s.max(1e-3)).min(1.0);
                    c.cd * c.area_m2 * u * u
                }
                _ => 0.0,
            }
            + match (&v.drogue, drogue_t) {
                (Some(c), Some(from)) if !chute_open && !burning => {
                    let u = ((t - from) / c.fill_s.max(1e-3)).min(1.0);
                    c.cd * c.area_m2 * u * u
                }
                _ => 0.0,
            };
        // Engines. They light once the air no longer does most of the braking
        // (drag below full thrust) and the stopping distance, at full thrust
        // plus drag less gravity, reaches the ground. Then a two-axis guidance
        // follows a descent-rate profile and spends what is left on killing
        // the sideways speed (Apollo-style powered descent, simplified).
        let mut a_along = 0.0;
        let mut a_normal = 0.0;
        let mut a_cmd = 0.0;
        if let Some(e) = v.engine.as_ref().filter(|_| !let_go) {
            let a_max = e.thrust_n / mass;
            let g = g_at(h);
            let drag_now = 0.5 * rho * speed * speed * cd_a / mass;
            let z = h - ground - rest_m;
            let settles = 0.5 * v.touchdown_m_s;
            // No harder than what is aboard can bear, and only where full thrust already holds it up.
            let plan = past_full.filter(|_| a_max > g).map(|(push, most_s)| {
                let most = (a_max * push).min((v.g_limit * G0).max(a_max));
                let slows = BLAST_SHARE * (most - g);
                let settle_m = settles * s.last_blast.settle_s;
                let [from_m_s, from_m] = crate::sums::run(
                    "sse.flight.last_blast",
                    &[settles, slows, BRAKE_SHARE * most_s, settle_m],
                );
                Blast {
                    most,
                    slows,
                    from_m,
                    from_m_s,
                    settle_m,
                }
            });
            if drag_now > peak_drag {
                peak_drag = drag_now;
            } else if peak_drag > 0.05 * g && drag_now < 0.9 * peak_drag {
                drag_peaked = true;
            }
            if (on_air || fuel > 0.0) && !burning {
                // What it lets fall as they light, they do not have to stop.
                let a_lit = e.thrust_n / (mass - v.jettison_kg).max(fuel + 1.0);
                let spare = BRAKE_SHARE * (a_lit - g);
                let drag_lit = 0.5 * rho * speed * speed * cd_a_tail / mass;
                let braked = if v.flip.is_some() { drag_lit } else { drag_now };
                let stop = match &plan {
                    None => stopping_distance(speed, spare, braked),
                    Some(k) => before_blast(k, speed, spare, braked),
                } * s.burn_margin;
                // In air, wait for the aerodynamic braking to peak, and for
                // the parachute when there is one (unless the ground is close).
                // The backstop for a parachute that has not opened yet uses
                // the vertical speed only, so it fires near the ground.
                let down = (-speed * m::sin(gamma)).max(0.0);
                let stop_v = match &plan {
                    None => stopping_distance(down, spare, 0.0),
                    Some(k) => before_blast(k, down, spare, 0.0),
                } * s.burn_margin;
                // Under a parachute the canopy kills the sideways speed, so
                // the engines wait for the vertical stopping distance.
                let chuted = v.chute.is_some() && air_at_ground;
                let ready = from_orbit || !air_at_ground || (drag_peaked && drag_now < a_lit);
                // The same where the air below will do the rest by itself.
                let waits = chuted
                    || (!from_orbit
                        && air_finishes(speed, z, rho, rho_ground, cd_a, mass, w.gravity_m_s2));
                // A steered craft waits for the height its stop takes down its
                // own slope, and what it falls while the guidance takes hold;
                // the others take the whole length of the stop as height,
                // which leaves them that much room but where the air has
                // turned them straight down: there it is counted too, less
                // the room a stop below full push leaves them already.
                let taken_s = match &plan {
                    Some(k) if !v.steered && down <= k.from_m_s => BLAST_TAU_S,
                    _ => GUIDE_TAU_S,
                };
                let slope = if v.steered {
                    down / speed.max(1.0)
                } else {
                    1.0
                };
                let braking_m = stop_v - plan.as_ref().map_or(0.0, |k| k.from_m);
                let room = braking_m.max(0.0) * (1.0 - BRAKE_SHARE / s.burn_margin).max(0.0);
                let lead = match (v.steered, waits) {
                    (true, _) => down * taken_s,
                    (_, true) => (down * taken_s - room).max(0.0),
                    _ => 0.0,
                };
                // It goes on falling while it turns.
                let lead = lead + down * turn_s;
                let due = z <= lead + if waits { stop_v } else { stop * slope };
                let asked = v.lights_m.is_some_and(|at| h - ground <= at);
                if ready && (asked || due && speed > 0.5 * v.touchdown_m_s) {
                    burning = true;
                    lit_t = t;
                    if v.jettison_kg > 0.0 {
                        mass = (mass - v.jettison_kg).max(fuel + 1.0);
                    }
                    events.push(DescentEvent {
                        t_s: t,
                        kind: if on_air { "blades" } else { "burn" }.into(),
                        text: format!(
                            "{} at {:.2} km, {:.0} m/s ({:.0} m/s down)",
                            if on_air {
                                "its blades take its weight"
                            } else {
                                "engines lit"
                            },
                            (h - ground) / 1000.0,
                            speed,
                            -speed * m::sin(gamma)
                        ),
                    });
                    if chute_open && !chute_cut {
                        chute_cut = true;
                        events.push(DescentEvent {
                            t_s: t,
                            kind: "chute-released".into(),
                            text: "parachute and back shell released".into(),
                        });
                    }
                }
            }
            if burning && (on_air || fuel > 0.0) {
                let (u, w) = (speed * m::cos(gamma), speed * m::sin(gamma));
                let r = r0 + h;
                let [_, lifts] = turning_air(turns, u, 0.0, r);
                let g_eff = (g - u * u / r - lifts).max(0.0);
                // Descent-rate target: fall no faster than a braking profile at
                // most of the spare thrust allows, and never slower than half the
                // touchdown speed.
                let spare = (a_max - g).max(0.1);
                // Leave time to kill the sideways speed first.
                let slow = if rest_m > 0.0 {
                    LET_GO_M_S
                } else {
                    0.5 * v.touchdown_m_s
                };
                let t_side = u.abs() / (0.8 * a_max);
                let w_side = z.max(0.0) / t_side.max(1e-6) + slow;
                // With a last blast it is still that fast where the blast begins, and the blast does the rest.
                let blast = plan.as_ref().filter(|k| z <= k.from_m);
                let (w_brake, slows, tau, most) = match (&plan, blast) {
                    (None, _) => (
                        m::sqrt(slow * slow + 2.0 * BRAKE_SHARE * spare * z.max(0.0)),
                        BRAKE_SHARE * spare,
                        GUIDE_TAU_S,
                        a_max,
                    ),
                    (Some(k), None) => (
                        m::sqrt(
                            k.from_m_s * k.from_m_s + 2.0 * BRAKE_SHARE * spare * (z - k.from_m),
                        ),
                        BRAKE_SHARE * spare,
                        GUIDE_TAU_S,
                        a_max,
                    ),
                    (_, Some(k)) => {
                        let left = (z - k.settle_m).max(0.0);
                        (
                            m::sqrt(slow * slow + 2.0 * k.slows * left),
                            if left > 0.0 { k.slows } else { 0.0 },
                            BLAST_TAU_S,
                            if past_full.is_some_and(|(_, most_s)| over_s < most_s) {
                                k.most
                            } else {
                                a_max
                            },
                        )
                    }
                };
                if let (Some(k), None) = (blast, blast_lit) {
                    blast_lit = Some(t);
                    events.push(DescentEvent {
                        t_s: t,
                        kind: "last-blast".into(),
                        text: format!(
                            "hoverslam at {:.0} m, {:.0} m/s: up to {:.0}% of full push",
                            h - ground,
                            speed,
                            100.0 * k.most / a_max
                        ),
                    });
                }
                // Along the braking profile w² = w₀² + 2·share·spare·z the speed asked for falls at
                // share·spare times how fast it comes down against the profile; feed that forward so
                // the loop does not lag. (All of it at any speed held a strong engine in a hover.)
                let (w_des, ff) = if w_brake <= w_side {
                    let on_it = (-w / w_brake).clamp(0.0, 1.0);
                    (-w_brake, slows * on_it)
                } else {
                    (-w_side, 0.0)
                };
                let drag_z = -drag_now * m::sin(gamma);
                let az = (g_eff - drag_z + ff + (w_des - w) / tau).clamp(0.0, most);
                let room = m::sqrt((most * most - az * az).max(0.0));
                let drag_x = drag_now * m::cos(gamma);
                let ax = -(u / GUIDE_TAU_S - drag_x).max(0.0).min(room);
                a_along = ax * m::cos(gamma) + az * m::sin(gamma);
                a_normal = -ax * m::sin(gamma) + az * m::cos(gamma);
                a_cmd = m::sqrt(ax * ax + az * az);
                if turning {
                    // From across the wind, nose ahead, round to where the guidance would have it push.
                    let side = gamma + m::PI / 2.0;
                    let along = side + turned * (m::atan2(az, ax) - side) - gamma;
                    a_cmd = g.min(a_max);
                    a_along = a_cmd * m::cos(along);
                    a_normal = a_cmd * m::sin(along);
                }
            } else if burning && fuel <= 0.0 && !said_dry {
                said_dry = true;
                events.push(DescentEvent {
                    t_s: t,
                    kind: "out-of-fuel".into(),
                    text: format!("propellant gone at {:.0} m", h - ground),
                });
            }
        }
        if burning && !let_go && rest_m > 0.0 && h - ground <= rest_m + LET_GO_NEAR_M {
            let_go = true;
            (a_along, a_normal, a_cmd) = (0.0, 0.0, 0.0);
            events.push(DescentEvent {
                t_s: t,
                kind: "let-go".into(),
                text: format!("let go at {:.0} m, {:.1} m/s", h - ground, speed),
            });
        }
        // Its engines' own push, and all that pushes it.
        let engines_n = a_cmd * mass;
        let mut thrust = engines_n;
        // Its last rockets are over in a moment, in the last metre: they are flown in steps fine enough to see it.
        let mut dt = s.step_s;
        let was_firing = firing;
        firing = false;
        if let Some(k) = &v.brakes {
            let over = h - ground;
            if braked_from.is_none() && over <= k.fires_m {
                braked_from = Some(t);
                events.push(DescentEvent {
                    t_s: t,
                    kind: "brakes".into(),
                    text: format!("braking rockets fire at {over:.1} m, {speed:.1} m/s"),
                });
            }
            if braked_from.is_some_and(|from| t - from < k.burn_s) && speed > 0.0 {
                firing = true;
                thrust += k.thrust_n;
                a_along -= k.thrust_n / mass;
            }
            if over <= k.fires_m + 2.0 * speed * dt {
                dt /= FINE_STEPS;
            }
        }
        // So is a last blast.
        if blast_lit.is_some() {
            dt /= BLAST_STEPS;
            if v.engine.as_ref().is_some_and(|e| engines_n > e.thrust_n) {
                over_s += dt;
            }
        }
        // RK4 on (h, speed, gamma, x).
        let isp = v.engine.as_ref().map(|e| e.isp_s).unwrap_or(1.0);
        let lift_k = if burning {
            0.0
        } else if v.steered {
            let [_, lifts] = turning_air(turns, speed, 0.0, r0 + h);
            level_lift(
                speed,
                gamma,
                r0 + h,
                (g_at(h) - lifts).max(0.0),
                0.5 * rho * speed * speed * cd_a / mass,
            )
            .clamp(-v.lift_to_drag, v.lift_to_drag)
        } else {
            v.lift_to_drag * m::cos(v.bank_deg.to_radians())
        };
        let deriv = |h: f64, sp: f64, ga: f64| -> (f64, f64, f64, f64) {
            let (rho, _) = (w.air)(h.max(ground));
            let drag = 0.5 * rho * sp * sp * cd_a / mass;
            let g = g_at(h);
            let r = r0 + h;
            let [along, across] = turning_air(turns, sp, ga, r);
            let acc = -drag + a_along - g * m::sin(ga) + along;
            let dga = if sp > 1.0 {
                (sp / r - g / sp) * m::cos(ga) + (a_normal + across) / sp + lift_k * drag / sp
            } else {
                0.0
            };
            (sp * m::sin(ga), acc, dga, sp * m::cos(ga) * r0 / r)
        };
        let k1 = deriv(h, speed, gamma);
        let k2 = deriv(
            h + 0.5 * dt * k1.0,
            speed + 0.5 * dt * k1.1,
            gamma + 0.5 * dt * k1.2,
        );
        let k3 = deriv(
            h + 0.5 * dt * k2.0,
            speed + 0.5 * dt * k2.1,
            gamma + 0.5 * dt * k2.2,
        );
        let k4 = deriv(h + dt * k3.0, speed + dt * k3.1, gamma + dt * k3.2);
        let nh = h + dt / 6.0 * (k1.0 + 2.0 * k2.0 + 2.0 * k3.0 + k4.0);
        let mut nsp = speed + dt / 6.0 * (k1.1 + 2.0 * k2.1 + 2.0 * k3.1 + k4.1);
        let mut ng = gamma + dt / 6.0 * (k1.2 + 2.0 * k2.2 + 2.0 * k3.2 + k4.2);
        x += dt / 6.0 * (k1.3 + 2.0 * k2.3 + 2.0 * k3.3 + k4.3);
        if nsp < 0.0 {
            // Thrust overshoot: it stands still.
            nsp = 0.0;
        }
        if burning && nsp < 1.0 {
            // Too slow for its path to have a direction of its own (the turn
            // rate goes as one over the speed): what it does next is go down.
            ng = -m::PI / 2.0;
        }
        if a_cmd > 0.0 && !on_air {
            let used = engines_n / (isp * G0) * dt;
            let used = used.min(fuel.max(0.0));
            fuel -= used;
            mass -= used;
        }
        let drag_acc = 0.5 * rho * speed * speed * cd_a / mass;
        let decel = (drag_acc + thrust / mass) / G0;
        peak_g = peak_g.max(decel);
        let q = w.sutton_graves_k * m::sqrt(rho / rn) * speed * speed * speed / 1.0e4;
        if q < last_q && !said_peak_heat && q > 1.0 {
            said_peak_heat = true;
            events.push(DescentEvent {
                t_s: t,
                kind: "peak-heating".into(),
                text: format!("peak heating {:.0} W/cm² at {:.1} km", last_q, h / 1000.0),
            });
        }
        last_q = q;
        peak_q = peak_q.max(q);
        load += q * dt;
        // Rockets that burn for a fifth of a second would fall between two looks.
        if t >= next_tel || firing != was_firing || blast_lit == Some(t) {
            tel.push(Telemetry {
                t_s: t,
                altitude_m: h - ground,
                speed_m_s: speed,
                vertical_m_s: speed * m::sin(gamma),
                downrange_km: x / 1000.0,
                decel_g: decel,
                heat_w_cm2: q,
                phase: if burning || braked_from.is_some() {
                    "powered"
                } else if chute_open || drogue_t.is_some() {
                    "parachute"
                } else {
                    "entry"
                }
                .into(),
                // What burns, for the flame: blades have none.
                thrust: match v.engine.as_ref().filter(|e| !e.on_air && a_cmd > 0.0) {
                    Some(e) => engines_n / e.thrust_n,
                    None if firing => 1.0,
                    None => 0.0,
                },
                nose_up_deg: v
                    .wings
                    .as_ref()
                    .filter(|_| !burning)
                    .map(|k| k.entry_nose_up_deg),
            });
            // A blast is over between two of the usual looks: it is told step by step.
            if t >= next_tel && blast_lit.is_none() {
                next_tel += s.telemetry_s;
            } else if blast_lit.is_some() {
                next_tel = t + s.step_s;
            }
        }
        if h - ground < CLOSING_M {
            closing.push(crate::blast::Moment {
                after_s: t,
                height_m: h - ground,
                // Blades blow on the ground too, but no plume digs at it.
                thrust_n: if on_air { 0.0 } else { thrust },
            });
        }
        h = nh;
        speed = nsp;
        gamma = ng.clamp(-m::PI / 2.0, m::PI / 2.0);
        t += dt;
        if h <= ground {
            let vt = speed;
            result = if vt <= v.touchdown_m_s {
                "landed"
            } else if vt <= 3.0 * v.touchdown_m_s {
                "hard-landing"
            } else {
                "crash"
            }
            .into();
            events.push(DescentEvent {
                t_s: t,
                kind: "touchdown".into(),
                text: format!("touchdown at {:.1} m/s: {}", vt, result.replace('-', " ")),
            });
            break;
        }
        if burning && !let_go && speed <= v.touchdown_m_s && h - ground < 0.5 {
            result = "landed".into();
            events.push(DescentEvent {
                t_s: t,
                kind: "touchdown".into(),
                text: format!(
                    "touchdown at {speed:.1} m/s on {}",
                    if on_air { "its blades" } else { "engines" }
                ),
            });
            break;
        }
    }
    if result.is_empty() {
        result = "still-descending".into();
    }
    if peak_q > v.heat_limit_w_cm2 && result != "still-descending" {
        events.push(DescentEvent {
            t_s: 0.0,
            kind: "heat-shield".into(),
            text: format!(
                "heating peaked at {:.0} W/cm², over the shield's {:.0}",
                peak_q, v.heat_limit_w_cm2
            ),
        });
        result = "burned-up".into();
    }
    // Parachute alone at the ground.
    let (rho_g, _) = (w.air)(ground);
    let chute_terminal = v.chute.as_ref().filter(|_| rho_g > 0.0).map(|c| {
        m::sqrt(2.0 * v.mass_kg * w.gravity_m_s2 / (rho_g * (c.cd * c.area_m2 + cd_a_belly)))
    });
    let air_terminal =
        (rho_g > 0.0).then(|| m::sqrt(2.0 * v.mass_kg * w.gravity_m_s2 / (rho_g * cd_a_belly)));
    let needs_engines = glided.is_none()
        && chute_terminal
            .or(air_terminal)
            .is_none_or(|vt| vt > v.touchdown_m_s);
    let method = match (chute_open, burning || fuel < fuel0) {
        _ if glided.is_some() => "glide",
        (true, true) => "chute-and-engines",
        (true, false) if braked_from.is_some() => "chute-and-brakes",
        (true, false) => "chute",
        (false, true) => "engines",
        (false, false) => "aerobrake-only",
    };
    let mut why = vec![];
    match (chute_terminal, rho_g > 0.0) {
        _ if glided.is_some() => why.extend(glided.iter().map(|r| {
            format!(
                "its wings hold it up down to {:.0} m/s here; it comes in at {:.0} m/s, {:.0}° below level, and touches at {:.0} m/s",
                r.slowest_m_s, r.approach_m_s, r.approach_deg, r.speed_m_s
            )
        })),
        (Some(vt), _) => why.push(format!(
            "under the parachute alone it would reach the ground at {:.1} m/s (safe is {:.0})",
            vt, v.touchdown_m_s
        )),
        (None, true) => why.push(format!(
            "with no parachute the air alone slows it to {:.0} m/s",
            air_terminal.unwrap_or(0.0)
        )),
        (None, false) => why.push("no air: engines must do it all".into()),
    }
    if needs_engines {
        why.push("so engines must finish the landing".into());
    }
    if peak_g > v.g_limit {
        why.push(format!(
            "deceleration peaks at {:.1} g, over the limit of {:.0}",
            peak_g, v.g_limit
        ));
    }
    if w.surface_wind_m_s > 0.0 {
        why.push(format!("surface wind {:.0} m/s", w.surface_wind_m_s));
    }
    events.order_by(|a, b| a.t_s.total_cmp(&b.t_s));
    Descent {
        outcome: DescentOutcome {
            result,
            touchdown_m_s: speed,
            duration_s: t,
            peak_g,
            peak_heat_w_cm2: peak_q,
            heat_load_j_cm2: load,
            propellant_used_kg: fuel0 - fuel.max(0.0),
            downrange_km: x / 1000.0,
            chute_terminal_m_s: chute_terminal,
            method: method.into(),
            needs_engines,
            why,
            roll: glided,
        },
        events,
        telemetry: tel,
        closing,
    }
}
