//! A ship broken up (DS1): what each joint between two parts carries and can
//! carry, which gives way first and what follows, and where the pieces go.
//! The first piece of YD15 (joint stress).
//!
//! Every law is a block of `formulas/ship.json`; the figures they are run
//! with are base-ships' `ship_design.breakup`. Nothing here decides that a
//! ship breaks: it says how near one is, and what a break asked for does.
//!
//! **Joints.** A build is a tree of parts, each clipped to one before it.
//! A joint carries the push that its two sides need to keep together, the
//! pull of any turning, and the pressure of what is outside: none in space.
//! How a push goes through it depends on where the push comes in ([`Push`]):
//! her own engines push at their mounts, and a push from outside (a launcher,
//! a tug, whatever she hits) goes through the whole craft. Her joints are built
//! for both: her engines at full, and the ride up on a launcher.
//!
//! **What a break does.** Joints part. A tank torn open gives up the energy
//! of its pressure where it is. Where what the torn tanks held can react
//! together (a fuel and what burns it, by the sheet's own mixes), part of it
//! does; a fuel with nothing to burn it only boils and freezes. Each source
//! throws every piece away from it by the share of the blast the piece
//! catches. Part of the hull goes to small debris, kept as one cloud, and
//! what was spilled to vapour and ice. Mass is whole, and momentum is zero in
//! the frame of the ship's own path.
//!
//! Frame: the build's (x forward, y starboard, z up), metres from its middle.

use crate::build::{as_built, fuel_density, BuiltPart, MassFrom, Palette, Recipe, Totals};
use crate::kepler::{add, cross, dot, norm, scale, sub, V3};
use crate::states::{turning_with, Section};
use crate::sums::{run, Stores};
use crate::G0;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use std::collections::{BTreeMap, BTreeSet};
use std::f64::consts::PI;

pub const JOINT_LOAD: &str = "sse.ship.joint_load";
pub const JOINT_STRENGTH: &str = "sse.ship.joint_strength";
pub const BURST_ENERGY: &str = "sse.ship.burst_energy";
pub const BLAST_SPEED: &str = "sse.ship.blast_speed";
pub const PIECE_TUMBLE: &str = "sse.ship.piece_tumble";
pub const SHATTERED_SHARE: &str = "sse.ship.shattered_share";
pub const DEBRIS_COUNT: &str = "sse.ship.debris_count";
pub const DEBRIS_SPEED: &str = "sse.ship.debris_speed";
pub const FLASH_FREEZE: &str = "sse.ship.flash_freeze";
pub const TEAR_TIME: &str = "sse.ship.tear_time";

/// Pressure a part that is no tank is built to hold, Pa: one atmosphere.
fn cabin_pa() -> f64 {
    sse_physics::constant_or_base("atm").unwrap_or(f64::NAN)
}

/// base-ships `ship_design.breakup`: the figures the laws are run with.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Rules {
    /// How far past what it is built for a joint breaks.
    pub breaking_factor: f64,
    /// The hardest push of the ride up on a launcher that a craft is built for, g.
    pub ride_up_g: f64,
    pub crack_m_s: f64,
    pub gas_index: f64,
    /// Share of what could react, of what is spilled, that does before it is gone.
    pub reacted_share: f64,
    /// The same where charges were set on the tanks to mix them.
    pub aimed_share: f64,
    /// Share of a blast's heat that reaches the rest of what is spilled.
    pub heated_share: f64,
    /// Share of a spill that boils away where the sheet has no figures for the liquid.
    pub boiled_share: f64,
    /// Share of a blast that ends up moving things.
    pub moving_share: f64,
    /// A self-destruct's energy, J for each kilogram of hull.
    pub scuttle_j_kg: f64,
    /// Share of the hull a full break-up leaves in small pieces.
    pub small_share: f64,
    pub break_j_kg: f64,
    pub boil_j_kg: f64,
    /// Hull mass at which the debris law's scale is 1, kg.
    pub debris_scale_kg: f64,
    pub debris_m2_kg: f64,
    pub debris_m_s: f64,
    pub debris_spread: f64,
    /// Most large pieces a break-up is told in.
    pub pieces_max: usize,
    /// A joint with less than this share of the hull on one side is not cut by itself.
    pub piece_min_share: f64,
}

/// One part, as the break-up needs it.
#[derive(Clone, PartialEq, Debug)]
pub struct Body {
    pub key: String,
    pub name: String,
    pub on: Option<String>,
    pub at_m: V3,
    pub hull_kg: f64,
    pub held_kg: f64,
    pub radius_m: f64,
    pub length_m: f64,
    pub thrust_n: f64,
    pub pressure_pa: f64,
    /// A tank's room; none for any other part.
    pub tank_m3: Option<f64>,
    /// The fuel or mix its tank was filled with, by its id.
    pub fuel: Option<String>,
    /// What it holds, full: a sheet row as mixes name it, the row it is kept as, kg.
    pub load: Vec<(String, String, f64)>,
}

impl Body {
    fn kg(&self) -> f64 {
        self.hull_kg + self.held_kg
    }
}

/// A turn some of the parts make.
#[derive(Clone, PartialEq, Debug)]
pub struct Turn {
    pub hz: f64,
    /// Unit.
    pub axis: V3,
    /// A point the line it turns about goes through; none: the centre of mass.
    pub through_m: Option<V3>,
    /// The parts that make it; none: the whole ship.
    pub parts: Option<BTreeSet<String>>,
}

/// A ship to be broken: its parts, its turns and what is outside.
#[derive(Clone, PartialEq, Debug)]
pub struct Ship {
    pub bodies: Vec<Body>,
    pub turns: Vec<Turn>,
    pub outside_pa: f64,
}

