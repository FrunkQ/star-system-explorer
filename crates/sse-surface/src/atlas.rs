//! S1: the surface atlas (surface design section 1; research report section 3).
//!
//! A world's surface at an epoch is a cube-sphere quadtree of tiles: six faces,
//! each split into 2^level × 2^level tiles of `tile_samples` × `tile_samples`
//! samples. A tile is a pure function of the world (its seed, address and
//! regime at the epoch) and its own key, so any tile builds alone, on any
//! device, with the same hash. Heights are band-limited per level: a level
//! holds only the detail octaves its sample spacing can carry, so a child
//! tile averaged 2 × 2 matches its parent within [`Atlas::tolerance_m`].
//!
//! The height source is the S0 regime sketch plus keyed detail octaves until
//! the plate history (S2) and wearing down (S3) replace the sketch. Layers that
//! later stages fill are listed in each tile's `pending`.
//!
//! Address: `<body>/shell:surface@<epoch Myr>/tile:<face>.<level>.<x>.<y>`
//! (the design's `tile:<face>/<level>/<x>/<y>`, written with dots because an
//! address key cannot hold a slash).

use crate::sketch::{SketchModel, SurveyState};
use crate::{SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sphere::{angle, cap_cos, from_lat_lon, lat_lon, slope_deg, unit};
use sse_core::{Address, ContentHash};

#[path = "pools.rs"]
pub(crate) mod pools;
#[path = "rivers.rs"]
pub mod rivers;
#[path = "stamps.rs"]
pub mod stamps;
#[path = "valleys.rs"]
pub mod valleys;

pub const ATLAS_VERSION: &str = "surface-atlas-v1";

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AtlasSettings {
    pub tile_samples: u32,
    pub fact_floor_m: f64,
    pub site_floor_m: f64,
    /// Longest detail octave, radians of arc.
    pub detail_wavelength_rad: f64,
    pub detail_hurst: f64,
    /// Amplitude of the longest detail octave, as a fraction of the sketch relief.
    pub detail_amplitude: f64,
    /// An octave is carried at a level when its wavelength is at least this many sample spacings.
    pub nyquist: f64,
    pub cache_tiles: usize,
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
pub struct TileKey {
    pub face: u8,
    pub level: u8,
    pub x: u32,
    pub y: u32,
}

impl TileKey {
    pub fn new(face: u8, level: u8, x: u32, y: u32) -> Option<Self> {
        let n = 1u64 << level.min(40);
        (face < 6 && level <= 30 && (x as u64) < n && (y as u64) < n).then_some(TileKey {
            face,
            level,
            x,
            y,
        })
    }
    pub fn parent(&self) -> Option<Self> {
        (self.level > 0).then(|| TileKey {
            face: self.face,
            level: self.level - 1,
            x: self.x / 2,
            y: self.y / 2,
        })
    }
    /// Children in row order: (0,0), (1,0), (0,1), (1,1).
    pub fn children(&self) -> [Self; 4] {
        let c = |dx, dy| TileKey {
            face: self.face,
            level: self.level + 1,
            x: 2 * self.x + dx,
            y: 2 * self.y + dy,
        };
        [c(0, 0), c(1, 0), c(0, 1), c(1, 1)]
    }
    pub fn text(&self) -> String {
        format!("{}.{}.{}.{}", self.face, self.level, self.x, self.y)
    }
}

/// A place resolved to the finer site floor (landing zone, base, walked area).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Site {
    pub label: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_km: f64,
}

pub const MATERIALS: [&str; 9] = [
    "basalt",
    "granite",
    "regolith",
    "ice",
    "sediment",
    "lava",
    "cloud",
    "organic-sediment",
    "carbon",
];
pub const COVERS: [&str; 5] = ["none", "water", "magma", "hydrocarbon", "ice"];

/// L7: on a real world with a drawn plate history, land smoother than this share of the world's roughest ground
/// (the measured map's local slope variation over its 90th percentile) is laid sediment, rougher is crystalline rock
/// (fudge L7-geology).
const MEASURED_SMOOTH_SHARE: f64 = 0.3;
/// L7: the least measured ice thickness drawn as an ice sheet's cover, m: thinner is the bicubic read's fringe at a
/// sheet's edge on a map of 2 to 5 km cells, not ice the map holds.
const MEASURED_ICE_COVER_M: f64 = 20.0;

/// One tile of a world's ground. Sent back by worker kernels as it is written
/// out: no `serde(skip)` here (see [`crate::SurfaceEnvelope`]).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Tile {
    pub address: Address,
    pub key: TileKey,
    pub epoch_myr: i64,
    pub samples: u32,
    /// Sample spacing at the face centre, metres.
    pub spacing_m: f64,
    /// Detail octaves this level carries.
    pub octaves: u32,
    /// Height against the reference radius, decimetres; rows of `samples`.
    pub elevation_dm: Vec<i32>,
    /// Index into [`MATERIALS`].
    pub material: Vec<u8>,
    /// Index into [`COVERS`].
    pub cover: Vec<u8>,
    /// Tenths of a degree.
    pub slope_ddeg: Vec<u16>,
    /// Time since the surface here was last renewed, Myr (provisional until S2 and S4).
    pub surface_age_myr: Vec<u32>,
    /// Thousandths.
    pub albedo: Vec<u16>,
    /// Feature tags present in the tile (filled from S4 and S7).
    pub tags: Vec<String>,
    /// Channels (S3): 0 off the river network, else 1 + 8 × log2(drainage in
    /// cells), capped at 255. Empty before wearing down.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub flow: Vec<u8>,
    /// S7: moisture, 0 to 255. Empty without S7's layers.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub wetness: Vec<u8>,
    /// S7: index into [`crate::cover::DEPOSITS`].
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub deposit: Vec<u8>,
    /// S7: 0 none, else 1 + index into the layers' built kinds.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub structure: Vec<u8>,
    /// S7: colour from material and cover, 0xRRGGBB.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub colour: Vec<u32>,
    /// SW1: how weathered bare ground is, 0 fresh to 255 fully mature (0
    /// off bare ground). Empty where nothing weathers (air, or no ground).
    /// Reflectance is fresh × `mature_factor_rgb`^(maturity/255); `albedo`
    /// and `colour` already carry it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub maturity: Vec<u8>,
    /// PQ15c: share of the ground hidden by lying snow or an air's frost, 0
    /// to 255 (block `sse.surface.snow_cover_fraction`), so a picture fades
    /// the ground into the snow by it. Empty where none lies.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub snow: Vec<u8>,
    /// PQ19: share of bare ground under a dust mantle, 0 to 255 (block
    /// `sse.surface.dust_mantle`), so a picture lays the air's rust on the
    /// dust and shows swept rock bare. Empty where every sample is fully
    /// mantled or no mantle is worked out (no air): read as fully mantled.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dust: Vec<u8>,
    /// L5: share of bare ground under loose sand the wind has gathered on
    /// crater floors (`streaks.rs`), 0 to 255, its darkness already in
    /// `albedo`; the ground's materials draw it as rippled sand. Empty where
    /// none lies.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sand: Vec<u8>,
    /// L5: share of bare ground under red short-chain sulphur a Pele-type
    /// plume has laid (`vents.rs`), 0 to 255. Empty where none lies.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plume_s: Vec<u8>,
    /// L5: share of bare ground under SO2 frost a Prometheus-type plume has
    /// laid, 0 to 255. Empty where none lies.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plume_so2: Vec<u8>,
    /// PQ10a: the top layer's reflectance at 650, 550 and 450 nm, thousandths,
    /// three per sample (0, 0, 0 where the ground is not open airless ice).
    /// `albedo` is its 550 nm value. Empty where no sample has one.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub top_rgb: Vec<u16>,
    /// L7i: how deep a lake stands over the ground, decimetres, so its
    /// surface lies at `elevation_dm` + this. 0 off the lakes and in the sea
    /// (whose surface is the datum). Empty where no lake lies.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub lake_dm: Vec<u32>,
    /// Layers a later stage fills.
    pub pending: Vec<String>,
    pub hash: String,
}

impl Tile {
    /// How many times sample `k`'s age has doubled since a million years (0:
    /// younger), at most 15: the step the packed channel carries to the
    /// renderer's rocks.
    pub fn age_doublings(&self, k: usize) -> u32 {
        (u32::BITS - self.surface_age_myr[k].leading_zeros()).min(15)
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "refused", rename_all = "kebab-case")]
pub enum Refusal {
    /// The survey state does not disclose this level.
    Withheld {
        state: SurveyState,
        max_level: Option<u8>,
    },
    /// Finer than the fact floor here: decoration, made on the GPU.
    BelowFactFloor {
        level: u8,
        floor_level: u8,
    },
    BadKey,
}

/// The surface atlas of one world at one epoch.
#[derive(Clone, Debug)]
pub struct Atlas {
    pub address: Address,
    pub epoch_myr: i64,
    pub regime: String,
    pub radius_m: f64,
    pub sites: Vec<Site>,
    settings: AtlasSettings,
    model: SketchModel,
    detail_key: u64,
    /// The place lane's seed ([`sse_core::draw::lane32::place_seed`]): the
    /// universe seed and this atlas's address below the root.
    place_seed: u32,
    /// Myr since the current regime began, at the epoch.
    regime_age_myr: f64,
    material_land: u8,
    plates: Option<PlateSurface>,
    impacts: Option<Box<ImpactLayer>>,
    regime_layer: Option<Box<crate::regimes::RegimeSurface>>,
    /// TS1: the regime's seas and lakes, each at its level (`pools.rs`).
    pools: Vec<pools::Pool>,
    layers: Option<Box<crate::cover::Layers>>,
    weathering: Option<crate::weathering::Weathering>,
    /// IG1: the bare ground is ice (the world keeps open ice).
    ice_ground: bool,
    /// Mean age of the ground the regimes' renewal has left (S4's rule), Myr:
    /// on a renewed surface (Europa's cracking shell, Io's eruptions) ground
    /// is younger than the regime. None without a crater field.
    renewal_age_myr: Option<f64>,
    /// IG1: no air to speak of, so worn-down debris is regolith, not sediment.
    airless: bool,
    /// L5: 0 (plains reflect as highland soil) to 1 (as mare soil).
    plains_iron: f64,
    /// L5: the world's active vents and the settings their marks read
    /// (`vents.rs`): new lava on their floors, plume deposits round them.
    vents: Option<std::sync::Arc<(crate::vents::VentSettings, crate::vents::Vents)>>,
    /// PQ12: fresh ice settling on the ground (plume fallout, ring grains),
    /// kg m⁻² s⁻¹, which buries the dark lag on old ice.
    fresh_ice_kg_m2_s: f64,
    /// PQ10a: the top layer of open airless ice (None: PQ12's two-material lag).
    top_layer: Option<Box<crate::top_layer::LayerTable>>,
    /// IF1: where ice that hops left dark dust behind, where it does.
    ice_hops: Option<Box<crate::ice_hops::IceHops>>,
    /// IF2: lines the daily tide cracks in a floating shell.
    tide_cracks: Option<Box<crate::tide_cracks::TideCracks>>,
    /// IF3: the ground of a world whose air is the breath of its own ice.
    frozen_air: Option<Box<crate::frozen_air::FrozenAir>>,
    /// GU3b: what the landform table's stamps read (None: no stamps).
    stamp_kit: Option<std::sync::Arc<stamps::StampKit>>,
    /// GU3b: coarse land and decided cells kept across tile builds.
    stamp_cache: std::sync::Arc<std::sync::Mutex<stamps::StampCache>>,
    /// L7: a real world's measured heights (None: generated ground only).
    measured: Option<std::sync::Arc<crate::measured::Measured>>,
    /// IF3: what lifts generated ground to the measured map's own mean where the map leaves part of its world out, m.
    unseen_lift_m: f64,
    /// L7: how the fill finer than the measured map is scaled (the measured-ground table's `fill`).
    fill: crate::measured::FillRule,
    /// How tall the fill is at a wavelength on ground of a steepness, by that rule.
    fill_law: crate::laws::Fixed,
    /// The worn pits of each octave of the fill where impacts shaped the ground: the share of it they shaped, and how tall
    /// they are (none on a world with no map).
    pits: Vec<(f64, crate::laws::Fixed)>,
    /// Each octave of generated detail's width (radians) and height (m).
    octaves: Vec<(f64, f64)>,
    /// GA2: each tile's craters, shields, plains and small craters, kept
    /// across tile builds (a pure function of the atlas and the tile key, so
    /// the same tile drawn at another season, or read by the register, finds
    /// them worked out). Its own lock, held only to look up or put.
    feature_cache: std::sync::Arc<std::sync::Mutex<FeatureCache>>,
    /// The small craters of each cell of each size band, kept: neighbouring
    /// tiles, and a tile and its children, gather from the same cells. A pure
    /// function of the crater field, so only a new field starts it again.
    cell_cache: std::sync::Arc<std::sync::Mutex<CellCache>>,
    /// GA3: each tile's ground before the season (heights, slopes, material,
    /// cover, age, its own albedo), kept across tile builds: a pure function
    /// of the atlas and the tile key, so a clock step, or the register's
    /// year's-mean read of a globe face, lays only the season over it.
    ground_cache: std::sync::Arc<std::sync::Mutex<GroundCache>>,
}

/// GA3: tile grounds by tile key (see `Atlas::ground_cache`).
#[derive(Default)]
struct GroundCache(std::collections::BTreeMap<TileKey, std::sync::Arc<TileGround>>);

impl std::fmt::Debug for GroundCache {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "GroundCache({} tiles)", self.0.len())
    }
}

/// Most tile grounds kept before the cache starts again: a globe's six faces
/// and a little more, at about 2 MB a tile of 256 x 256 samples.
const CACHE_GROUND_TILES: usize = 8;

/// GA3: a tile before the season ([`Atlas::tile_ground`]); per-sample
/// vectors run row by row over the tile's samples (no border).
struct TileGround {
    oct: u32,
    feats: TileFeatures,
    blocks: NearBlocks,
    ray_blocks: NearBlocks,
    tl: Option<(crate::cover::TileLayer, crate::cover::TileLayerBlocks)>,
    height: Vec<f64>,
    /// Before the cover layers.
    albedo: Vec<f64>,
    elevation_dm: Vec<i32>,
    slope: Vec<u16>,
    material: Vec<u8>,
    cover: Vec<u8>,
    age: Vec<u32>,
    flow: Vec<u8>,
    lake_dm: Vec<u32>,
}

/// GA2: tile features by tile key (see `Atlas::feature_cache`).
#[derive(Default)]
struct FeatureCache(std::collections::BTreeMap<TileKey, std::sync::Arc<TileFeatures>>);

impl std::fmt::Debug for FeatureCache {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "FeatureCache({} tiles)", self.0.len())
    }
}

/// The craters of a size band's cell, by band, face and place (see
/// `Atlas::cell_cache`), and how many craters all of them hold.
#[derive(Default)]
struct CellCache {
    cells: std::collections::BTreeMap<(u32, u8, u32, u32), KeptCell>,
    craters: usize,
}
type KeptCell = std::sync::Arc<Vec<crate::impacts::Crater>>;

impl std::fmt::Debug for CellCache {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "CellCache({} cells)", self.cells.len())
    }
}

/// Most cells and craters kept before the cache starts again: a few
/// megabytes at about 200 bytes a crater.
const CACHE_CELLS: usize = 20_000;
const CACHE_CELL_CRATERS: usize = 20_000;

/// Most tiles' features kept before the cache starts again.
const CACHE_FEATURE_TILES: usize = 256;

/// S4's craters, plains and shields on an atlas.
#[derive(Clone, Debug)]
struct ImpactLayer {
    features: crate::impacts::Features,
    field: crate::impacts::CraterField,
}

/// The plate history's surface at the atlas epoch, on the plate grid.
#[derive(Clone)]
struct PlateSurface {
    grid: crate::plates::Grid,
    /// Metres from the datum (sea level when the world has oceans).
    heights: Vec<f64>,
    continental: Vec<bool>,
    age_myr: Vec<f64>,
    oceans: bool,
    /// Worlds whose plates never moved: one land material everywhere.
    land_material: Option<u8>,
    /// From S3: per cell, (river, lake, thick sediment, drainage in cells).
    flow: Option<Vec<(bool, bool, bool, f64)>>,
    /// GU3c: the wear's drainage net, for channels (None unworn).
    net: Option<rivers::RiverNet>,
    /// RV1: the valleys its rivers stand in (None unworn, or never wet).
    valleys: Option<std::sync::Arc<valleys::Valleys>>,
    /// PQ17, L7i: the lakes the wear left (None unworn or without lakes).
    lakes: Option<Lakes>,
    /// L7i: per cell, whether the kind of rock differs in it or anywhere in
    /// the cells round it ([`Self::rock_kind`]).
    rock_edge: Vec<bool>,
    /// The world's detail key and roughness: what its coasts wander by.
    key: u64,
    hurst: f64,
    /// The tallest step between a land cell and a sea cell beside it, m.
    coast_step_m: f64,
}

/// PQ17, L7i: the lakes of a worn world by plate cell. Water lies where the
/// ground is below a lake's level ([`PlateSurface::lake_over`]), so a shore
/// follows the ground, not the cell.
#[derive(Clone)]
struct Lakes {
    /// Per cell: the level of the lake in it, metres from the datum, and how
    /// deep it stands over the cell's ground. The wear lets water out of a
    /// cell by its four sides; the ground between cells also has a way out at
    /// a corner, and a lake stands no higher than that ([`corner_pass`]).
    own: Vec<Option<(f64, f64)>>,
    /// Per cell: a lake in it or in any of the cells round it.
    near: Vec<bool>,
    /// Per cell: a lake in it or in one of the eight cells beside it.
    beside: Vec<bool>,
    /// How tall the detail octaves stand together, m.
    relief_m: f64,
}

/// Cells whose water stands within this of each other, m, hold one lake (the
/// wear tips a lake's level by a centimetre a cell towards its outlet).
const ONE_LAKE_M: f64 = 1.0;

/// How many sizes of wander an edge between two kinds of rock has, from a
/// cell across down by halves.
const ROCK_EDGE_OCTAVES: u32 = 4;

/// How far a coast is drawn to one side, as a share of a cell (times a noise of about -1 to 1).
const COAST_WANDER: f64 = 1.0;

/// How many sizes of bay and headland a coast has, from a cell across down by
/// halves (the last some 2 km on an Earth: what is sea is read from this
/// ground, before the generated detail).
const COAST_OCTAVES: u32 = 8;

/// How far an edge between two kinds of rock wanders, as a share of a cell.
const ROCK_EDGE_WANDER: f64 = 0.9;

impl std::fmt::Debug for PlateSurface {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "PlateSurface({} cells)", self.heights.len())
    }
}

impl PlateSurface {
    /// Bilinear height across the plate grid (across face edges too),
    /// reusing the four corner cells of the last sample when this one falls
    /// in the same square of the grid (GA2: neighbouring samples of a tile
    /// mostly do; each corner is a pure function of the face and the square,
    /// so no answer changes).
    fn at_near(&self, d: [f64; 3], least: f64, last: &mut PlateCorners) -> f64 {
        let (corners, at) = self.corners_near(d, last);
        let h = corners.map(|c| self.heights[c]);
        match self.coast_wander(d, least, corners, h, at) {
            None => between(h, at),
            Some(aside) => {
                let (corners, at) = self.corners_near(aside, &mut PlateCorners::default());
                between(corners.map(|c| self.heights[c]), at)
            }
        }
    }

    /// L7k: the place whose height a place by a coast takes, or None away from
    /// one. The plate history knows the ground a cell at a time and the
    /// generated detail starts well below a cell, so between a cell of land
    /// and one of sea the coast ran straight. Real coasts have bays and
    /// headlands of every size, so the ground there is drawn a little to one
    /// side, by a noise of the sizes in between. It is moved and not raised,
    /// so no place stands higher or lower than the ground round it did. A
    /// cell's own middle keeps its height, so the wear, the sea's basins and the climate stay the
    /// history's. Nor does it move beside a lake, whose level is the lowest
    /// way out over that ground ([`lake_levels`]): a bay would let it out.
    /// As the generated detail does, ground read coarsely leaves out what is
    /// smaller than `least`, the shortest wave it carries, as an angle.
    // plumbing: noise on the drawn line between two cells; how high each stands is the plate history's and the wear's
    fn coast_wander(
        &self,
        d: [f64; 3],
        least: f64,
        corners: Corners,
        h: [f64; 4],
        at: (f64, f64),
    ) -> Option<[f64; 3]> {
        let wet = h.map(|x| x < 0.0);
        if !self.oceans || wet == [wet[0]; 4] {
            return None;
        }
        let sea = between(wet.map(|x| f64::from(u8::from(x))), at);
        let free = self.lakes.as_ref().map_or(1.0, |l| {
            1.0 - between(corners.map(|c| f64::from(u8::from(l.beside[c]))), at)
        });
        let cell = m::PI / 2.0 / f64::from(self.grid.n);
        let far = 4.0 * sea * (1.0 - sea) * free * cell;
        let by = |k: u64| self.coast_noise(self.key ^ k, d, least);
        let shift = [by(4), by(5), by(6)];
        Some(unit([0, 1, 2].map(|i| d[i] + far * shift[i])))
    }

    /// The sizes a coast wanders by, from a cell across down by halves: how
    /// wide each is as an angle, and how far it draws the ground as a share of
    /// a cell, each beside the last as the world's own relief falls with size
    /// (`detail_hurst`).
    // plumbing: value noise on a drawn line between two cells
    fn coast_sizes(&self) -> impl Iterator<Item = (u32, f64, f64)> {
        let cell = m::PI / 2.0 / f64::from(self.grid.n);
        let shrink = m::pow(0.5, self.hurst);
        let (mut size, mut far) = (cell, 0.5 * COAST_WANDER);
        (0..COAST_OCTAVES).map(move |o| {
            let now = (o, size, far);
            size *= 0.5;
            far *= shrink;
            now
        })
    }

