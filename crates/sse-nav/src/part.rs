//! One part record (YD0, `sse.part/1`, the Yard design section 3): the
//! base-parts record frozen as a named, strict format. Every pack that holds
//! parts (`palette.parts`, or the files `builds.parts` names) holds them in
//! this shape; an unknown field is refused, never dropped, so the settings
//! door refuses the pack in words (a part that does not read refuses its pack).
//!
//! A part states inputs: its shape (geometry follows), its figures (most
//! worked out by blocks; the rest are the maker's claim, judged by
//! `check_part`), its connection points and how it scales. It never holds a
//! sum (a ship's wet mass, a delta-v) or a range typed by hand: those are
//! the kernel's. Ids follow the pack contract (`handover/design/SSE4-pack-contract.md`
//! section 2): bare in an `sse.*` pack, under the maker segment otherwise.
//!
//! [`Part::check`] is the format check the Yard, the store and the app all
//! run (one file of cases, `tests/formats/sse.part-1.json`); the physics
//! verdict is `check_part`'s, in the kernel.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

pub const FORMAT: &str = "sse.part/1";

/// What a part may be for. A part with no figures is a `decoration` and
/// says so. Labels for the builder's palette and the sums' kind rows; never
/// a rule by themselves.
pub const KINDS: &[&str] = &[
    "bay",
    "deck",
    "decoration",
    "dish",
    "drive",
    "engine",
    "habitat",
    "legs",
    "light",
    "node",
    "pod",
    "power",
    "radiator",
    "sensor",
    "shell",
    "shield",
    "solar",
    "stage",
    "store",
    "tank",
    "truss",
    "weapon",
    "wing",
];

/// Shape hints the renderer draws and the geometry reads.
pub const HINTS: &[&str] = &["box", "dish", "lathe", "panel", "truss"];

/// Where a connection point sits.
pub const PLACES: &[&str] = &["bay", "behind", "front", "hull", "port"];

/// What a connection carries. A propellant line may name what flows in it,
/// `propellant:<id>` (a data sheet row or mix id; YD18, design 18.4 fix 3);
/// a bare `propellant` carries whatever its store holds.
pub const LINES: &[&str] = &["air", "people", "power", "propellant"];

/// When a running part draws on its mix (YD18, design 18.4 fix 2).
pub const WHEN: &[&str] = &["always", "ftl", "on_call", "thrust"];

/// At most this many `runs_on` records on one part.
pub const MAX_RUNS_ON: usize = 8;

/// What a store holds (YD18, design 18.4 fix 1): a data sheet row or mix id,
/// how much by mass where the part fixes it (else its room at the held
/// thing's density), and how it is kept.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Holds {
    pub of: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kg: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub keep: Option<Keep>,
}

/// How a store keeps what it holds: the power it needs all the time, the
/// share lost each day while kept, and what happens without the power.
/// Boil-off of cold propellant and an antimatter trap are this one record
/// with different numbers.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Keep {
    #[serde(default)]
    pub power_w: f64,
    /// Share of the load lost per day while kept (0 to 1).
    #[serde(default)]
    pub loss_per_day: f64,
    /// Share lost per day with no power (0 to 1); ignored when it all goes at once.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unpowered_loss_per_day: Option<f64>,
    /// Lose the power and the whole load goes at once (a trap failing).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub all_at_once: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

/// One thing a part runs on (YD18, design 18.4 fix 2): a mix drawn at a rate
/// at full, the electric draw, the heat left over, and when it runs. Engines,
/// reactors, life support and an FTL projector all read it, and endurance
/// (what is held over the rate) is worked for each.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RunsOn {
    /// A data sheet mix id, or a row (oxygen for breathing).
    pub mix: String,
    /// Kilograms drawn per second at full.
    pub kg_s: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draw_w: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heat_w: Option<f64>,
    pub when: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

