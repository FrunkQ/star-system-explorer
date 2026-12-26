//! Measured heights of real worlds (track L7, "real ground").
//!
//! A real world's pack may name an elevation map that space missions measured (Mars's MOLA, the Moon's LOLA,
//! MESSENGER's Mercury, Magellan's Venus, Earth's SRTM and ETOPO1). `scripts/build-real-ground.py` samples it onto
//! the atlas's own cube-sphere grid, one file per level, each level stored as its difference from the level above
//! (see that script for the byte layout). Here the files are decoded, exactly and in whole numbers, and read back
//! at any direction.
//!
//! A measured world's height is the measured level at the asked level, as long as the data reaches; finer than the
//! data, the atlas adds its generated detail only at the wavelengths the data cannot resolve, so the ground below
//! the data is generated fill and is labelled so. Nothing else is special: the same tiles, slopes, landing
//! verdicts and pictures read it. Generated worlds never touch this path.

use crate::atlas::face_of;
use std::collections::BTreeMap;

/// The file format this decoder reads.
pub const MAGIC: &[u8; 4] = b"SRG1";

/// One decoded level: every tile's heights in whole metres, with a one-sample border.
#[derive(Clone, Debug)]
pub struct Level {
    pub level: u8,
    pub samples: u32,
    /// Metres per stored step at this level.
    pub quantum: i32,
    tiles: BTreeMap<(u8, u32, u32), Vec<i32>>,
    /// Per tile, the root mean square slope of the measured ground in blocks of [`BLOCK`] samples, metres per
    /// sample: how steep this place's ground is at the map's scale (Himalaya steep, plains flat).
    slope: BTreeMap<(u8, u32, u32), Vec<f32>>,
}

/// Samples along a roughness block.
pub const BLOCK: u32 = 8;

impl Level {
    /// The heights of one tile, (samples + 2)² rows from y = -1, or None when the file does not hold it.
    pub fn tile(&self, face: u8, x: u32, y: u32) -> Option<&[i32]> {
        self.tiles.get(&(face, x, y)).map(Vec::as_slice)
    }

    pub fn tile_count(&self) -> usize {
        self.tiles.len()
    }

    /// The total of every decoded height (the packing script writes the same total).
    pub fn sum(&self) -> i64 {
        self.tiles.values().flatten().map(|&h| h as i64).sum()
    }
}

fn u16_at(b: &[u8], i: usize) -> Result<u16, String> {
    b.get(i..i + 2)
        .map(|s| u16::from_le_bytes([s[0], s[1]]))
        .ok_or_else(|| "measured heights: file ends early".to_string())
}

fn u32_at(b: &[u8], i: usize) -> Result<u32, String> {
    b.get(i..i + 4)
        .map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
        .ok_or_else(|| "measured heights: file ends early".to_string())
}

/// A child tile's heights spread out from its parent's (both with borders) by the 9-3-3-1 rule, in whole metres,
/// exactly as the packing script predicts them. `ox`, `oy` are the child's offset in the parent's child space
/// (0 or `samples`).
pub fn predict(parent: &[i32], samples: u32, ox: u32, oy: u32) -> Vec<i32> {
    let s = samples as i64;
    let w = (s + 2) as usize;
    // 1-D taps for child index c in -1..=s: (low parent index with border, weight low, weight high).
    let taps = |o: i64| -> Vec<(usize, i64, i64)> {
        (-1..=s)
            .map(|c| {
                let g = o + c;
                let k = g.div_euclid(2);
                let even = g.rem_euclid(2) == 0;
                let lo = if even { k - 1 } else { k };
                let wl = if even { 1 } else { 3 };
                ((lo + 1) as usize, wl, 4 - wl)
            })
            .collect()
    };
    let (ty, tx) = (taps(oy as i64), taps(ox as i64));
    let p = |r: usize, c: usize| parent[r * w + c] as i64;
    let mut out = Vec::with_capacity(w * w);
    for &(ry, wyl, wyh) in &ty {
        for &(rx, wxl, wxh) in &tx {
            let a = p(ry, rx) * wyl * wxl
                + p(ry, rx + 1) * wyl * wxh
                + p(ry + 1, rx) * wyh * wxl
                + p(ry + 1, rx + 1) * wyh * wxh;
            out.push(((a + 8) >> 4) as i32);
        }
    }
    out
}

