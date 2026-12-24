//! SSE4 packs (H7): one declarative format, several roles, stacked in a
//! declared order. This crate validates a stack and resolves it into the
//! active quantity kinds, units and flows, with exactly one publisher per
//! (hook, quantity kind), explicit overrides only, and fictional labels that
//! propagate to everything downstream.
#![forbid(unsafe_code)]

use semver::{Version, VersionReq};
use serde::{Deserialize, Serialize};
use sse_core::cbor::Value;
use sse_core::quantity::Unit;
use sse_core::{ContentHash, QuantityKind};
use sse_flow::FlowDoc;
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

pub mod keys;
pub mod label;
pub mod layering;
pub mod push;
pub mod trust;

pub use label::{about_of, label_of, About, PackLabel};
pub use layering::{layering, Layering};

/// The pack contract version (handover/design/SSE4-pack-contract.md). It
/// moves only when what a pack may say changes; `/2` is the launch freeze
/// (one id grammar, unknown fields refused, the renamed settings keys).
pub const PACK_FORMAT: &str = "sse.pack/2";

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PackKind {
    BasePhysics,
    Physics,
    Universe,
    GameSystem,
    Presentation,
    Suite,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Requirement {
    pub id: String,
    /// Semver range, e.g. "^0.1".
    pub range: String,
}

/// An explicit override of a lower pack's flow or box (`replaces: id@range`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Replacement {
    /// Id of the flow or box being replaced (they share one namespace).
    pub flow: String,
    /// Pack that provides it. A data thing (`observe/views/scanned`) may
    /// leave it empty: the pack then replaces that thing in whichever lower
    /// pack defines it, if any (a game pack that brings its own views does
    /// not know which campaign it lands on). Flows and boxes always name it.
    #[serde(default)]
    pub pack: String,
    /// Versions of that pack this override is written against (empty with
    /// an empty `pack`).
    #[serde(default)]
    pub range: String,
}

/// A block edit (ER2, edits-reach design 3.1): new settings for a block
/// wherever it runs in this stack. A setting typed on one node of one flow
/// still wins there. Like a flow override it names what it replaces, so no
/// block changes silently: the shipped blocks belong to `sse.base-physics`,
/// and a pack that edits a block another pack already edited names that pack.
/// The block id, the setting names and their allowed ranges are checked
/// when the stack loads (`sse-physics`), where the library is known.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BlockEdit {
    /// The block's id, e.g. `sse.light.stellar_wind`.
    pub id: String,
    /// Setting name to its new value, in SI.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub settings: BTreeMap<String, f64>,
    /// A new working for the block, keeping its contract (ER3c): the same
    /// inputs, outputs, kinds and units, so every caller runs it unchanged.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub working: Option<BlockWorking>,
    /// The pack whose version of the block this edit replaces, and the
    /// versions of it the edit is written against.
    pub replaces: BlockReplaces,
}

/// A block's new working (ER3c): a box in the stack, named by id, whose
/// inputs and outputs are the block's own ports by name. `from` is the
/// fingerprint of the working it was written against, so a later base that
/// changes that working can say so.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BlockWorking {
    #[serde(rename = "box")]
    pub box_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
}

