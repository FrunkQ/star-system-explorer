//! Code blocks that loop over another block (RB8). A sum down a column or a
//! search over time has to be kernel code, but the law it applies at each
//! step is a block people can edit. So the loop never writes that law out
//! again: it runs the block, and the library in force hands it the block as
//! the universe has it (`sse_physics::Blocks`), settings and new working
//! included.

use sse_flow::{Atom, AtomDecl, AtomError};
use std::sync::Arc;

/// Each looping block and the block it runs at every step.
pub const LOOPS: &[(&str, &str)] = &[
    ("sse.melt.zone", "sse.melt.fraction"),
    (
        "sse.heat.active_geology_lifetime",
        "sse.heat.radiogenic_heating",
    ),
];

/// The block a loop runs, with its settings in force.
pub struct Law<'a> {
    block: &'a dyn Atom,
    settings: Vec<f64>,
}

impl Law<'_> {
    /// Its first answer for these inputs.
    pub fn at(&self, x: &[f64]) -> Result<f64, AtomError> {
        let mut out = [0.0; 8];
        let n = self.block.decl().outputs.len();
        self.block.eval_into(x, &self.settings, &mut out[..n])?;
        Ok(out[0])
    }
    /// Its first answer at every place of `out` ([`Atom::eval_many`]).
    pub fn at_each(&self, x: &[&[f64]], out: &mut [f64]) -> Result<(), AtomError> {
        self.block.eval_many(x, &self.settings, out)
    }
}

/// A loop: its inputs, its settings and the law it runs.
pub type LoopFn = fn(&[f64], &[f64], &Law) -> Result<Vec<f64>, AtomError>;

/// A looping block: with no law handed to it, it runs the shipped one.
pub struct Loop {
    pub decl: AtomDecl,
    pub law_id: &'static str,
    pub law: Option<Arc<dyn Atom>>,
    pub f: LoopFn,
    /// The last question and its answer, for a loop that is asked the same
    /// thing over and over (a flow run at each age asks how long the world
    /// stays alive every time). A new law makes a new loop, so an edit is
    /// never answered from here. None for a loop that never is.
    pub last: Option<std::sync::Mutex<Asked>>,
}

/// A question's inputs and settings, and its answer.
#[derive(Default)]
pub struct Asked {
    of: Vec<f64>,
    answer: Vec<f64>,
}

impl Loop {
    /// This loop, keeping its last answer.
    pub fn keeping_last(mut self) -> Self {
        self.last = Some(Default::default());
        self
    }

    fn work(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        let law: &dyn Atom = match &self.law {
            Some(a) => a.as_ref(),
            None => crate::formulas::loaded()
                .iter()
                .find(|a| a.decl().id == self.law_id)
                .ok_or_else(|| AtomError(format!("no block {}", self.law_id)))?,
        };
        let settings = law.decl().params.iter().map(|p| p.default).collect();
        let law = Law {
            block: law,
            settings,
        };
        (self.f)(inputs, params, &law)
    }
}

impl Atom for Loop {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        let Some(last) = &self.last else {
            return self.work(inputs, params);
        };
        let of = || inputs.iter().chain(params).map(|x| x.to_bits());
        if let Ok(l) = last.lock() {
            if !l.answer.is_empty() && l.of.iter().map(|x| x.to_bits()).eq(of()) {
                return Ok(l.answer.clone());
            }
        }
        let answer = self.work(inputs, params)?;
        if let Ok(mut l) = last.lock() {
            l.of = of().map(f64::from_bits).collect();
            l.answer.clone_from(&answer);
        }
        Ok(answer)
    }
}

/// The looping block `id` running `law` in place of the shipped one.
pub fn over(id: &str, law: Arc<dyn Atom>) -> Option<Box<dyn Atom>> {
    let mut l = crate::heat::loops()
        .into_iter()
        .chain(crate::melt::loops())
        .find(|l| l.decl.id == id)?;
    l.law = Some(law);
    Some(Box::new(l))
}
