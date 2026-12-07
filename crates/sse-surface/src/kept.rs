//! The surface's stages in the one kept-results store (track KR, KR2; design
//! `handover/design/SSE4-kept-results-design.md`). Each is a plain function
//! of its record: the kernel builds the record from the universe, the store
//! keeps the answer under the record's hash, the physics in force and the
//! kernel build. These replace the surface's own caches: the envelope memo
//! (PQ0, PR 883), the kernel's envelope list, its Orbit atlas list (S16) and
//! its survey list.

use crate::atlas::{Atlas, Refusal, Tile, TileKey};
use crate::sketch::SurveyState;
use crate::survey::{Survey, SurveyOptions};
use crate::{Body, EnvelopeSettings, SurfaceEnvelope, SurfaceSettings};
use sse_core::Seed;
use sse_kept::{Key, Keyed, Stage, Weigh};

sse_kept::weigh_by_serde!(SurfaceEnvelope);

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
            "{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}|{:?}",
            self.envelope,
            self.register,
            self.aerostat,
            self.tubes,
            self.seed,
            self.climate,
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

/// The record of an Orbit-level atlas (S16): the world, its seed, the date
/// already snapped to the atlas's grain ([`crate::detail::orbit_epoch_gyr`],
/// the thousand years KR1 chose with Alex on 3 Dec 2026), and the survey
/// options read from the world's system (its measured air, distance from the
/// star, fresh ice, belt and plasma).
#[derive(serde::Serialize)]
pub struct OrbitAsk<'a> {
    pub settings: &'a SurfaceSettings,
    pub body: &'a Body,
    pub seed: &'a Seed,
    /// Gyr on the world's own axis, already snapped: build it with
    /// [`OrbitAsk::new`], which snaps.
    epoch_gyr: f64,
    pub opts: &'a SurveyOptions,
    /// L7: the world's measured heights, by id (`None`: generated ground).
    pub measured: Option<&'a str>,
}

impl<'a> OrbitAsk<'a> {
    /// The record at `epoch_gyr`, snapped to the atlas's grain before the
    /// record is made, so the atlas is built at the date it is filed under
    /// (fault F1 of the design: it was filed at the rounded date and built at
    /// the asked one, so the first asker won).
    pub fn new(
        settings: &'a SurfaceSettings,
        body: &'a Body,
        seed: &'a Seed,
        epoch_gyr: f64,
        opts: &'a SurveyOptions,
        measured: Option<&'a str>,
    ) -> Self {
        OrbitAsk {
            settings,
            body,
            seed,
            epoch_gyr: crate::detail::orbit_epoch_gyr(epoch_gyr),
            opts,
            measured,
        }
    }

    pub fn epoch_gyr(&self) -> f64 {
        self.epoch_gyr
    }
}

/// A world's Orbit-level atlas: the coarse plate run every tile reads, the
/// run a survey later refines.
pub struct OrbitAtlas;

impl Stage for OrbitAtlas {
    const ID: &'static str = "surface.orbit_atlas";
    const VERSION: u32 = 1;
    type Ask<'a> = OrbitAsk<'a>;
    type Out = Result<Atlas, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        crate::detail::orbit_atlas_measured(
            a.settings,
            a.body,
            a.seed,
            a.epoch_gyr,
            a.opts,
            measured_of(a.measured)?,
        )
    };
}

/// The record of a survey: the settings (the Orbit level's when quick), the
/// world, its seed, the date on its own axis and the survey options. The
/// date is not snapped yet (a survey keeps the exact date it was asked at,
/// so a new date is a new survey: safe, rarely reused).
#[derive(serde::Serialize)]
pub struct SurveyAsk<'a> {
    pub settings: &'a SurfaceSettings,
    pub body: &'a Body,
    pub seed: &'a Seed,
    pub epoch_gyr: f64,
    pub opts: &'a SurveyOptions,
    /// L7: the world's measured heights, by id (`None`: generated ground).
    pub measured: Option<&'a str>,
}

/// One world surveyed: every surface stage in order (`survey_world`).
pub struct SurveyWorld;

impl Stage for SurveyWorld {
    const ID: &'static str = "surface.survey";
    const VERSION: u32 = 1;
    type Ask<'a> = SurveyAsk<'a>;
    type Out = Result<Survey, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        crate::survey::survey_world_real(
            a.settings,
            a.body,
            a.seed,
            a.epoch_gyr,
            a.opts,
            measured_of(a.measured)?,
        )
    };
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
            a.epoch_gyr,
            a.oceans,
            &Default::default(),
            None,
            measured_of(a.measured).ok().flatten().as_deref(),
        )
    };
}

impl Weigh for Tile {
    /// The channels' own bytes (the tile is held as raw numbers; base64 and
    /// JSON are made only for the reply).
    fn bytes(&self) -> usize {
        let v = |n: usize, w: usize| n * w;
        std::mem::size_of::<Tile>()
            + v(self.elevation_dm.len(), 4)
            + self.material.len()
            + self.cover.len()
            + v(self.slope_ddeg.len(), 2)
            + v(self.surface_age_myr.len(), 4)
            + v(self.albedo.len(), 2)
            + self.tags.iter().map(String::len).sum::<usize>()
            + self.flow.len()
            + self.wetness.len()
            + self.deposit.len()
            + self.structure.len()
            + v(self.colour.len(), 4)
            + self.maturity.len()
            + self.snow.len()
            + self.dust.len()
            + v(self.top_rgb.len(), 2)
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
/// atlas or survey with [`TileAsk::of_atlas`] or [`TileAsk::of_survey`], so
/// the key always names the atlas it carries.
///
/// The season is exact, not snapped: the same date's tiles are kept, a new
/// date is a new tile (snapping it to a grain is a ground golden move, left
/// to the grain ladder rows).
#[derive(serde::Serialize)]
pub struct TileAsk<'a> {
    from: Option<Key>,
    #[serde(skip)]
    atlas: &'a Atlas,
    key: TileKey,
    state: SurveyState,
    season: Option<f64>,
}

impl<'a> TileAsk<'a> {
    /// A tile of a kept Orbit-level atlas ([`OrbitAtlas`]).
    pub fn of_atlas(
        atlas: &'a Keyed<Result<Atlas, String>>,
        key: TileKey,
        state: SurveyState,
        season: Option<f64>,
    ) -> Result<Self, String> {
        let a = atlas.as_ref().map_err(Clone::clone)?;
        Ok(TileAsk {
            from: atlas.key(),
            atlas: a,
            key,
            state,
            season,
        })
    }

    /// A tile of a kept survey's atlas ([`SurveyWorld`]).
    pub fn of_survey(
        survey: &'a Keyed<Result<Survey, String>>,
        key: TileKey,
        state: SurveyState,
        season: Option<f64>,
    ) -> Result<Self, String> {
        let s = survey.as_ref().map_err(Clone::clone)?;
        Ok(TileAsk {
            from: survey.key(),
            atlas: &s.atlas,
            key,
            state,
            season,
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
    type Ask<'a> = TileAsk<'a>;
    type Out = Result<Tile, Refusal>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out =
        |a| a.atlas.tile_in(a.key, a.state, a.season);
}

/// A tile, from the store.
pub fn tile(ask: &TileAsk<'_>) -> std::sync::Arc<Result<Tile, Refusal>> {
    sse_kept::get::<AtlasTile>(ask)
}
