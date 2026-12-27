//! How a craft stands: the heading it holds, and where a carried one sits on
//! its carrier (compound ships, AT-piece 1).
//!
//! A build has its own frame, its origin at its middle (the middle of its size,
//! where its flight log has it): x forward, y to starboard, z up, metres. Two facts say where that frame is:
//!
//! | Fact | On | Meaning |
//! |---|---|---|
//! | `construct.heading` | a free craft | `{of, x, y}`: which way its x and y point, in the frame `of` it holds to |
//! | `mount.berth` | a carried one | `{at_m, x, y, out}`: where its middle is, from its carrier's middle, and which way its x and y point, in its carrier's frame, and the way it leaves |
//!
//! `of` is `orbit` (first axis straight out from the world, second along the
//! flight, third to the pole of the orbit), `star` (first axis to the star,
//! third as near the system's pole as that allows) or `sky` (the system's own
//! axes, held still against the stars). A craft with no heading is left to
//! hang as its shape settles, which the picture works out from its size.
//! A heading may carry a `turn`: the craft goes round a line of its own at a
//! steady rate, as one does that was let go while it turned with another
//! (AT2), until it is told to hold still.
//!
//! The screen that attaches two craft measures the berth from their builds;
//! the kernel only turns and adds. Nothing here is physics: it is where
//! things are.

use sse_core::cbor::Value;
use sse_core::math as m;
use std::collections::BTreeMap;

pub const HEADING: &str = "construct.heading";
pub const BERTH: &str = "mount.berth";

pub type V3 = [f64; 3];

/// What a heading is held against.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HeldTo {
    Orbit,
    Star,
    Sky,
}

impl HeldTo {
    pub fn word(self) -> &'static str {
        match self {
            HeldTo::Orbit => "orbit",
            HeldTo::Star => "star",
            HeldTo::Sky => "sky",
        }
    }
    fn parse(s: &str) -> Option<HeldTo> {
        [HeldTo::Orbit, HeldTo::Star, HeldTo::Sky]
            .into_iter()
            .find(|h| h.word() == s)
    }
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn unit(a: V3) -> Option<V3> {
    let n = dot(a, a).sqrt();
    (n.is_finite() && n > 0.0).then(|| [a[0] / n, a[1] / n, a[2] / n])
}

/// Three directions square to each other: a frame's x, y and z in another.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Axes(pub [V3; 3]);

impl Axes {
    /// From x and y: made unit length, y made square to x. None when they
    /// are no direction or lie along one line.
    pub fn of(x: V3, y: V3) -> Option<Axes> {
        let x = unit(x)?;
        let k = dot(x, unit(y)?);
        let y0 = unit(y)?;
        let sq = [y0[0] - k * x[0], y0[1] - k * x[1], y0[2] - k * x[2]];
        if dot(sq, sq) < 1e-12 {
            return None;
        }
        let y = unit(sq)?;
        let z = [
            x[1] * y[2] - x[2] * y[1],
            x[2] * y[0] - x[0] * y[2],
            x[0] * y[1] - x[1] * y[0],
        ];
        Some(Axes([x, y, z]))
    }
    /// A direction or a place given in this frame, in the outer one.
    pub fn turn(&self, p: V3) -> V3 {
        let [x, y, z] = self.0;
        [0, 1, 2].map(|i| x[i] * p[0] + y[i] * p[1] + z[i] * p[2])
    }
}

/// The heading a free craft holds.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Heading {
    pub of: HeldTo,
    pub x: V3,
    pub y: V3,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turn: Option<Turning>,
}

/// A turn about a line of the craft's own, its x and y as given at `from_s`:
/// steady, or on its way over `over_s` from `from_hz` to `hz` at an even pace.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Turning {
    /// Turns a second.
    pub hz: f64,
    /// The line, in the craft's own frame; it goes round it right-handed.
    pub axis: V3,
    #[serde(default)]
    pub from_s: i64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub from_hz: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub over_s: f64,
}
#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_zero(x: &f64) -> bool {
    *x == 0.0
}
impl Turning {
    /// How fast it turns `dt` seconds on.
    fn hz_at(&self, dt: f64) -> f64 {
        if self.over_s > 0.0 && dt < self.over_s {
            self.from_hz + (self.hz - self.from_hz) * dt / self.over_s
        } else {
            self.hz
        }
    }
    /// How far round it goes in `dt` seconds.
    fn turns(&self, dt: f64) -> f64 {
        let up = dt.min(self.over_s.max(0.0));
        let mean = if up > 0.0 {
            (self.from_hz + self.hz_at(up)) / 2.0
        } else {
            0.0
        };
        mean * up + self.hz * (dt - up)
    }
}

