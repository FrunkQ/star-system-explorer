//! A ship built from parts, summed (SS1): the parts palette (base-parts
//! `palette`, with the parts packs hold) and a build recipe
//! (`sse.build/1`, the builder's) give the ship's masses, room, thrust and
//! exhaust, and the ship record every other sum and every flight reads.
//!
//! Nothing here is a law of its own. A part's mass is its own cited figure,
//! the thin-wall block for a tank's wall, its kind's cited row, or the truss
//! rule; a tank's load is its room times the sheet's density
//! (`sse.ship.load_mass`); a shield is its areal mass over the crew rooms'
//! shell (`sse.ship.shield_mass`); engines firing together blend by mass
//! flow (`sse.ship.blended_exhaust`). Stretching a part rescales the figures
//! its scale law names by its shape's volume or area, which is geometry.
//! Where a part sits (placing, drawing) is the builder's; this reads only
//! which parts are in and what each holds.

use crate::sums;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

// The part record itself is `sse.part/1` (crate::part, YD0); the sums
// read it as it stands.
pub use crate::part::{Figure, Part, Scale, Shape};

/// What a part of a kind weighs per unit of one of its own figures.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct KindMass {
    pub kind: String,
    pub per: String,
    pub v: f64,
    #[serde(default)]
    pub unit: String,
    #[serde(default)]
    pub src: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub check: Option<String>,
    #[serde(default)]
    pub why: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StructureAlloy {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<f64>,
    #[serde(default)]
    pub why: String,
}

/// How a truss weighs: a share of its cylinder in the strongest structural
/// alloy flown by the build's year.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StructureRule {
    pub kinds: Vec<String>,
    pub fill: Figure,
    pub ref_alloy: String,
    pub alloys: Vec<StructureAlloy>,
}

/// The palette as the sums read it: parts by id, kind rows, truss rule.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Palette {
    pub parts: BTreeMap<String, Part>,
    pub mass_by_kind: Vec<KindMass>,
    pub structure: Option<StructureRule>,
    /// The eras (years and the tech level each reaches), for a part's year.
    pub eras: Vec<Era>,
}

/// An era of building: its years and the ladder level it reaches.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Era {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub from: Option<i64>,
    #[serde(default)]
    pub to: Option<i64>,
    pub level: i64,
}

impl Palette {
    /// The era a year falls in.
    pub fn era_of(&self, year: i64) -> Option<&Era> {
        self.eras
            .iter()
            .find(|e| e.from.is_none_or(|f| year >= f) && e.to.is_none_or(|t| year <= t))
    }
}

/// The parts and ship rules in a stack: the built-in base-parts and
/// base-ships first, each pack above adding parts by id (a later pack's
/// part of the same id wins) and replacing `ship_design` whole. Layered
/// bottom first over whatever stack it is given, so the settings door can
/// take it over as it stands.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct ShipParts {
    pub palette: Palette,
    pub rules: sums::DesignRules,
    /// SS2: base-ships `station_design` and base-tech's spin and strength
    /// figures, for the station sums (None until a pack gives them).
    pub station: Option<crate::station::StationRules>,
    pub limits: Option<crate::station::StationLimits>,
    /// MG1: base-ships `built_forms`, the kinds of thing too big for the shipyard.
    pub forms: Option<crate::forms::FormRules>,
    /// BM1: base-ships `base_design`, for the base sums.
    pub base: Option<crate::base::BaseRules>,
    /// SN1: sensor kinds by id from the stacked packs' `sensors.kinds`
    /// (base-parts' real instruments, a setting's suites), a later pack's
    /// kind replacing an earlier one of the same id. JSON in sse-sense's
    /// shape: `{id, label, instrument | instruments, range_band?, range_m?}`.
    pub sensor_kinds: BTreeMap<String, Value>,
    /// TV12: what each mix's exhaust is made of, for the light of its engines.
    pub jets: crate::jets::JetRules,
    /// YD0: the pack each part in force comes from (part id to pack id), so
    /// a kept build can pin its parts packs.
    pub from_pack: BTreeMap<String, String>,
    /// YD0: the designs packs carry (`designs`, `sse.design/1`), by id, a
    /// later pack's design of the same id winning.
    pub designs: BTreeMap<String, crate::design::Design>,
    /// Those of them that are craft which really flew: the designs of a pack
    /// that says of itself it is not fiction (`about.fictional: false`).
    pub real: BTreeSet<String>,
}

