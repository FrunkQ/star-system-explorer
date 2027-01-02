//! Systems and worlds as resolved: scenes, formation, classes, orbits, matter and set dressing.

use crate::protocol::args;
use crate::*;

impl Kernel {
    pub(crate) fn scene(
        &mut self,
        args::Scene {
            audience,
            scope,
            data_view,
            at_s,
            observe,
        }: args::Scene,
    ) -> Result<Response, Response> {
        self.scene_op(audience, scope, data_view, at_s, observe)
    }

    pub(crate) fn systems(&mut self) -> Result<Response, Response> {
        let u = self.universe()?;
        Ok(Response::SystemsListed {
            systems: adopt::systems_of(&u.chronicle, &u.root),
        })
    }

    /// CT4: nothing kept outlives this. A kept result is filed under the
    /// hash of what it was worked out from, never under a world, so it is
    /// all of them or none.
    pub(crate) fn redo_world(
        &mut self,
        args::RedoWorld { world }: args::RedoWorld,
    ) -> Result<Response, Response> {
        in_universe(&self.universe()?.root, &world)?;
        let dropped = self.kept.len() as u32;
        self.kept.clear();
        Ok(Response::WorldRedone { world, dropped })
    }

    pub(crate) fn resolved_system(
        &mut self,
        args::ResolvedSystem {
            system,
            at_s,
            tiles,
            branch,
            tiles_only,
            packed,
            core_steps,
            picture_keys,
        }: args::ResolvedSystem,
    ) -> Result<Response, Response> {
        self.resolved_system_tiles(
            system,
            at_s,
            tiles,
            branch,
            adopt::TileAsk {
                only: tiles_only.unwrap_or(false),
                packed: packed.unwrap_or(false),
                core_steps: core_steps.unwrap_or(false),
                picture_keys: picture_keys.unwrap_or(false),
            },
        )
    }

