//! Two craft on one line (AT2): one held by another with line let out
//! between their doors, the two turning together about the centre of mass
//! they share. The line is the mount's own let-out ([`crate::states`]); this
//! says how long it is at a second, how fast the pair turns, how far round
//! it has come, and so where each craft is and what the line has to hold.
//!
//! **What stays the same is the angular momentum.** The craft's thrusters
//! put it in over a stated time and take it out again; line let out or taken
//! in while they turn changes only how it is spread, so the turn slows or
//! quickens by itself. Every law is a block of `formulas/ship.json`:
//! [`PAIR_INERTIA`], [`TURN_MOMENTUM`], [`TURN_RATE`], [`LINE_PULL`],
//! [`LINE_STRENGTH`] and the lever of the states ([`crate::states::lever`]).
//!
//! **How they hang.** A line can only pull along itself, so with line out
//! each craft swings until its door, its centre of mass and the line are in
//! one straight line. Docked, they stand as their berth has them. Between
//! the two the swing is taken up over the first of the line, twice what the
//! doors stand to the side of it, so that the line is never asked to be
//! shorter than it is.
//!
//! Frames: everything here is in the carrier's build frame as it stands
//! docked and not turning, from the carrier's middle, metres.

use crate::kepler::{add, cross, dot, norm, scale, sub, V3};
use crate::states::lever;
use crate::sums::run;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use std::f64::consts::PI;

pub const PAIR_INERTIA: &str = "sse.ship.pair_inertia";
pub const TURN_MOMENTUM: &str = "sse.ship.turn_momentum";
pub const JOIN_MOMENTUM: &str = "sse.ship.join_momentum";
pub const TURN_RATE: &str = "sse.ship.turn_rate";
pub const LINE_PULL: &str = "sse.ship.line_pull";
pub const LINE_STRENGTH: &str = "sse.ship.line_strength";

/// The fact on the held craft that holds a [`Pair`].
pub const LINE: &str = "mount.line";

/// Steps an integral is taken in between two changes of pace (even: Simpson's rule).
const STEPS: usize = 256;

/// A figure on its way from one value to another, slow at both ends.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ramp {
    pub from: f64,
    pub to: f64,
    pub start_s: i64,
    pub over_s: f64,
}

impl Ramp {
    pub fn still(v: f64, at_s: i64) -> Ramp {
        Ramp {
            from: v,
            to: v,
            start_s: at_s,
            over_s: 0.0,
        }
    }
    /// Seconds from `zero_s` to its start. Dates are only ever taken from
    /// each other: at a universe's age a double can't tell one second from the next.
    fn start(&self, zero_s: i64) -> f64 {
        (self.start_s - zero_s) as f64
    }
    fn share(&self, zero_s: i64, x: f64) -> f64 {
        let x = x - self.start(zero_s);
        if self.over_s <= 0.0 || x >= self.over_s {
            return if x < 0.0 { 0.0 } else { 1.0 };
        }
        (x / self.over_s).max(0.0)
    }
    /// The value `x` seconds after `zero_s`.
    fn at(&self, zero_s: i64, x: f64) -> f64 {
        let k = self.share(zero_s, x);
        self.from + (self.to - self.from) * k * k * (3.0 - 2.0 * k)
    }
    /// How fast it changes, a second.
    fn pace(&self, zero_s: i64, x: f64) -> f64 {
        let k = self.share(zero_s, x);
        if self.over_s <= 0.0 {
            return 0.0;
        }
        (self.to - self.from) * 6.0 * k * (1.0 - k) / self.over_s
    }
    /// Seconds from `zero_s` to its end.
    fn end(&self, zero_s: i64) -> f64 {
        self.start(zero_s) + self.over_s
    }
}

/// One craft on the line, measured from its build, in its own frame from its middle.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct End {
    pub mass_kg: f64,
    /// Its centre of mass.
    pub mass_at_m: V3,
    /// The door the line is made fast at.
    pub door_m: V3,
    /// Its radius of gyration about the line the pair turns about.
    pub gyration_m: f64,
    /// The middles of the rooms people live in, for what is felt there; with
    /// none, what is felt is told at the centre of mass.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rooms_m: Vec<V3>,
}

