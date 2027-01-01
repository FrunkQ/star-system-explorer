//! Small bodies and rings.

use crate::protocol::args;
use crate::*;

/// How long the galaxy's share of a system's sky holds good, seconds.
const SKY_S: i64 = 1000 * sse_core::quantity::consts::JULIAN_YEAR as i64;

thread_local! {
    /// The last few skies worked out, by all that says what they are.
    static SKIES: std::cell::RefCell<Vec<(sse_core::ContentHash, small::Sky)>> =
        const { std::cell::RefCell::new(vec![]) };
}

impl Kernel {
    pub(crate) fn small_body(
        &mut self,
        args::SmallBody {
            system,
            member,
            cloud,
            rank,
            r_au,
        }: args::SmallBody,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let a = in_universe(&u.root, &system)?;
        u.ensure_run(&system, &a)?;
        small::read(
            u.runs.get(&system),
            member.as_deref(),
            cloud.as_deref(),
            rank,
            r_au,
        )
    }

    pub(crate) fn make_small_body(
        &mut self,
        args::MakeSmallBody {
            system,
            address,
            kind,
            diameter_km,
            mass_kg,
            a_au,
            e,
            pair,
            makeup,
            structure,
            spin_hours,
            battered,
            size_ratio,
        }: args::MakeSmallBody,
    ) -> Result<Response, Response> {
        let makeup = small::makeup_pin(makeup.as_deref())?;
        let u = self.universe()?;
        let a = in_universe(&u.root, &system)?;
        in_universe(&u.root, &address)?;
        u.ensure_run(&system, &a)?;
        small::make(
            u.runs.get(&system),
            &u.seed,
            small::Make {
                address: &address,
                kind: &kind,
                diameter_km,
                mass_kg,
                a_au,
                e,
                pins: sse_small::Pins {
                    pair,
                    makeup,
                    structure,
                    spin_hours,
                    battered,
                    size_ratio,
                    ..sse_small::Pins::default()
                },
            },
        )
    }

    pub(crate) fn comet_light(
        &mut self,
        args::CometLight {
            system,
            body,
            at_s,
            facts: given,
        }: args::CometLight,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let sys = in_universe(&u.root, &system)?;
        let me = in_universe(&u.root, &body)?;
        if !sys.contains(&me) {
            return Err(err("bad_address", format!("{body} is not in {system}")));
        }
        let at_s = at_s.unwrap_or_else(|| clock::campaign_now_s(&u.chronicle));
        let s = small::settings();
        let mut all = u.chronicle.state_at(UniverseTime::seconds(at_s));
        crate::withdraw::drop_withdrawn(&mut all.facts);
        let mut facts: BTreeMap<Address, BTreeMap<String, Value>> = (all.facts.iter())
            .filter(|(a, _)| sys.contains(a))
            .map(|(a, r)| (a.clone(), r.clone()))
            .collect();
        // A body that is not in the record joins it for this reading only.
        let seed = u.seed;
        let guest = match given {
            Some(mut row) => {
                if !row.contains_key("orbit.mean_anomaly_at_epoch") {
                    row.insert("orbit.mean_anomaly_at_epoch".into(), Value::Float(0.0));
                }
                Some((row, None))
            }
            // A body of a belt or cloud nobody has kept: read as it is now.
            None if small::in_cloud(&me).is_some() && !facts.contains_key(&me) => {
                let f = self.small_found(&sys, &me, at_s)?;
                let level = levels::small_body();
                let star = f.host.clone();
                Some((small::thing(&me, &f, at_s, level).facts, star))
            }
            None => None,
        };
        if let Some((mut row, star)) = guest {
            let lit = |r: &BTreeMap<String, Value>| r.contains_key("star.luminosity");
            let star = star
                .filter(|a| facts.get(a).is_some_and(lit))
                .or_else(|| facts.iter().find(|(_, r)| lit(r)).map(|(a, _)| a.clone()));
            let star = match star {
                Some(a) => a,
                None => {
                    let u = self.universe()?;
                    u.ensure_run(&system, &sys)?;
                    let h = small::host_or_sunlike(u.runs.get(&system));
                    facts.insert(sys.clone(), comet::star_row(&h, &s));
                    sys.clone()
                }
            };
            row.entry("orbit.host".into())
                .or_insert_with(|| Value::Text(star.to_string()));
            row.entry("orbit.epoch".into())
                .or_insert(Value::Int(at_s.into()));
            facts.insert(me.clone(), row);
        }
        Ok(Response::CometLit {
            comet: comet::read(&facts, &sys, &me, at_s, &seed, &s)?,
        })
    }

