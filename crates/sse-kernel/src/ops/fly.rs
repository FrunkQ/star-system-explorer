//! RO1: ships that fly themselves, the `fly` command (ship roles design 4.2
//! and 4.3, `handover/design/SSE4-ships-by-role-design.md`). One step that
//! plans each leg as `plan_route` does, judges the whole itinerary as
//! `can_fly` does, and writes the legs through `commit_flight` itself: no
//! new piece kind, no second writer. A stop's hold is the wait at the start
//! of the next leg (the ship parked at the place), stretched by the ship's
//! slack.

use crate::protocol::args;
use crate::*;

/// Seconds in a day (the planner's own day).
const DAY_S: f64 = 86_400.0;

/// The most a stop's hold stretches at full slack and the highest draw:
/// 1 doubles it (ship roles design 4.3, "Bob at worst doubles his stay").
/// A pack number when base-ship-roles lands (RO2); until then this default.
pub(crate) const MAX_SLACK: f64 = 1.0;

/// Discipline when neither the ship nor its owner has one (design 4.3).
pub(crate) const DEFAULT_DISCIPLINE: f64 = 0.5;

/// The keyed stream a stop's lateness is drawn from.
const SLACK_STREAM: &str = "orders.slack.v1";

/// One stop of a `fly`: a place, the aim there, the days held before slack.
struct FlyStop {
    to: String,
    aim: sse_nav::canfly::Aim,
    hold_days: f64,
}

/// Fields a stop will carry once ship roles pick and work (RO4); refused in words until then.
const LATER: [&str; 4] = ["pick", "do", "what", "amount_t"];

fn stop_of(i: usize, v: &serde_json::Value) -> Result<FlyStop, Response> {
    let bad = |m: String| err("bad_request", format!("stops[{i}]: {m}"));
    let o = v
        .as_object()
        .ok_or_else(|| bad("a stop is {to, aim?, hold_days?}".into()))?;
    for k in o.keys() {
        if LATER.contains(&k.as_str()) {
            return Err(bad(format!(
                "{k} is for ship roles that pick and work, not built yet (RO4)"
            )));
        }
        if !matches!(k.as_str(), "to" | "aim" | "hold_days") {
            return Err(bad(format!("{k} is not a stop field (to, aim, hold_days)")));
        }
    }
    let to = o
        .get("to")
        .and_then(|t| t.as_str())
        .filter(|t| !t.is_empty())
        .ok_or_else(|| bad("names no place (to)".into()))?
        .to_string();
    let aim = match o.get("aim") {
        None => sse_nav::canfly::Aim::Hold,
        Some(a) => serde_json::from_value(a.clone())
            .map_err(|_| bad("aim is one of hold, dock, land, fly_past".into()))?,
    };
    let hold_days = match o.get("hold_days") {
        None => 0.0,
        Some(h) => h
            .as_f64()
            .filter(|h| h.is_finite() && *h >= 0.0)
            .ok_or_else(|| bad("hold_days is 0 or more".into()))?,
    };
    Ok(FlyStop { to, aim, hold_days })
}

/// A kept number at `a` as of `at_s`, when one was set.
fn kept_number(
    u: &Universe,
    reg: &sse_record::Registry,
    a: &Address,
    kind: &str,
    at_s: i64,
) -> Option<f64> {
    sse_record::kept_at(&u.record, reg, a, UniverseTime::seconds(at_s))
        .into_iter()
        .find(|k| k.kind == kind)
        .and_then(|k| match k.value {
            sse_core::cbor::Value::Float(x) => Some(x),
            sse_core::cbor::Value::Int(n) => Some(n as f64),
            _ => None,
        })
}

