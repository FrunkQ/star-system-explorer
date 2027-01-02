//! WX0: the weather where someone presses (audioscope and ground weather
//! design, section 25). One read for one place and date: what it is like now,
//! what is on its way, and what the place is usually like through its year.
//!
//! Nothing here is new weather. Now is the same cell the globe draws, read
//! over the ground the caller names; Coming follows the same storms along
//! their own tracks; the year is the one climate's seasons.

use crate::contract::*;
use crate::formations::{
    amounts_to_something, distance_km, falls_as, position_at, t_at, Terrain, TRACE_MM_DAY,
};
use crate::rules::{Prepared, RuleBlock};
use crate::Conditions;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// How far ahead the forecast looks, days.
pub const LOOK_AHEAD_DAYS: f64 = 10.0;
/// The storms' own track spacing, days: the forecast steps along it.
const STEP_DAYS: f64 = 0.25;
/// Cloud thinner than this share of the sky is not worth a line.
const LEAST_COVER: f64 = 0.05;

/// The ground pressed on, as the caller's map holds it.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Ground {
    /// Height above the datum (sea level where there is a sea), m.
    pub height_m: f64,
    /// Under liquid.
    pub sea: bool,
    /// Share of its band's yearly rain it gets (`sse_surface`'s rain, by place); none where the world's rain by place is
    /// not known, and the band's is taken.
    pub rain_share: Option<f64>,
}

/// The ground pressed on, standing in the world's own map where there is one: the map's coasts and slopes round it, at
/// the height and on the shore the caller's finer map gives. With no map it is the same ground all round.
struct Site<'a> {
    here: Ground,
    at: [f64; 3],
    /// The map, and its own height at the site.
    round: Option<(&'a dyn Terrain, f64)>,
}

impl Terrain for Site<'_> {
    fn ground(&self, d: [f64; 3]) -> (f64, bool) {
        match self.round {
            Some((map, z)) if d != self.at => {
                let (h, sea) = map.ground(d);
                (h - z + self.here.height_m, sea)
            }
            _ => (self.here.height_m, self.here.sea),
        }
    }
}

/// One cloud layer overhead.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CloudHere {
    pub kind: String,
    pub of: String,
    /// Share of the sky, 0 to 1.
    pub cover: f64,
    pub base_m: f64,
    pub top_m: f64,
    /// Straight down through it where it covers, at 550 nm.
    pub optical_depth: f64,
}

/// Dust, haze, ash or smoke in the air overhead.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct InTheAir {
    pub kind: String,
    pub optical_depth: f64,
}

/// What it is like at the place now.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Now {
    /// The season's temperature at this height with the day's weather on it,
    /// day and night together, K.
    pub temperature_k: f64,
    /// Bar at this height (0 with no air).
    pub pressure_bar: f64,
    pub wind_m_s: f64,
    /// Where the wind comes from, degrees clockwise from north.
    pub wind_from_deg: f64,
    /// How much the wind gusts, 0 to 1.
    pub gustiness: f64,
    pub clouds: Vec<CloudHere>,
    /// Share of the sky the cloudiest layer covers, 0 to 1.
    pub cloud_cover: f64,
    /// `none`, `rain`, `drizzle`, `snow`, of whatever `falling_of` says. A trace is `none` ([`TRACE_MM_DAY`]); `falling_mm_day` still says how much.
    pub falling: String,
    /// What it is made of (`water`, `methane`).
    pub falling_of: String,
    pub falling_mm_day: f64,
    pub visibility_km: f64,
    /// Lightning flashes per m² per second at today's rate.
    pub flashes_m2_s: f64,
    pub in_the_air: Vec<InTheAir>,
}

/// A storm that is over the place or heading for it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Coming {
    pub id: String,
    pub kind: String,
    /// Over the place now.
    pub here: bool,
    /// Days from the date asked until its edge arrives (0 when here).
    pub in_days: f64,
    /// Days from the date asked until it has passed or died out; none
    /// when it is still here at the end of the days looked at.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_days: Option<f64>,
    /// How close its centre comes, km, against how far it reaches.
    pub closest_km: f64,
    pub reach_km: f64,
    /// Kind-specific strength, as [`WeatherSystem::strength`].
    pub strength: f64,
    pub why: String,
}

