//! CT2 (chain triggers design, section 5): a user's own physics chain. A
//! change set makes one from a shipped flow or a single block
//! ([`doc_from`]), and attaches it to a start point and a kind of thing
//! ([`attach`]). Whoever reaches that point then runs it ([`Kernel::run_own`])
//! after the kernel's own flows, in id order: it reads any fact of the thing
//! and publishes quantities of its own. It never writes over the kernel's.

use crate::ops::FactWords;
use crate::protocol::{args, DerivedValue, OwnRow, OwnThing, Response, StartFact};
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

fn reads_as(kind: &str) -> &str {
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
    });
    format!(
        "{} starts: {}, for {}{}.",
        d.id,
        starts::point(at).map_or(at.to_string(), |p| lower_first(p.words)),
        match thing {
            "any" => "every star and world".to_string(),
            "world" => "every planet and moon".to_string(),
            t => format!("every {t}"),
        },
        to.when
            .map_or_else(String::new, |w| format!(", if {}", w.words(said))),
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
struct Thing {
    id: String,
    kind: String,
    subject: Subject,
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
        if !flows
            .values()
            .any(|f| f.doc.attach.is_some() && starts::declares(&f.doc, point.id))
        {
            return Ok(Response::OwnChains { rows: vec![] });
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
            rows: self.run_own(point.id, all)?,
        })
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
        Ok(facts
            .iter()
            .filter(|(x, r)| {
                matches!(x.last().kind(), "star" | "body") && r.contains_key("body.mass")
            })
            .map(|(x, r)| {
                let host = host_of(r);
                Thing {
                    id: x.to_string(),
                    kind: kind_of(x, r, host.as_ref()),
                    subject: with_host(r, host.and_then(|h| facts.get(&h))),
                }
            })
            .collect())
    }

    /// Every attached chain at `at`, in id order, for each thing of its
    /// kind: what it publishes, or why it did not start. A chain reads what
    /// the chains before it published for the same thing.
    fn run_own(&self, at: &'static str, mut things: Vec<Thing>) -> Result<Vec<OwnRow>, Response> {
        let (stack, flows) = self.stack.as_ref().expect("a loaded stack");
        let said = FactWords(self.facts());
        let cx = Context {
            atoms: &self.atoms,
            kinds: &stack.kinds,
            units: &stack.units,
        };
        let mut rows = vec![];
        for (id, f) in flows.iter() {
            let Some(a) = &f.doc.attach else { continue };
            if !starts::declares(&f.doc, at) {
                continue;
            }
            for t in things.iter_mut().filter(|t| runs_for(&a.to, &t.kind)) {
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
                };
                match run_one(f, a, &row.inputs, at, &t.subject, &said, &cx) {
                    Err(why) => row.held = Some(why),
                    Ok(values) => {
                        starts::note(id, at, &t.id);
                        let pack = &stack.flows[id].pack;
                        for (k, (q, validity, estimated)) in values {
                            t.subject.facts.insert(k.clone(), Value::Float(q.value));
                            row.values.insert(
                                k.clone(),
                                DerivedValue {
                                    value: q.value,
                                    dim: q.dim.to_string(),
                                    validity,
                                    fictional: stack.is_fictional(&k),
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
        Ok(rows)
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
fn run_one(
    f: &Flow,
    a: &AttachDoc,
    read: &BTreeMap<String, f64>,
    at: &str,
    subject: &Subject,
    said: &FactWords,
    cx: &Context,
) -> Result<OwnValues, String> {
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
    let v = starts::verdict(&f.doc, at, subject, said);
    if v.gives.is_empty() {
        return Err(v
            .held
            .into_values()
            .next()
            .unwrap_or_else(|| "it does not start here".into()));
    }
    let ev = f.eval(cx, &given).map_err(|e| e.to_string())?;
    Ok(f.published_kinds()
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
        .collect())
}
