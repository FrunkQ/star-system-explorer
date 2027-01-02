//! FU1: how much propellant to load for one hard burn off a surface or down to one.
//!
//! Too little and it does not get there. Each tonne more is a tonne to lift or to stop as well, so past some load the
//! extra is burned carrying itself, and past another the craft cannot hold itself up. Nothing here is a law of its own:
//! the same flight is planned again at each load by the code that flies it ([`crate::ascent`], [`crate::descent`]), and
//! the loads worth naming are read off the answers. Nothing is random either, so the same ask gives the same curve.
//!
//! Loads that work need not be one unbroken range, so the whole range is looked at first, and only the gaps beside what
//! is named are then halved.

use crate::ascent::Rocket;
use crate::descent::Lander;
use serde::{Deserialize, Serialize};

/// How closely loads are looked at (`nav.fuelling`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FuellingPack {
    /// Shares of the most it could hold, flown first.
    pub shares: Vec<f64>,
    /// How near a named load is found, as a share of itself.
    pub near: f64,
    /// The same for the load that leaves most: the curve is flat there.
    pub near_most_left: f64,
    /// Shares of full push a landing is planned on; the one that leaves most is kept. A light craft on all its engines
    /// is too strong to set down gently.
    pub pushes: Vec<f64>,
}

/// One load, flown.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Flown {
    pub load_kg: f64,
    pub ok: bool,
    /// How it ended, in the flight's own word.
    pub ends: String,
    /// How it slowed down, where there is more than one way (`engines-from-orbit`: too heavy to leave it to the air).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub how: Option<String>,
    pub used_kg: f64,
    /// Left at the end: nothing where it does not get there.
    pub left_kg: f64,
    /// Share of its full push it was flown on.
    #[serde(default = "full", skip_serializing_if = "is_full")]
    pub push: f64,
    /// Why not, where it does not get there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}
fn full() -> f64 {
    1.0
}
fn is_full(x: &f64) -> bool {
    *x == 1.0
}

/// What is asked of a sweep.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ask {
    /// The most it could have aboard, kg: what it holds now where it cannot fill up (default its full tanks).
    #[serde(default)]
    pub most_kg: Option<f64>,
    /// Share of the load to be left at the end (default none; the kernel's ask fills in the pack's `nav.hop.reserve`).
    #[serde(default)]
    pub reserve: Option<f64>,
    /// And no less than this, kg: what the next burn takes.
    #[serde(default)]
    pub leave_kg: Option<f64>,
    /// Loads flown already, as an earlier answer gave them: the sweep goes on from there.
    #[serde(default)]
    pub flown: Vec<Flown>,
    /// No more flights than this in one answer (default: to the end).
    #[serde(default)]
    pub flights: Option<usize>,
}

/// The loads, and the ones worth naming (each an index of `flown`).
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Loads {
    pub flown: Vec<Flown>,
    pub most_kg: f64,
    pub reserve: f64,
    pub leave_kg: f64,
    /// Nothing more to fly.
    pub done: bool,
    /// It gets there and burns nothing: there is no load to choose.
    pub burns_nothing: bool,
    /// The lightest that gets there, with nothing to spare.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub least: Option<usize>,
    /// The lightest that gets there and leaves what was asked.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fill: Option<usize>,
    /// The one that leaves most: a tonne more than this leaves less.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub most_left: Option<usize>,
    /// The heaviest that gets there.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heaviest: Option<usize>,
}

struct Want {
    reserve: f64,
    leave_kg: f64,
}
impl Want {
    // plumbing: what is left against what was asked to be
    fn met(&self, f: &Flown) -> bool {
        f.ok && f.left_kg >= (self.reserve * f.load_kg).max(self.leave_kg)
    }
}

fn first(f: &[Flown], is: impl Fn(&Flown) -> bool) -> Option<usize> {
    f.iter().position(is)
}
fn most_left(f: &[Flown]) -> Option<usize> {
    (0..f.len())
        .filter(|&i| f[i].ok)
        .reduce(|a, b| if f[b].left_kg > f[a].left_kg { b } else { a })
}