    fn coast_noise(&self, key: u64, d: [f64; 3], least: f64) -> f64 {
        self.coast_sizes()
            .take_while(|(_, size, _)| *size >= least)
            .map(|(o, size, far)| far * value_noise(key, o, d.map(|v| v / size)))
            .sum()
    }

    /// What the coasts' wander adds to [`Atlas::tolerance_m`], m: the sizes
    /// only the child carries, and the bend of those both do over one parent
    /// sample `sp`, down the steepest slope across a coast.
    // plumbing: a bound on the rounding of coarser ground
    fn coast_tolerance_m(&self, sp: f64, lo: f64, hi: f64) -> f64 {
        self.coast_sizes()
            .filter(|(_, size, _)| *size >= hi)
            .map(|(_, size, far)| {
                let x = m::PI * sp / size;
                let bend = if size >= lo {
                    (0.25 * x * x).min(1.0)
                } else {
                    1.0
                };
                far * bend * self.coast_step_m
            })
            .sum()
    }

    /// The tallest step between a land cell and a sea cell beside it, m.
    // plumbing: the largest of the history's own steps
    fn lay_coast_step(&mut self) {
        let h = &self.heights;
        let step = |c: usize| {
            let round = self.grid.neighbours(c);
            round.iter().fold(0.0, |a: f64, &n| {
                if h[c] >= 0.0 && h[n] < 0.0 {
                    a.max(h[c] - h[n])
                } else {
                    a
                }
            })
        };
        self.coast_step_m = if self.oceans {
            (0..h.len()).map(step).fold(0.0, f64::max)
        } else {
            0.0
        };
    }

    /// What decides a cell's kind of rock: thick sediment, continental crust.
    fn rock_kind(&self, c: usize) -> (bool, bool) {
        let laid = self.flow.as_ref().is_some_and(|f| f[c].2);
        (laid, self.continental[c])
    }

    /// Find the cells at an edge between kinds of rock.
    fn lay_rock_edges(&mut self) {
        let differs = |c: usize| {
            let k = self.rock_kind(c);
            let round = self.grid.neighbours(c);
            round.iter().any(|&n| {
                // Twice round takes in the corners.
                self.rock_kind(n) != k
                    || self
                        .grid
                        .neighbours(n)
                        .iter()
                        .any(|&q| self.rock_kind(q) != k)
            })
        };
        self.rock_edge = (0..self.continental.len()).map(differs).collect();
    }

    /// L7i: the kind of rock at a place in cell `pc`. Between cells of two
    /// kinds, the kind with the larger share of the place wins, the shares
    /// shaken by a noise fixed to the ground, so the edge wanders as real
    /// contacts do and does not run along the cells' square sides.
    // plumbing: the drawn line between two cells; which rock each cell holds is the plate history's and the wear's
    fn rock_near(&self, d: [f64; 3], pc: usize, key: u64, last: &mut PlateCorners) -> (bool, bool) {
        if !self.rock_edge.get(pc).copied().unwrap_or(false) {
            return self.rock_kind(pc);
        }
        let (corners, at) = self.corners_near(d, last);
        let kinds = corners.map(|c| self.rock_kind(c));
        // One cell across, as an angle.
        let cell = m::PI / 2.0 / self.grid.n as f64;
        // The share of the place under the cells `of` picks.
        let share =
            |of: fn((bool, bool)) -> bool| between(kinds.map(|k| f64::from(u8::from(of(k)))), at);
        let wins = |salt: u64, a: f64, b: f64| {
            if a <= 0.0 || b <= 0.0 {
                return a > 0.0;
            }
            let mut lead = 0.5 * (a - b) / (a + b);
            let mut size = 1.0;
            for o in 0..ROCK_EDGE_OCTAVES {
                // What the sizes left could still add: the answer stands once it is past that.
                if lead.abs() > ROCK_EDGE_WANDER * size {
                    break;
                }
                size *= 0.5;
                let p = d.map(|v| v / (2.0 * size * cell));
                lead += ROCK_EDGE_WANDER * size * value_noise(key ^ salt, o, p);
            }
            lead > 0.0
        };
        // Laid sediment first; then the crust, between the cells it leaves bare.
        let laid = wins(1, share(|k| k.0), share(|k| !k.0));
        let crust = !laid && wins(2, share(|k| !k.0 && k.1), share(|k| !k.0 && !k.1));
        (laid, crust)
    }

    /// The four corner cells of the grid square a direction falls in, and how
    /// far across the square it lies each way.
    // plumbing: a place on the plate grid, geometry
    fn corners_near(&self, d: [f64; 3], last: &mut PlateCorners) -> (Corners, (f64, f64)) {
        let (f, u, v) = face_of(d);
        let n = self.grid.n as f64;
        let ci = (u + 1.0) * 0.5 * n - 0.5;
        let cj = (v + 1.0) * 0.5 * n - 0.5;
        let (i0, j0) = (m::floor(ci), m::floor(cj));
        let (fx, fy) = (ci - i0, cj - j0);
        let square = (f, i0.to_bits(), j0.to_bits());
        let corners = match last.0 {
            Some((sq, corners)) if sq == square => corners,
            _ => {
                // L7n: past the face's edge, the cell just over it in the same row, which is the one the face
                // across reads there too, so both draw the same ground where they meet. Three faces meet at a
                // corner of the cube, where no fourth cell is: all three take the same one of theirs again.
                let over = 1.0 + 1e-6;
                let cell = |i: f64, j: f64| {
                    let uu = (-1.0 + 2.0 * (i + 0.5) / n).clamp(-over, over);
                    let vv = (-1.0 + 2.0 * (j + 0.5) / n).clamp(-over, over);
                    let at = |u: f64, v: f64| self.grid.cell_at(direction(f, u, v));
                    if uu.abs() > 1.0 && vv.abs() > 1.0 {
                        let inside = 1.0 / over;
                        let (iu, iv) = (uu * inside * inside, vv * inside * inside);
                        return at(iu, iv).min(at(uu, iv)).min(at(iu, vv));
                    }
                    at(uu, vv)
                };
                let corners = [
                    cell(i0, j0),
                    cell(i0 + 1.0, j0),
                    cell(i0, j0 + 1.0),
                    cell(i0 + 1.0, j0 + 1.0),
                ];
                last.0 = Some((square, corners));
                corners
            }
        };
        (corners, (fx, fy))
    }

    /// PQ17, L7i: the level of the water over a place whose ground stands at
    /// `h`, or None where it is dry: it lies where the ground is below its
    /// lake's level, so the ground, not the grid, draws the shore. The wear
    /// fills a basin with sediment up to its brim, so the dry cells round a
    /// lake can stand at its very level and the fine relief dips under it all
    /// the way across them. So past half way to a dry cell the water's level
    /// comes down, by the relief's own height at that cell's middle, and the
    /// lake ends in shallows and not in a wall.
    // plumbing: reads the wear's lakes at a place between cells; their levels and depths are the wear's
    fn lake_over(&self, d: [f64; 3], pc: usize, h: f64, last: &mut PlateCorners) -> Option<f64> {
        let lakes = self.lakes.as_ref()?;
        if !lakes.near[pc] {
            return None;
        }
        let (corners, at) = self.corners_near(d, last);
        let own = corners.map(|c| lakes.own[c]);
        if own.iter().all(Option::is_none) {
            return None;
        }
        let coarse = corners.map(|c| self.heights[c]);
        let g = between(coarse, at);
        let mut over: Option<f64> = None;
        for (q, lake) in own.into_iter().enumerate() {
            let Some((level, _)) = lake else { continue };
            let same = own.map(|o| o.is_some_and(|(l, _)| (l - level).abs() < ONE_LAKE_M));
            let dry = between(same.map(|x| f64::from(u8::from(!x))), at);
            let mut stands = level - lakes.relief_m * (2.0 * dry - 1.0).max(0.0);
            // Past the corner's pass the ground falls away to the cell across
            // it, another basin: the water goes down with it, faster.
            let across = 3 - q;
            if !same[across] && coarse[across] < level && past_pass(coarse, q, at) {
                stands -= 2.0 * (level - g).max(0.0);
            }
            // On ground over the level only the relief's own hollows hold
            // water, not a river's valley.
            let held = g < level || h > level - lakes.relief_m;
            if held && h < stands && over.is_none_or(|x| x < stands) {
                over = Some(stands);
            }
        }
        over
    }
}

/// A value between four corners, `at` the way across each side.
// plumbing: bilinear interpolation
fn between(c: [f64; 4], at: (f64, f64)) -> f64 {
    let h0 = c[0] + (c[1] - c[0]) * at.0;
    let h1 = c[2] + (c[3] - c[2]) * at.0;
    h0 + (h1 - h0) * at.1
}

/// The height of the pass between two opposite corners of a square whose other
/// two stand higher: where the ground between them has its saddle.
// plumbing: the saddle of a bilinear surface, geometry
fn corner_pass(from: f64, sides: [f64; 2], to: f64) -> f64 {
    let bend = sides[0] + sides[1] - from - to;
    if bend <= 0.0 {
        return from.max(to);
    }
    (sides[0] * sides[1] - from * to) / bend
}

/// Does a place `at` in a square lie past its saddle, on the side of the
/// corner opposite `q`?
// plumbing: the saddle of a bilinear surface, geometry
fn past_pass(h: [f64; 4], q: usize, at: (f64, f64)) -> bool {
    let bend = h[0] + h[3] - h[1] - h[2];
    if bend == 0.0 {
        return false;
    }
    let (x, y) = ((h[0] - h[2]) / bend, (h[0] - h[1]) / bend);
    let past = |v: f64, s: f64, far: bool| if far { v < s } else { v > s };
    past(at.0, x, q & 1 == 1) && past(at.1, y, q & 2 == 2)
}

/// A plate-grid square: its face and the bits of its first row and column.
type Square = (u8, u64, u64);
/// A square's four corner cells.
type Corners = [usize; 4];

/// GA2: the last grid square a plate height was read in, and its corners.
#[derive(Default)]
pub(crate) struct PlateCorners(Option<(Square, Corners)>);

const FACES: [([f64; 3], [f64; 3], [f64; 3]); 6] = [
    ([1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]),
    ([-1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, 1.0]),
    ([0.0, 1.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 0.0, 1.0]),
    ([0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]),
    ([0.0, 0.0, 1.0], [0.0, 1.0, 0.0], [-1.0, 0.0, 0.0]),
    ([0.0, 0.0, -1.0], [0.0, 1.0, 0.0], [1.0, 0.0, 0.0]),
];

/// Unit direction of face coordinates (u, v) in [-1, 1], with the tangent
/// warp that evens out sample spacing across a face.
// plumbing: a place on the cube-face grid as a direction, geometry
pub fn direction(face: u8, u: f64, v: f64) -> [f64; 3] {
    let (n, r, t) = FACES[face as usize];
    let (a, b) = (m::tan(u * m::PI / 4.0), m::tan(v * m::PI / 4.0));
    unit([
        n[0] + a * r[0] + b * t[0],
        n[1] + a * r[1] + b * t[1],
        n[2] + a * r[2] + b * t[2],
    ])
}

/// The face and (u, v) a direction falls on.
// plumbing: a direction as a place on the cube-face grid, geometry
pub fn face_of(d: [f64; 3]) -> (u8, f64, f64) {
    let (f, a, b) = face_tangents(d);
    (f, m::atan(a) * 4.0 / m::PI, m::atan(b) * 4.0 / m::PI)
}

/// The face a direction falls on and its two tangent coordinates (before
/// the warp `face_of` undoes).
pub fn face_tangents(d: [f64; 3]) -> (u8, f64, f64) {
    let mut best = 0u8;
    let mut bv = f64::NEG_INFINITY;
    for (i, f) in FACES.iter().enumerate() {
        let x = crate::sketch::dot(d, f.0);
        if x > bv {
            bv = x;
            best = i as u8;
        }
    }
    let (n, r, t) = FACES[best as usize];
    let k = crate::sketch::dot(d, n);
    (
        best,
        crate::sketch::dot(d, r) / k,
        crate::sketch::dot(d, t) / k,
    )
}

/// One SplitMix64 step (the golden-ratio add, then the shared finaliser).
fn mix(z: u64) -> u64 {
    sse_core::draw::mix64(z.wrapping_add(0x9E37_79B9_7F4A_7C15))
}

fn lattice(key: u64, oct: u32, i: i64, j: i64, k: i64) -> f64 {
    let h = mix(key ^ mix((oct as u64) ^ mix((i as u64) ^ mix((j as u64) ^ mix(k as u64)))));
    // Top 53 bits to [-1, 1).
    ((h >> 11) as f64) / ((1u64 << 52) as f64) - 1.0
}

fn smooth(t: f64) -> f64 {
    t * t * (3.0 - 2.0 * t)
}

/// The height `filled` that generated relief gives ground measured at `map` m, held to the side of the sea the map puts
/// it on. The relief is as tall as the map's slope varies round about, so by a shelf's edge it stood taller than the
/// shelf is deep and broke the surface as islands no map has. It reaches at most as far as the sea's level, and past it
/// only where the map cannot tell the side itself: within half the `step` its heights are rounded to. Relief up to half
/// that far is untouched, taller is pressed in smoothly (fudge L7-shore).
pub(crate) fn kept_ashore(map: f64, filled: f64, step: f64) -> f64 {
    let far = map.abs().max(0.5 * step);
    let relief = filled - map;
    if relief.abs() <= 0.5 * far {
        return filled;
    }
    map + relief.signum() * (far - far * far / (4.0 * relief.abs()))
}

/// L7: the root mean square of [`value_noise`], measured once on a fixed lattice of points, so a fill octave can
/// be given a root mean square in metres.
// plumbing: how big the noise function is on average, measured once
fn noise_rms() -> f64 {
    static RMS: std::sync::OnceLock<f64> = std::sync::OnceLock::new();
    *RMS.get_or_init(|| {
        let mut sum = 0.0;
        let n = 4096;
        for i in 0..n {
            let x = i as f64 * 0.618_034;
            let p = [x * 1.37, x * 0.71 + 3.1, x * 2.03 + 7.7];
            let v = value_noise(0x5eed, 0, p);
            sum += v * v;
        }
        m::sqrt(sum / n as f64)
    })
}

/// Value noise on a 3D lattice, smooth interpolation, in [-1, 1].
pub(crate) fn value_noise(key: u64, oct: u32, p: [f64; 3]) -> f64 {
    let f = [m::floor(p[0]), m::floor(p[1]), m::floor(p[2])];
    let t = [
        smooth(p[0] - f[0]),
        smooth(p[1] - f[1]),
        smooth(p[2] - f[2]),
    ];
    let (i, j, k) = (f[0] as i64, f[1] as i64, f[2] as i64);
    let c = |a: i64, b: i64, d: i64| lattice(key, oct, i + a, j + b, k + d);
    let x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * t[0];
    let x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * t[0];
    let x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * t[0];
    let x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * t[0];
    let y0 = x00 + (x10 - x00) * t[1];
    let y1 = x01 + (x11 - x01) * t[1];
    y0 + (y1 - y0) * t[2]
}

/// L7: ground full of worn pits, seen at one size: soft bowls with low rims, a cell of the lattice apart and a third to
/// all of a cell in radius, each as deep for its width as the next. Zero mean, unit root mean square.
// plumbing: scales the pits drawn below to a mean of 0 and a spread of 1, measured once
pub(crate) fn worn_pits(key: u64, oct: u32, p: [f64; 3]) -> f64 {
    static NORM: std::sync::OnceLock<(f64, f64)> = std::sync::OnceLock::new();
    let (mean, rms) = *NORM.get_or_init(|| {
        let (mut sum, mut squares) = (0.0, 0.0);
        let n = 8192;
        for i in 0..n {
            let x = i as f64 * 0.618_034;
            let h = pits(0x5eed, 0, [x * 1.37, x * 0.71 + 3.1, x * 2.03 + 7.7]);
            sum += h;
            squares += h * h;
        }
        let mean = sum / n as f64;
        (mean, m::sqrt(squares / n as f64 - mean * mean))
    });
    (pits(key, oct, p) - mean) / rms
}

/// The pits themselves, before scaling.
// plumbing: the drawn form of a worn pit, scattered from the lattice; how tall it stands is sse.crater.pit_height
fn pits(key: u64, oct: u32, p: [f64; 3]) -> f64 {
    let f = [m::floor(p[0]), m::floor(p[1]), m::floor(p[2])];
    // How far the point is from the nearest edge of each of the three cells along one axis, squared: a pit reaches at
    // most one cell, so farther cells are passed over.
    let gap = |axis: usize| {
        let t = p[axis] - f[axis];
        [t * t, 0.0, (1.0 - t) * (1.0 - t)]
    };
    let gaps = [gap(0), gap(1), gap(2)];
    let cell = |axis: usize, n: usize| f[axis] + n as f64 - 1.0;
    let world = mix(key ^ mix(oct as u64));
    let mut h = 0.0;
    for c in 0..3 {
        let z = cell(2, c);
        let layer = mix(world ^ (z as i64 as u64));
        for b in 0..3 {
            let near = gaps[2][c] + gaps[1][b];
            if near >= 1.0 {
                continue;
            }
            let y = cell(1, b);
            let row = mix(layer ^ (y as i64 as u64));
            for (a, across) in gaps[0].iter().enumerate() {
                if near + across >= 1.0 {
                    continue;
                }
                let x = cell(0, a);
                // One draw a pit: its place in the cell and its size, 16 bits each.
                let u = mix(row ^ (x as i64 as u64));
                let part = |n: u32| ((u >> (16 * n)) & 0xffff) as f64 / 65536.0;
                let r = 0.35 + 0.65 * part(3);
                let d = [x + part(0) - p[0], y + part(1) - p[1], z + part(2) - p[2]];
                let q = 1.0 - (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) / (r * r);
                if q > 0.0 {
                    h -= r * q * q * (4.0 * q - 3.0);
                }
            }
        }
    }
    h
}

impl Atlas {
    /// The atlas of a world at `epoch_gyr` (Gyr since it formed; clamped to its life).
    pub fn new(
        s: &SurfaceSettings,
        env: &SurfaceEnvelope,
        seed: &Seed,
        epoch_gyr: f64,
        sites: Vec<Site>,
    ) -> Self {
        let end = env.timeline.last().map(|x| x.to_gyr).unwrap_or(0.0);
        let t = epoch_gyr.clamp(0.0, end);
        let span = env
            .timeline
            .iter()
            .find(|x| t >= x.from_gyr && t <= x.to_gyr)
            .or(env.timeline.last());
        let regime = span
            .map(|x| x.regime.clone())
            .unwrap_or_else(|| env.regime_now.clone());
        let model = SketchModel::new(s, env, &regime, seed);
        let epoch_myr = m::round(t * 1000.0) as i64;
        let address = env
            .address
            .child_key("shell", &format!("sketch@{epoch_myr}"))
            .expect("valid shell key");
        let d = Draws::new(
            *seed,
            env.address.clone(),
            Stream::new("surface.atlas.v1").expect("valid"),
        );
        let material_land = match (regime.as_str(), model.style.as_str()) {
            ("carbon-rich", _) => 8,
            (_, "plates") => 1,
            (_, "lid") => 2,
            (_, "plains") | (_, "smooth") => 0,
            (_, "ice") => 3,
            (_, "dunes") => 7,
            (_, "lumpy") => 2,
            (_, "bands") => 6,
            (_, "ocean") => 0,
            _ => 2,
        };
        // The world's own address, not this survey's dated one: what stands at
        // a place is the same thing at every date (R3).
        let place_seed = sse_core::draw::lane32::place_seed(seed, &env.address);
        let fill = crate::measured::FillRule::default();
        let octaves = crate::laws::octaves(&s.atlas, model.relief_m());
        Atlas {
            address,
            epoch_myr,
            regime,
            radius_m: env.reference_radius_m,
            sites,
            settings: s.atlas.clone(),
            model,
            detail_key: d.u64(0),
            place_seed,
            regime_age_myr: span
                .map(|x| (t - x.from_gyr) * 1000.0)
                .unwrap_or(t * 1000.0),
            material_land,
            plates: None,
            impacts: None,
            regime_layer: None,
            pools: vec![],
            layers: None,
            weathering: None,
            ice_ground: false,
            airless: false,
            plains_iron: 1.0,
            vents: None,
            renewal_age_myr: None,
            fresh_ice_kg_m2_s: 0.0,
            top_layer: None,
            ice_hops: None,
            tide_cracks: None,
            frozen_air: None,
            stamp_kit: None,
            stamp_cache: Default::default(),
            measured: None,
            unseen_lift_m: 0.0,
            fill_law: crate::laws::unseen_height(&fill),
            pits: vec![],
            fill,
            octaves,
            feature_cache: Default::default(),
            cell_cache: Default::default(),
            ground_cache: Default::default(),
        }
    }

    /// L7: heights from a real world's measured map instead of the generated ground, down to the map's finest
    /// level; finer than that, generated detail fills in only below what the map resolves, and so do generated
    /// craters, shields, plains, landforms and stamps (a feature the map resolves is already in its heights).
    /// Tiles are cached by address, so the address says the heights are measured.
    pub fn with_measured(mut self, m: Option<std::sync::Arc<crate::measured::Measured>>) -> Self {
        if let Some(mw) = &m {
            self.address = self
                .address
                .child_key("measured", &mw.source)
                .expect("valid measured key");
        }
        if let Some(mw) = &m {
            let t = crate::measured::table();
            self.fill = t.fill.clone();
            if let Some(g) = t.worlds.get(&mw.world).and_then(|e| e.fill_gain) {
                self.fill.slope_gain = g;
            }
            self.fill_law = crate::laws::unseen_height(&self.fill);
        }
        self.measured = m;
        self.lay_pits();
        self.unseen_lift_m = self.unseen_lift();
        // RV1: the map holds the real valleys; the drawn ones go.
        if self.measured.is_some() {
            if let Some(ps) = &mut self.plates {
                if let Some(v) = ps.valleys.take() {
                    ps.heights = v.worn_heights.clone();
                }
            }
        }
        self
    }

