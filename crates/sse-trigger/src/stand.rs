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

/// A steady turn about a line of the craft's own, its x and y as given at `from_s`.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Turning {
    /// Turns a second.
    pub hz: f64,
    /// The line, in the craft's own frame; it goes round it right-handed.
    pub axis: V3,
    pub from_s: i64,
}

/// `p` turned about the unit way `k` by `turns` whole turns.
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
        Some((self.axes()?.turn(unit(t.axis)?), t.hz))
    }
    /// The same heading as it stands at `at_s`, however far it has turned.
    pub fn at(&self, at_s: i64) -> Heading {
        let (Some(t), Some((k, hz))) = (self.turn, self.turning()) else {
            return *self;
        };
        let turns = hz * (at_s - t.from_s) as f64;
        Heading {
            x: about(k, turns, self.x),
            y: about(k, turns, self.y),
            turn: Some(Turning { from_s: at_s, ..t }),
            ..*self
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
            v.insert(
                "turn".into(),
                Value::Map(
                    [
                        ("hz".into(), Value::Float(t.hz)),
                        ("axis".into(), list(t.axis)),
                        ("from_s".into(), Value::Int(t.from_s.into())),
                    ]
                    .into(),
                ),
            );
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
        })
    }
}

impl Berth {
    pub fn axes(&self) -> Option<Axes> {
        Axes::of(self.x, self.y)
    }
    pub fn check(&self) -> Result<(), String> {
        if !self.at_m.iter().all(|x| x.is_finite()) {
            return Err("berth: at_m is three numbers of metres".into());
        }
        if self.axes().is_none() || unit(self.out).is_none() {
            return Err("berth: x, y and out are directions, x and y not along one line".into());
        }
        Ok(())
    }
    pub fn value(&self) -> Value {
        Value::Map(
            [
                ("at_m".into(), list(self.at_m)),
                ("x".into(), list(self.x)),
                ("y".into(), list(self.y)),
                ("out".into(), list(self.out)),
            ]
            .into(),
        )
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
        };
        let carrier = Berth {
            at_m: [0.0, 7.0, 0.0],
            x: [0.0, 1.0, 0.0],
            y: [-1.0, 0.0, 0.0],
            out: [0.0, 1.0, 0.0],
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
            }),
        };
        let row: BTreeMap<String, Value> = [(HEADING.to_string(), h.value())].into();
        assert_eq!(Heading::read(&row), Some(h));
        let b = Berth {
            at_m: [60.0, 0.0, 0.0],
            x: [0.0, 1.0, 0.0],
            y: [-1.0, 0.0, 0.0],
            out: [1.0, 0.0, 0.0],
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
}
