//! FL1: how anything floats, in any liquid: a ship, a boat, a dock, a base.
//! A hull is a list of stations along its length, each with a width and a
//! depth; with its mass and where that sits, the blocks of `sse.float.*`
//! (`packs/base-physics/formulas/float.json`) say how deep it lies, which way
//! up it comes to rest, whether it sinks, how it bobs, what each wave does to
//! it, how hard the liquid hits it on the way in and how much ballast would
//! stand it on end. Every sum is over slices of the hull; this file only cuts
//! them. Nothing here knows one craft from another, or water from methane.
//!
//! The hull's own frame: x runs from its foot (a rocket's engines, a boat's
//! stern) to its tip, and "up" is across it, a boat's keel to deck. `lean` is
//! how far x points from straight up: 0 stands on its foot, 90 lies level
//! with its deck up, 180 stands on its nose, -90 lies on its deck.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_physics::Law;

use crate::ascent::ask;
use crate::G0;

/// The hull at one place along it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Station {
    /// From its foot, m.
    pub at_m: f64,
    /// Side to side, m.
    pub width_m: f64,
    /// Keel to deck, m (default as wide).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub depth_m: Option<f64>,
    /// How far its middle is above the hull's own line, m.
    #[serde(default, skip_serializing_if = "zero")]
    pub up_m: f64,
}

fn zero(v: &f64) -> bool {
    *v == 0.0
}

/// Something that may float.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Hull {
    #[serde(default)]
    pub name: String,
    pub mass_kg: f64,
    /// Where the middle of its mass is: along from its foot, and above its line, m.
    pub mass_at_m: f64,
    #[serde(default, skip_serializing_if = "zero")]
    pub mass_up_m: f64,
    /// How far its mass is spread from its middle along its length (radius of
    /// gyration), m (default that of an even rod as long).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spread_m: Option<f64>,
    /// From its foot to its tip, two or more. What stands open to the liquid
    /// (an engine's bell, a frame) is left out: it holds nothing up.
    pub stations: Vec<Station>,
    /// Its slices are boxes, not rounds.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub square: bool,
}

impl Hull {
    /// A craft's hull off its own parts (figures.rs), with so much propellant left aboard. None: they shut nothing in.
    // plumbing: the round that covers what a slice shuts in (geometry), and a middle shared between full and empty by weight.
    pub fn of_parts(f: &crate::figures::Figures, propellant_kg: f64) -> Option<Self> {
        let first = f.outline.iter().position(|s| s.closed_m2 > 0.0)?;
        let last = f.outline.iter().rposition(|s| s.closed_m2 > 0.0)?;
        let left = propellant_kg.clamp(0.0, f.propellant_kg);
        let full = if f.propellant_kg > 0.0 {
            let (all, now) = (f.dry_kg + f.propellant_kg, f.dry_kg + left);
            (left / f.propellant_kg) * all / now
        } else {
            0.0
        };
        let mid = |i: usize| f.middle_dry_m[i] + full * (f.middle_full_m[i] - f.middle_dry_m[i]);
        let stations: Vec<Station> = f.outline[first..=last]
            .iter()
            .map(|s| Station {
                at_m: s.x_m,
                width_m: 2.0 * m::sqrt(s.closed_m2 / m::PI),
                depth_m: None,
                up_m: 0.0,
            })
            .collect();
        let h = Self {
            name: f.name.clone(),
            mass_kg: f.dry_kg + left,
            mass_at_m: mid(0),
            mass_up_m: mid(2),
            stations,
            ..Self::default()
        };
        h.check().is_ok().then_some(h)
    }
}

/// What it floats in.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Liquid {
    #[serde(default)]
    pub name: String,
    pub density_kg_m3: f64,
    pub gravity_m_s2: f64,
    /// How deep it is here, m (default no floor in reach).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub depth_m: Option<f64>,
}

/// One wave train of the sea, as the kernel's sea report gives them.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Wave {
    pub wavelength_m: f64,
    pub amplitude_m: f64,
    pub period_s: f64,
}

/// What one wave train does to a hull at rest: it rises and leans as the wave
/// passes its middle, this much and this late.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ride {
    pub rise_m: f64,
    /// Radians of the wave behind its crest.
    pub rise_lag: f64,
    pub lean_deg: f64,
    pub lean_lag: f64,
    /// Over to its side, where it runs across the hull.
    pub roll_deg: f64,
    pub roll_lag: f64,
}

/// One wave train going by, and how far its way is from the hull's own heading.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Passing {
    #[serde(flatten)]
    pub wave: Wave,
    #[serde(default)]
    pub along_deg: f64,
}

