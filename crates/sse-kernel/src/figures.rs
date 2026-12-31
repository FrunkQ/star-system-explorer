//! Figures: every number a person may tweak, by one name, whatever holds it
//! (FG1; Alex 24 Dec 2026: "most of these people will likely just want to
//! tweak figures. Increase frequencies or impacts etc.").
//!
//! - `figures` (an op) finds them in plain words and says what each is, its
//!   value now and as shipped, and whether a change reaches anything.
//! - `{"set": <id>, "value": <n>}` in a change set (`try_changes`) changes
//!   one, checked as a load would check it, with the same one Undo as any
//!   change to the physics.
//!
//! An id is one of
//! - `<key>/<path>`: a number in a pack's settings block, its path joined
//!   with dots (`weather_formations/tropical.per_year_earth`), or, for a key
//!   packs add things to by id, `<key>/<thing>/<path>`;
//! - `block:<block>/<name>`: a block's setting, or a Model number in its
//!   working.
//!
//! The set only ever edits the packs below the campaign's own, so
//! withdrawing it gives the shipped number back. A pack may name its figures
//! under `provides.other.figures` (words, unit, usual span, and what a change
//! redraws); nothing in it feeds the physics.
use crate::block_maker::{BasePhysics, LetterFrom};
use crate::protocol::{args, Response};
use crate::{err, Kernel};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as J};
use sse_core::order::Order as _;
use sse_flow::boxes::BoxDoc;
use sse_pack::keys::{self, Rule};
use sse_pack::PackManifest;
use std::collections::BTreeMap;
use ts_rs::TS;

/// The pack key figures are named under.
pub(crate) const KEY: &str = "figures";
/// The first word of a block's figure.
const BLOCK: &str = "block:";
/// Numbers under these are a block's own checks or notes, never a setting.
const NOT_SETTINGS: &[&str] = &["examples", "tests", "sources", "source", "colour", "color"];
/// The most rows one search lists.
const MOST: usize = 60;

/// One figure as a pack names it.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Named {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub unit: Option<String>,
    /// The span it is usually set in. Outside it is said, never refused.
    #[serde(default)]
    pub usual: Option<(f64, f64)>,
    /// What a GM would see redrawn, for a figure that changes what a
    /// generated place holds or when things happened.
    #[serde(default)]
    pub redraws: Option<String>,
}

/// One figure.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct FigureRow {
    /// What a change set's `set` names it by.
    pub id: String,
    /// What it is, in words.
    pub name: String,
    /// Its value in force, in its own unit.
    pub value: f64,
    /// Its value without the campaign's changes, where that differs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub shipped: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub unit: Option<String>,
    /// The span it is usually set in (a guide), or a block setting's own range
    /// (a limit).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub usual: Option<(f64, f64)>,
    /// What the pack says about it, or where it comes from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub about: Option<String>,
    /// What changing it redraws, where that is more than a number moving.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub redraws: Option<String>,
    /// Why a change to it would do nothing yet; absent when it reaches.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub not_yet: Option<String>,
}

/// One family of figures: a settings key, or the first two words of block ids.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct FigureGroup {
    /// What `under` takes to list them.
    pub under: String,
    pub count: u32,
    pub about: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub not_yet: Option<String>,
}

// ------------------------------------------------------------ finding a number

/// A dotted path as JSON steps, longest key first, so a key that itself holds
/// a dot is found.
fn walk<'a>(v: &'a J, path: &str) -> Option<(Vec<String>, &'a J)> {
    if path.is_empty() {
        return Some((vec![], v));
    }
    match v {
        J::Array(a) => {
            let (head, rest) = path.split_once('.').unwrap_or((path, ""));
            let (mut steps, leaf) = walk(a.get(head.parse::<usize>().ok()?)?, rest)?;
            steps.insert(0, head.to_string());
            Some((steps, leaf))
        }
        J::Object(m) => {
            let ends = path
                .match_indices('.')
                .map(|(i, _)| i)
                .chain([path.len()])
                .collect::<Vec<_>>();
            ends.into_iter().rev().find_map(|i| {
                let (mut steps, leaf) = walk(m.get(&path[..i])?, path.get(i + 1..).unwrap_or(""))?;
                steps.insert(0, path[..i].to_string());
                Some((steps, leaf))
            })
        }
        _ => None,
    }
}

