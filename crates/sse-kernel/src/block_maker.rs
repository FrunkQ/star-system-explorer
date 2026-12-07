//! The block creator and the physics creator (drive API design 4.7; new
//! physics demo gaps 6 and 7): two commands in the op table that draft
//! physics and check it, answering in words, and change nothing.
//!
//! - `check_block`: one Equation from a form, every letter with the line it
//!   comes in on, made into an `sse.box/1` box ([`box_from_form`]) and
//!   checked against the stack in force as a load would check it. A box
//!   written by hand (or by Orac) is checked the same way.
//! - `edit_flow`: add, remove and rewire the nodes of a flow, publish a kind
//!   from it, set a node's value ([`apply`]); the edited flow is compiled
//!   with the stack's boxes and any drafted ones, and, given inputs, run
//!   beside the flow in force so each published value shows before and
//!   after.
//!
//! What comes back is a document (a box, a flow), never a change to the
//! stack. It goes into a change request on the campaign's physics pack, and
//! the GM accepts it once through the logged adopt step, which loads the
//! stack again and checks everything. So a person at the flow editor, a
//! script and Orac all draft physics through the same two rows, under the
//! same permission check, with no code of their own.

use crate::protocol::{args, InputSpec, Response};
use crate::{err, Kernel};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as J};
use sse_flow::boxes::{self, BoxDoc, BoxSource};
use sse_flow::flow::{FlowDoc, NodeDoc, ParamValue, PublishDoc, WireDoc};
use sse_flow::{Context, Flow, Port};
use std::collections::{BTreeMap, BTreeSet};
use ts_rs::TS;

/// The pack drafted physics is saved on unless the caller names another.
pub const CAMPAIGN_PACK: &str = "campaign.physics";

/// One problem, readable on its own: where it is and what is wrong.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct Problem {
    /// The node, port, letter or field it is about (`formula.T`, `id`).
    pub at: String,
    pub says: String,
}

fn problem(at: impl Into<String>, says: impl Into<String>) -> Problem {
    Problem {
        at: at.into(),
        says: says.into(),
    }
}

// ------------------------------------------------------------ the form

/// One Equation as a person (or Orac) fills it in: what it is called, its
/// formula, and every letter with where its line comes from.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct BlockForm {
    /// The box id, namespaced (`campaign.swan-shift`); `sse.` is reserved.
    pub id: String,
    /// Semver; `1.0.0` when left out.
    #[serde(default)]
    #[ts(optional)]
    pub version: Option<String>,
    /// What happens in the world, in ordinary words ("Speed needed to escape").
    pub name: String,
    /// `out = expression`, one line per output (equation block design 3).
    pub formula: String,
    /// Every letter the formula reads.
    pub letters: BTreeMap<String, Letter>,
    /// Every letter the formula writes.
    pub outputs: BTreeMap<String, BlockOutput>,
    /// Where the relation comes from: text, a DOI or address, and where in it.
    #[serde(default)]
    #[ts(optional)]
    pub source: Option<FormSource>,
    /// A bookkeeping formula, not physics: needs no source.
    #[serde(default)]
    #[ts(optional)]
    pub logic: Option<bool>,
    #[serde(default)]
    #[ts(optional)]
    pub curious: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub science: Option<String>,
    /// Worked examples, each letter and output in its own unit (a number
    /// from the paper), with an optional relative `tolerance`.
    #[serde(default)]
    pub examples: Vec<BTreeMap<String, f64>>,
    /// Invented physics: everything downstream is labelled fictional.
    #[serde(default)]
    #[ts(optional)]
    pub fictional: Option<bool>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct FormSource {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub doi: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub url: Option<String>,
    #[serde(rename = "where", default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub at: Option<String>,
}