/// A way it can lie at rest.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Rest {
    pub lean_deg: f64,
    /// upright, nose-down, level, upside-down, or leaning.
    pub way: String,
    /// Its lowest point below the surface and its highest above it, m.
    pub under_m: f64,
    pub over_m: f64,
    /// The middle of its mass above the surface, m.
    pub mass_over_m: f64,
    pub volume_under_m3: f64,
    /// Area it covers at the surface, m².
    pub surface_m2: f64,
    /// How firmly it stands up again, end to end and side to side, m.
    pub metacentre_m: f64,
    pub side_metacentre_m: f64,
    /// Round, with its mass in the middle: it turns about its own length as it likes.
    pub rolls_freely: bool,
    pub bob_s: f64,
    /// Rocking end to end, and rolling side to side (0: it does not come back by itself).
    pub rock_s: f64,
    pub roll_s: f64,
    /// It comes back here from any lean between these, degrees.
    pub from_deg: [f64; 2],
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Afloat {
    /// floats, aground or sinks.
    pub result: String,
    /// Its mass over the whole of its hull, kg/m³.
    pub density_kg_m3: f64,
    /// Every way it can rest, the firmest first.
    pub rests: Vec<Rest>,
    pub why: Vec<String>,
}

/// The first hit of a craft on the liquid.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Hit {
    pub speed_m_s: f64,
    pub peak_g: f64,
    /// How deep it has gone in at the worst moment, m, and when, s.
    pub at_m: f64,
    pub after_s: f64,
    /// The liquid's push over what is wet at that moment, Pa.
    pub push_pa: f64,
}

/// One moment of what follows: down, up again and over until it lies still.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Settling {
    #[serde(rename = "t_s")]
    pub t: f64,
    /// The middle of its mass above the surface, m.
    pub mass_over_m: f64,
    pub lean_deg: f64,
}

/// Heavy things hung under a hull's foot to stand it on end.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Ballast {
    /// What it weighs in the liquid, as a mass.
    pub wet_kg: f64,
    /// Where it hangs, from the hull's foot (below it is less than zero), m.
    pub at_m: f64,
}

/// Pack settings (`nav.float`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FloatPack {
    /// Slices a hull is cut into.
    pub slices: u32,
    /// Leans tried between one end up and the other, degrees apart.
    pub lean_step_deg: f64,
    /// Nothing meets a sea flatter than this, degrees: ripples and the air
    /// caught under a flat face stand in for the rest.
    pub flattest_deg: f64,
    /// Share of a hull's own bobbing that dies in each radian of it.
    pub damping: f64,
    /// Liquid that rocks with it, over its own.
    pub rocks_with_it: f64,
    /// Least height of the metacentre worth calling upright, over the hull's width.
    pub firm: f64,
    /// Drag along its length: its face and wake, and the liquid on its sides.
    pub face_drag: f64,
    pub skin_drag: f64,
    /// How far below its foot ballast hangs, over its width there.
    pub ballast_hangs: f64,
    /// It is followed until it has bobbed this often.
    pub settle_bobs: f64,
}

pub(crate) struct Laws {
    slice: Law,
    held: Law,
    stands: Law,
    added: Law,
    bob: Law,
    rock: Law,
    ride: Law,
    meets: Law,
    pub(crate) drag: Law,
    pub(crate) press: Law,
    pub(crate) push: Law,
}

impl Laws {
    pub(crate) fn take() -> Result<Laws, String> {
        let l = |n: &str| sse_physics::law(&format!("sse.float.{n}"));
        Ok(Laws {
            slice: l("slice_under")?,
            held: l("held_up")?,
            stands: l("stands_up")?,
            added: l("moves_with_it")?,
            bob: l("bob_time")?,
            rock: l("rock_time")?,
            ride: l("rides_wave")?,
            meets: l("meets_liquid")?,
            drag: l("drag_in_liquid")?,
            press: l("pressure_below")?,
            push: l("push_in_liquid")?,
        })
    }
    /// Liquid that moves with a hull covering this much of the surface.
    pub(crate) fn with_it(&self, density: f64, area: f64, half_length: f64) -> f64 {
        if area <= 0.0 || half_length <= 0.0 {
            return 0.0;
        }
        let [a] = ask(&self.added, &[density, area, half_length]);
        a
    }
}

/// One slice: where its middle is, half its width and depth, and how thick it is.
#[derive(Clone, Copy)]
struct Slice {
    x: f64,
    up: f64,
    a: f64,
    b: f64,
    dx: f64,
    /// How fast both halves grow along it.
    wider: [f64; 2],
}

