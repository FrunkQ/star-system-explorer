//! Code blocks by the dozen: an engine's stages, each behind a block's face
//! (`BlockClass::Code`; CB2 for the climate, RB6 for formation). A stage
//! runs the very function the engine calls, its records carried through a
//! flow whole ([`Val::held`], read by [`open`]) or field by field where
//! others may read them ([`Val::from_serde`], [`read`]), so a chain of them gives the engine's
//! answer bit for bit and the engine itself, calling the functions directly,
//! loses no speed.

use crate::decl::ExplainText;
use crate::{
    Atom, AtomDecl, AtomError, AtomRegistry, BlockClass, Call, CostClass, Out, Param, Port,
    Reference, Shape, Val,
};
use sse_core::{Dimension, QuantityKind};
use std::collections::BTreeMap;

/// What a stage runs: its inputs and settings in, its outputs back.
pub type Run = fn(&[Val], &[f64]) -> Result<Vec<Val>, String>;

/// One stage of an engine behind a code block's face.
pub struct Stage {
    pub decl: AtomDecl,
    run: Run,
    /// The function the engine calls, for the block's page ("Made in code").
    pub source: &'static str,
}

impl Atom for Stage {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        let ports = || self.decl.inputs.iter().chain(&self.decl.outputs);
        if ports().any(|p| p.shape.is_some()) {
            return Err(AtomError(format!(
                "{} carries records; it runs through its typed form",
                self.decl.id
            )));
        }
        let v: Vec<Val> = inputs.iter().map(|x| Val::Number(*x)).collect();
        let out = self.ran(&v, params)?;
        Ok(out.iter().filter_map(Val::num).collect())
    }
    fn eval_typed(&self, v: &[Val], p: &[f64], _: &mut Call) -> Result<Out, AtomError> {
        self.ran(v, p).map(Out::values)
    }
}

impl Stage {
    /// The stage with settings of its own.
    pub fn with_params(mut self, params: Vec<Param>) -> Stage {
        self.decl.params = params;
        self
    }
    fn ran(&self, v: &[Val], p: &[f64]) -> Result<Vec<Val>, AtomError> {
        (self.run)(v, p).map_err(|e| AtomError(format!("{}: {e}", self.decl.id)))
    }
}

/// A stage's block: its id, the function it runs (`path::name`), its ports,
/// its sources and its words.
#[allow(clippy::too_many_arguments)]
pub fn stage(
    id: &str,
    source: &'static str,
    inputs: Vec<Port>,
    outputs: Vec<Port>,
    refs: &[(&str, Option<&str>)],
    curious: &str,
    science: &str,
    run: Run,
) -> Stage {
    let cite = |(text, doi): &(&str, Option<&str>)| Reference {
        text: (*text).into(),
        doi: doi.map(Into::into),
        url: None,
    };
    Stage {
        decl: AtomDecl {
            id: id.into(),
            version: "1.0.0".into(),
            inputs,
            outputs,
            params: vec![],
            cost_class: CostClass::Heavy,
            references: refs.iter().map(cite).collect(),
            explain: ExplainText {
                curious: curious.into(),
                science: science.into(),
                formula: String::new(),
            },
            class: Some(BlockClass::Code),
            dims: None,
        },
        run,
        source,
    }
}

/// A port of `shape`.
pub fn port(name: &str, kind: &str, shape: Shape) -> Port {
    Port {
        name: name.into(),
        kind: kind.into(),
        dim: Dimension::NONE,
        valid: None,
        shape: (shape != Shape::Number).then_some(shape),
        any_dim: false,
    }
}
/// A port that carries a number of a dimension.
pub fn number(name: &str, kind: &str, dim: Dimension) -> Port {
    Port {
        dim,
        ..port(name, kind, Shape::Number)
    }
}
/// A port that carries a record.
pub fn rec(name: &str, kind: &str) -> Port {
    port(name, kind, Shape::Record)
}
/// A port that carries a list of records.
pub fn recs(name: &str, kind: &str) -> Port {
    port(name, kind, Shape::List(Box::new(Shape::Record)))
}
/// A port that carries a list of numbers.
pub fn numbers(name: &str, kind: &str) -> Port {
    port(name, kind, Shape::List(Box::new(Shape::Number)))
}
/// A port that carries lines of text.
pub fn texts(name: &str, kind: &str) -> Port {
    port(name, kind, Shape::List(Box::new(Shape::Text)))
}

/// A plain-number setting, its default and its range.
pub fn param(name: &str, default: f64, range: (f64, f64), says: &str) -> Param {
    Param {
        name: name.into(),
        dim: Dimension::NONE,
        default,
        range: Some(range),
        description: says.into(),
    }
}

/// Input `i` as the engine's own record; `what` names it in a refusal.
pub fn read<T: serde::de::DeserializeOwned>(v: &[Val], i: usize, what: &str) -> Result<T, String> {
    v.get(i)
        .ok_or_else(|| format!("no {what}"))?
        .to_serde()
        .map_err(|e| format!("{what}: {e}"))
}
/// Input `i` as the engine's own record, handed on whole ([`Val::held`]).
pub fn open<'a, T: std::any::Any>(v: &'a [Val], i: usize, what: &str) -> Result<&'a T, String> {
    v.get(i)
        .and_then(Val::as_held)
        .ok_or_else(|| format!("{what} is not this engine's own record"))
}
/// Input `i` as a number.
pub fn read_number(v: &[Val], i: usize, what: &str) -> Result<f64, String> {
    v.get(i)
        .and_then(Val::num)
        .ok_or_else(|| format!("no {what}"))
}
/// An optional record as a list of none or one.
pub fn maybe<T: serde::Serialize>(t: &Option<T>) -> Result<Val, String> {
    Ok(Val::List(match t {
        Some(x) => vec![Val::from_serde(x)?],
        None => vec![],
    }))
}
/// Input `i`, a list of none or one, as an optional record.
pub fn read_maybe<T: serde::de::DeserializeOwned>(
    v: &[Val],
    i: usize,
    what: &str,
) -> Result<Option<T>, String> {
    match v.get(i).and_then(Val::list) {
        Some([]) => Ok(None),
        Some([x]) => x.to_serde().map(Some).map_err(|e| format!("{what}: {e}")),
        _ => Err(format!("{what} is a list of none or one")),
    }
}

/// The kinds the stages' ports carry, each with what `says` tells of it: for
/// a context that compiles a flow of them.
pub fn kinds(stages: &[Stage], says: &[(&str, &str)]) -> BTreeMap<String, QuantityKind> {
    let mut out = BTreeMap::new();
    for p in stages
        .iter()
        .flat_map(|s| s.decl.inputs.iter().chain(&s.decl.outputs))
    {
        out.entry(p.kind.clone()).or_insert_with(|| QuantityKind {
            id: p.kind.clone(),
            dim: p.dim,
            range: None,
            description: (says.iter().find(|(k, _)| *k == p.kind))
                .map_or(String::new(), |(_, says)| (*says).into()),
        });
    }
    out
}

/// Add an engine's stages to a registry.
pub fn register(stages: Vec<Stage>, r: &mut AtomRegistry) {
    for s in stages {
        r.insert(Box::new(s));
    }
}
