//! The surface's stages in the one kept-results store (track KR, KR2; design
//! `handover/design/SSE4-kept-results-design.md`). Each is a plain function
//! of its record: the kernel builds the record from the universe, the store
//! keeps the answer under the record's hash, the physics in force and the
//! kernel build. These replace the surface's own caches: the envelope memo
//! (PQ0, PR 883), the kernel's envelope list, its Orbit atlas list (S16) and
//! its survey list.

use crate::atlas::{Atlas, Refusal, Tile, TileKey};
use crate::detail::Level;
use crate::named::{AuthoredName, Register, Rename};
use crate::plates::{PlateHistory, PlateSettings};
use crate::sketch::SurveyState;
use crate::survey::{Survey, SurveyOptions};
use crate::{Body, EnvelopeSettings, SurfaceEnvelope, SurfaceSettings};
use sse_core::{time::YEAR_S, Seed};
use sse_kept::{Key, Keyed, Stage, Weigh};
use std::borrow::Cow;

sse_kept::weigh_by_serde!(SurfaceEnvelope, Register, PlateHistory);

/// L7: a real world's measured heights by their id in the measured-ground table (the body's `surface.heights`),
/// as the records below carry it. The kernel loads the files before it asks, so a miss here is a refusal, never an
/// answer made without them.
fn measured_of(
    id: Option<&str>,
) -> Result<Option<std::sync::Arc<crate::measured::Measured>>, String> {
    id.map(|i| crate::measured::load(i).map_err(|n| n.to_string()))
        .transpose()
}

impl Weigh for Atlas {
    const WORKING: bool = true;
    fn drop_working(&self) {
        self.drop_own_working();
    }
    fn bytes(&self) -> usize {
        self.weigh().0
    }
    fn fingerprint(&self) -> Key {
        self.weigh().1
    }
}

impl Survey {
    fn weigh_all(&self) -> (usize, Key) {
        let (ab, ak) = self.atlas.weigh();
        let mut h = sse_kept::Hashing::new("sse-surface.survey");
        h.bytes(&ak.0);
        let rest = format!(
            "{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}",
            self.envelope,
            self.level,
            self.aerostat,
            self.tubes,
            self.seed,
            self.climate,
            self.climate_map,
            self.stages,
            self.weathering,
            self.ice_ground,
            self.settings,
        );
        h.text(&rest);
        (ab + rest.len(), h.finish())
    }
}

impl Weigh for Survey {
    const WORKING: bool = true;
    fn drop_working(&self) {
        self.atlas.drop_own_working();
    }
    fn bytes(&self) -> usize {
        self.weigh_all().0
    }
    fn fingerprint(&self) -> Key {
        self.weigh_all().1
    }
}

/// A world's envelope (its regimes over its life, interior and air): a pure
/// function of the world and the surface settings. No date: the world's age
/// is a fact of the body record.
pub struct Envelope;

impl Stage for Envelope {
    const ID: &'static str = "surface.envelope";
    const VERSION: u32 = 2;
    type Ask<'a> = (EnvelopeSettings<'a>, &'a Body);
    type Out = SurfaceEnvelope;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(s, b)| crate::envelope_fresh(*s, b);
}

/// The grain atlas dates lie on ([`crate::detail::orbit_epoch_gyr`]): a thousand Julian years, in seconds.
const GRAIN_S: i64 = 1000 * YEAR_S;

/// The record of a world's one ground atlas (track GA): the stack's
/// settings, the detail level (Orbit, the one every screen reads; Survey,
/// the refined run asked for by name), the world, its seed, the date already
/// snapped to the atlas's grain ([`crate::detail::orbit_epoch_gyr`], the
/// thousand years KR1 chose with Alex on 3 Dec 2026), and the options read
/// from the world's system (its measured air, distance from the star, fresh
/// ice, belt, plasma, orbit track and moons). The GM's names and renames are
/// not in it: they change the register, never the ground ([`RegisterAsk`]).
#[derive(serde::Serialize)]
pub struct AtlasAsk<'a> {
    pub settings: &'a SurfaceSettings,
    pub level: Level,
    pub body: &'a Body,
    pub seed: &'a Seed,
    /// Gyr on the world's own axis, already snapped: build the record with
    /// [`AtlasAsk::new`], which snaps.
    pub(crate) epoch_gyr: f64,
    opts: Cow<'a, SurveyOptions>,
    /// L7: the world's measured heights, by id (`None`: generated ground).
    pub measured: Option<&'a str>,
}

