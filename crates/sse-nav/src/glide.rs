//! LA3: the last of a winged craft's way down, flown: it noses over once the
//! air is thick enough for its wings, glides, pulls level just above the
//! ground (the flare), touches on its wheels and rolls to a stop.
//!
//! Nobody says how fast it comes in. The gentlest approach that leaves it
//! enough speed for the flare is found by trying them, and how steep that is
//! follows from its drag. The laws are blocks (`sse.flight.wing_*`,
//! `sse.flight.flare`); what is here is the pilot and the adding up.

use crate::descent::{DescentEvent, DescentSettings, Telemetry, World};
use crate::G0;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// How quickly the pilot brings it to the speed wanted, to the path wanted,
/// and to the sink rate wanted, s.
const SPEED_TAU_S: f64 = 10.0;
const PATH_TAU_S: f64 = 2.0;
const SINK_TAU_S: f64 = 1.0;
/// The steepest path flown, and how much steeper than its glide it dives to gain speed, as sines.
const STEEPEST: f64 = 0.7;
const DIVE: f64 = 0.1;
/// Approach speeds tried, over the speed it lands at, gentlest first.
const APPROACHES: [f64; 11] = [1.1, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5, 1.7, 2.0, 2.5, 3.0];
/// It means to touch at this share of the sink its wheels bear.
const SOFT: f64 = 1.0 / 3.0;
/// Telemetry through the flare and the roll, s.
const CLOSE_S: f64 = 0.5;

/// A craft's wings and wheels, as the glide flies them.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Wings {
    pub area_m2: f64,
    pub span_m: f64,
    /// Drag coefficient times area with no lift, m².
    pub body_drag_m2: f64,
    pub cl_max: f64,
    pub span_efficiency: f64,
    /// It lands this much faster than the slowest it can fly.
    pub spare_speed: f64,
    /// Lift it adds to pull level, as a share of its weight.
    pub flare_lift: f64,
    /// How far its nose is held up while it is far faster than sound, degrees.
    pub entry_nose_up_deg: f64,
    /// How hard its brakes slow it, as a share of its weight, and how long after it touches they come on.
    pub brakes: f64,
    pub brakes_after_s: f64,
    /// The fastest its wheels may roll, m/s.
    pub wheels_speed_m_s: f64,
}

/// How it came down on its wheels.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Roll {
    /// Over the ground as it touched, and how far and how long it then rolled.
    pub speed_m_s: f64,
    pub distance_m: f64,
    pub seconds: f64,
    pub wheels_speed_m_s: f64,
    /// The slowest its wings hold it up there.
    pub slowest_m_s: f64,
    /// Its approach: how fast, and how steep.
    pub approach_m_s: f64,
    pub approach_deg: f64,
}

/// Where a craft is and how it moves.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct State {
    pub flown_s: f64,
    /// Above the reference radius, m.
    pub h_m: f64,
    pub speed_m_s: f64,
    pub gamma: f64,
    pub x_m: f64,
}

pub struct Down {
    pub at: State,
    pub sink_m_s: f64,
    /// The hardest it was pushed, g.
    pub peak_g: f64,
    pub roll: Roll,
    pub events: Vec<DescentEvent>,
    pub telemetry: Vec<Telemetry>,
}

struct Pilot<'a> {
    s: &'a DescentSettings,
    w: &'a World<'a>,
    k: &'a Wings,
    mass_kg: f64,
    /// The sink its wheels bear, m/s.
    sink_m_s: f64,
}

/// How a trial ends: where, how fast down, the most lift it used, and the hardest push, m/s².
struct Touch {
    at: State,
    sink_m_s: f64,
    lift: f64,
    push: f64,
}

/// The slowest these wings hold this much up in air this dense, m/s.
pub fn slowest(k: &Wings, mass_kg: f64, g: f64, rho: f64) -> f64 {
    wing_speed(k, mass_kg, g, rho, k.cl_max)
}

fn wing_speed(k: &Wings, mass_kg: f64, g: f64, rho: f64, cl: f64) -> f64 {
    let [v] = crate::sums::run(
        "sse.flight.wing_speed",
        &[mass_kg, g, rho.max(1e-12), cl, k.area_m2],
    );
    v
}

