//! RV1: river valleys. The plate cells are tens of km across, so the ground
//! between them is smooth and no river of the wear's net stood in a valley.
//! This cuts one round every channel, as one more term of the height
//! function, so the globe, the tiles, the ground, the landing check and the
//! rivers all stand on the same land.
//!
//! **How deep.** The wear cuts at K Q^½ S (`WearSettings::m` = ½). Where the
//! land is worn as fast as it rises, that rate is the same on the river and
//! on every stream that joins it, so the height the side streams climb from
//! the river to the divide goes as Q^½ S of the river (Whipple and Tucker
//! 1999): `H = κ √Q S`. A cell's height is its land's, which stands `H`
//! above its river, and `S` is the river's own fall to the next cell's
//! river. With `a = κ √Q / length` that is one line a cell, outlets first:
//!
//!   floor = (height + a × floor downstream) / (1 + a)
//!
//! so a floor never lies below the next one downstream, big rivers run low
//! far inland, and a river near the sea has little left to cut.
//!
//! **How wide.** From the edge of a flat floor the side climbs at a flank
//! slope that steepens with the cutting and stops at what rock holds, and
//! levels off at the land's height: `cut = H exp(-s x / H)`. The floor is
//! wider the gentler the river.
//!
//! `κ`, the flank and the floor were measured on 17 of Earth's rivers and
//! checked on 12 others (docs/fudges.md, `RV1-valleys`).
//!
//! What is taken out of the valley is given back to its cells, so the land
//! keeps the mean height the plates and the sea level were worked out with.

use super::rivers::RiverNet;
use crate::plates::Grid;
use crate::wear::Wear;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Pack data (`provides.other.surface.valleys`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ValleySettings {
    #[serde(default)]
    pub about: String,
    /// κ: metres of valley side per √(m³/s) of mean flow and unit slope. 0
    /// cuts no valleys.
    pub relief_per_power: f64,
    /// The steepest a valley's side stands on average (rise over run), and
    /// the √Q S at which it reaches half of that.
    pub flank_most: f64,
    pub flank_half_power: f64,
    /// Half the flat floor is as wide as the river takes to fall this far, m.
    pub floor_fall_m: f64,
    /// Sediment lying this thick on a cell halves the valley its river cuts
    /// there: a river that lays its load down builds a plain, m.
    pub plain_sediment_m: f64,
    /// How far the river's line wanders off the straight line between two
    /// cells, as a share of the wander's own length, and that length in
    /// cells.
    pub wander_share: f64,
    pub wander_cells: f64,
}

impl Default for ValleySettings {
    fn default() -> Self {
        ValleySettings {
            about: String::new(),
            relief_per_power: 21600.0,
            flank_most: 0.55,
            flank_half_power: 0.02,
            floor_fall_m: 0.045,
            plain_sediment_m: 10.0,
            wander_share: 0.1,
            wander_cells: 0.35,
        }
    }
}

/// A channel at one end of a reach.
#[derive(Clone, Copy, Debug, Default)]
struct End {
    /// The river's level: the valley floor, m from the datum.
    floor_m: f64,
    /// Half the flat floor, m.
    half_m: f64,
    /// The side's slope at the floor's edge.
    flank: f64,
    /// The valley's width to half its depth, m: what a tile must resolve.
    wide_m: f64,
}

#[derive(Clone, Debug)]
struct Reach {
    from: [f64; 3],
    along: [f64; 3],
    /// 1 / |along|².
    per2: f64,
    ends: [End; 2],
    /// The river's level at even steps along the reach, never rising.
    floor_m: [f64; STEPS + 1],
}

/// Steps a reach's level is held at.
const STEPS: usize = 16;

impl Reach {
    fn floor_at(&self, t: f64) -> f64 {
        let x = t.clamp(0.0, 1.0) * STEPS as f64;
        let k = (m::floor(x) as usize).min(STEPS - 1);
        lerp(self.floor_m[k], self.floor_m[k + 1], x - k as f64)
    }
}

/// The valleys of a worn world.
#[derive(Clone, Debug)]
pub struct Valleys {
    reaches: Vec<Reach>,
    /// Per plate cell, where its reaches start in `near`.
    start: Vec<u32>,
    near: Vec<u32>,
    radius_m: f64,
    /// A valley's side ends this far from its river, m.
    span_m: f64,
    /// The wander's two lengths, radians, and its share of them.
    wander: [f64; 2],
    share: f64,
    key: u64,
    /// Rivers run in them now.
    pub(super) run_now: bool,
    /// Heights count from a sea level.
    sea: bool,
    /// The cells' heights as the wear left them (a measured world, whose map
    /// has its own valleys, goes back to them).
    pub(super) worn_heights: Vec<f64>,
    /// (width, depth) of every reach's deeper end, for a tile's tolerance.
    sizes: Vec<(f64, f64)>,
}

/// A valley here: how much of the ground above the river is cut away.
#[derive(Clone, Copy, Debug)]
struct Cut {
    end: End,
    x_m: f64,
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = m::sqrt(dot(a, a)).max(1e-300);
    [a[0] / l, a[1] / l, a[2] / l]
}

fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}