impl<'a> AtlasAsk<'a> {
    /// The record at `epoch_gyr`, snapped to the atlas's grain before the
    /// record is made, so the atlas is built at the date it is filed under
    /// (fault F1 of the kept-results design), with the options' names and
    /// renames left out.
    pub fn new(
        settings: &'a SurfaceSettings,
        level: Level,
        body: &'a Body,
        seed: &'a Seed,
        epoch_gyr: f64,
        opts: &'a SurveyOptions,
        measured: Option<&'a str>,
    ) -> Self {
        let opts = if opts.names.is_empty() && opts.renames.is_empty() {
            Cow::Borrowed(opts)
        } else {
            Cow::Owned(SurveyOptions {
                names: vec![],
                renames: vec![],
                ..opts.clone()
            })
        };
        AtlasAsk {
            settings,
            level,
            body,
            seed,
            epoch_gyr: crate::detail::orbit_epoch_gyr(epoch_gyr),
            opts,
            measured,
        }
    }

    /// The record's date in whole seconds: it lies on the grain, a thousand Julian years, so nothing is lost.
    pub fn at_s(&self) -> i64 {
        let grains = sse_core::math::round(self.epoch_gyr * 1.0e6) as i64;
        grains.saturating_mul(GRAIN_S)
    }

    /// The record at a date in seconds: [`AtlasAsk::at_s`]'s gives the same record back, bit for bit.
    pub fn at(
        settings: &'a SurfaceSettings,
        level: Level,
        body: &'a Body,
        seed: &'a Seed,
        at_s: i64,
        opts: &'a SurveyOptions,
        measured: Option<&'a str>,
    ) -> Self {
        let grains = at_s / GRAIN_S;
        Self::new(
            settings,
            level,
            body,
            seed,
            grains as f64 / 1.0e6,
            opts,
            measured,
        )
    }

    pub fn opts(&self) -> &SurveyOptions {
        &self.opts
    }
}

/// A world's one ground atlas (stage `surface.atlas`, track GA): every
/// surface stage in order (`survey::ground`). It replaces the Orbit atlas
/// the globe drew and the survey the landing read, which ran the same chain
/// twice with different options, dates and features.
pub struct GroundAtlas;

impl Stage for GroundAtlas {
    const ID: &'static str = "surface.atlas";
    const VERSION: u32 = 1;
    type Ask<'a> = AtlasAsk<'a>;
    type Out = Result<Survey, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        crate::survey::ground_measured(
            a.settings,
            a.level,
            a.body,
            a.seed,
            a.epoch_gyr,
            &a.opts,
            measured_of(a.measured)?,
        )
    };
}

/// A world's ground atlas, from the store.
pub fn atlas(ask: &AtlasAsk<'_>) -> Keyed<Result<Survey, String>> {
    sse_kept::get_keyed::<GroundAtlas>(ask)
}

/// The record of a world's feature register: the atlas it is read from,
/// named by the key the store keeps it under, and the GM's names and
/// renames. The atlas rides beside the record, never in its hash. Build it
/// with [`RegisterAsk::of`], so the key always names the atlas carried.
#[derive(serde::Serialize)]
pub struct RegisterAsk<'a> {
    from: Option<Key>,
    #[serde(skip)]
    ground: &'a Survey,
    names: &'a [AuthoredName],
    renames: &'a [Rename],
}

impl<'a> RegisterAsk<'a> {
    pub fn of(
        ground: &'a Keyed<Result<Survey, String>>,
        names: &'a [AuthoredName],
        renames: &'a [Rename],
    ) -> Result<Self, String> {
        let g = ground.as_ref().map_err(Clone::clone)?;
        Ok(RegisterAsk {
            from: ground.key(),
            ground: g,
            names,
            renames,
        })
    }
}

/// A world's feature register (stage `surface.register`): a reading of its
/// one atlas (`survey::register_of`); None for a giant.
pub struct FeatureRegister;

impl Stage for FeatureRegister {
    const ID: &'static str = "surface.register";
    const VERSION: u32 = 1;
    type Ask<'a> = RegisterAsk<'a>;
    type Out = Option<Result<Register, String>>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out =
        |a| crate::survey::register_of(a.ground, a.names, a.renames);
}

/// A register, from the store.
pub fn register(ask: &RegisterAsk<'_>) -> std::sync::Arc<Option<Result<Register, String>>> {
    sse_kept::get::<FeatureRegister>(ask)
}

