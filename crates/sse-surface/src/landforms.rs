//! GU3: the landform table (ground design 4.0). One table of rows in a pack,
//! read the same way at every size: no new simulation, only deterministic
//! choices made from the broad land the kernel already holds.
//!
//! Each row says where a feature can be (ranges on the tile's fields and the
//! ground character, [`crate::ground`]), how many per km², how big (a size
//! law whose top is capped by the relief this world's rock holds up at its
//! gravity, `Layers::max_relief_m`), and which of a small shared library of
//! shapes it is. Placing is a keyed draw, not a search: every cell of the
//! cube face at each size class holds at most one candidate, chosen and kept
//! by the whole-number place hash ([`crate::place_hash`]) against the rows'
//! expected counts, so a feature is a pure function of place, the same from
//! any window and on any device.
//!
//! Layers read the layer above: size classes are placed largest first, and a
//! smaller class reads the slope the larger features made and is boosted by
//! their `then` rows, so a cliff row fires on the edge a flat-top made and a
//! scree row under the cliff, without anyone writing "mesa with talus".
//!
//! GU3 places features below the fact floor, for the GPU bake to stamp
//! (GU2); the same rows above the floor become kernel height (GU3b, the core
//! lane), and this module places none of those.

use crate::atlas::{direction, face_of, Atlas, TileKey, MATERIALS};
use crate::ground::{Band, Character, GroundWorld, Sample, BEDFORMS, CRACKS};
use crate::place_hash::{fold, unit};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::{BTreeMap, BTreeSet};

pub const LANDFORMS_VERSION: &str = "surface-landforms-v1";

/// The shared shape library (design 4.0). A profile is a height fraction at
/// a point given in half-sizes along the feature's facing (`x`) and across
/// it (`y`); the GPU bake runs the same profiles (GU2).
pub const SHAPES: [&str; 14] = [
    "cone", "shield", "dome", "bowl", "pit", "step", "ridge", "flat-top", "tower", "trench",
    "channel", "fan", "mound", "ring",
];

/// A row whose feature is a passage under the ground rather than a stamp on
/// it (caves: ground design 4.1). Its size law is the passage's length; the
/// cave survey traces it (`caves.rs`), and the stamping reads skip it.
pub const PASSAGE: &str = "passage";

/// Fields a row's `where` ranges may name.
pub const FIELDS: [&str; 19] = [
    "height_m",
    "slope_deg",
    "age_myr",
    "wetness",
    "flow",
    "dust",
    "snow",
    "abs_lat_deg",
    "gravity_m_s2",
    "pressure_bar",
    "t_k",
    "swing_k",
    "year_swing_k",
    "loose_m",
    "rock_share",
    "transport",
    "precip_m_yr",
    "steadiness",
    "crater_density",
];

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Where {
    /// Inclusive ranges on [`FIELDS`].
    #[serde(default)]
    pub ranges: BTreeMap<String, [f64; 2]>,
    /// The ground is one of these materials ([`MATERIALS`]).
    #[serde(default)]
    pub material: Vec<String>,
    /// The ground character's bedform is one of these ([`BEDFORMS`]).
    #[serde(default)]
    pub bedform: Vec<String>,
    /// The ground character's cracks are one of these ([`CRACKS`]).
    #[serde(default)]
    pub crack: Vec<String>,
    #[serde(default)]
    pub liquid: Option<bool>,
    #[serde(default)]
    pub airless: Option<bool>,
    #[serde(default)]
    pub soluble: Option<bool>,
}

/// `per_km2` times (field / ref)^power, the field floored at `ref` × 1e-3.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scale {
    pub field: String,
    #[serde(rename = "ref")]
    pub reference: f64,
    pub power: f64,
}

/// Rows switched on round a placed feature: within `within` of its size
/// from its centre, the row's count is multiplied by `boost`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Then {
    pub row: String,
    pub within: f64,
    pub boost: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Row {
    pub id: String,
    pub name: String,
    pub why: String,
    /// The shaper (wind, liquid, sun, ice, dissolving, tectonics, volcanism,
    /// impacts, mass wasting).
    pub shaper: String,
    #[serde(default, rename = "where")]
    pub where_: Where,
    /// Features per km² where the row is live.
    pub per_km2: f64,
    #[serde(default)]
    pub scale: Vec<Scale>,
    /// Smallest and largest feature, m (diameter, or length for linear shapes).
    pub size_m: [f64; 2],
    /// Cumulative size law exponent: N(>s) ∝ s^−slope.
    pub size_slope: f64,
    /// Height over size; negative for pits, bowls, trenches and channels.
    pub aspect: f64,
    /// Height may not pass this share of the world's largest relief (rock
    /// strength over gravity).
    #[serde(default)]
    pub relief_cap: Option<f64>,
    pub shape: String,
    /// none, downslope or wind.
    #[serde(default = "none")]
    pub facing: String,
    /// What it exposes or lays down (feeds the ground recipe, GU4).
    #[serde(default)]
    pub lays: Option<String>,
    /// e-folding of its relief with its own age, Myr.
    #[serde(default)]
    pub softens_myr: Option<f64>,
    #[serde(default)]
    pub then: Vec<Then>,
    #[serde(default)]
    pub references: Vec<String>,
    /// Shape `passage` only: how the passage is sized and where it opens.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub passage: Option<PassageRule>,
    /// How the feature stands as rock with true faces where its sides are
    /// too steep for a height map (overhangs, arches, cliff faces;
    /// [`crate::solids`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solid: Option<crate::solids::SolidRule>,
}

