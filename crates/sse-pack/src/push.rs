//! Push to the store, the walker (PS2; design
//! `handover/design/SSE4-push-to-store-design.md` section 4, accepted by Alex
//! 9 Dec 2026).
//!
//! **One rule decides what travels.** The walker starts at what was picked
//! and follows every id the key table's `refers_to` rows point at
//! ([`crate::keys::RefersTo`]). Each thing it reaches is in exactly one
//! place, the place of the pack it is defined in:
//!
//! | place | what happens |
//! |---|---|
//! | [`Place::App`], ships in the app | used, not copied, not named as a need ("uses the standard parts") |
//! | [`Place::Store`], a pack on Explorers | named as a need at the version in use, never copied |
//! | [`Place::Mine`], yours and unpublished | comes along, and the walker follows it in turn |
//! | [`Place::File`], someone else's, from a file | stays: nobody else could fetch it |
//!
//! A thing defined nowhere stays too, named as missing. A key with no
//! `refers_to` row can go only as a whole pack ([`Plan::whole_only`]).
//!
//! [`make_pack`] then turns a plan into one `sse.pack/2` manifest: the picked
//! things and what comes along under their families, the needs as
//! `requires`, the `about` block, and, on a first push, every `local.`,
//! `campaign.` or bare entry id renamed under the maker's own name with an
//! old-to-new list for the campaign to keep. No code per kind of content: a
//! new kind becomes pushable by adding its row.
use crate::keys::{self, RefersTo};
use crate::label::{label_from, About, BuiltOn, Maker};
use crate::layering::things;
use crate::{PackKind, PACK_FORMAT};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value as J};
use std::collections::{BTreeMap, BTreeSet};

/// Where a pack is, as far as a push is concerned.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Place {
    /// Ships in the app (the built-in floor and official packs).
    App,
    /// Published on Explorers.
    Store,
    /// The user's own and not published: a draft (`local.`), the campaign's
    /// own pack or record.
    Mine,
    /// Someone else's, opened from a file, not on Explorers.
    File,
}

impl Place {
    /// The place a pack id says when nobody says otherwise: official packs
    /// ship in the app, `local.` and `campaign.` are the user's own,
    /// anything else came from a file.
    pub fn of_id(id: &str) -> Place {
        if id.starts_with("sse.") {
            Place::App
        } else if id.starts_with("local.") || id.starts_with("campaign.") {
            Place::Mine
        } else {
            Place::File
        }
    }
}

/// One pack the walker may find things in, with its place.
#[derive(Clone, PartialEq, Debug)]
pub struct Source {
    pub id: String,
    pub version: String,
    /// `id@version#hex` when known.
    pub fingerprint: String,
    pub licence: String,
    pub place: Place,
    /// Its `provides.other`, an object of keys.
    pub other: J,
}

/// A thing in a plan: `family/id` and the pack it is defined in.
#[derive(Clone, PartialEq, Eq, Debug, Serialize)]
pub struct Item {
    pub thing: String,
    pub pack: String,
    /// The thing that brought it in; none for a picked thing.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
}

/// A pack the push names and does not copy.
#[derive(Clone, PartialEq, Eq, Debug, Serialize)]
pub struct Need {
    pub pack: String,
    pub version: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fingerprint: String,
    /// The things of it the push uses.
    pub things: Vec<String>,
}

/// A thing that does not travel, and why, in words.
#[derive(Clone, PartialEq, Eq, Debug, Serialize)]
pub struct Stay {
    pub thing: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pack: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    pub why: String,
}

/// What a pick would send: goes (picked), comes along, needs, standard,
/// stays, and the picked families that can only go as a whole pack.
#[derive(Clone, PartialEq, Eq, Debug, Default, Serialize)]
pub struct Plan {
    pub goes: Vec<Item>,
    pub comes: Vec<Item>,
    pub needs: Vec<Need>,
    /// Things used from packs that ship in the app, by pack: never copied.
    pub standard: BTreeMap<String, Vec<String>>,
    pub stays: Vec<Stay>,
    /// Picked keys with no `refers_to` row: they go only as a whole pack.
    pub whole_only: Vec<String>,
    /// Whole packs picked (every key of theirs goes as it is).
    pub whole: Vec<String>,
}

