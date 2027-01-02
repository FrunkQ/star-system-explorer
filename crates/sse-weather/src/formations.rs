//! W2: formations on worlds with a surface (weather design section 2, step
//! 2), drawn storm systems with tracks, and the weather report (section 5).
//!
//! Systems are keyed draws from climate statistics: the same storm, with the
//! same id and track, on every device and whichever date it is asked from.
//! Storms are drawn per day of birth, so a storm alive on day d was born on
//! one of the days before it and is found by looking back one lifetime.

use crate::circulation::{self, bump};
use crate::conditions::Conditions;
use crate::contract::*;
use crate::rules::Prepared;
use crate::settings::Reference;
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sphere;

const KM: f64 = 1000.0;

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Cyclones {
    /// Brunt-Väisälä frequency of the troposphere, s⁻¹.
    pub n_s: f64,
    /// Most unstable wavelength in deformation radii (Eady 1949).
    pub eady_wavelengths: f64,
    pub life_days: f64,
    pub peak_wind_m_s: f64,
    /// Winter strengthening of storms (fraction at the solstice).
    pub winter_boost: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Tropical {
    /// Least sea surface temperature for genesis, K.
    pub min_sst_k: f64,
    /// Never closer to the equator than this, degrees.
    pub min_lat_deg: f64,
    /// Storms a year on a world with Earth's warm ocean area.
    pub per_year_earth: f64,
    /// Earth's ocean area warmer than `min_sst_k` at peak season, as a fraction of the sphere.
    pub earth_warm_fraction: f64,
    pub life_days: f64,
    pub peak_wind_m_s: f64,
    pub size_km: f64,
    pub source: String,
}

/// The colour of lofted dust, linear sRGB (the dust storms' own, now shared with the everyday dust).
const DUST_COLOUR: [f64; 3] = [0.75, 0.5, 0.3];

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Dust {
    /// Chance per year of a planet-encircling storm on a dry thin-air world.
    pub global_per_year: f64,
    /// Year phase (0 = northern spring) of the dust season peak.
    pub season_phase: f64,
    pub regional_per_year: f64,
    pub optical_depth: f64,
    /// Typical radius of lofted dust, µm (K-c).
    #[serde(default)]
    pub particle_radius_um: f64,
    /// GU1: the dust always in the air of a dry thin-air world between storms (vertical optical depth at 550 nm;
    /// the 1 to 2 um grains scatter alike from 550 to 880 nm). 0 or absent: none.
    #[serde(default)]
    pub background_optical_depth: f64,
    pub source: String,
}

/// The everyday haze of a world whose surface liquid rains out of its air: the fine grains always held between
/// rains, over its land and over its sea (vertical optical depth at 550 nm). Sea spray in wind comes on top
/// (aerosols.rs `imprint`). The dry thin-air world's counterpart is `Dust::background_optical_depth`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct EverydayHaze {
    pub land_optical_depth: f64,
    pub sea_optical_depth: f64,
    /// Typical radius of the grains, µm: fine grains much smaller than the wavelength, so one grey lobe.
    pub particle_radius_um: f64,
    /// Linear sRGB; the drawing reads each channel's single-scattering albedo back from it.
    pub colour: [f64; 3],
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Orography {
    /// Extra rain per m/s of forced uplift, as a multiple of the local mean.
    pub rain_per_m_s: f64,
    pub sample_km: f64,
    pub cap_cloud_m: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Lightning {
    /// Thunderstorm cells per 10⁴ km² where convection is deep.
    pub storms_per_1e4_km2: f64,
    /// Price and Rind: flashes a minute = a H^b, H cloud top km.
    pub land: [f64; 2],
    pub ocean: [f64; 2],
    pub source: String,
}

/// W7c: eastern-boundary upwelling, the cold water under the marine decks.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Currents {
    /// How far offshore the cold water reaches, km (e-folding).
    pub upwelling_km: f64,
    /// Cooling of the sea surface at the coast under full sinking air, K.
    pub upwelling_cooling_k: f64,
    /// Western boundary current: its warm water's reach offshore, km, its
    /// warming at the coast, K, and the gyre's half-width about the Hadley
    /// edge, degrees of latitude.
    pub boundary_km: f64,
    pub boundary_warming_k: f64,
    pub gyre_half_width_deg: f64,
    pub source: String,
}

// code block: sse.weather.sky
/// Nearness to a coast at a sea place, 0 to 1: exp(−d / L), L the
/// `upwelling_km`, d the distance to the nearest land lying spin-east
/// (`spin` +1) or spin-west (−1) of it along the parallel, within 4 L.
fn upwelling(cu: &Currents, c: &Conditions, t: &dyn Terrain, lat: f64, lon: f64, spin: f64) -> f64 {
    let l = cu.upwelling_km * KM;
    if l <= 0.0 {
        return 0.0;
    }
    let per_deg = c.radius_m * m::cos(rad(lat)).max(0.05) * m::PI / 180.0;
    let steps = 16;
    for k in 1..=steps {
        let d = 4.0 * l * k as f64 / steps as f64;
        let (_, wet) = t.ground(dir(lat, lon + spin.signum() * d / per_deg));
        if !wet {
            return m::exp(-d / l);
        }
    }
    0.0
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FormationSettings {
    pub cyclones: Cyclones,
    pub tropical: Tropical,
    pub dust: Dust,
    /// The everyday haze of a world with a surface liquid (the wet world's side of the GU1 dust row).
    pub everyday_haze: EverydayHaze,
    pub orography: Orography,
    pub lightning: Lightning,
    pub marine_layer: f64,
    /// W7c: cold upwelling off eastern-boundary coasts.
    pub currents: Currents,
    /// W-synoptic: the day's cloud pattern out of the average cover.
    pub synoptic: crate::synoptic::Synoptic,
    pub clear_visibility_km: f64,
    pub references: Vec<Reference>,
}

impl FormationSettings {
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("weather_formations"))
            .ok_or("no pack provides weather formations")?;
        let s: FormationSettings = serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("weather formations: {e}"))?;
        if s.references
            .iter()
            .any(|r| r.doi.is_none() && r.url.is_none())
        {
            return Err("every weather reference needs a DOI or a URL".into());
        }
        Ok(s)
    }
}

