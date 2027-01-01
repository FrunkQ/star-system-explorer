//! The flight log (accepted 23 Nov 2026, real spaceflight pack question 11;
//! design: real spaceflight feasibility note, section 6A): one log of dated
//! pieces on any construct (ship, probe, station, stage, lander), with
//! events where pieces meet. Rewinding time looks up the piece in force and
//! works out where the craft was; nothing is integrated step by step.
//!
//! Detail is big burns and flybys only (Alex, 23 Nov): between them the craft
//! is on a stable orbit or a course solved from its ends, so a recorded log
//! never carries the arc itself. That is a fudge, in the register as
//! "flight logs: big burns and flybys only".
//!
//! Pieces and events carry a mark (recorded, planned, authored, estimated),
//! a source and a writer, so history from a pack, a GM's entry and a
//! committed voyage sit in one log. One split mechanism covers stages,
//! landers, probes and station modules: a split names the new constructs,
//! each with its own log from that moment. Times are whole universe seconds.

use crate::kepler::{
    cross, dot, lambert, norm, propagate, scale, state, sub, to_ecliptic, Elements, V3,
};
use crate::NavSystem;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::time::Instant;

/// Who stands behind a piece or event.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mark {
    /// From the historical record (a mission's published trajectory).
    Recorded,
    /// A committed plan not yet flown.
    Planned,
    /// Written by a GM or a pack author.
    Authored,
    /// Worked out where the record is silent.
    Estimated,
}

/// Orbital elements in the parent's frame (ecliptic J2000), at `epoch_s`.
/// Either the argument of periapsis and mean anomaly (`peri_deg`, `m0_deg`,
/// as Horizons gives them) or NAV's longitudes (`varpi_deg`,
/// `mean_longitude_deg`). A hyperbola has `e` above 1 and `a_m` below 0.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct OrbitElements {
    pub a_m: f64,
    pub e: f64,
    #[serde(default)]
    pub i_deg: f64,
    #[serde(default)]
    pub node_deg: f64,
    /// Argument of periapsis.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub peri_deg: Option<f64>,
    /// Mean anomaly at `epoch_s` (hyperbolic on a hyperbola).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub m0_deg: Option<f64>,
    /// Longitude of periapsis.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub varpi_deg: Option<f64>,
    /// Mean longitude at `epoch_s`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mean_longitude_deg: Option<f64>,
    pub epoch_s: i64,
}

impl OrbitElements {
    /// Argument of periapsis and mean anomaly at the epoch, degrees.
    fn angles(&self) -> (f64, f64) {
        let argp = self
            .peri_deg
            .unwrap_or_else(|| self.varpi_deg.unwrap_or(self.node_deg) - self.node_deg);
        let varpi = self.node_deg + argp;
        let m0 = self
            .m0_deg
            .unwrap_or_else(|| self.mean_longitude_deg.unwrap_or(varpi) - varpi);
        (argp, m0)
    }

    /// Position and velocity `dt_s` after the epoch, around a body of GM `mu`.
    pub fn state(&self, mu: f64, dt_s: f64) -> (V3, V3) {
        let (argp, m0) = self.angles();
        if self.e < 1.0 {
            let varpi = self.node_deg + argp;
            let el = Elements {
                a_m: self.a_m,
                e: self.e,
                i_deg: self.i_deg,
                node_deg: self.node_deg,
                varpi_deg: varpi,
                mean_longitude_deg: varpi + m0,
            };
            return state(&el, mu, dt_s);
        }
        // A hyperbola: e sinh H − H = M, with M growing at n = √(μ / |a|³).
        let (a, e) = (self.a_m.abs(), self.e);
        let n = m::sqrt(mu / (a * a * a));
        let mean = m0.to_radians() + n * dt_s;
        let sgn = if mean < 0.0 { -1.0 } else { 1.0 };
        let mut h = sgn * m::ln(2.0 * mean.abs() / e + 1.8);
        for _ in 0..60 {
            let f = e * m::sinh(h) - h - mean;
            let fp = e * m::cosh(h) - 1.0;
            let step = f / fp;
            h -= step;
            if step.abs() < 1e-13 {
                break;
            }
        }
        let (ch, sh) = (m::cosh(h), m::sinh(h));
        let b = m::sqrt(e * e - 1.0);
        let denom = e * ch - 1.0;
        let p = [a * (e - ch), a * b * sh, 0.0];
        let v = [-n * a * sh / denom, n * a * b * ch / denom, 0.0];
        let (node, w, inc) = (
            self.node_deg.to_radians(),
            argp.to_radians(),
            self.i_deg.to_radians(),
        );
        (to_ecliptic(p, node, w, inc), to_ecliptic(v, node, w, inc))
    }
}

/// How a log ends.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Gone {
    Reentered,
    Impacted,
    LandedLost,
    Escaped,
    LostContact,
}

