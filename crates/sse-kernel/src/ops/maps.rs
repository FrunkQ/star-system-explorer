//! Maps from the cosmic web down to star cells: galaxies, sectors, home, slots, place chains, events and the sky.

use crate::protocol::args;
use crate::*;

/// The halo cell a galaxy's address names, if it was drawn in one, and the
/// halo; neither for `home`.
#[allow(clippy::type_complexity)]
fn galaxy_at(address: &str) -> Result<(Option<[i64; 3]>, Option<String>), Response> {
    if address == "home" {
        return Ok((None, None));
    }
    let Some((front, name)) = address.rsplit_once("/halo:") else {
        return Err(err(
            "bad_address",
            format!("{address} is not a galaxy's address: give home or a halo address"),
        ));
    };
    let cell = front.rsplit_once("/cell:").and_then(|(_, c)| {
        let v: Vec<i64> = c.split('.').filter_map(|x| x.parse().ok()).collect();
        (v.len() == 3).then(|| [v[0], v[1], v[2]])
    });
    let halo = if cell.is_some() { address } else { name };
    Ok((cell, Some(halo.to_string())))
}

impl pool::Sky {
    /// The sky's ops, on whichever kernel reads them.
    pub(crate) fn read(&self) -> Result<serde_json::Value, Response> {
        let of = self.of.clone();
        cosmos::with_world(
            &self.seed,
            &self.root,
            &self.home,
            None,
            |st, world, now| {
                let now = clock::galaxy_myr(now, self.at_s);
                let sky = cosmos::sky_params()?;
                match of {
                    pool::Of::Stars(a) => sky::sky_from_here(st, world, &self.pins, &sky, a, now),
                    pool::Of::Glow(a) => glow::sky_glow(st, &sky, a, now),
                }
            },
        )
    }
}

impl Kernel {
    pub(crate) fn galaxy_chart(
        &mut self,
        args::GalaxyChart {
            cell,
            halo,
            mass_msun,
            at_gyr,
            place_kpc,
            place_phi,
            edits,
        }: args::GalaxyChart,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        // Edits in the request preview a change; without them the chart reads
        // the edits inked in the chronicle.
        let edits: Option<Vec<sse_cosmos::galaxy::Edit>> = edits
            .map(|es| {
                es.into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
            })
            .transpose()
            .map_err(|e| err("bad_edit", format!("history edit: {e}")))?;
        let home = u.home();
        let chart = cosmos::galaxy_chart(cosmos::GalaxyAsk {
            cell,
            home: &home,
            edits: edits.as_deref(),
            seed: &u.seed,
            root: &u.root,
            halo: halo.as_deref(),
            mass_msun,
            at_gyr,
            place_kpc,
            place_phi,
            light_detail: None,
            paths: None,
        })?;
        Ok(Response::GalaxyCharted { chart })
    }

    pub(crate) fn galaxy_aftermath(
        &mut self,
        args::GalaxyAftermath { address }: args::GalaxyAftermath,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let (cell, halo) = galaxy_at(&address)?;
        let home = u.home();
        let aftermath = cosmos::aftermath(&cosmos::GalaxyAt {
            seed: &u.seed,
            root: &u.root,
            cell,
            halo: halo.as_deref(),
            mass_msun: None,
            home: &home,
        })?;
        Ok(Response::GalaxyAftermathRead { aftermath })
    }

    pub(crate) fn galaxy_motion(
        &mut self,
        args::GalaxyMotion {
            address,
            over_msun,
            edits,
        }: args::GalaxyMotion,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let edits: Option<Vec<sse_cosmos::galaxy::Edit>> = edits
            .map(|es| {
                es.into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
            })
            .transpose()
            .map_err(|e| err("bad_edit", format!("history edit: {e}")))?;
        let (cell, halo) = galaxy_at(&address)?;
        let home = u.home();
        let at = cosmos::GalaxyAt {
            seed: &u.seed,
            root: &u.root,
            cell,
            halo: halo.as_deref(),
            mass_msun: None,
            home: &home,
        };
        let motion = cosmos::galaxy_motion(&at, edits.as_deref(), over_msun.unwrap_or(0.0))?;
        Ok(Response::GalaxyMotionRead { motion })
    }