/// One season of the usual year here, in order from northern spring.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SeasonHere {
    pub temperature_k: f64,
    /// Rain and snow, as mm of liquid a day.
    pub falling_mm_day: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PlaceWeather {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub day: f64,
    /// The day under the star here, days (none on a world locked to its star).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solar_day_days: Option<f64>,
    pub year_days: f64,
    pub now: Now,
    /// Soonest first, over the next `ahead_days`.
    pub coming: Vec<Coming>,
    pub ahead_days: f64,
    /// Where the next storm is, on a world where it seldom rains anywhere.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub storm_away: Option<StormAway>,
    pub year: Vec<SeasonHere>,
    /// Which entry of `year` the date falls in.
    pub season: usize,
    pub provenance: Provenance,
}

/// Where a substance of the climate's melts, K; 0 for what never freezes.
fn melts_at(b: &RuleBlock, name: &str) -> f64 {
    b.settings
        .climate
        .substances
        .iter()
        .find(|s| s.name == name && !s.liquid_only)
        .map_or(0.0, |s| if s.melt_k > 0.0 { s.melt_k } else { s.triple_k })
}

/// The temperature, K, and pressure, bar, at `height_m` where the datum
/// holds `t0_k`.
fn at_height(b: &RuleBlock, c: &Conditions, t0_k: f64, height_m: f64) -> (f64, f64) {
    if c.pressure_bar <= 0.0 || !c.solid_surface || height_m == 0.0 {
        return (t0_k, c.pressure_bar.max(0.0));
    }
    air_above(&b.settings.climate, c, (t0_k, c.pressure_bar), height_m)
}

/// How fast this world's air cools going up, K a km, as [`air_above`] has it.
fn lapse_k_km(b: &RuleBlock, c: &Conditions, t_k: f64) -> f64 {
    let (t, _) = air_above(&b.settings.climate, c, (t_k, c.pressure_bar), 1.0);
    (t_k - t) * 1000.0
}

/// The air `height_m` above ground where it is `here` (K and bar): the surface
/// track's own air profile (`sse_surface::cover::Air`).
pub fn air_above(
    cs: &sse_climate::ClimateSettings,
    c: &Conditions,
    here: (f64, f64),
    height_m: f64,
) -> (f64, f64) {
    let (t0_k, pressure_bar) = here;
    let air = sse_surface::cover::Air {
        pressure_bar,
        t_surface_k: t0_k,
        gas: String::new(),
        molar_kg: c.mean_molar_kg,
        cp_j_kg_k: sse_climate::air_heat::air_cp(cs, c, t0_k),
        moist: c.liquid.is_some() && c.ocean_fraction > 0.0,
        giant: false,
    };
    air.profile(&sse_surface::settings().cover, c.gravity_m_s2, height_m)
}

/// A season's temperature at the datum here: the land's or the sea's own
/// column where the climate keeps both and the ground is known (W7c).
fn season_t(
    p: &Prepared,
    c: &Conditions,
    s: &sse_climate::ebm::Season,
    lat: f64,
    g: Option<Ground>,
) -> f64 {
    if c.star_locked {
        return c.t_surface_k;
    }
    let own = match g {
        Some(g) if g.sea => &s.t_sea_k,
        Some(_) => &s.t_land_k,
        None => &s.t_k,
    };
    let v = if own.len() == p.core.lat_deg.len() {
        own
    } else {
        &s.t_k
    };
    p.core.lerp(v, lat)
}

/// How far a storm is felt from its centre, km. A giant's storms are sized
/// across, so half is all of it; elsewhere the storm's imprint on the ground
/// is a bell curve (`formations::imprint`) and this is where half is left.
// plumbing: the half width of the storm's own bell curve, which `formations::imprint` draws.
pub fn reach_km(c: &Conditions, s: &WeatherSystem) -> f64 {
    if crate::giants::is_giant(c) {
        0.5 * s.size_km
    } else {
        crate::formations::CORE * m::sqrt(2.0 * m::ln(2.0)) * s.size_km
    }
}

/// Where a storm is on the date it was read for: a giant's drifts round many
/// times between its track's points, so its own place is the one to read.
pub fn where_at(c: &Conditions, s: &WeatherSystem, day: f64) -> (f64, f64) {
    if crate::giants::is_giant(c) {
        (s.lat_deg, s.lon_deg)
    } else {
        position_at(s, day)
    }
}