/// A course: solved from its ends, or as planned.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum Course {
    /// Only the next meeting is given: the arc that leaves where the craft
    /// was at the piece's start and meets `to` at `arrive_s` (around the star).
    Lambert { to: String, arrive_s: i64 },
    /// A NAV course or voyage leg as planned, kept as given.
    Planned { course: serde_json::Value },
    /// A coast solved once, when the plan was written (TV1, ship flight
    /// design section 6): the arc's own elements round `around` (the star),
    /// so a read is one Kepler solve and never a Lambert search. The small
    /// gap at each end (out of the arc's plane at the start, the window's
    /// miss at the end) is closed in a straight line across the flight
    /// (fudge register: "drawn coasts close their end gaps linearly").
    Coast {
        around: String,
        elements: OrbitElements,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to: Option<String>,
        #[serde(default, skip_serializing_if = "is_zero")]
        from_off_m: V3,
        #[serde(default, skip_serializing_if = "is_zero")]
        to_off_m: V3,
    },
    /// A torch flight (TV1, VS2): two steady burns. The craft is at `from_m`,
    /// moving at `v_m_s` (its world's own speed, or a drift's), when the
    /// first starts. `first_m_s2` for `burn_s`, a coast, and `second_m_s2`
    /// for `burn_s` up to the piece's end, where it meets `to` at its speed.
    /// The star's pull is checked by the planner, not followed here (fudge
    /// register: F-VS2-two-burns).
    TwoBurns {
        from_m: V3,
        v_m_s: V3,
        burn_s: f64,
        first_m_s2: V3,
        second_m_s2: V3,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to: Option<String>,
    },
    /// A slow spiral under low thrust (TV1): from `from_m` to `to_m` round
    /// the star, the speed changing evenly between the two circular speeds
    /// (Edelbaum's constant-thrust spiral), turning `sweep_deg` in all.
    Spiral {
        from_m: V3,
        to_m: V3,
        sweep_deg: f64,
        /// The planet it climbs or falls round, between its moons (RM2):
        /// the places are then measured from its middle, and the circles lie
        /// square to `normal`. Absent: round the star, in the ecliptic.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        around: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        normal: Option<V3>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to: Option<String>,
    },
}

fn is_zero(v: &V3) -> bool {
    *v == [0.0; 3]
}

/// Where an adrift craft is at `t_s`: its place at `epoch_s` moved on by its
/// steady drift (km/s), in parsecs of the galaxy frame.
pub fn adrift_at(at_pc: &[f64; 3], v_km_s: &[f64; 3], epoch_s: i64, t_s: i64) -> V3 {
    let k = (t_s - epoch_s) as f64 * 1000.0 / sse_core::sheet::PC;
    [
        at_pc[0] + v_km_s[0] * k,
        at_pc[1] + v_km_s[1] * k,
        at_pc[2] + v_km_s[2] * k,
    ]
}

/// The longitude over which the wind has carried something afloat, -180 to
/// 180, at `t_s`.
pub fn drifted_lon(lon_deg: f64, drift_deg_day: f64, epoch_s: i64, t_s: i64) -> f64 {
    let x = lon_deg + drift_deg_day * (t_s - epoch_s) as f64 / sse_core::sheet::DAY + 180.0;
    x - 360.0 * sse_core::math::floor(x / 360.0) - 180.0
}

/// The longitude something sets out over to come to `lon_deg` after going `km` round a world of `radius_m` at a
/// latitude, eastward or not.
// plumbing: a length round a circle as an angle, kept under half way so that the short way round is the way flown
pub fn lon_before(lon_deg: f64, lat_deg: f64, km: f64, radius_m: f64, east: bool) -> f64 {
    let round = radius_m * sse_core::math::cos(lat_deg.to_radians()).max(0.01);
    let turn = (km * 1000.0 / round).to_degrees().min(170.0);
    drifted_lon(
        lon_deg,
        if east { -turn } else { turn },
        0,
        sse_core::sheet::DAY as i64,
    )
}

/// What holds something up in a world's air, and what more it can hold (DV2).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Envelope {
    /// What craft docked to it may weigh, kg, before it sinks.
    pub docks_kg: f64,
    /// Its fill, and how big it is, where it is not part of the build.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fill: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub radius_m: Option<f64>,
}

/// Where a craft stood off another at one second and how it moved from it, on the star map's axes, in the frame that
/// moved with the other.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Off {
    /// The other craft's address.
    pub of: String,
    pub r_m: V3,
    pub v_m_s: V3,
}

/// Where a vehicle is `s` seconds into a drive: latitude, longitude and the
/// way it faces, degrees clockwise from north. `None` before it sets out and
/// once it is there.
// plumbing: reads a kept path between two of its points, and the bearing from one to the next
pub fn driven(way: &[[f64; 3]], s: f64) -> Option<[f64; 3]> {
    let k = way.windows(2).position(|w| w[0][0] <= s && s < w[1][0])?;
    let (a, b) = (way[k], way[k + 1]);
    let u = (s - a[0]) / (b[0] - a[0]);
    let (north, east) = (b[1] - a[1], lon_step(a[2], b[2]));
    let faces =
        sse_core::math::atan2(east * sse_core::math::cos(a[1].to_radians()), north).to_degrees();
    let lon = drifted_lon(a[2] + u * east, 0.0, 0, 0);
    Some([a[1] + u * north, lon, (faces + 360.0) % 360.0])
}

/// How high it was over the ground at that time on the way, m, where it flew.
// plumbing: reads a kept height between two of its points
pub fn flown_m(way: &[[f64; 3]], up: &[f64], s: f64) -> Option<f64> {
    let k = way.windows(2).position(|w| w[0][0] <= s && s < w[1][0])?;
    let (a, b) = (*up.get(k)?, *up.get(k + 1)?);
    Some(a + (b - a) * (s - way[k][0]) / (way[k + 1][0] - way[k][0]))
}

/// From one longitude to another the short way round, degrees.
fn lon_step(a: f64, b: f64) -> f64 {
    let d = b - a + 180.0;
    d - 360.0 * sse_core::math::floor(d / 360.0) - 180.0
}

