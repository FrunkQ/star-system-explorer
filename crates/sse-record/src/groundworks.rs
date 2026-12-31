//! Groundworks (Alex 26 Dec 2026: "user terraforming tools to dig/add like a
//! delta"): ground someone dug out or filled in. A groundwork is a line of
//! one or more points on a world, how wide it is, and either how many metres
//! it adds or takes, or the level it brings the ground to. The world's own
//! ground is never overwritten: a groundwork is one more term over it, laid
//! in the order the works were made, so taking one away gives back exactly
//! what was there.
//!
//! It is kept as a light is ([`crate::lights`]): one `record.groundwork`
//! event about its own address, `<world>/groundwork:<id>`, the world as the
//! second subject. A later event for the same address replaces it, a
//! withdrawal takes it away, and it lives in the event's `data` only: the
//! climate and the rivers' courses do not answer to it.
//!
//! A groundwork may also be a hollow under the ground ([`Under`]): the same
//! record, whose floor is its level, that leaves the heights over it alone.
//!
//! Ground is seen by whoever stands on it, so every audience is given a
//! groundwork's shape, but for one `made_for` a thing they do not know of (a
//! hidden mine's pit): it is left out, and they stand on the ground as it was
//! ([`groundworks_at`]'s `hidden`). What the game master may also hold back is
//! that it was made: with `natural` set, players are told only what
//! [`GroundworkRecord::told_to`] leaves.

use crate::{field, kinds, RecordError, GM_WRITER};
use serde::{Deserialize, Serialize};
use sse_chronicle::{Chronicle, Event, EventBody, Evidence, Payload, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash};
use std::collections::{BTreeMap, BTreeSet};

/// Most points one groundwork's line takes.
pub const MAX_POINTS: usize = 256;
/// Widest half width and side, and most metres added or taken, m. Beyond
/// these it is a landform and belongs to the world's own ground.
pub const MAX_WIDE_M: f64 = 100_000.0;
pub const MAX_CHANGE_M: f64 = 20_000.0;
/// Highest hollow under the ground, m.
pub const MAX_HOLLOW_M: f64 = 1000.0;

/// How far below a dam's top its lake is kept where nobody says, m.
pub const FREEBOARD_M: f64 = 3.0;

/// What a groundwork does to the ground under it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Change {
    /// Metres added (above 0) or taken (below 0).
    ByM(f64),
    /// The level the ground is brought to, m on the world's own datum: one
    /// for the whole line, or one for each of its points.
    ToM(Vec<f64>),
}

/// A groundwork's shape: everything the ground needs to know.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GroundShape {
    /// `[lat_deg, lon_deg]`: one point is a round spot, more are a line.
    pub line: Vec<[f64; 2]>,
    /// Half the width that gets the whole change, m.
    pub half_width_m: f64,
    /// How far beyond that the change fades to nothing, m.
    pub side_m: f64,
    pub change: Change,
    /// Bring to a level by digging alone, or by filling alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub only: Option<Only>,
    /// DM1: it is a dam: a wall that holds a lake back, the water kept this
    /// far below the wall's top, m. What the lake is follows from the ground
    /// (`read_dams`) and is never kept.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub freeboard_m: Option<f64>,
    /// LB1: each point is its own round spot, and nothing joins them: the
    /// dents a lander's feet leave. Only for metres added or taken.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub spots: bool,
    /// LB1: the ground was swept, not dug over: only the loose stones the jet
    /// could roll are gone. Absent: fresh ground, with no stone on it yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sweeps: Option<Sweep>,
    /// It is a hollow cut under the ground, its floor at `to_m`: the ground
    /// over it stays as it was. Every cave is all the hollows that overlap
    /// there, natural or cut, so widening one, joining two or adding a
    /// chamber are each one more hollow.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub under: Option<Under>,
    /// GV2b: a vehicle's tracks: the change is a pair of ruts this far apart,
    /// one each side of the line, m, and the ground between them is as it was.
    /// `half_width_m` and `side_m` are one rut's. Only for metres taken.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ruts_m: Option<f64>,
}

