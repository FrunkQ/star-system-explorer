//! SV8: the copy of the campaign one audience holds. A player's screen used
//! to be sent every change the GM made and replay it, and only its scene was
//! filtered, so anyone who read the browser's own data read the GM's
//! secrets. Now the GM's kernel makes each audience a campaign of its own
//! out of what that audience has been told, and that is all their screen is
//! ever sent.
//!
//! What may go in is decided once, by the scene the audience would be shown
//! (`Kernel::scene_op`, the same one a sealed seat is sent): a thing not in
//! it is not in the copy, and neither is a fact it does not show. Everything
//! is withheld unless a line here puts it in, so a new kind of fact, event
//! or record stays with the GM until somebody says otherwise.
//!
//! Two things go that a card does not show. The copy keeps, beside the
//! facts, how each thing is shown (`Told`), since a player's kernel can not
//! work that out from facts it was never sent. And a world whose ground the
//! GM has opened to them sends the physical facts its picture is made from
//! (`quiet`), but as the universe made them: never a value the GM set and
//! has not told, nor that there is one.
//!
//! A copy is a set of parts, each known by the hash of what it says. What
//! changed is the parts to put in and the ones to take out, and the head is
//! the hash of the whole set, so a screen that missed or was sent a damaged
//! change knows at once.

use crate::protocol::args;
use crate::protocol::Response;
use crate::{err, flights, orbits, slot, tags, world_chains, Kernel, Universe};
use serde::{Deserialize, Serialize};
use sse_chronicle::{
    kinds, Chronicle, Event, EventBody, Evidence, Payload, Publisher, SessionStamp, State,
    UniverseTime,
};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash};
use sse_observe::scene::{Scene, SceneFact, SceneNote, SceneSubject, GM};
use sse_record::groundworks as works;
use sse_record::{holdings, lights, links, Audience};
use sse_trigger::broken::{BROKEN, TOLD};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) const COPY_FORMAT: &str = "sse4-copy-1";

/// How many of an audience's last copies are remembered, so a screen a few
/// changes behind is still sent only what it lacks.
const REMEMBERED: usize = 6;

/// How a thing is shown to the audience the copy is for: what its scene says
/// that its facts do not.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub(crate) struct Told {
    address: Address,
    view: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    tags: Vec<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    undisclosed: bool,
    /// Nothing its drawn face shows is kept from them, so it may be drawn.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    face: bool,
    /// Lines that are no fact on the copy: "not yet scanned", a range, a name
    /// the naming layers made.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    lines: Vec<SceneFact>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    marks: BTreeMap<String, Vec<String>>,
    /// Facts sent for a picture and shown nowhere.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    quiet: Vec<String>,
}

/// One part of a copy. `n` is its place among the parts of the same date.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
struct Part {
    #[serde(default, skip_serializing_if = "is_zero")]
    n: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    main: Option<EventBody>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    record: Option<EventBody>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    told: Option<Told>,
}
fn is_zero(n: &u32) -> bool {
    *n == 0
}

type Parts = BTreeMap<ContentHash, Vec<u8>>;

/// Who a copy is for: an audience, the lens the GM has put on their screen,
/// and the worlds whose ground is open to it besides those whose faces are.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Debug, Default)]
pub(crate) struct Whose {
    audience: String,
    lens: Option<String>,
    grounds: BTreeSet<Address>,
}

/// The heads of the copies last made, and what was in each.
pub(crate) type Made = BTreeMap<Whose, Vec<(ContentHash, BTreeSet<ContentHash>)>>;

/// The copy a player's kernel holds.
#[derive(Clone, Debug)]
pub(crate) struct Held {
    parts: Parts,
    head: ContentHash,
    told: BTreeMap<Address, Told>,
}

fn head_of(of: &Header, parts: impl Iterator<Item = ContentHash>) -> ContentHash {
    let mut h = sse_core::hash::Hasher::new("sse.copy.v1/head");
    h.update(serde_json::to_string(of).expect("plain").as_bytes());
    for p in parts {
        h.update(&p.0);
    }
    h.finish()
}

/// What a copy says of itself, whole or changed.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
struct Header {
    format: String,
    audience: String,
    root: String,
    seed: String,
}

/// What the campaign says of itself that every table has: its date and how
/// it is written.
const TABLES_OWN: [&str; 2] = [orbits::CAMPAIGN_NOW_FIELD, orbits::CAMPAIGN_CALENDARS_FIELD];

/// What a world's drawn face shows.
const FACE: [&str; 6] = [
    "surface.",
    "atmosphere.",
    "ocean.",
    "planet.",
    "life.",
    "settlements.",
];

/// Facts a picture of a world or its star is drawn from. A name here is sent
/// for a world whose ground is open to the audience, whether or not its card
/// shows it, and only ever as the universe made it.
///
/// Only names the kernel's own fact table has: a name a pack or a later hand
/// makes up is nothing the ground is drawn from, and stays.
const PICTURE: [&str; 20] = [
    "activity.",
    "atmosphere.",
    "belt.",
    "body.",
    "early.",
    "field.",
    "hydrosphere.",
    "interior.",
    "life.",
    "makeup.",
    "orbit.",
    "planet.",
    "ring.",
    "sea.",
    "shape.",
    "spin.",
    "star.",
    "surface.",
    "system.",
    "time.",
];

/// Facts that say where a world is and how it stands on a date. Sent, on the
/// same terms, for a world whose orbit they are shown and for what it goes
/// round: a card may keep a star's mass back, but the orbit drawn needs it.
const MOTION: [&str; 15] = [
    "orbit.",
    "parent",
    "spin.",
    "time.",
    "body.kind",
    "body.mass",
    "body.radius",
    "body.rotation_period",
    "body.initial_spin_rate",
    "body.obliquity",
    "body.j2",
    "body.prime_meridian",
    "body.moment_of_inertia_factor",
    "interior.tidal_k2_over_q",
    "system.",
];

/// What a megastructure they are shown is measured against: the size, pull
/// and turning of what it is built round, and its system's stars' light. Sent
/// on the same terms: with none of it a ring they know of has no width.
const BUILT_ROUND: [&str; 7] = [
    "body.kind",
    "body.mass",
    "body.radius",
    "body.rotation_period",
    "spin.",
    "star.effective_temperature",
    "star.luminosity",
];

/// How a craft they know of is held, points and came apart: what `ships_at`
/// tells of any ship to whoever knows it is there, whoever set it. Nothing of
/// it goes for the time it is held to something they do not know of.
const CRAFT: [&str; 3] = ["mount.", "construct.heading", BROKEN];
/// What the GM says grows on a world: the picture of its ground shows it.
const PLANTS: &str = "life.plants.";
const MOUNTED_ON: &str = "mount.on";

/// The things `of` a world a picture of it or its place needs: itself, what
/// it hangs from and goes round, and its system's stars.
fn with_hosts(of: &Address, main: &State, into: &mut BTreeSet<Address>) {
    let mut look = vec![of.clone()];
    while let Some(a) = look.pop() {
        if !into.insert(a.clone()) {
            continue;
        }
        if let Some(h) = main.get(&a, "orbit.host").and_then(address_in) {
            look.push(h);
        }
        if a.last().kind() == "sys" {
            into.extend(
                main.facts
                    .iter()
                    .filter(|(x, f)| a.contains(x) && f.contains_key("star.luminosity"))
                    .map(|(x, _)| x.clone()),
            );
        }
        look.extend(a.parent());
    }
}

fn address_in(v: &Value) -> Option<Address> {
    match v {
        Value::Text(t) => t.parse().ok(),
        _ => None,
    }
}

/// Event kinds a copy keeps by name, because a reader looks for them. Any
/// other is sent as plain facts set.
const KINDS: [&str; 6] = [
    kinds::RESOLVE,
    kinds::AUTHORED_SET,
    kinds::EVOLVE_TRANSITION,
    orbits::CAMPAIGN_NOW,
    orbits::CAMPAIGN_CALENDARS,
    crate::adopt::ADOPT_V3,
];