    pub(crate) fn galaxy_tails(
        &mut self,
        args::GalaxyTails {
            address,
            over_msun,
            edits,
        }: args::GalaxyTails,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let edits: Option<Vec<sse_cosmos::galaxy::Edit>> = edits
            .map(|es| {
                es.into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
            })
            .transpose()
            .map_err(|e| err("bad_edit", format!("history edit: {e}")))?;
        let (cell, halo) = galaxy_at(&address)?;
        let home = u.home();
        let at = cosmos::GalaxyAt {
            seed: &u.seed,
            root: &u.root,
            cell,
            halo: halo.as_deref(),
            mass_msun: None,
            home: &home,
        };
        let tails = cosmos::galaxy_tails(&at, edits.as_deref(), over_msun.unwrap_or(0.0))?;
        Ok(Response::GalaxyTailsRead { tails })
    }

    pub(crate) fn galaxy_spin(
        &mut self,
        args::GalaxySpin { address, edits }: args::GalaxySpin,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let edits: Option<Vec<sse_cosmos::galaxy::Edit>> = edits
            .map(|es| {
                es.into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
            })
            .transpose()
            .map_err(|e| err("bad_edit", format!("history edit: {e}")))?;
        let (cell, halo) = galaxy_at(&address)?;
        let home = u.home();
        let at = cosmos::GalaxyAt {
            seed: &u.seed,
            root: &u.root,
            cell,
            halo: halo.as_deref(),
            mass_msun: None,
            home: &home,
        };
        let spin = cosmos::galaxy_spin(&at, edits.as_deref())?;
        Ok(Response::GalaxySpinRead { spin })
    }

    pub(crate) fn scene_node(
        &mut self,
        args::SceneNode {
            address,
            detail,
            at_s,
            edits,
            paths_from_s,
            paths_to_s,
        }: args::SceneNode,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let edits: Option<Vec<sse_cosmos::galaxy::Edit>> = edits
            .map(|es| {
                es.into_iter()
                    .map(serde_json::from_value)
                    .collect::<Result<_, _>>()
            })
            .transpose()
            .map_err(|e| err("bad_edit", format!("history edit: {e}")))?;
        let (cell, halo) = galaxy_at(&address)?;
        if detail.is_some_and(|d| d > 1) {
            return Err(err("bad_request", "detail is 0 or 1"));
        }
        let home = u.home();
        let node = cosmos::galaxy_scene_node(cosmos::SceneAsk {
            seed: &u.seed,
            root: &u.root,
            home: &home,
            cell,
            halo: halo.as_deref(),
            at_s,
            edits: edits.as_deref(),
            detail: detail.unwrap_or(0),
            paths: (paths_from_s.is_some() || paths_to_s.is_some())
                .then_some((paths_from_s, paths_to_s)),
        })?;
        Ok(Response::SceneNoded { node })
    }

    pub(crate) fn window_view(
        &mut self,
        args::WindowView {
            fixture,
            nav,
            at_s,
            from,
            at_au,
            offset_au,
            sensor,
            system,
        }: args::WindowView,
    ) -> Result<Response, Response> {
        let mut view = nav::window_view(
            fixture.as_deref(),
            nav.as_ref(),
            at_s,
            from.as_deref(),
            at_au,
            offset_au,
            sensor.as_deref(),
        )?;
        let f = match (fixture.as_deref(), system, self.universe.as_ref()) {
            (Some(_), _, _) => Some(frame::sol()),
            (None, Some(s), Some(u)) => {
                let a: Address = s.parse().map_err(|e| err("bad_address", format!("{e}")))?;
                Some(frame::of(&u.seed, &a)?)
            }
            _ => None,
        };
        view["frame"] = f.map(|f| f.json()).unwrap_or(serde_json::Value::Null);
        Ok(Response::WindowViewed { view })
    }

