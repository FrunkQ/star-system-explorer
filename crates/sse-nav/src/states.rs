//! A ship's states (YD19; the Shipyard design section 21): one short list of
//! named states on a design, covering stages, stowed parts, carried craft and
//! spin. A state says, for each mount, whether it is joined, released, or let
//! out to a length (a boom or cable), the pose of each part that moves, and a
//! spin rate. Nothing else: "the stack", "upper stage alone", "radiators
//! stowed for a burn", "shuttle away", "split and spinning on cables" are all
//! states of one kind. Each state lists the states it can change to and how
//! long the change takes; a change that releases a mount cannot be undone.
//!
//! A mount is a placed part clipped to a carrier (its build `on`): releasing
//! it takes that part and everything clipped to it out of the ship.
//!
//! Spin, worked in the kernel's blocks: the felt gravity at a deck from the
//! spin rate and its distance from the axis (`sse.ship.spin_gravity`); for two
//! bodies let out on a cable, each one's distance from the shared centre of
//! mass (`sse.ship.spin_lever`). A spin is given as a rate or as the gravity
//! wanted at the decks, and the rate follows from their distance
//! (`sse.station.spin_rate`, the law a station's hull is spun by).
//!
//! A section is some of the parts turning while the rest of the ship stays as
//! it is: crew wheels on arms, a drum, a dish.

use crate::build::{BuiltPart, Palette, Recipe};
use crate::sums::run;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Felt gravity at a radius from a spin rate.
pub const SPIN_GRAVITY: &str = "sse.ship.spin_gravity";
/// A body's distance from the centre of mass of two on a line.
pub const SPIN_LEVER: &str = "sse.ship.spin_lever";

/// The spin that makes a gravity at a radius, a station's law.
pub const SPIN_RATE: &str = crate::station::SPIN_RATE;
/// Angular momentum; here of one section by itself.
pub const TURN_MOMENTUM: &str = "sse.ship.join_momentum";

/// At most this many turning sections in one state.
pub const MAX_SECTIONS: usize = 32;
/// Most gravity a spin can be set by, in standard gravities.
pub const MAX_FELT_G: f64 = 1.0e3;
/// At most this many states on one design.
pub const MAX_STATES: usize = 16;
/// At most this many changes out of one state.
pub const MAX_CHANGES: usize = 16;
/// Longest change, seconds (about eleven and a half days: unfolding, reeling out, spinning up).
pub const MAX_CHANGE_S: f64 = 1.0e6;
/// Longest cable or boom let out, metres.
pub const MAX_LET_OUT_M: f64 = 1.0e7;

/// One named state.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct State {
    pub id: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    /// Mounts that differ from joined, by the clipped part's build key.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub mounts: BTreeMap<String, Mount>,
    /// Poses of moving parts, by build key: a pose name on the part's motion.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub poses: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spin: Option<Spin>,
    /// Parts that turn while the rest of the ship does not (or turns with
    /// `spin`, and these on top of it).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sections: Vec<Section>,
    /// The states it can change to, and how long each change takes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub to: Vec<Change>,
}

/// A mount in a state: joined (the default), released, or let out.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Mount {
    /// `"joined"` or `"released"`.
    Word(String),
    /// Let out on a boom or cable to this length.
    LetOut { let_out_m: f64 },
}

impl Mount {
    pub fn released(&self) -> bool {
        matches!(self, Mount::Word(w) if w == "released")
    }
    pub fn let_out_m(&self) -> Option<f64> {
        match self {
            Mount::LetOut { let_out_m } => Some(*let_out_m),
            _ => None,
        }
    }
}

/// Some of the parts, turning together.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Section {
    /// The parts that turn, by build key; each takes with it what `carried`
    /// says.
    pub parts: Vec<String>,
    /// How they turn: about the line of the part the first is clipped to,
    /// unless `axis` says another way. An axis the other way round turns them
    /// the other way.
    pub spin: Spin,
}

fn is_zero(v: &f64) -> bool {
    *v == 0.0
}

