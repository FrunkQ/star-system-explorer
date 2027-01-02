//! A physics atom whose maths is a formula (package ND3b, equation block
//! design 8A): the block keeps its id, ports and results, and its maths is
//! an Equation written as data in its base pack, under a name that says
//! what happens in the world.
//!
//! One entry of a formula file (`packs/base-*/formulas/<family>.json`):
//!
//! ```json
//! { "id": "sse.planet.escape_velocity", "version": "1.0.0", "cost": "trivial",
//!   "inputs":  [ {"port": "mass", "letter": "M"}, {"port": "radius", "letter": "R"} ],
//!   "positive": [ {"port": "radius", "says": "radius"}, {"port": "mass", "says": "mass"} ],
//!   "outputs": [ {"port": "v_esc", "letter": "v"} ],
//!   "constants": { "G": "constants/G" },
//!   "references": ["Newtonian gravity ... doi:..."],
//!   "shown": "v = √(2 G M / R)",
//!   "equation": { "name": "Speed needed to escape", "formula": "v = sqrt(2 * G * M / R)", ... } }
//! ```
//!
//! A port's kind, dimension and valid range come from its letter in the
//! Equation. A constant letter reads the constant in force (the sheet's row,
//! so a changed G flows through), never a typed copy. `positive` keeps
//! the old block's refusals, in their order and word for word. The formula runs through
//! the same pinned maths as the Equation block, in the order written, so a
//! moved block gives the same bits as its Rust maths did.

use crate::{Parsed, PortSpec};
use serde::Deserialize;
use serde_json::Value as J;
use sse_flow::decl::ExplainText;
use sse_flow::{Atom, AtomDecl, AtomError, CostClass, Port, Reference};
use std::collections::BTreeMap;

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortEntry {
    port: String,
    letter: String,
}

/// A setting of the block, read as a letter of its formula: a number that
/// belongs to the model (a fitted coefficient, a default lifetime), shown
/// and edited on the block like any other setting.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ParamEntry {
    param: String,
    letter: String,
    /// A number, or a sheet row (`sheet/T0C`) when the default is a figure
    /// of nature.
    default: J,
    range: (f64, f64),
    description: String,
}

/// A number that belongs to the model, not to nature (a fitted slope, a
/// reference energy), as a letter of the formula with its grade and where
/// it comes from (equation block design, Model number). It is shown with
/// the formula; changing it is a change to the pack.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ModelEntry {
    value: f64,
    /// `fitted`, `measured`, `derived` or `assumed`.
    grade: String,
    source: String,
}

/// A refusal kept from the old block in its own words: the port's value
/// must be at least `min`, below `below` and at most `max` (each when
/// given); `{}` in `says` is the value.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Check {
    port: String,
    #[serde(default)]
    min: Option<f64>,
    /// The value must be above this (strictly).
    #[serde(default)]
    over: Option<f64>,
    #[serde(default)]
    below: Option<f64>,
    #[serde(default)]
    max: Option<f64>,
    /// Refuse an infinity too.
    #[serde(default)]
    finite: bool,
    /// The value must be above this other port's value.
    #[serde(default)]
    above: Option<String>,
    says: String,
}

impl Check {
    /// Whether the port's own value passes (a check against another port is
    /// made where both are to hand).
    fn holds(&self, x: f64) -> bool {
        self.min.is_none_or(|m| x >= m)
            && self.over.is_none_or(|m| x > m)
            && self.below.is_none_or(|b| x < b)
            && self.max.is_none_or(|m| x <= m)
            && (!self.finite || x.is_finite())
    }
}

/// A refusal kept from the old block: the port must be above zero, and
/// the refusal names it in these words ("semi-major axis must be positive").
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Positive {
    port: String,
    says: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    id: String,
    version: String,
    cost: CostClass,
    inputs: Vec<PortEntry>,
    outputs: Vec<PortEntry>,
    #[serde(default)]
    constants: BTreeMap<String, String>,
    #[serde(default)]
    params: Vec<ParamEntry>,
    #[serde(default)]
    models: BTreeMap<String, ModelEntry>,
    /// Checked in this order before the formula runs.
    #[serde(default)]
    positive: Vec<Positive>,
    /// Checked after `positive`, in this order.
    #[serde(default)]
    checks: Vec<Check>,
    references: Vec<String>,
    /// The formula as the block's face has always shown it.
    shown: String,
    equation: J,
}

