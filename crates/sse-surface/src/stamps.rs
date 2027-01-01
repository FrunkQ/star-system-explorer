//! GU3b: the landform table's features too big for the GPU to draw, stamped
//! into the kernel's heights as facts (ground design 4.0).
//!
//! One table serves every size. Below the smallest feature the fact floor's
//! tiles carry, a row's features are drawn (GU3, `landforms::place`); from
//! there up they are one more term of the height function, beside craters
//! and the regime's landforms.
//!
//! Classes double from that size: class `j` holds sizes `[B 2^j, B 2^(j+1))`,
//! `B` the floor tiles' smallest feature. A level carries class `j` when its
//! own smallest feature is at most `B 2^j` (the same Nyquist rule craters
//! follow), so class `j` enters `j` levels above the floor and every finer
//! level holds it too.
//!
//! Each class has a grid of cells on the cube faces (a cell is
//! `cell_sizes` times the class's largest size across) and each cell at most
//! one candidate, at a keyed place, chosen and kept by the same whole-number
//! draw as below the floor ([`landforms::decide`]). A candidate reads the land
//! as the level just too coarse to carry its class holds it: every larger
//! class already stamped, so rows read what larger features made (a scree
//! row under a mesa's cliff) and the result never depends on which tile, at
//! which level, asked. So any tile builds alone, with the same hash.
//!
//! Reads are cheap: a candidate's land is one point of a coarser level (five
//! height samples for the slope, the ground under it, the climate band) on
//! the broad land (the listed craters, shields, plains and the regime's
//! landforms, not the keyed small craters), gathered once per region of a
//! level and kept with the decided cells across tile builds.

use super::{direction, face_of, near_blocks, Atlas, TileFeatures, TileKey, TileLandforms};
use crate::cover::TileLayer;
use crate::ground::{GroundSettings, GroundWorld, Sample};
use crate::landforms::{decide, most_expected, profile, row_reaches, Here, LandformTable};
use crate::place_hash::{fold, unit};
use crate::SurfaceSettings;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::sphere::{angle, dot, east_north_rad, lat_lon_rad, latitude, offset, slope_deg};
use std::collections::BTreeMap;
use std::sync::Arc;

/// The place-hash tag of the kernel's classes ("GU3b"), apart from GU3's.
const TAG: u32 = 0x4755_3362;

/// Everything a stamp read needs beyond the atlas.
#[derive(Clone, Debug)]
pub struct StampKit {
    pub surf: SurfaceSettings,
    pub gs: Arc<GroundSettings>,
    pub table: Arc<LandformTable>,
    pub gravity: f64,
}

/// One landform stamped into the heights.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stamp {
    pub row: String,
    pub shape: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    /// Across (or along, for linear shapes), m.
    pub size_m: f64,
    /// Top above (negative: bottom below) the land round it, m.
    pub height_m: f64,
    /// Radians from east.
    pub facing_rad: f64,
    pub softness: f64,
    pub class: u32,
    /// Face, cell level, i, j.
    pub cell: [u32; 4],
    /// The land's own bumps at its size, m (`landforms::relief_at`).
    pub relief_m: f64,
    #[serde(skip)]
    pub dir: [f64; 3],
    #[serde(skip)]
    east: [f64; 3],
    #[serde(skip)]
    north: [f64; 3],
    /// A dot product with `dir` below this is beyond its footprint.
    #[serde(skip)]
    pub reach_cos: f64,
}

#[cfg(test)]
thread_local! {
    /// Tests turn the early test off to show it changes no answer.
    static EARLY: std::cell::Cell<bool> = const { std::cell::Cell::new(true) };
}

#[cfg(test)]
fn early_test() -> bool {
    EARLY.with(|e| e.get())
}

#[cfg(not(test))]
fn early_test() -> bool {
    true
}

/// The share of its size a feature's footprint reaches from its centre (a
/// linear shape's corner is √2 half-sizes out).
const REACH: f64 = 0.75;

