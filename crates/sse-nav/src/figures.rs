//! LA1: what a craft is, for landing and launching, read off its own parts.
//!
//! A build says only what it is made of. From that this file works out what
//! the ways down and up ask of it: its size and outline, its closed volume,
//! its middle of mass with tanks full and empty, what it shows the air end on
//! and belly on, which face can take the heat, which engines can hold it up
//! and what it can stand on. Nothing is guessed in silence: a figure no part
//! gives is named in `unknown`.
//!
//! Layout: the builder's own (`packages/renderer/src/ship-build.ts`,
//! `placeBuild`), so a craft is judged as it is drawn. Frame: x forward from
//! its lowest closed part, y starboard, z up, metres. Outline, volume and
//! silhouettes are counted on one grid of small boxes, so parts inside each
//! other are counted once.

use crate::balloon::Bag;
use crate::build::{as_built, BuiltPart, Palette, Recipe, Totals};
use crate::part::Part;
use crate::sums::Stores;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

type V3 = [f64; 3];
/// Columns: a part's own along, across and up, in the build's frame.
type Axes = [V3; 3];
const SQUARE: Axes = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
const END_FOR_END: Axes = [[-1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, 1.0]];

/// Parts with no weight that take up less of the craft than this are left out of the count, and said so.
const NO_PUSH: &str = "no push for";
const NO_LOAD: &str = "how much propellant it holds";
const SMALL_SHARE: f64 = 0.02;

/// base-ships `ship_design.abilities`, as much of it as a landing reads.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AbilityRules {
    pub shields: Vec<ShieldRow>,
    pub nose_over_base: f64,
    pub cd: Drag,
    pub legs: Legs,
    pub landing: LandingRules,
    pub wing: WingRules,
    pub chutes: ChuteRules,
}
/// How parachutes open and hold where a craft's parts say only how wide they are (LA4).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ChuteRules {
    /// The small one that opens first, and the one it lands on.
    pub first: ChuteRule,
    pub main: ChuteRule,
    /// What each of several side by side still holds of what it would alone.
    pub crowded: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ChuteRule {
    pub cd: f64,
    pub max_mach: f64,
    pub max_q_pa: f64,
    pub fill_s: f64,
    /// How high over the ground, where its part does not say.
    pub opens_m: f64,
}
/// How wings are flown where the craft's parts do not say (LA3).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WingRules {
    pub cl_max: f64,
    pub span_efficiency: f64,
    pub entry_nose_up_deg: f64,
    pub spare_speed: f64,
    pub flare_lift: f64,
    pub brakes: f64,
    pub brakes_after_s: f64,
    pub wheels_speed_m_s: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ShieldRow {
    /// reusable or ablative.
    pub kind: String,
    pub name: String,
    pub max_heat_flux_w_m2: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Drag {
    pub shield: f64,
    pub open: f64,
    pub skin: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Legs {
    pub max_touchdown_m_s: f64,
}
/// What a landing asks that no part says yet.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LandingRules {
    /// Lift for each unit of drag of a hull held belly first.
    pub belly_l_over_d: f64,
    /// How far an engine swivels in its mount where its part does not say, degrees.
    pub swivel_deg: f64,
    /// The fastest a craft may come down on its own blunt shield, m/s.
    pub base_touchdown_m_s: f64,
}

/// One slice of the craft, across it.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Slice {
    /// From its stern, m.
    pub x_m: f64,
    /// Its widest there, m.
    pub width_m: f64,
    /// What is shut in there, and what any part takes up, m².
    pub closed_m2: f64,
    pub outside_m2: f64,
}

/// A craft's level wings.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Span {
    /// Tip to tip, m.
    pub span_m: f64,
    /// With the part of the body between them, m².
    pub area_m2: f64,
}
/// What its landing wheels bear, m/s.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Rolls {
    pub sink_m_s: Option<f64>,
    pub speed_m_s: Option<f64>,
}

/// What it stands on.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Stands {
    /// Legs round its stern: it stands on its tail.
    TailLegs,
    /// Feet under its belly.
    BellyFeet,
    Wheels,
    /// The blunt shield it came in on.
    Base,
    /// Bags of gas or a core that crushes.
    Cushion,
    /// Its own wheels or feet, let down to the ground on lines.
    Lowered,
    Nothing,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Face {
    Nose,
    Tail,
    Belly,
}

/// The face that takes the heat.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct HeatFace {
    pub part: String,
    pub face: Face,
    pub nose_radius_m: f64,
    pub max_heat_flux_w_m2: f64,
    /// The rules' row it was read as; none: its part's own figure.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taken_as: Option<String>,
}

/// Engines that push one way, together.
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize)]
pub struct Push {
    pub n: u32,
    pub thrust_n: f64,
    pub exhaust_m_s: f64,
    /// In the air at sea level, where their parts say it differs.
    pub sea_thrust_n: f64,
    pub sea_exhaust_m_s: f64,
    /// Of those that swivel: how far, degrees, and where they push from, m from the stern.
    pub swivel_deg: f64,
    pub swivel_at_m: f64,
    /// How far past full they may push for a moment, and how long, s: the least of those that say (LA8).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub over_push: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub over_s: Option<f64>,
}