impl ShipParts {
    /// `stack` is each pack's `provides.other`, bottom first.
    pub fn from_stack<'a>(stack: impl IntoIterator<Item = &'a BTreeMap<String, Value>>) -> Self {
        let mut out = ShipParts::default();
        for other in stack {
            if let Some(p) = other.get("palette") {
                for x in p["parts"].as_array().into_iter().flatten() {
                    if let Ok(part) = serde_json::from_value::<Part>(x.clone()) {
                        out.palette.parts.insert(part.id.clone(), part);
                    }
                }
                if let Ok(k) = serde_json::from_value::<Vec<KindMass>>(p["mass_by_kind"].clone()) {
                    out.palette.mass_by_kind = k;
                }
                if let Ok(s) = serde_json::from_value::<StructureRule>(p["structure"].clone()) {
                    out.palette.structure = Some(s);
                }
                if let Ok(e) = serde_json::from_value::<Vec<Era>>(p["eras"].clone()) {
                    out.palette.eras = e;
                }
                if let Ok(j) = serde_json::from_value::<crate::jets::JetRules>(p["jets"].clone()) {
                    out.jets = j.over(std::mem::take(&mut out.jets));
                }
            }
            // Parts a pack holds as files (`builds.parts`, Sol today's).
            if let Some(b) = other.get("builds") {
                let files: Vec<&str> = match &b["parts"] {
                    Value::String(s) => vec![s.as_str()],
                    Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
                    _ => vec![],
                };
                for f in files {
                    let held = other.get("contents").and_then(|c| c.get(f));
                    for x in held
                        .and_then(|h| h["parts"].as_array())
                        .into_iter()
                        .flatten()
                    {
                        if let Ok(part) = serde_json::from_value::<Part>(x.clone()) {
                            out.palette.parts.insert(part.id.clone(), part);
                        }
                    }
                }
            }
            if let Some(k) = other.get("sensors") {
                for x in k["kinds"].as_array().into_iter().flatten() {
                    if let Some(id) = x["id"].as_str() {
                        out.sensor_kinds.insert(id.to_string(), x.clone());
                    }
                }
            }
            for d in other
                .get("designs")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                if let Ok(d) = crate::design::Design::read(d) {
                    if other.get("about").is_some_and(|a| a["fictional"] == false) {
                        out.real.insert(d.id.clone());
                    } else {
                        out.real.remove(&d.id);
                    }
                    out.designs.insert(d.id.clone(), d);
                }
            }
            if let Some(r) = other.get("ship_design") {
                if let Ok(r) = serde_json::from_value::<sums::DesignRules>(r.clone()) {
                    out.rules = r;
                }
            }
            if let Some(r) = other.get("station_design") {
                if let Ok(r) = serde_json::from_value::<crate::station::StationRules>(r.clone()) {
                    out.station = Some(r);
                }
            }
            if let Some(r) = other.get("built_forms") {
                if let Ok(r) = serde_json::from_value::<crate::forms::FormRules>(r.clone()) {
                    out.forms = Some(r);
                }
            }
            if let Some(r) = other.get("base_design") {
                if let Ok(r) = serde_json::from_value::<crate::base::BaseRules>(r.clone()) {
                    out.base = Some(r);
                }
            }
            if let Some(l) = other
                .get("tech")
                .and_then(crate::station::StationLimits::from_tech)
            {
                out.limits = Some(l);
            }
        }
        out
    }
}

/// The light of each engine of a build that has figures to go by (TV12).
pub fn jets(r: &Recipe, parts: &ShipParts) -> Vec<crate::jets::Jet> {
    r.parts
        .iter()
        .filter_map(|b| {
            let p = parts
                .palette
                .parts
                .get(&b.part)
                .filter(|p| p.kind == "engine")?;
            let p = as_built(p, b);
            let fig = |k: &str| p.figures.get(k).map(|x| x.v);
            let (thrust, km_s) = match &b.drive {
                Some(d) => (d.thrust_n, d.exhaust_km_s),
                None => (fig("thrust_n")?, fig("exhaust_km_s")?),
            };
            crate::jets::shine(&b.key, &p, thrust, km_s * 1000.0, &parts.jets)
        })
        .collect()
}

/// The ship parts in force (the settings door, SD2): base-parts' palette
/// and base-ships' rules as the floor, each loaded pack layered above. A
/// part, a held part file or the ship rules that do not read refuse the
/// pack that carries them, by name, instead of dropping out unseen.
impl sse_physics::Settings for ShipParts {
    const KEY: &'static str = "palette";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let mut layers: Vec<BTreeMap<String, Value>> = stack.iter().map(layer_of).collect();
        // Figures the big things take from the sheet, from the one in force.
        for f in layers.iter_mut().filter_map(|l| l.get_mut("built_forms")) {
            if sse_reference::refs::has_refs(f) {
                sse_reference::refs::resolve_refs(f, &sse_reference::refs::sheet_of(stack))?;
            }
        }
        for (m, l) in stack.iter().zip(&layers) {
            check(l).map_err(|e| format!("{}: {e}", m.id))?;
        }
        let mut out = ShipParts::from_stack(layers.iter());
        for (m, l) in stack.iter().zip(&layers) {
            for id in part_ids(l) {
                out.from_pack.insert(id, m.id.clone());
            }
        }
        Ok(out)
    }
}

/// The keys of a pack's `provides.other` the ship sums read, as JSON: the
/// palette, the ship and station rules, the setting's technology (station
/// spin and strength limits), and the held part files `builds.parts` names.
pub fn layer_of(m: &sse_pack::PackManifest) -> BTreeMap<String, Value> {
    let o = &m.provides.other;
    let mut out = BTreeMap::new();
    for k in [
        "palette",
        "ship_design",
        "builds",
        "station_design",
        "built_forms",
        "base_design",
        "tech",
        "sensors",
        "designs",
        "about",
    ] {
        if let Some(v) = o.get(k).and_then(|v| serde_json::to_value(v).ok()) {
            out.insert(k.to_string(), v);
        }
    }
    let files = held_files(&out);
    if let Some(sse_core::cbor::Value::Map(held)) = o.get("contents") {
        let mut c = serde_json::Map::new();
        for (name, v) in held {
            if files.iter().any(|f| f == name) {
                if let Ok(j) = serde_json::to_value(v) {
                    c.insert(name.clone(), j);
                }
            }
        }
        out.insert("contents".into(), Value::Object(c));
    }
    out
}

/// Caps on what one pack carries (Yard design section 9.1; Sol today holds
/// about 1,230 parts, so the parts cap sits above the design's 500).
pub const MAX_PARTS: usize = 5000;
pub const MAX_DESIGNS: usize = 500;