/// The storms over the place or on their way to it: the same storms the
/// globe draws, read again at each step of the days ahead.
fn coming(
    b: &RuleBlock,
    c: &Conditions,
    p: &Prepared,
    date: Date,
    lat: f64,
    lon: f64,
    pins: &[Pin],
) -> Vec<Coming> {
    let mut out: Vec<Coming> = vec![];
    let mut then;
    let mut p = p;
    for i in 0..=m::round(LOOK_AHEAD_DAYS / STEP_DAYS) as u32 {
        let ahead = i as f64 * STEP_DAYS;
        let day = date.day + ahead;
        // The season moves on too, a day at a time.
        if i > 0 && ahead % 1.0 == 0.0 {
            then = b.prepare(c, Date { day });
            p = &then;
        }
        let near: Vec<(WeatherSystem, f64)> = b
            .systems_at(c, p, Date { day }, pins)
            .into_iter()
            // A GM's order is not a storm.
            .filter(|s| !s.kind.starts_with("order-"))
            .filter_map(|s| {
                let d = distance_km(c, (lat, lon), where_at(c, &s, day));
                (d <= reach_km(c, &s)).then_some((s, d))
            })
            .collect();
        for x in &mut out {
            if x.until_days.is_none() && !near.iter().any(|(s, _)| s.id == x.id) {
                x.until_days = Some(ahead);
            }
        }
        for (s, d) in near {
            match out.iter_mut().find(|x| x.id == s.id) {
                // A first pass is the one the card tells.
                Some(x) if x.until_days.is_none() => x.closest_km = x.closest_km.min(d),
                Some(_) => {}
                None => out.push(Coming {
                    here: i == 0,
                    in_days: ahead,
                    until_days: None,
                    closest_km: d,
                    reach_km: reach_km(c, &s),
                    strength: s.strength,
                    id: s.id,
                    kind: s.kind,
                    why: s.why,
                }),
            }
        }
    }
    out
}

/// Optical depth of a storm's cloud, as a tropical storm's is (`formations.rs`).
const STORM_DEPTH: f64 = 40.0;
/// A storm covers a patch this wide, degrees.
const STORM_DEG: f64 = 2.0;

/// Where rain is too little to fall every day, what the ground gives up comes down all at once, seldom, in storms that
/// each leave the same depth (`sse.weather.storm_rain`): that depth, mm, and the share of days with one the mean rain
/// can feed. None where it rains often enough, or never.
pub(crate) struct Seldom {
    pub depth_mm: f64,
    pub chance: f64,
}

pub(crate) fn seldom(
    b: &RuleBlock,
    c: &Conditions,
    p: &crate::rules::Prepared,
    lat: f64,
    share: f64,
) -> Option<Seldom> {
    let cs = &b.settings.climate;
    let of = &p.cond.as_ref()?.substance;
    let sub = cs.substances.iter().find(|s| s.name == *of)?;
    // On a world where it seldom rains anywhere the storms feed on the whole band's air, not on what each place gets.
    let share = if rare_everywhere(p) { 1.0 } else { share };
    let mean_m_s = share * p.core.lerp(&p.season.precip, lat).max(0.0) / p.core.liquid_kg_m3;
    let mean_mm_day = mean_m_s * sse_core::sheet::DAY * 1000.0;
    if mean_m_s <= 0.0 || mean_mm_day > TRACE_MM_DAY || !c.solid_surface {
        return None;
    }
    let depth_m = sse_physics::run(
        "sse.weather.storm_rain",
        &[
            sse_climate::air_heat::air_cp(cs, c, t_at(p, c, lat, p.phase)),
            c.pressure_bar * 1e5,
            c.gravity_m_s2,
            sub.latent_j_kg,
            p.core.liquid_kg_m3,
            b.settings.falling.storm_warms_k,
        ],
    )
    .ok()?[0];
    let depth_mm = depth_m * 1000.0;
    (depth_mm > TRACE_MM_DAY).then_some(Seldom {
        depth_mm,
        chance: mean_mm_day / depth_mm,
    })
}

