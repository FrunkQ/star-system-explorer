//! Tags that flows put on things by their tag blocks (`tag.add` and
//! `tag.remove`), laid beside the ones the packs' rules put on. What every
//! reader of tags asks, so the card, Find, a sifter and a player's view
//! cannot disagree.
//!
//! * A tag a flow says joins the rules' own; a tag a flow takes off goes,
//!   whatever rule or flow put it on; the GM's own word beats both.
//! * A rule may ask for a flow's tag, as it asks for any.
//! * A flow speaks for a thing once it has run for it, by its run nearest
//!   the date asked for ([`sse_physics::starts::tags_said`]).

use crate::Kernel;
use sse_core::predicate::Subject;
use sse_core::{cbor::Value, Seed};
use sse_physics::starts::FlowTag;
use sse_sift::{RuleSet, TagState, AUTHORED};
use std::collections::{BTreeMap, BTreeSet};

/// What marks a tag's `rule` as a flow: `flow:<id>`.
pub(crate) const BY_FLOW: &str = "flow:";

/// What the flows in force say of each thing.
pub(crate) type FlowTags = BTreeMap<String, Vec<FlowTag>>;

/// The tags `said` leaves on a thing: those put on, less those taken off.
fn left(said: &[FlowTag]) -> (BTreeMap<&str, &FlowTag>, BTreeSet<&str>) {
    let off: BTreeSet<&str> = said
        .iter()
        .filter(|t| t.said.off)
        .map(|t| t.said.tag.as_str())
        .collect();
    let mut on = BTreeMap::new();
    for t in said.iter().filter(|t| !t.said.off) {
        if !off.contains(t.said.tag.as_str()) {
            // Two flows that say one tag: the first in order gives the why.
            on.entry(t.said.tag.as_str()).or_insert(t);
        }
    }
    (on, off)
}

/// Every tag on a thing with what put it there: the packs' rules, what the
/// flows say of it, and the GM's own word over both.
pub(crate) fn tags_on(
    rules: &RuleSet,
    subject: &Subject,
    authored: &BTreeMap<String, bool>,
    seed: Option<&Seed>,
    said: Option<&Vec<FlowTag>>,
) -> BTreeMap<String, TagState> {
    let none = BTreeMap::new();
    let Some(said) = said else {
        return rules.apply_authored(subject, &none, authored, seed);
    };
    let (on, off) = left(said);
    let mut s = subject.clone();
    s.tags.extend(on.keys().map(|t| t.to_string()));
    let mut out = rules.apply_authored(&s, &none, authored, seed);
    out.retain(|t, by| by.rule == AUTHORED || !off.contains(t.as_str()));
    for (tag, t) in on {
        if authored.contains_key(tag) {
            continue;
        }
        out.entry(tag.to_string()).or_insert_with(|| TagState {
            tag: tag.to_string(),
            rule: format!("{BY_FLOW}{}", t.flow),
            evidence: vec![sse_sift::predicate::Read {
                field: t.said.of.clone(),
                value: t.said.value.map_or(Value::Bool(true), Value::Float),
            }],
        });
    }
    out
}

impl Kernel {
    /// What the flows in force say of everything at a date; the last word on
    /// a thing (`i64::MAX`) is read at the campaign's now.
    pub(crate) fn flow_tags(&self, at_s: i64) -> FlowTags {
        let flows = self.physics.flows();
        let mut out = sse_physics::starts::tags_said(&self.physics, self.asked_date(Some(at_s)));
        out.retain(|_, said| {
            said.retain(|t| flows.contains_key(&t.flow));
            !said.is_empty()
        });
        out
    }
}
