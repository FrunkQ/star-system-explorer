//! The kernel message protocol (H9.1). These types are the single source:
//! TypeScript types are generated from them (`packages/contracts/src/generated`)
//! by `cargo test -p sse-kernel` via ts-rs. Never hand-write them in TS.
//!
//! Wire form is JSON text at the worker boundary (ADR 0003). Requests carry
//! `"op"`, responses carry `"type"`.

use crate::op_read::{arg_description, compiled_note, description, read_arg, BadRequest};
use serde::{Deserialize, Serialize};
use sse_op_table::OpTable;
use std::collections::BTreeMap;
use ts_rs::TS;

/// A role's audience and what it is called on the Switchboard (`known_to`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct RoleAudience {
    pub audience: String,
    pub label: String,
}

/// What an audience is told in place of a fact (`set_known`), and the thing
/// whose showing ends it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct ToldInstead {
    #[ts(type = "unknown")]
    pub value: serde_json::Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub until: Option<String>,
}

/// A text field where null (`Some(None)`) says something different from the
/// field left out (`None`).
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct TextOrNull(pub Option<Option<String>>);

impl TextOrNull {
    pub fn left_out(&self) -> bool {
        self.0.is_none()
    }
}

impl<'de> Deserialize<'de> for TextOrNull {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Option::deserialize(d).map(|x| TextOrNull(Some(x)))
    }
}

/// A design something is built to when it is made (`create`): its id, the
/// address segment it goes under (`ship`, `station`, `site`), and its name.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct BuiltTo {
    pub id: String,
    pub kind: String,
    pub label: String,
    /// What `construct.design` holds, for a thing that is one of its kind and
    /// keeps its own (`{build: ...}`, or a station's shape) rather than
    /// pointing at a kept design (BM1: a base laid out for its spot).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub made: Option<serde_json::Value>,
}

/// An engine a screen tries out before it is written: a built thing's form.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct TryEngine {
    /// The engine it stands in for; a new one when there is none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub address: Option<String>,
    /// `shkadov-thruster` or `caplan-thruster`.
    pub form: String,
    #[serde(default)]
    pub settings: std::collections::BTreeMap<String, f64>,
    /// `{from_s, to_s, when, off}`, as the form's own `runs`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub runs: Option<serde_json::Value>,
}

/// Cost class of an operation in deterministic work units (build plan 2).
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export)]
pub enum Cost {
    Trivial,
    Light,
    Medium,
    Heavy,
}

impl From<sse_flow::CostClass> for Cost {
    fn from(c: sse_flow::CostClass) -> Self {
        match c {
            sse_flow::CostClass::Trivial => Cost::Trivial,
            sse_flow::CostClass::Light => Cost::Light,
            sse_flow::CostClass::Medium => Cost::Medium,
            sse_flow::CostClass::Heavy => Cost::Heavy,
        }
    }
}

/// FW1: a storm over a dam (`read_dams`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct DamStorm {
    /// How hard it rains on the land above the wall, mm of the world's own
    /// liquid a day of 86,400 s.
    pub rain_mm_day: f64,
    /// How long it rains so, s (default 10 hours).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub lasts_s: Option<f64>,
    /// How wide the storm is, m: it rains on no more land than it covers.
    /// All the land that drains to the dam where nobody says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub across_m: Option<f64>,
    /// How far down the valley the flood is followed, m (default 6 km, at
    /// most 30).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub run_m: Option<f64>,
    /// How much of the sky the trees down the valley close, 0 to 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub woods: Option<f64>,
    /// Places whose own flood is wanted, `[lat_deg, lon_deg]` each.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub places: Option<Vec<[f64; 2]>>,
}

/// Capability tiers. A device measures its speed once in work units per
/// second (the client times the `benchmark` job; the kernel never reads a
/// clock) and gets the highest tier whose minimum it meets.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TierDef {
    pub tier: String,
    pub min_units_per_second: f64,
    /// Highest cost class this tier runs locally. Above it: ask the GM machine
    /// for recorded results when connected, or offer a reduced form.
    pub runs_up_to: Cost,
}

pub fn tiers() -> Vec<TierDef> {
    vec![
        TierDef {
            tier: "basic".into(),
            min_units_per_second: 0.0,
            runs_up_to: Cost::Light,
        },
        TierDef {
            tier: "standard".into(),
            min_units_per_second: 2.0e5,
            runs_up_to: Cost::Medium,
        },
        TierDef {
            tier: "capable".into(),
            min_units_per_second: 2.0e6,
            runs_up_to: Cost::Heavy,
        },
    ]
}

/// One row of the op table (`Request::TABLE`), made by `#[derive(OpTable)]`
/// from the op's `#[op(...)]` line. Adding an op: `handover/how-to-add-an-op.md`.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct OpDef {
    /// The op's name on the wire (the variant in snake case).
    pub op: &'static str,
    pub cost: Cost,
    /// Changes nothing a later call can see (the state, the record, the
    /// campaign's now, branches, jobs, the stack): checked against the
    /// contract by `every_reading_op_leaves_the_state_alone`.
    pub reads: bool,
    /// Who may ask it (the one permission check, `sse_core::access`): `gm`,
    /// `seat` (anyone at the table, reads shown through their own audience)
    /// or a role. The kernel door refuses a caller who does not hold it.
    pub needs: &'static str,
    /// What a device below the cost class gets instead, or a note on the cost.
    pub edge: &'static str,
    /// The response `type`s it gives besides `error`.
    pub answers: &'static [&'static str],
    /// How a write travels (`#[op(door = ...)]`): `shared` (a logged write
    /// intent, replayed on every screen), `local` (this machine's working
    /// state only) or `opening` (starts a universe). `None` for a read.
    pub door: Option<&'static str>,
    /// For a write that writes, door = "shared" only when asked: the field that makes it one
    /// (true or given); without it the op only previews and is a read.
    pub writes_when: Option<&'static str>,
    /// For a write, the scopes of state it can change (`#[op(touches = ...)]`,
    /// KR2c): `system`, `clock`, `sky`, `flights`, `stack`, `record`, `known`,
    /// `branches`, `jobs`, `session`. Empty for a read.
    pub touches: &'static [&'static str],
    /// What the op does, for the GM and for callers: its variant's `///`
    /// comment. Read it through `op_read::description`: the browser kernel
    /// leaves the text out of the table (`compiled_note`).
    pub doc: &'static str,
    /// Whether outside callers may rely on its name and shape: `settled`,
    /// `settling` (may still change) or `internal` (the app's own).
    pub stability: &'static str,
    /// Names that are universe dates wherever they sit inside its arguments
    /// (`**.epoch_s`: at any depth).
    pub dates: &'static [&'static str],
    /// The request's arguments, in declaration order.
    pub args: &'static [ArgDef],
}

/// A request that would not parse, put down to one argument
/// (`Request::arg_error`): its op, the argument, and why.
#[derive(Clone, PartialEq, Debug)]
pub struct ArgError {
    pub op: &'static str,
    pub arg: &'static str,
    /// The argument's refusal code (`#[arg(code)]`, else `bad_request`).
    pub code: &'static str,
    pub message: String,
}

/// One argument of an op (`OpDef::args`), from its field on the variant.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct ArgDef {
    /// The name on the wire.
    pub name: &'static str,
    /// The Rust type, as written (`Option<String>`, `i64`, `serde_json::Value`).
    pub ty: &'static str,
    /// Its type as callers read it (`number (metres)`, `date (universe
    /// seconds)`, `list of text`, `NavSystem`).
    pub api: &'static str,
    /// A request may leave it out (`Option`, or `#[serde(default)]`).
    pub optional: bool,
    /// Its `///` comment, if any (`op_read::arg_description` reads it).
    pub doc: &'static str,
    /// `universe` (whole seconds from the origin) or `from_parent` (seconds
    /// from its parent's date) when it is a date.
    pub date: Option<&'static str>,
    /// Paths inside it that are universe dates.
    pub dates: &'static [&'static str],
}

impl OpDef {
    /// The request's field names, as on the wire.
    pub fn fields(&self) -> impl Iterator<Item = &'static str> {
        self.args.iter().map(|a| a.name)
    }
}

/// One field of a request that says who is asking (`Request::caller_fields`).
pub enum Who<'a> {
    Text(&'a mut String),
    MaybeText(&'a mut Option<String>),
    /// An item's audience (a note, holding or link): checked where it is written.
    Json(&'a mut Option<serde_json::Value>),
}

/// The fields of one request that say who is asking: the audience a read is
/// shown to or a grant is for, the writer or author it is recorded under, and
/// the seat an intent is sent from. The kernel door sets them from the caller.
#[derive(Default)]
pub struct CallerFields<'a> {
    pub audience: Option<Who<'a>>,
    pub writer: Option<Who<'a>>,
    pub by: Option<Who<'a>>,
    pub seat: Option<Who<'a>>,
}

/// A request's `at_s` as a whole second on the campaign clock
/// (`Request::at_s`): every type an op's date field may have.
pub trait DateField {
    fn date(&self) -> Option<i64>;
}

impl DateField for i64 {
    fn date(&self) -> Option<i64> {
        Some(*self)
    }
}

impl DateField for sse_core::time::Seconds {
    fn date(&self) -> Option<i64> {
        Some(self.0.s)
    }
}

impl DateField for f64 {
    fn date(&self) -> Option<i64> {
        self.is_finite().then(|| self.floor() as i64)
    }
}

/// Several dates (`orbits_at`): no one date, so the call reads the
/// constants at the campaign's now.
impl DateField for Vec<i64> {
    fn date(&self) -> Option<i64> {
        None
    }
}

impl<T: DateField> DateField for Option<T> {
    fn date(&self) -> Option<i64> {
        self.as_ref().and_then(T::date)
    }
}

/// An op as `hello` lists it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct OpInfo {
    pub op: String,
    pub cost: Cost,
    /// What a device below the cost class gets instead.
    pub edge: String,
    /// Changes nothing a later call can see.
    pub reads: bool,
    /// Who may ask it (the one permission check): `gm`, `seat` or a role.
    pub needs: String,
    /// The response types it gives besides `error`.
    pub answers: Vec<String>,
    /// What the op does.
    pub doc: String,
    /// How a write travels: `shared`, `local` or `opening`; absent for a read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub door: Option<String>,
    /// For a write only when asked: the field that makes it one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub writes_when: Option<String>,
    /// `settled`, `settling` (may still change) or `internal`.
    pub stability: String,
    /// Names that are universe dates anywhere inside its arguments.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<String>>", optional)]
    pub dates: Vec<String>,
    /// For a write, the scopes of state it can change; absent for a read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub touches: Option<Vec<String>>,
    /// Its arguments, in order.
    pub args: Vec<ArgInfo>,
}

/// An op's argument as `hello` lists it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ArgInfo {
    pub name: String,
    /// Its type as callers read it (`number (metres)`, `date (universe
    /// seconds)`, `list of text`, `NavSystem`).
    #[serde(rename = "type")]
    pub ty: String,
    /// A request may leave it out.
    pub optional: bool,
    /// What it is, when its field says (empty when it does not).
    pub doc: String,
    /// `universe` or `from_parent` when it is a date.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub date: Option<String>,
    /// Paths inside it that are universe dates.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<String>>", optional)]
    pub dates: Vec<String>,
}

impl From<&OpDef> for OpInfo {
    fn from(d: &OpDef) -> Self {
        OpInfo {
            op: d.op.into(),
            cost: d.cost,
            edge: d.edge.into(),
            reads: d.reads,
            needs: d.needs.into(),
            answers: d.answers.iter().map(|a| (*a).into()).collect(),
            doc: description(d).into(),
            door: d.door.map(Into::into),
            writes_when: d.writes_when.map(Into::into),
            stability: d.stability.into(),
            dates: d.dates.iter().map(|x| (*x).into()).collect(),
            touches: (!d.touches.is_empty())
                .then(|| d.touches.iter().map(|t| (*t).into()).collect()),
            args: d
                .args
                .iter()
                .map(|a| ArgInfo {
                    name: a.name.into(),
                    ty: a.api.into(),
                    optional: a.optional,
                    doc: arg_description(d, a).into(),
                    date: a.date.map(Into::into),
                    dates: a.dates.iter().map(|x| (*x).into()).collect(),
                })
                .collect(),
        }
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct InputSpec {
    pub value: f64,
    /// Unit id (see Units::standard and packs); SI if absent.
    #[serde(default)]
    #[ts(optional)]
    pub unit: Option<String>,
    /// catalogued | resolved | derived | authored | authored-impossible. Default authored.
    #[serde(default)]
    #[ts(optional)]
    pub source: Option<String>,
}

/// RB7: the world a flow reads its climate conditions from: a body of a
/// system in the open universe, or a weather fixture by its label.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(deny_unknown_fields)]
pub struct FlowWorld {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub system: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub body: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub fixture: Option<String>,
}

/// CT1: one row of the closed list of start points.
#[derive(Clone, PartialEq, Eq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StartPointRow {
    pub id: String,
    /// As a screen says it: "When a system is formed".
    pub words: String,
    /// What a flow there is run for: "each solid world".
    pub runs_for: String,
    /// Run by the screen (a page, a picture), not by the kernel's own work.
    pub on_screen: bool,
    /// A chain of the user's own may start here (`attach` in a change set).
    pub own: bool,
}

/// CT2: a star or world and what is known of it, for the campaign's own
/// chains where the kernel holds no system to read (the sample system).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct OwnThing {
    pub thing: String,
    /// `star`, `planet` or `moon`.
    pub kind: String,
    /// The `thing` it circles.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub parent: Option<String>,
    /// By fact name; a number is SI unless it names a unit.
    pub facts: BTreeMap<String, StartFact>,
}

/// CT2: one of the campaign's own chains at one thing.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct OwnRow {
    pub flow: String,
    pub thing: String,
    /// What each input read of the thing, SI; one that is not known is left out.
    pub inputs: BTreeMap<String, f64>,
    /// What it publishes there, by quantity kind.
    pub values: BTreeMap<String, DerivedValue>,
    /// Why it does not start for this thing, in words.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub held: Option<String>,
    /// CT3: the facts of the thing it sets, by name.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    #[ts(as = "Option<BTreeMap<String, SetFact>>", optional)]
    pub sets: BTreeMap<String, SetFact>,
    /// The tags its tag blocks put on the thing (true) or take off (false).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    #[ts(as = "Option<BTreeMap<String, bool>>", optional)]
    pub tags: BTreeMap<String, bool>,
    /// The same, with why: what is noted once the chains have settled.
    #[serde(skip)]
    #[ts(skip)]
    pub said: Vec<sse_flow::tags::TagSaid>,
}

/// CT3: one fact a chain of the campaign's own sets.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SetFact {
    /// The value set, SI.
    pub value: f64,
    /// What the kernel has without the chain; left out where it has none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub was: Option<f64>,
    /// The condition that started it, in words; left out where it has none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub because: Option<String>,
}

/// CT1: where one flow starts, and when it last ran for the thing asked of.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FlowStartsRow {
    pub flow: String,
    /// Its starts, as the flow declares them; empty: runs only when asked.
    pub starts: Vec<FlowStart>,
    /// The kernel works these same steps out itself, without the flow.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(as = "Option<bool>", optional)]
    pub kernel_direct: bool,
    /// The last run for the thing at each start point; none noted: empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<FlowRan>>", optional)]
    pub ran: Vec<FlowRan>,
    /// CT3b: its starts as it ships, where the campaign has changed them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub shipped: Option<Vec<FlowStart>>,
    /// CT3b: what it gives at `world.resolved` is shown and nothing more; the
    /// kernel works the same quantities out itself.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(as = "Option<bool>", optional)]
    pub shown_only: bool,
    /// CT3b: where a GM may not start it, by start point, with why. Asked of
    /// one flow only; a chain of one's own has none here.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    #[ts(as = "Option<BTreeMap<String, String>>", optional)]
    pub not_at: BTreeMap<String, String>,
}

/// CT3b: whether a chain starts for one thing, now and as tried.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StartsForRow {
    pub thing: String,
    pub now: bool,
    pub then: bool,
    /// Why it would not start, in words.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub held: Option<String>,
}

/// CT1: one start of a flow.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FlowStart {
    /// The start point's id.
    pub at: String,
    /// For which things, in words; left out: all the point runs for.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub when: Option<String>,
    /// The same condition as data (the one condition language).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub condition: Option<serde_json::Value>,
    /// The kinds this start gives; left out: all the flow publishes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<String>>", optional)]
    pub gives: Vec<String>,
}

/// CT1: one thing known of a world, for a flow's condition.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(untagged)]
pub enum StartFact {
    Flag(bool),
    Text(String),
    Number(InputSpec),
}

/// CT1: one noted run of a flow.
#[derive(Clone, PartialEq, Eq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FlowRan {
    /// The start point.
    pub start: String,
    /// The campaign date it was worked out for, seconds on the campaign clock.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub at_s: Option<i64>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AuthoredEdit {
    pub address: String,
    pub field: String,
    /// Any JSON value without NaN.
    #[ts(type = "unknown")]
    pub value: serde_json::Value,
    /// Universe time of the edit, seconds from the origin.
    pub occurred_at_s: i64,
    /// GM marks an edit as physically impossible (allowed, tagged).
    #[serde(default)]
    pub impossible: bool,
}

/// A field of view for `sky_from_here`: galactic longitude and latitude
/// of its centre, degrees, and its half angle.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SkyCone {
    pub l_deg: f64,
    pub b_deg: f64,
    pub half_angle_deg: f64,
}

/// One edit of a batch (`set_authored_batch`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct BatchEdit {
    pub address: String,
    pub field: String,
    #[ts(type = "unknown")]
    pub value: serde_json::Value,
    #[serde(default)]
    #[ts(optional)]
    pub impossible: Option<bool>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export)]
pub enum JobSpec {
    /// Deterministic benchmark: `units` Kepler solves. Used for capability tiers.
    Benchmark { units: u32 },
    /// K1 (editing design 15): one field of one body swept from `from` to
    /// `to` in `count` steps (`log` spacing when `log`), each step resolved
    /// on a what-if branch that is thrown away at the end: per step the
    /// value, the asked `results`, the class label (`packs` and `scheme`, as
    /// `classify_preview`) and the stability verdict about the body. Where
    /// the label or the verdict changes between steps, the tipping point is
    /// narrowed by halving `refine` times (default 4). One unit is one
    /// resolve. A result name is a fact on the body or a dotted path into
    /// its `resolved_system` surface (`climate.t_mean_k`).
    Sweep {
        system: String,
        address: String,
        field: String,
        from: f64,
        to: f64,
        count: u32,
        #[serde(default)]
        #[ts(optional)]
        log: Option<bool>,
        #[serde(default)]
        results: Vec<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        packs: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional)]
        scheme: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        refine: Option<u32>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
    },
}

/// What `tow_line` tows: a design as it stands, or a lump of stated mass.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TowLoad {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub design: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aboard: Option<sse_nav::design::Aboard>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mass_t: Option<f64>,
}

#[derive(Clone, Debug, Serialize, TS, OpTable)]
#[serde(tag = "op", rename_all = "snake_case")]
#[ts(export)]
#[op_table(handler = crate::Kernel, answer = Result<Response, Response>)]
pub enum Request {
    /// The kernel's facts: its version, protocol, harness and draw algorithm,
    /// every op with its cost class, description and arguments (the op table),
    /// and the device tiers. Safe to send first, before any stack or universe.
    #[op(trivial, reads, answers = "hello")]
    Hello,
    /// Load the pack stack every later call runs on: `packs` bottom to top,
    /// as `sse.pack/2` documents. Gives the stack's id and physics hash, or
    /// why it was refused.
    #[op(
        light,
        writes,
        needs = "seat",
        door = "opening",
        touches = "stack system sky flights known record clock",
        answers("stack_loaded", "stack_rejected")
    )]
    LoadStack {
        #[ts(type = "unknown[]")]
        packs: Vec<serde_json::Value>,
    },
    /// The one pack fingerprint (pack contract `sse.pack/2` section 5,
    /// `id@version#hex` of the canonical content hash) of each pack given,
    /// or of the loaded stack's packs, bottom first, when none are given.
    /// Saves key pack stubs on it; the store records it on publish.
    #[op(trivial, reads, answers = "pack_fingerprints")]
    PackFingerprint {
        #[serde(default)]
        #[ts(type = "unknown[]", optional)]
        packs: Vec<serde_json::Value>,
    },
    /// Plan a push to the store (push to the store PS2, design section 4):
    /// from what was picked, follow every id the key table's `refers_to`
    /// rows name, and place each thing by its pack: in a pack that ships
    /// with the app it is used and never copied (`standard`); in a pack on
    /// Explorers it is named as a need at the version in use (`needs`);
    /// yours and unpublished, it comes along (`comes`); someone else's from
    /// a file, or nowhere, it stays, with why (`stays`). A picked key with
    /// no row goes only as a whole pack (`whole_only`). Looks in the stack's
    /// built-in packs, the packs given, and the campaign's own designs.
    /// With `make`, also makes the one `sse.pack/2` pack that would go, its
    /// fingerprint, and the old-to-new ids of a first push. Sends nothing.
    #[op(
        light,
        reads,
        answers = "push_planned",
        edge = "reads the stack's built-in packs that carry a key it follows"
    )]
    PlanPush {
        /// What was picked: things as `family/id` (`designs/alex.wayfarer`,
        /// `palette/parts/alex.ring`) or a whole pack as `pack:<id>`.
        pick: Vec<String>,
        /// Packs to look in besides the built-in ones, bottom first: each
        /// `{pack, place?}`, `pack` an `sse.pack/2` document and `place` one
        /// of `app`, `store`, `mine`, `file` (left out: read from its id:
        /// `sse.` app, `local.` and `campaign.` mine, else file).
        #[serde(default)]
        #[ts(
            type = "{ pack: unknown, place?: \"app\" | \"store\" | \"mine\" | \"file\" }[]",
            optional
        )]
        packs: Vec<serde_json::Value>,
        /// Make the pack too: `{id, version, title?, summary?, licence?,
        /// maker?, fan_setting?, changes?, built_on?, figures?}`.
        #[serde(default)]
        #[ts(type = "unknown", optional)]
        make: Option<serde_json::Value>,
    },
    /// Open a new, empty universe named `id` (its root address) from `seed`
    /// (any text), on the stack in force. Everything later in it is drawn from
    /// the seed and the authored chronicle, so the same seed and the same
    /// edits give the same universe on every device.
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "opening",
        touches = "stack system sky flights known record clock branches jobs session",
        answers = "universe_opened"
    )]
    OpenUniverse { id: String, seed: String },
    /// Who asks from here on (the one permission check, `sse_core::access`):
    /// a seat `{seat, authority, audience, roles?}`. A kernel starts as the
    /// game master's; a player's session lowers it after opening, and it
    /// never goes back up: once lowered, only the same seat may be set again.
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "local",
        touches = "session system sky flights stack record known branches jobs clock",
        answers = "caller_set"
    )]
    SetCaller {
        #[ts(
            type = "{ seat: string; authority: \"gm\" | \"player\"; audience: string; roles?: string[] }"
        )]
        caller: serde_json::Value,
        /// What this seat may send and what applies without asking (`may_send`, `auto_approve`, as the seat plan's
        /// seat), so `send_intent` judges the caller's own intents by the one rule. Absent: the GM sends anything,
        /// a player nothing.
        #[serde(default)]
        #[ts(optional, type = "{ may_send?: string[]; auto_approve?: unknown[] }")]
        rules: Option<serde_json::Value>,
    },
    /// Apply one change the game master's machine already decided and logged
    /// (a player's screen replaying the GM's log, p2p.ts): `request` runs as
    /// the GM's. On a player's own machine this is a trust point the room
    /// guards (changes are taken from the GM's machine only); it gives no
    /// more than that machine could already do to itself.
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "local",
        touches = "system clock sky flights stack record known branches jobs session",
        answers = "authored",
        edge = "the request's own cost"
    )]
    Replay {
        #[ts(type = "Request")]
        request: Box<Request>,
    },
    /// Set one authored fact (`edit`: an address, a field, a value and the
    /// date it holds from), chronicled as one `authored.set` event. A tag set
    /// on keeps its exclusive group and joins the campaign's tags.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "players send intents"
    )]
    SetAuthored { edit: AuthoredEdit },
    /// Many authored edits at one time, chronicled as ONE `authored.set`
    /// event (a paste on the Build desk is one undo step). The whole batch
    /// is refused if any address is outside the universe or any value is
    /// malformed. Impossible and possible edits go in separate batches.
    /// `evidence` is `authored` (the default) or `catalogued`, for facts
    /// entered from a published catalogue (the start sheet's Sol); a
    /// catalogued batch may hold no impossible edit. `source` is the
    /// citation, kept on the event and shown in `resolved_system`'s evidence.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "one event for the whole batch"
    )]
    SetAuthoredBatch {
        edits: Vec<BatchEdit>,
        occurred_at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        evidence: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        source: Option<String>,
    },
    /// Withdraw a subject and everything under it from `at_s` on (Undo of
    /// a paste, or removing a body): it drops out of scene, resolved_system
    /// and systems. Nothing is deleted; the history keeps the event. What
    /// went round it (K13, editing design 10A): `leave` them round its own
    /// host (the default, Alex 24 Nov 2026), `take` them too ("remove them
    /// too"), or `hand` them to `to`, keeping their motion (`keep`, default
    /// `motion`) or a tidy orbit. One event, so one step.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "one authored event, nothing deleted"
    )]
    Withdraw {
        address: String,
        at_s: i64,
        #[serde(default)]
        #[ts(optional, type = "\"take\" | \"leave\" | \"hand\"")]
        others: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        to: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "\"tidy\" | \"motion\"")]
        keep: Option<crate::orbits::Keep>,
    },
    /// Bring a withdrawn subject back from `at_s` on (Redo), with every fact
    /// it had.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "one authored event"
    )]
    Restore { address: String, at_s: i64 },
    /// Every chronicled event about the subject at `address` or anything
    /// under it, in order: id, kind, date, evidence and subjects.
    #[op(trivial, reads, answers = "history")]
    History {
        address: String,
        /// Also give each event's fact changes at exactly this address (the ship's Log names what a refit
        /// changed). Off by default, so the plain answer is unchanged.
        #[serde(default)]
        #[ts(optional)]
        changes: Option<bool>,
    },
    /// The hash of the universe's state at `at_s`, whole or for the subjects
    /// at or under `scope`: two devices agree on a state exactly when their
    /// hashes do.
    #[op(light, reads, answers = "state_hash")]
    StateHash {
        #[serde(default)]
        #[ts(optional)]
        scope: Option<String>,
        at_s: i64,
    },
    /// Run the stack's flow `flow` on `inputs` (each a value with an optional
    /// unit) and give every quantity it publishes, with the pack it came from.
    #[op(
        light,
        reads,
        answers = "derived",
        edge = "per flow: the flow's highest atom cost class applies"
    )]
    Derive {
        flow: String,
        inputs: BTreeMap<String, InputSpec>,
        /// RB7: the world a flow that reads a climate is asked for. Its
        /// inputs of kind `climate.conditions` and `climate.key` are filled
        /// from it, so `inputs` holds only the flow's numbers. A number left
        /// out of `inputs` is the world's own fact, where the kernel knows it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        world: Option<FlowWorld>,
        /// DM6: the campaign date the blocks are asked at (seconds on the
        /// campaign clock). A constant with a history on the sheet is read
        /// at that date; with none, the date changes nothing. Left out, the
        /// campaign's now.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        at_s: Option<i64>,
        /// CT1: the start point (`flow_starts`) this run is made for, such as
        /// `page.built`. The flow must declare it. Left out: it only runs
        /// here, because somebody asked.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        start: Option<String>,
        /// CT1: the address of the thing the run is for, so `flow_starts` can
        /// say when the flow last ran for it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        thing: Option<String>,
        /// CT1: with `start`, what is known of the thing, by fact name (a
        /// number with its unit, a flag or a text; `parent.` for its host's).
        /// The flow's own condition is asked of these and of the inputs, and
        /// a value whose condition does not hold is left out and said in
        /// `held`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        facts: Option<BTreeMap<String, StartFact>>,
    },
    /// What starts each physics flow: the list of start points, in words, and
    /// for each flow of the stack the ones it starts at. A flow that starts at
    /// none runs only when somebody asks. With `thing` (an address), also when
    /// each flow last ran for it under the physics in force.
    #[op(light, reads, answers = "flow_starts")]
    FlowStarts {
        /// One flow; left out, all of them.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        flow: Option<String>,
        /// The address of the star or world to say the last run for.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        thing: Option<String>,
    },
    /// Runs the campaign's own physics chains that start at `start`, for every
    /// star and world of their kind, after the kernel's own work there. Gives
    /// the quantities they publish and, where one does not start, why. Reads a
    /// system, or the `things` given with their facts; changes neither.
    #[op(medium, reads, answers = "own_chains")]
    OwnChains {
        /// A start point (see `flow_starts`).
        start: String,
        /// The system to read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[arg(api = "address")]
        system: Option<String>,
        /// The things themselves, for a system the kernel holds no record of.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        things: Option<Vec<OwnThing>>,
        /// Only this star or world.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[arg(api = "address")]
        thing: Option<String>,
        /// The date to read the system at; left out, its present.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Before a chain's start is changed: which stars and worlds it would start
    /// for with `starts` in place of the ones it has now, and which it starts
    /// for today, with the difference in words. Asks the conditions only;
    /// nothing is run and nothing is changed.
    #[op(medium, reads, answers = "starts_previewed")]
    StartsPreview {
        /// A flow of the stack, or the id of a chain not made yet.
        flow: String,
        /// The starts to try, as a flow document writes them: a start point's
        /// id, or `{"at", "when", "gives"}`.
        #[ts(type = "Array<unknown>")]
        starts: Vec<serde_json::Value>,
        /// For a chain of one's own, the kind of thing it is to run for;
        /// left out, the kind it has, or any.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        to: Option<String>,
        /// The facts it is to set, to say on how many things.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(as = "Option<Vec<String>>", optional)]
        sets: Vec<String>,
        /// The system to read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[arg(api = "address")]
        system: Option<String>,
        /// The things themselves, for a system the kernel holds no record of.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        things: Option<Vec<OwnThing>>,
        /// The date to read the system at; left out, its present.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Works a star or world out from the start again (CT4): every result the
    /// kernel keeps to save time is dropped, so the next read of it runs the
    /// whole of its physics, and so does the next read of any other. The facts
    /// and the record stay as they are, so the same physics gives the same
    /// world.
    #[op(light, reads, needs = "gm", answers = "world_redone")]
    RedoWorld {
        /// The star or world.
        world: String,
    },
    /// How the stack's flow `flow` arrives at the quantity `kind` for `inputs`:
    /// the steps, the blocks and the values on the way, in words.
    #[op(light, reads, answers = "explanation")]
    Explain {
        flow: String,
        inputs: BTreeMap<String, InputSpec>,
        kind: String,
        /// RB7: as `derive`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        world: Option<FlowWorld>,
        /// DM6: as `derive`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// One deterministic draw: number `counter` of the named `stream` at
    /// `address`, from the universe's seed, as 16 hex digits and a fraction
    /// in [0, 1). The same call gives the same draw on every device.
    #[op(trivial, reads, answers = "drawn")]
    Draw {
        address: String,
        stream: String,
        counter: u32,
    },
    /// Open a what-if branch of the universe named `label`, from the
    /// chronicle as it stands; edits on it (`branch_set`) change nothing else
    /// until it is committed or discarded. Gives the branch's id.
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "local",
        touches = "branches",
        answers = "branch_opened"
    )]
    Branch { label: String },
    /// Set one authored fact on the what-if branch `branch` (as `set_authored`
    /// on the main universe).
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "local",
        touches = "branches",
        answers = "authored"
    )]
    BranchSet { branch: String, edit: AuthoredEdit },
    /// The hash of the what-if branch `branch`'s state at `at_s` (as
    /// `state_hash`).
    #[op(light, reads, answers = "state_hash")]
    BranchStateHash { branch: String, at_s: i64 },
    /// Keep the what-if branch `branch`: its edits join the universe's
    /// chronicle as of `at_s`, and the branch closes.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record branches",
        answers = "committed"
    )]
    Commit { branch: String, at_s: i64 },
    /// Throw away the what-if branch `branch` and everything on it.
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "local",
        touches = "branches",
        answers = "discarded"
    )]
    Discard { branch: String },
    /// Start a long job (`job`: a benchmark or a sweep), to run in budgeted
    /// steps with `step_job`. Gives the job's id and its total work units.
    #[op(
        trivial,
        writes,
        door = "local",
        needs = "seat",
        touches = "jobs",
        answers = "job_started",
        edge = "the job itself has a cost class by size"
    )]
    StartJob { job: JobSpec },
    /// Run up to `budget` work units of a job.
    #[op(
        light,
        writes,
        door = "local",
        needs = "seat",
        touches = "jobs",
        answers("job_done", "job_progress"),
        edge = "budget bounds the work per call, so a step never blocks for long"
    )]
    StepJob { job: u32, budget: u32 },
    /// Stop the job `job` and drop its work.
    #[op(
        trivial,
        writes,
        needs = "seat",
        door = "local",
        touches = "jobs",
        answers = "job_cancelled"
    )]
    CancelJob { job: u32 },
    /// The open universe's run manifest as it stands now (H5.6): the stack
    /// it runs on and the authored chronicle hash.
    #[op(trivial, reads, answers = "manifest")]
    Manifest,
    /// A scene (H6.7, H8.1): what `audience` has been shown of everything at
    /// or under `scope` at `at_s`, after the campaign's data views. `gm` is
    /// the GM seat. `data_view` shows every subject through that one view
    /// (a lens or a preview) instead of the grants.
    #[op(
        light,
        reads,
        answers = "scene",
        edge = "linear in the facts within the scope; any device builds its own scenes"
    )]
    Scene {
        audience: String,
        scope: String,
        #[serde(default)]
        #[ts(optional)]
        data_view: Option<String>,
        at_s: i64,
        /// A draft `provides.other.observe` setup to build with instead of
        /// the stack's (a preview before Apply). Nothing is recorded.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        observe: Option<serde_json::Value>,
    },
    /// Describe the registered atoms (ports with quantity kinds, dimensions
    /// and valid ranges, parameters with defaults, ranges and descriptions,
    /// cost class, references, explain text), for editors and Orac. All of
    /// them, or only `ids`.
    #[op(trivial, reads, answers = "atoms")]
    Atoms {
        #[serde(default)]
        #[ts(optional)]
        ids: Option<Vec<String>>,
    },
    /// The Scanned button: flip `address` between the campaign's before and
    /// after views for `audience`. Chronicled; pressing again undoes. GM only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "known record",
        answers = "scan_toggled"
    )]
    ScanToggle {
        address: String,
        audience: String,
        at_s: i64,
    },
    /// Grant `audience` the data view `view` of `address` and everything under
    /// it, or with no `view` take the grant back. With `default`, `address` is
    /// the universe root and the view is the audience's starting view. One
    /// `observe.grant` event. GM only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "known record",
        answers = "granted"
    )]
    Grant {
        address: String,
        audience: String,
        #[serde(default)]
        #[ts(optional)]
        view: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        default: Option<bool>,
        at_s: i64,
    },
    /// SV1: what each audience knows of `address` at `at_s` (absent: now):
    /// per audience the rung (the data view in force), the landmark
    /// (`gm_only`, `heard_of`, `known`), the thing's one-field exceptions,
    /// cover stories (SV5) and a future-dated change still waiting. With
    /// `field`, each landmark is that field's. `roles` are the audiences of
    /// roles the table has now; each gets a row after the record's own seats.
    /// GM only.
    #[op(
        trivial,
        reads,
        needs = "gm",
        answers = "known_to",
        edge = "one scene of one address per audience"
    )]
    KnownTo {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        field: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        roles: Option<Vec<RoleAudience>>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// SV1: set what `audience` knows: a thing's landmark (`landmark` null
    /// takes its own grant back) or, with `field`, one field's exception
    /// (null drops it). `scope` is `this` (the default), `children` (the
    /// thing and everything under it that has its own setting) or
    /// `{list: [addresses]}`. `from_s` is when the news reaches them (later
    /// waits on the campaign clock; earlier: known since). `told` with a
    /// `field` is a cover story (SV5): they are told its `value` in place of
    /// the true one, unmarked, until the field is next set or, with `until`,
    /// they hear of the thing at that address. What the table (`everyone`) is
    /// told, every seat with no setting of its own is told. ONE
    /// `observe.grant` event, so one undo. GM only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "known record",
        answers = "known_set",
        edge = "one grant event over the scope's addresses"
    )]
    SetKnown {
        address: String,
        audience: String,
        #[ts(type = "string | null")]
        landmark: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        field: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        scope: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        told: Option<ToldInstead>,
        #[serde(default)]
        #[ts(optional)]
        from_s: Option<i64>,
        at_s: i64,
    },
    /// SV1: put back what one `set_known` changed (its `undo` id), as one
    /// more dated event. GM only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "known record",
        answers = "known_set",
        edge = "one grant event"
    )]
    UndoKnown { undo: String, at_s: i64 },
    /// SV1: for each audience, how many things at or under `bounds` stand at
    /// each landmark at `at_s` (absent: now), counted only over what the
    /// GM's scene holds (the table ledger, SV4). GM only.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "known_counted",
        edge = "one scene of the bounds per audience"
    )]
    KnownIn {
        bounds: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Look ahead (T2): age a system to `target_myr` (the star's age, Myr)
    /// on a new chronicle branch and return its fate: dated transitions with
    /// their reasons, and the star and planets at every step. `system` is an
    /// `sse-time` SystemSpec (`tests/fixtures/time/solar-system.json` is one);
    /// its `system` address must be in the open universe. Settings come from
    /// the stack's `provides.other.time` unless `settings` is given. Nothing
    /// touches the main chronicle until `commit_look_ahead`; `discard` and
    /// `branch_state_hash` take the returned branch as for any branch.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "branches",
        answers = "looked_ahead",
        edge = "GM edit: a Solar System run to a cold white dwarf is about 0.2 M work units; weak devices ask the GM machine"
    )]
    LookAhead {
        #[ts(type = "unknown")]
        system: serde_json::Value,
        target_myr: f64,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        settings: Option<serde_json::Value>,
    },
    /// "Make this system this old, today" (top-level design 12.2 and 17.1):
    /// the campaign's now stays put and this system's star is made `age_myr`
    /// old at it (older or younger), by an authored `system.age_shift`.
    /// The kernel then works back one plausible birthplace and path for the
    /// star in the galaxy (a `system.origin` event, evidence resolved), unless
    /// the GM has pinned one (`origin.pinned`). `composition`: `follow`
    /// (default: its [Fe/H] becomes the gas of that birthplace, written as
    /// `star.metallicity_z`; the planets are not re-derived yet) or `keep`
    /// (birthplaces weighed by it, marked unusual when no birthplace of that
    /// age explains it). IMPOSSIBLE (allowed, stamped with why) only when no
    /// origin fits. GM machine only.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "system record",
        answers = "system_age_set",
        edge = "the campaign's galaxy grown once (about a second native) and a few hundred ring reads"
    )]
    SetSystemAge {
        system: String,
        age_myr: f64,
        #[serde(default)]
        #[ts(optional)]
        composition: Option<String>,
    },
    /// Commit a look-ahead branch (top-level design 12.2). `accept` names
    /// what accepting means, at star age `move_now_myr` (default the
    /// look-ahead's target):
    /// - `campaign_now`: "make this the campaign's now". The one campaign
    ///   clock moves on by the years between, so every system is that much
    ///   older; the branch is kept as this system's future.
    /// - `system_age`: "make this system this old, today". The clock stays;
    ///   this star's birth moves earlier instead (the look-ahead is run again
    ///   from the earlier birth, so its events fall before today), with a
    ///   reconstructed origin as `set_system_age`. The default when only
    ///   `move_now_myr` is given.
    ///
    /// With neither, the branch is kept as history and nothing moves.
    /// (T2's per-system `system.now_year` is no longer written.)
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system clock flights record branches",
        answers = "committed",
        edge = "with accept system_age, the look-ahead again plus set_system_age"
    )]
    CommitLookAhead {
        branch: String,
        #[serde(default)]
        #[ts(optional)]
        accept: Option<String>,
        /// For `system_age`: `follow` (default) or `keep`, as `set_system_age`.
        #[serde(default)]
        #[ts(optional)]
        composition: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        move_now_myr: Option<f64>,
        /// Also write the aged state as facts under the usual field names
        /// (`orbit.semi_major_axis`, `orbit.eccentricity`, `orbit.inclination`,
        /// `body.engulfed`, the star's `body.mass`, `body.radius`,
        /// `star.effective_temperature`, `star.luminosity`, `star.phase`; SI),
        /// dated at the snapshot at or before `move_now_myr`, else the last.
        #[serde(default)]
        #[ts(optional)]
        write_back: Option<bool>,
    },
    /// Import an SSE 3 save (the text of its `starmap.json` or `system.json`):
    /// the imported universe's facts and the difference report. With
    /// `reconstruct` (candidate histories to search, F9), each known system
    /// also gains a formation history solved around its planets, labelled
    /// reconstructed. Nothing is recorded in an open universe.
    #[op(
        light,
        reads,
        answers = "v3_imported",
        edge = "linear in the save; with reconstruct, heavy (a formation run per candidate history per system)"
    )]
    ImportV3 {
        save: String,
        #[serde(default)]
        #[ts(optional)]
        universe_id: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reconstruct: Option<u32>,
    },
    /// Generate one system through the single formation pipeline (F0 to F6,
    /// heat, F9 pins) and give every world its surface envelope (S0). The
    /// galaxy inheritance is either a cosmos `birth` (G0, read at `now_gyr`)
    /// or a patch `envelope`; neither means the stand-in solar neighbourhood.
    /// Nothing is recorded in an open universe.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "system sky record",
        writes_when = "from_star",
        needs = "seat",
        answers = "formation_ran",
        edge = "one formation pipeline run; with pins, one per candidate history"
    )]
    RunFormation {
        seed: String,
        /// Address of the system; default `u:generated/sys:0`.
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        /// `modern` (default), `classic` or `classic-corrected`.
        #[serde(default)]
        #[ts(optional)]
        block: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        birth: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        now_gyr: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        envelope: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        inherit_pins: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        star_pins: Option<serde_json::Value>,
        /// F9 `Pins`: worlds to honour, candidate histories to search.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        pins: Option<serde_json::Value>,
        /// A drawn star of the campaign's galaxy (its system address, as
        /// `star_cell` lists it) to grow this system from: the kernel promotes
        /// it if it is not yet, the system's address becomes the star's, and
        /// the formation inherits the star's birth (`Stars::birth`: population,
        /// mass, age, metals) with `now_gyr` the galaxy's now plus campaign time
        /// elapsed, unless given. Not with `birth` or `envelope`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        from_star: Option<String>,
    },
    /// A body's world stack (`sse.world-stack/1`: shells, regions, features)
    /// with its depth ladder and physics notes, built from the body's own
    /// results for any world on the chart; a given `stack` is checked instead.
    #[op(
        light,
        reads,
        answers = "world_stack_read",
        edge = "one world's stack from its conditions, climate and core history, then validation, the depth ladder and a few atom evaluations"
    )]
    ReadWorldStack {
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(code = "bad_world_stack")]
        stack: Option<sse_world::WorldStack>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// Weather from the rule-based weather block (weather track): `want` is
    /// `climate`, `systems`, `field` (a cube-sphere `tile` [face, level, x,
    /// y], `n` × `n` cells), `report`, `glint` (the sun's glint off the seas: slope variance and reflectance, EC2), `column` (descent hazards), `sound` or `place` (the weather card:
    /// now, the sea, outside, what is coming and the usual year),
    /// at `day` (days since the campaign epoch) and `lat`/`lon` where a place
    /// is needed. The world is a weather fixture by `world` label, given
    /// `conditions`, or a `body` of an adopted `system` (read at `at_s`, like
    /// `survey_surface`), whose conditions are built by the same function the
    /// surface's wear and cover use (W7a, one climate); `pins` are recorded or
    /// GM-authored systems to honour.
    #[op(
        light,
        reads,
        answers = "weather_read",
        edge = "rules and keyed draws only: a 16 x 16 field tile or a report is milliseconds on any device"
    )]
    Weather {
        want: String,
        #[serde(default)]
        #[ts(optional)]
        world: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        conditions: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        day: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        tile: Option<[u32; 4]>,
        #[serde(default)]
        #[ts(optional)]
        n: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        lat: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        lon: Option<f64>,
        /// `want: "patch"`: half the patch's width, km, round `lat`, `lon`.
        #[serde(default)]
        #[ts(optional)]
        half_km: Option<f64>,
        /// `want: "flow"`: the span of days from `day` the table covers (0 to 60).
        #[serde(default)]
        #[ts(optional)]
        span_days: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        pins: Option<Vec<serde_json::Value>>,
        /// Smoke, ash and smog sources (volcanoes, eruptions, impacts,
        /// fires, industry), `sse_weather::aerosols::Sources`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        sources: Option<serde_json::Value>,
        /// Which weather block, `{id, version, level}`; default the rule block.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        block: Option<serde_json::Value>,
        /// `want: "field"` or `"patch"` on a giant: each cell also carries
        /// `seen_rgb`, its colour seen from above (linear sRGB as a
        /// reflectance, 0 to 1), worked out layer by layer from the gas mix,
        /// the decks and the hazes (picture quality P2).
        #[serde(default)]
        #[ts(optional)]
        colour: Option<bool>,
        /// The light's black-body temperature for `colour`, K; default the
        /// Sun's.
        #[serde(default)]
        #[ts(optional)]
        light_t_k: Option<f64>,
        /// `want: "place"`: the height pressed on above the datum, m, and
        /// whether it is under the sea. Neither given: the band's own mix.
        #[serde(default)]
        #[ts(optional)]
        height_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        sea: Option<bool>,
        /// `want: "place"`: whether ice covers it. Ice below the datum of a
        /// world with a sea is that sea frozen over: the weather is on the
        /// ice, not at `height_m`, which is the sea's floor.
        #[serde(default)]
        #[ts(optional)]
        ice: Option<bool>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// Light from bodies (O2): each body's spectrum (own glow, reflected
    /// light, auroral radio, discs, coronae, radiators, transmitters, lamps)
    /// and its power in every band, from conditions (`sse_light::emit::Conditions`,
    /// keyed on conditions, never on kind). `fixture: "solar-system"` serves
    /// the Solar System; given `bodies` are described instead.
    #[op(
        light,
        reads,
        answers = "light_read",
        edge = "per body: one small flow run and about 2,000 Planck evaluations"
    )]
    ReadLight {
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_conditions")]
        bodies: Option<Vec<sse_light::emit::Conditions>>,
    },
    /// ER11a: bake a table for the renderer (`sse.table/1`, edits-reach
    /// design section 11) from the physics in force: `table` is its id
    /// (`"sse.light.disc"`), `subject` what it is baked for, and `tier` the
    /// renderer's quality tier, which picks its size. Kept by id, subject,
    /// size and physics hash. An unknown id lists the known ones. With
    /// `values: false` the numbers are left out (the hash still names them).
    #[op(
        light,
        reads,
        answers = "baked",
        edge = "per table: one block evaluation per node (about 34,000 at the medium size), kept by subject, size and physics hash"
    )]
    Bake {
        table: String,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        subject: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        tier: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        values: Option<bool>,
    },
    /// Light near a mass (XO2, XO3; exotic objects design 3.5): for each body
    /// and its far viewer, which bender applies, the sizes from the gravity
    /// blocks, the bend table's hash and layout, the feed (what falls onto
    /// it, through which flow, where its disc ends), the disc traced point
    /// by point as that viewer sees it, its light by band, and the viewer's
    /// clock rate and tide. Each of `bodies` is `sse_light::paths::PathsAsk`;
    /// `fixture: "black-holes"` reads design 3.4's three (a 10 Sun hole fed
    /// by a companion, a quasar, a starved galactic centre). `table: true`
    /// adds the bend table itself (fetch it once, keyed by its hash).
    #[op(
        light,
        reads,
        answers = "light_paths_read",
        edge = "per body: about 100,000 rays, each a bend-table read and one formula block, then band integrals; the bend table is worked out once per process"
    )]
    ReadLightPaths {
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_light_paths")]
        bodies: Option<Vec<sse_light::paths::PathsAsk>>,
        #[serde(default)]
        #[ts(optional)]
        table: Option<bool>,
    },
    /// Sensing (O9): for each target (light given as `conditions` or a ready
    /// `light`, distance, dust as A_V, bright neighbours with their sky
    /// separation) and each sensor (band, aperture, noise, stare,
    /// threshold), whether it is detected, S/N, the stare needed and the
    /// range at which it would be. With `radar`, how far a radar sees by its
    /// echo against how far its pulse is heard.
    #[op(
        light,
        reads,
        answers = "detected",
        edge = "per target and sensor: two band integrals and closed-form noise"
    )]
    Detect {
        #[ts(type = "unknown[]")]
        targets: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_sensing")]
        sensors: Vec<sse_sense::Sensor>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(code = "bad_sensing")]
        radar: Option<sse_sense::Radar>,
        /// The setting's range bands (a measure, RK11): each detection's
        /// distance and range are labelled with them.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_sensing")]
        range_bands: Option<Vec<sse_sense::RangeBand>>,
    },
    /// Air optics (light track, for the renderer's sky): for each air (gas
    /// fractions by number, surface pressure, temperature, gravity), Rayleigh
    /// cross-section, scattering per metre and optical depth at
    /// `wavelengths_m` (default 680, 550 and 440 nm) and across the visible
    /// slices, with scale height and surface density.
    #[op(
        trivial,
        reads,
        answers = "air_optics_read",
        edge = "per air and wavelength: a few closed-form blocks"
    )]
    ReadAirOptics {
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_air")]
        airs: Vec<sse_light::air::Air>,
        #[serde(default)]
        #[ts(optional)]
        wavelengths_m: Option<Vec<f64>>,
    },
    /// Light through gas (ND2): each passage is a light (`light`, a light
    /// description, or `t_k`, a black body) and the gas it crosses
    /// (`layers` of temperature, depth and number density per sheet gas,
    /// and a `path_factor`: 1 for a glow seen straight on, 2 for light down
    /// to a cloud deck and back). Each gas's absorption (measured bands,
    /// pressure-widened lines, colliding pairs) comes from its row on the
    /// data sheet. Returns the light that comes out at `wavelengths_m`
    /// (default: the eye's), what each feature did, and the colour to the
    /// eye before and after.
    #[op(
        light,
        reads,
        answers = "gas_passed",
        edge = "per passage: a few formula blocks per wavelength per absorption feature, at the eye's 81 wavelengths and any asked for"
    )]
    LightThroughGas {
        #[ts(type = "unknown[]")]
        passages: Vec<serde_json::Value>,
    },
    /// Rainbows and halos (VP-L4): each of `items` is `{id, n | substance
    /// (+ wavelength_m), kind}` with
    /// `kind` "drop" (rain of a liquid of refractive index `n`: its bows)
    /// or "crystal" (ice-like crystals: their 22° and 46° style halos).
    #[op(
        trivial,
        reads,
        answers = "bows_read",
        edge = "per item: one or two formula blocks"
    )]
    ReadBows {
        #[ts(type = "unknown[]")]
        items: Vec<serde_json::Value>,
    },
    /// A pair of stars aged together (BX1): `node` is a star `{node: "star",
    /// address, mass_msun}` or a pair `{node: "pair", a, b, separation_au,
    /// eccentricity}` of nodes; the answer is its dated line from birth to
    /// `to_myr` (each star's phase, mass, radius and lobe fill; the orbit; the
    /// transfer; common envelopes, mergers, strippings, supernovae; what each
    /// planet in `planets` `{address, host, semi_major_axis_au}` ends up doing).
    #[op(
        light,
        reads,
        answers = "pair_aged",
        edge = "per pair: up to a few thousand steps of both life lines, a few formula blocks each"
    )]
    AgePair {
        #[ts(type = "unknown")]
        #[arg(code = "bad_pair")]
        node: sse_time::pair::Node,
        to_myr: f64,
        #[serde(default)]
        #[ts(optional)]
        z: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_pair")]
        planets: Option<Vec<sse_time::pair::PlanetIn>>,
        /// BX2: keys where on the orbit a death falls and its kick ("sse4" if left out).
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
    },
    /// BX4: the novae of a pair between two of its ages (Myr since its
    /// birth): `node`, `z` and `seed` as for `age_pair`, aged to `to_myr`;
    /// the answer is every span of novae with its recurrence and peak
    /// (absolute magnitude, light, days to fade three magnitudes), the first
    /// `limit` novae dated (100 if left out) and how many go off in all.
    #[op(
        light,
        reads,
        answers = "novae_read",
        edge = "per pair: its line aged as age_pair, then one pass over its rows"
    )]
    ReadNovae {
        #[ts(type = "unknown")]
        #[arg(code = "bad_pair")]
        node: sse_time::pair::Node,
        from_myr: f64,
        to_myr: f64,
        #[serde(default)]
        #[ts(optional)]
        z: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u32>,
    },
    /// BX5: the flow between the stars of a pair at one of its ages (Myr
    /// since its birth): `node`, `z` and `seed` as for `age_pair`. For each
    /// pair in the tree, its lobe fills and inner Lagrange point; where one
    /// star is passing gas, the stream's path from L1, where it would settle
    /// into a ring, the disc (or the fed star's surface) it strikes, the hot
    /// spot there, and what the fed star does with the gas (BX4).
    #[op(
        light,
        reads,
        answers = "pair_flowed",
        edge = "per pair: its line aged as age_pair, then a few thousand steps of one stream and the feed's blocks"
    )]
    PairFlow {
        #[ts(type = "unknown")]
        #[arg(code = "bad_pair")]
        node: sse_time::pair::Node,
        age_myr: f64,
        #[serde(default)]
        #[ts(optional)]
        z: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
    },
    /// GP5: the flow between the stars of pairs as they are now, from their
    /// facts and nothing else (no history): any pair, a hand-placed one
    /// included. Each star's lobe fill comes from its radius against its
    /// Roche lobe at periastron; a star overfilling its lobe passes gas at
    /// its `transfer_msun_yr` (the facts' `star.transfer_rate`) or, without
    /// one, the overflow block's rate. Answers as `pair_flow`, each star's
    /// surface drawn out by its partner in `shapes`.
    #[op(
        light,
        reads,
        answers = "pair_flowed",
        edge = "per pair: two lobe blocks, a surface of 1,200 directions, one stream and the feed's blocks"
    )]
    PairNow {
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_pair")]
        pairs: Vec<sse_time::flow::PairNow>,
    },
    /// B3a: a white dwarf's surface at its ages (Myr from the star's birth):
    /// the star's birth `mass_msun`, `z` (the kernel's default when left out),
    /// its `address` (its draws are keyed by it) and an optional `belt`
    /// `{mass_me, onset_myr?}` scattered onto it. The answer is
    /// `sse_time::white_dwarf::WhiteDwarfRead`: its hydrogen layer and
    /// lineage, then per age the gas on top, the traces (rubble, dredged
    /// carbon, mixed hydrogen), the pressure and density where the light
    /// leaves and the class read off those facts.
    #[op(
        light,
        reads,
        answers = "white_dwarf_read",
        edge = "per star: its life line, then a few formula blocks per age asked (64 at most)"
    )]
    ReadWhiteDwarf {
        mass_msun: f64,
        #[serde(default)]
        #[ts(optional)]
        z: Option<f64>,
        ages_myr: Vec<f64>,
        address: String,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(code = "bad_belt")]
        belt: Option<sse_time::white_dwarf::BeltIn>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
    },
    /// B3c: a neutron star's spin and field at its ages (Myr from the star's
    /// birth): the star's birth `mass_msun`, `z`, its `address` (its birth spin
    /// and field are drawn keyed by it) and `seed`. The answer is
    /// `sse_time::neutron_star::NeutronStarRead`: radius, moment of inertia,
    /// birth period and field, then per age P, Pdot, spin-down power,
    /// characteristic age, light cylinder and whether it is still a radio pulsar.
    /// With `glitches {from_myr, years}` (at most 1000 years) it also lists
    /// the glitches in that window, each a dated jump in spin; with
    /// `bursts {from_myr, years, min_energy_j}` (at most 1000 years) the
    /// bursts and giant flares its decaying field gives out.
    #[op(
        light,
        reads,
        answers = "neutron_star_read",
        edge = "per star: its life line, then three formula blocks per age asked (64 at most)"
    )]
    ReadNeutronStar {
        mass_msun: f64,
        #[serde(default)]
        #[ts(optional)]
        z: Option<f64>,
        ages_myr: Vec<f64>,
        address: String,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(code = "bad_neutron_star")]
        glitches: Option<sse_time::neutron_star::GlitchWindowIn>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(code = "bad_neutron_star")]
        bursts: Option<sse_time::neutron_star::BurstWindowIn>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
    },
    /// Phase tables per kind of particle (K-e): each of `items` is
    /// `sse_light::scatter::Particle` `{id, radius_m, wavelength_m, n and k
    /// | substance (+ phase), medium_n?, spread?, angles_deg?}`, worked by
    /// Mie theory.
    #[op(
        light,
        reads,
        answers = "scattering_read",
        edge = "per item: the Mie series, about x + 4x^(1/3) terms for each angle and each of up to nine sizes"
    )]
    ReadScattering {
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_particle")]
        items: Vec<sse_light::scatter::Particle>,
    },
    /// The colour of light inside a world's shadow (VP-L3): each of `items`
    /// is `sse_light::shadow::ShadowAsk` `{id, air {address, gases
    /// [{gas, fraction}], surface_pressure_pa, surface_temperature_k,
    /// gravity_m_s2}, radius_m, distance_m, star {teff_k, radius_m,
    /// distance_m}}`: starlight bent through the limb into the shadow.
    #[op(
        light,
        reads,
        answers = "shadow_light_read",
        edge = "per item: up to 128 grazing heights, each a gas passage on the eye's wavelengths"
    )]
    ReadShadowLight {
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_shadow")]
        items: Vec<sse_light::shadow::ShadowAsk>,
    },
    /// An eclipse seen from a place on the ground: each of `items` is
    /// `sse_light::eclipse::EclipseAsk` `{id, star {at_m, radius_m}, bodies
    /// [{at_m, radius_m, umbra?}], world_radius_m, air? {scale_height_m,
    /// tau}}`, places in metres east, north and up. It says how much of the
    /// star is hidden, the light left, and the sky's light left each way.
    #[op(
        light,
        reads,
        answers = "eclipse_read",
        edge = "per item: 96 looks of 12 pieces of air each, one flow run a piece and body"
    )]
    ReadEclipse {
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_eclipse")]
        items: Vec<sse_light::eclipse::EclipseAsk>,
    },
    /// How a system in the open universe was made (the Formation screen, F10):
    /// a grown system's formation request, re-run through the same pure
    /// pipeline as `run_formation`. Read-only; an imported or authored system
    /// answers with no record and why.
    #[op(
        medium,
        reads,
        answers = "formation_record",
        edge = "one formation pipeline run for a grown system (as run_formation); none for an imported or authored one"
    )]
    FormationRecord { system: String },
    /// One star from the life line formation draws (K18, editing design
    /// section 9): `mass_msun` (0.0124 to 100), `age_yr` from birth and
    /// optional `feh` ([Fe/H], default 0). Read-only, no system, no events.
    #[op(
        trivial,
        reads,
        answers = "star_described",
        edge = "one star's life line: closed-form fits"
    )]
    DescribeStar {
        mass_msun: f64,
        age_yr: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        feh: Option<f64>,
    },
    /// The lines round one star (world histories design 2E, the system
    /// edit screen's strip): where its present light gives each of
    /// formation's condensation temperatures (rock, soot, water, CO2, CO),
    /// and the liquid-water zone's two edges. `luminosity_w` and `teff_k`
    /// are the star's now. Read-only, no system, no events. `offered` is
    /// a `water_zone` block the caller offers for a stack that has none
    /// (the shell offers the base climate pack's, as it offers the base
    /// atlas and names); a stacked pack's block always wins over it.
    #[op(
        trivial,
        reads,
        answers = "zones_read",
        edge = "seven distances, each a fixed bisection through two formula blocks and the light door"
    )]
    StarZones {
        luminosity_w: f64,
        teff_k: f64,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        offered: Option<serde_json::Value>,
    },
    /// Fog of war from sensors (RK14, Atomic Rockets plan section 17), the
    /// sums: each seat gives `seat`, its instruments (`sensors`, or `fit`
    /// `{tech, hull_length_m}` for the free default set), optionally `own`
    /// (its craft, for the "noticed out to here" ring) and `contacts`
    /// (`sse_sense::fog::Contact`: a craft read from its power flow, its
    /// distance, and when it was last seen). Each contact comes back
    /// `ink`, `dotted` or `unseen`; writing the marks as `observe.grant`
    /// events is the caller's.
    #[op(
        light,
        reads,
        answers = "fog_read",
        edge = "per seat, contact and instrument: one light description and one detection"
    )]
    FogOfWar {
        #[ts(type = "unknown[]")]
        seats: Vec<serde_json::Value>,
    },
    /// The limb law (ND2 part 2b): how each disc's brightness and colour
    /// change from centre (`mu` 1) to edge (`mu` 0). A glowing disc gives
    /// `teff_k` (Eddington-Barbier in a grey atmosphere: the layer seen,
    /// its temperature, brightness per wavelength against the centre and
    /// the colour to the eye); a lit disc gives `minnaert_k` (one, or one
    /// per wavelength) and `mu0`, the sunlight's cosine.
    #[op(
        trivial,
        reads,
        answers = "limb_read",
        edge = "per disc and point: one formula block and a Planck sum at the eye's 81 wavelengths"
    )]
    ReadLimb {
        #[ts(type = "unknown[]")]
        discs: Vec<serde_json::Value>,
    },
    /// Effect at range (RK12, Atomic Rockets plan section 13): each of
    /// `asks` is `sse_sense::reach::Ask`, a weapon (beam, burst or
    /// projectile), a target (its skin as a sheet material or a typed
    /// figure, its size and how hard it can dodge) and a distance. Returns
    /// what arrives, what the skin can take, the reading (in range,
    /// marginal, out of range), the chance of a hit from light lag, the
    /// distances where the reading changes for a ring, and a beam's load on
    /// the power ledger. Nothing is fired.
    #[op(
        light,
        reads,
        answers = "effects_at_range",
        edge = "per ask: a few formula blocks, and four bisections of about eighty steps for the rings"
    )]
    EffectAtRange {
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_ask")]
        asks: Vec<sse_sense::reach::Ask>,
    },
    /// The Hazard map's reading (exotic objects design 3.8, XO18): how close
    /// a ship can go round a dangerous body, along a stated line ("equator",
    /// the magnetic equator's plane, or "poles"). Rows in three tones (heat,
    /// trapped belts, air, climbing out), safe bands, the Park and Dive
    /// marks with the hazard that set each, the totals for a pass, the
    /// belts' dose beside each moon, fixed marks. Each of `asks` is
    /// `sse_hazard::Ask` (body, its belts from `read_field`, ship, line);
    /// or `fixture: "solar-system"` with `body` ("jupiter" or "sol/jupiter")
    /// reads a measured Solar System body. With no ship, the stated stock
    /// ship stands in.
    #[op(
        light,
        reads,
        answers = "hazard_maps",
        edge = "per ask: a 400-point line of a few blocks each, and up to 400 passes of 2000 steps for the Dive"
    )]
    HazardMap {
        #[serde(default)]
        #[ts(type = "unknown[]")]
        #[arg(code = "bad_hazard")]
        asks: Vec<sse_hazard::Ask>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(code = "bad_hazard")]
        ship: Option<sse_hazard::Ship>,
        #[serde(default)]
        #[ts(optional)]
        line: Option<String>,
    },
    /// Spectrum as it reaches an observer (O12): each target is one or more
    /// components (`conditions` as for `read_light`, or a ready `light`
    /// description), each with a line-of-sight speed; the observer gives the
    /// wavelength ranges its instruments cover (none: everything) and a
    /// resolving power. Returns flux samples with coverage, band fluxes,
    /// emission and absorption lines where they arrive, and readings
    /// (temperature from the peak, speeds, doubled lines) with Why.
    #[op(
        light,
        reads,
        answers = "spectrum_read",
        edge = "per target: the grid, band integrals and a 400-point peak scan per covered range"
    )]
    ReadSpectrum {
        #[ts(type = "unknown[]")]
        targets: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        observer: Option<serde_json::Value>,
    },
    /// Stellar activity (O10): for each star (conditions: mass, radius,
    /// power, temperature, age, and spin or a close companion's orbit), its
    /// activity level, cycle, spots and coronal X-rays, the state at `at_s`
    /// (default: the star's age), and, with `window`, its flares and mass
    /// ejections as keyed events, each ejection hitting or missing the
    /// star's `targets` by geometry. With `prominences` ({from_s, to_s}),
    /// each star's field and corona and the prominences alive in that window
    /// (SG6): cool gas held in its loops, or slung round a fast spinner.
    #[op(
        light,
        reads,
        answers = "activity_read",
        edge = "per star: a few block evaluations; flares are one draw per time bin per energy decade, capped at 2000 listed"
    )]
    ReadActivity {
        #[ts(type = "unknown[]")]
        stars: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
        /// A date in seconds: a whole number is read exactly (TP1).
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<sse_core::time::Seconds>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        window: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        prominences: Option<serde_json::Value>,
    },
    /// A star's light now and its light curve (XO19, exotic objects design
    /// 15.2 to 15.5): for each of `stars` (`read_activity`'s star conditions
    /// plus `metallicity_z`, the Sun's when left out), whether a heat valve
    /// works in it (helium, iron or the slow iron valve, read off its
    /// temperature, light and metals), the modes it rings in with periods
    /// from its own mean density, their swing and shape, the star at `at_s`
    /// (default its age), its light now with every modulator, and with
    /// `from_s`, `to_s` and `samples` that many samples between. Each mode's
    /// phase at a date t is the fraction part of t / period + phase_offset
    /// (0 at its greatest heat); `light_curve` carries the first mode's
    /// period, swing and a date of phase 0 for readers that only draw.
    #[op(
        light,
        reads,
        answers = "light_curve_read",
        edge = "per star: about 700 formula block runs and 128 visible-band integrals to settle each mode, then one block run per mode and one band integral per sample (at most 4096)"
    )]
    ReadLightCurve {
        #[ts(type = "unknown[]")]
        stars: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
        /// A date in seconds: a whole number is read exactly (TP1).
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<sse_core::time::Seconds>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        from_s: Option<sse_core::time::Seconds>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        to_s: Option<sse_core::time::Seconds>,
        #[serde(default)]
        #[ts(optional)]
        samples: Option<usize>,
    },
    /// What stops the wind at each body (MF6 part 1): for each of `bodies`
    /// (radius, dipole moment, air, the star's wind there, the host for a
    /// moon, conducting layers), the obstacle (own field, air or bare
    /// surface), the bubble's flaring, whether a moon sits inside, outside or
    /// crosses its host's bubble, and each layer's induced field. Conditions
    /// are handed in until MF2 publishes each world's field as facts, when
    /// `system` and `body` addressing joins. `fixture: "solar-system"`
    /// reads the Solar System's six magnetised planets as measured
    /// (`packs/base-sol`, `tests/fixtures/magnetic/measured-fields.json`,
    /// `crates/sse-field/data/sol-field.json`) and adds each one's `name`
    /// and `field` (reference radius, Gauss coefficients g10, g11, h11 in T,
    /// tilt, offset, polarity, grade and sources).
    #[op(
        trivial,
        reads,
        answers = "field_read",
        edge = "per body: a few closed-form blocks"
    )]
    ReadField {
        #[serde(default)]
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        /// An adopted system: every planet read from its facts, each with a
        /// `glance` (what holds off the wind, bubble size, shielded or not,
        /// the ground's dose as a share of open space, belt extent, and
        /// whether the field is measured, computed, none or unresolved).
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// Of an adopted system: the star's ejections that have reached its
        /// worlds (`read_activity` says which and when). While one blows past,
        /// its wind stands in for the everyday one, so the world's bubble
        /// shrinks and its aurora brightens and spreads; that world's answer
        /// carries the `storm`, with how long it lasts.
        #[serde(default)]
        #[ts(as = "Option<Vec<crate::fields::StormAt>>", optional)]
        storms: Vec<crate::fields::StormAt>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// A body's elements (MP6): every element's kilograms, worked out on a
    /// click from the body's materials and the sheet (each element rides in
    /// the material it condenses with). `level` "orbit" (default) gives
    /// totals; "survey" also says where each is (core, mantle, crust, sea,
    /// air), with the same totals. `body` picks one world of `system`; left
    /// out, every world. No surface stage runs.
    #[op(
        trivial,
        reads,
        answers = "composition_read",
        edge = "per body: a few hundred multiplications over the sheet's elements"
    )]
    ReadComposition {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        level: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// SB2: one member of a system's belt, ring or cloud resolved into a
    /// definite body (makeup, type, rubble pile or monolith, single, contact
    /// or separated pair, spin, figure, weathering, history, and facts for
    /// the resource books, and its `place` on its orbit). Give `member` (`<cloud>/obj:<k>`), or `cloud` and
    /// `rank`; give neither for the bodies formation made before anyone
    /// looked (a shattered world's bared core). Nothing is stored.
    #[op(
        trivial,
        reads,
        answers = "small_body_is",
        edge = "one member: a few dozen draws and closed-form relations (the system's formation run is made once if missing)"
    )]
    SmallBody {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        member: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        cloud: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        rank: Option<u64>,
        /// SB4: distance from the star for an icy body's activity, AU
        /// (where its orbit puts it, the answer's `place`, when left out).
        #[serde(default)]
        #[ts(optional)]
        r_au: Option<f64>,
    },
    /// SB5: what an icy body looks like at a date: whether its ice is awake and
    /// what it gives off, and its coma, dust tail and gas tail as soft clouds of
    /// light. Any body with ice, a size, a mass and an orbit, round any star: a
    /// world of the record or a belt member by its address, or a body not in the
    /// record by giving its `facts`. Nothing is stored.
    #[op(
        light,
        reads,
        answers = "comet_lit",
        edge = "one body: the comet chain at fourteen moments of its past and a few hundred steps of falling dust"
    )]
    CometLight {
        /// The system it is in.
        system: String,
        /// The body: a world's address, or a belt member's (`<cloud>/obj:<k>`).
        body: String,
        /// The date (the campaign's now when left out).
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        /// Facts of a body that is not in the record, by name. With no date for its orbit it is at its closest to the star.
        #[serde(default)]
        #[ts(optional, type = "Record<string, number | string>")]
        facts: Option<BTreeMap<String, sse_core::cbor::Value>>,
    },
    /// R4: some of the bodies of a belt, disc or far cloud, the largest
    /// first, each worked out from its address alone (as `small_body`), and
    /// how much of the cloud's matter is still nobody's in particular. Name
    /// one (`rename`) or keep it (`keep_thing`) and it is a body of its system
    /// from then on, its mass out of the cloud. Nothing is stored here.
    #[op(
        light,
        reads,
        answers = "belt_members",
        edge = "up to a hundred members, a few dozen draws each (the system's formation run is made once if missing)"
    )]
    BeltMembers {
        /// The system it is in.
        system: String,
        /// The belt's or cloud's address.
        cloud: String,
        /// The first member wanted, counted from the largest (1 when left out).
        #[serde(default)]
        #[ts(optional, type = "number")]
        from: Option<u64>,
        /// How many (12 when left out, 100 at most).
        #[serde(default)]
        #[ts(optional, type = "number")]
        count: Option<u64>,
    },
    /// R4: the comets near their star at a date, and those due soon, without
    /// anyone having picked them; how many come, and from where; and the
    /// passing stars that send them. From the system's own far cloud, disc
    /// and planets, the galaxy's pull where it is, and the stars that go by
    /// (flow `sse.base.comet-supply`). Each is an address in its cloud, the
    /// same on every device: name it and it is real. Nothing is stored here.
    #[op(
        light,
        reads,
        answers = "comets_near",
        edge = "draws every comet alive at the date, a few thousand at most (the system's formation run and the home galaxy are made once if missing)"
    )]
    CometsNear {
        /// The system.
        system: String,
        /// The date (the campaign's now when left out).
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        /// How far ahead one still to come counts, seconds (a year when left out, a century at most).
        #[serde(default)]
        #[ts(optional, type = "number")]
        ahead_s: Option<i64>,
        /// Most listed of each kind, near the star and still to come (3 when left out, 20 at most).
        #[serde(default)]
        #[ts(optional, type = "number")]
        most: Option<u64>,
    },
    /// VP-R3: one ring, whole (sse-small ring.rs): its zones, the marks its
    /// moons leave (edges, gaps, density-wave trains), optical depth across
    /// it and its grains' colour from what they are made of. Give `ask`
    /// (sse-small `RingAsk` {key, variant, host {mass_kg, radius_m, j2?,
    /// flattening?, rotation_period_s?}, sculptors [{id, name, a_m,
    /// mass_kg}], ring {inner_m, outer_m, mass_kg?, makeup?, grain_radius_m?,
    /// contaminant?, zones [{name?, inner_m, outer_m, tau?, tau_range?,
    /// albedo?, share?, makeup?, contaminant?, contaminant_grain_m?,
    /// source?}]}, samples?, window?}); or `system` and `cloud` for a ring
    /// formation made (the kernel builds the ask from the run). `variant` 0
    /// is the generator's pick; others are other plausible rings from the
    /// same inputs. Nothing is stored.
    #[op(
        trivial,
        reads,
        answers = "ring_structure_is",
        edge = "one ring: a few hundred resonance solves and four samples per profile pixel (4,096 by default)"
    )]
    RingStructure {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        cloud: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        ask: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        variant: Option<u64>,
        #[serde(default)]
        #[ts(optional)]
        samples: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        window: Option<[f64; 2]>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// SB2: a small body a GM adds by hand (the Add list), made of the
    /// system's own nearest cloud: `kind` asteroid, comet-nucleus,
    /// contact-binary or binary-pair, a `diameter_km` or `mass_kg`, at
    /// `a_au` (optional eccentricity `e`), living at `address`.
    #[op(
        trivial,
        reads,
        answers = "small_body_is",
        edge = "one body: the same as small_body on a one-member field"
    )]
    MakeSmallBody {
        system: String,
        address: String,
        kind: String,
        #[serde(default)]
        #[ts(optional)]
        diameter_km: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        mass_kg: Option<f64>,
        a_au: f64,
        #[serde(default)]
        #[ts(optional)]
        e: Option<f64>,
        /// RW16a, the small-body designer's pins (each optional; left out,
        /// the field decides): `pair` single, contact or separated; `makeup`
        /// mass shares of metal, rock, carbon and ice; `structure`
        /// rubble-pile, monolith or relaxed; one turn in `spin_hours`;
        /// `battered` 0 to 1 within its structure's relief range; a pair's
        /// `size_ratio`. A pin is never refused: the answer's `takes` says
        /// what an implausible one would need. In a system with no
        /// formation record the body is made of a designed field.
        #[serde(default)]
        #[ts(optional)]
        pair: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        makeup: Option<Vec<f64>>,
        #[serde(default)]
        #[ts(optional)]
        structure: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        spin_hours: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        battered: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        size_ratio: Option<f64>,
    },
    /// RW16a: the shape of any body below the size at which it pulls itself
    /// round (a small moon, an imported or catalogued asteroid), from its
    /// address, so it is the same lump on every device and in every view.
    /// Give what is known: `diameter_km`, `mass_kg` (with both, the makeup
    /// follows the bulk density), an `ice` share, `spin_hours`, `a_au`. The
    /// answer is the body as `make_small_body` makes it (single, never a
    /// pair) with `round` and `round_km`. Needs no formation record.
    #[op(
        trivial,
        reads,
        answers = "small_body_is",
        edge = "one body: the same as make_small_body, no formation run needed"
    )]
    SmallShape {
        system: String,
        address: String,
        #[serde(default)]
        #[ts(optional)]
        diameter_km: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        mass_kg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        ice: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        spin_hours: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        a_au: Option<f64>,
    },
    /// Natural resource inventory (TG11, MP8b): for each world of `system`
    /// (or `body`), the kilograms of each resource kind in `kinds` (pack
    /// kinds from `provides.other.resources`, or any element id or `h2o`
    /// straight from the sheet; left out, every pack kind) within the
    /// kind's reach (crust, sea, air, surface or whole), read off
    /// `read_composition` at Survey. No dice; no surface stage runs. With a
    /// `ship` (RF2), each world also says whether it could fill its tanks
    /// there (`refuel`: answer, how or why not, the most aboard in kg).
    #[op(
        trivial,
        reads,
        answers = "inventory_read",
        edge = "per body: read_composition at Survey, then one sum per kind"
    )]
    ReadInventory {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        kinds: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        ship: Option<crate::nav::ShipArg>,
    },
    /// Magnitudes in photometric bands (night sky Y2, light side): for each
    /// of `stars` (a photosphere: `temperature_k` with `radius_m` or
    /// `luminosity_w`, and a sight line: `distance_m`, dust `a_v` and `r_v`),
    /// AB and Vega magnitudes per band, the dust's dimming per band, and
    /// colours with their dust excess. `bands` picks bands by id (U, B, V,
    /// R, I, J, H, Ks); empty means all. The sky draw uses the same path.
    #[op(
        trivial,
        reads,
        answers = "photometry_read",
        edge = "per star: one Planck evaluation and one extinction block per band"
    )]
    ReadPhotometry {
        #[ts(type = "unknown[]")]
        stars: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        bands: Option<Vec<String>>,
    },
    /// Planet finding from afar (O13): one star, its planets, an observer
    /// (direction and distance), an instrument and a watch time. Returns
    /// what each method (transit, wobble, position wobble, direct imaging,
    /// timing) finds, with what players would measure and why. Mass from a
    /// wobble is the minimum mass, as in reality. GM-side: the planets are
    /// the truth the survey is run against.
    #[op(
        light,
        reads,
        answers = "planets_surveyed",
        edge = "per planet and method: closed-form signal and noise, no integration"
    )]
    SurveyPlanets {
        #[ts(type = "unknown")]
        survey: serde_json::Value,
    },
    /// Nebulae at a date (O3): planetary nebulae from stars' deaths (or given
    /// inputs), supernova remnants and star-forming glows, each a descriptor
    /// (shells, lobes, surroundings, lighting stars, light, decoration seed).
    /// Nebulae not yet born or already faded are listed in `absent`.
    #[op(
        light,
        reads,
        answers = "nebulae_read",
        edge = "per nebula: a few block evaluations; a remnant's fading date is a 200-step bisection"
    )]
    ReadNebulae {
        at_s: f64,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_nebula")]
        deaths: Option<Vec<sse_nebula::Death>>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_nebula")]
        planetary: Option<Vec<sse_nebula::PnInput>>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_nebula")]
        remnants: Option<Vec<sse_nebula::SnrInput>>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_nebula")]
        glows: Option<Vec<sse_nebula::GlowInput>>,
        /// Cool giants losing mass (`sse_nebula::outflow::GiantInput`): their
        /// dusty shells (O3b).
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_nebula")]
        giants: Option<Vec<sse_nebula::outflow::GiantInput>>,
        /// Young stars still accreting (`sse_nebula::outflow::YoungStarInput`):
        /// their jets (O3b).
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        #[arg(code = "bad_nebula")]
        young: Option<Vec<sse_nebula::outflow::YoungStarInput>>,
    },
    /// Bring a system into the open universe as facts: an SSE 3 save
    /// (`import_v3`, its text) or a formation run (`formation`, the same
    /// fields as `run_formation`; its `system` must be in the universe). The
    /// kernel runs the import or the pipeline itself, so the facts are the
    /// ones those ops return. One event per evidence class (an import mixes
    /// authored, catalogued and authored-impossible facts); the first carries
    /// the report (import) or the request and run summary (formation) and the
    /// others cite it. Dated `occurred_at_s` (default the universe origin).
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "system sky record",
        answers = "adopted",
        edge = "an import or one formation run, then one event per evidence class"
    )]
    Adopt {
        #[serde(default)]
        #[ts(optional)]
        import_v3: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        formation: Option<FormationRequest>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        occurred_at_s: Option<i64>,
    },
    /// One system as resolved now (or at `at_s`): its facts, a `SystemSpec`
    /// for `look_ahead`, an S0 surface envelope per world, and any S1 tiles
    /// asked for (GM machine: down to the fact floor). Formation-adopted
    /// systems use their run; imported or authored ones build the worlds from
    /// facts.
    #[op(
        medium,
        reads,
        answers = "system_resolved",
        edge = "a formation re-run for formation-adopted systems (cached), plus about 0.1 s per 256-sample tile; at most 24 tiles"
    )]
    ResolvedSystem {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        tiles: Option<Vec<TileRequest>>,
        /// A what-if branch (from `branch`) to resolve instead of the main
        /// line: the line it was cut from plus its own edits. Nothing is
        /// committed (editing design ED1: the exact answer on a pause).
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
        /// PQ0: answer with the tiles (and refusals) alone: no facts,
        /// evidence or surface records, and only the asked worlds' envelopes
        /// built. The tiles are the same as in the full answer.
        #[serde(default)]
        #[ts(optional)]
        tiles_only: Option<bool>,
        /// KR5 (the kernel side of WP5): each tile's channels as packed
        /// numbers instead of JSON arrays. The tile then carries no channel
        /// arrays and a `packed` object instead: per channel, base64 of its
        /// values little-endian at its width (`elevation_dm` and
        /// `surface_age_myr` 4-byte signed and unsigned, `colour` 4-byte
        /// unsigned, `slope_ddeg` and `albedo` 2-byte unsigned, the rest one
        /// byte). The same numbers, about a fifth of the text, and no JSON
        /// arrays to parse.
        #[serde(default)]
        #[ts(optional)]
        packed: Option<bool>,
        /// Each surface record's core history step by step (`core.steps`),
        /// left out unless this is true: it was 93% of a system's answer and
        /// the Energy flow card reads it from `survey_surface` instead.
        #[serde(default)]
        #[ts(optional)]
        core_steps: Option<bool>,
        /// KR2c: each surface record carries `kept.picture`, the key of what
        /// the world's picture is drawn from (its Orbit atlas's store key, its
        /// surface record, its facts and its hosts'). A screen keeps a
        /// world's picture until this key moves. Left out unless asked, so a
        /// plain read's answer is unchanged.
        #[serde(default)]
        #[ts(optional)]
        picture_keys: Option<bool>,
    },
    /// One world's result from a system read, by its key in the surface
    /// record (`locked`, `core.dynamo_now`, `t_surface_now_k`): the value
    /// `resolved_system` gives there, on the main line or a what-if `branch`,
    /// working out only what that key needs (a key its heat history never
    /// changes skips the history). Reach it asks one at every try.
    #[op(
        light,
        reads,
        answers = "body_result",
        edge = "the world's heat history only for a key that reads it; a key outside its envelope reads the whole system"
    )]
    BodyResult {
        system: String,
        body: String,
        key: String,
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// A catalogued Solar System body's surface tiles without a campaign:
    /// `body` is its base-sol id (`mars`, `moon`, ...). The Solar System is
    /// entered from `packs/base-sol` into a private reference universe,
    /// never the campaign's, and read as `resolved_system` reads tiles.
    #[op(
        medium,
        reads,
        answers = "reference_tiles",
        edge = "the reference body resolved once (cached), then about 0.1 s per 256-sample tile"
    )]
    ReferenceTiles {
        body: String,
        tiles: Vec<ReferenceTile>,
    },
    /// Preview a class atlas scheme over the open campaign (GM machine):
    /// label every body in `scope` (default the whole universe) at `at_s`
    /// (default the latest state) with `scheme`, from the atlas of the
    /// candidate stack `packs` (bottom to top, as `load_stack`). Nothing is
    /// loaded or written: the stack in use is unchanged. Also reports any
    /// class example the candidate atlas gets wrong.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "classify_previewed",
        edge = "one atlas load plus one label per body in scope (a campaign of a few systems: milliseconds)"
    )]
    ClassifyPreview {
        #[ts(type = "unknown[]")]
        packs: Vec<serde_json::Value>,
        scheme: String,
        #[serde(default)]
        #[ts(optional)]
        scope: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
    },
    /// K17 (editing design 10B, F4): orbital elements typed in another
    /// convention, converted to the kernel's (the system's own plane, or for
    /// a moon the plane its orbit keeps to, about the host, with the orbit's
    /// own epoch). `measured_from` is `system` (the default), `host` (that
    /// plane already) or a plane `{pole_lon_rad, pole_lat_rad, zero_lon_rad?}`
    /// in the system's frame (Earth's equator in an ecliptic frame: pole at
    /// longitude 90°, latitude 90° less the obliquity, zero 0). `centred_on`
    /// is `parent` (the default) or `shared`, the pair's shared centre,
    /// which needs the masses (read from the record, or `mass_kg`). `true_on_s`
    /// is the elements' date, kept as the orbit's epoch. Nothing is written:
    /// the reply holds the edits to send (`set_authored_batch`).
    #[op(
        trivial,
        reads,
        answers = "elements_converted",
        edge = "a few rotations; no resolve"
    )]
    ElementsIn {
        address: String,
        semi_major_axis_m: f64,
        eccentricity: f64,
        inclination_rad: f64,
        ascending_node_rad: f64,
        argument_of_periapsis_rad: f64,
        #[serde(default)]
        #[ts(optional)]
        mean_anomaly_at_epoch_rad: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        measured_from: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        centred_on: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        host: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        mass_kg: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        true_on_s: Option<i64>,
    },
    /// K2 (editing design 15): "what the science expects" for fields that
    /// are set: each field left out on a what-if branch that is thrown away,
    /// the system resolved, and the result read where the kernel works it
    /// out (`body.radius` from the mass and makeup, `planet.surface_temperature`
    /// from the starlight and the air, `body.surface_gravity` from both).
    /// A field the kernel does not work out yet answers null, with why.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "expected",
        edge = "per field one branch edit and one system resolve"
    )]
    Expects {
        system: String,
        address: String,
        fields: Vec<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
    },
    /// A sample world for each class (the class gallery's pictures, V3 gaps
    /// item 35): from the atlas of `packs` (as `classify_preview`), the
    /// class's own `in` example that sits most centrally in its bands is
    /// hand-set on a new what-if branch, one system per class round a
    /// Sun-like star, and resolved. Only the example's inputs are set (mass,
    /// radius, makeup, orbit, spin, air); everything else is worked out, and
    /// `fit` is the class's fit on the resolved world, so a sample that the
    /// physics carries out of its class says so. Nothing on the main line
    /// changes: read a sample with `resolved_system {system, branch}`.
    #[op(
        light,
        writes,
        door = "local",
        touches = "branches",
        answers = "class_sampled",
        edge = "one atlas load, then per class a few dozen branch edits and one system resolve (a handful of classes: well under a second)"
    )]
    ClassSample {
        #[ts(type = "unknown[]")]
        packs: Vec<serde_json::Value>,
        classes: Vec<String>,
    },
    /// The giant lab (SSE3 parity P4, row A7): giants made from dials alone on
    /// a base giant from the weather's worlds (`base`, default Jupiter), each
    /// returned as the conditions `weather` takes, so a view draws it through
    /// the same door as any giant. A cell is `{label, gases, t_k?, at_bar?,
    /// age_myr?, own_heat_w_m2?}`: the mix by volume; a temperature at a depth (default 1
    /// bar), carried to 1 bar along the mix's adiabat, the starlight then
    /// what gives it; or an age, the base's own heat scaled by the cooling
    /// law from `base_age_myr`. Nothing in the universe moves.
    #[op(
        light,
        reads,
        answers = "lab_giants",
        edge = "per cell one adiabat, one halving on the energy balance block (80 steps) and one deck layout (a row of six: milliseconds)"
    )]
    LabGiants {
        #[serde(default)]
        #[ts(optional)]
        base: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        base_age_myr: Option<f64>,
        #[ts(type = "unknown[]")]
        cells: Vec<serde_json::Value>,
    },
    /// NAV (T3): candidate courses between two places, or the ways out
    /// for a drifting ship (no `to`). The system is a NAV `fixture` (`sol`),
    /// an inline `nav` system, or an adopted `system` read at `at_s` (its
    /// planets; `ports` names bodies with ports for rescue). `ship` is a
    /// template id from the base-nav pack or a ship object; `from` and `to`
    /// are a body address or name, or `{r_m, v_m_s}` around the star;
    /// `prefer` is `fastest`, `save-fuel` or `balanced`.
    #[op(
        medium,
        reads,
        answers = "route_planned",
        edge = "about a thousand Lambert solves on the departure and flight-time grid plus torch flights; drift asks plan once per body and port (about 0.1 to 1 s native)",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    PlanRoute {
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        ports: Option<Vec<String>>,
        #[ts(type = "unknown")]
        ship: crate::nav::ShipArg,
        #[ts(type = "unknown")]
        from: serde_json::Value,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        to: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        depart_s: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        window_days: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        prefer: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        rescue: Option<crate::nav::ShipArg>,
        /// The flight computer (TV15): what to do on arrival (`hold`,
        /// `dock`, `land`, `fly_past`) and the dials (`push_g`, `fuel_share`
        /// of the tank, `risk` safe|some|any, `by_s`). Either one adds
        /// `computer` to the reply: the named course families, each with
        /// its real name, four facts, ends, strip and what it breaks, the
        /// recommendation and which wish decided it, and the push slider's marks.
        #[serde(default)]
        #[ts(optional, type = "\"hold\" | \"dock\" | \"land\" | \"fly_past\"")]
        aim: Option<String>,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ push_g?: number; fuel_share?: number; risk?: \"safe\" | \"some\" | \"any\"; by_s?: number }"
        )]
        dials: Option<sse_nav::computer::Dials>,
    },
    /// A ship at each of some worlds (aerobraking and landing on the
    /// physics): aerocapture, entry and landing, runway landing, powered
    /// landing and take-off, each with its figures, dangers (figure against
    /// limit, level, rough chance, what happens if it goes wrong, effects on
    /// kept ship state), what would make it safe, and why. Nothing is
    /// refused and nothing rolled: the GM judges. The system is a NAV
    /// `fixture` (`sol`), an inline `nav` system (bodies may carry `air`), or
    /// an adopted `system` read at `at_s`; `ship` is a template id or a ship
    /// object (optional `shield`, `aero`, `landing`, `crew`, `structure_g`);
    /// `worlds` are body names or addresses; `v_inf_m_s` is the speed
    /// arriving from far away (default: a Hohmann transfer from the next body in).
    #[op(
        light,
        reads,
        answers = "ship_at_world_read",
        edge = "per world closed-form passes and burns, plus one descent at 0.1 s steps where there is ground and air (tens of ms native)",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    ShipAtWorld {
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[ts(type = "unknown")]
        ship: crate::nav::ShipArg,
        worlds: Vec<String>,
        #[serde(default)]
        #[ts(optional)]
        v_inf_m_s: Option<f64>,
    },
    /// Where an FTL leg may begin (or end, `end: true`) in a system at `at_s`
    /// under a pack's FTL `rule` (example packs 4A: clear of bodies by a
    /// multiple of their size, gravity below or above a level, Lagrange
    /// points, the star's poles, gates, anywhere): spheres to be clear of,
    /// points, gates asked for, gravity levels and the rule in words, for the
    /// chart's HUD layer and the voyage finder. Same sources as `ship_at_world`.
    #[op(
        light,
        reads,
        answers = "jump_mapped",
        edge = "closed form per body: a shell, five points or a gravity level each",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    JumpMap {
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[ts(type = "unknown")]
        rule: serde_json::Value,
        #[serde(default)]
        #[ts(optional)]
        end: Option<bool>,
    },
    /// The story finder (U8) and the agents' sift: run sifters over every
    /// address at or under `scope` (default the universe) at `at_s` (default
    /// now). `sifters` holds names of the stack's sifters
    /// (`provides.other.sifters`) and inline sifter objects: with no names,
    /// every stack sifter runs, plus the inline ones; with names, only those
    /// named, plus the inline ones. With `audience`, only what that
    /// audience's scene shows is sifted and event patterns are skipped
    /// (players never see the chronicle). Hits come best first, each with its
    /// evidence and significance. GM machine only.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "sifted",
        edge = "linear in addresses x sifters within the scope (a campaign of a few systems: milliseconds), plus one scene for an audience"
    )]
    Sift {
        #[serde(default)]
        #[ts(optional)]
        scope: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        sifters: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
    },
    /// The Window (V8): what a `sensor` (`eye`, `binoculars`, `telescope` in
    /// base-nav) picks up at `at_s` from beside body `from`, or from the point
    /// `at_au` around the star, or `offset_au` from body `from` (a moon's
    /// place), in a NAV `fixture` or inline `nav` system:
    /// each object's sky position, size, brightness, phase, whether it is
    /// seen and whether its disc shows. Read only.
    #[op(
        light,
        reads,
        answers = "window_viewed",
        edge = "one Kepler solve and one brightness per body (microseconds)",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    WindowView {
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        from: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_au: Option<[f64; 3]>,
        /// With `from`: stand this far from the body's centre (au, the
        /// ecliptic frame) instead of just beside it, so the body is seen:
        /// a moon's place round its planet (NAV carries no moons).
        #[serde(default)]
        #[ts(optional)]
        offset_au: Option<[f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        sensor: Option<String>,
        /// The system an inline `nav` is, so the view's `frame` can be
        /// keyed (needs an open universe); the Sol fixture's is measured.
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// G1 to G4 for the galaxy chart (U6): one galaxy grown from the open
    /// universe's seed, a named `halo` (`dwarf`, `milky-way-like`, `group`) or
    /// a halo `mass_msun`; its history curves, rings now (abundances, deaths,
    /// rates), green band through time, the cosmic epochs, and the
    /// conditions at `place_kpc` (and `place_phi`, radians) at `at_gyr`. Read only.
    #[op(
        medium,
        reads,
        answers = "galaxy_charted",
        edge = "one galaxy grown over cosmic time plus 24 rings of chemical evolution and a green band every half Gyr (about 0.1 to 0.5 s native)"
    )]
    GalaxyChart {
        #[serde(default)]
        #[ts(optional)]
        halo: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        mass_msun: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        at_gyr: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        place_kpc: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        place_phi: Option<f64>,
        /// History edits to preview (galaxy design 11, G6): `{kind: "merger", t_gyr, ratio}`,
        /// `{kind: "remove_merger", index}`, `{kind: "starburst", t_gyr, gas_fraction}`,
        /// `{kind: "quiet_nucleus", from_gyr, to_gyr}`.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        edits: Option<Vec<serde_json::Value>>,
        /// A halo cell's index (from `halo_cell`): `halo` is then one of its
        /// catalogued haloes (`halo:3` or its full address), with its own history.
        #[serde(default)]
        #[ts(optional)]
        cell: Option<[i64; 3]>,
    },
    /// GE7: what a far galaxy's last collisions left on it, for a small
    /// picture drawn by rule: a label (`ring`, `tails`, `starburst`, `shells`,
    /// `torn dwarf`, `merger remnant` or `quiet`), and the marks to draw, the
    /// one that names it first, each dated, so a picture of older light fades
    /// them to its own time; and the companions it tore apart whose stars
    /// show from afar, and the tails and bridges heavy ones have pulled out,
    /// as soft blobs.
    /// It follows only the heavy members of the galaxy's own merger tree, so
    /// it is quicker than its chart and says the same. Read only.
    #[op(
        medium,
        reads,
        answers = "galaxy_aftermath_read",
        edge = "one galaxy's heavy companions followed on their orbits (about 0.05 s native)"
    )]
    GalaxyAftermath {
        /// `home`, or a galaxy's halo address.
        address: String,
    },
    /// GE3b: how the small galaxies round a galaxy move and come apart, for
    /// all its time in one read, so a picture can play it at any pace: every
    /// satellite's path while it was whole, and for every strand of torn stars
    /// the orbit its stars keep, how they spread along it, and how many are on
    /// it as it ages. It needs only the galaxy's growth, so it is quicker than
    /// `scene_node`. Read only.
    #[op(
        medium,
        reads,
        answers = "galaxy_motion_read",
        edge = "the galaxy's growth as its chart has it, kept once grown, then a table for each strand"
    )]
    GalaxyMotion {
        /// `home`, or a galaxy's halo address.
        address: String,
        /// Leave out satellites and strands that never held more stars than
        /// this, solar masses.
        #[serde(default)]
        #[ts(optional)]
        over_msun: Option<f64>,
        /// History edits to preview, as `galaxy_chart` takes them.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        edits: Option<Vec<serde_json::Value>>,
    },
    /// GH6: the tails and bridges a galaxy's heavy companions pulled out of
    /// its disc and their own, for all its time in one read. Each disc is a
    /// sheet of rings and spokes whose corners each go their own way from
    /// before the close pass, so a picture can play it at any pace: the stars
    /// and gas between four corners stay between them. For an arriving
    /// galaxy it says, date by date, what of its stars is still to be drawn
    /// as its body and as its strands (`galaxy_motion`). Read only.
    #[op(
        medium,
        reads,
        answers = "galaxy_tails_read",
        edge = "the galaxy's growth as its chart has it, kept once grown, then a few hundred test orbits for each heavy companion (about 0.4 s native)"
    )]
    GalaxyTails {
        /// `home`, or a galaxy's halo address.
        address: String,
        /// Leave out discs that threw out no more stars than this, solar
        /// masses.
        #[serde(default)]
        #[ts(optional)]
        over_msun: Option<f64>,
        /// History edits to preview, as `galaxy_chart` takes them.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        edits: Option<Vec<serde_json::Value>>,
    },
    /// AM1 (angular momentum account design): a galaxy's books of turning,
    /// for all its time: how its angular momentum is shared between its dark
    /// halo, hot gas, cold gas, disc, bulge, torn-off remains, the gas it
    /// threw out and the companions still on their orbits, with how fast its
    /// halo turns and how wide a disc that turning would hold open. Every
    /// line has two ends, so the shares always add up to what fell in.
    /// `companions` lists the heavy ones, the turning each came in with and
    /// where it went. The figures only say what is there: no galaxy is drawn
    /// from them yet. Read only.
    #[op(
        medium,
        reads,
        answers = "galaxy_spin_read",
        edge = "the galaxy's growth as its chart has it, kept once grown, then one short flow for each date told"
    )]
    GalaxySpin {
        /// `home`, or a galaxy's halo address.
        address: String,
        /// History edits to preview, as `galaxy_chart` takes them.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        edits: Option<Vec<serde_json::Value>>,
    },
    /// UR2 (one render engine design, section 6): one node of the one scene,
    /// for the picture. Today a galaxy (`home`, or a halo address from
    /// `halo_cell` or a named halo): its light in physical units as the sum
    /// of its parts, each part its own stars' history through the sky's
    /// simple stellar population, behind its own dust; at `detail` 1 the
    /// parts too (rings young and old, the bulge, the streams, shells and
    /// mixed remains of what it tore apart), with the check that the parts
    /// close on the galaxy's own history. `dust` says how much more or less
    /// of each screen channel and band a depth in V takes, so a picture can
    /// lay the rings' dust in front of their light; `dark` is its dark
    /// matter: the whole, the share in satellites and the smooth halo's
    /// profile. At `at_s` (default now), with
    /// `edits` previewed as the chart does. Read only.
    #[op(
        medium,
        reads,
        answers = "scene_noded",
        edge = "the galaxy's growth as its chart has it plus a spectrum per part (about 50 parts at about 95 wavelengths)"
    )]
    SceneNode {
        /// The node's address: `home`, or a galaxy's halo address.
        address: String,
        /// 0: the summary alone; 1: its parts as well.
        #[serde(default)]
        #[ts(optional)]
        detail: Option<u32>,
        /// When, in whole seconds from the origin on the one time axis (default now).
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        /// GH4b: also give `paths`: every satellite's path between this time
        /// and `paths_to_s` (whole seconds from the origin; the other end
        /// defaults to the galaxy's start or to now), whatever `detail` is.
        #[serde(default)]
        #[ts(optional, type = "number")]
        paths_from_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        paths_to_s: Option<i64>,
        /// History edits to preview, as `galaxy_chart` takes them.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        edits: Option<Vec<serde_json::Value>>,
    },
    /// G1 for the foam and cluster maps (V9): a square slice of the cosmic
    /// web from the open universe's seed, `n` samples a side over
    /// `extent_mpc` around `centre` (Mpc, default the origin), at redshift
    /// `z` or cosmic time `t_gyr` (default now). With `cube: true` it is a
    /// cube for the 3D view instead: n^3 parcels (n 4 to 48) moved by the
    /// truncated Zel'dovich approximation, each with its environment, its
    /// starting density and the room it takes today. With `haloes: true` as
    /// well it gives the same cube's `galaxies` instead (V9w): G2's haloes
    /// from the pack's web light floor up that started inside it, moved by
    /// the same step, each with its G3 galaxy's stars and star formation
    /// then; ask for the parcels and the galaxies apart so the parcels show
    /// first. With `strands: true` the cube keeps every strand its parcels
    /// can show (V9w6): n 8 to 128, places and crowding packed as bytes, and
    /// the gas's temperature and pressure mark tabled; with `haloes` too, the
    /// galaxies are moved onto those strands. Read only.
    #[op(
        medium,
        reads,
        answers = "web_sliced",
        edge = "n by n web samples at four octaves (n = 128: about 0.2 s native); a cube is (n + 2)^3 potentials (n = 32: about 0.3 s native)"
    )]
    WebSlice {
        #[serde(default)]
        #[ts(optional)]
        cube: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        haloes: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        strands: Option<bool>,
        /// With `haloes`: the smallest halo drawn, solar masses (never below
        /// the pack's floor), so a bigger cube can keep to the brighter ones.
        #[serde(default)]
        #[ts(optional)]
        galaxy_floor_msun: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        z: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        t_gyr: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        centre: Option<[f64; 3]>,
        extent_mpc: f64,
        n: u32,
    },
    /// Time-lapse frames: a world's surface (a `fixture`, or a `body` of an
    /// adopted `system` at `at_s`) as keyframes on the S2 plate grid at its
    /// plate snapshot dates, from its first plates to the epoch, with dated
    /// events. `detail` is `orbit` (the coarse grid, default) or `survey`;
    /// `frames_max` thins the frames evenly (the last always kept).
    /// Read only.
    #[op(
        heavy,
        reads,
        answers = "frames_made",
        edge = "the plate run recorded at every snapshot, the impacts, and one climate per frame: about 1 to 2 s native at the Orbit level; the Survey grid is four times the cells"
    )]
    SurfaceFrames {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        detail: Option<String>,
        /// At most this many frames, evenly spaced, always ending on the epoch.
        #[serde(default)]
        #[ts(optional)]
        frames_max: Option<u32>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// The caves a world is known for (its deepest), found by searching the whole world once: where each is, how deep,
    /// its pits, halls and passages, and why it is there. An empty list where no ground suits one.
    #[op(
        heavy,
        reads,
        answers = "record_caves_found",
        edge = "a survey as survey_surface, then one search of the whole world (a few seconds), kept for the world"
    )]
    RecordCaves {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        /// The site the parts' places (`x_m` east, `y_m` north) are measured from; left out, each cave's own way in.
        #[serde(default)]
        #[ts(optional)]
        lat_deg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        lon_deg: Option<f64>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// VE1: what a world's volcanoes are doing at a date: the plumes standing
    /// over it then, each with where it is, how high and wide, how long its
    /// grains fly and how much light its dust turns aside, and every lava
    /// floor with the bare lava that glows on it. All of it is the flows
    /// `sse.base.eruption` and `sse.base.eruption-spell` on the heat its
    /// inside erupts. A world that erupts nothing says why.
    #[op(
        medium,
        reads,
        answers = "eruptions_read",
        edge = "the world's one ground, as `survey_surface` with quick: free when its globe was drawn first"
    )]
    ReadEruptions {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        /// The date. Left out: the universe's present, as the ground is then.
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
    },
    /// S14a's cave survey (Site level): survey a world as `survey_surface`
    /// does (a `fixture`, or a `body` of an adopted `system` at `at_s`) and
    /// place the lava-tube passages within `radius_km` (default 5, at most
    /// the pack's window) of `lat_deg`, `lon_deg`. The same tube is the same
    /// from any site. Read only.
    #[op(
        heavy,
        reads,
        answers = "caves_surveyed",
        edge = "a survey as survey_surface (cached for the same world), then up to 40 steps of 5 height reads per passage near the site (tens of ms native)"
    )]
    SurveyCaves {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        lat_deg: f64,
        lon_deg: f64,
        #[serde(default)]
        #[ts(optional)]
        radius_km: Option<f64>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// VG2's living cover: what grows on a world's ground, from the life its
    /// own history left it and the climate at each place. For a `body` of an
    /// adopted `system` at `at_s` (or a surface `fixture`): whether land life
    /// lives here, its lineages' colours and the kinds of plant it grows
    /// (`look`), and for each of `tiles` every sample's closure, ground
    /// cover, moisture and canopy height (packed unless `packed` is false),
    /// and for each of `points` (`[lat_deg, lon_deg]`) the numbers with their
    /// reasons. A world with no land life answers so at once, with no tiles,
    /// before any survey. `suppose` true asks what would grow if life had
    /// reached the land (a what-if, marked as one; a fixture has no history,
    /// so it answers only so). `starlight`, `sea_left`, `air_left` and
    /// `steam_pa` ask for another date of its star's life: the same plants
    /// under that light and sky, with the world's temperature there (`then`).
    /// Read only.
    #[op(
        heavy,
        reads,
        answers = "living_read",
        edge = "a world's life as life_view (kept), then where land life lives a survey as survey_surface (kept) and one closed sum per kind of place on each tile (samples at the same height, wetness and latitude share one)"
    )]
    ReadLivingCover {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        tiles: Option<Vec<SurfaceTile>>,
        #[serde(default)]
        #[ts(optional)]
        packed: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        points: Option<Vec<[f64; 2]>>,
        #[serde(default)]
        #[ts(optional)]
        suppose: Option<bool>,
        /// The star's light on the world at the date shown over its light
        /// now (its luminosity over the square of the orbit, then over now).
        /// Left out: as now.
        #[serde(default)]
        #[ts(optional)]
        starlight: Option<f64>,
        /// The share of the world's sea still there at that date, 0 to 1.
        /// With none left no rain falls and nothing grows. Left out: all.
        #[serde(default)]
        #[ts(optional)]
        sea_left: Option<f64>,
        /// The share of its air still there at that date, 0 to 1, steam not
        /// counted. Left out: all.
        #[serde(default)]
        #[ts(optional)]
        air_left: Option<f64>,
        /// The weight of the steam overhead at that date, Pa. Left out: none.
        #[serde(default)]
        #[ts(optional)]
        steam_pa: Option<f64>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// GU3's ground character (Site level): survey a world as
    /// `survey_surface` does (a `fixture`, or a `body` of an adopted `system`
    /// at `at_s`) and read what its ground is like below the fact floor:
    /// for each of `tiles` (fact-floor keys or coarser), every sample's
    /// numbers (packed like `resolved_system`'s tiles unless `packed` is
    /// false); for each of `points` (`[lat_deg, lon_deg]`), the numbers in
    /// the read's own names with the tile sample they came from; and with
    /// `site`, the landform table's features placed below the fact floor
    /// within `radius_m` (default 2000) of it, from `min_size_m` (default
    /// 5) up. Read only.
    #[op(
        heavy,
        reads,
        answers = "ground_read",
        edge = "a survey as survey_surface (cached for the same world), then one fact-floor tile built per tile, point or window cell's tile (about 0.2 s each), a few closed sums per sample, and one hash per landform cell (thousands in a 2 km window)"
    )]
    ReadGroundCharacter {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        tiles: Option<Vec<SurfaceTile>>,
        #[serde(default)]
        #[ts(optional)]
        packed: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        points: Option<Vec<[f64; 2]>>,
        #[serde(default)]
        #[ts(optional)]
        site: Option<GroundSite>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// DM1: walls across river valleys and the lakes they hold, on the ground
    /// as it stands (what was dug out or filled in by `at_s` included, other
    /// dams left out). The world as `read_ground_character` takes it. With
    /// `wall` (its line, `[lat_deg, lon_deg]` each, and `crest_m` on the
    /// world's datum): the lake it holds. With `through` (`[lat_deg,
    /// lon_deg]`): the shortest wall `height_m` high through there, and its
    /// lake. With neither: the places on the world whose river valleys hold
    /// a wall that high best, up to `most` (default 6), each with its lake;
    /// `near` (places, `[lat_deg, lon_deg]` each) keeps that to valleys
    /// within `within_m` (default 30 km) of one of them.
    /// The water stands `freeboard_m` (default 3) under the wall's top, or
    /// at the lowest gap it can leave by. With `storm`: what that
    /// rain sends over the wall and how deep it stands down the valley, and
    /// the same if the wall gives way (`flood`). Read only.
    #[op(
        heavy,
        reads,
        answers = "dams_read",
        edge = "a survey as survey_surface (cached for the same world), then a flood of at most 40,000 ground cells a lake, up to four times on coarser cells, and for a search 160 valleys' cross-sections (a second or two)"
    )]
    ReadDams {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        wall: Option<Vec<[f64; 2]>>,
        #[serde(default)]
        #[ts(optional)]
        crest_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        through: Option<[f64; 2]>,
        #[serde(default)]
        #[ts(optional)]
        height_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        freeboard_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        most: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        near: Option<Vec<[f64; 2]>>,
        #[serde(default)]
        #[ts(optional)]
        within_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        storm: Option<DamStorm>,
    },
    /// S5's descent scene: survey a world as `survey_surface` does (a
    /// `fixture`, or a `body` of an adopted `system` at `at_s`), judge the
    /// landing site at `lat_deg`, `lon_deg` (slope, roughness, liquid) and
    /// fly `lander` (a base-nav template id, a lander object, or `{ship}`: a
    /// ship id or nav ship landed on its own numbers) down to it
    /// from `entry` (`{altitude_m, speed_m_s, flight_path_deg}`; default the
    /// top of the air at orbital speed, or a low orbit on an airless world).
    #[op(
        heavy,
        reads,
        answers = "descent_planned",
        edge = "a survey as survey_surface (cached for the same world), one site read of about 30 heights, and a descent at 0.1 s steps (well under 0.1 s native)"
    )]
    PlanDescent {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[ts(type = "unknown")]
        lander: serde_json::Value,
        lat_deg: f64,
        lon_deg: f64,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        entry: Option<sse_nav::descent::EntryState>,
        /// GC2: a built deck at the site, judged in place of the bare ground. With `length_m` it is a
        /// runway, `radius_m` half its width: what rolls to a stop must do it in that length.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ name: string; rated_kg: number; radius_m: number; length_m?: number; height_m?: number; catches?: boolean }"
        )]
        deck: Option<sse_nav::descent::Deck>,
        /// The rough air on the way down (the weather column's bands, metres
        /// above the site): the answer then has `ride`, how far the craft
        /// rocks and how hard it is jolted at each telemetry line.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ from_m: number; to_m: number; turbulence: number }[]"
        )]
        rough: Option<Vec<sse_nav::descent::RoughAir>>,
        /// LB1: the ship's nozzles (each one's mouth and their number, how far
        /// from the middle they stand, their height above the feet) and its
        /// feet: the answer then has `blast`, what the landing does to open
        /// ground (a swept dish, a pit, the widest stone rolled away, how far
        /// the feet sink), or null where it leaves no mark (a deck, a liquid,
        /// no engine, not landed).
        #[serde(default)]
        #[ts(
            optional,
            type = "{ exit_width_m: number; engines?: number; engine_ring_m?: number; nozzle_height_m: number; feet?: { count: number; width_m: number; give_m: number } }"
        )]
        blast: Option<sse_nav::blast::Blaster>,
        /// FL1: the hull that meets the liquid, where the site is a sea, a lake or a river, and how far
        /// it hangs from upright: the answer then has `splash` (how hard it is stopped, whether it floats,
        /// which way up, and how it bobs until it lies still) and a verdict of splashed-down, sinks or
        /// broken-by-the-splash. Left out: a site under a liquid is no place to land.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ hull: Record<string, unknown>; lean_deg?: number }"
        )]
        splash: Option<crate::afloat::Splash>,
        /// FU1: fly it at a range of fuel loads instead of once. The answer then has `fuelling` in place of the
        /// flight: each load with what it burns and what it leaves, and the loads worth naming (`least`, `fill` with the
        /// reserve left, `most_left`, `heaviest`). With `flights` it stops early; give `flown` back to go on.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ most_kg?: number; reserve?: number; leave_kg?: number; flown?: Record<string, unknown>[]; flights?: number }"
        )]
        loads: Option<sse_nav::fuelling::Ask>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// LA10: a whole visit to a place on a world: down from orbit with its cargo, and back up again. `craft`
    /// is `{design}` or `{build}`, judged on its own parts, or a lander as in `plan_descent`. It comes down
    /// with `propellant_kg` aboard (absent: what its maker has it land with, else full tanks) and
    /// `cargo_down_kg`, may be given `refuel_kg` there, and
    /// goes up with `cargo_up_kg`. `up` is the rocket it goes up as, where part of it stays behind (stages
    /// as in `plan_ascent`; absent: the whole craft, on the engines that hold it up). `deck` is the pad or
    /// runway there. It leaves and comes back to one round orbit, `orbit_m` over the mean radius (absent: where
    /// trips between worlds park, raised clear of the air), and the burn out of it is counted. The answer has `can` (yes, no or unknown) and `words`, what is left at each step, and
    /// where it cannot get back on what it has, `needs_kg`: the least it must be given there to do it.
    #[op(
        heavy,
        reads,
        answers = "visit_planned",
        edge = "a plan_descent and up to six plan_ascents of the same surveyed world (a few seconds native, longer out of air as deep as Titan's)"
    )]
    PlanVisit {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[ts(type = "unknown")]
        craft: serde_json::Value,
        lat_deg: f64,
        lon_deg: f64,
        #[serde(default)]
        #[ts(optional)]
        propellant_kg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        cargo_down_kg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        cargo_up_kg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        refuel_kg: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        up: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ name: string; rated_kg: number; radius_m: number; length_m?: number; height_m?: number; catches?: boolean }"
        )]
        deck: Option<sse_nav::descent::Deck>,
        #[serde(default)]
        #[ts(optional)]
        heading_deg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        orbit_m: Option<f64>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// How any craft, boat, dock or base floats at a place on a world, in the liquid that is there: how
    /// deep it sits, every way up it can rest, whether it sinks, how long it bobs and rocks, and how
    /// much ballast would stand it on end. `hull` is its outline from foot to tip (`{mass_kg, mass_at_m,
    /// mass_up_m?, spread_m?, square?, stations: [{at_m, width_m, depth_m?, up_m?}]}`). With `waves` (the
    /// sea report's trains) it says how each lifts and leans it; with `speed_m_s`, how hard the liquid
    /// hits it coming down at `lean_deg` from upright and how it settles after.
    #[op(
        medium,
        reads,
        answers = "craft_floated",
        edge = "a survey as survey_surface (cached for the same world), one site read, and sums over 60 slices of the hull at 46 leans"
    )]
    FloatCraft {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[ts(type = "Record<string, unknown>")]
        hull: sse_nav::float::Hull,
        lat_deg: f64,
        lon_deg: f64,
        /// How far it leans from upright: 0 on its foot, 90 level with its deck up, 180 on its nose
        /// (default the firmest way it can rest).
        #[serde(default)]
        #[ts(optional)]
        lean_deg: Option<f64>,
        /// How fast it comes down on the liquid, m/s.
        #[serde(default)]
        #[ts(optional)]
        speed_m_s: Option<f64>,
        /// The waves going by, and how far each one's way is from the hull's own heading, degrees.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ wavelength_m: number; amplitude_m: number; period_s: number; along_deg?: number }[]"
        )]
        waves: Option<Vec<sse_nav::float::Passing>>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// LP1's climb, the landing's mirror: survey a world as `plan_descent`
    /// does, stand `rocket` on a pad at `lat_deg`, `lon_deg` and fly it to
    /// orbit through the world's own air. `rocket` is its stages in the order
    /// they burn (`{stages, payload_kg, length_m, width_m, tapers}`), or
    /// `{ship}`: a ship id or nav ship, flown as one stage on its own numbers.
    /// The answer says whether it leaves the pad, whether it reaches orbit and
    /// with what left, and holds the climb moment by moment and each dropped
    /// stage's way down.
    #[op(
        heavy,
        reads,
        answers = "ascent_planned",
        edge = "a survey as survey_surface (cached for the same world), one site read, and about 230 trial climbs at 0.25 s steps (about a second native)"
    )]
    PlanAscent {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[ts(type = "unknown")]
        rocket: serde_json::Value,
        lat_deg: f64,
        lon_deg: f64,
        /// The way it heads, degrees east of north (default 90, east).
        #[serde(default)]
        #[ts(optional)]
        heading_deg: Option<f64>,
        /// The orbit's height above the world's mean radius, m (default the
        /// lowest clear of the air).
        #[serde(default)]
        #[ts(optional)]
        orbit_m: Option<f64>,
        /// Height of the pad's table above the ground, m.
        #[serde(default)]
        #[ts(optional)]
        pad_height_m: Option<f64>,
        /// FL2: it stands in the liquid at the place in place of a pad, on ballast if it needs it to
        /// stay upright, lets the ballast go and lights its engines under the surface. The answer then
        /// has `afloat`.
        #[serde(default)]
        #[ts(optional)]
        afloat: Option<bool>,
        /// FU1: fly it at a range of fuel loads instead of once. The answer then has `fuelling` in place of the
        /// flight: each load with what it burns and what it leaves, and the loads worth naming (`least`, `fill` with the
        /// reserve left, `most_left`, `heaviest`). With `flights` it stops early; give `flown` back to go on.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ most_kg?: number; reserve?: number; leave_kg?: number; flown?: Record<string, unknown>[]; flights?: number }"
        )]
        loads: Option<sse_nav::fuelling::Ask>,
        /// LA5: it leaves from the air in place of a pad, let go by what held it up: `{height_m}` over the ground, or a
        /// craft as `plan_descent`'s `lander` gives one (`{design}`, `{build}`), from where its own gas bag holds it. The
        /// answer then has `aloft`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        aloft: Option<serde_json::Value>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// Fly a landed craft from one place on a world to another: up, over and
    /// down on its own engines, through the world's own air and over the ground
    /// between. The answer says whether it gets there, how much propellant to
    /// put in for the trip, and holds the flight moment by moment; with no
    /// place to go to it says how far the craft could go on what is aboard.
    #[op(
        heavy,
        reads,
        answers = "hop_planned",
        edge = "a survey as survey_surface (cached for the same world), two site reads and 240 heights, and some hundreds of trial hops at 0.25 s steps (about a second native; longer for a trip far round the world)"
    )]
    PlanHop {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        /// The craft, as `plan_descent` takes a lander: a template's id,
        /// `{ship}` on its own numbers, or the numbers themselves.
        #[ts(type = "unknown")]
        craft: serde_json::Value,
        /// The engines it leaves on, where they are not the ones it lands on.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        burn: Option<Vec<sse_nav::ascent::Engines>>,
        /// The engines it lands on, lot by lot: each but the last hands over at its `to_m_s`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        land: Option<Vec<sse_nav::hop::Slows>>,
        /// Least share of its full thrust an engine can be held to.
        #[serde(default)]
        #[ts(optional)]
        least_thrust: Option<f64>,
        /// Arms that take it at the end, in place of the ground there: `{rail_m, fitting_m, within_m}`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        arms: Option<sse_nav::hop::Arms>,
        /// Cargo added to what the craft weighs, kg (default none).
        #[serde(default)]
        #[ts(optional)]
        cargo_kg: Option<f64>,
        /// Propellant aboard now, kg (default the craft's own tanks full).
        #[serde(default)]
        #[ts(optional)]
        propellant_kg: Option<f64>,
        /// Where it stands.
        lat_deg: f64,
        lon_deg: f64,
        /// Where it goes. Both left out: how far it could go.
        #[serde(default)]
        #[ts(optional)]
        to_lat_deg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        to_lon_deg: Option<f64>,
        /// Already flying, over the place it leaves from: a dropped booster on
        /// its way home (`altitude_m`, `level_m_s` toward the target,
        /// `vertical_m_s`, `pitch_deg`, `wait_s` before its engines light, and
        /// `takes_s` where it is to be there by a set time).
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        start: Option<sse_nav::hop::Start>,
        /// Share of what is put in that is meant to be left at the end (default
        /// the pack's, a tenth).
        #[serde(default)]
        #[ts(optional)]
        reserve: Option<f64>,
        /// It comes back too, with this much cargo in it, kg (zero: empty). The
        /// trip back is flown on what the trip out leaves, and the reserve is
        /// meant to be left at the end of both.
        #[serde(default)]
        #[ts(optional)]
        back_cargo_kg: Option<f64>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// S2 to S7 in order for one world: a surface `fixture` (`Earth`,
    /// `Moon`, ...; no universe needed) or a `body` of an adopted `system`
    /// at `at_s`. `options` is sse-surface's `SurveyOptions` (rotation_hours,
    /// obliquity_deg, life, settle, reshape, names, renames, wind_m_s);
    /// `tiles` are S1 tiles of this world with S7's layers; `quick` is the
    /// Orbit detail level (S16): the world's one ground atlas, the same one its
    /// globe is drawn from (track GA), the coarse plate run a full survey
    /// refines. `limit`
    /// caps the features and deposits listed (default 200, 0 for all):
    /// remarkable features first, then the named landscape, then craters by
    /// size; deposits by size. Totals are always given. `register` false
    /// leaves the feature register out (track GA2: the climate and heat
    /// panels read none, and a world's first register reads its six whole
    /// faces at the year's mean, about 1 s).
    #[op(
        heavy,
        reads,
        answers = "surface_surveyed",
        edge = "every surface stage for one world: about 1 to 5 s native at pack defaults (plates, wear, register), about 1 to 2 s with quick, free when the world's globe was drawn first; plus about 0.2 s per tile, at most 24"
    )]
    SurveySurface {
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        options: Option<sse_surface::survey::SurveyOptions>,
        #[serde(default)]
        #[ts(optional)]
        tiles: Option<Vec<SurfaceTile>>,
        #[serde(default)]
        #[ts(optional)]
        quick: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        register: Option<bool>,
        /// The climate (its zones, winds and warmth) as it is at another date
        /// of its star's life; the four are `read_living_cover`'s. The ground
        /// is today's, a dried sea's floor bare. Left out: as now.
        #[serde(default)]
        #[ts(optional)]
        starlight: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        sea_left: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        air_left: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        steam_pa: Option<f64>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// The open universe's systems: every `<root>/sys:*` with facts, where it
    /// came from (`v3`, `formation` or `facts`), its name and adopt event.
    #[op(
        light,
        reads,
        answers = "systems_listed",
        edge = "linear in the universe's facts"
    )]
    Systems,
    /// L1d's `LifeView` (biosphere view and life timeline) for a fixture
    /// world (`earth`, `earth-archean`, `europa`, `red-dwarf-desert`,
    /// `dead-earth`), or for a `body` of any system on the chart (L3): its
    /// habitats built from the climate, air, water, ice and heat the surface
    /// suites resolve for it, at the system's now.
    #[op(
        light,
        reads,
        answers = "life_viewed",
        edge = "one fixture's signatures, epochs and hooks"
    )]
    LifeView {
        #[serde(default)]
        #[ts(optional)]
        body: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        /// A what-if branch to read the world on instead of the main line, as in `resolved_system`.
        #[serde(default)]
        #[ts(optional)]
        branch: Option<String>,
    },
    /// The open universe as a saveable log: root, seed text, manifest and
    /// stack ids, and every event body in order with its id.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "chronicle_exported",
        edge = "linear in the events"
    )]
    ExportChronicle,
    /// Reopen a universe from `export_chronicle`'s output: opens it, replays
    /// every event, checks each id and the head, returns the state hash.
    #[op(
        light,
        writes,
        door = "opening",
        needs = "seat",
        touches = "stack system sky flights known record clock branches jobs session",
        answers = "chronicle_imported",
        edge = "linear in the events; replaces the open universe"
    )]
    ImportChronicle {
        #[ts(type = "unknown")]
        export: serde_json::Value,
    },
    /// SV8: the campaign as one player audience may hold it: only what they
    /// have been told, made on the GM's machine and the only thing about the
    /// campaign their screen is sent. `lens` is the data view the GM has put
    /// on that screen; `grounds` the worlds whose ground it may draw. With
    /// `since` (the head of the copy the screen holds) the answer is what
    /// changed, if that copy is still remembered, else the whole of it.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "copy_made",
        edge = "one scene of the universe, and one of each system the campaign's own chains set facts in; linear in the events"
    )]
    AudienceCopy {
        audience: String,
        #[serde(default)]
        #[ts(optional)]
        lens: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        grounds: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        since: Option<String>,
    },
    /// SV8: open the copy `audience_copy` made, or take a change to the one
    /// held. Its head is worked out here from what arrived and must be the
    /// one it was sent with: `copy_behind` and `copy_differs` say to ask for
    /// the whole of it.
    #[op(
        light,
        writes,
        door = "opening",
        needs = "seat",
        touches = "stack system sky flights known record clock branches jobs session",
        answers = "copy_taken",
        edge = "linear in the parts; replaces the open universe"
    )]
    TakeCopy {
        #[ts(type = "unknown")]
        copy: serde_json::Value,
    },
    /// The record (J1): write a note at `address`, linked to `links`. The
    /// audience is `"everyone"`, `"gm"` (the default) or a list of audience
    /// ids; with `tier` it shows only where the audience's view shows that
    /// tier. `supersedes` corrects an earlier note (empty `text` withdraws
    /// it). Notes never change state; send the event only to the seats the
    /// response's `audience` includes.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "record",
        answers = "note_added",
        edge = "one event"
    )]
    AddNote {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        links: Option<Vec<String>>,
        text: String,
        #[serde(default)]
        #[ts(optional)]
        tags: Option<Vec<String>>,
        /// The writing seat (default `gm`).
        #[serde(default)]
        #[ts(optional)]
        by: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "\"everyone\" | \"gm\" | string[]")]
        audience: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        tier: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        supersedes: Option<String>,
        /// Written by an agent: evidence `narrative`.
        #[serde(default)]
        #[ts(optional)]
        narrative: Option<bool>,
        at_s: i64,
        /// When the news reaches its audience (default `at_s`); not shown or
        /// disclosed before then.
        #[serde(default)]
        #[ts(optional)]
        arrives_at_s: Option<i64>,
    },
    /// The record: change a kept value (`provides.other.record.kept`, or
    /// `misc.<name>` for the GM). `value` null clears it. Refused unless
    /// `writer` (default `gm`) is one of the kind's writers.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "kept_set",
        edge = "one fold and one event"
    )]
    SetKept {
        address: String,
        kind: String,
        #[ts(type = "unknown")]
        value: serde_json::Value,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        at_s: i64,
    },
    /// The record (X3j, record-logic design 2.4): move `kg` of resource
    /// `kind` from one address to another in one decision. The source loses
    /// what the destination gains: its stock first, then its natural amount
    /// (raising `resource.<kind>.extracted`); the destination's stock rises.
    /// Refused when the source holds less. Nothing is made from nothing.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "transferred",
        edge = "two reads of the natural amount at Survey, two kept changes"
    )]
    Transfer {
        kind: String,
        from: String,
        to: String,
        kg: f64,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        at_s: i64,
    },
    /// The record (X3k): a ship mines `hours` of resource `kind` from a
    /// body at its `mining.rate` fact, capped by what the body holds,
    /// by `transfer`. Refused when the ship has no rate or the body none left.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "transferred",
        edge = "one fact, then a transfer"
    )]
    Mine {
        ship: String,
        body: String,
        kind: String,
        hours: f64,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        at_s: i64,
    },
    /// The record: an actor (empire, guild, noble, party, crew) at
    /// `<root>/actor:<id>` or under `parent`.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "actor_added",
        edge = "one fold and one event"
    )]
    AddActor {
        id: String,
        #[serde(default)]
        #[ts(optional)]
        parent: Option<String>,
        name: String,
        kind: String,
        at_s: i64,
    },
    /// The record at `address` as of `at_s` (absent: latest), for the GM:
    /// live notes at or linked to it, kept values with their history, and
    /// actors under it. Never send this to a seat; seats get `disclosures`.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "record_read",
        edge = "linear in the record events"
    )]
    Record {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// OV3: a holding on a map layer, one dated record event. `status` is
    /// `holds` (one holder per place per layer), `claims` (by `by`) or
    /// `influences` (with `strength` 0 to 1). `extent` is `{reach: {value,
    /// unit}}`, `{band: [q, q]}` or `{outline: [[x, y]...], frame}`.
    /// `withdraw` ends the holding in that slot. The layer is a pack's area
    /// layer or a GM's own `misc.*` one.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "held",
        edge = "one record event"
    )]
    Hold {
        place: String,
        layer: String,
        key: String,
        status: String,
        #[serde(default)]
        #[ts(optional)]
        strength: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        extent: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        by: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        tier: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        audience: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        source: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        withdraw: Option<bool>,
        at_s: i64,
    },
    /// OV3, one command for the holdings of a layer (DR9a: `who_holds` and
    /// `holdings_in` merged). Without `inside`: who holds `place` (or a
    /// `point` drawn on it, `{frame, xy}` in `body-latlon` or
    /// `galaxy-plane-pc`), as one answer, or none for bare paper. With
    /// `inside`: the answers for `place` and every place held, claimed or
    /// influenced inside it. Each answer has `via` (held, inherited,
    /// rolled-up, rule), `divided` below a 0.6 share, the claims and
    /// influences there (`also`) and `why`. At `at_s` (absent: latest),
    /// seen by `audience` (absent: the GM), drawn as `according_to` (an
    /// actor whose claims read as held). With `history`, also every holding
    /// there that started by `at_s`, with `until_s` on those that ended (the
    /// ruler's border changes).
    #[op(
        light,
        reads,
        answers = "holdings_listed",
        edge = "one place, or every place held inside it, on one layer: linear in the layer's holdings (with history, every dated change)"
    )]
    Holdings {
        place: String,
        layer: String,
        #[serde(default)]
        #[ts(optional)]
        inside: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        point: Option<HoldPoint>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        according_to: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        history: Option<bool>,
    },
    /// Space highways: a link between two places in the universe, one dated
    /// record event. `nav` is the travel part in sse-nav's `Link` shape
    /// (each end's `place` conditions as `{a: {place}, b: {place}}`, an
    /// optional `rule` of its own, `counted` measures); without a rule the
    /// link is a charted lane. `withdraw` ends it.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "link_set",
        edge = "one record event"
    )]
    SetLink {
        id: String,
        a: String,
        b: String,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        kind: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        one_way: Option<bool>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        tier: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        audience: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        source: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        withdraw: Option<bool>,
        at_s: i64,
    },
    /// Space highways: the links in force at `at_s` (absent: latest) that
    /// `audience` knows (absent: the GM), with an end inside `bounds`
    /// (absent: the whole universe); with `history`, every one by date.
    #[op(
        light,
        reads,
        answers = "links_listed",
        edge = "every link inside the bounds on one layer, linear in the layer's links"
    )]
    LinksIn {
        #[serde(default)]
        #[ts(optional)]
        bounds: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        history: Option<bool>,
    },
    /// SD1: keep a ship design in the campaign (`sse.design/1`: what it
    /// is made from: a build recipe, a ship record or a pack ship id), one
    /// dated universe event (a public fact about ships: it travels with a
    /// published campaign, unlike the GM's record) at
    /// `u:<id>/design:<design.id>`. A later keep replaces it; `withdraw`
    /// (with `id`) ends it. Refused unless the design sums. A craft points
    /// at it by `construct.design` `{design: <id>}`.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "design_kept",
        edge = "one record event and one ship sum"
    )]
    KeepDesign {
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        design: Option<serde_json::Value>,
        /// The design to withdraw (with `withdraw`).
        #[serde(default)]
        #[ts(optional)]
        id: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        withdraw: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        /// The import or pack it comes from, for "Why?".
        #[serde(default)]
        #[ts(optional)]
        source: Option<String>,
        at_s: i64,
    },
    /// SD1: the campaign's ship designs in force at `at_s` (absent: all
    /// kept); with `history`, every one by date.
    #[op(
        light,
        reads,
        answers = "designs_listed",
        edge = "every design event, linear"
    )]
    Designs {
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        history: Option<bool>,
    },
    /// Lights (track LT, one light design): a light someone placed, one
    /// dated record event. It hangs off `parent` (a world, a generated
    /// feature, a construct, a site) as `<parent>/light:<id>`. `at` is
    /// `{lat_deg, lon_deg, up_m}` on a world's ground or `{x_m, y_m, z_m}` in
    /// the parent's own frame; `aim` `{az_deg, el_deg}`. `flux_lm` is the
    /// light given out (lumens), `beam_deg` the beam's half-angle (180 all
    /// round), `colour_k` its colour temperature (absent: white), `spread_m`
    /// how wide many lamps rolled into one spread (a city). A later call for
    /// the same light replaces it (`on` false switches it off); `withdraw`
    /// takes it away.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "light_set",
        edge = "one record event"
    )]
    SetLight {
        parent: String,
        id: String,
        #[serde(default)]
        #[ts(optional)]
        kind: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        flux_lm: f64,
        #[serde(default)]
        #[ts(optional)]
        beam_deg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        colour_k: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        spread_m: Option<f64>,
        #[ts(
            type = "{ lat_deg: number, lon_deg: number, up_m?: number } | { x_m: number, y_m: number, z_m: number }"
        )]
        at: serde_json::Value,
        #[serde(default)]
        #[ts(optional, type = "{ az_deg: number, el_deg: number }")]
        aim: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        on: Option<bool>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        audience: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        source: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        withdraw: Option<bool>,
        at_s: i64,
    },
    /// Lights: the placed lights standing at `at_s` (absent: latest), on or
    /// off, hung under `bounds` (absent: the whole universe), that
    /// `audience` (absent: the GM) was told of; with `history`, every one by
    /// date.
    #[op(
        light,
        reads,
        answers = "lights_listed",
        edge = "every placed light inside the bounds, linear in the record's lights"
    )]
    LightsIn {
        #[serde(default)]
        #[ts(optional)]
        bounds: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        history: Option<bool>,
    },
    /// Groundworks: dig out or fill in ground on `world`, one dated record
    /// event at `<world>/groundwork:<id>`. `shape` is a line of points
    /// `[lat_deg, lon_deg]` (one: a round spot), the half width that gets the
    /// whole change, the side it fades over, and either `by_m` (metres added,
    /// below 0 taken) or `to_m` (the level the ground is brought to, m on the
    /// world's datum: one, or one a point), with `only` to dig or to fill
    /// alone. The world's own ground is never changed: works are laid over
    /// it in the order made. `natural` (a name, or "") has players told it is
    /// a natural feature. `kind` says what it is in words ("mine pit",
    /// "spoil tip"). `made_for` is the address of the thing it was made for: an
    /// audience that does not know of that thing is not told of the work, and
    /// has the ground as it was. Left out, a work changed keeps the one it had;
    /// null clears it. A shape with `freeboard_m` is a dam: a wall that holds a
    /// lake back (`read_dams`). One with `ruts_m` is a vehicle's tracks: a pair
    /// of ruts that far apart, one each side of the line. A shape with `under`
    /// is a hollow under the ground, `high_m` from its floor (`to_m`) to its roof: a passage along
    /// a line, a round chamber at one point, or a shaft (`open` to the sky).
    /// It leaves the ground over it as it was, and a cave is all the hollows
    /// that overlap, natural or cut. A later call for the same id replaces it in its
    /// place in the order; `withdraw` takes it away.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "groundwork_set",
        edge = "one record event"
    )]
    SetGroundwork {
        world: String,
        id: String,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ line: [number, number][], half_width_m: number, side_m: number, change: { by_m: number } | { to_m: number[] }, only?: \"dig\" | \"fill\", freeboard_m?: number, spots?: boolean, sweeps?: { stone_m: number, out_m: number, bared_m: number }, under?: { high_m: number, open?: boolean }, ruts_m?: number }"
        )]
        shape: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        made_by: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        kind: Option<String>,
        #[serde(default, skip_serializing_if = "TextOrNull::left_out")]
        #[ts(optional, as = "Option<Option<String>>")]
        made_for: TextOrNull,
        #[serde(default)]
        #[ts(optional)]
        natural: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        source: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        withdraw: Option<bool>,
        at_s: i64,
    },
    /// Groundworks: what was dug out or filled in on `world` by `at_s`
    /// (absent: latest), in the order it is laid, as `audience` (absent: the
    /// GM) is told of it.
    #[op(
        light,
        reads,
        answers = "groundworks_listed",
        edge = "every groundwork on the world, linear in the record's groundworks"
    )]
    GroundworksOn {
        world: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
    },
    /// FT2: a civilisation's technology, one dated record event on an actor
    /// (or on the universe root, for the whole setting): a `level` on the
    /// setting's ladder, advances gained early (`gain`, "Develop it") or
    /// never taken up (`lose`). Plain data; nothing grows on its own.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "tech_set",
        edge = "one record event"
    )]
    SetTech {
        holder: String,
        #[serde(default)]
        #[ts(optional)]
        level: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        gain: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        lose: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        at_s: i64,
    },
    /// FT2: a civilisation's technology at `at_s` (absent: latest), with
    /// what it inherits from its parents and the setting: level, gained and
    /// lost advances (each with who said it, and when), and every advance it
    /// holds.
    #[op(
        trivial,
        reads,
        answers = "tech_read",
        edge = "one civilisation's ladder level with its parents' and the setting's, linear in their tech events"
    )]
    TechOf {
        holder: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// FT2: the availability reading of a design through a civilisation:
    /// `parts` are `{part, needs: {figure: value}}`. Per need: `can build`,
    /// `short` (levels short and the prototype's size) or `past known`, with
    /// `fictional` naming the law where a need passes a ceiling; overall the
    /// worst, the parts' size factors and the advances it leans on.
    #[op(
        light,
        reads,
        answers = "tech_availability",
        edge = "one design's parts against one civilisation's ladder, linear in parts x needs"
    )]
    TechReading {
        holder: String,
        #[ts(type = "unknown[]")]
        parts: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// YD1: judge one part (`sse.part/1`) against the setting's technology:
    /// every figure's source (geometry, worked out, stated), each stated
    /// figure against its cited marks (Real, Plausible, Fictional), the
    /// balance checks on its own quantities, its year against the eras and
    /// its volume and area against its shape. Nothing is refused.
    #[op(
        light,
        reads,
        answers = "part_checked",
        edge = "one part: its figures against their marks and a handful of balance blocks"
    )]
    CheckPart {
        #[ts(type = "unknown")]
        part: serde_json::Value,
        /// The year to read it at (else the part's own).
        #[serde(default)]
        #[ts(optional)]
        year: Option<i64>,
    },
    /// YD1: judge a whole set (a pack's parts and designs): every part as
    /// `check_part`, each design summed with the set's parts on the stack in
    /// force, verdict counts, the Fictional physics badge, and format
    /// problems (names outside the maker's segment, caps).
    #[op(
        medium,
        reads,
        answers = "set_checked",
        edge = "linear in the set's parts and designs (at most 5,000 and 500)"
    )]
    CheckSet {
        #[ts(type = "unknown")]
        pack: serde_json::Value,
    },
    /// What one audience may be sent of the record at `at_s` (record design
    /// 8A): per subject, the notes it may see (already arrived) and the kept
    /// values its view shows, at that view's precision. No event ids, no
    /// causes; note ids (`n1`, `n2`, ...) mean something only in this stream.
    /// Built on the GM machine; send each seat its own.
    #[op(
        light,
        reads,
        answers = "disclosed",
        edge = "one scene for the audience plus the record's notes"
    )]
    Disclosures { audience: String, at_s: i64 },
    /// Step the stack's trigger rules (J4, `provides.other.triggers`) to a time boundary:
    /// fire what is due, pass each firing's effects through the gate under its
    /// approval policy, and run further passes for what they set off (up to
    /// the pass limit, then the chain is reported). Boundaries run forwards.
    /// GM machine only: never run on a seat.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system flights known record session",
        answers = "rules_stepped",
        edge = "one fold per pass, conditions linear in watched subjects (pairs: subjects x observers)"
    )]
    RulesStep { at_s: i64 },
    /// Proposals waiting for the GM (`ask` and `ask_if` effects).
    #[op(trivial, reads, needs = "gm", answers = "rules_pending")]
    RulesPending,
    /// The GM answers a proposal; yes applies its effects at `at_s` (default:
    /// the proposal's time).
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system flights known record session",
        answers = "rules_decided",
        edge = "one fold and the proposal's effects"
    )]
    RulesDecide {
        proposal: String,
        approve: bool,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Change a rule's approval policy without editing its pack:
    /// `{"policy":"auto"}`, `{"policy":"ask"}` or `{"policy":"ask_if","condition":{..}}`.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "record session",
        answers = "rules_policy_set",
        edge = "one record event"
    )]
    RulesPolicy {
        rule: String,
        #[ts(type = "unknown")]
        approval: serde_json::Value,
        at_s: i64,
    },
    /// The loaded rules with their effective policies, and the record's
    /// `rules.*` trail (GM only).
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "rules_listed",
        edge = "linear in the record events"
    )]
    Rules,
    /// Bodies at or under `system` placed on their orbits at each time
    /// (universe seconds, at most 64): position relative to the host in
    /// metres, longitude in degrees, period. Reads the universe's facts, or
    /// `bodies` (`[{address, facts}]`) when given. A body with no dated phase
    /// takes a keyed draw (`phase_source: resolved`); one missing anything
    /// else comes back unplaced with `missing` named, never guessed. With
    /// `audience` (absent: the GM), only the bodies whose orbits its scene of
    /// the system shows at the first time, and nothing said of the rest.
    #[op(
        light,
        reads,
        answers = "orbits_placed",
        edge = "linear in bodies x times (at most 64 times); 16 Newton steps each"
    )]
    OrbitsAt {
        system: String,
        at_s: Vec<i64>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        bodies: Option<Vec<serde_json::Value>>,
        /// Bodies to place among those on record, for this reading only (a comet
        /// of `comets_near`): as `bodies`. One on record stands as recorded.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        also: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
    },
    /// RK9: a ship's power books (the four-bus ledger, `sse-nav` power):
    /// what its sources make at `flux_w_m2` (default 1361, the Earth's) and
    /// `at_s` (default 0), what its loads and engines take, heat by the
    /// temperature it leaves at, what came from nowhere with why, and one
    /// balance shaped like `tech_reading`'s. Fitted engines set `accel_g`
    /// and `exhaust_km_s`. `ship` is a template id or a ship in full.
    #[op(
        trivial,
        reads,
        answers = "ship_power_is",
        edge = "linear in the ship's parts"
    )]
    ShipPower {
        #[ts(type = "unknown")]
        ship: crate::nav::ShipArg,
        #[serde(default)]
        #[ts(optional)]
        flux_w_m2: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// The radiator panels (base-ships `ship_design.radiator`:
        /// `{emissivity, two_sided}`). Given, the answer's `radiators` sizes
        /// each temperature's panels through `sse.ship.radiator_area`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        radiator: Option<serde_json::Value>,
    },
    /// MS2: a fleet filled in orbit. For each of `fleets` (ships alike): what
    /// one must take on before it leaves, worked back from its landing. With
    /// `stores`, the tanker flights that keep the tanks in orbit from ever
    /// running dry, what boils away, and more stores when these would run
    /// over. Days count from the plan's own first day. Nothing is recorded.
    #[op(
        light,
        reads,
        answers = "fleet_planned",
        edge = "one small run of blocks per tanker flight"
    )]
    FleetPlan {
        /// The ships, by kind: weights in tonnes, pushes and exhaust in km/s.
        #[ts(type = "unknown[]")]
        fleets: Vec<sse_nav::fleet::Fleet>,
        /// The tanks in orbit and their tankers; absent, ships are filled where they stand.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        stores: Option<sse_nav::fleet::Stores>,
        /// MS4: also answer `days`: every tanker flight and every ship's
        /// filling with its store and day, and what each store lost.
        #[serde(default)]
        #[ts(optional)]
        days: Option<bool>,
    },
    /// SS1: the one set of ship sums. Give `ship` (a stock id or a record)
    /// or `build` (a builder recipe, `sse.build/1`, summed from the parts
    /// palette in force; `year` picks the truss alloy, default 2026). The
    /// answer is the ship `record` every flight reads, its `needs` (drive at
    /// full tanks, tanks, crew and cargo room, waste heat, radiators,
    /// shield over `shell_m2` or the build's crew rooms), a build's
    /// `totals`, and with `legs` the propellant for them (`refuel`,
    /// `reserve`: default the ship's). Every figure is its block's.
    #[op(
        trivial,
        reads,
        answers = "ship_sums_are",
        edge = "linear in the build's parts"
    )]
    ShipSums {
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        ship: Option<crate::nav::ShipArg>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        build: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        year: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        shell_m2: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        waste_per_jet: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "{ dv_m_s: number, cargo_t?: number }[]")]
        legs: Option<Vec<sse_nav::sums::Leg>>,
        #[serde(default)]
        #[ts(optional)]
        refuel: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        reserve: Option<f64>,
        /// One engine's thrust, N: with `legs`, the answer gives each
        /// engine's thrust-to-weight at the start of the first leg.
        #[serde(default)]
        #[ts(optional)]
        engine_n: Option<f64>,
        /// SD1: a design the campaign keeps, by id (in place of `ship` or
        /// `build`), as in force at `at_s` (absent: now kept).
        #[serde(default)]
        #[ts(optional)]
        design: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// What the craft has aboard now: crew, cargo, propellant.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ crew?: number, cargo_t?: number, propellant_t?: number, fuel_shares?: Record<string, number> }"
        )]
        aboard: Option<sse_nav::design::Aboard>,
        /// YD19: named states given beside a `build` that is not kept yet,
        /// each summed as a design's are.
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        states: Option<Vec<sse_nav::states::State>>,
        /// YD19: the state it is in: the sums are of the build as it stands
        /// there, with what it let go gone.
        #[serde(default)]
        #[ts(optional)]
        state: Option<String>,
    },
    /// HL1: one craft towing another, or a lump of stated mass, on a line in
    /// empty space: the snatch as slack is taken up, the pull while she
    /// burns, and what she tows coming on after her once she stops, until it
    /// meets her, the line parts or `run_s` is out.
    #[op(
        light,
        reads,
        answers = "line_tows",
        edge = "a string of weights between two craft stepped through run_s"
    )]
    TowLine {
        /// The one that pulls, a kept or a pack's design, and the state she is in.
        design: String,
        #[serde(default)]
        #[ts(optional)]
        state: Option<String>,
        /// What she has aboard now.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ crew?: number, cargo_t?: number, propellant_t?: number, fuel_shares?: Record<string, number> }"
        )]
        aboard: Option<sse_nav::design::Aboard>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// What is towed: a design as it stands, or a mass.
        #[ts(
            type = "{ design?: string, state?: string, aboard?: { crew?: number, cargo_t?: number, propellant_t?: number }, mass_t?: number }"
        )]
        load: TowLoad,
        /// The line; what is on its end is `load`'s.
        #[ts(
            type = "{ length_m: number, radius_m: number, density_kg_m3: number, strength_j_kg: number, end_mass_kg: number, end_radius_m?: number }"
        )]
        line: sse_nav::hang::Line,
        /// Share of her engines' most, 0 to 1; absent, all of it.
        #[serde(default)]
        #[ts(optional)]
        throttle: Option<f64>,
        burn_s: f64,
        /// Line lying loose between them at the start, m.
        #[serde(default)]
        #[ts(optional)]
        slack_m: Option<f64>,
        /// How far off her line of flight what she tows starts, m.
        #[serde(default)]
        #[ts(optional)]
        aside_m: Option<f64>,
        /// How hard what she tows holds itself back once she stops, N.
        #[serde(default)]
        #[ts(optional)]
        brakes_n: Option<f64>,
        /// How near the line's two ends may come before the craft touch, m.
        #[serde(default)]
        #[ts(optional)]
        meet_m: Option<f64>,
        run_s: f64,
    },
    /// DV1: a dive from a craft's parking orbit to a level in a world's air, a stop there, and the climb back:
    /// whether it can, in words, with the fuel and time each way, how its hull stands the pressure and the
    /// warmth, and what it gains by filling up. Any craft, any world with air. Too deep is told, never refused.
    #[op(
        heavy,
        reads,
        answers = "dive_planned",
        edge = "the world's own conditions, one way down and up to three climbs (a second native)"
    )]
    PlanDive {
        /// The world: its address, or a weather fixture's name.
        world: String,
        #[serde(default)]
        #[ts(optional)]
        lat: Option<f64>,
        /// How deep: the pressure of the level. Absent: where `station` floats, or where `ship` is in the air.
        #[serde(default)]
        #[ts(optional)]
        bar: Option<f64>,
        /// The station it goes to, by address: its level, and where over the world it is as the craft gets there.
        #[serde(default)]
        #[ts(optional)]
        station: Option<String>,
        /// The craft's own address: it leaves and comes back to the orbit it goes round in, and in the air already
        /// (or docked to something there) only the climb is planned.
        #[serde(default)]
        #[ts(optional)]
        ship: Option<String>,
        /// It comes from a parking orbit it is not in yet, on a journey planned ahead: where the record has it is not asked.
        #[serde(default)]
        #[ts(optional)]
        ahead: Option<bool>,
        /// Over what longitude it is to get to its level (default 0).
        #[serde(default)]
        #[ts(optional)]
        lon: Option<f64>,
        /// When it starts down, or up (default `at_s`).
        #[serde(default)]
        #[ts(optional, type = "number")]
        start_s: Option<i64>,
        /// The craft, as `plan_descent`'s `lander` gives one.
        #[ts(type = "{ design: string } | { build: unknown, year?: number } | unknown")]
        craft: serde_json::Value,
        /// What it has aboard in its parking orbit, t (default full).
        #[serde(default)]
        #[ts(optional)]
        aboard_t: Option<f64>,
        /// It hangs on a station there, its engines at rest; else they hold it up.
        #[serde(default)]
        #[ts(optional)]
        docked: Option<bool>,
        /// The most propellant it can take on there, t (default none).
        #[serde(default)]
        #[ts(optional)]
        takes_t: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        stays_s: Option<f64>,
        /// The parking orbit, in the world's radii from its middle (default the one `ship` is in, else the planner's).
        #[serde(default)]
        #[ts(optional)]
        parking_radii: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        /// Tell where its hull really gives way too: the GM's alone, refused to any other seat. Without it only its makers' rating is told.
        #[serde(default)]
        #[ts(optional)]
        true_limit: Option<bool>,
    },
    /// HL1: a ship held low over a world on her engines, leaning the way she
    /// flies, with a line let down into its air: the speed her lean goes
    /// with, how the line lies and how hard it pulls, what stirs the air
    /// there, and with `run_s` that many seconds of
    /// how they shake (moments of rock, jolt and pull, and the line's shapes).
    #[op(
        light,
        reads,
        answers = "line_hangs",
        edge = "a string of weights stepped through run_s; without it a few blocks"
    )]
    HangLine {
        /// The world whose air it is let down into: its address, or a weather fixture's name.
        world: String,
        #[serde(default)]
        #[ts(optional)]
        lat: Option<f64>,
        /// How high its star stands; absent, as at noon in mid year.
        #[serde(default)]
        #[ts(optional)]
        sun_height_deg: Option<f64>,
        /// The pressure the line's end hangs at; absent, the middle of the world's deepest living layer.
        #[serde(default)]
        #[ts(optional)]
        end_bar: Option<f64>,
        /// The ship, a kept or a pack's design, and the state she is in.
        design: String,
        #[serde(default)]
        #[ts(optional)]
        state: Option<String>,
        /// What she has aboard now.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ crew?: number, cargo_t?: number, propellant_t?: number, fuel_shares?: Record<string, number> }"
        )]
        aboard: Option<sse_nav::design::Aboard>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// Her length and width, and where the line is made fast: ahead of her centre of mass, and out from it.
        #[ts(type = "{ length_m: number, width_m: number, fast_at_m?: [number, number] }")]
        hull: sse_nav::hang::HullShape,
        #[ts(
            type = "{ length_m: number, radius_m: number, density_kg_m3: number, strength_j_kg: number, end_mass_kg: number, end_radius_m?: number }"
        )]
        line: sse_nav::hang::Line,
        /// How far she leans from upright, the way she flies.
        lean_deg: f64,
        #[serde(default)]
        #[ts(optional)]
        run_s: Option<f64>,
        /// Which of many equally likely runs.
        #[serde(default)]
        #[ts(optional)]
        draw: Option<u32>,
    },
    /// SS2: the one set of station sums. Ask once with the record's figures
    /// for what a shape is sized from (`volume_m3`, `spin_min_radius_m`,
    /// `power_w`, `solar_m2`, `radiator_m2`, `mass_kg`), then again with the
    /// `frame` the shape drew (`{spin_radius_m?, height_m?, pyramid?,
    /// reach_m, size_m}`) for its `spin`, `strength` (a megastructure when
    /// present), `escape_m_s` and `docks`. Every figure is its block's.
    #[op(trivial, reads, answers = "station_sums_are", edge = "a few blocks")]
    StationSums {
        population: f64,
        #[serde(default)]
        #[ts(optional)]
        living: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        gravity_g: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        power_w: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        mass_kg: Option<f64>,
        /// A port (shipyard, dock, refined fuel): the rules' bonus berths.
        #[serde(default)]
        #[ts(optional)]
        port: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        berths: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        flux_w_m2: Option<f64>,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ spin_radius_m?: number, height_m?: number, pyramid?: boolean, reach_m: number, size_m: number }"
        )]
        frame: Option<sse_nav::station::Frame>,
    },
    /// MG1: the megastructures of a system, worked out: each one's parts in
    /// metres where they stand, its figures, what it needs to hold together,
    /// what stands in its way and what it does to its world's warmth. With
    /// `try_at` and `try_form` one that is not built yet is worked out too,
    /// and nothing is kept.
    /// An `audience` (absent: the GM) is given what it has been told of,
    /// and tries nothing.
    #[op(
        light,
        reads,
        answers = "built_forms_are",
        edge = "a few blocks per structure"
    )]
    BuiltForms {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// The star or world to try one at.
        #[serde(default)]
        #[ts(optional)]
        try_at: Option<String>,
        /// The one to try: its kind and the figures set.
        #[serde(default)]
        #[ts(optional, type = "{ type: string, settings?: Record<string, number> }")]
        try_form: Option<sse_nav::forms::Form>,
        /// The structure standing there that the one tried takes the place of.
        #[serde(default)]
        #[ts(optional)]
        instead_of: Option<String>,
    },
    /// MG16: the ground people live on, on a structure that has any: a
    /// ringworld's floor, the strip round a spun Dyson sphere, the top of a
    /// Birch planet. For one that stands (`address`) or one tried (`try_at`
    /// with `try_form`), it gives how it lies, each belt's climate, what
    /// grows where, how many people its farms feed, and a map of one stretch
    /// of it, which is repeated all the way round.
    /// An `audience` (absent: the GM) is given what it has been told of,
    /// and tries nothing.
    #[op(
        light,
        reads,
        answers = "built_ground_is",
        edge = "a map of 131,072 cells laid out"
    )]
    BuiltGround {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// The structure whose ground is wanted.
        #[serde(default)]
        #[ts(optional)]
        address: Option<String>,
        /// The star to try one at.
        #[serde(default)]
        #[ts(optional)]
        try_at: Option<String>,
        /// The one to try: its kind and the figures set.
        #[serde(default)]
        #[ts(optional, type = "{ type: string, settings?: Record<string, number> }")]
        try_form: Option<sse_nav::forms::Form>,
    },
    /// MG1: the mirror or the sunshade that makes a world a chosen warmth,
    /// sized by asking the world's own climate. Where none can, it says why.
    /// Nothing is built: `create` with the form it gives builds it.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "warmed_to",
        edge = "a hundred reads of one world's temperature"
    )]
    WarmTo {
        world: String,
        /// The mean surface temperature wanted, K.
        t_k: f64,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        /// A mirror or shade already there that this one takes the place of.
        #[serde(default)]
        #[ts(optional)]
        instead_of: Option<String>,
        /// Figures to keep as set (its distance, what it reflects).
        #[serde(default)]
        #[ts(optional, type = "{ type: string, settings?: Record<string, number> }")]
        form: Option<sse_nav::forms::Form>,
    },
    /// SD5: settings blocks by key as the packs in force have them (a pack's
    /// `provides.other.<key>`): the topmost loaded pack's, else the built-in
    /// one, so a campaign's pack reaches the screens. A key no pack carries is
    /// left out of the answer. With `every` each key answers with a list
    /// instead, the built-in block and then each pack's, bottom first, for
    /// what packs add to rather than replace (a tech ladder's advances).
    #[op(
        trivial,
        reads,
        answers = "settings_are",
        edge = "copies the named blocks out of the loaded packs"
    )]
    SettingsInForce {
        keys: Vec<String>,
        #[serde(default)]
        #[ts(optional)]
        every: Option<bool>,
    },
    /// BM1: what a base on the ground needs of its people and its spot: the
    /// wall that holds its air, soil over the roof against radiation, power
    /// (sun or a reactor, and why), panels, night store, radiators and the
    /// wind's push. Ask once with the spot's figures, then again with
    /// `shell_m2`, the walls the layout drew, for the heat they lose. Give the
    /// `world` and what is not said of the spot is read from it; what is still
    /// not known is left out, and so is what needs it.
    #[op(
        trivial,
        reads,
        answers = "base_sums_are",
        edge = "a few blocks; with a world, one world's conditions and its system's field read"
    )]
    BaseSums {
        population: f64,
        /// The world it stands on: its air, warmth, sunlight, day and radiation
        /// in the open are read from it wherever they are not given below.
        #[serde(default)]
        #[ts(optional)]
        world: Option<String>,
        /// A row of the rules' `people`; default the first.
        #[serde(default)]
        #[ts(optional)]
        people: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        pressure_pa: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        temperature_k: Option<f64>,
        /// Radiation in the open, Sv a second.
        #[serde(default)]
        #[ts(optional)]
        dose_sv_s: Option<f64>,
        /// Starlight at the top of the air, W/m2.
        #[serde(default)]
        #[ts(optional)]
        insolation_w_m2: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        latitude_deg: Option<f64>,
        /// The day under the star; left out where one face keeps to it.
        #[serde(default)]
        #[ts(optional)]
        solar_day_s: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        gust_m_s: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        air_molar_mass_kg_mol: Option<f64>,
        /// The outer walls the layout drew, m2.
        #[serde(default)]
        #[ts(optional)]
        shell_m2: Option<f64>,
        /// How many there are of each room or thing beside it that draws power
        /// of its own (the rules' `loads`), by id.
        #[serde(default)]
        #[ts(optional, as = "Option<std::collections::BTreeMap<String, f64>>")]
        loads: std::collections::BTreeMap<String, f64>,
        /// What it is to run on: "solar", "fission", "fusion", or solar and
        /// one of the others. Left out, what suits the spot.
        #[serde(default)]
        #[ts(optional, as = "Option<Vec<String>>")]
        power: Vec<String>,
        /// How many ships it can fill from its own tanks.
        #[serde(default)]
        #[ts(optional)]
        ships_fuelled: Option<f64>,
        /// Which of the rules' `stores.wares` its people work at, by id: what
        /// a gas field, a refinery or a mine keeps till a ship takes it.
        #[serde(default)]
        #[ts(optional, as = "Option<Vec<String>>")]
        wares: Vec<String>,
        /// It floats in the world's air (BM4) at this pressure, bar; 0 asks for
        /// the level as warm as its people keep it. The air there stands in
        /// for the ground's, and the answer's `aloft` says what it is.
        #[serde(default)]
        #[ts(optional)]
        aloft_bar: Option<f64>,
        /// What its envelope is filled with, one of the rules' `float.fills`;
        /// left out, the first that lifts enough.
        #[serde(default)]
        #[ts(optional)]
        fill: Option<String>,
        /// Something already made that hangs under the envelope (DV2), t: a
        /// station or a ship given one; with no people asked for, that alone.
        #[serde(default)]
        #[ts(optional)]
        hangs_t: Option<f64>,
        /// What craft may weigh, docked to it at once, t: its envelope holds
        /// them up as well.
        #[serde(default)]
        #[ts(optional)]
        docks_t: Option<f64>,
        /// What its dishes are for (BM7), ids of the rules' `radio.links`: who
        /// it talks to and what it listens for. The answer's `links` say how
        /// many dishes each takes and how wide; one whose distance is a share
        /// of the world's own from its star needs the `world`.
        #[serde(default)]
        #[ts(optional, as = "Option<Vec<String>>")]
        links: Vec<String>,
    },
    /// V8 flight log: write one entry of a construct's log on the record,
    /// written at `at_s` (the campaign clock). Give one of `piece` (sse-nav
    /// `Piece`: `{from_s, to_s?, state, mark, src?, why?}`), `event`
    /// (`LogEvent`: `{at_s, kind, mark, ...}`), `name` and `about`, or
    /// `withdraw` (an earlier entry's id). A `split` event starts each new
    /// construct's log in the state its parent was in then; a `join` docks
    /// the construct it names to this one.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "flights record",
        answers = "flight_logged",
        edge = "one record event, and one for each construct a split or join touches",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    LogFlight {
        construct: String,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(dates = "at_s from_s to_s")]
        piece: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        #[arg(dates = "at_s from_s to_s")]
        event: Option<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        about: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        withdraw: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        at_s: i64,
    },
    /// V8 flight log: a construct's log as written by `at_s` (absent: all of
    /// it), and with `where_at` and a system (a NAV `fixture`, an inline
    /// `nav` system or an adopted universe `system`), where the craft was
    /// then.
    #[op(
        light,
        reads,
        answers = "flight_log_is",
        edge = "linear in the record events; with where_at, one Kepler or Lambert solve",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    FlightLog {
        construct: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        where_at: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV1: a planned flight-log piece (a course whose `course` is a voyage
    /// leg: `from`, `to`, `course`, `wait_days`) solved into the pieces that
    /// place the ship at any second of it: the wait in the planner's parking
    /// orbit, then a coast with its own elements, a torch flight or a
    /// spiral, each ending on the world it meets (checked in metres). Writes
    /// nothing: the screens write the pieces with `log_flight`, so the plan's
    /// numbers are kept and never solved again. With a NAV `fixture`, an
    /// inline `nav` system or a universe `system`; `accel_g` is the ship's
    /// own thrust for a torch flight (absent: the least that crosses in time).
    #[op(
        light,
        reads,
        answers = "flight_solved",
        edge = "one Lambert solve per planned leg",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    SolveFlight {
        #[ts(type = "unknown")]
        #[arg(dates = "at_s from_s to_s")]
        piece: serde_json::Value,
        #[serde(default)]
        #[ts(optional)]
        accel_g: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV3: a construct's track for drawing, read at `at_s` (the date the
    /// screen shows): each travelling piece as points, in ink behind the date
    /// and pencil ahead, stretches with words only as "not recorded" joins,
    /// marks (burns, flybys, turnover, stops) with their places, and ticks at
    /// even steps of time. By default the voyage under way (or the last) and
    /// the one before, with the plan ahead; `from_s` and `to_s`, or `all`,
    /// widen it. The construct's log on the record, or one held with
    /// `hold_flights`. Writes nothing.
    #[op(
        light,
        reads,
        answers = "flight_track_is",
        edge = "the log assembled and solved once, then points closed-form",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    FlightTrack {
        construct: String,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        from_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        to_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        all: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        points: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV14: can this ship fly this itinerary? The same planner the flight
    /// computer flies and the same checks a ship at a world gets, stop by
    /// stop from `from` with the tanks carried on: `{can: yes|cost|no,
    /// words, stops: [{to, name, aim, can, words, days?, refuels?,
    /// propellant_left_t?, dv_left_m_s?, checks}], fails: [{stop, what,
    /// words, would_pass}] worst first, missing: [words], dv_full_m_s}`.
    /// `stops` are `{to, aim: hold|dock|land|fly_past}`; `cargo_t` replaces
    /// the cargo aboard. The builder's "What can it do?" and the place
    /// picker ask this and nothing else. Read only.
    #[op(
        medium,
        reads,
        answers = "fly_verdict",
        edge = "one in-system voyage search per stop, and the world checks where it lands",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    CanFly {
        #[ts(type = "unknown")]
        ship: crate::nav::ShipArg,
        from: String,
        #[ts(type = "Array<{ to: string, aim?: \"hold\" | \"dock\" | \"land\" | \"fly_past\" }>")]
        stops: Vec<sse_nav::canfly::Stop>,
        #[serde(default)]
        #[ts(optional)]
        cargo_t: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        depart_s: Option<f64>,
        /// The longest each stop may wait for its window, days (default: the
        /// pack's in-system window). A shorter wait is a narrower, quicker search.
        #[serde(default)]
        #[ts(optional)]
        window_days: Option<f64>,
        /// Judge each stop as one leg straight there, with no refuelling
        /// stops between (as `fly` commits them); a much smaller search.
        #[serde(default)]
        #[ts(optional)]
        direct: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
    },
    /// TV20: the places of one world a ship might go to (the place picker's
    /// list and map draw from this alone): `{body, name, from, places: [{kind:
    /// low_orbit|sync_orbit|high_orbit|l_point|construct|site|ground|dive|point,
    /// name, target {body, r_m?, l_point?, id?}, default_aim, figures,
    /// verdict {can: yes|cost|no, words, way_out}, notes}]}`. Every kind is
    /// listed, reachable or not, with the reason. `known` lists the
    /// constructs and sites the asking seat knows of there (`{kind:
    /// construct|site, id, name, r_m?}`). Read only.
    #[op(
        medium,
        reads,
        answers = "places_found",
        edge = "up to four in-system voyage searches (hold, dock, land, pass) and the world checks",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    PlacesFor {
        #[ts(type = "unknown")]
        ship: crate::nav::ShipArg,
        from: String,
        body: String,
        #[serde(default)]
        #[ts(
            optional,
            type = "Array<{ kind: \"construct\" | \"site\", id: string, name: string, r_m?: number }>"
        )]
        known: Option<Vec<sse_nav::places::Known>>,
        #[serde(default)]
        #[ts(optional)]
        cargo_t: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        depart_s: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        /// The course list's dials and window (as `plan_route`), so each
        /// place is worded from the course the list recommends.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ push_g?: number; fuel_share?: number; risk?: \"safe\" | \"some\" | \"any\"; by_s?: number }"
        )]
        dials: Option<sse_nav::computer::Dials>,
        #[serde(default)]
        #[ts(optional)]
        window_days: Option<f64>,
    },
    /// TV10: planned legs (flight-log pieces whose course is a voyage leg,
    /// as `plan_voyage` gives them) solved and written to the construct's
    /// log in one go, tagged with one flight id, with depart and arrive
    /// stops. The planned pieces and events already ahead of the ship from
    /// the first leg's start are withdrawn first (a new plan replaces the
    /// old). `accel_g` is the ship's thrust for torch legs. With a NAV
    /// `fixture`, an inline `nav` system or a universe `system`.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "flights system record",
        answers = "flight_committed",
        edge = "one solve per leg, then one record event per piece",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    CommitFlight {
        construct: String,
        #[ts(type = "unknown[]")]
        #[arg(dates = "at_s from_s to_s")]
        legs: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        accel_g: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// RO1 (ship roles design 4.2): fly a construct through `stops` in
    /// one step. Each leg is planned as `plan_route` plans it (the drive's
    /// course from the planner's candidates), the whole itinerary is judged
    /// by `can_fly`, and the legs are written by the same code as
    /// `commit_flight`, back to back: a stop's hold is its `hold_days`
    /// stretched by the ship's slack (1 less `ship.discipline`, from the
    /// ship, else its `ship.owner`, else 0.5) times a keyed draw on the
    /// universe seed, the ship's address and its stop count. Only stopped
    /// time stretches. A stop with `do: "refuel"` (RF3) fills the tanks (to
    /// `amount_t` tonnes, else full) and makes up the stores aboard from what
    /// the world there holds and the ship has the gear to use, over the
    /// pack's refuelling days; the world's own amounts go down by what was
    /// used. Where it cannot, that is a no (`refuel_if_can`: it goes on
    /// without). A no from `can_fly`, or a leg longer than
    /// `max_leg_days`, flies nothing and says why. The answer is
    /// `commit_flight`'s flight, the verdict and each stop's hold.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "flights system record",
        answers = "flown",
        edge = "one route plan and one can_fly search per stop, then commit_flight's solves and events"
    )]
    Fly {
        construct: String,
        /// A ship template id or a ship record, as `can_fly` takes it (the
        /// GM's own numbers). Absent: the construct's own ship, from its
        /// `construct.design` (summed as `ship_sums` sums it) or its
        /// `construct.nav_ship` template.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        ship: Option<crate::nav::ShipArg>,
        /// Where it starts (a body address or name).
        from: String,
        /// The stops in order: `{to, aim?, hold_days?}` (aim hold, dock, land or fly_past; a fly-past never holds).
        #[ts(
            type = "Array<{ to: string, aim?: \"hold\" | \"dock\" | \"land\" | \"fly_past\", hold_days?: number }>"
        )]
        stops: Vec<serde_json::Value>,
        /// `fastest`, `balanced` (the default) or `thrifty`: the planner's course for each leg.
        #[serde(default)]
        #[ts(optional)]
        drive: Option<String>,
        /// The longest leg it takes, waiting included, days.
        #[serde(default)]
        #[ts(optional)]
        max_leg_days: Option<f64>,
        /// When it is free to leave the first place (universe seconds).
        depart_s: i64,
        /// The thrust for torch legs, g (as `commit_flight`).
        #[serde(default)]
        #[ts(optional)]
        accel_g: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV10: change a construct's flight at `when_s` (design section 10):
    /// `cancel` drops the plan ahead and keeps the path it is on (in orbit,
    /// on the ground or docked it simply stays; on its way it drifts on the
    /// conic it was on), replying what that does and its risk; `put_back`
    /// (GM) withdraws the flight under way as if it had not flown; `move`
    /// (GM) puts it at once in the state `to` gives (an orbit, landed or
    /// docked piece state). Each writes a dated line saying so. Delay and a
    /// new course are a cancel and a new `commit_flight`.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "flights system record",
        answers = "flight_changed",
        edge = "the log solved once, then a few record events",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    ChangeFlight {
        construct: String,
        change: String,
        when_s: i64,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        to: Option<serde_json::Value>,
        /// Say what the change would do (for cancel: `does` and `risk`) and write nothing.
        #[serde(default)]
        #[ts(optional)]
        dry_run: Option<bool>,
        /// The ship as held when the flight began (a NAV ship or template, as `flight_figures` takes): a cancel under
        /// way keeps what its burns have used, by the rocket law at its exhaust speed, and `tanks` in the reply says
        /// what is left. Without it the split is even by change of speed, and a tank the record never set is left alone.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        ship: Option<crate::nav::ShipArg>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV6: the Flight HUD's figures for a construct at `at_s` (ship flight
    /// design section 9.1), from its log on the record and `ship` (a NAV ship
    /// or template, as held when the voyage under way began): `{figures:
    /// [{id, label, value, unit, words, why}], target?, light?, voyage?,
    /// notes}`. Figures: `dv_tanks`, `dv_needed`, `next_burn`, `speed_target`,
    /// `range_target`, `braking` (with `committed`), `g_now`, `g_peak`; each
    /// `why` names the block that made it (`sse.flight.*`, `sse.ship.stage_dv`)
    /// and its inputs. `light` is the delay to `light_to`, or to the log's
    /// first place (the construct's home) when absent. Writes nothing.
    #[op(
        light,
        reads,
        answers = "flight_figures_are",
        edge = "the construct's log solved once (cached), its voyage's marks, and a few block runs",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    FlightFigures {
        construct: String,
        at_s: i64,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        ship: Option<crate::nav::ShipArg>,
        #[serde(default)]
        #[ts(optional)]
        light_to: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV2: where a construct is in its flights at `at_s`, read from its
    /// flight log on the record (the one record of where a ship is; the
    /// screens' `party.at` reads this): `{stage, at?, with?, kind, r_m?,
    /// v_m_s?, words, mark, arrive_s?, departs_s?, next_mark?}`. `stage` is
    /// parked, landed, docked, mounted, coasting, burning, before_capture,
    /// between_stars, gone, or before (its log has not begun); `at` is the
    /// place's address while parked, landed, docked or mounted; `cancel`
    /// `{does, risk}` says what cancelling would do at that second. With a NAV
    /// `fixture`, an inline `nav` system or a universe `system`. Writes nothing.
    #[op(
        light,
        reads,
        answers = "flight_now_is",
        edge = "the construct's log solved once (cached), then one closed-form read",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    FlightNow {
        construct: String,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
    },
    /// TV3: every ship in a system at `at_s` (ship flight design section 7):
    /// each construct with a flight log on the record, and each log held
    /// with `hold_flights`, placed by one closed-form read of its log. A read
    /// only: nothing about a ship depends on whether it was asked for. With
    /// `audience` (absent: the GM), players get the constructs their scene
    /// of the system shows, and held logs marked public. `follow` names a
    /// craft of the held logs to be listed by itself where it is, with its
    /// place beside its world, and not counted among those gathered there.
    #[op(
        light,
        reads,
        answers = "ships_are",
        edge = "one closed-form read per logged ship; held logs solved once per system",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    ShipsAt {
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        follow: Option<String>,
    },
    /// TV3: hold flight logs for drawing, beside the record (a pack's
    /// recorded flights, such as Sol today's): kept in the open universe's
    /// memory under `source`, never in the record, read by `ships_at` and
    /// `flight_track`. The same source again replaces its logs; an empty
    /// list lets them go. `public` (default true): every audience may see
    /// them, as published history. With `system`, the logs are read only in
    /// that system (a pack's logs name its own copy of the Solar System's
    /// worlds); absent, in any.
    #[op(
        light,
        writes,
        door = "local",
        needs = "seat",
        touches = "flights",
        answers = "flights_held",
        edge = "parses the logs; solved on the first read in each system"
    )]
    HoldFlights {
        source: String,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[ts(type = "unknown[]")]
        logs: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        public: Option<bool>,
        /// What the logs' dates count from: `"origin"` (default, universe
        /// seconds) or `"present"` (seconds from the universe's present, as
        /// a pack's `dates.count_from` declares; Sol today's do).
        #[serde(default)]
        #[ts(optional)]
        count_from: Option<String>,
    },
    /// ST1: whether the orbits at or under `system` last (Hill spacing,
    /// angular momentum deficit, moon limits, Kozai-Lidov swings, binary
    /// limits), each check a formula block shown with its numbers. Reads the
    /// universe's facts at `at_s` (absent: all of them), or `bodies`
    /// (`[{address, facts}]`); `add` (same shape) is laid over them, and
    /// then only the checks that concern the added bodies come back (the
    /// card's verdict on add).
    #[op(
        light,
        reads,
        answers = "orbit_stability_is",
        edge = "linear in bodies, plus the outer bodies of each (Kozai); 16 Newton steps per neighbour pair"
    )]
    OrbitStability {
        system: String,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        bodies: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        add: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Set the campaign's now (`campaign.now` on the universe root, a
    /// `time.campaign_now` event). It moves forwards or back. Moving it
    /// forwards runs every program due by the new now (RO2: a `wake_s` at
    /// or before it), in order of time then address, each at its own wake
    /// second; a tick may wake again inside the span and is taken in turn.
    /// At most the stack's tick budget per move; `left` says what remains.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "clock record flights",
        answers = "campaign_now_is",
        edge = "one universe event, then one tick per due program (each a fly's plans and solves), at most the tick budget"
    )]
    SetCampaignNow { at_s: i64 },
    /// The campaign's now (absent if never set).
    #[op(
        trivial,
        reads,
        answers = "campaign_now_is",
        edge = "a scan of the universe events"
    )]
    CampaignNow,
    /// The calendar the screens show: the campaign's own shown calendar
    /// (`set_calendars`), else the top pack's (`provides.other.calendar`),
    /// checked at load. With the campaign's whole list when it has one.
    #[op(
        trivial,
        reads,
        answers = "calendar_is",
        edge = "read at load, or a scan of the universe events"
    )]
    Calendar,
    /// Write the campaign's own calendars (a GM's, or a V3 import's): each in
    /// a pack calendar's shape (`epoch_s` whole seconds from the universe's
    /// present), and the name of the one shown (the first when absent). It
    /// replaces the list; an empty list clears it, and the pack's shows again.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "record",
        answers = "calendar_is",
        edge = "one universe event"
    )]
    SetCalendars {
        #[ts(type = "unknown[]")]
        calendars: Vec<serde_json::Value>,
        #[serde(default)]
        #[ts(optional)]
        shown: Option<String>,
    },
    /// The intent registry (J5): built-in kinds and the stack's
    /// (`provides.other.intents`), with their fields, who applies them and
    /// whether they ever apply without the GM; the seat plan in force; and
    /// intents waiting for the GM. GM machine only.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "intents_listed",
        edge = "linear in the record events"
    )]
    Intents,
    /// Store the seat plan (as the chart room's `SeatPlan.seats`, plus
    /// `program` for a program-driven seat). A GM seat is always present.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "session record",
        answers = "seats_set",
        edge = "one record event"
    )]
    SetSeats {
        #[ts(type = "unknown[]")]
        seats: Vec<serde_json::Value>,
        at_s: i64,
    },
    /// A seat sends an intent (`{kind, ...fields}`): the one intent system. The kernel checks it against the
    /// registry and the seat, then applies it, queues it for the GM, or refuses it (the one rule, `decide`).
    /// `check_only` decides and writes nothing. A player sends only as its own seat; the GM's machine judges a
    /// player's request by naming the seat it bound that screen to (`for_seat`, the seat plan's seat, GM only).
    /// It is the intent door itself (like `replay`): the session logs the intent it carries and sends it to every
    /// screen, so it is never wrapped in a `write`.
    #[op(
        light,
        writes,
        door = "local",
        needs = "seat",
        touches = "session record",
        answers = "intent_sent",
        edge = "one fold for a validity condition, then the intent's own request"
    )]
    SendIntent {
        seat: String,
        #[ts(type = "unknown")]
        intent: serde_json::Value,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        check_only: Option<bool>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        for_seat: Option<serde_json::Value>,
    },
    /// The stack's templates (J7, `provides.other.templates`).
    #[op(trivial, reads, answers = "templates_listed", edge = "read at load")]
    Templates,
    /// Make an authored object from a template under `under`
    /// (`<under>/<kind>:<key>`, the next free number when no key): its facts,
    /// tags and programs in one universe event, its kept values in the record.
    /// GM machine only. In place of a template, `design` makes one built to a
    /// design (`construct.design`), so a stack with no game pack can place
    /// what its Shipyard holds.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "created",
        edge = "one universe event and one record event per kept value"
    )]
    Create {
        #[serde(default)]
        #[ts(optional)]
        template: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        design: Option<BuiltTo>,
        under: String,
        #[serde(default)]
        #[ts(optional)]
        key: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        /// Who knows of it from its first moment: `gm_only`, and no player
        /// does until they are shown it; or the address of a thing already
        /// there, and it is as known as that. Left out, as what it is under.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        known: Option<String>,
        at_s: i64,
    },
    /// Take an object made from a template out of play (`retired`). Nothing is deleted.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "retired",
        edge = "one universe event"
    )]
    Retire {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        at_s: i64,
    },
    /// K13 (editing design 10A, R4): put `address`, with everything round
    /// it, round `to` from `at_s`, keeping a tidy round orbit at its present
    /// distance (`tidy`, the default) or its present position and motion
    /// (`motion`; refused, by name, if that is not bound to `to`). Worked out
    /// in the barycentre hierarchy; one authored edit, so one Undo.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "authored",
        edge = "the system's orbits at one time, one universe event"
    )]
    Rehost {
        address: String,
        to: String,
        #[serde(default)]
        #[ts(optional, type = "\"tidy\" | \"motion\"")]
        keep: Option<crate::orbits::Keep>,
        at_s: i64,
    },
    /// K13 (editing design 10A, R1): the system's family tree before and
    /// after `edits` (requests such as `set_authored_batch`, `rehost`,
    /// `withdraw`), with each body's host, pair label and verdict, and the
    /// bodies whose place or verdict changed. Nothing is written.
    #[op(
        light,
        reads,
        answers = "tree_previewed",
        edge = "a copy of the universe, the edits, the orbits and stability checks twice"
    )]
    PreviewTree {
        system: String,
        at_s: i64,
        #[ts(type = "unknown[]")]
        edits: Vec<serde_json::Value>,
    },
    /// RS4: split a construct at `at_s`. The named parts (`part.<id>.*`
    /// facts) and `mass_kg` more move to a new construct of the same kind
    /// beside it (`key`, else the next free number; `name`, else the old
    /// name and the first part), which carries `split.from`. `construct.mass`
    /// drops by what moved.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "construct_split",
        edge = "one universe event"
    )]
    SplitConstruct {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        key: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        parts: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        mass_kg: Option<f64>,
        at_s: i64,
    },
    /// RS4: join `with` to `address` at `at_s`: `dock` (the default; `with`
    /// carries `docked.to`), `undock`, or `merge` (its parts and mass move
    /// across and it is retired with `joined.into`).
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "constructs_joined",
        edge = "one universe event"
    )]
    JoinConstructs {
        address: String,
        with: String,
        #[serde(default)]
        #[ts(optional, type = "\"dock\" | \"undock\" | \"merge\"")]
        how: Option<sse_trigger::split::How>,
        at_s: i64,
    },
    /// CM1: capture. `address` is mounted on `on` at `at_s`, at one of the
    /// five places (`front`, `behind`, `inside`, `hull`, `outside`), at the
    /// carrier's `port` and its own `own_port` if named, in `bay` for
    /// inside, at `along_m` and `clock_deg` on the hull or outside (and
    /// `stand_off_m` for outside), held by `bond` (default: fixed on the
    /// axis, rest in a bay, latch on the hull or outside), passing `lines`
    /// (propellant, power, air, people). Nothing moves between the two.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "construct_mounted",
        edge = "one universe event"
    )]
    MountConstruct {
        address: String,
        on: String,
        #[ts(type = "\"front\" | \"behind\" | \"inside\" | \"hull\" | \"outside\"")]
        place: sse_trigger::mount::Place,
        #[serde(default)]
        #[ts(optional)]
        port: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        own_port: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        bay: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        along_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        clock_deg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        stand_off_m: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "\"fixed\" | \"latch\" | \"rest\"")]
        bond: Option<sse_trigger::mount::Bond>,
        #[serde(default)]
        #[ts(optional)]
        lines: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        push_m_s: Option<f64>,
        /// Where it sits on the carrier, measured from the two builds: its
        /// middle from the carrier's middle (`at_m`) and its axes `x`, `y` in the carrier's
        /// frame, and the way `out`. It is drawn there, and leaves from there.
        /// With `come` it is not there at once (AT3): it comes in over
        /// `over_s` from where it stood, in the carrier's frame as that stood
        /// then, lines up `clear_m` before the port and goes straight in, and
        /// takes up the carrier's own `turn` on the way.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ at_m: [number, number, number]; x: [number, number, number]; y: [number, number, number]; out: [number, number, number]; come?: { at_m: [number, number, number]; x: [number, number, number]; y: [number, number, number]; clear_m: number; over_s: number; turn?: { hz: number; axis: [number, number, number] } } }"
        )]
        berth: Option<Box<sse_trigger::stand::Berth>>,
        /// The heading the compound's root takes if it holds none, or if this one turns and its own does not.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ of: \"orbit\" | \"star\" | \"sky\"; x: [number, number, number]; y: [number, number, number]; turn?: { hz: number; axis: [number, number, number]; from_s: number; from_hz?: number; over_s?: number } }"
        )]
        heading: Option<sse_trigger::stand::Heading>,
        /// AT3: how both are built and what a line between them would be made
        /// of (as `line_construct` takes them). With these, one held by a
        /// carrier that turns joins its turn: from the second it is there the
        /// two go round the mass they share, with the turning they brought.
        #[serde(default)]
        #[ts(
            optional,
            type = "Record<\"on\" | \"held\", { mass_kg: number; mass_at_m: [number, number, number]; door_m: [number, number, number]; gyration_m: number; rooms_m?: [number, number, number][] }>"
        )]
        ends: Option<crate::flights::Ends>,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ name: string; strength_j_kg: number; kg_m: number }"
        )]
        made: Option<sse_nav::pair::Made>,
        /// CM2: write it `authored` when the flight logs have the two craft
        /// further apart than a capture allows (it is then made, with a note).
        #[serde(default)]
        #[ts(optional)]
        authored: Option<bool>,
        /// CM2: the system the flight logs are read in (a NAV `fixture`, an
        /// inline `nav` system or an adopted universe `system`), to check
        /// the capture's reach; without one it is not checked.
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        at_s: i64,
    },
    /// CM1: release. `address` leaves what carries it at `at_s` (`from`,
    /// when named, must be its carrier); `push_m_s` overrides the mount's
    /// separation push. Nothing moves; a dock (`docked.to`) is released the same way.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "construct_released",
        edge = "one universe event"
    )]
    ReleaseConstruct {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        from: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        push_m_s: Option<f64>,
        /// CM2: the system the released construct's first flight-log piece
        /// is worked out in (as for `mount_construct`); without one the
        /// carrier's orbit is copied and the push only noted.
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        at_s: i64,
    },
    /// AT3: which way a free craft points, and how it turns. With `heading`
    /// it points so, and does not turn unless `rpm` says; without it the
    /// craft goes on from how it stands. `rpm` has it turning that fast
    /// `over_s` seconds after `at_s`, about the line it turns about already,
    /// or `axis` in its own frame, or else what is its orbit's pole as it
    /// stands; `from_rpm` is what it turns at now where the record does not
    /// say (a state of its design that turns).
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "construct_pointed",
        edge = "one universe event"
    )]
    PointConstruct {
        address: String,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ of: \"orbit\" | \"star\" | \"sky\"; x: [number, number, number]; y: [number, number, number] }"
        )]
        heading: Option<sse_trigger::stand::Heading>,
        #[serde(default)]
        #[ts(optional)]
        rpm: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        from_rpm: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "[number, number, number]")]
        axis: Option<[f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        over_s: Option<f64>,
        at_s: i64,
    },
    /// DS1: how near a craft's hull is to coming apart: every joint between two
    /// parts, what it carries under a push of `push_m_s2` from outside along the ship
    /// (absent: its own engines at full), what it breaks at, and the pushes the whole is
    /// built for and breaks at. `at_m` says where the middle of each part is on
    /// the build as drawn, by its key. The game master's alone: nothing breaks
    /// by itself, and what a hull can really take is not told to players.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "craft_limits_are",
        edge = "one pass over the ship's parts a joint"
    )]
    CraftLimits {
        address: String,
        #[serde(default)]
        #[ts(type = "{ [key in string]?: [number, number, number] }")]
        at_m: std::collections::BTreeMap<String, [f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        push_m_s2: Option<f64>,
        /// The pressure round it, Pa; absent: none, in space.
        #[serde(default)]
        #[ts(optional)]
        outside_pa: Option<f64>,
        at_s: i64,
    },
    /// DK2: a craft's or a building's doors that another can go through, as they
    /// stand at `at_s`: open, shut or moving, and whether each opens by itself
    /// for a visitor. With `visitor`, how that craft goes behind each, from the
    /// sizes kept on the two designs; `fit` is null where either is not known
    /// yet, which is never a no. Who is inside now is not counted here.
    #[op(
        light,
        reads,
        answers = "doors_are",
        edge = "one pass over a build's parts, and a door's walls each way round"
    )]
    DoorsOf {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        visitor: Option<String>,
        at_s: i64,
    },
    /// DK2: ask one door to open or shut, nothing else on the craft moving. It
    /// takes its own time; `there_s` is when it is done. By hand it stays as it
    /// is left. For a craft that comes or goes (`visitor`, its address) it opens,
    /// and shuts by itself from `through_s`, or from the last one's with several;
    /// with no `through_s` it stays open until that craft asks again, with one or
    /// with `open: false`. A door open already, by hand or by the craft's state,
    /// is left alone. One the game master keeps shut answers `granted: false`
    /// with the reason in words, and nothing is written.
    #[op(
        light,
        writes,
        door = "shared",
        needs = "gm",
        touches = "system flights record",
        answers = "door_asked",
        edge = "one universe event, and one for each later ask of its doors already written"
    )]
    AskDoor {
        address: String,
        /// The key of the part it is in.
        door: String,
        open: bool,
        #[serde(default)]
        #[ts(optional)]
        visitor: Option<String>,
        /// When that craft is through the door.
        #[serde(default)]
        #[ts(optional)]
        through_s: Option<i64>,
        at_s: i64,
    },
    /// DS1: the game master destroys a craft at `at_s`. `cause` is how:
    /// `hull` (it gives way at its weakest joint, under `push_m_s2` or as if
    /// pushed just that far), `self_destruct` (charges on its tanks and
    /// joints). What it holds goes off where fuel and what burns it both
    /// spill. Craft attached to it are let go first. The break is worked out
    /// once and written as one fact, the same for everybody; players see the
    /// craft as they last knew it until `told`. `amend_break` takes it back.
    #[op(
        light,
        writes,
        door = "shared",
        needs = "gm",
        touches = "system flights record",
        answers = "craft_broken",
        edge = "one universe event"
    )]
    DestroyCraft {
        address: String,
        cause: String,
        #[serde(default)]
        #[ts(type = "{ [key in string]?: [number, number, number] }")]
        at_m: std::collections::BTreeMap<String, [f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        push_m_s2: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        outside_pa: Option<f64>,
        /// Which way it points, where the record does not say.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ of: \"orbit\" | \"star\" | \"sky\"; x: [number, number, number]; y: [number, number, number] }"
        )]
        heading: Option<sse_trigger::stand::Heading>,
        #[serde(default)]
        #[ts(optional)]
        told: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        at_s: i64,
    },
    /// DS1: tell players of a craft's break (`told`), or keep it from them;
    /// with no `told`, take the break back, and the craft is whole again.
    #[op(
        trivial,
        writes,
        door = "shared",
        needs = "gm",
        touches = "system flights record",
        answers = "break_amended",
        edge = "one universe event"
    )]
    AmendBreak {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        told: Option<bool>,
        at_s: i64,
    },
    /// AT2: a word to the line between `address` and what carries it: `let_out_m`
    /// of line out, or turning together at `rpm`, `over_s` seconds after
    /// `at_s`. The two turn about the centre of mass they share, about the
    /// pole of their orbit, and line let out while they turn slows them
    /// (`sse.ship.pair_inertia` and its neighbours). `ends` gives both craft
    /// as their builds have them, and is needed the first time; masses kept
    /// on the record win over it. `made` is the line itself.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "line_worked",
        edge = "one universe event"
    )]
    LineConstruct {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        let_out_m: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        rpm: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        over_s: Option<f64>,
        #[serde(default)]
        #[ts(
            optional,
            type = "Record<\"on\" | \"held\", { mass_kg: number; mass_at_m: [number, number, number]; door_m: [number, number, number]; gyration_m: number; rooms_m?: [number, number, number][] }>"
        )]
        ends: Option<crate::flights::Ends>,
        #[serde(default)]
        #[ts(
            optional,
            type = "{ name: string; strength_j_kg: number; kg_m: number }"
        )]
        made: Option<sse_nav::pair::Made>,
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        at_s: i64,
    },
    /// CM3: move `t` tonnes of propellant from `from` to `to` at `at_s`,
    /// across mounts that carry a `propellant` line (the two in one
    /// compound at that second). Moves the kept `fuel.propellant` (or
    /// `fuel.jump` with `tank: "jump"`) on both and, where both have one,
    /// their `construct.mass`. Each tank needs a kept level, or
    /// `from_held_t`/`to_held_t`: a level never set reads "full", which the
    /// kernel cannot put a number on by itself.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system flights record",
        answers = "propellant_transferred",
        edge = "one record event"
    )]
    TransferPropellant {
        from: String,
        to: String,
        t: f64,
        #[serde(default)]
        #[ts(optional, type = "\"propellant\" | \"jump\"")]
        tank: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        writer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        reason: Option<String>,
        /// What `from` holds, in tonnes, where its record keeps no level yet
        /// (a tank never set is full, and only its build says how much that is).
        #[serde(default)]
        #[ts(optional)]
        from_held_t: Option<f64>,
        /// The same for `to`.
        #[serde(default)]
        #[ts(optional)]
        to_held_t: Option<f64>,
        /// The game master's word that a hose was run (AT3): the two must be
        /// held together, but a mount on the way need not name the line.
        #[serde(default)]
        #[ts(optional)]
        authored: Option<bool>,
        at_s: i64,
    },
    /// CM5 part 2: the delta-v of a stack that drops each stage as it
    /// empties (design 6.5). `stages` in the order they burn, each a
    /// `construct` (its whole mass and kept `fuel.propellant` at `at_s`)
    /// or `dry_kg` and `propellant_kg`, with its `exhaust_m_s` and whether
    /// it `drops` when spent (default true). `payload` constructs or
    /// `payload_kg` ride on top. Each stage runs `sse.ship.stage_dv`.
    /// A stage's `beside` boosters light with it and drop as they empty
    /// (parallel staging, CM5 part 3): each engine then gives `thrust_n`,
    /// and each phase burns at the blended exhaust speed of the engines
    /// firing (`sse.ship.blended_exhaust`), listed in the stage's `phases`.
    #[op(
        light,
        reads,
        answers = "staging_worked",
        edge = "one rocket sum per stage, linear in the stages' parts"
    )]
    StagingDv {
        #[ts(
            type = "{ construct?: string, dry_kg?: number, propellant_kg?: number, exhaust_m_s: number, drops?: boolean, thrust_n?: number, beside?: { construct?: string, dry_kg?: number, propellant_kg?: number, exhaust_m_s: number, drops?: boolean, thrust_n?: number }[] }[]"
        )]
        stages: Vec<crate::budgets::StageIn>,
        #[serde(default)]
        #[ts(optional)]
        payload: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        payload_kg: Option<f64>,
        at_s: i64,
    },
    /// The GM answers a queued intent; yes applies it at `at_s` (default: when it was sent).
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system flights known record session",
        answers = "intent_decided",
        edge = "the intent's own request"
    )]
    IntentDecide {
        proposal: String,
        approve: bool,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// The stack's programs (`provides.other.programs`, J6), the campaign's
    /// limit and the programs running at `at_s` (default: latest).
    #[op(
        trivial,
        reads,
        answers = "programs_listed",
        edge = "read at load, plus a fold of the record"
    )]
    Programs {
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Start `program` on `address` (an object whose template lists it),
    /// driving `seat` (a program seat naming that program). A program that
    /// only flies standing orders needs no `seat`, and runs on anything whose
    /// `orders.ship_role` names it (RF3). GM machine only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "program_attached",
        edge = "one record event"
    )]
    AttachProgram {
        address: String,
        program: String,
        #[serde(default)]
        #[ts(optional)]
        seat: Option<String>,
        at_s: i64,
    },
    /// Stop the program on `address`. GM machine only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "program_detached",
        edge = "one record event"
    )]
    DetachProgram { address: String, at_s: i64 },
    /// One tick for every running program at `at_s`: follow transitions,
    /// then sense through the seat's audience, pick and send the state's
    /// intent; then run the rules so its effects land. GM machine only.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system flights known record session",
        answers = "programs_stepped",
        edge = "per running program (at most the campaign's limit) one scene, a few conditions and one intent, then a rules step"
    )]
    ProgramsStep { at_s: i64 },
    /// Game-system codes (handoff 7A part 1) for every body at or under
    /// `scope` at `at_s`, read by a pack's code sheet (`sheet`, or the first
    /// one in the stack): each digit with its why, the lines (a UWP), and the
    /// rule groups (trade codes, zones). Count digits count bodies in the
    /// same system. Read-only; GM machine (it reads every fact).
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "codes",
        edge = "one classification per digit per body, rules per body, linear in the system"
    )]
    Codes {
        scope: String,
        #[serde(default)]
        #[ts(optional)]
        sheet: Option<String>,
        at_s: i64,
    },
    /// Import a community sector file (handoff 7A part 4) into the open
    /// universe through a code sheet: UWP lines, legacy SEC or T5
    /// tab-delimited text (`format`: `t5_tab`, `sec`, `uwp_lines`; detected
    /// when left out). Without `apply` it is a preview and changes nothing;
    /// with it every world becomes authored events at `at_s` (one for its
    /// facts, one more for any impossible ones, kept and marked), so the
    /// import can be undone and replayed.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "sky system record",
        writes_when = "apply",
        answers = "sector_import",
        edge = "one code-sheet plan per world line; with grow, up to 6 pinned formation runs per world (heavy for a whole sector)"
    )]
    ImportSector {
        text: String,
        #[serde(default)]
        #[ts(optional)]
        format: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        sheet: Option<String>,
        #[serde(default)]
        apply: bool,
        /// With `apply`: grow each world's whole system first (formation
        /// pinned to the coded main world, giant and belt counts searched),
        /// adopt it, and write the coded facts on the grown main world.
        #[serde(default)]
        grow: bool,
        /// The sector's metadata XML (name, subsectors, routes). Its routes
        /// between two imported worlds become links (`set_link`, kind the
        /// route's type, source "import_sector"); routes reaching another
        /// sector, or a hex with no world, are listed as left out.
        #[serde(default)]
        #[ts(optional)]
        metadata: Option<String>,
        /// Who knows the imported routes (as `set_link`'s `audience`;
        /// absent: the GM only, until the GM tells the players).
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        route_audience: Option<serde_json::Value>,
        /// The routes' "Known to" rung (as `set_link`'s `tier`).
        #[serde(default)]
        #[ts(optional)]
        route_tier: Option<String>,
        at_s: i64,
    },
    /// A pack's rolled profile (WBH part 2, `provides.other.rolls`) for one
    /// world: each step's dice, drawn from the universe's seed (the same on
    /// every device), read against the world's codes on the program's sheet.
    /// A code set by hand is kept unless `reroll`. Without `apply` it is a
    /// preview; with it the results become one authored event at `at_s`,
    /// each code beside a `roll.<program>.<step>` fact saying how it was
    /// rolled. GM machine only.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        writes_when = "apply",
        answers = "profile_rolled",
        edge = "one code reading of one world, then a few dice"
    )]
    RollProfile {
        program: String,
        body: String,
        #[serde(default)]
        reroll: bool,
        #[serde(default)]
        apply: bool,
        at_s: i64,
    },
    /// Write a campaign's mapped systems (those with `map.hex`) at or under
    /// `scope` as a sector file (`format`: `t5_tab`, `sec`, `uwp_lines`):
    /// each system's main world (the body carrying `provenance.code`, or
    /// tagged `main_world`) read through the code sheet at `at_s`.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "sector_export",
        edge = "one code reading per mapped system"
    )]
    ExportSector {
        scope: String,
        format: String,
        #[serde(default)]
        #[ts(optional)]
        sheet: Option<String>,
        at_s: i64,
    },
    /// The hex map's worlds (handoff 7A part 4): each mapped system
    /// (`map.hex`) at or under `scope`, its main world read through the code
    /// sheet (`sheet`, or the first in the stack) at `at_s`. Read only; GM
    /// machine.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "sector_mapped",
        edge = "one code reading per mapped system"
    )]
    SectorMap {
        scope: String,
        #[serde(default)]
        #[ts(optional)]
        sheet: Option<String>,
        at_s: i64,
    },
    /// GZ12: the universe's home galaxy, one of the web's own catalogued
    /// haloes: the GM's choice (`set_home`) if made, else the halo that best
    /// fits the cosmology pack's home wish, searched cell by cell outward
    /// from the origin cell. Worked out once per universe; read only. With
    /// `route` (V9w7): also `route`, the way along the web's strands from the
    /// remembered entry place to home, 8 to 40 comoving `[x, y, z]` in Mpc
    /// where the strands are drawn today; null with no entry place, or one
    /// within 15 Mpc of home.
    #[op(
        medium,
        reads,
        answers = "home_galaxy",
        edge = "the first time per universe, searches the halo cells round the origin for the best fit to the home wish (1 to 125 cells of big haloes, about 0.005 to 0.4 s native), then kept; `route` adds about 0.1 s; read only"
    )]
    HomeGalaxy {
        #[serde(default)]
        #[ts(optional)]
        route: Option<bool>,
    },
    /// GZ12 "Make this home": choose another catalogued halo
    /// (`…/cell:x.y.z/halo:n`) as the universe's home, written as one record
    /// event; `halo` absent or null returns to the web's own choice. `entry`
    /// (V9w7): the place on the web the Grand Zoom sets out from, comoving
    /// Mpc, kept with the choice; absent, the one kept stays. Every
    /// op that reads the campaign's galaxy follows it. GM machine only.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "sky system record",
        answers = "home_set",
        edge = "reads the chosen halo's cell to check it, then one record event"
    )]
    SetHome {
        #[serde(default)]
        #[ts(optional)]
        halo: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        entry: Option<[f64; 3]>,
    },
    /// GZ13: a system's star slot, the drawn star of the home galaxy it
    /// stands for (given at adoption, or the GM's move), with where it is,
    /// what of it is authored over the drawn star, and advice where the
    /// authored star is unusual for that birthplace. Read only.
    #[op(
        medium,
        reads,
        answers = "star_slot",
        edge = "reads the home galaxy's stars (kept per universe) and one origin reconstruction; read only"
    )]
    StarSlot { system: String },
    /// GZ13 "Move it": give a system another drawn star as its slot
    /// (`…/halo:n/cell:x_y_z/sys:f<frame>k<slot>`), or with `star` absent
    /// look again as at adoption. The old slot's star goes back to the fill.
    /// GM machine only.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "sky system record",
        answers = "star_slot_set",
        edge = "draws the chosen star (or searches up to 343 cells of 10 pc round the Sun's place), then two to three record events"
    )]
    SetStarSlot {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        star: Option<String>,
    },
    /// GZ13: what a system's star slot has lived through, from its birth (or
    /// `from_myr`) to now (or `to_myr`), galaxy time in Myr: supernovae,
    /// kilonovae, gamma-ray bursts, nucleus episodes, close passes of other
    /// stars and spiral-arm crossings on the star's own path (G6). Read only.
    #[op(
        heavy,
        reads,
        answers = "site_history",
        edge = "the event layer along the slot star's path over the window: every cell the path passes within reach of, per time bin; read only"
    )]
    SiteHistory {
        system: String,
        #[serde(default)]
        #[ts(optional)]
        from_myr: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        to_myr: Option<f64>,
    },
    /// TF2: the home galaxy's supernovae, kilonovae and gamma-ray bursts between
    /// `from_myr` and `to_myr` (galaxy time, Myr), in a sphere of `radius_pc`
    /// round `centre_pc` (the galaxy's frame at the window's middle, pc) or, with
    /// no centre, the whole disc. Each burst names the charted worlds its jets
    /// point at. More than `limit` expected events (default 20,000) returns the
    /// expected counts alone, for a glow by rate. `kinds` narrows it to some of
    /// core_collapse, type_ia, kilonova, gamma_ray_burst (bursts alone skip the
    /// supernova draw, so a long window is cheap). Read only.
    #[op(
        heavy,
        reads,
        answers = "galaxy_events_read",
        edge = "the nested event draw over the window and region: a whole disc's first read about a fifth of a second natively, then about a tenth per read of up to 100,000 years (space weights kept per galaxy); refuses windows that run backwards; past `limit` expected events, counts only"
    )]
    ReadGalaxyEvents {
        from_myr: f64,
        to_myr: f64,
        #[serde(default)]
        #[ts(optional)]
        centre_pc: Option<[f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        radius_pc: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u64>,
        #[serde(default)]
        #[ts(optional)]
        kinds: Option<Vec<String>>,
    },
    /// GZ2: one read for the whole chain of places, from the cosmic web
    /// down to `address` (a system, a body in it, or with `lat_deg` and
    /// `lon_deg` a site on a body) at campaign time `at_s` (default the
    /// campaign's now): each rung's target with its position, velocity,
    /// natural size and orientation in its parent's frame, and honesty
    /// marks. Read only.
    #[op(
        medium,
        reads,
        answers = "place_chain",
        edge = "reads the home galaxy (kept per universe), the slot star's orbit and the system's orbits at three times; read only"
    )]
    PlaceChain {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        lat_deg: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        lon_deg: Option<f64>,
    },
    /// G2 for V9's cluster map: one halo cell (8 Mpc a side at pack
    /// defaults) of the open universe, its haloes biggest first down to
    /// `min_mass_msun` (default 1e10, the catalogue floor), at most `limit` (default 300), with
    /// the mass function they were drawn from. Read only.
    #[op(
        medium,
        reads,
        answers = "halo_celled",
        edge = "one cell's haloes drawn from the mass function, each placed on the web and given a growth history and mergers (about 0.1 to 1 s native)"
    )]
    HaloCell {
        #[serde(default)]
        #[ts(optional)]
        cell: Option<[i64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        min_mass_msun: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u32>,
    },
    /// TF3: one halo cell's galaxies' supernovae, kilonovae and gamma-ray
    /// bursts between `from_myr` and `to_myr` (universe time, Myr), the
    /// biggest `galaxies` (default 300) above `min_mass_msun` (default 1e10),
    /// each from its own history. A burst is a burst only when home lies in
    /// one of its jets. More than `limit` expected events (default 20,000)
    /// returns the counts and rates alone, for a glow by rate. The home
    /// galaxy is named and left to `read_galaxy_events`. Read only.
    #[op(
        heavy,
        reads,
        answers = "cell_events_read",
        edge = "one halo cell's galaxies grown (kept per world) and each one's events drawn over the window by halves of time; past `limit` expected events, counts and rates only"
    )]
    ReadCellEvents {
        #[serde(default)]
        #[ts(optional)]
        cell: Option<[i64; 3]>,
        from_myr: f64,
        to_myr: f64,
        #[serde(default)]
        #[ts(optional)]
        min_mass_msun: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        galaxies: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u64>,
        #[serde(default)]
        #[ts(optional)]
        kinds: Option<Vec<String>>,
    },
    /// DM3: one halo cell's matter ledger today: dark matter in catalogued
    /// haloes, in haloes below the catalogue floor and never collapsed;
    /// ordinary matter as stars, cold gas, hot halo gas, thrown-out gas,
    /// black holes and gas between galaxies; and the cell's volume and matter
    /// by web environment. Read only.
    #[op(
        medium,
        reads,
        answers = "matter_budgeted",
        edge = "one cell's haloes, G3 once per half dex of halo mass, the mass function below the catalogue floor and the cell's environments (about 0.1 to 1 s native)"
    )]
    MatterBudget {
        #[serde(default)]
        #[ts(optional)]
        cell: Option<[i64; 3]>,
    },
    /// G5 through the kernel (night sky design, Y7a): one 10 pc star cell of
    /// the campaign's galaxy at `t_myr` (default the campaign's now), its
    /// fill as today's rules draw it and the campaign's promoted stars read
    /// back as stored. With no `cell`, the cell at the Sun's radius. Read only.
    #[op(
        medium,
        reads,
        answers = "star_celled",
        edge = "grows the campaign's galaxy, then draws one 10 pc cell (tens of systems) with its pins; read only"
    )]
    StarCell {
        #[serde(default)]
        #[ts(optional)]
        cell: Option<[i64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        t_myr: Option<f64>,
        /// Also the campaign's own systems that have a place among the
        /// stars, wherever they are: `own: [{system, name, star, xyz_pc}]`.
        #[serde(default)]
        #[ts(optional)]
        own: Option<bool>,
    },
    /// LG1 (the Local galaxy map, parity F1): every star system within
    /// `radius_pc` (default 15, at most 50) of a centre at `t_myr` (default
    /// the campaign's now), where it is from the centre and its velocity
    /// against the centre (km/s), from each star's own orbit in closed form.
    /// The centre is a campaign system (at its star slot), a star's address,
    /// a galactic position, or (none) the Sun's radius. The campaign systems
    /// in `systems` are placed at their star slots. Nearest first, at most
    /// `limit` (default 5,000). With `stream_s`, also who
    /// enters the reach, who leaves and how close each comes in the time from
    /// then on, and the close passes among them. Read only.
    #[op(
        medium,
        reads,
        answers = "local_stars_read",
        edge = "grows the campaign's galaxy, then walks the count tree out to the reach (about 1,500 systems at 15 pc near the Sun), each with its orbit's velocity; read only"
    )]
    LocalStars {
        #[serde(default)]
        #[ts(optional)]
        centre: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        position_pc: Option<[f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        radius_pc: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        t_myr: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        systems: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u32>,
        /// How long to follow the stars through the reach, seconds from the date (at most a million years).
        #[serde(default)]
        #[ts(optional)]
        stream_s: Option<f64>,
    },
    /// What the engines on a system's star do: each engine's push and dates,
    /// where the star goes with them and without, over `span_s` (default
    /// ten million years, at most two billion) from the campaign's now, the stars it ends up
    /// beside either way, how far out its worlds go with it, and what is left
    /// of the star. `try_form` reads an engine that is not in the record, or
    /// is there with other settings (name its `address`), and writes nothing.
    /// Read only.
    #[op(
        medium,
        reads,
        answers = "star_engines_read",
        edge = "grows the campaign's galaxy, ages the star once under its engines and steps its path at half a million years a step; both are kept, so a second read is cheap"
    )]
    StarEngines {
        /// The system whose star is pushed.
        system: String,
        /// How far ahead to follow the star, seconds.
        #[serde(default)]
        #[ts(optional, type = "number")]
        span_s: Option<i64>,
        /// Places on each path (default 60, at most 400).
        #[serde(default)]
        #[ts(optional)]
        points: Option<u32>,
        /// An engine to try without writing it.
        #[serde(default)]
        #[ts(optional)]
        try_form: Option<TryEngine>,
    },
    /// Y2 (night sky design 4.3): the stars seen from a place at a time down
    /// to a limiting magnitude. The observer is a star system's address (a
    /// campaign system sees from the star it was put at), or a galactic
    /// position in pc, or (neither) the Sun's radius. Each luminosity
    /// class is walked through the count tree inside the distance where its
    /// brightest member reaches the limit; each star found gets band
    /// magnitudes through its own dust column and is kept when it reaches
    /// the limit in `band` (default V). `cone` narrows the sky to a field.
    /// Read only.
    #[op(
        medium,
        reads,
        answers = "sky",
        edge = "grows the campaign's galaxy, walks the count tree inside each class's visibility radius and gives each star found its magnitudes through dust; read only"
    )]
    SkyFromHere {
        #[serde(default)]
        #[ts(optional)]
        observer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        position_pc: Option<[f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        t_myr: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        limit_mag: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        band: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        bands: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        cone: Option<SkyCone>,
        /// Most stars listed, brightest first (default 20,000, the phone
        /// tier of ruling 12; desktops ask 200,000). A cut list says
        /// `truncated` and gives `kept_to_mag`, the faintest star kept: ask
        /// `sky_glow` with that limit and the stars cut off are in the glow.
        #[serde(default)]
        #[ts(optional)]
        max_stars: Option<u32>,
        /// Y4: the other galaxies too (default true).
        #[serde(default)]
        #[ts(optional)]
        galaxies: Option<bool>,
        /// The stars (default true); false gives galaxies only.
        #[serde(default)]
        #[ts(optional)]
        stars: Option<bool>,
        /// GZ6: with the galaxies, every one of home's satellites' paths
        /// since infall, in `galaxy_walk.satellites.paths`, and the group's
        /// edge in `galaxy_walk.group_edge` (default false).
        #[serde(default)]
        #[ts(optional)]
        satellite_paths: Option<bool>,
        /// GZ15b: the galaxies' light (default true). False lists every
        /// galaxy in reach nearest first with its place, drift, type and
        /// masses only: no magnitudes, colours or dust, and no `limit_mag`
        /// cut. The coarse picture of Galaxies nearby.
        #[serde(default)]
        #[ts(optional)]
        galaxy_light: Option<bool>,
        /// GZ15b: galaxies in haloes lighter than this (solar masses) are
        /// left out before they are grown (default none).
        #[serde(default)]
        #[ts(optional)]
        min_halo_msun: Option<f64>,
        /// GZ15b: list galaxies out to this distance from home (Mpc), at
        /// most the sky's own reach (the default). Fewer halo cells are
        /// read, which is most of a first read's cost.
        #[serde(default)]
        #[ts(optional)]
        galaxy_reach_mpc: Option<f64>,
        /// Y5b: the stars as columns for drawing (default false): `points`
        /// in place of `stars`, each column one number a star (address,
        /// galactic direction, distance, light time, temperature, luminosity,
        /// double or not, Vega magnitude per band), about a tenth of the
        /// bytes; with `sun_mag`,
        /// the Sun at 1 au in each band (the exposure's white), and
        /// `system_frame` when the observer is a system.
        #[serde(default)]
        #[ts(optional)]
        points: Option<bool>,
        /// Y5n1: the glowing regions round hot young stars too (default
        /// false), in `nebulae`, brightest first, with `nebula_walk`. Each is
        /// made from the stars that light it (sky nebulae design): where it
        /// is, how far, its glow and its blue haze as an eye magnitude and a
        /// linear colour, angular radii of the glow and of its dusty shell,
        /// the shell's V extinction, and why.
        #[serde(default)]
        #[ts(optional)]
        nebulae: Option<bool>,
        /// One eighth of the stars, and of the `nebulae` (0 to 7, default
        /// all): those whose 10 pc
        /// cell's centre lies in octant `part` round the observer (bit 0 x,
        /// bit 1 y, bit 2 z at or past the observer's, in the star grid).
        /// The eight parts together list exactly the stars one ask lists,
        /// each in one part, so a long picture read is asked as eight short
        /// ones and a click or an edit never waits long behind it. A glowing
        /// region goes with its stars' cell, a death drawn from rates with
        /// its 200 pc block. Not with `galaxies`; `counts`, `max_stars` and
        /// `nebula_walk` apply to the part.
        #[serde(default)]
        #[ts(optional)]
        part: Option<u8>,
    },
    /// Y3: the glow of every star the sky draw does not show, as a HEALPix
    /// map (RING order, galactic l and b from the observer) per passband:
    /// each class's light beyond the distance it is drawn to, plus the
    /// stars inside it too faint for the limit, dimmed by the dust in front.
    /// Ask it with the same `limit_mag` and `band` as `sky_from_here` and
    /// the two add up to the whole sky. `nside` a power of two up to 64
    /// (default 32). Read
    /// only.
    #[op(
        medium,
        reads,
        answers = "sky_glowed",
        edge = "integrates the light of the undrawn stars and the dust in front along every HEALPix pixel of the sky (nside 32: 12,288 lines of 96 steps); read only"
    )]
    SkyGlow {
        #[serde(default)]
        #[ts(optional)]
        position_pc: Option<[f64; 3]>,
        #[serde(default)]
        #[ts(optional)]
        t_myr: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        limit_mag: Option<f64>,
        #[serde(default)]
        #[ts(optional)]
        band: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        bands: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        nside: Option<u64>,
        /// One eighth of the map (0 to 7, default all): `mag_arcsec2`,
        /// `intensity` and `a_v` hold that run of the pixels in RING order,
        /// so a long picture read is asked as eight short ones and laid end
        /// to end. The whole-sky figures are the part's.
        #[serde(default)]
        #[ts(optional)]
        part: Option<u8>,
        /// For a picture that adds the strands of torn galaxies up itself:
        /// the map without them, and `strands` with what they would add
        /// (default false: the whole glow).
        #[serde(default)]
        #[ts(optional)]
        strands_apart: Option<bool>,
    },
    /// Voyages between stars (V8 part 3): the cheapest chain of legs for one
    /// ship from a star system `from` to `to`, or with no `to` the nearest
    /// system not in `visited` (ties go to the shorter path, then to the one
    /// farther from `home`). Legs are jumps (the ship's jump drive, a pack
    /// rule) or flights there for real (special relativity). `known_fuel`
    /// maps system addresses to the fuel the crew knows of there; `surveyed`
    /// lists systems known to be dry; `sensed_fuel` gives the odds (0 to 1)
    /// of fuel where the ship's sensors have looked (else the star's own
    /// giant-planet odds); `gambles` lets a plan hope for fuel in unsurveyed
    /// systems at odds above the pack's floor. `minimise` is `home_time`, `ship_time`, `fuel` or
    /// `legs`. Inside one system (a `fixture`, `nav` or `system` given) the
    /// places are its bodies and belts and the legs are NAV's courses with
    /// their windows. Read only; refusals come back in words.
    #[op(
        medium,
        reads,
        answers = "voyage_planned",
        edge = "between stars: draws the star cells around the start and the destination (up to 125), then searches legs with fuel carried; in a system: one NAV course plan per place per step (about 0.1 to 2 s native); read only",
        dates = "**.epoch_s **.arrive_s **.depart_s **.planned_at_s **.where_at **.when_s **.t0_s **.leaves_s **.by_s"
    )]
    PlanVoyage {
        from: String,
        /// Between the stars only: the ship drifts here (`{at_pc, v_km_s}`, as `flight_now` gives them) and starts
        /// from there instead of `from`, which is then the star the search is centred on. It stops, turns and goes,
        /// or carries on where it already heads for the star; the first leg's `from` is empty and it keeps `leaves`.
        #[serde(default)]
        #[ts(
            optional,
            type = "{ at_pc: [number, number, number]; v_km_s?: [number, number, number] }"
        )]
        drift: Option<sse_nav::star_burns::StarDrift>,
        #[serde(default)]
        #[ts(optional)]
        to: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        home: Option<String>,
        #[ts(type = "unknown")]
        ship: crate::nav::ShipArg,
        #[serde(default)]
        #[ts(optional)]
        minimise: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        visited: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        known_fuel: Option<std::collections::BTreeMap<String, Vec<String>>>,
        #[serde(default)]
        #[ts(optional)]
        sensed_fuel: Option<std::collections::BTreeMap<String, f64>>,
        #[serde(default)]
        #[ts(optional)]
        surveyed: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        gambles: Option<bool>,
        /// In-system voyages (part 3b): give one of a NAV `fixture`, an
        /// inline `nav` system or an adopted `system` (read at `at_s`, with
        /// `ports`), and `from` and `to` are bodies (or `belt:<name>`).
        #[serde(default)]
        #[ts(optional)]
        fixture: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        nav: Option<sse_nav::NavSystem>,
        #[serde(default)]
        #[ts(optional)]
        system: Option<String>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        ports: Option<Vec<String>>,
        #[serde(default)]
        #[ts(optional)]
        depart_s: Option<f64>,
        /// Links the crew may use beyond the record's (sse-nav `Link`s), and
        /// whether every leg must run along one. The record's links come in
        /// as `audience` knows them (absent: the GM).
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        links: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional)]
        only_links: Option<bool>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
    },
    /// Make a fill star permanent: its whole drawn description (address,
    /// cell, frame and slot, birth, mass, companions, abundances, orbit) is
    /// written to the record, so no later change to the fill rules can move
    /// or change it (Y7a). Promoting a pinned star again writes nothing.
    /// GM machine only.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "sky system record",
        answers = "star_promoted",
        edge = "draws the star once and stores its whole description in the record"
    )]
    PromoteStar { address: String },
    /// Keep a stub through the one collapse engine (R0): it is written to the
    /// record once, as one record shape at every level, and read back from
    /// then on, never redrawn. The address says the level: a system's star, or
    /// a world's feature by the kind in its key (`feature:crater@12`, a
    /// landform, a cave, a vent, a rock), or a body of a belt or cloud
    /// (`<cloud>/obj:<k>`, or a comet of `comets_near`). `reason` is why: `look` (only where the level
    /// keeps on a look, as stars do), `name`, `visit`, `scan`, `edit`. Keeping
    /// again for a reason already held writes nothing.
    #[op(
        medium,
        writes,
        door = "shared",
        touches = "sky system record",
        answers = "thing_kept",
        edge = "draws the stub once and stores it as one engine record; again for a held reason writes nothing"
    )]
    KeepThing { address: String, reason: String },
    /// Keep what a region scan of a world finds (R3), for the reason `scan`:
    /// the landforms, craters and caves round `site` that stand out and are not
    /// already on the world's charts, each one engine record, all in one event
    /// (the biggest 64). The same window as `read_ground_character`'s region
    /// scan, so a map that has just read it pays little. Scanning a place
    /// again writes only what is new.
    #[op(
        heavy,
        writes,
        door = "shared",
        touches = "system record",
        answers = "scan_kept",
        edge = "a region scan and a cave survey (both kept for the same place), then one event"
    )]
    KeepScan {
        system: String,
        body: String,
        site: GroundSite,
    },
    /// Enter a catalogued system's sheet (a pack's `provides.other.systems`,
    /// such as the Solar System) as facts, every row at its own id
    /// (`<system>/body:earth/body:moon`), in one event. Entering it again
    /// brings the system up to date: only what the sheet has changed is
    /// written, and what the table has changed since stays as it is. Without
    /// `apply` it only counts what would be written.
    #[op(
        light,
        writes,
        door = "shared",
        writes_when = "apply",
        touches = "system record",
        answers = "sheet_entered",
        edge = "writes one event; nothing is drawn"
    )]
    EnterSheet {
        system: String,
        /// What the system is called on the chart's list.
        title: String,
        /// The pack the sheet came from, by id.
        pack: String,
        /// The sheet's own id in that pack.
        id: String,
        /// The sheet itself (`sse.pack/2`, a system). Left out, the Solar
        /// System as built in.
        #[serde(default)]
        #[ts(optional, type = "Record<string, unknown>")]
        sheet: Option<serde_json::Value>,
        /// `catalogued` (the default: measured) or `authored` (made up).
        #[serde(default)]
        #[ts(optional)]
        evidence: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        apply: Option<bool>,
    },
    /// Make a thing by hand on an authored level (R0b): one engine record,
    /// how `authored`, kept by the edit that makes it. `address` ends in an
    /// authored key (`<body>/feature:@<slug>`: lower-case letters, digits
    /// and `-`, at most 48 characters); `level` names an authored level row
    /// (`place`); `facts` maps each fact under the row's prefixes to its
    /// value. A thing already there is refused: change it with `set_values`.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "thing_kept",
        edge = "writes one engine record; nothing is drawn"
    )]
    MakeThing {
        address: String,
        level: String,
        #[ts(type = "Record<string, unknown>")]
        facts: serde_json::Value,
        /// Who knows of it from its first moment: `gm_only`, and no player
        /// does until they are shown it; or the address of a thing already
        /// there, and it is as known as that. Left out, as what it is under.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        known: Option<String>,
    },
    /// The campaign's own tag declarations (TG1), in the shape of a pack's
    /// `provides.other.tags`: tags the GM typed freely join it on first use.
    #[op(
        light,
        reads,
        answers = "campaign_tags_listed",
        edge = "reads the campaign's own tag declarations from the record"
    )]
    CampaignTags,
    /// TG10: every tag on every thing at or under `scope` (all of the
    /// universe without one), as the last word on it: what put it there (a
    /// pack's rule with the facts it read, a flow's tag block with the value
    /// it went by, or the GM), what the GM holds off,
    /// who knows it, and every tag the stack or the campaign declares, with
    /// its label, group and colour. GM only.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "tags_read",
        edge = "linear in things x tag rules within the scope"
    )]
    TagsIn {
        #[serde(default)]
        #[ts(optional)]
        scope: Option<String>,
        /// The date the tags that flows put on are read at; the campaign's
        /// now where left out.
        #[serde(default)]
        #[ts(optional, type = "number | bigint")]
        at_s: Option<i64>,
    },
    /// TG10: name, describe, colour or group one of the campaign's own tags;
    /// what is left out stays as it is. `group` is a group's id, and with
    /// `group_label` a new one is made (an empty id takes the tag out of its
    /// group). `gone` takes the tag off the list of tags on offer: a thing
    /// still carrying it keeps it. `carries` is what it carries besides a
    /// colour (`image`); an empty text, or colour, goes back to its group's.
    /// A pack's own tag is the pack's to change, all but what it wears.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "record",
        answers = "tag_edited",
        edge = "one or two record events"
    )]
    EditTag {
        id: String,
        #[serde(default)]
        #[ts(optional)]
        label: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        about: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        colour: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        carries: Option<BTreeMap<String, String>>,
        #[serde(default)]
        #[ts(optional)]
        group: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        group_label: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        gone: Option<bool>,
    },
    /// TG16: the colour a tag group gives its tags, and whatever else it
    /// gives them to carry (`image`: `asset:<id>` or `builtin:<id>`), where a
    /// tag has none of its own. Any group, a pack's too; what is left out
    /// stays, and an empty text takes one away.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "record",
        answers = "tag_group_edited",
        edge = "one record event"
    )]
    EditTagGroup {
        id: String,
        #[serde(default)]
        #[ts(optional)]
        colour: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        carries: Option<BTreeMap<String, String>>,
    },
    /// The master data sheet (MP1, `provides.reference`): with `table` and
    /// `id`, one row with its sources, the packs that set it and its
    /// worked-out values; with `id` alone, the first table holding it; with
    /// neither, every table's row ids. Read-only, any seat.
    #[op(
        light,
        reads,
        answers = "matter",
        edge = "reads the master data sheet loaded with the stack; nothing is worked out but molar mass"
    )]
    ReadMatter {
        #[serde(default)]
        #[ts(optional)]
        table: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        id: Option<String>,
    },
    /// The phase of a substance at a pressure and temperature (MP17, matter
    /// pack design section 4.3A), with the phase's row: read from the
    /// substance's phase table, or from its triple point and vapour curve
    /// when it has none. Read-only, any seat.
    #[op(
        light,
        reads,
        answers = "matter",
        edge = "one lookup in a table built at pack-build time (or the familiar three phases)"
    )]
    PhaseAt {
        substance: String,
        p_pa: f64,
        t_k: f64,
    },
    /// The reach report for a changed constant (MP1c, design section 7A.3):
    /// every block in exactly one of three groups. `follows` (a formula that
    /// reads the constant from the one handle), `estimated` (a table
    /// rescaled by a cited law) and `cannot_follow` (computed with the real
    /// constants). `value`, when given, is shown beside the stack's value.
    /// Read-only, any seat.
    #[op(
        light,
        reads,
        answers = "reach",
        edge = "reads the blocks' declared reach; nothing is computed"
    )]
    ReadReach {
        constant: String,
        #[serde(default)]
        #[ts(optional)]
        value: Option<f64>,
    },
    /// Dressing candidates (TG12, `provides.other.dressing`) for every world
    /// at or under `scope` at `at_s` (default now): what the stack's universe
    /// packs would place, each with its rule, template, where, explanation
    /// and the facts its condition read. Stored nowhere; held-off and adopted
    /// ones are left out. `orphans` lists placed objects whose pack or rule
    /// left the stack. GM machine only.
    #[op(
        light,
        reads,
        needs = "gm",
        answers = "dressed",
        edge = "one condition per rule per world in the scope (a system: well under a millisecond each)"
    )]
    Dressing {
        scope: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
    },
    /// Adopt one dressing candidate: an authored object from its template
    /// under the world, marked with the pack, rule and candidate. GM only.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "created",
        edge = "one template creation"
    )]
    AdoptDressing {
        candidate: String,
        #[serde(default)]
        #[ts(optional)]
        name: Option<String>,
        /// Who knows of it from its first moment: `gm_only`, and no player
        /// does until they are shown it; or the address of a thing already
        /// there, and it is as known as that. Left out, as what it is under.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        known: Option<String>,
        at_s: i64,
    },
    /// Hold a dressing candidate off for its world (`held` false lets it
    /// back). Kept in the record. GM only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "dressing_held",
        edge = "one record fact"
    )]
    HoldDressing {
        candidate: String,
        #[serde(default)]
        #[ts(optional)]
        held: Option<bool>,
    },
    /// Sample names from a scheme on the stack (NM1, naming design 4.12): up
    /// to 10,000 names for one kind at sample addresses from `start`, the
    /// first twelve with their faces and parts, and a digest of them all
    /// (the same on every device). Read-only, any seat; names never feed
    /// physics.
    #[op(
        light,
        reads,
        answers = "names",
        edge = "up to 10,000 keyed draws from one name scheme, each a few table picks; read only"
    )]
    NameSample {
        scheme: String,
        kind: String,
        #[serde(default)]
        #[ts(optional)]
        layer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        count: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        start: Option<u32>,
        #[serde(default)]
        #[ts(optional)]
        seed: Option<String>,
        /// The parent's name, for forms that follow it.
        #[serde(default)]
        #[ts(optional)]
        parent: Option<String>,
        /// Facts as words, for forms that read them (`colour`: `red`).
        #[serde(default)]
        #[ts(optional)]
        facts: Option<BTreeMap<String, String>>,
    },
    /// The names at `address` (NM2, naming design 4.2): every layer's shown
    /// name with where it came from (`typed`, `fixed`, `drawn`), the scheme
    /// in force, its parts and faces, and under a typed name the one it
    /// would have otherwise. With `audience`, only the layers that
    /// audience's data view discloses there (a name is disclosed like any
    /// fact, as the field `name.<layer>`). Read-only.
    #[op(
        light,
        reads,
        answers = "names",
        edge = "one address's names, drawing its sibling group once per layer; read only"
    )]
    ReadNames {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional)]
        audience: Option<String>,
        /// Also every typed common name on a thing of these kinds (the
        /// address's own kind: `halo`, `prog`) at `address` or beneath, as
        /// `typed`: the galaxies' given names in one ask (GZM1). The game
        /// master's only.
        #[serde(default)]
        #[ts(optional)]
        kinds: Option<Vec<String>>,
    },
    /// Set the scheme that names `layer` at `address` and beneath (only
    /// things of `kind`, when given), from `at_s` on (design 4.3). No
    /// `scheme` takes the setting away; an empty one means no names here.
    /// Names not yet fixed change at once. With `rename_fixed`, fixed names
    /// beneath that the new scheme now governs are renamed from it in the
    /// same event, dated `at_s` (the history keeps the old ones). GM only.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "one authored event"
    )]
    SetNaming {
        address: String,
        layer: String,
        #[serde(default)]
        #[ts(optional)]
        scheme: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        kind: Option<String>,
        at_s: i64,
        #[serde(default)]
        #[ts(optional)]
        rename_fixed: Option<bool>,
    },
    /// Type a name for `address` in `layer` (default `common`) from `at_s`
    /// on: plain text that always wins and never follows its parent. No
    /// `text` takes the typed name away, so the drawn or fixed name shows
    /// again ("follow the parent again"). GM only.
    #[op(
        trivial,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "one authored event"
    )]
    Rename {
        address: String,
        #[serde(default)]
        #[ts(optional)]
        layer: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        text: Option<String>,
        at_s: i64,
    },
    /// Fix the drawn names at `address` and beneath from `at_s` on (design
    /// 4.4): their forms and parts are stored, so no later scheme version
    /// can change them. A name that clashes with one already fixed in the
    /// same system moves to its next draw. GM only.
    #[op(
        light,
        writes,
        door = "shared",
        touches = "system record",
        answers = "authored",
        edge = "draws the names under one address, one event"
    )]
    FixNames { address: String, at_s: i64 },
    /// ND6 (new-physics demo 2.5): each pack's sources, fudge list
    /// (declared, plus every fitted or assumed Model number its flows and
    /// boxes hold) and reproduction report (published numbers beside the
    /// pack's, worked out when the stack loaded), for the stack in force or
    /// one pack of it. Read in a trial, it shows them before the pack is
    /// added. Read-only.
    #[op(
        trivial,
        reads,
        answers = "pack_reports",
        edge = "reads reports worked out when the stack loaded; read only"
    )]
    PackReports {
        #[serde(default)]
        #[ts(optional)]
        pack: Option<String>,
    },
    /// The figures a person can tweak: every number in the packs' settings and
    /// in the physics blocks, each with what it is in words, its value now and
    /// as shipped, and whether a change reaches anything. With nothing asked,
    /// the families they come in. A change set's `set` item changes one.
    #[op(medium, reads, answers = "figures", edge = "runs on every device")]
    Figures {
        /// Plain words ("how often dust storms"): the nearest figures, best first.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        find: Option<String>,
        /// Only ids that start with this (`weather_formations/`, `block:sse.tides.`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        under: Option<String>,
        /// These figures, by id.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        ids: Option<Vec<String>>,
    },
    /// A shipped block as a form a person can change (block editing
    /// design 10): its formula, every letter with the line it comes in on,
    /// the ports it keeps, and what the form cannot carry, in words. A
    /// block written in Rust has no form and says so. `box` is the id the
    /// edited working will take (default `local.<block's last word>`).
    /// Read-only: the edited form goes into a change set as `make block`
    /// then `fill`.
    #[op(
        light,
        reads,
        answers = "block_form",
        edge = "reads one block's formula entry; read only"
    )]
    FormOfBlock {
        block: String,
        #[serde(rename = "box", default)]
        #[ts(optional)]
        r#box: Option<String>,
    },
    /// Draft one physics block from a form and check it (the block
    /// creator; drive API design 4.7). `form` is one Equation: its worded
    /// name, its formula, and every letter with the line it comes in on
    /// (an input of the block, a Look up on the data sheet, or a Model
    /// number with its grade and source). The kernel turns it into an
    /// `sse.box/1` box and checks it against the stack in force exactly
    /// as a load would: units through the formula, every letter wired,
    /// the worked examples, the box's own tests. `doc` checks a box
    /// written by hand (or by Orac) the same way. Its id is
    /// `local.<name>`: `sse.`, `campaign.`, another maker's first word
    /// and an id already in the stack are refused, with a free name
    /// offered. Every problem is answered in words. Read-only: the box
    /// goes into a change set (`try_changes`).
    #[op(
        light,
        reads,
        answers = "block_checked",
        edge = "compiles one box and runs its worked examples; read only"
    )]
    CheckBlock {
        #[serde(default)]
        #[ts(optional)]
        form: Option<crate::block_maker::BlockForm>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        doc: Option<serde_json::Value>,
    },
    /// Add, remove and rewire the nodes of a physics flow, publish a
    /// kind from it, or set a node's value (the physics creator; drive API
    /// design 4.7). The edits apply in order to the flow in force (a
    /// list of edits, never a whole copy of the flow); `boxes` are drafted
    /// boxes not yet in the stack, so a new node can use one. The answer
    /// is the edited flow, every problem in words (an unwired port, a unit
    /// that does not match, an unknown block, a kind two flows would
    /// publish), each change said in words, every node's ports with which
    /// are wired, each of the flow's own checks that no longer holds (with
    /// what it expected and what it now gives; never re-based silently)
    /// and, given `inputs`, each published value before and after with
    /// whether the world's own fact follows. Tests whose kinds the flow no
    /// longer publishes are dropped and named. Read-only.
    #[op(
        light,
        reads,
        answers = "flow_edited",
        edge = "compiles one flow and, given inputs, runs it twice; read only"
    )]
    EditFlow {
        flow: String,
        edits: Vec<crate::block_maker::FlowEdit>,
        #[serde(default)]
        #[ts(optional, type = "unknown[]")]
        boxes: Option<Vec<serde_json::Value>>,
        #[serde(default)]
        #[ts(optional)]
        inputs: Option<BTreeMap<String, InputSpec>>,
        /// RB7: as `derive`, read at the campaign's now.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        world: Option<FlowWorld>,
    },
    /// Check a whole change to the physics (`sse.changes/1` sets; block
    /// editing design 7.1). `adopted` are the sets already accepted, in
    /// order; `draft` is the one being written. The kernel builds
    /// `campaign.physics` from the packs below it plus the sets, one after
    /// another, exactly as a load will: each set's blocks and flow edits,
    /// then every drafted box and edited flow compiled, its examples and
    /// checks run, and one publisher per kind. Each set is answered in
    /// words. A set that does not apply (a problem, or one of the flow's
    /// own checks no longer holding) is reported and left out of the pack,
    /// never dropped from the list. `inputs` (by flow) give each
    /// published value before any set and after them all (the draft
    /// counted, applying or not, so the values preview it), with whether
    /// the world's own fact follows. A `fill` item gives a block a new
    /// working (a box keeping its contract): every flow is then checked
    /// against the library as the set leaves it. Read-only: the pack in the answer is what
    /// adopting would load.
    #[op(
        light,
        reads,
        answers = "changes_tried",
        edge = "compiles each touched flow and box once per set and runs their checks; read only"
    )]
    TryChanges {
        #[serde(default)]
        adopted: Vec<crate::block_maker::ChangeSet>,
        #[serde(default)]
        #[ts(optional)]
        draft: Option<crate::block_maker::ChangeSet>,
        #[serde(default)]
        #[ts(optional)]
        inputs: Option<BTreeMap<String, BTreeMap<String, InputSpec>>>,
        /// RB7: as `derive`, read at the campaign's now.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        world: Option<FlowWorld>,
        /// The campaign's own pack as saved (`local.c-<campaign>`): the
        /// sets' physics is built into it. Absent: a pack `local.campaign`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        campaign: Option<serde_json::Value>,
    },
    /// ATMOS: advice on a world's air (editing design 11A). What the rock
    /// gives off from the mantle's redox ("the science expects"), how the
    /// hand-set air differs from it, the pairs in it that do not go
    /// together (E8) and how long they last, and one `set_authored_batch`
    /// for "Suggest an atmosphere". Reads the body's facts at `at_s`
    /// (absent: all of them); `facts` is laid over them (a draft mix).
    /// Advice only: nothing is written or refused. Read-only.
    #[op(
        light,
        reads,
        answers = "atmosphere_advised",
        edge = "two formula blocks and one equilibrium search (about 60 sweeps of 5 reactions); read only"
    )]
    AtmosphereAdvice {
        body: String,
        #[serde(default)]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default)]
        #[ts(optional, type = "Record<string, unknown>")]
        facts: Option<serde_json::Value>,
    },
    /// RW3: read a catalogue (`sse.catalogue/1`, format spec
    /// `handover/design/SSE4-catalogue-format.md`) and preview it, before
    /// anything is applied: what it is, every source's credit in full, the
    /// price rule, the rows at each step, what the cut read, the first
    /// `limit` rows (default 20, at most 200) with each value's grade and
    /// source, and the rows it cannot place. Give `text` (the text form) or
    /// `packed_b64` (the packed form, base64). The cut is `min_size` (the
    /// catalogue's size unit: rows at or above it), or `rank` (the first
    /// `rank` rows), or neither (all). A packed file is read only to the
    /// cut. A catalogue with no credit, out of size order or with a value
    /// whose source is unknown is refused (code `catalogue_<reason>`).
    /// Read-only; needs no universe.
    #[op(
        light,
        reads,
        answers = "catalogue_read",
        edge = "linear in the rows above the cut (a packed file is decoded only to the cut); one SHA-256 per block read; read only"
    )]
    ReadCatalogue {
        #[serde(default)]
        #[ts(optional)]
        text: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        packed_b64: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        min_size: Option<f64>,
        #[serde(default)]
        #[ts(optional, type = "number")]
        rank: Option<u64>,
        #[serde(default)]
        #[ts(optional)]
        limit: Option<u32>,
    },
    /// TP4 (time design sections 6 and 9): the pace ladder. Every process
    /// the stack declares (`provides.other.processes`, base-time) with its
    /// shape (line, stream, march), anchor, own time `tau_s` worked out at
    /// each reference subject from its block or Equation and the sheet in
    /// force (a march driven by another process follows its driver's; the
    /// campaign's record is paced by its own marks and has none), the
    /// marks it can publish, a march's grid, and the ops that read it;
    /// ordered fastest first. Declarations whose form is wrong are listed
    /// under `refused` with why. Read-only; needs no universe.
    #[op(
        trivial,
        reads,
        answers = "pace_ladder",
        edge = "one block or Equation run per declared subject; read only"
    )]
    PaceLadder,
}

/// `adopt`'s formation request: the `run_formation` fields.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FormationRequest {
    pub seed: String,
    /// A drawn star of the campaign's galaxy (its system address, as
    /// `star_cell` lists it) to grow this system from: the kernel promotes
    /// it if it is not yet, the system's address becomes the star's, and
    /// the formation inherits the star's birth (`Stars::birth`: population,
    /// mass, age, metals) with `now_gyr` the galaxy's now plus campaign time
    /// elapsed, unless given. Not with `birth` or `envelope`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub from_star: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub system: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub block: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub birth: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub now_gyr: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub envelope: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub inherit_pins: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub star_pins: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub pins: Option<serde_json::Value>,
}

/// One S1 tile of the world `survey_surface` is reading.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SurfaceTile {
    pub face: u8,
    pub level: u8,
    pub x: u32,
    pub y: u32,
}

/// VE1: one volcanic plume standing over a world (`read_eruptions`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Eruption {
    /// Its vent: a volcano's is the thing `feature:<id>` on the world.
    pub id: String,
    /// `pele` (hot magma gas), `prometheus` (frost boiled by lava), `ocean`
    /// (a sea under ice, VE3) or `sunlit` (ice warmed by sunlight, VE3).
    pub kind: String,
    /// Where it stands, a unit vector in the world's own frame (+z north).
    pub dir: [f64; 3],
    /// How high the ground stands there, m from the world's own level.
    pub ground_m: f64,
    /// A volcano's heat, W; 0 for a cold vent.
    pub power_w: f64,
    pub height_m: f64,
    /// How far out it lands, m along the ground; how wide it has grown where
    /// the air holds it up.
    pub ring_m: f64,
    pub jet_m_s: f64,
    /// How long a grain is in the air, s.
    pub flight_s: f64,
    pub gas_kg_s: f64,
    /// Dust in the air at once, kg, and the share of red, green and blue
    /// light it turns aside on average, looked down on.
    pub dust_kg: f64,
    pub veil: [f64; 3],
    /// Its grains: how far from straight up they are thrown, degrees, how
    /// strongly they throw light onward (0 to 1), the share of light each
    /// throws on, and whether they leave slower than the gas and at every
    /// speed up to their own (jets through a crack).
    pub cone_deg: f64,
    pub onward: f64,
    pub whiteness: f64,
    pub slow: bool,
    /// Where the air holds it up and the wind takes it: how fast its top
    /// drifts to the east and north, m/s.
    #[serde(default)]
    #[ts(optional)]
    pub drift_m_s: Option<[f64; 2]>,
    /// How long it has been throwing and how long it will go on, s.
    pub since_s: f64,
    pub until_s: f64,
}

/// VE1: one vent's lava floor (`read_eruptions`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LavaFloor {
    pub dir: [f64; 3],
    pub radius_m: f64,
    /// Bare lava on it that glows, m².
    pub glow_m2: f64,
}

/// GU3: where to place the landform table's features.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GroundSite {
    pub lat_deg: f64,
    pub lon_deg: f64,
    #[serde(default)]
    #[ts(optional)]
    pub radius_m: Option<f64>,
    #[serde(default)]
    #[ts(optional)]
    pub min_size_m: Option<f64>,
}

/// One S1 tile of a reference body: cube face 0 to 5, level, x and y.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ReferenceTile {
    pub face: u8,
    pub level: u8,
    pub x: u32,
    pub y: u32,
}

/// One S1 tile of one world: cube face 0 to 5, level, x and y.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TileRequest {
    pub body: String,
    pub face: u8,
    pub level: u8,
    pub x: u32,
    pub y: u32,
    /// A coarse tile: this many samples a side, fewer than the atlas's own
    /// (a quick first picture of the same ground, drawn while the full tile
    /// is read). None: the atlas's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub samples: Option<u32>,
}

/// Every op with its cost class and edge behaviour, from the op table.
pub fn ops() -> Vec<OpInfo> {
    Request::TABLE.iter().map(OpInfo::from).collect()
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DerivedValue {
    /// SI value.
    pub value: f64,
    /// SI dimension as text, e.g. "kg s^-3".
    pub dim: String,
    pub validity: String,
    /// Depends on fictional physics (a pack flagged fictional, H7).
    pub fictional: bool,
    pub publisher: String,
    /// MP1c: with constants that differ from ours, the cited law each
    /// rescaled block it rests on used (ESTIMATED). Left out otherwise.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub estimated: Option<Vec<String>>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct EventSummary {
    pub id: String,
    pub kind: String,
    pub occurred_at_s: i64,
    pub evidence: String,
    pub subject: Vec<String>,
    /// The facts this event set or unset at the asked address, by field (only when `history` asked for changes).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub changes: Option<Vec<FactChange>>,
}

/// One fact an event set (`value`) or unset (`unset: true`). A value over `FactChange::LARGE` bytes of JSON (a
/// picture) is left out and marked `large`, so a history stays small.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FactChange {
    pub field: String,
    #[ts(type = "unknown")]
    #[serde(default)]
    pub value: serde_json::Value,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(type = "boolean | undefined")]
    pub unset: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(type = "boolean | undefined")]
    pub large: bool,
}

impl FactChange {
    pub const LARGE: usize = 4096;
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum Response {
    Hello {
        kernel_version: String,
        /// The build id: the host's SHA-256 of the kernel's wasm bytes
        /// ([`crate::Kernel::set_stamp`]), else `sse-kernel <version>` where
        /// no host stamped it (native tests). The same string keys every kept
        /// result, so two builds never share one.
        build: String,
        /// The generator epoch ([`sse_core::GENERATOR_EPOCH`]): which universe
        /// a seed makes. Raised whenever an existing golden answer moves.
        generator_epoch: u32,
        protocol: String,
        harness_version: String,
        draw_algorithm: String,
        ops: Vec<OpInfo>,
        tiers: Vec<TierDef>,
    },
    StackLoaded {
        stack_hash: String,
        flows: Vec<String>,
        publishers: u32,
        fictional_kinds: Vec<String>,
        /// Set when a universe is open and the stack changed: the change is
        /// chronicled, so it moves the state hash and replays.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        adopted: Option<StackAdopted>,
    },
    StackRejected {
        report: String,
        issues: Vec<String>,
    },
    PackFingerprints {
        fingerprints: Vec<String>,
    },
    /// `plan_push`: the plan (`goes`, `comes`, `needs`, `standard`,
    /// `stays`, `whole_only`, `whole`), and with `make` the pack, its
    /// fingerprint and the ids it renamed (old to new), or why it could not
    /// be made.
    PushPlanned {
        #[ts(type = "unknown")]
        plan: serde_json::Value,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(type = "unknown", optional)]
        pack: Option<serde_json::Value>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        fingerprint: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(type = "Record<string, string>", optional)]
        renamed: Option<BTreeMap<String, String>>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        refused: Option<String>,
    },
    UniverseOpened {
        root: String,
        manifest_id: String,
    },
    CallerSet {
        seat: String,
        audience: String,
    },
    Authored {
        event_id: String,
        affected: Vec<String>,
        state_hash: String,
        /// A freely typed tag (`tag.<name>`) the stack did not declare: it
        /// joined the campaign's own tags (TG1).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        declared_tag: Option<String>,
    },
    History {
        events: Vec<EventSummary>,
    },
    StateHash {
        hash: String,
    },
    Derived {
        values: BTreeMap<String, DerivedValue>,
        work_units: u32,
        /// CT1: the kinds the flow's start holds back for this thing, each
        /// with why in words.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        #[ts(as = "Option<BTreeMap<String, String>>", optional)]
        held: BTreeMap<String, String>,
    },
    FlowStarts {
        points: Vec<StartPointRow>,
        flows: Vec<FlowStartsRow>,
        /// The fact an input of a kind reads by itself in a chain of one's
        /// own, where it is not the kind's own name (CT2).
        reads_as: BTreeMap<String, String>,
    },
    OwnChains {
        rows: Vec<OwnRow>,
    },
    StartsPreviewed {
        /// "Stops for 2, starts for 1; then runs for 5 of 14."
        says: String,
        rows: Vec<StartsForRow>,
    },
    Explanation {
        #[ts(type = "unknown")]
        explanation: serde_json::Value,
        fictional: bool,
    },
    Drawn {
        /// The raw u64 as 16 hex digits (JSON numbers cannot hold it exactly).
        hex: String,
        unit: f64,
    },
    BranchOpened {
        branch: String,
    },
    Committed {
        event_id: String,
        state_hash: String,
        /// `commit_look_ahead` with `write_back`: the aged-state event and its star age.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        aged_event: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        aged_at_myr: Option<f64>,
        /// `accept: campaign_now`: the campaign's new now, seconds.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        campaign_now_s: Option<i64>,
        /// `accept: system_age`: what `set_system_age` answers.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        system_age: Option<serde_json::Value>,
    },
    /// `set_system_age`: ages before and after (Myr), the system's age shift,
    /// the authored event, the origin (`origin`: label, birth_gyr, age_gyr,
    /// birth_r_kpc, birth_phi_deg, now_r_kpc, migrated_kpc, sigma_kpc,
    /// feh_gas, feh, composition, unusual?, impossible?, path [[t_gyr, r_kpc,
    /// phi_deg]], why, references) and its event, `impossible` when no origin
    /// fits, and the composition change.
    SystemAgeSet {
        system: String,
        before_myr: f64,
        age_myr: f64,
        shift_myr: f64,
        event_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        origin_event: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        origin: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        impossible: Option<String>,
        /// `{mode, feh_before, feh_after, z_before, z_after, rederive}`.
        #[ts(type = "unknown")]
        composition: serde_json::Value,
        state_hash: String,
    },
    Discarded {
        branch: String,
    },
    JobStarted {
        job: u32,
        total_units: u32,
        cost: Cost,
    },
    JobProgress {
        job: u32,
        done_units: u32,
        total_units: u32,
    },
    JobDone {
        job: u32,
        done_units: u32,
        #[ts(type = "unknown")]
        result: serde_json::Value,
    },
    JobCancelled {
        job: u32,
    },
    Manifest {
        #[ts(type = "unknown")]
        manifest: serde_json::Value,
        manifest_id: String,
    },
    /// The sse-observe `Scene`, unchanged in shape.
    Scene {
        #[ts(type = "unknown")]
        scene: serde_json::Value,
        scene_hash: String,
    },
    /// One JSON record per atom, in id order (see `Request::Atoms`).
    Atoms {
        #[ts(type = "unknown[]")]
        atoms: Vec<serde_json::Value>,
    },
    ScanToggled {
        event_id: String,
        /// The view now in force for the audience at that address.
        view: String,
        state_hash: String,
    },
    /// `known_to`: `value` is `{address, at_s, audiences: [{audience, label,
    /// rung, rung_label, landmark, top, exceptions: [{field, landmark}],
    /// cover: [{field, told}], withheld: [fields not sent with a value], from_s?}]}`.
    KnownTo {
        #[ts(type = "unknown")]
        value: serde_json::Value,
    },
    /// `set_known` and `undo_known`: the one event written (`undo` is its id;
    /// absent when nothing changed) and how many things it changed.
    KnownSet {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        undo: Option<String>,
        changed: u32,
        state_hash: String,
    },
    /// `known_in`: per audience `{audience, label, known, heard_of, gm_only}`.
    KnownCounted {
        bounds: String,
        #[ts(type = "unknown[]")]
        audiences: Vec<serde_json::Value>,
    },
    Granted {
        event_id: String,
        /// The view now in force for the audience at that address (grants and
        /// defaults; tag grants show in scenes).
        view: String,
        state_hash: String,
    },
    LookedAhead {
        branch: String,
        label: String,
        /// The system's address, its star's age now and at the end, Myr.
        system: String,
        now_myr: f64,
        target_myr: f64,
        /// The universe second of the star's birth (a star age t is second
        /// birth + t x 1e6 Julian years). Past 2^53: read it from the digits.
        #[ts(type = "bigint")]
        birth_s: i64,
        /// Beyond this star age, futures are "one plausible future".
        horizon_myr: f64,
        events: Vec<FateEvent>,
        snapshots: Vec<FateSnapshot>,
        /// TP11: every world of the system at each snapshot, its light, warmth
        /// and air; absent when the universe holds no record of them.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(as = "Option<Vec<FateClimate>>", optional)]
        climates: Vec<FateClimate>,
        work_units: u32,
    },
    /// `import_v3`: `facts` maps address to field to `{value, evidence}`;
    /// `report` is the importer's difference report; `reconstructed` has one
    /// record per known system when asked (summary plus the solved run).
    V3Imported {
        universe: String,
        #[ts(type = "unknown")]
        facts: serde_json::Value,
        #[ts(type = "unknown")]
        report: serde_json::Value,
        /// What adopt would put in the campaign record: GM notes, routes,
        /// tags to declare, things hidden from players, credits.
        #[ts(type = "unknown")]
        record: serde_json::Value,
        #[ts(type = "unknown[]")]
        reconstructed: Vec<serde_json::Value>,
    },
    /// `run_formation`: the pipeline's `SystemRun`, the F9 fit when pins were
    /// given (`pinned`: attempt, seed, fit, matches, removed), and one S0
    /// surface envelope per world in orbit order.
    FormationRan {
        system: String,
        pipeline: String,
        #[ts(type = "unknown")]
        run: serde_json::Value,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        pinned: Option<serde_json::Value>,
        #[ts(type = "unknown[]")]
        surfaces: Vec<serde_json::Value>,
    },
    /// `weather`: the data asked for (`want`), the world's label, and which
    /// block made it (`provenance`: block id, version, level, evidence).
    WeatherRead {
        want: String,
        world: String,
        #[ts(type = "unknown")]
        provenance: serde_json::Value,
        #[ts(type = "unknown")]
        data: serde_json::Value,
    },
    /// `read_world_stack`: `source` is `built` (from the body's own results)
    /// or `given`; `held` what the built stack leaves out, in words; `ladder`
    /// is the "above, on and within" strip (`depth`, `text`, `where`, `key`);
    /// `notes` what the atoms computed; `problems` what physics says cannot be
    /// and `invalid` structural faults (each `{at, message}`).
    WorldStackRead {
        body: String,
        source: String,
        #[ts(type = "unknown")]
        stack: serde_json::Value,
        #[ts(type = "unknown[]")]
        ladder: Vec<serde_json::Value>,
        notes: Vec<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(optional, as = "Option<Vec<String>>")]
        held: Vec<String>,
        #[ts(type = "unknown[]")]
        problems: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        invalid: Vec<serde_json::Value>,
    },
    /// `read_light`: `source` is `fixture:<name>` or `given`; `table` is the
    /// band set, visible slices and line table in force; each of `bodies` is
    /// `sse_light::emit::BodyLight` (address, name, facts, light: description,
    /// bands, visible_slices, total_w, samples, peak_m).
    LightRead {
        source: String,
        #[ts(type = "unknown")]
        table: serde_json::Value,
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
    },
    /// `bake`: `table` is `sse_physics::table::Table` (`sse.table/1`);
    /// `kept` says it came from the kernel's cache.
    Baked {
        #[ts(type = "unknown")]
        table: serde_json::Value,
        kept: bool,
    },
    /// `read_light_paths`: each of `paths` is `sse_light::paths::LightPaths`;
    /// `bend_table`, when asked, is `{ hash, rows, cols, row_length,
    /// far_bend, flat }` with `flat` as `sse_gravity::BendTable::flat` lays it
    /// out; past its edge a ray is turned by `far_bend` / b, b in
    /// gravitational radii (the block `sse.gravity.weak_bend`).
    LightPathsRead {
        source: String,
        #[ts(type = "unknown[]")]
        paths: Vec<serde_json::Value>,
        #[ts(optional, type = "unknown")]
        #[serde(default, skip_serializing_if = "Option::is_none")]
        bend_table: Option<serde_json::Value>,
    },
    /// `detect`: each of `detections` is `sse_sense::Detection` (target by
    /// sensor, in order); `radar` is `sse_sense::RadarRanges` when asked.
    Detected {
        #[ts(type = "unknown[]")]
        detections: Vec<serde_json::Value>,
        #[ts(optional, type = "unknown")]
        radar: Option<serde_json::Value>,
    },
    /// `read_air_optics`: each of `airs` is `sse_light::air::AirOptics`.
    AirOpticsRead {
        #[ts(type = "unknown[]")]
        airs: Vec<serde_json::Value>,
    },
    /// `light_through_gas`: each of `passages` is `{ passed, colour_in,
    /// colour_out }` with `sse_light::gas::Passed` and
    /// `sse_light::colour::Colour`.
    GasPassed {
        #[ts(type = "unknown[]")]
        passages: Vec<serde_json::Value>,
    },
    /// `age_pair`: `line` is `sse_time::pair::PairLine`.
    PairAged {
        #[ts(type = "unknown")]
        line: serde_json::Value,
    },
    /// `read_neutron_star`: `neutron_star` is `sse_time::neutron_star::NeutronStarRead`.
    NeutronStarRead {
        #[ts(type = "unknown")]
        neutron_star: serde_json::Value,
    },
    /// `read_white_dwarf`: `white_dwarf` is `sse_time::white_dwarf::WhiteDwarfRead`.
    WhiteDwarfRead {
        #[ts(type = "unknown")]
        white_dwarf: serde_json::Value,
    },
    /// `read_novae`: `novae` is `sse_time::pair::NovaRead`.
    NovaeRead {
        #[ts(type = "unknown")]
        novae: serde_json::Value,
    },
    /// `pair_flow`: each of `flows` is one pair's flow at the date.
    PairFlowed {
        #[ts(type = "unknown")]
        flows: serde_json::Value,
    },
    /// `read_bows`: each of `items` is `sse_light::bows::Bows`.
    BowsRead {
        #[ts(type = "unknown[]")]
        items: Vec<serde_json::Value>,
    },
    /// `read_scattering`: each of `items` is `sse_light::scatter::Scattering`.
    ScatteringRead {
        #[ts(type = "unknown[]")]
        items: Vec<serde_json::Value>,
    },
    /// `read_shadow_light`: each of `items` is `sse_light::shadow::ShadowLight`.
    ShadowLightRead {
        #[ts(type = "unknown[]")]
        items: Vec<serde_json::Value>,
    },
    /// `read_eclipse`: each of `items` is `sse_light::eclipse::Eclipse`.
    EclipseRead {
        #[ts(type = "unknown[]")]
        items: Vec<serde_json::Value>,
    },
    /// `describe_star`: `sse_formation::describe::Description` (the phase
    /// now with teff_k, luminosity_w and radius_m; each phase's ages in
    /// years; the remnant; the mass walls; notes and sources).
    StarDescribed {
        #[ts(type = "unknown")]
        star: serde_json::Value,
    },
    /// `star_zones`: `{lines: [{key, name, temperature_k, au}], water_zone:
    /// {inner_au, outer_au, inner, outer, teff_fitted, outside_fits},
    /// notes, references}` (`zones.rs`).
    ZonesRead {
        #[ts(type = "unknown")]
        zones: serde_json::Value,
    },
    /// `fog_of_war`: each of `seats` is `{seat, sensors, noticed_to_m?,
    /// marks}` with `sse_sense::fog::Mark`.
    FogRead {
        #[ts(type = "unknown[]")]
        seats: Vec<serde_json::Value>,
    },
    /// `read_limb`: each of `discs` is `{ points, references }` with
    /// `sse_light::limb::LimbPoint`.
    LimbRead {
        #[ts(type = "unknown[]")]
        discs: Vec<serde_json::Value>,
    },
    /// `effect_at_range`: each of `effects` is `sse_sense::reach::Effect`.
    EffectsAtRange {
        #[ts(type = "unknown[]")]
        effects: Vec<serde_json::Value>,
    },
    /// `hazard_map`: each of `maps` is `sse_hazard::HazardMap`.
    HazardMaps {
        #[ts(type = "unknown[]")]
        maps: Vec<serde_json::Value>,
    },
    /// `read_spectrum`: each of `spectra` is `sse_light::observe::Spectrum`.
    SpectrumRead {
        #[ts(type = "unknown[]")]
        spectra: Vec<serde_json::Value>,
    },
    /// `read_activity`: each of `stars` is `{ activity, moment, flares? }`
    /// with `sse_activity::Activity`, `Moment` and `Flares`.
    ActivityRead {
        #[ts(type = "unknown[]")]
        stars: Vec<serde_json::Value>,
    },
    /// `read_light_curve`: each of `stars` is `{ address, pulsation, now,
    /// light_now, light_curve, samples? }` with `sse_activity::pulse`'s
    /// `Pulsation`, `Now` and `LightNow`.
    LightCurveRead {
        #[ts(type = "unknown[]")]
        stars: Vec<serde_json::Value>,
    },
    /// `read_field`: each of `bodies` is `sse_field::FieldRead` (obstacle
    /// candidates and winner, flaring, host bubble, induced layers, why,
    /// stand-ins, references).
    FieldRead {
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
    },
    /// `read_composition`: each of `bodies` is `sse_surface::composition::Composition`
    /// (bulk materials, separation strength, elements heaviest first with
    /// reservoirs at Survey, stand-ins).
    CompositionRead {
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
    },
    /// `small_body` and `make_small_body`: `body` (sse-small `Member`:
    /// address, cloud, kind, rank, orbit, mass_kg, diameter_km,
    /// bulk_density_kg_m3, makeup, temperature_k, type_label, type_why,
    /// structure, pair, spin_hours, barrier_hours, yorp_strength, figure
    /// {kind, axes_m, lobes, relief, q}, albedo, weathering, history, facts),
    /// or `notables` (each a `Member` with `why`).
    SmallBodyIs {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        body: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown[]")]
        notables: Option<Vec<serde_json::Value>>,
    },
    /// `belt_members`: `belt` {cloud, kind, mass_kg, taken_kg (by bodies kept
    /// from it), left_kg, over_1km, largest_km, kept [address], members [a
    /// sse-small `Member`, as `small_body`, with `kept`]}.
    BeltMembers {
        #[ts(type = "unknown")]
        belt: serde_json::Value,
    },
    /// `comets_near`: `near` {at_s, within_m (where their ice wakes), comets
    /// [sse-small `Comet` {address, cloud, came (new, caught, handed),
    /// sent_by, diameter_km, nearest_m, a_m, e, i_deg, node_deg, peri_deg,
    /// period_s, first_s, ends_s} with last_s and next_s (nearest the star),
    /// distance_m, here, kept, facts (the record it would be kept with),
    /// body (its `Member`)}], supplies [{cloud, came,
    /// in_cloud, a_century, fill_from_m, sent_by}], passes [{id, at_s,
    /// distance_m, speed_m_s, mass_kg, by_hand, reaches_m (none: no deeper
    /// than the galaxy does)}]}.
    CometsNear {
        #[ts(type = "unknown")]
        near: serde_json::Value,
    },
    /// `comet_light`: `comet` {body, star, r_m and v_m_s (from the star, the
    /// system's frame), activity (sse-small `Activity`), glow_nm {what glows:
    /// [[nm, share]]}, puffs [{of, at_m (from the body), spread_m2 (covariance xx yy zz
    /// xy xz yz), light (dust: candela for a lux of starlight at the body;
    /// what glows: watts all ways)}], each_time_round {gas_kg, dust_kg,
    /// layer_m}}.
    CometLit {
        #[ts(type = "unknown")]
        comet: serde_json::Value,
    },
    /// `ring_structure`: `ring` (sse-small `RingSystem`: inner_m, outer_m,
    /// mass_kg, j2, variant, zones [{name?, inner_m, outer_m, mass_kg, tau,
    /// tau_range?, sigma_kg_m2, albedo, rgb, dark_share, contaminant, cause
    /// {kind, sculptor?, m?}, assumed}], marks [{kind, sculptor, m, r_m,
    /// half_width_m, ratio, depth, wave_lambda_m?, damping_m?, edge_wave_m?,
    /// edge_amplitude_m?}], profile {lo_m, hi_m, tau [], zone []}, why []).
    RingStructureIs {
        #[ts(type = "unknown")]
        ring: serde_json::Value,
    },
    /// `read_inventory`: each of `bodies` is a world's address, mass and
    /// kinds (id, matter, reach, kg, per_kg, by_reservoir, note), with
    /// stand-ins.
    InventoryRead {
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
    },
    /// `read_photometry`: each of `stars` is `sse_light::photometry::Photometry`
    /// (magnitudes per band with extinction, colours with excess); `references`
    /// cite the magnitude system, band table, extinction curve and Planck's law.
    PhotometryRead {
        #[ts(type = "unknown[]")]
        stars: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        references: Vec<serde_json::Value>,
    },
    /// `survey_planets`: `result` is `sse_survey::SurveyResult` (findings
    /// per planet and method with verdict, signal to noise, measured values
    /// and why; the addresses found; references).
    PlanetsSurveyed {
        #[ts(type = "unknown")]
        result: serde_json::Value,
    },
    /// `read_nebulae`: each of `nebulae` is `sse_nebula::Descriptor`;
    /// `absent` lists the addresses asked about that do not exist at `at_s`.
    NebulaeRead {
        at_s: f64,
        #[ts(type = "unknown[]")]
        nebulae: Vec<serde_json::Value>,
        absent: Vec<String>,
    },
    /// `adopt`: the events written (the first carries the report), the
    /// systems adopted and the number of facts.
    Adopted {
        events: Vec<String>,
        systems: Vec<String>,
        facts: u32,
        state_hash: String,
        /// GZ13: the star slot each adopted system was given (as
        /// `star_slot`), or `{system, star: null, why}` when none could be.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(type = "unknown[]", optional)]
        places: Vec<serde_json::Value>,
        /// A V3 adoption: what went into the campaign record beside the
        /// facts (notes, links, tags, hidden), by count, and anything that
        /// could not be written, in words.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(type = "unknown", optional)]
        record: Option<serde_json::Value>,
    },
    /// `life_view`: `source` is `fixture:<name>` (or the body's address).
    /// `held`: for a body, what was held at today's value or left out, in words.
    LifeViewed {
        source: String,
        #[ts(type = "unknown")]
        view: serde_json::Value,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        held: Vec<String>,
    },
    /// `export_chronicle`: a JSON document to save as is
    /// (`format` `sse.chronicle-export/1`).
    ChronicleExported {
        #[ts(type = "unknown")]
        export: serde_json::Value,
    },
    /// `audience_copy`: `copy` to send as it is (whole, or with `since`
    /// what changed), the `head` it adds up to and how many parts it has.
    CopyMade {
        head: String,
        parts: u32,
        #[ts(type = "unknown")]
        copy: serde_json::Value,
        /// The campaign's own pictures its tags carry (`asset:<id>`), only
        /// for the tags in the copy: the bytes go beside it (TG16).
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(optional, as = "Option<Vec<String>>")]
        images: Vec<String>,
    },
    /// `take_copy`: the copy now held, and the worlds on it whose faces may
    /// be drawn (nothing a face shows is kept from this audience). `touched`
    /// names the scopes of state that changed with it, as an op's `touches`.
    CopyTaken {
        root: String,
        head: String,
        state_hash: String,
        faces: Vec<String>,
        touched: Vec<String>,
    },
    /// `import_chronicle`: the reopened universe. `stack_matches` says whether
    /// the loaded pack stack is the one the export was made on.
    ChronicleImported {
        root: String,
        events: u32,
        head: String,
        state_hash: String,
        manifest_id: String,
        stack_matches: bool,
        /// The build that wrote the export (absent from exports made before
        /// builds had ids).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        made_build: Option<String>,
        /// The generator epoch the export was written under. Older than this
        /// kernel's: the campaign meets newer physics, and the app offers
        /// "keep as it was, or update" (docs/determinism.md). Newer: this
        /// build is older than the one that wrote it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        made_epoch: Option<u32>,
    },
    /// `galaxy_chart`: `{halo, key, halo_mass_msun, morphology, barred,
    /// t_start_gyr, now_gyr, at_gyr, now, history, active_nuclei,
    /// sun_radius_kpc, disc_kpc, arms (its own, may be empty), arm_contrast,
    /// arm_pitch_deg, bar_half_kpc, bar_angle_deg, rings, core_collapse_per_century, ia_per_century,
    /// green_bands, epochs, place, rotation_curve {structure, points, at_sun,
    /// dark_density_at_sun_msun_pc3, v_max_kms, r_v_max_kpc}, model}`.
    GalaxyCharted {
        #[ts(type = "unknown")]
        chart: serde_json::Value,
    },
    /// `galaxy_aftermath`: `{address, label, marks, torn?, tails?}`
    /// (GE7), each mark as in a galaxy chart's assembly.
    GalaxyAftermathRead {
        #[ts(type = "unknown")]
        aftermath: serde_json::Value,
    },
    /// `galaxy_motion`: `{address, satellites, strands, least_kpc, turns}` (GE3b,
    /// galaxy_light.rs `motion`).
    GalaxyMotionRead {
        #[ts(type = "unknown")]
        motion: serde_json::Value,
    },
    /// `galaxy_tails`: `{address, meetings: [{with, fate, ends_s, stars_msun,
    /// passes, discs}]}` (GH6, galaxy_light.rs `tails`), each disc with the
    /// `dwarfs` its tails made; no meetings where no companion was heavy enough.
    GalaxyTailsRead {
        #[ts(type = "unknown")]
        tails: serde_json::Value,
    },
    /// `galaxy_spin`: `{address, turning_unit, history: [{at_s, halo_spin?,
    /// disc_kpc?, against?, halo_axis, disc_axis, turning: {halo, hot, gas,
    /// disc, bulge, remains, out, orbits}}], companions: [{from, fell_s, share,
    /// brought, axis, arrived}]}` (AM1, galaxy_spin.rs), the last row now.
    GalaxySpinRead {
        #[ts(type = "unknown")]
        spin: serde_json::Value,
    },
    /// `scene_node`: `{address, kind, home, at_s, extent_kpc, summary,
    /// shape_kpc, dust, dark, closure, units, references, children?, paths?}`
    /// (galaxy_light.rs).
    SceneNoded {
        #[ts(type = "unknown")]
        node: serde_json::Value,
    },
    /// `web_slice`: `{t_gyr, z, now_gyr, slice, model}` (`slice` is sse-cosmos's
    /// `Slice`), or with `cube` `{t_gyr, z, now_gyr, volume, model}` (`volume`
    /// is sse-cosmos's `Volume`), or with `haloes` too `{t_gyr, z, now_gyr,
    /// centre, extent, galaxies, galaxy_floor_msun, model}` (`galaxies` is a
    /// list of sse-cosmos's `WebGalaxy`).
    WebSliced {
        #[ts(type = "unknown")]
        web: serde_json::Value,
    },
    /// `window_view`: sse-nav's `WindowView` (`seen`: lon/lat, distance,
    /// angular diameter, magnitude, phase, lit fraction, detected, resolved,
    /// light time, why; `sensor`; `missed`; `model`), plus `frame` (as
    /// `resolved_system`'s; null for an inline system with no `system` or
    /// no open universe).
    /// `sift`: hits best first (`sifter`, `label`, `subject`, `evidence`
    /// [{address, field, value, event}], `significance` {score, persistence_s,
    /// reach, reversibility, rarity_p, components}), the sifters run, the scope.
    /// With an `audience`, `skipped` names the sifters not run for it.
    Sifted {
        scope: String,
        sifters: Vec<String>,
        #[ts(type = "unknown")]
        hits: serde_json::Value,
        #[ts(optional)]
        #[serde(default, skip_serializing_if = "Option::is_none")]
        audience: Option<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        skipped: Vec<String>,
    },
    WindowViewed {
        #[ts(type = "unknown")]
        view: serde_json::Value,
    },
    /// `plan_route`: sse-nav's `RoutePlan` (`candidates` best first by the
    /// preference, each with burns, days, Δv, propellant and reserve, peak g,
    /// dose, solar-storm chance, peak flux, delays, hazards, difficulty with
    /// reasons and a track; `refused` with why; `drift` for ways out).
    RoutePlanned {
        #[ts(type = "unknown")]
        plan: serde_json::Value,
    },
    /// `ship_at_world`: `{system, ship, worlds (body, name, gravity_m_s2,
    /// orbit_m_s, escape_m_s, v_inf_m_s, arrival, air?, checks (id, words,
    /// verdict safe|risky|dangerous|not-here, figures, dangers (id, subject,
    /// role, figure, limit, unit, ratio, level, chance {p, basis}, if_wrong,
    /// effects, why), would_pass, why)), model}`.
    ShipAtWorldRead {
        #[ts(type = "unknown")]
        report: serde_json::Value,
    },
    /// `jump_map`: `report {system, rule (the FTL rule as read), map {t_s, keepouts
    /// (body, name, centre_m, radius_m), points (body, name, what, at_m,
    /// within_m), gates, gravity ([m_s2, above]), anywhere, words}}`; positions
    /// are metres from the star in NAV's frame.
    JumpMapped {
        #[ts(type = "unknown")]
        report: serde_json::Value,
    },
    /// `surface_frames`: `{body, label, source, at_s?, frames (version, detail,
    /// epoch_myr, grid {n, cells}, dirs (x y z per cell), frames (t_myr,
    /// sea_level_m, plate, continental, elevation_m, vent, arc, ridge, ice_m, temp_k,
    /// rain_m_yr, runoff_m_yr, why), events (t_myr, kind, text, dir?,
    /// plates?, radius_km?, diameter_km?, why), pending, why)}`.
    FramesMade {
        #[ts(type = "unknown")]
        frames: serde_json::Value,
    },
    /// `record_caves`: `{body, at_s?, caves: [{id, record, name, rock, lat_deg, lon_deg, ground_m, depth_m, length_m,
    /// deepest_pit_m, widest_hall_m, one_in, stream_m3_s, liquid, parts (id, kind, points (lat_deg, lon_deg, x_m, y_m,
    /// floor_m), half_m, high_m, open), falls (part, lat_deg, lon_deg, x_m, y_m, top_m, foot_m), cause, label}]}`.
    RecordCavesFound {
        #[ts(type = "unknown")]
        found: serde_json::Value,
    },
    /// `survey_caves`: `{body, label, source, at_s?, caves (version, lat_deg,
    /// lon_deg, radius_km, level, spacing_m, fields, passages (id, field,
    /// length_km, width_m, roof_m, depth_m, nodes (lat, lon, x_m, y_m,
    /// ground_m, floor_m, entrance?), segments (from, to, length_m, width_m,
    /// height_m, roofed, open?), entrances, speculative, cause), why)}`.
    CavesSurveyed {
        #[ts(type = "unknown")]
        caves: serde_json::Value,
    },
    /// `read_ground_character`: `{body, label, source, at_s?, version,
    /// floor_m, airless, liquid?, tiles (key, samples, spacing_m, crater_d_m,
    /// hash, packed channels or plain arrays), points (lat_deg, lon_deg,
    /// sample, character, why), landforms? (seed_text, table_hash, classes,
    /// landforms (row, shape, x_m, y_m, lat_deg, lon_deg, size_m, height_m,
    /// facing_rad, softness, cell, class), counts)}`.
    GroundRead {
        #[ts(type = "unknown")]
        ground: serde_json::Value,
    },
    /// `read_dams`: `{body, label, source, liquid?, gravity_m_s2, dams}`,
    /// each dam `{wall ([lat_deg, lon_deg] each), length_m, crest_m, foot_m,
    /// foot ([lat_deg, lon_deg]), river? (flow_m3_s, fall), lake?}` and each
    /// lake `{level_m, spills, runs_on, area_m2, volume_m3, deepest_m,
    /// reaches_m, middle ([lat_deg, lon_deg]), cell_m, rows ([row, first,
    /// last]: cells north and east of the middle), holds? (filling_time_s?,
    /// foot_pressure_pa, push_n_m, fall_w)}`; `why` where there is none.
    DamsRead {
        #[ts(type = "unknown")]
        dams: serde_json::Value,
    },
    /// `read_living_cover`: `{body, label, source, at_s?, version, land_life,
    /// supposed, look? (colours, kinds, light, gravity_m_s2, air_kg_m3,
    /// wind_m_s, locked, canopy_max_m), tiles (key, samples, packed channels
    /// or plain arrays), points (lat_deg, lon_deg, cover, biome, input, why),
    /// why}`.
    LivingRead {
        #[ts(type = "unknown")]
        living: serde_json::Value,
    },
    /// `plan_descent`: `{body, label, source, at_s?, lander, entry, site
    /// (level, spacing, height, slope, local slope, roughness, relief,
    /// under_liquid, ok, why), air_at_site, gravity_m_s2, hazards (kind,
    /// level, why), verdict, descent (outcome, events, telemetry)}`.
    DescentPlanned {
        #[ts(type = "unknown")]
        descent: serde_json::Value,
    },
    /// `float_craft`: `{body, label, at_s?, liquid (name, density_kg_m3, gravity_m_s2, depth_m), level_m,
    /// afloat (result: floats, aground or sinks, density_kg_m3, rests, why), rest, ballast, rides?, hit?,
    /// settling?}`.
    CraftFloated {
        #[ts(type = "unknown")]
        float: serde_json::Value,
    },
    /// `plan_ascent`: `{body, label, source, at_s?, rocket, mass_kg, site,
    /// air_at_pad, gravity_m_s2, radius_m, spin_m_s, heading_deg, hazards,
    /// verdict (orbit, short-of-orbit, stays-on-the-pad), ascent (outcome,
    /// events, telemetry, dropped)}`.
    AscentPlanned {
        #[ts(type = "unknown")]
        ascent: serde_json::Value,
    },
    /// `plan_visit`: `{body, label, can (yes, no, unknown), words, orbit_m, comes_down_with_kg,
    /// landed_with_kg?, leaves_with_kg?, back_with_kg?, needs_kg?, holds_kg?, down, up?}`: `down` is `plan_descent`'s answer and
    /// `up` `plan_ascent`'s, without the flights moment by moment.
    VisitPlanned {
        #[ts(type = "unknown")]
        visit: serde_json::Value,
    },
    /// `plan_hop`: `{body, label, source, at_s?, craft, from, gravity_m_s2,
    /// radius_m, reserve}`, and with a place to go to `{to, distance_km,
    /// heading_deg, spin_m_s, hazards, verdict (landed, landed-on-a-bad-site,
    /// caught, missed-the-arms, ground-in-the-way, short, stays-on-the-ground, hard-landing, crash,
    /// out-of-fuel, burned-up), fill (put_in_kg, burns_kg, reserve; null when
    /// its tanks are too small), hop (outcome, events, telemetry), leg
    /// (duration_s, state: a flight-log hop, ready for `commit_flight`)}`, without
    /// one `{reach (distance_km, anywhere, propellant_kg)}`. Asked to come back
    /// too: `fill_back` in place of `fill` (what to put in for both trips), and
    /// when it gets there `back (cargo_kg, propellant_kg aboard as it sets out,
    /// heading_deg, hazards, verdict, hop, leg)`; without a place `reach_back`.
    HopPlanned {
        #[ts(type = "unknown")]
        hop: serde_json::Value,
    },
    /// `survey_surface`: `{body, label, source (fixture:<name>, formation, v3
    /// or facts), version, epoch_myr, at_s?, stages, envelope, deposit_kinds,
    /// climate?, air?, deposits?, deposits_total?, built?, built_kinds?, applied?, register? (with features_total),
    /// aerostat? or aerostat_refused, tiles, refused}`. A giant has no layers
    /// or register.
    SurfaceSurveyed {
        #[ts(type = "unknown")]
        survey: serde_json::Value,
    },
    /// `read_eruptions`: the plumes standing at the date, the lava floors,
    /// how hot the bare lava and the crust over the rest are, and between
    /// which dates (seconds from the one asked) the same plumes stand.
    EruptionsRead {
        #[ts(type = "number")]
        at_s: i64,
        erupted_w: f64,
        lava_k: f64,
        crust_k: f64,
        plumes: Vec<Eruption>,
        floors: Vec<LavaFloor>,
        /// Vents that throw plumes but rest at the date.
        resting: u32,
        /// How long before and after the date the same plumes stand, s; none
        /// where nothing here ever changes.
        #[ts(optional)]
        holds_s: Option<[f64; 2]>,
        why: Vec<String>,
    },
    /// `add_note`: the note's event and who it is for (send the event to
    /// ordinary seats of these audiences only; the GM sees every note).
    NoteAdded {
        note_id: String,
        #[ts(type = "\"everyone\" | \"gm\" | string[]")]
        audience: serde_json::Value,
        /// The universe state hash: record activity never changes it.
        state_hash: String,
        /// The record's own hash (GM only).
        record_hash: String,
    },
    /// `set_kept`: the change's id, the value before (null: none) and both hashes.
    KeptSet {
        change_id: String,
        #[ts(type = "unknown")]
        previous: serde_json::Value,
        state_hash: String,
        record_hash: String,
    },
    Transferred {
        kind: String,
        kg: f64,
        /// Natural, extracted, stock and held kilograms after the move.
        #[ts(type = "unknown")]
        from: serde_json::Value,
        #[ts(type = "unknown")]
        to: serde_json::Value,
        change_ids: Vec<String>,
        state_hash: String,
        record_hash: String,
    },
    ActorAdded {
        address: String,
        state_hash: String,
        record_hash: String,
    },
    /// `record`: notes `{id, subjects, at_s, text, tags?, by, audience,
    /// tier?, supersedes?, narrative?}`, kept values `{kind, value, kept_by?,
    /// orphan?, describes?, unit?, history: [{event, at_s, value, writer,
    /// reason?, delta?}]}` and actors `{address, name, kind}`.
    RecordRead {
        address: String,
        #[ts(type = "unknown[]")]
        notes: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        kept: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        actors: Vec<serde_json::Value>,
    },
    /// `hold`: the holding as stored.
    Held {
        holding_id: String,
        #[ts(type = "unknown")]
        holding: serde_json::Value,
        record_hash: String,
    },
    /// `holdings`: the answers, one per place (none for bare paper; only
    /// `place` itself without `inside`); `changes` (with `history`) every
    /// holding there by date.
    HoldingsListed {
        layer: String,
        #[ts(type = "unknown[]")]
        holdings: Vec<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(optional, type = "unknown[]")]
        changes: Vec<serde_json::Value>,
    },
    /// `set_link`: the link as stored.
    LinkSet {
        link: String,
        event_id: String,
        #[ts(type = "unknown")]
        record: serde_json::Value,
        record_hash: String,
    },
    /// `links_in`: each link with its travel part (`nav`) as an object.
    LinksListed {
        #[ts(type = "unknown[]")]
        links: Vec<serde_json::Value>,
    },
    /// `keep_design`: the design's address and the event.
    DesignKept {
        address: String,
        event_id: String,
        state_hash: String,
    },
    /// `designs`: each `{id, name, design, since_s, until_s?, writer, source?, event}`, `design` as an object.
    DesignsListed {
        #[ts(type = "unknown[]")]
        designs: Vec<serde_json::Value>,
    },
    /// `set_light`: the light as stored.
    LightSet {
        light: String,
        event_id: String,
        #[ts(type = "unknown")]
        record: serde_json::Value,
        record_hash: String,
    },
    /// `lights_in`: each light as stored.
    LightsListed {
        #[ts(type = "unknown[]")]
        lights: Vec<serde_json::Value>,
    },
    /// `set_groundwork`: its address.
    GroundworkSet {
        groundwork: String,
        event_id: String,
        record_hash: String,
    },
    /// `groundworks_on`: each as told to the audience.
    GroundworksListed {
        #[ts(type = "unknown[]")]
        groundworks: Vec<serde_json::Value>,
    },
    /// `set_tech`: the event's id.
    TechSet {
        change_id: String,
        record_hash: String,
    },
    /// `tech_of`: `{level?: [n, said], gained, lost, holds: [advance ids]}`.
    TechRead {
        holder: String,
        #[ts(type = "unknown")]
        tech: serde_json::Value,
    },
    /// `tech_reading`: the availability reading.
    TechAvailability {
        holder: String,
        #[ts(type = "unknown")]
        reading: serde_json::Value,
    },
    /// `check_part`: `{part, name, kind, verdict, fuel, figures, judged,
    /// balances, unchecked, shape, year, rules, where?}`.
    PartChecked {
        #[ts(type = "unknown")]
        check: serde_json::Value,
    },
    /// `check_set`: `{pack, counts, fictional_physics, parts, designs, problems}`.
    SetChecked {
        #[ts(type = "unknown")]
        check: serde_json::Value,
    },
    /// `disclosures`: `items` are `{subject, notes?: [{id, at_s, text, tags?,
    /// by, links?}], kept?: [{field, value?, band?}]}`, where `kept` holds the
    /// record's facts the view shows (kept values, an actor's name and kind);
    /// `stream_hash` lets the seat check it received this exactly.
    Disclosed {
        audience: String,
        at_s: i64,
        #[ts(type = "unknown[]")]
        items: Vec<serde_json::Value>,
        stream_hash: String,
    },
    /// `rules_step`: `report` is `{at_s, passes: [[{rule, subject, observer?,
    /// cause?, fired, outcome, written: [{chronicle, event, effect}]}]], limit?}`.
    RulesStepped {
        #[ts(type = "unknown")]
        report: serde_json::Value,
        state_hash: String,
        record_hash: String,
    },
    /// `rules_pending`: `[{id, rule, subject, observer?, at_s, effects, explain}]`.
    RulesPending {
        #[ts(type = "unknown[]")]
        proposals: Vec<serde_json::Value>,
    },
    /// `rules_decide`: what the yes wrote (empty for a no).
    RulesDecided {
        #[ts(type = "unknown[]")]
        written: Vec<serde_json::Value>,
        state_hash: String,
        record_hash: String,
    },
    RulesPolicySet {
        event_id: String,
        record_hash: String,
    },
    /// `rules`: each rule `{id, pack, phase, when, effects, approval, explain}`, and the trail.
    RulesListed {
        #[ts(type = "unknown[]")]
        rules: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        trail: Vec<serde_json::Value>,
    },
    /// `intents`: `kinds` `[{kind, meaning, fields, subject?, valid?, never_auto?, pack, applied_by}]`,
    /// `seats` (the plan in force) and `pending` `[{id, seat, intent, at_s}]`.
    IntentsListed {
        #[ts(type = "unknown[]")]
        kinds: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        seats: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        pending: Vec<serde_json::Value>,
    },
    SeatsSet {
        event_id: String,
        record_hash: String,
    },
    /// `send_intent`: `decision` `{action: apply | ask_gm | refuse, reason?}`;
    /// `applied_by` `kernel` (with the request's response in `applied`),
    /// `record` (`intent.<kind>` written) or `session` (the session applies
    /// it); `proposal` when it waits for the GM.
    IntentSent {
        #[ts(type = "unknown")]
        decision: serde_json::Value,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        applied_by: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        proposal: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        applied: Option<serde_json::Value>,
    },
    /// `intent_decide`: the answer's event, the intent, and what a yes applied.
    IntentDecided {
        event_id: String,
        seat: String,
        #[ts(type = "unknown")]
        intent: serde_json::Value,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        applied_by: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        applied: Option<serde_json::Value>,
    },
    /// `templates`: `[{id, kind, label, facts?, kept?, tags?, programs?, explain?, pack, version}]`.
    TemplatesListed {
        #[ts(type = "unknown[]")]
        templates: Vec<serde_json::Value>,
    },
    /// `create`: the new address, its universe event and the kept values' record events.
    Created {
        address: String,
        event_id: String,
        kept: Vec<String>,
        state_hash: String,
        record_hash: String,
    },
    Retired {
        event_id: String,
        state_hash: String,
    },
    /// `preview_tree`: `before` and `after` trees and the addresses that changed.
    TreePreviewed {
        #[ts(type = "unknown")]
        before: serde_json::Value,
        #[ts(type = "unknown")]
        after: serde_json::Value,
        changed: Vec<String>,
    },
    /// `split_construct`: the new construct's address.
    ConstructSplit {
        address: String,
        event_id: String,
        state_hash: String,
    },
    /// `mount_construct` and `release_construct`: the mount made or ended
    /// (`{on, place, bond, lines, port?, own_port?, bay?, along_m?,
    /// clock_deg?, stand_off_m?, push_m_s?, docked?}`), the compound the
    /// carrier is in after the event (`{root, members: [{address, depth,
    /// mount?, mass_kg?}], mass_kg, mass_unknown}`), and notes on what could
    /// not be checked. When either construct has a flight log, the release
    /// or capture is written there too (CM2): `logged` lists the entries.
    ConstructMounted {
        address: String,
        #[ts(type = "unknown")]
        mount: serde_json::Value,
        #[ts(type = "unknown")]
        compound: serde_json::Value,
        notes: Vec<String>,
        /// CM2: the flight-log entries written (the carrier's split or join event, the carried construct's piece).
        logged: Vec<String>,
        event_id: String,
        state_hash: String,
    },
    ConstructReleased {
        address: String,
        #[ts(type = "unknown")]
        mount: serde_json::Value,
        #[ts(type = "unknown")]
        compound: serde_json::Value,
        notes: Vec<String>,
        /// CM2: the flight-log entries written (the carrier's split or join event, the carried construct's piece).
        logged: Vec<String>,
        event_id: String,
        state_hash: String,
    },
    /// `point_construct`: the heading it now holds.
    ConstructPointed {
        address: String,
        #[ts(type = "unknown")]
        heading: serde_json::Value,
        event_id: String,
        state_hash: String,
    },
    /// `craft_limits`: `{push_m_s2, own_push_m_s2, rated_m_s2, breaks_m_s2,
    /// joints: [{key, on, name, on_name, load_n, strength_n, share, breaks_m_s2}]}`,
    /// the joint nearest its limit first.
    CraftLimitsAre {
        #[ts(type = "unknown")]
        limits: serde_json::Value,
    },
    /// `doors_of`: each door's part (`key`, `part`), how it `stands` (`{open,
    /// moving?: {to_open, there_s}}`), whether it opens for `visitors`, whether its part `turns` by itself now,
    /// how long it takes (`takes_s`) and, asked for a visitor, its `fit` (`{goes: in | part | no, out_m, wants_m, holds}` or null).
    DoorsAre {
        address: String,
        #[ts(type = "unknown[]")]
        doors: Vec<serde_json::Value>,
    },
    /// `ask_door`: whether it does as asked, when it is done, and why not.
    DoorAsked {
        address: String,
        door: String,
        granted: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        there_s: Option<i64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        why: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        state_hash: String,
    },
    /// `destroy_craft`: what was left, and what was let go first.
    CraftBroken {
        address: String,
        #[ts(type = "unknown")]
        broken: serde_json::Value,
        let_go: Vec<String>,
        notes: Vec<String>,
        event_id: String,
        state_hash: String,
    },
    /// `amend_break`: whether it is still broken up.
    BreakAmended {
        address: String,
        broken: bool,
        event_id: String,
        state_hash: String,
    },
    /// `line_construct`: the pair's figures once the change is made: line out,
    /// how far apart, turns a minute, what is felt aboard each, and the pull
    /// on the line beside the most it can hold.
    LineWorked {
        address: String,
        #[ts(type = "unknown")]
        figures: serde_json::Value,
        notes: Vec<String>,
        event_id: String,
        state_hash: String,
    },
    /// `staging_dv`: per stage `{dv_m_s, start_kg, burnout_kg, dropped_kg,
    /// construct?}`, the sum, the block each stage ran, and notes.
    StagingWorked {
        #[ts(type = "unknown[]")]
        stages: Vec<serde_json::Value>,
        dv_m_s: f64,
        block: String,
        notes: Vec<String>,
    },
    /// `transfer_propellant`: the kept level each side holds after
    /// (`{address, t}`), the constructs whose mounts it crossed, the whole
    /// mass moved with it (0 when neither has a `construct.mass`), the
    /// record changes and the universe event (absent when no mass moved).
    PropellantTransferred {
        kind: String,
        t: f64,
        #[ts(type = "unknown")]
        from: serde_json::Value,
        #[ts(type = "unknown")]
        to: serde_json::Value,
        crossed: Vec<String>,
        mass_kg: f64,
        change_ids: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        state_hash: String,
        record_hash: String,
    },
    /// `join_constructs`.
    ConstructsJoined {
        how: String,
        event_id: String,
        state_hash: String,
    },
    /// `programs`: `programs: [{id, label, params, start, states, budget, explain, pack}]`,
    /// `limit`, and `running: [{address, program, seat, state, since_s}]`.
    ProgramsListed {
        #[ts(type = "unknown[]")]
        programs: Vec<serde_json::Value>,
        limit: u32,
        #[ts(type = "unknown[]")]
        running: Vec<serde_json::Value>,
    },
    ProgramAttached {
        event_id: String,
        record_hash: String,
    },
    ProgramDetached {
        event_id: String,
        record_hash: String,
    },
    /// `programs_step`: per program `{address, program, from, to, moves,
    /// sensed, picked?, intent?, decision?, applied_by?, proposal?, skipped?}`,
    /// then the rules step's report.
    ProgramsStepped {
        #[ts(type = "unknown[]")]
        programs: Vec<serde_json::Value>,
        #[ts(type = "unknown")]
        rules: serde_json::Value,
        record_hash: String,
    },
    /// `orbits_at`: per body `{address, placed, parent?, period_s?,
    /// phase_source?, missing?, at: [{at_s, r_m: [x, y, z], phase_deg}]}`.
    OrbitsPlaced {
        system: String,
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
    },
    /// `ship_power`: `{ship, flux_w_m2, accel_g, exhaust_km_s, ledger,
    /// balance, fictional, why}`.
    ShipPowerIs {
        #[ts(type = "unknown")]
        power: serde_json::Value,
    },
    /// `fleet_plan`: `{ships: [{need_t, push_t, fix_t, landing_t, too_much}],
    /// poured_t, landed_t, ship_launches, tankers, stores, taken_up_t,
    /// boiled_t, fullest_t, why?, days?: {tankers: [{day, store}],
    /// filled: [{fleet, ship, store, day}], boiled_t: []}}`.
    FleetPlanned {
        #[ts(type = "unknown")]
        plan: serde_json::Value,
    },
    /// `ship_sums`: `{record, needs, totals?, legs?, blocks}`.
    ShipSumsAre {
        #[ts(type = "unknown")]
        sums: serde_json::Value,
    },
    /// `hang_line`: `{ship, line, end, air, run?}`.
    DivePlanned {
        #[ts(type = "unknown")]
        dive: serde_json::Value,
    },
    LineHangs {
        #[ts(type = "unknown")]
        hang: serde_json::Value,
    },
    /// `tow_line`: `{ship, load, thrust_n, every_s, run}`.
    LineTows {
        #[ts(type = "unknown")]
        tow: serde_json::Value,
    },
    /// `station_sums`: the station's figures (sse-nav `StationSums`).
    StationSumsAre {
        #[ts(type = "unknown")]
        sums: serde_json::Value,
    },
    /// `built_forms`: each structure `{address, host, label, type, name,
    /// settings, parts, figures, strength?, problems?, takes, adds, around?,
    /// docks?: [{id, name, at_m, along_m_s, felt_m_s2, low_m, high_m?, then}],
    /// chains, stopped?, worlds: [{address, label, takes, adds, glows,
    /// without_k, with_k}]}`, those that stand with what was set on them
    /// (`kept`), and the one tried. `afar` is how each star with one all round
    /// it, or with a look said outright, is seen from other systems, beside
    /// the star's own: `[{star, luminosity_w, temperature_k,
    /// own_luminosity_w, own_temperature_k}]`.
    BuiltFormsAre {
        #[ts(type = "unknown[]")]
        forms: Vec<serde_json::Value>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown[]")]
        afar: Option<Vec<serde_json::Value>>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        tried: Option<serde_json::Value>,
    },
    /// `built_ground`: the plan, or nothing where the structure has no ground.
    /// `ground` has `zones` by number, `belt * 7 + use` (sea, city, industry,
    /// farm, wet, mid, dry), each with its share, warmth and what grows;
    /// `map` is base64, a zone number a cell, `cells.long` a row from one
    /// edge to the other.
    BuiltGroundIs {
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        ground: Option<serde_json::Value>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        map: Option<String>,
    },
    /// `warm_to`: how warm the world is without it, what was asked, the form
    /// that does it and how warm that makes it, or why none can.
    WarmedTo {
        world: String,
        now_k: f64,
        want_k: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "{ type: string, settings: Record<string, number> }")]
        form: Option<sse_nav::forms::Form>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        gives_k: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        why: Option<String>,
    },
    /// `settings_in_force`: each block by its key.
    SettingsAre {
        #[ts(type = "Record<string, unknown>")]
        settings: std::collections::BTreeMap<String, serde_json::Value>,
    },
    /// `base_sums`: the base's figures (sse-nav `BaseSums`).
    BaseSumsAre {
        #[ts(type = "unknown")]
        sums: serde_json::Value,
    },
    /// `log_flight`: the entry's id, the entries a split or join seeded in
    /// other constructs' logs, and notes (a split on a course seeds nothing).
    FlightLogged {
        event_id: String,
        seeded: Vec<String>,
        notes: Vec<String>,
        /// CM5: a burn naming its tanks drew them down: the record changes
        /// (one per tank) and the universe event lowering their masses.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(optional, as = "Option<Vec<String>>")]
        drawn: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        burn_event: Option<String>,
        record_hash: String,
    },
    /// `flight_log`: the assembled log (sse-nav `FlightLog`), its entries as
    /// written (`{event, entry, written_s, writer, body, also?, reason?}`),
    /// and with `where_at`, where the craft was (`{kind, r_m?, v_m_s?, with?,
    /// mark, words}`).
    FlightLogIs {
        #[ts(type = "unknown")]
        log: serde_json::Value,
        #[ts(type = "unknown[]")]
        entries: Vec<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        at: Option<serde_json::Value>,
    },
    /// `solve_flight`: the pieces to write in place of the planned one, the
    /// leg's marks, and notes (why a leg could not be solved; it is then returned unchanged).
    FlightSolved {
        #[ts(type = "unknown[]")]
        pieces: Vec<serde_json::Value>,
        /// TV2: the leg's dated marks, `{kind, at_s, words, r_m?, dv_m_s?,
        /// mark?}`: depart, burn (leaving the parking orbit), turnover,
        /// capture (into the parking orbit at the far end), arrive.
        #[ts(type = "unknown[]")]
        marks: Vec<serde_json::Value>,
        notes: Vec<String>,
    },
    /// `flight_track`: `{construct, name, from_s, to_s, runs: [{from_s,
    /// to_s, pen, recorded, mark, points: [{t_s, r_m}], words}], marks:
    /// [{at_s, kind, r_m?, words, mark}], ticks, tick_s, notes}`.
    FlightTrackIs {
        #[ts(type = "unknown")]
        track: serde_json::Value,
    },
    /// `can_fly`: the verdict (see the request).
    FlyVerdict {
        #[ts(type = "unknown")]
        verdict: serde_json::Value,
    },
    /// `places_for`: the places of a world (see the request).
    PlacesFound {
        #[ts(type = "unknown")]
        places: serde_json::Value,
    },
    /// `commit_flight`: `{flight_id, entries, replaced, pieces, marks,
    /// depart_s, arrive_s, notes}`, and the record's hash after.
    FlightCommitted {
        #[ts(type = "unknown")]
        flight: serde_json::Value,
        record_hash: String,
    },
    /// `fly`: `commit_flight`'s flight, `can_fly`'s verdict, each stop's
    /// hold (`{to, arrive_s, hold_s, slack_s, leave_s}`), the slack used and
    /// where it came from, and the record's hash after.
    Flown {
        #[ts(type = "unknown")]
        flight: serde_json::Value,
        #[ts(type = "unknown")]
        verdict: serde_json::Value,
        #[ts(type = "unknown")]
        holds: serde_json::Value,
        slack: f64,
        slack_from: String,
        record_hash: String,
    },
    /// `change_flight`: `{change, withdrawn, written, does?, risk?,
    /// flight_id?}`, and the record's hash after.
    FlightChanged {
        #[ts(type = "unknown")]
        result: serde_json::Value,
        record_hash: String,
    },
    /// `flight_figures`: the Flight HUD's figures (see the request).
    FlightFiguresAre {
        #[ts(type = "unknown")]
        figures: serde_json::Value,
    },
    /// `flight_now`: where the construct is in its flights (see the request).
    FlightNowIs {
        #[ts(type = "unknown")]
        now: serde_json::Value,
    },
    /// `ships_at`: each ship placed here (`{construct, name, source, kind,
    /// r_m, v_m_s?, with?, near?, stood_in?, mark, words}`; `near`, for a record
    /// ship in orbit, `{r_m, v_m_s}` about the world it circles; every record ship, and
    /// held craft travelling or round the star), held craft at a world
    /// gathered there, the record's ships that are not placed here
    /// (`elsewhere`, with words), how many held craft are elsewhere, and notes.
    ShipsAre {
        at_s: i64,
        #[ts(type = "unknown[]")]
        ships: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        elsewhere: Vec<serde_json::Value>,
        /// Held craft at a world (round a planet or moon, on its ground, docked there), counted by world:
        /// `{with, count, kinds, names, r_m, stood_in}`.
        #[ts(type = "unknown[]")]
        gathered: Vec<serde_json::Value>,
        held_elsewhere: usize,
        notes: Vec<String>,
    },
    /// `hold_flights`: how many logs the source holds now, and the ones that
    /// could not be read, with why.
    FlightsHeld {
        source: String,
        held: usize,
        skipped: Vec<String>,
    },
    /// `orbit_stability`: `verdict` (`lasts`, `watch` or `unstable`, the
    /// worst check), `checks` (`{check, block, around, bodies, level, says,
    /// inputs, results}`; level 0 lasts, 1 watch, 2 will not last, 3 the
    /// orbits cross) and `unchecked` (`{check, bodies, missing}`).
    OrbitStabilityIs {
        system: String,
        verdict: String,
        #[ts(type = "unknown[]")]
        checks: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        unchecked: Vec<serde_json::Value>,
    },
    /// `set_campaign_now` and `campaign_now`: the campaign's now, whole
    /// seconds from the origin (the universe's present, `present_s`, until a
    /// GM sets it; `set` says whether one has).
    CampaignNowIs {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        at_s: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        set: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        state_hash: Option<String>,
        /// RO2: the programs the move ran, in order (each a `programs_step` line with its `at_s`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown[]")]
        ran: Option<Vec<serde_json::Value>>,
        /// RO2: ticks still due when the move's budget ran out (run them with another move to the same now).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        left: Option<u32>,
        /// RO2: the record after the programs ran.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        record_hash: Option<String>,
    },
    /// `calendar`: `{name, epoch_s, epoch_year, day_s, year_days, months?, format}`, or absent.
    /// `source` is `campaign` when it is the campaign's own; then `calendars`
    /// is the campaign's whole list and `shown` the name shown.
    CalendarIs {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        calendar: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        source: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown[]")]
        calendars: Option<Vec<serde_json::Value>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        shown: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
    },
    /// `formation_record`: `source` is `formation`, `v3` or `facts`. For a
    /// grown system, `request` is the formation request its adoption kept,
    /// `adopted_manifest` the manifest hash recorded then, and `record` the
    /// `formation_ran` answer of re-running it (compare its
    /// `run.history.manifest_hash` with `adopted_manifest`). Otherwise `why`.
    FormationRecord {
        system: String,
        source: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        request: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        adopted_manifest: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        record: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        why: Option<String>,
    },
    WorldRedone {
        world: String,
        /// How many kept results were dropped.
        dropped: u32,
    },
    /// `systems`: one entry per system, `{system, source, name?, addresses,
    /// adopted_event?}`.
    SystemsListed {
        #[ts(type = "unknown[]")]
        systems: Vec<serde_json::Value>,
    },
    /// `resolved_system`. `source`: `formation`, `v3` or `facts`. `facts`:
    /// address to field to value under the system. `evidence`: address to
    /// field to `{evidence, by}`: the label (`authored`, `derived`, ...) and
    /// the kind of the event that set it (`time.aged` for a write-back). A
    /// star's `star.luminosity`, `body.radius` or
    /// `star.effective_temperature` that gave way to better sourced ones is
    /// `derived`, `by` the law of a star's light, with what it `was`; a light
    /// as well stated as the other two that disagrees with them carries
    /// `size_and_heat_w`, what they give (W). A catalogued
    /// `planet.surface_temperature` that no longer holds carries `scaled_by`:
    /// which of `star`, `orbit` and `albedo` changed since, with the
    /// catalogue's figure as `was`. `spec`: an `sse-time`
    /// SystemSpec (absent without a star mass and age). `surfaces`: S0
    /// envelopes. `tiles`: S1 tiles; `refused`: tiles not given, with why.
    /// `clouds`: a formation run's leftovers (F5), each `{address, kind,
    /// around, source, a_min_au, a_max_au, largest_km, over_1km, shape,
    /// i_sigma_deg}` (`shape` `disc` with a Rayleigh tilt spread, or
    /// `sphere` for isotropic tilts with `i_sigma_deg` null); `around`
    /// is null for a cloud that orbits the star (belts, scattered disc,
    /// Oort), otherwise the world it orbits, with axes in AU around it.
    /// Absent when there are none. `dust` (TX3): the system's meteoroid dust
    /// `{grain_radius_m, beta, sources, profile, why, refs}`, `sources` each
    /// `{name, kind, from_au, to_au, kg_s, why}` and `profile` each `{r_au,
    /// kg_m2_s, speed_m_s, density_kg_m3, optical_depth, shares}` (mass
    /// flux on a dead world's ground, encounter speed, then each source's
    /// share); absent when nothing makes dust.
    SystemResolved {
        system: String,
        source: String,
        /// The date read, seconds; absent for "latest" (no date given and no
        /// `system.now_year`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[ts(type = "unknown")]
        facts: serde_json::Value,
        #[ts(type = "unknown")]
        evidence: serde_json::Value,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        spec: Option<serde_json::Value>,
        /// The universe second the system was born (time design section 4,
        /// `system.birth`): a screen counting time from the star's birth
        /// draws universe second `birth_s + age`. Absent with no spec.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        birth_s: Option<i64>,
        #[ts(type = "unknown[]")]
        surfaces: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        tiles: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        refused: Vec<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(optional, type = "unknown[]")]
        clouds: Vec<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        dust: Option<serde_json::Value>,
        /// The system's frame in the galaxy: `{pole_l_deg, pole_b_deg,
        /// zero_l_deg, zero_b_deg, node_l_deg, to_galactic (3x3 rows),
        /// evidence ("drawn"), source, model}`.
        #[ts(type = "unknown")]
        frame: serde_json::Value,
    },
    /// One world's result from a system read (`body_result`): `value` is
    /// what `resolved_system` gives at `key` in the world's surface record (a
    /// number or a yes or no), null where the record has none.
    BodyResult {
        body: String,
        key: String,
        #[ts(type = "number | boolean | null")]
        value: serde_json::Value,
    },
    /// `reference_tiles`: the body's address in the reference Solar System,
    /// its tiles (as `system_resolved` gives them), the tiles refused with
    /// why, and its surface regime's label.
    ReferenceTiles {
        body: String,
        address: String,
        #[ts(type = "unknown[]")]
        tiles: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        refused: Vec<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        regime_label: Option<String>,
    },
    /// `classify_preview`: one row per body in address order, `{address,
    /// base, fit, modifiers}` (`base` null when nothing fits), with the
    /// candidate atlas's hash and the scheme's class examples it gets wrong.
    ClassifyPreviewed {
        scheme: String,
        atlas_hash: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        at_s: Option<i64>,
        #[ts(type = "unknown[]")]
        bodies: Vec<serde_json::Value>,
        unclassified: u32,
        failing_examples: Vec<String>,
    },
    /// `elements_in`: the elements in the kernel's convention and the
    /// `edits` that set them (`{address, field, value}`, for
    /// `set_authored_batch`).
    ElementsConverted {
        address: String,
        #[ts(type = "unknown")]
        elements: serde_json::Value,
    },
    /// `expects`: per field asked, `{field, set, expects, from}` (`expects`
    /// null with `why` when the kernel does not work it out yet).
    Expected {
        address: String,
        #[ts(type = "unknown[]")]
        fields: Vec<serde_json::Value>,
    },
    /// `class_sample`: the branch holding the samples, one sample per class
    /// found, in the order asked: `{class, scheme, example, system, body,
    /// radius_m, tilt_rad, day_s, rings, fit, example_fit, limiting,
    /// surface}`. `radius_m`, `tilt_rad` and `day_s` are null when the
    /// example gives none. `fit` is the class's fit on the sample as the
    /// campaign reads it (as `classify_preview` would), `example_fit` on the
    /// atlas example's own figures; `limiting` (null at a full fit) is
    /// `{axis, why}`. `surface` is false when the world has no ground to draw
    /// yet (for now, a body with no radius). `refused` names each class with
    /// no sample and why.
    /// `lab_giants`: the base giant's label, one entry per cell made, in the
    /// order asked: `{label, conditions, t_k, teff_k, decks, said}` (`decks`
    /// deepest first, each `{condensate, gases, base_bar, top_bar,
    /// optical_depth, from_mix, why}`; `said` what was worked out, in
    /// words), and `refused`, each `{n, label, why}`.
    LabGiants {
        base: String,
        #[ts(type = "unknown[]")]
        cells: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        refused: Vec<serde_json::Value>,
    },
    ClassSampled {
        branch: String,
        atlas_hash: String,
        #[ts(type = "unknown[]")]
        samples: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        refused: Vec<serde_json::Value>,
    },
    /// `codes`: one entry per body, in address order:
    /// `{address, reading}` with the sse-codes `Reading` unchanged in shape.
    Codes {
        sheet: String,
        #[ts(type = "unknown[]")]
        readings: Vec<serde_json::Value>,
    },
    /// `import_sector`: the sse-codes `Import` (worlds, plans, what was
    /// impossible, guessed or differs, a summary) and, when applied, the
    /// events written.
    SectorImport {
        #[ts(type = "unknown")]
        import: serde_json::Value,
        summary: String,
        events: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        state_hash: Option<String>,
        /// The metadata's routes: each with its ends' systems and, once
        /// applied, its link and event; or why it was left out.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(optional, type = "unknown[]")]
        routes: Vec<serde_json::Value>,
        /// With `apply` and routes: the record's hash after the links.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        record_hash: Option<String>,
    },
    /// `roll_profile`: each step's result (`id`, `label`, `writes`, `symbol`,
    /// `dice`, `total`, `how`, `why`), and with `apply` the event written.
    ProfileRolled {
        program: String,
        body: String,
        #[ts(type = "unknown[]")]
        steps: Vec<serde_json::Value>,
        events: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        state_hash: Option<String>,
    },
    /// `export_sector`: the file's text, the systems written, and those
    /// skipped (no main world found), by address.
    SectorExport {
        text: String,
        written: u32,
        skipped: Vec<String>,
    },
    /// `sector_map`: `{system, body, hex, name, sector, reading}` per mapped
    /// system, by hex, and the systems skipped (no main world).
    SectorMapped {
        sheet: String,
        #[ts(type = "unknown[]")]
        worlds: Vec<serde_json::Value>,
        skipped: Vec<String>,
    },
    /// A refusal or a failure. `code` names it exactly; `kind` is one of a few
    /// a caller may branch on (`bad_argument`, `not_found`, `needs_setup`,
    /// `conflict`, `refused`, `failed`; see `error_kind`); `op` is the op asked and `arg`
    /// the argument at fault, when known.
    Error {
        code: String,
        message: String,
        #[serde(default)]
        kind: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        op: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        arg: Option<String>,
    },
    /// `home_galaxy`: `{halo, key, cell, mass_msun, position_mpc, neighbour,
    /// by ("web" or "gm"), fits_wish, why, cells_read, wish, model}`,
    /// and `entry_mpc` once one is kept, `route` where asked for.
    HomeGalaxy {
        #[ts(type = "unknown")]
        home: serde_json::Value,
    },
    /// `set_home`: the home now (as `home_galaxy`), the event that chose it
    /// and the state hash.
    HomeSet {
        #[ts(type = "unknown")]
        home: serde_json::Value,
        event_id: String,
        state_hash: String,
    },
    /// `star_slot`: `{system, star, by ("drawn", "map", "fit" or "gm"),
    /// fits, galaxy, in_home, cell, xyz_pc, r_kpc, phi_deg, authored_over,
    /// drawn, origin: {feh_gas, birth_r_kpc, unusual}, advice, model}`;
    /// `star` null when the system has no slot.
    StarSlot {
        #[ts(type = "unknown")]
        slot: serde_json::Value,
    },
    /// `set_star_slot`: the slot now (as `star_slot`), the events written
    /// and the state hash.
    StarSlotSet {
        #[ts(type = "unknown")]
        slot: serde_json::Value,
        events: Vec<String>,
        state_hash: String,
    },
    /// `site_history`: `{system, star, from_myr, to_myr, counts, harmful,
    /// hits: [G6 hits], encounters, arm_crossings, model}`.
    SiteHistory {
        #[ts(type = "unknown")]
        history: serde_json::Value,
    },
    /// `read_galaxy_events`: `{from_myr, to_myr, now_myr, region, expected,
    /// too_many, counts, events: [{kind, id, t_myr, grid_pc, galactic_pc,
    /// shows_as, jet_axis?, toward?: [{system, star, distance_pc, arrives_myr,
    /// harmful}]}], charted, model}`.
    GalaxyEventsRead {
        #[ts(type = "unknown")]
        events: serde_json::Value,
    },
    /// `read_cell_events`: `{cell, from_myr, to_myr, now_myr,
    /// home_position_mpc, galaxies: [{address, key, position_mpc, home,
    /// morphology, disc_kpc, expected, rate_per_myr}], expected_total,
    /// too_many, events: [{galaxy, kind, id, t_myr, offset_kpc, shows_as,
    /// jet_axis?, toward?}], kinds, model}`.
    CellEventsRead {
        #[ts(type = "unknown")]
        events: serde_json::Value,
    },
    /// `place_chain`: `{address, system, at_s, t_galaxy_myr, rungs: [{rung
    /// ("web", "cluster", "galaxy", "stars", "system", "world"), target,
    /// parent, frame, position: {value, unit}, velocity: {value, unit},
    /// size: {value, unit, is}, orientation: {pole, is}, marks: [{on, mark,
    /// why}]}], marks, model}`.
    PlaceChain {
        #[ts(type = "unknown")]
        chain: serde_json::Value,
    },
    /// `halo_cell`: `{address, index, side_mpc, origin_mpc, delta_l, mass_msun,
    /// halo_mass_msun, total, above_min, haloes: [{address, key, mass_msun,
    /// position_mpc, half_mass_gyr, spin, mergers, major_mergers, last_major_gyr,
    /// neighbour}], bins, now_gyr, model}`.
    HaloCelled {
        #[ts(type = "unknown")]
        cell: serde_json::Value,
    },
    /// `matter_budget`: `{cell, cell_mpc, matter_msun, dark {catalogued_haloes,
    /// haloes_below_floor, never_collapsed}, ordinary {stars, cold_gas, hot_gas,
    /// thrown_out, black_holes, between_galaxies}, baryon_share, f_b,
    /// floor_low_msun, catalogue_floor_msun, haloes, environments: [{environment,
    /// volume, matter}], samples_a_side, model}`, solar masses.
    MatterBudgeted {
        #[ts(type = "unknown")]
        budget: serde_json::Value,
    },
    /// `star_cell`: `{galaxy, cell, frame, frame_start_myr, t_myr, cell_pc, expected, pins,
    /// systems: [{address, pinned, drawn_in {cell, frame, slot}, mass_msun,
    /// companions, birth_gyr, feh, xyz_pc, state}], own?: [{system, name, star,
    /// xyz_pc}], model}`.
    StarCelled {
        #[ts(type = "unknown")]
        cell: serde_json::Value,
    },
    /// `local_stars`: `{galaxy, t_myr, radius_pc, centre {system?, star?,
    /// r_kpc, z_pc, v_lsr_kms}, total, reads, stars: [{address, pinned,
    /// centre, system?, xyz_pc, distance_pc, v_kms, radial_kms, mass_msun,
    /// companions, birth_gyr, feh, phase, teff_k, luminosity_lsun}],
    /// systems: [{system, star?, xyz_pc?, distance_pc?, v_kms?, why?}], axes,
    /// model}`.
    LocalStarsRead {
        #[ts(type = "unknown")]
        local: serde_json::Value,
    },
    /// `star_engines`: `{system, star?, why?, now_s, span_s,
    /// engines: [{address, name, form, figures, off, running, push_m_s2,
    /// thrust_n, mass_flow_kg_s, brightening, runs: [{from_s, to_s, ended}]}],
    /// faults, follow? {push_m_s2, at_s, holds_au, outside: [address]},
    /// stirred: [{address, within_s}], lifetime? {years, moved_km,
    /// speed_m_s}, path: [{at_s, free_pc, pushed_pc, free_here,
    /// pushed_here, apart_pc, apart, faster_kms}], beside? {free, pushed} (the nearest stars at the end of
    /// each path), star_then {now, without, with}}`.
    StarEnginesRead {
        #[ts(type = "unknown")]
        engines: serde_json::Value,
    },
    /// `sky_from_here`: `{galaxy, observer {address?, star?, xyz_pc}, t_myr,
    /// frame,
    /// limit_mag, band, bands, cone?, stars: [{address, pinned, class,
    /// distance_pc, light_time_yr, l_deg, b_deg, dir, a_v, teff_k,
    /// luminosity_lsun, phase, double, components: [{teff_k, radius_m}],
    /// magnitudes, colours}], counts: [{mag,
    /// n}], walked: {classes: [{class, top_lsun, radius_pc, found}], reads},
    /// truncated, conventions}`.
    Sky {
        #[ts(type = "unknown")]
        sky: serde_json::Value,
    },
    /// `sky_glow`: `{nside, order, frame, limit_mag, limit_band,
    /// observer_pc, t_myr, radii_pc, bands: [{band, intensity, mag_arcsec2,
    /// whole_sky_ab, whole_sky_mag}], a_v, units}`; with `strands_apart` also
    /// `strands: {steps_kpc, dirs, light, boxes?, beads?}`, `f32` byte fields:
    /// along a pixel, the sum over steps of the beads' density (M☉ per kpc³)
    /// times `light` (by pixel, step, band) is the share of its `intensity`
    /// they add. `boxes` (8 numbers) and `beads` (8 a box, 12 numbers each)
    /// come with the whole map or part 0, in kpc from the observer.
    SkyGlowed {
        #[ts(type = "unknown")]
        glow: serde_json::Value,
    },
    /// `plan_voyage`: `{ship, means, searched, cells, t_myr, systems: [{address,
    /// name, xyz_pc, fuel, surveyed, visited}], voyage: {from, to, minimise,
    /// legs: [{from, to, means, distance_pc, counted_pc?, home_days, ship_days,
    /// jump_fuel_t, propellant_t, peak_beta?, coast, fictional, gamble,
    /// refuel?, jump_fuel_left_t, propellant_left_t, words}], distance_pc,
    /// home_days, ship_days, jump_fuel_t, propellant_t, refuels, gambles,
    /// fictional, needs?} | null, refusals: [text], model}`; inside a system
    /// `{scale: "system", system, ship, depart_s, places: [{address, name,
    /// a_au, fuel, belt, visited}], voyage | null, refusals, model}`, its legs
    /// with `means: "course"`, `course` and `wait_days`.
    VoyagePlanned {
        #[ts(type = "unknown")]
        voyage: serde_json::Value,
    },
    /// `campaign_tags`: `{id: "campaign", tags: {groups, tags}}`.
    CampaignTagsListed {
        #[ts(type = "unknown")]
        pack: serde_json::Value,
    },
    /// `tags_in`: `{things: {address: {on: [{tag, by: "gm" | "rule" | "flow", rule?,
    /// flow?, at_s? (the date the flow was run for),
    /// why?: [{field, value}], tier, set_tier?: true}], held?: [tag],
    /// name?}}, tags: [{id, label, about?, why?, group?, colour?, pack, gone?}],
    /// groups: [{id, label, about?, colour?, pack}], tiers: [lowest..GM only]}`.
    TagsRead {
        #[ts(type = "unknown")]
        tags: serde_json::Value,
    },
    /// `edit_tag`: the tag as it now stands.
    TagEdited {
        #[ts(type = "unknown")]
        tag: serde_json::Value,
        state_hash: String,
    },
    /// `edit_tag_group`: the group as it now stands.
    TagGroupEdited {
        #[ts(type = "unknown")]
        group: serde_json::Value,
        state_hash: String,
    },
    /// `dressing`: candidates `[{id, world, rule, pack, template, label,
    /// where, explain, why: [{field, value}], tags?, faction?}]` and orphans
    /// `[{address, pack, rule, touched}]`.
    Dressed {
        scope: String,
        #[ts(type = "unknown[]")]
        candidates: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        orphans: Vec<serde_json::Value>,
    },
    /// `read_matter`: a row (`{table, id, row, sources, packs, worked?,
    /// used_by, skipped_by}`) or a listing of ids by table.
    Matter {
        #[ts(type = "unknown")]
        value: serde_json::Value,
    },
    /// `name_sample`: `{scheme, kind, layer, count, digest, names: [...],
    /// avoid_hits}`, each name with its form, faces and parts.
    /// `read_names`: `{address, kind, names: [{layer, text, source, scheme,
    /// named, original}], typed?: [{address, text}]}`.
    /// `pack_reports`: `[{pack, version, licence, sources, fudges: [{id, what,
    /// stands_in_for, replace_with?, flows, source?, from, number?}],
    /// reproduction: [{name, source, where?, flow, pass, rows: [{kind, unit?,
    /// published, got, tolerance, off, pass, error?}]}], reproduced}]`.
    PackReports {
        #[ts(type = "unknown")]
        reports: serde_json::Value,
    },
    /// `figures`: the figures asked for, or with nothing asked the families.
    Figures {
        /// How many were met: with nothing asked, every figure the stack holds;
        /// for a search, more than `rows` lists when it gives only its best.
        total: u32,
        rows: Vec<crate::figures::FigureRow>,
        groups: Vec<crate::figures::FigureGroup>,
    },
    /// `form_of_block`: the block's form, the pack its formula is from, and
    /// what the form cannot carry, in words.
    BlockForm {
        block: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pack: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        form: Option<crate::block_maker::BlockForm>,
        says: Vec<String>,
    },
    /// `check_block`: the drafted box, whether it passes, and why not.
    BlockChecked {
        ok: bool,
        problems: Vec<crate::block_maker::Problem>,
        /// The `sse.box/1` document as drafted (also when it fails).
        #[ts(type = "unknown")]
        block: serde_json::Value,
        /// Its face once it compiles: the ports a flow node gets.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        face: Option<crate::block_maker::NodeFace>,
        /// Its fitted or assumed Model numbers, which go on the pack's
        /// fudge list, in words.
        fudges: Vec<String>,
    },
    /// `edit_flow`: the edited flow, whether it passes, and what changed.
    FlowEdited {
        ok: bool,
        problems: Vec<crate::block_maker::Problem>,
        #[ts(type = "unknown")]
        flow: serde_json::Value,
        said: Vec<String>,
        nodes: Vec<crate::block_maker::NodeFace>,
        values: Vec<crate::block_maker::ValueChange>,
        dropped_tests: Vec<String>,
        /// The flow's own checks that no longer hold.
        checks: Vec<crate::block_maker::CheckMove>,
    },
    /// `try_changes`: each set in words, the pack adopting would load, and
    /// the values before and after.
    ChangesTried {
        /// The draft applies (or, with no draft, every adopted set does),
        /// and the campaign's pack takes the sets' physics.
        ok: bool,
        /// Problems with the campaign's pack itself, in words.
        problems: Vec<crate::block_maker::Problem>,
        sets: Vec<crate::block_maker::SetReport>,
        /// `campaign.physics` as the sets that apply build it; absent when
        /// none changes anything.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "unknown")]
        pack: Option<serde_json::Value>,
        values: Vec<crate::block_maker::FlowValues>,
    },
    Names {
        #[ts(type = "unknown")]
        value: serde_json::Value,
    },
    /// `read_reach`: the constant, its real and in-force values, the value
    /// proposed, and the three groups of blocks.
    Reach {
        constant: String,
        real: f64,
        in_force: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        proposed: Option<f64>,
        #[ts(type = "unknown[]")]
        follows: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        estimated: Vec<serde_json::Value>,
        #[ts(type = "unknown[]")]
        cannot_follow: Vec<serde_json::Value>,
    },
    /// `hold_dressing`: the candidate and whether it is now held off.
    DressingHeld {
        candidate: String,
        held: bool,
        event_id: String,
    },
    /// `promote_star`: the stored description, the event that stored it
    /// (absent when the star was already pinned) and the state hash.
    StarPromoted {
        address: String,
        already: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        #[ts(type = "unknown")]
        description: serde_json::Value,
        state_hash: String,
    },
    /// `keep_scan`: how many features stand out in the window (`found`), how
    /// many were kept for the first time (`new`), and the addresses of all it
    /// holds; no event when nothing was new.
    ScanKept {
        body: String,
        found: u32,
        new: u32,
        addresses: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        state_hash: String,
    },
    /// `enter_sheet`: where each row of the sheet stands (row id to address),
    /// how many values were written (or would be, without `apply`), how many
    /// the sheet no longer has were taken away, and how many differ but were
    /// left because the table changed them.
    SheetEntered {
        system: String,
        addresses: BTreeMap<String, String>,
        written: u32,
        removed: u32,
        left: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        state_hash: String,
    },
    /// `keep_thing`: the kept record's level, how it came to be and every reason
    /// it is kept; `new` is false when nothing was written.
    ThingKept {
        address: String,
        level: String,
        how: String,
        kept_by: Vec<String>,
        new: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        event_id: Option<String>,
        state_hash: String,
    },
    /// `atmosphere_advice`: `{body, says, redox_iw, redox_from (formation,
    /// core or unknown), expected (gas to share), pressure_pa, set,
    /// set_pressure_pa, differs ([{gas, set, expected, why}]), clashes
    /// ([{pair, sink, j_mol, time_s, why}]), available_j_mol, suggest
    /// ({op, edits} or null), notes, blocks ([{block, inputs, results}])}`.
    AtmosphereAdvised {
        #[ts(type = "unknown")]
        advice: serde_json::Value,
    },
    /// `read_catalogue`: `{id, title, version, level, frame, anchor, epoch,
    /// size, columns, credits ([{id, name, version, kind, licence, credit,
    /// link, retrieved}]), price ({may_sell, why}), completeness, steps
    /// ([{size, label, rows}]), motions, notes, total_rows, total_bytes,
    /// header_sha256, read ({rows, bytes, largest, smallest}), rows (each
    /// present value, with `_from` {column: {grade, source}}),
    /// warnings_total, warnings ([{id, column, what}])}`.
    CatalogueRead {
        #[ts(type = "unknown")]
        preview: serde_json::Value,
    },
    /// `pace_ladder`: `{processes, rungs ([{id, says, shape, anchor,
    /// subject, tau_s, tau_from, why, marks, grid, ops, how, pack}]),
    /// refused ([{pack, id, why}])}`. `tau_s` is null for a process paced
    /// by its own marks, or (with `why`) one whose own time could not be
    /// worked out.
    PaceLadder {
        #[ts(type = "unknown")]
        ladder: serde_json::Value,
    },
}

/// A named transition ahead (T2 `TimeEvent`), with its reason.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FateEvent {
    /// `oceans_lost`, `leaves_main_sequence`, `red_giant`, `engulfed`, `planetary_nebula`, `cooling_colour`, `pollution` (the base time pack).
    pub kind: String,
    pub age_myr: f64,
    /// When, whole universe seconds from the origin. Past 2^53: read it
    /// from the digits.
    #[ts(type = "bigint")]
    pub at_s: i64,
    pub subjects: Vec<String>,
    pub why: String,
    /// Fidelity of the model behind it: `sketch` or `standard`.
    pub level: String,
    pub plausible_future: bool,
    pub numbers: BTreeMap<String, f64>,
}

/// BV4: a look-ahead's star, planets and steps are the time crate's own
/// shapes, one type from the ageing run to the screen.
pub use crate::world_date::FateClimate;
pub use sse_time::epoch::{PlanetNow as FatePlanet, Snapshot as FateSnapshot, StarNow as FateStar};

/// A pack stack change recorded in the open universe.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StackAdopted {
    pub event_id: String,
    pub state_hash: String,
    pub manifest_id: String,
}

pub const PROTOCOL: &str = "sse.kernel/1";

/// A point drawn on a place, in that place's frame (OV3).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HoldPoint {
    pub frame: String,
    pub xy: [f64; 2],
}