/// The ids of the parts one pack's layer holds, in its palette and its held files.
fn part_ids(other: &BTreeMap<String, Value>) -> Vec<String> {
    let mut lists: Vec<&Value> = vec![];
    if let Some(p) = other.get("palette") {
        lists.push(&p["parts"]);
    }
    for f in held_files(other) {
        if let Some(h) = other.get("contents").and_then(|c| c.get(&f)) {
            lists.push(&h["parts"]);
        }
    }
    lists
        .into_iter()
        .filter_map(Value::as_array)
        .flatten()
        .filter_map(|x| x["id"].as_str().map(String::from))
        .collect()
}

impl ShipParts {
    /// The packs a build's parts come from, bottom of the stack first.
    pub fn packs_of(&self, r: &Recipe) -> Vec<String> {
        let mut out: Vec<String> = vec![];
        for b in &r.parts {
            if let Some(p) = self.from_pack.get(&b.part) {
                if !out.contains(p) {
                    out.push(p.clone());
                }
            }
        }
        out
    }
}

fn held_files(other: &BTreeMap<String, Value>) -> Vec<String> {
    match other.get("builds").map(|b| &b["parts"]) {
        Some(Value::String(s)) => vec![s.clone()],
        Some(Value::Array(a)) => a
            .iter()
            .filter_map(|x| x.as_str().map(String::from))
            .collect(),
        _ => vec![],
    }
}

/// Every part, held part file, ship and station rule block in one pack's
/// layer reads.
fn check(other: &BTreeMap<String, Value>) -> Result<(), String> {
    let part = |x: &Value, at: &str| Part::read(x).map(|_| ()).map_err(|e| format!("{at}: {e}"));
    if part_ids(other).len() > MAX_PARTS {
        return Err(format!("a pack holds at most {MAX_PARTS} parts"));
    }
    if let Some(p) = other.get("palette") {
        for x in p["parts"].as_array().into_iter().flatten() {
            part(x, "palette part")?;
        }
    }
    for f in held_files(other) {
        // A pack read unbundled (its pack.json alone) holds no files: there
        // is nothing to read, as before; only what it does hold must read.
        let held = other.get("contents").and_then(|c| c.get(&f));
        for x in held
            .and_then(|h| h["parts"].as_array())
            .into_iter()
            .flatten()
        {
            part(x, &format!("{f} part"))?;
        }
    }
    if let Some(d) = other.get("designs") {
        let list = d.as_array().ok_or("designs must be a list")?;
        if list.len() > MAX_DESIGNS {
            return Err(format!("a pack carries at most {MAX_DESIGNS} designs"));
        }
        for x in list {
            crate::design::Design::read(x)
                .map_err(|e| format!("design {}: {e}", x["id"].as_str().unwrap_or("?")))?;
        }
    }
    if let Some(r) = other.get("built_forms") {
        serde_json::from_value::<crate::forms::FormRules>(r.clone())
            .map_err(|e| format!("built_forms: {e}"))?;
    }
    if let Some(r) = other.get("station_design") {
        serde_json::from_value::<crate::station::StationRules>(r.clone())
            .map_err(|e| format!("station_design: {e}"))?;
    }
    if let Some(r) = other.get("base_design") {
        serde_json::from_value::<crate::base::BaseRules>(r.clone())
            .map_err(|e| format!("base_design: {e}"))?;
    }
    if let Some(r) = other.get("ship_design") {
        serde_json::from_value::<sums::DesignRules>(r.clone())
            .map_err(|e| format!("ship_design: {e}"))?;
    }
    Ok(())
}

/// A drive stated by the record a part came from, until its own is read.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StatedDrive {
    pub thrust_n: f64,
    pub exhaust_km_s: f64,
    #[serde(default)]
    pub src: String,
}

/// One part of a build, as much of it as the sums read.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BuiltPart {
    pub key: String,
    pub part: String,
    #[serde(default)]
    pub length_m: Option<f64>,
    #[serde(default)]
    pub radius_m: Option<f64>,
    /// How wide its stern and nose are, as shares of its radius (0 a point,
    /// 1 full width), on a part whose scale allows a taper.
    #[serde(default)]
    pub ends: Option<[f64; 2]>,
    #[serde(default)]
    pub on: Option<String>,
    /// Where on its carrier: `front` (when missing) and `behind` are in line
    /// with it, the rest are on its sides.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place: Option<String>,
    #[serde(default)]
    pub mass_in: Option<String>,
    #[serde(default)]
    pub fuel: Option<String>,
    #[serde(default)]
    pub drive: Option<StatedDrive>,
    /// A door craft can go through (renderer doors.ts): its size and place are
    /// the picture's; here it is what a state may open or shut.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub door: Option<serde_json::Value>,
    /// What a room's first wall carries, over what its part says: a `gate` is
    /// such a door too.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opening: Option<String>,
    /// Whether its door, or gate, stands shut as built.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shut: Option<bool>,
    /// Whether its door opens by itself for a craft that comes to dock or park
    /// (when missing, it does).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub visitors: Option<bool>,
    /// Just where on its carrier it sits (LA1, [`crate::figures`]).
    #[serde(flatten, default, skip_serializing)]
    pub at: Option<At>,
}

/// A part's place on its carrier, as the builder writes it: how far out and
/// round on the clock, how far along, and how it is turned.
#[derive(Clone, PartialEq, Debug, Default, Deserialize)]
#[serde(default)]
pub struct At {
    pub ring_m: f64,
    pub clock_deg: f64,
    pub along: Option<f64>,
    pub out_m: f64,
    pub sink_m: f64,
    pub turn_deg: f64,
    pub flip: bool,
    /// The carrier's port it is at.
    pub point: Option<String>,
}

