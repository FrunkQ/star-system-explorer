//! W5: what other parts of SSE4 read from the weather (design sections 5 and
//! 7): the column a descending craft passes through with its hazards, the
//! cues the sound engine plays, and the GM's controls (pin a storm, order
//! clear skies or calm for a scene, trigger a storm), all as plain data.
//!
//! GM controls are [`Pin`]s with `evidence: "authored"`: a save keeps them
//! like any recorded system, every block must honour them, and the GM view
//! marks them as authored.

use crate::conditions::Conditions;
use crate::contract::*;
use crate::formations::Terrain;
use crate::rules::RuleBlock;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// One height band on the way down.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct ColumnLevel {
    pub layer: String,
    /// Height above the ground, km.
    pub from_km: f64,
    pub to_km: f64,
    pub cloud_cover: f64,
    pub cloud_type: String,
    pub condensate: String,
    pub wind_km_h: f64,
    pub turbulence: f64,
    /// Supercooled water cloud: ice builds on the craft.
    pub icing: bool,
    pub lightning: bool,
    /// Visibility inside this band, km.
    pub visibility_km: f64,
    /// 0 none, 1 caution, 2 warning, 3 danger.
    pub hazard: u8,
    /// Plain telemetry line: "4 to 9 km: cumulonimbus of water, wind 90 km/h, severe turbulence, lightning".
    pub line: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Column {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub day: f64,
    /// Top down, as a descent meets them.
    pub levels: Vec<ColumnLevel>,
    /// At the ground.
    pub report: Report,
    /// Highest hazard on the way down.
    pub hazard: u8,
}

/// What the sound engine plays (sound design N5 reads these).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SoundCues {
    pub wind_m_s: f64,
    /// How much the wind gusts, 0 to 1.
    pub gustiness: f64,
    pub precip_kind: String,
    pub precip_mm_day: f64,
    /// Thunder heard per hour (strikes within about 15 km).
    pub thunder_per_hour: f64,
    /// The air that carries the sound: pressure and main gas.
    pub pressure_bar: f64,
    pub main_gas: String,
    /// Nothing to carry sound.
    pub silent: bool,
    /// How sound travels in the air at that place and time (AS2). Absent with no air.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub air: Option<crate::sound_air::SoundAir>,
}

pub(crate) fn level_bounds(c: &Conditions, s: &crate::WeatherSettings) -> [(f64, f64); 3] {
    let h = c.scale_height_m() / 1000.0;
    let top = s.climate.circulation.tropopause_scale_heights * h;
    [
        (0.0, 0.24 * h),
        (0.24 * h, 0.83 * h),
        (0.83 * h, top.max(0.9 * h)),
    ]
}

