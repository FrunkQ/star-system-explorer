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
const DAY_S: f64 = sse_core::sheet::DAY;

/// The most a stop's hold stretches at full slack and the highest draw:
/// 1 doubles it (ship roles design 4.3, "Bob at worst doubles his stay").
/// A default for now; a pack number when a pack needs another.
pub(crate) const MAX_SLACK: f64 = 1.0;

/// Discipline when neither the ship nor its owner has one (design 4.3).
pub(crate) const DEFAULT_DISCIPLINE: f64 = 0.5;

/// The keyed stream a stop's lateness is drawn from.
const SLACK_STREAM: &str = "orders.slack.v1";

/// One stop of a `fly`: a place, the aim there, the days held before slack.
#[derive(Clone)]
struct FlyStop {
    to: String,
    aim: sse_nav::canfly::Aim,
    hold_days: f64,
    /// RF3: fill the tanks and make up the stores before going on.
    refuel: bool,
    /// The same, but only where it can.
    if_can: bool,
    /// How much fuel to leave with, tonnes; full tanks unless given.
    amount_t: Option<f64>,
}

/// Fields a stop will carry once ship roles pick and work (RO4); refused in words until then.
const LATER: [&str; 2] = ["pick", "what"];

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
        if !matches!(k.as_str(), "to" | "aim" | "hold_days" | "do" | "amount_t") {
            return Err(bad(format!(
                "{k} is not a stop field (to, aim, hold_days, do, amount_t)"
            )));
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
    let (refuel, if_can) = match o.get("do").map(|d| d.as_str()) {
        None | Some(Some("none")) => (false, false),
        Some(Some("refuel")) => (true, false),
        Some(Some("refuel_if_can")) => (true, true),
        Some(d) => {
            return Err(bad(format!(
                "do is one of none, refuel, refuel_if_can; {} is for ship roles that work, not built yet (RO4)",
                d.unwrap_or("anything else")
            )))
        }
    };
    if refuel && aim == sse_nav::canfly::Aim::FlyPast {
        return Err(bad(
            "a ship that flies past takes nothing on: hold, dock or land".into(),
        ));
    }
    let amount_t = match o.get("amount_t") {
        None => None,
        Some(_) if !refuel => return Err(bad("amount_t goes with do: refuel".into())),
        Some(a) => Some(
            a.as_f64()
                .filter(|a| a.is_finite() && *a > 0.0)
                .ok_or_else(|| bad("amount_t is tonnes, more than 0".into()))?,
        ),
    };
    Ok(FlyStop {
        to,
        aim,
        hold_days,
        refuel,
        if_can,
        amount_t,
    })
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

/// A whole-second date as the planner's double (`plan_route` and `can_fly`
/// take seconds as JSON numbers), exact through `Instant::since`.
fn api_seconds(t: i64) -> f64 {
    sse_core::time::Instant::seconds(t).since(sse_core::time::Instant::ORIGIN)
}

/// How a `fly` is flown, whatever its stops.
struct Way {
    prefer: &'static str,
    max_leg_days: Option<f64>,
    fixture: Option<String>,
    nav: Option<sse_nav::NavSystem>,
    system: Option<String>,
    at_s: i64,
    /// The stack keeps what the tanks hold.
    tank_kind: bool,
}

/// What of it is laid out so far: the legs, the stops' holds, and when and where the last one leaves it.
struct Flown {
    legs: Vec<serde_json::Value>,
    holds: Vec<serde_json::Value>,
    t: i64,
    here: String,
    verdict: serde_json::Value,
}

impl Flown {
    /// The stops judged so far, and the worst of what was said of them.
    fn judged(&mut self, v: serde_json::Value) {
        if self.verdict.is_null() {
            self.verdict = v;
            return;
        }
        let more = v["stops"].as_array().cloned().unwrap_or_default();
        if let Some(s) = self.verdict["stops"].as_array_mut() {
            s.extend(more);
        }
        if v["can"] == "cost" {
            self.verdict["can"] = v["can"].clone();
        }
        self.verdict["words"] = v["words"].clone();
    }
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
        let stops = stops
            .iter()
            .enumerate()
            .map(|(i, s)| stop_of(i, s))
            .collect::<Result<Vec<_>, _>>()?;
        let c = in_universe(&self.universe()?.root, &construct)?;
        let reg = self.observe.record.clone();
        let ship = match ship {
            Some(s) => s,
            None => {
                let s = crate::nav::ship_arg(self.ship_of_construct(&c, at_s)?)?;
                // It leaves with what its tanks hold by then, where the record says (RF3).
                match kept_number(self.universe()?, &reg, &c, "fuel.propellant", depart_s) {
                    Some(kg) => {
                        let mut s = crate::nav::ship(&crate::nav::nav_settings(), &s)?;
                        s.propellant_t = Some(kg / crate::budgets::KG_PER_T);
                        crate::nav::ShipArg::Built(Box::new(s))
                    }
                    None => s,
                }
            }
        };
        // The slack, and the stop count its draws start from.
        let tank_kind = reg.get("fuel.propellant").is_some();
        let (slack, slack_from, made, seed) = {
            let u = self.universe()?;
            let (d, from) = discipline_of(u, &reg, &c, at_s);
            let made = kept_number(u, &reg, &c, "orders.stops_made", at_s)
                .filter(|n| n.is_finite() && *n >= 0.0)
                .map_or(0, |n| n as u64);
            (1.0 - d, from, made, u.seed)
        };
        let late = |i: usize| lateness(&seed, &c, slack, made + i as u64);

        // A stop at a station afloat in a world's air is a trip to the world, and a dive from orbit and back (DV1).
        let in_air = fixture.is_none();
        let mut stations = vec![];
        for s in &stops {
            stations.push(if in_air {
                self.afloat_at(&s.to, at_s)?
            } else {
                None
            });
        }
        let start = match in_air.then(|| self.afloat_at(&from, at_s)).transpose()? {
            Some(Some(world)) => world,
            _ => from,
        };
        let way = Way {
            prefer,
            max_leg_days,
            fixture: fixture.clone(),
            nav: nav.clone(),
            system: system.clone(),
            at_s,
            tank_kind,
        };
        let mut flown = Flown {
            legs: vec![],
            holds: vec![],
            t: depart_s,
            here: start,
            verdict: serde_json::Value::Null,
        };
        let mut ship = ship;
        let mut first = 0;
        while first < stops.len() {
            let dives = (first..stops.len()).find(|i| stations[*i].is_some());
            let last = dives.unwrap_or(stops.len() - 1);
            let mut part: Vec<FlyStop> = stops[first..=last].to_vec();
            if let (Some(world), Some(s)) = (&stations[last], part.last_mut()) {
                *s = FlyStop {
                    to: world.clone(),
                    aim: sse_nav::canfly::Aim::Hold,
                    hold_days: 0.0,
                    refuel: false,
                    if_can: false,
                    amount_t: None,
                };
            }
            // It may be in orbit round that world already: then only the dive is to fly.
            let only_dive = part.len() == 1 && dives.is_some() && part[0].to == flown.here;
            if !only_dive {
                self.fly_legs(&c, &ship, &part, &way, &|i| late(first + i), &mut flown)?;
            }
            if let (Some(i), Some(world)) = (dives, &stations[last]) {
                let left = self.dive_at(&c, &ship, &stops[i], world, &way, late(i), &mut flown)?;
                let mut s = crate::nav::ship(&crate::nav::nav_settings(), &ship)?;
                s.propellant_t = Some(left / crate::budgets::KG_PER_T);
                ship = crate::nav::ShipArg::Built(Box::new(s));
            }
            first = last + 1;
        }
        let Flown {
            legs,
            holds,
            verdict,
            ..
        } = flown;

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

    /// The legs to `stops` one after another from where `flown` has come to: judged whole, then each planned.
    fn fly_legs(
        &mut self,
        c: &Address,
        ship: &crate::nav::ShipArg,
        stops: &[FlyStop],
        way: &Way,
        late: &dyn Fn(usize) -> f64,
        flown: &mut Flown,
    ) -> Result<(), Response> {
        let reg = self.observe.record.clone();
        let Way {
            prefer,
            max_leg_days,
            fixture,
            nav,
            system,
            at_s,
            tank_kind,
        } = way;
        let (at_s, max_leg_days, tank_kind) = (*at_s, *max_leg_days, *tank_kind);
        let (depart_s, from) = (flown.t, flown.here.clone());
        let lots = if stops.iter().any(|s| s.refuel) {
            crate::resupply::short(self.universe()?, &reg, c, depart_s)
        } else {
            vec![]
        };
        let mut stores: BTreeMap<String, f64> = BTreeMap::new();
        for l in &lots {
            *stores.entry(l.what.clone()).or_insert(0.0) += (l.most - l.now) * l.unit_kg;
        }

        // Judged first, the whole itinerary with the tanks carried on: a no flies nothing.
        let judged = self.can_fly(args::CanFly {
            ship: ship.clone(),
            from: from.clone(),
            stops: stops
                .iter()
                .map(|s| sse_nav::canfly::Stop {
                    to: s.to.clone(),
                    aim: s.aim,
                    refuel: s.refuel,
                    if_can: s.if_can,
                    aboard_t: s.amount_t,
                    stores: if s.refuel {
                        stores.clone()
                    } else {
                        BTreeMap::new()
                    },
                })
                .collect(),
            cargo_t: None,
            depart_s: Some(api_seconds(depart_s)),
            window_days: max_leg_days,
            // The legs fly commits go straight to each stop: judge those.
            direct: Some(true),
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

        // Each leg planned from where the last one left it, back to back.
        let mut given: BTreeMap<Address, f64> = BTreeMap::new();
        let mut t = depart_s;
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
                depart_s: Some(api_seconds(t)),
                // A leg can take no longer than its limit, waiting included,
                // so no window past it is worth searching.
                window_days: max_leg_days,
                prefer: Some((*prefer).into()),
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
                    // The verdict counts tonnes; the kept level holds kg (fact table).
                    let kg = left.max(0.0) * crate::budgets::KG_PER_T;
                    tanks.insert("fuel.propellant".into(), kg.into());
                }
            }
            let refuel_s = sse_nav::settings().voyage.refuel_days * DAY_S;
            let mut leg = serde_json::json!({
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
            });
            let did = &verdict["stops"][i];
            let filled = s.refuel && (did["refuel"].is_object() || did["stores"].is_object());
            if filled {
                let r = self.refuel_of(c, &verdict["stops"][i], &lots, &mut given, refuel_s)?;
                leg["refuel"] = serde_json::to_value(r).expect("plain data");
            }
            flown.legs.push(leg);
            // Only stopped time stretches; a fly-past never stops.
            let base = if s.aim == sse_nav::canfly::Aim::FlyPast {
                0.0
            } else {
                // It stays at least as long as filling up takes.
                (s.hold_days * DAY_S).max(if filled { refuel_s } else { 0.0 })
            };
            let stretch = late(i);
            let hold_s = (base * (1.0 + stretch)).round() as i64;
            flown.holds.push(serde_json::json!({
                "to": s.to,
                "arrive_s": to_s,
                "hold_s": hold_s,
                "slack_s": hold_s - base.round() as i64,
                "leave_s": to_s + hold_s,
            }));
            t = to_s + hold_s;
            here = s.to.clone();
        }
        flown.t = t;
        flown.here = here;
        flown.judged(verdict);
        Ok(())
    }

    /// The world whose air a place floats in, when it is a station that does.
    fn afloat_at(&mut self, place: &str, at_s: i64) -> Result<Option<String>, Response> {
        let Ok(a) = place.parse::<Address>() else {
            return Ok(None);
        };
        let u = self.universe()?;
        let root = u.root.clone();
        Ok(
            crate::flights::root_piece(&u.record, &root, &a, at_s).and_then(|(_, _, p)| {
                match p.state {
                    sse_nav::flightlog::State::Aloft { body, .. } => Some(body),
                    _ => None,
                }
            }),
        )
    }

    /// From orbit round `world` down to the station of a stop, and back up once it has stayed and filled up. What is
    /// aboard in orbit again, kg.
    #[allow(clippy::too_many_arguments)]
    fn dive_at(
        &mut self,
        c: &Address,
        ship: &crate::nav::ShipArg,
        stop: &FlyStop,
        world: &str,
        way: &Way,
        stretch: f64,
        flown: &mut Flown,
    ) -> Result<f64, Response> {
        let kg = crate::budgets::KG_PER_T;
        let came = crate::nav::ship(&crate::nav::nav_settings(), ship)?;
        let aboard_t = flown.verdict["stops"]
            .as_array()
            .and_then(|s| s.last()?["propellant_left_t"].as_f64())
            .unwrap_or(came.propellant());
        let name = {
            let u = self.universe()?;
            let st = u.chronicle.state_at(UniverseTime::seconds(way.at_s));
            let text = |v: Option<&sse_core::cbor::Value>, k: &str| match v {
                Some(sse_core::cbor::Value::Map(m)) => match m.get(k) {
                    Some(sse_core::cbor::Value::Text(t)) => Some(t.clone()),
                    _ => None,
                },
                _ => None,
            };
            let design = text(st.get(c, "construct.design"), "design").ok_or_else(|| {
                err(
                    "cannot_fly",
                    format!("{c} has no build, so nothing says how it would stand a dive"),
                )
            })?;
            let station: Option<Address> = stop.to.parse().ok();
            let name = station.and_then(|a| match st.get(&a, "name") {
                Some(sse_core::cbor::Value::Text(t)) => Some(t.clone()),
                _ => None,
            });
            (design, name.unwrap_or_else(|| stop.to.clone()))
        };
        let (design, name) = name;
        let stays_s = stop.hold_days * DAY_S * (1.0 + stretch);
        let ask = |takes_t: f64| args::PlanDive {
            world: world.to_string(),
            lat: None,
            bar: None,
            station: Some(stop.to.clone()),
            ship: Some(c.to_string()),
            ahead: Some(true),
            lon: None,
            start_s: Some(flown.t),
            craft: serde_json::json!({ "design": design }),
            aboard_t: Some(aboard_t),
            docked: None,
            takes_t: Some(takes_t),
            stays_s: Some(stays_s),
            parking_radii: None,
            at_s: Some(way.at_s),
            true_limit: None,
        };
        let plan = |k: &mut Self, takes_t: f64| match k.plan_dive(ask(takes_t))? {
            Response::DivePlanned { dive } => Ok(dive),
            _ => Err(err("internal", "plan_dive gave no dive")),
        };
        let full_t = came.wet_t - came.dry_t;
        let mut d = plan(self, if stop.refuel { full_t } else { 0.0 })?;
        if let (Some(leave), Some(got)) = (stop.amount_t, d["at_level_kg"].as_f64()) {
            d = plan(self, (leave - got / kg).max(0.0))?;
        }
        let dry = stop.refuel && !matches!(d["refuel"]["answer"].as_str(), Some("yes" | "some"));
        let why = if d["can"] != true {
            Some(
                d["words"]
                    .as_str()
                    .unwrap_or("it can't dive there")
                    .to_string(),
            )
        } else if dry {
            Some(match d["refuel"]["words"].as_str() {
                Some(w) => format!("the station {w}"),
                None => "nothing says what the ship burns".into(),
            })
        } else {
            None
        };
        if let Some(why) = why {
            if stop.if_can {
                return Ok(aboard_t * kg);
            }
            let to = if stop.refuel { "refuel at" } else { "stop at" };
            return Err(err("cannot_fly", format!("cannot {to} {name}: {why}")));
        }
        let (mut down, mut up) = (d["leg_down"].clone(), d["leg_up"].clone());
        if way.tank_kind {
            down["tanks"] = serde_json::json!({"fuel.propellant": d["at_level_kg"]});
            up["tanks"] = serde_json::json!({"fuel.propellant": d["back_with_kg"]});
        }
        let [docks, leaves, back] =
            [&down["to_s"], &up["from_s"], &up["to_s"]].map(|v| v.as_i64().unwrap_or(flown.t));
        let left = d["back_with_kg"].as_f64().unwrap_or(0.0);
        flown.legs.extend([down, up]);
        flown.holds.push(serde_json::json!({
            "to": stop.to,
            "arrive_s": docks,
            "hold_s": leaves - docks,
            "slack_s": (stop.hold_days * DAY_S * stretch).round() as i64,
            // Back in orbit, where it goes on from.
            "leave_s": back,
        }));
        // The trip to the world and the dive there are the one stop that was asked for.
        let mut s = match flown
            .verdict
            .get_mut("stops")
            .and_then(|s| s.as_array_mut())
        {
            Some(a) if a.last().is_some_and(|s| s["to"] == world) => a.pop().unwrap_or_default(),
            _ => serde_json::json!({"can": "yes", "days": (docks - flown.t) as f64 / DAY_S}),
        };
        for (k, v) in [
            ("to", stop.to.clone().into()),
            ("name", name.into()),
            ("aim", "dock".into()),
            ("words", d["words"].clone()),
            ("propellant_left_t", (left / kg).into()),
            ("refuel", d["refuel"].clone()),
            ("world", world.into()),
        ] {
            s[k] = v;
        }
        let can = s["can"].clone();
        flown.judged(serde_json::json!({
            "can": can, "words": d["words"], "stops": [s], "fails": [], "missing": [],
        }));
        flown.t = back;
        flown.here = world.to_string();
        Ok(left)
    }
}

