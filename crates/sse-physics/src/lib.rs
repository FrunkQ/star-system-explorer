//! The physics in force (track ER, package ER1; design
//! `handover/design/SSE4-edits-reach-design.md` sections 3 and 4).
//!
//! When a stack loads, the kernel builds one unchanging [`Physics`] from it:
//! the stacked data sheet, the block library, the compiled flows, each
//! crate's settings block as this stack has it, and a physics hash over
//! only what can change a worked-out number. [`with`] puts it in force for
//! the length of one kernel call; the two older scopes (the constants handle
//! and the sheet for the Look up block) are set from it, so they are views
//! of this one object.
//!
//! ER2 adds the block door: the block library in force ([`Blocks`], each
//! block with the settings this stack gives it through `provides.blocks`),
//! [`run`] to run one, [`registry`] to compile a flow against them, and
//! [`memo`] for a value worked out from them once per physics. Compiled code
//! still reads the sheet and settings through the old doors; moving those is
//! ER4 and ER5 (the sheet) and ER6 (settings), and the side-door ledger
//! (`scripts/audit-side-doors.py`) counts what is left and may only shrink.

use serde::Serialize;
use sse_core::cbor::Value;
use sse_core::constants::Constants;
use sse_core::ContentHash;
use sse_flow::sheet::Sheet;
use sse_flow::Flow;
use sse_formula::FormulaAtom;
use sse_pack::{PackManifest, ResolvedStack};
use sse_reference::Reference;
use std::any::Any;
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, OnceLock};

mod blocks;
mod quick;
pub use blocks::{contract_problems, Blocks, SettingEdit, WorkingEdit, SHIPPED_BY};

pub mod probe;
pub mod repeat;
pub use repeat::{repeat, Repeat, RepeatDoc};
pub mod sizes;
pub mod starts;
/// ER11a: the `sse.table/1` format the kernel bakes tables in for the renderer.
pub mod table;
pub mod warmth;

/// Whether a `provides.other` key is part of the physics: the key table's
/// `physics` column (settings door SD1, `crates/sse-pack/pack-contents.json`).
/// Words, credits and how screens look are left out of the physics hash, so
/// adding a name scheme throws away no physics. A key the table does not
/// know counts as physics: a key wrongly counted costs only a cache refill,
/// a key wrongly left out would keep a wrong answer.
pub fn is_physics_key(key: &str) -> bool {
    sse_pack::keys::is_physics(key)
}

mod door;
pub use door::{floor, read, resolve_on_floor, try_read, with_floor, Settings};

/// The physics in force: built once when a stack loads, never changed.
pub struct Physics {
    sheet: Arc<Reference>,
    flows: Arc<BTreeMap<String, Flow>>,
    /// Every `provides.other` block by key: (pack id, value), bottom first,
    /// the declared floor ([`floor`]) under the loaded packs.
    settings: BTreeMap<String, Vec<(String, Value)>>,
    /// The settings stack in force: the floor's blocks, then the loaded
    /// packs, bottom first (SD1). What a typed read ([`read`]) parses.
    stack: Arc<Vec<PackManifest>>,
    /// Typed settings parsed once from `stack` ([`read`]), by type name.
    typed: Mutex<BTreeMap<&'static str, Arc<dyn Any + Send + Sync>>>,
    blocks: Arc<Blocks>,
    /// Values worked out once from this physics ([`memo`]); they die with it.
    memo: Mutex<BTreeMap<&'static str, Arc<dyn Any + Send + Sync>>>,
    /// The blocks by name and the sheet's constants, for a quick ask (SR3).
    by_name: OnceLock<quick::ByName>,
    constants: quick::Constants,
    hash: ContentHash,
    /// CT1: which flow last ran where ([`starts::note`]): a report only.
    ran: Mutex<starts::Notes>,
}

impl std::fmt::Debug for Physics {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Physics")
            .field("hash", &self.hash.hex())
            .field("flows", &self.flows.len())
            .field("settings", &self.settings.keys().collect::<Vec<_>>())
            .field("block_edits", &self.blocks.edits().len())
            .finish()
    }
}