/// The ground under the weather, when the surface atlas is known.
pub trait Terrain {
    /// Height above sea level (m) and whether it is under liquid.
    fn ground(&self, d: [f64; 3]) -> (f64, bool);
}

impl Terrain for sse_surface::atlas::Atlas {
    fn ground(&self, d: [f64; 3]) -> (f64, bool) {
        let (h, p) = self.height(d, 0);
        (h, p.liquid)
    }
}

impl Terrain for sse_surface::kept::BroadMap {
    fn ground(&self, d: [f64; 3]) -> (f64, bool) {
        sse_surface::kept::BroadMap::ground(self, d)
    }
}

fn rad(x: f64) -> f64 {
    x * m::PI / 180.0
}

pub fn dir(lat: f64, lon: f64) -> [f64; 3] {
    sphere::from_lat_lon_rad(rad(lat), rad(lon))
}

/// Great-circle distance, km.
pub fn distance_km(c: &Conditions, a: (f64, f64), b: (f64, f64)) -> f64 {
    sphere::angle(dir(a.0, a.1), dir(b.0, b.1)) * c.radius_m / KM
}

pub(crate) fn wrap(lon: f64) -> f64 {
    let x = m::fmod(lon + 180.0, 360.0);
    if x < 0.0 {
        x + 180.0
    } else {
        x - 180.0
    }
}

/// Near-surface temperature at a latitude and season, K: the one climate's
/// season (W7a). A star-locked world's heat follows the star, not latitude,
/// so it reads the mean and the cell adds the day-night offset.
pub fn t_at(p: &Prepared, c: &Conditions, lat: f64, phase: f64) -> f64 {
    if c.star_locked {
        return c.t_surface_k;
    }
    let sea = p.core.season_at(phase);
    p.core.lerp(&sea.t_k, lat)
}

/// IF3: whether any wind could lift dust: somewhere, the wind that starts
/// sand moving (`sse_climate::saltation`) is slower than sound. In air as
/// thin as Triton's it would have to be three times faster, so its air is
/// clear between its plumes. True where the laws cannot say.
// plumbing: asks the sand laws and the speed of sound at each of the climate's latitudes.
pub(crate) fn dust_rises(s: &crate::WeatherSettings, c: &Conditions, p: &Prepared) -> bool {
    use sse_climate::{air_heat::air_cp, saltation as salt};
    *p.dust_rises.get_or_init(|| {
        let (ss, cl) = (&s.climate.saltation, &p.core);
        cl.lat_deg.iter().any(|&la| {
            let t = cl.t_at(la);
            let lifts = salt::at(ss, cl, la, salt::grain_for(ss, t)).fluid_wind_m_s;
            let cp = air_cp(&s.climate, c, t);
            sse_physics::run("sse.launch.sound_speed", &[t, c.mean_molar_kg, cp])
                .map_or(true, |v| lifts < v[0])
        })
    })
}

/// Weather draws are keyed by the world's address (which carries its
/// universe), a stream per kind of system, and a counter per day of birth.
fn seed() -> Seed {
    Seed::from_text("sse4-weather-rules")
}

/// Counter for day `k` in lane `lane`: unit draws use `base .. base + 64`.
pub(crate) fn slot(lane: u64, k: i64) -> u64 {
    let day = (k + (1i64 << 35)).max(0) as u64 & ((1u64 << 36) - 1);
    ((lane << 36) | day) << 6
}

/// A normal draw from its own range of counters, apart from the unit draws.
fn nrm(d: &Draws, i: u64) -> f64 {
    d.normal((1u64 << 61) | (i & ((1u64 << 60) - 1)))
}

pub(crate) fn draws(c: &Conditions, stream: &str) -> Draws {
    Draws::new(
        seed(),
        c.address.clone(),
        Stream::new(stream).expect("stream"),
    )
}

// plumbing: a position moved along the sphere at a given wind.
/// Track points every 6 hours over a life, moving at (east, north) m/s.
fn track(
    c: &Conditions,
    born: f64,
    ends: f64,
    lat0: f64,
    lon0: f64,
    v: impl Fn(f64, f64) -> (f64, f64),
) -> Vec<[f64; 3]> {
    let mut out = vec![];
    let (mut lat, mut lon, mut t) = (lat0, lon0, born);
    let dt = 0.25;
    while t <= ends + 1e-9 {
        out.push([t, lat, lon]);
        let (ue, vn) = v(lat, t - born);
        let s = dt * sse_core::sheet::DAY;
        lat = (lat + vn * s / c.radius_m * 180.0 / m::PI).clamp(-89.0, 89.0);
        let cl = m::cos(rad(lat)).max(0.05);
        lon = wrap(lon + ue * s / (c.radius_m * cl) * 180.0 / m::PI);
        t += dt;
    }
    out
}

/// Where a system is on a date: between the two track points either side of it, so a storm moves smoothly rather
/// than jumping every six hours (RC2); before its track starts, where it was recorded; past its end, its last point.
pub fn position_at(sys: &WeatherSystem, day: f64) -> (f64, f64) {
    let t = &sys.track;
    let Some(first) = t.first() else {
        return (sys.lat_deg, sys.lon_deg);
    };
    if day < first[0] - 1e-9 {
        return (sys.lat_deg, sys.lon_deg);
    }
    // The first point after the day (the track is in time order).
    let i = t.partition_point(|q| q[0] <= day);
    if i == 0 {
        return (first[1], first[2]);
    }
    if i >= t.len() {
        let last = t[t.len() - 1];
        return (last[1], last[2]);
    }
    let (a, b) = (t[i - 1], t[i]);
    let f = ((day - a[0]) / (b[0] - a[0]).max(1e-12)).clamp(0.0, 1.0);
    (a[1] + (b[1] - a[1]) * f, wrap(a[2] + wrap(b[2] - a[2]) * f))
}

/// Where a system's core lies, as a share of its size: the radius of its peak wind, and of its imprint below.
pub(crate) const CORE: f64 = 0.45;