/// Where each of the formula's letters comes from.
#[derive(Clone, Debug)]
enum From {
    Port(usize),
    Constant(fn() -> f64),
    /// A sheet row at its unedited value (`sheet/<id>`): a measured
    /// figure of nature that no what-if edits yet, such as the Sun's mass.
    Sheet(f64),
    Param(usize),
}

/// A sheet row's unedited value (`sheet/M_sun`), from the compiled sheet.
/// A material's row names the material and the property
/// (`sheet/h2o/conductivity_solid`: ice's fit k = a / T, its a in W/m).
pub fn sheet_row(row: &str) -> Option<f64> {
    let id = row.strip_prefix("sheet/")?;
    use sse_core::sheet::{conductivity_solid, mixture_heat_capacity, molar_mass, ALL};
    let materials = [
        ("h2o/conductivity_solid", conductivity_solid::H2O[0]),
        ("h2o/molar_mass", molar_mass::H2O),
        ("ch4/molar_mass", molar_mass::CH4),
        ("dry-air/heat_capacity", mixture_heat_capacity::DRY_AIR),
    ];
    ALL.iter()
        .chain(&materials)
        .find(|(k, _)| *k == id)
        .map(|(_, v)| *v)
}

fn default_of(v: &J) -> Option<f64> {
    match v {
        J::String(row) => sheet_row(row),
        other => other.as_f64(),
    }
}

fn fixed(row: &str) -> Option<f64> {
    constant(row).map(|f| f()).or_else(|| sheet_row(row))
}

/// The constants a formula may read, as the sheet names them, each the
/// value in force.
pub fn constant(row: &str) -> Option<fn() -> f64> {
    Some(match row {
        "constants/G" => sse_core::constants::g,
        "constants/c" => sse_core::constants::c,
        "constants/sigma_SB" => sse_core::constants::sigma_sb,
        "constants/k_B" => sse_core::constants::k_b,
        _ => return None,
    })
}

/// A physics atom defined by a formula.
#[derive(Clone, Debug)]
pub struct FormulaAtom {
    decl: AtomDecl,
    parsed: Parsed,
    /// For each of the formula's inputs (in its order), where it comes from.
    from: Vec<From>,
    /// For each output port, the formula's output index.
    out: Vec<usize>,
    /// Ports that must be above zero, with their names.
    positive: Vec<(usize, String)>,
    checks: Vec<(usize, Option<usize>, Check)>,
    /// The formula for many places at once, built when first asked for;
    /// none for one that has a choice in it.
    many: std::sync::OnceLock<Option<std::sync::Arc<crate::many::Many>>>,
    /// The formula with its settings and constants folded in, built once it
    /// has been asked [`OFTEN`] times.
    often: std::sync::Arc<Often>,
}

/// Runs of a block before its settings and constants are folded in: folding
/// costs about ten runs.
const OFTEN: u32 = 100;

/// A block asked often, and the numbers that were folded into it.
#[derive(Debug, Default)]
struct Often {
    asked: std::sync::atomic::AtomicU32,
    folded: std::sync::OnceLock<Option<Folded>>,
}

#[derive(Debug)]
struct Folded {
    params: Vec<f64>,
    constants: Vec<(fn() -> f64, f64)>,
    compiled: crate::compiled::Compiled,
    /// The letters still read, each with its input.
    free: Vec<(usize, usize)>,
}

impl Folded {
    /// Whether the numbers folded in are still the ones in force.
    fn holds(&self, params: &[f64]) -> bool {
        let same = |a: f64, b: f64| a.to_bits() == b.to_bits();
        self.params.len() == params.len()
            && self.params.iter().zip(params).all(|(a, b)| same(*a, *b))
            && self.constants.iter().all(|(c, v)| same(c(), *v))
    }
}

fn port(p: &PortEntry, spec: &PortSpec, dim: sse_core::Dimension, scale: f64) -> Port {
    Port {
        name: p.port.clone(),
        kind: spec.kind.clone(),
        dim,
        valid: spec.valid.map(|(a, b)| (a * scale, b * scale)),
        shape: None,
        any_dim: false,
    }
}

