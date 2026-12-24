//! One formation pipeline: a `FormationHistory` (stages 1 to 3) carried
//! through growth (stage 4 and 5, modern or Classic Accrete), the violent
//! phase (6), the leftovers (7) and each world's early life (8), then the
//! base-physics heat flow run on every solid world. Callers no longer chain
//! the stages by hand.
//!
//! The heat budget is the visible `sse.base.planet-heat` flow from the
//! base-physics pack, evaluated block by block, so each number carries the
//! same explanation (and paper links) the flow editor shows.

use crate::accrete::{self, Rule};
use crate::early::{early_life, WorldStart, M_EARTH_KG, R_EARTH_M};
use crate::growth::{self, Growth};
use crate::history::{FormationHistory, HistoryEvent};
use crate::hurley::Fits;
use crate::leftovers::{self, Leftovers};
use crate::violent::{self, Upheaval};
use serde::{Deserialize, Serialize};
use sse_core::{Address, Seed};
use sse_physics::starts::{self, Started};
use std::collections::BTreeMap;

/// The pipeline's own version: bump when its chaining changes.
pub const PIPELINE_VERSION: &str = "formation-pipeline-v1";
/// The shipped heat flow (the one that starts when a system is formed).
pub const HEAT_FLOW: &str = "sse.base.planet-heat";

fn base_physics() -> &'static str {
    sse_builtin::text("packs/base-physics/pack.json")
}
const GYR_S: f64 = 1e9 * sse_core::sheet::YR_JULIAN;

/// Which block grows the planets (design section 4).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Block {
    /// F3 to F5: pebbles and planetesimal rings, migration, the violent phase, leftovers.
    Modern,
    /// F2: SSE 3's Accrete (System Lab), straight to early life (no violent phase).
    Classic,
    /// F2's corrected rule (`accrete-dole1970-v1`), driven by the inheritance.
    ClassicCorrected,
}

/// One solid world's radiogenic heat, from the planet-heat flow.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WorldHeat {
    pub address: Address,
    pub flow: String,
    /// The world's age at the system's present, Gyr.
    pub age_gyr: f64,
    pub radiogenic_power_w: f64,
    pub heat_flow_w_m2: f64,
    /// Age at which volcanism and plate motion stop, Gyr.
    pub active_geology_until_gyr: f64,
    pub active_now: bool,
}

/// Everything the stages made for one system.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SystemRun {
    pub pipeline: String,
    pub block: Block,
    pub history: FormationHistory,
    #[serde(default)]
    pub growth: Option<Growth>,
    #[serde(default)]
    pub upheaval: Option<Upheaval>,
    #[serde(default)]
    pub leftovers: Option<Leftovers>,
    #[serde(default)]
    pub accrete: Option<accrete::Run>,
    /// What growth handed to early life, one per world (orbit, formation date, provenance).
    pub protoplanets: Vec<crate::early::Protoplanet>,
    pub worlds: Vec<WorldStart>,
    pub heat: Vec<WorldHeat>,
    /// Dated events this pipeline adds to the history's own (geology falling quiet).
    pub events: Vec<HistoryEvent>,
    /// Anything a block refused, in words.
    #[serde(default)]
    pub notes: Vec<String>,
    /// BX6: the other discs of a multiple system, each run through the same
    /// stages (Modern block). Their worlds are in `protoplanets` and
    /// `worlds` too, addressed `<namespace>/body:<i>`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub others: Vec<HostRun>,
}

/// One more disc's stages in a system of several stars.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HostRun {
    pub namespace: Address,
    /// The star its worlds circle.
    pub host: Address,
    pub growth: Growth,
    pub upheaval: Upheaval,
    pub leftovers: Leftovers,
}

impl SystemRun {
    /// The star a world (or anything under a disc's namespace) circles, as an
    /// index into `history.stars`: its disc's host, else the primary.
    pub fn host_index(&self, address: &Address) -> usize {
        let h = &self.history;
        h.discs
            .iter()
            .filter(|d| d.namespace.contains(address))
            .max_by_key(|d| d.namespace.depth())
            .and_then(|d| h.stars.iter().position(|s| s.address == d.host))
            .unwrap_or(0)
    }

    /// The leftovers (spins, moons, clouds) of the disc a world came from,
    /// and the world's index in them.
    pub fn leftovers_of(&self, address: &Address) -> Option<(&Leftovers, usize)> {
        let ns = address.parent()?;
        let i: usize = address.last().key().parse().ok()?;
        let l = if ns == self.history.manifest.system {
            self.leftovers.as_ref()?
        } else {
            &self.others.iter().find(|o| o.namespace == ns)?.leftovers
        };
        Some((l, i))
    }
}

