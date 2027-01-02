//! The settings door (package SD1; proposal
//! `handover/design/SSE4-settings-door-proposal.md`, accepted by Alex 6 Dec
//! 2026): the declared floor under every stack, and typed settings parsed
//! once per physics.
//!
//! **The floor.** The key table (`sse_pack::keys`) names, for each key the
//! kernel used to read from a built-in pack by hand, the built-in pack (or
//! side file) that supplies it. [`floor`] is those blocks as one manifest per
//! built-in pack, carrying only its floor keys (no flows, units or sheet:
//! those still come from the loaded stack). The physics in force reads the
//! floor's blocks, then the loaded packs': a loaded pack replaces a floor
//! value and cannot remove one. A loaded copy of a built-in pack (the same
//! id) replaces the floor blocks it carries.
//!
//! **Typed reads.** [`read`] returns a crate's settings type as the stack in
//! force has it, parsed once per physics with the crate's own loader
//! ([`Settings::from_stack`]) over [`crate::Physics::stack`]. Outside a call
//! it is the floor's, which is exactly what the built-in pack gave, so every
//! unit golden is unchanged. The kernel parses each loaded pack's blocks when
//! the stack loads and refuses a pack whose block does not read, so a read
//! inside a call does not fail.
use crate::{in_force, Physics};
use sse_core::cbor::Value;
use sse_pack::PackManifest;
use std::any::Any;
use std::sync::{Arc, OnceLock};

/// A settings type the door can hand out: its key (for refusals and the key
/// table check) and the crate's loader over a stack, bottom first.
pub trait Settings: Send + Sync + Sized + 'static {
    /// The `provides.other` key it is read from (the main one, when it reads several).
    const KEY: &'static str;
    /// Read it from a stack, bottom first, as the crate's `from_packs` does.
    fn from_stack(stack: &[PackManifest]) -> Result<Self, String>;
}

/// The declared floor: one manifest per built-in pack named as a floor in
/// the key table, carrying only its floor keys, in key-table order of first
/// appearance (which is fixed). Built once; the built-in files are fixed
/// for the kernel's life.
pub fn floor() -> &'static [PackManifest] {
    static F: OnceLock<Vec<PackManifest>> = OnceLock::new();
    F.get_or_init(build_floor)
}

fn build_floor() -> Vec<PackManifest> {
    // Each built-in pack named as a floor, parsed once: (full, floor-only).
    let mut packs: Vec<(String, PackManifest, PackManifest)> = Vec::new();
    for row in sse_pack::keys::table() {
        let Some((file, dir)) = row.floor_file() else {
            continue;
        };
        let i = match packs.iter().position(|(d, _, _)| d == &dir) {
            Some(i) => i,
            None => {
                let text = sse_builtin::text(&format!("packs/{dir}/pack.json"));
                let full = PackManifest::from_json(text)
                    .unwrap_or_else(|e| panic!("built-in pack {dir} reads: {e}"));
                let mut bare = full.clone();
                bare.provides = sse_pack::Provides::default();
                bare.replaces.clear();
                bare.requires.clear();
                // FG1: the names of its figures come with their blocks (words
                // only: the key is not physics).
                if let Some(f) = full.provides.other.get("figures") {
                    bare.provides.other.insert("figures".into(), f.clone());
                }
                packs.push((dir.clone(), full, bare));
                packs.len() - 1
            }
        };
        let value: Value = if row.floor_is_file() {
            sse_core::json::from_text(sse_builtin::text(&file))
                .unwrap_or_else(|e| panic!("built-in floor file {file} reads: {e}"))
        } else {
            packs[i]
                .1
                .provides
                .other
                .get(&row.key)
                .cloned()
                .unwrap_or_else(|| panic!("built-in pack {dir} has no {} block", row.key))
        };
        packs[i].2.provides.other.insert(row.key.clone(), value);
    }
    packs.into_iter().map(|(_, _, bare)| bare).collect()
}

