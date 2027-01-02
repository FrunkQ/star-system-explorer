//! The block creator and the physics creator (drive API design 4.7; block
//! editing design, track BE, package BE1): three commands in the op table
//! that draft physics and check it, answering in words, and change nothing.
//!
//! - `check_block`: one Equation from a form, every letter with the line it
//!   comes in on, made into an `sse.box/1` box ([`box_from_form`]) and
//!   checked against the stack in force as a load would check it. A box
//!   written by hand (or by Orac) is checked the same way.
//! - `edit_flow`: add, remove and rewire the nodes of a flow, publish a kind
//!   from it, set a node's value, a Model number or a Table's rows
//!   ([`apply`]); the edited flow is compiled with the stack's boxes and any
//!   drafted ones, its own checks run (one that moves is listed with both
//!   numbers, never re-based), and, given inputs, run beside the flow in
//!   force so each published value shows before and after.
//! - `try_changes`: whole changes as `sse.changes/1` sets (block editing
//!   design 7.1). `campaign.physics` is built from the packs below it
//!   ([`BasePhysics`], kept at each load) plus the sets in order; each set
//!   is checked as a load would check it and answered in words, and one
//!   that does not apply is reported and left out, never dropped.
//!
//! All three are read-only. What comes back is a document (a box, a flow,
//! the campaign pack), never a change to the stack, so a person at a
//! screen, a script and Orac all draft physics through the same rows,
//! under the same permission check, with no code of their own. Whether an
//! edit reaches the world's own facts is said per value ([`reach_of`]).

use crate::protocol::{args, InputSpec, Response};
use crate::{err, Kernel};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as J};
use sse_flow::boxes::{self, BoxDoc, BoxSource};
use sse_flow::flow::{FlowDoc, NodeDoc, ParamValue, PublishDoc, WireDoc};
use sse_flow::{Context, Flow, Port};
use std::collections::{BTreeMap, BTreeSet};
use ts_rs::TS;

/// The id of the pack `try_changes` builds when it is given no campaign
/// pack. The sets' physics belongs in the campaign's own pack (its id is
/// `local.c-<campaign>`; design ruling of 7 Dec), passed as `campaign`.
pub const DRAFT_PACK: &str = "local.campaign";

/// Whether a pack in a stack is the campaign's own: ids under `local.` are
/// the user's and refused by the store, so only the campaign's own pack
/// carries one. Its physics entries are built from the adopted sets.
pub fn is_campaign_pack(id: &str) -> bool {
    id.starts_with("local.")
}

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
    /// The box id, `local.<name>` (`local.swan-shift`); see [`id_problem`].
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
    /// The port name a letter takes on the box's face, where it differs
    /// from the letter: a shipped block's ports (`S` is `flux`), so a form
    /// made from it keeps the block's contract. Letters not listed keep
    /// their own name.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    #[ts(as = "Option<BTreeMap<String, String>>", optional)]
    pub ports: BTreeMap<String, String>,
}

/// A Number made on its own, to feed one block or several (block editing
/// design 4.3): one Model number as a box with no inputs and one output,
/// `value`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct NumberForm {
    /// `local.<name>`.
    pub id: String,
    /// What the number is, in words ("extra warmth scale").
    pub name: String,
    pub kind: String,
    pub unit: String,
    pub value: f64,
    #[serde(default)]
    #[ts(optional)]
    pub range: Option<(f64, f64)>,
    /// derived, measured, fitted or assumed.
    pub grade: String,
    /// Optional for an assumed number (listed as "assumed, no source").
    #[serde(default)]
    #[ts(optional)]
    pub source: Option<FormSource>,
}

/// A Table made on its own: one `sse.model.table` as a box, its axis an
/// input of the box, each column an output of the box.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct TableForm {
    /// `local.<name>`.
    pub id: String,
    /// The table itself: name, axes, columns, rows, grade, source, examples
    /// (as an `sse.model.table` node's settings).
    #[ts(type = "unknown")]
    pub table: J,
}

/// A shipped formula block as a form a person can change (block editing
/// design 10): every letter with the line it comes in on (an input of the
/// block, a Look up, a Model number), the ports it keeps (its contract),
/// and what the form cannot carry, in words. `id` is the box the edited
/// working will be.
pub fn form_of_formula(id: &str, entry: &J) -> (BlockForm, Vec<String>) {
    let eq = &entry["equation"];
    let mut says = vec![];
    let mut ports = BTreeMap::new();
    let port_of = |list: &J| -> BTreeMap<String, String> {
        list.as_array()
            .into_iter()
            .flatten()
            .filter_map(|p| {
                Some((
                    p["letter"].as_str()?.to_string(),
                    p["port"].as_str()?.to_string(),
                ))
            })
            .collect()
    };
    let ins = port_of(&entry["inputs"]);
    let outs = port_of(&entry["outputs"]);
    for (l, p) in ins.iter().chain(&outs) {
        if l != p {
            ports.insert(l.clone(), p.clone());
        }
    }
    let source = |j: &J| -> Option<FormSource> { serde_json::from_value(j.clone()).ok() };
    let mut letters = BTreeMap::new();
    for (sym, spec) in eq["inputs"].as_object().into_iter().flatten() {
        let name = spec["name"].as_str().unwrap_or(sym).to_string();
        let kind = spec["kind"].as_str().unwrap_or_default().to_string();
        let unit = spec["unit"].as_str().unwrap_or("1").to_string();
        let valid = spec["valid"]
            .as_array()
            .and_then(|v| Some((v.first()?.as_f64()?, v.get(1)?.as_f64()?)));
        let from = if ins.contains_key(sym) {
            LetterFrom::Input
        } else if let Some((what, value)) = entry["constants"][sym]
            .as_str()
            .filter(|w| unit == "1" || w.matches('/').count() > 1)
            .and_then(|w| Some((w, sse_formula::atom::sheet_row(w)?)))
        {
            // Read bare, in the sheet's own unit (Chandrasekhar's mass in
            // suns): a Look up gives SI, so this is a Number in your working.
            // So is one figure of a material's fit (`sheet/h2o/...`).
            says.push(format!(
                "{sym} is the data sheet's {} in the sheet's own unit: in your working it is a Number, fixed at {value}",
                what.trim_start_matches("sheet/")
            ));
            LetterFrom::Model {
                value,
                range: None,
                grade: "assumed".into(),
                source: FormSource {
                    text: format!("The data sheet's {}", what.trim_start_matches("sheet/")),
                    doi: None,
                    url: None,
                    at: None,
                },
            }
        } else if let Some(what) = entry["constants"][sym].as_str() {
            // `sheet/X` is the sheet's constant X as compiled; a Look up in a
            // person's own working reads the same row by its table.
            LetterFrom::Lookup {
                what: what.replacen("sheet/", "constants/", 1),
                property: String::new(),
            }
        } else if let Some(m) = entry["models"].get(sym) {
            LetterFrom::Model {
                value: m["value"].as_f64().unwrap_or(0.0),
                range: None,
                grade: m["grade"].as_str().unwrap_or("assumed").to_string(),
                source: FormSource {
                    text: m["source"].as_str().unwrap_or_default().to_string(),
                    doi: None,
                    url: eq["source"]["url"].as_str().map(str::to_string),
                    at: None,
                },
            }
        } else if let Some(p) = entry["params"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|p| p["letter"] == sym.as_str())
        {
            let value = p["default"].as_f64().unwrap_or(0.0);
            says.push(format!(
                "{sym} is the block's setting {}: in your working it is a Number, fixed at {value}, so a flow's own setting of it is no longer read",
                p["param"].as_str().unwrap_or_default()
            ));
            LetterFrom::Model {
                value,
                range: p["range"]
                    .as_array()
                    .and_then(|v| Some((v.first()?.as_f64()?, v.get(1)?.as_f64()?))),
                grade: "assumed".into(),
                source: FormSource {
                    text: p["description"].as_str().unwrap_or_default().to_string(),
                    doi: eq["source"]["doi"].as_str().map(str::to_string),
                    url: eq["source"]["url"].as_str().map(str::to_string),
                    at: eq["source"]["where"].as_str().map(str::to_string),
                },
            }
        } else {
            says.push(format!(
                "{sym} has no line the form knows; it is taken as an input"
            ));
            LetterFrom::Input
        };
        letters.insert(
            sym.clone(),
            Letter {
                name,
                kind,
                unit,
                valid,
                from,
            },
        );
    }
    let outputs = eq["outputs"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(sym, o)| {
            (
                sym.clone(),
                BlockOutput {
                    name: o["name"].as_str().unwrap_or(sym).to_string(),
                    kind: o["kind"].as_str().unwrap_or_default().to_string(),
                    unit: o["unit"].as_str().unwrap_or("1").to_string(),
                },
            )
        })
        .collect();
    if entry["positive"].as_array().is_some_and(|p| !p.is_empty())
        || entry["checks"].as_array().is_some_and(|p| !p.is_empty())
    {
        says.push("the block's own checks on its values (such as a radius above zero) are not carried into your working yet".into());
    }
    let examples = eq["examples"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|e| serde_json::from_value(e.clone()).ok())
        .collect();
    let form = BlockForm {
        id: id.to_string(),
        version: None,
        name: eq["name"].as_str().unwrap_or(id).to_string(),
        formula: eq["formula"].as_str().unwrap_or_default().to_string(),
        letters,
        outputs,
        source: source(&eq["source"]),
        logic: eq["logic"].as_bool(),
        curious: eq["explain"]["curious"].as_str().map(str::to_string),
        science: eq["explain"]["science"].as_str().map(str::to_string),
        examples,
        fictional: None,
        ports,
    };
    (form, says)
}

