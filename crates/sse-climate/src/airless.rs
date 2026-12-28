//! The ground through its day on a world with no air worth the name: how hot
//! it stands at each hour, from the sun on it, the heat it lets sink in and
//! what it glows back to space.
//!
//! The band climate gives the one temperature that would shed the day's mean
//! sunlight; bare dust never holds it. It bakes at noon and freezes before
//! dawn, and its true mean lies well below (glow goes as the fourth power).
//! Everything physical here is a block's: the ground's thermal inertia
//! (`sse.surface.regolith_thermal_inertia`), its glow
//! (`sse.surface.daytime_balance_terms`), what it keeps over a year
//! (`sse.climate.seasonal_skin_capacity`) and the balance of ground that
//! never turns (`sse.climate.equilibrium_temperature`). This file only steps
//! heat down through the ground until one day repeats the last.
//!
//! It is one law with many readers, shown in the chain as the code block
//! `sse.climate.airless_day` (`stages.rs`): the weather card's ground, what
//! a base's walls lose, whether it is safe outside, and the daily swing that
//! breaks rock ([`swings_kept`]).

use crate::conditions::Conditions;
use crate::{ebm, wind, ClimateSettings};
use sse_core::math as m;

/// Hours the day is told in: local midnight first, evenly spaced.
pub const HOURS: usize = 48;
/// Steps of the march within each of those.
const FINE: usize = 3;
/// The grid, in skin depths of the day: the top node, each one's growth, and
/// how deep it goes.
const TOP: f64 = 0.04;
const GROWTH: f64 = 1.2;
const DEEP: f64 = 6.0;
/// Days marched at most, those that also move the deep ground to the
/// surface's mean, and the change, K, that counts as repeating.
const DAYS: usize = 60;
const SETTLE: usize = 25;
const REPEATS_K: f64 = 0.02;

/// A day of bare ground, from local midnight ([`HOURS`] entries).
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct GroundDay {
    /// The ground's own temperature, K.
    pub ground_k: Vec<f64>,
    /// Sunlight on level ground, W/m².
    pub sun_w_m2: Vec<f64>,
}

impl GroundDay {
    pub fn hottest_k(&self) -> f64 {
        self.ground_k.iter().fold(0.0, |a, x| a.max(*x))
    }

    pub fn coldest_k(&self) -> f64 {
        self.ground_k.iter().fold(f64::INFINITY, |a, x| a.min(*x))
    }

    /// How far the hottest hour stands above the day's mean, K; none where
    /// the sun never moves.
    // plumbing: a difference of two readings.
    pub fn swing_k(&self) -> f64 {
        if self.hottest_k() > self.coldest_k() {
            self.hottest_k() - self.mean_k()
        } else {
            0.0
        }
    }

    // plumbing: an average over the hours.
    pub fn mean_k(&self) -> f64 {
        self.ground_k.iter().sum::<f64>() / self.ground_k.len() as f64
    }
}

/// Bare ground over the whole year at one place.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize)]
pub struct GroundYear {
    /// Its mean over every hour of the year, K.
    pub mean_k: f64,
    /// How far a day's hottest hour stands above that day's mean, over the
    /// year, K (the amplitude `wind::Daytime` gives where there is air).
    pub swing_k: f64,
}

/// The ground over the year at a place, from the days of its four quarters.
// plumbing: an average over four days.
pub fn ground_year(
    cs: &ClimateSettings,
    c: &Conditions,
    lat_deg: f64,
    lon_deg: f64,
) -> Result<GroundYear, String> {
    let mut y = GroundYear {
        mean_k: 0.0,
        swing_k: 0.0,
    };
    for q in 0..4 {
        let d = one_day(cs, c, lat_deg, lon_deg, 0.25 * q as f64, None)?;
        y.mean_k += 0.25 * d.mean_k();
        y.swing_k += 0.25 * d.swing_k();
    }
    Ok(y)
}

/// Degrees between the latitudes [`Swings`] is worked out at.
const SWING_STEP: usize = 15;

/// A bare world's daily swing from the equator to the pole, each
/// [`SWING_STEP`] degrees, K (stage `climate.airless_swings`). The two
/// halves of a world differ only by when its orbit runs closest, which a
/// year's mean all but hides, so one half stands for both.
pub struct AirlessSwings;

/// The daily swing by latitude, K.
#[derive(Clone, Debug, PartialEq, serde::Serialize)]
pub struct Swings(Vec<f64>);

sse_kept::weigh_by_serde!(Swings);

