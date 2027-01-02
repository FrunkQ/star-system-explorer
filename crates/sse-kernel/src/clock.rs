//! One clock for the universe (top-level design 12.2 and 17.1).
//!
//! There is one campaign now (`time.campaign_now`, see `orbits`): whole
//! seconds from the origin on the one axis (time design section 4), the
//! universe's present (`present_s`, base-cosmology) until a GM moves it.
//! Every system's age is its own base age (its age at its own present,
//! which is `present_s` unless its facts were measured at another date)
//! plus two things:
//! - the campaign time elapsed since the universe's present (the campaign's
//!   now minus `present_s`): "make this the campaign's now" moves the clock,
//!   so every system is that much older;
//! - its own `system.age_shift` (authored): "make this system this old,
//!   today" leaves the clock alone and moves this star's birth earlier (or
//!   later) instead, with a reconstructed origin (`system.origin`) so the
//!   universe corrects itself around the tweak.
//!
//! T2's per-system `system.now_year` and "the clock's first setting is the
//! present" are gone (TP2): the campaign's now is a date, not a span.

use crate::author::author_event;
use crate::orbits::{CAMPAIGN_NOW, CAMPAIGN_NOW_FIELD};
use sse_chronicle::{kinds, Chronicle, Event, EventBody, Evidence, Publisher, State, UniverseTime};
use sse_core::cbor::Value;
use sse_core::Address;
use std::collections::BTreeMap;

pub const AGE_SHIFT: &str = "system.age_shift";
pub const AGE_IMPOSSIBLE: &str = "system.age_impossible";
pub const ORIGIN_KIND: &str = "system.origin";
/// A GM-pinned birthplace: the kernel never reconstructs over it.
pub const ORIGIN_PINNED: &str = "origin.pinned";
pub const JULIAN_YEAR_S: f64 = sse_core::sheet::YR_JULIAN;

fn int(v: &Value) -> Option<i64> {
    match v {
        Value::Int(i) => i64::try_from(*i).ok(),
        _ => None,
    }
}

/// The latest campaign now written, seconds from the origin; none if no GM
/// has set it.
pub fn campaign_set_s(ch: &Chronicle) -> Option<i64> {
    ch.events()
        .iter()
        .filter(|e| e.body.kind == CAMPAIGN_NOW)
        .filter_map(|e| {
            let root = e.body.subject.first()?;
            e.body
                .payload
                .set
                .get(root)
                .and_then(|r| r.get(CAMPAIGN_NOW_FIELD))
                .and_then(int)
        })
        .next_back()
}

/// The universe's present, whole seconds from the origin (base-cosmology
/// `present_s`, time design ruling 12A.1): the one zero point.
pub fn present_s() -> i64 {
    crate::cosmos::present_s()
}

/// The campaign's now, seconds from the origin: the universe's present
/// until a GM moves it.
pub fn campaign_now_s(ch: &Chronicle) -> i64 {
    campaign_set_s(ch).unwrap_or_else(present_s)
}

/// Campaign time elapsed since the universe's present, seconds (negative
/// for a campaign set in the past). Subtracted in integers.
pub fn elapsed_s(ch: &Chronicle) -> i64 {
    campaign_now_s(ch).saturating_sub(present_s())
}

/// Campaign time elapsed since the universe's present, Myr: a span, so a
/// double is fine.
pub fn elapsed_myr(ch: &Chronicle) -> f64 {
    elapsed_s(ch) as f64 / JULIAN_YEAR_S / 1.0e6
}

/// A galaxy line's time at a date, Myr after the origin. The galaxy's kept
/// history is a line anchored at the universe's present (its own `now_myr`
/// is read there), so a date reads it `at - present_s` later. A span, so the
/// double is fine at galaxy scale.
pub fn galaxy_myr(now_myr: f64, at_s: i64) -> f64 {
    in_galaxy(now_myr, at_s)
}

/// A date of the clock on the galaxy's own history, whose present is `now`, in its million years.
pub fn in_galaxy(now: f64, at_s: i64) -> f64 {
    now + at_s.saturating_sub(present_s()) as f64 / JULIAN_YEAR_S / 1.0e6
}

/// A galaxy line's time at the campaign's now, Myr after the origin.
pub fn galaxy_myr_now(ch: &Chronicle, now_myr: f64) -> f64 {
    galaxy_myr(now_myr, campaign_now_s(ch))
}

pub fn as_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Float(x) => Some(*x),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}

/// Seconds in a million Julian years: the fact holds seconds (the fact
/// table's SI), the clock's sums run in Myr.
pub const MYR_S: f64 = 1.0e6 * sse_core::sheet::YR_JULIAN;

/// This system's own age shift, seconds.
pub fn age_shift_s(state: &State, system: &Address) -> f64 {
    state.get(system, AGE_SHIFT).and_then(as_f64).unwrap_or(0.0)
}

/// The same, Myr.
pub fn age_shift_myr(state: &State, system: &Address) -> f64 {
    age_shift_s(state, system) / MYR_S
}

/// When a system's star was born with its own age shift counted, whole years
/// off its record's `birth_s`.
pub fn shifted_birth_s(state: &State, system: &Address, birth_s: i64) -> i64 {
    let years = sse_core::math::round(age_shift_s(state, system) / JULIAN_YEAR_S) as i64;
    birth_s.saturating_sub(years.saturating_mul(sse_core::time::YEAR_S))
}

/// A galaxy line's time at a date, seconds: `galaxy_now` is the line's own
/// present ([`crate::cosmos::galaxy_now_s`]).
pub fn galaxy_s(galaxy_now: f64, at_s: i64) -> f64 {
    galaxy_now + at_s.saturating_sub(present_s()) as f64
}

/// An authored set on one address, timeless (active from the origin, as the
/// campaign clock is), so every reading of the universe sees it.
pub fn timeless_set(
    ch: &Chronicle,
    a: &Address,
    f: BTreeMap<String, Value>,
    evidence: Evidence,
    causes: Vec<sse_core::ContentHash>,
    kind: &str,
    publisher: Publisher,
) -> Result<Event, String> {
    let kind = if kind.is_empty() {
        kinds::AUTHORED_SET
    } else {
        kind
    };
    let set = BTreeMap::from([(a.clone(), f)]);
    let body = EventBody {
        causes,
        evidence,
        ..author_event(kind, UniverseTime::ORIGIN, ch.next_stamp(), set, publisher)
    };
    Event::new(body).map_err(|e| format!("{e}"))
}

// plumbing: a date as the weather counts it; the whole days are counted as integers, so none are lost to rounding.
/// Days from the universe's origin to a date, as the weather op's `day`.
pub(crate) fn weather_day(at_s: i64) -> f64 {
    let day_s = sse_core::sheet::DAY as i64;
    let (days, rest) = (at_s.div_euclid(day_s), at_s.rem_euclid(day_s));
    days as f64 + rest as f64 / sse_core::sheet::DAY
}
