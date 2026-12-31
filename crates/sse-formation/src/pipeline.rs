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
use crate::disc::Disc;
use crate::early::{early_life, Protoplanet, WorldStart, M_EARTH_KG, R_EARTH_M};
use crate::growth::{self, Growth};
use crate::history::{FormationHistory, HistoryEvent};
use crate::hurley::Fits;
use crate::leftovers::{self, Leftovers};
use crate::multiple::HostDisc;
use crate::violent::{self, Upheaval};
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;
use sse_core::{Address, Seed};
use sse_physics::starts::{self, Started};
use std::collections::BTreeMap;

/// The pipeline's own version: bump when its chaining changes.
pub const PIPELINE_VERSION: &str = "formation-pipeline-v1";
/// The shipped heat flow (the one that starts when a system is formed).
pub const HEAT_FLOW: &str = "sse.base.planet-heat";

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
    pub protoplanets: Vec<Protoplanet>,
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
        self.history.host_index(address)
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

/// One disc of a system as the stages after it see it.
struct Place<'a> {
    namespace: &'a Address,
    disc: &'a Disc,
    /// Its host and where orbits last (none for a disc on its own).
    host: Option<&'a HostDisc>,
    /// The system's main disc, which keeps the comet cloud round every star.
    main: bool,
}

/// The system's discs, the main one first (BX6: a multiple system has more).
fn places(history: &FormationHistory) -> Vec<Place<'_>> {
    let main = Place {
        namespace: &history.manifest.system,
        disc: &history.disc,
        host: history.discs.first(),
        main: true,
    };
    let others = history.discs.iter().skip(1).map(|d| Place {
        namespace: &d.namespace,
        disc: &d.disc,
        host: Some(d),
        main: false,
    });
    std::iter::once(main).chain(others).collect()
}

/// Stage 4 and 5: planets grown in each disc, the main one's first.
pub fn grown(history: &FormationHistory) -> Vec<Growth> {
    let seed = Seed::from_text(&history.manifest.seed);
    places(history)
        .iter()
        .map(|p| growth::grow(&seed, p.namespace, p.disc))
        .collect()
}

/// Stage 6: the violent years of each disc, and what they threw out, in
/// words. In a multiple system, worlds where orbits do not last are thrown
/// out too.
pub fn upheaved(history: &FormationHistory, growths: &[Growth]) -> (Vec<Upheaval>, Vec<String>) {
    let seed = Seed::from_text(&history.manifest.seed);
    let mut notes = vec![];
    let discs = places(history)
        .iter()
        .zip(growths)
        .map(|(p, g)| {
            let mut u = violent::upheave(&seed, p.namespace, p.disc, g);
            if let Some(hd) = p.host {
                let lost = u.clear_unstable(p.namespace, |a| hd.lasts(a), "a companion star");
                if !lost.is_empty() {
                    notes.push(format!(
                        "{} world(s) round {} were thrown out by a companion star: their orbits do not last there (Holman and Wiegert 1999; an approximation)",
                        lost.len(),
                        if hd.around_pair() { "the pair".to_string() } else { hd.host.to_string() }
                    ));
                }
            }
            u
        })
        .collect();
    (discs, notes)
}

/// Stage 7: the belts, clouds, moons and spins each disc leaves. In a
/// multiple system, clouds where orbits do not last are cut away.
pub fn left_over(history: &FormationHistory, upheavals: &[Upheaval]) -> Vec<Leftovers> {
    let seed = Seed::from_text(&history.manifest.seed);
    let widest = widest_separation(history);
    places(history)
        .iter()
        .zip(upheavals)
        .map(|(p, u)| {
            let mut l = leftovers::leftovers(&seed, p.namespace, p.disc, u);
            if let Some(hd) = p.host {
                let whole = p.main.then_some(WHOLE_CLOUD_SEPARATIONS * widest);
                l.trim_clouds(hd.stable_from_au, hd.stable_to_au, Some(whole));
            }
            l
        })
        .collect()
}

/// The worlds the leftovers hand on, every disc's, the main one's first.
pub fn handed_on(history: &FormationHistory, left: &[Leftovers]) -> Vec<Protoplanet> {
    places(history)
        .iter()
        .zip(left)
        .flat_map(|(p, l)| violent::protoplanets_of(&l.worlds, p.namespace))
        .collect()
}

/// Stage 8: each world's early life under its own star's light.
pub fn early_worlds(history: &FormationHistory, protos: &[Protoplanet]) -> Vec<WorldStart> {
    let fits = Fits::new(history.inheritance.z);
    protos
        .iter()
        .map(|p| {
            early_life(
                p,
                &fits,
                &history.stars[history.host_index(&p.address)].life,
            )
        })
        .collect()
}