impl Stamp {
    /// Its height at `d` on a world of radius `r` m.
    // plumbing: turns a place into the stamp's own frame and reads its shape
    pub fn height_at(&self, d: [f64; 3], r: f64) -> f64 {
        if dot(d, self.dir) < self.reach_cos {
            return 0.0;
        }
        let (x, y) = (r * dot(d, self.east), r * dot(d, self.north));
        let half = 0.5 * self.size_m;
        let (c, s) = (m::cos(self.facing_rad), m::sin(self.facing_rad));
        let along = (x * c + y * s) / half;
        let across = (-x * s + y * c) / half;
        self.height_m * profile(&self.shape, along, across)
    }
}

/// East and north at a direction.
fn frame(d: [f64; 3]) -> ([f64; 3], [f64; 3]) {
    let (lat, lon) = lat_lon_rad(d);
    east_north_rad(lat, lon)
}

/// What a level holds round one tile (no stamps), gathered once.
struct Ctx {
    feats: TileFeatures,
    lands: TileLandforms,
    tl: Option<TileLayer>,
    oct: u32,
}

/// Contexts and decided cells, kept across tile builds: both are pure
/// functions of the atlas, so keeping them changes no answer, and
/// neighbouring tiles read the same coarse land and the same big cells.
#[derive(Default)]
pub struct StampCache {
    ctxs: BTreeMap<(TileKey, u8), Arc<Ctx>>,
    cells: BTreeMap<(u32, u8, u32, u32), Option<Stamp>>,
}

impl std::fmt::Debug for StampCache {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "StampCache({} contexts, {} cells)",
            self.ctxs.len(),
            self.cells.len()
        )
    }
}

/// Most contexts and cells kept before the cache starts again.
const CACHE_CTXS: usize = 256;
const CACHE_CELLS: usize = 200_000;

/// The land at one place as a level holds it, before any stamp.
struct Point {
    sample: Sample,
    /// Height gradient east and north.
    grad: (f64, f64),
}

/// One tile build's stamp work.
pub(crate) struct Run<'a> {
    atlas: &'a Atlas,
    kit: &'a StampKit,
    world: GroundWorld<'a>,
    seed: u32,
    floor: u8,
    base_m: f64,
    classes: u32,
    cache: std::sync::MutexGuard<'a, StampCache>,
    /// Per class, the most each row can expect in one cell before boosts
    /// ([`most_expected`]), worked out when the class is first visited.
    most: Vec<Option<Vec<f64>>>,
    /// Per class, whether any row that switches others on can be kept in
    /// it (only those classes' stamps can boost a smaller one).
    switches: Vec<Option<bool>>,
    /// [`sse_kept::partials`] when it began.
    partials: u64,
}

/// Land read while finer ground was still to come is not kept for the next build.
impl Drop for Run<'_> {
    fn drop(&mut self) {
        if sse_kept::partials() != self.partials {
            *self.cache = StampCache::default();
        }
    }
}

impl<'a> Run<'a> {
    /// None where the world has no ground or the atlas no stamp kit.
    pub(crate) fn new(atlas: &'a Atlas) -> Option<Self> {
        let kit = atlas.stamp_kit.as_deref()?;
        let world = GroundWorld::new(atlas, &kit.surf, kit.gravity, &kit.gs)?;
        let floor = world.floor_level;
        let base_m = crate::landforms::carried_min_m(atlas, floor);
        let top = kit
            .table
            .rows
            .iter()
            .filter(|r| r.shape != crate::landforms::PASSAGE)
            .map(|r| r.size_m[1])
            .fold(0.0, f64::max);
        let mut classes = 0u32;
        while classes < 24 && base_m * ((1u64 << classes) as f64) < top {
            classes += 1;
        }
        let cache = atlas.stamp_cache.lock().unwrap_or_else(|e| e.into_inner());
        Some(Run {
            atlas,
            kit,
            world,
            seed: atlas.place_seed(),
            floor,
            base_m,
            classes,
            cache,
            most: vec![None; classes as usize],
            switches: vec![None; classes as usize],
            partials: sse_kept::partials(),
        })
    }