impl Slice {
    /// It in thinner ones, where the surface crosses it so nearly square on
    /// that a whole slice would be under or out at once.
    // plumbing: how finely to cut.
    fn thin(&self, z: f64, sn: f64, cs: f64) -> impl Iterator<Item = Slice> + '_ {
        let (rises, tall) = (self.dx * cs.abs(), self.b * sn.abs());
        let crossed = (z + self.x * cs + self.up * sn).abs() < tall + rises;
        let n = if crossed && rises > 0.25 * tall {
            (rises / (0.25 * tall).max(1e-9)).min(MOST_THIN).ceil() as u32
        } else {
            1
        };
        let dx = self.dx / f64::from(n);
        (0..n).map(move |i| {
            let e = (f64::from(i) + 0.5) * dx - 0.5 * self.dx;
            Slice {
                x: self.x + e,
                a: (self.a + self.wider[0] * e).max(1e-9),
                b: (self.b + self.wider[1] * e).max(1e-9),
                dx,
                ..*self
            }
        })
    }
}

/// Most pieces one slice is cut into again.
const MOST_THIN: f64 = 400.0;
/// How far a hull's mass is spread from its middle side to side, over its width (fudge register, FL1-roll-spread).
const ROLL_SPREAD: f64 = 0.35;
/// Nothing is asked of a hull nearer on end than this, degrees.
const ON_END_DEG: f64 = 0.25;

/// What is under at one height and lean.
#[derive(Clone, Copy, Default)]
struct Under {
    volume: f64,
    /// Volume times how far it is along the surface from the mass, toward the tip's side.
    across: f64,
    /// Volume times how far it is above the mass.
    above: f64,
}

impl Hull {
    pub fn check(&self) -> Result<(), String> {
        let good = |v: f64| v.is_finite() && v.abs() < 1.0e7;
        if !(good(self.mass_kg * 1e-9) && self.mass_kg > 0.0) {
            return Err("hull: mass_kg is above zero".into());
        }
        if !(good(self.mass_at_m) && good(self.mass_up_m)) {
            return Err("hull: mass_at_m and mass_up_m are lengths in metres".into());
        }
        if self.spread_m.is_some_and(|k| !(good(k) && k > 0.0)) {
            return Err("hull: spread_m is above zero".into());
        }
        if !(2..=256).contains(&self.stations.len()) {
            return Err("hull: 2 to 256 stations".into());
        }
        for s in &self.stations {
            let d = s.depth_m.unwrap_or(s.width_m);
            if !(good(s.at_m) && good(s.width_m) && good(d) && good(s.up_m))
                || s.width_m < 0.0
                || d < 0.0
            {
                return Err("hull: a station's sizes are zero or more, in metres".into());
            }
        }
        if self.stations.windows(2).any(|w| w[1].at_m < w[0].at_m) {
            return Err("hull: stations run from the foot to the tip".into());
        }
        if self.length_m() <= 0.0 || self.widest_m() <= 0.0 {
            return Err("hull: needs a length and a width".into());
        }
        Ok(())
    }

    fn foot(&self) -> f64 {
        self.stations[0].at_m
    }
    pub fn length_m(&self) -> f64 {
        self.stations[self.stations.len() - 1].at_m - self.foot()
    }
    pub fn widest_m(&self) -> f64 {
        self.stations.iter().map(|s| s.width_m).fold(0.0, f64::max)
    }

    /// Cut it. `fine`: crowd the slices toward the foot (1) or the tip (-1), for the first touch of the liquid.
    // plumbing: reads the hull's outline at even or crowded places.
    fn cut(&self, n: u32, fine: i8) -> Vec<Slice> {
        let (foot, long) = (self.foot(), self.length_m());
        let edge = |i: u32| {
            let u = f64::from(i) / f64::from(n);
            foot + long
                * match fine {
                    0 => u,
                    1 => u * u,
                    _ => 1.0 - (1.0 - u) * (1.0 - u),
                }
        };
        (0..n)
            .map(|i| {
                let (lo, hi) = (edge(i), edge(i + 1));
                let x = 0.5 * (lo + hi);
                let k = self
                    .stations
                    .windows(2)
                    .position(|w| x <= w[1].at_m)
                    .unwrap_or(self.stations.len() - 2);
                let (p, q) = (&self.stations[k], &self.stations[k + 1]);
                let f = if q.at_m > p.at_m {
                    ((x - p.at_m) / (q.at_m - p.at_m)).clamp(0.0, 1.0)
                } else {
                    1.0
                };
                let mix = |a: f64, b: f64| a + (b - a) * f;
                let deep = |s: &Station| s.depth_m.unwrap_or(s.width_m);
                let grow = |a: f64, b: f64| 0.5 * (b - a) / (q.at_m - p.at_m).max(1e-9);
                Slice {
                    x: x - self.mass_at_m,
                    up: mix(p.up_m, q.up_m) - self.mass_up_m,
                    a: 0.5 * mix(p.width_m, q.width_m),
                    b: 0.5 * mix(deep(p), deep(q)),
                    dx: hi - lo,
                    wider: [grow(p.width_m, q.width_m), grow(deep(p), deep(q))],
                }
            })
            .filter(|s| s.a > 0.0 && s.b > 0.0)
            .collect()
    }

