//! The repeat box (package RB1; design
//! `sse4/designs/SSE4-physics-debt-and-repeat-blocks.md` section 3, accepted
//! by Alex 15 Dec 2026 23:18 UTC).
//!
//! A block holds one formula and cannot loop, which is why laws that sit
//! inside a loop over a map, a march along a path or a settle to a steady
//! state were written in Rust. A repeat box runs one block (the **law**,
//! which can be a formula, a GM's working or a box of blocks) over a loop
//! that is shared plumbing, written once here. The physics stays in the
//! block, where the block editor reaches it; the loop's shape (what it runs
//! over, its stopping rule, how each port is fed) is a document in a pack,
//! under the `provides.other` key `repeats`, so it is editable too.
//!
//! ```json
//! { "id": "sse.example.sea_field", "law": "sse.example.sea_cell",
//!   "over": "cells",
//!   "until": { "settled": "t_sea", "within": 0.01, "most_rounds": 200 },
//!   "inputs": {
//!     "t_air":   { "each": "t_air" },
//!     "lambda":  { "whole": "lambda" },
//!     "around":  { "neighbours": { "of": "t_sea", "rule": "upstream" } },
//!     "inflow":  { "carried": { "from": "outflow", "start": "inflow0" } },
//!     "basin":   { "gather": { "op": "mean", "of": "t_sea", "set": "basin" } },
//!     "u":       { "seed": 0 } },
//!   "outputs": { "t_new": "t_sea" } }
//! ```
//!
//! - **`over`**: `"cells"` visits every cell in the grid's visiting order;
//!   `{ "march": "<order>" }` walks each path of a named order (downwind
//!   along each latitude, down a column, through time) step by step.
//! - **`until`**: without it, one round. With it, rounds repeat until no
//!   cell's `settled` field moves by more than `within` in a round, or
//!   `most_rounds` is reached; the outcome says which.
//! - **Feeds**, one per law input, by port name: `each` (this cell's value
//!   of a field), `whole` (one value for every cell), `carried` (the law's
//!   named output at the previous step of a march, `start` before the
//!   first), `neighbours` (the sum of a field over the cell's neighbours
//!   under a named rule, each times its weight), `gather` (`sum`, `mean`,
//!   `min` or `max` of a field over the cell's set, worked out at the start
//!   of each round), and `seed` (a uniform number in [0, 1) from the
//!   caller's seed, the round, the cell and the feed's own number).
//! - **Outputs**: each law output port named in `outputs` is written to that
//!   field at the cell. A field that is both read and written is updated in
//!   place in visiting order (Gauss-Seidel), so a settle reads its
//!   neighbours' newest values, as the hand-written sweeps did.
//!
//! The caller (Rust plumbing) supplies the grid (cell count, visiting order,
//! neighbour rules and their weights, march orders, sets) and the fields and
//! whole values by name; the repeat checks every name the document uses
//! before it runs. Visiting order, gathers and seeds are fixed, so a run is
//! the same bits every time.
//!
//! What it is not: a programming language. There is no user loop, no
//! recursion, and no reading of arbitrary cells.

use crate::Law;
use serde::Deserialize;
use sse_core::order::Order as _;
use std::collections::BTreeMap;

/// The `provides.other` key the documents are read from.
pub const KEY: &str = "repeats";

/// Most law inputs or outputs a repeat runs without a list.
const ROOM: usize = 64;

/// What a repeat runs over.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Over {
    /// Every cell, in the grid's visiting order.
    Cells,
    /// Each path of the named march order, step by step.
    March(String),
}

/// When a repeat stops.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Until {
    /// The field watched.
    pub settled: String,
    /// The most any cell of it may move in a round for the repeat to stop.
    pub within: f64,
    /// The most rounds run.
    pub most_rounds: u32,
}

/// A gather's operation.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Op {
    Sum,
    Mean,
    Min,
    Max,
}