    /// The first class a level carries.
    fn first_class(&self, level: u8) -> u32 {
        self.floor.saturating_sub(level) as u32
    }

    /// A class's sizes, m.
    fn sizes(&self, j: u32) -> (f64, f64) {
        let lo = self.base_m * (1u64 << j) as f64;
        (lo, 2.0 * lo)
    }

    /// The cells of class `j` whose candidate can reach within `ang` radians of `centre`.
    fn cells_near(&self, j: u32, centre: [f64; 3], ang: f64) -> Vec<(u8, u32, u32)> {
        let r = self.atlas.radius_m;
        let (_, hi) = self.sizes(j);
        let (cl, edge_m) = self.cell_level(hi);
        let (e, nn) = frame(centre);
        let ext = ang * r + REACH * hi + edge_m;
        let step = 0.5 * edge_m;
        let steps = m::ceil(ext / step) as i64;
        let mut cells = std::collections::BTreeSet::new();
        let cn = (1u64 << cl) as f64;
        for b in -steps..=steps {
            for a in -steps..=steps {
                let q = offset(centre, e, nn, a as f64 * step / r, b as f64 * step / r);
                let (f, u, v) = face_of(q);
                let ci = (((u + 1.0) * 0.5 * cn).max(0.0) as u64).min((1u64 << cl) - 1) as u32;
                let cj = (((v + 1.0) * 0.5 * cn).max(0.0) as u64).min((1u64 << cl) - 1) as u32;
                cells.insert((f, ci, cj));
            }
        }
        cells.into_iter().collect()
    }

    /// Every stamp whose footprint can touch a tile.
    pub(crate) fn stamps_for(&mut self, key: TileKey) -> Vec<Stamp> {
        let mut out = vec![];
        let r = self.atlas.radius_m;
        let side = self.atlas.spacing_m(key.level) * self.atlas.settings.tile_samples as f64 / r;
        let n = (1u64 << key.level) as f64;
        let centre = direction(
            key.face,
            -1.0 + 2.0 * (key.x as f64 + 0.5) / n,
            -1.0 + 2.0 * (key.y as f64 + 0.5) / n,
        );
        // The tile's half-diagonal, with room for the face warp.
        let half = 0.8 * side;
        for j in (self.first_class(key.level)..self.classes).rev() {
            for (f, i, jj) in self.cells_near(j, centre, half) {
                if let Some(st) = self.cell(j, f, i, jj) {
                    if angle(st.dir, centre) <= half + REACH * st.size_m / r {
                        out.push(st);
                    }
                }
            }
        }
        out
    }

    /// Every stamp of every class whose centre lies within `ang` (radians)
    /// of `centre`: a scan of a patch (a region survey for features).
    /// Only classes that can hold a feature of `min_size_m` or more are
    /// visited (the small classes hold most of the cells).
    pub(crate) fn stamps_in(&mut self, centre: [f64; 3], ang: f64, min_size_m: f64) -> Vec<Stamp> {
        let mut out = vec![];
        for j in (0..self.classes).rev() {
            if self.sizes(j).1 < min_size_m {
                continue;
            }
            for (f, i, jj) in self.cells_near(j, centre, ang) {
                if let Some(st) = self.cell(j, f, i, jj) {
                    if angle(st.dir, centre) <= ang && st.size_m >= min_size_m {
                        out.push(st);
                    }
                }
            }
        }
        out
    }

    /// The work of a scan: candidate cells within `ang` of a place, and on
    /// the whole world, over the classes `stamps_in` visits for
    /// `min_size_m`. Whole numbers, so a device turns them into its own
    /// time estimate (a chart of the world is many region scans).
    // plumbing: counts cells, to judge how much work a look would be
    pub(crate) fn scan_work(&self, ang: f64, min_size_m: f64) -> (u64, u64) {
        let r = self.atlas.radius_m;
        let (mut region, mut world) = (0u64, 0u64);
        for j in 0..self.classes {
            let (_, hi) = self.sizes(j);
            if hi < min_size_m {
                continue;
            }
            let (cl, edge_m) = self.cell_level(hi);
            world = world.saturating_add(6u64.saturating_mul(1u64 << (2 * cl.min(30))));
            let cap = 2.0 * m::PI * r * r * (1.0 - m::cos(ang.min(m::PI)));
            region = region.saturating_add(m::ceil(cap / (edge_m * edge_m)) as u64);
        }
        (region, world)
    }

