//! `flight_figures` (TV6, ship flight design section 9.1): the Flight HUD's
//! figures for one construct at one second, read from its log on the record
//! and the ship as the table holds it. Δv in the tanks and Δv the plan still
//! needs; the next burn, when and how long; speed against the target and the
//! range to it; braking distance at full thrust against that range (the one
//! figure that says "we are committed"); g now and the most the plan ahead
//! asks; and the light delay to the construct's home or a chosen object.
//!
//! Every figure carries its "Why?": the block that made it (`sse.flight.*`,
//! `sse.ship.stage_dv`) and the numbers it was given, or, where it is a read
//! of the log, what was read. The physics is the blocks; the sums of burns
//! and the masses between them are bookkeeping.

use crate::{err, Response};
use serde_json::{json, Value};
use sse_core::order::Order as _;
use sse_core::time::Instant;
use sse_nav::flightlog::{Course, Ephemeris, FlightLog, State};
use sse_nav::flightplan::Lenient;
use sse_nav::kepler::{norm, sub, V3};

/// Stopping distance at full thrust (TV7).
pub const BRAKING_BLOCK: &str = "sse.flight.braking_distance";
/// Length of a burn at steady thrust (TV7).
pub const BURN_TIME_BLOCK: &str = "sse.flight.burn_time";
/// One stage's Δv, Tsiolkovsky (CM5 part 2).
pub const STAGE_BLOCK: &str = crate::budgets::STAGE_BLOCK;

fn bad(m: impl Into<String>) -> Response {
    err("bad_flight", m)
}

/// One burn of the voyage: when it starts (seconds from the date read, so no date is
/// held as a double), how long it lasts and its size, where known.
#[derive(Clone, Debug)]
struct Burn {
    start_s: f64,
    len_s: Option<f64>,
    dv_m_s: Option<f64>,
    /// A torch burn's steady acceleration, from the plan itself.
    accel_m_s2: Option<f64>,
    kind: String,
    words: String,
}

/// What the ship gives the figures: masses in kg, thrust in N, exhaust speed in m/s.
#[derive(Clone, Copy, Debug)]
struct Drive {
    start_kg: f64,
    dry_kg: f64,
    thrust_n: f64,
    exhaust_m_s: f64,
}

fn run(block: &str, xs: &[f64]) -> Result<f64, Response> {
    sse_physics::run(block, xs)
        .map(|v| v[0])
        .map_err(|e| err("physics", format!("{block}: {e}")))
}

fn input(name: &str, value: f64, unit: &str) -> Value {
    json!({ "name": name, "value": value, "unit": unit })
}

fn figure(id: &str, label: &str, value: f64, unit: &str, words: String, why: Value) -> Value {
    json!({ "id": id, "label": label, "value": value, "unit": unit, "words": words, "why": why })
}

/// The voyage the figures are about: the one under way at `t`, else the next, else the last.
fn voyage_at(log: &FlightLog, t: i64) -> Option<(usize, usize)> {
    let vs = log.voyages();
    let end = |e: usize| {
        log.pieces[e]
            .to_s
            .or_else(|| log.pieces.get(e + 1).map(|p| p.from_s))
            .unwrap_or(i64::MAX)
    };
    vs.iter()
        .find(|(s, e)| log.pieces[*s].from_s <= t && t < end(*e))
        .or_else(|| vs.iter().find(|(s, _)| log.pieces[*s].from_s > t))
        .or_else(|| vs.last())
        .copied()
}

/// Where the voyage ends: the world it stays at next, or the one its last course is flown to.
fn destination(log: &FlightLog, e: usize) -> Option<String> {
    if let Some(State::Orbit { around, .. }) = log.pieces.get(e + 1).map(|p| &p.state) {
        return Some(around.clone());
    }
    match &log.pieces[e].state {
        State::Course { course } => match course {
            Course::Lambert { to, .. } => Some(to.clone()),
            Course::Coast { to, .. } | Course::TwoBurns { to, .. } | Course::Spiral { to, .. } => {
                to.clone()
            }
            Course::Planned { .. } => None,
        },
        _ => None,
    }
}