/// A joint between a part and the one it is clipped to.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Joint {
    /// The part's key, which names the joint.
    pub key: String,
    pub on: String,
    pub name: String,
    pub on_name: String,
    pub load_n: f64,
    pub strength_n: f64,
    /// Load over strength: 1 is where it breaks.
    pub share: f64,
    /// The push along the ship at which it breaks, m/s²; none where no push would do it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub breaks_m_s2: Option<f64>,
}

/// How near a ship is to coming apart.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Limits {
    /// The push it was asked about, m/s².
    pub push_m_s2: f64,
    /// What its own engines can give it now.
    pub own_push_m_s2: f64,
    /// The most its makers say it may be pushed: the figure its crew know.
    pub rated_m_s2: Option<f64>,
    /// Where its weakest joint really gives way.
    pub breaks_m_s2: Option<f64>,
    /// The nearest to breaking first.
    pub joints: Vec<Joint>,
}

/// The most outside pressure a hull bears before its weakest joint is at its limit, Pa.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Squeeze {
    /// What its makers say: the figure its crew know.
    pub rated_pa: f64,
    /// Where it really gives way.
    pub breaks_pa: f64,
    /// The joint that goes first.
    pub joint: String,
}

/// A joint that parted, or a tank that burst, and when.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Step {
    /// `joint` or `burst`.
    pub what: String,
    pub key: String,
    /// Seconds after the break began.
    pub after_s: f64,
    pub at_m: V3,
    pub energy_j: f64,
}

/// A large piece: its parts, and how it leaves.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Piece {
    pub keys: Vec<String>,
    pub kg: f64,
    /// Its centre of mass as the break began.
    pub at_m: V3,
    pub v_m_s: V3,
    /// The line it tumbles about, and how fast, turns a second.
    pub axis: V3,
    pub hz: f64,
}

/// The small debris, together.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Cloud {
    pub at_m: V3,
    pub debris_kg: f64,
    /// Of what the torn tanks held: what burned or boiled away, and what froze.
    pub vapour_kg: f64,
    pub ice_kg: f64,
    /// The mix that went off, when what was spilled could react.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reacted: Option<Reacted>,
    /// Half the debris leaves faster than this, and one piece in six faster than `fast_m_s`.
    pub middle_m_s: f64,
    pub fast_m_s: f64,
    /// Pieces larger than 10 cm, and than 1 cm.
    pub over_10cm: f64,
    pub over_1cm: f64,
}

/// What went off as the tanks spilled.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Reacted {
    pub mix: String,
    pub kg: f64,
    pub energy_j: f64,
}

/// What is left of a ship.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Broken {
    pub energy_j: f64,
    pub steps: Vec<Step>,
    pub pieces: Vec<Piece>,
    pub cloud: Cloud,
}

fn unit(v: V3) -> Option<V3> {
    let n = norm(v);
    (n > 1e-9).then(|| scale(v, 1.0 / n))
}

/// The bodies of a build. `at_m` says where the middle of each part is (the
/// screen measures it on the drawn build); a part not told of sits at the
/// ship's middle. The hull's masses add up to `t.dry_t` and what the tanks
/// hold to `held_kg`, or to what they hold full.
pub fn bodies(
    r: &Recipe,
    palette: &Palette,
    stores: &Stores,
    t: &Totals,
    at_m: &BTreeMap<String, V3>,
    held_kg: Option<f64>,
) -> Vec<Body> {
    let fuel0 = r.fuels.first().cloned();
    let mut out: Vec<Body> = vec![];
    let mut room = vec![];
    for b in &r.parts {
        let Some(p) = palette.parts.get(&b.part).map(|p| as_built(p, b)) else {
            continue;
        };
        if b.on
            .as_ref()
            .is_some_and(|on| !out.iter().any(|x| &x.key == on))
        {
            continue;
        }
        let fig = |k: &str| p.figures.get(k).map(|f| f.v);
        let hull_kg = match t.mass_from.get(&b.key) {
            Some(MassFrom::Own { kg, .. }) => *kg,
            Some(
                MassFrom::Wall { kg, counted, .. }
                | MassFrom::Kind { kg, counted, .. }
                | MassFrom::Truss { kg, counted, .. },
            ) if *counted => *kg,
            _ => 0.0,
        };
        let volume = fig("volume_m3").unwrap_or(0.0);
        let tank = matches!(p.kind.as_str(), "tank" | "store" | "stage");
        let fuel = b
            .fuel
            .clone()
            .or_else(|| p.holds.as_ref().map(|h| h.of.clone()))
            .or_else(|| fuel0.clone());
        let load_kg = match p.kind.as_str() {
            "tank" | "store" => p.holds.as_ref().and_then(|h| h.kg).or_else(|| {
                let rho = fuel_density(stores, fuel.as_deref()?)?;
                Some(crate::sums::load_mass(rho, volume))
            }),
            _ => fig("propellant_t").map(|x| x * 1000.0),
        }
        .unwrap_or(0.0);
        let load = fuel.as_deref().map_or(vec![], |f| holding(f, load_kg));
        room.push(p.shape.length_m * p.shape.radius_m * p.shape.radius_m);
        out.push(Body {
            key: b.key.clone(),
            name: p.name.clone(),
            on: b.on.clone(),
            at_m: at_m.get(&b.key).copied().unwrap_or([0.0; 3]),
            hull_kg,
            held_kg: load_kg,
            radius_m: p.shape.radius_m.max(0.05),
            length_m: p.shape.length_m.max(0.1),
            thrust_n: thrust_of(b, &p),
            pressure_pa: fig("design_pressure_pa").unwrap_or_else(cabin_pa),
            tank_m3: (tank && load_kg > 0.0).then_some(if volume > 0.0 {
                volume
            } else {
                PI * p.shape.radius_m * p.shape.radius_m * p.shape.length_m
            }),
            fuel: fuel.filter(|_| load_kg > 0.0),
            load,
        });
    }
    // What the parts do not say for themselves (carried structure, shield) is shared among them.
    let own: f64 = out.iter().map(|b| b.hull_kg).sum();
    let left = (t.dry_t * 1000.0 - own).max(0.0);
    let whole: f64 = if own > 0.0 { own } else { room.iter().sum() };
    if whole > 0.0 {
        for (b, v) in out.iter_mut().zip(&room) {
            let part = if own > 0.0 { b.hull_kg } else { *v };
            b.hull_kg += left * part / whole;
        }
    }
    let full: f64 = out.iter().map(|b| b.held_kg).sum();
    if let Some(k) = held_kg.filter(|_| full > 0.0) {
        for b in &mut out {
            b.held_kg *= k.max(0.0) / full;
            for l in &mut b.load {
                l.2 *= k.max(0.0) / full;
            }
        }
    }
    out
}