/// Fill in each worked example's letters that are not inputs of the block,
/// from the line each comes in on: a Look up's value on the sheet, a Model
/// number's value, a Table read at the example's own axis value, a made
/// Number's value or a made Table's reading. An example gives the block's
/// inputs (and, from a paper, its outputs); the rest follows from the
/// form, so a factor or a table added on the screen needs no number typed
/// twice. A letter that cannot be filled is left for the check to name.
pub fn complete_examples(f: &mut BlockForm, made: &dyn Fn(&str) -> Option<BoxDoc>) {
    use sse_core::quantity::parse_unit;
    let scale = |u: &str| parse_unit(u).map(|(s, _)| s).unwrap_or(1.0);
    let read_table = |table: &J, x_letter_si: Option<f64>, col: &str| -> Option<f64> {
        let t = sse_logic::table::Table::parse(Some(table)).ok()?;
        let ax_unit = table.pointer("/axes/0/unit")?.as_str()?;
        let r = t.read(x_letter_si? / scale(ax_unit)).ok()?;
        let cols = table["columns"].as_array()?;
        let k = cols.iter().position(|c| c["letter"] == col)?;
        let unit = cols[k]["unit"].as_str().unwrap_or("1");
        Some(r.values[k] * scale(unit))
    };
    let letters = f.letters.clone();
    for ex in &mut f.examples {
        let si_of = |ex: &BTreeMap<String, f64>, l: &str| -> Option<f64> {
            Some(ex.get(l)? * scale(&letters.get(l)?.unit))
        };
        for (sym, l) in &letters {
            if ex.contains_key(sym) {
                continue;
            }
            let si = match &l.from {
                LetterFrom::Input => None,
                LetterFrom::Lookup { what, .. } => {
                    sse_formula::atom::constant(what).map(|c| c()).or_else(|| {
                        sse_formula::atom::sheet_row(&what.replacen("constants/", "sheet/", 1))
                    })
                }
                LetterFrom::Model { value, .. } => Some(value * scale(&l.unit)),
                LetterFrom::Table { table, column } => {
                    let ax = table
                        .pointer("/axes/0/letter")
                        .and_then(J::as_str)
                        .unwrap_or("x");
                    read_table(table, si_of(ex, ax), column.as_deref().unwrap_or(sym))
                }
                LetterFrom::Made {
                    r#box,
                    output,
                    reads,
                } => made(r#box).and_then(|b| {
                    let node = b.nodes.first()?;
                    let cfg = node.config.as_ref()?;
                    match node.atom.as_deref()? {
                        "sse.model.number" => Some(
                            cfg["value"].as_f64()? * scale(cfg["unit"].as_str().unwrap_or("1")),
                        ),
                        a if a == sse_logic::table::ID => {
                            let ax = cfg.pointer("/axes/0/letter")?.as_str()?;
                            let from = reads.get(ax).map(String::as_str).unwrap_or(ax);
                            read_table(cfg, si_of(ex, from), output.as_deref().unwrap_or("value"))
                        }
                        _ => None,
                    }
                }),
            };
            if let Some(v) = si {
                ex.insert(sym.clone(), v / scale(&l.unit));
            }
        }
    }
}

/// The source a Number with none gives: said, never invented.
fn no_source() -> FormSource {
    FormSource {
        text: "No source given: assumed".into(),
        doi: None,
        url: None,
        at: None,
    }
}

/// The box a Number made on its own stands for.
pub fn box_of_number(n: &NumberForm) -> J {
    let mut cfg = json!({"name": n.name, "value": n.value, "unit": n.unit,
        "grade": n.grade, "source": n.source.clone().unwrap_or_else(no_source), "kind": n.kind});
    if let Some((lo, hi)) = n.range {
        cfg["range"] = json!([lo, hi]);
    }
    json!({
        "format": boxes::BOX_FORMAT,
        "id": n.id,
        "version": "1.0.0",
        "inputs": [],
        "outputs": [{"name": "value", "from": "num.value"}],
        "nodes": [{"id": "num", "atom": "sse.model.number", "config": cfg}],
        "wires": [],
        "explain": {"curious": n.name, "science": "", "formula": ""},
    })
}

/// The box a Table made on its own stands for.
pub fn box_of_table(t: &TableForm) -> J {
    let axes = t.table["axes"].as_array().cloned().unwrap_or_default();
    let cols = t.table["columns"].as_array().cloned().unwrap_or_default();
    let name = t.table["name"].as_str().unwrap_or_default();
    json!({
        "format": boxes::BOX_FORMAT,
        "id": t.id,
        "version": "1.0.0",
        "inputs": axes.iter().map(|a| json!({"name": a["letter"], "kind": a["kind"]})).collect::<Vec<_>>(),
        "outputs": cols.iter().map(|c| json!({"name": c["letter"], "from": format!("tab.{}", c["letter"].as_str().unwrap_or_default())})).collect::<Vec<_>>(),
        "nodes": [{"id": "tab", "atom": sse_logic::table::ID, "config": t.table}],
        "wires": axes.iter().map(|a| {
            let l = a["letter"].as_str().unwrap_or_default();
            json!({"from": format!("in.{l}"), "to": format!("tab.{l}")})
        }).collect::<Vec<_>>(),
        "explain": {"curious": name, "science": "", "formula": ""},
    })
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
    /// A Number or Table made on its own (`make number`, `make table`) or
    /// any box, used as a node: its `output` (default `value`) feeds the
    /// letter, and each of its inputs named in `reads` comes from the
    /// input letter given (a table's axis read from the block's own
    /// input).
    Made {
        #[serde(rename = "box")]
        r#box: String,
        #[serde(default)]
        #[ts(optional)]
        output: Option<String>,
        #[serde(default)]
        #[ts(as = "Option<BTreeMap<String, String>>", optional)]
        reads: BTreeMap<String, String>,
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
    let pn = |sym: &str| f.ports.get(sym).cloned().unwrap_or_else(|| sym.to_string());
    for (sym, l) in &f.letters {
        let mut port = json!({"kind": l.kind, "unit": l.unit, "name": l.name});
        if let Some((lo, hi)) = l.valid {
            port["valid"] = json!([lo, hi]);
        }
        eq_inputs.insert(sym.clone(), port);
        let to = format!("{FORMULA_NODE}.{sym}");
        match &l.from {
            LetterFrom::Input => {
                inputs.push(json!({"name": pn(sym), "kind": l.kind}));
                wires.push(json!({"from": format!("in.{}", pn(sym)), "to": to}));
            }
            LetterFrom::Made {
                r#box,
                output,
                reads,
            } => {
                let id = format!("made_{sym}");
                nodes.push(json!({"id": id, "box": r#box}));
                let out = output.clone().unwrap_or_else(|| "value".into());
                wires.push(json!({"from": format!("{id}.{out}"), "to": to}));
                for (port, letter) in reads {
                    let kind = f
                        .letters
                        .get(letter)
                        .map(|x| x.kind.clone())
                        .unwrap_or_default();
                    axes.push((letter.clone(), kind, format!("{id}.{port}")));
                }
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
        let name = pn(&letter);
        if !inputs.iter().any(|i| i["name"] == name.as_str()) {
            inputs.push(json!({"name": name, "kind": kind}));
        }
        wires.push(json!({"from": format!("in.{name}"), "to": to}));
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
        "outputs": f.outputs.keys().map(|sym| json!({"name": pn(sym), "from": format!("{FORMULA_NODE}.{sym}")})).collect::<Vec<_>>(),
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

/// Is `id` an id a person (or Orac) may give a drafted block: `local.`
/// then lower-case words, digits, `-` and `_`, joined by dots. `sse.` is
/// SSE's own, `campaign.` is the pack the drafts are saved on, and a
/// published pack's own first word is its maker's, so a draft takes none
/// of them (design of editing physics by hand, ruling d).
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
            "{id:?} is not a block id: use local. then lower-case words joined by dots, such as local.swan-shift"
        ));
    }
    if parts[0] == "local" {
        return None;
    }
    let rest = parts[1..].join(".");
    let whose = match parts[0] {
        "sse" => "sse. is kept for SSE's own packs".to_string(),
        "campaign" => "campaign. is the name of the pack drafts are saved on".to_string(),
        w => format!("{w}. is a pack maker's first word"),
    };
    Some(format!(
        "{id:?} cannot be a drafted block's id: {whose}. Name it local.{rest}"
    ))
}

/// The first of `id`, `id-2`, `id-3`... that `taken` does not hold.
fn free_name(id: &str, taken: &dyn Fn(&str) -> bool) -> String {
    let mut n = 2;
    loop {
        let c = format!("{id}-{n}");
        if !taken(&c) {
            return c;
        }
        n += 1;
    }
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
    /// Change a Model number's value, in the unit it is written in.
    SetNumber {
        node: String,
        value: f64,
    },
    /// Give a Table new rows (each row its axis value, then its columns).
    SetRows {
        node: String,
        rows: Vec<Vec<f64>>,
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
            FlowEdit::SetNumber { node, value } => {
                match config_of(&mut d, node, sse_logic::model::ID, "a Model number") {
                    Err(m) => bad.push(problem(&at, m)),
                    Ok(c) => {
                        let was = c.get("value").and_then(J::as_f64);
                        let unit = c.get("unit").and_then(J::as_str).unwrap_or("").to_string();
                        c["value"] = json!(value);
                        said.push(match was {
                            Some(w) => format!("Set {node} to {value} {unit} (was {w})."),
                            None => format!("Set {node} to {value} {unit}."),
                        });
                    }
                }
            }
            FlowEdit::SetRows { node, rows } => {
                match config_of(&mut d, node, sse_logic::table::ID, "a Table") {
                    Err(m) => bad.push(problem(&at, m)),
                    Ok(c) => {
                        let was = c.get("rows").and_then(J::as_array).map_or(0, Vec::len);
                        c["rows"] = json!(rows);
                        said.push(format!("Gave {node} {} rows (it had {was}).", rows.len()));
                    }
                }
            }
        }
    }
    (d, said, bad)
}

/// The settings of node `id`, which must run `atom` (`what` in words).
fn config_of<'a>(
    d: &'a mut FlowDoc,
    id: &str,
    atom: &str,
    what: &str,
) -> Result<&'a mut J, String> {
    let n = d
        .nodes
        .iter_mut()
        .find(|n| n.id == id)
        .ok_or_else(|| format!("there is no node {id}"))?;
    if n.atom.as_deref() != Some(atom) {
        return Err(format!("{id} is not {what}"));
    }
    let c = n.config.get_or_insert_with(|| json!({}));
    if !c.is_object() {
        return Err(format!("{id}'s settings do not read"));
    }
    Ok(c)
}

// ------------------------------------------------------------ faces

/// A node as the editor draws it: its block, its ports and which are wired.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct NodeFace {
    pub id: String,
    /// The atom or box it runs (`sse.math.equation`, `local.swan-shift@^1`).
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
    /// "Follows", or "Does not reach yet: " and the reason, for the world's
    /// own fact of this kind (block editing design 6.2). See [`reach_of`].
    pub reach: String,
}

