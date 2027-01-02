//! CT2 (chain triggers design, section 5): a user's own physics chain. A
//! change set makes one from a shipped flow or a single block
//! ([`doc_from`]), and attaches it to a start point and a kind of thing
//! ([`attach`]). Whoever reaches that point then runs it ([`Kernel::run_own`])
//! after the kernel's own flows, in id order: it reads any fact of the thing
//! and publishes quantities of its own. CT3: one that starts when a world's
//! facts are worked out may also set a fact of the world
//! ([`crate::world_chains`]).

use crate::ops::FactWords;
use crate::protocol::{args, DerivedValue, OwnRow, OwnThing, Response, StartFact, StartsForRow};
use crate::{err, Kernel};
use serde::{Deserialize, Serialize};
use sse_core::cbor::Value;
use sse_core::predicate::{Predicate, Said, Subject};
use sse_core::{Address, Quantity, QuantityKind};
use sse_flow::boxes::{self, BoxDoc};
use sse_flow::flow::{AttachDoc, FlowDoc, FlowInputDoc, NodeDoc, PublishDoc, StartDoc, WireDoc};
use sse_flow::{Context, Flow, InputValue, SourceLabel};
use sse_physics::starts;
use sse_record::facts::{FactShape, FactTable};
use std::collections::BTreeMap;
use ts_rs::TS;

/// The kinds of thing a chain may run for.
pub const THINGS: [&str; 5] = ["star", "planet", "moon", "world", "any"];

/// A chain of one's own, made from what the physics already has.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct ChainForm {
    /// `local.<name>`.
    pub id: String,
    /// A flow to copy, or one block to run on its own.
    pub from: String,
}

/// Where a chain starts, as an `attach` item says it.
pub struct AttachTo<'a> {
    pub starts: Option<&'a str>,
    pub to: Option<&'a str>,
    pub reads: &'a BTreeMap<String, String>,
    pub when: Option<&'a Predicate>,
    pub sets: &'a BTreeMap<String, String>,
}

/// The chain document of `form`, publishing quantities of its own named
/// after it (`local.warmth.temperature`).
pub fn doc_from(
    form: &ChainForm,
    flow: Option<&FlowDoc>,
    cx: &Context,
    boxes: &BTreeMap<String, BoxDoc>,
) -> Result<FlowDoc, String> {
    let own = |tail: &str| format!("{}.{tail}", form.id);
    if let Some(f) = flow {
        let mut d = f.clone();
        d.id = form.id.clone();
        d.version = "0.1.0".into();
        d.hook = form.id.clone();
        d.tests.clear();
        d.starts.clear();
        d.attach = None;
        for p in &mut d.publishes {
            p.kind = own(p.kind.rsplit('.').next().unwrap_or(&p.kind));
        }
        return Ok(d);
    }
    let made = boxes.get(&form.from);
    let decl = match made {
        Some(b) => boxes::box_decl(b, cx, boxes).map_err(|es| {
            es.iter()
                .map(|e| e.to_string())
                .collect::<Vec<_>>()
                .join("; ")
        })?,
        None => cx
            .atoms
            .get(&form.from)
            .map(|a| a.decl().clone())
            .ok_or_else(|| format!("there is no flow or block {} to make it from", form.from))?,
    };
    let node = NodeDoc {
        id: "law".into(),
        atom: made.is_none().then(|| form.from.clone()),
        solve: None,
        params: BTreeMap::new(),
        config: None,
        r#box: made.map(|b| format!("{}@^{}", b.id, b.version.split('.').next().unwrap_or("1"))),
    };
    Ok(FlowDoc {
        format: "sse.flow/1".into(),
        id: form.id.clone(),
        version: "0.1.0".into(),
        hook: form.id.clone(),
        inputs: decl
            .inputs
            .iter()
            .map(|p| FlowInputDoc {
                name: p.name.clone(),
                kind: p.kind.clone(),
                shape: p.shape.clone(),
            })
            .collect(),
        nodes: vec![node],
        wires: decl
            .inputs
            .iter()
            .map(|p| WireDoc {
                from: format!("in.{}", p.name),
                to: format!("law.{}", p.name),
            })
            .collect(),
        publishes: decl
            .outputs
            .iter()
            .map(|p| PublishDoc {
                kind: own(&p.name),
                from: format!("law.{}", p.name),
            })
            .collect(),
        tests: vec![],
        starts: vec![],
        attach: None,
    })
}

