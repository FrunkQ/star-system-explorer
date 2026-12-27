//! FTL rules as data (example packs note 4A, accepted by Alex 23 Nov 2026): one simple, flexible shape for every
//! setting's faster-than-light rule. Each rule states five plain things: where a leg may start and end, what the
//! crew does, what it costs, what can go wrong and how messages travel. Where a leg may start and end is a list of
//! places, any of which will do:
//!
//! - clear of a gravity well by a multiple of a body's size (Traveller's 100 diameters, of the star or of every
//!   world), or of its Hill sphere;
//! - a Lagrange point, where the pulls balance (L1 to L5 of a world about its star);
//! - a gate, a construct placed in the system (found, not built);
//! - near the star, inside so many of its radii (a drive that must be set off close in);
//! - anywhere.
//!
//! The universe owns the rule (YD16, parts yard design section 17): packs list theirs under `ftl_rules`, and a
//! ship's drive (`FtlDrive`) names one and carries only its own numbers. A rule no pack in force lists leaves the
//! drive inert, and the planner says so. The rule also says what cancelling does (a jump cannot be stopped; a
//! constant speed drops out where it is) and how fast the ship comes out.
//!
//! `jump_map` answers where in a system a leg may begin at a time, for the chart to draw as a HUD layer and for the
//! voyage finder to reach. The numbers in a rule are the pack's; nothing here is a law of physics (the honesty mark
//! is the pack's own `fictional`).

use crate::kepler::V3;
use crate::voyage::StarWell;
use crate::{NavSystem, Ship, G0};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::quantity::consts::DAY;
use std::collections::BTreeMap;

const AU: f64 = sse_core::sheet::AU;

/// What a body's size is measured by, for a "clear of" limit.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Measure {
    Diameter,
    Radius,
    /// The body's Hill sphere about its star (its own gravity's reach).
    Hill,
}

/// Which bodies a limit applies to.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "which")]
pub enum Which {
    /// The primary star only.
    Star,
    /// The star and every world.
    Every,
    /// The star and the worlds at least this massive, Earth masses.
    Massive { min_earth: f64 },
}

/// One kind of place a leg may start or end.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum Place {
    /// Outside every listed body's limit: `multiple` × its size.
    ClearOf {
        multiple: f64,
        of: Measure,
        bodies: Which,
    },
    /// At a world's Lagrange points (1 to 5), within `within` of its Hill radius (default 0.1).
    Lagrange {
        points: Vec<u8>,
        bodies: Which,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        within: Option<f64>,
    },
    /// Where gravity (star and worlds together) is below (or above, `above: true`) this level, m/s²: "out of
    /// the well", or a drive that must come into one to discharge.
    Gravity {
        m_s2: f64,
        #[serde(default)]
        above: bool,
    },
    /// Above or below the star's poles, this far out, au (fixed-point settings).
    Poles {
        au: f64,
        within_au: f64,
    },
    /// At a gate: a placed construct of this template or tag, and optionally only to its linked partner.
    Gate {
        #[serde(default, skip_serializing_if = "String::is_empty")]
        construct: String,
        #[serde(default)]
        linked: bool,
    },
    /// Close in: within this many of the star's radii.
    NearStar {
        radii: f64,
    },
    Anywhere,
}

/// How messages travel in the setting.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "by")]
pub enum Messages {
    /// Radio at light speed: the delay is the distance.
    Light,
    /// Only aboard ships: news moves as fast as the fastest courier.
    Ships,
    /// FTL radio: `times_light` the speed of light, out to `range_pc` (none: no limit).
    Radio {
        times_light: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        range_pc: Option<f64>,
    },
    Instant,
}

/// How long a leg takes (apart from fuel). Time aboard is the same as time at home unless `aboard_per_home` says.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "form")]
pub enum Duration {
    Instant,
    /// The same whatever the distance (Traveller: about a week), with a spread for dice.
    Fixed {
        days: f64,
        #[serde(default)]
        spread_days: f64,
    },
    /// So many days per parsec at a drive rating of 1, divided by the ship's rating.
    PerParsec {
        days_at_rating_1: f64,
    },
    /// A speed from the rating, in light speeds: `times_light` × rating ^ `power` (the rating cubed: power 3).
    Formula {
        times_light: f64,
        power: f64,
    },
}

