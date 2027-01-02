//! CT3 (chain triggers design, section 6): the campaign's own chains that
//! start when a world's facts are worked out, and what they set.
//!
//! A chain may set a fact the kernel works out. It enters as an authored
//! edit does: the system's facts are read with the value set, so everything
//! built from them follows ([`crate::adopt::worlds_at`], the one door every
//! reader of a system takes). Nothing is written to the record, so taking
//! the chain away gives the kernel's own value back to the last bit.
//!
//! What a chain sets can meet another's condition, so the chains are run
//! again with the values set until nothing moves, at most [`PASSES`] times:
//!
//! * They run in id order, and what one sets is seen from the next pass.
//! * A chain that has started for a thing stays started for this reading:
//!   "above 300 K, set the albedo" does not undo itself by cooling the world.
//! * A chain reads the facts it sets as they are without it, so a chain that
//!   doubles a value doubles it once.
//! * Chains still moving at the last pass set nothing for that thing, and
//!   say so by name; the rest are worked out again without them.

use crate::adopt::Facts;
use crate::ops::FactWords;
use crate::own_chains::{run_over, things_in, Before, Bench, Thing};
use crate::protocol::{OwnRow, Response, SetFact};
use sse_chronicle::Chronicle;
use sse_core::cbor::Value;
use sse_core::predicate::{Predicate, Said};
use sse_core::{Address, QuantityKind, Seed, Units};
use sse_flow::{AtomRegistry, Context, Flow};
use sse_formation::pipeline::SystemRun;
use sse_physics::starts::WORLD_RESOLVED;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

/// Most times the chains are run for one reading.
pub const PASSES: usize = 8;

/// A set value has settled when a pass moves it by less than this share.
const SETTLED: f64 = 1.0e-3;

/// The chains of the physics in force that start here, with what they need.
struct Held {
    flows: Vec<Flow>,
    packs: BTreeMap<String, String>,
    atoms: AtomRegistry,
    kinds: BTreeMap<String, QuantityKind>,
    units: Units,
    fictional: BTreeSet<String>,
    said: FactWords,
    /// Class atlas and tag rules, where a condition reads a class or a tag.
    labels: Option<sse_sift::pack::SiftContent>,
}

const KEY: &str = "own.world_chains";

/// Keep the chains of a stack just loaded with its physics (which must be in
/// force).
pub(crate) fn hold(
    stack: &sse_pack::ResolvedStack,
    flows: &BTreeMap<String, Flow>,
    packs: &[sse_pack::PackManifest],
    facts: &Arc<sse_record::facts::FactTable>,
) {
    sse_physics::memo(KEY, || {
        let mine: Vec<Flow> = flows
            .values()
            .filter(|f| crate::own_chains::runs_here(&f.doc, WORLD_RESOLVED))
            .cloned()
            .collect();
        if mine.is_empty() {
            return None;
        }
        let reads_labels = mine
            .iter()
            .flat_map(|f| &f.doc.starts)
            .any(|s| s.when.as_ref().is_some_and(Predicate::reads_tags));
        Some(Held {
            packs: mine
                .iter()
                .map(|f| (f.doc.id.clone(), stack.flows[&f.doc.id].pack.clone()))
                .collect(),
            flows: mine,
            // The same blocks the flows were compiled against, logic too.
            atoms: crate::kernel_atoms_in_force(sse_physics::in_force().blocks()),
            kinds: stack.kinds.clone(),
            units: stack.units.clone(),
            fictional: stack.fictional_kinds.clone(),
            said: FactWords(facts.clone()),
            // The stack's labels read: its load has been through them.
            labels: reads_labels.then(|| sse_sift::load(packs).unwrap_or_default()),
        })
    });
}

fn held() -> Arc<Option<Held>> {
    sse_physics::memo::<Option<Held>>(KEY, || None)
}

/// One fact a chain sets of one thing.
#[derive(Clone, PartialEq, Debug)]
pub(crate) struct Set {
    pub flow: String,
    pub fact: SetFact,
}

/// What the chains set, by thing and fact.
pub(crate) type Sets = BTreeMap<Address, BTreeMap<String, Set>>;

/// Put the values set into a system's facts, over the kernel's own.
pub(crate) fn lay_over(facts: &mut Facts, sets: &Sets) {
    for (a, row) in sets {
        // A thing that is not there (withdrawn since) is not brought back.
        let Some(have) = facts.get_mut(a) else {
            continue;
        };
        for (k, s) in row {
            have.insert(k.clone(), Value::Float(s.fact.value));
        }
    }
}

