//! A line let down from a ship into a world's air (HL1): a ship on her
//! engines above a layer she cannot go into, flying steadily, with a long
//! line trailing below and behind her and something on its end.
//!
//! **How they fly.** She leans the way she goes. Leaning turns part of her
//! push forward, and she speeds up until the air holds her back by as much,
//! so the lean and the speed are one choice ([`steady`] works out the second
//! from the first). The line lies back at each level at the slant where its
//! weight and the air's push on it balance, worked out from its free end up.
//! Her exhaust goes down along her own lean, and the line trails far flatter,
//! so the two part by themselves.
//!
//! **What shakes her.** Nothing here is a set shaking. Gusts of a given
//! speed, in swirls of a given size, tilt the wind she meets and the wind
//! the line meets lower down; the line is followed as a string of weights
//! that can pull and not push, and tugs her where it is made fast, off her
//! centre of mass; and her own wake shakes her as it does on the way down
//! ([`crate::descent::ride`]). [`shaken`] steps the two together.
//!
//! **What is left out.** What her exhaust does to the air it passes through:
//! how much of a drive's light a given air takes in is not known here to
//! within many powers of ten.
//!
//! Frame: x the way she flies, y to her left, z up; the origin is where the
//! line is made fast. Air is met at rest, so the wind she feels is her speed.

use crate::descent::RideSettings;
use crate::kepler::{add, cross, dot, norm, scale, sub, V3};
use crate::sums::run;
use serde::{Deserialize, Serialize};
use sse_core::draw::mix64;
use sse_core::math as m;

pub const LINE_IN_AIR: &str = "sse.flight.line_in_air";
pub const LINE_SWING: &str = "sse.flight.line_swing";

/// Pack settings (`nav.descent.hang`), each with its row in the fudge register.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HangSettings {
    /// Push of air square on the line, over the air's own push on its width.
    pub line_drag: f64,
    pub line_rub: f64,
    /// The same for the ship's hull, taken as a round body.
    pub hull_drag: f64,
    /// How far the line stretches before it parts, a share of its length.
    pub stretch_at_break: f64,
    /// Damping of the whole line's slowest stretch, a share of what would stop it dead.
    pub stretch_damping: f64,
    /// Share of its swinging what hangs on the end loses where it is made fast, of what would stop it swinging at all.
    pub end_swing_damping: f64,
    /// Speed of the gusts along each direction, over the speed rising air has.
    pub stir: f64,
    /// Weights the line is followed as.
    pub pieces: usize,
    /// Separate swirl sizes the gusts are made of.
    pub tones: usize,
    /// Run before the shaking is read, s, so its start is forgotten.
    pub settle_s: f64,
    /// Weights a line is followed as between two craft in empty space, where nothing pushes on it along its way.
    pub tow_pieces: usize,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Line {
    pub length_m: f64,
    pub radius_m: f64,
    pub density_kg_m3: f64,
    /// Strength over density, J/kg.
    pub strength_j_kg: f64,
    /// What hangs on its end.
    pub end_mass_kg: f64,
    #[serde(default)]
    pub end_radius_m: f64,
}

/// A ship's size as the air meets it, and where a line is made fast on her.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HullShape {
    pub length_m: f64,
    pub width_m: f64,
    /// Ahead of her centre of mass, and out from it on the side away from where she flies.
    #[serde(default)]
    pub fast_at_m: [f64; 2],
}

/// How a craft that does not float is held up in a world's air: on her
/// engines, leaning the way she flies, with a line let down or none.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Held {
    pub lean_deg: f64,
    /// Which way she flies, degrees clockwise from north.
    #[serde(default)]
    pub heading_deg: f64,
    /// Which of her design's states she is in, and what propellant she has left.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub propellant_t: Option<f64>,
    pub hull: HullShape,
    pub line: Line,
    /// The pressure the line's end hangs at.
    pub end_bar: f64,
}

