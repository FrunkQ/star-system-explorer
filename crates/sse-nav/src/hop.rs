//! HP1: a hop. A craft leaves one place on a world and comes down at another
//! on the same world: it burns, coasts over, and lands. The burn and the coast
//! step the climb's own blocks ([`crate::ascent`]) through the world's air,
//! over its curve and with its spin; the last part is the planned landing
//! ([`crate::descent`]) as it stands. Nothing here is a law of its own.
//!
//! What the crew chooses, how steeply to burn and when to stop, is found by
//! flying it: for each slope the cut-off that comes down on the target, and of
//! those the one that uses least. The same flight answers the other two
//! questions a cargo run asks: how much to put in for the trip, and how far it
//! could go on what it has. It may start from a stand or already flying, so a
//! booster let go on the way up comes home by the same call, its target behind
//! it.

use core::cell::Cell;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

use crate::ascent::{
    ask, lit, AirAt, AirTable, AscentPack, Engines, Flight, Laws, Lit, Rocket, Site, State,
};
use crate::descent::{
    level, on_engines, plan_down, DescentPack, EntryState, Hazard, Lander, Telemetry, World,
};
use crate::{sums, G0};

/// Pack settings for hops (`nav.hop`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HopPack {
    pub step_s: f64,
    /// Step of the trial flights that choose the slope and the cut-off.
    pub trial_step_s: f64,
    /// Step of a coast with no air round it.
    pub coast_step_s: f64,
    pub max_s: f64,
    /// A telemetry line this often, s.
    pub telemetry_s: f64,
    /// Least and steepest slope of the burn tried, degrees above level.
    pub burn_pitch_deg: [f64; 2],
    /// The same for a craft already going up as it lights: it may burn below level.
    pub rising_pitch_deg: [f64; 2],
    /// Share of its engines' full thrust it plans its braking on, keeping the rest for steering.
    pub brake_share: f64,
    /// It has stopped its way across this high over the place, coming down
    /// this fast; the landing does the rest.
    pub gate_m: f64,
    pub gate_m_s: f64,
    /// Step from the gate to the ground, s.
    pub gate_step_s: f64,
    /// It is on its target when it comes down this near, m.
    pub miss_m: f64,
    /// It means to pass at least this far over the ground between, m.
    pub clear_m: f64,
    /// Share of what is put in the tanks that is meant to be left at the end.
    pub reserve: f64,
}

/// Where a hop starts. Left out: standing on the ground.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Start {
    /// Above the ground it is measured from, m.
    pub altitude_m: f64,
    /// Over the ground, toward the target (away from it is negative), m/s.
    pub level_m_s: f64,
    pub vertical_m_s: f64,
    /// Where its nose points above level toward the target, 0 to 180 degrees.
    #[serde(default = "upright")]
    pub pitch_deg: f64,
    /// It drifts this long before its engines light, turning toward its burn, s.
    #[serde(default)]
    pub wait_s: f64,
    /// How long it is to take from here to the end, s. Left out: as long as the way that burns least.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub takes_s: Option<f64>,
}
fn upright() -> f64 {
    90.0
}

/// Engines it slows down on. A big stage lights many to lose most of its speed
/// and ends on a few, which can be held low enough to set it down.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Slows {
    #[serde(flatten)]
    pub on: Engines,
    /// These hand over to the next once it comes down no faster than this. The last have none: they set it down.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_m_s: Option<f64>,
}

/// Two arms on a tower that take a craft out of the air, in place of ground to stand on.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Arms {
    /// The top of the arms' rails over the ground there, m.
    pub rail_m: f64,
    /// The craft's own fittings over the lowest point of it, m.
    pub fitting_m: f64,
    /// It may hang this far along the arms from their middle, m.
    pub within_m: f64,
}

/// The craft: what lands ([`Lander`], its mass all aboard), and the engines
/// it leaves on when those are not the ones it lands on.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Hopper {
    #[serde(flatten)]
    pub lander: Lander,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub burn: Vec<Engines>,
    /// The engines it lands on, in the order it uses them. None: the lander's own, all the way.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub land: Vec<Slows>,
    /// Least share of its full thrust an engine can be held to.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub least_thrust: Option<f64>,
}

impl Hopper {
    fn check(&self) -> Result<(), String> {
        let l = &self.lander;
        let good = |v: f64| v.is_finite() && v > 0.0;
        let e = l
            .engine
            .as_ref()
            .ok_or("a craft with no engines cannot hop")?;
        if !(good(l.mass_kg) && good(l.area_m2) && good(e.thrust_n) && good(e.isp_s)) {
            return Err("craft: mass_kg, area_m2, thrust_n and isp_s are above zero".into());
        }
        if !(e.propellant_kg >= 0.0 && e.propellant_kg < l.mass_kg) {
            return Err(
                "craft: its propellant is part of its mass, and less than all of it".into(),
            );
        }
        let n = self.land.len();
        for (i, x) in self.land.iter().enumerate() {
            let falls = |v: f64| i == 0 || self.land[i - 1].to_m_s.is_some_and(|w| w > v);
            let right = match x.to_m_s {
                Some(v) => i + 1 < n && good(v) && falls(v),
                None => i + 1 == n,
            };
            let push = x.on.thrust_n.or(x.on.vacuum_thrust_n);
            if !(right && x.on.count > 0 && push.is_some_and(good)) {
                return Err("land: engines that push, each lot but the last with a slower to_m_s than the one before".into());
            }
        }
        Ok(())
    }
    pub fn fuel(&self) -> f64 {
        self.lander.engine.as_ref().map_or(0.0, |e| e.propellant_kg)
    }
    /// The same craft with this much in its tanks, kg.
    pub fn filled(&self, fuel_kg: f64) -> Hopper {
        let mut h = self.clone();
        h.lander.mass_kg += fuel_kg - self.fuel();
        if let Some(e) = &mut h.lander.engine {
            e.propellant_kg = fuel_kg;
        }
        h
    }
}

/// The world between the two places.
pub struct Over<'a> {
    pub name: String,
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// Ground where it leaves from and where it comes down, above the
    /// reference radius, m.
    pub from_m: f64,
    pub to_m: f64,
    /// Arms that take it there, in place of the ground.
    pub arms: Option<Arms>,
    /// The ground's own speed toward the target, m/s.
    pub spin_m_s: f64,
    pub air: &'a dyn Fn(f64) -> AirAt,
    pub sutton_graves_k: f64,
}

impl Over<'_> {
    /// Where the craft's lowest point ends: on the ground, or as high as it hangs in the arms.
    // plumbing: one length added to another.
    fn end_m(&self) -> f64 {
        self.to_m
            + self
                .arms
                .as_ref()
                .map_or(0.0, |a| (a.rail_m - a.fitting_m).max(0.0))
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HopEvent {
    #[serde(rename = "t_s")]
    pub t: f64,
    /// lit, leaves, cutoff, highest, and the landing's own.
    pub kind: String,
    pub text: String,
}

/// One moment of the hop.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct HopTelemetry {
    #[serde(rename = "t_s")]
    pub t: f64,
    /// Above the reference radius.
    pub height_m: f64,
    /// Over the ground, from where it started.
    pub downrange_km: f64,
    /// Over the ground.
    pub speed_m_s: f64,
    pub vertical_m_s: f64,
    /// Where its nose points above level, degrees; on the way down, back along its path.
    pub pitch_deg: f64,
    pub mass_kg: f64,
    /// Engines lit, and the share of their full thrust.
    pub engines: u32,
    pub thrust: f64,
    /// What the crew feels.
    pub accel_g: f64,
    /// burn, coast, or the landing's phase.
    pub phase: String,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct HopOutcome {
    /// landed, caught, hard-landing, crash, out-of-fuel, burned-up, short, stays-on-the-ground.
    pub result: String,
    pub duration_s: f64,
    pub distance_km: f64,
    /// How far from its target it came down, m (short is negative).
    pub miss_m: f64,
    pub thrust_to_weight: f64,
    pub burn_pitch_deg: f64,
    /// Its engines lit to stop this long after it left, s; and the least share of their thrust they were then held to.
    pub brake_s: f64,
    pub least_thrust: f64,
    /// The burn's length and what it gave, m/s, and what the landing took.
    pub burn_s: f64,
    pub leave_m_s: f64,
    pub land_m_s: f64,
    /// Above where it started.
    pub highest_m: f64,
    pub propellant_used_kg: f64,
    pub propellant_left_kg: f64,
    pub touchdown_m_s: f64,
    pub peak_g: f64,
    pub peak_heat_w_cm2: f64,
    /// How the landing was done, in the landing's words.
    pub method: String,
    pub why: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Hop {
    pub outcome: HopOutcome,
    pub events: Vec<HopEvent>,
    pub telemetry: Vec<HopTelemetry>,
    /// The engines close over the ground, step by step, going up and coming down: what their blast does to it. Kept for
    /// the kernel, and not sent.
    #[serde(skip)]
    pub close: Vec<Close>,
}

/// One step near the ground.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Close {
    pub t: f64,
    /// Its lowest point over the ground right under it, m.
    pub height_m: f64,
    pub thrust_n: f64,
    pub mass_kg: f64,
    /// Up is above zero, m/s.
    pub vertical_m_s: f64,
}

/// How far it could go.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Reach {
    pub distance_km: f64,
    /// It could come down anywhere on the world.
    pub anywhere: bool,
    /// Propellant it started with, kg.
    pub propellant_kg: f64,
}