fn grown(e: &Event) -> bool {
    matches!(
        e.body.evidence,
        Evidence::Catalogued | Evidence::Derived | Evidence::Resolved
    )
}

/// The things an audience may not be told are there, by address, and the
/// words a log may call them by.
struct Hidden {
    root: String,
    addresses: BTreeSet<String>,
    words: BTreeSet<String>,
}

impl Hidden {
    /// Whether `w`, an address, is a hidden thing or something of one.
    fn address(&self, w: &str) -> bool {
        let mut at = w;
        loop {
            if self.addresses.contains(at) {
                return true;
            }
            match at.rsplit_once('/') {
                Some((up, _)) => at = up,
                None => return false,
            }
        }
    }
    fn a(&self, a: &Address) -> bool {
        self.address(&a.to_string())
    }
    /// Whether a text names one anywhere in it (JSON kept as text included).
    fn text(&self, t: &str) -> bool {
        t.match_indices(self.root.as_str()).any(|(i, _)| {
            let word: &str = &t[i..];
            let end = word
                .find(|c: char| c.is_whitespace() || "\"'`,;()[]{}<>\\|".contains(c))
                .unwrap_or(word.len());
            let word = word[..end].trim_end_matches(['.', ':', '!', '?']);
            self.address(word)
        })
    }
    fn value(&self, v: &Value) -> bool {
        match v {
            Value::Text(t) => self.text(t),
            Value::Array(a) => a.iter().any(|x| self.value(x)),
            Value::Map(m) => m.iter().any(|(k, x)| self.text(k) || self.value(x)),
            _ => false,
        }
    }
    /// Whether a flight log's piece names one, by address, name or key.
    fn json(&self, v: &serde_json::Value) -> bool {
        match v {
            serde_json::Value::String(s) => {
                self.text(s) || self.words.contains(&s.to_ascii_lowercase())
            }
            serde_json::Value::Array(a) => a.iter().any(|x| self.json(x)),
            serde_json::Value::Object(m) => m.values().any(|x| self.json(x)),
            _ => false,
        }
    }
}

/// What an audience can say where a ship is by.
struct Knows {
    shown: Vec<String>,
    placed: Vec<String>,
    /// The worlds known of without their orbits, by address and name.
    unplaced: BTreeSet<String>,
}

impl Knows {
    /// Whether a flight log's course names a world their machine can't place.
    fn unplaced(&self, piece: &serde_json::Value) -> bool {
        fn any(v: &serde_json::Value, of: &BTreeSet<String>) -> bool {
            match v {
                serde_json::Value::String(s) => of.contains(s),
                serde_json::Value::Array(a) => a.iter().any(|x| any(x, of)),
                serde_json::Value::Object(m) => m.values().any(|x| any(x, of)),
                _ => false,
            }
        }
        piece["state"]["kind"] == "course" && any(&piece["state"], &self.unplaced)
    }
}

fn plain(pack: &str) -> Publisher {
    Publisher::new(pack, "", "")
}

/// Events for the copy, gathered with where each stood, so that those of one
/// thing on one date keep their order and no gap says that something was left
/// out. Two things' events on a date need no order: numbered together, one
/// change to a campaign entered on one date would number all of it again.
#[derive(Default)]
struct Gathered(Vec<(UniverseTime, u64, EventBody)>);

impl Gathered {
    fn put(&mut self, order: u64, mut body: EventBody) {
        body.recognised_at = SessionStamp(0);
        body.causes = vec![];
        self.0.push((body.activated_at, order, body));
    }
    fn placed(mut self) -> Vec<(u32, EventBody)> {
        self.0.order_by_key(|(t, o, _)| (*t, *o));
        let mut out = Vec::with_capacity(self.0.len());
        let mut last: BTreeMap<(UniverseTime, Option<Address>), (u64, u32)> = BTreeMap::new();
        for (t, o, body) in self.0 {
            let of = (t, body.subject.first().cloned());
            let n = match last.get(&of) {
                Some((lo, n)) => n + u32::from(*lo != o),
                None => 0,
            };
            last.insert(of, (o, n));
            out.push((n, body));
        }
        out
    }
}

/// One form of a dated record item, for writing it again.
struct Form<D> {
    slot: String,
    since: i64,
    until: Option<i64>,
    draft: D,
}

/// The forms and the endings a list of dated items is written again as: an
/// item that ends, or that the audience stops hearing of, is withdrawn then.
fn rewritten<D: Clone>(forms: Vec<Form<D>>, ended: impl Fn(&mut D)) -> Vec<(i64, D)> {
    let forms: Vec<Form<D>> = forms
        .into_iter()
        .filter(|f| f.until.is_none_or(|u| u > f.since))
        .collect();
    let starts: BTreeSet<(String, i64)> = forms.iter().map(|f| (f.slot.clone(), f.since)).collect();
    let mut out = vec![];
    for f in forms {
        out.push((f.since, f.draft.clone()));
        if let Some(u) = f.until.filter(|u| !starts.contains(&(f.slot, *u))) {
            let mut d = f.draft;
            ended(&mut d);
            out.push((u, d));
        }
    }
    out
}

/// A fact's life: when, which event, and the value (none: taken away).
type Line<'a> = Vec<(UniverseTime, usize, Option<&'a Value>)>;

