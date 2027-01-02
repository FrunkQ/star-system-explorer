//! One set of ship sums (SS1, architecture review row 15): every figure a
//! screen shows about a ship's drive, tanks and rooms is worked out here,
//! each by its editable block in `packs/base-physics/formulas/ship.json`
//! (and `flight.json`), run with the physics in force. Nothing below is a
//! private copy of a law: each function is the door to one block, and
//! [`ship_sums`] is the one answer the builder, the broker, the card, the
//! plans and the Power card read.
//!
//! The rocket law is the relativistic one (Ackeret 1946) in
//! [`STAGE_DV`] and [`MASS_RATIO`]; at chemical speeds it is Tsiolkovsky's
//! to a part in ten billion, and stages add by [`SPEEDS_ADDED`].

use crate::Ship;
use serde::{Deserialize, Serialize};
use sse_physics::starts;
use std::collections::BTreeMap;

/// Δv of one burn from the mass at lighting and at burnout.
pub const STAGE_DV: &str = "sse.ship.stage_dv";
/// The rocket law backwards: mass ratio and burned share for a Δv.
pub const MASS_RATIO: &str = "sse.ship.mass_ratio";
/// Two collinear changes of speed together.
pub const SPEEDS_ADDED: &str = "sse.ship.speeds_added";
/// Power in the exhaust from thrust and exhaust speed.
pub const JET_POWER: &str = "sse.ship.jet_power";
/// Mass the ship spends each second.
pub const PROPELLANT_FLOW: &str = "sse.ship.propellant_flow";
/// Engines firing together: thrust over mass flow.
pub const BLENDED_EXHAUST: &str = "sse.ship.blended_exhaust";
/// Thrust over weight at Earth.
pub const THRUST_TO_WEIGHT: &str = "sse.ship.thrust_to_weight";
/// Energy per atomic mass unit of exhaust, and its photon.
pub const EXHAUST_PARTICLE: &str = "sse.ship.exhaust_particle";
/// Room a load takes.
pub const STOWED_VOLUME: &str = "sse.ship.stowed_volume";
/// Mass a full tank or hold carries.
pub const LOAD_MASS: &str = "sse.ship.load_mass";
/// Pressurised room for a crew.
pub const CREW_VOLUME: &str = "sse.ship.crew_volume";
/// Heat a drive leaves aboard.
pub const WASTE_HEAT: &str = "sse.ship.waste_heat";
/// Radiator panel area for that heat.
pub const RADIATOR_AREA: &str = "sse.ship.radiator_area";
/// A radiation shield's mass.
pub const SHIELD_MASS: &str = "sse.ship.shield_mass";
/// How a craft rides through rough air, and how near its hull is to its limits.
pub const AIR_SPRING: &str = "sse.flight.air_spring";
pub const SHAKING_FOLLOWED: &str = "sse.flight.shaking_followed";
pub const HULL_LOAD: &str = "sse.flight.hull_load";
pub const ROUGH_RIDE: &str = "sse.flight.rough_ride";
/// How long a burn lasts at steady thrust.
pub const BURN_TIME: &str = "sse.flight.burn_time";

/// Run a block in force and take its outputs; NaN for each when it fails
/// (a block the physics in force has replaced with one that refuses).
pub(crate) fn run<const N: usize>(id: &str, inputs: &[f64]) -> [f64; N] {
    let mut out = [f64::NAN; N];
    if let Ok(v) = sse_physics::run(id, inputs) {
        for (o, x) in out.iter_mut().zip(v) {
            *o = x;
        }
    }
    out
}