/// What a trip asks of the tanks.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Fill {
    /// Put this in, kg: what it burns and the reserve.
    pub put_in_kg: f64,
    pub burns_kg: f64,
    pub reserve: f64,
}

/// What a load is looked for within.
#[derive(Clone, Copy)]
pub struct Load {
    /// The tanks hold no more.
    pub most_kg: f64,
    /// The share of it meant to be left at the end.
    pub reserve: f64,
    /// The slope of a trip much like it, degrees: the search starts there.
    pub near_deg: Option<f64>,
}

/// The settings a hop is flown by.
#[derive(Clone, Copy)]
pub struct Rules<'a> {
    pub hop: &'a HopPack,
    pub ascent: &'a AscentPack,
    pub descent: &'a DescentPack,
}

/// What the crew chooses: the burn's slope (radians above level), and whether
/// the air (and any parachute) is left to slow it before the engines do.
#[derive(Clone, Copy)]
struct Way {
    pitch: f64,
    by_air: bool,
}

/// A lot of engines it slows down on, at the air where it ends.
struct Lot {
    lit: Lit,
    count: u32,
    /// All of them together, N, and what they burn a second at that.
    push: f64,
    flow: f64,
    to_m_s: f64,
}

/// How it falls as it weighs lighting its engines.
struct Falls {
    speed: f64,
    /// What it is to be slowed to.
    end: f64,
    /// Down along its path, for each metre of it.
    down: f64,
    /// The most its engines may push, the air's push now, and gravity, m/s².
    most: f64,
    slow: f64,
    g: f64,
}

/// What it is doing.
#[derive(Clone, Copy, PartialEq)]
enum Doing {
    Wait,
    Burn,
    Coast,
    Brake,
}

struct Trip<'a> {
    r: Rules<'a>,
    o: &'a Over<'a>,
    f: &'a Flight<'a>,
    start: Option<&'a Start>,
    /// The last burn that did what was asked, s: the next is looked for near it first.
    last_s: Cell<Option<f64>>,
}

/// One trial: where it came down and what it had left.
#[derive(Clone, Copy)]
struct Tried {
    x_m: f64,
    left_kg: f64,
    /// How long it was from start to end, s.
    took_s: f64,
    landed: bool,
    /// It went so fast it never comes down, or past the far side of the world.
    round: bool,
}