/// The burns of a voyage, in order: the torch's own burns from its plan, and the
/// leaving and capture burns the track marks with their sizes.
fn burns(log: &FlightLog, eph: &dyn Ephemeris, s: usize, e: usize, now: i64) -> Vec<Burn> {
    let from = log.pieces[s].from_s;
    let to = log.pieces[e]
        .to_s
        .or_else(|| log.pieces.get(e + 1).map(|p| p.from_s))
        .unwrap_or(from);
    let mut out = vec![];
    let mut torch_spans: Vec<(i64, i64)> = vec![];
    for p in &log.pieces[s..=e] {
        let end = p.to_s.unwrap_or(p.from_s);
        // Each steady burn's own push: its two are seldom alike, since it leaves one world's speed and meets another's.
        let steady = match &p.state {
            State::Course {
                course: c @ Course::TwoBurns { burn_s, .. },
            } => sse_nav::flightplan::burns_of(c, (end - p.from_s) as f64)
                .map(|b| (*burn_s, [norm(b.first), norm(b.second)])),
            _ => None,
        };
        if let Some((burn_s, [out_m_s2, in_m_s2])) = steady {
            torch_spans.push((p.from_s, end));
            out.push(Burn {
                start_s: (p.from_s - now) as f64,
                len_s: Some(burn_s),
                dv_m_s: Some(out_m_s2 * burn_s),
                accel_m_s2: Some(out_m_s2),
                kind: "burn".into(),
                words: "the burn out, at steady thrust".into(),
            });
            out.push(Burn {
                start_s: (end - now) as f64 - burn_s,
                len_s: Some(burn_s),
                dv_m_s: Some(in_m_s2 * burn_s),
                accel_m_s2: Some(in_m_s2),
                kind: "capture".into(),
                words: "the braking burn, engine first".into(),
            });
        }
    }
    // A leg not charted yet (the solver could not reach its place) still leaves on a burn when it
    // departs; its size is not known until the leg is charted, so it is shown without one.
    for p in &log.pieces[s..=e] {
        if let State::Course {
            course: Course::Planned { course },
        } = &p.state
        {
            let leave = sse_nav::flightlog::planned_departure(p, course);
            out.push(Burn {
                start_s: (leave - now) as f64,
                len_s: None,
                dv_m_s: None,
                accel_m_s2: None,
                kind: "burn".into(),
                words: "leaving on a planned course not charted yet, so its size is not known"
                    .into(),
            });
        }
    }
    let tr = log.track(eph, from, to, now, 2);
    for m in tr.marks {
        if !matches!(m.kind.as_str(), "burn" | "capture") {
            continue;
        }
        // A torch's own ends are its burns, given above.
        if torch_spans
            .iter()
            .any(|(a, b)| m.at_s == *a || m.at_s == *b)
        {
            continue;
        }
        out.push(Burn {
            start_s: (m.at_s - now) as f64,
            len_s: None,
            dv_m_s: m.dv_m_s,
            accel_m_s2: None,
            kind: m.kind.clone(),
            words: m.words.clone(),
        });
    }
    out.order_by(|a, b| a.start_s.total_cmp(&b.start_s));
    out
}

