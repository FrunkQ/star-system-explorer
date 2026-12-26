//! Level rows (R0, `handover/design/SSE4-one-engine-interface.md` section 3).
//!
//! A level is data, not code: one row in a pack says what a parent makes,
//! how its children are keyed, counted, shared, placed and aged, what flows
//! out of them, and what makes one permanent. Physics a row cannot say as
//! data is a named plug-in, registered by the crate that owns that physics;
//! the row only names it.

use crate::envelope::{CountSpec, FieldSpec, LifeSpec, PartitionSpec};
use crate::thing::Keep;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// The file format id of a levels file.
pub const FORMAT: &str = "sse.levels/1";

/// A rule: a built-in data form, or a named plug-in.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Rule<T> {
    Plugin { plugin: String },
    Data(T),
}

impl<T> Rule<T> {
    pub fn plugin(&self) -> Option<&str> {
        match self {
            Rule::Plugin { plugin } => Some(plugin),
            Rule::Data(_) => None,
        }
    }
}

/// Which hash a child's key goes through.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Family {
    /// `sse-core`'s keyed draw: seed, address, stream, counter.
    Keyed64,
    /// The 32-bit place hash (`sse-surface/place_hash.rs`), bit for bit the
    /// same on the graphics card.
    Place32,
    /// Nothing is drawn: the key is written by hand in the authored
    /// namespace (`@<slug>`), and a thing exists only once it is made.
    Authored,
}

/// What a child's address and draws are made of.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Key {
    pub family: Family,
    /// The stream name (keyed64) or the 4-letter salt (place32).
    #[serde(default)]
    pub salt: Option<String>,
    /// The whole numbers that make the key, in order (place32).
    #[serde(default)]
    pub parts: Vec<String>,
    /// Bumped when the rule's answers change; kept Things keep theirs.
    pub version: u32,
}

/// The parent's stock this level divides.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum Stock {
    /// Exact whole units: children's claims sum to the parent's stock.
    Budgets {
        ids: Vec<String>,
        /// The ids that can point either way (momentum, turning), so may
        /// stand below zero; no other may.
        #[serde(default)]
        signed: Vec<String>,
    },
    /// A count from a rate, not yet a share of the parent's mass. `why`
    /// names what will close it; `tolerance` is the measured closure the
    /// harness holds it to (0.08 = within 8 per cent).
    Expected {
        ids: Vec<String>,
        tolerance: f64,
        why: String,
    },
    /// Honest scenery: no stock until kept.
    None { why: String },
}

/// A kind of dated transfer with two ends ([`crate::books::Transfer`]).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Flow {
    pub name: String,
    /// The level (or tier) it leaves, or an entry of one (`halo.hot`).
    pub from: String,
    /// The level (or tier) it lands in, or an entry of one.
    pub to: String,
    /// The stocks that move together in it.
    pub carries: Vec<String>,
    /// What it is, for a screen.
    #[serde(default)]
    pub about: String,
}

/// One level row.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Level {
    pub id: String,
    /// The level or tier whose stock this divides.
    pub parent: String,
    /// The address segment kind of a child.
    pub child_kind: String,
    pub key: Key,
    pub stock: Stock,
    /// How many children a parent makes; absent on an authored level,
    /// whose things are made one at a time by hand.
    #[serde(default)]
    pub count: Option<Rule<CountSpec>>,
    #[serde(default)]
    pub share: Option<Rule<PartitionSpec>>,
    #[serde(default)]
    pub place: Option<Rule<BTreeMap<String, FieldSpec>>>,
    #[serde(default)]
    pub life: Option<Rule<LifeSpec>>,
    #[serde(default)]
    pub flows: Vec<Flow>,
    pub keep_on: Vec<Keep>,
    /// True only where a thing would otherwise vanish.
    #[serde(default)]
    pub look_keeps: bool,
    /// The fact prefix the level's own numbers go under.
    pub facts: String,
    /// Other prefixes a thing of this level may carry, shared with other
    /// levels (`feature` for a feature's kind, label and name).
    #[serde(default)]
    pub also_facts: Vec<String>,
    #[serde(default)]
    pub below: Option<String>,
    /// The stable id pattern, where the level has one (`rock@{face}...`).
    #[serde(default)]
    pub label: Option<String>,
    /// Which kinds of thing are this level's, where several levels share one
    /// address segment: the word before the `@` in a child's key
    /// (`feature:crater@12` is a `crater`).
    #[serde(default)]
    pub kinds: Vec<String>,
    /// Tables whose own rows are kinds of this level too, by name: the caller
    /// of [`Levels::of_kind`] says what the table in force holds, so a row a
    /// pack adds to one is kept like the rest.
    #[serde(default)]
    pub kinds_from: Vec<String>,
    /// A sentence on what the level is, for the reach report and screens.
    #[serde(default)]
    pub about: String,
}

