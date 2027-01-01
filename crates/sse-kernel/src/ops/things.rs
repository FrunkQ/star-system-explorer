//! Things made by hand through the one collapse engine (R0b): one engine
//! record on an authored level, how `authored`, kept by the edit that makes it.

use crate::protocol::args;
use crate::*;
use sse_core::order::Order as _;

impl Kernel {
    /// `enter_sheet`: a catalogued system's sheet as facts, in one event;
    /// again, only what the sheet has changed and the table has not.
    pub(crate) fn enter_sheet(
        &mut self,
        args::EnterSheet {
            system,
            title,
            pack,
            id,
            sheet,
            evidence,
            apply,
        }: args::EnterSheet,
    ) -> Result<Response, Response> {
        let evidence = match evidence.as_deref().unwrap_or("catalogued") {
            "catalogued" => sse_chronicle::Evidence::Catalogued,
            "authored" => sse_chronicle::Evidence::Authored,
            other => {
                return Err(err(
                    "bad_evidence",
                    format!("a sheet's evidence is catalogued or authored, not {other:?}"),
                ))
            }
        };
        let names = self.facts();
        let u = self.universe()?;
        let root = in_universe(&u.root, &system)?;
        let bad = |e: String| err("bad_sheet", e);
        let laid =
            sheets::lay(sheet.as_ref().unwrap_or(sheets::sol()), &root, &title).map_err(bad)?;
        for (f, v) in laid.facts.values().flatten() {
            check_fact(&names, f, v)?;
        }
        for (a, row) in &laid.facts {
            sightings::read(a, row).map_err(|e| err("bad_place", e))?;
        }
        // Who holds each value now: the sheet (entered before), or the table.
        let mut held: BTreeMap<(&Address, &str), (Option<&Value>, bool)> = BTreeMap::new();
        let mut events: Vec<&sse_chronicle::Event> = u.chronicle.events().iter().collect();
        events.order_by_key(|e| e.order_key());
        for e in events {
            let ours = sheets::sheet_of(e).is_some();
            let gone = e.body.payload.unset.iter();
            for (a, fields) in gone.filter(|(a, _)| root.contains(a)) {
                for f in fields {
                    held.insert((a, f), (None, ours));
                }
            }
            let set = e.body.payload.set.iter();
            for (a, fields) in set.filter(|(a, _)| root.contains(a)) {
                for (f, v) in fields {
                    held.insert((a, f), (Some(v), ours));
                }
            }
        }
        if !held.is_empty() && !held.values().any(|(_, ours)| *ours) {
            return Err(err(
                "not_from_a_sheet",
                format!("{root} holds facts already, and none came from a sheet"),
            ));
        }
        let mut set: author::Facts = BTreeMap::new();
        let mut unset: BTreeMap<Address, Vec<String>> = BTreeMap::new();
        let (mut written, mut removed, mut left) = (0, 0, 0);
        for (a, row) in &laid.facts {
            for (f, v) in row {
                match held.get(&(a, f.as_str())) {
                    Some((Some(now), _)) if *now == v => {}
                    Some((_, false)) => left += 1,
                    _ => {
                        written += 1;
                        set.entry(a.clone())
                            .or_default()
                            .insert(f.clone(), v.clone());
                    }
                }
            }
        }
        for ((a, f), (now, ours)) in &held {
            let on_sheet = laid.facts.get(*a).is_some_and(|r| r.contains_key(*f));
            if now.is_some() && *ours && !on_sheet {
                removed += 1;
                unset
                    .entry((*a).clone())
                    .or_default()
                    .push((*f).to_string());
            }
        }
        let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        hosts_ok(&latest.facts, &set).map_err(|m| err("bad_host", m))?;
        let mut event_id = None;
        if apply == Some(true) && written + removed > 0 {
            let mut body = author::author_event(
                sse_chronicle::kinds::AUTHORED_SET,
                UniverseTime::seconds(0),
                u.chronicle.next_stamp(),
                set,
                Publisher::new("gm", "edit", "1"),
            );
            let t = |s: &str| Value::Text(s.into());
            body.payload.unset = unset;
            body.payload.data = Some(Value::Map(BTreeMap::from([
                ("source".into(), t(&format!("{pack}: {title}"))),
                (
                    "sheet".into(),
                    Value::Map(BTreeMap::from([
                        ("pack".into(), t(&pack)),
                        ("id".into(), t(&id)),
                    ])),
                ),
            ])));
            body.evidence = evidence;
            let ev = author::seal(body)?;
            let id = u.chronicle.append(ev);
            event_id = Some(id.map_err(|e| err("chronicle", format!("{e}")))?.hex());
            // A star whose place is measured takes that place among the
            // stars, in events of its own, so that the sheet entered again
            // does not take it for a fact it has dropped.
            let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
            let seen = sightings::of(&state, &root).map_err(|e| err("bad_place", e))?;
            let chosen = crate::slot::slot_of(&state, &root).is_some_and(|(_, by)| by == "gm");
            if seen.is_some() && !chosen {
                self.place_systems(std::slice::from_ref(&root), None, true, None)?;
            }
        }
        let u = self.universe()?;
        Ok(Response::SheetEntered {
            system: root.to_string(),
            addresses: laid
                .addresses
                .into_iter()
                .map(|(id, a)| (id, a.to_string()))
                .collect(),
            written,
            removed,
            left,
            event_id,
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn make_thing(
        &mut self,
        args::MakeThing {
            address,
            level,
            facts,
            known,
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
        let start = self.starts_known(known.as_deref())?;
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
        if !last.is_authored() {
            return Err(err(
                "bad_address",
                format!("{a}: what the table makes has a key that starts with @"),
            ));
        }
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
        f.extend(start.map(|(k, v)| (k, Value::Text(v))));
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
        self.keep_one(a, &thing, why)
    }

    /// Keep one thing, and say what was kept.
    pub(crate) fn keep_one(
        &mut self,
        a: &Address,
        thing: &sse_resolve::Thing,
        why: sse_resolve::Keep,
    ) -> Result<Response, Response> {
        let state = self.latest()?;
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