/// One part's weight, for how hard the craft is to turn end over end.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Lump {
    pub hull_kg: f64,
    pub held_kg: f64,
    /// Its middle from the stern, m.
    pub x_m: f64,
    pub gyration_m: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Figures {
    pub name: String,
    pub dry_kg: f64,
    pub propellant_kg: f64,
    pub length_m: f64,
    pub width_m: f64,
    /// Shut in (what can hold it up in a liquid), and all it takes up.
    pub closed_m3: f64,
    pub outside_m3: f64,
    /// From stern to nose.
    #[serde(skip)]
    pub outline: Vec<Slice>,
    /// The middle of its mass from its stern, tanks full and empty.
    pub middle_full_m: V3,
    pub middle_dry_m: V3,
    #[serde(skip)]
    pub lumps: Vec<Lump>,
    /// What it shows the air end on, and belly on.
    pub front_m2: f64,
    pub belly_m2: f64,
    /// Engines that push along it, and those that push up from under it.
    pub astern: Push,
    pub down: Push,
    pub stands: Stands,
    pub legs: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shield: Option<HeatFace>,
    /// The heat its bare hull takes, where its largest part says, W/m².
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hull_heat_w_m2: Option<f64>,
    /// Its level wings: a fin holds nothing up.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wings: Option<Span>,
    /// Wheels it lands on, folded away or not: the sink and the speed they bear.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wheels: Option<Rolls>,
    /// Its weight is given for the whole craft and not by its parts: they are its shape, and what is not among them may
    /// still be aboard.
    pub shape_only: bool,
    /// Made to come down through air: a crew capsule, or one on a blunt shield.
    pub capsule: bool,
    /// The part that comes home on its own shield and parachutes, the rest left behind to burn.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub home: Option<Home>,
    /// Parachutes the whole craft comes down on, on any part of it (LA6): a small one, and the one it lands on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub drogues: Option<Canopies>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mains: Option<Canopies>,
    /// The lift its whole shape makes as it comes in, over its drag.
    pub entry_lift: f64,
    /// Let fall as its engines light: a shield and a shell that are done with, kg.
    pub drops_kg: f64,
    /// What it meets the ground on that squashes: bags of gas, a crushable core.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cushion: Option<Cushion>,
    /// What brakes it lets it go this high over the ground, and it falls the rest, m.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub let_go_m: Option<f64>,
    /// Its engines or blades take over at least this high, m.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lights_m: Option<f64>,
    /// Rockets that fire once in the last metre.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub brakes: Option<crate::descent::Brakes>,
    /// Blades that hold it up by pushing on the air (LA7).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blades: Option<Blades>,
    /// Its engines hang it this far under them and fly away when it stands: a sky crane, m.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lowered_m: Option<f64>,
    /// A bag of light gas, packed away until it is filled (LA5).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bag: Option<Bag>,
    /// Driven over the ground, or held up by an air (`vehicle.moves` of its design says the second).
    pub drives: bool,
    pub flies: bool,
    /// A part of it is in no pack loaded.
    pub parts_missing: bool,
    /// What no part gives.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub unknown: Vec<String>,
    /// How many of those are only about its engines and what they burn.
    #[serde(skip)]
    pub unknown_push: usize,
    /// Small gaps the answer is given in spite of.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub not_counted: Vec<String>,
}

/// A crew capsule as it comes home, from its own part's figures.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Home {
    pub key: String,
    pub name: String,
    pub kg: f64,
    pub radius_m: f64,
    /// Its stern and its nose along the whole craft, m.
    pub from_m: f64,
    pub to_m: f64,
    /// Its middle, up from its stern, m: a cone's is low in it.
    #[serde(skip)]
    pub middle_m: f64,
    pub shield: HeatFace,
    pub lift_to_drag: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub drogues: Option<Canopies>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mains: Option<Canopies>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub brakes: Option<crate::descent::Brakes>,
}
/// Blades as its parts give them, all together (`sse.fly.lift_and_hover`).
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize)]
pub struct Blades {
    pub area_m2: f64,
    pub disc_m2: f64,
    pub tip_m_s: f64,
    pub sweep_share: f64,
    pub lift_coef: f64,
    pub power_w: f64,
    pub merit: f64,
}

/// Parachutes that open together: how many, their cloth in all, and how high.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Canopies {
    pub n: f64,
    pub area_m2: f64,
    /// Height over the ground they open at, m.
    pub opens_m: Option<f64>,
    /// Where they are not of the usual kind: how hard they hold, and the fastest wind they open in.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cd: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub most_mach: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fill_s: Option<f64>,
}
/// Something that squashes between a craft and the ground.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Cushion {
    pub depth_m: f64,
    /// The hardest it may slow what is on it, g.
    pub most_g: f64,
    /// Its mean push as it squashes, over its hardest: one for a core that crushes evenly, about a half for a bag of gas.
    pub even: f64,
}

struct Placed {
    key: String,
    place: String,
    part: Part,
    /// Its middle (a flat part's: the middle of its root).
    c: V3,
    a: Axes,
    /// Which way a flat part reaches from its root, by the clock.
    roll: f64,
}

fn turned(a: &Axes, v: V3) -> V3 {
    core::array::from_fn(|i| a[0][i] * v[0] + a[1][i] * v[1] + a[2][i] * v[2])
}
fn times(a: &Axes, b: &Axes) -> Axes {
    [turned(a, b[0]), turned(a, b[1]), turned(a, b[2])]
}
fn plus(a: V3, b: V3) -> V3 {
    core::array::from_fn(|i| a[i] + b[i])
}
// plumbing: a way round a circle as across and up (geometry)
fn clock(deg: f64) -> (f64, f64) {
    let a = deg.to_radians();
    (m::sin(a), m::cos(a))
}
/// A turn about a part's own length.
fn about(deg: f64) -> Axes {
    let (s, c) = clock(deg);
    [[1.0, 0.0, 0.0], [0.0, c, s], [0.0, -s, c]]
}
/// Axes whose length lies along `f`, up kept where it can be.
// plumbing: a square frame on a given direction (geometry)
fn facing(f: V3) -> Axes {
    let n = m::sqrt(f[0] * f[0] + f[1] * f[1] + f[2] * f[2]).max(1e-12);
    let x = f.map(|v| v / n);
    if x[0].abs() > 0.9 {
        return if x[0] > 0.0 { SQUARE } else { END_FOR_END };
    }
    let up = m::hypot(x[0], x[1]);
    let z = if x[2].abs() > 0.9 {
        [-x[2].signum(), 0.0, 0.0]
    } else {
        [-x[2] * x[0] / up, -x[2] * x[1] / up, up]
    };
    let y = [
        z[1] * x[2] - z[2] * x[1],
        z[2] * x[0] - z[0] * x[2],
        z[0] * x[1] - z[1] * x[0],
    ];
    [x, y, z]
}

