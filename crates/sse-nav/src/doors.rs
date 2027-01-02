//! Doors a craft can go through (DK2), as the kernel reads them: whether a
//! craft fits behind one when nobody has a picture of either open, how a door
//! stands at a date, and what opening one for a visitor asks.
//!
//! The sizes are measured once, by the code that lays the doors and places a
//! craft inside (renderer `door-sizes.ts`), and kept on the design. The fit
//! here is that code's own (renderer `inside.ts`), asked of the craft's whole
//! box in place of its skin: so it may say a shaped hull is too big for a
//! round door when it would just go, and never the other way about.

use crate::build::{BuiltPart, Palette, Recipe, DOOR_POSES};
use crate::design::Design;
use crate::states::State;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Left clear between a craft and the walls and the door's edges, metres (renderer `inside.ts`, `CLEAR`).
pub const CLEAR_M: f64 = 0.05;
/// Clear between two craft in one room, as a share of the size of the one that comes in (renderer `APART`).
pub const APART: f64 = 0.1;
/// How long a door takes to open or shut where no change between the design's states says, seconds (renderer `DOOR_S`).
pub const DOOR_S: f64 = 60.0;
/// Most spots counted across a door and as many deep, as the renderer counts them.
const MOST: usize = 24;
/// Less than this is no overlap, metres.
const NONE_M: f64 = 1e-6;
/// Caps on a design's kept sizes.
const MAX_WALLS: usize = 256;
const MAX_SIZE_M: f64 = 1.0e7;

/// A flat the room or the opening lies behind: its way out in the door's own
/// directions (along the opening, up it, out through it), and how far out it is.
pub type Flat = [f64; 4];

/// A door's clear way in and the room behind it, in the door's own directions.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Doorway {
    /// The opening: from and to along it, then from and to up it, metres.
    pub open_m: [f64; 4],
    /// How far out its face is.
    pub face_m: f64,
    /// Where the deck is, up the opening; none where a craft is held clear of the walls.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub floor_m: Option<f64>,
    pub walls: Vec<Flat>,
    /// Round the opening besides its four edges: a hull's own round, at its ends.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rim: Vec<Flat>,
    /// The states in which its part turns by itself, so nothing goes in.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub turns_in: Vec<String>,
}

/// What a design measures, kept on it: absent is "not known yet", never "no".
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sizes {
    /// Long, wide and high over everything, metres, in each state; under the
    /// empty id where it has no states.
    #[serde(default)]
    pub across_m: BTreeMap<String, [f64; 3]>,
    /// Its doors, by the key of the part each is in.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub doors: BTreeMap<String, Doorway>,
}

/// Whether it goes in.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Goes {
    /// All of it is behind the door.
    In,
    /// It goes through the door and stands out of it, so the door cannot shut.
    Part,
    /// It does not go through.
    No,
}

/// How a craft stands behind a door.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Fit {
    pub goes: Goes,
    /// How far it stands out of the door, metres.
    pub out_m: f64,
    /// What it needs clear to go through: along the opening and up it, metres.
    pub wants_m: [f64; 2],
    /// How many like it the room has spots for.
    pub holds: usize,
}

impl Sizes {
    /// What is wrong with it, if anything.
    pub fn check(&self) -> Result<(), String> {
        let size = |x: f64| x.is_finite() && x.abs() <= MAX_SIZE_M;
        for (s, a) in &self.across_m {
            if !a.iter().all(|x| size(*x) && *x > 0.0) {
                return Err(format!(
                    "sizes: across_m {s:?} must be three sizes in metres"
                ));
            }
        }
        for (k, d) in &self.doors {
            let flats = d.walls.iter().chain(&d.rim).flatten();
            let plain = d.open_m.iter().chain(flats).chain([&d.face_m]);
            if !plain.chain(&d.floor_m).all(|x| size(*x)) {
                return Err(format!(
                    "sizes: door {k} has a size that is not a number of metres"
                ));
            }
            if d.walls.len() > MAX_WALLS || d.rim.len() > MAX_WALLS {
                return Err(format!("sizes: door {k} has more than {MAX_WALLS} walls"));
            }
        }
        Ok(())
    }
}

/// A craft's box one way round: along the opening, up it, and out through it.
type Turned = [f64; 3];

/// How far past its middle the box reaches along a flat's way out.
fn reach(b: &Turned, n: &Flat) -> f64 {
    (n[0].abs() * b[0] + n[1].abs() * b[1] + n[2].abs() * b[2]) / 2.0
}