    /// The stamp of one cell (face, cell level, i, j), if it holds one: the
    /// feature a key names, with nothing round it looked for. Classes double,
    /// so a cell level belongs to one class.
    pub(crate) fn at_cell(&mut self, cell: [u32; 4]) -> Option<Stamp> {
        let [f, level, i, jj] = cell;
        let j = (0..self.classes).find(|j| self.cell_level(self.sizes(*j).1).0 == level)?;
        (f < 6 && u64::from(i.max(jj)) < 1u64 << level)
            .then(|| self.cell(j, f as u8, i, jj))
            .flatten()
    }

    /// The cell level of a class whose largest size is `hi`, and a cell's edge, m.
    // plumbing: which cube-face level a cell size falls in
    fn cell_level(&self, hi: f64) -> (u32, f64) {
        let edge0 = m::PI / 2.0 * self.atlas.radius_m;
        let cell_m = self.kit.table.classes.cell_sizes * hi;
        let cl = m::ceil(m::log2((edge0 / cell_m).max(1.0))).clamp(0.0, 30.0) as u32;
        (cl, edge0 / (1u64 << cl) as f64)
    }

    /// One cell's candidate, decided once and kept.
    fn cell(&mut self, j: u32, f: u8, i: u32, jj: u32) -> Option<Stamp> {
        if let Some(s) = self.cache.cells.get(&(j, f, i, jj)) {
            return s.clone();
        }
        let s = self.candidate(j, f, i, jj);
        if self.cache.cells.len() >= CACHE_CELLS {
            self.cache.cells.clear();
        }
        self.cache.cells.insert((j, f, i, jj), s.clone());
        s
    }

    /// The larger classes' stamps whose cells lie round `d`, in the order
    /// a candidate stacks them, and the boost each row gets from them.
    /// `visit` picks the classes walked; a class left out adds nothing.
    fn stamps_over(
        &mut self,
        j: u32,
        d: [f64; 3],
        t: &LandformTable,
        visit: impl Fn(u32) -> bool,
    ) -> (Vec<Stamp>, Vec<f64>) {
        let r = self.atlas.radius_m;
        let mut near = vec![];
        let mut boost = vec![1.0; t.rows.len()];
        for jl in j + 1..self.classes {
            if !visit(jl) {
                continue;
            }
            for (fl, il, jjl) in self.cells_near(jl, d, 0.0) {
                let Some(p) = self.cell(jl, fl, il, jjl) else {
                    continue;
                };
                let dist = angle(d, p.dir) * r;
                if let Some(pr) = t.rows.iter().position(|x| x.id == p.row) {
                    for th in &t.rows[pr].then {
                        if dist <= th.within * p.size_m {
                            if let Some(ti) = t.rows.iter().position(|x| x.id == th.row) {
                                boost[ti] *= th.boost;
                            }
                        }
                    }
                }
                near.push(p);
            }
        }
        (near, boost)
    }