/// What a free craft is told of the way it points and turns.
#[derive(Clone, Copy, Debug, Default)]
pub struct Told {
    pub heading: Option<Heading>,
    pub hz: Option<f64>,
    /// What it turns at now, where its heading does not say.
    pub from_hz: Option<f64>,
    pub axis: Option<V3>,
    pub over_s: f64,
}
impl Told {
    /// The heading it then holds, from the one it held.
    pub fn made(&self, had: Option<Heading>, at_s: i64) -> Result<Heading, String> {
        let base = self
            .heading
            .or(had.map(|h| h.at(at_s)))
            .ok_or("heading: it holds none yet, so say how it stands")?;
        let own = base
            .axes()
            .ok_or("heading: x and y are directions, not along one line")?;
        for (what, x) in [
            ("rpm", self.hz.unwrap_or(0.0)),
            ("from_rpm", self.from_hz.unwrap_or(0.0)),
            ("over_s", self.over_s),
        ] {
            if !(x.is_finite() && x >= 0.0) {
                return Err(format!("{what} must be zero or more"));
            }
        }
        let Some(hz) = self.hz else {
            return Ok(Heading {
                turn: if self.heading.is_some() {
                    None
                } else {
                    base.turn
                },
                ..base
            });
        };
        let now = had.and_then(|h| h.spin(at_s));
        let from_hz = now.map(|s| s.hz).or(self.from_hz).unwrap_or(0.0);
        // A spin keeps by itself about the third way of the frame: its orbit's pole.
        let axis = now
            .map(|s| s.axis)
            .or(self.axis)
            .unwrap_or(own.0.map(|a| a[2]));
        unit(axis).ok_or("axis is a direction")?;
        let still = hz == 0.0 && (self.over_s == 0.0 || from_hz == 0.0);
        Ok(Heading {
            turn: (!still).then_some(Turning {
                hz,
                axis,
                from_s: at_s,
                from_hz: if self.over_s > 0.0 { from_hz } else { 0.0 },
                over_s: self.over_s,
            }),
            ..base
        })
    }
}

/// `p` turned about the unit way `k` by `turns` whole turns.
// plumbing: a point turned about a line (geometry)
fn about(k: V3, turns: f64, p: V3) -> V3 {
    let a = (turns - m::floor(turns)) * 2.0 * std::f64::consts::PI;
    let (s, c) = (m::sin(a), m::cos(a));
    let x = cross(k, p);
    let along = dot(k, p) * (1.0 - c);
    [0, 1, 2].map(|i| p[i] * c + x[i] * s + k[i] * along)
}

/// Where a carried craft sits on its carrier.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Berth {
    pub at_m: V3,
    pub x: V3,
    pub y: V3,
    /// The way it leaves when it is let go.
    pub out: V3,
    /// How it comes in to it, when it was not there at once (AT3).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub come: Option<Coming>,
}

/// An approach: from where the craft stood when it was told to come in, to its
/// berth, over a time. Round its carrier first, to stand clear before the
/// port and the right way up, then straight in. A carrier that turns is
/// matched on the way: at first the craft does not turn at all, and before it
/// starts in it turns with it.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Coming {
    /// Where its middle was and how its x and y pointed, in the carrier's frame as that stood then.
    pub at_m: V3,
    pub x: V3,
    pub y: V3,
    /// How far before the port it lines up.
    pub clear_m: f64,
    pub over_s: f64,
    /// The carrier's own turn: turns a second, about a line in its frame.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turn: Option<Spin>,
    /// When it set out; the word that attaches it says.
    #[serde(default)]
    pub from_s: i64,
}
impl Coming {
    /// The second it is there.
    pub fn there_s(&self) -> i64 {
        self.from_s + m::ceil(self.over_s) as i64
    }
}
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Spin {
    pub hz: f64,
    pub axis: V3,
}
/// Where one coming in is at a moment, in its carrier's frame, before `turns`
/// about the carrier's line is put on; `hz` is how fast that changes.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize)]
pub struct Come {
    pub after_s: f64,
    pub at_m: V3,
    pub x: V3,
    pub y: V3,
    pub turns: f64,
    pub hz: f64,
}
/// The share of an approach that goes on lining up; the rest is the way straight in.
const LINING_UP: f64 = 0.7;