fn at_mut<'a>(v: &'a mut J, steps: &[String]) -> Option<&'a mut J> {
    steps.iter().try_fold(v, |v, s| match v {
        J::Array(a) => a.get_mut(s.parse::<usize>().ok()?),
        J::Object(m) => m.get_mut(s),
        _ => None,
    })
}

/// A number written as its place holds it: a whole number stays one.
fn number_like(old: &J, new: f64) -> J {
    if (old.is_i64() || old.is_u64()) && new.fract() == 0.0 && new.abs() < 9.0e15 {
        json!(new as i64)
    } else {
        json!(new)
    }
}

fn say(v: f64) -> String {
    if v != 0.0 && !(1.0e-3..1.0e7).contains(&v.abs()) {
        format!("{v:e}")
    } else {
        format!("{v}")
    }
}

/// `tropical.per_year_earth` as words.
fn words_of(path: &str) -> String {
    path.replace(['.', '_', '-'], " ")
}

/// The settings blocks the packs hold: the top one of each key read whole.
fn whole(packs: &[&PackManifest], key: &str) -> Option<J> {
    packs
        .iter()
        .rev()
        .find_map(|p| p.provides.other.get(key))
        .and_then(|v| serde_json::to_value(v).ok())
}

/// The things under a by-id key: `<family path>/<id>` to the top pack's.
fn things(packs: &[&PackManifest], key: &str) -> BTreeMap<String, J> {
    let mut out = BTreeMap::new();
    for p in packs {
        let Some(j) = p
            .provides
            .other
            .get(key)
            .and_then(|v| serde_json::to_value(v).ok())
        else {
            continue;
        };
        for (path, id, thing) in sse_pack::layering::things(key, &j) {
            out.insert(format!("{path}/{id}"), thing);
        }
    }
    out
}

/// Whether a key's things are a list with ids or a map by id, from a pack
/// that has the family.
fn is_list(packs: &[&PackManifest], family: &str) -> bool {
    let (key, sub) = family.split_once('/').unwrap_or((family, ""));
    packs.iter().rev().any(|p| {
        p.provides
            .other
            .get(key)
            .and_then(|v| serde_json::to_value(v).ok())
            .is_some_and(|v| {
                if sub.is_empty() {
                    v.is_array()
                } else {
                    v[sub].is_array()
                }
            })
    })
}

fn names(packs: &[&PackManifest]) -> BTreeMap<String, Named> {
    packs
        .iter()
        .filter_map(|p| serde_json::to_value(p.provides.other.get(KEY)?).ok())
        .filter_map(|v| serde_json::from_value::<Vec<Named>>(v).ok())
        .flatten()
        .map(|n| (n.id.clone(), n))
        .collect()
}

/// Named figures a pack got wrong: an entry that does not read, or one that
/// names no number the stack holds. Said when the stack loads.
pub(crate) fn name_problems(packs: &[PackManifest]) -> Vec<sse_pack::StackIssue> {
    let all: Vec<&PackManifest> = packs.iter().collect();
    let mut out = vec![];
    for p in packs {
        let Some(v) = p.provides.other.get(KEY) else {
            continue;
        };
        let mut bad = |message: String| {
            out.push(sse_pack::StackIssue {
                pack: p.id.clone(),
                message,
            })
        };
        match serde_json::to_value(v)
            .map_err(|e| e.to_string())
            .and_then(|v| serde_json::from_value::<Vec<Named>>(v).map_err(|e| e.to_string()))
        {
            Err(e) => bad(format!("figures do not read: {e}")),
            Ok(ns) => {
                for n in ns {
                    if let Err(e) = Edits::default().place(&all, &n.id) {
                        bad(format!("figure {}: {e}", n.id));
                    }
                }
            }
        }
    }
    out
}

/// What a change to a formation or cosmos block redraws, by the first words
/// of its id.
fn block_redraws(id: &str) -> Option<String> {
    let p = ["sse.formation.", "sse.cosmos.", "sse.galaxy."]
        .iter()
        .position(|p| id.starts_with(p))?;
    Some(
        [
            "Generated systems form again: their worlds may differ in number, size and place",
            "The generated universe is worked out again: its galaxies and their histories may differ",
            "Generated galaxies are worked out again: their stars and histories may differ",
        ][p]
            .to_string(),
    )
}

