//! How bright a star is: the one answer every reader of a system takes.
//!
//! A star's luminosity, radius and temperature are one law
//! (`sse.star.luminosity`), so only two of them are free. Where they part,
//! the one with the weakest source gives way and is worked out from the other
//! two: worked out, then formation's, then catalogued, then typed. With size
//! and heat equally weak the size gives way, so a star keeps its colour. When
//! all three are equally well stated nothing is changed: the luminosity
//! lights the worlds, size and heat draw the star, and the answer says so.
//!
//! The ageing model works a star out from its mass alone, so what it wrote is
//! how the star changes, not how bright this one is: a stated star keeps what
//! was stated, carried by that change.

use sse_core::order::Order as _;
use std::collections::BTreeMap;

use sse_chronicle::{Chronicle, Event, Evidence, UniverseTime};
use sse_core::body::Facts;
use sse_core::cbor::Value;
use sse_core::Address;

use crate::adopt::{as_f64, f, facts_left_by, is_ageing, LIFE_FACTS};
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
    /// Where the ageing model wrote a stated star's facts: what each was as
    /// stated, on the date its system was measured.
    pub measured: BTreeMap<&'static str, f64>,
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
    let events = events_of(ch, system, UniverseTime::seconds(at_s));
    let mut ranks = ranks_of(&events, &stars);
    let mut kept = as_stated(facts, ch, system, &events, &stars, sets);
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
            let mut shine = settle_one(row, &ranks[&a]);
            if let Some(k) = kept.remove(&a) {
                if k.size_and_heat_w.is_some() && shine.gave_way.is_none() {
                    shine.size_and_heat_w = value(row, SIZE)
                        .zip(value(row, HEAT))
                        .and_then(|(r, t)| luminosity_w(r, t));
                }
                shine.stated = true;
                shine.measured = k.measured;
            }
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