/// Whether any chain in force sets a fact `reads` says yes to: a reader
/// that takes the record's facts as they are asks this before it asks for
/// what is set.
pub(crate) fn sets_any(reads: impl Fn(&str) -> bool) -> bool {
    held()
        .as_ref()
        .as_ref()
        .is_some_and(|h| h.set_facts().any(reads))
}

/// Say of each set fact who set it, in a system's evidence: the chain, its
/// condition in words, and the value the kernel has without it.
pub(crate) fn mark(evidence: &mut serde_json::Value, sets: &Sets) {
    for (a, row) in sets {
        for (k, s) in row {
            let mut who = serde_json::json!({"evidence": "own-chain", "by": s.flow});
            if let Some(b) = &s.fact.because {
                who["because"] = b.clone().into();
            }
            if let Some(w) = s.fact.was {
                who["was"] = w.into();
            }
            evidence[a.to_string()][k] = who;
        }
    }
}

/// What the chains in force set in a system at a date. `None` where none
/// sets anything: nothing is worked out for it.
pub(crate) fn sets_of(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
) -> Result<Sets, Response> {
    match held().as_ref() {
        Some(h) if h.sets() => Ok(h.settle(ch, seed, system, at_s, run)?.0),
        _ => Ok(Sets::new()),
    }
}

/// Every chain that starts here, for each star and world of a system.
pub(crate) fn rows(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
) -> Result<Vec<OwnRow>, Response> {
    match held().as_ref() {
        Some(h) => Ok(h.settle(ch, seed, system, at_s, run)?.1),
        None => Ok(vec![]),
    }
}

/// A chain at a thing.
type Pair = (String, String);

impl Held {
    fn set_facts(&self) -> impl Iterator<Item = &str> {
        self.flows
            .iter()
            .flat_map(|f| &f.doc.attach)
            .flat_map(|a| a.sets.values().map(String::as_str))
    }

    fn sets(&self) -> bool {
        self.set_facts().next().is_some()
    }

    fn settle(
        &self,
        ch: &Chronicle,
        seed: &Seed,
        system: &Address,
        at_s: Option<i64>,
        run: Option<&SystemRun>,
    ) -> Result<(Sets, Vec<OwnRow>), Response> {
        let mut out: BTreeMap<Pair, String> = BTreeMap::new();
        let mut own: Option<Facts> = None;
        // Each round leaves out at least one more pair, so this ends.
        loop {
            let mut sets = Sets::new();
            let mut started: BTreeSet<Pair> = BTreeSet::new();
            let mut moving = BTreeSet::new();
            for _ in 0..PASSES {
                let (facts, now_s) = crate::adopt::facts_with(ch, seed, system, at_s, run, &sets)?;
                let own = own.get_or_insert_with(|| facts.clone());
                let mut things = things_in(&facts);
                for t in &mut things {
                    t.subject.now_s = now_s;
                }
                if let Some(l) = &self.labels {
                    label(l, Some(seed), &mut things);
                }
                let rows = self.pass(own, &out, &started, &mut things);
                let next = self.read_sets(&rows, own, &sets);
                started.extend(
                    rows.iter()
                        .filter(|r| r.held.is_none())
                        .map(|r| (r.flow.clone(), r.thing.clone())),
                );
                moving = moved(&sets, &next);
                if moving.is_empty() {
                    crate::own_chains::note_tags(&self.flows, WORLD_RESOLVED, &rows);
                    let rows = rows
                        .into_iter()
                        .map(|mut r| {
                            if let Some(of) =
                                r.thing.parse::<Address>().ok().and_then(|a| sets.get(&a))
                            {
                                r.sets = of
                                    .iter()
                                    .filter(|(_, s)| s.flow == r.flow)
                                    .map(|(k, s)| (k.clone(), s.fact.clone()))
                                    .collect();
                            }
                            r
                        })
                        .collect();
                    return Ok((sets, rows));
                }
                sets = next;
            }
            let names: BTreeSet<&str> = moving.iter().map(|(f, _)| f.as_str()).collect();
            let why = format!(
                "it was still changing after {PASSES} passes ({}), so what the kernel works out stands",
                names.into_iter().collect::<Vec<_>>().join(" and ")
            );
            out.extend(moving.into_iter().map(|p| (p, why.clone())));
        }
    }