/// The share of the height above the river that is cut away `x` m from it
/// (of a hollow below the river, the share filled in).
fn share(end: &End, above_m: f64, x: f64, span: f64) -> f64 {
    if x >= span {
        return 0.0;
    }
    let t = x / span;
    let edge = (1.0 - t * t) * (1.0 - t * t);
    let past = (x - end.half_m).max(0.0);
    if above_m < 0.0 {
        // A hollow fills with what the river lays down: a broad plain.
        return edge * m::exp(-4.0 * past / span);
    }
    edge * m::exp(-end.flank * past / above_m.max(1.0))
}

impl Valleys {
    /// The valleys of `worn`'s channels, and the cells' heights, raised for
    /// what is cut out of them. None where there are none.
    /// `moved` is a world whose plates move: there the wear holds the land
    /// at its height; elsewhere a valley can be no bigger than what the wear
    /// took away. `land` is the ground between the cells, before any valley.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn from_wear(
        s: &ValleySettings,
        grid: &Grid,
        net: &RiverNet,
        worn: &Wear,
        radius_m: f64,
        moved: bool,
        key: u64,
        land: &dyn Fn([f64; 3]) -> f64,
    ) -> Option<(Self, Vec<f64>)> {
        let nc = worn.heights.len();
        if s.relief_per_power <= 0.0 || worn.level_m.len() != nc || worn.sediment_m.len() != nc {
            return None;
        }
        let area = 4.0 * m::PI * radius_m * radius_m / nc as f64;
        let spacing = m::sqrt(area);
        let span_m = 0.5 * spacing;
        let sea = worn.sea_level_raw_m.is_some();
        // A channel's catchment grows downstream, so the largest come first.
        let mut order: Vec<usize> = (0..nc).filter(|&c| net.bed(c)).collect();
        order.sort_by(|&a, &b| worn.area_m2[b].total_cmp(&worn.area_m2[a]).then(a.cmp(&b)));
        let mut ends = vec![End::default(); nc];
        let mut lift = vec![0.0; nc];
        let mut reaches = vec![];
        let mut cells = vec![];
        let mut sizes = vec![];
        for &c in &order {
            let rc = net.receiver(c);
            let h = worn.heights[c];
            let mut along = sub(grid.dirs[rc], grid.dirs[c]);
            let len = (m::sqrt(dot(along, along)) * radius_m).max(1.0);
            // The next water downstream: a river, the sea, or a lake.
            let below = if net.bed(rc) {
                ends[rc].floor_m
            } else if sea && worn.heights[rc] < 0.0 {
                0.0
            } else {
                worn.level_m[rc]
            }
            .min(h);
            let root_q = m::sqrt(net.flow_m3_s(c));
            let plain = s.plain_sediment_m / (s.plain_sediment_m + worn.sediment_m[c].max(0.0));
            let a = s.relief_per_power * root_q * plain / len;
            let mut floor = (h + a * below) / (1.0 + a);
            let power = root_q * ((floor - below) / len).max(1e-7);
            let flank = s.flank_most * power / (power + s.flank_half_power);
            if !moved {
                // No more rock than the wear took from the cell.
                let most = m::sqrt(0.5 * worn.incision_m[c].max(0.0) * area * flank / len);
                floor = floor.max(h - most);
            }
            let deep = h - floor;
            let half_m = (s.floor_fall_m * len / (floor - below).max(1e-3)).min(0.25 * span_m);
            let end = End {
                floor_m: floor,
                half_m,
                flank,
                wide_m: 2.0 * (half_m + 0.7 * deep / flank.max(1e-6)).min(span_m),
            };
            ends[c] = end;
            let far = if net.bed(rc) {
                ends[rc]
            } else {
                End {
                    floor_m: below,
                    ..end
                }
            };
            // A river ends at the shore, where the land's own slope meets
            // the water it runs to, not in the middle of the next cell.
            let mut runs = 1.0;
            if !net.bed(rc) && worn.heights[rc] < below {
                runs = ((h - below) / (h - worn.heights[rc])).clamp(0.01, 1.0);
                along = [along[0] * runs, along[1] * runs, along[2] * runs];
            }
            // The rock out of this reach, by the trapezium of its two ends.
            let deep_far = (worn.heights[rc] - far.floor_m).max(0.0);
            let cut_area = |e: &End, d: f64| {
                const N: u32 = 64;
                let dx = span_m / N as f64;
                (0..N)
                    .map(|i| 2.0 * d * dx * share(e, d, (i as f64 + 0.5) * dx, span_m))
                    .sum::<f64>()
            };
            let volume = 0.5 * len * runs * (cut_area(&end, deep) + cut_area(&far, deep_far));
            for x in [c, rc] {
                if !sea || worn.heights[x] >= 0.0 {
                    lift[x] += 0.5 * volume / area;
                }
            }
            if deep.max(deep_far) > 0.0 {
                sizes.push((end.wide_m.max(far.wide_m), deep.max(deep_far)));
            }
            reaches.push(Reach {
                from: grid.dirs[c],
                along,
                per2: 1.0 / dot(along, along).max(1e-300),
                ends: [end, far],
                floor_m: [0.0; STEPS + 1],
            });
            cells.push((c, rc));
        }
        // Above a channel's first cell its valley runs out up the largest
        // stream that feeds it.
        let mut feeder: Vec<Option<usize>> = vec![None; nc];
        for c in 0..nc {
            let rc = net.receiver(c);
            if rc != c
                && net.bed(rc)
                && !net.bed(c)
                && !worn.pit[c]
                && worn.heights[c] > ends[rc].floor_m
                && feeder[rc].is_none_or(|x| worn.area_m2[c] > worn.area_m2[x])
            {
                feeder[rc] = Some(c);
            }
        }
        for &c in order.iter().filter(|&&c| net.is_head(c)) {
            let Some(up) = feeder[c] else { continue };
            let along = sub(grid.dirs[c], grid.dirs[up]);
            reaches.push(Reach {
                from: grid.dirs[up],
                along,
                per2: 1.0 / dot(along, along).max(1e-300),
                ends: [
                    End {
                        floor_m: worn.heights[up],
                        half_m: 0.0,
                        ..ends[c]
                    },
                    ends[c],
                ],
                floor_m: [0.0; STEPS + 1],
            });
            cells.push((up, c));
        }
        if reaches.is_empty() {
            return None;
        }
        let mut v = Valleys {
            reaches,
            start: vec![],
            near: vec![],
            radius_m,
            span_m,
            wander: [
                s.wander_cells * spacing / radius_m,
                0.3 * s.wander_cells * spacing / radius_m,
            ],
            share: s.wander_share,
            key,
            run_now: net.runs_now(),
            sea,
            sizes,
            worn_heights: worn.heights.clone(),
        };
        v.index(grid, &cells, spacing);
        // Between its cells a river's level falls evenly, or drops into a
        // dip of the land on its way and cuts through what lies beyond it.
        for k in 0..v.reaches.len() {
            let r = v.reaches[k].clone();
            let [from, to] = [r.ends[0].floor_m, r.ends[1].floor_m];
            let mut level = f64::INFINITY;
            for i in 0..=STEPS {
                let t = i as f64 / STEPS as f64;
                let p = unit([
                    r.from[0] + t * r.along[0],
                    r.from[1] + t * r.along[1],
                    r.from[2] + t * r.along[2],
                ]);
                level = level
                    .min(lerp(from, to, t))
                    .min(if i == 0 { from } else { land(v.on_ground(p)) })
                    .max(to);
                v.reaches[k].floor_m[i] = level;
            }
        }
        let raised = worn.heights.iter().zip(&lift).map(|(h, x)| h + x).collect();
        Some((v, raised))
    }

    /// Which reaches can touch each plate cell.
    fn index(&mut self, grid: &Grid, cells: &[(usize, usize)], spacing: f64) {
        // A cell's corner, the valley's span and the wander.
        let far = 1.1 * spacing + self.span_m + self.most_wander_m();
        let mut at: Vec<Vec<u32>> = vec![vec![]; grid.len()];
        for (k, &(c, rc)) in cells.iter().enumerate() {
            let mut seen = vec![c, rc];
            let mut from = 0;
            while from < seen.len() {
                let x = seen[from];
                from += 1;
                if self.to_reach(&self.reaches[k], grid.dirs[x]).1 > far {
                    continue;
                }
                at[x].push(k as u32);
                for n in grid.neighbours(x) {
                    if !seen.contains(&n) {
                        seen.push(n);
                    }
                }
            }
        }
        self.start.push(0);
        for mut l in at {
            l.sort_unstable();
            l.dedup();
            self.near.extend(l);
            self.start.push(self.near.len() as u32);
        }
    }

    /// About how much memory it holds.
    pub(super) fn bytes(&self) -> usize {
        self.reaches.len() * size_of::<Reach>()
            + 4 * (self.start.len() + self.near.len())
            + 8 * self.worn_heights.len()
            + 16 * self.sizes.len()
    }

    /// The most the wander moves a point, m.
    pub(super) fn most_wander_m(&self) -> f64 {
        // Three axes of a noise that stays within 1.
        1.8 * self.share * (self.wander[0] + self.wander[1]) * self.radius_m
    }

    /// Where along a reach the point is (0 to 1), and how far off, m.
    fn to_reach(&self, r: &Reach, q: [f64; 3]) -> (f64, f64) {
        let t = (dot(sub(q, r.from), r.along) * r.per2).clamp(0.0, 1.0);
        let n = unit([
            r.from[0] + t * r.along[0],
            r.from[1] + t * r.along[1],
            r.from[2] + t * r.along[2],
        ]);
        let d = sub(q, n);
        (t, m::sqrt(dot(d, d)) * self.radius_m)
    }

    /// The point of the straight net that the ground at `d` belongs to: the
    /// rivers' lines run straight there and wander on the ground.
    fn straight(&self, d: [f64; 3]) -> [f64; 3] {
        let mut q = d;
        for (k, l) in self.wander.iter().enumerate() {
            let p = [d[0] / l, d[1] / l, d[2] / l];
            for (i, x) in q.iter_mut().enumerate() {
                let oct = (3 * k + i) as u32;
                *x += self.share * l * super::value_noise(self.key, oct, p);
            }
        }
        unit(q)
    }

    /// The ground a point `a` of the straight net wandered to.
    pub(super) fn on_ground(&self, a: [f64; 3]) -> [f64; 3] {
        let mut p = a;
        for _ in 0..12 {
            let e = sub(a, self.straight(p));
            p = unit([p[0] + e[0], p[1] + e[1], p[2] + e[2]]);
            if dot(e, e) * self.radius_m * self.radius_m < 1e-4 {
                break;
            }
        }
        p
    }

    fn near(&self, cell: usize) -> &[u32] {
        &self.near[self.start[cell] as usize..self.start[cell + 1] as usize]
    }

    /// The ground at `d` (in plate cell `cell`), `h` before its valleys, for
    /// a tile whose smallest features are `least_m` wide: a valley too
    /// narrow for the tile is left out, and grows in over one doubling.
    pub(super) fn carve(&self, d: [f64; 3], cell: usize, h: f64, least_m: f64) -> f64 {
        let near = self.near(cell);
        if near.is_empty() {
            return h;
        }
        let q = self.straight(d);
        let (mut cut_m, mut fill_m) = (0.0f64, 0.0f64);
        for &k in near {
            let r = &self.reaches[k as usize];
            let (t, x_m) = self.to_reach(r, q);
            if x_m >= self.span_m {
                continue;
            }
            let [a, b] = &r.ends;
            let cut = Cut {
                end: End {
                    floor_m: r.floor_at(t),
                    half_m: lerp(a.half_m, b.half_m, t),
                    flank: lerp(a.flank, b.flank, t),
                    wide_m: lerp(a.wide_m, b.wide_m, t),
                },
                x_m,
            };
            let seen = super::smooth((cut.end.wide_m / least_m.max(1e-9) - 1.0).clamp(0.0, 1.0));
            if seen <= 0.0 {
                continue;
            }
            // A hollow on the river's way is filled to its floor, but never
            // out of the sea.
            let mut above = h - cut.end.floor_m;
            if self.sea {
                above = above.max(-2.0 * h.max(0.0));
            }
            // Where valleys meet the deepest cut rules, over any fill.
            let took = above * seen * share(&cut.end, above, cut.x_m, self.span_m);
            cut_m = cut_m.max(took);
            fill_m = fill_m.max(-took);
        }
        if cut_m >= fill_m {
            h - cut_m
        } else {
            h - 2.0 * cut_m + fill_m
        }
    }

    /// The deepest valley a child level can show that its parent, whose
    /// samples lie `parent_m` apart and whose smallest features are
    /// `parent_least_m`, does not hold as well, m.
    pub(super) fn tolerance_m(
        &self,
        parent_m: f64,
        parent_least_m: f64,
        child_least_m: f64,
    ) -> f64 {
        self.sizes
            .iter()
            .filter(|x| x.0 > child_least_m)
            .map(|&(wide, deep)| {
                if wide < 2.0 * parent_least_m {
                    deep
                } else {
                    // A corner at the floor's edge, averaged over a sample.
                    deep * (2.0 * parent_m / wide).min(1.0)
                }
            })
            .fold(0.0, f64::max)
    }
}

#[cfg(test)]
#[path = "valleys_tests.rs"]
mod tests;
