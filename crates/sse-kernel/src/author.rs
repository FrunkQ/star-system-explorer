//! The one way the kernel writes a fact change of its own: an authored event
//! (`authored.set` or a named kind) whose facts take effect at one date.
//!
//! `author_event` fills the parts every such event shares: occurred and
//! activated at the same date, no causes, authored evidence, and the
//! subject read off the facts it sets and unsets. A caller that needs more
//! (evidence marked impossible, causes, free data, a hand-picked subject)
//! changes the returned body before `seal`.

use crate::err;
use crate::protocol::Response;
use sse_chronicle::{Event, EventBody, Evidence, Payload, Publisher, SessionStamp, UniverseTime};
use sse_core::cbor::Value;
use sse_core::Address;
use std::collections::{BTreeMap, BTreeSet};

/// `set[address][field] = value`, as a payload carries it.
pub(crate) type Facts = BTreeMap<Address, BTreeMap<String, Value>>;

/// An authored event's body: `set` at `at`, stamped `stamp`, by `publisher`.
pub(crate) fn author_event(
    kind: &str,
    at: UniverseTime,
    stamp: SessionStamp,
    set: Facts,
    publisher: Publisher,
) -> EventBody {
    let subject = set.keys().cloned().collect();
    EventBody {
        kind: kind.into(),
        subject,
        occurred_at: at,
        activated_at: at,
        recognised_at: stamp,
        causes: vec![],
        payload: Payload {
            set,
            ..Default::default()
        },
        evidence: Evidence::Authored,
        publisher,
    }
}

/// Seal a body into an event, refusing one the chronicle would not take.
/// The subject is made to cover every address the payload unsets too.
pub(crate) fn seal(mut body: EventBody) -> Result<Event, Response> {
    if !body.payload.unset.is_empty() {
        let all: BTreeSet<Address> = body
            .subject
            .iter()
            .chain(body.payload.unset.keys())
            .cloned()
            .collect();
        body.subject = all.into_iter().collect();
    }
    Event::new(body).map_err(|e| err("bad_event", format!("{e}")))
}

/// Authored evidence, or evidence the GM marked as physically impossible.
pub(crate) fn evidence(impossible: bool) -> Evidence {
    if impossible {
        Evidence::AuthoredImpossible
    } else {
        Evidence::Authored
    }
}