/// A mix's reactants by share of mass, as engines usually burn it.
fn by_mass(r: &sse_reference::Reference, x: &sse_reference::mixes::Mix) -> Vec<(String, f64)> {
    let mut out = vec![];
    for t in &x.reactants {
        let share = match x.usual.as_ref().and_then(|u| u.by_mass.get(&t.of)) {
            Some(s) => *s,
            None => match r.term_molar_mass(&t.of, x.kind.nuclear()) {
                Some(kg) => t.n * kg,
                None => return vec![],
            },
        };
        out.push((t.of.clone(), share));
    }
    let sum: f64 = out.iter().map(|x| x.1).sum();
    if sum <= 0.0 {
        return vec![];
    }
    for x in &mut out {
        x.1 /= sum;
    }
    out
}

/// What `kg` of a fuel is made of: a mix's reactants, or the fuel itself.
fn holding(fuel: &str, kg: f64) -> Vec<(String, String, f64)> {
    if kg <= 0.0 {
        return vec![];
    }
    let r = crate::mix::sheet();
    let parts = r.mix(fuel).map_or(vec![], |x| {
        by_mass(&r, &x)
            .into_iter()
            .zip(&x.reactants)
            .map(|((of, share), t)| {
                let kept = t.kept_as.clone().unwrap_or_else(|| of.clone());
                (of, kept, share * kg)
            })
            .collect()
    });
    if parts.is_empty() {
        vec![(fuel.to_string(), fuel.to_string(), kg)]
    } else {
        parts
    }
}

/// What goes off of what is `spilled`: of the sheet's mixes whose reactants
/// are all there, the one that gives the most. Something that needs a
/// reactor to burn is not one; antimatter goes off whole.
fn goes_off(
    spilled: &BTreeMap<String, f64>,
    fuels: &BTreeSet<&str>,
    share: f64,
) -> Option<Reacted> {
    use sse_reference::mixes::Kind;
    let r = crate::mix::sheet();
    let mut best: Option<Reacted> = None;
    for id in r.mix_ids() {
        let Some(x) = r.mix(&id) else { continue };
        let anti = x.reactants.iter().any(|t| t.of.starts_with("anti:"));
        let share = match x.kind {
            Kind::Chemical | Kind::Fictional => share,
            // A substance held in a state it cannot keep: only where it was kept so.
            Kind::Metastable if fuels.contains(id.as_str()) => 1.0,
            Kind::Annihilation if anti => 1.0,
            _ => continue,
        };
        if !x.reactants.iter().all(|t| spilled.contains_key(&t.of)) {
            continue;
        }
        let kg = by_mass(&r, &x)
            .iter()
            .map(|(of, s)| spilled.get(of).copied().unwrap_or(0.0) / s)
            .reduce(f64::min)
            .unwrap_or(0.0);
        let Ok(i) = crate::mix::ideal_in(&r, &id) else {
            continue;
        };
        let [energy_j] = run(BURST_ENERGY, &[0.0, 0.0, 2.0, kg, i.j_per_kg, share]);
        if energy_j > best.as_ref().map_or(0.0, |b| b.energy_j) {
            best = Some(Reacted {
                mix: id,
                kg: kg * share,
                energy_j,
            });
        }
    }
    best
}

/// A liquid as a tank keeps it, by its row's `kept_liquid`: its heat capacity,
/// how far above freezing it is kept, and the heats to boil and to melt it.
fn as_kept(kept: &str) -> Option<[f64; 4]> {
    let r = crate::mix::sheet();
    let row = r.row("substances", kept)?.get("kept_liquid")?;
    let v = |k: &str| row.get(k)?.get("v")?.as_f64();
    Some([
        v("heat_capacity")?,
        v("kept_k")? - v("freezes_k")?,
        v("boiling_heat")?,
        v("melting_heat")?,
    ])
}

/// How much of what is spilled freezes, kg: the blast's `heat_j` boils some
/// of each liquid, and the rest boils and freezes by its own heat.
fn freezes(spilled: &BTreeMap<String, f64>, heat_j: f64, rules: &Rules) -> f64 {
    let whole: f64 = spilled.values().sum();
    if whole <= 0.0 {
        return 0.0;
    }
    spilled
        .iter()
        .map(|(k, kg)| {
            let Some(f) = as_kept(k) else {
                return kg * (1.0 - rules.boiled_share);
            };
            let warmed = heat_j * kg / whole / (f[2] + f[0] * f[1]);
            let [_, ice] = run(FLASH_FREEZE, &f);
            (kg - warmed).max(0.0) * ice
        })
        .sum()
}