fn along(n: &Flat, t: &[f64; 3]) -> f64 {
    n[0] * t[0] + n[1] * t[1] + n[2] * t[2]
}

/// How far the flats are passed with the box's middle at `t`; 0 where none is.
fn over(flats: &[(Flat, f64)], t: &[f64; 3]) -> f64 {
    flats
        .iter()
        .fold(0.0, |m: f64, (n, h)| m.max(along(n, t) + h - n[3]))
}

// plumbing: renderer inside.ts `insideOf`, for a box: flats and spots, no law of physics.
fn one_way(d: &Doorway, b: &Turned) -> (Fit, f64) {
    let [wide, high, deep] = *b;
    let level = d.floor_m.is_some();
    let measured = |list: &[Flat]| -> Vec<(Flat, f64)> {
        list.iter()
            .map(|n| {
                // On its deck nothing is left clear under it.
                let under = level && n[1] < -0.999;
                (*n, reach(b, n) + if under { 0.0 } else { CLEAR_M })
            })
            .collect()
    };
    let [u0, u1, v0, v1] = d.open_m;
    let mut hole = vec![
        [1.0, 0.0, 0.0, u1],
        [-1.0, 0.0, 0.0, -u0],
        [0.0, 1.0, 0.0, v1],
        [0.0, -1.0, 0.0, -v0],
    ];
    hole.extend(&d.rim);
    let (hole, walls) = (measured(&hole), measured(&d.walls));
    let (depth, across): (Vec<_>, Vec<_>) =
        walls.into_iter().partition(|(n, _)| n[2].abs() >= NONE_M);
    let base = [
        (u0 + u1) / 2.0,
        d.floor_m.map_or(0.0, |f| f + high / 2.0),
        0.0,
    ];
    let through = over(&hole, &base);
    // How far in and out it can stand at one place across.
    let between = |t: &[f64; 3]| {
        let (mut lo, mut hi) = (f64::NEG_INFINITY, f64::INFINITY);
        for (n, h) in &depth {
            let s = (n[3] - h - along(n, t)) / n[2];
            if n[2] > 0.0 {
                hi = hi.min(s);
            } else {
                lo = lo.max(s);
            }
        }
        (lo, hi)
    };
    let [step_u, step_o] = [wide * (1.0 + APART), deep * (1.0 + APART)];
    let each = ((u1 - u0 - 2.0 * CLEAR_M + wide * APART) / step_u)
        .floor()
        .max(1.0);
    let mut out: Option<f64> = None;
    let mut holds = 0usize;
    for i in 0..(each as usize).min(MOST) {
        let t = [
            base[0] + (i as f64 - (each - 1.0) / 2.0) * step_u,
            base[1],
            0.0,
        ];
        if over(&hole, &t) > NONE_M && through <= NONE_M {
            continue;
        }
        let (lo, hi) = between(&t);
        if over(&across, &t) > NONE_M || hi < lo {
            out = out.or(Some((lo + deep / 2.0 - d.face_m).max(0.0)));
            holds += 1;
            continue;
        }
        out = out.or(Some(0.0));
        holds += (((hi - lo) / step_o).floor() + 1.0).clamp(1.0, MOST as f64) as usize;
    }
    let out_m = out.unwrap_or(deep);
    let goes = if through > NONE_M {
        Goes::No
    } else if out_m > NONE_M {
        Goes::Part
    } else {
        Goes::In
    };
    let clear_v = if level { 1.0 } else { 2.0 } * CLEAR_M;
    (
        Fit {
            goes,
            out_m,
            wants_m: [wide + 2.0 * CLEAR_M, high + clear_v],
            holds: if goes == Goes::No { 0 } else { holds },
        },
        through,
    )
}

/// How a craft this long, wide and high stands behind a door, the way round
/// that fits best: nose out or sideways on a deck, level or on end through a
/// door above or below.
pub fn fit(d: &Doorway, across_m: [f64; 3]) -> Fit {
    let [l, w, h] = across_m;
    let ways: [Turned; 2] = if d.floor_m.is_some() {
        [[w, h, l], [l, h, w]]
    } else {
        [[l, w, h], [h, w, l]]
    };
    let rank = |(f, through): &(Fit, f64)| match f.goes {
        Goes::No => 2.0e6 + through,
        Goes::Part => 1.0e3 + f.out_m,
        Goes::In => 0.0,
    };
    let [a, b] = ways.map(|t| one_way(d, &t));
    if rank(&b) < rank(&a) - NONE_M {
        b.0
    } else {
        a.0
    }
}

