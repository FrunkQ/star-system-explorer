//! The one record for every resolved thing (R0, `handover/design/SSE4-one-engine-interface.md`).
//!
//! From a galaxy to a rock, a statistical thing made specific is a `Thing`:
//! its address, the level row that made it, how it came to be, its share of
//! the parent's stock, its life line, the events that made it and its own
//! facts. A Thing nobody kept is a stub, rebuilt from its address whenever
//! asked. `keep_event` is the one way anything becomes permanent: one
//! timeless `thing.keep` event that fixes the record, so a later rule change
//! never moves it.

use serde::{Deserialize, Serialize};
use sse_chronicle::{
    Chronicle, Event, EventBody, EventError, Evidence, Payload, Publisher, State, UniverseTime,
};
use sse_core::cbor::Value;
use sse_core::{Address, ContentHash};
use std::collections::BTreeMap;

/// The chronicle event kind every keep writes.
pub const KEEP_KIND: &str = "thing.keep";

/// Stored fact names (section 2 of the interface page).
pub mod fact {
    pub const LEVEL: &str = "thing.level";
    pub const HOW: &str = "thing.how";
    pub const KEY_VERSION: &str = "thing.key_version";
    pub const KEPT_BY: &str = "thing.kept_by";
    pub const CAUSES: &str = "thing.causes";
    pub const BORN: &str = "life.born_s";
    pub const ENDS: &str = "life.ends_s";
    /// Prefix of a claim on the parent's stock: `claim.<stock id>`.
    pub const CLAIM: &str = "claim.";
}

/// Where a Thing came from.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum How {
    /// Drawn by its level's rules from its address and the seed.
    Drawn,
    /// A drawn thing with authored values laid over it, claiming first.
    Pinned,
    /// Made by hand, not drawn at all.
    Authored,
    /// From a real catalogue.
    Catalogued,
}

impl How {
    pub fn name(self) -> &'static str {
        match self {
            How::Drawn => "drawn",
            How::Pinned => "pinned",
            How::Authored => "authored",
            How::Catalogued => "catalogued",
        }
    }
    pub fn parse(s: &str) -> Option<How> {
        Some(match s {
            "drawn" => How::Drawn,
            "pinned" => How::Pinned,
            "authored" => How::Authored,
            "catalogued" => How::Catalogued,
            _ => return None,
        })
    }
    /// The chronicle evidence a keep of this kind carries.
    pub fn evidence(self) -> Evidence {
        match self {
            How::Drawn => Evidence::Resolved,
            How::Pinned | How::Authored => Evidence::Authored,
            How::Catalogued => Evidence::Catalogued,
        }
    }
    /// True for a Thing supplied from outside, which claims before drawn siblings.
    pub fn claims_first(self) -> bool {
        self != How::Drawn
    }
}

/// Why a Thing is kept. A look keeps only on a level whose row says so
/// (`look_keeps`: the thing would otherwise vanish); every other reason is
/// a deed and always keeps (Alex 6 Dec, question 5 of the audit).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Keep {
    Look,
    Name,
    Visit,
    Scan,
    Edit,
    Pin,
}

impl Keep {
    pub const ALL: [Keep; 6] = [
        Keep::Look,
        Keep::Name,
        Keep::Visit,
        Keep::Scan,
        Keep::Edit,
        Keep::Pin,
    ];
    pub fn name(self) -> &'static str {
        match self {
            Keep::Look => "look",
            Keep::Name => "name",
            Keep::Visit => "visit",
            Keep::Scan => "scan",
            Keep::Edit => "edit",
            Keep::Pin => "pin",
        }
    }
    pub fn parse(s: &str) -> Option<Keep> {
        Keep::ALL.into_iter().find(|k| k.name() == s)
    }
}

/// A whole life line, seconds from the universe origin.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Life {
    pub born_s: i64,
    pub ends_s: i64,
}