/// How a moving part moves (YD19, design section 21 point 7).
pub const MOTIONS: &[&str] = &["hinge", "reel", "slide"];
/// At most this many poses on one motion.
pub const MAX_POSES: usize = 8;

/// One stated motion and the named poses along it: a hinge (axis and angle,
/// degrees), a slide (direction and length, metres) or a reel (a cable's
/// length, metres). A pose is a place along the motion, never a second shape.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Motion {
    pub kind: String,
    /// The hinge line's or slide's direction, in the part's frame.
    pub axis: [f64; 3],
    /// A point on the hinge line, in the part's frame (default its origin).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<[f64; 3]>,
    /// Pose name to angle in degrees (hinge) or length in metres (slide, reel).
    pub poses: BTreeMap<String, f64>,
}

/// A line's name and what flows in it: `propellant:<id>` gives
/// (`propellant`, Some(id)).
pub fn line_parts(l: &str) -> (&str, Option<&str>) {
    match l.split_once(':') {
        Some((k, id)) => (k, Some(id)),
        None => (l, None),
    }
}

/// How a figure is known (the app's `FigureMark`): `cited` (a source says
/// it), `derived` (worked out, `why` says how), `authored` (the maker's own
/// claim), `predicted` (from a trend, CM15), `estimated` (a stand-in until read).
pub const MARKS: &[&str] = &["authored", "cited", "derived", "estimated", "predicted"];

/// Caps on untrusted parts (design section 9.1).
pub const MAX_POINTS: usize = 64;
pub const MAX_PROFILE: usize = 64;
pub const MAX_FIGURES: usize = 64;
pub const MAX_RULES: usize = 32;
pub const MAX_ID: usize = 96;
pub const MAX_NAME: usize = 120;
pub const MAX_TEXT: usize = 2000;
/// Largest length in metres a part may give (a kilometre spine is 1e3).
pub const MAX_SIZE_M: f64 = 1.0e6;
/// Caps on the reserved look fields (design section 10): `materials`
/// entries, named `looks`, and bytes of one look record as JSON.
pub const MAX_MATERIALS: usize = 16;
pub const MAX_LOOKS: usize = 16;
pub const MAX_LOOK_BYTES: usize = 64 * 1024;

/// A figure on a part, with where it comes from.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Figure {
    pub v: f64,
    #[serde(default)]
    pub unit: String,
    #[serde(default)]
    pub src: String,
    #[serde(default)]
    pub mark: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub check: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    /// A second source that agrees (`cross_check`), by citation key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cross_check: Option<String>,
}

/// The part's shape, drawn from a hint (design section 10: no uploaded
/// models in the first Yard).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Shape {
    pub hint: String,
    pub length_m: f64,
    pub radius_m: f64,
    /// A lathe's outline: `[along 0..1, radius share 0..]` pairs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<Vec<[f64; 2]>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span_m: Option<f64>,
    /// A panel's tip as a share of its root.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub taper: Option<f64>,
    /// How far a panel's tip sits behind its root.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sweep_m: Option<f64>,
    /// A lathe drawn with this many flat sides (a faceted bus).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sides: Option<u32>,
    /// A drawing variant the renderer knows ("capsule", "port", "open"
    /// trusswork, "flat" panel facing along its carrier's axis, "marking" a
    /// landing pad's painted ring and number, "room" a prefabricated room of cells, "wheel" what it stands on):
    /// presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub look: Option<String>,
    /// A room's cell, how many of its ends are half round, and what its walls
    /// carry ("door", "gate", "blind"; windows when missing): presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cell_m: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub round_ends: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opening: Option<String>,
    /// What a room carries on its roof ("vents", "tanks", "cupola"...):
    /// presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roof: Option<String>,
    /// How much of its block a room that is no plain block fills, 0 to 1 (a ball, a dome, a tower that steps in);
    /// all of it when missing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fills: Option<f64>,
    /// Flat-sided bodies in place of the hint's own: a wedge, an armoured
    /// hull, a leg with its foot. Its volume and area follow them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solids: Option<Vec<Solid>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape_src: Option<String>,
}