impl Plan {
    /// Whether anything at all would go.
    pub fn is_empty(&self) -> bool {
        self.goes.is_empty() && self.whole.is_empty()
    }
}

/// One thing as the index holds it.
struct Def {
    source: usize,
    content: J,
}

/// Every thing of every source by `family/id`; a later source wins, as in a
/// stack.
fn index(sources: &[Source]) -> BTreeMap<String, Def> {
    let mut out = BTreeMap::new();
    for (i, s) in sources.iter().enumerate() {
        let Some(m) = s.other.as_object() else {
            continue;
        };
        for (k, v) in m {
            for (family, id, content) in things(k, v) {
                out.insert(format!("{family}/{id}"), Def { source: i, content });
            }
        }
    }
    out
}

/// The key a family belongs to (`palette/parts` to `palette`) and the
/// family under it, if any.
fn split_family(family: &str) -> (&str, Option<&str>) {
    match family.split_once('/') {
        Some((k, f)) => (k, Some(f)),
        None => (family, None),
    }
}

/// `family/id` split at the family: the family is everything up to the
/// last `/` that the index knows a key for. Ids may hold dots but never `/`.
fn split_thing(thing: &str) -> (&str, &str) {
    thing.rsplit_once('/').unwrap_or(("", thing))
}

/// The rows that apply to things of `family`.
fn rows_for(family: &str) -> Option<Vec<&'static RefersTo>> {
    let (key, sub) = split_family(family);
    let k = keys::key(key)?;
    let rows = k.refers_to.as_ref()?;
    Some(rows.iter().filter(|r| r.within.as_deref() == sub).collect())
}

/// The ids at a path in one thing.
pub fn ids_at(v: &J, path: &str) -> Vec<String> {
    fn walk(v: &J, steps: &[&str], out: &mut Vec<String>) {
        let Some((step, rest)) = steps.split_first() else {
            if let Some(s) = v.as_str() {
                out.push(s.to_string());
            } else if let Some(a) = v.as_array() {
                // A list of ids at the end of a path.
                out.extend(a.iter().filter_map(J::as_str).map(String::from));
            }
            return;
        };
        let (field, mark) = if let Some(f) = step.strip_suffix("[]") {
            (f, "[]")
        } else if let Some(f) = step.strip_suffix("{}") {
            (f, "{}")
        } else if let Some(f) = step.strip_suffix('*') {
            (f, "*")
        } else {
            (*step, "")
        };
        let here = if field.is_empty() {
            Some(v)
        } else {
            v.get(field)
        };
        let Some(here) = here else {
            return;
        };
        match mark {
            "[]" => {
                for x in here.as_array().into_iter().flatten() {
                    walk(x, rest, out);
                }
            }
            "{}" => {
                if let Some(m) = here.as_object() {
                    if rest.is_empty() {
                        out.extend(m.keys().cloned());
                    }
                }
            }
            "*" => {
                for x in here.as_object().into_iter().flat_map(|m| m.values()) {
                    walk(x, rest, out);
                }
            }
            _ => walk(here, rest, out),
        }
    }
    let steps: Vec<&str> = path.split('.').filter(|s| !s.is_empty()).collect();
    let mut out = Vec::new();
    walk(v, &steps, &mut out);
    out
}

/// What one picked or reached thing points at: (`family/id`) candidates,
/// each list in the row's `to` order.
fn references(family: &str, content: &J) -> Vec<Vec<String>> {
    let mut out = Vec::new();
    for row in rows_for(family).unwrap_or_default() {
        for id in ids_at(content, &row.at) {
            out.push(row.to.iter().map(|f| format!("{f}/{id}")).collect());
        }
    }
    out
}

