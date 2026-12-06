//! The ground and the air over it: weather, surface tiles, surveys, caves, descent and life.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn weather(
        &mut self,
        args::Weather {
            want,
            world,
            system,
            body,
            at_s,
            conditions,
            day,
            tile,
            n,
            lat,
            lon,
            half_km,
            span_days,
            pins,
            sources,
            block,
            colour,
            light_t_k,
        }: args::Weather,
    ) -> Result<Response, Response> {
        let mut epoch_myr = 0.0;
        let mut raisers = None;
        let conditions = match (conditions, system, body) {
            (Some(c), _, _) => Some(c),
            (None, Some(system), Some(body)) => {
                let (c, e, b, moons) = self.body_conditions(&system, &body, at_s)?;
                epoch_myr = e;
                raisers = Some((b, moons));
                Some(c)
            }
            (None, Some(_), None) | (None, None, Some(_)) => {
                return Err(err(
                    "bad_request",
                    "give a system and one of its bodies together",
                ))
            }
            (None, None, None) => None,
        };
        weather::weather(
            weather::Ask {
                want,
                world,
                conditions,
                day: day.unwrap_or(0.0),
                tile,
                n,
                lat: lat.unwrap_or(0.0),
                lon: lon.unwrap_or(0.0),
                half_km,
                span_days: span_days.unwrap_or(0.0),
                pins: pins.unwrap_or_default(),
                sources,
                block,
                epoch_myr,
                raisers,
                sheet: self.observe.reference.clone(),
                colour: colour.unwrap_or(false),
                light_t_k,
            },
            &mut self.climates,
        )
    }

    pub(crate) fn survey_surface(
        &mut self,
        args::SurveySurface {
            system,
            body,
            fixture,
            at_s,
            options,
            tiles,
            quick,
            limit,
        }: args::SurveySurface,
    ) -> Result<Response, Response> {
        let tiles = tiles.unwrap_or_default();
        let quick = quick.unwrap_or(false);
        let limit = limit.unwrap_or(200) as usize;
        let survey = match (fixture, system, body) {
            (Some(f), None, None) => survey::survey_surface(
                survey::Request {
                    from: survey::From::Fixture(&f),
                    options: options.as_ref(),
                    tiles: &tiles,
                    quick,
                    limit,
                    reference: &self.observe.reference,
                },
                &mut self.surveys,
            )?,
            (None, Some(system), Some(body)) => {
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
                survey::survey_surface(
                    survey::Request {
                        from: survey::From::System {
                            ch: &u.chronicle,
                            seed: &u.seed,
                            system: &a,
                            body: &body,
                            at_s,
                            run: u.runs.get(&system),
                        },
                        options: options.as_ref(),
                        tiles: &tiles,
                        quick,
                        limit,
                        reference: &self.observe.reference,
                    },
                    &mut self.surveys,
                )?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give a fixture, or a system and one of its bodies",
                ))
            }
        };
        Ok(Response::SurfaceSurveyed { survey })
    }

    pub(crate) fn survey_caves(
        &mut self,
        args::SurveyCaves {
            system,
            body,
            fixture,
            at_s,
            options,
            quick,
            lat_deg,
            lon_deg,
            radius_km,
        }: args::SurveyCaves,
    ) -> Result<Response, Response> {
        let quick = quick.unwrap_or(false);
        let ask = |from| caves::Ask {
            from,
            options: options.as_ref(),
            quick,
            lat_deg,
            lon_deg,
            radius_km,
        };
        let caves = match (fixture, system, body) {
            (Some(f), None, None) => {
                caves::survey_caves(ask(survey::From::Fixture(&f)), &mut self.surveys)?
            }
            (None, Some(system), Some(body)) => {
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
                caves::survey_caves(
                    ask(survey::From::System {
                        ch: &u.chronicle,
                        seed: &u.seed,
                        system: &a,
                        body: &body,
                        at_s,
                        run: u.runs.get(&system),
                    }),
                    &mut self.surveys,
                )?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give a fixture, or a system and one of its bodies",
                ))
            }
        };
        Ok(Response::CavesSurveyed { caves })
    }

    pub(crate) fn read_ground_character(
        &mut self,
        args::ReadGroundCharacter {
            system,
            body,
            fixture,
            at_s,
            options,
            quick,
            tiles,
            packed,
            points,
            site,
        }: args::ReadGroundCharacter,
    ) -> Result<Response, Response> {
        let tiles = tiles.unwrap_or_default();
        let points = points.unwrap_or_default();
        let ask = |from| ground::Ask {
            from,
            options: options.as_ref(),
            quick: quick.unwrap_or(false),
            tiles: &tiles,
            packed: packed.unwrap_or(true),
            points: &points,
            site: site.as_ref(),
        };
        let ground = match (fixture, system, body) {
            (Some(f), None, None) => {
                ground::read(ask(survey::From::Fixture(&f)), &mut self.surveys)?
            }
            (None, Some(system), Some(body)) => {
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
                ground::read(
                    ask(survey::From::System {
                        ch: &u.chronicle,
                        seed: &u.seed,
                        system: &a,
                        body: &body,
                        at_s,
                        run: u.runs.get(&system),
                    }),
                    &mut self.surveys,
                )?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give a fixture, or a system and one of its bodies",
                ))
            }
        };
        Ok(Response::GroundRead { ground })
    }

    pub(crate) fn surface_frames(
        &mut self,
        args::SurfaceFrames {
            system,
            body,
            fixture,
            at_s,
            options,
            detail,
            frames_max,
        }: args::SurfaceFrames,
    ) -> Result<Response, Response> {
        let ask = |from| (from, options.as_ref(), detail.as_deref());
        let made = match (fixture, system, body) {
            (Some(f), None, None) => {
                let (fr, o, d) = ask(survey::From::Fixture(&f));
                frames::surface_frames(fr, o, d, frames_max)?
            }
            (None, Some(system), Some(body)) => {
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
                {
                    let (fr, o, d) = ask(survey::From::System {
                        ch: &u.chronicle,
                        seed: &u.seed,
                        system: &a,
                        body: &body,
                        at_s,
                        run: u.runs.get(&system),
                    });
                    frames::surface_frames(fr, o, d, frames_max)?
                }
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give a fixture, or a system and one of its bodies",
                ))
            }
        };
        Ok(Response::FramesMade { frames: made })
    }

    pub(crate) fn plan_descent(
        &mut self,
        args::PlanDescent {
            system,
            body,
            fixture,
            at_s,
            options,
            quick,
            lander,
            lat_deg,
            lon_deg,
            entry,
        }: args::PlanDescent,
    ) -> Result<Response, Response> {
        let quick = quick.unwrap_or(false);
        let ask = |from| descent::Ask {
            from,
            options: options.as_ref(),
            quick,
            lander: &lander,
            lat_deg,
            lon_deg,
            entry: entry.as_ref(),
        };
        let descent = match (fixture, system, body) {
            (Some(f), None, None) => {
                descent::plan_descent(ask(survey::From::Fixture(&f)), &mut self.surveys)?
            }
            (None, Some(system), Some(body)) => {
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
                descent::plan_descent(
                    ask(survey::From::System {
                        ch: &u.chronicle,
                        seed: &u.seed,
                        system: &a,
                        body: &body,
                        at_s,
                        run: u.runs.get(&system),
                    }),
                    &mut self.surveys,
                )?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give a fixture, or a system and one of its bodies",
                ))
            }
        };
        Ok(Response::DescentPlanned { descent })
    }

    pub(crate) fn life_view(
        &mut self,
        args::LifeView { body, fixture }: args::LifeView,
    ) -> Result<Response, Response> {
        Ok(match (body, fixture) {
            (Some(b), None) => {
                let (source, view, held) = self.body_life(&b)?;
                Response::LifeViewed { source, view, held }
            }
            (None, Some(f)) => {
                let (source, view) = adopt::life_view(&f)?;
                Response::LifeViewed {
                    source,
                    view,
                    held: vec![],
                }
            }
            _ => return Err(err("bad_request", "give a fixture or a body")),
        })
    }
}
