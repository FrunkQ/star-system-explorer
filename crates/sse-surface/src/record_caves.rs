//! GU10d: the caves a world is known for, one for each record the landform
//! table lists (`records`). Most caves are small, and the small ones are
//! placed near a site by [`crate::caves`]. A record cave is the one place on
//! the whole world where a record can be highest, so it is looked for once a
//! world, and it is the same cave from every site.
//!
//! The deepest cave, the first kind:
//!
//! - **Where**: water that sinks into soluble rock comes out at a spring,
//!   and a cave can be no deeper than the drop between the two. So the cave
//!   is where that drop is greatest: ground its landform row may run in,
//!   with the lowest ground within `reach_m`.
//! - **Shape**: water falls straight down where it can, and runs along a
//!   bed where it can't. The cave is a flight of pits joined by short
//!   galleries, with halls where pits meet, side passages that dried out,
//!   one great pit, and a river passage at the bottom ending in a great
//!   hall and its sump.
//!
//! Each part is a simple hollow: a line with a floor, a width and a height
//! (the same form as a hollow somebody digs). A part of one point is a round
//! room, a tall one is a pit, and an open one is a shaft to the sky.

use crate::atlas::{direction, face_of, Heights, TileKey, MATERIALS};
use crate::caves::{frame, plane};
use crate::ground::{dip_dir_at, Character, GroundWorld};
use crate::landforms::{offset, Here, LandformTable, Reader, Row, PASSAGE};
use crate::laws::run;
use crate::place_hash::{fold, unit};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::sphere;

/// Tag folded into every key here ("RC").
const TAG: u32 = 0x5243;

/// One record a world's caves may hold, and how its holder is found and
/// shaped. Every number is the pack's.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RecordRule {
    pub id: String,
    pub name: String,
    pub why: String,
    /// The passage row whose ground it runs in and whose caves it leads.
    pub of: String,
    /// Places looked at over the whole world, how many of the steepest are
    /// then looked at closely, and how many tiles of ground round the
    /// best of those are read whole.
    pub search_points: u32,
    pub search_closely: u32,
    pub search_tiles: u32,
    /// How far from where it sinks its water may come out, m.
    pub reach_m: f64,
    /// The cave's depth over today's drop to its spring. Above 1 it was cut
    /// while its spring stood lower, as a sea that falls and comes back, or
    /// a valley that fills, leaves caves deep below today's.
    pub uses: f64,
    /// Shortest and longest pit, m, and its width.
    pub pit_m: [f64; 2],
    pub pit_width_m: [f64; 2],
    /// The great pit: its share of the cave's depth.
    pub great_pit: f64,
    /// A gallery between pits: length, width, and fall along it.
    pub gallery_m: [f64; 2],
    pub gallery_width_m: [f64; 2],
    pub gallery_grade: f64,
    /// A hall opens under one pit in this many; its width, and the great
    /// hall's at the bottom.
    pub hall_every: u32,
    pub hall_m: [f64; 2],
    pub great_hall_m: f64,
    /// Chance that a gallery has a dry side passage.
    pub side_chance: f64,
    /// The river passage at the bottom: length, width, fall along it.
    pub river_m: f64,
    pub river_width_m: f64,
    pub river_grade: f64,
    /// Least rock kept over a passage, m.
    pub roof_m: f64,
    /// Ground that drains into it, km².
    pub catchment_km2: f64,
    /// Widths and pits grow as 1/g up to this many times.
    pub widest: f64,
    /// The lamps it is lit by for a visitor: the light each throws on the
    /// walls of its own hollow, lux, and its colour, K.
    pub lamp_lux: f64,
    pub lamp_k: f64,
    #[serde(default)]
    pub references: Vec<String>,
}