#[derive(Serialize)]
struct HashInput<'a> {
    format: &'static str,
    sheet: &'a BTreeMap<String, BTreeMap<String, serde_json::Map<String, serde_json::Value>>>,
    units: Vec<&'a sse_core::quantity::Unit>,
    kinds: Vec<&'a sse_core::QuantityKind>,
    /// The library in force ([`Blocks::hash`], ER3a).
    blocks: String,
    flows: BTreeMap<&'a str, &'a sse_flow::FlowDoc>,
    boxes: &'a BTreeMap<String, sse_flow::BoxDoc>,
    settings: BTreeMap<&'a str, Vec<&'a Value>>,
    /// Block edits (ER2), each pack's in stack order. Left out when there
    /// are none, so a stack without them keeps its physics hash.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    block_edits: Vec<(&'a str, &'a sse_pack::BlockEdit)>,
}

impl Physics {
    /// The physics before any stack has loaded: the given sheet (usually
    /// empty), the shipped blocks, no flows, and the settings of the floor.
    pub fn bare(sheet: Arc<Reference>) -> Self {
        Self::build_with(
            &[],
            None,
            sheet,
            Arc::new(BTreeMap::new()),
            shipped_blocks(),
        )
    }

    /// Build the physics in force from a loaded stack (bottom first), its
    /// resolution, the stacked sheet and the compiled flows. The block
    /// library is worked out from the packs; a stack whose block edits are
    /// refused panics here, so a loader checks them first with
    /// [`Blocks::from_packs`] and calls [`Physics::build_with`].
    pub fn build(
        packs: &[PackManifest],
        resolved: Option<&ResolvedStack>,
        sheet: Arc<Reference>,
        flows: Arc<BTreeMap<String, Flow>>,
    ) -> Self {
        let blocks = Blocks::from_packs(packs).unwrap_or_else(|e| panic!("block edits: {e:?}"));
        Self::build_with(packs, resolved, sheet, flows, Arc::new(blocks))
    }

    /// As [`Physics::build`], with the block library already worked out
    /// (the one the flows were compiled against).
    pub fn build_with(
        packs: &[PackManifest],
        resolved: Option<&ResolvedStack>,
        sheet: Arc<Reference>,
        flows: Arc<BTreeMap<String, Flow>>,
        blocks: Arc<Blocks>,
    ) -> Self {
        // SD1: the declared floor sits under every stack, so a key no loaded
        // pack carries reads the built-in block, as every op did by hand.
        let stack: Arc<Vec<PackManifest>> = Arc::new(door::with_floor(packs));
        let mut settings: BTreeMap<String, Vec<(String, Value)>> = BTreeMap::new();
        for p in stack.iter() {
            for (k, v) in &p.provides.other {
                settings
                    .entry(k.clone())
                    .or_default()
                    .push((p.id.clone(), v.clone()));
            }
        }
        let empty_boxes = BTreeMap::new();
        let input = HashInput {
            format: "sse.physics/1",
            sheet: &sheet.tables,
            units: packs.iter().flat_map(|p| &p.provides.units).collect(),
            kinds: packs
                .iter()
                .flat_map(|p| &p.provides.quantity_kinds)
                .collect(),
            blocks: blocks.hash().hex(),
            flows: resolved
                .map(|r| r.flows.iter().map(|(k, f)| (k.as_str(), &f.doc)).collect())
                .unwrap_or_default(),
            boxes: resolved.map(|r| &r.boxes).unwrap_or(&empty_boxes),
            settings: settings
                .iter()
                .filter(|(k, _)| is_physics_key(k))
                .map(|(k, vs)| (k.as_str(), vs.iter().map(|(_, v)| v).collect()))
                .collect(),
            block_edits: packs
                .iter()
                .flat_map(|p| p.provides.blocks.iter().map(move |b| (p.id.as_str(), b)))
                .collect(),
        };
        let hash = ContentHash::of(&input).expect("the physics hashes");
        Physics {
            sheet,
            flows,
            settings,
            stack,
            typed: Mutex::new(BTreeMap::new()),
            blocks,
            memo: Mutex::new(BTreeMap::new()),
            by_name: OnceLock::new(),
            constants: quick::Constants::default(),
            hash,
            ran: Mutex::default(),
        }
    }

    /// The same physics for another kernel in this program, with notes of its own ([`starts::note`]).
    pub fn again(&self) -> Self {
        let held = |m: &Mutex<BTreeMap<_, _>>| Mutex::new(m.lock().expect("held").clone());
        Physics {
            sheet: self.sheet.clone(),
            flows: self.flows.clone(),
            settings: self.settings.clone(),
            stack: self.stack.clone(),
            typed: held(&self.typed),
            blocks: self.blocks.clone(),
            memo: held(&self.memo),
            by_name: OnceLock::new(),
            constants: quick::Constants::default(),
            hash: self.hash,
            ran: Mutex::default(),
        }
    }