impl Kernel {
    /// The parts of the copy `whose` may hold, and the campaign's own
    /// pictures its tags carry.
    fn copy_parts(&mut self, whose: &Whose) -> Result<(Parts, Vec<String>), Response> {
        let (told, sets) = self.told_all(whose)?;
        let names = self.facts();
        let stack_tags = self.observe.tags.clone();
        let u = self.universe()?;
        let root = u.root.clone();
        let ever = UniverseTime::seconds(i64::MAX);
        let (main, record) = (u.chronicle.state_at(ever), u.record.state_at(ever));

        let faces = faces_open(u, &told, &main, &sets);

        // Everything the campaign ever spoke of that they have not been told of.
        let mut known: BTreeSet<Address> = told.keys().cloned().collect();
        for a in told.keys() {
            let mut up = a.parent();
            while let Some(p) = up {
                up = p.parent();
                known.insert(p);
            }
        }
        known.insert(root.clone());
        let mut hidden = Hidden {
            root: root.to_string(),
            addresses: BTreeSet::new(),
            words: BTreeSet::new(),
        };
        let mut seen: BTreeSet<&Address> = BTreeSet::new();
        for e in u.chronicle.events().iter().chain(u.record.events()) {
            for a in e
                .body
                .subject
                .first()
                .into_iter()
                .chain(e.body.payload.set.keys())
            {
                if seen.insert(a) && !known.contains(a) {
                    hidden.addresses.insert(a.to_string());
                }
            }
        }
        let called = |a: &Address, into: &mut BTreeSet<String>| {
            for s in [&main, &record] {
                if let Some(Value::Text(t)) = s.get(a, "name") {
                    into.insert(t.to_ascii_lowercase());
                }
            }
            into.insert(a.last().key().to_ascii_lowercase());
        };
        // Facts told as something else (`sse_observe::known::Cover`): a value
        // shown that was ever given as a cover there.
        let whose_covers: Vec<String> = [sse_observe::view::EVERYONE]
            .into_iter()
            .chain(sse_core::access::members(&whose.audience))
            .map(|w| sse_observe::known::told_field(w, ""))
            .collect();
        let mut covered: BTreeSet<(&Address, &str)> = BTreeSet::new();
        for (a, facts) in u
            .chronicle
            .events()
            .iter()
            .flat_map(|e| &e.body.payload.set)
        {
            let Some(s) = told.get(a) else { continue };
            for (key, v) in facts {
                let Some(f) = whose_covers.iter().find_map(|p| key.strip_prefix(p)) else {
                    continue;
                };
                let shown = s.facts.iter().find(|x| x.field == f);
                let cover = sse_observe::Cover::read(v).map(|c| c.told);
                if cover.is_some() && shown.is_some_and(|x| x.value == cover) {
                    covered.insert((a, f));
                }
            }
        }
        let mut open_words = BTreeSet::from(["star".to_string(), String::new()]);
        for a in seen {
            // What it is really called is as secret as a hidden thing's name.
            if covered.contains(&(a, "name")) {
                called(a, &mut hidden.words);
                open_words.insert(a.last().key().to_ascii_lowercase());
                continue;
            }
            let set = if known.contains(a) {
                &mut open_words
            } else {
                &mut hidden.words
            };
            called(a, set);
        }
        hidden.words = &hidden.words - &open_words;

        // The worlds whose ground is open to them, with what lights and pulls
        // on each: its hosts and its system's stars.
        let mut pictured = BTreeSet::new();
        let landed = whose.grounds.iter().filter(|g| told.contains_key(*g));
        for g in landed.chain(&faces) {
            with_hosts(g, &main, &mut pictured);
        }
        let mut moving = BTreeSet::new();
        for (a, s) in &told {
            let orbit = |f: &SceneFact| f.field == "orbit.semi_major_axis" && f.value.is_some();
            if s.facts.iter().any(orbit) {
                with_hosts(a, &main, &mut moving);
            }
        }
        let mut built_round = BTreeSet::new();
        for (a, s) in &told {
            let form = |f: &SceneFact| {
                f.field == "construct.design"
                    && matches!(&f.value, Some(Value::Map(m)) if m.contains_key("form"))
            };
            if s.facts.iter().any(form) {
                if let Some(h) = sse_core::body::host_of(a, main.facts.get(a)) {
                    with_hosts(&h, &main, &mut built_round);
                }
            }
        }
        built_round.retain(|a| known.contains(a));
        moving.retain(|a| known.contains(a));
        pictured.retain(|a| known.contains(a));

        let mut parts = vec![];
        let mut mains = Gathered::default();
        let mut records = Gathered::default();
        let mut quietly: BTreeMap<Address, BTreeSet<String>> = BTreeMap::new();
        let mut rows: BTreeMap<Address, Told> = BTreeMap::new();
        // What a thing is told to be that no event says: a value one of the
        // campaign's chains set, or one told instead of the truth.
        let mut only_told: BTreeMap<&Address, BTreeMap<String, Value>> = BTreeMap::new();
        for (a, s) in &told {
            let mut row = Told {
                address: a.clone(),
                view: s.view.clone(),
                tags: s.tags.clone(),
                undisclosed: s.undisclosed,
                face: faces.contains(a),
                lines: vec![],
                marks: BTreeMap::new(),
                quiet: vec![],
            };
            for f in &s.facts {
                if f.value.as_ref().is_some_and(|v| hidden.value(v)) {
                    continue;
                }
                let fact = main.get(a, &f.field).or_else(|| record.get(a, &f.field));
                if f.value.is_none() || (fact.is_none() && f.field.starts_with("name.")) {
                    row.lines.push(f.clone());
                } else if let (Some(v), None) = (&f.value, fact) {
                    let of = only_told.entry(a).or_default();
                    of.insert(f.field.clone(), v.clone());
                }
                if f.value.is_some() && !f.marks.is_empty() {
                    row.marks.insert(f.field.clone(), f.marks.clone());
                }
            }
            rows.insert(a.clone(), row);
        }
        for (a, facts) in seats_among_the_stars(u, &told, &main, &whose.audience) {
            // For their sky: on the system's own card only where they are shown it.
            if let Some(s) = told.get(&a) {
                let on_card = |f: &String| s.facts.iter().any(|x| x.field == *f);
                let unsaid = facts.keys().filter(|f| !on_card(f)).cloned();
                quietly.entry(a.clone()).or_default().extend(unsaid);
            }
            // Nobody's doing: where a system is, and the star the sky has there.
            let mut payload = Payload::default();
            payload.set.insert(a.clone(), facts);
            mains.put(
                0,
                EventBody {
                    kind: kinds::AUTHORED_SET.into(),
                    subject: vec![a],
                    occurred_at: UniverseTime::seconds(0),
                    activated_at: UniverseTime::seconds(0),
                    recognised_at: SessionStamp(0),
                    causes: vec![],
                    payload,
                    evidence: Evidence::Resolved,
                    publisher: plain("sse.kernel"),
                },
            );
        }
        for (a, facts) in only_told {
            // As old as the thing itself.
            let since = u
                .chronicle
                .events()
                .iter()
                .filter(|e| e.body.payload.set.contains_key(a))
                .map(|e| (e.body.activated_at, e.body.occurred_at))
                .min();
            let (activated_at, occurred_at) =
                since.unwrap_or((UniverseTime::seconds(0), UniverseTime::seconds(0)));
            let mut payload = Payload::default();
            payload.set.insert(a.clone(), facts);
            mains.put(
                0,
                EventBody {
                    kind: kinds::AUTHORED_SET.into(),
                    subject: vec![a.clone()],
                    occurred_at,
                    activated_at,
                    recognised_at: SessionStamp(0),
                    causes: vec![],
                    payload,
                    evidence: Evidence::Resolved,
                    publisher: plain("sse.kernel"),
                },
            );
        }

        let their_tags: BTreeSet<&str> = told
            .values()
            .flat_map(|s| s.tags.iter().map(String::as_str))
            .collect();
        // TG16: each tag they know goes wearing what it carries, its group's
        // where it has none of its own, and with no word of the group: who
        // else is in it, or that there is one, is the GM's.
        let all_tags = crate::campaign_tags(u, &stack_tags)?;
        let mut worn: BTreeMap<String, Value> = BTreeMap::new();
        let mut pack_looks: BTreeMap<String, Value> = BTreeMap::new();
        let mut images: BTreeSet<String> = BTreeSet::new();
        for tag in &their_tags {
            let Some((pack, d)) = all_tags.tags.get(*tag) else {
                continue;
            };
            let look = all_tags.look_of(tag);
            images.extend(
                look.carries
                    .get(tags::IMAGE)
                    .filter(|i| i.starts_with("asset:"))
                    .cloned(),
            );
            let text = |s: Result<String, _>| Value::Text(s.expect("plain data"));
            if pack == "campaign" {
                let mut out = d.clone();
                out.group = None;
                out.wear(look);
                if out != *d {
                    worn.insert(
                        format!("{}{tag}", tags::CAMPAIGN_FIELD),
                        text(serde_json::to_string(&out)),
                    );
                }
            } else if look != stack_tags.look_of(tag) {
                pack_looks.insert(
                    format!("{}{tag}", tags::LOOK_TAG),
                    text(serde_json::to_string(&look)),
                );
            }
        }
        if !pack_looks.is_empty() {
            let mut payload = Payload::default();
            payload.set.insert(root.clone(), pack_looks);
            records.put(
                0,
                EventBody {
                    kind: tags::CAMPAIGN_KIND.into(),
                    subject: vec![root.clone()],
                    occurred_at: UniverseTime::seconds(0),
                    activated_at: UniverseTime::seconds(0),
                    recognised_at: SessionStamp(0),
                    causes: vec![],
                    payload,
                    evidence: Evidence::Authored,
                    publisher: plain("sse.kernel"),
                },
            );
        }
        for (ch, state, out, of_record) in [
            (&u.chronicle, &main, &mut mains, false),
            (&u.record, &record, &mut records, true),
        ] {
            let mut order: Vec<&Event> = ch.events().iter().collect();
            order.order_by_key(|e| e.order_key());
            // What each thing they know of was, fact by fact.
            let mut lives: BTreeMap<(&Address, &str), Line> = BTreeMap::new();
            let mut born_grown: BTreeSet<&Address> = BTreeSet::new();
            for (i, e) in order.iter().enumerate() {
                let (p, at) = (&e.body.payload, e.body.activated_at);
                for (a, fields) in &p.unset {
                    if known.contains(a) {
                        for f in fields {
                            lives.entry((a, f)).or_default().push((at, i, None));
                        }
                    }
                }
                for (a, fields) in &p.set {
                    if known.contains(a) {
                        if grown(e) {
                            born_grown.insert(a);
                        }
                        for (f, v) in fields {
                            lives.entry((a, f)).or_default().push((at, i, Some(v)));
                        }
                    }
                }
            }
            // When each craft was held to something hidden, and to nothing hidden again.
            let held: BTreeMap<&Address, Vec<(UniverseTime, usize, bool)>> = lives
                .iter()
                .filter(|((_, f), _)| *f == MOUNTED_ON)
                .map(|((a, _), life)| {
                    let life = life
                        .iter()
                        .map(|(t, i, v)| (*t, *i, v.is_some_and(|v| hidden.value(v))));
                    (*a, life.collect())
                })
                .collect();
            let kept_back = |a: &Address, t: UniverseTime, i: usize| {
                held.get(a).is_some_and(|l| {
                    l.iter()
                        .rev()
                        .find(|(at, j, _)| (*at, *j) <= (t, i))
                        .is_some_and(|x| x.2)
                })
            };
            // By event and thing: the facts of it that go.
            let mut going: BTreeMap<(usize, &Address), Payload> = BTreeMap::new();
            for ((a, f), mut life) in lives {
                let shown = told
                    .get(a)
                    .and_then(|s| s.facts.iter().find(|x| x.field == f))
                    .and_then(|x| x.value.as_ref())
                    .or_else(|| (of_record && *a == root).then(|| worn.get(f)).flatten());
                let campaign = *a == root
                    && match f.strip_prefix(tags::CAMPAIGN_FIELD) {
                        Some(tag) => of_record && their_tags.contains(tag),
                        None => !of_record && TABLES_OWN.contains(&f),
                    };
                let picture = !of_record
                    && shown.is_none()
                    && ((pictured.contains(a) && PICTURE.iter().any(|p| f.starts_with(p)))
                        || (moving.contains(a) && MOTION.iter().any(|p| f.starts_with(p)))
                        || (built_round.contains(a)
                            && BUILT_ROUND.iter().any(|p| f.starts_with(p))))
                    && names.knows(f)
                    && !sse_observe::THE_GMS_DOING.contains(&f)
                    && !excepted(&main, a, &whose.audience, f)
                    && !told
                        .get(a)
                        .is_some_and(|s| s.facts.iter().any(|x| x.field == f && x.band.is_some()));
                let actor = of_record && f == sse_record::ACTOR_KIND && told.contains_key(a);
                let craft =
                    !of_record && told.contains_key(a) && CRAFT.iter().any(|p| f.starts_with(p));
                if shown.is_none() && !campaign && !picture && !actor && !craft {
                    continue;
                }
                if craft {
                    let broke_untold = |v: &Value| {
                        f == BROKEN
                            && !matches!(v, Value::Map(m) if m.get(TOLD) == Some(&Value::Bool(true)))
                    };
                    life.retain(|(t, i, v)| {
                        v.is_none_or(|v| !kept_back(a, *t, *i) && !broke_untold(v))
                    });
                }
                if picture {
                    // As the universe made it. A thing the GM made has only
                    // the facts they gave it, and what grows round those the
                    // GM has put on a world is in front of their eyes.
                    let stood_on = whose.grounds.contains(a) && f.starts_with(PLANTS);
                    if born_grown.contains(a) && !stood_on {
                        life.retain(|(_, i, _)| grown(order[*i]));
                    }
                }
                // The last word at each date.
                let mut line: Line = vec![];
                for x in life {
                    match line.last_mut() {
                        Some(l) if l.0 == x.0 => *l = x,
                        _ => line.push(x),
                    }
                }
                line.retain(|(_, _, v)| v.is_none_or(|v| !hidden.value(v)));
                while line.first().is_some_and(|x| x.2.is_none()) {
                    line.remove(0);
                }
                // Shown rounded, or worked out by a chain: what they are told is the fact.
                let other = shown.filter(|v| state.get(a, f) != Some(v));
                if covered.contains(&(a, f)) {
                    // Told so all along: when the truth last changed is a clue.
                    line.truncate(1);
                    if let (Some(l), Some(v)) = (line.first_mut(), shown) {
                        l.2 = Some(v);
                    }
                } else if other.is_some() {
                    line.drain(..line.len().saturating_sub(1));
                }
                // A thing goes by the name they are told, at every date: what
                // it was called before may say what it was meant to be.
                if line.len() > 1 && (f == "name" || f.starts_with("name.")) {
                    let last = line.pop().and_then(|x| x.2);
                    line.truncate(1);
                    line[0].2 = last;
                }
                if line.is_empty() {
                    continue;
                }
                if shown.is_none() && !campaign {
                    quietly.entry(a.clone()).or_default().insert(f.to_string());
                }
                for (_, i, v) in line {
                    let p = going.entry((i, a)).or_default();
                    match other.or(v) {
                        Some(v) => {
                            p.set
                                .entry(a.clone())
                                .or_default()
                                .insert(f.to_string(), v.clone());
                        }
                        None => p.unset.entry(a.clone()).or_default().push(f.to_string()),
                    }
                }
            }
            for ((i, a), mut payload) in going {
                let e = &order[i].body;
                if of_record && e.kind == sse_record::kinds::SET {
                    // A kept value's history is read by its kind; why it
                    // changed and what it was before are the GM's.
                    let kind = payload
                        .set
                        .values()
                        .flat_map(|m| m.keys())
                        .chain(payload.unset.values().flatten())
                        .next()
                        .cloned()
                        .unwrap_or_default();
                    payload.data = Some(Value::Map([("kind".into(), Value::Text(kind))].into()));
                }
                // Who set a day goes with it, or their machine would let the
                // tides lock a world the GM's does not.
                if let (Some(told), Some(was)) = (payload.set.get_mut(a), e.payload.set.get(a)) {
                    if told.contains_key(crate::adopt::DAY) {
                        let marks = crate::adopt::DAY_MARKS.iter();
                        told.extend(
                            marks.filter_map(|k| Some((k.to_string(), was.get(*k)?.clone()))),
                        );
                    }
                }
                let keep = KINDS.contains(&e.kind.as_str())
                    || (of_record
                        && [sse_record::kinds::SET, sse_record::kinds::ACTOR]
                            .contains(&e.kind.as_str()));
                out.put(
                    i as u64,
                    EventBody {
                        kind: if keep {
                            e.kind.clone()
                        } else {
                            kinds::AUTHORED_SET.into()
                        },
                        subject: vec![a.clone()],
                        occurred_at: e.occurred_at,
                        activated_at: e.activated_at,
                        recognised_at: SessionStamp(0),
                        causes: vec![],
                        payload,
                        // That the GM called it impossible is told by the
                        // marks on what they are shown, or not at all.
                        evidence: match e.evidence {
                            Evidence::AuthoredImpossible => Evidence::Authored,
                            other => other,
                        },
                        publisher: plain(&e.publisher.pack),
                    },
                );
            }
            if of_record {
                continue;
            }
            for (i, e) in order.iter().enumerate() {
                let b = &e.body;
                if b.kind == crate::adopt::ADOPT_FORMATION
                    && b.subject.first().is_some_and(|s| pictured.contains(s))
                {
                    if let Some(request) = as_made(b, told.get(&b.subject[0])) {
                        out.put(
                            i as u64,
                            EventBody {
                                subject: vec![b.subject[0].clone()],
                                payload: Payload {
                                    data: Some(request),
                                    ..Default::default()
                                },
                                publisher: plain(&b.publisher.pack),
                                ..b.clone()
                            },
                        );
                    }
                }
            }
        }

        // The designs their ships are drawn from, by the id a shown craft names.
        let mut drawn: BTreeSet<&str> = BTreeSet::new();
        for s in told.values() {
            for f in s.facts.iter().filter(|f| f.field == "construct.design") {
                if let Some(Value::Map(m)) = &f.value {
                    if let Some(Value::Text(id)) = m.get("design") {
                        drawn.insert(id);
                    }
                }
            }
        }
        let forms = sse_record::designs::history(u.chronicle.events(), ever)
            .into_iter()
            .filter(|d| drawn.contains(d.id.as_str()) && !hidden.text(&d.design))
            .map(|d| Form {
                slot: d.id.clone(),
                since: d.since_s,
                until: d.until_s,
                draft: sse_record::designs::DesignDraft {
                    root: root.clone(),
                    id: d.id,
                    name: d.name,
                    design: d.design,
                    writer: GM.into(),
                    reason: None,
                    source: None,
                    withdraw: false,
                },
            })
            .collect();
        let late = u.chronicle.len();
        written(
            &mut mains,
            late,
            rewritten(forms, |d| d.withdraw = true),
            |ch, d, at| sse_record::designs::keep_design(ch, d, at, &plain(GM)).map(|_| ()),
        )?;

        let audience = Audience::everyone();
        let who = whose.audience.as_str();
        let late = u.record.len();

        let forms = links::history(u.record.events(), ever)
            .into_iter()
            .filter(|l| l.visible_to(who) && !hidden.a(&l.a) && !hidden.a(&l.b))
            .map(|l| Form {
                slot: l.id.clone(),
                since: l.since_s,
                until: l.until_s,
                draft: links::LinkDraft {
                    root: root.clone(),
                    id: l.id,
                    a: l.a,
                    b: l.b,
                    name: l.name,
                    kind: l.kind,
                    one_way: l.one_way,
                    nav: l.nav.filter(|n| !hidden.text(n)),
                    tier: None,
                    audience: audience.clone(),
                    writer: GM.into(),
                    reason: None,
                    source: None,
                    withdraw: false,
                },
            })
            .collect();
        written(
            &mut records,
            late,
            rewritten(forms, |d| d.withdraw = true),
            |ch, d, at| links::set_link(ch, d, at, &plain(GM)).map(|_| ()),
        )?;

        let forms = lights::history(u.record.events(), ever)
            .into_iter()
            .filter(|l| l.visible_to(who) && !hidden.a(&l.parent))
            .map(|l| Form {
                slot: l.light.to_string(),
                since: l.since_s,
                until: l.until_s,
                draft: lights::LightDraft {
                    parent: l.parent,
                    id: l.id,
                    kind: l.kind,
                    name: l.name,
                    flux_lm: l.flux_lm,
                    beam_deg: l.beam_deg,
                    colour_k: l.colour_k,
                    spread_m: l.spread_m,
                    at: l.at,
                    aim: l.aim,
                    on: l.on,
                    audience: audience.clone(),
                    writer: GM.into(),
                    reason: None,
                    source: None,
                    withdraw: false,
                },
            })
            .collect();
        written(
            &mut records,
            late,
            rewritten(forms, |d| d.withdraw = true),
            |ch, d, at| lights::set_light(ch, d, at, &plain(GM)).map(|_| ()),
        )?;

        let layers: BTreeSet<String> = u
            .record
            .events()
            .iter()
            .filter(|e| e.body.kind == sse_record::kinds::HOLD)
            .filter_map(|e| match &e.body.payload.data {
                Some(Value::Map(m)) => match m.get("layer") {
                    Some(Value::Text(l)) => Some(l.clone()),
                    _ => None,
                },
                _ => None,
            })
            .collect();
        for layer in layers {
            let forms = holdings::history(u.record.events(), &layer, ever)
                .into_iter()
                .filter(|h| {
                    h.visible_to(who)
                        && !hidden.a(&h.place)
                        && !hidden.text(&h.key)
                        && !h.by.as_deref().is_some_and(|b| hidden.text(b))
                })
                .map(|h| Form {
                    slot: format!(
                        "{} {:?} {}",
                        h.place,
                        h.status,
                        match h.status {
                            holdings::Status::Holds => "",
                            holdings::Status::Claims => h.by.as_deref().unwrap_or(&h.key),
                            holdings::Status::Influences => &h.key,
                        }
                    ),
                    since: h.since_s,
                    until: h.until_s,
                    draft: holdings::HoldDraft {
                        place: h.place,
                        layer: h.layer,
                        key: h.key,
                        status: h.status,
                        strength: h.strength,
                        extent: h.extent,
                        by: h.by,
                        tier: None,
                        audience: audience.clone(),
                        writer: GM.into(),
                        reason: None,
                        source: None,
                        withdraw: false,
                    },
                })
                .collect();
            written(
                &mut records,
                late,
                rewritten(forms, |d| d.withdraw = true),
                |ch, d, at| holdings::hold(ch, d, at, &plain(GM)).map(|_| ()),
            )?;
        }

        // Worked ground, in the order it is laid. What was dug for a thing
        // they do not know of is not there: their ground lies as it lay.
        let mut ground: BTreeMap<Address, Vec<works::GroundworkRecord>> = BTreeMap::new();
        for g in works::history(u.record.events(), ever) {
            if hidden.a(&g.world) || g.made_for.as_ref().is_some_and(|x| !told.contains_key(x)) {
                continue;
            }
            ground.entry(g.world.clone()).or_default().push(g);
        }
        for (_, laid) in ground {
            // One passed off as natural goes by its number, and with the
            // ground laid before it: never when it was made.
            let mut number: BTreeMap<Address, usize> = BTreeMap::new();
            let mut last = 0;
            let mut forms = vec![];
            for g in laid {
                let next = number.len() + 1;
                let n = *number.entry(g.groundwork.clone()).or_insert(next);
                let natural = g.natural.is_some();
                if natural && g.until_s.is_some() {
                    continue;
                }
                let made = g.since_s.unwrap_or(0);
                let since = if natural { last } else { made };
                last = since.max(last);
                let id = if natural { n.to_string() } else { g.id };
                forms.push(Form {
                    slot: id.clone(),
                    since,
                    until: g.until_s,
                    draft: works::GroundworkDraft {
                        world: g.world,
                        id,
                        shape: g.shape,
                        name: if natural { String::new() } else { g.name },
                        made_by: if natural { String::new() } else { g.made_by },
                        kind: if natural { String::new() } else { g.kind },
                        made_for: works::MadeFor::Nothing,
                        natural: g.natural,
                        writer: GM.into(),
                        reason: None,
                        source: None,
                        withdraw: false,
                    },
                });
            }
            written(
                &mut records,
                late,
                rewritten(forms, |d| d.withdraw = true),
                |ch, d, at| works::set_groundwork(ch, d, at, &plain(GM)).map(|_| ()),
            )?;
        }

        // Notes, where their scene shows them.
        for n in sse_record::notes_at(u.record.events(), ever) {
            let at: Vec<&Address> = n
                .subjects
                .iter()
                .filter(|a| {
                    told.get(*a)
                        .is_some_and(|s| s.notes.iter().any(|x| same_note(x, &n)))
                })
                .collect();
            let Some(first) = at.first() else { continue };
            let said = told[*first]
                .notes
                .iter()
                .find(|x| same_note(x, &n))
                .expect("found above");
            let mut subjects: Vec<Address> = at.iter().map(|a| (*a).clone()).collect();
            for l in said.links.iter().filter(|l| !hidden.a(l)) {
                if !subjects.contains(l) {
                    subjects.push(l.clone());
                }
            }
            let d = sse_record::NoteDraft {
                subjects,
                text: n.text.clone(),
                tags: said.tags.clone(),
                by: n.by.clone(),
                audience: audience.clone(),
                tier: None,
                supersedes: None,
                narrative: n.narrative,
                arrives: None,
            };
            written(&mut records, late, vec![(n.at_s, d)], |ch, d, at| {
                sse_record::add_note(ch, d, at, &plain(GM)).map(|_| ())
            })?;
        }

        // Where each ship they know of has been, in terms of what they know.
        let logged: Vec<Address> = sse_record::flights::logged(u.record.events(), &root)
            .into_iter()
            .filter(|c| told.contains_key(c))
            .collect();
        let shown: Vec<String> = told.keys().map(|a| a.to_string()).collect();
        // Worlds they know of with no orbit told have no place on their machine: a course to one goes as its numbers.
        let is_world = |a: &Address| a.last().kind() == "body";
        let (placed, afar): (Vec<_>, Vec<_>) = told
            .iter()
            .partition(|(a, _)| !is_world(a) || moving.contains(*a) || pictured.contains(*a));
        let placed: Vec<String> = placed.iter().map(|(a, _)| a.to_string()).collect();
        let mut unplaced = BTreeSet::new();
        for (a, s) in afar {
            unplaced.insert(a.to_string());
            let names = s.facts.iter().filter(|f| f.field.starts_with("name"));
            unplaced.extend(names.filter_map(|f| match &f.value {
                Some(Value::Text(t)) => Some(t.to_string()),
                _ => None,
            }));
        }
        let knows = Knows {
            shown,
            placed,
            unplaced,
        };
        for c in logged {
            let entries = sse_record::flights::entries(self.universe()?.record.events(), &c, ever);
            for e in entries {
                for d in self.told_entry(&c, &e, &hidden, &knows) {
                    written(&mut records, late, vec![(e.written_s, d)], |ch, d, at| {
                        sse_record::flights::write(ch, d, at, &plain(GM)).map(|_| ())
                    })?;
                }
            }
        }

        for (a, mut row) in rows {
            row.quiet = quietly.remove(&a).unwrap_or_default().into_iter().collect();
            parts.push(Part {
                told: Some(row),
                ..Default::default()
            });
        }
        parts.extend(mains.placed().into_iter().map(|(n, b)| Part {
            n,
            main: Some(b),
            ..Default::default()
        }));
        parts.extend(records.placed().into_iter().map(|(n, b)| Part {
            n,
            record: Some(b),
            ..Default::default()
        }));
        let parts = parts
            .iter()
            .map(|p| {
                let bytes = sse_core::cbor::to_canonical(p).expect("parts are plain data");
                (key_of(&bytes), bytes)
            })
            .collect();
        Ok((parts, images.into_iter().collect()))
    }

