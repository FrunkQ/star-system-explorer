//! Steady burns between the stars from a drift (VS2): a ship that already
//! moves, perhaps at a good share of light's speed, stops, turns and flies
//! on; or, when its drift already points at the star it makes for, carries
//! on from the speed it has. Each push, its way and its two clocks are the
//! block [`PUSH`]; when to turn is [`TURNOVER`] or [`FUELLED`]; the fuel is
//! [`FUEL`]. The code here only joins them.

use crate::kepler::{add, dot, norm, scale, sub, V3};
use crate::voyage::{Leg, VoyageSettings, VoyageSystem, PC_M};
use crate::Ship;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::quantity::consts::DAY;

/// A steady push near light's speed: speed, way and time aboard after a time at home.
pub const PUSH: &str = "sse.flight.near_light_push";
/// The speed at which to turn and brake, from the distance.
pub const TURNOVER: &str = "sse.flight.turnover_speed";
/// The best cruise the fuel allows, with enough kept to stop.
pub const FUELLED: &str = "sse.flight.fuelled_turnover";
/// The share of the ship burned for a change of speed.
pub const FUEL: &str = "sse.flight.push_fuel";

/// A drift within this angle of its star (radians, about half a degree)
/// is on its way there: the ship carries on instead of stopping first, and
/// pays for the little speed across the line (fudge register: "a drift near
/// enough its star's line flies along it").
pub const ON_LINE_RAD: f64 = 0.01;

/// Where a ship drifts between the stars: its place (parsecs in the galaxy
/// frame of the star map) and how it moves (km/s).
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StarDrift {
    pub at_pc: V3,
    #[serde(default)]
    pub v_km_s: V3,
}

/// How a leg between the stars leaves a drift, kept on the leg so its place
/// on any date is worked out from the leg alone.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Leaves {
    /// How it moves when the burn starts.
    pub v_km_s: V3,
    /// The steady push felt aboard, m/s².
    pub accel_m_s2: f64,
    /// Where it comes to rest before it turns and goes; absent when it carries on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stops: Option<Stops>,
    /// Tonnes of its reserve it burns to stop at its star, when what it may otherwise spend is not enough (a
    /// hundredth part of the reserve or less is not said).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reserve_t: Option<f64>,
}

/// The first part of a flight that stops before it turns.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stops {
    pub at_pc: V3,
    pub home_days: f64,
    pub ship_days: f64,
    pub distance_pc: f64,
}

/// (proper speed, way in metres, seconds aboard) after `t` seconds at home under `push` from proper speed `u`.
pub(crate) fn pushed(push: f64, u: f64, t: f64) -> [f64; 3] {
    crate::sums::run(PUSH, &[push, u, t])
}

/// Way covered per second of the ship's own clock, in light speeds, at a speed as a share of light's.
// plumbing: the same speed on the ship's clock, a change of units between two ways of writing it
pub(crate) fn proper(beta: f64) -> f64 {
    beta / m::sqrt(1.0 - beta * beta)
}
// plumbing: the way back, a change of units
pub(crate) fn share_of_light(u: f64) -> f64 {
    u / m::sqrt(1.0 + u * u)
}

fn light() -> f64 {
    sse_physics::in_force().constants().c
}

/// Tonnes burned by a ship of `mass_t` taking its speed from `u0` to `u1`.
fn burned_t(ship: &Ship, mass_t: f64, u0: f64, u1: f64) -> f64 {
    let [f] = crate::sums::run(FUEL, &[u0, u1, ship.exhaust_km_s * 1000.0]);
    mass_t * f
}

fn accel(ship: &Ship) -> f64 {
    ship.accel_g.min(ship.g_limit) * crate::G0
}

/// The mass below which nothing more may be burned: dry, with the reserve.
fn floor_t(ship: &Ship) -> f64 {
    ship.dry_t + ship.reserve.clamp(0.0, 1.0) * (ship.wet_t - ship.dry_t).max(0.0)
}

/// A drift brought to rest: where, how long, and the propellant left.
pub(crate) struct Stopped {
    pub leaves: Leaves,
    pub left_t: f64,
    pub burned_t: f64,
}

/// What braking a drift to a stop takes, or why the ship cannot, in words. None for a ship already at rest.
pub(crate) fn stop(ship: &Ship, prop_t: f64, d: &StarDrift) -> Result<Option<Stopped>, String> {
    let speed = norm(d.v_km_s);
    if speed <= 0.0 {
        return Ok(None);
    }
    let a = accel(ship);
    if !ship.sustained || a <= 0.0 || ship.exhaust_km_s <= 0.0 {
        return Err(format!(
            "it drifts at {speed:.0} km/s and has no drive that burns long enough to stop it"
        ));
    }
    let c = light();
    let u = proper(speed * 1000.0 / c);
    let mass = ship.dry_t + prop_t;
    let burned = burned_t(ship, mass, u, 0.0);
    // A NaN here (a block edited to refuse) is not enough fuel.
    if burned.is_nan() || mass - burned < floor_t(ship) {
        return Err(format!(
            "stopping its drift of {speed:.0} km/s takes {burned:.0} t of propellant, more than it can spend"
        ));
    }
    let t = c * u / a;
    let [_, way, aboard] = pushed(-a, u, t);
    let distance_pc = way / PC_M;
    Ok(Some(Stopped {
        leaves: Leaves {
            v_km_s: d.v_km_s,
            accel_m_s2: a,
            stops: Some(Stops {
                at_pc: add(d.at_pc, scale(d.v_km_s, distance_pc / speed)),
                home_days: t / DAY,
                ship_days: aboard / DAY,
                distance_pc,
            }),
            reserve_t: None,
        },
        left_t: prop_t - burned,
        burned_t: burned,
    }))
}