/// How a passage row's cave is sized and opens (caves.rs traces it). Every
/// cave kind is this one rule with different numbers: the shape is a fact
/// (path, width, height, floor, openings), what lies inside is not here.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PassageRule {
    /// Typical and largest width at Earth's gravity, m; the widest roof that
    /// holds itself up scales as 1/g (as lava tubes, Blair et al. 2017).
    pub width_m: [f64; 2],
    pub height_over_width: f64,
    /// Rock over the roof where the passage starts, m (log-uniform between).
    pub roof_m: [f64; 2],
    /// Fall of the floor per metre along where it does not reach daylight.
    pub grade: f64,
    /// The opening at its upstream end (a shaft), if any.
    #[serde(default)]
    pub start: Option<String>,
    /// The opening where its floor meets daylight downstream (a mouth in
    /// the slope), if the land falls far enough for it to.
    #[serde(default)]
    pub end: Option<String>,
    /// Shafts along it per km, and what one is called.
    #[serde(default)]
    pub shafts_per_km: f64,
    #[serde(default)]
    pub shaft: Option<String>,
    /// The rock it runs through; the ground's material where absent.
    #[serde(default)]
    pub rock: Option<String>,
}

fn none() -> String {
    "none".into()
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Classes {
    /// A cell is this many times the class's largest size across.
    pub cell_sizes: f64,
    /// Smallest feature a read may ask for, m.
    pub min_size_m: f64,
    /// Most cells one read may visit.
    pub max_cells: usize,
    /// Widest window one read may ask for, m (radius).
    pub max_radius_m: f64,
    /// Widest region scan (only features the kernel stamps, from their
    /// smallest size up), m (radius).
    #[serde(default = "max_scan_radius")]
    pub max_scan_radius_m: f64,
}

fn max_scan_radius() -> f64 {
    500_000.0
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LandformTable {
    pub format: String,
    pub about: String,
    pub classes: Classes,
    pub rows: Vec<Row>,
    /// How generated features are labelled for maps and naming, by kind
    /// (a row id, "river", a cave kind, or a group such as a row's shape),
    /// with a "default" entry. Data, so a pack adds a kind without code.
    #[serde(default)]
    pub labels: BTreeMap<String, LabelRule>,
    /// What makes a feature stand as rock with true faces, and the rock's
    /// numbers on the sheet ([`crate::solids`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solids: Option<crate::solids::SolidSettings>,
    #[serde(default)]
    pub references: Vec<String>,
}

/// One kind's labelling: its name pattern (`{}` stands for the generated
/// word) and when one counts as notable (any condition holding).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct LabelRule {
    #[serde(default)]
    pub pattern: Option<String>,
    #[serde(default)]
    pub notable: Vec<NotableRule>,
    /// The field compared with a world's charted size (`surface.charted`,
    /// a catalogued world's fact) to say whether the feature starts known;
    /// absent: the default rule's, else `size_m`; empty: never seen from
    /// orbit (caves).
    #[serde(default)]
    pub charted_by: Option<String>,
}

/// Notable where the feature's `field` is at least `at_least`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct NotableRule {
    pub field: String,
    pub at_least: f64,
}

impl LandformTable {
    pub fn from_json(text: &str) -> Result<Self, String> {
        let t: LandformTable = sse_core::json::from_text(text).map_err(|e| e.to_string())?;
        t.check()?;
        Ok(t)
    }

    /// Every name a row uses is one the kernel knows; sizes are ordered.
    pub fn check(&self) -> Result<(), String> {
        if self.format != "sse.landforms/1" {
            return Err(format!("landforms: format {:?}", self.format));
        }
        let ids: BTreeSet<&str> = self.rows.iter().map(|r| r.id.as_str()).collect();
        if ids.len() != self.rows.len() {
            return Err("landforms: two rows share an id".into());
        }
        for r in &self.rows {
            let bad = |what: &str| Err(format!("landform {}: {what}", r.id));
            if r.shape == PASSAGE {
                let Some(p) = &r.passage else {
                    return bad("a passage row needs its passage rule");
                };
                if !(p.width_m[0] > 0.0 && p.width_m[1] >= p.width_m[0]) {
                    return bad("passage width_m must be [typical, largest] above 0");
                }
                if !(p.roof_m[0] > 0.0 && p.roof_m[1] >= p.roof_m[0]) {
                    return bad("passage roof_m must be [least, most] above 0");
                }
                if !(p.height_over_width > 0.0 && p.grade >= 0.0 && p.shafts_per_km >= 0.0) {
                    return bad(
                        "passage height_over_width above 0, grade and shafts_per_km at or above 0",
                    );
                }
                if let Some(x) = &p.rock {
                    if !MATERIALS.contains(&x.as_str()) {
                        return bad(&format!("passage rock {x:?}"));
                    }
                }
            } else if r.passage.is_some() {
                return bad("only a passage row has a passage rule");
            } else if r.solid.is_some() && self.solids.is_none() {
                return bad("a solid rule needs the table's solids settings");
            } else if !SHAPES.contains(&r.shape.as_str()) {
                return bad(&format!("shape {:?} is not in the library", r.shape));
            }
            if !["none", "downslope", "wind"].contains(&r.facing.as_str()) {
                return bad(&format!("facing {:?}", r.facing));
            }
            if !(r.size_m[0] > 0.0 && r.size_m[1] > r.size_m[0]) {
                return bad("size_m must be [smallest, largest], smallest above 0");
            }
            if !(r.per_km2 >= 0.0 && r.size_slope > 0.0) {
                return bad("per_km2 at or above 0 and size_slope above 0");
            }
            for f in r
                .where_
                .ranges
                .keys()
                .chain(r.scale.iter().map(|s| &s.field))
            {
                if !FIELDS.contains(&f.as_str()) {
                    return bad(&format!("field {f:?} is not one a row may read"));
                }
            }
            for x in &r.where_.material {
                if !MATERIALS.contains(&x.as_str()) {
                    return bad(&format!("material {x:?}"));
                }
            }
            for x in &r.where_.bedform {
                if !BEDFORMS.contains(&x.as_str()) {
                    return bad(&format!("bedform {x:?}"));
                }
            }
            for x in &r.where_.crack {
                if !CRACKS.contains(&x.as_str()) {
                    return bad(&format!("crack {x:?}"));
                }
            }
            if let Some(sr) = &r.solid {
                crate::solids::check(&r.id, sr)?;
            }
            for t in &r.then {
                if !ids.contains(t.row.as_str()) {
                    return bad(&format!("then names no row {:?}", t.row));
                }
            }
        }
        Ok(())
    }