/// The share of a flight's propellant burned by `t` (VS2), for a flight called off part way: the change of speed its
/// burns have given against all they were to give, as mass by the rocket law at `exhaust_m_s` (evenly by change of
/// speed when that is not known). A slow spiral burns evenly in time. None when nothing is under way.
pub(crate) fn propellant_share(
    log: &FlightLog,
    eph: &dyn Ephemeris,
    t: i64,
    exhaust_m_s: Option<f64>,
) -> Option<f64> {
    let (_, p) = log.piece_at(t)?;
    if let State::BetweenStars { leg } = &p.state {
        // Without the exhaust speed, one far above light's makes the rocket law even in the change of speed.
        let even = 1000.0 * sse_physics::in_force().constants().c;
        return sse_nav::flightplan::propellant_share(leg, p, t, exhaust_m_s.unwrap_or(even));
    }
    let (s, e) = voyage_at(log, t).filter(|(s, _)| log.pieces[*s].from_s <= t)?;
    if let State::Course {
        course: Course::Spiral { .. },
    } = &p.state
    {
        let end = p.to_s?;
        return Some((t - p.from_s) as f64 / (end - p.from_s) as f64);
    }
    let (mut done, mut whole) = (0.0, 0.0);
    for b in burns(log, eph, s, e, t) {
        let dv = b.dv_m_s.unwrap_or(0.0);
        whole += dv;
        done += dv
            * match b.len_s {
                Some(l) if l > 0.0 => (-b.start_s / l).clamp(0.0, 1.0),
                _ => f64::from(u8::from(b.start_s <= 0.0)),
            };
    }
    if whole <= 0.0 {
        return None;
    }
    let Some(ve) = exhaust_m_s.filter(|v| *v > 0.0) else {
        return Some(done / whole);
    };
    let share = |dv: f64| {
        sse_physics::run("sse.ship.mass_ratio", &[dv, ve])
            .ok()
            .map(|v| v[1])
    };
    Some((share(done)? / share(whole)?).clamp(0.0, 1.0))
}

/// The name a burn goes by in the HUD.
fn burn_name(b: &Burn) -> &'static str {
    match (b.kind.as_str(), b.accel_m_s2.is_some()) {
        ("capture", true) => "Braking burn",
        ("capture", false) => "Capture burn",
        (_, true) => "Burn out",
        _ => "Leaving burn",
    }
}

pub(crate) struct Ask<'a> {
    pub construct: &'a str,
    pub at_s: i64,
    pub ship: Option<sse_nav::Ship>,
    pub light_to: Option<&'a str>,
}