// ------------------------------------------------------------ the edits of a set

/// Every figure the sets so far changed in packs' settings and blocks'
/// settings. (A Model number becomes a working, held with the others.)
#[derive(Clone, PartialEq, Debug, Default)]
pub(crate) struct Edits {
    /// Block to its settings' new values, SI.
    pub settings: BTreeMap<String, BTreeMap<String, f64>>,
    /// Key to its whole block as edited.
    whole: BTreeMap<String, J>,
    /// `<family path>/<id>` to the thing as edited.
    things: BTreeMap<String, J>,
}

/// Where a pack's figure is.
struct Place {
    /// The settings key, or `<family path>/<id>`.
    holder: String,
    by_id: bool,
    steps: Vec<String>,
    doc: J,
    value: f64,
}

/// What a figure's change came to.
pub(crate) struct Done {
    pub line: String,
    pub warns: Vec<String>,
}

impl Edits {
    pub fn is_empty(&self) -> bool {
        *self == Edits::default()
    }

    /// Whether the packs' own settings blocks changed (they are then read
    /// through the settings door before the set applies).
    pub fn blocks_changed(&self) -> bool {
        !self.whole.is_empty() || !self.things.is_empty()
    }

    fn place(&self, packs: &[&PackManifest], id: &str) -> Result<Place, String> {
        let nothing = || format!("there is no figure {id}; find one with figures");
        let (key, rest) = id.split_once('/').ok_or_else(nothing)?;
        let (holder, by_id, doc, path) = match keys::rule_of(key) {
            Some(Rule::Whole) => {
                let doc = self.whole.get(key).cloned().or_else(|| whole(packs, key));
                (key.to_string(), false, doc.ok_or_else(nothing)?, rest)
            }
            Some(Rule::ById) => {
                let mut all = things(packs, key);
                all.extend(self.things.clone());
                let (k, doc) = all
                    .into_iter()
                    .filter(|(k, _)| id.starts_with(&format!("{k}/")))
                    .max_by_key(|(k, _)| k.len())
                    .ok_or_else(nothing)?;
                let path = &id[k.len() + 1..];
                (k, true, doc, path)
            }
            Some(Rule::ByValue) => {
                return Err(format!(
                    "{id} is on the data sheet: change it there, as a row with its source"
                ))
            }
            None => return Err(nothing()),
        };
        let (steps, leaf) = walk(&doc, path).ok_or_else(nothing)?;
        let value = leaf
            .as_f64()
            .ok_or_else(|| format!("{id} is not a number, so it cannot be set to one"))?;
        if steps.iter().any(|s| NOT_SETTINGS.contains(&s.as_str())) {
            return Err(format!("{id} is a note beside the settings, not a setting"));
        }
        Ok(Place {
            holder,
            by_id,
            steps,
            value,
            doc,
        })
    }

    /// Change one of a pack's figures.
    pub fn set_pack(
        &mut self,
        packs: &[&PackManifest],
        id: &str,
        value: f64,
    ) -> Result<Done, String> {
        if !value.is_finite() {
            return Err(format!("{id} must be a number"));
        }
        let mut p = self.place(packs, id)?;
        let key = id.split('/').next().unwrap_or_default();
        if let Some(why) = crate::settings_door::not_yet(key) {
            return Err(format!("{id} does not reach yet: {why}"));
        }
        let leaf = at_mut(&mut p.doc, &p.steps).expect("the place was just walked");
        *leaf = number_like(leaf, value);
        let named = names(packs).remove(id);
        let into = if p.by_id {
            &mut self.things
        } else {
            &mut self.whole
        };
        into.insert(p.holder, p.doc);
        let name = named.as_ref().map(|n| n.name.clone());
        let unit = named.as_ref().and_then(|n| n.unit.clone());
        let usual = named.as_ref().and_then(|n| n.usual);
        let mut warns: Vec<String> = named
            .and_then(|n| n.redraws)
            .or_else(|| keys::key(key).and_then(|k| k.redraws.clone()))
            .into_iter()
            .map(|r| format!("Redraws: {r}"))
            .collect();
        warns.extend(outside(name.as_deref().unwrap_or(id), value, usual));
        Ok(Done {
            line: line(name.as_deref(), id, p.value, value, unit.as_deref()),
            warns,
        })
    }