/// A spin about the ship's axis, by its rate or by the gravity wanted.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Spin {
    /// Turns per minute; zero for none.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub rpm: f64,
    /// The gravity wanted at the decks, in standard gravities, in place of a
    /// rate: the rate follows from how far out they are.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub felt_g: Option<f64>,
    /// The axis, in the ship's frame (default along its length).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub axis: Option<[f64; 3]>,
    /// The decks' distance from the axis, where the parts do not give it (a
    /// spun hull's radius, SSE3's spin radius); worked from a let-out mount
    /// when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub radius_m: Option<f64>,
    /// Each crew room's own floor, metres from the axis, by build key: the
    /// builder measures them on the build. A room not here is at `radius_m`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub floors_m: BTreeMap<String, f64>,
}

impl Spin {
    /// Is it asked to turn at all?
    pub fn turns(&self) -> bool {
        self.rpm > 0.0 || self.felt_g.is_some_and(|g| g > 0.0)
    }

    /// Turns a minute, with the decks `reach_m` from the axis; none where it
    /// is set by gravity and nothing says how far out they are.
    pub fn rpm_at(&self, reach_m: Option<f64>, g0: f64) -> Option<f64> {
        match self.felt_g {
            None => Some(self.rpm),
            Some(g) => reach_m.filter(|r| *r > 0.0).map(|r| {
                let [hz] = run(SPIN_RATE, &[g * g0, r]);
                hz * 60.0
            }),
        }
    }

    fn check(&self, what: &str) -> Result<(), String> {
        finite_in(&format!("{what} spin rpm"), self.rpm, 1.0e4)?;
        if let Some(g) = self.felt_g {
            finite_in(&format!("{what} spin felt_g"), g, MAX_FELT_G)?;
            if self.rpm > 0.0 {
                return Err(format!(
                    "{what}: a spin is set by rpm or by felt_g, not both"
                ));
            }
        }
        if let Some(r) = self.radius_m {
            finite_in(&format!("{what} spin radius_m"), r, MAX_LET_OUT_M)?;
        }
        for (k, r) in &self.floors_m {
            finite_in(&format!("{what} spin floors_m {k}"), *r, MAX_LET_OUT_M)?;
        }
        if let Some(a) = self.axis {
            if a.iter().any(|x| !x.is_finite()) || a.iter().all(|x| *x == 0.0) {
                return Err(format!("{what}: spin axis must be a direction"));
            }
        }
        Ok(())
    }
}

/// A change to another state.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Change {
    pub state: String,
    /// How long the change takes, seconds.
    pub s: f64,
}

fn valid_id(id: &str) -> bool {
    crate::part::valid_entry_id(id)
}

fn finite_in(what: &str, v: f64, max: f64) -> Result<(), String> {
    if v.is_finite() && (0.0..=max).contains(&v) {
        Ok(())
    } else {
        Err(format!("{what} must be from 0 to {max}, got {v}"))
    }
}