impl Duration {
    /// Days at home for a leg of `d_pc` by a drive of `rating`.
    pub fn home_days(&self, d_pc: f64, rating: f64) -> f64 {
        match self {
            Duration::Instant => 0.0,
            Duration::Fixed { days, .. } => *days,
            Duration::PerParsec { days_at_rating_1 } => days_at_rating_1 * d_pc / rating.max(1e-9),
            Duration::Formula { times_light, power } => {
                let c = times_light * m::pow(rating.max(1e-9), *power);
                // Distance over speed.
                d_pc * sse_core::sheet::PC / (sse_core::sheet::C * c) / sse_core::sheet::DAY
            }
        }
    }
}

/// What happens when a leg under way is called off.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stopping {
    /// It cannot be stopped: the ship comes out where the leg ends.
    Never,
    /// The ship drops out where it is.
    DropsOut,
}

/// How fast the ship moves, against the stars, when it comes out.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExitSpeed {
    /// As fast as it went in, the same way.
    #[default]
    Kept,
    /// At rest, whatever it went in with.
    Rest,
}

/// A setting's FTL rule: the six plain fields every rule states.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FtlRule {
    pub id: String,
    pub name: String,
    /// none, jump, hop, formula, rate or gate (the family; the numbers live in the ship's drive).
    pub family: String,
    /// Where a leg may start, and where it may end: any listed place will do. Empty: anywhere.
    #[serde(default)]
    pub start: Vec<Place>,
    #[serde(default)]
    pub end: Vec<Place>,
    /// What the crew does on the way (awake, asleep, at risk), in words.
    #[serde(default)]
    pub crew: String,
    /// How long a leg takes, at home; time aboard is `aboard_per_home` of it (1 unless the pack says).
    pub duration: Duration,
    #[serde(default = "one")]
    pub aboard_per_home: f64,
    /// What it costs, in words (fuel; the figures live in the ship's drive).
    #[serde(default)]
    pub cost: String,
    /// What can go wrong, for the GM to weigh: never a refusal.
    #[serde(default)]
    pub risks: Vec<String>,
    pub messages: Messages,
    /// Past a named ceiling of physics: shown as fictional on the GM's view.
    #[serde(default)]
    pub fictional: bool,
    /// Count and pay for whole parsecs, rounded up (Traveller-like rules).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub whole_parsecs: bool,
    /// What calling a leg off does; unsaid, `stopping()` answers from how long a leg takes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stopping: Option<Stopping>,
    /// How fast the ship comes out; unsaid, as fast as it went in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exit_speed: Option<ExitSpeed>,
}

fn one() -> f64 {
    1.0
}
fn hydrogen() -> String {
    "hydrogen".into()
}

impl FtlRule {
    /// What calling a leg off does: the rule's word, or, unsaid, a leg at a speed drops out where it is and one
    /// that takes the same time whatever its length cannot be stopped (it is nowhere in between).
    pub fn stopping(&self) -> Stopping {
        self.stopping.unwrap_or(if self.has_speed() {
            Stopping::DropsOut
        } else {
            Stopping::Never
        })
    }
    /// Its legs have a speed (time grows with distance), so a ship has a place on the way.
    pub fn has_speed(&self) -> bool {
        matches!(
            self.duration,
            Duration::PerParsec { .. } | Duration::Formula { .. }
        )
    }
    /// The parsecs a leg of `d_pc` counts as.
    pub fn counted(&self, d_pc: f64) -> f64 {
        if self.whole_parsecs {
            m::ceil(d_pc - 1e-9).max(1.0)
        } else {
            d_pc
        }
    }
    /// The effective speed of a leg by a drive of `rating`, in light speeds; none for a leg with no speed.
    pub fn times_light(&self, rating: f64) -> Option<f64> {
        let days = self.duration.home_days(1.0, rating);
        (self.has_speed() && days > 0.0).then(|| crate::voyage::PC_M / (days * DAY) / light())
    }
}

/// The speed of light in force, m/s (the physics door).
fn light() -> f64 {
    sse_physics::in_force().constants().c
}