    /// The physics hash: covers only what can change a worked-out number
    /// (the sheet's tables, units and kinds, the blocks, flows and boxes,
    /// and every settings block the key table counts as physics, the
    /// floor's included, so a change to a built-in block changes it).
    pub fn hash(&self) -> ContentHash {
        self.hash
    }

    /// The stacked data sheet.
    pub fn sheet(&self) -> &Arc<Reference> {
        &self.sheet
    }

    /// The sheet as a Look up block reads it; none when the stack has no
    /// master data sheet, so the block says so instead of finding no rows.
    pub fn sheet_door(&self) -> Option<Arc<dyn Sheet>> {
        (!self.sheet.tables.is_empty()).then(|| self.sheet.clone() as Arc<dyn Sheet>)
    }

    /// One block in force by id, without a search of the whole library.
    fn find(&self, id: &str) -> Option<Arc<dyn sse_flow::Atom>> {
        let by_name = self.by_name.get_or_init(|| quick::ByName::of(&self.blocks));
        by_name.get(id).cloned()
    }

    /// A constant of the sheet by id, read from its row once.
    fn constant(&self, id: &str) -> Option<f64> {
        self.constants.get(id, || self.sheet.constant(id))
    }

    /// The constants handle the sheet gives (undated).
    pub fn constants(&self) -> Constants {
        self.sheet.handle()
    }

    /// The block library in force: every shipped block with the settings
    /// this stack gives it (the shipped formulas until ER3).
    pub fn blocks(&self) -> &Arc<Blocks> {
        &self.blocks
    }

    /// The shipped formula blocks as parsed, before any edit (their
    /// formulas; the settings in force are on [`Physics::blocks`]).
    pub fn formulas(&self) -> &'static [FormulaAtom] {
        sse_atoms::formulas::loaded()
    }

    /// The compiled flows of the stack, by id.
    pub fn flows(&self) -> &Arc<BTreeMap<String, Flow>> {
        &self.flows
    }

    /// One compiled flow of the stack.
    pub fn flow(&self, id: &str) -> Option<&Flow> {
        self.flows.get(id)
    }

    /// A settings block as this stack has it: the topmost pack's
    /// `provides.other.<key>`, the floor's when no loaded pack carries it.
    pub fn settings(&self, key: &str) -> Option<&Value> {
        self.settings
            .get(key)
            .and_then(|vs| vs.last())
            .map(|(_, v)| v)
    }

    /// Every pack's block under `key`, bottom first, with the pack's id.
    pub fn settings_all(&self, key: &str) -> &[(String, Value)] {
        self.settings.get(key).map(Vec::as_slice).unwrap_or(&[])
    }

    /// The settings stack in force: the floor's blocks, then the loaded
    /// packs, bottom first. A crate's `from_packs(stack)` loader reads this.
    pub fn stack(&self) -> &[PackManifest] {
        &self.stack
    }

    /// The settings keys this stack provides (the floor's included).
    pub fn settings_keys(&self) -> impl Iterator<Item = &str> {
        self.settings.keys().map(String::as_str)
    }
}

thread_local! {
    static NOW: RefCell<Option<Arc<Physics>>> = const { RefCell::new(None) };
}

/// The physics in force, if a call has put one in force.
pub fn now() -> Option<Arc<Physics>> {
    NOW.with(|n| n.borrow().clone())
}

/// The shipped block library, built once.
fn shipped_blocks() -> Arc<Blocks> {
    static B: OnceLock<Arc<Blocks>> = OnceLock::new();
    B.get_or_init(|| Arc::new(Blocks::shipped())).clone()
}

/// The physics outside any call: no sheet, no flows, the floor's settings,
/// the shipped blocks. What [`run`], [`registry`] and [`memo`] use in a test or
/// a tool that runs no kernel call.
pub fn shipped() -> Arc<Physics> {
    static P: OnceLock<Arc<Physics>> = OnceLock::new();
    P.get_or_init(|| Arc::new(Physics::bare(Arc::new(Reference::default()))))
        .clone()
}

/// The physics in force, or the shipped physics outside a call.
pub fn in_force() -> Arc<Physics> {
    now().unwrap_or_else(shipped)
}