    /// IF3: the map's mean height less the generated ground's, so that the two meet level where a part map ends.
    // plumbing: two means over a lattice of places spread evenly over the world.
    fn unseen_lift(&self) -> f64 {
        const PLACES: usize = 1024;
        let Some(mw) = self.measured.as_ref().filter(|mw| mw.has_unseen()) else {
            return 0.0;
        };
        let (mut map, mut seen, mut made) = (0.0, 0.0, 0.0);
        for k in 0..PLACES {
            let d = sse_core::sphere::even_place(k, PLACES);
            let w = mw.seen(d);
            map += w * mw.height(d, 0);
            seen += w;
            made += self.generated_height(d, 0, &mut PlateCorners::default()).0;
        }
        map / f64::max(seen, 1.0) - made / PLACES as f64
    }

    /// IF3: whether the map never reached a place, so its ground there is generated, features of every size and all.
    pub fn unseen_at(&self, d: [f64; 3]) -> bool {
        self.measured.as_ref().is_some_and(|mw| mw.seen(d) < 0.5)
    }

    /// L7: the measured heights, if this is a real world's atlas.
    pub fn measured(&self) -> Option<&crate::measured::Measured> {
        self.measured.as_deref()
    }

    /// L7: the smallest feature the measured map resolves, km (none on a generated world): generated features
    /// this size or larger are left out, the map already holds the real ones.
    pub fn resolved_km(&self) -> Option<f64> {
        let mw = self.measured.as_ref()?;
        let sp = self.measured_spacing_m(mw, mw.top()).max(mw.data_spacing_m);
        Some(self.settings.nyquist * sp / 1000.0)
    }

    /// L7: on a real world, the root mean square height of the fill at `wavelength_m` at a direction, metres, and
    /// how it shrinks with size (the fill's Hurst exponent): the same rule the heights carry finer than the map
    /// (fudge L7-fill), so ground drawn finer than the kernel's floor keeps the roughness its place's slope gives it.
    /// None on a generated world, or at a wavelength the map itself holds.
    pub fn fill_rms_at(&self, d: [f64; 3], wavelength_m: f64) -> Option<(f64, f64)> {
        let mw = self.measured.as_ref()?;
        let lt = mw.top_at(d);
        let top = self
            .measured_spacing_m(mw, lt)
            .max(mw.data_spacing_at(d, lt));
        if !(wavelength_m > 0.0 && wavelength_m < top) {
            return None;
        }
        if self.is_pitted_at(wavelength_m) {
            // Pits keep their shape at every size.
            let (_, tall) = self.pits_of(wavelength_m)?;
            return Some((tall.ask(&[mw.crater_share(d)]), 1.0));
        }
        let slope = mw.slope_at(d) / self.measured_spacing_m(mw, lt);
        let rms = self
            .fill_law
            .ask(&[self.fill.slope_gain * slope, wavelength_m]);
        Some((rms, self.fill.hurst))
    }

    /// L7: a measured level's own sample spacing at the face centre, metres (its files keep their own grid,
    /// whatever this atlas's tile size).
    fn measured_spacing_m(&self, mw: &crate::measured::Measured, level: u8) -> f64 {
        let s = mw.samples() as f64;
        self.radius_m * (m::PI / 2.0) / (s * (1u64 << level) as f64)
    }

    /// L7: the worn pits `size_m` across that fill in a real world's map: the share of the ground's marks that size that
    /// impacts made, and how tall the pits stand by the map's roughness here (`sse.crater.pit_height`, fudge L7-fill).
    /// The roughness dates the ground as it does for [`Self::keeps_crater`], but no ground is taken to be younger than
    /// the world's lava plains, the last thing to cover it.
    fn pits_of(&self, size_m: f64) -> Option<(f64, crate::laws::Fixed)> {
        let (mw, ip) = (self.measured.as_ref()?, self.crater_field()?);
        let at_km = self.resolved_km()?;
        let since_lava = mw.lava_date().map_or(0.0, |t| ip.fallen_since(at_km, t));
        let tall = crate::laws::pit_height(
            self.fill.pit_relief,
            size_m,
            ip.fallen_since(at_km, 0.0),
            since_lava,
            ip.fallen_since(size_m / 1000.0, 0.0),
        );
        Some((ip.pitted_share(size_m / 1000.0), tall))
    }

    /// L7: whether impacts alone shaped a real world's ground `wavelength_m` across.
    pub fn is_pitted_at(&self, wavelength_m: f64) -> bool {
        self.pits_of(wavelength_m).is_some_and(|x| x.0 >= 1.0)
    }

    /// L7: [`Self::pits_of`] for every octave of the fill, once the map and the crater history are both known.
    fn lay_pits(&mut self) {
        let sizes = self.octaves.iter().map(|x| x.0 * self.radius_m);
        self.pits = sizes.map_while(|w| self.pits_of(w)).collect();
    }

    /// L7: whether a generated crater is drawn: smaller than the map holds, and on a real world younger than the ground
    /// it is on. Lava plains carry their own date. Elsewhere the map's roughness gives one: relief piles up as the
    /// square root of the craters that made it, so the square of [`crate::measured::Measured::crater_share`] is the
    /// share of the oldest ground's craters found here at the map's scale, and the crater must be among that many
    /// newest. Smaller sizes then fill up sooner, as they do on real ground: young plains lack big craters, not small
    /// ones. A crater two map samples across would show in the map, so the map's roughness answers for it even on dated
    /// lava (fudge L7-craters).
    pub(crate) fn keeps_crater(&self, c: &crate::impacts::Crater) -> bool {
        if !self.fills_at(c.d_km, c.dir) {
            return false;
        }
        if self.unseen_at(c.dir) {
            return true;
        }
        let (Some(mw), Some(ip), Some(at_km)) = (&self.measured, &self.impacts, self.resolved_km())
        else {
            return true;
        };
        let spacing_km = self.measured_spacing_m(mw, mw.top()) / 1000.0;
        if c.d_km < 2.0 * spacing_km {
            if let Some(laid) = mw.lava_plains_at(c.dir) {
                return ip.field.age_s(c) < ip.field.since_s(laid);
            }
        }
        let share = mw.crater_share(c.dir);
        ip.field.newer_share(c, at_km) < share * share
    }

    /// L7: whether a generated feature this size is drawn (on a measured world, only below what the map resolves).
    pub fn fills(&self, size_km: f64) -> bool {
        self.resolved_km().is_none_or(|r| size_km < r)
    }

    /// L7b: the same for a feature centred at a direction: where it reaches a patch of finer measured ground, only below
    /// what the patch resolves, as the patch holds the real ones.
    pub fn fills_at(&self, size_km: f64, d: [f64; 3]) -> bool {
        self.unseen_at(d)
            || self.fills(size_km)
                && self
                    .resolved_near_km(size_km, d)
                    .is_none_or(|r| size_km < r)
    }

    /// [`Self::fills_at`] for a feature placed by latitude and longitude, degrees.
    pub fn fills_near(&self, size_km: f64, lat_deg: f64, lon_deg: f64) -> bool {
        self.fills_at(size_km, from_lat_lon(lat_deg, lon_deg))
    }

    /// L7b: the smallest feature the map resolves, km, at a direction or within `reach_km` of it.
    fn resolved_near_km(&self, reach_km: f64, d: [f64; 3]) -> Option<f64> {
        let mw = self.measured.as_ref()?;
        let (level, data_m) = mw.finest_within(d, reach_km * 1000.0 / self.radius_m);
        let sp = self.measured_spacing_m(mw, level).max(data_m);
        Some(self.settings.nyquist * sp / 1000.0)
    }

    /// L7: the level a measured world reads its map at for `octaves` detail octaves: the coarsest level that
    /// carries them, capped at `top` (the map's finest here).
    fn measured_level_to(&self, mw: &crate::measured::Measured, top: u8, octaves: u32) -> u8 {
        (0..=top)
            .find(|&l| self.octaves_for(self.measured_spacing_m(mw, l)) >= octaves)
            .unwrap_or(top)
    }

    /// The surveyed atlas: heights from the plate history (S2) instead of the
    /// regime sketch. Its address is `shell:surface@`; a sketch atlas is
    /// `shell:sketch@`, so the two never share tile addresses. A world whose
    /// plates never moved keeps the sketch atlas.
    pub fn from_plates(
        s: &SurfaceSettings,
        env: &SurfaceEnvelope,
        seed: &Seed,
        history: &crate::plates::PlateHistory,
        oceans: f64,
        sites: Vec<Site>,
    ) -> Self {
        let mut a = Atlas::new(s, env, seed, history.epoch_myr / 1000.0, sites);
        if history.steps == 0 {
            // No plates ever moved (stagnant lid and the other regimes until
            // S6): the regime sketch stays the height source.
            return a;
        }
        a.address = env
            .address
            .child_key("shell", &format!("surface@{}", a.epoch_myr))
            .expect("valid shell key");
        let raw = crate::plates::cell_heights(s, history, env.gravity_m_s2);
        let sl = crate::plates::sea_level(&raw, env.reference_radius_m, oceans);
        let heights = raw.iter().map(|h| h - sl.unwrap_or(0.0)).collect();
        a.plates = Some(PlateSurface {
            grid: crate::plates::grid_for(history),
            heights,
            continental: history.cells.iter().map(|c| c.continental).collect(),
            age_myr: history
                .cells
                .iter()
                .map(|c| {
                    let last = c
                        .orogeny
                        .last()
                        .map(|o| o.0)
                        .unwrap_or(f64::NEG_INFINITY)
                        .max(c.born_myr);
                    (history.epoch_myr - last).max(0.0)
                })
                .collect(),
            oceans: sl.is_some(),
            land_material: None,
            flow: None,
            net: None,
            valleys: None,
            lakes: None,
            rock_edge: vec![],
            key: a.detail_key,
            hurst: s.atlas.detail_hurst,
            coast_step_m: 0.0,
        });
        if let Some(ps) = &mut a.plates {
            ps.lay_rock_edges();
            ps.lay_coast_step();
        }
        a
    }

    /// The level of the lake over a place whose ground stands `h` metres from
    /// the datum, or None where no lake covers it (PQ17).
    pub fn lake_over(&self, d: [f64; 3], h: f64) -> Option<f64> {
        let ps = self.plates.as_ref()?;
        ps.lake_over(d, ps.grid.cell_at(d), h, &mut PlateCorners::default())
    }

    /// How tall the detail octaves stand together, m: the root of their
    /// squares' sum, as waves of unrelated phase add.
    // plumbing: sums the relief the octaves already carry
    fn fine_relief_m(&self) -> f64 {
        m::sqrt(self.octaves.iter().map(|x| x.1 * x.1).sum::<f64>())
    }

    /// The surveyed atlas after wearing down (S3): heights from the worn cell
    /// grid, rivers, lakes and sediment from its drainage. Works for every
    /// solid world: plates where they moved, the regime sketch elsewhere.
    pub fn from_worn(
        s: &SurfaceSettings,
        env: &SurfaceEnvelope,
        seed: &Seed,
        history: &crate::plates::PlateHistory,
        worn: &crate::wear::Wear,
        sites: Vec<Site>,
    ) -> Self {
        let mut a = Atlas::new(s, env, seed, worn.epoch_myr / 1000.0, sites);
        a.address = env
            .address
            .child_key("shell", &format!("surface@{}", a.epoch_myr))
            .expect("valid shell key");
        let moved = history.steps > 0;
        let nc = worn.heights.len();
        let cell = 4.0 * m::PI * env.reference_radius_m * env.reference_radius_m / nc as f64;
        let grid = crate::plates::grid_for(history);
        let net = rivers::RiverNet::from_wear(worn, s.wear.river_area_cells * cell);
        let relief_m = a.fine_relief_m();
        a.plates = Some(PlateSurface {
            grid,
            heights: worn.heights.clone(),
            valleys: None,
            continental: if moved {
                history.cells.iter().map(|c| c.continental).collect()
            } else {
                vec![false; nc]
            },
            age_myr: if moved {
                history
                    .cells
                    .iter()
                    .map(|c| {
                        let last = c
                            .orogeny
                            .last()
                            .map(|o| o.0)
                            .unwrap_or(c.born_myr)
                            .max(c.born_myr);
                        (history.epoch_myr - last).max(0.0)
                    })
                    .collect()
            } else {
                vec![a.regime_age_myr; nc]
            },
            oceans: worn.sea_level_raw_m.is_some(),
            land_material: (!moved).then_some(a.material_land),
            flow: Some(
                (0..nc)
                    .map(|c| {
                        (
                            worn.river[c],
                            worn.lake[c],
                            worn.sediment_m[c] > 10.0,
                            worn.area_m2[c] / cell,
                        )
                    })
                    .collect(),
            ),
            lakes: Lakes::of(&crate::plates::grid_for(history), worn, relief_m),
            rock_edge: vec![],
            key: a.detail_key,
            hurst: s.atlas.detail_hurst,
            coast_step_m: 0.0,
            net,
        });
        if let Some(ps) = &mut a.plates {
            ps.lay_rock_edges();
            ps.lay_coast_step();
        }
        a.cut_valleys(&s.valleys, worn, moved, cell);
        a
    }

    /// RV1: the rivers' valleys, and the land raised by what they took.
    /// `cell_m2` is a plate cell's area.
    // plumbing: picks the swells the cells can hold and hands the land to the valleys; no law of its own.
    fn cut_valleys(
        &mut self,
        s: &valleys::ValleySettings,
        worn: &crate::wear::Wear,
        moved: bool,
        cell_m2: f64,
    ) {
        let cut = self.plates.as_ref().and_then(|ps| {
            // The land's swells a reach's sixteenth and longer.
            let step = m::sqrt(cell_m2) / 16.0;
            let mut k = 0;
            while k < 40 && self.octave(k).0 * self.radius_m >= step {
                k += 1;
            }
            valleys::Valleys::from_wear(
                s,
                &ps.grid,
                ps.net.as_ref()?,
                worn,
                self.radius_m,
                moved,
                self.detail_key ^ 0x5256_3176_616c_6c65,
                &|d| self.height(d, k).0,
            )
        });
        if let (Some((v, raised)), Some(ps)) = (cut, &mut self.plates) {
            ps.valleys = Some(std::sync::Arc::new(v));
            ps.heights = raised;
            ps.lay_coast_step();
        }
    }

