//! Formation's stages as code blocks (RB6c; the pattern is CB2's, for the
//! climate): each runs the very function [`crate::pipeline::run`] calls, its
//! records handed on whole ([`Val::held`]), so the flow `sse.base.system-formation`
//! gives the engine's system bit for bit (held by
//! `system_formation_flow_is_the_engine` in `stages_tests.rs`). The laws
//! inside each stage are formula blocks (RB6a, RB6b), so an edit to one
//! reaches the flow and the engine alike; the working between them is a
//! `BlockClass::Code` block, changed only in a pull request or a fork.
//!
//! The slow change of orbits ([`crate::secular`]) has its blocks here too:
//! formation asks them inside the violent years, and anyone may wire them.

use crate::early::{Protoplanet, WorldStart};
use crate::growth::Growth;
use crate::history::{self, FormationHistory, HistoryEvent, Manifest};
use crate::inherit::Inheritance;
use crate::leftovers::Leftovers;
use crate::pipeline::{self, Block, Made, SystemRun, WorldHeat};
use crate::secular::{self, Planet, Secular};
use crate::stars::Star;
use crate::violent::Upheaval;
use sse_core::quantity::consts::AU;
use sse_core::{Dimension, QuantityKind};
use sse_flow::code::{number, open, read, read_number, rec, recs, stage, Stage};
use sse_flow::{AtomRegistry, Param, Val};
use std::collections::BTreeMap;

/// The flow that wires the stages in the engine's order, and then reads
/// numbers off the system. The base formation pack carries it.
pub const SYSTEM_FORMATION_FLOW: &str = "sse.base.system-formation";

/// The input a flow names to be given a star system: what it was formed
/// from.
pub const MANIFEST_KIND: &str = "formation.manifest";

type Cite = (&'static str, Option<&'static str>);
const KROUPA: Cite = (crate::stars::REF_KROUPA, None);
const MD17: Cite = (crate::stars::REF_MD17, None);
const HARTMANN: Cite = (crate::disc::REF_HARTMANN, None);
const CG97: Cite = (crate::disc::REF_CG97, None);
const OBERG: Cite = (crate::disc::REF_OBERG, None);
const LJ14: Cite = (crate::growth::REF_LJ14, None);
const LC15: Cite = (crate::growth::REF_LC15, None);
const KANAGAWA18: Cite = (crate::growth::REF_KANAGAWA18, None);
const OBERTAS17: Cite = (crate::violent::REF_OBERTAS17, None);
const LS12: Cite = (crate::violent::REF_LS12, None);
const CHATTERJEE08: Cite = (crate::violent::REF_CHATTERJEE08, None);
const DOHNANYI69: Cite = (crate::leftovers::REF_DOHNANYI69, None);
const CW06: Cite = (crate::leftovers::REF_CW06, None);
const HW99: Cite = (crate::multiple::REF_HW99, None);
const OW17: Cite = (crate::early::REF_OW17, None);
const HAMANO: Cite = (crate::early::REF_HAMANO, None);
const DOLE: Cite = (crate::accrete::REF_DOLE, None);
const FOGG: Cite = (crate::accrete::REF_FOGG, None);
const MD99: Cite = (
    "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics, Cambridge University Press.",
    Some("10.1017/CBO9781139174817"),
);
const LP17: Cite = (
    "Laskar, J. and Petit, A. C. 2017, AMD-stability and the classification of planetary systems, A&A 605, A72.",
    Some("10.1051/0004-6361/201630022"),
);

/// A row of the data sheet in force, in SI.
fn row(id: &str) -> f64 {
    sse_physics::constant_or_base(id).unwrap_or_else(|| panic!("sheet row {id}"))
}

fn put<T: serde::Serialize>(t: &T) -> Result<Val, String> {
    Val::from_serde(t)
}