fn smooth(u: f64) -> f64 {
    let u = u.clamp(0.0, 1.0);
    u * u * (3.0 - 2.0 * u)
}
/// The line and the whole turns (no more than half) that take the way `a` to the way `b`.
// plumbing: the turn that takes one way to another (geometry)
fn between(a: V3, b: V3) -> (V3, f64) {
    let c = cross(a, b);
    let s = dot(c, c).sqrt();
    let turns = m::atan2(s, dot(a, b)) / (2.0 * std::f64::consts::PI);
    let k = unit(c).filter(|_| s > 1e-9).or_else(|| {
        // Along one line: any line square to it does.
        unit(cross(a, [0.0, 0.0, 1.0]))
            .filter(|_| a[2].abs() < 0.9 * dot(a, a).sqrt())
            .or_else(|| unit(cross(a, [1.0, 0.0, 0.0])))
    });
    (k.unwrap_or([0.0, 0.0, 1.0]), turns)
}

fn list(v: V3) -> Value {
    Value::Array(v.iter().map(|x| Value::Float(*x)).collect())
}
fn three(m: &BTreeMap<String, Value>, k: &str) -> Option<V3> {
    let Some(Value::Array(xs)) = m.get(k) else {
        return None;
    };
    let n = |i: usize| match xs.get(i)? {
        Value::Float(x) if x.is_finite() => Some(*x),
        Value::Int(x) => Some(*x as f64),
        _ => None,
    };
    (xs.len() == 3).then_some(())?;
    Some([n(0)?, n(1)?, n(2)?])
}

impl Heading {
    pub fn axes(&self) -> Option<Axes> {
        Axes::of(self.x, self.y)
    }
    /// The line it turns about and how fast, in the frame it holds to.
    fn turning(&self) -> Option<(V3, f64)> {
        let t = self.turn?;
        Some((self.axes()?.turn(unit(t.axis)?), t.hz_at(0.0)))
    }
    /// The same heading as it stands at `at_s`, however far it has turned.
    pub fn at(&self, at_s: i64) -> Heading {
        let (Some(t), Some((k, _))) = (self.turn, self.turning()) else {
            return *self;
        };
        let dt = (at_s - t.from_s) as f64;
        let turns = t.turns(dt);
        let left = (t.over_s - dt).max(0.0);
        Heading {
            x: about(k, turns, self.x),
            y: about(k, turns, self.y),
            turn: Some(Turning {
                from_s: at_s,
                from_hz: if left > 0.0 { t.hz_at(dt) } else { 0.0 },
                over_s: left,
                ..t
            }),
            ..*self
        }
    }
    /// The turn it has at `at_s`, about a line in its own frame.
    pub fn spin(&self, at_s: i64) -> Option<Spin> {
        let t = self.at(at_s).turn?;
        Some(Spin {
            hz: t.hz_at(0.0),
            axis: t.axis,
        })
    }
    /// As it stands at `at_s`, and not turning from then on.
    pub fn still(&self, at_s: i64) -> Heading {
        Heading {
            turn: None,
            ..self.at(at_s)
        }
    }
    pub fn value(&self) -> Value {
        let mut v: BTreeMap<String, Value> = [
            ("of".into(), Value::Text(self.of.word().into())),
            ("x".into(), list(self.x)),
            ("y".into(), list(self.y)),
        ]
        .into();
        if let Some(t) = &self.turn {
            let mut w: BTreeMap<String, Value> = [
                ("hz".into(), Value::Float(t.hz)),
                ("axis".into(), list(t.axis)),
                ("from_s".into(), Value::Int(t.from_s.into())),
            ]
            .into();
            if t.over_s > 0.0 {
                w.insert("from_hz".into(), Value::Float(t.from_hz));
                w.insert("over_s".into(), Value::Float(t.over_s));
            }
            v.insert("turn".into(), Value::Map(w));
        }
        Value::Map(v)
    }
    /// The heading in a craft's facts; one written badly counts as none.
    pub fn read(row: &BTreeMap<String, Value>) -> Option<Heading> {
        let Some(Value::Map(m)) = row.get(HEADING) else {
            return None;
        };
        let Some(Value::Text(of)) = m.get("of") else {
            return None;
        };
        let h = Heading {
            of: HeldTo::parse(of)?,
            x: three(m, "x")?,
            y: three(m, "y")?,
            turn: match m.get("turn") {
                Some(Value::Map(t)) => Turning::read(t),
                _ => None,
            },
        };
        h.axes().map(|_| h)
    }
}

