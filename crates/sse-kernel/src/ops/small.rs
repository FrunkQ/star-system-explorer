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
        if !u.runs.contains_key(&system) {
            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                let (_, run, _) = systems::form(req.into())?;
                u.runs.insert(system.clone(), run);
            }
        }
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
        if !u.runs.contains_key(&system) {
            if let Some(req) = adopt::formation_request(&u.chronicle, &a) {
                let (_, run, _) = systems::form(req.into())?;
                u.runs.insert(system.clone(), run);
            }
        }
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

    pub(crate) fn ring_structure(
        &mut self,
        args::RingStructure {
            system,
            cloud,
            ask,
            variant,
            samples,
            window,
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
                a
            }
            (None, Some(system), Some(cloud)) => {
                let sa = in_universe(&u.root, &system)?;
                if !u.runs.contains_key(&system) {
                    if let Some(req) = adopt::formation_request(&u.chronicle, &sa) {
                        let (_, run, _) = systems::form(req.into())?;
                        u.runs.insert(system.clone(), run);
                    }
                }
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