/// Whether the world's wettest belt this season has no more than a trace a day.
fn rare_everywhere(p: &crate::rules::Prepared) -> bool {
    let most = p.season.precip.iter().fold(0.0, |a: f64, x| a.max(*x));
    most > 0.0 && most / p.core.liquid_kg_m3 * sse_core::sheet::DAY * 1000.0 <= TRACE_MM_DAY
}

// plumbing: the patches of ground storms come to, and one draw for each every day.
/// A patch's row and column for a place.
fn patch(lat: f64, lon: f64) -> (u64, u64) {
    let row = m::floor((lat + 90.0) / STORM_DEG).min(180.0 / STORM_DEG - 1.0);
    let col = m::floor((lon + 360.0).rem_euclid(360.0) / STORM_DEG);
    (row.max(0.0) as u64, col as u64)
}
fn storm_draw(d: &sse_core::draw::Draws, (row, col): (u64, u64), day: i64) -> f64 {
    d.unit(crate::formations::slot(
        row * (360.0 / STORM_DEG) as u64 + col,
        day,
    ))
}
const STORMS: &str = "weather.storms.v1";

/// The next of a dry world's seldom storms, the nearest of its first day with one.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct StormAway {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub in_days: f64,
    pub away_km: f64,
}

fn storm_away(
    b: &RuleBlock,
    c: &Conditions,
    p: &crate::rules::Prepared,
    day: f64,
    at: (f64, f64),
) -> Option<StormAway> {
    if !rare_everywhere(p) {
        return None;
    }
    let middle = |i: u64| (i as f64 + 0.5) * STORM_DEG;
    let rows = (180.0 / STORM_DEG) as u64;
    let cols = (360.0 / STORM_DEG) as u64;
    let chance: Vec<f64> = (0..rows)
        .map(|r| seldom(b, c, p, middle(r) - 90.0, 1.0).map_or(0.0, |s| s.chance))
        .collect();
    let d = crate::formations::draws(c, STORMS);
    let today = m::floor(day) as i64;
    for ahead in 0..=LOOK_AHEAD_DAYS as i64 {
        let mut best: Option<StormAway> = None;
        for (r, &chance) in chance.iter().enumerate().filter(|x| *x.1 > 0.0) {
            for col in 0..cols {
                if storm_draw(&d, (r as u64, col), today + ahead) >= chance {
                    continue;
                }
                let (la, lo) = (middle(r as u64) - 90.0, middle(col));
                let lo = if lo > 180.0 { lo - 360.0 } else { lo };
                let away_km = distance_km(c, at, (la, lo));
                if best.is_none_or(|x| away_km < x.away_km) {
                    best = Some(StormAway {
                        lat_deg: la,
                        lon_deg: lo,
                        in_days: ((today + ahead) as f64 - day).max(0.0),
                        away_km,
                    });
                }
            }
        }
        if best.is_some() {
            return best;
        }
    }
    None
}