/// The widest separation of any pair in the system, AU (0 for a lone star).
fn widest_separation(history: &FormationHistory) -> f64 {
    history
        .stars
        .iter()
        .filter_map(|s| s.orbit.as_ref())
        .map(|o| o.semi_major_axis_au * (1.0 + o.eccentricity))
        .fold(0.0, f64::max)
}

/// A comet cloud round every star starts about this many widest
/// separations out (Alex's ruling 4, 26 Nov 2026).
pub const WHOLE_CLOUD_SEPARATIONS: f64 = 3.0;

/// Growth, the violent phase and the leftovers for one disc; in a multiple
/// system, worlds and clouds where orbits do not last are thrown out.
fn grow_disc(
    seed: &Seed,
    ns: &Address,
    disc: &crate::disc::Disc,
    place: Option<(&crate::multiple::HostDisc, bool, f64)>,
    notes: &mut Vec<String>,
) -> (Growth, Upheaval, Leftovers) {
    let g = growth::grow(seed, ns, disc);
    let mut u = violent::upheave(seed, ns, disc, &g);
    let mut l;
    if let Some((hd, main, widest)) = place {
        let lost = u.clear_unstable(ns, |a| hd.lasts(a), "a companion star");
        if !lost.is_empty() {
            notes.push(format!(
                "{} world(s) round {} were thrown out by a companion star: their orbits do not last there (Holman and Wiegert 1999; an approximation)",
                lost.len(),
                if hd.around_pair() { "the pair".to_string() } else { hd.host.to_string() }
            ));
        }
        l = leftovers::leftovers(seed, ns, disc, &u);
        let whole = if main {
            Some(Some(WHOLE_CLOUD_SEPARATIONS * widest))
        } else {
            Some(None)
        };
        l.trim_clouds(hd.stable_from_au, hd.stable_to_au, whole);
    } else {
        l = leftovers::leftovers(seed, ns, disc, &u);
    }
    (g, u, l)
}

/// The heat flow: the one in force that starts when a system is formed and
/// publishes a world's radiogenic heat (CT1), so an edit to the flow or to
/// a block in it reaches the systems formed from then on; kept with the
/// physics in force.
fn heat_flow() -> std::sync::Arc<Started> {
    sse_physics::memo("sse-formation.planet-heat", || {
        let pack =
            sse_pack::PackManifest::from_json(base_physics()).expect("base-physics pack parses");
        let shipped = sse_pack::resolve(&[pack], "0.1.0").expect("base-physics pack resolves");
        starts::started(
            starts::SYSTEM_FORMED,
            "interior.radiogenic_heat_flow",
            &shipped,
        )
        .expect("a heat flow starts when a system is formed")
    })
}

/// Run the planet-heat flow for one world. The flow's own start says which
/// worlds it serves (CT1: solid ones, by the gas share of their mass); none
/// for the others.
pub fn world_heat(
    w: &WorldStart,
    age_gyr: f64,
    k40_rel: f64,
    r_process_rel: f64,
) -> Option<WorldHeat> {
    let h = heat_flow();
    let ins = BTreeMap::from([
        ("age".to_string(), age_gyr.max(0.0) * GYR_S),
        ("mass".to_string(), w.mass_earth * M_EARTH_KG),
        ("core_mass_fraction".to_string(), w.core_mass_fraction),
        ("radius".to_string(), w.solid_radius * R_EARTH_M),
        ("k40_rel".to_string(), k40_rel),
        ("r_process_rel".to_string(), r_process_rel),
    ]);
    let ev = h
        .run(
            &ins,
            &[("atmosphere.h2_envelope_fraction", w.envelope_fraction)],
            &w.address.to_string(),
        )
        .ok()?;
    let until = ev.published("interior.active_geology_lifetime")? / GYR_S;
    Some(WorldHeat {
        address: w.address.clone(),
        flow: h.flow.doc.id.clone(),
        age_gyr,
        radiogenic_power_w: ev.published("interior.radiogenic_power")?,
        heat_flow_w_m2: ev.published("interior.radiogenic_heat_flow")?,
        active_geology_until_gyr: until,
        active_now: age_gyr < until,
    })
}