/// Plan a push: from `pick` (`family/id` things, or `pack:<id>` for a whole
/// pack) through every reference, each thing placed by its pack.
pub fn plan(sources: &[Source], pick: &[String]) -> Plan {
    let idx = index(sources);
    let mut plan = Plan::default();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    let mut needs: BTreeMap<usize, BTreeSet<String>> = BTreeMap::new();
    // (thing, brought in by) still to visit.
    let mut todo: Vec<(String, Option<String>)> = Vec::new();
    for p in pick {
        if let Some(pack) = p.strip_prefix("pack:") {
            match sources.iter().position(|s| s.id == pack) {
                None => plan.stays.push(Stay {
                    thing: p.clone(),
                    pack: None,
                    by: None,
                    why: format!("no pack {pack} is open"),
                }),
                Some(i) if sources[i].place != Place::Mine => plan.stays.push(Stay {
                    thing: p.clone(),
                    pack: Some(pack.to_string()),
                    by: None,
                    why: placed_words(sources[i].place, pack),
                }),
                Some(i) => {
                    plan.whole.push(pack.to_string());
                    // Its things go; what they point at is walked.
                    for (thing, d) in &idx {
                        if d.source == i {
                            seen.insert(thing.clone());
                            let (family, _) = split_thing(thing);
                            for cands in references(family, &d.content) {
                                todo.push((pick_of(&idx, &cands), Some(thing.clone())));
                            }
                        }
                    }
                }
            }
            continue;
        }
        let (family, _) = split_thing(p);
        if rows_for(family).is_none() {
            let (key, _) = split_family(family);
            if !plan.whole_only.iter().any(|k| k == key) {
                plan.whole_only.push(key.to_string());
            }
        }
        todo.push((p.clone(), None));
    }
    // Breadth first, in the order things were met, so the plan reads in
    // the order a person would follow it.
    let mut at = 0;
    while at < todo.len() {
        let (thing, by) = todo[at].clone();
        at += 1;
        if !seen.insert(thing.clone()) {
            continue;
        }
        let Some(d) = idx.get(&thing) else {
            plan.stays.push(Stay {
                thing: thing.clone(),
                pack: None,
                by,
                why: "it is not in any open pack, so it cannot travel".into(),
            });
            continue;
        };
        let s = &sources[d.source];
        match s.place {
            Place::Mine => {
                let item = Item {
                    thing: thing.clone(),
                    pack: s.id.clone(),
                    by: by.clone(),
                };
                if by.is_none() {
                    plan.goes.push(item);
                } else {
                    plan.comes.push(item);
                }
                let (family, _) = split_thing(&thing);
                for cands in references(family, &d.content) {
                    todo.push((pick_of(&idx, &cands), Some(thing.clone())));
                }
            }
            Place::App => {
                plan.standard.entry(s.id.clone()).or_default().push(thing);
            }
            Place::Store => {
                needs.entry(d.source).or_default().insert(thing);
            }
            Place::File => plan.stays.push(Stay {
                thing,
                pack: Some(s.id.clone()),
                by,
                why: placed_words(Place::File, &s.id),
            }),
        }
    }
    plan.needs = needs
        .into_iter()
        .map(|(i, things)| Need {
            pack: sources[i].id.clone(),
            version: sources[i].version.clone(),
            fingerprint: sources[i].fingerprint.clone(),
            things: things.into_iter().collect(),
        })
        .collect();
    plan
}

/// Of a row's candidate families, the first the index has; else the first.
fn pick_of(idx: &BTreeMap<String, Def>, cands: &[String]) -> String {
    cands
        .iter()
        .find(|c| idx.contains_key(*c))
        .or(cands.first())
        .cloned()
        .unwrap_or_default()
}

fn placed_words(place: Place, pack: &str) -> String {
    match place {
        Place::App => format!("{pack} ships with SSE4, so it is used, not sent"),
        Place::Store => format!("{pack} is on Explorers, so it is named as a need, not sent"),
        Place::Mine => format!("{pack} is yours"),
        Place::File => format!(
            "it rests on {pack}, which came from a file and is not on Explorers, so nobody else could fetch it: leave it out, or save the file instead"
        ),
    }
}

/// What the pack made from a plan says about itself.
#[derive(Clone, PartialEq, Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PushMeta {
    /// The pack id it goes out as (`<handle>.<name>`).
    pub id: String,
    pub version: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub summary: Option<String>,
    /// A licence id of the shared list; CC BY 4.0 when left out.
    #[serde(default)]
    pub licence: Option<String>,
    #[serde(default)]
    pub maker: Option<Maker>,
    #[serde(default)]
    pub fan_setting: Option<String>,
    /// The one-line "what changed" of an update.
    #[serde(default)]
    pub changes: Option<String>,
    #[serde(default)]
    pub built_on: Vec<BuiltOn>,
    #[serde(default)]
    pub figures: BTreeMap<String, BTreeMap<String, f64>>,
}

