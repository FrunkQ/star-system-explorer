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
use sse_core::cbor::Value;
use sse_core::predicate::{Said, Subject};
use sse_core::{Quantity, Units};
use sse_flow::tags::TagSaid;
use sse_flow::{Context, Evaluation, Flow, FlowDoc, InputValue, SourceLabel};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, OnceLock};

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
    /// Something in the app runs a user's own chains here (CT2).
    pub own: bool,
}

pub const SYSTEM_FORMED: &str = "system.formed";
pub const WORLD_PLACED: &str = "world.placed";
pub const WORLD_RESOLVED: &str = "world.resolved";
pub const LIGHT_ASKED: &str = "light.asked";
pub const MAKEUP_ASKED: &str = "makeup.asked";
/// A world's climate is worked out, and its ground has lake hollows (TS2).
pub const CLIMATE_ASKED: &str = "climate.asked";
/// What a world holds is counted (RF1), for the flows that tag it by that.
pub const RESOURCES_COUNTED: &str = "resources.counted";
pub const SHIP_SUMMED: &str = "ship.summed";
/// A megastructure worked out where it stands (MG1).
pub const BUILT_WORKED: &str = "built.worked";
/// A volcanic vent worked out from the heat its world erupts (VE1).
pub const VENT_WORKED: &str = "vent.worked";
pub const GALAXY_DRAWN: &str = "galaxy.drawn";
pub const PAGE_BUILT: &str = "page.built";
pub const PICTURE_DRAWN: &str = "picture.drawn";
pub const CRAFT_DRAWN: &str = "craft.drawn";
/// An icy body's ice worked out in its star's light (SB5).
pub const ICE_SUNLIT: &str = "ice.sunlit";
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
        own: true,
    }
}

impl StartPoint {
    const fn not_own(self) -> Self {
        StartPoint { own: false, ..self }
    }
}

/// Every start point, in the order things happen to a world, then the galaxy's, then the screen's.
pub const TABLE: [StartPoint; 16] = [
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
    )
    // Only the placing engine's own scenarios reach it so far.
    .not_own(),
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
        MAKEUP_ASKED,
        "When a world's makeup is asked for",
        "each world formed here",
        false,
    )
    .not_own(),
    row(
        CLIMATE_ASKED,
        "When a world's climate is worked out",
        "each world with lakes but no ocean",
        false,
    )
    .not_own(),
    row(
        RESOURCES_COUNTED,
        "When a world's resources are counted",
        "each world with a mass and a size",
        false,
    )
    .not_own(),
    row(
        SHIP_SUMMED,
        "When a ship's sums are worked out",
        "each tank of a ship",
        false,
    )
    .not_own(),
    row(
        BUILT_WORKED,
        "When a built thing is worked out",
        "each megastructure",
        false,
    )
    .not_own(),
    row(
        ICE_SUNLIT,
        "When starlight falls on a body's ice",
        "each comet and icy body",
        false,
    )
    .not_own(),
    row(
        VENT_WORKED,
        "When a volcanic vent is worked out",
        "each vent of a world that erupts",
        false,
    )
    .not_own(),
    row(
        GALAXY_DRAWN,
        "When a galaxy's turning is read",
        "each galaxy charted",
        false,
    )
    .not_own(),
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
    row(
        CRAFT_DRAWN,
        "When a craft with a face is drawn",
        "each craft with a face",
        true,
    )
    // A chain of one's own reads a star's or a world's facts, not a craft's readings.
    .not_own(),
    row(ASKED, "Runs only here", "the world on the bench", true).not_own(),
];

/// One engine: a chain of stages worked in kernel code, declared beside the
/// flows so a reader, a screen or a test can see what starts it and what it
/// runs (RB6; Alex 26 Dec 2026: an engine says what starts it). The row is a
/// declaration, never physics: the engine runs its stages itself, and a test
/// in its own crate holds the row to what it runs.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Engine {
    /// `sse.engine.<name>`.
    pub id: &'static str,
    /// Its name in plain words.
    pub words: &'static str,
    /// The start points it runs at: ids of [`TABLE`], the list flows use.
    pub starts: &'static [&'static str],
    /// Its stages, in the order they run.
    pub stages: &'static [Stage],
}