/// The quantity kinds of a chain's own that nothing defines yet, each with
/// the dimension of the port it comes from.
pub fn new_kinds(d: &FlowDoc, cx: &Context, boxes: &BTreeMap<String, BoxDoc>) -> Vec<QuantityKind> {
    d.publishes
        .iter()
        .filter(|p| p.kind.starts_with("local.") && !cx.kinds.contains_key(&p.kind))
        .filter_map(|p| {
            let (node, port) = p.from.split_once('.')?;
            let n = d.nodes.iter().find(|n| n.id == node)?;
            let out = match (&n.atom, &n.solve, &n.r#box) {
                (Some(a), ..) => cx.atoms.get(a)?.decl().outputs.clone(),
                (_, Some(s), _) => cx.atoms.get(&s.atom)?.decl().inputs.clone(),
                (_, _, Some(b)) => {
                    boxes::box_decl(boxes.get(b.split('@').next()?)?, cx, boxes)
                        .ok()?
                        .outputs
                }
                _ => return None,
            };
            let from = out.into_iter().find(|o| {
                o.name == port || n.solve.as_ref().is_some_and(|s| s.unknown == o.name)
            })?;
            let says = cx
                .kinds
                .get(&from.kind)
                .map_or_else(|| port.replace('_', " "), |k| k.description.clone());
            Some(QuantityKind {
                id: p.kind.clone(),
                dim: from.dim,
                range: None,
                description: format!("{says}, from {}", d.id),
            })
        })
        .collect()
}

fn bare(fact: &str) -> &str {
    fact.strip_prefix("parent.").unwrap_or(fact)
}

/// The fact each number input of an attached chain reads.
fn read_by<'a>(a: &'a AttachDoc, input: &'a FlowInputDoc) -> &'a str {
    a.reads
        .get(&input.name)
        .map_or_else(|| reads_as(&input.kind), String::as_str)
}

/// Kinds a flow asks for that a thing's facts hold under another name, or
/// that are the fact of what it circles: what such an input reads unless the
/// chain says otherwise.
pub const READS_AS: &[(&str, &str)] = &[
    (
        "model.moment_of_inertia_factor",
        "body.moment_of_inertia_factor",
    ),
    ("orbit.host_mass", "parent.body.mass"),
    ("planet.bond_albedo", "body.albedo"),
    ("star.age", "system.age"),
    ("star.luminosity", "parent.star.luminosity"),
    ("star.mass", "body.mass"),
];

pub(crate) fn reads_as(kind: &str) -> &str {
    READS_AS
        .iter()
        .find(|(k, _)| *k == kind)
        .map_or(kind, |(_, fact)| fact)
}

/// Attach a chain to a start point and a kind of thing, and say so in
/// words. Whether it can start there is [`check`]'s to say.
pub fn attach(d: &mut FlowDoc, to: &AttachTo, said: &dyn Said) -> String {
    let at = to.starts.unwrap_or(starts::PAGE_BUILT);
    let thing = to.to.unwrap_or("any");
    d.starts = vec![StartDoc {
        at: at.into(),
        when: to.when.cloned(),
        gives: vec![],
    }];
    d.attach = Some(AttachDoc {
        to: thing.into(),
        reads: to.reads.clone(),
        sets: to
            .sets
            .iter()
            .map(|(k, fact)| {
                let own = format!("{}.{k}", d.id);
                let kind = if d.publishes.iter().any(|p| p.kind == own) {
                    own
                } else {
                    k.clone()
                };
                (kind, fact.clone())
            })
            .collect(),
    });
    let sets: Vec<String> = to.sets.values().map(|f| said.name(f)).collect();
    format!(
        "{} starts: {}, for {}{}{}.",
        d.id,
        starts::point(at).map_or(at.to_string(), |p| lower_first(p.words)),
        match thing {
            "any" => "every star and world".to_string(),
            "world" => "every planet and moon".to_string(),
            t => format!("every {t}"),
        },
        to.when
            .map_or_else(String::new, |w| format!(", if {}", w.words(said))),
        if sets.is_empty() {
            String::new()
        } else {
            format!("; it sets {}", sets.join(" and "))
        },
    )
}