/// One letter of the formula and the line it comes in on.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct Letter {
    /// The letter in words ("distance from the star").
    pub name: String,
    /// The quantity kind its wire carries.
    pub kind: String,
    /// Its unit, as text (`g/cm3`, `W m-2 K-4`, `1`).
    pub unit: String,
    /// Where the relation holds, in `unit`.
    #[serde(default)]
    #[ts(optional)]
    pub valid: Option<(f64, f64)>,
    pub from: LetterFrom,
}

/// Where a letter's line comes from (equation block design 4).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[serde(tag = "is", rename_all = "snake_case")]
pub enum LetterFrom {
    /// A value another block works out for this world: an input of the box.
    Input,
    /// A fact of nature: a Look up on the data sheet (`constants/G`).
    Lookup {
        what: String,
        #[serde(default)]
        property: String,
    },
    /// A number that belongs to the model, in its own Model number block.
    Model {
        value: f64,
        #[serde(default)]
        #[ts(optional)]
        range: Option<(f64, f64)>,
        /// derived, measured, fitted or assumed.
        grade: String,
        source: FormSource,
    },
    /// Numbers read off a published table: an `sse.model.table` node (its
    /// own data, units, reading rule and citation), read at its axis. The
    /// axis comes in as an input of the box named by the axis letter (shared
    /// with a letter of that name); `column` picks the column (default: the
    /// letter itself).
    Table {
        #[ts(type = "unknown")]
        table: J,
        #[serde(default)]
        #[ts(optional)]
        column: Option<String>,
    },
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct BlockOutput {
    pub name: String,
    pub kind: String,
    pub unit: String,
}

/// The node id of the Equation inside a drafted box.
pub const FORMULA_NODE: &str = "formula";

/// The box a form stands for: the Equation, one Look up or Model number
/// node per letter that needs one, a box input per letter that comes in
/// from outside, and an output per letter the formula writes. Pure: the
/// checks are the compiler's.
pub fn box_from_form(f: &BlockForm) -> J {
    let mut inputs = vec![];
    let mut nodes = vec![];
    let mut wires = vec![];
    let mut eq_inputs = serde_json::Map::new();
    let mut axes: Vec<(String, String, String)> = vec![];
    for (sym, l) in &f.letters {
        let mut port = json!({"kind": l.kind, "unit": l.unit, "name": l.name});
        if let Some((lo, hi)) = l.valid {
            port["valid"] = json!([lo, hi]);
        }
        eq_inputs.insert(sym.clone(), port);
        let to = format!("{FORMULA_NODE}.{sym}");
        match &l.from {
            LetterFrom::Input => {
                inputs.push(json!({"name": sym, "kind": l.kind}));
                wires.push(json!({"from": format!("in.{sym}"), "to": to}));
            }
            LetterFrom::Lookup { what, property } => {
                let id = format!("look_{sym}");
                nodes.push(json!({"id": id, "atom": "sse.reference.lookup",
                    "config": {"what": what, "property": property}}));
                wires.push(json!({"from": format!("{id}.value"), "to": to}));
            }
            LetterFrom::Model {
                value,
                range,
                grade,
                source,
            } => {
                let id = format!("num_{sym}");
                let mut cfg = json!({"name": l.name, "value": value, "unit": l.unit,
                    "grade": grade, "source": source, "kind": l.kind});
                if let Some((lo, hi)) = range {
                    cfg["range"] = json!([lo, hi]);
                }
                nodes.push(json!({"id": id, "atom": "sse.model.number", "config": cfg}));
                wires.push(json!({"from": format!("{id}.value"), "to": to}));
            }
            LetterFrom::Table { table, column } => {
                let id = format!("tab_{sym}");
                let col = column.clone().unwrap_or_else(|| sym.clone());
                nodes.push(json!({"id": id, "atom": sse_logic::table::ID, "config": table}));
                wires.push(json!({"from": format!("{id}.{col}"), "to": to}));
                if let Some(ax) = table.pointer("/axes/0") {
                    let letter = ax.get("letter").and_then(|x| x.as_str()).unwrap_or("x");
                    let kind = ax.get("kind").and_then(|x| x.as_str()).unwrap_or("");
                    axes.push((
                        letter.to_string(),
                        kind.to_string(),
                        format!("{id}.{letter}"),
                    ));
                }
            }
        }
    }
    // Each table's axis comes in from outside, sharing an input of that name.
    for (letter, kind, to) in axes {
        if !inputs.iter().any(|i| i["name"] == letter.as_str()) {
            inputs.push(json!({"name": letter, "kind": kind}));
        }
        wires.push(json!({"from": format!("in.{letter}"), "to": to}));
    }
    let eq_outputs: serde_json::Map<String, J> = f
        .outputs
        .iter()
        .map(|(sym, o)| {
            (
                sym.clone(),
                json!({"kind": o.kind, "unit": o.unit, "name": o.name}),
            )
        })
        .collect();
    let mut cfg = json!({
        "name": f.name,
        "formula": f.formula,
        "inputs": eq_inputs,
        "outputs": eq_outputs,
        "explain": {"curious": f.curious.clone().unwrap_or_default(),
                    "science": f.science.clone().unwrap_or_default()},
        "examples": f.examples,
    });
    if let Some(s) = &f.source {
        cfg["source"] = json!(s);
    }
    if f.logic == Some(true) {
        cfg["logic"] = json!(true);
    }
    nodes.insert(
        0,
        json!({"id": FORMULA_NODE, "atom": "sse.math.equation", "config": cfg}),
    );
    let mut references = vec![];
    if let Some(s) = &f.source {
        let mut r = json!({"text": s.text});
        if let Some(d) = &s.doi {
            r["doi"] = json!(d);
        }
        if let Some(u) = &s.url {
            r["url"] = json!(u);
        }
        references.push(r);
    }
    let mut doc = json!({
        "format": boxes::BOX_FORMAT,
        "id": f.id,
        "version": f.version.clone().unwrap_or_else(|| "1.0.0".into()),
        "inputs": inputs,
        "outputs": f.outputs.keys().map(|sym| json!({"name": sym, "from": format!("{FORMULA_NODE}.{sym}")})).collect::<Vec<_>>(),
        "nodes": nodes,
        "wires": wires,
        "explain": {"curious": f.curious.clone().unwrap_or_default(),
                    "science": f.science.clone().unwrap_or_default(),
                    "formula": f.formula},
    });
    if !references.is_empty() {
        doc["references"] = J::Array(references);
    }
    if f.fictional == Some(true) {
        doc["fictional"] = json!(true);
    }
    doc
}

/// Is `id` a namespaced id a campaign may give a block: two or more dotted
/// parts of lower-case letters, digits, `-` and `_`, outside `sse.`.
fn id_problem(id: &str) -> Option<String> {
    let parts: Vec<&str> = id.split('.').collect();
    let well_formed = parts.len() >= 2
        && parts.iter().all(|p| {
            !p.is_empty()
                && p.bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_')
        });
    if !well_formed {
        return Some(format!(
            "{id:?} is not a block id: use lower-case words joined by dots, such as campaign.swan-shift"
        ));
    }
    if parts[0] == "sse" {
        return Some(format!(
            "{id:?} starts with sse., which is kept for SSE's own packs; use your own first word, such as campaign."
        ));
    }
    None
}

// ------------------------------------------------------------ flow edits

/// One change to a flow, in the order given.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[serde(tag = "do", rename_all = "snake_case")]
pub enum FlowEdit {
    /// A new node: an atom (with optional settings) or a box (`id` or `id@^1`).
    AddNode {
        id: String,
        #[serde(default)]
        #[ts(optional)]
        atom: Option<String>,
        #[serde(rename = "box", default)]
        #[ts(optional, rename = "box")]
        block_box: Option<String>,
        #[serde(default)]
        #[ts(optional)]
        params: Option<BTreeMap<String, f64>>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        config: Option<J>,
    },
    /// Take a node out, with every wire into or out of it and what it publishes.
    RemoveNode {
        id: String,
    },
    /// Run `from` (`node.port` or `in.<input>`) into `to` (`node.port`); a
    /// wire already into `to` is replaced.
    Wire {
        from: String,
        to: String,
    },
    /// Take the wire out of `to`.
    Unwire {
        to: String,
    },
    /// Publish `kind` from `from`; a publish of that kind already is replaced.
    Publish {
        kind: String,
        from: String,
    },
    Unpublish {
        kind: String,
    },
    /// Set a node's parameter, in `unit` (SI when left out).
    SetParam {
        node: String,
        param: String,
        value: f64,
        #[serde(default)]
        #[ts(optional)]
        unit: Option<String>,
    },
}

/// Apply `edits` in order. Returns the edited flow, each change said in
/// words, and the edits that could not apply (as problems).
pub fn apply(
    doc: &FlowDoc,
    edits: &[FlowEdit],
    box_version: &dyn Fn(&str) -> Option<String>,
) -> (FlowDoc, Vec<String>, Vec<Problem>) {
    let mut d = doc.clone();
    let mut said = vec![];
    let mut bad = vec![];
    let node_of = |p: &str| p.split('.').next().unwrap_or("").to_string();
    for (i, e) in edits.iter().enumerate() {
        let at = format!("edit {}", i + 1);
        match e {
            FlowEdit::AddNode {
                id,
                atom,
                block_box,
                params,
                config,
            } => {
                if d.nodes.iter().any(|n| &n.id == id) {
                    bad.push(problem(
                        &at,
                        format!("there is already a node {id}; give the new one another name"),
                    ));
                    continue;
                }
                let r#box = match block_box {
                    Some(b) if !b.contains('@') => match box_version(b) {
                        Some(v) => Some(format!("{b}@^{}", v.split('.').next().unwrap_or("1"))),
                        None => Some(b.clone()),
                    },
                    other => other.clone(),
                };
                let what = r#box
                    .as_deref()
                    .or(atom.as_deref())
                    .unwrap_or("nothing")
                    .to_string();
                d.nodes.push(NodeDoc {
                    id: id.clone(),
                    atom: atom.clone(),
                    solve: None,
                    params: params
                        .clone()
                        .unwrap_or_default()
                        .into_iter()
                        .map(|(k, v)| (k, ParamValue::Si(v)))
                        .collect(),
                    config: config.clone(),
                    r#box,
                });
                said.push(format!("Added node {id} ({what})."));
            }
            FlowEdit::RemoveNode { id } => {
                let before = d.nodes.len();
                d.nodes.retain(|n| &n.id != id);
                if d.nodes.len() == before {
                    bad.push(problem(&at, format!("there is no node {id} to remove")));
                    continue;
                }
                let w = d.wires.len();
                d.wires
                    .retain(|x| node_of(&x.from) != *id && node_of(&x.to) != *id);
                let p = d.publishes.len();
                d.publishes.retain(|x| node_of(&x.from) != *id);
                let (w, p) = (w - d.wires.len(), p - d.publishes.len());
                let mut s = format!("Removed node {id}");
                if w > 0 {
                    s += &format!(", with its {w} {}", if w == 1 { "wire" } else { "wires" });
                }
                if p > 0 {
                    s += &format!(
                        "; it published {p} {} that the flow no longer gives",
                        if p == 1 { "kind" } else { "kinds" }
                    );
                }
                said.push(s + ".");
            }
            FlowEdit::Wire { from, to } => {
                if !from.contains('.') || !to.contains('.') || to.starts_with("in.") {
                    bad.push(problem(
                        &at,
                        format!(
                            "a wire runs from node.port (or in.<input>) to node.port; {from} to {to} is not one"
                        ),
                    ));
                    continue;
                }
                let was = d.wires.iter().position(|w| &w.to == to);
                match was {
                    Some(k) => {
                        let old = std::mem::replace(
                            &mut d.wires[k],
                            WireDoc {
                                from: from.clone(),
                                to: to.clone(),
                            },
                        );
                        said.push(format!(
                            "Rewired {to}: it now comes from {from}, not {}.",
                            old.from
                        ));
                    }
                    None => {
                        d.wires.push(WireDoc {
                            from: from.clone(),
                            to: to.clone(),
                        });
                        said.push(format!("Wired {from} into {to}."));
                    }
                }
            }
            FlowEdit::Unwire { to } => {
                let before = d.wires.len();
                d.wires.retain(|w| &w.to != to);
                if d.wires.len() == before {
                    bad.push(problem(&at, format!("nothing is wired into {to}")));
                } else {
                    said.push(format!("Took the wire out of {to}."));
                }
            }
            FlowEdit::Publish { kind, from } => {
                match d.publishes.iter_mut().find(|p| &p.kind == kind) {
                    Some(p) => {
                        said.push(format!("{kind} now comes from {from}, not {}.", p.from));
                        p.from = from.clone();
                    }
                    None => {
                        d.publishes.push(PublishDoc {
                            kind: kind.clone(),
                            from: from.clone(),
                        });
                        said.push(format!("The flow now publishes {kind}, from {from}."));
                    }
                }
            }
            FlowEdit::Unpublish { kind } => {
                let before = d.publishes.len();
                d.publishes.retain(|p| &p.kind != kind);
                if d.publishes.len() == before {
                    bad.push(problem(&at, format!("the flow does not publish {kind}")));
                } else {
                    said.push(format!("The flow no longer publishes {kind}."));
                }
            }
            FlowEdit::SetParam {
                node,
                param,
                value,
                unit,
            } => {
                let Some(n) = d.nodes.iter_mut().find(|n| &n.id == node) else {
                    bad.push(problem(&at, format!("there is no node {node}")));
                    continue;
                };
                let v = match unit {
                    Some(u) => ParamValue::InUnit {
                        value: *value,
                        unit: u.clone(),
                    },
                    None => ParamValue::Si(*value),
                };
                n.params.insert(param.clone(), v);
                let u = unit.as_deref().map(|u| format!(" {u}")).unwrap_or_default();
                said.push(format!("Set {node}'s {param} to {value}{u}."));
            }
        }
    }
    (d, said, bad)
}

