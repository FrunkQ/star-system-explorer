//! MG1: the shapes of things too big for the shipyard: a space elevator, a
//! ring round a star, a mirror or a sunshade by a world. One mechanism for
//! all of them. A pack's `built_forms` says what kinds there are, what each
//! is made of and which figures may be set (`base-ships`); the record keeps
//! only the kind and the figures the GM set; everything else is worked out
//! here each time it is read: the parts in metres where they stand, what the
//! shape needs to hold together, and what it does to light.
//!
//! A shape is made of a few kinds of part: a cable, a band, panels on a ring,
//! a sheet, a shell round a star, a ball, a mirror cap and an engine. A new
//! kind of thing is a new list of parts in a pack, not a new branch in a
//! screen: every view draws the parts.
//!
//! Every physical figure comes out of a flow that starts when a built thing
//! is worked out (`built.worked`), so its blocks can be read, changed and
//! told when to run like any other chain. What is Rust here is geometry.
//! A structure's own `runs` says when it does anything at all.

use crate::ground::{self, Belt, Ground, GroundRules, Lie, BELTS, STRETCH};
use crate::station::{StationLimits, Strength};
use crate::sums::run;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sse_core::cbor::Value as Fact;
use sse_core::predicate::{as_num, Predicate, Said, Subject};
use sse_core::time::Seconds;
use sse_physics::starts::{self, ById};
use std::collections::BTreeMap;

/// Where something circling in a given time sits.
pub const SEMI_MAJOR_AXIS: &str = "sse.orbit.semi_major_axis_from_period";
/// How long once round takes.
pub const PERIOD: &str = "sse.orbit.period";
/// A world's hold against what it goes round.
pub const HILL_RADIUS: &str = "sse.orbit.hill_radius";
/// What a body pulls with at a distance.
pub const PULL: &str = "sse.planet.surface_gravity";
/// How much of one disc another covers.
pub const DISC_OVERLAP: &str = "sse.shade.disc_overlap";
/// How much of a star's face a band across it hides.
pub const STRIP_OVERLAP: &str = "sse.shade.strip_overlap";

/// base-ships `built_forms`: the kinds of big thing there are.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct FormRules {
    #[serde(default)]
    pub about: String,
    /// How ground people live on is made, where a kind has any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ground: Option<GroundRules>,
    pub types: Vec<FormType>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FormType {
    pub id: String,
    pub name: String,
    /// What it stands by: "star", "world" or "any".
    pub on: String,
    /// One line on what it is.
    pub what: String,
    /// What it is made of, each a shape this module knows.
    pub parts: Vec<PartKind>,
    /// The figures a GM may set, in the order a screen shows them.
    pub settings: Vec<Setting>,
    /// Figures the kind keeps to itself.
    #[serde(default)]
    pub fixed: BTreeMap<String, f64>,
}

impl FormType {
    /// Whether it changes the light on the world it stands by.
    pub fn moves_light(&self) -> bool {
        self.parts
            .iter()
            .any(|p| matches!(p, PartKind::Shade | PartKind::Mirror))
    }
    /// Whether it changes the light on the worlds of the star it stands by.
    pub fn moves_starlight(&self) -> bool {
        self.parts.iter().any(|p| {
            matches!(
                p,
                PartKind::Band | PartKind::Shell | PartKind::Swarm | PartKind::Globe
            )
        })
    }
}

/// The shapes a form can be made of.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PartKind {
    /// A line from the ground up past where it hangs weightless.
    Cable,
    /// A spun strip round the host, its floor facing in.
    Band,
    /// Panels on a ring inside a band, that make its nights.
    Panels,
    /// A disc between a world and its star.
    Shade,
    /// Discs behind a world that send starlight back onto it.
    Mirror,
    /// Plates fixed together round a star, closed as far as they go.
    Shell,
    /// Collectors that each go round a star on their own.
    Swarm,
    /// A closed shell with ground on its outside, held up over what is in it.
    Globe,
    /// A hull the size of a moon, going round its host.
    Ball,
    /// A mirror cap held over a star on its light.
    Cap,
    /// An engine beside a star that throws the star's own gas away.
    Engine,
}

/// A figure a GM may set.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Setting {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub unit: String,
    /// What it starts at: this, times the host's own scale when `times` names
    /// one ("radius", "hold", "warm_orbit", "one_g" or "near").
    pub v: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub times: Option<String>,
    pub min: f64,
    pub max: f64,
    /// The slider runs by factors rather than steps.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub log: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub whole: bool,
    pub what: String,
}

/// What a form stands by, from the system's facts.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Host {
    pub star: bool,
    pub name: String,
    /// Once round its axis against the stars, s (0: not known).
    pub turn_s: f64,
    /// It keeps one face to what it goes round.
    pub locked: bool,
    /// Its orbit: distance, how stretched, and the mass it goes round (0: none).
    pub orbit_m: f64,
    pub eccentricity: f64,
    pub round_kg: f64,
    /// The star that lights it: its radius, how far off, and the light
    /// arriving here, W/m² (at a star: at 1 AU from it).
    pub star_radius_m: f64,
    pub star_distance_m: f64,
    pub light_w_m2: f64,
    /// At a star: all the light it gives, W.
    pub luminosity_w: f64,
    /// Everything known of it, and of what it goes round: what a condition
    /// may read.
    pub facts: BTreeMap<String, Fact>,
    pub parent: BTreeMap<String, Fact>,
    /// At a star: the galaxy's own ways (to its centre, along its turning,
    /// north) in the axes the system is drawn in.
    pub galaxy: Option<[[f64; 3]; 3]>,
}

impl Host {
    fn fact(&self, k: &str) -> f64 {
        let v = self.facts.get(k).and_then(as_num);
        v.filter(|x| x.is_finite()).unwrap_or(0.0)
    }
    /// What it weighs, kg (0: not known).
    pub fn mass_kg(&self) -> f64 {
        self.fact("body.mass")
    }
    /// How far its surface is from its middle, m (0: not known).
    pub fn radius_m(&self) -> f64 {
        self.fact("body.radius")
    }
}

/// When a form is worked out, and for whom.
#[derive(Clone, Copy)]
pub struct Asked<'a> {
    /// Its address, or empty when it is only tried: what a chain's last run
    /// is noted under.
    pub thing: &'a str,
    /// The date, s; none: the latest there is.
    pub now_s: Option<i64>,
    /// How a fact is said when a condition is not met.
    pub said: &'a dyn Said,
}

impl Default for Asked<'_> {
    fn default() -> Self {
        Asked {
            thing: "",
            now_s: None,
            said: &ById,
        }
    }
}

/// When a structure does what it is for. Nothing here means always. The dates
/// are universe seconds, written as digits, so a page keeps them to the second.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Runs {
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub off: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_s: Option<Seconds>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_s: Option<Seconds>,
    /// The same conditions a chain starts on, asked of what it stands by.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub when: Option<Predicate>,
}

impl Runs {
    /// Why it is not running, in words; none when it is.
    pub fn stopped(&self, h: &Host, at: &Asked) -> Option<String> {
        if self.off {
            return Some("It is switched off.".into());
        }
        if let Some(t) = at.now_s {
            if self.from_s.is_some_and(|f| t < f.0.s) {
                return Some("It has not been switched on yet at this date.".into());
            }
            if self.to_s.is_some_and(|e| t >= e.0.s) {
                return Some("It has been switched off by this date.".into());
            }
        }
        let when = self.when.as_ref()?;
        let subject = Subject {
            facts: h.facts.clone(),
            parent: h.parent.clone(),
            now_s: at.now_s.unwrap_or(i64::MAX),
            ..Subject::default()
        };
        let unmet = when.unmet(&subject, at.said);
        (!unmet.is_empty()).then(|| format!("It is waiting: {}.", unmet.join(" and ")))
    }
}