/// Resolve a stack over the declared floor ([`sse_pack::resolve_over`]): a
/// requirement no lower pack meets is met by a built-in floor pack, so a
/// pack may require a built-in catalogue (the Solar System for the history
/// of spaceflight) without it being loaded. The built-in data sheet counts as
/// beneath every stack here too, since a stack without one reads that one
/// (`sse_reference::refs::sheet_of`); a flow's Look up still wants it loaded.
/// The one resolve the kernel's `load_stack` and `sse pack-info` use.
///
/// # Errors
/// Every problem with the stack, as [`sse_pack::resolve`] finds them.
pub fn resolve_on_floor(
    stack: &[PackManifest],
    kernel_version: &str,
) -> Result<sse_pack::ResolvedStack, Vec<sse_pack::StackIssue>> {
    let sheet_asked = stack
        .iter()
        .any(|p| p.requires.iter().any(|r| r.id == SHEET_PACK))
        && !stack.iter().any(|p| p.id == SHEET_PACK);
    if !sheet_asked {
        return sse_pack::resolve_over(stack, kernel_version, floor());
    }
    let mut under = floor().to_vec();
    under.push(bare_sheet().clone());
    sse_pack::resolve_over(stack, kernel_version, &under)
}

const SHEET_PACK: &str = "sse.base-reference";

/// The built-in data sheet's pack by name and version only. Read once, and
/// only when a pack requires it and the stack has none.
fn bare_sheet() -> &'static PackManifest {
    static S: OnceLock<PackManifest> = OnceLock::new();
    S.get_or_init(|| {
        let mut p = PackManifest::from_json(sse_reference::base_pack())
            .unwrap_or_else(|e| panic!("the built-in data sheet reads: {e}"));
        p.provides = sse_pack::Provides::default();
        p.replaces.clear();
        p.requires.clear();
        p
    })
}

/// The settings stack for loaded packs: the floor's blocks, then the loaded
/// packs, bottom first. A floor block is left out where a loaded copy of the
/// same built-in pack (the same id) carries that key: the copy replaces it.
/// Without the loaded packs' flows and formulas, which are no settings: they
/// are in the flows and blocks in force, and were a third of a kernel's memory
/// held a second time.
pub fn with_floor(loaded: &[PackManifest]) -> Vec<PackManifest> {
    let mut out: Vec<PackManifest> = Vec::new();
    for f in floor() {
        let mut f = f.clone();
        for p in loaded.iter().filter(|p| p.id == f.id) {
            for k in p.provides.other.keys() {
                f.provides.other.remove(k);
            }
        }
        if !f.provides.other.is_empty() {
            out.push(f);
        }
    }
    out.extend(loaded.iter().cloned().map(|mut p| {
        (p.provides.flows, p.provides.formulas) = (vec![], vec![]);
        p
    }));
    out
}

impl Physics {
    /// A settings type as this physics has it, parsed once and kept.
    pub fn read<T: Settings>(&self) -> Result<Arc<T>, String> {
        let name = std::any::type_name::<T>();
        if let Some(v) = self.typed.lock().expect("typed lock").get(name) {
            return Ok(v
                .clone()
                .downcast::<T>()
                .unwrap_or_else(|_| panic!("settings {name} kept with another type")));
        }
        // Parsed without the lock held, so a loader may itself read others.
        let v: Arc<T> = Arc::new(T::from_stack(self.stack())?);
        let mut m = self.typed.lock().expect("typed lock");
        let kept = m
            .entry(name)
            .or_insert_with(|| v.clone() as Arc<dyn Any + Send + Sync>)
            .clone();
        Ok(kept
            .downcast::<T>()
            .unwrap_or_else(|_| panic!("settings {name} kept with another type")))
    }
}

/// A settings type in force: the stack's, parsed once per physics; the
/// floor's outside a call. The one door a compiled reader takes.
///
/// # Panics
/// When the settings in force do not read. The kernel refuses a stack whose
/// blocks do not read when it loads, so inside a call this is a programming
/// error (a type read that the kernel's load check does not list).
pub fn read<T: Settings>() -> Arc<T> {
    try_read::<T>().unwrap_or_else(|e| panic!("{} settings in force do not read: {e}", T::KEY))
}

/// As [`read`], with the reason when the settings in force do not read.
pub fn try_read<T: Settings>() -> Result<Arc<T>, String> {
    in_force().read::<T>()
}