    /// Its whole outside volume, m³.
    pub fn volume_m3(&self) -> f64 {
        let Ok(l) = Laws::take() else {
            return f64::NAN;
        };
        let c = self.cut(256, 0);
        Cut {
            l: &l,
            s: &c,
            square: self.square,
        }
        .under(-1.0e9, 0.0)
        .volume
    }

    /// It and something hung on it, as one.
    // plumbing: two masses taken together: their middle, and how far they spread about it.
    pub fn with(&self, extra_kg: f64, at_m: f64, up_m: f64) -> Hull {
        let all = self.mass_kg + extra_kg;
        let at = (self.mass_kg * self.mass_at_m + extra_kg * at_m) / all;
        let k = self.spread();
        let (d, e) = (self.mass_at_m - at, at_m - at);
        Hull {
            mass_kg: all,
            mass_at_m: at,
            mass_up_m: (self.mass_up_m * self.mass_kg + up_m * extra_kg) / all,
            spread_m: Some(m::sqrt(
                (self.mass_kg * (k * k + d * d) + extra_kg * e * e) / all,
            )),
            ..self.clone()
        }
    }
    // plumbing: radius of gyration of an even rod.
    fn spread(&self) -> f64 {
        self.spread_m
            .unwrap_or_else(|| self.length_m() / m::sqrt(12.0))
    }
}

/// A hull in slices, with the laws to ask about them.
struct Cut<'a> {
    l: &'a Laws,
    s: &'a [Slice],
    square: bool,
}

impl Cut<'_> {
    /// Everything under with the middle of its mass `z` above the surface and leaning `lean` radians.
    // plumbing: geometry of a leaning hull: each slice's height, and sums over the slices.
    fn under(&self, z: f64, lean: f64) -> Under {
        let (sn, cs) = turned(lean);
        let q = f64::from(u8::from(self.square));
        let mut u = Under::default();
        for s in self.s.iter().flat_map(|s| s.thin(z, sn, cs)) {
            let (level, sn1) = surface_in(&s, z, sn, cs);
            let [area, moment, _] = ask(&self.l.slice, &[s.a, s.b, level, q]);
            // The slice's own "up" is turned over where the hull lies on its deck.
            let moment = moment * sn1;
            let v = area * s.dx;
            u.volume += v;
            u.across += (s.x * sn * area - (s.up * area + moment) * cs) * s.dx;
            u.above += (s.x * cs * area + (s.up * area + moment) * sn) * s.dx;
        }
        u
    }

    /// Height of the middle of its mass at which it holds up this volume of liquid.
    // plumbing: a search by halves.
    fn height(&self, volume: f64, lean: f64) -> f64 {
        let far = self
            .s
            .iter()
            .map(|s| s.x.abs() + s.up.abs() + s.b)
            .fold(0.0, f64::max);
        let (mut lo, mut hi) = (-far, far);
        for _ in 0..36 {
            let mid = 0.5 * (lo + hi);
            if self.under(mid, lean).volume > volume {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        0.5 * (lo + hi)
    }

    /// How far along the surface the lift stands from the weight, toward the
    /// side its tip leans to: above zero it is pushed back up on end.
    fn lever(&self, volume: f64, lean: f64) -> f64 {
        let u = self.under(self.height(volume, lean), lean);
        u.across / u.volume
    }

    /// Lowest and highest points against the middle of the mass.
    // plumbing: geometry of a leaning hull.
    fn reach(&self, lean: f64) -> [f64; 2] {
        let (sn, cs) = (m::sin(lean), m::cos(lean));
        let mut r = [f64::INFINITY, f64::NEG_INFINITY];
        for s in self.s {
            for e in [-0.5 * s.dx, 0.5 * s.dx] {
                let h = (s.x + e) * cs + s.up * sn;
                let b = s.b * sn.abs();
                r = [r[0].min(h - b), r[1].max(h + b)];
            }
        }
        r
    }

    /// The patch of surface it covers: area, half its length along the lean, and its second moment side to side.
    // plumbing: geometry: the area is how fast the wet volume grows as it goes down.
    fn patch(&self, z: f64, lean: f64) -> [f64; 3] {
        let (sn, cs) = turned(lean);
        let q = f64::from(u8::from(self.square));
        let size = self.s.iter().map(|s| s.b).fold(0.0, f64::max);
        let d = 0.02 * size;
        let area = (self.under(z - d, lean).volume - self.under(z + d, lean).volume) / (2.0 * d);
        let mut span = [f64::INFINITY, f64::NEG_INFINITY];
        let mut side = 0.0;
        for s in self.s {
            let (level, sn1) = surface_in(s, z, sn, cs);
            if level.abs() >= s.b {
                continue;
            }
            let [_, _, w] = ask(&self.l.slice, &[s.a, s.b, level, q]);
            let along = s.x * sn - (s.up + level * sn1) * cs;
            span = [span[0].min(along), span[1].max(along)];
            // Lying down each slice crosses the surface in a line; standing up the slice at the surface is the patch.
            side += w * w * w / 12.0 * s.dx / sn.abs().max(1e-9);
        }
        let mut half = 0.5 * (span[1] - span[0]).max(0.0);
        if sn.abs() < 0.2 {
            let near = self
                .s
                .iter()
                .min_by(|a, b| (z + a.x * cs).abs().total_cmp(&(z + b.x * cs).abs()))
                .copied();
            if let Some(s) = near {
                half = s.b;
                side = s.a * s.a * area * if self.square { 1.0 / 3.0 } else { 0.25 };
            }
        }
        // As long as it is wide at least: an ellipse of this area is no wider than long.
        half = half.max(m::sqrt(area.max(0.0) / m::PI));
        [area.max(0.0), half, side]
    }
}

/// Sine and cosine of a lean, never quite on end: there a slice is all under or all out.
// plumbing: geometry.
fn turned(lean: f64) -> (f64, f64) {
    let least = m::sin(ON_END_DEG.to_radians());
    let (sn, cs) = (m::sin(lean), m::cos(lean));
    if sn.abs() >= least {
        return (sn, cs);
    }
    let sn = if sn < 0.0 { -least } else { least };
    (
        sn,
        m::sqrt(1.0 - sn * sn) * if cs < 0.0 { -1.0 } else { 1.0 },
    )
}

/// Where the surface cuts a slice, from its middle along its own depth, and
/// which way up the slice is.
// plumbing: geometry of a leaning slice.
fn surface_in(s: &Slice, z: f64, sn: f64, cs: f64) -> (f64, f64) {
    let middle = z + s.x * cs + s.up * sn;
    let way = if sn < 0.0 { -1.0 } else { 1.0 };
    (-middle / sn.abs().max(1e-9), way)
}

fn way_of(lean: f64, symmetric: bool) -> &'static str {
    let a = lean.abs();
    if a < 5.0 {
        "upright"
    } else if a > 175.0 {
        "nose-down"
    } else if (a - 90.0).abs() < 20.0 {
        if lean < 0.0 && !symmetric {
            "upside-down"
        } else {
            "level"
        }
    } else {
        if a < 90.0 {
            "leaning"
        } else {
            "leaning-nose-down"
        }
    }
}