pub fn stage_dv(v: f64, m0: f64, m1: f64) -> f64 {
    let [x] = run(STAGE_DV, &[v, m0, m1]);
    x
}
/// (mass ratio, burned share) for a burn of `dv` at exhaust speed `v`.
pub fn mass_ratio(dv: f64, v: f64) -> (f64, f64) {
    let [r, f] = run(MASS_RATIO, &[dv, v]);
    (r, f)
}
/// Out of a round orbit `r` from the centre down to `q` from it: (what it slows by, how fast it goes at `q`).
pub fn leaving_orbit(mu: f64, r: f64, q: f64) -> (f64, f64) {
    let [b, s] = run("sse.flight.leaving_orbit", &[mu, r, q]);
    (b, s)
}
pub fn speeds_added(a: f64, b: f64) -> f64 {
    let [x] = run(SPEEDS_ADDED, &[a, b]);
    x
}
pub fn jet_power(thrust: f64, v: f64) -> f64 {
    let [x] = run(JET_POWER, &[thrust, v]);
    x
}
pub fn propellant_flow(thrust: f64, v: f64) -> f64 {
    let [x] = run(PROPELLANT_FLOW, &[thrust, v]);
    x
}
pub fn blended_exhaust(fa: f64, va: f64, fb: f64, vb: f64) -> f64 {
    let [x] = run(BLENDED_EXHAUST, &[fa, va, fb, vb]);
    x
}
pub fn thrust_to_weight(thrust: f64, mass_kg: f64) -> f64 {
    let [x] = run(THRUST_TO_WEIGHT, &[thrust, mass_kg]);
    x
}
/// (energy per atomic mass unit, J; photon wavelength, m).
pub fn exhaust_particle(v: f64) -> (f64, f64) {
    let [e, l] = run(EXHAUST_PARTICLE, &[v]);
    (e, l)
}
pub fn stowed_volume(mass_kg: f64, density: f64) -> f64 {
    let [x] = run(STOWED_VOLUME, &[mass_kg, density]);
    x
}
pub fn load_mass(density: f64, volume_m3: f64) -> f64 {
    let [x] = run(LOAD_MASS, &[density, volume_m3]);
    x
}
pub fn crew_volume(crew: f64, per_person: f64, net_to_gross: f64) -> f64 {
    let [x] = run(CREW_VOLUME, &[crew, per_person, net_to_gross]);
    x
}
pub fn waste_heat(jet_w: f64, per_jet: f64) -> f64 {
    let [x] = run(WASTE_HEAT, &[jet_w, per_jet]);
    x
}
pub fn radiator_area(heat_w: f64, k: f64, emissivity: f64, faces: f64) -> f64 {
    let [x] = run(RADIATOR_AREA, &[heat_w, k, emissivity, faces]);
    x
}
/// A pressure tank's wall mass, kg, from the flow that starts when a ship's
/// sums are worked out (CT4b, shipped: `sse.base.ship-tank-wall`); NaN where
/// it does not start or fails.
pub fn tank_wall(pressure: f64, volume: f64, density: f64, stress: f64, shape: f64) -> f64 {
    let ins = std::collections::BTreeMap::from(
        [
            ("tank_pressure", pressure),
            ("stowed_volume", volume),
            ("wall_density", density),
            ("wall_stress", stress),
            ("vessel_shape", shape),
        ]
        .map(|(k, v)| (k.to_string(), v)),
    );
    tank_wall_flow()
        .run(&ins, &[], A_TANK)
        .ok()
        .and_then(|r| r.published(WALL_MASS))
        .unwrap_or(f64::NAN)
}
const WALL_MASS: &str = "ship.wall_mass";
fn tank_wall_flow() -> std::sync::Arc<starts::Started> {
    starts::base("sse-nav.tank-wall", starts::SHIP_SUMMED, WALL_MASS)
}
/// The block the wall's mass comes out of, in the flow in force.
pub fn tank_wall_block() -> String {
    tank_wall_flow()
        .block_of(WALL_MASS)
        .unwrap_or_default()
        .to_string()
}
/// What a run for a tank is noted under: a build has no address of its own.
const A_TANK: &str = "tank";
pub fn shield_mass(areal_kg_m2: f64, area_m2: f64) -> f64 {
    let [x] = run(SHIELD_MASS, &[areal_kg_m2, area_m2]);
    x
}
/// (rate of swing, the air's share of it, time of one swing) from speed, density, face, length, mass, slope and steering.
pub fn air_spring(x: [f64; 7]) -> [f64; 3] {
    run(AIR_SPRING, &x)
}
/// Share of a shaking followed, from speed, the length it changes over, rate of swing and damping.
pub fn shaking_followed(x: [f64; 4]) -> f64 {
    let [f] = run(SHAKING_FOLLOWED, &x);
    f
}
/// (rock, jolt) in rough air: inputs in the block's order.
pub fn rough_ride(x: [f64; 11]) -> [f64; 2] {
    run(ROUGH_RIDE, &x)
}
/// (share of its limits a hull bears, what a jolt adds) from push, jolt, their limit, heat and its limit.
pub fn hull_load(x: [f64; 5]) -> [f64; 2] {
    run(HULL_LOAD, &x)
}
pub fn burn_time(dv: f64, v: f64, m0: f64, thrust: f64) -> f64 {
    let [x] = run(BURN_TIME, &[dv, v, m0, thrust]);
    x
}