/// One resolved thing, at any level.
#[derive(Clone, Debug, PartialEq)]
pub struct Thing {
    pub address: Address,
    /// The id of the level row that made it.
    pub level: String,
    pub how: How,
    /// The row's key version when it was made.
    pub key_version: u32,
    /// Why it is kept; empty for a stub.
    pub kept_by: Vec<Keep>,
    /// Its share of the parent's stock, by stock id, in whole units.
    pub claims: BTreeMap<String, u64>,
    pub life: Option<Life>,
    /// The events that made or changed it.
    pub causes: Vec<ContentHash>,
    /// Its own numbers, under its level's fact prefix.
    pub facts: BTreeMap<String, Value>,
}

impl Thing {
    /// A stub: drawn, kept by nobody.
    pub fn stub(address: Address, level: &str, key_version: u32) -> Self {
        Thing {
            address,
            level: level.into(),
            how: How::Drawn,
            key_version,
            kept_by: vec![],
            claims: BTreeMap::new(),
            life: None,
            causes: vec![],
            facts: BTreeMap::new(),
        }
    }

    pub fn is_stub(&self) -> bool {
        self.kept_by.is_empty()
    }

    /// The stored form: the Thing's own facts plus the `thing.*`, `claim.*`
    /// and `life.*` lines.
    pub fn to_facts(&self) -> BTreeMap<String, Value> {
        let mut f = self.facts.clone();
        f.insert(fact::LEVEL.into(), Value::Text(self.level.clone()));
        f.insert(fact::HOW.into(), Value::Text(self.how.name().into()));
        f.insert(
            fact::KEY_VERSION.into(),
            Value::Int(self.key_version as i128),
        );
        f.insert(fact::KEPT_BY.into(), kept_value(&self.kept_by));
        for (id, n) in &self.claims {
            f.insert(format!("{}{id}", fact::CLAIM), Value::Int(*n as i128));
        }
        if let Some(l) = self.life {
            f.insert(fact::BORN.into(), Value::Int(l.born_s as i128));
            f.insert(fact::ENDS.into(), Value::Int(l.ends_s as i128));
        }
        if !self.causes.is_empty() {
            f.insert(
                fact::CAUSES.into(),
                Value::Array(self.causes.iter().map(|c| Value::Text(c.hex())).collect()),
            );
        }
        f
    }

    /// Read a Thing back from the facts at an address; `None` when nothing
    /// is kept there (no `thing.level`, or it was released).
    pub fn from_facts(address: &Address, f: &BTreeMap<String, Value>) -> Option<Thing> {
        let level = match f.get(fact::LEVEL) {
            Some(Value::Text(t)) => t.clone(),
            _ => return None,
        };
        let how = match f.get(fact::HOW) {
            Some(Value::Text(t)) => How::parse(t)?,
            _ => How::Drawn,
        };
        let int = |k: &str| match f.get(k) {
            Some(Value::Int(v)) => Some(*v),
            _ => None,
        };
        let key_version = int(fact::KEY_VERSION).unwrap_or(1) as u32;
        let kept_by = match f.get(fact::KEPT_BY) {
            Some(Value::Array(a)) => a
                .iter()
                .filter_map(|v| match v {
                    Value::Text(t) => Keep::parse(t),
                    _ => None,
                })
                .collect(),
            _ => vec![],
        };
        let claims = f
            .iter()
            .filter_map(|(k, v)| match (k.strip_prefix(fact::CLAIM), v) {
                (Some(id), Value::Int(n)) => Some((id.to_string(), *n as u64)),
                _ => None,
            })
            .collect();
        let life = match (int(fact::BORN), int(fact::ENDS)) {
            (Some(b), Some(e)) => Some(Life {
                born_s: b as i64,
                ends_s: e as i64,
            }),
            _ => None,
        };
        let causes = match f.get(fact::CAUSES) {
            Some(Value::Array(a)) => a
                .iter()
                .filter_map(|v| match v {
                    Value::Text(t) => ContentHash::parse(t),
                    _ => None,
                })
                .collect(),
            _ => vec![],
        };
        let facts = f
            .iter()
            .filter(|(k, v)| !is_engine_fact(k) && **v != Value::Null)
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        Some(Thing {
            address: address.clone(),
            level,
            how,
            key_version,
            kept_by,
            claims,
            life,
            causes,
            facts,
        })
    }
}