    /// `belt_members` (R4).
    pub(crate) fn belt_members(
        &mut self,
        args::BeltMembers {
            system,
            cloud,
            from,
            count,
        }: args::BeltMembers,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let (sys, cloud) = (
            in_universe(&u.root, &system)?,
            in_universe(&u.root, &cloud)?,
        );
        u.ensure_run(&system, &sys)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let (from, count) = (from.unwrap_or(1).max(1), count.unwrap_or(12).min(100));
        Ok(Response::BeltMembers {
            belt: small::members(u.runs.get(&system), &state, &cloud, from, count)?,
        })
    }

    /// `comets_near` (R4).
    pub(crate) fn comets_near(
        &mut self,
        args::CometsNear {
            system,
            at_s,
            ahead_s,
            most,
        }: args::CometsNear,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let sys = in_universe(&u.root, &system)?;
        u.ensure_run(&system, &sys)?;
        let at_s = at_s.unwrap_or_else(|| clock::campaign_now_s(&u.chronicle));
        // A century ahead at most: further off, ask at a later date.
        let year = sse_core::quantity::consts::JULIAN_YEAR as i64;
        let ahead = ahead_s.unwrap_or(year).clamp(0, 100 * year);
        let most = most.unwrap_or(3).min(20) as usize;
        let sky = self.comet_sky(&sys, at_s)?;
        let u = self.universe()?;
        let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
        Ok(Response::CometsNear {
            near: small::comets_near(u.runs.get(&system), &state, &sky, (at_s, ahead, most)),
        })
    }

    /// One body of a belt or cloud, nobody having kept it.
    fn small_found(
        &mut self,
        sys: &Address,
        a: &Address,
        at_s: i64,
    ) -> Result<small::Found, Response> {
        let system = sys.to_string();
        self.universe()?.ensure_run(&system, sys)?;
        // Only a comet's coming in asks what the galaxy is doing.
        let sky = match small::comet_key(a) {
            Some(_) => self.comet_sky(sys, at_s)?,
            None => small::Sky::default(),
        };
        let u = self.universe()?;
        let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
        small::find(u.runs.get(&system), a, &state.facts, &sky, at_s)
    }

    /// `keep_thing` and `rename` on a body of a belt or cloud (R4): it is
    /// made real, a body of its system from then on, its mass its own.
    pub(crate) fn keep_small(
        &mut self,
        a: &Address,
        why: sse_resolve::Keep,
    ) -> Result<Response, Response> {
        let level = levels::small_body();
        features::may_keep(level, why)?;
        let u = self.universe()?;
        let sys = system_of(a).ok_or_else(|| err("bad_address", format!("{a}: no system")))?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let at_s = clock::campaign_now_s(&u.chronicle);
        let thing = match sse_resolve::kept(&state, a) {
            Some(t) => {
                // Taken away once, and picked again.
                if withdraw::is_withdrawn(&state.facts, a) {
                    self.set_withdrawn(&a.to_string(), at_s, false)?;
                }
                t
            }
            None => {
                let f = self.small_found(&sys, a, at_s)?;
                let mut t = small::thing(a, &f, at_s, level);
                // Nobody at the table has found it yet (Alex, 1 Jan 2027): they see it once it is spotted and analysed.
                // To spot it is to see that it is there and where it goes; while it is hidden these say nothing.
                let sight = |f: &String| f == "body.kind" || f.starts_with("orbit.");
                let seen: Vec<String> = (t.facts.keys().filter(|f| sight(f)))
                    .map(|f| sse_observe::known::except_field(sse_observe::EVERYONE, f))
                    .collect();
                let open = sse_observe::known::Landmark::Known.id();
                (t.facts).extend(seen.into_iter().map(|k| (k, Value::Text(open.into()))));
                let hidden = self.starts_known(Some("gm_only"))?;
                t.facts.extend(hidden.map(|(k, v)| (k, Value::Text(v))));
                t
            }
        };
        self.keep_one(a, &thing, why)
    }