/// The record of a plate run (S2): the plate settings (a Survey level's
/// carry its Orbit guide), the world's envelope, its seed and the date. The
/// run reads nothing else of the surface settings.
#[derive(serde::Serialize)]
pub struct PlatesAsk<'a> {
    pub plates: &'a PlateSettings,
    pub envelope: &'a SurfaceEnvelope,
    pub seed: &'a Seed,
    pub epoch_gyr: f64,
}

/// A world's plate run (stage `surface.plates`): the first stage of its
/// atlas, and what the weather's land and coasts are read from, so the
/// weather never runs the plates a second time.
pub struct Plates;

impl Stage for Plates {
    const ID: &'static str = "surface.plates";
    const VERSION: u32 = 1;
    type Ask<'a> = PlatesAsk<'a>;
    type Out = PlateHistory;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out =
        |a| crate::plates::history_of(a.plates, a.envelope, a.seed, a.epoch_gyr);
}

/// A plate run, from the store.
pub fn plates(
    plates: &PlateSettings,
    envelope: &SurfaceEnvelope,
    seed: &Seed,
    epoch_gyr: f64,
) -> std::sync::Arc<PlateHistory> {
    sse_kept::get::<Plates>(&PlatesAsk {
        plates,
        envelope,
        seed,
        epoch_gyr,
    })
}

/// The record of a world's land and coasts by latitude, read off its
/// Orbit-level map for the weather (W7c part 2a): the settings, the world's
/// envelope, its seed, its oceans and the date, already snapped to the Orbit
/// atlas's thousand years by the caller so both read one map.
#[derive(serde::Serialize)]
pub struct LandAsk<'a> {
    pub settings: &'a SurfaceSettings,
    pub envelope: &'a SurfaceEnvelope,
    pub seed: &'a Seed,
    epoch_gyr: f64,
    pub oceans: f64,
    /// L7: the world's measured heights, by id (`None`: generated ground).
    pub measured: Option<&'a str>,
}

impl<'a> LandAsk<'a> {
    pub fn new(
        settings: &'a SurfaceSettings,
        envelope: &'a SurfaceEnvelope,
        seed: &'a Seed,
        epoch_gyr: f64,
        oceans: f64,
        measured: Option<&'a str>,
    ) -> Self {
        LandAsk {
            settings,
            envelope,
            seed,
            epoch_gyr: crate::detail::orbit_epoch_gyr(epoch_gyr),
            oceans,
            measured,
        }
    }

    /// The Orbit atlas's own plate run, from the store: never run a second time for the weather.
    fn plates(&self) -> std::sync::Arc<PlateHistory> {
        let orbit = crate::detail::orbit_settings(self.settings);
        plates(&orbit.plates, self.envelope, self.seed, self.epoch_gyr)
    }

    /// The record's date in seconds on the world's own axis.
    fn date_s(&self) -> f64 {
        self.epoch_gyr * crate::GYR_S
    }
}

/// A world's land and coasts by latitude (stage `climate.land`).
pub struct Land;

impl Stage for Land {
    const ID: &'static str = "climate.land";
    const VERSION: u32 = 1;
    type Ask<'a> = LandAsk<'a>;
    type Out = sse_climate::Extra;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        crate::climate::land_extra(
            a.settings,
            a.envelope,
            a.seed,
            a.oceans,
            a.date_s(),
            &Default::default(),
            &|| a.plates(),
            measured_of(a.measured).ok().flatten().as_deref(),
        )
    };
}

/// A world's heights as the weather over it reads them: the map its climate's land and coasts are read from
/// ([`Land`]), kept whole. A real world's is its measured one.
pub struct BroadMap {
    heights: Heights,
    /// TS2: the seas and lakes that are landforms, which no height map shows.
    lakes: crate::climate::LandformSeas,
}

enum Heights {
    Measured {
        heights: std::sync::Arc<crate::measured::Measured>,
        seas: bool,
    },
    Grown(std::sync::Arc<GrownMap>),
}

/// Heights above the sea (or the datum of a world without one) on the Orbit-level plate grid, m.
pub struct GrownMap {
    grid: crate::plates::Grid,
    elevation_m: Vec<f64>,
    seas: bool,
}