    /// The edited blocks and things as `provides.other` of a pack, and the
    /// things it says it replaces.
    pub fn provides(&self, packs: &[&PackManifest]) -> (serde_json::Map<String, J>, Vec<J>) {
        let mut other: serde_json::Map<String, J> = self.whole.clone().into_iter().collect();
        let mut replaces = vec![];
        for (at, thing) in &self.things {
            let key = at.split('/').next().unwrap_or_default();
            let family = family_of(packs, at);
            let id = at[family.len() + 1..].to_string();
            let list = is_list(packs, &family);
            let slot = match family.split_once('/') {
                None => other.entry(key.to_string()).or_insert(J::Null),
                Some((_, sub)) => {
                    let m = other.entry(key.to_string()).or_insert_with(|| json!({}));
                    m.as_object_mut()
                        .expect("a family with parts is a map")
                        .entry(sub.to_string())
                        .or_insert(J::Null)
                }
            };
            if list {
                if slot.is_null() {
                    *slot = json!([]);
                }
                slot.as_array_mut()
                    .expect("made a list")
                    .push(thing.clone());
            } else {
                if slot.is_null() {
                    *slot = json!({});
                }
                slot[&id] = thing.clone();
            }
            replaces.push(json!({"flow": at}));
        }
        (other, replaces)
    }
}

/// Lay `block` under `key` of a pack's `provides`, beside the by-id things it
/// already holds there; true when the two write the same thing.
pub(crate) fn lay(provides: &mut J, key: &str, block: J) -> bool {
    fn merge(old: &mut J, new: J) -> bool {
        match (old, new) {
            (J::Object(a), J::Object(b)) => b.into_iter().fold(false, |bad, (k, v)| {
                bad | match a.get_mut(&k) {
                    Some(x) => merge(x, v),
                    None => {
                        a.insert(k, v);
                        false
                    }
                }
            }),
            (J::Array(a), J::Array(b)) => {
                let twice = b
                    .iter()
                    .any(|x| x["id"].is_string() && a.iter().any(|y| y["id"] == x["id"]));
                a.extend(b);
                twice
            }
            _ => true,
        }
    }
    let Some(held) = provides.get_mut(key) else {
        provides[key] = block;
        return false;
    };
    if keys::rule_of(key) != Some(Rule::ById) {
        return true;
    }
    merge(held, block)
}

/// The family path of a thing's `<family path>/<id>`.
fn family_of(packs: &[&PackManifest], at: &str) -> String {
    let key = at.split('/').next().unwrap_or_default();
    packs
        .iter()
        .rev()
        .filter_map(|p| serde_json::to_value(p.provides.other.get(key)?).ok())
        .flat_map(|j| sse_pack::layering::things(key, &j))
        .find(|(path, id, _)| format!("{path}/{id}") == at)
        .map(|(path, _, _)| path)
        .unwrap_or_else(|| key.to_string())
}

fn line(name: Option<&str>, id: &str, was: f64, now: f64, unit: Option<&str>) -> String {
    let unit = unit
        .filter(|u| *u != "1" && !u.is_empty())
        .map(|u| format!(" {u}"))
        .unwrap_or_default();
    match name {
        Some(n) => format!("{n}: {} to {}{unit} ({id}).", say(was), say(now)),
        None => format!("{id}: {} to {}{unit}.", say(was), say(now)),
    }
}

fn outside(name: &str, v: f64, usual: Option<(f64, f64)>) -> Option<String> {
    let (lo, hi) = usual?;
    (v < lo || v > hi).then(|| {
        format!(
            "{name} is usually {} to {}; {} is allowed",
            say(lo),
            say(hi),
            say(v)
        )
    })
}

/// A block's figure id as its block and the number's name.
pub(crate) fn block_figure(id: &str) -> Option<(&str, &str)> {
    id.strip_prefix(BLOCK)?.rsplit_once('/')
}

/// A formula entry's letter in words, and its unit.
fn letter_of(entry: &J, letter: &str) -> (String, Option<String>) {
    let l = &entry["equation"]["inputs"][letter];
    (
        l["name"].as_str().unwrap_or(letter).to_string(),
        l["unit"].as_str().map(str::to_string),
    )
}

