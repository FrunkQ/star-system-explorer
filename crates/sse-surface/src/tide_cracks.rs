//! IF2: lines where the daily tide cracks a floating ice shell. A moon on a
//! stretched orbit has a tide that swells and rocks once an orbit; a thin
//! shell riding an ocean follows it, and its skin is pulled
//! (the flow `sse.base.tide-cracks`). Where that opens
//! the ice (`crack_opens`) a crack runs square to the hardest pull, and the
//! pull turns while it runs: a fast crack is a long smooth line, a slow one a
//! chain of arcs (Hoppa et al. 1999). Beside it lies what the ocean's spray
//! leaves (`crack_stain`), brown where radiation has worked on it.
//!
//! Nothing here reads a world's name: no ocean, no eccentric orbit, or a pull
//! too weak for the ice, and there are no lines.

use crate::laws::{ask_all, held};
use crate::top_layer::TopLayer;
use crate::{Body, SurfaceEnvelope, M_EARTH_KG, R_EARTH_M};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_physics::starts;
use std::collections::BTreeMap;

/// How a shell's lines are laid out (base surface pack, `top_layer.cracks`;
/// each a row of the fudge register, `if2-crack-layout`).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct CrackSettings {
    /// Great lines lie this many shell thicknesses apart.
    pub shells_apart: f64,
    /// The pull at a crack's tip, against the ice's toughness, from which it
    /// opens.
    pub opens_at: f64,
    /// A running crack goes on down to this share of the pull that began it.
    pub runs_on: f64,
    /// How fast cracks run on, m/s.
    pub slowest_m_s: f64,
    pub fastest_m_s: f64,
    /// The shortest and longest lines, radians round the world.
    pub shortest: f64,
    pub longest: f64,
    /// How far the shell has slipped round since its oldest lines, turns.
    pub slipped: f64,
    /// The most lines a world is given.
    pub most: usize,
}

/// One straight piece of a line.
#[derive(Clone, Copy, Debug)]
pub struct Piece {
    a: [f64; 3],
    b: [f64; 3],
    pub mid: [f64; 3],
    /// Half its length, radians.
    half: f64,
    line: u32,
}

/// A world's tide cracks, ready to paint.
#[derive(Clone)]
pub struct TideCracks {
    pub pieces: Vec<Piece>,
    /// Each line's stain: reflectance at 650, 550 and 450 nm.
    stains: Vec<[f64; 3]>,
    /// How much of a stained layer, by mass, radiation has turned red or dark:
    /// the mean over the lines.
    pub changed: f64,
    /// How far a stain reaches, radians and metres.
    reach: f64,
    pub reach_m: f64,
    pub daily: Daily,
    key: u64,
}

impl std::fmt::Debug for TideCracks {
    /// The atlas's key reads this: what the lines were laid from, not each.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let n = (self.key, self.pieces.len(), self.reach.to_bits());
        write!(f, "TideCracks{:?}{:?}", n, self.stains)
    }
}

use crate::sketch::dot;

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

// plumbing: an arrow made one long, geometry.
fn unit(v: [f64; 3]) -> [f64; 3] {
    let l = m::sqrt(dot(v, v)).max(1e-300);
    v.map(|x| x / l)
}

/// The shell's pull through an orbit, its laws held.
struct Pull {
    stretch: sse_physics::Law,
    pull: sse_physics::Law,
}

impl Pull {
    fn take() -> Pull {
        Pull {
            stretch: held("sse.icy.shell_stretch"),
            pull: held("sse.icy.shell_pull"),
        }
    }

