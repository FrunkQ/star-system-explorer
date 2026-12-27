//! FW1: the water a dam lets go, down the valley below it. Two floods: what
//! goes over the wall's top in a storm, and the lake itself when the wall
//! gives way.
//!
//! The river's own course is cut across at even steps, each cut read on the
//! ground as it stands (dug and built ground included), and the flood stands
//! in each as deep as it must to carry its flow down the valley's fall
//! (block `sse.surface.flood_speed`). A flood held up further down stands
//! higher above. Nothing here steps a wave through time: it is the most each
//! place sees, and about when.

use crate::dam::{apart, Ground};
use sse_physics::Law;

/// A river's course below a dam: a point on the sheet, the river's level
/// there and its fall.
#[derive(Clone, Copy, Debug)]
pub struct Bed {
    pub at: [f64; 2],
    pub floor_m: f64,
    pub fall: f64,
}

/// How much water goes by.
#[derive(Clone, Copy)]
pub enum Water<'a> {
    /// This much a second, all the way.
    Steady(f64),
    /// This much a second at most, and at most this much of the valley's
    /// cross-section filled a distance down it.
    Wave(f64, &'a dyn Fn(f64) -> f64),
}

/// The flood where it crosses one cut.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Section {
    pub at: [f64; 2],
    /// Its two edges, left and right looking down the valley.
    pub left: [f64; 2],
    pub right: [f64; 2],
    pub level_m: f64,
    /// Deepest there, over the valley's floor, m.
    pub deep_m: f64,
    pub flow_m3_s: f64,
    /// Mean speed, m/s.
    pub speed_m_s: f64,
    /// Along the valley from the dam, m.
    pub along_m: f64,
    /// About when its front, or its rise, gets here after it leaves the dam, s.
    pub after_s: f64,
}

/// A valley's cut reaches this far to each side, m, read every so many m.
const REACH_M: f64 = 1500.0;
const STEP_M: f64 = 20.0;
/// The deepest flood looked for, m.
const DEEPEST_M: f64 = 400.0;
/// The least fall a river below a dam has.
const LEAST_FALL: f64 = 1e-4;

/// The ground across the valley at one place.
struct Cut {
    at: [f64; 2],
    side: [f64; 2],
    /// Heights every `STEP_M` out from the river: left, then right.
    out: [Vec<f64>; 2],
    fall: f64,
    along_m: f64,
}

/// What a cut carries with the water at a level.
#[derive(Clone, Copy, Default)]
struct Carried {
    flow_m3_s: f64,
    area_m2: f64,
    edge_m: [f64; 2],
}

/// The laws a flood runs by.
pub struct Laws<'a> {
    pub speed: &'a Law,
    pub gravity: f64,
    /// Share of the sky the standing trees close.
    pub woods: f64,
}

impl Cut {
    fn low(&self) -> f64 {
        self.out[0][0].min(self.out[1][0])
    }

    /// The water at `level`, joined up with the river's.
    // plumbing: adds up strips of the cut; the speed is block `sse.surface.flood_speed`.
    fn carries(&self, level: f64, laws: &Laws) -> Carried {
        let mut c = Carried::default();
        for (side, hs) in self.out.iter().enumerate() {
            for (i, w) in hs.windows(2).enumerate() {
                let (a, b) = (level - w[0], level - w[1]);
                if a <= 0.0 {
                    break;
                }
                // The last strip ends where the ground comes up through it.
                let wide = if b >= 0.0 { 1.0 } else { a / (a - b) } * STEP_M;
                let deep = 0.5 * (a + b.max(0.0));
                let mut out = [0.0; 2];
                if laws
                    .speed
                    .run_into(&[deep, self.fall, laws.gravity, laws.woods], &mut out)
                    .is_err()
                {
                    return c;
                }
                c.flow_m3_s += out[1] * wide;
                c.area_m2 += deep * wide;
                c.edge_m[side] = i as f64 * STEP_M + wide;
                if b < 0.0 {
                    break;
                }
            }
        }
        c
    }

    /// The level at which `enough` first holds.
    // plumbing: halves the range until it is a centimetre.
    fn level(&self, laws: &Laws, enough: &dyn Fn(&Carried) -> bool) -> f64 {
        let low = self.low();
        let (mut a, mut b) = (0.0, DEEPEST_M);
        while b - a > 0.01 {
            let x = 0.5 * (a + b);
            if enough(&self.carries(low + x, laws)) {
                b = x;
            } else {
                a = x;
            }
        }
        low + b
    }
}

