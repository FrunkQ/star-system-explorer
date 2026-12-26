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
        // A world is a `body:`, or a `moon:` of one.
        let under = a.parent().is_some_and(|p| {
            let k = p.last().kind();
            k == row.parent || (levels::is_world(&row.parent) && levels::is_world(k))
        });
        if !under {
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

    /// `keep_thing` on a generated feature (R2, R3): the one feature its key
    /// names, found by its level's plug-in on the world now and written once
    /// as one engine record; one already kept is never drawn again.
    pub(crate) fn keep_feature(
        &mut self,
        a: &Address,
        level: &'static sse_resolve::Level,
        why: sse_resolve::Keep,
    ) -> Result<Response, Response> {
        features::may_keep(level, why)?;
        let (sys, body) = world_of(a)?;
        let state = self.latest()?;
        let thing = match sse_resolve::kept(&state, a) {
            Some(t) => t,
            None => self
                .on_world(&sys, &body, |w| Ok(w.find(level, a.last().key())))?
                .ok_or_else(|| {
                    err(
                        "no_thing",
                        format!("{a}: no {} is drawn at that key now", level.id),
                    )
                })?,
        };
        let (event_id, state) = self.keep_all(&state, std::slice::from_ref(&thing), why)?;
        let t = sse_resolve::kept(&state, a)
            .ok_or_else(|| err("bad_record", format!("{a}: kept but not readable")))?;
        Ok(Response::ThingKept {
            address: a.to_string(),
            level: t.level,
            how: t.how.name().to_string(),
            kept_by: t.kept_by.iter().map(|k| k.name().to_string()).collect(),
            new: event_id.is_some(),
            event_id,
            state_hash: state.hash().hex(),
        })
    }

    /// `keep_scan` (R3): what a region scan finds, kept in one event.
    pub(crate) fn keep_scan(
        &mut self,
        args::KeepScan { system, body, site }: args::KeepScan,
    ) -> Result<Response, Response> {
        let root = self.universe()?.root.clone();
        let (sys, body) = (in_universe(&root, &system)?, in_universe(&root, &body)?);
        let found = self.on_world(&sys, &body, |w| {
            let floor = w.sv.atlas.level_for(w.sv.settings.atlas.fact_floor_m);
            let stamped = sse_surface::landforms::carried_min_m(&w.sv.atlas, floor);
            let most = w.table.classes.max_scan_radius_m;
            let radius = site.radius_m.unwrap_or(ground::DEFAULT_RADIUS_M);
            let min = site.min_size_m.unwrap_or(stamped);
            if !(-90.0..=90.0).contains(&site.lat_deg) || !site.lon_deg.is_finite() {
                return Err(err(
                    "bad_request",
                    "site: lat_deg in -90..90 and a finite lon_deg",
                ));
            }
            if !(radius > 0.0 && radius <= most) || min.is_nan() || min < stamped {
                return Err(err(
                    "bad_request",
                    format!("a scan reaches at most {most} m and sees features of {stamped:.0} m or more"),
                ));
            }
            Ok(w.scan(site.lat_deg, site.lon_deg, radius, min))
        })?;
        let keep = &found[..found.len().min(features::SCAN_KEEPS)];
        let before = self.latest()?;
        let new = keep
            .iter()
            .filter(|t| sse_resolve::kept(&before, &t.address).is_none())
            .count();
        let (event_id, state) = self.keep_all(&before, keep, sse_resolve::Keep::Scan)?;
        Ok(Response::ScanKept {
            body: body.to_string(),
            found: found.len() as u32,
            new: new as u32,
            addresses: keep.iter().map(|t| t.address.to_string()).collect(),
            event_id,
            state_hash: state.hash().hex(),
        })
    }

    /// Everything the record holds, whatever its date.
    fn latest(&mut self) -> Result<sse_chronicle::State, Response> {
        Ok(self
            .universe()?
            .chronicle
            .state_at(UniverseTime::seconds(i64::MAX)))
    }

    /// Survey a world and look at its features through the engine's finders.
    pub(crate) fn on_world<T>(
        &mut self,
        sys: &Address,
        body: &Address,
        look: impl FnOnce(&features::World) -> Result<T, Response>,
    ) -> Result<T, Response> {
        let w = self.world_ask(None, Some(sys.to_string()), Some(body.to_string()), None)?;
        let (_, _, at_s, sv, _, record) = crate::survey::surveyed(self.world_from(&w), None, true)?;
        let register = sv.register();
        let register = match register.as_ref() {
            Some(Err(e)) => return Err(err("survey_refused", e.clone())),
            Some(Ok(r)) => Some(r),
            None => None,
        };
        let table = sse_surface::landforms::table();
        look(&features::World {
            sv: &sv,
            body,
            at_s,
            names: ground::Names::new(&sv, &table, register, &record),
            table: &table,
        })
    }

    /// Keep things in one event; the event written, if anything was new, and
    /// the record after it.
    fn keep_all(
        &mut self,
        state: &sse_chronicle::State,
        things: &[sse_resolve::Thing],
        why: sse_resolve::Keep,
    ) -> Result<(Option<String>, sse_chronicle::State), Response> {
        let u = self.universe()?;
        let e = sse_resolve::keep_all_event(
            &u.chronicle,
            state,
            things,
            why,
            Publisher::new("sse.base-surface", "features", "1"),
        )
        .map_err(|e| err("bad_event", format!("{e}")))?;
        let id = match e {
            Some(e) => Some(
                u.chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?
                    .hex(),
            ),
            None => None,
        };
        Ok((id, self.latest()?))
    }
}

/// The system and the world a feature sits on.
fn world_of(a: &Address) -> Result<(Address, Address), Response> {
    let body = a
        .parent()
        .filter(|b| levels::is_world(b.last().kind()))
        .ok_or_else(|| err("bad_address", format!("{a}: a feature sits on a world")))?;
    let mut sys = body.parent();
    while let Some(s) = sys.as_ref().filter(|s| s.last().kind() != "sys") {
        sys = s.parent();
    }
    let sys = sys.ok_or_else(|| err("bad_address", format!("{a}: no sys: above the world")))?;
    Ok((sys, body))
}