/// Read the physics in force without taking a share of it. `f` only reads: it
/// must not put another physics in force.
fn here<R>(f: impl FnOnce(&Physics) -> R) -> R {
    NOW.with(|n| match &*n.borrow() {
        Some(p) => f(p),
        None => f(&shipped()),
    })
}

/// Run one block by id with its settings in force (the block door, ER2):
/// its outputs in port order. Outside a call, the shipped block and its
/// shipped settings. Read once at the top of a stage, not in a hot loop,
/// where that is natural; the lookup is cheap but not free.
pub fn run(id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
    let atom = block(id).ok_or_else(|| format!("no block {id}"))?;
    atom.eval(inputs, &[]).map_err(|e| format!("{id}: {e}"))
}

/// A block's setting in force by name (`"alpha"` of the flare block): for a
/// caller that needs the number itself, to write it in words or hand it to a
/// screen that draws by the same law. Never a way to redo the block's sum.
pub fn setting(id: &str, name: &str) -> Result<f64, String> {
    let atom = block(id).ok_or_else(|| format!("no block {id}"))?;
    let p = atom.decl().params.iter().find(|p| p.name == name);
    p.map(|p| p.default)
        .ok_or_else(|| format!("{id} has no setting {name}"))
}

/// One block in force by id (its face carries the settings in force), for
/// a caller that needs its ports or references as well as its maths.
pub fn block(id: &str) -> Option<Arc<dyn sse_flow::Atom>> {
    here(|p| p.find(id))
}

/// A block in force held for a loop (package RB0): look it up once at the
/// top of a stage, then run it per cell or per step with no lookup and, for
/// a formula block, no allocation. The same bits as [`run`]. A held law
/// keeps the physics it was taken under: take it inside the call that
/// installed the physics (as for [`run`]), never keep it across calls.
#[derive(Clone)]
pub struct Law {
    id: String,
    atom: Arc<dyn sse_flow::Atom>,
    n_in: usize,
    n_out: usize,
}

impl std::fmt::Debug for Law {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Law").field("id", &self.id).finish()
    }
}

impl Law {
    /// The block's id.
    pub fn id(&self) -> &str {
        &self.id
    }
    /// How many inputs it takes, in port order.
    pub fn inputs(&self) -> usize {
        self.n_in
    }
    /// How many outputs it gives, in port order.
    pub fn outputs(&self) -> usize {
        self.n_out
    }
    /// Run it with the settings in force, the outputs written into `out`
    /// (one place per output).
    pub fn run_into(&self, inputs: &[f64], out: &mut [f64]) -> Result<(), String> {
        if inputs.len() != self.n_in {
            return Err(format!(
                "{}: takes {} inputs, got {}",
                self.id,
                self.n_in,
                inputs.len()
            ));
        }
        self.atom
            .eval_into(inputs, &[], out)
            .map_err(|e| format!("{}: {e}", self.id))
    }
    /// Run it and give its first output: the common case of a one-answer law.
    pub fn run1(&self, inputs: &[f64]) -> Result<f64, String> {
        let mut out = [0.0_f64; 8];
        if self.n_out > out.len() {
            return self.run_vec(inputs).map(|v| v[0]);
        }
        self.run_into(inputs, &mut out[..self.n_out])?;
        Ok(out[0])
    }
    /// Its first output at many places, one per place of `out`: each input a
    /// number per place, or one for them all. The same bits as [`Law::run1`]
    /// place by place, each step run down the whole list.
    pub fn run_many(&self, inputs: &[&[f64]], out: &mut [f64]) -> Result<(), String> {
        if inputs.len() != self.n_in || inputs.iter().any(|l| l.len() != 1 && l.len() != out.len())
        {
            return Err(format!(
                "{}: takes {} lists of 1 or {} numbers",
                self.id,
                self.n_in,
                out.len()
            ));
        }
        self.atom
            .eval_many(inputs, &[], out)
            .map_err(|e| format!("{}: {e}", self.id))
    }
    /// Run it and give every output as a list (as [`run`] does).
    pub fn run_vec(&self, inputs: &[f64]) -> Result<Vec<f64>, String> {
        let mut out = vec![0.0; self.n_out];
        self.run_into(inputs, &mut out)?;
        Ok(out)
    }
}

/// A held law with some inputs fixed ([`Law::fixed`]), for a loop that
/// changes only the others.
pub struct FixedLaw {
    law: Law,
    fast: Option<sse_flow::FixedAtom>,
    inputs: Vec<f64>,
    free: Vec<usize>,
}

