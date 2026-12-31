//! One set of station sums (SS2, architecture review row 15): every figure the
//! station builder shows about a station's room, spin, strength, power, mass and
//! berths is worked out here, each by its editable block (`formulas/station.json`
//! for spin, strength and solar panels; the ship blocks for room, radiators and
//! mass; the planet block for escape speed), run with the physics in force. The
//! builder only arranges the shape and says the words.
//!
//! The sums come in two asks. The first gives what the shape is sized from (the
//! room the people need, the smallest spun radius, the power and its panels).
//! The second, given the frame the shape drew (its spun radius or height, its
//! reach and size), gives the spin, whether it is a megastructure, its escape
//! speed and its berths.

use crate::sums::{self, run};
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;
use std::collections::BTreeMap;

/// The smallest radius a spun hull can give a gravity at a bearable spin.
pub const SPIN_RADIUS: &str = "sse.station.spin_radius";
/// How fast a hull of a radius turns to give a gravity.
pub const SPIN_RATE: &str = "sse.station.spin_rate";
/// The strength for its weight a spun hull needs.
pub const HOOP_STRENGTH: &str = "sse.station.hoop_strength";
/// The strength for its weight a tower needs.
pub const TOWER_STRENGTH: &str = "sse.station.tower_strength";
/// Solar panel area for a power.
pub const SOLAR_AREA: &str = "sse.station.solar_area";
/// Escape speed from a mass at a distance.
pub const ESCAPE: &str = "sse.planet.escape_velocity";