    /// Add S4's impacts and volcanism: crater and shield relief to the fact
    /// floor (each feature only at levels whose spacing can carry it), lava
    /// plains as basalt with their own surface age, and feature tags.
    pub fn with_impacts(
        mut self,
        features: crate::impacts::Features,
        field: crate::impacts::CraterField,
    ) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        self.cell_cache = Default::default();
        self.renewal_age_myr = renewal_mean_age_myr(&field);
        self.impacts = Some(Box::new(ImpactLayer { features, field }));
        self.lay_pits();
        self
    }

    /// IG1: an ice world's bare ground, basin fill and debris are ice; an
    /// airless world's worn-down debris is regolith.
    pub fn with_ice_ground(
        mut self,
        ice: Option<&crate::ice_ground::IceGround>,
        airless: bool,
    ) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        self.ice_ground = ice.is_some_and(|x| x.ice);
        self.airless = airless;
        // Ice ground is the crust: a regime's own deposits laid over it (a
        // hydrocarbon world's organic dunes and plains) stay as they are.
        // An ice regime whose open ice did not last (it sublimed away) is
        // left with rock.
        let ice = self.ice_ground;
        fn land(ice: bool, airless: bool, x: u8) -> u8 {
            let crust = matches!(MATERIALS[x as usize], "basalt" | "granite" | "regolith");
            match (ice, MATERIALS[x as usize]) {
                (true, _) if crust => 3,
                (false, "ice") if airless => 2,
                (false, "ice") => 0,
                _ => x,
            }
        }
        self.material_land = land(ice, airless, self.material_land);
        if let Some(ps) = self.plates.as_mut() {
            ps.land_material = ps.land_material.map(|x| land(ice, airless, x));
        }
        self
    }

    /// L5: how far an airless world's lava plains reflect as iron-rich mare
    /// soil rather than iron-poor highland soil (`ice_ground::plains_iron_share`).
    pub fn with_plains_iron(mut self, share: f64) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.plains_iron = share.clamp(0.0, 1.0);
        self
    }

    /// L5: the world's active vents (`vents::vents`): their floors draw as
    /// new lava and their plumes' deposits fill the tiles' `plume_s` (red
    /// short-chain sulphur, Pele type) and `plume_so2` (SO2 frost, Prometheus
    /// type) channels. None or no vents: nothing changes.
    pub fn with_vents(mut self, s: &crate::vents::VentSettings, v: crate::vents::Vents) -> Self {
        self.ground_cache = Default::default();
        self.vents = (!v.vents.is_empty()).then(|| std::sync::Arc::new((s.clone(), v)));
        self
    }

    /// L5: the world's active vents, if it has any.
    pub fn vents(&self) -> Option<&crate::vents::Vents> {
        self.vents.as_deref().map(|x| &x.1)
    }

    /// PQ12: fresh ice settling on the ground, kg m⁻² s⁻¹ (`fresh_ice::fresh_ice`).
    pub fn with_fresh_ice(mut self, kg_m2_s: Option<f64>) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        self.fresh_ice_kg_m2_s = kg_m2_s.unwrap_or(0.0).max(0.0);
        self
    }

    /// PQ10a: the top layer of open airless ice, from what lands on it (the
    /// fresh ice set by [`Atlas::with_fresh_ice`], dust from space) and the
    /// belts' power into it, W/m², with the field's particles by face (PQ10c).
    /// Call after `with_fresh_ice`. A locked moon's frame: +x toward its
    /// planet, +z its pole, so on a prograde orbit the trailing apex is +y
    /// (the frame the pictures draw a locked moon in, P10b).
    pub fn with_top_layer(
        mut self,
        s: &crate::top_layer::TopLayerSettings,
        belt_w_m2: Option<f64>,
        plasma: Option<crate::top_layer::Plasma>,
    ) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        self.top_layer =
            crate::top_layer::TopLayer::new(s, self.fresh_ice_kg_m2_s, belt_w_m2.unwrap_or(0.0))
                .map(|t| Box::new(t.with_plasma(plasma).table()));
        self
    }

    /// IF1: ice that hops from warm ground to cold, where it does, over the
    /// top layer's own materials. Call after `with_top_layer`.
    pub fn with_ice_hops(
        mut self,
        s: &SurfaceSettings,
        body: &crate::Body,
        env: &crate::SurfaceEnvelope,
        opts: &crate::survey::SurveyOptions,
        seed: &Seed,
    ) -> Self {
        let age_s = self.epoch_myr as f64 * 1.0e6 * sse_core::sheet::YR_JULIAN;
        self.ice_hops = self
            .airless
            .then(|| crate::ice_hops::of_world(s, body, env, opts, age_s))
            .flatten()
            .map(Box::new);
        self.tide_cracks = self
            .airless
            .then(|| crate::tide_cracks::of_world(s, body, env, opts.belt_w_m2, opts.plasma, seed))
            .flatten()
            .map(Box::new);
        self
    }

    /// IF3: the ground of a world whose air is the breath of its own ice, from
    /// the finished land and its climate.
    // plumbing: gathers the land's heights over the whole world at a coarse step.
    pub fn with_frozen_air(
        mut self,
        s: &SurfaceSettings,
        c: &sse_climate::conditions::Conditions,
    ) -> Self {
        const STEPS: i64 = 64;
        if !self.airless || s.top_layer.frozen_air.is_none() {
            return self;
        }
        let Some((chain, gas)) = crate::frozen_air::of_climate(&s.climate, c) else {
            return self;
        };
        let mut spots = vec![];
        for face in 0..6u8 {
            let Some(key) = TileKey::new(face, 0, 0, 0) else {
                continue;
            };
            let g = self.tile_ground(key, STEPS);
            for (k, h) in g.height.iter().enumerate() {
                let at = |i: usize| -1.0 + 2.0 * (i as f64 + 0.5) / STEPS as f64;
                let (u, v) = (at(k % STEPS as usize), at(k / STEPS as usize));
                let (a, b) = (m::tan(u * m::PI / 4.0), m::tan(v * m::PI / 4.0));
                let (a, b) = (a * a, b * b);
                let dir = direction(face, u, v);
                spots.push(crate::frozen_air::Spot {
                    dir,
                    area: (1.0 + a) * (1.0 + b) / m::pow(1.0 + a + b, 1.5),
                    height_m: *h,
                    rough: self.seen_rough(dir),
                });
            }
        }
        let w = crate::frozen_air::Ground {
            chain,
            gas,
            lean_rad: c.obliquity_deg.to_radians(),
            radius_m: self.radius_m,
            spots: &spots,
            measured: self.measured.is_some(),
            key: crate::place_hash::fnv1a32(&format!("{}#frozen-air", c.address)) as u64,
        };
        self.frozen_air = crate::frozen_air::FrozenAir::new(&s.top_layer, &w).map(Box::new);
        // Made ground now stands at the ice's top where it filled.
        self.ground_cache = Default::default();
        self
    }

    /// IF3: how rough measured ground is, 0 to 1; None where no map reaches.
    pub(crate) fn seen_rough(&self, d: [f64; 3]) -> Option<f64> {
        let mw = self.measured.as_ref()?;
        (mw.seen(d) >= 0.5).then(|| mw.crater_share(d))
    }

    /// IF3: the ground of a world whose air is the breath of its own ice.
    pub fn frozen_air(&self) -> Option<&crate::frozen_air::FrozenAir> {
        self.frozen_air.as_deref()
    }

    /// IF3: a finished height with the ice that fills low ground on it.
    pub(crate) fn iced(&self, h: f64) -> f64 {
        self.frozen_air.as_ref().map_or(h, |f| f.filled(h))
    }

    /// IF2: the lines its daily tide cracked, if it has any.
    pub fn tide_cracks(&self) -> Option<&crate::tide_cracks::TideCracks> {
        self.tide_cracks.as_deref()
    }

    /// SW1: weather bare ground by its exposure age.
    /// GU3b: stamp the landform table's features the fact floor's tiles can
    /// carry into the heights, read through the settings in force.
    pub fn with_landforms(mut self, s: &SurfaceSettings, gravity_m_s2: f64) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        self.stamp_kit = Some(std::sync::Arc::new(stamps::StampKit {
            surf: s.clone(),
            gs: crate::ground::settings(),
            table: crate::landforms::table(),
            gravity: gravity_m_s2,
        }));
        self
    }

    /// The stamped landform one cell holds (face, cell level, i, j), if any.
    pub fn stamp_at(&self, cell: [u32; 4]) -> Option<stamps::Stamp> {
        stamps::Run::new(self)?
            .at_cell(cell)
            .filter(|x| self.fills_at(x.size_m / 1000.0, x.dir))
    }

    /// Every stamped landform (all sizes the table stamps) whose centre lies
    /// within `radius_m` of `d`: a region scan.
    /// Only features of `min_size_m` or more (the scan skips smaller
    /// classes). Also the scan's work and a whole-world chart's, in
    /// candidate cells.
    pub fn stamps_in(
        &self,
        d: [f64; 3],
        radius_m: f64,
        min_size_m: f64,
    ) -> (Vec<stamps::Stamp>, u64, u64) {
        match stamps::Run::new(self) {
            Some(mut run) => {
                let ang = radius_m / self.radius_m;
                let (region, world) = run.scan_work(ang, min_size_m);
                let mut found = run.stamps_in(d, ang, min_size_m);
                // L7: on a real world only what the measured map cannot hold.
                found.retain(|x| self.fills_at(x.size_m / 1000.0, x.dir));
                (found, region, world)
            }
            None => (vec![], 0, 0),
        }
    }

    /// GU3b: the stamped landforms within `radius_m` of a direction, from the
    /// tiles at `level` (most features at the fact floor's level).
    // plumbing: which tile a direction falls in
    pub fn stamps_near(&self, d: [f64; 3], radius_m: f64, level: u8) -> Vec<stamps::Stamp> {
        let Some(mut run) = stamps::Run::new(self) else {
            return vec![];
        };
        let (f, u, v) = face_of(d);
        let n = (1u64 << level) as f64;
        let x = (m::floor((u + 1.0) * 0.5 * n).max(0.0) as u64).min((1u64 << level) - 1) as u32;
        let y = (m::floor((v + 1.0) * 0.5 * n).max(0.0) as u64).min((1u64 << level) - 1) as u32;
        let Some(key) = TileKey::new(f, level, x, y) else {
            return vec![];
        };
        let r = self.radius_m;
        run.stamps_for(key)
            .into_iter()
            .filter(|s| self.fills_at(s.size_m / 1000.0, s.dir))
            .filter(|s| angle(s.dir, d) * r <= radius_m)
            .collect()
    }

    pub fn with_weathering(mut self, w: Option<crate::weathering::Weathering>) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        self.weathering = w.filter(|x| x.active);
        self
    }

    /// Add S6's regime landforms (and a giant's cloud deck): relief band-limited
    /// by each landform's width, cover and material inside regions, cloud
    /// albedo and cloud-top heights, tags.
    pub fn with_regime(mut self, rs: crate::regimes::RegimeSurface) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        if let Some(deck) = &rs.clouds {
            self.model = self.model.with_jets(deck.jets);
        }
        self.pools = pools::pools(&self, &rs.landforms);
        self.regime_layer = Some(Box::new(rs));
        self
    }

    /// Add S7's layers (cover, deposits, built layer, GM edits), then settle
    /// the GM's height pins: each becomes a smooth bump sized so that the
    /// fact-floor height at the pin equals the pinned height, measured on the
    /// terrain as it stands with every earlier pin in place.
    pub fn with_layers(mut self, mut l: crate::cover::Layers) -> Self {
        // What stamps read changed: start their cache again.
        self.stamp_cache = Default::default();
        self.feature_cache = Default::default();
        self.ground_cache = Default::default();
        let pins = std::mem::take(&mut l.pins);
        let max = l.max_relief_m;
        self.layers = Some(Box::new(l));
        let level = self.level_for(self.settings.fact_floor_m);
        let rk = self.radius_m / 1000.0;
        let min_w = self.settings.nyquist * self.spacing_m(level) / 1000.0;
        for p in pins {
            let before = self.height_at(p.dir, level);
            let delta = p.height_m - before;
            let (la, lo) = lat_lon(p.dir);
            let ly = self.layers.as_mut().expect("just set");
            ly.landforms.push(crate::regimes::Landform {
                id: p.id.clone(),
                kind: "pin".into(),
                dir: p.dir,
                axis: None,
                lat_deg: la,
                lon_deg: lo,
                size_km: 2.0 * p.radius_km,
                width_km: (2.0 * p.radius_km).max(min_w),
                bend_km: None,
                height_m: delta,
                formed_myr: p.at_myr,
                cover: None,
                material: None,
                cause: format!(
                    "pinned by the GM at {:.0} Myr to {:.0} m (the ground stood at {:.0} m)",
                    p.at_myr, p.height_m, before
                ),
            });
            if let Some(a) = ly.applied.iter_mut().find(|a| a.id == p.id) {
                a.note = format!(
                    "{}; the ground stood at {:.0} m, raised by {:.0} m over {:.1} km",
                    a.note, before, delta, p.radius_km
                );
                if delta.abs() > max {
                    a.impossible = Some(format!(
                        "moving the ground {:.0} m by hand exceeds the {:.0} m rock can hold up here",
                        delta, max
                    ));
                }
            }
            let _ = rk;
        }
        self
    }

    /// PQ15: the phase of the year (0 = northern spring) at the date where
    /// the orbit that makes the world's year has this mean anomaly
    /// (radians); none without layers or without a date. The season is part
    /// of the ask, never set on the atlas, so one kept atlas serves every
    /// date in its grain (KR2).
    pub fn year_phase_of(&self, mean_anomaly: Option<f64>) -> Option<f64> {
        let ly = self.layers.as_ref()?;
        mean_anomaly
            .map(|ma| sse_climate::ebm::year_phase_at(&ly.climate.world.climate.conditions, ma))
    }

    /// KR2: what the store needs of a kept atlas: about how many bytes it
    /// holds, and a fingerprint of everything it says (the stamp cache it
    /// fills as tiles are built is left out: it is a pure function of the
    /// rest, and its size changes with use). The plate grid is fingerprinted
    /// by its numbers; its Debug form shows only the cell count.
    pub fn weigh(&self) -> (usize, sse_kept::Key) {
        let mut h = sse_kept::Hashing::new("sse-surface.atlas");
        let rest = format!(
            "{:?}|{}|{}|{:?}|{:?}|{}|{:?}|{:?}|{:?}|{}|{:?}|{:?}|{:?}|{}|{}|{:?}|{:?}",
            self.address,
            self.epoch_myr,
            self.regime,
            self.radius_m.to_bits(),
            self.sites,
            self.detail_key,
            self.settings,
            self.model,
            self.regime_age_myr.to_bits(),
            self.material_land,
            self.impacts,
            self.regime_layer,
            self.layers,
            self.ice_ground,
            self.airless,
            (
                self.renewal_age_myr,
                self.fresh_ice_kg_m2_s.to_bits(),
                &self.weathering
            ),
            (
                &self.top_layer,
                &self.ice_hops,
                &self.tide_cracks,
                &self.stamp_kit
            ),
        );
        h.text(&rest);
        let mut bytes = rest.len();
        if let Some(p) = &self.plates {
            let _ = h.value(&(
                &p.heights,
                &p.continental,
                &p.age_myr,
                p.oceans,
                p.land_material,
            ));
            let _ = h.value(&p.flow);
            h.text(&format!("{:?}|{:?}", p.grid, p.net));
            if let Some(v) = &p.valleys {
                h.text(&format!("{v:?}"));
                bytes += v.bytes();
            }
            // Height, age and two flags a cell, its direction and neighbours
            // on the grid (MEM1: these last were left out), and what the wear
            // left: its flow, net and lakes.
            bytes += p.heights.len() * (18 + size_of::<[f64; 3]>() + size_of::<[usize; 4]>())
                + p.flow.as_ref().map_or(0, |f| size_of_val(&f[..]))
                + p.net.as_ref().map_or(0, |_| p.heights.len() * 18)
                + p.lakes.as_ref().map_or(0, |l| l.own.len() * 26);
        }
        (bytes, h.finish())
    }

    /// Let go of what tile builds have left here for the next ones: the
    /// tiles' grounds, craters and stamps. Each is a pure function of the
    /// atlas, so a later tile works its own out again to the same bits.
    pub fn drop_own_working(&self) {
        fn empty<T: Default>(m: &std::sync::Mutex<T>) {
            *m.lock().unwrap_or_else(|e| e.into_inner()) = T::default();
        }
        empty(&self.stamp_cache);
        empty(&self.feature_cache);
        empty(&self.cell_cache);
        empty(&self.ground_cache);
    }

    pub fn layers(&self) -> Option<&crate::cover::Layers> {
        self.layers.as_deref()
    }

    /// Thick-sediment flags per plate cell (S3), when the atlas was worn.
    pub(crate) fn sediment_cells(&self) -> Option<Vec<bool>> {
        self.plates
            .as_ref()
            .and_then(|p| p.flow.as_ref())
            .map(|f| f.iter().map(|x| x.2).collect())
    }

    /// Whether the world's plates moved (a mobile lid): its rocks were
    /// carried, folded and tilted. False for a world whose lid never moved.
    pub fn plates_moved(&self) -> bool {
        self.plates
            .as_ref()
            .is_some_and(|p| p.land_material.is_none())
    }

    /// The height a tile at `level` gives at a direction, m (the same sum
    /// `build` makes for a sample there).
    pub fn height_at(&self, d: [f64; 3], level: u8) -> f64 {
        self.heights(level).at(d)
    }

    /// A reader of heights at `level` that keeps each tile's features and
    /// landforms once gathered, for many reads close together (a path).
    pub fn heights(&self, level: u8) -> Heights<'_> {
        Heights {
            atlas: self,
            level,
            tiles: vec![],
        }
    }

    fn tile_key_at(&self, d: [f64; 3], level: u8) -> TileKey {
        let (f, u, v) = face_of(d);
        let n = 1u64 << level;
        let ix = (((u + 1.0) * 0.5 * n as f64) as i64).clamp(0, n as i64 - 1) as u32;
        let iy = (((v + 1.0) * 0.5 * n as f64) as i64).clamp(0, n as i64 - 1) as u32;
        TileKey::new(f, level, ix, iy).expect("key in range")
    }

    /// Tile centre and half its diagonal (angle, with margin for the warp).
    fn centre_half(&self, key: TileKey) -> ([f64; 3], f64) {
        let n = (1u64 << key.level) as f64;
        let centre = direction(
            key.face,
            -1.0 + 2.0 * (key.x as f64 + 0.5) / n,
            -1.0 + 2.0 * (key.y as f64 + 0.5) / n,
        );
        let half =
            1.5 * self.spacing_m(key.level) * self.settings.tile_samples as f64 / self.radius_m;
        (centre, half)
    }

    pub fn regime_surface(&self) -> Option<&crate::regimes::RegimeSurface> {
        self.regime_layer.as_deref()
    }

    /// Tolerance terms from regime landforms and cloud bands, m.
    fn regime_tolerance_m(&self, child_level: u8) -> f64 {
        if self.regime_layer.is_none() && self.layers.is_none() {
            return 0.0;
        }
        let parent = child_level.saturating_sub(1);
        let (sp_p, min_p, min_c) = (
            self.spacing_m(parent),
            self.min_feature_km(parent),
            self.min_feature_km(child_level),
        );
        let mut added: f64 = 0.0;
        let mut carried: f64 = 0.0;
        for l in self.all_landforms() {
            let k = crate::regimes::landform_curvature(&l.kind);
            if k == 0.0 || pools::liquid_of(l).is_some() {
                continue;
            }
            if l.bend_km.is_some() && l.width_km < min_p {
                // A fault cliff stands at every level whose samples carry its
                // bent ground, its face as sharp as they can hold.
                added = added.max(0.6 * l.height_m.abs());
                continue;
            }
            if l.width_km >= min_c && l.width_km < min_p {
                added = added.max(1.2 * l.height_m.abs());
            }
            if l.width_km >= min_p {
                let hw = 0.5 * l.width_km * 1000.0;
                carried = carried.max(k * l.height_m.abs() * (sp_p / hw) * (sp_p / hw) / 16.0);
            }
        }
        // Authored craters (S7), as S4's craters.
        let mut cr_added: f64 = 0.0;
        let mut cr_carried: f64 = 0.0;
        if let Some(ly) = &self.layers {
            let s = &ly.impact_settings;
            let ground = crate::laws::CraterGround::new(ly.gravity, ly.ice_km);
            for (d, relief) in &ly.crater_relief {
                if *d >= min_c && *d < min_p {
                    cr_added = cr_added.max(*relief);
                }
                if *d >= min_p {
                    cr_carried =
                        cr_carried.max(crate::impacts::crater_curvature_err(s, &ground, *d, sp_p));
                }
            }
        }
        added = added.max(cr_added);
        carried = carried.max(cr_carried);
        let clouds = self
            .regime_layer
            .as_ref()
            .and_then(|r| r.clouds.as_ref())
            .map_or(0.0, |c| {
                let amp = 0.5 * c.scale_height_km * 1000.0;
                let bw = c.narrowest_band_km(self.radius_m / 1000.0) * 1000.0;
                let x = m::PI * sp_p / bw.max(1.0);
                amp * (0.25 * x * x).min(1.0)
            });
        2.0 * (added + carried) + clouds + pools::tolerance_m(&self.pools, sp_p)
    }

    pub fn features(&self) -> Option<&crate::impacts::Features> {
        self.impacts.as_ref().map(|x| &x.features)
    }

    /// GU3: the crater field the small craters are drawn from (None where
    /// no impact history ran), for counts below the fact floor.
    pub fn crater_field(&self) -> Option<&crate::impacts::CraterField> {
        self.impacts
            .as_ref()
            .filter(|x| x.features.surface_from_myr.is_some())
            .map(|x| &x.field)
    }

    /// Smallest feature (crater diameter, shield width) a level carries, km.
    pub fn min_feature_km(&self, level: u8) -> f64 {
        self.settings.nyquist * self.spacing_m(level) / 1000.0
    }

    /// Size bands of small craters a level carries.
    fn bands_at(&self, level: u8) -> u32 {
        let Some(ip) = &self.impacts else { return 0 };
        if ip.features.surface_from_myr.is_none() {
            return 0;
        }
        let min = self.min_feature_km(level);
        let mut k = 0u32;
        while k < 40 && ip.field.band(ip.features.listed_d_km, k).1 > min {
            k += 1;
        }
        k
    }

    /// Tolerance terms from craters and shields between a parent and child level, m.
    fn impact_tolerance_m(&self, child_level: u8) -> f64 {
        let Some(ip) = &self.impacts else { return 0.0 };
        if ip.features.surface_from_myr.is_none() {
            return 0.0;
        }
        let parent = child_level.saturating_sub(1);
        let (sp_p, min_p, min_c) = (
            self.spacing_m(parent),
            self.min_feature_km(parent),
            self.min_feature_km(child_level),
        );
        let s = ip.field.settings();
        let ground = ip.field.ground();
        let relief = |d: f64| {
            let (_, a, b, c) = crate::impacts::crater_shape(s, ground, d);
            a + b + c
        };
        // Craters entering at the child level (at most min_p across), fresh.
        let added = if min_c < min_p { relief(min_p) } else { 0.0 };
        // Curvature of craters both carry, worst at the smallest of each shape.
        let gs = s.g_ref_m_s2 / ground.gravity.max(1e-6);
        let curved = |d: f64| crate::impacts::crater_curvature_err(s, ground, d, sp_p);
        let mut carried = [
            min_p,
            s.simple_complex_km * gs,
            s.peak_ring_km * gs,
            s.multi_ring_km * gs,
        ]
        .iter()
        .filter(|d| **d >= min_p)
        .map(|d| curved(*d))
        .fold(0.0, f64::max);
        if ground.ice_km > 0.0 {
            // In ice the form changes sooner, and where depends on how much
            // of the hole is ice: look all the way up, each size standing for
            // those a step below it (the error falls no faster than 1/D²).
            const STEP: f64 = 1.1;
            let mut d = min_p;
            while d < 2.2 * self.radius_m / 1000.0 {
                d *= STEP;
                carried = carried.max(curved(d) * STEP * STEP);
            }
        }
        let mut sh_added: f64 = 0.0;
        let mut sh_carried: f64 = 0.0;
        for sh in &ip.features.shields {
            let w = 2.0 * sh.radius_km;
            if w >= min_c && w < min_p {
                sh_added = sh_added.max(sh.height_m);
            }
            if w >= min_p {
                let rr = sh.radius_km * 1000.0;
                // |f''| up to 8 H / R² for the shield, plus the caldera's 0.03 H × 2 / 0.05².
                let k = 8.0 * sh.height_m + 24.0 * sh.height_m;
                sh_carried = sh_carried.max(k * (sp_p / rr) * (sp_p / rr) / 16.0);
            }
        }
        // Twice each, for overlapping features.
        2.0 * (added + carried + sh_added + sh_carried)
    }

    /// Whether heights come from the plate history.
    pub fn has_plates(&self) -> bool {
        self.plates.is_some()
    }

    pub fn relief_m(&self) -> f64 {
        self.model.relief_m()
    }

    pub fn settings(&self) -> &AtlasSettings {
        &self.settings
    }

    /// Sample spacing at the face centre at a level, metres.
    pub fn spacing_m(&self, level: u8) -> f64 {
        self.radius_m * (m::PI / 2.0) / (self.settings.tile_samples as f64 * (1u64 << level) as f64)
    }

    /// The coarsest level whose spacing is at or below `floor_m`.
    pub fn level_for(&self, floor_m: f64) -> u8 {
        let mut l = 0u8;
        while l < 30 && self.spacing_m(l) > floor_m {
            l += 1;
        }
        l
    }

    /// The width (radians) and height (m) of the `k`th octave of detail.
    fn octave(&self, k: u32) -> (f64, f64) {
        self.octaves[k as usize]
    }

    /// The shortest wave ground read with this many octaves carries, m.
    fn least_wave_m(&self, octaves: u32) -> f64 {
        match octaves.checked_sub(1) {
            Some(k) => self.octave(k).0 * self.radius_m,
            None => 2.0 * self.octave(0).0 * self.radius_m,
        }
    }

    /// L7k: the smallest size a coast wanders by on ground read with this many
    /// octaves, as an angle. Ground with none is the history's own: the
    /// cover's grid reads it for the basins, whose currents and rain follow
    /// the ocean's shape and not each bay, and one cell of a cape there would
    /// cut a basin in two.
    // plumbing: which sizes a sample spacing carries
    fn coast_least(&self, octaves: u32) -> f64 {
        if octaves == 0 {
            f64::INFINITY
        } else {
            self.least_wave_m(octaves) / self.radius_m
        }
    }

    /// Detail octaves carried at a level.
    pub fn octaves_at(&self, level: u8) -> u32 {
        self.octaves_for(self.spacing_m(level))
    }

    /// Detail octaves carried at a sample spacing, metres.
    fn octaves_for(&self, spacing_m: f64) -> u32 {
        let sp = spacing_m / self.radius_m.max(1.0);
        let mut k = 0u32;
        while k < 40 && self.octave(k).0 >= self.settings.nyquist * sp {
            k += 1;
        }
        k
    }

    /// Stated tolerance for a child tile averaged 2 × 2 against its parent,
    /// metres: the full amplitude of the octaves the child adds; the
    /// curvature of each octave both carry over one parent cell (about
    /// (π s / λ)² / 4 of its amplitude, s the parent spacing); the same for the
    /// sketch's smallest bumps (about 0.077 rad across); and rounding.
    pub fn tolerance_m(&self, child_level: u8) -> f64 {
        let parent = child_level.saturating_sub(1);
        let (lo, hi) = (self.octaves_at(parent), self.octaves_at(child_level));
        let sp = self.spacing_m(parent) / self.radius_m.max(1.0);
        let added: f64 = (lo..hi).map(|k| self.octave(k).1).sum();
        let carried: f64 = (0..lo)
            .map(|k| {
                let (lambda, amp) = self.octave(k);
                let x = m::PI * sp / lambda;
                amp * (0.25 * x * x).min(1.0)
            })
            .sum();
        // Smallest smooth feature: the sketch's bumps, or two plate cells.
        let scale = match &self.plates {
            Some(ps) => 2.0 * (m::PI / 2.0) / ps.grid.n as f64,
            None => 0.077,
        };
        let x = m::PI * sp / scale;
        let sketch = self.model.relief_m() * (0.25 * x * x).min(1.0);
        added
            + carried
            + sketch
            + 0.1
            + self.impact_tolerance_m(child_level)
            + self.regime_tolerance_m(child_level)
            + stamps::tolerance_m(self, child_level)
            + self
                .plates
                .as_ref()
                .filter(|_| self.measured.is_none())
                .map_or(0.0, |ps| {
                    ps.coast_tolerance_m(sp, self.coast_least(lo), self.coast_least(hi))
                })
            + match self.plates.as_ref().and_then(|ps| ps.valleys.as_ref()) {
                Some(v) if self.measured.is_none() => v.tolerance_m(
                    self.spacing_m(parent),
                    self.least_wave_m(lo),
                    self.least_wave_m(hi),
                ),
                _ => 0.0,
            }
    }

    /// PQ7: the ground lava floods over, metres: this atlas's own heights
    /// keeping only the detail octaves at least `min_wavelength_km` long, so a
    /// flood's edge depends on the flood's size and never on a tile's level.
    /// Running rivers' valleys are not in it: they are younger than the flood,
    /// and cut the lava too ([`Self::carved_last`]).
    pub fn flood_ground(&self, d: [f64; 3], min_wavelength_km: f64) -> f64 {
        let rk = self.radius_m / 1000.0;
        let mut k = 0u32;
        while k < 40 && self.octave(k).0 * rk >= min_wavelength_km {
            k += 1;
        }
        self.height(d, k).0
    }

    /// Height at a direction carrying `octaves` detail octaves, metres.
    pub fn height(&self, d: [f64; 3], octaves: u32) -> (f64, crate::sketch::Point) {
        self.height_near(d, octaves, &mut PlateCorners::default())
    }

    /// [`Self::height`] for a run of neighbouring samples (GA2: the plate
    /// grid's corner cells are reused while the samples stay in one square).
    pub(crate) fn height_near(
        &self,
        d: [f64; 3],
        octaves: u32,
        last: &mut PlateCorners,
    ) -> (f64, crate::sketch::Point) {
        if let Some(mw) = &self.measured {
            let seen = mw.seen(d);
            if seen >= 1.0 {
                return self.measured_height(mw, d, octaves);
            }
            let (made, mut p) = self.generated_height(d, octaves, last);
            let mut h = made + self.unseen_lift_m;
            if seen > 0.0 {
                let (map, q) = self.measured_height(mw, d, octaves);
                h += (map - h) * seen;
                p = q;
            }
            p.height_m = h;
            return (h, p);
        }
        self.generated_height(d, octaves, last)
    }

    /// The generated ground's own height, measured map or not.
    fn generated_height(
        &self,
        d: [f64; 3],
        octaves: u32,
        last: &mut PlateCorners,
    ) -> (f64, crate::sketch::Point) {
        // The plate history sets all three of the sketch's values, so a
        // plate world never works the sketch out (KR5).
        let p = if let Some(ps) = &self.plates {
            let h = ps.at_near(d, self.coast_least(octaves), last);
            let [a_lo, a_hi] = self.model.def().albedo;
            let liquid = ps.oceans && h < 0.0;
            crate::sketch::Point {
                height_m: h,
                albedo: if liquid { a_lo } else { a_hi },
                liquid,
            }
        } else {
            self.model.at(d)
        };
        let mut h = p.height_m;
        if self.model.style != "bands" {
            for k in 0..octaves {
                let (lambda, amp) = self.octave(k);
                let f = 1.0 / lambda;
                h += amp * value_noise(self.detail_key, k, [d[0] * f, d[1] * f, d[2] * f]);
            }
            // Craters and lava lie on the old valleys of a dry world.
            if !self.rivers_run() {
                h = self.carved(d, h, octaves);
            }
        }
        (h, p)
    }

    /// RV1: rivers run on the world now, so their valleys are cut through
    /// whatever stands in their way.
    fn rivers_run(&self) -> bool {
        self.plates
            .as_ref()
            .and_then(|ps| ps.valleys.as_ref())
            .is_some_and(|v| v.run_now)
    }

    /// DM1: where its river valleys are deep enough for a wall this high,
    /// the shortest first (see [`valleys::Valleys::deep_steps`]). None on a
    /// world whose valleys are not known: never worn, never wet, or a
    /// measured map with its own.
    pub fn deep_steps(&self, height_m: f64) -> Vec<valleys::Step> {
        self.plates
            .as_ref()
            .and_then(|ps| ps.valleys.as_ref())
            .map_or(vec![], |v| v.deep_steps(height_m))
    }

    /// DM1: every river's steps, the deepest valley first (see
    /// [`valleys::Valleys::river_steps`]).
    pub fn river_steps(&self) -> Vec<valleys::Step> {
        self.plates
            .as_ref()
            .and_then(|ps| ps.valleys.as_ref())
            .map_or(vec![], |v| v.river_steps())
    }

    /// DM1: the river that runs by `d` now, followed down for `run_m` in
    /// steps of `step_m` (see [`valleys::Valleys::course`]).
    pub fn river_course(&self, d: [f64; 3], run_m: f64, step_m: f64) -> Vec<valleys::Step> {
        let Some(ps) = self.plates.as_ref() else {
            return vec![];
        };
        ps.valleys
            .as_ref()
            .filter(|v| v.run_now)
            .map_or(vec![], |v| v.course(d, ps.grid.cell_at(d), run_m, step_m))
    }

    /// RV1: the height at `d` once its river valleys are cut into `h`, as
    /// ground read with this many octaves shows them.
    fn carved(&self, d: [f64; 3], h: f64, octaves: u32) -> f64 {
        match &self.plates {
            Some(ps) => match &ps.valleys {
                Some(v) => v.carve(d, ps.grid.cell_at(d), h, self.least_wave_m(octaves)),
                None => h,
            },
            None => h,
        }
    }

    /// RV1: the valleys running rivers cut through all the land's features
    /// (see [`Self::carved`]; a dry world's are in its height already).
    pub(crate) fn carved_last(&self, d: [f64; 3], h: f64, octaves: u32) -> f64 {
        if self.rivers_run() {
            self.carved(d, h, octaves)
        } else {
            h
        }
    }

    /// L7: a measured world's height: the map at the level the octaves ask for; past the map's finest level,
    /// the generated detail octaves the map cannot resolve (the fill). Albedo stays the generated ground's; a
    /// world with oceans is wet below its datum.
    fn measured_height(
        &self,
        mw: &crate::measured::Measured,
        d: [f64; 3],
        octaves: u32,
    ) -> (f64, crate::sketch::Point) {
        // L7b: inside a detail area the finer tiles; across its outer ring a blend of them and the globe, so the
        // patch has no edge (both carry their own fill below their finest level).
        let w = mw.detail_weight(d);
        let h = if w >= 1.0 {
            self.measured_height_from(mw, d, octaves, mw.top_at(d))
        } else if w <= 0.0 {
            self.measured_height_from(mw, d, octaves, mw.top())
        } else {
            let fine = self.measured_height_from(mw, d, octaves, mw.top_at(d));
            let globe = self.measured_height_from(mw, d, octaves, mw.top());
            globe + (fine - globe) * w
        };
        let mut p = match &self.plates {
            Some(ps) => {
                let [a_lo, a_hi] = self.model.def().albedo;
                let liquid = ps.oceans && h < self.sea_stands_m(d, octaves);
                crate::sketch::Point {
                    height_m: h,
                    albedo: if liquid { a_lo } else { a_hi },
                    liquid,
                }
            }
            None => self.model.at(d),
        };
        p.height_m = h;
        (h, p)
    }

    /// L7n: whether the sea lies over a place whose finished ground stands at `h`. `p` was read before the generated
    /// detail, the craters and the landforms were added, and those lift a shallow sea's floor out of it and dip a low
    /// shore under it, so the finished ground draws the coast. Ground that only a pit or a valley takes below the sea,
    /// with land round it higher than the detail stands, keeps the sea out.
    // plumbing: compares the finished ground with the sea's level; how high each stands is the layers'
    pub(crate) fn under_sea(
        &self,
        p: &crate::sketch::Point,
        d: [f64; 3],
        h: f64,
        octaves: u32,
    ) -> bool {
        match &self.plates {
            Some(ps) if ps.oceans => {
                let sea = self.sea_stands_m(d, octaves);
                h < sea && p.height_m < sea + self.fine_relief_m()
            }
            _ => p.liquid,
        }
    }

    /// L7m: the level the sea stands at at a direction, m from the datum, or would stand at were the ground low enough:
    /// the datum on every generated world, and on a measured one but where its map says otherwise
    /// ([`crate::measured::Measured::water_m`]).
    pub fn sea_stands_m(&self, d: [f64; 3], octaves: u32) -> f64 {
        self.measured().map_or(0.0, |mw| {
            mw.water_m(d, self.measured_level_to(mw, mw.top(), octaves))
        })
    }

    /// TS2: whether a place lies in one of the seas and lakes that are landforms.
    pub(crate) fn in_pool(&self, d: [f64; 3]) -> bool {
        pools::holds(&self.pools, d, self.radius_m / 1000.0)
    }

    /// Whether the world holds a sea at all, open or frozen over.
    pub fn has_sea(&self) -> bool {
        self.plates.as_ref().is_some_and(|ps| ps.oceans)
    }

    /// L7: a measured world's height read with `lt` as its finest level: the map at the level the octaves ask for,
    /// then past `lt` the fill.
    fn measured_height_from(
        &self,
        mw: &crate::measured::Measured,
        d: [f64; 3],
        octaves: u32,
        lt: u8,
    ) -> f64 {
        let lv = self.measured_level_to(mw, lt, octaves);
        let mut h = mw.height(d, lv);
        if lv == lt {
            // Where impacts shaped the ground, the fill is worn pits, as many as have fallen there. Elsewhere it
            // carries on from the measured ground's own steepness: each octave as tall as the map's local
            // slope times its wavelength (times the calibrated gain), so the Himalaya's hillsides come out rough and
            // the plains' smooth. The world-wide sketch relief would make every place equally (and far too) smooth.
            // Octaves the map's own samples already carry are not added again; finer ones are as tall as the map's
            // slope times the wavelength up to the corner, and level above it, where what the map misses stops growing.
            let top = self
                .measured_spacing_m(mw, lt)
                .max(mw.data_spacing_at(d, lt));
            let mut k0 = 0;
            while k0 < 40 && self.octave(k0).0 * self.radius_m >= top {
                k0 += 1;
            }
            if k0 < octaves {
                let slope = mw.slope_at_level(d, lt) / self.measured_spacing_m(mw, lt);
                let base = self.fill.slope_gain * slope / noise_rms();
                let carved = self.crater_field().map_or(1.0, |ip| ip.wet_share());
                let marked = mw.crater_share(d);
                for k in k0..octaves {
                    let (lambda, _) = self.octave(k);
                    let f = 1.0 / lambda;
                    let p = [d[0] * f, d[1] * f, d[2] * f];
                    let pits = self.pits.get(k as usize);
                    let pitted = pits.map_or(0.0, |x| x.0);
                    if let Some((_, tall)) = pits.filter(|x| x.0 > 0.0) {
                        h += pitted * tall.ask(&[marked]) * worn_pits(self.detail_key, k, p);
                    }
                    if pitted >= 1.0 {
                        continue;
                    }
                    let amp = (1.0 - pitted) * self.fill_law.ask(&[base, lambda * self.radius_m]);
                    let n = value_noise(self.detail_key, k, p);
                    // Ridged on steep ground: folding the noise makes sharp crests and rounded hollows, as erosion
                    // leaves mountains; plains keep the plain noise, and so does ground no water ever cut.
                    let r = carved * self.fill.ridge * (slope * 20.0).min(1.0);
                    let folded = (noise_rms() * 1.6 - 2.0 * n.abs()) * 1.0;
                    h += amp * (n * (1.0 - r) + folded * r);
                }
                if self.plates.as_ref().is_some_and(|ps| ps.oceans) {
                    let sea = mw.water_m(d, lv);
                    let map = mw.height(d, lv) - sea;
                    h = sea + kept_ashore(map, h - sea, mw.shore_step_at(d, lt));
                }
            }
        }
        h
    }

    /// The deepest level a survey state discloses for this tile.
    pub fn max_level(&self, state: SurveyState, key: &TileKey) -> Option<u8> {
        match state {
            SurveyState::Unexamined => None,
            SurveyState::Scanned => Some(0),
            SurveyState::Surveyed => Some(self.level_for(self.settings.fact_floor_m)),
            SurveyState::Landed => {
                if self.in_site(key) {
                    Some(self.level_for(self.settings.site_floor_m))
                } else {
                    Some(self.level_for(self.settings.fact_floor_m))
                }
            }
        }
    }

    fn in_site(&self, key: &TileKey) -> bool {
        let n = (1u64 << key.level) as f64;
        let u = -1.0 + 2.0 * (key.x as f64 + 0.5) / n;
        let v = -1.0 + 2.0 * (key.y as f64 + 0.5) / n;
        let c = direction(key.face, u, v);
        let half = self.spacing_m(key.level) * self.settings.tile_samples as f64 * 0.75;
        self.sites.iter().any(|s| {
            angle(c, from_lat_lon(s.lat_deg, s.lon_deg)) * self.radius_m
                <= s.radius_km * 1000.0 + half
        })
    }

    /// The place lane's seed for this atlas (universe seed and address below
    /// the root): what every drawn thing below the fact floor folds from.
    pub fn place_seed(&self) -> u32 {
        self.place_seed
    }

    pub fn tile_address(&self, key: &TileKey) -> Address {
        self.address
            .child_key("tile", &key.text())
            .expect("valid tile key")
    }

    /// Build one tile, if the survey state discloses it, drawn for the
    /// year's mean (no lying snow, frost or seasonal sea ice).
    pub fn tile(&self, key: TileKey, state: SurveyState) -> Result<Tile, Refusal> {
        self.tile_in(key, state, None)
    }

    /// [`Self::tile`] drawn at the phase of the year where the orbit that
    /// makes the world's year has this mean anomaly (PQ15; none: the mean).
    pub fn tile_in(
        &self,
        key: TileKey,
        state: SurveyState,
        mean_anomaly: Option<f64>,
    ) -> Result<Tile, Refusal> {
        self.tile_in_samples(key, state, mean_anomaly, None)
    }

    /// [`Self::tile_in`], coarse when `samples` is fewer than the atlas's own
    /// (a quick first picture; more than its own is refused as a bad key).
    pub fn tile_in_samples(
        &self,
        key: TileKey,
        state: SurveyState,
        mean_anomaly: Option<f64>,
        samples: Option<u32>,
    ) -> Result<Tile, Refusal> {
        let samples = samples.unwrap_or(self.settings.tile_samples);
        if samples == 0 || samples > self.settings.tile_samples {
            return Err(Refusal::BadKey);
        }
        if TileKey::new(key.face, key.level, key.x, key.y).is_none() {
            return Err(Refusal::BadKey);
        }
        let max = self.max_level(state, &key);
        match max {
            None => {
                return Err(Refusal::Withheld {
                    state,
                    max_level: None,
                })
            }
            Some(l) if key.level > l => {
                if state == SurveyState::Scanned {
                    return Err(Refusal::Withheld {
                        state,
                        max_level: Some(l),
                    });
                }
                return Err(Refusal::BelowFactFloor {
                    level: key.level,
                    floor_level: l,
                });
            }
            _ => {}
        }
        Ok(self.build_in_samples(key, mean_anomaly, samples))
    }

    /// Regime landforms (S6) and the GM's ranges and pins (S7).
    fn all_landforms(&self) -> impl Iterator<Item = &crate::regimes::Landform> {
        self.regime_layer
            .iter()
            .flat_map(|r| r.landforms.iter())
            .chain(self.layers.iter().flat_map(|l| l.landforms.iter()))
    }

    /// What fills a landform's own basin (a hydrocarbon regime's lakes and
    /// seas), by the data sheet's plain name: the cover says which kind.
    fn basin_holds(l: &crate::regimes::Landform) -> Option<&'static str> {
        Self::liquid_in(l.cover.as_deref()?)
    }

    /// The liquid a cover is, by its name on the sheet.
    fn liquid_in(cover: &str) -> Option<&'static str> {
        match cover {
            "hydrocarbon" => Some("methane"),
            "water" => Some("water"),
            _ => None,
        }
    }

    /// WC1: the liquid of the lake or sea that is a landform over a place
    /// whose ground stands at `h`, and the level it stands at.
    pub fn basin_liquid(&self, d: [f64; 3], h: f64) -> Option<(&'static str, f64)> {
        let (c, level) = pools::over(self.pools.iter(), d, self.radius_m / 1000.0, h)?;
        Some((Self::liquid_in(COVERS.get(c as usize)?)?, level))
    }

    /// WC1: the liquid that lies on this world: its climate's sea, else what
    /// its lake landforms hold.
    pub fn open_liquid(&self) -> Option<String> {
        let sea = self.layers().and_then(|l| l.climate.liquid.clone());
        sea.or_else(|| {
            self.all_landforms()
                .find_map(Self::basin_holds)
                .map(str::to_string)
        })
    }

    /// Regime landforms near a tile: those with relief at this level, and
    /// those that set cover or material (at every level).
    fn tile_landforms(&self, key: TileKey, tags: &mut Vec<String>) -> TileLandforms {
        self.tile_landforms_in(key, key.level, tags)
    }

    /// [`Self::tile_landforms`] over the area of `key` for the features a
    /// finer `level` carries (GU3b reads a level's land in larger pieces).
    fn tile_landforms_in(&self, key: TileKey, level: u8, tags: &mut Vec<String>) -> TileLandforms {
        let mut out = TileLandforms::default();
        if self.regime_layer.is_none() && self.layers.is_none() {
            return out;
        }
        let rk = self.radius_m / 1000.0;
        let n = (1u64 << key.level) as f64;
        let centre = direction(
            key.face,
            -1.0 + 2.0 * (key.x as f64 + 0.5) / n,
            -1.0 + 2.0 * (key.y as f64 + 0.5) / n,
        );
        let half =
            1.5 * self.spacing_m(key.level) * self.settings.tile_samples as f64 / self.radius_m;
        let min = self.min_feature_km(level);
        for l in self.all_landforms() {
            let aside = match l.bend_km {
                Some(b) => crate::faults::reach_m(b, rk),
                None => 2.0 * l.width_km,
            };
            let reach = (0.5 * l.size_km + aside) / rk;
            if angle(l.dir, centre) > half + reach {
                continue;
            }
            let relief = l.bend_km.unwrap_or(l.width_km) >= min
                && pools::liquid_of(l).is_none()
                && self.fills_at(l.width_km.max(l.size_km), l.dir)
                && crate::regimes::landform_curvature(&l.kind) > 0.0;
            if relief {
                let mut l = l.clone();
                if l.bend_km.is_some() {
                    l.width_km = l.width_km.max(min);
                }
                out.relief.push(l);
            }
            if l.cover.is_some() || l.material.is_some() {
                out.regions.push(l.clone());
            }
            if relief || l.cover.is_some() || l.material.is_some() {
                tags.push(l.id.clone());
            }
        }
        out.pools = self
            .pools
            .iter()
            .filter(|p| p.near(centre, half))
            .copied()
            .collect();
        if !out.pools.is_empty() {
            let laid = self.layers.iter().flat_map(|l| l.landforms.iter());
            out.by_hand = laid
                .filter(|l| out.relief.iter().any(|r| r.id == l.id))
                .cloned()
                .collect();
        }
        if let Some(c) = self.regime_layer.as_ref().and_then(|r| r.clouds.as_ref()) {
            for st in &c.storms {
                let sd = from_lat_lon(st.lat_deg, st.lon_deg);
                if angle(sd, centre) <= half + st.size_km / rk {
                    tags.push(st.id.clone());
                }
            }
        }
        out
    }

    /// The craters, shields and plains that can touch a tile at its level.
    fn tile_features(&self, key: TileKey) -> TileFeatures {
        self.tile_features_in(key, key.level, true)
    }

    /// [`Self::tile_features`], kept across tile builds (GA2).
    fn tile_features_kept(&self, key: TileKey) -> std::sync::Arc<TileFeatures> {
        let lock = || self.feature_cache.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(f) = lock().0.get(&key) {
            return f.clone();
        }
        let before = sse_kept::partials();
        let f = std::sync::Arc::new(self.tile_features(key));
        if sse_kept::partials() != before {
            return f;
        }
        let mut c = lock();
        if c.0.len() >= CACHE_FEATURE_TILES {
            c.0.clear();
        }
        c.0.insert(key, f.clone());
        f
    }

    /// [`Self::tile_features`] over the area of `key` for the features a
    /// finer `level` carries; without the keyed small craters unless `small`
    /// (GU3b's rows read the broad land: listed craters, shields, plains).
    fn tile_features_in(&self, key: TileKey, level: u8, small: bool) -> TileFeatures {
        let mut tf = self.tile_impact_features(key, level, small);
        if let Some(ly) = &self.layers {
            let rk = self.radius_m / 1000.0;
            let (centre, half) = self.centre_half(key);
            let min = self.min_feature_km(level);
            for c in &ly.craters {
                if c.d_km >= min
                    && angle(c.dir, centre) <= half + 1.1 * c.d_km / rk
                    && self.keeps_crater(c)
                {
                    tf.tags.push(c.id.clone());
                    let mut c = c.clone();
                    c.cause.clear();
                    tf.reach.push(crate::impacts::crater_reach_cos(&c, rk));
                    tf.craters.push(c);
                }
            }
            // L5: the craters whose lees and floors reach the tile, where the
            // air lifts dust (a lee reaches past the bowl, so these are
            // gathered on their own reach).
            if !ly.dust_lift.is_empty() {
                let listed = self.impacts.as_ref().map(|ip| &ip.features.craters);
                let span = crate::streaks::reach_diameters();
                for c in listed.into_iter().flatten().chain(&ly.craters) {
                    let reach = c.d_km * span;
                    if !c.ghost && c.d_km >= min && angle(c.dir, centre) <= half + reach / rk {
                        let mut c = c.clone();
                        c.cause.clear();
                        tf.streak_cut.push(cap_cos(reach / rk));
                        tf.streaks.push(c);
                    }
                }
            }
        }
        tf
    }

    /// The small craters of one cell of size band `k`, worked out once.
    fn cell_craters(&self, ip: &ImpactLayer, k: u32, face: u8, i: u32, j: u32) -> KeptCell {
        let key = (k, face, i, j);
        let lock = || self.cell_cache.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(c) = lock().cells.get(&key) {
            return c.clone();
        }
        let made = ip
            .field
            .cell_craters(ip.features.listed_d_km, k, face, i, j);
        let made = std::sync::Arc::new(made);
        let mut c = lock();
        if c.cells.len() >= CACHE_CELLS || c.craters >= CACHE_CELL_CRATERS {
            *c = CellCache::default();
        }
        c.craters += made.len();
        c.cells.insert(key, made.clone());
        made
    }

    /// S4's craters, shields and plains that can touch a tile at its level.
    // plumbing: gathers the craters, shields and plains whose reach touches a tile
    fn tile_impact_features(&self, key: TileKey, level: u8, small: bool) -> TileFeatures {
        let mut tf = TileFeatures::default();
        let Some(ip) = &self.impacts else { return tf };
        let f = &ip.features;
        if f.surface_from_myr.is_none() {
            return tf;
        }
        let rk = self.radius_m / 1000.0;
        let n = (1u64 << key.level) as f64;
        let centre = direction(
            key.face,
            -1.0 + 2.0 * (key.x as f64 + 0.5) / n,
            -1.0 + 2.0 * (key.y as f64 + 0.5) / n,
        );
        // Half the tile's diagonal, angle, with margin for the tangent warp.
        let half =
            1.5 * self.spacing_m(key.level) * self.settings.tile_samples as f64 / self.radius_m;
        let min = self.min_feature_km(level);
        let near = |d: [f64; 3], reach_km: f64| angle(d, centre) <= half + reach_km / rk;
        for c in &f.craters {
            // Where it is, is asked before how old it is: most of a world's craters are nowhere near the tile.
            if !c.ghost && c.d_km >= min && near(c.dir, 1.1 * c.d_km) && self.keeps_crater(c) {
                tf.tags.push(c.id.clone());
                tf.craters.push(c.clone());
            }
        }
        // PQ9: rays of craters young enough that their soil still looks
        // fresher than the mature ground around it (only where the ground
        // weathers at all), whatever this level's smallest crater: a ray
        // system is many times its crater's size.
        if let (Some(wx), Some(laws)) = (&self.weathering, crate::rays::RayLaws::take()) {
            let spacing_km = self.spacing_m(key.level) / 1000.0;
            for c in &f.craters {
                if c.ghost {
                    continue;
                }
                let fr = wx.factors(wx.maturity((self.epoch_myr as f64 - c.formed_myr).max(0.0)));
                if fr[1] < crate::rays::FRESHER_THAN_MATURE * wx.mature_factor_rgb[1] {
                    continue;
                }
                if let Some(r) = crate::rays::Rays::of(&laws, c, rk, fr) {
                    let reach_km = m::acos(r.reach_cos.clamp(-1.0, 1.0)) * rk;
                    if reach_km >= spacing_km && near(c.dir, reach_km) {
                        tf.rays.push(r);
                    }
                }
            }
            tf.rays
                .order_by(|a, b| a.formed_myr.total_cmp(&b.formed_myr));
        }
        for sh in &f.shields {
            if 2.0 * sh.radius_km >= min
                && self.fills_at(2.0 * sh.radius_km, sh.dir)
                && near(sh.dir, sh.radius_km)
            {
                tf.tags.push(sh.id.clone());
                tf.shields.push(sh.clone());
            }
        }
        for p in &f.plains {
            if self.fills_at(2.0 * p.max_reach_km(), p.dir) && near(p.dir, p.max_reach_km()) {
                tf.tags.push(p.id.clone());
                let mut p = p.clone();
                p.cause.clear();
                tf.plains_cut.push(p.reach_cos(rk));
                tf.plains.push(p);
            }
        }
        // Small craters: every band this level carries, from the cells that
        // hold the tile's samples and their neighbours.
        let bands = if small { self.bands_at(level) } else { 0 };
        let marks = self
            .layers
            .as_ref()
            .is_some_and(|ly| !ly.dust_lift.is_empty());
        let s = self.settings.tile_samples as i64;
        for k in 0..bands {
            let (_, hi) = ip.field.band(f.listed_d_km, k);
            let cells_n = ip.field.band_cells(hi) as f64;
            // Probe the tile at about half a cell (at most every sample).
            let cell_ang = (m::PI / 2.0) / cells_n;
            let sample_ang = self.spacing_m(key.level) / self.radius_m;
            let step = ((0.5 * cell_ang / sample_ang).max(1.0) as i64).min(s);
            let mut cells = std::collections::BTreeSet::new();
            let total = s as f64 * n;
            let mut j = 0i64;
            while j <= s {
                let mut i = 0i64;
                while i <= s {
                    let u = -1.0 + 2.0 * ((key.x as i64 * s + i.min(s - 1)) as f64 + 0.5) / total;
                    let v = -1.0 + 2.0 * ((key.y as i64 * s + j.min(s - 1)) as f64 + 0.5) / total;
                    cells.insert(
                        ip.field
                            .cell_of(f.listed_d_km, k, direction(key.face, u, v)),
                    );
                    i += step;
                }
                j += step;
            }
            let mut all = std::collections::BTreeSet::new();
            let cells_kept: Vec<(u8, u32, u32)> = if marks {
                cells.iter().copied().collect()
            } else {
                vec![]
            };
            for c in cells {
                for nb in ip.field.neighbourhood(f.listed_d_km, k, c) {
                    all.insert(nb);
                }
            }
            for (face, i, j) in all {
                for c in self.cell_craters(ip, k, face, i, j).iter() {
                    if c.d_km >= min && near(c.dir, 1.1 * c.d_km) && self.keeps_crater(c) {
                        tf.craters.push(c.clone());
                    }
                }
            }
            // L5: on a world whose air lifts dust, the band's craters whose
            // wind marks reach the tile, from the cells their lees can span
            // (a cell is 1.5 of the band's largest diameters across).
            if marks {
                let span = crate::streaks::reach_diameters();
                let rings = m::ceil(hi * span / (1.5 * hi)) as i32 + 1;
                let mut wide = std::collections::BTreeSet::new();
                for c in &cells_kept {
                    for nb in ip.field.neighbourhood_within(f.listed_d_km, k, *c, rings) {
                        wide.insert(nb);
                    }
                }
                for (face, i, j) in wide {
                    for c in self.cell_craters(ip, k, face, i, j).iter() {
                        let reach = c.d_km * span;
                        if !c.ghost && c.d_km >= min && near(c.dir, reach) {
                            tf.streak_cut.push(cap_cos(reach / rk));
                            tf.streaks.push(c.clone());
                        }
                    }
                }
            }
        }
        tf.craters.iter_mut().for_each(|c| {
            c.cause.clear();
        });
        tf.reach = tf
            .craters
            .iter()
            .map(|c| crate::impacts::crater_reach_cos(c, rk))
            .collect();
        tf
    }

    /// KR5 test hook: every sample of a tile (border included) gets the same
    /// crater height and youngest crater, bit for bit, from its block's list
    /// as from all the tile's craters. Returns (crater visits made, skipped).
    #[cfg(test)]
    pub(crate) fn check_crater_blocks(&self, key: TileKey) -> (usize, usize) {
        let s = self.settings.tile_samples as i64;
        let total = s as f64 * (1u64 << key.level) as f64;
        let feats = self.tile_features(key);
        let blocks = feats.crater_blocks(key, s);
        let rk = self.radius_m / 1000.0;
        let (mut made, mut skipped) = (0, 0);
        for j in -1..=s {
            for i in -1..=s {
                let u = -1.0 + 2.0 * ((key.x as i64 * s + i) as f64 + 0.5) / total;
                let v = -1.0 + 2.0 * ((key.y as i64 * s + j) as f64 + 0.5) / total;
                let d = direction(key.face, u, v);
                let near = blocks.at((i + 1) as usize, (j + 1) as usize);
                let (a, b) = (feats.height(d, rk), feats.height_of(near, d, rk));
                assert_eq!(a.to_bits(), b.to_bits(), "height at {i},{j}: {a} vs {b}");
                let (a, b) = (
                    feats.youngest_crater_at(d, rk),
                    feats.youngest_crater_of(near, d, rk),
                );
                assert_eq!(
                    a.map(f64::to_bits),
                    b.map(f64::to_bits),
                    "youngest at {i},{j}"
                );
                made += near.len();
                skipped += feats.craters.len() - near.len();
            }
        }
        (made, skipped)
    }

    /// KR5 test hook: every sample of a tile (border included) gets the same
    /// landform relief (from a start of -0.0 and of 1.25 m, bit for bit) and
    /// the same landforms covering it from its block's lists as from all the
    /// tile's. Returns (landform visits made, skipped).
    #[cfg(test)]
    pub(crate) fn check_landform_blocks(&self, key: TileKey) -> (usize, usize) {
        let s = self.settings.tile_samples as i64;
        let total = s as f64 * (1u64 << key.level) as f64;
        let mut tags = vec![];
        let lands = self.tile_landforms(key, &mut tags);
        let rk = self.radius_m / 1000.0;
        let blocks = |ls: &[crate::regimes::Landform]| {
            let cuts: Vec<f64> = ls
                .iter()
                .map(|l| crate::regimes::landform_reach_cos(l, rk))
                .collect();
            near_blocks(key, s, ls.len(), |k| (ls[k].dir, cuts[k]))
        };
        let (rb, gb) = (blocks(&lands.relief), blocks(&lands.regions));
        let (mut made, mut skipped) = (0, 0);
        for j in -1..=s {
            for i in -1..=s {
                let u = -1.0 + 2.0 * ((key.x as i64 * s + i) as f64 + 0.5) / total;
                let v = -1.0 + 2.0 * ((key.y as i64 * s + j) as f64 + 0.5) / total;
                let d = direction(key.face, u, v);
                let near = rb.at((i + 1) as usize, (j + 1) as usize);
                for h0 in [-0.0, 1.25] {
                    let mut a = h0;
                    for l in &lands.relief {
                        a += crate::regimes::landform_height(l, d, rk).0;
                    }
                    let mut b = h0;
                    for &k in near {
                        b += crate::regimes::landform_height(&lands.relief[k as usize], d, rk).0;
                    }
                    if near.len() < lands.relief.len() {
                        b += 0.0;
                    }
                    assert_eq!(a.to_bits(), b.to_bits(), "relief at {i},{j}: {a} vs {b}");
                }
                let all: Vec<usize> = (0..lands.regions.len())
                    .filter(|&k| crate::regimes::landform_height(&lands.regions[k], d, rk).1)
                    .collect();
                let gn = gb.at((i + 1) as usize, (j + 1) as usize);
                let some: Vec<usize> = gn
                    .iter()
                    .map(|&k| k as usize)
                    .filter(|&k| crate::regimes::landform_height(&lands.regions[k], d, rk).1)
                    .collect();
                assert_eq!(all, some, "regions at {i},{j}");
                made += near.len() + gn.len();
                skipped += lands.relief.len() + lands.regions.len() - near.len() - gn.len();
            }
        }
        (made, skipped)
    }

    /// Build a tile regardless of disclosure (the GM's own machine, tests).
    /// The ground at one direction before the cover layers: material, cover,
    /// surface age and the river code, from the plate history or the regime,
    /// the lava plains and the regions (S6, S7) that hold the place. One
    /// sample of [`Self::build`]; GU3b's landform rows read it at any place.
    // plumbing: packs a river's size into one byte of the tile; the ground itself is read from the layers
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn ground_base<'l>(
        &self,
        d: [f64; 3],
        h: f64,
        liquid: bool,
        feats: &TileFeatures,
        regions: impl Iterator<Item = &'l crate::regimes::Landform>,
        pools: impl Iterator<Item = &'l pools::Pool>,
        corners: &mut PlateCorners,
    ) -> GroundBase {
        let style = self.model.style.as_str();
        let rk = self.radius_m / 1000.0;
        let plate_cell = self.plates.as_ref().map(|ps| (ps, ps.grid.cell_at(d)));
        let lake = plate_cell
            .filter(|_| !liquid)
            .and_then(|(ps, pc)| ps.lake_over(d, pc, h, corners));
        let (mut mat, mut cov) = match (style, plate_cell) {
            (_, Some((ps, pc))) => (
                // L7i: the rock of the cell its wandering edge gives the place to.
                match (
                    ps.land_material,
                    ps.rock_near(d, pc, self.detail_key, corners),
                ) {
                    // Debris laid down: ice on an ice world,
                    // regolith where no air or water sorted it.
                    (_, (true, _)) if self.ice_ground => 3u8,
                    (_, (true, _)) if self.airless => 2u8,
                    (_, (true, _)) => 4u8,
                    (Some(mat), _) if !liquid => mat,
                    (_, (_, true)) => 1u8,
                    _ => 0,
                },
                // PQ17: a lake fills its basin to its level on this fine
                // ground, not its whole coarse cell.
                u8::from(liquid || lake.is_some()),
            ),
            _ => match style {
                "plates" if liquid => (0u8, 1u8),
                "ocean" => (0, 1),
                "smooth" if liquid => (5, 2),
                "dunes" if liquid => (3, 3),
                _ => (self.material_land, 0),
            },
        };
        let mut mat_override: Option<u8> = None;
        // Ocean floor is young everywhere on a plate world; the plate
        // history (S2) writes real crust ages.
        let whole = self.regime_age_myr;
        let a = if let Some((ps, pc)) = plate_cell {
            ps.age_myr[pc]
        } else if style == "plates" && liquid {
            whole.min(200.0)
        } else {
            whole
        };
        // L7: on a real world the drawn plate history knows nothing of the measured map, so its land's rock and age
        // follow the map instead (fudge L7-geology): ground smoother than a share of the world's roughest is laid
        // sediment, rougher ground is crystalline rock, and its age is the world's own, not a drawn orogeny's. Drawn
        // lakes are dropped with it: the map says where the low ground is.
        let a = match (&self.measured, plate_cell) {
            // A world whose plates moved (its land is drawn continental crust, not one material).
            (Some(mw), Some((ps, _))) if !liquid && ps.land_material.is_none() => {
                mat = if mw.crater_share(d) < MEASURED_SMOOTH_SHARE {
                    4
                } else {
                    1
                };
                cov = 0;
                whole
            }
            _ => a,
        };
        let a = self.renewal_age_myr.map_or(a, |x| a.min(x));
        // A real world's own lava plains (L7: its named maria where the map is smooth) stand in for the generated
        // plains its map resolves and so drops.
        let plains = feats
            .plains_at(d, rk)
            .or_else(|| self.measured.as_ref().and_then(|mw| mw.lava_plains_at(d)));
        let a = match plains {
            Some(t) if !liquid => {
                // Lava plains; an ice world's floods are refrozen ice.
                mat_override = Some(if self.ice_ground { 3 } else { 0 });
                a.min((self.epoch_myr as f64 - t).max(0.0))
            }
            _ => a,
        };
        for l in regions {
            if crate::regimes::landform_height(l, d, rk).1 {
                if let Some(mi) = l
                    .material
                    .as_deref()
                    .and_then(|x| MATERIALS.iter().position(|y| *y == x))
                {
                    mat_override = Some(mi as u8);
                }
                if let Some(ci) = l
                    .cover
                    .as_deref()
                    .filter(|_| pools::liquid_of(l).is_none())
                    .and_then(|x| COVERS.iter().position(|y| *y == x))
                {
                    cov = ci as u8;
                }
            }
        }
        // TS1: a pool lies where the ground is under its level, whatever its outline.
        let pool = pools::over(pools, d, rk, h);
        if let Some((c, _)) = pool {
            cov = c;
        }
        // A real world's measured ice sheet (L7, Earth's ETOPO ice) covers its bedrock: the ground is the ice.
        if !liquid {
            if let Some(mw) = &self.measured {
                if mw.grounded_ice_m(d, mw.top()) >= MEASURED_ICE_COVER_M {
                    cov = 4;
                }
            }
        }
        if let Some(mm) = mat_override {
            mat = mm;
        }
        let flow = plate_cell.and_then(|(ps, pc)| {
            ps.flow.as_ref().map(|f| {
                let (river, _, _, cells) = f[pc];
                if river {
                    (1.0 + 8.0 * m::log2(cells.max(1.0))).min(255.0) as u8
                } else {
                    0
                }
            })
        });
        GroundBase {
            material: mat,
            cover: cov,
            age_myr: a,
            flow,
            // A real world's own map says where its low ground is (above), and a landform can lie over a lake.
            lake_m: lake.filter(|_| cov == 1).map_or(0.0, |l| l - h),
            pool_m: pool.filter(|p| cov == p.0).map(|p| p.1),
        }
    }

    /// One tile for the year's mean, disclosed or not.
    pub fn build(&self, key: TileKey) -> Tile {
        self.build_in(key, None)
    }

    /// GA3: the season-free part of a tile: heights (with craters,
    /// landforms, stamps and cloud tops), slopes, the ground's material,
    /// cover, age and flow, and its albedo before the cover layers.
    // plumbing: slopes between neighbouring samples, and the tile's numbers rounded for storing
    fn tile_ground(&self, key: TileKey, s: i64) -> TileGround {
        let n = (1u64 << key.level) as f64;
        let total = s as f64 * n;
        let oct = self.octaves_at(key.level);
        let mut feats = (*self.tile_features_kept(key)).clone();
        if let Some(mw) = &self.measured {
            // L7: say where the heights come from, and where the generated fill starts.
            feats.tags.push(format!("measured:{}", mw.source));
            let c = {
                let n = (1u64 << key.level) as f64;
                direction(
                    key.face,
                    -1.0 + 2.0 * (key.x as f64 + 0.5) / n,
                    -1.0 + 2.0 * (key.y as f64 + 0.5) / n,
                )
            };
            if key.level > mw.top_at(c) {
                let r = self.resolved_near_km(0.0, c).unwrap_or(0.0) * 1000.0;
                feats
                    .tags
                    .push(format!("fill:generated-below-{}m", m::round(r) as i64));
            }
        }
        let lands = self.tile_landforms(key, &mut feats.tags);
        let blocks = feats.crater_blocks(key, s);
        let ray_blocks = near_blocks(key, s, feats.rays.len(), |k| {
            (feats.rays[k].dir, feats.rays[k].reach_cos)
        });
        let rk = self.radius_m / 1000.0;
        let land_reach = |ls: &[crate::regimes::Landform]| {
            let cuts: Vec<f64> = ls
                .iter()
                .map(|l| crate::regimes::landform_reach_cos(l, rk))
                .collect();
            near_blocks(key, s, ls.len(), |k| (ls[k].dir, cuts[k]))
        };
        let relief_blocks = land_reach(&lands.relief);
        // GU3b: the landform table's features this level carries.
        let mut stamps = stamps::for_tile(self, key);
        stamps.retain(|x| self.fills_at(x.size_m / 1000.0, x.dir));
        let stamp_blocks = stamps::blocks(key, s, &stamps);
        let mut rows: Vec<&str> = stamps.iter().map(|x| x.row.as_str()).collect();
        rows.sort_unstable();
        rows.dedup();
        feats
            .tags
            .extend(rows.iter().map(|r| format!("landform:{r}")));
        let region_blocks = land_reach(&lands.regions);
        let pool_blocks = near_blocks(key, s, lands.pools.len(), |k| {
            (lands.pools[k].dir, lands.pools[k].reach_cos)
        });
        let pools_at = |i: usize, j: usize| {
            let near = pool_blocks.at(i, j).iter();
            near.map(|&k| &lands.pools[k as usize])
        };
        let deck = self.regime_layer.as_ref().and_then(|r| r.clouds.as_ref());
        let storms = deck.map_or(vec![], |c| c.storm_reach(rk));
        let tl = self.layers.as_ref().map(|ly| {
            let (centre, half) = self.centre_half(key);
            let t = ly.near_tile(centre, half, rk, &mut feats.tags);
            let b = t.blocks(key, s);
            (t, b)
        });
        // One-sample border for slopes.
        let w = (s + 2) as usize;
        let mut hh = vec![0.0; w * w];
        let mut dirs = vec![[0.0; 3]; w * w];
        let mut pts = vec![];
        let mut corners = PlateCorners::default();
        for j in -1..=s {
            for i in -1..=s {
                let u = -1.0 + 2.0 * ((key.x as i64 * s + i) as f64 + 0.5) / total;
                let v = -1.0 + 2.0 * ((key.y as i64 * s + j) as f64 + 0.5) / total;
                let d = direction(key.face, u, v);
                let (mut h, mut p) = self.height_near(d, oct, &mut corners);
                h += feats.height_of(blocks.at((i + 1) as usize, (j + 1) as usize), d, rk);
                // Only the landforms that can reach this block (KR5): the
                // rest add +0.0, which matters only to a -0.0 sum, so one
                // +0.0 is added for them at the end.
                let near = relief_blocks.at((i + 1) as usize, (j + 1) as usize);
                for &k in near {
                    h += crate::regimes::landform_height(&lands.relief[k as usize], d, rk).0;
                }
                if near.len() < lands.relief.len() {
                    h += 0.0;
                }
                for &k in stamp_blocks.at((i + 1) as usize, (j + 1) as usize) {
                    h += stamps[k as usize].height_at(d, self.radius_m);
                }
                h = self.carved_last(d, h, oct);
                h = lands.settled(pools_at((i + 1) as usize, (j + 1) as usize), d, rk, h);
                h = self.iced(h);
                if let Some(c) = deck {
                    let (al, ch) = c.at_with(d, rk, &storms);
                    p.albedo = al;
                    h += ch;
                }
                let idx = ((j + 1) as usize) * w + (i + 1) as usize;
                hh[idx] = h;
                dirs[idx] = d;
                if i >= 0 && j >= 0 && i < s && j < s {
                    let liquid = self.under_sea(&p, d, h, oct);
                    if liquid != p.liquid {
                        let [a_lo, a_hi] = self.model.def().albedo;
                        p.albedo = if liquid { a_lo } else { a_hi };
                        p.liquid = liquid;
                    }
                    pts.push(p);
                }
            }
        }
        let cnt = (s * s) as usize;
        let mut elevation_dm = Vec::with_capacity(cnt);
        let mut material = Vec::with_capacity(cnt);
        let mut cover = Vec::with_capacity(cnt);
        let mut slope = Vec::with_capacity(cnt);
        let mut age = Vec::with_capacity(cnt);
        let mut albedo = Vec::with_capacity(cnt);
        let mut height = Vec::with_capacity(cnt);
        let mut flow: Vec<u8> = vec![];
        let mut lake_dm: Vec<u32> = Vec::with_capacity(cnt);
        let mut corners = PlateCorners::default();
        let dist = |a: [f64; 3], b: [f64; 3]| {
            let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
            m::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) * self.radius_m
        };
        // L5: active vents' floors, new lava (`vents.rs`).
        let floors = self.vents.as_deref();
        let floor_blocks = near_blocks(key, s, floors.map_or(0, |v| v.1.vents.len()), |k| {
            let v = &floors.expect("counted").1.vents[k];
            (v.dir, cap_cos(v.patera_radius_m / self.radius_m))
        });
        let lava = MATERIALS.iter().position(|x| *x == "lava").expect("lava") as u8;
        let mut k = 0;
        for j in 0..s as usize {
            for i in 0..s as usize {
                let c = (j + 1) * w + i + 1;
                let h = hh[c];
                let p = pts[k];
                k += 1;
                let (l, r, dn, up) = (c - 1, c + 1, c - w, c + w);
                let gx = (hh[r] - hh[l]) / dist(dirs[r], dirs[l]).max(1e-9);
                let gy = (hh[up] - hh[dn]) / dist(dirs[up], dirs[dn]).max(1e-9);
                let sl = slope_deg(m::sqrt(gx * gx + gy * gy));
                slope.push(m::round(sl * 10.0) as u16);
                elevation_dm.push(m::round(h * 10.0) as i32);
                let mut g = self.ground_base(
                    dirs[c],
                    h,
                    p.liquid,
                    &feats,
                    region_blocks
                        .at(i + 1, j + 1)
                        .iter()
                        .map(|&k| &lands.regions[k as usize]),
                    pools_at(i + 1, j + 1),
                    &mut corners,
                );
                // L5: an active vent's patera floor is lava erupted now.
                if let Some(v) = floors {
                    if COVERS[g.cover as usize] == "none"
                        && floor_blocks.at(i + 1, j + 1).iter().any(|&q| {
                            let vt = &v.1.vents[q as usize];
                            crate::sketch::dot(vt.dir, dirs[c])
                                >= cap_cos(vt.patera_radius_m / self.radius_m)
                        })
                    {
                        g.material = lava;
                        g.age_myr = 0.0;
                    }
                }
                material.push(g.material);
                cover.push(g.cover);
                // L7m: a sea that stands off the datum (the Caspian) is drawn at its own level, as a lake is.
                let sea = if p.liquid {
                    self.sea_stands_m(dirs[c], oct)
                } else {
                    0.0
                };
                let deep = if sea == 0.0 {
                    g.lake_m
                } else {
                    (sea - h).max(0.0)
                };
                lake_dm.push(match g.pool_m {
                    // To the decimetre its level is said in, so the surface is flat over any bed.
                    Some(l) => (m::round(l * 10.0) - m::round(h * 10.0)) as u32,
                    None => m::round(deep * 10.0) as u32,
                });
                age.push(m::round(g.age_myr) as u32);
                if let Some(f) = g.flow {
                    flow.push(f);
                }
                let mut al = p.albedo;
                // IG1: bare airless ground reflects as its material does (the
                // data sheet's optics), not the regime's one number. Under air
                // the regime's number stands, ice included: what settles out
                // of the air onto the ground (Titan's organic haze) is not
                // modelled yet, and bare ice there is not bare (fudge register).
                let mat_now = MATERIALS[g.material as usize];
                if COVERS[g.cover as usize] == "none" && self.airless {
                    let go = crate::ice_ground::ground_optics();
                    match mat_now {
                        // L5: plains as dark as mare soil only as far as
                        // their rock holds the mare samples' iron.
                        // L5: each lava unit its own tone, within the span
                        // of the measured mature mare soils.
                        "basalt" => {
                            let tone = feats.plains_tone_at(dirs[c], rk).unwrap_or(0.0);
                            let b = go.basalt * (1.0 + tone * (go.basalt_pale_ratio - 1.0));
                            al = go.regolith + self.plains_iron * (b - go.regolith);
                        }
                        "regolith" => al = go.regolith,
                        "ice" => al = go.ice,
                        // L5: new lava (a patera's floor, a fresh flow) is
                        // rock, not yet gardened into soil.
                        "lava" => al = go.rock,
                        _ => {}
                    }
                }
                albedo.push(al);
                height.push(h);
            }
        }
        TileGround {
            oct,
            feats,
            blocks,
            ray_blocks,
            tl,
            height,
            albedo,
            elevation_dm,
            slope,
            material,
            cover,
            age,
            flow,
            lake_dm: if lake_dm.iter().any(|x| *x > 0) {
                lake_dm
            } else {
                vec![]
            },
        }
    }

    /// GA3 tests: this atlas with no tile grounds kept (a clone shares them).
    #[cfg(test)]
    pub(crate) fn without_kept_grounds(mut self) -> Self {
        self.ground_cache = Default::default();
        self
    }

    /// GA3: [`Self::tile_ground`], kept across seasons and readers (the
    /// register reads the year's mean, a globe the season now).
    fn tile_ground_kept(&self, key: TileKey) -> std::sync::Arc<TileGround> {
        let lock = || self.ground_cache.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(g) = lock().0.get(&key) {
            return g.clone();
        }
        let before = sse_kept::partials();
        let g = std::sync::Arc::new(self.tile_ground(key, self.settings.tile_samples as i64));
        if sse_kept::partials() != before {
            return g;
        }
        let mut c = lock();
        if c.0.len() >= CACHE_GROUND_TILES {
            c.0.clear();
        }
        c.0.insert(key, g.clone());
        g
    }

    /// A tile's heights (decimetres) and covers over the year's mean, as
    /// [`Self::build`] gives them, for a reader of nothing else: its light,
    /// dust, stains and hash are not worked out.
    // plumbing: the tile's own steps, less what is not read.
    pub fn build_covers(&self, key: TileKey) -> (Vec<i32>, Vec<u8>) {
        let g = self.tile_ground_kept(key);
        let mut cover = g.cover.clone();
        if let (Some(ly), Some((t, tb))) = (&self.layers, &g.tl) {
            let s = self.settings.tile_samples as usize;
            let total = s as f64 * (1u64 << key.level) as f64;
            let along = |o: u32, i: usize| -1.0 + 2.0 * ((o as usize * s + i) as f64 + 0.5) / total;
            for (k, cov) in cover.iter_mut().enumerate() {
                let (i, j) = (k % s, k / s);
                let v = direction(key.face, along(key.x, i), along(key.y, j));
                let of = (g.material[k], *cov);
                let near = (tb, i + 1, j + 1);
                *cov = ly.lies(t, near, v, g.height[k], of, None).cover;
            }
        }
        (g.elevation_dm.clone(), cover)
    }

    /// One tile at the phase of the year where the orbit that makes the
    /// world's year has this mean anomaly (none: the year's mean).
    pub fn build_in(&self, key: TileKey, mean_anomaly: Option<f64>) -> Tile {
        self.build_in_samples(key, mean_anomaly, self.settings.tile_samples)
    }

    /// [`Self::build_in`] with `samples` a side: fewer than the atlas's own
    /// for a coarse tile, a quick first picture of the same ground at wider
    /// spacing (its ground is worked out for it alone, never kept).
    pub fn build_in_samples(&self, key: TileKey, mean_anomaly: Option<f64>, samples: u32) -> Tile {
        let year_phase = self.year_phase_of(mean_anomaly);
        let s = samples as i64;
        let total = s as f64 * (1u64 << key.level) as f64;
        let g = if samples == self.settings.tile_samples {
            self.tile_ground_kept(key)
        } else {
            std::sync::Arc::new(self.tile_ground(key, s))
        };
        let (feats, blocks, ray_blocks) = (&g.feats, &g.blocks, &g.ray_blocks);
        // L5: the vents whose plume deposits can reach the tile.
        let vents = self.vents.as_deref();
        // RB5: the marks' laws, held for the whole tile.
        let plume_law = vents.and_then(|_| sse_physics::law("sse.surface.plume_deposit").ok());
        let streak_laws = crate::streaks::StreakLaws::take();
        let line_blocks = self.tide_cracks.as_ref().map(|c| {
            let wide = self.spacing_m(key.level);
            near_blocks(key, s, c.pieces.len(), |k| {
                (c.pieces[k].mid, c.cut(k, wide, self.radius_m))
            })
        });
        let plume_blocks = near_blocks(key, s, vents.map_or(0, |v| v.1.vents.len()), |k| {
            let (vs, v) = vents.expect("counted");
            let reach = crate::vents::reach_m(vs, &v.vents[k]);
            let cut = if v.vents[k].ring_radius_m > 0.0 {
                cap_cos(reach / self.radius_m)
            } else {
                2.0
            };
            (v.vents[k].dir, cut)
        });
        let rk = self.radius_m / 1000.0;
        // Each sample's direction exactly as the ground worked it out.
        let along = |o: u32, i: i64| -1.0 + 2.0 * ((o as i64 * s + i) as f64 + 0.5) / total;
        let dirs: Vec<[f64; 3]> = (0..s * s)
            .map(|k| direction(key.face, along(key.x, k % s), along(key.y, k / s)))
            .collect();
        let marks = match &self.layers {
            Some(ly) if !feats.streaks.is_empty() => {
                let n = feats.streaks.len();
                let near = near_blocks(key, s, n, |k| (feats.streaks[k].dir, feats.streak_cut[k]))
                    .samples_of(n, s as usize);
                let in_wind: Vec<_> = feats
                    .streaks
                    .iter()
                    .map(|c| crate::streaks::InWind::of(c, |lat| !ly.climate.easterly(lat)))
                    .collect();
                crate::streaks::over(
                    &streak_laws,
                    in_wind
                        .iter()
                        .zip(near)
                        .filter_map(|(c, near)| Some((c.as_ref()?, near.into_iter()))),
                    &dirs,
                    rk,
                )
            }
            _ => vec![],
        };
        let oct = g.oct;
        let cnt = (s * s) as usize;
        let material = g.material.clone();
        let mut cover = g.cover.clone();
        let age = g.age.clone();
        let mut albedo = Vec::with_capacity(cnt);
        let flow = g.flow.clone();
        let elevation_dm = g.elevation_dm.clone();
        let slope = g.slope.clone();
        let mut wetness: Vec<u8> = vec![];
        let mut snow: Vec<u8> = vec![];
        let mut dust: Vec<u8> = vec![];
        let mut sand: Vec<u8> = vec![];
        let mut plume_s: Vec<u8> = vec![];
        let mut plume_so2: Vec<u8> = vec![];
        let mut deposit: Vec<u8> = vec![];
        let mut structure: Vec<u8> = vec![];
        let mut colour: Vec<u32> = vec![];
        let mut maturity: Vec<u8> = vec![];
        let mut top_rgb: Vec<u16> = vec![];
        // KR5: the last ice-lag and maturity answers, with their inputs' bits.
        let mut lag_last: Option<([u64; 4], f64)> = None;
        let mut wx_last: Option<(u64, f64)> = None;
        let mut wf_last: Option<(u64, [f64; 3])> = None;
        for j in 0..s as usize {
            for i in 0..s as usize {
                let k = j * s as usize + i;
                let dc = dirs[k];
                let h = g.height[k];
                let mut al = g.albedo[k];
                let mut frost: Option<(f64, f64)> = None;
                if let (Some(ly), Some((t, tb))) = (&self.layers, &g.tl) {
                    let mat = material[k];
                    let cov = &mut cover[k];
                    let marks = marks.get(k).copied().unwrap_or_default();
                    let sl = ly.sample(
                        &streak_laws,
                        t,
                        (tb, i + 1, j + 1),
                        dc,
                        h,
                        mat,
                        *cov,
                        al,
                        rk,
                        year_phase,
                        marks,
                    );
                    *cov = sl.cover;
                    // Lying snow or frost is laid over the ground once the
                    // ground's own darkening below is done (PQ15d).
                    al = if sl.frost_share > 0.0 {
                        frost = Some((sl.frost_share, sl.ice_albedo));
                        sl.ground_albedo
                    } else {
                        sl.albedo
                    };
                    wetness.push(sl.wet);
                    snow.push(sl.snow);
                    // L5: new lava has had no time to gather a mantle: what
                    // settles from the air or a plume (and the stains laid on
                    // it) lies on older ground.
                    let fresh_lava =
                        MATERIALS[mat as usize] == "lava" && COVERS[sl.cover as usize] == "none";
                    dust.push(if fresh_lava { 0 } else { sl.dust });
                    sand.push(if fresh_lava { 0 } else { sl.sand });
                    deposit.push(sl.deposit);
                    structure.push(sl.structure);
                    colour.push(sl.colour);
                }
                // L5: what the vents' plumes have laid here, on bare ground
                // older than the newest lava: red sulphur from Pele types,
                // SO2 frost from Prometheus types (1 − Π(1 − deposit)).
                if let Some((vs, v)) = vents {
                    let (mut red, mut white) = (1.0, 1.0);
                    if COVERS[cover[k] as usize] == "none"
                        && MATERIALS[material[k] as usize] != "lava"
                    {
                        for &q in plume_blocks.at(i + 1, j + 1) {
                            let vt = &v.vents[q as usize];
                            let d = crate::vents::deposit_at(
                                plume_law.as_ref(),
                                vs,
                                vt,
                                dc,
                                self.radius_m,
                            );
                            match vt.kind.as_str() {
                                "pele" => red *= 1.0 - d,
                                "prometheus" => white *= 1.0 - d,
                                _ => {}
                            }
                        }
                    }
                    let byte = |x: f64| m::round((1.0 - x).clamp(0.0, 1.0) * 255.0) as u8;
                    plume_s.push(byte(red));
                    plume_so2.push(byte(white));
                }
                // The time bare ground has lain open: the younger of its
                // surface age and the youngest crater whose ejecta cover it.
                let open_myr = || {
                    feats
                        .youngest_crater_of(blocks.at(i + 1, j + 1), dc, rk)
                        .map(|t| (self.epoch_myr as f64 - t).max(0.0))
                        .map_or(age[k] as f64, |x| x.min(age[k] as f64))
                };
                let open_s = || open_myr() * 1.0e6 * sse_core::sheet::YR_JULIAN;
                // Ground under lying snow or frost is bare ground with the
                // snow laid over it last (IC2): it weathers and stains as its
                // open neighbours do, whether the snow hides part or all of it.
                let bare_now = COVERS[cover[k] as usize] == "none" || frost.is_some();
                let ice_now = MATERIALS[material[k] as usize] == "ice";
                let mut top = [0u16; 3];
                if let (true, Some(fa)) = (
                    bare_now && ice_now && self.airless,
                    self.frozen_air.as_deref(),
                ) {
                    // IF3: its air's own ice, the soot that settles on it and
                    // the frost lying now, which is drawn here and not again.
                    let lies = frost.take().map_or(0.0, |f| f.0);
                    let rgb = fa.rgb(dc, h, self.seen_rough(dc), lies);
                    for (t, v) in top.iter_mut().zip(rgb) {
                        *t = m::round(v.clamp(0.0, 1.0) * 1000.0) as u16;
                    }
                    al = rgb[1];
                    cover[k] = 0;
                    if let Some(x) = snow.last_mut() {
                        *x = 0;
                    }
                } else if let (true, Some(tl)) = (
                    bare_now && ice_now && self.airless,
                    self.top_layer.as_deref(),
                ) {
                    // PQ10a: the top layer's colour, from what has landed on
                    // the ice and what radiation made of it. Stains already on
                    // the ice (S7) scale it as they scaled clean ice.
                    let go = crate::ice_ground::ground_optics();
                    let rgb = match &self.ice_hops {
                        Some(h) => h.rgb(dc, open_s()),
                        None => tl.rgb(open_s(), dc[1]),
                    };
                    let rgb = match (&self.tide_cracks, &line_blocks) {
                        (Some(c), Some(b)) => {
                            let near = b.at(i + 1, j + 1);
                            c.paint(dc, near, rgb, self.spacing_m(key.level), self.radius_m)
                        }
                        _ => rgb,
                    };
                    let k = if go.ice > 0.0 { al / go.ice } else { 1.0 };
                    for (t, v) in top.iter_mut().zip(rgb) {
                        *t = m::round((v * k).clamp(0.0, 1.0) * 1000.0) as u16;
                    }
                    al = (rgb[1] * k).clamp(0.0, 1.0);
                } else if bare_now && ice_now && self.airless {
                    // IG1: old open ice gathers a dark lag of dust and rock,
                    // buried where fresh ice settles on it (PQ12).
                    let go = crate::ice_ground::ground_optics();
                    let ins = [open_s(), al, go.dust, self.fresh_ice_kg_m2_s];
                    // Neighbouring samples mostly share their inputs (the same
                    // ground age and optics); the block is a pure function, so
                    // the last answer is reused when every input bit matches (KR5).
                    let bits = ins.map(f64::to_bits);
                    al = match lag_last {
                        Some((b, out)) if b == bits => out,
                        _ => {
                            let out = sse_physics::run("sse.surface.ice_dust_lag", &ins)
                                .expect("the lag block runs")[1];
                            lag_last = Some((bits, out));
                            out
                        }
                    };
                }
                if let Some(wx) = &self.weathering {
                    // SW1: bare ground matures with the time it has lain open.
                    let bare = bare_now && !ice_now;
                    let mt = if bare {
                        // As for the lag: the last answer for the same open time.
                        let open = open_myr();
                        match wx_last {
                            Some((b, out)) if b == open.to_bits() => out,
                            _ => {
                                let out = wx.maturity(open);
                                wx_last = Some((open.to_bits(), out));
                                out
                            }
                        }
                    } else {
                        0.0
                    };
                    let mut f = match wf_last {
                        Some((b, out)) if b == mt.to_bits() => out,
                        _ => {
                            let out = wx.factors(mt);
                            wf_last = Some((mt.to_bits(), out));
                            out
                        }
                    };
                    let mut mt = mt;
                    if bare {
                        // PQ9: young craters' rays lay fresh soil over this
                        // ground by the share each covers, mixed by area,
                        // oldest first; maturity is then the mix's (at 550 nm).
                        let mut rayed = false;
                        for &r in ray_blocks.at(i + 1, j + 1) {
                            let ray = &feats.rays[r as usize];
                            let sh = ray.share(dc, rk, self.spacing_m(key.level));
                            if sh > 0.0 {
                                rayed = true;
                                for (x, y) in f.iter_mut().zip(ray.factors) {
                                    *x = (1.0 - sh) * *x + sh * y;
                                }
                            }
                        }
                        if rayed {
                            let k = wx.mature_factor_rgb[1];
                            mt = if f[1] >= 1.0 {
                                0.0
                            } else {
                                (m::ln(f[1]) / m::ln(k)).clamp(0.0, 1.0)
                            };
                        }
                    }
                    al *= f[1];
                    if let Some(cl) = colour.last_mut() {
                        let ch = |x: u32, k: f64| m::round(x as f64 * k).clamp(0.0, 255.0) as u32;
                        *cl = (ch((*cl >> 16) & 255, f[0]) << 16)
                            | (ch((*cl >> 8) & 255, f[1]) << 8)
                            | ch(*cl & 255, f[2]);
                    }
                    maturity.push(m::round(mt * 255.0) as u8);
                }
                // IC2: the frost lies on the ground the top layer, the lag and
                // space weathering made, clean; they darken what is under it.
                if let Some((shown, ice)) = frost {
                    al = crate::cover::frost_over(al, shown, ice, false);
                }
                albedo.push(m::round(al.clamp(0.0, 1.0) * 1000.0) as u16);
                top_rgb.extend(top);
            }
        }
        // A tile with no snow lying keeps no snow channel (and its old hash).
        if snow.iter().all(|x| *x == 0) {
            snow.clear();
        }
        // A tile wholly under its dust mantle (or with none worked out)
        // keeps no dust channel (and its old hash).
        if dust.iter().all(|x| *x == 255) {
            dust.clear();
        }
        if sand.iter().all(|x| *x == 0) {
            sand.clear();
        }
        if plume_s.iter().all(|x| *x == 0) {
            plume_s.clear();
        }
        if plume_so2.iter().all(|x| *x == 0) {
            plume_so2.clear();
        }
        // The tile's hash: canonical CBOR of its channels as nested tuples,
        // written in one pass (KR5; test `tile_hashes_stream_as_tuples`).
        let hash = {
            use sse_core::cbor::stream::{array_head, int_array};
            let mut b = Vec::with_capacity(cnt * 16);
            let six = |b: &mut Vec<u8>| {
                int_array(b, &elevation_dm);
                int_array(b, &material);
                int_array(b, &cover);
                int_array(b, &slope);
                int_array(b, &age);
                int_array(b, &albedo);
            };
            let five = |b: &mut Vec<u8>| {
                array_head(b, 5);
                int_array(b, &flow);
                int_array(b, &wetness);
                int_array(b, &deposit);
                int_array(b, &structure);
                int_array(b, &colour);
            };
            if self.layers.is_some() {
                let third = !snow.is_empty() || !dust.is_empty();
                array_head(&mut b, if third { 3 } else { 2 });
                array_head(&mut b, 6);
                six(&mut b);
                five(&mut b);
                // PQ19: a dust channel rides with the snow as a pair.
                if !dust.is_empty() {
                    array_head(&mut b, 2);
                    int_array(&mut b, &snow);
                    int_array(&mut b, &dust);
                } else if !snow.is_empty() {
                    int_array(&mut b, &snow);
                }
            } else if flow.is_empty() {
                array_head(&mut b, 6);
                six(&mut b);
            } else {
                array_head(&mut b, 7);
                six(&mut b);
                int_array(&mut b, &flow);
            }
            ContentHash::of_bytes(&b).hex()
        };
        // PQ10a: a tile with top-layer colour hashes it with the rest.
        if top_rgb.iter().all(|x| *x == 0) {
            top_rgb.clear();
        }
        let hash = if top_rgb.is_empty() {
            hash
        } else {
            ContentHash::of(&(&hash, &top_rgb)).expect("hash").hex()
        };
        // L5: a tile with sand on its floors hashes it with the rest.
        let hash = if sand.is_empty() {
            hash
        } else {
            ContentHash::of(&(&hash, &sand)).expect("hash").hex()
        };
        // L5: and one with plume deposits, those.
        let hash = if plume_s.is_empty() && plume_so2.is_empty() {
            hash
        } else {
            ContentHash::of(&(&hash, &plume_s, &plume_so2))
                .expect("hash")
                .hex()
        };
        // L7i: and one with lakes, how deep they stand.
        let lake_dm = g.lake_dm.clone();
        let hash = if lake_dm.is_empty() {
            hash
        } else {
            use sse_core::cbor::stream::{array_head, int_array};
            let mut b = Vec::with_capacity(cnt * 5);
            array_head(&mut b, 2);
            int_array(&mut b, hash.as_bytes());
            int_array(&mut b, &lake_dm);
            ContentHash::of_bytes(&b).hex()
        };
        let mut pending: Vec<String> = vec![
            "flow and channels (S3)".into(),
            if self.impacts.is_some() {
                "named features (S7)".into()
            } else {
                "feature tags (S4, S7)".into()
            },
            "biome (S11)".into(),
            "structures (S7)".into(),
        ];
        if !flow.is_empty() {
            pending.remove(0);
        }
        if self.layers.is_some() {
            pending.retain(|x| x.contains("flow") || x.contains("biome"));
        }
        Tile {
            address: self.tile_address(&key),
            key,
            epoch_myr: self.epoch_myr,
            samples: s as u32,
            spacing_m: self.spacing_m(key.level) * self.settings.tile_samples as f64
                / samples as f64,
            octaves: oct,
            elevation_dm,
            material,
            cover,
            slope_ddeg: slope,
            surface_age_myr: age,
            albedo,
            tags: feats.tags.clone(),
            pending,
            flow,
            wetness,
            deposit,
            structure,
            colour,
            maturity,
            snow,
            dust,
            sand,
            plume_s,
            plume_so2,
            top_rgb,
            lake_dm,
            hash,
        }
    }
}