// ------------------------------------------------------------ faces

/// A node as the editor draws it: its block, its ports and which are wired.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct NodeFace {
    pub id: String,
    /// The atom or box it runs (`sse.math.equation`, `campaign.swan-shift@^1`).
    pub block: String,
    /// Its worded name, where the block has one (an Equation, a box).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub name: Option<String>,
    pub inputs: Vec<PortFace>,
    pub outputs: Vec<PortFace>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct PortFace {
    pub name: String,
    pub kind: String,
    /// SI dimension as text ("kg s^-3"); empty for a port that takes any.
    pub dim: String,
    pub wired: bool,
}

/// One published value before and after a flow edit (SI).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct ValueChange {
    pub kind: String,
    pub dim: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub before: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub after: Option<f64>,
}

/// The stack's boxes with drafted ones laid over them.
struct Overlay<'a> {
    stack: &'a BTreeMap<String, BoxDoc>,
    drafts: BTreeMap<String, BoxDoc>,
}
impl BoxSource for Overlay<'_> {
    fn get_box(&self, id: &str) -> Option<&BoxDoc> {
        self.drafts.get(id).or_else(|| self.stack.get(id))
    }
}

fn port_faces(ports: &[Port], wired: &dyn Fn(&str) -> bool) -> Vec<PortFace> {
    ports
        .iter()
        .map(|p| PortFace {
            name: p.name.clone(),
            kind: p.kind.clone(),
            dim: if p.any_dim {
                String::new()
            } else {
                p.dim.to_string()
            },
            wired: wired(&p.name),
        })
        .collect()
}

