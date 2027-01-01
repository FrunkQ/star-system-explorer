//! A dive (DV1): from a parking orbit down through a deep air to a level in
//! it, a stop there on a station or on the ship's own engines, and the climb
//! back. Nothing here is a flight of its own: the way down is
//! [`crate::descent::plan_down`] with the level as its ground, the way up is
//! [`crate::ascent::ascend`] from there, and the two join the parking orbit by
//! the transfer every course uses. Any ship, any world with air, any level.
//!
//! A hull pressed harder than it is built for is a warning and never a no
//! (Alex, 1 Jan 2027): losing a ship is the GM's to decide.

use crate::ascent::{ascend, AirAt, Ascent, AscentPack, Engines, Rocket, Site, Stage};
use crate::breakup::Squeeze;
use crate::descent::{
    descend, hazards, level, plan_down, Descent, DescentOutcome, DescentPack, EntryState, Hazard,
    Lander,
};
use crate::figures::Stands;
use crate::landing::Craft;
use crate::{courses::hohmann_dv, sums, G0};
use serde::Serialize;
use sse_core::math as m;

/// The world and the level in its air, as a dive reads them.
pub struct Deep<'a> {
    pub name: String,
    pub gm: f64,
    /// Where heights are measured from, m from the centre.
    pub radius_m: f64,
    /// How fast the air there turns with the world along the way in, m/s.
    pub spin_m_s: f64,
    pub sutton_graves_k: f64,
    /// How warm the air at the level is, K.
    pub level_k: f64,
    /// The air at a height, m.
    pub air: &'a dyn Fn(f64) -> AirAt,
    /// Height of the level, m: below zero is deeper.
    pub level_m: f64,
    /// The orbit it leaves from and comes back to, m from the centre.
    pub parking_m: f64,
}

/// The ship, by how much propellant is aboard, kg.
pub struct Diver<'a> {
    pub name: String,
    /// What it arrives with in the parking orbit, and the most its tanks hold.
    pub arrives_kg: f64,
    pub full_kg: f64,
    /// As the way down flies it, in the air of the level.
    pub lander: &'a dyn Fn(f64) -> Lander,
    /// As the climb flies it.
    pub rocket: &'a dyn Fn(f64) -> Result<Rocket, String>,
    /// What its hull bears standing in its own weight; none: nobody knows.
    pub squeeze: Option<Squeeze>,
    /// How near its rating its worst joint is at the level, 1 at the rating.
    pub strain: Option<f64>,
}

/// What it does when it gets there.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Stop {
    /// It hangs on a station: its engines rest. Else they hold it up.
    pub docked: bool,
    /// The most propellant it can take on there, kg.
    pub takes_kg: f64,
    /// How long it stays, s.
    pub stays_s: f64,
    /// It is at the level already: only the climb is to fly.
    pub there: bool,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Way {
    /// Propellant spent, kg, transfer with the parking orbit included.
    pub spent_kg: f64,
    pub s: f64,
    /// Of that, in the air: where `path` runs.
    pub air_s: f64,
    pub peak_g: f64,
    pub downrange_km: f64,
    /// Seconds in the air, the share of the way over the world done, metres
    /// above where heights are measured from.
    pub path: Vec<[f64; 3]>,
}

/// Lines kept of a path.
const PATH_LINES: usize = 80;

/// A flight's path from its moments (seconds, km along, m above the level).
// plumbing: thinned evenly, and the way along as a share of the whole
fn path(moments: &[(f64, f64, f64)], level_m: f64) -> Vec<[f64; 3]> {
    let far = moments.iter().map(|x| x.1).fold(1e-9, f64::max);
    let every = moments.len().div_ceil(PATH_LINES).max(1);
    let last = moments.len().saturating_sub(1);
    moments
        .iter()
        .enumerate()
        .filter(|(i, _)| i % every == 0 || *i == last)
        .map(|(_, (t, km, h))| [*t, (km / far).clamp(0.0, 1.0), h + level_m])
        .collect()
}