/// The Model number node of `letter` in a working made here.
fn number_node<'a>(b: &'a mut BoxDoc, letter: &str) -> Option<&'a mut J> {
    let id = format!("num_{letter}");
    b.nodes
        .iter_mut()
        .find(|n| n.id == id && n.atom.as_deref() == Some("sse.model.number"))?
        .config
        .as_mut()
}

/// The value of a Model number in a working, if it is one a figure can reach.
fn worked_number(b: &BoxDoc, letter: &str) -> Option<f64> {
    number_node(&mut b.clone(), letter)?["value"].as_f64()
}

/// What a set does to a block's figure.
pub(crate) enum BlockSet {
    /// Its setting, through the pack's block edits.
    Setting(Done),
    /// A Model number: the working to give the block.
    Working(Box<BoxDoc>, Done),
}

/// The state of the sets so far, as a block's figure needs it.
pub(crate) struct Workings<'a> {
    /// The working the sets gave the block, if any.
    pub given: Option<&'a BoxDoc>,
    /// The box ids taken.
    pub taken: &'a dyn Fn(&str) -> bool,
}

impl Edits {
    pub fn set_block(
        &mut self,
        blocks: &sse_physics::Blocks,
        base: &BasePhysics,
        w: &Workings,
        (block, name): (&str, &str),
        value: f64,
    ) -> Result<BlockSet, String> {
        let id = format!("{BLOCK}{block}/{name}");
        if !value.is_finite() {
            return Err(format!("{id} must be a number"));
        }
        let atom = blocks
            .get(block)
            .ok_or_else(|| format!("there is no block {block}"))?;
        let d = atom.decl();
        let redraws = block_redraws(block).map(|r| format!("Redraws: {r}"));
        if let Some(q) = d.params.iter().find(|q| q.name == name) {
            if w.given.is_some() {
                return Err(format!(
                    "{block} has a working of your own, which no longer reads its settings: change the number in that working on the Physics screen"
                ));
            }
            let was = self
                .settings
                .get(block)
                .and_then(|s| s.get(name))
                .copied()
                .unwrap_or(q.default);
            if let Some((lo, hi)) = q.range.filter(|(lo, hi)| value < *lo || value > *hi) {
                return Err(format!(
                    "{id}: {} is outside its range {} to {}",
                    say(value),
                    say(lo),
                    say(hi)
                ));
            }
            self.settings
                .entry(block.to_string())
                .or_default()
                .insert(name.to_string(), value);
            // A flow's node that writes the setting itself keeps its own.
            let own: Vec<String> = base
                .flows
                .iter()
                .filter(|(_, (_, _, f))| {
                    f.nodes
                        .iter()
                        .any(|n| n.atom.as_deref() == Some(block) && n.params.contains_key(name))
                })
                .map(|(f, _)| f.clone())
                .collect();
            let mut warns: Vec<String> = redraws.into_iter().collect();
            if !own.is_empty() {
                warns.push(format!(
                    "{} sets this for itself and keeps its own value",
                    own.join(", ")
                ));
            }
            return Ok(BlockSet::Setting(Done {
                line: line(Some(&q.description), &id, was, value, None),
                warns,
            }));
        }
        if blocks.is_code(block) {
            return Err(crate::block_maker::CODE_BLOCK_NOTE.to_string());
        }
        let entry = base
            .formulas
            .get(block)
            .map(|x| &x.1)
            .filter(|e| e["models"][name]["value"].is_number())
            .ok_or_else(|| format!("{block} has no setting or number called {name}"))?;
        let (words, unit) = letter_of(entry, name);
        if !d.params.is_empty() {
            return Err(format!(
                "{block} also has settings its callers write ({}), which a new working would stop reading: change {name} on the Physics screen",
                d.params.iter().map(|q| q.name.as_str()).collect::<Vec<_>>().join(", ")
            ));
        }
        if w.given.is_none() && blocks.workings().iter().any(|x| x.block == block) {
            return Err(format!(
                "a pack below already gives {block} a working of its own: change the number there"
            ));
        }
        let (mut made, was) = match w.given {
            Some(b) => {
                let was = worked_number(b, name).ok_or_else(|| {
                    format!("{block} has a working of your own without the number {name}: change it on the Physics screen")
                })?;
                (b.clone(), was)
            }
            None => {
                let last = block.rsplit('.').next().unwrap_or(block).replace('_', "-");
                let mut box_id = format!("local.{last}");
                let mut n = 2;
                while (w.taken)(&box_id) {
                    box_id = format!("local.{last}-{n}");
                    n += 1;
                }
                let (mut form, _) = crate::block_maker::form_of_formula(&box_id, entry);
                let was = match form.letters.get(name).map(|l| &l.from) {
                    Some(LetterFrom::Model { value, .. }) => *value,
                    _ => return Err(format!("{block} has no number called {name}")),
                };
                // The paper's answers belong to the paper's numbers: each
                // example keeps its inputs and is worked out again.
                let kept: Vec<BTreeMap<String, f64>> = form
                    .examples
                    .iter()
                    .map(|e| {
                        e.iter()
                            .filter(|(k, _)| {
                                matches!(
                                    form.letters.get(*k).map(|l| &l.from),
                                    Some(LetterFrom::Input)
                                )
                            })
                            .map(|(k, v)| (k.clone(), *v))
                            .collect::<BTreeMap<_, _>>()
                    })
                    .filter(|e| !e.is_empty())
                    .collect();
                form.examples = kept;
                crate::block_maker::complete_examples(&mut form, &|_| None);
                let mut b: BoxDoc =
                    serde_json::from_value(crate::block_maker::box_from_form(&form))
                        .map_err(|e| format!("{block}'s working does not open: {e}"))?;
                // A Number with no address for its source may only be assumed.
                for c in b.nodes.iter_mut().filter_map(|n| n.config.as_mut()) {
                    let cited = ["doi", "url"].iter().any(|k| c["source"][k].is_string());
                    if c.get("grade").is_some() && !cited {
                        c["grade"] = json!("assumed");
                    }
                }
                (b, was)
            }
        };
        let cfg = number_node(&mut made, name).expect("the number was just read");
        cfg["value"] = json!(value);
        // The number is now the person's, not the paper's.
        cfg["grade"] = json!("assumed");
        for n in made.nodes.iter_mut() {
            let ex = n.config.as_mut().and_then(|c| c.get_mut("examples"));
            if let Some(ex) = ex.and_then(J::as_array_mut) {
                for e in ex {
                    if let Some(m) = e.as_object_mut() {
                        if m.contains_key(name) {
                            m.insert(name.to_string(), json!(value));
                        }
                    }
                }
            }
        }
        Ok(BlockSet::Working(
            Box::new(made),
            Done {
                line: line(Some(&words), &id, was, value, unit.as_deref()),
                warns: redraws.into_iter().collect(),
            },
        ))
    }
}