impl RecordRule {
    pub fn check(&self, rows: &[Row]) -> Result<(), String> {
        let bad = |w: &str| Err(format!("record {}: {w}", self.id));
        if !rows.iter().any(|r| r.id == self.of && r.shape == PASSAGE) {
            return bad("`of` must name a passage row");
        }
        for r in [
            self.pit_m,
            self.pit_width_m,
            self.gallery_m,
            self.gallery_width_m,
            self.hall_m,
        ] {
            if !(r[0] > 0.0 && r[1] >= r[0]) {
                return bad("a range must be [least, most], above 0");
            }
        }
        for s in [self.great_pit, self.side_chance] {
            if !(0.0..=1.0).contains(&s) {
                return bad("great_pit and side_chance are shares, 0 to 1");
            }
        }
        for v in [
            self.reach_m,
            self.uses,
            self.great_hall_m,
            self.river_m,
            self.river_width_m,
            self.roof_m,
            self.widest,
            self.lamp_lux,
            self.lamp_k,
        ] {
            if !(v.is_finite() && v > 0.0) {
                return bad("lengths, lamps and `widest` must be above 0");
            }
        }
        if !(self.gallery_grade >= 0.0 && self.river_grade >= 0.0 && self.catchment_km2 >= 0.0) {
            return bad("grades and the catchment must be at or above 0");
        }
        if self.search_closely == 0 || self.search_tiles == 0 || self.hall_every == 0 {
            return bad("search_closely, search_tiles and hall_every must be at least 1");
        }
        Ok(())
    }
}

/// A point on a part's floor.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct PartPoint {
    pub lat_deg: f64,
    pub lon_deg: f64,
    /// East and north of the site asked about (of the way in, until asked), m.
    pub x_m: f64,
    pub y_m: f64,
    pub floor_m: f64,
}

/// One hollow of a record cave.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Part {
    pub id: String,
    /// way-in, pit, great-pit, gallery, side-passage, hall, river-passage
    /// or great-hall.
    pub kind: &'static str,
    pub points: Vec<PartPoint>,
    pub half_m: f64,
    pub high_m: f64,
    /// Open to the sky.
    pub open: bool,
}

/// Water going down a pit: from its lip to its foot.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Fall {
    pub part: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub x_m: f64,
    pub y_m: f64,
    pub top_m: f64,
    pub foot_m: f64,
}

