//! What a pack is, said truthfully (store packs design sections 3, 4 and
//! 9.5; packages SP1 and SP3).
//!
//! **Kind is a label read from the contents.** Alex, 27 Nov 2026 12:05 UTC:
//! "label the pack kind - physics may travel with other stuff... user just
//! has to know what it will impact - so sneaking physics in is fine - it
//! will ALSO be categorised as physics." So nothing here refuses anything:
//! a pack's kinds are what its author wrote *and* what its contents make it,
//! from one table (`pack-contents.json`) that the app reads too
//! (`packages/ui-contract/src/pack-label.ts`) and the store copies. The
//! shared cases in `pack-kind-cases.json` are run by both.
//!
//! **One `about` block.** Title, maker, credits and notice were written
//! three ways (finding F3). [`about_of`] reads the new top-level block and
//! every older spelling (`provides.other.about` with `label` and `text`, a
//! plain-string `about`, `other.credits`, `other.notice`),
//! so old packs keep their hashes and still read right.
use crate::{PackKind, PackManifest};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value as J;
use sse_core::order::Order as _;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

/// The table, shared with the app and the store.
pub const CONTENTS_TABLE: &str = include_str!("../pack-contents.json");

/// Who made a pack.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Maker {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handle: Option<String>,
}

/// One credit line, with its link and licence when it has them.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Credit {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub licence: Option<String>,
}

/// A notice that must be shown wherever the pack is (a rights holder's
/// wording).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Notice {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

/// The `about` block (design section 4). Every field is optional and left
/// out when empty, so it never moves a hash it does not have to.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct About {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maker: Option<Maker>,
    /// The author's choice of main shelf; used when the contents support it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shelf: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub credits: Vec<Credit>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notice: Option<Notice>,
    /// The setting this is fan work for, if any (never sold).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fan_setting: Option<String>,
    /// Catalogues whose values the pack holds (filled by the app, never
    /// typed); not empty makes the pack Free only.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub downloaded_data: Vec<String>,
    /// One line a GM can read, shown on the update offer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub changes: Option<String>,
    /// What this was copied from (push to the store, design 6.2): written by
    /// the app on every copy, never typed, only ever grows. The store checks
    /// each entry that names one of its packs.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub built_on: Vec<BuiltOn>,
    /// Headline figures as published, by thing (`designs/<id>` to
    /// `{wet_t: ..}`), for the store's contents index. Filled by the app at
    /// push; physics never reads them.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub figures: BTreeMap<String, BTreeMap<String, f64>>,
}

/// One entry of a `built_on` list: the pack a copy came from, at a version,
/// its maker and licence, and that pack's own list.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BuiltOn {
    pub pack: String,
    pub version: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub maker: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub licence: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub built_on: Vec<BuiltOn>,
}

impl About {
    fn is_empty(&self) -> bool {
        self == &About::default()
    }
}

/// The manifest's top-level `about`: an object becomes the block; anything
/// else (an older pack's plain sentence, which the kernel never read) is
/// left out, so that pack's hash does not move.
pub(crate) fn about_object<'de, D: Deserializer<'de>>(d: D) -> Result<Option<About>, D::Error> {
    let v = J::deserialize(d)?;
    if !v.is_object() {
        return Ok(None);
    }
    Ok(serde_json::from_value::<About>(v)
        .ok()
        .filter(|a| !a.is_empty()))
}