/// The vortex a system spins, if it turns cloud (RC2, `folds.rs`): the systems whose strength is a peak wind (the
/// contract's "peak wind m/s for storms"), cyclonic, so anticlockwise in the north on a forward spin and the other way
/// in the south or on a backward spin, with their peak wind at their core's radius. A polar vortex is the zonal
/// wind's own turning about the pole, which the rows already carry; dust storms, the locked world's standing storm
/// and gyres carry no stated wind.
pub fn turner(sys: &WeatherSystem, spin_sign: f64) -> Option<crate::folds::SystemTurner<'_>> {
    match sys.kind.as_str() {
        "cyclone" | "tropical-cyclone" if sys.strength > 0.0 && sys.size_km > 0.0 => {
            let h = if sys.lat_deg >= 0.0 { 1.0 } else { -1.0 };
            Some(crate::folds::SystemTurner {
                sys,
                r_m: CORE * sys.size_km * KM,
                v_m_s: h * spin_sign * sys.strength,
            })
        }
        _ => None,
    }
}

/// Every system that turns cloud, latest born first (ties by id): the order the folds undo them in.
pub fn turners(systems: &[WeatherSystem], spin_sign: f64) -> Vec<crate::folds::SystemTurner<'_>> {
    let mut v: Vec<_> = systems
        .iter()
        .filter_map(|s| turner(s, spin_sign))
        .collect();
    v.order_by(|a, b| {
        b.sys
            .born
            .total_cmp(&a.sys.born)
            .then(a.sys.id.cmp(&b.sys.id))
    });
    v
}

fn steering(_s: &crate::WeatherSettings, p: &Prepared, lat: f64) -> f64 {
    circulation::steering_wind(&p.circ, lat)
}