fn thrust_of(b: &BuiltPart, p: &crate::part::Part) -> f64 {
    if p.kind != "engine" {
        return 0.0;
    }
    match &b.drive {
        Some(d) => d.thrust_n,
        None if p.advance.is_some() => 0.0,
        None => p.figures.get("thrust_n").map_or(0.0, |f| f.v),
    }
}

/// The turns of a ship: its own at `rpm`, and each section's at its rate.
pub fn turns(
    r: &Recipe,
    bodies: &[Body],
    whole: Option<(f64, V3)>,
    sections: &[Section],
    section_rpm: &[f64],
) -> Vec<Turn> {
    let mut out: Vec<Turn> = vec![];
    if let Some((rpm, axis)) = whole {
        if let Some(axis) = unit(axis).filter(|_| rpm != 0.0) {
            out.push(Turn {
                hz: rpm / 60.0,
                axis,
                through_m: None,
                parts: None,
            });
        }
    }
    let with = turning_with(r, sections);
    for (i, (s, rpm)) in sections.iter().zip(section_rpm).enumerate() {
        let axis = unit(s.spin.axis.unwrap_or([1.0, 0.0, 0.0]));
        let on = s
            .parts
            .first()
            .and_then(|k| bodies.iter().find(|b| &b.key == k)?.on.clone());
        let through_m = on.and_then(|k| Some(bodies.iter().find(|b| b.key == k)?.at_m));
        if let Some(axis) = axis.filter(|_| *rpm != 0.0) {
            out.push(Turn {
                hz: rpm / 60.0,
                axis,
                through_m,
                parts: Some(
                    with.iter()
                        .filter(|(_, n)| **n == i)
                        .map(|(k, _)| k.clone())
                        .collect(),
                ),
            });
        }
    }
    out
}

fn middle(bodies: &[&Body]) -> (f64, V3) {
    let kg: f64 = bodies.iter().map(|b| b.kg()).sum();
    if kg <= 0.0 {
        return (0.0, bodies.first().map_or([0.0; 3], |b| b.at_m));
    }
    let sum = bodies
        .iter()
        .fold([0.0; 3], |s, b| add(s, scale(b.at_m, b.kg())));
    (kg, scale(sum, 1.0 / kg))
}

/// The joint between a part and its carrier: how wide it is.
fn ring(a: &Body, b: &Body) -> f64 {
    a.radius_m.min(b.radius_m)
}

/// A push along a ship, m/s², and where it comes in.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Push {
    /// Her own engines, each at its mount.
    Engines(f64),
    /// From outside, through the whole craft: the heavier side of a joint is
    /// pushed, and the lighter one rides on it.
    Outside(f64),
}

/// What a joint is as strong as it is for.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum BuiltFor {
    /// Her own engines at full, and her turning.
    Engines,
    /// The ride up on a launcher.
    RideUp,
    /// The pressure inside her.
    Inside,
}

/// One joint's part in a push of 1 m/s² along the ship, and its pull from turning.
struct Carries {
    /// What her own engines leave for the joint to push, kg.
    engines_kg: f64,
    /// What a push from outside leaves for it: the lighter side, kg.
    outside_kg: f64,
    pull_n: f64,
    radius_m: f64,
}

impl Carries {
    /// The load `push` puts on the joint, with `outside_pa` round it, N.
    fn load(&self, push: Push, outside_pa: f64) -> f64 {
        let (kg, a) = match push {
            Push::Engines(a) => (self.engines_kg, a),
            Push::Outside(a) => (self.outside_kg, a),
        };
        let [n] = run(JOINT_LOAD, &[kg, a, self.pull_n, outside_pa, self.radius_m]);
        n
    }

    // plumbing: the load block turned round for the push
    /// The push from outside at which the load reaches `strength_n`, m/s²; none
    /// where no push would do it.
    fn gives_way(&self, strength_n: f64, outside_pa: f64) -> Option<f64> {
        let left = strength_n - (self.load(Push::Outside(0.0), outside_pa) - self.pull_n);
        (self.outside_kg > 0.0).then(|| {
            if left <= self.pull_n {
                0.0
            } else {
                m::sqrt(left * left - self.pull_n * self.pull_n) / self.outside_kg
            }
        })
    }
}

impl Ship {
    fn body(&self, key: &str) -> Option<&Body> {
        self.bodies.iter().find(|b| b.key == key)
    }

    /// The keys on `key`'s side of its joint, of those in `of`.
    fn beyond(&self, key: &str, of: &BTreeSet<&str>) -> BTreeSet<String> {
        let mut out = BTreeSet::from([key.to_string()]);
        // Carriers come before what they carry.
        for b in &self.bodies {
            if b.key != key
                && of.contains(b.key.as_str())
                && b.on.as_ref().is_some_and(|on| out.contains(on))
            {
                out.insert(b.key.clone());
            }
        }
        out
    }