/// A ship's own faster-than-light drive: which rule it runs on, and only the numbers that are the drive's.
/// Where it may start and how long a leg takes are the rule's.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FtlDrive {
    /// The rule's id, among the `ftl_rules` in force.
    pub rule: String,
    /// The drive's rating: the N of "Jump-N", or what the rule's speed is worked from.
    #[serde(default = "one")]
    pub rating: f64,
    /// Longest single leg, parsecs. Unsaid: the rating, where the rule's time does not depend on it; for a
    /// speed, as far as the tank and the planner's settings reach.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub longest_pc: Option<f64>,
    /// Fuel burnt per parsec, tonnes.
    #[serde(default)]
    pub fuel_t_per_pc: f64,
    /// Fuel burnt each time it is used, whatever the distance, tonnes.
    #[serde(default, skip_serializing_if = "zero")]
    pub fuel_t_per_use: f64,
    /// What its tanks hold, tonnes.
    #[serde(default)]
    pub tank_t: f64,
    /// Aboard now (default: full).
    #[serde(default)]
    pub fuel_t: Option<f64>,
    #[serde(default = "hydrogen")]
    pub fuel: String,
    /// The maker's words for this drive, shown with it.
    #[serde(default)]
    pub about: String,
}
fn zero(x: &f64) -> bool {
    *x == 0.0
}

impl FtlDrive {
    pub fn fuel(&self) -> f64 {
        self.fuel_t
            .unwrap_or(self.tank_t)
            .clamp(0.0, self.tank_t.max(0.0))
    }
}

/// The rules in force, by id: every pack of the stack adds its own, a higher pack's over a lower's.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct FtlRules(pub BTreeMap<String, FtlRule>);

impl sse_physics::Settings for FtlRules {
    const KEY: &'static str = "ftl_rules";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let mut out = BTreeMap::new();
        for p in stack {
            let Some(v) = p.provides.other.get(Self::KEY) else {
                continue;
            };
            let rules: Vec<FtlRule> = serde_json::to_value(v)
                .and_then(serde_json::from_value)
                .map_err(|e| format!("{}: ftl_rules: {e}", p.id))?;
            out.extend(rules.into_iter().map(|r| (r.id.clone(), r)));
        }
        Ok(FtlRules(out))
    }
}

/// The rules in force (the settings door).
pub fn rules() -> std::sync::Arc<FtlRules> {
    sse_physics::read::<FtlRules>()
}

/// A ship's drive together with the rule it runs on: what the voyage finder reads.
#[derive(Clone, PartialEq, Debug)]
pub struct Drive {
    pub own: FtlDrive,
    pub rule: FtlRule,
}

impl FtlRules {
    /// The ship's drive under the rules in force: none when it has none, and why it does nothing when no pack in
    /// force carries its rule or the rule starts and ends only at gates.
    pub fn drive(&self, ship: &Ship) -> Result<Option<Drive>, String> {
        let Some(own) = &ship.ftl else {
            return Ok(None);
        };
        let Some(rule) = self.0.get(&own.rule) else {
            return Err(format!(
                "its faster-than-light drive runs on the rule {}, which this universe does not have, so it does nothing here",
                own.rule
            ));
        };
        let only_gates =
            |p: &[Place]| !p.is_empty() && p.iter().all(|p| matches!(p, Place::Gate { .. }));
        if only_gates(&rule.start) || only_gates(&rule.end) {
            return Err(format!(
                "its faster-than-light drive ({}) works only at a gate",
                rule.name
            ));
        }
        Ok(Some(Drive {
            own: own.clone(),
            rule: rule.clone(),
        }))
    }
}

impl Drive {
    pub fn fuel(&self) -> f64 {
        self.own.fuel()
    }
    /// Fuel for one leg of `counted` parsecs, tonnes.
    pub fn need_t(&self, counted: f64) -> f64 {
        self.own.fuel_t_per_use + self.own.fuel_t_per_pc * counted
    }
    /// The longest leg it can make, parsecs, within the planner's own `limit_pc`.
    pub fn longest_pc(&self, limit_pc: f64) -> f64 {
        match self.own.longest_pc {
            Some(x) => x,
            None if !self.rule.has_speed() => self.own.rating,
            None if self.own.fuel_t_per_pc > 0.0 => {
                ((self.own.tank_t - self.own.fuel_t_per_use).max(0.0) / self.own.fuel_t_per_pc)
                    .min(limit_pc)
            }
            None => limit_pc,
        }
    }
    /// "Jump-2", or "Star drive, 43 times light".
    pub fn words(&self) -> String {
        match self.rule.times_light(self.own.rating) {
            Some(x) => format!("{}, {} times light", self.rule.name, light_words(x)),
            None => format!("Jump-{}", crate::voyage::fmt_pc(self.own.rating)),
        }
    }
}