impl Trip<'_> {
    /// Fly it once: burn at `pitch` (radians above level) for `burn_s`, coast, land.
    // plumbing: the climb's and the landing's blocks, one after the other; the rest is bookkeeping of time, place and mass.
    fn fly(&self, v: &Hopper, way: Way, burn_s: f64, dt0: f64, log: bool) -> (Tried, Hop) {
        let pitch = way.pitch;
        let (p, a, o) = (self.r.hop, self.r.ascent, self.o);
        let l = &v.lander;
        let e = l.engine.as_ref().expect("checked");
        let engines: Vec<Lit> = if v.burn.is_empty() {
            vec![lit(
                a,
                &Engines {
                    count: 1,
                    thrust_n: Some(e.thrust_n),
                    isp_s: Some(e.isp_s),
                    vacuum_thrust_n: e.vacuum_thrust_n,
                    vacuum_isp_s: e.vacuum_isp_s,
                    ..Default::default()
                },
            )]
        } else {
            v.burn.iter().map(|x| lit(a, x)).collect()
        };
        let lots = self.lots(v);
        let end = o.end_m();
        let mut lot = 0;
        let lit_at = self.start.map_or(0.0, |s| s.wait_s);
        let mut out = Hop::default();
        let mut fuel = e.propellant_kg;
        let mut mass = l.mass_kg;
        let cd_a = l.cd * l.area_m2;
        let turned = |h: f64| o.spin_m_s * (o.radius_m + h) / o.radius_m;
        let up = core::f64::consts::FRAC_PI_2;
        let (mut c, mut nose) = match self.start {
            None => (
                State {
                    h: o.from_m,
                    u: o.spin_m_s,
                    w: 0.0,
                    x: 0.0,
                },
                up,
            ),
            Some(s) => {
                let h = o.from_m + s.altitude_m;
                (
                    State {
                        h,
                        u: s.level_m_s + turned(h),
                        w: s.vertical_m_s,
                        x: 0.0,
                    },
                    s.pitch_deg.to_radians(),
                )
            }
        };
        let width = 2.0 * m::sqrt(l.area_m2 / core::f64::consts::PI);
        let turn = (a.nose_swing_m_s / width).min(10.0_f64.to_radians());
        // From a stand it rises clear of what is round it before it leans over.
        let clear = if self.start.is_none() {
            o.from_m + a.clear_lengths * width.max(10.0)
        } else {
            f64::NEG_INFINITY
        };
        let limit = l.g_limit * G0;
        let q = &mut out.outcome;
        q.burn_pitch_deg = pitch.to_degrees();
        let (mut t, mut next, mut top) = (0.0, 0.0, c.h);
        let mut said_top = false;
        let mut doing = if lit_at > 0.0 {
            Doing::Wait
        } else {
            Doing::Burn
        };
        let mut heat = 0.0_f64;
        let mut braking_from = 0.0;
        let mut lost = false;
        let mut look_at = f64::INFINITY;
        let mut round = false;
        let far = core::f64::consts::PI * o.radius_m;
        let say = |ev: &mut Vec<HopEvent>, t: f64, kind: &str, text: String| {
            if log {
                ev.push(HopEvent {
                    t,
                    kind: kind.into(),
                    text,
                });
            }
        };
        if self.start.is_some() {
            say(&mut out.events, lit_at, "lit", "engines lit".into());
        }
        while t < p.max_s {
            let around = self.f.around(c);
            let slow = around.q * cd_a / mass;
            let (mut push, mut flow, mut n) = (0.0, 0.0, 0);
            if doing == Doing::Wait && t >= lit_at - 1e-9 {
                doing = Doing::Burn;
            }
            let burning = doing == Doing::Burn;
            // Braking evenly from here to the gate, or to where fewer engines take over: how long, and the push it asks.
            let (gate_m, gate_m_s) = self.gate(&lots, lot, mass, l.g_limit);
            let z = c.h - end - gate_m;
            let across = c.u - turned(c.h);
            let brake = evenly(
                z,
                across,
                c.w,
                gate_m_s,
                o.gravity_m_s2 * pull(o.radius_m, c.h),
                c.u * c.u / (3.0 * (o.radius_m + c.h)),
                if lots.is_empty() { 1.0 } else { 3.0 * dt0 },
            );
            if burning {
                for x in &engines {
                    let (vac, gnd, fl) = x.now(t - lit_at);
                    let [one] = ask(&self.f.laws.thrust, &[vac, gnd, around.air.pressure_pa]);
                    push += one * f64::from(x.count);
                    flow += fl * f64::from(x.count);
                    n += x.count;
                }
            }
            if burning && q.thrust_to_weight == 0.0 {
                q.thrust_to_weight = push / (mass * o.gravity_m_s2);
                if self.start.is_none() {
                    if q.thrust_to_weight <= 1.0 {
                        q.result = "stays-on-the-ground".into();
                        q.why.push(format!(
                            "its engines push {:.2} times its weight here: it cannot leave the ground",
                            q.thrust_to_weight
                        ));
                        break;
                    }
                    let says =
                        format!("leaves, pushing {:.2} times its weight", q.thrust_to_weight);
                    say(&mut out.events, 0.0, "leaves", says);
                }
            }
            let mut aimed = 0.0;
            let mut full = e.thrust_n;
            if doing == Doing::Brake {
                // What the air already does toward it is taken off, once engines alone could finish it from here.
                let most = lots.get(lot).map_or(f64::INFINITY, |x| {
                    (p.brake_share * x.push / mass).min(0.95 * limit)
                });
                let hard = m::hypot(brake.0, brake.1) > most;
                let air = if hard { 0.0 } else { slow };
                let ax = brake.0 + air * m::cos(around.path);
                let az = brake.1 + air * m::sin(around.path);
                if let Some(x) = lots.get(lot) {
                    let (vac, gnd, fl) = x.lit.now(0.0);
                    let [one] = ask(&self.f.laws.thrust, &[vac, gnd, around.air.pressure_pa]);
                    full = one * f64::from(x.count);
                    push = (m::hypot(ax, az) * mass).min(full.min(limit * mass));
                    flow = fl * f64::from(x.count) * push / full;
                    // All of them, unless that is more than they can be held down to: then some are shut, in balance.
                    n = few(push / full, x.count, v.least_thrust);
                    full = one * f64::from(n);
                } else {
                    push = (m::hypot(ax, az) * mass).min(full.min(limit * mass));
                    flow = sums::propellant_flow(push, e.isp_s * G0);
                    n = 1;
                }
                q.least_thrust = q.least_thrust.min(push / full);
                aimed = m::atan2(az, ax);
            }
            let ease = if burning && push > limit * mass {
                limit * mass / push
            } else {
                1.0
            };
            push *= ease;
            flow *= ease;
            // The nose: up until clear, then at the burn's slope. It is squat, so no wind bends it as it would a rocket.
            let want = if c.h < clear { up } else { pitch };
            let mut dt = if doing != Doing::Coast {
                dt0
            } else {
                // Short steps where the air bites hard.
                let bite = (0.05 * around.va / slow.max(1e-9)).max(0.02);
                // And shorter as the ground comes near, so the engines light in time.
                let near = 0.02 * z.max(0.0) / (-c.w).max(1e-3);
                bite.min(near.max(0.02)).min(p.coast_step_s)
            };
            if doing == Doing::Wait {
                nose += (want - nose).clamp(-turn * dt, turn * dt);
                dt = dt.min(lit_at - t).max(1e-6);
            }
            if burning {
                nose += (want - nose).clamp(-turn * dt, turn * dt);
                dt = dt
                    .min(burn_s + lit_at - t)
                    .min(fuel / flow.max(1e-9))
                    .max(1e-6);
            }
            if doing == Doing::Brake {
                nose = aimed;
                // It ends at the gate, not a step past it.
                dt = dt
                    .min(0.5 * (z / (-c.w).max(0.1)).max(0.02))
                    .min(fuel / flow.max(1e-9))
                    .max(1e-6);
            }
            let air_k =
                o.sutton_graves_k * m::sqrt(around.air.density_kg_m3 / l.nose_radius_m.max(0.01));
            heat = heat.max(air_k * around.va * around.va * around.va / 1.0e4);
            if log && push > 0.0 {
                // It leaves from one place and ends at the other; which is under it is told by which way it goes.
                let ground = if burning { o.from_m } else { o.to_m };
                if c.h - ground < CLOSE_M && (self.start.is_none() || !burning) {
                    out.close.push(Close {
                        t,
                        height_m: c.h - ground,
                        thrust_n: push,
                        mass_kg: mass,
                        vertical_m_s: c.w,
                    });
                }
            }
            if log && t >= next {
                next = t + p.telemetry_s;
                out.telemetry.push(HopTelemetry {
                    t,
                    height_m: c.h,
                    downrange_km: (c.x - o.spin_m_s * t) / 1000.0,
                    speed_m_s: around.va,
                    vertical_m_s: c.w,
                    pitch_deg: if doing == Doing::Coast {
                        around.path
                    } else {
                        nose
                    }
                    .to_degrees(),
                    mass_kg: mass,
                    engines: n,
                    thrust: match doing {
                        Doing::Burn => ease,
                        Doing::Wait | Doing::Coast => 0.0,
                        Doing::Brake => push / full,
                    },
                    accel_g: (push / mass - slow).abs() / G0,
                    phase: match doing {
                        Doing::Wait => "turn",
                        Doing::Burn => "burn",
                        Doing::Coast => "coast",
                        Doing::Brake => "brake",
                    }
                    .into(),
                });
            }
            let used = (flow * dt).min(fuel);
            let mid = mass - 0.5 * used;
            c = self
                .f
                .step(c, dt, push / mid, nose, slow * mass / mid, around.path);
            q.peak_g = q.peak_g.max((push / mid - slow).abs() / G0);
            if burning {
                q.leave_m_s += push / mid * dt;
            }
            t += dt;
            fuel -= used;
            mass -= used;
            top = top.max(c.h);
            let ground_x = c.x - o.spin_m_s * t;
            if c.h < o.from_m.min(end) || !c.h.is_finite() {
                lost = true;
                break;
            }
            if ground_x.abs() >= far {
                round = true;
                break;
            }
            if burning && (t - lit_at >= burn_s - 1e-9 || fuel <= 1e-9) {
                doing = Doing::Coast;
                q.burn_s = t - lit_at;
                let says = format!(
                    "engines stopped at {:.0} m/s, {:.1} km up",
                    m::hypot(c.u - turned(c.h), c.w),
                    (c.h - o.from_m) / 1000.0
                );
                say(&mut out.events, t, "cutoff", says);
                // Fast enough, and its low point clear of the ground: it is in orbit and never comes down.
                let mu = o.gravity_m_s2 * o.radius_m * o.radius_m;
                let [low, _, _] = ask(&self.f.laws.orbit, &[o.radius_m + c.h, c.u, c.w, mu]);
                if low.is_nan() || low - o.radius_m > end {
                    round = true;
                    break;
                }
            }
            if doing == Doing::Coast && c.w <= 0.0 && !burning {
                if !said_top {
                    said_top = true;
                    let says = format!("highest, {:.1} km up", (top - o.from_m) / 1000.0);
                    say(&mut out.events, t, "highest", says);
                }
                if way.by_air {
                    break;
                }
                // The air's help is not counted on: it fades with the square of the speed, and the last of the stop is the engines' alone.
                let first = lots.first().map_or(e.thrust_n, |x| x.push);
                let most = (p.brake_share * first / mass).min(limit);
                let falls = Falls {
                    speed: m::hypot(across, c.w),
                    end: gate_m_s,
                    down: -m::sin(around.path),
                    most,
                    slow,
                    g: o.gravity_m_s2,
                };
                let mut ready = m::hypot(brake.0, brake.1) >= most;
                if ready && !lots.is_empty() {
                    // Not before it must: the thicker the air it falls through first, the less is left for its engines.
                    ready = c.h <= look_at && {
                        let light = self.latest(&falls, c.h, z);
                        look_at = light + 0.4 * (c.h - light);
                        c.h - light <= 0.02 * z
                    };
                }
                if ready || z <= 0.0 {
                    doing = Doing::Brake;
                    braking_from = mass;
                    q.brake_s = t;
                    q.least_thrust = 1.0;
                    let says = format!(
                        "engines lit to stop, {:.1} km up at {:.0} m/s",
                        (c.h - end) / 1000.0,
                        around.va
                    );
                    say(&mut out.events, t, "brake", says);
                }
            }
            if doing == Doing::Brake && (c.h - end <= gate_m || c.w > 0.0 || fuel <= 0.0) {
                if lot + 1 >= lots.len() || c.w > 0.0 || fuel <= 0.0 {
                    break;
                }
                lot += 1;
                let says = format!(
                    "down to {} engines, {:.0} m up at {:.0} m/s",
                    lots[lot].count,
                    c.h - end,
                    m::hypot(c.u - turned(c.h), c.w)
                );
                say(&mut out.events, t, "fewer", says);
            }
        }
        q.highest_m = top - o.from_m;
        let x0 = c.x - o.spin_m_s * t;
        if q.result == "stays-on-the-ground" || lost || round {
            if lost {
                q.result = "crash".into();
                q.why.push("it fell back to the ground".into());
            } else if round {
                q.result = "short".into();
                q.why
                    .push("it goes too fast to come down on this world".into());
            }
            q.duration_s = t;
            q.propellant_left_kg = fuel;
            q.propellant_used_kg = e.propellant_kg - fuel;
            q.distance_km = x0 / 1000.0;
            let tried = Tried {
                x_m: x0,
                left_kg: fuel,
                took_s: t,
                landed: false,
                round,
            };
            return (tried, out);
        }
        // The landing, from here.
        let over = c.u - turned(c.h);
        let speed = m::hypot(over, c.w);
        let side = if over < 0.0 { -1.0 } else { 1.0 };
        let mut down = l.clone();
        down.mass_kg = mass;
        {
            let x = down.engine.as_mut().expect("checked");
            x.propellant_kg = fuel;
            if let Some(last) = lots.last() {
                x.thrust_n = last.push;
                x.isp_s = last.push / (last.flow * G0);
                (x.vacuum_thrust_n, x.vacuum_isp_s) = (None, None);
            }
        }
        let air = |h: f64| {
            let a = self.f.air.at(h - self.f.s.ground_m);
            (a.density_kg_m3, a.sound_m_s)
        };
        let world = World {
            name: o.name.clone(),
            radius_m: o.radius_m,
            gravity_m_s2: o.gravity_m_s2,
            ground_m: end,
            air: &air,
            sutton_graves_k: o.sutton_graves_k,
            surface_wind_m_s: 0.0,
            spin_m_s: 0.0,
        };
        let entry = EntryState {
            altitude_m: c.h,
            speed_m_s: speed,
            flight_path_deg: m::atan2(c.w, over.abs()).to_degrees(),
        };
        let mut run = self.r.descent.run.clone();
        // Every step from the gate down: it is short, and its blast is worked out from them.
        run.telemetry_s = if log && !way.by_air {
            0.0
        } else {
            p.telemetry_s
        };
        if !way.by_air {
            // The last metres in small steps: a light craft with a strong engine changes speed by metres a second in a tenth.
            run.step_s = run.step_s.min(p.gate_step_s);
            // From the gate it is down in seconds, or not at all.
            run.max_steps = (GATE_MOST_S / run.step_s) as u32;
        }
        let mut share = 1.0;
        if !way.by_air {
            // Coming down slowly it holds its engines low, or lights fewer: full thrust under an empty craft is a kick.
            let e = down.engine.as_mut().expect("checked");
            share = (GATE_PUSH * mass * o.gravity_m_s2 / e.thrust_n)
                .max(v.least_thrust.unwrap_or(0.0))
                .min(1.0);
            e.thrust_n *= share;
            e.vacuum_thrust_n = e.vacuum_thrust_n.map(|x| x * share);
        }
        let d = if way.by_air {
            plan_down(&run, &world, &down, &entry)
        } else {
            on_engines(&run, &world, &down, &entry)
        };
        let x = x0 + side * d.outcome.downrange_km * 1000.0;
        let left = fuel - d.outcome.propellant_used_kg;
        let after = mass - d.outcome.propellant_used_kg;
        q.result = d.outcome.result.clone();
        q.duration_s = t + d.outcome.duration_s;
        q.distance_km = x / 1000.0;
        q.propellant_left_kg = left;
        q.propellant_used_kg = e.propellant_kg - left;
        q.land_m_s = sums::stage_dv(
            down.engine.as_ref().map_or(e.isp_s, |x| x.isp_s) * G0,
            braking_from.max(mass),
            after,
        );
        q.touchdown_m_s = d.outcome.touchdown_m_s;
        q.peak_g = q.peak_g.max(d.outcome.peak_g);
        q.peak_heat_w_cm2 = d.outcome.peak_heat_w_cm2.max(heat);
        if heat > l.heat_limit_w_cm2 {
            q.result = "burned-up".into();
        }
        q.method = d.outcome.method.clone();
        if way.by_air || q.result != "landed" {
            q.why.extend(d.outcome.why.iter().cloned());
        }
        if log {
            out.events.extend(
                d.events
                    .iter()
                    .filter(|e| e.kind != "entry")
                    .map(|e| HopEvent {
                        t: t + e.t_s,
                        kind: e.kind.clone(),
                        text: e.text.clone(),
                    }),
            );
            let set = down.engine.as_ref().expect("checked");
            let last = lots.last().map_or(1, |x| x.count);
            let lowest = d
                .telemetry
                .iter()
                .filter(|y| y.thrust > 0.0)
                .fold(1.0_f64, |a, y| {
                    a.min(of_lit(y.thrust * share, last, v.least_thrust))
                });
            q.least_thrust = q.least_thrust.min(lowest);
            let mut kg = mass;
            let mut was = 0.0;
            let mut due = 0.0;
            let lines = d.telemetry.len();
            out.telemetry
                .extend(d.telemetry.iter().enumerate().filter_map(
                    |(i, y): (usize, &Telemetry)| {
                        // The landing keeps the share of its thrust at each line, not its mass.
                        kg -= sums::propellant_flow(y.thrust * set.thrust_n, set.isp_s * G0)
                            * (y.t_s - was);
                        was = y.t_s;
                        let height_m = end + y.altitude_m - o.to_m;
                        if y.thrust > 0.0 && height_m < CLOSE_M {
                            out.close.push(Close {
                                t: t + y.t_s,
                                height_m,
                                thrust_n: y.thrust * set.thrust_n,
                                mass_kg: kg.max(after),
                                vertical_m_s: y.vertical_m_s,
                            });
                        }
                        if y.t_s < due && i + 1 < lines {
                            return None;
                        }
                        due = y.t_s + p.telemetry_s;
                        let flat = m::sqrt(
                            (y.speed_m_s * y.speed_m_s - y.vertical_m_s * y.vertical_m_s).max(0.0),
                        );
                        Some(HopTelemetry {
                            t: t + y.t_s,
                            height_m: end + y.altitude_m,
                            downrange_km: (x0 + side * y.downrange_km * 1000.0) / 1000.0,
                            speed_m_s: y.speed_m_s,
                            vertical_m_s: y.vertical_m_s,
                            pitch_deg: m::atan2(-y.vertical_m_s, -side * flat).to_degrees(),
                            mass_kg: kg.max(after),
                            engines: if y.thrust > 0.0 {
                                few(y.thrust * share, last, v.least_thrust)
                            } else {
                                0
                            },
                            thrust: of_lit(y.thrust * share, last, v.least_thrust),
                            accel_g: y.decel_g,
                            phase: y.phase.clone(),
                        })
                    },
                ));
            out.close.push(Close {
                t: q.duration_s,
                height_m: end - o.to_m,
                thrust_n: 0.0,
                mass_kg: after,
                vertical_m_s: -q.touchdown_m_s,
            });
        }
        let tried = Tried {
            x_m: x,
            left_kg: left,
            took_s: q.duration_s,
            landed: q.result == "landed",
            round: d.outcome.result == "still-descending",
        };
        (tried, out)
    }

    /// The engines it lands on, lot by lot; none when it lands on the lander's own.
    fn lots(&self, v: &Hopper) -> Vec<Lot> {
        let air = self.f.air.at(self.o.end_m() - self.f.s.ground_m);
        v.land
            .iter()
            .map(|x| {
                let on = lit(self.r.ascent, &x.on);
                let (vac, gnd, flow) = on.now(0.0);
                let [one] = ask(&self.f.laws.thrust, &[vac, gnd, air.pressure_pa]);
                Lot {
                    count: x.on.count,
                    push: one * f64::from(x.on.count),
                    flow: flow * f64::from(x.on.count),
                    to_m_s: x.to_m_s.unwrap_or(self.r.hop.gate_m_s),
                    lit: on,
                }
            })
            .collect()
    }

    /// How far down a stop takes at the most its engines may push, the air helping as it thickens and it slows, m.
    // plumbing: the air's push at one moment carried down the fall by its density and the square of the speed.
    fn needs(&self, f: &Falls, h: f64) -> f64 {
        let at = |h: f64| self.f.air.at(h - self.f.s.ground_m).density_kg_m3;
        let (rho, step) = (at(h).max(1e-12), (f.speed - f.end).max(0.0) / STOP_STEPS);
        let (mut v, mut fell) = (f.speed, 0.0);
        for _ in 0..STOP_STEPS as u32 {
            let k = v / f.speed.max(1e-9);
            let slow = f.slow * at(h - fell) / rho * k * k;
            let less = (f.most + slow - f.g * f.down).max(0.1);
            fell += (v - 0.5 * step) * f.down * step / less;
            v -= step;
        }
        fell
    }

    /// The lowest height at which it can still light its engines and stop, falling on from `h`, `z` over where the stop
    /// ends. `h` itself when it must be now.
    // plumbing: a search down the fall for the last height that leaves room for the stop.
    fn latest(&self, f: &Falls, h: f64, z: f64) -> f64 {
        let at = |h: f64| self.f.air.at(h - self.f.s.ground_m).density_kg_m3;
        let rho = at(h).max(1e-12);
        let step = z / FALL_STEPS;
        let (mut v, mut best) = (f.speed, h);
        for i in 1..FALL_STEPS as u32 {
            let was = h - step * f64::from(i - 1);
            let k = v / f.speed.max(1e-9);
            let slow = f.slow * at(was) / rho * k * k;
            let v2 = v * v + 2.0 * (f.g - slow / f.down.max(0.1)) * step;
            v = m::sqrt(v2.max(1.0));
            let now = was - step;
            let k = v / f.speed.max(1e-9);
            let then = Falls {
                speed: v,
                slow: f.slow * at(now) / rho * k * k,
                ..*f
            };
            if self.needs(&then, now) <= SOONER * (z - step * f64::from(i)) {
                best = now;
            }
        }
        best
    }

    /// Where this lot's part of the stop ends: how high over the place, and how fast it still comes down. The last ends
    /// at the gate; one before it as high as those after it need for their own part.
    // plumbing: heights of even stops laid end to end, the crew's plan for the braking.
    fn gate(&self, lots: &[Lot], lot: usize, mass: f64, g_limit: f64) -> (f64, f64) {
        let p = self.r.hop;
        let (mut z, mut end) = (p.gate_m, p.gate_m_s);
        for i in (lot + 1..lots.len()).rev() {
            let from = lots[i - 1].to_m_s;
            let up = (LATER_SHARE * lots[i].push / mass).min(g_limit * G0) - self.o.gravity_m_s2;
            z += (from * from - end * end) / (2.0 * up.max(0.1));
            end = from;
        }
        (z, end)
    }

    /// The ways it might slow down: on its engines, or by the air first where it has something to do that with.
    fn ways(&self, v: &Hopper) -> &'static [bool] {
        let l = &v.lander;
        let airy = self.f.air.rows[0].density_kg_m3 > 0.0;
        if airy && v.land.is_empty() && (l.chute.is_some() || l.lift_to_drag > 0.0) {
            &[false, true]
        } else {
            &[false]
        }
    }

    /// Whether some slope will do.
    fn any(&self, v: &Hopper, does: impl Fn(&Self, Way) -> bool) -> bool {
        let [lo, hi] = self.r.hop.burn_pitch_deg;
        self.ways(v).iter().any(|by_air| {
            (0..=LOOK).any(|i| {
                let pitch = (lo + (hi - lo) * f64::from(i) / f64::from(LOOK)).to_radians();
                let by_air = *by_air;
                does(self, Way { pitch, by_air })
            })
        })
    }

    /// About the speed that carries it round the world at the ground, m/s.
    // plumbing: a bound on where the searches begin; no answer is worked out from it.
    fn round_m_s(&self) -> f64 {
        m::sqrt(self.o.gravity_m_s2 * self.o.radius_m)
    }

    /// Long enough a burn for it to leave the world behind, where it holds that much: no hop burns longer, and a strong
    /// ship with full tanks is not flown for hours to find it out.
    fn away_s(&self, v: &Hopper) -> f64 {
        let speed = AWAY * self.round_m_s();
        let push = v
            .lander
            .engine
            .as_ref()
            .map_or(0.0, |e| e.thrust_n / v.lander.mass_kg);
        self.dry_s(v).min(speed / push.max(1e-9))
    }

    /// How long its engines could burn, s.
    fn dry_s(&self, v: &Hopper) -> f64 {
        let flow: f64 = if v.burn.is_empty() {
            let e = v.lander.engine.as_ref().expect("checked");
            sums::propellant_flow(e.thrust_n, e.isp_s * G0)
        } else {
            v.burn
                .iter()
                .map(|x| lit(self.r.ascent, x))
                .map(|x| x.now(0.0).2 * f64::from(x.count))
                .sum()
        };
        // Held to its crew's limit it burns slower, so longer.
        4.0 * v.fuel() / flow.max(1e-9)
    }

    /// At this slope, the cut-off that comes down on the target: (burn, what it has left).
    fn aim(&self, v: &Hopper, pitch: Way, want_m: f64, dt: f64) -> Option<(f64, Tried)> {
        let go = |b: f64| self.fly(v, pitch, b, dt, false).0;
        // Metres past the target; endless when it never comes down.
        let past = |k: &Tried| {
            if k.round {
                f64::INFINITY
            } else {
                k.x_m - want_m
            }
        };
        let near = 0.2 * self.r.hop.miss_m;
        let mut best: Option<(f64, Tried)> = None;
        // Metres past at this burn; true when that is as near as need be.
        let look = |b: f64, best: &mut Option<(f64, Tried)>| {
            let k = go(b);
            let miss = past(&k);
            if k.landed && miss.abs() <= self.r.hop.miss_m {
                if best.is_none_or(|x| miss.abs() < past(&x.1).abs()) {
                    *best = Some((b, k));
                }
                return (miss, miss.abs() <= near);
            }
            (miss, false)
        };
        let dry = self.dry_s(v);
        let mut ends = None;
        if let Some(b) = self.last_s.get().filter(|b| *b < dry) {
            // Out from the last burn that did, wider each time, until it lies between two.
            let (first, done) = look(b, &mut best);
            let (mut at, mut miss) = (b, first);
            if !done {
                for by in NEARBY {
                    let next = if first > 0.0 {
                        b * (1.0 - by)
                    } else {
                        (b * (1.0 + by)).min(dry)
                    };
                    let (m2, done) = look(next, &mut best);
                    if done {
                        break;
                    }
                    if (m2 > 0.0) != (first > 0.0) {
                        ends = Some(if first > 0.0 {
                            (next, m2, at, miss)
                        } else {
                            (at, miss, next, m2)
                        });
                        break;
                    }
                    (at, miss) = (next, m2);
                }
            }
            if let Some(x) = best.filter(|x| past(&x.1).abs() <= near) {
                self.last_s.set(Some(x.0));
                return Some(x);
            }
        }
        let (mut lo, mut under, mut hi, mut over) = match ends {
            Some(x) => x,
            None => {
                let hi = self.away_s(v);
                let over = look(hi, &mut best).0;
                if over <= 0.0 && hi < dry {
                    (hi, over, dry, look(dry, &mut best).0)
                } else {
                    (0.0, f64::NEG_INFINITY, hi, over)
                }
            }
        };
        if over <= 0.0 {
            return None;
        }
        for i in 0..40 {
            // Straight between the two ends where both came down, and halves now and then so it always closes in.
            let mid = if under.is_finite() && over.is_finite() && i % 3 != 2 {
                let x = lo + (hi - lo) * under / (under - over);
                x.clamp(lo + 0.02 * (hi - lo), hi - 0.02 * (hi - lo))
            } else {
                0.5 * (lo + hi)
            };
            let (miss, done) = look(mid, &mut best);
            if done {
                break;
            }
            if miss > 0.0 {
                (hi, over) = (mid, miss);
            } else {
                (lo, under) = (mid, miss);
            }
            if hi - lo < 1e-7 * hi {
                break;
            }
        }
        if let Some(x) = &best {
            self.last_s.set(Some(x.0));
        }
        best
    }

    /// The slopes it may burn at, degrees: one already going up may burn below level, and one on the ground may not.
    fn slopes(&self) -> [f64; 2] {
        if self.start.is_some_and(|s| s.vertical_m_s > 0.0) {
            self.r.hop.rising_pitch_deg
        } else {
            self.r.hop.burn_pitch_deg
        }
    }

    /// The best of `score` over the burn's slope: a coarse look, then closing in.
    // plumbing: a search.
    fn best_slope<T: Copy>(
        &self,
        near: Option<f64>,
        score: impl Fn(f64) -> Option<(f64, T)>,
    ) -> Option<(f64, T)> {
        let [lo, hi] = self.slopes();
        let mut tried: Vec<(f64, Option<(f64, T)>)> = vec![];
        let look = |x: f64, tried: &mut Vec<(f64, Option<(f64, T)>)>| {
            if let Some(y) = tried.iter().find(|y| (y.0 - x).abs() < 1e-6) {
                return y.1;
            }
            let y = if (lo..=hi).contains(&x) {
                score(x.to_radians())
            } else {
                None
            };
            tried.push((x, y));
            y
        };
        let top = |tried: &[(f64, Option<(f64, T)>)]| {
            tried
                .iter()
                .filter_map(|(x, y)| y.map(|(s, t)| (*x, s, t)))
                .reduce(|a, b| if b.1 > a.1 { b } else { a })
        };
        let mut step = (hi - lo) / f64::from(LOOK);
        let mut closer = CLOSER;
        match near {
            Some(x) => {
                look(x.to_degrees(), &mut tried);
                step *= 0.5;
            }
            None => (0..=LOOK).for_each(|i| {
                look(lo + step * f64::from(i), &mut tried);
            }),
        }
        let mut halves = 0;
        while closer > 0 && halves < HALVES {
            let (x, s, _) = top(&tried)?;
            let (a, b) = (look(x - step, &mut tried), look(x + step, &mut tried));
            // Something better beside it: that is the middle now.
            if top(&tried)?.0 != x {
                halves += 1;
                continue;
            }
            match (a, b) {
                // The top of the curve through the three.
                (Some((a, _)), Some((b, _))) if a - 2.0 * s + b < 0.0 => {
                    look(x + 0.5 * step * (a - b) / (a - 2.0 * s + b), &mut tried);
                    step *= 0.25;
                    closer -= 1;
                }
                // At an edge of what can be flown at all.
                _ => {
                    step *= 0.5;
                    halves += 1;
                }
            }
        }
        top(&tried).map(|(x, _, t)| (x.to_radians(), t))
    }

    /// The slope whose trip takes `takes_s`: the steeper it burns, the higher it goes and the longer it is.
    // plumbing: a search.
    fn in_time(
        &self,
        takes_s: f64,
        go: impl Fn(f64) -> Option<(Way, f64, Tried)>,
    ) -> Option<(Way, f64, Tried)> {
        let [lo, hi] = self.slopes();
        let step = (hi - lo) / f64::from(LOOK);
        let slope = |i: u32| (lo + step * f64::from(i)).to_radians();
        let tried: Vec<_> = (0..=LOOK).map(|i| go(slope(i))).collect();
        let late = |x: &Option<(Way, f64, Tried)>| x.as_ref().map(|x| x.2.took_s > takes_s);
        // Between one that is late and the flatter one beside it, or one in good time and the steeper; where that one
        // cannot be flown at all, the way asked for may still lie short of it.
        let flat = (1..=LOOK)
            .rev()
            .filter(|i| late(&tried[*i as usize]) == Some(true))
            .find(|i| late(&tried[*i as usize - 1]) != Some(true))
            .map(|i| i - 1)
            .or_else(|| {
                (0..LOOK)
                    .rev()
                    .find(|i| late(&tried[*i as usize]) == Some(false))
            })?;
        let ends_early = late(&tried[flat as usize]) == Some(false);
        let (mut a, mut b) = (slope(flat), slope(flat + 1));
        for _ in 0..24 {
            let mid = 0.5 * (a + b);
            let x = go(mid);
            if let Some(x) = x.filter(|x| (x.2.took_s - takes_s).abs() <= IN_TIME_S) {
                return Some(x);
            }
            // Where it cannot be flown is on the side of the end that could not be.
            if late(&x).unwrap_or(ends_early) {
                b = mid;
            } else {
                a = mid;
            }
        }
        None
    }

    /// The slope and cut-off that land on the target for least: (slope, burn, what it has left).
    fn cheapest(&self, v: &Hopper, want_m: f64, near: Option<f64>) -> Option<(Way, f64, Tried)> {
        let dt = self.r.hop.trial_step_s;
        let each = self.ways(v).iter().filter_map(|by_air| {
            let way = |pitch| Way {
                pitch,
                by_air: *by_air,
            };
            // By the steps it is flown at in the end: a second matters here.
            if let Some(s) = self.start.and_then(|x| x.takes_s) {
                return self.in_time(s, |a| {
                    self.aim(v, way(a), want_m, self.r.hop.step_s)
                        .map(|(b, k)| (way(a), b, k))
                });
            }
            self.best_slope(near, |a| {
                self.aim(v, way(a), want_m, dt)
                    .map(|(b, k)| (k.left_kg, (b, k)))
            })
            .map(|(a, (b, k))| (way(a), b, k))
        });
        each.max_by(|a, b| a.2.left_kg.total_cmp(&b.2.left_kg))
    }

    /// The farthest it lands with `keep_kg` left, at one slope: metres, or round the world.
    fn farthest(&self, v: &Hopper, pitch: Way, keep_kg: f64) -> Option<(f64, bool)> {
        let mut best: Option<(f64, bool)> = None;
        // Metres it lands at, and what that leaves over what it is to keep, kg: below nothing, or for ever, is too much.
        let mut go = |b: f64| {
            let k = self.fly(v, pitch, b, self.r.hop.trial_step_s, false).0;
            if k.landed && k.left_kg >= keep_kg && best.is_none_or(|b| k.x_m > b.0) {
                best = Some((k.x_m, false));
                self.last_s.set(Some(b));
            }
            // Too little a burn falls back; that is not too much.
            let weak = !k.landed && !k.round && k.left_kg > keep_kg.max(0.5 * v.fuel());
            if weak {
                f64::INFINITY
            } else if k.landed {
                k.left_kg - keep_kg
            } else {
                f64::NEG_INFINITY
            }
        };
        let near = self.last_s.get();
        let (mut lo, mut hi) = (0.0, self.away_s(v));
        let (mut more, mut less) = (f64::INFINITY, f64::NEG_INFINITY);
        let dry = self.dry_s(v);
        if hi < dry && go(hi) >= 0.0 {
            hi = dry;
        }
        if let Some(b) = near.filter(|b| *b < hi) {
            let first = go(b);
            let (mut at, mut was) = (b, first);
            for by in NEARBY {
                let next = b * if first >= 0.0 { 1.0 + by } else { 1.0 - by };
                let now = go(next);
                if (now >= 0.0) != (first >= 0.0) {
                    (lo, more, hi, less) = if first >= 0.0 {
                        (at, was, next, now)
                    } else {
                        (next, now, at, was)
                    };
                    break;
                }
                (at, was) = (next, now);
            }
        }
        for i in 0..18 {
            if hi - lo < 1e-5 * hi {
                break;
            }
            let mid = if more.is_finite() && less.is_finite() && i % 3 != 2 {
                let x = lo + (hi - lo) * more / (more - less);
                x.clamp(lo + 0.02 * (hi - lo), hi - 0.02 * (hi - lo))
            } else {
                0.5 * (lo + hi)
            };
            let k = go(mid);
            if k >= 0.0 {
                (lo, more) = (mid, k);
            } else {
                (hi, less) = (mid, k);
            }
        }
        best
    }
}