/// The formation engine's stages, in its order, then the classic one that
/// can take the place of growth to leftovers.
fn chain() -> Vec<Stage> {
    let history = || rec("history", "formation.history");
    let growths = || rec("growths", "formation.growths");
    let upheavals = || rec("upheavals", "formation.upheavals");
    let leftovers = || rec("leftovers", "formation.leftovers");
    let protos = || rec("handed_on", "formation.handed_on");
    let worlds = || rec("worlds", "formation.worlds");
    let count = Dimension::NONE;
    let mut classic = stage(
        "sse.formation.classic_accretion",
        "crates/sse-formation/src/pipeline.rs::accreted",
        vec![history()],
        vec![rec("run", "formation.accrete"), protos(), sse_flow::code::texts("notes", "formation.notes")],
        &[DOLE, FOGG],
        "Grows planets the way the classic Star System Explorer did: seeds dropped into a cloud of dust sweep up what they can reach.",
        "Accrete (Dole 1970, Fogg 1985) in the main disc: nuclei on random orbits sweep dust, and gas past a critical mass, and merge where their reaches cross. It takes the place of growth, the violent years and the leftovers. Set `corrected` to 1 for the repaired rules and the star's own dust; 0 runs it as version 3 did.",
        |v, p| {
            let h: &FormationHistory = open(v, 0, "history")?;
            let block = if p[0] > 0.5 { Block::ClassicCorrected } else { Block::Classic };
            let mut notes = vec![];
            let (run, protos) = pipeline::accreted(h, block, &mut notes);
            Ok(vec![Val::held(run), Val::held(protos), put(&notes)?])
        },
    );
    classic.decl.params = vec![Param {
        name: "corrected".into(),
        dim: Dimension::NONE,
        default: 1.0,
        range: Some((0.0, 1.0)),
        description: "1 for the repaired rules, 0 for the rules as version 3 ran them".into(),
    }];
    vec![
        stage(
            "sse.formation.inheritance",
            "crates/sse-formation/src/history.rs::inherited",
            vec![rec("manifest", MANIFEST_KIND)],
            vec![rec("inheritance", "formation.inheritance")],
            &[KROUPA],
            "Settles what a star system is given at birth: how much gas, how rich in metals, which radioactive elements, and how long ago.",
            "Draws the system's mass, age, metals, short-lived and long-lived radioactive elements and surroundings inside the ranges its patch of the galaxy allows, by the system's own seed; or takes them straight from the birth recorded for it where the galaxy has already said.",
            |v, _| Ok(vec![Val::held(history::inherited(open::<Manifest>(v, 0, "manifest")?))]),
        ),
        stage(
            "sse.formation.stars",
            "crates/sse-formation/src/history.rs::stars_of",
            vec![rec("manifest", MANIFEST_KIND), rec("inheritance", "formation.inheritance")],
            vec![rec("stars", "formation.stars")],
            &[KROUPA, MD17],
            "Makes the system's stars: how many, how heavy, how far apart they circle, and how each will live and die.",
            "Splits the system's mass into a primary from the initial mass function (Kroupa) and companions by the observed multiplicity for its mass (Moe and Di Stefano 2017), sets a stable nest of orbits, and gives each star its life from the stellar fits at the system's metals.",
            |v, _| {
                let m: &Manifest = open(v, 0, "manifest")?;
                let inh: &Inheritance = open(v, 1, "inheritance")?;
                Ok(vec![Val::held(history::stars_of(m, inh).map_err(|e| e.0)?)])
            },
        ),
        stage(
            "sse.formation.disc",
            "crates/sse-formation/src/history.rs::with_disc",
            vec![
                rec("manifest", MANIFEST_KIND),
                rec("inheritance", "formation.inheritance"),
                rec("stars", "formation.stars"),
            ],
            vec![history()],
            &[HARTMANN, CG97, OBERG, HW99],
            "Lays out the disc of gas and dust round each star: how heavy, how hot, where each ice freezes, and when it blows away.",
            "A disc round each host that can keep one, its mass and size from the star's, thinning as it drains on to the star (Hartmann et al. 1998), warmed by starlight (Chiang and Goldreich 1997) and by its own draining; the freeze-out line of each ice through time; cut where a companion star would strip it (Holman and Wiegert 1999). It opens the system's history and its books of matter.",
            |v, _| {
                let m: &Manifest = open(v, 0, "manifest")?;
                let inh: &Inheritance = open(v, 1, "inheritance")?;
                let stars: &Vec<Star> = open(v, 2, "stars")?;
                Ok(vec![Val::held(history::with_disc(m.clone(), inh.clone(), stars.clone()))])
            },
        ),
        stage(
            "sse.formation.growth",
            "crates/sse-formation/src/pipeline.rs::grown",
            vec![history()],
            vec![growths()],
            &[LJ14, LC15, KANAGAWA18],
            "Grows planets in each disc: seeds sweep up drifting pebbles, the heavy ones pull in gas, and all of them drift.",
            "Steps each disc through its life: planetesimal seeds, pebble accretion against the inward drift (Lambrechts and Johansen 2014) up to the pebble isolation mass, gas captured by cooling and then runaway (Lee and Chiang 2015), and migration set by the gap each planet opens (Kanagawa et al. 2018). Every kilogram is booked from the disc to the body that took it.",
            |v, _| Ok(vec![Val::held(pipeline::grown(open(v, 0, "history")?))]),
        ),
        stage(
            "sse.formation.upheaval",
            "crates/sse-formation/src/pipeline.rs::upheaved",
            vec![history(), growths()],
            vec![upheavals(), sse_flow::code::texts("notes", "formation.notes")],
            &[OBERTAS17, LS12, CHATTERJEE08, HW99],
            "Plays the violent years after the gas has gone: orbits cross, worlds hit and merge, and some are thrown out for good.",
            "Judges each neighbouring pair by its spacing (Obertas et al. 2017) and by how far slow orbit changes stretch it, then settles crossings by collision, merging or scattering (Leinhardt and Stewart 2012; Chatterjee et al. 2008), stirs and empties the belts, and in a multiple system throws out worlds where orbits do not last. Mass and orbital angular momentum are booked.",
            |v, _| {
                let h: &FormationHistory = open(v, 0, "history")?;
                let g: &Vec<Growth> = open(v, 1, "growths")?;
                let (u, notes) = pipeline::upheaved(h, g);
                Ok(vec![Val::held(u), put(&notes)?])
            },
        ),
        stage(
            "sse.formation.leftovers",
            "crates/sse-formation/src/pipeline.rs::left_over",
            vec![history(), upheavals()],
            vec![leftovers()],
            &[DOHNANYI69, CW06],
            "Gathers what the planets did not use: asteroid belts, comet clouds, trojans, and the moons and spins each world keeps.",
            "Turns each disc's remaining solids into belts and clouds with sizes from a collisional cascade (Dohnanyi 1969), gives giants regular moons holding about a ten-thousandth of their mass (Canup and Ward 2006) and captured irregular ones, and settles spins; clouds where orbits do not last beside a companion star are cut away.",
            |v, _| {
                let h: &FormationHistory = open(v, 0, "history")?;
                let u: &Vec<Upheaval> = open(v, 1, "upheavals")?;
                Ok(vec![Val::held(pipeline::left_over(h, u))])
            },
        ),
        stage(
            "sse.formation.hand_on",
            "crates/sse-formation/src/pipeline.rs::handed_on",
            vec![history(), leftovers()],
            vec![protos()],
            &[CW06],
            "Lists the finished worlds of every disc, each with its address, its orbit, what it is made of and when it formed.",
            "Reads the worlds out of each disc's leftovers, the main disc's first, as the bare bodies early life starts from. It works nothing out again.",
            |v, _| {
                let h: &FormationHistory = open(v, 0, "history")?;
                let l: &Vec<Leftovers> = open(v, 1, "leftovers")?;
                Ok(vec![Val::held(pipeline::handed_on(h, l))])
            },
        ),
        stage(
            "sse.formation.early_life",
            "crates/sse-formation/src/pipeline.rs::early_worlds",
            vec![history(), protos()],
            vec![worlds()],
            &[OW17, HAMANO],
            "Takes each new world through its first ages: a molten surface, a first air, and what its young star strips away.",
            "For each world under its own star's light: how much of a captured hydrogen envelope survives the star's X-rays (Owen and Wu 2017), whether its magma ocean sets quickly or loses its water first (Hamano et al. 2013), and what air, water and metal core it starts with.",
            |v, _| {
                let h: &FormationHistory = open(v, 0, "history")?;
                let p: &Vec<Protoplanet> = open(v, 1, "handed_on")?;
                Ok(vec![Val::held(pipeline::early_worlds(h, p))])
            },
        ),
        stage(
            "sse.formation.heat",
            "crates/sse-formation/src/pipeline.rs::heat_and_events",
            vec![history(), protos(), worlds()],
            vec![rec("heat", "formation.heat"), rec("events", "formation.events")],
            &[(
                "Turcotte, D. L. and Schubert, G. 2014, Geodynamics, 3rd edn, Cambridge University Press",
                None,
            )],
            "Works out the heat each solid world makes from radioactive elements, and when its volcanoes will fall quiet.",
            "Runs the flow in force that starts when a system has formed (as shipped, `sse.base.planet-heat`) for every solid world, at its own age and with the system's own share of potassium, thorium and uranium, and dates the end of its active geology.",
            |v, _| {
                let h: &FormationHistory = open(v, 0, "history")?;
                let p: &Vec<Protoplanet> = open(v, 1, "handed_on")?;
                let w: &Vec<WorldStart> = open(v, 2, "worlds")?;
                let (heat, events) = pipeline::heat_and_events(h, p, w);
                Ok(vec![Val::held(heat), Val::held(events)])
            },
        ),
        stage(
            "sse.formation.gather",
            "crates/sse-formation/src/pipeline.rs::gathered",
            vec![
                history(),
                growths(),
                upheavals(),
                sse_flow::code::texts("notes", "formation.notes"),
                leftovers(),
                worlds(),
                rec("heat", "formation.heat"),
                rec("events", "formation.events"),
            ],
            vec![rec("system", "formation.system")],
            &[HW99],
            "Gathers every stage's work into the one record of the finished system that the rest of the app reads.",
            "Puts the main disc's stages first and each other star's disc beside them, with the worlds, their heat, the dated events and the notes. It works nothing out again.",
            |v, _| {
                let made = Made {
                    growths: open::<Vec<Growth>>(v, 1, "growths")?.clone(),
                    upheavals: open::<Vec<Upheaval>>(v, 2, "upheavals")?.clone(),
                    notes: read(v, 3, "notes")?,
                    leftovers: open::<Vec<Leftovers>>(v, 4, "leftovers")?.clone(),
                };
                let h: &FormationHistory = open(v, 0, "history")?;
                let worlds: &Vec<WorldStart> = open(v, 5, "worlds")?;
                let heat: &Vec<WorldHeat> = open(v, 6, "heat")?;
                let events: &Vec<HistoryEvent> = open(v, 7, "events")?;
                let s = pipeline::gathered(h.clone(), made, worlds.clone(), heat.clone(), events.clone());
                Ok(vec![Val::held(s)])
            },
        ),
        stage(
            "sse.formation.read_system",
            "crates/sse-formation/src/stages.rs::system_numbers",
            vec![rec("system", "formation.system")],
            vec![
                number("stars", "formation.star_count", count),
                number("worlds", "formation.world_count", count),
                number("giants", "formation.giant_count", count),
                number("moons", "formation.moon_count", count),
                number("rogues", "formation.thrown_out_count", count),
                number("heaviest", "formation.heaviest_world_mass", Dimension::MASS),
                number("widest", "formation.widest_orbit", Dimension::LENGTH),
            ],
            &[HW99],
            "Reads a finished system as a few numbers: how many stars, worlds, giants and moons it has, and how many worlds it lost.",
            "Counts what the finished system holds over every disc, and takes the heaviest world's mass and the widest world's orbit. It works nothing out again.",
            |v, _| Ok(system_numbers(open::<SystemRun>(v, 0, "system")?)),
        ),
        classic,
    ]
}