    /// Every thing the audience is shown anywhere, as their scenes show it:
    /// each system's own, so with what the campaign's chains set in it.
    fn told_all(
        &mut self,
        whose: &Whose,
    ) -> Result<(BTreeMap<Address, SceneSubject>, world_chains::Sets), Response> {
        let mut sets = world_chains::Sets::new();
        if world_chains::sets_any(|_| true) {
            let state = self
                .universe()?
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX));
            let systems: BTreeSet<Address> = state.facts.keys().filter_map(system_of).collect();
            for sys in systems {
                sets.extend(self.sets_around(&sys, i64::MAX)?);
            }
        }
        // With no data views nothing can be told, and nothing is.
        if self.observe.setup.is_none() {
            return Ok((BTreeMap::new(), sets));
        }
        let root = self.universe()?.root.to_string();
        let scene = self.scene_with(
            whose.audience.clone(),
            root,
            whose.lens.clone(),
            i64::MAX,
            None,
            Some(sets.clone()),
        )?;
        let told = scene.subjects.into_iter();
        Ok((told.map(|s| (s.address.clone(), s)).collect(), sets))
    }

    /// One entry of a known ship's log as its audience is told it.
    fn told_entry(
        &mut self,
        c: &Address,
        e: &sse_record::flights::FlightEntry,
        hidden: &Hidden,
        knows: &Knows,
    ) -> Vec<sse_record::flights::FlightDraft> {
        use sse_record::flights::{Entry, FlightDraft};
        let Ok(mut body) = sse_core::json::value(&e.body) else {
            return vec![];
        };
        // Who wrote it, from what and why are the GM's own words.
        if let Some(m) = body.as_object_mut() {
            m.retain(|k, _| !["why", "writer", "src", "about"].contains(&k.as_str()));
        }
        let told = match (
            hidden.json(&body) || (e.entry == Entry::Piece && knows.unplaced(&body)),
            e.entry,
        ) {
            (false, _) => vec![body],
            (true, Entry::Piece) => self
                .retold(c, e, knows)
                .into_iter()
                .filter(|p| !hidden.json(p))
                .collect(),
            _ => vec![],
        };
        told.into_iter()
            .map(|body| FlightDraft {
                construct: c.clone(),
                entry: e.entry,
                body: body.to_string(),
                also: e.also.iter().filter(|a| !hidden.a(a)).cloned().collect(),
                withdraws: None,
                writer: GM.into(),
                reason: None,
            })
            .collect()
    }

    /// A piece at something hidden, told as an orbit round the nearest thing
    /// they know of; empty where the system can not say where it was.
    fn retold(
        &mut self,
        c: &Address,
        e: &sse_record::flights::FlightEntry,
        knows: &Knows,
    ) -> Vec<serde_json::Value> {
        let named = |s: &str| {
            let i = s.find("/sys:")?;
            let rest = &s[i + 1..];
            let end = rest.find(['/', '"', '\\']).unwrap_or(rest.len());
            let start = s[..i].rfind("u:")?;
            Some(s[start..i + 1 + end].to_string())
        };
        let Some(sys) = system_of(c)
            .map(|a| a.to_string())
            .or_else(|| named(&e.body))
        else {
            return vec![];
        };
        let Ok((nav, _)) = self.flight_nav(None, None, Some(&sys)) else {
            return vec![];
        };
        let Some(u) = self.universe.as_ref() else {
            return vec![];
        };
        flights::told_pieces(u, &nav, (&knows.shown, &knows.placed), c, &e.body)
            .iter()
            .map(|p| serde_json::to_value(p).expect("plain"))
            .collect()
    }

    pub(crate) fn audience_copy(
        &mut self,
        args::AudienceCopy {
            audience,
            lens,
            grounds,
            since,
        }: args::AudienceCopy,
    ) -> Result<Response, Response> {
        if audience == GM || audience.is_empty() {
            return Err(err(
                "bad_audience",
                "the GM holds the campaign itself: a copy is for a player audience",
            ));
        }
        let mut whose = Whose {
            audience,
            lens,
            grounds: BTreeSet::new(),
        };
        let root = self.universe()?.root.clone();
        if self.universe()?.copy.is_some() {
            return Err(err("is_a_copy", "this universe is a copy already"));
        }
        for g in grounds.unwrap_or_default() {
            whose.grounds.insert(crate::in_universe(&root, &g)?);
        }
        let (parts, images) = self.copy_parts(&whose)?;
        let u = self.universe()?;
        let header = Header {
            format: COPY_FORMAT.into(),
            audience: whose.audience.clone(),
            root: root.to_string(),
            seed: u.seed_text.clone(),
        };
        let head = head_of(&header, parts.keys().copied());
        let made = u.made.entry(whose).or_default();
        let before = since
            .as_deref()
            .and_then(|s| made.iter().find(|(h, _)| h.hex() == s))
            .map(|(h, keys)| (*h, keys.clone()));
        if made.last().is_none_or(|(h, _)| *h != head) {
            made.retain(|(h, _)| *h != head);
            made.push((head, parts.keys().copied().collect()));
            let over = made.len().saturating_sub(REMEMBERED);
            made.drain(..over);
        }
        let mut copy = serde_json::to_value(&header).expect("plain");
        copy["head"] = head.hex().into();
        let put = |keep: &dyn Fn(&ContentHash) -> bool| -> serde_json::Value {
            parts
                .iter()
                .filter(|(k, _)| keep(k))
                .map(|(_, b)| crate::adopt::hex(b))
                .collect::<Vec<_>>()
                .into()
        };
        match before {
            Some((h, had)) => {
                copy["since"] = h.hex().into();
                copy["put"] = put(&|k| !had.contains(k));
                copy["drop"] = had
                    .iter()
                    .filter(|k| !parts.contains_key(k))
                    .map(|k| k.hex())
                    .collect::<Vec<_>>()
                    .into();
            }
            None => copy["put"] = put(&|_| true),
        }
        Ok(Response::CopyMade {
            head: head.hex(),
            parts: parts.len() as u32,
            copy,
            images,
        })
    }

    pub(crate) fn take_copy(
        &mut self,
        args::TakeCopy { copy }: args::TakeCopy,
    ) -> Result<Response, Response> {
        let bad = |m: String| err("bad_copy", m);
        let header: Header =
            serde_json::from_value(copy.clone()).map_err(|e| bad(format!("{e}")))?;
        if header.format != COPY_FORMAT {
            return Err(bad(format!("format must be {COPY_FORMAT}")));
        }
        let since = copy["since"].as_str();
        let before = self.universe.as_ref().and_then(|u| u.copy.as_ref());
        let mut parts = match since {
            None => Parts::new(),
            Some(s) => match before.filter(|h| h.head.hex() == s) {
                Some(h) => h.parts.clone(),
                None => {
                    return Err(err(
                        "copy_behind",
                        "this change is to a copy this screen does not hold: ask for it whole",
                    ))
                }
            },
        };
        let texts = |k: &str| {
            copy[k]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|x| x.as_str())
        };
        // What a screen must read again: only what the parts that came or
        // went can change.
        let mut touched: BTreeSet<&str> = match since {
            Some(_) => BTreeSet::new(),
            None => ["system", "sky", "flights", "known", "record", "clock"].into(),
        };
        let mut touch = |bytes: &[u8]| {
            let Ok(p) = sse_core::cbor::from_canonical::<Part>(bytes) else {
                return;
            };
            if p.told.is_some() {
                touched.insert("known");
            }
            if p.main.is_some() {
                touched.extend(["system", "sky", "flights", "known", "clock"]);
            }
            if p.record.is_some() {
                touched.extend(["flights", "record", "known"]);
            }
        };
        let gone: BTreeSet<&str> = texts("drop").collect();
        for (_, b) in parts
            .iter()
            .filter(|(k, _)| gone.contains(k.hex().as_str()))
        {
            touch(b);
        }
        parts.retain(|k, _| !gone.contains(k.hex().as_str()));
        for p in texts("put") {
            let bytes = crate::adopt::unhex(p).ok_or_else(|| bad("a part is not hex".into()))?;
            touch(&bytes);
            parts.insert(key_of(&bytes), bytes);
        }
        let head = head_of(&header, parts.keys().copied());
        if copy["head"].as_str() != Some(head.hex().as_str()) {
            return Err(err(
                "copy_differs",
                "what arrived does not add up to the copy that was sent: ask for it whole",
            ));
        }
        let root: Address = header.root.parse().map_err(|e| bad(format!("root: {e}")))?;
        let mut told = BTreeMap::new();
        let (mut mains, mut records) = (vec![], vec![]);
        for (k, bytes) in &parts {
            let p: Part =
                sse_core::cbor::from_canonical(bytes).map_err(|e| bad(format!("part: {e:?}")))?;
            if let Some(t) = p.told {
                told.insert(t.address.clone(), t);
            }
            if let Some(b) = p.main {
                mains.push(((b.activated_at, p.n, *k), b));
            }
            if let Some(b) = p.record {
                records.push(((b.activated_at, p.n, *k), b));
            }
        }
        let line = |mut all: Vec<((UniverseTime, u32, ContentHash), EventBody)>| {
            all.order_by_key(|x| x.0);
            let mut ch = Chronicle::new();
            for (_, mut b) in all {
                b.recognised_at = ch.next_stamp();
                let e = Event::new(b).map_err(|e| err("bad_copy", format!("{e}")))?;
                ch.append(e).map_err(|e| err("bad_copy", format!("{e}")))?;
            }
            Ok::<_, Response>(ch)
        };
        let (chronicle, record) = (line(mains)?, line(records)?);
        // A system's formation run is the slow part of its picture: kept
        // while the request it comes from is the same.
        let mut runs = BTreeMap::new();
        if let Some(old) = self.universe.take_if(|u| u.root == root) {
            for (sys, run) in old.runs {
                let same = sys.parse::<Address>().is_ok_and(|a| {
                    let ask = |c: &Chronicle| {
                        crate::adopt::formation_request(c, &a)
                            .and_then(|r| serde_json::to_string(&r).ok())
                    };
                    ask(&old.chronicle) == ask(&chronicle)
                });
                if same {
                    runs.insert(sys, run);
                }
            }
        }
        let packs = self.stack.as_ref().map(|(s, _)| crate::pack_refs(s));
        let faces = told
            .values()
            .filter(|t| t.face)
            .map(|t| t.address.to_string())
            .collect();
        let u = Universe {
            root: root.clone(),
            seed: sse_core::Seed::from_text(&header.seed),
            seed_text: header.seed,
            chronicle,
            branches: BTreeMap::new(),
            packs: packs.unwrap_or_default(),
            looks: BTreeMap::new(),
            runs,
            record,
            flights: Default::default(),
            copy: Some(Held { parts, head, told }),
            made: BTreeMap::new(),
        };
        let r = Response::CopyTaken {
            root: root.to_string(),
            head: head.hex(),
            state_hash: crate::latest_hash(&u.chronicle),
            faces,
            touched: touched.into_iter().map(String::from).collect(),
        };
        self.universe = Some(u);
        Ok(r)
    }

    /// The scene on a copy: what its parts say, whoever is asked for.
    pub(crate) fn scene_of_copy(
        &self,
        audience: String,
        scope: &Address,
        at_s: i64,
    ) -> Option<Scene> {
        let u = self.universe.as_ref()?;
        let held = u.copy.as_ref()?;
        let at = UniverseTime::seconds(at_s);
        let ever = UniverseTime::seconds(i64::MAX);
        let (main, record) = (u.chronicle.state_at(at), u.record.state_at(at));
        let later =
            (at_s != i64::MAX).then(|| (u.chronicle.state_at(ever), u.record.state_at(ever)));
        let notes = sse_record::notes_at(u.record.events(), at);
        let mut subjects = vec![];
        for (a, t) in held.told.iter().filter(|(a, _)| scope.contains(a)) {
            let mut facts: BTreeMap<&str, SceneFact> = BTreeMap::new();
            for (f, v) in [&main, &record]
                .into_iter()
                .filter_map(|s| s.facts.get(a))
                .flatten()
                .filter(|(f, _)| !t.quiet.contains(f) && !f.starts_with("campaign."))
            {
                facts.insert(
                    f,
                    SceneFact {
                        field: f.clone(),
                        value: Some(v.clone()),
                        band: None,
                        placeholder: None,
                        marks: t.marks.get(f).cloned().unwrap_or_default(),
                    },
                );
            }
            // A thing that is not there yet has no "not yet scanned" either.
            let there = !facts.is_empty()
                || later
                    .as_ref()
                    .is_none_or(|(m, r)| !m.facts.contains_key(a) && !r.facts.contains_key(a));
            if there {
                for l in &t.lines {
                    facts.insert(&l.field, l.clone());
                }
            }
            let notes: Vec<SceneNote> = notes
                .iter()
                .filter(|n| n.about(a))
                .map(|n| SceneNote {
                    id: None,
                    at_s: n.at_s,
                    text: n.text.clone(),
                    tags: n.tags.clone(),
                    by: n.by.clone(),
                    links: n.subjects.iter().filter(|s| *s != a).cloned().collect(),
                })
                .collect();
            if facts.is_empty() && notes.is_empty() && !(there && !t.tags.is_empty()) {
                continue;
            }
            subjects.push(SceneSubject {
                address: a.clone(),
                view: t.view.clone(),
                facts: facts.into_values().collect(),
                tags: t.tags.clone(),
                notes,
                undisclosed: t.undisclosed,
            });
        }
        Some(Scene {
            audience,
            scope: scope.clone(),
            subjects,
        })
    }
}