/// Check a design's states on their own: ids, changes between them, numbers.
pub fn check(states: &[State]) -> Result<(), String> {
    if states.len() > MAX_STATES {
        return Err(format!("at most {MAX_STATES} states"));
    }
    let ids: Vec<&str> = states.iter().map(|s| s.id.as_str()).collect();
    for (i, s) in states.iter().enumerate() {
        if !valid_id(&s.id) {
            return Err(format!("state id {:?} must be a-z, 0-9, '-' and '.'", s.id));
        }
        if ids[..i].contains(&s.id.as_str()) {
            return Err(format!("two states are called {:?}", s.id));
        }
        if s.name.chars().count() > 120 {
            return Err(format!("state {} name is too long", s.id));
        }
        for (k, m) in &s.mounts {
            match m {
                Mount::Word(w) if w == "joined" || w == "released" => {}
                Mount::Word(w) => {
                    return Err(format!(
                        "state {}: mount {k} must be joined, released or let out, got {w:?}",
                        s.id
                    ))
                }
                Mount::LetOut { let_out_m } => finite_in(
                    &format!("state {} mount {k} let_out_m", s.id),
                    *let_out_m,
                    MAX_LET_OUT_M,
                )?,
            }
        }
        if let Some(sp) = &s.spin {
            sp.check(&format!("state {}", s.id))?;
        }
        if s.sections.len() > MAX_SECTIONS {
            return Err(format!(
                "state {}: at most {MAX_SECTIONS} turning sections",
                s.id
            ));
        }
        for (n, x) in s.sections.iter().enumerate() {
            if x.parts.is_empty() {
                return Err(format!("state {}: a turning section names no part", s.id));
            }
            for (i, k) in x.parts.iter().enumerate() {
                if x.parts[..i].contains(k) || s.sections[..n].iter().any(|y| y.parts.contains(k)) {
                    return Err(format!("state {}: {k} is in a turning section twice", s.id));
                }
            }
            x.spin
                .check(&format!("state {} section {}", s.id, x.parts[0]))?;
        }
        if s.to.len() > MAX_CHANGES {
            return Err(format!("state {}: at most {MAX_CHANGES} changes", s.id));
        }
        for c in &s.to {
            if !ids.contains(&c.state.as_str()) {
                return Err(format!(
                    "state {}: changes to {:?}, which is not a state",
                    s.id, c.state
                ));
            }
            if c.state == s.id {
                return Err(format!("state {} changes to itself", s.id));
            }
            finite_in(
                &format!("state {} change to {} s", s.id, c.state),
                c.s,
                MAX_CHANGE_S,
            )?;
        }
    }
    Ok(())
}

/// Check states against the build they belong to: each mount is a placed
/// part clipped to a carrier, each pose a pose on that part's motion.
pub fn check_against(states: &[State], r: &Recipe, palette: &Palette) -> Result<(), String> {
    let by_key: BTreeMap<&str, &BuiltPart> = r.parts.iter().map(|b| (b.key.as_str(), b)).collect();
    for s in states {
        for k in s.mounts.keys() {
            let b = by_key
                .get(k.as_str())
                .ok_or_else(|| format!("state {}: no part {k:?} in the build", s.id))?;
            if b.on.is_none() {
                return Err(format!(
                    "state {}: {k} is not clipped to a carrier, so it has no mount to release or let out",
                    s.id
                ));
            }
        }
        if let Some(k) = s
            .sections
            .iter()
            .flat_map(|x| &x.parts)
            .find(|k| !by_key.contains_key(k.as_str()))
        {
            return Err(format!("state {}: no part {k:?} in the build", s.id));
        }
        for (k, pose) in &s.poses {
            let b = by_key
                .get(k.as_str())
                .ok_or_else(|| format!("state {}: no part {k:?} in the build", s.id))?;
            let part = palette.parts.get(&b.part);
            let gate = b
                .opening
                .as_deref()
                .or_else(|| part.and_then(|p| p.shape.opening.as_deref()))
                == Some("gate");
            if (b.door.is_some() || gate) && crate::build::DOOR_POSES.contains(&pose.as_str()) {
                continue;
            }
            let motion = part
                .and_then(|p| p.motion.as_ref())
                .ok_or_else(|| format!("state {}: {k} does not move", s.id))?;
            if !motion.poses.contains_key(pose) {
                return Err(format!(
                    "state {}: {k} has no pose {pose:?} (it has {})",
                    s.id,
                    motion.poses.keys().cloned().collect::<Vec<_>>().join(", ")
                ));
            }
        }
    }
    Ok(())
}

/// The keys clipped, directly or through others, to `root` (and `root`).
pub fn subtree(r: &Recipe, root: &str) -> Vec<String> {
    let mut out = vec![root.to_string()];
    let mut i = 0;
    while i < out.len() {
        let k = out[i].clone();
        for b in &r.parts {
            if b.on.as_deref() == Some(k.as_str()) && !out.contains(&b.key) {
                out.push(b.key.clone());
            }
        }
        i += 1;
    }
    out
}