/// The form a record keeps: its kind, and what was set. Keys this kernel does
/// not know are kept where they lie and never read.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Form {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub settings: BTreeMap<String, Value>,
    /// When it runs ([`Runs`]), kept as written, so one this kernel cannot
    /// read stops the structure and not the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runs: Option<Value>,
    /// How its hull looks (MY1, renderer hull-dress.ts), kept as written: no
    /// sum reads it but for the ports it has opened ([`Opened`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dress: Option<Value>,
}

/// A port of a hull's own that ships use (MY4). A hull has more ports than
/// could be listed; the dress keeps the ones in use, each under its key.
#[derive(Clone, PartialEq, Debug, Deserialize)]
pub struct Opened {
    pub id: String,
    pub name: String,
    /// From the hull's middle, m: away from its host, along its way, north.
    pub off_m: [f64; 3],
    /// Its door, wide and high, m.
    #[serde(default)]
    pub door_m: Option<[f64; 2]>,
}

/// The most ports a hull may have in use.
pub const MAX_OPENED: usize = 64;

impl Form {
    /// The ports its dress has opened that can be read, each once.
    pub fn opened(&self) -> Vec<Opened> {
        let docks = self.dress.as_ref().and_then(|d| d.get("docks"));
        let mut out: Vec<Opened> = vec![];
        for d in docks.and_then(Value::as_array).into_iter().flatten() {
            let Ok(o) = serde_json::from_value::<Opened>(d.clone()) else {
                continue;
            };
            let fresh = o.id != "port" && out.iter().all(|x| x.id != o.id);
            if fresh && out.len() < MAX_OPENED && o.off_m.iter().all(|x| x.is_finite()) {
                out.push(o);
            }
        }
        out
    }

    /// Why it is not running, in words; none when it is.
    pub fn stopped(&self, h: &Host, at: &Asked) -> Option<String> {
        let runs = self.runs.as_ref().filter(|v| !v.is_null())?;
        match serde_json::from_value::<Runs>(runs.clone()) {
            Ok(r) => r.stopped(h, at),
            Err(e) => Some(format!("When it runs cannot be read: {e}.")),
        }
    }

    /// The form in a `construct.design` value, when it holds one.
    pub fn of_design(design: &Value) -> Option<Form> {
        serde_json::from_value(design.get("form")?.clone()).ok()
    }
}

/// One part of a form, in metres, where it stands. Every surface a detail
/// could be laid on is one of these, by its id.
#[derive(Clone, PartialEq, Debug, Serialize)]
#[serde(tag = "shape", rename_all = "snake_case")]
pub enum Shape {
    Cable {
        id: String,
        /// Degrees east of the host's own zero, on its equator.
        lon_deg: f64,
        from_m: f64,
        to_m: f64,
        /// Where it hangs weightless.
        balance_m: f64,
        width_m: f64,
        /// How many times its section grows from the ground to `balance_m`.
        taper: f64,
    },
    Band {
        id: String,
        radius_m: f64,
        width_m: f64,
        /// How high its rims stand above its floor.
        wall_m: f64,
        thick_m: f64,
        /// Once round, s.
        turn_s: f64,
        gravity_m_s2: f64,
    },
    Panels {
        id: String,
        radius_m: f64,
        width_m: f64,
        count: u32,
        /// How much of the ring each one covers, degrees.
        arc_deg: f64,
        turn_s: f64,
    },
    Sheet {
        id: String,
        radius_m: f64,
        /// Along the line to the star from the world's middle: ahead of the
        /// world when positive, behind it when negative.
        along_m: f64,
        /// How far to the side of that line.
        side_m: f64,
        /// Which way to the side, degrees round the line.
        round_deg: f64,
        /// It sends light back rather than stopping it.
        mirror: bool,
    },
    /// Round the middle of its host.
    Shell {
        id: String,
        radius_m: f64,
        /// Share of the whole ball it closes.
        cover: f64,
        /// What it is made of: `plates` fixed together, a `swarm` of
        /// separate collectors, or `ground`.
        made: &'static str,
        /// Once round, s; 0: it does not turn.
        turn_s: f64,
    },
    /// Going round its host.
    Ball {
        id: String,
        radius_m: f64,
        orbit_m: f64,
        turn_s: f64,
    },
    /// A piece of a ball round its host.
    Cap {
        id: String,
        radius_m: f64,
        /// From its middle to its edge, degrees.
        half_deg: f64,
        /// From its host to its middle, in the host's axes.
        along: [f64; 3],
    },
    /// Behind its host as it pushes it.
    Engine {
        id: String,
        /// The way it pushes its host, in the host's axes.
        along: [f64; 3],
        at_m: f64,
        radius_m: f64,
        length_m: f64,
        /// It is running: its jets show.
        lit: bool,
    },
}

/// A place on a structure a ship can hold to, and what becomes of one that
/// lets go there.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Dock {
    pub id: String,
    pub name: String,
    /// From its host's middle, m.
    pub at_m: f64,
    /// How fast it goes along, seen from the stars, m/s.
    pub along_m_s: f64,
    /// Weight felt there: inward when positive, m/s².
    pub felt_m_s2: f64,
    /// The nearest and farthest a thing let go comes, from the middle, m;
    /// no farthest when it never comes back.
    pub low_m: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub high_m: Option<f64>,
    /// `ground`, `falls`, `lower`, `stays`, `higher` or `leaves`.
    pub then: &'static str,
    /// Which way it is from the middle, and how long it takes to go once
    /// round, s (0: it does not).
    pub way: DockWay,
    pub turn_s: f64,
    /// On a hull that goes round: how far from its middle, m, away from its
    /// host, along its way and north.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub off_m: Option<[f64; 3]>,
    /// Its door, wide and high, m: what fits. A dock with none is in the open.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub door_m: Option<[f64; 2]>,
}

/// Which way a dock is from its host's middle.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "snake_case", tag = "on")]
pub enum DockWay {
    /// Over a longitude on its host's equator: it turns with the ground.
    Ground { lon_deg: f64 },
    /// On a part that goes round its host's equator by itself.
    Round,
    /// Held at an angle from a line through its host, not going round.
    Axis { from_deg: f64, along: [f64; 3] },
}

/// What a structure round a star does to the light of worlds beyond it, and
/// inside it.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Around {
    pub at_m: f64,
    /// Share of the star's light it keeps from what is beyond it.
    pub takes: f64,
    /// Heat it gives back beyond it, over the star's own light.
    pub glows: f64,
    /// Warmth it gives a world inside it, as sunlight, W/m².
    pub inside_w_m2: f64,
}