/// base-ships `station_design` (the numbers the sums read; the words stay in the pack).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StationRules {
    pub living: Vec<Living>,
    pub spin: SpinRule,
    pub hoop: HoopRule,
    pub tower: TowerRule,
    pub self_gravity: SelfGravity,
    pub mass_kg_per_m3: Value1,
    pub power: PowerRule,
    pub docks: DockRule,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Living {
    pub id: String,
    pub m3_per_person: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct SpinRule {
    pub g_default: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct HoopRule {
    pub safety: f64,
    pub load_over_shell: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct TowerRule {
    pub safety: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct SelfGravity {
    pub escape_m_s: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Value1 {
    pub v: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct PowerRule {
    pub w_per_person: f64,
    pub efficiency: f64,
    pub radiator_k: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct DockRule {
    pub people_per_berth: f64,
    pub size_share: f64,
    pub port_bonus: f64,
    pub classes: Vec<DockClass>,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct DockClass {
    pub id: String,
    pub name: String,
    pub max_ship_m: f64,
}

/// One rung of base-tech's strength_for_weight ladder (J/kg).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StrengthMark {
    pub mark: String,
    pub v: f64,
    pub what: String,
}

/// What the sums read from base-tech: the comfortable spin and the strength ladder.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StationLimits {
    pub spin_rpm: f64,
    pub strength: Vec<StrengthMark>,
}

impl StationLimits {
    /// From base-tech's `tech.figures`: the first `spin_rpm` mark and the
    /// `strength_for_weight` ladder; None when either is missing.
    pub fn from_tech(tech: &serde_json::Value) -> Option<Self> {
        let figures = tech["figures"].as_array()?;
        let fig = |id: &str| figures.iter().find(|f| f["id"] == id);
        let spin_rpm = fig("spin_rpm")?["marks"][0]["v"].as_f64()?;
        let strength: Vec<StrengthMark> =
            serde_json::from_value(fig("strength_for_weight")?["marks"].clone()).ok()?;
        (!strength.is_empty()).then_some(StationLimits { spin_rpm, strength })
    }
}

/// The frame a shape drew, for the second ask.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Frame {
    /// A spun hull's radius, m.
    #[serde(default)]
    pub spin_radius_m: Option<f64>,
    /// A standing structure's height, m.
    #[serde(default)]
    pub height_m: Option<f64>,
    /// A pyramid (its foot carries a third of a straight tower's).
    #[serde(default)]
    pub pyramid: bool,
    /// From the middle to the edge of what holds the mass, m (escape speed).
    pub reach_m: f64,
    /// Widest extent, m (which berth classes fit).
    pub size_m: f64,
}

/// What the station sums are asked.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StationAsk {
    pub population: f64,
    /// A `living` id of the rules (post, home); default the rules' first.
    #[serde(default)]
    pub living: Option<String>,
    /// Gravity wanted, standard gravities; default the rules' spin default.
    #[serde(default)]
    pub gravity_g: Option<f64>,
    #[serde(default)]
    pub power_w: Option<f64>,
    #[serde(default)]
    pub mass_kg: Option<f64>,
    /// A port (port, shipyard, dock, refined fuel tags) gets the rules' bonus berths.
    #[serde(default)]
    pub port: bool,
    /// Berths set by hand.
    #[serde(default)]
    pub berths: Option<f64>,
    /// Sunlight on the panels, W/m2; default the sheet's solar constant.
    #[serde(default)]
    pub flux_w_m2: Option<f64>,
    #[serde(default)]
    pub frame: Option<Frame>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Spin {
    pub g: f64,
    pub rpm: f64,
    pub radius_m: f64,
}

/// A structure that needs more strength for its weight than the weakest built
/// material on the ladder: what it needs, and the first rung that carries it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Strength {
    /// "hoop" (a spun hull) or "tower".
    pub what: String,
    pub need_j_kg: f64,
    /// The ordinary material (the ladder's first built rung) and its figure.
    pub ordinary: StrengthMark,
    /// The first rung that carries it; None past every rung (fictional).
    pub needs: Option<StrengthMark>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Dock {
    pub id: String,
    pub name: String,
    pub max_ship_m: f64,
    pub count: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct StationSums {
    pub population: f64,
    pub living: String,
    pub volume_m3: f64,
    /// Gravity wanted, standard gravities.
    pub gravity_g: f64,
    /// The smallest radius a spun hull can be at the comfortable spin, m.
    pub spin_min_radius_m: f64,
    pub spin_rpm_limit: f64,
    pub power_w: f64,
    pub solar_m2: f64,
    pub radiator_m2: f64,
    pub radiator_k: f64,
    pub mass_kg: f64,
    /// The mass came from the record, not the rule.
    pub mass_given: bool,
    /// The mass the rule gives the room (for the "heavy for its people" note).
    pub rule_kg_per_m3: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spin: Option<Spin>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strength: Option<Strength>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub escape_m_s: Option<f64>,
    /// Its own gravity holds a walker (escape speed at or over the rule's).
    pub self_gravity: bool,
    pub self_gravity_m_s: f64,
    pub berths: f64,
    pub docks: Vec<Dock>,
    /// Each figure's block id.
    pub blocks: BTreeMap<&'static str, &'static str>,
}

/// Whether a structure needing `need` J/kg is ordinary (the ladder's first
/// built rung carries it) or not, and then the first rung that does.
pub(crate) fn verdict(what: &str, need: f64, limits: &StationLimits) -> Option<Strength> {
    let mut ladder = limits.strength.clone();
    ladder.order_by(|a, b| a.v.total_cmp(&b.v));
    let ordinary = ladder.iter().find(|m| m.mark == "built")?.clone();
    if need <= ordinary.v {
        return None;
    }
    let needs = ladder.iter().find(|m| m.v >= need).cloned();
    Some(Strength {
        what: what.into(),
        need_j_kg: need,
        ordinary,
        needs,
    })
}

/// The station sums. `g0` is standard gravity and `solar` the solar
/// constant, both from the sheet in force.
pub fn station_sums(
    rules: &StationRules,
    limits: &StationLimits,
    radiator: &sums::RadiatorRule,
    a: &StationAsk,
    g0: f64,
    solar: f64,
) -> StationSums {
    let population = a.population.max(1.0);
    let living = a
        .living
        .as_ref()
        .and_then(|id| rules.living.iter().find(|l| &l.id == id))
        .or(rules.living.first())
        .cloned()
        .unwrap_or_default();
    // The room: the living rule's room per person, all of it pressurised.
    let volume = sums::crew_volume(population, living.m3_per_person, 1.0);
    let gravity_g = a.gravity_g.unwrap_or(rules.spin.g_default);
    let g = gravity_g * g0;
    let hz_limit = limits.spin_rpm / 60.0;
    let [r_min] = run(SPIN_RADIUS, &[g, hz_limit]);
    let power_w = a.power_w.unwrap_or(population * rules.power.w_per_person);
    let [solar_m2] = run(
        SOLAR_AREA,
        &[
            power_w,
            rules.power.efficiency,
            a.flux_w_m2.unwrap_or(solar),
        ],
    );
    let faces = if radiator.two_sided { 2.0 } else { 1.0 };
    let radiator_m2 =
        sums::radiator_area(power_w, rules.power.radiator_k, radiator.emissivity, faces);
    let mass_kg = a
        .mass_kg
        .unwrap_or_else(|| sums::load_mass(rules.mass_kg_per_m3.v, volume));

    let mut out = StationSums {
        population,
        living: living.id.clone(),
        volume_m3: volume,
        gravity_g,
        spin_min_radius_m: r_min,
        spin_rpm_limit: limits.spin_rpm,
        power_w,
        solar_m2,
        radiator_m2,
        radiator_k: rules.power.radiator_k,
        mass_kg,
        mass_given: a.mass_kg.is_some(),
        rule_kg_per_m3: rules.mass_kg_per_m3.v,
        spin: None,
        strength: None,
        escape_m_s: None,
        self_gravity: false,
        self_gravity_m_s: rules.self_gravity.escape_m_s,
        berths: 0.0,
        docks: vec![],
        blocks: blocks(),
    };
    let Some(f) = &a.frame else {
        return out;
    };
    if let Some(r) = f.spin_radius_m {
        let [hz] = run(SPIN_RATE, &[g, r]);
        out.spin = Some(Spin {
            g: gravity_g,
            rpm: hz * 60.0,
            radius_m: r,
        });
        let [need] = run(
            HOOP_STRENGTH,
            &[g, r, rules.hoop.load_over_shell, rules.hoop.safety],
        );
        out.strength = verdict("hoop", need, limits);
    } else if let Some(h) = f.height_m {
        let taper = if f.pyramid { 3.0 } else { 1.0 };
        let [need] = run(TOWER_STRENGTH, &[g, h, rules.tower.safety, taper]);
        out.strength = verdict("tower", need, limits);
    }
    let [v] = run(ESCAPE, &[mass_kg, f.reach_m.max(1.0)]);
    out.escape_m_s = Some(v);
    out.self_gravity = v >= rules.self_gravity.escape_m_s;
    // Berths: by people and trade; each class up gets half as many, and the
    // biggest class taken is the one its ships fit within its size share.
    let bonus = if a.port { rules.docks.port_bonus } else { 1.0 };
    let total = a.berths.unwrap_or_else(|| {
        (population / rules.docks.people_per_berth * bonus)
            .ceil()
            .max(1.0)
    });
    let fits: Vec<&DockClass> = rules
        .docks
        .classes
        .iter()
        .enumerate()
        .filter(|(i, c)| *i == 0 || c.max_ship_m <= f.size_m * rules.docks.size_share)
        .map(|(_, c)| c)
        .collect();
    let mut w = 1.0;
    let weights: Vec<f64> = fits
        .iter()
        .map(|_| {
            let x = w;
            w *= 0.5;
            x
        })
        .collect();
    let wsum: f64 = weights.iter().sum();
    out.berths = total;
    out.docks = fits
        .iter()
        .zip(&weights)
        .enumerate()
        .map(|(i, (c, wi))| Dock {
            id: c.id.clone(),
            name: c.name.clone(),
            max_ship_m: c.max_ship_m,
            count: (total * wi / wsum)
                .round()
                .max(if i == 0 { 1.0 } else { 0.0 }),
        })
        .filter(|d| d.count > 0.0)
        .collect();
    out
}

/// Each figure's block id.
pub fn blocks() -> BTreeMap<&'static str, &'static str> {
    BTreeMap::from([
        ("volume_m3", sums::CREW_VOLUME),
        ("spin_min_radius_m", SPIN_RADIUS),
        ("spin", SPIN_RATE),
        ("strength", HOOP_STRENGTH),
        ("tower", TOWER_STRENGTH),
        ("solar_m2", SOLAR_AREA),
        ("radiator_m2", sums::RADIATOR_AREA),
        ("mass_kg", sums::LOAD_MASS),
        ("escape_m_s", ESCAPE),
    ])
}