/// The ship as the air meets her.
#[derive(Clone, PartialEq, Debug)]
pub struct Hull {
    pub mass_kg: f64,
    pub length_m: f64,
    pub width_m: f64,
    /// How far ahead of her centre of mass the line is made fast, along her,
    /// and how far out to her side.
    pub fast_at_m: [f64; 2],
}

/// The air `above_m` over the line's free end: density, kg/m3.
pub type Density<'a> = &'a dyn Fn(f64) -> f64;

fn push(rho: f64, v: f64, slant: f64, width: f64, drag: f64, rub: f64) -> [f64; 2] {
    run(LINE_IN_AIR, &[rho, v, slant, width, drag, rub])
}

/// The air's push on a metre of a round body lying along the unit `along`, in the wind `w`.
// plumbing: splits a wind into the part along a body and the part across it; how hard each pushes is the block's.
fn pushed(rho: f64, w: V3, along: V3, width: f64, drag: f64, rub: f64) -> V3 {
    let v = norm(w);
    if v <= 0.0 || width <= 0.0 {
        return [0.0; 3];
    }
    let a = dot(w, along);
    let across = sub(w, scale(along, a));
    let s = norm(across);
    let [f, k] = push(rho, v, (s / v).min(1.0), width, drag, rub);
    let side = if s > 0.0 {
        scale(across, f / s)
    } else {
        [0.0; 3]
    };
    add(side, scale(along, if a < 0.0 { -k } else { k }))
}

/// How it hangs in steady flight.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Steady {
    pub speed_m_s: f64,
    pub lean_deg: f64,
    pub thrust_n: f64,
    /// How far above the line's free end she is, and how far ahead of it.
    pub above_m: f64,
    pub ahead_m: f64,
    /// The pull where the line is made fast, along it and as it pulls on her.
    pub pull_n: f64,
    pub pull: V3,
    /// How far from straight down the line leaves her, and lies at its end.
    pub from_down_deg: f64,
    pub end_from_down_deg: f64,
    /// The line from her to its end, evenly spaced, from where it is made fast.
    pub line_m: Vec<V3>,
}

/// The line's shape at `speed`: its points from the free end up, and the pull at each.
// plumbing: adds up weight and push along the line; the push is the block's.
fn lies(s: &HangSettings, l: &Line, g: f64, air: Density, speed: f64) -> (Vec<V3>, Vec<V3>) {
    let n = s.pieces.max(4);
    let ds = l.length_m / n as f64;
    let kg_m = weight_m(l);
    let wind = [-speed, 0.0, 0.0];
    let end = scale(
        pushed(
            air(0.0),
            wind,
            [0.0, 0.0, 1.0],
            2.0 * l.end_radius_m,
            s.line_drag,
            0.0,
        ),
        2.0 * l.end_radius_m,
    );
    // What the line above must pull up and forward with.
    let mut t: V3 = [-end[0], 0.0, l.end_mass_kg * g - end[2]];
    let mut at: V3 = [0.0; 3];
    let (mut points, mut pulls) = (vec![at], vec![t]);
    // The most a metre of it can be pushed, for how quickly its slant can turn.
    let [most, _] = push(
        air(0.0),
        speed,
        1.0,
        2.0 * l.radius_m,
        s.line_drag,
        s.line_rub,
    );
    for _ in 0..n {
        let mut left = ds;
        while left > 0.0 {
            // Short steps where the pull is small and the line bends sharply.
            let step = (BEND * norm(t) / (most + kg_m * g)).clamp(ds * 1e-3, ds);
            let step = if step > left - ds * 1e-6 { left } else { step };
            left -= step;
            // The slant within a step from the pull half way up it, found twice over.
            let mut half = t;
            for _ in 0..2 {
                let e = scale(half, 1.0 / norm(half).max(1e-9));
                let rho = air(at[2] + 0.5 * step * e[2]);
                let f = pushed(rho, wind, e, 2.0 * l.radius_m, s.line_drag, s.line_rub);
                half = add(t, scale([-f[0], -f[1], kg_m * g - f[2]], 0.5 * step));
            }
            let e = scale(half, 1.0 / norm(half).max(1e-9));
            t = add(t, scale(sub(half, t), 2.0));
            at = add(at, scale(e, step));
        }
        points.push(at);
        pulls.push(t);
    }
    (points, pulls)
}

