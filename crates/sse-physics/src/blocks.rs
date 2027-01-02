//! The block door (track ER, package ER2; edits-reach design 3.1 and 4).
//!
//! The block library in force: every shipped block, with the settings this
//! stack gives it. A pack edits a block with `provides.blocks` (id, new
//! settings, and what it replaces); the edit applies everywhere the block
//! runs in this universe (Alex, 26 Nov, ruling 4). A value typed on one node
//! of one flow still wins there, because a flow is compiled against the
//! library in force and its own node settings are applied on top.
//!
//! Compiled code runs a block through [`crate::run`]; flows are compiled
//! against [`crate::registry`].
//!
//! ER3a: the formula blocks come from the stack: every pack's
//! `provides.formulas` (the base pack carries all of them), or, when no
//! pack in the stack carries any, the floor (the built-in base pack's). The
//! library's hash ([`Blocks::hash`]) is part of the physics hash.
//!
//! ER3c: a block edit may give a block a new working, a box in the stack
//! that keeps the block's contract (the same inputs and outputs by name, in
//! the same dimensions), so every caller runs the new working unchanged and
//! a working that breaks the contract is refused, naming what differs.

use semver::{Version, VersionReq};
use sse_core::{ContentHash, QuantityKind, Units};
use sse_flow::boxes::{BoxDoc, BoxSource};
use sse_flow::flow::{InputValue, SourceLabel};
use sse_flow::{
    Atom, AtomDecl, AtomError, AtomRegistry, Call, Context, DimRule, Flow, Out, Port, Val,
};
use sse_formula::FormulaAtom;
use sse_pack::PackManifest;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, OnceLock};

/// The pack the shipped blocks belong to (their formula files live in it).
pub const SHIPPED_BY: &str = "sse.base-physics";

/// One setting a stack changed: which block, which setting, the shipped
/// value, the value in force, and the pack that set it.
#[derive(Clone, Debug, PartialEq)]
pub struct SettingEdit {
    pub block: String,
    pub setting: String,
    pub shipped: f64,
    pub value: f64,
    pub pack: String,
}

/// One block a stack gave a new working (ER3c): which block, the box that
/// works it out now, and the pack that said so.
#[derive(Clone, Debug, PartialEq)]
pub struct WorkingEdit {
    pub block: String,
    pub r#box: String,
    pub pack: String,
}

/// The block library in force.
pub struct Blocks {
    pub(crate) by_id: BTreeMap<String, Arc<dyn Atom>>,
    pub(crate) edits: Vec<SettingEdit>,
    pub(crate) workings: Vec<WorkingEdit>,
    /// CB1: the blocks worked in kernel code (their working is locked).
    pub(crate) code: std::collections::BTreeSet<String>,
    pub(crate) hash: ContentHash,
    /// The blocks of crates above the physics (`extra` of
    /// [`Blocks::from_stack`]: the kernel's logic and tag blocks). A flow in
    /// force may hold them, so a start point runs it with them.
    pub(crate) above: Arc<Vec<Arc<dyn Atom>>>,
}

impl std::fmt::Debug for Blocks {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Blocks")
            .field("blocks", &self.by_id.len())
            .field("edits", &self.edits)
            .field("workings", &self.workings)
            .finish()
    }
}

/// A block in force: the shipped block with a face whose setting defaults
/// are the values in force (the shipped ones where nothing edited it). A
/// caller that passes no settings gets the ones in force, so
/// `eval(inputs, &[])` is always "run it as this universe has it".
struct InForce {
    inner: Box<dyn Atom>,
    decl: AtomDecl,
    /// The settings in force, in the face's order (its defaults), kept so a
    /// held law's run makes no list.
    in_force: Vec<f64>,
}

impl InForce {
    fn new(inner: Box<dyn Atom>, decl: AtomDecl) -> Self {
        let in_force = decl.params.iter().map(|p| p.default).collect();
        InForce {
            inner,
            decl,
            in_force,
        }
    }
    fn settings<'a>(&'a self, params: &'a [f64]) -> &'a [f64] {
        if params.is_empty() {
            &self.in_force
        } else {
            params
        }
    }
}