/// Which loose stones a jet rolled away: every one up to `stone_m` wide
/// within `out_m` of the middle, and beyond that narrower ones, as the jet's
/// push falls with the square of the distance.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Sweep {
    pub stone_m: f64,
    pub out_m: f64,
    /// The ground's old skin is gone out to here, m, so it shows another tone:
    /// a film of dust is only microns thick.
    pub bared_m: f64,
}

/// A hollow under the ground: a passage along a line, a round chamber at one
/// point, or a shaft.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Under {
    /// From its floor to its roof, m.
    pub high_m: f64,
    /// It is open to the sky all the way up: a shaft.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub open: bool,
}

impl GroundShape {
    pub fn is_dam(&self) -> bool {
        self.freeboard_m.is_some()
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Only {
    Dig,
    Fill,
}

/// What a write says of the thing a groundwork was made for.
#[derive(Clone, PartialEq, Debug, Default)]
pub enum MadeFor {
    /// Nothing: a work changed keeps the one it had, so altering a hidden
    /// base's pit never tells of it.
    #[default]
    Kept,
    /// It was made for no thing, and is told of like any ground.
    Nothing,
    Thing(Address),
}

/// A groundwork to write.
#[derive(Clone, PartialEq, Debug)]
pub struct GroundworkDraft {
    /// The world; the groundwork's address is `<world>/groundwork:<id>`.
    pub world: Address,
    pub id: String,
    pub shape: GroundShape,
    pub name: String,
    /// Who or what made it, in words.
    pub made_by: String,
    /// What kind of thing it is, in words: "mine pit", "spoil tip", "dam".
    pub kind: String,
    /// The thing it was made for, by address (a base, a dam's set, the ship
    /// that landed): players know of the work when they know of that.
    pub made_for: MadeFor,
    /// The game master passes it off as a natural feature, under this name
    /// ("" for none).
    pub natural: Option<String>,
    pub writer: String,
    pub reason: Option<String>,
    pub source: Option<String>,
    pub withdraw: bool,
}

/// A groundwork as the record reads it back.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GroundworkRecord {
    pub groundwork: Address,
    pub world: Address,
    pub id: String,
    pub shape: GroundShape,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub made_by: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub kind: String,
    /// What it was made for. Players are never sent it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub made_for: Option<Address>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub natural: Option<String>,
    /// It is known to be somebody's work. False only in what a player is told
    /// of one passed off as natural.
    pub artificial: bool,
    /// When it was made (none in what a player is told of one passed off as
    /// natural).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since_s: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_s: Option<i64>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub writer: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    /// The event that wrote it.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub event: String,
}

impl GroundworkRecord {
    /// What `audience` is told. The game master is told everything. Players
    /// never get the reason; of one passed off as natural they get the shape,
    /// the natural name, and nothing that says it was made: its number in
    /// the list stands for its id.
    pub fn told_to(&self, audience: &str, number: usize) -> GroundworkRecord {
        if audience == GM_WRITER {
            return self.clone();
        }
        let mut r = GroundworkRecord {
            made_for: None,
            reason: None,
            source: None,
            writer: String::new(),
            event: String::new(),
            ..self.clone()
        };
        if let Some(name) = r.natural.take() {
            r.artificial = false;
            r.name = name;
            r.made_by = String::new();
            r.kind = String::new();
            r.since_s = None;
            r.id = number.to_string();
            if let Ok(a) = r.world.child_key("ground", &r.id) {
                r.groundwork = a;
            }
        }
        r
    }
}

fn text(v: &str) -> Value {
    Value::Text(v.into())
}

fn num(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Float(f)) => Some(*f),
        Some(Value::Int(i)) => Some(*i as f64),
        _ => None,
    }
}

fn nums(v: Option<&Value>) -> Option<Vec<f64>> {
    match v {
        Some(Value::Array(a)) => a.iter().map(|x| num(Some(x))).collect(),
        _ => None,
    }
}

