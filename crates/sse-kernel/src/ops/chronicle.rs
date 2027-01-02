//! Edits and the chronicle: authored facts, withdraw and restore, branches, look-aheads, imports, the campaign clock.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn set_authored(
        &mut self,
        args::SetAuthored { edit }: args::SetAuthored,
    ) -> Result<Response, Response> {
        // Setting anything on a body of a belt or cloud makes it real first (R4).
        if let Ok(a) = edit.address.parse::<Address>() {
            if small::in_cloud(&a).is_some() {
                self.keep_small(&a, sse_resolve::Keep::Edit)?;
            }
        }
        let stack_tags = self.observe.tags.clone();
        let facts = self.facts();
        let u = self.universe()?;
        let e = Self::edit_event(u, &facts, &edit, u.chronicle.next_stamp())?;
        // TG1: a tag set on: exclusive groups hold, and a name no pack
        // declares joins the campaign's own tags.
        let mut declare = None;
        if let (Some(tag), serde_json::Value::Bool(true)) =
            (edit.field.strip_prefix("tag."), &edit.value)
        {
            let set = campaign_tags(u, &stack_tags)?;
            let a = in_universe(&u.root, &edit.address)?;
            let state = u
                .chronicle
                .state_at(UniverseTime::seconds(edit.occurred_at_s));
            let have: Vec<String> = state
                .facts
                .get(&a)
                .into_iter()
                .flatten()
                .filter(|(_, v)| **v == Value::Bool(true))
                .filter_map(|(f, _)| f.strip_prefix("tag.").map(str::to_string))
                .collect();
            if let Some(m) = set.exclusive_clash(tag, &have) {
                return Err(err("exclusive_tag", format!("{a}: {m}")));
            }
            if !set.declared(tag) {
                declare = Some(tag.to_string());
            }
        }
        let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        hosts_ok(&latest.facts, &e.body.payload.set).map_err(|m| err("bad_host", m))?;
        let affected = e.body.subject.iter().map(|a| a.to_string()).collect();
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        if let Some(t) = &declare {
            declare_campaign_tag(u, t)?;
        }
        Ok(Response::Authored {
            event_id: id.hex(),
            affected,
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
            declared_tag: declare,
        })
    }

    pub(crate) fn withdraw(
        &mut self,
        args::Withdraw {
            address,
            at_s,
            others,
            to,
            keep,
        }: args::Withdraw,
    ) -> Result<Response, Response> {
        Ok(match others.as_deref().unwrap_or("default") {
            "take" if to.is_none() => self.set_withdrawn(&address, at_s, true)?,
            "leave" | "hand" | "default" => self.withdraw_rehoming(
                &address,
                at_s,
                others.as_deref() == Some("hand"),
                to.as_deref(),
                keep.unwrap_or(orbits::Keep::Motion),
                others.is_none(),
            )?,
            other => {
                return Err(err(
                    "bad_request",
                    format!("others: take, leave or hand (with to), not {other:?}"),
                ))
            }
        })
    }

    pub(crate) fn restore(
        &mut self,
        args::Restore { address, at_s }: args::Restore,
    ) -> Result<Response, Response> {
        self.set_withdrawn(&address, at_s, false)
    }

    pub(crate) fn history(
        &mut self,
        args::History { address, changes }: args::History,
    ) -> Result<Response, Response> {
        let a: Address = address
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let u = self.universe()?;
        let events = u
            .chronicle
            .events()
            .iter()
            .filter(|e| e.body.subject.iter().any(|s| a.contains(s)))
            .map(|e| EventSummary {
                id: e.id.hex(),
                kind: e.body.kind.clone(),
                occurred_at_s: e.body.occurred_at.s,
                evidence: serde_json::to_value(e.body.evidence)
                    .unwrap()
                    .as_str()
                    .unwrap()
                    .to_string(),
                subject: e.body.subject.iter().map(|s| s.to_string()).collect(),
                changes: (changes == Some(true)).then(|| fact_changes(&e.body.payload, &a)),
            })
            .collect();
        Ok(Response::History { events })
    }

    pub(crate) fn branch(
        &mut self,
        args::Branch { label }: args::Branch,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let id = u.chronicle.branch(&label);
        u.branches.insert(id.hex(), id);
        Ok(Response::BranchOpened { branch: id.hex() })
    }

    pub(crate) fn branch_set(
        &mut self,
        args::BranchSet { branch, mut edit }: args::BranchSet,
    ) -> Result<Response, Response> {
        edit.occurred_at_s = self.edit_holds_from(
            &[(&edit.address, &edit.field)],
            edit.occurred_at_s,
            Some(&branch),
        );
        let facts = self.facts();
        let u = self.universe()?;
        // A body of a belt or cloud is made real on the main line, not in a try.
        if let Ok(a) = edit.address.parse::<Address>() {
            let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
            if small::in_cloud(&a).is_some() && !state.facts.contains_key(&a) {
                return Err(err(
                    "not_kept",
                    format!("{a} is not a real body yet: name it first, then try changes on it"),
                ));
            }
        }
        let b = *u
            .branches
            .get(&branch)
            .ok_or_else(|| err("unknown_branch", branch.clone()))?;
        let info = u.chronicle.branch_info(&b).unwrap();
        let stamp = info
            .events
            .last()
            .map(|e| e.body.recognised_at.0 + 1)
            .unwrap_or(u.chronicle.next_stamp().0);
        let e = Self::edit_event(u, &facts, &edit, sse_chronicle::SessionStamp(stamp))?;
        let affected = e.body.subject.iter().map(|a| a.to_string()).collect();
        let id = u
            .chronicle
            .branch_append(&b, e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        let st = u
            .chronicle
            .branch_state_at(&b, UniverseTime::seconds(i64::MAX))
            .unwrap();
        Ok(Response::Authored {
            event_id: id.hex(),
            affected,
            state_hash: st.hash().hex(),
            declared_tag: None,
        })
    }

    pub(crate) fn branch_state_hash(
        &mut self,
        args::BranchStateHash { branch, at_s }: args::BranchStateHash,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let b = *u
            .branches
            .get(&branch)
            .ok_or_else(|| err("unknown_branch", branch.clone()))?;
        Ok(Response::StateHash {
            hash: u
                .chronicle
                .branch_state_at(&b, UniverseTime::seconds(at_s))
                .unwrap()
                .hash()
                .hex(),
        })
    }

    pub(crate) fn commit(
        &mut self,
        args::Commit { branch, at_s }: args::Commit,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let b = u
            .branches
            .remove(&branch)
            .ok_or_else(|| err("unknown_branch", branch.clone()))?;
        u.looks.remove(&branch);
        let root = u.root.clone();
        let id = u
            .chronicle
            .commit(
                &b,
                UniverseTime::seconds(at_s),
                vec![root],
                Publisher::new("gm", "commit", "1"),
            )
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::Committed {
            aged_event: None,
            aged_at_myr: None,
            campaign_now_s: None,
            system_age: None,
            event_id: id.hex(),
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
        })
    }

    pub(crate) fn discard(
        &mut self,
        args::Discard { branch }: args::Discard,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let b = u
            .branches
            .remove(&branch)
            .ok_or_else(|| err("unknown_branch", branch.clone()))?;
        u.chronicle
            .discard(&b)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        u.looks.remove(&branch);
        Ok(Response::Discarded { branch })
    }

    pub(crate) fn export_chronicle(&mut self) -> Result<Response, Response> {
        let build = self.stamp.clone();
        let u = self.universe()?;
        let events: Vec<serde_json::Value> = u
                    .chronicle
                    .events()
                    .iter()
                    .map(|e| {
                        let bytes = sse_core::cbor::to_canonical(&e.body).expect("event bodies encode");
                        serde_json::json!({"id": e.id.hex(), "kind": e.body.kind, "cbor": adopt::hex(&bytes)})
                    })
                    .collect();
        let record: Vec<serde_json::Value> = u
                    .record
                    .events()
                    .iter()
                    .map(|e| {
                        let bytes = sse_core::cbor::to_canonical(&e.body).expect("event bodies encode");
                        serde_json::json!({"id": e.id.hex(), "kind": e.body.kind, "cbor": adopt::hex(&bytes)})
                    })
                    .collect();
        let manifest_id = u.manifest().id().hex();
        Ok(Response::ChronicleExported {
            export: serde_json::json!({
                "format": adopt::EXPORT_FORMAT,
                "kernel_version": KERNEL_VERSION,
                "build": build,
                "generator_epoch": sse_core::GENERATOR_EPOCH,
                "root": u.root.to_string(),
                "seed": u.seed_text,
                "manifest_id": manifest_id,
                "packs": u.packs,
                "head": u.chronicle.head().hex(),
                "events": events,
                "record": record,
                "record_head": u.record.head().hex(),
            }),
        })
    }

    pub(crate) fn import_chronicle(
        &mut self,
        args::ImportChronicle { export }: args::ImportChronicle,
    ) -> Result<Response, Response> {
        let ex = &export;
        if ex["format"] != adopt::EXPORT_FORMAT {
            return Err(err(
                "bad_export",
                format!("format must be {}", adopt::EXPORT_FORMAT),
            ));
        }
        let text = |k: &str| -> Result<String, Response> {
            ex[k]
                .as_str()
                .map(str::to_string)
                .ok_or_else(|| err("bad_export", format!("missing {k}")))
        };
        let root: Address = text("root")?
            .parse()
            .map_err(|e| err("bad_export", format!("root: {e}")))?;
        let seed_text = text("seed")?;
        let evs = ex["events"]
            .as_array()
            .ok_or_else(|| err("bad_export", "missing events"))?;
        let chronicle = replay_export(evs, "event")?;
        // A GM save carries the record; older exports have none.
        let empty = vec![];
        let rec = ex["record"].as_array().unwrap_or(&empty);
        let record = replay_export(rec, "record event")?;
        if !rec.is_empty() && ex["record_head"].as_str() != Some(record.head().hex().as_str()) {
            return Err(err("bad_export", "record head does not match the record"));
        }
        if ex["head"].as_str() != Some(chronicle.head().hex().as_str()) {
            return Err(err("bad_export", "head does not match the events"));
        }
        let packs: Vec<sse_chronicle::PackRef> = serde_json::from_value(ex["packs"].clone())
            .map_err(|x| err("bad_export", format!("packs: {x}")))?;
        let stack_matches = self
            .stack
            .as_ref()
            .map(|(s, _)| pack_refs(s) == packs)
            .unwrap_or(packs.is_empty());
        let u = Universe {
            root: root.clone(),
            seed: Seed::from_text(&seed_text),
            seed_text,
            chronicle,
            branches: BTreeMap::new(),
            packs,
            looks: BTreeMap::new(),
            runs: BTreeMap::new(),
            record,
            flights: Default::default(),
            copy: None,
            made: Default::default(),
        };
        let r = Response::ChronicleImported {
            root: root.to_string(),
            events: evs.len() as u32,
            head: u.chronicle.head().hex(),
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
            manifest_id: u.manifest().id().hex(),
            stack_matches,
            made_build: ex["build"].as_str().map(str::to_string),
            made_epoch: ex["generator_epoch"].as_u64().map(|e| e as u32),
        };
        self.universe = Some(u);
        Ok(r)
    }

    pub(crate) fn look_ahead(
        &mut self,
        args::LookAhead {
            system,
            target_myr,
            settings,
        }: args::LookAhead,
    ) -> Result<Response, Response> {
        use sse_time::branch as tb;
        let settings: sse_time::epoch::TimeSettings = match settings {
            Some(v) => serde_json::from_value(v)
                .map_err(|e| err("bad_settings", format!("time settings: {e}")))?,
            None => self.time.clone().ok_or_else(|| {
                err(
                    "no_time_settings",
                    "no pack in the stack provides time settings",
                )
            })?,
        };
        let mut spec: sse_time::epoch::SystemSpec = serde_json::from_value(system)
            .map_err(|e| err("bad_system", format!("system: {e}")))?;
        // BV4: moons step with their planets, named from the open universe's
        // facts before the request is stored, so a replay ages the same.
        let u = self.universe()?;
        let mut now = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        crate::withdraw::drop_withdrawn(&mut now.facts);
        crate::adopt::with_moons(&mut spec, &now.facts);
        crate::adopt::with_belt(&mut spec, &now.facts);
        let a: Address = spec
            .system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        if !u.root.contains(&a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        if !target_myr.is_finite() || target_myr <= spec.age_myr {
            return Err(err(
                "bad_target",
                format!(
                    "target {target_myr} Myr must be after the star's age now ({} Myr)",
                    spec.age_myr
                ),
            ));
        }
        let horizon = spec.age_myr + settings.horizon_myr;
        let req = tb::Request::new(spec, settings, target_myr);
        let look = tb::look_ahead(&mut u.chronicle, req, &mut |_| true)
            .map_err(|e| err("look_ahead", e))?
            .ok_or_else(|| err("look_ahead", "cancelled"))?;
        // GD2: what changed hands does so by flows a level row names.
        look.run
            .books
            .books()
            .and_then(|b| b.check(crate::levels::levels()))
            .map_err(|e| err("look_ahead", e))?;
        let sp = &look.request.system;
        let date = |age: f64| tb::universe_time(sp, age).s;
        let events: Vec<FateEvent> = look
            .run
            .events
            .iter()
            .map(|e| FateEvent {
                kind: e.kind.clone(),
                age_myr: e.age_myr,
                at_s: date(e.age_myr),
                subjects: e.subjects.clone(),
                why: e.why.clone(),
                level: e.level.clone(),
                plausible_future: e.plausible_future,
                numbers: e.numbers.clone(),
            })
            .collect();
        // ND2: said of the ages as they are shown, never kept in the branch,
        // so a chain edited since is the one that colours them.
        let mut snapshots = look.run.snapshots.clone();
        crate::starshine::of_ages(
            &mut snapshots,
            &u.chronicle,
            &a,
            &sp.star_address,
            &look.request.settings,
        );
        let rained = events.iter().find(|e| e.kind == "pollution");
        crate::star_light::of_ages(
            &mut snapshots,
            sp,
            rained.map(|e| e.at_s),
            &look.request.settings,
        );
        // TP11: what those dates do to each world the universe has on record.
        let set = sse_surface::settings();
        let run = u.runs.get(&sp.system);
        let climates = crate::adopt::worlds_at(&u.chronicle, &u.seed, &a, None, run, &set)
            .map(|w| crate::world_date::through(&w, &set, sp, &snapshots))
            .unwrap_or_default();
        let id = look.branch.hex();
        let label = u
            .chronicle
            .branch_info(&look.branch)
            .map(|b| b.label.clone())
            .unwrap_or_default();
        let r = Response::LookedAhead {
            branch: id.clone(),
            label,
            system: sp.system.clone(),
            now_myr: sp.age_myr,
            target_myr,
            birth_s: sp.birth_s,
            horizon_myr: horizon,
            events,
            snapshots,
            climates,
            work_units: u32::try_from(look.run.work).unwrap_or(u32::MAX),
        };
        u.branches.insert(id.clone(), look.branch);
        u.looks.insert(id, look);
        Ok(r)
    }

    pub(crate) fn commit_look_ahead(
        &mut self,
        args::CommitLookAhead {
            branch,
            accept,
            composition,
            move_now_myr,
            write_back,
        }: args::CommitLookAhead,
    ) -> Result<Response, Response> {
        let mode = match accept.as_deref() {
            Some(m @ ("campaign_now" | "system_age")) => Some(m.to_string()),
            Some(other) => {
                return Err(err(
                    "bad_accept",
                    format!("accept {other:?}: campaign_now or system_age"),
                ))
            }
            None => move_now_myr.map(|_| "system_age".to_string()),
        };
        let u = self.universe()?;
        let mut look = u.looks.remove(&branch).ok_or_else(|| {
            err(
                "unknown_branch",
                format!("{branch} is not an open look-ahead"),
            )
        })?;
        u.branches.remove(&branch);
        let sp = look.request.system.clone();
        let target = move_now_myr.unwrap_or(look.request.target_myr);
        if mode.is_some() && (!target.is_finite() || target < sp.age_myr) {
            return Err(err(
                "bad_target",
                format!(
                    "move to {target} Myr: before the star's age now ({} Myr)",
                    sp.age_myr
                ),
            ));
        }
        let delta = target - sp.age_myr;
        if mode.as_deref() == Some("system_age") {
            // Run the same future again from a birth moved earlier, so
            // its events fall before today; the first branch goes.
            u.chronicle
                .discard(&look.branch)
                .map_err(|e| err("chronicle", format!("{e}")))?;
            let mut sp2 = sp.clone();
            sp2.birth_s = sse_time::branch::universe_time(&sp2, -delta).s;
            let req = sse_time::branch::Request::new(
                sp2,
                look.request.settings.clone(),
                look.request.target_myr,
            );
            look = sse_time::branch::look_ahead(&mut u.chronicle, req, &mut |_| true)
                .map_err(|e| err("look_ahead", e))?
                .ok_or_else(|| err("look_ahead", "cancelled"))?;
        }
        let id =
            sse_time::branch::commit(&mut u.chronicle, &look).map_err(|e| err("chronicle", e))?;
        let mut aged = None;
        if write_back.unwrap_or(false) {
            if let Some((e, age)) =
                adopt::aged_event(&u.chronicle, &look, mode.as_ref().map(|_| target), id)?
            {
                let eid = u
                    .chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                aged = Some((eid.hex(), age));
            }
        }
        let mut campaign_now_s = None;
        let mut system_age = None;
        match mode.as_deref() {
            Some("campaign_now") => {
                let root = u.root.clone();
                let last = clock::campaign_now_s(&u.chronicle);
                // Whole years, as look-ahead dates are; refused, not
                // wrapped, past the axis's end.
                let at = sse_core::math::round(delta * 1.0e6) as i64;
                let at = sse_core::time::Instant::from_years(at)
                    .and_then(|d| sse_core::time::Instant::seconds(last).checked_add_seconds(d.s))
                    .map_err(|e| err("out_of_range", e.0))?
                    .s;
                let e = orbits::campaign_now_event(&u.chronicle, &root, at)?;
                u.chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                campaign_now_s = Some(at);
            }
            Some(_) => {
                let a: Address = sp
                    .system
                    .parse()
                    .map_err(|e| err("bad_address", format!("{e}")))?;
                let r = self.age_system(
                    &a,
                    target,
                    composition.as_deref(),
                    vec![id],
                    Some(sp.clone()),
                )?;
                system_age = Some(serde_json::to_value(&r).expect("plain data"));
            }
            None => {}
        }
        let u = self.universe()?;
        Ok(Response::Committed {
            aged_event: aged.as_ref().map(|a| a.0.clone()),
            aged_at_myr: aged.map(|a| a.1),
            event_id: id.hex(),
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
            campaign_now_s,
            system_age,
        })
    }

    pub(crate) fn set_system_age(
        &mut self,
        args::SetSystemAge {
            system,
            age_myr,
            composition,
        }: args::SetSystemAge,
    ) -> Result<Response, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        self.age_system(&a, age_myr, composition.as_deref(), vec![], None)
    }

    pub(crate) fn set_campaign_now(
        &mut self,
        args::SetCampaignNow { at_s }: args::SetCampaignNow,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let before = orbits::campaign_now(&u.chronicle, &u.root).0;
        let e = orbits::campaign_now_event(&u.chronicle, &u.root, at_s)?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        // Forwards (or the first now): what is due runs (RO2). Back: nothing.
        let (ran, left) = if before.is_none_or(|b| at_s >= b) {
            self.run_due(at_s)?
        } else {
            (vec![], 0)
        };
        let u = self.universe()?;
        Ok(Response::CampaignNowIs {
            at_s: Some(at_s),
            set: Some(true),
            event_id: Some(id.hex()),
            state_hash: Some(
                u.chronicle
                    .state_at(UniverseTime::seconds(i64::MAX))
                    .hash()
                    .hex(),
            ),
            record_hash: (!ran.is_empty()).then(|| record_hash(u)),
            ran: (!ran.is_empty()).then_some(ran),
            left: (left > 0).then_some(left),
        })
    }

    /// Run every program due by `now` (RO2, design 4.4): the earliest wake
    /// first, ties by address, each ticked at its own wake second. Nothing
    /// else wakes a program, so the record is the same however the clock
    /// got here. At most the stack's tick budget; the count still due.
    pub(crate) fn run_due(&mut self, now: i64) -> Result<(Vec<serde_json::Value>, u32), Response> {
        use sse_trigger::programs as sp;
        let budget = self.observe.programs.tick_budget;
        // One fold of the record per move: the queue of what is due, by
        // (wake, address). A tick changes only its own program, so its line
        // says where it goes next and nothing is folded again.
        let mut queue: std::collections::BTreeMap<(i64, String), sp::Running> =
            sp::running(&self.universe()?.record, now)
                .into_values()
                .filter_map(|r| {
                    let w = r.wake_s.filter(|w| *w <= now)?;
                    Some(((w, r.address.clone()), r))
                })
                .collect();
        let mut ran = vec![];
        while let Some(((at, address), r)) = queue.pop_first() {
            if ran.len() >= budget {
                return Ok((ran, queue.len() as u32 + 1));
            }
            let mut line = self.tick_program(&r, at)?;
            line["at_s"] = at.into();
            let next = line["wake_s"].as_i64();
            if line.get("wake_s").is_none() {
                // A tick that did not fly (an intent or a skip) leaves no
                // new wake: it sleeps rather than run again at this second.
                let u = self.universe()?;
                sp::write_wake(
                    &mut u.record,
                    &address.parse().expect("record addresses parse"),
                    at,
                    None,
                    &r.program,
                )
                .map_err(|e| err("chronicle", e))?;
            }
            if let Some(w) = next.filter(|w| *w <= now) {
                let mut r = r;
                r.state = line["to"].as_str().unwrap_or(&r.state).to_string();
                r.wake_s = Some(w);
                queue.insert((w, address), r);
            }
            ran.push(line);
        }
        Ok((ran, 0))
    }

    pub(crate) fn campaign_now(&mut self) -> Result<Response, Response> {
        let u = self.universe()?;
        let (set, event_id) = orbits::campaign_now(&u.chronicle, &u.root);
        // One axis: an unset clock reads the universe's present.
        Ok(Response::CampaignNowIs {
            at_s: Some(set.unwrap_or_else(clock::present_s)),
            set: Some(set.is_some()),
            event_id,
            state_hash: None,
            ran: None,
            left: None,
            record_hash: None,
        })
    }

    pub(crate) fn calendar(&mut self) -> Result<Response, Response> {
        let own = self
            .universe
            .as_ref()
            .and_then(|u| orbits::campaign_calendars(&u.chronicle, &u.root));
        Ok(match own {
            Some(c) => calendars_are(&c, None),
            None => Response::CalendarIs {
                calendar: self
                    .observe
                    .calendar
                    .as_ref()
                    .map(|c| serde_json::to_value(c).expect("plain data")),
                source: None,
                calendars: None,
                shown: None,
                event_id: None,
            },
        })
    }

    pub(crate) fn set_calendars(
        &mut self,
        args::SetCalendars { calendars, shown }: args::SetCalendars,
    ) -> Result<Response, Response> {
        let calendars = calendars
            .into_iter()
            .map(|v| {
                serde_json::from_value::<orbits::Calendar>(v)
                    .map_err(|e| err("bad_request", format!("calendar: {e}")))
            })
            .collect::<Result<Vec<_>, _>>()?;
        let cals = orbits::CampaignCalendars { calendars, shown };
        let u = self.universe()?;
        let e = orbits::campaign_calendars_event(&u.chronicle, &u.root, &cals)?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        if cals.calendars.is_empty() {
            return self.calendar().map(|r| match r {
                Response::CalendarIs {
                    calendar,
                    source,
                    calendars,
                    shown,
                    ..
                } => Response::CalendarIs {
                    calendar,
                    source,
                    calendars,
                    shown,
                    event_id: Some(id.hex()),
                },
                r => r,
            });
        }
        Ok(calendars_are(&cals, Some(id.hex())))
    }

    pub(crate) fn import_v3(
        &mut self,
        args::ImportV3 {
            save,
            universe_id,
            reconstruct,
        }: args::ImportV3,
    ) -> Result<Response, Response> {
        systems::import_v3(&save, universe_id.as_deref(), reconstruct)
    }

    pub(crate) fn adopt(
        &mut self,
        args::Adopt {
            import_v3,
            mut formation,
            occurred_at_s,
        }: args::Adopt,
    ) -> Result<Response, Response> {
        let mut grown_from = None;
        if let Some(f) = formation.as_mut() {
            if let Some(a) = f.from_star.clone() {
                if f.birth.is_some() || f.envelope.is_some() {
                    return Err(err(
                        "bad_request",
                        "from_star gives the birth: not with birth or envelope",
                    ));
                }
                let (b, now, own) = self.star_birth(&a)?;
                f.star_pins = f.star_pins.take().or(Some(own));
                f.system = Some(a.clone());
                f.birth = Some(b);
                f.now_gyr = f.now_gyr.or(Some(now));
                grown_from = Some(a);
            }
        }
        let u = self.universe()?;
        let a = adopt::adopt(
            &u.chronicle,
            &u.root,
            import_v3,
            formation,
            occurred_at_s,
            grown_from.as_deref(),
        )?;
        let root = u.root.clone();
        let mut adoption = a.events;
        // GZ13: every adopted system not grown from a drawn star is
        // given a star slot now, in the adoption's own event.
        let place: Vec<Address> = a
            .systems
            .iter()
            .filter(|s| grown_from.as_deref() != Some(s.as_str()))
            .filter_map(|s| in_universe(&root, s).ok())
            .collect();
        let (places, _) = if adoption.is_empty() {
            (vec![], vec![])
        } else {
            self.place_systems(&place, None, false, Some(&mut adoption))?
        };
        let u = self.universe()?;
        let mut events = vec![];
        for e in adoption {
            events.push(
                u.chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?
                    .hex(),
            );
        }
        if let Some((sys, run)) = a.run {
            u.runs.insert(sys, run);
        }
        let record = match a.record {
            Some(r) if !events.is_empty() => {
                Some(self.adopt_v3_record(&r, occurred_at_s.unwrap_or(0))?)
            }
            _ => None,
        };
        let u = self.universe()?;
        Ok(Response::Adopted {
            events,
            systems: a.systems,
            facts: a.facts,
            places,
            record,
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
        })
    }

    /// A V3 save's record items, after its facts: GM notes and descriptions
    /// as notes with their audience, routes as links, its tags declared in
    /// the campaign under V3's labels, and what players must not see set
    /// GM only. In order, so a replay writes the same record.
    fn adopt_v3_record(
        &mut self,
        r: &sse_import_v3::Record,
        at_s: i64,
    ) -> Result<serde_json::Value, Response> {
        let at = UniverseTime::seconds(at_s);
        let stack_tags = self.observe.tags.clone();
        let setup = self.observe.setup.clone();
        let u = self.universe()?;
        let mut skipped: Vec<String> = vec![];
        let mut notes = 0u32;
        for n in &r.notes {
            let Ok(a) = in_universe(&u.root, &n.address) else {
                skipped.push(format!("note on {}: not an address here", n.address));
                continue;
            };
            let d = sse_record::NoteDraft {
                subjects: vec![a],
                text: n.text.clone(),
                tags: n.tags.clone(),
                by: "import".into(),
                audience: match n.audience {
                    sse_import_v3::Audience::Gm => sse_record::Audience::gm(),
                    sse_import_v3::Audience::Everyone => sse_record::Audience::everyone(),
                },
                tier: None,
                supersedes: None,
                narrative: false,
                arrives: None,
            };
            sse_record::add_note(
                &mut u.record,
                &d,
                at,
                &Publisher::new("sse.import-v3", "note", sse_import_v3::IMPORTER_VERSION),
            )
            .map_err(record_err)?;
            notes += 1;
        }
        let mut links = 0u32;
        for l in &r.routes {
            let (Ok(a), Ok(b)) = (in_universe(&u.root, &l.a), in_universe(&u.root, &l.b)) else {
                skipped.push(format!("route {}: an end is not in this campaign", l.key));
                continue;
            };
            let d = sse_record::links::LinkDraft {
                root: u.root.clone(),
                id: l.key.clone(),
                a,
                b,
                name: l.name.clone(),
                kind: "route".into(),
                one_way: false,
                nav: None,
                tier: None,
                audience: sse_record::Audience::everyone(),
                writer: "import".into(),
                reason: l.style.as_ref().map(|s| format!("V3 line style {s}")),
                source: Some("v3".into()),
                withdraw: false,
            };
            sse_record::links::set_link(
                &mut u.record,
                &d,
                at,
                &Publisher::new("sse.import-v3", "set_link", sse_import_v3::IMPORTER_VERSION),
            )
            .map_err(record_err)?;
            links += 1;
        }
        let set = campaign_tags(u, &stack_tags)?;
        // V3's categories are groups with the colour V3 gave them. Where a pack
        // has the group and no colour for it, it takes V3's.
        for (id, g) in &r.tag_groups {
            let (field, text) = match set.groups.get(id) {
                Some((_, have)) if have.colour.is_some() || g.colour.is_none() => continue,
                Some((_, have)) => {
                    let mut look = have.look();
                    look.colour.clone_from(&g.colour);
                    (tags::LOOK_GROUP, serde_json::to_string(&look))
                }
                None if id == tags::RESERVED_GROUP => continue,
                None => (
                    tags::CAMPAIGN_GROUP,
                    serde_json::to_string(&tags::TagGroup {
                        id: id.clone(),
                        label: g.label.clone(),
                        about: None,
                        colour: g.colour.clone(),
                        carries: BTreeMap::new(),
                        applies_to: vec![],
                        exclusive: false,
                    }),
                ),
            };
            let text = sse_core::cbor::Value::Text(text.expect("plain data"));
            keep_campaign_tag(u, BTreeMap::from([(format!("{field}{id}"), text)]))?;
        }
        let mut tags = 0u32;
        for (id, label) in &r.tags_declared {
            if !set.declared(id) {
                declare_campaign_tag_as(u, id, label, r.tag_colours.get(id))?;
                tags += 1;
            }
        }
        let mut changes: Vec<sse_observe::KnownChange> = vec![];
        for h in &r.hidden {
            if let Ok(a) = in_universe(&u.root, h) {
                changes.push(sse_observe::KnownChange {
                    address: a,
                    field: None,
                    to: Some(sse_observe::Landmark::GmOnly),
                    told: None,
                });
            }
        }
        for (h, f) in &r.hidden_fields {
            if let Ok(a) = in_universe(&u.root, h) {
                changes.push(sse_observe::KnownChange {
                    address: a,
                    field: Some(f.clone()),
                    to: Some(sse_observe::Landmark::GmOnly),
                    told: None,
                });
            }
        }
        let hidden = changes.len() as u32;
        match (&setup, changes.is_empty()) {
            (_, true) => {}
            (None, false) => skipped.push(format!(
                "{hidden} hidden from players: the pack stack defines no data views, so set them by hand"
            )),
            (Some(setup), false) => {
                sse_observe::set_known(
                    &mut u.chronicle,
                    &changes,
                    sse_observe::view::EVERYONE,
                    &setup.landmarks(),
                    &setup.views_by_id(),
                    &setup.campaign,
                    at,
                    at,
                    &Publisher::new("sse.import-v3", "set_known", sse_import_v3::IMPORTER_VERSION),
                )
                .map_err(|e| err("chronicle", format!("{e}")))?;
            }
        }
        Ok(serde_json::json!({
            "notes": notes,
            "links": links,
            "tags_declared": tags,
            "hidden": hidden,
            "skipped": skipped,
        }))
    }

    /// `set_authored_batch`: every edit in one `authored.set` event. Tag
    /// edits keep TG1's rules (exclusive groups hold, a new name joins the
    /// campaign's tags), checked against the facts at that time plus the
    /// batch's own earlier tags on the same address.
    pub(crate) fn set_authored_batch(
        &mut self,
        args::SetAuthoredBatch {
            edits,
            occurred_at_s,
            evidence,
            source,
        }: args::SetAuthoredBatch,
    ) -> Result<Response, Response> {
        let edits: &[crate::protocol::BatchEdit] = &edits;
        let evidence: Option<&str> = evidence.as_deref();
        if edits.is_empty() {
            return Err(err("empty_batch", "a batch needs at least one edit"));
        }
        let impossible = edits.iter().any(|e| e.impossible == Some(true));
        if impossible && edits.iter().any(|e| e.impossible != Some(true)) {
            return Err(err(
                "mixed_batch",
                "a batch is either all impossible edits or none: send the impossible ones as their own batch",
            ));
        }
        let catalogued = match evidence.unwrap_or("authored") {
            "authored" => false,
            "catalogued" => true,
            other => {
                return Err(err(
                    "bad_evidence",
                    format!("a batch's evidence is authored or catalogued, not {other:?}"),
                ))
            }
        };
        if catalogued && impossible {
            return Err(err(
                "mixed_batch",
                "a catalogued batch holds facts from a catalogue, so none can be impossible",
            ));
        }
        if source.as_deref().is_some_and(|s| s.trim().is_empty()) {
            return Err(err(
                "bad_source",
                "a source, when given, names the catalogue",
            ));
        }
        let stack_tags = self.observe.tags.clone();
        let facts = self.facts();
        let u = self.universe()?;
        let set_now = campaign_tags(u, &stack_tags)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(occurred_at_s));
        let mut set: BTreeMap<Address, BTreeMap<String, Value>> = BTreeMap::new();
        let mut declare: Vec<String> = vec![];
        for e in edits {
            let a = in_universe(&u.root, &e.address)?;
            cosmos::check_inked(&u.seed, &u.root, &a, &e.field, &e.value)?;
            let v = json_to_value(&e.value)
                .map_err(|m| err("bad_value", format!("{a} {}: {m}", e.field)))?;
            check_fact(&facts, &e.field, &v)?;
            if let (Some(tag), Value::Bool(true)) = (e.field.strip_prefix("tag."), &v) {
                let have: Vec<String> = state
                    .facts
                    .get(&a)
                    .into_iter()
                    .flatten()
                    .chain(set.get(&a).into_iter().flatten())
                    .filter(|(_, v)| **v == Value::Bool(true))
                    .filter_map(|(f, _)| f.strip_prefix("tag.").map(str::to_string))
                    .collect();
                if let Some(m) = set_now.exclusive_clash(tag, &have) {
                    return Err(err("exclusive_tag", format!("{a}: {m}")));
                }
                if !set_now.declared(tag) && !declare.iter().any(|d| d == tag) {
                    declare.push(tag.to_string());
                }
            }
            set.entry(a).or_default().insert(e.field.clone(), v);
        }
        let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        hosts_ok(&latest.facts, &set).map_err(|m| err("bad_host", m))?;
        let t = UniverseTime::seconds(occurred_at_s);
        let subject: Vec<Address> = set.keys().cloned().collect();
        let mut body = author_event(
            kinds::AUTHORED_SET,
            t,
            u.chronicle.next_stamp(),
            set,
            Publisher::new("gm", "edit", "1"),
        );
        body.payload.data =
            source.map(|t| Value::Map(BTreeMap::from([("source".to_string(), Value::Text(t))])));
        body.evidence = if catalogued && !impossible {
            Evidence::Catalogued
        } else {
            author::evidence(impossible)
        };
        motion::hand_over(&u.chronicle, &mut body, occurred_at_s);
        let ev = author::seal(body)?;
        let id = u
            .chronicle
            .append(ev)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        for t in &declare {
            declare_campaign_tag(u, t)?;
        }
        Ok(Response::Authored {
            event_id: id.hex(),
            affected: subject.iter().map(|a| a.to_string()).collect(),
            state_hash: latest_hash(&u.chronicle),
            declared_tag: (!declare.is_empty()).then(|| declare.join(", ")),
        })
    }
}

/// The campaign's own calendars as `calendar` answers them.
fn calendars_are(c: &orbits::CampaignCalendars, event_id: Option<String>) -> Response {
    let v = |c: &orbits::Calendar| serde_json::to_value(c).expect("plain data");
    let shown = c.shown();
    Response::CalendarIs {
        calendar: shown.map(v),
        source: Some("campaign".into()),
        calendars: Some(c.calendars.iter().map(v).collect()),
        shown: shown.map(|s| s.name.clone()),
        event_id,
    }
}