fn text(v: Option<&J>) -> Option<String> {
    v.and_then(J::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
}

fn credit(v: &J) -> Option<Credit> {
    match v {
        J::String(_) => text(Some(v)).map(|t| Credit {
            text: t,
            ..Credit::default()
        }),
        J::Object(m) => text(m.get("text")).map(|t| Credit {
            text: t,
            url: text(m.get("url")),
            licence: text(m.get("licence")),
        }),
        _ => None,
    }
}

fn credits(v: Option<&J>) -> Vec<Credit> {
    match v {
        Some(J::Array(a)) => a.iter().filter_map(credit).collect(),
        Some(x) => credit(x).into_iter().collect(),
        None => Vec::new(),
    }
}

fn notice(v: Option<&J>) -> Option<Notice> {
    let m = v?.as_object()?;
    Some(Notice {
        text: text(m.get("text"))?,
        source: text(m.get("source")),
    })
}

/// A pack's `about`, from the top-level block and every older spelling.
/// The top-level block wins field by field.
pub fn about_of(p: &PackManifest) -> About {
    let other = |k: &str| {
        p.provides
            .other
            .get(k)
            .and_then(|v| serde_json::to_value(v).ok())
    };
    let old = other("about");
    let old_map = old.as_ref().and_then(J::as_object);
    let o = |k: &str| old_map.and_then(|m| m.get(k));
    let mut a = p.about.clone().unwrap_or_default();
    if a.title.is_none() {
        a.title = text(o("title")).or_else(|| text(o("label")));
    }
    if a.summary.is_none() {
        a.summary = text(o("summary"))
            .or_else(|| text(o("text")))
            .or_else(|| text(old.as_ref()));
    }
    if a.maker.is_none() {
        a.maker = o("maker").and_then(|m| match m {
            J::String(_) => text(Some(m)).map(|name| Maker { name, handle: None }),
            J::Object(x) => text(x.get("name")).map(|name| Maker {
                name,
                handle: text(x.get("handle")),
            }),
            _ => None,
        });
    }
    for (field, key) in [
        (&mut a.shelf, "shelf"),
        (&mut a.fan_setting, "fan_setting"),
        (&mut a.changes, "changes"),
    ] {
        if field.is_none() {
            *field = text(o(key));
        }
    }
    if a.downloaded_data.is_empty() {
        if let Some(J::Array(x)) = o("downloaded_data") {
            a.downloaded_data = x.iter().filter_map(|v| text(Some(v))).collect();
        }
    }
    if a.credits.is_empty() {
        a.credits = [o("credits").cloned(), other("credits")]
            .iter()
            .flat_map(|v| credits(v.as_ref()))
            .collect();
    }
    if a.notice.is_none() {
        a.notice = notice(o("notice")).or_else(|| notice(other("notice").as_ref()));
    }
    a
}

// ---------------------------------------------------------------- the table

#[derive(Deserialize)]
struct KindRow {
    kind: PackKind,
    words: String,
}

#[derive(Deserialize)]
struct WhatRow {
    id: String,
    kind: PackKind,
    shelf: String,
    keys: Vec<String>,
    #[serde(default)]
    prefixes: Vec<String>,
}

#[derive(Deserialize)]
struct ShelfRow {
    id: String,
}

#[derive(Deserialize)]
struct Table {
    kinds: Vec<KindRow>,
    neutral: Vec<String>,
    what: Vec<WhatRow>,
    shelves: Vec<ShelfRow>,
    kind_shelf: std::collections::BTreeMap<String, String>,
}

fn table() -> &'static Table {
    static T: OnceLock<Table> = OnceLock::new();
    T.get_or_init(|| sse_core::json::from_text(CONTENTS_TABLE).expect("pack-contents.json reads"))
}

fn kind_slug(k: PackKind) -> String {
    serde_json::to_value(k)
        .ok()
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_default()
}

/// What a pack is, worked out from what it carries.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct PackLabel {
    /// Every kind it is: what was written and what the contents make it, in
    /// the table's order (physics first).
    pub kinds: Vec<PackKind>,
    /// Kinds its contents make it that its author did not write. The card
    /// says so.
    pub added: Vec<PackKind>,
    /// What it carries, as the badge ids of design 9.5 (`physics`,
    /// `constructs`, `parts`, `setting`, `game-system`, `looks`).
    pub what: Vec<String>,
    /// The line of words on the card for each kind, in order, one per line.
    pub lines: Vec<String>,
    /// Main shelf first, then every other shelf its contents give it.
    pub shelves: Vec<String>,
    /// The contents keys that made it physics, so the card can name them.
    pub physics_from: Vec<String>,
}