/// Whether an edit to the flow publishing `kind` reaches the world's own
/// fact of that kind. Today no flow does: the kernel's resolve, climate and
/// formation run their blocks through the built-in library and never read a
/// pack flow, so only the value shown through `derive` and `explain`
/// follows. BE3 (ER3a and ER3c) is the package that turns this to Follows,
/// kind by kind; this is the one place that answer is written.
pub fn reach_of(_kind: &str) -> String {
    "Does not reach yet: the kernel's own working does not read this flow; the value shown by derive and explain follows".into()
}

/// Whether a new working for `block` reaches the kernel's own working of
/// it: Follows where the kernel runs the block through the door, or Does
/// not reach yet where a built-in copy also works it out (the block copies
/// ledger, which only shrinks), naming where.
pub fn block_reach(block: &str) -> String {
    const LEDGER: &str = include_str!("../../../handover/packages/block-copies.txt");
    let copies: Vec<&str> = LEDGER
        .lines()
        .filter(|l| !l.starts_with('#'))
        .filter_map(|l| {
            let mut w = l.split_whitespace();
            (w.next() == Some(block)).then(|| w.next()).flatten()
        })
        .collect();
    if copies.is_empty() {
        "Follows: the kernel runs this block wherever it works it out".into()
    } else {
        format!(
            "Does not reach yet: a built-in copy also works this out in {}",
            copies.join(", ")
        )
    }
}

/// Why a change to `block` would not reach the kernel's own work; none when
/// it follows.
pub(crate) fn block_not_yet(block: &str) -> Option<String> {
    let r = block_reach(block);
    (!r.starts_with("Follows")).then_some(r)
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

/// What a person is told about a code block (Alex, 22 Dec 2026: the blocks
/// kept in Rust are "uneditable physics blocks", with an explanation).
pub(crate) const CODE_BLOCK_NOTE: &str = "This is a code block: hard Rust code, kept that way for performance, so its working cannot be edited here. What it does, what it takes and what it gives are shown below. Its working changes only through a pull request or a fork.";

/// What a quantity kind is, in words: the physics blocks' own table, then
/// the climate's, formation's, the ground's and the weather's records' and the light blocks'.
pub(crate) fn kind_says(kind: &str) -> Option<&'static str> {
    let told = |says: &&'static str| !says.is_empty();
    sse_atoms::kind_note(kind).filter(told).or_else(|| {
        sse_climate::stages::PORT_SAYS
            .iter()
            .chain(sse_formation::stages::PORT_SAYS)
            .chain(sse_light::blocks::PORT_SAYS)
            .chain(sse_surface::profiles::PORT_SAYS)
            .chain(sse_weather::stages::PORT_SAYS)
            .find(|(id, says)| *id == kind && !says.is_empty())
            .map(|(_, says)| *says)
    })
}

// ------------------------------------------------------------ the ops

/// Whether the world asked about lacks a number `f` needs: then it has no
/// values to preview there, and the change stands or falls without them.
fn wants(f: &Flow, spec: Option<&BTreeMap<String, InputSpec>>, given: &crate::WorldGiven) -> bool {
    f.doc.inputs.iter().any(|i| {
        i.is_number()
            && spec.is_none_or(|s| !s.contains_key(&i.name))
            && given
                .get(crate::given_as(f, i))
                .is_some_and(|(v, _)| v.num().is_none())
    })
}