    pub(crate) fn web_slice(
        &mut self,
        args::WebSlice {
            cube,
            haloes,
            strands,
            galaxy_floor_msun,
            z,
            t_gyr,
            centre,
            extent_mpc,
            n,
        }: args::WebSlice,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let web = cosmos::web_slice(cosmos::SliceAsk {
            seed: &u.seed,
            root: &u.root,
            z,
            t_gyr,
            centre: centre.unwrap_or([0.0; 3]),
            extent_mpc,
            n,
            cube: cube.unwrap_or(false),
            haloes: haloes.unwrap_or(false),
            strands: strands.unwrap_or(false),
            galaxy_floor_msun,
        })?;
        Ok(Response::WebSliced { web })
    }

    pub(crate) fn codes(
        &mut self,
        args::Codes { scope, sheet, at_s }: args::Codes,
    ) -> Result<Response, Response> {
        let scope: Address = scope
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let sheet = pick_sheet(&self.codes, sheet.as_deref(), None)?;
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let readings = codes_at(&self.codes, sheet, u, &scope, at_s);
        Ok(Response::Codes {
            sheet: sheet.id.clone(),
            readings,
        })
    }

    pub(crate) fn import_sector(
        &mut self,
        args::ImportSector {
            text,
            format,
            sheet,
            apply,
            grow,
            metadata,
            route_audience,
            route_tier,
            at_s,
        }: args::ImportSector,
    ) -> Result<Response, Response> {
        use sse_sector_io::Format;
        if grow && !apply {
            return Err(err("bad_request", "grow needs apply"));
        }
        let route_audience: sse_record::Audience = match route_audience {
            None => sse_record::Audience::gm(),
            Some(v) => serde_json::from_value(v).map_err(|e| {
                err(
                    "bad_link",
                    format!("route_audience: \"everyone\", \"gm\" or a list ({e})"),
                )
            })?,
        };
        let file = match format.as_deref() {
            None => sse_sector_io::parse_any(&text),
            Some("t5_tab") => sse_sector_io::parse_as(Format::T5Tab, &text),
            Some("sec") => sse_sector_io::parse_as(Format::Sec, &text),
            Some("uwp_lines") => sse_sector_io::parse_as(Format::UwpLines, &text),
            Some(f) => {
                return Err(err(
                    "bad_format",
                    format!("format {f:?}: use t5_tab, sec or uwp_lines"),
                ))
            }
        };
        let file = match &metadata {
            Some(m) => file.with_metadata(sse_sector_io::parse_sector_xml(m)),
            None => file,
        };
        let sheet = pick_sheet(&self.codes, sheet.as_deref(), Some("reads"))?;
        let codes = &self.codes;
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let now = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let systems = now.facts.iter().filter(|(a, _)| a.last().kind() == "sys");
        let held = sse_codes::import::held(&file, systems);
        let imp = sse_codes::import::import(codes, sheet, &file, &u.root, &held)
            .map_err(|e| err("bad_import", e))?;
        let mut events = Vec::new();
        let mut imp = imp;
        if apply {
            let t = UniverseTime::seconds(at_s);
            for w in imp.worlds.iter_mut().filter(|w| w.plan.is_some()) {
                let sys: Address = w.system.parse().expect("import addresses parse");
                if grow {
                    let plan = w.plan.clone().expect("filtered");
                    let g = sse_codes::plan::grow(plan, sys.clone(), 6, 2)
                        .map_err(|e| err("formation_failed", e))?;
                    let req: FormationRequest = serde_json::from_value(serde_json::json!({
                        "seed": g.rerun.seed,
                        "system": sys.to_string(),
                        "star_pins": g.rerun.star_pins,
                        "pins": g.rerun.pins,
                    }))
                    .expect("a formation request");
                    let a = adopt::adopt(&u.chronicle, &u.root, None, Some(req), Some(at_s), None)?;
                    for e in a.events {
                        events.push(
                            u.chronicle
                                .append(e)
                                .map_err(|e| err("chronicle", format!("{e}")))?
                                .hex(),
                        );
                    }
                    if let Some((s, run)) = a.run {
                        u.runs.insert(s, run);
                    }
                    w.main_world = g.main_world.to_string();
                    w.guessed.extend(g.unmet.iter().cloned());
                }
                let main: Address = w.main_world.parse().expect("import addresses parse");
                for impossible in [false, true] {
                    let mut set: BTreeMap<Address, BTreeMap<String, Value>> = BTreeMap::new();
                    for (a, list) in [(&sys, &w.system_edits), (&main, &w.world_edits)] {
                        for e in list.iter().filter(|e| e.impossible == impossible) {
                            set.entry(a.clone())
                                .or_default()
                                .insert(e.field.clone(), e.value.clone());
                        }
                    }
                    if set.is_empty() {
                        continue;
                    }
                    let e = author::seal(EventBody {
                        evidence: author::evidence(impossible),
                        ..author_event(
                            kinds::AUTHORED_SET,
                            t,
                            u.chronicle.next_stamp(),
                            set,
                            Publisher::new("gm", "import", "1"),
                        )
                    })?;
                    let id = u
                        .chronicle
                        .append(e)
                        .map_err(|e| err("chronicle", format!("{e}")))?;
                    events.push(id.hex());
                }
            }
        }
        let state_hash = apply.then(|| {
            u.chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex()
        });
        let routes = import_routes(
            u,
            &file.routes,
            &imp.worlds,
            apply.then_some((&route_audience, route_tier.as_deref())),
            at_s,
        )?;
        let record_hash = (apply && !file.routes.is_empty()).then(|| record_hash(u));
        Ok(Response::SectorImport {
            summary: imp.summary.sentence(),
            import: serde_json::to_value(&imp).expect("imports are plain data"),
            events,
            state_hash,
            routes,
            record_hash,
        })
    }