    /// The most a class-`j` cell at `d` can expect over all rows, capped at
    /// one (`decide` scales a sum over one down to one), with a margin for
    /// rounding; infinite where a row's count has no bound. The boosts are
    /// the ones the candidate would find, from the larger classes that can
    /// hold a row that switches others on (no other class's stamp can), and
    /// only when a row they switch on can be kept here at all; most cells
    /// need no walk.
    fn most_here(
        &mut self,
        j: u32,
        d: [f64; 3],
        lo: f64,
        hi: f64,
        edge_m: f64,
        t: &LandformTable,
    ) -> f64 {
        if self.most[j as usize].is_none() {
            let world = &self.world;
            self.most[j as usize] = Some(most_expected(
                world,
                t,
                [lo, hi],
                edge_m * edge_m / 1.0e6,
                |f| world.field_most(f),
            ));
        }
        let most = self.most[j as usize].clone().expect("just set");
        let boosted = t.rows.iter().enumerate().any(|(ri, r)| {
            most[ri] > 0.0
                && t.rows
                    .iter()
                    .any(|s| s.then.iter().any(|th| th.row == r.id))
        });
        let boost = if boosted {
            for jl in j + 1..self.classes {
                if self.switches[jl as usize].is_none() {
                    let (l, h) = self.sizes(jl);
                    let world = &self.world;
                    let any = (0..t.rows.len())
                        .any(|ri| !t.rows[ri].then.is_empty() && row_reaches(world, t, ri, l, h));
                    self.switches[jl as usize] = Some(any);
                }
            }
            let switches: Vec<bool> = self.switches.iter().map(|x| x.unwrap_or(true)).collect();
            self.stamps_over(j, d, t, |jl| switches[jl as usize]).1
        } else {
            vec![1.0; t.rows.len()]
        };
        let sum: f64 = most.iter().zip(&boost).map(|(x, b)| x * b).sum();
        if sum.is_nan() {
            return f64::INFINITY;
        }
        sum.min(1.0) * (1.0 + 1e-9)
    }

    /// One cell's candidate, if it is kept: it reads the land as the level
    /// just too coarse to carry its class holds it, with the larger classes'
    /// stamps on it (their height and slope, and the rows they switch on).
    // plumbing: reads the land at one keyed place and hands it to the landform table
    fn candidate(&mut self, j: u32, f: u8, i: u32, jj: u32) -> Option<Stamp> {
        let (lo, hi) = self.sizes(j);
        let (cl, edge_m) = self.cell_level(hi);
        let seed = self.seed;
        let key = move |field: u32| fold(seed, &[TAG, j, f as u32, cl, i, jj, field]);
        let cn = (1u64 << cl) as f64;
        let du = (i as f64 + unit(key(1))) / cn;
        let dv = (jj as f64 + unit(key(2))) / cn;
        let d = direction(f, 2.0 * du - 1.0, 2.0 * dv - 1.0);
        let t = self.kit.table.clone();
        // The draw first: more than 99% of cells keep nothing (Mars 6,207
        // cells keep 24), and whether one can is known before the land is
        // read. `decide` keeps a row only when the keyed unit falls under
        // the cell's expected count (at most one); if it is at or above the
        // most the rows could expect here, whatever the land, nothing is
        // kept, as `decide` would find after reading it. The same draw and
        // the same answer (audit `slow-work-2026-12-06` item 11).
        if early_test() && unit(key(0)) >= self.most_here(j, d, lo, hi, edge_m, &t) {
            return None;
        }
        // The larger classes' stamps here, and the rows they switch on.
        let (near, boost) = self.stamps_over(j, d, &t, |_| true);
        let level = self.floor.saturating_sub(j as u8 + 1);
        let pt = self.point(d, level)?;
        let r = self.atlas.radius_m;
        let (e, nn) = frame(d);
        let mut sample = pt.sample;
        let (mut gx, mut gy) = pt.grad;
        for p in &near {
            if dot(d, p.dir) >= p.reach_cos {
                let k = 0.05 * p.size_m / r;
                sample.height_m += p.height_at(d, r);
                gx += (p.height_at(offset(d, e, nn, k, 0.0), r)
                    - p.height_at(offset(d, e, nn, -k, 0.0), r))
                    / (2.0 * k * r);
                gy += (p.height_at(offset(d, e, nn, 0.0, k), r)
                    - p.height_at(offset(d, e, nn, 0.0, -k), r))
                    / (2.0 * k * r);
            }
        }
        sample.slope_deg = slope_deg(m::sqrt(gx * gx + gy * gy));
        let band = self.world.band(latitude(d).to_degrees());
        let ch = self.world.character(&sample, &band);
        // Under a liquid there is no ground for a landform.
        if !ch.roughness_m.is_finite() {
            return None;
        }
        let here = Here {
            s: &sample,
            b: &band,
            c: &ch,
            w: &self.world,
            slope_deg: sample.slope_deg,
        };
        let dc = decide(
            &self.world,
            &t,
            false,
            &here,
            &boost,
            [lo, hi],
            edge_m * edge_m / 1.0e6,
            key,
            |u| {
                if gx * gx + gy * gy > 1e-6 {
                    m::atan2(-gy, -gx)
                } else {
                    m::TAU * u
                }
            },
        )?;
        let row = &t.rows[dc.row];
        Some(Stamp {
            row: row.id.clone(),
            shape: row.shape.clone(),
            lat_deg: latitude(d).to_degrees(),
            lon_deg: m::atan2(d[1], d[0]).to_degrees(),
            size_m: dc.size_m,
            height_m: row.aspect * dc.size_m * dc.softness,
            facing_rad: dc.facing_rad,
            softness: dc.softness,
            class: j,
            cell: [f as u32, cl, i, jj],
            relief_m: crate::landforms::relief_at(&self.world, &ch, dc.size_m),
            dir: d,
            east: e,
            north: nn,
            reach_cos: m::cos(REACH * dc.size_m / r),
        })
    }