/// Most points a drive keeps.
pub const DRIVE_POINTS: usize = 1024;

/// Why a drive cannot be kept, when it cannot.
pub fn drive_fault(way: &[[f64; 3]], up: &[f64]) -> Option<String> {
    if !up.is_empty() && (up.len() != way.len() || up.iter().any(|x| !x.is_finite() || *x < 0.0)) {
        return Some("a flight has a height over the ground for each of its points".into());
    }
    if way.len() == 1 || way.len() > DRIVE_POINTS {
        return Some(format!("a drive has 2 to {DRIVE_POINTS} points"));
    }
    if way.iter().flatten().any(|x| !x.is_finite()) {
        return Some("a drive's points are finite numbers".into());
    }
    if way.first().is_some_and(|p| p[0] < 0.0) || way.windows(2).any(|w| w[1][0] <= w[0][0]) {
        return Some("a drive's points come one after another".into());
    }
    None
}

/// What a craft is doing over one piece of its log.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum State {
    Orbit {
        /// A body's name or address, or `star`.
        around: String,
        elements: OrbitElements,
    },
    Course {
        course: Course,
    },
    Landed {
        body: String,
        lat_deg: f64,
        lon_deg: f64,
        /// The made place it stands at (NAV5), by address
        /// (`<body>/feature:@<slug>`, the collapse engine's authored `place`
        /// level): a reference only, so a renamed place stays the same one.
        /// `lat_deg`/`lon_deg` still say where it is.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        place: Option<String>,
        /// It is a wreck there (CP2): what brought it down, in words. The
        /// piece's own start is when. Absent: it stands as it was landed.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        wrecked: Option<String>,
        /// Which way it is turned there, degrees clockwise from north (FL1):
        /// what its design calls north, or a wreck's nose, points that way.
        /// Absent: north, and a wreck as it fell.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        faces_deg: Option<f64>,
        /// How much of what lies there a wreck is in the ground, 0 to 1 of
        /// its height. Absent: a little.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        buried: Option<f64>,
        /// The way it was driven there from where it stood (GV2): seconds
        /// from the piece's start, latitude and longitude, first to last.
        /// It stands at `lat_deg`, `lon_deg` once the last has passed.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        drove: Vec<[f64; 3]>,
        /// How high it was over the ground at each of those points, m, where
        /// it flew there (GV3). Absent: it kept to the ground.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        flew_m: Vec<f64>,
        /// What that drive took from its store, MJ.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        drove_mj: Option<f64>,
    },
    /// Held up in a world's air at a level (BM4, render design 21.11): a
    /// balloon, an aerostat, a floating station. It keeps to its pressure
    /// and goes round with the wind there, so where it is over is worked out
    /// from where it was at `epoch_s`.
    Aloft {
        body: String,
        lat_deg: f64,
        lon_deg: f64,
        epoch_s: i64,
        p_bar: f64,
        /// Above the ground, or above the 1 bar level where there is none.
        z_m: f64,
        /// How far round the wind carries it, degrees of longitude in
        /// 86 400 s, east positive.
        #[serde(default)]
        drift_deg_day: f64,
        /// Why it could not really float there: kept, and said.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        implausible: Option<String>,
        /// It does not float there: it is held up on its engines, with a line
        /// let down into the air (HL1).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        held: Option<Box<crate::hang::Held>>,
        /// The envelope that holds it up, and what craft may weigh docked to
        /// it (DV2). Absent: nobody has said.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        envelope: Option<Envelope>,
    },
    /// Hopping from one place on a world to another (HP1): up, over and down
    /// on its own engines, landed again when the piece ends.
    Hop {
        body: String,
        lat_deg: f64,
        lon_deg: f64,
        to_lat_deg: f64,
        to_lon_deg: f64,
        /// The way it flies: seconds since it left, the share of the way
        /// done, metres above the world's reference radius.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        path: Vec<[f64; 3]>,
        /// The made places at each end, by address (as `Landed`'s `place`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        place: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to_place: Option<String>,
        /// What it is when the piece ends (DV1): afloat or docked at the end of
        /// a dive, in orbit at the end of a climb. Absent: it stands there.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        then: Option<Box<State>>,
    },
    Docked {
        to: String,
    },
    /// Carried by another construct (CM2, compound ships design 6.1): where
    /// it is, is where its carrier is. `place` is one of the mount's five
    /// (front, behind, inside, hull, outside); a dock reads as the hull.
    Mounted {
        to: String,
        place: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        port: Option<String>,
    },
    BetweenStars {
        leg: serde_json::Value,
    },
    /// Off any system, between the stars (FL2): a craft stranded or cut
    /// adrift on the way, at a place in the galaxy and drifting at a steady
    /// velocity from there. `at_pc` is its place at `epoch_s` in the galaxy
    /// frame the star map uses (parsecs); `v_km_s` its drift (zero: holding
    /// still against the stars); `from` and `to` the systems it was flying
    /// between, when it was, for words and for a later rescue.
    Adrift {
        at_pc: [f64; 3],
        #[serde(default, skip_serializing_if = "is_zero")]
        v_km_s: [f64; 3],
        epoch_s: i64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        from: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to: Option<String>,
        /// Where it stood off the craft it was let go from at `epoch_s`: metres a place in parsecs cannot hold
        /// ([`crate::company`]).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        off: Option<Off>,
    },
    /// A recorded path (a Horizons file), the yardstick for error only.
    Track {
        file: String,
    },
    Gone {
        how: Gone,
    },
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Piece {
    pub from_s: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_s: Option<i64>,
    pub state: State,
    pub mark: Mark,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub src: Option<String>,
    /// The reason behind an estimate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub writer: Option<String>,
}