impl Atom for InForce {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        self.inner.eval(inputs, self.settings(params))
    }
    fn eval_into(&self, inputs: &[f64], params: &[f64], out: &mut [f64]) -> Result<(), AtomError> {
        self.inner.eval_into(inputs, self.settings(params), out)
    }
    fn fixed(&self, inputs: &[Option<f64>], params: &[f64]) -> Option<sse_flow::FixedAtom> {
        self.inner.fixed(inputs, self.settings(params))
    }
    fn eval_many(
        &self,
        inputs: &[&[f64]],
        params: &[f64],
        out: &mut [f64],
    ) -> Result<(), AtomError> {
        self.inner.eval_many(inputs, self.settings(params), out)
    }
    fn eval_typed(&self, inputs: &[Val], params: &[f64], cx: &mut Call) -> Result<Out, AtomError> {
        self.inner.eval_typed(inputs, self.settings(params), cx)
    }
    fn ports(&self, config: Option<&serde_json::Value>) -> Option<(Vec<Port>, Vec<Port>)> {
        self.inner.ports(config)
    }
    fn dim_rule(&self, config: Option<&serde_json::Value>) -> Option<DimRule> {
        self.inner.dim_rule(config)
    }
    fn check_wiring(
        &self,
        config: Option<&serde_json::Value>,
        sources: &[Option<&str>],
    ) -> Result<(), String> {
        self.inner.check_wiring(config, sources)
    }
    fn check_config(&self, config: Option<&serde_json::Value>) -> Result<(), String> {
        self.inner.check_config(config)
    }
}

/// RB8: a code block that loops over another block runs that block as this
/// library has it, never a copy of its law. `only` names the one law that
/// changed; none hands over every law.
pub(crate) fn run_laws_in_force(by_id: &mut BTreeMap<String, Arc<dyn Atom>>, only: Option<&str>) {
    for (id, law) in sse_atoms::loops::LOOPS {
        if only.is_some_and(|o| o != *law) {
            continue;
        }
        let (Some(block), Some(law)) = (by_id.get(*id), by_id.get(*law)) else {
            continue;
        };
        let decl = block.decl().clone();
        if let Some(a) = sse_atoms::loops::over(id, law.clone()) {
            by_id.insert(id.to_string(), Arc::new(InForce::new(a, decl)));
        }
    }
}

/// A block of the library in force, handed to a registry (which owns boxes).
struct Shared(Arc<dyn Atom>);

impl Atom for Shared {
    fn decl(&self) -> &AtomDecl {
        self.0.decl()
    }
    fn eval(&self, inputs: &[f64], params: &[f64]) -> Result<Vec<f64>, AtomError> {
        self.0.eval(inputs, params)
    }
    fn eval_into(&self, inputs: &[f64], params: &[f64], out: &mut [f64]) -> Result<(), AtomError> {
        self.0.eval_into(inputs, params, out)
    }
    fn fixed(&self, inputs: &[Option<f64>], params: &[f64]) -> Option<sse_flow::FixedAtom> {
        self.0.fixed(inputs, params)
    }
    fn eval_many(
        &self,
        inputs: &[&[f64]],
        params: &[f64],
        out: &mut [f64],
    ) -> Result<(), AtomError> {
        self.0.eval_many(inputs, params, out)
    }
    fn eval_typed(&self, inputs: &[Val], params: &[f64], cx: &mut Call) -> Result<Out, AtomError> {
        self.0.eval_typed(inputs, params, cx)
    }
    fn ports(&self, config: Option<&serde_json::Value>) -> Option<(Vec<Port>, Vec<Port>)> {
        self.0.ports(config)
    }
    fn dim_rule(&self, config: Option<&serde_json::Value>) -> Option<DimRule> {
        self.0.dim_rule(config)
    }
    fn check_wiring(
        &self,
        config: Option<&serde_json::Value>,
        sources: &[Option<&str>],
    ) -> Result<(), String> {
        self.0.check_wiring(config, sources)
    }
    fn check_config(&self, config: Option<&serde_json::Value>) -> Result<(), String> {
        self.0.check_config(config)
    }
}