    pub(crate) fn roll_profile(
        &mut self,
        args::RollProfile {
            program,
            body,
            reroll,
            apply,
            at_s,
        }: args::RollProfile,
    ) -> Result<Response, Response> {
        let prog = self
            .codes
            .rolls
            .iter()
            .find(|r| r.id == program)
            .ok_or_else(|| {
                err(
                    "unknown_program",
                    format!("no rolled profile {program:?} in the stack (provides.other.rolls)"),
                )
            })?
            .clone();
        let sheet = self
            .codes
            .sheet(&prog.sheet)
            .expect("checked at load")
            .clone();
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let body = in_universe(&u.root, &body)?;
        let reading = codes_at(&self.codes, &sheet, u, &body, at_s)
            .into_iter()
            .find(|r| r["address"] == body.to_string())
            .ok_or_else(|| {
                err(
                    "unknown_body",
                    format!("{body} has no facts yet: adopt or import it first"),
                )
            })?;
        let reading: sse_codes::Reading =
            serde_json::from_value(reading["reading"].clone()).expect("a reading round-trips");
        let authored: BTreeMap<String, String> = sheet
            .segments
            .iter()
            .filter_map(|g| g.authored.clone().map(|f| (g.id.clone(), f)))
            .collect();
        let decided = prog.decided_by.as_ref().and_then(|f| {
            let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
            state
                .facts
                .get(&body)
                .and_then(|m| m.get(f))
                .map(|v| match v {
                    Value::Text(t) => format!("{f} {t}"),
                    _ => f.clone(),
                })
        });
        let steps = sse_codes::roll::roll(
            &prog,
            &reading,
            &authored,
            decided.as_deref(),
            &u.seed,
            &body,
            reroll,
        )
        .map_err(|e| err("bad_roll", e))?;
        let mut events = Vec::new();
        if apply {
            let mut set: BTreeMap<String, Value> = BTreeMap::new();
            for s in steps
                .iter()
                .filter(|s| s.how == "rolled" || s.how == "zero")
            {
                let Some(f) = &s.writes else { continue };
                let v = match s.symbol.as_str() {
                    "yes" => Value::Bool(true),
                    "no" => Value::Bool(false),
                    sym => Value::Text(sym.to_string()),
                };
                set.insert(f.clone(), v);
                set.insert(
                    format!("roll.{}.{}", prog.id, s.id),
                    Value::Text(s.why.clone()),
                );
            }
            if !set.is_empty() {
                let t = UniverseTime::seconds(at_s);
                let e = author::seal(author_event(
                    kinds::AUTHORED_SET,
                    t,
                    u.chronicle.next_stamp(),
                    BTreeMap::from([(body.clone(), set)]),
                    Publisher::new("gm", "roll_profile", "1"),
                ))?;
                let id = u
                    .chronicle
                    .append(e)
                    .map_err(|e| err("chronicle", format!("{e}")))?;
                events.push(id.hex());
            }
        }
        let state_hash = apply.then(|| {
            u.chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex()
        });
        Ok(Response::ProfileRolled {
            program: prog.id.clone(),
            body: body.to_string(),
            steps: steps
                .iter()
                .map(|s| serde_json::to_value(s).expect("plain data"))
                .collect(),
            events,
            state_hash,
        })
    }