// plumbing: a round line's weight a metre is its section times its density.
pub(crate) fn weight_m(l: &Line) -> f64 {
    m::PI * l.radius_m * l.radius_m * l.density_kg_m3
}

/// The pull at which it parts, N.
pub fn parts_at(l: &Line) -> f64 {
    let [f] = run(crate::pair::LINE_STRENGTH, &[l.strength_j_kg, weight_m(l)]);
    f
}

/// Time of one swing of the line, s.
pub fn swing_s(l: &Line, g: f64) -> f64 {
    let [t] = run(
        LINE_SWING,
        &[g, l.length_m, weight_m(l) * l.length_m, l.end_mass_kg],
    );
    t
}

/// How far the pull may turn in one step along the line, radians.
const BEND: f64 = 0.2;
/// Fastest looked at, m/s.
const FASTEST: f64 = 5000.0;

/// The speed at which a ship leaning `lean_deg` flies steadily, and how her line then lies.
// plumbing: halves a span of speeds until the pushes on her balance; each push is a block's.
pub fn steady(
    s: &HangSettings,
    h: &Hull,
    l: &Line,
    g: f64,
    air: Density,
    lean_deg: f64,
) -> Result<Steady, String> {
    let lean = lean_deg.to_radians();
    let (sin, cos) = (m::sin(lean), m::cos(lean));
    let along: V3 = [sin, 0.0, cos];
    let at = |speed: f64| {
        let (points, pulls) = lies(s, l, g, air, speed);
        let (top, pull) = (points[points.len() - 1], pulls[pulls.len() - 1]);
        let hull = scale(
            pushed(
                air(top[2]),
                [-speed, 0.0, 0.0],
                along,
                h.width_m,
                s.hull_drag,
                s.line_rub,
            ),
            h.length_m,
        );
        // What her engines must give: forward against the air, up against the weight.
        let ahead = pull[0] - hull[0];
        let up = h.mass_kg * g + pull[2] - hull[2];
        (ahead, up, points, pull)
    };
    let short = |speed: f64| {
        let (ahead, up, _, _) = at(speed);
        ahead * cos - up * sin
    };
    let (mut lo, mut hi) = (0.0, FASTEST);
    if short(hi) < 0.0 {
        return Err(format!(
            "the air there is too thin to hold her back: leaning {lean_deg} degrees she only goes faster"
        ));
    }
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if short(mid) < 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let speed = 0.5 * (lo + hi);
    let (ahead, up, points, pull) = at(speed);
    let top = points[points.len() - 1];
    let down = |a: V3, b: V3| {
        let d = sub(b, a);
        m::atan2(m::hypot(d[0], d[1]), d[2]).to_degrees()
    };
    let n = points.len();
    Ok(Steady {
        speed_m_s: speed,
        lean_deg,
        thrust_n: m::hypot(ahead, up),
        above_m: top[2],
        ahead_m: top[0],
        pull_n: norm(pull),
        pull: scale(pull, -1.0),
        from_down_deg: down(points[n - 2], points[n - 1]),
        end_from_down_deg: down(points[0], points[1]),
        line_m: points.iter().rev().map(|p| sub(*p, top)).collect(),
    })
}

/// What shakes them.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Rough {
    /// Speed of the gusts along each direction, root mean square, m/s.
    pub gust_m_s: f64,
    pub key: u64,
}

/// One moment of the shaking.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Moment {
    /// How far she has rocked from her lean: nose forward, and nose to her left, degrees.
    pub rock_deg: [f64; 2],
    /// How hard she is jolted, over her steady flight, standard gravities.
    pub jolt_g: V3,
    pub pull_n: f64,
    /// Which way what hangs on the line's end is turned: from its middle to where it is made fast.
    pub end_way: V3,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Shaken {
    /// Between two moments, s.
    pub step_s: f64,
    pub moments: Vec<Moment>,
    /// Between two shapes of the line, s, and each: from her to its end, m.
    pub shape_step_s: f64,
    pub shapes: Vec<Vec<V3>>,
    /// Root mean squares over the run, and the most.
    pub rock_deg: f64,
    pub rock_most_deg: f64,
    pub jolt_g: f64,
    pub jolt_most_g: f64,
    pub pull_most_n: f64,
    pub pull_least_n: f64,
}

