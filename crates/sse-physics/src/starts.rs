//! CT1 (chain triggers design, sections 2 and 3): the one list of start
//! points, and the flows of the physics in force that start at each.
//!
//! A start point is a named place where the kernel or the screen runs
//! flows. A flow declares its own (`starts` in the flow document); a caller
//! asks here for the flow starting at its point that publishes what it
//! needs, instead of naming a flow by id. The list is closed: a row is
//! added only together with its caller.
//!
//! What ran is noted beside the physics it ran under ([`note`],
//! [`last_ran`]), so a screen can say when a flow last ran for a world. The
//! note is a report: nothing worked out ever reads it.

use crate::{in_force, now, Physics};
use sse_core::{Quantity, Units};
use sse_flow::{Context, Evaluation, Flow, InputValue, SourceLabel};
use std::collections::BTreeMap;
use std::sync::Arc;

/// One start point.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct StartPoint {
    pub id: &'static str,
    /// As the screen says it.
    pub words: &'static str,
    /// What a flow there is run for, in words.
    pub runs_for: &'static str,
    /// Run by the screen, not by the kernel's own work.
    pub on_screen: bool,
}

pub const SYSTEM_FORMED: &str = "system.formed";
pub const WORLD_PLACED: &str = "world.placed";
pub const WORLD_RESOLVED: &str = "world.resolved";
pub const LIGHT_ASKED: &str = "light.asked";
pub const PAGE_BUILT: &str = "page.built";
pub const PICTURE_DRAWN: &str = "picture.drawn";
/// A flow that declares no start point: it runs only when somebody asks.
pub const ASKED: &str = "asked";

const fn row(
    id: &'static str,
    words: &'static str,
    runs_for: &'static str,
    on_screen: bool,
) -> StartPoint {
    StartPoint {
        id,
        words,
        runs_for,
        on_screen,
    }
}

/// Every start point, in the order things happen to a world.
pub const TABLE: [StartPoint; 7] = [
    row(
        SYSTEM_FORMED,
        "When a system is formed",
        "each solid world",
        false,
    ),
    row(
        WORLD_PLACED,
        "When a world is placed",
        "each star and planet",
        false,
    ),
    row(
        WORLD_RESOLVED,
        "When a world's facts are worked out",
        "each star and world",
        false,
    ),
    row(
        LIGHT_ASKED,
        "When a world's light is asked for",
        "each star and world",
        false,
    ),
    row(
        PAGE_BUILT,
        "Each time a system's page is built",
        "each star and planet",
        true,
    ),
    row(
        PICTURE_DRAWN,
        "When True draws this world",
        "each world drawn",
        true,
    ),
    row(ASKED, "Runs only here", "the world on the bench", true),
];

/// The start point `id`, if the table has it.
pub fn point(id: &str) -> Option<&'static StartPoint> {
    TABLE.iter().find(|p| p.id == id)
}

/// Why a flow's declared start points are not good ones, in words.
pub fn problems(doc: &sse_flow::FlowDoc) -> Vec<String> {
    let mut out = vec![];
    for (i, s) in doc.starts.iter().enumerate() {
        if point(s).is_none() {
            let known: Vec<&str> = TABLE.iter().map(|p| p.id).collect();
            out.push(format!(
                "starts at {s:?}, which is no start point; they are {}",
                known.join(", ")
            ));
        } else if s == ASKED {
            out.push("a flow that runs only when asked declares no start point".into());
        } else if doc.starts[..i].contains(s) {
            out.push(format!("starts at {s} twice"));
        }
    }
    out
}

/// Whether a flow declares `at`.
pub fn declares(doc: &sse_flow::FlowDoc, at: &str) -> bool {
    doc.starts.iter().any(|s| s == at)
}

/// The kernel's own flow starting at `at` that publishes `kind`: the one a
/// caller needs. Attached flows (a user's own) are never the kernel's. In
/// id order, so the answer never hangs on anything but the stack.
pub fn publishing<'a>(
    flows: impl IntoIterator<Item = &'a Flow>,
    at: &str,
    kind: &str,
) -> Option<&'a Flow> {
    flows
        .into_iter()
        .filter(|f| f.doc.attach.is_none() && declares(&f.doc, at))
        .find(|f| f.published_kinds().any(|k| k == kind))
}

/// The user's own flows attached at `at`, in id order.
pub fn attached<'a>(p: &'a Physics, at: &'a str) -> impl Iterator<Item = &'a Flow> {
    p.flows()
        .values()
        .filter(move |f| f.doc.attach.is_some() && declares(&f.doc, at))
}