    pub(crate) fn export_sector(
        &mut self,
        args::ExportSector {
            scope,
            format,
            sheet,
            at_s,
        }: args::ExportSector,
    ) -> Result<Response, Response> {
        use sse_sector_io::Format;
        let fmt = match format.as_str() {
            "t5_tab" => Format::T5Tab,
            "sec" => Format::Sec,
            "uwp_lines" => Format::UwpLines,
            f => {
                return Err(err(
                    "bad_format",
                    format!("format {f:?}: use t5_tab, sec or uwp_lines"),
                ))
            }
        };
        let scope: Address = scope
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let sheet = pick_sheet(&self.codes, sheet.as_deref(), Some("writes"))?;
        let hints = sheet
            .import
            .clone()
            .expect("pick_sheet chose it for its hints");
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let (file, skipped) = export_at(&self.codes, sheet, &hints, u, &scope, at_s);
        Ok(Response::SectorExport {
            text: sse_sector_io::write(fmt, &file),
            written: file.worlds.len() as u32,
            skipped,
        })
    }

    pub(crate) fn sector_map(
        &mut self,
        args::SectorMap { scope, sheet, at_s }: args::SectorMap,
    ) -> Result<Response, Response> {
        let scope: Address = scope
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let sheet = pick_sheet(&self.codes, sheet.as_deref(), None)?;
        let u = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let (worlds, skipped) = sector_map_at(&self.codes, sheet, u, &scope, at_s);
        Ok(Response::SectorMapped {
            sheet: sheet.id.clone(),
            worlds,
            skipped,
        })
    }

    pub(crate) fn home_galaxy(
        &mut self,
        args::HomeGalaxy { route }: args::HomeGalaxy,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let home = cosmos::home_galaxy(&u.seed, &u.root, &u.home(), route.unwrap_or(false))?;
        Ok(Response::HomeGalaxy { home })
    }

    pub(crate) fn star_slot(
        &mut self,
        args::StarSlot { system }: args::StarSlot,
    ) -> Result<Response, Response> {
        Ok(Response::StarSlot {
            slot: self.slot_of(&system)?,
        })
    }

    pub(crate) fn set_star_slot(
        &mut self,
        args::SetStarSlot { system, star }: args::SetStarSlot,
    ) -> Result<Response, Response> {
        let a = in_universe(&self.universe()?.root, &system)?;
        let again = star.is_none();
        let (_, events) = self.place_systems(&[a], star.as_deref(), again, None)?;
        let slot = self.slot_of(&system)?;
        Ok(Response::StarSlotSet {
            slot,
            events,
            state_hash: self
                .universe()?
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
        })
    }

    pub(crate) fn place_chain(
        &mut self,
        args::PlaceChain {
            address,
            at_s,
            lat_deg,
            lon_deg,
        }: args::PlaceChain,
    ) -> Result<Response, Response> {
        Ok(Response::PlaceChain {
            chain: self.chain_at(&address, at_s, lat_deg, lon_deg)?,
        })
    }