fn kept_value(k: &[Keep]) -> Value {
    Value::Array(k.iter().map(|k| Value::Text(k.name().into())).collect())
}

/// True for a fact the engine owns rather than the level.
pub fn is_engine_fact(k: &str) -> bool {
    k.starts_with("thing.") || k.starts_with(fact::CLAIM) || k == fact::BORN || k == fact::ENDS
}

/// The kept Thing at `address`, if any.
pub fn kept(state: &State, address: &Address) -> Option<Thing> {
    state
        .facts
        .get(address)
        .and_then(|f| Thing::from_facts(address, f))
}

/// Every kept Thing of one level, in address order.
pub fn kept_of(state: &State, level: &str) -> Vec<Thing> {
    state
        .facts
        .iter()
        .filter(|(_, f)| matches!(f.get(fact::LEVEL), Some(Value::Text(t)) if t == level))
        .filter_map(|(a, f)| Thing::from_facts(a, f))
        .collect()
}

/// The event that keeps `thing` for `reason`, or `None` when it is already
/// kept for that reason (keeping twice does nothing).
///
/// The first keep writes the whole record. A later keep for a new reason
/// adds the reason only, so the record stays as first kept. A keep with a
/// `how` other than drawn (a pin) writes the whole record again: an authored
/// value replaces a drawn one.
pub fn keep_event(
    chronicle: &Chronicle,
    state: &State,
    thing: &Thing,
    reason: Keep,
    publisher: Publisher,
) -> Result<Option<Event>, EventError> {
    let before = kept(state, &thing.address);
    let facts = match &before {
        Some(old) if !(thing.how.claims_first() && reason == Keep::Pin) => {
            if old.kept_by.contains(&reason) {
                return Ok(None);
            }
            let mut by = old.kept_by.clone();
            by.push(reason);
            by.sort();
            let mut f = BTreeMap::new();
            f.insert(fact::KEPT_BY.to_string(), kept_value(&by));
            f
        }
        _ => {
            let mut t = thing.clone();
            let mut by = before.map(|o| o.kept_by).unwrap_or_default();
            by.extend(t.kept_by.iter().copied());
            by.push(reason);
            by.sort();
            by.dedup();
            t.kept_by = by;
            t.to_facts()
        }
    };
    let mut set = BTreeMap::new();
    set.insert(thing.address.clone(), facts);
    Event::new(EventBody {
        kind: KEEP_KIND.into(),
        subject: vec![thing.address.clone()],
        occurred_at: UniverseTime::ORIGIN,
        activated_at: UniverseTime::ORIGIN,
        recognised_at: chronicle.next_stamp(),
        causes: thing.causes.clone(),
        payload: Payload {
            set,
            ..Default::default()
        },
        evidence: thing.how.evidence(),
        publisher,
    })
    .map(Some)
}

/// The event that releases a kept Thing back to its stub: every fact it
/// stored is removed. `None` when nothing is kept there.
pub fn release_event(
    chronicle: &Chronicle,
    state: &State,
    address: &Address,
    publisher: Publisher,
) -> Result<Option<Event>, EventError> {
    let Some(f) = state.facts.get(address) else {
        return Ok(None);
    };
    if Thing::from_facts(address, f).is_none() {
        return Ok(None);
    }
    let mut unset = BTreeMap::new();
    unset.insert(address.clone(), f.keys().cloned().collect());
    Event::new(EventBody {
        kind: KEEP_KIND.into(),
        subject: vec![address.clone()],
        occurred_at: UniverseTime::ORIGIN,
        activated_at: UniverseTime::ORIGIN,
        recognised_at: chronicle.next_stamp(),
        causes: vec![],
        payload: Payload {
            unset,
            ..Default::default()
        },
        evidence: Evidence::Authored,
        publisher,
    })
    .map(Some)
}