impl Turning {
    fn read(m: &BTreeMap<String, Value>) -> Option<Turning> {
        let hz = match m.get("hz")? {
            Value::Float(x) if x.is_finite() => *x,
            Value::Int(x) => *x as f64,
            _ => return None,
        };
        let Some(Value::Int(from)) = m.get("from_s") else {
            return None;
        };
        let axis = three(m, "axis")?;
        unit(axis)?;
        Some(Turning {
            hz,
            axis,
            from_s: i64::try_from(*from).ok()?,
            from_hz: number(m, "from_hz").unwrap_or(0.0),
            over_s: number(m, "over_s").unwrap_or(0.0),
        })
    }
}

fn number(m: &BTreeMap<String, Value>, k: &str) -> Option<f64> {
    match m.get(k)? {
        Value::Float(x) if x.is_finite() => Some(*x),
        Value::Int(x) => Some(*x as f64),
        _ => None,
    }
}
impl Coming {
    fn read(m: &BTreeMap<String, Value>) -> Option<Coming> {
        let Some(Value::Int(from)) = m.get("from_s") else {
            return None;
        };
        Some(Coming {
            at_m: three(m, "at_m")?,
            x: three(m, "x")?,
            y: three(m, "y")?,
            clear_m: number(m, "clear_m")?,
            over_s: number(m, "over_s")?,
            turn: match m.get("turn") {
                Some(Value::Map(t)) => number(t, "hz")
                    .zip(three(t, "axis"))
                    .map(|(hz, axis)| Spin { hz, axis }),
                _ => None,
            },
            from_s: i64::try_from(*from).ok()?,
        })
    }
}

