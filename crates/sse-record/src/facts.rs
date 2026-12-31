//! The fact table (launch review 3.5): one declared list of every fact name a
//! chronicle may hold, with its meaning, SI unit, shape and stability.
//!
//! A fact name is at once the save format (`payload.set[address][name]`), the
//! vocabulary pack rules and triggers are written against, the V3 importer's
//! target and part of the driving API. So it is declared once, here, the way
//! kept kinds are ([`crate::KeptKind`]): packs list rows under
//! `provides.other.facts.kinds`, the built-in table lives in
//! `packs/base-manifest`, and the kernel refuses an authored write to a name
//! no pack declares. The TypeScript names are generated from this table
//! (`packages/contracts/src/generated/facts.ts`).
//!
//! Rules (design `handover/design/SSE4-fact-names.md`):
//! - Values are stored in SI base units; a number's `unit` is the SI unit text
//!   [`sse_core::quantity::parse_unit`] reads with scale 1, or `rad`, or `1`.
//!   Display units are the screens' business (the figures door).
//! - No unit in a name: `body.mass`, never `mass_kg`.
//! - Prefixes: `sse.*` packs (built-in and official) declare bare dotted names
//!   (and their own second segment, `traveller.*`); any other pack declares
//!   names under its maker segment, the first part of its id (`acme.*` for
//!   `acme.drives`); `sse.` is reserved; `misc.` is the GM's free corner and
//!   `local.` is an unpublished pack's. The same rule as pack entry ids.
//! - A name with a `*` segment is a family: `*` stands for one segment,
//!   a trailing `**` for one or more (`atmosphere.composition.*`).
//! - One pack keeps one name: a second declaration is refused.

use serde::{Deserialize, Serialize};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::Dimension;
use std::collections::BTreeMap;

/// The GM's free corner: never declared, always accepted.
pub const MISC: &str = "misc.";
/// An unpublished pack's names.
pub const LOCAL: &str = "local.";
/// Reserved for the built-in and official packs.
pub const RESERVED: &str = "sse.";

/// What a stored value is.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum FactShape {
    Number,
    Flag,
    Choice,
    Ref,
    Text,
    List,
    Map,
    /// Any value (the GM's own corners, imported leftovers).
    Any,
}

/// How far a name is promised to packs, saves and the API.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Stability {
    /// Promised: packs, saves and the API may rely on it.
    Settled,
    /// Meant to stay but may still change shape before launch.
    Settling,
    /// Bookkeeping the kernel or a screen keeps for itself; no promise.
    Internal,
    /// Still written today, being retired; `replaced_by` says by what.
    Deprecated,
}

/// One declared fact name (or family of names).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FactKind {
    pub id: String,
    pub shape: FactShape,
    /// SI unit text of a number (`kg`, `m s-1`, `rad`, `1`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    /// Members of a `choice`, when the set is closed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub choices: Vec<String>,
    /// Kinds of address it sits on (`body`, `star`, `sys`, `ship`, ...);
    /// empty means any.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub on: Vec<String>,
    pub stability: Stability,
    pub describes: String,
    /// The engine, thread or pack that owns its writes, when not the kernel.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner: Option<String>,
    /// For a deprecated name: what replaces it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaced_by: Option<String>,
}

/// `provides.other.facts` of a pack.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct FactPack {
    #[serde(default)]
    pub about: Option<String>,
    #[serde(default)]
    pub kinds: Vec<FactKind>,
}

/// Every declared name of a stack, with the pack that declares it.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct FactTable {
    exact: BTreeMap<String, (String, FactKind)>,
    families: Vec<(Vec<String>, String, FactKind)>,
}

/// Unit endings that must not appear in a promised name.
const UNIT_TAILS: [&str; 28] = [
    "_m", "_km", "_kg", "_t", "_s", "_h", "_yr", "_myr", "_gyr", "_ms", "_k", "_au", "_pc", "_kpc",
    "_deg", "_rad", "_bar", "_pa", "_w", "_mw", "_msun", "_sun", "_earth", "_me", "_ut", "_ppm",
    "_nm", "_kms",
];