/// Swirls of many sizes riding past: a sum of waves in von Karman's shares.
struct Tones {
    /// Turns a second, height, and a start for each of three directions.
    waves: Vec<(f64, f64, [f64; 3], f64)>,
}

impl Tones {
    /// `turn_s`: how long the main swirl takes to pass.
    // plumbing: the shares of a measured spectrum laid out as waves whose squares add to one.
    fn new(n: usize, turn_s: f64, key: u64) -> Tones {
        let n = n.max(2);
        let (lo, hi) = (0.03 / turn_s, 6.0 / turn_s);
        let ratio = m::pow(hi / lo, 1.0 / (n - 1) as f64);
        let unit = |i: u64| (mix64(key ^ mix64(i + 1)) >> 11) as f64 / (1u64 << 53) as f64;
        let mut waves = vec![];
        let mut whole = 0.0;
        for i in 0..n {
            let f = lo * m::pow(ratio, i as f64);
            // Von Karman 1948: the energy at each pitch falls as its -5/3 past the main swirl.
            let x = 1.339 * 2.0 * m::PI * f * turn_s;
            let e = f / m::pow(1.0 + x * x, 5.0 / 6.0);
            whole += e;
            let k = 4 * i as u64;
            let ph = |j: u64| 2.0 * m::PI * unit(k + j);
            waves.push((
                f,
                m::sqrt(2.0 * e),
                [ph(0), ph(1), ph(2)],
                unit(k + 3) - 0.5,
            ));
        }
        for w in &mut waves {
            w.1 /= m::sqrt(whole);
        }
        Tones { waves }
    }
    /// At `t`, and `turns_up`: how far up or down the place is, in seconds of the wind's passing.
    // plumbing: adds up the waves at a moment; their shares are laid out above.
    fn at(&self, t: f64, up_s: f64) -> V3 {
        self.over(t, up_s, 0.0)
    }
    /// The same, averaged over a stretch that takes `long_s` to pass: a length of line feels the mean of what lies
    /// along it, so swirls shorter than it cancel.
    // plumbing: the mean of a sine over a stretch is the sine at its middle times sin(z)/z.
    fn over(&self, t: f64, up_s: f64, long_s: f64) -> V3 {
        let mut out = [0.0; 3];
        for (f, a, ph, k) in &self.waves {
            let x = 2.0 * m::PI * f * (t + 2.0 * k * up_s);
            let z = m::PI * f * long_s;
            let a = if z > 1e-6 { a * m::sin(z) / z } else { *a };
            for j in 0..3 {
                out[j] += a * m::sin(x + ph[j]);
            }
        }
        out
    }
}

// plumbing: a way of length one.
fn unit(a: V3) -> V3 {
    scale(a, 1.0 / norm(a).max(1e-9))
}

/// The pull in a length of line `long` whose own length is `ds`: a line pulls and cannot push.
// plumbing: a spring that goes slack, with the stiffness its block's strength gives.
pub(crate) fn pulls(stiff: f64, long: f64, ds: f64) -> f64 {
    (stiff * (long - ds)).max(0.0)
}

