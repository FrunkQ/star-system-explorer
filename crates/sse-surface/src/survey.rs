//! The ground of one world, every stage in order: plates (S2), wearing down
//! (S3), impacts and volcanism (S4), regime landforms (S6), then cover,
//! deposits, the built layer and GM edits (S7). A giant gets its cloud deck
//! only. This is a world's one ground atlas (stage `surface.atlas`, track GA):
//! the globe's tiles, the survey, the ground character, caves, descents and
//! landforms all read it, and the feature register is a reading of it
//! ([`register_of`], stage `surface.register`), never a second chain.

use crate::atlas::Atlas;
use crate::climate::{wet_climate, WorldClimate};
use crate::cover::{aerostat_band, layers, AerostatBand, Air, CoverInputs, Reshape};
use crate::detail::Level;
use crate::impacts::{impacts, ImpactHistory, ImpactInputs};
use crate::named::{register, AuthoredName, Register, Rename};
use crate::regimes::{regime_surface, RegimeInputs};
use crate::wear::{wear_world, WaterHistory};
use crate::{envelope, Body, SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::Seed;
use sse_core::{math as m, sphere};

pub const SURVEY_VERSION: &str = "surface-survey-v1";

/// What the survey needs beyond the body: the GM's and the campaign's inputs.
/// Sent to worker kernels as it is written out: no `serde(skip)` here (see
/// [`crate::SurfaceEnvelope`]).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct SurveyOptions {
    /// Day length, hours; a locked world's orbital period when not given.
    #[serde(default)]
    pub rotation_hours: Option<f64>,
    #[serde(default)]
    pub obliquity_deg: Option<f64>,
    /// Biosphere productivity relative to Earth's (0: lifeless).
    #[serde(default)]
    pub life: f64,
    /// Built kinds to place by rule; empty for an unsettled world.
    #[serde(default)]
    pub settle: Vec<String>,
    #[serde(default)]
    pub reshape: Vec<Reshape>,
    #[serde(default)]
    pub names: Vec<AuthoredName>,
    #[serde(default)]
    pub renames: Vec<Rename>,
    /// Cloud-level wind for the aerostat band, m/s (the pack's default when absent).
    #[serde(default)]
    pub wind_m_s: Option<f64>,
    /// W9: the orbit's secular history (from T1, built by the kernel from the
    /// world's siblings) and the moons that pull on its bulge. Without a
    /// track the world has no ice-age cycles.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub orbit_track: Option<sse_climate::forcing::OrbitTrack>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub moons: Vec<sse_climate::forcing::MoonPull>,
    /// SOL5: the air's measured mix (volume fractions by lower-case
    /// formula: `n2`, `co2`, ...), from the record's
    /// `atmosphere.composition.*` facts; the default mix when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gases: Option<std::collections::BTreeMap<String, f64>>,
    /// SW1: the world's distance from its star, AU (a moon's is its
    /// planet's); from its own orbit or climate when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub star_distance_au: Option<f64>,
    /// PQ12: fresh ice settling on the ground from plume fallout and ring
    /// grains, kg m⁻² s⁻¹ (`fresh_ice::fresh_ice`, worked out by the kernel from
    /// the world's siblings); none settles when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fresh_ice_kg_m2_s: Option<f64>,
    /// PQ10a: the power a planet's belts put into the top layer of the
    /// ground, W/m² over the whole surface (the kernel works it out from the
    /// planet's field); none when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub belt_w_m2: Option<f64>,
    /// PQ10c: the field's particles by face (plasma design PL2), for the
    /// top layer's trailing and leading faces; none when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plasma: Option<crate::top_layer::Plasma>,
    /// IF1: dark dust landing on a moon from space and from the small moons
    /// outside it (`outer_dust::outer_dust`, worked out by the kernel from
    /// the world's siblings); none when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outer_dust: Option<crate::outer_dust::OuterDust>,
    /// IF4: how long ago its ground was last made anew, s, where its record
    /// dates it (`surface.ground_age`); none: from its own heat alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ground_age_s: Option<f64>,
    /// L5: the world's kept vents (`vent` records read back by the kernel),
    /// drawn in place of the generated ones at the same key.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub kept_vents: Vec<crate::vents::KeptVent>,
}