/// Every reason an attached chain could never start where it says, or
/// would write what is the kernel's. A flow that is not attached has none.
pub fn check(
    d: &FlowDoc,
    facts: &FactTable,
    kinds: &BTreeMap<String, QuantityKind>,
) -> Vec<String> {
    let Some(a) = &d.attach else {
        return vec![];
    };
    let mut bad = vec![];
    if d.starts.is_empty() {
        bad.push("it is attached to a kind of thing and says no start point".into());
    }
    for s in &d.starts {
        match starts::point(&s.at) {
            Some(p) if !p.own => bad.push(format!(
                "a chain of your own cannot start at {}: nothing in the app reaches it there",
                s.at
            )),
            // An unknown point is said by the check every flow gets.
            _ => {}
        }
    }
    if !THINGS.contains(&a.to.as_str()) {
        bad.push(format!(
            "{:?} is no kind of thing a chain runs for; they are {}",
            a.to,
            THINGS.join(", ")
        ));
    }
    for p in &d.publishes {
        if !p.kind.starts_with(&format!("{}.", d.id)) {
            bad.push(format!(
                "it publishes {}, which is not its own; a chain of your own publishes {}.<name>",
                p.kind, d.id
            ));
        }
    }
    for name in a.reads.keys() {
        if !d.inputs.iter().any(|i| i.name == *name) {
            bad.push(format!("it has no input {name} to read a fact into"));
        }
    }
    if !a.sets.is_empty() && d.starts.iter().any(|s| s.at != starts::WORLD_RESOLVED) {
        bad.push(format!(
            "it sets a fact of the thing, which a chain can do only from {}",
            starts::WORLD_RESOLVED
        ));
    }
    let mut set: BTreeMap<&str, &str> = BTreeMap::new();
    for (kind, fact) in &a.sets {
        if let Some(other) = set.insert(fact, kind) {
            bad.push(format!("it sets {fact} twice, from {other} and {kind}"));
        }
        if !d.publishes.iter().any(|p| p.kind == *kind) {
            bad.push(format!(
                "it sets {fact} from {kind}, which it does not publish"
            ));
            continue;
        }
        let dim = match settable(fact, facts) {
            Ok(dim) => dim,
            Err(why) => {
                bad.push(why);
                continue;
            }
        };
        if let Some(gives) = kinds.get(kind).map(|k| k.dim).filter(|g| *g != dim) {
            bad.push(format!(
                "it sets {fact}, which is [{dim}], from {kind}, which is [{gives}]"
            ));
        }
    }
    for i in &d.inputs {
        if !i.is_number() {
            bad.push(format!(
                "its input {} is a whole {}, which no start point gives a chain of your own",
                i.name, i.kind
            ));
            continue;
        }
        let from = read_by(a, i);
        let name = bare(from);
        // Another chain's quantity is read by its kind.
        let has = match (facts.get(name), kinds.get(name)) {
            (Some(k), _) if k.shape == FactShape::Number => k
                .unit
                .as_deref()
                .and_then(|u| sse_core::quantity::parse_unit(u).ok())
                .map(|(_, dim)| dim),
            (None, Some(k)) if name.starts_with("local.") => Some(k.dim),
            _ => {
                bad.push(format!(
                    "its input {} reads {from}, which is no number a world has; say which fact feeds it",
                    i.name
                ));
                continue;
            }
        };
        if let (Some(has), Some(wants)) = (has, kinds.get(&i.kind).map(|k| k.dim)) {
            if has != wants {
                bad.push(format!(
                    "its input {} takes [{wants}], and {from} is [{has}]",
                    i.name
                ));
            }
        }
    }
    bad
}

/// The dimension of a fact a chain may set, or why it may not.
fn settable(fact: &str, facts: &FactTable) -> Result<sse_core::quantity::Dimension, String> {
    if fact.starts_with("parent.") {
        return Err(format!(
            "it sets {fact}, a fact of what the thing circles; a chain sets facts of the thing it runs for"
        ));
    }
    if fact.starts_with("system.") {
        return Err(format!(
            "it sets {fact}, which is the whole system's and not one thing's"
        ));
    }
    facts
        .get(fact)
        .filter(|k| k.shape == FactShape::Number)
        .and_then(|k| k.unit.as_deref())
        .and_then(|u| sse_core::quantity::parse_unit(u).ok())
        .map(|(_, dim)| dim)
        .ok_or_else(|| format!("it sets {fact}, which is no number a world has"))
}

/// CT3: every fact two chains would set for one thing, naming both. One
/// writer for each thing and fact, so which value stands is never a race.
pub fn two_writers<'a>(docs: impl IntoIterator<Item = &'a FlowDoc>) -> Vec<String> {
    let mut out = vec![];
    let mut seen: Vec<(&str, &str, &str)> = vec![];
    for d in docs {
        let Some(a) = &d.attach else { continue };
        for fact in a.sets.values() {
            for (other, to, f) in &seen {
                let both = THINGS[..4]
                    .iter()
                    .any(|k| runs_for(to, k) && runs_for(&a.to, k));
                if f == fact && both {
                    out.push(format!(
                        "{other} and {} both set {fact} for the same thing; only one chain may set it",
                        d.id
                    ));
                }
            }
        }
        seen.extend(
            a.sets
                .values()
                .map(|f| (d.id.as_str(), a.to.as_str(), f.as_str())),
        );
    }
    out
}