impl Swings {
    /// The swing at a latitude, in a straight line between the two beside it.
    // plumbing: reading a table.
    pub fn at(&self, lat_deg: f64) -> f64 {
        let v = &self.0;
        let x = lat_deg.abs().min(90.0) / SWING_STEP as f64;
        let i = (x as usize).min(v.len() - 2);
        v[i] + (v[i + 1] - v[i]) * (x - i as f64)
    }
}

impl sse_kept::Stage for AirlessSwings {
    const ID: &'static str = "climate.airless_swings";
    const VERSION: u32 = 1;
    type Ask<'a> = (&'a ClimateSettings, &'a Conditions);
    type Out = Result<Swings, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(cs, c)| {
        (0..=90)
            .step_by(SWING_STEP)
            .map(|lat| Ok(ground_year(cs, c, lat as f64, 0.0)?.swing_k))
            .collect::<Result<_, String>>()
            .map(Swings)
    };
}

/// A bare world's daily swing by latitude, from the kernel's store where it
/// was worked out before.
pub fn swings_kept(cs: &ClimateSettings, c: &Conditions) -> std::sync::Arc<Result<Swings, String>> {
    sse_kept::get::<AirlessSwings>(&(cs, c))
}

/// Sunlight on level ground at `share` of the day since midnight, W/m². A
/// world that keeps one face to its star has it over longitude 0 for good.
// plumbing: the star's height in the sky, spherical trigonometry; no law.
fn sun_at(c: &Conditions, lat_deg: f64, lon_deg: f64, year_phase: f64, share: f64) -> f64 {
    let lat = ebm::rad(lat_deg);
    let decl = ebm::rad(ebm::declination_deg(c, year_phase));
    let hour = if c.solar_day_hours().is_finite() {
        2.0 * m::PI * share - m::PI
    } else {
        ebm::rad(lon_deg)
    };
    let up = m::sin(lat) * m::sin(decl) + m::cos(lat) * m::cos(decl) * m::cos(hour);
    c.flux_w_m2 * ebm::orbit_at(c, year_phase).1 * up.max(0.0)
}

/// The ground through one day at a place and a time of year (0 = northern
/// spring): the day that repeats itself.
pub fn ground_day(
    cs: &ClimateSettings,
    c: &Conditions,
    lat_deg: f64,
    lon_deg: f64,
    year_phase: f64,
) -> Result<GroundDay, String> {
    // The year's mean, which the ground below the day's reach holds on to,
    // from its four quarters.
    let year = ground_year(cs, c, lat_deg, lon_deg)?.mean_k;
    one_day(cs, c, lat_deg, lon_deg, year_phase, Some(year))
}

/// The coolest and the hottest a day's hottest hour gets through the year, K.
pub fn hottest_through_year(
    cs: &ClimateSettings,
    c: &Conditions,
    lat_deg: f64,
    lon_deg: f64,
) -> Result<(f64, f64), String> {
    const SEASONS: usize = 24;
    // Noon's sun orders the seasons; only its two ends are marched.
    let noon = |k: &usize| sun_at(c, lat_deg, lon_deg, *k as f64 / SEASONS as f64, 0.5);
    let by = |a: &usize, b: &usize| noon(a).total_cmp(&noon(b));
    let least = (0..SEASONS).min_by(by).unwrap_or(0);
    let most = (0..SEASONS).max_by(by).unwrap_or(0);
    let hottest = |k: usize| {
        ground_day(cs, c, lat_deg, lon_deg, k as f64 / SEASONS as f64).map(|d| d.hottest_k())
    };
    Ok((hottest(least)?, hottest(most)?))
}