impl SurveyOptions {
    /// The climate facts these options give: spin (signed) and tilt.
    pub fn extra(&self, rotation_hours: Option<f64>) -> sse_climate::Extra {
        sse_climate::Extra {
            rotation_hours,
            obliquity_deg: self.obliquity_deg,
            gases: self.gases.clone(),
            ..Default::default()
        }
    }
}

/// One world's ground: its one atlas and what the chain worked out on the
/// way (the climate it was worn under, its lava tubes, how it weathers). The
/// feature register is read from it ([`register_of`]).
#[derive(Clone, Debug)]
pub struct Survey {
    pub envelope: SurfaceEnvelope,
    pub atlas: Atlas,
    /// The detail level it was worked out at (S16): Orbit is the one every
    /// screen reads; Survey is the refined run asked for by name.
    pub level: Level,
    pub aerostat: Result<AerostatBand, String>,
    /// S14a: the lava tubes each lava source holds, as envelopes.
    pub tubes: Vec<crate::tubes::TubeField>,
    /// The seed the world was drawn from (a Site-level read draws from it again).
    pub seed: Seed,
    /// The one climate the ground was worn and covered under (None for a giant).
    pub climate: Option<WorldClimate>,
    /// Its climate zones on the wear's grid and its climate extremes (None
    /// for a giant), read off the climate the wear stage read.
    pub climate_map: Option<crate::climate_map::ClimateMap>,
    /// The stages that ran, in order.
    pub stages: Vec<String>,
    /// SW1: how its bare ground weathers (None for a giant).
    pub weathering: Option<crate::weathering::Weathering>,
    /// IG1: whether its bare ground is ice (None for a giant).
    pub ice_ground: Option<crate::ice_ground::IceGround>,
    /// GU3: the settings it was worked out under (the level's, from the
    /// stack's), so a later read (ground character, the register) reads the
    /// same creep, climate, features and fact floor without a side door to
    /// the shipped pack.
    pub settings: SurfaceSettings,
}

/// The day length the climate reads: given, else a locked world's orbital
/// period, by its own masses ([`crate::starlight::orbit_days`]).
pub fn day_hours(env: &SurfaceEnvelope, body: &Body, given: Option<f64>) -> Option<f64> {
    // A regime reads the length of the day, not its sense.
    given.or(body.spin_hours.map(f64::abs)).or_else(|| {
        let (days, _) = crate::starlight::orbit_days(body).filter(|_| env.locked)?;
        Some(days * 24.0)
    })
}

/// The ground of `body` at `epoch_gyr` (Gyr since it formed) at `level`:
/// the one chain every reader shares. `s` is the stack's settings; the
/// Orbit level runs them on the coarse grid of `detail::orbit_settings`
/// (the plate run a Survey refines). Every feature the chain makes is kept
/// at every level: what the register names is what the tiles draw.
pub fn ground(
    s: &SurfaceSettings,
    level: Level,
    body: &Body,
    seed: &Seed,
    epoch_gyr: f64,
    opts: &SurveyOptions,
) -> Result<Survey, String> {
    ground_measured(s, level, body, seed, epoch_gyr, opts, None)
}

/// L7: [`ground`] of a real world with measured heights: the atlas reads them from the first stage that reads
/// ground (the climate's land by latitude, the cover, the floods), so the coasts, ice and snow sit on the real
/// map; generated features are kept only below the size the map resolves. The register adopts the world's IAU
/// names ([`register_of`]).
pub fn ground_measured(
    s: &SurfaceSettings,
    level: Level,
    body: &Body,
    seed: &Seed,
    epoch_gyr: f64,
    opts: &SurveyOptions,
    measured: Option<std::sync::Arc<crate::measured::Measured>>,
) -> Result<Survey, String> {
    match level {
        Level::Orbit => {
            let o = crate::detail::orbit_settings(s);
            let mut sv = chain(&o, body, seed, epoch_gyr, opts, level, measured)?;
            if sv.atlas.has_plates() {
                sv.atlas.address = sv
                    .envelope
                    .address
                    .child_key("shell", &format!("orbit@{}", sv.atlas.epoch_myr))
                    .expect("valid shell key");
            }
            Ok(sv)
        }
        Level::Survey => chain(s, body, seed, epoch_gyr, opts, level, measured),
        Level::Glance | Level::Site => Err(format!(
            "no ground atlas at the {level:?} level: Orbit or Survey"
        )),
    }
}