/// The licence a push carries when none is chosen (ruled 27 Nov 2026).
pub const DEFAULT_LICENCE: &str = "CC-BY-4.0";

/// A pack made from a plan, and the ids it renamed.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Made {
    pub pack: J,
    /// Old id to new id, for the campaign to keep (design section 8).
    pub renamed: BTreeMap<String, String>,
}

/// Whether an entry id is renamed under the maker's name on a first push:
/// a draft's (`local.`), the campaign's (`campaign.`) or a bare one.
fn renamed_id(id: &str, prefix: &str) -> Option<String> {
    if id.starts_with(prefix) {
        return None;
    }
    match id.split_once('.') {
        Some(("local" | "campaign", rest)) => Some(format!("{prefix}{rest}")),
        None => Some(format!("{prefix}{id}")),
        _ => None,
    }
}

/// Every string equal to an old id becomes the new one; pins of a pack that
/// is folded into this one point at this one.
fn rewrite(
    v: &mut J,
    renamed: &BTreeMap<String, String>,
    folded: &BTreeSet<String>,
    me: &PushMeta,
) {
    match v {
        J::String(s) => {
            if let Some(n) = renamed.get(s.as_str()) {
                *s = n.clone();
            }
        }
        J::Array(a) => a.iter_mut().for_each(|x| rewrite(x, renamed, folded, me)),
        J::Object(m) => {
            let pin = m
                .get("id")
                .and_then(J::as_str)
                .is_some_and(|id| folded.contains(id))
                && m.contains_key("version");
            if pin {
                m.insert("id".into(), J::String(me.id.clone()));
                m.insert("version".into(), J::String(me.version.clone()));
                if m.contains_key("fingerprint") {
                    m.insert("fingerprint".into(), J::String(String::new()));
                }
            }
            for x in m.values_mut() {
                rewrite(x, renamed, folded, me);
            }
        }
        _ => {}
    }
}

