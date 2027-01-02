//! VE4: the rare great eruptions of a world with air, whose haze of sulphur
//! hangs above its weather and cools it for years.
//!
//! How often they come, how big each is and how much sulphur it lets go are
//! the flow `sse.base.eruption-great`, from the heat the world erupts
//! ([`crate::vents`]), whether a sea feeds its magma water, and how hard its
//! air presses. When each comes is drawn year by year, each year by itself
//! from its own hash, so any date is read without the ones before it. What
//! is known to have happened is given instead ([`Record`], the
//! `great_eruption.*` facts): up to the date the record runs to nothing is
//! drawn, so a real world's past holds only its real eruptions.
//! Nothing here reads a world's name.

use crate::place_hash::{fold, unit};
use crate::vents::{self, VentInputs, VentSettings};
use sse_core::sheet::YR_JULIAN as YEAR_S;
use sse_core::{math as m, sphere};
use sse_physics::starts::{self, VENT_WORKED};

const FLOW: &str = "surface.eruption-great";

/// Most drawn in one year: on a world with more, the biggest of them.
const MOST_A_YEAR: f64 = 8.0;
/// Places tried for dry ground; a world with next to none has its eruptions
/// under the sea, where nothing reaches the high air.
const TRIES: u32 = 12;

/// One great eruption.
#[derive(Clone, PartialEq, Debug)]
pub struct Great {
    pub id: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    /// When it began, seconds from the universe's present.
    pub from_present_s: f64,
    pub duration_s: f64,
    pub mass_kg: f64,
    pub rate_kg_s: f64,
    pub so2_kg: f64,
    /// Given by a fact rather than drawn.
    pub recorded: bool,
}

/// An eruption somebody recorded or a game master set.
#[derive(Clone, PartialEq, Debug)]
pub struct Known {
    pub id: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub from_present_s: f64,
    pub mass_kg: f64,
    /// None: as much as an eruption of its size gives.
    pub so2_kg: Option<f64>,
}

/// What is known of a world's great eruptions.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Record {
    pub known: Vec<Known>,
    /// The record is whole up to here, seconds from the universe's present:
    /// before it nothing is drawn.
    pub until_s: Option<f64>,
}

/// The world's flow with one eruption's own draws: how many come a second,
/// and this one's mass, rate, duration and sulphur.
fn work(i: &VentInputs, rank: f64, sulphur: f64) -> Option<[f64; 5]> {
    let area = 4.0 * m::PI * i.radius_m * i.radius_m;
    let given = [
        ("power", i.erupted_w_m2 * area),
        ("mantle_temperature", i.mantle_k),
        ("ground_temperature", i.t_surface_k),
        ("wet", f64::from(u8::from(!i.sulphurous))),
        ("pressure", i.pressure_pa),
        ("rank_draw", rank),
        ("sulphur_draw", sulphur),
    ];
    let given = given.map(|(k, v)| (k.to_string(), v)).into();
    let flow = starts::base(FLOW, VENT_WORKED, "eruption.great_often");
    let run = flow.run(&given, &[], "").ok()?;
    let of = |k: &str| {
        run.published(&format!("eruption.great_{k}"))
            .filter(|x| x.is_finite())
    };
    Some([
        of("often")?,
        of("mass")?,
        of("rate")?,
        of("duration")?,
        of("sulphur")?,
    ])
}

/// What one eruption of `mass` lets go: the flow's last block.
fn one(mass: f64, sulphur: f64) -> Option<[f64; 3]> {
    let v = sse_physics::run("sse.eruption.great_burst", &[mass, sulphur]).ok()?;
    Some([v[0], v[1], v[2]])
}

/// How many come in a year where `mean` do on average, by the draw `u`.
// plumbing: a Poisson count read off one draw.
fn count(mean: f64, u: f64) -> u32 {
    let (mut p, mut n) = (m::exp(-mean), 0);
    let mut left = u - p;
    while left >= 0.0 && n < 64 {
        n += 1;
        p *= mean / f64::from(n);
        left -= p;
    }
    n
}