/// SSE3's journey stop, every field kept so its totals sum unchanged.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Stop {
    /// depart, arrive, load, unload, mine, refuel, vent (what boiled away),
    /// loiter, stuck, disengage.
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub journey_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resource_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tonnes: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_s: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fuel_kg: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub planned_at_s: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_construct_id: Option<String>,
}

/// One tank's share of a burn (CM5): the construct holding it (an address,
/// or a bare key for a sibling of the log's construct) and the tonnes drawn.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Drawn {
    pub tank: String,
    pub t: f64,
}

/// What happens where pieces meet.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum What {
    Burn {
        dv_m_s: f64,
        #[serde(default)]
        propellant_t: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        engine: Option<String>,
        /// CM5: the tanks it drew and how much from each (the log's own
        /// construct, or one mounted with it across a propellant line);
        /// checked against their kept levels at that second and drawn down.
        /// Empty for logs written before CM5.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        tanks: Vec<Drawn>,
    },
    Flyby {
        body: String,
        periapsis_m: f64,
    },
    /// The log's own construct keeps its identity; `into` are new constructs, each with its own log.
    Split {
        into: Vec<String>,
    },
    Join {
        with: String,
    },
    Entry,
    Landing,
    Launch,
    Stop(Stop),
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LogEvent {
    pub at_s: i64,
    #[serde(flatten)]
    pub what: What,
    pub mark: Mark,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub src: Option<String>,
    /// The reason behind an estimate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub writer: Option<String>,
}

/// One construct's flight log.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FlightLog {
    pub construct: String,
    #[serde(default)]
    pub name: String,
    /// What the log is and where its figures come from.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub about: String,
    pub pieces: Vec<Piece>,
    #[serde(default)]
    pub events: Vec<LogEvent>,
}

impl FlightLog {
    /// Every date in the log moved by `ds` whole seconds: a pack whose dates
    /// count from an anchor (Sol today's count from the universe's present,
    /// its `dates` declaration) is read onto the one axis by adding the
    /// anchor (time design section 4). Refused, not wrapped, past the axis.
    pub fn moved_by(&mut self, ds: i64) -> Result<(), String> {
        let mv = |t: &mut i64| -> Result<(), String> {
            *t = t
                .checked_add(ds)
                .ok_or_else(|| format!("a date {t} moved by {ds} s falls off the time axis"))?;
            Ok(())
        };
        for p in &mut self.pieces {
            mv(&mut p.from_s)?;
            if let Some(t) = p.to_s.as_mut() {
                mv(t)?;
            }
            match &mut p.state {
                State::Orbit { elements, .. } => mv(&mut elements.epoch_s)?,
                State::Aloft { epoch_s, .. } => mv(epoch_s)?,
                State::Course { course } => match course {
                    Course::Lambert { arrive_s, .. } => mv(arrive_s)?,
                    Course::Coast { elements, .. } => mv(&mut elements.epoch_s)?,
                    _ => {}
                },
                _ => {}
            }
        }
        for e in &mut self.events {
            mv(&mut e.at_s)?;
            if let What::Stop(s) = &mut e.what {
                if let Some(t) = s.planned_at_s.as_mut() {
                    mv(t)?;
                }
            }
        }
        Ok(())
    }
}

/// Where a craft was, in the star's frame.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct At {
    /// The piece's kind (orbit, course, landed, docked, mounted, between_stars, track, gone), or `before` its log.
    pub kind: String,
    /// Position and velocity around the star, when the log can say.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r_m: Option<V3>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub v_m_s: Option<V3>,
    /// What it is near or with (the body it orbits or stands on, the construct it is docked to).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub with: Option<String>,
    pub mark: Option<Mark>,
    pub words: String,
    /// Between the stars: the share of the distance flown (0 to 1), when the
    /// leg says enough to work it out.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<f64>,
    /// Off any system (flying or adrift between the stars): its place in the galaxy
    /// frame at this second, parsecs.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at_pc: Option<V3>,
    /// Off any system: how it moves in that frame, km/s against the stars.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub v_km_s: Option<V3>,
    /// Faster than light: how many times the speed of light it covers the way at.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub times_light: Option<f64>,
}