impl Pilot<'_> {
    // plumbing: gravity's inverse square above the ground's own figure, as the rest of the descent has it
    fn g(&self, h: f64) -> f64 {
        let r = self.w.radius_m / (self.w.radius_m + h);
        self.w.gravity_m_s2 * r * r
    }

    fn drag_m2(&self, cl: f64) -> f64 {
        let k = self.k;
        let [d] = crate::sums::run(
            "sse.flight.wing_drag",
            &[k.body_drag_m2, cl, k.area_m2, k.span_m, k.span_efficiency],
        );
        d
    }

    /// The fastest it may be sinking this high up and still pull level.
    fn may_sink(&self, z: f64, g: f64) -> f64 {
        let soft = SOFT * self.sink_m_s;
        let [w] = crate::sums::run(
            "sse.flight.flare",
            &[z.max(0.0), soft, self.k.flare_lift, g.max(1e-9)],
        );
        w
    }

    /// The lift it lands with: what is left of the most when it flies `spare_speed` over the slowest.
    fn landing_lift(&self) -> f64 {
        self.k.cl_max / (self.k.spare_speed * self.k.spare_speed)
    }

    /// Fly from `from` to the ground, `ratio` times faster on the approach than it lands.
    // plumbing: the pilot (what lift to ask for, to reach a speed, a path or a sink rate) and the adding up of the
    // pushes on it, step by step; the drag, the speeds and the flare are blocks
    fn fly(&self, from: State, ratio: f64, mut told: Option<&mut Told>) -> Touch {
        let (k, w, dt) = (self.k, self.w, self.s.step_s);
        let mut a = from;
        let mut cl = self.landing_lift();
        let mut flare = false;
        let (mut most, mut push) = (0.0f64, 0.0f64);
        for _ in 0..self.s.max_steps {
            let (rho, _) = (w.air)(a.h_m.max(w.ground_m));
            let g = self.g(a.h_m);
            let v = a.speed_m_s.max(1.0);
            let q = 0.5 * rho * v * v / self.mass_kg;
            let z = a.h_m - w.ground_m;
            let sink = -v * m::sin(a.gamma);
            let bend = (g - v * v / (w.radius_m + a.h_m)) * m::cos(a.gamma);
            let drag = q * self.drag_m2(cl);
            let wanted = self.may_sink(z, g);
            if !flare && sink >= wanted {
                flare = true;
                {
                    if let Some(t) = told.as_deref_mut() {
                        t.event(
                            &a,
                            "flare",
                            format!(
                                "it pulls level from {z:.0} m up, {v:.0} m/s and {sink:.0} m/s down"
                            ),
                        );
                    }
                }
            }
            let up = {
                if flare {
                    // The pull it takes to stay on it, less where it already sinks slower.
                    let on_it = (sink / wanted).clamp(0.0, 1.0);
                    (bend + (sink - wanted) / SINK_TAU_S + k.flare_lift * g * on_it)
                        / m::cos(a.gamma).max(0.1)
                } else {
                    let want = ratio * wing_speed(k, self.mass_kg, g, rho, self.landing_lift());
                    let dive = ((want - v) / SPEED_TAU_S / g).min(DIVE);
                    let sine = (-drag / g - dive).clamp(-STEEPEST, 0.0);
                    let path = m::atan2(sine, m::sqrt(1.0 - sine * sine));
                    // No harder than it pulls level.
                    let most = k.flare_lift * g;
                    bend + (v * (path - a.gamma) / PATH_TAU_S).clamp(-most, most)
                }
            };
            cl = (up / (q * k.area_m2).max(1e-9)).clamp(0.0, k.cl_max);
            let lift = q * cl * k.area_m2;
            push = push.max(m::hypot(lift, drag));
            if flare {
                most = most.max(cl);
            }
            if let Some(t) = told.as_deref_mut() {
                let every = if flare { CLOSE_S } else { self.s.telemetry_s };
                t.line(
                    self,
                    &a,
                    z,
                    drag,
                    cl,
                    every,
                    if flare { "flare" } else { "glide" },
                );
            }
            let drag = q * self.drag_m2(cl);
            let next = State {
                flown_s: a.flown_s + dt,
                h_m: a.h_m - sink * dt,
                speed_m_s: (v + (-drag - g * m::sin(a.gamma)) * dt).max(0.0),
                gamma: (a.gamma + (lift - bend) / v * dt).clamp(-1.5, 1.5),
                x_m: a.x_m + v * m::cos(a.gamma) * w.radius_m / (w.radius_m + a.h_m) * dt,
            };
            a = next;
            if a.h_m <= w.ground_m {
                break;
            }
        }
        Touch {
            at: a,
            sink_m_s: (-a.speed_m_s * m::sin(a.gamma)).max(0.0),
            lift: most,
            push,
        }
    }

    /// A steady approach at this speed, low over the ground, and its height.
    // plumbing: the slope whose sine is the drag over the weight
    fn steady(&self, ratio: f64) -> State {
        let (w, k) = (self.w, self.k);
        let (rho, _) = (w.air)(w.ground_m);
        let g = self.g(w.ground_m);
        let cl = self.landing_lift();
        let v = ratio * wing_speed(k, self.mass_kg, g, rho, cl);
        let drag = 0.5 * rho * v * v * self.drag_m2(cl / (ratio * ratio)) / self.mass_kg;
        let sine = (drag / g).min(STEEPEST);
        let mut high = 1.0;
        while self.may_sink(high, g) < 1.3 * v * sine && high < 1.0e6 {
            high *= 1.5;
        }
        State {
            flown_s: 0.0,
            h_m: w.ground_m + high,
            speed_m_s: v,
            gamma: -m::atan2(sine, m::sqrt(1.0 - sine * sine)),
            x_m: 0.0,
        }
    }

    /// The gentlest approach it can still pull out of, landing no slower than it means to.
    fn approach(&self) -> (f64, State) {
        let mut best: Option<(f64, f64, State)> = None;
        for ratio in APPROACHES {
            let from = self.steady(ratio);
            let end = self.fly(from, ratio, None);
            // Lift still in hand as it pulls, and landing no slower than it means to.
            let landing = from.speed_m_s / ratio;
            if end.sink_m_s <= 2.0 * SOFT * self.sink_m_s
                && end.lift < 0.98 * self.k.cl_max
                && end.at.speed_m_s >= 0.99 * landing
            {
                return (ratio, from);
            }
            if best.as_ref().is_none_or(|b| end.sink_m_s < b.0) {
                best = Some((end.sink_m_s, ratio, from));
            }
        }
        let (_, ratio, from) = best.expect("several are tried");
        (ratio, from)
    }

    /// The roll: its nose comes down, then its brakes come on.
    // plumbing: the brakes' and the air's slowing added up step by step; the brakes' share is the pack's
    fn roll(&self, from: State, told: &mut Told) -> (State, f64) {
        let (w, k, dt) = (self.w, self.k, self.s.step_s);
        let (rho, _) = (w.air)(w.ground_m);
        let g = self.g(w.ground_m);
        let mut a = State {
            h_m: w.ground_m,
            gamma: 0.0,
            ..from
        };
        let mut braking = false;
        while a.speed_m_s > 0.0 && a.flown_s - from.flown_s < 3600.0 {
            let since = a.flown_s - from.flown_s;
            let left = (1.0 - since / k.brakes_after_s.max(1e-3)).max(0.0);
            let cl = self.landing_lift() * left;
            if left <= 0.0 && !braking {
                braking = true;
                told.event(
                    &a,
                    "brakes",
                    format!("nose down and brakes on at {:.0} m/s", a.speed_m_s),
                );
            }
            let drag = 0.5 * rho * a.speed_m_s * a.speed_m_s * self.drag_m2(cl) / self.mass_kg;
            told.line(self, &a, 0.0, drag, cl, CLOSE_S, "roll");
            let slows = drag + if braking { k.brakes * g } else { 0.0 };
            let v = (a.speed_m_s - slows * dt).max(0.0);
            a.x_m += 0.5 * (a.speed_m_s + v) * dt;
            a.speed_m_s = v;
            a.flown_s += dt;
        }
        told.next_s = 0.0;
        told.line(self, &a, 0.0, 0.0, 0.0, CLOSE_S, "roll");
        (a, a.x_m - from.x_m)
    }
}