/// Decode one level file, given its parent level (None for level 0, whose parent is flat ground).
///
/// # Errors
/// When the bytes are not a level file, or a tile's parent is missing.
pub fn decode_level(bytes: &[u8], parent: Option<&Level>) -> Result<Level, String> {
    if bytes.get(0..4) != Some(MAGIC.as_slice()) {
        return Err("measured heights: not an SRG1 file".into());
    }
    if bytes.get(4) != Some(&1) {
        return Err("measured heights: unknown version".into());
    }
    let level = *bytes.get(5).ok_or("measured heights: file ends early")?;
    let samples = u16_at(bytes, 6)? as u32;
    let quantum = u16_at(bytes, 8)? as i32;
    let count = u32_at(bytes, 10)? as usize;
    if samples == 0 || quantum == 0 {
        return Err("measured heights: empty grid".into());
    }
    match (level, parent) {
        (0, None) => {}
        (l, Some(p)) if p.level + 1 == l && p.samples == samples => {}
        _ => {
            return Err(format!(
                "measured heights: level {level} needs its parent level"
            ))
        }
    }
    let w = (samples + 2) as usize;
    let n = w * w;
    let mut at = 14 + count * 10;
    let mut tiles = BTreeMap::new();
    let mut slope = BTreeMap::new();
    for k in 0..count {
        let e = 14 + k * 10;
        let face = *bytes.get(e).ok_or("measured heights: file ends early")?;
        let x = u16_at(bytes, e + 2)? as u32;
        let y = u16_at(bytes, e + 4)? as u32;
        let len = u32_at(bytes, e + 6)? as usize;
        let blob = bytes
            .get(at..at + len)
            .ok_or("measured heights: file ends early")?;
        at += len;
        let raw = miniz_oxide::inflate::decompress_to_vec_zlib(blob)
            .map_err(|e| format!("measured heights: tile {face}/{x}/{y}: {e:?}"))?;
        if raw.len() != 2 * n {
            return Err(format!(
                "measured heights: tile {face}/{x}/{y} has the wrong size"
            ));
        }
        let pred = match parent {
            None => vec![0; n],
            Some(p) => {
                let pt = p.tile(face, x / 2, y / 2).ok_or_else(|| {
                    format!("measured heights: no parent for tile {face}/{x}/{y}")
                })?;
                predict(pt, samples, (x % 2) * samples, (y % 2) * samples)
            }
        };
        let steps: Vec<i32> = (0..n)
            .map(|i| {
                let z = u16::from_le_bytes([raw[i], raw[n + i]]) as i32;
                (z >> 1) ^ -(z & 1)
            })
            .collect();
        let hs: Vec<i32> = (0..n).map(|i| pred[i] + steps[i] * quantum).collect();
        slope.insert((face, x, y), block_slope(&hs, samples, quantum));
        tiles.insert((face, x, y), hs);
    }
    Ok(Level {
        level,
        samples,
        quantum,
        tiles,
        slope,
    })
}

/// Root mean square of a tile's residuals (steps of `quantum`) in blocks of [`BLOCK`] samples, inside the border.
// plumbing: how rough measured heights are, by statistics.
fn block_slope(hs: &[i32], samples: u32, quantum: i32) -> Vec<f32> {
    // Rounding to whole steps adds q²/12 to the mean square slope (two axes of a central difference); taken off.
    // The block's mean tilt is taken off too: a broad even slope (Mars's northern plains fall gently for thousands of
    // kilometres) hides no rough ground; how much the slope varies does.
    let noise = (quantum as f64) * (quantum as f64) / 12.0;
    let w = (samples + 2) as usize;
    let nb = samples.div_ceil(BLOCK) as usize;
    let mut out = vec![0.0f32; nb * nb];
    for by in 0..nb {
        for bx in 0..nb {
            let mut g = vec![];
            for j in by * BLOCK as usize..((by + 1) * BLOCK as usize).min(samples as usize) {
                for i in bx * BLOCK as usize..((bx + 1) * BLOCK as usize).min(samples as usize) {
                    let c = (j + 1) * w + i + 1;
                    let gx = (hs[c + 1] - hs[c - 1]) as f64 * 0.5;
                    let gy = (hs[c + w] - hs[c - w]) as f64 * 0.5;
                    g.push((gx, gy));
                }
            }
            let n = g.len().max(1) as f64;
            let (mx, my) = g.iter().fold((0.0, 0.0), |(a, b), (x, y)| (a + x, b + y));
            let (mx, my) = (mx / n, my / n);
            let var = g
                .iter()
                .map(|(x, y)| (x - mx) * (x - mx) + (y - my) * (y - my))
                .sum::<f64>()
                / n;
            out[by * nb + bx] = sse_core::math::sqrt((var - noise).max(0.0)) as f32;
        }
    }
    out
}