/// A star stated brighter, wider or hotter than one of its mass and age.
struct Own {
    /// What was settled of it on the date its system was measured.
    shine: Shine,
    /// Of [`LIFE_FACTS`], in order: the value stated, and that over its own
    /// life line's at that date.
    said: Vec<(&'static str, f64, f64)>,
    /// It had died by then: what was stated is of its remnant.
    dead: bool,
}

/// How each stated star stands to its own life line, by what is on record of
/// it as of `events` (in order), leaving out what the ageing model wrote.
fn own_of(
    ch: &Chronicle,
    system: &Address,
    events: &[&Event],
    stars: &[Address],
) -> BTreeMap<Address, Own> {
    let mut out = BTreeMap::new();
    let Some(last) = events.iter().map(|e| e.body.activated_at).max() else {
        return out;
    };
    let mut before = facts_left_by(ch, system, |e| !is_ageing(e) && e.body.activated_at <= last);
    let unaged: Vec<&Event> = events.iter().copied().filter(|e| !is_ageing(e)).collect();
    let ranks = ranks_of(&unaged, stars);
    for star in stars {
        let mut up = Some(star.clone());
        let age_s = std::iter::from_fn(|| {
            let a = up.take()?;
            up = a.parent();
            Some(a)
        })
        .find_map(|a| value(before.get(&a)?, "system.age"));
        let Some(row) = before.get_mut(star) else {
            continue;
        };
        let shine = settle_one(row, &ranks[star]);
        if !shine.stated {
            continue;
        }
        let mass = value(row, "star.initial_mass").or_else(|| value(row, "body.mass"));
        let (Some(age_s), Some(mass), Some(m_sun)) =
            (age_s, mass, sse_physics::constant_or_base("M_sun"))
        else {
            continue;
        };
        let z = value(row, "star.metallicity_z").unwrap_or(crate::adopt::DEFAULT_Z);
        let fits = sse_formation::hurley::Fits::new(z);
        let Ok(line) = sse_formation::lifeline::LifeLine::new(&fits, mass / m_sun) else {
            continue;
        };
        let then = line.state_at(&fits, age_s / crate::clock::MYR_S);
        let said = LIFE_FACTS
            .iter()
            .filter_map(|(k, of, unit)| {
                let unit = unit.map_or(Some(1.0), sse_physics::constant_or_base)?;
                let (said, own) = (value(row, k)?, of(&then) * unit);
                (own > 0.0).then_some((*k, said, said / own))
            })
            .collect();
        out.insert(
            star.clone(),
            Own {
                shine,
                said,
                dead: then.phase.is_remnant(),
            },
        );
    }
    out
}

/// Whether a star has died: what is left of it is as wide and as hot as its
/// mass and time make it, whatever was stated of the star.
fn dead(phase: &str) -> bool {
    sse_formation::spectral::phase_of(phase).is_some_and(|p| p.is_remnant())
}

/// Put back what was stated of each star the ageing model has written since
/// (`events` in order): the model's value times the star's own share. Gives
/// what was settled of each such star on the date it was measured.
fn as_stated(
    facts: &mut Facts,
    ch: &Chronicle,
    system: &Address,
    events: &[&Event],
    stars: &[Address],
    sets: &Sets,
) -> Shines {
    let mut out = Shines::new();
    if !events.iter().any(|e| is_ageing(e)) {
        return out;
    }
    for (star, own) in own_of(ch, system, events, stars) {
        let Some(now) = facts.get_mut(&star) else {
            continue;
        };
        let over = matches!(now.get("star.phase"), Some(Value::Text(p)) if dead(p) && !own.dead);
        let mut shine = own.shine;
        for (k, said, share) in own.said {
            let aged = events
                .iter()
                .rfind(|e| {
                    let row = e.body.payload.set.get(&star);
                    row.is_some_and(|r| r.contains_key(k))
                })
                .is_some_and(|e| is_ageing(e));
            if !aged || sets.get(&star).is_some_and(|r| r.contains_key(k)) {
                continue;
            }
            if let Some(v) = value(now, k) {
                if !over {
                    now.insert(k.to_string(), f(v * share));
                }
                shine.measured.insert(k, said);
            }
        }
        out.insert(star, shine);
    }
    out
}

/// The ages of a look-ahead as its star is stated, for whoever is shown
/// them: the same star a kept one reads as.
pub(crate) fn of_ages(
    ages: &mut [sse_time::epoch::Snapshot],
    ch: &Chronicle,
    system: &Address,
    star: &str,
    time: &sse_time::epoch::TimeSettings,
) {
    let Ok(star) = star.parse::<Address>() else {
        return;
    };
    let events = events_of(ch, system, UniverseTime::seconds(i64::MAX));
    let mut own = own_of(ch, system, &events, std::slice::from_ref(&star));
    let Some(own) = own.remove(&star) else {
        return;
    };
    for s in ages.iter_mut().map(|a| &mut a.star) {
        if dead(&s.phase) && !own.dead {
            continue;
        }
        for (k, _, share) in &own.said {
            match *k {
                LIGHT => s.luminosity *= share,
                SIZE => s.radius_rsun *= share,
                _ => s.teff *= share,
            }
        }
        s.colour = sse_time::star::colour_name(&time.colours, s.teff);
        s.rgb = sse_time::star::blackbody_rgb(s.teff);
    }
}

/// The events up to a date that set anything of a system, in order.
fn events_of<'c>(ch: &'c Chronicle, system: &Address, at: UniverseTime) -> Vec<&'c Event> {
    let mut events: Vec<&Event> = ch
        .events()
        .iter()
        .filter(|e| {
            e.body.activated_at <= at && e.body.payload.set.keys().any(|a| system.contains(a))
        })
        .collect();
    events.order_by_key(|e| e.order_key());
    events
}

/// A row's value of a fact, where it is a number above nothing.
fn value(row: &BTreeMap<String, Value>, k: &str) -> Option<f64> {
    row.get(k)
        .and_then(as_f64)
        .filter(|x| x.is_finite() && *x > 0.0)
}

/// How well each star's facts are sourced.
type Ranks = BTreeMap<Address, BTreeMap<String, Rank>>;

/// Who set each star's light, size and heat last, of `events` in order.
fn ranks_of(events: &[&Event], stars: &[Address]) -> Ranks {
    let mut out: Ranks = stars.iter().map(|a| (a.clone(), BTreeMap::new())).collect();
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
    let num = |k: &str| value(row, k);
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