impl Kernel {
    pub(crate) fn form_of_block(
        &mut self,
        args::FormOfBlock { block, r#box }: args::FormOfBlock,
    ) -> Result<Response, Response> {
        if self.stack.is_none() {
            return Err(err("no_stack", "load a pack stack first"));
        }
        let id = r#box.unwrap_or_else(|| {
            format!(
                "local.{}",
                block.rsplit('.').next().unwrap_or(&block).replace('_', "-")
            )
        });
        let base = self.base_physics.clone();
        let Some((pack, entry)) = base.formulas.get(&block) else {
            let code = self
                .atoms
                .get(&block)
                .is_some_and(|a| a.decl().class == Some(sse_flow::BlockClass::Code))
                || self.physics.blocks().is_code(&block);
            let says = if code {
                CODE_BLOCK_NOTE.to_string()
            } else if self.atoms.get(&block).is_some() {
                format!("{block} is not a formula, so there is no working to open")
            } else {
                format!("there is no block {block} in the stack")
            };
            return Ok(Response::BlockForm {
                block,
                pack: None,
                form: None,
                says: vec![says],
            });
        };
        let (form, says) = form_of_formula(&id, entry);
        Ok(Response::BlockForm {
            block,
            pack: Some(pack.clone()),
            form: Some(form),
            says,
        })
    }

    pub(crate) fn check_block(
        &mut self,
        args::CheckBlock { form, doc }: args::CheckBlock,
    ) -> Result<Response, Response> {
        let (stack, _) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let block = match (form, doc) {
            (Some(mut f), None) => {
                let base = self.base_physics.clone();
                complete_examples(&mut f, &|id| base.boxes.get(id).map(|x| x.1.clone()));
                box_from_form(&f)
            }
            (None, Some(d)) => d,
            _ => {
                return Err(err(
                    "bad_request",
                    "give one of form (an Equation to draft) or doc (a box to check)",
                ))
            }
        };
        let (mut problems, mut face, mut fudges) = (vec![], None, vec![]);
        match serde_json::from_value::<BoxDoc>(block.clone()) {
            Err(e) => problems.push(problem(
                "box",
                format!("the box document does not read: {e}"),
            )),
            Ok(b) => {
                let cx = Context {
                    atoms: &self.atoms,
                    kinds: &stack.kinds,
                    units: &stack.units,
                };
                // Its own earlier version is what it revises, so it is
                // checked against the rest of the stack's boxes.
                let mut others = stack.boxes.clone();
                others.remove(&b.id);
                let base = &self.base_physics;
                let taken = |id: &str| {
                    base.holder(id).is_some()
                        || stack.box_packs.contains_key(id)
                        || stack.flows.contains_key(id)
                };
                (problems, face, fudges) = box_check(&b, &cx, &others, base.holder(&b.id), &taken);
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
            boxes: drafts,
            inputs,
            world,
        }: args::EditFlow,
    ) -> Result<Response, Response> {
        let given = self.world_given(
            world.as_ref(),
            None,
            inputs.iter().map(|given| (flow.as_str(), given)),
        )?;
        let (stack, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let in_force = flows
            .get(&flow)
            .ok_or_else(|| err("unknown_flow", format!("no flow {flow:?} in the stack")))?;
        let start = stack.flows[&flow].doc.clone();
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
        let dropped_tests = drop_gone_checks(&mut edited);
        problems.extend(publisher_problems(
            &BTreeMap::from([(flow.clone(), edited.clone())]),
            stack,
        ));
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
        let mut checks = vec![];
        let compiled = match Flow::compile_with(edited.clone(), &cx, &overlay) {
            Ok(f) => {
                let (c, p) = check_moves(&f, &cx);
                checks = c;
                problems.extend(p);
                Some(f)
            }
            Err(es) => {
                problems.extend(flow_problems(es));
                None
            }
        };
        let mut values = vec![];
        let known = |f: &&Flow| !wants(f, inputs.as_ref(), &given);
        if let (Some(after), Some(spec)) = (compiled.as_ref().filter(known), &inputs) {
            values =
                self.before_after(Some(in_force), &cx, after, &cx, (spec, &given), &reach_of)?;
        }
        Ok(Response::FlowEdited {
            ok: problems.is_empty() && checks.is_empty(),
            problems,
            flow: serde_json::to_value(&edited).map_err(|e| err("internal", e.to_string()))?,
            said,
            nodes,
            values,
            dropped_tests,
            checks,
        })
    }

    pub(crate) fn try_changes(
        &mut self,
        args::TryChanges {
            adopted,
            draft,
            inputs,
            campaign,
            world,
        }: args::TryChanges,
    ) -> Result<Response, Response> {
        let given = self.world_given(
            world.as_ref(),
            None,
            inputs
                .iter()
                .flatten()
                .map(|(flow, given)| (flow.as_str(), given)),
        )?;
        let (stack, _) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let base = self.base_physics.clone();
        let base_boxes = base.box_docs();
        let facts = self.facts();
        let cx = Context {
            atoms: &self.atoms,
            kinds: &stack.kinds,
            units: &stack.units,
        };
        // The campaign's flows and boxes as the sets that apply leave them.
        let mut flows: BTreeMap<String, FlowDoc> = BTreeMap::new();
        let mut made: BTreeMap<String, BoxDoc> = BTreeMap::new();
        let mut filled: BTreeMap<String, String> = BTreeMap::new();
        // FG1: the figures the sets changed, over the packs below the
        // campaign's own.
        let mut edits = crate::figures::Edits::default();
        let in_stack = self.physics.stack();
        let below: Vec<&sse_pack::PackManifest> = in_stack
            .iter()
            .filter(|p| !is_campaign_pack(&p.id))
            .collect();
        let below_blocks = base
            .blocks
            .clone()
            .unwrap_or_else(|| self.physics.blocks().clone());
        // ND5: the data sheet's rows the sets add, in order.
        let mut sheet = SheetRows::over(&below);
        // Departures confirmed by the sets that apply, for the fudge list.
        let mut departed: Vec<J> = vec![];
        // What the draft would make, whether or not it applies: the values
        // preview it.
        let mut preview = None;
        let mut sets = vec![];
        let has_draft = draft.is_some();
        for set in adopted.iter().chain(draft.iter()) {
            let (mut f2, mut b2, mut w2) = (flows.clone(), made.clone(), filled.clone());
            let mut d2 = departed.clone();
            let mut e2 = edits.clone();
            let mut s2 = sheet.clone();
            let mut warns = vec![];
            let mut reach = vec![];
            let mut agreed: Vec<(String, DepartsRef, f64, f64, Option<String>)> = vec![];
            let (mut lines, mut problems, mut fudges) = (vec![], vec![], vec![]);
            if set.format.as_deref().is_some_and(|f| f != "sse.changes/1") {
                problems.push(problem(
                    "format",
                    "this kernel reads change sets of format sse.changes/1",
                ));
            }
            let mut touched_boxes = BTreeSet::new();
            for (j, item) in set.items.iter().enumerate() {
                let at = format!("item {}", j + 1);
                match item {
                    ChangeItem::Make {
                        make,
                        form,
                        doc,
                        number,
                        table,
                        chain,
                    } => {
                        if make == "chain" {
                            let made = match (chain, doc) {
                                (Some(c), None) => {
                                    let mut bx = base_boxes.clone();
                                    bx.extend(b2.iter().map(|(k, v)| (k.clone(), v.clone())));
                                    let flow = f2
                                        .get(&c.from)
                                        .or_else(|| base.flows.get(&c.from).map(|x| &x.2));
                                    crate::own_chains::doc_from(c, flow, &cx, &bx)
                                }
                                (None, Some(d)) => serde_json::from_value::<FlowDoc>(d.clone())
                                    .map_err(|e| format!("the chain's document does not read: {e}")),
                                _ => Err("make chain takes a chain (an id and what to make it from) or a doc".into()),
                            };
                            match made {
                                Err(m) => problems.push(problem(&at, m)),
                                Ok(d)
                                    if !d.id.starts_with("local.")
                                        || id_problem(&d.id).is_some() =>
                                {
                                    problems.push(problem(
                                        &at,
                                        id_problem(&d.id).unwrap_or_else(|| {
                                            format!(
                                                "{:?} is not yours to make: call it local.<name>",
                                                d.id
                                            )
                                        }),
                                    ))
                                }
                                Ok(d) => {
                                    lines.push(match chain {
                                        Some(c) => format!("Made chain {} from {}.", d.id, c.from),
                                        None => format!("Made chain {}.", d.id),
                                    });
                                    f2.insert(d.id.clone(), d);
                                }
                            }
                            continue;
                        }
                        // A Number or Table is said by its name, value and grade: the person's own words.
                        let said = match (number, table) {
                            (Some(n), _) => Some(format!(
                                "a Number, \"{}\", {}{}, {}",
                                n.name,
                                n.value,
                                if n.unit.is_empty() || n.unit == "1" {
                                    String::new()
                                } else {
                                    format!(" {}", n.unit)
                                },
                                n.grade
                            )),
                            (_, Some(t)) => Some(format!(
                                "a Table, \"{}\", {} rows",
                                t.table.get("name").and_then(J::as_str).unwrap_or(&t.id),
                                t.table
                                    .get("rows")
                                    .and_then(J::as_array)
                                    .map_or(0, Vec::len)
                            )),
                            _ => None,
                        };
                        let block = match (make.as_str(), form, doc, number, table) {
                            ("block", Some(f), None, None, None) => {
                                let mut f = (**f).clone();
                                complete_examples(&mut f, &|id| {
                                    b2.get(id).or_else(|| base_boxes.get(id)).cloned()
                                });
                                box_from_form(&f)
                            }
                            ("box", None, Some(d), None, None) => d.clone(),
                            ("number", None, None, Some(n), None) => box_of_number(n),
                            ("table", None, None, None, Some(t)) => box_of_table(t),
                            ("block" | "box" | "number" | "table", ..) => {
                                problems.push(problem(
                                    &at,
                                    "make block takes a form, make box a doc, make number a number and make table a table",
                                ));
                                continue;
                            }
                            (m, ..) => {
                                problems.push(problem(
                                    &at,
                                    format!("make {m} is not a thing a set can make: block, box, number, table or chain"),
                                ));
                                continue;
                            }
                        };
                        match serde_json::from_value::<BoxDoc>(block) {
                            Err(e) => problems
                                .push(problem(&at, format!("the box document does not read: {e}"))),
                            Ok(b) => {
                                let revised = b2.contains_key(&b.id);
                                lines.push(format!(
                                    "{} {}.",
                                    if revised { "Revised" } else { "Made" },
                                    said.clone().unwrap_or_else(|| format!("block {}", b.id))
                                ));
                                touched_boxes.insert(b.id.clone());
                                b2.insert(b.id.clone(), b);
                            }
                        }
                    }
                    ChangeItem::Flow { flow, edits } => {
                        let Some(start) = f2
                            .get(flow)
                            .cloned()
                            .or_else(|| base.flows.get(flow).map(|x| x.2.clone()))
                        else {
                            problems.push(problem(
                                &at,
                                format!("no pack below the campaign's provides a flow {flow}"),
                            ));
                            continue;
                        };
                        let version = |id: &str| {
                            b2.get(id)
                                .or_else(|| base_boxes.get(id))
                                .map(|b| b.version.clone())
                        };
                        let (mut d, said, bad) = apply(&start, edits, &version);
                        problems.extend(bad.into_iter().map(|p| Problem {
                            at: format!("{at} ({flow}), {}", p.at),
                            says: p.says,
                        }));
                        lines.extend(said.into_iter().map(|l| format!("{flow}: {l}")));
                        lines.extend(
                            drop_gone_checks(&mut d)
                                .into_iter()
                                .map(|l| format!("{flow}: {l}")),
                        );
                        f2.insert(flow.clone(), d);
                    }
                    ChangeItem::Departs {
                        departs,
                        was,
                        now,
                        because,
                    } => agreed.push((at.clone(), departs.clone(), *was, *now, because.clone())),
                    ChangeItem::Fill { fill, with, .. } => {
                        let box_id = match with {
                            Some(J::String(id)) => Some(id.clone()),
                            Some(J::Object(o)) if o.contains_key("format") => {
                                match serde_json::from_value::<BoxDoc>(J::Object(o.clone())) {
                                    Ok(b) => {
                                        let id = b.id.clone();
                                        touched_boxes.insert(id.clone());
                                        b2.insert(id.clone(), b);
                                        Some(id)
                                    }
                                    Err(e) => {
                                        problems.push(problem(
                                            &at,
                                            format!("the box document does not read: {e}"),
                                        ));
                                        None
                                    }
                                }
                            }
                            Some(J::Object(o)) => {
                                o.get("box").and_then(J::as_str).map(str::to_string)
                            }
                            _ => None,
                        };
                        let Some(box_id) = box_id else {
                            if with.is_none() || !problems.iter().any(|p| p.at == at) {
                                problems.push(problem(
                                    &at,
                                    format!("fill {fill} needs with: a box made in this set, as {{\"box\": id}}, or a box document"),
                                ));
                            }
                            continue;
                        };
                        if self.physics.blocks().get(fill).is_none() {
                            problems.push(problem(
                                &at,
                                format!("there is no block {fill} to give a new working"),
                            ));
                            continue;
                        }
                        lines.push(format!("Gave block {fill} the working of {box_id}."));
                        reach.push(format!("{fill}: {}", block_reach(fill)));
                        w2.insert(fill.clone(), box_id);
                        // The new working no longer reads the block's settings.
                        e2.settings.remove(fill);
                    }
                    ChangeItem::Attach {
                        attach,
                        starts,
                        to,
                        reads,
                        when,
                        sets,
                    } => {
                        let Some(d) = f2.get_mut(attach).filter(|d| d.id.starts_with("local."))
                        else {
                            problems.push(problem(
                                &at,
                                format!("{attach} is not a chain of your own; make one from it first, and attach that"),
                            ));
                            continue;
                        };
                        let when = match when.clone().map(serde_json::from_value).transpose() {
                            Ok(w) => w,
                            Err(e) => {
                                problems.push(problem(
                                    &at,
                                    format!("its condition does not read: {e}"),
                                ));
                                continue;
                            }
                        };
                        lines.push(crate::own_chains::attach(
                            d,
                            &crate::own_chains::AttachTo {
                                starts: starts.as_deref(),
                                to: to.as_deref(),
                                reads,
                                when: when.as_ref(),
                                sets,
                            },
                            &crate::ops::FactWords(facts.clone()),
                        ));
                    }
                    ChangeItem::Set {
                        set,
                        starts: Some(to),
                        ..
                    } => {
                        let Some(shipped) = base.flows.get(set).map(|x| x.2.clone()) else {
                            problems.push(problem(
                                &at,
                                format!("no pack below the campaign's provides a flow {set}"),
                            ));
                            continue;
                        };
                        let mut d = f2.get(set).cloned().unwrap_or_else(|| shipped.clone());
                        let said = to
                            .iter()
                            .map(|s| serde_json::from_value(s.clone()))
                            .collect::<Result<Vec<sse_flow::StartDoc>, _>>()
                            .map_err(|e| format!("its start does not read: {e}"))
                            .and_then(|to| {
                                crate::own_chains::restart(
                                    &mut d,
                                    &shipped.starts,
                                    to,
                                    &facts,
                                    &crate::ops::FactWords(facts.clone()),
                                )
                            });
                        match said {
                            Ok(line) => {
                                lines.push(line);
                                f2.insert(set.clone(), d);
                            }
                            Err(m) => problems.push(problem(&at, m)),
                        }
                    }
                    ChangeItem::Set {
                        set,
                        value: Some(value),
                        ..
                    } => {
                        let done = match crate::figures::block_figure(set) {
                            Some((block, _)) if block_not_yet(block).is_some() => {
                                Err(format!("{set}: {}", block_reach(block)))
                            }
                            Some((block, name)) => e2
                                .set_block(
                                    &below_blocks,
                                    &base,
                                    &crate::figures::Workings {
                                        given: w2
                                            .get(block)
                                            .and_then(|b| b2.get(b).or_else(|| base_boxes.get(b))),
                                        taken: &|id| {
                                            base.holder(id).is_some() || b2.contains_key(id)
                                        },
                                    },
                                    (block, name),
                                    *value,
                                )
                                .map(|got| match got {
                                    crate::figures::BlockSet::Setting(done) => done,
                                    crate::figures::BlockSet::Working(b, done) => {
                                        touched_boxes.insert(b.id.clone());
                                        w2.insert(block.to_string(), b.id.clone());
                                        b2.insert(b.id.clone(), *b);
                                        reach.push(format!("{block}: {}", block_reach(block)));
                                        done
                                    }
                                }),
                            None => e2.set_pack(&below, set, *value),
                        };
                        match done {
                            Ok(done) => {
                                lines.push(done.line);
                                for w in done.warns {
                                    if !warns.contains(&w) {
                                        warns.push(w);
                                    }
                                }
                            }
                            Err(m) => problems.push(problem(&at, m)),
                        }
                    }
                    ChangeItem::Rows { rows, put } => match s2.put(rows, put) {
                        Ok(said) => lines.extend(said),
                        Err(m) => problems.push(problem(&at, m)),
                    },
                    ChangeItem::Set { set, .. } => problems.push(problem(
                        &at,
                        format!("set {set} needs a value (a figure) or starts (a flow)"),
                    )),
                }
            }
            // The whole state after this set, checked as a load would.
            let mut others = base_boxes.clone();
            others.extend(b2.iter().map(|(k, v)| (k.clone(), v.clone())));
            for id in &touched_boxes {
                let b = &b2[id];
                let mut rest = others.clone();
                rest.remove(id);
                let taken = |x: &str| base.holder(x).is_some() || b2.contains_key(x);
                let (p, _, f) = box_check(b, &cx, &rest, base.holder(id), &taken);
                problems.extend(p.into_iter().map(|p| Problem {
                    at: format!("{id} {}", p.at),
                    says: p.says,
                }));
                fudges.extend(f);
            }
            if s2 != sheet {
                problems.extend(s2.problems().into_iter().map(|m| problem("rows", m)));
            }
            problems.extend(publisher_problems(&f2, stack));
            let kinds = with_own_kinds(&f2, &cx, &others);
            problems.extend(
                crate::own_chains::two_writers(
                    f2.values().chain(
                        base.flows
                            .iter()
                            .filter(|(id, _)| !f2.contains_key(*id))
                            .map(|(_, x)| &x.2),
                    ),
                )
                .into_iter()
                .map(|m| problem("sets", m)),
            );
            for (id, d) in f2.iter() {
                let bad = crate::own_chains::check(d, &facts, &kinds)
                    .into_iter()
                    .chain(sse_physics::starts::problems(d, &|f| facts.knows(f), false))
                    .chain(crate::tags::flow_wall(d, stack));
                problems.extend(bad.map(|m| problem(format!("{id} start"), m)));
            }
            // A pack's settings are read as a load reads them, once the set's
            // figures are all in: two ends of one span may move together.
            if e2.blocks_changed() && e2 != edits {
                problems.extend(
                    self.settings_problems(&e2, &below)
                        .into_iter()
                        .map(|m| problem("set", m)),
                );
            }
            // A new working or setting reaches every flow that runs the block,
            // so with one, every flow is compiled and checked against the library
            // as the set leaves it; without, only the flows it edits.
            let library = match self.library_with(&base, &w2, &others, &e2.settings) {
                Ok(l) => l,
                Err(ms) => {
                    problems.extend(ms.into_iter().map(|m| problem("fill", m)));
                    None
                }
            };
            let cx_set = Context {
                atoms: library.as_ref().unwrap_or(&self.atoms),
                kinds: &kinds,
                units: &stack.units,
            };
            let mut to_check: BTreeMap<&String, &FlowDoc> = f2.iter().collect();
            if !w2.is_empty() || !e2.settings.is_empty() {
                for (id, (_, _, d)) in &base.flows {
                    to_check.entry(id).or_insert(d);
                }
            }
            let mut checks = vec![];
            for (id, d) in to_check {
                match Flow::compile_with(d.clone(), &cx_set, &others) {
                    Err(es) => problems.extend(flow_problems(es).into_iter().map(|p| Problem {
                        at: format!("{id} {}", p.at),
                        says: p.says,
                    })),
                    Ok(f) => {
                        let (c, p) = check_moves(&f, &cx_set);
                        checks.extend(c);
                        problems.extend(p);
                    }
                }
            }
            // Confirmed departures: a check that moves to the value agreed
            // (within its own tolerance) is written into the built flow's
            // test; one that moves elsewhere keeps the set out; one that
            // does not move is not needed.
            for (at, d, was, now, because) in agreed {
                let hit = checks
                    .iter()
                    .position(|m| m.flow == d.flow && m.test == d.test && m.kind == d.kind);
                let Some(i) = hit else {
                    lines.push(format!(
                        "{}: check {} of {} does not move, so its departure is not needed and is left out",
                        d.flow, d.test, d.kind
                    ));
                    continue;
                };
                let m = &checks[i];
                match m.now {
                    Some(got) if (got - now).abs() <= m.tol => {
                        let doc = f2.entry(d.flow.clone()).or_insert_with(|| {
                            base.flows
                                .get(&d.flow)
                                .map(|x| x.2.clone())
                                .expect("a moved check is of a flow in the stack")
                        });
                        if let Some(e) = doc
                            .tests
                            .iter_mut()
                            .find(|t| t.name == d.test)
                            .and_then(|t| t.expect.get_mut(&d.kind))
                        {
                            e.value = now;
                        }
                        let source = base.flows.get(&d.flow).map_or("", |x| x.0.as_str());
                        let why = because
                            .as_deref()
                            .map(|b| format!(" ({b})"))
                            .unwrap_or_default();
                        let words = format!(
                            "departs from {source}'s check that {} gives {} = {was}: it now gives {now}{why}",
                            d.test, d.kind
                        );
                        lines.push(format!("{}: {words}.", d.flow));
                        fudges.push(format!(
                            "{} {words}, so it goes on the pack's fudge list",
                            d.flow
                        ));
                        // A later set departing from the same check again replaces the
                        // earlier row (one fudge per check), which keeps what the shipped
                        // check stood for.
                        let id = format!("departs.{}.{}.{}", d.flow, d.test, d.kind);
                        let mut stands =
                            format!("{source}'s check that {} gives {} = {was}", d.test, d.kind);
                        if let Some(k) = d2.iter().position(|x| x["id"] == id.as_str()) {
                            if let Some(s) = d2[k]["stands_in_for"].as_str() {
                                stands = s.to_string();
                            }
                            d2.remove(k);
                        }
                        d2.push(json!({
                            "id": id,
                            "what": format!("{} expects {} = {now} for {}{why}", d.flow, d.kind, d.test),
                            "stands_in_for": stands,
                            "flows": [d.flow],
                        }));
                        checks.remove(i);
                    }
                    got => problems.push(problem(
                        &at,
                        format!(
                            "the departure you agreed gave {now}; it now gives {}",
                            got.map_or("no value".to_string(), |g| g.to_string())
                        ),
                    )),
                }
            }
            let applies = problems.is_empty() && checks.is_empty();
            if has_draft && sets.len() == adopted.len() {
                preview = Some((f2.clone(), b2.clone(), w2.clone(), e2.settings.clone()));
            }
            if applies {
                (flows, made, filled, departed, edits) = (f2, b2, w2, d2, e2);
                sheet = s2;
            }
            sets.push(SetReport {
                said: set.said.clone(),
                by: set.by.clone(),
                applies,
                lines,
                problems,
                checks,
                fudges,
                reach,
                warns,
            });
        }
        let ok = if has_draft {
            sets.last().is_some_and(|s| s.applies)
        } else {
            sets.iter().all(|s| s.applies)
        };
        let mut pack_problems = vec![];
        let pack = (!flows.is_empty() || !made.is_empty() || !filled.is_empty() || !edits.is_empty() || !sheet.is_empty()).then(|| {
            // A chain of one's own replaces nothing.
            let replaces: Vec<J> = flows
                .keys()
                .filter_map(|id| {
                    let (p, v, _) = base.flows.get(id)?;
                    Some(json!({"flow": id, "pack": p, "range": format!("^{v}")}))
                })
                .collect();
            let mut provides = json!({"flows": flows.values().collect::<Vec<_>>()});
            let own: Vec<_> = {
                let mut bx = base_boxes.clone();
                bx.extend(made.clone());
                with_own_kinds(&flows, &cx, &bx)
                    .into_iter()
                    .filter(|(k, _)| flows.values().any(|f| f.publishes.iter().any(|p| p.kind == *k)) && k.starts_with("local."))
                    .map(|(_, k)| k)
                    .collect()
            };
            if !own.is_empty() {
                provides["quantity_kinds"] = json!(own);
            }
            if !made.is_empty() {
                provides["boxes"] = json!(made.values().collect::<Vec<_>>());
            }
            let mut extra = json!({});
            if !departed.is_empty() {
                extra["fudges"] = json!(departed);
            }
            // A block's entry: its new working, or its new settings.
            let mut blocks: BTreeMap<&String, J> = BTreeMap::new();
            for (block, b) in &filled {
                blocks.insert(block, json!({"id": block, "working": {"box": b}}));
            }
            for (block, settings) in &edits.settings {
                blocks
                    .entry(block)
                    .or_insert_with(|| json!({"id": block}))["settings"] = json!(settings);
            }
            if !blocks.is_empty() {
                provides["blocks"] = json!(blocks
                    .into_iter()
                    .map(|(block, mut e)| {
                        // From whoever changed it last below the campaign.
                        let from = below
                            .iter()
                            .rev()
                            .find(|p| p.provides.blocks.iter().any(|x| &x.id == block))
                            .map_or(sse_physics::SHIPPED_BY, |p| p.id.as_str());
                        let range = base
                            .packs
                            .get(from)
                            .map(|v| format!("^{v}"))
                            .unwrap_or_else(|| "*".into());
                        e["replaces"] = json!({"pack": from, "range": range});
                        e
                    })
                    .collect::<Vec<_>>());
            }
            // One campaign pack (design ruling, 7 Dec): the sets' physics is
            // built into the campaign's own pack as it is saved; a physics
            // entry the saved pack already holds and a set also writes is
            // refused, naming both.
            let mut built = campaign.clone().unwrap_or_else(|| {
                let mut p = json!({
                    "format": "sse.pack/2",
                    "id": DRAFT_PACK,
                    "version": "0.1.0",
                    "kind": ["physics"],
                    "licence": "Apache-2.0",
                });
                if let Some(r) = &base.kernel_range {
                    p["kernel_range"] = json!(r);
                }
                p
            });
            let held = |list: &J, key: &str, id: &str| {
                list.as_array()
                    .is_some_and(|xs| xs.iter().any(|x| x[key].as_str() == Some(id)))
            };
            let mut clash = |what: &str, id: &str| {
                pack_problems.push(problem(
                    "campaign",
                    format!(
                        "the campaign's pack already holds {what} {id}, and the adopted sets also write it; physics enters the pack only through sets, so take it out of the saved pack"
                    ),
                ))
            };
            for r in replaces.iter() {
                let id = r["flow"].as_str().unwrap_or("");
                if held(&built["replaces"], "flow", id) || held(&built["provides"]["flows"], "id", id) {
                    clash("the flow", id);
                }
            }
            for (key, list) in [("boxes", &provides["boxes"]), ("blocks", &provides["blocks"])] {
                for x in list.as_array().into_iter().flatten() {
                    let id = x["id"].as_str().unwrap_or("");
                    if held(&built["provides"][key], "id", id) {
                        clash(if key == "boxes" { "the box" } else { "the block edit" }, id);
                    }
                }
            }
            // The edited settings blocks, and by-id things beside the ones the
            // campaign's pack already holds.
            let (settings, over) = edits.provides(&below);
            if !settings.is_empty() && !built["provides"]["other"].is_object() {
                if !built["provides"].is_object() {
                    built["provides"] = json!({});
                }
                built["provides"]["other"] = json!({});
            }
            for (key, block) in settings {
                let clashes = crate::figures::lay(&mut built["provides"]["other"], &key, block);
                if clashes {
                    clash("the settings", &key);
                }
            }
            // Index only when there is something to add: indexing a missing
            // key writes a null, which a pack does not read.
            let append = |at: &mut J, key: &str, more: &J| {
                if let Some(more) = more.as_array().filter(|m| !m.is_empty()) {
                    if !at[key].is_array() {
                        at[key] = json!([]);
                    }
                    at[key].as_array_mut().expect("array").extend(more.iter().cloned());
                }
            };
            append(&mut built, "replaces", &json!(replaces));
            append(&mut built, "replaces", &json!(over));
            if !built["provides"].is_object() {
                built["provides"] = json!({});
            }
            for key in ["quantity_kinds", "flows", "boxes", "blocks"] {
                let more = provides.get(key).cloned().unwrap_or(J::Null);
                append(&mut built["provides"], key, &more);
            }
            for (table, rows) in &sheet.rows {
                if !built["provides"]["reference"].is_object() {
                    built["provides"]["reference"] = json!({});
                }
                append(&mut built["provides"]["reference"], table, &json!(rows));
            }
            let more = extra.get("fudges").cloned().unwrap_or(J::Null);
            append(&mut built, "fudges", &more);
            built
        });
        // The values preview the draft; a draft that does not compile is
        // said in its set's problems, and the values show the sets that apply.
        let inputs = inputs.unwrap_or_default();
        let applied = (flows, made, filled, edits.settings);
        let values = match preview.map(|p| self.values_for(&base, &p, &inputs, &given)) {
            Some(Ok(v)) => v,
            _ => self.values_for(&base, &applied, &inputs, &given)?,
        };
        Ok(Response::ChangesTried {
            ok: ok && pack_problems.is_empty(),
            problems: pack_problems,
            sets,
            pack,
            values,
        })
    }

    /// Each flow in `inputs`: its published values on the base and with
    /// `state` (the campaign's flows, boxes and new workings).
    #[allow(clippy::type_complexity)]
    fn values_for(
        &self,
        base: &BasePhysics,
        state: &(
            BTreeMap<String, FlowDoc>,
            BTreeMap<String, BoxDoc>,
            BTreeMap<String, String>,
            BTreeMap<String, BTreeMap<String, f64>>,
        ),
        inputs: &BTreeMap<String, BTreeMap<String, InputSpec>>,
        given: &crate::WorldGiven,
    ) -> Result<Vec<FlowValues>, Response> {
        let (flows, made, filled, settings) = state;
        let (stack, _) = self.stack.as_ref().expect("checked");
        let cx = Context {
            atoms: &self.atoms,
            kinds: &stack.kinds,
            units: &stack.units,
        };
        let base_boxes = base.box_docs();
        let mut values = vec![];
        let mut all = base_boxes.clone();
        all.extend(made.iter().map(|(k, v)| (k.clone(), v.clone())));
        let library = self
            .library_with(base, filled, &all, settings)
            .ok()
            .flatten();
        let kinds = with_own_kinds(flows, &cx, &all);
        let cx_after = Context {
            atoms: library.as_ref().unwrap_or(&self.atoms),
            kinds: &kinds,
            units: &stack.units,
        };
        for (flow, spec) in inputs {
            let flow = flow.clone();
            // A chain of one's own has nothing below it to compare with.
            let below = base.flows.get(&flow).map(|x| &x.2);
            let Some(b) = below.or_else(|| flows.get(&flow)) else {
                return Err(err(
                    "unknown_flow",
                    format!("no flow {flow:?} below the campaign's pack"),
                ));
            };
            let compile = |d: &FlowDoc, bx: &BTreeMap<String, BoxDoc>, cx: &Context| {
                Flow::compile_with(d.clone(), cx, bx).map_err(|es| {
                    err(
                        "bad_flow",
                        format!(
                            "{flow} does not compile: {}",
                            es.iter()
                                .map(|e| e.to_string())
                                .collect::<Vec<_>>()
                                .join("; ")
                        ),
                    )
                })
            };
            let before = below.map(|b| compile(b, &base_boxes, &cx)).transpose()?;
            let after_doc = flows.get(&flow).unwrap_or(b);
            let after = compile(after_doc, &all, &cx_after)?;
            if wants(&after, Some(spec), given) {
                continue;
            }
            // A flow the sets edit is read by derive and explain only; one
            // they leave alone moves only through a new working, which the
            // kernel runs wherever it runs the block.
            // A flow carried only for a confirmed departure (its own test's
            // expectation) is not an edit of its working.
            let edited = flows.get(&flow).is_some_and(|d| {
                let (mut x, mut y) = (d.clone(), b.clone());
                x.tests.clear();
                y.tests.clear();
                x != y
            });
            let through: Vec<String> = filled
                .keys()
                .chain(settings.keys())
                .map(|b| format!("{b}: {}", block_reach(b)))
                .collect();
            let reach = |k: &str| {
                if below.is_none() {
                    "Your own quantity: shown on the card of each thing it starts for".into()
                } else if after_doc
                    .starts
                    .iter()
                    .any(|s| s.at == sse_physics::starts::CRAFT_DRAWN)
                {
                    // SF1: the picture reads this flow itself, each time.
                    "Follows: every craft with a face is drawn from it".into()
                } else if after_doc
                    .starts
                    .iter()
                    .any(|s| s.at == sse_physics::starts::CRAFT_FILMED)
                {
                    "Follows: the next film of a landing is cut by it".into()
                } else if edited || through.is_empty() {
                    reach_of(k)
                } else {
                    through.join("; ")
                }
            };
            values.push(FlowValues {
                values: self.before_after(
                    before.as_ref(),
                    &cx,
                    &after,
                    &cx_after,
                    (spec, given),
                    &reach,
                )?,
                flow,
            });
        }
        Ok(values)
    }

    /// Why the kernel could not read the packs' settings with these edits, as
    /// a load of the built pack would find.
    fn settings_problems(
        &self,
        edits: &crate::figures::Edits,
        below: &[&sse_pack::PackManifest],
    ) -> Vec<String> {
        let (other, replaces) = edits.provides(below);
        let draft = json!({
            "format": "sse.pack/2",
            "id": DRAFT_PACK,
            "version": "0.1.0",
            "kind": ["physics"],
            "licence": "Apache-2.0",
            "provides": {"other": other},
            "replaces": replaces,
        });
        let draft = match sse_pack::PackManifest::from_json(&draft.to_string()) {
            Ok(d) => d,
            Err(e) => return vec![format!("the edited settings do not read: {e}")],
        };
        let packs: Vec<sse_pack::PackManifest> = below
            .iter()
            .map(|p| (*p).clone())
            .chain([draft.clone()])
            .collect();
        let trial = std::sync::Arc::new(sse_physics::Physics::build_with(
            &packs,
            None,
            self.physics.sheet().clone(),
            self.physics.flows().clone(),
            self.physics.blocks().clone(),
        ));
        let _in_force = sse_physics::Scope::new(&trial);
        crate::settings_door::refusals(&trial, &[draft])
            .into_iter()
            .map(|i| {
                i.message
                    .split(" Load the stack without")
                    .next()
                    .unwrap_or_default()
                    .to_string()
            })
            .collect()
    }

    /// The kernel's blocks with `settings` changed and `fills` (block to box
    /// id) given new workings from `boxes`, on the library below the campaign's pack;
    /// None when that is the library in force (no fills, and the campaign's
    /// pack in force gives no block a new working). With no fills but a
    /// campaign pack in force that does, the library below: sets are always
    /// tried on the base, so withdrawing the set that gave a working takes it
    /// away.
    fn library_with(
        &self,
        base: &BasePhysics,
        fills: &BTreeMap<String, String>,
        boxes: &BTreeMap<String, BoxDoc>,
        settings: &BTreeMap<String, BTreeMap<String, f64>>,
    ) -> Result<Option<sse_flow::AtomRegistry>, Vec<String>> {
        if fills.is_empty() && settings.is_empty() {
            return Ok(base
                .blocks
                .as_ref()
                .filter(|b| !std::sync::Arc::ptr_eq(b, self.physics.blocks()))
                .map(|b| crate::kernel_atoms_in_force(b)));
        }
        let (stack, _) = self.stack.as_ref().expect("checked");
        let mut below = base
            .blocks
            .clone()
            .unwrap_or_else(|| self.physics.blocks().clone());
        if !settings.is_empty() {
            below = std::sync::Arc::new(below.with_settings(settings)?);
        }
        if fills.is_empty() {
            return Ok(Some(crate::kernel_atoms_in_force(&below)));
        }
        let wanted: Vec<(String, String)> =
            fills.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        let b = below.with_workings(
            &wanted,
            &stack.kinds,
            &stack.units,
            boxes,
            &crate::kernel_blocks,
        )?;
        Ok(Some(crate::kernel_atoms_in_force(&b)))
    }

    /// Each kind either flow publishes, worked out from the same inputs:
    /// `before` under `cx_b`, `after` under `cx_a` (a library with new
    /// workings, say). `reach` says, per kind, whether the world's own fact
    /// follows.
    #[allow(clippy::too_many_arguments)]
    fn before_after(
        &self,
        before: Option<&Flow>,
        cx_b: &Context,
        after: &Flow,
        cx_a: &Context,
        (spec, given): (&BTreeMap<String, InputSpec>, &crate::WorldGiven),
        reach: &dyn Fn(&str) -> String,
    ) -> Result<Vec<ValueChange>, Response> {
        let units = &self.stack.as_ref().expect("checked").0.units;
        let run = |f: &Flow, cx: &Context| -> Result<BTreeMap<String, (f64, String)>, Response> {
            let (ins, typed) = self.flow_inputs(f, spec, units, given)?;
            let ev = f
                .eval_with(cx, &ins, &typed, &sse_flow::Env::empty())
                .map_err(|e| err("eval", e.to_string()))?;
            Ok(f.published_kinds()
                .filter_map(|k| {
                    ev.published(k)
                        .map(|q| (k.to_string(), (q.value, q.dim.to_string())))
                })
                .collect())
        };
        let b = match before {
            Some(f) => run(f, cx_b)?,
            None => BTreeMap::new(),
        };
        let a = run(after, cx_a)?;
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
                reach: reach(k),
                before: b.get(k).map(|x| x.0),
                after: a.get(k).map(|x| x.0),
            })
            .collect())
    }
}