/// A real world's measured heights: where they come from and every level held, coarsest first.
#[derive(Clone, Debug)]
pub struct Measured {
    /// The world's id in the measured-heights table (`mars`).
    pub world: String,
    /// The pack's id for the data set (`mars-mola-463m`).
    pub source: String,
    /// The measurement's own spacing, metres (finer levels than this are oversampled).
    pub data_spacing_m: f64,
    /// The 90th percentile of the finest level's block slopes (metres per sample): the world's roughest ground,
    /// which carries the generated crater population in full (see [`Measured::crater_share`]).
    rough_slope: f64,
    levels: Vec<Level>,
    /// The finest level held over the whole world; finer levels (detail tiles) hold only some places.
    full_top: u8,
    /// The detail tiles' own measurement spacing, metres (their source is finer than the globe's).
    detail_spacing_m: f64,
    /// Where the detail tiles are read (L7b): the area's centre, and the cosines of its inner radius (detail in full)
    /// and outer radius (the globe again); between them the atlas blends the two. None: no detail.
    detail_area: Option<([f64; 3], f64, f64)>,
    /// Where the world's lava plains lie (its named plains units, `LavaPlains`), each a direction and the cosine of
    /// its radius; empty where the table names none.
    plains: Vec<([f64; 3], f64)>,
    plains_rule: Option<LavaPlains>,
    /// The measured ice sheet's thickness on the same grid, level 0 first (`ice_files`); empty without one.
    ice: Vec<Level>,
    /// Where the ice floats: the measured ice shelves' share of each sample, per mille, on the same grid
    /// (`shelf_files`); empty without one.
    shelf: Vec<Level>,
}

/// L7: a real world's lava plains (the Moon's maria, Mercury's smooth plains). The map's heights carry no rock, and
/// the generated plains wider than the map resolves are dropped, so without this the real maria drew with the
/// highlands' tone. Plains are the ground inside a named unit of these IAU terms (a circle of the Gazetteer's
/// diameter about its centre) that is smoother than `smoother_than` of the world's roughest ground: the circles
/// overreach a mare's ragged shore, the smoothness finds it (fudge row L7-plains).
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct LavaPlains {
    /// The IAU descriptor terms (lower case, as the names file holds them) whose units are lava plains here.
    pub terms: Vec<String>,
    /// Share of the world's roughest ground's block slope (its 90th percentile) below which ground in a unit is
    /// plains.
    pub smoother_than: f64,
    /// When the plains last erupted, Myr after the world formed (their surface age).
    pub formed_myr: f64,
    /// The radius the Gazetteer's diameters are measured on, km.
    pub radius_km: f64,
    #[serde(default)]
    pub why: String,
}

/// L7: how generated ground fills in finer than a measured map. Each fill octave's root mean square height is
/// `slope_gain` x the map's local slope x the octave's wavelength, shrinking finer by the wavelength to the power
/// `hurst`. Calibrated on Earth (see the table's `why`); fudge row L7-fill.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct FillRule {
    pub slope_gain: f64,
    /// Wavelength above which what the map misses stops growing, m.
    pub corner_m: f64,
    pub hurst: f64,
    /// How far steep ground's fill is folded into sharp crests, 0 to 1.
    #[serde(default)]
    pub ridge: f64,
    #[serde(default)]
    pub why: String,
}

impl Default for FillRule {
    fn default() -> Self {
        FillRule {
            slope_gain: 1.0,
            corner_m: 3000.0,
            hurst: 1.0,
            ridge: 0.0,
            why: String::new(),
        }
    }
}

impl Measured {
    /// Decode a chain of level files, level 0 first.
    ///
    /// # Errors
    /// When a file is not the next level of the chain.
    pub fn decode(source: &str, data_spacing_m: f64, files: &[&[u8]]) -> Result<Measured, String> {
        let mut levels: Vec<Level> = vec![];
        for f in files {
            let l = decode_level(f, levels.last())?;
            levels.push(l);
        }
        if levels.is_empty() {
            return Err("measured heights: no levels".into());
        }
        let mut all: Vec<f32> = levels
            .last()
            .map(|l| l.slope.values().flatten().copied().collect())
            .unwrap_or_default();
        all.sort_by(f32::total_cmp);
        let rough_slope = all.get(all.len() * 9 / 10).copied().unwrap_or(0.0) as f64;
        Ok(Measured {
            world: String::new(),
            source: source.to_string(),
            data_spacing_m,
            rough_slope,
            full_top: (levels.len() - 1) as u8,
            detail_spacing_m: data_spacing_m,
            detail_area: None,
            levels,
            plains: vec![],
            plains_rule: None,
            ice: vec![],
            shelf: vec![],
        })
    }

    /// The finest level held over the whole world (detail tiles finer than it hold only some places:
    /// [`Measured::top_at`]).
    pub fn top(&self) -> u8 {
        self.full_top
    }