    /// What `level` holds over a region round `key` (a tile at that level),
    /// before any stamp. The region is the key's ancestor some 256 samples
    /// across, so one gathering serves many reads.
    fn ctx(&mut self, key: TileKey) -> Arc<Ctx> {
        let level = key.level;
        let mut region = key;
        let mut across = self.atlas.settings.tile_samples as u64;
        while across < 256 {
            match region.parent() {
                Some(p) => region = p,
                None => break,
            }
            across *= 2;
        }
        if let Some(c) = self.cache.ctxs.get(&(region, level)) {
            return c.clone();
        }
        let a = self.atlas;
        let mut tags = vec![];
        let feats = a.tile_features_in(region, level, false);
        let lands = a.tile_landforms_in(region, level, &mut tags);
        let rk = a.radius_m / 1000.0;
        let tl = a.layers.as_ref().map(|ly| {
            let (c, h) = a.centre_half(region);
            ly.near_tile(c, h, rk, &mut tags)
        });
        let c = Arc::new(Ctx {
            feats,
            lands,
            tl,
            oct: a.octaves_at(level),
        });
        if self.cache.ctxs.len() >= CACHE_CTXS {
            self.cache.ctxs.clear();
        }
        self.cache.ctxs.insert((region, level), c.clone());
        c
    }