impl Kernel {
    /// What a refuelling stop leaves (RF3), off its verdict: the fuel tank's
    /// level, each store made up (the emptiest lot of a kind first come), and
    /// what the world gave for them.
    fn refuel_of(
        &self,
        c: &Address,
        stop: &serde_json::Value,
        lots: &[crate::resupply::Lot],
        given: &mut BTreeMap<Address, f64>,
        refuel_s: f64,
    ) -> Result<crate::flights::Refuel, Response> {
        use crate::flights::RefuelSet;
        let set = |address: &Address, kind: &str, value: f64| RefuelSet {
            address: address.to_string(),
            kind: kind.into(),
            value: Some(value),
            add: None,
        };
        let takes_of = |v: &serde_json::Value| -> Vec<sse_nav::refuel::Take> {
            serde_json::from_value(v["takes"].clone()).unwrap_or_default()
        };
        let mut sets = vec![];
        let mut takes = takes_of(&stop["refuel"]);
        let mut fuel_kg = 0.0;
        if let Some(most) = stop["refuel"]["most_kg"].as_f64() {
            let had = stop["propellant_left_t"].as_f64().unwrap_or(0.0) * crate::budgets::KG_PER_T;
            fuel_kg = (most - had).max(0.0);
            sets.push(set(c, "fuel.propellant", most));
        }
        for (what, got) in stop["stores"].as_object().into_iter().flatten() {
            takes.extend(takes_of(got));
            let mut left = got["kg"].as_f64().unwrap_or(0.0);
            for l in lots.iter().filter(|l| l.what == *what) {
                let so_far = given.entry(l.address.clone()).or_insert(0.0);
                let kg = left.min((l.most - l.now) * l.unit_kg - *so_far);
                if kg > 0.0 {
                    left -= kg;
                    *so_far += kg;
                    sets.push(set(
                        &l.address,
                        "aboard.amount",
                        l.now + *so_far / l.unit_kg,
                    ));
                }
            }
        }
        // A world of the record gives it up; a fixture's place keeps no amounts.
        let world = stop["world"]
            .as_str()
            .filter(|t| t.parse::<Address>().is_ok());
        if let (Some(world), false) = (world, takes.is_empty()) {
            let gone = crate::resupply::used(
                &takes,
                &sse_nav::settings().voyage.refuel,
                &self.observe.resources,
                &self.observe.reference,
            )?;
            sets.extend(gone.into_iter().map(|(kind, kg)| RefuelSet {
                address: world.to_string(),
                kind: crate::inventory::extracted_kind(&kind),
                value: None,
                add: Some(kg),
            }));
        }
        Ok(crate::flights::Refuel {
            after_s: refuel_s.round() as i64,
            fuel_kg,
            words: stop["words"].as_str().unwrap_or_default().to_string(),
            sets,
        })
    }
}