impl Berth {
    pub fn axes(&self) -> Option<Axes> {
        Axes::of(self.x, self.y)
    }
    /// As it is once it has come in.
    pub fn made(&self) -> Berth {
        Berth {
            come: None,
            ..*self
        }
    }
    /// How long it still has to come at `at_s`.
    pub fn left_s(&self, at_s: i64) -> f64 {
        self.come
            .map_or(0.0, |c| (c.over_s - (at_s - c.from_s) as f64).max(0.0))
    }
    /// Where it is `after_s` seconds after `at_s`, on its way in or there.
    fn on_the_way(&self, at_s: i64, after_s: f64) -> Option<Come> {
        let c = self.come?;
        let (own, there) = (Axes::of(c.x, c.y)?, self.axes()?);
        let t = ((at_s - c.from_s) as f64 + after_s).clamp(0.0, c.over_s);
        let lining = LINING_UP * c.over_s;
        let u = if lining > 0.0 {
            (t / lining).min(1.0)
        } else {
            1.0
        };
        // The carrier's turn it has not taken up yet: all of it at first, none once it has lined up.
        let spin = c.turn.and_then(|s| Some((unit(s.axis)?, s.hz)));
        let behind = |u: f64| 0.5 - (u - u * u * u + u * u * u * u / 2.0);
        let (axis, hz) = spin.unwrap_or(([0.0, 0.0, 1.0], 0.0));
        let turns = hz * lining * behind(u);
        let back = |p: V3| about(axis, -hz * lining * 0.5, p);
        let (from, x, y) = (back(c.at_m), back(own.0[0]), back(own.0[1]));
        let out = unit(self.out)?;
        let stop: V3 = [0, 1, 2].map(|i| self.at_m[i] + out[i] * c.clear_m);
        let size = |p: V3| dot(p, p).sqrt();
        let k = smooth(u);
        let at_m = if u < 1.0 {
            // Round the carrier, never through it.
            let (line, arc) = match (unit(from), unit(stop)) {
                (Some(a), Some(b)) => between(a, b),
                _ => ([0.0, 0.0, 1.0], 0.0),
            };
            let way = about(line, arc * k, unit(from).or(unit(stop)).unwrap_or(out));
            let r = size(from) + (size(stop) - size(from)) * k;
            way.map(|w| w * r)
        } else {
            let k = smooth((t - lining) / (c.over_s - lining));
            [0, 1, 2].map(|i| stop[i] + (self.at_m[i] - stop[i]) * k)
        };
        // Its nose round to where it is to point, then rolled about it.
        let (line, arc) = between(x, there.0[0]);
        let nose = about(line, arc * k, x);
        let up = about(line, arc, y);
        let (_, roll) = between(up, there.0[1]);
        let roll = if dot(cross(up, there.0[1]), there.0[0]) < 0.0 {
            -roll
        } else {
            roll
        };
        let y = about(nose, roll * k, about(line, arc * k, y));
        Some(Come {
            after_s: 0.0,
            at_m,
            x: nose,
            y,
            turns,
            hz: if t < lining { -hz * (1.0 - k) } else { 0.0 },
        })
    }
    /// The berth as it stands at `at_s`: the craft where it has got to.
    pub fn at(&self, at_s: i64) -> Berth {
        if self.left_s(at_s) <= 0.0 {
            return self.made();
        }
        let Some((p, c)) = self.on_the_way(at_s, 0.0).zip(self.come) else {
            return self.made();
        };
        let axis = c.turn.and_then(|s| unit(s.axis)).unwrap_or([0.0, 0.0, 1.0]);
        Berth {
            at_m: about(axis, p.turns, p.at_m),
            x: about(axis, p.turns, p.x),
            y: about(axis, p.turns, p.y),
            ..self.made()
        }
    }
    /// The rest of its way in from `at_s`, for a picture to go by; empty once there.
    pub fn motion(&self, at_s: i64, rows: usize) -> Vec<Come> {
        let left = self.left_s(at_s);
        if left <= 0.0 {
            return vec![];
        }
        (0..=rows)
            .filter_map(|i| {
                let after_s = left * i as f64 / rows as f64;
                Some(Come {
                    after_s,
                    ..self.on_the_way(at_s, after_s)?
                })
            })
            .collect()
    }
    pub fn check(&self) -> Result<(), String> {
        if let Some(c) = &self.come {
            let long = |x: f64| x.is_finite() && x >= 0.0;
            if !c.at_m.iter().all(|x| x.is_finite()) || !long(c.clear_m) || !long(c.over_s) {
                return Err(
                    "come: at_m is three numbers of metres, clear_m and over_s none below nothing"
                        .into(),
                );
            }
            if Axes::of(c.x, c.y).is_none()
                || c.turn
                    .is_some_and(|s| !s.hz.is_finite() || unit(s.axis).is_none())
            {
                return Err(
                    "come: x, y and turn.axis are directions, x and y not along one line".into(),
                );
            }
        }
        if !self.at_m.iter().all(|x| x.is_finite()) {
            return Err("berth: at_m is three numbers of metres".into());
        }
        if self.axes().is_none() || unit(self.out).is_none() {
            return Err("berth: x, y and out are directions, x and y not along one line".into());
        }
        Ok(())
    }
    pub fn value(&self) -> Value {
        let mut v: BTreeMap<String, Value> = [
            ("at_m".into(), list(self.at_m)),
            ("x".into(), list(self.x)),
            ("y".into(), list(self.y)),
            ("out".into(), list(self.out)),
        ]
        .into();
        if let Some(c) = &self.come {
            let mut w: BTreeMap<String, Value> = [
                ("at_m".into(), list(c.at_m)),
                ("x".into(), list(c.x)),
                ("y".into(), list(c.y)),
                ("clear_m".into(), Value::Float(c.clear_m)),
                ("over_s".into(), Value::Float(c.over_s)),
                ("from_s".into(), Value::Int(c.from_s.into())),
            ]
            .into();
            if let Some(s) = &c.turn {
                w.insert(
                    "turn".into(),
                    Value::Map(
                        [
                            ("hz".into(), Value::Float(s.hz)),
                            ("axis".into(), list(s.axis)),
                        ]
                        .into(),
                    ),
                );
            }
            v.insert("come".into(), Value::Map(w));
        }
        Value::Map(v)
    }
    pub fn read(row: &BTreeMap<String, Value>) -> Option<Berth> {
        let Some(Value::Map(m)) = row.get(BERTH) else {
            return None;
        };
        let b = Berth {
            at_m: three(m, "at_m")?,
            x: three(m, "x")?,
            y: three(m, "y")?,
            out: three(m, "out")?,
            come: match m.get("come") {
                Some(Value::Map(c)) => Coming::read(c),
                _ => None,
            },
        };
        b.check().ok().map(|_| b)
    }
}