// ------------------------------------------------------------ the list

/// One line of a longer note.
fn short(s: &str) -> String {
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.chars().count() <= 220 {
        return s;
    }
    let cut: String = s.chars().take(217).collect();
    format!("{}...", cut.trim_end())
}

/// Every number of a block with its path and the nearest note about it.
fn leaves(
    v: &J,
    path: &str,
    words: &str,
    about: Option<&str>,
    out: &mut Vec<(String, String, f64, Option<String>)>,
) {
    let join = |a: &str, b: &str, by: &str| {
        if a.is_empty() {
            b.to_string()
        } else {
            format!("{a}{by}{b}")
        }
    };
    match v {
        J::Number(n) => out.extend(
            n.as_f64()
                .map(|n| (path.to_string(), words.to_string(), n, about.map(short))),
        ),
        J::Object(m) => {
            let here = ["source", "why", "note", "about"]
                .iter()
                .find_map(|k| m.get(*k).and_then(J::as_str))
                .or(about);
            for (k, x) in m {
                if !NOT_SETTINGS.contains(&k.as_str()) {
                    leaves(
                        x,
                        &join(path, k, "."),
                        &join(words, &words_of(k), " "),
                        here,
                        out,
                    );
                }
            }
        }
        J::Array(a) => {
            for (i, x) in a.iter().enumerate() {
                let called = ["name", "id", "kind", "label"]
                    .iter()
                    .find_map(|k| x.get(*k).and_then(J::as_str))
                    .map(words_of)
                    .unwrap_or_else(|| (i + 1).to_string());
                leaves(
                    x,
                    &join(path, &i.to_string(), "."),
                    &join(words, &called, " "),
                    about,
                    out,
                );
            }
        }
        _ => {}
    }
}