/// Check a shape's numbers; the reason when one is out of reach.
pub fn check(s: &GroundShape) -> Result<(), String> {
    if s.line.is_empty() || s.line.len() > MAX_POINTS {
        return Err(format!("line takes 1 to {MAX_POINTS} points"));
    }
    for p in &s.line {
        if !(-90.0..=90.0).contains(&p[0]) || !p[1].is_finite() {
            return Err("line: [lat_deg from -90 to 90, lon_deg] for each point".into());
        }
    }
    let wide = |x: f64, what: &str| {
        if (0.0..=MAX_WIDE_M).contains(&x) {
            Ok(())
        } else {
            Err(format!("{what} is from 0 to {MAX_WIDE_M} m"))
        }
    };
    wide(s.half_width_m, "half_width_m")?;
    wide(s.side_m, "side_m")?;
    if s.half_width_m + s.side_m <= 0.0 {
        return Err("a groundwork has a width: half_width_m or side_m above 0".into());
    }
    if let Some(f) = s.freeboard_m {
        if !(0.0..=1000.0).contains(&f) {
            return Err("freeboard_m is from 0 to 1000 m".into());
        }
        if s.line.len() < 2 || s.only != Some(Only::Fill) || !matches!(s.change, Change::ToM(_)) {
            return Err(
                "a dam is a line of two points or more that fills to one level (only: fill, to_m)"
                    .into(),
            );
        }
    }
    if s.spots && !matches!(s.change, Change::ByM(_)) {
        return Err("spots goes with by_m: metres added or taken at each point".into());
    }
    if let Some(apart) = s.ruts_m {
        wide(apart, "ruts_m")?;
        if s.line.len() < 2 || s.spots || !matches!(s.change, Change::ByM(m) if m < 0.0) {
            return Err(
                "ruts_m goes with a line of two points or more, not spots, and by_m below 0".into(),
            );
        }
        if apart < 2.0 * s.half_width_m {
            return Err("ruts_m is from middle to middle, so at least one rut's width".into());
        }
    }
    if let Some(w) = s.sweeps {
        wide(w.stone_m, "sweeps.stone_m")?;
        wide(w.out_m, "sweeps.out_m")?;
        wide(w.bared_m, "sweeps.bared_m")?;
        if !matches!(s.change, Change::ByM(m) if m < 0.0) {
            return Err("sweeps goes with by_m below 0: swept ground is carried off".into());
        }
    }
    if let Some(u) = &s.under {
        if !(u.high_m > 0.0 && u.high_m <= MAX_HOLLOW_M) {
            return Err(format!(
                "under.high_m is above 0 and up to {MAX_HOLLOW_M} m"
            ));
        }
        if s.half_width_m <= 0.0 || s.side_m != 0.0 {
            return Err("a hollow under the ground has a half_width_m and no side_m".into());
        }
        if s.only != Some(Only::Dig) || !matches!(s.change, Change::ToM(_)) || s.is_dam() {
            return Err("a hollow under the ground is dug to its floor (only: dig, to_m)".into());
        }
        if u.open && s.line.len() != 1 {
            return Err("a shaft is one point".into());
        }
    }
    match &s.change {
        Change::ByM(m) => {
            if !(m.abs() <= MAX_CHANGE_M && *m != 0.0) {
                return Err(format!(
                    "by_m is metres added (or below 0, taken), up to {MAX_CHANGE_M}"
                ));
            }
            if s.only.is_some() {
                return Err("only goes with to_m: by_m already says dig or fill".into());
            }
        }
        Change::ToM(z) => {
            if s.is_dam() && z.len() != 1 {
                return Err("a dam's top is one level: to_m with one number".into());
            }
            if (z.len() != 1 && z.len() != s.line.len()) || z.iter().any(|x| !x.is_finite()) {
                return Err("to_m takes one level, or one for each point of the line".into());
            }
        }
    }
    Ok(())
}