    /// Add detail levels (L7b): sparse levels finer than the globe's, each tile with its parent chain, measured
    /// `spacing_m` apart at their source.
    ///
    /// # Errors
    /// When a file is not the next level of the chain or a tile's parent is missing.
    // plumbing: the edges of a detail area on the sphere.
    pub fn with_detail(
        mut self,
        files: &[&[u8]],
        spacing_m: f64,
        area: Option<&DetailArea>,
    ) -> Result<Measured, String> {
        if files.is_empty() {
            return Ok(self);
        }
        let a = area.ok_or("measured heights: detail files without a detail area")?;
        for f in files {
            let l = decode_level(f, self.levels.last())?;
            self.levels.push(l);
        }
        self.detail_spacing_m = spacing_m;
        let (la, lo) = (a.lat_deg.to_radians(), a.lon_deg.to_radians());
        let c = [
            sse_core::math::cos(la) * sse_core::math::cos(lo),
            sse_core::math::cos(la) * sse_core::math::sin(lo),
            sse_core::math::sin(la),
        ];
        let r = a.radius_m;
        self.detail_area = Some((
            c,
            sse_core::math::cos(a.inner_m / r),
            sse_core::math::cos(a.outer_m / r),
        ));
        Ok(self)
    }

    /// L7b: how much of the detail tiles a direction takes, 0 to 1: all of it inside the detail area's inner
    /// radius, none past its outer, a smooth step between (where the atlas blends the detail into the globe, so
    /// the patch has no edge). 0 on a world without detail.
    pub fn detail_weight(&self, d: [f64; 3]) -> f64 {
        let Some((c, ci, co)) = self.detail_area else {
            return 0.0;
        };
        let dot = c[0] * d[0] + c[1] * d[1] + c[2] * d[2];
        let t = ((dot - co) / (ci - co)).clamp(0.0, 1.0);
        t * t * (3.0 - 2.0 * t)
    }

    /// The finest level whose tile holds a direction: the globe's top, or deeper where detail tiles reach inside
    /// the detail area.
    pub fn top_at(&self, d: [f64; 3]) -> u8 {
        if self.detail_weight(d) <= 0.0 {
            return self.full_top;
        }
        for l in self.levels.iter().rev() {
            if l.level <= self.full_top {
                break;
            }
            let (f, x, y) = tile_of(l, d);
            if l.tile(f, x, y).is_some() {
                return l.level;
            }
        }
        self.full_top
    }

    /// The measurement's own spacing at a level, metres: the detail tiles' source past the globe's top.
    pub fn data_spacing_at(&self, level: u8) -> f64 {
        if level > self.full_top {
            self.detail_spacing_m
        } else {
            self.data_spacing_m
        }
    }

    pub fn level(&self, l: u8) -> Option<&Level> {
        self.levels.get(l as usize)
    }

    /// The measured height at a direction, metres, read from level `level` (capped at the finest held),
    /// bilinear between that level's sample centres. At a sample centre of that level it is the stored value.
    /// On a world with a measured ice sheet (Earth) this is the grounded ice's surface: the bedrock plus the ice
    /// on it ([`Measured::bed_height`] and [`Measured::ice_m`] read the two apart). Where the ice floats (an ice
    /// shelf, [`Measured::ice_floats`]) the ground is the sea floor under it: the sea is open to the climate, which
    /// freezes it as it would any polar sea.
    pub fn height(&self, d: [f64; 3], level: u8) -> f64 {
        let bed = self.bed_height(d, level);
        let ice = self.ice_m(d, level);
        if self.floats_at(d, level, bed, ice) {
            bed
        } else {
            bed + ice
        }
    }

    /// Whether the measured ice at a direction floats: it is too thin for its weight to reach the sea floor
    /// (an ice shelf, such as the Ross or Ronne).
    pub fn ice_floats(&self, d: [f64; 3], level: u8) -> bool {
        self.floats_at(d, level, self.bed_height(d, level), self.ice_m(d, level))
    }

    /// Whether ice this thick over this bedrock floats here: inside the measured ice shelves where the world has
    /// their outlines (`shelf_files`), else where its weight is less than the sea it would displace.
    fn floats_at(&self, d: [f64; 3], level: u8, bed_m: f64, ice_m: f64) -> bool {
        if ice_m <= 0.0 {
            return false;
        }
        match self.shelf.last() {
            Some(top) => sample(&self.shelf, top.level, d, level) >= SHELF_HALF,
            None => floats(bed_m, ice_m),
        }
    }

    /// The grounded ice sheet's thickness at a direction, metres: 0 where there is none or it floats.
    pub fn grounded_ice_m(&self, d: [f64; 3], level: u8) -> f64 {
        let ice = self.ice_m(d, level);
        if self.floats_at(d, level, self.bed_height(d, level), ice) {
            0.0
        } else {
            ice
        }
    }

    /// The measured bedrock at a direction, metres (the ground under any ice sheet), as [`Measured::height`].
    pub fn bed_height(&self, d: [f64; 3], level: u8) -> f64 {
        sample(&self.levels, self.top_at(d), d, level)
    }