/// One flat-sided body of a part: outlines along it, joined corner to corner.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Solid {
    /// "dark" glass and openings, "trim" frames and legs: presentation only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tone: Option<String>,
    /// Lit as one rounded skin, not as flat walls: presentation only.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub smooth: bool,
    pub stations: Vec<Station>,
}

/// An outline across a part: its share along from the stern, and its corners
/// `[y, z]` in the part's radius, convex and anticlockwise seen from the nose.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Station {
    pub at: f64,
    pub corners: Vec<[f64; 2]>,
}

/// Caps on a part's flat-sided bodies.
pub const MAX_SOLIDS: usize = 32;
pub const MAX_CORNERS: usize = 24;

/// The solids are drawable: outlines in order along the part, the same corners
/// in each, convex and anticlockwise.
fn check_solids(solids: &[Solid]) -> Result<(), String> {
    if solids.is_empty() || solids.len() > MAX_SOLIDS {
        return Err(format!("a shape has 1 to {MAX_SOLIDS} solids"));
    }
    for s in solids {
        let n = s.stations.first().map_or(0, |a| a.corners.len());
        if s.stations.len() < 2 || s.stations.len() > MAX_PROFILE {
            return Err(format!("a solid has 2 to {MAX_PROFILE} stations"));
        }
        if !(3..=MAX_CORNERS).contains(&n) {
            return Err(format!("an outline has 3 to {MAX_CORNERS} corners"));
        }
        if let Some(t) = &s.tone {
            one_of("tone", t, &["dark", "trim"])?;
        }
        for (i, a) in s.stations.iter().enumerate() {
            finite("a station's place", a.at)?;
            if i > 0 && a.at <= s.stations[i - 1].at {
                return Err("a solid's stations run from its stern to its nose".into());
            }
            if a.corners.len() != n {
                return Err("a solid's outlines have the same number of corners".into());
            }
            for c in &a.corners {
                finite("a corner", c[0])?;
                finite("a corner", c[1])?;
            }
            let turn = |k: usize| {
                let (p, q, r) = (a.corners[k], a.corners[(k + 1) % n], a.corners[(k + 2) % n]);
                (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0])
            };
            if (0..n).any(|k| turn(k) < -1e-9) {
                return Err("an outline is convex, its corners anticlockwise".into());
            }
        }
    }
    Ok(())
}

/// How a part grows when the builder stretches or widens it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scale {
    /// `fixed`, `volume` or `area`.
    pub law: String,
    #[serde(default)]
    pub stretch: bool,
    #[serde(default)]
    pub widen: bool,
    /// Its two ends may be narrowed on their own (a hull section drawn to a
    /// cone or a shoulder): a build's `ends` then sets its outline.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub taper: bool,
    #[serde(default)]
    pub with_volume: Vec<String>,
    #[serde(default)]
    pub with_area: Vec<String>,
    #[serde(default)]
    pub src: String,
}

/// A connection point.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Point {
    pub id: String,
    pub place: String,
    pub size_m: f64,
    #[serde(default)]
    pub lines: Vec<String>,
    pub at: [f64; 3],
    pub facing: [f64; 3],
}

/// What a part demands of the ship it is on (compound ships ruling 14A.5,
/// the Yard design section 3; the app's `ShapeRule`): the builder warns
/// and offers, never refuses.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PartRule {
    /// One of [`RULES`].
    pub kind: String,
    /// keep_away: metres the crew must be kept from it; shadow_cone: half
    /// angle in degrees; radiator_area: m2; couches_past_g: the push in g
    /// past which the crew must lie in couches.
    pub v: f64,
    #[serde(default)]
    pub why: String,
    #[serde(default)]
    pub src: String,
}

/// The part rules the builder knows.
pub const RULES: &[&str] = &[
    "clear_view",
    "couches_past_g",
    "keep_away",
    "pusher_plate",
    "radiator_area",
    "shadow_cone",
];

