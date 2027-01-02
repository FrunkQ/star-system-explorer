//! The ground and the air over it: weather, surface tiles, surveys, caves, descent and life.

use crate::protocol::args;
use crate::*;
use std::collections::BTreeSet;

/// The world a ground op reads: a named fixture, or a body of a system in
/// the open universe (checked, with its formation run made sure of). Every
/// ground op takes the same `fixture` or `system` + `body` + `at_s` subject.
pub(crate) enum WorldAsk {
    Fixture(String),
    System {
        system: String,
        a: Address,
        body: String,
        at_s: Option<i64>,
    },
}

impl Kernel {
    /// Resolve a ground op's subject once (the one copy of the fixture /
    /// system-and-body rule and of the universe check).
    pub(crate) fn world_ask(
        &mut self,
        fixture: Option<String>,
        system: Option<String>,
        body: Option<String>,
        at_s: Option<i64>,
    ) -> Result<WorldAsk, Response> {
        match (fixture, system, body) {
            (Some(f), None, None) => Ok(WorldAsk::Fixture(f)),
            (None, Some(system), Some(body)) => {
                let u = self.universe()?;
                let a = in_universe(&u.root, &system)?;
                u.ensure_run(&system, &a)?;
                Ok(WorldAsk::System {
                    system,
                    a,
                    body,
                    at_s,
                })
            }
            _ => Err(err(
                "bad_request",
                "give a fixture, or a system and one of its bodies",
            )),
        }
    }

    /// The survey subject for a resolved world. A system world needs the
    /// open universe `world_ask` checked.
    pub(crate) fn world_from<'a>(&'a self, w: &'a WorldAsk) -> survey::From<'a> {
        match w {
            WorldAsk::Fixture(f) => survey::From::Fixture(f),
            WorldAsk::System {
                system,
                a,
                body,
                at_s,
            } => {
                let u = self
                    .universe
                    .as_ref()
                    .expect("world_ask checked the universe is open");
                survey::From::System {
                    ch: &u.chronicle,
                    seed: &u.seed,
                    system: a,
                    body,
                    at_s: *at_s,
                    run: u.runs.get(system),
                }
            }
        }
    }

    /// What ground was worked for that whoever asks this kernel does not know of.
    fn works_hidden(&mut self, w: &WorldAsk) -> Result<BTreeSet<Address>, Response> {
        match w {
            WorldAsk::System { body, at_s, .. } => {
                let who = self.caller.audience.clone();
                match body.parse() {
                    Ok(world) => self.works_kept_from(&who, &world, *at_s),
                    Err(_) => Ok(BTreeSet::new()),
                }
            }
            WorldAsk::Fixture(_) => Ok(BTreeSet::new()),
        }
    }

    /// What was dug out or filled in on a world by the date asked, ready to
    /// lay over its heights; `dams` says whether the walls of dams are among
    /// it. A player's own machine has the ground as that player knows it:
    /// `hidden` is what the works left out were made for ([`Self::works_hidden`]).
    fn works_laid_on(
        &self,
        w: &WorldAsk,
        hidden: &BTreeSet<Address>,
        radius_m: f64,
        dams: bool,
    ) -> sse_record::groundlay::Groundworks {
        let shapes = match (w, self.universe.as_ref()) {
            (WorldAsk::System { body, at_s, .. }, Some(u)) => body
                .parse()
                .map(|world| {
                    let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
                    sse_record::groundworks::groundworks_at(
                        u.record.events(),
                        at,
                        &world,
                        "gm",
                        hidden,
                    )
                })
                .unwrap_or_default(),
            _ => vec![],
        };
        sse_record::groundlay::Groundworks::new(
            shapes
                .into_iter()
                .map(|g| g.shape)
                .filter(|s| dams || !s.is_dam()),
            radius_m,
        )
    }