impl FormulaAtom {
    /// Read and check one entry of a formula file.
    pub fn from_json(v: &J) -> Result<FormulaAtom, String> {
        let e: Entry = serde_json::from_value(v.clone()).map_err(|e| format!("{e}"))?;
        let at = |m: String| format!("{}: {m}", e.id);
        // A constant letter is never typed into a worked example: the
        // example reads the sheet's value in force, like the block does.
        let mut equation = e.equation.clone();
        if let Some(J::Array(exs)) = equation.get_mut("examples") {
            for ex in exs.iter_mut().filter_map(J::as_object_mut) {
                for (l, row) in &e.constants {
                    if ex.contains_key(l) {
                        return Err(at(format!(
                            "a worked example types {l}; it reads {row} from the sheet"
                        )));
                    }
                    if let Some(v) = fixed(row) {
                        ex.insert(l.clone(), J::from(v));
                    }
                }
                for q in &e.params {
                    if !ex.contains_key(&q.letter) {
                        if let Some(v) = default_of(&q.default) {
                            ex.insert(q.letter.clone(), J::from(v));
                        }
                    }
                }
                for (l, mo) in &e.models {
                    if ex.contains_key(l) {
                        return Err(at(format!(
                            "a worked example types {l}; it reads the model number"
                        )));
                    }
                    ex.insert(l.clone(), J::from(mo.value));
                }
            }
        }
        let parsed = Parsed::new(Some(&equation)).map_err(at)?;
        if parsed.list {
            return Err(at(
                "a physics atom's formula takes single numbers, not lists".into(),
            ));
        }
        let letter_in = |l: &str| parsed.inputs.iter().position(|x| x == l);
        let mut from = vec![None; parsed.inputs.len()];
        let mut inputs = vec![];
        let mut positive = vec![];
        for (k, p) in e.inputs.iter().enumerate() {
            let i = letter_in(&p.letter)
                .ok_or_else(|| at(format!("port {} names no letter {}", p.port, p.letter)))?;
            if from[i].is_some() {
                return Err(at(format!("letter {} is fed twice", p.letter)));
            }
            from[i] = Some(From::Port(k));
            let spec = &parsed.cfg.inputs[&p.letter];
            inputs.push(port(p, spec, parsed.in_dims[i], parsed.in_scales[i]));
        }
        for q in &e.positive {
            let k = e
                .inputs
                .iter()
                .position(|p| p.port == q.port)
                .ok_or_else(|| at(format!("positive names no port {}", q.port)))?;
            positive.push((k, q.says.clone()));
        }
        for (l, row) in &e.constants {
            let i = letter_in(l).ok_or_else(|| at(format!("constant {l} is no letter")))?;
            if from[i].is_some() {
                return Err(at(format!("letter {l} is fed twice")));
            }
            if parsed.in_scales[i] != 1.0 {
                return Err(at(format!("constant {l} is written in SI units")));
            }
            from[i] = Some(match (constant(row), sheet_row(row)) {
                (Some(f), _) => From::Constant(f),
                (None, Some(v)) => From::Sheet(v),
                _ => return Err(at(format!("{row} is not a constant a formula can read (constants/G, constants/c, constants/sigma_SB, constants/k_B, or a sheet row as sheet/<id>)"))),
            });
        }
        for (l, mo) in &e.models {
            let i = letter_in(l).ok_or_else(|| at(format!("model number {l} is no letter")))?;
            if from[i].is_some() {
                return Err(at(format!("letter {l} is fed twice")));
            }
            if parsed.in_scales[i] != 1.0 {
                return Err(at(format!("model number {l} is written in SI units")));
            }
            if !["fitted", "measured", "derived", "assumed"].contains(&mo.grade.as_str()) {
                return Err(at(format!(
                    "model number {l}'s grade is fitted, measured, derived or assumed"
                )));
            }
            if mo.source.trim().is_empty() {
                return Err(at(format!("model number {l} says where it comes from")));
            }
            from[i] = Some(From::Sheet(mo.value));
        }
        let mut params = vec![];
        for (k, q) in e.params.iter().enumerate() {
            let i = letter_in(&q.letter)
                .ok_or_else(|| at(format!("setting {} names no letter {}", q.param, q.letter)))?;
            if from[i].is_some() {
                return Err(at(format!("letter {} is fed twice", q.letter)));
            }
            if parsed.in_scales[i] != 1.0 {
                return Err(at(format!("setting {} is written in SI units", q.param)));
            }
            let default = default_of(&q.default).ok_or_else(|| {
                at(format!(
                    "setting {}'s default is a number or a sheet row",
                    q.param
                ))
            })?;
            if !(q.range.0 <= default && default <= q.range.1) {
                return Err(at(format!(
                    "setting {}'s default is outside its range",
                    q.param
                )));
            }
            from[i] = Some(From::Param(k));
            params.push(sse_flow::decl::Param {
                name: q.param.clone(),
                dim: parsed.in_dims[i],
                default,
                range: Some(q.range),
                description: q.description.clone(),
            });
        }
        let mut checks = vec![];
        for c in &e.checks {
            let k = e
                .inputs
                .iter()
                .position(|p| p.port == c.port)
                .ok_or_else(|| at(format!("a check names no port {}", c.port)))?;
            let other = match &c.above {
                None => None,
                Some(o) => Some(
                    e.inputs
                        .iter()
                        .position(|p| p.port == *o)
                        .ok_or_else(|| at(format!("a check names no port {o}")))?,
                ),
            };
            checks.push((k, other, c.clone()));
        }
        let from: Vec<From> = from
            .into_iter()
            .enumerate()
            .map(|(i, f)| f.ok_or_else(|| at(format!("letter {} has no line", parsed.inputs[i]))))
            .collect::<Result<_, _>>()?;
        let mut outputs = vec![];
        let mut out = vec![];
        for p in &e.outputs {
            let o = parsed
                .outputs
                .iter()
                .position(|x| *x == p.letter)
                .ok_or_else(|| at(format!("port {} names no output {}", p.port, p.letter)))?;
            let spec = &parsed.cfg.outputs[&p.letter];
            outputs.push(port(p, spec, parsed.out_dims[o], parsed.out_scales[o]));
            out.push(o);
        }
        if out.len() != parsed.outputs.len() {
            return Err(at("every output of the formula is a port".into()));
        }
        let explain = ExplainText {
            curious: parsed.cfg.explain.curious.clone(),
            science: parsed.cfg.explain.science.clone(),
            formula: e.shown.clone(),
        };
        Ok(FormulaAtom {
            decl: AtomDecl {
                id: e.id.clone(),
                version: e.version.clone(),
                inputs,
                outputs,
                params,
                cost_class: e.cost,
                references: e.references.iter().map(|s| Reference::parse(s)).collect(),
                explain,
                class: None,
                dims: None,
            },
            parsed,
            from,
            out,
            positive,
            checks,
            many: std::sync::OnceLock::new(),
            often: Default::default(),
        })
    }