/// Make a groundwork (or change it, or take it away): one
/// `record.groundwork` event. Returns its address.
pub fn set_groundwork(
    ch: &mut Chronicle,
    d: &GroundworkDraft,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<(Address, ContentHash), RecordError> {
    let bad = |why: String| RecordError::BadValue {
        kind: "groundwork".into(),
        why,
    };
    if d.world.segments().first().map(|s| s.kind()) != Some("u") {
        return Err(bad(format!(
            "{}: ground is on a world in a universe",
            d.world
        )));
    }
    let a = d
        .world
        .child_key("groundwork", &d.id)
        .map_err(|e| bad(format!("{:?}: {e}", d.id)))?;
    if d.writer.is_empty() {
        return Err(bad("no writer".into()));
    }
    let mut m = BTreeMap::new();
    m.insert("id".to_string(), text(&d.id));
    m.insert("writer".into(), text(&d.writer));
    if d.withdraw {
        m.insert("withdraw".into(), Value::Bool(true));
    } else {
        check(&d.shape).map_err(bad)?;
        let floats = |v: &mut dyn Iterator<Item = f64>| Value::Array(v.map(Value::Float).collect());
        m.insert(
            "lat_deg".into(),
            floats(&mut d.shape.line.iter().map(|p| p[0])),
        );
        m.insert(
            "lon_deg".into(),
            floats(&mut d.shape.line.iter().map(|p| p[1])),
        );
        m.insert("half_width_m".into(), Value::Float(d.shape.half_width_m));
        m.insert("side_m".into(), Value::Float(d.shape.side_m));
        match &d.shape.change {
            Change::ByM(x) => m.insert("by_m".into(), Value::Float(*x)),
            Change::ToM(z) => m.insert("to_m".into(), floats(&mut z.iter().copied())),
        };
        if let Some(o) = d.shape.only {
            m.insert(
                "only".into(),
                text(match o {
                    Only::Dig => "dig",
                    Only::Fill => "fill",
                }),
            );
        }
        if let Some(f) = d.shape.freeboard_m {
            m.insert("freeboard_m".into(), Value::Float(f));
        }
        if let Some(apart) = d.shape.ruts_m {
            m.insert("ruts_m".into(), Value::Float(apart));
        }
        if d.shape.spots {
            m.insert("spots".into(), Value::Bool(true));
        }
        if let Some(w) = d.shape.sweeps {
            m.insert(
                "sweeps".into(),
                floats(&mut [w.stone_m, w.out_m, w.bared_m].into_iter()),
            );
        }
        if let Some(u) = &d.shape.under {
            m.insert("under_high_m".into(), Value::Float(u.high_m));
            if u.open {
                m.insert("under_open".into(), Value::Bool(true));
            }
        }
        for (k, v) in [
            ("name", &d.name),
            ("made_by", &d.made_by),
            ("kind", &d.kind),
        ] {
            if !v.is_empty() {
                m.insert(k.into(), text(v));
            }
        }
        let made_for = match &d.made_for {
            MadeFor::Kept => last_made_for(ch, &a),
            MadeFor::Nothing => None,
            MadeFor::Thing(x) => Some(x.to_string()),
        };
        for (k, v) in [
            ("made_for", &made_for),
            ("natural", &d.natural),
            ("reason", &d.reason),
            ("source", &d.source),
        ] {
            if let Some(v) = v {
                m.insert(k.into(), text(v));
            }
        }
    }
    let e = Event::new(EventBody {
        kind: kinds::GROUNDWORK.into(),
        subject: vec![a.clone(), d.world.clone()],
        occurred_at: at,
        activated_at: at,
        recognised_at: ch.next_stamp(),
        causes: vec![],
        payload: Payload {
            data: Some(Value::Map(m)),
            ..Default::default()
        },
        evidence: Evidence::Authored,
        publisher: publisher.clone(),
    })?;
    Ok((a, ch.append(e)?))
}

/// What the last form of the groundwork at `a` was made for.
fn last_made_for(ch: &Chronicle, a: &Address) -> Option<String> {
    let mut forms: Vec<&Event> = ch
        .events()
        .iter()
        .filter(|e| e.body.kind == kinds::GROUNDWORK && e.body.subject.first() == Some(a))
        .collect();
    forms.order_by_key(|e| e.order_key());
    forms
        .iter()
        .rev()
        .find_map(|e| match &e.body.payload.data {
            Some(Value::Map(m)) if !m.contains_key("withdraw") => {
                Some(field(m, "made_for").map(str::to_string))
            }
            _ => None,
        })?
}

/// Read one event's data: the groundwork, or none when it withdraws or does
/// not read.
fn read(e: &Event, m: &BTreeMap<String, Value>) -> Option<GroundworkRecord> {
    if matches!(m.get("withdraw"), Some(Value::Bool(true))) {
        return None;
    }
    let (la, lo) = (nums(m.get("lat_deg"))?, nums(m.get("lon_deg"))?);
    let shape = GroundShape {
        line: la.iter().zip(&lo).map(|(a, b)| [*a, *b]).collect(),
        half_width_m: num(m.get("half_width_m"))?,
        side_m: num(m.get("side_m"))?,
        change: match num(m.get("by_m")) {
            Some(x) => Change::ByM(x),
            None => Change::ToM(nums(m.get("to_m"))?),
        },
        only: match field(m, "only") {
            Some("dig") => Some(Only::Dig),
            Some("fill") => Some(Only::Fill),
            _ => None,
        },
        freeboard_m: num(m.get("freeboard_m")),
        ruts_m: num(m.get("ruts_m")),
        spots: matches!(m.get("spots"), Some(Value::Bool(true))),
        sweeps: nums(m.get("sweeps")).and_then(|v| match v[..] {
            [stone_m, out_m, bared_m] => Some(Sweep {
                stone_m,
                out_m,
                bared_m,
            }),
            _ => None,
        }),
        under: num(m.get("under_high_m")).map(|high_m| Under {
            high_m,
            open: matches!(m.get("under_open"), Some(Value::Bool(true))),
        }),
    };
    check(&shape).ok()?;
    let said = |k: &str| field(m, k).map(str::to_string);
    Some(GroundworkRecord {
        groundwork: e.body.subject.first()?.clone(),
        world: e.body.subject.get(1)?.clone(),
        id: said("id")?,
        shape,
        name: said("name").unwrap_or_default(),
        made_by: said("made_by").unwrap_or_default(),
        kind: said("kind").unwrap_or_default(),
        made_for: said("made_for").and_then(|x| x.parse().ok()),
        natural: said("natural"),
        artificial: true,
        since_s: Some(e.body.occurred_at.s),
        until_s: None,
        writer: said("writer").unwrap_or_default(),
        reason: said("reason"),
        source: said("source"),
        event: e.id.hex(),
    })
}

/// Every groundwork made by `at`, in the order made, with `until_s` on those
/// a later event (also by `at`) changed or took away. One that is changed
/// keeps its place in the order: the ground is laid as if it had always been
/// so.
pub fn history<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
) -> Vec<GroundworkRecord> {
    let mut sel: Vec<&Event> = events
        .into_iter()
        .filter(|e| e.body.kind == kinds::GROUNDWORK && e.body.activated_at <= at)
        .collect();
    sel.order_by_key(|e| e.order_key());
    // By address: its place in the order, and every form it had.
    let mut order: Vec<Vec<GroundworkRecord>> = vec![];
    let mut place: BTreeMap<Address, usize> = BTreeMap::new();
    for e in sel {
        let (Some(a), Some(Value::Map(m))) = (e.body.subject.first(), &e.body.payload.data) else {
            continue;
        };
        let new = read(e, m);
        let i = match place.get(a) {
            Some(i) => *i,
            None => {
                place.insert(a.clone(), order.len());
                order.push(vec![]);
                order.len() - 1
            }
        };
        if let Some(last) = order[i].last_mut() {
            last.until_s.get_or_insert(e.body.occurred_at.s);
        }
        order[i].extend(new);
    }
    order.into_iter().flatten().collect()
}

/// The groundworks lying on `world` at `at`, in the order they are laid, as
/// `audience` is told of them. One made for a thing in `hidden` (what they do
/// not know of) is left out before the rest are numbered.
pub fn groundworks_at<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
    world: &Address,
    audience: &str,
    hidden: &BTreeSet<Address>,
) -> Vec<GroundworkRecord> {
    history(events, at)
        .into_iter()
        .filter(|g| g.until_s.is_none() && g.world == *world)
        .filter(|g| g.made_for.as_ref().is_none_or(|x| !hidden.contains(x)))
        .enumerate()
        .map(|(i, g)| g.told_to(audience, i + 1))
        .collect()
}
