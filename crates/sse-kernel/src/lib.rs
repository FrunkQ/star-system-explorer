//! SSE4 kernel: the one message API in front of the substrate and engines
//! (H9.1). The same `Kernel::handle_json` runs natively (CLI, tests) and in
//! the browser worker (sse-wasm), so a contract test can prove both agree.
#![forbid(unsafe_code)]
// Errors are full protocol responses on a cold path; boxing them buys nothing.
#![allow(clippy::result_large_err)]

mod adopt;
#[cfg(test)]
mod adopt_bary_tests;
#[cfg(test)]
mod adopt_v3_record_tests;
mod afar;
#[cfg(test)]
mod afar_tests;
mod afloat;
#[cfg(test)]
mod afloat_tests;
#[cfg(test)]
mod aged_pairs_tests;
#[cfg(test)]
mod aloft_tests;
#[cfg(test)]
mod any_ship_tests;
mod ascent;
#[cfg(test)]
mod ascent_tests;
mod atmos;
#[cfg(test)]
mod atmos_tests;
mod author;
mod bake;
#[cfg(test)]
mod bake_tests;
#[cfg(test)]
mod bary_tests;
mod blast;
#[cfg(test)]
mod blast_tests;
pub mod block_maker;
#[cfg(test)]
mod block_maker_tests;
#[cfg(test)]
mod body_result_tests;
#[cfg(test)]
mod body_step_tests;
#[cfg(test)]
mod body_view_reads_tests;
#[cfg(test)]
mod body_view_tests;
#[cfg(test)]
mod break_tests;
#[cfg(test)]
mod budget_tests;
mod budgets;
mod built_ground;
#[cfg(test)]
mod built_ground_tests;
#[cfg(test)]
mod built_pairs_tests;
mod caller;
mod catalogue;
#[cfg(test)]
mod cave_tests;
mod caves;
#[cfg(test)]
mod class_sample_tests;
mod clock;
#[cfg(test)]
mod code_blocks_tests;
mod comet;
#[cfg(test)]
mod comet_tests;
#[cfg(test)]
mod companion_worlds_tests;
mod composition;
#[cfg(test)]
mod conservation_tests;
pub mod contract;
mod conventions;
#[cfg(test)]
mod conventions_tests;
mod copy;
#[cfg(test)]
mod copy_tests;
mod cosmos;
mod dams;
mod descent;
mod dive;
#[cfg(test)]
mod dive_tests;
#[cfg(test)]
mod doors_tests;
mod dressing;
#[cfg(test)]
mod dressing_tests;
mod dust;
#[cfg(test)]
mod dust_tests;
#[cfg(test)]
mod eclipse_tests;
mod edit_date;
#[cfg(test)]
mod edit_date_tests;
#[cfg(test)]
mod faces_tests;
#[cfg(test)]
mod fact_table_ts_tests;
#[cfg(test)]
mod fact_units_tests;
mod falling;
#[cfg(test)]
mod falling_tests;
#[cfg(test)]
mod fault_cliffs_tests;
mod features;
#[cfg(test)]
mod features_tests;
#[cfg(test)]
mod feed_jet_tests;
mod fields;
mod figures;
#[cfg(test)]
mod figures_tests;
mod flight_figures;
#[cfg(test)]
mod flight_figures_tests;
mod flights;
#[cfg(test)]
mod flights_tests;
mod flow_tags;
#[cfg(test)]
mod flow_tags_tests;
#[cfg(test)]
mod fly_tests;
#[cfg(test)]
mod flying_burn_tests;
#[cfg(test)]
mod flying_tests;
#[cfg(test)]
mod followed_flight_tests;
#[cfg(test)]
mod for_all_mankind_tests;
#[cfg(test)]
mod form_tests;
mod formation_record;
#[cfg(test)]
mod formation_record_tests;
mod forms;
#[cfg(test)]
mod forms_tests;
mod frame;
mod frames;
mod from_here;
#[cfg(test)]
mod from_here_tests;
#[cfg(test)]
mod from_star_tests;
#[cfg(test)]
mod frozen_sea_air_tests;
mod fuelling;
#[cfg(test)]
mod fuelling_tests;
mod galaxies;
#[cfg(test)]
mod galaxy_figures_tests;
#[cfg(test)]
mod galaxy_ink_tests;
mod galaxy_light;
#[cfg(test)]
mod galaxy_light_tests;
mod galaxy_spin;
#[cfg(test)]
mod galaxy_tails_tests;
mod giant_colour;
mod glow;
mod ground;
#[cfg(test)]
mod ground_constructs_tests;
#[cfg(test)]
mod grown_air_tests;
#[cfg(test)]
mod gz15_tests;
#[cfg(test)]
mod gz15b_tests;
#[cfg(test)]
mod gz15c_tests;
mod hang_line;
#[cfg(test)]
mod hang_line_tests;
#[cfg(test)]
mod home_tests;
#[cfg(test)]
mod hooks_tests;
mod hop;
#[cfg(test)]
mod hop_tests;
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
pub mod lane;
#[cfg(test)]
mod lessons_tests;
mod levels;
#[cfg(test)]
mod levels_tests;
mod life;
#[cfg(test)]
mod life_tests;
#[cfg(test)]
mod light_curve_tests;
#[cfg(test)]
mod line_tests;
mod living;
#[cfg(test)]
mod living_tests;
mod local_stars;
#[cfg(test)]
mod local_stars_tests;
#[cfg(test)]
mod matter_tests;
#[cfg(test)]
mod moon_flight_tests;
pub mod motion;
#[cfg(test)]
mod mount_log_tests;
#[cfg(test)]
mod mount_tests;
mod names;
#[cfg(test)]
mod names_tests;
mod nav;
#[cfg(test)]
mod nav_ephemeris_tests;
#[cfg(test)]
mod nine_homes;
#[cfg(test)]
mod one_builder_tests;
mod op_read;
#[cfg(test)]
mod op_table_tests;
mod ops;
mod orbits;
mod outside;
mod own_chains;
#[cfg(test)]
mod own_chains_tests;
mod pace;
#[cfg(test)]
mod pace_tests;
#[cfg(test)]
mod pair_flow_tests;
mod part_check;
#[cfg(test)]
mod part_check_tests;
#[cfg(test)]
mod perihelion_tests;
#[cfg(test)]
mod physics_tests;
mod place_chain;
#[cfg(test)]
mod place_chain_tests;
pub mod pool;
#[cfg(test)]
mod pool_tests;
#[cfg(test)]
mod power_books_tests;
#[cfg(test)]
mod promise_tests;
pub mod protocol;
mod pump;
mod radiation;
#[cfg(test)]
mod reach_gate_tests;
#[cfg(test)]
mod real_ground_tests;
#[cfg(test)]
mod record_tests;
mod reference;
mod resupply;
mod scenario;
mod sea;
#[cfg(test)]
mod sea_mixture_tests;
#[cfg(test)]
mod set_day_tests;
mod settings_door;
#[cfg(test)]
mod settings_door_tests;
mod sheets;
#[cfg(test)]
mod sheets_tests;
mod ship_states;
mod ship_sums;
#[cfg(test)]
mod ship_sums_tests;
#[cfg(test)]
mod ships_told_tests;
mod sightings;
#[cfg(test)]
mod sightings_tests;
mod sky;
mod sky_deaths;
mod sky_nebulae;
#[cfg(test)]
mod sky_nebulae_tests;
#[cfg(test)]
mod sky_parts_tests;
#[cfg(test)]
mod sky_seat_tests;
mod slot;
#[cfg(test)]
mod slot_tests;
mod small;
#[cfg(test)]
mod small_kept_tests;
#[cfg(test)]
mod small_tests;
#[cfg(test)]
mod sol_tests;
#[cfg(test)]
mod split_tests;
mod stability;
#[cfg(test)]
mod stability_tests;
#[cfg(test)]
mod stand_tests;
mod star_elements;
#[cfg(test)]
mod star_elements_tests;
mod star_engines;
#[cfg(test)]
mod star_engines_tests;
mod star_light;
#[cfg(test)]
mod star_light_tests;
mod star_weather;
#[cfg(test)]
mod star_weather_tests;
mod starshine;
#[cfg(test)]
mod starshine_tests;
#[cfg(test)]
mod starship_to_mars_tests;
#[cfg(test)]
mod start_hidden_tests;
#[cfg(test)]
mod starters_tests;
#[cfg(test)]
mod starts_tests;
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
mod visit;
#[cfg(test)]
mod visit_tests;
mod voyage;
#[cfg(test)]
mod wake_tests;
#[cfg(test)]
mod warmth_tests;
mod weather;
#[cfg(test)]
mod whatif_reads_tests;
mod withdraw;
#[cfg(test)]
mod withdraw_tests;
#[cfg(test)]
mod working_tests;
mod world_chains;
#[cfg(test)]
mod world_chains_tests;
mod world_date;
#[cfg(test)]
mod world_date_tests;
mod world_stack;
#[cfg(test)]
mod world_stack_tests;
mod zones;
#[cfg(test)]
mod zones_tests;