/// A form worked out.
#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Built {
    #[serde(rename = "type")]
    pub kind: String,
    pub name: String,
    /// Each figure in force, by its setting.
    pub settings: BTreeMap<String, f64>,
    pub parts: Vec<Shape>,
    /// Worked-out figures by name, SI.
    pub figures: BTreeMap<&'static str, f64>,
    /// What it needs to hold together, when ordinary material will not do.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strength: Option<Strength>,
    /// What stands in its way here, in words.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub problems: Vec<String>,
    /// Share of the star's light on its world that it takes.
    pub takes: f64,
    /// Light it sends onto its world, over the star's own there.
    pub adds: f64,
    /// What one round a star does to the worlds' light.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub around: Option<Around>,
    /// Where ships hold to it.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub docks: Vec<Dock>,
    /// The chains that worked it out.
    pub chains: Vec<String>,
    /// Why it is not doing what it is for now, in words.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stopped: Option<String>,
}

/// One chain run for a structure: the values of `kinds`, the first of which
/// finds it. A value the chain does not give is none, and why is said.
fn chain<const N: usize>(
    out: &mut Built,
    h: &Host,
    at: &Asked,
    key: &'static str,
    kinds: [&str; N],
    ins: &[(&str, f64)],
) -> [Option<f64>; N] {
    let f = starts::base(key, starts::BUILT_WORKED, kinds[0]);
    let id = &f.flow.doc.id;
    if !out.chains.contains(id) {
        out.chains.push(id.clone());
    }
    let ins = ins.iter().map(|(k, v)| ((*k).to_string(), *v)).collect();
    let facts: Vec<(&str, f64)> = h
        .facts
        .iter()
        .filter_map(|(k, v)| Some((k.as_str(), as_num(v)?)))
        .collect();
    match f.run(&ins, &facts, at.thing) {
        Ok(r) => {
            if r.verdict.gives.is_empty() && out.stopped.is_none() {
                let why = r.verdict.held.values().next();
                out.stopped = Some(match why {
                    Some(w) => format!("Its chain {id} is waiting: {w}."),
                    None => format!("Its chain {id} is told not to start here."),
                });
            }
            kinds.map(|k| r.published(k).filter(|x| x.is_finite()))
        }
        Err(e) => {
            out.problems
                .push(format!("Its chain {id} gives nothing: {e}."));
            [None; N]
        }
    }
}

/// A host's own scale for a setting that starts from one.
pub fn scale(h: &Host, times: Option<&str>) -> f64 {
    match times {
        Some("radius") => h.radius_m(),
        Some("hold") => hold_m(h).unwrap_or(100.0 * h.radius_m()),
        // Where the star's light is what falls on the Earth.
        Some("warm_orbit") => thins_to(
            |r| sse_physics::warmth::starlight_w_m2(&[(h.luminosity_w, r)]),
            constant("S_sun"),
        ),
        // Where its own pull is the Earth's.
        Some("one_g") => thins_to(|r| run::<1>(PULL, &[h.mass_kg(), r])[0], g0()),
        // Close by, whatever it is.
        Some("near") if h.star => 0.1 * scale(h, Some("warm_orbit")),
        Some("near") => 3.0 * h.radius_m(),
        _ => 1.0,
    }
}

fn g0() -> f64 {
    constant("g0")
}

/// How far off something that thins with the square of the distance is down to
/// `wanted`, m, from what its block gives at one astronomical unit.
// plumbing: a square root turning a block's answer round
fn thins_to(at: impl Fn(f64) -> f64, wanted: f64) -> f64 {
    let au = constant("au");
    au * sse_core::math::sqrt((at(au) / wanted).max(1e-24))
}

/// A constant of the sheet in force.
fn constant(id: &str) -> f64 {
    sse_physics::constant_or_base(id).unwrap_or(f64::NAN)
}

/// How far out the host keeps hold of what circles it, m.
fn hold_m(h: &Host) -> Option<f64> {
    (h.orbit_m > 0.0 && h.round_kg > 0.0)
        .then(|| {
            run::<1>(
                HILL_RADIUS,
                &[h.orbit_m, h.eccentricity, h.mass_kg(), h.round_kg],
            )[0]
        })
        .filter(|r| r.is_finite() && *r > 0.0)
}

/// The figures in force: what was set, else where each starts at this host.
pub fn in_force(t: &FormType, form: &Form, h: &Host) -> BTreeMap<String, f64> {
    t.settings
        .iter()
        .map(|s| {
            let set = form
                .settings
                .get(&s.id)
                .and_then(Value::as_f64)
                .filter(|x| x.is_finite());
            let v = set.unwrap_or_else(|| s.v * scale(h, s.times.as_deref()));
            // A set figure stands as set wherever the shape still means
            // something: the slider's ends steer, they do not refuse.
            let v = if s.whole { v.round() } else { v };
            (s.id.clone(), v)
        })
        .collect()
}

/// The share of a world's sunlit disc a round sheet's shadow covers, or the
/// share of it a round mirror's light fills: the same picture run either
/// way, because a mirror throws an image of the star as wide as the star
/// looks. `r_m` the sheet's radius, `off_m` its distance, `star` the star's
/// radius over its distance.
///
/// At a point `s` from the middle of the disc the sheet hides (or shows) the
/// part of the star's face its own face overlaps (`sse.shade.disc_overlap`);
/// this is that share averaged over the disc.
// plumbing: averages a block's share over a disc, rings of equal width
pub fn sheet_share(world_m: f64, r_m: f64, off_m: f64, star: f64) -> f64 {
    if !(world_m > 0.0 && r_m > 0.0) {
        return 0.0;
    }
    // How far the star's own width spreads the edge.
    let blur = off_m.abs() * star;
    let small = 1e-9 * world_m;
    if blur <= small {
        return run::<1>(DISC_OVERLAP, &[r_m / world_m, 0.0])[0];
    }
    let share = |s: f64| run::<1>(DISC_OVERLAP, &[r_m / blur, s / blur])[0];
    // Inside `flat` the share is one number; past `far` it is nothing.
    let (flat, far) = ((r_m - blur).abs().min(world_m), (r_m + blur).min(world_m));
    let mut sum = share(0.0) * flat * flat;
    const RINGS: usize = 24;
    let d = (far - flat) / RINGS as f64;
    for i in 0..RINGS {
        let s = flat + (i as f64 + 0.5) * d;
        sum += share(s) * 2.0 * s * d;
    }
    sum / (world_m * world_m)
}

/// The share of its star's light a world loses to a band round the star,
/// over its whole year. `d_m` the world's distance, `tilt` its orbit's tilt to
/// the band's plane, radians; `band_m` and `width_m` the band's, `star_m` the
/// star's radius. The band hides a strip of the star's face
/// (`sse.shade.strip_overlap`) while the world is near its plane.
// plumbing: averages a block's share round an orbit
pub fn band_shadow(d_m: f64, tilt: f64, band_m: f64, width_m: f64, star_m: f64) -> f64 {
    if !(d_m > band_m && star_m > 0.0) {
        return 0.0;
    }
    // Seen from the world, the band's edge as it falls on the star.
    let grown = d_m / (d_m - band_m);
    let half = 0.5 * width_m * grown / star_m;
    let most = d_m * sse_core::math::sin(tilt).abs() * grown * band_m / d_m / star_m;
    const STEPS: usize = 32;
    let mut sum = 0.0;
    for i in 0..STEPS {
        // A quarter of the year: the other three are the same.
        let a = (i as f64 + 0.5) / STEPS as f64 * 0.5 * sse_core::math::PI;
        let past = most * sse_core::math::sin(a);
        sum += sse_physics::run(STRIP_OVERLAP, &[past, half]).map_or(0.0, |f| f[0]);
    }
    sum / STEPS as f64
}