    /// The hardest pull at `p` when the moon is `phase` round its orbit from
    /// closest, in the tide's own measure, and the way a crack runs there.
    /// +x looks at the planet and +y back along the orbit ([`crate::atlas`]).
    // plumbing: turns the blocks' east and north into a direction in space.
    fn at(&self, p: [f64; 3], phase: f64) -> (f64, [f64; 3]) {
        let east = unit([-p[1], p[0], 0.0]);
        let north = cross(p, east);
        let x = [
            p[0],
            p[1],
            east[0],
            east[1],
            north[0],
            north[1],
            m::cos(phase),
            m::sin(phase),
        ];
        let s = ask_all::<3>(&self.stretch, &x);
        let [most, across, slant] = ask_all::<3>(&self.pull, &s);
        // The hardest pull's bearing from east; the crack runs square to it.
        let th = 0.5 * m::atan2(slant, across) + 0.5 * m::PI;
        let (c, n) = (m::cos(th), m::sin(th));
        let way = [0, 1, 2].map(|k| c * east[k] + n * north[k]);
        (most, way)
    }

    /// The hardest pull anywhere at any time of the orbit.
    // plumbing: the most of the pull blocks' answers over a grid of places and times.
    fn peak(&self) -> f64 {
        let mut most: f64 = 0.0;
        for j in 0..9 {
            let z = m::sin((j as f64 * 10.0) * m::PI / 180.0);
            let r = m::sqrt(1.0 - z * z);
            for i in 0..18 {
                let l = (i as f64 + 0.5) * m::PI / 9.0;
                for k in 0..12 {
                    let p = [r * m::cos(l), r * m::sin(l), z];
                    most = most.max(self.at(p, k as f64 * m::PI / 6.0).0);
                }
            }
        }
        most
    }
}

fn mix(mut x: u64) -> u64 {
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

/// The `i`th draw of line `n`, 0 to 1.
fn draw(key: u64, n: u64, i: u64) -> f64 {
    let x = mix(key
        ^ mix(n
            .wrapping_mul(64)
            .wrapping_add(i)
            .wrapping_add(0x9e37_79b9_7f4a_7c15)));
    (x >> 11) as f64 / (1u64 << 53) as f64
}

/// What the daily tide does to a shell: its measure of the rise, m, and of
/// the pull, Pa, the hardest pull in that measure, how deep a crack cuts, m,
/// and its pull at the tip over the ice's toughness.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Daily {
    pub stretch_m: f64,
    pub pull_pa: f64,
    pub peak: f64,
    pub depth_m: f64,
    pub opens: f64,
}

/// The daily tide of `[host kg, kg, radius m, distance m, eccentricity,
/// gravity]`: the flow of base physics that starts when a world's facts are
/// worked out (`sse.base.tide-cracks`). None where it does not start.
pub fn daily(world: [f64; 6], peak: f64, thing: &str) -> Option<Daily> {
    let names = [
        "host_mass",
        "mass",
        "radius",
        "semi_major_axis",
        "eccentricity",
        "gravity",
    ];
    let mut ins: BTreeMap<String, f64> = names.iter().map(|k| k.to_string()).zip(world).collect();
    ins.insert("peak".into(), peak);
    let flow = starts::base(
        "sse-surface.tide-cracks",
        starts::WORLD_RESOLVED,
        starts::ICE_OPENS,
    );
    let ran = flow.run(&ins, &[], thing).ok()?;
    let get = |k: &str| ran.published(k).filter(|x| x.is_finite());
    Some(Daily {
        stretch_m: get("icy.stretch")?,
        pull_pa: get("icy.stress")?,
        peak,
        depth_m: get("icy.crack_depth")?,
        opens: get(starts::ICE_OPENS)?,
    })
}

/// What a world's lines are laid from.
pub struct Shell {
    pub daily: Daily,
    pub thick_m: f64,
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// Once round its orbit, s.
    pub orbit_s: f64,
    /// Grains' speed out of a crack, m/s, and the share of them that stains.
    pub grain_m_s: f64,
    pub ocean_share: f64,
    pub key: u64,
}

const STEP: f64 = 0.012;