/// The ground at one direction before the cover layers ([`Atlas::ground_base`]).
#[derive(Clone, Copy, Debug)]
pub(crate) struct GroundBase {
    pub material: u8,
    pub cover: u8,
    /// Before rounding, Myr.
    pub age_myr: f64,
    pub flow: Option<u8>,
    /// L7i: how deep a lake stands over the ground here, m (0: none).
    pub lake_m: f64,
    /// TS1: the level a pool here stands at, m from the datum.
    pub pool_m: Option<f64>,
}

#[derive(Default)]
pub(crate) struct TileLandforms {
    relief: Vec<crate::regimes::Landform>,
    regions: Vec<crate::regimes::Landform>,
    /// TS1: the seas and lakes whose beds or banks reach the area.
    pools: Vec<pools::Pool>,
    /// Those of `relief` the GM laid, kept only beside a pool.
    by_hand: Vec<crate::regimes::Landform>,
}

impl TileLandforms {
    /// The ground at a place once its pool has settled it (`near`: which
    /// pools to ask).
    fn settled<'p>(
        &self,
        near: impl Iterator<Item = &'p pools::Pool>,
        d: [f64; 3],
        rk: f64,
        h: f64,
    ) -> f64 {
        pools::settle(near, d, rk, h, || {
            let laid = self.by_hand.iter();
            laid.map(|l| crate::regimes::landform_height(l, d, rk).0)
                .sum()
        })
    }
}