fn flat(p: &Part) -> bool {
    matches!(p.shape.hint.as_str(), "panel" | "dish")
}

/// Where each part is, as the builder draws it.
// plumbing: parts laid end to end and round each other (geometry)
fn layout(r: &Recipe, palette: &Palette) -> Vec<Placed> {
    let mut out: Vec<Placed> = vec![];
    for b in &r.parts {
        let Some(p) = palette.parts.get(&b.part).map(|p| as_built(p, b)) else {
            continue;
        };
        let at = b.at.clone().unwrap_or_default();
        let place = b.place.clone().unwrap_or_else(|| "front".into());
        let (l, rad) = (p.shape.length_m, p.shape.radius_m);
        let (mut c, mut a, mut roll) = ([l / 2.0, 0.0, 0.0], SQUARE, 0.0);
        if let Some(on) = &b.on {
            let Some(q) = out.iter().find(|q| &q.key == on) else {
                continue;
            };
            let (lc, rc) = (q.part.shape.length_m, q.part.shape.radius_m);
            let off = |v: V3| plus(q.c, turned(&q.a, v));
            let (s, k) = clock(at.clock_deg);
            let (ry, rz) = (at.ring_m * s, at.ring_m * k);
            a = q.a;
            match place.as_str() {
                "front" => c = off([(lc + l) / 2.0 - at.sink_m, ry, rz]),
                "behind" => c = off([-(lc + l) / 2.0, ry, rz]),
                "bay" => c = q.c,
                "hull" => {
                    let held = p
                        .points
                        .iter()
                        .find(|x| x.id == "hang")
                        .map_or(l / 2.0, |x| x.at[0]);
                    let along = at.along.unwrap_or(0.5).clamp(0.0, 1.0);
                    let out_m = rc + at.out_m + if flat(&p) { 0.0 } else { rad };
                    c = off([
                        -lc / 2.0 + along * lc + l / 2.0 - held,
                        out_m * s,
                        out_m * k,
                    ]);
                    roll = at.clock_deg + at.turn_deg;
                }
                _ => {
                    let taken = |id: &str| {
                        r.parts.iter().any(|x| {
                            x.key != b.key
                                && x.on == b.on
                                && x.at.as_ref().and_then(|y| y.point.as_deref()) == Some(id)
                        })
                    };
                    let port = q.part.points.iter().find(|x| {
                        x.place == "port" && at.point.as_ref().map_or(!taken(&x.id), |n| n == &x.id)
                    });
                    let Some(pt) = port else { continue };
                    let base = off([pt.at[0] - lc / 2.0, pt.at[1], pt.at[2]]);
                    a = times(&q.a, &facing(pt.facing));
                    if flat(&p) {
                        a = times(&a, &[[0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]]);
                        c = base;
                        roll = 90.0;
                    } else {
                        c = plus(base, a[0].map(|v| v * l / 2.0));
                    }
                }
            }
        }
        if place != "hull" && at.turn_deg != 0.0 {
            a = times(&a, &about(at.turn_deg));
        }
        if at.flip {
            a = times(&a, &END_FOR_END);
        }
        out.push(Placed {
            key: b.key.clone(),
            place,
            part: p,
            c,
            a,
            roll,
        });
    }
    out
}

impl Placed {
    /// How far any of it is from its middle.
    // plumbing: the corner of a box furthest from its middle (geometry)
    fn reach(&self) -> f64 {
        let s = &self.part.shape;
        let wide = match &s.solids {
            Some(b) => b
                .iter()
                .flat_map(|b| &b.stations)
                .flat_map(|t| &t.corners)
                .fold(0.0, |k: f64, c| k.max(m::hypot(c[0], c[1])))
                .max(1.0),
            None => 1.0,
        } * s.radius_m;
        m::hypot(s.length_m / 2.0, wide.max(self.span()))
    }
    fn span(&self) -> f64 {
        let s = &self.part.shape;
        s.span_m.unwrap_or(2.0 * s.radius_m)
    }
    /// Whether a place is within it. `thin`: the least it counts as being thick, m.
    // plumbing: is a point inside a turned outline, a box or a plate (geometry)
    fn holds(&self, at: V3, thin: f64) -> bool {
        let s = &self.part.shape;
        let d: V3 = core::array::from_fn(|i| at[i] - self.c[i]);
        let own: V3 = core::array::from_fn(|i| (0..3).map(|j| self.a[i][j] * d[j]).sum());
        let u = own[0] + s.length_m / 2.0;
        if u < -thin || u > s.length_m + thin {
            return false;
        }
        let f = (u / s.length_m.max(1e-9)).clamp(0.0, 1.0);
        if let Some(solids) = &s.solids {
            return solids.iter().any(|b| {
                b.stations.windows(2).any(|w| {
                    let gap = w[1].at - w[0].at;
                    if gap <= 0.0 || f < w[0].at || f > w[1].at {
                        return false;
                    }
                    let k = (f - w[0].at) / gap;
                    let c: Vec<[f64; 2]> = w[0]
                        .corners
                        .iter()
                        .zip(&w[1].corners)
                        .map(|(p, q)| {
                            [
                                (p[0] + k * (q[0] - p[0])) * s.radius_m,
                                (p[1] + k * (q[1] - p[1])) * s.radius_m,
                            ]
                        })
                        .collect();
                    within(&c, own[1], own[2])
                })
            });
        }
        match s.hint.as_str() {
            "panel" | "dish" => {
                let (sn, cs) = clock(self.roll);
                let out = own[1] * sn + own[2] * cs;
                let across = own[1] * cs - own[2] * sn;
                let span = self.span();
                if across.abs() > thin || out < 0.0 || out > span {
                    return false;
                }
                let k = out / span.max(1e-9);
                let chord = s.length_m * (1.0 - k * (1.0 - s.taper.unwrap_or(1.0)));
                // Swept toward the stern as it reaches out, its fore edge first.
                let fore = s.length_m - s.sweep_m.unwrap_or(0.0) * k;
                u <= fore && u >= fore - chord
            }
            "box" => own[1].abs() <= self.span() / 2.0 && own[2].abs() <= s.radius_m,
            _ => {
                let wide = match &s.profile {
                    Some(p) if p.len() >= 2 => p
                        .windows(2)
                        .find(|w| f >= w[0][0] && f <= w[1][0])
                        .map_or(0.0, |w| {
                            let gap = (w[1][0] - w[0][0]).max(1e-9);
                            w[0][1] + (f - w[0][0]) / gap * (w[1][1] - w[0][1])
                        }),
                    _ => 1.0,
                };
                m::hypot(own[1], own[2]) <= wide * s.radius_m
            }
        }
    }
}