/// A flight that carries on from its drift to the star it already points at.
/// None when it does not point there, cannot stop in the distance left, or has not the fuel to.
pub(crate) fn carry_on(
    ship: &Ship,
    prop_t: f64,
    d: &StarDrift,
    to: &VoyageSystem,
    set: &VoyageSettings,
) -> Option<Leg> {
    let (speed, a, c) = (norm(d.v_km_s), accel(ship), light());
    let line = sub(to.xyz_pc, d.at_pc);
    let far_pc = norm(line);
    if speed <= 0.0 || far_pc <= 0.0 || far_pc > set.max_flight_pc || a <= 0.0 || !ship.sustained {
        return None;
    }
    let ahead = dot(line, d.v_km_s) / (far_pc * speed);
    let across = norm(sub(
        scale(line, 1.0 / far_pc),
        scale(d.v_km_s, ahead / speed),
    ));
    if ahead <= 0.0 || across > ON_LINE_RAD {
        return None;
    }
    let u0 = proper(speed * 1000.0 / c);
    let way_m = far_pc * PC_M;
    let mass = ship.dry_t + prop_t;
    // The little speed across the line is spent first; settling at the star is kept back.
    let turned = burned_t(ship, mass, 0.0, u0 * across);
    let settle = proper(crate::voyage::well(to) / c);
    let after = mass - turned;
    let kept = after - burned_t(ship, after, settle, 0.0);
    let floor = floor_t(ship);
    let [by_way] = crate::sums::run(TURNOVER, &[way_m, a, u0]);
    let [by_fuel] = crate::sums::run(FUELLED, &[ship.exhaust_km_s * 1000.0, kept, floor, u0]);
    let mut peak = by_way.min(by_fuel);
    if peak.is_nan() || by_way < u0 {
        return None;
    }
    // Adrift, with only its own star ahead: braking there is what a reserve is for. It speeds up no further.
    if peak < u0 {
        if kept - burned_t(ship, kept, u0, 0.0) < ship.dry_t {
            return None;
        }
        peak = u0;
    }
    let (t1, t3) = (c * (peak - u0) / a, c * peak / a);
    let [_, d1, y1] = pushed(a, u0, t1);
    let [_, d3, y3] = pushed(-a, peak, t3);
    let beta = share_of_light(peak);
    let t2 = ((way_m - d1 - d3) / (beta * c)).max(0.0);
    let y2 = t2 * beta / peak;
    let speeding = burned_t(ship, kept, u0, peak);
    let braking = burned_t(ship, kept - speeding, peak, 0.0);
    let burned = (mass - kept) + speeding + braking;
    let left = mass - burned;
    let home_s = t1 + t2 + t3;
    (home_s / sse_core::quantity::consts::JULIAN_YEAR <= set.max_leg_years).then(|| Leg {
        means: "flight".into(),
        home_days: home_s / DAY,
        ship_days: (y1 + y2 + y3) / DAY,
        propellant_t: burned,
        propellant_left_t: prop_t - burned,
        peak_beta: Some(beta),
        coast: by_fuel < by_way,
        from_pc: Some(d.at_pc),
        to_pc: Some(to.xyz_pc),
        leaves: Some(Leaves {
            v_km_s: d.v_km_s,
            accel_m_s2: a,
            stops: None,
            reserve_t: (floor - left > 0.01 * (floor - ship.dry_t)).then_some(floor - left),
        }),
        ..Leg::between("", &to.id, far_pc)
    })
}

/// How a leg leaves its drift, where it left one.
pub(crate) fn leaves_of(leg: &serde_json::Value) -> Option<Leaves> {
    serde_json::from_value(leg.get("leaves")?.clone()).ok()
}

/// (way flown in metres, share of light's speed) `t` seconds into the first stop.
pub(crate) fn stopping(l: &Leaves, t: f64) -> (f64, f64) {
    let u0 = proper(norm(l.v_km_s) * 1000.0 / light());
    let [u, way, _] = pushed(-l.accel_m_s2, u0, t);
    (way, share_of_light(u.max(0.0)))
}

/// How long the first burn of a flight that carries on lasts and how long its last one, seconds at home, with its
/// cruise at `peak` of light's speed.
pub(crate) fn turns(l: &Leaves, peak: f64) -> [f64; 2] {
    let (a, c) = (l.accel_m_s2, light());
    let (u0, up) = (proper(norm(l.v_km_s) * 1000.0 / c), proper(peak));
    [c * (up - u0) / a, c * up / a]
}

/// (way flown in metres, share of light's speed) `t` seconds into a flight that carries on, of `span` seconds and
/// `way_m` metres in all, with its cruise at `peak` of light's speed.
pub(crate) fn carrying_on(l: &Leaves, peak: f64, span: f64, way_m: f64, t: f64) -> (f64, f64) {
    let (a, c) = (l.accel_m_s2, light());
    let u0 = proper(norm(l.v_km_s) * 1000.0 / c);
    let [t1, t3] = turns(l, peak);
    if t < t1 {
        let [u, way, _] = pushed(a, u0, t);
        (way, share_of_light(u))
    } else if t < span - t3 {
        let [_, way, _] = pushed(a, u0, t1);
        (way + peak * c * (t - t1), peak)
    } else {
        // The braking is the same burn run backwards from the star.
        let [u, way, _] = pushed(a, 0.0, (span - t).max(0.0));
        (way_m - way, share_of_light(u))
    }
}
