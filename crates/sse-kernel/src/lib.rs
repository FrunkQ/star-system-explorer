//! SSE4 kernel: the one message API in front of the substrate and engines
//! (H9.1). The same `Kernel::handle_json` runs natively (CLI, tests) and in
//! the browser worker (sse-wasm), so a contract test can prove both agree.
#![forbid(unsafe_code)]
// Errors are full protocol responses on a cold path; boxing them buys nothing.
#![allow(clippy::result_large_err)]

mod adopt;
#[cfg(test)]
mod adopt_bary_tests;
mod atmos;
#[cfg(test)]
mod atmos_tests;
mod bake;
#[cfg(test)]
mod bake_tests;
#[cfg(test)]
mod bary_tests;
#[cfg(test)]
mod budget_tests;
mod budgets;
mod catalogue;
mod caves;
#[cfg(test)]
mod class_sample_tests;
mod clock;
#[cfg(test)]
mod companion_worlds_tests;
mod composition;
#[cfg(test)]
mod conservation_tests;
pub mod contract;
mod conventions;
#[cfg(test)]
mod conventions_tests;
mod cosmos;
mod descent;
mod dressing;
#[cfg(test)]
mod dressing_tests;
mod dust;
#[cfg(test)]
mod dust_tests;
#[cfg(test)]
mod eclipse_tests;
#[cfg(test)]
mod faces_tests;
mod fields;
mod flight_figures;
#[cfg(test)]
mod flight_figures_tests;
mod flights;
#[cfg(test)]
mod flights_tests;
#[cfg(test)]
mod flying_tests;
mod formation_record;
#[cfg(test)]
mod formation_record_tests;
mod frame;
mod frames;
mod from_here;
#[cfg(test)]
mod from_here_tests;
#[cfg(test)]
mod from_star_tests;
mod galaxies;
mod giant_colour;
mod glow;
mod ground;
#[cfg(test)]
mod gz15_tests;
#[cfg(test)]
mod gz15b_tests;
#[cfg(test)]
mod gz15c_tests;
#[cfg(test)]
mod home_tests;
#[cfg(test)]
mod hooks_tests;
mod ice_ages;
mod inventory;
#[cfg(test)]
mod kept_tests;
mod known;
#[cfg(test)]
mod known_tests;
mod lab_giant;
#[cfg(test)]
mod lab_giant_tests;
mod life;
#[cfg(test)]
mod life_tests;
#[cfg(test)]
mod light_curve_tests;
mod local_stars;
#[cfg(test)]
mod local_stars_tests;
#[cfg(test)]
mod matter_tests;
pub mod motion;
#[cfg(test)]
mod mount_log_tests;
#[cfg(test)]
mod mount_tests;
mod names;
#[cfg(test)]
mod names_tests;
mod nav;
mod orbits;
mod pace;
#[cfg(test)]
mod pace_tests;
#[cfg(test)]
mod pair_flow_tests;
#[cfg(test)]
mod physics_tests;
mod place_chain;
#[cfg(test)]
mod place_chain_tests;
#[cfg(test)]
mod power_books_tests;
pub mod protocol;
mod radiation;
#[cfg(test)]
mod reach_gate_tests;
mod reference;
mod scenario;
mod sea;
mod sky;
mod sky_deaths;
mod sky_nebulae;
#[cfg(test)]
mod sky_nebulae_tests;
#[cfg(test)]
mod sky_parts_tests;
mod slot;
#[cfg(test)]
mod slot_tests;
mod small;
#[cfg(test)]
mod small_tests;
#[cfg(test)]
mod sol_tests;
#[cfg(test)]
mod split_tests;
mod stability;
#[cfg(test)]
mod stability_tests;
mod star_elements;
#[cfg(test)]
mod star_elements_tests;
#[cfg(test)]
mod starters_tests;
mod survey;
mod sweep;
#[cfg(test)]
mod sweep_tests;
mod systems;
mod tags;
#[cfg(test)]
mod tags_tests;
mod tech;
#[cfg(test)]
mod tech_tests;
mod territory;
#[cfg(test)]
mod territory_tests;
#[cfg(test)]
mod tf3_tests;
mod tides;
#[cfg(test)]
mod tides_tests;
mod tree;
mod trust;
#[cfg(test)]
mod trust_tests;
#[cfg(test)]
mod universe_pack_tests;
mod voyage;
mod weather;
mod withdraw;
#[cfg(test)]
mod withdraw_tests;
mod zones;
#[cfg(test)]
mod zones_tests;

use protocol::*;
use sse_chronicle::{
    kinds, Chronicle, Event, EventBody, Evidence, Payload, Publisher, RunManifest, UniverseTime,
};
use sse_core::cbor::Value;
use sse_core::hash::Hasher;
use sse_core::{Address, ContentHash, Draws, Quantity, Seed, Stream};
use sse_flow::{Context, Flow, InputValue, SourceLabel};
use sse_pack::ResolvedStack;
use std::collections::BTreeMap;

pub const KERNEL_VERSION: &str = env!("CARGO_PKG_VERSION");

/// How a new kernel's store starts (KR2, design 6): tests run in `check`,
/// so every kept result reused in a test is worked out again and compared;
/// everything else keeps (`on`). Natively `SSE_KEPT=off|on|check` overrides
/// it, for the keep-off run that must match the same goldens.
fn keep_mode() -> sse_kept::Mode {
    #[cfg(not(target_arch = "wasm32"))]
    if let Ok(v) = std::env::var("SSE_KEPT") {
        match v.as_str() {
            "off" => return sse_kept::Mode::Off,
            "on" => return sse_kept::Mode::On,
            "check" => return sse_kept::Mode::Check,
            _ => {}
        }
    }
    if cfg!(test) {
        sse_kept::Mode::Check
    } else {
        sse_kept::Mode::On
    }
}

#[derive(Clone)]
struct Universe {
    root: Address,
    seed: Seed,
    /// The seed as the GM typed it (exports reopen from it).
    seed_text: String,
    chronicle: Chronicle,
    branches: BTreeMap<String, ContentHash>,
    /// The pack stack the universe runs on now (bottom to top).
    packs: Vec<sse_chronicle::PackRef>,
    /// Open look-aheads (T2) by branch id; each is also in `branches`.
    looks: BTreeMap<String, sse_time::branch::LookAhead>,
    /// Formation runs of adopted systems by address (a cache: the
    /// `adopt.formation` event holds the request to run again).
    runs: BTreeMap<String, sse_formation::pipeline::SystemRun>,
    /// The campaign record (J1): notes, kept values, actors. Held on the GM
    /// machine only and never broadcast (record design 8A); its own chronicle,
    /// so record activity never moves the universe state hash.
    record: Chronicle,
    /// Flight logs held beside the record for drawing (TV3 `hold_flights`: a
    /// pack's recorded flights), and every log solved once per system. A
    /// cache only; dropped with the universe; never hashed.
    flights: flights::Drawn,
}

/// Event kind for a pack stack change in an open universe.
pub const STACK_ADOPT: &str = "stack.adopt";

fn pack_refs(s: &ResolvedStack) -> Vec<sse_chronicle::PackRef> {
    s.packs
        .iter()
        .map(|(id, v, h)| sse_chronicle::PackRef {
            id: id.clone(),
            version: v.clone(),
            content_hash: *h,
        })
        .collect()
}