/// Where bodies are: the star at the origin, each body on its orbit.
pub trait Ephemeris {
    /// A body's position and velocity around the star, and its GM; `star` is the origin.
    /// `t` is a whole-second date (TP1), so a body moves every second at any age.
    fn body(&self, name: &str, t: Instant) -> Option<(V3, V3, f64)>;
    fn star_mu(&self) -> f64;
    /// A body's GM, which does not change with the date.
    fn mu_of(&self, name: &str) -> Option<f64> {
        self.body(name, Instant::ORIGIN).map(|b| b.2)
    }
    /// A body's radius, where the ephemeris knows it (a parking orbit's size).
    fn radius_of(&self, _name: &str) -> Option<f64> {
        None
    }
    /// Where a ship held to a structure is (MG1), when `to` is one it knows.
    fn dock(&self, _to: &str, _port: Option<&str>, _t_s: i64) -> Option<crate::docks::Held> {
        None
    }
    /// The moon `name` means, by its own address, where the ephemeris knows one and `name` is no body of its own.
    /// `body` never answers for it: `place` does.
    fn moon(&self, _name: &str) -> Option<String> {
        None
    }
    /// A moon's place and velocity around the star, and its GM, by its own address.
    fn moon_at(&self, _address: &str, _t: Instant) -> Option<(V3, V3, f64)> {
        None
    }
    /// The body a moon goes round, by the moon's own address.
    fn moon_round(&self, _address: &str) -> Option<String> {
        None
    }
    /// Where a craft at `name` is: a moon at its own place, anything else as `body` has it.
    fn place(&self, name: &str, t: Instant) -> Option<(V3, V3, f64)> {
        match self.moon(name) {
            Some(m) => self.moon_at(&m, t),
            None => self.body(name, t),
        }
    }
    /// The name a body goes by, for words (a log may name it by its address).
    fn name_of(&self, name: &str) -> String {
        name.to_string()
    }
    /// What to call a whole system in words, by its address.
    fn system_name(&self, address: &str) -> String {
        drawn_star_name(address).unwrap_or_else(|| address.to_string())
    }
}

/// When a planned leg leaves (TP2): the piece's start plus any wait for a
/// window the leg names, never past the piece's end. The same rule as
/// `flightplan::solve_leg`, for a leg not charted yet.
pub fn planned_departure(p: &Piece, leg: &serde_json::Value) -> i64 {
    let wait = leg
        .get("wait_days")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        .max(0.0);
    p.from_s
        .saturating_add(m::round(wait * crate::flightplan::DAY_S) as i64)
        .min(p.to_s.unwrap_or(i64::MAX))
}

impl NavSystem {
    /// Whether a log's `around` names the star: by word, by name, or by the system's own address (the one every
    /// body's address starts with). One rule for where a craft is placed and how its card names what it circles.
    fn is_star(&self, name: &str) -> bool {
        let sys_addr = !name.is_empty()
            && self.bodies.iter().any(|b| {
                b.address
                    .strip_prefix(name)
                    .is_some_and(|rest| rest.starts_with("/body:") && !rest[6..].contains('/'))
            });
        name == "star" || name.eq_ignore_ascii_case(&self.name) || sys_addr
    }
}

impl Ephemeris for NavSystem {
    fn body(&self, name: &str, t: Instant) -> Option<(V3, V3, f64)> {
        if self.is_star(name) {
            return Some(([0.0; 3], [0.0; 3], self.mu()));
        }
        let b = self.held(name)?;
        let (r, v) = self.at_date(b, t);
        Some((r, v, b.mu()))
    }
    fn star_mu(&self) -> f64 {
        self.mu()
    }
    fn radius_of(&self, name: &str) -> Option<f64> {
        NavSystem::body(self, name).map(|b| b.radius_m)
    }
    fn dock(&self, to: &str, port: Option<&str>, t_s: i64) -> Option<crate::docks::Held> {
        crate::docks::held(&self.structures, to, port, t_s)
    }
    fn moon(&self, name: &str) -> Option<String> {
        if self.is_star(name) || self.held(name).is_some() {
            return None;
        }
        self.moons.as_ref()?.0.find(name)
    }
    fn moon_round(&self, address: &str) -> Option<String> {
        self.moons.as_ref()?.0.round(address)
    }
    fn moon_at(&self, address: &str, t: Instant) -> Option<(V3, V3, f64)> {
        let m = self.moons.as_ref()?.0.at(address, t)?;
        let (r, v) = self.at_date(self.held(&m.planet)?, t);
        Some((add(r, m.r_m), add(v, m.v_m_s), m.mu))
    }
    fn name_of(&self, name: &str) -> String {
        if self.is_star(name) {
            return self.star_name.clone().unwrap_or_else(|| self.name.clone());
        }
        if let Some(m) = self.moon(name) {
            return self
                .moons
                .as_ref()
                .and_then(|k| k.0.name(&m))
                .map_or(m, |n| said(&n));
        }
        self.held(name)
            .map(|b| &b.name)
            .or_else(|| self.system_names.get(name))
            .map_or_else(|| name.to_string(), String::clone)
    }
    fn system_name(&self, address: &str) -> String {
        self.system_names
            .get(address)
            .cloned()
            .or_else(|| drawn_star_name(address))
            .unwrap_or_else(|| address.to_string())
    }
}

/// Earth's own is "the Moon" in a sentence; every other moon goes by its name.
fn said(name: &str) -> String {
    match name {
        "Moon" => "the Moon".into(),
        n => n.into(),
    }
}

/// A drawn star nobody has named, as the Stars screen calls it: "k76 in 694.0.0", its number and its star cell.
fn drawn_star_name(address: &str) -> Option<String> {
    let mut parts = address.rsplit('/');
    let k = parts.next()?.strip_prefix("sys:f")?.split_once('k')?.1;
    let cell = parts.next()?.strip_prefix("cell:")?;
    let number = !k.is_empty() && k.bytes().all(|c| c.is_ascii_digit());
    (number && cell.split('_').count() == 3).then(|| format!("k{k} in {}", cell.replace('_', ".")))
}

fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

impl FlightLog {
    /// The piece in force at `t_s`: the last one begun by then (a piece runs until the next begins, or its `to_s`).
    pub fn piece_at(&self, t_s: i64) -> Option<(usize, &Piece)> {
        let i = self.pieces.iter().rposition(|p| p.from_s <= t_s)?;
        let p = &self.pieces[i];
        match p.to_s {
            Some(end) if t_s > end => None,
            _ => Some((i, p)),
        }
    }