    /// What a system's comets answer to outside it, at a date: how much is
    /// in the galaxy round about, and the stars that went by in the last
    /// thirty million years or will in the next three, the galaxy's own and
    /// those written by hand.
    // plumbing: gathers the galaxy's numbers and turns its units to SI
    pub(crate) fn comet_sky(&mut self, sys: &Address, at_s: i64) -> Result<small::Sky, Response> {
        const BACK_MYR: f64 = 30.0;
        const ON_MYR: f64 = 3.0;
        let u = self.universe()?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        let star = slot::slot_of(&state, sys)
            .and_then(|(a, _)| slot::pinned(&state, &a).map(|pin| (a, pin)));
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        let pc = sse_core::sheet::PC;
        let m_sun = small::in_force("M_sun");
        let msun_pc3 = m_sun / (pc * pc * pc);
        // The galaxy's share of it is the same for a thousand years, and is kept: a page asks again every month it shows.
        let at_s = at_s.div_euclid(SKY_S) * SKY_S;
        let key = sse_core::ContentHash::of(&(
            cosmos::physics_key(),
            (&seed, root.to_string(), sys.to_string()),
            &home,
            (&star, at_s),
        ))
        .map_err(|e| err("internal", format!("{e:?}")))?;
        let kept = SKIES.with(|k| {
            (k.borrow().iter())
                .find(|(was, _)| *was == key)
                .map(|(_, s)| s.clone())
        });
        let drawn = || {
            cosmos::with_world(&seed, &root, &home, None, |st, w, now| {
                // Where nobody has placed the system among the stars it has the disc's usual company, and no star is known to pass.
                let Some((address, pin)) = star else {
                    return Ok(small::Sky {
                        nearby_kg_m3: st.params.midplane_density * msun_pc3,
                        passes: vec![],
                    });
                };
                let at = clock::in_galaxy(now, at_s);
                let ev = sse_cosmos::events::Events {
                    env: st.env,
                    halo: w.host,
                    edits: home.inks(&w.host.address),
                    green: w.cp.green.clone(),
                    stars: st.params.clone(),
                    params: w.cp.events.clone(),
                    seed,
                };
                let site = sse_cosmos::events::EventSite {
                    address,
                    path: sse_cosmos::events::SitePath::Orbit(pin.orbit.clone()),
                };
                let hits = ev
                    .encounters(&site, (at - BACK_MYR).max(0.0), at + ON_MYR)
                    .map_err(|e| err("bad_request", e))?;
                let passes = hits.iter().filter_map(|h| {
                    let [b, v, msun] = h.passage?;
                    Some(sse_small::arrivals::Pass {
                        id: h.id.clone(),
                        at_s: clock::present_s() + (h.after(now) * clock::MYR_S) as i64,
                        distance_m: b * pc,
                        speed_m_s: v * 1e3,
                        mass_kg: msun * m_sun,
                    })
                });
                Ok(small::Sky {
                    nearby_kg_m3: ev.nearby_msun_pc3(&site, at) * msun_pc3,
                    passes: passes.collect(),
                })
            })
        };
        let mut sky = match kept {
            Some(s) => s,
            None => {
                let s = drawn()?;
                SKIES.with(|k| {
                    let mut k = k.borrow_mut();
                    k.insert(0, (key, s.clone()));
                    k.truncate(4);
                });
                s
            }
        };
        // The table's own, each beside the galaxy's or in place of one.
        for t in sse_resolve::kept_of(&state, levels::PASSING_STAR) {
            if t.address.parent().as_ref() != Some(sys)
                || crate::withdraw::is_withdrawn(&state.facts, &t.address)
            {
                continue;
            }
            if let Some(Value::Text(id)) = t.facts.get("passing.instead_of") {
                sky.passes.retain(|p| p.id != *id);
            }
            let n = |k: &str| {
                t.facts
                    .get(k)
                    .and_then(sse_core::body::num)
                    .filter(|x| *x > 0.0)
            };
            if let (Some(at), Some(b), Some(v), Some(kg)) = (
                n("passing.at"),
                n("passing.distance"),
                n("passing.speed"),
                n("passing.mass"),
            ) {
                sky.passes.push(sse_small::arrivals::Pass {
                    id: t.address.to_string(),
                    at_s: at as i64,
                    distance_m: b,
                    speed_m_s: v,
                    mass_kg: kg,
                });
            }
        }
        sky.passes
            .sort_by(|a, b| a.at_s.cmp(&b.at_s).then_with(|| a.id.cmp(&b.id)));
        Ok(sky)
    }