/// How one law input is fed.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Feed {
    /// This cell's value of the named field.
    Each(String),
    /// The one named value.
    Whole(String),
    /// The law's named output at the previous step of a march.
    Carried { from: String, start: String },
    /// The weighted sum of a field over the cell's neighbours under a rule.
    Neighbours { of: String, rule: String },
    /// An operation over the field on the cell's set.
    Gather { op: Op, of: String, set: String },
    /// A uniform number in [0, 1); the number tells two seeds apart.
    Seed(u32),
}

/// A repeat box as a pack writes it.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RepeatDoc {
    pub id: String,
    /// The block run at each cell or step.
    pub law: String,
    /// A worded name, for the editor.
    #[serde(default)]
    pub name: String,
    pub over: Over,
    #[serde(default)]
    pub until: Option<Until>,
    /// A feed for every law input, by port name.
    pub inputs: BTreeMap<String, Feed>,
    /// Law output port to the field it writes.
    pub outputs: BTreeMap<String, String>,
}

/// The repeats a stack carries, by id (rule by id: a later pack replaces
/// one out loud). Read through the settings door.
#[derive(Clone, Debug, Default)]
pub struct Repeats(pub BTreeMap<String, RepeatDoc>);

impl crate::Settings for Repeats {
    const KEY: &'static str = KEY;
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let mut out = BTreeMap::new();
        for p in stack {
            let Some(v) = p.provides.other.get(KEY) else {
                continue;
            };
            let j: serde_json::Value =
                serde_json::to_value(v).map_err(|e| format!("{}: {KEY}: {e}", p.id))?;
            let docs: Vec<RepeatDoc> =
                serde_json::from_value(j).map_err(|e| format!("{}: {KEY}: {e}", p.id))?;
            for d in docs {
                out.insert(d.id.clone(), d);
            }
        }
        Ok(Repeats(out))
    }
}

/// The ground a repeat runs on, supplied by the Rust plumbing that owns the
/// map, the path or the time steps.
#[derive(Clone, Debug, Default)]
pub struct Grid {
    /// How many cells.
    pub cells: usize,
    /// The order `over: cells` visits them in; every cell once. Empty: 0, 1, 2, ...
    pub visit: Vec<usize>,
    /// For each named rule, each cell's neighbours with their weights.
    pub neighbours: BTreeMap<String, Vec<Vec<(usize, f64)>>>,
    /// For each named march order, its paths, each a list of cells in step order.
    pub orders: BTreeMap<String, Vec<Vec<usize>>>,
    /// For each named set rule, each cell's set number.
    pub sets: BTreeMap<String, Vec<usize>>,
}

/// The values a repeat reads and writes, by name.
#[derive(Clone, Debug, Default)]
pub struct Fields {
    /// One value per cell.
    pub fields: BTreeMap<String, Vec<f64>>,
    /// One value for all.
    pub wholes: BTreeMap<String, f64>,
    /// Where the `seed` feeds start.
    pub seed: u64,
}

impl Fields {
    /// A field by name, after a run.
    pub fn field(&self, name: &str) -> Option<&[f64]> {
        self.fields.get(name).map(Vec::as_slice)
    }
}

/// How a run ended.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Outcome {
    pub rounds: u32,
    /// True when `until` was met (always true without `until`).
    pub settled: bool,
    /// The most the watched field moved in the last round (0 without `until`).
    pub last_change: f64,
}

/// One input's feed, with its names turned into places.
#[derive(Clone, Debug)]
enum Plan {
    Each(usize),
    Whole(f64),
    Carried { out: usize, start: f64 },
    Neighbours { field: usize, rule: usize },
    Gather { gather: usize },
    Seed(u32),
}

/// A repeat ready to run: its document and its law in force.
#[derive(Debug, Clone)]
pub struct Repeat {
    doc: RepeatDoc,
    law: Law,
    ins: Vec<String>,
    outs: Vec<String>,
}