impl Blocks {
    /// The shipped library, as built.
    pub fn shipped() -> Self {
        Self::from_packs(&[]).expect("no edits, nothing to refuse")
    }

    /// The library in force for a stack (bottom first), with the kinds and
    /// units its packs declare and the boxes they provide. A loader that
    /// has the resolved stack calls [`Blocks::from_stack`].
    pub fn from_packs(packs: &[PackManifest]) -> Result<Self, Vec<(String, String)>> {
        let mut kinds = BTreeMap::new();
        let mut units = Units::standard();
        let mut boxes = BTreeMap::new();
        for p in packs {
            for k in &p.provides.quantity_kinds {
                kinds.insert(k.id.clone(), k.clone());
            }
            for u in &p.provides.units {
                units.insert(u.clone());
            }
            for b in &p.provides.boxes {
                boxes.insert(b.id.clone(), b.clone());
            }
        }
        Self::from_stack(packs, &kinds, &units, &boxes, &|_| {})
    }

    /// The library in force for a stack (bottom first): the Rust blocks and
    /// the stack's formula blocks (ER3a), with every pack's
    /// `provides.blocks` applied in order: new settings (ER2) and new
    /// workings (ER3c). A new working is a box from `boxes`, compiled with
    /// `kinds`, `units` and the library before any new working, plus what
    /// `extra` adds (the kernel's logic blocks). Every problem is collected,
    /// as `(pack id, message)`, before refusing.
    pub fn from_stack(
        packs: &[PackManifest],
        kinds: &BTreeMap<String, QuantityKind>,
        units: &Units,
        boxes: &BTreeMap<String, BoxDoc>,
        extra: &dyn Fn(&mut AtomRegistry),
    ) -> Result<Self, Vec<(String, String)>> {
        let mut decls: BTreeMap<String, AtomDecl> = BTreeMap::new();
        let mut owner: BTreeMap<String, String> = BTreeMap::new();
        let mut from: BTreeMap<(String, String), String> = BTreeMap::new();
        let mut shipped: BTreeMap<String, Box<dyn Atom>> = BTreeMap::new();
        let mut issues = vec![];
        let rust: Vec<String> = sse_atoms::rust_atoms()
            .into_iter()
            .map(|a| {
                let id = format!("{}@{}", a.decl().id, a.decl().version);
                shipped.insert(a.decl().id.clone(), a);
                id
            })
            .collect();
        // CB1: every block worked in Rust is a code block (locked working).
        let code: std::collections::BTreeSet<String> = shipped.keys().cloned().collect();
        let (formulas, sources) = formula_blocks(packs)?;
        let mut by_pack: BTreeMap<String, String> = BTreeMap::new();
        for (pack, a) in formulas {
            let id = a.decl().id.clone();
            if shipped.contains_key(&id) {
                let other = by_pack
                    .get(&id)
                    .map_or("a built-in Rust block", String::as_str);
                issues.push((
                    pack.clone(),
                    format!("provides block {id}, already {other}; give a block a new working with provides.blocks instead"),
                ));
                continue;
            }
            by_pack.insert(id.clone(), format!("provided by {pack}"));
            shipped.insert(id, Box::new(a));
        }
        let mut wanted: Vec<(String, String, String)> = vec![];
        let mut seen: BTreeMap<&str, Version> = BTreeMap::new();
        let extra_code = std::cell::OnceCell::new();
        for p in packs {
            for e in &p.provides.blocks {
                let mut bad = |m: String| issues.push((p.id.clone(), m));
                let Some(a) = shipped.get(&e.id) else {
                    // CB2: a code block from a crate above the physics
                    // (added by `extra`) keeps its working too.
                    let code_above = extra_code.get_or_init(|| {
                        let mut probe = AtomRegistry::default();
                        extra(&mut probe);
                        probe
                            .decls()
                            .filter(|d| d.class == Some(sse_flow::BlockClass::Code))
                            .map(|d| d.id.clone())
                            .collect::<std::collections::BTreeSet<String>>()
                    });
                    if code_above.contains(&e.id) {
                        bad(format!(
                            "block {}'s working is kernel code: change it in a PR or a fork",
                            e.id
                        ));
                    } else {
                        bad(format!("edits block {}, but no block has that id", e.id));
                    }
                    continue;
                };
                let now_from = owner.get(&e.id).map_or(SHIPPED_BY, String::as_str);
                if now_from == p.id {
                    bad(format!("edits block {} twice; give it one entry", e.id));
                    continue;
                }
                if e.replaces.pack != now_from {
                    bad(format!(
                        "edits block {} from {}, but it comes from {now_from}",
                        e.id, e.replaces.pack
                    ));
                    continue;
                }
                match (VersionReq::parse(&e.replaces.range), seen.get(now_from)) {
                    (Err(err), _) => {
                        bad(format!(
                            "edits block {}: range {:?}: {err}",
                            e.id, e.replaces.range
                        ));
                        continue;
                    }
                    (_, None) => {
                        bad(format!(
                            "edits block {} from {now_from}, which is not lower in the stack",
                            e.id
                        ));
                        continue;
                    }
                    (Ok(req), Some(v)) if !req.matches(v) => {
                        bad(format!(
                            "edits block {} from {now_from} {}, but the stack has {v}",
                            e.id, e.replaces.range
                        ));
                        continue;
                    }
                    _ => {}
                }
                let d = decls
                    .entry(e.id.clone())
                    .or_insert_with(|| a.decl().clone());
                let mut ok = true;
                for (name, v) in &e.settings {
                    let Some(k) = d.params.iter().position(|q| &q.name == name) else {
                        let have: Vec<&str> = d.params.iter().map(|q| q.name.as_str()).collect();
                        let have = if have.is_empty() {
                            "it has no settings".to_string()
                        } else {
                            format!("its settings are {}", have.join(", "))
                        };
                        bad(format!(
                            "edits block {}: no setting {name:?} ({have})",
                            e.id
                        ));
                        ok = false;
                        continue;
                    };
                    let q = &mut d.params[k];
                    if !v.is_finite() {
                        bad(format!("edits block {}: {name} must be a number", e.id));
                        ok = false;
                        continue;
                    }
                    if let Some((lo, hi)) = q.range {
                        if *v < lo || *v > hi {
                            bad(format!(
                                "edits block {}: {name} {v} is outside its range {lo} to {hi}",
                                e.id
                            ));
                            ok = false;
                            continue;
                        }
                    }
                    q.default = *v;
                    from.insert((e.id.clone(), name.clone()), p.id.clone());
                }
                if let Some(w) = &e.working {
                    wanted.push((e.id.clone(), w.box_id.clone(), p.id.clone()));
                }
                if ok {
                    owner.insert(e.id.clone(), p.id.clone());
                }
            }
            if let Ok(v) = Version::parse(&p.version) {
                seen.insert(p.id.as_str(), v);
            }
        }
        if !issues.is_empty() {
            return Err(issues);
        }
        let mut edits = vec![];
        let mut by_id: BTreeMap<String, Arc<dyn Atom>> = BTreeMap::new();
        for (id, inner) in shipped {
            let decl = decls.remove(&id).unwrap_or_else(|| inner.decl().clone());
            for (q, s) in decl.params.iter().zip(&inner.decl().params) {
                if let Some(pack) = from.get(&(id.clone(), q.name.clone())) {
                    edits.push(SettingEdit {
                        block: id.clone(),
                        setting: q.name.clone(),
                        shipped: s.default,
                        value: q.default,
                        pack: pack.clone(),
                    });
                }
            }
            by_id.insert(id, Arc::new(InForce::new(inner, decl)));
        }
        run_laws_in_force(&mut by_id, None);
        // ER3c: new workings, each compiled against the library before any
        // new working (so one new working never runs another's).
        let mut workings = vec![];
        if !wanted.is_empty() {
            let mut reg = AtomRegistry::default();
            for a in by_id.values() {
                reg.insert(Box::new(Shared(a.clone())));
            }
            extra(&mut reg);
            let reg = Arc::new(reg);
            let kinds = Arc::new(kinds.clone());
            let units = Arc::new(units.clone());
            for (block, box_id, pack) in wanted {
                // CB1: a code block's working is kernel code; the kernel
                // calls that code directly, so a new working would not reach.
                if code.contains(&block) {
                    issues.push((
                        pack,
                        format!(
                            "block {block}'s working is kernel code: change it in a PR or a fork"
                        ),
                    ));
                    continue;
                }
                let contract = by_id[&block].decl().clone();
                match Working::new(&contract, &box_id, boxes, &reg, &kinds, &units) {
                    Ok(w) => {
                        by_id.insert(block.clone(), Arc::new(w));
                        workings.push(WorkingEdit {
                            block,
                            r#box: box_id,
                            pack,
                        });
                    }
                    Err(ms) => issues.extend(ms.into_iter().map(|m| (pack.clone(), m))),
                }
            }
        }
        if !issues.is_empty() {
            return Err(issues);
        }
        if !workings.is_empty() {
            run_laws_in_force(&mut by_id, None);
        }
        let worked: Vec<(&str, &str, Option<ContentHash>)> = workings
            .iter()
            .map(|w| {
                (
                    w.block.as_str(),
                    w.r#box.as_str(),
                    boxes.get(&w.r#box).map(BoxDoc::content_hash),
                )
            })
            .collect();
        let hash = ContentHash::of(&(&rust, &sources, &worked)).expect("the block library hashes");
        let mut above = AtomRegistry::default();
        extra(&mut above);
        let above = Arc::new(above.into_atoms().map(Arc::from).collect());
        Ok(Blocks {
            by_id,
            edits,
            workings,
            code,
            hash,
            above,
        })
    }

    /// The library's hash: the Rust blocks' ids, the formula blocks' text
    /// and every new working. Two stacks with the same library share it, so
    /// it is part of the physics hash (ER3a).
    pub fn hash(&self) -> ContentHash {
        self.hash
    }

    /// The blocks this stack gave a new working, in stack order.
    pub fn workings(&self) -> &[WorkingEdit] {
        &self.workings
    }

    /// This library with some blocks' settings changed (SI), for trying a
    /// change before it is adopted; a load builds its library with
    /// [`Blocks::from_stack`]. Problems come back in words.
    pub fn with_settings(
        &self,
        wanted: &BTreeMap<String, BTreeMap<String, f64>>,
    ) -> Result<Blocks, Vec<String>> {
        let mut by_id = self.by_id.clone();
        let mut edits = self.edits.clone();
        let mut problems = vec![];
        for (block, settings) in wanted {
            let Some(a) = self.by_id.get(block) else {
                problems.push(format!("there is no block {block}"));
                continue;
            };
            let mut decl = a.decl().clone();
            for (name, v) in settings {
                let Some(q) = decl.params.iter_mut().find(|q| &q.name == name) else {
                    problems.push(format!("block {block} has no setting {name}"));
                    continue;
                };
                if !v.is_finite() || q.range.is_some_and(|(lo, hi)| *v < lo || *v > hi) {
                    problems.push(format!("block {block}: {name} {v} is outside its range"));
                    continue;
                }
                edits.push(SettingEdit {
                    block: block.clone(),
                    setting: name.clone(),
                    shipped: q.default,
                    value: *v,
                    pack: String::new(),
                });
                q.default = *v;
            }
            by_id.insert(
                block.clone(),
                Arc::new(InForce::new(Box::new(Shared(a.clone())), decl)),
            );
        }
        if !problems.is_empty() {
            return Err(problems);
        }
        for block in wanted.keys() {
            run_laws_in_force(&mut by_id, Some(block));
        }
        let hash = ContentHash::of(&(self.hash, wanted)).expect("the block library hashes");
        Ok(Blocks {
            by_id,
            edits,
            workings: self.workings.clone(),
            code: self.code.clone(),
            hash,
            above: self.above.clone(),
        })
    }

    /// This library with more blocks given new workings, each a box from
    /// `boxes` that must keep the block's contract, compiled against this
    /// library plus what `extra` adds. For trying a change before it is
    /// adopted (`try_changes`); a load builds its library with
    /// [`Blocks::from_stack`]. Problems come back in words.
    pub fn with_workings(
        &self,
        wanted: &[(String, String)],
        kinds: &BTreeMap<String, QuantityKind>,
        units: &Units,
        boxes: &BTreeMap<String, BoxDoc>,
        extra: &dyn Fn(&mut AtomRegistry),
    ) -> Result<Blocks, Vec<String>> {
        let mut reg = AtomRegistry::default();
        for a in self.by_id.values() {
            reg.insert(Box::new(Shared(a.clone())));
        }
        extra(&mut reg);
        let (reg, kinds, units) = (
            Arc::new(reg),
            Arc::new(kinds.clone()),
            Arc::new(units.clone()),
        );
        let mut by_id = self.by_id.clone();
        let mut workings = self.workings.clone();
        let mut problems = vec![];
        for (block, box_id) in wanted {
            let Some(a) = self.by_id.get(block) else {
                problems.push(format!("there is no block {block} to give a new working"));
                continue;
            };
            if self.code.contains(block) {
                problems.push(format!(
                    "block {block}'s working is kernel code: change it in a PR or a fork"
                ));
                continue;
            }
            match Working::new(a.decl(), box_id, boxes, &reg, &kinds, &units) {
                Ok(w) => {
                    by_id.insert(block.clone(), Arc::new(w));
                    workings.push(WorkingEdit {
                        block: block.clone(),
                        r#box: box_id.clone(),
                        pack: String::new(),
                    });
                }
                Err(ms) => problems.extend(ms),
            }
        }
        if !problems.is_empty() {
            return Err(problems);
        }
        let worked: Vec<(&str, &str, Option<ContentHash>)> = workings
            .iter()
            .map(|w| {
                (
                    w.block.as_str(),
                    w.r#box.as_str(),
                    boxes.get(&w.r#box).map(BoxDoc::content_hash),
                )
            })
            .collect();
        let hash = ContentHash::of(&(self.hash, &worked)).expect("the block library hashes");
        Ok(Blocks {
            by_id,
            edits: self.edits.clone(),
            workings,
            code: self.code.clone(),
            hash,
            above: self.above.clone(),
        })
    }

    /// CB1: whether a block is worked in kernel code (its working is
    /// locked: changed only in a PR or a fork).
    pub fn is_code(&self, id: &str) -> bool {
        self.code.contains(id)
    }

    /// One block in force by id.
    pub fn get(&self, id: &str) -> Option<&Arc<dyn Atom>> {
        self.by_id.get(id)
    }

    /// Every block in force, by id.
    pub fn iter(&self) -> impl Iterator<Item = (&str, &Arc<dyn Atom>)> {
        self.by_id.iter().map(|(k, v)| (k.as_str(), v))
    }

    /// The settings this stack changed, by block then setting.
    pub fn edits(&self) -> &[SettingEdit] {
        &self.edits
    }

    /// Put every block in force into `r` (a registry that also holds the
    /// kernel's logic and toy blocks, say).
    pub fn insert_into(&self, r: &mut AtomRegistry) {
        for a in self.by_id.values() {
            r.insert(Box::new(Shared(a.clone())));
        }
    }

    /// The blocks in force as a registry, for compiling a flow.
    pub fn registry(&self) -> AtomRegistry {
        let mut r = AtomRegistry::default();
        self.insert_into(&mut r);
        r
    }

    /// As [`Blocks::registry`], with the blocks of the crates above too: what
    /// a flow in force was compiled against, so what it runs against.
    pub fn flow_registry(&self) -> AtomRegistry {
        let mut r = self.registry();
        for a in self.above.iter() {
            r.insert(Box::new(Shared(a.clone())));
        }
        r
    }

    /// Run one block with its settings in force: its outputs in port order.
    pub fn run(&self, id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
        let a = self.get(id).ok_or_else(|| format!("no block {id}"))?;
        a.eval(inputs, &[]).map_err(|e| format!("{id}: {e}"))
    }
}

/// The formula blocks of a stack and the content hash of each source: every
/// pack's `provides.formulas`, bottom first, or the floor's when no pack in
/// the stack carries any. Parsed formulas are kept by content, so loading
/// the same base pack again costs one hash.
#[allow(clippy::type_complexity)]
fn formula_blocks(
    packs: &[PackManifest],
) -> Result<(Vec<(String, FormulaAtom)>, Vec<ContentHash>), Vec<(String, String)>> {
    static PARSED: OnceLock<Mutex<BTreeMap<ContentHash, Arc<Vec<FormulaAtom>>>>> = OnceLock::new();
    static FLOOR: OnceLock<ContentHash> = OnceLock::new();
    let carrying: Vec<&PackManifest> = packs
        .iter()
        .filter(|p| !p.provides.formulas.is_empty())
        .collect();
    if carrying.is_empty() {
        let h = *FLOOR.get_or_init(|| {
            let docs: Vec<&serde_json::Value> = sse_atoms::formulas::files()
                .into_iter()
                .map(|(_, d)| d)
                .collect();
            ContentHash::of(&docs).expect("the floor's formulas hash")
        });
        let atoms = sse_atoms::formulas::loaded()
            .iter()
            .map(|a| (crate::blocks::SHIPPED_BY.to_string(), a.clone()))
            .collect();
        return Ok((atoms, vec![h]));
    }
    let cache = PARSED.get_or_init(Default::default);
    let mut out = vec![];
    let mut sources = vec![];
    let mut issues = vec![];
    for p in carrying {
        let docs: Vec<serde_json::Value> = match p
            .provides
            .formulas
            .iter()
            .map(serde_json::to_value)
            .collect::<Result<_, _>>()
        {
            Ok(d) => d,
            Err(e) => {
                issues.push((p.id.clone(), format!("formulas do not read: {e}")));
                continue;
            }
        };
        let h = ContentHash::of(&docs).expect("formulas hash");
        sources.push(h);
        let hit = cache.lock().expect("formula cache").get(&h).cloned();
        let parsed = match hit {
            Some(a) => a,
            None => match sse_atoms::formulas::parse(&docs) {
                Ok(a) => {
                    let a = Arc::new(a);
                    let mut c = cache.lock().expect("formula cache");
                    // A handful of packs of formulas in a session at most;
                    // the oldest goes past eight.
                    if c.len() >= 8 {
                        let first = *c.keys().next().expect("non-empty");
                        c.remove(&first);
                    }
                    c.insert(h, a.clone());
                    a
                }
                Err(e) => {
                    issues.push((p.id.clone(), e));
                    continue;
                }
            },
        };
        out.extend(parsed.iter().map(|a| (p.id.clone(), a.clone())));
    }
    if issues.is_empty() {
        Ok((out, sources))
    } else {
        Err(issues)
    }
}

/// A block worked out by a box that keeps its contract (ER3c). Its face is
/// the block's own; its maths is the box's flow.
struct Working {
    decl: AtomDecl,
    flow: Flow,
    /// The box output each of the block's outputs reads, in port order.
    outputs: Vec<String>,
    /// Whether the box reads each of the block's inputs, in port order.
    reads: Vec<bool>,
    reg: Arc<AtomRegistry>,
    kinds: Arc<BTreeMap<String, QuantityKind>>,
    units: Arc<Units>,
}

struct Boxes<'a>(&'a BTreeMap<String, BoxDoc>);
impl BoxSource for Boxes<'_> {
    fn get_box(&self, id: &str) -> Option<&BoxDoc> {
        self.0.get(id)
    }
}