/// What is written down on the way.
struct Told {
    next_s: f64,
    events: Vec<DescentEvent>,
    lines: Vec<Telemetry>,
}
impl Told {
    fn event(&mut self, a: &State, kind: &str, text: String) {
        self.events.push(DescentEvent {
            t_s: a.flown_s,
            kind: kind.into(),
            text,
        });
        // The film finds its cuts by the phase: say it at once.
        self.next_s = a.flown_s;
    }
    #[allow(clippy::too_many_arguments)]
    fn line(&mut self, p: &Pilot, a: &State, z: f64, drag: f64, cl: f64, every: f64, phase: &str) {
        if a.flown_s < self.next_s {
            return;
        }
        self.next_s = a.flown_s + every;
        let [nose] = crate::sums::run("sse.flight.wing_angle", &[cl, p.k.area_m2, p.k.span_m]);
        self.lines.push(Telemetry {
            t_s: a.flown_s,
            altitude_m: z.max(0.0),
            speed_m_s: a.speed_m_s,
            vertical_m_s: a.speed_m_s * m::sin(a.gamma),
            downrange_km: a.x_m / 1000.0,
            decel_g: drag / G0,
            heat_w_cm2: 0.0,
            phase: phase.into(),
            thrust: 0.0,
            nose_up_deg: Some(nose.to_degrees()),
        });
    }
}