/// A flow a caller runs at its start point, held with the blocks it was
/// compiled against and the units it was read with.
pub struct Started {
    pub flow: Flow,
    pub at: &'static str,
    atoms: sse_flow::AtomRegistry,
    kinds: BTreeMap<String, sse_core::QuantityKind>,
    units: Units,
}

/// The flow in force that starts at `at` and publishes `kind`; where the
/// stack in force has none (no stack loaded, or one that says nothing of
/// this point), the shipped one in `shipped`, compiled against the blocks
/// in force. A caller keeps it with [`crate::memo`].
pub fn started(
    at: &'static str,
    kind: &str,
    shipped: &sse_pack::ResolvedStack,
) -> Result<Started, String> {
    let atoms = crate::registry();
    let p = in_force();
    let held = |flow: Flow, atoms| Started {
        flow,
        at,
        atoms,
        kinds: shipped.kinds.clone(),
        units: shipped.units.clone(),
    };
    if let Some(f) = publishing(p.flows().values(), at, kind) {
        return Ok(held(f.clone(), atoms));
    }
    let doc = shipped
        .flows
        .values()
        .map(|f| &f.doc)
        .find(|d| {
            d.attach.is_none() && declares(d, at) && d.publishes.iter().any(|p| p.kind == kind)
        })
        .ok_or_else(|| format!("no flow starts at {at} and publishes {kind}"))?
        .clone();
    let id = doc.id.clone();
    let flow = Flow::compile_with(
        doc,
        &Context {
            atoms: &atoms,
            kinds: &shipped.kinds,
            units: &shipped.units,
        },
        &shipped.boxes,
    )
    .map_err(|e| format!("{id}: {e:?}"))?;
    Ok(held(flow, atoms))
}

impl Started {
    /// Run it on SI values by input name, for `thing` (an address, or empty
    /// where the caller has none), and note that it ran.
    pub fn run(
        &self,
        inputs: &BTreeMap<String, f64>,
        thing: &str,
    ) -> Result<Evaluation<'_>, String> {
        let ins = given(&self.flow, inputs);
        let ev = self
            .flow
            .eval(
                &Context {
                    atoms: &self.atoms,
                    kinds: &self.kinds,
                    units: &self.units,
                },
                &ins,
            )
            .map_err(|e| e.message)?;
        note(&self.flow.doc.id, self.at, thing, None);
        Ok(ev)
    }
}

/// SI values as a flow's inputs, each in its own dimension. An input the
/// caller does not give is left out (and the flow says which it lacks).
pub fn given(flow: &Flow, inputs: &BTreeMap<String, f64>) -> BTreeMap<String, InputValue> {
    flow.input_numbers()
        .filter_map(|(name, dim)| {
            inputs.get(name).map(|v| {
                (
                    name.to_string(),
                    InputValue {
                        q: Quantity::si(*v, dim),
                        source: SourceLabel::Authored,
                    },
                )
            })
        })
        .collect()
}

/// The last time a flow ran: at which start point, and the date it was read
/// at (none where the caller has no date).
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct Ran {
    pub at: &'static str,
    pub at_s: Option<i64>,
}

/// Notes kept at most (the oldest addresses in order go first): a report,
/// never a growing store.
const MOST_NOTES: usize = 4096;

/// Flow id, start point and thing to its last run.
pub(crate) type Notes = BTreeMap<(String, &'static str, String), Ran>;

/// Note that `flow` ran at `at` for `thing`, under the physics in force.
/// Outside a kernel call there is nothing to report to, and a test that
/// wants the notes puts a physics in force.
pub fn note(flow: &str, at: &'static str, thing: &str, at_s: Option<i64>) {
    let Some(p) = now() else { return };
    let mut n = p.ran.lock().expect("notes lock");
    if n.len() >= MOST_NOTES {
        n.pop_first();
    }
    n.insert((flow.into(), at, thing.into()), Ran { at, at_s });
}

/// What is noted of `flow` for `thing` under `p`, one per start point.
pub fn last_ran(p: &Arc<Physics>, flow: &str, thing: &str) -> Vec<Ran> {
    p.ran
        .lock()
        .expect("notes lock")
        .iter()
        .filter(|((f, _, t), _)| f == flow && t == thing)
        .map(|(_, r)| r.clone())
        .collect()
}

/// Every (start point, flow) that ran under `p`: what the both-ways test
/// holds against what the flows declare.
pub fn all_ran(p: &Arc<Physics>) -> std::collections::BTreeSet<(String, String)> {
    p.ran
        .lock()
        .expect("notes lock")
        .keys()
        .map(|(f, at, _)| (at.to_string(), f.clone()))
        .collect()
}