/// Data views, disclosure and tag rules from a pack stack.
fn load_observe(ms: &[sse_pack::PackManifest]) -> Result<Observe, Vec<String>> {
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("observe") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: observe: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let setup = sse_observe::ObserveSetup::from_stack(&found).map_err(|e| vec![e])?;
    let sift = sse_sift::load(ms)?;
    let rules = sift.rules;
    let sifters = sift.sifters;
    let mut kept = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("record") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: record: {e}", p.id)])?;
            kept.push((p.id.clone(), j));
        }
    }
    let record = sse_record::Registry::from_packs(&kept)?;
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("triggers") {
            let j =
                serde_json::to_value(v).map_err(|e| vec![format!("{}: triggers: {e}", p.id)])?;
            found.push((p.id.clone(), p.version.to_string(), j));
        }
    }
    let triggers = sse_trigger::Rules::from_packs(&found)?;
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("templates") {
            let j =
                serde_json::to_value(v).map_err(|e| vec![format!("{}: templates: {e}", p.id)])?;
            found.push((p.id.clone(), p.version.to_string(), j));
        }
    }
    let templates = sse_trigger::templates::Templates::from_packs(&found)?;
    let mut issues = templates.check(&record);
    issues.extend(triggers.check_templates(&templates));
    if !issues.is_empty() {
        return Err(issues);
    }
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("intents") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: intents: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let intents = sse_trigger::intents::IntentRegistry::from_packs(&found)?;
    let mut problems = vec![];
    for (rule, kind) in triggers.intent_kinds() {
        match intents.get(&kind) {
            Some(k) if k.applied_by == sse_trigger::intents::AppliedBy::Record => {}
            Some(_) => problems.push(format!(
                "rule {rule}: intent {kind} is a built-in kind, applied by the kernel or session, not taken up by rules"
            )),
            None => problems.push(format!(
                "rule {rule}: intent {kind} is not declared (provides.other.intents)"
            )),
        }
    }
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("programs") {
            let j =
                serde_json::to_value(v).map_err(|e| vec![format!("{}: programs: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let programs = sse_trigger::programs::Programs::from_packs(&found)?;
    for (prog, kind) in programs.sends() {
        if intents.get(&kind).is_none() {
            problems.push(format!(
                "program {prog}: sends intent {kind}, which is not declared"
            ));
        }
    }
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("dressing") {
            let j =
                serde_json::to_value(v).map_err(|e| vec![format!("{}: dressing: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let dressing = match dressing::Dressing::from_packs(&found, &templates) {
        Ok(d) => d,
        Err(e) => {
            problems.extend(e);
            dressing::Dressing::default()
        }
    };
    // MP1: the master data sheet, merged bottom to top and checked.
    let reference = match sse_reference::Reference::from_packs(ms) {
        Ok(r) => r,
        Err(e) => {
            problems.extend(e);
            sse_reference::Reference::default()
        }
    };
    // NM1: name schemes, bottom to top; a later pack's scheme of the same id
    // replaces an earlier one.
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("names") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: names: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let names = match sse_names::Library::load(&found) {
        Ok(l) => l,
        Err(e) => {
            problems.extend(e);
            sse_names::Library::default()
        }
    };
    // OV3: map layers of areas, bottom to top.
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("overlays") {
            let j =
                serde_json::to_value(v).map_err(|e| vec![format!("{}: overlays: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let layers = match territory::Layers::from_packs(&found) {
        Ok(l) => l,
        Err(e) => {
            problems.extend(e);
            territory::Layers::default()
        }
    };
    // FT2: the setting's technology, bottom to top.
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("tech") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: tech: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let tech = match tech::Tech::from_packs(&found) {
        Ok(t) => t,
        Err(e) => {
            problems.extend(e);
            tech::Tech::default()
        }
    };
    // TG11: resource kinds, bottom to top.
    let mut found = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("resources") {
            let j =
                serde_json::to_value(v).map_err(|e| vec![format!("{}: resources: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    let resources = match inventory::Kinds::from_packs(&found) {
        Ok(k) => k,
        Err(e) => {
            problems.extend(e);
            inventory::Kinds::default()
        }
    };
    // X3j: every resource kind keeps `extracted` and `stock` (record-logic
    // design 2.4); a pack that keeps one itself keeps its own.
    let mut record = record;
    for k in inventory::kept_kinds(&resources) {
        record
            .kinds
            .entry(k.id.clone())
            .or_insert_with(|| ("sse.resources".into(), k));
    }
    // RK9: the stack's engine designs (`provides.other.engines`, id to
    // design), later packs over earlier.
    let mut engines = BTreeMap::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("engines") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: engines: {e}", p.id)])?;
            match serde_json::from_value::<BTreeMap<String, sse_nav::power::EngineDef>>(j) {
                Ok(m) => engines.extend(m),
                Err(e) => problems.push(format!("{}: engines: {e}", p.id)),
            }
        }
    }
    if !problems.is_empty() {
        return Err(problems);
    }
    let views: Vec<String> = setup
        .as_ref()
        .map(|s| s.views.iter().map(|v| v.id.clone()).collect())
        .unwrap_or_default();
    let issues = triggers.check(&record, &views);
    if !issues.is_empty() {
        return Err(issues);
    }
    let calendar = orbits::load_calendar(ms)?;
    // ATMOS: the stack's chemistry, when a pack provides one.
    let chemistry = if ms
        .iter()
        .any(|p| p.provides.other.contains_key("life_chemistry"))
    {
        Some(sse_life::chemistry::ThermoTable::from_packs(ms).map_err(|e| vec![e])?)
    } else {
        None
    };
    // TG1: every tag named anywhere in the stack is declared.
    let tags = tags::declarations(ms)?;
    let mut problems = tags::check(&tags::references(ms), &tags);
    problems.extend(tags::reserved_kept(ms));
    if !problems.is_empty() {
        return Err(problems);
    }
    // A declaration's tier is the tag's default disclosure tier.
    let mut setup = setup;
    if let Some(s) = setup.as_mut() {
        for (_, t) in tags.tags.values() {
            if let Some(tier) = &t.tier {
                s.disclosure
                    .tags
                    .entry(t.id.clone())
                    .or_insert_with(|| tier.clone());
            }
        }
    }
    Ok(Observe {
        tags,
        setup,
        rules,
        sifters,
        record,
        triggers,
        calendar,
        intents,
        templates,
        programs,
        dressing,
        reference: std::sync::Arc::new(reference),
        names: std::sync::Arc::new(names),
        layers,
        tech,
        resources,
        engines,
        chemistry,
    })
}

/// The stack's tag declarations plus the campaign's own (kept in the
/// record at the universe root, TG1). A pack loaded later that declares a
/// tag the campaign already had wins; the campaign's copy is ignored.
/// K13: an `orbit.host` written by hand names a body that is there (now, or
/// in the same edit), not the body itself, and no ring of hosts: so nothing
/// is ever silently unplaced.
fn hosts_ok(
    facts: &BTreeMap<Address, BTreeMap<String, Value>>,
    set: &BTreeMap<Address, BTreeMap<String, Value>>,
) -> Result<(), String> {
    let host_of = |a: &Address| -> Option<Address> {
        let v = set
            .get(a)
            .and_then(|r| r.get("orbit.host"))
            .or_else(|| facts.get(a).and_then(|r| r.get("orbit.host")))?;
        match v {
            Value::Text(t) => t.parse().ok(),
            _ => None,
        }
    };
    for (a, row) in set {
        let Some(v) = row.get("orbit.host") else {
            continue;
        };
        let Value::Text(t) = v else {
            return Err(format!("{a} orbit.host: an address, not {v:?}"));
        };
        let h: Address = t
            .parse()
            .map_err(|e| format!("{a} orbit.host {t:?}: {e}"))?;
        if &h == a {
            return Err(format!("{a} cannot orbit itself"));
        }
        // A host need not carry facts: a generated system's bodies are there
        // without any (a paste into one names them). It must be in the same
        // system and not withdrawn; a host that resolves to nothing leaves
        // the body unplaced with the reason named, never silently.
        let sys_of = |x: &Address| {
            let mut y = Some(x.clone());
            while let Some(z) = y {
                if z.last().kind() == "sys" {
                    return Some(z);
                }
                y = z.parent();
            }
            None
        };
        if sys_of(&h) != sys_of(a) {
            return Err(format!(
                "{a} orbit.host: {h} is not in the same system; move it with its system, or pick a host there"
            ));
        }
        let gone = |r: Option<&BTreeMap<String, Value>>| {
            matches!(
                r.and_then(|r| r.get(withdraw::WITHDRAWN)),
                Some(Value::Bool(true))
            )
        };
        if gone(set.get(&h)) || (!set.contains_key(&h) && gone(facts.get(&h))) {
            return Err(format!("{a} orbit.host: {h} has been removed"));
        }
        let mut at = Some(h);
        let mut steps = 0;
        while let Some(x) = at {
            if &x == a {
                return Err(format!(
                    "{a} orbit.host: its hosts would go round in a ring back to it"
                ));
            }
            steps += 1;
            if steps > 64 {
                break;
            }
            at = host_of(&x);
        }
    }
    Ok(())
}

fn campaign_tags(u: &Universe, stack: &tags::TagSet) -> Result<tags::TagSet, Response> {
    let mut set = stack.clone();
    let rec = u.record.state_at(UniverseTime::seconds(i64::MAX));
    let mut block = tags::TagBlock::default();
    for (f, v) in rec.facts.get(&u.root).into_iter().flatten() {
        if let (Some(id), Value::Text(t)) = (f.strip_prefix(tags::CAMPAIGN_FIELD), v) {
            if !set.declared(id) {
                block.tags.push(
                    serde_json::from_str(t).map_err(|e| err("bad_record", format!("{f}: {e}")))?,
                );
            }
        }
    }
    let mut errs = vec![];
    set.add("campaign", block, &mut errs);
    Ok(set)
}

/// Add a freely typed tag to the campaign's own declarations.
fn declare_campaign_tag(u: &mut Universe, tag: &str) -> Result<(), Response> {
    let d = tags::TagDecl {
        id: tag.to_string(),
        label: tag.to_string(),
        about: None,
        group: None,
        source: tags::Source::Authored,
        tier: None,
        colour: None,
    };
    let mut f = BTreeMap::new();
    f.insert(
        format!("{}{tag}", tags::CAMPAIGN_FIELD),
        Value::Text(serde_json::to_string(&d).expect("plain data")),
    );
    let root = u.root.clone();
    let e = clock::timeless_set(
        &u.record,
        &root,
        f,
        Evidence::Authored,
        vec![],
        tags::CAMPAIGN_KIND,
        Publisher::new("gm", "tags", "1"),
    )
    .map_err(|e| err("bad_event", e))?;
    u.record
        .append(e)
        .map_err(|e| err("chronicle", format!("{e}")))?;
    Ok(())
}

/// The disclosure a scene uses: the stack's, plus each kept kind at its own
/// tier and `misc.*` at the GM-only rung, where the stack does not say.
fn with_record(d: &sse_observe::Disclosure, r: &sse_record::Registry) -> sse_observe::Disclosure {
    let mut d = d.clone();
    for (f, t) in r.disclosure_fields(d.ladder.secret()) {
        d.fields.entry(f).or_insert(t);
    }
    d
}

/// Field prefix for an authored tag: `tag.<name>` = true puts the tag on the
/// subject (false or absent: not tagged). Taken out of the facts before a
/// scene is built, so it never shows as a fact.
pub const TAG_FIELD: &str = "tag.";

impl Universe {
    /// GZ12: the GM's stored home halo ("Make this home"), if any; absent,
    /// the web's own choice is the home.
    fn home(&self) -> Option<String> {
        cosmos::stored_home(
            &self.chronicle.state_at(UniverseTime::seconds(i64::MAX)),
            &self.root,
        )
    }

    fn manifest(&self) -> RunManifest {
        RunManifest::new(
            self.seed,
            KERNEL_VERSION,
            self.packs.clone(),
            self.chronicle.authored_hash(),
        )
    }

    /// Record that the universe now runs on `stack`: an authored event at the
    /// root (the GM's choice), whose facts name the stack hash and every pack
    /// by id, version and content hash. Re-adopting the same stack records
    /// nothing.
    fn adopt(&mut self, stack: &ResolvedStack) -> Result<Option<StackAdopted>, Response> {
        let packs = pack_refs(stack);
        if packs == self.packs {
            return Ok(None);
        }
        let mut f = BTreeMap::new();
        f.insert("stack.hash".to_string(), Value::Text(stack.hash.hex()));
        f.insert(
            "stack.packs".to_string(),
            Value::Array(
                packs
                    .iter()
                    .map(|p| {
                        Value::Text(format!("{}@{}#{}", p.id, p.version, p.content_hash.hex()))
                    })
                    .collect(),
            ),
        );
        let mut set = BTreeMap::new();
        set.insert(self.root.clone(), f);
        let e = Event::new(EventBody {
            kind: STACK_ADOPT.into(),
            subject: vec![self.root.clone()],
            occurred_at: UniverseTime::ORIGIN,
            activated_at: UniverseTime::ORIGIN,
            recognised_at: self.chronicle.next_stamp(),
            causes: vec![],
            payload: Payload {
                set,
                ..Default::default()
            },
            evidence: Evidence::Authored,
            publisher: Publisher::new("gm", "stack", "1"),
        })
        .map_err(|e| err("bad_event", format!("{e}")))?;
        let id = self
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        self.packs = packs;
        Ok(Some(StackAdopted {
            event_id: id.hex(),
            state_hash: self
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
            manifest_id: self.manifest().id().hex(),
        }))
    }
}

struct Job {
    total: u32,
    done: u32,
    hasher: Hasher,
    /// A sweep's state (K1); `None` for the benchmark.
    sweep: Option<sweep::Sweep>,
}

/// What the stack says about observation: data views and disclosure
/// (`provides.other.observe`) and the rule pack's tags (`provides.other.rules`).
#[derive(Default)]
struct Observe {
    /// Tag declarations from the stack (`provides.other.tags`, TG1).
    tags: tags::TagSet,
    setup: Option<sse_observe::ObserveSetup>,
    rules: sse_sift::RuleSet,
    /// Sifters (`provides.other.sifters`): the story finder's patterns (U8).
    sifters: Vec<sse_sift::Sifter>,
    /// Kept kinds (`provides.other.record`, J1).
    record: sse_record::Registry,
    /// Triggers and effects (`provides.other.triggers`, J4).
    triggers: sse_trigger::Rules,
    /// The top pack's calendar (`provides.other.calendar`).
    calendar: Option<orbits::Calendar>,
    /// Intent kinds: built in and from packs (`provides.other.intents`, J5).
    intents: sse_trigger::intents::IntentRegistry,
    /// Templates (`provides.other.templates`, J7).
    templates: sse_trigger::templates::Templates,
    /// Programs (`provides.other.programs`, J6).
    programs: sse_trigger::programs::Programs,
    /// Dressing rules (`provides.other.dressing`, TG12).
    dressing: dressing::Dressing,
    /// The master data sheet (`provides.reference`, MP1), shared with the
    /// Look up block for the length of each call (MP17a).
    reference: std::sync::Arc<sse_reference::Reference>,
    /// Name schemes and the avoid list (`provides.other.names`, NM1).
    names: std::sync::Arc<sse_names::Library>,
    /// Map layers of areas (`provides.other.overlays[].areas`, OV3).
    layers: territory::Layers,
    /// The setting's tech ladder, figures and advances
    /// (`provides.other.tech`, FT2).
    tech: tech::Tech,
    /// Resource kinds (`provides.other.resources`, TG11).
    resources: inventory::Kinds,
    /// Engine designs by id (`provides.other.engines`, RK9).
    engines: BTreeMap<String, sse_nav::power::EngineDef>,
    /// The stack's gas and water chemistry (`provides.other.life_chemistry`,
    /// E0), for `atmosphere_advice`; absent, the base life pack's.
    chemistry: Option<sse_life::chemistry::ThermoTable>,
}

pub struct Kernel {
    atoms: sse_flow::AtomRegistry,
    stack: Option<(ResolvedStack, std::sync::Arc<BTreeMap<String, Flow>>)>,
    observe: Observe,
    /// ER1: the physics in force, built when the stack loads and put in
    /// force for every call (`sse_physics::with`).
    physics: std::sync::Arc<sse_physics::Physics>,
    /// Game-system code sheets from the stack (sse-codes).
    codes: sse_codes::Codes,
    universe: Option<Universe>,
    jobs: BTreeMap<u32, Job>,
    next_job: u32,
    /// `provides.other.time` from the stack, if any pack provides it.
    time: Option<sse_time::epoch::TimeSettings>,
    /// `provides.other.water_zone` from the stack, if any pack provides it
    /// (`star_zones`; the base climate pack's otherwise).
    water_zone: Option<serde_json::Value>,
    /// ND6: each pack's sources, fudges and reproduction report, worked
    /// out when the stack loaded.
    reports: Vec<trust::PackReport>,
    /// `reference_tiles`' private Solar System, kept until the stack loads again.
    reference: Option<Universe>,
    /// KR2: the one kept-results store (`sse_kept`), put in force for every
    /// call beside the physics. Every piece of middle work the kernel keeps
    /// lives here, keyed by its record, the physics hash and the kernel
    /// stamp; dropping any of it changes no answer.
    kept: sse_kept::Store,
    /// The kernel stamp in every key: the hash of the kernel's own code where
    /// the host gives it ([`Kernel::set_stamp`]), else the crate version.
    stamp: String,
}

impl Default for Kernel {
    fn default() -> Self {
        Self::new()
    }
}

fn arr(v: serde_json::Value) -> Vec<serde_json::Value> {
    match v {
        serde_json::Value::Array(a) => a,
        _ => vec![],
    }
}

fn err(code: &str, message: impl Into<String>) -> Response {
    Response::Error {
        code: code.into(),
        message: message.into(),
    }
}

fn record_err(e: sse_record::RecordError) -> Response {
    use sse_record::RecordError as E;
    let code = match &e {
        E::BadNote(_) | E::UnknownNote(_) => "bad_note",
        E::UnknownKind(_) => "unknown_kind",
        E::WriterRefused { .. } => "writer_refused",
        E::BadValue { .. } => "bad_value",
        E::BadActor(_) => "bad_actor",
        E::Registry(_) => "bad_record",
        E::Chronicle(_) => "chronicle",
    };
    err(code, e.to_string())
}

/// A ship's mining rate, kg of a resource an hour (an authored fact on the
/// ship or its template): what `mine` moves per hour, capped by what is there.
const MINING_RATE: &str = "mining.rate_kg_h";

/// The conserving move behind `transfer` and `mine` (X3j, record-logic
/// design 2.4): the source gives its stock first, then its natural amount
/// (raising its `extracted`); the destination's stock rises by as much.
#[allow(clippy::too_many_arguments)]
fn transfer(
    u: &mut Universe,
    reg: &sse_record::Registry,
    sheet: &sse_reference::Reference,
    kinds: &inventory::Kinds,
    kind: &str,
    a: &Address,
    b: &Address,
    kg: f64,
    writer: Option<String>,
    reason: Option<String>,
    at_s: i64,
) -> Result<Response, Response> {
    let kind = kind.to_string();
    let (a, b) = (a.clone(), b.clone());
    if !(kg.is_finite() && kg > 0.0) {
        return Err(err(
            "bad_value",
            "move a positive, finite number of kilograms",
        ));
    }
    if !kinds.kinds.contains_key(&kind) {
        return Err(err(
            "unknown_resource",
            format!("{kind:?} is not a resource kind of this stack (provides.other.resources)"),
        ));
    }
    if a == b {
        return Err(err(
            "bad_address",
            "a transfer goes from one place to another",
        ));
    }
    let at = UniverseTime::seconds(at_s);
    let state = u.record.state_at(at);
    let natural = |u: &mut Universe, x: &Address| -> Result<f64, Response> {
        natural_kg(u, x, &kind, at_s, sheet, kinds, &state)
    };
    let na = natural(u, &a)?;
    let nb = natural(u, &b)?;
    let ha = inventory::Held::at(&state, &a, &kind, na);
    let hb = inventory::Held::at(&state, &b, &kind, nb);
    let Some((extracted, stock)) = ha.take(kg) else {
        return Err(err(
            "not_enough",
            format!(
                "{a} holds {:.6e} kg of {kind}, less than {kg:.6e} kg",
                ha.held_kg()
            ),
        ));
    };
    let writer = writer.unwrap_or_else(|| "transfer".into());
    let reason = reason.or_else(|| Some(format!("{kg} kg of {kind}: {a} to {b}")));
    let publisher = Publisher::new("gm", "transfer", "1");
    let mut ids = vec![];
    let mut set = |u: &mut Universe,
                   address: &Address,
                   kept: String,
                   v: f64,
                   old: f64|
     -> Result<(), Response> {
        if v == old {
            return Ok(());
        }
        let id = sse_record::set_kept(
            &mut u.record,
            reg,
            &sse_record::KeptSet {
                address: address.clone(),
                kind: kept,
                value: Some(Value::Float(v)),
                writer: writer.clone(),
                reason: reason.clone(),
                causes: vec![],
            },
            at,
            &publisher,
        )
        .map_err(record_err)?;
        ids.push(id.hex());
        Ok(())
    };
    // Checked first, so the writes below cannot half-happen.
    reg.check(
        &inventory::stock_kind(&kind),
        Some(&Value::Float(0.0)),
        &writer,
    )
    .map_err(record_err)?;
    set(
        u,
        &a,
        inventory::extracted_kind(&kind),
        extracted,
        ha.extracted_kg,
    )?;
    set(u, &a, inventory::stock_kind(&kind), stock, ha.stock_kg)?;
    set(
        u,
        &b,
        inventory::stock_kind(&kind),
        hb.stock_kg + kg,
        hb.stock_kg,
    )?;
    let after = u.record.state_at(at);
    Ok(Response::Transferred {
        kind: kind.clone(),
        kg,
        from: inventory::Held::at(&after, &a, &kind, na).json(),
        to: inventory::Held::at(&after, &b, &kind, nb).json(),
        change_ids: ids,
        state_hash: latest_hash(&u.chronicle),
        record_hash: record_hash(u),
    })
}

/// A place's natural amount of a resource kind: a world's, read off its
/// composition at Survey (`read_inventory`); zero for anything else (a ship,
/// a station, a settlement's store), which holds only stock.
fn natural_kg(
    u: &mut Universe,
    a: &Address,
    kind: &str,
    at_s: i64,
    sheet: &sse_reference::Reference,
    kinds: &inventory::Kinds,
    kept: &sse_chronicle::State,
) -> Result<f64, Response> {
    let text = a.to_string();
    let Some(cut) = text.find("/sys:") else {
        return Ok(0.0);
    };
    let rest = &text[cut + 1..];
    let sys_end = rest.find('/').map_or(text.len(), |i| cut + 1 + i);
    let system = &text[..sys_end];
    if system.len() == text.len() || text[sys_end..].contains("/ship:") {
        return Ok(0.0);
    }
    let sa: Address = system
        .parse()
        .map_err(|e| err("bad_address", format!("{e}")))?;
    if !u.runs.contains_key(system) {
        if let Some(req) = adopt::formation_request(&u.chronicle, &sa) {
            let (_, run, _) = systems::form(req.into())?;
            u.runs.insert(system.to_string(), run);
        }
    }
    let r = inventory::read(
        &u.chronicle,
        &sa,
        Some(&text),
        Some(&[kind.to_string()]),
        Some(at_s),
        u.runs.get(system),
        sheet,
        kinds,
        kept,
    );
    match r {
        Ok(Response::InventoryRead { bodies }) => Ok(bodies
            .first()
            .and_then(|b| b["kinds"][0]["kg"].as_f64())
            .unwrap_or(0.0)),
        Ok(_) => Ok(0.0),
        // Not a world with a mass and a radius: a construct or a place on one.
        Err(Response::Error { code, .. }) if code == "unknown_body" => Ok(0.0),
        Err(e) => Err(e),
    }
}

fn in_universe(root: &Address, a: &str) -> Result<Address, Response> {
    let a: Address = a.parse().map_err(|e| err("bad_address", format!("{e}")))?;
    if !root.contains(&a) {
        return Err(err("bad_address", format!("{a} is not in universe {root}")));
    }
    Ok(a)
}

/// Rebuild a chronicle from an export's `[{id, kind, cbor}]`, checking ids.
fn replay_export(evs: &[serde_json::Value], what: &str) -> Result<Chronicle, Response> {
    let mut chronicle = Chronicle::new();
    for (k, e) in evs.iter().enumerate() {
        let bytes = e["cbor"]
            .as_str()
            .and_then(adopt::unhex)
            .ok_or_else(|| err("bad_export", format!("{what} {k}: missing cbor")))?;
        let body: EventBody = sse_core::cbor::from_canonical(&bytes)
            .map_err(|x| err("bad_export", format!("{what} {k}: {x:?}")))?;
        let ev = Event::new(body).map_err(|x| err("bad_export", format!("{what} {k}: {x}")))?;
        if e["id"].as_str() != Some(ev.id.hex().as_str()) {
            return Err(err(
                "bad_export",
                format!("{what} {k}: id does not match its content"),
            ));
        }
        chronicle
            .append(ev)
            .map_err(|x| err("bad_export", format!("{what} {k}: {x}")))?;
    }
    Ok(chronicle)
}

/// The record's hash: its chronicle head (covers notes, which touch no state).
/// OV3: the world the reading rules see: where each drawn star system among
/// the places asked and held is at the date, and the record's kept numbers.
fn territory_world(
    u: &Universe,
    live: &[sse_record::holdings::Holding],
    asked: &[Address],
    at: UniverseTime,
) -> Result<territory::KernelWorld, Response> {
    let mut systems: Vec<Address> = live
        .iter()
        .map(|h| h.place.clone())
        .chain(asked.iter().cloned())
        .filter_map(|p| territory::drawn_system(&p))
        .collect();
    systems.sort();
    systems.dedup();
    let mut positions = BTreeMap::new();
    if !systems.is_empty() {
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let pins = cosmos::star_pins(&state)?;
        let start = clock::campaign_span_s(&u.chronicle).map(|(a, _)| a);
        positions = cosmos::with_stars(&u.seed, &u.root, u.home().as_deref(), None, |st, now| {
            let t_myr = match start {
                Some(s0) if at.s != i64::MAX => {
                    now + (at.s - s0) as f64 / sse_core::sheet::YR_JULIAN / 1.0e6
                }
                _ => now + clock::elapsed_myr(&u.chronicle),
            };
            let mut out = BTreeMap::new();
            for a in &systems {
                let s = match pins.iter().find(|p| p.address == *a) {
                    Some(p) => Some(p.clone()),
                    None => st.draw_one(a).map_err(|e| err("bad_address", e))?,
                };
                if let Some(s) = s {
                    let x = st.at(&s, t_myr).xyz_pc;
                    let pc = sse_core::sheet::PC;
                    out.insert(a.clone(), [x[0] * pc, x[1] * pc, x[2] * pc]);
                }
            }
            Ok(out)
        })?;
    }
    Ok(territory::KernelWorld {
        positions,
        record: u.record.state_at(at),
    })
}

/// FT2: a tech holder is an actor in the record or the universe root (the
/// setting).
fn tech_holder(u: &Universe, holder: &str) -> Result<Address, Response> {
    let a = in_universe(&u.root, holder)?;
    if a == u.root {
        return Ok(a);
    }
    let state = u.record.state_at(UniverseTime::seconds(i64::MAX));
    if a.last().kind() != "actor" || state.get(&a, sse_record::ACTOR_KIND).is_none() {
        return Err(err(
            "bad_tech",
            format!("{a}: technology is held by an actor (add_actor) or by the setting, the universe root"),
        ));
    }
    Ok(a)
}

/// A sector file's routes (X3l): each one between two imported worlds
/// becomes a charted link between their systems when `apply` is given
/// (audience and tier); the rest are listed with the reason they were left
/// out. The link id is the hexes and the route's type, so importing again
/// rewrites the same links.
fn import_routes(
    u: &mut Universe,
    routes: &[sse_sector_io::Route],
    worlds: &[sse_codes::import::ImportedWorld],
    apply: Option<(&sse_record::Audience, Option<&str>)>,
    at_s: i64,
) -> Result<Vec<serde_json::Value>, Response> {
    let system_at = |hex: &str| {
        worlds
            .iter()
            .find(|w| w.hex == hex && w.refused.is_none())
            .map(|w| w.system.clone())
    };
    let mut ids: Vec<String> = Vec::new();
    let mut out = Vec::new();
    for r in routes {
        let mut row = serde_json::json!({"start": r.start, "end": r.end});
        if let Some(k) = &r.kind {
            row["kind"] = serde_json::Value::from(k.clone());
        }
        let ends = (system_at(&r.start), system_at(&r.end));
        let left_out = if !r.inside() {
            Some(
                "it reaches into a neighbouring sector, which this import does not hold"
                    .to_string(),
            )
        } else if r.start == r.end {
            Some("both ends are the same hex".to_string())
        } else {
            match &ends {
                (None, _) => Some(format!("no imported world at {}", r.start)),
                (_, None) => Some(format!("no imported world at {}", r.end)),
                _ => None,
            }
        };
        if let Some(why) = left_out {
            row["left_out"] = serde_json::Value::from(why);
            out.push(row);
            continue;
        }
        let (a, b) = (ends.0.expect("checked"), ends.1.expect("checked"));
        row["a"] = serde_json::Value::from(a.clone());
        row["b"] = serde_json::Value::from(b.clone());
        if let Some((audience, tier)) = apply {
            let word: String = r
                .kind
                .as_deref()
                .unwrap_or("route")
                .chars()
                .map(|c| {
                    if c.is_ascii_alphanumeric() {
                        c.to_ascii_lowercase()
                    } else {
                        '_'
                    }
                })
                .collect();
            let mut id = format!("route-{}-{}-{word}", r.start, r.end);
            let base = id.clone();
            let mut n = 1;
            while ids.contains(&id) {
                n += 1;
                id = format!("{base}-{n}");
            }
            ids.push(id.clone());
            let name = match &r.kind {
                Some(k) => format!("{k} route {} to {}", r.start, r.end),
                None => format!("Route {} to {}", r.start, r.end),
            };
            let mut why = format!("from the sector file's routes ({} to {}", r.start, r.end);
            if let Some(al) = &r.allegiance {
                why.push_str(&format!(", allegiance {al}"));
            }
            why.push(')');
            let d = sse_record::links::LinkDraft {
                root: u.root.clone(),
                id,
                a: a.parse().expect("import addresses parse"),
                b: b.parse().expect("import addresses parse"),
                name,
                kind: r.kind.clone().unwrap_or_else(|| "route".into()),
                one_way: false,
                nav: None,
                tier: tier.map(str::to_string),
                audience: audience.clone(),
                writer: "gm".into(),
                reason: Some(why),
                source: Some("import_sector".into()),
                withdraw: false,
            };
            let (link, ev) = sse_record::links::set_link(
                &mut u.record,
                &d,
                UniverseTime::seconds(at_s),
                &Publisher::new("gm", "import_sector", "1"),
            )
            .map_err(record_err)?;
            row["link"] = serde_json::Value::from(link.to_string());
            row["event_id"] = serde_json::Value::from(ev.hex());
        }
        out.push(row);
    }
    Ok(out)
}

fn record_hash(u: &Universe) -> String {
    u.record.head().hex()
}

/// The sheet a Look up block reads (MP17a); none when the stack has no
/// master data sheet, so the block says so instead of finding no rows.
fn sheet_of(
    r: &std::sync::Arc<sse_reference::Reference>,
) -> Option<std::sync::Arc<dyn sse_flow::sheet::Sheet>> {
    (!r.tables.is_empty()).then(|| r.clone() as std::sync::Arc<dyn sse_flow::sheet::Sheet>)
}

fn latest_hash(c: &Chronicle) -> String {
    c.state_at(UniverseTime::seconds(i64::MAX)).hash().hex()
}

fn json_to_value(v: &serde_json::Value) -> Result<Value, String> {
    serde_json::from_value::<Value>(v.clone()).map_err(|e| e.to_string())
}

/// The facts an event set or unset at exactly `at`, for a history that asked for its changes.
fn fact_changes(p: &sse_chronicle::Payload, at: &Address) -> Vec<FactChange> {
    let mut out: Vec<FactChange> = p
        .set
        .get(at)
        .into_iter()
        .flatten()
        .map(|(field, v)| {
            let value = serde_json::to_value(v).unwrap_or(serde_json::Value::Null);
            let large = value.to_string().len() > FactChange::LARGE;
            FactChange {
                field: field.clone(),
                value: if large {
                    serde_json::Value::Null
                } else {
                    value
                },
                unset: false,
                large,
            }
        })
        .collect();
    out.extend(
        p.unset
            .get(at)
            .into_iter()
            .flatten()
            .map(|field| FactChange {
                field: field.clone(),
                value: serde_json::Value::Null,
                unset: true,
                large: false,
            }),
    );
    out
}

fn source_label(s: &Option<String>) -> Result<SourceLabel, String> {
    Ok(match s.as_deref().unwrap_or("authored") {
        "catalogued" => SourceLabel::Catalogued,
        "resolved" => SourceLabel::Resolved,
        "derived" => SourceLabel::Derived,
        "authored" => SourceLabel::Authored,
        "authored-impossible" => SourceLabel::AuthoredImpossible,
        other => return Err(format!("unknown source label {other:?}")),
    })
}

/// One benchmark work unit: a fixed 12-step Kepler solve.
fn bench_unit(i: u32) -> f64 {
    use sse_core::math as m;
    let e = (i % 97) as f64 / 100.0;
    let mean = (i % 360) as f64 * (m::PI / 180.0);
    let mut ea = if e < 0.8 { mean } else { m::PI };
    for _ in 0..12 {
        ea -= (ea - e * m::sin(ea) - mean) / (1.0 - e * m::cos(ea));
    }
    ea
}

/// The toy atoms (contract fixtures) plus the real library (`sse-atoms`, P1),
/// so `load_stack` can take `packs/base-physics/pack.json`, plus the logic
/// blocks (J2). Ids never clash: `toy.*`, `sse.*`, `logic.*`, `world.*`,
/// `chance.*`.
fn kernel_atoms() -> sse_flow::AtomRegistry {
    kernel_atoms_in_force(&sse_physics::Blocks::shipped())
}

/// The same with the block library in force (ER2): each block with the
/// settings the stack gives it, so a flow compiled against it follows them.
fn kernel_atoms_in_force(blocks: &sse_physics::Blocks) -> sse_flow::AtomRegistry {
    let mut r = sse_flow::toy::registry();
    blocks.insert_into(&mut r);
    // J2: the logic set (`logic.*`, `world.*`, `chance.*`).
    sse_logic::register(&mut r);
    r
}

impl Kernel {
    /// Run `f` on the NAV system a request names: a NAV `fixture`, an inline
    /// `nav` system, or a universe `system` (formed on first use, its air read).
    fn with_nav_source<T>(
        &mut self,
        fixture: Option<String>,
        nav: Option<serde_json::Value>,
        system: Option<String>,
        at_s: Option<i64>,
        f: impl FnOnce(nav::Source) -> Result<T, Response>,
    ) -> Result<T, Response> {
        match (fixture.as_deref(), nav.as_ref(), system) {
            (Some(x), None, None) => f(nav::Source::Fixture(x)),
            (None, Some(n), None) => f(nav::Source::Inline(n)),
            (None, None, Some(system)) => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                f(nav::Source::System {
                    ch: &u.chronicle,
                    system: &a,
                    at_s,
                    run: u.runs.get(&system),
                    ports: &[],
                    air: true,
                })
            }
            _ => Err(err(
                "bad_request",
                "give one of a fixture, a nav system or a universe system",
            )),
        }
    }

    pub fn new() -> Self {
        Kernel {
            atoms: kernel_atoms(),
            stack: None,
            physics: std::sync::Arc::new(sse_physics::Physics::bare(Observe::default().reference)),
            observe: Observe::default(),
            codes: sse_codes::Codes::default(),
            universe: None,
            reports: vec![],
            reference: None,
            kept: sse_kept::Store::new(keep_mode(), sse_kept::DEFAULT_BUDGET),
            stamp: format!("sse-kernel {KERNEL_VERSION}"),
            jobs: BTreeMap::new(),
            next_job: 1,
            time: None,
            water_zone: None,
        }
    }

    /// The weather conditions of `body` in the adopted `system` (W7a): the
    /// body read at `at_s` like `survey_surface`, its conditions built by
    /// the function the surface's wear and cover use, so the weather and the
    /// ground share one climate.
    fn body_conditions(
        &mut self,
        system: &str,
        body: &str,
        at_s: Option<i64>,
    ) -> Result<
        (
            serde_json::Value,
            f64,
            sse_surface::Body,
            Vec<sse_climate::forcing::MoonPull>,
        ),
        Response,
    > {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        if !u.root.contains(&a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        if !u.runs.contains_key(system) {
            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                let (_, run, _) = systems::form(req.into())?;
                u.runs.insert(system.to_string(), run);
            }
        }
        let s = sse_surface::scenario::settings();
        let w = adopt::worlds_at(&u.chronicle, &a, at_s, u.runs.get(system), &s)?;
        let b = w
            .bodies
            .iter()
            .find(|b| b.address.to_string() == body)
            .cloned()
            .ok_or_else(|| {
                err(
                    "no_surface_body",
                    format!("{body} is not a surface body of {system}"),
                )
            })?;
        // Its moons, for the tides a landing site reads.
        let (_, moons) = ice_ages::orbit_inputs(&s.climate, &u.seed, &w.bodies, &b);
        let env = sse_surface::envelope(&s, &b);
        // The epoch the survey reads the body at, so both keep one key:
        // the Orbit atlas's thousand-year date (KR1), so the land and the
        // climate below are reused across nearby dates.
        let epoch_gyr = sse_surface::detail::orbit_epoch_gyr((b.age_gyr + w.shift_gyr).max(0.0));
        let epoch_myr = epoch_gyr * 1000.0;
        // W7c part 2a: the land and coasts the survey reads off the
        // Orbit-level map (stage `climate.land`, KR2), so a re-read reuses them.
        let x = (*sse_kept::get::<sse_surface::kept::Land>(&sse_surface::kept::LandAsk::new(
            &s, &env, &u.seed, epoch_gyr, b.oceans,
        )))
        .clone();
        let mut x = x;
        if x.gases.is_none() {
            x.gases = adopt::catalogued_gases(w.facts.get(&b.address));
        }
        if x.colourants.is_none() {
            x.colourants = adopt::colourant_factors(w.facts.get(&b.address));
        }
        let (c, _) = sse_surface::climate::conditions(&s, &b, &env, &x);
        Ok((
            serde_json::to_value(&c).expect("plain data"),
            epoch_myr,
            b,
            moons,
        ))
    }

    /// Handle one JSON request; always returns one JSON response.
    pub fn handle_json(&mut self, req: &str) -> String {
        let resp = match serde_json::from_str::<Request>(req) {
            Ok(r) => self.handle(r),
            Err(e) => err("bad_request", e.to_string()),
        };
        serde_json::to_string(&resp).expect("responses serialise")
    }

    /// ER1: the physics in force (the last stack loaded, or none yet).
    pub fn physics(&self) -> &std::sync::Arc<sse_physics::Physics> {
        &self.physics
    }

    pub fn handle(&mut self, req: Request) -> Response {
        // ER1: the physics in force for the whole call, with its two views:
        // the stack's constants (MP1c; DM6: read at the call's date when any
        // constant has a history) and its sheet for the Look up block (MP17a).
        let physics = self.physics.clone();
        let c = match self.dated(&req) {
            Some(t) => physics.sheet().handle_on(t),
            None => physics.constants(),
        };
        // KR2: the one kept-results store in force for the call, under the
        // kernel stamp and the physics hash.
        let kept = self.kept.clone();
        let ctx = sse_kept::Context {
            stamp: self.stamp.clone(),
            physics: sse_kept::Key(physics.hash().0),
        };
        sse_physics::with(&physics, c, || {
            sse_kept::with(&kept, ctx, || match self.dispatch(req) {
                Ok(r) => r,
                Err(r) => r,
            })
        })
    }

    /// KR2: the kept-results store (its mode, budget and counts by stage).
    pub fn kept(&self) -> &sse_kept::Store {
        &self.kept
    }

    /// KR2: the kernel stamp every kept result is filed under: the host's
    /// hash of the kernel's own code. A new stamp is a new key for every
    /// result, so nothing kept by another build can ever be a hit.
    pub fn set_stamp(&mut self, stamp: &str) {
        if self.stamp != stamp {
            self.stamp = stamp.to_string();
            self.kept.clear();
        }
    }

    /// DM6: the date a call is asked at, Gyr after the origin, when any
    /// constant on the stack's sheet has a history (otherwise none, so the
    /// call reads the plain handle and nothing moves by a bit). The date is
    /// the request's `at_s` on the campaign clock (the far future meaning
    /// "now"), else the campaign's now; the clock's first setting is the
    /// cosmology's present (`now_gyr`), as every system's age counts from it.
    fn dated(&self, req: &Request) -> Option<f64> {
        let r = &self.observe.reference;
        if !sse_core::constants::Constants::IDS
            .iter()
            .any(|id| r.has_history(id))
        {
            return None;
        }
        let now_gyr = cosmos::now_gyr().ok()?;
        let (first, latest) = self
            .universe
            .as_ref()
            .and_then(|u| clock::campaign_span_s(&u.chronicle))
            .unwrap_or((0, 0));
        let at = serde_json::to_value(req)
            .ok()
            .and_then(|v| v.get("at_s").and_then(serde_json::Value::as_i64));
        let at = match at {
            Some(s) if s < i64::MAX => s,
            _ => latest,
        };
        Some(now_gyr + (at - first) as f64 / clock::JULIAN_YEAR_S / 1.0e9)
    }

    /// Carry out an applied intent: a built-in becomes its kernel request
    /// (the response is returned), a session kind is left to the session, and
    /// a pack kind goes to the record as `intent.<kind>`.
    fn apply_intent(
        &mut self,
        seat: &str,
        intent: &serde_json::Value,
        at_s: i64,
        causes: Vec<ContentHash>,
    ) -> Result<(String, Option<serde_json::Value>), Response> {
        use sse_trigger::intents::{self as si, AppliedBy};
        let reg = self.observe.intents.clone();
        let k = reg.check(intent).map_err(|e| err("bad_intent", e))?.clone();
        Ok(match k.applied_by {
            AppliedBy::Session => ("session".into(), None),
            AppliedBy::Kernel => {
                let req = si::to_request(intent, seat, at_s).expect("a kernel kind");
                let req: Request =
                    serde_json::from_value(req).map_err(|e| err("bad_intent", e.to_string()))?;
                let r = self.dispatch(req)?;
                (
                    "kernel".into(),
                    Some(serde_json::to_value(&r).expect("plain")),
                )
            }
            AppliedBy::Record => {
                let u = self.universe()?;
                let root = u.root.clone();
                let id = si::record_intent(&reg, &mut u.record, &root, seat, intent, at_s, causes)
                    .map_err(|e| err("chronicle", e))?;
                (
                    "record".into(),
                    Some(serde_json::json!({"event_id": id.hex(), "record_hash": record_hash(u)})),
                )
            }
        })
    }

    /// One tick of every running program (J6), in address order.
    fn programs_step(&mut self, at_s: i64) -> Result<Response, Response> {
        use sse_trigger::programs as sp;
        let ps = self.observe.programs.clone();
        let reg = self.observe.intents.clone();
        let (running, seats) = {
            let u = self.universe()?;
            (
                sp::running(&u.record, at_s),
                sse_trigger::intents::seats(&reg, &u.record),
            )
        };
        let mut report = Vec::new();
        for r in running.values() {
            let a: Address = r.address.parse().expect("record addresses parse");
            let mut line =
                serde_json::json!({"address": r.address, "program": r.program, "from": r.state});
            let Some(p) = ps.get(&r.program) else {
                line["skipped"] = "the program is no longer in the stack".into();
                report.push(line);
                continue;
            };
            let d = &p.doc;
            {
                let u = self.universe()?;
                if let Err(e) = sse_trigger::templates::may_run(
                    &u.chronicle,
                    &a,
                    &r.program,
                    UniverseTime::seconds(at_s),
                ) {
                    line["skipped"] = e.into();
                    report.push(line);
                    continue;
                }
            }
            let Some(seat) = seats.iter().find(|s| s.id == r.seat).cloned() else {
                line["skipped"] = format!("no seat {}", r.seat).into();
                report.push(line);
                continue;
            };
            // Sense: what the seat's audience has been shown, never the GM's truth.
            let root = self.universe()?.root.to_string();
            let scene = match self.scene_op(seat.audience.clone(), root, None, at_s, None)? {
                Response::Scene { scene, .. } => scene,
                other => return Err(other),
            };
            let scene: sse_observe::scene::Scene =
                serde_json::from_value(scene).expect("scenes round-trip");
            let sensed: Vec<(Address, sse_sift::Subject)> = scene
                .subjects
                .iter()
                .filter(|x| x.address != a)
                .map(|x| {
                    let mut f = BTreeMap::new();
                    for fact in &x.facts {
                        if let (Some(v), None) = (&fact.value, &fact.placeholder) {
                            f.insert(fact.field.clone(), v.clone());
                        }
                    }
                    let subj = sse_sift::Subject {
                        address: Some(x.address.clone()),
                        facts: f,
                        tags: x.tags.iter().cloned().collect(),
                        now_s: at_s,
                        ..Default::default()
                    };
                    (x.address.clone(), subj)
                })
                .collect();
            line["sensed"] = sensed.len().into();
            // Think: follow transitions (the program knows itself), at most max_steps.
            let mut state = r.state.clone();
            let mut moves = 0u32;
            let picked = loop {
                let st = d.state(&state).expect("checked at load");
                let picked = st
                    .pick
                    .as_ref()
                    .and_then(|pk| sp::pick(pk, d, &sensed))
                    .cloned();
                if moves >= d.budget.max_steps {
                    break picked;
                }
                let me = {
                    let u = self.universe()?;
                    sse_trigger::subjects(
                        &u.chronicle,
                        &u.record,
                        &u.root,
                        UniverseTime::seconds(at_s),
                    )
                    .remove(&a)
                    .unwrap_or_default()
                };
                let mut me = sp::with_params(me, d);
                me.now_s = at_s;
                me.facts
                    .insert("pick.found".into(), Value::Bool(picked.is_some()));
                match st
                    .transitions
                    .iter()
                    .find(|t| t.when.eval(&me, false).holds)
                {
                    Some(t) => {
                        let to = t.to.clone();
                        let u = self.universe()?;
                        sp::write(
                            &mut u.record,
                            sp::kinds::STATE,
                            &a,
                            at_s,
                            &[("program", &r.program), ("state", &to), ("from", &state)],
                            &r.program,
                        )
                        .map_err(|e| err("chronicle", e))?;
                        state = to;
                        moves += 1;
                    }
                    None => break picked,
                }
            };
            line["to"] = state.clone().into();
            line["moves"] = moves.into();
            if let Some(pk) = &picked {
                line["picked"] = pk.to_string().into();
            }
            // Act: the state's intent, through the seat like any player's.
            let st = d.state(&state).expect("checked at load");
            if let Some(act) = &st.act {
                if st.pick.is_some() && picked.is_none() {
                    line["waiting"] = "nothing sensed fits the pick".into();
                } else {
                    let intent = sp::intent(act, d, &a, picked.as_ref());
                    line["intent"] = intent.clone();
                    let sent = self.dispatch(Request::SendIntent {
                        seat: seat.id.clone(),
                        intent,
                        at_s,
                        check_only: None,
                    })?;
                    if let Response::IntentSent {
                        decision,
                        applied_by,
                        proposal,
                        ..
                    } = sent
                    {
                        line["decision"] = decision;
                        if let Some(b) = applied_by {
                            line["applied_by"] = b.into();
                        }
                        if let Some(p) = proposal {
                            line["proposal"] = p.into();
                        }
                    }
                }
            }
            report.push(line);
        }
        let rules = match self.dispatch(Request::RulesStep { at_s })? {
            Response::RulesStepped { report, .. } => report,
            other => return Err(other),
        };
        let u = self.universe()?;
        Ok(Response::ProgramsStepped {
            programs: report,
            rules,
            record_hash: record_hash(u),
        })
    }

    /// A system's spec as resolved now (with the one clock's shifts).
    fn system_spec(&mut self, a: &Address) -> Result<sse_time::epoch::SystemSpec, Response> {
        let u = self.universe()?;
        if !u.root.contains(a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        let key = a.to_string();
        if !u.runs.contains_key(&key) {
            if let Some(req) = adopt::formation_request(&u.chronicle, a) {
                let (_, run, _) = systems::form(req.into())?;
                u.runs.insert(key.clone(), run);
            }
        }
        let s = sse_surface::scenario::settings();
        let w = adopt::worlds_at(&u.chronicle, a, None, u.runs.get(&key), &s)?;
        w.spec.ok_or_else(|| {
            err(
                "no_star",
                format!("{a} has no star with a mass and an age to set"),
            )
        })
    }

    /// "Make this system this old, today" (top-level design 12.2, 17.1).
    fn set_system_age(
        &mut self,
        a: &Address,
        age_myr: f64,
        composition: Option<&str>,
        causes: Vec<ContentHash>,
        fallback: Option<sse_time::epoch::SystemSpec>,
    ) -> Result<Response, Response> {
        if !age_myr.is_finite() || age_myr < 0.0 {
            return Err(err(
                "bad_age",
                format!("age {age_myr} Myr must be 0 or more"),
            ));
        }
        let keep = match composition.unwrap_or("follow") {
            "follow" => false,
            "keep" => true,
            other => {
                return Err(err(
                    "bad_composition",
                    format!("composition {other:?}: follow or keep"),
                ))
            }
        };
        // The kernel's own reading of the system; a look-ahead's spec when the
        // universe holds no facts for it (a system given whole by the client).
        let spec = match (self.system_spec(a), fallback) {
            (Ok(s), _) => s,
            (Err(_), Some(f)) => f,
            (Err(e), None) => return Err(e),
        };
        let before = spec.age_myr;
        let u = self.universe()?;
        let all = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let shift = clock::age_shift_myr(&all, a) + (age_myr - before);
        let feh_before = sse_core::math::log10(spec.z / adopt::DEFAULT_Z);
        let pinned = all.get(a, clock::ORIGIN_PINNED) == Some(&Value::Bool(true));
        let place = |k: &str| all.get(a, k).and_then(clock::as_f64);
        let origin = if pinned {
            None
        } else {
            Some(cosmos::reconstruct_origin(
                &u.seed,
                &u.root,
                cosmos::stored_home(&all, &u.root).as_deref(),
                cosmos::OriginAt {
                    age_gyr: age_myr / 1000.0,
                    elapsed_gyr: clock::elapsed_myr(&u.chronicle) / 1000.0,
                    r_now_kpc: place("system.galactic_r_kpc"),
                    phi_now_deg: place("system.galactic_phi_deg"),
                    keep_feh: keep.then_some(feh_before),
                    slot: slot::slot_of(&all, a).and_then(|(s, _)| slot::pinned(&all, &s)),
                },
            )?)
        };
        let impossible = origin.as_ref().and_then(|o| o.impossible.clone());
        let feh_after = match (&origin, keep, &impossible) {
            (Some(o), false, None) => o.feh,
            _ => feh_before,
        };
        let z_after = adopt::DEFAULT_Z * sse_core::math::pow(10.0, feh_after);
        let mut f = BTreeMap::new();
        f.insert(clock::AGE_SHIFT.to_string(), Value::Float(shift));
        match &impossible {
            Some(why) => {
                f.insert(clock::AGE_IMPOSSIBLE.to_string(), Value::Text(why.clone()));
            }
            None if all.get(a, clock::AGE_IMPOSSIBLE).is_some() => {
                f.insert(clock::AGE_IMPOSSIBLE.to_string(), Value::Null);
            }
            None => {}
        }
        let rederive = !keep && impossible.is_none() && origin.is_some() && feh_after != feh_before;
        if rederive {
            f.insert("star.metallicity_z".to_string(), Value::Float(z_after));
        }
        let e = clock::timeless_set(
            &u.chronicle,
            a,
            f,
            if impossible.is_some() {
                Evidence::AuthoredImpossible
            } else {
                Evidence::Authored
            },
            causes,
            "",
            Publisher::new("gm", "age-system", "1"),
        )
        .map_err(|e| err("bad_event", e))?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        let mut origin_event = None;
        if let (Some(o), None) = (&origin, &impossible) {
            let mut g = BTreeMap::new();
            let fl = |x: f64| Value::Float(x);
            g.insert("origin.label".to_string(), Value::Text(o.label.clone()));
            g.insert("origin.birth_gyr".to_string(), fl(o.birth_gyr));
            g.insert("origin.age_gyr".to_string(), fl(o.age_gyr));
            g.insert("origin.birth_r_kpc".to_string(), fl(o.birth_r_kpc));
            g.insert("origin.birth_phi_deg".to_string(), fl(o.birth_phi_deg));
            g.insert("origin.now_r_kpc".to_string(), fl(o.now_r_kpc));
            g.insert("origin.migrated_kpc".to_string(), fl(o.migrated_kpc));
            g.insert("origin.feh_gas".to_string(), fl(o.feh_gas));
            g.insert("origin.feh".to_string(), fl(o.feh));
            g.insert(
                "origin.composition".to_string(),
                Value::Text(o.composition.clone()),
            );
            g.insert("origin.why".to_string(), Value::Text(o.why.clone()));
            g.insert(
                "origin.unusual".to_string(),
                o.unusual.clone().map_or(Value::Null, Value::Text),
            );
            g.insert(
                "origin.path".to_string(),
                Value::Text(serde_json::to_string(&o.path).expect("plain data")),
            );
            let e = clock::timeless_set(
                &u.chronicle,
                a,
                g,
                Evidence::Resolved,
                vec![id],
                clock::ORIGIN_KIND,
                Publisher::new("sse.base-cosmology", "origin", "1"),
            )
            .map_err(|e| err("bad_event", e))?;
            origin_event = Some(
                u.chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?
                    .hex(),
            );
        }
        Ok(Response::SystemAgeSet {
            system: a.to_string(),
            before_myr: before,
            age_myr,
            shift_myr: shift,
            event_id: id.hex(),
            origin_event,
            origin: origin.map(|o| serde_json::to_value(o).expect("plain data")),
            impossible,
            composition: serde_json::json!({
                "mode": if keep { "keep" } else { "follow" },
                "pinned_origin": pinned,
                "feh_before": feh_before,
                "feh_after": feh_after,
                "z_before": spec.z,
                "z_after": if rederive { z_after } else { spec.z },
                "rederive": rederive,
            }),
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
        })
    }

    /// Universe and record state at `at_s` with every address's tags (rule
    /// tags under the GM's authored ones, TG3 and TG4), as the GM sees it.
    fn tagged_state(
        &self,
        at_s: i64,
    ) -> Result<
        (
            sse_chronicle::State,
            BTreeMap<Address, std::collections::BTreeSet<String>>,
        ),
        Response,
    > {
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let at = UniverseTime::seconds(at_s);
        let mut state = u.chronicle.state_at(at);
        for (a, f) in u.record.state_at(at).facts {
            state.facts.entry(a).or_default().extend(f);
        }
        let mut tags = BTreeMap::new();
        for (a, f) in &state.facts {
            let subject = sse_sift::Subject {
                address: Some(a.clone()),
                facts: f.clone(),
                parent: a
                    .parent()
                    .and_then(|p| state.facts.get(&p).cloned())
                    .unwrap_or_default(),
                now_s: at_s,
                ..Default::default()
            };
            let t: std::collections::BTreeSet<String> = self
                .observe
                .rules
                .apply_authored(
                    &subject,
                    &BTreeMap::new(),
                    &sse_sift::authored_tags(f),
                    Some(&u.seed),
                )
                .into_keys()
                .collect();
            if !t.is_empty() {
                tags.insert(a.clone(), t);
            }
        }
        Ok((state, tags))
    }

    /// `read_reach` (MP1c): every block of the registry in one of the three
    /// groups for a change to `constant`.
    fn read_reach(&self, constant: &str, value: Option<f64>) -> Result<Response, Response> {
        use sse_atoms::reach::{self, Reach};
        use sse_core::constants::Constants;
        let real = Constants::REAL.get(constant).ok_or_else(|| {
            err(
                "no_constant",
                format!(
                    "{constant} is not a constant blocks read through the handle (they read {})",
                    Constants::IDS.join(", ")
                ),
            )
        })?;
        let in_force = self
            .observe
            .reference
            .handle()
            .get(constant)
            .unwrap_or(real);
        let (mut follows, mut estimated, mut cannot) = (vec![], vec![], vec![]);
        // A block uses the constant when it reads it or a row worked out
        // from it (Omega_m from Omega_c).
        let sheet = &self.observe.reference;
        let uses = |reads: &[&str]| reads.iter().any(|r| sheet.rests_on(r, constant));
        for d in self.atoms.decls() {
            match reach::of(&d.id) {
                Some(Reach::Follows(reads)) => follows.push(serde_json::json!({
                    "block": d.id, "reads": reads, "uses_it": uses(reads),
                })),
                Some(Reach::Estimated { reads, law }) => estimated.push(serde_json::json!({
                    "block": d.id, "reads": reads, "law": law,
                })),
                None => {
                    cannot.push(serde_json::json!({"block": d.id, "why": reach::CANNOT_FOLLOW}))
                }
            }
        }
        // DM1: the cosmos chain's stages, which read the Cosmos group.
        for (stage, r) in reach::STAGES {
            match r {
                Some(Reach::Follows(reads)) => follows.push(serde_json::json!({
                    "block": stage, "reads": reads, "uses_it": uses(reads),
                })),
                Some(Reach::Estimated { reads, law }) => estimated.push(serde_json::json!({
                    "block": stage, "reads": reads, "law": law,
                })),
                None => cannot.push(serde_json::json!({
                    "block": stage,
                    "why": "tuned to the observed galaxy population: keeps our universe's numbers, not following your change",
                })),
            }
        }
        Ok(Response::Reach {
            constant: constant.to_string(),
            real,
            in_force,
            proposed: value,
            follows,
            estimated,
            cannot_follow: cannot,
        })
    }

    /// `name_sample` (NM1): names from one scheme at sample addresses
    /// (`u:<seed>/sys:<i / 10>/body:<i % 10>`, index `i % 10`), their faces,
    /// and a digest of every name, one per line.
    #[allow(clippy::too_many_arguments)]
    fn name_sample(
        &self,
        scheme: &str,
        kind: &str,
        layer: &str,
        count: u32,
        start: u32,
        seed: &str,
        parent: Option<&str>,
        facts: &BTreeMap<String, String>,
    ) -> Result<Response, Response> {
        if count == 0 || count > 10_000 {
            return Err(err("bad_request", "count is 1 to 10,000"));
        }
        let lib = &self.observe.names;
        let s = sse_core::Seed::from_text(seed);
        let root = sse_core::Address::universe("sample").expect("valid");
        let mut all = String::new();
        let mut shown = vec![];
        for i in start..start.saturating_add(count) {
            let a = root
                .child("sys", u64::from(i / 10))
                .and_then(|a| a.child("body", u64::from(i % 10)))
                .expect("valid");
            let r = sse_names::Request {
                seed: &s,
                address: &a,
                layer,
                scheme,
                kind,
                index: i % 10,
                serial: Some(u64::from(i) + 1),
                parent,
                system: None,
                facts,
            };
            let n = sse_names::name(lib, &r).map_err(|e| err("bad_request", e))?;
            let text = n.show(parent, None);
            all.push_str(&text);
            all.push('\n');
            if shown.len() < 12 {
                let mut v = serde_json::to_value(&n).expect("plain data");
                v["text"] = text.into();
                shown.push(v);
            }
        }
        Ok(Response::Names {
            value: serde_json::json!({
                "scheme": scheme,
                "kind": kind,
                "layer": layer,
                "count": count,
                "digest": sse_core::ContentHash::of_bytes(all.as_bytes()).hex(),
                "names": shown,
                "avoid_hits": lib.avoid_hits(scheme),
            }),
        })
    }

    /// `read_matter` (MP1): one row of the master data sheet with its
    /// sources and packs, or each table's ids.
    fn read_matter(&self, table: Option<&str>, id: Option<&str>) -> Result<Response, Response> {
        let r = &self.observe.reference;
        let mut value = match (table, id) {
            (Some(t), Some(i)) => r.describe(t, i).ok_or_else(|| {
                err(
                    "no_row",
                    format!("no row {i} in the master data sheet's {t} table"),
                )
            })?,
            (None, Some(i)) => sse_reference::TABLES
                .iter()
                .find_map(|t| r.describe(t, i))
                .ok_or_else(|| {
                    err(
                        "no_row",
                        format!("no row {i} in any table of the master data sheet"),
                    )
                })?,
            (t, None) => {
                if let Some(t) = t {
                    if !sse_reference::TABLES.contains(&t) && t != "sources" && t != "origin_legend"
                    {
                        return Err(err(
                            "no_table",
                            format!(
                                "the master data sheet has no table {t} (tables: {}, sources, origin_legend)",
                                sse_reference::TABLES.join(", ")
                            ),
                        ));
                    }
                }
                r.listing(t)
            }
        };
        if let (Some(t), Some(i)) = (
            value
                .get("table")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            value.get("id").and_then(|v| v.as_str()).map(str::to_string),
        ) {
            value["used_by"] = serde_json::Value::Array(self.used_by(&format!("{t}/{i}")));
        }
        Ok(Response::Matter { value })
    }

    /// MP17a: the flows that read a sheet row, read off their Look up
    /// blocks (design 3A: from the wiring, never declared). A block whose
    /// row is wired in reads whichever row arrives, so it is not listed.
    fn used_by(&self, row: &str) -> Vec<serde_json::Value> {
        let Some((stack, _)) = &self.stack else {
            return vec![];
        };
        let mut out = vec![];
        for (id, af) in &stack.flows {
            for n in &af.doc.nodes {
                if n.atom.as_deref() != Some(sse_logic::lookup::ID) {
                    continue;
                }
                let Ok(c) = sse_logic::lookup::Lookup::cfg(n.config.as_ref()) else {
                    continue;
                };
                let Some(w) = &c.what else { continue };
                if self
                    .observe
                    .reference
                    .resolve_row(w)
                    .is_ok_and(|(t, i)| format!("{t}/{i}") == row)
                {
                    out.push(serde_json::json!({"flow": id, "node": n.id, "property": c.property, "pack": af.pack}));
                }
            }
        }
        out
    }

    /// `dressing` (TG12): the candidates and orphans under `scope`.
    fn dressing(&self, scope: &str, at_s: i64) -> Result<Response, Response> {
        let (state, tags) = self.tagged_state(at_s)?;
        let u = self.universe.as_ref().expect("checked");
        let scope_a = in_universe(&u.root, scope)?;
        Ok(Response::Dressed {
            scope: scope_a.to_string(),
            candidates: dressing::candidates(
                &self.observe.dressing,
                &self.observe.templates,
                &state,
                &tags,
                &u.seed,
                &scope_a,
                at_s,
            ),
            orphans: dressing::orphans(&self.observe.dressing, &u.chronicle, &state, &scope_a),
        })
    }

    /// The live candidate `id`, or why it is not one.
    fn live_candidate(&self, id: &str, at_s: i64) -> Result<(Address, String), Response> {
        let (world, rule, _) = dressing::parse_candidate(id)
            .ok_or_else(|| err("bad_candidate", format!("{id:?} is not a candidate id")))?;
        let (state, tags) = self.tagged_state(at_s)?;
        let u = self.universe.as_ref().expect("checked");
        let found = dressing::candidates(
            &self.observe.dressing,
            &self.observe.templates,
            &state,
            &tags,
            &u.seed,
            &world,
            at_s,
        )
        .into_iter()
        .any(|c| c["id"] == id);
        if !found {
            return Err(err(
                "no_candidate",
                format!("{id} is not a candidate at that time (its rule does not hold, or it was held off or adopted)"),
            ));
        }
        Ok((world, rule))
    }

    /// `adopt_dressing` (TG12): make the candidate an authored object.
    fn adopt_dressing(
        &mut self,
        id: &str,
        name: Option<&str>,
        at_s: i64,
    ) -> Result<Response, Response> {
        let (world, rule) = self.live_candidate(id, at_s)?;
        let (pack, r) = self.observe.dressing.get(&rule).cloned().expect("live");
        let t = self
            .observe
            .templates
            .get(&r.place)
            .cloned()
            .expect("checked at load");
        let t = dressing::adopt_template(&t, &pack, &r, id);
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let (c, _) = sse_trigger::templates::create(
            &mut u.chronicle,
            &mut u.record,
            &reg,
            &u.root,
            &t,
            &world,
            None,
            name,
            UniverseTime::seconds(at_s),
            vec![],
        )
        .map_err(|e| err("create_refused", e))?;
        Ok(Response::Created {
            address: c.address,
            event_id: c.event,
            kept: c.kept,
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    /// `hold_dressing` (TG12): hold a candidate off its world, or let it back.
    fn hold_dressing(&mut self, id: &str, held: bool) -> Result<Response, Response> {
        let (world, rule, n) = dressing::parse_candidate(id)
            .ok_or_else(|| err("bad_candidate", format!("{id:?} is not a candidate id")))?;
        if self.observe.dressing.get(&rule).is_none() {
            return Err(err(
                "no_candidate",
                format!("no dressing rule {rule} in the stack"),
            ));
        }
        let u = self.universe()?;
        let world = in_universe(&u.root, &world.to_string())?;
        let mut f = BTreeMap::new();
        f.insert(
            format!("{}{rule}#{n}", dressing::HELD_PREFIX),
            Value::Bool(held),
        );
        let e = clock::timeless_set(
            &u.record,
            &world,
            f,
            Evidence::Authored,
            vec![],
            "dressing.hold",
            Publisher::new("gm", "dressing", "1"),
        )
        .map_err(|e| err("bad_event", e))?;
        let id_hash = u
            .record
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::DressingHeld {
            candidate: id.to_string(),
            held,
            event_id: id_hash.hex(),
        })
    }

    /// `from_star` (run_formation, adopt): promote the drawn star if need
    /// be and give its birth, as JSON, and the galaxy's now plus campaign
    /// time elapsed, Gyr. Also the star pins its own companions give (their
    /// masses and separations, nearest first), so a pair on the galaxy map
    /// grows as that pair and a lone star stays alone: one draw of the
    /// companions, the galaxy's, not a second one in formation.
    fn star_birth(
        &mut self,
        address: &str,
    ) -> Result<(serde_json::Value, f64, serde_json::Value), Response> {
        let description = match self.promote_star(address)? {
            Response::StarPromoted { description, .. } => description,
            other => return Err(other),
        };
        let s: sse_cosmos::stars::StarSystem = serde_json::from_value(description)
            .map_err(|e| err("bad_record", format!("{address}: {e}")))?;
        let u = self.universe()?;
        let elapsed_myr = clock::elapsed_myr(&u.chronicle);
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        let companions: Vec<sse_formation::stars::CompanionPin> = s
            .companions
            .iter()
            .map(|c| sse_formation::stars::CompanionPin {
                mass: c.mass_msun,
                a_au: c.a_au,
            })
            .collect();
        let pins = serde_json::json!({
            "count": 1 + companions.len().min(2),
            "companions": companions,
        });
        // `with_stars` gives the galaxy's now in Myr; the birth reads Gyr.
        cosmos::with_stars(&seed, &root, home.as_deref(), None, |st, now_myr| {
            let b = serde_json::to_value(st.birth(&s)).expect("plain data");
            Ok((b, (now_myr + elapsed_myr) / 1000.0, pins))
        })
    }

    /// `set_home` (GZ12 "Make this home"): store the GM's home halo on the
    /// universe's root, or clear it (null) to return to the web's choice.
    fn set_home(&mut self, halo: Option<String>) -> Result<Response, Response> {
        let u = self.universe()?;
        // Checked first: it must be one of this universe's catalogued haloes.
        if let Some(h) = &halo {
            cosmos::home_galaxy(&u.seed, &u.root, Some(h))?;
        }
        let mut f = BTreeMap::new();
        f.insert(
            cosmos::HOME_HALO.to_string(),
            halo.clone().map_or(Value::Null, Value::Text),
        );
        let e = clock::timeless_set(
            &u.chronicle,
            &u.root,
            f,
            Evidence::Authored,
            vec![],
            cosmos::HOME_KIND,
            Publisher::new("sse.base-cosmology", "home", "1"),
        )
        .map_err(|e| err("bad_event", e))?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        let home = cosmos::home_galaxy(&u.seed, &u.root, u.home().as_deref())?;
        Ok(Response::HomeSet {
            home,
            event_id: id.hex(),
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
        })
    }

    /// GZ13: give systems their star slots. `chosen` is the GM's star for
    /// one system ("Move it"); with none, each system with no slot yet is
    /// given one as at adoption. With `pending` (an adoption event not yet
    /// appended), the systems are read with its facts and their slots are
    /// written into it, so an adoption stays one event; otherwise each slot
    /// is written as its own events. Returns each slot (short form) and the
    /// events written. A system no slot can be found for is answered with
    /// `star: null` and why, never refused.
    fn place_systems(
        &mut self,
        systems: &[Address],
        chosen: Option<&str>,
        again: bool,
        mut pending: Option<&mut Vec<Event>>,
    ) -> Result<(Vec<serde_json::Value>, Vec<String>), Response> {
        let u = self.universe()?;
        let elapsed_myr = clock::elapsed_myr(&u.chronicle);
        let mut state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        for e in pending.iter().flat_map(|v| v.iter()) {
            for (a, f) in &e.body.payload.set {
                state
                    .facts
                    .entry(a.clone())
                    .or_default()
                    .extend(f.iter().map(|(k, v)| (k.clone(), v.clone())));
            }
        }
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        let chosen: Option<Address> = match chosen {
            Some(c) => Some(in_universe(&root, c)?),
            None => None,
        };
        struct Plan {
            system: Address,
            old: Option<Address>,
            drawn: sse_cosmos::stars::StarSystem,
            laid: sse_cosmos::stars::StarSystem,
            over: Vec<String>,
            by: String,
            fits: bool,
            why: Vec<String>,
            distance_pc: f64,
        }
        let mut pins = cosmos::star_pins(&state)?;
        let mut out = vec![];
        let plans: Vec<Result<Plan, (Address, String)>> = cosmos::with_world(
            &seed,
            &root,
            home.as_deref(),
            None,
            |st, w, now_myr| {
                let t = now_myr + elapsed_myr;
                let mut plans = vec![];
                for sys in systems {
                    let old = slot::slot_of(&state, sys);
                    if chosen.is_none() && !again && old.is_some() {
                        continue;
                    }
                    if old.as_ref().is_some_and(|(_, by)| by == "drawn") {
                        return Err(err(
                            "grown_from_star",
                            format!("{sys} was grown from its star: its slot is its own address"),
                        ));
                    }
                    let old = old.map(|(a, _)| a);
                    if again {
                        // Looking again: its own star is free to be found.
                        pins.retain(|p| Some(&p.address) != old.as_ref());
                    }
                    let a = slot::authored(&state, sys);
                    let found = match &chosen {
                        Some(c) => {
                            let d = st
                                .draw_one(c)
                                .map_err(|e| err("bad_address", e))?
                                .ok_or_else(|| err("not_found", format!("no star drawn at {c}")))?;
                            if old.as_ref() != Some(c) && pins.iter().any(|p| p.address == *c) {
                                return Err(err(
                                    "taken",
                                    format!("{c} is already pinned: a looked-at star or another system's slot"),
                                ));
                            }
                            let xyz = st.at(&d, t).xyz_pc;
                            let sun = sse_cosmos::slot::suns_place(st, t);
                            let dd = [xyz[0] - sun[0], xyz[1] - sun[1], xyz[2] - sun[2]];
                            Ok(sse_cosmos::slot::Found {
                                star: d,
                                fits: true,
                                by: "gm".into(),
                                cells_read: 1,
                                distance_pc: sse_core::math::sqrt(
                                    dd[0] * dd[0] + dd[1] * dd[1] + dd[2] * dd[2],
                                ),
                                start_cell: st.cell_at(xyz, t),
                                why: vec!["the GM's choice".into()],
                            })
                        }
                        None => sse_cosmos::slot::find(
                            st,
                            t,
                            slot::map_pc(&state, &root, sys),
                            &pins,
                            &a.wanted,
                            &w.cp.slot,
                        ),
                    };
                    match found {
                        Ok(f) => {
                            let (laid, over) = slot::lay_over(&f.star, &a, t / 1000.0);
                            pins.retain(|p| Some(&p.address) != old.as_ref());
                            pins.push(laid.clone());
                            plans.push(Ok(Plan {
                                system: sys.clone(),
                                old,
                                drawn: f.star,
                                laid,
                                over,
                                by: f.by,
                                fits: f.fits,
                                why: f.why,
                                distance_pc: f.distance_pc,
                            }));
                        }
                        Err(e) => plans.push(Err((sys.clone(), e))),
                    }
                }
                Ok(plans)
            },
        )?;
        let mut ids = vec![];
        let publisher = || Publisher::new("sse.base-cosmology", "slot", "1");
        for p in plans {
            let p = match p {
                Ok(p) => p,
                Err((sys, why)) => {
                    out.push(
                        serde_json::json!({"system": sys.to_string(), "star": null, "why": [why]}),
                    );
                    continue;
                }
            };
            let u = self.universe()?;
            // Each event is stamped when it is made, so each is appended
            // before the next is made; into a pending adoption, the facts
            // join its own.
            let mut put = |a: &Address,
                           f: BTreeMap<String, Value>,
                           ev: Evidence,
                           kind: &str|
             -> Result<(), Response> {
                if let Some(e) = pending.as_deref_mut().and_then(|v| v.last_mut()) {
                    e.body.payload.set.entry(a.clone()).or_default().extend(f);
                    if !e.body.subject.contains(a) {
                        e.body.subject.push(a.clone());
                    }
                    return Ok(());
                }
                let e = clock::timeless_set(&u.chronicle, a, f, ev, vec![], kind, publisher())
                    .map_err(|e| err("bad_event", e))?;
                ids.push(
                    u.chronicle
                        .append(e)
                        .map_err(|e| err("chronicle", format!("{e}")))?
                        .hex(),
                );
                Ok(())
            };
            if let Some(old) = p.old.as_ref().filter(|o| **o != p.laid.address) {
                put(
                    old,
                    slot::unpin_facts(),
                    Evidence::Authored,
                    cosmos::STAR_PIN_KIND,
                )?;
            }
            put(
                &p.laid.address,
                slot::pin_facts(&p.laid, &p.drawn, &p.system, &p.over),
                Evidence::Authored,
                cosmos::STAR_PIN_KIND,
            )?;
            let mut f = BTreeMap::new();
            f.insert(
                slot::STAR_SLOT.to_string(),
                Value::Text(p.laid.address.to_string()),
            );
            f.insert(slot::STAR_SLOT_BY.to_string(), Value::Text(p.by.clone()));
            f.insert(slot::STAR_SLOT_FITS.to_string(), Value::Bool(p.fits));
            put(
                &p.system,
                f,
                if p.by == "gm" {
                    Evidence::Authored
                } else {
                    Evidence::Resolved
                },
                slot::SLOT_KIND,
            )?;
            out.push(serde_json::json!({
                "system": p.system.to_string(),
                "star": p.laid.address.to_string(),
                "by": p.by,
                "fits": p.fits,
                "distance_pc": p.distance_pc,
                "authored_over": p.over,
                "why": p.why,
            }));
        }
        if let Some(e) = pending.and_then(|v| v.last_mut()) {
            *e = Event::new(e.body.clone()).map_err(|x| err("bad_event", format!("{x:?}")))?;
        }
        Ok((out, ids))
    }

    /// `star_slot` (GZ13): a system's slot, where it is now and what of it
    /// is authored, with advice where the authored star is unusual there.
    fn star_slot(&mut self, system: &str) -> Result<serde_json::Value, Response> {
        let u = self.universe()?;
        let sys = in_universe(&u.root, system)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        if !state.facts.contains_key(&sys) {
            return Err(err(
                "not_found",
                format!("{sys} is not a system of this universe"),
            ));
        }
        let Some((star, by)) = slot::slot_of(&state, &sys) else {
            return Ok(serde_json::json!({
                "system": sys.to_string(),
                "star": null,
                "why": ["no star slot yet: an authored or imported system is given one when it is adopted"],
            }));
        };
        let pin = slot::pinned(&state, &star).ok_or_else(|| {
            err(
                "bad_record",
                format!("{star}: the slot's star is not pinned"),
            )
        })?;
        let elapsed_myr = clock::elapsed_myr(&u.chronicle);
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        let (place, now_gyr) =
            cosmos::with_stars(&seed, &root, home.as_deref(), None, |st, now_myr| {
                let t = now_myr + elapsed_myr;
                let xyz = st.at(&pin, t).xyz_pc;
                let in_home = star.to_string().starts_with(&format!("{}/", st.galaxy));
                Ok((
                    serde_json::json!({
                        "galaxy": st.galaxy.to_string(),
                        "in_home": in_home,
                        "cell": st.cell_at(xyz, t),
                        "xyz_pc": xyz,
                    }),
                    t / 1000.0,
                ))
            })?;
        let (r, phi) = slot::polar(
            serde_json::from_value::<[f64; 3]>(place["xyz_pc"].clone()).expect("three numbers"),
        );
        let origin = cosmos::reconstruct_origin(
            &seed,
            &root,
            home.as_deref(),
            cosmos::OriginAt {
                age_gyr: now_gyr - pin.birth_gyr,
                elapsed_gyr: elapsed_myr / 1000.0,
                r_now_kpc: Some(r),
                phi_now_deg: Some(phi),
                keep_feh: Some(pin.feh),
                slot: None,
            },
        )?;
        let drawn: Option<serde_json::Value> = match state.get(&star, slot::DRAWN) {
            Some(Value::Text(t)) => serde_json::from_str(t).ok(),
            _ => None,
        };
        let over: Vec<String> = match state.get(&star, slot::AUTHORED_OVER) {
            Some(Value::Array(a)) => a
                .iter()
                .filter_map(|v| match v {
                    Value::Text(t) => Some(t.clone()),
                    _ => None,
                })
                .collect(),
            _ => vec![],
        };
        let fits = match state.get(&sys, slot::STAR_SLOT_FITS) {
            Some(Value::Bool(b)) => *b,
            _ => true,
        };
        let advice = origin
            .unusual
            .clone()
            .or_else(|| origin.impossible.clone())
            .map(|w| format!("unusual for its birthplace: {w}"));
        Ok(serde_json::json!({
            "system": sys.to_string(),
            "star": star.to_string(),
            "by": by,
            "fits": fits,
            "galaxy": place["galaxy"],
            "in_home": place["in_home"],
            "cell": place["cell"],
            "xyz_pc": place["xyz_pc"],
            "r_kpc": r,
            "phi_deg": phi,
            "authored_over": over,
            "drawn": drawn,
            "origin": {
                "feh_gas": origin.feh_gas,
                "feh": origin.feh,
                "birth_r_kpc": origin.birth_r_kpc,
                "unusual": origin.unusual,
                "impossible": origin.impossible,
            },
            "advice": advice,
            "model": [
                "slot: a drawn star of the home galaxy, by the system's V3 map position from the Sun's place, else the nearest drawn star to the Sun's place within the pack's tolerances of the system's own star (mass, age, companions); the authored star is laid over it and pinned, so it claims its share of the cell (grand zoom design 6.3 point 2, fudge register F37c)",
                "advice: the reconstructed-origin check at the slot's place with the star's [Fe/H] kept; advice only, never a refusal",
            ],
        }))
    }

    /// `site_history` (GZ13 with GZ0's finding): the event layer along the
    /// slot star's own path.
    fn site_history(
        &mut self,
        system: &str,
        from_myr: Option<f64>,
        to_myr: Option<f64>,
    ) -> Result<serde_json::Value, Response> {
        let u = self.universe()?;
        let sys = in_universe(&u.root, system)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let (star, _) = slot::slot_of(&state, &sys).ok_or_else(|| {
            err(
                "no_slot",
                format!("{sys} has no star slot: it is given one when it is adopted"),
            )
        })?;
        let pin = slot::pinned(&state, &star).ok_or_else(|| {
            err(
                "bad_record",
                format!("{star}: the slot's star is not pinned"),
            )
        })?;
        let elapsed_myr = clock::elapsed_myr(&u.chronicle);
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        cosmos::with_world(&seed, &root, home.as_deref(), None, |st, w, now_myr| {
            let now = now_myr + elapsed_myr;
            let from = from_myr.unwrap_or(pin.birth_gyr * 1000.0).max(0.0);
            let to = to_myr.unwrap_or(now);
            if !(from.is_finite() && to.is_finite() && from < to) {
                return Err(err("bad_request", "the window must run forwards"));
            }
            let ev = sse_cosmos::events::Events {
                env: st.env,
                halo: w.host,
                edits: &[],
                green: w.cp.green.clone(),
                stars: st.params.clone(),
                params: w.cp.events.clone(),
                seed,
            };
            let site = sse_cosmos::events::EventSite {
                address: star.clone(),
                path: sse_cosmos::events::SitePath::Orbit(pin.orbit.clone()),
            };
            let x = ev
                .exposure(&site, from, to)
                .map_err(|e| err("bad_request", e))?;
            let mut counts: BTreeMap<String, usize> = BTreeMap::new();
            for h in &x.hits {
                *counts.entry(adopt::json_name(&h.kind)).or_insert(0) += 1;
            }
            Ok(serde_json::json!({
                "system": sys.to_string(),
                "star": star.to_string(),
                "from_myr": from,
                "to_myr": to,
                "now_myr": now,
                "counts": counts,
                "harmful": x.hits.iter().filter(|h| h.harmful).count(),
                "showers": x.hits.iter().filter(|h| h.shower).count(),
                "hits": x.hits,
                "model": [
                    "G6's event layer on the slot star's own orbit: supernovae, kilonovae and gamma-ray bursts from every cell the path comes within reach of, per time bin, from the galaxy's rates there; nucleus episodes, mergers and starbursts of the galaxy; close passes and spiral-arm crossings (sse-cosmos events.rs)",
                ],
            }))
        })
    }

    /// `read_galaxy_events` (TF2): the nested event draw over a window and region
    /// of the home galaxy, each burst checked against the charted worlds.
    fn read_galaxy_events(
        &mut self,
        from_myr: f64,
        to_myr: f64,
        centre_pc: Option<[f64; 3]>,
        radius_pc: Option<f64>,
        limit: Option<u64>,
        kinds: Option<Vec<String>>,
    ) -> Result<serde_json::Value, Response> {
        use sse_cosmos::event_tree::Span4;
        use sse_cosmos::events::{Kind, SitePath, C_PC_MYR};
        if !(from_myr.is_finite() && to_myr.is_finite() && from_myr < to_myr && from_myr >= 0.0) {
            return Err(err(
                "bad_request",
                "the window must run forwards from the origin",
            ));
        }
        let limit = limit.unwrap_or(20_000).min(200_000);
        const KINDS: [&str; 4] = ["core_collapse", "type_ia", "kilonova", "gamma_ray_burst"];
        let kinds = kinds.unwrap_or_else(|| KINDS.iter().map(|k| k.to_string()).collect());
        if let Some(k) = kinds.iter().find(|k| !KINDS.contains(&k.as_str())) {
            return Err(err(
                "bad_request",
                format!("unknown event kind {k}; kinds are {KINDS:?}"),
            ));
        }
        let want = |k: &str| kinds.iter().any(|x| x == k);
        let supernovae = want("core_collapse") || want("type_ia") || want("kilonova");
        // A neutron-star merger is named by what is seen: a kilonova.
        let name = |k: &Kind| match k {
            Kind::NeutronStarMerger => "kilonova".to_string(),
            k => adopt::json_name(k),
        };
        let u = self.universe()?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        // Charted worlds: every star the campaign holds whole (slot stars and
        // promoted stars), named by the system that holds it where there is one.
        let mut charted = vec![];
        for (addr, facts) in &state.facts {
            if !matches!(facts.get(cosmos::STAR_DESCRIPTION), Some(Value::Text(_))) {
                continue;
            }
            if let Some(pin) = slot::pinned(&state, addr) {
                let system = match facts.get(slot::SLOT_OF) {
                    Some(Value::Text(s)) => s.clone(),
                    _ => addr.to_string(),
                };
                charted.push((system, addr.to_string(), pin.orbit.clone()));
            }
        }
        let elapsed_myr = clock::elapsed_myr(&u.chronicle);
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        cosmos::with_world(&seed, &root, home.as_deref(), None, |st, w, now_myr| {
            // The space weights depend on the galaxy and the settings alone.
            let key = serde_json::to_string(&(
                format!("{seed:?}"),
                root.to_string(),
                &home,
                &w.cp.events,
                &w.cp.envelope,
            ))
            .unwrap_or_default();
            let ev = sse_cosmos::events::Events {
                env: st.env,
                halo: w.host,
                edits: &[],
                green: w.cp.green.clone(),
                stars: st.params.clone(),
                params: w.cp.events.clone(),
                seed,
            };
            let p = &ev.params;
            let mid = 0.5 * (from_myr + to_myr);
            let (blo, bhi) = ev.tree_box();
            let (lo, hi, sphere) = match (centre_pc, radius_pc) {
                (Some(c), Some(r)) if r > 0.0 && r.is_finite() => {
                    let g = ev.to_grid(c, mid);
                    (
                        [g[0] - r, g[1] - r, g[2] - r],
                        [g[0] + r, g[1] + r, g[2] + r],
                        Some((g, r)),
                    )
                }
                (None, None) => (blo, bhi, None),
                _ => {
                    return Err(err(
                        "bad_request",
                        "give both centre_pc and radius_pc (a positive radius), or neither",
                    ))
                }
            };
            let mut expected = ev.tree_expected(lo, hi, from_myr, to_myr);
            for (i, k) in ["core_collapse", "type_ia", "kilonova"].iter().enumerate() {
                if !want(k) {
                    expected[i] = 0.0;
                }
            }
            let total = expected[0] + expected[1] + expected[2];
            let per_myr = |x: f64| x / (to_myr - from_myr);
            let region = match sphere {
                Some((g, r)) => serde_json::json!({ "centre_grid_pc": g, "radius_pc": r }),
                None => serde_json::json!({ "box_grid_pc": [blo, bhi] }),
            };
            let mut out = serde_json::json!({
                "from_myr": from_myr,
                "to_myr": to_myr,
                "now_myr": now_myr + elapsed_myr,
                "region": region,
                "expected": {
                    "core_collapse": expected[0],
                    "type_ia": expected[1],
                    "kilonova": expected[2],
                },
                "rate_per_myr": {
                    "core_collapse": per_myr(expected[0]),
                    "type_ia": per_myr(expected[1]),
                    "kilonova": per_myr(expected[2]),
                },
                "kinds": kinds,
                "charted": charted.len(),
                "model": [
                    "TF2's nested draw (sse-cosmos event_tree.rs): one keyed count per 100 Myr of the disc's expected supernovae and kilonovae, split by time and by space in proportion to the rings' rates, the arm and the texture; the same events a system's site history reads",
                    "gamma-ray bursts from G6's 1 kpc columns, every burst drawn with a jet axis from its own key; one is a burst to a charted world only inside one of its two jets (TF1), otherwise it shows as the core-collapse supernova it is",
                ],
            });
            if total > limit as f64 {
                out["too_many"] = serde_json::json!(true);
                out["events"] = serde_json::json!([]);
                return Ok(out);
            }
            out["too_many"] = serde_json::json!(false);
            let ask = Span4 {
                lo: [lo[0], lo[1], lo[2], from_myr],
                hi: [hi[0], hi[1], hi[2], to_myr],
            };
            let inside = |x: [f64; 3]| match sphere {
                Some((g, r)) => {
                    let d = [x[0] - g[0], x[1] - g[1], x[2] - g[2]];
                    d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= r * r
                }
                None => true,
            };
            let mut found = vec![];
            if supernovae {
                cosmos::with_event_memo(&key, |memo| -> Result<(), Response> {
                    let r0 = sse_core::math::floor(from_myr / p.tree_root_myr) as i64;
                    let r1 = sse_core::math::ceil(to_myr / p.tree_root_myr) as i64;
                    for r in r0..r1 {
                        found.extend(
                            ev.tree_events_kept(r, &[ask], memo)
                                .map_err(|e| err("bad_request", e))?,
                        );
                    }
                    Ok(())
                })?;
            }
            // Bursts: every column the region covers, every bin the window touches.
            let c = p.grb_cell_pc;
            let g0 = sse_core::math::floor(from_myr / p.grb_bin_myr) as i64;
            let g1 = sse_core::math::floor(to_myr / p.grb_bin_myr) as i64;
            let cols = |k: usize| {
                sse_core::math::floor(lo[k] / c) as i64..=sse_core::math::floor(hi[k] / c) as i64
            };
            for bin in (g0..=g1).filter(|_| want("gamma_ray_burst")) {
                for i in cols(0) {
                    for j in cols(1) {
                        for b in ev
                            .column_events([i, j], bin)
                            .map_err(|e| err("bad_request", e))?
                        {
                            if ask.holds(b.grid_pc, b.t_myr) {
                                found.push(b);
                            }
                        }
                    }
                }
            }
            found.retain(|x| inside(x.grid_pc) && want(&name(&x.kind)));
            found.sort_by(|a, b| a.t_myr.total_cmp(&b.t_myr).then_with(|| a.id.cmp(&b.id)));
            let reach = ev.env.params.grb_kpc * 1000.0;
            let mut counts: BTreeMap<String, usize> = BTreeMap::new();
            let events: Vec<serde_json::Value> = found
                .iter()
                .map(|x| {
                    let mut toward = vec![];
                    if x.jet_axis.is_some() {
                        for (system, star, orbit) in &charted {
                            let s = ev.site_at(&SitePath::Orbit(orbit.clone()), x.t_myr);
                            if x.aimed_at(p, s) {
                                let v = [
                                    s[0] - x.grid_pc[0],
                                    s[1] - x.grid_pc[1],
                                    s[2] - x.grid_pc[2],
                                ];
                                let d =
                                    sse_core::math::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
                                toward.push(serde_json::json!({
                                    "system": system,
                                    "star": star,
                                    "distance_pc": d,
                                    "arrives_myr": x.t_myr + d / C_PC_MYR,
                                    "harmful": d <= reach,
                                }));
                            }
                        }
                    }
                    let shows_as = match x.kind {
                        Kind::GammaRayBurst if toward.is_empty() => "core_collapse".to_string(),
                        k => name(&k),
                    };
                    *counts.entry(shows_as.clone()).or_insert(0) += 1;
                    let mut e = serde_json::json!({
                        "kind": name(&x.kind),
                        "id": x.id,
                        "t_myr": x.t_myr,
                        "grid_pc": x.grid_pc,
                        "galactic_pc": ev.from_grid(x.grid_pc, x.t_myr),
                        "shows_as": shows_as,
                    });
                    if let Some(a) = x.jet_axis {
                        e["jet_axis"] = serde_json::json!(a);
                        e["toward"] = serde_json::json!(toward);
                    }
                    e
                })
                .collect();
            out["counts"] = serde_json::json!(counts);
            out["events"] = serde_json::json!(events);
            Ok(out)
        })
    }

    /// `promote_star` (Y7a): draw a fill star once and store it whole.
    fn promote_star(&mut self, address: &str) -> Result<Response, Response> {
        let lib = self.observe.names.clone();
        let u = self.universe()?;
        let a = in_universe(&u.root, address)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let hash = |c: &Chronicle| c.state_at(UniverseTime::seconds(i64::MAX)).hash().hex();
        if let Some(Value::Text(t)) = state
            .facts
            .get(&a)
            .and_then(|f| f.get(cosmos::STAR_DESCRIPTION))
        {
            let description: serde_json::Value =
                serde_json::from_str(t).map_err(|e| err("bad_record", format!("{e}")))?;
            return Ok(Response::StarPromoted {
                address: a.to_string(),
                already: true,
                event_id: None,
                description,
                state_hash: hash(&u.chronicle),
            });
        }
        let drawn = cosmos::with_stars(&u.seed, &u.root, u.home().as_deref(), None, |st, _| {
            let s = st
                .draw_one(&a)
                .map_err(|e| err("bad_address", e))?
                .ok_or_else(|| err("not_found", format!("no star system drawn at {a}")))?;
            Ok(st.promote(&s))
        })?;
        let text = serde_json::to_string(&drawn).expect("plain data");
        let mut f = BTreeMap::new();
        f.insert(cosmos::STAR_DESCRIPTION.to_string(), Value::Text(text));
        // Searchable copies; the description is what is read back.
        f.insert("star.mass_msun".to_string(), Value::Float(drawn.mass_msun));
        f.insert("star.birth_gyr".to_string(), Value::Float(drawn.birth_gyr));
        f.insert("star.feh".to_string(), Value::Float(drawn.feh));
        f.insert(
            "star.companions".to_string(),
            Value::Int(drawn.companions.len() as i128),
        );
        // NM2: looking promotes, and a promoted star's names are fixed with it.
        let mut after = state.clone();
        after.facts.insert(a.clone(), f.clone());
        if let Some(fixed) = names::fixes(&after, &lib, &u.seed, &u.root, &a).remove(&a) {
            f.extend(fixed);
        }
        let e = clock::timeless_set(
            &u.chronicle,
            &a,
            f,
            Evidence::Resolved,
            vec![],
            cosmos::STAR_PIN_KIND,
            Publisher::new("sse.base-cosmology", "stars", "1"),
        )
        .map_err(|e| err("bad_event", e))?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::StarPromoted {
            address: a.to_string(),
            already: false,
            event_id: Some(id.hex()),
            description: serde_json::to_value(&drawn).expect("plain data"),
            state_hash: hash(&u.chronicle),
        })
    }

    /// The `sift` op: the stack's sifters over the campaign, or over one
    /// audience's scene.
    /// `classify_preview`: label the campaign's bodies with a candidate
    /// stack's atlas, loading and writing nothing.
    /// `class_sample` (see the request). The sample's inputs are the class
    /// example's facts whose field starts with one of `SAMPLE_INPUTS`.
    fn class_sample(
        &mut self,
        packs: Vec<serde_json::Value>,
        classes: Vec<String>,
    ) -> Result<Response, Response> {
        const SAMPLE_INPUTS: [&str; 10] = [
            "body.kind",
            "body.mass",
            "body.radius",
            "body.rotation_period",
            "body.obliquity",
            "makeup.",
            "orbit.semi_major_axis",
            "orbit.eccentricity",
            "atmosphere.surface_pressure",
            "atmosphere.main",
        ];
        use sse_core::{math as m, sheet as sh};
        if classes.is_empty() || classes.len() > 128 {
            return Err(err("bad_request", "classes: 1 to 128 class ids"));
        }
        let mut ms = Vec::new();
        for (i, p) in packs.iter().enumerate() {
            ms.push(
                sse_pack::PackManifest::from_value(p)
                    .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
            );
        }
        let atlas = sse_sift::load(&ms)
            .map_err(|es| err("bad_stack", es.join("; ")))?
            .atlas;
        let root = self.universe()?.root.clone();
        let branch = match self.dispatch(Request::Branch {
            label: "class samples".into(),
        })? {
            Response::BranchOpened { branch } => branch,
            other => return Err(other),
        };
        let mut samples = vec![];
        let mut refused = vec![];
        for (n, id) in classes.iter().enumerate() {
            let Some(class) = atlas.classes.iter().find(|c| &c.id == id) else {
                refused.push(
                    serde_json::json!({"class": id, "why": "no class with this id in the atlas"}),
                );
                continue;
            };
            // A star class is drawn from the life line (describe_star with the
            // class's sample star), not placed as a world.
            if class.scheme == "star" {
                refused.push(serde_json::json!({"class": id, "why": "a star class: draw it with describe_star from its first example's star.sample_mass_msun, star.sample_age_yr and star.sample_feh"}));
                continue;
            }
            let best = class
                .examples
                .iter()
                .filter(|e| e.expect == sse_sift::classify::Expect::In)
                .map(|e| {
                    let s = sse_sift::Subject::new(e.values.clone());
                    let fit = atlas.fit(id, &s).map_or(0.0, |f| f.fit);
                    (fit, atlas.centrality(id, &s), e)
                })
                .fold(
                    None::<(f64, f64, &sse_sift::classify::Example)>,
                    |b, x| match b {
                        Some(b) if (b.0, b.1) >= (x.0, x.1) => Some(b),
                        _ => Some(x),
                    },
                );
            let Some((_, _, ex)) = best else {
                refused.push(serde_json::json!({"class": id, "why": "the class has no in example to sample"}));
                continue;
            };
            // The branch and class in the address: a surface cache keyed by
            // address never hands one call's world to another (renderer
            // thread, 25 Nov).
            let key = sse_core::ContentHash::of_bytes(format!("{branch}/{id}").as_bytes()).hex();
            let system = format!("{root}/sys:class-sample-{n}-{}", &key[..8]);
            let star = format!("{system}/star:0");
            let body = format!("{system}/body:0");
            let mut edits: Vec<(String, String, serde_json::Value)> = vec![
                (star.clone(), "name".into(), serde_json::json!("Sample sun")),
                (star.clone(), "body.kind".into(), serde_json::json!("star")),
                (
                    star.clone(),
                    "body.mass".into(),
                    serde_json::json!(sh::M_SUN),
                ),
                (
                    star.clone(),
                    "body.radius".into(),
                    serde_json::json!(sh::R_SUN),
                ),
                (
                    star.clone(),
                    "star.luminosity".into(),
                    serde_json::json!(sh::L_SUN),
                ),
                (
                    star.clone(),
                    "star.effective_temperature".into(),
                    serde_json::json!(sh::T_SUN),
                ),
                (
                    body.clone(),
                    "name".into(),
                    serde_json::json!(format!("{} sample", ex.name)),
                ),
            ];
            let num_of = |k: &str| match ex.values.get(k) {
                Some(Value::Float(x)) => Some(*x),
                Some(Value::Int(x)) => Some(*x as f64),
                _ => None,
            };
            // The system's age: the example's, else the Sun's.
            let age_s = num_of("system.age")
                .filter(|a| *a > 0.0)
                .unwrap_or(4.6e9 * sh::YR_JULIAN);
            edits.push((
                system.clone(),
                "system.age".into(),
                serde_json::json!(age_s),
            ));
            edits.push((body.clone(), "orbit.host".into(), serde_json::json!(star)));
            // An example with no orbit sits where the star warms a fast
            // rotating black body to the example's equilibrium temperature,
            // L = 16 pi sigma a^2 T^4, else at 1 AU.
            if num_of("orbit.semi_major_axis").is_none() {
                let a_m = num_of("planet.equilibrium_temperature")
                    .filter(|t| *t > 0.0)
                    .map_or(sh::AU, |t| {
                        m::sqrt(sh::L_SUN / (16.0 * m::PI * sh::SIGMA_SB * t * t * t * t))
                    });
                edits.push((
                    body.clone(),
                    "orbit.semi_major_axis".into(),
                    serde_json::json!(a_m),
                ));
            }
            for (f, v) in &ex.values {
                if SAMPLE_INPUTS.iter().any(|p| f.starts_with(p)) {
                    let j =
                        serde_json::to_value(v).map_err(|e| err("bad_value", format!("{e}")))?;
                    edits.push((body.clone(), f.clone(), j));
                }
            }
            for (address, field, value) in edits {
                self.dispatch(Request::BranchSet {
                    branch: branch.clone(),
                    edit: crate::protocol::AuthoredEdit {
                        address,
                        field,
                        value,
                        occurred_at_s: 0,
                        impossible: false,
                    },
                })?;
            }
            let (facts, surfaces) =
                match self.resolved_system_op(system.clone(), None, None, Some(branch.clone()))? {
                    Response::SystemResolved {
                        facts, surfaces, ..
                    } => (facts, surfaces),
                    other => return Err(other),
                };
            let surface = surfaces.iter().any(|s| s["address"] == body.as_str());
            let f = &facts[&body];
            let mut resolved = BTreeMap::new();
            for (k, v) in f.as_object().into_iter().flatten() {
                if let Ok(v) = json_to_value(v) {
                    resolved.insert(k.clone(), v);
                }
            }
            let on_world = atlas.fit(id, &sse_sift::Subject::new(resolved));
            let fit = on_world.as_ref().map_or(0.0, |f| f.fit);
            // What holds the sample's fit down: the axis, and whether the
            // campaign has no value for it yet (a fact not published on
            // the world) or one outside the class's bands.
            let limiting = on_world
                .and_then(|f| f.limiting)
                .filter(|l| l.fit < 1.0)
                .map(|l| {
                    serde_json::json!({
                        "axis": l.axis,
                        "why": if l.value.is_none() { "not published on the world yet" } else { "outside the class's bands" },
                    })
                });
            let example_fit = atlas
                .fit(id, &sse_sift::Subject::new(ex.values.clone()))
                .map_or(0.0, |f| f.fit);
            let num = |k: &str| f[k].as_f64();
            let rings = ex
                .values
                .get("rings")
                .is_some_and(|v| *v == Value::Bool(true))
                || ex
                    .values
                    .get("has_ring_child")
                    .and_then(|v| match v {
                        Value::Float(x) => Some(*x),
                        Value::Int(x) => Some(*x as f64),
                        _ => None,
                    })
                    .is_some_and(|x| x > 0.0);
            samples.push(serde_json::json!({
                "class": id,
                "scheme": class.scheme,
                "example": ex.name,
                "system": system,
                "body": body,
                "radius_m": num("body.radius"),
                "tilt_rad": num("body.obliquity"),
                "day_s": num("body.rotation_period"),
                "rings": rings,
                "fit": fit,
                "example_fit": example_fit,
                "limiting": limiting,
                "surface": surface,
            }));
        }
        Ok(Response::ClassSampled {
            branch,
            atlas_hash: atlas.content_hash().hex(),
            samples,
            refused,
        })
    }

    fn classify_preview(
        &mut self,
        packs: Vec<serde_json::Value>,
        scheme: String,
        scope: Option<String>,
        at_s: Option<i64>,
    ) -> Result<Response, Response> {
        let mut ms = Vec::new();
        for (i, p) in packs.iter().enumerate() {
            ms.push(
                sse_pack::PackManifest::from_value(p)
                    .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
            );
        }
        let atlas = sse_sift::load(&ms)
            .map_err(|es| err("bad_stack", es.join("; ")))?
            .atlas;
        if !atlas.schemes.contains_key(&scheme) && !atlas.classes.iter().any(|c| c.scheme == scheme)
        {
            return Err(err(
                "unknown_scheme",
                format!("no pack in the candidate stack provides scheme {scheme}"),
            ));
        }
        let u = self.universe()?;
        let scope = match scope {
            Some(a) => in_universe(&u.root, &a)?,
            None => u.root.clone(),
        };
        let now = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let mut state = u.chronicle.state_at(now);
        for (a, f) in u.record.state_at(now).facts {
            state.facts.entry(a).or_default().extend(f);
        }
        let mut bodies = vec![];
        let mut unclassified = 0;
        for (a, f) in &state.facts {
            if !scope.contains(a) || !(f.contains_key("body.kind") || f.contains_key("body.mass")) {
                continue;
            }
            let subject = sse_sift::Subject {
                address: Some(a.clone()),
                facts: f.clone(),
                parent: a
                    .parent()
                    .and_then(|p| state.facts.get(&p).cloned())
                    .unwrap_or_default(),
                now_s: now.s,
                ..Default::default()
            };
            let l = atlas.label(&scheme, &subject, None);
            if l.base.is_none() {
                unclassified += 1;
            }
            bodies.push(serde_json::json!({
                "address": a.to_string(),
                "base": l.base,
                "fit": l.fit,
                "modifiers": l.modifiers,
            }));
        }
        let failing_examples = atlas
            .check_examples()
            .into_iter()
            .filter(|m| {
                atlas
                    .classes
                    .iter()
                    .any(|c| c.scheme == scheme && m.starts_with(&format!("{}: ", c.id)))
            })
            .collect();
        Ok(Response::ClassifyPreviewed {
            scheme,
            atlas_hash: atlas.content_hash().hex(),
            at_s,
            bodies,
            unclassified,
            failing_examples,
        })
    }

    fn sift(
        &mut self,
        ids: Option<Vec<serde_json::Value>>,
        audience: Option<String>,
        scope: Option<String>,
        at_s: i64,
    ) -> Result<Response, Response> {
        use sse_sift::TagState;
        // Names pick stack sifters (none named: all of them); objects are inline.
        let mut named = Vec::new();
        let mut inline = Vec::new();
        for v in ids.unwrap_or_default() {
            match v {
                serde_json::Value::String(id) => {
                    let s = self
                        .observe
                        .sifters
                        .iter()
                        .find(|s| s.id == id)
                        .ok_or_else(|| {
                            err(
                                "unknown_sifter",
                                format!("no pack in the stack provides sifter {id}"),
                            )
                        })?;
                    named.push(s.clone());
                }
                v => inline.push(
                    serde_json::from_value::<sse_sift::Sifter>(v)
                        .map_err(|e| err("bad_sifter", format!("sifter: {e}")))?,
                ),
            }
        }
        let sifters: Vec<sse_sift::Sifter> = if named.is_empty() {
            self.observe.sifters.iter().cloned().chain(inline).collect()
        } else {
            named.into_iter().chain(inline).collect()
        };
        let root = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?
            .root
            .clone();
        let scope = match scope {
            None => root.clone(),
            Some(s) => in_universe(&root, &s)?,
        };
        let now = UniverseTime::seconds(at_s);
        let tag_state = |tag: &str, rule: &str| TagState {
            tag: tag.to_string(),
            rule: rule.to_string(),
            evidence: Vec::new(),
        };
        let gm = audience
            .as_deref()
            .is_none_or(|a| a == sse_observe::scene::GM);
        let mut skipped = Vec::new();
        let sifters_run: Vec<String> = sifters.iter().map(|s| s.id.clone()).collect();
        let hits = if gm {
            let u = self.universe.as_ref().expect("checked");
            let mut state = u.chronicle.state_at(now);
            for (a, f) in u.record.state_at(now).facts {
                state.facts.entry(a).or_default().extend(f);
            }
            // Tags as the scene sees them: rule tags (with their evidence) plus
            // the GM's `tag.*` facts, with the fact itself as evidence.
            let mut tags: BTreeMap<Address, BTreeMap<String, TagState>> = BTreeMap::new();
            for (a, f) in &state.facts {
                let subject = sse_sift::Subject {
                    address: Some(a.clone()),
                    facts: f.clone(),
                    parent: a
                        .parent()
                        .and_then(|p| state.facts.get(&p).cloned())
                        .unwrap_or_default(),
                    now_s: at_s,
                    ..Default::default()
                };
                // TG3: the GM's `tag.x = true` forces a tag on (with the
                // authored mark), `false` holds a rule's tag off.
                let t = self.observe.rules.apply_authored(
                    &subject,
                    &BTreeMap::new(),
                    &sse_sift::authored_tags(f),
                    Some(&u.seed),
                );
                if !t.is_empty() {
                    tags.insert(a.clone(), t);
                }
            }
            let clouds = BTreeMap::new();
            let w = sse_sift::World {
                state: &state,
                chronicle: Some(&u.chronicle),
                tags: &tags,
                clouds: &clouds,
                now,
            };
            sse_sift::sift(&sifters, &w, &scope)
        } else {
            let audience = audience.clone().expect("not the GM");
            let scene =
                match self.scene_op(audience.clone(), scope.to_string(), None, at_s, None)? {
                    Response::Scene { scene, .. } => scene,
                    other => return Err(other),
                };
            let scene: sse_observe::scene::Scene =
                serde_json::from_value(scene).expect("scenes round-trip");
            let mut state = sse_chronicle::State::default();
            let mut tags: BTreeMap<Address, BTreeMap<String, TagState>> = BTreeMap::new();
            for sub in &scene.subjects {
                let f = state.facts.entry(sub.address.clone()).or_default();
                for x in &sub.facts {
                    if let (Some(v), None) = (&x.value, &x.placeholder) {
                        f.insert(x.field.clone(), v.clone());
                    }
                }
                for t in &sub.tags {
                    tags.entry(sub.address.clone())
                        .or_default()
                        .insert(t.clone(), tag_state(t, "shown"));
                }
            }
            let run: Vec<sse_sift::Sifter> = sifters
                .into_iter()
                .filter(|s| {
                    let facts = matches!(s.pattern, sse_sift::Pattern::Facts { .. });
                    if !facts {
                        skipped.push(s.id.clone());
                    }
                    facts
                })
                .collect();
            let clouds = BTreeMap::new();
            let w = sse_sift::World {
                state: &state,
                chronicle: None,
                tags: &tags,
                clouds: &clouds,
                now,
            };
            sse_sift::sift(&run, &w, &scope)
        };
        Ok(Response::Sifted {
            scope: scope.to_string(),
            sifters: sifters_run
                .into_iter()
                .filter(|id| !skipped.contains(id))
                .collect(),
            hits: serde_json::to_value(hits).expect("hits are plain data"),
            audience: if gm { None } else { audience },
            skipped,
        })
    }

    fn universe(&mut self) -> Result<&mut Universe, Response> {
        self.universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))
    }

    fn edit_event(
        u: &Universe,
        edit: &AuthoredEdit,
        stamp: sse_chronicle::SessionStamp,
    ) -> Result<Event, Response> {
        let a: Address = edit
            .address
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        if !u.root.contains(&a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        let v = json_to_value(&edit.value).map_err(|e| err("bad_value", e))?;
        let mut f = BTreeMap::new();
        f.insert(edit.field.clone(), v);
        let mut set = BTreeMap::new();
        set.insert(a.clone(), f);
        let t = UniverseTime::seconds(edit.occurred_at_s);
        Event::new(EventBody {
            kind: kinds::AUTHORED_SET.into(),
            subject: vec![a],
            occurred_at: t,
            activated_at: t,
            recognised_at: stamp,
            causes: vec![],
            payload: Payload {
                set,
                ..Default::default()
            },
            evidence: if edit.impossible {
                Evidence::AuthoredImpossible
            } else {
                Evidence::Authored
            },
            publisher: Publisher::new("gm", "edit", "1"),
        })
        .map_err(|e| err("bad_event", format!("{e}")))
    }

    /// `set_authored_batch`: every edit in one `authored.set` event. Tag
    /// edits keep TG1's rules (exclusive groups hold, a new name joins the
    /// campaign's tags), checked against the facts at that time plus the
    /// batch's own earlier tags on the same address.
    fn set_authored_batch(
        &mut self,
        edits: &[crate::protocol::BatchEdit],
        occurred_at_s: i64,
        evidence: Option<&str>,
        source: Option<String>,
    ) -> Result<Response, Response> {
        if edits.is_empty() {
            return Err(err("empty_batch", "a batch needs at least one edit"));
        }
        let impossible = edits.iter().any(|e| e.impossible == Some(true));
        if impossible && edits.iter().any(|e| e.impossible != Some(true)) {
            return Err(err(
                "mixed_batch",
                "a batch is either all impossible edits or none: send the impossible ones as their own batch",
            ));
        }
        let catalogued = match evidence.unwrap_or("authored") {
            "authored" => false,
            "catalogued" => true,
            other => {
                return Err(err(
                    "bad_evidence",
                    format!("a batch's evidence is authored or catalogued, not {other:?}"),
                ))
            }
        };
        if catalogued && impossible {
            return Err(err(
                "mixed_batch",
                "a catalogued batch holds facts from a catalogue, so none can be impossible",
            ));
        }
        if source.as_deref().is_some_and(|s| s.trim().is_empty()) {
            return Err(err(
                "bad_source",
                "a source, when given, names the catalogue",
            ));
        }
        let stack_tags = self.observe.tags.clone();
        let u = self.universe()?;
        let set_now = campaign_tags(u, &stack_tags)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(occurred_at_s));
        let mut set: BTreeMap<Address, BTreeMap<String, Value>> = BTreeMap::new();
        let mut declare: Vec<String> = vec![];
        for e in edits {
            let a = in_universe(&u.root, &e.address)?;
            let v = json_to_value(&e.value)
                .map_err(|m| err("bad_value", format!("{a} {}: {m}", e.field)))?;
            if let (Some(tag), Value::Bool(true)) = (e.field.strip_prefix("tag."), &v) {
                let have: Vec<String> = state
                    .facts
                    .get(&a)
                    .into_iter()
                    .flatten()
                    .chain(set.get(&a).into_iter().flatten())
                    .filter(|(_, v)| **v == Value::Bool(true))
                    .filter_map(|(f, _)| f.strip_prefix("tag.").map(str::to_string))
                    .collect();
                if let Some(m) = set_now.exclusive_clash(tag, &have) {
                    return Err(err("exclusive_tag", format!("{a}: {m}")));
                }
                if !set_now.declared(tag) && !declare.iter().any(|d| d == tag) {
                    declare.push(tag.to_string());
                }
            }
            set.entry(a).or_default().insert(e.field.clone(), v);
        }
        let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        hosts_ok(&latest.facts, &set).map_err(|m| err("bad_host", m))?;
        let t = UniverseTime::seconds(occurred_at_s);
        let subject: Vec<Address> = set.keys().cloned().collect();
        let ev = Event::new(EventBody {
            kind: kinds::AUTHORED_SET.into(),
            subject: subject.clone(),
            occurred_at: t,
            activated_at: t,
            recognised_at: u.chronicle.next_stamp(),
            causes: vec![],
            payload: Payload {
                set,
                data: source
                    .map(|t| Value::Map(BTreeMap::from([("source".to_string(), Value::Text(t))]))),
                ..Default::default()
            },
            evidence: if impossible {
                Evidence::AuthoredImpossible
            } else if catalogued {
                Evidence::Catalogued
            } else {
                Evidence::Authored
            },
            publisher: Publisher::new("gm", "edit", "1"),
        })
        .map_err(|e| err("bad_event", format!("{e}")))?;
        let id = u
            .chronicle
            .append(ev)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        for t in &declare {
            declare_campaign_tag(u, t)?;
        }
        Ok(Response::Authored {
            event_id: id.hex(),
            affected: subject.iter().map(|a| a.to_string()).collect(),
            state_hash: latest_hash(&u.chronicle),
            declared_tag: (!declare.is_empty()).then(|| declare.join(", ")),
        })
    }

    /// `withdraw` and `restore`: the authored `withdrawn` mark on one
    /// address (paste support, `withdraw.rs`).
    fn set_withdrawn(&mut self, address: &str, at_s: i64, on: bool) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, address)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
        if !state.facts.keys().any(|x| a.contains(x)) {
            return Err(err(
                "unknown_address",
                format!("{a} has no facts at that time: nothing to withdraw or restore"),
            ));
        }
        let edit = AuthoredEdit {
            address: a.to_string(),
            field: withdraw::WITHDRAWN.into(),
            value: serde_json::Value::Bool(on),
            occurred_at_s: at_s,
            impossible: false,
        };
        let e = Self::edit_event(u, &edit, u.chronicle.next_stamp())?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::Authored {
            event_id: id.hex(),
            affected: vec![a.to_string()],
            state_hash: latest_hash(&u.chronicle),
            declared_tag: None,
        })
    }

    /// `withdraw` with `leave` or `hand`: what went round the body goes
    /// round its host (or `to`) from `at_s`, in the same event as the
    /// withdrawal.
    fn withdraw_rehoming(
        &mut self,
        address: &str,
        at_s: i64,
        hand: bool,
        to: Option<&str>,
        keep: orbits::Keep,
        by_default: bool,
    ) -> Result<Response, Response> {
        // Alex 24 Nov 2026: removing a body leaves what went round it round
        // its host, moving as it was; "remove them too" is `take`. With no
        // choice named, a subject that goes round nothing, or that nothing
        // goes round, is simply withdrawn.
        if by_default && to.is_some() {
            return Err(err("bad_request", "to needs others: hand"));
        }
        let u = self.universe()?;
        let a = in_universe(&u.root, address)?;
        let mut st = u.chronicle.state_at(UniverseTime::seconds(at_s));
        withdraw::drop_withdrawn(&mut st.facts);
        if by_default && !st.facts.contains_key(&a) {
            return self.set_withdrawn(address, at_s, true);
        }
        let row = st.facts.get(&a).ok_or_else(|| {
            err(
                "unknown_address",
                format!("{a} has no facts at that time: nothing to withdraw"),
            )
        })?;
        let host_of = |r: &BTreeMap<String, Value>| match r.get("orbit.host") {
            Some(Value::Text(t)) => t.parse::<Address>().ok(),
            _ => None,
        };
        let new_host = match (hand, to) {
            (true, Some(t)) => in_universe(&u.root, t)?,
            (true, None) => return Err(err("bad_request", "hand needs to: the body that takes them")),
            (false, _) if by_default && host_of(row).is_none() => {
                return self.set_withdrawn(address, at_s, true);
            }
            (false, _) => host_of(row).ok_or_else(|| {
                err(
                    "rehost_refused",
                    format!("{a} goes round nothing, so what goes round it has nowhere to be left: take them, or hand them to a body"),
                )
            })?,
        };
        let system = {
            let mut x = Some(a.clone());
            let mut found = None;
            while let Some(y) = x {
                if y.last().kind() == "sys" {
                    found = Some(y.clone());
                    break;
                }
                x = y.parent();
            }
            found.ok_or_else(|| err("bad_address", format!("{a} is not in a system")))?
        };
        let facts: BTreeMap<Address, BTreeMap<String, Value>> = st
            .facts
            .iter()
            .filter(|(x, _)| system.contains(x))
            .map(|(x, r)| (x.clone(), r.clone()))
            .collect();
        let kids: Vec<Address> = facts
            .iter()
            .filter(|(x, r)| {
                *x != &a
                    && match host_of(r) {
                        Some(h) => h == a,
                        None => {
                            x.parent().as_ref() == Some(&a)
                                && r.contains_key("orbit.semi_major_axis")
                        }
                    }
            })
            .map(|(x, _)| x.clone())
            .collect();
        if by_default && kids.is_empty() {
            return self.set_withdrawn(address, at_s, true);
        }
        let mut set: BTreeMap<Address, BTreeMap<String, Value>> = BTreeMap::new();
        for k in &kids {
            let r = orbits::rehost(&facts, &system, k, &new_host, at_s, Some(&u.seed), keep)
                .map_err(|m| err("rehost_refused", format!("{k}: {m}")))?;
            set.insert(k.clone(), r);
        }
        set.entry(a.clone())
            .or_default()
            .insert(withdraw::WITHDRAWN.into(), Value::Bool(true));
        let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        hosts_ok(&latest.facts, &set).map_err(|m| err("bad_host", m))?;
        let t = UniverseTime::seconds(at_s);
        let subject: Vec<Address> = set.keys().cloned().collect();
        let ev = Event::new(EventBody {
            kind: kinds::AUTHORED_SET.into(),
            subject: subject.clone(),
            occurred_at: t,
            activated_at: t,
            recognised_at: u.chronicle.next_stamp(),
            causes: vec![],
            payload: Payload {
                set,
                ..Default::default()
            },
            evidence: Evidence::Authored,
            publisher: Publisher::new("gm", "withdraw", "1"),
        })
        .map_err(|e| err("bad_event", format!("{e}")))?;
        let id = u
            .chronicle
            .append(ev)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::Authored {
            event_id: id.hex(),
            affected: subject.iter().map(|x| x.to_string()).collect(),
            state_hash: latest_hash(&u.chronicle),
            declared_tag: None,
        })
    }

    fn flow_inputs(
        &self,
        flow: &Flow,
        inputs: &BTreeMap<String, InputSpec>,
        units: &sse_core::Units,
    ) -> Result<BTreeMap<String, InputValue>, Response> {
        let mut out = BTreeMap::new();
        let kinds = &self.stack.as_ref().unwrap().0.kinds;
        for fi in &flow.doc.inputs {
            let spec = inputs
                .get(&fi.name)
                .ok_or_else(|| err("missing_input", format!("input {} is required", fi.name)))?;
            let dim = kinds[&fi.kind].dim;
            let q = match &spec.unit {
                Some(u) => units
                    .q(spec.value, u)
                    .map_err(|e| err("bad_unit", e.to_string()))?,
                None => Quantity::si(spec.value, dim),
            };
            q.expect(dim, &fi.name)
                .map_err(|e| err("dimension", e.to_string()))?;
            let source = source_label(&spec.source).map_err(|e| err("bad_source", e))?;
            out.insert(fi.name.clone(), InputValue { q, source });
        }
        Ok(out)
    }

    /// `scene`, outside `dispatch`, for ops that read a scene as part of
    /// their own work (see `resolved_system_op`).
    pub(crate) fn scene_op(
        &mut self,
        audience: String,
        scope: String,
        data_view: Option<String>,
        at_s: i64,
        observe: Option<serde_json::Value>,
    ) -> Result<Response, Response> {
        let scope: Address = scope
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let draft = match observe {
            None => None,
            Some(v) => Some(
                sse_observe::ObserveSetup::from_stack(&[("draft".into(), v)])
                    .map_err(|e| err("bad_observe", e))?
                    .ok_or_else(|| err("bad_observe", "the draft setup is empty"))?,
            ),
        };
        let setup = draft
            .as_ref()
            .or(self.observe.setup.as_ref())
            .ok_or_else(|| {
                err(
                    "no_data_views",
                    "the pack stack defines no data views (provides.other.observe)",
                )
            })?;
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let mut state = u.chronicle.state_at(UniverseTime::seconds(at_s));
        // Paste support: withdrawn subjects are not in the scene.
        withdraw::drop_withdrawn(&mut state.facts);
        // NM2: each subject's shown names, disclosed as `name.<layer>`.
        names::inject(&mut state, &self.observe.names, &u.seed, &u.root);
        // Authored tags out of the facts; rule tags from the stack.
        // TG3: authored true forces a tag, authored false holds a
        // rule's tag off; both come out of the facts.
        let mut tags: BTreeMap<Address, std::collections::BTreeSet<String>> = BTreeMap::new();
        let mut authored: BTreeMap<Address, BTreeMap<String, bool>> = BTreeMap::new();
        for (a, f) in state.facts.iter_mut() {
            let mine = sse_sift::authored_tags(f);
            f.retain(|k, _| !k.starts_with(TAG_FIELD));
            if !mine.is_empty() {
                authored.insert(a.clone(), mine);
            }
        }
        let none = BTreeMap::new();
        for (a, f) in &state.facts {
            let subject = sse_sift::Subject {
                address: Some(a.clone()),
                facts: f.clone(),
                parent: a
                    .parent()
                    .and_then(|p| state.facts.get(&p).cloned())
                    .unwrap_or_default(),
                now_s: at_s,
                ..Default::default()
            };
            for t in self
                .observe
                .rules
                .apply_authored(
                    &subject,
                    &BTreeMap::new(),
                    authored.get(a).unwrap_or(&none),
                    Some(&u.seed),
                )
                .into_keys()
            {
                tags.entry(a.clone()).or_default().insert(t);
            }
        }
        state.facts.retain(|_, f| !f.is_empty());
        let fictional = self
            .stack
            .as_ref()
            .map(|(s, _)| s.fictional_kinds.iter().cloned().collect())
            .unwrap_or_default();
        let views = setup.views_by_id();
        let disclosure = with_record(&setup.disclosure, &self.observe.record);
        let notes = sse_record::notes_at(u.record.events(), UniverseTime::seconds(at_s));
        // Kept values and actors live in the record; the GM machine
        // folds them in here and filters them like any fact.
        for (a, f) in u.record.state_at(UniverseTime::seconds(at_s)).facts {
            state.facts.entry(a).or_default().extend(f);
        }
        let inp = sse_observe::SceneInput {
            state: &state,
            chronicle: Some(&u.chronicle),
            tags: &tags,
            fictional: &fictional,
            disclosure: &disclosure,
            views: &views,
            campaign: &setup.campaign,
            notes: &notes,
        };
        let scene = sse_observe::build_scene_through(&inp, &audience, &scope, data_view.as_deref())
            .map_err(|e| err("bad_data_view", e))?;
        Ok(Response::Scene {
            scene_hash: scene.hash().hex(),
            scene: serde_json::to_value(&scene).expect("scenes are plain data"),
        })
    }

    /// `resolved_system`, outside `dispatch`: ops that resolve a system as
    /// part of their own work (class samples, sweeps) call this, so a debug
    /// build does not stack two of `dispatch`'s large frames under a resolve.
    pub(crate) fn resolved_system_op(
        &mut self,
        system: String,
        at_s: Option<i64>,
        tiles: Option<Vec<protocol::TileRequest>>,
        branch: Option<String>,
    ) -> Result<Response, Response> {
        self.resolved_system_tiles(system, at_s, tiles, branch, adopt::TileAsk::default())
    }

    /// `resolved_system_op`, or with `tiles_only` the tiles alone (PQ0).
    fn resolved_system_tiles(
        &mut self,
        system: String,
        at_s: Option<i64>,
        tiles: Option<Vec<protocol::TileRequest>>,
        branch: Option<String>,
        ask: adopt::TileAsk,
    ) -> Result<Response, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let u = self.universe()?;
        if !u.root.contains(&a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        if !u.runs.contains_key(&system) {
            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                let (_, run, _) = systems::form(req.into())?;
                u.runs.insert(system.clone(), run);
            }
        }
        let what_if = match &branch {
            Some(b) => {
                let id = u
                    .branches
                    .get(b)
                    .ok_or_else(|| err("unknown_branch", b.clone()))?;
                Some(
                    u.chronicle
                        .branch_as_main(id)
                        .map_err(|e| err("chronicle", format!("{e}")))?,
                )
            }
            None => None,
        };
        let r = adopt::resolved_system(
            what_if.as_ref().unwrap_or(&u.chronicle),
            &u.seed,
            &a,
            at_s,
            tiles.as_deref().unwrap_or(&[]),
            ask,
            u.runs.get(&system),
        )?;
        Ok(Response::SystemResolved {
            system,
            source: r.source,
            at_s: r.at_s,
            facts: r.facts,
            evidence: r.evidence,
            spec: r.spec,
            birth_s: r.birth_s,
            surfaces: r.surfaces,
            tiles: r.tiles,
            refused: r.refused,
            clouds: r.clouds,
            dust: r.dust,
            frame: frame::drawn(&u.seed, &a)?.json(),
        })
    }

    fn dispatch(&mut self, req: Request) -> Result<Response, Response> {
        Ok(match req {
            Request::Hello => Response::Hello {
                kernel_version: KERNEL_VERSION.into(),
                protocol: PROTOCOL.into(),
                harness_version: sse_core::harness::HARNESS_VERSION.into(),
                draw_algorithm: sse_core::draw::DRAW_ALGORITHM.into(),
                ops: ops(),
                tiers: tiers(),
            },
            Request::LoadStack { packs } => {
                // The reference Solar System is read under the stack in force.
                self.reference = None;
                let mut ms = Vec::new();
                for (i, p) in packs.iter().enumerate() {
                    ms.push(
                        sse_pack::PackManifest::from_value(p)
                            .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
                    );
                }
                match sse_pack::resolve(&ms, KERNEL_VERSION) {
                    Err(issues) => Response::StackRejected {
                        report: sse_pack::report(&issues),
                        issues: issues.iter().map(|i| i.to_string()).collect(),
                    },
                    Ok(stack) => {
                        // The sheet first (MP17a): its units join the
                        // stack's before flows compile, and its Look up
                        // blocks read it while flows are checked.
                        let mut stack = stack;
                        let observe = match load_observe(&ms) {
                            Ok(o) => o,
                            Err(problems) => {
                                let issues: Vec<sse_pack::StackIssue> = problems
                                    .iter()
                                    .map(|m| sse_pack::StackIssue {
                                        pack: "observe".into(),
                                        message: m.clone(),
                                    })
                                    .collect();
                                return Ok(Response::StackRejected {
                                    report: sse_pack::report(&issues),
                                    issues: problems,
                                });
                            }
                        };
                        // MP1c (design 7A.6): the sheet's units join the
                        // session's; a pack unit of the same id must agree.
                        let standard = sse_core::Units::standard();
                        let mut clashes = vec![];
                        for u in observe.reference.units() {
                            if let Ok(have) = stack.units.get(&u.id) {
                                let built_in = standard.get(&u.id).is_ok();
                                if !built_in && (have.scale != u.scale || have.dim != u.dim) {
                                    clashes.push(format!(
                                        "unit {} on the master data sheet disagrees with the pack unit of that id",
                                        u.id
                                    ));
                                    continue;
                                }
                            }
                            stack.units.insert(u);
                        }
                        if !clashes.is_empty() {
                            let issues: Vec<sse_pack::StackIssue> = clashes
                                .iter()
                                .map(|m| sse_pack::StackIssue {
                                    pack: "reference".into(),
                                    message: m.clone(),
                                })
                                .collect();
                            return Ok(Response::StackRejected {
                                report: sse_pack::report(&issues),
                                issues: clashes,
                            });
                        }
                        // ER2: the block library in force, each block with
                        // the settings this stack's `provides.blocks` give it.
                        // Flows compile against it, so they follow an edit.
                        let blocks = match sse_physics::Blocks::from_packs(&ms) {
                            Ok(b) => std::sync::Arc::new(b),
                            Err(es) => {
                                let issues: Vec<sse_pack::StackIssue> = es
                                    .into_iter()
                                    .map(|(pack, message)| sse_pack::StackIssue { pack, message })
                                    .collect();
                                return Ok(Response::StackRejected {
                                    report: sse_pack::report(&issues),
                                    issues: issues.iter().map(|i| i.to_string()).collect(),
                                });
                            }
                        };
                        let atoms = kernel_atoms_in_force(&blocks);
                        let _sheet = sse_flow::sheet::Scope::new(sheet_of(&observe.reference));
                        let cx = Context {
                            atoms: &atoms,
                            kinds: &stack.kinds,
                            units: &stack.units,
                        };
                        let mut flows = BTreeMap::new();
                        // TG2: physics flows never read tags or kept values.
                        let mut problems: Vec<String> = tags::physics_wall(&stack);
                        // Boxes (J3): each one's own golden cases, then flows
                        // compiled with the stack's boxes inlined.
                        for (id, b) in &stack.boxes {
                            for m in sse_flow::boxes::run_box_tests(b, &cx, &stack.boxes) {
                                problems
                                    .push(format!("{} (box {id}): test {m}", stack.box_packs[id]));
                            }
                        }
                        for (id, af) in &stack.flows {
                            match Flow::compile_with(af.doc.clone(), &cx, &stack.boxes) {
                                Ok(f) => {
                                    flows.insert(id.clone(), f);
                                }
                                Err(es) => problems.extend(
                                    es.into_iter()
                                        .map(|e| format!("{} (flow {id}): {e}", af.pack)),
                                ),
                            }
                        }
                        // Each flow's own golden cases (H5.5) run here too, so an
                        // edited flow whose cases no longer hold is refused with
                        // the failing case named, not loaded to drift silently.
                        if problems.is_empty() {
                            for (id, f) in &flows {
                                for m in f.run_tests(&cx) {
                                    problems.push(format!(
                                        "{} (flow {id}): test {m}",
                                        stack.flows[id].pack
                                    ));
                                }
                            }
                        }
                        // ND6: each pack's reproduction checks, run here on
                        // the reader's machine; one outside its tolerance
                        // refuses the stack with the numbers side by side.
                        let mut reports = vec![];
                        if problems.is_empty() {
                            let (r, p) = trust::reports(&ms, &flows, &cx);
                            reports = r;
                            problems.extend(p);
                        }
                        if !problems.is_empty() {
                            let issues: Vec<sse_pack::StackIssue> = problems
                                .iter()
                                .map(|m| sse_pack::StackIssue {
                                    pack: "flow".into(),
                                    message: m.clone(),
                                })
                                .collect();
                            return Ok(Response::StackRejected {
                                report: sse_pack::report(&issues),
                                issues: problems,
                            });
                        }
                        // The physics in force from here on: the rest of the
                        // load (codes, adopting a universe) reads the new one.
                        let flows = std::sync::Arc::new(flows);
                        let physics = std::sync::Arc::new(sse_physics::Physics::build_with(
                            &ms,
                            Some(&stack),
                            observe.reference.clone(),
                            flows.clone(),
                            blocks,
                        ));
                        let _in_force = sse_physics::Scope::new(&physics);
                        let codes = match sse_codes::Codes::load(&ms) {
                            Ok(c) => c,
                            Err(problems) => {
                                let issues: Vec<sse_pack::StackIssue> = problems
                                    .iter()
                                    .map(|m| sse_pack::StackIssue {
                                        pack: "codes".into(),
                                        message: m.clone(),
                                    })
                                    .collect();
                                return Ok(Response::StackRejected {
                                    report: sse_pack::report(&issues),
                                    issues: problems,
                                });
                            }
                        };
                        let adopted = match self.universe.as_mut() {
                            Some(u) => u.adopt(&stack)?,
                            None => None,
                        };
                        let r = Response::StackLoaded {
                            stack_hash: stack.hash.hex(),
                            flows: flows.keys().cloned().collect(),
                            publishers: stack.publishers.len() as u32,
                            fictional_kinds: stack.fictional_kinds.iter().cloned().collect(),
                            adopted,
                        };
                        self.physics = physics;
                        self.atoms = atoms;
                        self.stack = Some((stack, flows));
                        self.reports = reports;
                        self.observe = observe;
                        self.codes = codes;
                        self.time = sse_time::epoch::TimeSettings::from_packs(&ms).ok();
                        self.water_zone = zones::from_packs(&ms);
                        r
                    }
                }
            }
            Request::OpenUniverse { id, seed } => {
                let root =
                    Address::universe(&id).map_err(|e| err("bad_address", format!("{e}")))?;
                let seed_text = seed.clone();
                let seed = Seed::from_text(&seed);
                let chronicle = Chronicle::new();
                let packs = self
                    .stack
                    .as_ref()
                    .map(|(s, _)| pack_refs(s))
                    .unwrap_or_default();
                let u = Universe {
                    root: root.clone(),
                    seed,
                    seed_text,
                    chronicle,
                    branches: BTreeMap::new(),
                    packs,
                    looks: BTreeMap::new(),
                    runs: BTreeMap::new(),
                    record: Chronicle::new(),
                    flights: Default::default(),
                };
                let manifest_id = u.manifest().id().hex();
                self.universe = Some(u);
                Response::UniverseOpened {
                    root: root.to_string(),
                    manifest_id,
                }
            }
            Request::SetAuthored { edit } => {
                let stack_tags = self.observe.tags.clone();
                let u = self.universe()?;
                let e = Self::edit_event(u, &edit, u.chronicle.next_stamp())?;
                // TG1: a tag set on: exclusive groups hold, and a name no pack
                // declares joins the campaign's own tags.
                let mut declare = None;
                if let (Some(tag), serde_json::Value::Bool(true)) =
                    (edit.field.strip_prefix("tag."), &edit.value)
                {
                    let set = campaign_tags(u, &stack_tags)?;
                    let a = in_universe(&u.root, &edit.address)?;
                    let state = u
                        .chronicle
                        .state_at(UniverseTime::seconds(edit.occurred_at_s));
                    let have: Vec<String> = state
                        .facts
                        .get(&a)
                        .into_iter()
                        .flatten()
                        .filter(|(_, v)| **v == Value::Bool(true))
                        .filter_map(|(f, _)| f.strip_prefix("tag.").map(str::to_string))
                        .collect();
                    if let Some(m) = set.exclusive_clash(tag, &have) {
                        return Err(err("exclusive_tag", format!("{a}: {m}")));
                    }
                    if !set.declared(tag) {
                        declare = Some(tag.to_string());
                    }
                }
                let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                hosts_ok(&latest.facts, &e.body.payload.set).map_err(|m| err("bad_host", m))?;
                let affected = e.body.subject.iter().map(|a| a.to_string()).collect();
                let id = u
                    .chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                if let Some(t) = &declare {
                    declare_campaign_tag(u, t)?;
                }
                Response::Authored {
                    event_id: id.hex(),
                    affected,
                    state_hash: u
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                    declared_tag: declare,
                }
            }
            Request::SetAuthoredBatch {
                edits,
                occurred_at_s,
                evidence,
                source,
            } => self.set_authored_batch(&edits, occurred_at_s, evidence.as_deref(), source)?,
            Request::Withdraw {
                address,
                at_s,
                others,
                to,
                keep,
            } => match others.as_deref().unwrap_or("default") {
                "take" if to.is_none() => self.set_withdrawn(&address, at_s, true)?,
                "leave" | "hand" | "default" => self.withdraw_rehoming(
                    &address,
                    at_s,
                    others.as_deref() == Some("hand"),
                    to.as_deref(),
                    keep.unwrap_or(orbits::Keep::Motion),
                    others.is_none(),
                )?,
                other => {
                    return Err(err(
                        "bad_request",
                        format!("others: take, leave or hand (with to), not {other:?}"),
                    ))
                }
            },
            Request::Restore { address, at_s } => self.set_withdrawn(&address, at_s, false)?,
            Request::CampaignTags => {
                let stack_tags = self.observe.tags.clone();
                let u = self.universe()?;
                let set = campaign_tags(u, &stack_tags)?;
                Response::CampaignTagsListed {
                    pack: serde_json::json!({
                        "id": "campaign",
                        "tags": set.block_of("campaign"),
                    }),
                }
            }
            Request::History { address, changes } => {
                let a: Address = address
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let u = self.universe()?;
                let events = u
                    .chronicle
                    .events()
                    .iter()
                    .filter(|e| e.body.subject.iter().any(|s| a.contains(s)))
                    .map(|e| EventSummary {
                        id: e.id.hex(),
                        kind: e.body.kind.clone(),
                        occurred_at_s: e.body.occurred_at.s,
                        evidence: serde_json::to_value(e.body.evidence)
                            .unwrap()
                            .as_str()
                            .unwrap()
                            .to_string(),
                        subject: e.body.subject.iter().map(|s| s.to_string()).collect(),
                        changes: (changes == Some(true)).then(|| fact_changes(&e.body.payload, &a)),
                    })
                    .collect();
                Response::History { events }
            }
            Request::StateHash { scope, at_s } => {
                let u = self.universe()?;
                let st = u.chronicle.state_at(UniverseTime::seconds(at_s));
                let hash = match scope {
                    None => st.hash(),
                    Some(s) => {
                        st.hash_scope(&s.parse().map_err(|e| err("bad_address", format!("{e}")))?)
                    }
                };
                Response::StateHash { hash: hash.hex() }
            }
            Request::Derive { flow, inputs, .. } => {
                let (stack, flows) = self
                    .stack
                    .as_ref()
                    .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
                let f = flows
                    .get(&flow)
                    .ok_or_else(|| err("unknown_flow", format!("no flow {flow:?} in the stack")))?;
                let ins = self.flow_inputs(f, &inputs, &stack.units)?;
                let cx = Context {
                    atoms: &self.atoms,
                    kinds: &stack.kinds,
                    units: &stack.units,
                };
                let ev = f.eval(&cx, &ins).map_err(|e| err("eval", e.to_string()))?;
                let pack = &stack.flows[&flow].pack;
                let values = f
                    .published_kinds()
                    .map(|k| {
                        let q = ev.published(k).unwrap();
                        let v = DerivedValue {
                            value: q.value,
                            dim: q.dim.to_string(),
                            validity: serde_json::to_value(ev.validity_of(k).unwrap())
                                .unwrap()
                                .as_str()
                                .unwrap()
                                .to_string(),
                            fictional: stack.is_fictional(k),
                            publisher: format!("{pack}/{}@{}", f.doc.id, f.doc.version),
                            estimated: estimated_laws(&ev.upstream_atoms(k)),
                        };
                        (k.to_string(), v)
                    })
                    .collect();
                Response::Derived {
                    values,
                    work_units: ev.work_units as u32,
                }
            }
            Request::Explain {
                flow, inputs, kind, ..
            } => {
                let (stack, flows) = self
                    .stack
                    .as_ref()
                    .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
                let f = flows
                    .get(&flow)
                    .ok_or_else(|| err("unknown_flow", format!("no flow {flow:?} in the stack")))?;
                let ins = self.flow_inputs(f, &inputs, &stack.units)?;
                let cx = Context {
                    atoms: &self.atoms,
                    kinds: &stack.kinds,
                    units: &stack.units,
                };
                let ev = f.eval(&cx, &ins).map_err(|e| err("eval", e.to_string()))?;
                let x = ev
                    .explain(&kind)
                    .or_else(|| ev.explain_port(&kind))
                    .ok_or_else(|| {
                        err(
                            "unknown_kind",
                            format!("{kind:?} is not published by {flow} (or a node.port)"),
                        )
                    })?;
                Response::Explanation {
                    explanation: serde_json::to_value(&x).unwrap(),
                    fictional: stack.is_fictional(&kind),
                }
            }
            Request::Draw {
                address,
                stream,
                counter,
            } => {
                let u = self.universe()?;
                let a: Address = address
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let s = Stream::new(&stream).map_err(|e| err("bad_stream", e.to_string()))?;
                let d = Draws::new(u.seed, a, s);
                Response::Drawn {
                    hex: format!("{:016x}", d.u64(counter as u64)),
                    unit: d.unit(counter as u64),
                }
            }
            Request::Branch { label } => {
                let u = self.universe()?;
                let id = u.chronicle.branch(&label);
                u.branches.insert(id.hex(), id);
                Response::BranchOpened { branch: id.hex() }
            }
            Request::BranchSet { branch, edit } => {
                let u = self.universe()?;
                let b = *u
                    .branches
                    .get(&branch)
                    .ok_or_else(|| err("unknown_branch", branch.clone()))?;
                let info = u.chronicle.branch_info(&b).unwrap();
                let stamp = info
                    .events
                    .last()
                    .map(|e| e.body.recognised_at.0 + 1)
                    .unwrap_or(u.chronicle.next_stamp().0);
                let e = Self::edit_event(u, &edit, sse_chronicle::SessionStamp(stamp))?;
                let affected = e.body.subject.iter().map(|a| a.to_string()).collect();
                let id = u
                    .chronicle
                    .branch_append(&b, e)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                let st = u
                    .chronicle
                    .branch_state_at(&b, UniverseTime::seconds(i64::MAX))
                    .unwrap();
                Response::Authored {
                    event_id: id.hex(),
                    affected,
                    state_hash: st.hash().hex(),
                    declared_tag: None,
                }
            }
            Request::BranchStateHash { branch, at_s } => {
                let u = self.universe()?;
                let b = *u
                    .branches
                    .get(&branch)
                    .ok_or_else(|| err("unknown_branch", branch.clone()))?;
                Response::StateHash {
                    hash: u
                        .chronicle
                        .branch_state_at(&b, UniverseTime::seconds(at_s))
                        .unwrap()
                        .hash()
                        .hex(),
                }
            }
            Request::Commit { branch, at_s } => {
                let u = self.universe()?;
                let b = u
                    .branches
                    .remove(&branch)
                    .ok_or_else(|| err("unknown_branch", branch.clone()))?;
                u.looks.remove(&branch);
                let root = u.root.clone();
                let id = u
                    .chronicle
                    .commit(
                        &b,
                        UniverseTime::seconds(at_s),
                        vec![root],
                        Publisher::new("gm", "commit", "1"),
                    )
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                Response::Committed {
                    aged_event: None,
                    aged_at_myr: None,
                    campaign_now_s: None,
                    system_age: None,
                    event_id: id.hex(),
                    state_hash: u
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                }
            }
            Request::Discard { branch } => {
                let u = self.universe()?;
                let b = u
                    .branches
                    .remove(&branch)
                    .ok_or_else(|| err("unknown_branch", branch.clone()))?;
                u.chronicle
                    .discard(&b)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                u.looks.remove(&branch);
                Response::Discarded { branch }
            }
            Request::StartJob { job } => {
                let units = match job {
                    JobSpec::Benchmark { units } => units,
                    JobSpec::Sweep { .. } => {
                        let s = sweep::Sweep::start(self, job)?;
                        let id = self.next_job;
                        self.next_job += 1;
                        let total = s.total();
                        self.jobs.insert(
                            id,
                            Job {
                                total,
                                done: 0,
                                hasher: Hasher::new("sse.kernel.sweep.v1"),
                                sweep: Some(s),
                            },
                        );
                        return Ok(Response::JobStarted {
                            job: id,
                            total_units: total,
                            cost: Cost::Heavy,
                        });
                    }
                };
                if units == 0 {
                    return Err(err("bad_job", "a job needs at least one unit"));
                }
                let id = self.next_job;
                self.next_job += 1;
                self.jobs.insert(
                    id,
                    Job {
                        total: units,
                        done: 0,
                        hasher: Hasher::new("sse.kernel.benchmark.v1"),
                        sweep: None,
                    },
                );
                let cost = if units <= 1_000 {
                    Cost::Trivial
                } else if units <= 1_000_000 {
                    Cost::Light
                } else if units <= 100_000_000 {
                    Cost::Medium
                } else {
                    Cost::Heavy
                };
                Response::JobStarted {
                    job: id,
                    total_units: units,
                    cost,
                }
            }
            Request::StepJob { job, budget }
                if self.jobs.get(&job).is_some_and(|j| j.sweep.is_some()) =>
            {
                let mut j = self.jobs.remove(&job).unwrap();
                let mut s = j.sweep.take().unwrap();
                let stepped = s.step(self, budget.max(1));
                match stepped {
                    Err(e) => {
                        s.finish(self);
                        return Err(e);
                    }
                    Ok(()) if s.done() => {
                        let done = s.units_done();
                        let result = s.finish(self);
                        Response::JobDone {
                            job,
                            done_units: done,
                            result,
                        }
                    }
                    Ok(()) => {
                        let (done, total) = (s.units_done(), s.total());
                        j.done = done;
                        j.total = total;
                        j.sweep = Some(s);
                        self.jobs.insert(job, j);
                        Response::JobProgress {
                            job,
                            done_units: done,
                            total_units: total,
                        }
                    }
                }
            }
            Request::StepJob { job, budget } => {
                let j = self.jobs.get_mut(&job).ok_or_else(|| {
                    err(
                        "unknown_job",
                        format!("no job {job} (finished or cancelled)"),
                    )
                })?;
                let end = j.total.min(j.done.saturating_add(budget.max(1)));
                for i in j.done..end {
                    j.hasher.update(&bench_unit(i).to_bits().to_be_bytes());
                }
                j.done = end;
                if j.done < j.total {
                    Response::JobProgress {
                        job,
                        done_units: j.done,
                        total_units: j.total,
                    }
                } else {
                    let j = self.jobs.remove(&job).unwrap();
                    Response::JobDone {
                        job,
                        done_units: j.done,
                        result: serde_json::json!({ "digest": j.hasher.finish().hex() }),
                    }
                }
            }
            Request::CancelJob { job } => {
                let j = self
                    .jobs
                    .remove(&job)
                    .ok_or_else(|| err("unknown_job", format!("no job {job}")))?;
                if let Some(s) = j.sweep {
                    s.finish(self);
                }
                Response::JobCancelled { job }
            }
            Request::Scene {
                audience,
                scope,
                data_view,
                at_s,
                observe,
            } => self.scene_op(audience, scope, data_view, at_s, observe)?,
            Request::ImportV3 {
                save,
                universe_id,
                reconstruct,
            } => systems::import_v3(&save, universe_id.as_deref(), reconstruct)?,
            Request::RunFormation {
                seed,
                system,
                block,
                birth,
                now_gyr,
                envelope,
                inherit_pins,
                mut star_pins,
                pins,
                from_star,
            } => {
                let (system, birth, now_gyr) = match from_star {
                    Some(a) => {
                        if birth.is_some() || envelope.is_some() {
                            return Err(err(
                                "bad_request",
                                "from_star gives the birth: not with birth or envelope",
                            ));
                        }
                        let (b, now, own) = self.star_birth(&a)?;
                        star_pins = star_pins.or(Some(own));
                        (Some(a), Some(b), now_gyr.or(Some(now)))
                    }
                    None => (system, birth, now_gyr),
                };
                systems::run_formation(systems::FormArgs {
                    seed,
                    system,
                    block,
                    birth,
                    now_gyr,
                    envelope,
                    inherit_pins,
                    star_pins,
                    pins,
                })?
            }
            Request::ReadWorldStack {
                body,
                fixture,
                stack,
            } => systems::read_world_stack(body.as_deref(), fixture.as_deref(), stack)?,
            Request::Weather {
                want,
                world,
                system,
                body,
                at_s,
                conditions,
                day,
                tile,
                n,
                lat,
                lon,
                half_km,
                span_days,
                pins,
                sources,
                block,
                colour,
                light_t_k,
            } => {
                let mut epoch_myr = 0.0;
                let mut raisers = None;
                let conditions = match (conditions, system, body) {
                    (Some(c), _, _) => Some(c),
                    (None, Some(system), Some(body)) => {
                        let (c, e, b, moons) = self.body_conditions(&system, &body, at_s)?;
                        epoch_myr = e;
                        raisers = Some((b, moons));
                        Some(c)
                    }
                    (None, Some(_), None) | (None, None, Some(_)) => {
                        return Err(err(
                            "bad_request",
                            "give a system and one of its bodies together",
                        ))
                    }
                    (None, None, None) => None,
                };
                weather::weather(weather::Ask {
                    want,
                    world,
                    conditions,
                    day: day.unwrap_or(0.0),
                    tile,
                    n,
                    lat: lat.unwrap_or(0.0),
                    lon: lon.unwrap_or(0.0),
                    half_km,
                    span_days: span_days.unwrap_or(0.0),
                    pins: pins.unwrap_or_default(),
                    sources,
                    block,
                    epoch_myr,
                    raisers,
                    sheet: self.observe.reference.clone(),
                    colour: colour.unwrap_or(false),
                    light_t_k,
                })?
            }
            Request::ReadLight { fixture, bodies } => {
                systems::read_light(fixture.as_deref(), bodies)?
            }
            Request::ReadLightPaths {
                fixture,
                bodies,
                table,
            } => systems::read_light_paths(fixture.as_deref(), bodies, table.unwrap_or(false))?,
            Request::Bake {
                table,
                subject,
                tier,
                values,
            } => bake::bake(&self.physics, &table, subject, tier, values.unwrap_or(true))?,
            Request::ReadNebulae {
                at_s,
                seed,
                deaths,
                planetary,
                remnants,
                glows,
                giants,
                young,
            } => systems::read_nebulae(
                at_s,
                seed.as_deref(),
                deaths,
                planetary,
                remnants,
                glows,
                giants,
                young,
            )?,
            Request::SurveyPlanets { survey } => systems::survey_planets(survey)?,
            Request::ReadSpectrum { targets, observer } => {
                systems::read_spectrum(targets, observer)?
            }
            Request::ReadAirOptics {
                airs,
                wavelengths_m,
            } => systems::read_air_optics(airs, wavelengths_m)?,
            Request::LightThroughGas { passages } => {
                systems::light_through_gas(passages, &self.observe.reference)?
            }
            Request::ReadLimb { discs } => systems::read_limb(discs)?,
            Request::FogOfWar { seats } => systems::fog_of_war(seats)?,
            Request::ReadBows { items } => systems::read_bows(items)?,
            Request::AgePair {
                node,
                to_myr,
                z,
                planets,
                seed,
            } => systems::age_pair(node, to_myr, z, planets, seed, self.time.as_ref())?,
            Request::ReadNovae {
                node,
                from_myr,
                to_myr,
                z,
                seed,
                limit,
            } => systems::read_novae(node, from_myr, to_myr, z, seed, limit, self.time.as_ref())?,
            Request::ReadNeutronStar {
                mass_msun,
                z,
                ages_myr,
                address,
                glitches,
                bursts,
                seed,
            } => systems::read_neutron_star(
                mass_msun,
                z,
                ages_myr,
                address,
                glitches,
                bursts,
                seed,
                self.time.as_ref(),
            )?,
            Request::ReadWhiteDwarf {
                mass_msun,
                z,
                ages_myr,
                address,
                belt,
                seed,
            } => systems::read_white_dwarf(
                mass_msun,
                z,
                ages_myr,
                address,
                belt,
                seed,
                self.time.as_ref(),
            )?,
            Request::PairFlow {
                node,
                age_myr,
                z,
                seed,
            } => systems::pair_flow(node, age_myr, z, seed, self.time.as_ref())?,
            Request::ReadScattering { items } => systems::read_scattering(items)?,
            Request::ReadShadowLight { items } => {
                systems::read_shadow_light(items, &self.observe.reference)?
            }
            Request::DescribeStar {
                mass_msun,
                age_yr,
                feh,
            } => {
                let d = sse_formation::describe::describe(mass_msun, age_yr, feh.unwrap_or(0.0))
                    .map_err(|e| err("bad_star", e.0))?;
                Response::StarDescribed {
                    star: serde_json::to_value(d).expect("plain data"),
                }
            }
            Request::StarZones {
                luminosity_w,
                teff_k,
                offered,
            } => {
                let settings = zones::settings(self.water_zone.as_ref().or(offered.as_ref()))
                    .map_err(|e| err("bad_pack", e))?;
                Response::ZonesRead {
                    zones: zones::star_zones(luminosity_w, teff_k, settings.as_ref())
                        .map_err(|e| err("bad_star", e))?,
                }
            }
            Request::EffectAtRange { asks } => {
                systems::effect_at_range(asks, &self.observe.reference)?
            }
            Request::HazardMap {
                asks,
                fixture,
                body,
                ship,
                line,
            } => systems::hazard_map(
                asks,
                fixture.as_deref(),
                body.as_deref(),
                ship,
                line.as_deref(),
                &self.observe.reference,
            )?,
            Request::Detect {
                targets,
                sensors,
                radar,
                range_bands,
            } => systems::detect(
                targets,
                sensors,
                radar,
                range_bands.unwrap_or_default(),
                &self.observe.reference,
            )?,
            Request::ReadActivity {
                stars,
                seed,
                at_s,
                window,
                prominences,
            } => systems::read_activity(stars, seed.as_deref(), at_s, window, prominences)?,
            Request::ReadLightCurve {
                stars,
                seed,
                at_s,
                from_s,
                to_s,
                samples,
            } => systems::read_light_curve(
                stars,
                seed.as_deref(),
                at_s.map(|t| t.0),
                from_s.map(|t| t.0),
                to_s.map(|t| t.0),
                samples.unwrap_or(0),
            )?,
            Request::ReadField {
                bodies,
                fixture,
                system: None,
                ..
            } => systems::read_field(bodies, fixture.as_deref(), &self.observe.reference)?,
            Request::ReadField {
                system: Some(system),
                at_s,
                ..
            } => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                fields::read_system(
                    &u.chronicle,
                    &u.seed,
                    &a,
                    at_s,
                    u.runs.get(&system),
                    &self.observe.reference,
                )?
            }
            Request::ReadComposition {
                system,
                body,
                level,
                at_s,
            } => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                composition::read(
                    &u.chronicle,
                    &a,
                    body.as_deref(),
                    level.as_deref(),
                    at_s,
                    u.runs.get(&system),
                    &self.observe.reference,
                )?
            }
            Request::SmallBody {
                system,
                member,
                cloud,
                rank,
                r_au,
            } => {
                let u = self.universe()?;
                let a = in_universe(&u.root, &system)?;
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                small::read(
                    u.runs.get(&system),
                    member.as_deref(),
                    cloud.as_deref(),
                    rank,
                    r_au,
                )?
            }
            Request::RingStructure {
                system,
                cloud,
                ask,
                variant,
                samples,
                window,
            } => {
                let u = self.universe()?;
                let ask = match (ask, system, cloud) {
                    (Some(a), None, None) => {
                        let mut a: sse_small::ring::RingAsk = serde_json::from_value(a)
                            .map_err(|e| err("bad_request", format!("ring ask: {e}")))?;
                        if let Some(v) = variant {
                            a.variant = v;
                        }
                        if samples.is_some() {
                            a.samples = samples.map(|n| n as usize);
                        }
                        if window.is_some() {
                            a.window = window;
                        }
                        a
                    }
                    (None, Some(system), Some(cloud)) => {
                        let sa = in_universe(&u.root, &system)?;
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &sa) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        small::ring_ask_from_run(
                            u.runs.get(&system),
                            &cloud,
                            variant.unwrap_or(0),
                            samples.map(|n| n as usize),
                            window,
                        )?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give an ask, or a system and its ring's cloud",
                        ))
                    }
                };
                let seed = u.seed;
                small::ring_structure(&ask, &seed, &self.observe.reference)?
            }
            Request::MakeSmallBody {
                system,
                address,
                kind,
                diameter_km,
                mass_kg,
                a_au,
                e,
                pair,
                makeup,
                structure,
                spin_hours,
                battered,
                size_ratio,
            } => {
                let makeup = small::makeup_pin(makeup.as_deref())?;
                let u = self.universe()?;
                let a = in_universe(&u.root, &system)?;
                in_universe(&u.root, &address)?;
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                small::make(
                    u.runs.get(&system),
                    &u.seed,
                    small::Make {
                        address: &address,
                        kind: &kind,
                        diameter_km,
                        mass_kg,
                        a_au,
                        e,
                        pins: sse_small::Pins {
                            pair,
                            makeup,
                            structure,
                            spin_hours,
                            battered,
                            size_ratio,
                            ..sse_small::Pins::default()
                        },
                    },
                )?
            }
            Request::SmallShape {
                system,
                address,
                diameter_km,
                mass_kg,
                ice,
                spin_hours,
                a_au,
            } => {
                let u = self.universe()?;
                in_universe(&u.root, &system)?;
                in_universe(&u.root, &address)?;
                small::shape(
                    u.runs.get(&system),
                    &u.seed,
                    small::Shape {
                        address: &address,
                        diameter_km,
                        mass_kg,
                        ice,
                        spin_hours,
                        a_au,
                    },
                )?
            }
            Request::ReadInventory {
                system,
                body,
                kinds,
                at_s,
            } => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                inventory::read(
                    &u.chronicle,
                    &a,
                    body.as_deref(),
                    kinds.as_deref(),
                    at_s,
                    u.runs.get(&system),
                    &self.observe.reference,
                    &self.observe.resources,
                    &u.record
                        .state_at(UniverseTime::seconds(at_s.unwrap_or(i64::MAX))),
                )?
            }
            Request::ReadPhotometry { stars, bands } => {
                systems::read_photometry(stars, bands.unwrap_or_default())?
            }
            Request::Adopt {
                import_v3,
                mut formation,
                occurred_at_s,
            } => {
                let mut grown_from = None;
                if let Some(f) = formation.as_mut() {
                    if let Some(a) = f.from_star.clone() {
                        if f.birth.is_some() || f.envelope.is_some() {
                            return Err(err(
                                "bad_request",
                                "from_star gives the birth: not with birth or envelope",
                            ));
                        }
                        let (b, now, own) = self.star_birth(&a)?;
                        f.star_pins = f.star_pins.take().or(Some(own));
                        f.system = Some(a.clone());
                        f.birth = Some(b);
                        f.now_gyr = f.now_gyr.or(Some(now));
                        grown_from = Some(a);
                    }
                }
                let u = self.universe()?;
                let a = adopt::adopt(
                    &u.chronicle,
                    &u.root,
                    import_v3,
                    formation,
                    occurred_at_s,
                    grown_from.as_deref(),
                )?;
                let root = u.root.clone();
                let mut adoption = a.events;
                // GZ13: every adopted system not grown from a drawn star is
                // given a star slot now, in the adoption's own event.
                let place: Vec<Address> = a
                    .systems
                    .iter()
                    .filter(|s| grown_from.as_deref() != Some(s.as_str()))
                    .filter_map(|s| in_universe(&root, s).ok())
                    .collect();
                let (places, _) = if adoption.is_empty() {
                    (vec![], vec![])
                } else {
                    self.place_systems(&place, None, false, Some(&mut adoption))?
                };
                let u = self.universe()?;
                let mut events = vec![];
                for e in adoption {
                    events.push(
                        u.chronicle
                            .append(e)
                            .map_err(|e| err("chronicle", format!("{e}")))?
                            .hex(),
                    );
                }
                if let Some((sys, run)) = a.run {
                    u.runs.insert(sys, run);
                }
                let u = self.universe()?;
                Response::Adopted {
                    events,
                    systems: a.systems,
                    facts: a.facts,
                    places,
                    state_hash: u
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                }
            }
            Request::ReferenceTiles { body, tiles } => self.reference_tiles(&body, &tiles)?,
            Request::ResolvedSystem {
                system,
                at_s,
                tiles,
                branch,
                tiles_only,
                packed,
            } => self.resolved_system_tiles(
                system,
                at_s,
                tiles,
                branch,
                adopt::TileAsk {
                    only: tiles_only.unwrap_or(false),
                    packed: packed.unwrap_or(false),
                },
            )?,
            Request::PlanRoute {
                fixture,
                nav,
                system,
                at_s,
                ports,
                ship,
                from,
                to,
                depart_s,
                window_days,
                prefer,
                rescue,
                aim,
                dials,
            } => {
                let ports = ports.unwrap_or_default();
                let computer = aim.is_some() || dials.is_some();
                let ask = |source| nav::Ask {
                    source,
                    ship: &ship,
                    from: &from,
                    to: to.as_ref(),
                    depart_s,
                    window_days,
                    prefer: prefer.as_deref(),
                    rescue: rescue.as_ref(),
                    aim: aim.as_deref(),
                    dials: dials.as_ref(),
                    sheet: &self.observe.reference,
                    engines: &self.observe.engines,
                };
                let plan = match (fixture.as_deref(), nav.as_ref(), system) {
                    (Some(f), None, None) => nav::plan_route(ask(nav::Source::Fixture(f)))?,
                    (None, Some(n), None) => nav::plan_route(ask(nav::Source::Inline(n)))?,
                    (None, None, Some(system)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        nav::plan_route(ask(nav::Source::System {
                            ch: &u.chronicle,
                            system: &a,
                            at_s,
                            run: u.runs.get(&system),
                            ports: &ports,
                            air: computer,
                        }))?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give one of a fixture, a nav system or a universe system",
                        ))
                    }
                };
                Response::RoutePlanned { plan }
            }
            Request::ShipAtWorld {
                fixture,
                nav,
                system,
                at_s,
                ship,
                worlds,
                v_inf_m_s,
            } => {
                let go = |source| nav::ship_at_world(source, &ship, &worlds, v_inf_m_s);
                let report = match (fixture.as_deref(), nav.as_ref(), system) {
                    (Some(f), None, None) => go(nav::Source::Fixture(f))?,
                    (None, Some(n), None) => go(nav::Source::Inline(n))?,
                    (None, None, Some(system)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        go(nav::Source::System {
                            ch: &u.chronicle,
                            system: &a,
                            at_s,
                            run: u.runs.get(&system),
                            ports: &[],
                            air: true,
                        })?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give one of a fixture, a nav system or a universe system",
                        ))
                    }
                };
                Response::ShipAtWorldRead { report }
            }
            Request::JumpMap {
                fixture,
                nav,
                system,
                at_s,
                rule,
                end,
            } => {
                let end = end.unwrap_or(false);
                let go = |source, t: Option<f64>| nav::jump_map(source, &rule, end, t);
                let report = match (fixture.as_deref(), nav.as_ref(), system) {
                    (Some(f), None, None) => go(nav::Source::Fixture(f), at_s.map(|t| t as f64))?,
                    (None, Some(n), None) => go(nav::Source::Inline(n), at_s.map(|t| t as f64))?,
                    (None, None, Some(system)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        go(
                            nav::Source::System {
                                ch: &u.chronicle,
                                system: &a,
                                at_s,
                                run: u.runs.get(&system),
                                ports: &[],
                                air: false,
                            },
                            None,
                        )?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give one of a fixture, a nav system or a universe system",
                        ))
                    }
                };
                Response::JumpMapped { report }
            }
            Request::GalaxyChart {
                cell,
                halo,
                mass_msun,
                at_gyr,
                place_kpc,
                place_phi,
                edits,
            } => {
                let u = self.universe()?;
                let edits: Vec<sse_cosmos::galaxy::Edit> = edits
                    .unwrap_or_default()
                    .into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
                    .map_err(|e| err("bad_edit", format!("history edit: {e}")))?;
                let home = u.home();
                let chart = cosmos::galaxy_chart(cosmos::GalaxyAsk {
                    cell,
                    home: home.as_deref(),
                    edits: &edits,
                    seed: &u.seed,
                    root: &u.root,
                    halo: halo.as_deref(),
                    mass_msun,
                    at_gyr,
                    place_kpc,
                    place_phi,
                })?;
                Response::GalaxyCharted { chart }
            }
            Request::WindowView {
                fixture,
                nav,
                at_s,
                from,
                at_au,
                sensor,
                system,
            } => {
                let mut view = nav::window_view(
                    fixture.as_deref(),
                    nav.as_ref(),
                    at_s,
                    from.as_deref(),
                    at_au,
                    sensor.as_deref(),
                )?;
                let f = match (fixture.as_deref(), system, self.universe.as_ref()) {
                    (Some(_), _, _) => Some(frame::sol()),
                    (None, Some(s), Some(u)) => {
                        let a: Address =
                            s.parse().map_err(|e| err("bad_address", format!("{e}")))?;
                        Some(frame::drawn(&u.seed, &a)?)
                    }
                    _ => None,
                };
                view["frame"] = f.map(|f| f.json()).unwrap_or(serde_json::Value::Null);
                Response::WindowViewed { view }
            }
            Request::WebSlice {
                cube,
                haloes,
                galaxy_floor_msun,
                z,
                t_gyr,
                centre,
                extent_mpc,
                n,
            } => {
                let u = self.universe()?;
                let web = cosmos::web_slice(cosmos::SliceAsk {
                    seed: &u.seed,
                    root: &u.root,
                    z,
                    t_gyr,
                    centre: centre.unwrap_or([0.0; 3]),
                    extent_mpc,
                    n,
                    cube: cube.unwrap_or(false),
                    haloes: haloes.unwrap_or(false),
                    galaxy_floor_msun,
                })?;
                Response::WebSliced { web }
            }
            Request::PlanDescent {
                system,
                body,
                fixture,
                at_s,
                options,
                quick,
                lander,
                lat_deg,
                lon_deg,
                entry,
            } => {
                let quick = quick.unwrap_or(false);
                let ask = |from| descent::Ask {
                    from,
                    options: options.as_ref(),
                    quick,
                    lander: &lander,
                    lat_deg,
                    lon_deg,
                    entry: entry.as_ref(),
                };
                let descent = match (fixture, system, body) {
                    (Some(f), None, None) => descent::plan_descent(ask(survey::From::Fixture(&f)))?,
                    (None, Some(system), Some(body)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        descent::plan_descent(ask(survey::From::System {
                            ch: &u.chronicle,
                            seed: &u.seed,
                            system: &a,
                            body: &body,
                            at_s,
                            run: u.runs.get(&system),
                        }))?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give a fixture, or a system and one of its bodies",
                        ))
                    }
                };
                Response::DescentPlanned { descent }
            }
            Request::SurveyCaves {
                system,
                body,
                fixture,
                at_s,
                options,
                quick,
                lat_deg,
                lon_deg,
                radius_km,
            } => {
                let quick = quick.unwrap_or(false);
                let ask = |from| caves::Ask {
                    from,
                    options: options.as_ref(),
                    quick,
                    lat_deg,
                    lon_deg,
                    radius_km,
                };
                let caves = match (fixture, system, body) {
                    (Some(f), None, None) => caves::survey_caves(ask(survey::From::Fixture(&f)))?,
                    (None, Some(system), Some(body)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        caves::survey_caves(ask(survey::From::System {
                            ch: &u.chronicle,
                            seed: &u.seed,
                            system: &a,
                            body: &body,
                            at_s,
                            run: u.runs.get(&system),
                        }))?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give a fixture, or a system and one of its bodies",
                        ))
                    }
                };
                Response::CavesSurveyed { caves }
            }
            Request::ReadGroundCharacter {
                system,
                body,
                fixture,
                at_s,
                options,
                quick,
                tiles,
                packed,
                points,
                site,
            } => {
                let tiles = tiles.unwrap_or_default();
                let points = points.unwrap_or_default();
                let ask = |from| ground::Ask {
                    from,
                    options: options.as_ref(),
                    quick: quick.unwrap_or(false),
                    tiles: &tiles,
                    packed: packed.unwrap_or(true),
                    points: &points,
                    site: site.as_ref(),
                };
                let ground = match (fixture, system, body) {
                    (Some(f), None, None) => ground::read(ask(survey::From::Fixture(&f)))?,
                    (None, Some(system), Some(body)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        ground::read(ask(survey::From::System {
                            ch: &u.chronicle,
                            seed: &u.seed,
                            system: &a,
                            body: &body,
                            at_s,
                            run: u.runs.get(&system),
                        }))?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give a fixture, or a system and one of its bodies",
                        ))
                    }
                };
                Response::GroundRead { ground }
            }
            Request::SurfaceFrames {
                system,
                body,
                fixture,
                at_s,
                options,
                detail,
                frames_max,
            } => {
                let ask = |from| (from, options.as_ref(), detail.as_deref());
                let made = match (fixture, system, body) {
                    (Some(f), None, None) => {
                        let (fr, o, d) = ask(survey::From::Fixture(&f));
                        frames::surface_frames(fr, o, d, frames_max)?
                    }
                    (None, Some(system), Some(body)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        {
                            let (fr, o, d) = ask(survey::From::System {
                                ch: &u.chronicle,
                                seed: &u.seed,
                                system: &a,
                                body: &body,
                                at_s,
                                run: u.runs.get(&system),
                            });
                            frames::surface_frames(fr, o, d, frames_max)?
                        }
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give a fixture, or a system and one of its bodies",
                        ))
                    }
                };
                Response::FramesMade { frames: made }
            }
            Request::SurveySurface {
                system,
                body,
                fixture,
                at_s,
                options,
                tiles,
                quick,
                limit,
            } => {
                let tiles = tiles.unwrap_or_default();
                let quick = quick.unwrap_or(false);
                let limit = limit.unwrap_or(200) as usize;
                let survey = match (fixture, system, body) {
                    (Some(f), None, None) => survey::survey_surface(survey::Request {
                        from: survey::From::Fixture(&f),
                        options: options.as_ref(),
                        tiles: &tiles,
                        quick,
                        limit,
                        reference: &self.observe.reference,
                    })?,
                    (None, Some(system), Some(body)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        survey::survey_surface(survey::Request {
                            from: survey::From::System {
                                ch: &u.chronicle,
                                seed: &u.seed,
                                system: &a,
                                body: &body,
                                at_s,
                                run: u.runs.get(&system),
                            },
                            options: options.as_ref(),
                            tiles: &tiles,
                            quick,
                            limit,
                            reference: &self.observe.reference,
                        })?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give a fixture, or a system and one of its bodies",
                        ))
                    }
                };
                Response::SurfaceSurveyed { survey }
            }
            Request::LifeView { body, fixture } => match (body, fixture) {
                (Some(b), None) => {
                    let (source, view, held) = self.body_life(&b)?;
                    Response::LifeViewed { source, view, held }
                }
                (None, Some(f)) => {
                    let (source, view) = adopt::life_view(&f)?;
                    Response::LifeViewed {
                        source,
                        view,
                        held: vec![],
                    }
                }
                _ => return Err(err("bad_request", "give a fixture or a body")),
            },
            Request::ExportChronicle => {
                let u = self.universe()?;
                let events: Vec<serde_json::Value> = u
                    .chronicle
                    .events()
                    .iter()
                    .map(|e| {
                        let bytes = sse_core::cbor::to_canonical(&e.body).expect("event bodies encode");
                        serde_json::json!({"id": e.id.hex(), "kind": e.body.kind, "cbor": adopt::hex(&bytes)})
                    })
                    .collect();
                let record: Vec<serde_json::Value> = u
                    .record
                    .events()
                    .iter()
                    .map(|e| {
                        let bytes = sse_core::cbor::to_canonical(&e.body).expect("event bodies encode");
                        serde_json::json!({"id": e.id.hex(), "kind": e.body.kind, "cbor": adopt::hex(&bytes)})
                    })
                    .collect();
                let manifest_id = u.manifest().id().hex();
                Response::ChronicleExported {
                    export: serde_json::json!({
                        "format": adopt::EXPORT_FORMAT,
                        "kernel_version": KERNEL_VERSION,
                        "root": u.root.to_string(),
                        "seed": u.seed_text,
                        "manifest_id": manifest_id,
                        "packs": u.packs,
                        "head": u.chronicle.head().hex(),
                        "events": events,
                        "record": record,
                        "record_head": u.record.head().hex(),
                    }),
                }
            }
            Request::ImportChronicle { export } => {
                let ex = &export;
                if ex["format"] != adopt::EXPORT_FORMAT {
                    return Err(err(
                        "bad_export",
                        format!("format must be {}", adopt::EXPORT_FORMAT),
                    ));
                }
                let text = |k: &str| -> Result<String, Response> {
                    ex[k]
                        .as_str()
                        .map(str::to_string)
                        .ok_or_else(|| err("bad_export", format!("missing {k}")))
                };
                let root: Address = text("root")?
                    .parse()
                    .map_err(|e| err("bad_export", format!("root: {e}")))?;
                let seed_text = text("seed")?;
                let evs = ex["events"]
                    .as_array()
                    .ok_or_else(|| err("bad_export", "missing events"))?;
                let chronicle = replay_export(evs, "event")?;
                // A GM save carries the record; older exports have none.
                let empty = vec![];
                let rec = ex["record"].as_array().unwrap_or(&empty);
                let record = replay_export(rec, "record event")?;
                if !rec.is_empty()
                    && ex["record_head"].as_str() != Some(record.head().hex().as_str())
                {
                    return Err(err("bad_export", "record head does not match the record"));
                }
                if ex["head"].as_str() != Some(chronicle.head().hex().as_str()) {
                    return Err(err("bad_export", "head does not match the events"));
                }
                let packs: Vec<sse_chronicle::PackRef> =
                    serde_json::from_value(ex["packs"].clone())
                        .map_err(|x| err("bad_export", format!("packs: {x}")))?;
                let stack_matches = self
                    .stack
                    .as_ref()
                    .map(|(s, _)| pack_refs(s) == packs)
                    .unwrap_or(packs.is_empty());
                let u = Universe {
                    root: root.clone(),
                    seed: Seed::from_text(&seed_text),
                    seed_text,
                    chronicle,
                    branches: BTreeMap::new(),
                    packs,
                    looks: BTreeMap::new(),
                    runs: BTreeMap::new(),
                    record,
                    flights: Default::default(),
                };
                let r = Response::ChronicleImported {
                    root: root.to_string(),
                    events: evs.len() as u32,
                    head: u.chronicle.head().hex(),
                    state_hash: u
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                    manifest_id: u.manifest().id().hex(),
                    stack_matches,
                };
                self.universe = Some(u);
                r
            }
            Request::AddNote {
                address,
                links,
                text,
                tags,
                by,
                audience,
                tier,
                supersedes,
                narrative,
                at_s,
                arrives_at_s,
            } => {
                let u = self.universe()?;
                let mut subjects = vec![in_universe(&u.root, &address)?];
                for l in links.unwrap_or_default() {
                    subjects.push(in_universe(&u.root, &l)?);
                }
                let audience: sse_record::Audience = match audience {
                    None => sse_record::Audience::gm(),
                    Some(v) => serde_json::from_value(v).map_err(|e| {
                        err(
                            "bad_note",
                            format!("audience: \"everyone\", \"gm\" or a list ({e})"),
                        )
                    })?,
                };
                let supersedes = match supersedes {
                    None => None,
                    Some(h) => Some(ContentHash::parse(&h).ok_or_else(|| {
                        err("bad_note", format!("supersedes {h:?} is not an event id"))
                    })?),
                };
                let by = by.unwrap_or_else(|| "gm".into());
                let d = sse_record::NoteDraft {
                    subjects,
                    text,
                    tags: tags.unwrap_or_default(),
                    by: by.clone(),
                    audience,
                    tier,
                    supersedes,
                    narrative: narrative.unwrap_or(false),
                    arrives: arrives_at_s.map(UniverseTime::seconds),
                };
                let id = sse_record::add_note(
                    &mut u.record,
                    &d,
                    UniverseTime::seconds(at_s),
                    &Publisher::new(&by, "note", "1"),
                )
                .map_err(record_err)?;
                let note = u
                    .record
                    .events()
                    .iter()
                    .rev()
                    .find(|e| e.id == id)
                    .and_then(sse_record::note_of)
                    .expect("just written");
                Response::NoteAdded {
                    note_id: id.hex(),
                    audience: serde_json::to_value(&note.audience).expect("plain"),
                    state_hash: latest_hash(&u.chronicle),
                    record_hash: record_hash(u),
                }
            }
            Request::SetKept {
                address,
                kind,
                value,
                writer,
                reason,
                at_s,
            } => {
                let reg = self.observe.record.clone();
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let value = match value {
                    serde_json::Value::Null => None,
                    v => Some(json_to_value(&v).map_err(|e| err("bad_value", e))?),
                };
                let at = UniverseTime::seconds(at_s);
                let previous = u.record.state_at(at).get(&a, &kind).cloned();
                let id = sse_record::set_kept(
                    &mut u.record,
                    &reg,
                    &sse_record::KeptSet {
                        address: a,
                        kind,
                        value,
                        writer: writer.unwrap_or_else(|| "gm".into()),
                        reason,
                        causes: vec![],
                    },
                    at,
                    &Publisher::new("gm", "set_kept", "1"),
                )
                .map_err(record_err)?;
                Response::KeptSet {
                    change_id: id.hex(),
                    previous: previous.map_or(serde_json::Value::Null, |v| {
                        serde_json::to_value(&v).expect("plain")
                    }),
                    state_hash: latest_hash(&u.chronicle),
                    record_hash: record_hash(u),
                }
            }
            Request::Transfer {
                kind,
                from,
                to,
                kg,
                writer,
                reason,
                at_s,
            } => {
                let reg = self.observe.record.clone();
                let sheet = self.observe.reference.clone();
                let kinds = self.observe.resources.clone();
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let a = in_universe(&u.root, &from)?;
                let b = in_universe(&u.root, &to)?;
                transfer(
                    u, &reg, &sheet, &kinds, &kind, &a, &b, kg, writer, reason, at_s,
                )?
            }
            Request::Mine {
                ship,
                body,
                kind,
                hours,
                writer,
                at_s,
            } => {
                let reg = self.observe.record.clone();
                let sheet = self.observe.reference.clone();
                let kinds = self.observe.resources.clone();
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let s_a = in_universe(&u.root, &ship)?;
                let b_a = in_universe(&u.root, &body)?;
                if !(hours.is_finite() && hours > 0.0) {
                    return Err(err(
                        "bad_value",
                        "mine for a positive, finite number of hours",
                    ));
                }
                let st = u.chronicle.state_at(UniverseTime::seconds(at_s));
                let rate = match st.get(&s_a, MINING_RATE) {
                    Some(Value::Float(f)) if f.is_finite() && *f > 0.0 => *f,
                    Some(Value::Int(i)) if *i > 0 => *i as f64,
                    _ => {
                        return Err(err(
                            "no_mining_rate",
                            format!("{s_a} has no {MINING_RATE} fact (kg an hour): it cannot mine"),
                        ))
                    }
                };
                let state = u.record.state_at(UniverseTime::seconds(at_s));
                let natural = natural_kg(u, &b_a, &kind, at_s, &sheet, &kinds, &state)?;
                let held = inventory::Held::at(&state, &b_a, &kind, natural).held_kg();
                let kg = (rate * hours).min(held);
                if kg <= 0.0 {
                    return Err(err("not_enough", format!("{b_a} holds no {kind} to mine")));
                }
                let reason = Some(format!(
                    "mined {kg} kg of {kind} in {hours} h at {rate} kg/h{}",
                    if kg < rate * hours {
                        ", all there was"
                    } else {
                        ""
                    }
                ));
                transfer(
                    u, &reg, &sheet, &kinds, &kind, &b_a, &s_a, kg, writer, reason, at_s,
                )?
            }
            Request::AddActor {
                id,
                parent,
                name,
                kind,
                at_s,
            } => {
                let u = self.universe()?;
                let parent = match parent {
                    None => None,
                    Some(p) => Some(in_universe(&u.root, &p)?),
                };
                let root = u.root.clone();
                let a = sse_record::add_actor(
                    &mut u.record,
                    &root,
                    parent.as_ref(),
                    &id,
                    &name,
                    &kind,
                    UniverseTime::seconds(at_s),
                    &Publisher::new("gm", "add_actor", "1"),
                )
                .map_err(record_err)?;
                Response::ActorAdded {
                    address: a.to_string(),
                    state_hash: latest_hash(&u.chronicle),
                    record_hash: record_hash(u),
                }
            }
            Request::Disclosures { audience, at_s } => {
                if audience == sse_observe::scene::GM {
                    return Err(err(
                        "bad_audience",
                        "the GM reads the record itself (op record)",
                    ));
                }
                let root = self.universe()?.root.to_string();
                let scene = match self.scene_op(audience.clone(), root, None, at_s, None)? {
                    Response::Scene { scene, .. } => scene,
                    other => return Err(other),
                };
                let u = self.universe()?;
                let rstate = u.record.state_at(UniverseTime::seconds(at_s));
                let mut items = Vec::new();
                // One stream id per note, the same at every subject it names.
                let mut ids: BTreeMap<String, String> = BTreeMap::new();
                for sub in scene["subjects"].as_array().into_iter().flatten() {
                    let a: Address = sub["address"]
                        .as_str()
                        .unwrap_or("")
                        .parse()
                        .expect("scene addresses parse");
                    let rf = rstate.facts.get(&a);
                    let kept: Vec<serde_json::Value> = sub["facts"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter(|f| {
                            f["placeholder"].is_null()
                                && rf.is_some_and(|m| {
                                    m.contains_key(f["field"].as_str().unwrap_or(""))
                                })
                        })
                        .map(|f| {
                            let mut f = f.clone();
                            if let Some(o) = f.as_object_mut() {
                                o.remove("marks");
                            }
                            f
                        })
                        .collect();
                    let notes: Vec<serde_json::Value> = sub["notes"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(|x| {
                            let mut at: Vec<String> = x["links"]
                                .as_array()
                                .into_iter()
                                .flatten()
                                .filter_map(|l| l.as_str().map(str::to_string))
                                .collect();
                            at.push(a.to_string());
                            at.sort();
                            let key =
                                serde_json::json!([at, x["at_s"], x["by"], x["text"], x["tags"]])
                                    .to_string();
                            let next = format!("n{}", ids.len() + 1);
                            let id = ids.entry(key).or_insert(next).clone();
                            let mut x = x.clone();
                            x["id"] = serde_json::json!(id);
                            x
                        })
                        .collect();
                    if kept.is_empty() && notes.is_empty() {
                        continue;
                    }
                    let mut item = serde_json::json!({"subject": a.to_string()});
                    if !notes.is_empty() {
                        item["notes"] = serde_json::json!(notes);
                    }
                    if !kept.is_empty() {
                        item["kept"] = serde_json::json!(kept);
                    }
                    items.push(item);
                }
                let stream_hash = ContentHash::of(&items)
                    .map_err(|e| err("internal", format!("{e:?}")))?
                    .hex();
                Response::Disclosed {
                    audience,
                    at_s,
                    items,
                    stream_hash,
                }
            }
            Request::Record { address, at_s } => {
                let reg = self.observe.record.clone();
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
                let notes = sse_record::notes_at(u.record.events(), at)
                    .into_iter()
                    .filter(|n| n.about(&a))
                    .map(|n| serde_json::to_value(&n).expect("plain"))
                    .collect();
                let kept = sse_record::kept_at(&u.record, &reg, &a, at)
                    .into_iter()
                    .map(|k| serde_json::to_value(&k).expect("plain"))
                    .collect();
                let actors = sse_record::actors(&u.record, &a, at)
                    .into_iter()
                    .map(|(x, n, k)| serde_json::json!({"address": x.to_string(), "name": n, "kind": k}))
                    .collect();
                Response::RecordRead {
                    address: a.to_string(),
                    notes,
                    kept,
                    actors,
                }
            }
            Request::Hold {
                place,
                layer,
                key,
                status,
                strength,
                extent,
                by,
                tier,
                audience,
                writer,
                reason,
                source,
                withdraw,
                at_s,
            } => {
                self.observe.layers.rules(&layer)?;
                let u = self.universe()?;
                let place = in_universe(&u.root, &place)?;
                let bad = |m: String| err("bad_holding", m);
                let status = match status.as_str() {
                    "holds" => sse_record::holdings::Status::Holds,
                    "claims" => sse_record::holdings::Status::Claims,
                    "influences" => sse_record::holdings::Status::Influences,
                    o => return Err(bad(format!("status {o:?}: holds, claims or influences"))),
                };
                let extent = match extent {
                    None => None,
                    Some(v) => Some(serde_json::from_value(v).map_err(|e| {
                        bad(format!(
                            "extent: {{reach: {{value, unit}}}}, {{band: [q, q]}} or {{outline, frame}} ({e})"
                        ))
                    })?),
                };
                let audience: sse_record::Audience = match audience {
                    None => sse_record::Audience::gm(),
                    Some(v) => serde_json::from_value(v).map_err(|e| {
                        bad(format!("audience: \"everyone\", \"gm\" or a list ({e})"))
                    })?,
                };
                let writer = writer.unwrap_or_else(|| "gm".into());
                let d = sse_record::holdings::HoldDraft {
                    place,
                    layer,
                    key,
                    status,
                    strength,
                    extent,
                    by,
                    tier,
                    audience,
                    writer: writer.clone(),
                    reason,
                    source,
                    withdraw: withdraw.unwrap_or(false),
                };
                let id = sse_record::holdings::hold(
                    &mut u.record,
                    &d,
                    UniverseTime::seconds(at_s),
                    &Publisher::new(&writer, "hold", "1"),
                )
                .map_err(record_err)?;
                let h = sse_record::holdings::history(
                    u.record.events(),
                    &d.layer,
                    UniverseTime::seconds(i64::MAX),
                )
                .into_iter()
                .find(|h| h.event == id.hex());
                Response::Held {
                    holding_id: id.hex(),
                    holding: serde_json::to_value(&h).expect("plain"),
                    record_hash: record_hash(u),
                }
            }
            Request::WhoHolds {
                place,
                layer,
                point,
                at_s,
                audience,
                according_to,
            } => {
                let rules = self.observe.layers.rules(&layer)?;
                let u = self.universe()?;
                let place = in_universe(&u.root, &place)?;
                let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
                let live = sse_record::holdings::holdings_at(u.record.events(), &layer, at);
                let view = sse_record::holdings::View {
                    audience: audience.unwrap_or_else(|| "gm".into()),
                    according_to,
                };
                let world = territory_world(u, &live, std::slice::from_ref(&place), at)?;
                let a = match point {
                    Some(p) => sse_record::holdings::who_holds_point(
                        &place, &p.frame, p.xy, &live, &view, &rules, &world,
                    ),
                    None => sse_record::holdings::who_holds(&place, &live, &view, &rules, &world),
                };
                Response::WhoHeld {
                    answer: serde_json::to_value(&a).expect("plain"),
                }
            }
            Request::HoldingsIn {
                bounds,
                layer,
                at_s,
                audience,
                according_to,
                history,
            } => {
                let rules = self.observe.layers.rules(&layer)?;
                let u = self.universe()?;
                let bounds = in_universe(&u.root, &bounds)?;
                let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
                let live = sse_record::holdings::holdings_at(u.record.events(), &layer, at);
                let view = sse_record::holdings::View {
                    audience: audience.unwrap_or_else(|| "gm".into()),
                    according_to,
                };
                let world = territory_world(u, &live, std::slice::from_ref(&bounds), at)?;
                let holdings =
                    sse_record::holdings::holdings_in(&bounds, &live, &view, &rules, &world)
                        .iter()
                        .map(|a| serde_json::to_value(a).expect("plain"))
                        .collect();
                let changes = if history.unwrap_or(false) {
                    sse_record::holdings::history(u.record.events(), &layer, at)
                        .into_iter()
                        .filter(|h| bounds.contains(&h.place) && h.visible_to(&view.audience))
                        .map(|h| serde_json::to_value(&h).expect("plain"))
                        .collect()
                } else {
                    vec![]
                };
                Response::HoldingsListed {
                    layer,
                    holdings,
                    changes,
                }
            }
            Request::SetLink {
                id,
                a,
                b,
                name,
                kind,
                one_way,
                nav,
                tier,
                audience,
                writer,
                reason,
                source,
                withdraw,
                at_s,
            } => {
                let u = self.universe()?;
                let (a, b) = (in_universe(&u.root, &a)?, in_universe(&u.root, &b)?);
                let bad = |m: String| err("bad_link", m);
                if let Some(n) = &nav {
                    voyage::nav_part(n).map_err(bad)?;
                }
                let audience: sse_record::Audience = match audience {
                    None => sse_record::Audience::gm(),
                    Some(v) => serde_json::from_value(v).map_err(|e| {
                        bad(format!("audience: \"everyone\", \"gm\" or a list ({e})"))
                    })?,
                };
                let writer = writer.unwrap_or_else(|| "gm".into());
                let d = sse_record::links::LinkDraft {
                    root: u.root.clone(),
                    id,
                    a,
                    b,
                    name: name.unwrap_or_default(),
                    kind: kind.unwrap_or_default(),
                    one_way: one_way.unwrap_or(false),
                    nav: nav.map(|n| n.to_string()),
                    tier,
                    audience,
                    writer: writer.clone(),
                    reason,
                    source,
                    withdraw: withdraw.unwrap_or(false),
                };
                let (link, ev) = sse_record::links::set_link(
                    &mut u.record,
                    &d,
                    UniverseTime::seconds(at_s),
                    &Publisher::new(&writer, "set_link", "1"),
                )
                .map_err(record_err)?;
                let rec =
                    sse_record::links::history(u.record.events(), UniverseTime::seconds(i64::MAX))
                        .into_iter()
                        .find(|l| l.event == ev.hex());
                Response::LinkSet {
                    link: link.to_string(),
                    event_id: ev.hex(),
                    record: rec
                        .as_ref()
                        .map(voyage::link_json)
                        .unwrap_or(serde_json::Value::Null),
                    record_hash: record_hash(u),
                }
            }
            Request::LinksIn {
                bounds,
                at_s,
                audience,
                history,
            } => {
                let u = self.universe()?;
                let bounds = match bounds {
                    Some(b) => in_universe(&u.root, &b)?,
                    None => u.root.clone(),
                };
                let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
                let audience = audience.unwrap_or_else(|| "gm".into());
                let all = if history.unwrap_or(false) {
                    sse_record::links::history(u.record.events(), at)
                        .into_iter()
                        .filter(|l| l.visible_to(&audience))
                        .collect()
                } else {
                    sse_record::links::links_at(u.record.events(), at, &audience)
                };
                Response::LinksListed {
                    links: all
                        .iter()
                        .filter(|l| bounds.contains(&l.a) || bounds.contains(&l.b))
                        .map(voyage::link_json)
                        .collect(),
                }
            }
            Request::SetLight {
                parent,
                id,
                kind,
                name,
                flux_lm,
                beam_deg,
                colour_k,
                spread_m,
                at,
                aim,
                on,
                audience,
                writer,
                reason,
                source,
                withdraw,
                at_s,
            } => {
                let u = self.universe()?;
                let parent = in_universe(&u.root, &parent)?;
                let bad = |m: String| err("bad_light", m);
                let at: sse_record::lights::LightAt = serde_json::from_value(at).map_err(|e| {
                    bad(format!(
                        "at: {{lat_deg, lon_deg, up_m}} on the ground or {{x_m, y_m, z_m}} in the parent's frame ({e})"
                    ))
                })?;
                let aim: Option<sse_record::lights::LightAim> = match aim {
                    None => None,
                    Some(v) => Some(
                        serde_json::from_value(v)
                            .map_err(|e| bad(format!("aim: {{az_deg, el_deg}} ({e})")))?,
                    ),
                };
                let audience: sse_record::Audience = match audience {
                    None => sse_record::Audience::gm(),
                    Some(v) => serde_json::from_value(v).map_err(|e| {
                        bad(format!("audience: \"everyone\", \"gm\" or a list ({e})"))
                    })?,
                };
                let writer = writer.unwrap_or_else(|| "gm".into());
                let d = sse_record::lights::LightDraft {
                    parent,
                    id,
                    kind: kind.unwrap_or_default(),
                    name: name.unwrap_or_default(),
                    flux_lm,
                    beam_deg: beam_deg.unwrap_or(180.0),
                    colour_k,
                    spread_m: spread_m.unwrap_or(0.0),
                    at,
                    aim,
                    on: on.unwrap_or(true),
                    audience,
                    writer: writer.clone(),
                    reason,
                    source,
                    withdraw: withdraw.unwrap_or(false),
                };
                let (light, ev) = sse_record::lights::set_light(
                    &mut u.record,
                    &d,
                    UniverseTime::seconds(at_s),
                    &Publisher::new(&writer, "set_light", "1"),
                )
                .map_err(record_err)?;
                let rec =
                    sse_record::lights::history(u.record.events(), UniverseTime::seconds(i64::MAX))
                        .into_iter()
                        .find(|l| l.event == ev.hex());
                Response::LightSet {
                    light: light.to_string(),
                    event_id: ev.hex(),
                    record: rec
                        .and_then(|r| serde_json::to_value(r).ok())
                        .unwrap_or(serde_json::Value::Null),
                    record_hash: record_hash(u),
                }
            }
            Request::LightsIn {
                bounds,
                at_s,
                audience,
                history,
            } => {
                let u = self.universe()?;
                let bounds = match bounds {
                    Some(b) => in_universe(&u.root, &b)?,
                    None => u.root.clone(),
                };
                let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
                let audience = audience.unwrap_or_else(|| "gm".into());
                let all: Vec<_> = if history.unwrap_or(false) {
                    sse_record::lights::history(u.record.events(), at)
                        .into_iter()
                        .filter(|l| bounds.contains(&l.parent) && l.visible_to(&audience))
                        .collect()
                } else {
                    sse_record::lights::lights_at(u.record.events(), at, &bounds, &audience)
                };
                Response::LightsListed {
                    lights: all
                        .iter()
                        .filter_map(|l| serde_json::to_value(l).ok())
                        .collect(),
                }
            }
            Request::SetTech {
                holder,
                level,
                gain,
                lose,
                writer,
                reason,
                at_s,
            } => {
                let known = |ids: &[String]| -> Result<(), Response> {
                    match ids
                        .iter()
                        .find(|i| !self.observe.tech.advances.contains_key(*i))
                    {
                        Some(i) => Err(err(
                            "bad_tech",
                            format!("no advance {i:?} on the stack (provides.other.tech.advances)"),
                        )),
                        None => Ok(()),
                    }
                };
                let gain = gain.unwrap_or_default();
                let lose = lose.unwrap_or_default();
                known(&gain)?;
                known(&lose)?;
                if let (Some(l), Some(lad)) = (level, self.observe.tech.ladder.as_ref()) {
                    if !lad.levels.iter().any(|x| x.n == l) {
                        return Err(err(
                            "bad_tech",
                            format!("level {l} is not on the {} ladder", lad.id),
                        ));
                    }
                }
                let u = self.universe()?;
                let holder = tech_holder(u, &holder)?;
                let writer = writer.unwrap_or_else(|| "gm".into());
                let d = sse_record::tech::TechDraft {
                    holder,
                    level,
                    gain,
                    lose,
                    writer: writer.clone(),
                    reason,
                };
                let id = sse_record::tech::set_tech(
                    &mut u.record,
                    &d,
                    UniverseTime::seconds(at_s),
                    &Publisher::new(&writer, "tech", "1"),
                )
                .map_err(record_err)?;
                Response::TechSet {
                    change_id: id.hex(),
                    record_hash: record_hash(u),
                }
            }
            Request::TechOf { holder, at_s } => {
                let t = self.observe.tech.clone();
                let u = self.universe()?;
                let h = tech_holder(u, &holder)?;
                let of = sse_record::tech::tech_of(
                    u.record.events(),
                    &h,
                    UniverseTime::seconds(at_s.unwrap_or(i64::MAX)),
                );
                let mut j = serde_json::to_value(&of).expect("plain");
                j["holds"] = serde_json::json!(t
                    .advances
                    .values()
                    .filter(|a| t.holds(&of, a))
                    .map(|a| a.id.clone())
                    .collect::<Vec<_>>());
                Response::TechRead {
                    holder: h.to_string(),
                    tech: j,
                }
            }
            Request::TechReading {
                holder,
                parts,
                at_s,
            } => {
                let t = self.observe.tech.clone();
                let parts: Vec<tech::PartNeed> = parts
                    .into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
                    .map_err(|e| {
                        err(
                            "bad_tech",
                            format!("parts are {{part, needs: {{figure: value}}}} ({e})"),
                        )
                    })?;
                let u = self.universe()?;
                let h = tech_holder(u, &holder)?;
                let of = sse_record::tech::tech_of(
                    u.record.events(),
                    &h,
                    UniverseTime::seconds(at_s.unwrap_or(i64::MAX)),
                );
                let reading = tech::reading(&t, &of, &parts).map_err(|e| err("bad_tech", e))?;
                Response::TechAvailability {
                    holder: h.to_string(),
                    reading,
                }
            }
            Request::FormationRecord { system } => {
                let u = self.universe()?;
                formation_record::formation_record(&u.chronicle, &u.root, &system)?
            }
            Request::Systems => {
                let u = self.universe()?;
                Response::SystemsListed {
                    systems: adopt::systems_of(&u.chronicle, &u.root),
                }
            }
            Request::Atoms { ids } => {
                let port = |p: &sse_flow::Port| {
                    let mut j = serde_json::json!({
                        "name": p.name, "kind": p.kind, "dim": p.dim.to_string(), "valid": p.valid,
                    });
                    // Logic ports only, so physics atoms list as before.
                    if let Some(s) = &p.shape {
                        j["shape"] = serde_json::json!(s.to_string());
                    }
                    if p.any_dim {
                        j["any_dim"] = serde_json::json!(true);
                    }
                    j
                };
                let mut atoms = Vec::new();
                let mut missing = Vec::new();
                let want: Option<std::collections::BTreeSet<&str>> =
                    ids.as_ref().map(|v| v.iter().map(String::as_str).collect());
                let mut decls: Vec<&sse_flow::AtomDecl> = self.atoms.decls().collect();
                decls.sort_by(|a, b| a.id.cmp(&b.id));
                for d in decls {
                    if want.as_ref().is_some_and(|w| !w.contains(d.id.as_str())) {
                        continue;
                    }
                    atoms.push(serde_json::json!({
                        "id": d.id,
                        "version": d.version,
                        "inputs": d.inputs.iter().map(port).collect::<Vec<_>>(),
                        "outputs": d.outputs.iter().map(port).collect::<Vec<_>>(),
                        "params": d.params.iter().map(|p| serde_json::json!({
                            "name": p.name, "dim": p.dim.to_string(), "default": p.default,
                            "range": p.range, "description": p.description,
                        })).collect::<Vec<_>>(),
                        "cost_class": d.cost_class,
                        "references": d.references,
                        "explain": d.explain,
                    }));
                    if let Some(c) = d.class {
                        let last = atoms.last_mut().expect("just pushed");
                        last["class"] = serde_json::json!(c);
                        if let Some(r) = d.dims {
                            last["dims"] = serde_json::json!(r);
                        }
                    }
                }
                if let Some(w) = &want {
                    for id in w {
                        if !atoms.iter().any(|a| a["id"] == *id) {
                            missing.push(*id);
                        }
                    }
                }
                if !missing.is_empty() {
                    return Err(err(
                        "unknown_atom",
                        format!("no atom {}", missing.join(", ")),
                    ));
                }
                Response::Atoms { atoms }
            }
            Request::ScanToggle {
                address,
                audience,
                at_s,
            } => {
                let a: Address = address
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let campaign = self
                    .observe
                    .setup
                    .as_ref()
                    .ok_or_else(|| {
                        err(
                            "no_data_views",
                            "the pack stack defines no data views (provides.other.observe)",
                        )
                    })?
                    .campaign
                    .clone();
                let u = self.universe()?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                let (id, view) = sse_observe::scan_toggle(
                    &mut u.chronicle,
                    &a,
                    &audience,
                    &campaign,
                    UniverseTime::seconds(at_s),
                    &Publisher::new("gm", "scan", "1"),
                )
                .map_err(|e| err("chronicle", format!("{e}")))?;
                Response::ScanToggled {
                    event_id: id.hex(),
                    view,
                    state_hash: u
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                }
            }
            Request::LookAhead {
                system,
                target_myr,
                settings,
            } => {
                use sse_time::branch as tb;
                let settings: sse_time::epoch::TimeSettings = match settings {
                    Some(v) => serde_json::from_value(v)
                        .map_err(|e| err("bad_settings", format!("time settings: {e}")))?,
                    None => self.time.clone().ok_or_else(|| {
                        err(
                            "no_time_settings",
                            "no pack in the stack provides time settings",
                        )
                    })?,
                };
                let spec: sse_time::epoch::SystemSpec = serde_json::from_value(system)
                    .map_err(|e| err("bad_system", format!("system: {e}")))?;
                let u = self.universe()?;
                let a: Address = spec
                    .system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if !target_myr.is_finite() || target_myr <= spec.age_myr {
                    return Err(err(
                        "bad_target",
                        format!(
                            "target {target_myr} Myr must be after the star's age now ({} Myr)",
                            spec.age_myr
                        ),
                    ));
                }
                let horizon = spec.age_myr + settings.horizon_myr;
                let req = tb::Request::new(spec, settings, target_myr);
                let look = tb::look_ahead(&mut u.chronicle, req, &mut |_| true)
                    .map_err(|e| err("look_ahead", e))?
                    .ok_or_else(|| err("look_ahead", "cancelled"))?;
                let sp = &look.request.system;
                let year = |age: f64| sp.birth_year + sse_core::math::round(age * 1.0e6) as i64;
                let events = look
                    .run
                    .events
                    .iter()
                    .map(|e| FateEvent {
                        kind: e.kind.clone(),
                        age_myr: e.age_myr,
                        year: year(e.age_myr),
                        subjects: e.subjects.clone(),
                        why: e.why.clone(),
                        level: e.level.clone(),
                        plausible_future: e.plausible_future,
                        numbers: e.numbers.clone(),
                    })
                    .collect();
                let snapshots = look
                    .run
                    .snapshots
                    .iter()
                    .map(|s| FateSnapshot {
                        age_myr: s.age_myr,
                        year: year(s.age_myr),
                        star: FateStar {
                            phase: s.star.phase.clone(),
                            luminosity: s.star.luminosity,
                            radius_rsun: s.star.radius_rsun,
                            teff: s.star.teff,
                            mass: s.star.mass,
                            colour: s.star.colour.clone(),
                            rgb: s.star.rgb,
                        },
                        planets: s
                            .planets
                            .iter()
                            .map(|p| FatePlanet {
                                name: p.name.clone(),
                                a_au: p.a_au,
                                e: p.e,
                                i_deg: p.i_deg,
                                engulfed: p.engulfed,
                            })
                            .collect(),
                    })
                    .collect();
                let id = look.branch.hex();
                let label = u
                    .chronicle
                    .branch_info(&look.branch)
                    .map(|b| b.label.clone())
                    .unwrap_or_default();
                let r = Response::LookedAhead {
                    branch: id.clone(),
                    label,
                    system: sp.system.clone(),
                    now_myr: sp.age_myr,
                    target_myr,
                    birth_year: sp.birth_year,
                    horizon_myr: horizon,
                    events,
                    snapshots,
                    work_units: u32::try_from(look.run.work).unwrap_or(u32::MAX),
                };
                u.branches.insert(id.clone(), look.branch);
                u.looks.insert(id, look);
                r
            }
            Request::CommitLookAhead {
                branch,
                accept,
                composition,
                move_now_myr,
                write_back,
            } => {
                let mode = match accept.as_deref() {
                    Some(m @ ("campaign_now" | "system_age")) => Some(m.to_string()),
                    Some(other) => {
                        return Err(err(
                            "bad_accept",
                            format!("accept {other:?}: campaign_now or system_age"),
                        ))
                    }
                    None => move_now_myr.map(|_| "system_age".to_string()),
                };
                let u = self.universe()?;
                let mut look = u.looks.remove(&branch).ok_or_else(|| {
                    err(
                        "unknown_branch",
                        format!("{branch} is not an open look-ahead"),
                    )
                })?;
                u.branches.remove(&branch);
                let sp = look.request.system.clone();
                let target = move_now_myr.unwrap_or(look.request.target_myr);
                if mode.is_some() && (!target.is_finite() || target < sp.age_myr) {
                    return Err(err(
                        "bad_target",
                        format!(
                            "move to {target} Myr: before the star's age now ({} Myr)",
                            sp.age_myr
                        ),
                    ));
                }
                let delta = target - sp.age_myr;
                if mode.as_deref() == Some("system_age") {
                    // Run the same future again from a birth moved earlier, so
                    // its events fall before today; the first branch goes.
                    u.chronicle
                        .discard(&look.branch)
                        .map_err(|e| err("chronicle", format!("{e}")))?;
                    let mut sp2 = sp.clone();
                    sp2.birth_year -= sse_core::math::round(delta * 1.0e6) as i64;
                    let req = sse_time::branch::Request::new(
                        sp2,
                        look.request.settings.clone(),
                        look.request.target_myr,
                    );
                    look = sse_time::branch::look_ahead(&mut u.chronicle, req, &mut |_| true)
                        .map_err(|e| err("look_ahead", e))?
                        .ok_or_else(|| err("look_ahead", "cancelled"))?;
                }
                let id = sse_time::branch::commit(&mut u.chronicle, &look, None)
                    .map_err(|e| err("chronicle", e))?;
                let mut aged = None;
                if write_back.unwrap_or(false) {
                    if let Some((e, age)) =
                        adopt::aged_event(&u.chronicle, &look, mode.as_ref().map(|_| target), id)?
                    {
                        let eid = u
                            .chronicle
                            .append(e)
                            .map_err(|e| err("chronicle", format!("{e}")))?;
                        aged = Some((eid.hex(), age));
                    }
                }
                let mut campaign_now_s = None;
                let mut system_age = None;
                match mode.as_deref() {
                    Some("campaign_now") => {
                        let root = u.root.clone();
                        let last = match clock::campaign_span_s(&u.chronicle) {
                            Some((_, last)) => last,
                            None => {
                                // The clock starts here: its first reading is the epoch.
                                let e = orbits::campaign_now_event(&u.chronicle, &root, 0)?;
                                u.chronicle
                                    .append(e)
                                    .map_err(|e| err("chronicle", format!("{e}")))?;
                                0
                            }
                        };
                        // Whole years, as look-ahead dates are.
                        let at = last + sse_core::math::round(delta * 1.0e6) as i64 * 31_557_600;
                        let e = orbits::campaign_now_event(&u.chronicle, &root, at)?;
                        u.chronicle
                            .append(e)
                            .map_err(|e| err("chronicle", format!("{e}")))?;
                        campaign_now_s = Some(at);
                    }
                    Some(_) => {
                        let a: Address = sp
                            .system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let r = self.set_system_age(
                            &a,
                            target,
                            composition.as_deref(),
                            vec![id],
                            Some(sp.clone()),
                        )?;
                        system_age = Some(serde_json::to_value(&r).expect("plain data"));
                    }
                    None => {}
                }
                let u = self.universe()?;
                Response::Committed {
                    aged_event: aged.as_ref().map(|a| a.0.clone()),
                    aged_at_myr: aged.map(|a| a.1),
                    event_id: id.hex(),
                    state_hash: u
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                    campaign_now_s,
                    system_age,
                }
            }
            Request::SetSystemAge {
                system,
                age_myr,
                composition,
            } => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                self.set_system_age(&a, age_myr, composition.as_deref(), vec![], None)?
            }
            Request::Grant {
                address,
                audience,
                view,
                default,
                at_s,
            } => {
                let a: Address = address
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let setup = self.observe.setup.as_ref().ok_or_else(|| {
                    err(
                        "no_data_views",
                        "the pack stack defines no data views (provides.other.observe)",
                    )
                })?;
                if let Some(v) = &view {
                    if v != sse_observe::GM_ONLY_VIEW && !setup.views.iter().any(|d| &d.id == v) {
                        return Err(err("unknown_view", format!("no data view {v:?}")));
                    }
                }
                let campaign = setup.campaign.clone();
                let default = default.unwrap_or(false);
                let u = self.universe()?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                if default && a != u.root {
                    return Err(err(
                        "bad_address",
                        format!(
                            "a starting view is granted on the universe root {}, not {a}",
                            u.root
                        ),
                    ));
                }
                let at = UniverseTime::seconds(at_s);
                let id = sse_observe::grant(
                    &mut u.chronicle,
                    &a,
                    &audience,
                    view.as_deref(),
                    default,
                    at,
                    &Publisher::new("gm", "grant", "1"),
                )
                .map_err(|e| err("chronicle", format!("{e}")))?;
                let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                Response::Granted {
                    event_id: id.hex(),
                    view: sse_observe::effective_view(&state, &a, &audience, &campaign),
                    state_hash: state.hash().hex(),
                }
            }
            Request::KnownTo {
                address,
                field,
                at_s,
            } => self.known_to(&address, field.as_deref(), at_s)?,
            Request::SetKnown {
                address,
                audience,
                landmark,
                field,
                scope,
                from_s,
                at_s,
            } => self.set_known(
                &address,
                &audience,
                landmark.as_deref(),
                field.as_deref(),
                scope.as_ref(),
                from_s,
                at_s,
            )?,
            Request::UndoKnown { undo, at_s } => self.undo_known(&undo, at_s)?,
            Request::KnownIn { bounds, at_s } => self.known_in(&bounds, at_s)?,
            Request::RulesStep { at_s } => {
                let (rules, reg) = (self.observe.triggers.clone(), self.observe.record.clone());
                let tpl = self.observe.templates.clone();
                let campaign = self.observe.setup.as_ref().map(|s| s.campaign.clone());
                let u = self.universe()?;
                let root = u.root.clone();
                let report = rules
                    .step(
                        &mut sse_trigger::Gate {
                            universe: &mut u.chronicle,
                            record: &mut u.record,
                            registry: &reg,
                            campaign: campaign.as_ref(),
                            root: &root,
                            templates: &tpl,
                        },
                        at_s,
                    )
                    .map_err(|e| err("rules", e))?;
                Response::RulesStepped {
                    report: serde_json::to_value(&report).expect("plain"),
                    state_hash: latest_hash(&u.chronicle),
                    record_hash: record_hash(u),
                }
            }
            Request::RulesPending => {
                let u = self.universe()?;
                Response::RulesPending {
                    proposals: sse_trigger::Rules::pending(&u.record)
                        .iter()
                        .map(|p| serde_json::to_value(p).expect("plain"))
                        .collect(),
                }
            }
            Request::RulesDecide {
                proposal,
                approve,
                at_s,
            } => {
                let (rules, reg) = (self.observe.triggers.clone(), self.observe.record.clone());
                let tpl = self.observe.templates.clone();
                let campaign = self.observe.setup.as_ref().map(|s| s.campaign.clone());
                let u = self.universe()?;
                let root = u.root.clone();
                let written = rules
                    .decide(
                        &mut sse_trigger::Gate {
                            universe: &mut u.chronicle,
                            record: &mut u.record,
                            registry: &reg,
                            campaign: campaign.as_ref(),
                            root: &root,
                            templates: &tpl,
                        },
                        &proposal,
                        approve,
                        at_s,
                    )
                    .map_err(|e| err("rules", e))?;
                Response::RulesDecided {
                    written: written
                        .iter()
                        .map(|w| serde_json::to_value(w).expect("plain"))
                        .collect(),
                    state_hash: latest_hash(&u.chronicle),
                    record_hash: record_hash(u),
                }
            }
            Request::RulesPolicy {
                rule,
                approval,
                at_s,
            } => {
                let approval: sse_trigger::Approval = serde_json::from_value(approval)
                    .map_err(|e| err("rules", format!("approval: {e}")))?;
                let (rules, reg) = (self.observe.triggers.clone(), self.observe.record.clone());
                let tpl = self.observe.templates.clone();
                let u = self.universe()?;
                let root = u.root.clone();
                let id = rules
                    .set_policy(
                        &mut sse_trigger::Gate {
                            universe: &mut u.chronicle,
                            record: &mut u.record,
                            registry: &reg,
                            campaign: None,
                            root: &root,
                            templates: &tpl,
                        },
                        &rule,
                        &approval,
                        at_s,
                    )
                    .map_err(|e| err("rules", e))?;
                Response::RulesPolicySet {
                    event_id: id.hex(),
                    record_hash: record_hash(u),
                }
            }
            Request::Rules => {
                let rules = self.observe.triggers.clone();
                let u = self.universe()?;
                Response::RulesListed {
                    rules: rules.listing(&u.record),
                    trail: sse_trigger::trail(&u.record),
                }
            }
            Request::Intents => {
                let reg = self.observe.intents.clone();
                let kinds = serde_json::to_value(&reg.kinds).expect("plain");
                let (seats, pending) = match self.universe.as_ref() {
                    Some(u) => (
                        serde_json::to_value(sse_trigger::intents::seats(&reg, &u.record))
                            .expect("plain"),
                        serde_json::to_value(sse_trigger::intents::pending(&u.record))
                            .expect("plain"),
                    ),
                    None => (serde_json::json!([]), serde_json::json!([])),
                };
                Response::IntentsListed {
                    kinds: arr(kinds),
                    seats: arr(seats),
                    pending: arr(pending),
                }
            }
            Request::SetSeats { seats, at_s } => {
                let reg = self.observe.intents.clone();
                let seats: Vec<sse_trigger::intents::Seat> =
                    serde_json::from_value(serde_json::Value::Array(seats))
                        .map_err(|e| err("bad_seats", e.to_string()))?;
                let u = self.universe()?;
                let id =
                    sse_trigger::intents::set_seats(&reg, &mut u.record, &u.root, &seats, at_s)
                        .map_err(|e| err("bad_seats", e))?;
                Response::SeatsSet {
                    event_id: id.hex(),
                    record_hash: record_hash(u),
                }
            }
            Request::SendIntent {
                seat,
                intent,
                at_s,
                check_only,
            } => {
                use sse_trigger::intents as si;
                let reg = self.observe.intents.clone();
                let u = self.universe()?;
                let s = si::seats(&reg, &u.record)
                    .into_iter()
                    .find(|x| x.id == seat)
                    .ok_or_else(|| err("unknown_seat", format!("no seat {seat}")))?;
                let valid = si::validity(&reg, &intent, &u.chronicle, &u.record, &u.root, at_s);
                let decision = si::decide(&reg, &s, &intent, valid);
                if check_only.unwrap_or(false) {
                    return Ok(Response::IntentSent {
                        decision: serde_json::to_value(&decision).expect("plain"),
                        applied_by: None,
                        proposal: None,
                        applied: None,
                    });
                }
                match decision {
                    si::Decision::Refuse { .. } => Response::IntentSent {
                        decision: serde_json::to_value(&decision).expect("plain"),
                        applied_by: None,
                        proposal: None,
                        applied: None,
                    },
                    si::Decision::AskGm => {
                        let root = u.root.clone();
                        let id = si::propose(&reg, &mut u.record, &root, &s, &intent, at_s)
                            .map_err(|e| err("chronicle", e))?;
                        Response::IntentSent {
                            decision: serde_json::to_value(&decision).expect("plain"),
                            applied_by: None,
                            proposal: Some(id.hex()),
                            applied: None,
                        }
                    }
                    si::Decision::Apply => {
                        let (by, applied) = self.apply_intent(&s.id, &intent, at_s, vec![])?;
                        Response::IntentSent {
                            decision: serde_json::to_value(&decision).expect("plain"),
                            applied_by: Some(by),
                            proposal: None,
                            applied,
                        }
                    }
                }
            }
            Request::IntentDecide {
                proposal,
                approve,
                at_s,
            } => {
                let u = self.universe()?;
                let at = at_s.unwrap_or(i64::MIN);
                let (p, id) = sse_trigger::intents::answer(&mut u.record, &proposal, approve, at)
                    .map_err(|e| err("unknown_proposal", e))?;
                let at = at_s.unwrap_or(p.at_s);
                let (applied_by, applied) = if approve {
                    let (by, a) = self.apply_intent(&p.seat, &p.intent, at, vec![id])?;
                    (Some(by), a)
                } else {
                    (None, None)
                };
                Response::IntentDecided {
                    event_id: id.hex(),
                    seat: p.seat,
                    intent: p.intent,
                    applied_by,
                    applied,
                }
            }
            Request::Templates => Response::TemplatesListed {
                templates: arr(
                    serde_json::to_value(&self.observe.templates.templates).expect("plain")
                ),
            },
            Request::Create {
                template,
                under,
                key,
                name,
                at_s,
            } => {
                let t = self
                    .observe
                    .templates
                    .get(&template)
                    .ok_or_else(|| err("unknown_template", format!("no template {template}")))?
                    .clone();
                let reg = self.observe.record.clone();
                let u = self.universe()?;
                let under = in_universe(&u.root, &under)?;
                let (c, _) = sse_trigger::templates::create(
                    &mut u.chronicle,
                    &mut u.record,
                    &reg,
                    &u.root,
                    &t,
                    &under,
                    key.as_deref(),
                    name.as_deref(),
                    UniverseTime::seconds(at_s),
                    vec![],
                )
                .map_err(|e| err("create_refused", e))?;
                Response::Created {
                    address: c.address,
                    event_id: c.event,
                    kept: c.kept,
                    state_hash: latest_hash(&u.chronicle),
                    record_hash: record_hash(u),
                }
            }
            Request::Retire {
                address,
                reason,
                at_s,
            } => {
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let id = sse_trigger::templates::retire(
                    &mut u.chronicle,
                    &a,
                    reason.as_deref(),
                    UniverseTime::seconds(at_s),
                    &Publisher::new("gm", "retire", "1"),
                )
                .map_err(|e| err("retire_refused", e))?;
                Response::Retired {
                    event_id: id.hex(),
                    state_hash: latest_hash(&u.chronicle),
                }
            }
            Request::PreviewTree {
                system,
                at_s,
                edits,
            } => {
                const EDIT_OPS: [&str; 5] = [
                    "set_authored",
                    "set_authored_batch",
                    "rehost",
                    "withdraw",
                    "restore",
                ];
                let reqs: Vec<Request> = edits
                    .iter()
                    .enumerate()
                    .map(|(i, e)| {
                        let op = e["op"].as_str().unwrap_or("");
                        if !EDIT_OPS.contains(&op) {
                            return Err(err(
                                "bad_request",
                                format!(
                                    "edit {i}: {op:?} is not an edit a tree can preview ({})",
                                    EDIT_OPS.join(", ")
                                ),
                            ));
                        }
                        serde_json::from_value(e.clone())
                            .map_err(|x| err("bad_request", format!("edit {i}: {x}")))
                    })
                    .collect::<Result<_, _>>()?;
                let (root, seed) = {
                    let u = self.universe()?;
                    (u.root.clone(), u.seed)
                };
                let a = in_universe(&root, &system)?;
                let read = |k: &mut Kernel| -> Result<serde_json::Value, Response> {
                    let u = k.universe()?;
                    let mut st = u.chronicle.state_at(UniverseTime::seconds(at_s));
                    withdraw::drop_withdrawn(&mut st.facts);
                    Ok(tree::tree(&st, &a, at_s, Some(&seed)))
                };
                let before = read(self)?;
                let saved = self.universe.clone();
                let mut failed = None;
                for (i, r) in reqs.into_iter().enumerate() {
                    if let Response::Error { code, message } = self.handle(r) {
                        failed = Some(err(&code, format!("edit {i}: {message}")));
                        break;
                    }
                }
                let after = if failed.is_none() {
                    read(self)
                } else {
                    Ok(serde_json::Value::Null)
                };
                self.universe = saved;
                if let Some(e) = failed {
                    return Err(e);
                }
                let after = after?;
                Response::TreePreviewed {
                    changed: tree::changed(&before, &after),
                    before,
                    after,
                }
            }
            Request::Rehost {
                address,
                to,
                keep,
                at_s,
            } => {
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let h = in_universe(&u.root, &to)?;
                let system = a
                    .segments()
                    .iter()
                    .position(|s| s.kind() == "sys")
                    .and_then(|i| {
                        let mut x = Some(a.clone());
                        while let Some(y) = x.clone() {
                            if y.segments().len() == i + 1 {
                                return Some(y);
                            }
                            x = y.parent();
                        }
                        None
                    })
                    .ok_or_else(|| err("bad_address", format!("{a} is not in a system")))?;
                let mut st = u.chronicle.state_at(UniverseTime::seconds(at_s));
                withdraw::drop_withdrawn(&mut st.facts);
                let facts: BTreeMap<Address, BTreeMap<String, Value>> = st
                    .facts
                    .iter()
                    .filter(|(x, _)| system.contains(x))
                    .map(|(x, r)| (x.clone(), r.clone()))
                    .collect();
                let row = orbits::rehost(
                    &facts,
                    &system,
                    &a,
                    &h,
                    at_s,
                    Some(&u.seed),
                    keep.unwrap_or(orbits::Keep::Tidy),
                )
                .map_err(|m| err("rehost_refused", m))?;
                let set: BTreeMap<Address, BTreeMap<String, Value>> = [(a.clone(), row)].into();
                let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                hosts_ok(&latest.facts, &set).map_err(|m| err("bad_host", m))?;
                let t = UniverseTime::seconds(at_s);
                let ev = Event::new(EventBody {
                    kind: kinds::AUTHORED_SET.into(),
                    subject: vec![a.clone()],
                    occurred_at: t,
                    activated_at: t,
                    recognised_at: u.chronicle.next_stamp(),
                    causes: vec![],
                    payload: Payload {
                        set,
                        ..Default::default()
                    },
                    evidence: Evidence::Authored,
                    publisher: Publisher::new("gm", "rehost", "1"),
                })
                .map_err(|e| err("bad_event", format!("{e}")))?;
                let id = u
                    .chronicle
                    .append(ev)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                Response::Authored {
                    event_id: id.hex(),
                    affected: vec![a.to_string()],
                    state_hash: latest_hash(&u.chronicle),
                    declared_tag: None,
                }
            }
            Request::SplitConstruct {
                address,
                key,
                name,
                parts,
                mass_kg,
                at_s,
            } => {
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let (child, id) = sse_trigger::split::split(
                    &mut u.chronicle,
                    &u.root,
                    &sse_trigger::split::SplitAsk {
                        address: &a,
                        key: key.as_deref(),
                        name: name.as_deref(),
                        parts: parts.as_deref().unwrap_or(&[]),
                        mass_kg,
                        at: UniverseTime::seconds(at_s),
                    },
                    &Publisher::new("gm", "split", "1"),
                )
                .map_err(|e| err("split_refused", e))?;
                Response::ConstructSplit {
                    address: child.to_string(),
                    event_id: id.hex(),
                    state_hash: latest_hash(&u.chronicle),
                }
            }
            Request::JoinConstructs {
                address,
                with,
                how,
                at_s,
            } => {
                let how = how.unwrap_or(sse_trigger::split::How::Dock);
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let w = in_universe(&u.root, &with)?;
                let id = sse_trigger::split::join(
                    &mut u.chronicle,
                    &u.root,
                    &a,
                    &w,
                    how,
                    UniverseTime::seconds(at_s),
                    &Publisher::new("gm", "join", "1"),
                )
                .map_err(|e| err("join_refused", e))?;
                Response::ConstructsJoined {
                    how: serde_json::to_value(how)
                        .ok()
                        .and_then(|v| v.as_str().map(str::to_string))
                        .unwrap_or_default(),
                    event_id: id.hex(),
                    state_hash: latest_hash(&u.chronicle),
                }
            }
            Request::MountConstruct {
                address,
                on,
                place,
                port,
                own_port,
                bay,
                along_m,
                clock_deg,
                stand_off_m,
                bond,
                lines,
                push_m_s,
                authored,
                fixture,
                nav,
                system,
                at_s,
            } => {
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let h = in_universe(&u.root, &on)?;
                let at = UniverseTime::seconds(at_s);
                let eph = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let mut log_notes = vec![];
                flights::check_capture(
                    &u.record,
                    &u.root,
                    &h,
                    &a,
                    at_s,
                    eph.as_ref()
                        .map(|s| s as &dyn sse_nav::flightlog::Ephemeris),
                    authored.unwrap_or(false),
                    &mut log_notes,
                )?;
                let d = sse_trigger::mount::mount(
                    &mut u.chronicle,
                    &u.root,
                    &sse_trigger::mount::MountAsk {
                        carried: &a,
                        carrier: &h,
                        place: Some(place),
                        port: port.as_deref(),
                        own_port: own_port.as_deref(),
                        bay: bay.as_deref(),
                        along_m,
                        clock_deg,
                        stand_off_m,
                        bond,
                        lines: lines.as_deref().unwrap_or(&[]),
                        push_m_s,
                        at,
                    },
                    &Publisher::new("gm", "mount", "1"),
                )
                .map_err(|e| err("mount_refused", e))?;
                let root = u.root.clone();
                let logged = flights::on_capture(
                    &mut u.record,
                    &root,
                    &h,
                    &a,
                    d.mount.place.word(),
                    d.mount.port.as_deref(),
                    at_s,
                )?;
                let st = u.chronicle.state_at(at);
                let mut notes = d.notes;
                if !logged.is_empty() {
                    notes.extend(log_notes);
                }
                Response::ConstructMounted {
                    address: a.to_string(),
                    mount: d.mount.to_json(),
                    compound: sse_trigger::mount::compound(&st, &d.root).to_json(),
                    notes,
                    logged,
                    event_id: d.event.hex(),
                    state_hash: latest_hash(&u.chronicle),
                }
            }
            Request::ReleaseConstruct {
                address,
                from,
                push_m_s,
                fixture,
                nav,
                system,
                at_s,
            } => {
                let u = self.universe()?;
                let eph = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let a = in_universe(&u.root, &address)?;
                let from = from.map(|f| in_universe(&u.root, &f)).transpose()?;
                let at = UniverseTime::seconds(at_s);
                let d = sse_trigger::mount::release(
                    &mut u.chronicle,
                    &u.root,
                    &a,
                    from.as_ref(),
                    push_m_s,
                    at,
                    &Publisher::new("gm", "release", "1"),
                )
                .map_err(|e| err("release_refused", e))?;
                let root = u.root.clone();
                let carrier: Address = d
                    .mount
                    .on
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let (logged, log_notes) = flights::on_release(
                    &mut u.record,
                    &root,
                    &carrier,
                    &a,
                    d.mount.place.word(),
                    d.mount.push_m_s,
                    at_s,
                    eph.as_ref()
                        .map(|s| s as &dyn sse_nav::flightlog::Ephemeris),
                )?;
                let st = u.chronicle.state_at(at);
                let mut notes = d.notes;
                if logged.is_empty() {
                    notes.extend(log_notes.into_iter().filter(|n| n.contains("give it")));
                } else {
                    notes.retain(|n| !n.contains("the flight log uses the pack's"));
                    notes.extend(log_notes);
                }
                Response::ConstructReleased {
                    address: a.to_string(),
                    mount: d.mount.to_json(),
                    compound: sse_trigger::mount::compound(&st, &d.root).to_json(),
                    notes,
                    logged,
                    event_id: d.event.hex(),
                    state_hash: latest_hash(&u.chronicle),
                }
            }
            Request::StagingDv {
                stages,
                payload,
                payload_kg,
                at_s,
            } => {
                let u = self.universe()?;
                budgets::staging_dv(u, &stages, payload.as_deref(), payload_kg, at_s)?
            }
            Request::TransferPropellant {
                from,
                to,
                t,
                tank,
                writer,
                reason,
                at_s,
            } => {
                let reg = self.observe.record.clone();
                let u = self.universe()?;
                let a = in_universe(&u.root, &from)?;
                let b = in_universe(&u.root, &to)?;
                budgets::transfer_propellant(
                    u,
                    &reg,
                    &a,
                    &b,
                    t,
                    tank.as_deref(),
                    writer,
                    reason,
                    at_s,
                )?
            }
            Request::Sift {
                sifters,
                audience,
                scope,
                at_s,
            } => self.sift(sifters, audience, scope, at_s.unwrap_or(i64::MAX))?,
            Request::ClassifyPreview {
                packs,
                scheme,
                scope,
                at_s,
            } => self.classify_preview(packs, scheme, scope, at_s)?,
            Request::ClassSample { packs, classes } => self.class_sample(packs, classes)?,
            Request::LabGiants {
                base,
                base_age_myr,
                cells,
            } => lab_giant::lab_giants(base, base_age_myr, cells)?,
            Request::ElementsIn {
                address,
                semi_major_axis_m,
                eccentricity,
                inclination_rad,
                ascending_node_rad,
                argument_of_periapsis_rad,
                mean_anomaly_at_epoch_rad,
                measured_from,
                centred_on,
                host,
                mass_kg,
                true_on_s,
            } => {
                let num = |v: &serde_json::Value, k: &str| v.get(k).and_then(|x| x.as_f64());
                let frame = match &measured_from {
                    None => None,
                    Some(serde_json::Value::String(s)) if s == "system" => None,
                    Some(v @ serde_json::Value::Object(_)) => {
                        let (Some(lon), Some(lat)) =
                            (num(v, "pole_lon_rad"), num(v, "pole_lat_rad"))
                        else {
                            return Err(err(
                                "bad_request",
                                "measured_from needs pole_lon_rad and pole_lat_rad",
                            ));
                        };
                        Some(conventions::plane(
                            lon,
                            lat,
                            num(v, "zero_lon_rad").unwrap_or(0.0),
                        )?)
                    }
                    Some(other) => {
                        return Err(err(
                            "bad_request",
                            format!("measured_from: \"system\" or a plane's pole, not {other}"),
                        ))
                    }
                };
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let shared = match centred_on.as_deref().unwrap_or("parent") {
                    "parent" => None,
                    "shared" => {
                        let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                        let row = st.facts.get(&a);
                        let host = host
                            .or_else(|| {
                                row.and_then(|r| r.get("orbit.host"))
                                    .and_then(|v| match v {
                                        Value::Text(t) => Some(t.clone()),
                                        _ => None,
                                    })
                            })
                            .ok_or_else(|| err("bad_request", "centred on the shared centre needs the host (host, or orbit.host in the record)"))?;
                        let h = in_universe(&u.root, &host)?;
                        let mass_of =
                            |x: &Address| match st.facts.get(x).and_then(|r| r.get("body.mass")) {
                                Some(Value::Float(f)) => Some(*f),
                                Some(Value::Int(i)) => Some(*i as f64),
                                _ => None,
                            };
                        let hm = mass_of(&h).ok_or_else(|| {
                            err("bad_request", format!("{h} has no mass in the record"))
                        })?;
                        let own = mass_kg.or_else(|| mass_of(&a)).ok_or_else(|| {
                            err("bad_request", format!("{a} has no mass: give mass_kg"))
                        })?;
                        Some((hm, own))
                    }
                    other => {
                        return Err(err(
                            "bad_request",
                            format!("centred_on: parent or shared, not {other:?}"),
                        ))
                    }
                };
                if semi_major_axis_m.is_nan()
                    || semi_major_axis_m <= 0.0
                    || !(0.0..1.0).contains(&eccentricity)
                {
                    return Err(err("bad_request", "an orbit needs a > 0 and 0 <= e < 1"));
                }
                Response::ElementsConverted {
                    address: a.to_string(),
                    elements: conventions::convert(
                        &a.to_string(),
                        conventions::Typed {
                            a_m: semi_major_axis_m,
                            e: eccentricity,
                            i: inclination_rad,
                            node: ascending_node_rad,
                            peri: argument_of_periapsis_rad,
                            mean_anomaly: mean_anomaly_at_epoch_rad,
                        },
                        frame,
                        shared,
                        true_on_s,
                    ),
                }
            }
            Request::Expects {
                system,
                address,
                fields,
                at_s,
            } => sweep::expects(self, system, address, fields, at_s)?,
            Request::Programs { at_s } => {
                let ps = self.observe.programs.clone();
                let u = self.universe()?;
                let running = sse_trigger::programs::running(&u.record, at_s.unwrap_or(i64::MAX));
                Response::ProgramsListed {
                    programs: ps
                        .programs
                        .iter()
                        .map(|p| serde_json::to_value(p).expect("plain"))
                        .collect(),
                    limit: ps.limit as u32,
                    running: running
                        .values()
                        .map(|r| serde_json::to_value(r).expect("plain"))
                        .collect(),
                }
            }
            Request::AttachProgram {
                address,
                program,
                seat,
                at_s,
            } => {
                use sse_trigger::programs as sp;
                let ps = self.observe.programs.clone();
                let reg = self.observe.intents.clone();
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let p = ps.get(&program).ok_or_else(|| {
                    err(
                        "unknown_program",
                        format!("no pack in the stack provides program {program}"),
                    )
                })?;
                sse_trigger::templates::may_run(
                    &u.chronicle,
                    &a,
                    &program,
                    UniverseTime::seconds(at_s),
                )
                .map_err(|e| err("program_refused", e))?;
                let s = sse_trigger::intents::seats(&reg, &u.record)
                    .into_iter()
                    .find(|x| x.id == seat)
                    .ok_or_else(|| err("unknown_seat", format!("no seat {seat}")))?;
                if s.program.as_deref() != Some(program.as_str()) {
                    return Err(err(
                        "program_refused",
                        format!("seat {seat} is not a program seat for {program}"),
                    ));
                }
                let running = sp::running(&u.record, at_s);
                if running.contains_key(&a.to_string()) {
                    return Err(err(
                        "program_refused",
                        format!("{a} already runs a program"),
                    ));
                }
                if running.len() >= ps.limit {
                    return Err(err(
                        "program_limit",
                        format!("the campaign allows {} running programs", ps.limit),
                    ));
                }
                let id = sp::write(
                    &mut u.record,
                    sp::kinds::ATTACHED,
                    &a,
                    at_s,
                    &[
                        ("program", &program),
                        ("seat", &seat),
                        ("state", &p.doc.start),
                    ],
                    &program,
                )
                .map_err(|e| err("chronicle", e))?;
                Response::ProgramAttached {
                    event_id: id.hex(),
                    record_hash: record_hash(u),
                }
            }
            Request::DetachProgram { address, at_s } => {
                use sse_trigger::programs as sp;
                let u = self.universe()?;
                let a = in_universe(&u.root, &address)?;
                let r = sp::running(&u.record, at_s)
                    .remove(&a.to_string())
                    .ok_or_else(|| err("program_refused", format!("{a} runs no program")))?;
                let id = sp::write(
                    &mut u.record,
                    sp::kinds::DETACHED,
                    &a,
                    at_s,
                    &[("program", &r.program)],
                    &r.program,
                )
                .map_err(|e| err("chronicle", e))?;
                Response::ProgramDetached {
                    event_id: id.hex(),
                    record_hash: record_hash(u),
                }
            }
            Request::ProgramsStep { at_s } => self.programs_step(at_s)?,
            Request::ShipPower {
                ship,
                flux_w_m2,
                at_s,
                radiator,
            } => {
                let s = sse_nav::scenario::settings();
                let ship = nav::ship(&s, &ship)?;
                let flux = flux_w_m2.unwrap_or(sse_core::sheet::S_SUN);
                let t = at_s.unwrap_or(0);
                let (l, fitted) = match ship.effective(&self.observe.engines, flux, t) {
                    Some(x) => x,
                    None => (
                        sse_nav::power::ledger(
                            &ship.power,
                            &ship.engines,
                            &ship.loads,
                            &self.observe.engines,
                            sse_nav::power::Conditions {
                                flux_w_m2: flux,
                                t_s: t,
                            },
                        ),
                        ship.clone(),
                    ),
                };
                let mut power = nav::books(&l, &fitted, flux);
                power["ship"] = ship.name.clone().into();
                if let Some(r) = radiator {
                    power["radiators"] = nav::radiators(&l, &r)?;
                }
                Response::ShipPowerIs { power }
            }
            Request::LogFlight {
                construct,
                piece,
                event,
                name,
                about,
                withdraw,
                writer,
                reason,
                at_s,
            } => {
                let reg = self.observe.record.clone();
                let u = self.universe()?;
                let root = u.root.clone();
                let writer = writer.unwrap_or_else(|| "gm".into());
                // CM5: a burn that names its tanks is checked before anything is written.
                let draws = match in_universe(&root, &construct) {
                    Ok(c) => budgets::check_burn(u, &reg, &c, event.as_ref(), &writer)?,
                    Err(_) => None,
                };
                let (event_id, seeded, notes) = flights::write(
                    &mut u.record,
                    flights::Write {
                        root: &root,
                        construct: &construct,
                        piece,
                        event,
                        name,
                        about,
                        withdraw,
                        writer: writer.clone(),
                        reason,
                        at_s,
                    },
                )?;
                let (drawn, burn_event) = match &draws {
                    Some(d) => budgets::take_burn(u, &reg, d, &writer)?,
                    None => (vec![], None),
                };
                Response::FlightLogged {
                    event_id,
                    seeded,
                    notes,
                    drawn,
                    burn_event,
                    record_hash: record_hash(u),
                }
            }
            Request::FlightLog {
                construct,
                at_s,
                where_at,
                fixture,
                nav,
                system,
            } => {
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let c = in_universe(&u.root, &construct)?;
                let (log, es) = flights::assemble(
                    &u.record,
                    &c,
                    UniverseTime::seconds(at_s.unwrap_or(i64::MAX)),
                );
                let at = match where_at {
                    None => None,
                    Some(t) => {
                        let source = match (fixture.as_deref(), nav.as_ref(), system.as_deref()) {
                            (Some(f), None, None) => nav::Source::Fixture(f),
                            (None, Some(n), None) => nav::Source::Inline(n),
                            (None, None, Some(sys)) => {
                                let a = in_universe(&u.root, sys)?;
                                if !u.runs.contains_key(sys) {
                                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                        let (_, run, _) = systems::form(req.into())?;
                                        u.runs.insert(sys.to_string(), run);
                                    }
                                }
                                let (s, _) = nav::nav_system(nav::Source::System {
                                    ch: &u.chronicle,
                                    system: &a,
                                    at_s: None,
                                    run: u.runs.get(sys),
                                    ports: &[],
                                    air: false,
                                })?;
                                return Ok(Response::FlightLogIs {
                                    log: serde_json::to_value(&log).expect("plain"),
                                    entries: es.iter().map(flights::entry_json).collect(),
                                    at: Some(flights::where_at(&u.record, &u.root, &log, t, &s)),
                                });
                            }
                            _ => {
                                return Err(err(
                                    "bad_request",
                                    "where_at needs one of a fixture, a nav system or a universe system",
                                ))
                            }
                        };
                        let (s, _) = nav::nav_system(source)?;
                        Some(flights::where_at(&u.record, &u.root, &log, t, &s))
                    }
                };
                Response::FlightLogIs {
                    log: serde_json::to_value(&log).expect("plain"),
                    entries: es.iter().map(flights::entry_json).collect(),
                    at,
                }
            }
            Request::SolveFlight {
                piece,
                accel_g,
                fixture,
                nav,
                system,
            } => {
                let (s, _) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let (pieces, marks, notes) = flights::solve_one(&piece, &s, accel_g)?;
                Response::FlightSolved {
                    pieces,
                    marks,
                    notes,
                }
            }
            Request::CanFly {
                ship,
                from,
                stops,
                cargo_t,
                depart_s,
                fixture,
                nav,
                system,
                at_s,
            } => {
                let sheet = self.observe.reference.clone();
                let engines = self.observe.engines.clone();
                let verdict = self.with_nav_source(fixture, nav, system, at_s, |source| {
                    nav::can_fly(
                        source,
                        nav::FlyAsk {
                            ship: &ship,
                            from: &from,
                            stops: &stops,
                            cargo_t,
                            depart_s,
                            sheet: &sheet,
                            engines: &engines,
                        },
                    )
                })?;
                Response::FlyVerdict { verdict }
            }
            Request::PlacesFor {
                ship,
                from,
                body,
                known,
                cargo_t,
                depart_s,
                fixture,
                nav,
                system,
                at_s,
                dials,
                window_days,
            } => {
                let sheet = self.observe.reference.clone();
                let engines = self.observe.engines.clone();
                let known = known.unwrap_or_default();
                let places = self.with_nav_source(fixture, nav, system, at_s, |source| {
                    nav::places_for(
                        source,
                        nav::FlyAsk {
                            ship: &ship,
                            from: &from,
                            stops: &[],
                            cargo_t,
                            depart_s,
                            sheet: &sheet,
                            engines: &engines,
                        },
                        &body,
                        &known,
                        dials.as_ref(),
                        window_days,
                    )
                })?;
                Response::PlacesFound { places }
            }
            Request::CommitFlight {
                construct,
                legs,
                accel_g,
                writer,
                at_s,
                fixture,
                nav,
                system,
            } => {
                let (s, _) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let u = self.universe()?;
                let flight = flights::commit(
                    u,
                    &s,
                    flights::Commit {
                        construct: &construct,
                        legs: &legs,
                        accel_g,
                        writer: writer.unwrap_or_else(|| "gm".into()),
                        at_s,
                    },
                )?;
                Response::FlightCommitted {
                    flight,
                    record_hash: record_hash(u),
                }
            }
            Request::ChangeFlight {
                construct,
                change,
                when_s,
                to,
                dry_run,
                writer,
                at_s,
                fixture,
                nav,
                system,
            } => {
                let (s, key) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let u = self.universe()?;
                let result = flights::change(
                    u,
                    &s,
                    key.as_deref(),
                    flights::Change {
                        construct: &construct,
                        change: &change,
                        when_s,
                        to,
                        dry_run: dry_run.unwrap_or(false),
                        writer: writer.unwrap_or_else(|| "gm".into()),
                        at_s,
                    },
                )?;
                Response::FlightChanged {
                    result,
                    record_hash: record_hash(u),
                }
            }
            Request::FlightNow {
                construct,
                at_s,
                fixture,
                nav,
                system,
            } => {
                let (s, key) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let u = self.universe()?;
                let now = flights::now(u, &construct, &s, key.as_deref(), at_s)?;
                Response::FlightNowIs { now }
            }
            Request::FlightFigures {
                construct,
                at_s,
                ship,
                light_to,
                fixture,
                nav,
                system,
            } => {
                let (s, key) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let ship = match &ship {
                    Some(v) => Some(nav::ship(&nav::nav_settings(), v)?),
                    None => None,
                };
                let u = self.universe()?;
                let figures = flight_figures::figures(
                    u,
                    &s,
                    key.as_deref(),
                    flight_figures::Ask {
                        construct: &construct,
                        at_s,
                        ship,
                        light_to: light_to.as_deref(),
                    },
                )?;
                Response::FlightFiguresAre { figures }
            }
            Request::FlightTrack {
                construct,
                at_s,
                from_s,
                to_s,
                all,
                points,
                fixture,
                nav,
                system,
            } => {
                let (s, key) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                let u = self.universe()?;
                let track = flights::track(
                    u,
                    &construct,
                    &s,
                    key.as_deref(),
                    system.as_deref(),
                    flights::TrackAsk {
                        at_s,
                        from_s,
                        to_s,
                        all: all.unwrap_or(false),
                        points: points.unwrap_or(48),
                    },
                )?;
                Response::FlightTrackIs { track }
            }
            Request::ShipsAt {
                at_s,
                audience,
                fixture,
                nav,
                system,
            } => {
                let (s, key) =
                    self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
                // What the audience's scene of the system shows (players see only constructs they have been shown).
                let shown: Option<Vec<String>> = match (audience.as_deref(), system.as_deref()) {
                    (None | Some("gm"), _) => None,
                    (Some(a), Some(sys)) => {
                        match self.scene_op(a.into(), sys.into(), None, at_s, None)? {
                            Response::Scene { scene, .. } => Some(
                                scene["subjects"]
                                    .as_array()
                                    .map(|v| {
                                        v.iter()
                                            .filter_map(|x| {
                                                x["address"].as_str().map(str::to_string)
                                            })
                                            .collect()
                                    })
                                    .unwrap_or_default(),
                            ),
                            other => return Err(other),
                        }
                    }
                    (Some(_), None) => Some(vec![]),
                };
                let u = self.universe()?;
                let (ships, elsewhere, gathered, held_elsewhere, notes) = flights::ships_at(
                    u,
                    &s,
                    key.as_deref(),
                    system.as_deref(),
                    at_s,
                    shown.as_deref(),
                );
                Response::ShipsAre {
                    at_s,
                    ships,
                    elsewhere,
                    gathered,
                    held_elsewhere,
                    notes,
                }
            }
            Request::HoldFlights {
                source,
                system,
                logs,
                public,
            } => {
                let u = self.universe()?;
                let (held, skipped) =
                    u.flights
                        .hold(&source, system.as_deref(), &logs, public.unwrap_or(true));
                Response::FlightsHeld {
                    source,
                    held,
                    skipped,
                }
            }
            Request::OrbitStability {
                system,
                bodies,
                add,
                at_s,
            } => {
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let mut facts = match &bodies {
                    Some(b) => orbits::inline_facts(b)?,
                    None => {
                        let u = self.universe()?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        let mut st = u
                            .chronicle
                            .state_at(UniverseTime::seconds(at_s.unwrap_or(i64::MAX)));
                        withdraw::drop_withdrawn(&mut st.facts);
                        st.facts
                            .iter()
                            .filter(|(x, _)| a.contains(x))
                            .map(|(x, r)| (x.clone(), r.clone()))
                            .collect()
                    }
                };
                let mut focus = vec![];
                if let Some(extra) = &add {
                    for (x, row) in orbits::inline_facts(extra)? {
                        focus.push(x.to_string());
                        facts.entry(x).or_default().extend(row);
                    }
                }
                let (checks, unchecked) = stability::checks(&facts, &a);
                let hosts: Vec<String> = checks
                    .iter()
                    .filter(|c| c.bodies.iter().any(|b| focus.contains(b)))
                    .map(|c| c.around.clone())
                    .collect();
                let checks = stability::concerning(checks, &focus, &hosts);
                let unchecked: Vec<_> = unchecked
                    .into_iter()
                    .filter(|u| focus.is_empty() || u.bodies.iter().any(|b| focus.contains(b)))
                    .collect();
                let worst = checks.iter().map(|c| c.level).max().unwrap_or(0);
                Response::OrbitStabilityIs {
                    system,
                    verdict: stability::verdict_word(worst).into(),
                    checks: checks
                        .iter()
                        .map(|c| serde_json::to_value(c).unwrap_or_default())
                        .collect(),
                    unchecked: unchecked
                        .iter()
                        .map(|c| serde_json::to_value(c).unwrap_or_default())
                        .collect(),
                }
            }
            Request::OrbitsAt {
                system,
                at_s,
                bodies,
            } => {
                if at_s.is_empty() || at_s.len() > orbits::MAX_TIMES {
                    return Err(err(
                        "bad_request",
                        format!("at_s needs 1 to {} times", orbits::MAX_TIMES),
                    ));
                }
                let a: Address = system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let (facts, seed) = match &bodies {
                    Some(b) => (
                        orbits::inline_facts(b)?,
                        self.universe.as_ref().map(|u| u.seed),
                    ),
                    None => {
                        let u = self.universe()?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                        let f: BTreeMap<Address, BTreeMap<String, Value>> = st
                            .facts
                            .iter()
                            .filter(|(x, _)| a.contains(x))
                            .map(|(x, r)| (x.clone(), r.clone()))
                            .collect();
                        (f, Some(u.seed))
                    }
                };
                let placed = orbits::orbits_at(&facts, &a, &at_s, seed.as_ref());
                Response::OrbitsPlaced {
                    system,
                    bodies: placed
                        .iter()
                        .map(|p| serde_json::to_value(p).expect("plain data"))
                        .collect(),
                }
            }
            Request::SetCampaignNow { at_s } => {
                let u = self.universe()?;
                let e = orbits::campaign_now_event(&u.chronicle, &u.root, at_s)?;
                let id = u
                    .chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                Response::CampaignNowIs {
                    at_s: Some(at_s),
                    event_id: Some(id.hex()),
                    state_hash: Some(
                        u.chronicle
                            .state_at(UniverseTime::seconds(i64::MAX))
                            .hash()
                            .hex(),
                    ),
                }
            }
            Request::CampaignNow => {
                let u = self.universe()?;
                let (at_s, event_id) = orbits::campaign_now(&u.chronicle, &u.root);
                Response::CampaignNowIs {
                    at_s,
                    event_id,
                    state_hash: None,
                }
            }
            Request::Calendar => Response::CalendarIs {
                calendar: self
                    .observe
                    .calendar
                    .as_ref()
                    .map(|c| serde_json::to_value(c).expect("plain data")),
            },
            Request::Codes { scope, sheet, at_s } => {
                let scope: Address = scope
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let sheet = match &sheet {
                    Some(id) => self.codes.sheet(id).ok_or_else(|| {
                        err(
                            "unknown_sheet",
                            format!("no code sheet {id:?} in the stack"),
                        )
                    })?,
                    None => self.codes.sheets.first().ok_or_else(|| {
                        err(
                            "no_code_sheets",
                            "the pack stack defines no code sheets (provides.other.code_sheets)",
                        )
                    })?,
                };
                let u = self
                    .universe
                    .as_ref()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let readings = codes_at(&self.codes, sheet, u, &scope, at_s);
                Response::Codes {
                    sheet: sheet.id.clone(),
                    readings,
                }
            }
            Request::ImportSector {
                text,
                format,
                sheet,
                apply,
                grow,
                metadata,
                route_audience,
                route_tier,
                at_s,
            } => {
                use sse_sector_io::Format;
                if grow && !apply {
                    return Err(err("bad_request", "grow needs apply"));
                }
                let route_audience: sse_record::Audience = match route_audience {
                    None => sse_record::Audience::gm(),
                    Some(v) => serde_json::from_value(v).map_err(|e| {
                        err(
                            "bad_link",
                            format!("route_audience: \"everyone\", \"gm\" or a list ({e})"),
                        )
                    })?,
                };
                let file = match format.as_deref() {
                    None => sse_sector_io::parse_any(&text),
                    Some("t5_tab") => sse_sector_io::parse_as(Format::T5Tab, &text),
                    Some("sec") => sse_sector_io::parse_as(Format::Sec, &text),
                    Some("uwp_lines") => sse_sector_io::parse_as(Format::UwpLines, &text),
                    Some(f) => {
                        return Err(err(
                            "bad_format",
                            format!("format {f:?}: use t5_tab, sec or uwp_lines"),
                        ))
                    }
                };
                let file = match &metadata {
                    Some(m) => file.with_metadata(sse_sector_io::parse_sector_xml(m)),
                    None => file,
                };
                let sheet = match &sheet {
                    Some(id) => self.codes.sheet(id).ok_or_else(|| {
                        err(
                            "unknown_sheet",
                            format!("no code sheet {id:?} in the stack"),
                        )
                    })?,
                    None => self
                        .codes
                        .sheets
                        .iter()
                        .find(|s| s.import.is_some())
                        .ok_or_else(|| {
                            err(
                                "no_code_sheets",
                                "no code sheet in the stack reads sector files",
                            )
                        })?,
                };
                let codes = &self.codes;
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let imp = sse_codes::import::import(codes, sheet, &file, &u.root)
                    .map_err(|e| err("bad_import", e))?;
                let mut events = Vec::new();
                let mut imp = imp;
                if apply {
                    let t = UniverseTime::seconds(at_s);
                    for w in imp.worlds.iter_mut().filter(|w| w.plan.is_some()) {
                        let sys: Address = w.system.parse().expect("import addresses parse");
                        if grow {
                            let plan = w.plan.clone().expect("filtered");
                            let g = sse_codes::plan::grow(plan, sys.clone(), 6, 2)
                                .map_err(|e| err("formation_failed", e))?;
                            let req: FormationRequest = serde_json::from_value(serde_json::json!({
                                "seed": g.rerun.seed,
                                "system": sys.to_string(),
                                "star_pins": g.rerun.star_pins,
                                "pins": g.rerun.pins,
                            }))
                            .expect("a formation request");
                            let a = adopt::adopt(
                                &u.chronicle,
                                &u.root,
                                None,
                                Some(req),
                                Some(at_s),
                                None,
                            )?;
                            for e in a.events {
                                events.push(
                                    u.chronicle
                                        .append(e)
                                        .map_err(|e| err("chronicle", format!("{e}")))?
                                        .hex(),
                                );
                            }
                            if let Some((s, run)) = a.run {
                                u.runs.insert(s, run);
                            }
                            w.main_world = g.main_world.to_string();
                            w.guessed.extend(g.unmet.iter().cloned());
                        }
                        let main: Address = w.main_world.parse().expect("import addresses parse");
                        for impossible in [false, true] {
                            let mut set: BTreeMap<Address, BTreeMap<String, Value>> =
                                BTreeMap::new();
                            for (a, list) in [(&sys, &w.system_edits), (&main, &w.world_edits)] {
                                for e in list.iter().filter(|e| e.impossible == impossible) {
                                    set.entry(a.clone())
                                        .or_default()
                                        .insert(e.field.clone(), e.value.clone());
                                }
                            }
                            if set.is_empty() {
                                continue;
                            }
                            let e = Event::new(EventBody {
                                kind: kinds::AUTHORED_SET.into(),
                                subject: set.keys().cloned().collect(),
                                occurred_at: t,
                                activated_at: t,
                                recognised_at: u.chronicle.next_stamp(),
                                causes: vec![],
                                payload: Payload {
                                    set,
                                    ..Default::default()
                                },
                                evidence: if impossible {
                                    Evidence::AuthoredImpossible
                                } else {
                                    Evidence::Authored
                                },
                                publisher: Publisher::new("gm", "import", "1"),
                            })
                            .map_err(|e| err("bad_event", format!("{e}")))?;
                            let id = u
                                .chronicle
                                .append(e)
                                .map_err(|e| err("chronicle", format!("{e}")))?;
                            events.push(id.hex());
                        }
                    }
                }
                let state_hash = apply.then(|| {
                    u.chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex()
                });
                let routes = import_routes(
                    u,
                    &file.routes,
                    &imp.worlds,
                    apply.then_some((&route_audience, route_tier.as_deref())),
                    at_s,
                )?;
                let record_hash = (apply && !file.routes.is_empty()).then(|| record_hash(u));
                Response::SectorImport {
                    summary: imp.summary.sentence(),
                    import: serde_json::to_value(&imp).expect("imports are plain data"),
                    events,
                    state_hash,
                    routes,
                    record_hash,
                }
            }
            Request::RollProfile {
                program,
                body,
                reroll,
                apply,
                at_s,
            } => {
                let prog = self
                    .codes
                    .rolls
                    .iter()
                    .find(|r| r.id == program)
                    .ok_or_else(|| {
                        err(
                            "unknown_program",
                            format!(
                                "no rolled profile {program:?} in the stack (provides.other.rolls)"
                            ),
                        )
                    })?
                    .clone();
                let sheet = self
                    .codes
                    .sheet(&prog.sheet)
                    .expect("checked at load")
                    .clone();
                let u = self
                    .universe
                    .as_mut()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let body = in_universe(&u.root, &body)?;
                let reading = codes_at(&self.codes, &sheet, u, &body, at_s)
                    .into_iter()
                    .find(|r| r["address"] == body.to_string())
                    .ok_or_else(|| {
                        err(
                            "unknown_body",
                            format!("{body} has no facts yet: adopt or import it first"),
                        )
                    })?;
                let reading: sse_codes::Reading =
                    serde_json::from_value(reading["reading"].clone())
                        .expect("a reading round-trips");
                let authored: BTreeMap<String, String> = sheet
                    .segments
                    .iter()
                    .filter_map(|g| g.authored.clone().map(|f| (g.id.clone(), f)))
                    .collect();
                let decided = prog.decided_by.as_ref().and_then(|f| {
                    let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
                    state
                        .facts
                        .get(&body)
                        .and_then(|m| m.get(f))
                        .map(|v| match v {
                            Value::Text(t) => format!("{f} {t}"),
                            _ => f.clone(),
                        })
                });
                let steps = sse_codes::roll::roll(
                    &prog,
                    &reading,
                    &authored,
                    decided.as_deref(),
                    &u.seed,
                    &body,
                    reroll,
                )
                .map_err(|e| err("bad_roll", e))?;
                let mut events = Vec::new();
                if apply {
                    let mut set: BTreeMap<String, Value> = BTreeMap::new();
                    for s in steps
                        .iter()
                        .filter(|s| s.how == "rolled" || s.how == "zero")
                    {
                        let Some(f) = &s.writes else { continue };
                        let v = match s.symbol.as_str() {
                            "yes" => Value::Bool(true),
                            "no" => Value::Bool(false),
                            sym => Value::Text(sym.to_string()),
                        };
                        set.insert(f.clone(), v);
                        set.insert(
                            format!("roll.{}.{}", prog.id, s.id),
                            Value::Text(s.why.clone()),
                        );
                    }
                    if !set.is_empty() {
                        let t = UniverseTime::seconds(at_s);
                        let e = Event::new(EventBody {
                            kind: kinds::AUTHORED_SET.into(),
                            subject: vec![body.clone()],
                            occurred_at: t,
                            activated_at: t,
                            recognised_at: u.chronicle.next_stamp(),
                            causes: vec![],
                            payload: Payload {
                                set: BTreeMap::from([(body.clone(), set)]),
                                ..Default::default()
                            },
                            evidence: Evidence::Authored,
                            publisher: Publisher::new("gm", "roll_profile", "1"),
                        })
                        .map_err(|e| err("bad_event", format!("{e}")))?;
                        let id = u
                            .chronicle
                            .append(e)
                            .map_err(|e| err("chronicle", format!("{e}")))?;
                        events.push(id.hex());
                    }
                }
                let state_hash = apply.then(|| {
                    u.chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex()
                });
                Response::ProfileRolled {
                    program: prog.id.clone(),
                    body: body.to_string(),
                    steps: steps
                        .iter()
                        .map(|s| serde_json::to_value(s).expect("plain data"))
                        .collect(),
                    events,
                    state_hash,
                }
            }
            Request::ExportSector {
                scope,
                format,
                sheet,
                at_s,
            } => {
                use sse_sector_io::Format;
                let fmt = match format.as_str() {
                    "t5_tab" => Format::T5Tab,
                    "sec" => Format::Sec,
                    "uwp_lines" => Format::UwpLines,
                    f => {
                        return Err(err(
                            "bad_format",
                            format!("format {f:?}: use t5_tab, sec or uwp_lines"),
                        ))
                    }
                };
                let scope: Address = scope
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let sheet = match &sheet {
                    Some(id) => self.codes.sheet(id).ok_or_else(|| {
                        err(
                            "unknown_sheet",
                            format!("no code sheet {id:?} in the stack"),
                        )
                    })?,
                    None => self
                        .codes
                        .sheets
                        .iter()
                        .find(|s| s.import.is_some())
                        .ok_or_else(|| {
                            err(
                                "no_code_sheets",
                                "no code sheet in the stack writes sector files",
                            )
                        })?,
                };
                let hints = sheet.import.clone().expect("chosen for its import hints");
                let u = self
                    .universe
                    .as_ref()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let (file, skipped) = export_at(&self.codes, sheet, &hints, u, &scope, at_s);
                Response::SectorExport {
                    text: sse_sector_io::write(fmt, &file),
                    written: file.worlds.len() as u32,
                    skipped,
                }
            }
            Request::SectorMap { scope, sheet, at_s } => {
                let scope: Address = scope
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let sheet = match &sheet {
                    Some(id) => self.codes.sheet(id).ok_or_else(|| {
                        err(
                            "unknown_sheet",
                            format!("no code sheet {id:?} in the stack"),
                        )
                    })?,
                    None => self.codes.sheets.first().ok_or_else(|| {
                        err(
                            "no_code_sheets",
                            "the pack stack defines no code sheets (provides.other.code_sheets)",
                        )
                    })?,
                };
                let u = self
                    .universe
                    .as_ref()
                    .ok_or_else(|| err("no_universe", "open a universe first"))?;
                let (worlds, skipped) = sector_map_at(&self.codes, sheet, u, &scope, at_s);
                Response::SectorMapped {
                    sheet: sheet.id.clone(),
                    worlds,
                    skipped,
                }
            }
            Request::HomeGalaxy => {
                let u = self.universe()?;
                let home = cosmos::home_galaxy(&u.seed, &u.root, u.home().as_deref())?;
                Response::HomeGalaxy { home }
            }
            Request::SetHome { halo } => self.set_home(halo)?,
            Request::StarSlot { system } => Response::StarSlot {
                slot: self.star_slot(&system)?,
            },
            Request::SetStarSlot { system, star } => {
                let a = in_universe(&self.universe()?.root, &system)?;
                let again = star.is_none();
                let (_, events) = self.place_systems(&[a], star.as_deref(), again, None)?;
                let slot = self.star_slot(&system)?;
                Response::StarSlotSet {
                    slot,
                    events,
                    state_hash: self
                        .universe()?
                        .chronicle
                        .state_at(UniverseTime::seconds(i64::MAX))
                        .hash()
                        .hex(),
                }
            }
            Request::PlaceChain {
                address,
                at_s,
                lat_deg,
                lon_deg,
            } => Response::PlaceChain {
                chain: self.place_chain(&address, at_s, lat_deg, lon_deg)?,
            },
            Request::SiteHistory {
                system,
                from_myr,
                to_myr,
            } => Response::SiteHistory {
                history: self.site_history(&system, from_myr, to_myr)?,
            },
            Request::ReadGalaxyEvents {
                from_myr,
                to_myr,
                centre_pc,
                radius_pc,
                limit,
                kinds,
            } => Response::GalaxyEventsRead {
                events: self
                    .read_galaxy_events(from_myr, to_myr, centre_pc, radius_pc, limit, kinds)?,
            },
            Request::HaloCell {
                cell,
                min_mass_msun,
                limit,
            } => {
                let u = self.universe()?;
                let cell = cosmos::halo_cell(cosmos::CellAsk {
                    seed: &u.seed,
                    root: &u.root,
                    cell: cell.unwrap_or([0, 0, 0]),
                    min_mass: min_mass_msun.unwrap_or(1.0e10),
                    limit: limit.unwrap_or(300) as usize,
                })?;
                Response::HaloCelled { cell }
            }
            Request::ReadCellEvents {
                cell,
                from_myr,
                to_myr,
                min_mass_msun,
                galaxies,
                limit,
                kinds,
            } => {
                use sse_cosmos::events::Kind;
                const KINDS: [(&str, Kind); 4] = [
                    ("core_collapse", Kind::CoreCollapse),
                    ("type_ia", Kind::TypeIa),
                    ("kilonova", Kind::NeutronStarMerger),
                    ("gamma_ray_burst", Kind::GammaRayBurst),
                ];
                let kinds = match kinds {
                    None => KINDS.iter().map(|k| k.1).collect(),
                    Some(ks) => {
                        let mut out = vec![];
                        for k in ks {
                            match KINDS.iter().find(|x| x.0 == k) {
                                Some(x) if !out.contains(&x.1) => out.push(x.1),
                                Some(_) => {}
                                None => {
                                    return Err(err(
                                        "bad_request",
                                        format!(
                                            "unknown event kind {k}; kinds are core_collapse, type_ia, kilonova, gamma_ray_burst"
                                        ),
                                    ))
                                }
                            }
                        }
                        out
                    }
                };
                let u = self.universe()?;
                let home = u.home();
                let events = cosmos::cell_events(cosmos::CellEventsAsk {
                    seed: &u.seed,
                    root: &u.root,
                    home: home.as_deref(),
                    cell: cell.unwrap_or([0, 0, 0]),
                    from_myr,
                    to_myr,
                    min_mass: min_mass_msun.unwrap_or(1.0e10),
                    galaxies: galaxies.unwrap_or(300) as usize,
                    limit: limit.unwrap_or(20_000).min(200_000),
                    kinds,
                })?;
                Response::CellEventsRead { events }
            }
            Request::MatterBudget { cell } => {
                let u = self.universe()?;
                let budget = cosmos::matter_budget(&u.seed, &u.root, cell.unwrap_or([0, 0, 0]))?;
                Response::MatterBudgeted { budget }
            }
            Request::StarCell { cell, t_myr } => {
                let u = self.universe()?;
                let pins =
                    cosmos::star_pins(&u.chronicle.state_at(UniverseTime::seconds(i64::MAX)))?;
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let cell =
                    cosmos::with_stars(&u.seed, &u.root, u.home().as_deref(), None, |st, now| {
                        cosmos::star_cell(st, cell, t_myr.unwrap_or(now + elapsed), &pins)
                    })?;
                Response::StarCelled { cell }
            }
            Request::LocalStars {
                centre,
                position_pc,
                radius_pc,
                t_myr,
                systems,
                limit,
            } => {
                let u = self.universe()?;
                let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                let pins = cosmos::star_pins(&state)?;
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let systems = systems.unwrap_or_default();
                let local =
                    cosmos::with_stars(&u.seed, &u.root, u.home().as_deref(), None, |st, now| {
                        local_stars::local_stars(
                            st,
                            &state,
                            &pins,
                            local_stars::Ask {
                                centre: centre.as_deref(),
                                position_pc,
                                radius_pc: radius_pc.unwrap_or(15.0),
                                t_myr: t_myr.unwrap_or(now + elapsed),
                                systems: &systems,
                                limit: limit.unwrap_or(5_000) as usize,
                            },
                        )
                    })?;
                Response::LocalStarsRead { local }
            }
            Request::SkyFromHere {
                observer,
                position_pc,
                t_myr,
                limit_mag,
                band,
                bands,
                cone,
                max_stars,
                galaxies,
                stars,
                satellite_paths,
                galaxy_light,
                min_halo_msun,
                galaxy_reach_mpc,
                points,
                nebulae,
                part,
            } => {
                let u = self.universe()?;
                // Y5b: the system's frame in the galaxy with the drawing form, the same frame
                // `resolved_system` and the Window give, so every view turns the stars alike.
                let system_frame = match (points, observer.as_deref()) {
                    (Some(true), Some(a)) => match a.parse::<Address>() {
                        Ok(addr) => frame::drawn(&u.seed, &addr)?.json(),
                        Err(_) => serde_json::Value::Null,
                    },
                    _ => serde_json::Value::Null,
                };
                let pins =
                    cosmos::star_pins(&u.chronicle.state_at(UniverseTime::seconds(i64::MAX)))?;
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let sky = cosmos::with_world(
                    &u.seed,
                    &u.root,
                    u.home().as_deref(),
                    None,
                    |st, world, now| {
                        sky::sky_from_here(
                            st,
                            world,
                            &pins,
                            &cosmos::sky_params()?,
                            sky::Ask {
                                observer: observer.as_deref(),
                                position_pc,
                                t_myr: t_myr.unwrap_or(now + elapsed),
                                limit_mag: limit_mag.unwrap_or(6.5),
                                band: band.as_deref().unwrap_or("V"),
                                bands: bands.unwrap_or_default(),
                                cone,
                                max_stars: max_stars.unwrap_or(20_000) as usize,
                                galaxies: galaxies.unwrap_or(true),
                                stars: stars.unwrap_or(true),
                                satellite_paths: satellite_paths.unwrap_or(false),
                                galaxy_light: galaxy_light.unwrap_or(true),
                                min_halo_msun: min_halo_msun.unwrap_or(0.0),
                                galaxy_reach_mpc,
                                points: points.unwrap_or(false),
                                nebulae: nebulae.unwrap_or(false),
                                part,
                            },
                        )
                    },
                )?;
                let mut sky = sky;
                if points == Some(true) {
                    sky["system_frame"] = system_frame;
                }
                Response::Sky { sky }
            }
            Request::SkyGlow {
                position_pc,
                t_myr,
                limit_mag,
                band,
                bands,
                nside,
            } => {
                let u = self.universe()?;
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let glow =
                    cosmos::with_stars(&u.seed, &u.root, u.home().as_deref(), None, |st, now| {
                        glow::sky_glow(
                            st,
                            &cosmos::sky_params()?,
                            glow::Ask {
                                position_pc,
                                t_myr: t_myr.unwrap_or(now + elapsed),
                                limit_mag: limit_mag.unwrap_or(6.5),
                                band: band.as_deref().unwrap_or("V"),
                                bands: bands.unwrap_or_default(),
                                nside: nside.unwrap_or(32),
                            },
                        )
                    })?;
                Response::SkyGlowed { glow }
            }
            Request::PlanVoyage {
                from,
                to,
                home,
                ship,
                minimise,
                visited,
                known_fuel,
                sensed_fuel,
                surveyed,
                gambles,
                fixture,
                nav,
                system,
                at_s,
                ports,
                depart_s,
                ..
            } if fixture.is_some() || nav.is_some() || system.is_some() => {
                let visited = visited.unwrap_or_default();
                let ports = ports.unwrap_or_default();
                let _ = (home, known_fuel, sensed_fuel, surveyed, gambles);
                let ask = nav::VoyageAsk {
                    ship: &ship,
                    from: &from,
                    to: to.as_deref(),
                    depart_s,
                    minimise: voyage::minimise(minimise.as_deref())?,
                    visited: &visited,
                    sheet: &self.observe.reference,
                    engines: &self.observe.engines,
                };
                let voyage = match (fixture.as_deref(), nav.as_ref(), system) {
                    (Some(f), None, None) => nav::plan_voyage(nav::Source::Fixture(f), ask)?,
                    (None, Some(n), None) => nav::plan_voyage(nav::Source::Inline(n), ask)?,
                    (None, None, Some(system)) => {
                        let a: Address = system
                            .parse()
                            .map_err(|e| err("bad_address", format!("{e}")))?;
                        let u = self
                            .universe
                            .as_mut()
                            .ok_or_else(|| err("no_universe", "open a universe first"))?;
                        if !u.root.contains(&a) {
                            return Err(err(
                                "bad_address",
                                format!("{a} is not in universe {}", u.root),
                            ));
                        }
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        nav::plan_voyage(
                            nav::Source::System {
                                ch: &u.chronicle,
                                system: &a,
                                at_s,
                                run: u.runs.get(&system),
                                ports: &ports,
                                air: false,
                            },
                            ask,
                        )?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give one of a fixture, a nav system or a universe system",
                        ))
                    }
                };
                Response::VoyagePlanned { voyage }
            }
            Request::PlanVoyage {
                from,
                to,
                home,
                ship,
                minimise,
                visited,
                known_fuel,
                sensed_fuel,
                surveyed,
                gambles,
                links,
                only_links,
                audience,
                ..
            } => {
                let engines = self.observe.engines.clone();
                let u = self.universe()?;
                let audience = audience.unwrap_or_else(|| "gm".into());
                let records = sse_record::links::links_at(
                    u.record.events(),
                    UniverseTime::seconds(i64::MAX),
                    &audience,
                );
                let links = voyage::links_for(
                    &records,
                    links.as_deref().unwrap_or(&[]),
                    only_links.unwrap_or(false),
                )?;
                let pins =
                    cosmos::star_pins(&u.chronicle.state_at(UniverseTime::seconds(i64::MAX)))?;
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let (visited, surveyed) =
                    (visited.unwrap_or_default(), surveyed.unwrap_or_default());
                let known_fuel = known_fuel.unwrap_or_default();
                let sensed_fuel = sensed_fuel.unwrap_or_default();
                let voyage =
                    cosmos::with_stars(&u.seed, &u.root, u.home().as_deref(), None, |st, now| {
                        voyage::plan_voyage(
                            st,
                            now + elapsed,
                            &pins,
                            voyage::Ask {
                                from: &from,
                                to: to.as_deref(),
                                home: home.as_deref(),
                                ship: &ship,
                                minimise: minimise.as_deref(),
                                visited: &visited,
                                known_fuel: &known_fuel,
                                sensed_fuel: &sensed_fuel,
                                surveyed: &surveyed,
                                gambles: gambles.unwrap_or(false),
                                links: &links,
                                engines: &engines,
                            },
                        )
                    })?;
                Response::VoyagePlanned { voyage }
            }
            Request::PromoteStar { address } => self.promote_star(&address)?,
            Request::ReadReach { constant, value } => self.read_reach(&constant, value)?,
            Request::PhaseAt {
                substance,
                p_pa,
                t_k,
            } => {
                let at = self
                    .observe
                    .reference
                    .phase_at(&substance, p_pa, t_k)
                    .map_err(|e| err("no_phase", e))?;
                Response::Matter {
                    value: serde_json::to_value(at).expect("plain data"),
                }
            }
            Request::ReadMatter { table, id } => {
                self.read_matter(table.as_deref(), id.as_deref())?
            }
            Request::NameSample {
                scheme,
                kind,
                layer,
                count,
                start,
                seed,
                parent,
                facts,
            } => self.name_sample(
                &scheme,
                &kind,
                layer.as_deref().unwrap_or("common"),
                count.unwrap_or(12),
                start.unwrap_or(0),
                seed.as_deref().unwrap_or("sample"),
                parent.as_deref(),
                &facts.unwrap_or_default(),
            )?,
            Request::AtmosphereAdvice { body, at_s, facts } => {
                self.atmosphere_advice(&body, at_s, facts.as_ref())?
            }
            Request::PaceLadder => pace::ladder()?,
            Request::ReadCatalogue {
                text,
                packed_b64,
                min_size,
                rank,
                limit,
            } => catalogue::read(
                text.as_deref(),
                packed_b64.as_deref(),
                min_size,
                rank,
                limit,
            )?,
            Request::PackReports { pack } => {
                let reports: Vec<&trust::PackReport> = self
                    .reports
                    .iter()
                    .filter(|r| pack.as_deref().is_none_or(|p| p == r.pack))
                    .collect();
                if let Some(p) = &pack {
                    if reports.is_empty() {
                        return Err(err(
                            "unknown_pack",
                            format!("{p} is not in the stack in force"),
                        ));
                    }
                }
                Response::PackReports {
                    reports: serde_json::to_value(reports)
                        .map_err(|e| err("internal", e.to_string()))?,
                }
            }
            Request::ReadNames {
                address,
                at_s,
                audience,
            } => self.read_names(&address, at_s, audience.as_deref())?,
            Request::SetNaming {
                address,
                layer,
                scheme,
                kind,
                at_s,
                rename_fixed,
            } => self.set_naming(
                &address,
                &layer,
                scheme.as_deref(),
                kind.as_deref(),
                at_s,
                rename_fixed.unwrap_or(false),
            )?,
            Request::Rename {
                address,
                layer,
                text,
                at_s,
            } => self.rename(
                &address,
                layer.as_deref().unwrap_or("common"),
                text.as_deref(),
                at_s,
            )?,
            Request::FixNames { address, at_s } => self.fix_names(&address, at_s)?,
            Request::Dressing { scope, at_s } => self.dressing(&scope, at_s.unwrap_or(i64::MAX))?,
            Request::AdoptDressing {
                candidate,
                name,
                at_s,
            } => self.adopt_dressing(&candidate, name.as_deref(), at_s)?,
            Request::HoldDressing { candidate, held } => {
                self.hold_dressing(&candidate, held.unwrap_or(true))?
            }
            Request::Manifest => {
                let m = self.universe()?.manifest();
                Response::Manifest {
                    manifest: serde_json::to_value(&m).expect("manifest is plain data"),
                    manifest_id: m.id().hex(),
                }
            }
        })
    }
}

