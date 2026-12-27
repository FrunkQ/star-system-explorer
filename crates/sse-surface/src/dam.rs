//! DM1: a wall across a valley, and the water that gathers behind it. Any
//! liquid a river carries, and any wall: nothing here knows what the ground is
//! made of or what runs over it.
//!
//! **Where a wall fits.** The river valleys (RV1) say about how long a wall
//! of a given height is at each step of each reach; the likeliest are then
//! read on the world's own ground, turning the wall round the river until it
//! is as short as it can be.
//!
//! **How high the water stands.** The ground upstream of the wall is
//! flooded lowest first from the wall's foot, so the highest ground met on
//! the way out is the lowest gap the water can leave by. The lake stands at
//! that gap or a little under the wall's top, whichever is lower, and is all
//! the ground below that level that joins up behind the wall.

use sse_core::math as m;
use std::collections::{BTreeSet, BinaryHeap, VecDeque};

/// Ground cells one flood reads at most before it starts again on cells
/// twice as wide.
const MOST_CELLS: usize = 40_000;
/// Times it starts again: a lake that still has not closed runs on past what
/// was looked at.
const COARSER: u32 = 3;
/// Headings a wall is tried at, over half a turn.
const HEADINGS: u32 = 18;

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

// plumbing: geometry, a vector made one long.
fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = m::sqrt(dot(a, a)).max(1e-300);
    [a[0] / l, a[1] / l, a[2] / l]
}

/// A flat sheet laid on the world at a place: metres east and north.
#[derive(Clone, Copy, Debug)]
pub struct Sheet {
    middle: [f64; 3],
    east: [f64; 3],
    north: [f64; 3],
    radius_m: f64,
}

impl Sheet {
    // plumbing: geometry, the east and north of a place.
    pub fn new(middle: [f64; 3], radius_m: f64) -> Self {
        let flat = m::sqrt(middle[0] * middle[0] + middle[1] * middle[1]);
        let east = if flat < 1e-12 {
            [0.0, 1.0, 0.0]
        } else {
            [-middle[1] / flat, middle[0] / flat, 0.0]
        };
        let north = [
            middle[1] * east[2] - middle[2] * east[1],
            middle[2] * east[0] - middle[0] * east[2],
            middle[0] * east[1] - middle[1] * east[0],
        ];
        Sheet {
            middle,
            east,
            north,
            radius_m,
        }
    }

    // plumbing: geometry, a point of the sheet as a direction.
    pub fn dir(&self, p: [f64; 2]) -> [f64; 3] {
        let (x, y) = (p[0] / self.radius_m, p[1] / self.radius_m);
        let mut d = self.middle;
        for (k, v) in d.iter_mut().enumerate() {
            *v += x * self.east[k] + y * self.north[k];
        }
        unit(d)
    }

    // plumbing: geometry, a direction as a point of the sheet.
    pub fn at(&self, d: [f64; 3]) -> [f64; 2] {
        let up = dot(d, self.middle).max(1e-9);
        [
            self.radius_m * dot(d, self.east) / up,
            self.radius_m * dot(d, self.north) / up,
        ]
    }
}

/// The ground a wall stands on: its height at a point of the sheet, m.
pub type Ground<'a> = dyn FnMut([f64; 2]) -> f64 + 'a;

/// A wall's place across a valley: its two ends, on the sheet.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Across {
    pub ends: [[f64; 2]; 2],
    pub length_m: f64,
}

/// The shortest straight wall through `foot` whose ends both stand on ground
/// at `crest_m`, no longer than `most_m`; none where the ground does not
/// rise that far.
// plumbing: geometry, walks the ground out both ways at each heading.
pub fn shortest(ground: &mut Ground, foot: [f64; 2], crest_m: f64, most_m: f64) -> Option<Across> {
    let step = (most_m / 80.0).max(5.0);
    let mut best: Option<Across> = None;
    for k in 0..HEADINGS {
        let th = m::PI * k as f64 / HEADINGS as f64;
        let (c, s) = (m::cos(th), m::sin(th));
        let limit = best.map_or(most_m, |b| b.length_m);
        let mut out = |side: f64, limit: f64| {
            let mut x = 0.0;
            let mut was = ground(foot);
            while x < limit {
                x += step;
                let h = ground([foot[0] + side * x * c, foot[1] + side * x * s]);
                if h >= crest_m {
                    // Between the last two reads, by how far each is off.
                    let back = (h - crest_m) / (h - was).max(1e-9);
                    return Some(x - step * back.clamp(0.0, 1.0));
                }
                was = h;
            }
            None
        };
        let Some(a) = out(-1.0, limit) else { continue };
        let Some(b) = out(1.0, limit - a) else {
            continue;
        };
        if a + b < limit {
            best = Some(Across {
                ends: [
                    [foot[0] - a * c, foot[1] - a * s],
                    [foot[0] + b * c, foot[1] + b * s],
                ],
                length_m: a + b,
            });
        }
    }
    best
}

