//! DK2: doors, as an order sees them with nobody looking: which a craft or a
//! building has and how each stands, whether another craft goes behind them,
//! and asking one to open. The sizes and the sums are sse-nav `doors`; where a
//! craft really stands inside is still measured from the two pictures.

use crate::protocol::args;
use crate::*;
use sse_nav::build::{BuiltPart, Recipe, ShipParts};
use sse_nav::design::Design;
use sse_nav::doors::{self, Ask, Asked, Hand, Stands, Visit};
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
    fn stands(&self, p: &BuiltPart, now_s: i64) -> Stands {
        doors::stands(p, self.state.as_ref(), self.asked.get(&p.key), now_s)
    }
    fn state_id(&self) -> Option<&str> {
        self.state.as_ref().map(|s| s.id.as_str())
    }
}

/// Whole seconds from the universe's present, as the record keeps a craft's changes.
fn since_present(at_s: i64) -> i64 {
    at_s - crate::clock::present_s()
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
                        "takes_s": doors::takes_s(&p.key, &b.design.states),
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
            through_s,
            at_s,
        }: args::AskDoor,
    ) -> Result<Response, Response> {
        let no = |m: String| err("door_refused", m);
        let root = self.universe()?.root.clone();
        let a = in_universe(&root, &address)?;
        let visitor = match &visitor {
            Some(v) => Some(caller(&a, &in_universe(&root, v)?)),
            None => None,
        };
        if through_s.is_some_and(|t| t < at_s) {
            return Err(err(
                "bad_value",
                "a craft is through a door after it asks for it, never before",
            ));
        }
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
        let within = b.state_id().map(str::to_string);
        let s = doors::takes_s(&p.key, &b.design.states);
        let fresh = || Asked {
            s,
            ..Asked::default()
        };
        let had = b.asked.get(&p.key).cloned().unwrap_or_else(fresh);
        let (is, left) = (
            b.stands(p, now_s),
            doors::left_as(p, b.state.as_ref(), b.asked.get(&p.key), now_s),
        );
        let whole = had.whole_s();
        let goes_to = |x: Stands| x.moving.map_or(x.open, |m| m.to_open);
        let why = (open && visitor.is_some() && p.visitors == Some(false) && !goes_to(is))
            .then(|| "That door is kept shut: the game master opens it.".to_string());
        let ask = match &visitor {
            _ if why.is_some() => None,
            // Left to go where it is asked to already, and no visitor would take it from there.
            None if goes_to(left) == open && goes_to(is) == open => None,
            None => Some(Ask::Hand(
                Hand {
                    open,
                    // Where a visitor has it there, or on its way, it goes on from there.
                    since_s: match is.moving {
                        Some(m) if m.to_open == open => m.there_s - whole,
                        None if is.open == open => now_s - whole,
                        _ => now_s,
                    },
                    within,
                },
                now_s,
            )),
            // Open whoever comes: it is not theirs to shut.
            Some(_) if goes_to(left) => None,
            Some(who) => {
                let old = had
                    .visits
                    .get(who)
                    .filter(|v| v.within == within && v.holds(whole, now_s));
                let until_s = if open {
                    through_s.map(since_present)
                } else {
                    Some(now_s)
                };
                (open || old.is_some()).then(|| {
                    let from_s = old.map_or(now_s, |v| v.from_s);
                    Ask::Visit(
                        who.clone(),
                        Visit {
                            from_s,
                            until_s,
                            within,
                        },
                    )
                })
            }
        };
        let after = match &ask {
            Some(x) => had.clone().with(x),
            None => had.clone(),
        };
        let then = doors::stands(p, b.state.as_ref(), Some(&after), now_s);
        let there_s = why.is_none().then(|| {
            then.moving
                .map_or(at_s, |m| crate::clock::present_s() + m.there_s)
        });
        let granted = why.is_none();
        let event_id = match ask {
            Some(ask) if after != had => Some(self.keep_ask(&a, &p.key, &ask, &b.asked, s, at_s)?),
            _ => None,
        };
        Ok(Response::DoorAsked {
            address: a.to_string(),
            door,
            granted,
            there_s,
            why,
            event_id,
            state_hash: latest_hash(&self.universe()?.chronicle),
        })
    }

    /// Writes one ask at its date, and into each later writing of the same
    /// doors: orders are planned ahead, in any order, and a later fact would
    /// otherwise forget this one. The first event's id.
    fn keep_ask(
        &mut self,
        a: &Address,
        key: &str,
        ask: &Ask,
        here: &BTreeMap<String, Asked>,
        s: f64,
        at_s: i64,
    ) -> Result<String, Response> {
        let add = |all: &BTreeMap<String, Asked>| {
            let mut all = all.clone();
            let had = all.remove(key).unwrap_or(Asked {
                s,
                ..Asked::default()
            });
            all.insert(key.to_string(), had.with(ask));
            all
        };
        let u = self.universe()?;
        let later: std::collections::BTreeSet<i64> = u
            .chronicle
            .events()
            .iter()
            .filter(|e| e.body.occurred_at.s > at_s)
            .filter(|e| {
                e.body
                    .payload
                    .set
                    .get(a)
                    .is_some_and(|f| f.contains_key(DOORS))
            })
            .map(|e| e.body.occurred_at.s)
            .collect();
        let mut writes = vec![(at_s, add(here))];
        for t in later {
            let kept: Option<BTreeMap<String, Asked>> = u
                .chronicle
                .state_at(UniverseTime::seconds(t))
                .get(a, DOORS)
                .and_then(|v| serde_json::to_value(v).ok())
                .and_then(|v| serde_json::from_value(v).ok());
            if let Some(kept) = kept {
                let new = add(&kept);
                if new != kept {
                    writes.push((t, new));
                }
            }
        }
        let mut first = None;
        for (t, all) in writes {
            let edit = serde_json::json!({"address": a.to_string(), "field": DOORS,
                "value": all, "occurred_at_s": t});
            let edit = serde_json::from_value(edit).map_err(|e| err("internal", e.to_string()))?;
            let Response::Authored { event_id, .. } =
                self.set_authored(args::SetAuthored { edit })?
            else {
                return Err(err("internal", "set_authored wrote nothing"));
            };
            first.get_or_insert(event_id);
        }
        first.ok_or_else(|| err("internal", "nothing was written"))
    }
}

/// What a visitor is kept as at one craft's doors: a code and never its name,
/// because a player who knows the craft reads its doors, and may not know who
/// is calling.
fn caller(at: &Address, who: &Address) -> String {
    let of = format!("{at} {who}");
    sse_core::ContentHash::of_bytes(of.as_bytes()).hex()[..12].to_string()
}

/// How a door stands, its date as universe seconds.
fn dated(s: Stands) -> serde_json::Value {
    let mut v = serde_json::json!({"open": s.open});
    if let Some(m) = s.moving {
        let there_s = crate::clock::present_s() + m.there_s;
        v["moving"] = serde_json::json!({"to_open": m.to_open, "there_s": there_s});
    }
    v
}