/// The repeat in force by id: its document from the stack's `repeats` and
/// its law held from the blocks in force.
pub fn repeat(id: &str) -> Result<Repeat, String> {
    let all = crate::try_read::<Repeats>()?;
    let doc = all
        .0
        .get(id)
        .ok_or_else(|| format!("no repeat {id}"))?
        .clone();
    Repeat::new(doc)
}

impl Repeat {
    /// A repeat from its document, with its law in force.
    pub fn new(doc: RepeatDoc) -> Result<Repeat, String> {
        let law = crate::law(&doc.law).map_err(|e| format!("repeat {}: {e}", doc.id))?;
        let a = crate::block(&doc.law)
            .ok_or_else(|| format!("repeat {}: no block {}", doc.id, doc.law))?;
        let d = a.decl();
        if d.inputs.iter().chain(&d.outputs).any(|p| p.shape.is_some()) {
            return Err(format!(
                "repeat {}: its law {} takes lists; a repeat runs number laws",
                doc.id, doc.law
            ));
        }
        let ins: Vec<String> = d.inputs.iter().map(|p| p.name.clone()).collect();
        let outs: Vec<String> = d.outputs.iter().map(|p| p.name.clone()).collect();
        Repeat::checked(doc, law, ins, outs)
    }

    fn checked(
        doc: RepeatDoc,
        law: Law,
        ins: Vec<String>,
        outs: Vec<String>,
    ) -> Result<Repeat, String> {
        let me = &doc.id;
        if ins.len() > ROOM || outs.len() > ROOM {
            return Err(format!("repeat {me}: its law has more than {ROOM} ports"));
        }
        for p in &ins {
            if !doc.inputs.contains_key(p) {
                return Err(format!("repeat {me}: law input {p} has no feed"));
            }
        }
        for p in doc.inputs.keys() {
            if !ins.contains(p) {
                return Err(format!(
                    "repeat {me}: feeds {p}, which its law {} does not take",
                    doc.law
                ));
            }
        }
        for p in doc.outputs.keys() {
            if !outs.contains(p) {
                return Err(format!(
                    "repeat {me}: writes {p}, which its law {} does not give",
                    doc.law
                ));
            }
        }
        if doc.outputs.is_empty() {
            return Err(format!("repeat {me}: writes no field"));
        }
        for (p, f) in &doc.inputs {
            if let Feed::Carried { from, .. } = f {
                if !outs.contains(from) {
                    return Err(format!(
                        "repeat {me}: {p} is carried from {from}, which its law does not give"
                    ));
                }
                if doc.over == Over::Cells {
                    return Err(format!(
                        "repeat {me}: {p} is carried, which only a march does"
                    ));
                }
            }
        }
        if let Some(u) = &doc.until {
            if !doc.outputs.values().any(|f| *f == u.settled) {
                return Err(format!(
                    "repeat {me}: watches {}, which it never writes",
                    u.settled
                ));
            }
            if !(u.within.is_finite() && u.within >= 0.0) || u.most_rounds == 0 {
                return Err(format!(
                    "repeat {me}: until needs a tolerance of zero or more and at least one round"
                ));
            }
        }
        Ok(Repeat {
            doc,
            law,
            ins,
            outs,
        })
    }

    /// The document it runs.
    pub fn doc(&self) -> &RepeatDoc {
        &self.doc
    }