/// A finished system as numbers, in SI.
pub fn system_numbers(s: &SystemRun) -> Vec<Val> {
    let left = || {
        s.leftovers
            .iter()
            .chain(s.others.iter().map(|o| &o.leftovers))
    };
    let thrown = |u: &Upheaval| u.rogues.len();
    let rogues: usize = s.upheaval.iter().map(thrown).sum::<usize>()
        + s.others.iter().map(|o| thrown(&o.upheaval)).sum::<usize>();
    let giants = s
        .worlds
        .iter()
        .filter(|w| w.envelope == crate::early::Envelope::Giant)
        .count();
    let most = |f: &dyn Fn(&Protoplanet) -> f64| s.protoplanets.iter().map(f).fold(0.0, f64::max);
    let count = |n: usize| Val::Number(n as f64);
    vec![
        count(s.history.stars.len()),
        count(s.worlds.len()),
        count(giants),
        count(left().map(|l| l.moons.len()).sum()),
        count(rogues),
        Val::Number(most(&|p| (p.mass + p.gas) * row("M_earth"))),
        Val::Number(most(&|p| p.a_au) * AU),
    ]
}

/// The slow change of orbits.
fn slow_change() -> Vec<Stage> {
    let none = Dimension::NONE;
    let planets = || recs("planets", "secular.planets");
    let modes = || rec("modes", "secular.modes");
    vec![
        stage(
            "sse.secular.laplace_coefficient",
            "crates/sse-formation/src/secular.rs::laplace",
            vec![
                number("power", "secular.laplace_power", none),
                number("turn", "secular.laplace_turn", none),
                number("ratio", "secular.distance_ratio", none),
            ],
            vec![number("coefficient", "secular.laplace_coefficient", none)],
            &[MD99],
            "A number that says how strongly two circular orbits feel each other, from the ratio of their sizes alone.",
            "The Laplace coefficient b_s^(j)(alpha), the average round the circle of cos(j psi) / (1 - 2 alpha cos psi + alpha^2)^s times two (Murray and Dermott 1999, section 6.4), summed at 1,024 even points, which is exact to double precision for orbits that are not almost touching.",
            |v, _| {
                let x = |i, w| read_number(v, i, w);
                Ok(vec![Val::Number(secular::laplace(x(0, "power")?, x(1, "turn")?, x(2, "ratio")?))])
            },
        ),
        stage(
            "sse.secular.ring_on_eccentric_orbit",
            "crates/sse-formation/src/secular.rs::ring_on_ecc",
            vec![
                number("ring", "secular.distance_ratio", none),
                number("stretch_squared", "secular.amplitude_squared", none),
            ],
            vec![number("pull", "secular.ring_pull", none)],
            &[MD99, LP17],
            "How hard a neighbour's orbit, smeared into a ring, pulls on average on a world whose own orbit is stretched.",
            "The ring's potential in closed form (a complete elliptic integral by the arithmetic-geometric mean), averaged over the mean anomaly of a flat orbit of unit size at 256 points. The orbit's stretch is given as Poincare's x squared, 2(1 - sqrt(1 - e^2)); the ring's radius is in units of the orbit's size.",
            |v, _| {
                let x = |i, w| read_number(v, i, w);
                Ok(vec![Val::Number(secular::ring_on_ecc(x(0, "ring")?, x(1, "stretch squared")?))])
            },
        ),
        stage(
            "sse.secular.ring_on_tilted_orbit",
            "crates/sse-formation/src/secular.rs::ring_on_tilt",
            vec![
                number("ring", "secular.distance_ratio", none),
                number("tilt_squared", "secular.amplitude_squared", none),
            ],
            vec![number("pull", "secular.ring_pull", none)],
            &[MD99, LP17],
            "How hard a neighbour's orbit, smeared into a ring, pulls on average on a world whose own orbit is tilted to it.",
            "The same ring potential averaged round a circular orbit of unit size tilted against the ring, at 64 points. The tilt is given as y squared, 4 sin^2(I/2).",
            |v, _| {
                let x = |i, w| read_number(v, i, w);
                Ok(vec![Val::Number(secular::ring_on_tilt(x(0, "ring")?, x(1, "tilt squared")?))])
            },
        ),
        stage(
            "sse.secular.own_rates",
            "crates/sse-formation/src/secular.rs::self_table",
            vec![
                number("ring", "secular.distance_ratio", none),
                number("stretch_squared", "secular.amplitude_squared", none),
                number("tilt_squared", "secular.amplitude_squared", none),
            ],
            vec![
                number("stretch_rate", "secular.own_rate", none),
                number("tilt_rate", "secular.own_rate", none),
            ],
            &[MD99, LP17],
            "How a world's own turning rate shifts as its orbit stretches and tilts, which is what lets a runaway resonance let go.",
            "The slope of the ring's averaged pull with x squared and with y squared, less its value for a round flat orbit, read from a table worked out once for each distance ratio. A theory without this shift pumps a world near a secular resonance without limit.",
            |v, _| {
                let x = |i, w| read_number(v, i, w);
                let t = secular::self_table(x(0, "ring")?);
                Ok(vec![
                    Val::Number(t.ecc(x(1, "stretch squared")?)),
                    Val::Number(t.tilt(x(2, "tilt squared")?)),
                ])
            },
        ),
        stage(
            "sse.secular.modes",
            "crates/sse-formation/src/secular.rs::new",
            vec![number("star_mass", "star.mass", Dimension::MASS), planets()],
            vec![modes()],
            &[MD99, LP17],
            "Finds the slow rhythms in which a set of planets trade stretch and tilt with one another over thousands of years.",
            "Laplace-Lagrange secular theory (Murray and Dermott 1999, section 7.4) in Poincare's canonical variables: each pair's coupling, general relativity's own turning of the orbit, and each world's shift at its own amplitude, settled in twelve passes, then the symmetric matrices' rates and mode shapes.",
            |v, _| {
                let ps: Vec<Planet> = read(v, 1, "planets")?;
                let star = read_number(v, 0, "star mass")? / row("M_sun");
                Ok(vec![Val::held(Secular::new(star, &ps))])
            },
        ),
        stage(
            "sse.secular.advance",
            "crates/sse-formation/src/secular.rs::advance",
            vec![modes(), planets(), number("time", "secular.time", Dimension::TIME)],
            vec![recs("later", "secular.planets")],
            &[MD99, LP17],
            "Carries a set of planets forward by any length of time in one step, stretching, tilting and turning their orbits.",
            "Each mode turns by its own rate times the time, so one step is as good as many. Sizes of orbits and masses do not change. A world the theory would carry past a radial orbit is given eccentricity 1: it falls to its star.",
            |v, _| {
                let s: &Secular = open(v, 0, "modes")?;
                let ps: Vec<Planet> = read(v, 1, "planets")?;
                let dt = read_number(v, 2, "time")? / row("yr_julian");
                Ok(vec![put(&s.advance(&ps, dt))?])
            },
        ),
        stage(
            "sse.secular.reach",
            "crates/sse-formation/src/secular.rs::reach",
            vec![modes(), planets()],
            vec![
                sse_flow::code::numbers("stretch", "secular.reach_stretch"),
                sse_flow::code::numbers("gap_closed", "secular.reach_gap"),
                sse_flow::code::numbers("tilt", "secular.reach_tilt"),
            ],
            &[MD99, LP17],
            "Says how far slow change can ever stretch and tilt each orbit, and so whether two neighbours could one day cross.",
            "Adds each world's share of every mode in size, which motion with several rhythms comes to in time: the largest eccentricity and tilt of each world, and for each pair of neighbours the largest that the difference of their eccentricity vectors, each times its orbit's size, can grow (Laskar and Petit 2017 judge crossing by the pair the same way).",
            |v, _| {
                let s: &Secular = open(v, 0, "modes")?;
                let ps: Vec<Planet> = read(v, 1, "planets")?;
                Ok(vec![put(&s.reach(&ps))?, put(&s.pair_reach(&ps))?, put(&s.tilt_reach(&ps))?])
            },
        ),
    ]
}

