//! How bright a star is: the one answer every reader of a system takes.
//!
//! A star's luminosity, radius and temperature are one law
//! (`sse.star.luminosity`), so only two of them are free. Where they part,
//! the one with the weakest source gives way and is worked out from the other
//! two: worked out, then formation's, then catalogued, then typed. With size
//! and heat equally weak the size gives way, so a star keeps its colour. When
//! all three are equally well stated nothing is changed: the luminosity
//! lights the worlds, size and heat draw the star, and the answer says so.

use std::collections::BTreeMap;

use sse_chronicle::{Chronicle, Event, Evidence, UniverseTime};
use sse_core::body::Facts;
use sse_core::cbor::Value;
use sse_core::Address;

use crate::adopt::{as_f64, f};
use crate::world_chains::Sets;

const LIGHT: &str = "star.luminosity";
const SIZE: &str = "body.radius";
const HEAT: &str = "star.effective_temperature";

/// How far a stated luminosity may stand from its star's size and heat before
/// anyone is told: closer than most stars are measured.
const WORTH_SAYING: f64 = 0.01;
/// Closer than this the three agree, but for the last digits of their sums.
const SAME: f64 = 1e-9;

/// How well a fact is sourced, weakest first.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
enum Rank {
    WorkedOut,
    Formation,
    Catalogued,
    Typed,
}