impl Level {
    /// Whether this level's things may carry the fact `name`: under its own
    /// prefix or one of `also_facts`.
    pub fn owns_fact(&self, name: &str) -> bool {
        std::iter::once(&self.facts)
            .chain(&self.also_facts)
            .any(|p| {
                name.len() > p.len() + 1
                    && name.starts_with(p.as_str())
                    && name.as_bytes()[p.len()] == b'.'
            })
    }

    /// Whether one of this level's stocks may stand below zero.
    pub fn signed(&self, id: &str) -> bool {
        matches!(&self.stock, Stock::Budgets { signed, .. } if signed.iter().any(|s| s == id))
    }

    /// Every plug-in the row names.
    pub fn plugins(&self) -> Vec<&str> {
        let mut v = vec![];
        v.extend(self.count.as_ref().and_then(|r| r.plugin()));
        v.extend(self.share.as_ref().and_then(|r| r.plugin()));
        v.extend(self.place.as_ref().and_then(|r| r.plugin()));
        v.extend(self.life.as_ref().and_then(|r| r.plugin()));
        v
    }

    /// Whether `reason` keeps a Thing of this level.
    pub fn keeps(&self, reason: Keep) -> bool {
        match reason {
            Keep::Look => self.look_keeps,
            Keep::Pin => true,
            r => self.keep_on.contains(&r),
        }
    }

    /// Check the row. `known` says whether a plug-in name is registered.
    pub fn check(&self, known: &dyn Fn(&str) -> bool) -> Result<(), String> {
        let id = &self.id;
        if id.is_empty() || !id.bytes().all(|c| c.is_ascii_lowercase() || c == b'-') {
            return Err(format!("level id {id:?}: lowercase letters and dashes"));
        }
        if sse_core::Address::universe("x")
            .and_then(|a| a.child(&self.child_kind, 0))
            .is_err()
        {
            return Err(format!("level {id}: bad child_kind {:?}", self.child_kind));
        }
        match self.key.family {
            Family::Place32 => {
                let salt = self.key.salt.as_deref().unwrap_or("");
                if salt.len() != 4 || !salt.bytes().all(|c| c.is_ascii_uppercase()) {
                    return Err(format!("level {id}: a place32 key needs a 4-letter salt"));
                }
                if self.key.parts.is_empty() {
                    return Err(format!("level {id}: a place32 key needs its parts"));
                }
            }
            Family::Keyed64 => {}
            Family::Authored => {
                if self.key.salt.is_some() || !self.key.parts.is_empty() {
                    return Err(format!(
                        "level {id}: an authored key draws nothing (no salt or parts)"
                    ));
                }
                if self.count.is_some()
                    || self.share.is_some()
                    || self.place.is_some()
                    || self.life.is_some()
                {
                    return Err(format!(
                        "level {id}: an authored level has no count, share, place or life rules"
                    ));
                }
                if !matches!(self.stock, Stock::None { .. }) {
                    return Err(format!("level {id}: an authored level claims no stock"));
                }
                if self.look_keeps || !self.keep_on.contains(&Keep::Edit) {
                    return Err(format!(
                        "level {id}: an authored thing is kept by the edit that makes it, never by a look"
                    ));
                }
            }
        }
        if self.key.family != Family::Authored && self.count.is_none() {
            return Err(format!("level {id}: a drawn level needs a count rule"));
        }
        if self.key.version == 0 {
            return Err(format!("level {id}: key version starts at 1"));
        }
        match &self.stock {
            Stock::Budgets { ids, .. } if ids.is_empty() => {
                return Err(format!("level {id}: budgets stock names no ids"))
            }
            Stock::Budgets { ids, signed } => {
                if let Some(s) = signed.iter().find(|s| !ids.contains(s)) {
                    return Err(format!("level {id}: signed {s:?} is not one of its ids"));
                }
            }
            Stock::Expected { why, tolerance, .. }
                if why.trim().is_empty() || !(0.0..1.0).contains(tolerance) =>
            {
                return Err(format!(
                    "level {id}: expected stock needs a why and a tolerance in [0, 1)"
                ))
            }
            Stock::None { why } if why.trim().is_empty() => {
                return Err(format!("level {id}: a level with no stock says why"))
            }
            _ => {}
        }
        for (i, f) in self.flows.iter().enumerate() {
            if f.name.is_empty() || f.from.is_empty() || f.to.is_empty() || f.carries.is_empty() {
                return Err(format!(
                    "level {id}: a flow names itself, both its ends and what it carries"
                ));
            }
            if self.flows[..i].iter().any(|g| g.name == f.name) {
                return Err(format!("level {id}: two flows called {:?}", f.name));
            }
        }
        if self.keep_on.contains(&Keep::Look) {
            return Err(format!(
                "level {id}: a look keeps only through look_keeps, not keep_on"
            ));
        }
        if self.facts.is_empty() || self.facts.contains('.') {
            return Err(format!("level {id}: facts is one prefix word"));
        }
        for p in &self.also_facts {
            if p.is_empty() || p.contains('.') || *p == self.facts || p == "thing" {
                return Err(format!(
                    "level {id}: also_facts {p:?} is one other prefix word"
                ));
            }
        }
        for p in self.plugins() {
            if !known(p) {
                return Err(format!("level {id}: unknown plug-in {p:?}"));
            }
        }
        Ok(())
    }
}