/// The middle of a turned shape, as a share of its length from its aft end: a cone's is low in it.
// plumbing: slices of cones, their volumes and moments (geometry)
fn heart(s: &crate::part::Shape) -> f64 {
    let Some(p) = s
        .profile
        .as_ref()
        .filter(|_| !matches!(s.hint.as_str(), "panel" | "dish" | "box" | "truss"))
    else {
        return 0.5;
    };
    let (mut whole, mut moment) = (0.0, 0.0);
    for w in p.windows(2) {
        let (h, a, b) = (w[1][0] - w[0][0], w[0][1], w[1][1]);
        let v = h * (a * a + a * b + b * b) / 3.0;
        whole += v;
        moment += w[0][0] * v + h * h * (a * a + 2.0 * a * b + 3.0 * b * b) / 12.0;
    }
    if whole > 0.0 {
        moment / whole
    } else {
        0.5
    }
}

/// Whether a point is inside an outline of corners.
fn within(c: &[[f64; 2]], y: f64, z: f64) -> bool {
    let n = c.len();
    let mut inside = false;
    for i in 0..n {
        let (p, q) = (c[i], c[(i + 1) % n]);
        if (p[1] > z) != (q[1] > z) && y < p[0] + (z - p[1]) / (q[1] - p[1]) * (q[0] - p[0]) {
            inside = !inside;
        }
    }
    inside
}

/// Kinds of part whose walls are shut.
const CLOSED: &[&str] = &["tank", "store", "stage", "habitat", "pod", "node"];
/// Kinds folded away or too open to stop the air, and what stands outside the hull.
const FOLDED: &[&str] = &[
    "radiator",
    "solar",
    "dish",
    "truss",
    "legs",
    "light",
    "sensor",
    "decoration",
];

/// The figure that makes a part a gas bag: the molar mass of what fills it, g/mol.
const LIFTS: &str = "gas_molar_g";
fn lifts(p: &Part) -> bool {
    p.figures.contains_key(LIFTS)
}

/// The grid: slices along it, and boxes across it each way.
const ALONG: usize = 72;
const ACROSS: usize = 40;

struct Grid {
    outline: Vec<Slice>,
    closed_m3: f64,
    outside_m3: f64,
    front_m2: f64,
    belly_m2: f64,
    /// Lowest and highest corner.
    lo: V3,
    hi: V3,
}

// plumbing: small boxes counted, for volumes and silhouettes (geometry)
fn grid(parts: &[&Placed]) -> Option<Grid> {
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for q in parts {
        // The corners of its own box, turned into the build's frame.
        let s = &q.part.shape;
        let wide = if s.solids.is_some() {
            q.reach().min(s.radius_m * 8.0)
        } else if flat(&q.part) {
            q.span()
        } else {
            s.radius_m.max(q.span() / 2.0)
        };
        for i in 0..3 {
            let e = q.a[0][i].abs() * s.length_m / 2.0 + m::hypot(q.a[1][i], q.a[2][i]) * wide;
            lo[i] = lo[i].min(q.c[i] - e);
            hi[i] = hi[i].max(q.c[i] + e);
        }
    }
    if !lo.iter().chain(&hi).all(|v| v.is_finite()) {
        return None;
    }
    // Boxes round flat-sided parts are loose: a count finds the edges to within one of its small boxes, and the next is
    // made that much outside them.
    let mut found = None;
    for _ in 0..3 {
        let g = count(parts, lo, hi)?;
        let n = [ALONG, ACROSS, ACROSS];
        let (was_lo, was_hi) = (lo, hi);
        for i in 0..3 {
            let box_m = (was_hi[i] - was_lo[i]) / n[i] as f64;
            lo[i] = was_lo[i].max(g.lo[i] - box_m);
            hi[i] = was_hi[i].min(g.hi[i] + box_m);
        }
        found = Some(g);
    }
    found
}

