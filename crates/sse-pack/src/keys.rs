//! The settings key table (settings door, package SD1; proposal
//! `handover/design/SSE4-settings-door-proposal.md`).
//!
//! One row per key of `provides.other` (and `provides.reference`), read from
//! the `keys` section of `pack-contents.json`, which the app reads too. Each
//! row says how packs layer that key, whether it counts in the physics hash,
//! who reads it, and which built-in pack supplies it when no loaded pack does
//! (its **floor**). It replaces the kernel's `NOT_PHYSICS` list, the
//! `one_at_a_time` list and the per-crate layering choices.
//!
//! **Three rules** (Alex, 6 Dec 2026, "Yes to all" to the proposal's three
//! questions):
//! - [`Rule::Whole`]: the top pack that carries the key supplies the whole block.
//! - [`Rule::ById`]: every pack adds; the same id twice is refused unless the
//!   two are identical or the later pack names the thing in `replaces`
//!   (a path with a `/`, as [`crate::layering`] already reads them).
//! - [`Rule::ByValue`]: the data sheet, value by value with `replaces`.
//!
//! **The floor is declared.** A loaded pack replaces a floor value; it cannot
//! remove one. The kernel builds the floor (`sse-physics`), because only it
//! can read the built-in files.
use crate::layering::{things, Clash};
use crate::{PackManifest, StackIssue};
use serde::Deserialize;
use serde_json::Value as J;
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// How the packs of a stack layer one key.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rule {
    /// The top pack carrying the key supplies the whole block.
    Whole,
    /// Every pack adds things by id; a repeat must be identical or replaced out loud.
    ById,
    /// Value by value, with `replaces` (the data sheet).
    ByValue,
}

/// Who reads a key.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReadBy {
    Kernel,
    Screens,
    Both,
    Nobody,
}

/// One row of the key table.
#[derive(Clone, PartialEq, Debug, Deserialize)]
pub struct Key {
    pub key: String,
    pub rule: Rule,
    /// Counts in the physics hash.
    pub physics: bool,
    pub read_by: ReadBy,
    /// The built-in source when no loaded pack carries the key: a pack folder
    /// under `packs/` (`base-weather`, read from its `pack.json`), or a file in
    /// one (`base-surface/ground.json`, whose whole text is the value).
    pub floor: Option<String>,
    pub about: String,
    /// What a GM would see redrawn when a figure under this key changes, where
    /// a change alters what a generated place holds or when things happened,
    /// not only a number (FG1). A pack may say it for one figure instead.
    #[serde(default)]
    pub redraws: Option<String>,
    /// Where this key's things name other things by id (push to the store,
    /// PS2, design section 4): the one walker follows these rows and nothing
    /// else. Absent: the key goes to the store only as a whole pack. Empty:
    /// its things name nothing and may go alone.
    #[serde(default)]
    pub refers_to: Option<Vec<RefersTo>>,
}

/// One "refers to" row: in a thing of this key (of one family under it when
/// `in` is given), the ids found at `at` name things of the families `to`.
#[derive(Clone, PartialEq, Eq, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RefersTo {
    /// The family under the key (`parts` of `palette`); left out: the key's
    /// own things.
    #[serde(default, rename = "in")]
    pub within: Option<String>,
    /// A path into one thing: dotted fields, `[]` for every item of a list,
    /// `{}` for every key of an object, `*` for every value of an object
    /// (`made.build.parts[].part`, `fit_out.fittings{}`).
    pub at: String,
    /// The families an id there may be, as [`crate::layering::things`] names
    /// them (`palette/parts`, `designs`).
    pub to: Vec<String>,
}

impl Key {
    /// The floor's built-in file and pack folder: (`packs/base-weather/pack.json`,
    /// `base-weather`), or (`packs/base-surface/ground.json`, `base-surface`).
    pub fn floor_file(&self) -> Option<(String, String)> {
        let f = self.floor.as_deref()?;
        Some(match f.split_once('/') {
            Some((dir, _)) => (format!("packs/{f}"), dir.to_string()),
            None => (format!("packs/{f}/pack.json"), f.to_string()),
        })
    }