/// Why the kernel's own flow `d` may not start at `at` (CT3b); `None`: it
/// may. `shipped` are its starts as it ships. A start point asks for certain
/// quantities and gives certain facts, so a flow goes back to where it ships
/// starting, or to where a world's facts are worked out, where whatever it
/// gives is shown beside them.
pub fn may_start(d: &FlowDoc, shipped: &[StartDoc], at: &str, facts: &FactTable) -> Option<String> {
    if shipped.iter().any(|s| s.at == at) {
        return None;
    }
    let Some(point) = starts::point(at) else {
        return Some(format!("{at:?} is no start point"));
    };
    if at != starts::WORLD_RESOLVED {
        return Some(format!(
            "nothing asks for what it gives {}",
            lower_first(point.words)
        ));
    }
    let missing: Vec<&str> = d
        .inputs
        .iter()
        .filter(|i| {
            !i.is_number()
                || facts
                    .get(bare(reads_as(&i.kind)))
                    .is_none_or(|k| k.shape != FactShape::Number)
        })
        .map(|i| i.name.as_str())
        .collect();
    (!missing.is_empty()).then(|| {
        format!(
            "a world's facts do not hold its {}",
            missing.join(", ").replace('_', " ")
        )
    })
}

/// Give the kernel's own flow other starts (CT3b), and say so in words, or
/// say why not.
pub fn restart(
    d: &mut FlowDoc,
    shipped: &[StartDoc],
    to: Vec<StartDoc>,
    facts: &FactTable,
    said: &dyn Said,
) -> Result<String, String> {
    if d.attach.is_some() {
        return Err(format!(
            "{} is a chain of your own; attach it again to change what starts it",
            d.id
        ));
    }
    for s in &to {
        if let Some(why) = may_start(d, shipped, &s.at, facts) {
            return Err(format!("{} cannot start at {}: {why}", d.id, s.at));
        }
    }
    let say = |of: &[StartDoc]| starts_words(of, said);
    let line = format!(
        "{} starts: {}. As shipped: {}.",
        d.id,
        say(&to),
        say(shipped)
    );
    // A flow that says nothing of its starts keeps those it ships with, so
    // "none" is said.
    d.starts = if to.is_empty() {
        vec![StartDoc::at(starts::ASKED)]
    } else {
        to
    };
    Ok(line)
}

/// A flow's starts in words.
pub fn starts_words(of: &[StartDoc], said: &dyn Said) -> String {
    if of.iter().all(|s| s.at == starts::ASKED) {
        return "only when asked".into();
    }
    of.iter()
        .map(|s| {
            let at = starts::point(&s.at).map_or(s.at.clone(), |p| lower_first(p.words));
            match &s.when {
                Some(w) => format!("{at}, if {}", w.words(said)),
                None => at,
            }
        })
        .collect::<Vec<_>>()
        .join("; ")
}

fn lower_first(s: &str) -> String {
    let mut c = s.chars();
    c.next()
        .map_or_else(String::new, |f| f.to_lowercase().chain(c).collect())
}

/// Whether a chain for `to` runs for a thing of `kind`.
fn runs_for(to: &str, kind: &str) -> bool {
    match to {
        "any" => THINGS[..4].contains(&kind),
        "world" => kind == "planet" || kind == "moon" || kind == "world",
        t => t == kind,
    }
}

/// What a thing circles, by its facts.
fn host_of(facts: &BTreeMap<String, Value>) -> Option<Address> {
    ["orbit.host", "parent"]
        .iter()
        .find_map(|k| match facts.get(*k) {
            Some(Value::Text(h)) => h.parse().ok(),
            _ => None,
        })
}

/// A thing's kind from its facts, as the system's page tells it: its own
/// `body.kind`, else a star by its address, else a moon or a planet by
/// what it circles.
fn kind_of(a: &Address, facts: &BTreeMap<String, Value>, host: Option<&Address>) -> String {
    match facts.get("body.kind") {
        Some(Value::Text(k)) => k.clone(),
        _ if a.last().kind() == "star" => "star".into(),
        _ if host.is_some_and(|h| h.last().kind() == "body") => "moon".into(),
        _ => "planet".into(),
    }
}

fn value_of(f: &StartFact, units: &sse_core::Units) -> Result<Value, Response> {
    Ok(match f {
        StartFact::Number(s) => Value::Float(match &s.unit {
            Some(u) => {
                units
                    .q(s.value, u)
                    .map_err(|e| err("bad_unit", e.to_string()))?
                    .value
            }
            None => s.value,
        }),
        StartFact::Flag(b) => Value::Bool(*b),
        StartFact::Text(t) => Value::Text(t.clone()),
    })
}

/// One thing a chain may run for: its facts, with its host's as `parent.*`.
pub(crate) struct Thing {
    pub id: String,
    kind: String,
    /// What it circles.
    pub host: Option<Address>,
    pub subject: Subject,
    /// The facts of what its address is under: what a tag rule calls its
    /// parent, as everywhere else tags are worked out.
    pub under: BTreeMap<String, Value>,
}

