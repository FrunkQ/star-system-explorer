//! One layering rule for data (store packs design 7.1, SP2), first part:
//! **warnings, nothing refused.**
//!
//! Flows and boxes already need an explicit `replaces` to override a lower
//! pack's. Data (engines, ships, templates, tags, schemes...) let the higher
//! pack win silently. This finds every thing two packs both define, with
//! different content, and says which wins; a pack that means it names the
//! thing in `replaces` (`{"flow": "engines/paper.orion", "pack": ..,
//! "range": ..}`: a path with a `/` is a data thing, not a flow), and the
//! clash is then on purpose. The same id with the same content is one thing,
//! as the era rule already says (design 3.1). One-at-a-time things (a
//! calendar, a vocabulary) may sit in many packs; the highest is in force,
//! which is what the kernel already does for calendars (`load_calendar`).
//! Which keys are one-at-a-time is the key table's `whole` rule
//! ([`crate::keys`], settings door SD1); for by-id keys a silent clash now
//! refuses the stack in the kernel ([`crate::keys::by_id_refusals`]).
//!
//! Which things carry ids is read from their shape, one rule for every
//! family, so a new kind of content is covered the day a pack carries it:
//! a list of objects that each have a string `id`; a map whose values are
//! all objects and whose keys all look like ids (contain `.` or `-`); and,
//! one level down inside a family's own map, the same two shapes
//! (`templates/templates`, `tags/tags`, `nav_ships/ships`). Shared with the
//! app (`packages/ui-contract/src/pack-layering.ts`) through the cases in
//! `pack-layering-cases.json`.
use crate::keys::{rule_of, Rule};
use crate::label::is_neutral_key;
use crate::PackManifest;
use serde::Serialize;
use serde_json::Value as J;
use std::collections::BTreeMap;

/// A thing two or more packs define differently.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Clash {
    /// Family path and id, e.g. `engines/paper.orion`.
    pub thing: String,
    /// Packs defining it, bottom to top.
    pub packs: Vec<String>,
    /// The one in force (the highest).
    pub wins: String,
    /// True when the winner names it in `replaces`: on purpose.
    pub on_purpose: bool,
}

/// A one-at-a-time thing carried by more than one pack.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct OneAtATime {
    pub family: String,
    pub packs: Vec<String>,
    pub in_force: String,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Layering {
    pub clashes: Vec<Clash>,
    pub one_at_a_time: Vec<OneAtATime>,
}

impl Layering {
    /// Clashes nobody named: the ones the Packs screen warns about.
    pub fn silent(&self) -> impl Iterator<Item = &Clash> {
        self.clashes.iter().filter(|c| !c.on_purpose)
    }
}

fn looks_like_id(k: &str) -> bool {
    k.contains('.') || k.contains('-')
}

/// The (path, id, content) of every thing a family value defines.
pub fn things(family: &str, v: &J) -> Vec<(String, String, J)> {
    fn shaped(path: &str, v: &J) -> Option<Vec<(String, String, J)>> {
        match v {
            J::Array(a)
                if !a.is_empty() && a.iter().all(|x| x.get("id").and_then(J::as_str).is_some()) =>
            {
                Some(
                    a.iter()
                        .map(|x| {
                            (
                                path.to_string(),
                                x["id"].as_str().unwrap_or_default().to_string(),
                                x.clone(),
                            )
                        })
                        .collect(),
                )
            }
            J::Object(m)
                if !m.is_empty()
                    && m.values().all(J::is_object)
                    && m.keys().all(|k| looks_like_id(k)) =>
            {
                Some(
                    m.iter()
                        .map(|(k, x)| (path.to_string(), k.clone(), x.clone()))
                        .collect(),
                )
            }
            _ => None,
        }
    }
    if let Some(t) = shaped(family, v) {
        return t;
    }
    let mut out = Vec::new();
    if let J::Object(m) = v {
        for (k, x) in m {
            if let Some(t) = shaped(&format!("{family}/{k}"), x) {
                out.extend(t);
            }
        }
    }
    out
}

/// Data things a pack names in `replaces` (a path with a `/`).
fn data_replaces(p: &PackManifest) -> Vec<&str> {
    p.replaces
        .iter()
        .filter(|r| r.flow.contains('/'))
        .map(|r| r.flow.as_str())
        .collect()
}

/// Is this `replaces` entry a data thing rather than a flow or box?
pub fn is_data_thing(path: &str) -> bool {
    path.contains('/')
}

/// The layering of a stack, bottom first.
pub fn layering(stack: &[PackManifest]) -> Layering {
    let mut by_thing: BTreeMap<String, Vec<(String, J)>> = BTreeMap::new();
    let mut once: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for p in stack {
        for (k, v) in &p.provides.other {
            if is_neutral_key(k) {
                continue;
            }
            // A whole-block key (a calendar, a vocabulary, weather) has one
            // block in force, the top pack's: the key table says which keys.
            if rule_of(k) == Some(Rule::Whole) {
                once.entry(k.clone()).or_default().push(p.id.clone());
                continue;
            }
            let Ok(j) = serde_json::to_value(v) else {
                continue;
            };
            for (path, id, content) in things(k, &j) {
                by_thing
                    .entry(format!("{path}/{id}"))
                    .or_default()
                    .push((p.id.clone(), content));
            }
        }
    }
    let mut clashes = Vec::new();
    for (thing, defs) in by_thing {
        if defs.len() < 2 || defs.iter().all(|(_, c)| c == &defs[0].1) {
            continue;
        }
        let packs: Vec<String> = defs.iter().map(|(p, _)| p.clone()).collect();
        let wins = packs.last().cloned().unwrap_or_default();
        let on_purpose = stack
            .iter()
            .find(|p| p.id == wins)
            .is_some_and(|p| data_replaces(p).contains(&thing.as_str()));
        clashes.push(Clash {
            thing,
            packs,
            wins,
            on_purpose,
        });
    }
    let one_at_a_time = once
        .into_iter()
        .filter(|(_, ps)| ps.len() > 1)
        .map(|(family, packs)| OneAtATime {
            in_force: packs.last().cloned().unwrap_or_default(),
            family,
            packs,
        })
        .collect();
    Layering {
        clashes,
        one_at_a_time,
    }
}