/// Samples on a side of one block of [`near_blocks`].
const NEAR_BLOCK: usize = 16;

/// Per block of a tile's samples, the features that can touch it.
pub(crate) struct NearBlocks {
    nb: usize,
    lists: Vec<Vec<u32>>,
}

impl NearBlocks {
    /// The list for the sample at border-grid index (gi, gj).
    pub(crate) fn at(&self, gi: usize, gj: usize) -> &[u32] {
        &self.lists[(gj / NEAR_BLOCK) * self.nb + gi / NEAR_BLOCK]
    }

    /// For each of `n` features, the samples of a tile `s` a side (row by
    /// row, the border left out) whose lists hold it.
    fn samples_of(&self, n: usize, s: usize) -> Vec<Vec<usize>> {
        let mut of = vec![vec![]; n];
        for (b, near) in self.lists.iter().enumerate() {
            let side = |b: usize| (b * NEAR_BLOCK).max(1)..((b + 1) * NEAR_BLOCK).min(s + 1);
            for &q in near {
                for gj in side(b / self.nb) {
                    of[q as usize].extend(side(b % self.nb).map(|gi| (gj - 1) * s + gi - 1));
                }
            }
        }
        of
    }
}

/// KR5: for each block of `NEAR_BLOCK` × `NEAR_BLOCK` samples of a tile
/// (border included), which of `n` features can touch it, ascending. Feature
/// `k` gives its centre and the cosine below which it adds nothing (a dot
/// product with its centre under that, and it is certainly zero there). A
/// feature is left out of a block only when every point of the block lies
/// below that cosine, with a margin far above rounding, so leaving it out
/// changes no bit; a sample then visits a few features instead of all the
/// tile's.
// plumbing: which features can touch a block of samples, geometry
pub(crate) fn near_blocks(
    key: TileKey,
    s: i64,
    n: usize,
    feature: impl Fn(usize) -> ([f64; 3], f64),
) -> NearBlocks {
    let g = (s + 2) as usize;
    let nb = g.div_ceil(NEAR_BLOCK);
    let total = s as f64 * (1u64 << key.level) as f64;
    // The u (or v) of the sample at border-grid index `gi` (0 is the -1 border).
    let at = |o: u32, gi: usize| -1.0 + 2.0 * ((o as i64 * s + gi as i64 - 1) as f64 + 0.5) / total;
    let feats: Vec<([f64; 3], f64)> = (0..n).map(feature).collect();
    let mut lists = Vec::with_capacity(nb * nb);
    for bj in 0..nb {
        for bi in 0..nb {
            let (i0, i1) = (bi * NEAR_BLOCK, ((bi + 1) * NEAR_BLOCK).min(g) - 1);
            let (j0, j1) = (bj * NEAR_BLOCK, ((bj + 1) * NEAR_BLOCK).min(g) - 1);
            let (u0, u1, v0, v1) = (at(key.x, i0), at(key.x, i1), at(key.y, j0), at(key.y, j1));
            let centre = direction(key.face, 0.5 * (u0 + u1), 0.5 * (v0 + v1));
            // Constant u (or v) is a great circle under the tangent warp, so
            // the block is a geodesic quadrilateral, farthest at a corner.
            let cos_rho = [(u0, v0), (u1, v0), (u0, v1), (u1, v1)]
                .iter()
                .map(|&(u, v)| crate::sketch::dot(direction(key.face, u, v), centre))
                .fold(1.0f64, f64::min)
                - 1e-9;
            let sin_rho = m::sqrt((1.0 - cos_rho * cos_rho).max(0.0));
            let near: Vec<u32> = (0..n)
                .filter(|&k| {
                    let (dir, cut) = feats[k];
                    let c = crate::sketch::dot(dir, centre);
                    // The largest dot product any point of the block has
                    // with the feature's centre: cos(θ − ρ), or 1 inside.
                    let best = if c >= cos_rho {
                        1.0
                    } else {
                        c * cos_rho + m::sqrt((1.0 - c * c).max(0.0)) * sin_rho
                    };
                    best >= cut - 1e-9
                })
                .map(|k| k as u32)
                .collect();
            lists.push(near);
        }
    }
    NearBlocks { nb, lists }
}