/// One stage of an engine.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Stage {
    /// The code block's or flow's id where the stage is one, else the
    /// stage's own name (`disc`), unique within its engine.
    pub id: &'static str,
    /// What it works out, in plain words.
    pub words: &'static str,
}

const fn stage(id: &'static str, words: &'static str) -> Stage {
    Stage { id, words }
}

pub const FORMATION: &str = "sse.engine.formation";
pub const GALAXY: &str = "sse.engine.galaxy";
pub const SURFACE: &str = "sse.engine.surface";
pub const WEATHER: &str = "sse.engine.weather";

/// Every engine that declares itself, in id order. An engine adds its row
/// here and its test in its own crate.
pub const ENGINES: &[Engine] = &[
    Engine {
        id: FORMATION,
        words: "How a star system forms",
        starts: &[SYSTEM_FORMED],
        stages: &[
            stage(
                "sse.formation.inheritance",
                "What the system is given: gas, dust and spin",
            ),
            stage("sse.formation.stars", "Its stars, and their lives"),
            stage(
                "sse.formation.disc",
                "The disc round them, and where each ice freezes",
            ),
            stage("sse.formation.growth", "Planets grow and drift in the disc"),
            stage(
                "sse.formation.upheaval",
                "The violent years: collisions and planets thrown out",
            ),
            stage(
                "sse.formation.leftovers",
                "Belts, comets and what still falls",
            ),
            stage(
                "sse.formation.early_life",
                "Each world's first ages: magma, air and water",
            ),
            stage("sse.base.planet-heat", "The heat each solid world makes"),
        ],
    },
    Engine {
        id: GALAXY,
        words: "How a galaxy grows",
        starts: &[GALAXY_DRAWN],
        stages: &[
            stage("supply", "What the web round it brings, and when"),
            stage("tree", "Which smaller galaxies fall in, and when"),
            stage(
                "companions",
                "Each one's orbit, what it loses and when it arrives",
            ),
            stage(
                "growth",
                "Gas cools, stars form and collisions stir the disc",
            ),
            stage("books", "Where all the matter and turning went"),
            stage("sse.base.galaxy-turning", "How fast its halo turns"),
        ],
    },
    Engine {
        id: SURFACE,
        words: "How a world's ground is made",
        starts: &[PICTURE_DRAWN],
        stages: &[
            stage(
                "envelope",
                "What it is made of, its heat and its lid over time",
            ),
            stage("plates", "Plates, sea floor, continents and plumes"),
            stage("wear", "Rain, rivers and ice wear the land down"),
            stage("impacts", "Craters, lava plains and shield volcanoes"),
            stage(
                "regime",
                "The marks of how its crust moves: rifts, ridges, scarps",
            ),
            stage("cover", "What lies on top: sea, ice, sand, dust and life"),
        ],
    },
    Engine {
        id: WEATHER,
        words: "A world's weather on a day",
        starts: &[PICTURE_DRAWN],
        stages: &[
            stage(
                "sse.base.world-climate",
                "The climate and winds the weather sits in",
            ),
            stage("sse.weather.storms", "Every storm alive that day"),
            stage(
                "sse.weather.sky",
                "Cloud, wind, rain and dust over each place",
            ),
            stage("sse.weather.giant_wind", "A giant's winds by latitude"),
            stage(
                "sse.weather.giant_carry",
                "Where a giant's cloud was carried from",
            ),
            stage(
                "sse.weather.giant_mixing",
                "How a giant's old cloud is blended away",
            ),
        ],
    },
];

/// The engine `id`, if it declares itself.
pub fn engine(id: &str) -> Option<&'static Engine> {
    ENGINES.iter().find(|e| e.id == id)
}

/// The engines that run at the start point `at`.
pub fn engines_at(at: &str) -> impl Iterator<Item = &'static Engine> + '_ {
    ENGINES.iter().filter(move |e| e.starts.contains(&at))
}

