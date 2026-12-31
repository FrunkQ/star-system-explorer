//! A fleet filled in orbit (MS2, handover/design/SSE4-mission-scenarios-design.md
//! section 5): what each ship must take on before it leaves, and how many
//! tanker flights keep the stores it drinks from never dry and never over full.
//!
//! The laws are blocks: the rocket law both ways (`sse.ship.mass_ratio`,
//! `sse.ship.stage_dv`) and what boils away (`sse.ship.boiled_away`). What is
//! here is bookkeeping: tanker loads in, ships' fuel out, in the order they
//! happen. Days count from the plan's own first day, so nothing here is a date.

use crate::sums::{mass_ratio, run, stage_dv};
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;

/// What a store loses to boiling over a time.
pub const BOILED_AWAY: &str = "sse.ship.boiled_away";
const DAY_S: f64 = sse_core::sheet::DAY;
const KG: f64 = 1_000.0;
/// The most ships, stores or tanker flights to one store a plan may ask for.
const MOST: usize = 5_000;

/// A landing: as it was flown, by the fuel it took with a load aboard (another
/// load is landed with the same push, so its fuel follows from the rocket
/// law), or by the push itself, where there is no air to help.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Landing {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub push_km_s: Option<f64>,
    #[serde(default)]
    pub fuel_t: f64,
    #[serde(default)]
    pub load_t: f64,
    /// Kept over for a poor day, as a share of the landing fuel.
    #[serde(default)]
    pub spare: f64,
}

/// A push it must still make after it has landed, and the load it makes it with.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Climb {
    pub push_km_s: f64,
    pub load_t: f64,
}

fn yes() -> f64 {
    1.0
}

/// Ships alike, leaving one after another.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fleet {
    pub count: f64,
    pub dry_t: f64,
    pub load_t: f64,
    pub exhaust_km_s: f64,
    /// The push that sends it on its way.
    pub push_km_s: f64,
    /// Course fixes on the way, as one push.
    #[serde(default)]
    pub fix_km_s: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub landing: Option<Landing>,
    /// Fuel it still has when it arrives, over what the landing takes.
    #[serde(default)]
    pub kept_t: f64,
    /// It climbs again on fuel it brought, kept over and above `kept_t`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub climb: Option<Climb>,
    /// What it pushes along and leaves behind before it lands.
    #[serde(default)]
    pub tows_t: f64,
    /// What its own tanks hold.
    pub tank_t: f64,
    /// When the first leaves, and how long after it each other one does.
    #[serde(default)]
    pub leaves_day: f64,
    #[serde(default = "yes")]
    pub every_days: f64,
}

/// The tanks in orbit and the tankers that fill them.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stores {
    /// The fewest stores to use; more are added when these would run over.
    pub count: f64,
    pub holds_t: f64,
    pub tanker_load_t: f64,
    /// Percent of what a store holds that boils away in a day.
    pub boils_pct_day: f64,
    /// Tankers fly from this day to this one, evenly.
    pub from_day: f64,
    pub to_day: f64,
    /// How long after launch a tanker's load is in the store.
    #[serde(default)]
    pub after_launch_days: f64,
    /// How long before it leaves a ship is filled, and the first of three or
    /// more at one store, which would run over if it waited.
    pub fill_days_before: f64,
    pub first_fill_days_before: f64,
}

/// What one ship takes on, and where it goes.
#[derive(Clone, Debug, Serialize)]
pub struct ShipNeed {
    pub need_t: f64,
    pub push_t: f64,
    pub fix_t: f64,
    pub landing_t: f64,
    pub climb_t: f64,
    /// It needs more than its own tanks hold.
    pub too_much: bool,
}

/// One tanker flight: the day it is launched and the store it fills.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct TankerFlight {
    pub day: f64,
    pub store: usize,
}

/// One ship filled: which (its fleet, and its place in it), at which store
/// and on what day.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct Filling {
    pub fleet: usize,
    pub ship: usize,
    pub store: usize,
    pub day: f64,
}

