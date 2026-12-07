//! Ships flying: routes, flight logs, solving and changing flights, voyages.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn plan_route(
        &mut self,
        args::PlanRoute {
            fixture,
            nav,
            system,
            at_s,
            ports,
            ship,
            from,
            to,
            depart_s,
            window_days,
            prefer,
            rescue,
            aim,
            dials,
        }: args::PlanRoute,
    ) -> Result<Response, Response> {
        let ports = ports.unwrap_or_default();
        let computer = aim.is_some() || dials.is_some();
        let ask = |source| nav::Ask {
            source,
            ship: &ship,
            from: &from,
            to: to.as_ref(),
            depart_s,
            window_days,
            prefer: prefer.as_deref(),
            rescue: rescue.as_ref(),
            aim: aim.as_deref(),
            dials: dials.as_ref(),
            sheet: &self.observe.reference,
            engines: &self.observe.engines,
        };
        let plan = match (fixture.as_deref(), nav.as_ref(), system) {
            (Some(f), None, None) => nav::plan_route(ask(nav::Source::Fixture(f)))?,
            (None, Some(n), None) => nav::plan_route(ask(nav::Source::Inline(n)))?,
            (None, None, Some(system)) => {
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
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                nav::plan_route(ask(nav::Source::System {
                    ch: &u.chronicle,
                    system: &a,
                    at_s,
                    run: u.runs.get(&system),
                    ports: &ports,
                    air: computer,
                }))?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give one of a fixture, a nav system or a universe system",
                ))
            }
        };
        Ok(Response::RoutePlanned { plan })
    }

    pub(crate) fn ship_at_world(
        &mut self,
        args::ShipAtWorld {
            fixture,
            nav,
            system,
            at_s,
            ship,
            worlds,
            v_inf_m_s,
        }: args::ShipAtWorld,
    ) -> Result<Response, Response> {
        let go = |source| nav::ship_at_world(source, &ship, &worlds, v_inf_m_s);
        let report = match (fixture.as_deref(), nav.as_ref(), system) {
            (Some(f), None, None) => go(nav::Source::Fixture(f))?,
            (None, Some(n), None) => go(nav::Source::Inline(n))?,
            (None, None, Some(system)) => {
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
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
                go(nav::Source::System {
                    ch: &u.chronicle,
                    system: &a,
                    at_s,
                    run: u.runs.get(&system),
                    ports: &[],
                    air: true,
                })?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give one of a fixture, a nav system or a universe system",
                ))
            }
        };
        Ok(Response::ShipAtWorldRead { report })
    }

    pub(crate) fn log_flight(
        &mut self,
        args::LogFlight {
            construct,
            piece,
            event,
            name,
            about,
            withdraw,
            writer,
            reason,
            at_s,
        }: args::LogFlight,
    ) -> Result<Response, Response> {
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let root = u.root.clone();
        let writer = writer.unwrap_or_else(|| "gm".into());
        // CM5: a burn that names its tanks is checked before anything is written.
        let draws = match in_universe(&root, &construct) {
            Ok(c) => budgets::check_burn(u, &reg, &c, event.as_ref(), &writer)?,
            Err(_) => None,
        };
        let (event_id, seeded, notes) = flights::write(
            &mut u.record,
            flights::Write {
                root: &root,
                construct: &construct,
                piece,
                event,
                name,
                about,
                withdraw,
                writer: writer.clone(),
                reason,
                at_s,
            },
        )?;
        let (drawn, burn_event) = match &draws {
            Some(d) => budgets::take_burn(u, &reg, d, &writer)?,
            None => (vec![], None),
        };
        Ok(Response::FlightLogged {
            event_id,
            seeded,
            notes,
            drawn,
            burn_event,
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn flight_log(
        &mut self,
        args::FlightLog {
            construct,
            at_s,
            where_at,
            fixture,
            nav,
            system,
        }: args::FlightLog,
    ) -> Result<Response, Response> {
        let u = self
            .universe
            .as_mut()
            .ok_or_else(|| err("no_universe", "open a universe first"))?;
        let c = in_universe(&u.root, &construct)?;
        let (log, es) = flights::assemble(
            &u.record,
            &c,
            UniverseTime::seconds(at_s.unwrap_or(i64::MAX)),
        );
        let at = match where_at {
            None => None,
            Some(t) => {
                let source =
                    match (fixture.as_deref(), nav.as_ref(), system.as_deref()) {
                        (Some(f), None, None) => nav::Source::Fixture(f),
                        (None, Some(n), None) => nav::Source::Inline(n),
                        (None, None, Some(sys)) => {
                            let a = in_universe(&u.root, sys)?;
                            if !u.runs.contains_key(sys) {
                                if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                    let (_, run, _) = systems::form(req.into())?;
                                    u.runs.insert(sys.to_string(), run);
                                }
                            }
                            let (s, _) = nav::nav_system(nav::Source::System {
                                ch: &u.chronicle,
                                system: &a,
                                at_s: None,
                                run: u.runs.get(sys),
                                ports: &[],
                                air: false,
                            })?;
                            return Ok(Response::FlightLogIs {
                                log: serde_json::to_value(&log).expect("plain"),
                                entries: es.iter().map(flights::entry_json).collect(),
                                at: Some(flights::where_at(&u.record, &u.root, &log, t, &s)),
                            });
                        }
                        _ => return Err(err(
                            "bad_request",
                            "where_at needs one of a fixture, a nav system or a universe system",
                        )),
                    };
                let (s, _) = nav::nav_system(source)?;
                Some(flights::where_at(&u.record, &u.root, &log, t, &s))
            }
        };
        Ok(Response::FlightLogIs {
            log: serde_json::to_value(&log).expect("plain"),
            entries: es.iter().map(flights::entry_json).collect(),
            at,
        })
    }

    pub(crate) fn solve_flight(
        &mut self,
        args::SolveFlight {
            piece,
            accel_g,
            fixture,
            nav,
            system,
        }: args::SolveFlight,
    ) -> Result<Response, Response> {
        let (s, _) = self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let (pieces, marks, notes) = flights::solve_one(&piece, &s, accel_g)?;
        Ok(Response::FlightSolved {
            pieces,
            marks,
            notes,
        })
    }

    pub(crate) fn can_fly(
        &mut self,
        args::CanFly {
            ship,
            from,
            stops,
            cargo_t,
            depart_s,
            fixture,
            nav,
            system,
            at_s,
        }: args::CanFly,
    ) -> Result<Response, Response> {
        let sheet = self.observe.reference.clone();
        let engines = self.observe.engines.clone();
        let verdict = self.with_nav_source(fixture, nav, system, at_s, |source| {
            nav::can_fly(
                source,
                nav::FlyAsk {
                    ship: &ship,
                    from: &from,
                    stops: &stops,
                    cargo_t,
                    depart_s,
                    sheet: &sheet,
                    engines: &engines,
                },
            )
        })?;
        Ok(Response::FlyVerdict { verdict })
    }

    pub(crate) fn places_for(
        &mut self,
        args::PlacesFor {
            ship,
            from,
            body,
            known,
            cargo_t,
            depart_s,
            fixture,
            nav,
            system,
            at_s,
            dials,
            window_days,
        }: args::PlacesFor,
    ) -> Result<Response, Response> {
        let sheet = self.observe.reference.clone();
        let engines = self.observe.engines.clone();
        let known = known.unwrap_or_default();
        let places = self.with_nav_source(fixture, nav, system, at_s, |source| {
            nav::places_for(
                source,
                nav::FlyAsk {
                    ship: &ship,
                    from: &from,
                    stops: &[],
                    cargo_t,
                    depart_s,
                    sheet: &sheet,
                    engines: &engines,
                },
                &body,
                &known,
                dials.as_ref(),
                window_days,
            )
        })?;
        Ok(Response::PlacesFound { places })
    }

    pub(crate) fn commit_flight(
        &mut self,
        args::CommitFlight {
            construct,
            legs,
            accel_g,
            writer,
            at_s,
            fixture,
            nav,
            system,
        }: args::CommitFlight,
    ) -> Result<Response, Response> {
        let (s, _) =
            self.flight_nav_or_none(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let flight = flights::commit(
            u,
            &s,
            flights::Commit {
                construct: &construct,
                legs: &legs,
                accel_g,
                reg: &reg,
                writer: writer.unwrap_or_else(|| "gm".into()),
                at_s,
            },
        )?;
        Ok(Response::FlightCommitted {
            flight,
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn change_flight(
        &mut self,
        args::ChangeFlight {
            construct,
            change,
            when_s,
            to,
            dry_run,
            writer,
            at_s,
            fixture,
            nav,
            system,
        }: args::ChangeFlight,
    ) -> Result<Response, Response> {
        let (s, key) =
            self.flight_nav_or_none(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let result = flights::change(
            u,
            &s,
            key.as_deref(),
            flights::Change {
                construct: &construct,
                change: &change,
                when_s,
                to,
                dry_run: dry_run.unwrap_or(false),
                reg: &reg,
                writer: writer.unwrap_or_else(|| "gm".into()),
                at_s,
            },
        )?;
        Ok(Response::FlightChanged {
            result,
            record_hash: record_hash(u),
        })
    }

    pub(crate) fn flight_now(
        &mut self,
        args::FlightNow {
            construct,
            at_s,
            fixture,
            nav,
            system,
        }: args::FlightNow,
    ) -> Result<Response, Response> {
        let (s, key) =
            self.flight_nav_or_none(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let u = self.universe()?;
        let now = flights::now(u, &construct, &s, key.as_deref(), at_s)?;
        Ok(Response::FlightNowIs { now })
    }

    pub(crate) fn flight_figures(
        &mut self,
        args::FlightFigures {
            construct,
            at_s,
            ship,
            light_to,
            fixture,
            nav,
            system,
        }: args::FlightFigures,
    ) -> Result<Response, Response> {
        let (s, key) = self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let ship = match &ship {
            Some(v) => Some(nav::ship(&nav::nav_settings(), v)?),
            None => None,
        };
        let u = self.universe()?;
        let figures = flight_figures::figures(
            u,
            &s,
            key.as_deref(),
            flight_figures::Ask {
                construct: &construct,
                at_s,
                ship,
                light_to: light_to.as_deref(),
            },
        )?;
        Ok(Response::FlightFiguresAre { figures })
    }

    pub(crate) fn flight_track(
        &mut self,
        args::FlightTrack {
            construct,
            at_s,
            from_s,
            to_s,
            all,
            points,
            fixture,
            nav,
            system,
        }: args::FlightTrack,
    ) -> Result<Response, Response> {
        let (s, key) = self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        let u = self.universe()?;
        let track = flights::track(
            u,
            &construct,
            &s,
            key.as_deref(),
            system.as_deref(),
            flights::TrackAsk {
                at_s,
                from_s,
                to_s,
                all: all.unwrap_or(false),
                points: points.unwrap_or(48),
            },
        )?;
        Ok(Response::FlightTrackIs { track })
    }

    pub(crate) fn ships_at(
        &mut self,
        args::ShipsAt {
            at_s,
            audience,
            fixture,
            nav,
            system,
        }: args::ShipsAt,
    ) -> Result<Response, Response> {
        let (s, key) = self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        // What the audience's scene of the system shows (players see only constructs they have been shown).
        let shown: Option<Vec<String>> = match (audience.as_deref(), system.as_deref()) {
            (None | Some("gm"), _) => None,
            (Some(a), Some(sys)) => match self.scene_op(a.into(), sys.into(), None, at_s, None)? {
                Response::Scene { scene, .. } => Some(
                    scene["subjects"]
                        .as_array()
                        .map(|v| {
                            v.iter()
                                .filter_map(|x| x["address"].as_str().map(str::to_string))
                                .collect()
                        })
                        .unwrap_or_default(),
                ),
                other => return Err(other),
            },
            (Some(_), None) => Some(vec![]),
        };
        let u = self.universe()?;
        let (ships, elsewhere, gathered, held_elsewhere, notes) = flights::ships_at(
            u,
            &s,
            key.as_deref(),
            system.as_deref(),
            at_s,
            shown.as_deref(),
        );
        Ok(Response::ShipsAre {
            at_s,
            ships,
            elsewhere,
            gathered,
            held_elsewhere,
            notes,
        })
    }

    pub(crate) fn hold_flights(
        &mut self,
        args::HoldFlights {
            source,
            system,
            logs,
            public,
            count_from,
        }: args::HoldFlights,
    ) -> Result<Response, Response> {
        // A pack's dates are read onto the one axis by its anchor.
        let moved_s = match count_from.as_deref() {
            None | Some("origin") => 0,
            Some("present") => crate::clock::present_s(),
            Some(x) => {
                return Err(err(
                    "bad_request",
                    format!("count_from {x:?}: use \"present\" or \"origin\""),
                ))
            }
        };
        let u = self.universe()?;
        let (held, skipped) = u.flights.hold(
            &source,
            system.as_deref(),
            &logs,
            public.unwrap_or(true),
            moved_s,
        );
        Ok(Response::FlightsHeld {
            source,
            held,
            skipped,
        })
    }

    pub(crate) fn plan_voyage(&mut self, a: args::PlanVoyage) -> Result<Response, Response> {
        Ok(match a {
            args::PlanVoyage {
                from,
                to,
                home,
                ship,
                minimise,
                visited,
                known_fuel,
                sensed_fuel,
                surveyed,
                gambles,
                fixture,
                nav,
                system,
                at_s,
                ports,
                depart_s,
                ..
            } if fixture.is_some() || nav.is_some() || system.is_some() => {
                let visited = visited.unwrap_or_default();
                let ports = ports.unwrap_or_default();
                let _ = (home, known_fuel, sensed_fuel, surveyed, gambles);
                let ask = nav::VoyageAsk {
                    ship: &ship,
                    from: &from,
                    to: to.as_deref(),
                    depart_s,
                    minimise: voyage::minimise(minimise.as_deref())?,
                    visited: &visited,
                    sheet: &self.observe.reference,
                    engines: &self.observe.engines,
                };
                let voyage = match (fixture.as_deref(), nav.as_ref(), system) {
                    (Some(f), None, None) => nav::plan_voyage(nav::Source::Fixture(f), ask)?,
                    (None, Some(n), None) => nav::plan_voyage(nav::Source::Inline(n), ask)?,
                    (None, None, Some(system)) => {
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
                        if !u.runs.contains_key(&system) {
                            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                                let (_, run, _) = systems::form(req.into())?;
                                u.runs.insert(system.clone(), run);
                            }
                        }
                        nav::plan_voyage(
                            nav::Source::System {
                                ch: &u.chronicle,
                                system: &a,
                                at_s,
                                run: u.runs.get(&system),
                                ports: &ports,
                                air: false,
                            },
                            ask,
                        )?
                    }
                    _ => {
                        return Err(err(
                            "bad_request",
                            "give one of a fixture, a nav system or a universe system",
                        ))
                    }
                };
                Response::VoyagePlanned { voyage }
            }
            args::PlanVoyage {
                from,
                to,
                home,
                ship,
                minimise,
                visited,
                known_fuel,
                sensed_fuel,
                surveyed,
                gambles,
                links,
                only_links,
                audience,
                ..
            } => {
                let engines = self.observe.engines.clone();
                let u = self.universe()?;
                let audience = audience.unwrap_or_else(|| "gm".into());
                let records = sse_record::links::links_at(
                    u.record.events(),
                    UniverseTime::seconds(i64::MAX),
                    &audience,
                );
                let links = voyage::links_for(
                    &records,
                    links.as_deref().unwrap_or(&[]),
                    only_links.unwrap_or(false),
                )?;
                let pins =
                    cosmos::star_pins(&u.chronicle.state_at(UniverseTime::seconds(i64::MAX)))?;
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let (visited, surveyed) =
                    (visited.unwrap_or_default(), surveyed.unwrap_or_default());
                let known_fuel = known_fuel.unwrap_or_default();
                let sensed_fuel = sensed_fuel.unwrap_or_default();
                let voyage = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
                    voyage::plan_voyage(
                        st,
                        now + elapsed,
                        &pins,
                        voyage::Ask {
                            from: &from,
                            to: to.as_deref(),
                            home: home.as_deref(),
                            ship: &ship,
                            minimise: minimise.as_deref(),
                            visited: &visited,
                            known_fuel: &known_fuel,
                            sensed_fuel: &sensed_fuel,
                            surveyed: &surveyed,
                            gambles: gambles.unwrap_or(false),
                            links: &links,
                            engines: &engines,
                        },
                    )
                })?;
                Response::VoyagePlanned { voyage }
            }
        })
    }
}