/// The drawn and permanent systems alive on a date.
pub fn systems(
    fs: &FormationSettings,
    s: &crate::WeatherSettings,
    c: &Conditions,
    p: &Prepared,
    date: Date,
) -> Vec<WeatherSystem> {
    let mut out = vec![];
    let day = date.day;
    let regime = p.circ.regime.as_str();
    if regime == "airless" || p.no_ground {
        return out;
    }
    let omega = c.spin_rate();
    // Mid-latitude cyclones along every storm track.
    if p.cond.is_some() && !p.circ.storm_tracks_deg.is_empty() && regime != "thin-air" {
        let cy = &fs.cyclones;
        let d = draws(c, "weather.cyclones.v1");
        let life_max = cy.life_days * 1.4;
        for (ti, st) in p.circ.storm_tracks_deg.iter().enumerate() {
            let lambda = crate::synoptic::eady_wave_m(fs, s, c, omega, *st);
            let per_day = sse_physics::run(
                "sse.weather.cyclone_rate",
                &[c.radius_m, rad(*st), lambda, cy.life_days],
            )
            .map_or(1.0 / cy.life_days, |v| v[1]);
            for hemi in [1.0f64, -1.0] {
                let first = m::floor(day - life_max) as i64;
                for k in first..=(m::floor(day) as i64) {
                    let i = slot(2 * ti as u64 + (hemi > 0.0) as u64, k);
                    let nb =
                        m::floor(per_day) as u64 + (d.unit(i) < per_day - m::floor(per_day)) as u64;
                    for j in 0..nb.min(8) {
                        let ij = i + 2 + j * 6;
                        let born = k as f64 + d.unit(ij);
                        let life = cy.life_days * (0.6 + 0.8 * d.unit(ij + 1));
                        let ends = born + life;
                        if !(born <= day && day < ends) {
                            continue;
                        }
                        let lat0 = hemi * (st + 4.0 * nrm(&d, ij + 2)).clamp(15.0, 85.0);
                        let lon0 = d.uniform(ij + 3, -180.0, 180.0);
                        let winter = -hemi
                            * circulation::declination_deg(
                                c,
                                crate::rules::year_phase(c, Date { day: born }),
                            )
                            / c.obliquity_deg.max(1.0);
                        let strength = cy.peak_wind_m_s
                            * (1.0 + cy.winter_boost * winter.clamp(-1.0, 1.0))
                            * (0.7 + 0.6 * d.unit(ij + 4));
                        // East with the westerlies, at least 3 m/s, and west on a backward spin, whose
                        // westerlies blow the other way (RC2: a storm always travelled east before).
                        let ss = p.circ.spin_sign;
                        let u = steering(s, p, lat0);
                        let u = if u * ss < 3.0 { 3.0 * ss } else { u };
                        let tr = track(c, born, ends, lat0, lon0, |_, _| (u, hemi * 1.5));
                        let (la, lo) = (tr[0][1], tr[0][2]);
                        out.push(WeatherSystem {
                            id: format!("cyclone-{}{}-{}-{}", if hemi > 0.0 { "n" } else { "s" }, ti, k, j),
                            kind: "cyclone".into(),
                            lat_deg: la,
                            lon_deg: lo,
                            track: tr,
                            size_km: lambda / 2.0 / KM,
                            strength,
                            born,
                            formed: None,
                            ends,
                            aspect: 0.0,
                            count: 0,
                            why: format!(
                                "A storm-track cyclone near {st:.0}°: baroclinic waves about {:.0} km long (Eady 1949) travel east with the westerlies and live days.",
                                lambda / KM
                            ),
                            evidence: "drawn".into(),
                        });
                    }
                }
            }
        }
    }
    // Tropical cyclones: warm ocean, off the equator, a spin neither slow nor locked.
    let tc = &fs.tropical;
    let warm_ocean = c.liquid.as_deref() == Some("water") && c.ocean_fraction > 0.0;
    if warm_ocean && matches!(regime, "earth-like" | "fast-rotator") {
        let d = draws(c, "weather.tropical.v1");
        let lo_lat = tc.min_lat_deg;
        let hi_lat = p.circ.hadley_edge_deg.max(lo_lat + 1.0);
        let first = m::floor(day - tc.life_days * 1.5) as i64;
        for k in first..=(m::floor(day) as i64) {
            for hemi in [1.0f64, -1.0] {
                let ph = crate::rules::year_phase(c, Date { day: k as f64 });
                // Warm area this season in this hemisphere (fraction of sphere).
                let mut warm = 0.0;
                for q in 0..18 {
                    let la = lo_lat + (hi_lat - lo_lat) * (q as f64 + 0.5) / 18.0;
                    if t_at(p, c, hemi * la, ph) >= tc.min_sst_k {
                        warm += m::cos(rad(la)) * rad((hi_lat - lo_lat) / 18.0) / 2.0;
                    }
                }
                warm *= c.ocean_fraction;
                let rate = sse_physics::run(
                    "sse.weather.tropical_storm_rate",
                    &[tc.per_year_earth, warm, tc.earth_warm_fraction],
                )
                .map_or(0.0, |v| v[0]);
                let i = slot((hemi > 0.0) as u64, k);
                if rate <= 0.0 || d.unit(i) >= rate.min(1.0) {
                    continue;
                }
                let born = k as f64 + d.unit(i + 1);
                let ends = born + tc.life_days * (0.6 + 0.8 * d.unit(i + 2));
                if !(born <= day && day < ends) {
                    continue;
                }
                // Born where the sea is warm enough.
                let mut lat0 = hemi * (lo_lat + (hi_lat - lo_lat) * 0.5 * d.unit(i + 3));
                if t_at(p, c, lat0, ph) < tc.min_sst_k {
                    lat0 = hemi * (lo_lat + 2.0);
                }
                let lon0 = d.uniform(i + 4, -180.0, 180.0);
                let edge = p.circ.hadley_edge_deg * 0.7;
                let ss = p.circ.spin_sign;
                let tr = track(c, born, ends, lat0, lon0, |la, _| {
                    // West in the trades, then recurving east past the subtropics (the other way round on a
                    // backward spin, whose trades blow from the west).
                    if la.abs() < edge {
                        (-5.0 * ss, hemi * 1.5)
                    } else {
                        (6.0 * ss, hemi * 3.0)
                    }
                });
                out.push(WeatherSystem {
                    id: format!("tropical-{}-{}", if hemi > 0.0 { "n" } else { "s" }, k),
                    kind: "tropical-cyclone".into(),
                    lat_deg: tr[0][1],
                    lon_deg: tr[0][2],
                    track: tr,
                    size_km: tc.size_km,
                    strength: tc.peak_wind_m_s * (0.6 + 0.6 * d.unit(i + 5)),
                    born,
                    formed: None,
                    ends,
                    aspect: 0.0,
                    count: 0,
                    why: format!(
                        "A tropical cyclone: sea above {:.0} °C, at least {:.0}° from the equator where spin can organise it (Emanuel 2003).",
                        tc.min_sst_k - sse_core::sheet::T0C,
                        tc.min_lat_deg
                    ),
                    evidence: "drawn".into(),
                });
            }
        }
    }
    // Dust on dry thin-air worlds.
    if regime == "thin-air" && c.liquid.is_none() && c.solid_surface && dust_rises(s, c, p) {
        let du = &fs.dust;
        let d = draws(c, "weather.dust.v1");
        let year = m::floor(crate::rules::years(c, day)) as i64;
        for y in [year - 1, year] {
            let i = slot(0, y);
            if d.unit(i) < du.global_per_year {
                let born =
                    crate::rules::day_of(c, y as f64 + du.season_phase + 0.05 * nrm(&d, i + 1));
                let ends = born + 0.15 * c.year_days * (0.7 + 0.6 * d.unit(i + 2));
                if born <= day && day < ends {
                    out.push(WeatherSystem {
                        id: format!("dust-global-{y}"),
                        kind: "dust-storm".into(),
                        lat_deg: -20.0,
                        lon_deg: d.uniform(i + 3, -180.0, 180.0),
                        track: vec![[born, -20.0, 0.0]],
                        size_km: m::PI * c.radius_m / KM,
                        strength: du.optical_depth,
                        born,
                        formed: None,
                        ends,
                        aspect: 0.0,
                        count: 0,
                        why: "A planet-encircling dust storm in the dust season: dry loose ground, thin air and strong seasonal winds (Zurek and Martin 1993).".into(),
                        evidence: "drawn".into(),
                    });
                }
            }
            let nr = m::round(du.regional_per_year) as u64;
            for j in 0..nr.min(12) {
                let ij = i + 8 + j * 4;
                let born = crate::rules::day_of(c, y as f64 + d.unit(ij));
                let ends = born + 3.0 + 20.0 * d.unit(ij + 1);
                if born <= day && day < ends {
                    let lat0 = d.uniform(ij + 2, -60.0, 60.0);
                    let lon0 = d.uniform(ij + 3, -180.0, 180.0);
                    out.push(WeatherSystem {
                        id: format!("dust-{y}-{j}"),
                        kind: "dust-storm".into(),
                        lat_deg: lat0,
                        lon_deg: lon0,
                        track: track(c, born, ends, lat0, lon0, |_, _| (5.0, 0.0)),
                        size_km: 800.0,
                        strength: du.optical_depth * 0.5,
                        born,
                        formed: None,
                        ends,
                        aspect: 0.0,
                        count: 0,
                        why: "A regional dust storm: wind over dry, loose ground.".into(),
                        evidence: "drawn".into(),
                    });
                }
            }
        }
    }
    // Star-locked: a permanent storm under the star and twin night-side gyres.
    if regime == "tidally-locked" && p.cond.is_some() {
        out.push(WeatherSystem {
            id: "substellar-storm".into(),
            kind: "substellar-storm".into(),
            lat_deg: 0.0,
            lon_deg: 0.0,
            track: vec![],
            size_km: 0.35 * m::PI * c.radius_m / KM,
            strength: 1.0,
            born: f64::MIN,
            formed: None,
            ends: f64::MAX,
            aspect: 0.0,
            count: 0,
            why: "Under the star the air always rises: a permanent storm and a thick cloud shield that reflects much of the light (Yang, Cowan and Abbot 2013).".into(),
            evidence: "rule".into(),
        });
        for (h, n) in [(1.0, "n"), (-1.0, "s")] {
            out.push(WeatherSystem {
                id: format!("gyre-{n}"),
                kind: "gyre".into(),
                lat_deg: 35.0 * h,
                lon_deg: 180.0,
                track: vec![],
                size_km: 0.2 * m::PI * c.radius_m / KM,
                strength: 0.5,
                born: f64::MIN,
                formed: None,
                ends: f64::MAX,
                aspect: 0.0,
                count: 0,
                why: "Twin standing gyres off the equator, set up by the day-night heating contrast on a locked world (Showman and Polvani 2011).".into(),
                evidence: "rule".into(),
            });
        }
    }
    // A winter polar vortex where there are seasons.
    if matches!(regime, "earth-like" | "fast-rotator" | "thin-air") && c.obliquity_deg > 5.0 {
        let decl = circulation::declination_deg(c, p.phase);
        if decl.abs() > 0.3 * c.obliquity_deg {
            let h = -decl.signum();
            let year = m::floor(crate::rules::years(c, day));
            out.push(WeatherSystem {
                id: format!("polar-vortex-{}-{}", if h > 0.0 { "n" } else { "s" }, year as i64),
                kind: "polar-vortex".into(),
                lat_deg: 90.0 * h,
                lon_deg: 0.0,
                track: vec![],
                size_km: 2500.0 * c.radius_m / sse_core::sheet::R_EARTH_MEAN,
                strength: 1.0,
                born: crate::rules::day_of(c, year),
                formed: None,
                ends: crate::rules::day_of(c, year + 1.0),
                aspect: 0.0,
                count: 0,
                why: "The winter pole in polar night: a cold vortex with frost, snow and polar-night cloud.".into(),
                evidence: "rule".into(),
            });
        }
    }
    out
}