impl Kernel {
    /// Every figure of the stack, in id order.
    fn every_figure(&self) -> Vec<FigureRow> {
        let all: Vec<&PackManifest> = self.physics.stack().iter().collect();
        let below: Vec<&PackManifest> = all
            .iter()
            .copied()
            .filter(|p| !crate::block_maker::is_campaign_pack(&p.id))
            .collect();
        let named = names(&all);
        let mut out = vec![];
        let mut push = |id: String,
                        words: String,
                        value: f64,
                        shipped: Option<f64>,
                        about: Option<String>,
                        key: &str| {
            let n = named.get(&id);
            out.push(FigureRow {
                name: n.map_or(words, |n| n.name.clone()),
                value,
                shipped: shipped.filter(|s| *s != value),
                unit: n.and_then(|n| n.unit.clone()),
                usual: n.and_then(|n| n.usual),
                about,
                redraws: n
                    .and_then(|n| n.redraws.clone())
                    .or_else(|| keys::key(key).and_then(|k| k.redraws.clone())),
                not_yet: crate::settings_door::not_yet(key),
                id,
            });
        };
        for k in keys::table().iter().filter(|k| k.physics) {
            let mut docs: Vec<(String, J, Option<J>)> = vec![];
            match k.rule {
                Rule::Whole => {
                    if let Some(now) = whole(&all, &k.key) {
                        docs.push((k.key.clone(), now, whole(&below, &k.key)));
                    }
                }
                Rule::ById if crate::settings_door::is_read(&k.key) => {
                    let mut was = things(&below, &k.key);
                    for (at, now) in things(&all, &k.key) {
                        let old = was.remove(&at);
                        docs.push((at, now, old));
                    }
                }
                _ => {}
            }
            for (at, now, was) in docs {
                let mut ls = vec![];
                let title = if at == k.key {
                    String::new()
                } else {
                    now["name"]
                        .as_str()
                        .or(now["label"].as_str())
                        .map(str::to_string)
                        .unwrap_or_else(|| words_of(at.rsplit('/').next().unwrap_or(&at)))
                };
                leaves(&now, "", &title, None, &mut ls);
                for (path, words, v, about) in ls {
                    let old = was
                        .as_ref()
                        .and_then(|w| walk(w, &path))
                        .and_then(|(_, l)| l.as_f64());
                    push(format!("{at}/{path}"), words, v, old, about, &k.key);
                }
            }
        }
        let base = &self.base_physics;
        let blocks = self.physics.blocks();
        let boxes = self.stack.as_ref().map(|(s, _)| &s.boxes);
        for (id, atom) in blocks.iter() {
            let d = atom.decl();
            let redraws = block_redraws(id);
            for q in &d.params {
                let shipped = base
                    .blocks
                    .as_ref()
                    .and_then(|b| b.get(id))
                    .and_then(|a| a.decl().params.iter().find(|x| x.name == q.name))
                    .map(|x| x.default);
                out.push(FigureRow {
                    id: format!("{BLOCK}{id}/{}", q.name),
                    name: q.description.clone(),
                    value: q.default,
                    shipped: shipped.filter(|s| *s != q.default),
                    unit: None,
                    usual: q.range,
                    about: Some(short(&d.explain.curious)).filter(|s| !s.is_empty()),
                    redraws: redraws.clone(),
                    not_yet: crate::block_maker::block_not_yet(id),
                });
            }
            let Some((_, entry)) = base.formulas.get(id).filter(|_| d.params.is_empty()) else {
                continue;
            };
            let mine = blocks
                .workings()
                .iter()
                .find(|w| w.block == id)
                .and_then(|w| boxes?.get(&w.r#box));
            for (letter, m) in entry["models"].as_object().into_iter().flatten() {
                let Some(shipped) = m["value"].as_f64() else {
                    continue;
                };
                let (name, unit) = letter_of(entry, letter);
                let value = mine
                    .and_then(|b| worked_number(b, letter))
                    .unwrap_or(shipped);
                out.push(FigureRow {
                    id: format!("{BLOCK}{id}/{letter}"),
                    name: format!(
                        "{name} ({})",
                        entry["equation"]["name"].as_str().unwrap_or(id)
                    ),
                    value,
                    shipped: Some(shipped).filter(|s| *s != value),
                    unit: unit.filter(|u| u != "1"),
                    usual: None,
                    about: m["source"].as_str().map(short),
                    redraws: redraws.clone(),
                    not_yet: crate::block_maker::block_not_yet(id),
                });
            }
        }
        out.order_by(|a, b| a.id.cmp(&b.id));
        out
    }

    pub(crate) fn figures(
        &mut self,
        args::Figures { find, under, ids }: args::Figures,
    ) -> Result<Response, Response> {
        if self.stack.is_none() {
            return Err(err("no_stack", "load a pack stack first"));
        }
        let all = self.every_figure();
        if find.is_none() && under.is_none() && ids.is_none() {
            let mut groups: BTreeMap<String, FigureGroup> = BTreeMap::new();
            for r in &all {
                let under = match r.id.strip_prefix(BLOCK) {
                    Some(b) => format!(
                        "{BLOCK}{}.",
                        b.split('.').take(2).collect::<Vec<_>>().join(".")
                    ),
                    None => format!("{}/", r.id.split('/').next().unwrap_or_default()),
                };
                groups
                    .entry(under.clone())
                    .or_insert_with(|| FigureGroup {
                        about: match under.strip_prefix(BLOCK) {
                            Some(b) => format!("numbers in the {b} blocks"),
                            None => keys::key(under.trim_end_matches('/'))
                                .map(|k| k.about.clone())
                                .unwrap_or_default(),
                        },
                        not_yet: if under.starts_with(BLOCK) {
                            None
                        } else {
                            r.not_yet.clone()
                        },
                        under,
                        count: 0,
                    })
                    .count += 1;
            }
            return Ok(Response::Figures {
                total: groups.values().map(|g| g.count).sum(),
                rows: vec![],
                groups: groups.into_values().collect(),
            });
        }
        let ids = ids.unwrap_or_default();
        let wanted = |r: &FigureRow| {
            ids.contains(&r.id) || under.as_ref().is_some_and(|u| r.id.starts_with(u.as_str()))
        };
        let mut rows: Vec<FigureRow> = if ids.is_empty() && under.is_none() {
            all
        } else {
            all.into_iter().filter(wanted).collect()
        };
        if let Some(find) = &find {
            // The words asked for, met in the id and name first and the note
            // second; a figure a pack names is what people mean most often.
            let named = names(&self.physics.stack().iter().collect::<Vec<_>>());
            const SMALL: &[&str] = &["the", "and", "for", "from", "with", "how", "are", "is"];
            let split = |t: &str| -> Vec<String> {
                t.to_lowercase()
                    .split(|c: char| !c.is_alphanumeric())
                    .filter(|w| w.len() > 2 && !SMALL.contains(w))
                    .map(|w| {
                        w.strip_suffix("es")
                            .or_else(|| w.strip_suffix('s'))
                            .filter(|w| w.len() > 2)
                            .unwrap_or(w)
                            .to_string()
                    })
                    .collect()
            };
            let ask = split(find);
            // A word is met by one that starts the same way (storm, storms,
            // stormy), so "star" is not found inside "restart".
            let met = |words: &[String], w: &str| words.iter().any(|x| x.starts_with(w));
            let score = |r: &FigureRow| -> u32 {
                let name = split(&r.name);
                let id = split(&r.id);
                let note = split(r.about.as_deref().unwrap_or_default());
                let hits: u32 = ask
                    .iter()
                    .map(|w| match () {
                        () if met(&name, w) => 5,
                        () if met(&id, w) => 4,
                        () => u32::from(met(&note, w)),
                    })
                    .sum();
                if hits > 1 && named.contains_key(&r.id) {
                    hits + 6
                } else {
                    hits
                }
            };
            let mut scored: Vec<(u32, FigureRow)> = rows
                .into_iter()
                .map(|r| (score(&r), r))
                .filter(|(n, _)| *n > 0)
                .collect();
            scored.order_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.id.cmp(&b.1.id)));
            rows = scored.into_iter().map(|(_, r)| r).collect();
        }
        // A family asked for is listed whole; a search gives its best.
        let total = rows.len() as u32;
        if find.is_some() {
            rows.truncate(MOST);
        }
        Ok(Response::Figures {
            total,
            rows,
            groups: vec![],
        })
    }
}