/// The loads to fly next, lightest first; none when every named load is found as nearly as asked.
// plumbing: halving the gaps beside the loads that are named
fn next(p: &FuellingPack, flown: &[Flown], most_kg: f64, want: &Want) -> Vec<f64> {
    let have = |kg: f64| {
        flown
            .iter()
            .any(|f| (f.load_kg - kg).abs() <= 1e-6 * most_kg)
    };
    let grid: Vec<f64> = p
        .shares
        .iter()
        .map(|s| s * most_kg)
        .filter(|kg| !have(*kg))
        .collect();
    if !grid.is_empty() {
        return grid;
    }
    let mut out: Vec<f64> = vec![];
    // Between the load at `i` and the one before it or after it.
    let mut halve = |i: usize, up: bool, near: f64| {
        let a = flown[i].load_kg;
        let b = match (up, i) {
            (true, _) => match flown.get(i + 1) {
                Some(f) => f.load_kg,
                None => return,
            },
            (false, 0) => 0.0,
            (false, _) => flown[i - 1].load_kg,
        };
        if (a - b).abs() > near * a {
            out.push(0.5 * (a + b));
        }
    };
    let gets = |f: &Flown| f.ok;
    if let Some(i) = first(flown, gets) {
        if flown[i].used_kg > 0.0 {
            halve(i, false, p.near);
        }
    }
    if let Some(i) = first(flown, |f| want.met(f)) {
        halve(i, false, p.near);
    }
    if let Some(i) = flown.iter().rposition(gets) {
        halve(i, true, p.near);
    }
    if let Some(i) = most_left(flown) {
        halve(i, false, p.near_most_left);
        halve(i, true, p.near_most_left);
    }
    out.sort_by(f64::total_cmp);
    out.dedup();
    out
}

/// Fly the range of loads, `fly` one at a time.
// plumbing: a search: each load flown by the code that flies it, and the answers put in order
pub fn sweep(
    p: &FuellingPack,
    ask: &Ask,
    tanks_kg: f64,
    fly: &mut dyn FnMut(f64) -> Result<Flown, String>,
) -> Result<Loads, String> {
    let most_kg = ask.most_kg.unwrap_or(tanks_kg);
    if !(most_kg.is_finite() && most_kg >= 0.0) {
        return Err("most_kg is zero or more".into());
    }
    let want = Want {
        reserve: ask.reserve.unwrap_or(0.0).clamp(0.0, 0.99),
        leave_kg: ask.leave_kg.unwrap_or(0.0).max(0.0),
    };
    let mut flown = ask.flown.clone();
    if flown.iter().any(|f| !f.load_kg.is_finite()) {
        return Err("a flown load is a number of kilograms".into());
    }
    flown.sort_by(|a, b| a.load_kg.total_cmp(&b.load_kg));
    let mut room = ask.flights.unwrap_or(usize::MAX).max(1);
    let done = loop {
        // With nothing to burn there is one way it can go.
        let todo = if most_kg > 0.0 {
            next(p, &flown, most_kg, &want)
        } else if flown.is_empty() {
            vec![0.0]
        } else {
            vec![]
        };
        if todo.is_empty() {
            break true;
        }
        if room == 0 {
            break false;
        }
        for kg in todo.into_iter().take(room) {
            room -= 1;
            flown.push(fly(kg)?);
        }
        flown.sort_by(|a, b| a.load_kg.total_cmp(&b.load_kg));
    };
    let least = first(&flown, |f| f.ok);
    Ok(Loads {
        burns_nothing: least.is_some() && flown.iter().filter(|f| f.ok).all(|f| f.used_kg <= 0.0),
        fill: first(&flown, |f| want.met(f)),
        most_left: most_left(&flown),
        heaviest: flown.iter().rposition(|f| f.ok),
        least,
        flown,
        most_kg,
        reserve: want.reserve,
        leave_kg: want.leave_kg,
        done,
    })
}

impl Rocket {
    /// All the propellant it is given, kg.
    // plumbing: a total
    pub fn propellant_kg(&self) -> f64 {
        self.stages.iter().map(|s| s.propellant_kg).sum()
    }
    /// The same rocket with `kg` aboard, every stage filled to the same share (fudge register F-FU1-stages-alike), and
    /// never less than a stage keeps back to come home on.
    // plumbing: one share of each tank
    pub fn loaded(&self, kg: f64) -> Rocket {
        let share = kg / self.propellant_kg().max(1e-9);
        let mut r = self.clone();
        for s in &mut r.stages {
            s.propellant_kg = (share * s.propellant_kg).max(s.keep_kg);
        }
        r
    }
}