/// What a tick of the orders did: the report line and the next wake.
pub(crate) struct OrdersFlown {
    pub line: serde_json::Value,
    pub wake_s: Option<i64>,
}

/// A kept value at `a` as of `at_s` as JSON, when one was set.
fn kept_json(
    u: &Universe,
    reg: &sse_record::Registry,
    a: &Address,
    kind: &str,
    at_s: i64,
) -> Option<serde_json::Value> {
    sse_record::kept_at(&u.record, reg, a, UniverseTime::seconds(at_s))
        .into_iter()
        .find(|k| k.kind == kind)
        .and_then(|k| serde_json::to_value(&k.value).ok())
}

/// A standing stop as `fly` takes it: a bare place name or `{to, aim?, hold_days?}`.
fn order_stop(v: &serde_json::Value) -> serde_json::Value {
    match v {
        serde_json::Value::String(to) => serde_json::json!({ "to": to }),
        other => other.clone(),
    }
}

/// The system a construct is in: the nearest `sys:` above it.
fn system_of(c: &Address) -> Option<String> {
    system_in(&c.to_string())
}

/// As `system_of`, of an address as text.
pub(crate) fn system_in(text: &str) -> Option<String> {
    let i = text.find("/sys:")?;
    let rest = &text[i + 1..];
    let end = rest.find('/').map_or(text.len(), |j| i + 1 + j);
    Some(text[..end].to_string())
}