/// How a door stands in a state.
pub const DOOR_POSES: &[&str] = &["open", "shut"];

/// A build recipe (`sse.build/1`), as much of it as the sums read.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Recipe {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub parts: Vec<BuiltPart>,
    #[serde(default)]
    pub fuels: Vec<String>,
    #[serde(default)]
    pub crew: Option<u32>,
    #[serde(default)]
    pub cargo_t: Option<f64>,
    #[serde(default)]
    pub structure_t: Option<f64>,
    #[serde(default)]
    pub shield_g_cm2: Option<f64>,
}

/// A structural alloy as the sheet gives it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Alloy {
    pub name: String,
    pub density: f64,
    #[serde(default)]
    pub tensile: Option<f64>,
    #[serde(default)]
    pub yield_strength: Option<f64>,
}

/// What the sums read from the master data sheet.
pub struct Sheet<'a> {
    pub stores: &'a sums::Stores,
    pub alloys: &'a dyn Fn(&str) -> Option<Alloy>,
}

/// Shape factor of the tank wall: a long cylinder (the thin-wall block's
/// upper end; a sphere is 1.5). The palette's tanks are cylinders about two
/// widths long with domed ends, weighed as long cylinders: heavier than
/// their real shape, never lighter. Fudge register F-CM14c-wall-shape.
pub const TANK_SHAPE_FACTOR: f64 = 2.0;

/// The shape's volume: a lathe frustum by frustum, a box or panel as length
/// times span times twice its radius, a dish or truss none.
pub fn shape_volume(s: &Shape) -> f64 {
    if let Some(solids) = &s.solids {
        return solids
            .iter()
            .map(|b| solid_size(b, s.length_m, s.radius_m).0)
            .sum();
    }
    match s.hint.as_str() {
        "lathe" => {
            let prof = profile(s);
            let mut v = 0.0;
            for w in prof.windows(2) {
                let (r0, r1) = (w[0][1] * s.radius_m, w[1][1] * s.radius_m);
                v += core::f64::consts::PI / 3.0
                    * (w[1][0] - w[0][0])
                    * s.length_m
                    * (r0 * r0 + r0 * r1 + r1 * r1);
            }
            v
        }
        "box" | "panel" => s.length_m * s.span_m.unwrap_or(2.0 * s.radius_m) * 2.0 * s.radius_m,
        _ => 0.0,
    }
}

/// The shape's outer area: a lathe's side and ends, a panel's or dish's two
/// faces, a box's six.
pub fn shape_area(s: &Shape) -> f64 {
    if let Some(solids) = &s.solids {
        return solids
            .iter()
            .map(|b| solid_size(b, s.length_m, s.radius_m).1)
            .sum();
    }
    let span = s.span_m.unwrap_or(2.0 * s.radius_m);
    match s.hint.as_str() {
        "lathe" => {
            let prof = profile(s);
            let mut a = 0.0;
            for w in prof.windows(2) {
                let (r0, r1) = (w[0][1] * s.radius_m, w[1][1] * s.radius_m);
                let h = (w[1][0] - w[0][0]) * s.length_m;
                a += core::f64::consts::PI * (r0 + r1) * sse_core::math::hypot(h, r1 - r0);
            }
            let first = prof[0][1];
            let last = prof[prof.len() - 1][1];
            a + core::f64::consts::PI * s.radius_m * s.radius_m * (first * first + last * last)
        }
        "panel" | "dish" => 2.0 * s.length_m * span,
        _ => 2.0 * (s.length_m * span + s.length_m * 2.0 * s.radius_m + span * 2.0 * s.radius_m),
    }
}

/// A flat-sided body's volume and outer area: between two outlines the volume
/// is the end areas and four times the middle one over six (exact where walls
/// run straight), the walls their own four-sided faces.
// plumbing: the volume and area of a prism between outlines (geometry)
fn solid_size(b: &crate::part::Solid, length_m: f64, radius_m: f64) -> (f64, f64) {
    let area = |c: &[[f64; 2]]| {
        let n = c.len();
        0.5 * (0..n)
            .map(|i| c[i][0] * c[(i + 1) % n][1] - c[(i + 1) % n][0] * c[i][1])
            .sum::<f64>()
            * radius_m
            * radius_m
    };
    let (mut v, mut a) = (0.0, 0.0);
    for w in b.stations.windows(2) {
        let h = (w[1].at - w[0].at) * length_m;
        let mid: Vec<[f64; 2]> = w[0]
            .corners
            .iter()
            .zip(&w[1].corners)
            .map(|(p, q)| [0.5 * (p[0] + q[0]), 0.5 * (p[1] + q[1])])
            .collect();
        v += h / 6.0 * (area(&w[0].corners) + 4.0 * area(&mid) + area(&w[1].corners));
        let n = mid.len();
        for i in 0..n {
            let j = (i + 1) % n;
            let at = |s: usize, k: usize| {
                let c = w[s].corners[k];
                [h * s as f64, c[0] * radius_m, c[1] * radius_m]
            };
            // Half the cross product of its diagonals.
            let (p, q) = (at(0, i), at(1, j));
            let (r, t) = (at(0, j), at(1, i));
            let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
            let e = [t[0] - r[0], t[1] - r[1], t[2] - r[2]];
            let x = [
                d[1] * e[2] - d[2] * e[1],
                d[2] * e[0] - d[0] * e[2],
                d[0] * e[1] - d[1] * e[0],
            ];
            a += 0.5 * sse_core::math::sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]);
        }
    }
    for end in [b.stations.first(), b.stations.last()]
        .into_iter()
        .flatten()
    {
        a += area(&end.corners);
    }
    (v, a)
}

