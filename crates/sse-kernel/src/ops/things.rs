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
}