// plumbing: small boxes counted (geometry)
fn count(parts: &[&Placed], lo: V3, hi: V3) -> Option<Grid> {
    let n = [ALONG, ACROSS, ACROSS];
    let d: V3 = core::array::from_fn(|i| (hi[i] - lo[i]).max(1e-3) / n[i] as f64);
    let mid = |i: usize, k: usize| lo[i] + (k as f64 + 0.5) * d[i];
    // 1 for taken up, 2 for shut in as well.
    let mut cells = vec![0u8; ALONG * ACROSS * ACROSS];
    for q in parts {
        let mark = if CLOSED.contains(&q.part.kind.as_str()) {
            3
        } else {
            1
        };
        let thin = if flat(&q.part) {
            0.5 * d[1].max(d[2])
        } else {
            0.0
        };
        let far = q.reach() + thin;
        let span = |i: usize| {
            let k = |x: f64| ((x - lo[i]) / d[i]).clamp(0.0, n[i] as f64) as usize;
            k(q.c[i] - far)..(k(q.c[i] + far) + 1).min(n[i])
        };
        for i in span(0) {
            for j in span(1) {
                for k in span(2) {
                    let at = &mut cells[(i * ACROSS + j) * ACROSS + k];
                    if *at & mark != mark && q.holds([mid(0, i), mid(1, j), mid(2, k)], thin) {
                        *at |= mark;
                    }
                }
            }
        }
    }
    let cell = |i: usize, j: usize, k: usize| cells[(i * ACROSS + j) * ACROSS + k];
    let mut g = Grid {
        outline: vec![],
        closed_m3: 0.0,
        outside_m3: 0.0,
        front_m2: 0.0,
        belly_m2: 0.0,
        lo: [f64::INFINITY; 3],
        hi: [f64::NEG_INFINITY; 3],
    };
    let side = d[1] * d[2];
    for i in 0..ALONG {
        let (mut shut, mut all, mut wide) = (0, 0, 0);
        for j in 0..ACROSS {
            let mut any = false;
            for k in 0..ACROSS {
                let c = cell(i, j, k);
                if c == 0 {
                    continue;
                }
                any = true;
                all += 1;
                shut += usize::from(c & 2 != 0);
                for (x, (a, b)) in [i, j, k].iter().zip(lo.iter().zip(&d)).enumerate() {
                    g.lo[x] = g.lo[x].min(b.0 + *a as f64 * b.1);
                    g.hi[x] = g.hi[x].max(b.0 + (*a + 1) as f64 * b.1);
                }
            }
            wide += usize::from(any);
        }
        let s = Slice {
            x_m: mid(0, i),
            width_m: wide as f64 * d[1],
            closed_m2: shut as f64 * side,
            outside_m2: all as f64 * side,
        };
        g.closed_m3 += s.closed_m2 * d[0];
        g.outside_m3 += s.outside_m2 * d[0];
        g.belly_m2 += s.width_m * d[0];
        g.outline.push(s);
    }
    for j in 0..ACROSS {
        for k in 0..ACROSS {
            if (0..ALONG).any(|i| cell(i, j, k) != 0) {
                g.front_m2 += side;
            }
        }
    }
    g.lo[0].is_finite().then_some(g)
}

// plumbing: the engines' mean swivel and place, each counted by its push
fn push(engines: &[&(Placed, [f64; 4])], stern_m: f64, usual_deg: f64) -> Push {
    let sum = |t: usize, v: usize| crate::sums::blend(engines.iter().map(|(_, e)| (e[t], e[v])));
    let (thrust_n, exhaust_m_s) = sum(0, 1);
    let (sea_thrust_n, sea_exhaust_m_s) = sum(2, 3);
    let (mut f, mut deg, mut at) = (0.0, 0.0, 0.0);
    for (q, e) in engines {
        let own = q.part.figures.get("swivel_deg").map_or(usual_deg, |v| v.v);
        if own > 0.0 {
            f += e[0];
            deg += e[0] * own;
            at += e[0] * (q.c[0] - stern_m);
        }
    }
    let f = f.max(1e-9);
    let least = |k: &str| {
        let said = engines.iter().filter_map(|(q, _)| q.part.figures.get(k));
        said.map(|v| v.v).min_by(f64::total_cmp)
    };
    Push {
        over_push: least("over_push"),
        over_s: least("over_s"),
        swivel_deg: deg / f,
        swivel_at_m: at / f,
        n: engines.len() as u32,
        thrust_n,
        exhaust_m_s,
        sea_thrust_n,
        sea_exhaust_m_s,
    }
}

/// An engine's push and exhaust, in a vacuum and at sea level; none where no part gives them.
fn engine_of(b: &BuiltPart, p: &Part) -> Option<[f64; 4]> {
    let f = |k: &str| p.figures.get(k).map(|x| x.v).filter(|v| *v > 0.0);
    if let Some(d) = &b.drive {
        let v = d.exhaust_km_s * 1000.0;
        return Some([d.thrust_n, v, d.thrust_n, v]);
    }
    if p.advance.is_some() {
        return None;
    }
    let v = f("exhaust_km_s")
        .map(|v| v * 1000.0)
        .or_else(|| f("isp_s").map(|s| s * crate::G0))?;
    let t = f("thrust_n")?;
    let sea = f("exhaust_sea_km_s").map_or(v, |v| v * 1000.0);
    Some([t, v, f("thrust_sea_n").unwrap_or(t), sea])
}

/// How big a part is beside the others.
// plumbing: length by width twice (geometry), only ever compared
fn size(q: &Placed) -> f64 {
    let s = &q.part.shape;
    s.length_m * s.radius_m * s.radius_m
}

/// The level wings among these parts: none, or at least one each side.
// plumbing: tips' distances, and flat plates' areas from their chords and spans, with the body's strip between their
// roots (geometry); a wing that states its own share of the lifting area is taken at its word
fn wings(placed: &[Placed]) -> Option<Span> {
    let (mut left, mut right, mut area_m2) = (0.0f64, 0.0f64, 0.0);
    for q in placed
        .iter()
        .filter(|q| q.part.kind == "wing" && flat(&q.part))
    {
        let (sn, cs) = clock(q.roll);
        let out = turned(&q.a, [0.0, sn, cs]);
        // More up than out: a fin.
        if out[1].abs() < out[2].abs() {
            continue;
        }
        let (s, span) = (&q.part.shape, q.span());
        let tip = q.c[1] + out[1] * span;
        left = left.max(tip);
        right = right.max(-tip);
        let own = q.part.figures.get("lift_area_m2").map(|f| f.v);
        area_m2 += own.unwrap_or_else(|| {
            let mean = s.length_m * (1.0 + s.taper.unwrap_or(1.0)) / 2.0;
            mean * span * out[1].abs() + s.length_m * q.c[1].abs()
        });
    }
    (left > 0.0 && right > 0.0 && area_m2 > 0.0).then_some(Span {
        span_m: left + right,
        area_m2,
    })
}