/// What a block edit replaces: the pack the block comes from and its range.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BlockReplaces {
    pub pack: String,
    pub range: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Provides {
    #[serde(default)]
    pub quantity_kinds: Vec<QuantityKind>,
    #[serde(default)]
    pub units: Vec<Unit>,
    #[serde(default)]
    pub flows: Vec<FlowDoc>,
    /// Boxes (J3): flows of blocks used as one block, `id@version`. Left out
    /// when empty, so a pack without boxes hashes as before.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub boxes: Vec<sse_flow::BoxDoc>,
    /// Content not yet interpreted by the kernel (rules, sifters, data views,
    /// screens, skins, vocab, catalogues...). Carried and hashed.
    #[serde(default)]
    pub other: BTreeMap<String, Value>,
    /// The master data sheet (matter pack design, MP1): tables of
    /// constants, elements, isotopes, substances, mixtures, reactions and
    /// sources, read by `sse-reference`. Left out when empty, so a pack
    /// without it hashes as before.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub reference: BTreeMap<String, Value>,
    /// Block edits (ER2): new settings for a block wherever it runs. Left
    /// out when empty, so a pack without them hashes as before.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub blocks: Vec<BlockEdit>,
    /// Formula blocks (ER3a): `sse.formulas/1` documents, each a family of
    /// blocks whose maths is an Equation. The block library in force is
    /// built from these (`sse-physics`), so the base pack's formulas are
    /// its data, in its content hash. Left out when empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub formulas: Vec<Value>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackManifest {
    pub format: String,
    /// Namespaced: `publisher.name`.
    pub id: String,
    pub version: String,
    pub kind: Vec<PackKind>,
    #[serde(default)]
    pub requires: Vec<Requirement>,
    /// SP3: packs this one "looks better with", offered unticked on the
    /// "this needs" sheet and never required. Left out when empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub suggests: Vec<Requirement>,
    /// SP3: the one `about` block (title, summary, maker, shelf, credits,
    /// notice, fan setting, downloaded data, changes). Only an object is
    /// read; left out when empty, so existing packs keep their hashes. Read
    /// it through [`about_of`], which also takes the older spellings.
    #[serde(
        default,
        deserialize_with = "label::about_object",
        skip_serializing_if = "Option::is_none"
    )]
    pub about: Option<About>,
    /// A label only since `sse.pack/2`: the contract is `format`. Kept so a
    /// pack may say which kernel it was written against; never checked.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kernel_range: Option<String>,
    /// Invented physics: everything downstream is labelled fictional.
    #[serde(default)]
    pub fictional: bool,
    #[serde(default)]
    pub replaces: Vec<Replacement>,
    #[serde(default)]
    pub provides: Provides,
    #[serde(default)]
    pub seed_namespace: Option<String>,
    pub licence: String,
    /// ND6: the sources this pack cites. Left out when empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sources: Vec<trust::Source>,
    /// ND6: the simplifications it makes, each with what it stands in for.
    /// Its fitted and assumed Model numbers are added to this list by the
    /// kernel; they need not be written here.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fudges: Vec<trust::Fudge>,
    /// ND6: published numbers its flows should give back, run on load.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reproduction: Vec<trust::Check>,
}

impl PackManifest {
    /// A pack from its text. Its numbers are read by value, as
    /// [`json_numbers`] says, so the text and the browser's copy of it are
    /// one pack with one hash.
    pub fn from_json(s: &str) -> Result<Self, String> {
        // One reader for the manifest (spring clean, 19 Dec 2026): a syntax fault names its line and column, a wrong
        // field names the field. A second reading from the text, kept only to put a line number on a wrong field,
        // compiled a whole second manifest reader into the kernel.
        let v = serde_json::from_str::<serde_json::Value>(s)
            .map_err(|e| format!("pack manifest: {e}"))?;
        Self::from_value(&v).map_err(|e| format!("pack manifest: {e}"))
    }
    /// A pack as a client sent it (the kernel's `load_stack` and the ops
    /// that take packs), numbers read as [`json_numbers`] says.
    pub fn from_value(v: &serde_json::Value) -> Result<Self, serde_json::Error> {
        let mut v = v.clone();
        json_numbers(&mut v);
        serde_json::from_value(v)
    }
    pub fn content_hash(&self) -> ContentHash {
        ContentHash::of(self).expect("pack holds no NaN")
    }
    /// The one pack fingerprint (contract `sse.pack/2`): `id@version#hex`,
    /// the hex being the canonical-CBOR content hash of the whole manifest
    /// (unknown fields are refused, so nothing escapes it). Saves, pins, the
    /// chronicle and the store all name a pack this way.
    pub fn fingerprint(&self) -> String {
        format!("{}@{}#{}", self.id, self.version, self.content_hash().hex())
    }
}

#[derive(Clone, PartialEq, Debug)]
pub struct StackIssue {
    pub pack: String,
    pub message: String,
}
impl fmt::Display for StackIssue {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.pack, self.message)
    }
}