fn profile(s: &Shape) -> Vec<[f64; 2]> {
    match &s.profile {
        Some(p) if p.len() >= 2 => p.clone(),
        _ => vec![[0.0, 1.0], [1.0, 1.0]],
    }
}

/// A part stretched, widened and tapered to the build's size: the figures its scale
/// law names follow the shape's volume or area. A measure the part does not
/// allow is left as it is (the builder says so).
pub fn as_built(p: &Part, b: &BuiltPart) -> Part {
    let length = if p.scale.stretch {
        b.length_m.unwrap_or(p.shape.length_m)
    } else {
        p.shape.length_m
    };
    let radius = if p.scale.widen {
        b.radius_m.unwrap_or(p.shape.radius_m)
    } else {
        p.shape.radius_m
    };
    let ends = b
        .ends
        .filter(|e| p.scale.taper && e.iter().all(|x| x.is_finite()))
        .map(|[a, z]| [a.clamp(0.0, 1.0), z.clamp(0.0, 1.0)])
        .filter(|[a, z]| a + z > 0.0);
    if length == p.shape.length_m && radius == p.shape.radius_m && ends.is_none() {
        return p.clone();
    }
    let mut shape = p.shape.clone();
    shape.length_m = length;
    shape.radius_m = radius;
    if let Some([a, z]) = ends {
        shape.profile = Some(vec![[0.0, a], [1.0, z]]);
    }
    if let Some(sp) = p.shape.span_m {
        shape.span_m = Some(sp * radius / p.shape.radius_m);
    }
    let kv = shape_volume(&shape) / shape_volume(&p.shape).max(1e-12);
    let ka = shape_area(&shape) / shape_area(&p.shape).max(1e-12);
    let mut q = p.clone();
    for (list, k) in [(&p.scale.with_volume, kv), (&p.scale.with_area, ka)] {
        for id in list {
            if let Some(f) = q.figures.get_mut(id) {
                f.v *= k;
                f.mark = "derived".into();
                f.src = p.scale.src.clone();
            }
        }
    }
    q.shape = shape;
    q
}

/// Where a part's mass came from, for the builder to say in words.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "how", rename_all = "snake_case")]
pub enum MassFrom {
    /// Its own figure.
    Own { kg: f64, figure: Figure },
    /// Inside another placed part's own figure.
    Inside { within: String },
    /// A tank's wall by the thin-wall block.
    Wall {
        kg: f64,
        pressure_pa: f64,
        material: String,
        stress_pa: f64,
        block: String,
        counted: bool,
    },
    /// Its kind's row times one of its figures.
    Kind {
        kg: f64,
        row: KindMass,
        counted: bool,
    },
    /// The truss rule.
    Truss {
        kg: f64,
        kg_m3: f64,
        share: f64,
        alloy: String,
        alloy_why: String,
        fill_why: String,
        counted: bool,
    },
    /// Nothing gives it a mass yet.
    None,
}

/// A thing the sum could not count, for the builder to say in words.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "why", rename_all = "snake_case")]
pub enum Gap {
    /// A part not on the palette (a pack not loaded).
    NotOnPalette { key: String, part: String },
    /// Clipped to a part not before it in the build.
    NoCarrier { key: String, on: String },
    /// A tank of a fuel the sheet cannot size.
    UnsizedFuel { part: String, fuel: String },
    /// An engine whose push the record it came from states.
    StatedDrive { part: String, src: String },
    /// An engine whose record gives no thrust.
    NoThrust { part: String },
    /// Structure carried over from a catalogue record.
    CarriedStructure { t: f64 },
    /// Parts with no mass yet.
    NoMass { parts: Vec<String> },
    /// Tech drives whose figures are the setting's advance.
    Advances { advances: Vec<String> },
    /// A part needs a store of `needs` (a reactant line of its mix, or what
    /// it runs on) and no store in the build holds it (YD18, design 18.4
    /// fixes 3 and 4).
    NoStore { part: String, needs: String },
    /// Stores need power all the time to keep their load, more than the
    /// build makes.
    KeepPower { need_w: f64, made_w: f64 },
}

/// A part that draws on a store as it runs, and how long what is held lasts
/// at full (YD18, design 18.4 fix 2).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Running {
    pub key: String,
    pub part: String,
    pub mix: String,
    pub kg_s: f64,
    pub when: String,
    /// Kilograms the build's stores hold of it.
    pub held_kg: f64,
    /// Held over the rate, seconds; none with no rate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub endurance_s: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draw_w: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heat_w: Option<f64>,
}

/// A build's sums.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Totals {
    pub dry_t: f64,
    pub propellant_t: f64,
    pub tank_m3: BTreeMap<String, f64>,
    pub habitat_m3: f64,
    pub cargo_m3: f64,
    pub radiator_m2: f64,
    pub solar_m2: f64,
    pub electric_w: f64,
    pub thrust_n: f64,
    pub exhaust_km_s: f64,
    pub crew_area_m2: f64,
    pub shield_t: f64,
    pub unmassed: Vec<String>,
    pub mass_from: BTreeMap<String, MassFrom>,
    pub gaps: Vec<Gap>,
    /// The truss's mass per cubic metre in the build's year, when the sheet
    /// has the alloys.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub truss_kg_m3: Option<f64>,
    /// SN1: the sensors its sensor parts carry, by kind.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sensors: Vec<crate::SensorMount>,
    /// What the stores hold, kilograms by sheet row or mix id (YD18).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub held_kg: BTreeMap<String, f64>,
    /// Power the stores need all the time to keep their load, W.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub keep_w: f64,
    /// Parts that draw on a store as they run.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub running: Vec<Running>,
}

