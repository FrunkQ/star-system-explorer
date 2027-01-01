//! `can_fly` (TV14, ship flight design section 10): the verdict the ship
//! builder's plain spec and "What can it do?" ask, and the place picker's
//! reachability (TV20). It runs the same planner the flight computer flies
//! (the in-system voyage finder, NAV's courses) and the same checks a ship
//! at a world gets (`entry::at_world`: aerocapture, entry, landing under
//! power, take-off) on the ship's own numbers, stop by stop with the tanks
//! carried on, and answers yes, yes at a cost, or no, with margins and the
//! first thing that fails, in words. Nothing is refused: a no says what
//! fails and what would make it pass, and the GM may still send the ship.
//!
//! What it reads from the ship is the one list of design section 10A; a fact
//! the ship does not give is named in `missing`, never guessed silently.

use crate::entry::{at_world, hohmann_arrival, Check};
use crate::insystem::plan_in_system;
use crate::voyage::{Goal, Minimise, Options};
use crate::{NavSettings, NavSystem, Ship};
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;
use std::collections::BTreeMap;

const DAY_S: f64 = sse_core::sheet::DAY;

/// What to do on arrival at a stop (design 8A).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Aim {
    #[default]
    Hold,
    Dock,
    Land,
    FlyPast,
}

/// One stop of an itinerary: a body (address or name) or a belt, and the aim there.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stop {
    pub to: String,
    #[serde(default)]
    pub aim: Aim,
    /// Fill the tanks here before going on (RF3).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub refuel: bool,
    /// Only where it can: a stop with nothing to burn is flown past the pump, not refused.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub if_can: bool,
    /// How much to have aboard on leaving, tonnes; full tanks unless given.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aboard_t: Option<f64>,
    /// Stores to make up here (RF3), kilograms wanted by what they are in
    /// plain words ("water"): short of any is said, and stops nothing.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub stores: BTreeMap<String, f64>,
}

/// One store made up at a stop: how much, and what it took from the world.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Stored {
    pub kg: f64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub takes: Vec<crate::refuel::Take>,
}

/// One thing that fails, in words, with what would make it pass.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Fail {
    /// The stop it fails at (0 is the first).
    pub stop: usize,
    /// reach, land, take_off, refuel.
    pub what: String,
    pub words: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub would_pass: Vec<String>,
}

/// How one stop goes.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct StopVerdict {
    pub to: String,
    pub name: String,
    pub aim: Aim,
    /// yes, cost, no, or not_tried (an earlier stop failed).
    pub can: String,
    pub words: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub days: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refuels: Option<usize>,
    /// Propellant and Δv left after this stop (its landing included).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub propellant_left_t: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dv_left_m_s: Option<f64>,
    /// The tanks filled at this stop (RF3): how, how much is aboard after, and what it took.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refuel: Option<crate::refuel::Fill>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub stores: BTreeMap<String, Stored>,
    /// The world it takes them from, by address.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub world: Option<String>,
    /// The crew's radiation dose on the way to this stop, mSv (cosmic rays,
    /// storms and the belts crossed, as the course gives it).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dose_msv: Option<f64>,
    /// The landing or take-off check that decided the stop, as `ship_at_world` gives it.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub checks: Vec<Check>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Verdict {
    /// yes, cost (it can, with a margin under the ship's reserve or a risky step), or no.
    pub can: String,
    /// The answer in one line: the first thing that fails, or what it reaches and with how much left.
    pub words: String,
    pub stops: Vec<StopVerdict>,
    /// Every failure, worst first (a stop not reached before a landing refused, earlier stops first).
    pub fails: Vec<Fail>,
    /// The facts the journey reads that the ship does not give (design 10A), each said with what was done instead.
    pub missing: Vec<String>,
    pub dv_full_m_s: f64,
}

/// A check's reason in words (its title is `words`, the reasons are `why`).
pub(crate) fn reason(c: &Check) -> String {
    if c.why.is_empty() {
        c.words.to_lowercase()
    } else {
        c.why.join("; ")
    }
}

fn rank(v: &str) -> u8 {
    match v {
        "safe" => 0,
        "risky" => 1,
        "dangerous" => 2,
        _ => 3,
    }
}