/// The rock layers its walls cut through, as [`crate::ground::bed_at`] reads
/// them (heights along the bedding, from the way in).
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Beds {
    pub seed: u32,
    pub bed_m: f64,
    pub contrast: f64,
    pub hard_share: f64,
    pub soluble_share: f64,
    pub dip_deg: f64,
    pub dip_dir_rad: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct RecordCave {
    pub id: String,
    /// The record it holds (a rule's id) and its words.
    pub record: String,
    pub name: String,
    pub rock: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub ground_m: f64,
    pub depth_m: f64,
    pub length_m: f64,
    pub deepest_pit_m: f64,
    pub widest_hall_m: f64,
    /// How many caves of its kind the world holds, by the row's own count.
    pub one_in: f64,
    /// Water running through it over the year, m³/s, and what it is.
    pub stream_m3_s: f64,
    pub liquid: Option<String>,
    pub beds: Option<Beds>,
    pub parts: Vec<Part>,
    pub falls: Vec<Fall>,
    /// The light a visitor's lamp throws on the walls of its hollow, lux,
    /// and its colour, K.
    pub lamp_lux: f64,
    pub lamp_k: f64,
    pub cause: String,
}

impl RecordCave {
    /// The cave with its places measured from a site.
    pub fn seen_from(&self, lat_deg: f64, lon_deg: f64, radius_m: f64) -> RecordCave {
        let site = sphere::from_lat_lon(lat_deg, lon_deg);
        let (e, n) = frame(site);
        let at = |la: f64, lo: f64| {
            let (x, y) = plane(site, e, n, sphere::from_lat_lon(la, lo), radius_m / 1000.0);
            (x * 1000.0, y * 1000.0)
        };
        let mut c = self.clone();
        for p in c.parts.iter_mut().flat_map(|p| p.points.iter_mut()) {
            (p.x_m, p.y_m) = at(p.lat_deg, p.lon_deg);
        }
        for f in &mut c.falls {
            (f.x_m, f.y_m) = at(f.lat_deg, f.lon_deg);
        }
        c
    }
}

/// Every record cave a world has: none where no ground suits.
pub fn record_caves(world: &GroundWorld, t: &LandformTable) -> Vec<RecordCave> {
    t.records
        .iter()
        .filter_map(|rule| {
            let row = t.rows.iter().find(|r| r.id == rule.of)?;
            let place = deepest(world, rule, row)?;
            shape(world, rule, row, &place)
        })
        .collect()
}

/// Where the water sinks, where it comes out, and how much ground like it
/// the world has.
struct Place {
    dir: [f64; 3],
    top_m: f64,
    spring_m: f64,
    material: u8,
    rain_m_s: f64,
    beds: Option<Beds>,
    caves: f64,
}

/// The place with the greatest drop from sink to spring.
// plumbing: a search, coarse and then close; the drop is the land's own.
fn deepest(world: &GroundWorld, rule: &RecordRule, row: &Row) -> Option<Place> {
    let atlas = world.atlas;
    let r = atlas.radius_m;
    let n = m::ceil(m::sqrt(rule.search_points as f64 / 6.0)).clamp(4.0, 400.0) as usize;
    let edge = m::PI / 2.0 * r / n as f64;
    let mut rd = Reader::coarse(world, atlas.level_for(edge));
    // Every place's height, and those where such a cave may run.
    let mut heights = vec![f64::NAN; 6 * n * n];
    let mut open = vec![];
    let mut caves = 0.0;
    for f in 0..6u8 {
        for j in 0..n {
            for i in 0..n {
                let d = direction(
                    f,
                    2.0 * (i as f64 + 0.5) / n as f64 - 1.0,
                    2.0 * (j as f64 + 0.5) / n as f64 - 1.0,
                );
                let Some((s, b, c)) = rd.at(d) else {
                    continue;
                };
                let k = f as usize * n * n + j * n + i;
                heights[k] = s.height_m;
                let here = Here {
                    s: &s,
                    b: &b,
                    c: &c,
                    w: world,
                    slope_deg: s.slope_deg,
                };
                if c.roughness_m.is_finite() && here.live(&row.where_) {
                    open.push((k, d));
                    let rate = row.scale.iter().fold(row.per_km2, |a, sc| {
                        let v = here.field(&sc.field).max(sc.reference * 1e-3);
                        a * world.laws.abundance(v, sc.reference, sc.power)
                    });
                    caves += rate * 4.0 * m::PI * r * r / 1.0e6 / (6 * n * n) as f64;
                }
            }
        }
    }
    // The steepest country first: the height over the lowest place beside it.
    let mut by: Vec<(f64, usize, [f64; 3])> = open
        .into_iter()
        .map(|(k, d)| {
            let (i, j, face) = (k % n, k / n % n, k - k % (n * n));
            let mut low = heights[k];
            for dj in -1i64..=1 {
                for di in -1i64..=1 {
                    let (a, b) = (i as i64 + di, j as i64 + dj);
                    if a >= 0 && b >= 0 && a < n as i64 && b < n as i64 {
                        low = low.min(heights[face + b as usize * n + a as usize]);
                    }
                }
            }
            (heights[k] - low, k, d)
        })
        .collect();
    by.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
    by.truncate(rule.search_closely as usize);
    // Then how far the land falls round each, and the country round the best
    // read whole: a tile's own ground, every sample of it.
    let level = atlas.level_for(rule.reach_m / 8.0);
    let mut land = atlas.heights(level);
    let mut starts: Vec<(f64, [f64; 3])> = by
        .iter()
        .map(|b| (land.at(b.2) - lowest(&mut land, b.2, rule.reach_m, r), b.2))
        .collect();
    starts.sort_by(|a, b| b.0.total_cmp(&a.0));
    let side = (1u64 << level) as f64;
    let tile_of = |d: [f64; 3]| {
        let (f, u, v) = face_of(d);
        let at = |w: f64| m::floor((w + 1.0) * 0.5 * side).clamp(0.0, side - 1.0) as u32;
        (f, at(u), at(v))
    };
    let mut tiles: Vec<(u8, u32, u32)> = vec![];
    for (_, d) in &starts {
        let t = tile_of(*d);
        if !tiles.contains(&t) {
            tiles.push(t);
        }
        if tiles.len() >= rule.search_tiles as usize {
            break;
        }
    }
    let mut best: Option<Place> = None;
    for (f, tx, ty) in tiles {
        let mut fine = Reader::coarse(world, level);
        let Some(tile) = TileKey::new(f, level, tx, ty).and_then(|k| fine.tile(k)) else {
            continue;
        };
        let c = tile.samples as usize;
        let h: Vec<f64> = tile.elevation_dm.iter().map(|&x| x as f64 / 10.0).collect();
        let spacing = m::PI / 2.0 * r / side / c as f64;
        let span = m::floor(rule.reach_m / spacing).clamp(1.0, c as f64) as usize;
        // Every place's drop to the lowest within reach (rows, then columns:
        // a square, which reaches a little past the ring at its corners).
        let low = lowest_within(&lowest_within(&h, c, span, 1), c, span, c);
        let mut order: Vec<usize> = (0..c * c).collect();
        order.sort_by(|&a, &b| (h[b] - low[b]).total_cmp(&(h[a] - low[a])).then(a.cmp(&b)));
        for k in order {
            let drop = h[k] - low[k];
            if best.as_ref().is_some_and(|b| drop <= b.top_m - b.spring_m) || drop <= 0.0 {
                break;
            }
            let at = |tile: u32, k: usize| {
                2.0 * (tile as f64 + (k as f64 + 0.5) / c as f64) / side - 1.0
            };
            let q = direction(f, at(tx, k % c), at(ty, k / c));
            let Some((material, rain_m_s, ch)) = suits(&mut fine, world, row, q) else {
                continue;
            };
            best = Some(Place {
                dir: q,
                top_m: h[k],
                spring_m: low[k],
                material,
                rain_m_s,
                beds: (ch.layer_m > 0.0).then(|| Beds {
                    seed: atlas.place_seed(),
                    bed_m: ch.layer_m,
                    contrast: ch.layer_contrast,
                    hard_share: ch.hard_share,
                    soluble_share: ch.bed_soluble,
                    dip_deg: ch.dip_deg,
                    dip_dir_rad: dip_dir_at(atlas.place_seed(), q, world.gs.layers.dir_lattice),
                }),
                caves,
            });
            break;
        }
    }
    best
}

/// Each sample's lowest within `span` samples either way along one axis of a
/// `c` × `c` grid (`stride` 1: along rows; `c`: down columns).
fn lowest_within(h: &[f64], c: usize, span: usize, stride: usize) -> Vec<f64> {
    (0..h.len())
        .map(|k| {
            let i = if stride == 1 { k % c } else { k / c };
            let base = k - i * stride;
            (i.saturating_sub(span)..=(i + span).min(c - 1))
                .map(|a| h[base + a * stride])
                .fold(f64::INFINITY, f64::min)
        })
        .collect()
}

/// The ground's material and rain at a place, where such a cave may run.
fn suits(rd: &mut Reader, w: &GroundWorld, row: &Row, d: [f64; 3]) -> Option<(u8, f64, Character)> {
    let (s, b, c) = rd.at(d)?;
    let here = Here {
        s: &s,
        b: &b,
        c: &c,
        w,
        slope_deg: s.slope_deg,
    };
    let fits = c.roughness_m.is_finite() && here.live(&row.where_);
    let rain_m_s = w.rain_m_s(b.lat_deg);
    fits.then_some((s.material, rain_m_s, c))
}

/// The lowest ground within `reach` of a place, read on two rings.
// plumbing: where on the two rings the land is read; its heights are the atlas's.
fn lowest(land: &mut Heights, d: [f64; 3], reach: f64, r: f64) -> f64 {
    let (e, n) = frame(d);
    let mut low = f64::INFINITY;
    for ring in [0.5, 1.0] {
        for k in 0..8 {
            let a = m::TAU * (k as f64 + ring) / 8.0;
            let q = offset(
                d,
                e,
                n,
                reach * ring * m::cos(a),
                reach * ring * m::sin(a),
                r,
            );
            low = low.min(land.at(q));
        }
    }
    low
}

/// The cave as it is built, step by step, down from its way in.
struct Building<'a, 'w> {
    land: Heights<'w>,
    rule: &'a RecordRule,
    dir: [f64; 3],
    e: [f64; 3],
    n: [f64; 3],
    r: f64,
    seed: [u32; 3],
    draws: u32,
    id: String,
    parts: Vec<Part>,
    falls: Vec<Fall>,
}

impl Building<'_, '_> {
    /// The next keyed unit.
    fn u(&mut self) -> f64 {
        self.draws += 1;
        let [s, a, b] = self.seed;
        unit(fold(s, &[TAG, a, b, self.draws]))
    }

    fn between(&mut self, [lo, hi]: [f64; 2]) -> f64 {
        let u = self.u();
        run("sse.chance.even_in_log", &[lo, hi, u])
    }

    fn dir_at(&self, x: f64, y: f64) -> [f64; 3] {
        offset(self.dir, self.e, self.n, x, y, self.r)
    }

    fn ground(&mut self, x: f64, y: f64) -> f64 {
        let d = self.dir_at(x, y);
        self.land.at(d)
    }

    fn part(&mut self, kind: &'static str, at: &[[f64; 3]], half_m: f64, high_m: f64, open: bool) {
        let points = at
            .iter()
            .map(|&[x, y, z]| {
                let (lat_deg, lon_deg) = sphere::lat_lon(self.dir_at(x, y));
                PartPoint {
                    lat_deg,
                    lon_deg,
                    x_m: x,
                    y_m: y,
                    floor_m: z,
                }
            })
            .collect();
        let id = format!("{}.{}", self.id, self.parts.len());
        self.parts.push(Part {
            id,
            kind,
            points,
            half_m,
            high_m,
            open,
        });
    }

    /// Water down the last part made, from `top` at `(x, y)`.
    fn fall(&mut self, [x, y]: [f64; 2], top_m: f64) {
        let (lat_deg, lon_deg) = sphere::lat_lon(self.dir_at(x, y));
        let p = self.parts.last().expect("a pit was just made");
        self.falls.push(Fall {
            part: p.id.clone(),
            lat_deg,
            lon_deg,
            x_m: x,
            y_m: y,
            top_m,
            foot_m: p.points[0].floor_m,
        });
    }

    /// A way on from `(x, y)` about heading `az` that keeps rock over a
    /// passage of height `high` with its floor at `z`: the drawn heading, or
    /// the one nearest it with the most rock where that one comes out.
    // plumbing: tries headings round the drawn one until the land has room over the passage.
    fn heading(&mut self, [x, y, z]: [f64; 3], az: f64, len: f64, high: f64) -> f64 {
        let drawn = az + 1.6 * (self.u() - 0.5);
        let need = z + high + self.rule.roof_m;
        let mut best = (drawn, f64::NEG_INFINITY);
        for k in [0.0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4] {
            let a = drawn + k;
            let over = self.ground(x + len * m::cos(a), y + len * m::sin(a)) - need;
            if over >= 0.0 {
                return a;
            }
            if over > best.1 {
                best = (a, over);
            }
        }
        best.0
    }
}

/// The cave's hollows, from the way in to the sump.
// plumbing: lays the parts end to end; each size is drawn by the chance
// block between the rule's numbers.
fn shape(world: &GroundWorld, rule: &RecordRule, row: &Row, p: &Place) -> Option<RecordCave> {
    let atlas = world.atlas;
    let depth = rule.uses * (p.top_m - p.spring_m);
    let wide = (sse_core::sheet::G0 / world.gravity.max(1e-3)).min(rule.widest);
    let of = |r: [f64; 2]| [r[0] * wide, r[1] * wide];
    let pit_d = of(rule.pit_m);
    if depth < 2.0 * pit_d[0] {
        return None;
    }
    let (e, n) = frame(p.dir);
    let (la, lo) = sphere::lat_lon(p.dir);
    let bits = |v: f64| (v * 1.0e4) as i64 as u32;
    let mut b = Building {
        land: atlas.heights(atlas.level_for(rule.gallery_m[0])),
        rule,
        dir: p.dir,
        e,
        n,
        r: atlas.radius_m,
        seed: [atlas.place_seed(), bits(la), bits(lo)],
        draws: 0,
        id: format!("{}@{}", rule.id, rule.of),
        parts: vec![],
        falls: vec![],
    };
    let top = b.ground(0.0, 0.0);
    // The river passage's floor ends at the cave's deepest point.
    let river_drop = rule.river_grade * rule.river_m;
    let bottom = top - depth + river_drop;
    let great = rule.great_pit * depth;
    let mut az = m::TAU * b.u();
    let (mut x, mut y) = (0.0, 0.0);
    let pit_w = of(rule.pit_width_m);
    let gal_w = of(rule.gallery_width_m);
    // The way in: a shaft the stream drops into.
    let mut z = top - b.between(pit_d).min(0.5 * depth);
    let half = 0.5 * b.between(pit_w);
    b.part("way-in", &[[x, y, z]], half, top - z, true);
    b.fall([0.8 * half * m::cos(az), 0.8 * half * m::sin(az)], top);
    let (mut edge, mut pits, mut great_done) = (half, 1u32, false);
    let (mut deepest_pit, mut widest_hall) = (top - z, 0.0f64);
    while z > bottom + 1.0 && pits < 200 {
        // Along: out of this pit's foot, over the lip of the next.
        let w = b.between(gal_w);
        let high = 1.3 * w;
        let next_half = 0.5 * b.between(pit_w);
        let left = z - bottom;
        let is_great = !great_done && top - z > 0.35 * depth && left > great;
        let next_half = if is_great {
            1.6 * next_half.max(0.5 * pit_w[1])
        } else {
            next_half
        };
        let len = b.between(rule.gallery_m) + edge + next_half;
        az = b.heading([x, y, z], az, len, high);
        let side = b.u() < rule.side_chance;
        let (c, s) = (m::cos(az), m::sin(az));
        let fall = (rule.gallery_grade * len).min(0.3 * left);
        let bend = 0.25 * len * (b.u() - 0.5);
        let mid = [
            x + 0.5 * len * c - bend * s,
            y + 0.5 * len * s + bend * c,
            z - 0.5 * fall,
        ];
        let lip = len - 0.8 * next_half;
        b.part(
            "gallery",
            &[[x, y, z], mid, [x + lip * c, y + lip * s, z - fall]],
            0.5 * w,
            high,
            false,
        );
        if side {
            let turn = if b.u() < 0.5 { 1.25 } else { -1.25 };
            let sl = b.between(rule.gallery_m);
            let sw = 0.5 * w;
            let a = b.heading(mid, az + turn, sl, high);
            let end = [
                mid[0] + sl * m::cos(a),
                mid[1] + sl * m::sin(a),
                mid[2] + 0.3,
            ];
            b.part(
                "side-passage",
                &[[mid[0], mid[1], mid[2] + 0.3], end],
                0.5 * sw,
                1.3 * sw,
                false,
            );
            let hw = b.between(of(rule.hall_m)) * 0.5;
            b.part("hall", &[end], 0.5 * hw, 0.5 * hw, false);
            widest_hall = widest_hall.max(hw);
        }
        // Down: the pit, and a hall round its foot now and then.
        x += len * c;
        y += len * s;
        let lip_m = z - fall;
        let left = lip_m - bottom;
        let mut down = if is_great {
            great.min(left)
        } else {
            b.between(pit_d).min(left)
        };
        if left - down < 0.5 * pit_d[0] {
            down = left;
        }
        z = lip_m - down;
        // A pit's arch closes over the gallery that feeds it.
        b.part(
            if is_great { "great-pit" } else { "pit" },
            &[[x, y, z]],
            next_half,
            (down + high) / 0.9,
            false,
        );
        b.fall([x - 0.72 * next_half * c, y - 0.72 * next_half * s], lip_m);
        great_done |= is_great;
        pits += 1;
        deepest_pit = deepest_pit.max(down);
        edge = next_half;
        if is_great || pits.is_multiple_of(rule.hall_every) {
            let hw = b.between(of(rule.hall_m)).min(2.0 * down);
            let off = 0.25 * hw;
            b.part(
                "hall",
                &[[x + off * c, y + off * s, z]],
                0.5 * hw,
                (0.4 * hw).min(0.7 * down),
                false,
            );
            widest_hall = widest_hall.max(hw);
            edge = 0.75 * hw;
        }
    }
    // The river passage, and the hall where the water goes under.
    let w = rule.river_width_m * wide;
    let high = 0.9 * w;
    let hw = rule.great_hall_m * wide;
    let steps = 4;
    let mut line = vec![[x, y, z]];
    for k in 0..steps {
        let len = rule.river_m / steps as f64;
        az = b.heading([x, y, z], az, len, high);
        x += len * m::cos(az);
        y += len * m::sin(az);
        z = bottom - river_drop * (k + 1) as f64 / steps as f64;
        line.push([x, y, z]);
    }
    b.part("river-passage", &line, 0.5 * w, high, false);
    let on = 0.4 * hw;
    b.part(
        "great-hall",
        &[[x + on * m::cos(az), y + on * m::sin(az), z]],
        0.5 * hw,
        0.4 * hw,
        false,
    );
    widest_hall = widest_hall.max(hw);
    let length_m = b
        .parts
        .iter()
        .flat_map(|p| p.points.windows(2))
        .map(|q| {
            m::hypot(
                m::hypot(q[1].x_m - q[0].x_m, q[1].y_m - q[0].y_m),
                q[1].floor_m - q[0].floor_m,
            )
        })
        .sum();
    let depth_m = top - z;
    let rock = row
        .passage
        .as_ref()
        .and_then(|r| r.rock.clone())
        .or_else(|| MATERIALS.get(p.material as usize).map(|x| (*x).to_string()))
        .unwrap_or_else(|| "rock".into());
    let stream = p.rain_m_s * rule.catchment_km2 * 1.0e6;
    let liquid = world.liquid.clone();
    let cause = format!(
        "{}. Here it sinks at {:.0} m, and the lowest ground within {:.0} km is at {:.0} m: the greatest drop found in ground where such caves form. The cave goes {:.0} m down by {} pits, the deepest {:.0} m; its widest hall is {:.0} m across. It is the one deepest of about {} caves of its kind, so nothing about it is usual.",
        rule.why,
        top,
        rule.reach_m / 1000.0,
        p.spring_m,
        depth_m,
        pits,
        deepest_pit,
        widest_hall,
        about(p.caves),
    );
    Some(RecordCave {
        id: b.id,
        record: rule.id.clone(),
        name: rule.name.clone(),
        rock,
        lat_deg: la,
        lon_deg: lo,
        ground_m: top,
        depth_m,
        length_m,
        deepest_pit_m: deepest_pit,
        widest_hall_m: widest_hall,
        one_in: p.caves,
        stream_m3_s: stream,
        liquid,
        beds: p.beds,
        parts: b.parts,
        falls: b.falls,
        lamp_lux: rule.lamp_lux,
        lamp_k: rule.lamp_k,
        cause,
    })
}

/// A count as words say it: two figures, with its thousands marked.
// plumbing: rounds a number for a sentence.
fn about(n: f64) -> String {
    let step = m::pow(10.0, (m::floor(m::log10(n.max(1.0))) - 1.0).max(0.0));
    let whole = ((n / step).round() * step).max(1.0) as u64;
    let t = whole.to_string();
    let mut out = String::new();
    for (i, c) in t.chars().enumerate() {
        if i > 0 && (t.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    out
}
