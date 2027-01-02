//! Does an edit to a block reach an answer? A test aid (package RB4).
//!
//! [`scaled`] runs something with one block's outputs multiplied by a factor
//! and everything else as shipped, which is what an edit to that block's
//! working does. If the answer does not move, something works the number out
//! without the block: a hidden copy. Every converted copy gets such a test,
//! seen red on the copy.

use crate::{Blocks, Physics};
use sse_flow::{Atom, AtomDecl, AtomError};
use std::sync::Arc;

struct Scaled {
    inner: Arc<dyn Atom>,
    by: f64,
}

impl Atom for Scaled {
    fn decl(&self) -> &AtomDecl {
        self.inner.decl()
    }
    fn eval(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        let mut out = self.inner.eval(inputs, params)?;
        out.iter_mut().for_each(|x| *x *= self.by);
        Ok(out)
    }
}

/// Run `f` with block `id`'s outputs all multiplied by `by`, the physics in
/// force otherwise unchanged (its sheet, settings and other blocks).
///
/// # Panics
/// When there is no block `id`: the test names one that is gone.
pub fn scaled<R>(id: &str, by: f64, f: impl FnOnce() -> R) -> R {
    let was = crate::in_force();
    let inner = was
        .blocks()
        .get(id)
        .unwrap_or_else(|| panic!("no block {id}"))
        .clone();
    let blocks =
        was.blocks()
            .with_swapped(id, Arc::new(Scaled { inner, by }), &format!("scaled {by}"));
    let physics = Arc::new(Physics::build_with(
        was.stack(),
        None,
        was.sheet().clone(),
        was.flows().clone(),
        Arc::new(blocks),
    ));
    let constants = physics.constants();
    crate::with(&physics, constants, f)
}

impl Blocks {
    /// This library with one block swapped, its hash moved by `why`.
    fn with_swapped(&self, id: &str, atom: Arc<dyn Atom>, why: &str) -> Blocks {
        let mut by_id = self.by_id.clone();
        by_id.insert(id.to_string(), atom);
        crate::blocks::run_laws_in_force(&mut by_id, Some(id));
        Blocks {
            by_id,
            edits: self.edits.clone(),
            workings: self.workings.clone(),
            code: self.code.clone(),
            hash: sse_core::ContentHash::of(&(self.hash.hex(), id, why)).expect("text hashes"),
            above: self.above.clone(),
        }
    }
}