    /// The table's hash, so a read names the rows it placed from.
    pub fn hash(&self) -> String {
        sse_core::ContentHash::of(&serde_json::to_string(self).expect("plain data"))
            .expect("hash")
            .hex()
    }
}

/// SD3: the landform table through the settings door (key `landforms`,
/// floor the built-in file `base-surface/landforms.json`).
impl sse_physics::Settings for LandformTable {
    const KEY: &'static str = "landforms";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("landforms"))
            .ok_or("no pack provides a landform table")?;
        let text = serde_json::to_string(v).map_err(|e| format!("landform table: {e}"))?;
        LandformTable::from_json(&text)
    }
}

/// The landform table in force (the settings door): the stack's `landforms`
/// block where a pack provides one, else the built-in table. Parsed once per
/// physics.
pub fn table() -> std::sync::Arc<LandformTable> {
    sse_physics::read::<LandformTable>()
}

/// A profile's height fraction at `x` half-sizes along the facing and `y`
/// across it (design 4.0's library).
pub fn profile(shape: &str, x: f64, y: f64) -> f64 {
    let r = m::sqrt(x * x + y * y);
    let along = |w: f64| if y.abs() <= 1.0 { w } else { 0.0 };
    match shape {
        "cone" => (1.0 - r).max(0.0),
        "shield" => (1.0 - r * r).max(0.0),
        "dome" => m::sqrt((1.0 - r * r).max(0.0)),
        "bowl" => (1.0 - r * r).max(0.0),
        "pit" => {
            let r2 = r * r;
            (1.0 - r2 * r2).max(0.0)
        }
        // A scarp across the facing: high behind (x < 0), low ahead, the
        // face a tenth of the size wide.
        "step" => along(0.5 * (1.0 - m::tanh(x / 0.1))) * (1.0 - smooth(0.8, 1.0, x.abs())),
        "ridge" | "trench" => along((1.0 - x.abs() / 0.2).max(0.0)),
        "channel" => along((1.0 - (x / 0.1) * (x / 0.1)).max(0.0)),
        "flat-top" => 1.0 - smooth(0.7, 0.8, r),
        "tower" => {
            let r2 = r * r;
            let r4 = r2 * r2;
            (1.0 - r4 * r4).max(0.0)
        }
        // Spreads downslope (x > 0) from its apex.
        "fan" => {
            if x >= 0.0 {
                (1.0 - r).max(0.0)
            } else {
                0.0
            }
        }
        // Bell-shaped, held to its footprint.
        "mound" => m::exp(-3.0 * r * r) * (1.0 - smooth(0.8, 1.0, r)),
        "ring" => {
            let d = (r - 0.8) / 0.15;
            m::exp(-d * d) * (1.0 - smooth(0.9, 1.0, r))
        }
        _ => 0.0,
    }
}

fn smooth(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// One placed feature.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Placed {
    pub row: String,
    pub shape: String,
    /// East and north of the asked site, m.
    pub x_m: f64,
    pub y_m: f64,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub size_m: f64,
    /// Peak height above the ground, m; negative for pits and channels.
    pub height_m: f64,
    /// Radians from east, counter-clockwise.
    pub facing_rad: f64,
    /// Share of its fresh relief left, 0 to 1.
    pub softness: f64,
    /// Its cell: face, level, i, j (the key the GPU repeats).
    pub cell: [u32; 4],
    pub class: u32,
    /// The land's own bumps at the feature's size, m ([`relief_at`]).
    pub relief_m: f64,
    /// Rock with true faces, where its sides are too steep for a height map
    /// ([`crate::solids`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solid: Option<crate::solids::Solid>,
}

/// The land's own relief at a size: the ground character's bumps at the
/// floor, grown with size by its Hurst exponent (`roughness (size / floor)^H`).
/// A feature's prominence is its height over this: how far it stands out
/// from the land round it, on any world (GU3d, Alex 6 Dec "yes"). The broad
/// land's tilt is left out: a uniform slope hides nothing standing on it.
pub fn relief_at(c: &crate::ground::Character, floor_m: f64, size_m: f64) -> f64 {
    let r = c.roughness_m * m::pow((size_m / floor_m).max(1.0), c.hurst);
    if r.is_finite() && r > 0.0 {
        r
    } else {
        f64::NAN
    }
}