    pub(crate) fn site_history(
        &mut self,
        args::SiteHistory {
            system,
            from_myr,
            to_myr,
        }: args::SiteHistory,
    ) -> Result<Response, Response> {
        Ok(Response::SiteHistory {
            history: self.history_of_site(&system, from_myr, to_myr)?,
        })
    }

    pub(crate) fn read_galaxy_events(
        &mut self,
        args::ReadGalaxyEvents {
            from_myr,
            to_myr,
            centre_pc,
            radius_pc,
            limit,
            kinds,
        }: args::ReadGalaxyEvents,
    ) -> Result<Response, Response> {
        Ok(Response::GalaxyEventsRead {
            events: self.galaxy_events(from_myr, to_myr, centre_pc, radius_pc, limit, kinds)?,
        })
    }

    pub(crate) fn halo_cell(
        &mut self,
        args::HaloCell {
            cell,
            min_mass_msun,
            limit,
        }: args::HaloCell,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let cell = cosmos::halo_cell(cosmos::CellAsk {
            seed: &u.seed,
            root: &u.root,
            cell: cell.unwrap_or([0, 0, 0]),
            min_mass: min_mass_msun.unwrap_or(1.0e10),
            limit: limit.unwrap_or(300) as usize,
        })?;
        Ok(Response::HaloCelled { cell })
    }

    pub(crate) fn read_cell_events(
        &mut self,
        args::ReadCellEvents {
            cell,
            from_myr,
            to_myr,
            min_mass_msun,
            galaxies,
            limit,
            kinds,
        }: args::ReadCellEvents,
    ) -> Result<Response, Response> {
        use sse_cosmos::events::Kind;
        const KINDS: [(&str, Kind); 4] = [
            ("core_collapse", Kind::CoreCollapse),
            ("type_ia", Kind::TypeIa),
            ("kilonova", Kind::NeutronStarMerger),
            ("gamma_ray_burst", Kind::GammaRayBurst),
        ];
        let kinds = match kinds {
            None => KINDS.iter().map(|k| k.1).collect(),
            Some(ks) => {
                let mut out = vec![];
                for k in ks {
                    match KINDS.iter().find(|x| x.0 == k) {
                                Some(x) if !out.contains(&x.1) => out.push(x.1),
                                Some(_) => {}
                                None => {
                                    return Err(err(
                                        "bad_request",
                                        format!(
                                            "unknown event kind {k}; kinds are core_collapse, type_ia, kilonova, gamma_ray_burst"
                                        ),
                                    ))
                                }
                            }
                }
                out
            }
        };
        let u = self.universe()?;
        let home = u.home();
        let events = cosmos::cell_events(cosmos::CellEventsAsk {
            seed: &u.seed,
            root: &u.root,
            home: home.halo(),
            cell: cell.unwrap_or([0, 0, 0]),
            from_myr,
            to_myr,
            min_mass: min_mass_msun.unwrap_or(1.0e10),
            galaxies: galaxies.unwrap_or(300) as usize,
            limit: limit.unwrap_or(20_000).min(200_000),
            kinds,
        })?;
        Ok(Response::CellEventsRead { events })
    }

    pub(crate) fn matter_budget(
        &mut self,
        args::MatterBudget { cell }: args::MatterBudget,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let budget = cosmos::matter_budget(&u.seed, &u.root, cell.unwrap_or([0, 0, 0]))?;
        Ok(Response::MatterBudgeted { budget })
    }