/// How many of a lot of engines are lit to push this share of what they all could, none held below `least`.
// plumbing: a count.
fn few(share: f64, count: u32, least: Option<f64>) -> u32 {
    least.map_or(count, |x| {
        let most = share * f64::from(count) / x.max(1e-3);
        (most.min(f64::from(count)) as u32).max(1)
    })
}

/// The share each of those then pushes of its own full thrust.
// plumbing: a count.
fn of_lit(share: f64, count: u32, least: Option<f64>) -> f64 {
    share * f64::from(count) / f64::from(few(share, count, least))
}

/// Gravity here over gravity at the reference radius.
// plumbing: the inverse square of a height already known.
fn pull(radius_m: f64, h: f64) -> f64 {
    let k = radius_m / (radius_m + h);
    k * k
}

/// The steady push (across, up; m/s²) that takes a craft at `z` over the gate, going `across` and `climb`, to the gate
/// with nothing left across and `end` down. `g`: gravity there; `held`: what its going round holds up, on average as it
/// slows; `least_s`: it is never asked for in less time than this.
// plumbing: an even change of speed over a known fall; the crew's plan for the braking, not a law of the world.
fn evenly(
    z: f64,
    across: f64,
    climb: f64,
    end: f64,
    g: f64,
    held: f64,
    least_s: f64,
) -> (f64, f64) {
    let fall = (end - climb).max(1e-3);
    let time = (2.0 * z.max(0.0) / fall).max(least_s);
    (-across / time, (-end - climb) / time + g - held)
}