impl BroadMap {
    pub fn of(ask: &LandAsk<'_>) -> Result<Self, String> {
        let heights = match measured_of(ask.measured)? {
            Some(heights) => Heights::Measured {
                heights,
                seas: ask.oceans > 0.0,
            },
            None => Heights::Grown(sse_kept::get::<GrownLand>(ask)),
        };
        let (s, env) = (ask.settings, ask.envelope);
        let lakes = crate::climate::LandformSeas::of(s, env, ask.seed, ask.oceans, ask.date_s());
        Ok(BroadMap { heights, lakes })
    }

    /// Height, m, and whether it is under the sea.
    pub fn ground(&self, d: [f64; 3]) -> (f64, bool) {
        let (h, sea, seas) = match &self.heights {
            // The level the climate's own land is read at.
            Heights::Measured { heights, seas } => {
                (heights.height(d, 1), heights.water_m(d, 1), *seas)
            }
            Heights::Grown(g) => (g.height(d), 0.0, g.seas),
        };
        (h, (seas && h <= sea) || self.lakes.holds(d))
    }
}

impl GrownMap {
    /// Smooth between the cells round a direction: each weighs less with distance and nothing past a cell and a half,
    /// so a slope read across a cell's edge is the land's and not the edge's.
    fn height(&self, d: [f64; 3]) -> f64 {
        let reach = 1.5 * sse_core::math::PI / 2.0 / self.grid.n as f64;
        let here = self.grid.cell_at(d);
        let mut round = vec![here];
        for a in self.grid.neighbours(here) {
            for b in std::iter::once(a).chain(self.grid.neighbours(a)) {
                if !round.contains(&b) {
                    round.push(b);
                }
            }
        }
        let (mut sum, mut weight) = (0.0, 0.0);
        for k in round {
            let x = sse_core::sphere::angle(d, self.grid.dirs[k]) / reach;
            let w = (1.0 - x * x).max(0.0) * (1.0 - x * x).max(0.0);
            sum += w * self.elevation_m[k];
            weight += w;
        }
        if weight > 0.0 {
            sum / weight
        } else {
            self.elevation_m[here]
        }
    }
}

/// A grown world's heights for its weather (stage `weather.ground`).
pub struct GrownLand;

impl Stage for GrownLand {
    const ID: &'static str = "weather.ground";
    const VERSION: u32 = 1;
    type Ask<'a> = LandAsk<'a>;
    type Out = GrownMap;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        let (grid, elevation_m) =
            crate::climate::broad_heights(a.settings, a.envelope, a.seed, a.oceans, &a.plates());
        GrownMap {
            grid,
            elevation_m,
            seas: a.oceans > 0.0,
        }
    };
}

impl Weigh for GrownMap {
    fn bytes(&self) -> usize {
        // The heights, and the grid's directions, neighbours and edges.
        self.elevation_m.len() * (8 + 24 + 32) + self.grid.n as usize * 8
    }
    fn fingerprint(&self) -> Key {
        let mut h = sse_kept::Hashing::new("sse-surface.weather-ground");
        h.bytes(&[self.seas as u8]);
        for z in &self.elevation_m {
            h.bytes(&z.to_le_bytes());
        }
        h.finish()
    }
}

/// A channel of a tile, as its little-endian bytes and back.
pub trait Channel {
    /// Its bytes, leaving it empty.
    fn take(&mut self) -> Vec<u8>;
    fn put(&mut self, bytes: &[u8]);
}
macro_rules! channel {
    ($($t:ty),+) => {$(
        impl Channel for Vec<$t> {
            fn take(&mut self) -> Vec<u8> {
                std::mem::take(self).iter().flat_map(|x| x.to_le_bytes()).collect()
            }
            fn put(&mut self, bytes: &[u8]) {
                let (all, _) = bytes.as_chunks();
                *self = all.iter().map(|x| <$t>::from_le_bytes(*x)).collect();
            }
        }
    )+};
}
channel!(u8, u16, u32, i32);

/// `$then!` of every channel of a tile: the one list of them, in the order they are packed.
macro_rules! channels {
    ($then:ident, $tile:expr) => {
        $then!($tile; elevation_dm material cover slope_ddeg surface_age_myr albedo flow wetness deposit structure
            colour maturity snow dust sand plume_s plume_so2 top_rgb lake_dm)
    };
}

impl Tile {
    /// Its channels by name.
    pub fn channels(&mut self) -> Vec<(&'static str, &mut dyn Channel)> {
        macro_rules! lend {
            ($t:expr; $($c:ident)*) => { vec![$((stringify!($c), &mut $t.$c as &mut dyn Channel)),*] };
        }
        channels!(lend, self)
    }
}