fn is_zero(v: &f64) -> bool {
    *v == 0.0
}

fn own_kg(p: &Part) -> Option<(f64, Figure)> {
    let f = &p.figures;
    if let Some(x) = f.get("dry_t") {
        return Some((x.v * 1000.0, x.clone()));
    }
    if let Some(x) = f.get("mass_t") {
        return Some((x.v * 1000.0, x.clone()));
    }
    f.get("mass_kg").map(|x| (x.v, x.clone()))
}

/// Density of a fuel as stored, from its parts by mass.
pub fn fuel_density(stores: &sums::Stores, fuel: &str) -> Option<f64> {
    let parts = stores.get(fuel).filter(|p| !p.is_empty())?;
    let specific: f64 = parts.iter().map(|x| x.share / x.kg_m3).sum();
    (specific > 0.0).then(|| 1.0 / specific)
}

/// The truss rule in a year: (kg per m³ of cylinder, share, alloy name, why).
fn truss_in(rule: &StructureRule, sheet: &Sheet, year: f64) -> Option<(f64, f64, String, String)> {
    let r = (sheet.alloys)(&rule.ref_alloy)?;
    let ry = r.yield_strength?;
    let mut best: Option<(&StructureAlloy, Alloy)> = None;
    for a in &rule.alloys {
        if a.from.is_some_and(|f| f > year) {
            continue;
        }
        let Some(al) = (sheet.alloys)(&a.id) else {
            continue;
        };
        let Some(y) = al.yield_strength else { continue };
        let worse = best.as_ref().is_some_and(|(_, b)| {
            b.density / b.yield_strength.unwrap_or(f64::INFINITY) <= al.density / y
        });
        if !worse {
            best = Some((a, al));
        }
    }
    let (a, al) = best?;
    let share = rule.fill.v * (ry / al.yield_strength?);
    Some((share * al.density, share, al.name.clone(), a.why.clone()))
}

/// The allowed wall stress: the lower of strength over the ultimate factor
/// and yield over the yield factor.
fn allowed_stress(a: &Alloy, ultimate: f64, yield_f: f64) -> Option<f64> {
    let u = a.tensile.map(|u| u / ultimate).unwrap_or(f64::INFINITY);
    let y = a
        .yield_strength
        .map(|y| y / yield_f)
        .unwrap_or(f64::INFINITY);
    let m = u.min(y);
    (m.is_finite() && m > 0.0).then_some(m)
}