// code block: sse.weather.sky
/// Adds the formations and systems at one place to a zonal cell.
#[allow(clippy::too_many_arguments)]
pub fn imprint(
    fs: &FormationSettings,
    s: &crate::WeatherSettings,
    c: &Conditions,
    p: &Prepared,
    date: Date,
    systems: &[WeatherSystem],
    terrain: Option<&dyn Terrain>,
    cell: &mut Cell,
) {
    let (lat, lon) = (cell.lat_deg, cell.lon_deg);
    let regime = p.circ.regime.as_str();
    // GU1: the everyday dust of a dry thin-air world, lifted by dust devils and gusts and held up between storms,
    // the same where the dust storms can rise. A cited typical depth (the pack's row, docs/fudges.md) until lifting
    // against settling is worked out from the near-ground wind.
    if regime == "thin-air"
        && c.liquid.is_none()
        && c.solid_surface
        && fs.dust.background_optical_depth > 0.0
        && dust_rises(s, c, p)
    {
        cell.aerosols.push(Aerosol {
            kind: "dust".into(),
            optical_depth: fs.dust.background_optical_depth,
            colour: DUST_COLOUR,
            particle_radius_um: fs.dust.particle_radius_um,
            at_nm: 0.0,
            absorption: 1.0,
            at_bar: None,
            width_ln_p: 0.0,
        });
    }
    // The same row's wet side: a world whose surface liquid rains out of its air keeps a thin haze of fine grains
    // between rains, thicker over its land than over its sea, so its clear sky is never bare gas. A cited typical
    // depth (the pack's row, docs/fudges.md) until sources and rain-out are worked out from the world's own wind,
    // ground and rain.
    let eh = &fs.everyday_haze;
    if c.liquid.is_some() && c.solid_surface {
        let sea = match terrain {
            Some(t) => t.ground(dir(lat, lon)).1 as u8 as f64,
            None => c.ocean_fraction.clamp(0.0, 1.0),
        };
        let tau = eh.land_optical_depth * (1.0 - sea) + eh.sea_optical_depth * sea;
        if tau > 0.0 {
            cell.aerosols.push(Aerosol {
                kind: "haze".into(),
                optical_depth: tau,
                colour: eh.colour,
                particle_radius_um: eh.particle_radius_um,
                at_nm: 0.0,
                absorption: 1.0,
                at_bar: None,
                width_ln_p: 0.0,
            });
        }
    }
    let Some(cond) = p.cond.as_ref() else {
        return;
    };
    let substance = cond.substance.clone();
    let mean_rain = p.climate.precip_mean_m_yr * 1000.0 / 365.25;
    let here = dir(lat, lon);
    let (height, wet_ground) = match terrain {
        Some(t) => t.ground(here),
        None => (0.0, c.ocean_fraction >= 0.5),
    };
    let ocean_w = if terrain.is_some() {
        wet_ground as u8 as f64
    } else {
        c.ocean_fraction
    };
    // Locked worlds: cloud shield by day, clear by night.
    if regime == "tidally-locked" {
        let cosz = m::cos(rad(lat)) * m::cos(rad(lon));
        let day_side = cosz.max(0.0);
        let shield = (1.5 * day_side).min(1.0);
        cell.layers[1].cloud_cover = (0.15 + 0.85 * shield).min(1.0);
        cell.layers[1].cloud_type = if shield > 0.5 {
            "cumulonimbus"
        } else {
            "altostratus"
        }
        .into();
        cell.layers[1].condensate = substance.clone();
        cell.layers[1].optical_depth = 2.0 + 25.0 * shield;
        cell.layers[0].cloud_cover *= 0.3 + 0.7 * shield;
        cell.precip_mm_day = mean_rain * 3.0 * shield * shield;
        cell.temp_offset_k = 45.0 * (day_side - 0.32);
    }
    // Marine layer: low deck over the sea under sinking subtropical air, all
    // of the sea there (W7c kept it to the cold water off coasts, and Earth's
    // seas came out far clearer than MODIS has them; log FE3).
    // With a map the coldest water is upwelling off an
    // eastern-boundary coast (Klein and Hartmann 1993): the trades' flank
    // of the subtropical high blows along the coast toward the equator,
    // Ekman transport carries the surface water offshore and cold water
    // rises behind it. "East" is the spin's: on a backward-spinning world
    // the gyres and the upwelling coasts swap sides.
    let edge = p.circ.hadley_edge_deg;
    if regime != "tidally-locked" && p.climate.precip_mean_m_yr > 0.0 {
        let sink = bump(lat.abs() - (edge - 8.0), 7.0);
        let cold = match terrain {
            Some(t) if wet_ground && sink > 0.01 => {
                upwelling(&fs.currents, c, t, lat, lon, p.circ.spin_sign)
            }
            Some(_) => 0.0,
            None => 1.0,
        };
        if cold > 0.0 {
            cell.temp_offset_k -= fs.currents.upwelling_cooling_k * cold * sink;
        }
        // The same gyre's western boundary current (the Gulf Stream, the
        // Kuroshio) carries warm water poleward along the coast lying to
        // the spin's west, across the gyre's span.
        if let Some(t) = terrain {
            let gyre = bump(lat.abs() - edge, fs.currents.gyre_half_width_deg);
            if wet_ground && gyre > 0.01 {
                let cu = Currents {
                    upwelling_km: fs.currents.boundary_km,
                    ..fs.currents.clone()
                };
                let warm = upwelling(&cu, c, t, lat, lon, -p.circ.spin_sign);
                cell.temp_offset_k += fs.currents.boundary_warming_k * warm * gyre;
            }
        }
        let extra = fs.marine_layer * sink * ocean_w;
        if extra > 0.01 {
            let l = &mut cell.layers[0];
            l.cloud_cover = (l.cloud_cover + extra).min(1.0);
            l.cloud_type = "stratocumulus".into();
            l.condensate = substance.clone();
            l.optical_depth = l.optical_depth.max(6.0);
            if cell.precip_mm_day < 0.5 {
                cell.precip_kind = "drizzle".into();
            }
        }
    }
    // Mountains: cloud banked on the windward side, dry behind, caps on peaks.
    if let Some(t) = terrain {
        if !wet_ground {
            let u = circulation::zonal_wind(s, &p.circ, lat);
            let step = fs.orography.sample_km * KM;
            let dlon = step / (c.radius_m * m::cos(rad(lat)).max(0.05)) * 180.0 / m::PI;
            let up = if u >= 0.0 { lon - dlon } else { lon + dlon };
            let (h_up, _) = t.ground(dir(lat, up));
            let slope = (height.max(0.0) - h_up.max(0.0)) / step;
            let w = u.abs() * slope;
            if w > 0.0 {
                let f = (fs.orography.rain_per_m_s * w).min(4.0);
                cell.precip_mm_day += mean_rain * f;
                let l = &mut cell.layers[0];
                let banked = 0.5 * f.min(1.0);
                // The cloud is named for what makes most of it: a plain's slope banks next to none.
                if banked >= l.cloud_cover {
                    l.cloud_type = "nimbostratus".into();
                }
                l.cloud_cover = (l.cloud_cover + banked).min(1.0);
                l.condensate = substance.clone();
            } else if w < 0.0 {
                let dry = (1.0 + fs.orography.rain_per_m_s * (-w)).recip();
                cell.precip_mm_day *= dry;
                cell.layers[0].cloud_cover *= dry;
            }
            // A cap where the air forced up the peak reaches its condensable's saturation (PQ20): whatever the
            // world's rain, so Mars's great shields wear their water-ice caps as Earth's peaks do.
            if height > fs.orography.cap_cloud_m
                && lifted_saturates(s, c, p, lat, cell.temp_offset_k, 1.0, height)
            {
                let l = &mut cell.layers[1];
                l.cloud_cover = l.cloud_cover.max(0.6);
                l.cloud_type = "cap".into();
                l.condensate = substance.clone();
            }
        }
    }
    // Systems.
    for sys in systems {
        let (sl, so) = position_at(sys, date.day);
        let r = sys.size_km.max(1.0);
        let dkm = distance_km(c, (lat, lon), (sl, so));
        if dkm > 1.5 * r {
            continue;
        }
        let x = dkm / r;
        let core = bump(x, CORE);
        match sys.kind.as_str() {
            "cyclone" => {
                // The comma: a cloud shield east and poleward of the low.
                let bearing = m::atan2(lat - sl, wrap(lon - so) * m::cos(rad(lat)));
                let comma = 0.5 + 0.5 * m::cos(bearing - 0.6 * sl.signum());
                let k = core * (0.4 + 0.6 * comma);
                // Its cloud is drawn by its fronts (synoptic.rs); here, the thick deck where they are.
                let l = &mut cell.layers[1];
                if l.cloud_cover > 0.5 {
                    l.cloud_type = "nimbostratus".into();
                    l.condensate = substance.clone();
                    l.optical_depth = l.optical_depth.max(10.0 * k);
                }
                cell.precip_mm_day += 8.0 * k * l.cloud_cover * (mean_rain / 2.77).max(0.05);
                spin(
                    cell,
                    lat,
                    sl,
                    so,
                    lon,
                    sys.strength * core,
                    p.circ.spin_sign,
                );
            }
            "tropical-cyclone" => {
                let over_land = terrain.is_some() && !wet_ground;
                let k = core * if over_land { 0.4 } else { 1.0 };
                for l in cell.layers.iter_mut() {
                    l.cloud_cover = (l.cloud_cover + k).min(1.0);
                    l.condensate = substance.clone();
                    l.turbulence = l.turbulence.max(k);
                }
                cell.layers[1].cloud_type = "cumulonimbus".into();
                cell.layers[1].optical_depth = 40.0 * k;
                cell.precip_mm_day += 60.0 * k;
                *strikes(cell) += 20.0 * k;
                spin(cell, lat, sl, so, lon, sys.strength * k, p.circ.spin_sign);
            }
            "dust-storm" => {
                cell.aerosols.push(Aerosol {
                    kind: "dust".into(),
                    optical_depth: sys.strength * bump(x, 0.6),
                    colour: DUST_COLOUR,
                    particle_radius_um: fs.dust.particle_radius_um,
                    at_nm: 0.0,
                    absorption: 1.0,
                    at_bar: None,
                    width_ln_p: 0.0,
                });
                cell.layers[0].turbulence = cell.layers[0].turbulence.max(0.5 * core);
            }
            "substellar-storm" => {
                *strikes(cell) += 10.0 * core;
                cell.layers[1].turbulence = cell.layers[1].turbulence.max(0.6 * core);
            }
            "polar-vortex" => {
                cell.temp_offset_k -= 8.0 * core;
                let l = &mut cell.layers[2];
                l.cloud_cover = l.cloud_cover.max(0.4 * core);
                if l.cloud_type == "none" {
                    l.cloud_type = "cirrus".into();
                    l.condensate = substance.clone();
                }
            }
            _ => {}
        }
    }
    // Lightning where convection is deep (Price and Rind 1992).
    let ordered_clear = orders_here(c, systems, date, lat, lon, "order-clear");
    let deep = cell.layers[1].cloud_type == "cumulonimbus";
    if deep {
        let [land, ocean] = p.flashes_per_min.get_or_init(|| storm_flashes(fs, s, c));
        let per_min = if ocean_w > 0.5 { ocean } else { land };
        let cells = fs.lightning.storms_per_1e4_km2 * cell.layers[1].cloud_cover / 1.0e4;
        *strikes(cell) += per_min * 60.0 * 24.0 * 365.25 * cells;
    }
    // GM orders win over everything drawn (authored, marked as such).
    if ordered_clear {
        for l in cell.layers.iter_mut() {
            l.cloud_cover = 0.0;
            l.cloud_type = "none".into();
            l.condensate.clear();
            l.optical_depth = 0.0;
        }
        cell.precip_mm_day = 0.0;
        cell.precip_kind = "none".into();
        *strikes(cell) = 0.0;
    }
    if orders_here(c, systems, date, lat, lon, "order-calm") {
        for l in cell.layers.iter_mut() {
            // Light air at most: 1 m/s.
            l.wind_m_s = light_air(l.wind_m_s);
            l.turbulence = 0.0;
        }
    }
    // What falls: snow where it is freezing.
    if cell.precip_mm_day > 0.0 && c.liquid.as_deref() == Some("water") {
        let t = t_at(p, c, lat, p.phase) + cell.temp_offset_k - 0.0065 * height.max(0.0);
        cell.precip_kind = falls_as(t, sse_core::sheet::T0C, &cell.precip_kind).into();
    }
}