/// How a hull stands at the level.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Pressed {
    pub outside_pa: f64,
    pub rated_pa: Option<f64>,
    pub breaks_pa: Option<f64>,
    /// How near what its makers say its worst joint is: past 1 it is past its
    /// rating. What the creak is made from.
    pub strain: Option<f64>,
    /// The air there, K, and how near its skin's limit that air alone brings it.
    pub outside_k: f64,
    pub heat: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Dive {
    /// Down, and back to the parking orbit.
    pub can: bool,
    /// Gets down and stays, whether or not it can leave.
    pub gets_down: bool,
    /// One sentence.
    pub words: String,
    pub hazards: Vec<Hazard>,
    pub pressed: Pressed,
    pub down: Option<Way>,
    /// Burned each second to stand still on its engines, kg/s; zero docked.
    pub hold_kg_s: f64,
    /// Aboard as it gets to the level, and as it leaves it.
    pub at_level_kg: f64,
    pub leaves_with_kg: f64,
    /// Of that, taken on there.
    pub took_kg: f64,
    pub up: Option<Way>,
    /// Aboard back in the parking orbit, and how much more that is than it came with.
    pub back_with_kg: f64,
    pub gain_kg: f64,
    /// It gets out, but only to this low orbit, metres from the middle: the
    /// one it came from is too far up for what it can carry.
    pub low_orbit_m: Option<f64>,
}

/// Push over weight a climb is also tried at, when a full ship would be too
/// heavy to leave well (fudge register DV1-climb-loads).
const LIGHTER: [f64; 2] = [1.5, 1.2];
/// How steep the ways in it tries are, in shares of the usual one.
const SLANTS: [f64; 6] = [1.0, 0.8, 0.65, 0.55, 0.45, 0.35];
/// How much of its speed it tries burning off before the air, least first. The burn is taken as done at once
/// (fudge register DV1-braked-entry).
const BRAKED: [f64; 6] = [0.0, 0.1, 0.2, 0.3, 0.45, 0.6];
/// Most push over its weight a climb out of thick air is flown at, where more would be lost to drag.
const THROTTLED: f64 = 2.0;
/// A climb starting with less push than this over its weight isn't flown.
const LEAST_PUSH: f64 = 1.02;
/// Less than this either way is as much as before, kg: what the words round off.
const SAME_KG: f64 = 50.0;
/// Heights the top of the air is looked for in, m.
const TOP_STEP_M: f64 = 20_000.0;
const TOP_MOST_M: f64 = 2.0e7;