/// Sum a build: each part in recipe order whose palette part exists and
/// whose carrier is in before it.
pub fn totals(r: &Recipe, palette: &Palette, sheet: &Sheet, year: f64) -> Totals {
    let mut t = Totals {
        dry_t: 0.0,
        propellant_t: 0.0,
        tank_m3: BTreeMap::new(),
        habitat_m3: 0.0,
        cargo_m3: 0.0,
        radiator_m2: 0.0,
        solar_m2: 0.0,
        electric_w: 0.0,
        thrust_n: 0.0,
        exhaust_km_s: 0.0,
        crew_area_m2: 0.0,
        shield_t: 0.0,
        unmassed: vec![],
        mass_from: BTreeMap::new(),
        gaps: vec![],
        truss_kg_m3: None,
        sensors: vec![],
        held_kg: BTreeMap::new(),
        keep_w: 0.0,
        running: vec![],
    };
    let fuel0 = r
        .fuels
        .first()
        .cloned()
        .unwrap_or_else(|| "propellant".into());
    let carried = r.structure_t.is_some_and(|s| s > 0.0);
    let truss = palette
        .structure
        .as_ref()
        .and_then(|rule| truss_in(rule, sheet, year).map(|x| (rule, x)));
    t.truss_kg_m3 = truss.as_ref().map(|(_, x)| x.0);
    // Placed parts in order, as the builder places them.
    let mut placed: Vec<(&BuiltPart, Part)> = vec![];
    for b in &r.parts {
        let Some(p) = palette.parts.get(&b.part) else {
            t.gaps.push(Gap::NotOnPalette {
                key: b.key.clone(),
                part: b.part.clone(),
            });
            continue;
        };
        if let Some(on) = &b.on {
            if !placed.iter().any(|(x, _)| &x.key == on) {
                t.gaps.push(Gap::NoCarrier {
                    key: b.key.clone(),
                    on: on.clone(),
                });
                continue;
            }
        }
        if let Some(k) = p.does.as_ref().and_then(|d| d.sense.as_ref()) {
            crate::SensorMount::add(&mut t.sensors, k);
        }
        placed.push((b, as_built(p, b)));
    }
    let mut engines: Vec<(f64, f64)> = vec![];
    let mut no_mass: Vec<String> = vec![];
    let mut advances: Vec<String> = vec![];
    for (b, p) in &placed {
        let f = &p.figures;
        let within = b
            .mass_in
            .as_ref()
            .and_then(|k| placed.iter().find(|(x, _)| &x.key == k))
            .filter(|(_, q)| own_kg(q).is_some());
        let from = if let Some((w, _)) = within {
            MassFrom::Inside {
                within: w.key.clone(),
            }
        } else if let Some((kg, fig)) = own_kg(p) {
            t.dry_t += kg / 1000.0;
            MassFrom::Own { kg, figure: fig }
        } else if let Some(w) = wall(p, sheet) {
            if !carried {
                t.dry_t += w.0 / 1000.0;
            }
            MassFrom::Wall {
                kg: w.0,
                pressure_pa: w.1,
                material: w.2,
                stress_pa: w.3,
                block: sums::tank_wall_block(),
                counted: !carried,
            }
        } else if let Some((row, per)) = palette.mass_by_kind.iter().find_map(|row| {
            (row.kind == p.kind)
                .then(|| f.get(&row.per).map(|x| x.v))
                .flatten()
                .filter(|v| *v > 0.0)
                .map(|v| (row, v))
        }) {
            let kg = row.v * per;
            if !carried {
                t.dry_t += kg / 1000.0;
            }
            MassFrom::Kind {
                kg,
                row: row.clone(),
                counted: !carried,
            }
        } else if let Some((rule, (kg_m3, share, alloy, why))) = truss
            .as_ref()
            .filter(|(rule, _)| rule.kinds.contains(&p.kind))
        {
            let kg = kg_m3
                * core::f64::consts::PI
                * p.shape.radius_m
                * p.shape.radius_m
                * p.shape.length_m;
            if !carried {
                t.dry_t += kg / 1000.0;
            }
            MassFrom::Truss {
                kg,
                kg_m3: *kg_m3,
                share: *share,
                alloy: alloy.clone(),
                alloy_why: why.clone(),
                fill_why: rule.fill.why.clone().unwrap_or_default(),
                counted: !carried,
            }
        } else {
            no_mass.push(p.name.clone());
            MassFrom::None
        };
        t.mass_from.insert(b.key.clone(), from);
        if let Some(x) = f.get("propellant_t") {
            t.propellant_t += x.v;
        }
        let vol = f.get("volume_m3").map(|x| x.v).unwrap_or(0.0);
        match p.kind.as_str() {
            "tank" | "store" => {
                let holds = p.holds.as_ref();
                let fuel = b
                    .fuel
                    .clone()
                    .or_else(|| holds.map(|h| h.of.clone()))
                    .unwrap_or_else(|| fuel0.clone());
                *t.tank_m3.entry(fuel.clone()).or_insert(0.0) += vol;
                let kg = holds.and_then(|h| h.kg).or_else(|| {
                    fuel_density(sheet.stores, &fuel).map(|rho| sums::load_mass(rho, vol))
                });
                match kg {
                    Some(kg) => {
                        t.propellant_t += kg / 1000.0;
                        *t.held_kg.entry(fuel).or_insert(0.0) += kg;
                    }
                    None => t.gaps.push(Gap::UnsizedFuel {
                        part: p.name.clone(),
                        fuel,
                    }),
                }
                if let Some(k) = holds.and_then(|h| h.keep.as_ref()) {
                    t.keep_w += k.power_w;
                }
            }
            "habitat" => {
                t.habitat_m3 += vol;
                t.crew_area_m2 += shape_area(&p.shape);
            }
            "pod" => t.cargo_m3 += vol,
            "radiator" => t.radiator_m2 += f.get("area_m2").map(|x| x.v).unwrap_or(0.0),
            "solar" => t.solar_m2 += f.get("area_m2").map(|x| x.v).unwrap_or(0.0),
            _ => {}
        }
        t.electric_w += f
            .get("electric_w")
            .or(f.get("electric_w_at_1_au"))
            .map(|x| x.v)
            .unwrap_or(0.0);
        if p.kind == "engine" {
            if let Some(d) = &b.drive {
                engines.push((d.thrust_n, d.exhaust_km_s * 1000.0));
                t.gaps.push(Gap::StatedDrive {
                    part: p.name.clone(),
                    src: d.src.clone(),
                });
            } else if let Some(a) = &p.advance {
                advances.push(a.clone());
            } else if let (Some(th), Some(ve)) = (f.get("thrust_n"), f.get("exhaust_km_s")) {
                engines.push((th.v, ve.v * 1000.0));
            } else {
                t.gaps.push(Gap::NoThrust {
                    part: p.name.clone(),
                });
            }
        }
    }
    // What each part needs from a store (design 18.4 fixes 2 to 4): an
    // engine's mix and what it carries, line by line, and what any part
    // runs on. A store reaches a need when it holds the line's row or the
    // whole mix (a premixed tank). Routing along the mounts' named lines
    // comes with the pick and place (YD12); here a store in the build
    // reaches every part.
    let reference = crate::mix::sheet();
    // What the stores hold, with a one-line mix's own row (a tank of the
    // mix `hydrogen` holds the row h2). A mix stored apart in one store (a
    // trap of `antimatter`) holds that mix, not each of its reactants.
    let mut held: Vec<String> = vec![];
    for id in t.held_kg.keys().chain(t.tank_m3.keys()) {
        let own = crate::mix::lines(&reference, id, &[]);
        let own = if own.len() == 1 { own } else { vec![] };
        for n in std::iter::once(id.clone()).chain(own) {
            if !held.contains(&n) {
                held.push(n);
            }
        }
    }
    let holds_any = |ids: &[&str]| ids.iter().any(|i| held.iter().any(|h| h == i));
    let mut needs: Vec<(String, String)> = vec![];
    for (b, p) in &placed {
        if p.kind == "engine" && b.drive.is_none() {
            if let Some(m) = &p.mix {
                // A solid core is loaded once and stays in its engine: one that says it holds its mix needs no store of it.
                let loaded = match &p.holds {
                    Some(h) if h.of == *m => crate::mix::lines(&reference, m, &[]),
                    _ => vec![],
                };
                for line in crate::mix::lines(&reference, m, &p.carries) {
                    if !loaded.contains(&line) && !holds_any(&[&line, m]) {
                        needs.push((p.name.clone(), line));
                    }
                }
            }
        }
        for r in &p.runs_on {
            let lines = crate::mix::lines(&reference, &r.mix, &[]);
            let held: f64 = std::iter::once(r.mix.as_str())
                .chain(lines.iter().map(String::as_str))
                .filter_map(|i| t.held_kg.get(i))
                .sum();
            let endurance_s = (r.kg_s > 0.0 && held > 0.0).then(|| held / r.kg_s);
            t.running.push(Running {
                key: b.key.clone(),
                part: p.name.clone(),
                mix: r.mix.clone(),
                kg_s: r.kg_s,
                when: r.when.clone(),
                held_kg: held,
                endurance_s,
                draw_w: r.draw_w,
                heat_w: r.heat_w,
            });
            let lines = if lines.is_empty() {
                vec![r.mix.clone()]
            } else {
                lines
            };
            for line in lines {
                if !holds_any(&[&line, &r.mix]) {
                    needs.push((p.name.clone(), line));
                }
            }
        }
    }
    for (part, need) in needs {
        let g = Gap::NoStore { part, needs: need };
        if !t.gaps.contains(&g) {
            t.gaps.push(g);
        }
    }
    if t.keep_w > t.electric_w {
        t.gaps.push(Gap::KeepPower {
            need_w: t.keep_w,
            made_w: t.electric_w,
        });
    }
    let (thrust, ve) = sums::blend(engines);
    t.thrust_n = thrust;
    t.exhaust_km_s = ve / 1000.0;
    if let Some(s) = r.structure_t.filter(|s| *s > 0.0) {
        t.dry_t += s;
        t.gaps.push(Gap::CarriedStructure { t: s });
    }
    if let Some(g) = r.shield_g_cm2.filter(|g| *g > 0.0) {
        t.shield_t = sums::shield_mass(g * 10.0, t.crew_area_m2) / 1000.0;
        t.dry_t += t.shield_t;
    }
    if !no_mass.is_empty() && !carried {
        let mut seen = vec![];
        for n in no_mass {
            if !seen.contains(&n) {
                seen.push(n);
            }
        }
        t.unmassed = seen.clone();
        t.gaps.push(Gap::NoMass { parts: seen });
    }
    if !advances.is_empty() {
        let mut seen: Vec<String> = vec![];
        for a in advances {
            if !seen.contains(&a) {
                seen.push(a);
            }
        }
        t.gaps.push(Gap::Advances { advances: seen });
    }
    t
}