/// Features that can touch one tile (gathered once per tile build).
#[derive(Default, Clone)]
pub(crate) struct TileFeatures {
    craters: Vec<crate::impacts::Crater>,
    /// Per crater, the cosine beyond which it adds nothing.
    reach: Vec<f64>,
    shields: Vec<crate::impacts::Shield>,
    plains: Vec<crate::impacts::Plains>,
    /// Per plain, its `reach_cos` on this world (a dot product below it is
    /// outside the flood).
    plains_cut: Vec<f64>,
    tags: Vec<String>,
    /// PQ9: young craters' rays that can reach the tile, oldest first.
    rays: Vec<crate::rays::Rays>,
    /// L5: craters whose wind marks (`streaks.rs`) can reach the tile, on a
    /// world whose air lifts dust; per crater, the cosine past which its
    /// marks add nothing.
    streaks: Vec<crate::impacts::Crater>,
    streak_cut: Vec<f64>,
}

impl TileFeatures {
    fn height(&self, d: [f64; 3], radius_km: f64) -> f64 {
        let mut h = 0.0;
        for (c, reach) in self.craters.iter().zip(&self.reach) {
            h += crate::impacts::crater_height_within(c, d, radius_km, *reach);
        }
        for s in &self.shields {
            h += crate::impacts::shield_height(s, d, radius_km);
        }
        h
    }