/// Most push from the gate down, in the craft's own weights there.
const GATE_PUSH: f64 = 2.0;

/// How near the ground its engines' steps are kept, m.
const CLOSE_M: f64 = 150.0;

/// Longest a craft is followed from the gate to the ground, s.
const GATE_MOST_S: f64 = 200.0;

/// It lights its engines when a stop takes this share of the height it has.
const SOONER: f64 = 0.95;

/// Steps the fall before it is looked along in.
const FALL_STEPS: f64 = 60.0;

/// Steps a stop is weighed in.
const STOP_STEPS: f64 = 24.0;

/// Share of its engines' full thrust a lot counts on for its part, the next lots' heights being a guess until they light.
const LATER_SHARE: f64 = 0.8;

/// The coarse look's steps over slopes, how often it then closes in on the top of the curve through the best three, and
/// how often it halves its step where there is no such curve.
const LOOK: u32 = 10;
const CLOSER: u32 = 2;
const HALVES: u32 = 6;
/// How far either side of the last burn that did the next is looked for, as shares of it, before starting afresh.
const NEARBY: [f64; 4] = [0.01, 0.05, 0.2, 0.6];
/// Times the speed round the world at the ground that a burn is first looked for within.
const AWAY: f64 = 4.0;
/// How near a trip's time is to the one asked for, s.
const IN_TIME_S: f64 = 0.2;
/// Halvings toward the farthest it can go and still get back: over the whole span, then close about what that gave.
const BACK_STEPS: (u32, u32) = (6, 7);