    /// The events between two times, inclusive, in order.
    pub fn events_between(&self, from_s: i64, to_s: i64) -> Vec<&LogEvent> {
        let mut out: Vec<&LogEvent> = self
            .events
            .iter()
            .filter(|e| e.at_s >= from_s && e.at_s <= to_s)
            .collect();
        out.order_by_key(|e| e.at_s);
        out
    }

    /// Where the craft was at `t_s`.
    pub fn at(&self, t_s: i64, eph: &dyn Ephemeris) -> At {
        let Some((i, p)) = self.piece_at(t_s) else {
            let before = self.pieces.first().is_none_or(|p| t_s < p.from_s);
            return At {
                kind: if before { "before" } else { "unlogged" }.into(),
                r_m: None,
                v_m_s: None,
                with: None,
                mark: None,
                progress: None,
                at_pc: None,
                v_km_s: None,
                times_light: None,
                words: if before {
                    "before its log begins".into()
                } else {
                    "no piece of its log covers this time".into()
                },
            };
        };
        let blank = |kind: &str, with: Option<String>, words: String| At {
            kind: kind.into(),
            r_m: None,
            v_m_s: None,
            with,
            mark: Some(p.mark),
            words,
            progress: None,
            at_pc: None,
            v_km_s: None,
            times_light: None,
        };
        let t = Instant::seconds(t_s);
        // Held to a structure (MG1), which keeps no log: at its dock.
        if let State::Mounted { to, port, .. } = &p.state {
            if let Some(d) = eph.dock(to, port.as_deref(), t_s) {
                if let Some((rb, vb, _)) = eph.place(&d.around, t) {
                    return At {
                        r_m: Some(add(rb, d.r_m)),
                        v_m_s: Some(add(vb, d.v_m_s)),
                        ..blank("mounted", Some(to.clone()), format!("held at {}", d.name))
                    };
                }
            }
        }
        match &p.state {
            State::Orbit { around, elements } => match eph.place(around, t) {
                Some((rb, vb, mu)) => {
                    let (r, v) = elements.state(mu, (t_s - elements.epoch_s) as f64);
                    At {
                        kind: "orbit".into(),
                        r_m: Some(add(rb, r)),
                        v_m_s: Some(add(vb, v)),
                        with: Some(around.clone()),
                        mark: Some(p.mark),
                        words: format!("in orbit around {}", eph.name_of(around)),
                        progress: None,
                        at_pc: None,
                        v_km_s: None,
                        times_light: None,
                    }
                }
                None => blank(
                    "orbit",
                    Some(around.clone()),
                    format!("in orbit around {around}, which this system does not hold"),
                ),
            },
            State::Course {
                course: Course::Lambert { to, arrive_s },
            } => {
                // The arc from where the craft was as the piece began to where `to` is on arrival.
                let start = if i == 0 {
                    None
                } else {
                    self.at_piece(i - 1, p.from_s, eph)
                };
                let end = eph.place(to, Instant::seconds(*arrive_s));
                let tof = (*arrive_s - p.from_s) as f64;
                match (start, end) {
                    (Some(r1), Some((r2, _, _))) if tof > 0.0 => {
                        match lambert(r1, r2, tof, eph.star_mu()) {
                            Some((v1, _)) => {
                                let (r, v) =
                                    propagate(r1, v1, eph.star_mu(), (t_s - p.from_s) as f64);
                                At {
                                    kind: "course".into(),
                                    r_m: Some(r),
                                    v_m_s: Some(v),
                                    with: Some(to.clone()),
                                    mark: Some(p.mark),
                                    words: format!("on its way to {to}, solved to arrive on time"),
                                    progress: None,
                                    at_pc: None,
                                    v_km_s: None,
                                    times_light: None,
                                }
                            }
                            None => blank(
                                "course",
                                Some(to.clone()),
                                format!("on its way to {to}; no transfer meets it in time"),
                            ),
                        }
                    }
                    _ => blank("course", Some(to.clone()), format!("on its way to {to}")),
                }
            }
            State::Course {
                course: Course::Planned { course },
            } => {
                // An unsolved leg is not drawn on its way, but where it leaves from is known: until its
                // departure (the piece's start plus any wait for a window) the craft is at its starting place.
                let from = course.get("from").and_then(|v| v.as_str());
                let depart = planned_departure(p, course);
                match from
                    .filter(|_| t_s <= depart)
                    .and_then(|f| eph.place(f, t).map(|b| (f, b)))
                {
                    Some((f, (r, v, _))) => At {
                        kind: "course".into(),
                        r_m: Some(r),
                        v_m_s: Some(v),
                        with: Some(f.to_string()),
                        mark: Some(p.mark),
                        words: if t_s < depart {
                            format!("waiting at {} to leave on a planned course", eph.name_of(f))
                        } else {
                            format!("leaving {} on a planned course", eph.name_of(f))
                        },
                        progress: None,
                        at_pc: None,
                        v_km_s: None,
                        times_light: None,
                    },
                    None => blank("course", None, "on a planned course".into()),
                }
            }
            State::Landed { body, wrecked, .. } => {
                let r = eph.place(body, t);
                At {
                    kind: "landed".into(),
                    r_m: r.map(|x| x.0),
                    v_m_s: r.map(|x| x.1),
                    with: Some(body.clone()),
                    mark: Some(p.mark),
                    words: match wrecked {
                        Some(_) => format!("wrecked on the ground on {}", eph.name_of(body)),
                        None => format!("on the ground on {}", eph.name_of(body)),
                    },
                    progress: None,
                    at_pc: None,
                    v_km_s: None,
                    times_light: None,
                }
            }
            State::Aloft {
                body, p_bar, held, ..
            } => {
                let r = eph.place(body, t);
                At {
                    kind: "aloft".into(),
                    r_m: r.map(|x| x.0),
                    v_m_s: r.map(|x| x.1),
                    with: Some(body.clone()),
                    mark: Some(p.mark),
                    words: format!(
                        "{} in the air of {} at {} bar",
                        if held.is_some() {
                            "held on its engines"
                        } else {
                            "afloat"
                        },
                        eph.name_of(body),
                        sse_core::math::round(p_bar * 100.0) / 100.0
                    ),
                    progress: None,
                    at_pc: None,
                    v_km_s: None,
                    times_light: None,
                }
            }
            State::Hop { body, then, .. } => {
                let r = eph.place(body, t);
                At {
                    kind: "hop".into(),
                    r_m: r.map(|x| x.0),
                    v_m_s: r.map(|x| x.1),
                    with: Some(body.clone()),
                    mark: Some(p.mark),
                    words: match then.as_deref() {
                        None => format!("hopping from place to place on {}", eph.name_of(body)),
                        Some(State::Orbit { .. }) => {
                            format!("climbing out of the air of {}", eph.name_of(body))
                        }
                        Some(_) => format!("diving into the air of {}", eph.name_of(body)),
                    },
                    progress: p
                        .to_s
                        .filter(|end| *end > p.from_s)
                        .map(|end| (t_s - p.from_s) as f64 / (end - p.from_s) as f64),
                    at_pc: None,
                    v_km_s: None,
                    times_light: None,
                }
            }
            State::Docked { to } => blank("docked", Some(to.clone()), format!("docked with {to}")),
            State::Mounted { to, place, .. } => blank(
                "mounted",
                Some(to.clone()),
                match place.as_str() {
                    "front" => format!("carried at the front of {to}"),
                    "behind" => format!("carried behind {to}"),
                    "inside" => format!("carried inside {to}"),
                    "outside" => format!("held clear outside {to}"),
                    _ => format!("carried on the hull of {to}"),
                },
            ),
            State::Course {
                course: c @ (Course::Coast { .. } | Course::TwoBurns { .. } | Course::Spiral { .. }),
            } => crate::flightplan::at_solved(c, p, t_s, eph),
            State::BetweenStars { leg } => {
                let mut a = blank("between_stars", None, "between stars".into());
                a.progress = crate::flightplan::star_progress(leg, p, t_s).map(|x| x.0);
                if let Some((at, v)) = crate::flightplan::star_place(leg, p, t_s) {
                    a.at_pc = Some(at);
                    a.v_km_s = Some(v);
                }
                if let Some(x) = crate::flightplan::faster_than_light(leg, p, t_s) {
                    a.words = format!(
                        "between stars, at {} times light",
                        crate::ftl::light_words(x)
                    );
                    a.times_light = Some(x);
                }
                a
            }
            State::Adrift {
                at_pc,
                v_km_s,
                epoch_s,
                from,
                to,
                ..
            } => {
                let words = match (from, to) {
                    (Some(f), Some(t)) => format!(
                        "adrift between the stars, on the way from {} to {}",
                        eph.system_name(f),
                        eph.system_name(t)
                    ),
                    (Some(f), None) => {
                        format!("adrift between the stars, out from {}", eph.system_name(f))
                    }
                    _ => "adrift between the stars".into(),
                };
                let mut a = blank("adrift", None, words);
                a.at_pc = Some(adrift_at(at_pc, v_km_s, *epoch_s, t_s));
                a.v_km_s = Some(*v_km_s);
                a
            }
            State::Track { file } => blank("track", None, format!("on a recorded track ({file})")),
            State::Gone { how } => blank(
                "gone",
                None,
                match how {
                    Gone::Reentered => "burnt up on entry",
                    Gone::Impacted => "struck its target",
                    Gone::LandedLost => "landed, and lost",
                    Gone::Escaped => "left the system",
                    Gone::LostContact => "contact lost",
                }
                .into(),
            ),
        }
    }