/// Make the pack a plan sends. Refuses in words when nothing goes or the id
/// is not a maker's own (`sse.`, `local.` and `campaign.` never go out).
pub fn make_pack(sources: &[Source], plan: &Plan, meta: &PushMeta) -> Result<Made, String> {
    if plan.is_empty() {
        return Err("nothing to send: the pick holds nothing of yours".into());
    }
    if !plan.whole_only.is_empty() {
        return Err(format!(
            "{} can go only as a whole pack (the key table says nothing about what they refer to): pick the pack instead",
            plan.whole_only.join(", ")
        ));
    }
    if !crate::valid_id(&meta.id) {
        return Err(format!("{} is not a pack id (maker.name)", meta.id));
    }
    if meta.id.starts_with("local.") || meta.id.starts_with("campaign.") {
        return Err(format!(
            "{} is a name kept on this device; a pushed pack goes under your own name",
            meta.id
        ));
    }
    if semver::Version::parse(&meta.version).is_err() {
        return Err(format!("{} is not a version (1.2.3)", meta.version));
    }
    if meta
        .figures
        .values()
        .flat_map(|m| m.values())
        .any(|x| !x.is_finite())
    {
        return Err("a figure is not a number".into());
    }
    let idx = index(sources);
    let mut other = Map::new();
    // Whole packs first: every key as it is, merged by family.
    for w in &plan.whole {
        let Some(s) = sources.iter().find(|s| &s.id == w) else {
            continue;
        };
        for (k, v) in s.other.as_object().into_iter().flatten() {
            merge_key(&mut other, k, v);
        }
    }
    // Then each thing that goes or comes along, under its family, in the
    // shape its pack held it (a list of objects with ids, or a map by id).
    for item in plan.goes.iter().chain(&plan.comes) {
        let Some(d) = idx.get(&item.thing) else {
            continue;
        };
        let (family, id) = split_thing(&item.thing);
        let (key, sub) = split_family(family);
        let held = sources[d.source].other.get(key);
        let held = match sub {
            Some(f) => held.and_then(|h| h.get(f)),
            None => held,
        };
        let as_map = held.is_some_and(J::is_object);
        let slot = match sub {
            Some(f) => {
                let k = other
                    .entry(key.to_string())
                    .or_insert_with(|| J::Object(Map::new()));
                let Some(km) = k.as_object_mut() else {
                    continue;
                };
                km.entry(f.to_string()).or_insert_with(|| empty(as_map))
            }
            None => other
                .entry(key.to_string())
                .or_insert_with(|| empty(as_map)),
        };
        put(slot, id, &d.content);
    }
    // Rename drafts' and the campaign's ids under the maker's name.
    let prefix = crate::entry_prefix(&meta.id);
    let mut renamed = BTreeMap::new();
    for item in plan.goes.iter().chain(&plan.comes) {
        let (_, id) = split_thing(&item.thing);
        if let Some(n) = renamed_id(id, &prefix) {
            renamed.insert(id.to_string(), n);
        }
    }
    for (thing, d) in &idx {
        if plan.whole.contains(&sources[d.source].id) {
            if let Some(n) = renamed_id(split_thing(thing).1, &prefix) {
                renamed.insert(split_thing(thing).1.to_string(), n);
            }
        }
    }
    let folded: BTreeSet<String> = plan
        .goes
        .iter()
        .chain(&plan.comes)
        .map(|i| i.pack.clone())
        .chain(plan.whole.iter().cloned())
        .collect();
    let mut other = J::Object(other);
    rewrite(&mut other, &renamed, &folded, meta);
    let keys: Vec<String> = other
        .as_object()
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    let label = label_from(&[], &keys, None);
    let kinds: Vec<PackKind> = if label.kinds.is_empty() {
        vec![PackKind::Universe]
    } else {
        label.kinds.clone()
    };
    let about = About {
        title: meta.title.clone(),
        summary: meta.summary.clone(),
        maker: meta.maker.clone(),
        fan_setting: meta.fan_setting.clone(),
        changes: meta.changes.clone(),
        built_on: meta.built_on.clone(),
        figures: meta.figures.clone(),
        ..About::default()
    };
    let mut pack = Map::new();
    pack.insert("format".into(), J::String(PACK_FORMAT.into()));
    pack.insert("id".into(), J::String(meta.id.clone()));
    pack.insert("version".into(), J::String(meta.version.clone()));
    pack.insert(
        "kind".into(),
        serde_json::to_value(&kinds).map_err(|e| e.to_string())?,
    );
    let requires: Vec<J> = plan
        .needs
        .iter()
        .filter(|n| !folded.contains(&n.pack))
        .map(|n| serde_json::json!({"id": n.pack, "range": format!("^{}", n.version)}))
        .collect();
    if !requires.is_empty() {
        pack.insert("requires".into(), J::Array(requires));
    }
    if about != About::default() {
        pack.insert(
            "about".into(),
            serde_json::to_value(&about).map_err(|e| e.to_string())?,
        );
    }
    pack.insert(
        "licence".into(),
        J::String(
            meta.licence
                .clone()
                .unwrap_or_else(|| DEFAULT_LICENCE.into()),
        ),
    );
    pack.insert("provides".into(), serde_json::json!({ "other": other }));
    let pack = J::Object(pack);
    // What goes out must load: the contract's own reader is the check.
    crate::PackManifest::from_value(&pack).map_err(|e| format!("the pack would not load: {e}"))?;
    Ok(Made { pack, renamed })
}

fn empty(as_map: bool) -> J {
    if as_map {
        J::Object(Map::new())
    } else {
        J::Array(Vec::new())
    }
}

fn put(slot: &mut J, id: &str, content: &J) {
    match slot {
        J::Object(m) => {
            m.insert(id.to_string(), content.clone());
        }
        J::Array(a)
            if !a
                .iter()
                .any(|x| x.get("id").and_then(J::as_str) == Some(id)) =>
        {
            a.push(content.clone());
        }
        _ => {}
    }
}

/// A whole key merged in: things by id join, anything else is taken whole.
fn merge_key(other: &mut Map<String, J>, k: &str, v: &J) {
    match other.get_mut(k) {
        None => {
            other.insert(k.to_string(), v.clone());
        }
        Some(have) => {
            for (family, id, content) in things(k, v) {
                let slot = match split_family(&family).1 {
                    Some(f) => have.get_mut(f),
                    None => Some(&mut *have),
                };
                if let Some(slot) = slot {
                    put(slot, &id, &content);
                }
            }
        }
    }
}