fn get(v: &BTreeMap<String, f64>, k: &str, or: f64) -> f64 {
    v.get(k).copied().unwrap_or(or)
}

/// A form worked out at its host.
pub fn build(t: &FormType, form: &Form, h: &Host, limits: &StationLimits, at: &Asked) -> Built {
    let v = in_force(t, form, h);
    let mut out = Built {
        kind: t.id.clone(),
        name: t.name.clone(),
        settings: v.clone(),
        stopped: form.stopped(h, at),
        ..Built::default()
    };
    if t.on != "any" && h.star != (t.on == "star") {
        out.problems.push(if h.star {
            format!("A {} stands by a world, not a star.", t.name.to_lowercase())
        } else {
            format!(
                "A {} goes round a star, not a world.",
                t.name.to_lowercase()
            )
        });
        return out;
    }
    let w = Work {
        t,
        v: &v,
        h,
        limits,
        at,
        f: form,
    };
    for p in &t.parts {
        match p {
            PartKind::Cable => cable(&mut out, &w),
            PartKind::Band => band(&mut out, &w),
            PartKind::Panels => panels(&mut out, &w),
            PartKind::Shade => shade(&mut out, &w),
            PartKind::Mirror => mirror(&mut out, &w),
            PartKind::Shell => shell(&mut out, &w, "plates"),
            PartKind::Swarm => shell(&mut out, &w, "swarm"),
            PartKind::Globe => globe(&mut out, &w),
            PartKind::Ball => ball(&mut out, &w),
            PartKind::Cap => cap(&mut out, &w),
            PartKind::Engine => engine(&mut out, &w),
        }
    }
    out
}

/// What every part is worked out from.
struct Work<'a> {
    t: &'a FormType,
    v: &'a BTreeMap<String, f64>,
    h: &'a Host,
    limits: &'a StationLimits,
    at: &'a Asked<'a>,
    f: &'a Form,
}

impl Work<'_> {
    fn get(&self, k: &str, or: f64) -> f64 {
        get(self.v, k, or)
    }
    fn fixed(&self, k: &str, or: f64) -> f64 {
        self.t.fixed.get(k).copied().unwrap_or(or)
    }
    /// The way its aim pushes its star, in the axes the system is drawn in;
    /// north, where how the system lies in its galaxy is not known.
    // plumbing: a direction told in other axes
    fn aimed(&self) -> [f64; 3] {
        let Some(g) = self.h.galaxy else {
            return [0.0, 0.0, 1.0];
        };
        let a = sse_time::engines::aim_way(self.get("aim_deg", 0.0), self.get("aim_up_deg", 0.0));
        [0, 1, 2].map(|i| g[0][i] * a[0] + g[1][i] * a[1] + g[2][i] * a[2])
    }
}

/// A place to hold to at `r` from the middle, on a part that goes once round
/// in `turn` (0: it does not), and where letting go there leads.
fn dock(out: &mut Built, w: &Work, (id, name): (&str, &str), way: DockWay, r: f64, turn: f64) {
    let h = w.h;
    let [felt, along, low, high] = chain(
        out,
        h,
        w.at,
        "sse-nav.built-level",
        [
            "built.felt",
            "launch.along_speed",
            "launch.lowest",
            "launch.highest",
        ],
        &[
            ("mass", h.mass_kg()),
            ("distance", r),
            ("turn", turn),
            ("climb", 0.0),
        ],
    );
    let (Some(felt), Some(along), Some(low), Some(high)) = (felt, along, low, high) else {
        return;
    };
    let high = (high > 0.0).then_some(high);
    let gone = high.is_none_or(|q| hold_m(h).is_some_and(|x| q > x));
    let then = if gone {
        "leaves"
    } else if r <= h.radius_m() * (1.0 + 1e-9) {
        "ground"
    } else if low <= h.radius_m() {
        "falls"
    } else if high.is_some_and(|q| q - low < 2e-3 * r) {
        "stays"
    } else if low < r * (1.0 - 1e-3) {
        "lower"
    } else {
        "higher"
    };
    out.docks.push(Dock {
        id: id.into(),
        name: name.into(),
        at_m: r,
        along_m_s: along,
        felt_m_s2: felt,
        low_m: low,
        high_m: high.filter(|_| !gone),
        then,
        way,
        turn_s: turn,
        off_m: None,
        door_m: None,
    });
}

// plumbing: where its levels are; the pull, the strength and the let-go are blocks
fn cable(out: &mut Built, w: &Work) {
    let h = w.h;
    let hold = hold_m(h);
    let still = (h.turn_s > 0.0)
        .then(|| run::<1>(SEMI_MAJOR_AXIS, &[h.turn_s, h.mass_kg()])[0])
        .filter(|r| r.is_finite());
    // It hangs weightless where something going round once a day would sit.
    // On a moon that keeps one face to its planet that place is out of its
    // hold, and the cable hangs through the point between the two instead.
    let (balance, by_host) = match (still, hold) {
        (Some(s), Some(r)) if s > r && h.locked => (r, true),
        (Some(s), Some(r)) if s > r => {
            out.problems.push(format!(
                "{} turns too slowly for one: a cable would have to reach {} thousand km up before it hung still, and past {} thousand km {} no longer keeps hold of it.",
                h.name,
                thousands(s - h.radius_m()),
                thousands(r - h.radius_m()),
                h.name
            ));
            (s, false)
        }
        (Some(s), _) => (s, false),
        (None, Some(r)) if h.locked => (r, true),
        _ => {
            out.problems.push(format!(
                "Nothing says how fast {} turns, so there is no telling where a cable would hang still.",
                h.name
            ));
            return;
        }
    };
    if balance <= h.radius_m() {
        out.problems.push(format!(
            "{} turns so fast that its own ground is past where a cable would hang.",
            h.name
        ));
        return;
    }
    let taper = w.fixed("taper", 100.0);
    let [need] = chain(
        out,
        h,
        w.at,
        "sse-nav.built-cable",
        ["built.cable_strength"],
        &[
            ("mass", h.mass_kg()),
            ("radius", h.radius_m()),
            ("balance", balance),
            ("safety", w.get("safety", 1.5)),
            ("taper", taper),
        ],
    );
    let top = h.radius_m() + (balance - h.radius_m()) * w.get("reach", 2.4).max(1.0);
    out.parts.push(Shape::Cable {
        id: "cable".into(),
        lon_deg: if by_host {
            0.0
        } else {
            w.get("longitude_deg", 0.0)
        },
        from_m: h.radius_m(),
        to_m: top,
        balance_m: balance,
        width_m: w.get("width_m", 1.0),
        taper,
    });
    out.figures
        .insert("balance_height_m", balance - h.radius_m());
    out.figures.insert("length_m", top - h.radius_m());
    if by_host {
        out.figures.insert("faces_host", 1.0);
    }
    if let Some(need) = need {
        out.figures.insert("strength_need_j_kg", need);
        out.strength = crate::station::verdict("cable", need, w.limits);
    }
    // It turns as one with its world, or with what its world keeps a face to.
    let turn = if h.turn_s > 0.0 {
        h.turn_s
    } else {
        run::<1>(PERIOD, &[h.orbit_m, h.round_kg + h.mass_kg()])[0]
    };
    let low = h.radius_m() * low_orbit();
    let mid = sse_core::math::sqrt(low * balance);
    let over = DockWay::Ground {
        lon_deg: if by_host {
            0.0
        } else {
            w.get("longitude_deg", 0.0)
        },
    };
    let stepped = low < 0.9 * balance;
    for (at, name, r) in [
        ("ground", "Ground anchor", h.radius_m()),
        ("low", "Low level", low),
        ("middle", "Middle level", mid),
        ("still", "Still point", balance),
        ("end", "Far end", top),
    ] {
        if stepped || !matches!(at, "low" | "middle") {
            dock(out, w, (at, name), over, r, turn);
        }
    }
    let [out_m] = chain(
        out,
        h,
        w.at,
        "sse-nav.built-throw",
        ["built.escape_distance"],
        &[
            ("mass", h.mass_kg()),
            ("distance", balance),
            ("turn", turn),
            ("climb", 0.0),
        ],
    );
    if let Some(x) = out_m {
        out.figures.insert("throws_clear_m", x - h.radius_m());
    }
}