#[cfg(test)]
mod tests;

/// The system a body belongs to: its nearest `sys` ancestor (itself if it is
/// one), or its parent when there is none.
fn system_of(a: &Address) -> Option<Address> {
    let mut at = Some(a.clone());
    while let Some(x) = at {
        if x.last().kind() == "sys" {
            return Some(x);
        }
        at = x.parent();
    }
    a.parent()
}

/// `codes`: a reading per body at or under `scope`, each against the bodies
/// of its own system. Authored tags (`tag.*` facts) become subject tags, as
/// in scenes.
fn codes_at(
    codes: &sse_codes::Codes,
    sheet: &sse_codes::CodeSheet,
    u: &Universe,
    scope: &Address,
    at_s: i64,
) -> Vec<serde_json::Value> {
    let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
    let subject = |a: &Address, f: &BTreeMap<String, Value>| {
        let mut facts = BTreeMap::new();
        let mut tags = std::collections::BTreeSet::new();
        for (k, v) in f {
            match k.strip_prefix(TAG_FIELD) {
                Some(t) if *v == Value::Bool(true) => {
                    tags.insert(t.to_string());
                }
                Some(_) => {}
                None => {
                    facts.insert(k.clone(), v.clone());
                }
            }
        }
        sse_sift::Subject {
            address: Some(a.clone()),
            facts,
            parent: a
                .parent()
                .and_then(|p| state.facts.get(&p).cloned())
                .unwrap_or_default(),
            tags,
            now_s: at_s,
        }
    };
    let mut systems: BTreeMap<Address, Vec<sse_sift::Subject>> = BTreeMap::new();
    for (a, f) in &state.facts {
        if let Some(s) = system_of(a) {
            if a != &s {
                systems.entry(s).or_default().push(subject(a, f));
            }
        }
    }
    let mut out = Vec::new();
    for (a, f) in &state.facts {
        if !scope.contains(a) || a.last().kind() == "sys" {
            continue;
        }
        let sys = system_of(a).and_then(|s| systems.get(&s));
        let r = codes.read(sheet, &subject(a, f), sys.map(Vec::as_slice));
        out.push(serde_json::json!({"address": a.to_string(), "reading": r}));
    }
    out
}