/// Survey `body` at `epoch_gyr` (Gyr since it formed): the refined level.
pub fn survey_world(
    s: &SurfaceSettings,
    body: &Body,
    seed: &Seed,
    epoch_gyr: f64,
    opts: &SurveyOptions,
) -> Result<Survey, String> {
    ground(s, Level::Survey, body, seed, epoch_gyr, opts)
}

/// The climate zones and extremes of a surveyed world under another climate
/// of its own (TP11), `sea` whether any of its sea is left: read off the same
/// ground, where a sea's dry floor is land like any other. None where it has
/// none today (a giant).
pub fn climate_map_under(
    sv: &Survey,
    climate: &WorldClimate,
    sea: bool,
) -> Option<crate::climate_map::ClimateMap> {
    let now = sv.climate_map.as_ref()?;
    let mut heights = sv.atlas.heights(1);
    let octaves = sv.atlas.octaves_at(1);
    Some(crate::climate_map::climate_map_over(
        &sv.settings,
        climate,
        &crate::plates::Grid::new(now.n),
        sv.envelope.reference_radius_m.max(1.0),
        sea && now.code.contains(&0),
        |d| (heights.at(d), sv.atlas.sea_stands_m(d, octaves)),
    ))
}

/// The Orbit detail level of `body` (S16): the one atlas every screen reads.
pub fn orbit_world(
    s: &SurfaceSettings,
    body: &Body,
    seed: &Seed,
    epoch_gyr: f64,
    opts: &SurveyOptions,
) -> Result<Survey, String> {
    ground(s, Level::Orbit, body, seed, epoch_gyr, opts)
}

/// The feature register of a world's ground (S7): its named landscape, read
/// off the atlas with the GM's names and renames; None for a giant (no
/// ground to name). A reading, never a second chain.
pub fn register_of(
    sv: &Survey,
    names: &[AuthoredName],
    renames: &[Rename],
) -> Option<Result<Register, String>> {
    if sv.envelope.kind == "cloud-deck" {
        return None;
    }
    let reg = register(
        &sv.settings.features,
        &sv.envelope,
        &sv.seed,
        &sv.atlas,
        names,
        renames.to_vec(),
    );
    // L7: on a real world the features the measured map holds take their IAU names; only generated features
    // smaller than the map resolves keep invented ones. The kernel loads the names before it asks.
    let reg = match (reg, sv.atlas.measured()) {
        (Ok(mut reg), Some(mw)) => match crate::measured::names(&mw.world) {
            Ok(real) => {
                reg.adopt_real_names(&sv.envelope.address, &real, |f| {
                    sv.atlas.fills_near(f.extent_km, f.lat_deg, f.lon_deg)
                });
                Ok(reg)
            }
            Err(n) => Err(n.to_string()),
        },
        (r, _) => r,
    };
    // The climate's extremes are places of the register like any feature
    // (named, renamed and pointed at the same way); a real world keeps them,
    // as its climate is the generated one.
    let reg = reg.map(|mut reg| {
        if let Some(cm) = &sv.climate_map {
            reg.add_climate_extremes(&sv.envelope.address, cm);
        }
        reg
    });
    Some(reg)
}