/// How a carried craft stood the moment it was let go: everything in the
/// frame its compound's root holds to, places counted from that root's middle.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stood {
    pub of: HeldTo,
    pub at_m: V3,
    pub axes: Axes,
    /// The way it leaves, unit length.
    pub out: V3,
    /// How it was being carried along by the turn of what held it, m/s, over the turn of the frame itself.
    pub v_m_s: V3,
    /// The turn it keeps: the line in the frame, and turns a second.
    pub turn: Option<(V3, f64)>,
    /// How much of the separation push falls to it.
    pub push_share: f64,
}

impl Stood {
    /// The heading a craft keeps that stood so at `at_s`.
    pub fn heading(&self, at_s: i64) -> Heading {
        let a = self.axes.0;
        Heading {
            of: self.of,
            x: a[0],
            y: a[1],
            turn: self.turn.map(|(k, hz)| Turning {
                hz,
                axis: a.map(|own| dot(own, k)),
                from_s: at_s,
                from_hz: 0.0,
                over_s: 0.0,
            }),
        }
    }
}

/// One of two craft that turn together on a line, as the pair's own sums
/// have it: in their carrier's build frame as it stands when it does not turn.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Swung {
    pub at_m: V3,
    pub axes: Axes,
    pub v_m_s: V3,
    /// The way it leaves: along the line.
    pub out: V3,
    pub turn: Option<(V3, f64)>,
    /// How much of the separation push falls to it: by the other's mass, and none with line out, since there is nothing to push on.
    pub push_share: f64,
}

impl Swung {
    /// The same in the frame the carrier's heading holds to.
    pub fn stood(&self, root: &Heading) -> Option<Stood> {
        let by = root.axes()?;
        Some(Stood {
            of: root.of,
            at_m: by.turn(self.at_m),
            axes: Axes(self.axes.0.map(|a| by.turn(a))),
            out: unit(by.turn(self.out))?,
            v_m_s: by.turn(self.v_m_s),
            turn: self.turn.map(|(k, hz)| (by.turn(k), hz)),
            push_share: self.push_share,
        })
    }
}