/// The water behind a wall.
#[derive(Clone, PartialEq, Debug)]
pub struct Lake {
    /// Its surface, m on the world's datum.
    pub level_m: f64,
    /// The lowest ground under the wall, m.
    pub foot_m: f64,
    /// It stands at a gap in the ground, below the wall's top.
    pub spills: bool,
    /// The ground looked at ran out before the lake closed: it is bigger.
    pub runs_on: bool,
    pub area_m2: f64,
    pub volume_m3: f64,
    /// Deepest water, and how far from the wall the water reaches, m.
    pub deepest_m: f64,
    pub reaches_m: f64,
    /// The cells it covers, `cell_m` wide on the sheet: row (north), first
    /// and last column (east), by row then column.
    pub cell_m: f64,
    pub rows: Vec<[i32; 3]>,
}

// plumbing: geometry, how far a point is from a line of points.
fn off(line: &[[f64; 2]], p: [f64; 2]) -> f64 {
    let mut best = f64::INFINITY;
    for w in line.windows(2) {
        let [a, b] = [w[0], w[1]];
        let ab = [b[0] - a[0], b[1] - a[1]];
        let ap = [p[0] - a[0], p[1] - a[1]];
        let l2 = ab[0] * ab[0] + ab[1] * ab[1];
        let t = if l2 > 0.0 {
            ((ap[0] * ab[0] + ap[1] * ab[1]) / l2).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let e = [ap[0] - t * ab[0], ap[1] - t * ab[1]];
        best = best.min(e[0] * e[0] + e[1] * e[1]);
    }
    m::sqrt(best)
}

/// How far apart two points of the sheet are, m.
// plumbing: geometry.
pub fn apart(a: [f64; 2], b: [f64; 2]) -> f64 {
    let d = [b[0] - a[0], b[1] - a[1]];
    m::sqrt(d[0] * d[0] + d[1] * d[1])
}

/// The lowest ground under a line, and where.
// plumbing: geometry, walks the line.
pub fn foot(ground: &mut Ground, line: &[[f64; 2]]) -> ([f64; 2], f64) {
    let (mut at, mut low) = ([0.0; 2], f64::INFINITY);
    for w in line.windows(2) {
        for k in 0..=24 {
            let t = k as f64 / 24.0;
            let p = [
                w[0][0] + t * (w[1][0] - w[0][0]),
                w[0][1] + t * (w[1][1] - w[0][1]),
            ];
            let h = ground(p);
            if h < low {
                (at, low) = (p, h);
            }
        }
    }
    (at, low)
}

type Cell = (i32, i32);

/// A cell waiting its turn, lowest ground first; ties by place.
#[derive(PartialEq)]
struct Wait(f64, Cell);
impl Eq for Wait {}
impl Ord for Wait {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        o.0.total_cmp(&self.0).then(o.1.cmp(&self.1))
    }
}
impl PartialOrd for Wait {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}

fn beside(c: Cell) -> [Cell; 4] {
    [
        (c.0 - 1, c.1),
        (c.0 + 1, c.1),
        (c.0, c.1 - 1),
        (c.0, c.1 + 1),
    ]
}

/// A wall as the flood sees it: its line, the lowest ground under it, and the
/// way along it and out from it.
struct Wall<'a> {
    line: &'a [[f64; 2]],
    along: [f64; 2],
    length_m: f64,
    foot: [f64; 2],
    foot_m: f64,
}

impl<'a> Wall<'a> {
    fn new(ground: &mut Ground, line: &'a [[f64; 2]]) -> Option<Self> {
        let (a, b) = (*line.first()?, *line.last()?);
        let run = [b[0] - a[0], b[1] - a[1]];
        let length_m = apart(a, b);
        if length_m <= 0.0 {
            return None;
        }
        let (foot, foot_m) = foot(ground, line);
        Some(Wall {
            line,
            along: [run[0] / length_m, run[1] / length_m],
            length_m,
            foot,
            foot_m,
        })
    }

    /// The lowest ground on a line beside the wall, `away` m to one side.
    // plumbing: geometry, walks a line beside the wall.
    fn lowest(&self, ground: &mut Ground, away: f64) -> (f64, [f64; 2]) {
        let [c, s] = self.along;
        let mut low = (f64::INFINITY, self.foot);
        for k in -16..=16 {
            let x = 0.5 * self.length_m * k as f64 / 16.0;
            let p = [
                self.foot[0] - away * s + x * c,
                self.foot[1] + away * c + x * s,
            ];
            let h = ground(p);
            if h < low.0 {
                low = (h, p);
            }
        }
        low
    }

    /// The lowest ground just clear of the wall to one side.
    // plumbing: geometry, steps out until it is off the wall's own cells.
    fn beside(&self, ground: &mut Ground, side: f64, cell_m: f64) -> [f64; 2] {
        let mut away = 2.0 * cell_m;
        loop {
            let (_, p) = self.lowest(ground, side * away);
            if off(self.line, p) > 1.5 * cell_m || away > 2.0 * self.length_m {
                return p;
            }
            away += cell_m;
        }
    }
}