/// `export_sector`: one world line per mapped system under `scope`. The
/// file takes its sector name and abbreviation from the first system that
/// has them (a scope spanning two sectors writes one file).
/// One mapped system's main world, read through a code sheet.
struct MappedWorld {
    system: Address,
    body: Address,
    reading: sse_codes::Reading,
    world: BTreeMap<String, Value>,
    system_facts: BTreeMap<String, Value>,
}

/// Every mapped system (`map.hex`) at or under `scope` at `at_s`, each with
/// its main world (the body carrying `provenance.code`, or tagged
/// `main_world`) read through `sheet`; systems with no main world come back
/// as skipped. In address order.
fn mapped_at(
    codes: &sse_codes::Codes,
    sheet: &sse_codes::CodeSheet,
    u: &Universe,
    scope: &Address,
    at_s: i64,
) -> (Vec<MappedWorld>, Vec<String>) {
    let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
    let mut out = Vec::new();
    let mut skipped = Vec::new();
    for (sys, sf) in state
        .facts
        .iter()
        .filter(|(a, f)| scope.contains(a) && a.last().kind() == "sys" && f.contains_key("map.hex"))
    {
        let mut bodies: Vec<sse_sift::Subject> = Vec::new();
        let mut main: Option<usize> = None;
        for (a, f) in state
            .facts
            .iter()
            .filter(|(a, _)| sys.contains(a) && *a != sys)
        {
            let mut facts = BTreeMap::new();
            let mut tags = std::collections::BTreeSet::new();
            for (k, v) in f {
                match k.strip_prefix(TAG_FIELD) {
                    Some(t) if *v == Value::Bool(true) => {
                        tags.insert(t.to_string());
                    }
                    Some(_) => {}
                    None => {
                        facts.insert(k.clone(), v.clone());
                    }
                }
            }
            if main.is_none()
                && (facts.contains_key("provenance.code") || tags.contains("main_world"))
            {
                main = Some(bodies.len());
            }
            bodies.push(sse_sift::Subject {
                address: Some(a.clone()),
                parent: a
                    .parent()
                    .and_then(|p| state.facts.get(&p).cloned())
                    .unwrap_or_default(),
                facts,
                tags,
                now_s: at_s,
            });
        }
        let Some(m) = main else {
            skipped.push(sys.to_string());
            continue;
        };
        let reading = codes.read(sheet, &bodies[m], Some(&bodies));
        out.push(MappedWorld {
            system: sys.clone(),
            body: bodies[m]
                .address
                .clone()
                .expect("every body has its address"),
            reading,
            world: bodies[m].facts.clone(),
            system_facts: sf.clone(),
        });
    }
    (out, skipped)
}

