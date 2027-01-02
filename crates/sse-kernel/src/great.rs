//! VE4: a world's great eruptions, for its weather: what its record says
//! happened (`great_eruption.*` facts, a catalogue's or a game master's) and
//! what its own heat, sea and air give beyond that
//! ([`sse_surface::great_eruptions`]).

use crate::adopt::{as_f64, Worlds};
use crate::Kernel;
use sse_core::cbor::Value;
use sse_surface::great_eruptions::{self, Great, Known, Record};
use std::collections::{BTreeMap, BTreeSet};

/// Haze older than this many of its own lifetimes is gone.
const LIFETIMES: f64 = 12.0;

/// What a world's facts say of its great eruptions. One that lacks its date,
/// place or size is left out.
pub(crate) fn record(row: Option<&BTreeMap<String, Value>>) -> Record {
    let Some(row) = row else {
        return Record::default();
    };
    let names: BTreeSet<&str> = (row.keys())
        .filter_map(|k| k.strip_prefix("great_eruption.")?.rsplit_once('.'))
        .map(|(name, _)| name)
        .collect();
    let known = names.into_iter().filter_map(|name| {
        let of = |k: &str| {
            (row.get(&format!("great_eruption.{name}.{k}"))
                .and_then(as_f64))
            .filter(|x| x.is_finite())
        };
        Some(Known {
            id: name.to_string(),
            lat_deg: of("latitude")?.to_degrees(),
            lon_deg: of("longitude")?.to_degrees(),
            from_present_s: of("from_present")?,
            mass_kg: of("mass").filter(|m| *m > 0.0)?,
            so2_kg: of("so2_mass").filter(|m| *m >= 0.0),
        })
    });
    Record {
        known: known.collect(),
        until_s: row.get("great_eruptions.recorded_until").and_then(as_f64),
    }
}

impl Kernel {
    /// The great eruptions of `b`, `age_s` old, whose haze may still hang in its air at
    /// `at_s`, with those of the `ahead_s` seconds after it.
    pub(crate) fn great_eruptions(
        &self,
        b: &sse_surface::Body,
        w: &Worlds,
        c: &sse_climate::Conditions,
        age_s: f64,
        at_s: i64,
        ahead_s: f64,
    ) -> Result<Vec<Great>, String> {
        let Some(u) = self.universe.as_ref() else {
            return Ok(vec![]);
        };
        let rules = sse_weather::rules::in_force();
        if !c.solid_surface || c.pressure_bar < rules.aerosols.thin_air_bar {
            return Ok(vec![]);
        }
        let s = sse_surface::settings();
        let env = sse_surface::envelope(&s, b);
        let row = w.facts.get(&b.address);
        let age = age_s / (1e9 * crate::clock::JULIAN_YEAR_S);
        let measured = crate::adopt::measured_of(row)?;
        let land = std::cell::OnceCell::new();
        let dry = |d: [f64; 3]| {
            let map = land.get_or_init(|| {
                let ask = sse_surface::kept::LandAsk::new(
                    &s,
                    &env,
                    &u.seed,
                    age,
                    b.oceans,
                    measured.as_ref().map(|m| m.world.as_str()),
                );
                sse_surface::kept::BroadMap::of(&ask).ok()
            });
            map.as_ref().is_some_and(|m| !m.ground(d).1)
        };
        let back_s = LIFETIMES * rules.aerosols.veil.residence_years * crate::clock::JULIAN_YEAR_S;
        Ok(great_eruptions::before(
            &s.vents,
            Some(&sse_surface::vents::inputs(b, &env, c, age)),
            &record(row),
            sse_core::draw::lane32::place_seed(&u.seed, &b.address),
            at_s.saturating_sub(crate::clock::present_s()) as f64 + ahead_s,
            back_s + ahead_s,
            &dry,
        ))
    }
}

/// The date a weather ask stands at: the one it gives, or the day it names
/// where that is a day of the world's own life. A bare day of weather (day
/// 10 of no year) has no date, so no eruption of any year hangs in it.
pub(crate) fn date_of(at_s: Option<i64>, day: Option<f64>, age_s: f64) -> Option<i64> {
    at_s.or_else(|| {
        let t = (day? * sse_core::sheet::DAY) as i64;
        (crate::clock::present_s().saturating_sub(t) as f64 <= age_s).then_some(t)
    })
}

/// The same as the weather reads them, its day being `day` at the date `t`.
// plumbing: each eruption in the weather's own words and days.
pub(crate) fn sources(all: &[Great], t: i64, day: f64) -> sse_weather::aerosols::Sources {
    let now = t.saturating_sub(crate::clock::present_s()) as f64;
    let day = |s: f64| day + (s - now) / sse_core::sheet::DAY;
    let eruptions = all.iter().map(|g| sse_weather::aerosols::Eruption {
        id: g.id.clone(),
        lat_deg: g.lat_deg,
        lon_deg: g.lon_deg,
        day: day(g.from_present_s),
        duration_days: g.duration_s / sse_core::sheet::DAY,
        vent_height_m: 0.0,
        mer_kg_s: Some(g.rate_kg_s),
        volume_m3: None,
        so2_kg: g.so2_kg,
        vent_speed_m_s: None,
    });
    sse_weather::aerosols::Sources {
        eruptions: eruptions.collect(),
        ..Default::default()
    }
}

#[cfg(test)]
#[path = "great_tests.rs"]
mod tests;