    /// Run it over `grid`, reading and writing `f`. Output fields that are
    /// not there yet start at zero.
    pub fn run(&self, grid: &Grid, f: &mut Fields) -> Result<Outcome, String> {
        let me = &self.doc.id;
        let n = grid.cells;
        // Every field gets a place; outputs not given start at zero.
        let mut names: Vec<String> = f.fields.keys().cloned().collect();
        for out in self.doc.outputs.values() {
            if !f.fields.contains_key(out) {
                names.push(out.clone());
            }
        }
        names.order();
        let place = |name: &str| names.iter().position(|x| x == name);
        let mut data: Vec<Vec<f64>> = Vec::with_capacity(names.len());
        for nm in &names {
            let v = f.fields.get(nm).cloned().unwrap_or_else(|| vec![0.0; n]);
            if v.len() != n {
                return Err(format!(
                    "repeat {me}: field {nm} holds {} values for {n} cells",
                    v.len()
                ));
            }
            data.push(v);
        }
        let whole = |w: &str| {
            f.wholes
                .get(w)
                .copied()
                .ok_or_else(|| format!("repeat {me}: no value {w}"))
        };
        let field = |nm: &str| place(nm).ok_or_else(|| format!("repeat {me}: no field {nm}"));
        // Plans, in the law's input order.
        let mut rules: Vec<&Vec<Vec<(usize, f64)>>> = Vec::new();
        let mut gathers: Vec<(Op, usize, &Vec<usize>)> = Vec::new();
        let mut plans = Vec::with_capacity(self.ins.len());
        for p in &self.ins {
            plans.push(match &self.doc.inputs[p] {
                Feed::Each(nm) => Plan::Each(field(nm)?),
                Feed::Whole(w) => Plan::Whole(whole(w)?),
                Feed::Carried { from, start } => Plan::Carried {
                    out: self.outs.iter().position(|o| o == from).unwrap_or(0),
                    start: whole(start)?,
                },
                Feed::Neighbours { of, rule } => {
                    let r = grid.neighbours.get(rule).ok_or_else(|| {
                        format!("repeat {me}: the grid has no neighbour rule {rule}")
                    })?;
                    if r.len() != n || r.iter().flatten().any(|(j, w)| *j >= n || !w.is_finite()) {
                        return Err(format!(
                            "repeat {me}: neighbour rule {rule} does not fit the grid"
                        ));
                    }
                    rules.push(r);
                    Plan::Neighbours {
                        field: field(of)?,
                        rule: rules.len() - 1,
                    }
                }
                Feed::Gather { op, of, set } => {
                    let s = grid
                        .sets
                        .get(set)
                        .ok_or_else(|| format!("repeat {me}: the grid has no sets {set}"))?;
                    if s.len() != n {
                        return Err(format!("repeat {me}: sets {set} do not fit the grid"));
                    }
                    gathers.push((*op, field(of)?, s));
                    Plan::Gather {
                        gather: gathers.len() - 1,
                    }
                }
                Feed::Seed(k) => Plan::Seed(*k),
            });
        }
        let writes: Vec<(usize, usize)> = self
            .outs
            .iter()
            .enumerate()
            .filter_map(|(k, o)| {
                self.doc
                    .outputs
                    .get(o)
                    .map(|nm| (k, place(nm).unwrap_or(0)))
            })
            .collect();
        // The cells visited in each round, as paths (one path for `cells`).
        let paths: Vec<Vec<usize>> = match &self.doc.over {
            Over::Cells => {
                let v: Vec<usize> = if grid.visit.is_empty() {
                    (0..n).collect()
                } else {
                    grid.visit.clone()
                };
                let mut seen = vec![false; n];
                for &c in &v {
                    if c >= n || std::mem::replace(&mut seen[c], true) {
                        return Err(format!(
                            "repeat {me}: the visiting order does not visit each cell once"
                        ));
                    }
                }
                if v.len() != n {
                    return Err(format!(
                        "repeat {me}: the visiting order does not visit each cell once"
                    ));
                }
                vec![v]
            }
            Over::March(o) => {
                let paths = grid
                    .orders
                    .get(o)
                    .ok_or_else(|| format!("repeat {me}: the grid has no march order {o}"))?;
                if paths.iter().flatten().any(|c| *c >= n) {
                    return Err(format!("repeat {me}: march order {o} leaves the grid"));
                }
                paths.clone()
            }
        };
        let watch = self
            .doc
            .until
            .as_ref()
            .map(|u| (place(&u.settled).unwrap_or(0), u));
        let most = self.doc.until.as_ref().map_or(1, |u| u.most_rounds);
        let mut x = [0.0_f64; ROOM];
        let mut y = [0.0_f64; ROOM];
        let (ni, no) = (self.ins.len(), self.outs.len());
        let mut gathered: Vec<Vec<f64>> = vec![Vec::new(); gathers.len()];
        let mut outcome = Outcome {
            rounds: 0,
            settled: watch.is_none(),
            last_change: 0.0,
        };
        for round in 0..most {
            // Gathers from the values at the start of the round.
            for (g, (op, fi, sets)) in gathers.iter().enumerate() {
                gathered[g] = gather(*op, &data[*fi], sets);
            }
            let before: Option<Vec<f64>> = watch.map(|(w, _)| data[w].clone());
            for path in &paths {
                let mut carried = [0.0_f64; ROOM];
                let mut first = true;
                for &c in path {
                    for (k, plan) in plans.iter().enumerate() {
                        x[k] = match plan {
                            Plan::Each(fi) => data[*fi][c],
                            Plan::Whole(v) => *v,
                            Plan::Carried { out, start } => {
                                if first {
                                    *start
                                } else {
                                    carried[*out]
                                }
                            }
                            Plan::Neighbours { field, rule } => {
                                let mut s = 0.0;
                                for &(j, w) in &rules[*rule][c] {
                                    s += w * data[*field][j];
                                }
                                s
                            }
                            Plan::Gather { gather } => {
                                let set = gathers[*gather].2[c];
                                gathered[*gather].get(set).copied().unwrap_or(0.0)
                            }
                            Plan::Seed(k) => uniform(f.seed, round, c as u64, *k),
                        };
                    }
                    self.law
                        .run_into(&x[..ni], &mut y[..no])
                        .map_err(|e| format!("repeat {me}, cell {c}: {e}"))?;
                    for &(k, fi) in &writes {
                        data[fi][c] = y[k];
                    }
                    carried[..no].copy_from_slice(&y[..no]);
                    first = false;
                }
            }
            outcome.rounds = round + 1;
            if let (Some((w, u)), Some(before)) = (watch, before) {
                let change = data[w]
                    .iter()
                    .zip(&before)
                    .fold(0.0_f64, |m, (a, b)| m.max((a - b).abs()));
                outcome.last_change = change;
                if change <= u.within {
                    outcome.settled = true;
                    break;
                }
            }
        }
        for (nm, v) in names.into_iter().zip(data) {
            f.fields.insert(nm, v);
        }
        Ok(outcome)
    }
}