/// What a line's stuff takes out of its stretching in one step, length by length, each pair of weights sharing it: from
/// its first end down and then from its last end up, so neither way is favoured. `lightness`: one over each weight's
/// mass, nought for one that is held. Gives the push its first end was given, N s.
// plumbing: a dashpot between two weights, solved exactly over the step.
pub(crate) fn settles(
    x: &[V3],
    v: &mut [V3],
    ds: f64,
    slow_dt: f64,
    lightness: impl Fn(usize) -> f64,
) -> V3 {
    let n = x.len() - 1;
    let mut first = [0.0; 3];
    for back in [false, true] {
        for j in 0..n {
            let k = if back { n - 1 - j } else { j };
            let d = sub(x[k + 1], x[k]);
            let long = norm(d);
            if long <= ds {
                continue;
            }
            let e = scale(d, 1.0 / long);
            let (a, b) = (lightness(k), lightness(k + 1));
            let opens = dot(sub(v[k + 1], v[k]), e);
            let takes = opens * (1.0 - m::exp(-0.5 * slow_dt * (a + b))) / (a + b);
            v[k] = add(v[k], scale(e, takes * a));
            v[k + 1] = sub(v[k + 1], scale(e, takes * b));
            if k == 0 {
                first = add(first, scale(e, takes));
            }
        }
    }
    first
}

/// How often the gusts on the line are read again, s.
const GUST_STEP_S: f64 = 0.1;
/// Moments and shapes are told this far apart, s.
const TOLD_S: f64 = 0.05;
const SHAPES_S: f64 = 0.25;