/// Human-readable report of a rejected stack.
pub fn report(issues: &[StackIssue]) -> String {
    let mut s = format!(
        "Pack stack rejected: {} problem{}\n",
        issues.len(),
        if issues.len() == 1 { "" } else { "s" }
    );
    for (i, x) in issues.iter().enumerate() {
        s += &format!("  {}. [{}] {}\n", i + 1, x.pack, x.message);
    }
    s
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct ActiveFlow {
    pub pack: String,
    pub doc: FlowDoc,
}

/// Who publishes a quantity kind under a hook.
#[derive(Clone, PartialEq, Eq, Debug, Serialize)]
pub struct PublisherRef {
    pub pack: String,
    pub flow: String,
}

#[derive(Clone, Debug)]
pub struct ResolvedStack {
    /// Bottom to top: (id, version, content hash).
    pub packs: Vec<(String, String, ContentHash)>,
    pub hash: ContentHash,
    pub kinds: BTreeMap<String, QuantityKind>,
    pub units: sse_core::Units,
    /// Active flows by flow id.
    pub flows: BTreeMap<String, ActiveFlow>,
    /// (hook, quantity kind) -> publisher.
    pub publishers: BTreeMap<(String, String), PublisherRef>,
    /// Quantity kinds whose value depends on fictional physics.
    pub fictional_kinds: BTreeSet<String>,
    /// Active boxes by id (J3), and the pack each comes from.
    pub boxes: BTreeMap<String, sse_flow::BoxDoc>,
    pub box_packs: BTreeMap<String, String>,
}

impl ResolvedStack {
    pub fn publisher_of(&self, hook: &str, kind: &str) -> Option<&PublisherRef> {
        self.publishers.get(&(hook.to_string(), kind.to_string()))
    }
    pub fn is_fictional(&self, kind: &str) -> bool {
        self.fictional_kinds.contains(kind)
    }
}

/// The one pack id grammar (contract `sse.pack/2`): lowercase segments of
/// `a-z`, `0-9` and `-`, joined by dots, at least two (`maker.name`). The
/// app's editors and the store use the same rule.
pub fn valid_id(id: &str) -> bool {
    let parts: Vec<&str> = id.split('.').collect();
    parts.len() >= 2
        && parts.iter().all(|p| {
            !p.is_empty()
                && p.bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        })
}

/// Pack id prefixes with a fixed meaning: `sse.` official packs (published
/// by staff only), `campaign.` the app's own packs (made by its editors and
/// agents inside a campaign), `local.` a pack a person made and has not yet
/// published (renamed to `<handle>.<name>` on publish). The store refuses
/// `campaign.` and `local.` from everyone, `sse.` from all but staff.
pub const RESERVED_PREFIXES: [&str; 3] = ["sse.", "campaign.", "local."];

/// Whether `id` belongs to an official pack, which may name its entries bare.
pub fn is_official(id: &str) -> bool {
    id.starts_with("sse.")
}

/// The prefix a non-official pack names its own new entries under: its
/// maker segment and a dot (`acme.` for `acme.drives`).
pub fn entry_prefix(id: &str) -> String {
    format!("{}.", id.split('.').next().unwrap_or(id))
}

/// The starts of a replaced flow, for the kinds its replacement still gives.
fn starts_kept(was: Option<Vec<sse_flow::StartDoc>>, doc: &FlowDoc) -> Vec<sse_flow::StartDoc> {
    was.unwrap_or_default()
        .into_iter()
        .filter_map(|mut s| {
            let all = s.gives.is_empty();
            s.gives
                .retain(|k| doc.publishes.iter().any(|p| p.kind == *k));
            (all || !s.gives.is_empty()).then_some(s)
        })
        .collect()
}

/// Resolve a stack (bottom first). Collects every problem before failing.
pub fn resolve(
    stack: &[PackManifest],
    kernel_version: &str,
) -> Result<ResolvedStack, Vec<StackIssue>> {
    resolve_over(stack, kernel_version, &[])
}

/// Resolve a stack over the built-in packs beneath every stack (the settings
/// door's declared floor, `sse_physics::floor`): a pack's `requires` is met
/// by a pack lower in the stack or, when none is, by a floor pack of that id
/// at a version in range. So any pack may require a built-in catalogue such
/// as the Solar System (`sse.base-sol`) without that pack being loaded into
/// the stack. The floor adds nothing else here: it is not layered, hashed
/// or listed in the resolved stack.
pub fn resolve_over(
    stack: &[PackManifest],
    kernel_version: &str,
    floor: &[PackManifest],
) -> Result<ResolvedStack, Vec<StackIssue>> {
    let mut issues = Vec::new();
    let mut issue = |pack: &str, m: String| {
        issues.push(StackIssue {
            pack: pack.into(),
            message: m,
        })
    };
    let _ = kernel_version;
    let mut seen: BTreeMap<String, Version> = BTreeMap::new();
    let mut kinds: BTreeMap<String, (QuantityKind, String)> = BTreeMap::new();
    let mut units = sse_core::Units::standard();
    let mut unit_owner: BTreeMap<String, String> = BTreeMap::new();
    let mut flows: BTreeMap<String, ActiveFlow> = BTreeMap::new();
    let mut boxes: BTreeMap<String, sse_flow::BoxDoc> = BTreeMap::new();
    let mut box_packs: BTreeMap<String, String> = BTreeMap::new();
    let mut fictional_packs = BTreeSet::new();

    for p in stack {
        let pid = p.id.as_str();
        if p.format != PACK_FORMAT {
            issue(pid, format!("format must be {PACK_FORMAT:?}"));
        }
        if !valid_id(pid) {
            issue(
                pid,
                "pack id must be namespaced lowercase, like `publisher.name`".into(),
            );
        }
        let version = match Version::parse(&p.version) {
            Ok(v) => v,
            Err(e) => {
                issue(pid, format!("version {:?} is not semver: {e}", p.version));
                continue;
            }
        };
        for r in &p.requires {
            let built_in = floor.iter().find(|f| f.id == r.id);
            match (VersionReq::parse(&r.range), seen.get(&r.id)) {
                (Err(e), _) => issue(pid, format!("requires {} {:?}: {e}", r.id, r.range)),
                (Ok(req), None) if built_in.is_some() => {
                    let have = built_in.map_or("", |f| f.version.as_str());
                    if !Version::parse(have).is_ok_and(|v| req.matches(&v)) {
                        issue(
                            pid,
                            format!(
                                "requires {} {}, but this build carries {have}",
                                r.id, r.range
                            ),
                        );
                    }
                }
                (_, None) => issue(
                    pid,
                    format!(
                        "requires {} {}, which is not lower in the stack",
                        r.id, r.range
                    ),
                ),
                (Ok(req), Some(v)) if !req.matches(v) => issue(
                    pid,
                    format!("requires {} {}, but the stack has {v}", r.id, r.range),
                ),
                _ => {}
            }
        }
        if seen.insert(p.id.clone(), version).is_some() {
            issue(pid, "appears twice in the stack".into());
        }
        if p.fictional {
            fictional_packs.insert(p.id.clone());
        }
        let own: BTreeSet<String> = p
            .provides
            .flows
            .iter()
            .map(|f| f.id.clone())
            .chain(p.provides.boxes.iter().map(|b| b.id.clone()))
            .collect();
        for m in trust::check_shape(&p.sources, &p.fudges, &p.reproduction, &own) {
            issue(pid, m);
        }
        for k in &p.provides.quantity_kinds {
            match kinds.get(&k.id) {
                Some((old, owner)) if old.dim != k.dim => {
                    issue(
                        pid,
                        format!(
                            "redefines quantity kind {} as [{}], but {owner} defines it as [{}]",
                            k.id, k.dim, old.dim
                        ),
                    );
                }
                _ => {
                    kinds.insert(k.id.clone(), (k.clone(), p.id.clone()));
                }
            }
        }
        for u in &p.provides.units {
            if units.get(&u.id).is_ok_and(|x| x != u) {
                let owner = unit_owner
                    .get(&u.id)
                    .map_or("the built-in units", String::as_str);
                issue(
                    pid,
                    format!("redefines unit {} already defined by {owner}", u.id),
                );
                continue;
            }
            unit_owner.insert(u.id.clone(), p.id.clone());
            units.insert(u.clone());
        }
        // explicit replacements first
        let mut replaced_here = BTreeSet::new();
        let mut was_starting: BTreeMap<String, Vec<sse_flow::StartDoc>> = BTreeMap::new();
        for r in &p.replaces {
            // SP2: a data thing (`engines/paper.orion`) is not a flow or box;
            // it says a clash is on purpose (`layering`). Its pack and range
            // are checked like any other.
            if layering::is_data_thing(&r.flow) {
                if r.pack.is_empty() {
                    continue;
                }
                match (VersionReq::parse(&r.range), seen.get(&r.pack)) {
                    (Err(e), _) => issue(pid, format!("replaces {}@{}: {e}", r.flow, r.range)),
                    (_, None) => issue(
                        pid,
                        format!(
                            "replaces {} from {}, which is not lower in the stack",
                            r.flow, r.pack
                        ),
                    ),
                    (Ok(req), Some(v)) if !req.matches(v) => issue(
                        pid,
                        format!(
                            "replaces {}@{}, but the stack has {} {v}",
                            r.flow, r.range, r.pack
                        ),
                    ),
                    _ => {}
                }
                continue;
            }
            let from = flows
                .get(&r.flow)
                .map(|a| a.pack.clone())
                .or_else(|| box_packs.get(&r.flow).cloned());
            match (from, VersionReq::parse(&r.range)) {
                (_, Err(e)) => issue(pid, format!("replaces {}@{}: {e}", r.flow, r.range)),
                (None, _) => issue(
                    pid,
                    format!(
                        "replaces {} from {}, but no lower pack provides a flow or box of that id",
                        r.flow, r.pack
                    ),
                ),
                (Some(owner), Ok(req)) => {
                    if owner != r.pack {
                        issue(
                            pid,
                            format!(
                                "replaces {} from {}, but it comes from {owner}",
                                r.flow, r.pack
                            ),
                        );
                    } else if !seen.get(&r.pack).is_some_and(|v| req.matches(v)) {
                        issue(
                            pid,
                            format!(
                                "replaces {}@{}, but the stack has {} {}",
                                r.flow, r.range, r.pack, seen[&r.pack]
                            ),
                        );
                    } else {
                        if let Some(old) = flows.remove(&r.flow) {
                            was_starting.insert(r.flow.clone(), old.doc.starts);
                        }
                        boxes.remove(&r.flow);
                        box_packs.remove(&r.flow);
                        replaced_here.insert(r.flow.clone());
                    }
                }
            }
        }
        for b in &p.provides.boxes {
            if let Some(old) = box_packs
                .get(&b.id)
                .or_else(|| flows.get(&b.id).map(|f| &f.pack))
            {
                issue(pid, format!("provides box {} already provided by {old}; add `replaces` to override it on purpose", b.id));
                continue;
            }
            if b.format != sse_flow::boxes::BOX_FORMAT {
                issue(
                    pid,
                    format!(
                        "box {}: format must be {:?}",
                        b.id,
                        sse_flow::boxes::BOX_FORMAT
                    ),
                );
            }
            if Version::parse(&b.version).is_err() {
                issue(
                    pid,
                    format!("box {} version {:?} is not semver", b.id, b.version),
                );
            }
            boxes.insert(b.id.clone(), b.clone());
            box_packs.insert(b.id.clone(), p.id.clone());
        }
        for f in &p.provides.flows {
            if let Some(old) = flows
                .get(&f.id)
                .map(|f| &f.pack)
                .or_else(|| box_packs.get(&f.id))
            {
                issue(pid, format!("provides flow {} already provided by {old}; add `replaces` to override it on purpose", f.id));
                continue;
            }
            let mut doc = f.clone();
            // CT1: a flow that replaces another and says nothing of when it
            // starts runs where the one it replaces did.
            if doc.starts.is_empty() {
                doc.starts = starts_kept(was_starting.remove(&f.id), &doc);
            }
            flows.insert(
                f.id.clone(),
                ActiveFlow {
                    pack: p.id.clone(),
                    doc,
                },
            );
        }
    }

    // one publisher per (hook, kind) across the whole stack
    let mut publishers: BTreeMap<(String, String), PublisherRef> = BTreeMap::new();
    for (fid, af) in &flows {
        for pubd in &af.doc.publishes {
            let key = (af.doc.hook.clone(), pubd.kind.clone());
            if let Some(other) = publishers.get(&key) {
                issue(
                    &af.pack,
                    format!(
                        "flow {fid} publishes {} at hook {}, already published by flow {} from {}; only one publisher is allowed (use `replaces`)",
                        pubd.kind, af.doc.hook, other.flow, other.pack
                    ),
                );
            } else {
                publishers.insert(
                    key,
                    PublisherRef {
                        pack: af.pack.clone(),
                        flow: fid.clone(),
                    },
                );
            }
            if !kinds.contains_key(&pubd.kind) {
                issue(
                    &af.pack,
                    format!("flow {fid} publishes unknown quantity kind {}", pubd.kind),
                );
            }
        }
    }

    // fictional propagation to a fixed point: a flow's outputs are fictional if
    // its pack is fictional or any of its inputs' kinds are.
    let mut fictional_kinds = BTreeSet::new();
    loop {
        let before = fictional_kinds.len();
        for af in flows.values() {
            let tainted = fictional_packs.contains(&af.pack)
                || uses_fictional_box(&af.doc.nodes, &boxes, &box_packs, &fictional_packs, 0)
                || af
                    .doc
                    .inputs
                    .iter()
                    .any(|i| fictional_kinds.contains(&i.kind));
            if tainted {
                for p in &af.doc.publishes {
                    fictional_kinds.insert(p.kind.clone());
                }
            }
        }
        if fictional_kinds.len() == before {
            break;
        }
    }

    if !issues.is_empty() {
        return Err(issues);
    }
    let packs: Vec<(String, String, ContentHash)> = stack
        .iter()
        .map(|p| (p.id.clone(), p.version.clone(), p.content_hash()))
        .collect();
    let hash = ContentHash::of(&packs).expect("canonical");
    Ok(ResolvedStack {
        packs,
        hash,
        kinds: kinds.into_iter().map(|(k, (v, _))| (k, v)).collect(),
        units,
        flows,
        publishers,
        fictional_kinds,
        boxes,
        box_packs,
    })
}

/// Does any box these nodes use (at any depth) carry invented physics: a box
/// flagged `fictional`, or one from a fictional pack?
fn uses_fictional_box(
    nodes: &[sse_flow::flow::NodeDoc],
    boxes: &BTreeMap<String, sse_flow::BoxDoc>,
    packs: &BTreeMap<String, String>,
    fictional_packs: &BTreeSet<String>,
    depth: usize,
) -> bool {
    if depth > sse_flow::boxes::MAX_DEPTH {
        return false; // reported when the flow is compiled
    }
    nodes.iter().any(|n| {
        let Some((id, _)) = n
            .r#box
            .as_deref()
            .and_then(|r| sse_flow::boxes::parse_ref(r).ok())
        else {
            return false;
        };
        let Some(b) = boxes.get(&id) else {
            return false;
        };
        b.fictional
            || packs.get(&id).is_some_and(|p| fictional_packs.contains(p))
            || uses_fictional_box(&b.nodes, boxes, packs, fictional_packs, depth + 1)
    })
}

#[cfg(test)]
mod label_tests;
#[cfg(test)]
mod tests;

/// One reading of a JSON number for every client. A browser holds every
/// JSON number as a double and writes it back by value, never by spelling:
/// `281.0` goes out as `281`, and `4.560563969097498e17` as
/// `456056396909749800` (the shortest digits that read back as the same
/// double, not its exact value, which is 456056396909749824). So a number in
/// a pack is read as the nearest double, and then by the one rule of
/// [`sse_core::cbor::json_number`]: integral and below 2^63 in size, the
/// integer that double is exactly; otherwise that double. Native text and
/// the browser's copy of it then hold the same value and hash alike.
pub fn json_numbers(v: &mut serde_json::Value) {
    use serde_json::Value as J;
    match v {
        J::Number(n) => {
            if let Some(x) = n.as_f64() {
                *n = match sse_core::cbor::json_number(x) {
                    sse_core::cbor::Value::Int(i) if i < 0 => (i as i64).into(),
                    sse_core::cbor::Value::Int(i) => (i as u64).into(),
                    _ => match serde_json::Number::from_f64(x) {
                        Some(f) => f,
                        None => return,
                    },
                };
            }
        }
        J::Array(a) => a.iter_mut().for_each(json_numbers),
        J::Object(m) => m.values_mut().for_each(json_numbers),
        _ => {}
    }
}

#[cfg(test)]
mod keys_tests;

#[cfg(test)]
mod push_tests;
