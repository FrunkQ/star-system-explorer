//! Ship designs (SD1, one ship design record; lock-in review "no record for a
//! hand-built ship"): the campaign's own designs, placed on a craft or not.
//! A design is one `ship.design` event about its own address
//! (`u:<id>/design:<id>`), written to the universe chronicle, not the GM's
//! record: a design is a public fact about ships, and a published or
//! downloaded campaign (which drops the record) keeps its crafts' designs. The design itself rides as `design`, JSON in
//! sse-nav's `Design` shape (`sse.design/1`) that the record stores and
//! never reads. A later event for the same design replaces it; a withdrawal
//! ends it. A craft points at one by its id (`construct.design`
//! `{design: <id>}`); the craft keeps its own crew, cargo and propellant.
//! Designs live in the event's `data` only, never in the fold's facts, so no
//! physics flow reads them except through `ship_sums`.

use crate::{field, kinds, RecordError};
use serde::{Deserialize, Serialize};
use sse_chronicle::{Chronicle, Event, EventBody, Evidence, Payload, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash};
use std::collections::BTreeMap;

/// A design to keep (or withdraw).
#[derive(Clone, PartialEq, Debug)]
pub struct DesignDraft {
    /// The universe it belongs to (`u:<id>`).
    pub root: Address,
    pub id: String,
    pub name: String,
    /// The design, JSON (sse-nav `Design`).
    pub design: String,
    pub writer: String,
    pub reason: Option<String>,
    /// The import or pack it comes from, for "Why?" ("v3:<file>#<id>").
    pub source: Option<String>,
    pub withdraw: bool,
}

/// A design as the record reads it back.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DesignRecord {
    pub address: Address,
    pub id: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    pub design: String,
    pub since_s: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_s: Option<i64>,
    pub writer: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    /// The event that wrote it.
    pub event: String,
}

fn text(v: &str) -> Value {
    Value::Text(v.into())
}

/// Keep a design (or withdraw one): one `ship.design` event. Returns its address.
pub fn keep_design(
    ch: &mut Chronicle,
    d: &DesignDraft,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<(Address, ContentHash), RecordError> {
    let bad = |w: String| RecordError::BadValue {
        kind: "design".into(),
        why: w,
    };
    if d.root.segments().len() != 1 || d.root.last().kind() != "u" {
        return Err(bad(format!(
            "{}: a design belongs to a universe (u:<id>)",
            d.root
        )));
    }
    let address = d
        .root
        .child_key("design", &d.id)
        .map_err(|e| bad(format!("{:?}: {e}", d.id)))?;
    if d.writer.is_empty() {
        return Err(bad("no writer".into()));
    }
    if !d.withdraw {
        sse_core::json::value(&d.design)
            .map_err(|e| bad(format!("the design is not JSON: {e}")))?;
    }
    let mut m = BTreeMap::new();
    m.insert("id".to_string(), text(&d.id));
    if !d.name.is_empty() {
        m.insert("name".into(), text(&d.name));
    }
    if !d.withdraw {
        m.insert("design".into(), text(&d.design));
    }
    m.insert("writer".into(), text(&d.writer));
    if let Some(r) = &d.reason {
        m.insert("reason".into(), text(r));
    }
    if let Some(s) = &d.source {
        m.insert("source".into(), text(s));
    }
    if d.withdraw {
        m.insert("withdraw".into(), Value::Bool(true));
    }
    let e = Event::new(EventBody {
        kind: kinds::DESIGN.into(),
        subject: vec![address.clone()],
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
    Ok((address, ch.append(e)?))
}

/// Read one `ship.design` event: the design, and whether it withdraws.
fn design_of(e: &Event) -> Option<(DesignRecord, bool)> {
    if e.body.kind != kinds::DESIGN {
        return None;
    }
    let Some(Value::Map(m)) = &e.body.payload.data else {
        return None;
    };
    let r = DesignRecord {
        address: e.body.subject.first()?.clone(),
        id: field(m, "id")?.to_string(),
        name: field(m, "name").unwrap_or("").to_string(),
        design: field(m, "design").unwrap_or("").to_string(),
        since_s: e.body.occurred_at.s,
        until_s: None,
        writer: field(m, "writer").unwrap_or("").to_string(),
        reason: field(m, "reason").map(str::to_string),
        source: field(m, "source").map(str::to_string),
        event: e.id.hex(),
    };
    Some((r, matches!(m.get("withdraw"), Some(Value::Bool(true)))))
}

/// Every design kept by `at`, in fold order, with `until_s` on those a later
/// event (also by `at`) replaced or withdrew.
pub fn history<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
) -> Vec<DesignRecord> {
    let mut sel: Vec<&Event> = events
        .into_iter()
        .filter(|e| e.body.kind == kinds::DESIGN && e.body.activated_at <= at)
        .collect();
    sel.order_by_key(|e| e.order_key());
    let mut out: Vec<DesignRecord> = vec![];
    let mut live: BTreeMap<Address, usize> = BTreeMap::new();
    for e in sel {
        let Some((r, withdraw)) = design_of(e) else {
            continue;
        };
        if let Some(i) = live.remove(&r.address) {
            out[i].until_s = Some(r.since_s);
        }
        if !withdraw {
            live.insert(r.address.clone(), out.len());
            out.push(r);
        }
    }
    out
}

/// The designs in force at `at`.
pub fn designs_at<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
) -> Vec<DesignRecord> {
    history(events, at)
        .into_iter()
        .filter(|r| r.until_s.is_none())
        .collect()
}

/// The design `id` in force at `at`.
pub fn design_at<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
    id: &str,
) -> Option<DesignRecord> {
    designs_at(events, at).into_iter().find(|r| r.id == id)
}