/// What the kernel itself asks a flow for while it works out a world's facts
/// (CT4b): a flow of its own that starts at [`WORLD_RESOLVED`] and publishes
/// one of these drives the world. Any other shipped flow a GM starts there
/// is shown beside the facts.
const WORLD_ASKS: [&str; 7] = [
    MAGNETIC_MOMENT,
    TIDAL_POWER,
    FAULT_DROP,
    PLANE_TILT,
    MOON_DUST,
    ICE_OPENS,
    AIR_FROM_ICE,
];
pub const MAGNETIC_MOMENT: &str = "body.magnetic_moment";
pub const TIDAL_POWER: &str = "tides.heating_power";
/// How tall the cliffs of a cracked icy crust are (TX).
pub const FAULT_DROP: &str = "fault.drop";
/// The plane a moon's orbit keeps to (MP1).
pub const PLANE_TILT: &str = "plane.tilt";
/// IF1: dust a small moon loses to the space round its planet.
pub const MOON_DUST: &str = "dust.mass_inflow";
/// IF2: how easily the daily tide cracks a floating shell.
pub const ICE_OPENS: &str = "icy.opens";
/// IF3: whether a thin air is the breath of ice on the ground.
pub const AIR_FROM_ICE: &str = "icy.air_from_ice";

/// Whether the kernel's own work runs `doc` while a world's facts are worked
/// out.
pub fn drives_worlds(doc: &FlowDoc) -> bool {
    doc.attach.is_none()
        && declares(doc, WORLD_RESOLVED)
        && doc
            .publishes
            .iter()
            .any(|p| WORLD_ASKS.contains(&p.kind.as_str()))
}

/// The start point `id`, if the table has it.
pub fn point(id: &str) -> Option<&'static StartPoint> {
    TABLE.iter().find(|p| p.id == id)
}

/// Why a flow's declared starts are not good ones, in words. `known` says
/// whether a name is a fact. `shipped`: the flow is a base pack's, whose
/// starts may never read a label (design 6.5); a user's or a mod's may.
pub fn problems(doc: &FlowDoc, known: &dyn Fn(&str) -> bool, shipped: bool) -> Vec<String> {
    let mut out = vec![];
    let mut given: BTreeSet<(&str, &str)> = BTreeSet::new();
    for s in &doc.starts {
        if point(&s.at).is_none() {
            let ids: Vec<&str> = TABLE.iter().map(|p| p.id).collect();
            out.push(format!(
                "starts at {:?}, which is no start point; they are {}",
                s.at,
                ids.join(", ")
            ));
        } else if s.at == ASKED && (shipped || doc.starts.len() > 1 || s.when.is_some()) {
            out.push("a flow that runs only when asked declares no start point".into());
        }
        for k in &s.gives {
            if !doc.publishes.iter().any(|p| p.kind == *k) {
                out.push(format!(
                    "its start at {} gives {k}, which it does not publish",
                    s.at
                ));
            }
        }
        for k in gives(doc, s) {
            if !given.insert((s.at.as_str(), k)) {
                out.push(format!("starts at {} twice for {k}", s.at));
            }
        }
        if let Some(w) = &s.when {
            if shipped && w.reads_tags() {
                out.push(format!(
                    "its start at {} reads a class or a tag; the physics that ships starts on facts only",
                    s.at
                ));
            }
            for f in w.fields() {
                let bare = f.strip_prefix("parent.").unwrap_or(f);
                if !known(bare) && !doc.inputs.iter().any(|i| i.kind == bare) {
                    out.push(format!(
                        "its start at {} reads {f}, which is no fact and no input of the flow",
                        s.at
                    ));
                }
            }
        }
    }
    out
}

/// What a flow that publishes nothing gives: what its tag blocks say.
const TAGS: &str = "tags";

/// The kinds one start gives.
fn gives<'a>(doc: &'a FlowDoc, s: &'a sse_flow::StartDoc) -> Vec<&'a str> {
    if doc.publishes.is_empty() {
        // A flow that only tags still starts.
        vec![TAGS]
    } else if s.gives.is_empty() {
        doc.publishes.iter().map(|p| p.kind.as_str()).collect()
    } else {
        s.gives.iter().map(String::as_str).collect()
    }
}

/// Whether `pack` is one of the base packs, whose physics never starts on a
/// class or a tag.
pub fn is_base_pack(pack: &str) -> bool {
    pack.starts_with("sse.")
}

/// Whether a flow declares `at`.
pub fn declares(doc: &FlowDoc, at: &str) -> bool {
    doc.starts.iter().any(|s| s.at == at)
}