    /// What `key`'s joint carries in the piece `of`, with its tanks `full` (0 to 1).
    fn carries(&self, key: &str, of: &BTreeSet<&str>, full: f64) -> Option<Carries> {
        let b = self.body(key)?;
        let on = self.body(b.on.as_deref()?)?;
        let far = self.beyond(key, of);
        let kg = |b: &Body| b.hull_kg + b.held_kg * full;
        let (mut all, mut side, mut push, mut side_push) = (0.0, 0.0, 0.0, 0.0);
        for x in self.bodies.iter().filter(|x| of.contains(x.key.as_str())) {
            all += kg(x);
            push += x.thrust_n;
            if far.contains(&x.key) {
                side += kg(x);
                side_push += x.thrust_n;
            }
        }
        // Each side is moved by its own engines; the joint makes up the difference.
        let engines_kg = if push > 0.0 {
            (side - all * side_push / push).abs()
        } else {
            0.0
        };
        // The pull that keeps the lighter side, or the turning one, going round.
        let mut pull = [0.0; 3];
        for t in &self.turns {
            let turning = |x: &Body| t.parts.as_ref().is_none_or(|p| p.contains(&x.key));
            let round: Vec<&Body> = self
                .bodies
                .iter()
                .filter(|x| of.contains(x.key.as_str()) && far.contains(&x.key) && turning(x))
                .collect();
            if round.is_empty() || (t.parts.is_some() && !turning(b)) {
                continue;
            }
            let through = t.through_m.unwrap_or_else(|| {
                let whole: Vec<&Body> = self
                    .bodies
                    .iter()
                    .filter(|x| of.contains(x.key.as_str()))
                    .collect();
                middle(&whole).1
            });
            let (_, at) = middle(&round);
            let round_kg: f64 = round.iter().map(|x| kg(x)).sum();
            let off = sub(at, through);
            let out = sub(off, scale(t.axis, dot(off, t.axis)));
            let [f] = run(crate::pair::LINE_PULL, &[round_kg, t.hz.abs(), norm(out)]);
            if let Some(u) = unit(out) {
                pull = add(pull, scale(u, f));
            }
        }
        Some(Carries {
            engines_kg,
            outside_kg: side.min(all - side),
            pull_n: norm(pull),
            radius_m: ring(b, on),
        })
    }

    fn all(&self) -> BTreeSet<&str> {
        self.bodies.iter().map(|b| b.key.as_str()).collect()
    }

    /// The push its own engines give it with its tanks `full` (0 to 1), m/s².
    fn own_push(&self, of: &BTreeSet<&str>, full: f64) -> f64 {
        let (mut kg, mut n) = (0.0, 0.0);
        for b in self.bodies.iter().filter(|b| of.contains(b.key.as_str())) {
            kg += b.hull_kg + b.held_kg * full;
            n += b.thrust_n;
        }
        if kg > 0.0 {
            n / kg
        } else {
            0.0
        }
    }

    /// The push of its own engines, whole, with its tanks `full` (0 to 1), m/s².
    pub fn push_of_own(&self, full: f64) -> f64 {
        self.own_push(&self.all(), full)
    }

    /// Every joint's breaking load, and what set it. A joint is built for the
    /// ship's own engines at full, for the ride up on a launcher and for its
    /// turning, with its tanks as they are and dry, and for the pressure inside.
    fn strengths(&self, rules: &Rules) -> BTreeMap<String, (f64, BuiltFor)> {
        let of = self.all();
        let ride_up = Push::Outside(rules.ride_up_g * G0);
        self.bodies
            .iter()
            .filter_map(|b| {
                let on = self.body(b.on.as_deref()?)?;
                let held = b.pressure_pa.min(on.pressure_pa);
                let strength = |radius: f64, design: f64| {
                    let [f] = run(
                        JOINT_STRENGTH,
                        &[held, radius, design, rules.breaking_factor],
                    );
                    f
                };
                let mut best = (strength(ring(b, on), 0.0), BuiltFor::Inside);
                for full in [1.0, 0.0] {
                    let c = self.carries(&b.key, &of, full)?;
                    let own = Push::Engines(self.own_push(&of, full));
                    // Nothing turns on the way up.
                    let still = Carries { pull_n: 0.0, ..c };
                    for (n, what) in [
                        (c.load(own, 0.0), BuiltFor::Engines),
                        (still.load(ride_up, 0.0), BuiltFor::RideUp),
                    ] {
                        let f = strength(c.radius_m, n);
                        if f > best.0 {
                            best = (f, what);
                        }
                    }
                }
                Some((b.key.clone(), best))
            })
            .collect()
    }

    fn joint(
        &self,
        key: &str,
        of: &BTreeSet<&str>,
        strength_n: f64,
        push: Push,
        full: f64,
    ) -> Option<Joint> {
        let b = self.body(key)?;
        let on = self.body(b.on.as_deref()?)?;
        let c = self.carries(key, of, full)?;
        let breaks = c.gives_way(strength_n, self.outside_pa);
        let load_n = c.load(push, self.outside_pa);
        Some(Joint {
            key: b.key.clone(),
            on: on.key.clone(),
            name: b.name.clone(),
            on_name: on.name.clone(),
            load_n,
            strength_n,
            share: if strength_n > 0.0 {
                load_n / strength_n
            } else {
                0.0
            },
            breaks_m_s2: breaks,
        })
    }

    /// How near it is to coming apart, pushed from outside at `push` m/s² along
    /// its length, or by its own engines as hard as they can. The pushes it is
    /// built for and breaks at are pushes from outside.
    pub fn limits(&self, rules: &Rules, push: Option<f64>) -> Limits {
        let of = self.all();
        let own = self.own_push(&of, 1.0);
        let by = push.map_or(Push::Engines(own), Push::Outside);
        let mut joints: Vec<Joint> = self
            .strengths(rules)
            .iter()
            .filter_map(|(k, (f, _))| self.joint(k, &of, *f, by, 1.0))
            .collect();
        joints.order_by(|a, b| b.share.total_cmp(&a.share).then(a.key.cmp(&b.key)));
        let first = |f: f64| {
            joints
                .iter()
                .filter_map(|j| {
                    self.joint(&j.key, &of, j.strength_n / f, by, 1.0)?
                        .breaks_m_s2
                })
                .reduce(f64::min)
        };
        Limits {
            push_m_s2: push.unwrap_or(own),
            own_push_m_s2: own,
            rated_m_s2: first(rules.breaking_factor),
            breaks_m_s2: first(1.0),
            joints,
        }
    }