/// A speed in light speeds, in words: whole numbers from 10 up, one decimal below.
pub fn light_words(x: f64) -> String {
    if x >= 10.0 {
        format!("{}", m::round(x) as i64)
    } else {
        crate::voyage::fmt_pc(m::round(x * 10.0) / 10.0)
    }
}

/// Speeding up then braking across a distance.
const CLEAR_BLOCK: &str = "sse.flight.burn_and_brake";

/// Days under the ship's own thrust (accelerating, then braking: 2√(d/a)) from where it waits at a star to the
/// nearest place the rule lets it start, or in from where the rule lets it end. The finder knows only the star, so
/// a place set by a world (its own limit, its Lagrange points, its Hill sphere) adds nothing here.
pub fn clear_days(ship: &Ship, places: &[Place], star: Option<StarWell>) -> f64 {
    let Some(w) = star else { return 0.0 };
    let r0 = w.parking_m();
    let from_star = |p: &Place| -> Option<f64> {
        Some(match p {
            Place::ClearOf {
                multiple,
                of: Measure::Diameter,
                ..
            } => (w.limit_m(*multiple) - r0).max(0.0),
            Place::ClearOf {
                multiple,
                of: Measure::Radius,
                ..
            } => (w.limit_m(0.5 * multiple) - r0).max(0.0),
            Place::NearStar { radii } => (r0 - w.limit_m(0.5 * radii)).max(0.0),
            Place::Gravity { m_s2, above } => {
                let r = w.gravity_radius_m(*m_s2);
                if *above { r0 - r } else { r - r0 }.max(0.0)
            }
            Place::Poles { au, .. } => m::sqrt(r0 * r0 + (au * AU) * (au * AU)),
            Place::Gate { .. } => return None,
            Place::ClearOf { .. } | Place::Lagrange { .. } | Place::Anywhere => 0.0,
        })
    };
    let d = places
        .iter()
        .filter_map(from_star)
        .fold(f64::INFINITY, f64::min);
    if !d.is_finite() {
        return 0.0;
    }
    let a = ship.accel_g.min(ship.g_limit).max(1e-6) * G0;
    let [t, _] = crate::sums::run(CLEAR_BLOCK, &[d, a]);
    t / DAY
}

/// What a faster-than-light leg keeps of its rule, written with the leg: what cancelling does, how fast the ship
/// comes out, its speed on the way, and the days spent getting clear at each end. Kept on the leg, so a flight
/// already made stays as it was if the universe's rule is changed later.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FtlLeg {
    pub rule: String,
    pub stopping: Stopping,
    #[serde(default)]
    pub exit_speed: ExitSpeed,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub times_light: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clear_days: Option<[f64; 2]>,
    /// How it moved against the stars when it went in, km/s; none: at rest.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enter_km_s: Option<V3>,
}

impl FtlLeg {
    pub fn of(rule: &FtlRule, rating: f64, clear: [f64; 2]) -> FtlLeg {
        FtlLeg {
            rule: rule.id.clone(),
            stopping: rule.stopping(),
            exit_speed: rule.exit_speed.unwrap_or_default(),
            times_light: rule.times_light(rating),
            clear_days: (clear != [0.0, 0.0]).then_some(clear),
            enter_km_s: None,
        }
    }
    /// How it moves against the stars when it comes out, km/s.
    pub fn leaves_km_s(&self) -> V3 {
        match self.exit_speed {
            ExitSpeed::Kept => self.enter_km_s.unwrap_or_default(),
            ExitSpeed::Rest => [0.0; 3],
        }
    }
    /// The share of the way made `t` seconds into a leg of `span` seconds: none before it goes in, then steady.
    /// None when the leg has no speed, so no place on the way.
    pub fn share(&self, t: f64, span: f64) -> Option<f64> {
        self.times_light?;
        let [a, b] = self.clear_days.unwrap_or_default().map(|d| d * DAY);
        let run = span - a - b;
        (run > 0.0).then(|| ((t - a) / run).clamp(0.0, 1.0))
    }
}

/// A sphere a leg may not start inside.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Keepout {
    pub body: String,
    pub name: String,
    pub centre_m: V3,
    pub radius_m: f64,
}

/// A point a leg may start at.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Point {
    pub body: String,
    pub name: String,
    /// "L1" to "L5", or "gate".
    pub what: String,
    pub at_m: V3,
    /// How close counts as there, m.
    pub within_m: f64,
}