/// The weather at a place on a date.
#[allow(clippy::too_many_arguments)]
pub fn place(
    b: &RuleBlock,
    c: &Conditions,
    date: Date,
    lat: f64,
    lon: f64,
    ground: Option<Ground>,
    pins: &[Pin],
    map: Option<&dyn Terrain>,
) -> (PlaceWeather, Report) {
    let p = b.prepare(c, date);
    let systems = b.systems_at(c, &p, date, pins);
    let at = crate::formations::dir(lat, lon);
    let site = ground.map(|here| Site {
        here,
        at,
        round: map.map(|t| (t, t.ground(at).0)),
    });
    let terrain = site.as_ref().map(|t| t as &dyn Terrain).or(map);
    let mut cell = b.cell_at(c, &p, date, &systems, terrain, lat, lon);
    let height = ground.map_or(0.0, |g| if g.sea { 0.0 } else { g.height_m });
    let datum = match ground {
        Some(_) => season_t(&p, c, p.core.season_at(p.phase), lat, ground),
        None => t_at(&p, c, lat, p.phase),
    };
    let (t_now, pressure) = at_height(b, c, datum + cell.temp_offset_k, height);
    // Dry ground gets little of its band's rain, out of dry air.
    let share = ground.and_then(|g| g.rain_share).unwrap_or(1.0);
    let damp = if share < 1.0 {
        sse_surface::rain::fullness(
            &b.settings.climate,
            &p.core,
            lapse_k_km(b, c, t_now),
            lat,
            share,
        )
    } else {
        1.0
    };
    let mut mm_day = cell.precip_mm_day * share;
    if !amounts_to_something(&cell.precip_kind, mm_day) {
        let draws = crate::formations::draws(c, STORMS);
        let today = storm_draw(&draws, patch(lat, lon), m::floor(date.day) as i64);
        if let Some(storm) = seldom(b, c, &p, lat, share).filter(|s| today < s.chance) {
            mm_day = storm.depth_mm;
            let substance = p.cond.as_ref().map(|d| d.substance.clone());
            let l = &mut cell.layers[1];
            l.cloud_cover = 1.0;
            l.cloud_type = "cumulonimbus".into();
            l.condensate = substance.unwrap_or_default();
            l.optical_depth = l.optical_depth.max(STORM_DEPTH);
            l.base_m = 0.0;
            cell.precip_kind = "rain".into();
        }
    }
    let report =
        crate::formations::report(&b.formations, &cell, c, &systems, date.day, b.provenance());
    let clouds: Vec<CloudHere> = cell
        .layers
        .iter()
        .filter(|l| l.cloud_cover >= LEAST_COVER)
        .filter_map(|l| {
            let base = b.cloud_base_over(c, &p, lat, cell.temp_offset_k, damp, l);
            Some(CloudHere {
                kind: l.cloud_type.clone(),
                of: l.condensate.clone(),
                cover: l.cloud_cover,
                // Cloud high up came on the wind: only what rises off this ground is as dry as it is.
                base_m: match base {
                    None if damp < 1.0 && l.base_m <= 0.0 => return None,
                    x => x.unwrap_or(l.base_m),
                },
                top_m: l.top_m,
                optical_depth: l.optical_depth,
            })
        })
        .collect();
    let airless = c.pressure_bar <= 0.0;
    let now = Now {
        temperature_k: t_now,
        pressure_bar: pressure,
        wind_m_s: if airless { 0.0 } else { report.wind_km_h / 3.6 },
        wind_from_deg: report.wind_from_deg,
        gustiness: cell.layers[0].turbulence,
        cloud_cover: report.cloud_cover,
        clouds,
        falling: if !amounts_to_something(&cell.precip_kind, mm_day) {
            "none".into()
        } else if let (Some(d), true) = (&p.cond, mm_day > 0.0) {
            falls_as(t_now, melts_at(b, &d.substance), &cell.precip_kind).into()
        } else {
            cell.precip_kind.clone()
        },
        falling_of: p
            .cond
            .as_ref()
            .map(|d| d.substance.clone())
            .unwrap_or_default(),
        falling_mm_day: mm_day,
        visibility_km: report.visibility_km,
        flashes_m2_s: crate::formations::flashes_m2_s(&cell),
        in_the_air: cell
            .aerosols
            .iter()
            .map(|a| InTheAir {
                kind: a.kind.clone(),
                optical_depth: a.optical_depth,
            })
            .collect(),
    };
    let year = p
        .core
        .seasons
        .iter()
        .map(|s| SeasonHere {
            temperature_k: at_height(b, c, season_t(&p, c, s, lat, ground), height).0,
            falling_mm_day: share * p.core.lerp(&s.precip, lat).max(0.0) * sse_core::sheet::DAY
                / p.core.liquid_kg_m3
                * 1000.0,
        })
        .collect::<Vec<_>>();
    let here = p.core.season_at(p.phase);
    let season = p
        .core
        .seasons
        .iter()
        .position(|s| std::ptr::eq(s, here))
        .unwrap_or(0);
    let h = c.solar_day_hours();
    let out = PlaceWeather {
        lat_deg: lat,
        lon_deg: lon,
        day: date.day,
        solar_day_days: h.is_finite().then_some(h.abs() / 24.0),
        year_days: c.year_days,
        now,
        coming: coming(b, c, &p, date, lat, lon, pins),
        ahead_days: LOOK_AHEAD_DAYS,
        storm_away: storm_away(b, c, &p, date.day, (lat, lon)),
        year,
        season,
        provenance: b.provenance(),
    };
    (out, report)
}