    // plumbing: the load block turned round for the pressure; it is a straight line in it
    /// How much air or liquid may press on it from outside while it is pushed at
    /// `push` m/s² (its own weight, standing still on its engines). None for a
    /// ship with no joints to judge by. Below zero never: a push that breaks it
    /// in space leaves nothing for the outside.
    pub fn squeeze(&self, rules: &Rules, push: f64) -> Option<Squeeze> {
        let of = self.all();
        let by = Push::Outside(push);
        let most = |f: f64| {
            self.strengths(rules)
                .iter()
                .filter_map(|(k, (n, _))| {
                    let c = self.carries(k, &of, 1.0)?;
                    let bare = c.load(by, 0.0);
                    let an_atm = c.load(by, cabin_pa()) - bare;
                    Some(((n / f - bare) / an_atm * cabin_pa(), k.clone()))
                })
                .min_by(|a, b| a.0.total_cmp(&b.0))
        };
        let (breaks, joint) = most(1.0)?;
        Some(Squeeze {
            rated_pa: most(rules.breaking_factor)?.0.max(0.0),
            breaks_pa: breaks.max(0.0),
            joint,
        })
    }

    /// The most its makers say it may be pushed with its tanks dry, m/s², when
    /// its joints carry less, and what the first joint to give way is built for.
    pub fn rated_dry(&self, rules: &Rules) -> Option<(f64, BuiltFor)> {
        let of = self.all();
        self.strengths(rules)
            .iter()
            .filter_map(|(k, (f, what))| {
                let j = self.joint(k, &of, f / rules.breaking_factor, Push::Outside(0.0), 0.0)?;
                Some((j.breaks_m_s2?, *what))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0))
    }

    /// The pieces the ship is in with `parted` joints gone, each its parts' keys.
    fn groups(&self, parted: &BTreeSet<String>) -> Vec<BTreeSet<&str>> {
        let mut out: Vec<BTreeSet<&str>> = vec![];
        for b in &self.bodies {
            let host =
                b.on.as_deref()
                    .filter(|_| !parted.contains(&b.key))
                    .and_then(|on| out.iter().position(|g| g.contains(on)));
            match host {
                Some(i) => {
                    out[i].insert(&b.key);
                }
                None => {
                    out.push(BTreeSet::from([b.key.as_str()]));
                }
            }
        }
        out
    }

    fn between(&self, key: &str) -> V3 {
        let Some(b) = self.body(key) else {
            return [0.0; 3];
        };
        match b.on.as_deref().and_then(|on| self.body(on)) {
            // Where the two meet, by how long each is.
            Some(on) => {
                let k = b.length_m / (b.length_m + on.length_m);
                add(b.at_m, scale(sub(on.at_m, b.at_m), k))
            }
            None => b.at_m,
        }
    }

    /// A tank torn open, for the energy of its pressure alone.
    fn burst(&self, b: &Body, rules: &Rules, after_s: f64) -> Option<Step> {
        let [energy_j] = run(
            BURST_ENERGY,
            &[
                b.pressure_pa,
                b.tank_m3?,
                rules.gas_index,
                b.held_kg,
                0.0,
                0.0,
            ],
        );
        Some(Step {
            what: "burst".into(),
            key: b.key.clone(),
            after_s,
            at_m: b.at_m,
            energy_j,
        })
    }

    /// The hull gives way: the joint nearest its limit parts, the tanks beside
    /// it are torn, and whatever that leaves past its own limit goes next.
    /// `push` is the outside push it was under; less than would break it, and it
    /// breaks as if it had been pushed just that far. Every joint past its limit
    /// under that push goes, the furthest past it first.
    pub fn collapse(&self, rules: &Rules, push: Option<f64>, draw: &dyn Fn(u64) -> f64) -> Broken {
        let lim = self.limits(rules, push);
        // Its own engines are what broke it only where they are past what it can carry.
        let by = if push.is_none() && lim.joints.first().is_some_and(|j| j.share >= 1.0) {
            Push::Engines(lim.own_push_m_s2)
        } else {
            Push::Outside(push.unwrap_or(0.0).max(lim.breaks_m_s2.unwrap_or(0.0)))
        };
        let strength = self.strengths(rules);
        let whole = self.all();
        let mut parted: BTreeSet<String> = BTreeSet::new();
        let mut torn: BTreeSet<String> = BTreeSet::new();
        let mut steps: Vec<Step> = vec![];
        let mut after = 0.0;
        while parted.len() < strength.len() {
            let mut next: Option<(f64, String)> = None;
            for g in self.groups(&parted) {
                // Each piece is pushed on by the engines it still has.
                let on = Push::Engines(self.own_push(&g, 1.0));
                for k in g.iter().filter(|k| !parted.contains(**k)) {
                    let Some((f, _)) = strength.get(*k) else {
                        continue;
                    };
                    let first = self.joint(k, &whole, *f, by, 1.0);
                    let then = (!parted.is_empty()).then(|| self.joint(k, &g, *f, on, 1.0));
                    let Some(j) = [first, then.flatten()]
                        .into_iter()
                        .flatten()
                        .max_by(|a, b| a.share.total_cmp(&b.share))
                    else {
                        continue;
                    };
                    if next.as_ref().is_none_or(|(s, _)| j.share > *s) {
                        next = Some((j.share, j.key));
                    }
                }
            }
            let Some((share, key)) = next else { break };
            if share < 1.0 - 1e-6 && !parted.is_empty() {
                break;
            }
            let (Some(b), Some(on)) = (
                self.body(&key),
                self.body(&key)
                    .and_then(|b| b.on.as_deref())
                    .and_then(|on| self.body(on)),
            ) else {
                break;
            };
            let [tear] = run(TEAR_TIME, &[ring(b, on), rules.crack_m_s]);
            after += tear;
            parted.insert(key.clone());
            steps.push(Step {
                what: "joint".into(),
                key,
                after_s: after,
                at_m: self.between(&b.key),
                energy_j: 0.0,
            });
            for t in [b, on] {
                if !torn.insert(t.key.clone()) {
                    continue;
                }
                let Some(s) = self.burst(t, rules, after) else {
                    continue;
                };
                steps.push(s);
                // A burst tank lets go of all that was joined to it.
                for x in &self.bodies {
                    let joined = x.on.as_deref() == Some(&t.key) || x.key == t.key;
                    if joined && x.on.is_some() && parted.insert(x.key.clone()) {
                        steps.push(Step {
                            what: "joint".into(),
                            key: x.key.clone(),
                            after_s: after,
                            at_m: self.between(&x.key),
                            energy_j: 0.0,
                        });
                    }
                }
            }
        }
        self.scatter(rules, steps, &parted, rules.reacted_share, draw)
    }