const METALS: &str = "star.metallicity_z";

/// The stars and worlds among a system's facts.
pub(crate) fn things_in(facts: &crate::adopt::Facts) -> Vec<Thing> {
    facts
        .iter()
        .filter(|(x, r)| matches!(x.last().kind(), "star" | "body") && r.contains_key("body.mass"))
        .map(|(x, r)| {
            let host = host_of(r);
            let kind = kind_of(x, r, host.as_ref());
            let mut subject = Subject {
                address: Some(x.clone()),
                ..with_host(r, host.as_ref().and_then(|h| facts.get(h)))
            };
            // Its age and its metals are its system's, as its light reads them.
            if kind == "star" {
                let of = |k: &str| x.parent().and_then(|p| facts.get(&p)?.get(k).cloned());
                let own = &mut subject.facts;
                if let Some(age) = of("system.age") {
                    own.entry("system.age".into()).or_insert(age);
                }
                let z = of(METALS).unwrap_or(Value::Float(crate::adopt::DEFAULT_Z));
                own.entry(METALS.into()).or_insert(z);
            }
            Thing {
                id: x.to_string(),
                kind,
                host,
                subject,
                under: x
                    .parent()
                    .and_then(|p| facts.get(&p).cloned())
                    .unwrap_or_default(),
            }
        })
        .collect()
}

/// What running the campaign's own chains needs beside the things.
pub(crate) struct Bench<'a> {
    pub flows: Vec<&'a Flow>,
    pub packs: &'a BTreeMap<String, String>,
    pub cx: Context<'a>,
    pub said: &'a FactWords,
    pub fictional: &'a std::collections::BTreeSet<String>,
}