    /// Whether the floor is a side file (its whole text is the value).
    pub fn floor_is_file(&self) -> bool {
        self.floor.as_deref().is_some_and(|f| f.contains('/'))
    }
}

#[derive(Deserialize)]
struct Table {
    keys: Vec<Key>,
}

/// Every row, sorted by key.
pub fn table() -> &'static [Key] {
    static T: OnceLock<Vec<Key>> = OnceLock::new();
    T.get_or_init(|| {
        let t: Table = sse_core::json::from_text(crate::label::CONTENTS_TABLE)
            .expect("pack-contents.json keys read");
        t.keys
    })
}

/// The row of one key; none for a key the table does not know.
pub fn key(name: &str) -> Option<&'static Key> {
    let t = table();
    t.binary_search_by(|k| k.key.as_str().cmp(name))
        .ok()
        .map(|i| &t[i])
}

/// Whether a key counts in the physics hash. A key the table does not know
/// counts: wrongly counted costs a cache refill, wrongly left out keeps a
/// wrong answer.
pub fn is_physics(name: &str) -> bool {
    key(name).is_none_or(|k| k.physics)
}

/// The rule a key layers by; a key the table does not know is read by its
/// shape, as [`crate::layering`] does (things with ids by id, else whole).
pub fn rule_of(name: &str) -> Option<Rule> {
    key(name).map(|k| k.rule)
}

/// Keys the stack's packs carry that nothing reads: (pack id, key), in stack
/// order. Reported when the stack loads ("this pack carries `x`, which
/// nothing reads"); never refused.
pub fn unread(stack: &[PackManifest]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for p in stack {
        for k in p.provides.other.keys() {
            if key(k).is_none_or(|r| r.read_by == ReadBy::Nobody) {
                out.push((p.id.clone(), k.clone()));
            }
        }
    }
    out
}

/// The one-line words for [`unread`].
pub fn unread_words(stack: &[PackManifest]) -> Vec<String> {
    unread(stack)
        .into_iter()
        .map(|(p, k)| format!("{p} carries {k}, which nothing reads"))
        .collect()
}

/// Things two packs define differently under a by-id key, where the later
/// pack does not name the thing in `replaces`: the stack is refused with
/// each one named (rule [`Rule::ById`]). The same id with the same content
/// is one thing and passes.
pub fn by_id_refusals(stack: &[PackManifest]) -> Vec<StackIssue> {
    by_id_clashes(stack)
        .into_iter()
        .filter(|c| !c.on_purpose)
        .map(|c| StackIssue {
            pack: c.wins.clone(),
            message: format!(
                "{} is defined differently by {}; to replace it, {} names it in replaces ({{\"flow\": \"{}\", ...}})",
                c.thing,
                c.packs.join(" and "),
                c.wins,
                c.thing
            ),
        })
        .collect()
}

/// Every thing under a by-id key defined by more than one pack with
/// different content, bottom to top.
pub fn by_id_clashes(stack: &[PackManifest]) -> Vec<Clash> {
    let mut by_thing: BTreeMap<String, Vec<(String, J)>> = BTreeMap::new();
    for p in stack {
        for (k, v) in &p.provides.other {
            if rule_of(k) != Some(Rule::ById) {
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
    let mut out = Vec::new();
    for (thing, defs) in by_thing {
        if defs.len() < 2 || defs.iter().all(|(_, c)| c == &defs[0].1) {
            continue;
        }
        let packs: Vec<String> = defs.iter().map(|(p, _)| p.clone()).collect();
        // The first definition is the one in force until a later one says it
        // replaces it; each later different one must say so.
        let mut on_purpose = true;
        for (i, (pid, c)) in defs.iter().enumerate().skip(1) {
            if defs[..i].iter().all(|(_, e)| e == c) {
                continue;
            }
            let named = stack.iter().rev().find(|p| &p.id == pid).is_some_and(|p| {
                p.replaces
                    .iter()
                    .any(|r| crate::layering::is_data_thing(&r.flow) && r.flow == thing)
            });
            on_purpose &= named;
        }
        let wins = packs.last().cloned().unwrap_or_default();
        out.push(Clash {
            thing,
            packs,
            wins,
            on_purpose,
        });
    }
    out
}