/// What a flight on these terms needs, made once and lent to each question.
fn with<R>(
    r: Rules,
    o: &Over,
    start: Option<&Start>,
    f: impl FnOnce(&Trip) -> R,
) -> Result<R, String> {
    let laws = Laws::take()?;
    let base = o.from_m.min(o.end_m());
    let air = AirTable::read(o.air, base, r.descent.run.top_density);
    let site = Site {
        name: o.name.clone(),
        radius_m: o.radius_m,
        gravity_m_s2: o.gravity_m_s2,
        ground_m: base,
        spin_m_s: o.spin_m_s,
        air: o.air,
    };
    let rocket = Rocket::default();
    let flight = Flight {
        wet: None,
        p: r.ascent,
        s: &site,
        v: &rocket,
        laws: &laws,
        air: &air,
        target_m: 0.0,
    };
    Ok(f(&Trip {
        r,
        o,
        f: &flight,
        start,
        last_s: Cell::new(None),
    }))
}

/// Fly from one place to another `want_m` away over the ground (a target behind a flying start is still ahead of
/// zero: its start then moves away from it). When it cannot get there the answer is the farthest try, and says so.
pub fn hop(
    r: Rules,
    o: &Over,
    v: &Hopper,
    start: Option<&Start>,
    want_m: f64,
) -> Result<Hop, String> {
    hop_near(r, o, v, start, want_m, None)
}