/// The ship's discipline and where it came from: its own (a template's
/// default is written there when it is made), else its owner's, else 0.5.
pub(crate) fn discipline_of(
    u: &Universe,
    reg: &sse_record::Registry,
    c: &Address,
    at_s: i64,
) -> (f64, String) {
    if let Some(d) = kept_number(u, reg, c, "ship.discipline", at_s) {
        return (d.clamp(0.0, 1.0), "ship".into());
    }
    let owner = sse_record::kept_at(&u.record, reg, c, UniverseTime::seconds(at_s))
        .into_iter()
        .find(|k| k.kind == "ship.owner")
        .and_then(|k| match k.value {
            sse_core::cbor::Value::Text(t) => t.parse::<Address>().ok(),
            _ => None,
        });
    if let Some(o) = owner {
        if let Some(d) = kept_number(u, reg, &o, "ship.discipline", at_s) {
            return (d.clamp(0.0, 1.0), format!("owner {o}"));
        }
    }
    (DEFAULT_DISCIPLINE, "default".into())
}

/// The stretch of a stop's hold, 0 to `MAX_SLACK` times the slack: a keyed
/// draw on the universe seed, the ship's address and its stop count, so a
/// replay is late by exactly the same.
pub(crate) fn lateness(seed: &Seed, c: &Address, slack: f64, stop_count: u64) -> f64 {
    let stream = sse_core::draw::Stream::new(SLACK_STREAM).expect("stream name");
    let d = sse_core::draw::Draws::new(*seed, c.clone(), stream);
    slack * d.unit(stop_count) * MAX_SLACK
}