    /// Blown up on purpose: charges on every tank first, to tear them and mix
    /// what they hold, and on the joints between the large parts, all at once.
    pub fn scuttle(&self, rules: &Rules, draw: &dyn Fn(u64) -> f64) -> Broken {
        let of = self.all();
        let hull: f64 = self.bodies.iter().map(|b| b.hull_kg).sum();
        let mut cuts: Vec<(f64, f64, String)> = self
            .bodies
            .iter()
            .filter_map(|b| {
                let on = self.body(b.on.as_deref()?)?;
                let far = self.beyond(&b.key, &of);
                let side: f64 = self
                    .bodies
                    .iter()
                    .filter(|x| far.contains(&x.key))
                    .map(|x| x.hull_kg)
                    .sum();
                Some((side.min(hull - side), ring(b, on), b.key.clone()))
            })
            .collect();
        cuts.order_by(|a, b| b.0.total_cmp(&a.0).then(a.2.cmp(&b.2)));
        let large = cuts
            .iter()
            .filter(|c| c.0 >= rules.piece_min_share * hull)
            .count();
        cuts.truncate(large.max(1).min(rules.pieces_max.saturating_sub(1).max(1)));
        // The energy goes where there is most to cut.
        let tanks: Vec<&Body> = self.bodies.iter().filter(|b| b.tank_m3.is_some()).collect();
        let whole = rules.scuttle_j_kg * hull;
        // Half on the tanks, half on the joints; all on the joints of a ship with no tanks.
        let on_tanks = if tanks.is_empty() { 0.0 } else { whole / 2.0 };
        let round: f64 = cuts.iter().map(|c| c.1).sum();
        let mut steps: Vec<Step> = cuts
            .iter()
            .map(|(_, r, k)| Step {
                what: "joint".into(),
                key: k.clone(),
                after_s: 0.0,
                at_m: self.between(k),
                energy_j: (whole - on_tanks) * r / round,
            })
            .collect();
        let each = on_tanks / tanks.len().max(1) as f64;
        if steps.is_empty() {
            // One part: it bursts from the middle.
            if let Some(b) = self.bodies.first() {
                steps.push(Step {
                    what: "burst".into(),
                    key: b.key.clone(),
                    after_s: 0.0,
                    at_m: b.at_m,
                    energy_j: whole - on_tanks,
                });
            }
        }
        steps.extend(tanks.iter().filter_map(|b| {
            let s = self.burst(b, rules, 0.0)?;
            Some(Step {
                energy_j: s.energy_j + each,
                ..s
            })
        }));
        let parted = cuts.into_iter().map(|c| c.2).collect();
        self.scatter(rules, steps, &parted, rules.aimed_share, draw)
    }