/// The same, its slope looked for close to that of a trip much like it (degrees): this way with another load, or the
/// way back.
pub fn hop_near(
    r: Rules,
    o: &Over,
    v: &Hopper,
    start: Option<&Start>,
    want_m: f64,
    near_deg: Option<f64>,
) -> Result<Hop, String> {
    v.check()?;
    if !(want_m.is_finite() && want_m >= 0.0 && want_m <= core::f64::consts::PI * o.radius_m) {
        return Err("a hop goes from nowhere at all to half way round the world".into());
    }
    // Arms are nearer the mark than ground is.
    let nearer = o.arms.as_ref().map(|a| HopPack {
        miss_m: a.within_m.min(r.hop.miss_m),
        ..r.hop.clone()
    });
    let r = Rules {
        hop: nearer.as_ref().unwrap_or(r.hop),
        ..r
    };
    with(r, o, start, |k| {
        let Some((pitch, burn, _)) = k.cheapest(v, want_m, near_deg.map(f64::to_radians)) else {
            // Say how it fails: the farthest it lands, or that it never leaves.
            let held = k
                .fly(
                    v,
                    Way {
                        pitch: core::f64::consts::FRAC_PI_4,
                        by_air: false,
                    },
                    1.0,
                    r.hop.step_s,
                    true,
                )
                .1;
            if held.outcome.result == "stays-on-the-ground" {
                return held;
            }
            let mut out = Hop::default();
            out.outcome.result = "short".into();
            out.outcome.thrust_to_weight = held.outcome.thrust_to_weight;
            out.outcome.propellant_left_kg = v.fuel();
            out.outcome.miss_m = -want_m;
            let why = "it cannot get there and land on what is in its tanks";
            out.outcome.why.push(match start.and_then(|s| s.takes_s) {
                Some(s) => format!("{why}, in {s:.0} s"),
                None => why.into(),
            });
            return out;
        };
        let fine = k.aim(v, pitch, want_m, r.hop.step_s).map_or(burn, |x| x.0);
        let mut out = k.fly(v, pitch, fine, r.hop.step_s, true).1;
        out.outcome.miss_m = out.outcome.distance_km * 1000.0 - want_m;
        if let (Some(a), "landed") = (&o.arms, out.outcome.result.as_str()) {
            let held = out.outcome.miss_m.abs() <= a.within_m;
            out.outcome.result = if held { "caught" } else { "missed-the-arms" }.into();
            if let Some(e) = out.events.iter_mut().rev().find(|e| e.kind == "touchdown") {
                e.kind.clone_from(&out.outcome.result);
                e.text = if held {
                    format!(
                        "held by the arms, {:.0} m over the ground, at {:.1} m/s",
                        a.rail_m, out.outcome.touchdown_m_s
                    )
                } else {
                    format!("comes down {:.0} m from the arms", out.outcome.miss_m.abs())
                };
            }
        }
        out
    })
}

/// How far it could go on what it has, with `reserve` of that left.
pub fn reach(r: Rules, o: &Over, v: &Hopper, reserve: f64) -> Result<Reach, String> {
    v.check()?;
    let keep = reserve.clamp(0.0, 0.99) * v.fuel();
    let half = core::f64::consts::PI * o.radius_m;
    with(r, o, None, |k| {
        // With speed enough in its tanks to go to the far side and stop, one way that does it answers for them all.
        let e = v.lander.engine.as_ref().expect("checked");
        let has = sums::stage_dv(e.isp_s * G0, v.lander.mass_kg, v.lander.mass_kg - v.fuel());
        if has > 2.0 * k.round_m_s() {
            let any = k.any(v, |k, way| {
                let left = k.aim(v, way, 0.98 * half, r.hop.trial_step_s);
                left.is_some_and(|x| x.1.left_kg >= keep)
            });
            if any {
                return Reach {
                    distance_km: half / 1000.0,
                    anywhere: true,
                    propellant_kg: v.fuel(),
                };
            }
        }
        let far = k.ways(v).iter().fold(0.0_f64, |far, by_air| {
            let at = |pitch| {
                let way = Way {
                    pitch,
                    by_air: *by_air,
                };
                k.farthest(v, way, keep).map(|x| (x.0, x.0))
            };
            if far >= 0.98 * half {
                return far;
            }
            far.max(k.best_slope(None, at).map_or(0.0, |x| x.1))
        });
        Reach {
            distance_km: far.min(half) / 1000.0,
            anywhere: far >= 0.98 * half,
            propellant_kg: v.fuel(),
        }
    })
}

/// How much to put in for a trip, up to `most_kg`: what it burns and `reserve` of the load over. None: more than it
/// holds. From a start in flight it is what must still be aboard there.
// plumbing: a load that leaves its own reserve is found by flying with it, again and again until it stops changing.
pub fn fill(
    r: Rules,
    o: &Over,
    v: &Hopper,
    start: Option<&Start>,
    want_m: f64,
    load: Load,
) -> Result<Option<Fill>, String> {
    let (most_kg, near_deg) = (load.most_kg, load.near_deg);
    let reserve = load.reserve.clamp(0.0, 0.99);
    with(r, o, start, |k| {
        let burns = |kg: f64, near: Option<f64>| {
            let h = v.filled(kg);
            h.check().ok()?;
            k.cheapest(&h, want_m, near)
                .map(|(a, _, t)| (a.pitch, kg - t.left_kg))
        };
        let (mut kg, mut near) = (most_kg, near_deg.map(f64::to_radians));
        let mut last = None;
        for _ in 0..10 {
            let (a, b) = burns(kg, near)?;
            near = Some(a);
            let next = b / (1.0 - reserve);
            if next > most_kg {
                return None;
            }
            last = Some(Fill {
                put_in_kg: next,
                burns_kg: b,
                reserve,
            });
            if (kg - next).abs() <= 1e-3 * most_kg.max(1.0) {
                break;
            }
            kg = next;
        }
        last
    })
}

/// The trip back: the ground the other way about, and the craft as it is for it, with that trip's cargo in it.
#[derive(Clone, Copy)]
pub struct Back<'a> {
    pub over: &'a Over<'a>,
    pub craft: &'a Hopper,
}

/// The two ways, each with its own settings: ground can stand in one way's path and not the other's.
struct Both<'a> {
    there: &'a Trip<'a>,
    home: &'a Trip<'a>,
    v: &'a Hopper,
    back: &'a Hopper,
}

/// How each way is flown: the slope of its burn, and whether the air slows it.
type Ways = (Way, Way);

impl Both<'_> {
    /// What is left of `kg` after both, each by its cheapest way: looked for afresh, or close to `near`.
    fn cheapest(&self, kg: f64, want_m: f64, near: Option<(f64, f64)>) -> Option<(Ways, f64)> {
        let one = |k: &Trip, v: &Hopper, kg: f64, near: Option<f64>| {
            let v = v.filled(kg);
            v.check().ok()?;
            k.cheapest(&v, want_m, near).map(|(w, _, t)| (w, t.left_kg))
        };
        let (a, kg) = one(self.there, self.v, kg, near.map(|x| x.0))?;
        let (b, kg) = one(self.home, self.back, kg, near.map(|x| x.1))?;
        Some(((a, b), kg))
    }

    /// What is left by ways already chosen: a cheapest way is flat about its best, so it does for a trip much like it.
    fn by(&self, ways: Ways, kg: f64, want_m: f64) -> Option<f64> {
        let one = |k: &Trip, v: &Hopper, kg: f64, way: Way| {
            let v = v.filled(kg);
            v.check().ok()?;
            k.aim(&v, way, want_m, k.r.hop.trial_step_s)
                .map(|(_, t)| t.left_kg)
        };
        let kg = one(self.there, self.v, kg, ways.0)?;
        one(self.home, self.back, kg, ways.1)
    }
}

/// How much to put in before the trip out so that it gets back too, with `reserve` of the load left at the end of
/// both. None: more than it holds. `there` and `home` are each way's own settings.
// plumbing: the same search as `fill`, over two flights one after the other.
pub fn fill_both(
    (there, home): (Rules, Rules),
    o: &Over,
    v: &Hopper,
    back: Back,
    want_m: f64,
    load: Load,
) -> Result<Option<Fill>, String> {
    let (most_kg, near_deg) = (load.most_kg, load.near_deg);
    let reserve = load.reserve.clamp(0.0, 0.99);
    with(there, o, None, |a| {
        with(home, back.over, None, |b| {
            let both = Both {
                there: a,
                home: b,
                v,
                back: back.craft,
            };
            let takes = |kg: f64, left: f64| Fill {
                put_in_kg: (kg - left) / (1.0 - reserve),
                burns_kg: kg - left,
                reserve,
            };
            // The ways are looked for on a full load, then again on the load that led to.
            let mut near = near_deg.map(|x| (x.to_radians(), x.to_radians()));
            let (mut kg, mut ways) = (most_kg, None);
            for _ in 0..2 {
                let (w, left) = both.cheapest(kg, want_m, near)?;
                ways = Some(w);
                near = Some((w.0.pitch, w.1.pitch));
                kg = takes(kg, left).put_in_kg.min(most_kg);
                for _ in 0..8 {
                    let next = takes(kg, both.by(w, kg, want_m)?).put_in_kg.min(most_kg);
                    let still = (kg - next).abs() <= 1e-3 * most_kg.max(1.0);
                    kg = next;
                    if still {
                        break;
                    }
                }
            }
            let last = takes(kg, both.by(ways?, kg, want_m)?);
            (last.put_in_kg <= most_kg).then_some(last)
        })
    })?
}