use author::author_event;
use protocol::*;
use sse_chronicle::{
    kinds, Chronicle, Event, EventBody, Evidence, Publisher, RunManifest, UniverseTime,
};
use sse_core::cbor::Value;
use sse_core::hash::Hasher;
use sse_core::order::Order as _;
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
    /// SV8: what this universe is a copy of, on a player's screen: how each
    /// thing they have been told of is shown. None on the GM's machine.
    copy: Option<copy::Held>,
    /// SV8: the copies last made of it for each audience, by their hashes.
    made: copy::Made,
}

impl Universe {
    /// Make sure the formation run of the adopted system at `a` is cached
    /// under `system` (the run is a cache: the `adopt.formation` event holds
    /// the request to run again). A system with no formation event (an
    /// authored one) has no run and is left alone. The one place every op
    /// that reads a system's worlds asks for its run.
    fn ensure_run(&mut self, system: &str, a: &Address) -> Result<(), Response> {
        if !self.runs.contains_key(system) {
            if let Some(req) = adopt::formation_request(&self.chronicle, a) {
                let (_, run, _) = systems::form(req.into())?;
                self.runs.insert(system.to_string(), run);
            }
        }
        Ok(())
    }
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

/// The kernel's own fact names (`crates/sse-record/fact-table.json`).
fn builtin_fact_rows() -> Result<serde_json::Value, Vec<String>> {
    sse_core::json::from_text(sse_builtin::text("crates/sse-record/fact-table.json"))
        .map_err(|e| vec![format!("the built-in fact table: {e}")])
}

/// The fact table of a stack: the built-in names under every stack, each
/// pack's `provides.other.facts`, and the stack's kept kinds.
fn fact_table(
    ms: &[sse_pack::PackManifest],
    record: &sse_record::Registry,
) -> Result<sse_record::facts::FactTable, Vec<String>> {
    let mut found = vec![("sse.kernel".to_string(), builtin_fact_rows()?)];
    for p in ms {
        if let Some(v) = p.provides.other.get("facts") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: facts: {e}", p.id)])?;
            found.push((p.id.clone(), j));
        }
    }
    sse_record::facts::FactTable::from_packs(&found)?.with_kept(record)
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
    let atlas = std::sync::Arc::new(sift.atlas);
    let mut kept = Vec::new();
    for p in ms {
        if let Some(v) = p.provides.other.get("record") {
            let j = serde_json::to_value(v).map_err(|e| vec![format!("{}: record: {e}", p.id)])?;
            kept.push((p.id.clone(), j));
        }
    }
    let record = sse_record::Registry::from_packs(&kept)?;
    let facts = std::sync::Arc::new(fact_table(ms, &record)?);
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
    // FT2: the setting's technology, bottom to top. A pack that brings advances and no ladder of its own adds them
    // to the built-in one, which it need not carry. A setting with its own ladder has that alone; a stack with neither, none.
    let mut found = Vec::new();
    let own: Vec<_> = ms
        .iter()
        .filter_map(|p| p.provides.other.get("tech"))
        .filter_map(|v| serde_json::to_value(v).ok())
        .collect();
    let adds = !own.is_empty() && own.iter().all(|t| t.get("ladder").is_none());
    let under = if adds {
        sse_physics::with_floor(ms)
    } else {
        ms.to_vec()
    };
    for p in &under {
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
        atlas,
        record,
        facts,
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
                    sse_core::json::from_text(t)
                        .map_err(|e| err("bad_record", format!("{f}: {e}")))?,
                );
            }
        }
        if let (Some(id), Value::Text(t)) = (f.strip_prefix(tags::CAMPAIGN_GROUP), v) {
            if !set.groups.contains_key(id) {
                block.groups.push(
                    sse_core::json::from_text(t)
                        .map_err(|e| err("bad_record", format!("{f}: {e}")))?,
                );
            }
        }
    }
    let mut errs = vec![];
    set.add("campaign", block, &mut errs);
    // What the GM gave a group, or a pack's tag, to carry.
    for (f, v) in rec.facts.get(&u.root).into_iter().flatten() {
        let Value::Text(t) = v else { continue };
        let read = || -> Result<tags::Look, Response> {
            sse_core::json::from_text(t).map_err(|e| err("bad_record", format!("{f}: {e}")))
        };
        if let Some(id) = f.strip_prefix(tags::LOOK_GROUP) {
            if let Some((_, g)) = set.groups.get_mut(id) {
                g.wear(read()?.over(&g.look()));
            }
        } else if let Some(id) = f.strip_prefix(tags::LOOK_TAG) {
            if let Some((_, d)) = set.tags.get_mut(id) {
                d.wear(read()?.over(&d.look()));
            }
        }
    }
    Ok(set)
}

/// Add a freely typed tag to the campaign's own declarations.
fn declare_campaign_tag(u: &mut Universe, tag: &str) -> Result<(), Response> {
    declare_campaign_tag_as(u, tag, tag, None)
}

/// Add a tag to the campaign's own declarations under the label the GM
/// knew it by (a V3 import keeps V3's label and colour).
fn declare_campaign_tag_as(
    u: &mut Universe,
    tag: &str,
    label: &str,
    colour: Option<&String>,
) -> Result<(), Response> {
    let d = tags::TagDecl {
        id: tag.to_string(),
        label: label.to_string(),
        about: None,
        why: None,
        group: None,
        source: tags::Source::Authored,
        tier: None,
        colour: colour.cloned(),
        carries: BTreeMap::new(),
        gone: false,
    };
    keep_campaign_tag(
        u,
        BTreeMap::from([(
            format!("{}{tag}", tags::CAMPAIGN_FIELD),
            Value::Text(serde_json::to_string(&d).expect("plain data")),
        )]),
    )
}