/// The great eruptions that began in the `back_s` seconds up to
/// `from_present_s`, oldest first. `body` is the world's place seed
/// ([`sse_core::draw::lane32::place_seed`]), and `dry` says whether a place
/// is dry ground: an eruption under the sea throws nothing high.
pub fn before(
    s: &VentSettings,
    i: Option<&VentInputs>,
    record: &Record,
    body: u32,
    from_present_s: f64,
    back_s: f64,
    dry: &dyn Fn([f64; 3]) -> bool,
) -> Vec<Great> {
    let since = from_present_s - back_s;
    let mut out = vec![];
    for k in &record.known {
        if k.from_present_s <= since || k.from_present_s > from_present_s {
            continue;
        }
        let Some([so2_kg, rate_kg_s, duration_s]) = one(k.mass_kg, 0.5) else {
            continue;
        };
        out.push(Great {
            id: k.id.clone(),
            lat_deg: k.lat_deg,
            lon_deg: k.lon_deg,
            from_present_s: k.from_present_s,
            duration_s,
            mass_kg: k.mass_kg,
            rate_kg_s,
            so2_kg: k.so2_kg.unwrap_or(so2_kg),
            recorded: true,
        });
    }
    if let Some(i) = i.filter(|i| i.erupted_w_m2 > 0.0) {
        drawn(s, i, record, body, [since, from_present_s], dry, &mut out);
    }
    out.sort_by(|a, b| {
        (a.from_present_s.total_cmp(&b.from_present_s)).then_with(|| a.id.cmp(&b.id))
    });
    out
}

// plumbing: reads each year's draws; what an eruption is comes from the flow.
fn drawn(
    s: &VentSettings,
    i: &VentInputs,
    record: &Record,
    body: u32,
    [since, to]: [f64; 2],
    dry: &dyn Fn([f64; 3]) -> bool,
    out: &mut Vec<Great>,
) {
    let Some([often, ..]) = work(i, 1.0, 0.5).filter(|w| w[0] > 0.0) else {
        return;
    };
    let mean = often * YEAR_S;
    let (held, top) = (mean.min(MOST_A_YEAR), (MOST_A_YEAR / mean).min(1.0));
    let salt = u32::from_be_bytes(*b"GRTE");
    for year in m::floor(since / YEAR_S) as i64..=m::floor(to / YEAR_S) as i64 {
        let (high, low) = ((year >> 32) as u32, year as u32);
        let draw = |k: u32, n: u32| unit(fold(body, &[salt, high, low, k, n]));
        for k in 0..count(held, draw(u32::MAX, 0)) {
            let at = (year as f64 + draw(k, 0)) * YEAR_S;
            if at <= since || at > to || record.until_s.is_some_and(|u| at <= u) {
                continue;
            }
            // The rank is the share of great eruptions bigger than this one.
            let rank = (1.0 - draw(k, 1)) * top;
            let Some([_, mass_kg, rate_kg_s, duration_s, so2_kg]) = work(i, rank, draw(k, 2))
            else {
                continue;
            };
            let grid = s.grid.max(1);
            let pick = |t: u32| {
                let cell = |n: u32| ((draw(k, n) * f64::from(grid)) as u32).min(grid - 1);
                let face = ((draw(k, 3 + 3 * t) * 6.0) as u32).min(5);
                vents::place(s, body, [face, cell(4 + 3 * t), cell(5 + 3 * t)])
            };
            let Some(dir) = (0..TRIES).map(pick).find(|d| dry(*d)) else {
                continue;
            };
            let (lat_deg, lon_deg) = sphere::lat_lon(dir);
            out.push(Great {
                id: format!("great@{year}.{k}"),
                lat_deg,
                lon_deg,
                from_present_s: at,
                duration_s,
                mass_kg,
                rate_kg_s,
                so2_kg,
                recorded: false,
            });
        }
    }
}

#[cfg(test)]
#[path = "great_eruptions_tests.rs"]
mod tests;