// ------------------------------------------------------------ change sets

/// The physics below the campaign's own pack, kept at each load: the flow
/// each lower pack provides (the topmost provider of each id) and their
/// boxes. `campaign.physics` is built from this plus the adopted sets, so
/// a set is always applied to the base, never to an earlier build of the
/// campaign pack.
#[derive(Default, Debug)]
pub struct BasePhysics {
    /// Flow id to (pack, pack version, flow).
    pub flows: BTreeMap<String, (String, String, FlowDoc)>,
    /// Box id to (pack, box).
    pub boxes: BTreeMap<String, (String, BoxDoc)>,
    /// The kernel range of the top pack below that names one, for the built pack (an optional label).
    pub kernel_range: Option<String>,
    /// Each pack below and its version, for a block edit's `replaces`.
    pub packs: BTreeMap<String, String>,
    /// The block library of the packs below (the library in force when the
    /// campaign's pack gives no block a new working), set by the loader.
    pub blocks: Option<std::sync::Arc<sse_physics::Blocks>>,
    /// Formula block id to (pack, its entry in the pack's formulas), so a
    /// shipped block can be opened as a form; the floor's when no pack
    /// below carries formulas.
    pub formulas: BTreeMap<String, (String, J)>,
}

impl BasePhysics {
    pub fn from_packs(ms: &[sse_pack::PackManifest]) -> Self {
        let mut b = BasePhysics::default();
        for m in ms.iter().filter(|m| !is_campaign_pack(&m.id)) {
            for f in &m.provides.flows {
                b.flows
                    .insert(f.id.clone(), (m.id.clone(), m.version.clone(), f.clone()));
            }
            for x in &m.provides.boxes {
                b.boxes.insert(x.id.clone(), (m.id.clone(), x.clone()));
            }
            if m.kernel_range.is_some() {
                b.kernel_range = m.kernel_range.clone();
            }
            b.packs.insert(m.id.clone(), m.version.clone());
            for fam in &m.provides.formulas {
                let Ok(fam) = serde_json::to_value(fam) else {
                    continue;
                };
                for a in fam["atoms"].as_array().into_iter().flatten() {
                    if let Some(id) = a["id"].as_str() {
                        b.formulas.insert(id.to_string(), (m.id.clone(), a.clone()));
                    }
                }
            }
        }
        if b.formulas.is_empty() {
            for (_, fam) in sse_atoms::formulas::files() {
                for a in fam["atoms"].as_array().into_iter().flatten() {
                    if let Some(id) = a["id"].as_str() {
                        b.formulas.insert(
                            id.to_string(),
                            (sse_physics::SHIPPED_BY.to_string(), a.clone()),
                        );
                    }
                }
            }
        }
        b
    }