/// What a flow's starts at `at` say for one thing.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Verdict {
    /// The kinds it gives there. Empty: the flow does not start for it.
    pub gives: BTreeSet<String>,
    /// The kinds held back, with why in words.
    pub held: BTreeMap<String, String>,
}

/// Ask the flow's own conditions, instead of deciding for it (design 6A).
/// `facts` are the thing's, by fact name; the flow's inputs count too, by
/// kind.
pub fn verdict(doc: &FlowDoc, at: &str, subject: &Subject, said: &dyn Said) -> Verdict {
    let mut out = Verdict::default();
    for s in doc.starts.iter().filter(|s| s.at == at) {
        let why = s
            .when
            .as_ref()
            .map_or_else(Vec::new, |w| w.unmet(subject, said));
        for k in gives(doc, s) {
            if why.is_empty() {
                out.gives.insert(k.into());
            } else {
                out.held.insert(k.into(), why.join(" and "));
            }
        }
    }
    out
}

/// Facts said by their ids: what a caller with no fact table uses.
pub struct ById;
impl Said for ById {
    fn name(&self, field: &str) -> String {
        field.into()
    }
    fn unit(&self, _: &str) -> String {
        String::new()
    }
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
    let p = in_force();
    let atoms = p.blocks().flow_registry();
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
    // The stack in force has the flow and starts it elsewhere: its start is
    // honoured, so here it gives nothing. A pack from before starts says
    // nothing of them, and its flow starts as the shipped one does.
    if let Some(f) = p.flows().get(&doc.id).filter(|f| !f.doc.starts.is_empty()) {
        return Ok(held(f.clone(), atoms));
    }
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

/// The flow a caller runs at `at` for `kind`: the one in force, else base
/// physics' own ([`started`]); worked out once and kept with the physics in
/// force under `key`, which names the caller.
///
/// # Panics
/// When base physics has no flow that starts at `at` and publishes `kind`:
/// a start point ships together with its flow.
pub fn base(key: &'static str, at: &'static str, kind: &str) -> Arc<Started> {
    static SHIPPED: OnceLock<sse_pack::ResolvedStack> = OnceLock::new();
    crate::memo(key, || {
        let shipped = SHIPPED.get_or_init(|| {
            let text = sse_builtin::text("packs/base-physics/pack.json");
            let pack = sse_pack::PackManifest::from_json(text).expect("base-physics pack parses");
            sse_pack::resolve(&[pack], "0.1.0").expect("base-physics pack resolves")
        });
        started(at, kind, shipped).unwrap_or_else(|e| panic!("{e}"))
    })
}

/// One run at a start point: the values the flow's starts give there.
pub struct Run<'a> {
    ev: Option<Evaluation<'a>>,
    pub verdict: Verdict,
}

impl Run<'_> {
    /// A published value, when the flow's start gives it for this thing.
    pub fn published(&self, kind: &str) -> Option<f64> {
        self.verdict
            .gives
            .contains(kind)
            .then(|| self.ev.as_ref()?.published(kind).map(|q| q.value))
            .flatten()
    }
}

impl Started {
    /// The block a published value comes straight out of.
    pub fn block_of(&self, kind: &str) -> Option<&str> {
        let doc = &self.flow.doc;
        let from = &doc.publishes.iter().find(|p| p.kind == kind)?.from;
        let (node, _) = from.split_once('.')?;
        doc.nodes.iter().find(|n| n.id == node)?.atom.as_deref()
    }