/// A tank's wall by the thin-wall block: (kg, pressure, material, stress).
fn wall(p: &Part, sheet: &Sheet) -> Option<(f64, f64, String, f64)> {
    if p.kind != "tank" {
        return None;
    }
    let mat = p.wall_material.as_ref()?;
    let f = &p.figures;
    let (v, pr, u, y) = (
        f.get("volume_m3")?.v,
        f.get("design_pressure_pa")?.v,
        f.get("ultimate_factor")?.v,
        f.get("yield_factor")?.v,
    );
    if v <= 0.0 || pr <= 0.0 || u <= 0.0 || y <= 0.0 {
        return None;
    }
    let a = (sheet.alloys)(mat)?;
    let s = allowed_stress(&a, u, y)?;
    if a.density <= 0.0 {
        return None;
    }
    let kg = sums::tank_wall(pr, v, a.density, s, TANK_SHAPE_FACTOR);
    (kg.is_finite() && kg >= 0.0).then_some((kg, pr, a.name, s))
}

/// The build as the ship record every flight and sum reads: masses from
/// the totals, push from the thrust over the whole mass, and what it can
/// keep up from its fuel, radiators and frame (`endurance`).
pub fn record(
    r: &Recipe,
    t: &Totals,
    palette: &Palette,
    rules: &sums::DesignRules,
    stores: &sums::Stores,
) -> crate::Ship {
    let dry = (t.dry_t + r.cargo_t.unwrap_or(0.0)).max(1e-3);
    let wet = (dry + t.propellant_t).max(dry);
    let accel = sums::thrust_to_weight(t.thrust_n, wet * 1000.0);
    let mut v = serde_json::json!({
        "name": r.name, "accel_g": accel,
        "exhaust_km_s": t.exhaust_km_s, "wet_t": wet, "dry_t": dry,
    });
    if !r.fuels.is_empty() {
        v["fuels"] = r.fuels.clone().into();
    }
    if let Some(c) = r.crew {
        v["crew"] = c.into();
    }
    if let Some(c) = r.cargo_t {
        v["cargo_t"] = c.into();
    }
    if let Some(g) = r.shield_g_cm2.filter(|g| *g > 0.0) {
        v["shield_g_cm2"] = g.into();
    }
    if !t.sensors.is_empty() {
        v["sensors"] = serde_json::to_value(&t.sensors).expect("plain");
    }
    let mut ship: crate::Ship = serde_json::from_value(v).expect("a ship record");
    if r.crew == Some(0) {
        if let Some(f) = crate::endurance::frame_limit(r, t, palette, rules, stores) {
            ship.g_limit = f.g;
        }
    }
    // Asked last: the push she is flown at is held to the limit above.
    ship.sustained = crate::endurance::short_of_long(&ship, t, rules, stores).is_none();
    ship
}