/// `flight_figures`: the Flight HUD's figures (see the module's words).
pub(crate) fn figures(
    u: &mut crate::Universe,
    nav: &sse_nav::NavSystem,
    key: Option<&str>,
    a: Ask,
) -> Result<Value, Response> {
    let eph = Lenient { inner: nav };
    let c = crate::in_universe(&u.root, a.construct)?;
    let log = crate::flights::record_solved(u, &c, key, &eph);
    if log.pieces.is_empty() {
        return Err(bad(format!(
            "{} has no flight log on the record",
            a.construct
        )));
    }
    let t = a.at_s;
    let g0 =
        sse_physics::constant_or_shipped("g0").ok_or_else(|| err("physics", "no g0 in force"))?;
    let c_light =
        sse_physics::constant_or_shipped("c").ok_or_else(|| err("physics", "no c in force"))?;
    let here = log.at(t, &eph);
    let mut figs: Vec<Value> = vec![];
    let mut notes: Vec<String> = vec![];
    let mut out = json!({ "construct": c.to_string(), "at_s": t, "words": here.words });

    // Light delay (design 9.1): a fact of the construct, Flight ticked or not.
    let home = log.at(log.pieces[0].from_s, &eph).with;
    let light_to = a.light_to.map(str::to_string).or(home.clone());
    if let (Some(to), Some(r)) = (&light_to, here.r_m) {
        if let Some((p, _, _)) = eph.place(to, Instant::seconds(t)) {
            let range = norm(sub(r, p));
            out["light"] = json!({
                "to": to, "name": eph.name_of(to), "home": light_to == home,
                "range_m": range, "delay_s": range / c_light,
                "why": format!("the straight range from {} to {} at this second, over the speed of light", "the ship", eph.name_of(to)),
            });
        }
    }

    if let Some(w) = here.with.as_ref().filter(
        |_| matches!(log.piece_at(t), Some((_, p)) if matches!(p.state, State::Orbit { .. })),
    ) {
        // Round a world: how high over its ground and how fast against it, for the craft's own display (RG2).
        if let (Some(r), Some(v), Some((p, pv, _)), Some(radius)) = (
            here.r_m,
            here.v_m_s,
            eph.place(w, Instant::seconds(t)),
            eph.radius_of(w),
        ) {
            out["round"] = json!({ "id": w, "name": eph.name_of(w), "radius_m": radius,
                "height_m": norm(sub(r, p)) - radius, "speed_m_s": norm(sub(v, pv)) });
        }
    }
    if let Some((_, p)) = log.piece_at(t) {
        if let State::BetweenStars { leg } = &p.state {
            out["star"] = star(leg, p, t, a.ship.as_ref(), c_light, &eph);
            out["voyage"] = json!({ "from_s": p.from_s, "to_s": p.to_s });
            out["figures"] = json!([]);
            out["notes"] = json!([]);
            return Ok(out);
        }
    }

    let Some((s, e)) = voyage_at(&log, t) else {
        out["figures"] = json!([]);
        out["notes"] = json!(["no voyage on this log: nothing to fly"]);
        return Ok(out);
    };
    let v_from = log.pieces[s].from_s;
    let v_to = log.pieces[e]
        .to_s
        .or_else(|| log.pieces.get(e + 1).map(|p| p.from_s));
    out["voyage"] = json!({ "from_s": v_from, "to_s": v_to });
    let bs = burns(&log, &eph, s, e, t);

    // The drive, as the ship is held at the voyage's start.
    let drive = a.ship.as_ref().and_then(|sh| {
        let ve = sh.exhaust_km_s * 1000.0;
        let start_kg = (sh.dry_t + sh.propellant()) * 1000.0;
        (ve > 0.0 && !sh.is_sail()).then_some(Drive {
            start_kg,
            dry_kg: sh.dry_t * 1000.0,
            thrust_n: sh.accel_g * g0 * start_kg,
            exhaust_m_s: ve,
        })
    });
    if a.ship.as_ref().is_some_and(|s| s.is_sail()) {
        notes.push(
            "a sail carries no reaction mass: no Δv in the tanks and no burns to time".into(),
        );
    } else if a.ship.is_none() {
        notes.push("no ship given: Δv, burn lengths, braking and g need the ship".into());
    }

    // Mass aboard once `dv` has been burned since the voyage began (kg).
    let mass_after = |dv: f64| -> Option<f64> {
        let d = drive?;
        // Past the tanks' Δv the plan asks more than the ship holds: it is empty, not lighter than dry.
        Some((d.start_kg - a.ship.as_ref()?.propellant_for(dv) * 1000.0).max(d.dry_kg))
    };
    // Burn lengths: the plan's own for a torch, the block for an impulsive burn at the drive's thrust.
    let mut used = 0.0;
    let mut timed: Vec<(Burn, f64)> = vec![]; // burn, Δv burned before it
    for b in &bs {
        let mut b = b.clone();
        if b.len_s.is_none() {
            if let (Some(d), Some(m), Some(dv)) = (drive, mass_after(used), b.dv_m_s) {
                let len = run(BURN_TIME_BLOCK, &[dv, d.exhaust_m_s, m, d.thrust_n])?;
                // The plan's burn is an instant; the real one is centred on it.
                b.start_s -= len / 2.0;
                b.len_s = Some(len);
            }
        }
        timed.push((b.clone(), used));
        used += b.dv_m_s.unwrap_or(0.0);
    }
    // Burns are timed from the date read: now is 0.
    let tf = 0.0;
    let share_done = |b: &Burn| match b.len_s {
        Some(l) if l > 0.0 => ((tf - b.start_s) / l).clamp(0.0, 1.0),
        _ => {
            if tf >= b.start_s {
                1.0
            } else {
                0.0
            }
        }
    };
    let dv_used: f64 = timed
        .iter()
        .map(|(b, _)| b.dv_m_s.unwrap_or(0.0) * share_done(b))
        .sum();
    let dv_ahead: f64 = timed
        .iter()
        .map(|(b, _)| b.dv_m_s.unwrap_or(0.0) * (1.0 - share_done(b)))
        .sum();
    let no_size = timed
        .iter()
        .filter(|(b, _)| b.dv_m_s.is_none() && share_done(b) < 1.0)
        .count();
    let burning = timed.iter().find(|(b, _)| {
        b.len_s
            .is_some_and(|l| tf >= b.start_s && tf < b.start_s + l)
    });
    let m_now = mass_after(dv_used);

    // Δv in the tanks: the staging block from the mass now to the dry mass.
    let mut tanks_left = None;
    if let (Some(d), Some(m)) = (drive, m_now) {
        let left = run(STAGE_BLOCK, &[d.exhaust_m_s, m, d.dry_kg])?;
        let full = run(STAGE_BLOCK, &[d.exhaust_m_s, d.start_kg, d.dry_kg])?;
        tanks_left = Some(left);
        if dv_used > full {
            notes.push(format!(
                "the burns behind took {:.2} km/s, more than the {:.2} km/s the tanks held: the plan was charted for another ship or fuller tanks",
                dv_used / 1000.0,
                full / 1000.0
            ));
        }
        figs.push(figure(
            "dv_tanks",
            "Δv in the tanks",
            left,
            "m/s",
            format!("{:.2} km/s with the propellant aboard now", left / 1000.0),
            json!({ "block": STAGE_BLOCK, "shown": "Δv = c tanh((v_e / c) ln(m₀ / m₁))", "inputs": [
                input("exhaust speed", d.exhaust_m_s, "m/s"), input("mass aboard now", m, "kg"), input("dry mass", d.dry_kg, "kg"),
            ], "words": format!("the ship as held when this voyage began, less the propellant for the {:.2} km/s burned since", dv_used / 1000.0) }),
        ));
    }
    // Δv the plan still needs: the sum of the burns ahead.
    let ahead_words = if no_size > 0 {
        format!("{no_size} burn ahead has no size on the plan, so at least this")
    } else {
        "the sum of the burns ahead on the plan".into()
    };
    let mut need = figure(
        "dv_needed",
        "Δv the plan still needs",
        dv_ahead,
        "m/s",
        format!(
            "{:.2} km/s{}",
            dv_ahead / 1000.0,
            if no_size > 0 { " at least" } else { "" }
        ),
        json!({ "inputs": timed.iter().filter(|(b, _)| share_done(b) < 1.0).map(|(b, _)| input(burn_name(b), b.dv_m_s.unwrap_or(0.0) * (1.0 - share_done(b)), "m/s")).collect::<Vec<_>>(), "words": ahead_words }),
    );
    if let Some(left) = tanks_left {
        if left > 0.0 || dv_ahead <= 0.0 {
            need["of_tanks"] = (if left > 0.0 { dv_ahead / left } else { 0.0 }).into();
        }
        if dv_ahead > left {
            need["short_m_s"] = (dv_ahead - left).into();
            need["words"] = format!(
                "{:.2} km/s: {:.2} km/s more than the tanks hold",
                dv_ahead / 1000.0,
                (dv_ahead - left) / 1000.0
            )
            .into();
        }
    }
    figs.push(need);
    // The next burn, or the one under way.
    if let Some((b, before)) = timed.iter().find(|(b, _)| share_done(b) < 1.0) {
        let m = mass_after(*before).unwrap_or(0.0);
        let in_s = b.start_s - tf;
        let mut why = json!({ "words": b.words, "inputs": [] });
        if let (Some(d), Some(dv), None) = (drive, b.dv_m_s, b.accel_m_s2) {
            why = json!({ "block": BURN_TIME_BLOCK, "shown": "t = (m₀ v_e / F)(1 − m₁ / m₀), m₀ / m₁ = exp((c / v_e) artanh(Δv / c))", "inputs": [
                input("change of speed", dv, "m/s"), input("exhaust speed", d.exhaust_m_s, "m/s"), input("mass when it starts", m, "kg"), input("thrust", d.thrust_n, "N"),
            ], "words": format!("{}; the plan's burn is an instant, the real one is centred on it", b.words) });
        } else if b.accel_m_s2.is_some() {
            why["words"] = format!("{}: the plan's own steady burn", b.words).into();
        }
        let mut f = figure(
            "next_burn",
            burn_name(b),
            in_s.max(0.0),
            "s",
            if in_s > 0.0 {
                format!(
                    "{} in {}",
                    burn_name(b),
                    crate::flight_figures::span_words(in_s)
                )
            } else {
                format!("{} under way", burn_name(b))
            },
            why,
        );
        f["kind"] = b.kind.clone().into();
        f["under_way"] = (in_s <= 0.0).into();
        if let Some(l) = b.len_s {
            f["length_s"] = l.into();
        }
        if let Some(dv) = b.dv_m_s {
            f["dv_m_s"] = dv.into();
        }
        figs.push(f);
    }

    // Every burn of the voyage, for a display that lays them out along it (RG2).
    out["burns"] = timed
        .iter()
        .map(|(b, _)| {
            json!({ "name": burn_name(b), "kind": b.kind, "in_s": b.start_s, "length_s": b.len_s, "dv_m_s": b.dv_m_s, "share": share_done(b) })
        })
        .collect::<Vec<_>>()
        .into();

    // Against the target: speed, range, and braking at full thrust.
    let target = destination(&log, e);
    // Named even where this machine has no orbit to measure against.
    if let Some(to) = &target {
        out["target"] = json!({ "id": to, "name": eph.name_of(to) });
    }
    if let (Some(to), Some(r), Some(v)) = (&target, here.r_m, here.v_m_s) {
        if let Some((p, w, _)) = eph.place(to, Instant::seconds(t)) {
            let dr: V3 = sub(r, p);
            let dv: V3 = sub(v, w);
            let (range, speed) = (norm(dr), norm(dv));
            let name = eph.name_of(to);
            let read = json!({ "inputs": [], "words": format!("the ship's place and speed on its log and {name}'s on its orbit, at this second") });
            figs.push(figure(
                "speed_target",
                &format!("Speed, against {name}"),
                speed,
                "m/s",
                format!("{:.2} km/s against {name}", speed / 1000.0),
                read.clone(),
            ));
            figs.push(figure(
                "range_target",
                &format!("Range to {name}"),
                range,
                "m",
                format!("{} from {name}'s centre", distance_words(range)),
                read,
            ));
            let acc = burning
                .and_then(|(b, _)| b.accel_m_s2)
                .or_else(|| drive.zip(m_now).map(|(d, m)| d.thrust_n / m.max(1.0)));
            if let Some(acc) = acc {
                let d = run(BRAKING_BLOCK, &[speed, acc])?;
                let committed = acc > 0.0 && d >= range;
                let mut f = figure(
                    "braking",
                    "Braking distance, full thrust",
                    d,
                    "m",
                    if acc <= 0.0 {
                        "no thrust: the ship cannot brake".into()
                    } else if committed {
                        format!(
                            "{}: more than the range to {name}, so braking alone cannot stop short",
                            distance_words(d)
                        )
                    } else {
                        format!(
                            "{}, inside the {} to go",
                            distance_words(d),
                            distance_words(range)
                        )
                    },
                    json!({ "block": BRAKING_BLOCK, "shown": "d = v² / 2a", "inputs": [input(&format!("speed against {name}"), speed, "m/s"), input("acceleration at full thrust", acc, "m/s²")], "words": "the thrust over the mass aboard now, held steady; the ship gets lighter as it burns, so the true distance is a little shorter" }),
                );
                f["committed"] = committed.into();
                f["of_range"] = (if range > 0.0 { d / range } else { 0.0 }).into();
                figs.push(f);
            }
        }
    } else if target.is_none() {
        notes.push(
            "the voyage names no world it is flying to, so there is no target to measure against"
                .into(),
        );
    }

    // g now and the most the plan ahead asks.
    // At the end of a burn the ship is lightest and the push felt most.
    let g_of = |b: &Burn, before: f64| -> Option<f64> {
        if let Some(a) = b.accel_m_s2 {
            return Some(a / g0);
        }
        let d = drive?;
        let m_end = mass_after(before + b.dv_m_s?)?.max(d.dry_kg);
        Some(d.thrust_n / m_end / g0)
    };
    let g_now = match burning {
        Some((b, _)) => b
            .accel_m_s2
            .map(|x| x / g0)
            .or_else(|| drive.zip(m_now).map(|(d, m)| d.thrust_n / m / g0)),
        None => Some(0.0),
    };
    if let Some(g) = g_now {
        figs.push(figure(
            "g_now",
            "Felt in the couches",
            g,
            "g",
            if burning.is_some() { format!("{g:.2} g under thrust") } else { "weightless on the coast".into() },
            json!({ "inputs": [], "words": if burning.is_some() { "the thrust over the mass aboard now" } else { "no burn under way: a coasting ship is in free fall" } }),
        ));
    }
    let peak = timed
        .iter()
        .filter(|(b, _)| share_done(b) < 1.0)
        .filter_map(|(b, m)| g_of(b, *m).map(|g| (g, burn_name(b))))
        .max_by(|x, y| x.0.total_cmp(&y.0));
    if let Some((g, which)) = peak {
        let limit = a.ship.as_ref().map(|s| s.g_limit);
        let mut f = figure(
            "g_peak",
            "Most g ahead",
            g,
            "g",
            match limit {
                Some(l) if g > l => format!(
                    "{g:.2} g at the end of the {}: more than the crew's {l:.1} g",
                    which.to_lowercase()
                ),
                _ => format!("{g:.2} g at the end of the {}", which.to_lowercase()),
            },
            json!({ "inputs": [], "words": "the thrust over the mass left at the end of each burn ahead, the lightest the ship will be in it" }),
        );
        if let Some(l) = limit {
            f["limit_g"] = l.into();
        }
        figs.push(f);
    }
    out["figures"] = figs.into();
    out["notes"] = notes.into();
    Ok(out)
}