/// Engines firing together, folded one at a time through
/// [`BLENDED_EXHAUST`]: (total thrust, N; exhaust speed, m/s).
pub fn blend(engines: impl IntoIterator<Item = (f64, f64)>) -> (f64, f64) {
    let (mut f_all, mut v_all) = (0.0, 0.0);
    for (f, v) in engines {
        if f > 0.0 {
            v_all = blended_exhaust(f_all, v_all, f, v);
            f_all += f;
        }
    }
    (f_all, v_all)
}

/// How a fuel is stored: each part's mass share and stored density (the
/// master data sheet's), with the sheet's source.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StoredPart {
    pub name: String,
    pub share: f64,
    pub kg_m3: f64,
    #[serde(default)]
    pub src: String,
}

/// Fuels by base-nav fuel id; a fuel missing here has no known tank size.
pub type Stores = BTreeMap<String, Vec<StoredPart>>;

/// base-ships `ship_design`: the figures the sizing blocks read.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct DesignRules {
    pub crew: CrewRule,
    pub cargo: CargoRule,
    pub radiator: RadiatorRule,
    #[serde(default)]
    pub tanks: crate::skins::TankRule,
    #[serde(default)]
    pub drive_heat: Vec<DriveHeat>,
    /// How a ship breaks up (DS1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub breakup: Option<crate::breakup::Rules>,
    /// How long a burn makes a drive a sustained one (VS4).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub long_burn: Option<crate::endurance::LongBurnRule>,
    /// What a landing asks of a build that its parts do not say (LA1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub abilities: Option<crate::figures::AbilityRules>,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct CrewRule {
    pub habitable_m3_per_person: f64,
    pub net_to_gross: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct CargoRule {
    pub stowage_kg_m3: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RadiatorRule {
    pub emissivity: f64,
    #[serde(default = "yes")]
    pub two_sided: bool,
}
impl Default for RadiatorRule {
    fn default() -> Self {
        RadiatorRule {
            emissivity: 0.0,
            two_sided: true,
        }
    }
}
fn yes() -> bool {
    true
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct DriveHeat {
    pub fuels: Vec<String>,
    pub waste_per_jet: f64,
    pub radiator_k: f64,
    #[serde(default)]
    pub why: String,
}

/// One tank a ship needs: its load and the room it takes at the stored
/// density (or unknown: the sheet cannot size it).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct TankNeed {
    pub name: String,
    pub fuel: String,
    pub t: f64,
    /// Room at the sheet's density; `None` when the sheet cannot size it.
    pub volume_m3: Option<f64>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub src: String,
}

/// The drive's figures at full tanks, as the record quotes `accel_g`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Drive {
    pub thrust_n: f64,
    pub mass_flow_kg_s: f64,
    pub jet_power_w: f64,
    pub delta_v_m_s: f64,
    pub burn_s: f64,
    /// Kinetic energy each atomic mass unit of exhaust leaves with, eV.
    pub ev_per_u: f64,
    /// The photon carrying that energy, m (0 for no exhaust).
    pub photon_m: f64,
}

/// Everything the screens show about what a ship must hold and shed.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Needs {
    pub drive: Drive,
    pub tanks: Vec<TankNeed>,
    pub crew: f64,
    pub crew_m3: f64,
    pub cargo_m3: f64,
    pub waste_w: f64,
    pub radiator_k: f64,
    /// One face's area of all radiator panels together.
    pub radiator_m2: f64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub heat_why: String,
    /// The shield's mass over the given shell, t (0 with no shield or shell).
    pub shield_t: f64,
    pub notes: Vec<String>,
}

/// What [`ship_sums`] reads beyond the ship record.
pub struct SumsIn<'a> {
    pub rules: &'a DesignRules,
    pub stores: &'a Stores,
    /// Outer shell the crew's shield wraps, m² (the picture's crew module,
    /// or a build's habitats), if known.
    pub shell_m2: Option<f64>,
    /// Extra figures a design record carries (`waste_per_jet`).
    pub waste_per_jet: Option<f64>,
}