/// The worlds whose whole face they may see drawn: they have been given
/// something of what a face shows, and nothing it shows is kept from them. A
/// face is one picture, drawn whole or not at all. What the GM added by hand to
/// a world the universe made is not on the copy, so it keeps no face shut: that
/// would tell them of it.
fn faces_open(
    u: &crate::Universe,
    told: &BTreeMap<Address, SceneSubject>,
    main: &State,
    sets: &world_chains::Sets,
) -> BTreeSet<Address> {
    let shows = |f: &str| FACE.iter().any(|p| f.starts_with(p));
    let mut made: BTreeMap<&Address, BTreeSet<&str>> = BTreeMap::new();
    for e in u.chronicle.events().iter().filter(|e| grown(e)) {
        for (a, fields) in &e.body.payload.set {
            let of = made.entry(a).or_default();
            of.extend(fields.keys().map(|f| f.as_str()).filter(|f| shows(f)));
        }
    }
    let mut out = BTreeSet::new();
    for (a, s) in told {
        let given: BTreeSet<&str> = s
            .facts
            .iter()
            .filter(|f| f.value.is_some() && shows(&f.field))
            .map(|f| f.field.as_str())
            .collect();
        let kept = |f: &str| shows(f) && !given.contains(f);
        let by_hand = |f: &str| made.get(a).is_some_and(|m| !m.contains(f));
        let facts = main.facts.get(a).into_iter().flatten();
        let shut = facts.map(|(f, _)| f).any(|f| kept(f) && !by_hand(f))
            || sets.get(a).is_some_and(|row| row.keys().any(|f| kept(f)));
        if !given.is_empty() && !shut {
            out.insert(a.clone());
        }
    }
    out
}