// plumbing: a solver's stepping (implicit heat conduction on a stretched grid, marched until the day repeats).
fn one_day(
    cs: &ClimateSettings,
    c: &Conditions,
    lat_deg: f64,
    lon_deg: f64,
    year_phase: f64,
    year_mean_k: Option<f64>,
) -> Result<GroundDay, String> {
    let steps = HOURS * FINE;
    let kept = 1.0 - c.albedo.clamp(0.0, 1.0);
    let sun: Vec<f64> = (0..steps)
        .map(|i| sun_at(c, lat_deg, lon_deg, year_phase, i as f64 / steps as f64))
        .collect();
    let told = |v: &[f64]| v.iter().step_by(FINE).copied().collect::<Vec<_>>();
    // A day's mean light spread evenly: where the march starts, and the whole
    // answer where the sun never moves (the block spreads light over the
    // four faces of a ball, so level ground hands it four times its own).
    let mean = sun.iter().sum::<f64>() / steps as f64;
    let even = sse_physics::run(
        "sse.climate.equilibrium_temperature",
        &[4.0 * (kept * mean + c.internal_flux_w_m2.max(0.0)), 0.0],
    )?[0];
    let day_s = c.solar_day_hours() * 3600.0;
    if !(day_s.is_finite() && day_s > 0.0) {
        return Ok(GroundDay {
            ground_k: vec![even; HOURS],
            sun_w_m2: told(&sun),
        });
    }
    let start = even.max(year_mean_k.unwrap_or(0.0)).max(1.0);
    let inertia = wind::diurnal_inertia(cs, c, start);
    if inertia <= 0.0 {
        return Err("the ground's thermal inertia has no value here".into());
    }
    // What the ground below hands up as the year turns, W/m² for each kelvin
    // the day's mean stands off the year's.
    let year_s = ebm::year_s(c);
    let from_year = sse_physics::run("sse.climate.seasonal_skin_capacity", &[inertia, year_s])?[0]
        * 2.0
        * m::PI
        / year_s;
    let glow = sse_physics::law("sse.surface.daytime_balance_terms")?;
    // Depth is counted as z √(ρc / k), so the inertia alone carries the heat.
    let skin = m::sqrt(day_s / m::PI);
    let mut gaps = vec![TOP * skin];
    while gaps.iter().sum::<f64>() < DEEP * skin {
        gaps.push(gaps[gaps.len() - 1] * GROWTH);
    }
    let n = gaps.len() + 1;
    let dt = day_s / steps as f64;
    let cell: Vec<f64> = (0..n)
        .map(|j| {
            let above = if j > 0 { gaps[j - 1] } else { 0.0 };
            let below = gaps.get(j).copied().unwrap_or(0.0);
            inertia * 0.5 * (above + below) / dt
        })
        .collect();
    let link: Vec<f64> = gaps.iter().map(|g| inertia / g).collect();
    let mut t = vec![start; n];
    let mut last = vec![f64::INFINITY; steps];
    let mut top = vec![start; steps];
    for day in 0..DAYS {
        // Handed over at the surface, not from under the grid: it reaches
        // far deeper than a day's heat and arrives as steadily.
        let day_mean = top.iter().sum::<f64>() / steps as f64;
        let below =
            c.internal_flux_w_m2.max(0.0) + year_mean_k.map_or(0.0, |y| from_year * (y - day_mean));
        for i in 0..steps {
            let was = t.clone();
            // The glow bends with temperature: three tries at its slope.
            for _ in 0..3 {
                let at = t[0].max(1.0);
                let mut o = [0.0; 6];
                glow.run_into(
                    &[inertia, 0.0, at, 0.0, 0.4, 10.0, 0.01, 1.0, 1.0, 0.0, 1.0],
                    &mut o,
                )?;
                let slope = o[1];
                let lo: Vec<f64> = (0..n)
                    .map(|j| if j > 0 { link[j - 1] } else { 0.0 })
                    .collect();
                let up: Vec<f64> = (0..n)
                    .map(|j| link.get(j).copied().unwrap_or(0.0))
                    .collect();
                let mut di: Vec<f64> = (0..n).map(|j| cell[j] + lo[j] + up[j]).collect();
                let mut r: Vec<f64> = (0..n).map(|j| cell[j] * was[j]).collect();
                di[0] += slope;
                // Its glow is a quarter of its slope times its temperature.
                r[0] += kept * sun[(i + 1) % steps] + below + 0.75 * slope * at;
                t = ebm::thomas(&lo, &di, &up, &r);
            }
            top[(i + 1) % steps] = t[0].max(0.0);
        }
        let moved = top
            .iter()
            .zip(&last)
            .fold(0.0_f64, |a, (x, y)| a.max((x - y).abs()));
        if moved < REPEATS_K {
            break;
        }
        last.clone_from(&top);
        // The deep ground would take hundreds of days to find the surface's
        // mean by itself, where it has to end; it is put there.
        if day < SETTLE {
            let mean = top.iter().sum::<f64>() / steps as f64;
            let deep = t[n - 1];
            for (j, x) in t.iter_mut().enumerate().skip(1) {
                let depth = gaps[..j].iter().sum::<f64>() / (DEEP * skin);
                *x += (mean - deep) * depth.min(1.0);
            }
        }
    }
    Ok(GroundDay {
        ground_k: told(&top),
        sun_w_m2: told(&sun),
    })
}