impl Lander {
    /// The same craft with `kg` aboard, and its engines held to a share of their push.
    // plumbing: its dry weight and the load; less push burns as much less
    pub fn loaded(&self, kg: f64, push: f64) -> Lander {
        let mut v = self.clone();
        if let Some(e) = v.engine.as_mut() {
            v.mass_kg += kg - e.propellant_kg;
            e.propellant_kg = kg;
            e.thrust_n *= push;
            e.vacuum_thrust_n = e.vacuum_thrust_n.map(|n| n * push);
        }
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pack() -> FuellingPack {
        crate::scenario::settings().fuelling
    }
    fn tenth() -> Ask {
        Ask {
            reserve: Some(0.1),
            ..Ask::default()
        }
    }
    /// A craft that burns 20 t and a quarter of what it carries, and is too heavy past 300 t.
    fn toy(kg: f64) -> Result<Flown, String> {
        let t = kg / 1000.0;
        let used = 20.0 + 0.25 * t + 0.001 * t * t;
        let ok = used <= t && t <= 300.0;
        Ok(Flown {
            load_kg: kg,
            ok,
            ends: if ok { "landed" } else { "crash" }.into(),
            used_kg: 1000.0 * used.min(t),
            left_kg: if ok { kg - 1000.0 * used } else { 0.0 },
            push: 1.0,
            how: None,
            why: None,
        })
    }

    #[test]
    fn the_named_loads_are_where_the_sum_puts_them() {
        let r = sweep(&pack(), &tenth(), 400_000.0, &mut toy).unwrap();
        let at = |i: Option<usize>| r.flown[i.unwrap()].load_kg / 1000.0;
        // 20 + 0.25 t + 0.001 t² = t, and = 0.9 t.
        assert!((at(r.least) - 27.70).abs() < 0.6, "{}", at(r.least));
        assert!((at(r.fill) - 32.38).abs() < 0.7, "{}", at(r.fill));
        // The slope is a quarter and 0.002 t: still gaining at 300 t, where it gets too heavy.
        assert!((at(r.heaviest) - 300.0).abs() < 6.5, "{}", at(r.heaviest));
        assert_eq!(r.most_left, r.heaviest);
        assert!(r.done && !r.burns_nothing);
        assert!(r.flown.len() < 45, "{}", r.flown.len());
    }

    #[test]
    fn a_sweep_in_parts_is_the_sweep_in_one() {
        let whole = sweep(&pack(), &tenth(), 400_000.0, &mut toy).unwrap();
        let mut ask = Ask {
            flights: Some(4),
            ..tenth()
        };
        for _ in 0..40 {
            let r = sweep(&pack(), &ask, 400_000.0, &mut toy).unwrap();
            if r.done {
                let at = |r: &Loads, i: Option<usize>| r.flown[i.unwrap()].load_kg;
                for (a, b) in [(r.least, whole.least), (r.fill, whole.fill)] {
                    let (a, b) = (at(&r, a), at(&whole, b));
                    assert!((a - b).abs() < 0.03 * b, "{a} {b}");
                }
                return;
            }
            assert!(r.flown.len() <= ask.flown.len() + 4);
            ask.flown = r.flown;
        }
        panic!("never done");
    }

    #[test]
    fn what_the_next_burn_takes_is_left_over() {
        let ask = Ask {
            leave_kg: Some(100_000.0),
            ..tenth()
        };
        let r = sweep(&pack(), &ask, 400_000.0, &mut toy).unwrap();
        let f = &r.flown[r.fill.unwrap()];
        // 0.75 t - 0.001 t² = 120.
        assert!((f.load_kg / 1000.0 - 231.4).abs() < 5.0, "{f:?}");
    }

    #[test]
    fn with_nothing_to_burn_there_is_nothing_to_choose() {
        let glide = |kg: f64| {
            Ok(Flown {
                used_kg: 0.0,
                left_kg: kg,
                ok: true,
                ..toy(kg)?
            })
        };
        let r = sweep(&pack(), &tenth(), 0.0, &mut { glide }).unwrap();
        assert!(r.burns_nothing && r.flown.len() == 1);
    }
}
