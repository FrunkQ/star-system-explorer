//! MG1: where a ship held to a structure is. A structure keeps no flight log
//! of its own, since it goes where its world goes; its docks are read from
//! its form (`forms::Dock`) and the axes of what it stands by, and any log
//! that says "held to this" is answered from here.

use crate::forms::{Dock, DockWay};
use crate::kepler::V3;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::time::Instant;

/// A structure with somewhere to hold to.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Structure {
    pub address: String,
    pub name: String,
    /// The world or star it stands by.
    pub around: String,
    pub docks: Vec<Place>,
}

/// One dock, as it goes round what its structure stands by.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Place {
    pub id: String,
    pub name: String,
    /// What becomes of a thing let go there (`forms::Dock::then`).
    pub then: String,
    /// From the middle of what it goes round to where it is at `from_s`, m.
    pub at_m: V3,
    /// The line it goes round, and the time once round takes, s (0: it does
    /// not go round).
    pub axis: V3,
    pub turn_s: f64,
    pub from_s: i64,
    /// The longitude it is over, where it turns with the ground.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lon_deg: Option<f64>,
}

/// A dock at a second: what it is by, and where and how fast from there.
#[derive(Clone, PartialEq, Debug)]
pub struct Held {
    pub around: String,
    /// "the low level of Quito Line".
    pub name: String,
    pub then: String,
    pub r_m: V3,
    pub v_m_s: V3,
    pub lon_deg: Option<f64>,
}

/// What a structure stands by, as its docks are placed from it: its own axes
/// at `from_s` (x to longitude 0, z its north), and how long it really takes
/// to turn once, s.
#[derive(Clone, Copy, Debug)]
pub struct Stand {
    pub x: V3,
    pub z: V3,
    pub turn_s: f64,
    pub from_s: i64,
    /// The second a part that goes round by itself is at the equator's node.
    pub zero_s: i64,
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn mix(a: V3, p: f64, b: V3, q: f64) -> V3 {
    [0, 1, 2].map(|i| a[i] * p + b[i] * q)
}

/// Where a host's equator crosses the plane the system is drawn in, unit
/// length: the zero of what goes round it without turning with its ground.
// plumbing: a direction square to a pole
pub fn node(z: V3) -> V3 {
    let n = m::hypot(z[0], z[1]);
    if n > 1e-9 {
        [-z[1] / n, z[0] / n, 0.0]
    } else {
        [1.0, 0.0, 0.0]
    }
}

impl Place {
    /// The dock of a structure standing by `s`.
    // plumbing: a point placed round an axis
    pub fn of(d: &Dock, s: &Stand) -> Place {
        let (x, angle, turn_s, from_s) = match d.way {
            DockWay::Ground { lon_deg } => (s.x, lon_deg, s.turn_s, s.from_s),
            DockWay::Round => (node(s.z), 0.0, d.turn_s, s.zero_s),
            DockWay::Axis { from_north_deg } => {
                let a = from_north_deg.to_radians();
                return Place {
                    at_m: mix(s.z, d.at_m * m::cos(a), node(s.z), d.at_m * m::sin(a)),
                    turn_s: 0.0,
                    ..Place::named(d, s.z, s.zero_s)
                };
            }
        };
        let a = angle.to_radians();
        Place {
            at_m: mix(x, d.at_m * m::cos(a), cross(s.z, x), d.at_m * m::sin(a)),
            turn_s,
            lon_deg: match d.way {
                DockWay::Ground { lon_deg } => Some(lon_deg),
                _ => None,
            },
            ..Place::named(d, s.z, from_s)
        }
    }

    fn named(d: &Dock, axis: V3, from_s: i64) -> Place {
        Place {
            id: d.id.clone(),
            name: d.name.clone(),
            then: d.then.to_string(),
            at_m: [0.0; 3],
            axis,
            turn_s: 0.0,
            from_s,
            lon_deg: None,
        }
    }

    /// Where it is at `t_s` and how fast it goes, from the middle.
    // plumbing: a place carried round a line at a steady rate
    pub fn at(&self, t_s: i64) -> (V3, V3) {
        if self.turn_s == 0.0 {
            return (self.at_m, [0.0; 3]);
        }
        let rate = m::TAU / self.turn_s;
        let a = Instant::seconds(t_s).angle_since(Instant::seconds(self.from_s), rate);
        let k = self.axis;
        let up = [0, 1, 2]
            .map(|i| k[i] * (k[0] * self.at_m[0] + k[1] * self.at_m[1] + k[2] * self.at_m[2]));
        let flat = mix(self.at_m, 1.0, up, -1.0);
        let r = mix(flat, m::cos(a), cross(k, flat), m::sin(a));
        (mix(r, 1.0, up, 1.0), cross(k, r).map(|x| x * rate))
    }
}

/// The dock `port` of `to` at `t_s`; with none named, the first a ship let go
/// from does not fall from, else its first.
pub fn held(all: &[Structure], to: &str, port: Option<&str>, t_s: i64) -> Option<Held> {
    let s = all.iter().find(|s| s.address == to)?;
    let d = match port {
        Some(p) => s.docks.iter().find(|d| d.id == p)?,
        None => s
            .docks
            .iter()
            .find(|d| !matches!(d.then.as_str(), "ground" | "falls"))
            .or(s.docks.first())?,
    };
    let (r_m, v_m_s) = d.at(t_s);
    Some(Held {
        around: s.around.clone(),
        name: format!("the {} of {}", d.name.to_lowercase(), s.name),
        then: d.then.clone(),
        r_m,
        v_m_s,
        lon_deg: d.lon_deg,
    })
}