impl TideCracks {
    /// The lines of a shell, or None where the tide cannot crack it.
    pub fn new(
        s: &CrackSettings,
        w: &Shell,
        stain_of: impl Fn(f64, f64) -> crate::top_layer::LayerAt,
    ) -> Option<TideCracks> {
        let pull = Pull::take();
        let day = w.daily;
        if day.opens.is_nan() || day.opens < s.opens_at || w.thick_m <= 0.0 || w.orbit_s <= 0.0 {
            return None;
        }
        // The pull, in the tide's measure, at which the ice just opens.
        let opens = held("sse.icy.crack_opens");
        let (mut lo, mut hi) = (0.0, day.peak);
        for _ in 0..30 {
            let x = 0.5 * (lo + hi);
            let y = ask_all::<2>(&opens, &[day.pull_pa, x, w.gravity_m_s2])[1];
            if y < s.opens_at {
                lo = x;
            } else {
                hi = x;
            }
        }
        let begins = hi;
        // Lines enough to lie that far apart.
        let mean = 0.5 * (s.shortest + s.longest);
        let apart = s.shells_apart * w.thick_m / w.radius_m;
        // Spray that flies as far as the lines are apart is snow on all the
        // ground between them (`crate::fresh_ice`), and no line shows.
        let stain = held("sse.icy.crack_stain");
        let reach = ask_all::<2>(&stain, &[w.grain_m_s, w.gravity_m_s2, 0.0, 0.0])[0] / w.radius_m;
        if 2.0 * reach > apart {
            return None;
        }
        let n = (4.0 * m::PI / (apart * mean)).min(s.most as f64) as u64;
        let mut out = TideCracks {
            pieces: vec![],
            stains: vec![],
            changed: 0.0,
            reach: 0.0,
            reach_m: 0.0,
            daily: day,
            key: w.key,
        };
        for i in 0..n {
            let d = |j: u64| draw(w.key, i, j);
            let z = 2.0 * d(0) - 1.0;
            let (r, l) = (m::sqrt(1.0 - z * z), 2.0 * m::PI * d(1));
            let start = [r * m::cos(l), r * m::sin(l), z];
            let speed = s.slowest_m_s * m::pow(s.fastest_m_s / s.slowest_m_s, d(2));
            let length = s.shortest + (s.longest - s.shortest) * d(3);
            let line = walk(
                &pull,
                start,
                2.0 * m::PI * d(4),
                d(5) < 0.5,
                begins,
                s.runs_on,
                length,
                2.0 * m::PI * STEP * w.radius_m / (speed * w.orbit_s),
            );
            if line.len() < 4 {
                continue;
            }
            // Its age, and how far the shell has slipped round since.
            let age = d(6);
            let slip = 2.0 * m::PI * s.slipped * age;
            let (c, q) = (m::cos(slip), m::sin(slip));
            let line: Vec<[f64; 3]> = line
                .iter()
                .map(|p| [c * p[0] - q * p[1], q * p[0] + c * p[1], p[2]])
                .collect();
            let [reach_m, share] =
                ask_all::<2>(&stain, &[w.grain_m_s, w.gravity_m_s2, w.ocean_share, age]);
            out.reach_m = reach_m;
            out.reach = reach_m / w.radius_m;
            let id = out.stains.len() as u32;
            let middle = line[line.len() / 2];
            let at = stain_of(share, middle[1]);
            out.changed += at.shares[2] + at.shares[3];
            out.stains.push(at.rgb);
            out.pieces.extend(line.windows(2).map(|x| {
                let (a, b) = (x[0], x[1]);
                let mid = unit([0, 1, 2].map(|k| a[k] + b[k]));
                let half = m::acos(dot(a, mid).clamp(-1.0, 1.0));
                Piece {
                    a,
                    b,
                    mid,
                    half,
                    line: id,
                }
            }));
        }
        out.changed /= (out.stains.len() as f64).max(1.0);
        (!out.pieces.is_empty()).then_some(out)
    }

    /// The cosine past which a piece leaves the ground as it was, for
    /// samples `spacing_m` apart on a world of `radius_m`.
    // plumbing: how near a place must be for a piece to reach it, geometry.
    pub fn cut(&self, k: usize, spacing_m: f64, radius_m: f64) -> f64 {
        m::cos((self.pieces[k].half + 2.2 * self.wide(spacing_m, radius_m)).min(m::PI))
    }