/// What a part with a function does, by reference to the tables that hold
/// the function itself, so a sensor on a ship really senses (one place).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Does {
    /// A sensor kind id from a pack's `sensors.kinds` (SN1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sense: Option<String>,
    /// A fitting id from the palette's `fittings` (a couch, a berth), and how many.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fitting: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<u32>,
}

/// Paint areas, a finish, where a name and a logo may go: presentation only.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Surface {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub paint_areas: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub finish: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name_at: Option<[f64; 3]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logo_at: Option<[f64; 3]>,
}

/// A price in a named unit of account (question 6): shown, never summed.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Cost {
    pub v: f64,
    pub unit: String,
}

/// One part, `sse.part/1`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Part {
    /// Optional on a part inside a pack; a part file alone says it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    pub id: String,
    pub name: String,
    pub kind: String,
    /// It can fly on its own (a stage, a probe).
    #[serde(default)]
    pub alone: bool,
    #[serde(default)]
    pub figures: BTreeMap<String, Figure>,
    #[serde(default)]
    pub points: Vec<Point>,
    pub shape: Shape,
    pub scale: Scale,
    /// The base-tech advance it carries; its figures come from there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub advance: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub era: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub era_src: Option<String>,
    /// The year it first exists.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub year: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub year_src: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maker: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub credit: Option<String>,
    /// Overrides the pack's licence where it differs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub licence: Option<String>,
    /// Whole-part check state (`unverified`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub check: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_src: Option<String>,
    /// The reactant mix it burns (YD17a): a data sheet `mixes` id.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mix: Option<String>,
    /// Reaction mass it carries besides its mix, as mix ids.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub carries: Vec<String>,
    /// A store's load and how it is kept (YD18).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub holds: Option<Holds>,
    /// What it draws as it runs (YD18).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub runs_on: Vec<RunsOn>,
    /// How it moves, and its poses (YD19).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub motion: Option<Motion>,
    /// Whether an engine's own fuel or a lining keeps its bell cool, so that
    /// it does not glow (TV12). Unsaid, one that burns its fuel is cooled.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cooled: Option<bool>,
    /// `fuel`, `electric`, or a named source for a fictional drive.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub energy_from: Option<String>,
    /// A stage's engine, by part id.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wall_material: Option<String>,
    /// A weapon's reach terms (sse-sense `reach`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon: Option<BTreeMap<String, Value>>,
    /// A lamp's figures (LT1): `flux_lm`, `beam_deg`, `efficacy_lm_w`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub light: Option<BTreeMap<String, f64>>,
    /// Carried by a person, not fitted to a ship (LT1 hand lamp): the
    /// builder's palette leaves it out.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub carried: bool,
    /// What is still to be read from a source.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub to_read: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rules: Vec<PartRule>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub does: Option<Does>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surface: Option<Surface>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cost: Option<Cost>,
    /// A fictional part's answers to base-tech's `fictional_where`
    /// questions (light, heat, momentum, energy), by question id.
    #[serde(rename = "where", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub r#where: BTreeMap<String, String>,
    /// Reserved for what a part looks like (design section 10): an
    /// `sse.form/1` record. Read as an opaque object until the look lands.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub form: Option<Value>,
    /// Reserved: a list of `sse.material/1` records, opaque for now.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub materials: Vec<Value>,
    /// Reserved: named alternative looks, each a form plus materials.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub looks: BTreeMap<String, Value>,
}

/// An entry id: `a-z`, `0-9`, `-` and `.`, starting with a letter or digit.
pub fn valid_entry_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_ID
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'.')
        && id
            .bytes()
            .next()
            .is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && !id.ends_with('.')
        && !id.contains("..")
}