    /// The Equation's worded name ("Speed needed to escape").
    pub fn name(&self) -> &str {
        &self.parsed.cfg.name
    }
    /// The formula as written.
    pub fn formula(&self) -> &str {
        &self.parsed.cfg.formula
    }
    pub fn parsed(&self) -> &Parsed {
        &self.parsed
    }
}

impl FormulaAtom {
    /// The block's checks on its inputs, in order: the first refusal.
    fn eval_with(
        &self,
        inputs: &[f64],
        params: &[f64],
        x: &mut [f64],
        nums: &mut [f64],
        out: &mut [f64],
    ) -> Result<(), AtomError> {
        if let Some(q) = self.folded(params) {
            for (i, k) in &q.free {
                x[*i] = inputs[*k];
            }
            let (x, nums) = (&x[..self.from.len()], &mut nums[..self.out.len()]);
            if q.compiled.run_into(x, nums).is_some() {
                for (o, k) in out.iter_mut().zip(&self.out) {
                    *o = nums[*k];
                }
                return Ok(());
            }
            // Refused: the whole run below says why.
        }
        for (slot, f) in x.iter_mut().zip(&self.from) {
            *slot = self.letter(f, inputs, params);
        }
        self.parsed
            .run_numbers_into(&x[..self.from.len()], &mut nums[..self.out.len()])
            .map_err(|e| AtomError(format!("{}: {e}", self.parsed.me())))?;
        for (o, k) in out.iter_mut().zip(&self.out) {
            *o = nums[*k];
        }
        Ok(())
    }