/// Where ships park, over a world's radius: the navigation's own figure, so
/// an elevator's low level is where a low orbit is.
fn low_orbit() -> f64 {
    sse_physics::read::<crate::NavSettings>()
        .parking_radii
        .max(1.01)
}

fn thousands(m: f64) -> String {
    let k = m / 1e6;
    if k >= 10.0 {
        format!("{k:.0}")
    } else {
        format!("{k:.1}")
    }
}

fn band(out: &mut Built, w: &Work) {
    let h = w.h;
    let r = w.get("radius_m", 0.0);
    if r <= h.radius_m() {
        out.problems.push(format!("It would be inside {}.", h.name));
        return;
    }
    let g = w.get("gravity_g", 1.0) * g0();
    let width = w.get("width_m", 1.0e9);
    // Its floor always faces a star: noon all round, but for its nights.
    let noon = if h.star {
        sse_physics::warmth::starlight_w_m2(&[(h.luminosity_w, r)])
    } else {
        h.light_w_m2
    };
    let night = if out.stopped.is_none()
        && w.t.parts.contains(&PartKind::Panels)
        && w.get("squares", 0.0) >= 1.0
    {
        w.get("night_share", 0.5).clamp(0.0, 0.95)
    } else {
        0.0
    };
    let [mean, hz, need] = chain(
        out,
        h,
        w.at,
        "sse-nav.built-ring",
        [
            "built.mean_light",
            "station.spin_rate",
            "station.strength_need",
        ],
        &[
            ("gravity", g),
            ("mass", h.mass_kg()),
            ("distance", r),
            ("load", w.fixed("load_over_shell", 0.0)),
            ("safety", w.fixed("safety", 1.0)),
            ("noon", noon),
            ("night_share", night),
        ],
    );
    let hz = hz.unwrap_or(0.0);
    let turn = if hz > 0.0 { 1.0 / hz } else { 0.0 };
    out.parts.push(Shape::Band {
        id: "band".into(),
        radius_m: r,
        width_m: width,
        wall_m: w.get("wall_m", 1.6e6),
        thick_m: w.fixed("thick_m", 30.0),
        turn_s: turn,
        gravity_m_s2: g,
    });
    out.figures.insert("turn_s", turn);
    out.figures
        .insert("rim_speed_m_s", 2.0 * sse_core::math::PI * r * hz);
    out.figures
        .insert("floor_m2", 2.0 * sse_core::math::PI * r * width);
    if let Some(need) = need {
        out.figures.insert("strength_need_j_kg", need);
        out.strength = crate::station::verdict("hoop", need, w.limits);
    }
    if h.star {
        out.figures.insert("noon_w_m2", noon);
        if let Some(m) = mean {
            out.figures.insert("mean_w_m2", m);
        }
    }
    dock(out, w, ("rim", "Rim dock"), DockWay::Round, r, turn);
}

fn panels(out: &mut Built, w: &Work) {
    let h = w.h;
    let Some(Shape::Band {
        radius_m,
        width_m,
        turn_s,
        ..
    }) = out
        .parts
        .iter()
        .find(|p| matches!(p, Shape::Band { .. }))
        .cloned()
    else {
        return;
    };
    let n = w.get("squares", 0.0).max(0.0);
    let night = w.get("night_share", 0.5).clamp(0.0, 0.95);
    if n < 1.0 || night <= 0.0 || out.stopped.is_some() {
        return;
    }
    let r = (radius_m * w.get("squares_at", 0.4)).max(2.0 * h.radius_m());
    let [t] = run(PERIOD, &[r, h.mass_kg()]);
    // Seen from the turning floor they pass at the difference of the two turns.
    let passes = (1.0 / turn_s - 1.0 / t).abs() * n;
    out.parts.push(Shape::Panels {
        id: "squares".into(),
        radius_m: r,
        width_m: width_m * r / radius_m * 1.2 + 2.0 * h.radius_m(),
        count: n as u32,
        arc_deg: 360.0 * night / n,
        turn_s: t,
    });
    if passes > 0.0 && turn_s > 0.0 {
        out.figures.insert("day_s", 1.0 / passes);
    }
}

/// How long a rigid sphere takes to turn for the weight wanted at its middle,
/// s, and what holding that together asks for, as a ring there would need.
fn spun_for(out: &mut Built, w: &Work, r: f64, g: f64) -> f64 {
    let [hz, need] = chain(
        out,
        w.h,
        w.at,
        "sse-nav.built-ring",
        ["station.spin_rate", "station.strength_need"],
        &[
            ("gravity", g),
            ("mass", w.h.mass_kg()),
            ("distance", r),
            ("load", w.fixed("load_over_shell", 0.0)),
            ("safety", w.fixed("safety", 1.0)),
            ("noon", 0.0),
            ("night_share", 0.0),
        ],
    );
    if let Some(need) = need {
        out.figures.insert("strength_need_j_kg", need);
        out.strength = crate::station::verdict("hoop", need, w.limits);
    }
    match hz {
        Some(hz) if hz > 0.0 => {
            out.figures.insert("turn_s", 1.0 / hz);
            1.0 / hz
        }
        _ => 0.0,
    }
}

/// Collectors round a star: the light they take from everything beyond them,
/// the power in it, and the heat they must give back.
fn shell(out: &mut Built, w: &Work, made: &'static str) {
    let h = w.h;
    let r = w.get("radius_m", 0.0);
    if r <= h.radius_m() {
        out.problems.push(format!("It would be inside {}.", h.name));
        return;
    }
    let cover = w.get("cover", 1.0).clamp(0.0, 1.0);
    let spun = w.get("gravity_g", 0.0).max(0.0) * g0();
    let turn = if made == "swarm" {
        run::<1>(PERIOD, &[r, h.mass_kg()])[0]
    } else if spun > 0.0 {
        spun_for(out, w, r, spun)
    } else {
        0.0
    };
    out.parts.push(Shape::Shell {
        id: "shell".into(),
        radius_m: r,
        cover,
        made,
        turn_s: turn,
    });
    let area = 4.0 * sse_core::math::PI * r * r * cover;
    out.figures.insert("floor_m2", area);
    out.figures
        .insert("mass_kg", area * w.fixed("kg_per_m2", 1.0));
    caught(
        out,
        w,
        r,
        cover,
        w.get("efficiency", w.fixed("efficiency", 0.0)),
        w.get("sent_away", w.fixed("sent_away", 0.0)),
    );
    dock(
        out,
        w,
        (
            "face",
            if made == "swarm" {
                "A collector"
            } else {
                "Outer face"
            },
        ),
        DockWay::Round,
        r,
        turn,
    );
}

