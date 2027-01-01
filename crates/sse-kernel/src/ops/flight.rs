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
        let w = NavAsk::need(
            self.universe.as_mut(),
            fixture.as_deref(),
            nav.as_ref(),
            system.as_deref(),
            at_s,
        )?;
        let plan = nav::plan_route(ask(w.source(self.universe.as_ref(), &ports, computer)))?;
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
        let w = NavAsk::need(
            self.universe.as_mut(),
            fixture.as_deref(),
            nav.as_ref(),
            system.as_deref(),
            at_s,
        )?;
        let report = go(w.source(self.universe.as_ref(), &[], true))?;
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
                let s = ephemeris(u, fixture.as_deref(), nav.as_ref(), system.as_deref())?
                    .ok_or_else(|| {
                        err(
                            "bad_request",
                            "where_at needs one of a fixture, a nav system or a universe system",
                        )
                    })?;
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
            window_days,
            direct,
            fixture,
            nav,
            system,
            at_s,
        }: args::CanFly,
    ) -> Result<Response, Response> {
        let sheet = &self.observe.reference;
        let engines = &self.observe.engines;
        let w = NavAsk::need(
            self.universe.as_mut(),
            fixture.as_deref(),
            nav.as_ref(),
            system.as_deref(),
            at_s,
        )?;
        let source = w.source(self.universe.as_ref(), &[], true);
        let verdict = nav::can_fly(
            source,
            nav::FlyAsk {
                ship: &ship,
                from: &from,
                stops: &stops,
                cargo_t,
                depart_s,
                window_days,
                direct: direct.unwrap_or(false),
                sheet,
                engines,
            },
        )?;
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
        let sheet = &self.observe.reference;
        let engines = &self.observe.engines;
        let known = known.unwrap_or_default();
        let w = NavAsk::need(
            self.universe.as_mut(),
            fixture.as_deref(),
            nav.as_ref(),
            system.as_deref(),
            at_s,
        )?;
        let source = w.source(self.universe.as_ref(), &[], true);
        let places = nav::places_for(
            source,
            nav::FlyAsk {
                ship: &ship,
                from: &from,
                stops: &[],
                cargo_t,
                depart_s,
                window_days: None,
                direct: false,
                sheet,
                engines,
            },
            &body,
            &known,
            dials.as_ref(),
            window_days,
        )?;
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
            ship,
            writer,
            at_s,
            fixture,
            nav,
            system,
        }: args::ChangeFlight,
    ) -> Result<Response, Response> {
        let ship = match &ship {
            Some(v) => Some(nav::ship(&nav::nav_settings(), v)?),
            None => None,
        };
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
                ship,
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

    /// What an audience's own scene of a system shows it: the addresses of
    /// the subjects that pass `with` (each as the scene has it). By what they
    /// know as of now, whatever date is looked at, as their screen's own
    /// scene is: what is revealed today is no secret in a look back, and what
    /// is taken back from them today is one.
    pub(crate) fn shown_to(
        &mut self,
        audience: &str,
        system: &str,
        with: impl Fn(&serde_json::Value) -> bool,
    ) -> Result<Vec<String>, Response> {
        match self.scene_op(audience.into(), system.into(), None, i64::MAX, None)? {
            Response::Scene { scene, .. } => Ok(scene["subjects"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|x| with(x))
                .filter_map(|x| x["address"].as_str().map(str::to_string))
                .collect()),
            other => Err(other),
        }
    }

    pub(crate) fn ships_at(
        &mut self,
        args::ShipsAt {
            at_s,
            audience,
            fixture,
            nav,
            system,
            follow,
        }: args::ShipsAt,
    ) -> Result<Response, Response> {
        let (mut s, key) = self.flight_nav(fixture.as_deref(), nav.as_ref(), system.as_deref())?;
        // What the audience's scene of the system shows (players see only constructs they have been shown).
        let shown: Option<Vec<String>> = match (audience.as_deref(), system.as_deref()) {
            (None | Some("gm"), _) => None,
            (Some(a), Some(sys)) => Some(self.shown_to(a, sys, |_| true)?),
            (Some(_), None) => Some(vec![]),
        };
        let u = self.universe()?;
        crate::nav::docks_near(&mut s, u, system.as_deref(), at_s)?;
        let (mut ships, elsewhere, gathered, held_elsewhere, notes) = flights::ships_at(
            u,
            &s,
            key.as_deref(),
            system.as_deref(),
            at_s,
            shown.as_deref(),
            follow.as_deref(),
        );
        for s in &mut ships {
            self.time_kick(s, at_s);
        }
        Ok(Response::ShipsAre {
            at_s,
            ships,
            elsewhere,
            gathered,
            held_elsewhere,
            notes,
        })
    }

    /// A burn the log keeps as an instant (`kick`), as long as this ship's
    /// own thrust makes it and centred on that instant, as the flight
    /// figures time it: `burn` while it lasts. A craft with no ship to its
    /// name has no engines to light.
    fn time_kick(&mut self, s: &mut serde_json::Value, at_s: i64) {
        let Some(k) = s.as_object_mut().and_then(|o| o.remove("kick")) else {
            return;
        };
        let ship = s["construct"]
            .as_str()
            .and_then(|c| c.parse().ok())
            .and_then(|c| self.ship_of_construct(&c, at_s).ok())
            .and_then(|j| serde_json::from_value::<nav::ShipArg>(j).ok())
            .and_then(|a| nav::ship(&nav::nav_settings(), &a).ok());
        let (Some(ship), Some(g0)) = (ship, sse_physics::constant_or_shipped("g0")) else {
            return;
        };
        let kg = (ship.dry_t + ship.propellant()) * 1000.0;
        let ve = ship.exhaust_km_s * 1000.0;
        if ship.is_sail() || !(ve > 0.0 && ship.accel_g > 0.0 && kg > 0.0) {
            return;
        }
        let num = |f: &str| k[f].as_f64().unwrap_or(0.0);
        let long = sse_nav::sums::burn_time(num("dv_m_s"), ve, kg, ship.accel_g * g0 * kg);
        let off_s = k["at_s"].as_i64().map_or(i64::MAX, |b| (at_s - b).abs());
        if off_s as f64 <= long / 2.0 {
            s["burn"] = serde_json::json!({ "throttle": 1.0, "along": k["along"] });
        }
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
                let w = NavAsk::need(
                    self.universe.as_mut(),
                    fixture.as_deref(),
                    nav.as_ref(),
                    system.as_deref(),
                    at_s,
                )?;
                let voyage =
                    nav::plan_voyage(w.source(self.universe.as_ref(), &ports, false), ask)?;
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
                drift,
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
                let mut state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                let pins = cosmos::star_pins(&state)?;
                crate::withdraw::drop_withdrawn(&mut state.facts);
                // Each star's light and size as every reader of its system has them.
                let none = crate::world_chains::Sets::new();
                crate::starshine::settle(&mut state.facts, &u.chronicle, &u.root, i64::MAX, &none);
                let elapsed = clock::elapsed_myr(&u.chronicle);
                let (visited, surveyed) =
                    (visited.unwrap_or_default(), surveyed.unwrap_or_default());
                let known_fuel = known_fuel.unwrap_or_default();
                let sensed_fuel = sensed_fuel.unwrap_or_default();
                let voyage = cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
                    let stands = sightings::stands(st, &state, &u.root, now, now + elapsed)
                        .map_err(|e| err("bad_place", e))?;
                    voyage::plan_voyage(
                        st,
                        now + elapsed,
                        &pins,
                        &stands,
                        voyage::Ask {
                            from: &from,
                            drift: drift.map(|d| (d, st.cell_at(d.at_pc, now + elapsed))),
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