/// The ground across a river's course at each of its steps, the first of
/// them at the dam itself (left out).
// plumbing: geometry, reads the ground on a line across the river.
fn cuts(ground: &mut Ground, course: &[Bed]) -> Vec<Cut> {
    let mut along_m = 0.0;
    let mut out = vec![];
    for i in 1..course.len() {
        along_m += apart(course[i - 1].at, course[i].at);
        let (a, b) = (
            course[i.saturating_sub(2)],
            course[(i + 2).min(course.len() - 1)],
        );
        let run = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
        let l = apart(a.at, b.at);
        if l <= 0.0 {
            continue;
        }
        let at = course[i].at;
        let side = [-run[1] / l, run[0] / l];
        let n = (REACH_M / STEP_M) as usize;
        let mut read = |s: f64| -> Vec<f64> {
            (0..=n)
                .map(|k| {
                    let x = s * STEP_M * k as f64;
                    ground([at[0] + x * side[0], at[1] + x * side[1]])
                })
                .collect()
        };
        out.push(Cut {
            at,
            side,
            out: [read(1.0), read(-1.0)],
            fall: ((a.floor_m - b.floor_m) / l).max(LEAST_FALL),
            along_m,
        });
    }
    out
}

/// A flood down a river's course: the most it stands at each step below the
/// dam, and about when.
// plumbing: finds each cut's level, then carries levels back up and times down.
pub fn down(ground: &mut Ground, course: &[Bed], water: Water, laws: &Laws) -> Vec<Section> {
    let cuts = cuts(ground, course);
    let mut levels: Vec<f64> = cuts
        .iter()
        .map(|c| match water {
            Water::Steady(q) => c.level(laws, &|x| x.flow_m3_s >= q),
            Water::Wave(q, fills) => {
                let most = fills(c.along_m);
                c.level(laws, &|x| x.flow_m3_s >= q || x.area_m2 >= most)
            }
        })
        .collect();
    // Water does not run uphill: what is held up below stands level above.
    for i in (1..levels.len()).rev() {
        levels[i - 1] = levels[i - 1].max(levels[i]);
    }
    let (mut after_s, mut was_m) = (0.0, 0.0);
    cuts.iter()
        .zip(&levels)
        .map(|(c, &level_m)| {
            let x = c.carries(level_m, laws);
            let flow_m3_s = match water {
                Water::Steady(q) => q,
                Water::Wave(q, _) => q.min(x.flow_m3_s),
            };
            let speed_m_s = flow_m3_s / x.area_m2.max(1e-9);
            // A rise runs ahead of its water: 5/3 of its speed where the flow
            // goes as the depth to the 5/3.
            after_s += (c.along_m - was_m) / (5.0 / 3.0 * speed_m_s).max(1e-9);
            was_m = c.along_m;
            let edge = |k: usize, s: f64| {
                [
                    c.at[0] + s * x.edge_m[k] * c.side[0],
                    c.at[1] + s * x.edge_m[k] * c.side[1],
                ]
            };
            Section {
                at: c.at,
                left: edge(0, 1.0),
                right: edge(1, -1.0),
                level_m,
                deep_m: level_m - c.low(),
                flow_m3_s,
                speed_m_s,
                along_m: c.along_m,
                after_s,
            }
        })
        .collect()
}

/// The flood at a place beside its course: its level there and when it
/// comes, between the two cuts the place lies between. None where it lies
/// past either end.
// plumbing: geometry, reads along the nearest stretch of the course.
pub fn at(sections: &[Section], p: [f64; 2]) -> Option<(f64, f64)> {
    let mut best: Option<(f64, f64, f64)> = None;
    for w in sections.windows(2) {
        let ab = [w[1].at[0] - w[0].at[0], w[1].at[1] - w[0].at[1]];
        let ap = [p[0] - w[0].at[0], p[1] - w[0].at[1]];
        let l2 = ab[0] * ab[0] + ab[1] * ab[1];
        if l2 <= 0.0 {
            continue;
        }
        let t = ((ap[0] * ab[0] + ap[1] * ab[1]) / l2).clamp(0.0, 1.0);
        let off = apart(p, [w[0].at[0] + t * ab[0], w[0].at[1] + t * ab[1]]);
        if off <= REACH_M && best.is_none_or(|b| off < b.0) {
            let mix = |a: f64, b: f64| a + t * (b - a);
            best = Some((
                off,
                mix(w[0].level_m, w[1].level_m),
                mix(w[0].after_s, w[1].after_s),
            ));
        }
    }
    best.map(|b| (b.1, b.2))
}

/// How much of a wall its lake stands against, seen from the front, m²: the
/// lake at `level_m`, over the ground under the wall's line.
// plumbing: adds up strips along the wall.
pub fn wet_face(ground: &mut Ground, line: &[[f64; 2]], level_m: f64) -> f64 {
    let mut area = 0.0;
    for w in line.windows(2) {
        const N: usize = 48;
        let long = apart(w[0], w[1]) / N as f64;
        for k in 0..N {
            let t = (k as f64 + 0.5) / N as f64;
            let p = [
                w[0][0] + t * (w[1][0] - w[0][0]),
                w[0][1] + t * (w[1][1] - w[0][1]),
            ];
            area += (level_m - ground(p)).max(0.0) * long;
        }
    }
    area
}

#[cfg(test)]
#[path = "flood_tests.rs"]
mod tests;