/// Each block's id by the figure it worked out, for the "how" the screens
/// show beside a figure.
pub fn blocks() -> BTreeMap<&'static str, &'static str> {
    BTreeMap::from([
        ("thrust_n", THRUST_TO_WEIGHT),
        ("mass_flow_kg_s", PROPELLANT_FLOW),
        ("jet_power_w", JET_POWER),
        ("delta_v_m_s", STAGE_DV),
        ("burn_s", BURN_TIME),
        ("ev_per_u", EXHAUST_PARTICLE),
        ("tanks", STOWED_VOLUME),
        ("crew_m3", CREW_VOLUME),
        ("cargo_m3", STOWED_VOLUME),
        ("waste_w", WASTE_HEAT),
        ("radiator_m2", RADIATOR_AREA),
        ("shield_t", SHIELD_MASS),
    ])
}

/// The one set of sums for a ship record: the drive at full tanks, the
/// tanks it needs, the crew and cargo room, the drive's waste heat and the
/// radiators that shed it, and its shield over the given shell.
pub fn ship_sums(s: &Ship, i: &SumsIn) -> Needs {
    let mut notes = vec![];
    let m0 = (s.dry_t + s.propellant()) * 1000.0;
    let ve = s.exhaust_km_s * 1000.0;
    // Thrust is quoted at full tanks, as the record gives accel_g.
    let thrust = s.wet_t * 1000.0 * s.accel_g * crate::G0;
    let flow = propellant_flow(thrust, ve);
    let dv = if s.is_sail() { 0.0 } else { s.dv_m_s() };
    let (e, photon) = exhaust_particle(ve);
    // Electronvolts per joule from the sheet in force (row `e`).
    let ev = sse_physics::constant_or_base("e").map_or(0.0, |q| e / q);
    let drive = Drive {
        thrust_n: thrust,
        mass_flow_kg_s: flow,
        jet_power_w: jet_power(thrust, ve),
        delta_v_m_s: dv,
        burn_s: if thrust > 0.0 && ve > 0.0 {
            burn_time(dv, ve, m0, thrust)
        } else {
            0.0
        },
        ev_per_u: ev,
        photon_m: photon,
    };
    // Tanks: one per stored part of each fuel, by the record's shares.
    let fuels: Vec<String> = if s.fuels.is_empty() {
        vec!["propellant".into()]
    } else {
        s.fuels.clone()
    };
    let prop_t = (s.wet_t - s.dry_t).max(0.0);
    let given: Vec<f64> = fuels
        .iter()
        .map(|f| {
            s.fuel_shares
                .as_ref()
                .and_then(|m| m.get(f))
                .copied()
                .unwrap_or(0.0)
        })
        .collect();
    let sum: f64 = given.iter().sum();
    let shared = sum > 0.0 && given.iter().all(|x| *x > 0.0);
    let mut tanks = vec![];
    for (k, f) in fuels.iter().enumerate() {
        let t = prop_t
            * if shared {
                given[k] / sum
            } else {
                1.0 / fuels.len() as f64
            };
        match i.stores.get(f).filter(|p| !p.is_empty()) {
            None => {
                tanks.push(TankNeed {
                    name: f.clone(),
                    fuel: f.clone(),
                    t,
                    volume_m3: None,
                    src: String::new(),
                });
                notes.push(format!(
                    "How {f} is stored is not on the master data sheet yet, so its tank's size is not known."
                ));
            }
            Some(parts) => {
                for p in parts {
                    tanks.push(TankNeed {
                        name: p.name.clone(),
                        fuel: f.clone(),
                        t: t * p.share,
                        volume_m3: Some(stowed_volume(t * p.share * 1000.0, p.kg_m3)),
                        src: p.src.clone(),
                    });
                }
            }
        }
    }
    if let Some(j) = s.ftl.as_ref().map(|j| j.tank_t).filter(|t| *t > 0.0) {
        match i.stores.get("hydrogen").filter(|p| !p.is_empty()) {
            Some(parts) => {
                for p in parts {
                    tanks.push(TankNeed {
                        name: format!("jump fuel ({})", p.name),
                        fuel: "hydrogen".into(),
                        t: j * p.share,
                        volume_m3: Some(stowed_volume(j * p.share * 1000.0, p.kg_m3)),
                        src: p.src.clone(),
                    });
                }
            }
            None => tanks.push(TankNeed {
                name: "jump fuel".into(),
                fuel: "hydrogen".into(),
                t: j,
                volume_m3: None,
                src: String::new(),
            }),
        }
    }
    let crew = f64::from(s.crew.unwrap_or(0));
    let crew_m3 = if crew > 0.0 {
        crew_volume(
            crew,
            i.rules.crew.habitable_m3_per_person,
            i.rules.crew.net_to_gross,
        )
    } else {
        0.0
    };
    if s.crew.is_none() {
        notes.push("The ship record gives no crew, so no quarters are sized.".into());
    }
    let cargo_t = s.cargo_t.unwrap_or(0.0);
    let cargo_m3 = if cargo_t > 0.0 && i.rules.cargo.stowage_kg_m3 > 0.0 {
        stowed_volume(cargo_t * 1000.0, i.rules.cargo.stowage_kg_m3)
    } else {
        0.0
    };
    // The drive's heat follows its energy source, the first fuel listed.
    let heat = s
        .fuels
        .first()
        .and_then(|f| i.rules.drive_heat.iter().find(|h| h.fuels.contains(f)));
    let ratio = i
        .waste_per_jet
        .or(heat.map(|h| h.waste_per_jet))
        .unwrap_or(0.0);
    let waste_w = if ratio > 0.0 {
        waste_heat(drive.jet_power_w, ratio)
    } else {
        0.0
    };
    let k = heat.map(|h| h.radiator_k).unwrap_or(0.0);
    let faces = if i.rules.radiator.two_sided { 2.0 } else { 1.0 };
    let radiator_m2 = if waste_w > 0.0 && k > 0.0 && i.rules.radiator.emissivity > 0.0 {
        radiator_area(waste_w, k, i.rules.radiator.emissivity, faces)
    } else {
        0.0
    };
    let shield_t = match (s.shield_g_cm2, i.shell_m2) {
        (g, Some(a)) if g > 0.0 && a > 0.0 => shield_mass(g * 10.0, a) / 1000.0,
        _ => 0.0,
    };
    Needs {
        drive,
        tanks,
        crew,
        crew_m3,
        cargo_m3,
        waste_w,
        radiator_k: k,
        radiator_m2,
        heat_why: heat.map(|h| h.why.clone()).unwrap_or_default(),
        shield_t,
        notes,
    }
}