fn caught(out: &mut Built, w: &Work, r: f64, cover: f64, efficiency: f64, sent_away: f64) {
    let h = w.h;
    if out.stopped.is_some() || h.luminosity_w <= 0.0 {
        return;
    }
    let [power, heat, t_k, inside] = chain(
        out,
        h,
        w.at,
        "sse-nav.built-collector",
        [
            "built.power",
            "built.waste_heat",
            "built.temperature",
            "built.glow_inside",
        ],
        &[
            ("luminosity", h.luminosity_w),
            ("cover", cover),
            ("efficiency", efficiency),
            ("sent_away", sent_away),
            ("distance", r),
        ],
    );
    let Some(heat) = heat else { return };
    if efficiency > 0.0 {
        if let Some(p) = power {
            out.figures.insert("power_w", p);
        }
    }
    if let Some(t) = t_k {
        out.figures.insert("runs_at_k", t);
    }
    out.around = Some(Around {
        at_m: r,
        takes: cover,
        glows: heat / h.luminosity_w,
        inside_w_m2: inside.unwrap_or(0.0),
    });
}

/// A closed shell with ground on its outside.
fn globe(out: &mut Built, w: &Work) {
    let h = w.h;
    let r = w.get("radius_m", 0.0);
    if r <= h.radius_m() {
        out.problems.push(format!("It would be inside {}.", h.name));
        return;
    }
    out.parts.push(Shape::Shell {
        id: "ground".into(),
        radius_m: r,
        cover: 1.0,
        made: "ground",
        turn_s: 0.0,
    });
    let area = 4.0 * sse_core::math::PI * r * r;
    out.figures.insert("floor_m2", area);
    let mass = area * w.get("load_kg_m2", 0.0);
    out.figures.insert("mass_kg", mass);
    own_pull(out, w, h.mass_kg() + mass, r);
    // Whatever shines inside it comes out through its ground as heat.
    caught(out, w, r, 1.0, 0.0, 0.0);
    out.docks.push(Dock {
        id: "ground".into(),
        name: "On its ground".into(),
        at_m: r,
        along_m_s: 0.0,
        felt_m_s2: out.figures.get("gravity_m_s2").copied().unwrap_or(0.0),
        low_m: r,
        high_m: Some(r),
        then: "ground",
        way: DockWay::Round,
        turn_s: 0.0,
        off_m: None,
        door_m: None,
    });
}

fn own_pull(out: &mut Built, w: &Work, mass: f64, r: f64) {
    let [g, esc] = chain(
        out,
        w.h,
        w.at,
        "sse-nav.built-globe",
        ["built.ground_gravity", "built.leave_speed"],
        &[("mass", mass), ("radius", r)],
    );
    if let Some(g) = g {
        out.figures.insert("gravity_m_s2", g);
    }
    if let Some(v) = esc {
        out.figures.insert("escape_m_s", v);
    }
}

/// The ground people live on, for a kind that has any: which way it lies, and
/// its climate belt by belt. `b` is the structure it is on, worked out.
// plumbing: belts of equal width set out, each worked by the flow `built.ground`; areas and weights of what lies on them
pub fn ground_of(b: &mut Built, r: &GroundRules, h: &Host, at: &Asked) -> Option<Ground> {
    let set = |k: &str, or: f64| get(&b.settings, k, or);
    let sea = b.settings.get("sea_share").copied()?;
    let (varied, natural) = (set("varied", 0.5), set("natural", 0.5));
    let (off, roll) = (set("industry_out", 0.0), set("roll", 1.0));
    let lamps = set("lamps_w_m2", 0.0).max(0.0);
    let load = set("load_kg_m2", f64::MAX).max(1.0);
    let spun = set("gravity_g", 0.0).max(0.0) * g0();
    let pi = sse_core::math::PI;
    let noon = |r_m: f64| h.luminosity_w / (4.0 * pi * r_m * r_m);
    // What the shell's own glow sends its inner face: a quarter of what it
    // would give the disc of a world inside.
    let inside = b.around.as_ref().map_or(0.0, |a| a.inside_w_m2 / 4.0);
    let (lie, r_m, wide_m, g, light, below, sky) = b.parts.iter().find_map(|p| match p {
        Shape::Band {
            radius_m,
            width_m,
            gravity_m_s2,
            ..
        } => {
            let light = b.figures.get("mean_w_m2").copied().unwrap_or(0.0);
            Some((
                Lie::Ring,
                *radius_m,
                *width_m,
                *gravity_m_s2,
                light,
                0.0,
                0.0,
            ))
        }
        Shape::Shell {
            radius_m,
            made: "ground",
            ..
        } => {
            let g = b.figures.get("gravity_m_s2").copied().unwrap_or(0.0);
            Some((
                Lie::Ball,
                *radius_m,
                pi * radius_m,
                g,
                lamps,
                noon(*radius_m),
                0.0,
            ))
        }
        Shape::Shell {
            radius_m,
            made: "plates",
            ..
        } if spun > 0.0 => Some((
            Lie::Strip,
            *radius_m,
            0.0,
            spun,
            noon(*radius_m),
            0.0,
            inside,
        )),
        _ => None,
    })?;
    if g <= 0.0 || r_m <= 0.0 {
        return None;
    }
    let mut climate = |light: f64, height: f64| {
        chain(
            b,
            h,
            at,
            "sse-nav.built-ground",
            [
                "built.temperature_up",
                "built.air_left",
                "atmosphere.scale_height",
            ],
            &[
                ("light", light),
                ("sends_back", r.sends_back),
                ("from_below", below),
                ("from_sky", sky),
                ("air_holds", r.air_holds),
                ("gravity", g),
                ("mean_mass", r.air_molecule_kg),
                ("height", height),
                ("wet_share", r.lapse_share),
                ("air_heat", r.air_heat),
            ],
        )
    };
    let [_, _, thins] = climate(light, 0.0);
    let thins_m = thins?;
    // A strip runs up each side to where the air is too thin to live in.
    let top = if lie == Lie::Strip {
        thins_m * sse_core::math::ln(1.0 / r.lives_to.clamp(0.01, 1.0))
    } else {
        0.0
    };
    let mut belts = vec![];
    for i in 0..BELTS {
        let (from, to) = (i as f64 / BELTS as f64, (i + 1) as f64 / BELTS as f64);
        let mid = (from + to) / 2.0;
        // The sides rise as the square of the way out. A strip's belts differ
        // by height; elsewhere the light is laid out dimmer toward the edges.
        let height_m = top * mid * mid;
        let dim = if lie == Lie::Strip {
            0.0
        } else {
            r.edge_dim * varied.clamp(0.0, 1.0) * mid * mid
        };
        let light_w_m2 = light * (1.0 - dim);
        let [t, air, _] = climate(light_w_m2, height_m);
        belts.push(Belt {
            from,
            to,
            share: ground::belt_share(lie, from, to),
            light_w_m2,
            height_m,
            t_k: t?,
            air: air?,
        });
    }
    let wide_m = if lie == Lie::Strip {
        let [half] = chain(
            b,
            h,
            at,
            "sse-nav.built-strip",
            ["built.half_width"],
            &[
                ("distance", r_m),
                ("mass", h.mass_kg()),
                ("gravity", g),
                ("height", top),
            ],
        );
        2.0 * half?
    } else {
        wide_m
    };
    let round_m = 2.0 * pi * r_m;
    let area_m2 = if lie == Lie::Ball {
        4.0 * pi * r_m * r_m
    } else {
        round_m * wide_m
    };
    let (shares, outside) = ground::shares(r, sea, varied, off);
    let air: f64 = belts.iter().map(|x| x.share * x.air).sum();
    Some(Ground {
        lie,
        wide_m,
        round_m,
        area_m2,
        stretches: if lie == Lie::Ball {
            1.0
        } else {
            (round_m / (STRETCH as f64 * wide_m)).round().max(1.0)
        },
        gravity_m_s2: g,
        says: says(&belts, lie, r_m, below, g, r.air_pa / load),
        belts,
        natural,
        outside,
        roll: roll.max(0.0) as u64,
        thins_m,
        air_kg: r.air_pa / g * area_m2 * air,
        sea_kg: shares[0] * area_m2 * r.sea_deep_m * 1000.0,
        shares,
    })
}