/// What falls in a day, mm of liquid, up to which it is only a trace, and the day is dry: under 0.1 mm, or 0.2 mm where the
/// gauge reads in those steps (WMO-No. 8, Guide to Instruments, chapter 6). A depth in a gauge, so the same for any liquid.
pub const TRACE_MM_DAY: f64 = 0.2;

/// Whether what falls is worth its name. What dries up on its way down (`virga`) is named for what is seen, and leaves
/// nothing on the ground to measure.
pub fn amounts_to_something(kind: &str, mm_day: f64) -> bool {
    kind == "virga" || mm_day > TRACE_MM_DAY
}

/// What falls where it is `t_k`, of something that melts at `melt_k`: snow where it is freezing, else as it left the
/// cloud, whatever the liquid ("methane rain" is rain: its name is said apart).
pub fn falls_as(t_k: f64, melt_k: f64, kind: &str) -> &'static str {
    if t_k < melt_k {
        "snow"
    } else if kind == "drizzle" {
        "drizzle"
    } else {
        "rain"
    }
}

// plumbing: the length of a wind's two parts.
pub(crate) fn speed(w: [f64; 2]) -> f64 {
    m::sqrt(w[0] * w[0] + w[1] * w[1])
}

/// The GM's calm: the same wind, at most 1 m/s.
pub(crate) fn light_air(w: [f64; 2]) -> [f64; 2] {
    let v = speed(w);
    let k = if v > 1.0 { 1.0 / v } else { 1.0 };
    [k * w[0], k * w[1]]
}