fn segment_ok(s: &str) -> bool {
    s == "*"
        || s == "**"
        || (!s.is_empty()
            && s.bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_' || c == b'-'))
}

/// The SI dimension of a unit text, refusing anything with a scale.
pub fn si_dimension(unit: &str) -> Result<Dimension, String> {
    match unit {
        "1" | "rad" | "sr" => return Ok(Dimension::NONE),
        _ => {}
    }
    // Radians and steradians are named ratios: dimensionless, scale 1.
    let text: Vec<&str> = unit
        .split(' ')
        .filter(|t| {
            let sym = t.trim_end_matches(|c: char| c.is_ascii_digit() || c == '-' || c == '^');
            sym != "rad" && sym != "sr"
        })
        .collect();
    let text = if text.is_empty() {
        "1".to_string()
    } else {
        text.join(" ")
    };
    let (scale, dim) = sse_core::quantity::parse_unit(&text)?;
    if (scale - 1.0).abs() > 1e-12 {
        return Err(format!(
            "{unit:?} is not an SI unit (it is {scale} of one); store SI, show other units on screen"
        ));
    }
    Ok(dim)
}

/// May pack `pack` declare name `id`? (The prefix rule.)
pub fn may_declare(pack: &str, id: &str) -> Result<(), String> {
    if id.starts_with(MISC) {
        return Err("misc.* is the GM's free corner, never declared".into());
    }
    let official = pack.starts_with(RESERVED);
    if official {
        return Ok(());
    }
    if id.starts_with(RESERVED) {
        return Err("sse.* names are reserved for the built-in and official packs".into());
    }
    let maker = pack.split('.').next().unwrap_or(pack);
    if maker == "local" {
        let name = pack.split('.').nth(1).unwrap_or("");
        if id.starts_with(&format!("{LOCAL}{name}.")) {
            return Ok(());
        }
        return Err(format!(
            "an unpublished pack names its facts local.{name}.*"
        ));
    }
    if id.starts_with(&format!("{maker}.")) {
        Ok(())
    } else {
        Err(format!("pack {pack} names its facts {maker}.*"))
    }
}

fn check_kind(k: &FactKind) -> Vec<String> {
    let mut out = vec![];
    let segs: Vec<&str> = k.id.split('.').collect();
    if !k.id.contains('.') && !BARE.contains(&k.id.as_str()) {
        out.push("names are dotted lowercase (body.mass)".into());
    }
    if segs.iter().any(|s| !segment_ok(s)) {
        out.push("each part is lowercase letters, digits, _ or -, or * for a family".into());
    }
    if segs[..segs.len().saturating_sub(1)].contains(&"**") {
        out.push("** may only end a family".into());
    }
    match (k.shape, &k.unit) {
        (FactShape::Number, None) => {
            out.push("a number needs its SI unit (1 for a pure number)".into())
        }
        (FactShape::Number, Some(u)) => {
            if let Err(e) = si_dimension(u) {
                out.push(e);
            }
        }
        (_, Some(_)) => out.push("only numbers carry a unit".into()),
        _ => {}
    }
    if k.shape == FactShape::Choice && k.choices.is_empty() && k.stability == Stability::Settled {
        out.push("a settled choice lists its choices".into());
    }
    if k.stability == Stability::Settled {
        let last = segs.last().copied().unwrap_or("");
        if let Some(t) = UNIT_TAILS.iter().find(|t| last.ends_with(*t)) {
            out.push(format!(
                "a settled name carries no unit ({t}); the unit is in the table"
            ));
        }
    }
    if k.stability == Stability::Deprecated && k.replaced_by.is_none() {
        out.push("a deprecated name says what replaces it".into());
    }
    if k.describes.trim().is_empty() {
        out.push("say what it is".into());
    }
    out
}

/// Single-word names kept from the start: what a thing is called, where it
/// hangs, whether it is withdrawn, and the class word a GM gave it.
pub const BARE: [&str; 5] = ["name", "parent", "withdrawn", "description", "class"];

impl FactTable {
    /// From each pack's `provides.other.facts`, bottom of the stack first.
    pub fn from_packs(packs: &[(String, serde_json::Value)]) -> Result<FactTable, Vec<String>> {
        let mut t = FactTable::default();
        let mut errs = vec![];
        for (pack, v) in packs {
            let fp: FactPack = match serde_json::from_value(v.clone()) {
                Ok(x) => x,
                Err(e) => {
                    errs.push(format!("{pack}: facts: {e}"));
                    continue;
                }
            };
            for k in fp.kinds {
                let bad = |why: &str| format!("{pack}: fact {:?}: {why}", k.id);
                let problems = check_kind(&k);
                if let Err(e) = may_declare(pack, &k.id) {
                    errs.push(bad(&e));
                    continue;
                }
                if !problems.is_empty() {
                    errs.extend(problems.iter().map(|p| bad(p)));
                    continue;
                }
                if let Some((other, _)) = t.get_declared(&k.id) {
                    errs.push(bad(&format!(
                        "already declared by {other}; one keeper per name"
                    )));
                    continue;
                }
                if k.id.contains('*') {
                    let segs = k.id.split('.').map(str::to_string).collect();
                    t.families.push((segs, pack.clone(), k));
                } else {
                    t.exact.insert(k.id.clone(), (pack.clone(), k));
                }
            }
        }
        if errs.is_empty() {
            Ok(t)
        } else {
            Err(errs)
        }
    }

    fn get_declared(&self, id: &str) -> Option<(&str, &FactKind)> {
        if let Some((p, k)) = self.exact.get(id) {
            return Some((p, k));
        }
        self.families
            .iter()
            .find(|(_, _, k)| k.id == id)
            .map(|(_, p, k)| (p.as_str(), k))
    }

    /// The row a stored name answers to, exact names before families.
    pub fn get(&self, name: &str) -> Option<&FactKind> {
        if let Some((_, k)) = self.exact.get(name) {
            return Some(k);
        }
        let segs: Vec<&str> = name.split('.').collect();
        self.families
            .iter()
            .find(|(pat, _, _)| matches(pat, &segs))
            .map(|(_, _, k)| k)
    }

    /// Every row, sorted by name.
    pub fn kinds(&self) -> Vec<&FactKind> {
        let mut v: Vec<&FactKind> = self.exact.values().map(|(_, k)| k).collect();
        v.extend(self.families.iter().map(|(_, _, k)| k));
        v.order_by(|a, b| a.id.cmp(&b.id));
        v
    }

    pub fn is_empty(&self) -> bool {
        self.exact.is_empty() && self.families.is_empty()
    }

    /// Is `name` declared (or in the free corner)?
    pub fn knows(&self, name: &str) -> bool {
        name.starts_with(MISC) || self.get(name).is_some()
    }

    /// May `value` be stored under `name`? `Null` clears and is always fine.
    pub fn check(&self, name: &str, value: &Value) -> Result<(), String> {
        if let Some(rest) = name.strip_prefix(MISC) {
            return if rest.is_empty() {
                Err("misc fields are misc.<name>".into())
            } else {
                Ok(())
            };
        }
        let k = self.get(name).ok_or_else(|| {
            format!("no pack declares the fact {name:?} (provides.other.facts); a GM's own field goes under misc.")
        })?;
        if matches!(value, Value::Null) {
            return Ok(());
        }
        let ok = match (k.shape, value) {
            (FactShape::Any, _) => true,
            (FactShape::Number, Value::Float(f)) => f.is_finite(),
            (FactShape::Number, Value::Int(_)) => true,
            (FactShape::Flag, Value::Bool(_)) => true,
            (FactShape::Choice, Value::Text(t)) => k.choices.is_empty() || k.choices.contains(t),
            (FactShape::Ref | FactShape::Text, Value::Text(_)) => true,
            (FactShape::List, Value::Array(_)) => true,
            (FactShape::Map, Value::Map(_)) => true,
            _ => false,
        };
        if ok {
            Ok(())
        } else {
            Err(format!(
                "{name}: expected a {:?}{} value",
                k.shape,
                k.unit
                    .as_deref()
                    .map(|u| format!(" in {u}"))
                    .unwrap_or_default()
            )
            .to_lowercase())
        }
    }
}

fn matches(pat: &[String], segs: &[&str]) -> bool {
    let mut i = 0;
    for (j, p) in pat.iter().enumerate() {
        if p == "**" {
            return j == pat.len() - 1 && segs.len() > i;
        }
        match segs.get(i) {
            Some(s) if p == "*" || p == s => i += 1,
            _ => return false,
        }
    }
    i == segs.len()
}

impl FactTable {
    /// Kept kinds (`provides.other.record.kept`) are stored facts too: add
    /// them as settled rows, held to the same unit and naming rules. A name
    /// both kept and declared here is refused (one keeper per name).
    pub fn with_kept(mut self, reg: &crate::Registry) -> Result<FactTable, Vec<String>> {
        let mut errs = vec![];
        for (pack, k) in reg.kinds.values() {
            let shape = match k.shape {
                crate::Shape::Number => FactShape::Number,
                crate::Shape::Flag => FactShape::Flag,
                crate::Shape::Choice => FactShape::Choice,
                crate::Shape::Ref => FactShape::Ref,
                crate::Shape::Text => FactShape::Text,
                crate::Shape::List => FactShape::List,
            };
            let row = FactKind {
                id: k.id.clone(),
                shape,
                unit: match shape {
                    FactShape::Number => Some(k.unit.clone().unwrap_or_else(|| "1".into())),
                    _ => None,
                },
                choices: k.choices.clone(),
                on: vec![],
                stability: Stability::Settled,
                describes: k.describes.clone(),
                owner: Some(format!("kept by {pack}")),
                replaced_by: None,
            };
            let bad = |why: &str| format!("{pack}: kept kind {:?}: {why}", k.id);
            for p in check_kind(&row) {
                errs.push(bad(&p));
            }
            if let Some((other, _)) = self.get_declared(&k.id) {
                errs.push(bad(&format!(
                    "also declared as a fact by {other}; one keeper per name"
                )));
                continue;
            }
            self.exact.insert(k.id.clone(), (pack.clone(), row));
        }
        if errs.is_empty() {
            Ok(self)
        } else {
            Err(errs)
        }
    }
}