    pub(crate) fn small_shape(
        &mut self,
        args::SmallShape {
            system,
            address,
            diameter_km,
            mass_kg,
            ice,
            spin_hours,
            a_au,
        }: args::SmallShape,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        in_universe(&u.root, &system)?;
        in_universe(&u.root, &address)?;
        small::shape(
            u.runs.get(&system),
            &u.seed,
            small::Shape {
                address: &address,
                diameter_km,
                mass_kg,
                ice,
                spin_hours,
                a_au,
            },
        )
    }

    pub(crate) fn ring_structure(&mut self, a: args::RingStructure) -> Result<Response, Response> {
        self.on_line(a.branch.clone(), |k| k.ring_structure_here(a))
    }

    fn ring_structure_here(
        &mut self,
        args::RingStructure {
            system,
            cloud,
            ask,
            variant,
            samples,
            window,
            ..
        }: args::RingStructure,
    ) -> Result<Response, Response> {
        let u = self.universe()?;
        let ask = match (ask, system, cloud) {
            (Some(a), None, None) => {
                let mut a: sse_small::ring::RingAsk = serde_json::from_value(a)
                    .map_err(|e| err("bad_request", format!("ring ask: {e}")))?;
                if let Some(v) = variant {
                    a.variant = v;
                }
                if samples.is_some() {
                    a.samples = samples.map(|n| n as usize);
                }
                if window.is_some() {
                    a.window = window;
                }
                small::host_from_facts(&u.chronicle, &mut a);
                if !(a.host.mass_kg > 0.0 && a.host.radius_m > 0.0) {
                    return Err(err(
                        "bad_request",
                        format!(
                            "the ring's world {} has no mass and radius, given or on record",
                            a.key
                        ),
                    ));
                }
                a
            }
            (None, Some(system), Some(cloud)) => {
                let sa = in_universe(&u.root, &system)?;
                u.ensure_run(&system, &sa)?;
                small::ring_ask_from_run(
                    u.runs.get(&system),
                    &cloud,
                    variant.unwrap_or(0),
                    samples.map(|n| n as usize),
                    window,
                )?
            }
            _ => {
                return Err(err(
                    "bad_request",
                    "give an ask, or a system and its ring's cloud",
                ))
            }
        };
        let seed = u.seed;
        small::ring_structure(&ask, &seed, &self.observe.reference)
    }
}