// plumbing: the compass bearing of a wind's two parts.
/// The direction a wind comes from, degrees clockwise from north, 0 to 360.
fn wind_from_deg(w: [f64; 2]) -> f64 {
    let from = wrap(m::atan2(-w[0], -w[1]) * 180.0 / m::PI);
    if from < 0.0 {
        from + 360.0
    } else {
        from
    }
}

/// Flashes a minute from one deep storm over this world's land and over its sea (`sse.weather.storm_flash_rate`).
fn storm_flashes(fs: &FormationSettings, s: &crate::WeatherSettings, c: &Conditions) -> [f64; 2] {
    let top_km = s.climate.circulation.tropopause_scale_heights * c.scale_height_m() / KM * 0.9;
    [fs.lightning.land, fs.lightning.ocean].map(|[a, b]| {
        sse_physics::run("sse.weather.storm_flash_rate", &[a, top_km, b]).map_or(0.0, |v| v[0])
    })
}

/// The laws of lifted air, held for a call: how it cools and how its vapour thins.
pub struct Lift {
    cools: Option<sse_physics::Law>,
    thins: Option<sse_physics::Law>,
}

impl Lift {
    fn take() -> Self {
        let held = |id: &str| sse_physics::law(id).ok();
        Lift {
            cools: held("sse.weather.lifted_temperature"),
            thins: held("sse.weather.vapour_pressure_aloft"),
        }
    }
}

/// Whether air lifted from the datum to `height_m` above it here reaches the saturation of the world's condensable
/// (`p.cond`): carried up the dry adiabat (`sse.weather.lifted_temperature`) from the season's temperature at this
/// latitude, its vapour's own pressure falling with the air's (`sse.weather.vapour_pressure_aloft`). The mixing ratio is the air's own
/// share of the gas, or humid air over the world's own liquid, as `circulation::condensation` reads it.
pub fn lifted_saturates(
    s: &crate::WeatherSettings,
    c: &Conditions,
    p: &Prepared,
    lat: f64,
    offset_k: f64,
    damp: f64,
    height_m: f64,
) -> bool {
    let Some(cond) = p.cond.as_ref() else {
        return false;
    };
    let Some(sub) = s
        .climate
        .substances
        .iter()
        .find(|x| x.name == cond.substance)
    else {
        return false;
    };
    let t0 = t_at(p, c, lat, p.phase) + offset_k;
    let p0 = c.pressure_bar * 1.0e5;
    let x = if c.liquid.as_deref() == Some(sub.name.as_str()) {
        damp * s.climate.supply.humidity_over_liquid * sse_climate::ebm::p_sat(sub, t0) / p0
    } else {
        c.gases.get(&sub.gas).copied().unwrap_or(0.0)
    };
    if !(x > 0.0 && p0 > 0.0) {
        return false;
    }
    let up = height_m.max(0.0);
    let lift = p.lift.get_or_init(Lift::take);
    let (Some(cools), Some(thins)) = (&lift.cools, &lift.thins) else {
        return false;
    };
    let Ok(t) = cools.run1(&[t0, c.gravity_m_s2, c.mean_molar_kg, up]) else {
        return false;
    };
    if t <= 0.0 {
        return true;
    }
    thins
        .run1(&[x, p0, up, c.scale_height_m().max(1.0)])
        .is_ok_and(|e| e >= sse_climate::ebm::p_sat(sub, t))
}