    /// Where piece `i` puts the craft at `t_s` (used as the start of a solved course).
    pub(crate) fn at_piece(&self, i: usize, t_s: i64, eph: &dyn Ephemeris) -> Option<V3> {
        let mut one = self.clone();
        one.pieces.truncate(i + 1);
        one.pieces[i].to_s = None;
        one.at(t_s, eph).r_m
    }

    /// The constructs this log splits off, with when.
    pub fn splits(&self) -> Vec<(i64, &str)> {
        let mut out = vec![];
        for e in &self.events {
            if let What::Split { into } = &e.what {
                for c in into {
                    out.push((e.at_s, c.as_str()));
                }
            }
        }
        out
    }
}

/// Settings for mounts (CM2; `provides.other.nav.mounts` in base-nav): the
/// separation push a release gives when the mount does not say, how close
/// and how slow two craft must be for a capture, and the flight times tried
/// for a rendezvous, as fractions of the target's orbital period.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct MountSettings {
    pub push_m_s: f64,
    pub capture_reach_m: f64,
    pub capture_speed_m_s: f64,
    pub rendezvous_tof_fractions: Vec<f64>,
}

impl MountSettings {
    /// The `mounts` block of a nav settings block, checked.
    pub fn from_nav(nav: &serde_json::Value) -> Result<Self, String> {
        let s: MountSettings = serde_json::from_value(nav["mounts"].clone())
            .map_err(|e| format!("nav.mounts: {e}"))?;
        let ok = |x: f64| x.is_finite() && x >= 0.0;
        if !(ok(s.push_m_s) && ok(s.capture_reach_m) && ok(s.capture_speed_m_s))
            || s.rendezvous_tof_fractions
                .iter()
                .any(|f| !(f.is_finite() && *f > 0.0))
        {
            return Err(
                "nav.mounts: pushes, reaches and speeds of 0 or more, flight times above 0".into(),
            );
        }
        Ok(s)
    }
}