impl Weigh for Tile {
    /// The channels' own bytes (the tile is held as raw numbers; base64 and
    /// JSON are made only for the reply).
    fn bytes(&self) -> usize {
        macro_rules! weigh {
            ($t:expr; $($c:ident)*) => { 0 $(+ size_of_val(&$t.$c[..]))* };
        }
        std::mem::size_of::<Tile>()
            + channels!(weigh, self)
            + self.tags.iter().map(String::len).sum::<usize>()
            + self.pending.iter().map(String::len).sum::<usize>()
            + self.hash.len()
    }
    fn fingerprint(&self) -> Key {
        sse_kept::by_serde(self).1
    }
}

/// The record of one tile (speed audit item 5): the atlas it is cut from,
/// named by the key the store keeps that atlas under (a hash of everything
/// that built it: world, settings, seed, snapped date, options), the tile's
/// place, the survey state, and the season (PQ15: the mean anomaly of the
/// orbit that makes the world's year, none for the year's mean). The atlas
/// itself rides beside the record, never in its hash. Build it from a kept
/// ground atlas with [`TileAsk::of_survey`], so the key always names the
/// atlas it carries.
///
/// The season is exact, not snapped: the same date's tiles are kept, a new
/// date is a new tile (snapping it to a grain is a ground golden move, left
/// to the grain ladder rows).
#[derive(serde::Serialize)]
pub struct TileAsk<'a> {
    from: Option<Key>,
    /// None only in a record made to name a tile ([`TileAsk::key_in`]), which is never worked out.
    #[serde(skip)]
    atlas: Option<&'a Atlas>,
    key: TileKey,
    state: SurveyState,
    season: Option<f64>,
    /// A coarse tile's samples a side (none: the atlas's own).
    #[serde(skip_serializing_if = "Option::is_none")]
    samples: Option<u32>,
}

impl<'a> TileAsk<'a> {
    /// The same tile, coarse: `samples` a side (a quick first picture).
    pub fn coarse(self, samples: Option<u32>) -> Self {
        TileAsk { samples, ..self }
    }

    /// A tile of a world's kept ground atlas ([`GroundAtlas`]).
    pub fn of_survey(
        survey: &'a Keyed<Result<Survey, String>>,
        key: TileKey,
        state: SurveyState,
        season: Option<f64>,
    ) -> Result<Self, String> {
        let s = survey.as_ref().map_err(Clone::clone)?;
        Ok(TileAsk {
            from: survey.key(),
            atlas: Some(&s.atlas),
            key,
            state,
            season,
            samples: None,
        })
    }

    /// A tile of an atlas kept under `from` (a reader inside this crate
    /// that holds the atlas and its key: the landform reader).
    pub(crate) fn cut(
        from: Key,
        atlas: &'a Atlas,
        key: TileKey,
        state: SurveyState,
        season: Option<f64>,
    ) -> Self {
        TileAsk {
            from: Some(from),
            atlas: Some(atlas),
            key,
            state,
            season,
            samples: None,
        }
    }

    /// The key a tile is kept under, from its atlas's key alone: known before the atlas is worked out.
    pub fn key_in(
        atlas: Key,
        key: TileKey,
        state: SurveyState,
        season: Option<f64>,
        samples: Option<u32>,
    ) -> Option<Key> {
        sse_kept::key::<AtlasTile>(&TileAsk {
            from: Some(atlas),
            atlas: None,
            key,
            state,
            season,
            samples,
        })
    }
}

/// One tile of an atlas (stage `surface.tile`): the second read of the same
/// tile is the kept one (the audit measured 0.57 to 1.15 s for a second
/// identical six-tile ask). Replaces the atlas's unused `TileCache`.
pub struct AtlasTile;

impl Stage for AtlasTile {
    const ID: &'static str = "surface.tile";
    const VERSION: u32 = 1;
    // The page keeps every tile it draws.
    const HANDED_OVER: bool = true;
    type Ask<'a> = TileAsk<'a>;
    type Out = Result<Tile, Refusal>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        let atlas = a.atlas.expect("a tile is worked out from its atlas");
        atlas.tile_in_samples(a.key, a.state, a.season, a.samples)
    };
}

/// A tile, from the store.
pub fn tile(ask: &TileAsk<'_>) -> std::sync::Arc<Result<Tile, Refusal>> {
    sse_kept::get::<AtlasTile>(ask)
}