/// Every code block of formation: the engine's stages, then the slow change
/// of orbits.
pub fn stages() -> Vec<Stage> {
    let mut all = chain();
    all.extend(slow_change());
    all
}

/// What each port of the stages carries, in words, for anyone who wires
/// them into a flow of their own.
pub const PORT_SAYS: &[(&str, &str)] = &[
    (MANIFEST_KIND, "what a star system is formed from: its address and seed, the patch of the galaxy it is born in or its recorded birth, and any values set by hand"),
    ("formation.inheritance", "what the system is given at birth: gas (solar masses), age (billions of years), metals, and its share of radioactive elements"),
    ("formation.stars", "one entry for each star: mass (solar masses), its orbit round the others, and its life from birth to remnant"),
    ("formation.history", "the system so far: its stars, the disc round each host with its bands and ice lines through time, its books of matter, and dated events"),
    ("formation.growths", "one entry for each disc: the bodies that grew, what each took from the disc and when, and the solids left over"),
    ("formation.upheavals", "one entry for each disc: the worlds after the violent years, the collisions, the worlds thrown out, and the belts"),
    ("formation.leftovers", "one entry for each disc: belts and clouds of small bodies, moons, spins, and the finished worlds"),
    ("formation.handed_on", "one entry for each finished world: its address, mass, orbit (au), makeup, and when it formed"),
    ("formation.worlds", "one entry for each world after its first ages: its air, water, core, and what its young star took"),
    ("formation.heat", "one entry for each solid world: heat from radioactive elements (W and W/m²) and the age at which its geology falls quiet"),
    ("formation.events", "dated events in words, such as a world's volcanoes falling quiet"),
    ("formation.notes", "what a stage has to say in words, such as a world thrown out by a companion star"),
    ("formation.system", "the finished star system: every stage's work in one record, as the rest of the app reads it"),
    ("formation.accrete", "none, or the classic run: each nucleus, what it swept up and what it merged with"),
    ("formation.star_count", "how many stars the system formed with"),
    ("formation.world_count", "how many worlds the system kept"),
    ("formation.giant_count", "how many of the system's worlds are giants"),
    ("formation.moon_count", "how many moons its worlds were left with"),
    ("formation.thrown_out_count", "how many worlds were thrown out for good"),
    ("formation.heaviest_world_mass", "the mass of the system's heaviest world"),
    ("formation.widest_orbit", "the size of the widest orbit of any of its worlds"),
    ("secular.planets", "one entry for each planet, nearest first: mass (solar masses), orbit size (au), eccentricity, tilt, and the directions of its nearest point and of its node (radians)"),
    ("secular.modes", "the slow rhythms of a set of planets: each one's rate (radians a year) and how much of it each planet carries"),
    ("secular.time", "how long to carry the orbits forward"),
    ("secular.laplace_power", "the power s of the distance between the two orbits, a half more than a whole number"),
    ("secular.laplace_turn", "the whole number j of waves round the circle"),
    ("secular.distance_ratio", "one orbit's size as a multiple of the other's"),
    ("secular.laplace_coefficient", "the Laplace coefficient: how strongly the two orbits feel each other"),
    ("secular.amplitude_squared", "how far an orbit is stretched or tilted, as the square of Poincare's variable: 0 for round and flat"),
    ("secular.ring_pull", "the averaged pull of a ring, for one unit of mass at an orbit of unit size"),
    ("secular.own_rate", "how much a world's own turning rate shifts at this stretch or tilt, for a ring of unit pull"),
    ("secular.reach_stretch", "the largest eccentricity each planet can reach"),
    ("secular.reach_gap", "for each pair of neighbours, how much of the gap between them their stretching can close (au)"),
    ("secular.reach_tilt", "the largest tilt each planet can reach (radians)"),
];

/// The kinds the stages' ports carry, for a context that compiles the flow.
pub fn kinds() -> BTreeMap<String, QuantityKind> {
    sse_flow::code::kinds(&stages(), PORT_SAYS)
}

/// Add formation's code blocks to a registry (the kernel does, at start).
pub fn register(r: &mut AtomRegistry) {
    sse_flow::code::register(stages(), r);
}