impl Kernel {
    /// The construct's own ship (RO2): its kept design summed as
    /// `ship_sums` sums it (`construct.design` `{design}`), else the nav
    /// ship template it names (`construct.nav_ship`).
    pub(crate) fn ship_of_construct(
        &mut self,
        c: &Address,
        at_s: i64,
    ) -> Result<serde_json::Value, Response> {
        let (design, nav_ship, state) = {
            let u = self.universe()?;
            let st = u.chronicle.state_at(UniverseTime::seconds(at_s));
            if st.get(c, sse_trigger::broken::BROKEN).is_some() {
                return Err(err(
                    "craft_refused",
                    format!("{c} is broken up: it flies nowhere now"),
                ));
            }
            let design = match st.get(c, "construct.design") {
                Some(sse_core::cbor::Value::Map(m)) => match m.get("design") {
                    Some(sse_core::cbor::Value::Text(t)) => Some(t.clone()),
                    _ => None,
                },
                _ => None,
            };
            let nav_ship = match st.get(c, "construct.nav_ship") {
                Some(sse_core::cbor::Value::Text(t)) => Some(t.clone()),
                _ => None,
            };
            // YD19: the state it was put in by then (`construct.state` `{state}`).
            let state = match st.get(c, "construct.state") {
                Some(sse_core::cbor::Value::Map(m)) => match m.get("state") {
                    Some(sse_core::cbor::Value::Text(t)) => Some(t.clone()),
                    _ => None,
                },
                _ => None,
            };
            (design, nav_ship, state)
        };
        if let Some(id) = design {
            // A state its design no longer names (edited since) counts for
            // nothing: the ship flies as built.
            let state = match state {
                Some(s) => self
                    .design_in(&id, Some(at_s))?
                    .states
                    .iter()
                    .any(|x| x.id == s)
                    .then_some(s),
                None => None,
            };
            let ask: Request = serde_json::from_value(
                serde_json::json!({"op": "ship_sums", "design": id, "at_s": at_s, "state": state}),
            )
            .expect("a design and a date are a whole ship_sums ask");
            let sums = self.dispatch(ask)?;
            let Response::ShipSumsAre { sums } = sums else {
                return Err(err("internal", "ship_sums gave no sums"));
            };
            return Ok(sums["record"].clone());
        }
        nav_ship.map(serde_json::Value::String).ok_or_else(|| {
            err(
                "no_ship",
                format!("{c} has no ship: give it a design (construct.design) or a nav ship (construct.nav_ship)"),
            )
        })
    }