/// When everything in the plan happens, for whoever flies it.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Days {
    pub tankers: Vec<TankerFlight>,
    pub filled: Vec<Filling>,
    /// What boiled away in each store.
    pub boiled_t: Vec<f64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct FleetPlan {
    /// One row for each fleet asked, in its order.
    pub ships: Vec<ShipNeed>,
    pub poured_t: f64,
    pub landed_t: f64,
    pub ship_launches: usize,
    pub tankers: usize,
    pub stores: usize,
    pub taken_up_t: f64,
    pub boiled_t: f64,
    /// The most any store held.
    pub fullest_t: f64,
    /// Why the stores cannot be kept filled, when they cannot.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    /// The flights by day.
    #[serde(skip)]
    pub days: Days,
}

/// A ship due to leave: when, what it must take on, and which it is.
struct Leaving {
    day: f64,
    need_t: f64,
    fleet: usize,
    ship: usize,
}

fn fair(name: &str, x: f64, least: f64) -> Result<(), String> {
    if x.is_finite() && (least..=1.0e6).contains(&x) {
        Ok(())
    } else {
        Err(format!("{name} is {least} to 1000000, got {x}"))
    }
}

/// How many: a whole number, no more than [`MOST`].
fn whole(name: &str, x: f64) -> Result<usize, String> {
    fair(name, x, 0.0)?;
    let n = x.round() as usize;
    if n > MOST {
        return Err(format!("{name} is at most {MOST}, got {n}"));
    }
    Ok(n)
}

/// Propellant for a push, from the weight left after it.
fn burned(after_t: f64, push_km_s: f64, exhaust_km_s: f64) -> f64 {
    after_t * (mass_ratio(push_km_s * KG, exhaust_km_s * KG).0 - 1.0)
}

/// Work back from the landing to what a ship must hold as it leaves.
pub fn ship_need(f: &Fleet) -> Result<ShipNeed, String> {
    for (name, x, least) in [
        ("dry_t", f.dry_t, 0.001),
        ("load_t", f.load_t, 0.0),
        ("exhaust_km_s", f.exhaust_km_s, 0.001),
        ("push_km_s", f.push_km_s, 0.0),
        ("fix_km_s", f.fix_km_s, 0.0),
        ("kept_t", f.kept_t, 0.0),
        ("tows_t", f.tows_t, 0.0),
        ("tank_t", f.tank_t, 0.0),
    ] {
        fair(name, x, least)?;
    }
    let climb_t = match &f.climb {
        None => 0.0,
        Some(c) => {
            fair("climb push_km_s", c.push_km_s, 0.0)?;
            fair("climb load_t", c.load_t, 0.0)?;
            burned(f.dry_t + c.load_t + f.kept_t, c.push_km_s, f.exhaust_km_s)
        }
    };
    let landed = f.dry_t + f.load_t + f.kept_t + climb_t;
    let (landing_t, spare_t) = match &f.landing {
        None => (0.0, 0.0),
        Some(l) => {
            fair("landing fuel_t", l.fuel_t, 0.0)?;
            fair("landing load_t", l.load_t, 0.0)?;
            fair("landing spare", l.spare, 0.0)?;
            let flown = f.dry_t + l.load_t + l.spare * l.fuel_t;
            let v = f.exhaust_km_s * KG;
            let push = match l.push_km_s {
                Some(x) => {
                    fair("landing push_km_s", x, 0.0)?;
                    x * KG
                }
                None => stage_dv(v, flown + l.fuel_t, flown),
            };
            // The spare is weight it lands with, and is itself a share of the
            // fuel: fuel = (landed + spare * fuel) * over.
            let over = mass_ratio(push, v).0 - 1.0;
            let left = 1.0 - l.spare * over;
            if left <= 0.0 {
                return Err("so much is kept over that no landing fuel is enough".into());
            }
            let fuel = landed * over / left;
            (fuel, l.spare * fuel)
        }
    };
    let there = landed + landing_t + spare_t;
    let fix_t = burned(there, f.fix_km_s, f.exhaust_km_s);
    let push_t = burned(there + fix_t + f.tows_t, f.push_km_s, f.exhaust_km_s);
    let need_t = push_t + fix_t + landing_t + spare_t + f.kept_t + climb_t;
    if !need_t.is_finite() {
        return Err("no rocket with this exhaust can make that push".into());
    }
    Ok(ShipNeed {
        need_t,
        push_t,
        fix_t,
        landing_t,
        climb_t,
        too_much: need_t > f.tank_t,
    })
}