/// From its berths, its own first and then its carriers' up to the root, and
/// the root's heading as it stands then.
pub fn stood(berths: &[Berth], root: &Heading) -> Option<Stood> {
    let (first, rest) = berths.split_first()?;
    let (mut at, mut axes) = (first.at_m, first.axes()?);
    let mut out = unit(first.out)?;
    let mut up = |by: Axes, from: V3| {
        let p = by.turn(at);
        at = [from[0] + p[0], from[1] + p[1], from[2] + p[2]];
        axes = Axes(axes.0.map(|a| by.turn(a)));
        out = by.turn(out);
    };
    for b in rest {
        up(b.axes()?, b.at_m);
    }
    up(root.axes()?, [0.0; 3]);
    let turn = root.turning();
    Some(Stood {
        of: root.of,
        at_m: at,
        axes,
        out,
        v_m_s: turn.map_or([0.0; 3], |(k, hz)| {
            cross(k, at).map(|x| x * hz * 2.0 * std::f64::consts::PI)
        }),
        turn,
        push_share: 1.0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(a: V3, b: V3) {
        assert!((0..3).all(|i| (a[i] - b[i]).abs() < 1e-12), "{a:?} {b:?}");
    }

    #[test]
    fn a_craft_on_a_craft_on_a_craft_stands_where_the_turns_put_it() {
        // Nose down on the top of a carrier, which itself lies across a station.
        let own = Berth {
            at_m: [10.0, 0.0, 5.0],
            x: [0.0, 0.0, -2.0],
            y: [0.0, 1.0, 0.0],
            out: [0.0, 0.0, 3.0],
            come: None,
        };
        let carrier = Berth {
            at_m: [0.0, 7.0, 0.0],
            x: [0.0, 1.0, 0.0],
            y: [-1.0, 0.0, 0.0],
            out: [0.0, 1.0, 0.0],
            come: None,
        };
        let h = Heading {
            of: HeldTo::Orbit,
            x: [0.0, 1.0, 0.0],
            y: [0.0, 0.0, 1.0],
            turn: None,
        };
        let s = stood(&[own, carrier], &h).unwrap();
        // On the station: 10 m along its y from 7, and 5 up its z.
        // The station's x, y, z are the orbit's second, third and first axes.
        near(s.at_m, [5.0, 0.0, 17.0]);
        near(s.axes.0[0], [-1.0, 0.0, 0.0]);
        near(s.axes.0[1], [0.0, -1.0, 0.0]);
        near(s.out, [1.0, 0.0, 0.0]);
        assert_eq!(s.of, HeldTo::Orbit);
    }

    #[test]
    fn facts_read_back_and_bad_ones_count_as_none() {
        let b = Berth {
            at_m: [1.0, 2.0, 3.0],
            x: [1.0, 0.0, 0.0],
            y: [0.0, 1.0, 0.0],
            out: [0.0, 0.0, 1.0],
            come: None,
        };
        let row: BTreeMap<String, Value> = [(BERTH.to_string(), b.value())].into();
        assert_eq!(Berth::read(&row), Some(b));
        let h = Heading {
            of: HeldTo::Star,
            x: [0.0, 1.0, 0.0],
            y: [0.0, 2.0, 0.0],
            turn: None,
        };
        let row: BTreeMap<String, Value> = [(HEADING.to_string(), h.value())].into();
        assert_eq!(Heading::read(&row), None, "x and y along one line");
    }

    #[test]
    fn a_craft_let_go_from_a_turning_one_keeps_its_speed_and_its_turn() {
        // Once a minute about its own z, which is the orbit's pole; a quarter turn on.
        let h = Heading {
            of: HeldTo::Sky,
            x: [1.0, 0.0, 0.0],
            y: [0.0, 1.0, 0.0],
            turn: Some(Turning {
                hz: 1.0 / 60.0,
                axis: [0.0, 0.0, 1.0],
                from_s: 100,
                from_hz: 0.0,
                over_s: 0.0,
            }),
        };
        let row: BTreeMap<String, Value> = [(HEADING.to_string(), h.value())].into();
        assert_eq!(Heading::read(&row), Some(h));
        let b = Berth {
            at_m: [60.0, 0.0, 0.0],
            x: [0.0, 1.0, 0.0],
            y: [-1.0, 0.0, 0.0],
            out: [1.0, 0.0, 0.0],
            come: None,
        };
        let s = stood(&[b], &h.at(115)).unwrap();
        near(s.at_m, [0.0, 60.0, 0.0]);
        near(s.out, [0.0, 1.0, 0.0]);
        // 60 m round in a minute is 2 pi m/s, the way it was going.
        near(s.v_m_s, [-2.0 * std::f64::consts::PI, 0.0, 0.0]);
        let kept = s.heading(115);
        near(kept.x, [-1.0, 0.0, 0.0]);
        near(kept.turn.unwrap().axis, [0.0, 0.0, 1.0]);
        // Half a minute on it faces the other way.
        near(kept.at(145).x, [1.0, 0.0, 0.0]);
    }

    /// A berth on top of a carrier 40 m long, come in to from behind and below over a thousand seconds.
    fn coming(turn: Option<Spin>) -> Berth {
        Berth {
            at_m: [10.0, 0.0, 9.0],
            x: [1.0, 0.0, 0.0],
            y: [0.0, -1.0, 0.0],
            out: [0.0, 0.0, 1.0],
            come: Some(Coming {
                at_m: [-300.0, 20.0, -100.0],
                x: [0.0, 1.0, 0.0],
                y: [1.0, 0.0, 0.0],
                clear_m: 40.0,
                over_s: 1000.0,
                turn,
                from_s: 500,
            }),
        }
    }

    #[test]
    fn it_comes_in_round_its_carrier_from_where_it_was_and_ends_at_the_port() {
        let b = coming(None);
        let row: BTreeMap<String, Value> = [(BERTH.to_string(), b.value())].into();
        assert_eq!(Berth::read(&row), Some(b));
        let near6 =
            |a: V3, b: V3| assert!((0..3).all(|i| (a[i] - b[i]).abs() < 1e-6), "{a:?} {b:?}");
        near6(b.at(500).at_m, [-300.0, 20.0, -100.0]);
        near6(b.at(500).x, [0.0, 1.0, 0.0]);
        near6(b.at(500).y, [1.0, 0.0, 0.0]);
        // Lined up: over the port, the right way up, and from there straight in.
        near6(b.at(1200).at_m, [10.0, 0.0, 49.0]);
        for t in 1200..=1500 {
            let s = b.at(t);
            near6([s.at_m[0], s.at_m[1], 0.0], [10.0, 0.0, 0.0]);
            near6(s.x, b.x);
            near6(s.y, b.y);
        }
        near6(b.at(1500).at_m, b.at_m);
        assert_eq!(b.at(9999), b.made());
        // It never cuts the corner through the carrier, and never jumps.
        for t in 500..1500 {
            let (p, q) = (b.at(t), b.at(t + 1));
            if t < 1200 {
                assert!(dot(p.at_m, p.at_m).sqrt() > 45.0, "{t}: {:?}", p.at_m);
            }
            let d = [0, 1, 2].map(|i| q.at_m[i] - p.at_m[i]);
            assert!(dot(d, d).sqrt() < 1.5, "{t}: {d:?}");
        }
    }

    #[test]
    fn a_turning_carrier_is_matched_on_the_way_in() {
        // Three turns a minute about its own y.
        let hz = 0.05;
        let b = coming(Some(Spin {
            hz,
            axis: [0.0, 1.0, 0.0],
        }));
        // Seen from outside, where the carrier's frame has gone round: at first the craft stands still, at last it goes round with it.
        let seen = |t: i64, p: V3| about([0.0, 1.0, 0.0], hz * (t - 500) as f64, p);
        let gone = |t: i64| {
            let (p, q) = (b.at(t), b.at(t + 1));
            let (a, c) = (seen(t, p.x), seen(t + 1, q.x));
            between(a, c).1
        };
        assert!((0..3).all(|i| (b.at(500).at_m[i] - [-300.0, 20.0, -100.0][i]).abs() < 1e-6));
        assert!(gone(500) < 1e-4, "{}", gone(500));
        assert!((gone(1199) - hz).abs() < 1e-4, "{}", gone(1199));
        assert!((gone(1400) - hz).abs() < 1e-9);
        // The rows a picture goes by say the same.
        let rows = b.motion(700, 80);
        assert_eq!((rows.len(), rows[80].turns), (81, 0.0));
        let at = b.at(700).at_m;
        near(about([0.0, 1.0, 0.0], rows[0].turns, rows[0].at_m), at);
    }

    #[test]
    fn a_craft_spun_up_over_a_time_has_gone_half_as_far_round() {
        let h = Heading {
            of: HeldTo::Orbit,
            x: [1.0, 0.0, 0.0],
            y: [0.0, 1.0, 0.0],
            turn: Some(Turning {
                hz: 0.01,
                axis: [0.0, 0.0, 1.0],
                from_s: 0,
                from_hz: 0.0,
                over_s: 50.0,
            }),
        };
        // A quarter of a turn by the end of 50 s, and a hundredth a second from there.
        near(h.at(50).x, [0.0, 1.0, 0.0]);
        near(h.at(75).x, [-1.0, 0.0, 0.0]);
        assert_eq!(h.spin(25).unwrap().hz, 0.005);
        // Read half way and again, it says the same as read once.
        near(h.at(20).at(60).x, h.at(60).x);
        assert_eq!(h.still(75).turn, None);
        let row: BTreeMap<String, Value> = [(HEADING.to_string(), h.value())].into();
        assert_eq!(Heading::read(&row), Some(h));
    }
}