/// Most inputs a fixed law takes without making a list.
const FEW_INPUTS: usize = 16;

impl Law {
    /// This law with the inputs given fixed (`Some`, in port order): what
    /// depends on them alone is worked out once, here, and each later run
    /// repeats only what the free inputs move. The same bits as
    /// [`Law::run_into`] with every input handed over. Worth it from about
    /// ten runs up.
    pub fn fixed(&self, inputs: &[Option<f64>]) -> Result<FixedLaw, String> {
        if inputs.len() != self.n_in || inputs.len() > FEW_INPUTS {
            return Err(format!(
                "{}: takes {} inputs (at most {FEW_INPUTS} here), got {}",
                self.id,
                self.n_in,
                inputs.len()
            ));
        }
        Ok(FixedLaw {
            fast: self.atom.fixed(inputs, &[]),
            law: self.clone(),
            inputs: inputs.iter().map(|x| x.unwrap_or(0.0)).collect(),
            free: (0..inputs.len()).filter(|k| inputs[*k].is_none()).collect(),
        })
    }
}

impl FixedLaw {
    /// Run it at the free inputs, in port order, the outputs written into
    /// `out`.
    pub fn run_into(&self, free: &[f64], out: &mut [f64]) -> Result<(), String> {
        if free.len() != self.free.len() {
            return Err(format!(
                "{}: {} inputs are free, got {}",
                self.law.id,
                self.free.len(),
                free.len()
            ));
        }
        let mut x = [0.0_f64; FEW_INPUTS];
        let x = &mut x[..self.inputs.len()];
        x.copy_from_slice(&self.inputs);
        for (k, v) in self.free.iter().zip(free) {
            x[*k] = *v;
        }
        match &self.fast {
            Some(f) if f(x, out).is_some() => Ok(()),
            _ => self.law.run_into(x, out),
        }
    }
}

/// The block in force by id, held for a loop ([`Law`]).
pub fn law(id: &str) -> Result<Law, String> {
    let atom = block(id).ok_or_else(|| format!("no block {id}"))?;
    let (n_in, n_out) = (atom.decl().inputs.len(), atom.decl().outputs.len());
    Ok(Law {
        id: id.to_string(),
        atom,
        n_in,
        n_out,
    })
}

/// The blocks in force as a registry, to compile a flow against: a flow
/// compiled this way gets each block's settings in force, with its own
/// node settings on top.
pub fn registry() -> sse_flow::AtomRegistry {
    in_force().blocks.registry()
}

/// A value worked out from the physics in force once and kept with it
/// (design section 4 rule 2: every cache names its physics). `key` names
/// the value and its type; the same key must always give the same type.
/// A new physics (an edit) starts with nothing kept.
pub fn memo<T: Send + Sync + 'static>(key: &'static str, make: impl FnOnce() -> T) -> Arc<T> {
    let p = in_force();
    if let Some(v) = p.memo.lock().expect("memo lock").get(key) {
        return v
            .clone()
            .downcast::<T>()
            .unwrap_or_else(|_| panic!("memo {key} kept with another type"));
    }
    // Worked out without the lock held, so `make` may itself use `memo`.
    let v: Arc<T> = Arc::new(make());
    let mut m = p.memo.lock().expect("memo lock");
    let kept = m
        .entry(key)
        .or_insert_with(|| v.clone() as Arc<dyn Any + Send + Sync>)
        .clone();
    kept.downcast::<T>()
        .unwrap_or_else(|_| panic!("memo {key} kept with another type"))
}

/// [`memo`] for a value that also depends on what it is `given`: worked out
/// once for each different `given`, for the physics in force. For a table or
/// a sum that a loop would otherwise work out again at every place. `key`
/// names the value and both its types.
pub fn memo_for<K, T>(key: &'static str, given: &K, make: impl FnOnce() -> T) -> Arc<T>
where
    K: Clone + PartialEq + Send + Sync + 'static,
    T: Send + Sync + 'static,
{
    memo(key, quick::Answers::<K, T>::default).get(given, make)
}

/// A sheet constant in force by its sheet id (`"M_sun"`, `"G"`), read from
/// the stack's sheet; none outside a call or when the sheet lacks the row.
/// The door for a new constant read until ER4's fast table lands.
pub fn constant(id: &str) -> Option<f64> {
    now().and_then(|p| p.constant(id))
}

/// A sheet constant in force by its sheet id, the shipped sheet's outside a
/// call or when the stack lacks the row (as [`row`] does for rows).
pub fn constant_or_base(id: &str) -> Option<f64> {
    static BASE: OnceLock<quick::Constants> = OnceLock::new();
    here(|p| p.constant(id)).or_else(|| {
        let kept = BASE.get_or_init(quick::Constants::default);
        kept.get(id, || base_sheet().constant(id))
    })
}

/// The shipped master data sheet, built once: what a compiled reader falls
/// back on outside a call, where the physics in force has no sheet.
fn base_sheet() -> &'static Reference {
    static S: OnceLock<Reference> = OnceLock::new();
    S.get_or_init(Reference::base)
}