/// What was settled of one star's light.
#[derive(Clone, Default, Debug)]
pub(crate) struct Shine {
    /// The fact that gave way, with what it said before (none: it was missing).
    gave_way: Option<(&'static str, Option<f64>)>,
    /// What its size and heat give, W, where a luminosity as well stated as
    /// they are says otherwise.
    size_and_heat_w: Option<f64>,
    /// Its light is stated (catalogued or typed), not its life line's own.
    pub stated: bool,
}

/// Each star of a system, by address.
pub(crate) type Shines = BTreeMap<Address, Shine>;

/// A star's luminosity, W, from its radius (m) and effective temperature
/// (K): the block `sse.star.luminosity` (L = 4πR²σT⁴) through the block
/// door, with its settings in force.
pub(crate) fn luminosity_w(radius_m: f64, teff_k: f64) -> Option<f64> {
    run("sse.star.luminosity", &[radius_m, teff_k])
}

/// A star's light, W, from its facts: its luminosity, which [`settle`] has
/// made the one answer, else what its size and heat give.
pub(crate) fn of(row: &BTreeMap<String, Value>) -> Option<f64> {
    let num = |k: &str| row.get(k).and_then(as_f64).filter(|x| x.is_finite());
    num(LIGHT)
        .filter(|l| *l >= 0.0)
        .or_else(|| luminosity_w(num(SIZE)?, num(HEAT)?))
}

/// The radius (m) that shines `l_w` at `teff_k`: the same block backwards.
fn radius_m(l_w: f64, teff_k: f64) -> Option<f64> {
    const SMALLEST_M: f64 = 1.0;
    const LARGEST_M: f64 = 1e15;
    sse_physics::warmth::rising_to(l_w, SMALLEST_M, LARGEST_M, |r| {
        luminosity_w(r, teff_k).unwrap_or(0.0)
    })
}

fn run(block: &str, inputs: &[f64]) -> Option<f64> {
    let x = *sse_physics::run(block, inputs).ok()?.first()?;
    (x.is_finite() && x > 0.0).then_some(x)
}

/// Settle every star of a system in its facts, as they stand at `at_s`.
pub(crate) fn settle(
    facts: &mut Facts,
    ch: &Chronicle,
    system: &Address,
    at_s: i64,
    sets: &Sets,
) -> Shines {
    let stars: Vec<Address> = facts
        .iter()
        .filter(|(_, r)| sse_core::body::is_star(r))
        .map(|(a, _)| a.clone())
        .collect();
    let mut ranks = ranks_of(ch, system, at_s, &stars);
    for (a, row) in sets {
        for k in row.keys() {
            if let Some(r) = ranks.get_mut(a) {
                r.insert(k.clone(), Rank::Typed);
            }
        }
    }
    stars
        .into_iter()
        .map(|a| {
            let row = facts.get_mut(&a).expect("listed from these facts");
            let shine = settle_one(row, &ranks[&a]);
            (a, shine)
        })
        .collect()
}

/// Settle catalogued facts among themselves: one source, so only a missing
/// value is worked out.
pub(crate) fn fill(facts: &mut Facts) {
    for row in facts.values_mut().filter(|r| sse_core::body::is_star(r)) {
        settle_one(row, &BTreeMap::new());
    }
}

/// Who set each star's light, size and heat last, as of a date.
fn ranks_of(
    ch: &Chronicle,
    system: &Address,
    at_s: i64,
    stars: &[Address],
) -> BTreeMap<Address, BTreeMap<String, Rank>> {
    let mut out: BTreeMap<Address, BTreeMap<String, Rank>> =
        stars.iter().map(|a| (a.clone(), BTreeMap::new())).collect();
    let at = UniverseTime::seconds(at_s);
    let mut events: Vec<&Event> = ch
        .events()
        .iter()
        .filter(|e| {
            e.body.activated_at <= at && e.body.payload.set.keys().any(|a| system.contains(a))
        })
        .collect();
    events.sort_by_key(|e| e.order_key());
    for e in events {
        let rank = match e.body.evidence {
            Evidence::Derived if e.body.publisher.pack != "sse.formation" => Rank::WorkedOut,
            Evidence::Derived | Evidence::Resolved => Rank::Formation,
            Evidence::Catalogued => Rank::Catalogued,
            Evidence::Authored | Evidence::AuthoredImpossible | Evidence::Narrative => Rank::Typed,
        };
        for (a, fields) in &e.body.payload.set {
            let Some(row) = out.get_mut(a) else { continue };
            for k in [LIGHT, SIZE, HEAT] {
                if fields.contains_key(k) {
                    row.insert(k.to_string(), rank);
                }
            }
        }
    }
    out
}

fn settle_one(row: &mut BTreeMap<String, Value>, ranks: &BTreeMap<String, Rank>) -> Shine {
    let num = |k: &str| {
        row.get(k)
            .and_then(as_f64)
            .filter(|x| x.is_finite() && *x > 0.0)
    };
    let rank = |k: &str| ranks.get(k).copied().unwrap_or(Rank::WorkedOut);
    // A star stated dark, or a remnant with no surface, has nothing to settle.
    if [LIGHT, SIZE, HEAT]
        .iter()
        .any(|k| row.contains_key(*k) && num(k).is_none())
    {
        return Shine::default();
    }
    let (light, size, heat) = (num(LIGHT), num(SIZE), num(HEAT));
    let mut shine = Shine {
        stated: [LIGHT, SIZE, HEAT]
            .iter()
            .any(|k| rank(k) >= Rank::Catalogued),
        ..Shine::default()
    };
    // Which gives way: a missing one, else the weakest where they part.
    let gives = match (light, size, heat) {
        (None, Some(_), Some(_)) => LIGHT,
        (Some(_), None, Some(_)) => SIZE,
        (Some(_), Some(_), None) => HEAT,
        (Some(l), Some(r), Some(t)) => {
            let Some(worked) = luminosity_w(r, t) else {
                return shine;
            };
            let apart = (l / worked - 1.0).abs();
            if apart <= SAME {
                return shine;
            }
            let (rl, rr, rt) = (rank(LIGHT), rank(SIZE), rank(HEAT));
            if rl == rr && rr == rt {
                if shine.stated && apart > WORTH_SAYING {
                    shine.size_and_heat_w = Some(worked);
                }
                return shine;
            }
            // Between light and another as weak, the light follows; between
            // size and heat, the size.
            if rl <= rr && rl <= rt {
                LIGHT
            } else if rr <= rt {
                SIZE
            } else {
                HEAT
            }
        }
        _ => return shine,
    };
    let worked = match gives {
        LIGHT => size.zip(heat).and_then(|(r, t)| luminosity_w(r, t)),
        SIZE => light.zip(heat).and_then(|(l, t)| radius_m(l, t)),
        _ => light
            .zip(size)
            .and_then(|(l, r)| run("sse.star.effective_temperature", &[l, r])),
    };
    if let Some(x) = worked {
        shine.gave_way = Some((gives, num(gives)));
        row.insert(gives.to_string(), f(x));
    }
    shine
}

/// Say it in a system's evidence: a fact that gave way was worked out, and
/// from what; a luminosity its star's size and heat don't give carries theirs.
pub(crate) fn mark(evidence: &mut serde_json::Value, shines: &Shines) {
    for (a, s) in shines {
        let a = a.to_string();
        if let Some((k, was)) = s.gave_way {
            let mut who = serde_json::json!({"evidence": "derived", "by": "sse.star.luminosity"});
            if let Some(w) = was {
                who["was"] = w.into();
            }
            evidence[&a][k] = who;
        }
        if let Some(w) = s.size_and_heat_w {
            evidence[&a][LIGHT]["size_and_heat_w"] = w.into();
        }
    }
}