/// What the line is made of.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Made {
    pub name: String,
    /// Strength over density, J/kg.
    pub strength_j_kg: f64,
    pub kg_m: f64,
}

/// Two craft on one line.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pair {
    pub on: End,
    pub held: End,
    /// The held craft's berth: its middle, and its x and y, in the carrier's frame.
    pub at_m: V3,
    pub x: V3,
    pub y: V3,
    pub made: Made,
    /// Line out, m.
    pub line: Ramp,
    /// Angular momentum about the shared centre of mass, kg m2/s.
    pub momentum: Ramp,
    /// The line they turn about, once they have turned.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub axis: Option<V3>,
    /// Turns made by `from_s`.
    #[serde(default)]
    pub turns: f64,
    pub from_s: i64,
}

/// How one of the two stands: its middle from the carrier's docked middle, its build's x and y, and how its middle moves.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stands {
    pub middle_m: V3,
    pub axes: [V3; 3],
    pub v_m_s: V3,
}

/// One of the two as it hangs, before the turn is put on: from the centre of mass they share.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Hung {
    pub middle_m: V3,
    pub x: V3,
    pub y: V3,
    /// Its end of the line.
    pub door_m: V3,
}

/// A row of the pair's motion for a picture, which puts the turn on itself.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Moment {
    /// Seconds after the first row.
    pub after_s: f64,
    pub on: Hung,
    pub held: Hung,
    pub line_m: f64,
    pub turns: f64,
    pub hz: f64,
}

/// The figures of a moment.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Figures {
    pub line_m: f64,
    pub apart_m: f64,
    pub rpm: f64,
    /// Each one's centre of mass from the line they turn about.
    pub on_m: f64,
    pub held_m: f64,
    /// What is felt in the room of each that is farthest out, or at its centre of mass where no rooms are told.
    pub on_m_s2: f64,
    pub held_m_s2: f64,
    /// Speed each goes at when the line is let go, m/s.
    pub on_m_s: f64,
    pub held_m_s: f64,
    pub pull_n: f64,
    pub strength_n: f64,
    pub blocks: [&'static str; 7],
}

fn unit(a: V3) -> Option<V3> {
    let n = norm(a);
    (n.is_finite() && n > 0.0).then(|| scale(a, 1.0 / n))
}

/// A turn about a unit axis.
#[derive(Clone, Copy)]
struct Turn {
    k: V3,
    s: f64,
    c: f64,
}
impl Turn {
    // plumbing: a turn about a line (geometry)
    fn about(k: V3, rad: f64) -> Turn {
        Turn {
            k,
            s: m::sin(rad),
            c: m::cos(rad),
        }
    }
    fn of(&self, p: V3) -> V3 {
        add(
            add(scale(p, self.c), scale(cross(self.k, p), self.s)),
            scale(self.k, dot(self.k, p) * (1.0 - self.c)),
        )
    }
    /// `share` of the way from `a` to the unit way `to`. Two that lie opposite have no one way round; a square one is taken.
    // plumbing: the turn that takes one way to another (geometry)
    fn toward(a: V3, to: V3, share: f64) -> Turn {
        let none = Turn {
            k: to,
            s: 0.0,
            c: 1.0,
        };
        let Some(a) = unit(a) else { return none };
        let x = cross(a, to);
        let k = unit(x).or_else(|| {
            let side = if to[0].abs() < 0.9 {
                [1.0, 0.0, 0.0]
            } else {
                [0.0, 1.0, 0.0]
            };
            (dot(a, to) < 0.0).then(|| unit(cross(to, side))).flatten()
        });
        match k {
            Some(k) => Turn::about(k, share * m::atan2(norm(x), dot(a, to))),
            None => none,
        }
    }
}