/// The face of a node: its ports from the atom (as its settings shape
/// them) or from the box's own face. `None` when the block is unknown or
/// the box does not compile (the compiler says why).
fn node_face(n: &NodeDoc, cx: &Context, boxes: &dyn BoxSource, doc: &FlowDoc) -> Option<NodeFace> {
    let into = |port: &str| doc.wires.iter().any(|w| w.to == format!("{}.{port}", n.id));
    let out = |port: &str| {
        let r = format!("{}.{port}", n.id);
        doc.wires.iter().any(|w| w.from == r) || doc.publishes.iter().any(|p| p.from == r)
    };
    let name = n
        .config
        .as_ref()
        .and_then(|c| c.get("name"))
        .and_then(|x| x.as_str())
        .map(str::to_string);
    if let Some(r) = &n.r#box {
        let (id, _) = boxes::parse_ref(r).ok()?;
        let b = boxes.get_box(&id)?;
        let d = boxes::box_decl(b, cx, boxes).ok()?;
        let name = Some(b.explain.curious.clone()).filter(|s| !s.is_empty());
        return Some(NodeFace {
            id: n.id.clone(),
            block: r.clone(),
            name,
            inputs: port_faces(&d.inputs, &into),
            outputs: port_faces(&d.outputs, &out),
        });
    }
    let atom_id = n.atom.as_deref()?;
    let atom = cx.atoms.get(atom_id)?;
    let (ins, outs) = atom
        .ports(n.config.as_ref())
        .unwrap_or_else(|| (atom.decl().inputs.clone(), atom.decl().outputs.clone()));
    Some(NodeFace {
        id: n.id.clone(),
        block: atom_id.to_string(),
        name,
        inputs: port_faces(&ins, &into),
        outputs: port_faces(&outs, &out),
    })
}