    pub(crate) fn star_cell(
        &mut self,
        args::StarCell { cell, t_myr, own }: args::StarCell,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let mut state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let pins = cosmos::star_pins(&state)?;
        let elapsed = clock::elapsed_myr(&u.chronicle);
        let cell = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
            let t = t_myr.unwrap_or(now + elapsed);
            let mut out = cosmos::star_cell(st, cell, t, &pins)?;
            if own == Some(true) {
                crate::withdraw::drop_withdrawn(&mut state.facts);
                let stands = sightings::stands(st, &state, &u.root, now, t)
                    .map_err(|e| err("bad_place", e))?;
                out["own"] = stands.iter().map(sightings::Stand::json).collect();
            }
            Ok(out)
        })?;
        Ok(Response::StarCelled { cell })
    }

    pub(crate) fn local_stars(
        &mut self,
        args::LocalStars {
            centre,
            position_pc,
            radius_pc,
            t_myr,
            systems,
            limit,
            stream_s,
        }: args::LocalStars,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let pins = cosmos::star_pins(&state)?;
        let elapsed = clock::elapsed_myr(&u.chronicle);
        let systems = systems.unwrap_or_default();
        let local = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
            local_stars::local_stars(
                st,
                &state,
                &pins,
                local_stars::Ask {
                    centre: centre.as_deref(),
                    position_pc,
                    radius_pc: radius_pc.unwrap_or(15.0),
                    when: t_myr.unwrap_or(now + elapsed),
                    systems: &systems,
                    limit: limit.unwrap_or(5_000) as usize,
                    stream_s,
                },
            )
        })?;
        Ok(Response::LocalStarsRead { local })
    }

    pub(crate) fn star_engines(
        &mut self,
        args::StarEngines {
            system,
            span_s,
            points,
            try_form,
        }: args::StarEngines,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let system: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e:?}")))?;
        let mut state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        crate::withdraw::drop_withdrawn(&mut state.facts);
        let ask = crate::star_engines::Ask {
            system,
            now_s: clock::campaign_now_s(&u.chronicle),
            span_s,
            points: points.unwrap_or(60),
            try_form,
        };
        let read = crate::star_engines::Read::new(&state, ask)?;
        let engines = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, _| {
            read.answer(st, &state)
        })?;
        Ok(Response::StarEnginesRead { engines })
    }

    pub(crate) fn sky_from_here(
        &mut self,
        args::SkyFromHere {
            observer,
            position_pc,
            t_myr,
            limit_mag,
            band,
            bands,
            cone,
            max_stars,
            galaxies,
            stars,
            satellite_paths,
            galaxy_light,
            min_halo_msun,
            galaxy_reach_mpc,
            points,
            nebulae,
            part,
        }: args::SkyFromHere,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        // Y5b: the system's frame in the galaxy with the drawing form, the same frame
        // `resolved_system` and the Window give, so every view turns the stars alike.
        let system_frame = match (points, observer.as_deref()) {
            (Some(true), Some(a)) => match a.parse::<Address>() {
                Ok(addr) => frame::of(&u.seed, &addr)?.json(),
                Err(_) => serde_json::Value::Null,
            },
            _ => serde_json::Value::Null,
        };
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let pins = cosmos::star_pins(&state)?;
        // A campaign system sees the sky from the star it was put at.
        let seat = observer
            .as_deref()
            .and_then(|a| a.parse::<Address>().ok())
            .and_then(|a| match local_stars::slot_star(&state, &a) {
                Some((_, star)) => Some(sky::Seat::Star(Box::new(star))),
                None if frame::is_sol(&a) => Some(sky::Seat::Sun),
                None => None,
            });
        let sky = pool::sky(pool::Sky {
            seed: u.seed,
            root: u.root.clone(),
            home: u.home(),
            pins,
            at_s: clock::campaign_now_s(&u.chronicle),
            of: pool::Of::Stars(sky::Ask {
                observer,
                seat,
                position_pc,
                t_myr,
                limit_mag: limit_mag.unwrap_or(6.5),
                band: band.unwrap_or_else(|| "V".into()),
                bands: bands.unwrap_or_default(),
                cone,
                max_stars: max_stars.unwrap_or(20_000) as usize,
                galaxies: galaxies.unwrap_or(true),
                stars: stars.unwrap_or(true),
                satellite_paths: satellite_paths.unwrap_or(false),
                galaxy_light: galaxy_light.unwrap_or(true),
                min_halo_msun: min_halo_msun.unwrap_or(0.0),
                galaxy_reach_mpc,
                points: points.unwrap_or(false),
                nebulae: nebulae.unwrap_or(false),
                part,
            }),
        })?;
        let mut sky = sky;
        if points == Some(true) {
            sky["system_frame"] = system_frame;
        }
        Ok(Response::Sky { sky })
    }

    pub(crate) fn sky_glow(
        &mut self,
        args::SkyGlow {
            position_pc,
            t_myr,
            limit_mag,
            band,
            bands,
            nside,
            part,
            strands_apart,
        }: args::SkyGlow,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let glow = pool::sky(pool::Sky {
            seed: u.seed,
            root: u.root.clone(),
            home: u.home(),
            pins: vec![],
            at_s: clock::campaign_now_s(&u.chronicle),
            of: pool::Of::Glow(glow::Ask {
                position_pc,
                t_myr,
                limit_mag: limit_mag.unwrap_or(6.5),
                band: band.unwrap_or_else(|| "V".into()),
                bands: bands.unwrap_or_default(),
                nside: nside.unwrap_or(32),
                part,
                strands_apart: strands_apart.unwrap_or(false),
            }),
        })?;
        Ok(Response::SkyGlowed { glow })
    }

    /// `set_home` (GZ12 "Make this home"): store the GM's home halo on the
    /// universe's root, or clear it (null) to return to the web's choice.
    pub(crate) fn set_home(
        &mut self,
        args::SetHome { halo, entry }: args::SetHome,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        // Checked first: it must be one of this universe's catalogued haloes.
        if let Some(h) = &halo {
            cosmos::catalogued_halo(&u.seed, &u.root, h)?;
        }
        if entry.is_some_and(|e| e.iter().any(|x| !x.is_finite() || x.abs() > 1.0e4)) {
            return Err(err("bad_request", "entry is a place within 10,000 Mpc"));
        }
        let mut f = BTreeMap::new();
        f.insert(
            cosmos::HOME_HALO.to_string(),
            halo.clone().map_or(Value::Null, Value::Text),
        );
        if let Some(e) = entry {
            f.insert(
                cosmos::HOME_ENTRY.to_string(),
                Value::Array(e.iter().map(|x| Value::Float(*x)).collect()),
            );
        }
        let e = clock::timeless_set(
            &u.chronicle,
            &u.root,
            f,
            Evidence::Authored,
            vec![],
            cosmos::HOME_KIND,
            Publisher::new("sse.base-cosmology", "home", "1"),
        )
        .map_err(|e| err("bad_event", e))?;
        let id = u
            .chronicle
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        let home = cosmos::home_galaxy(&u.seed, &u.root, &u.home(), false)?;
        Ok(Response::HomeSet {
            home,
            event_id: id.hex(),
            state_hash: u
                .chronicle
                .state_at(UniverseTime::seconds(i64::MAX))
                .hash()
                .hex(),
        })
    }
}