/// Whether a part has a door a craft can go through: its own, or the gate its
/// room comes with.
pub fn has_door(p: &BuiltPart, palette: &Palette) -> bool {
    let gate = || {
        let room = palette.parts.get(&p.part);
        p.opening
            .as_deref()
            .or_else(|| room.and_then(|r| r.shape.opening.as_deref()))
            == Some("gate")
    };
    p.door.is_some() || gate()
}

/// One door as it was asked to stand, kept on the craft by the part's key
/// (`construct.doors`): it wins over what the craft's state says of that door
/// alone, so one door opens and nothing else on the ship moves. What somebody
/// asked by hand stays until they ask again; what it opens for a visitor lasts
/// until the last of them is through.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Asked {
    /// How long it takes to open or to shut, seconds.
    pub s: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hand: Option<Hand>,
    /// The craft it opens for, each by a code of its own.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub visits: BTreeMap<String, Visit>,
}
/// Opened or shut by hand. All dates are whole seconds from the universe's present.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Hand {
    pub open: bool,
    pub since_s: i64,
    /// The state the craft stood in: put in another since, its doors stand as
    /// that one says.
    #[serde(default, rename = "in", skip_serializing_if = "Option::is_none")]
    pub within: Option<String>,
}
/// One craft the door opens for: from when, and when that craft is through.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Visit {
    pub from_s: i64,
    /// None: it stands in the way until it says so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_s: Option<i64>,
    #[serde(default, rename = "in", skip_serializing_if = "Option::is_none")]
    pub within: Option<String>,
}
impl Visit {
    fn end_s(&self, s: i64) -> i64 {
        self.until_s.map_or(i64::MAX, |u| u.max(self.from_s + s))
    }
    /// Whether the door is still kept open for it, or on its way there.
    pub fn holds(&self, s: i64, now_s: i64) -> bool {
        self.from_s <= now_s && now_s < self.end_s(s)
    }
}

/// One thing asked of a door, to be written at its date and again into every
/// later writing of the same craft's doors, so the order they were asked in
/// does not count.
pub enum Ask {
    Hand(Hand, i64),
    Visit(String, Visit),
}
impl Asked {
    /// How long it takes, in whole seconds: there by the end of its last one.
    pub fn whole_s(&self) -> i64 {
        self.s.ceil() as i64
    }
    /// This door with one more thing asked of it.
    pub fn with(mut self, ask: &Ask) -> Asked {
        let s = self.whole_s();
        match ask {
            Ask::Hand(h, at_s) => {
                if self.hand.as_ref().is_none_or(|x| x.since_s <= h.since_s) {
                    self.hand = Some(h.clone());
                    self.visits.retain(|_, v| v.from_s > *at_s);
                }
            }
            Ask::Visit(who, v) => {
                let by_hand = |h: &Hand| h.since_s > v.from_s && h.within == v.within;
                if self.hand.as_ref().is_some_and(by_hand) {
                    return self;
                }
                match self.visits.get_mut(who) {
                    // It comes again later: one stay, where the two touch.
                    Some(x) if x.from_s > v.from_s => {
                        if v.end_s(s) >= x.from_s {
                            x.from_s = v.from_s;
                        }
                    }
                    _ => {
                        self.visits.insert(who.clone(), v.clone());
                    }
                }
            }
        }
        self
    }
}

/// How a door stands.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stands {
    /// Open all the way.
    pub open: bool,
    /// Where it is moving: to open (true) or shut, and when it is there, seconds from the present.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub moving: Option<Moving>,
}
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Moving {
    pub to_open: bool,
    pub there_s: i64,
}

/// How a door stands at `now_s` (seconds from the present): open while a craft
/// it opened for is not through, else as it was left by hand, else as the
/// craft's state says, else as it is built.
pub fn stands(p: &BuiltPart, state: Option<&State>, asked: Option<&Asked>, now_s: i64) -> Stands {
    let left = left_as(p, state, asked, now_s);
    let held = asked.and_then(|a| held_open(a, state, now_s));
    match left.moving {
        None if left.open => left,
        Some(m) if m.to_open && !held.is_some_and(|h| h.open) => left,
        _ => held.unwrap_or(left),
    }
}