/// A leg between the stars as the craft's own display reads it (RG2): `sse_nav`'s star course, the systems by name, how
/// long word takes to each, and the propellant left where the leg says what it burns.
fn star(
    leg: &Value,
    p: &sse_nav::flightlog::Piece,
    t: i64,
    ship: Option<&sse_nav::Ship>,
    c_light: f64,
    eph: &dyn Ephemeris,
) -> Value {
    let named = |k: &str| {
        leg[k]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| json!({ "id": s, "name": eph.system_name(s) }))
    };
    let mut v = json!({ "from": named("from"), "to": named("to"), "means": leg["means"] });
    let Some(c) = sse_nav::flightplan::star_course(leg, p, t) else {
        return v;
    };
    if let Some(gone) = c.gone_m {
        v["word_back_s"] = (gone / c_light).into();
        v["word_ahead_s"] = ((c.whole_m - gone) / c_light).into();
    }
    if let (Some(burns), Some(left)) = (
        leg["propellant_t"].as_f64(),
        leg["propellant_left_t"].as_f64(),
    ) {
        let share = ship.filter(|s| s.exhaust_km_s > 0.0).and_then(|s| {
            sse_nav::flightplan::propellant_share(leg, p, t, s.exhaust_km_s * 1000.0)
        });
        if let Some(share) = share {
            v["fuel"] = json!({ "left_t": left + burns * (1.0 - share), "at_start_t": left + burns, "at_end_t": left });
        }
    }
    v["course"] = serde_json::to_value(c).expect("plain");
    v
}

/// A distance in a few plain words: metres, km or millions of km.
fn distance_words(m: f64) -> String {
    let km = m / 1000.0;
    if km < 10.0 {
        format!("{m:.0} m")
    } else if km < 1.0e6 {
        format!("{km:.0} km")
    } else {
        format!("{:.1} million km", km / 1.0e6)
    }
}

/// A span of time in a few plain words.
pub(crate) fn span_words(s: f64) -> String {
    let s = s.max(0.0);
    let (m, h, d) = (s / 60.0, s / 3600.0, s / sse_core::quantity::consts::DAY);
    if s < 120.0 {
        format!("{s:.0} s")
    } else if m < 120.0 {
        format!("{m:.0} min")
    } else if h < 48.0 {
        format!("{h:.1} h")
    } else {
        format!("{d:.0} days")
    }
}