/// The height where the air is as thin as a way down begins in, m.
// plumbing: a search for a height
fn top_of(w: &Deep, density: f64) -> Option<f64> {
    let thin = |z: f64| (w.air)(z).density_kg_m3 <= density;
    let mut hi = w.level_m;
    while !thin(hi) {
        hi += TOP_STEP_M;
        if hi > TOP_MOST_M {
            return None;
        }
    }
    let mut lo = (hi - TOP_STEP_M).max(w.level_m);
    for _ in 0..30 {
        let mid = 0.5 * (lo + hi);
        if thin(mid) {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    Some(hi)
}

/// Propellant a change of speed takes, kg.
// plumbing: the rocket law's burned share of the whole mass; a ship with no exhaust can't
fn burns(mass_kg: f64, dv: f64, exhaust_m_s: f64) -> f64 {
    if dv <= 0.0 {
        0.0
    } else {
        mass_kg * sums::mass_ratio(dv, exhaust_m_s).1
    }
}

fn tonnes(kg: f64) -> String {
    let t = kg / 1000.0;
    if t.abs() < 10.0 {
        format!("{t:.1} t")
    } else {
        format!("{t:.0} t")
    }
}

/// Fly the dive.
// plumbing: joins flights flown elsewhere, adds their fuel and times, and puts the verdict in words
pub fn dive(pack: &DescentPack, climb: &AscentPack, w: &Deep, v: &Diver, stop: Stop) -> Dive {
    let here = (w.air)(w.level_m);
    let rated = v.squeeze.as_ref().map(|q| q.rated_pa);
    let mut out = Dive {
        can: false,
        gets_down: false,
        words: String::new(),
        hazards: vec![],
        pressed: Pressed {
            outside_pa: here.pressure_pa,
            rated_pa: rated,
            breaks_pa: v.squeeze.as_ref().map(|q| q.breaks_pa),
            strain: v.strain,
            outside_k: w.level_k,
            heat: 0.0,
        },
        down: None,
        hold_kg_s: 0.0,
        at_level_kg: 0.0,
        leaves_with_kg: 0.0,
        took_kg: 0.0,
        up: None,
        back_with_kg: 0.0,
        gain_kg: 0.0,
        low_orbit_m: None,
    };
    if let (Some(r), Some(s)) = (rated, v.strain) {
        out.hazards.push(Hazard {
            kind: "pressure".into(),
            level: level(s, 1.0).into(),
            source: "hull".into(),
            why: format!(
                "{:.1} bar outside against the {:.1} bar its hull is rated for",
                here.pressure_pa / 1e5,
                r / 1e5
            ),
        });
    }
    let no = |mut d: Dive, words: String| {
        d.words = words;
        d
    };
    let (name, world) = (&v.name, &w.name);
    let first = (v.lander)(v.arrives_kg);
    let Some(e) = first.engine.as_ref().filter(|e| e.thrust_n > 0.0) else {
        return no(
            out,
            format!("{name} has no engine to stop at a level or to climb back with"),
        );
    };
    let dry_kg = first.mass_kg - e.propellant_kg;
    out.pressed.heat = warms(w.level_k) / (first.heat_limit_w_cm2 * 1.0e4);
    out.hazards.push(Hazard {
        kind: "warmth".into(),
        level: level(out.pressed.heat, 1.0).into(),
        source: "hull".into(),
        why: format!("the air there is at {:.0} K", w.level_k),
    });
    let exhaust = e.isp_s.max(e.vacuum_isp_s.unwrap_or(0.0)) * G0;
    let push_n = e.thrust_n;
    let g0 = w.gm / (w.radius_m * w.radius_m);
    let r_level = w.radius_m + w.level_m;
    let g = w.gm / (r_level * r_level);

    let Some(top) = top_of(w, pack.run.top_density) else {
        return no(out, format!("the air of {world} has no top to come in by"));
    };
    let r_top = w.radius_m + top;
    if stop.there {
        out.at_level_kg = v.arrives_kg;
    } else {
        // The burn is at the high end; what the fall adds is met by the air.
        let (fall, leave) = if w.parking_m > r_top {
            hohmann_dv(w.gm, r_top, w.parking_m)
        } else {
            (0.0, 0.0)
        };
        let fare = burns(dry_kg + v.arrives_kg, leave, exhaust);
        if fare >= v.arrives_kg {
            return no(
                out,
                format!("{name} has too little propellant to leave its orbit round {world}"),
            );
        }
        let aboard = v.arrives_kg - fare;
        // No engine holds it up: it goes on sinking.
        if push_n < (dry_kg + aboard) * g {
            return no(
                out,
                format!(
                    "{name} is too weak to stop there: its engines push {:.2} times its weight",
                    push_n / ((dry_kg + aboard) * g)
                ),
            );
        }
        let air = |z: f64| {
            let a = (w.air)(z);
            (a.density_kg_m3, a.sound_m_s)
        };
        let world_down = crate::descent::World {
            name: world.clone(),
            radius_m: w.radius_m,
            gravity_m_s2: g0,
            ground_m: w.level_m,
            air: &air,
            sutton_graves_k: w.sutton_graves_k,
            surface_wind_m_s: 0.0,
            spin_m_s: w.spin_m_s,
        };
        let speed = m::sqrt(w.gm / r_top) + fall - w.spin_m_s;
        let into = |k: f64, share: f64| EntryState {
            altitude_m: top,
            speed_m_s: speed * (1.0 - share),
            flight_path_deg: k * pack.entry_fpa_deg,
        };
        let bad = |l: &Lander, o: &DescentOutcome| {
            let dangers = hazards(l, o).iter().filter(|h| h.level == "danger").count();
            dangers
                + match o.result.as_str() {
                    "landed" => 0,
                    // Skipped off the air: no way down at all.
                    "still-descending" => 100,
                    _ => 10,
                }
        };
        // A crew comes in as steep as suits the world and the ship, and where the air alone is too much for it
        // brakes first, no more than it must.
        let mut found: Option<(usize, f64, f64, Lander, Descent)> = None;
        'braked: for share in BRAKED {
            let burnt = burns(dry_kg + aboard, speed * share, exhaust);
            if burnt >= aboard {
                break;
            }
            let l = (v.lander)(aboard - burnt);
            for k in SLANTS {
                let o = descend(&pack.run, &world_down, &l, &into(k, share));
                let n = bad(&l, &o.outcome);
                if found.as_ref().is_none_or(|f| n < f.0) {
                    found = Some((n, k, burnt, l.clone(), o));
                }
                if n == 0 {
                    break 'braked;
                }
            }
        }
        let (n, k, mut braked_kg, mut lander, mut d) =
            found.expect("the plain way in is always flown");
        if n > 0 {
            // All the way down on its engines, as a craft lands where there is no air.
            let l = (v.lander)(aboard);
            let o = plan_down(&pack.run, &world_down, &l, &into(k, 0.0));
            if bad(&l, &o.outcome) < n {
                (braked_kg, lander, d) = (0.0, l, o);
            }
        }
        let mut moments: Vec<_> = d
            .telemetry
            .iter()
            .map(|x| (x.t_s, x.downrange_km, x.altitude_m))
            .collect();
        // Its moments are kept a few apart: the last is where it stopped.
        moments.push((d.outcome.duration_s, d.outcome.downrange_km, 0.0));
        let d = d.outcome;
        let on_the_way_kg = braked_kg + d.propellant_used_kg;
        // It stops in the air: there is nothing to touch down on.
        out.hazards.extend(hazards(&lander, &d).into_iter().filter(|h| h.kind != "touchdown"));
        out.at_level_kg = (aboard - on_the_way_kg).max(0.0);
        out.down = Some(Way {
            spent_kg: fare + on_the_way_kg,
            s: d.duration_s + half_round(w.gm, r_top, w.parking_m),
            air_s: d.duration_s,
            peak_g: d.peak_g,
            downrange_km: d.downrange_km,
            path: path(&moments, w.level_m),
        });
        if d.result != "landed" {
            let why = match d.result.as_str() {
                "burned-up" => format!(
                "however it brakes, the air is too hot for its skin ({:.0} W/cm² against {:.0})",
                d.peak_heat_w_cm2, lander.heat_limit_w_cm2
            ),
                "out-of-fuel" => "it runs out of propellant before it has stopped".into(),
                "still-descending" => "it never slows enough to come down".into(),
                _ => format!("it is still doing {:.0} m/s there", d.touchdown_m_s),
            };
            return no(
                out,
                format!("{name} can't get down to that level of {world}: {why}"),
            );
        }
    }
    out.gets_down = true;

    let down = if stop.there { "" } else { "gets down and " };
    // The stop.
    let mut left = out.at_level_kg;
    if !stop.docked {
        out.hold_kg_s = sums::propellant_flow((dry_kg + left) * g, e.isp_s * G0);
        left -= out.hold_kg_s * stop.stays_s;
        if left <= 0.0 {
            let words = format!(
                "{name} {down}burns all it has standing there: {} a minute",
                tonnes(out.hold_kg_s * 60.0)
            );
            return no(out, words);
        }
    }
    let most = (left + stop.takes_kg).min(v.full_kg).max(left);

    // The climb: as full as it can be, or lighter where that leaves more in orbit.
    let mut loads = vec![most];
    for k in LIGHTER {
        let kg = (push_n / (k * g) - dry_kg).clamp(left, most);
        if loads
            .iter()
            .all(|l| (l - kg).abs() > 0.02 * (dry_kg + most))
        {
            loads.push(kg);
        }
    }
    let spare = |kg: f64| push_n / ((dry_kg + kg) * g);
    if spare(left) < LEAST_PUSH {
        return no(
            out,
            format!(
                "{name} {down}can't climb out: its engines push {:.2} times its weight",
                spare(left)
            ),
        );
    }
    let needs = m::sqrt(w.gm / r_top) - w.spin_m_s;
    let site = Site {
        name: world.clone(),
        radius_m: w.radius_m,
        gravity_m_s2: g0,
        ground_m: w.level_m,
        spin_m_s: w.spin_m_s,
        air: w.air,
    };
    let mut best: Option<(f64, f64, Ascent)> = None;
    let mut low: Option<(f64, f64, Ascent)> = None;
    let mut fell: Option<Ascent> = None;
    for kg in loads {
        // Less speed in its tanks than the orbit alone asks: not worth flying.
        if spare(kg) < LEAST_PUSH || sums::stage_dv(exhaust, dry_kg + kg, dry_kg) < needs {
            continue;
        }
        let Ok(full) = (v.rocket)(kg) else {
            continue;
        };
        for throttle in [1.0, THROTTLED / spare(kg)] {
            if throttle > 1.0 {
                continue;
            }
            let Ok(a) = ascend(climb, &site, &held_back(&full, throttle), None) else {
                continue;
            };
            if a.outcome.result != "orbit" {
                fell.get_or_insert(a);
                continue;
            }
            let r_orbit = w.radius_m + a.outcome.target_m;
            let (one, two) = hohmann_dv(w.gm, r_orbit, w.parking_m);
            let fare = burns(a.outcome.mass_in_orbit_kg, one + two, exhaust);
            let back = a.outcome.propellant_left_kg - fare;
            if back >= 0.0 {
                if best.as_ref().is_none_or(|b| back > b.1) {
                    best = Some((kg, back, a));
                }
            } else if low.as_ref().is_none_or(|b| back + fare > b.1) {
                low = Some((kg, back + fare, a));
            }
        }
    }
    let home = best.is_some();
    let Some((kg, back, a)) = best.or(low) else {
        let why = match &fell {
            Some(a) => a
                .outcome
                .why
                .first()
                .cloned()
                .unwrap_or_else(|| "its climb falls short of an orbit".into()),
            None => format!(
                "with {} aboard it has {:.1} km/s in its tanks, and the orbit alone takes {:.1}",
                tonnes(most),
                sums::stage_dv(exhaust, dry_kg + most, dry_kg) / 1000.0,
                needs / 1000.0
            ),
        };
        out.leaves_with_kg = most;
        out.took_kg = (most - left).max(0.0);
        return no(
            out,
            format!("{name} {down}can't climb out of {world}: {why}"),
        );
    };
    let r_orbit = w.radius_m + a.outcome.target_m;
    out.leaves_with_kg = kg;
    out.took_kg = (kg - left).max(0.0);
    let moments: Vec<_> = a
        .telemetry
        .iter()
        .map(|x| (x.t, x.downrange_km, x.altitude_m))
        .collect();
    out.up = Some(Way {
        spent_kg: kg - back,
        s: a.outcome.duration_s
            + if home {
                half_round(w.gm, r_orbit, w.parking_m)
            } else {
                0.0
            },
        air_s: a.outcome.duration_s,
        peak_g: a.outcome.peak_g,
        downrange_km: a.outcome.downrange_km,
        path: path(&moments, w.level_m),
    });
    out.back_with_kg = back;
    out.gain_kg = back - v.arrives_kg;
    out.can = true;
    out.low_orbit_m = (!home).then_some(r_orbit);
    out.words = if !home {
        format!(
            "{name} {down}can climb out to a low orbit {:.0} km up with {} left, not back up to the one it came from",
            a.outcome.target_m / 1000.0,
            tonnes(back)
        )
    } else if stop.there {
        format!("{name} can climb back to orbit with {} left", tonnes(back))
    } else if out.gain_kg.abs() < SAME_KG {
        format!("{name} can dive there and back, and comes back with as much as it has now")
    } else if out.gain_kg > 0.0 {
        format!(
            "{name} can dive there and back, and comes back with {} more than it has now",
            tonnes(out.gain_kg)
        )
    } else {
        format!(
            "{name} can dive there and back for {} of propellant",
            tonnes(-out.gain_kg)
        )
    };
    out
}

/// The same craft with its engines held back to a share of their push.
// plumbing: one share laid on each engine's push
fn held_back(r: &Rocket, share: f64) -> Rocket {
    let mut r = r.clone();
    for e in r.stages.iter_mut().flat_map(|s| &mut s.engines) {
        e.thrust_n = e.thrust_n.map(|n| n * share);
        e.vacuum_thrust_n = e.vacuum_thrust_n.map(|n| n * share);
    }
    r
}

/// The heat a skin gives off when it is as warm as this, W/m²: what the air round it must
/// bring it to hold it there.
// plumbing: the radiator block turned round: one watt over the area that sheds it
fn warms(k: f64) -> f64 {
    1.0 / sums::radiator_area(1.0, k, 1.0, 1.0)
}

/// A craft as it is flown on a dive: nothing is left behind or let go, it meets a level and
/// not a runway, and with no engines on its belly it stands on its tail.
// plumbing: some of its own figures put aside
pub fn whole(c: &Craft) -> Craft {
    let mut c = c.clone();
    let f = &mut c.figures;
    (f.home, f.wings, f.wheels, f.let_go_m) = (None, None, None, None);
    f.drops_kg = 0.0;
    if f.down.n == 0 && matches!(f.stands, Stands::BellyFeet | Stands::Wheels) {
        f.stands = Stands::Nothing;
    }
    c
}

/// A craft as a climb flies it with this much propellant: one stage, on whichever of its
/// engines push hardest the same way.
// plumbing: its own figures put in the places the climb reads
pub fn climbs(c: &Craft, propellant_kg: f64) -> Result<Rocket, String> {
    let f = &c.figures;
    let on = if f.down.thrust_n > f.astern.thrust_n {
        f.down
    } else {
        f.astern
    };
    if on.thrust_n <= 0.0 {
        return Err(format!("{} has no engine to climb on", f.name));
    }
    Ok(Rocket {
        name: f.name.clone(),
        stages: vec![Stage {
            name: f.name.clone(),
            dry_kg: f.dry_kg,
            propellant_kg,
            engines: vec![Engines {
                count: 1,
                thrust_n: Some(on.sea_thrust_n),
                isp_s: Some(on.sea_exhaust_m_s / G0),
                vacuum_thrust_n: Some(on.thrust_n),
                vacuum_isp_s: Some(on.exhaust_m_s / G0),
                ..Default::default()
            }],
            length_m: f.length_m,
            width_m: f.width_m,
            ..Default::default()
        }],
        length_m: f.length_m,
        width_m: f.width_m,
        g_limit: Some(c.ship.g_limit),
        ..Default::default()
    })
}

/// The same for a craft known only by its landing figures.
// plumbing: its own figures put in the places the climb reads, and a round face's width
pub fn climbs_as(l: &Lander) -> Result<Rocket, String> {
    let e = l
        .engine
        .as_ref()
        .ok_or_else(|| format!("{} has no engine to climb on", l.name))?;
    let width_m = 2.0 * m::sqrt(l.area_m2 / m::PI);
    Ok(Rocket {
        name: l.name.clone(),
        stages: vec![Stage {
            name: l.name.clone(),
            dry_kg: l.mass_kg - e.propellant_kg,
            propellant_kg: e.propellant_kg,
            engines: vec![Engines {
                count: 1,
                thrust_n: Some(e.thrust_n),
                isp_s: Some(e.isp_s),
                vacuum_thrust_n: e.vacuum_thrust_n,
                vacuum_isp_s: e.vacuum_isp_s,
                ..Default::default()
            }],
            length_m: 2.0 * width_m,
            width_m,
            ..Default::default()
        }],
        length_m: 2.0 * width_m,
        width_m,
        g_limit: Some(l.g_limit),
        ..Default::default()
    })
}

/// Half way round the ellipse between two heights, s; nothing where they are one.
fn half_round(gm: f64, a: f64, b: f64) -> f64 {
    if a == b {
        0.0
    } else {
        crate::courses::hohmann_time(gm, a, b)
    }
}