/// One store's book over the plan.
struct Book {
    least: f64,
    most: f64,
    boiled: f64,
}

fn book(s: &Stores, mut turns: Vec<(f64, f64)>) -> Book {
    turns.order_by(|a, b| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)));
    let mut b = Book {
        least: 0.0,
        most: 0.0,
        boiled: 0.0,
    };
    let (mut held, mut last) = (0.0f64, s.from_day);
    for (day, tonnes) in turns {
        let [gone] = run(
            BOILED_AWAY,
            &[
                held.max(0.0) * KG,
                s.boils_pct_day / 100.0,
                DAY_S,
                (day - last).max(0.0) * DAY_S,
            ],
        );
        let gone = gone / KG;
        held += tonnes - gone;
        b.boiled += gone;
        last = day;
        b.least = b.least.min(held);
        b.most = b.most.max(held);
    }
    b
}

struct Filled {
    most: f64,
    days: Days,
}

/// The fewest tanker flights that keep `k` stores from running dry. `drains`:
/// when each ship is filled and what it takes.
fn fill(s: &Stores, k: usize, ships: &[Leaving]) -> Result<Filled, String> {
    let mut filled = Vec::new();
    let drains: Vec<Vec<(f64, f64)>> = (0..k)
        .map(|i| {
            let mine: Vec<_> = ships.iter().skip(i).step_by(k).collect();
            let many = mine.len() > 2;
            mine.iter()
                .enumerate()
                .map(|(j, l)| {
                    let before = if many && j == 0 {
                        s.first_fill_days_before
                    } else {
                        s.fill_days_before
                    };
                    let day = l.day - before;
                    filled.push(Filling {
                        fleet: l.fleet,
                        ship: l.ship,
                        store: i,
                        day,
                    });
                    (day, l.need_t)
                })
                .collect()
        })
        .collect();
    let mut loads: Vec<usize> = drains
        .iter()
        .map(|d| (d.iter().map(|x| x.1).sum::<f64>() / s.tanker_load_t).ceil() as usize)
        .collect();
    loop {
        if loads.iter().any(|n| *n > MOST) {
            return Err(
                "It boils away as fast as the tankers bring it, so the stores never fill.".into(),
            );
        }
        // Each store's flights are spread evenly, and the stores take turns.
        let mut turns: Vec<(f64, usize)> = loads
            .iter()
            .enumerate()
            .flat_map(|(i, n)| (0..*n).map(move |j| (j as f64 / *n as f64, i)))
            .collect();
        turns.order_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        let every = (s.to_day - s.from_day) / turns.len().max(1) as f64;
        let mut at: Vec<Vec<(f64, f64)>> = drains
            .iter()
            .map(|d| d.iter().map(|(t, x)| (*t, -x)).collect())
            .collect();
        let tankers: Vec<TankerFlight> = turns
            .iter()
            .enumerate()
            .map(|(j, (_, i))| TankerFlight {
                day: s.from_day + j as f64 * every,
                store: *i,
            })
            .collect();
        for t in &tankers {
            at[t.store].push((t.day + s.after_launch_days, s.tanker_load_t));
        }
        let books: Vec<Book> = at.into_iter().map(|t| book(s, t)).collect();
        if books.iter().any(|b| !b.least.is_finite()) {
            return Err("What boils away could not be worked out.".into());
        }
        if books.iter().all(|b| b.least >= 0.0) {
            return Ok(Filled {
                most: books.iter().map(|b| b.most).fold(0.0, f64::max),
                days: Days {
                    tankers,
                    filled,
                    boiled_t: books.iter().map(|b| b.boiled).collect(),
                },
            });
        }
        for (n, b) in loads.iter_mut().zip(&books) {
            *n += usize::from(b.least < 0.0);
        }
    }
}