/// One leg of a job: the push it needs and the cargo aboard while flown.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Leg {
    pub dv_m_s: f64,
    #[serde(default)]
    pub cargo_t: f64,
}

/// Propellant for legs flown in order, by the rocket law backwards from the
/// end ([`MASS_RATIO`]): each leg starts heavier by its mass ratio. With
/// `refuel` each leg is filled at its own start, so the tanks hold the most
/// any one leg needs. `reserve` is the share of the push kept back, as the
/// route planner reads it: a leg is sized for Δv / (1 - reserve).
/// Returns (tank, t; each leg's, t); a leg no rocket can fly needs infinity.
pub fn legs_propellant(
    dry_t: f64,
    exhaust_m_s: f64,
    legs: &[Leg],
    refuel: bool,
    reserve: f64,
) -> (f64, Vec<f64>) {
    let grow = |dv: f64| -> f64 {
        let (r, _) = mass_ratio(dv / (1.0 - reserve).max(1e-9), exhaust_m_s);
        if r >= 1.0 {
            r
        } else {
            f64::INFINITY
        }
    };
    if refuel {
        let per: Vec<f64> = legs
            .iter()
            .map(|l| (dry_t + l.cargo_t) * (grow(l.dv_m_s) - 1.0))
            .collect();
        let most = per.iter().copied().fold(0.0, f64::max);
        return (most, per);
    }
    let mut per = vec![0.0; legs.len()];
    let mut after = dry_t + legs.last().map(|l| l.cargo_t).unwrap_or(0.0);
    for i in (0..legs.len()).rev() {
        let l = &legs[i];
        let start = after * grow(l.dv_m_s);
        per[i] = start - after;
        // Before this leg the cargo of the leg before it was aboard instead.
        let before = if i > 0 {
            legs[i - 1].cargo_t
        } else {
            l.cargo_t
        };
        after = start - l.cargo_t + before;
    }
    (per.iter().sum(), per)
}