fn chain(
    s: &SurfaceSettings,
    body: &Body,
    seed: &Seed,
    epoch_gyr: f64,
    opts: &SurveyOptions,
    level: Level,
    measured: Option<std::sync::Arc<crate::measured::Measured>>,
) -> Result<Survey, String> {
    let e = envelope(s, body);
    let rotation = day_hours(&e, body, opts.rotation_hours);
    let oceans = body.oceans > 0.0;
    let air = Air::of(s, &e, body, opts.gases.as_ref());
    let aerostat = aerostat_band(&s.cover, &e, &air, opts.wind_m_s);
    let regime_in = |f, c| RegimeInputs {
        body: Some(body),
        rotation_hours: rotation,
        mass_earth: body.mass_earth,
        impacts: f,
        craters: c,
    };
    if e.kind == "cloud-deck" {
        let rs = regime_surface(s, &e, seed, &regime_in(None, None), epoch_gyr);
        let atlas = Atlas::new(s, &e, seed, epoch_gyr, vec![]).with_regime(rs);
        return Ok(Survey {
            tubes: vec![],
            seed: *seed,
            envelope: e,
            atlas,
            level,
            aerostat,
            climate: None,
            climate_map: None,
            stages: vec!["envelope".into(), "cloud-deck".into()],
            weathering: None,
            ice_ground: None,
            settings: s.clone(),
        });
    }
    // The plate run, kept on its own (stage `surface.plates`): the weather's
    // land and coasts read the same run without the rest of the chain.
    let h = crate::kept::plates(&s.plates, &e, seed, epoch_gyr);
    let water = WaterHistory::steady(body.oceans, body.pressure_bar, epoch_gyr);
    // The one climate (W7a): wear's rain and cover's temperature read it.
    // W7c part 2a: land and coasts by latitude from the Orbit-level height
    // map, so each band's land and sea are the map's own at every level.
    let orbit = crate::detail::orbit_settings(s).plates;
    let orbit_run = || {
        if orbit == s.plates {
            h.clone()
        } else {
            crate::kept::plates(&orbit, &e, seed, epoch_gyr)
        }
    };
    let x = crate::climate::land_extra(
        s,
        &e,
        seed,
        water.oceans,
        epoch_gyr * crate::GYR_S,
        &opts.extra(opts.rotation_hours),
        &orbit_run,
        measured.as_deref(),
    );
    let h: &crate::plates::PlateHistory = &h;
    let now = epoch_gyr * 1000.0;
    let climate = wet_climate(
        s, body, &e, &water,
        // The climate locks the spin itself from the year (as the weather does).
        &x, now,
    );
    let mut climate = climate;
    if let Some(track) = &opts.orbit_track {
        climate.ice_ages = Some(crate::climate::ice_ages(
            s,
            body,
            &climate,
            track,
            &opts.moons,
            now,
        ));
    }
    let w = wear_world(s, &e, seed, h, &water, &climate, body.magma_end_myr);
    let atlas = Atlas::from_worn(s, &e, seed, h, &w, vec![]).with_measured(measured);
    let hist = ImpactHistory {
        ground_age_s: opts.ground_age_s,
        ..ImpactHistory::lunar()
    };
    let flood = |d: [f64; 3], km: f64| atlas.flood_ground(d, km);
    let ii = ImpactInputs {
        history: &hist,
        water: &water,
        pressure_bar: body.pressure_bar,
        ice_km: crate::ice_ground::ice_depth_km(body, &e),
        plates: Some(h),
        ground: Some(crate::impacts::FloodGround(&flood)),
    };
    let (feat, field) = impacts(s, &e, seed, &ii, epoch_gyr)?;
    let tubes = {
        let rain = |v: [f64; 3]| climate.precip_m_yr(sphere::latitude(v));
        let wet = if body.oceans > 0.0 {
            (water.wet_from_gyr * 1000.0, water.wet_until_gyr * 1000.0)
        } else {
            (0.0, 0.0)
        };
        let d = sse_core::draw::Draws::new(
            *seed,
            e.address.clone(),
            sse_core::draw::Stream::new("surface.tubes.v1").expect("valid"),
        );
        crate::tubes::lava_tubes(
            &s.tubes,
            &e,
            &d,
            &crate::tubes::TubeInputs {
                features: &feat,
                craters: &field,
                rain_m_yr: &rain,
                wet_myr: wet,
                plumes: plume_volcanoes(h, &w, e.reference_radius_m),
                shield_slope_deg: sphere::slope_deg(
                    1.0 / s.impacts.volcanism.shield_aspect.max(1e-3),
                ),
            },
        )
    };
    // Every feature is kept at every level (track GA): the Orbit level used
    // to drop those under two coarse cells from the drawn atlas while the
    // survey's register still named them (Mars: 1,116 named, 194 drawn).
    let rs = regime_surface(
        s,
        &e,
        seed,
        &regime_in(Some(&feat), Some(&field)),
        epoch_gyr,
    );
    let ice = crate::ice_ground::ice_ground(s, body, &e, opts.star_distance_au);
    let atlas = atlas
        .with_impacts(feat, field)
        .with_regime(rs)
        .with_ice_ground(
            ice.as_ref(),
            body.pressure_bar < crate::weathering::AIR_STOPS_BAR,
        )
        .with_plains_iron(crate::ice_ground::plains_iron_share(
            &s.ground,
            crate::stains::rust_iron(body.core_mass_fraction).0,
        ));
    let inp = CoverInputs {
        air,
        water: oceans || body.water_fraction > 0.0,
        ice_km: crate::ice_ground::ice_depth_km(body, &e),
        climate: &climate,
        life: opts.life,
        plates: Some(h),
        reshape: opts.reshape.clone(),
        settle: opts.settle.clone(),
    };
    let ly = layers(s, &e, seed, &atlas, &inp);
    let weathering = crate::weathering::weathering(body, &e, opts.star_distance_au);
    // L5: the active vents, from the heat erupted at the date.
    let vents = crate::vents::vents(
        &s.vents,
        &e.address,
        seed,
        &crate::vents::inputs(body, &e, &climate.climate.conditions, epoch_gyr),
        &opts.kept_vents,
    );
    let atlas = atlas
        .with_layers(ly)
        .with_vents(&s.vents, vents)
        .with_weathering(weathering.clone())
        .with_fresh_ice(opts.fresh_ice_kg_m2_s)
        .with_top_layer(
            &s.top_layer,
            opts.belt_w_m2,
            opts.plasma.map(|p| crate::top_layer::Plasma {
                locked: e.locked,
                ..p
            }),
        )
        .with_ice_hops(s, body, &e, opts, seed)
        .with_landforms(s, e.gravity_m_s2)
        .with_frozen_air(s, &climate.climate.conditions);
    // L7: on a real world the zones and extremes read the measured land and heights, not the generated plate run.
    let climate_map = match atlas.measured() {
        Some(mw) => crate::climate_map::climate_map_over(
            s,
            &climate,
            &crate::plates::Grid::new(w.climate_map.n),
            e.reference_radius_m.max(1.0),
            w.climate_map.code.contains(&0),
            |d| (mw.height(d, 1), mw.water_m(d, 1)),
        ),
        None => w.climate_map.clone(),
    };
    let stages = ["envelope", "plates", "wear", "impacts", "regime", "cover"];
    Ok(Survey {
        tubes,
        seed: *seed,
        envelope: e,
        atlas,
        level,
        aerostat,
        climate: Some(climate),
        climate_map: Some(climate_map),
        stages: stages.iter().map(|x| x.to_string()).collect(),
        weathering,
        ice_ground: ice,
        settings: s.clone(),
    })
}