/// The figures of a build. None: no part of it is in any pack loaded.
// plumbing: parts sorted by which way they face, and lengths compared; every law is a block's
pub fn figures(
    r: &Recipe,
    t: &Totals,
    palette: &Palette,
    stores: &Stores,
    rules: &AbilityRules,
) -> Option<Figures> {
    let placed = layout(r, palette);
    let mut hull: Vec<&Placed> = placed
        .iter()
        .filter(|q| !FOLDED.contains(&q.part.kind.as_str()) && !lifts(&q.part))
        .collect();
    // An open frame with nothing on it that is not one is its own body.
    if hull.is_empty() {
        hull = placed.iter().collect();
    }
    let g = grid(&hull).or_else(|| grid(&placed.iter().collect::<Vec<_>>()))?;
    let mut unknown = vec![];
    let mut not_counted = vec![];
    if !t.unmassed.is_empty() {
        // A lamp with no weight changes nothing; a hull with none changes everything.
        let all: f64 = placed.iter().map(size).sum();
        let none: f64 = placed
            .iter()
            .filter(|q| t.unmassed.contains(&q.part.name))
            .map(size)
            .sum();
        let says = format!("no weight for {}", t.unmassed.join(", "));
        if none <= SMALL_SHARE * all {
            not_counted.push(says);
        } else {
            unknown.push(says);
        }
    }
    let parts_missing = r.parts.iter().any(|b| !palette.parts.contains_key(&b.part));
    for b in &r.parts {
        if !palette.parts.contains_key(&b.part) {
            unknown.push(format!("{} is in no pack loaded", b.part));
        }
    }

    // Its engines, by which way they push when it lands.
    let mut engines: Vec<(Placed, [f64; 4])> = vec![];
    let mut legs = (0, 0, 0);
    let mut faces: Vec<HeatFace> = vec![];
    let mut wheels = None;
    let mut home = None;
    let mut bag: Option<Bag> = None;
    let (mut drogues, mut mains, mut cushion) = (None, None, None);
    let (mut let_go_m, mut lowered_m, mut drops) = (None, None, vec![]);
    let mut entry_lift = 0.0;
    let (mut brakes, mut blades, mut lights_m) = (None, None::<Blades>, None);
    for q in &placed {
        let fig = |k: &str| q.part.figures.get(k).map(|f| f.v);
        let canopies = |which: &str| {
            let fig = |k: &str| fig(&format!("{which}{k}"));
            fig("_d_m").map(|d| {
                let n = fig("s_n").unwrap_or(1.0);
                Canopies {
                    n,
                    area_m2: n * m::PI * d * d / 4.0,
                    opens_m: fig("s_open_m"),
                    cd: fig("_cd"),
                    most_mach: fig("_most_mach"),
                    fill_s: fig("_fill_s"),
                }
            })
        };
        let last = match (fig("brake_n"), fig("brake_s"), fig("brakes_at_m")) {
            (Some(thrust_n), Some(burn_s), Some(fires_m)) => Some(crate::descent::Brakes {
                thrust_n,
                burn_s,
                fires_m,
            }),
            _ => None,
        };
        // Sizes and powers add up over its rotors; how fast and how well they turn is the first one's.
        if let (Some(area), Some(tip)) = (fig("blade_m2"), fig("tip_m_s")) {
            let b = blades.get_or_insert(Blades {
                tip_m_s: tip,
                sweep_share: fig("sweep_share").unwrap_or(1.0 / 3.0),
                lift_coef: fig("lift_coef").unwrap_or(0.0),
                merit: fig("merit").unwrap_or(0.7),
                ..Blades::default()
            });
            b.area_m2 += area;
            b.disc_m2 += fig("disc_m2").unwrap_or(0.0);
            b.power_w += fig("fly_w").unwrap_or(0.0);
        }
        if fig("comes_home_kg").is_none() {
            brakes = last.or(brakes);
            drogues = canopies("drogue").or(drogues);
            mains = canopies("main").or(mains);
            entry_lift = fig("home_lift_to_drag").unwrap_or(entry_lift);
        }
        if fig("drops_at_burn").is_some_and(|v| v > 0.0) {
            drops.push(q.key.clone());
        }
        let_go_m = fig("lets_go_m").or(let_go_m);
        lowered_m = fig("lowers_m").or(lowered_m);
        lights_m = fig("lights_at_m").or(lights_m);
        // Feet that are part of its own body.
        legs.0 += fig("feet").map_or(0, |n| n as u32);
        if let (Some(depth_m), Some(most_g)) = (fig("cushion_m"), fig("cushion_g")) {
            cushion = Some(Cushion {
                depth_m,
                most_g,
                even: fig("cushion_even").unwrap_or(1.0),
            });
        }
        // Several bags lift as one as big as all of them, of the first one's gas.
        if let Some(molar_g) = fig(LIFTS) {
            let volume_m3 = crate::build::shape_volume(&q.part.shape);
            match &mut bag {
                Some(b) => b.volume_m3 += volume_m3,
                None => {
                    bag = Some(Bag {
                        name: q.part.name.clone(),
                        volume_m3,
                        gas_molar_kg: molar_g / 1000.0,
                        hotter_k: fig("gas_hotter_k").unwrap_or(0.0),
                        over_pa: fig("gas_over_pa").unwrap_or(0.0),
                        most_k: fig("cloth_most_k"),
                    })
                }
            }
        }
        // A hull that carries its own tiles and its own wheels, folded away until it lands.
        if let Some(limit) = fig("belly_heat_w_m2") {
            faces.push(HeatFace {
                part: q.part.name.clone(),
                face: Face::Belly,
                nose_radius_m: q.part.shape.radius_m,
                max_heat_flux_w_m2: limit,
                taken_as: None,
            });
        }
        if fig("wheels_sink_m_s").or(fig("wheels_speed_m_s")).is_some() {
            wheels = Some(Rolls {
                sink_m_s: fig("wheels_sink_m_s"),
                speed_m_s: fig("wheels_speed_m_s"),
            });
        }
        if let Some(kg) = fig("comes_home_kg") {
            let rad = q.part.shape.radius_m;
            let row = rules.shields.iter().find(|s| s.kind == "ablative");
            let own = fig("base_heat_w_m2");
            home = Some(Home {
                key: q.key.clone(),
                name: q.part.name.clone(),
                kg,
                radius_m: rad,
                from_m: q.c[0] - q.part.shape.length_m / 2.0 - g.lo[0],
                to_m: q.c[0] + q.part.shape.length_m / 2.0 - g.lo[0],
                middle_m: heart(&q.part.shape) * q.part.shape.length_m,
                shield: HeatFace {
                    part: q.part.name.clone(),
                    face: Face::Tail,
                    nose_radius_m: rad * rules.nose_over_base,
                    max_heat_flux_w_m2: own.or(row.map(|s| s.max_heat_flux_w_m2)).unwrap_or(0.0),
                    taken_as: own.is_none().then(|| row.map(|s| s.name.clone())).flatten(),
                },
                lift_to_drag: fig("home_lift_to_drag").unwrap_or(0.0),
                drogues: canopies("drogue"),
                mains: canopies("main"),
                brakes: last,
            });
        }
        match q.part.kind.as_str() {
            "legs" if q.part.shape.look.as_deref() == Some("wheel") || fig("drive_w").is_some() => {
                legs.2 += 1
            }
            // Held from above, it stands under the belly; held from its side, it stands by the stern.
            "legs" if q.part.points.first().is_some_and(|p| p.facing[2] > 0.5) => legs.1 += 1,
            "legs" => legs.0 += 1,
            "shield" => {
                let rad = q.part.shape.radius_m;
                let disc = q.part.shape.solids.is_none() && q.part.shape.length_m < rad;
                let face = match (disc, q.place.as_str()) {
                    (_, "hull" | "bay") => Face::Belly,
                    // A long one on an end is a cover for what is in it, dropped on the way up.
                    (false, _) => continue,
                    (_, "behind") => Face::Tail,
                    _ => Face::Nose,
                };
                // One with more of the craft beyond it meets no air.
                let ahead = |o: &Placed| {
                    let end = |p: &Placed, s: f64| s * p.c[0] + p.part.shape.length_m / 2.0;
                    let s = if face == Face::Nose { 1.0 } else { -1.0 };
                    face != Face::Belly && end(o, s) > end(q, s) + 0.1 * rad
                };
                if hull.iter().any(|o| o.key != q.key && ahead(o)) {
                    continue;
                }
                let want = if disc { "ablative" } else { "reusable" };
                let own = fig("max_heat_flux_w_m2");
                let row = rules.shields.iter().find(|s| s.kind == want);
                let Some(limit) = own.or(row.map(|s| s.max_heat_flux_w_m2)) else {
                    continue;
                };
                faces.push(HeatFace {
                    part: q.part.name.clone(),
                    face,
                    nose_radius_m: if disc {
                        rad * rules.nose_over_base
                    } else {
                        (g.hi[1] - g.lo[1]).min(2.0 * rad) / 2.0
                    },
                    max_heat_flux_w_m2: limit,
                    taken_as: own.is_none().then(|| row.map(|s| s.name.clone())).flatten(),
                });
            }
            "engine" => {
                let b = r.parts.iter().find(|b| b.key == q.key).expect("placed");
                match engine_of(b, &q.part) {
                    Some(e) => engines.push((
                        Placed {
                            key: q.key.clone(),
                            place: q.place.clone(),
                            part: q.part.clone(),
                            c: q.c,
                            a: q.a,
                            roll: q.roll,
                        },
                        e,
                    )),
                    None => unknown.push(format!("{NO_PUSH} {}", q.part.name)),
                }
            }
            _ => {}
        }
    }
    if !engines.is_empty() && t.propellant_t <= 0.0 {
        unknown.push(NO_LOAD.into());
    }
    unknown.sort();
    unknown.dedup();
    let unknown_push = unknown
        .iter()
        .filter(|u| u.starts_with(NO_PUSH) || *u == NO_LOAD)
        .count();
    let swings = |p: &Part| {
        p.motion
            .as_ref()
            .is_some_and(|x| x.poses.contains_key("down"))
    };
    let (under, aft): (Vec<_>, Vec<_>) = engines.iter().partition(|(q, _)| swings(&q.part));
    // The largest face that takes heat is the one it is flown on.
    let shield = faces.into_iter().max_by(|a, b| {
        let big = |f: &HeatFace| (f.face == Face::Belly, f.nose_radius_m);
        let (a, b) = (big(a), big(b));
        a.0.cmp(&b.0).then(a.1.total_cmp(&b.1))
    });
    let capsule = shield.as_ref().is_some_and(|s| s.face != Face::Belly)
        || placed
            .iter()
            .any(|q| q.part.shape.look.as_deref() == Some("capsule"));
    let tail_engines = !aft.is_empty();
    let stands = match legs {
        _ if cushion.is_some() => Stands::Cushion,
        (a, b, c) if lowered_m.is_some() && a + b + c > 0 => Stands::Lowered,
        (_, n, _) if n >= 3 => Stands::BellyFeet,
        (n, _, _) if n >= 3 => Stands::TailLegs,
        (_, _, n) if n >= 3 => Stands::Wheels,
        _ if wheels.is_some() => Stands::Wheels,
        // A set of legs in one part.
        (n, _, _) if n > 0 => Stands::TailLegs,
        _ if !tail_engines && shield.as_ref().is_some_and(|s| s.face != Face::Belly) => {
            Stands::Base
        }
        _ => Stands::Nothing,
    };

    // Its middle of mass, from its parts' own weights where they stand.
    let at_m: BTreeMap<String, V3> = placed
        .iter()
        .map(|q| {
            let off = (heart(&q.part.shape) - 0.5) * q.part.shape.length_m;
            let c: V3 = core::array::from_fn(|i| q.c[i] + off * q.a[0][i]);
            (q.key.clone(), [c[0] - g.lo[0], c[1], c[2]])
        })
        .collect();
    let bodies = crate::breakup::bodies(r, palette, stores, t, &at_m, None);
    let middle = |full: f64| -> V3 {
        let kg: f64 = bodies.iter().map(|b| b.hull_kg + full * b.held_kg).sum();
        core::array::from_fn(|i| {
            bodies
                .iter()
                .map(|b| (b.hull_kg + full * b.held_kg) * b.at_m[i])
                .sum::<f64>()
                / kg.max(1e-9)
        })
    };
    Some(Figures {
        name: r.name.clone(),
        dry_kg: 1000.0 * (t.dry_t + r.cargo_t.unwrap_or(0.0)),
        propellant_kg: 1000.0 * t.propellant_t,
        length_m: g.hi[0] - g.lo[0],
        width_m: (g.hi[1] - g.lo[1]).max(g.hi[2] - g.lo[2]),
        closed_m3: g.closed_m3,
        outside_m3: g.outside_m3,
        outline: g
            .outline
            .iter()
            .map(|s| Slice {
                x_m: s.x_m - g.lo[0],
                ..*s
            })
            .collect(),
        middle_full_m: middle(1.0),
        middle_dry_m: middle(0.0),
        lumps: bodies
            .iter()
            .map(|b| {
                let [gyration_m] =
                    crate::sums::run("sse.ship.solid_gyration", &[b.length_m, b.radius_m]);
                Lump {
                    hull_kg: b.hull_kg,
                    held_kg: b.held_kg,
                    x_m: b.at_m[0],
                    gyration_m,
                }
            })
            .collect(),
        front_m2: g.front_m2,
        belly_m2: g.belly_m2,
        astern: push(&aft, g.lo[0], rules.landing.swivel_deg),
        down: push(&under, g.lo[0], rules.landing.swivel_deg),
        stands,
        legs: [legs.1, legs.0, legs.2]
            .into_iter()
            .find(|n| *n > 0)
            .unwrap_or(0),
        shield,
        hull_heat_w_m2: hull
            .iter()
            .filter(|q| q.part.kind != "shield")
            .max_by(|a, b| size(a).total_cmp(&size(b)))
            .and_then(|q| q.part.figures.get("max_heat_flux_w_m2"))
            .map(|f| f.v),
        wings: wings(&placed),
        wheels,
        shape_only: r.structure_t.is_some_and(|t| t > 0.0),
        capsule,
        home,
        bag,
        drogues,
        mains,
        entry_lift,
        drops_kg: bodies
            .iter()
            .filter(|b| drops.contains(&b.key))
            .map(|b| b.hull_kg)
            .sum(),
        cushion,
        let_go_m,
        lights_m,
        brakes,
        blades,
        lowered_m,
        drives: legs.2 >= 3,
        flies: false,
        parts_missing,
        unknown,
        unknown_push,
        not_counted,
    })
}