    /// Keep why a ship's orders cannot go on (RF3), or clear it once they do,
    /// so its card says so until they are changed.
    pub(crate) fn keep_stuck(
        &mut self,
        c: &Address,
        at_s: i64,
        program: &str,
        why: Option<&str>,
    ) -> Result<(), Response> {
        const STUCK: &str = "orders.stuck";
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        if reg.get(STUCK).is_none()
            || kept_json(u, &reg, c, STUCK, at_s)
                .as_ref()
                .and_then(|v| v.as_str())
                == why
        {
            return Ok(());
        }
        sse_record::set_kept(
            &mut u.record,
            &reg,
            &sse_record::KeptSet {
                address: c.clone(),
                kind: STUCK.into(),
                value: why.map(|w| sse_core::cbor::Value::Text(w.into())),
                writer: format!("program.{program}"),
                reason: None,
                causes: vec![],
            },
            UniverseTime::seconds(at_s),
            &sse_chronicle::Publisher::new("program", program, "1"),
        )
        .map_err(|e| err("record", e.to_string()))?;
        Ok(())
    }

    /// One tick of a ship's standing orders (RO2, design 4.4 and 4.5): fly
    /// the next `orders.horizon` of its `orders.stops` from where the last
    /// one left it, leaving now, count them in `orders.stops_made`, and wake
    /// when the last of them has been held. Orders done (`once`, all made)
    /// fly nothing and sleep.
    pub(crate) fn fly_orders(
        &mut self,
        c: &Address,
        at_s: i64,
        program: &str,
        fixture: Option<String>,
    ) -> Result<OrdersFlown, Response> {
        let reg = self.observe.record.clone();
        let (stops, made, looped, horizon, drive, max_leg_days, home) = {
            let u = self.universe()?;
            let stops: Vec<serde_json::Value> = kept_json(u, &reg, c, "orders.stops", at_s)
                .and_then(|v| v.as_array().cloned())
                .unwrap_or_default();
            let made = kept_number(u, &reg, c, "orders.stops_made", at_s)
                .filter(|n| n.is_finite() && *n >= 0.0)
                .map_or(0usize, |n| n as usize);
            let looped = kept_json(u, &reg, c, "orders.repeat", at_s).is_some_and(|v| v == "loop");
            let horizon = kept_number(u, &reg, c, "orders.horizon", at_s)
                .map_or(2, |h| h.clamp(1.0, 8.0) as usize);
            let drive = kept_json(u, &reg, c, "orders.drive", at_s)
                .and_then(|v| v.as_str().map(str::to_string));
            // Kept in seconds (fact table); the planner counts days.
            let max_leg_days = kept_number(u, &reg, c, "orders.max_leg", at_s).map(|s| s / DAY_S);
            let home = kept_json(u, &reg, c, "orders.home", at_s)
                .and_then(|v| v.as_str().map(str::to_string));
            (stops, made, looped, horizon, drive, max_leg_days, home)
        };
        if stops.is_empty() {
            return Err(err("no_orders", format!("{c} has no orders.stops to fly")));
        }
        let n = stops.len();
        let next: Vec<serde_json::Value> = (made..made + horizon)
            .filter_map(|i| {
                if looped {
                    Some(order_stop(&stops[i % n]))
                } else {
                    stops.get(i).map(order_stop)
                }
            })
            .collect();
        if next.is_empty() {
            return Ok(OrdersFlown {
                line: serde_json::json!({"orders": "done", "stops_made": made}),
                wake_s: None,
            });
        }
        let place = |v: &serde_json::Value| v["to"].as_str().map(str::to_string);
        let from = if made > 0 {
            place(&order_stop(&stops[(made - 1) % n]))
        } else {
            // The first trip leaves from where the ship is (`orders.home`, which
            // the card writes); a round that says nothing of it starts at its end.
            home.or_else(|| looped.then(|| place(&order_stop(&stops[n - 1]))).flatten())
        }
        .ok_or_else(|| {
            err(
                "no_orders",
                format!("{c} has no place to start from: set orders.home"),
            )
        })?;
        let system = if fixture.is_some() {
            None
        } else {
            Some(
                system_of(c)
                    .ok_or_else(|| err("no_orders", format!("{c} is in no system to fly in")))?,
            )
        };
        let flown = self.fly(args::Fly {
            construct: c.to_string(),
            ship: None,
            from: from.clone(),
            stops: next.clone(),
            drive,
            max_leg_days,
            depart_s: at_s,
            accel_g: None,
            writer: Some(format!("program.{program}")),
            at_s,
            fixture,
            nav: None,
            system,
        })?;
        let Response::Flown { flight, holds, .. } = flown else {
            return Err(err("internal", "fly gave no flight"));
        };
        let wake_s = holds
            .as_array()
            .and_then(|h| h.last())
            .and_then(|h| h["leave_s"].as_i64());
        let now_made = made + next.len();
        {
            let u = self.universe()?;
            sse_record::set_kept(
                &mut u.record,
                &reg,
                &sse_record::KeptSet {
                    address: c.clone(),
                    kind: "orders.stops_made".into(),
                    value: Some(sse_core::cbor::Value::Int(now_made as i128)),
                    writer: format!("program.{program}"),
                    reason: Some(format!("flew {} stop(s) from {from}", next.len())),
                    causes: vec![],
                },
                UniverseTime::seconds(at_s),
                &sse_chronicle::Publisher::new("program", program, "1"),
            )
            .map_err(|e| err("record", e.to_string()))?;
        }
        Ok(OrdersFlown {
            line: serde_json::json!({
                "flight": flight,
                "from": from,
                "stops": next.iter().filter_map(place).collect::<Vec<_>>(),
                "stops_made": now_made,
                "holds": holds,
            }),
            wake_s,
        })
    }
}