    pub(crate) fn weather(&mut self, a: args::Weather) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.weather_here(a))
    }

    fn weather_here(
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
            height_m,
            sea,
            ice,
            ..
        }: args::Weather,
    ) -> Result<Response, Response> {
        let mut epoch_myr = 0.0;
        let mut raisers = None;
        let mut space = None;
        let mut map = None;
        let mut spring_day = None;
        // A place on land gets its own share of its band's rain, off the ground the map shows.
        let rain_share = match (&want[..], &conditions, &system, &body, height_m) {
            ("place", None, Some(s), Some(b), Some(_)) if sea != Some(true) => {
                let w = self.world_ask(None, Some(s.clone()), Some(b.clone()), at_s)?;
                survey::surveyed(self.world_from(&w), None, true)
                    .ok()
                    .and_then(|(_, _, _, sv, _, _)| {
                        let layers = sv.atlas.layers()?;
                        let (la, lo) = (lat.unwrap_or(0.0), lon.unwrap_or(0.0));
                        let d = sse_weather::formations::dir(la, lo);
                        layers.climate.liquid.as_ref()?;
                        Some(
                            layers
                                .climate
                                .rain_share(la.to_radians(), layers.wetness(d)),
                        )
                    })
            }
            _ => None,
        };
        let conditions = match (conditions, system, body) {
            (Some(c), _, _) => Some(c),
            (None, Some(system), Some(body)) => {
                let over = matches!(
                    want.as_str(),
                    "field" | "patch" | "place" | "report" | "column"
                );
                let (c, e, b, moons, m, worlds) = self.body_weather(&system, &body, at_s, over)?;
                epoch_myr = e;
                map = m;
                spring_day = at_s.and_then(|t| self.spring_day(&system, &b, &c, &worlds, t));
                if want == "place" {
                    space = serde_json::from_value(c.clone())
                        .ok()
                        .and_then(|c| self.space_round(&system, &b, &c, worlds))
                        .map(|s| (system, b.clone(), s));
                }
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
        let frozen_sea = ice == Some(true)
            && height_m.is_some_and(|h| h < 0.0)
            && raisers.as_ref().is_some_and(|(b, _)| b.oceans > 0.0);
        let mut read = weather::weather(weather::Ask {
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
            spring_day,
            sheet: self.observe.reference.clone(),
            colour: colour.unwrap_or(false),
            light_t_k,
            ground: (height_m.is_some() || sea.is_some()).then(|| sse_weather::place::Ground {
                height_m: height_m.unwrap_or(0.0),
                sea: sea.unwrap_or(false) || frozen_sea,
                rain_share,
            }),
            frozen_sea,
            atlas: self.observe.atlas.clone(),
            dose_sv_s: space.as_ref().and_then(|(_, _, s)| s.dose_sv_s),
            map,
        })?;
        if let (Some((system, b, s)), Response::WeatherRead { data, .. }) = (space, &mut read) {
            if let Some(out) = data.get_mut("airless") {
                self.star_weather_into(&system, &b, &s, out);
            }
        }
        Ok(read)
    }

    // plumbing: the date's place in the year, from the sum the ground's snow is drawn by.
    /// A day the northern spring of `b` began on, near `at_s`, as the weather counts days: from where the world's
    /// orbit has it at that date (`orbits::year_mean_anomalies`), the sum the ground's snow and sea ice are drawn by.
    /// None where nothing places the world.
    pub(crate) fn spring_day(
        &self,
        system: &str,
        b: &sse_surface::Body,
        c: &serde_json::Value,
        w: &crate::adopt::Worlds,
        at_s: i64,
    ) -> Option<f64> {
        let u = self.universe.as_ref()?;
        let c: sse_climate::Conditions = serde_json::from_value(c.clone()).ok()?;
        let at = system.parse().ok()?;
        let ma = *crate::orbits::year_mean_anomalies(&w.facts, &at, at_s, Some(&u.seed))
            .get(&b.address)?;
        Some(
            crate::clock::weather_day(at_s) - sse_climate::ebm::year_phase_at(&c, ma) * c.year_days,
        )
    }

    pub(crate) fn survey_surface(&mut self, a: args::SurveySurface) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.survey_surface_here(a))
    }

    fn survey_surface_here(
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
            register,
            starlight,
            sea_left,
            air_left,
            steam_pa,
            ..
        }: args::SurveySurface,
    ) -> Result<Response, Response> {
        let tiles = tiles.unwrap_or_default();
        let register = register.unwrap_or(true);
        let quick = quick.unwrap_or(false);
        let limit = limit.unwrap_or(200) as usize;
        let date = crate::world_date::WorldDate::new(starlight, sea_left, air_left, steam_pa)?;
        let w = self.world_ask(fixture, system, body, at_s)?;
        let survey = survey::survey_surface(survey::Request {
            from: self.world_from(&w),
            options: options.as_ref(),
            tiles: &tiles,
            quick,
            limit,
            register,
            date,
            reference: &self.observe.reference,
        })?;
        Ok(Response::SurfaceSurveyed { survey })
    }

    pub(crate) fn survey_caves(&mut self, a: args::SurveyCaves) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.survey_caves_here(a))
    }

    fn survey_caves_here(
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
            ..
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
        let w = self.world_ask(fixture, system, body, at_s)?;
        let caves = caves::survey_caves(ask(self.world_from(&w)))?;
        Ok(Response::CavesSurveyed { caves })
    }

    pub(crate) fn read_ground_character(
        &mut self,
        a: args::ReadGroundCharacter,
    ) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.read_ground_character_here(a))
    }

    fn read_ground_character_here(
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
            ..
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
        let w = self.world_ask(fixture, system, body, at_s)?;
        let ground = ground::read(ask(self.world_from(&w)))?;
        Ok(Response::GroundRead { ground })
    }

    pub(crate) fn read_living_cover(
        &mut self,
        a: args::ReadLivingCover,
    ) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.read_living_cover_here(a))
    }

    fn read_living_cover_here(
        &mut self,
        args::ReadLivingCover {
            system,
            body,
            fixture,
            at_s,
            tiles,
            packed,
            points,
            suppose,
            starlight,
            sea_left,
            air_left,
            steam_pa,
            ..
        }: args::ReadLivingCover,
    ) -> Result<Response, Response> {
        let tiles = tiles.unwrap_or_default();
        let points = points.unwrap_or_default();
        let w = self.world_ask(fixture, system, body, at_s)?;
        // The world's own life first: most worlds have none on their land,
        // and are answered before anything is surveyed.
        let life = match &w {
            WorldAsk::System { body, .. } => Some(self.kept_life_and_record(body)?),
            WorldAsk::Fixture(_) => None,
        };
        let (life, recorded) = life.unzip();
        let recorded = recorded.unwrap_or_default();
        let chosen = match &w {
            WorldAsk::System { body, .. } => self.plants_chosen(body)?,
            WorldAsk::Fixture(_) => Default::default(),
        };
        let living = living::read(living::Ask {
            chosen,
            from: self.world_from(&w),
            life: life.as_deref(),
            recorded: &recorded,
            tiles: &tiles,
            packed: packed.unwrap_or(true),
            points: &points,
            suppose: suppose.unwrap_or(false),
            date: crate::world_date::WorldDate::new(starlight, sea_left, air_left, steam_pa)?,
        })?;
        Ok(Response::LivingRead { living })
    }

    pub(crate) fn surface_frames(&mut self, a: args::SurfaceFrames) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.surface_frames_here(a))
    }

    fn surface_frames_here(
        &mut self,
        args::SurfaceFrames {
            system,
            body,
            fixture,
            at_s,
            options,
            detail,
            frames_max,
            ..
        }: args::SurfaceFrames,
    ) -> Result<Response, Response> {
        let w = self.world_ask(fixture, system, body, at_s)?;
        let made = frames::surface_frames(
            self.world_from(&w),
            options.as_ref(),
            detail.as_deref(),
            frames_max,
        )?;
        Ok(Response::FramesMade { frames: made })
    }

    pub(crate) fn read_dams(
        &mut self,
        args::ReadDams {
            system,
            body,
            fixture,
            at_s,
            quick,
            wall,
            crest_m,
            through,
            height_m,
            freeboard_m,
            most,
            near,
            within_m,
            storm,
        }: args::ReadDams,
    ) -> Result<Response, Response> {
        let w = self.world_ask(fixture, system, body, at_s)?;
        let hidden = self.works_hidden(&w)?;
        let works = |radius_m: f64| self.works_laid_on(&w, &hidden, radius_m, false);
        let dams = dams::read(dams::Ask {
            from: self.world_from(&w),
            quick: quick.unwrap_or(false),
            wall: wall.as_deref(),
            crest_m,
            through,
            height_m: height_m.unwrap_or(dams::HEIGHT_M),
            freeboard_m: freeboard_m.unwrap_or(sse_record::groundworks::FREEBOARD_M),
            most: most.unwrap_or(6) as usize,
            near: near.as_deref(),
            within_m: within_m.unwrap_or(dams::WITHIN_M),
            storm: storm.as_ref(),
            works: &works,
        })?;
        Ok(Response::DamsRead { dams })
    }

    pub(crate) fn plan_descent(&mut self, a: args::PlanDescent) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.plan_descent_here(a))
    }

    fn plan_descent_here(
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
            deck,
            rough,
            blast,
            splash,
            ..
        }: args::PlanDescent,
    ) -> Result<Response, Response> {
        let quick = quick.unwrap_or(false);
        let flies = self.flies(&lander, at_s)?;
        let w = self.world_ask(fixture, system, body, at_s)?;
        let hidden = self.works_hidden(&w)?;
        let works = |radius_m: f64| self.works_laid_on(&w, &hidden, radius_m, true);
        let ask = |from| descent::Ask {
            from,
            options: options.as_ref(),
            quick,
            lander: &flies,
            lat_deg,
            lon_deg,
            entry: entry.as_ref(),
            deck: deck.as_ref(),
            works: &works,
            rough: rough.as_deref(),
            blast: blast.as_ref(),
            splash: splash.as_ref(),
            parked: None,
        };
        let descent = descent::plan_descent(ask(self.world_from(&w)))?;
        Ok(Response::DescentPlanned { descent })
    }

    pub(crate) fn float_craft(&mut self, a: args::FloatCraft) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.float_craft_here(a))
    }

    fn float_craft_here(&mut self, a: args::FloatCraft) -> Result<Response, Response> {
        let w = self.world_ask(a.fixture, a.system, a.body, a.at_s)?;
        let hidden = self.works_hidden(&w)?;
        let works = |radius_m: f64| self.works_laid_on(&w, &hidden, radius_m, true);
        let float = crate::afloat::float_craft(crate::afloat::Ask {
            from: self.world_from(&w),
            options: a.options.as_ref(),
            quick: a.quick.unwrap_or(false),
            hull: &a.hull,
            lat_deg: a.lat_deg,
            lon_deg: a.lon_deg,
            lean_deg: a.lean_deg,
            speed_m_s: a.speed_m_s,
            waves: a.waves.as_deref().unwrap_or(&[]),
            works: &works,
        })?;
        Ok(Response::CraftFloated { float })
    }

    pub(crate) fn plan_ascent(&mut self, a: args::PlanAscent) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.plan_ascent_here(a))
    }

    fn plan_ascent_here(
        &mut self,
        args::PlanAscent {
            system,
            body,
            fixture,
            at_s,
            options,
            quick,
            rocket,
            lat_deg,
            lon_deg,
            heading_deg,
            orbit_m,
            pad_height_m,
            afloat,
            aloft,
            ..
        }: args::PlanAscent,
    ) -> Result<Response, Response> {
        let aloft = match &aloft {
            None => None,
            Some(v) => Some(
                match v.get("height_m").and_then(serde_json::Value::as_f64) {
                    Some(h) => ascent::Aloft::At(h),
                    None => ascent::Aloft::Craft(Box::new(self.flies(v, at_s)?)),
                },
            ),
        };
        let w = self.world_ask(fixture, system, body, at_s)?;
        let hidden = self.works_hidden(&w)?;
        let works = |radius_m: f64| self.works_laid_on(&w, &hidden, radius_m, true);
        let ascent = ascent::plan_ascent(ascent::Ask {
            from: self.world_from(&w),
            options: options.as_ref(),
            quick: quick.unwrap_or(false),
            rocket: &rocket,
            lat_deg,
            lon_deg,
            heading_deg: heading_deg.unwrap_or(90.0),
            orbit_m,
            pad_height_m: pad_height_m.unwrap_or(0.0),
            afloat: afloat.unwrap_or(false),
            aloft: aloft.as_ref(),
            works: &works,
        })?;
        Ok(Response::AscentPlanned { ascent })
    }

    pub(crate) fn plan_visit(&mut self, a: args::PlanVisit) -> Result<Response, Response> {
        let visit = self.visit(a)?;
        Ok(Response::VisitPlanned { visit })
    }

    /// The sum itself, for what plans a ship's stops inside the kernel.
    pub(crate) fn visit(&mut self, a: args::PlanVisit) -> Result<serde_json::Value, Response> {
        self.on_line(a.branch.clone(), |k| k.visit_here(a))
    }

    fn visit_here(&mut self, a: args::PlanVisit) -> Result<serde_json::Value, Response> {
        let craft = self.flies(&a.craft, a.at_s)?;
        let w = self.world_ask(a.fixture, a.system, a.body, a.at_s)?;
        let hidden = self.works_hidden(&w)?;
        let works = |radius_m: f64| self.works_laid_on(&w, &hidden, radius_m, true);
        let quick = a.quick.unwrap_or(false);
        let down = |flies: &descent::Flies| {
            descent::plan_descent(descent::Ask {
                from: self.world_from(&w),
                options: a.options.as_ref(),
                quick,
                lander: flies,
                lat_deg: a.lat_deg,
                lon_deg: a.lon_deg,
                entry: None,
                deck: a.deck.as_ref(),
                works: &works,
                rough: None,
                blast: None,
                splash: None,
                parked: Some(descent::Parked { orbit_m: a.orbit_m }),
            })
        };
        let up = |rocket: &serde_json::Value, orbit_m: f64| {
            ascent::plan_ascent(ascent::Ask {
                from: self.world_from(&w),
                options: a.options.as_ref(),
                quick,
                rocket,
                lat_deg: a.lat_deg,
                lon_deg: a.lon_deg,
                heading_deg: a.heading_deg.unwrap_or(90.0),
                orbit_m: Some(orbit_m),
                pad_height_m: a.deck.as_ref().map_or(0.0, |d| d.height_m),
                afloat: false,
                aloft: None,
                works: &works,
            })
        };
        crate::visit::plan_visit(crate::visit::Ask {
            craft,
            propellant_kg: a.propellant_kg,
            cargo_down_kg: a.cargo_down_kg.unwrap_or(0.0),
            cargo_up_kg: a.cargo_up_kg.unwrap_or(0.0),
            refuel_kg: a.refuel_kg.unwrap_or(0.0),
            up: a.up,
            fly_down: &down,
            fly_up: &up,
        })
    }

    pub(crate) fn plan_hop(&mut self, a: args::PlanHop) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.plan_hop_here(a))
    }

    fn plan_hop_here(
        &mut self,
        args::PlanHop {
            system,
            body,
            fixture,
            at_s,
            options,
            quick,
            craft,
            burn,
            land,
            least_thrust,
            arms,
            cargo_kg,
            propellant_kg,
            lat_deg,
            lon_deg,
            to_lat_deg,
            to_lon_deg,
            start,
            reserve,
            back_cargo_kg,
            ..
        }: args::PlanHop,
    ) -> Result<Response, Response> {
        let to = match (to_lat_deg, to_lon_deg) {
            (Some(lat), Some(lon)) => Some((lat, lon)),
            (None, None) => None,
            _ => {
                return Err(err(
                    "bad_request",
                    "a place to go to has both to_lat_deg and to_lon_deg",
                ))
            }
        };
        let w = self.world_ask(fixture, system, body, at_s)?;
        let hidden = self.works_hidden(&w)?;
        let works = |radius_m: f64| self.works_laid_on(&w, &hidden, radius_m, true);
        let hop = hop::plan_hop(hop::Ask {
            from: self.world_from(&w),
            options: options.as_ref(),
            quick: quick.unwrap_or(false),
            craft: &craft,
            burn,
            land,
            least_thrust,
            arms,
            cargo_kg: cargo_kg.unwrap_or(0.0),
            propellant_kg,
            lat_deg,
            lon_deg,
            to,
            start: start.as_ref(),
            reserve,
            back_cargo_kg,
            works: &works,
        })?;
        Ok(Response::HopPlanned { hop })
    }

    pub(crate) fn life_view(&mut self, a: args::LifeView) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.life_view_here(a))
    }

    fn life_view_here(
        &mut self,
        args::LifeView { body, fixture, .. }: args::LifeView,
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
