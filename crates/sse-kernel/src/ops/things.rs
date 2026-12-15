//! Things made by hand through the one collapse engine (R0b): one engine
//! record on an authored level, how `authored`, kept by the edit that makes it.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn make_thing(
        &mut self,
        args::MakeThing {
            address,
            level,
            facts,
        }: args::MakeThing,
    ) -> Result<Response, Response> {
        let row = levels::levels()
            .get(&level)
            .ok_or_else(|| err("no_level", format!("no level row {level:?}")))?;
        if row.key.family != sse_resolve::Family::Authored {
            return Err(err(
                "bad_request",
                format!("level {level} is drawn: its things are kept with keep_thing, never made"),
            ));
        }
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let last = a.last();
        if last.kind() != row.child_kind {
            return Err(err(
                "bad_request",
                format!("{a}: a {level} is a {}: segment", row.child_kind),
            ));
        }
        if a.parent().map(|p| p.last().kind().to_string()) != Some(row.parent.clone()) {
            return Err(err(
                "bad_request",
                format!("{a}: a {level} sits under a {}:", row.parent),
            ));
        }
        levels::authored_key(last.key()).map_err(|e| err("bad_address", format!("{a}: {e}")))?;
        let serde_json::Value::Object(given) = &facts else {
            return Err(err(
                "bad_request",
                "facts is an object of fact name to value",
            ));
        };
        if given.is_empty() {
            return Err(err("bad_request", "a made thing carries at least one fact"));
        }
        let mut f = BTreeMap::new();
        for (k, v) in given {
            if !row.owns_fact(k) {
                return Err(err(
                    "bad_request",
                    format!("{k}: a {level} carries facts under {}", {
                        let mut p = vec![format!("{}.", row.facts)];
                        p.extend(row.also_facts.iter().map(|x| format!("{x}.")));
                        p.join(" or ")
                    }),
                ));
            }
            if v.is_null() {
                return Err(err("bad_request", format!("{k}: a made fact has a value")));
            }
            f.insert(
                k.clone(),
                json_to_value(v).map_err(|e| err("bad_request", format!("{k}: {e}")))?,
            );
        }
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        if state.facts.get(&a).is_some_and(|x| !x.is_empty()) {
            return Err(err(
                "already_made",
                format!("{a} is already made: change it with set_values"),
            ));
        }
        let mut thing = sse_resolve::Thing::stub(a.clone(), &level, row.key.version);
        thing.how = sse_resolve::How::Authored;
        thing.facts = f;
        let e = sse_resolve::keep_event(
            &u.chronicle,
            &state,
            &thing,
            sse_resolve::Keep::Edit,
            Publisher::new("sse.base-surface", "things", "1"),
        )
        .map_err(|e| err("bad_event", format!("{e}")))?
        .ok_or_else(|| err("bad_record", format!("{a}: nothing to write")))?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?
            .hex();
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let t = sse_resolve::kept(&state, &a)
            .ok_or_else(|| err("bad_record", format!("{a}: made but not readable")))?;
        Ok(Response::ThingKept {
            address: a.to_string(),
            level: t.level,
            how: t.how.name().to_string(),
            kept_by: t.kept_by.iter().map(|k| k.name().to_string()).collect(),
            new: true,
            event_id: Some(id),
            state_hash: state.hash().hex(),
        })
    }

    /// `keep_thing` on a vent (L5, level `vent`): the vent drawn at that key
    /// on the world now (plug-in `surface.vents.heat`, through the world's
    /// Orbit atlas), written once as one engine record; a kept vent is read
    /// back from then on and drawn in place of the draw.
    pub(crate) fn keep_vent(
        &mut self,
        a: &Address,
        why: sse_resolve::Keep,
    ) -> Result<Response, Response> {
        let row = levels::levels()
            .get(levels::VENT)
            .expect("the vent level is built in");
        if !row.keeps(why) {
            return Err(err(
                "bad_request",
                format!(
                    "a vent is kept by {:?}, never by {}",
                    row.keep_on.iter().map(|k| k.name()).collect::<Vec<_>>(),
                    why.name()
                ),
            ));
        }
        let key = sse_surface::vents::key_of(a.last().key())
            .ok_or_else(|| err("bad_address", format!("{a}: a vent is vent@<face>.<i>.<j>")))?;
        let body = a
            .parent()
            .filter(|b| b.last().kind() == "body")
            .ok_or_else(|| err("bad_address", format!("{a}: a vent sits under a body:")))?;
        let mut sys = body.parent();
        while let Some(s) = sys.as_ref().filter(|s| s.last().kind() != "sys") {
            sys = s.parent();
        }
        let sys = sys.ok_or_else(|| err("bad_address", format!("{a}: no sys: above the body")))?;
        let state = self
            .universe()?
            .chronicle
            .state_at(UniverseTime::seconds(i64::MAX));
        let thing = match sse_resolve::kept(&state, a) {
            Some(t) => t,
            None => {
                let w =
                    self.world_ask(None, Some(sys.to_string()), Some(body.to_string()), None)?;
                let (_, _, at_s, sv, _, _) =
                    crate::survey::surveyed(self.world_from(&w), None, true)?;
                let v = sv
                    .atlas
                    .vents()
                    .and_then(|vs| vs.vents.iter().find(|v| v.key == key))
                    .cloned()
                    .ok_or_else(|| {
                        err(
                            "no_thing",
                            format!("{a}: no active vent is drawn at that place now"),
                        )
                    })?;
                let mut t = sse_resolve::Thing::stub(a.clone(), levels::VENT, row.key.version);
                let f = sse_core::cbor::Value::Float;
                t.facts.insert(
                    "feature.kind".into(),
                    sse_core::cbor::Value::Text("vent".into()),
                );
                t.facts.insert("vent.power".into(), f(v.power_w));
                t.facts
                    .insert("vent.plume_height".into(), f(v.plume_height_m));
                t.facts
                    .insert("vent.ring_radius".into(), f(v.ring_radius_m));
                t.facts
                    .insert("vent.patera_radius".into(), f(v.patera_radius_m));
                t.facts.insert(
                    "vent.kind".into(),
                    sse_core::cbor::Value::Text(v.kind.clone()),
                );
                t.claims.insert("heat".into(), m_round(v.power_w / 1.0e6));
                // Its life line, where the read has a date: begun its age ago.
                if let Some(now) = at_s {
                    let yr = sse_physics::constant_or_base("yr_julian").expect("the sheet's year");
                    let born = now - (v.age_yr * yr) as i64;
                    t.life = Some(sse_resolve::Life {
                        born_s: born,
                        ends_s: born + (v.life_yr * yr) as i64,
                    });
                }
                t
            }
        };
        let u = self.universe()?;
        let e = sse_resolve::keep_event(
            &u.chronicle,
            &state,
            &thing,
            why,
            Publisher::new("sse.base-surface", "vents", "1"),
        )
        .map_err(|e| err("bad_event", format!("{e}")))?;
        let new = e.is_some();
        let event_id = match e {
            Some(e) => Some(
                u.chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?
                    .hex(),
            ),
            None => None,
        };
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let t = sse_resolve::kept(&state, a)
            .ok_or_else(|| err("bad_record", format!("{a}: kept but not readable")))?;
        Ok(Response::ThingKept {
            address: a.to_string(),
            level: t.level,
            how: t.how.name().to_string(),
            kept_by: t.kept_by.iter().map(|k| k.name().to_string()).collect(),
            new,
            event_id,
            state_hash: state.hash().hex(),
        })
    }
}

/// A whole number of units, rounded, never below zero.
fn m_round(x: f64) -> u64 {
    sse_core::math::round(x.max(0.0)) as u64
}