impl Pair {
    pub fn check(&self) -> Result<(), String> {
        for (who, e) in [("on", &self.on), ("held", &self.held)] {
            if !(e.mass_kg.is_finite() && e.mass_kg > 0.0) {
                return Err(format!("{who}: a mass above zero is needed"));
            }
            if !(e.gyration_m.is_finite() && e.gyration_m >= 0.0) {
                return Err(format!("{who}: gyration_m must be zero or more"));
            }
            if !e
                .mass_at_m
                .iter()
                .chain(&e.door_m)
                .chain(e.rooms_m.iter().flatten())
                .all(|x| x.is_finite())
            {
                return Err(format!("{who}: mass_at_m, door_m and rooms_m are metres"));
            }
        }
        for (what, v) in [
            ("let_out_m", self.line.to),
            ("strength_j_kg", self.made.strength_j_kg),
            ("kg_m", self.made.kg_m),
        ] {
            if !(v.is_finite() && v >= 0.0) {
                return Err(format!("{what} must be zero or more"));
            }
        }
        if self.line.to > crate::states::MAX_LET_OUT_M {
            return Err(format!(
                "let_out_m must be {} or less",
                crate::states::MAX_LET_OUT_M
            ));
        }
        for r in [&self.line, &self.momentum] {
            if !(r.to.is_finite() && (0.0..=crate::states::MAX_CHANGE_S).contains(&r.over_s)) {
                return Err(format!(
                    "a change takes from 0 to {} seconds",
                    crate::states::MAX_CHANGE_S
                ));
            }
        }
        if self.held_axes().is_none() || unit(self.between()).is_none() {
            return Err("the two centres of mass must stand apart".into());
        }
        Ok(())
    }

    fn held_axes(&self) -> Option<[V3; 3]> {
        let x = unit(self.x)?;
        let y = unit(sub(self.y, scale(x, dot(x, self.y))))?;
        Some([x, y, cross(x, y)])
    }
    /// The held craft's own direction, in the carrier's frame as docked.
    fn docked(&self, p: V3) -> V3 {
        let [x, y, z] =
            self.held_axes()
                .unwrap_or([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]);
        add(add(scale(x, p[0]), scale(y, p[1])), scale(z, p[2]))
    }
    /// From the carrier's centre of mass to the held one's, docked.
    fn between(&self) -> V3 {
        sub(
            add(self.at_m, self.docked(self.held.mass_at_m)),
            self.on.mass_at_m,
        )
    }
    /// The centre of mass they share, from the carrier's middle. Nothing between the two moves it.
    pub fn centre_m(&self) -> V3 {
        let (r, _) = lever(1.0, self.on.mass_kg, self.held.mass_kg);
        add(self.on.mass_at_m, scale(self.between(), r))
    }