fn key_of(bytes: &[u8]) -> ContentHash {
    let mut h = sse_core::hash::Hasher::new("sse.copy.v1/part");
    h.update(bytes);
    h.finish()
}

fn same_note(x: &SceneNote, n: &sse_record::Note) -> bool {
    x.at_s == n.at_s && x.text == n.text && x.by == n.by
}

/// Has the GM set by hand who knows this one fact, for `audience` or any role
/// it joins: kept from one of them, it is not drawn for the rest unasked.
fn excepted(s: &State, a: &Address, audience: &str, f: &str) -> bool {
    sse_core::access::members(audience)
        .any(|w| s.get(a, &sse_observe::known::except_field(w, f)).is_some())
}

/// Where each system they know of stands among the galaxy's stars, and the
/// star their sky has there: the one the galaxy drew in that place, with the
/// system's own laid over it as far as they have been told of it or the
/// universe made it. What the GM set and has not told is no part of it.
fn seats_among_the_stars(
    u: &crate::Universe,
    told: &BTreeMap<Address, SceneSubject>,
    main: &State,
    audience: &str,
) -> BTreeMap<Address, BTreeMap<String, Value>> {
    let mut seats = BTreeMap::new();
    let of: Vec<(&Address, Address)> = told
        .keys()
        .filter(|a| main.get(a, slot::STAR_SLOT).is_some())
        .filter_map(|a| Some((a, slot::slot_of(main, a)?.0)))
        .collect();
    if of.is_empty() {
        return seats;
    }
    // What the universe last made each fact of theirs that a star is read by.
    let mut made: BTreeMap<(&Address, &str), &Value> = BTreeMap::new();
    let mut grew: BTreeSet<&Address> = BTreeSet::new();
    let mut order: Vec<&Event> = u.chronicle.events().iter().collect();
    order.order_by_key(|e| e.order_key());
    for e in order.into_iter().filter(|e| grown(e)) {
        for (a, facts) in &e.body.payload.set {
            grew.insert(a);
            for (f, v) in facts {
                if slot::READS.contains(&f.as_str()) {
                    made.insert((a, f), v);
                }
            }
        }
    }
    for (system, star) in of {
        let mut seen = State::default();
        for (a, s) in told
            .range(system.clone()..)
            .take_while(|(a, _)| system.contains(a))
        {
            for f in slot::READS {
                let shown = s.facts.iter().find(|x| x.field == f);
                let v = match shown {
                    Some(x) => x.value.as_ref(),
                    None if excepted(main, a, audience, f) => None,
                    // A star the GM made has only the facts they gave it.
                    None if !grew.contains(a) => main.get(a, f),
                    None => made.get(&(a, f)).copied(),
                };
                if let Some(v) = v {
                    let row = seen.facts.entry(a.clone()).or_default();
                    row.insert(f.to_string(), v.clone());
                }
            }
        }
        seats.insert(
            system.clone(),
            BTreeMap::from([(slot::STAR_SLOT.to_string(), Value::Text(star.to_string()))]),
        );
        if let Some(facts) = slot::pin_as_told(main, &star, system, &seen) {
            seats.insert(star, facts);
        }
    }
    seats
}

