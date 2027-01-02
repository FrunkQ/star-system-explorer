//! The campaign record: notes, kept values, actors, holdings, links, tech, rules, intents and programs.

use crate::protocol::args;
use crate::*;
use sse_core::order::Order as _;
use sse_record::groundworks::{groundworks_at, MadeFor};

/// Whether `a` may run a program: its template lists it, or the program only
/// flies standing orders and they name it (`orders.ship_role`, RF3).
fn may_run(
    u: &Universe,
    a: &Address,
    d: &sse_trigger::programs::ProgramDoc,
    at_s: i64,
) -> Result<(), String> {
    let at = UniverseTime::seconds(at_s);
    let listed = sse_trigger::templates::may_run(&u.chronicle, a, &d.id, at);
    let ordered = d.only_flies()
        && u.chronicle
            .state_at(at)
            .get(a, sse_trigger::templates::fields::RETIRED)
            != Some(&Value::Bool(true))
        && u.record.state_at(at).get(a, "orders.ship_role") == Some(&Value::Text(d.id.clone()));
    if ordered {
        Ok(())
    } else {
        listed
    }
}

impl Kernel {
    pub(crate) fn add_note(
        &mut self,
        args::AddNote {
            address,
            links,
            text,
            tags,
            by,
            audience,
            tier,
            supersedes,
            narrative,
            at_s,
            arrives_at_s,
        }: args::AddNote,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let mut subjects = vec![in_universe(&u.root, &address)?];
        for l in links.unwrap_or_default() {
            subjects.push(in_universe(&u.root, &l)?);
        }
        let audience: sse_record::Audience = match audience {
            None => sse_record::Audience::gm(),
            Some(v) => serde_json::from_value(v).map_err(|e| {
                err(
                    "bad_note",
                    format!("audience: \"everyone\", \"gm\" or a list ({e})"),
                )
            })?,
        };
        let supersedes =
            match supersedes {
                None => None,
                Some(h) => Some(ContentHash::parse(&h).ok_or_else(|| {
                    err("bad_note", format!("supersedes {h:?} is not an event id"))
                })?),
            };
        let by = by.unwrap_or_else(|| "gm".into());
        let d = sse_record::NoteDraft {
            subjects,
            text,
            tags: tags.unwrap_or_default(),
            by: by.clone(),
            audience,
            tier,
            supersedes,
            narrative: narrative.unwrap_or(false),
            arrives: arrives_at_s.map(UniverseTime::seconds),
        };
        let id = sse_record::add_note(
            &mut u.record,
            &d,
            UniverseTime::seconds(at_s),
            &Publisher::new(&by, "note", "1"),
        )
        .map_err(record_err)?;
        let note = u
            .record
            .events()
            .iter()
            .rev()
            .find(|e| e.id == id)
            .and_then(sse_record::note_of)
            .expect("just written");
        Ok(Response::NoteAdded {
            note_id: id.hex(),
            audience: serde_json::to_value(&note.audience).expect("plain"),
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn set_kept(
        &mut self,
        args::SetKept {
            address,
            kind,
            value,
            writer,
            reason,
            at_s,
        }: args::SetKept,
    ) -> Result<Response, Response> {
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let value = match value {
            serde_json::Value::Null => None,
            v => Some(json_to_value(&v).map_err(|e| err("bad_value", e))?),
        };
        let at = UniverseTime::seconds(at_s);
        let previous = u.record.state_at(at).get(&a, &kind).cloned();
        let id = sse_record::set_kept(
            &mut u.record,
            &reg,
            &sse_record::KeptSet {
                address: a,
                kind,
                value,
                writer: writer.unwrap_or_else(|| "gm".into()),
                reason,
                causes: vec![],
            },
            at,
            &Publisher::new("gm", "set_kept", "1"),
        )
        .map_err(record_err)?;
        Ok(Response::KeptSet {
            change_id: id.hex(),
            previous: previous.map_or(serde_json::Value::Null, |v| {
                serde_json::to_value(&v).expect("plain")
            }),
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn transfer(
        &mut self,
        args::Transfer {
            kind,
            from,
            to,
            kg,
            writer,
            reason,
            at_s,
        }: args::Transfer,
    ) -> Result<Response, Response> {
        let reg = self.observe.record.clone();
        let sheet = self.observe.reference.clone();
        let kinds = self.observe.resources.clone();
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let a = in_universe(&u.root, &from)?;
        let b = in_universe(&u.root, &to)?;
        transfer(
            u, &reg, &sheet, &kinds, &kind, &a, &b, kg, writer, reason, at_s,
        )
    }

    pub(crate) fn mine(
        &mut self,
        args::Mine {
            ship,
            body,
            kind,
            hours,
            writer,
            at_s,
        }: args::Mine,
    ) -> Result<Response, Response> {
        let reg = self.observe.record.clone();
        let sheet = self.observe.reference.clone();
        let kinds = self.observe.resources.clone();
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let s_a = in_universe(&u.root, &ship)?;
        let b_a = in_universe(&u.root, &body)?;
        if !(hours.is_finite() && hours > 0.0) {
            return Err(err(
                "bad_value",
                "mine for a positive, finite number of hours",
            ));
        }
        let st = u.chronicle.state_at(UniverseTime::seconds(at_s));
        // The fact holds kg/s (the fact table's SI); `mine` counts hours.
        let rate = 3600.0
            * match st.get(&s_a, MINING_RATE) {
                Some(Value::Float(f)) if f.is_finite() && *f > 0.0 => *f,
                Some(Value::Int(i)) if *i > 0 => *i as f64,
                _ => {
                    return Err(err(
                        "no_mining_rate",
                        format!("{s_a} has no {MINING_RATE} fact (kg/s): it cannot mine"),
                    ))
                }
            };
        let state = u.record.state_at(UniverseTime::seconds(at_s));
        let natural = natural_kg(u, &b_a, &kind, at_s, &sheet, &kinds, &state)?;
        let held = inventory::Held::at(&state, &b_a, &kind, natural).held_kg();
        let kg = (rate * hours).min(held);
        if kg <= 0.0 {
            return Err(err("not_enough", format!("{b_a} holds no {kind} to mine")));
        }
        let reason = Some(format!(
            "mined {kg} kg of {kind} in {hours} h at {rate} kg/h{}",
            if kg < rate * hours {
                ", all there was"
            } else {
                ""
            }
        ));
        transfer(
            u, &reg, &sheet, &kinds, &kind, &b_a, &s_a, kg, writer, reason, at_s,
        )
    }

    pub(crate) fn read_inventory(
        &mut self,
        args::ReadInventory {
            system,
            body,
            kinds,
            at_s,
            ship,
        }: args::ReadInventory,
    ) -> Result<Response, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        if !u.root.contains(&a) {
            return Err(err(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        u.ensure_run(&system, &a)?;
        let ship = ship
            .map(|s| nav::ship(&nav::nav_settings(), &s))
            .transpose()?;
        let (stack, flows) = self
            .stack
            .as_ref()
            .ok_or_else(|| err("no_stack", "load a pack stack first"))?;
        let taggers = inventory::Taggers {
            flows: flows
                .values()
                .filter(|f| {
                    let at = sse_physics::starts::RESOURCES_COUNTED;
                    f.tags_any() && sse_physics::starts::declares(&f.doc, at)
                })
                .collect(),
            cx: Context {
                atoms: &self.atoms,
                kinds: &stack.kinds,
                units: &stack.units,
            },
        };
        inventory::read(
            &u.chronicle,
            &u.seed,
            &a,
            body.as_deref(),
            kinds.as_deref(),
            at_s,
            u.runs.get(&system),
            &self.observe.reference,
            &self.observe.resources,
            &u.record
                .state_at(UniverseTime::seconds(at_s.unwrap_or(i64::MAX))),
            ship.as_ref(),
            Some(&taggers),
        )
    }

    pub(crate) fn add_actor(
        &mut self,
        args::AddActor {
            id,
            parent,
            name,
            kind,
            at_s,
        }: args::AddActor,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let parent = match parent {
            None => None,
            Some(p) => Some(in_universe(&u.root, &p)?),
        };
        let root = u.root.clone();
        let a = sse_record::add_actor(
            &mut u.record,
            &root,
            parent.as_ref(),
            &id,
            &name,
            &kind,
            UniverseTime::seconds(at_s),
            &Publisher::new("gm", "add_actor", "1"),
        )
        .map_err(record_err)?;
        Ok(Response::ActorAdded {
            address: a.to_string(),
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn disclosures(
        &mut self,
        args::Disclosures { audience, at_s }: args::Disclosures,
    ) -> Result<Response, Response> {
        if audience == sse_observe::scene::GM {
            return Err(err(
                "bad_audience",
                "the GM reads the record itself (op record)",
            ));
        }
        let root = self.universe()?.root.to_string();
        let scene = match self.scene_op(audience.clone(), root, None, at_s, None)? {
            Response::Scene { scene, .. } => scene,
            other => return Err(other),
        };
        let u = self.universe()?;
        let rstate = u.record.state_at(UniverseTime::seconds(at_s));
        let mut items = Vec::new();
        // One stream id per note, the same at every subject it names.
        let mut ids: BTreeMap<String, String> = BTreeMap::new();
        for sub in scene["subjects"].as_array().into_iter().flatten() {
            let a: Address = sub["address"]
                .as_str()
                .unwrap_or("")
                .parse()
                .expect("scene addresses parse");
            let rf = rstate.facts.get(&a);
            let kept: Vec<serde_json::Value> = sub["facts"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|f| {
                    f["placeholder"].is_null()
                        && rf.is_some_and(|m| m.contains_key(f["field"].as_str().unwrap_or("")))
                })
                .map(|f| {
                    let mut f = f.clone();
                    if let Some(o) = f.as_object_mut() {
                        o.remove("marks");
                    }
                    f
                })
                .collect();
            let notes: Vec<serde_json::Value> = sub["notes"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|x| {
                    let mut at: Vec<String> = x["links"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|l| l.as_str().map(str::to_string))
                        .collect();
                    at.push(a.to_string());
                    at.order();
                    let key = serde_json::json!([at, x["at_s"], x["by"], x["text"], x["tags"]])
                        .to_string();
                    let next = format!("n{}", ids.len() + 1);
                    let id = ids.entry(key).or_insert(next).clone();
                    let mut x = x.clone();
                    x["id"] = serde_json::json!(id);
                    x
                })
                .collect();
            if kept.is_empty() && notes.is_empty() {
                continue;
            }
            let mut item = serde_json::json!({"subject": a.to_string()});
            if !notes.is_empty() {
                item["notes"] = serde_json::json!(notes);
            }
            if !kept.is_empty() {
                item["kept"] = serde_json::json!(kept);
            }
            items.push(item);
        }
        let stream_hash = ContentHash::of(&items)
            .map_err(|e| err("internal", format!("{e:?}")))?
            .hex();
        Ok(Response::Disclosed {
            audience,
            at_s,
            items,
            stream_hash,
        })
    }

    pub(crate) fn record(
        &mut self,
        args::Record { address, at_s }: args::Record,
    ) -> Result<Response, Response> {
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let notes = sse_record::notes_at(u.record.events(), at)
            .into_iter()
            .filter(|n| n.about(&a))
            .map(|n| serde_json::to_value(&n).expect("plain"))
            .collect();
        let kept = sse_record::kept_at(&u.record, &reg, &a, at)
            .into_iter()
            .map(|k| serde_json::to_value(&k).expect("plain"))
            .collect();
        let actors = sse_record::actors(&u.record, &a, at)
            .into_iter()
            .map(|(x, n, k)| serde_json::json!({"address": x.to_string(), "name": n, "kind": k}))
            .collect();
        Ok(Response::RecordRead {
            address: a.to_string(),
            notes,
            kept,
            actors,
        })
    }

    pub(crate) fn hold(
        &mut self,
        args::Hold {
            place,
            layer,
            key,
            status,
            strength,
            extent,
            by,
            tier,
            audience,
            writer,
            reason,
            source,
            withdraw,
            at_s,
        }: args::Hold,
    ) -> Result<Response, Response> {
        self.observe.layers.rules(&layer)?;
        let u = self.universe()?;
        let place = in_universe(&u.root, &place)?;
        let bad = |m: String| err("bad_holding", m);
        let status = match status.as_str() {
            "holds" => sse_record::holdings::Status::Holds,
            "claims" => sse_record::holdings::Status::Claims,
            "influences" => sse_record::holdings::Status::Influences,
            o => return Err(bad(format!("status {o:?}: holds, claims or influences"))),
        };
        let extent = match extent {
                    None => None,
                    Some(v) => Some(serde_json::from_value(v).map_err(|e| {
                        bad(format!(
                            "extent: {{reach: {{value, unit}}}}, {{band: [q, q]}} or {{outline, frame}} ({e})"
                        ))
                    })?),
                };
        let audience: sse_record::Audience = match audience {
            None => sse_record::Audience::gm(),
            Some(v) => serde_json::from_value(v)
                .map_err(|e| bad(format!("audience: \"everyone\", \"gm\" or a list ({e})")))?,
        };
        let writer = writer.unwrap_or_else(|| "gm".into());
        let d = sse_record::holdings::HoldDraft {
            place,
            layer,
            key,
            status,
            strength,
            extent,
            by,
            tier,
            audience,
            writer: writer.clone(),
            reason,
            source,
            withdraw: withdraw.unwrap_or(false),
        };
        let id = sse_record::holdings::hold(
            &mut u.record,
            &d,
            UniverseTime::seconds(at_s),
            &Publisher::new(&writer, "hold", "1"),
        )
        .map_err(record_err)?;
        let h = sse_record::holdings::history(
            u.record.events(),
            &d.layer,
            UniverseTime::seconds(i64::MAX),
        )
        .into_iter()
        .find(|h| h.event == id.hex());
        Ok(Response::Held {
            holding_id: id.hex(),
            holding: serde_json::to_value(&h).expect("plain"),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn holdings(
        &mut self,
        args::Holdings {
            place,
            layer,
            inside,
            point,
            at_s,
            audience,
            according_to,
            history,
        }: args::Holdings,
    ) -> Result<Response, Response> {
        let inside = inside.unwrap_or(false);
        if inside && point.is_some() {
            return Err(err(
                "bad_point",
                "a point asks about one place: leave out `inside`",
            ));
        }
        let rules = self.observe.layers.rules(&layer)?;
        let u = self.universe()?;
        let place = in_universe(&u.root, &place)?;
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let mut live = sse_record::holdings::holdings_at(u.record.events(), &layer, at);
        if let Some(who) = audience.as_deref() {
            let secret = self.kept_from(who, at_s, live.iter().map(|h| &h.place))?;
            live.retain(|h| !secret.contains(&h.place));
        }
        let u = self.universe()?;
        let view = sse_record::holdings::View {
            audience: audience.unwrap_or_else(|| "gm".into()),
            according_to,
        };
        let world = territory_world(u, &live, std::slice::from_ref(&place), at)?;
        let holdings = if inside {
            sse_record::holdings::holdings_in(&place, &live, &view, &rules, &world)
        } else {
            match point {
                Some(p) => sse_record::holdings::who_holds_point(
                    &place, &p.frame, p.xy, &live, &view, &rules, &world,
                ),
                None => sse_record::holdings::who_holds(&place, &live, &view, &rules, &world),
            }
            .into_iter()
            .collect()
        }
        .iter()
        .map(|a| serde_json::to_value(a).expect("plain"))
        .collect();
        let changes = if history.unwrap_or(false) {
            sse_record::holdings::history(u.record.events(), &layer, at)
                .into_iter()
                .filter(|h| place.contains(&h.place) && h.visible_to(&view.audience))
                .map(|h| serde_json::to_value(&h).expect("plain"))
                .collect()
        } else {
            vec![]
        };
        Ok(Response::HoldingsListed {
            layer,
            holdings,
            changes,
        })
    }

    pub(crate) fn set_link(
        &mut self,
        args::SetLink {
            id,
            a,
            b,
            name,
            kind,
            one_way,
            nav,
            tier,
            audience,
            writer,
            reason,
            source,
            withdraw,
            at_s,
        }: args::SetLink,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let (a, b) = (in_universe(&u.root, &a)?, in_universe(&u.root, &b)?);
        let bad = |m: String| err("bad_link", m);
        if let Some(n) = &nav {
            voyage::nav_part(n).map_err(bad)?;
        }
        let audience: sse_record::Audience = match audience {
            None => sse_record::Audience::gm(),
            Some(v) => serde_json::from_value(v)
                .map_err(|e| bad(format!("audience: \"everyone\", \"gm\" or a list ({e})")))?,
        };
        let writer = writer.unwrap_or_else(|| "gm".into());
        let d = sse_record::links::LinkDraft {
            root: u.root.clone(),
            id,
            a,
            b,
            name: name.unwrap_or_default(),
            kind: kind.unwrap_or_default(),
            one_way: one_way.unwrap_or(false),
            nav: nav.map(|n| n.to_string()),
            tier,
            audience,
            writer: writer.clone(),
            reason,
            source,
            withdraw: withdraw.unwrap_or(false),
        };
        let (link, ev) = sse_record::links::set_link(
            &mut u.record,
            &d,
            UniverseTime::seconds(at_s),
            &Publisher::new(&writer, "set_link", "1"),
        )
        .map_err(record_err)?;
        let rec = sse_record::links::history(u.record.events(), UniverseTime::seconds(i64::MAX))
            .into_iter()
            .find(|l| l.event == ev.hex());
        Ok(Response::LinkSet {
            link: link.to_string(),
            event_id: ev.hex(),
            record: rec
                .as_ref()
                .map(voyage::link_json)
                .unwrap_or(serde_json::Value::Null),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn links_in(
        &mut self,
        args::LinksIn {
            bounds,
            at_s,
            audience,
            history,
        }: args::LinksIn,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let bounds = match bounds {
            Some(b) => in_universe(&u.root, &b)?,
            None => u.root.clone(),
        };
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let audience = audience.unwrap_or_else(|| "gm".into());
        let all = if history.unwrap_or(false) {
            sse_record::links::history(u.record.events(), at)
                .into_iter()
                .filter(|l| l.visible_to(&audience))
                .collect()
        } else {
            sse_record::links::links_at(u.record.events(), at, &audience)
        };
        let secret = self.kept_from(&audience, at_s, all.iter().flat_map(|l| [&l.a, &l.b]))?;
        Ok(Response::LinksListed {
            links: all
                .iter()
                .filter(|l| bounds.contains(&l.a) || bounds.contains(&l.b))
                .filter(|l| !secret.contains(&l.a) && !secret.contains(&l.b))
                .map(voyage::link_json)
                .collect(),
        })
    }

    pub(crate) fn keep_design(
        &mut self,
        args::KeepDesign {
            design,
            id,
            withdraw,
            writer,
            reason,
            source,
            at_s,
        }: args::KeepDesign,
    ) -> Result<Response, Response> {
        let bad = |m: String| err("bad_design", m);
        let withdraw = withdraw.unwrap_or(false);
        let (id, name, text) = if withdraw {
            let id = id.ok_or_else(|| bad("withdraw names the design by id".into()))?;
            (id, String::new(), String::new())
        } else {
            let v = design.ok_or_else(|| bad("give the design".into()))?;
            let mut d = sse_nav::design::Design::read(&v).map_err(bad)?;
            if id.as_ref().is_some_and(|i| *i != d.id) {
                return Err(bad(format!(
                    "id {:?} is not the design's own {:?}",
                    id.unwrap_or_default(),
                    d.id
                )));
            }
            // Refused unless it sums: a pack ship that is not there, or a
            // build or record that does not read, is said now, not in flight.
            let (ship, build) = crate::nav::made(&d)?;
            crate::ship_sums::answer(
                &sse_physics::read::<sse_nav::build::ShipParts>(),
                &self.observe.reference,
                crate::ship_sums::Ask {
                    ship: ship.as_ref(),
                    build: build.as_ref(),
                    year: d.year.map(|y| y as f64),
                    shell_m2: None,
                    waste_per_jet: None,
                    legs: None,
                    refuel: false,
                    reserve: None,
                    engine_n: None,
                    aboard: None,
                },
            )?;
            // YD19: its states name real mounts and poses.
            crate::ship_states::check(&d, &sse_physics::read::<sse_nav::build::ShipParts>())
                .map_err(bad)?;
            // YD0: a kept build records the packs its parts came from, pinned
            // by the fingerprint the stack was loaded with.
            if d.parts_from.is_empty() {
                if let Some(r) = build
                    .as_ref()
                    .and_then(|b| serde_json::from_value::<sse_nav::build::Recipe>(b.clone()).ok())
                {
                    let ids = sse_physics::read::<sse_nav::build::ShipParts>().packs_of(&r);
                    let loaded = self
                        .stack
                        .as_ref()
                        .map(|(st, _)| st.packs.clone())
                        .unwrap_or_default();
                    d.parts_from = ids
                        .iter()
                        .filter_map(|id| loaded.iter().find(|(i, _, _)| i == id))
                        .map(|(id, version, hash)| sse_nav::design::PackPin {
                            id: id.clone(),
                            version: version.clone(),
                            fingerprint: format!("{id}@{version}#{}", hash.hex()),
                        })
                        .collect();
                }
            }
            let text = serde_json::to_string(&d).expect("plain");
            (d.id, d.name, text)
        };
        let u = self.universe()?;
        let writer = writer.unwrap_or_else(|| "gm".into());
        let draft = sse_record::designs::DesignDraft {
            root: u.root.clone(),
            id,
            name,
            design: text,
            writer: writer.clone(),
            reason,
            source,
            withdraw,
        };
        let (address, ev) = sse_record::designs::keep_design(
            &mut u.chronicle,
            &draft,
            UniverseTime::seconds(at_s),
            &Publisher::new(&writer, "keep_design", "1"),
        )
        .map_err(record_err)?;
        Ok(Response::DesignKept {
            address: address.to_string(),
            event_id: ev.hex(),
            state_hash: latest_hash(&u.chronicle),
        })
    }

    pub(crate) fn designs(
        &mut self,
        args::Designs { at_s, history }: args::Designs,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let all = if history.unwrap_or(false) {
            sse_record::designs::history(u.chronicle.events(), at)
        } else {
            sse_record::designs::designs_at(u.chronicle.events(), at)
        };
        Ok(Response::DesignsListed {
            designs: all
                .into_iter()
                .map(|r| {
                    let mut v = serde_json::to_value(&r).expect("plain");
                    v["design"] =
                        sse_core::json::value(&r.design).unwrap_or(serde_json::Value::Null);
                    v
                })
                .collect(),
        })
    }

    pub(crate) fn set_light(
        &mut self,
        args::SetLight {
            parent,
            id,
            kind,
            name,
            flux_lm,
            beam_deg,
            colour_k,
            spread_m,
            at,
            aim,
            on,
            audience,
            writer,
            reason,
            source,
            withdraw,
            at_s,
        }: args::SetLight,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let parent = in_universe(&u.root, &parent)?;
        let bad = |m: String| err("bad_light", m);
        let at: sse_record::lights::LightAt = serde_json::from_value(at).map_err(|e| {
                bad(format!(
                    "at: {{lat_deg, lon_deg, up_m}} on the ground or {{x_m, y_m, z_m}} in the parent's frame ({e})"
                ))
            })?;
        let aim: Option<sse_record::lights::LightAim> = match aim {
            None => None,
            Some(v) => Some(
                serde_json::from_value(v)
                    .map_err(|e| bad(format!("aim: {{az_deg, el_deg}} ({e})")))?,
            ),
        };
        let audience: sse_record::Audience = match audience {
            None => sse_record::Audience::gm(),
            Some(v) => serde_json::from_value(v)
                .map_err(|e| bad(format!("audience: \"everyone\", \"gm\" or a list ({e})")))?,
        };
        let writer = writer.unwrap_or_else(|| "gm".into());
        let d = sse_record::lights::LightDraft {
            parent,
            id,
            kind: kind.unwrap_or_default(),
            name: name.unwrap_or_default(),
            flux_lm,
            beam_deg: beam_deg.unwrap_or(180.0),
            colour_k,
            spread_m: spread_m.unwrap_or(0.0),
            at,
            aim,
            on: on.unwrap_or(true),
            audience,
            writer: writer.clone(),
            reason,
            source,
            withdraw: withdraw.unwrap_or(false),
        };
        let (light, ev) = sse_record::lights::set_light(
            &mut u.record,
            &d,
            UniverseTime::seconds(at_s),
            &Publisher::new(&writer, "set_light", "1"),
        )
        .map_err(record_err)?;
        let rec = sse_record::lights::history(u.record.events(), UniverseTime::seconds(i64::MAX))
            .into_iter()
            .find(|l| l.event == ev.hex());
        Ok(Response::LightSet {
            light: light.to_string(),
            event_id: ev.hex(),
            record: rec
                .and_then(|r| serde_json::to_value(r).ok())
                .unwrap_or(serde_json::Value::Null),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn lights_in(
        &mut self,
        args::LightsIn {
            bounds,
            at_s,
            audience,
            history,
        }: args::LightsIn,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let bounds = match bounds {
            Some(b) => in_universe(&u.root, &b)?,
            None => u.root.clone(),
        };
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let audience = audience.unwrap_or_else(|| "gm".into());
        let all: Vec<_> = if history.unwrap_or(false) {
            sse_record::lights::history(u.record.events(), at)
                .into_iter()
                .filter(|l| bounds.contains(&l.parent) && l.visible_to(&audience))
                .collect()
        } else {
            sse_record::lights::lights_at(u.record.events(), at, &bounds, &audience)
        };
        let secret = self.kept_from(&audience, at_s, all.iter().map(|l| &l.parent))?;
        Ok(Response::LightsListed {
            lights: all
                .iter()
                .filter(|l| !secret.contains(&l.parent))
                .filter_map(|l| serde_json::to_value(l).ok())
                .collect(),
        })
    }

    pub(crate) fn set_groundwork(
        &mut self,
        args::SetGroundwork {
            world,
            id,
            shape,
            name,
            made_by,
            kind,
            made_for,
            natural,
            writer,
            reason,
            source,
            withdraw,
            at_s,
        }: args::SetGroundwork,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let world = in_universe(&u.root, &world)?;
        let withdraw = withdraw.unwrap_or(false);
        let made_for = match made_for.0 {
            None => MadeFor::Kept,
            Some(None) => MadeFor::Nothing,
            Some(Some(x)) => MadeFor::Thing(in_universe(&u.root, &x)?),
        };
        let shape = match shape {
            Some(v) => serde_json::from_value(v)
                .map_err(|e| err("bad_groundwork", format!("shape: {e}")))?,
            None if withdraw => sse_record::groundworks::GroundShape {
                line: vec![],
                half_width_m: 0.0,
                side_m: 0.0,
                change: sse_record::groundworks::Change::ByM(0.0),
                only: None,
                freeboard_m: None,
                spots: false,
                sweeps: None,
                under: None,
                ruts_m: None,
            },
            None => return Err(err("bad_groundwork", "give a shape, or withdraw")),
        };
        let writer = writer.unwrap_or_else(|| "gm".into());
        let d = sse_record::groundworks::GroundworkDraft {
            world,
            id,
            shape,
            name: name.unwrap_or_default(),
            made_by: made_by.unwrap_or_default(),
            kind: kind.unwrap_or_default(),
            made_for,
            natural,
            writer: writer.clone(),
            reason,
            source,
            withdraw,
        };
        let (a, ev) = sse_record::groundworks::set_groundwork(
            &mut u.record,
            &d,
            UniverseTime::seconds(at_s),
            &Publisher::new(&writer, "set_groundwork", "1"),
        )
        .map_err(record_err)?;
        Ok(Response::GroundworkSet {
            groundwork: a.to_string(),
            event_id: ev.hex(),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn groundworks_on(
        &mut self,
        args::GroundworksOn {
            world,
            at_s,
            audience,
        }: args::GroundworksOn,
    ) -> Result<Response, Response> {
        let world = in_universe(&self.universe()?.root, &world)?;
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let audience = audience.unwrap_or_else(|| "gm".into());
        let hidden = self.works_kept_from(&audience, &world, at_s)?;
        let u = self.universe()?;
        let all = groundworks_at(u.record.events(), at, &world, &audience, &hidden);
        Ok(Response::GroundworksListed {
            groundworks: all
                .iter()
                .filter_map(|g| serde_json::to_value(g).ok())
                .collect(),
        })
    }

    pub(crate) fn set_tech(
        &mut self,
        args::SetTech {
            holder,
            level,
            gain,
            lose,
            writer,
            reason,
            at_s,
        }: args::SetTech,
    ) -> Result<Response, Response> {
        let known = |ids: &[String]| -> Result<(), Response> {
            match ids
                .iter()
                .find(|i| !self.observe.tech.advances.contains_key(*i))
            {
                Some(i) => Err(err(
                    "bad_tech",
                    format!("no advance {i:?} on the stack (provides.other.tech.advances)"),
                )),
                None => Ok(()),
            }
        };
        let gain = gain.unwrap_or_default();
        let lose = lose.unwrap_or_default();
        known(&gain)?;
        known(&lose)?;
        if let (Some(l), Some(lad)) = (level, self.observe.tech.ladder.as_ref()) {
            if !lad.levels.iter().any(|x| x.n == l) {
                return Err(err(
                    "bad_tech",
                    format!("level {l} is not on the {} ladder", lad.id),
                ));
            }
        }
        let u = self.universe()?;
        let holder = tech_holder(u, &holder)?;
        let writer = writer.unwrap_or_else(|| "gm".into());
        let d = sse_record::tech::TechDraft {
            holder,
            level,
            gain,
            lose,
            writer: writer.clone(),
            reason,
        };
        let id = sse_record::tech::set_tech(
            &mut u.record,
            &d,
            UniverseTime::seconds(at_s),
            &Publisher::new(&writer, "tech", "1"),
        )
        .map_err(record_err)?;
        Ok(Response::TechSet {
            change_id: id.hex(),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn tech_of(
        &mut self,
        args::TechOf { holder, at_s }: args::TechOf,
    ) -> Result<Response, Response> {
        let t = self.observe.tech.clone();
        let u = self.universe()?;
        let h = tech_holder(u, &holder)?;
        let of = sse_record::tech::tech_of(
            u.record.events(),
            &h,
            UniverseTime::seconds(at_s.unwrap_or(i64::MAX)),
        );
        let mut j = serde_json::to_value(&of).expect("plain");
        j["holds"] = serde_json::json!(t
            .advances
            .values()
            .filter(|a| t.holds(&of, a))
            .map(|a| a.id.clone())
            .collect::<Vec<_>>());
        Ok(Response::TechRead {
            holder: h.to_string(),
            tech: j,
        })
    }

    pub(crate) fn tech_reading(
        &mut self,
        args::TechReading {
            holder,
            parts,
            at_s,
        }: args::TechReading,
    ) -> Result<Response, Response> {
        let t = self.observe.tech.clone();
        let parts: Vec<tech::PartNeed> = parts
            .into_iter()
            .map(serde_json::from_value)
            .collect::<Result<_, _>>()
            .map_err(|e| {
                err(
                    "bad_tech",
                    format!("parts are {{part, needs: {{figure: value}}}} ({e})"),
                )
            })?;
        let u = self.universe()?;
        let h = tech_holder(u, &holder)?;
        let of = sse_record::tech::tech_of(
            u.record.events(),
            &h,
            UniverseTime::seconds(at_s.unwrap_or(i64::MAX)),
        );
        let reading = tech::reading(&t, &of, &parts).map_err(|e| err("bad_tech", e))?;
        Ok(Response::TechAvailability {
            holder: h.to_string(),
            reading,
        })
    }

    pub(crate) fn rules_step(
        &mut self,
        args::RulesStep { at_s }: args::RulesStep,
    ) -> Result<Response, Response> {
        let (rules, reg) = (self.observe.triggers.clone(), self.observe.record.clone());
        let tpl = self.observe.templates.clone();
        let campaign = self.observe.setup.as_ref().map(|s| s.campaign.clone());
        let u = self.universe()?;
        let root = u.root.clone();
        let report = rules
            .step(
                &mut sse_trigger::Gate {
                    universe: &mut u.chronicle,
                    record: &mut u.record,
                    registry: &reg,
                    campaign: campaign.as_ref(),
                    root: &root,
                    templates: &tpl,
                },
                at_s,
            )
            .map_err(|e| err("rules", e))?;
        Ok(Response::RulesStepped {
            report: serde_json::to_value(&report).expect("plain"),
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn rules_pending(&mut self) -> Result<Response, Response> {
        let u = self.universe()?;
        Ok(Response::RulesPending {
            proposals: sse_trigger::Rules::pending(&u.record)
                .iter()
                .map(|p| serde_json::to_value(p).expect("plain"))
                .collect(),
        })
    }

    pub(crate) fn rules_decide(
        &mut self,
        args::RulesDecide {
            proposal,
            approve,
            at_s,
        }: args::RulesDecide,
    ) -> Result<Response, Response> {
        let (rules, reg) = (self.observe.triggers.clone(), self.observe.record.clone());
        let tpl = self.observe.templates.clone();
        let campaign = self.observe.setup.as_ref().map(|s| s.campaign.clone());
        let u = self.universe()?;
        let root = u.root.clone();
        let written = rules
            .decide(
                &mut sse_trigger::Gate {
                    universe: &mut u.chronicle,
                    record: &mut u.record,
                    registry: &reg,
                    campaign: campaign.as_ref(),
                    root: &root,
                    templates: &tpl,
                },
                &proposal,
                approve,
                at_s,
            )
            .map_err(|e| err("rules", e))?;
        Ok(Response::RulesDecided {
            written: written
                .iter()
                .map(|w| serde_json::to_value(w).expect("plain"))
                .collect(),
            state_hash: latest_hash(&u.chronicle),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn rules_policy(
        &mut self,
        args::RulesPolicy {
            rule,
            approval,
            at_s,
        }: args::RulesPolicy,
    ) -> Result<Response, Response> {
        let approval: sse_trigger::Approval =
            serde_json::from_value(approval).map_err(|e| err("rules", format!("approval: {e}")))?;
        let (rules, reg) = (self.observe.triggers.clone(), self.observe.record.clone());
        let tpl = self.observe.templates.clone();
        let u = self.universe()?;
        let root = u.root.clone();
        let id = rules
            .set_policy(
                &mut sse_trigger::Gate {
                    universe: &mut u.chronicle,
                    record: &mut u.record,
                    registry: &reg,
                    campaign: None,
                    root: &root,
                    templates: &tpl,
                },
                &rule,
                &approval,
                at_s,
            )
            .map_err(|e| err("rules", e))?;
        Ok(Response::RulesPolicySet {
            event_id: id.hex(),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn rules(&mut self) -> Result<Response, Response> {
        let rules = self.observe.triggers.clone();
        let u = self.universe()?;
        Ok(Response::RulesListed {
            rules: rules.listing(&u.record),
            trail: sse_trigger::trail(&u.record),
        })
    }

    pub(crate) fn intents(&mut self) -> Result<Response, Response> {
        let reg = self.observe.intents.clone();
        let kinds = serde_json::to_value(&reg.kinds).expect("plain");
        let (seats, pending) = match self.universe.as_ref() {
            Some(u) => (
                serde_json::to_value(sse_trigger::intents::seats(&reg, &u.record)).expect("plain"),
                serde_json::to_value(sse_trigger::intents::pending(&u.record)).expect("plain"),
            ),
            None => (serde_json::json!([]), serde_json::json!([])),
        };
        Ok(Response::IntentsListed {
            kinds: arr(kinds),
            seats: arr(seats),
            pending: arr(pending),
        })
    }

    pub(crate) fn set_seats(
        &mut self,
        args::SetSeats { seats, at_s }: args::SetSeats,
    ) -> Result<Response, Response> {
        let reg = self.observe.intents.clone();
        let seats: Vec<sse_trigger::intents::Seat> =
            serde_json::from_value(serde_json::Value::Array(seats))
                .map_err(|e| err("bad_seats", e.to_string()))?;
        let u = self.universe()?;
        let id = sse_trigger::intents::set_seats(&reg, &mut u.record, &u.root, &seats, at_s)
            .map_err(|e| err("bad_seats", e))?;
        Ok(Response::SeatsSet {
            event_id: id.hex(),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn send_intent(
        &mut self,
        args::SendIntent {
            seat,
            intent,
            at_s,
            check_only,
            for_seat,
        }: args::SendIntent,
    ) -> Result<Response, Response> {
        use sse_trigger::intents as si;
        let reg = self.observe.intents.clone();
        let own = self.own_seat(&reg);
        let u = self.universe()?;
        // Who is asking, by the one rule: the seat the GM's machine names (it bound that screen to it), else this
        // kernel's own caller (opened with its rules), else the seat plan's, else the GM's.
        let named = match for_seat {
            Some(v) => {
                let s: si::Seat = serde_json::from_value(v)
                    .map_err(|e| err("bad_request", format!("for_seat: {e}")))?;
                if s.id != seat {
                    return Err(err(
                        "bad_request",
                        format!("for_seat is seat {}, not {seat}", s.id),
                    ));
                }
                Some(s)
            }
            None => None,
        };
        let s = named
            .or_else(|| (own.id == seat).then(|| own.clone()))
            .or_else(|| {
                si::seats(&reg, &u.record)
                    .into_iter()
                    .find(|x| x.id == seat)
            })
            .or_else(|| (seat == "gm").then(|| si::Seat::gm(&reg)))
            .ok_or_else(|| err("unknown_seat", format!("no seat {seat}")))?;
        let valid = si::validity(&reg, &intent, &u.chronicle, &u.record, &u.root, at_s);
        let decision = si::decide(&reg, &s, &intent, valid);
        if check_only.unwrap_or(false) {
            return Ok(Response::IntentSent {
                decision: serde_json::to_value(&decision).expect("plain"),
                applied_by: None,
                proposal: None,
                applied: None,
            });
        }
        Ok(match decision {
            si::Decision::Refuse { .. } => Response::IntentSent {
                decision: serde_json::to_value(&decision).expect("plain"),
                applied_by: None,
                proposal: None,
                applied: None,
            },
            si::Decision::AskGm => {
                let root = u.root.clone();
                let id = si::propose(&reg, &mut u.record, &root, &s, &intent, at_s)
                    .map_err(|e| err("chronicle", e))?;
                Response::IntentSent {
                    decision: serde_json::to_value(&decision).expect("plain"),
                    applied_by: None,
                    proposal: Some(id.hex()),
                    applied: None,
                }
            }
            si::Decision::Apply => {
                // A program's command is logged as the program's (`program:<seat>`, agreed with the ship roles design
                // 4.12): replay applies it as recorded and never ticks the program again.
                let who = match &s.program {
                    Some(_) => format!("program:{}", s.id),
                    None => s.id.clone(),
                };
                let (by, applied) = self.apply_intent(&who, &intent, at_s, vec![])?;
                Response::IntentSent {
                    decision: serde_json::to_value(&decision).expect("plain"),
                    applied_by: Some(by),
                    proposal: None,
                    applied,
                }
            }
        })
    }

    pub(crate) fn intent_decide(
        &mut self,
        args::IntentDecide {
            proposal,
            approve,
            at_s,
        }: args::IntentDecide,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let at = at_s.unwrap_or(i64::MIN);
        let (p, id) = sse_trigger::intents::answer(&mut u.record, &proposal, approve, at)
            .map_err(|e| err("unknown_proposal", e))?;
        let at = at_s.unwrap_or(p.at_s);
        let (applied_by, applied) = if approve {
            let (by, a) = self.apply_intent(&p.seat, &p.intent, at, vec![id])?;
            (Some(by), a)
        } else {
            (None, None)
        };
        Ok(Response::IntentDecided {
            event_id: id.hex(),
            seat: p.seat,
            intent: p.intent,
            applied_by,
            applied,
        })
    }

    pub(crate) fn programs(
        &mut self,
        args::Programs { at_s }: args::Programs,
    ) -> Result<Response, Response> {
        let ps = self.observe.programs.clone();
        let u = self.universe()?;
        let running = sse_trigger::programs::running(&u.record, at_s.unwrap_or(i64::MAX));
        Ok(Response::ProgramsListed {
            programs: ps
                .programs
                .iter()
                .map(|p| serde_json::to_value(p).expect("plain"))
                .collect(),
            limit: ps.limit as u32,
            running: running
                .values()
                .map(|r| serde_json::to_value(r).expect("plain"))
                .collect(),
        })
    }

    pub(crate) fn attach_program(
        &mut self,
        args::AttachProgram {
            address,
            program,
            seat,
            at_s,
        }: args::AttachProgram,
    ) -> Result<Response, Response> {
        use sse_trigger::programs as sp;
        let ps = self.observe.programs.clone();
        let reg = self.observe.intents.clone();
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let p = ps.get(&program).ok_or_else(|| {
            err(
                "unknown_program",
                format!("no pack in the stack provides program {program}"),
            )
        })?;
        may_run(u, &a, &p.doc, at_s).map_err(|e| err("program_refused", e))?;
        if seat.is_none() && !p.doc.only_flies() {
            return Err(err(
                "unknown_seat",
                format!("{program} senses or asks for things: name the seat it does so from"),
            ));
        }
        if let Some(seat) = &seat {
            let s = sse_trigger::intents::seats(&reg, &u.record)
                .into_iter()
                .find(|x| x.id == *seat)
                .ok_or_else(|| err("unknown_seat", format!("no seat {seat}")))?;
            if s.program.as_deref() != Some(program.as_str()) {
                return Err(err(
                    "program_refused",
                    format!("seat {seat} is not a program seat for {program}"),
                ));
            }
        }
        let seat = seat.unwrap_or_default();
        let running = sp::running(&u.record, at_s);
        if running.contains_key(&a.to_string()) {
            return Err(err(
                "program_refused",
                format!("{a} already runs a program"),
            ));
        }
        if running.len() >= ps.limit {
            return Err(err(
                "program_limit",
                format!("the campaign allows {} running programs", ps.limit),
            ));
        }
        let id = sp::write(
            &mut u.record,
            sp::kinds::ATTACHED,
            &a,
            at_s,
            &[
                ("program", &program),
                ("seat", &seat),
                ("state", &p.doc.start),
            ],
            &program,
        )
        .map_err(|e| err("chronicle", e))?;
        // A program that flies runs on the campaign clock: due at once (RO2).
        if p.doc.flies() {
            sp::write_wake(&mut u.record, &a, at_s, Some(at_s), &program)
                .map_err(|e| err("chronicle", e))?;
        }
        Ok(Response::ProgramAttached {
            event_id: id.hex(),
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn detach_program(
        &mut self,
        args::DetachProgram { address, at_s }: args::DetachProgram,
    ) -> Result<Response, Response> {
        use sse_trigger::programs as sp;
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        let r = sp::running(&u.record, at_s)
            .remove(&a.to_string())
            .ok_or_else(|| err("program_refused", format!("{a} runs no program")))?;
        let id = sp::write(
            &mut u.record,
            sp::kinds::DETACHED,
            &a,
            at_s,
            &[("program", &r.program)],
            &r.program,
        )
        .map_err(|e| err("chronicle", e))?;
        Ok(Response::ProgramDetached {
            event_id: id.hex(),
            record_hash: record_hash(u),
        })
    }

    /// One tick of every running program (J6), in address order.
    pub(crate) fn programs_step(
        &mut self,
        args::ProgramsStep { at_s }: args::ProgramsStep,
    ) -> Result<Response, Response> {
        use sse_trigger::programs as sp;
        let running = sp::running(&self.universe()?.record, at_s);
        let mut report = Vec::new();
        for r in running.values() {
            report.push(self.tick_program(r, at_s)?);
        }
        let rules = match self.dispatch(Request::RulesStep { at_s })? {
            Response::RulesStepped { report, .. } => report,
            other => return Err(other),
        };
        let u = self.universe()?;
        Ok(Response::ProgramsStepped {
            programs: report,
            rules,
            record_hash: record_hash(u),
        })
    }

    /// One tick of one running program at `at_s`: follow transitions, sense
    /// through the seat's audience if it ever picks, then act (an intent
    /// through the seat, or `fly` on its standing orders). The report line.
    pub(crate) fn tick_program(
        &mut self,
        r: &sse_trigger::programs::Running,
        at_s: i64,
    ) -> Result<serde_json::Value, Response> {
        use sse_trigger::programs as sp;
        let ps = self.observe.programs.clone();
        let reg = self.observe.intents.clone();
        let seats = sse_trigger::intents::seats(&reg, &self.universe()?.record);
        let a: Address = r.address.parse().expect("record addresses parse");
        let mut line =
            serde_json::json!({"address": r.address, "program": r.program, "from": r.state});
        let Some(p) = ps.get(&r.program) else {
            line["skipped"] = "the program is no longer in the stack".into();
            return Ok(line);
        };
        let d = &p.doc;
        {
            let u = self.universe()?;
            if let Err(e) = may_run(u, &a, d, at_s) {
                line["skipped"] = e.into();
                return Ok(line);
            }
        }
        let seat = seats.iter().find(|s| s.id == r.seat).cloned();
        if seat.is_none() && !(r.seat.is_empty() && d.only_flies()) {
            line["skipped"] = format!("no seat {}", r.seat).into();
            return Ok(line);
        }
        let (audience, seat) = seat.map(|s| (s.audience, s.id)).unwrap_or_default();
        // Sense: what the seat's audience has been shown, never the GM's
        // truth; a program that never picks senses nothing (RO2).
        let subjects = if d.senses() {
            let root = self.universe()?.root.to_string();
            let scene = match self.scene_op(audience, root, None, at_s, None)? {
                Response::Scene { scene, .. } => scene,
                other => return Err(other),
            };
            let scene: sse_observe::scene::Scene =
                serde_json::from_value(scene).expect("scenes round-trip");
            scene.subjects
        } else {
            vec![]
        };
        let sensed: Vec<(Address, sse_sift::Subject)> = subjects
            .iter()
            .filter(|x| x.address != a)
            .map(|x| {
                let mut f = BTreeMap::new();
                for fact in &x.facts {
                    if let (Some(v), None) = (&fact.value, &fact.placeholder) {
                        f.insert(fact.field.clone(), v.clone());
                    }
                }
                let subj = sse_sift::Subject {
                    address: Some(x.address.clone()),
                    facts: f,
                    tags: x.tags.iter().cloned().collect(),
                    now_s: at_s,
                    ..Default::default()
                };
                (x.address.clone(), subj)
            })
            .collect();
        line["sensed"] = sensed.len().into();
        // Think: follow transitions (the program knows itself), at most max_steps.
        let mut state = r.state.clone();
        let mut moves = 0u32;
        let picked = loop {
            let st = d.state(&state).expect("checked at load");
            let picked = st
                .pick
                .as_ref()
                .and_then(|pk| sp::pick(pk, d, &sensed))
                .cloned();
            // No way out of this state, or no steps left: nothing to weigh.
            if moves >= d.budget.max_steps || st.transitions.is_empty() {
                break picked;
            }
            let me = {
                let u = self.universe()?;
                sse_trigger::subjects(
                    &u.chronicle,
                    &u.record,
                    &u.root,
                    UniverseTime::seconds(at_s),
                )
                .remove(&a)
                .unwrap_or_default()
            };
            let mut me = sp::with_params(me, d);
            me.now_s = at_s;
            me.facts
                .insert("pick.found".into(), Value::Bool(picked.is_some()));
            match st
                .transitions
                .iter()
                .find(|t| t.when.eval(&me, false).holds)
            {
                Some(t) => {
                    let to = t.to.clone();
                    let u = self.universe()?;
                    sp::write(
                        &mut u.record,
                        sp::kinds::STATE,
                        &a,
                        at_s,
                        &[("program", &r.program), ("state", &to), ("from", &state)],
                        &r.program,
                    )
                    .map_err(|e| err("chronicle", e))?;
                    state = to;
                    moves += 1;
                }
                None => break picked,
            }
        };
        line["to"] = state.clone().into();
        line["moves"] = moves.into();
        if let Some(pk) = &picked {
            line["picked"] = pk.to_string().into();
        }
        // Act: the state's intent, through the seat like any player's.
        let st = d.state(&state).expect("checked at load");
        if let Some(act) = st.act.as_ref().filter(|a| a.kind == sp::FLY_ACT) {
            // Fly the standing orders (RO2): the kernel's own act, and the
            // program sleeps until the last stop it planned has been held.
            let fixture = act
                .payload
                .get("fixture")
                .and_then(|f| f.as_str())
                .map(str::to_string);
            let wake = match self.fly_orders(&a, at_s, &r.program, fixture) {
                Ok(f) => {
                    line["flew"] = f.line;
                    self.keep_stuck(&a, at_s, &r.program, None)?;
                    f.wake_s
                }
                Err(Response::Error { code, message, .. }) => {
                    line["refused"] = serde_json::json!({"code": code, "message": message});
                    self.keep_stuck(&a, at_s, &r.program, Some(&message))?;
                    None
                }
                Err(other) => return Err(other),
            };
            line["wake_s"] = wake.into();
            let u = self.universe()?;
            sp::write_wake(&mut u.record, &a, at_s, wake, &r.program)
                .map_err(|e| err("chronicle", e))?;
        } else if let Some(act) = &st.act {
            if st.pick.is_some() && picked.is_none() {
                line["waiting"] = "nothing sensed fits the pick".into();
            } else {
                let intent = sp::intent(act, d, &a, picked.as_ref());
                line["intent"] = intent.clone();
                let sent = self.dispatch(Request::SendIntent {
                    seat: seat.clone(),
                    intent,
                    at_s,
                    check_only: None,
                    for_seat: None,
                })?;
                if let Response::IntentSent {
                    decision,
                    applied_by,
                    proposal,
                    ..
                } = sent
                {
                    line["decision"] = decision;
                    if let Some(b) = applied_by {
                        line["applied_by"] = b.into();
                    }
                    if let Some(p) = proposal {
                        line["proposal"] = p.into();
                    }
                }
            }
        }
        Ok(line)
    }
}