// code block: sse.weather.sky
/// Cyclonic wind round a low: anticlockwise in the north, clockwise in the south, and the other way round on a
/// backward spin (`spin_sign` −1), as the folds turn its cloud (RC2).
fn spin(cell: &mut Cell, lat: f64, sl: f64, so: f64, lon: f64, v: f64, spin_sign: f64) {
    let east = wrap(lon - so) * m::cos(rad(lat));
    let north = lat - sl;
    let r = m::sqrt(east * east + north * north).max(1e-6);
    let h = if sl >= 0.0 { spin_sign } else { -spin_sign };
    for l in cell.layers.iter_mut() {
        l.wind_m_s[0] += -h * v * north / r;
        l.wind_m_s[1] += h * v * east / r;
    }
}

/// A plain report for a place and date.
pub fn report(
    fs: &FormationSettings,
    cell: &Cell,
    c: &Conditions,
    systems: &[WeatherSystem],
    day: f64,
    provenance: Provenance,
) -> Report {
    let l0 = &cell.layers[0];
    let w = l0.wind_m_s;
    let speed = speed(w);
    let from = wind_from_deg(w);
    let tau: f64 = cell.aerosols.iter().map(|a| a.optical_depth).sum();
    let fog = if l0.cloud_type == "stratocumulus" && l0.cloud_cover > 0.9 {
        4.0
    } else {
        1.0
    };
    let vis = sse_physics::run(
        "sse.weather.visibility",
        &[fs.clear_visibility_km, tau, cell.precip_mm_day, fog],
    )
    .map_or(fs.clear_visibility_km, |v| v[0]);
    let cover = cell
        .layers
        .iter()
        .map(|l| l.cloud_cover)
        .fold(0.0, f64::max);
    let mut nearby: Vec<(String, f64)> = systems
        .iter()
        .map(|s| {
            let p = position_at(s, day);
            (
                s.id.clone(),
                distance_km(c, (cell.lat_deg, cell.lon_deg), p),
            )
        })
        .filter(|(_, d)| *d < 3000.0)
        .collect();
    nearby.order_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
    let compass = [
        "north",
        "north-east",
        "east",
        "south-east",
        "south",
        "south-west",
        "west",
        "north-west",
    ];
    let ci = (m::round(from / 45.0) as usize) % 8;
    let mut lines = vec![format!(
        "Wind {:.0} km/h from the {}",
        speed * 3.6,
        compass[ci]
    )];
    let sky = match cover {
        x if x < 0.1 => "clear",
        x if x < 0.4 => "partly cloudy",
        x if x < 0.8 => "mostly cloudy",
        _ => "overcast",
    };
    lines.push(format!("Sky {sky}"));
    if amounts_to_something(&cell.precip_kind, cell.precip_mm_day) && cell.precip_mm_day > 0.0 {
        lines.push(format!(
            "{} {:.0} mm a day",
            capital(&cell.precip_kind),
            cell.precip_mm_day
        ));
    }
    for a in &cell.aerosols {
        if a.optical_depth > 0.3 {
            lines.push(format!("{} in the air", capital(&a.kind)));
        }
    }
    lines.push(format!("Visibility {:.0} km", vis.max(0.1)));
    if cell.lightning_km2_yr > 5.0 {
        lines.push("Thunderstorms about".into());
    }
    // Approaching storms in the next day.
    for s in systems {
        if s.track.len() < 2 || s.kind == "dust-storm" && s.size_km > 5000.0 {
            continue;
        }
        let now = distance_km(c, (cell.lat_deg, cell.lon_deg), position_at(s, day));
        if now <= s.size_km {
            continue;
        }
        for h in [6.0, 12.0, 18.0, 24.0] {
            let p = position_at(s, day + h / 24.0);
            if distance_km(c, (cell.lat_deg, cell.lon_deg), p) <= s.size_km * 0.8 {
                let what = if s.kind == "tropical-cyclone" {
                    "Tropical cyclone"
                } else {
                    "Storm front"
                };
                lines.push(format!("{what} in about {h:.0} hours"));
                break;
            }
        }
    }
    Report {
        lat_deg: cell.lat_deg,
        lon_deg: cell.lon_deg,
        day,
        lines,
        wind_km_h: speed * 3.6,
        wind_from_deg: from,
        visibility_km: vis.max(0.1),
        cloud_cover: cover,
        precip_mm_day: cell.precip_mm_day,
        nearby,
        provenance,
    }
}

fn capital(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

/// A cell's lightning flashes per m² per second (the cell keeps them per km² and Julian year).
pub(crate) fn flashes_m2_s(cell: &Cell) -> f64 {
    cell.lightning_km2_yr
        / (KM * KM)
        / (365.25 * sse_physics::constant_or_base("day").expect("sheet row day"))
}

/// A cell's lightning, as the cell keeps it.
fn strikes(cell: &mut Cell) -> &mut f64 {
    &mut cell.lightning_km2_yr
}

fn orders_here(
    c: &Conditions,
    systems: &[WeatherSystem],
    date: Date,
    lat: f64,
    lon: f64,
    kind: &str,
) -> bool {
    systems.iter().any(|s| {
        s.kind == kind
            && s.born <= date.day
            && date.day < s.ends
            && distance_km(c, (lat, lon), (s.lat_deg, s.lon_deg)) <= s.size_km / 2.0
    })
}