    fn wide(&self, spacing_m: f64, radius_m: f64) -> f64 {
        self.reach.max(0.7 * spacing_m / radius_m)
    }

    /// The colour of ground `rgb` at `p` with the pieces `near` painted on.
    /// A stain thins away from its crack, and the crack itself is a ridge of
    /// clean ice; both narrower than the samples are averaged over them.
    // plumbing: how far a point is from a line; how wide and what colour the
    // stain is are the blocks'.
    pub fn paint(
        &self,
        p: [f64; 3],
        near: &[u32],
        rgb: [f64; 3],
        spacing_m: f64,
        radius_m: f64,
    ) -> [f64; 3] {
        let w = self.wide(spacing_m, radius_m);
        let (mut best, mut line) = (0.0, 0);
        for &k in near {
            let s = &self.pieces[k as usize];
            let ab = [0, 1, 2].map(|i| s.b[i] - s.a[i]);
            let ap = [0, 1, 2].map(|i| p[i] - s.a[i]);
            let t = (dot(ap, ab) / dot(ab, ab).max(1e-300)).clamp(0.0, 1.0);
            let off = [0, 1, 2].map(|i| ap[i] - t * ab[i]);
            let x = dot(off, off) / (w * w);
            if x > 4.8 {
                continue;
            }
            let mut y = self.reach / w * m::exp(-x);
            if w <= self.reach {
                y *= 1.0 - 0.7 * m::exp(-x / 0.03);
            }
            if y > best {
                (best, line) = (y, s.line as usize);
            }
        }
        if best <= 0.0 {
            return rgb;
        }
        let to = self.stains[line];
        [0, 1, 2].map(|i| rgb[i] + best * (to[i].min(rgb[i]) - rgb[i]))
    }

    pub fn lines(&self) -> usize {
        self.stains.len()
    }

    /// One plain sentence for the world's surface record.
    pub fn say(&self) -> String {
        format!(
            "The ground rises and falls about {:.0} m each orbit; that pulls the ice at up to {:.0} kPa, enough to crack it about {:.0} m deep, and {} great lines show, each stained about {:.0} km either side.",
            3.0 * self.daily.stretch_m,
            self.daily.pull_pa * self.daily.peak / 1000.0,
            self.daily.depth_m,
            self.lines(),
            self.reach_m / 1000.0
        )
    }
}

/// A crack from `start`, a step at a time, square to the hardest pull of the
/// moment. It waits where the pull drops and goes on when it comes back.
// plumbing: steps along directions the pull blocks give.
#[allow(clippy::too_many_arguments)]
fn walk(
    pull: &Pull,
    start: [f64; 3],
    phase: f64,
    back: bool,
    begins: f64,
    runs_on: f64,
    length: f64,
    turn: f64,
) -> Vec<[f64; 3]> {
    const WAIT: f64 = 0.1;
    const RUN: usize = 24;
    let mut p = start;
    let mut t = phase;
    let mut out = vec![p];
    let mut head: Option<[f64; 3]> = None;
    let mut waited = 0.0;
    let mut running = false;
    while (out.len() as f64) * STEP < length {
        let (most, mut way) = pull.at(p, t);
        if most < if running { begins * runs_on } else { begins } {
            running = false;
            t += WAIT;
            waited += WAIT;
            // A whole orbit and it never opened: the crack ends here.
            if waited > 2.0 * m::PI {
                break;
            }
            continue;
        }
        running = true;
        waited = 0.0;
        // It keeps to the way it has come, over its last stretch.
        let on = match head {
            Some(h) => dot(h, way) >= 0.0,
            None => back,
        };
        if !on {
            way = way.map(|x| -x);
        }
        // It stops where it would turn square: that ground is already let go.
        if let Some(h) = head {
            let far = out[RUN.min(out.len() - 1)];
            let first = [0, 1, 2].map(|k| far[k] - out[0][k]);
            let square = if out.len() > RUN { 0.35 } else { 0.1 };
            // A slow crack bends all along and turns at a point; one that ran
            // straight and then meets a pull square to it is at its end.
            let n = out.len();
            let corner = n > 6 && {
                let ran = |k: usize| unit([0, 1, 2].map(|i| out[k][i] - out[k - 1][i]));
                dot(ran(n - 1), ran(n - 6)) > 0.95 && dot(ran(n - 1), way) < 0.5
            };
            if corner || dot(h, way) < square || dot(unit(first), way) < 0.2 {
                break;
            }
        }
        p = unit([0, 1, 2].map(|k| p[k] + STEP * way[k]));
        out.push(p);
        let from = out[out.len().saturating_sub(RUN + 1)];
        head = Some(unit([0, 1, 2].map(|k| p[k] - from[k])));
        t += turn;
    }
    out
}