/// Hot-spot volcanoes standing on a plate world's land: the cells a plume
/// erupted through in the last 10 Myr that are above the sea now, grouped
/// by plume (S2). Older plume tracks have drifted off and sunk as
/// seamounts, whose lava erupted under water (pillows, not tubes).
// plumbing: gathers the cells one plume erupted through into a disc.
fn plume_volcanoes(
    h: &crate::plates::PlateHistory,
    w: &crate::wear::Wear,
    radius_m: f64,
) -> Vec<(String, [f64; 3], f64, f64)> {
    let g = crate::plates::grid_for(h);
    let r_km = radius_m / 1000.0;
    let cell_km2 = 4.0 * m::PI * r_km * r_km / h.cells.len().max(1) as f64;
    let mut by: std::collections::BTreeMap<u16, (usize, [f64; 3], f64)> = Default::default();
    for (c, cell) in h.cells.iter().enumerate() {
        let Some(&(t, plume)) = cell.volcanic.last() else {
            continue;
        };
        if h.epoch_myr - t > 10.0 || w.heights.get(c).is_none_or(|x| *x < 0.0) {
            continue;
        }
        let e = by.entry(plume).or_insert((0, [0.0; 3], 0.0));
        e.0 += 1;
        for k in 0..3 {
            e.1[k] += g.dirs[c][k];
        }
        e.2 += t;
    }
    by.into_iter()
        .map(|(p, (n, d, t))| {
            let l = m::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).max(1e-12);
            (
                format!("plume:{p}"),
                [d[0] / l, d[1] / l, d[2] / l],
                m::sqrt(n as f64 * cell_km2 / m::PI),
                t / n as f64,
            )
        })
        .collect()
}