impl Working {
    fn new(
        contract: &AtomDecl,
        box_id: &str,
        boxes: &BTreeMap<String, BoxDoc>,
        reg: &Arc<AtomRegistry>,
        kinds: &Arc<BTreeMap<String, QuantityKind>>,
        units: &Arc<Units>,
    ) -> Result<Self, Vec<String>> {
        let id = &contract.id;
        let Some(b) = boxes.get(box_id) else {
            return Err(vec![format!(
                "gives block {id} the working of box {box_id}, which no pack in the stack provides"
            )]);
        };
        let cx = Context {
            atoms: reg,
            kinds,
            units,
        };
        let src = Boxes(boxes);
        let face = sse_flow::boxes::box_decl(b, &cx, &src).map_err(|es| {
            es.iter()
                .map(|e| format!("block {id}'s new working {box_id}: {e}"))
                .collect::<Vec<_>>()
        })?;
        let mut problems = contract_problems(contract, &face);
        for p in contract.inputs.iter().chain(&contract.outputs) {
            if p.shape.is_some() {
                problems.push(format!(
                    "block {id}'s port {} is not a plain number, so its working stays built in",
                    p.name
                ));
            }
        }
        if !problems.is_empty() {
            return Err(problems
                .into_iter()
                .map(|m| format!("block {id}'s new working {box_id} breaks its contract: {m}"))
                .collect());
        }
        let c = sse_flow::boxes::compile_box(b, &cx, &src).map_err(|es| {
            es.iter()
                .map(|e| format!("block {id}'s new working {box_id}: {e}"))
                .collect::<Vec<_>>()
        })?;
        let outputs = contract
            .outputs
            .iter()
            .map(|o| c.outputs[&o.name].clone())
            .collect();
        let reads = contract
            .inputs
            .iter()
            .map(|p| face.inputs.iter().any(|q| q.name == p.name))
            .collect();
        Ok(Working {
            decl: contract.clone(),
            flow: c.flow,
            outputs,
            reads,
            reg: reg.clone(),
            kinds: kinds.clone(),
            units: units.clone(),
        })
    }
}