/// An operation over a field on each set: one value per set number.
fn gather(op: Op, v: &[f64], sets: &[usize]) -> Vec<f64> {
    let k = sets.iter().copied().max().map_or(0, |m| m + 1);
    let mut acc = vec![
        match op {
            Op::Sum | Op::Mean => 0.0,
            Op::Min => f64::INFINITY,
            Op::Max => f64::NEG_INFINITY,
        };
        k
    ];
    let mut count = vec![0_u32; k];
    for (x, &s) in v.iter().zip(sets) {
        acc[s] = match op {
            Op::Sum | Op::Mean => acc[s] + x,
            Op::Min => acc[s].min(*x),
            Op::Max => acc[s].max(*x),
        };
        count[s] += 1;
    }
    if op == Op::Mean {
        for (a, c) in acc.iter_mut().zip(&count) {
            if *c > 0 {
                *a /= f64::from(*c);
            }
        }
    }
    acc
}

/// A uniform number in [0, 1) from the seed, the round, the cell and the
/// feed's number (SplitMix64 over the four, 53 bits).
fn uniform(seed: u64, round: u32, cell: u64, k: u32) -> f64 {
    let mut z = seed
        ^ u64::from(round).wrapping_mul(0x9E37_79B9_7F4A_7C15)
        ^ cell.wrapping_mul(0xBF58_476D_1CE4_E5B9)
        ^ u64::from(k).wrapping_mul(0x94D0_49BB_1331_11EB);
    z = z.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^= z >> 31;
    (z >> 11) as f64 / (1u64 << 53) as f64
}