    /// The ice map's level `l`, if it has one.
    pub fn ice_level(&self, l: u8) -> Option<&Level> {
        self.ice.get(l as usize)
    }

    /// The ice shelf map's level `l`, if it has one.
    pub fn shelf_level(&self, l: u8) -> Option<&Level> {
        self.shelf.get(l as usize)
    }

    /// The measured ice sheet's thickness at a direction, metres (0 where there is none, or no ice map), read at
    /// `level` capped at the ice map's finest.
    pub fn ice_m(&self, d: [f64; 3], level: u8) -> f64 {
        match self.ice.last() {
            None => 0.0,
            Some(top) => sample(&self.ice, top.level, d, level).max(0.0),
        }
    }
}

/// Half of a shelf sample's area, per mille: past it, the ground there is the shelf's.
const SHELF_HALF: f64 = 500.0;

/// Glacier ice over sea water (Cuffey and Paterson 2010: ice 917, sea water 1028 kg/m^3).
const ICE_OVER_SEA: f64 = 917.0 / 1028.0;

/// Whether ice this thick over ground this high floats: its weight is less than the sea water it would displace
/// down to the floor. The map's "surface minus bed" under a shelf also counts the water beneath it, so a shelf's
/// thickness reads high; the test still holds, as a shelf's ice surface stands only a tenth of its thickness above
/// the sea while the floor lies hundreds of metres down.
fn floats(bed_m: f64, ice_m: f64) -> bool {
    ice_m > 0.0 && bed_m < 0.0 && ice_m * ICE_OVER_SEA < -bed_m
}

/// A chain of levels read at a direction, metres, from level `level` capped at `top`: bicubic between the level's
/// sample centres, passing through each.
fn sample(levels: &[Level], top: u8, d: [f64; 3], level: u8) -> f64 {
    {
        let lv = &levels[(level.min(top)) as usize];
        let s = lv.samples as f64;
        let n = (1u64 << lv.level) as f64 * s;
        let (f, u, v) = face_of(d);
        let ci = (u + 1.0) * 0.5 * n - 0.5;
        let cj = (v + 1.0) * 0.5 * n - 0.5;
        let last = (1u64 << lv.level) as f64 - 1.0;
        let tx = sse_core::math::floor(ci / s).clamp(0.0, last);
        let ty = sse_core::math::floor(cj / s).clamp(0.0, last);
        let Some(t) = lv.tile(f, tx as u32, ty as u32) else {
            return 0.0;
        };
        // Local position with the border: -0.5..s-0.5 maps to 0.5..s+0.5.
        let li = (ci - tx * s + 1.0).clamp(0.0, s + 1.0);
        let lj = (cj - ty * s + 1.0).clamp(0.0, s + 1.0);
        let (i0, j0) = (
            sse_core::math::floor(li).min(s),
            sse_core::math::floor(lj).min(s),
        );
        let (fx, fy) = (li - i0, lj - j0);
        let w = lv.samples as usize + 2;
        let last = s + 1.0;
        // Catmull-Rom across a 4 x 4 neighbourhood (clamped to the tile and its border): it passes through every
        // sample and keeps slopes continuous between them, so coarse data shades smoothly instead of in facets.
        let at = |i: f64, j: f64| {
            t[j.clamp(0.0, last) as usize * w + i.clamp(0.0, last) as usize] as f64
        };
        let cr = |p0: f64, p1: f64, p2: f64, p3: f64, x: f64| {
            p1 + 0.5
                * x
                * (p2 - p0
                    + x * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3 + x * (3.0 * (p1 - p2) + p3 - p0)))
        };
        let row = |j: f64| {
            cr(
                at(i0 - 1.0, j),
                at(i0, j),
                at(i0 + 1.0, j),
                at(i0 + 2.0, j),
                fx,
            )
        };
        cr(row(j0 - 1.0), row(j0), row(j0 + 1.0), row(j0 + 2.0), fy)
    }
}

impl Measured {
    /// L7: the share of the generated craters too small for the map that a place keeps, 0 to 1: as rough as the
    /// measured ground is here against the world's roughest ground. Young smooth plains (Utopia, the maria) keep few,
    /// old rough highlands all; the map's own roughness stands in for the surface age the real world's map does not
    /// carry (fudge L7-craters).
    pub fn crater_share(&self, d: [f64; 3]) -> f64 {
        if self.rough_slope <= 0.0 {
            return 1.0;
        }
        (self.slope_at(d) / self.rough_slope).clamp(0.0, 1.0)
    }