/// Carry a formed history through stages 4 to 8 and the heat flow.
pub fn run(history: FormationHistory, block: Block) -> SystemRun {
    let seed = Seed::from_text(&history.manifest.seed);
    let system = history.manifest.system.clone();
    let inh = history.inheritance.clone();
    let fits = Fits::new(inh.z);
    let widest = widest_separation(&history);
    let main_place = history.discs.first().map(|d| (d, true, widest));
    let (mut growth, mut upheaval, mut left, mut acc) = (None, None, None, None);
    let mut notes = vec![];
    let mut others = vec![];
    let protos = match block {
        Block::Modern => {
            let (g, u, l) = grow_disc(&seed, &system, &history.disc, main_place, &mut notes);
            let mut p = violent::protoplanets_of(&l.worlds, &system);
            growth = Some(g);
            upheaval = Some(u);
            left = Some(l);
            // BX6: every other disc of a multiple system, the same way.
            for d in history.discs.iter().skip(1) {
                let (g, u, l) = grow_disc(
                    &seed,
                    &d.namespace,
                    &d.disc,
                    Some((d, false, widest)),
                    &mut notes,
                );
                p.extend(violent::protoplanets_of(&l.worlds, &d.namespace));
                others.push(HostRun {
                    namespace: d.namespace.clone(),
                    host: d.host.clone(),
                    growth: g,
                    upheaval: u,
                    leftovers: l,
                });
            }
            p
        }
        Block::Classic | Block::ClassicCorrected => {
            let mut req = accrete::Request::from_history(&history, &history.manifest.seed);
            if block == Block::Classic {
                // SSE 3's own settings: System Lab's default dust and gas
                // controls whatever the star, as V3 ran it.
                req.rule = Rule::SystemLab;
                req.controls = accrete::Controls::DEFAULT;
            }
            match accrete::run(&req) {
                Ok(r) => {
                    let mut p = accrete::protoplanets(&r, &system, Some(&history.disc));
                    if let Some(d) = history.discs.first() {
                        p.retain(|w| d.lasts(w.a_au));
                        if history.discs.len() > 1 {
                            notes.push(format!(
                                "{block:?} grows planets in the main disc only; the other stars' discs need the Modern block"
                            ));
                        }
                    }
                    acc = Some(r);
                    p
                }
                Err(e) => {
                    notes.push(format!("{block:?} block refused this system: {e}"));
                    vec![]
                }
            }
        }
    };
    let mut run = SystemRun {
        pipeline: PIPELINE_VERSION.into(),
        block,
        history,
        growth,
        upheaval,
        leftovers: left,
        accrete: acc,
        protoplanets: vec![],
        worlds: vec![],
        heat: vec![],
        events: vec![],
        notes,
        others,
    };
    // Each world's early life under its own star's light.
    let worlds: Vec<WorldStart> = protos
        .iter()
        .map(|p| {
            early_life(
                p,
                &fits,
                &run.history.stars[run.host_index(&p.address)].life,
            )
        })
        .collect();
    let (heat, events) = heat_and_events(&run.history, &protos, &worlds);
    run.protoplanets = protos;
    run.worlds = worlds;
    run.heat = heat;
    run.events = events;
    run
}
/// The heat flow for every world it starts for, and the dated `geology-quiet` events.
fn heat_and_events(
    history: &FormationHistory,
    protos: &[crate::early::Protoplanet],
    worlds: &[WorldStart],
) -> (Vec<WorldHeat>, Vec<HistoryEvent>) {
    let inh = &history.inheritance;
    let now_myr = inh.age_gyr * 1000.0;
    let mut heat = vec![];
    let mut events = vec![];
    for (w, p) in worlds.iter().zip(protos) {
        let age = (now_myr - p.formed_myr).max(0.0) / 1000.0;
        if let Some(hh) = world_heat(w, age, inh.k40_rel, inh.r_process_rel) {
            if hh.active_geology_until_gyr > 0.0 && hh.active_geology_until_gyr < 100.0 {
                events.push(HistoryEvent {
                    t_myr: p.formed_myr + hh.active_geology_until_gyr * 1000.0,
                    kind: "geology-quiet".into(),
                    subject: w.address.clone(),
                    text: format!(
                        "Radioactive heat can no longer drive volcanism or plate motion ({:.1} Gyr after formation).",
                        hh.active_geology_until_gyr
                    ),
                });
            }
            heat.push(hh);
        }
    }
    events.sort_by(|a, b| a.t_myr.total_cmp(&b.t_myr));
    (heat, events)
}

/// Recompute heat and events after the worlds changed (pins, edits).
pub fn rerun_heat(run: &mut SystemRun) {
    let (heat, events) = heat_and_events(&run.history, &run.protoplanets, &run.worlds);
    run.heat = heat;
    run.events = events;
}