/// How a box's face differs from a block's contract, in words: an input
/// it takes beyond the contract, an output it lacks, or a dimension that
/// differs. Empty when the box keeps the contract. A box may leave out an
/// input the block takes (a letter now fed from a table or a number):
/// callers still pass it and the box does not read it (design of editing
/// physics by hand, section 10, "Feed from a table").
pub fn contract_problems(contract: &AtomDecl, face: &AtomDecl) -> Vec<String> {
    let mut out = vec![];
    for p in &contract.inputs {
        if let Some(q) = face.inputs.iter().find(|q| q.name == p.name) {
            if q.dim != p.dim {
                out.push(format!(
                    "{} is [{}] in the block but [{}] in the box",
                    p.name, p.dim, q.dim
                ));
            }
        }
    }
    for q in &face.inputs {
        if !contract.inputs.iter().any(|p| p.name == q.name) {
            out.push(format!(
                "it needs {}, which no caller of the block passes",
                q.name
            ));
        }
    }
    for p in &contract.outputs {
        match face.outputs.iter().find(|q| q.name == p.name) {
            None => out.push(format!(
                "it gives no {} [{}], which callers read",
                p.name, p.dim
            )),
            Some(q) if q.dim != p.dim => out.push(format!(
                "{} is [{}] in the block but [{}] in the box",
                p.name, p.dim, q.dim
            )),
            _ => {}
        }
    }
    out
}

impl Atom for Working {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, inputs: &[f64], _params: &[f64]) -> Result<Vec<f64>, AtomError> {
        let cx = Context {
            atoms: &self.reg,
            kinds: &self.kinds,
            units: &self.units,
        };
        let ins: BTreeMap<String, InputValue> = self
            .decl
            .inputs
            .iter()
            .zip(inputs)
            .zip(&self.reads)
            .filter(|(_, read)| **read)
            .map(|((p, v), _)| {
                (
                    p.name.clone(),
                    InputValue {
                        q: sse_core::Quantity::si(*v, p.dim),
                        source: SourceLabel::Derived,
                    },
                )
            })
            .collect();
        let ev = self
            .flow
            .eval(&cx, &ins)
            .map_err(|e| AtomError(e.to_string()))?;
        self.outputs
            .iter()
            .map(|r| {
                ev.value_of(r)
                    .and_then(Val::num)
                    .ok_or_else(|| AtomError(format!("{} gave no number for {r}", self.decl.id)))
            })
            .collect()
    }
}