/// Whether the wings take over here: slower than sound, or slow enough that they soon must.
pub fn takes_over(k: &Wings, w: &World, mass_kg: f64, speed: f64, sound: f64) -> bool {
    let (rho, _) = (w.air)(w.ground_m);
    rho > 0.0 && (speed < sound || speed < 2.0 * slowest(k, mass_kg, w.gravity_m_s2, rho))
}

// plumbing: whether a touch is a whole one, by its limits, and how fast it goes along the ground (geometry); flown above
/// Bring it in from `from`: glide, flare, touch and roll to a stop.
pub fn bring_in(
    s: &DescentSettings,
    w: &World,
    k: &Wings,
    mass_kg: f64,
    sink_m_s: f64,
    from: State,
) -> Down {
    let p = Pilot {
        s,
        w,
        k,
        mass_kg,
        sink_m_s,
    };
    let (ratio, steady) = p.approach();
    let mut told = Told {
        next_s: from.flown_s,
        events: vec![],
        lines: vec![],
    };
    told.event(
        &from,
        "glide",
        format!(
            "it noses over and glides from {:.1} km, {:.0} m/s",
            (from.h_m - w.ground_m) / 1000.0,
            from.speed_m_s
        ),
    );
    let end = p.fly(from, ratio, Some(&mut told));
    let v = end.at.speed_m_s * m::cos(end.at.gamma);
    let on = end.at.h_m <= w.ground_m;
    let whole = on && end.sink_m_s <= 3.0 * sink_m_s && v <= k.wheels_speed_m_s;
    let (at, distance_m) = if whole {
        told.event(
            &end.at,
            "touchdown",
            format!(
                "wheels down at {v:.0} m/s, {:.1} m/s of it downward",
                end.sink_m_s
            ),
        );
        let (a, d) = p.roll(end.at, &mut told);
        told.event(&a, "stopped", format!("stopped after rolling {d:.0} m"));
        (a, d)
    } else {
        (end.at, 0.0)
    };
    let (rho, _) = (w.air)(w.ground_m);
    Down {
        at,
        sink_m_s: end.sink_m_s,
        peak_g: end.push / G0,
        roll: Roll {
            speed_m_s: v,
            distance_m,
            seconds: at.flown_s - end.at.flown_s,
            wheels_speed_m_s: k.wheels_speed_m_s,
            slowest_m_s: slowest(k, mass_kg, w.gravity_m_s2, rho),
            approach_m_s: steady.speed_m_s,
            approach_deg: -steady.gamma.to_degrees(),
        },
        events: told.events,
        telemetry: told.lines,
    }
}