    pub(crate) fn body_result(
        &mut self,
        args::BodyResult {
            system,
            body,
            key,
            branch,
        }: args::BodyResult,
    ) -> Result<Response, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let value = self.on_system_line(&system, branch.as_deref(), |ch, seed, run| {
            adopt::body_result(ch, seed, &a, &body, &key, run)
        })?;
        Ok(Response::BodyResult { body, key, value })
    }

    pub(crate) fn run_formation(
        &mut self,
        args::RunFormation {
            seed,
            system,
            block,
            birth,
            now_gyr,
            envelope,
            inherit_pins,
            mut star_pins,
            pins,
            from_star,
        }: args::RunFormation,
    ) -> Result<Response, Response> {
        let (system, birth, now_gyr) = match from_star {
            Some(a) => {
                if birth.is_some() || envelope.is_some() {
                    return Err(err(
                        "bad_request",
                        "from_star gives the birth: not with birth or envelope",
                    ));
                }
                let (b, now, own) = self.star_birth(&a)?;
                star_pins = star_pins.or(Some(own));
                (Some(a), Some(b), now_gyr.or(Some(now)))
            }
            None => (system, birth, now_gyr),
        };
        systems::run_formation(systems::FormArgs {
            seed,
            system,
            block,
            birth,
            now_gyr,
            envelope,
            inherit_pins,
            star_pins,
            pins,
        })
    }

    pub(crate) fn formation_record(
        &mut self,
        args::FormationRecord { system }: args::FormationRecord,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        formation_record::formation_record(&u.chronicle, &u.root, &system)
    }

    pub(crate) fn lab_giants(
        &mut self,
        args::LabGiants {
            base,
            base_age_myr,
            cells,
        }: args::LabGiants,
    ) -> Result<Response, Response> {
        lab_giant::lab_giants(base, base_age_myr, cells)
    }

    pub(crate) fn elements_in(
        &mut self,
        args::ElementsIn {
            address,
            semi_major_axis_m,
            eccentricity,
            inclination_rad,
            ascending_node_rad,
            argument_of_periapsis_rad,
            mean_anomaly_at_epoch_rad,
            measured_from,
            centred_on,
            host,
            mass_kg,
            true_on_s,
        }: args::ElementsIn,
    ) -> Result<Response, Response> {
        let num = |v: &serde_json::Value, k: &str| v.get(k).and_then(|x| x.as_f64());
        let host_plane = measured_from.as_ref().and_then(|v| v.as_str()) == Some("host");
        let frame = match &measured_from {
            None => None,
            Some(serde_json::Value::String(_)) if host_plane => None,
            Some(serde_json::Value::String(s)) if s == "system" => None,
            Some(v @ serde_json::Value::Object(_)) => {
                let (Some(lon), Some(lat)) = (num(v, "pole_lon_rad"), num(v, "pole_lat_rad"))
                else {
                    return Err(err(
                        "bad_request",
                        "measured_from needs pole_lon_rad and pole_lat_rad",
                    ));
                };
                Some(conventions::plane(
                    lon,
                    lat,
                    num(v, "zero_lon_rad").unwrap_or(0.0),
                )?)
            }
            Some(other) => {
                return Err(err(
                    "bad_request",
                    format!("measured_from: \"system\", \"host\" or a plane's pole, not {other}"),
                ))
            }
        };
        let u = self.universe()?;
        let a = in_universe(&u.root, &address)?;
        // A moon's elements are kept on the plane its orbit keeps to.
        let kept_to = if host_plane {
            None
        } else {
            let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
            let row = st.facts.get(&a);
            let round = match &host {
                Some(h) => Some(in_universe(&u.root, h)?),
                None => sse_core::body::host_of(&a, row),
            };
            round.and_then(|h| {
                orbits::planes::pole_for(&st.facts, &u.root, &h, &a, semi_major_axis_m, &u.seed)
            })
        };
        let shared = match centred_on.as_deref().unwrap_or("parent") {
            "parent" => None,
            "shared" => {
                let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                let row = st.facts.get(&a);
                let host = host
                            .or_else(|| {
                                row.and_then(|r| r.get("orbit.host"))
                                    .and_then(|v| match v {
                                        Value::Text(t) => Some(t.clone()),
                                        _ => None,
                                    })
                            })
                            .ok_or_else(|| err("bad_request", "centred on the shared centre needs the host (host, or orbit.host in the record)"))?;
                let h = in_universe(&u.root, &host)?;
                let mass_of = |x: &Address| match st.facts.get(x).and_then(|r| r.get("body.mass")) {
                    Some(Value::Float(f)) => Some(*f),
                    Some(Value::Int(i)) => Some(*i as f64),
                    _ => None,
                };
                let hm = mass_of(&h)
                    .ok_or_else(|| err("bad_request", format!("{h} has no mass in the record")))?;
                let own = mass_kg
                    .or_else(|| mass_of(&a))
                    .ok_or_else(|| err("bad_request", format!("{a} has no mass: give mass_kg")))?;
                Some((hm, own))
            }
            other => {
                return Err(err(
                    "bad_request",
                    format!("centred_on: parent or shared, not {other:?}"),
                ))
            }
        };
        if semi_major_axis_m.is_nan()
            || semi_major_axis_m <= 0.0
            || !(0.0..1.0).contains(&eccentricity)
        {
            return Err(err("bad_request", "an orbit needs a > 0 and 0 <= e < 1"));
        }
        Ok(Response::ElementsConverted {
            address: a.to_string(),
            elements: conventions::convert(
                &a.to_string(),
                conventions::Typed {
                    a_m: semi_major_axis_m,
                    e: eccentricity,
                    i: inclination_rad,
                    node: ascending_node_rad,
                    peri: argument_of_periapsis_rad,
                    mean_anomaly: mean_anomaly_at_epoch_rad,
                },
                frame,
                kept_to,
                shared,
                true_on_s,
            ),
        })
    }

    pub(crate) fn expects(
        &mut self,
        args::Expects {
            system,
            address,
            fields,
            at_s,
        }: args::Expects,
    ) -> Result<Response, Response> {
        sweep::expects(self, system, address, fields, at_s)
    }

    pub(crate) fn survey_planets(
        &mut self,
        args::SurveyPlanets { survey }: args::SurveyPlanets,
    ) -> Result<Response, Response> {
        systems::survey_planets(survey)
    }

    pub(crate) fn describe_star(
        &mut self,
        args::DescribeStar {
            mass_msun,
            age_yr,
            feh,
        }: args::DescribeStar,
    ) -> Result<Response, Response> {
        let d = sse_formation::describe::describe(mass_msun, age_yr, feh.unwrap_or(0.0))
            .map_err(|e| err("bad_star", e.0))?;
        Ok(Response::StarDescribed {
            star: serde_json::to_value(d).expect("plain data"),
        })
    }

    pub(crate) fn star_zones(
        &mut self,
        args::StarZones {
            luminosity_w,
            teff_k,
            offered,
        }: args::StarZones,
    ) -> Result<Response, Response> {
        let settings = zones::settings(self.water_zone.as_ref().or(offered.as_ref()))
            .map_err(|e| err("bad_pack", e))?;
        Ok(Response::ZonesRead {
            zones: zones::star_zones(luminosity_w, teff_k, settings.as_ref())
                .map_err(|e| err("bad_star", e))?,
        })
    }

    pub(crate) fn orbit_stability(
        &mut self,
        args::OrbitStability {
            system,
            bodies,
            add,
            at_s,
        }: args::OrbitStability,
    ) -> Result<Response, Response> {
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let mut facts = match &bodies {
            Some(b) => orbits::inline_facts(b)?,
            None => {
                let sets = self.sets_for_orbits(&a, at_s.unwrap_or(i64::MAX))?;
                let u = self.universe()?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                let mut st = u
                    .chronicle
                    .state_at(UniverseTime::seconds(at_s.unwrap_or(i64::MAX)));
                withdraw::drop_withdrawn(&mut st.facts);
                world_chains::lay_over(&mut st.facts, &sets);
                st.facts
                    .iter()
                    .filter(|(x, _)| a.contains(x))
                    .map(|(x, r)| (x.clone(), r.clone()))
                    .collect()
            }
        };
        let mut focus = vec![];
        if let Some(extra) = &add {
            for (x, row) in orbits::inline_facts(extra)? {
                focus.push(x.to_string());
                facts.entry(x).or_default().extend(row);
            }
        }
        let (checks, unchecked) = stability::checks(&facts, &a);
        let hosts: Vec<String> = checks
            .iter()
            .filter(|c| c.bodies.iter().any(|b| focus.contains(b)))
            .map(|c| c.around.clone())
            .collect();
        let checks = stability::concerning(checks, &focus, &hosts);
        let unchecked: Vec<_> = unchecked
            .into_iter()
            .filter(|u| focus.is_empty() || u.bodies.iter().any(|b| focus.contains(b)))
            .collect();
        let worst = checks.iter().map(|c| c.level).max().unwrap_or(0);
        Ok(Response::OrbitStabilityIs {
            system,
            verdict: stability::verdict_word(worst).into(),
            checks: checks
                .iter()
                .map(|c| serde_json::to_value(c).unwrap_or_default())
                .collect(),
            unchecked: unchecked
                .iter()
                .map(|c| serde_json::to_value(c).unwrap_or_default())
                .collect(),
        })
    }

    /// CT3: what the campaign's own chains set of the facts a path is worked
    /// out from. Places are asked for at every frame, so nothing is worked
    /// out where no chain sets one.
    fn sets_for_orbits(
        &mut self,
        system: &Address,
        at_s: i64,
    ) -> Result<world_chains::Sets, Response> {
        let moves = |f: &str| f == "body.mass" || f.starts_with("orbit.");
        if !world_chains::sets_any(moves) {
            return Ok(world_chains::Sets::new());
        }
        self.sets_around(system, at_s)
    }

    pub(crate) fn orbits_at(
        &mut self,
        args::OrbitsAt {
            system,
            at_s,
            bodies,
            also,
            audience,
        }: args::OrbitsAt,
    ) -> Result<Response, Response> {
        if at_s.is_empty() || at_s.len() > orbits::MAX_TIMES {
            return Err(err(
                "bad_request",
                format!("at_s needs 1 to {} times", orbits::MAX_TIMES),
            ));
        }
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let (mut facts, seed) = match &bodies {
            Some(b) => (
                orbits::inline_facts(b)?,
                self.universe.as_ref().map(|u| u.seed),
            ),
            None => {
                let sets = self.sets_for_orbits(&a, i64::MAX)?;
                let u = self.universe()?;
                if !u.root.contains(&a) {
                    return Err(err(
                        "bad_address",
                        format!("{a} is not in universe {}", u.root),
                    ));
                }
                let mut st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
                world_chains::lay_over(&mut st.facts, &sets);
                let f: BTreeMap<Address, BTreeMap<String, Value>> = st
                    .facts
                    .iter()
                    .filter(|(x, _)| a.contains(x))
                    .map(|(x, r)| (x.clone(), r.clone()))
                    .collect();
                (f, Some(u.seed))
            }
        };
        // Bodies nobody has kept yet go round with those on record, for this reading only.
        for (x, row) in orbits::inline_facts(also.as_deref().unwrap_or_default())? {
            facts.entry(x).or_insert(row);
        }
        // An audience is told of the orbits it knows, worked out from the things it knows of and nothing else: what is
        // left out is not named, counted or missed. A world whose orbit is not yet scanned pulls on nothing here, or
        // its star's sway would say where it is.
        let known = match audience.as_deref().filter(|w| *w != "gm") {
            Some(who) => {
                let all = self.shown_to(who, &system, |_| true)?;
                let orbits = self.shown_to(who, &system, |x| {
                    x["facts"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .any(|f| f["field"] == "orbit.semi_major_axis" && !f["value"].is_null())
                })?;
                facts.retain(|x, _| *x == a || all.contains(&x.to_string()));
                for (x, f) in facts.iter_mut() {
                    if !orbits.contains(&x.to_string()) {
                        f.remove("orbit.semi_major_axis");
                    }
                }
                Some(orbits)
            }
            None => None,
        };
        let mut placed = orbits::orbits_at(&facts, &a, &at_s, seed.as_ref());
        if let Some(k) = known {
            placed.retain(|p| p.placed && k.contains(&p.address));
        }
        Ok(Response::OrbitsPlaced {
            system,
            bodies: placed
                .iter()
                .map(|p| serde_json::to_value(p).expect("plain data"))
                .collect(),
        })
    }

    pub(crate) fn phase_at(
        &mut self,
        args::PhaseAt {
            substance,
            p_pa,
            t_k,
        }: args::PhaseAt,
    ) -> Result<Response, Response> {
        let at = self
            .observe
            .reference
            .phase_at(&substance, p_pa, t_k)
            .map_err(|e| err("no_phase", e))?;
        Ok(Response::Matter {
            value: serde_json::to_value(at).expect("plain data"),
        })
    }

    pub(crate) fn read_world_stack(
        &mut self,
        a: args::ReadWorldStack,
    ) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.read_world_stack_here(a))
    }

    fn read_world_stack_here(
        &mut self,
        args::ReadWorldStack { body, stack, .. }: args::ReadWorldStack,
    ) -> Result<Response, Response> {
        systems::read_world_stack(self, body.as_deref(), stack)
    }

    /// `read_matter` (MP1): one row of the master data sheet with its
    /// sources and packs, or each table's ids.
    pub(crate) fn read_matter(
        &self,
        args::ReadMatter { table, id }: args::ReadMatter,
    ) -> Result<Response, Response> {
        let table: Option<&str> = table.as_deref();
        let id: Option<&str> = id.as_deref();
        let r = &self.observe.reference;
        let mut value = match (table, id) {
            (Some(t), Some(i)) => r.describe(t, i).ok_or_else(|| {
                err(
                    "no_row",
                    format!("no row {i} in the master data sheet's {t} table"),
                )
            })?,
            (None, Some(i)) => sse_reference::TABLES
                .iter()
                .find_map(|t| r.describe(t, i))
                .ok_or_else(|| {
                    err(
                        "no_row",
                        format!("no row {i} in any table of the master data sheet"),
                    )
                })?,
            (t, None) => {
                if let Some(t) = t {
                    if !sse_reference::TABLES.contains(&t) && t != "sources" && t != "origin_legend"
                    {
                        return Err(err(
                            "no_table",
                            format!(
                                "the master data sheet has no table {t} (tables: {}, sources, origin_legend)",
                                sse_reference::TABLES.join(", ")
                            ),
                        ));
                    }
                }
                r.listing(t)
            }
        };
        if let (Some(t), Some(i)) = (
            value
                .get("table")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            value.get("id").and_then(|v| v.as_str()).map(str::to_string),
        ) {
            value["used_by"] = serde_json::Value::Array(self.used_by(&format!("{t}/{i}")));
        }
        Ok(Response::Matter { value })
    }

    /// `dressing` (TG12): the candidates and orphans under `scope`.
    pub(crate) fn dressing(
        &self,
        args::Dressing { scope, at_s }: args::Dressing,
    ) -> Result<Response, Response> {
        let scope: &str = &scope;
        let at_s: i64 = at_s.unwrap_or(i64::MAX);
        let (state, tags) = self.tagged_state(at_s)?;
        let u = self.universe.as_ref().expect("checked");
        let scope_a = in_universe(&u.root, scope)?;
        Ok(Response::Dressed {
            scope: scope_a.to_string(),
            candidates: dressing::candidates(
                &self.observe.dressing,
                &self.observe.templates,
                &state,
                &tags,
                &u.seed,
                &scope_a,
                at_s,
            ),
            orphans: dressing::orphans(&self.observe.dressing, &u.chronicle, &state, &scope_a),
        })
    }

    /// `adopt_dressing` (TG12): make the candidate an authored object.
    pub(crate) fn adopt_dressing(
        &mut self,
        args::AdoptDressing {
            candidate,
            name,
            known,
            at_s,
        }: args::AdoptDressing,
    ) -> Result<Response, Response> {
        let id: &str = &candidate;
        let name: Option<&str> = name.as_deref();
        let (world, rule) = self.live_candidate(id, at_s)?;
        let (pack, r) = self.observe.dressing.get(&rule).cloned().expect("live");
        let t = self
            .observe
            .templates
            .get(&r.place)
            .cloned()
            .expect("checked at load");
        let mut t = dressing::adopt_template(&t, &pack, &r, id);
        if let Some((f, v)) = self.starts_known(known.as_deref())? {
            t.doc.facts.insert(f, v.into());
        }
        let reg = self.observe.record.clone();
        let u = self.universe()?;
        let (c, _) = sse_trigger::templates::create(
            &mut u.chronicle,
            &mut u.record,
            &reg,
            &u.root,
            &t,
            &world,
            None,
            name,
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

    /// `hold_dressing` (TG12): hold a candidate off its world, or let it back.
    pub(crate) fn hold_dressing(
        &mut self,
        args::HoldDressing { candidate, held }: args::HoldDressing,
    ) -> Result<Response, Response> {
        let id: &str = &candidate;
        let held: bool = held.unwrap_or(true);
        let (world, rule, n) = dressing::parse_candidate(id)
            .ok_or_else(|| err("bad_candidate", format!("{id:?} is not a candidate id")))?;
        if self.observe.dressing.get(&rule).is_none() {
            return Err(err(
                "no_candidate",
                format!("no dressing rule {rule} in the stack"),
            ));
        }
        let u = self.universe()?;
        let world = in_universe(&u.root, &world.to_string())?;
        let mut f = BTreeMap::new();
        f.insert(
            format!("{}{rule}#{n}", dressing::HELD_PREFIX),
            Value::Bool(held),
        );
        let e = clock::timeless_set(
            &u.record,
            &world,
            f,
            Evidence::Authored,
            vec![],
            "dressing.hold",
            Publisher::new("gm", "dressing", "1"),
        )
        .map_err(|e| err("bad_event", e))?;
        let id_hash = u
            .record
            .append(e)
            .map_err(|e| err("chronicle", format!("{e}")))?;
        Ok(Response::DressingHeld {
            candidate: id.to_string(),
            held,
            event_id: id_hash.hex(),
        })
    }

    /// The `sift` op: the stack's sifters over the campaign, or over one
    /// audience's scene.
    /// `classify_preview`: label the campaign's bodies with a candidate
    /// stack's atlas, loading and writing nothing.
    /// `class_sample` (see the request). The sample's inputs are the class
    /// example's facts whose field starts with one of `SAMPLE_INPUTS`.
    pub(crate) fn class_sample(
        &mut self,
        args::ClassSample { packs, classes }: args::ClassSample,
    ) -> Result<Response, Response> {
        const SAMPLE_INPUTS: [&str; 10] = [
            "body.kind",
            "body.mass",
            "body.radius",
            "body.rotation_period",
            "body.obliquity",
            "makeup.",
            "orbit.semi_major_axis",
            "orbit.eccentricity",
            "atmosphere.surface_pressure",
            "atmosphere.main",
        ];
        // The sample sun and its year from the sheet in force.
        let sheet = |id: &str| {
            sse_physics::constant_or_shipped(id).unwrap_or_else(|| panic!("the data sheet's {id}"))
        };
        if classes.is_empty() || classes.len() > 128 {
            return Err(err("bad_request", "classes: 1 to 128 class ids"));
        }
        let mut ms = Vec::new();
        for (i, p) in packs.iter().enumerate() {
            ms.push(
                sse_pack::PackManifest::from_value(p)
                    .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
            );
        }
        let atlas = sse_sift::load(&ms)
            .map_err(|es| err("bad_stack", es.join("; ")))?
            .atlas;
        let root = self.universe()?.root.clone();
        let branch = match self.dispatch(Request::Branch {
            label: "class samples".into(),
        })? {
            Response::BranchOpened { branch } => branch,
            other => return Err(other),
        };
        let mut samples = vec![];
        let mut refused = vec![];
        for (n, id) in classes.iter().enumerate() {
            let Some(class) = atlas.classes.iter().find(|c| &c.id == id) else {
                refused.push(
                    serde_json::json!({"class": id, "why": "no class with this id in the atlas"}),
                );
                continue;
            };
            // A star class is drawn from the life line (describe_star with the
            // class's sample star), not placed as a world.
            if class.scheme == "star" {
                refused.push(serde_json::json!({"class": id, "why": "a star class: draw it with describe_star from its first example's star.sample_mass_msun, star.sample_age_yr and star.sample_feh"}));
                continue;
            }
            let best = class
                .examples
                .iter()
                .filter(|e| e.expect == sse_sift::classify::Expect::In)
                .map(|e| {
                    let s = sse_sift::Subject::new(e.values.clone());
                    let fit = atlas.fit(id, &s).map_or(0.0, |f| f.fit);
                    (fit, atlas.centrality(id, &s), e)
                })
                .fold(
                    None::<(f64, f64, &sse_sift::classify::Example)>,
                    |b, x| match b {
                        Some(b) if (b.0, b.1) >= (x.0, x.1) => Some(b),
                        _ => Some(x),
                    },
                );
            let Some((_, _, ex)) = best else {
                refused.push(serde_json::json!({"class": id, "why": "the class has no in example to sample"}));
                continue;
            };
            // The branch and class in the address: a surface cache keyed by
            // address never hands one call's world to another (renderer
            // thread, 25 Nov).
            let key = sse_core::ContentHash::of_bytes(format!("{branch}/{id}").as_bytes()).hex();
            let system = format!("{root}/sys:class-sample-{n}-{}", &key[..8]);
            let star = format!("{system}/star:0");
            let body = format!("{system}/body:0");
            let mut edits: Vec<(String, String, serde_json::Value)> = vec![
                (star.clone(), "name".into(), serde_json::json!("Sample sun")),
                (star.clone(), "body.kind".into(), serde_json::json!("star")),
                (
                    star.clone(),
                    "body.mass".into(),
                    serde_json::json!(sheet("M_sun")),
                ),
                (
                    star.clone(),
                    "body.radius".into(),
                    serde_json::json!(sheet("R_sun")),
                ),
                (
                    star.clone(),
                    "star.luminosity".into(),
                    serde_json::json!(sheet("L_sun")),
                ),
                (
                    star.clone(),
                    "star.effective_temperature".into(),
                    serde_json::json!(sheet("T_sun")),
                ),
                (
                    body.clone(),
                    "name".into(),
                    serde_json::json!(format!("{} sample", ex.name)),
                ),
            ];
            let num_of = |k: &str| match ex.values.get(k) {
                Some(Value::Float(x)) => Some(*x),
                Some(Value::Int(x)) => Some(*x as f64),
                _ => None,
            };
            // The system's age: the example's, else the Sun's.
            let age_s = num_of("system.age")
                .filter(|a| *a > 0.0)
                .unwrap_or(4.6e9 * sheet("yr_julian"));
            edits.push((
                system.clone(),
                "system.age".into(),
                serde_json::json!(age_s),
            ));
            edits.push((body.clone(), "orbit.host".into(), serde_json::json!(star)));
            // An example with no orbit sits where a Sun warms a fast
            // rotating black body to the example's equilibrium temperature
            // (the bare-world block in force asked backwards, BE6), else at
            // 1 AU.
            if num_of("orbit.semi_major_axis").is_none() {
                let a_m = num_of("planet.equilibrium_temperature")
                    .filter(|t| *t > 0.0)
                    .map_or(sheet("au"), |t| {
                        sse_physics::warmth::distance_for_k(t, sse_physics::warmth::l_sun_w(), 0.0)
                    });
                edits.push((
                    body.clone(),
                    "orbit.semi_major_axis".into(),
                    serde_json::json!(a_m),
                ));
            }
            for (f, v) in &ex.values {
                if SAMPLE_INPUTS.iter().any(|p| f.starts_with(p)) {
                    let j =
                        serde_json::to_value(v).map_err(|e| err("bad_value", format!("{e}")))?;
                    edits.push((body.clone(), f.clone(), j));
                }
            }
            for (address, field, value) in edits {
                self.dispatch(Request::BranchSet {
                    branch: branch.clone(),
                    edit: crate::protocol::AuthoredEdit {
                        address,
                        field,
                        value,
                        occurred_at_s: 0,
                        impossible: false,
                    },
                })?;
            }
            let (facts, surfaces) =
                match self.resolved_system_op(system.clone(), None, None, Some(branch.clone()))? {
                    Response::SystemResolved {
                        facts, surfaces, ..
                    } => (facts, surfaces),
                    other => return Err(other),
                };
            let surface = surfaces.iter().any(|s| s["address"] == body.as_str());
            let f = &facts[&body];
            let mut resolved = BTreeMap::new();
            for (k, v) in f.as_object().into_iter().flatten() {
                if let Ok(v) = json_to_value(v) {
                    resolved.insert(k.clone(), v);
                }
            }
            let on_world = atlas.fit(id, &sse_sift::Subject::new(resolved));
            let fit = on_world.as_ref().map_or(0.0, |f| f.fit);
            // What holds the sample's fit down: the axis, and whether the
            // campaign has no value for it yet (a fact not published on
            // the world) or one outside the class's bands.
            let limiting = on_world
                .and_then(|f| f.limiting)
                .filter(|l| l.fit < 1.0)
                .map(|l| {
                    serde_json::json!({
                        "axis": l.axis,
                        "why": if l.value.is_none() { "not published on the world yet" } else { "outside the class's bands" },
                    })
                });
            let example_fit = atlas
                .fit(id, &sse_sift::Subject::new(ex.values.clone()))
                .map_or(0.0, |f| f.fit);
            let num = |k: &str| f[k].as_f64();
            let rings = ex
                .values
                .get("rings")
                .is_some_and(|v| *v == Value::Bool(true))
                || ex
                    .values
                    .get("has_ring_child")
                    .and_then(|v| match v {
                        Value::Float(x) => Some(*x),
                        Value::Int(x) => Some(*x as f64),
                        _ => None,
                    })
                    .is_some_and(|x| x > 0.0);
            samples.push(serde_json::json!({
                "class": id,
                "scheme": class.scheme,
                "example": ex.name,
                "system": system,
                "body": body,
                "radius_m": num("body.radius"),
                "tilt_rad": num("body.obliquity"),
                "day_s": num("body.rotation_period"),
                "rings": rings,
                "fit": fit,
                "example_fit": example_fit,
                "limiting": limiting,
                "surface": surface,
            }));
        }
        Ok(Response::ClassSampled {
            branch,
            atlas_hash: atlas.content_hash().hex(),
            samples,
            refused,
        })
    }

    pub(crate) fn classify_preview(
        &mut self,
        args::ClassifyPreview {
            packs,
            scheme,
            scope,
            at_s,
        }: args::ClassifyPreview,
    ) -> Result<Response, Response> {
        let mut ms = Vec::new();
        for (i, p) in packs.iter().enumerate() {
            ms.push(
                sse_pack::PackManifest::from_value(p)
                    .map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
            );
        }
        let atlas = sse_sift::load(&ms)
            .map_err(|es| err("bad_stack", es.join("; ")))?
            .atlas;
        if !atlas.schemes.contains_key(&scheme) && !atlas.classes.iter().any(|c| c.scheme == scheme)
        {
            return Err(err(
                "unknown_scheme",
                format!("no pack in the candidate stack provides scheme {scheme}"),
            ));
        }
        let u = self.universe()?;
        let scope = match scope {
            Some(a) => in_universe(&u.root, &a)?,
            None => u.root.clone(),
        };
        let now = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let mut state = u.chronicle.state_at(now);
        for (a, f) in u.record.state_at(now).facts {
            state.facts.entry(a).or_default().extend(f);
        }
        let mut bodies = vec![];
        let mut unclassified = 0;
        for (a, f) in &state.facts {
            if !scope.contains(a) || !(f.contains_key("body.kind") || f.contains_key("body.mass")) {
                continue;
            }
            let subject = sse_sift::Subject {
                address: Some(a.clone()),
                facts: f.clone(),
                parent: a
                    .parent()
                    .and_then(|p| state.facts.get(&p).cloned())
                    .unwrap_or_default(),
                now_s: now.s,
                ..Default::default()
            };
            let l = atlas.label(&scheme, &subject, None);
            if l.base.is_none() {
                unclassified += 1;
            }
            bodies.push(serde_json::json!({
                "address": a.to_string(),
                "base": l.base,
                "fit": l.fit,
                "modifiers": l.modifiers,
            }));
        }
        let failing_examples = atlas
            .check_examples()
            .into_iter()
            .filter(|m| {
                atlas
                    .classes
                    .iter()
                    .any(|c| c.scheme == scheme && m.starts_with(&format!("{}: ", c.id)))
            })
            .collect();
        Ok(Response::ClassifyPreviewed {
            scheme,
            atlas_hash: atlas.content_hash().hex(),
            at_s,
            bodies,
            unclassified,
            failing_examples,
        })
    }

    pub(crate) fn sift(
        &mut self,
        args::Sift {
            sifters,
            audience,
            scope,
            at_s,
        }: args::Sift,
    ) -> Result<Response, Response> {
        let ids: Option<Vec<serde_json::Value>> = sifters;
        let at_s: i64 = at_s.unwrap_or(i64::MAX);
        use sse_sift::TagState;
        // Names pick stack sifters (none named: all of them); objects are inline.
        let mut named = Vec::new();
        let mut inline = Vec::new();
        for v in ids.unwrap_or_default() {
            match v {
                serde_json::Value::String(id) => {
                    let s = self
                        .observe
                        .sifters
                        .iter()
                        .find(|s| s.id == id)
                        .ok_or_else(|| {
                            err(
                                "unknown_sifter",
                                format!("no pack in the stack provides sifter {id}"),
                            )
                        })?;
                    named.push(s.clone());
                }
                v => inline.push(
                    serde_json::from_value::<sse_sift::Sifter>(v)
                        .map_err(|e| err("bad_sifter", format!("sifter: {e}")))?,
                ),
            }
        }
        let sifters: Vec<sse_sift::Sifter> = if named.is_empty() {
            self.observe.sifters.iter().cloned().chain(inline).collect()
        } else {
            named.into_iter().chain(inline).collect()
        };
        let root = self
            .universe
            .as_ref()
            .ok_or_else(|| err("no_universe", "open a universe first"))?
            .root
            .clone();
        let scope = match scope {
            None => root.clone(),
            Some(s) => in_universe(&root, &s)?,
        };
        let now = UniverseTime::seconds(at_s);
        let tag_state = |tag: &str, rule: &str| TagState {
            tag: tag.to_string(),
            rule: rule.to_string(),
            evidence: Vec::new(),
        };
        let gm = audience
            .as_deref()
            .is_none_or(|a| a == sse_observe::scene::GM);
        let mut skipped = Vec::new();
        let sifters_run: Vec<String> = sifters.iter().map(|s| s.id.clone()).collect();
        let hits = if gm {
            let u = self.universe.as_ref().expect("checked");
            let mut state = u.chronicle.state_at(now);
            for (a, f) in u.record.state_at(now).facts {
                state.facts.entry(a).or_default().extend(f);
            }
            // Tags as the scene sees them: rule tags (with their evidence) plus
            // the GM's `tag.*` facts, with the fact itself as evidence.
            let said = self.flow_tags(at_s);
            let mut tags: BTreeMap<Address, BTreeMap<String, TagState>> = BTreeMap::new();
            for (a, f) in &state.facts {
                let subject = sse_sift::Subject {
                    address: Some(a.clone()),
                    facts: f.clone(),
                    parent: a
                        .parent()
                        .and_then(|p| state.facts.get(&p).cloned())
                        .unwrap_or_default(),
                    now_s: at_s,
                    ..Default::default()
                };
                // TG3: the GM's `tag.x = true` forces a tag on (with the
                // authored mark), `false` holds a rule's tag off.
                let t = crate::flow_tags::tags_on(
                    &self.observe.rules,
                    &subject,
                    &sse_sift::authored_tags(f),
                    Some(&u.seed),
                    said.get(&a.to_string()),
                );
                if !t.is_empty() {
                    tags.insert(a.clone(), t);
                }
            }
            let clouds = BTreeMap::new();
            let w = sse_sift::World {
                state: &state,
                chronicle: Some(&u.chronicle),
                tags: &tags,
                clouds: &clouds,
                now,
            };
            sse_sift::sift(&sifters, &w, &scope)
        } else {
            let audience = audience.clone().expect("not the GM");
            let scene =
                match self.scene_op(audience.clone(), scope.to_string(), None, at_s, None)? {
                    Response::Scene { scene, .. } => scene,
                    other => return Err(other),
                };
            let scene: sse_observe::scene::Scene =
                serde_json::from_value(scene).expect("scenes round-trip");
            let mut state = sse_chronicle::State::default();
            let mut tags: BTreeMap<Address, BTreeMap<String, TagState>> = BTreeMap::new();
            for sub in &scene.subjects {
                let f = state.facts.entry(sub.address.clone()).or_default();
                for x in &sub.facts {
                    if let (Some(v), None) = (&x.value, &x.placeholder) {
                        f.insert(x.field.clone(), v.clone());
                    }
                }
                for t in &sub.tags {
                    tags.entry(sub.address.clone())
                        .or_default()
                        .insert(t.clone(), tag_state(t, "shown"));
                }
            }
            let run: Vec<sse_sift::Sifter> = sifters
                .into_iter()
                .filter(|s| {
                    let facts = matches!(s.pattern, sse_sift::Pattern::Facts { .. });
                    if !facts {
                        skipped.push(s.id.clone());
                    }
                    facts
                })
                .collect();
            let clouds = BTreeMap::new();
            let w = sse_sift::World {
                state: &state,
                chronicle: None,
                tags: &tags,
                clouds: &clouds,
                now,
            };
            sse_sift::sift(&run, &w, &scope)
        };
        Ok(Response::Sifted {
            scope: scope.to_string(),
            sifters: sifters_run
                .into_iter()
                .filter(|id| !skipped.contains(id))
                .collect(),
            hits: serde_json::to_value(hits).expect("hits are plain data"),
            audience: if gm { None } else { audience },
            skipped,
        })
    }
}