/// Height over the land's own relief at the feature's size; None when the
/// relief is not known.
pub fn prominence(height_m: f64, relief_m: f64) -> Option<f64> {
    (relief_m.is_finite() && relief_m > 0.0).then(|| height_m.abs() / relief_m)
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ClassInfo {
    pub class: u32,
    pub size_m: [f64; 2],
    pub level: u32,
    pub cells: usize,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Placement {
    pub version: String,
    /// The text the place hash is seeded from (FNV-1a 32 of it).
    pub seed_text: String,
    pub table_hash: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_m: f64,
    pub min_size_m: f64,
    /// The fact floor's sample spacing, m.
    pub floor_m: f64,
    /// Features at or above this size are the kernel's height (GU3b): none
    /// placed here; the stamped ones near the site are listed in `stamped`.
    pub stamped_from_m: f64,
    pub classes: Vec<ClassInfo>,
    pub landforms: Vec<Placed>,
    /// GU3b: the kernel's stamped landforms within the window (facts, in the
    /// tiles' heights). Their `then` rows switch on round them here too.
    pub stamped: Vec<crate::atlas::stamps::Stamp>,
    /// Count by row id.
    pub counts: BTreeMap<String, u32>,
}

/// Tag folded into every landform key ("LF").
const TAG: u32 = 0x4c46;

pub(crate) fn to_dir(lat_deg: f64, lon_deg: f64) -> [f64; 3] {
    let (la, lo) = (lat_deg.to_radians(), lon_deg.to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// The site's east and north unit vectors.
pub(crate) fn frame(lat_deg: f64, lon_deg: f64) -> ([f64; 3], [f64; 3]) {
    let (la, lo) = (lat_deg.to_radians(), lon_deg.to_radians());
    (
        [-m::sin(lo), m::cos(lo), 0.0],
        [
            -m::sin(la) * m::cos(lo),
            -m::sin(la) * m::sin(lo),
            m::cos(la),
        ],
    )
}

/// A floor tile with its climate band, kept while a read runs.
struct Kept {
    tile: crate::atlas::Tile,
    band: Band,
}

/// Reads the ground character at any direction from floor tiles built once.
pub struct Reader<'w, 'a> {
    pub world: &'w GroundWorld<'a>,
    tiles: BTreeMap<TileKey, Kept>,
    level: u8,
}

impl<'w, 'a> Reader<'w, 'a> {
    pub fn new(world: &'w GroundWorld<'a>) -> Self {
        Reader {
            world,
            tiles: BTreeMap::new(),
            level: world.floor_level,
        }
    }

    /// A reader of coarser tiles than the floor (never finer), for choices
    /// made on cells far larger than the floor's spacing: the samples it
    /// reads are no finer than the choice needs, so a wide window stays cheap.
    pub fn coarse(world: &'w GroundWorld<'a>, level: u8) -> Self {
        Reader {
            world,
            tiles: BTreeMap::new(),
            level: level.min(world.floor_level),
        }
    }

    /// The floor sample under a direction, its band and character; None
    /// where the floor tile cannot be read.
    pub fn at(&mut self, d: [f64; 3]) -> Option<(Sample, Band, Character)> {
        let atlas: &Atlas = self.world.atlas;
        let level = self.level;
        let (f, u, v) = face_of(d);
        let n = (1u64 << level) as f64;
        let fu = (u + 1.0) * 0.5 * n;
        let fv = (v + 1.0) * 0.5 * n;
        let x = (m::floor(fu).max(0.0) as u64).min((1u64 << level) - 1) as u32;
        let y = (m::floor(fv).max(0.0) as u64).min((1u64 << level) - 1) as u32;
        let key = TileKey::new(f, level, x, y)?;
        if !self.tiles.contains_key(&key) {
            // From the store when the atlas is kept (stage `surface.tile`),
            // so the floor tiles of the landform read are the same ones the
            // tiles and the ground character read.
            let tile = match self.world.from {
                Some(from) => crate::kept::tile(&crate::kept::TileAsk::cut(
                    from,
                    atlas,
                    key,
                    crate::SurveyState::Surveyed,
                    None,
                ))
                .as_ref()
                .clone()
                .ok()?,
                None => atlas.tile(key, crate::SurveyState::Surveyed).ok()?,
            };
            let (lat, _) = crate::ground::tile_centre(&tile);
            let band = self.world.band(lat);
            self.tiles.insert(key, Kept { tile, band });
        }
        let k = self.tiles.get(&key)?;
        let s = k.tile.samples as f64;
        let si = ((fu - x as f64) * s).clamp(0.0, s - 1.0) as usize;
        let sj = ((fv - y as f64) * s).clamp(0.0, s - 1.0) as usize;
        let sample = Sample::of(&k.tile, sj * k.tile.samples as usize + si);
        let ch = self.world.character_at(&sample, &k.band, d);
        Some((sample, k.band.clone(), ch))
    }
}

/// What a row's `where` reads at a candidate.
pub(crate) struct Here<'h> {
    pub s: &'h Sample,
    pub b: &'h Band,
    pub c: &'h Character,
    pub w: &'h GroundWorld<'h>,
    pub slope_deg: f64,
}

impl Here<'_> {
    pub(crate) fn field(&self, f: &str) -> f64 {
        match f {
            "height_m" => self.s.height_m,
            "slope_deg" => self.slope_deg,
            "age_myr" => self.s.age_myr,
            "wetness" => self.s.wetness.unwrap_or(0.0),
            "flow" => self.s.flow as f64,
            "dust" => self
                .s
                .dust
                .unwrap_or(if self.w.airless { 0.0 } else { 1.0 }),
            "snow" => self.s.snow,
            "abs_lat_deg" => self.b.lat_deg.abs(),
            "gravity_m_s2" => self.w.gravity,
            "pressure_bar" => self.w.pressure_bar,
            "t_k" => self.b.t_k,
            "swing_k" => self.c.swing_k,
            "year_swing_k" => self.b.year_swing_k,
            "loose_m" => self.c.loose_m,
            "rock_share" => self.c.rock_share,
            "transport" => self.c.transport,
            "precip_m_yr" => self.b.precip_m_yr,
            "steadiness" => self.c.bedform_steadiness,
            "crater_density" => self.c.crater_density,
            _ => f64::NAN,
        }
    }

    pub(crate) fn live(&self, w: &Where) -> bool {
        let mat = MATERIALS
            .get(self.s.material as usize)
            .copied()
            .unwrap_or("");
        if !w.material.is_empty() && !w.material.iter().any(|x| x == mat) {
            return false;
        }
        if !w.bedform.is_empty()
            && !w
                .bedform
                .iter()
                .any(|x| x == BEDFORMS[self.c.bedform as usize])
        {
            return false;
        }
        if !w.crack.is_empty() && !w.crack.iter().any(|x| x == CRACKS[self.c.crack as usize]) {
            return false;
        }
        if w.liquid.is_some_and(|l| l != self.w.liquid.is_some()) {
            return false;
        }
        if w.airless.is_some_and(|a| a != self.w.airless) {
            return false;
        }
        if w.soluble.is_some_and(|x| x != self.c.soluble) {
            return false;
        }
        // A NaN field fails every range: no number, no feature.
        w.ranges.iter().all(|(f, [lo, hi])| {
            let v = self.field(f);
            v >= *lo && v <= *hi
        })
    }
}

/// The share of a row's size law that falls in [lo, hi), with its top
/// at `top` (N(>s) ∝ s^−b between the row's smallest size and `top`).
fn class_share(r: &Row, top: f64, lo: f64, hi: f64) -> f64 {
    let (a, z) = (r.size_m[0], top);
    if z <= a {
        return 0.0;
    }
    let (l, h) = (lo.max(a), hi.min(z));
    if h <= l {
        return 0.0;
    }
    let b = r.size_slope;
    let cum = |s: f64| m::pow(s, -b);
    (cum(l) - cum(h)) / (cum(a) - cum(z))
}

/// The row's largest feature on this world: its own top, or what its
/// height cap allows.
fn top_size(r: &Row, w: &GroundWorld) -> f64 {
    match r.relief_cap {
        Some(c) if r.aspect != 0.0 => r.size_m[1].min(c * w.max_relief_m / r.aspect.abs()),
        _ => r.size_m[1],
    }
}

/// Inverse of the size law within [lo, hi).
fn size_in(b: f64, lo: f64, hi: f64, u: f64) -> f64 {
    let r = m::pow(hi / lo, -b);
    lo * m::pow(1.0 - u * (1.0 - r), -1.0 / b)
}

/// Can row `ri` be kept in a cell of sizes `[lo, hi)` at all on this world
/// (its size law reaches into the class)? A row never kept in a class makes
/// no stamp there, so switches on nothing round it.
pub(crate) fn row_reaches(
    world: &GroundWorld,
    t: &LandformTable,
    ri: usize,
    lo: f64,
    hi: f64,
) -> bool {
    let r = &t.rows[ri];
    class_share(r, top_size(r, world), lo, hi) > 0.0
}

/// The most each row can expect in one cell of `[lo, hi)` and `area_km2`,
/// before the boosts round it, whatever the land there: [`decide`]'s
/// `rate × share × area` with every scaling field at its largest (a row's
/// own range bounds a field it names; `field_most` bounds the rest, `None`
/// where nothing does). Infinite where a field has no bound. A cell whose
/// keyed unit is at or above the sum (times the boosts) can keep nothing,
/// so the land need not be read to know it (audit `slow-work-2026-12-06`
/// item 11).
pub(crate) fn most_expected(
    world: &GroundWorld,
    t: &LandformTable,
    [lo, hi]: [f64; 2],
    area_km2: f64,
    field_most: impl Fn(&str) -> Option<f64>,
) -> Vec<f64> {
    t.rows
        .iter()
        .map(|r| {
            if r.per_km2 <= 0.0 {
                return 0.0;
            }
            let mut rate = r.per_km2;
            for sc in &r.scale {
                if sc.reference.is_nan() || sc.reference <= 0.0 {
                    return f64::INFINITY;
                }
                let range = r.where_.ranges.get(&sc.field);
                let floor = sc.reference * 1e-3;
                let v = if sc.power >= 0.0 {
                    match range.map(|x| x[1]).or_else(|| field_most(&sc.field)) {
                        Some(v) if v.is_finite() => v.max(floor),
                        _ => return f64::INFINITY,
                    }
                } else {
                    range.map(|x| x[0]).unwrap_or(f64::NEG_INFINITY).max(floor)
                };
                rate *= m::pow(v / sc.reference, sc.power);
            }
            let share = class_share(r, top_size(r, world), lo, hi);
            let e = rate * share * area_km2;
            if e.is_nan() {
                f64::INFINITY
            } else {
                e.max(0.0)
            }
        })
        .collect()
}

/// What a cell's one candidate became.
pub(crate) struct Decided {
    pub row: usize,
    pub size_m: f64,
    pub facing_rad: f64,
    pub softness: f64,
}

/// One cell's candidate: which live row it is, if any (at most one a cell,
/// crowded rows sharing it, kept against the rows' expected counts by the
/// keyed unit `key(0)`), its size within `[lo, hi)`, facing and softening.
/// `down` gives the downhill heading from a keyed unit where the row faces
/// downslope. The same choice below the fact floor (GU3) and above it (GU3b),
/// and for the passages under it (`passages`: only passage rows; otherwise
/// passage rows are left out).
#[allow(clippy::too_many_arguments)]
pub(crate) fn decide(
    world: &GroundWorld,
    t: &LandformTable,
    passages: bool,
    here: &Here,
    boost: &[f64],
    [lo, hi]: [f64; 2],
    area_km2: f64,
    key: impl Fn(u32) -> u32,
    down: impl FnOnce(f64) -> f64,
) -> Option<Decided> {
    let mut expect = vec![0.0; t.rows.len()];
    let mut sum = 0.0;
    for (ri, r) in t.rows.iter().enumerate() {
        if r.per_km2 <= 0.0 || (r.shape == PASSAGE) != passages || !here.live(&r.where_) {
            continue;
        }
        let mut rate = r.per_km2 * boost[ri];
        for sc in &r.scale {
            let v = here.field(&sc.field).max(sc.reference * 1e-3);
            rate *= m::pow(v / sc.reference, sc.power);
        }
        let share = class_share(r, top_size(r, world), lo, hi);
        let e = rate * share * area_km2;
        if e.is_finite() && e > 0.0 {
            expect[ri] = e;
            sum += e;
        }
    }
    if sum <= 0.0 {
        return None;
    }
    let scale = if sum > 1.0 { 1.0 / sum } else { 1.0 };
    let u0 = unit(key(0));
    let mut acc = 0.0;
    let mut pick = None;
    for (ri, e) in expect.iter().enumerate() {
        acc += e * scale;
        if u0 < acc {
            pick = Some(ri);
            break;
        }
    }
    let ri = pick?;
    let r = &t.rows[ri];
    let top = top_size(r, world);
    let (slo, shi) = (lo.max(r.size_m[0]), hi.min(top));
    if shi <= slo {
        return None;
    }
    let size = size_in(r.size_slope, slo, shi, unit(key(3)));
    let facing = match r.facing.as_str() {
        "wind" => {
            if here.b.wind_u_m_s >= 0.0 {
                0.0
            } else {
                m::PI
            }
        }
        "downslope" => down(unit(key(4))),
        _ => m::TAU * unit(key(4)),
    };
    let feature_age = unit(key(5)) * here.s.age_myr.max(0.0);
    let softness = r
        .softens_myr
        .map(|t| m::exp(-feature_age / t.max(1e-9)))
        .unwrap_or(1.0);
    Some(Decided {
        row: ri,
        size_m: size,
        facing_rad: facing,
        softness,
    })
}

/// The size classes below the fact floor: class, smallest and largest size
/// (m) and cell level. They double from the table's smallest size up to
/// `top`, the smallest feature the floor tiles carry. The last is cut at
/// `top`; where that leaves it the cells of the class before, the two are one
/// class, so a cell level names one class and a feature's key one feature.
// plumbing: the grid of size classes; no law of its own.
fn ladder(t: &LandformTable, r_world: f64, top: f64) -> Vec<(u32, f64, f64, u32)> {
    let mut out: Vec<(u32, f64, f64, u32)> = vec![];
    let mut k = 0u32;
    while t.classes.min_size_m * ((1u64 << k) as f64) < top && k < 24 {
        let lo = t.classes.min_size_m * (1u64 << k) as f64;
        let hi = (2.0 * lo).min(top);
        let cell_m = t.classes.cell_sizes * hi;
        let edge0 = m::PI / 2.0 * r_world;
        let level = m::ceil(m::log2((edge0 / cell_m).max(1.0))).clamp(0.0, 30.0) as u32;
        match out.last_mut() {
            Some(last) if last.3 == level && level > 0 => last.2 = hi,
            _ => out.push((k, lo, hi, level)),
        }
        k += 1;
    }
    out
}

/// The feature below the fact floor one cell holds (face, cell level, i, j),
/// if any: the feature a key names, placed as any window holding it places it.
/// Its facing is from its own east, not the window's ([`east_turn`]).
// plumbing: finds one cell of `place`'s grid; no law of its own.
pub fn placed_at(world: &GroundWorld, t: &LandformTable, cell: [u32; 4]) -> Option<Placed> {
    let [f, level, i, j] = cell;
    let r = world.atlas.radius_m;
    let top = carried_min_m(world.atlas, world.floor_level);
    let &(_, lo, _, _) = ladder(t, r, top).iter().find(|c| c.3 == level)?;
    let n = (1u64 << level) as f64;
    if f >= 6 || f64::from(i.max(j)) >= n {
        return None;
    }
    let mid = direction(
        f as u8,
        2.0 * (i as f64 + 0.5) / n - 1.0,
        2.0 * (j as f64 + 0.5) / n - 1.0,
    );
    let (lat, lon) = (
        m::asin(mid[2].clamp(-1.0, 1.0)).to_degrees(),
        m::atan2(mid[1], mid[0]).to_degrees(),
    );
    // A cell's own half-diagonal, with room for the face warp.
    let radius = 1.2 * m::PI / 2.0 * r / n;
    place(world, t, lat, lon, radius, lo)
        .ok()?
        .landforms
        .into_iter()
        .find(|p| {
            p.cell == cell
                && world
                    .atlas
                    .fills_near(p.size_m / 1000.0, p.lat_deg, p.lon_deg)
        })
        .map(|mut p| {
            p.facing_rad -= east_turn([lat, lon], [p.lat_deg, p.lon_deg]);
            p
        })
}

/// How far a place's own east is turned from a site's, radians
/// anticlockwise: headings in a window are from its middle's east, which is
/// another way at a place in it, the more so near a pole.
// plumbing: two frames on the sphere; no law of its own.
pub fn east_turn(site: [f64; 2], at: [f64; 2]) -> f64 {
    let (east, north) = frame(site[0], site[1]);
    let own = frame(at[0], at[1]).0;
    m::atan2(dot(own, north), dot(own, east))
}

/// Place the table's features between `min_size_m` and the fact floor
/// within `radius_m` of a site.
pub fn place(
    world: &GroundWorld,
    t: &LandformTable,
    lat_deg: f64,
    lon_deg: f64,
    radius_m: f64,
    min_size_m: f64,
) -> Result<Placement, String> {
    let atlas = world.atlas;
    let r_world = atlas.radius_m;
    let seed = atlas.place_seed();
    let site = to_dir(lat_deg, lon_deg);
    let (east, north) = frame(lat_deg, lon_deg);
    let floor = world.floor_m;
    // The ladder is the table's, never the ask's (so every window draws the
    // same world): classes double from the table's smallest size up to the
    // smallest feature the floor tiles carry, where GU3b's stamps take over.
    let top = carried_min_m(atlas, world.floor_level);
    let mut classes = ladder(t, r_world, top);
    classes.retain(|c| c.2 > min_size_m);
    // A feature reads the larger ones round it (their slope, and the rows
    // they switch on), so each class is placed out to where the classes below
    // it look: the same features then stand in every window that holds them.
    let look = t
        .rows
        .iter()
        .flat_map(|r| &r.then)
        .map(|th| th.within)
        .fold(1.5, f64::max);
    let mut reaches = vec![radius_m; classes.len()];
    for c in 1..classes.len() {
        reaches[c] = reaches[c - 1] + look * classes[c].2;
    }
    let widest = reaches.last().copied().unwrap_or(radius_m);
    // Cells per class, gathered by walking the window on a grid finer than a cell.
    let mut cells_by_class = vec![];
    let mut total = 0usize;
    for (c, &(_, _, _, level)) in classes.iter().enumerate() {
        let edge = m::PI / 2.0 * r_world / (1u64 << level) as f64;
        let step = 0.5 * edge;
        let reach = reaches[c] + edge;
        let steps = m::ceil(reach / step) as i64;
        if ((2 * steps + 1) * (2 * steps + 1)) as usize > 8 * t.classes.max_cells {
            return Err("ask a smaller window or a larger smallest size".into());
        }
        let mut set = BTreeSet::new();
        for j in -steps..=steps {
            for i in -steps..=steps {
                let (x, y) = (i as f64 * step, j as f64 * step);
                let d = offset(site, east, north, x, y, r_world);
                let (f, u, v) = face_of(d);
                let n = (1u64 << level) as f64;
                let ci = (((u + 1.0) * 0.5 * n).max(0.0) as u64).min((1u64 << level) - 1) as u32;
                let cj = (((v + 1.0) * 0.5 * n).max(0.0) as u64).min((1u64 << level) - 1) as u32;
                set.insert((f, ci, cj));
            }
        }
        total += set.len();
        if total > t.classes.max_cells {
            return Err(format!(
                "{} cells is more than one read visits ({}): ask a smaller window or a larger smallest size",
                total, t.classes.max_cells
            ));
        }
        cells_by_class.push(set);
    }
    // The kernel's stamps round the window: what they switch on reaches
    // the drawn rows (their slope is already in the floor tiles).
    let stamped = atlas.stamps_near(site, radius_m, world.floor_level);
    let near_facts = atlas.stamps_near(site, widest + 3.0 * top, world.floor_level);
    let mut reader = Reader::new(world);
    let mut placed: Vec<Placed> = vec![];
    // Where each stands, and its heading from its own east.
    let mut own: Vec<([f64; 3], f64)> = vec![];
    let mut info = vec![];
    let row_index: BTreeMap<&str, usize> = t
        .rows
        .iter()
        .enumerate()
        .map(|(i, r)| (r.id.as_str(), i))
        .collect();
    for (&(class, lo, hi, level), cells) in classes.iter().zip(&cells_by_class) {
        info.push(ClassInfo {
            class,
            size_m: [lo, hi],
            level,
            cells: cells.len(),
        });
    }
    // The largest first: a feature reads the ones it stands on.
    for (ci, &(k, lo, hi, level)) in classes.iter().enumerate().rev() {
        let n = (1u64 << level) as f64;
        let cells = &cells_by_class[ci];
        let parents_end = placed.len();
        for &(f, i, j) in cells {
            let key = |field: u32| fold(seed, &[TAG, k, f as u32, level, i, j, field]);
            let du = (i as f64 + unit(key(1))) / n;
            let dv = (j as f64 + unit(key(2))) / n;
            let d = direction(f, 2.0 * du - 1.0, 2.0 * dv - 1.0);
            if m::acos(dot(d, site).clamp(-1.0, 1.0)) * r_world > reaches[ci] {
                continue;
            }
            let Some((s, b, c)) = reader.at(d) else {
                continue;
            };
            // Under a liquid there is no ground for a landform.
            if !c.roughness_m.is_finite() {
                continue;
            }
            let (x, y) = (r_world * dot(d, east), r_world * dot(d, north));
            // Larger features already placed: the slope they made here, and
            // the rows they switch on. All in the feature's own frame, never
            // the window's, so every window works out the same numbers; its
            // heading is turned into this window's once, at the end.
            let (lat, lon) = (
                m::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
                m::atan2(d[1], d[0]).to_degrees(),
            );
            let (own_east, own_north) = frame(lat, lon);
            let (mut gx, mut gy) = (0.0, 0.0);
            let mut boost = vec![1.0; t.rows.len()];
            for (p, (pd, p_facing)) in placed.iter().zip(&own).take(parents_end) {
                let (dx, dy) = (
                    -r_world * dot(*pd, own_east),
                    -r_world * dot(*pd, own_north),
                );
                let dist = m::sqrt(dx * dx + dy * dy);
                if dist > look * p.size_m || dot(*pd, d) <= 0.0 {
                    continue;
                }
                if dist <= 1.5 * p.size_m {
                    let turned = p_facing + east_turn([lat, lon], [p.lat_deg, p.lon_deg]);
                    let (g0, g1) = gradient(p, turned, dx, dy);
                    gx += g0;
                    gy += g1;
                }
                if let Some(&pr) = row_index.get(p.row.as_str()) {
                    for th in &t.rows[pr].then {
                        if dist <= th.within * p.size_m {
                            if let Some(&ti) = row_index.get(th.row.as_str()) {
                                boost[ti] *= th.boost;
                            }
                        }
                    }
                }
            }
            for p in &near_facts {
                let dist = m::acos(dot(d, p.dir).clamp(-1.0, 1.0)) * r_world;
                if let Some(&pr) = row_index.get(p.row.as_str()) {
                    for th in &t.rows[pr].then {
                        if dist <= th.within * p.size_m {
                            if let Some(&ti) = row_index.get(th.row.as_str()) {
                                boost[ti] *= th.boost;
                            }
                        }
                    }
                }
            }
            let tan_tile = m::tan(s.slope_deg.min(89.0).to_radians());
            let slope_eff = m::atan(tan_tile + m::sqrt(gx * gx + gy * gy)).to_degrees();
            let here = Here {
                s: &s,
                b: &b,
                c: &c,
                w: world,
                slope_deg: slope_eff,
            };
            let edge = m::PI / 2.0 * r_world / n;
            let area_km2 = edge * edge / 1.0e6;
            let Some(dc) = decide(
                world,
                t,
                false,
                &here,
                &boost,
                [lo, hi],
                area_km2,
                key,
                |u| downslope(world, d, own_east, own_north, gx, gy, u),
            ) else {
                continue;
            };
            if dc.size_m < min_size_m {
                continue;
            }
            let r = &t.rows[dc.row];
            let height_m = r.aspect * dc.size_m * dc.softness;
            // The place's rock layers (GU3e) at the foot's own height. Only the
            // feature's own column is read, so the dip, which tilts beds
            // across a place, never enters (and nothing here depends on where
            // the ask stands, so every window places the same features).
            let beds = (c.layer_m.is_finite() && c.layer_m > 0.0).then_some(crate::solids::Beds {
                seed,
                bed_m: c.layer_m,
                contrast: c.layer_contrast,
                hard_share: c.hard_share,
                soluble_share: c.bed_soluble,
                foot_s_m: s.height_m,
            });
            // A caprock form stands only where the beds give it a cap over a
            // soft band; elsewhere nothing is placed here.
            if let Some(rule) = &r.solid {
                if !crate::solids::caprock_holds(rule, beds.as_ref(), height_m) {
                    continue;
                }
            }
            let solid = match (&r.solid, &t.solids) {
                (Some(rule), Some(ss)) => crate::solids::form(
                    rule,
                    ss,
                    &r.shape,
                    MATERIALS.get(s.material as usize).copied().unwrap_or(""),
                    dc.size_m,
                    height_m,
                    world.gravity,
                    [unit(key(6)), unit(key(7)), unit(key(8))],
                    beds.as_ref(),
                ),
                _ => None,
            };
            own.push((d, dc.facing_rad));
            placed.push(Placed {
                row: r.id.clone(),
                shape: r.shape.clone(),
                x_m: x,
                y_m: y,
                lat_deg: lat,
                lon_deg: lon,
                size_m: dc.size_m,
                // A caprock form stands to its cap's top.
                height_m: solid.as_ref().map_or(height_m, |s| s.height_m),
                facing_rad: dc.facing_rad + east_turn([lat_deg, lon_deg], [lat, lon]),
                softness: dc.softness,
                cell: [f as u32, level, i, j],
                class: k,
                relief_m: relief_at(&c, world.floor_m, dc.size_m),
                solid,
            });
        }
    }
    placed.retain(|p| {
        m::acos(dot(to_dir(p.lat_deg, p.lon_deg), site).clamp(-1.0, 1.0)) * r_world <= radius_m
    });
    let mut counts = BTreeMap::new();
    for p in &placed {
        *counts.entry(p.row.clone()).or_insert(0u32) += 1;
    }
    Ok(Placement {
        version: LANDFORMS_VERSION.into(),
        seed_text: atlas_address(atlas),
        table_hash: t.hash(),
        lat_deg,
        lon_deg,
        radius_m,
        min_size_m,
        floor_m: floor,
        stamped_from_m: top,
        classes: info,
        landforms: placed,
        stamped,
        counts,
    })
}

/// The smallest feature the tiles at `floor_level` carry, m: below it the
/// GPU draws a row's features (GU3), from it up the kernel stamps them into
/// its heights (GU3b).
pub fn carried_min_m(atlas: &Atlas, floor_level: u8) -> f64 {
    atlas.min_feature_km(floor_level) * 1000.0
}

/// The address the place hash is seeded from: the atlas's body.
pub(crate) fn atlas_address(a: &Atlas) -> String {
    a.address.to_string()
}

/// Direction `x` m east and `y` m north of a site on a sphere of radius `r`.
pub(crate) fn offset(
    site: [f64; 3],
    east: [f64; 3],
    north: [f64; 3],
    x: f64,
    y: f64,
    r: f64,
) -> [f64; 3] {
    let (a, b) = (x / r, y / r);
    let d = [
        site[0] + a * east[0] + b * north[0],
        site[1] + a * east[1] + b * north[1],
        site[2] + a * east[2] + b * north[2],
    ];
    let l = m::sqrt(dot(d, d)).max(1e-300);
    [d[0] / l, d[1] / l, d[2] / l]
}

/// The height gradient a placed feature makes at (dx, dy) m from its centre,
/// `facing_rad` its heading in the frame of dx and dy.
fn gradient(p: &Placed, facing_rad: f64, dx: f64, dy: f64) -> (f64, f64) {
    let half = 0.5 * p.size_m.max(1e-9);
    let (c, s) = (m::cos(facing_rad), m::sin(facing_rad));
    let h = |ex: f64, ey: f64| {
        let (qx, qy) = (dx + ex, dy + ey);
        let along = (qx * c + qy * s) / half;
        let across = (-qx * s + qy * c) / half;
        p.height_m * profile(&p.shape, along, across)
    };
    let e = 0.05 * half;
    (
        (h(e, 0.0) - h(-e, 0.0)) / (2.0 * e),
        (h(0.0, e) - h(0.0, -e)) / (2.0 * e),
    )
}

/// The downhill heading at a direction, radians from east: from the larger
/// features' slope where they made one, else from the kernel's heights at
/// the floor; a level place takes the keyed heading `u`.
pub(crate) fn downslope(
    w: &GroundWorld,
    d: [f64; 3],
    east: [f64; 3],
    north: [f64; 3],
    gx: f64,
    gy: f64,
    u: f64,
) -> f64 {
    if gx * gx + gy * gy > 1e-6 {
        return m::atan2(-gy, -gx);
    }
    let r = w.atlas.radius_m;
    let step = w.floor_m;
    let mut hs = w.atlas.heights(w.floor_level);
    let at = |hs: &mut crate::atlas::Heights, ex: f64, ey: f64| {
        let q = offset(d, east, north, ex, ey, r);
        hs.at(q)
    };
    let hx = at(&mut hs, step, 0.0) - at(&mut hs, -step, 0.0);
    let hy = at(&mut hs, 0.0, step) - at(&mut hs, 0.0, -step);
    if hx * hx + hy * hy <= 1e-12 {
        return m::TAU * u;
    }
    m::atan2(-hy, -hx)
}