impl Kernel {
    pub(crate) fn fly(
        &mut self,
        args::Fly {
            construct,
            ship,
            from,
            stops,
            drive,
            max_leg_days,
            depart_s,
            accel_g,
            writer,
            at_s,
            fixture,
            nav,
            system,
        }: args::Fly,
    ) -> Result<Response, Response> {
        let prefer = match drive.as_deref().unwrap_or("balanced") {
            "fastest" => "fastest",
            "balanced" => "balanced",
            "thrifty" => "save-fuel",
            d => {
                return Err(err(
                    "bad_request",
                    format!("drive {d:?} is one of fastest, balanced, thrifty"),
                ))
            }
        };
        if stops.is_empty() {
            return Err(err("bad_request", "fly needs at least one stop"));
        }
        if !depart_s.is_finite() {
            return Err(err("bad_request", "depart_s is a universe second"));
        }
        let stops = stops
            .iter()
            .enumerate()
            .map(|(i, s)| stop_of(i, s))
            .collect::<Result<Vec<_>, _>>()?;
        let c = in_universe(&self.universe()?.root, &construct)?;

        // Judged first, the whole itinerary with the tanks carried on: a no flies nothing.
        let judged = self.can_fly(args::CanFly {
            ship: ship.clone(),
            from: from.clone(),
            stops: stops
                .iter()
                .map(|s| sse_nav::canfly::Stop {
                    to: s.to.clone(),
                    aim: s.aim,
                })
                .collect(),
            cargo_t: None,
            depart_s: Some(depart_s),
            fixture: fixture.clone(),
            nav: nav.clone(),
            system: system.clone(),
            at_s: Some(at_s),
        })?;
        let Response::FlyVerdict { verdict } = judged else {
            return Err(err("internal", "can_fly gave no verdict"));
        };
        if verdict["can"] == "no" {
            let pass: Vec<String> = verdict["fails"]
                .as_array()
                .into_iter()
                .flatten()
                .flat_map(|f| f["would_pass"].as_array().cloned().unwrap_or_default())
                .filter_map(|w| w.as_str().map(str::to_string))
                .collect();
            let words = verdict["words"].as_str().unwrap_or("it cannot fly this");
            return Err(err(
                "cannot_fly",
                if pass.is_empty() {
                    words.to_string()
                } else {
                    format!("{words} (would pass: {})", pass.join("; "))
                },
            ));
        }

        // The slack, and the stop count its draws start from.
        let reg = self.observe.record.clone();
        let tank_kind = reg.get("fuel.propellant_t").is_some();
        let (slack, slack_from, made, seed) = {
            let u = self.universe()?;
            let (d, from) = discipline_of(u, &reg, &c, at_s);
            let made = kept_number(u, &reg, &c, "orders.stops_made", at_s)
                .filter(|n| n.is_finite() && *n >= 0.0)
                .map_or(0, |n| n as u64);
            (1.0 - d, from, made, u.seed)
        };

        // Each leg planned from where the last one left it, back to back.
        let mut legs = vec![];
        let mut holds = vec![];
        // Whole seconds from here on; the API's double is only rebuilt as
        // the request's own date plus a span.
        let t0 = depart_s.round() as i64;
        let mut t = t0;
        let mut here = from.clone();
        for (i, s) in stops.iter().enumerate() {
            let planned = self.plan_route(args::PlanRoute {
                fixture: fixture.clone(),
                nav: nav.clone(),
                system: system.clone(),
                at_s: Some(at_s),
                ports: None,
                ship: ship.clone(),
                from: serde_json::Value::String(here.clone()),
                to: Some(serde_json::Value::String(s.to.clone())),
                depart_s: Some(depart_s + (t - t0) as f64),
                window_days: None,
                prefer: Some(prefer.into()),
                rescue: None,
                aim: None,
                dials: None,
            })?;
            let Response::RoutePlanned { plan } = planned else {
                return Err(err("internal", "plan_route gave no plan"));
            };
            let k = plan["recommended"].as_u64().unwrap_or(0) as usize;
            let Some(course) = plan["candidates"].get(k) else {
                let why: Vec<String> = plan["refused"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|r| r["why"].as_str().map(str::to_string))
                    .collect();
                return Err(err(
                    "cannot_fly",
                    format!(
                        "no course from {here} to {}{}",
                        s.to,
                        if why.is_empty() {
                            String::new()
                        } else {
                            format!(": {}", why.join("; "))
                        }
                    ),
                ));
            };
            let leave = t.max(course["depart_s"].as_f64().map_or(t, |d| d.round() as i64));
            let to_s = (leave + 1).max(course["arrive_s"].as_f64().unwrap_or(0.0).round() as i64);
            let days = (to_s - t) as f64 / DAY_S;
            if let Some(m) = max_leg_days {
                if days > m {
                    return Err(err(
                        "cannot_fly",
                        format!(
                            "the leg from {here} to {} takes {days:.1} days, waiting included, over its {m} day limit",
                            s.to
                        ),
                    ));
                }
            }
            let mut tanks = serde_json::Map::new();
            if tank_kind {
                if let Some(left) = verdict["stops"][i]["propellant_left_t"].as_f64() {
                    tanks.insert("fuel.propellant_t".into(), left.max(0.0).into());
                }
            }
            legs.push(serde_json::json!({
                "from_s": t,
                "to_s": to_s,
                "mark": "planned",
                "state": {"kind": "course", "course": {"kind": "planned", "course": {
                    "from": here,
                    "to": s.to,
                    "means": "course",
                    "course": course["kind"],
                    "wait_days": (leave - t) as f64 / DAY_S,
                    "home_days": days,
                    "ship_days": days,
                    "propellant_t": course["propellant_t"],
                    "words": course["label"],
                }}},
                "tanks": tanks,
            }));
            // Only stopped time stretches; a fly-past never stops.
            let base = if s.aim == sse_nav::canfly::Aim::FlyPast {
                0.0
            } else {
                s.hold_days * DAY_S
            };
            let stretch = lateness(&seed, &c, slack, made + i as u64);
            let hold_s = (base * (1.0 + stretch)).round() as i64;
            holds.push(serde_json::json!({
                "to": s.to,
                "arrive_s": to_s,
                "hold_s": hold_s,
                "slack_s": hold_s - base.round() as i64,
                "leave_s": to_s + hold_s,
            }));
            t = to_s + hold_s;
            here = s.to.clone();
        }

        let committed = self.commit_flight(args::CommitFlight {
            construct: c.to_string(),
            legs,
            accel_g,
            writer,
            at_s,
            fixture,
            nav,
            system,
        })?;
        let Response::FlightCommitted {
            flight,
            record_hash,
        } = committed
        else {
            return Err(err("internal", "commit_flight gave no flight"));
        };
        Ok(Response::Flown {
            flight,
            verdict,
            holds: holds.into(),
            slack,
            slack_from,
            record_hash,
        })
    }
}
