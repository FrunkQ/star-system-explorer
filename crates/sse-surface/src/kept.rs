//! The surface's stages in the one kept-results store (track KR, KR2; design
//! `handover/design/SSE4-kept-results-design.md`). Each is a plain function
//! of its record: the kernel builds the record from the universe, the store
//! keeps the answer under the record's hash, the physics in force and the
//! kernel build. These replace the surface's own caches: the envelope memo
//! (PQ0, PR 883), the kernel's envelope list, its Orbit atlas list (S16) and
//! its survey list.

use crate::atlas::Atlas;
use crate::survey::{Survey, SurveyOptions};
use crate::{Body, SurfaceEnvelope, SurfaceSettings};
use sse_core::Seed;
use sse_kept::{Key, Stage, Weigh};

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
    const VERSION: u32 = 1;
    type Ask<'a> = (&'a SurfaceSettings, &'a Body);
    type Out = SurfaceEnvelope;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(s, b)| crate::envelope_fresh(s, b);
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