fn finite(what: &str, v: f64) -> Result<(), String> {
    if v.is_finite() {
        Ok(())
    } else {
        Err(format!("{what} must be a finite number"))
    }
}

fn size(what: &str, v: f64) -> Result<(), String> {
    finite(what, v)?;
    if v > 0.0 && v <= MAX_SIZE_M {
        Ok(())
    } else {
        Err(format!(
            "{what} must be more than 0 and at most {MAX_SIZE_M} m, got {v}"
        ))
    }
}

fn text(what: &str, s: &str, max: usize) -> Result<(), String> {
    if s.chars().count() > max {
        return Err(format!("{what} is longer than {max} characters"));
    }
    if s.chars().any(|c| c.is_control() && c != '\n') {
        return Err(format!("{what} holds a control character"));
    }
    Ok(())
}

/// A finite number from 0 to `max`.
fn share_or_more(what: &str, v: f64, max: f64) -> Result<(), String> {
    finite(what, v)?;
    if (0.0..=max).contains(&v) {
        Ok(())
    } else if max.is_finite() {
        Err(format!("{what} must be from 0 to {max}, got {v}"))
    } else {
        Err(format!("{what} must not be below 0, got {v}"))
    }
}

fn one_of(what: &str, v: &str, list: &[&str]) -> Result<(), String> {
    if list.contains(&v) {
        Ok(())
    } else {
        Err(format!("{what} {v:?} is not one of {}", list.join(", ")))
    }
}

impl Part {
    /// Read and check a part.
    pub fn read(v: &Value) -> Result<Part, String> {
        let id = v["id"].as_str().unwrap_or("a part").to_string();
        let p: Part = serde_json::from_value(v.clone()).map_err(|e| format!("part {id}: {e}"))?;
        p.check().map_err(|e| format!("part {id}: {e}"))?;
        Ok(p)
    }