/// A distance to two figures or so, as it is said.
fn au_words(x: f64) -> String {
    if x < 0.1 {
        format!("{x:.3}")
    } else if x < 10.0 {
        format!("{x:.1}")
    } else {
        format!("{x:.0}")
    }
}

/// Ground too hot or too cold to live on, or with too little pull to hold its
/// air by, and what would be better.
// plumbing: the block's warmth goes as the root of the distance, and the pull as its square; this turns them round to name one
fn says(belts: &[Belt], lie: Lie, r_m: f64, below: f64, g: f64, bears_m_s2: f64) -> Vec<String> {
    let t = belts.iter().map(|b| b.share * b.t_k).sum::<f64>();
    let mut out = vec![];
    // A weak pull wants more air for the same pressure: under `bears_m_s2` the
    // air alone is more than the shell is built to carry.
    let slack = |g: f64| g < bears_m_s2;
    // A pull in the Earth's, to two figures.
    let g_words = |g: f64| {
        let x = g / g0();
        let places = (1.0 - sse_core::math::log10(x).floor()).clamp(0.0, 9.0) as usize;
        format!("{x:.places$} g")
    };
    if lie == Lie::Ball && slack(g) {
        out.push(format!("People weigh almost nothing here ({}), so air thick enough to breathe would be more than its shell is built to carry. Build it closer in, or round something heavier.", g_words(g)));
    }
    // Light made from its heat can never be more than the heat.
    if lie == Lie::Ball && below > 0.0 && belts[0].light_w_m2 > below {
        out.push("Its lamps give more light than all the heat of what it is built round could make. They need power from somewhere else, or to be dimmer.".to_string());
    }
    if (263.0..=308.0).contains(&t) {
        return out;
    }
    let c = (t - sse_core::sheet::T0C).round();
    let what = if t > 288.0 { "hot" } else { "cold" };
    let far = r_m * (t / 288.0) * (t / 288.0);
    let au = au_words(far / sse_core::sheet::AU);
    let mend = if lie == Lie::Ball && t > 288.0 && below > belts[0].light_w_m2 {
        let there = g * (r_m / far) * (r_m / far);
        if slack(there) {
            format!("What it is built round heats it from below. At about {au} AU it would be mild, but people would weigh almost nothing ({}). Put it round a black hole, or a neutron star, white dwarf or brown dwarf that has had time to cool.", g_words(there))
        } else {
            format!("What it is built round heats it from below. It would be mild at about {au} AU, where people would weigh {}, or round a black hole.", g_words(there))
        }
    } else if lie == Lie::Ball {
        let more = if t > 288.0 { "less" } else { "more" };
        format!("It wants {more} light from its lamps.")
    } else {
        format!("It would be mild at about {au} AU.")
    };
    out.push(format!(
        "Its ground is at {c} °C on average, too {what} for most life. {mend}"
    ));
    out
}

/// A hull the size of a moon.
fn ball(out: &mut Built, w: &Work) {
    let h = w.h;
    let (r, d, mass) = (
        w.get("radius_m", 0.0),
        w.get("distance_m", 0.0),
        w.get("mass_kg", 0.0),
    );
    if d <= h.radius_m() + r {
        out.problems.push(format!("It would touch {}.", h.name));
        return;
    }
    let [turn] = run(PERIOD, &[d, h.mass_kg() + mass]);
    out.parts.push(Shape::Ball {
        id: "hull".into(),
        radius_m: r,
        orbit_m: d,
        turn_s: turn,
    });
    out.figures.insert("turn_s", turn);
    out.figures.insert("mass_kg", mass);
    let room = 4.0 / 3.0 * sse_core::math::PI * r * r * r;
    out.figures.insert("density_kg_m3", mass / room);
    own_pull(out, w, mass, r);
    // Its harbour mouth is at its north; the ports opened stand where they are
    // cut. All of it turns as one, a face to its host.
    dock(out, w, ("port", "Main port"), DockWay::Round, d, turn);
    let from = out.docks.len().saturating_sub(1);
    if let Some(main) = out.docks.get_mut(from) {
        main.off_m = Some([0.0, 0.0, r]);
        let main = main.clone();
        for o in w.f.opened() {
            // Nothing is let into the hull deeper than it is, or held far off it.
            let reach =
                sse_core::math::hypot(sse_core::math::hypot(o.off_m[0], o.off_m[1]), o.off_m[2]);
            if (0.5 * r..1.5 * r).contains(&reach) {
                out.docks.push(Dock {
                    id: o.id,
                    name: o.name,
                    off_m: Some(o.off_m),
                    door_m: o.door_m,
                    ..main.clone()
                });
            }
        }
    }
    if let Some(hold) = hold_m(h).filter(|x| d > *x) {
        out.problems.push(format!(
            "It stands {} thousand km out, past the {} thousand km {} keeps hold of.",
            thousands(d),
            thousands(hold),
            h.name
        ));
    }
}

/// A mirror cap over a star, on the side the star is pushed to: the light it
/// sends back leaves by the open side. What it does to the star is another chain's.
// plumbing: the area of a cap of a ball
fn cap(out: &mut Built, w: &Work) {
    let h = w.h;
    let r = w.get("radius_m", 0.0);
    if r <= h.radius_m() {
        out.problems.push(format!("It would be inside {}.", h.name));
        return;
    }
    let half = w.get("coverage", 30.0).clamp(0.1, 180.0);
    out.parts.push(Shape::Cap {
        id: "cap".into(),
        radius_m: r,
        half_deg: half,
        along: w.aimed(),
    });
    let turned = 1.0 - sse_core::math::cos(half.to_radians());
    let area = 2.0 * sse_core::math::PI * r * r * turned;
    out.figures.insert("sheet_area_m2", area);
    out.figures
        .insert("mass_kg", area * w.fixed("kg_per_m2", 0.01));
    let edge = DockWay::Axis {
        from_deg: half,
        along: w.aimed(),
    };
    dock(out, w, ("edge", "Mirror edge"), edge, r, 0.0);
}

/// An engine that feeds on a star. What it does to the star is another
/// chain's.
fn engine(out: &mut Built, w: &Work) {
    let h = w.h;
    let at_m = h.radius_m() * w.fixed("engine_at_radii", 4.0);
    let size = h.radius_m() * w.fixed("engine_radii", 0.25);
    out.parts.push(Shape::Engine {
        id: "engine".into(),
        along: w.aimed(),
        at_m,
        radius_m: size,
        length_m: 4.0 * size,
        lit: out.stopped.is_none(),
    });
    let under = DockWay::Axis {
        from_deg: 180.0,
        along: w.aimed(),
    };
    dock(out, w, ("engine", "Engine dock"), under, at_m, 0.0);
}