impl Kernel {
    /// CT2: run the campaign's own chains that start at `start`.
    pub(crate) fn own_chains(
        &mut self,
        args::OwnChains {
            start,
            system,
            things,
            thing,
            at_s,
        }: args::OwnChains,
    ) -> Result<Response, Response> {
        let point = starts::point(&start).filter(|p| p.own).ok_or_else(|| {
            err(
                "unknown_start",
                format!("no chain of your own starts at {start:?}; see flow_starts"),
            )
        })?;
        let (_, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        // Nothing attached here: no system is read for it.
        if !flows.values().any(|f| runs_here(&f.doc, point.id)) {
            return Ok(Response::OwnChains { rows: vec![] });
        }
        // CT3: a system's chains at this point were run where its facts were
        // worked out, as often as their own writes asked for.
        if let (Some(s), None, starts::WORLD_RESOLVED) = (&system, &things, point.id) {
            let a: Address = s.parse().map_err(|e| err("bad_address", format!("{e}")))?;
            let mut rows = self.on_system_line(s, None, |ch, seed, run| {
                crate::world_chains::rows(ch, seed, &a, at_s, run)
            })?;
            if let Some(t) = &thing {
                rows.retain(|r| r.thing == *t);
            }
            return Ok(Response::OwnChains { rows });
        }
        let mut all = match (&system, things) {
            (Some(s), None) => self.things_of(s, at_s)?,
            (None, Some(ts)) => self.things_given(&ts)?,
            _ => {
                return Err(err(
                    "bad_request",
                    "say which system, or give the things and their facts",
                ))
            }
        };
        if let Some(t) = &thing {
            all.retain(|x| x.id == *t);
        }
        Ok(Response::OwnChains {
            rows: self.run_own(point.id, all),
        })
    }

    /// CT3b: which things a chain would start for with other starts.
    pub(crate) fn starts_preview(
        &mut self,
        args::StartsPreview {
            flow,
            starts: to_try,
            to,
            sets,
            system,
            things,
            at_s,
        }: args::StartsPreview,
    ) -> Result<Response, Response> {
        if self.stack.is_none() {
            return Err(err("no_stack", "load a pack stack first"));
        }
        let to_try = to_try
            .into_iter()
            .map(serde_json::from_value::<StartDoc>)
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| err("bad_request", format!("the start does not read: {e}")))?;
        if let Some(t) = to.as_deref().filter(|t| !THINGS.contains(t)) {
            return Err(err(
                "bad_request",
                format!("{t:?} is no kind of thing a chain runs for"),
            ));
        }
        let mut all = match (&system, things) {
            (Some(s), None) => self.things_of(s, at_s)?,
            (None, Some(ts)) => self.things_given(&ts)?,
            _ => {
                return Err(err(
                    "bad_request",
                    "say which system, or give the things and their facts",
                ))
            }
        };
        let (_, flows) = self.stack.as_ref().expect("checked");
        let table = self.facts();
        let said = FactWords(table.clone());
        let have = flows.get(&flow).map(|f| &f.doc);
        let labels = |of: &[StartDoc]| {
            of.iter()
                .any(|s| s.when.as_ref().is_some_and(Predicate::reads_tags))
        };
        if labels(&to_try) || have.is_some_and(|d| labels(&d.starts)) {
            crate::world_chains::label_with(
                self.physics.stack(),
                self.universe.as_ref().map(|u| &u.seed),
                &mut all,
            );
        }
        let own = have.and_then(|d| d.attach.as_ref()).map(|a| a.to.as_str());
        let kind_then = to.as_deref().or(own).unwrap_or("any");
        let mut rows = vec![];
        for t in &mut all {
            if !runs_for(kind_then, &t.kind) && !runs_for(own.unwrap_or(kind_then), &t.kind) {
                continue;
            }
            // A shipped flow's conditions may read its own inputs by kind.
            let mut lacks = None;
            for i in have.iter().flat_map(|d| &d.inputs) {
                let from = reads_as(&i.kind);
                match t.subject.get(from).cloned() {
                    Some(v) => {
                        t.subject.facts.entry(i.kind.clone()).or_insert(v);
                    }
                    None if own.is_none() => {
                        lacks.get_or_insert_with(|| {
                            format!("{} is not known here", said.name(from))
                        });
                    }
                    None => {}
                }
            }
            let ask = |of: &[StartDoc]| -> Result<(), String> {
                let mut why = None;
                for s in of {
                    // Whoever runs a shipped flow at this start asked its
                    // condition of more than the facts: ask that again.
                    let asked = starts::last_asked(&self.physics, &flow, &s.at, &t.id);
                    if let (None, Some(l)) = (&asked, &lacks) {
                        why.get_or_insert_with(|| l.clone());
                        continue;
                    }
                    let mut subject = t.subject.clone();
                    for (k, v) in asked.into_iter().flat_map(|a| a.facts) {
                        subject.facts.insert(k, v);
                    }
                    let unmet = s
                        .when
                        .as_ref()
                        .map_or_else(Vec::new, |w| w.unmet(&subject, &said));
                    if unmet.is_empty() {
                        return Ok(());
                    }
                    why.get_or_insert_with(|| unmet.join(" and "));
                }
                Err(why.unwrap_or_else(|| "it starts nowhere".into()))
            };
            let now = have
                .is_some_and(|d| runs_for(own.unwrap_or("any"), &t.kind) && ask(&d.starts).is_ok());
            let then = if runs_for(kind_then, &t.kind) {
                ask(&to_try)
            } else {
                Err("it is not of that kind".into())
            };
            rows.push(StartsForRow {
                thing: t.id.clone(),
                now,
                then: then.is_ok(),
                held: then.err(),
            });
        }
        let n = |f: &dyn Fn(&StartsForRow) -> bool| rows.iter().filter(|r| f(r)).count();
        let (runs, starts, stops) = (
            n(&|r| r.then),
            n(&|r| r.then && !r.now),
            n(&|r| r.now && !r.then),
        );
        let mut says = if have.is_none() {
            format!("Starts for {runs} of {} here", rows.len())
        } else if starts + stops == 0 {
            format!("Starts for the same {runs} of {} here", rows.len())
        } else {
            let moved: Vec<String> = [("stops for", stops), ("starts for", starts)]
                .iter()
                .filter(|(_, n)| *n > 0)
                .map(|(w, n)| format!("{w} {n}"))
                .collect();
            let moved = moved.join(", ");
            format!(
                "{}{}; then runs for {runs} of {} here",
                moved[..1].to_uppercase(),
                &moved[1..],
                rows.len()
            )
        };
        if !sets.is_empty() && runs > 0 {
            let names: Vec<String> = sets.iter().map(|f| said.name(f)).collect();
            let names = names.join(" and ");
            says += &if system.is_some() {
                format!("; sets {names} on {runs}")
            } else {
                // A page's own things: their facts are not the kernel's to set.
                format!("; {names} is set only in a system of the universe, not in this sample")
            };
        }
        says.push('.');
        Ok(Response::StartsPreviewed { says, rows })
    }

    fn things_given(&self, ts: &[OwnThing]) -> Result<Vec<Thing>, Response> {
        let units = &self.stack.as_ref().expect("a loaded stack").0.units;
        let mut facts: BTreeMap<&str, BTreeMap<String, Value>> = BTreeMap::new();
        for t in ts {
            let mut row = BTreeMap::new();
            for (k, v) in &t.facts {
                row.insert(k.clone(), value_of(v, units)?);
            }
            facts.insert(&t.thing, row);
        }
        Ok(ts
            .iter()
            .map(|t| Thing {
                id: t.thing.clone(),
                kind: t.kind.clone(),
                host: None,
                under: t
                    .parent
                    .as_deref()
                    .and_then(|p| facts.get(p).cloned())
                    .unwrap_or_default(),
                subject: with_host(
                    &facts[t.thing.as_str()],
                    t.parent.as_deref().and_then(|p| facts.get(p)),
                ),
            })
            .collect())
    }