    /// The formula with these settings and the constants in force folded in,
    /// for a block asked often: the same bits as handing them over each time
    /// ([`crate::compiled::Compiled::with`]). None before that, and for a
    /// block asked with other settings than the ones it was folded with.
    fn folded(&self, params: &[f64]) -> Option<&Folded> {
        use std::sync::atomic::Ordering::Relaxed;
        let made = match self.often.folded.get() {
            Some(made) => made,
            None => {
                if self.often.asked.fetch_add(1, Relaxed) < OFTEN {
                    return None;
                }
                self.often.folded.get_or_init(|| self.fold(params))
            }
        };
        made.as_ref().filter(|q| q.holds(params))
    }

    fn fold(&self, params: &[f64]) -> Option<Folded> {
        let constants: Vec<(fn() -> f64, f64)> = (self.from.iter())
            .filter_map(|f| match f {
                From::Constant(c) => Some((*c, c())),
                _ => None,
            })
            .collect();
        let letters: Vec<Option<f64>> = (self.from.iter())
            .map(|f| match f {
                From::Port(_) => None,
                other => Some(self.letter(other, &[], params)),
            })
            .collect();
        let free = (self.from.iter().enumerate())
            .filter_map(|(i, f)| match f {
                From::Port(k) => Some((i, *k)),
                _ => None,
            })
            .collect();
        Some(Folded {
            params: params.to_vec(),
            constants,
            compiled: crate::compiled::Compiled::with(&self.parsed, &letters)?,
            free,
        })
    }

    /// Whether the checks that read an input `asked` for all pass.
    fn passes(
        positive: &[(usize, String)],
        checks: &[(usize, Option<usize>, Check)],
        inputs: &[f64],
    ) -> bool {
        positive.iter().all(|(k, _)| inputs[*k] > 0.0)
            && checks.iter().all(|(k, other, c)| match other {
                Some(o) => inputs[*k] > inputs[*o],
                None => c.holds(inputs[*k]),
            })
    }

    fn check_inputs(&self, inputs: &[f64]) -> Result<(), AtomError> {
        for (k, what) in &self.positive {
            let x = inputs[*k];
            if x > 0.0 {
                continue;
            }
            return Err(AtomError(format!("{what} must be positive, got {x}")));
        }
        for (k, other, c) in &self.checks {
            let x = inputs[*k];
            if let Some(o) = other {
                if x > inputs[*o] {
                    continue;
                }
                return Err(AtomError(c.says.replacen("{}", &format!("{x}"), 1)));
            }
            if !c.holds(x) {
                return Err(AtomError(c.says.replacen("{}", &format!("{x}"), 1)));
            }
        }
        Ok(())
    }

    fn letter(&self, f: &From, inputs: &[f64], params: &[f64]) -> f64 {
        match f {
            From::Port(k) => inputs[*k],
            From::Constant(c) => c(),
            From::Sheet(v) => *v,
            From::Param(k) => params[*k],
        }
    }
}