/// The code sheet a codes op reads with: the named one, else the stack's
/// first. A sector-file op (`sector` names its verb, "reads" or "writes")
/// needs a sheet with sector-file hints: unnamed, the first that has them;
/// named, one without them is refused (it used to stop the kernel on export).
fn pick_sheet<'c>(
    codes: &'c sse_codes::Codes,
    id: Option<&str>,
    sector: Option<&str>,
) -> Result<&'c sse_codes::CodeSheet, Response> {
    match (id, sector) {
        (Some(id), _) => {
            let sheet = codes.sheet(id).ok_or_else(|| {
                err(
                    "unknown_sheet",
                    format!("no code sheet {id:?} in the stack"),
                )
            })?;
            if sector.is_some() && sheet.import.is_none() {
                return Err(err(
                    "bad_sheet",
                    format!("code sheet {id} says nothing about sector files"),
                ));
            }
            Ok(sheet)
        }
        (None, None) => codes.sheets.first().ok_or_else(|| {
            err(
                "no_code_sheets",
                "the pack stack defines no code sheets (provides.other.code_sheets)",
            )
        }),
        (None, Some(verb)) => codes
            .sheets
            .iter()
            .find(|s| s.import.is_some())
            .ok_or_else(|| {
                err(
                    "no_code_sheets",
                    format!("no code sheet in the stack {verb} sector files"),
                )
            }),
    }
}