    /// Where everything goes. `draw` gives a number from 0 to 1 for each count,
    /// the same on every machine.
    fn scatter(
        &self,
        rules: &Rules,
        mut steps: Vec<Step>,
        parted: &BTreeSet<String>,
        reacts: f64,
        draw: &dyn Fn(u64) -> f64,
    ) -> Broken {
        let hull: f64 = self.bodies.iter().map(|b| b.hull_kg).sum();
        let torn: BTreeSet<String> = steps
            .iter()
            .filter(|s| s.what == "burst")
            .map(|s| s.key.clone())
            .collect();
        let torn_of = |b: &&Body| torn.contains(&b.key);
        let spilled_kg: f64 = self.bodies.iter().filter(torn_of).map(|b| b.held_kg).sum();
        let (mut spilled, mut kept) = (BTreeMap::new(), BTreeMap::new());
        for (of, as_, kg) in self.bodies.iter().filter(torn_of).flat_map(|b| &b.load) {
            *spilled.entry(of.clone()).or_insert(0.0) += kg;
            *kept.entry(as_.clone()).or_insert(0.0) += kg;
        }
        let fuels = self
            .bodies
            .iter()
            .filter(torn_of)
            .filter_map(|b| b.fuel.as_deref())
            .collect();
        let reacted = goes_off(&spilled, &fuels, reacts);
        // What goes off does so where it was spilled, by how much each tank held.
        if let Some(x) = &reacted {
            for s in steps.iter_mut().filter(|s| s.what == "burst") {
                let held = self.body(&s.key).map_or(0.0, |b| b.held_kg);
                s.energy_j += x.energy_j * held / spilled_kg;
            }
        }
        let energy_j: f64 = steps.iter().map(|s| s.energy_j).sum();
        let [small] = run(
            SHATTERED_SHARE,
            &[
                energy_j,
                hull + spilled_kg,
                rules.small_share,
                rules.break_j_kg,
                rules.boil_j_kg,
            ],
        );
        let small = if small.is_finite() {
            small.clamp(0.0, 1.0)
        } else {
            0.0
        };
        // What did not burn boils in part, by its own heat and the blast's; the rest freezes.
        let burned = reacted.as_ref().map_or(0.0, |x| x.kg.min(spilled_kg));
        let left = spilled_kg - burned;
        let heat = energy_j * (1.0 - rules.moving_share) * rules.heated_share;
        let whole: f64 = kept.values().sum();
        for kg in kept.values_mut() {
            *kg *= left / whole;
        }
        let ice_kg = freezes(&kept, heat, rules);
        let everything: Vec<&Body> = self.bodies.iter().collect();
        let (_, centre) = middle(&everything);
        let mut pieces = vec![];
        for (i, g) in self.groups(parted).iter().enumerate() {
            let own: Vec<Body> = self
                .bodies
                .iter()
                .filter(|b| g.contains(b.key.as_str()))
                .map(|b| Body {
                    hull_kg: b.hull_kg * (1.0 - small),
                    held_kg: if torn.contains(&b.key) {
                        0.0
                    } else {
                        b.held_kg
                    },
                    ..b.clone()
                })
                .collect();
            let (kg, at_m) = middle(&own.iter().collect::<Vec<_>>());
            if kg <= 1e-3 * hull.min(1.0) || small >= 1.0 - 1e-9 {
                continue;
            }
            // As wide as the disc of what it shows, seen from the side.
            let shows: f64 = own.iter().map(|b| 2.0 * b.radius_m * b.length_m).sum();
            let radius = m::sqrt(shows / PI);
            let n = (i as u64) * 16;
            // A break is never clean: a little off straight, a little off the sum.
            let odd = |k: u64| 2.0 * draw(n + k) - 1.0;
            let mut v = [0.0; 3];
            for s in steps.iter().filter(|s| s.energy_j > 0.0) {
                let away = sub(at_m, s.at_m);
                let [speed] = run(
                    BLAST_SPEED,
                    &[
                        s.energy_j,
                        rules.moving_share,
                        spilled_kg * s.energy_j / energy_j,
                        kg,
                        radius,
                        norm(away),
                    ],
                );
                let to = unit(away)
                    .or_else(|| unit([odd(0), odd(1), odd(2)]))
                    .unwrap_or([1.0, 0.0, 0.0]);
                v = add(v, scale(to, speed));
            }
            let speed = norm(v);
            let v_off = scale([odd(3), odd(4), odd(5)], ODD * speed);
            v = add(scale(v, 1.0 + ODD * odd(6)), v_off);
            // It goes on as it was turning.
            let mut own_turn = [0.0; 3];
            for t in &self.turns {
                if t.parts
                    .as_ref()
                    .is_some_and(|p| !g.iter().any(|k| p.contains(*k)))
                {
                    continue;
                }
                let w = scale(t.axis, 2.0 * PI * t.hz);
                v = add(v, cross(w, sub(at_m, t.through_m.unwrap_or(centre))));
                own_turn = add(own_turn, scale(t.axis, t.hz));
            }
            let gyration = radius / m::sqrt(2.0);
            let [hz] = run(
                PIECE_TUMBLE,
                &[
                    speed,
                    OFF_MIDDLE * draw(n + 7) * radius,
                    gyration,
                    rules.break_j_kg,
                ],
            );
            let across = unit(cross(v, [odd(8), odd(9), odd(10)])).unwrap_or([0.0, 0.0, 1.0]);
            let turn = add(
                own_turn,
                scale(across, if hz.is_finite() { hz } else { 0.0 }),
            );
            pieces.push(Piece {
                keys: own.iter().map(|b| b.key.clone()).collect(),
                kg,
                at_m,
                v_m_s: v,
                axis: unit(turn).unwrap_or([0.0, 0.0, 1.0]),
                hz: norm(turn),
            });
        }
        // The debris and the gas leave evenly, so the pieces' own momentum is none.
        let kg: f64 = pieces.iter().map(|p| p.kg).sum();
        if kg > 0.0 {
            let drift = scale(
                pieces
                    .iter()
                    .fold([0.0; 3], |s, p| add(s, scale(p.v_m_s, p.kg))),
                1.0 / kg,
            );
            for p in &mut pieces {
                p.v_m_s = sub(p.v_m_s, drift);
            }
        }
        let count = |size: f64| {
            let [n] = run(
                DEBRIS_COUNT,
                &[
                    size,
                    hull * small / rules.small_share / rules.debris_scale_kg,
                    1.0,
                ],
            );
            n
        };
        let [middle_m_s, fast_m_s] = run(
            DEBRIS_SPEED,
            &[
                rules.debris_m2_kg,
                1.0,
                rules.debris_m_s,
                rules.debris_spread,
            ],
        );
        let at_m = if energy_j > 0.0 {
            scale(
                steps
                    .iter()
                    .fold([0.0; 3], |s, x| add(s, scale(x.at_m, x.energy_j))),
                1.0 / energy_j,
            )
        } else {
            centre
        };
        Broken {
            energy_j,
            steps,
            pieces,
            cloud: Cloud {
                at_m,
                debris_kg: hull * small,
                vapour_kg: (spilled_kg - ice_kg).max(0.0),
                ice_kg,
                reacted,
                middle_m_s,
                fast_m_s,
                over_10cm: count(0.1),
                over_1cm: count(0.01),
            },
        }
    }
}

/// How far a piece's speed may be from the sum, as a share. Fudge row F-DS1-uneven.
const ODD: f64 = 0.15;
/// The most a piece is pushed off its middle, as a share of its radius. Fudge row F-DS1-uneven.
const OFF_MIDDLE: f64 = 0.3;

#[cfg(test)]
#[path = "breakup_tests.rs"]
mod tests;
