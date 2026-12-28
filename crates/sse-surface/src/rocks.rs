//! One rock of the ground, by its key (level `rock`, plug-in
//! `ground.rocks.golombek`): the kernel's copy of the draw the renderer
//! scatters rocks with (`packages/renderer/src/ground-rocks.ts`), so a rock
//! someone names, lands beside or edits can be kept as a thing.
//!
//! The renderer draws millions and asks nobody; the kernel answers for one.
//! Both read the same place law (`ground::Character`: Golombek and Rapp 1997)
//! and fold the same whole numbers, and `rocks_tests` holds the two to the
//! same vectors.

use crate::atlas::{direction, Tile, TileKey, COVERS};
use crate::ground::{GroundTile, NONE16};
use crate::place_hash::{fold, mix, unit};
use sse_core::math as m;

/// Rocks narrower than this are the material's own grain, m.
pub const ROCK_MIN_M: f64 = 0.05;
/// A class holds rocks from a sixth to a third of its cell across.
const CELL_LO: f64 = 1.0 / 6.0;
const CELL_HI: f64 = 1.0 / 3.0;
/// "ROCK".
const SALT: u32 = 0x524f_434b;
/// "EDGE", the salt of the sample a cell reads.
const EDGE_SALT: u32 = 0x4544_4745;
/// Finest class below the tiles' own samples.
const MAX_CLASS: u32 = 24;

/// Whole-number pairs whose directions a rock's long axis takes.
const DIRS: [(f64, f64); 16] = [
    (1.0, 0.0),
    (4.0, 1.0),
    (2.0, 1.0),
    (4.0, 3.0),
    (1.0, 1.0),
    (3.0, 4.0),
    (1.0, 2.0),
    (1.0, 4.0),
    (0.0, 1.0),
    (-1.0, 4.0),
    (-1.0, 2.0),
    (-3.0, 4.0),
    (-1.0, 1.0),
    (-4.0, 3.0),
    (-2.0, 1.0),
    (-4.0, 1.0),
];

/// What the draw reads of the ground under a cell, in the steps the packed
/// channels carry (the renderer reads those).
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct RockGround {
    pub share: f64,
    pub max_m: f64,
    /// 0 angular (fresh, steep) to 1 round (old, carried).
    pub roundness: f64,
}

impl RockGround {
    /// Sample `k` of a floor tile and its ground character; none under a
    /// liquid or where no rock lies.
    pub fn of(t: &Tile, g: &GroundTile, k: usize) -> Option<Self> {
        let cover = COVERS.get(t.cover[k] as usize).copied().unwrap_or("none");
        // Ice below the datum is a frozen sea; above it, ground.
        if cover != "none" && !(cover == "ice" && t.elevation_dm[k] >= 0) {
            return None;
        }
        let (share, max) = (g.rock_share_pm[k], g.rock_max_cm[k]);
        if share == NONE16 || max == NONE16 {
            return None;
        }
        let round = (t.age_doublings(k) as f64 / 12.0).min(1.0)
            * (1.0 - (t.slope_ddeg[k] as f64 / 10.0 / 35.0).min(1.0)).max(0.0);
        Some(RockGround {
            share: share as f64 / 1000.0,
            max_m: max as f64 / 100.0,
            roundness: m::floor(255.0 * round + 0.5) / 255.0,
        })
    }
}

/// One rock.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Rock {
    /// The diameter of a disc of its footprint, m.
    pub d_m: f64,
    /// Long and short axes, m.
    pub a_m: f64,
    pub b_m: f64,
    /// How far it stands above the ground, m.
    pub h_m: f64,
    /// Its long axis against the cube face's own first direction.
    pub cos: f64,
    pub sin: f64,
    /// Profile power: 2 round, 4 slab, 6 blocky.
    pub power: u8,
    /// Which shared shape draws it.
    pub shape: u8,
    /// Where it stands from its cell's middle, in cells.
    pub off: [f64; 2],
}