    /// Run it on SI values by input name, for `thing` (an address, or empty
    /// where the caller has none), and note that it ran. The flow's own
    /// condition decides: `facts` are what the caller knows of the thing
    /// beside the inputs. Where nothing holds, nothing runs.
    pub fn run(
        &self,
        inputs: &BTreeMap<String, f64>,
        facts: &[(&str, f64)],
        thing: &str,
    ) -> Result<Run<'_>, String> {
        let doc = &self.flow.doc;
        let mut subject = Subject::default();
        for i in &doc.inputs {
            if let Some(v) = inputs.get(&i.name) {
                subject.facts.insert(i.kind.clone(), Value::Float(*v));
            }
        }
        for (k, v) in facts {
            subject.facts.insert((*k).into(), Value::Float(*v));
        }
        note_asked(&doc.id, self.at, thing, &subject);
        let verdict = verdict(doc, self.at, &subject, &ById);
        if verdict.gives.is_empty() {
            note_tags(&self.flow, self.at, thing, vec![]);
            return Ok(Run { ev: None, verdict });
        }
        let ev = self
            .flow
            .eval(
                &Context {
                    atoms: &self.atoms,
                    kinds: &self.kinds,
                    units: &self.units,
                },
                &given(&self.flow, inputs),
            )
            .map_err(|e| e.message)?;
        note(&doc.id, self.at, thing);
        note_tags(&self.flow, self.at, thing, ev.tags());
        Ok(Run {
            ev: Some(ev),
            verdict,
        })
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

/// Flow id, start point and thing.
type Key = (String, &'static str, String);

/// The last run of each flow at each start point for each thing, and the
/// ones of the call being answered, whose date is not yet said.
#[derive(Default, Debug)]
pub(crate) struct Notes {
    ran: BTreeMap<Key, Ran>,
    fresh: Vec<Key>,
    /// What each flow's condition was last asked of: a caller at a start
    /// point knows more of a thing than its facts say.
    asked: BTreeMap<Key, Subject>,
    /// What each flow's tag blocks said of each thing, by the date it was
    /// asked at, and what they said during the call being answered.
    tags: BTreeMap<Key, BTreeMap<i64, Vec<TagSaid>>>,
    fresh_tags: BTreeMap<Key, Vec<TagSaid>>,
}

impl Notes {
    fn say(&mut self, key: Key, said: Vec<TagSaid>) {
        let have = self.fresh_tags.entry(key).or_default();
        for s in said {
            // Of several runs the strongest speaks for the tag.
            match have.iter_mut().find(|h| h.node == s.node) {
                Some(h) if s.value > h.value => *h = s,
                Some(_) => {}
                None => have.push(s),
            }
        }
    }
}

/// Dates kept for one flow at one thing, and flows at things kept in all.
const MOST_TAG_DATES: usize = 32;
const MOST_TAGGED: usize = 65_536;

/// Carry a stack's notes to the one that takes its place: results worked out
/// before are kept across a load, so a flow may not be asked again under
/// the new one. A run is carried where the flow is the same one still.
pub fn carry(from: &Physics, to: &Physics) {
    let n = from.ran.lock().expect("notes lock");
    let (old, new) = (from.flows(), to.flows());
    let mut out = to.ran.lock().expect("notes lock");
    for (k, v) in &n.asked {
        if new.contains_key(&k.0) {
            out.asked.entry(k.clone()).or_insert_with(|| v.clone());
        }
    }
    for (k, v) in &n.ran {
        let doc = |f: &BTreeMap<String, Flow>| f.get(&k.0).map(|f| f.doc.clone());
        if v.at_s.is_some() && doc(old).is_some_and(|d| doc(new) == Some(d)) {
            out.ran.entry(k.clone()).or_insert_with(|| v.clone());
        }
    }
    for (k, v) in &n.tags {
        let doc = |f: &BTreeMap<String, Flow>| f.get(&k.0).map(|f| f.doc.clone());
        if doc(old).is_some_and(|d| doc(new) == Some(d)) {
            out.tags.entry(k.clone()).or_insert_with(|| v.clone());
        }
    }
}

/// Note what `flow`'s condition is asked of at `at` for `thing`.
pub fn note_asked(flow: &str, at: &'static str, thing: &str, subject: &Subject) {
    let Some(p) = now().filter(|_| !thing.is_empty()) else {
        return;
    };
    let mut n = p.ran.lock().expect("notes lock");
    if n.asked.len() >= MOST_NOTES {
        n.asked.pop_first();
    }
    n.asked
        .insert((flow.to_string(), at, thing.to_string()), subject.clone());
}

/// What a flow's condition was last asked of at `at` for `thing` under `p`:
/// for a report that asks another condition in its place, never for physics.
pub fn last_asked(p: &Physics, flow: &str, at: &str, thing: &str) -> Option<Subject> {
    let at = point(at)?.id;
    p.ran
        .lock()
        .expect("notes lock")
        .asked
        .get(&(flow.to_string(), at, thing.to_string()))
        .cloned()
}

/// Note that `flow` ran at `at` for `thing`, under the physics in force.
/// Outside a kernel call there is nothing to report to, and a test that
/// wants the notes puts a physics in force.
pub fn note(flow: &str, at: &'static str, thing: &str) {
    let Some(p) = now() else { return };
    let mut n = p.ran.lock().expect("notes lock");
    if n.ran.len() >= MOST_NOTES {
        n.ran.pop_first();
    }
    let key = (flow.to_string(), at, thing.to_string());
    n.ran.insert(key.clone(), Ran { at, at_s: None });
    if n.fresh.last() != Some(&key) && n.fresh.len() < MOST_NOTES {
        n.fresh.push(key);
    }
}

/// What ran and what was asked, taken off one kernel's physics to be put on another's: that of a kernel which works for
/// another belongs in the other's notes.
#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct Noted {
    ran: Vec<(String, String, String)>,
    /// The subject in canonical bytes: JSON would read a round float back as an integer.
    asked: Vec<(String, String, String, Vec<u8>)>,
    /// What the tag blocks said, kept where they said nothing: a tag that no longer holds has to go.
    tags: Vec<(String, String, String, Vec<TagSaid>)>,
}

impl Noted {
    /// Everything noted under `p` since this was last asked.
    pub fn take(p: &Physics) -> Self {
        let mut n = p.ran.lock().expect("notes lock");
        let ran = std::mem::take(&mut n.fresh);
        let asked = std::mem::take(&mut n.asked);
        let tags = std::mem::take(&mut n.fresh_tags);
        Noted {
            ran: ran.into_iter().map(|k| (k.0, k.1.into(), k.2)).collect(),
            asked: asked
                .into_iter()
                .map(|(k, s)| {
                    let s = sse_core::cbor::to_canonical(&s).expect("plain data");
                    (k.0, k.1.into(), k.2, s)
                })
                .collect(),
            tags: tags
                .into_iter()
                .map(|(k, said)| (k.0, k.1.into(), k.2, said))
                .collect(),
        }
    }
    /// Note it all again under the physics in force.
    pub fn put(self) {
        for (flow, at, thing, s) in self.asked {
            if let (Some(at), Ok(s)) = (point(&at), sse_core::cbor::from_canonical(&s)) {
                note_asked(&flow, at.id, &thing, &s);
            }
        }
        if let Some(p) = now() {
            let mut n = p.ran.lock().expect("notes lock");
            for (flow, at, thing, said) in self.tags {
                if let Some(at) = point(&at) {
                    n.say((flow, at.id, thing), said);
                }
            }
        }
        for (flow, at, thing) in self.ran {
            if let Some(at) = point(&at) {
                note(&flow, at.id, &thing);
            }
        }
    }
}

/// Note what the tag blocks of `flow` say of `thing`: nothing where its
/// condition does not hold. A flow run several times for one thing in one
/// call (once for each vent) says all its runs say.
pub fn note_tags(flow: &Flow, at: &'static str, thing: &str, said: Vec<TagSaid>) {
    if thing.is_empty() || !flow.tags_any() {
        return;
    }
    let Some(p) = now() else { return };
    let mut n = p.ran.lock().expect("notes lock");
    n.say((flow.doc.id.clone(), at, thing.to_string()), said);
}

/// Another universe is opened: what was said of this one's things goes.
pub fn forget_tags(p: &Physics) {
    let mut n = p.ran.lock().expect("notes lock");
    n.tags.clear();
    n.fresh_tags.clear();
}

/// What one tag block of one flow said, and the date it was asked at.
#[derive(Clone, PartialEq, Debug)]
pub struct FlowTag {
    pub flow: String,
    pub at_s: i64,
    pub said: TagSaid,
}

/// What the flows under `p` say of every thing at a date, by thing, in flow
/// order. Each flow speaks by its run nearest that date (the earlier of two
/// as near), and the date of that run comes with it.
pub fn tags_said(p: &Physics, at_s: i64) -> BTreeMap<String, Vec<FlowTag>> {
    let n = p.ran.lock().expect("notes lock");
    let mut out: BTreeMap<String, Vec<FlowTag>> = BTreeMap::new();
    for ((flow, _, thing), dates) in &n.tags {
        let Some((when, said)) = dates.iter().min_by_key(|(d, _)| d.abs_diff(at_s)) else {
            continue;
        };
        for s in said {
            out.entry(thing.clone()).or_default().push(FlowTag {
                flow: flow.clone(),
                at_s: *when,
                said: s.clone(),
            });
        }
    }
    out
}

/// Put the date a call was asked at on what ran during it. `at_s` is worked
/// out only when something ran.
pub fn date_notes(p: &Physics, at_s: impl FnOnce() -> i64) {
    let mut n = p.ran.lock().expect("notes lock");
    if n.fresh.is_empty() && n.fresh_tags.is_empty() {
        return;
    }
    let at = at_s();
    for (k, said) in std::mem::take(&mut n.fresh_tags) {
        if !n.tags.contains_key(&k) && n.tags.len() >= MOST_TAGGED {
            n.tags.pop_first();
        }
        let dates = n.tags.entry(k).or_default();
        dates.insert(at, said);
        if dates.len() > MOST_TAG_DATES {
            let far = *dates
                .keys()
                .max_by_key(|d| d.abs_diff(at))
                .expect("it holds dates");
            dates.remove(&far);
        }
    }
    for k in std::mem::take(&mut n.fresh) {
        if let Some(r) = n.ran.get_mut(&k) {
            r.at_s = Some(at);
        }
    }
}

/// What is noted of `flow` for `thing` under `p`, one per start point.
pub fn last_ran(p: &Physics, flow: &str, thing: &str) -> Vec<Ran> {
    p.ran
        .lock()
        .expect("notes lock")
        .ran
        .iter()
        .filter(|((f, _, t), _)| f == flow && t == thing)
        .map(|(_, r)| r.clone())
        .collect()
}

/// Every (start point, flow) that ran under `p`: what the both-ways test
/// holds against what the flows declare.
pub fn all_ran(p: &Physics) -> BTreeSet<(String, String)> {
    p.ran
        .lock()
        .expect("notes lock")
        .ran
        .keys()
        .map(|(f, at, _)| (at.to_string(), f.clone()))
        .collect()
}

#[cfg(test)]
mod engine_tests {
    use super::*;