fn sheet_figures(out: &mut Built, w: &Work, r: f64, n: f64) {
    let area = sse_core::math::PI * r * r * n;
    out.figures.insert("sheet_area_m2", area);
    out.figures
        .insert("mass_kg", area * w.fixed("kg_per_m2", 0.01));
}

fn star_width(h: &Host) -> f64 {
    if h.star_distance_m > 0.0 {
        h.star_radius_m / h.star_distance_m
    } else {
        0.0
    }
}

fn shade(out: &mut Built, w: &Work) {
    let h = w.h;
    let (r, d) = (w.get("radius_m", 0.0), w.get("distance_m", 0.0));
    if d <= h.radius_m() {
        out.problems.push("It would be inside the world.".into());
        return;
    }
    if out.stopped.is_none() {
        let share = sheet_share(h.radius_m(), r, d, star_width(h));
        let [kept] = chain(
            out,
            h,
            w.at,
            "sse-nav.built-shade",
            ["built.light_kept_off"],
            &[("stops", w.get("stops", 1.0)), ("share", share)],
        );
        out.takes = kept.unwrap_or(0.0).clamp(0.0, 1.0);
    }
    out.parts.push(Shape::Sheet {
        id: "sheet".into(),
        radius_m: r,
        along_m: d,
        side_m: 0.0,
        round_deg: 0.0,
        mirror: false,
    });
    sheet_figures(out, w, r, 1.0);
    if let Some(hold) = hold_m(h).filter(|x| d > 1.05 * x) {
        out.problems.push(format!(
            "It stands {} thousand km out, past the {} thousand km where the pulls of {} and what it goes round balance, so it would need engines to stay.",
            thousands(d),
            thousands(hold),
            h.name
        ));
    }
}

// plumbing: how far apart mirrors in a ring sit so they do not touch
fn mirror(out: &mut Built, w: &Work) {
    let h = w.h;
    let (r, d) = (w.get("radius_m", 0.0), w.get("distance_m", 0.0));
    let n = w.get("count", 1.0).max(1.0);
    if d <= h.radius_m() {
        out.problems.push("It would be inside the world.".into());
        return;
    }
    if out.stopped.is_none() {
        let share = sheet_share(h.radius_m(), r, d, star_width(h));
        let [sent] = chain(
            out,
            h,
            w.at,
            "sse-nav.built-mirror",
            ["built.light_sent"],
            &[
                ("count", n),
                ("reflects", w.get("reflects", 0.9)),
                ("share", share),
            ],
        );
        out.adds = sent.unwrap_or(0.0).max(0.0);
    }
    // Clear of the world's own shadow, side by side round it.
    let round = 360.0 / n;
    let abreast = if n > 1.0 {
        r / sse_core::math::sin(sse_core::math::PI / n)
    } else {
        0.0
    };
    let side = (h.radius_m() + r).max(abreast) * 1.1;
    for i in 0..n as u32 {
        out.parts.push(Shape::Sheet {
            id: format!("mirror-{}", i + 1),
            radius_m: r,
            along_m: -d,
            side_m: side,
            round_deg: 90.0 + round * f64::from(i),
            mirror: true,
        });
    }
    sheet_figures(out, w, r, n);
    if r > h.radius_m() {
        out.problems.push(format!(
            "Each mirror is wider than {}, so much of its light goes past: several smaller ones do more.",
            h.name
        ));
    }
    if let Some(hold) = hold_m(h).filter(|x| d > *x) {
        out.problems.push(format!(
            "It stands {} thousand km out, past the {} thousand km {} keeps hold of.",
            thousands(d),
            thousands(hold),
            h.name
        ));
    }
}

/// The mirror or shade that changes a world's light by `share` (over its
/// star's own: positive adds, negative takes), at the kind's own distance or
/// the one set. None, with why, when none can.
pub fn sized_for(t: &FormType, form: &Form, h: &Host, share: f64) -> Result<Form, String> {
    let v = in_force(t, form, h);
    let d = get(&v, "distance_m", 0.0);
    let star = star_width(h);
    let top = |id: &str| t.settings.iter().find(|s| s.id == id).map(|s| s.max);
    let mut f = Form {
        kind: t.id.clone(),
        settings: form.settings.clone(),
        runs: form.runs.clone(),
        dress: form.dress.clone(),
    };
    let most = t.fixed.get("most_share_each").copied().unwrap_or(0.5);
    let (each, n) = if t.parts.contains(&PartKind::Mirror) {
        let sends = get(&v, "reflects", 0.9);
        let n = (share / (sends * most)).ceil().max(1.0);
        let cap = top("count").unwrap_or(1.0);
        if n > cap {
            return Err(format!(
                "It would take {share:.0} times the light its star gives it: more than {cap:.0} mirrors as wide as the world."
            ));
        }
        (share / (sends * n), Some(n))
    } else {
        let stops = get(&v, "stops", 1.0);
        let need = -share / stops;
        if need > 0.9999 {
            return Err(format!(
                "It would have to stop {:.1} % of the star's light, more than a sheet that stops {:.0} % of what falls on it can.",
                -share * 100.0,
                stops * 100.0
            ));
        }
        (need, None)
    };
    // The share grows with the sheet, so halve in on it.
    let share_of = |r: f64| sheet_share(h.radius_m(), r, d, star);
    let far = 1.1 * (h.radius_m() + d * star) * 1.0001;
    let r = sse_physics::warmth::rising_to(each, 1.0, far, share_of)
        .ok_or("No sheet at that distance can do it.")?;
    f.settings.insert("radius_m".into(), three(r).into());
    if let Some(n) = n {
        f.settings.insert("count".into(), n.into());
    }
    Ok(f)
}

/// To five figures: a size a person could read out.
// plumbing: rounds a number for the record
fn three(x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    let e = sse_core::math::pow(10.0, 4.0 - sse_core::math::log10(x).floor());
    (x * e).round() / e
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_dress_opens_the_ports_it_names_and_no_other() {
        let d = |docks: serde_json::Value| {
            super::Form {
                dress: Some(serde_json::json!({"seed": 4, "docks": docks})),
                ..Default::default()
            }
            .opened()
        };
        let one = |id: &str| serde_json::json!({"id": id, "name": "Bay 7", "off_m": [8e4, 0, 1]});
        assert_eq!(d(serde_json::json!([one("port:3:1:2:ab"), one("port:3:1:2:ab"), one("port"), {"id": "x"}])).len(), 1);
        assert_eq!(
            d((0..90).map(|i| one(&format!("p{i}"))).collect()).len(),
            super::MAX_OPENED
        );
        assert!(super::Form::default().opened().is_empty());
    }

    #[test]
    fn the_shipped_forms_read() {
        let p: serde_json::Value =
            serde_json::from_str(sse_builtin::text("packs/base-ships/pack.json")).unwrap();
        let mut j = p["provides"]["other"]["built_forms"].clone();
        sse_reference::refs::resolve_refs(&mut j, &sse_reference::Reference::base()).unwrap();
        let r: super::FormRules = serde_json::from_value(j).unwrap();
        assert_eq!(r.types.len(), 12);
        for t in &r.types {
            for s in &t.settings {
                assert!(s.min < s.max && !s.what.is_empty(), "{} {}", t.id, s.id);
            }
        }
    }
}