/// The way a release pushes the released craft, from where it was carried.
/// The stack's attitude is not modelled, so the push is taken along the
/// flight for the front, against it behind, and straight out from the body
/// orbited for the hull, a bay or a tether (fudge register: "release push
/// direction from the place").
pub fn push_direction(place: &str, r: V3, v: V3) -> V3 {
    let unit = |x: V3| {
        let n = norm(x);
        if n > 0.0 {
            scale(x, 1.0 / n)
        } else {
            [0.0; 3]
        }
    };
    match place {
        "front" => unit(v),
        "behind" => scale(unit(v), -1.0),
        _ => unit(r),
    }
}

/// The frame a heading is held in, at one moment: its three axes and how fast
/// it turns (rad/s, a vector along its pole). `r` and `v` are about the body
/// `at_body` from the star. `orbit`: out from the body, along the flight, the
/// orbit's pole. `star`: to the star, then square to it with the third axis
/// as near the system's pole as that allows. Anything else: the system's own
/// axes, still against the stars. The slow turn of `star` is left out (once
/// round a year). None when `r` and `v` make no plane.
pub fn heading_frame(of: &str, r: V3, v: V3, at_body: V3) -> Option<([V3; 3], V3)> {
    let unit = |x: V3| {
        let n = norm(x);
        (n > 0.0).then(|| scale(x, 1.0 / n))
    };
    match of {
        "orbit" => {
            let (x, h) = (unit(r)?, cross(r, v));
            let z = unit(h)?;
            Some(([x, cross(z, x), z], scale(h, 1.0 / dot(r, r))))
        }
        "star" => {
            let x = unit(sub(scale(at_body, -1.0), r))?;
            let pole = [0.0, 0.0, 1.0];
            let y = unit(cross(pole, x)).unwrap_or([0.0, 1.0, 0.0]);
            Some(([x, y, cross(x, y)], [0.0; 3]))
        }
        _ => Some((
            [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
            [0.0; 3],
        )),
    }
}

/// Orbital elements from a position and velocity around a body of GM `mu`
/// (the parent's frame), with `epoch_s` the moment of the state. None for an
/// exactly parabolic or degenerate state. The inverse of
/// [`OrbitElements::state`]: argument of periapsis and mean anomaly are given
/// (`peri_deg`, `m0_deg`); a hyperbola has `e` above 1 and `a_m` below 0.
/// A circular orbit measures from the node, an equatorial one from the x axis.
pub fn elements_from_state(r: V3, v: V3, mu: f64, epoch_s: i64) -> Option<OrbitElements> {
    let rn = norm(r);
    let h = cross(r, v);
    let hn = norm(h);
    if !(rn > 0.0 && hn > 0.0 && mu > 0.0) {
        return None;
    }
    let v2 = dot(v, v);
    let ev = scale(sub(scale(r, v2 - mu / rn), scale(v, dot(r, v))), 1.0 / mu);
    let e = norm(ev);
    let energy = v2 / 2.0 - mu / rn;
    if energy == 0.0 {
        return None;
    }
    let a = -mu / (2.0 * energy);
    let small = 1e-11;
    let inc = m::acos((h[2] / hn).clamp(-1.0, 1.0));
    let node_v = [-h[1], h[0], 0.0];
    let (node, refd) = if norm(node_v) > small * hn {
        (
            m::atan2(node_v[1], node_v[0]),
            scale(node_v, 1.0 / norm(node_v)),
        )
    } else {
        (0.0, [1.0, 0.0, 0.0])
    };
    // The angle from `from` to `to` in the orbit's own plane, counted with the motion.
    let angle = |from: V3, to: V3| m::atan2(dot(cross(from, to), h) / hn, dot(from, to));
    let (argp, nu) = if e > small {
        (angle(refd, ev), angle(ev, r))
    } else {
        (0.0, angle(refd, r))
    };
    let mean = if e < 1.0 {
        let big_e = m::atan2(m::sqrt(1.0 - e * e) * m::sin(nu), e + m::cos(nu));
        big_e - e * m::sin(big_e)
    } else if e > 1.0 {
        let hh = m::asinh(m::sqrt(e * e - 1.0) * m::sin(nu) / (1.0 + e * m::cos(nu)));
        e * m::sinh(hh) - hh
    } else {
        return None;
    };
    Some(OrbitElements {
        a_m: a,
        e,
        i_deg: inc.to_degrees(),
        node_deg: node.to_degrees(),
        peri_deg: Some(argp.to_degrees()),
        m0_deg: Some(mean.to_degrees()),
        varpi_deg: None,
        mean_longitude_deg: None,
        epoch_s,
    })
}