/// How a hull floats in a liquid.
// plumbing: tries every lean and closes in on each one where the lift stands over the weight.
pub fn afloat(p: &FloatPack, h: &Hull, q: &Liquid) -> Result<Afloat, String> {
    h.check()?;
    if !(q.density_kg_m3 > 0.0 && q.gravity_m_s2 > 0.0) {
        return Err("liquid: density_kg_m3 and gravity_m_s2 are above zero".into());
    }
    let l = Laws::take()?;
    let slices = h.cut(p.slices, 0);
    let c = Cut {
        l: &l,
        s: &slices,
        square: h.square,
    };
    let whole = c.under(-1.0e9, 0.0).volume;
    let mut out = Afloat {
        density_kg_m3: h.mass_kg / whole,
        ..Default::default()
    };
    let named = if q.name.is_empty() {
        "the liquid"
    } else {
        &q.name
    };
    let [_, spare] = ask(
        &l.held,
        &[q.density_kg_m3, whole, h.mass_kg, q.gravity_m_s2],
    );
    // What cannot be read cannot be said to float.
    if !spare.is_finite() || spare <= 0.0 {
        out.result = "sinks".into();
        out.why.push(format!(
            "it weighs {:.0} kg for each cubic metre of its hull, and {named} only {:.0}",
            out.density_kg_m3, q.density_kg_m3
        ));
        return Ok(out);
    }
    let volume = h.mass_kg / q.density_kg_m3;
    let symmetric = h.mass_up_m == 0.0 && h.stations.iter().all(|s| s.up_m == 0.0);
    let (from, steps) = if symmetric {
        (0.0, (180.0 / p.lean_step_deg) as i32)
    } else {
        (-180.0, (360.0 / p.lean_step_deg) as i32)
    };
    let lever = |deg: f64| c.lever(volume, deg.to_radians());
    let at = |i: i32| from + p.lean_step_deg * f64::from(i);
    // On end the lift of an even hull stands exactly over its weight: look just beside it.
    let nudge = 2.0 * ON_END_DEG;
    let tries: Vec<(f64, f64)> = (0..=steps)
        .map(|i| {
            let d = match (symmetric, i) {
                (true, 0) => nudge,
                (true, i) if i == steps => 180.0 - nudge,
                // Right round: both ends are one lean, just past upside down, so that a balance there falls inside once.
                (false, 0) => nudge - 180.0,
                (false, i) if i == steps => 180.0 + nudge,
                _ => at(i),
            };
            (d, lever(d))
        })
        .collect();
    // Leans where it balances: (degrees, it comes back).
    let mut turns: Vec<(f64, bool)> = vec![];
    if symmetric {
        turns.push((0.0, tries[0].1 > 0.0));
    }
    for w in tries.windows(2) {
        let ((mut lo, f0), (mut hi, f1)) = (w[0], w[1]);
        if (f0 < 0.0) == (f1 < 0.0) {
            continue;
        }
        for _ in 0..24 {
            let mid = 0.5 * (lo + hi);
            if (lever(mid) < 0.0) == (f0 < 0.0) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        turns.push((0.5 * (lo + hi), f0 < 0.0));
    }
    if symmetric {
        turns.push((180.0, tries[tries.len() - 1].1 < 0.0));
    }
    let n = turns.len();
    for (k, &(deg, firm)) in turns.iter().enumerate() {
        if !firm {
            continue;
        }
        let lean = deg.to_radians();
        let z = c.height(volume, lean);
        let u = c.under(z, lean);
        let [area, half, side] = c.patch(z, lean);
        let [lo, hi] = c.reach(lean);
        let e = 0.5_f64;
        let metacentre = (lever(deg + e) - lever(deg - e)) / (2.0 * e).to_radians();
        let [side_h] = ask(&l.stands, &[side, u.volume, u.above / u.volume]);
        let with = l.with_it(q.density_kg_m3, area, half);
        let [bob] = ask(
            &l.bob,
            &[
                h.mass_kg,
                with,
                q.density_kg_m3,
                q.gravity_m_s2,
                area.max(1e-6),
            ],
        );
        let [rock] = ask(
            &l.rock,
            &[
                h.spread(),
                metacentre.max(1e-6),
                q.gravity_m_s2,
                p.rocks_with_it,
            ],
        );
        let wide = h.widest_m();
        let level = (deg.abs() - 90.0).abs() < 20.0;
        let [roll] = ask(
            &l.rock,
            &[
                if level {
                    ROLL_SPREAD * wide
                } else {
                    h.spread()
                },
                side_h.max(1e-6),
                q.gravity_m_s2,
                p.rocks_with_it,
            ],
        );
        let next = |k: usize, step: i32| {
            let j = k as i32 + step;
            if (0..n as i32).contains(&j) {
                turns[j as usize].0
            } else if symmetric {
                deg
            } else {
                // Right round the circle.
                turns[j.rem_euclid(n as i32) as usize].0 + 360.0 * f64::from(step)
            }
        };
        let rest = Rest {
            lean_deg: deg,
            way: way_of(deg, symmetric).into(),
            under_m: -(z + lo),
            over_m: z + hi,
            mass_over_m: z,
            volume_under_m3: u.volume,
            surface_m2: area,
            metacentre_m: metacentre,
            side_metacentre_m: side_h,
            rolls_freely: level && !h.square && side_h.abs() < 0.01 * wide,
            bob_s: bob,
            rock_s: rock,
            roll_s: if side_h > 0.01 * wide { roll } else { 0.0 },
            from_deg: [next(k, -1), next(k, 1)],
        };
        // Lying level and falling over sideways is no rest.
        if level && !rest.rolls_freely && side_h < 0.0 {
            continue;
        }
        out.rests.push(rest);
    }
    out.rests
        .sort_by(|a, b| b.metacentre_m.total_cmp(&a.metacentre_m));
    let aground = |r: &Rest| q.depth_m.is_some_and(|d| d < r.under_m);
    out.result = if out.rests.first().is_some_and(aground) {
        "aground"
    } else {
        "floats"
    }
    .into();
    if let Some(r) = out.rests.first() {
        out.why.push(format!(
            "it floats {}, {:.1} m under and {:.1} m out of {named}",
            r.way.replace('-', " "),
            r.under_m,
            r.over_m
        ));
        if aground(r) {
            out.why.push(format!(
                "{named} is only {:.1} m deep here, so it rests on the bottom",
                q.depth_m.unwrap_or(0.0)
            ));
        }
    }
    Ok(out)
}

impl Afloat {
    /// Where it comes to rest from this lean.
    pub fn from(&self, lean_deg: f64) -> Option<&Rest> {
        self.rests
            .iter()
            .find(|r| {
                [-360.0, 0.0, 360.0]
                    .iter()
                    .any(|t| (r.from_deg[0]..=r.from_deg[1]).contains(&(lean_deg + t)))
            })
            .or_else(|| {
                self.rests.iter().min_by(|a, b| {
                    (a.lean_deg - lean_deg)
                        .abs()
                        .total_cmp(&(b.lean_deg - lean_deg).abs())
                })
            })
    }
}

/// What each wave train does to a hull at this rest. `along`: how far each
/// runs from the hull's own heading, degrees (0 end on, 90 on its side).
// plumbing: the hull's length along the wave's way, and a slope from a height and a length.
pub fn rides(
    p: &FloatPack,
    h: &Hull,
    r: &Rest,
    waves: &[(Wave, f64)],
) -> Result<Vec<Ride>, String> {
    let l = Laws::take()?;
    let long = (h.length_m() * m::sin(r.lean_deg.to_radians()).abs()).max(h.widest_m());
    Ok(waves
        .iter()
        .map(|(w, along)| {
            let (sn, cs) = (m::sin(along.to_radians()), m::cos(along.to_radians()));
            let one = |span: f64, own_s: f64| -> [f64; 4] {
                ask(
                    &l.ride,
                    &[
                        w.wavelength_m,
                        r.under_m.max(0.0),
                        span,
                        w.period_s,
                        r.bob_s,
                        own_s,
                        p.damping,
                    ],
                )
            };
            let span = m::hypot(long * cs, h.widest_m() * sn);
            let [rise, rise_lag, lean, lean_lag] = one(span, r.rock_s);
            let [_, _, roll, roll_lag] = one(h.widest_m(), r.roll_s);
            let slope = (m::TAU / w.wavelength_m * w.amplitude_m).to_degrees();
            Ride {
                rise_m: rise * w.amplitude_m,
                rise_lag,
                lean_deg: lean * slope * cs,
                lean_lag,
                roll_deg: if r.roll_s > 0.0 {
                    roll * slope * sn
                } else {
                    0.0
                },
                roll_lag,
            }
        })
        .collect())
}

/// How hard the liquid hits a hull that comes down on it at this lean and speed.
// plumbing: walks the first of its way in, asking the block at each depth for the worst.
pub fn hit(
    p: &FloatPack,
    h: &Hull,
    q: &Liquid,
    lean_deg: f64,
    speed_m_s: f64,
) -> Result<Hit, String> {
    h.check()?;
    let l = Laws::take()?;
    // Never flatter than the sea lets it be, whether on its end or on its side.
    let f = p.flattest_deg;
    let a = lean_deg.abs();
    let lean = if a < f {
        f
    } else if a > 180.0 - f {
        180.0 - f
    } else if (a - 90.0).abs() < f {
        90.0 + f * if a < 90.0 { -1.0 } else { 1.0 }
    } else {
        a
    };
    let rad = if lean_deg < 0.0 { -lean } else { lean }.to_radians();
    let slices = h.cut(4 * p.slices, if lean < 90.0 { 1 } else { -1 });
    let c = Cut {
        l: &l,
        s: &slices,
        square: h.square,
    };
    let low = c.reach(rad)[0];
    let deep = (0.75 * h.widest_m()).min(h.length_m().max(h.widest_m()));
    let mut out = Hit {
        speed_m_s,
        ..Default::default()
    };
    const STEPS: u32 = 120;
    let at = |i: u32| {
        let u = f64::from(i) / f64::from(STEPS);
        deep * u * u
    };
    let vol = |d: f64| c.under(-low - d, rad).volume;
    let span = |d: f64| c.patch(-low - d, rad)[1];
    let mut before = (0.0, 0.0, 0.0);
    let mut t = 0.0;
    let mut v = speed_m_s;
    for i in 1..=STEPS {
        let d = at(i);
        let now = vol(d);
        let area = (now - before.1) / (d - before.0);
        let mid = 0.5 * (d + before.0);
        let added = l.with_it(
            q.density_kg_m3,
            area,
            span(mid).max(m::sqrt(area.max(0.0) / m::PI)),
        );
        let grows = ((added - before.2) / (d - before.0)).max(0.0);
        let [left, slowing] = ask(
            &l.meets,
            &[h.mass_kg, speed_m_s, 0.5 * (added + before.2), grows],
        );
        t += (d - before.0) / (0.5 * (v + left)).max(1e-6);
        v = left;
        let g = slowing / G0;
        if g > out.peak_g {
            out.peak_g = g;
            out.at_m = mid;
            out.after_s = t;
            out.push_pa = slowing * h.mass_kg / area.max(1e-6);
        }
        before = (d, now, added);
    }
    Ok(out)
}

/// What follows the first touch: it goes under, comes up, leans to where it
/// rests and bobs until it lies still.
// plumbing: steps the sums of the lift, the weight and the drag forward in time.
pub fn settle(
    p: &FloatPack,
    h: &Hull,
    q: &Liquid,
    rest: &Rest,
    lean_deg: f64,
    speed_m_s: f64,
) -> Result<Vec<Settling>, String> {
    let l = Laws::take()?;
    let slices = h.cut(p.slices, 0);
    let c = Cut {
        l: &l,
        s: &slices,
        square: h.square,
    };
    let (g, rho) = (q.gravity_m_s2, q.density_kg_m3);
    // Perfectly on end it would hang there for ever: the sea never lets it.
    let start = if lean_deg.abs() < p.flattest_deg {
        p.flattest_deg
    } else {
        lean_deg
    };
    let mut lean = start.to_radians();
    let mut z = -c.reach(lean)[0];
    let [_, half, _] = c.patch(rest.mass_over_m, rest.lean_deg.to_radians());
    let with = l.with_it(rho, rest.surface_m2, half);
    let k = h.spread();
    let turning = h.mass_kg * k * k * (1.0 + p.rocks_with_it);
    let (bob, rock) = (rest.bob_s.max(0.1), rest.rock_s.clamp(0.1, 1.0e4));
    let dt = 0.02 * bob.min(rock);
    let end = p.settle_bobs * bob.max(rock);
    let every = end / 240.0;
    let (die_z, die_l) = (
        2.0 * p.damping * m::TAU / bob,
        2.0 * p.damping * m::TAU / rock,
    );
    let (mut w, mut o) = (-speed_m_s, 0.0);
    let (mut t, mut next) = (0.0, 0.0);
    let mut out = vec![];
    while t < end {
        if t >= next {
            out.push(Settling {
                t,
                mass_over_m: z,
                lean_deg: lean.to_degrees(),
            });
            next += every;
        }
        let u = c.under(z, lean);
        let [lift, net] = ask(&l.held, &[rho, u.volume, h.mass_kg, g]);
        // The liquid moves with what is under, and drags on it.
        let wet = (u.volume / rest.volume_under_m3).min(1.0);
        w += dt * (net / (h.mass_kg + wet * with) - wet * die_z * w);
        o += dt * (-lift * u.across / u.volume.max(1e-9) / turning - wet * die_l * o);
        z += dt * w;
        lean += dt * o;
        t += dt;
    }
    out.push(Settling {
        t,
        mass_over_m: z,
        lean_deg: lean.to_degrees(),
    });
    Ok(out)
}

/// Volume under and wetted sides of a hull standing on its foot, by how deep
/// the zero of its own frame is: `n` even rows from none to `deepest_m`.
// plumbing: reads the slices at even depths, and the sides as a tube's.
pub(crate) fn by_depth(
    p: &FloatPack,
    h: &Hull,
    deepest_m: f64,
    n: usize,
) -> Result<Vec<[f64; 2]>, String> {
    let l = Laws::take()?;
    let slices = h.cut(p.slices, 0);
    let c = Cut {
        l: &l,
        s: &slices,
        square: h.square,
    };
    Ok((0..n)
        .map(|i| {
            let deep = deepest_m * i as f64 / (n - 1) as f64;
            let v = c.under(h.mass_at_m - deep, 0.0).volume;
            let long = (deep - h.foot()).clamp(0.0, h.length_m());
            [v, m::PI * h.widest_m() * long]
        })
        .collect())
}

/// The least ballast under its foot that stands it on end, firmly. None: it
/// already does, or none would before it sinks.
// plumbing: a search by halves over how heavy the ballast is.
pub fn ballast(p: &FloatPack, h: &Hull, q: &Liquid) -> Result<Option<Ballast>, String> {
    h.check()?;
    let l = Laws::take()?;
    let slices = h.cut(p.slices, 0);
    let whole = Cut {
        l: &l,
        s: &slices,
        square: h.square,
    }
    .under(-1.0e9, 0.0)
    .volume;
    let foot = h.stations[0].width_m.max(0.25 * h.widest_m());
    let at_m = h.foot() - p.ballast_hangs * foot;
    let want = p.firm * h.widest_m();
    let firm = |kg: f64| {
        let b = h.with(kg, at_m, 0.0);
        let s = b.cut(p.slices, 0);
        let c = Cut {
            l: &l,
            s: &s,
            square: h.square,
        };
        let e = 1.0_f64.to_radians();
        c.lever(b.mass_kg / q.density_kg_m3, e) / e >= want
    };
    if firm(0.0) {
        return Ok(None);
    }
    let most = 0.98 * whole * q.density_kg_m3 - h.mass_kg;
    if most <= 0.0 || !firm(most) {
        return Ok(None);
    }
    let (mut lo, mut hi) = (0.0, most);
    for _ in 0..24 {
        let mid = 0.5 * (lo + hi);
        if firm(mid) {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    Ok(Some(Ballast { wet_kg: hi, at_m }))
}
