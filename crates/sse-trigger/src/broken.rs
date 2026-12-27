//! A craft broken up (DS1): one dated event sets one fact on it, and taking
//! it back unsets that fact at the same second, so the craft is whole again.
//!
//! The fact holds everything the break left (sse-nav `breakup`), worked out
//! once by the game master's machine, so every player's screen shows the same
//! pieces. Only a person does this: an overstressed hull never breaks by itself.

use crate::mount::{event, in_root, live};
use sse_chronicle::{Chronicle, Payload, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::{Address, ContentHash};
use std::collections::BTreeMap;

pub const BROKEN: &str = "construct.broken";
/// In the fact: whether players are told.
pub const TOLD: &str = "told";

pub mod kinds {
    pub const BREAK: &str = "construct.break";
    /// Whether players are told of it changed.
    pub const TELL: &str = "construct.break_told";
    pub const MEND: &str = "construct.mend";
}

/// Set `construct.broken` on `who`, which must be whole, at `at`. The second
/// it broke is written in from `at` itself: one that came through JSON is only
/// good to 64 s this far from the Big Bang.
pub fn breaks(
    universe: &mut Chronicle,
    root: &Address,
    who: &Address,
    mut what: Value,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<ContentHash, String> {
    in_root(root, who)?;
    live(&universe.state_at(at), who)?;
    if let Value::Map(m) = &mut what {
        m.insert("at_s".into(), Value::Int(at.s.into()));
    }
    write(universe, kinds::BREAK, who, Some(what), at, publisher)
}

/// Tell players of the break in force at `at`, or keep it from them; with no
/// `told`, take the break back as if it had never been.
pub fn amend(
    universe: &mut Chronicle,
    root: &Address,
    who: &Address,
    told: Option<bool>,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<ContentHash, String> {
    in_root(root, who)?;
    let st = universe.state_at(at);
    let Some(Value::Map(m)) = st.get(who, BROKEN) else {
        return Err(format!("{who} is not broken up at that time"));
    };
    let mut m = m.clone();
    // Both are dated the second it broke: it is that break players are told
    // of, or that never was, whenever the game master thinks of it.
    let from = match m.get("at_s") {
        Some(Value::Int(s)) => i64::try_from(*s).map_or(at, UniverseTime::seconds),
        _ => at,
    };
    let (kind, what) = match told {
        Some(t) => {
            m.insert(TOLD.into(), Value::Bool(t));
            (kinds::TELL, Some(Value::Map(m)))
        }
        None => (kinds::MEND, None),
    };
    write(universe, kind, who, what, from, publisher)
}

fn write(
    universe: &mut Chronicle,
    kind: &str,
    who: &Address,
    what: Option<Value>,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<ContentHash, String> {
    let mut p = Payload {
        set: BTreeMap::new(),
        unset: BTreeMap::new(),
        data: None,
    };
    match what {
        Some(v) => {
            p.set.insert(who.clone(), [(BROKEN.to_string(), v)].into());
        }
        None => {
            p.unset
                .insert(who.clone(), [BROKEN.to_string()].into_iter().collect());
        }
    }
    let e = event(kind, vec![who.clone()], at, p, universe, publisher)?;
    universe.append(e).map_err(|e| e.to_string())
}