/// Where in a system a leg may begin, at one time.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct JumpMap {
    pub t_s: f64,
    /// Clear of these to start (any one place kind that is a "clear of").
    pub keepouts: Vec<Keepout>,
    pub points: Vec<Point>,
    /// Gate constructs the rule asks for: placed by the campaign, read by the caller.
    pub gates: Vec<String>,
    /// Gravity contours: below (or above) this level counts, m/s²; the caller draws each body's contour.
    pub gravity: Vec<(f64, bool)>,
    /// Inside any of these counts (close to the star).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub inside: Vec<Keepout>,
    pub anywhere: bool,
    /// The rule in words, for the HUD's key.
    pub words: Vec<String>,
}

fn size_m(radius_m: f64, hill_m: f64, of: Measure) -> f64 {
    match of {
        Measure::Diameter => 2.0 * radius_m,
        Measure::Radius => radius_m,
        Measure::Hill => hill_m,
    }
}

fn picks(w: &Which, mass_earth: f64) -> bool {
    match w {
        Which::Star => false,
        Which::Every => true,
        Which::Massive { min_earth } => mass_earth >= *min_earth,
    }
}

fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
fn scale(a: V3, k: f64) -> V3 {
    [a[0] * k, a[1] * k, a[2] * k]
}
fn norm(a: V3) -> f64 {
    m::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

/// A world's Lagrange point about its star at its position `r` (star at the origin), velocity `v`: L1 and L2 at
/// the Hill radius inside and outside, L3 opposite, L4 and L5 60° ahead and behind along the orbit.
fn lagrange(r: V3, v: V3, hill_m: f64, n: u8) -> Option<V3> {
    let d = norm(r);
    if d <= 0.0 {
        return None;
    }
    let u = scale(r, 1.0 / d);
    // The direction of motion, made square to r, in the orbit's plane.
    let along = {
        let k = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
        let t = [v[0] - k * u[0], v[1] - k * u[1], v[2] - k * u[2]];
        let tn = norm(t);
        if tn <= 0.0 {
            return None;
        }
        scale(t, 1.0 / tn)
    };
    let turn = |deg: f64| {
        let (s, c) = (m::sin(deg.to_radians()), m::cos(deg.to_radians()));
        add(scale(u, d * c), scale(along, d * s))
    };
    match n {
        1 => Some(scale(u, d - hill_m)),
        2 => Some(scale(u, d + hill_m)),
        3 => Some(scale(u, -d)),
        4 => Some(turn(60.0)),
        5 => Some(turn(-60.0)),
        _ => None,
    }
}

/// Where a leg may begin under `places` in `sys` at `t_s` (the start or the end list of a rule).
pub fn jump_map(sys: &NavSystem, places: &[Place], t_s: f64) -> JumpMap {
    let mut out = JumpMap {
        t_s,
        keepouts: vec![],
        points: vec![],
        gates: vec![],
        gravity: vec![],
        inside: vec![],
        anywhere: places.is_empty(),
        words: vec![],
    };
    for p in places {
        match p {
            Place::Anywhere => {
                out.anywhere = true;
                out.words.push("anywhere".into());
            }
            Place::ClearOf {
                multiple,
                of,
                bodies,
            } => {
                let r_star = sys.star_radius_m();
                let star_size = size_m(
                    r_star,
                    0.0,
                    if *of == Measure::Hill {
                        Measure::Radius
                    } else {
                        *of
                    },
                );
                out.keepouts.push(Keepout {
                    body: String::new(),
                    name: sys.name.clone(),
                    centre_m: [0.0; 3],
                    radius_m: multiple * star_size,
                });
                for b in sys.bodies.iter().filter(|b| picks(bodies, b.mass_earth)) {
                    let (r, _) = sys.at(b, t_s);
                    let size = size_m(b.radius_m, b.hill_m(sys.star_mass_msun), *of);
                    out.keepouts.push(Keepout {
                        body: b.address.clone(),
                        name: b.name.clone(),
                        centre_m: r,
                        radius_m: multiple * size,
                    });
                }
                let what = match of {
                    Measure::Diameter => "diameters",
                    Measure::Radius => "radii",
                    Measure::Hill => "Hill radii",
                };
                let whose = match bodies {
                    Which::Star => "the star".to_string(),
                    Which::Every => "the star and every world".to_string(),
                    Which::Massive { min_earth } => {
                        format!("the star and every world of {min_earth} Earth masses or more")
                    }
                };
                out.words
                    .push(format!("clear of {whose} by {multiple} {what}"));
            }
            Place::Lagrange {
                points,
                bodies,
                within,
            } => {
                for b in sys.bodies.iter().filter(|b| picks(bodies, b.mass_earth)) {
                    let (r, v) = sys.at(b, t_s);
                    let hill = b.hill_m(sys.star_mass_msun);
                    for &n in points {
                        if let Some(at) = lagrange(r, v, hill, n) {
                            out.points.push(Point {
                                body: b.address.clone(),
                                name: b.name.clone(),
                                what: format!("L{n}"),
                                at_m: at,
                                within_m: within.unwrap_or(0.1) * hill,
                            });
                        }
                    }
                }
                let ls: Vec<String> = points.iter().map(|n| format!("L{n}")).collect();
                out.words.push(format!(
                    "at a world's {} (where the pulls balance)",
                    ls.join(", ")
                ));
            }
            Place::Gate { construct, linked } => {
                out.gates.push(construct.clone());
                let g = if construct.is_empty() {
                    "a gate".to_string()
                } else {
                    format!("a {construct}")
                };
                out.words.push(format!(
                    "at {g}{}",
                    if *linked {
                        ", to its linked partner only"
                    } else {
                        ""
                    }
                ));
            }
            Place::Gravity { m_s2, above } => {
                out.gravity.push((*m_s2, *above));
                out.words.push(format!(
                    "where gravity is {} {m_s2} m/s²",
                    if *above { "above" } else { "below" }
                ));
            }
            Place::NearStar { radii } => {
                out.inside.push(Keepout {
                    body: String::new(),
                    name: sys.name.clone(),
                    centre_m: [0.0; 3],
                    radius_m: radii * sys.star_radius_m(),
                });
                out.words.push(format!("within {radii} radii of the star"));
            }
            Place::Poles { au, within_au } => {
                for (n, z) in [("above the pole", 1.0), ("below the pole", -1.0)] {
                    out.points.push(Point {
                        body: String::new(),
                        name: sys.name.clone(),
                        what: n.into(),
                        at_m: [0.0, 0.0, z * au * AU],
                        within_m: within_au * AU,
                    });
                }
                out.words
                    .push(format!("{au} au above or below the star's poles"));
            }
        }
    }
    out
}

/// Is a position (star at the origin) a place a leg may begin, by this map? Outside every keepout of a
/// "clear of", or near a point. Gates are the caller's: it knows where its constructs are.
pub fn may_begin(map: &JumpMap, at: V3) -> bool {
    may_begin_in(map, None, at)
}

/// The total gravity at a point (star and worlds), m/s².
pub fn gravity_at(sys: &NavSystem, t_s: f64, at: V3) -> f64 {
    let mut g = [0.0; 3];
    let mut pull = |c: V3, mu: f64| {
        let d = [c[0] - at[0], c[1] - at[1], c[2] - at[2]];
        let r = norm(d).max(1.0);
        g = add(g, scale(d, mu / (r * r * r)));
    };
    pull([0.0; 3], sys.mu());
    for b in &sys.bodies {
        pull(sys.at(b, t_s).0, b.mu());
    }
    norm(g)
}

/// As `may_begin`, reading gravity conditions from the system when one is given.
pub fn may_begin_in(map: &JumpMap, sys: Option<&NavSystem>, at: V3) -> bool {
    if let Some(s) = sys {
        if map.gravity.iter().any(|&(lvl, above)| {
            let g = gravity_at(s, map.t_s, at);
            if above {
                g >= lvl
            } else {
                g <= lvl
            }
        }) {
            return true;
        }
    }
    if map.anywhere {
        return true;
    }
    let from = |k: &Keepout| {
        norm([
            at[0] - k.centre_m[0],
            at[1] - k.centre_m[1],
            at[2] - k.centre_m[2],
        ])
    };
    if map.inside.iter().any(|k| from(k) <= k.radius_m) {
        return true;
    }
    let clear = !map.keepouts.is_empty() && map.keepouts.iter().all(|k| from(k) >= k.radius_m);
    let near = map
        .points
        .iter()
        .any(|p| norm([at[0] - p.at_m[0], at[1] - p.at_m[1], at[2] - p.at_m[2]]) <= p.within_m);
    clear || near
}