    /// The stars and worlds of a system as the kernel works them out.
    fn things_of(&mut self, system: &str, at_s: Option<i64>) -> Result<Vec<Thing>, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let facts = self.on_system_line(system, None, |ch, seed, run| {
            crate::adopt::facts_worked_out(ch, seed, &a, at_s, run)
        })?;
        Ok(things_in(&facts))
    }

    /// What the kernel knows of one star or world, for the quantity kinds
    /// asked for ([`crate::given_as`]): what the world's own climate was read
    /// with, else the fact an attached chain reads it by, each with where it
    /// came from.
    pub(crate) fn known_of(
        &mut self,
        system: &str,
        thing: &str,
        at_s: Option<i64>,
        kinds: std::collections::BTreeSet<String>,
    ) -> Result<crate::WorldGiven, Response> {
        let bad = |e: String| err("bad_address", e);
        let a: Address = system.parse().map_err(|e| bad(format!("{e}")))?;
        let of: Address = thing.parse().map_err(|e| bad(format!("{e}")))?;
        let read = self.on_system_line(system, None, |ch, seed, run| {
            crate::adopt::world_as_read(ch, seed, &a, &of, at_s, run)
        })?;
        let t = things_in(&read.facts)
            .into_iter()
            .find(|t| t.id == thing)
            .ok_or_else(|| {
                err(
                    "bad_request",
                    format!("{thing} is not a star or world of {system}"),
                )
            })?;
        let unknown = || {
            (
                sse_flow::Val::Text("not known".into()),
                SourceLabel::Assumed,
            )
        };
        Ok(kinds
            .into_iter()
            .map(|k| {
                if k == sse_light::blocks::MAKEUP_KIND {
                    let v = crate::star_light::makeup_given(&t.subject.facts);
                    return (k, (v, SourceLabel::Resolved));
                }
                let fact = reads_as(&k);
                let own = t.subject.num(fact).map(|v| {
                    let whose = match fact.strip_prefix("parent.") {
                        Some(_) => t.host.as_ref(),
                        None => Some(&of),
                    };
                    let source = whose.map_or(SourceLabel::Derived, |w| read.source(w, bare(fact)));
                    (v, source)
                });
                let v = read
                    .lit(&k)
                    .or(own)
                    .map_or_else(unknown, |(v, s)| (sse_flow::Val::Number(v), s));
                (k, v)
            })
            .collect())
    }

    fn run_own(&self, at: &'static str, mut things: Vec<Thing>) -> Vec<OwnRow> {
        let (stack, flows) = self.stack.as_ref().expect("a loaded stack");
        let packs = stack
            .flows
            .iter()
            .map(|(id, f)| (id.clone(), f.pack.clone()))
            .collect();
        let rows = run_over(
            &Bench {
                flows: flows.values().filter(|f| runs_here(&f.doc, at)).collect(),
                packs: &packs,
                cx: Context {
                    atoms: &self.atoms,
                    kinds: &stack.kinds,
                    units: &stack.units,
                },
                said: &FactWords(self.facts()),
                fictional: &stack.fictional_kinds,
            },
            at,
            &mut things,
            &mut |_, _| Before::Asks,
        );
        note_tags(flows.values().filter(|f| runs_here(&f.doc, at)), at, &rows);
        rows
    }
}

/// How a chain meets one thing, where the caller knows more than the facts.
pub(crate) enum Before {
    /// Its own condition decides.
    Asks,
    /// It has started for this thing already, so it runs.
    Started,
    /// It does not run for this thing, for this reason.
    Held(String),
}

/// Whether [`run_over`] runs `d` at `at`: a chain attached there, or a
/// shipped flow a GM starts where a world's facts are worked out, unless the
/// kernel's own work runs it there already (CT4b).
pub(crate) fn runs_here(d: &FlowDoc, at: &str) -> bool {
    starts::declares(d, at)
        && (d.attach.is_some() || at == starts::WORLD_RESOLVED && !starts::drives_worlds(d))
}