/// The system a place is in: the outermost, as `sets_around` reads it.
fn system_of(a: &Address) -> Option<Address> {
    let mut found = None;
    let mut up = Some(a.clone());
    while let Some(x) = up {
        up = x.parent();
        if x.last().kind() == "sys" {
            found = Some(x);
        }
    }
    found
}

/// Write items again on a chronicle of their own, by the record's own
/// writers, and gather the events.
fn written<D>(
    out: &mut Gathered,
    order: u64,
    items: Vec<(i64, D)>,
    write: impl Fn(&mut Chronicle, &D, UniverseTime) -> Result<(), sse_record::RecordError>,
) -> Result<(), Response> {
    let mut ch = Chronicle::new();
    let from = order + out.0.len() as u64;
    for (at, d) in &items {
        write(&mut ch, d, UniverseTime::seconds(*at))
            .map_err(|e| err("internal", format!("copy: {e}")))?;
    }
    for (i, e) in ch.events().iter().enumerate() {
        out.put(from + i as u64, e.body.clone());
    }
    Ok(())
}

/// The request a grown system came from, with nothing the GM asked of it
/// that its audience has not been told: pins never go, and a birth given by
/// hand goes only with its age.
fn as_made(b: &EventBody, system: Option<&SceneSubject>) -> Option<Value> {
    let Some(Value::Map(m)) = &b.payload.data else {
        return None;
    };
    let Some(Value::Map(request)) = m.get("request") else {
        return None;
    };
    let aged = system.is_some_and(|s| {
        s.facts
            .iter()
            .any(|f| f.field == "system.age" && f.value.is_some())
    });
    let by_star = matches!(request.get("from_star"), Some(Value::Text(_)));
    if !by_star && !aged {
        return None;
    }
    let kept: BTreeMap<String, Value> = request
        .iter()
        .filter(|(k, _)| {
            ["seed", "from_star", "system"].contains(&k.as_str())
                // (`now_`: the date it was grown up to, in the unit the request names.)
                || (aged && (*k == "birth" || k.starts_with("now_")))
        })
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    Some(Value::Map([("request".into(), Value::Map(kept))].into()))
}