/// The best way down at a world from the checks: entry, a runway landing or a
/// powered landing, the safest first, and among equals the one that spends
/// no propellant.
pub(crate) fn best_landing(checks: &[Check]) -> Option<&Check> {
    checks
        .iter()
        .filter(|c| {
            matches!(
                c.id.as_str(),
                "entry" | "runway-landing" | "powered-landing"
            )
        })
        .min_by_key(|c| (rank(&c.verdict), u8::from(c.id == "powered-landing")))
}

/// The verdict for `ship` flying `stops` in order from `from`, leaving at `t0_s`.
pub fn can_fly(
    s: &NavSettings,
    sys: &NavSystem,
    ship: &Ship,
    from: &str,
    stops: &[Stop],
    t0_s: f64,
) -> Verdict {
    let mut ship = ship.clone();
    let dv_full = {
        let mut full = ship.clone();
        full.propellant_t = None;
        full.dv_m_s()
    };
    let mut missing = vec![];
    if ship.structure_g.is_none() {
        missing.push("no structure limit given (most g the frame bears): hard burns and standing on the ground are not checked against the frame".to_string());
    }
    missing.push(format!(
        "no crew fittings given (seats, couches): the crew's limit is the ship's own {} g",
        ship.g_limit
    ));
    let mut out: Vec<StopVerdict> = vec![];
    let mut fails: Vec<Fail> = vec![];
    let mut cur = from.to_string();
    let mut t = t0_s;
    let mut landed = false;
    let mut stopped = false;
    let mut costly = false;
    // What the stores have had made up so far on this trip.
    let mut made_up: BTreeMap<String, f64> = BTreeMap::new();
    let o = Options {
        minimise: Minimise::Fuel,
        gambles: false,
        settings: s.voyage.clone(),
    };
    for (i, st) in stops.iter().enumerate() {
        let name = sys.body(&st.to).map_or(st.to.clone(), |b| b.name.clone());
        let mut v = StopVerdict {
            to: st.to.clone(),
            name: name.clone(),
            aim: st.aim,
            can: "not_tried".into(),
            words: "not tried: an earlier stop fails".into(),
            days: None,
            refuels: None,
            propellant_left_t: None,
            dv_left_m_s: None,
            refuel: None,
            stores: BTreeMap::new(),
            world: None,
            dose_msv: None,
            checks: vec![],
        };
        if stopped {
            out.push(v);
            continue;
        }
        let mut can = "yes";
        let mut notes: Vec<String> = vec![];
        // Leaving the ground first, where the last stop landed.
        if landed {
            if let Some(b) = sys.body(&cur) {
                let w = at_world(
                    &s.entry,
                    &s.descent,
                    &ship,
                    b,
                    b.air.as_ref(),
                    0.0,
                    String::new(),
                );
                if let Some(c) = w.checks.iter().find(|c| c.id == "take-off") {
                    if rank(&c.verdict) >= 2 {
                        fails.push(Fail {
                            stop: i,
                            what: "take_off".into(),
                            words: format!("cannot lift off from {}: {}", b.name, reason(c)),
                            would_pass: c.would_pass.clone(),
                        });
                        v.can = "no".into();
                        v.words = fails.last().expect("pushed").words.clone();
                        v.checks.push(c.clone());
                        out.push(v);
                        stopped = true;
                        continue;
                    }
                    if c.verdict == "risky" {
                        can = "cost";
                        notes.push(format!("lifts off from {} at a risk", b.name));
                    }
                    let used = c.figures.get("propellant_t").copied().unwrap_or(0.0);
                    ship.propellant_t = Some((ship.propellant() - used).max(0.0));
                    v.checks.push(c.clone());
                }
            }
            landed = false;
        }
        let goal = Goal::To(st.to.clone());
        let (v_inf, days) = match plan_in_system(s, sys, &ship, &cur, &goal, t, &o) {
            Err(why) => {
                fails.push(Fail {
                    stop: i,
                    what: "reach".into(),
                    words: format!(
                        "cannot reach {name}: {}",
                        why.first()
                            .cloned()
                            .unwrap_or_else(|| "no course found".into())
                    ),
                    would_pass: why.iter().skip(1).cloned().collect(),
                });
                v.can = "no".into();
                v.words = fails.last().expect("pushed").words.clone();
                out.push(v);
                stopped = true;
                continue;
            }
            Ok((voy, _)) => {
                let last = voy.legs.last();
                ship.propellant_t = last.map(|l| l.propellant_left_t).or(ship.propellant_t);
                v.refuels = Some(voy.refuels);
                let doses: Vec<f64> = voy.legs.iter().filter_map(|l| l.dose_msv).collect();
                v.dose_msv = (!doses.is_empty()).then(|| doses.iter().sum());
                v.days = Some(voy.home_days);
                t += voy.home_days * DAY_S;
                let v_inf = last.and_then(|l| {
                    l.arrive_v_inf_m_s
                        .or_else(|| (l.course.as_deref() == Some("torch")).then_some(0.0))
                });
                (v_inf, voy.home_days)
            }
        };
        match st.aim {
            Aim::Land => match sys.body(&st.to) {
                None => {
                    fails.push(Fail {
                        stop: i,
                        what: "land".into(),
                        words: format!(
                            "cannot land at {name}: there is no ground there to land on"
                        ),
                        would_pass: vec![],
                    });
                    can = "no";
                }
                Some(b) => {
                    let (vi, why) = match v_inf {
                        Some(x) => (x, "arriving on this voyage's last leg".to_string()),
                        None => hohmann_arrival(sys, b),
                    };
                    let w = at_world(&s.entry, &s.descent, &ship, b, b.air.as_ref(), vi, why);
                    match best_landing(&w.checks) {
                        Some(c) if rank(&c.verdict) <= 1 => {
                            if c.verdict == "risky" {
                                can = "cost";
                                notes.push(format!("lands at a risk: {}", reason(c)));
                            }
                            if c.id == "powered-landing" {
                                let used = c.figures.get("propellant_t").copied().unwrap_or(0.0);
                                ship.propellant_t = Some((ship.propellant() - used).max(0.0));
                            }
                            v.checks.push(c.clone());
                            landed = true;
                        }
                        best => {
                            let (words, pass) = match best {
                                Some(c) => (reason(c), c.would_pass.clone()),
                                None => (
                                    w.checks
                                        .iter()
                                        .find(|c| c.id == "entry")
                                        .map_or("no way down".into(), reason),
                                    vec![],
                                ),
                            };
                            fails.push(Fail {
                                stop: i,
                                what: "land".into(),
                                words: format!("cannot land at {name}: {words}"),
                                would_pass: pass,
                            });
                            if let Some(c) = best {
                                v.checks.push(c.clone());
                            }
                            can = "no";
                        }
                    }
                }
            },
            Aim::Dock => notes.push(
                "docking reach and attitude are not checked yet: priced as holding beside the port"
                    .into(),
            ),
            Aim::FlyPast => notes.push(
                "priced as a hold until passes are priced (TV15): a fly-past needs less".into(),
            ),
            Aim::Hold => {}
        }
        let dv_left = ship.dv_m_s();
        v.propellant_left_t = Some(ship.propellant());
        v.dv_left_m_s = Some(dv_left);
        if can == "yes" && dv_full.is_finite() && dv_full > 0.0 && dv_left < ship.reserve * dv_full
        {
            can = "cost";
            notes.push("arrives inside the ship's kept-back reserve".into());
        }
        if can == "no" {
            v.words = fails.last().expect("pushed").words.clone();
            stopped = true;
        } else {
            let share = if dv_full.is_finite() && dv_full > 0.0 {
                format!("{:.0}% of its Δv left", 100.0 * dv_left / dv_full)
            } else {
                "no reaction mass spent (a sail)".into()
            };
            let done = match st.aim {
                Aim::Land => "lands on",
                Aim::Dock => "docks at",
                Aim::FlyPast => "flies past",
                Aim::Hold => "reaches",
            };
            v.words = format!("{done} {name} in {:.0} days with {share}", days);
            if !notes.is_empty() {
                v.words = format!("{}; {}", v.words, notes.join("; "));
            }
            if can == "cost" {
                costly = true;
            }
        }
        if can != "no" && st.refuel {
            let places = crate::insystem::places_with(sys, &s.voyage.in_system, &[&st.to]);
            let id = sys
                .body(&st.to)
                .map_or(st.to.clone(), |b| b.address.clone());
            let here = places.iter().find(|p| p.id == id || p.name == id);
            let rules = &s.voyage.refuel;
            v.world = here.map(|p| p.id.clone());
            let fill = here.map(|p| rules.fill_at(&ship, p, st.aboard_t.map(|t| 1000.0 * t)));
            use crate::refuel::Answer;
            // Nothing to fill: only the stores may want making up.
            let full = ship.propellant() >= ship.wet_t - ship.dry_t;
            match fill {
                _ if full => {}
                Some(f) if matches!(f.answer, Answer::Yes | Answer::Some) => {
                    ship.propellant_t = Some(f.most_kg / 1000.0);
                    v.words = format!("{}; refuels there from {}", v.words, f.words);
                    if f.answer == Answer::Some {
                        v.words = format!("{}, with too little there for full tanks", v.words);
                        can = "cost";
                        costly = true;
                    }
                    v.refuel = Some(f);
                }
                _ if st.if_can => {}
                other => {
                    let why = match &other {
                        Some(f) if f.words.starts_with("needs ") => format!("the ship {}", f.words),
                        Some(f) if f.words.starts_with("has no ") => format!("it {}", f.words),
                        Some(f) => f.words.clone(),
                        None => "nothing is known of it".into(),
                    };
                    fails.push(Fail {
                        stop: i,
                        what: "refuel".into(),
                        words: format!("cannot refuel at {name}: {why}"),
                        would_pass: vec![],
                    });
                    v.words = fails.last().expect("pushed").words.clone();
                    v.refuel = other;
                    can = "no";
                    stopped = true;
                }
            }
            let sheet = crate::mix::sheet();
            let mut none = vec![];
            for (what, want) in st.stores.iter().filter(|_| can != "no") {
                let left = want - made_up.get(what).copied().unwrap_or(0.0);
                if left <= 0.0 {
                    continue;
                }
                let sold = here.is_some_and(|p| {
                    p.fuel
                        .iter()
                        .any(|e| rules.usable_way(&ship, e) && rules.gives(e).contains(what))
                });
                let takes = match (
                    here.and_then(|p| p.sources.as_ref()),
                    crate::refuel::parts(&sheet, what).as_deref(),
                ) {
                    (Some(at), Some([(id, _)])) => rules.draw(&ship, at, id, left),
                    _ => vec![],
                };
                let kg = if takes.is_empty() && sold {
                    left
                } else {
                    takes.iter().map(|k| k.kg).sum()
                };
                if kg > 0.0 {
                    *made_up.entry(what.clone()).or_insert(0.0) += kg;
                    v.stores.insert(what.clone(), Stored { kg, takes });
                } else {
                    none.push(what.clone());
                }
            }
            if !v.stores.is_empty() {
                let got: Vec<String> = v.stores.keys().cloned().collect();
                v.words = format!("{}; makes up its {}", v.words, got.join(" and "));
            }
            // Only a stop that takes something on takes the time.
            if v.refuel.as_ref().is_some_and(|_| can != "no") || !v.stores.is_empty() {
                t += s.voyage.refuel_days * DAY_S;
            }
            if !none.is_empty() && !st.if_can {
                v.words = format!("{}; no {} to be had there", v.words, none.join(" or "));
            }
        }
        v.can = can.into();
        cur = st.to.clone();
        out.push(v);
    }
    // Worst first: the earliest stop that fails decides; within a stop, not reaching it before not landing.
    fails.order_by_key(|f| {
        (
            f.stop,
            match f.what.as_str() {
                "take_off" => 0,
                "reach" => 1,
                _ => 2,
            },
        )
    });
    let can = if !fails.is_empty() {
        "no"
    } else if costly {
        "cost"
    } else {
        "yes"
    };
    let words = match fails.first() {
        Some(f) => f.words.clone(),
        None => out
            .iter()
            .map(|s| s.words.clone())
            .collect::<Vec<_>>()
            .join("; then "),
    };
    if stops.is_empty() {
        missing.push("no stops given".into());
    }
    Verdict {
        can: can.into(),
        words,
        stops: out,
        fails,
        missing,
        dv_full_m_s: dv_full,
    }
}

#[cfg(test)]
#[path = "canfly_tests.rs"]
mod canfly_tests;