/// The lines of one world from its survey's inputs.
pub fn of_world(
    s: &crate::SurfaceSettings,
    body: &Body,
    env: &SurfaceEnvelope,
    belt_w_m2: Option<f64>,
    plasma: Option<crate::top_layer::Plasma>,
    seed: &sse_core::draw::Seed,
) -> Option<TideCracks> {
    let cs = s.top_layer.cracks.as_ref()?;
    let o = body.orbit.as_ref().filter(|o| o.e > 0.0 && o.a_au > 0.0)?;
    let shell = shell_of(body, env)?;
    if !env.locked {
        return None;
    }
    let (r, mass) = (body.radius_earth * R_EARTH_M, body.mass_earth * M_EARTH_KG);
    let pull = Pull::take();
    let daily = daily(
        [
            o.host_msun * crate::M_SUN_KG,
            mass,
            r,
            o.a_au * crate::AU_M,
            o.e,
            env.gravity_m_s2,
        ],
        pull.peak(),
        &body.address.to_string(),
    )?;
    let (days, _) = crate::starlight::period_days(o.a_au, o.host_msun, body.mass_earth);
    let grain = ask_all::<2>(
        &held("sse.surface.vent_gas_speed"),
        &[crate::plumes::T_TRIPLE, crate::plumes::M_H2O],
    )[1];
    // The spray that buries a stain while its crack is open, all of it beside
    // the cracks: how long radiation works on each grain.
    let apart = cs.shells_apart * shell;
    let beside = (2.0 * grain * grain / env.gravity_m_s2 / apart).min(1.0);
    let fresh = crate::plumes::plumes(body, env, seed).map_or(0.0, |p| {
        let x = [p.vapour_kg_s, p.grain_speed_m_s, p.escape_speed_m_s, r];
        ask_all::<2>(&held("sse.surface.plume_fallout"), &x)[1]
    });
    let layer = TopLayer::new(&s.top_layer, fresh / beside, belt_w_m2.unwrap_or(0.0))?
        .with_plasma(plasma.map(|p| crate::top_layer::Plasma { locked: true, ..p }));
    let w = Shell {
        daily,
        thick_m: shell,
        radius_m: r,
        gravity_m_s2: env.gravity_m_s2,
        orbit_s: days * sse_core::sheet::DAY,
        grain_m_s: grain,
        ocean_share: s.top_layer.snow_organic_share,
        key: crate::place_hash::fnv1a32(&format!("{}#cracks", body.address)) as u64,
    };
    TideCracks::new(cs, &w, |share, behind| layer.rgb_stained(share, behind))
}

/// How thick a world's ice floats, m; None where no ocean lies under it.
fn shell_of(b: &Body, env: &SurfaceEnvelope) -> Option<f64> {
    let t = env.t_surface_now_k;
    let q = env.timeline.last().map(|s| s.heat_flow_w_m2[1])?;
    let layer = crate::water_layer_m(b);
    (crate::ocean_under_ice(layer, t, q) >= 0.5).then(|| crate::ice_shell_m(t, q))
}

#[cfg(test)]
#[path = "tide_cracks_tests.rs"]
mod tests;