/// The compiler's problems in words. A node whose own settings are refused
/// has no ports, so every wire into it is refused too; those knock-on lines
/// are left out, leaving the one that says what to fix.
fn flow_problems(es: Vec<sse_flow::FlowError>) -> Vec<Problem> {
    let broken: BTreeSet<String> = es
        .iter()
        .filter(|e| !e.at.starts_with("wire ") && !e.at.contains('.'))
        .map(|e| e.at.clone())
        .collect();
    es.into_iter()
        .filter(|e| {
            !(e.at.starts_with("wire ")
                && broken
                    .iter()
                    .any(|n| e.message.starts_with(&format!("node {n:?} has no"))))
        })
        .map(|e| problem(e.at, plain(&e.message)))
        .collect()
}

/// Rust debug forms in compiler messages, said as people read them
/// (`Some((0.25, 0.67))` becomes `0.25 to 0.67`).
pub fn plain(m: &str) -> String {
    let mut out = String::with_capacity(m.len());
    let mut rest = m;
    while let Some(i) = rest.find("Some((") {
        out.push_str(&rest[..i]);
        let tail = &rest[i + 6..];
        match tail.find("))") {
            Some(j) => {
                out.push_str(&tail[..j].replacen(", ", " to ", 1));
                rest = &tail[j + 2..];
            }
            None => {
                out.push_str(&rest[i..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

// ------------------------------------------------------------ the ops

impl Kernel {
    pub(crate) fn check_block(
        &mut self,
        args::CheckBlock { form, doc, pack }: args::CheckBlock,
    ) -> Result<Response, Response> {
        let (stack, _) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let block = match (form, doc) {
            (Some(f), None) => box_from_form(&f),
            (None, Some(d)) => d,
            _ => {
                return Err(err(
                    "bad_request",
                    "give one of form (an Equation to draft) or doc (a box to check)",
                ))
            }
        };
        let pack = pack.unwrap_or_else(|| CAMPAIGN_PACK.into());
        let mut problems = vec![];
        let parsed: Option<BoxDoc> = match serde_json::from_value(block.clone()) {
            Ok(b) => Some(b),
            Err(e) => {
                problems.push(problem(
                    "box",
                    format!("the box document does not read: {e}"),
                ));
                None
            }
        };
        let mut face = None;
        let mut fudges = vec![];
        if let Some(b) = &parsed {
            if let Some(m) = id_problem(&b.id) {
                problems.push(problem("id", m));
            }
            let held = stack
                .box_packs
                .get(&b.id)
                .cloned()
                .or_else(|| stack.flows.get(&b.id).map(|f| f.pack.clone()));
            if let Some(owner) = held.filter(|o| *o != pack) {
                problems.push(problem(
                    "id",
                    format!(
                        "{} is already a block or flow in {owner}; give this one another id",
                        b.id
                    ),
                ));
            }
            if b.outputs.is_empty() {
                problems.push(problem(
                    "outputs",
                    "a block needs at least one output for a flow to read",
                ));
            }
            if semver::Version::parse(&b.version).is_err() {
                problems.push(problem(
                    "version",
                    format!("{:?} is not a version such as 1.0.0", b.version),
                ));
            }
            let cx = Context {
                atoms: &self.atoms,
                kinds: &stack.kinds,
                units: &stack.units,
            };
            // Its own earlier version on the same pack is what it replaces,
            // so it is checked against the rest of the stack's boxes.
            let mut others = stack.boxes.clone();
            others.remove(&b.id);
            match boxes::box_decl(b, &cx, &others) {
                Err(es) => problems.extend(flow_problems(es)),
                Ok(d) => {
                    for m in boxes::run_box_tests(b, &cx, &others) {
                        problems.push(problem("tests", plain(&m)));
                    }
                    let none = |_: &str| false;
                    face = Some(NodeFace {
                        id: b.id.clone(),
                        block: format!("{}@^{}", b.id, b.version.split('.').next().unwrap_or("1")),
                        name: b
                            .nodes
                            .iter()
                            .find(|n| n.atom.as_deref() == Some(sse_formula::ID))
                            .and_then(|n| {
                                n.config.as_ref()?.get("name")?.as_str().map(str::to_string)
                            }),
                        inputs: port_faces(&d.inputs, &none),
                        outputs: port_faces(&d.outputs, &none),
                    });
                }
            }
            for n in &b.nodes {
                let table = n.atom.as_deref() == Some(sse_logic::table::ID);
                if n.atom.as_deref() != Some(sse_logic::model::ID) && !table {
                    continue;
                }
                let c = n.config.as_ref();
                let grade = c
                    .and_then(|c| c.get("grade"))
                    .and_then(|g| g.as_str())
                    .unwrap_or("");
                if grade == "fitted" || grade == "assumed" {
                    let name = c
                        .and_then(|c| c.get("name"))
                        .and_then(|g| g.as_str())
                        .unwrap_or(&n.id);
                    let what = if table { "table" } else { "number" };
                    let a = if grade == "assumed" { "an" } else { "a" };
                    fudges.push(format!(
                        "{name} is {a} {grade} {what}, so it goes on the pack's fudge list"
                    ));
                }
            }
        }
        Ok(Response::BlockChecked {
            ok: problems.is_empty(),
            problems,
            block,
            face,
            fudges,
        })
    }

    pub(crate) fn edit_flow(
        &mut self,
        args::EditFlow {
            flow,
            edits,
            doc,
            boxes: drafts,
            inputs,
        }: args::EditFlow,
    ) -> Result<Response, Response> {
        let (stack, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let in_force = flows.get(&flow);
        let start: FlowDoc = match doc {
            Some(d) => serde_json::from_value(d)
                .map_err(|e| err("bad_flow", format!("the draft flow does not read: {e}")))?,
            None => in_force
                .map(|_| stack.flows[&flow].doc.clone())
                .ok_or_else(|| err("unknown_flow", format!("no flow {flow:?} in the stack")))?,
        };
        if start.id != flow {
            return Err(err(
                "bad_flow",
                format!("the draft is flow {}, not {flow}", start.id),
            ));
        }
        let mut problems = vec![];
        let mut overlay = Overlay {
            stack: &stack.boxes,
            drafts: BTreeMap::new(),
        };
        for (i, b) in drafts.unwrap_or_default().into_iter().enumerate() {
            match serde_json::from_value::<BoxDoc>(b) {
                Ok(b) => {
                    overlay.drafts.insert(b.id.clone(), b);
                }
                Err(e) => problems.push(problem(
                    format!("boxes[{i}]"),
                    format!("a drafted box does not read: {e}"),
                )),
            }
        }
        let version = |id: &str| overlay.get_box(id).map(|b| b.version.clone());
        let (mut edited, said, bad) = apply(&start, &edits, &version);
        problems.extend(bad);
        // A test's expectation of a kind the flow no longer publishes can
        // never pass: it is taken out, and a test left expecting nothing goes.
        let published: BTreeSet<String> = edited.publishes.iter().map(|p| p.kind.clone()).collect();
        let mut dropped_tests = vec![];
        edited.tests.retain_mut(|t| {
            let gone: Vec<String> = t
                .expect
                .keys()
                .filter(|k| !published.contains(*k))
                .cloned()
                .collect();
            if gone.is_empty() {
                return true;
            }
            t.expect.retain(|k, _| published.contains(k));
            if t.expect.is_empty() {
                dropped_tests.push(format!(
                    "{} is removed: it checked only what the flow no longer publishes",
                    t.name
                ));
                false
            } else {
                dropped_tests.push(format!("{} no longer checks {}", t.name, gone.join(", ")));
                true
            }
        });
        let cx = Context {
            atoms: &self.atoms,
            kinds: &stack.kinds,
            units: &stack.units,
        };
        let nodes: Vec<NodeFace> = edited
            .nodes
            .iter()
            .filter_map(|n| node_face(n, &cx, &overlay, &edited))
            .collect();
        let compiled = match Flow::compile_with(edited.clone(), &cx, &overlay) {
            Ok(f) => Some(f),
            Err(es) => {
                problems.extend(flow_problems(es));
                None
            }
        };
        let mut values = vec![];
        if let (Some(after), Some(spec)) = (&compiled, &inputs) {
            values = self.before_after(in_force, after, spec, &cx)?;
        }
        Ok(Response::FlowEdited {
            ok: problems.is_empty(),
            problems,
            flow: serde_json::to_value(&edited).map_err(|e| err("internal", e.to_string()))?,
            said,
            nodes,
            values,
            dropped_tests,
        })
    }

    /// Each kind either flow publishes, worked out from the same inputs.
    fn before_after(
        &self,
        before: Option<&Flow>,
        after: &Flow,
        spec: &BTreeMap<String, InputSpec>,
        cx: &Context,
    ) -> Result<Vec<ValueChange>, Response> {
        let units = &self.stack.as_ref().expect("checked").0.units;
        let run = |f: &Flow| -> Result<BTreeMap<String, (f64, String)>, Response> {
            let ins = self.flow_inputs(f, spec, units)?;
            let ev = f.eval(cx, &ins).map_err(|e| err("eval", e.to_string()))?;
            Ok(f.published_kinds()
                .filter_map(|k| {
                    ev.published(k)
                        .map(|q| (k.to_string(), (q.value, q.dim.to_string())))
                })
                .collect())
        };
        let b = match before {
            Some(f) => run(f)?,
            None => BTreeMap::new(),
        };
        let a = run(after)?;
        let kinds: BTreeSet<&String> = b.keys().chain(a.keys()).collect();
        Ok(kinds
            .into_iter()
            .map(|k| ValueChange {
                kind: k.clone(),
                dim: a
                    .get(k)
                    .or_else(|| b.get(k))
                    .map(|x| x.1.clone())
                    .unwrap_or_default(),
                before: b.get(k).map(|x| x.0),
                after: a.get(k).map(|x| x.0),
            })
            .collect())
    }
}