    /// What is wrong with it as a record (its physics is `check_part`'s).
    pub fn check(&self) -> Result<(), String> {
        if let Some(f) = &self.format {
            if f != FORMAT {
                return Err(format!("format must be {FORMAT}, got {f:?}"));
            }
        }
        if !valid_entry_id(&self.id) {
            return Err(format!(
                "id {:?} must be a-z, 0-9, '-' and '.', at most {MAX_ID} long",
                self.id
            ));
        }
        if self.name.trim().is_empty() {
            return Err("a part needs a name".into());
        }
        if let Some(h) = &self.holds {
            if !valid_entry_id(&h.of) {
                return Err(format!("holds {:?} must be a sheet row or mix id", h.of));
            }
            if let Some(kg) = h.kg {
                share_or_more("holds kg", kg, f64::INFINITY)?;
            }
            if let Some(k) = &h.keep {
                share_or_more("keep power_w", k.power_w, f64::INFINITY)?;
                share_or_more("keep loss_per_day", k.loss_per_day, 1.0)?;
                if let Some(u) = k.unpowered_loss_per_day {
                    share_or_more("keep unpowered_loss_per_day", u, 1.0)?;
                }
                if let Some(w) = &k.why {
                    text("keep why", w, MAX_TEXT)?;
                }
            }
        }
        if let Some(m) = &self.motion {
            one_of("motion kind", &m.kind, MOTIONS)?;
            if m.axis.iter().any(|x| !x.is_finite()) || m.axis.iter().all(|x| *x == 0.0) {
                return Err("motion axis must be a direction".into());
            }
            for x in m.at.iter().flatten() {
                finite("motion at", *x)?;
            }
            if m.poses.is_empty() || m.poses.len() > MAX_POSES {
                return Err(format!("a motion has 1 to {MAX_POSES} poses"));
            }
            for (k, v) in &m.poses {
                if !valid_entry_id(k) {
                    return Err(format!("pose name {k:?} must be a-z, 0-9, '-' and '.'"));
                }
                finite(&format!("pose {k}"), *v)?;
                if m.kind == "hinge" && v.abs() > 360.0 {
                    return Err(format!("pose {k}: a hinge turns at most 360 degrees"));
                }
                if m.kind != "hinge" && !(0.0..=MAX_SIZE_M).contains(v) {
                    return Err(format!("pose {k}: a length from 0 to {MAX_SIZE_M} m"));
                }
            }
        }
        if self.runs_on.len() > MAX_RUNS_ON {
            return Err(format!("at most {MAX_RUNS_ON} runs_on records"));
        }
        for r in &self.runs_on {
            if !valid_entry_id(&r.mix) {
                return Err(format!("runs_on {:?} must be a mix or sheet row id", r.mix));
            }
            one_of("runs_on when", &r.when, WHEN)?;
            share_or_more("runs_on kg_s", r.kg_s, f64::INFINITY)?;
            for (w, v) in [("draw_w", r.draw_w), ("heat_w", r.heat_w)] {
                if let Some(v) = v {
                    share_or_more(&format!("runs_on {w}"), v, f64::INFINITY)?;
                }
            }
            if let Some(w) = &r.why {
                text("runs_on why", w, MAX_TEXT)?;
            }
        }
        for m in self.mix.iter().chain(&self.carries) {
            if !valid_entry_id(m) {
                return Err(format!(
                    "mix {m:?} must be a mix id (a-z, 0-9, '-' and '.')"
                ));
            }
        }
        text("name", &self.name, MAX_NAME)?;
        one_of("kind", &self.kind, KINDS)?;
        one_of("shape hint", &self.shape.hint, HINTS)?;
        size("shape length_m", self.shape.length_m)?;
        size("shape radius_m", self.shape.radius_m)?;
        if let Some(s) = self.shape.span_m {
            size("shape span_m", s)?;
        }
        if let Some(f) = self.shape.fills {
            finite("shape fills", f)?;
            if !(f > 0.0 && f <= 1.0) {
                return Err(format!("shape fills must be above 0 and up to 1, got {f}"));
            }
        }
        if let Some(t) = self.shape.taper {
            finite("shape taper", t)?;
            if !(0.0..=1.0).contains(&t) {
                return Err(format!("shape taper must be 0 to 1, got {t}"));
            }
        }
        if let Some(s) = self.shape.sweep_m {
            finite("shape sweep_m", s)?;
        }
        if let Some(s) = &self.shape.solids {
            check_solids(s)?;
        }
        if let Some(p) = &self.shape.profile {
            if p.len() < 2 || p.len() > MAX_PROFILE {
                return Err(format!("a profile has 2 to {MAX_PROFILE} points"));
            }
            let mut last = -1.0;
            for [a, r] in p {
                finite("profile point", *a)?;
                finite("profile point", *r)?;
                if !(0.0..=1.0).contains(a) || *a < last || *r < 0.0 || *r > 1.0e3 {
                    return Err(
                        "profile points run 0 to 1 along, in order, with radius shares from 0"
                            .into(),
                    );
                }
                last = *a;
            }
        }
        one_of("scale law", &self.scale.law, &["area", "fixed", "volume"])?;
        if self.points.len() > MAX_POINTS {
            return Err(format!("at most {MAX_POINTS} connection points"));
        }
        let mut seen = std::collections::BTreeSet::new();
        for pt in &self.points {
            if pt.id.is_empty() || !seen.insert(pt.id.as_str()) {
                return Err(format!(
                    "connection point ids must be set and different ({:?})",
                    pt.id
                ));
            }
            one_of("point place", &pt.place, PLACES)?;
            size(&format!("point {} size_m", pt.id), pt.size_m)?;
            for l in &pt.lines {
                let (k, flows) = line_parts(l);
                one_of("point line", k, LINES)?;
                if let Some(id) = flows {
                    if k != "propellant" || !valid_entry_id(id) {
                        return Err(format!(
                            "point line {l:?}: only a propellant line names what flows, as propellant:<id>"
                        ));
                    }
                }
            }
            for x in pt.at.iter().chain(&pt.facing) {
                finite(&format!("point {} position", pt.id), *x)?;
            }
        }
        if self.figures.len() > MAX_FIGURES {
            return Err(format!("at most {MAX_FIGURES} figures"));
        }
        for (k, f) in &self.figures {
            if !k
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
            {
                return Err(format!("figure name {k:?} must be a-z, 0-9 and '_'"));
            }
            finite(&format!("figure {k}"), f.v)?;
            one_of(&format!("figure {k} mark"), &f.mark, MARKS)?;
            for s in [&f.why, &f.check, &f.cross_check].into_iter().flatten() {
                text(&format!("figure {k}"), s, MAX_TEXT)?;
            }
        }
        for k in self.scale.with_volume.iter().chain(&self.scale.with_area) {
            if !self.figures.contains_key(k) {
                return Err(format!(
                    "scale names figure {k:?}, which the part does not have"
                ));
            }
        }
        if let Some(y) = self.year {
            if !(-100_000..=1_000_000).contains(&y) {
                return Err(format!("year {y} is out of range"));
            }
        }
        if self.rules.len() > MAX_RULES {
            return Err(format!("at most {MAX_RULES} part rules"));
        }
        for r in &self.rules {
            one_of("rule", &r.kind, RULES)?;
            finite(&format!("rule {}", r.kind), r.v)?;
            text("rule why", &r.why, MAX_TEXT)?;
        }
        if let Some(c) = &self.cost {
            finite("cost", c.v)?;
            if c.v < 0.0 || c.unit.is_empty() {
                return Err("a cost is zero or more, in a named unit".into());
            }
        }
        if let Some(w) = &self.weapon {
            if !w.get("kind").is_some_and(Value::is_string) {
                return Err("a weapon names its kind".into());
            }
            for (k, v) in w {
                if k != "kind" && !v.as_f64().is_some_and(f64::is_finite) {
                    return Err(format!("weapon {k} must be a finite number"));
                }
            }
        }
        if let Some(l) = &self.light {
            for (k, v) in l {
                if !v.is_finite() || *v < 0.0 {
                    return Err(format!("light {k} must be a finite number, not below 0"));
                }
            }
        }
        for (k, s) in &self.r#where {
            text(&format!("where {k}"), s, MAX_TEXT)?;
        }
        if let Some(f) = &self.form {
            look_record("form", f)?;
        }
        if self.materials.len() > MAX_MATERIALS {
            return Err(format!("at most {MAX_MATERIALS} materials"));
        }
        for m in &self.materials {
            look_record("material", m)?;
        }
        if self.looks.len() > MAX_LOOKS {
            return Err(format!("at most {MAX_LOOKS} looks"));
        }
        for (k, l) in &self.looks {
            if !valid_entry_id(k) {
                return Err(format!("look name {k:?} must be a-z, 0-9, '-' and '.'"));
            }
            look_record(&format!("look {k}"), l)?;
        }
        for s in [
            &self.year_src,
            &self.era_src,
            &self.size_src,
            &self.credit,
            &self.maker,
            &self.licence,
            &self.shape.shape_src,
        ]
        .into_iter()
        .flatten()
        {
            text("text", s, MAX_TEXT)?;
        }
        Ok(())
    }

    /// True when it states nothing physics reads.
    pub fn is_decoration(&self) -> bool {
        self.kind == "decoration"
    }
}

/// A reserved look record: an object, at most [`MAX_LOOK_BYTES`] as JSON.
fn look_record(what: &str, v: &Value) -> Result<(), String> {
    if !v.is_object() {
        return Err(format!("{what} must be an object"));
    }
    let n = serde_json::to_string(v)
        .map(|t| t.len())
        .unwrap_or(usize::MAX);
    if n > MAX_LOOK_BYTES {
        return Err(format!("{what} is {n} bytes, at most {MAX_LOOK_BYTES}"));
    }
    Ok(())
}