/// Every chain of the bench, in the order given, for each thing of its
/// kind: what it publishes, or why it did not start. A chain reads what the
/// chains before it published for the same thing.
pub(crate) fn run_over(
    b: &Bench,
    at: &'static str,
    things: &mut [Thing],
    before: &mut dyn FnMut(&Flow, &mut Thing) -> Before,
) -> Vec<OwnRow> {
    let mut rows = vec![];
    // CT3b: a shipped flow a GM starts here runs for everything, and its
    // inputs read their own facts.
    let any = AttachDoc {
        to: "any".into(),
        reads: BTreeMap::new(),
        sets: BTreeMap::new(),
    };
    for f in &b.flows {
        let a = f.doc.attach.as_ref().unwrap_or(&any);
        let id = &f.doc.id;
        for t in things.iter_mut().filter(|t| runs_for(&a.to, &t.kind)) {
            let kept = t.subject.facts.clone();
            let how = before(f, t);
            let mut row = OwnRow {
                flow: id.clone(),
                thing: t.id.clone(),
                inputs: f
                    .doc
                    .inputs
                    .iter()
                    .filter_map(|i| Some((i.name.clone(), t.subject.num(read_by(a, i))?)))
                    .collect(),
                values: BTreeMap::new(),
                held: None,
                sets: BTreeMap::new(),
                tags: BTreeMap::new(),
                said: vec![],
            };
            let ran = match how {
                Before::Held(why) => Err(why),
                how => run_one(
                    f,
                    a,
                    &row.inputs,
                    at,
                    matches!(how, Before::Asks).then_some(&t.subject),
                    b.said,
                    &b.cx,
                ),
            };
            t.subject.facts = kept;
            match ran {
                Err(why) => row.held = Some(why),
                Ok((values, said)) => {
                    starts::note(id, at, &t.id);
                    for s in &said {
                        // A chain after it sees the tag, as it sees a value.
                        if s.off {
                            t.subject.tags.remove(&s.tag);
                        } else {
                            t.subject.tags.insert(s.tag.clone());
                        }
                        row.tags.insert(s.tag.clone(), !s.off);
                    }
                    row.said = said;
                    let pack = &b.packs[id];
                    for (k, (q, validity, estimated)) in values {
                        t.subject.facts.insert(k.clone(), Value::Float(q.value));
                        row.values.insert(
                            k.clone(),
                            DerivedValue {
                                value: q.value,
                                dim: q.dim.to_string(),
                                validity,
                                fictional: b.fictional.contains(&k),
                                publisher: format!("{pack}/{id}@{}", f.doc.version),
                                estimated,
                            },
                        );
                    }
                }
            }
            rows.push(row);
        }
    }
    rows
}

/// Note what the chains' tag blocks say, once it is settled: a chain that
/// did not start for a thing says nothing of it any more.
pub(crate) fn note_tags<'a>(
    flows: impl IntoIterator<Item = &'a Flow>,
    at: &'static str,
    rows: &[OwnRow],
) {
    for f in flows.into_iter().filter(|f| f.tags_any()) {
        for r in rows.iter().filter(|r| r.flow == f.doc.id) {
            starts::note_tags(f, at, &r.thing, r.said.clone());
        }
    }
}

/// A thing's facts, with its host's beside them as `parent.*`.
fn with_host(own: &BTreeMap<String, Value>, host: Option<&BTreeMap<String, Value>>) -> Subject {
    Subject {
        facts: own.clone(),
        parent: host.cloned().unwrap_or_default(),
        ..Default::default()
    }
}

type OwnValues = BTreeMap<String, (Quantity, String, Option<Vec<String>>)>;

/// One chain for one thing: its values, or why it did not start, in words.
/// `asks` is the thing its condition is asked of; none: it has started.
fn run_one(
    f: &Flow,
    a: &AttachDoc,
    read: &BTreeMap<String, f64>,
    at: &str,
    asks: Option<&Subject>,
    said: &FactWords,
    cx: &Context,
) -> Result<(OwnValues, Vec<sse_flow::tags::TagSaid>), String> {
    let mut given = BTreeMap::new();
    for i in &f.doc.inputs {
        let v = *read
            .get(&i.name)
            .ok_or_else(|| format!("{} is not known here", said.name(read_by(a, i))))?;
        given.insert(
            i.name.clone(),
            InputValue {
                q: Quantity::si(v, cx.kinds[&i.kind].dim),
                source: SourceLabel::Resolved,
            },
        );
    }
    if let Some(subject) = asks {
        let v = starts::verdict(&f.doc, at, subject, said);
        if v.gives.is_empty() {
            return Err(v
                .held
                .into_values()
                .next()
                .unwrap_or_else(|| "it does not start here".into()));
        }
    }
    let ev = f.eval(cx, &given).map_err(|e| e.to_string())?;
    let values = f
        .published_kinds()
        .filter_map(|k| {
            let q = ev.published(k)?;
            let validity = serde_json::to_value(ev.validity_of(k)?)
                .ok()?
                .as_str()?
                .to_string();
            Some((
                k.to_string(),
                (q, validity, crate::estimated_laws(&ev.upstream_atoms(k))),
            ))
        })
        .collect();
    Ok((values, ev.tags()))
}