fn in_line(b: &BuiltPart) -> bool {
    matches!(b.place.as_deref(), None | Some("front" | "behind"))
}

/// The keys that turn when `root` does, itself first: what is clipped to it,
/// directly or through others. A part in the ship's own line (a drum between
/// two hulls) turns with what is on its sides and not with the hull that goes
/// on from its ends, which runs in bearings there. The renderer's
/// `ship-states.ts` keeps the same rule.
pub fn carried(r: &Recipe, root: &str) -> Vec<String> {
    let line = r
        .parts
        .iter()
        .find(|b| b.key == root)
        .is_some_and(|b| b.on.is_none() || in_line(b));
    let mut out = vec![root.to_string()];
    for b in &r.parts {
        if b.on.as_deref() == Some(root) && !(line && in_line(b)) {
            out.extend(subtree(r, &b.key));
        }
    }
    out
}

/// The section each part turns with, by its place in `sections`: of two that
/// carry it, the one it is clipped nearer to.
pub fn turning_with(r: &Recipe, sections: &[Section]) -> BTreeMap<String, usize> {
    let mut out: BTreeMap<String, (usize, usize)> = BTreeMap::new();
    for (i, s) in sections.iter().enumerate() {
        for root in &s.parts {
            let all = carried(r, root);
            for k in &all {
                // Fewer parts carried is further out.
                if out.get(k).is_none_or(|(_, n)| all.len() < *n) {
                    out.insert(k.clone(), (i, all.len()));
                }
            }
        }
    }
    out.into_iter().map(|(k, (i, _))| (k, i)).collect()
}

/// The angular momentum, kg m²/s, of `kg` going round `radius_m` out at `rpm`.
pub fn part_momentum(kg: f64, radius_m: f64, rpm: f64) -> f64 {
    let [h] = run(
        TURN_MOMENTUM,
        &[kg, radius_m, rpm / 60.0, kg, 0.0, 0.0, 0.0, 0.0],
    );
    h
}

/// The build as it stands in a state: released mounts and what hangs off
/// them are gone.
pub fn recipe_in(r: &Recipe, s: &State) -> Recipe {
    let mut gone: Vec<String> = vec![];
    for (k, m) in &s.mounts {
        if m.released() {
            gone.extend(subtree(r, k));
        }
    }
    let mut out = r.clone();
    out.parts.retain(|b| !gone.contains(&b.key));
    out
}

/// The two sides of a let-out mount: the part let out and what hangs off it,
/// and the rest.
pub fn sides(r: &Recipe, key: &str) -> (Recipe, Recipe) {
    let out = subtree(r, key);
    let mut far = r.clone();
    far.parts.retain(|b| out.contains(&b.key));
    if let Some(p) = far.parts.iter_mut().find(|b| b.key == key) {
        p.on = None;
    }
    let mut near = r.clone();
    near.parts.retain(|b| !out.contains(&b.key));
    (near, far)
}

/// A change that releases a mount joined (or let out) before cannot be undone.
pub fn one_way(from: &State, to: &State) -> bool {
    to.mounts
        .iter()
        .any(|(k, m)| m.released() && !from.mounts.get(k).is_some_and(Mount::released))
}

/// Felt gravity, m/s², at `radius_m` from the axis at `rpm`.
pub fn felt_gravity(rpm: f64, radius_m: f64) -> f64 {
    let [g] = run(SPIN_GRAVITY, &[rpm / 60.0, radius_m]);
    g
}

/// Distances from the shared centre of mass of two bodies `length_m` apart:
/// (near, far) for masses `m_near` and `m_far`, kilograms.
pub fn lever(length_m: f64, m_near: f64, m_far: f64) -> (f64, f64) {
    let [near] = run(SPIN_LEVER, &[length_m, m_near, m_far]);
    let [far] = run(SPIN_LEVER, &[length_m, m_far, m_near]);
    (near, far)
}