    /// A flow's starts as the packs below the campaign's have them.
    pub(crate) fn starts_of(&self, flow: &str) -> Option<&Vec<sse_flow::StartDoc>> {
        self.flows.get(flow).map(|x| &x.2.starts)
    }

    fn box_docs(&self) -> BTreeMap<String, BoxDoc> {
        self.boxes
            .iter()
            .map(|(k, (_, b))| (k.clone(), b.clone()))
            .collect()
    }

    /// The pack in the stack that holds `id`, as a flow or a box.
    fn holder(&self, id: &str) -> Option<&str> {
        self.flows
            .get(id)
            .map(|f| f.0.as_str())
            .or_else(|| self.boxes.get(id).map(|b| b.0.as_str()))
    }
}

/// One of a flow's own checks that no longer holds, with what it expected
/// and what it now gives. Never re-based silently (design 6.3).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct CheckMove {
    pub flow: String,
    pub test: String,
    pub kind: String,
    pub expected: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub now: Option<f64>,
    /// The check's own tolerance, in its unit.
    pub tol: f64,
    pub says: String,
    /// The `departs` item that confirms this move, ready to add to a set
    /// with one confirm (design 6.3); absent when the change gives no value.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "unknown")]
    pub departs: Option<J>,
}

/// Which inherited check a departure is about: the flow, the test by its
/// name, and the kind it checks.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct DepartsRef {
    pub flow: String,
    pub test: String,
    pub kind: String,
}