    /// L7: when the lava plains at a direction erupted (Myr after the world formed), if the point is on them.
    pub fn lava_plains_at(&self, d: [f64; 3]) -> Option<f64> {
        let rule = self.plains_rule.as_ref()?;
        let inside = self
            .plains
            .iter()
            .any(|(c, cos)| c[0] * d[0] + c[1] * d[1] + c[2] * d[2] >= *cos);
        (inside && self.slope_at(d) < rule.smoother_than * self.rough_slope)
            .then_some(rule.formed_myr)
    }

    /// The measured ground's root mean square slope at a direction at the finest level held, metres per sample of
    /// that level, bilinear between its blocks.
    pub fn slope_at(&self, d: [f64; 3]) -> f64 {
        self.slope_at_level(d, self.top_at(d))
    }

    /// The measured ground's root mean square slope at a direction at one level (capped at the finest held there),
    /// metres per sample of that level.
    pub fn slope_at_level(&self, d: [f64; 3], level: u8) -> f64 {
        let lv = &self.levels[level.min(self.top_at(d)) as usize];
        let s = lv.samples as f64;
        let n = (1u64 << lv.level) as f64 * s;
        let (f, u, v) = face_of(d);
        let ci = (u + 1.0) * 0.5 * n - 0.5;
        let cj = (v + 1.0) * 0.5 * n - 0.5;
        let last = (1u64 << lv.level) as f64 - 1.0;
        let tx = sse_core::math::floor(ci / s).clamp(0.0, last);
        let ty = sse_core::math::floor(cj / s).clamp(0.0, last);
        let Some(r) = lv.slope.get(&(f, tx as u32, ty as u32)) else {
            return 0.0;
        };
        let b = BLOCK as f64;
        let nb = (lv.samples.div_ceil(BLOCK)) as f64;
        let bi = ((ci - tx * s) / b - 0.5).clamp(0.0, nb - 1.0);
        let bj = ((cj - ty * s) / b - 0.5).clamp(0.0, nb - 1.0);
        let (i0, j0) = (sse_core::math::floor(bi), sse_core::math::floor(bj));
        let (i1, j1) = ((i0 + 1.0).min(nb - 1.0), (j0 + 1.0).min(nb - 1.0));
        let (fx, fy) = (bi - i0, bj - j0);
        let at = |i: f64, j: f64| r[(j * nb + i) as usize] as f64;
        let h0 = at(i0, j0) + (at(i1, j0) - at(i0, j0)) * fx;
        let h1 = at(i0, j1) + (at(i1, j1) - at(i0, j1)) * fx;
        h0 + (h1 - h0) * fy
    }
}

/// The tile of a level holding a direction.
fn tile_of(lv: &Level, d: [f64; 3]) -> (u8, u32, u32) {
    let s = lv.samples as f64;
    let n = (1u64 << lv.level) as f64 * s;
    let (f, u, v) = face_of(d);
    let last = (1u64 << lv.level) as f64 - 1.0;
    let tx = sse_core::math::floor(((u + 1.0) * 0.5 * n - 0.5) / s).clamp(0.0, last);
    let ty = sse_core::math::floor(((v + 1.0) * 0.5 * n - 0.5) / s).clamp(0.0, last);
    (f, tx as u32, ty as u32)
}

/// L7b: the round area a world's detail tiles are read in: in full inside `inner_m` of the centre, blended into the
/// globe out to `outer_m` (the packing script packs every tile that meets `outer_m`), distances along the ground of
/// a sphere of `radius_m`.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct DetailArea {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub inner_m: f64,
    pub outer_m: f64,
    pub radius_m: f64,
}