/// The lake a wall along `line` holds, its top at `crest_m`, the water kept
/// `freeboard_m` under that. None where it holds nothing back.
// plumbing: floods the ground lowest first; every number is a count of cells and their heights.
pub fn lake(
    ground: &mut Ground,
    line: &[[f64; 2]],
    crest_m: f64,
    freeboard_m: f64,
) -> Option<Lake> {
    let wall = Wall::new(ground, line)?;
    let top = crest_m - freeboard_m;
    if wall.foot_m >= top {
        return None;
    }
    // Upstream is the side whose lowest ground, a wall's length off, is higher.
    let far = wall.length_m;
    let up = if wall.lowest(ground, far).0 >= wall.lowest(ground, -far).0 {
        1.0
    } else {
        -1.0
    };
    let mut cell_m = (wall.length_m / 10.0).max(10.0);
    for _ in 0..COARSER {
        if let Some(l) = flood(ground, &wall, up, crest_m, top, cell_m)? {
            return Some(l);
        }
        cell_m *= 2.0;
    }
    flood(ground, &wall, up, crest_m, top, cell_m)?.or_else(|| {
        // It runs on past the most that is looked at: what is seen of it.
        let mut l = fill(ground, &wall, up, top, cell_m)?;
        l.runs_on = true;
        Some(l)
    })
}

fn cell_of(p: [f64; 2], cell_m: f64) -> Cell {
    (
        m::floor(p[1] / cell_m + 0.5) as i32,
        m::floor(p[0] / cell_m + 0.5) as i32,
    )
}

fn middle_of(c: Cell, cell_m: f64) -> [f64; 2] {
    [c.1 as f64 * cell_m, c.0 as f64 * cell_m]
}

/// One flood on cells this wide: the lake (None within: it did not close in
/// the cells one flood may read; None: it holds nothing).
// plumbing: finds the lowest way out over the cells, lowest ground first.
fn flood(
    ground: &mut Ground,
    wall: &Wall,
    up: f64,
    crest_m: f64,
    top: f64,
    cell_m: f64,
) -> Option<Option<Lake>> {
    let from = cell_of(wall.beside(ground, up, cell_m), cell_m);
    let toe = cell_of(wall.beside(ground, -up, cell_m), cell_m);
    let h = ground(middle_of(from, cell_m));
    let mut seen: BTreeSet<Cell> = [from].into();
    let mut wait = BinaryHeap::from([Wait(h, from)]);
    let mut level = f64::NEG_INFINITY;
    let mut spills = false;
    // Well below the wall's foot is another valley, not this lake's bed.
    let gone = wall.foot_m - 0.5 * (crest_m - wall.foot_m);
    while let Some(Wait(h, c)) = wait.pop() {
        if h >= top {
            break;
        }
        level = level.max(h);
        if h < gone || ((c.0 - toe.0).abs() <= 1 && (c.1 - toe.1).abs() <= 1) {
            spills = true;
            break;
        }
        if seen.len() > MOST_CELLS {
            return Some(None);
        }
        for n in beside(c) {
            let p = middle_of(n, cell_m);
            if seen.insert(n) && off(wall.line, p) > 0.75 * cell_m {
                wait.push(Wait(ground(p), n));
            }
        }
    }
    let level = if spills { level } else { top };
    let mut l = fill(ground, wall, up, level, cell_m)?;
    l.spills = spills;
    Some(Some(l))
}

/// The ground below `level` that joins up behind the wall.
// plumbing: counts the cells under the level and their water.
fn fill(ground: &mut Ground, wall: &Wall, up: f64, level: f64, cell_m: f64) -> Option<Lake> {
    let from = cell_of(wall.beside(ground, up, cell_m), cell_m);
    let mut seen: BTreeSet<Cell> = [from].into();
    let mut todo = VecDeque::from([from]);
    let mut wet: BTreeSet<Cell> = BTreeSet::new();
    let (mut volume, mut deepest, mut reaches) = (0.0f64, 0.0f64, 0.0f64);
    while let Some(c) = todo.pop_front() {
        let p = middle_of(c, cell_m);
        let deep = level - ground(p);
        if deep <= 0.0 {
            continue;
        }
        wet.insert(c);
        volume += deep * cell_m * cell_m;
        deepest = deepest.max(deep);
        reaches = reaches.max(off(wall.line, p));
        if seen.len() > MOST_CELLS {
            break;
        }
        for n in beside(c) {
            if seen.insert(n) && off(wall.line, middle_of(n, cell_m)) > 0.75 * cell_m {
                todo.push_back(n);
            }
        }
    }
    if wet.is_empty() {
        return None;
    }
    let mut rows: Vec<[i32; 3]> = vec![];
    for (j, i) in &wet {
        match rows.last_mut() {
            Some(r) if r[0] == *j && r[2] + 1 == *i => r[2] = *i,
            _ => rows.push([*j, *i, *i]),
        }
    }
    Some(Lake {
        level_m: level,
        foot_m: wall.foot_m,
        spills: false,
        runs_on: false,
        area_m2: wet.len() as f64 * cell_m * cell_m,
        volume_m3: volume,
        deepest_m: deepest,
        reaches_m: reaches,
        cell_m,
        rows,
    })
}

#[cfg(test)]
#[path = "dam_tests.rs"]
mod tests;