/// Work a step of a plan out: every ship's fuel, then the tankers and stores
/// that bring it. With no stores the ships are filled where they stand.
pub fn plan(fleets: &[Fleet], stores: Option<&Stores>) -> Result<FleetPlan, String> {
    let ships: Vec<ShipNeed> = fleets.iter().map(ship_need).collect::<Result<_, _>>()?;
    let mut leaving = Vec::new();
    let mut landed_t = 0.0;
    for (fleet, (f, s)) in fleets.iter().zip(&ships).enumerate() {
        fair("leaves_day", f.leaves_day, 0.0)?;
        fair("every_days", f.every_days, 0.0)?;
        let n = whole("count", f.count)?;
        landed_t += n as f64 * f.load_t;
        leaving.extend((0..n).map(|ship| Leaving {
            day: f.leaves_day + ship as f64 * f.every_days,
            need_t: s.need_t,
            fleet,
            ship,
        }));
    }
    if leaving.len() > MOST {
        return Err(format!("a plan sends at most {MOST} ships"));
    }
    leaving.order_by(|a, b| a.day.total_cmp(&b.day));
    let mut out = FleetPlan {
        ships,
        poured_t: leaving.iter().map(|x| x.need_t).sum(),
        landed_t,
        ship_launches: leaving.len(),
        tankers: 0,
        stores: 0,
        taken_up_t: 0.0,
        boiled_t: 0.0,
        fullest_t: 0.0,
        why: None,
        days: Days::default(),
    };
    // A ship that takes nothing on asks nothing of the stores.
    leaving.retain(|x| x.need_t > 0.0);
    let Some(s) = stores.filter(|_| !leaving.is_empty()) else {
        return Ok(out);
    };
    for (name, x, least) in [
        ("holds_t", s.holds_t, 0.001),
        ("tanker_load_t", s.tanker_load_t, 0.001),
        ("from_day", s.from_day, 0.0),
        ("to_day", s.to_day, 0.0),
        ("after_launch_days", s.after_launch_days, 0.0),
        ("fill_days_before", s.fill_days_before, 0.0),
        ("first_fill_days_before", s.first_fill_days_before, 0.0),
    ] {
        fair(name, x, least)?;
    }
    if !(0.0..100.0).contains(&s.boils_pct_day) {
        return Err(format!(
            "boils_pct_day is 0 to under 100, got {}",
            s.boils_pct_day
        ));
    }
    if s.to_day <= s.from_day {
        return Err("tankers stop flying after they start: to_day is past from_day".into());
    }
    // More stores until none would run over; one for each ship is the most
    // that can help.
    let asked = whole("stores count", s.count)?.max(1);
    let most = asked.max(leaving.len());
    let mut k = asked.min(leaving.len());
    loop {
        match fill(s, k, &leaving) {
            Ok(f) if f.most <= s.holds_t || k == most => {
                out.tankers = f.days.tankers.len();
                out.stores = k.max(asked);
                out.taken_up_t = out.tankers as f64 * s.tanker_load_t;
                out.boiled_t = f.days.boiled_t.iter().sum();
                out.fullest_t = f.most;
                if f.most > s.holds_t {
                    out.why = Some(format!(
                        "One ship needs more than a store holds, {:.0} t.",
                        s.holds_t
                    ));
                }
                out.days = f.days;
                return Ok(out);
            }
            Ok(_) => k += 1,
            Err(why) => {
                out.stores = asked;
                out.why = Some(why);
                return Ok(out);
            }
        }
    }
}