/// Fly on for `for_s` in rough air from the steady state.
// plumbing: steps weights and springs by Newton's law; the air's push on the line, how the air swings a craft and what gusts and wake do to it are blocks, read once and scaled by the square of the wind they go with.
#[allow(clippy::too_many_arguments)]
pub fn shaken(
    s: &HangSettings,
    r: &RideSettings,
    h: &Hull,
    l: &Line,
    g: f64,
    air: Density,
    st: &Steady,
    rough: Rough,
    for_s: f64,
) -> Shaken {
    let n = st.line_m.len() - 1;
    let ds = l.length_m / n as f64;
    let kg = weight_m(l) * ds;
    let speed = st.speed_m_s.max(1.0);
    let rho = air(st.above_m);
    // The line.
    let stiff = parts_at(l) / s.stretch_at_break / ds;
    let quick = m::sqrt(stiff / kg);
    let dt = (0.6 / quick).min(0.01);
    // How fast a length's stretching dies: its stuff loses the stated share of the whole line's slowest stretch, so
    // it does not depend on how many lengths the line is followed as.
    let slowest = m::PI / 2.0 * quick / n as f64;
    let slow = 2.0 * s.stretch_damping / slowest * stiff;
    let mut x = st.line_m.clone();
    let mut v = vec![[0.0; 3]; n + 1];
    let mass = |i: usize| {
        if i == n {
            0.5 * kg + l.end_mass_kg
        } else if i == 0 {
            0.5 * kg
        } else {
            kg
        }
    };
    // Push on each length of line for air of 1 m/s square on, and along it.
    let loads: Vec<[f64; 2]> = x
        .windows(2)
        .map(|p| {
            let rho = air(st.above_m + 0.5 * (p[0][2] + p[1][2]));
            let width = 2.0 * l.radius_m;
            let [f, _] = push(rho, 1.0, 1.0, width, s.line_drag, 0.0);
            let [_, k] = push(rho, 1.0, 0.0, width, 0.0, s.line_rub);
            [f * ds, k * ds]
        })
        .collect();
    // And on what hangs on its end.
    let wide = 2.0 * l.end_radius_m;
    let on_end = if wide > 0.0 {
        let [f, _] = push(air(0.0), 1.0, 1.0, wide, s.line_drag, 0.0);
        f * wide
    } else {
        0.0
    };
    // The ship: a bar on the air's spring, as on the way down.
    let face = h.length_m * h.width_m * m::cos(st.lean_deg.to_radians());
    let [rate, share, _] = crate::sums::air_spring([
        speed,
        rho,
        face,
        h.length_m,
        h.mass_kg,
        r.righting_slope,
        r.steering_rad_s,
    ]);
    // A jolt for a gust of 1 m/s across her, and for her wake alone.
    let jolt_of = |gust: f64, wake: f64| {
        crate::sums::rough_ride([
            speed,
            rho,
            face,
            h.mass_kg,
            gust,
            r.lift_slope,
            wake,
            r.righting_slope,
            share,
            1.0,
            1.0,
        ])
    };
    let [rock_1, jolt_1] = jolt_of(1.0, 0.0);
    let [rock_w, jolt_w] = jolt_of(0.0, r.wake_shake);
    // plumbing: a uniform bar's moment of inertia, as the block that swings her takes it.
    let inertia = h.mass_kg * h.length_m * h.length_m / 12.0;
    let gusts = Tones::new(s.tones, r.eddy_m / speed, rough.key);
    let wakes = Tones::new(
        s.tones,
        r.wake_length * h.length_m / speed,
        rough.key ^ 0x5bd1_e995,
    );
    let along: V3 = [
        m::sin(st.lean_deg.to_radians()),
        0.0,
        m::cos(st.lean_deg.to_radians()),
    ];
    let (mut rock, mut turn) = ([0.0f64; 2], [0.0f64; 2]);
    let mut on_line = vec![[0.0; 3]; n + 1];
    let (mut gust, mut wake) = ([0.0; 3], [0.0; 3]);
    let every = |over: f64| (m::round(over / dt) as usize).max(1);
    let (told, shaped, blown) = (every(TOLD_S), every(SHAPES_S), every(GUST_STEP_S));
    let settle = every(s.settle_s.max(dt));
    let total = settle + every(for_s.max(dt));
    let mut out = Shaken {
        step_s: told as f64 * dt,
        moments: vec![],
        shape_step_s: shaped as f64 * dt,
        shapes: vec![],
        rock_deg: 0.0,
        rock_most_deg: 0.0,
        jolt_g: 0.0,
        jolt_most_g: 0.0,
        pull_most_n: 0.0,
        pull_least_n: f64::INFINITY,
    };
    // What hangs on the end, as an even ball made fast at its rim: how quickly the line's pull turns it.
    // plumbing: a uniform ball's moment of inertia is two fifths of its mass times its radius squared.
    let turns = 1.0 / (0.4 * l.end_mass_kg * l.end_radius_m).max(1e-9);
    let mut way = unit(sub(x[n - 1], x[n]));
    let mut spin: V3 = [0.0; 3];
    let mut force = vec![[0.0; 3]; n + 1];
    let still: V3 = [-speed, 0.0, 0.0];
    // Its pull once it hangs even, as this string of weights has it.
    let mut even = st.pull;
    for i in 0..total {
        let t = i as f64 * dt;
        if i % blown == 0 && i >= settle / 2 {
            for (k, w) in on_line.iter_mut().enumerate() {
                // The air she met a while ago is what the line behind her meets now.
                *w = scale(
                    gusts.over(t + x[k][0] / speed, x[k][2] / speed, ds / speed),
                    rough.gust_m_s,
                );
            }
        }
        gust = if i % 4 == 0 {
            wake = wakes.at(t, 0.0);
            scale(gusts.at(t, 0.0), rough.gust_m_s)
        } else {
            gust
        };
        for (k, f) in force.iter_mut().enumerate() {
            *f = [0.0, 0.0, -mass(k) * g];
        }
        let mut hauls: V3 = [0.0; 3];
        for k in 0..n {
            let d = sub(x[k + 1], x[k]);
            let long = norm(d).max(1e-9);
            let e = scale(d, 1.0 / long);
            let pulls = pulls(stiff, long, ds);
            if k + 1 == n {
                hauls = scale(e, -pulls);
            }
            force[k] = add(force[k], scale(e, pulls));
            force[k + 1] = sub(force[k + 1], scale(e, pulls));
            // The air on this length, half met at each of its ends.
            for q in [k, k + 1] {
                let w = sub(add(still, on_line[q]), v[q]);
                let down = dot(w, e);
                let across = sub(w, scale(e, down));
                let load = add(
                    scale(across, 0.5 * loads[k][0] * norm(across)),
                    scale(e, 0.5 * loads[k][1] * down * down.abs()),
                );
                force[q] = add(force[q], load);
            }
        }
        let w = sub(add(still, on_line[n]), v[n]);
        force[n] = add(force[n], scale(w, on_end * norm(w)));
        // What is left on its made-fast end is what pulls on her.
        let mut pull = force[0];
        // The first half of the settling lets the line find its own stretch, held still.
        let held = if i < settle / 2 { 1.0 - dt } else { 1.0 };
        for k in 1..=n {
            v[k] = scale(add(v[k], scale(force[k], dt / mass(k))), held);
        }
        // Her end is held by her.
        let took = settles(&x, &mut v, ds, slow * dt, |k| {
            if k == 0 {
                0.0
            } else {
                1.0 / mass(k)
            }
        });
        pull = add(pull, scale(took, 1.0 / dt));
        for k in 1..=n {
            x[k] = add(x[k], scale(v[k], dt));
        }
        // The line's pull turns what hangs on it to hang straight; where it is made fast rubs, harder the harder it is
        // pulled. While the line is slack nothing turns it or stops it.
        let rubs = 2.0 * s.end_swing_damping * m::sqrt(norm(hauls) * turns);
        spin = scale(
            add(spin, scale(cross(way, hauls), turns * dt)),
            m::exp(-rubs * dt),
        );
        way = unit(add(way, scale(cross(spin, way), dt)));
        // The line's pull beyond its steady one, made fast ahead of her middle.
        if i < settle / 2 {
            even = pull;
        }
        let tug = sub(pull, even);
        let arm = add(
            scale(along, h.fast_at_m[0]),
            [-along[2] * h.fast_at_m[1], 0.0, along[0] * h.fast_at_m[1]],
        );
        let twist = [
            arm[2] * tug[0] - arm[0] * tug[2],
            arm[2] * tug[1] - arm[1] * tug[2],
        ];
        // Gusts across her, in the plane she leans in and out of it.
        let broad = [gust[2], gust[1]];
        let shakes = [wake[0], wake[1]];
        for j in 0..2 {
            let to = rock_1 * broad[j] + rock_w * shakes[j];
            let a = rate * rate * (to - rock[j]) - 2.0 * r.damping * rate * turn[j]
                + twist[j] / inertia;
            turn[j] += a * dt;
            rock[j] += turn[j] * dt;
        }
        if i < settle || (i - settle) % told != 0 {
            continue;
        }
        if (i - settle) % shaped < told && out.shapes.len() * shaped <= i - settle {
            // Told to the centimetre.
            let cm = |a: &V3| a.map(|q| m::round(q * 100.0) / 100.0);
            out.shapes.push(x.iter().map(cm).collect());
        }
        // A gust along her way changes the push that holds her back, by twice its share of her speed.
        let slows = 2.0 * s.hull_drag * gust[0] * jolt_1 / r.lift_slope.max(1e-9);
        let jolt = scale(
            add(
                [
                    slows,
                    jolt_1 * gust[1] + jolt_w * wake[1],
                    jolt_1 * gust[2] + jolt_w * wake[2],
                ],
                scale(tug, 1.0 / h.mass_kg),
            ),
            1.0 / crate::G0,
        );
        let pull_n = norm(pull);
        out.pull_most_n = out.pull_most_n.max(pull_n);
        out.pull_least_n = out.pull_least_n.min(pull_n);
        out.moments.push(Moment {
            rock_deg: [rock[0].to_degrees(), rock[1].to_degrees()],
            jolt_g: jolt,
            pull_n,
            end_way: way.map(|q| m::round(q * 1e4) / 1e4),
        });
    }
    let count = out.moments.len().max(1) as f64;
    let (mut a, mut b) = (0.0, 0.0);
    for q in &out.moments {
        let (r2, j2) = (
            q.rock_deg[0] * q.rock_deg[0] + q.rock_deg[1] * q.rock_deg[1],
            dot(q.jolt_g, q.jolt_g),
        );
        a += r2;
        b += j2;
        out.rock_most_deg = out.rock_most_deg.max(m::sqrt(r2));
        out.jolt_most_g = out.jolt_most_g.max(m::sqrt(j2));
    }
    out.rock_deg = m::sqrt(a / count);
    out.jolt_g = m::sqrt(b / count);
    out
}