/// Every level row loaded, by id.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Levels {
    pub rows: BTreeMap<String, Level>,
}

#[derive(Deserialize)]
struct File {
    format: String,
    levels: Vec<Level>,
}

impl Levels {
    /// Load levels files (`{"format": "sse.levels/1", "levels": [...]}`),
    /// checking every row; a level id defined twice, or a kind two levels
    /// claim, is an error.
    pub fn load(texts: &[&str], known: &dyn Fn(&str) -> bool) -> Result<Levels, String> {
        let mut rows = BTreeMap::new();
        let mut claimed: BTreeMap<(String, String), String> = BTreeMap::new();
        let mut flowing: BTreeMap<String, String> = BTreeMap::new();
        for t in texts {
            let f: File = sse_core::json::from_text(t).map_err(|e| format!("levels file: {e}"))?;
            if f.format != FORMAT {
                return Err(format!("levels file format {:?}, want {FORMAT}", f.format));
            }
            for l in f.levels {
                l.check(known)?;
                if rows.contains_key(&l.id) {
                    return Err(format!("level {} defined twice", l.id));
                }
                for k in &l.kinds {
                    if let Some(other) =
                        claimed.insert((l.child_kind.clone(), k.clone()), l.id.clone())
                    {
                        return Err(format!("levels {other} and {} both claim {k:?}", l.id));
                    }
                }
                for f in &l.flows {
                    if let Some(other) = flowing.insert(f.name.clone(), l.id.clone()) {
                        return Err(format!(
                            "levels {other} and {} both name the flow {:?}",
                            l.id, f.name
                        ));
                    }
                }
                rows.insert(l.id.clone(), l);
            }
        }
        Ok(Levels { rows })
    }

    /// The level a drawn child belongs to, by its address segment and the
    /// kind before the `@` in its key; `in_table` says whether a named table
    /// (`kinds_from`) holds a row of that kind.
    pub fn of_kind(
        &self,
        segment: &str,
        kind: &str,
        in_table: &dyn Fn(&str, &str) -> bool,
    ) -> Option<&Level> {
        self.rows.values().find(|l| {
            l.child_kind == segment
                && (l.kinds.iter().any(|k| k == kind)
                    || l.kinds_from.iter().any(|t| in_table(t, kind)))
        })
    }

    pub fn get(&self, id: &str) -> Option<&Level> {
        self.rows.get(id)
    }
}