/// The keyed rock of one cell, if it holds one: `seed` is the world's place
/// seed, `class` halvings of a floor sample, `cell_m` the cell's width.
// plumbing: the renderer's keyed scatter bit for bit (packages/renderer/src/ground-rocks.ts); how many and how big is
// `ground.rs`'s rock share.
pub fn rock_of_cell(
    seed: u32,
    face: u32,
    class: u32,
    i: i64,
    j: i64,
    cell_m: f64,
    g: &RockGround,
) -> Option<Rock> {
    if g.share.is_nan() || g.share <= 0.0 || g.max_m.is_nan() || g.max_m <= 0.0 {
        return None;
    }
    let lo = ROCK_MIN_M.max(cell_m * CELL_LO);
    let hi = g.max_m.min(cell_m * CELL_HI);
    if hi <= lo {
        return None;
    }
    let fall = crate::ground::rock_fall(g.share);
    let above = |d: f64| g.share * m::exp(-fall * d);
    let area = above(lo) - above(hi);
    let mean_d2 = (lo * lo + lo * hi + hi * hi) / 3.0;
    let expected = area / (m::PI / 4.0 * mean_d2) * cell_m * cell_m;
    let h = fold(seed, &[SALT, face, class, i as u32, j as u32]);
    if unit(h) >= expected {
        return None;
    }
    let (h1, h2, h3) = (mix(h ^ 1), mix(h ^ 2), mix(h ^ 3));
    let d = lo + (hi - lo) * unit(h1);
    let r = g.roundness.clamp(0.0, 1.0);
    let u = (h1 & 0xff) as f64 / 256.0;
    let group = if u < (1.0 - r) * 0.6 {
        0u8
    } else if u < (1.0 - r) * 0.6 + 0.25 {
        1
    } else {
        2
    };
    let flat = ((h3 & 0xff) as f64 + 0.5) / 256.0;
    let e = m::sqrt(if group == 1 {
        0.55 + 0.3 * flat
    } else {
        0.7 + 0.3 * flat
    });
    let stand = [0.4, 0.22, 0.32][group as usize];
    let (x, y) = DIRS[((h2 >> 4) & 0xf) as usize];
    let l = m::sqrt(x * x + y * y);
    Some(Rock {
        d_m: d,
        a_m: d / e,
        b_m: d * e,
        h_m: d * (stand + 0.15 * (((h3 >> 8) & 0xff) as f64 / 256.0)),
        cos: x / l,
        sin: y / l,
        power: [6, 4, 2][group as usize],
        shape: group * 4 + (h2 & 3) as u8,
        off: [unit(h2) - 0.5, unit(h3) - 0.5],
    })
}

/// A rock's cell on its face: `rock@<face>.<level>.<i>.<j>`, the level of a
/// grid of `2^level` cells a side (a class finer than the floor samples is a
/// level finer), so its address is shaped like a landform's.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct RockCell {
    pub face: u32,
    pub class: u32,
    pub i: i64,
    pub j: i64,
    /// The floor tile and the sample of it the cell reads.
    pub tile: TileKey,
    pub sample: usize,
    /// Cells a side.
    n: i64,
}

impl RockCell {
    /// The cell a key names on a world whose floor tiles are at `floor_level`
    /// with `samples` a side; none where there is no such cell.
    pub fn of(key: [u32; 4], floor_level: u8, samples: u32) -> Option<Self> {
        let [face, level, i, j] = key;
        let base = floor_level as u32 + samples.ilog2();
        let class = level
            .checked_sub(base)
            .filter(|c| *c <= MAX_CLASS && samples.is_power_of_two())?;
        let n = 1i64.checked_shl(level).filter(|_| level < 53)?;
        let (i, j) = (i as i64, j as i64);
        if face >= 6 || i >= n || j >= n {
            return None;
        }
        // The sample near the cell's middle (a cell of class c is counted from
        // the samples' own middles), each cell looking up to half a sample
        // aside: over many cells the ground turns evenly from one sample to
        // the next, so a field of rocks thins out instead of ending on a line.
        let half = (1i64 << class) / 2;
        let last = (1i64 << base) - 1;
        let h = fold(EDGE_SALT, &[face, class, i as u32, j as u32]);
        let aside = |h: u32| (h as i64 & ((1i64 << class) - 1)) - half;
        let (di, dj) = (aside(h), aside(mix(h ^ 1)));
        let (si, sj) = (
            ((i + half + di) >> class).clamp(0, last),
            ((j + half + dj) >> class).clamp(0, last),
        );
        let s = samples as i64;
        let tile = TileKey::new(face as u8, floor_level, (si / s) as u32, (sj / s) as u32)?;
        Some(RockCell {
            face,
            class,
            i,
            j,
            tile,
            sample: ((sj % s) * s + si % s) as usize,
            n,
        })
    }

    /// The direction a rock of this cell stands in.
    pub fn dir(&self, r: &Rock) -> [f64; 3] {
        // Cells are counted from the middles of the floor samples.
        let half = 0.5 * (1i64 << self.class) as f64;
        let at = |x: i64, off: f64| 2.0 * (x as f64 + off + half) / self.n as f64 - 1.0;
        direction(self.face as u8, at(self.i, r.off[0]), at(self.j, r.off[1]))
    }
}
