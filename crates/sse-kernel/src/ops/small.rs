//! Small bodies and rings.

use crate::protocol::args;
use crate::*;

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
        let guest = match given {
            Some(mut row) => {
                if !row.contains_key("orbit.mean_anomaly_at_epoch") {
                    row.insert("orbit.mean_anomaly_at_epoch".into(), Value::Float(0.0));
                }
                Some((row, None))
            }
            None if sse_small::rank_of(&me).is_some() => {
                u.ensure_run(&system, &sys)?;
                Some(small::comet_row(u.runs.get(&system), &body)?)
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
            comet: comet::read(&facts, &sys, &me, at_s, &u.seed, &s)?,
        })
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
