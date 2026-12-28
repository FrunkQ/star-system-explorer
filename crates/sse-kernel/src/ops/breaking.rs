//! DS1: the game master destroys a ship. How near its hull is to its limit,
//! the break itself, and taking it back. The sums are sse-nav `breakup`; the
//! one event is sse-trigger `broken`; `ships_at` hands out where the pieces are.

use crate::protocol::args;
use crate::*;
use sse_nav::breakup::{self, Ship, Turn};
use sse_nav::build::ShipParts;
use std::collections::BTreeMap;

/// The cause that sets charges off; any other is a hull giving way.
const SELF_DESTRUCT: &str = "self_destruct";

/// What is asked of a craft's hull.
struct Hull<'a> {
    at_m: &'a BTreeMap<String, [f64; 3]>,
    outside_pa: Option<f64>,
    at_s: i64,
}

fn finite(what: &str, v: Option<f64>) -> Result<(), Response> {
    match v {
        Some(x) if !(x.is_finite() && x >= 0.0) => Err(err(
            "bad_value",
            format!("{what} must be zero or more, got {x}"),
        )),
        _ => Ok(()),
    }
}

impl Kernel {
    /// The craft as bodies held together: its design in the state it stands
    /// in, what its tanks hold now, and how it turns.
    fn hull_of(&mut self, a: &Address, h: &Hull) -> Result<(Ship, breakup::Rules), Response> {
        let no = |m: String| err("craft_refused", m);
        finite("outside_pa", h.outside_pa)?;
        if h.at_m.values().flatten().any(|x| !x.is_finite()) {
            return Err(err("bad_value", "at_m must be three numbers a part"));
        }
        let u = self.universe()?;
        let st = u.chronicle.state_at(UniverseTime::seconds(h.at_s));
        let word = |field: &str, key: &str| match st.get(a, field) {
            Some(Value::Map(m)) => match m.get(key) {
                Some(Value::Text(t)) => Some(t.clone()),
                _ => None,
            },
            _ => None,
        };
        let id = word("construct.design", "design").ok_or_else(|| {
            no(format!(
                "{a} has no design, so there is nothing to say how it is held together: give it one"
            ))
        })?;
        let state = word("construct.state", "state");
        let own = sse_trigger::mount::heading_now(&st, a, h.at_s).and_then(|x| x.spin(h.at_s));
        let held_kg = match u
            .record
            .state_at(UniverseTime::seconds(h.at_s))
            .get(a, "fuel.propellant")
        {
            Some(Value::Float(x)) => Some(*x),
            Some(Value::Int(n)) => Some(*n as f64),
            _ => None,
        };
        let parts = sse_physics::read::<ShipParts>();
        if parts.real.contains(&id) {
            return Err(no(
                "a craft that really flew is not destroyed here: its loss is never a show".into(),
            ));
        }
        let rules = parts.rules.breakup.clone().ok_or_else(|| {
            no("no pack on the stack says how a ship breaks up (ship_design.breakup)".into())
        })?;
        let d = self.design_in(&id, Some(h.at_s))?;
        let built = crate::ship_states::recipe_of(&d)?
            .filter(|r| !r.parts.is_empty())
            .ok_or_else(|| {
                no(format!(
                    "{} is not built of parts, so there is nothing to say where it breaks",
                    if d.name.is_empty() { &id } else { &d.name }
                ))
            })?;
        let now = d.states.iter().find(|s| Some(&s.id) == state.as_ref());
        let recipe = match now {
            Some(s) => crate::ship_states::standing(&d.states, &built, &s.id)?,
            None => built,
        };
        let year = d.year.map(|y| y as f64);
        let (stores, t) =
            crate::ship_sums::totals_of(&parts, &self.observe.reference, &recipe, year);
        let bodies = breakup::bodies(&recipe, &parts.palette, &stores, &t, h.at_m, held_kg);
        // Its state's turns, as its sums give them; a turn of its own on the record wins over the whole's.
        let mut whole = own.map(|s| (s.hz * 60.0, s.axis));
        let mut turns: Vec<Turn> = vec![];
        if let Some(s) = now.filter(|s| s.spin.is_some() || !s.sections.is_empty()) {
            let ask: Request = serde_json::from_value(
                serde_json::json!({"op": "ship_sums", "design": id, "at_s": h.at_s}),
            )
            .expect("a design and a date are a whole ship_sums ask");
            let Response::ShipSumsAre { sums } = self.dispatch(ask)? else {
                return Err(err("internal", "ship_sums gave no sums"));
            };
            let row = sums["states"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|r| r["id"] == s.id.as_str())
                .cloned()
                .unwrap_or_default();
            if whole.is_none() {
                let axis = s.spin.as_ref().and_then(|x| x.axis);
                whole = row["spin"]["rpm"]
                    .as_f64()
                    .map(|rpm| (rpm, axis.unwrap_or([1.0, 0.0, 0.0])));
            }
            let rpm: Vec<f64> = s
                .sections
                .iter()
                .map(|x| {
                    row["sections"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .find(|r| r["parts"] == serde_json::json!(x.parts))
                        .and_then(|r| r["rpm"].as_f64())
                        .unwrap_or(0.0)
                })
                .collect();
            turns = breakup::turns(&recipe, &bodies, whole, &s.sections, &rpm);
        } else if whole.is_some() {
            turns = breakup::turns(&recipe, &bodies, whole, &[], &[]);
        }
        Ok((
            Ship {
                bodies,
                turns,
                outside_pa: h.outside_pa.unwrap_or(0.0),
            },
            rules,
        ))
    }

    pub(crate) fn craft_limits(
        &mut self,
        args::CraftLimits {
            address,
            at_m,
            push_m_s2,
            outside_pa,
            at_s,
        }: args::CraftLimits,
    ) -> Result<Response, Response> {
        finite("push_m_s2", push_m_s2)?;
        let a = in_universe(&self.universe()?.root, &address)?;
        let (ship, rules) = self.hull_of(
            &a,
            &Hull {
                at_m: &at_m,
                outside_pa,
                at_s,
            },
        )?;
        Ok(Response::CraftLimitsAre {
            limits: serde_json::to_value(ship.limits(&rules, push_m_s2)).expect("plain"),
        })
    }

    pub(crate) fn destroy_craft(
        &mut self,
        args::DestroyCraft {
            address,
            cause,
            at_m,
            push_m_s2,
            outside_pa,
            heading,
            told,
            fixture,
            nav,
            system,
            at_s,
        }: args::DestroyCraft,
    ) -> Result<Response, Response> {
        let no = |m: String| err("craft_refused", m);
        finite("push_m_s2", push_m_s2)?;
        let at = UniverseTime::seconds(at_s);
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let st = u.chronicle.state_at(at);
        if st.get(&a, sse_trigger::broken::BROKEN).is_some() {
            return Err(no(format!("{a} is broken up already")));
        }
        if let Some(m) = st.facts.get(&a).and_then(sse_trigger::mount::mount_of) {
            return Err(no(format!("{a} is attached to {}: detach it first", m.on)));
        }
        let eph = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?
            .ok_or_else(|| no("say which system it is in".into()))?;
        // How it moves and stands that second: the pieces start from there.
        let (r, v, body) = flights::free_state(u, &a, at_s, &eph).ok_or_else(|| {
            no(format!(
                "{a} is not in orbit or on its way through space at that second; a wreck on the ground or in the air is still to come"
            ))
        })?;
        let stands = sse_trigger::mount::heading_now(&st, &a, at_s)
            .or(heading)
            .map(|h| h.at(at_s));
        let axes = stands
            .and_then(|h| {
                let (f, _) = sse_nav::flightlog::heading_frame(h.of.word(), r, v, body)?;
                let own = h.axes()?;
                Some(
                    [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]].map(|x| {
                        let p = own.turn(x);
                        [0, 1, 2].map(|i| f[0][i] * p[0] + f[1][i] * p[1] + f[2][i] * p[2])
                    }),
                )
            })
            .unwrap_or([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]);
        let (ship, rules) = self.hull_of(
            &a,
            &Hull {
                at_m: &at_m,
                outside_pa,
                at_s,
            },
        )?;
        // Everything that can be refused has been: now it is written.
        let u = self.universe()?;
        let seed = u.seed;
        let mut notes = vec![];
        let mut let_go = vec![];
        for (c, _) in sse_trigger::mount::carried_by(&st, &a) {
            self.release_construct(args::ReleaseConstruct {
                address: c.to_string(),
                from: None,
                push_m_s: None,
                fixture: fixture.clone(),
                nav: nav.clone(),
                system: system.clone(),
                at_s,
            })?;
            let_go.push(c.to_string());
        }
        if !let_go.is_empty() {
            notes.push("what was attached to it was let go first, and is still close by".into());
        }
        let stream = sse_core::draw::Stream::new("ship.breakup.v1").expect("a valid stream name");
        let draws = sse_core::draw::Draws::new(seed, a.clone(), stream);
        // Each second its own run of numbers, so a break taken back and done again later is another.
        let from = (at_s as u64).wrapping_mul(1024);
        let draw = |n: u64| draws.unit(from.wrapping_add(n));
        let broken = if cause == SELF_DESTRUCT {
            ship.scuttle(&rules, &draw)
        } else {
            ship.collapse(&rules, push_m_s2, &draw)
        };
        let mut fact = serde_json::to_value(&broken).expect("plain");
        fact["cause"] = cause.into();
        fact["at_s"] = at_s.into();
        fact["axes"] = serde_json::json!(axes);
        fact[sse_trigger::broken::TOLD] = told.unwrap_or(false).into();
        let u = self.universe()?;
        let id = sse_trigger::broken::breaks(
            &mut u.chronicle,
            &u.root,
            &a,
            json_to_value(&fact).map_err(|e| err("internal", e))?,
            at,
            &Publisher::new("gm", "break", "1"),
        )
        .map_err(no)?;
        Ok(Response::CraftBroken {
            address: a.to_string(),
            broken: fact,
            let_go,
            notes,
            event_id: id.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn amend_break(
        &mut self,
        args::AmendBreak {
            address,
            told,
            at_s,
        }: args::AmendBreak,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let id = sse_trigger::broken::amend(
            &mut u.chronicle,
            &u.root,
            &a,
            told,
            UniverseTime::seconds(at_s),
            &Publisher::new("gm", "break", "1"),
        )
        .map_err(|e| err("craft_refused", e))?;
        Ok(Response::BreakAmended {
            address: a.to_string(),
            broken: told.is_some(),
            event_id: id.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }
}