    /// [`Self::height`] over only the listed craters (ascending): the ones
    /// left out are past their reach here and would add exactly nothing,
    /// and the sum adds the rest in the same order (KR5).
    fn height_of(&self, near: &[u32], d: [f64; 3], radius_km: f64) -> f64 {
        let mut h = 0.0;
        for &i in near {
            let i = i as usize;
            h +=
                crate::impacts::crater_height_within(&self.craters[i], d, radius_km, self.reach[i]);
        }
        for s in &self.shields {
            h += crate::impacts::shield_height(s, d, radius_km);
        }
        h
    }

    /// [`Self::youngest_crater_at`] over only the listed craters.
    // plumbing: which listed crater covers a point last, geometry
    fn youngest_crater_of(&self, near: &[u32], d: [f64; 3], radius_km: f64) -> Option<f64> {
        near.iter()
            .map(|&i| (&self.craters[i as usize], &self.reach[i as usize]))
            .filter(|(c, reach)| {
                let cd = crate::sketch::dot(c.dir, d);
                cd >= **reach && m::acos(cd.clamp(-1.0, 1.0)) * radius_km < 1.1 * c.d_km
            })
            .map(|(c, _)| c.formed_myr)
            .fold(None, |a: Option<f64>, t| Some(a.map_or(t, |x| x.max(t))))
    }

    /// KR5: per block of a tile's samples, the craters whose reach can touch
    /// it (see [`near_blocks`]).
    fn crater_blocks(&self, key: TileKey, s: i64) -> NearBlocks {
        near_blocks(key, s, self.craters.len(), |k| {
            (self.craters[k].dir, self.reach[k])
        })
    }

    /// SW1: when the youngest crater whose bowl or continuous ejecta (out to
    /// 2.2 crater radii) covers the point formed, Myr since the world formed
    /// (the reference [`Self::youngest_crater_of`] is checked against).
    #[cfg(test)]
    // plumbing: the slow check on youngest_crater_of, geometry
    fn youngest_crater_at(&self, d: [f64; 3], radius_km: f64) -> Option<f64> {
        self.craters
            .iter()
            .zip(&self.reach)
            .filter(|(c, reach)| {
                let cd = crate::sketch::dot(c.dir, d);
                cd >= **reach && m::acos(cd.clamp(-1.0, 1.0)) * radius_km < 1.1 * c.d_km
            })
            .map(|(c, _)| c.formed_myr)
            .fold(None, |a: Option<f64>, t| Some(a.map_or(t, |x| x.max(t))))
    }

    /// L5: the tone of the newest plains unit covering the point, 0 (the
    /// darkest measured mature mare soil) to 1 (the palest), or None off
    /// the plains. Lava units differ in what they melted from, titanium
    /// above all (Apollo 11's high-titanium soils are darker than Apollo
    /// 15's low-titanium ones): with no melt composition carried, each unit
    /// draws its place in that measured span (fudge register
    /// `l5-mare-unit-tone`).
    fn plains_tone_at(&self, d: [f64; 3], radius_km: f64) -> Option<f64> {
        self.plains
            .iter()
            .zip(&self.plains_cut)
            .filter(|(p, cut)| p.covers_within(d, radius_km, **cut))
            .map(|(p, _)| p)
            .max_by(|a, b| a.formed_myr.total_cmp(&b.formed_myr))
            .map(|p| {
                use crate::place_hash::{fnv1a32, fold, unit};
                let at = (p.dir[0].to_bits() >> 32) as u32;
                unit(fold(fnv1a32(&p.id), &[at, 0x6d61_7265]))
            })
    }

    /// When the newest plains unit covering the point erupted, Myr since the
    /// world formed.
    fn plains_at(&self, d: [f64; 3], radius_km: f64) -> Option<f64> {
        self.plains
            .iter()
            .zip(&self.plains_cut)
            .filter(|(p, cut)| p.covers_within(d, radius_km, **cut))
            .map(|(p, _)| p)
            .map(|p| p.formed_myr)
            .fold(None, |a: Option<f64>, t| Some(a.map_or(t, |x| x.max(t))))
    }
}

impl Lakes {
    /// The wear's lakes, or None where it left none.
    // plumbing: reads the wear's lakes and the river net by cell
    fn of(grid: &crate::plates::Grid, worn: &crate::wear::Wear, relief_m: f64) -> Option<Self> {
        let nc = worn.lake.len();
        if worn.level_m.len() != nc || !worn.lake.iter().any(|x| *x) {
            return None;
        }
        let round = |has: &[bool]| -> Vec<bool> {
            (0..nc)
                .map(|c| has[c] || grid.neighbours(c).iter().any(|&n| has[n]))
                .collect()
        };
        // A cell across a corner is next to two of the cells at the sides.
        let beside = (0..nc)
            .map(|c| {
                let sides = grid.neighbours(c);
                worn.lake[c]
                    || sides.iter().any(|&n| worn.lake[n])
                    || sides.iter().enumerate().any(|(i, &n)| {
                        grid.neighbours(n).iter().any(|&x| {
                            worn.lake[x]
                                && sides[i + 1..]
                                    .iter()
                                    .any(|&o| grid.neighbours(o).contains(&x))
                        })
                    })
            })
            .collect();
        let levels = lake_levels(grid, worn);
        Some(Lakes {
            own: (0..nc)
                .map(|c| levels[c].map(|l| (l, l - worn.heights[c])))
                .collect(),
            // Twice round takes in the corners.
            near: round(&round(&worn.lake)),
            beside,
            relief_m,
        })
    }
}

/// Per cell, the level of the lake in it: the wear's, or the lowest pass at a
/// corner of any of the lake's cells where that is lower. A cell whose ground
/// stands above it is dry land.
// plumbing: reads the wear's filled levels on the ground between its cells
fn lake_levels(grid: &crate::plates::Grid, worn: &crate::wear::Wear) -> Vec<Option<f64>> {
    let nc = worn.lake.len();
    let (h, level) = (&worn.heights, &worn.level_m);
    let one = |a: usize, b: usize| worn.lake[b] && (level[a] - level[b]).abs() < ONE_LAKE_M;
    let mut out: Vec<Option<f64>> = vec![None; nc];
    let mut seen = vec![false; nc];
    for first in 0..nc {
        if seen[first] || !worn.lake[first] {
            continue;
        }
        seen[first] = true;
        let mut cells = vec![first];
        let mut pass = f64::INFINITY;
        let mut k = 0;
        while k < cells.len() {
            let c = cells[k];
            k += 1;
            let sides = grid.neighbours(c);
            for &n in &sides {
                if one(c, n) && !seen[n] {
                    seen[n] = true;
                    cells.push(n);
                }
            }
            for (i, &a) in sides.iter().enumerate() {
                for &b in &sides[i + 1..] {
                    for q in grid.neighbours(a) {
                        if q == c || !grid.neighbours(b).contains(&q) || one(c, q) {
                            continue;
                        }
                        // Water across the pass holds this lake up to its own level.
                        let there = if worn.lake[q] { level[q] } else { h[q] };
                        pass = pass.min(corner_pass(h[c], [h[a], h[b]], h[q]).max(there));
                    }
                }
            }
        }
        for c in cells {
            let l = level[c].min(pass);
            out[c] = (l > h[c]).then_some(l);
        }
    }
    out
}

/// Steps of the mean-age sum over a world's life.
const RENEWAL_AGE_STEPS: u32 = 400;

/// Mean age of the ground at the field's epoch, Myr, under the regimes'
/// global renewal: a point's ground made `a` Myr ago survives with the share
/// S(epoch − a) the crater field already uses (`renewal_kept`), so the share
/// of the surface older than `a` is S, and the mean age is ∫ S da over the
/// world's life (a steady renewal at rate 1/τ gives τ). None when no regime
/// renews it (the mean is then the whole life, and the regime's age stands).
fn renewal_mean_age_myr(field: &crate::impacts::CraterField) -> Option<f64> {
    let epoch = field.epoch_myr();
    // IF4: no ground is older than its record says.
    let dated = field.dated.map(|t| epoch - t);
    if epoch <= 0.0 || field.renewal_kept(0.0) >= 1.0 {
        return dated;
    }
    // Midpoint sum in u = sqrt(a / epoch) so short renewal times (Io's
    // million years) are resolved as well as Europa's tens of millions.
    let n = RENEWAL_AGE_STEPS;
    let mut sum = 0.0;
    for k in 0..n {
        let u = (k as f64 + 0.5) / n as f64;
        let a = epoch * u * u;
        // da = 2 epoch u du
        sum += field.renewal_kept(epoch - a) * 2.0 * epoch * u / n as f64;
    }
    Some(dated.map_or(sum, |a| sum.min(a)))
}

/// Average a child tile 2 × 2 onto its quarter of the parent: returns the
/// largest difference in metres over that quarter.
pub fn downsample_error_m(parent: &Tile, child: &Tile) -> f64 {
    let s = parent.samples as usize;
    let half = s / 2;
    let (ox, oy) = (
        (child.key.x % 2) as usize * half,
        (child.key.y % 2) as usize * half,
    );
    let mut worst: f64 = 0.0;
    for j in 0..half {
        for i in 0..half {
            let c = |a: usize, b: usize| child.elevation_dm[(2 * j + b) * s + 2 * i + a] as f64;
            let avg = 0.25 * (c(0, 0) + c(1, 0) + c(0, 1) + c(1, 1));
            let p = parent.elevation_dm[(oy + j) * s + ox + i] as f64;
            worst = worst.max((avg - p).abs() / 10.0);
        }
    }
    worst
}

/// Heights at one level, with each tile's gathered features kept (see
/// [`Atlas::heights`]). The same sum as [`Atlas::height_at`].
pub struct Heights<'a> {
    atlas: &'a Atlas,
    level: u8,
    tiles: Vec<HeightTile>,
}

/// A tile's features, landforms and stamps, as [`Heights`] keeps them.
type HeightTile = (
    TileKey,
    std::sync::Arc<TileFeatures>,
    TileLandforms,
    Vec<stamps::Stamp>,
);

impl Heights<'_> {
    /// The ground these heights are read from.
    pub(crate) fn atlas(&self) -> &Atlas {
        self.atlas
    }

    pub fn at(&mut self, d: [f64; 3]) -> f64 {
        let a = self.atlas;
        let key = a.tile_key_at(d, self.level);
        let i = match self.tiles.iter().position(|t| t.0 == key) {
            Some(i) => i,
            None => {
                let mut tags = vec![];
                let lands = a.tile_landforms(key, &mut tags);
                let st = stamps::for_tile(a, key);
                self.tiles.push((key, a.tile_features_kept(key), lands, st));
                self.tiles.len() - 1
            }
        };
        let (_, feats, lands, st) = &self.tiles[i];
        let rk = a.radius_m / 1000.0;
        let (mut h, _) = a.height(d, a.octaves_at(self.level));
        h += feats.height(d, rk);
        for l in &lands.relief {
            h += crate::regimes::landform_height(l, d, rk).0;
        }
        // GU3b's stamps, as `build` adds them (it was missing here: paths
        // and pins read the land without them).
        for x in st {
            h += x.height_at(d, a.radius_m);
        }
        h = a.carved_last(d, h, a.octaves_at(self.level));
        h = lands.settled(lands.pools.iter(), d, rk, h);
        h = a.iced(h);
        if let Some(c) = a.regime_layer.as_ref().and_then(|r| r.clouds.as_ref()) {
            h += c.at(d, rk).1;
        }
        h
    }
}