/// Write the campaign's own tag or group declarations in its record.
fn keep_campaign_tag(u: &mut Universe, f: BTreeMap<String, Value>) -> Result<(), Response> {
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
    /// The campaign's galaxies from the chronicle: the GM's stored home halo
    /// and every galaxy's inked history edits.
    fn home(&self) -> cosmos::Galaxies {
        cosmos::stored(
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
        let set = BTreeMap::from([(self.root.clone(), f)]);
        let e = author::seal(author_event(
            STACK_ADOPT,
            UniverseTime::ORIGIN,
            self.chronicle.next_stamp(),
            set,
            Publisher::new("gm", "stack", "1"),
        ))?;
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
    /// The stack's classes (`provides.other.classes`): what a place asks of
    /// a person outside is read from them (WX0).
    atlas: std::sync::Arc<sse_sift::Atlas>,
    /// Kept kinds (`provides.other.record`, J1).
    record: sse_record::Registry,
    /// The fact table (launch review 3.5): the built-in names, the stack's
    /// `provides.other.facts` and the kept kinds.
    facts: std::sync::Arc<sse_record::facts::FactTable>,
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
    /// SS1: the parts palette and ship rules in force (built-in base-parts
    /// and base-ships, then the stack's), for `ship_sums`. Moves behind the
    /// settings door (`sse_physics::read`) when it lands.
    /// `reference_tiles`' private Solar System, kept until the stack loads again.
    reference: Option<Universe>,
    /// KR2: the one kept-results store (`sse_kept`), put in force for every
    /// call beside the physics. Every piece of middle work the kernel keeps
    /// lives here, keyed by its record, the physics hash and the kernel
    /// stamp; dropping any of it changes no answer.
    kept: sse_kept::Store,
    /// EXPERIMENT: the work given out to other kernels ([`pool`]).
    queue: pool::Queue,
    /// The kernel stamp in every key: the hash of the kernel's own code where
    /// the host gives it ([`Kernel::set_stamp`]), else the crate version.
    stamp: String,
    /// Who asks (`sse_core::access`): the GM's until a player's session
    /// lowers it (`set_caller`); every request is let in as it (`admit`).
    caller: sse_core::access::Caller,
    /// The caller's intent rules (`set_caller`'s `rules`), for `send_intent`.
    rules: Option<caller::SeatRules>,
    /// BK1: the flows and boxes the stack has under the campaign's own
    /// physics pack, with who provides each, so drafted change sets are
    /// laid over the base, in order, by one composer (`try_changes`).
    base_physics: std::sync::Arc<block_maker::BasePhysics>,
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
        kind: error_kind(code).into(),
        op: None,
        arg: None,
    }
}

/// The kind of an error code, for callers that branch: codes stay free to
/// name the fault exactly, kinds are few and fixed. `other` is never given
/// (`every_error_code_has_a_kind`).
pub fn error_kind(code: &str) -> &'static str {
    match code {
        "no_universe" | "no_stack" | "no_time_settings" | "no_habitats" | "no_formation"
        | "needs_files" => "needs_setup",
        "not_found" | "not_provided" => "not_found",
        "missing_input" | "dimension" | "empty_batch" | "exclusive_tag" | "mixed_batch"
        | "not_a_giant" | "not_aloft" => "bad_argument",
        "already_adopted" | "already_imported" | "already_made" | "not_from_a_sheet" | "taken"
        | "grown_from_star" | "is_a_copy" | "copy_behind" | "copy_differs" | "not_kept" => {
            "conflict"
        }
        "not_started_here" | "not_enough" | "rules" | "capture_apart" | "voyage_too_far"
        | "program_limit" | "not_permitted" | "cannot_fly" | "cannot_hold" | "too_many_tiles"
        | "nothing_to_fix" | "out_of_range" | "cannot_float" | "too_shallow" => "refused",
        "physics" | "eval" | "chronicle" | "record" | "look_ahead" | "internal" => "failed",
        // A pack catalogue that breaks its own rules (sse-catalogue's codes).
        c if c.starts_with("bad_") || c.starts_with("catalogue_") => "bad_argument",
        c if c.starts_with("unknown_") || c.starts_with("no_") => "not_found",
        c if c.ends_with("_refused") => "refused",
        c if c.ends_with("_failed") => "failed",
        _ => "other",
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

/// A ship's mining rate, kg of a resource a second (an authored fact on the
/// ship or its template): what `mine` moves per hour, capped by what is there.
const MINING_RATE: &str = "mining.rate";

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
    u.ensure_run(system, &sa)?;
    let r = inventory::read(
        &u.chronicle,
        &u.seed,
        &sa,
        Some(&text),
        Some(&[kind.to_string()]),
        Some(at_s),
        u.runs.get(system),
        sheet,
        kinds,
        kept,
        None,
        None,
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

/// A request that would not parse: named by the argument it got wrong when
/// one can be found (`nav: missing field `bodies``), else serde's own words.
fn parse_error(req: &str, e: serde_json::Error) -> Response {
    let named = sse_core::json::value(req).ok().and_then(Request::arg_error);
    match named {
        Some(a) => match err(a.code, a.message) {
            Response::Error {
                code,
                message,
                kind,
                ..
            } => Response::Error {
                code,
                message,
                kind,
                op: Some(a.op.into()),
                arg: Some(a.arg.into()),
            },
            other => other,
        },
        None => err("bad_request", e.to_string()),
    }
}

fn in_universe(root: &Address, a: &str) -> Result<Address, Response> {
    let a: Address = a.parse().map_err(|e| err("bad_address", format!("{e}")))?;
    if !root.contains(&a) {
        return Err(err("bad_address", format!("{a} is not in universe {root}")));
    }
    Ok(a)
}

/// May `value` be stored under fact name `field`? Refusals name the table.
fn check_fact(
    facts: &sse_record::facts::FactTable,
    field: &str,
    value: &Value,
) -> Result<(), Response> {
    facts.check(field, value).map_err(|m| {
        err(
            if facts.knows(field) {
                "bad_value"
            } else {
                "unknown_fact"
            },
            m,
        )
    })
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
    systems.order();
    systems.dedup();
    let mut positions = BTreeMap::new();
    if !systems.is_empty() {
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let pins = cosmos::star_pins(&state)?;
        positions = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
            let t_myr = if at.s != i64::MAX {
                clock::galaxy_myr(now, at.s)
            } else {
                clock::galaxy_myr_now(&u.chronicle, now)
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
        "assumed" => SourceLabel::Assumed,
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
pub(crate) fn kernel_atoms_in_force(blocks: &sse_physics::Blocks) -> sse_flow::AtomRegistry {
    let mut r = sse_flow::toy::registry();
    blocks.insert_into(&mut r);
    kernel_blocks(&mut r);
    r
}

/// The blocks the kernel adds to the library: the logic set (J2:
/// `logic.*`, `world.*`, `chance.*`) and the code blocks of crates above
/// the physics (CB2: the climate's stages, `sse.climate.*`; RB6c:
/// formation's, `sse.formation.*` and `sse.secular.*`; RB6: the
/// ground's shapes, `sse_surface::profiles`; RB6w: the weather's,
/// `sse.weather.*`; ND2: light on a wire, `sse_light::blocks`).
pub(crate) fn kernel_blocks(r: &mut sse_flow::AtomRegistry) {
    sse_logic::register(r);
    sse_climate::stages::register(r);
    sse_formation::stages::register(r);
    sse_surface::profiles::register(r);
    sse_weather::stages::register(r);
    sse_light::blocks::register(r);
}

/// The system a NAV op reads: a NAV `fixture`, an inline `nav` system, or a
/// universe `system` (checked in the open universe, its formation run made
/// sure of). The one copy of the "one of three" rule every NAV op shares.
pub(crate) enum NavAsk<'r> {
    Fixture(&'r str),
    Inline(&'r sse_nav::NavSystem),
    System {
        system: &'r str,
        a: Address,
        at_s: Option<i64>,
    },
}

impl<'r> NavAsk<'r> {
    /// Resolve a request's NAV subject; none when no source is given. Two
    /// sources at once are refused.
    fn resolve(
        u: Option<&mut Universe>,
        fixture: Option<&'r str>,
        nav: Option<&'r sse_nav::NavSystem>,
        system: Option<&'r str>,
        at_s: Option<i64>,
    ) -> Result<Option<Self>, Response> {
        Ok(Some(match (fixture, nav, system) {
            (None, None, None) => return Ok(None),
            (Some(f), None, None) => NavAsk::Fixture(f),
            (None, Some(n), None) => NavAsk::Inline(n),
            (None, None, Some(system)) => {
                let u = u.ok_or_else(|| err("no_universe", "open a universe first"))?;
                let a = in_universe(&u.root, system)?;
                u.ensure_run(system, &a)?;
                NavAsk::System { system, a, at_s }
            }
            _ => return Err(NavAsk::none()),
        }))
    }

    /// As `resolve`, when the op needs a source.
    fn need(
        u: Option<&mut Universe>,
        fixture: Option<&'r str>,
        nav: Option<&'r sse_nav::NavSystem>,
        system: Option<&'r str>,
        at_s: Option<i64>,
    ) -> Result<Self, Response> {
        NavAsk::resolve(u, fixture, nav, system, at_s)?.ok_or_else(NavAsk::none)
    }

    fn none() -> Response {
        err(
            "bad_request",
            "give one of a fixture, a nav system or a universe system",
        )
    }

    /// The NAV source to read. A universe system needs the universe
    /// `resolve` checked; `ports` and `air` only reach a universe system.
    fn source<'a>(
        &'a self,
        u: Option<&'a Universe>,
        ports: &'a [String],
        air: bool,
    ) -> nav::Source<'a> {
        match self {
            NavAsk::Fixture(f) => nav::Source::Fixture(f),
            NavAsk::Inline(n) => nav::Source::Inline(n),
            NavAsk::System { system, a, at_s } => {
                let u = u.expect("NavAsk::resolve checked the universe is open");
                nav::Source::System {
                    ch: &u.chronicle,
                    system: a,
                    at_s: *at_s,
                    run: u.runs.get(*system),
                    ports,
                    air,
                    seed: &u.seed,
                }
            }
        }
    }
}

/// What a world gives a flow, by input kind (RB7; [`given_as`]), and where
/// each value came from.
pub(crate) type WorldGiven = BTreeMap<String, (sse_flow::Val, SourceLabel)>;
/// A flow's inputs: its numbers, and what a world gave it.
type FlowGiven = (
    BTreeMap<String, InputValue>,
    BTreeMap<String, sse_flow::Val>,
);

/// How far a thing is from the star that lights it: its own orbit, or its
/// planet's for a moon.
pub(crate) const LIT_FROM: &str = "light.distance";

/// What a world is asked for when `f` leaves `input` to it: its kind, but in
/// a flow that reads a star's light the orbit is the one round that star.
pub(crate) fn given_as<'a>(f: &Flow, input: &'a sse_flow::flow::FlowInputDoc) -> &'a str {
    let lit = || f.doc.inputs.iter().any(|i| i.kind == "star.luminosity");
    if input.kind == "orbit.semi_major_axis" && lit() {
        LIT_FROM
    } else {
        &input.kind
    }
}

impl Kernel {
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
            queue: Default::default(),
            stamp: format!("sse-kernel {KERNEL_VERSION}"),
            caller: sse_core::access::Caller::gm(),
            rules: None,
            jobs: BTreeMap::new(),
            next_job: 1,
            time: None,
            water_zone: None,
            base_physics: Default::default(),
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
        self.body_weather(system, body, at_s, false)
            .map(|(c, epoch_myr, b, moons, _, _)| (c, epoch_myr, b, moons))
    }

    /// [`Self::body_conditions`], with the land and sea its weather stands
    /// over where `map` asks for them: the heights the climate's own land and
    /// coasts are read from (None where there is no ground or no air), and the
    /// system's worlds they were read from.
    #[allow(clippy::type_complexity)]
    fn body_weather(
        &mut self,
        system: &str,
        body: &str,
        at_s: Option<i64>,
        map: bool,
    ) -> Result<
        (
            serde_json::Value,
            f64,
            sse_surface::Body,
            Vec<sse_climate::forcing::MoonPull>,
            Option<sse_surface::kept::BroadMap>,
            adopt::Worlds,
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
        u.ensure_run(system, &a)?;
        let s = sse_surface::settings();
        let w = adopt::worlds_at(&u.chronicle, &u.seed, &a, at_s, u.runs.get(system), &s)?;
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
        // (The moons alone: the orbit track beside them is the ice ages', not the weather's.)
        let moons = ice_ages::moon_pulls(&w.bodies, &b);
        let env = sse_surface::envelope(&s, &b);
        // The epoch the survey reads the body at, so both keep one key:
        // the Orbit atlas's thousand-year date (KR1), so the land and the
        // climate below are reused across nearby dates.
        let epoch_gyr = sse_surface::detail::orbit_epoch_gyr((b.age_gyr + w.shift_gyr).max(0.0));
        let epoch_myr = epoch_gyr * 1000.0;
        // W7c part 2a: the land and coasts the survey reads off the
        // Orbit-level map (stage `climate.land`, KR2), so a re-read reuses them. L7: a real world's land and sea are
        // its measured map's.
        let measured =
            adopt::measured_of(w.facts.get(&b.address)).map_err(|e| err("needs_files", e))?;
        let land = sse_surface::kept::LandAsk::new(
            &s,
            &env,
            &u.seed,
            epoch_gyr,
            b.oceans,
            measured.as_ref().map(|m| m.world.as_str()),
        );
        let map = (map && env.kind != "cloud-deck" && b.pressure_bar > 0.0)
            .then(|| sse_surface::kept::BroadMap::of(&land))
            .transpose()
            .map_err(|e| err("needs_files", e))?;
        let mut x = (*sse_kept::get::<sse_surface::kept::Land>(&land)).clone();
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
            map,
            w,
        ))
    }

    /// Handle one JSON request; always returns one JSON response.
    pub fn handle_json(&mut self, req: &str) -> String {
        #[cfg(test)]
        if let Some(answer) = pool_tests::through_a_pool(self, req) {
            return answer;
        }
        let resp = match serde_json::from_str::<Request>(req) {
            Ok(r) => self.handle(r),
            Err(e) => parse_error(req, e),
        };
        serde_json::to_string(&resp).expect("responses serialise")
    }

    /// OT2: handle one JSON request on the binary lane ([`lane`]): the same
    /// answer as [`Kernel::handle_json`], except that byte fields (packed
    /// tile and ground channels) are set aside as segments, in order, and
    /// the answer names each by its index.
    pub fn handle_lane(&mut self, req: &str) -> (String, Vec<lane::Segment>) {
        lane::open(|| self.handle_json(req))
    }

    /// ER1: the physics in force (the last stack loaded, or none yet).
    pub fn physics(&self) -> &std::sync::Arc<sse_physics::Physics> {
        &self.physics
    }

    pub fn handle(&mut self, mut req: Request) -> Response {
        // ER1: the physics in force for the whole call, with its two views:
        // the stack's constants (MP1c; DM6: read at the call's date when any
        // constant has a history) and its sheet for the Look up block (MP17a).
        let physics = self.physics.clone();
        // SD4: in force from here, so the date itself is read against this
        // stack's present.
        let _in_force = sse_physics::Scope::new(&physics);
        if let Err(r) = self.admit(&mut req) {
            return r;
        }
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
        // An imported save brings events this kernel did not write: the
        // gate holds the kernel's own writes, so it skips an import.
        #[cfg(debug_assertions)]
        let gate = !matches!(
            req,
            Request::ImportChronicle { .. } | Request::TakeCopy { .. }
        );
        #[cfg(debug_assertions)]
        let before = self.event_counts();
        let asked = req.op();
        let asked_at = req.at_s();
        let r = sse_physics::with(&physics, c, || {
            sse_kept::with(&kept, ctx, || match self.dispatch(req) {
                Ok(r) => r,
                // Every error says which op it answers.
                Err(Response::Error {
                    code,
                    message,
                    kind,
                    op,
                    arg,
                }) => Response::Error {
                    code,
                    message,
                    kind,
                    op: op.or_else(|| Some(asked.into())),
                    arg,
                },
                Err(r) => r,
            })
        });
        // CT1: what ran for this call ran for the date it was asked at.
        sse_physics::starts::date_notes(&physics, || self.asked_date(asked_at));
        #[cfg(debug_assertions)]
        if gate {
            self.gate_fact_names(before);
        }
        r
    }

    /// Where each chronicle of the open universe ends (its root, main and
    /// record lengths), for the debug fact-name gate.
    #[cfg(debug_assertions)]
    fn event_counts(&self) -> Option<(Address, u64, u64)> {
        self.universe
            .as_ref()
            .map(|u| (u.root.clone(), u.chronicle.len(), u.record.len()))
    }

    /// Debug builds (every test): every fact name a call wrote into the
    /// universe's chronicles is in the fact table, so the whole test suite
    /// holds the kernel's own writes to the table, not only authored ones.
    #[cfg(debug_assertions)]
    fn gate_fact_names(&self, before: Option<(Address, u64, u64)>) {
        let Some(u) = self.universe.as_ref() else {
            return;
        };
        let (main_from, record_from) = match before {
            Some((root, m, r)) if root == u.root && m <= u.chronicle.len() => (m, r),
            _ => (0, 0),
        };
        let facts = self.facts();
        let from_record = (record_from as usize).min(u.record.events().len());
        let new = u.chronicle.events()[main_from as usize..]
            .iter()
            .chain(&u.record.events()[from_record..]);
        for e in new {
            let p = &e.body.payload;
            let names = p
                .set
                .values()
                .flat_map(|m| m.keys())
                .chain(p.unset.values().flatten());
            for f in names {
                assert!(
                    facts.knows(f),
                    "{} event wrote the fact {f:?}, which no pack declares: add it to crates/sse-record/fact-table.json (or the pack's provides.other.facts), or use a declared name",
                    e.body.kind
                );
            }
        }
    }

    /// KR2: the kept-results store (its mode, budget and counts by stage).
    pub fn kept(&self) -> &sse_kept::Store {
        &self.kept
    }

    /// A lab op's seed: the one asked for, else the open universe's (launch
    /// review 3.12: no read falls back to a fixed text while a campaign is
    /// open, so a campaign's own seed reaches every draw). With no universe
    /// open, the op's documented default (`"sse4"`) still applies.
    pub(crate) fn seed_or_universe(&self, seed: Option<String>) -> Option<String> {
        seed.or_else(|| self.universe.as_ref().map(|u| u.seed_text.clone()))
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
    /// the request's `at_s` (the far future meaning "now"), else the
    /// campaign's now: a date on the one axis, read as Gyr by dividing.
    fn dated(&self, req: &Request) -> Option<f64> {
        let r = &self.observe.reference;
        if !sse_core::constants::Constants::IDS
            .iter()
            .any(|id| r.has_history(id))
        {
            return None;
        }
        Some(self.asked_date(req.at_s()) as f64 / clock::JULIAN_YEAR_S / 1.0e9)
    }

    /// The date a call is asked at, seconds from the origin: its own `at_s`
    /// (the far future meaning "now"), else the campaign's now.
    fn asked_date(&self, at_s: Option<i64>) -> i64 {
        match at_s {
            Some(s) if s < i64::MAX => s,
            _ => self
                .universe
                .as_ref()
                .map_or_else(clock::present_s, |u| clock::campaign_now_s(&u.chronicle)),
        }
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
                let req = si::to_request(intent, seat, at_s)
                    .ok_or_else(|| err("bad_intent", "this intent has no kernel request"))?;
                let req: Request =
                    serde_json::from_value(req).map_err(|e| err("bad_intent", e.to_string()))?;
                // A `write` names any shared write by op: never a read, and never a door op itself.
                let d = req.def();
                if d.reads
                    || matches!(
                        req,
                        Request::SendIntent { .. }
                            | Request::IntentDecide { .. }
                            | Request::SetCaller { .. }
                            | Request::Replay { .. }
                    )
                {
                    return Err(err(
                        "bad_intent",
                        format!("{} is not a write an intent can carry", d.op),
                    ));
                }
                // What a person typed stands (ED16); a `write` keeps the date it names.
                let req = if matches!(k.doc.kind.as_str(), "set_value" | "set_values") {
                    self.dated_to_hold(req)
                } else {
                    req
                };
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
        u.ensure_run(&key, a)?;
        let s = sse_surface::settings();
        let w = adopt::worlds_at(&u.chronicle, &u.seed, a, None, u.runs.get(&key), &s)?;
        w.spec.ok_or_else(|| {
            err(
                "no_star",
                format!("{a} has no star with a mass and an age to set"),
            )
        })
    }

    /// "Make this system this old, today" (top-level design 12.2, 17.1).
    fn age_system(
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
                &cosmos::stored(&all, &u.root),
                cosmos::OriginAt {
                    age_gyr: age_myr / 1000.0,
                    elapsed_gyr: clock::elapsed_myr(&u.chronicle) / 1000.0,
                    r_now_kpc: place("system.galactic_r").map(|r| {
                        r / (1e3 * sse_physics::constant_or_base("pc").expect("sheet row pc"))
                    }),
                    phi_now_deg: place("system.galactic_phi").map(f64::to_degrees),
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
        f.insert(
            clock::AGE_SHIFT.to_string(),
            Value::Float(shift * clock::MYR_S),
        );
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
            // The fact table's SI: seconds, metres, radians.
            let gyr = 1e9 * sse_core::quantity::consts::JULIAN_YEAR;
            let kpc = 1e3 * sse_physics::constant_or_base("pc").expect("sheet row pc");
            g.insert("origin.birth".to_string(), fl(o.birth_gyr * gyr));
            g.insert("origin.age".to_string(), fl(o.age_gyr * gyr));
            g.insert("origin.birth_r".to_string(), fl(o.birth_r_kpc * kpc));
            g.insert(
                "origin.birth_phi".to_string(),
                fl(o.birth_phi_deg.to_radians()),
            );
            g.insert("origin.now_r".to_string(), fl(o.now_r_kpc * kpc));
            g.insert("origin.migrated".to_string(), fl(o.migrated_kpc * kpc));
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
        let said = self.flow_tags(at_s);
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
            let t: std::collections::BTreeSet<String> = flow_tags::tags_on(
                &self.observe.rules,
                &subject,
                &sse_sift::authored_tags(f),
                Some(&u.seed),
                said.get(&a.to_string()),
            )
            .into_keys()
            .collect();
            if !t.is_empty() {
                tags.insert(a.clone(), t);
            }
        }
        Ok((state, tags))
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
        let description = match self.promote(address)? {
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
                e: Some(c.e),
            })
            .collect();
        let pins = serde_json::json!({
            "count": 1 + companions.len().min(2),
            "companions": companions,
        });
        // `with_stars` gives the galaxy's now in Myr; the birth reads Gyr.
        cosmos::with_stars(&seed, &root, &home, None, |st, now_myr| {
            let b = serde_json::to_value(st.birth(&s)).expect("plain data");
            Ok((b, (now_myr + elapsed_myr) / 1000.0, pins))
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
            &home,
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
                    // A measured star is laid where it was measured to be;
                    // the drawn star it takes is only the one it stands for.
                    let stated = match &chosen {
                        Some(_) => None,
                        None => sightings::stated(st, &state, sys, now_myr)
                            .map_err(|e| err("bad_place", e))?,
                    };
                    let place = match &stated {
                        Some(o) => {
                            let sun = sse_cosmos::slot::suns_place(st, t);
                            let (at, sun) = (st.to_grid(o.xyz(t), t), st.to_grid(sun, t));
                            Some([at[0] - sun[0], at[1] - sun[1], at[2] - sun[2]])
                        }
                        None => slot::map_pc(&state, &root, sys),
                    };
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
                        None => sse_cosmos::slot::find(st, t, place, &pins, &a.wanted, &w.cp.slot),
                    };
                    match found {
                        Ok(f) => {
                            let (mut laid, mut over) = slot::lay_over(&f.star, &a, t / 1000.0);
                            let measured = stated.is_some();
                            if let Some(o) = stated {
                                laid.orbit = o;
                                over.push("orbit".into());
                            }
                            pins.retain(|p| Some(&p.address) != old.as_ref());
                            pins.push(laid.clone());
                            plans.push(Ok(Plan {
                                system: sys.clone(),
                                old,
                                drawn: f.star,
                                laid,
                                over,
                                by: if measured { sightings::BY.into() } else { f.by },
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
                    sse_resolve::thing::KEEP_KIND,
                )?;
            }
            put(
                &p.laid.address,
                slot::pin_facts(&p.laid, &p.drawn, &p.system, &p.over),
                Evidence::Authored,
                sse_resolve::thing::KEEP_KIND,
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
    fn slot_of(&mut self, system: &str) -> Result<serde_json::Value, Response> {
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
        let (place, now_gyr) = cosmos::with_stars(&seed, &root, &home, None, |st, now_myr| {
            let t = now_myr + elapsed_myr;
            let xyz = st.at(&pin, t).xyz_pc;
            let in_home = star.to_string().starts_with(&format!("{}/", st.galaxy));
            // The cell that lists it now: a cell's systems are those in it at
            // its frame's start (`Stars::cell`), so the slot's cell is read
            // there too, or a star that crossed a cell face since would be
            // named in one cell and listed in its neighbour.
            let t0 = st.frame_of(t) as f64 * st.params.frame_myr;
            let cell = st.cell_at(st.at(&pin, t0).xyz_pc, t0);
            Ok((
                serde_json::json!({
                    "galaxy": st.galaxy.to_string(),
                    "in_home": in_home,
                    "cell": cell,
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
            &home,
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
            Some(Value::Text(t)) => sse_core::json::from_text(t).ok(),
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
    fn history_of_site(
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
        let pins = cosmos::star_pins(&state)?;
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        cosmos::with_world(&seed, &root, &home, None, |st, w, now_myr| {
            let now = now_myr + elapsed_myr;
            let from = from_myr.unwrap_or(pin.birth_gyr * 1000.0).max(0.0);
            let to = to_myr.unwrap_or(now);
            if !(from.is_finite() && to.is_finite() && from < to) {
                return Err(err("bad_request", "the window must run forwards"));
            }
            let ev = sse_cosmos::events::Events {
                env: st.env,
                halo: w.host,
                edits: home.inks(&w.host.address),
                green: w.cp.green.clone(),
                stars: st.params.clone(),
                params: w.cp.events.clone(),
                seed,
            };
            let site = sse_cosmos::events::EventSite {
                address: star.clone(),
                path: sse_cosmos::events::SitePath::Orbit(pin.orbit.clone()),
            };
            let mut x = ev
                .exposure(&site, from, to)
                .map_err(|e| err("bad_request", e))?;
            // LG2: over the campaign's lived time the close passes are the
            // real ones of the star field, and the drawn ones there go.
            let (ra, rb) = local_stars::real_pass_span(st, now_myr, now);
            let (ra, rb) = (ra.max(from), rb.min(to));
            let au = sse_physics::warmth::au_m();
            let pc = sse_physics::constant_or_base("pc").unwrap_or(f64::NAN);
            let mut real = 0;
            if ra < rb {
                x.hits.retain(|h| {
                    !(h.kind == sse_cosmos::events::Kind::Encounter
                        && h.occurred_myr >= ra
                        && h.occurred_myr < rb)
                });
                for p in local_stars::real_passes(st, &pins, &pin, ra, rb)? {
                    let (b, v, mass) = (p.closest_pc, p.speed_kms, p.star.mass_msun);
                    let shower = b <= w.cp.events.shower_pc;
                    let who = &p.star.address;
                    x.hits.push(sse_cosmos::events::Hit {
                        kind: sse_cosmos::events::Kind::Encounter,
                        id: format!("{star}/pass/{who}"),
                        occurred_myr: p.closest,
                        activated_myr: p.closest,
                        until_myr: p.closest,
                        distance_pc: b,
                        harmful: false,
                        remnant: false,
                        shower,
                        dose: mass / (b.max(1.0e-4) * v.max(1.0)),
                        passage: Some([b, v, mass]),
                        why: format!(
                            "{who}, a {mass:.2} solar-mass star of the galaxy's own field, passes {:.0} au away at {v:.0} km/s{}",
                            b * pc / au,
                            if shower { "; it shakes the outer comet cloud and a comet shower falls inward over the next few Myr" } else { "" }
                        ),
                    });
                    real += 1;
                }
                x.hits.sort_by(|a, b| {
                    a.activated_myr
                        .total_cmp(&b.activated_myr)
                        .then_with(|| a.id.cmp(&b.id))
                });
            }
            // What each pass strips: the orbit beyond which it unbinds the
            // system's bodies, and whether the passer could keep one.
            let host = pin.mass_msun + pin.companions.iter().map(|c| c.mass_msun).sum::<f64>();
            let worlds = local_stars::worlds_of(&state, &sys);
            let mut passes = vec![];
            for h in &x.hits {
                let Some([b, v, mass]) = h.passage else {
                    continue;
                };
                let (loose, keeps) = local_stars::pulls_loose(host, mass, b, v)?;
                passes.push(serde_json::json!({
                    "id": h.id,
                    "t_myr": h.occurred_myr,
                    "real": h.id.contains("/pass/"),
                    "strips_beyond_au": loose / au,
                    "capture_possible": keeps,
                    "worlds_beyond": worlds
                        .iter()
                        .filter(|w| w.1 > loose)
                        .map(|w| w.0.clone())
                        .collect::<Vec<_>>(),
                }));
            }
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
                "real_passes": {"from_myr": ra, "to_myr": rb.max(ra), "found": real},
                "passes": passes,
                "worlds_checked": worlds.len(),
                "model": [
                    "G6's event layer on the slot star's own orbit: supernovae, kilonovae and gamma-ray bursts from every cell the path comes within reach of, per time bin, from the galaxy's rates there; nucleus episodes, mergers and starbursts of the galaxy; close passes and spiral-arm crossings (sse-cosmos events.rs)",
                    "LG2: over the campaign's lived time (real_passes, anchored at its start, at most 10 Myr) the close passes are the galaxy's own stars passing on their orbits; the drawn ones there are dropped, so none is counted twice. Outside it they are drawn from the same rate",
                    "passes: the orbit beyond which each pass unbinds the system's bodies (impulse approximation; never more than the pass distance), the system's own worlds out there (worlds_beyond: on its record they stay until a GM or the history writes them gone), and whether the passer is slow enough to keep one",
                ],
            }))
        })
    }

    /// `read_galaxy_events` (TF2): the nested event draw over a window and region
    /// of the home galaxy, each burst checked against the charted worlds.
    fn galaxy_events(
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
        cosmos::with_world(&seed, &root, &home, None, |st, w, now_myr| {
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
                edits: home.inks(&w.host.address),
                green: w.cp.green.clone(),
                stars: st.params.clone(),
                params: w.cp.events.clone(),
                seed,
            };
            let p = &ev.params;
            let mid = 0.5 * (from_myr + to_myr);
            let (blo, bhi) = ev.tree_box(mid);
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
            found.order_by(|a, b| a.t_myr.total_cmp(&b.t_myr).then_with(|| a.id.cmp(&b.id)));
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

    /// `promote_star` (Y7a): draw a fill star once and store it whole. A
    /// look at a star keeps it (the star level's row says `look_keeps`: an
    /// unkept star is redrawn every frame and would vanish); a star already
    /// held whole, pinned or kept, writes nothing.
    fn promote(&mut self, address: &str) -> Result<Response, Response> {
        let (address, already, event_id, description, state_hash) =
            self.keep_star(address, sse_resolve::Keep::Look, true)?;
        Ok(Response::StarPromoted {
            address,
            already,
            event_id,
            description,
            state_hash,
        })
    }

    /// Keep a star for `why` through the one engine. The first keep draws
    /// it and stores its whole description; a later keep for a new reason
    /// adds the reason only. With `look_is_enough`, a star already held
    /// whole for any reason writes nothing (the old `promote_star` answer).
    #[allow(clippy::type_complexity)]
    pub(crate) fn keep_star(
        &mut self,
        address: &str,
        why: sse_resolve::Keep,
        look_is_enough: bool,
    ) -> Result<(String, bool, Option<String>, serde_json::Value, String), Response> {
        let lib = self.observe.names.clone();
        let u = self.universe()?;
        let a = in_universe(&u.root, address)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let hash = |c: &Chronicle| c.state_at(UniverseTime::seconds(i64::MAX)).hash().hex();
        let publisher = || Publisher::new("sse.base-cosmology", "stars", "1");
        if let Some(Value::Text(t)) = state
            .facts
            .get(&a)
            .and_then(|f| f.get(cosmos::STAR_DESCRIPTION))
        {
            let description: serde_json::Value =
                sse_core::json::from_text(t).map_err(|e| err("bad_record", format!("{e}")))?;
            let mut id = None;
            if !look_is_enough {
                let thing = sse_resolve::kept(&state, &a).unwrap_or_else(|| {
                    levels::star_thing(&a, sse_resolve::How::Drawn, BTreeMap::new())
                });
                if let Some(e) =
                    sse_resolve::keep_event(&u.chronicle, &state, &thing, why, publisher())
                        .map_err(|e| err("bad_event", format!("{e}")))?
                {
                    id = Some(
                        u.chronicle
                            .append(e)
                            .map_err(|e| err("chronicle", format!("{e}")))?
                            .hex(),
                    );
                }
            }
            return Ok((
                a.to_string(),
                id.is_none(),
                id,
                description,
                hash(&u.chronicle),
            ));
        }
        if !levels::levels()
            .get(levels::STAR)
            .is_some_and(|row| row.keeps(why))
        {
            return Err(err(
                "bad_request",
                format!("the star level does not keep on {}", why.name()),
            ));
        }
        let drawn = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, _| {
            let s = st
                .draw_one(&a)
                .map_err(|e| err("bad_address", e))?
                .ok_or_else(|| err("not_found", format!("no star system drawn at {a}")))?;
            Ok(st.promote(&s))
        })?;
        let mut f = levels::star_facts(&drawn);
        // NM2: looking promotes, and a promoted star's names are fixed with it.
        let mut after = state.clone();
        after.facts.insert(a.clone(), f.clone());
        if let Some(fixed) = names::fixes(&after, &lib, &u.seed, &u.root, &a).remove(&a) {
            f.extend(fixed);
        }
        let thing = levels::star_thing(&a, sse_resolve::How::Drawn, f);
        let e = sse_resolve::keep_event(&u.chronicle, &state, &thing, why, publisher())
            .map_err(|e| err("bad_event", format!("{e}")))?
            .expect("an unkept star always keeps");
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok((
            a.to_string(),
            false,
            Some(id.hex()),
            serde_json::to_value(&drawn).expect("plain data"),
            hash(&u.chronicle),
        ))
    }

    fn universe(&mut self) -> Result<&mut Universe, Response> {
        self.universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))
    }

    /// The fact table in force: the stack's, or the built-in names alone
    /// before any stack is loaded.
    fn facts(&self) -> std::sync::Arc<sse_record::facts::FactTable> {
        if !self.observe.facts.is_empty() {
            return self.observe.facts.clone();
        }
        static BUILTIN: std::sync::OnceLock<std::sync::Arc<sse_record::facts::FactTable>> =
            std::sync::OnceLock::new();
        BUILTIN
            .get_or_init(|| {
                std::sync::Arc::new(
                    fact_table(&[], &sse_record::Registry::default())
                        .expect("the built-in fact table reads"),
                )
            })
            .clone()
    }

    fn edit_event(
        u: &Universe,
        facts: &sse_record::facts::FactTable,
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
        cosmos::check_inked(&u.seed, &u.root, &a, &edit.field, &edit.value)?;
        let v = json_to_value(&edit.value).map_err(|e| err("bad_value", e))?;
        check_fact(facts, &edit.field, &v)?;
        let set = BTreeMap::from([(a, BTreeMap::from([(edit.field.clone(), v)]))]);
        let t = UniverseTime::seconds(edit.occurred_at_s);
        let mut body = EventBody {
            evidence: author::evidence(edit.impossible),
            ..author_event(
                kinds::AUTHORED_SET,
                t,
                stamp,
                set,
                Publisher::new("gm", "edit", "1"),
            )
        };
        motion::hand_over(&u.chronicle, &mut body, edit.occurred_at_s);
        author::seal(body)
    }

    /// `withdraw` and `restore`: the authored `withdrawn` mark on one
    /// address (paste support, `withdraw.rs`).
    pub(crate) fn set_withdrawn(
        &mut self,
        address: &str,
        at_s: i64,
        on: bool,
    ) -> Result<Response, Response> {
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
        let facts = self.facts();
        let u = self.universe()?;
        let e = Self::edit_event(u, &facts, &edit, u.chronicle.next_stamp())?;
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
        let mut body = author_event(
            kinds::AUTHORED_SET,
            t,
            u.chronicle.next_stamp(),
            set,
            Publisher::new("gm", "withdraw", "1"),
        );
        motion::hand_over(&u.chronicle, &mut body, at_s);
        let ev = author::seal(body)?;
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
        world: &WorldGiven,
    ) -> Result<FlowGiven, Response> {
        let mut out = BTreeMap::new();
        let mut typed = BTreeMap::new();
        let kinds = &self.stack.as_ref().unwrap().0.kinds;
        for fi in &flow.doc.inputs {
            if !fi.is_number() {
                let (v, _) = world.get(&fi.kind).ok_or_else(|| {
                    err(
                        "missing_input",
                        if sse_climate::stages::is_world_kind(&fi.kind) {
                            format!("{} reads a world's climate: say which world", flow.doc.id)
                        } else if fi.kind == sse_formation::stages::MANIFEST_KIND {
                            format!(
                                "{} reads how a star system was made: say which system",
                                flow.doc.id
                            )
                        } else {
                            format!("input {} ({}) can't be given here", fi.name, fi.kind)
                        },
                    )
                })?;
                if fi.kind == sse_light::blocks::MAKEUP_KIND
                    && !matches!(v, sse_flow::Val::Record(_))
                {
                    let m = format!("{} is not known for this world", fi.kind);
                    return Err(err("missing_input", m));
                }
                typed.insert(fi.name.clone(), v.clone());
                continue;
            }
            let dim = kinds[&fi.kind].dim;
            let Some(spec) = inputs.get(&fi.name) else {
                let missing = |m: String| err("missing_input", m);
                let (v, source) = match world.get(given_as(flow, fi)) {
                    Some((sse_flow::Val::Number(v), source)) => (*v, *source),
                    // `known_of` says of what it has none.
                    Some(_) => {
                        let m = format!("{} is not known for this world", fi.kind);
                        return Err(missing(m));
                    }
                    None => return Err(missing(format!("input {} is required", fi.name))),
                };
                let q = Quantity::si(v, dim);
                out.insert(fi.name.clone(), InputValue { q, source });
                continue;
            };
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
        Ok((out, typed))
    }

    /// RB7: what a world gives a flow, by the kind of the input that asks
    /// for it: its climate conditions, built by the one function the weather
    /// reads (`body_conditions`), and the climate's name for that world and
    /// date. No world: nothing.
    ///
    /// CT1: a number that `asked` (flows, each with the inputs it was given)
    /// leaves out is the world's own fact, under the name a chain attached
    /// to the world would read it by, so any flow can be run for any world.
    pub(crate) fn world_given<'a>(
        &mut self,
        world: Option<&FlowWorld>,
        at_s: Option<i64>,
        asked: impl IntoIterator<Item = (&'a str, &'a BTreeMap<String, InputSpec>)>,
    ) -> Result<WorldGiven, Response> {
        let Some(w) = world else {
            return Ok(WorldGiven::new());
        };
        // A flow that is not in force yet (a draft of one) reads a climate.
        let (mut climate, mut formed) = (false, false);
        let mut numbers = std::collections::BTreeSet::new();
        for (flow, given) in asked {
            match self.stack.as_ref().and_then(|(_, fs)| fs.get(flow)) {
                None => (climate, formed) = (true, w.system.is_some()),
                Some(f) => {
                    // Each record says who gives it. ND1: what an air is
                    // made of is the world's own fact, like its numbers.
                    for i in f.doc.inputs.iter().filter(|i| !i.is_number()) {
                        match i.kind.as_str() {
                            sse_light::blocks::MAKEUP_KIND => {
                                numbers.insert(i.kind.clone());
                            }
                            sse_formation::stages::MANIFEST_KIND => formed = true,
                            _ => climate = true,
                        }
                    }
                    numbers.extend(
                        f.doc
                            .inputs
                            .iter()
                            .filter(|i| i.is_number() && !given.contains_key(&i.name))
                            .map(|i| given_as(f, i).to_string()),
                    );
                }
            }
        }
        let mut out = WorldGiven::new();
        if let (false, Some(system), Some(body)) = (numbers.is_empty(), &w.system, &w.body) {
            out = self.known_of(system, body, at_s, numbers)?;
        }
        if climate {
            out.extend(self.climate_given(w, at_s)?);
        }
        if let (true, Some(system)) = (formed, &w.system) {
            out.extend(self.formation_given(system)?);
        }
        Ok(out)
    }

    /// RB6c: what a generated star system was formed from, for a flow that
    /// asks. An authored system was not formed, so it gives nothing.
    fn formation_given(&mut self, system: &str) -> Result<WorldGiven, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        u.ensure_run(system, &a)?;
        let Some(run) = u.runs.get(system) else {
            return Ok(WorldGiven::new());
        };
        let m = sse_flow::Val::held(run.history.manifest.clone());
        Ok(BTreeMap::from([(
            sse_formation::stages::MANIFEST_KIND.to_string(),
            (m, SourceLabel::Resolved),
        )]))
    }

    fn climate_given(&mut self, w: &FlowWorld, at_s: Option<i64>) -> Result<WorldGiven, Response> {
        let (c, epoch_myr): (sse_climate::Conditions, f64) = match (&w.fixture, &w.system, &w.body)
        {
            (Some(f), None, None) => (weather::fixture(f)?, 0.0),
            (None, Some(system), Some(body)) => {
                let (c, epoch_myr, _, _) = self.body_conditions(system, body, at_s)?;
                let c = serde_json::from_value(c).map_err(|e| err("internal", e.to_string()))?;
                (c, epoch_myr)
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "a world is a system and one of its bodies, or a fixture",
                ))
            }
        };
        let key = sse_climate::climate::key(&c, sse_climate::climate::Level::Orbit, epoch_myr);
        let c = sse_flow::Val::from_serde(&c).map_err(|e| err("internal", e))?;
        Ok(BTreeMap::from([
            (
                sse_climate::stages::CONDITIONS_KIND.to_string(),
                (c, SourceLabel::Resolved),
            ),
            (
                sse_climate::stages::KEY_KIND.to_string(),
                (sse_flow::Val::Text(key), SourceLabel::Resolved),
            ),
        ]))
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
        let scene = self.scene_with(audience, scope, data_view, at_s, observe, None)?;
        Ok(Response::Scene {
            scene_hash: scene.hash().hex(),
            scene: serde_json::to_value(&scene).expect("scenes are plain data"),
        })
    }

    /// The scene `scene_op` answers with. With `sets`, what the campaign's own
    /// chains set is already worked out: for a scene of the whole universe
    /// that is to have every system's.
    pub(crate) fn scene_with(
        &mut self,
        audience: String,
        scope: String,
        data_view: Option<String>,
        at_s: i64,
        observe: Option<serde_json::Value>,
        sets: Option<world_chains::Sets>,
    ) -> Result<sse_observe::scene::Scene, Response> {
        let scope: Address = scope
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        if let Some(scene) = self.scene_of_copy(audience.clone(), &scope, at_s) {
            return Ok(scene);
        }
        let sets = match sets {
            Some(s) => s,
            None => self.sets_around(&scope, at_s)?,
        };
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
        // What players know is what they know now: news dated later than the
        // campaign's own now has not reached them, whatever date is asked.
        let now = (audience != sse_observe::scene::GM && at_s == i64::MAX)
            .then(|| orbits::campaign_now(&u.chronicle, &u.root).0)
            .flatten();
        let to_come = |e: &&Event| {
            now.is_some_and(|n| {
                e.body.activated_at > e.body.occurred_at
                    && e.body.activated_at > UniverseTime::seconds(n)
            })
        };
        let mut state = sse_chronicle::fold(
            u.chronicle
                .events()
                .iter()
                .filter(|e| e.body.kind != sse_chronicle::kinds::OBSERVE_GRANT || !to_come(e)),
            UniverseTime::seconds(at_s),
        );
        // Paste support: withdrawn subjects are not in the scene.
        withdraw::drop_withdrawn(&mut state.facts);
        world_chains::lay_over(&mut state.facts, &sets);
        // AT17 (Alex, 1 Jan 2027): a star's formal class is read off its
        // facts, never kept, so a player's scene is given it here, to be
        // disclosed like any other. The GM's has it with the resolved system.
        if audience != sse_observe::scene::GM {
            for row in state.facts.values_mut() {
                if let Some(c) = adopt::star_class(row) {
                    row.entry("star.spectral_class".to_string())
                        .or_insert(Value::Text(c.code));
                }
            }
        }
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
        let said = self.flow_tags(at_s);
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
            for t in flow_tags::tags_on(
                &self.observe.rules,
                &subject,
                authored.get(a).unwrap_or(&none),
                Some(&u.seed),
                said.get(&a.to_string()),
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
        let notes = sse_record::notes_at(
            u.record.events().iter().filter(|e| !to_come(e)),
            UniverseTime::seconds(at_s),
        );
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
        sse_observe::build_scene_through(&inp, &audience, &scope, data_view.as_deref())
            .map_err(|e| err("bad_data_view", e))
    }

    /// CT3: what the campaign's own chains set in the system `scope` is in.
    /// A wider scope (a sector, the universe) reads the record as it is: its
    /// systems are worked out when each is opened.
    pub(crate) fn sets_around(
        &mut self,
        scope: &Address,
        at_s: i64,
    ) -> Result<world_chains::Sets, Response> {
        if !world_chains::sets_any(|_| true) || self.universe.is_none() {
            return Ok(world_chains::Sets::new());
        }
        let u = self.universe()?;
        let mut system = None;
        let mut up = Some(scope.clone());
        while let Some(a) = up.filter(|a| a.segments().len() > u.root.segments().len()) {
            up = a.parent();
            if a.last().kind() == "sys" {
                system = Some(a);
            }
        }
        let Some(a) = system.filter(|a| u.root.contains(a)) else {
            return Ok(world_chains::Sets::new());
        };
        let key = a.to_string();
        u.ensure_run(&key, &a)?;
        let at_s = (at_s != i64::MAX).then_some(at_s);
        match world_chains::sets_of(&u.chronicle, &u.seed, &a, at_s, u.runs.get(&key)) {
            // A system with no facts yet has nothing to set.
            Err(Response::Error { code, .. }) if code == "unknown_system" => {
                Ok(world_chains::Sets::new())
            }
            r => r,
        }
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
        let r = self.on_system_line(&system, branch.as_deref(), |ch, seed, run| {
            adopt::resolved_system(
                ch,
                seed,
                &a,
                at_s,
                tiles.as_deref().unwrap_or(&[]),
                ask,
                run,
            )
        })?;
        let u = self.universe()?;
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
            frame: frame::of(&u.seed, &a)?.json(),
        })
    }

    /// Runs `read` with a what-if `branch` in the main line's place, for ops
    /// whose work reads the universe in many places. The branch's line is a
    /// copy, put away after: nothing `read` does to it is kept. What the
    /// reads keep is filed by what they were worked out from, so a what-if's
    /// answer never stands in for the main line's.
    pub(crate) fn on_line<T>(
        &mut self,
        branch: Option<String>,
        read: impl FnOnce(&mut Kernel) -> Result<T, Response>,
    ) -> Result<T, Response> {
        let Some(b) = branch else {
            return read(self);
        };
        let u = self.universe()?;
        let id = u
            .branches
            .get(&b)
            .ok_or_else(|| err("unknown_branch", b.clone()))?;
        let line = u
            .chronicle
            .branch_as_main(id)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        let main = std::mem::replace(&mut u.chronicle, line);
        let answer = read(self);
        self.universe()?.chronicle = main;
        answer
    }

    /// Runs `read` on one system's line: the main chronicle, or a what-if
    /// `branch` read as if it were the main line, with the system's
    /// formation run (formed once and kept) where it was formation-adopted.
    pub(crate) fn on_system_line<T>(
        &mut self,
        system: &str,
        branch: Option<&str>,
        read: impl FnOnce(
            &Chronicle,
            &Seed,
            Option<&sse_formation::pipeline::SystemRun>,
        ) -> Result<T, Response>,
    ) -> Result<T, Response> {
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
        u.ensure_run(system, &a)?;
        let what_if = match branch {
            Some(b) => {
                let id = u
                    .branches
                    .get(b)
                    .ok_or_else(|| err("unknown_branch", b.to_string()))?;
                Some(
                    u.chronicle
                        .branch_as_main(id)
                        .map_err(|e| err("chronicle", format!("{e}")))?,
                )
            }
            None => None,
        };
        read(
            what_if.as_ref().unwrap_or(&u.chronicle),
            &u.seed,
            u.runs.get(system),
        )
    }

    fn dispatch(&mut self, req: Request) -> Result<Response, Response> {
        req.route(self)
    }
}

#[cfg(test)]
mod tests;

/// The system a body belongs to: its nearest `sys` ancestor (itself if it is
/// one), or its parent when there is none.
pub(crate) fn system_of(a: &Address) -> Option<Address> {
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
    file.worlds.order_by(|a, b| a.hex.cmp(&b.hex));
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
    rows.order_by(|a, b| a.0.cmp(&b.0));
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
    inline: Option<&sse_nav::NavSystem>,
    system: Option<&str>,
) -> Result<Option<sse_nav::NavSystem>, Response> {
    let Some(w) = NavAsk::resolve(Some(&mut *u), fixture, inline, system, None)? else {
        return Ok(None);
    };
    Ok(Some(nav::nav_system(w.source(Some(u), &[], false))?.0))
}

/// Two handlers stay beside the kernel for now, each because of a ledger kept by
/// file: `ship_power` still reads the nav scenario settings and the Sun's flux
/// from the sheet directly (two side doors on the ER ledger for this file,
/// `handover/packages/ER-side-doors.txt`), and `jump_map` hands sse-nav its date
/// as a double (one line on the TP1 ledger for this file,
/// `handover/packages/TP1-float-dates.txt`). Move each to its family file under
/// `ops/` when its ledger lines are gone.
impl Kernel {
    pub(crate) fn ship_power(
        &mut self,
        args::ShipPower {
            ship,
            flux_w_m2,
            at_s,
            radiator,
        }: args::ShipPower,
    ) -> Result<Response, Response> {
        let s = sse_nav::settings();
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
        Ok(Response::ShipPowerIs { power })
    }

    pub(crate) fn jump_map(
        &mut self,
        args::JumpMap {
            fixture,
            nav,
            system,
            at_s,
            rule,
            end,
        }: args::JumpMap,
    ) -> Result<Response, Response> {
        let end = end.unwrap_or(false);
        let w = NavAsk::need(
            self.universe.as_mut(),
            fixture.as_deref(),
            nav.as_ref(),
            system.as_deref(),
            at_s,
        )?;
        // A fixture or inline system is read at the asked date; a universe
        // system's bodies are already placed at it.
        let t = match w {
            NavAsk::System { .. } => None,
            _ => at_s.map(|t| t as f64),
        };
        let report = nav::jump_map(w.source(self.universe.as_ref(), &[], false), &rule, end, t)?;
        Ok(Response::JumpMapped { report })
    }
}