/// One change to the physics as a person or Orac drafts it and adopts it
/// as one (`sse.changes/1`; block editing design 7.1).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct ChangeSet {
    /// `sse.changes/1`; taken as that when left out.
    #[serde(default)]
    #[ts(optional)]
    pub format: Option<String>,
    /// The words on the list ("Correct bare-world warmth by starlight").
    pub said: String,
    /// `gm`, `orac` or a seat.
    #[serde(default)]
    pub by: String,
    pub items: Vec<ChangeItem>,
}

/// One item of a change set, told apart by its first field.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
#[serde(untagged)]
pub enum ChangeItem {
    /// A block to make: `make: "block"` from a form, `make: "box"` from a
    /// box document. A block of an id an earlier set made is its revision.
    Make {
        make: String,
        #[serde(default)]
        #[ts(optional)]
        form: Option<Box<BlockForm>>,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        doc: Option<J>,
        /// `make: "number"`: a Number made on its own.
        #[serde(default)]
        #[ts(optional)]
        number: Option<Box<NumberForm>>,
        /// `make: "table"`: a Table made on its own.
        #[serde(default)]
        #[ts(optional)]
        table: Option<Box<TableForm>>,
        /// `make: "chain"`: a chain of one's own, copied from a flow or run
        /// on one block (or its whole flow document as `doc`). It publishes
        /// quantities of its own, and starts nowhere until it is attached.
        #[serde(default)]
        #[ts(optional)]
        chain: Option<crate::own_chains::ChainForm>,
    },
    /// Edits to a flow, as a list, applied to it as the sets so far left it.
    Flow { flow: String, edits: Vec<FlowEdit> },
    /// The GM (or Orac) confirms that one inherited check departs: the
    /// check of `kind` in the flow's test, from `was` to `now` (design 6.3).
    /// It applies only if the value under the whole set equals `now` within
    /// the test's own tolerance. The new expectation is written only in the
    /// built pack; the base pack's test is untouched, and withdrawing the
    /// set restores it.
    Departs {
        departs: DepartsRef,
        was: f64,
        now: f64,
        #[serde(default)]
        #[ts(optional)]
        because: Option<String>,
    },
    /// Give a block a new working, keeping its contract (ER3c): `with` is
    /// `{"box": id}` for a box made in this set or an earlier one, or a box
    /// document. It runs wherever the kernel runs the block. `from` is the
    /// fingerprint of the working it was written against.
    Fill {
        fill: String,
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        with: Option<J>,
        #[serde(default)]
        #[ts(optional)]
        from: Option<String>,
    },
    /// Say what starts a chain of one's own (CT2): a start point, the kind
    /// of thing it runs for, and which of that thing's facts feed it. A
    /// second one of the same chain replaces the first.
    Attach {
        /// The chain (`local.<name>`).
        attach: String,
        /// A start point of the one list (`flow_starts`); left out, each
        /// time a system's page is built.
        #[serde(default)]
        #[ts(optional)]
        starts: Option<String>,
        /// `star`, `planet`, `moon`, `world` (a planet or a moon) or `any`.
        #[serde(default)]
        #[ts(optional)]
        to: Option<String>,
        /// Input name to the fact it reads, where that is not the input's
        /// own kind: `body.mass`, or `parent.body.mass` of what it circles.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        #[ts(as = "Option<BTreeMap<String, String>>", optional)]
        reads: BTreeMap<String, String>,
        /// Only where this condition over its facts holds:
        /// `{"if": "range", "field": "body.mass", "above": 1e24}`.
        #[serde(default)]
        #[ts(optional, type = "unknown")]
        when: Option<J>,
        /// A quantity it publishes to the fact it sets, in place of the
        /// value the kernel works out: `{"albedo": "body.albedo"}`. Only
        /// from `world.resolved`.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        #[ts(as = "Option<BTreeMap<String, String>>", optional)]
        sets: BTreeMap<String, String>,
    },
    /// CT3b: give a shipped flow (`set`) other starts, in place of the ones it
    /// has: the same start point with another condition, or the point where a
    /// world's facts are worked out. Each is a start point's id, or
    /// `{"at", "when", "gives"}` as a flow document writes it.
    ///
    /// Or, with `value` (FG1), change one figure: `set` is an id from the
    /// `figures` op, a number in a pack's settings
    /// (`weather_formations/tropical.per_year_earth`) or in a block
    /// (`block:<block>/<name>`), and `value` is in the figure's own unit.
    Set {
        set: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "Array<unknown>")]
        starts: Option<Vec<J>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        value: Option<f64>,
    },
    /// ND5: rows for the data sheet, so what a new step reads comes and goes
    /// with it: `rows` is a table of the sheet (`substances`, `sources` and
    /// the like), `put` its rows, written as a pack's `reference` writes them.
    /// A row of an id the sheet has already adds to it, property by property.
    Rows {
        rows: String,
        #[ts(type = "Array<unknown>")]
        put: Vec<J>,
    },
}