/// A world's entry in a pack's measured-heights table (`packs/base-sol/ground/ground.json`).
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct GroundEntry {
    /// Data set id, the `src` of the world's `surface.heights` fact.
    pub source: String,
    pub data_spacing_m: f64,
    /// Level files, level 0 first, as on-demand built-in paths.
    pub files: Vec<String>,
    /// Where the heights are measured from (sea level, the areoid, a sphere).
    #[serde(default)]
    pub datum: String,
    /// The map the levels were made from.
    #[serde(default)]
    pub made_from: String,
    /// The packing script's total of every decoded height, per level (the decoding check).
    #[serde(default)]
    pub sums: Vec<i64>,
    /// This world's own fill gain, where its finer source data fitted one (fudge L7-fill); else the table's.
    #[serde(default)]
    pub fill_gain: Option<f64>,
    /// Detail tiles (L7b): sparse levels finer than the globe's, level files coarsest first, holding only the places
    /// listed in `detail_made_from`; empty where the world has none.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub detail_files: Vec<String>,
    /// The detail tiles' source spacing, metres.
    #[serde(default)]
    pub detail_spacing_m: f64,
    /// Where the detail tiles come from and which places they hold.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub detail_made_from: String,
    /// The packing script's total of every decoded detail height, per level (the decoding check).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub detail_sums: Vec<i64>,
    /// Where the detail tiles are read; needed with `detail_files`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail_area: Option<DetailArea>,
    /// Where its lava plains lie, from its IAU names (needs `names`); None where it has none or they are not
    /// told apart.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lava_plains: Option<LavaPlains>,
    /// The ice sheet's thickness on the same grid, level files level 0 first, as on-demand built-in paths: the
    /// heights are bedrock and the ground is the ice's surface on it. Empty where the map has no ice under it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ice_files: Vec<String>,
    /// Where the ice map comes from.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub ice_made_from: String,
    /// The packing script's total of every decoded ice thickness, per level (the decoding check).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ice_sums: Vec<i64>,
    /// Where the ice floats (ice shelves' share of each sample, per mille), level files level 0 first. The heights'
    /// and the ice map's sea floors come from different surveys, so the weight rule alone misplaces the grounding
    /// line by tens of kilometres; measured outlines place it. Empty: the weight rule.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub shelf_files: Vec<String>,
    /// Where the shelf outlines come from.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub shelf_made_from: String,
    /// The packing script's total of every decoded shelf share, per level.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub shelf_sums: Vec<i64>,
    /// The world's IAU place names (`scripts/build-iau-names.py`), an on-demand path; None where the IAU names
    /// nothing (Earth's places are not the IAU's to name).
    #[serde(default)]
    pub names: Option<String>,
}

/// One IAU-named feature: the Gazetteer's id, the name, the descriptor term (crater, mons, vallis...), where it
/// is (east longitude) and how wide.
#[derive(Clone, Debug, PartialEq)]
pub struct RealName {
    pub id: u64,
    pub name: String,
    /// The register's own kind where the table's `kinds` maps the IAU descriptor to one (`planitia` to `plains`,
    /// so landing, maps and walks read real plains as plains), else the descriptor itself.
    pub kind: String,
    /// The IAU descriptor term (`planitia`, `mons`, `crater`).
    pub term: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub diameter_km: f64,
}

/// A world's IAU names by its id in the table, read once and shared; empty where it has none.
///
/// # Errors
/// As [`load`].
pub fn names(id: &str) -> Result<std::sync::Arc<Vec<RealName>>, Need> {
    static DONE: std::sync::OnceLock<
        std::sync::Mutex<BTreeMap<String, std::sync::Arc<Vec<RealName>>>>,
    > = std::sync::OnceLock::new();
    let done = DONE.get_or_init(|| std::sync::Mutex::new(BTreeMap::new()));
    if let Some(m) = done.lock().ok().and_then(|d| d.get(id).cloned()) {
        return Ok(m);
    }
    let t = table();
    let e = t
        .worlds
        .get(id)
        .ok_or_else(|| Need::Bad(format!("no measured heights called {id}")))?;
    let list = match &e.names {
        None => vec![],
        Some(p) => {
            let b = sse_builtin::bytes(p).ok_or_else(|| Need::Missing(vec![p.clone()]))?;
            let doc: serde_json::Value =
                sse_core::json::from_bytes(b).map_err(|e| Need::Bad(format!("{p}: {e}")))?;
            doc["rows"]
                .as_array()
                .ok_or_else(|| Need::Bad(format!("{p}: no rows")))?
                .iter()
                .filter_map(|r| {
                    Some(RealName {
                        id: r.get(0)?.as_u64()?,
                        name: r.get(1)?.as_str()?.to_string(),
                        kind: {
                            let term = r.get(2)?.as_str()?;
                            t.kinds
                                .get(term)
                                .cloned()
                                .unwrap_or_else(|| term.to_string())
                        },
                        term: r.get(2)?.as_str()?.to_string(),
                        lat_deg: r.get(3)?.as_f64()?,
                        lon_deg: r.get(4)?.as_f64()?,
                        diameter_km: r.get(5)?.as_f64()?,
                    })
                })
                .collect()
        }
    };
    let m = std::sync::Arc::new(list);
    if let Ok(mut d) = done.lock() {
        d.insert(id.to_string(), m.clone());
    }
    Ok(m)
}

/// The table: world id (the body's `surface.heights` value) to its entry.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct GroundTable {
    pub format: String,
    #[serde(default)]
    pub about: String,
    pub fill: FillRule,
    /// IAU descriptor term to the register's own feature kind, where one fits.
    #[serde(default)]
    pub kinds: BTreeMap<String, String>,
    pub worlds: BTreeMap<String, GroundEntry>,
}