/// How far it could go and still get back on what it has, with `reserve` of that left at the end of both. `one` is
/// how far it goes one way.
// plumbing: a search between where it stands and as far as it goes one way.
pub fn reach_both(
    r: Rules,
    o: &Over,
    v: &Hopper,
    back: Back,
    one: &Reach,
    reserve: f64,
) -> Result<Reach, String> {
    let keep = reserve.clamp(0.0, 0.99) * v.fuel();
    let half = core::f64::consts::PI * o.radius_m;
    let most = one.distance_km * 1000.0;
    with(r, o, None, |a| {
        with(r, back.over, None, |b| {
            let both = Both {
                there: a,
                home: b,
                v,
                back: back.craft,
            };
            // One way that does it is enough to say that anywhere will do.
            if one.anywhere
                && a.any(v, |_, way| {
                    both.by((way, way), v.fuel(), 0.98 * half)
                        .is_some_and(|kg| kg >= keep)
                })
            {
                return Reach {
                    distance_km: half / 1000.0,
                    anywhere: true,
                    propellant_kg: v.fuel(),
                };
            }
            // Four flights' worth of speed in place of two, so about a quarter as far; nearer if that is too far.
            let mut near = None;
            let mut m = 0.25 * most;
            for _ in 0..BACK_STEPS.1 {
                near = both.cheapest(v.fuel(), m, None).map(|x| (m, x.0));
                if near.is_some() || m <= 0.0 {
                    break;
                }
                m *= 0.5;
            }
            let mut far = 0.0;
            for again in [false, true] {
                let Some((at, ways)) = near else { break };
                let ways = if again {
                    both.cheapest(v.fuel(), at, Some((ways.0.pitch, ways.1.pitch)))
                        .map_or(ways, |x| x.0)
                } else {
                    ways
                };
                let (mut lo, mut hi) = if again {
                    (0.8 * at, (1.2 * at).min(most))
                } else {
                    (0.0, most)
                };
                let steps = if again { BACK_STEPS.1 } else { BACK_STEPS.0 };
                for _ in 0..steps {
                    let mid = 0.5 * (lo + hi);
                    if both.by(ways, v.fuel(), mid).is_some_and(|kg| kg >= keep) {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
                far = lo;
                near = (lo > 0.0).then_some((lo, ways));
            }
            Reach {
                distance_km: far / 1000.0,
                anywhere: far >= 0.98 * half,
                propellant_kg: v.fuel(),
            }
        })
    })?
}

/// The hop's own hazards, in the one shape every hazard has: the landing's, and leaving.
pub fn hazards(v: &Hopper, h: &Hop, reserve: f64) -> Vec<Hazard> {
    let o = &h.outcome;
    let one = |kind: &str, level: &str, why: String| Hazard {
        kind: kind.into(),
        level: level.into(),
        source: "hop".into(),
        why,
    };
    let mut out = vec![one(
        "thrust",
        match o.thrust_to_weight {
            x if x <= 1.0 => "danger",
            x if x < 1.1 => "caution",
            _ => "ok",
        },
        format!(
            "pushes {:.2} times its weight as it leaves",
            o.thrust_to_weight
        ),
    )];
    if h.telemetry.is_empty() || o.result == "stays-on-the-ground" {
        return out;
    }
    let kept = o.propellant_left_kg / (o.propellant_left_kg + o.propellant_used_kg).max(1e-9);
    out.push(one(
        "propellant",
        if kept < 0.25 * reserve {
            "danger"
        } else if kept < reserve {
            "caution"
        } else {
            "ok"
        },
        format!(
            "comes down with {:.0} kg left, {:.0}% of what it set out with",
            o.propellant_left_kg,
            100.0 * kept
        ),
    ));
    let l = &v.lander;
    if let Some(least) = v.least_thrust {
        out.push(one(
            "throttle",
            if o.least_thrust < least { "caution" } else { "ok" },
            format!(
                "holds its engines down to {:.0}% of their thrust, and they go no lower than {:.0}%",
                100.0 * o.least_thrust,
                100.0 * least
            ),
        ));
    }
    for (kind, value, limit, why) in [
        (
            "heating",
            o.peak_heat_w_cm2,
            l.heat_limit_w_cm2,
            format!(
                "peak heating {:.1} W/cm² against {:.0}",
                o.peak_heat_w_cm2, l.heat_limit_w_cm2
            ),
        ),
        (
            "deceleration",
            o.peak_g,
            l.g_limit * 1.02,
            format!(
                "peak {:.1} g against a limit of {:.0} g",
                o.peak_g, l.g_limit
            ),
        ),
        (
            "touchdown",
            o.touchdown_m_s,
            l.touchdown_m_s,
            format!(
                "touchdown at {:.1} m/s, safe up to {:.0}",
                o.touchdown_m_s, l.touchdown_m_s
            ),
        ),
    ] {
        out.push(one(kind, level(value, limit), why));
    }
    out
}

/// The direction from a world's middle to a place on it.
// plumbing: geometry on a sphere.
fn up_at((lat, lon): (f64, f64)) -> [f64; 3] {
    let (la, lo) = (lat.to_radians(), lon.to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

/// The way between two places on a ball: how far round it is, and the bearing it leaves on.
// plumbing: geometry on a sphere.
pub struct Arc {
    a: [f64; 3],
    /// Square to `a`, toward the other place.
    along: [f64; 3],
    /// How far round, radians.
    pub turn: f64,
    /// Degrees east of north.
    pub heading_deg: f64,
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

impl Arc {
    // plumbing: geometry on a sphere.
    pub fn between(from: (f64, f64), to: (f64, f64)) -> Arc {
        let (a, b) = (up_at(from), up_at(to));
        let c = dot(a, b);
        let across = [b[0] - c * a[0], b[1] - c * a[1], b[2] - c * a[2]];
        let n = m::sqrt(dot(across, across));
        let lo = from.1.to_radians();
        let la = from.0.to_radians();
        let east = [-m::sin(lo), m::cos(lo), 0.0];
        let north = [
            -m::sin(la) * m::cos(lo),
            -m::sin(la) * m::sin(lo),
            m::cos(la),
        ];
        // The same place, or the one right behind the world: every way is as short, so north.
        let along = if n > 1e-12 {
            across.map(|x| x / n)
        } else {
            north
        };
        Arc {
            a,
            along,
            turn: m::atan2(n, c),
            heading_deg: m::atan2(dot(along, east), dot(along, north))
                .to_degrees()
                .rem_euclid(360.0),
        }
    }
    /// The direction from the world's middle, this far round from the start.
    // plumbing: geometry on a sphere.
    pub fn at(&self, turn: f64) -> [f64; 3] {
        let (s, c) = (m::sin(turn), m::cos(turn));
        [0, 1, 2].map(|i| c * self.a[i] + s * self.along[i])
    }
}

/// Lines of a hop's path that its flight log keeps.
const KEPT: usize = 24;

/// The path as a flight log keeps it: seconds since it left, the share of the way done, metres above the world's
/// reference radius.
pub fn leg_path(h: &Hop) -> Vec<[f64; 3]> {
    let Some(last) = h.telemetry.last() else {
        return vec![];
    };
    let line = |t: &HopTelemetry| [t.t, t.downrange_km / last.downrange_km, t.height_m];
    let every = h.telemetry.len().div_ceil(KEPT);
    let mut out: Vec<_> = h.telemetry.iter().step_by(every).map(line).collect();
    if out.last().is_some_and(|x| x[0] < last.t) {
        out.push(line(last));
    }
    out
}

/// Where a kept hop has got to `t` seconds after it left: latitude, longitude (degrees), height (m).
// plumbing: reading between a kept path's lines, along the way between its two places.
pub fn along(from: (f64, f64), to: (f64, f64), path: &[[f64; 3]], t: f64) -> (f64, f64, f64) {
    let i = path.partition_point(|x| x[0] <= t);
    let (share, h) = match (i.checked_sub(1).and_then(|k| path.get(k)), path.get(i)) {
        (Some(a), Some(b)) => {
            let f = (t - a[0]) / (b[0] - a[0]).max(1e-9);
            (a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2]))
        }
        (Some(a), None) => (a[1], a[2]),
        (None, Some(b)) => (b[1], b[2]),
        (None, None) => (0.0, 0.0),
    };
    let arc = Arc::between(from, to);
    let d = arc.at(share * arc.turn);
    let flat = m::hypot(d[0], d[1]);
    (
        m::atan2(d[2], flat).to_degrees(),
        m::atan2(d[1], d[0]).to_degrees(),
        h,
    )
}