/// The data sheet below the campaign's own pack, and the rows the change sets
/// put on it.
#[derive(Clone, PartialEq)]
struct SheetRows {
    below: Vec<(String, J)>,
    rows: BTreeMap<String, Vec<J>>,
}

impl SheetRows {
    fn over(below: &[&sse_pack::PackManifest]) -> Self {
        let own = below.iter().filter(|p| !p.provides.reference.is_empty());
        Self {
            below: own
                .map(|p| (p.id.clone(), json!(p.provides.reference)))
                .collect(),
            rows: BTreeMap::new(),
        }
    }

    fn is_empty(&self) -> bool {
        self.rows.is_empty()
    }

    /// The row of `id` as the sheet and the sets so far have it: each place
    /// that writes it, the sheet's first.
    fn held<'a>(&'a self, table: &'a str, id: &'a str) -> impl Iterator<Item = &'a J> {
        let below = self
            .below
            .iter()
            .filter_map(move |(_, r)| r[table].as_array());
        below
            .chain(self.rows.get(table))
            .flatten()
            .filter(move |r| r["id"].as_str() == Some(id))
    }

    /// Put rows on a table, said in words: what is new and what it takes the
    /// place of.
    fn put(&mut self, table: &str, put: &[J]) -> Result<Vec<String>, String> {
        if put.is_empty() {
            return Err(format!("rows {table}: put needs at least one row"));
        }
        let mut said = vec![];
        for row in put {
            let id = row["id"]
                .as_str()
                .filter(|s| !s.is_empty())
                .ok_or_else(|| format!("rows {table}: every row needs an id"))?;
            let before: Vec<&J> = self.held(table, id).collect();
            if before.is_empty() {
                said.push(format!("Data sheet, {table}: added {id}."));
            } else {
                let (mut new, mut over) = (vec![], vec![]);
                for (k, v) in row
                    .as_object()
                    .into_iter()
                    .flatten()
                    .filter(|x| x.0 != "id")
                {
                    let parts: Vec<String> = match v.as_object() {
                        // A property group: each property in it is its own.
                        Some(o) if !o.contains_key("v") && !o.contains_key("fit") => {
                            o.keys().map(|p| format!("/{k}/{p}")).collect()
                        }
                        _ => vec![format!("/{k}")],
                    };
                    for at in parts {
                        let had = before.iter().any(|b| b.pointer(&at).is_some());
                        let name = at[1..].replace('/', ".");
                        if had { &mut over } else { &mut new }.push(name);
                    }
                }
                let what = [("adds", new), ("replaces", over)]
                    .into_iter()
                    .filter(|(_, l)| !l.is_empty())
                    .map(|(w, l)| format!("{w} {}", l.join(", ")))
                    .collect::<Vec<_>>();
                said.push(format!("Data sheet, {table}: {id} {}.", what.join("; ")));
            }
            let mine = self.rows.entry(table.to_string()).or_default();
            mine.push(row.clone());
        }
        Ok(said)
    }

    /// What the sheet's own load says is wrong with them.
    fn problems(&self) -> Vec<String> {
        let mut all = self.below.clone();
        all.push(("this change".to_string(), json!(self.rows)));
        sse_reference::Reference::from_json(&all)
            .err()
            .unwrap_or_default()
    }
}

/// One set as `try_changes` found it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct SetReport {
    pub said: String,
    pub by: String,
    /// It applies: it is in the built pack.
    pub applies: bool,
    /// Each change, in words.
    pub lines: Vec<String>,
    pub problems: Vec<Problem>,
    /// Checks of the flows it edits that no longer hold.
    pub checks: Vec<CheckMove>,
    /// Its fitted and assumed numbers and tables, for the fudge list.
    pub fudges: Vec<String>,
    /// Each block it gives a new working: "Follows" or "Does not reach
    /// yet: " and the reason, for the kernel's own working of it.
    pub reach: Vec<String>,
    /// What a person should know before adopting it: a figure whose change
    /// redraws what generated places hold or when things happened, or one
    /// outside its usual span (FG1). It never keeps the set out.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<String>>", optional)]
    pub warns: Vec<String>,
}

/// One flow's published values before any set and after them all.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, TS)]
pub struct FlowValues {
    pub flow: String,
    pub values: Vec<ValueChange>,
}

/// A test's expectation of a kind the flow no longer publishes can never
/// pass: it is taken out, and a test left expecting nothing goes.
fn drop_gone_checks(d: &mut FlowDoc) -> Vec<String> {
    let published: BTreeSet<String> = d.publishes.iter().map(|p| p.kind.clone()).collect();
    let mut dropped = vec![];
    d.tests.retain_mut(|t| {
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
            dropped.push(format!(
                "{} is removed: it checked only what the flow no longer publishes",
                t.name
            ));
            false
        } else {
            dropped.push(format!("{} no longer checks {}", t.name, gone.join(", ")));
            true
        }
    });
    dropped
}

/// Each of the flow's own checks that no longer holds, as a load would run
/// them (`Flow::run_tests`), but with the numbers kept apart.
fn check_moves(f: &Flow, cx: &Context) -> (Vec<CheckMove>, Vec<Problem>) {
    let (mut moves, mut problems) = (vec![], vec![]);
    let id = &f.doc.id;
    for t in &f.doc.tests {
        let ev = match f.run_case(cx, &t.inputs) {
            Ok(e) => e,
            Err(es) => {
                for e in es {
                    problems.push(problem(
                        format!("{id} check {}", t.name),
                        format!("check {} cannot run: {}", t.name, plain(&e)),
                    ));
                }
                continue;
            }
        };
        for (kind, ex) in &t.expect {
            let now = ev.published(kind).and_then(|q| match &ex.unit {
                Some(u) => cx.units.to(q, u).ok(),
                None => Some(q.value),
            });
            if now.is_some_and(|g| (g - ex.value).abs() <= ex.tol) {
                continue;
            }
            let unit = ex
                .unit
                .as_deref()
                .map(|u| format!(" {u}"))
                .unwrap_or_default();
            let says = match now {
                Some(g) => format!(
                    "{id} checks that {} gives {kind} = {}{unit}; with this change it is {g}{unit}",
                    t.name, ex.value
                ),
                None => format!(
                    "{id} checks {kind} for {}, which this change no longer gives",
                    t.name
                ),
            };
            moves.push(CheckMove {
                flow: id.clone(),
                test: t.name.clone(),
                kind: kind.clone(),
                expected: ex.value,
                now,
                tol: ex.tol,
                says,
                departs: now.map(|n| {
                    json!({"departs": {"flow": id, "test": t.name, "kind": kind}, "was": ex.value, "now": n})
                }),
            });
        }
    }
    (moves, problems)
}

/// The stack's quantity kinds with the ones `flows` bring of their own. The
/// campaign's own in force are left out first: a revised chain may publish
/// another dimension.
fn with_own_kinds(
    flows: &BTreeMap<String, FlowDoc>,
    cx: &Context,
    boxes: &BTreeMap<String, BoxDoc>,
) -> BTreeMap<String, sse_core::QuantityKind> {
    let mut kinds = cx.kinds.clone();
    kinds.retain(|k, _| {
        !flows
            .keys()
            .any(|id| id.starts_with("local.") && k.starts_with(&format!("{id}.")))
    });
    for d in flows.values().filter(|d| d.id.starts_with("local.")) {
        let own = crate::own_chains::new_kinds(
            d,
            &Context {
                atoms: cx.atoms,
                kinds: &kinds,
                units: cx.units,
            },
            boxes,
        );
        kinds.extend(own.into_iter().map(|k| (k.id.clone(), k)));
    }
    kinds
}

/// One publisher per (hook, kind): each edited flow's publishes against
/// the stack's, where the publisher is a flow these edits do not replace,
/// and against each other. (An unknown kind is the compiler's to say.)
fn publisher_problems(
    edited: &BTreeMap<String, FlowDoc>,
    stack: &sse_pack::ResolvedStack,
) -> Vec<Problem> {
    let mut out = vec![];
    let mut mine: BTreeMap<(String, String), String> = BTreeMap::new();
    for (id, d) in edited {
        for p in &d.publishes {
            let key = (d.hook.clone(), p.kind.clone());
            if let Some(other) = stack.publishers.get(&key) {
                if other.flow != *id && !edited.contains_key(&other.flow) {
                    out.push(problem(
                        format!("{id} publishes"),
                        format!(
                            "{} would come from two places: {id} and {} (from {}). Replace the first, or publish yours as another kind",
                            p.kind, other.flow, other.pack
                        ),
                    ));
                }
            }
            if let Some(other) = mine.insert(key, id.clone()) {
                out.push(problem(
                    format!("{id} publishes"),
                    format!("{} would come from two places: {id} and {other}", p.kind),
                ));
            }
        }
    }
    out
}

/// A box's problems as a load would find them, its face, and its fudges.
/// `holder` names a pack other than the campaign's that already has the id.
fn box_check(
    b: &BoxDoc,
    cx: &Context,
    others: &BTreeMap<String, BoxDoc>,
    holder: Option<&str>,
    taken: &dyn Fn(&str) -> bool,
) -> (Vec<Problem>, Option<NodeFace>, Vec<String>) {
    let mut problems = vec![];
    let mut face = None;
    if let Some(m) = id_problem(&b.id) {
        problems.push(problem("id", m));
    } else if let Some(owner) = holder {
        problems.push(problem(
            "id",
            format!(
                "{} is already a block or flow in {owner}. A free name is {}",
                b.id,
                free_name(&b.id, taken)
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
    match boxes::box_decl(b, cx, others) {
        Err(es) => problems.extend(flow_problems(es)),
        Ok(d) => {
            for m in boxes::run_box_tests(b, cx, others) {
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
                    .and_then(|n| n.config.as_ref()?.get("name")?.as_str().map(str::to_string)),
                inputs: port_faces(&d.inputs, &none),
                outputs: port_faces(&d.outputs, &none),
            });
        }
    }
    (problems, face, fudges_of(&b.nodes))
}

/// The fitted and assumed Model numbers and Tables among `nodes`, in words.
fn fudges_of(nodes: &[NodeDoc]) -> Vec<String> {
    let mut fudges = vec![];
    for n in nodes {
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
    fudges
}