fn export_at(
    codes: &sse_codes::Codes,
    sheet: &sse_codes::CodeSheet,
    hints: &sse_codes::import::ImportHints,
    u: &Universe,
    scope: &Address,
    at_s: i64,
) -> (sse_sector_io::SectorFile, Vec<String>) {
    let (mapped, skipped) = mapped_at(codes, sheet, u, scope, at_s);
    let mut file = sse_sector_io::SectorFile::default();
    let text = |f: &BTreeMap<String, Value>, k: &str| match f.get(k) {
        Some(Value::Text(t)) => Some(t.clone()),
        _ => None,
    };
    for w in &mapped {
        file.name = file
            .name
            .take()
            .or_else(|| text(&w.system_facts, "map.sector"));
        file.abbreviation = file
            .abbreviation
            .take()
            .or_else(|| text(&w.system_facts, "map.sector_abbr"));
        file.worlds.push(sse_codes::import::world_line(
            hints,
            &w.reading,
            &w.world,
            &w.system_facts,
        ));
    }
    file.worlds.sort_by(|a, b| a.hex.cmp(&b.hex));
    (file, skipped)
}

/// `sector_map`: each mapped system's main world for the hex map, sorted by
/// hex: `{system, body, hex, name, sector, reading}`.
fn sector_map_at(
    codes: &sse_codes::Codes,
    sheet: &sse_codes::CodeSheet,
    u: &Universe,
    scope: &Address,
    at_s: i64,
) -> (Vec<serde_json::Value>, Vec<String>) {
    let (mapped, skipped) = mapped_at(codes, sheet, u, scope, at_s);
    let text = |f: &BTreeMap<String, Value>, k: &str| match f.get(k) {
        Some(Value::Text(t)) => t.clone(),
        _ => String::new(),
    };
    let mut rows: Vec<(String, serde_json::Value)> = mapped
        .iter()
        .map(|w| {
            let hex = text(&w.system_facts, "map.hex");
            let mut name = text(&w.world, "name");
            if name.is_empty() {
                name = text(&w.system_facts, "name");
            }
            let row = serde_json::json!({
                "system": w.system.to_string(),
                "body": w.body.to_string(),
                "hex": hex,
                "name": name,
                "sector": text(&w.system_facts, "map.sector"),
                "reading": w.reading,
            });
            (hex, row)
        })
        .collect();
    rows.sort_by(|a, b| a.0.cmp(&b.0));
    (rows.into_iter().map(|(_, r)| r).collect(), skipped)
}

