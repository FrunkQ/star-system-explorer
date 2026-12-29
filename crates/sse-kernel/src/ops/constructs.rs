//! Constructs: templates, building, joining, mounting, staging and power.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn templates(&mut self) -> Result<Response, Response> {
        Ok(Response::TemplatesListed {
            templates: arr(serde_json::to_value(&self.observe.templates.templates).expect("plain")),
        })
    }

    pub(crate) fn create(
        &mut self,
        args::Create {
            template,
            design,
            under,
            key,
            name,
            known,
            at_s,
        }: args::Create,
    ) -> Result<Response, Response> {
        let mut t = match (template, design) {
            (Some(template), None) => self
                .observe
                .templates
                .get(&template)
                .ok_or_else(|| err("unknown_template", format!("no template {template}")))?
                .clone(),
            (None, Some(d)) => sse_trigger::templates::Template::built_to(
                &d.id,
                &d.kind,
                &d.label,
                d.made.as_ref(),
            ),
            _ => {
                return Err(err(
                    "bad_request",
                    "create: give a template or a design, one of them",
                ))
            }
        };
        if let Some((f, v)) = self.starts_known(known.as_deref())? {
            t.doc.facts.insert(f, v.into());
        }
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let under = in_universe(&u.root, &under)?;
        let (c, _) = sse_trigger::templates::create(
            &mut u.chronicle,
            &mut u.record,
            &reg,
            &u.root,
            &t,
            &under,
            key.as_deref(),
            name.as_deref(),
            UniverseTime::seconds(at_s),
            vec![],
        )
        .map_err(|e| err("create_refused", e))?;
        Ok(Response::Created {
            address: c.address,
            event_id: c.event,
            kept: c.kept,
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn retire(
        &mut self,
        args::Retire {
            address,
            reason,
            at_s,
        }: args::Retire,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let id = sse_trigger::templates::retire(
            &mut u.chronicle,
            &a,
            reason.as_deref(),
            UniverseTime::seconds(at_s),
            &Publisher::new("gm", "retire", "1"),
        )
        .map_err(|e| err("retire_refused", e))?;
        Ok(Response::Retired {
            event_id: id.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn preview_tree(
        &mut self,
        args::PreviewTree {
            system,
            at_s,
            edits,
        }: args::PreviewTree,
    ) -> Result<Response, Response> {
        const EDIT_OPS: [&str; 5] = [
            "set_authored",
            "set_authored_batch",
            "rehost",
            "withdraw",
            "restore",
        ];
        let reqs: Vec<Request> = edits
            .iter()
            .enumerate()
            .map(|(i, e)| {
                let op = e["op"].as_str().unwrap_or("");
                if !EDIT_OPS.contains(&op) {
                    return Err(err(
                        "bad_request",
                        format!(
                            "edit {i}: {op:?} is not an edit a tree can preview ({})",
                            EDIT_OPS.join(", ")
                        ),
                    ));
                }
                serde_json::from_value(e.clone())
                    .map_err(|x| err("bad_request", format!("edit {i}: {x}")))
            })
            .collect::<Result<_, _>>()?;
        let (root, seed) = {
            let u = self.universe()?;
            (u.root.clone(), u.seed)
        };
        let a = in_universe(&root, &system)?;
        let read = |k: &mut Kernel| -> Result<serde_json::Value, Response> {
            let u = k.universe()?;
            let mut st = u.chronicle.state_at(UniverseTime::seconds(at_s));
            withdraw::drop_withdrawn(&mut st.facts);
            Ok(tree::tree(&st, &a, at_s, Some(&seed)))
        };
        let before = read(self)?;
        let saved = self.universe.clone();
        let mut failed = None;
        for (i, r) in reqs.into_iter().enumerate() {
            if let Response::Error { code, message, .. } = self.handle(r) {
                failed = Some(err(&code, format!("edit {i}: {message}")));
                break;
            }
        }
        let after = if failed.is_none() {
            read(self)
        } else {
            Ok(serde_json::Value::Null)
        };
        self.universe = saved;
        if let Some(e) = failed {
            return Err(e);
        }
        let after = after?;
        Ok(Response::TreePreviewed {
            changed: tree::changed(&before, &after),
            before,
            after,
        })
    }

    pub(crate) fn rehost(
        &mut self,
        args::Rehost {
            address,
            to,
            keep,
            at_s,
        }: args::Rehost,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let h = in_universe(&u.root, &to)?;
        let system = a
            .segments()
            .iter()
            .position(|s| s.kind() == "sys")
            .and_then(|i| {
                let mut x = Some(a.clone());
                while let Some(y) = x.clone() {
                    if y.segments().len() == i + 1 {
                        return Some(y);
                    }
                    x = y.parent();
                }
                None
            })
            .ok_or_else(|| err("bad_address", format!("{a} is not in a system")))?;
        let mut st = u.chronicle.state_at(UniverseTime::seconds(at_s));
        withdraw::drop_withdrawn(&mut st.facts);
        let facts: BTreeMap<Address, BTreeMap<String, Value>> = st
            .facts
            .iter()
            .filter(|(x, _)| system.contains(x))
            .map(|(x, r)| (x.clone(), r.clone()))
            .collect();
        let row = orbits::rehost(
            &facts,
            &system,
            &a,
            &h,
            at_s,
            Some(&u.seed),
            keep.unwrap_or(orbits::Keep::Tidy),
        )
        .map_err(|m| err("rehost_refused", m))?;
        let set: BTreeMap<Address, BTreeMap<String, Value>> = [(a.clone(), row)].into();
        let latest = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        hosts_ok(&latest.facts, &set).map_err(|m| err("bad_host", m))?;
        let t = UniverseTime::seconds(at_s);
        let mut body = author_event(
            kinds::AUTHORED_SET,
            t,
            u.chronicle.next_stamp(),
            set,
            Publisher::new("gm", "rehost", "1"),
        );
        motion::hand_over(&u.chronicle, &mut body, at_s);
        let ev = author::seal(body)?;
        let id = u
            .chronicle
            .append(ev)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::Authored {
            event_id: id.hex(),
            affected: vec![a.to_string()],
            state_hash: latest_hash(&u.chronicle),
            declared_tag: None,
        })
    }

    pub(crate) fn split_construct(
        &mut self,
        args::SplitConstruct {
            address,
            key,
            name,
            parts,
            mass_kg,
            at_s,
        }: args::SplitConstruct,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let (child, id) = sse_trigger::split::split(
            &mut u.chronicle,
            &u.root,
            &sse_trigger::split::SplitAsk {
                address: &a,
                key: key.as_deref(),
                name: name.as_deref(),
                parts: parts.as_deref().unwrap_or(&[]),
                mass_kg,
                at: UniverseTime::seconds(at_s),
            },
            &Publisher::new("gm", "split", "1"),
        )
        .map_err(|e| err("split_refused", e))?;
        Ok(Response::ConstructSplit {
            address: child.to_string(),
            event_id: id.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn join_constructs(
        &mut self,
        args::JoinConstructs {
            address,
            with,
            how,
            at_s,
        }: args::JoinConstructs,
    ) -> Result<Response, Response> {
        let how = how.unwrap_or(sse_trigger::split::How::Dock);
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let w = in_universe(&u.root, &with)?;
        let id = sse_trigger::split::join(
            &mut u.chronicle,
            &u.root,
            &a,
            &w,
            how,
            UniverseTime::seconds(at_s),
            &Publisher::new("gm", "join", "1"),
        )
        .map_err(|e| err("join_refused", e))?;
        Ok(Response::ConstructsJoined {
            how: serde_json::to_value(how)
                .ok()
                .and_then(|v| v.as_str().map(str::to_string))
                .unwrap_or_default(),
            event_id: id.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn mount_construct(
        &mut self,
        args::MountConstruct {
            address,
            on,
            place,
            port,
            own_port,
            bay,
            along_m,
            clock_deg,
            stand_off_m,
            bond,
            lines,
            push_m_s,
            berth,
            heading,
            ends,
            made,
            authored,
            fixture,
            nav,
            system,
            at_s,
        }: args::MountConstruct,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let h = in_universe(&u.root, &on)?;
        let at = UniverseTime::seconds(at_s);
        let mut eph = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        if let Some(s) = &mut eph {
            crate::nav::docks_near(s, u, system.as_deref(), at_s)?;
        }
        let mut log_notes = vec![];
        flights::check_capture(
            &u.record,
            &u.root,
            &h,
            &a,
            at_s,
            eph.as_ref()
                .map(|s| s as &dyn sse_nav::flightlog::Ephemeris),
            authored.unwrap_or(false),
            &mut log_notes,
        )?;
        let berth = berth.map(|b| *b).map(|b| sse_trigger::stand::Berth {
            come: b.come.map(|c| sse_trigger::stand::Coming {
                turn: flights::turned_with(&u.chronicle.state_at(at), &h, at_s).or(c.turn),
                ..c
            }),
            ..b
        });
        // One with no berth, or whose carrier does not turn, is only held.
        let line = flights::joins(
            &u.chronicle.state_at(at),
            &a,
            &h,
            berth.as_ref(),
            heading,
            ends.zip(made),
            at_s,
        )
        .and_then(|p| p.map(|p| flights::line_fact(&p)).transpose())
        .map_err(|e| err("mount_refused", e))?;
        // A structure's docks are its form's.
        let docks: Vec<String> = eph
            .iter()
            .flat_map(|s| &s.structures)
            .filter(|s| s.address == h.to_string())
            .flat_map(|s| s.docks.iter().map(|d| d.id.clone()))
            .collect();
        let d = sse_trigger::mount::mount(
            &mut u.chronicle,
            &u.root,
            &sse_trigger::mount::MountAsk {
                carried: &a,
                carrier: &h,
                place: Some(place),
                port: port.as_deref(),
                own_port: own_port.as_deref(),
                bay: bay.as_deref(),
                along_m,
                clock_deg,
                stand_off_m,
                bond,
                lines: lines.as_deref().unwrap_or(&[]),
                docks: &docks,
                push_m_s,
                berth,
                heading,
                line,
                at,
            },
            &Publisher::new("gm", "mount", "1"),
        )
        .map_err(|e| err("mount_refused", e))?;
        let root = u.root.clone();
        let logged = flights::on_capture(
            &mut u.record,
            &root,
            &h,
            &a,
            d.mount.place.word(),
            d.mount.port.as_deref(),
            at_s,
        )?;
        let st = u.chronicle.state_at(at);
        let mut notes = d.notes;
        if !logged.is_empty() {
            notes.extend(log_notes);
        }
        Ok(Response::ConstructMounted {
            address: a.to_string(),
            mount: d.mount.to_json(),
            compound: sse_trigger::mount::compound(&st, &d.root).to_json(),
            notes,
            logged,
            event_id: d.event.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn point_construct(
        &mut self,
        args::PointConstruct {
            address,
            heading,
            rpm,
            from_rpm,
            axis,
            over_s,
            at_s,
        }: args::PointConstruct,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let at = UniverseTime::seconds(at_s);
        if let Some(rpm) = rpm {
            if flights::turned_with(&u.chronicle.state_at(at), &a, at_s).is_some() {
                return Err(err(
                    "point_refused",
                    format!("{a} turns with another at {rpm} turns a minute only as a pair: tell the two (`line_construct`)"),
                ));
            }
        }
        let told = sse_trigger::mount::point(
            &mut u.chronicle,
            &u.root,
            &a,
            &sse_trigger::stand::Told {
                heading,
                hz: rpm.map(|r| r / 60.0),
                from_hz: from_rpm.map(|r| r / 60.0),
                axis,
                over_s: over_s.unwrap_or(0.0),
            },
            at,
            &Publisher::new("gm", "point", "1"),
        )
        .map_err(|e| err("point_refused", e))?;
        Ok(Response::ConstructPointed {
            address: a.to_string(),
            heading: serde_json::to_value(told.0).expect("plain"),
            event_id: told.1.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn line_construct(
        &mut self,
        args::LineConstruct {
            address,
            let_out_m,
            rpm,
            over_s,
            ends,
            made,
            fixture,
            nav,
            system,
            at_s,
        }: args::LineConstruct,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let eph = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let a = in_universe(&u.root, &address)?;
        let at = UniverseTime::seconds(at_s);
        let st = u.chronicle.state_at(at);
        let refused = |e: String| err("line_refused", e);
        let told = flights::line_told(
            &u.record,
            &u.root,
            &st,
            &a,
            &flights::LineAsk {
                let_out_m,
                rpm,
                over_s: over_s.unwrap_or(0.0),
                ends,
                made,
                at_s,
            },
            eph.as_ref()
                .map(|s| s as &dyn sse_nav::flightlog::Ephemeris),
        )
        .map_err(refused)?;
        let id = sse_trigger::mount::line(
            &mut u.chronicle,
            &u.root,
            &a,
            flights::line_fact(&told.pair).map_err(refused)?,
            told.heading,
            at,
            &Publisher::new("gm", "line", "1"),
        )
        .map_err(refused)?;
        Ok(Response::LineWorked {
            address: a.to_string(),
            figures: serde_json::to_value(told.pair.figures_in_the_end(at_s)).expect("plain"),
            notes: told.notes,
            event_id: id.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn release_construct(
        &mut self,
        args::ReleaseConstruct {
            address,
            from,
            push_m_s,
            fixture,
            nav,
            system,
            at_s,
        }: args::ReleaseConstruct,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let mut eph = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        if let Some(s) = &mut eph {
            crate::nav::docks_near(s, u, system.as_deref(), at_s)?;
        }
        let a = in_universe(&u.root, &address)?;
        let from = from.map(|f| in_universe(&u.root, &f)).transpose()?;
        let at = UniverseTime::seconds(at_s);
        let swung = flights::line_now(&u.chronicle.state_at(at), &a, at_s)
            .map(|p| flights::swung(&p, at_s));
        let d = sse_trigger::mount::release(
            &mut u.chronicle,
            &u.root,
            &a,
            from.as_ref(),
            push_m_s,
            swung.as_ref(),
            at,
            &Publisher::new("gm", "release", "1"),
        )
        .map_err(|e| err("release_refused", e))?;
        let root = u.root.clone();
        let carrier: Address = d
            .mount
            .on
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let (logged, log_notes) = flights::on_release(
            &mut u.record,
            &root,
            &carrier,
            &a,
            (d.mount.place.word(), d.mount.port.as_deref()),
            d.mount.push_m_s,
            d.stood.as_ref(),
            d.carrier_stood.as_ref(),
            at_s,
            eph.as_ref()
                .map(|s| s as &dyn sse_nav::flightlog::Ephemeris),
        )?;
        let st = u.chronicle.state_at(at);
        let mut notes = d.notes;
        if logged.is_empty() {
            notes.extend(log_notes.into_iter().filter(|n| n.contains("give it")));
        } else {
            notes.retain(|n| !n.contains("the flight log uses the pack's"));
            notes.extend(log_notes);
        }
        Ok(Response::ConstructReleased {
            address: a.to_string(),
            mount: d.mount.to_json(),
            compound: sse_trigger::mount::compound(&st, &d.root).to_json(),
            notes,
            logged,
            event_id: d.event.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn staging_dv(
        &mut self,
        args::StagingDv {
            stages,
            payload,
            payload_kg,
            at_s,
        }: args::StagingDv,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        budgets::staging_dv(u, &stages, payload.as_deref(), payload_kg, at_s)
    }

    pub(crate) fn transfer_propellant(
        &mut self,
        args::TransferPropellant {
            from,
            to,
            t,
            tank,
            writer,
            reason,
            from_held_t,
            to_held_t,
            authored,
            at_s,
        }: args::TransferPropellant,
    ) -> Result<Response, Response> {
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let a = in_universe(&u.root, &from)?;
        let b = in_universe(&u.root, &to)?;
        budgets::transfer_propellant(
            u,
            &reg,
            &a,
            &b,
            &budgets::Pumped {
                t,
                tank: tank.as_deref(),
                held_t: [from_held_t, to_held_t],
                authored: authored.unwrap_or(false),
            },
            writer,
            reason,
            at_s,
        )
    }
}