    /// The land at `d` as `level` holds it, before any stamp.
    // plumbing: reads a point of a coarser level: a slope from four heights and the cell under it
    fn point(&mut self, d: [f64; 3], level: u8) -> Option<Point> {
        let a = self.atlas;
        let (f, u, v) = face_of(d);
        let n = (1u64 << level) as f64;
        let x = (m::floor((u + 1.0) * 0.5 * n).max(0.0) as u64).min((1u64 << level) - 1) as u32;
        let y = (m::floor((v + 1.0) * 0.5 * n).max(0.0) as u64).min((1u64 << level) - 1) as u32;
        let key = TileKey::new(f, level, x, y)?;
        let ctx = self.ctx(key);
        let r = a.radius_m;
        let rk = r / 1000.0;
        let h_at = |q: [f64; 3]| {
            let (mut h, p) = a.height(q, ctx.oct);
            h += ctx.feats.height(q, rk);
            for l in &ctx.lands.relief {
                h += crate::regimes::landform_height(l, q, rk).0;
            }
            h = a.carved_last(q, h, ctx.oct);
            (ctx.lands.settled(ctx.lands.pools.iter(), q, rk, h), p)
        };
        let (e, nn) = frame(d);
        let sp = a.spacing_m(level);
        let k = sp / r;
        let (h0, p0) = h_at(d);
        let gx =
            (h_at(offset(d, e, nn, k, 0.0)).0 - h_at(offset(d, e, nn, -k, 0.0)).0) / (2.0 * sp);
        let gy =
            (h_at(offset(d, e, nn, 0.0, k)).0 - h_at(offset(d, e, nn, 0.0, -k)).0) / (2.0 * sp);
        let slope = slope_deg(m::sqrt(gx * gx + gy * gy));
        let g = a.ground_base(
            d,
            h0,
            a.under_sea(&p0, d, h0, ctx.oct),
            &ctx.feats,
            ctx.lands.regions.iter(),
            ctx.lands.pools.iter(),
            &mut Default::default(),
        );
        let (cover, wet, dust) = match (a.layers.as_ref(), ctx.tl.as_ref()) {
            (Some(ly), Some(tl)) => {
                let (c, w, du) = ly.land_at(tl, d, h0, g.cover, || {
                    a.mantle_at(d, &mut Default::default())
                });
                (c, Some(w), du)
            }
            _ => (g.cover, None, None),
        };
        Some(Point {
            sample: Sample {
                material: g.material,
                cover,
                height_m: h0,
                slope_deg: slope,
                age_myr: m::round(g.age_myr),
                wetness: wet,
                flow: g.flow.unwrap_or(0),
                dust,
                snow: 0.0,
            },
            grad: (gx, gy),
        })
    }
}

/// The stamps of one tile, and per block of its samples the ones that can
/// touch it (KR5's blocks).
pub(crate) fn for_tile(atlas: &Atlas, key: TileKey) -> Vec<Stamp> {
    match Run::new(atlas) {
        Some(mut run) => run.stamps_for(key),
        None => vec![],
    }
}

/// The blocks of a tile's samples each stamp can touch.
pub(crate) fn blocks(key: TileKey, s: i64, stamps: &[Stamp]) -> super::NearBlocks {
    near_blocks(key, s, stamps.len(), |k| {
        (stamps[k].dir, stamps[k].reach_cos)
    })
}

/// The tolerance GU3b's stamps add between a parent and child level, m:
/// the tallest feature of the class entering at the child, and for the
/// classes both carry a bound on what a 2 × 2 average can miss at the
/// steepest profile (a tower's wall, a scarp's face: about 8 heights per
/// half-size) or the sharpest (a dome's rim, as the square root of the
/// spacing over the size); twice each, for overlapping features.
// plumbing: how closely a drawn level must follow the stamps, a drawing limit
pub(crate) fn tolerance_m(atlas: &Atlas, child_level: u8) -> f64 {
    let Some(run) = Run::new(atlas) else {
        return 0.0;
    };
    let parent = child_level.saturating_sub(1);
    let sp_p = atlas.spacing_m(parent);
    let t = &run.kit.table;
    let w = &run.world;
    let tallest = |lo: f64, hi: f64| {
        t.rows
            .iter()
            .filter(|r| {
                r.shape != crate::landforms::PASSAGE && r.size_m[1] > lo && r.size_m[0] < hi
            })
            .map(|r| {
                let s = hi.min(r.size_m[1]);
                let h = r.aspect.abs() * s;
                match r.relief_cap {
                    Some(c) => h.min(c * w.max_relief_m),
                    None => h,
                }
            })
            .fold(0.0, f64::max)
    };
    let (jc, jp) = (run.first_class(child_level), run.first_class(parent));
    let mut added: f64 = 0.0;
    let mut carried: f64 = 0.0;
    for j in jc.min(run.classes)..run.classes {
        let lo = run.base_m * (1u64 << j) as f64;
        let h = tallest(lo, 2.0 * lo);
        if j < jp {
            added = added.max(h);
        } else {
            let x = sp_p / lo;
            carried = carried.max(h * (16.0 * x).max(m::sqrt(2.0 * x)).min(1.0));
        }
    }
    2.0 * (added + carried)
}

#[cfg(test)]
#[path = "stamps_tests.rs"]
mod tests;