/// MP1c: the laws of the rescaled blocks a value rests on, while the
/// constants in force differ from ours (empty otherwise).
fn estimated_laws(atoms: &[String]) -> Option<Vec<String>> {
    if !sse_core::constants::now().edited() {
        return None;
    }
    let mut out: Vec<String> = atoms
        .iter()
        .filter_map(|a| match sse_atoms::reach::of(a) {
            Some(sse_atoms::reach::Reach::Estimated { law, .. }) => Some(format!("{a}: {law}")),
            _ => None,
        })
        .collect();
    out.dedup();
    (!out.is_empty()).then_some(out)
}

/// The system a flight log is read in: a NAV fixture, an inline NAV system,
/// or an adopted universe system (formed once and kept); none when no
/// source is given. Two sources at once are refused.
fn ephemeris(
    u: &mut Universe,
    fixture: Option<&str>,
    inline: Option<&serde_json::Value>,
    system: Option<&str>,
) -> Result<Option<sse_nav::NavSystem>, Response> {
    let source = match (fixture, inline, system) {
        (None, None, None) => return Ok(None),
        (Some(f), None, None) => nav::Source::Fixture(f),
        (None, Some(n), None) => nav::Source::Inline(n),
        (None, None, Some(sys)) => {
            let a = in_universe(&u.root, sys)?;
            if !u.runs.contains_key(sys) {
                if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                    let (_, run, _) = systems::form(req.into())?;
                    u.runs.insert(sys.to_string(), run);
                }
            }
            let (s, _) = nav::nav_system(nav::Source::System {
                ch: &u.chronicle,
                system: &a,
                at_s: None,
                run: u.runs.get(sys),
                ports: &[],
                air: false,
            })?;
            return Ok(Some(s));
        }
        _ => {
            return Err(err(
                "bad_request",
                "give one of a fixture, a nav system or a universe system",
            ))
        }
    };
    let (s, _) = nav::nav_system(source)?;
    Ok(Some(s))
}
