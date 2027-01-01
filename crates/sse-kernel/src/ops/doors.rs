//! DK2: doors, as an order sees them with nobody looking: which a craft or a
//! building has and how each stands, whether another craft goes behind them,
//! and asking one to open. The sizes and the sums are sse-nav `doors`; where a
//! craft really stands inside is still measured from the two pictures.

use crate::protocol::args;
use crate::*;
use sse_nav::build::{BuiltPart, Recipe, ShipParts};
use sse_nav::design::Design;
use sse_nav::doors::{self, Asked, Stands};
use sse_nav::states::State;
use std::collections::BTreeMap;

/// The fact its doors are kept in, once asked one by one.
const DOORS: &str = "construct.doors";

/// A craft's design, or its own build, as it stands at a date.
struct Built {
    design: Design,
    here: Recipe,
    state: Option<State>,
    asked: BTreeMap<String, Asked>,
}

impl Built {
    fn stands(&self, p: &BuiltPart, now_s: f64) -> Stands {
        doors::stands(p, self.state.as_ref(), self.asked.get(&p.key), now_s)
    }
    fn state_id(&self) -> Option<&str> {
        self.state.as_ref().map(|s| s.id.as_str())
    }
}

/// Seconds from the universe's present, as the record keeps a craft's changes.
fn since_present(at_s: i64) -> f64 {
    (at_s - crate::clock::present_s()) as f64
}

impl Kernel {
    /// What it is built as at `at_s`; none where nothing says.
    fn built_as(&mut self, a: &Address, at_s: i64) -> Result<Option<Built>, Response> {
        let st = self
            .universe()?
            .chronicle
            .state_at(UniverseTime::seconds(at_s));
        let fact = |f: &str| st.get(a, f).and_then(|v| serde_json::to_value(v).ok());
        let Some(d) = fact("construct.design") else {
            return Ok(None);
        };
        let state = fact("construct.state").and_then(|s| s["state"].as_str().map(str::to_string));
        // One that does not read counts for nothing: its state then says.
        let asked = fact(DOORS)
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default();
        let design = if let Some(id) = d["design"].as_str() {
            self.design_in(id, Some(at_s))?
        } else if d["build"].is_object() {
            let mut own = serde_json::json!({"id": "own", "made": {"build": d["build"]}});
            if d["sizes"].is_object() {
                own["sizes"] = d["sizes"].clone();
            }
            Design::read(&own).map_err(|m| err("bad_value", m))?
        } else {
            return Ok(None);
        };
        let Some(built) = crate::ship_states::recipe_of(&design)? else {
            return Ok(None);
        };
        // Never put in a state, it is in its design's first.
        let now = design
            .states
            .iter()
            .find(|s| Some(&s.id) == state.as_ref())
            .or(design.states.first())
            .cloned();
        let here = match &now {
            Some(s) => crate::ship_states::standing(&design.states, &built, &s.id)?,
            None => built,
        };
        Ok(Some(Built {
            design,
            here,
            state: now,
            asked,
        }))
    }

    pub(crate) fn doors_of(
        &mut self,
        args::DoorsOf {
            address,
            visitor,
            at_s,
        }: args::DoorsOf,
    ) -> Result<Response, Response> {
        let root = self.universe()?.root.clone();
        let a = in_universe(&root, &address)?;
        let across = match &visitor {
            Some(v) => {
                let v = in_universe(&root, v)?;
                self.built_as(&v, at_s)?
                    .and_then(|b| doors::across_in(&b.design, b.state_id()))
            }
            None => None,
        };
        let now_s = since_present(at_s);
        let parts = sse_physics::read::<ShipParts>();
        let rows = self.built_as(&a, at_s)?.map_or(vec![], |b| {
            doors::doors_in(&b.design, &b.here, b.state_id(), &parts.palette)
                .into_iter()
                .map(|(p, size, turns)| {
                    let mut row = serde_json::json!({
                        "key": p.key, "part": p.part, "stands": dated(b.stands(p, now_s)),
                        "visitors": p.visitors.unwrap_or(true), "turns": turns,
                    });
                    if visitor.is_some() {
                        let fit = size.zip(across).map(|(d, c)| doors::fit(d, c));
                        row["fit"] = serde_json::json!(fit);
                    }
                    row
                })
                .collect()
        });
        Ok(Response::DoorsAre {
            address: a.to_string(),
            doors: rows,
        })
    }

    pub(crate) fn ask_door(
        &mut self,
        args::AskDoor {
            address,
            door,
            open,
            visitor,
            at_s,
        }: args::AskDoor,
    ) -> Result<Response, Response> {
        let no = |m: String| err("door_refused", m);
        let root = self.universe()?.root.clone();
        let a = in_universe(&root, &address)?;
        let b = self
            .built_as(&a, at_s)?
            .ok_or_else(|| no(format!("{a} is not built of parts, so it has no door")))?;
        let parts = sse_physics::read::<ShipParts>();
        let p = b
            .here
            .parts
            .iter()
            .find(|p| p.key == door && doors::has_door(p, &parts.palette))
            .ok_or_else(|| no(format!("{a} has no door in a part {door:?} as it stands")))?;
        let now_s = since_present(at_s);
        let stands = b.stands(p, now_s);
        let there = |s: f64| crate::clock::present_s() + s.ceil() as i64;
        let (granted, there_s, why) = match stands.moving {
            _ if stands.moving.is_none() && stands.open == open => (true, Some(at_s), None),
            Some(m) if m.to_open == open => (true, Some(there(m.there_s)), None),
            _ if visitor.unwrap_or(false) && p.visitors == Some(false) => (
                false,
                None,
                Some("That door is kept shut: the game master opens it.".to_string()),
            ),
            _ => {
                let takes = doors::takes_s(&p.key, &b.design.states);
                let mut all = b.asked.clone();
                // What was asked in a state it has left since says nothing any more.
                all.retain(|_, x| x.within.as_deref() == b.state_id());
                all.insert(
                    p.key.clone(),
                    Asked {
                        open,
                        since_s: now_s,
                        s: takes,
                        within: b.state_id().map(str::to_string),
                    },
                );
                let edit = serde_json::json!({"address": a.to_string(), "field": DOORS,
                    "value": all, "occurred_at_s": at_s});
                let edit =
                    serde_json::from_value(edit).map_err(|e| err("internal", e.to_string()))?;
                let Response::Authored {
                    event_id,
                    state_hash,
                    ..
                } = self.set_authored(args::SetAuthored { edit })?
                else {
                    return Err(err("internal", "set_authored wrote nothing"));
                };
                return Ok(Response::DoorAsked {
                    address: a.to_string(),
                    door,
                    granted: true,
                    there_s: Some(there(now_s + takes)),
                    why: None,
                    event_id: Some(event_id),
                    state_hash,
                });
            }
        };
        Ok(Response::DoorAsked {
            address: a.to_string(),
            door,
            granted,
            there_s,
            why,
            event_id: None,
            state_hash: latest_hash(&self.universe()?.chronicle),
        })
    }
}

/// How a door stands, its date as universe seconds.
fn dated(s: Stands) -> serde_json::Value {
    let mut v = serde_json::json!({"open": s.open});
    if let Some(m) = s.moving {
        let there_s = crate::clock::present_s() + m.there_s.ceil() as i64;
        v["moving"] = serde_json::json!({"to_open": m.to_open, "there_s": there_s});
    }
    v
}