/// The column over a place on a date, with hazards, for descent scenes.
pub fn column(
    b: &RuleBlock,
    c: &Conditions,
    date: Date,
    lat: f64,
    lon: f64,
    pins: &[Pin],
    terrain: Option<&dyn Terrain>,
) -> Column {
    let p = b.prepare(c, date);
    let systems = b.systems_at(c, &p, date, pins);
    let cell = b.cell_at(c, &p, date, &systems, terrain, lat, lon);
    let report =
        crate::formations::report(&b.formations, &cell, c, &systems, date.day, b.provenance());
    let bounds = level_bounds(c, &b.settings);
    // The dry adiabat by the air's own heat capacity (VC1), held at the tropopause.
    let t_top = crate::circulation::tropopause_k(c);
    let mut levels = vec![];
    if p.circ.regime != "airless" {
        for (i, l) in cell.layers.iter().enumerate().rev() {
            // A layer carrying its own heights (a giant's extra decks, P1; a chemical deck where
            // its substance saturates, VC1) reads them; the rest read the three height bands.
            let (lo, hi) = if l.top_m > l.base_m {
                (l.base_m / 1000.0, l.top_m / 1000.0)
            } else {
                bounds.get(i).copied().unwrap_or((0.0, 0.0))
            };
            let mid_t = sse_climate::air_heat::adiabat_t(
                &b.settings.climate,
                c,
                1000.0 * 0.5 * (lo + hi),
                t_top,
            );
            let wind = crate::formations::speed(l.wind_m_s);
            let icing =
                l.condensate == "water" && l.cloud_cover > 0.3 && (248.0..273.15).contains(&mid_t);
            let lightning = l.cloud_type == "cumulonimbus" && cell.lightning_km2_yr > 1.0;
            let vis = if l.cloud_cover > 0.05 {
                sse_physics::run(
                    "sse.weather.visibility_in_cloud",
                    &[
                        b.formations.clear_visibility_km,
                        l.optical_depth,
                        l.cloud_cover,
                    ],
                )
                .map_or(b.formations.clear_visibility_km, |v| v[0])
            } else {
                b.formations.clear_visibility_km
            };
            let turb = l.turbulence.max(if l.cloud_type == "cumulonimbus" {
                0.6
            } else {
                0.0
            });
            let mut hazard = 0u8;
            let mut notes = vec![];
            if turb > 0.7 {
                hazard = 3;
                notes.push("severe turbulence".to_string());
            } else if turb > 0.3 {
                hazard = hazard.max(1);
                notes.push("turbulence".into());
            }
            if icing {
                hazard = hazard.max(2);
                notes.push("icing".into());
            }
            if lightning {
                hazard = hazard.max(2);
                notes.push("lightning".into());
            }
            if wind > 30.0 {
                hazard = hazard.max(if wind > 50.0 { 2 } else { 1 });
            }
            if l.cloud_type == "deck" && l.condensate.contains("acid") {
                hazard = hazard.max(2);
                notes.push("corrosive cloud".into());
            }
            let sky = if l.cloud_cover < 0.05 {
                "clear".to_string()
            } else {
                format!("{} of {}", l.cloud_type, l.condensate)
            };
            let mut line = format!(
                "{:.0} to {:.0} km: {sky}, wind {:.0} km/h",
                lo,
                hi,
                wind * 3.6
            );
            for n in &notes {
                line.push_str(", ");
                line.push_str(n);
            }
            levels.push(ColumnLevel {
                layer: LAYERS.get(i).copied().unwrap_or("high").into(),
                from_km: lo,
                to_km: hi,
                cloud_cover: l.cloud_cover,
                cloud_type: l.cloud_type.clone(),
                condensate: l.condensate.clone(),
                wind_km_h: wind * 3.6,
                turbulence: turb,
                icing,
                lightning,
                visibility_km: vis,
                hazard,
                line,
            });
        }
    }
    for a in &cell.aerosols {
        if a.kind == "dust" || a.kind == "ash" {
            if let Some(l) = levels.last_mut() {
                l.hazard = l.hazard.max(if a.optical_depth > 1.0 { 2 } else { 1 });
                l.line.push_str(&format!(", {} in the air", a.kind));
            }
        }
    }
    let hazard = levels.iter().map(|l| l.hazard).max().unwrap_or(0);
    Column {
        lat_deg: lat,
        lon_deg: lon,
        day: date.day,
        levels,
        report,
        hazard,
    }
}

/// Claps of thunder heard an hour under a sky.
pub(crate) fn thunder_per_hour(cell: &Cell) -> f64 {
    sse_physics::run("sse.weather.thunder_heard", &[cell.lightning_km2_yr]).map_or(0.0, |v| v[0])
}