impl Atom for FormulaAtom {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        use crate::compiled::MAX_SLOTS;
        // A block of ordinary size makes no list but its answer.
        if self.from.len() <= MAX_SLOTS && self.out.len() <= MAX_SLOTS {
            let mut out = vec![0.0; self.out.len()];
            self.eval_into(inputs, params, &mut out)?;
            return Ok(out);
        }
        self.check_inputs(inputs)?;
        let x: Vec<f64> = self
            .from
            .iter()
            .map(|f| self.letter(f, inputs, params))
            .collect();
        let nums = self
            .parsed
            .run_numbers(&x)
            .map_err(|e| AtomError(format!("{}: {e}", self.parsed.me())))?;
        Ok(self.out.iter().map(|o| nums[*o]).collect())
    }
    fn eval_into(&self, inputs: &[f64], params: &[f64], out: &mut [f64]) -> Result<(), AtomError> {
        use crate::compiled::{MAX_SLOTS, SHORT};
        if self.from.len() > MAX_SLOTS || self.out.len() > MAX_SLOTS || out.len() != self.out.len()
        {
            let v = self.eval(inputs, params)?;
            if v.len() != out.len() {
                return Err(AtomError(format!(
                    "{} gives {} outputs, room for {}",
                    self.decl.id,
                    v.len(),
                    out.len()
                )));
            }
            out.copy_from_slice(&v);
            return Ok(());
        }
        self.check_inputs(inputs)?;
        // A short block's letters and answers in short lists (each place is
        // written before it is read, so the size changes no answer).
        if self.from.len() <= SHORT && self.out.len() <= SHORT {
            let (mut x, mut nums) = ([0.0_f64; SHORT], [0.0_f64; SHORT]);
            return self.eval_with(inputs, params, &mut x, &mut nums, out);
        }
        let (mut x, mut nums) = ([0.0_f64; MAX_SLOTS], [0.0_f64; MAX_SLOTS]);
        self.eval_with(inputs, params, &mut x, &mut nums, out)
    }
    fn fixed(&self, inputs: &[Option<f64>], params: &[f64]) -> Option<sse_flow::FixedAtom> {
        use crate::compiled::{Compiled, MAX_SLOTS, SHORT};
        if self.from.len() > MAX_SLOTS || self.parsed.outputs.len() > SHORT {
            return None;
        }
        // Every letter but a free input is a fixed number.
        let letters: Vec<Option<f64>> = (self.from.iter())
            .map(|f| match f {
                From::Port(k) => inputs[*k],
                other => Some(self.letter(other, &[], params)),
            })
            .collect();
        let compiled = Compiled::with(&self.parsed, &letters)?;
        let free: Vec<(usize, usize)> = (self.from.iter().enumerate())
            .filter_map(|(i, f)| match f {
                From::Port(k) if inputs[*k].is_none() => Some((i, *k)),
                _ => None,
            })
            .collect();
        let (positive, checks) = (self.positive.clone(), self.checks.clone());
        let (out_of, n) = (self.out.clone(), self.from.len());
        Some(Box::new(move |inputs, out| {
            if !FormulaAtom::passes(&positive, &checks, inputs) || out.len() != out_of.len() {
                return None;
            }
            let (mut x, mut nums) = ([0.0_f64; MAX_SLOTS], [0.0_f64; SHORT]);
            for (i, k) in &free {
                x[*i] = inputs[*k];
            }
            compiled.run_into(&x[..n], &mut nums)?;
            for (o, k) in out.iter_mut().zip(&out_of) {
                *o = nums[*k];
            }
            Some(())
        }))
    }
    fn eval_many(
        &self,
        inputs: &[&[f64]],
        params: &[f64],
        out: &mut [f64],
    ) -> Result<(), AtomError> {
        let at = |list: &[f64], i: usize| if list.len() == 1 { list[0] } else { list[i] };
        let one_at_a_time = |out: &mut [f64]| {
            let mut x: Vec<f64> = inputs.iter().map(|l| l[0]).collect();
            for (i, o) in out.iter_mut().enumerate() {
                for (x, l) in x.iter_mut().zip(inputs) {
                    *x = at(l, i);
                }
                *o = self.eval(&x, params)?[0];
            }
            Ok(())
        };
        let Some(many) = self.many.get_or_init(|| {
            crate::many::Many::new(&self.parsed, self.out[0]).map(std::sync::Arc::new)
        }) else {
            return one_at_a_time(out);
        };
        // A block with an input it refuses is asked place by place.
        let refused = |k: usize| inputs[k].iter().any(|x| x.is_nan() || *x <= 0.0);
        let fails = |(k, other, c): &(usize, Option<usize>, Check)| match other {
            Some(o) => {
                let n = inputs[*k].len().max(inputs[*o].len());
                !(0..n).all(|i| at(inputs[*k], i) > at(inputs[*o], i))
            }
            None => !inputs[*k].iter().all(|x| c.holds(*x)),
        };
        if self.positive.iter().any(|(k, _)| refused(*k)) || self.checks.iter().any(fails) {
            return one_at_a_time(out);
        }
        let same = (self.from.iter().enumerate()).fold(0u64, |same, (k, f)| match f {
            From::Port(p) if inputs[*p].len() > 1 => same,
            _ => same | 1 << k,
        });
        let done = many.run(out, same, |k, from, column| match &self.from[k] {
            From::Port(p) if inputs[*p].len() > 1 => {
                column.copy_from_slice(&inputs[*p][from..from + column.len()]);
            }
            From::Port(p) => column.fill(inputs[*p][0]),
            From::Constant(c) => column.fill(c()),
            From::Sheet(v) => column.fill(*v),
            From::Param(p) => column.fill(params[*p]),
        });
        // A refusal is worded by the block asked at the place that caused it.
        match done {
            Some(()) => Ok(()),
            None => one_at_a_time(out),
        }
    }
}