    /// What a flow's tags said on a worker kernel is said on the one it works for, and a tag that no longer holds goes.
    #[test]
    fn what_tags_said_travels_with_the_notes() {
        use crate::tests::{physics_of, BASE};
        let (worker, master) = (physics_of(BASE), std::sync::Arc::new(physics_of(BASE)));
        let at = WORLD_RESOLVED;
        let said = TagSaid {
            node: "n".into(),
            tag: "t".into(),
            off: false,
            of: "v".into(),
            value: Some(0.1 + 0.2),
            dim: "1".into(),
            above: 2.0,
            unit: None,
        };
        let key = || ("f".to_string(), at, "a world".to_string());
        for holds in [vec![said], vec![]] {
            worker.ran.lock().unwrap().say(key(), holds.clone());
            let sent = serde_json::to_string(&Noted::take(&worker)).unwrap();
            let _in_force = crate::Scope::new(&master);
            serde_json::from_str::<Noted>(&sent).unwrap().put();
            date_notes(&master, || 7);
            let got: Vec<TagSaid> = tags_said(&master, 7)
                .into_values()
                .flatten()
                .map(|t| t.said)
                .collect();
            assert_eq!(got, holds);
        }
    }

    /// Every engine's row: a start point of the one list, stages with words,
    /// and no name used twice.
    #[test]
    fn engines_declare_what_starts_them() {
        assert!(ENGINES.windows(2).all(|w| w[0].id < w[1].id), "in id order");
        for e in ENGINES {
            assert!(e.id.starts_with("sse.engine."), "{}", e.id);
            assert!(!e.words.is_empty() && !e.starts.is_empty(), "{}", e.id);
            for at in e.starts {
                let p = point(at).unwrap_or_else(|| panic!("{}: no start point {at}", e.id));
                assert!(p.id != ASKED, "{}: asked is no start", e.id);
                assert!(engines_at(at).any(|x| x == e));
            }
            let ids: BTreeSet<&str> = e.stages.iter().map(|s| s.id).collect();
            assert!(!ids.is_empty() && ids.len() == e.stages.len(), "{}", e.id);
            assert!(e.stages.iter().all(|s| !s.words.is_empty()), "{}", e.id);
            assert_eq!(engine(e.id), Some(e));
        }
        assert_eq!(engine(FORMATION).map(|e| e.stages.len()), Some(8));
    }
}