/// How it stands but for visitors: by hand, by the craft's state, or as built
/// (a door open and a gate shut, unless its part says).
pub fn left_as(p: &BuiltPart, state: Option<&State>, asked: Option<&Asked>, now_s: i64) -> Stands {
    let here = state.map(|s| s.id.as_str());
    let hand = asked.and_then(|a| Some((a.whole_s(), a.hand.as_ref()?)));
    if let Some((s, h)) = hand.filter(|(_, h)| h.within.as_deref() == here) {
        return if now_s < h.since_s + s {
            on_its_way(h.open, h.since_s + s)
        } else {
            still(h.open)
        };
    }
    still(match state.and_then(|s| s.poses.get(&p.key)) {
        Some(pose) => pose == DOOR_POSES[0],
        None => !built_shut(p),
    })
}
/// Whether its door is shut as built: a door open and a gate shut, unless the
/// part says, and a ramp that drops past level always shut (renderer
/// `builtShut`).
fn built_shut(p: &BuiltPart) -> bool {
    let falls = |d: &serde_json::Value| d["falls_deg"].as_f64().is_some_and(|x| x > 0.0);
    p.door.as_ref().is_some_and(falls) || p.shut.unwrap_or(p.door.is_none())
}
fn still(open: bool) -> Stands {
    Stands { open, moving: None }
}
fn on_its_way(to_open: bool, there_s: i64) -> Stands {
    Stands {
        open: false,
        moving: Some(Moving { to_open, there_s }),
    }
}

/// What its visitors make of it: one opening for all whose stays touch, shut
/// after the last. None once it is shut again.
fn held_open(a: &Asked, state: Option<&State>, now_s: i64) -> Option<Stands> {
    let s = a.whole_s();
    let here = state.map(|s| s.id.as_str());
    let mut stays: Vec<(i64, i64)> = a
        .visits
        .values()
        .filter(|v| v.within.as_deref() == here && v.from_s <= now_s)
        .map(|v| (v.from_s, v.end_s(s)))
        .collect();
    stays.sort_unstable();
    let (from_s, end_s) =
        stays
            .into_iter()
            .reduce(|g, v| if v.0 <= g.1 { (g.0, g.1.max(v.1)) } else { v })?;
    if now_s < from_s + s {
        Some(on_its_way(true, from_s + s))
    } else if now_s < end_s {
        Some(still(true))
    } else if now_s < end_s.saturating_add(s) {
        Some(on_its_way(false, end_s.saturating_add(s)))
    } else {
        None
    }
}

/// How long this door takes: the quickest change between two of the design's
/// states that stand it differently, else [`DOOR_S`].
pub fn takes_s(key: &str, states: &[State]) -> f64 {
    let pose = |id: &str| {
        states
            .iter()
            .find(|s| s.id == id)
            .and_then(|s| s.poses.get(key))
    };
    states
        .iter()
        .flat_map(|a| a.to.iter().map(move |c| (a, c)))
        .filter(|(a, c)| {
            let (x, y) = (a.poses.get(key), pose(&c.state));
            x.is_some() && y.is_some() && x != y
        })
        .map(|(_, c)| c.s)
        .fold(None, |m: Option<f64>, s| Some(m.map_or(s, |m| m.min(s))))
        .unwrap_or(DOOR_S)
}

/// A design's doors as they are in a state, each with its part and its size
/// where that is known: one on a part that was let go is not there.
pub fn doors_in<'a>(
    d: &'a Design,
    here: &'a Recipe,
    state: Option<&str>,
    palette: &Palette,
) -> Vec<(&'a BuiltPart, Option<&'a Doorway>, bool)> {
    here.parts
        .iter()
        .filter(|p| has_door(p, palette))
        .map(|p| {
            let size = d.sizes.as_ref().and_then(|s| s.doors.get(&p.key));
            let turns = size.is_some_and(|w| w.turns_in.iter().any(|t| Some(t.as_str()) == state));
            (p, size, turns)
        })
        .collect()
}

/// A design's own size in a state; none where nobody has measured it.
pub fn across_in(d: &Design, state: Option<&str>) -> Option<[f64; 3]> {
    let s = d.sizes.as_ref()?;
    let first = d.states.first().map_or("", |x| x.id.as_str());
    s.across_m.get(state.unwrap_or(first)).copied()
}

#[cfg(test)]
#[path = "doors_tests.rs"]
mod tests;