/// Stages 4 to 7 the classic way: SSE 3's Accrete in the main disc, with no
/// violent years.
pub fn accreted(
    history: &FormationHistory,
    block: Block,
    notes: &mut Vec<String>,
) -> (Option<accrete::Run>, Vec<Protoplanet>) {
    let mut req = accrete::Request::from_history(history, &history.manifest.seed);
    if block == Block::Classic {
        // SSE 3's own settings: System Lab's default dust and gas
        // controls whatever the star, as V3 ran it.
        req.rule = Rule::SystemLab;
        req.controls = accrete::Controls::DEFAULT;
    }
    match accrete::run(&req) {
        Ok(r) => {
            let system = &history.manifest.system;
            let mut p = accrete::protoplanets(&r, system, Some(&history.disc));
            if let Some(d) = history.discs.first() {
                p.retain(|w| d.lasts(w.a_au));
                if history.discs.len() > 1 {
                    notes.push(format!(
                        "{block:?} grows planets in the main disc only; the other stars' discs need the Modern block"
                    ));
                }
            }
            (Some(r), p)
        }
        Err(e) => {
            notes.push(format!("{block:?} block refused this system: {e}"));
            (None, vec![])
        }
    }
}

/// The heat flow: the one in force that starts when a system is formed and
/// publishes a world's radiogenic heat (CT1), so an edit to the flow or to
/// a block in it reaches the systems formed from then on; kept with the
/// physics in force.
fn heat_flow() -> std::sync::Arc<Started> {
    starts::base(
        "sse-formation.planet-heat",
        starts::SYSTEM_FORMED,
        "interior.radiogenic_heat_flow",
    )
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

/// What the stages after the disc made, before it is gathered into a
/// [`SystemRun`]: one entry for each disc, the main one's first.
#[derive(Default)]
pub struct Made {
    pub growths: Vec<Growth>,
    pub upheavals: Vec<Upheaval>,
    pub leftovers: Vec<Leftovers>,
    pub notes: Vec<String>,
}

/// Carry a formed history through stages 4 to 8 and the heat flow. The
/// chain `sse.base.system-formation` shows the same stages (`stages`).
pub fn run(history: FormationHistory, block: Block) -> SystemRun {
    let mut made = Made::default();
    let (acc, protos) = match block {
        Block::Modern => {
            made.growths = grown(&history);
            (made.upheavals, made.notes) = upheaved(&history, &made.growths);
            made.leftovers = left_over(&history, &made.upheavals);
            (None, handed_on(&history, &made.leftovers))
        }
        Block::Classic | Block::ClassicCorrected => accreted(&history, block, &mut made.notes),
    };
    let worlds = early_worlds(&history, &protos);
    let (heat, events) = heat_and_events(&history, &protos, &worlds);
    SystemRun {
        block,
        accrete: acc,
        protoplanets: protos,
        ..gathered(history, made, worlds, heat, events)
    }
}

/// A system's whole record from its stages (grown the modern way).
pub fn gathered(
    history: FormationHistory,
    made: Made,
    worlds: Vec<WorldStart>,
    heat: Vec<WorldHeat>,
    events: Vec<HistoryEvent>,
) -> SystemRun {
    let protoplanets = handed_on(&history, &made.leftovers);
    let mut each = (made.growths.into_iter())
        .zip(made.upheavals)
        .zip(made.leftovers);
    let (growth, upheaval, leftovers) = match each.next() {
        Some(((g, u), l)) => (Some(g), Some(u), Some(l)),
        None => (None, None, None),
    };
    let others = (history.discs.iter().skip(1).zip(each))
        .map(|(d, ((growth, upheaval), leftovers))| HostRun {
            namespace: d.namespace.clone(),
            host: d.host.clone(),
            growth,
            upheaval,
            leftovers,
        })
        .collect();
    SystemRun {
        pipeline: PIPELINE_VERSION.into(),
        block: Block::Modern,
        history,
        growth,
        upheaval,
        leftovers,
        accrete: None,
        protoplanets,
        worlds,
        heat,
        events,
        notes: made.notes,
        others,
    }
}

/// The heat flow for every world it starts for, and the dated `geology-quiet` events.
pub fn heat_and_events(
    history: &FormationHistory,
    protos: &[Protoplanet],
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
    events.order_by(|a, b| a.t_myr.total_cmp(&b.t_myr));
    (heat, events)
}

/// Recompute heat and events after the worlds changed (pins, edits).
pub fn rerun_heat(run: &mut SystemRun) {
    let (heat, events) = heat_and_events(&run.history, &run.protoplanets, &run.worlds);
    run.heat = heat;
    run.events = events;
}