    /// How each has swung with `line_m` out, and how far apart their centres of mass then are.
    // plumbing: where two doors and a taut line between them put two craft (geometry)
    fn hang(&self, line_m: f64) -> (Turn, Turn, V3, f64) {
        let d0 = self.between();
        let along = unit(d0).unwrap_or([1.0, 0.0, 0.0]);
        let a = sub(self.on.door_m, self.on.mass_at_m);
        let b = self.docked(sub(self.held.door_m, self.held.mass_at_m));
        let aside = |p: V3| norm(sub(p, scale(along, dot(p, along))));
        let reach = 2.0 * (aside(a) + aside(b));
        let k = if reach > 0.0 {
            (line_m / reach).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let share = k * k * (3.0 - 2.0 * k);
        let on = Turn::toward(a, along, share);
        let held = Turn::toward(scale(b, -1.0), along, share);
        // The doors stand the line and their docked gap apart; the rest of the way is the two craft.
        let gap = norm(sub(add(d0, b), a));
        let w = sub(held.of(b), on.of(a));
        let side = aside(w);
        let l = line_m + gap;
        let apart = m::sqrt((l * l - side * side).max(0.0)) - dot(w, along);
        (on, held, along, apart)
    }

    /// Both as they hang with `line_m` out, from the centre of mass they share.
    fn hung(&self, line_m: f64) -> (Hung, Hung) {
        let (on, held, along, apart) = self.hang(line_m);
        let (r_on, r_held) = lever(apart, self.on.mass_kg, self.held.mass_kg);
        let put = |mass: V3, e: &End, own: &dyn Fn(V3) -> V3| {
            let middle_m = sub(mass, own(e.mass_at_m));
            Hung {
                middle_m,
                x: own([1.0, 0.0, 0.0]),
                y: own([0.0, 1.0, 0.0]),
                door_m: add(middle_m, own(e.door_m)),
            }
        };
        (
            put(scale(along, -r_on), &self.on, &|p| on.of(p)),
            put(scale(along, r_held), &self.held, &|p| {
                held.of(self.docked(p))
            }),
        )
    }

    /// How far apart the two centres of mass go round, with `line_m` out: all
    /// of the way between them when they turn end over end, and none when they
    /// stand side by side along the line they turn about, like two wheels on
    /// one axle.
    fn round_m(&self, line_m: f64) -> f64 {
        let (_, _, along, apart) = self.hang(line_m);
        match self.axis.map(|k| (k, dot(k, along))) {
            Some((k, on)) if on.abs() > 1e-9 => apart * norm(sub(along, scale(k, on))),
            _ => apart,
        }
    }

    fn inertia(&self, apart_m: f64) -> f64 {
        let [i] = run(
            PAIR_INERTIA,
            &[
                self.on.mass_kg,
                self.held.mass_kg,
                apart_m,
                self.on.gyration_m,
                self.held.gyration_m,
            ],
        );
        i
    }
    /// The angular momentum that turns them at `rpm` with `line_m` out.
    pub fn momentum_for(&self, rpm: f64, line_m: f64) -> f64 {
        let [h] = run(
            TURN_MOMENTUM,
            &[rpm / 60.0, self.inertia(self.round_m(line_m))],
        );
        h
    }
    /// Seconds from `from_s` to `t`: what everything below is worked out in.
    fn x(&self, t: i64) -> f64 {
        (t - self.from_s) as f64
    }
    fn line_x(&self, x: f64) -> f64 {
        self.line.at(self.from_s, x)
    }
    /// How much line is out at `t`.
    pub fn line_m(&self, t: i64) -> f64 {
        self.line_x(self.x(t))
    }
    /// Turns a second at `t`.
    pub fn hz(&self, t: i64) -> f64 {
        self.hz_x(self.x(t))
    }
    fn hz_x(&self, x: f64) -> f64 {
        let h = self.momentum.at(self.from_s, x);
        if h == 0.0 {
            return 0.0;
        }
        let [n] = run(TURN_RATE, &[h, self.inertia(self.round_m(self.line_x(x)))]);
        n
    }
    /// When nothing changes any more.
    fn settled_x(&self) -> f64 {
        self.line
            .end(self.from_s)
            .max(self.momentum.end(self.from_s))
    }
    /// How long after `t` things still change.
    pub fn left_s(&self, t: i64) -> f64 {
        (self.settled_x() - self.x(t)).max(0.0)
    }

    /// Turns made between `a` and `b`, by Simpson's rule between each change of pace.
    fn turned(&self, a: f64, b: f64) -> f64 {
        let mut stops = vec![a, b];
        for r in [&self.line, &self.momentum] {
            stops.extend(
                [r.start(self.from_s), r.end(self.from_s)]
                    .into_iter()
                    .filter(|x| *x > a && *x < b),
            );
        }
        stops.order_by(f64::total_cmp);
        let mut sum = 0.0;
        for w in stops.windows(2) {
            let (p, q) = (w[0], w[1]);
            if q <= p {
                continue;
            }
            // Within one stretch the figures run on without a break, so its ends are read just inside it.
            if p >= self.settled_x() {
                sum += self.hz_x(q) * (q - p);
                continue;
            }
            let h = (q - p) / STEPS as f64;
            let mut s = self.hz_x(p) + self.hz_x(q);
            for i in 1..STEPS {
                s += self.hz_x(p + h * i as f64) * if i % 2 == 1 { 4.0 } else { 2.0 };
            }
            sum += s * h / 3.0;
        }
        sum
    }
    /// Turns made by `t`, whole ones and all.
    pub fn turns_at(&self, t: i64) -> f64 {
        self.turns_x(self.x(t))
    }
    fn turns_x(&self, x: f64) -> f64 {
        if x <= 0.0 {
            return self.turns;
        }
        self.turns + self.turned(0.0, x)
    }

    /// The carrier and the held craft at `t`.
    pub fn stands(&self, t: i64) -> (Stands, Stands) {
        self.stands_x(self.x(t))
    }
    fn stands_x(&self, x: f64) -> (Stands, Stands) {
        let (l, turns) = (self.line_x(x), self.turns_x(x));
        let (on, held) = self.hung(l);
        let axis = self.axis.unwrap_or([0.0, 0.0, 1.0]);
        let whole = turns - m::floor(turns);
        let round = Turn::about(axis, whole * 2.0 * PI);
        // How the line running out carries each along, from the places a moment's line apart.
        let pace = self.line.pace(self.from_s, x);
        let carried = |of: &dyn Fn(&(Hung, Hung)) -> V3| {
            if pace == 0.0 {
                return [0.0; 3];
            }
            let e = (1e-4 * l).max(1e-4);
            let (lo, hi) = ((l - e).max(0.0), l + e);
            scale(
                sub(of(&self.hung(hi)), of(&self.hung(lo))),
                pace / (hi - lo),
            )
        };
        let spin = scale(axis, 2.0 * PI * self.hz_x(x));
        let put = |h: &Hung, dp: V3| {
            let at = round.of(h.middle_m);
            let (x, y) = (round.of(h.x), round.of(h.y));
            Stands {
                middle_m: add(self.centre_m(), at),
                axes: [x, y, cross(x, y)],
                v_m_s: add(round.of(dp), cross(spin, at)),
            }
        };
        (
            put(&on, carried(&|h| h.0.middle_m)),
            put(&held, carried(&|h| h.1.middle_m)),
        )
    }

    /// The motion from `t` until nothing changes, for a picture to follow between readings: `rows` rows, or one when nothing is changing.
    pub fn motion(&self, t: i64, rows: usize) -> Vec<Moment> {
        let (from, left) = (self.x(t), self.left_s(t));
        let n = if left > 0.0 && rows > 1 { rows - 1 } else { 0 };
        let mut turns = self.turns_x(from);
        let mut last = from;
        (0..=n)
            .map(|i| {
                let after_s = if n == 0 {
                    0.0
                } else {
                    left * i as f64 / n as f64
                };
                let x = from + after_s;
                turns += self.turned(last, x);
                last = x;
                let line_m = self.line_x(x);
                let (on, held) = self.hung(line_m);
                Moment {
                    after_s,
                    on,
                    held,
                    line_m,
                    turns,
                    hz: self.hz_x(x),
                }
            })
            .collect()
    }

    /// How far from the line they turn about one's people are: its room
    /// farthest out, or `mass_m`, its centre of mass, where none is told.
    fn people_m(&self, e: &End, h: &Hung, mass_m: f64) -> f64 {
        let k = self.axis.unwrap_or([0.0, 0.0, 1.0]);
        let z = cross(h.x, h.y);
        e.rooms_m
            .iter()
            .map(|r| {
                let p = add(
                    h.middle_m,
                    add(add(scale(h.x, r[0]), scale(h.y, r[1])), scale(z, r[2])),
                );
                norm(sub(p, scale(k, dot(k, p))))
            })
            .reduce(f64::max)
            .unwrap_or(mass_m)
    }

    pub fn figures(&self, t: i64) -> Figures {
        self.figures_x(self.x(t))
    }
    /// The figures once nothing changes any more, or at `t` if that is later.
    pub fn figures_in_the_end(&self, t: i64) -> Figures {
        self.figures_x(self.settled_x().max(self.x(t)))
    }
    fn figures_x(&self, x: f64) -> Figures {
        let line_m = self.line_x(x);
        let (_, _, _, apart) = self.hang(line_m);
        let (on_m, held_m) = lever(self.round_m(line_m), self.on.mass_kg, self.held.mass_kg);
        let hz = self.hz_x(x);
        let [pull_n] = run(LINE_PULL, &[self.on.mass_kg, hz, on_m]);
        let [strength_n] = run(LINE_STRENGTH, &[self.made.strength_j_kg, self.made.kg_m]);
        let felt = |r: f64| crate::states::felt_gravity(hz * 60.0, r);
        let (a, b) = self.stands_x(x);
        let (on, held) = self.hung(line_m);
        Figures {
            line_m,
            apart_m: apart,
            rpm: hz * 60.0,
            on_m,
            held_m,
            on_m_s2: felt(self.people_m(&self.on, &on, on_m)),
            held_m_s2: felt(self.people_m(&self.held, &held, held_m)),
            on_m_s: norm(a.v_m_s),
            held_m_s: norm(b.v_m_s),
            pull_n,
            strength_n,
            blocks: [
                PAIR_INERTIA,
                TURN_MOMENTUM,
                TURN_RATE,
                LINE_PULL,
                LINE_STRENGTH,
                crate::states::SPIN_LEVER,
                crate::states::SPIN_GRAVITY,
            ],
        }
    }

    /// The same pair as it is at `t`, to be told something new from there.
    fn from(&self, t: i64) -> Pair {
        Pair {
            turns: self.turns_at(t),
            from_s: t,
            ..self.clone()
        }
    }
    /// The two joined at `t` while the carrier turned `hz` times a second about
    /// `axis` in its own frame, the held one having matched it: going round
    /// with the carrier's port, and turning with it. What they brought is what
    /// they keep, so from then they turn about the mass they share.
    pub fn joined(&self, t: i64, hz: f64, axis: V3) -> Pair {
        let (axis, hz) = match unit(axis) {
            Some(k) if hz < 0.0 => (scale(k, -1.0), -hz),
            Some(k) => (k, hz),
            None => ([0.0, 0.0, 1.0], 0.0),
        };
        let turning = Pair {
            axis: Some(axis),
            ..self.clone()
        };
        let apart = turning.round_m(self.line_m(t));
        let [h] = run(
            JOIN_MOMENTUM,
            &[
                self.on.mass_kg,
                self.on.gyration_m,
                hz,
                self.held.mass_kg,
                self.held.gyration_m,
                hz,
                apart,
                2.0 * PI * hz * apart,
            ],
        );
        Pair {
            momentum: Ramp::still(h, t),
            ..turning.from(t)
        }
    }
    /// Told at `t` to have `to_m` of line out `over_s` seconds on.
    pub fn let_out(&self, t: i64, to_m: f64, over_s: f64) -> Pair {
        Pair {
            line: Ramp {
                from: self.line_m(t),
                to: to_m,
                start_s: t,
                over_s,
            },
            ..self.from(t)
        }
    }
    /// Told at `t` to be turning at `rpm` in `over_s` seconds, about `axis` when they have never turned.
    pub fn turn(&self, t: i64, rpm: f64, over_s: f64, axis: V3) -> Pair {
        let x = self.x(t);
        Pair {
            momentum: Ramp {
                from: self.momentum.at(self.from_s, x),
                to: self.momentum_for(rpm, self.line_x(x + over_s)),
                start_s: t,
                over_s,
            },
            axis: self.axis.or_else(|| Some(self.square(axis))),
            ..self.from(t)
        }
    }
    /// The direction square to the line between them that is nearest `to`.
    pub fn square(&self, to: V3) -> V3 {
        let along = unit(self.between()).unwrap_or([1.0, 0.0, 0.0]);
        [to, [0.0, 0.0, 1.0], [0.0, 1.0, 0.0]]
            .into_iter()
            .filter_map(unit)
            .map(|d| sub(d, scale(along, dot(d, along))))
            .find(|d| norm(*d) > 0.1)
            .and_then(unit)
            .unwrap_or([0.0, 0.0, 1.0])
    }
}

#[cfg(test)]
#[path = "pair_tests.rs"]
mod tests;