/// A constant of the sheet in force by id (`"M_sun"`), for compiled code that
/// feeds a block in SI units; the shipped sheet's outside a call or when the
/// stack lacks it (as [`row`] does for rows).
pub fn constant_or_shipped(id: &str) -> Option<f64> {
    constant_or_base(id)
}

/// The sheet in force when it carries `table`, else the shipped sheet (outside
/// a call, or a stack whose sheet lacks that table): for a reader that needs a
/// whole table, as the substance door does, with the same fallback as [`row`].
pub fn sheet_with(table: &str) -> Arc<Reference> {
    static BASE: OnceLock<Arc<Reference>> = OnceLock::new();
    let s = in_force().sheet().clone();
    if s.tables.get(table).is_some_and(|t| !t.is_empty()) {
        s
    } else {
        BASE.get_or_init(|| Arc::new(base_sheet().clone())).clone()
    }
}

/// A row of the sheet in force by table and id (`"mixtures"`,
/// `"mantle-rock"`), for compiled code that reads a material's numbers; the
/// shipped sheet's row outside a call or when the stack lacks it.
pub fn row(table: &str, id: &str) -> Option<serde_json::Map<String, serde_json::Value>> {
    let p = in_force();
    p.sheet()
        .row(table, id)
        .or_else(|| base_sheet().row(table, id))
        .cloned()
}

/// A number on a sheet row by its path below the row (`["thermal",
/// "conductivity"]`): the value of a `{"v": ...}` cell, or a bare number.
pub fn row_number(row: &serde_json::Map<String, serde_json::Value>, path: &[&str]) -> Option<f64> {
    let (first, rest) = path.split_first()?;
    let mut x = row.get(*first)?;
    for k in rest {
        x = x.get(k)?;
    }
    x.get("v")
        .and_then(serde_json::Value::as_f64)
        .or_else(|| x.as_f64())
}

/// A settings block in force as raw data (the topmost pack's
/// `provides.other.<key>`, the floor's when no loaded pack carries it; the
/// floor's outside a call). A compiled reader wants [`read`] instead, which
/// parses once per physics.
pub fn settings(key: &str) -> Option<Value> {
    in_force().settings(key).cloned()
}

/// A guard that puts `p` in force (only this object, not the two older
/// views) until it is dropped, also on a panic. For a loader that has just
/// built a new physics and must read it for the rest of the load.
pub struct Scope(Option<Arc<Physics>>);

impl Scope {
    pub fn new(p: &Arc<Physics>) -> Self {
        Scope(NOW.with(|n| n.replace(Some(p.clone()))))
    }
}

impl Drop for Scope {
    fn drop(&mut self) {
        let back = self.0.take();
        NOW.with(|n| *n.borrow_mut() = back);
    }
}

/// Run `f` with `p` in force, and with its two views set: the constants
/// handle (`c`, which the kernel reads at the call's date) and the sheet
/// for the Look up block. Everything is restored afterwards, also on a panic.
pub fn with<R>(p: &Arc<Physics>, c: Constants, f: impl FnOnce() -> R) -> R {
    struct Restore(Option<Arc<Physics>>);
    impl Drop for Restore {
        fn drop(&mut self) {
            let back = self.0.take();
            NOW.with(|n| *n.borrow_mut() = back);
        }
    }
    let _r = Restore(NOW.with(|n| n.replace(Some(p.clone()))));
    sse_core::constants::with(c, || sse_flow::sheet::with(p.sheet_door(), f))
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod door_tests;

#[cfg(test)]
mod floor_requires_tests;

#[cfg(test)]
mod block_tests;
#[cfg(test)]
mod law_tests;
#[cfg(test)]
mod quick_tests;
#[cfg(test)]
mod repeat_tests;