/// Sound cues at a place on a date.
pub fn sound(
    b: &RuleBlock,
    c: &Conditions,
    date: Date,
    lat: f64,
    lon: f64,
    pins: &[Pin],
    terrain: Option<&dyn Terrain>,
) -> SoundCues {
    let p = b.prepare(c, date);
    let systems = b.systems_at(c, &p, date, pins);
    let cell = b.cell_at(c, &p, date, &systems, terrain, lat, lon);
    let w = cell.layers[0].wind_m_s;
    let wind = crate::formations::speed(w);
    let main_gas = c
        .gases
        .iter()
        .fold((String::new(), 0.0), |acc, (g, x)| {
            if *x > acc.1 {
                (g.clone(), *x)
            } else {
                acc
            }
        })
        .0;
    let silent = p.circ.regime == "airless";
    // The season's warmth at that latitude with the cell's own departure from it.
    let t_k = crate::formations::t_at(&p, c, lat, p.phase) + cell.temp_offset_k;
    let air = if silent {
        None
    } else {
        crate::sound_air::sound_air(&b.settings, c, t_k)
    };
    SoundCues {
        wind_m_s: if silent { 0.0 } else { wind },
        gustiness: cell.layers[0].turbulence,
        precip_kind: cell.precip_kind.clone(),
        precip_mm_day: cell.precip_mm_day,
        thunder_per_hour: thunder_per_hour(&cell),
        pressure_bar: c.pressure_bar,
        main_gas,
        silent,
        air,
    }
}

#[allow(clippy::too_many_arguments)]
fn order(
    kind: &str,
    id: &str,
    lat: f64,
    lon: f64,
    radius_km: f64,
    from_day: f64,
    to_day: f64,
    why: &str,
) -> Pin {
    Pin {
        id: id.into(),
        name: String::new(),
        system: WeatherSystem {
            id: id.into(),
            kind: kind.into(),
            lat_deg: lat,
            lon_deg: lon,
            track: vec![[from_day, lat, lon]],
            size_km: 2.0 * radius_km,
            strength: 0.0,
            born: from_day,
            formed: None,
            ends: to_day,
            aspect: 0.0,
            count: 0,
            why: why.into(),
            evidence: "authored".into(),
        },
    }
}

/// GM: clear skies over a place for a scene.
pub fn order_clear(
    id: &str,
    lat: f64,
    lon: f64,
    radius_km: f64,
    from_day: f64,
    to_day: f64,
) -> Pin {
    order(
        "order-clear",
        id,
        lat,
        lon,
        radius_km,
        from_day,
        to_day,
        "Clear skies ordered by the GM for a scene.",
    )
}

/// GM: still air over a place for a scene.
pub fn order_calm(id: &str, lat: f64, lon: f64, radius_km: f64, from_day: f64, to_day: f64) -> Pin {
    order(
        "order-calm",
        id,
        lat,
        lon,
        radius_km,
        from_day,
        to_day,
        "Calm ordered by the GM for a scene.",
    )
}

// plumbing: a track drifting with the steering wind, step by step round the sphere.
/// GM: a storm where and when the story needs one. It drifts with the
/// local steering wind like a drawn storm of its kind.
#[allow(clippy::too_many_arguments)]
pub fn trigger_storm(
    b: &RuleBlock,
    c: &Conditions,
    id: &str,
    kind: &str,
    lat: f64,
    lon: f64,
    from_day: f64,
    days: f64,
) -> Pin {
    let p = b.prepare(c, Date { day: from_day });
    let u = crate::circulation::steering_wind(&p.circ, lat);
    let (size, strength) = if kind == "tropical-cyclone" {
        (
            b.formations.tropical.size_km,
            b.formations.tropical.peak_wind_m_s,
        )
    } else {
        (2000.0, b.formations.cyclones.peak_wind_m_s)
    };
    let mut track = vec![];
    let mut t = from_day;
    let mut lo = lon;
    while t <= from_day + days + 1e-9 {
        track.push([t, lat, lo]);
        let cl = m::cos(lat * m::PI / 180.0).max(0.05);
        lo += u * 21_600.0 / (c.radius_m * cl) * 180.0 / m::PI;
        lo = m::fmod(lo + 540.0, 360.0) - 180.0;
        t += 0.25;
    }
    Pin {
        id: id.into(),
        name: String::new(),
        system: WeatherSystem {
            id: id.into(),
            kind: kind.into(),
            lat_deg: lat,
            lon_deg: lon,
            track,
            size_km: size,
            strength,
            born: from_day,
            formed: None,
            ends: from_day + days,
            aspect: 0.0,
            count: 0,
            why: "A storm triggered by the GM.".into(),
            evidence: "authored".into(),
        },
    }
}