impl Figures {
    /// The part of it that comes home alone, as a craft of its own.
    // plumbing: the slices of its outline that are that part's, and a disc's area; its weight is its own figure
    pub fn alone(&self) -> Option<Figures> {
        let c = self.home.as_ref()?;
        let outline: Vec<Slice> = self
            .outline
            .iter()
            .filter(|s| (c.from_m..=c.to_m).contains(&s.x_m))
            .map(|s| Slice {
                x_m: s.x_m - c.from_m,
                ..*s
            })
            .collect();
        let long = c.to_m - c.from_m;
        let [gyration_m] = crate::sums::run("sse.ship.solid_gyration", &[long, c.radius_m]);
        let front_m2 = m::PI * c.radius_m * c.radius_m;
        let middle = [c.middle_m, 0.0, 0.0];
        let share = long / self.length_m.max(1e-9);
        Some(Figures {
            bag: None,
            drogues: None,
            mains: None,
            entry_lift: 0.0,
            drops_kg: 0.0,
            cushion: None,
            let_go_m: None,
            lights_m: None,
            brakes: None,
            blades: None,
            lowered_m: None,
            name: c.name.clone(),
            dry_kg: c.kg,
            propellant_kg: 0.0,
            length_m: long,
            width_m: 2.0 * c.radius_m,
            closed_m3: self.closed_m3 * share,
            outside_m3: self.outside_m3 * share,
            outline,
            middle_full_m: middle,
            middle_dry_m: middle,
            lumps: vec![Lump {
                hull_kg: c.kg,
                held_kg: 0.0,
                x_m: c.middle_m,
                gyration_m,
            }],
            front_m2,
            belly_m2: long * 2.0 * c.radius_m,
            astern: Push::default(),
            down: Push::default(),
            stands: Stands::Base,
            legs: 0,
            shield: Some(c.shield.clone()),
            hull_heat_w_m2: None,
            wings: None,
            wheels: None,
            shape_only: false,
            capsule: true,
            home: Some(c.clone()),
            drives: false,
            flies: false,
            parts_missing: false,
            unknown: vec![],
            unknown_push: 0,
            not_counted: vec![],
        })
    }

    /// The middle of its mass from its stern, and how hard it is to turn end over end, with this share of its tanks full.
    // plumbing: parts joined two by two, each pair by its block; what is aboard is taken to stay where its tank is
    pub fn end_over_end(&self, share: f64) -> (f64, f64) {
        let (mut kg, mut x, mut inertia) = (0.0, 0.0, 0.0);
        for b in &self.lumps {
            let own = b.hull_kg + share * b.held_kg;
            if own <= 0.0 {
                continue;
            }
            let round = if kg > 0.0 { m::sqrt(inertia / kg) } else { 0.0 };
            [inertia] = crate::sums::run(
                crate::pair::PAIR_INERTIA,
                &[kg, own, (b.x_m - x).abs(), round, b.gyration_m],
            );
            x = (kg * x + own * b.x_m) / (kg + own);
            kg += own;
        }
        (x, inertia)
    }
}

#[cfg(test)]
#[path = "figures_tests.rs"]
mod tests;