    /// Run every chain once over the facts as they stand.
    fn pass(
        &self,
        own: &Facts,
        out: &BTreeMap<Pair, String>,
        started: &BTreeSet<Pair>,
        things: &mut [Thing],
    ) -> Vec<OwnRow> {
        run_over(
            &Bench {
                flows: self.flows.iter().collect(),
                packs: &self.packs,
                cx: Context {
                    atoms: &self.atoms,
                    kinds: &self.kinds,
                    units: &self.units,
                },
                said: &self.said,
                fictional: &self.fictional,
            },
            WORLD_RESOLVED,
            things,
            &mut |f, t| {
                let pair = (f.doc.id.clone(), t.id.clone());
                if let Some(why) = out.get(&pair) {
                    return Before::Held(why.clone());
                }
                let without = t.subject.address.as_ref().and_then(|a| own.get(a));
                for fact in f.doc.attach.iter().flat_map(|a| a.sets.values()) {
                    match without.and_then(|r| r.get(fact)) {
                        Some(v) => t.subject.facts.insert(fact.clone(), v.clone()),
                        None => t.subject.facts.remove(fact),
                    };
                }
                if started.contains(&pair) {
                    Before::Started
                } else {
                    Before::Asks
                }
            },
        )
    }

    /// The facts a pass's rows set.
    fn read_sets(&self, rows: &[OwnRow], own: &Facts, before: &Sets) -> Sets {
        let mut out = Sets::new();
        for r in rows {
            let flow = self.flows.iter().find(|f| f.doc.id == r.flow);
            let (Some(f), Ok(a)) = (flow, r.thing.parse::<Address>()) else {
                continue;
            };
            for (kind, fact) in f.doc.attach.iter().flat_map(|a| &a.sets) {
                let Some(v) = r.values.get(kind).filter(|v| v.value.is_finite()) else {
                    continue;
                };
                // A value that has settled stays as it is, so the facts read
                // with it are the facts it was worked out from.
                let held = before
                    .get(&a)
                    .and_then(|x| x.get(fact))
                    .filter(|s| s.flow == r.flow && settled(s.fact.value, v.value));
                let set = held.cloned().unwrap_or_else(|| Set {
                    flow: r.flow.clone(),
                    fact: SetFact {
                        value: v.value,
                        was: own
                            .get(&a)
                            .and_then(|r| r.get(fact))
                            .and_then(sse_core::predicate::as_num),
                        because: because(f, &self.said),
                    },
                });
                out.entry(a.clone()).or_default().insert(fact.clone(), set);
            }
        }
        out
    }
}

/// Give each thing its class and tags by a stack's packs.
pub(crate) fn label_with(
    packs: &[sse_pack::PackManifest],
    seed: Option<&Seed>,
    things: &mut [Thing],
) {
    if let Ok(l) = sse_sift::load(packs) {
        label(&l, seed, things);
    }
}

/// Give each thing its class and tags: the stack's rules under the GM's own
/// tags, and the class of every scheme as `class:<id>`.
fn label(l: &sse_sift::pack::SiftContent, seed: Option<&Seed>, things: &mut [Thing]) {
    let schemes: BTreeSet<&str> = l.atlas.classes.iter().map(|c| c.scheme.as_str()).collect();
    for t in things {
        let s = sse_sift::Subject {
            parent: t.under.clone(),
            tags: BTreeSet::new(),
            ..t.subject.clone()
        };
        let mut tags: BTreeSet<String> = l
            .rules
            .apply_authored(
                &s,
                &BTreeMap::new(),
                &sse_sift::authored_tags(&s.facts),
                seed,
            )
            .into_keys()
            .collect();
        for scheme in &schemes {
            let label = l.atlas.label(scheme, &s, None);
            tags.extend(
                label
                    .base
                    .into_iter()
                    .chain(label.modifiers)
                    .map(|c| format!("class:{c}")),
            );
        }
        t.subject.tags = tags;
    }
}

/// The condition a chain starts on here, in words.
fn because(f: &Flow, said: &dyn Said) -> Option<String> {
    f.doc
        .starts
        .iter()
        .find(|s| s.at == WORLD_RESOLVED)
        .and_then(|s| s.when.as_ref())
        .map(|w| w.words(said))
}

fn settled(was: f64, is: f64) -> bool {
    was == is || (is - was).abs() <= SETTLED * was.abs()
}

/// The chains whose set values differ between two passes.
fn moved(was: &Sets, is: &Sets) -> BTreeSet<Pair> {
    let mut out = BTreeSet::new();
    let mut each = |a: &Sets, b: &Sets| {
        for (thing, row) in a {
            for (k, s) in row {
                if b.get(thing).and_then(|r| r.get(k)) != Some(s) {
                    out.insert((s.flow.clone(), thing.to_string()));
                }
            }
        }
    };
    each(was, is);
    each(is, was);
    out
}