/// The keys a pack carries: non-empty parts of `provides`, every key of
/// `provides.other`, and `replaces` when it overrides anything.
pub fn contents_keys(p: &PackManifest) -> Vec<String> {
    let v = &p.provides;
    let mut keys = Vec::new();
    for (k, has) in [
        ("quantity_kinds", !v.quantity_kinds.is_empty()),
        ("units", !v.units.is_empty()),
        ("flows", !v.flows.is_empty()),
        ("boxes", !v.boxes.is_empty()),
        ("reference", !v.reference.is_empty()),
        ("blocks", !v.blocks.is_empty()),
        ("replaces", !p.replaces.is_empty()),
    ] {
        if has {
            keys.push(k.to_string());
        }
    }
    keys.extend(v.other.keys().cloned());
    keys
}

/// The badge id a contents key gives, if the table names it.
pub fn what_of_key(key: &str) -> Option<(&'static str, PackKind)> {
    table()
        .what
        .iter()
        .find(|w| {
            w.keys.iter().any(|k| k == key)
                || w.prefixes.iter().any(|x| key.starts_with(x.as_str()))
        })
        .map(|w| (w.id.as_str(), w.kind))
}

/// Keys that say who and where from, not what: they give no kind.
pub fn is_neutral_key(key: &str) -> bool {
    table().neutral.iter().any(|k| k == key)
}

/// A pack's label from its contents (SP1). Never refuses.
pub fn label_of(p: &PackManifest) -> PackLabel {
    label_from(&p.kind, &contents_keys(p), about_of(p).shelf.as_deref())
}

/// The same from written kinds and contents keys (what the shared cases
/// test, and what a client holding only a summary can call).
pub fn label_from(written: &[PackKind], keys: &[String], shelf: Option<&str>) -> PackLabel {
    let t = table();
    let mut what_ids = BTreeSet::new();
    let mut worked = BTreeSet::new();
    let mut physics_from = Vec::new();
    for k in keys {
        if let Some((id, kind)) = what_of_key(k) {
            what_ids.insert(id);
            worked.insert(kind);
            if kind == PackKind::Physics {
                physics_from.push(k.clone());
            }
        }
    }
    let written_set: BTreeSet<PackKind> = written.iter().copied().collect();
    let all: BTreeSet<PackKind> = written_set.union(&worked).copied().collect();
    // The shipped base is physics already; it is not "also physics".
    let base = written_set.contains(&PackKind::BasePhysics);
    let order = |k: &PackKind| {
        t.kinds
            .iter()
            .position(|r| r.kind == *k)
            .unwrap_or(usize::MAX)
    };
    let mut kinds: Vec<PackKind> = all
        .iter()
        .copied()
        .filter(|k| !(base && *k == PackKind::Physics))
        .collect();
    kinds.order_by_key(order);
    let added: Vec<PackKind> = kinds
        .iter()
        .copied()
        .filter(|k| !written_set.contains(k))
        .collect();
    let what: Vec<String> = t
        .what
        .iter()
        .filter(|w| what_ids.contains(w.id.as_str()))
        .map(|w| w.id.clone())
        .collect();
    let mut lines: Vec<String> = Vec::new();
    for k in &kinds {
        if let Some(r) = t.kinds.iter().find(|r| r.kind == *k) {
            if !lines.contains(&r.words) {
                lines.push(r.words.clone());
            }
        }
    }
    // Shelves: from what it carries, then from the kinds written.
    let mut given: Vec<String> = Vec::new();
    for w in t.what.iter().filter(|w| what_ids.contains(w.id.as_str())) {
        if !given.contains(&w.shelf) {
            given.push(w.shelf.clone());
        }
    }
    // A kind its contents did not already shelve (a kind only written, or
    // the shipped base) goes on that kind's own shelf.
    for k in &kinds {
        let shelved = t
            .what
            .iter()
            .any(|w| w.kind == *k && what_ids.contains(w.id.as_str()));
        if shelved {
            continue;
        }
        if let Some(s) = t.kind_shelf.get(&kind_slug(*k)) {
            if !given.contains(s) {
                given.push(s.clone());
            }
        }
    }
    let rank = |s: &String| {
        t.shelves
            .iter()
            .position(|r| &r.id == s)
            .unwrap_or(usize::MAX)
    };
    given.order_by_key(rank);
    if let Some(main) = shelf.filter(|s| given.iter().any(|g| g == s)) {
        given.retain(|g| g != main);
        given.insert(0, main.to_string());
    }
    PackLabel {
        kinds,
        added,
        what,
        lines,
        shelves: given,
        physics_from,
    }
}