/// SD3: the measured-ground table through the settings door (key `real_ground`, floor the built-in file
/// `base-sol/ground/ground.json`).
impl sse_physics::Settings for GroundTable {
    const KEY: &'static str = "real_ground";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("real_ground"))
            .ok_or("no pack provides a measured-ground table")?;
        let text = serde_json::to_string(v).map_err(|e| format!("measured-ground table: {e}"))?;
        sse_core::json::from_text(&text).map_err(|e| format!("measured-ground table: {e}"))
    }
}

/// The table in force (the settings door): the stack's `real_ground` block where a pack provides one, else the
/// built-in file. Parsed once per physics.
pub fn table() -> std::sync::Arc<GroundTable> {
    sse_physics::read::<GroundTable>()
}

/// A world's measured heights by its id in the table, decoded once and shared; Err with the on-demand files still
/// missing (the browser kernel fetches them and asks again), or why the id is unknown.
///
/// # Errors
/// `Missing` while a file is not held; `Bad` when the id or a file is wrong.
// plumbing: reads measured heights and the circles of named plains from
// files.
pub fn load(id: &str) -> Result<std::sync::Arc<Measured>, Need> {
    static DONE: std::sync::OnceLock<std::sync::Mutex<BTreeMap<String, std::sync::Arc<Measured>>>> =
        std::sync::OnceLock::new();
    let done = DONE.get_or_init(|| std::sync::Mutex::new(BTreeMap::new()));
    if let Some(m) = done.lock().ok().and_then(|d| d.get(id).cloned()) {
        return Ok(m);
    }
    let t = table();
    let e = t
        .worlds
        .get(id)
        .ok_or_else(|| Need::Bad(format!("no measured heights called {id}")))?;
    let mut files = vec![];
    let mut missing = vec![];
    for p in &e.files {
        match sse_builtin::bytes(p) {
            Some(b) => files.push(b),
            None => missing.push(p.clone()),
        }
    }
    let mut ice = vec![];
    for p in &e.ice_files {
        match sse_builtin::bytes(p) {
            Some(b) => ice.push(b),
            None => missing.push(p.clone()),
        }
    }
    let mut shelf = vec![];
    for p in &e.shelf_files {
        match sse_builtin::bytes(p) {
            Some(b) => shelf.push(b),
            None => missing.push(p.clone()),
        }
    }
    let units = match &e.lava_plains {
        None => None,
        Some(_) => match names(id) {
            Ok(n) => Some(n),
            Err(Need::Missing(p)) => {
                missing.extend(p);
                None
            }
            Err(b) => return Err(b),
        },
    };
    let mut detail = vec![];
    for p in &e.detail_files {
        match sse_builtin::bytes(p) {
            Some(b) => detail.push(b),
            None => missing.push(p.clone()),
        }
    }
    if !missing.is_empty() {
        return Err(Need::Missing(missing));
    }
    let mut mw = Measured::decode(&e.source, e.data_spacing_m, &files)
        .and_then(|m| m.with_detail(&detail, e.detail_spacing_m, e.detail_area.as_ref()))
        .map_err(Need::Bad)?;
    mw.world = id.to_string();
    for b in &ice {
        let l = decode_level(b, mw.ice.last()).map_err(Need::Bad)?;
        mw.ice.push(l);
    }
    for b in &shelf {
        let l = decode_level(b, mw.shelf.last()).map_err(Need::Bad)?;
        mw.shelf.push(l);
    }
    if let (Some(rule), Some(units)) = (&e.lava_plains, units) {
        // A unit's circle on the sphere: its centre and the cosine of its angular radius (the Gazetteer's diameter
        // over the radius it is measured on).
        let r_km = rule.radius_km;
        mw.plains = units
            .iter()
            .filter(|u| rule.terms.contains(&u.term) && u.diameter_km > 0.0)
            .map(|u| {
                let (la, lo) = (u.lat_deg.to_radians(), u.lon_deg.to_radians());
                let c = [
                    sse_core::math::cos(la) * sse_core::math::cos(lo),
                    sse_core::math::cos(la) * sse_core::math::sin(lo),
                    sse_core::math::sin(la),
                ];
                (
                    c,
                    sse_core::math::cos((0.5 * u.diameter_km / r_km).min(sse_core::math::PI)),
                )
            })
            .collect();
        mw.plains_rule = Some(rule.clone());
    }
    let m = std::sync::Arc::new(mw);
    if let Ok(mut d) = done.lock() {
        d.insert(id.to_string(), m.clone());
    }
    Ok(m)
}

/// Why measured heights could not be read.
#[derive(Clone, Debug, PartialEq)]
pub enum Need {
    /// These files are not held yet (the browser kernel's shell fetches them).
    Missing(Vec<String>),
    Bad(String),
}

impl std::fmt::Display for Need {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Need::Missing(p) => write!(f, "measured heights not loaded yet: {}", p.join(", ")),
            Need::Bad(w) => write!(f, "{w}"),
        }
    }
}
