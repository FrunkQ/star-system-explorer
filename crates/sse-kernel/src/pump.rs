//! What a ship can fill up with at a station afloat in a world's air (DV1):
//! the station's own stores where the record keeps any, else what can be made
//! of the air it floats in, else what a port sells.

use crate::inventory::{kept_kg, stock_kind, Kinds};
use crate::protocol::Response;
use crate::{err, Kernel};
use sse_core::Address;
use sse_nav::refuel::{Answer, Fill, RefuelRules, SourceAt, Take};
use sse_nav::Ship;
use std::collections::BTreeMap;

/// The way a station's own stores are drawn by: a berth at it.
const PORT: &str = "port";

/// The declared kind a substance is kept as: by its own id, or the element it is all made of.
fn kind_of<'a>(
    kinds: &'a Kinds,
    sheet: &sse_reference::Reference,
    id: &str,
) -> Option<&'a crate::inventory::Kind> {
    let element = sheet
        .row("substances", id)
        .and_then(|r| r.get("formula")?.as_object())
        .filter(|f| f.len() == 1)
        .and_then(|f| f.keys().next());
    let by = |m: &str| {
        kinds
            .kinds
            .values()
            .map(|(_, k)| k)
            .find(|k| k.matter.as_deref() == Some(m))
    };
    by(id).or_else(|| element.and_then(|e| by(e)))
}

/// What there is to fill a ship with at a station.
pub(crate) struct Pump {
    rules: RefuelRules,
    ship: Ship,
    sources: Vec<SourceAt>,
    sold: Vec<String>,
    station: String,
}

impl Pump {
    /// What filling empty tanks of `room_kg` comes to.
    // plumbing: kilograms as tonnes
    pub(crate) fn fill(&self, sheet: &sse_reference::Reference, room_kg: f64) -> Fill {
        let mut s = self.ship.clone();
        s.wet_t = s.dry_t + room_kg / crate::budgets::KG_PER_T;
        s.propellant_t = Some(0.0);
        let mut f = self
            .rules
            .fill_to(sheet, &s, &self.sources, &self.sold, None);
        if matches!(f.answer, Answer::Yes | Answer::Some) {
            let own = f.takes.iter().any(|t| t.way == PORT);
            f.words = match (own, f.takes.is_empty()) {
                (_, true) => "bought there, as at any port".into(),
                (true, _) => "from the station's own stores".into(),
                _ => "made there from the air it floats in".into(),
            };
        }
        f
    }

    /// What taking that leaves, by address and kept kind: the station's
    /// stores down, or the world's own amounts drawn on.
    pub(crate) fn uses(
        &self,
        k: &Kernel,
        takes: &[Take],
        world: &str,
    ) -> Result<Vec<(String, String, f64)>, Response> {
        let (own, made): (Vec<Take>, Vec<Take>) =
            takes.iter().cloned().partition(|t| t.way == PORT);
        let (kinds, sheet) = (&k.observe.resources, &k.observe.reference);
        let mut out = vec![];
        for t in &own {
            if let Some(kind) = kind_of(kinds, sheet, &t.gives) {
                out.push((self.station.clone(), stock_kind(&kind.id), -t.kg));
            }
        }
        for (kind, kg) in crate::resupply::used(&made, &self.rules, kinds, sheet)? {
            out.push((
                world.to_string(),
                crate::inventory::extracted_kind(&kind),
                kg,
            ));
        }
        Ok(out)
    }
}

impl Kernel {
    /// What `ship` could take on at `station` in the air of `world`.
    pub(crate) fn pump(
        &mut self,
        ship: &Address,
        station: &str,
        world: &str,
        at_s: i64,
    ) -> Result<Pump, Response> {
        let mut s = crate::nav::ship_value(
            &crate::nav::nav_settings(),
            &self.ship_of_construct(ship, at_s)?,
        )?;
        // The scoops and the plant are the station's: the ship only needs the hose.
        s.refuel = None;
        let rules = sse_nav::settings().voyage.refuel.clone();
        let at: Address = station
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let state = self
            .universe()?
            .record
            .state_at(sse_chronicle::UniverseTime::seconds(at_s));
        let (kinds, sheet) = (
            self.observe.resources.clone(),
            self.observe.reference.clone(),
        );
        // What the record keeps of what this ship burns.
        let mut stores: BTreeMap<String, Option<f64>> = BTreeMap::new();
        for f in sse_nav::refuel::needs(&s) {
            for (id, _) in sse_nav::refuel::parts(&sheet, &f).unwrap_or_default() {
                let Some(kind) = kind_of(&kinds, &sheet, &id).map(|k| stock_kind(&k.id)) else {
                    continue;
                };
                if state.get(&at, &kind).is_some() {
                    stores.insert(id, Some(kept_kg(&state, &at, &kind)));
                }
            }
        }
        let mut out = Pump {
            rules,
            ship: s,
            sources: vec![],
            sold: vec![],
            station: station.to_string(),
        };
        if !stores.is_empty() {
            out.sources.push(SourceAt {
                way: PORT.into(),
                gives: stores,
                met_m_s: None,
            });
            return Ok(out);
        }
        out.sources = self.air_gives(world, at_s, &out.rules)?;
        // An air that can't make it: the station has it brought, as a port does.
        if matches!(out.fill(&sheet, 1.0).answer, Answer::No | Answer::Unknown) {
            out.sources.clear();
            out.sold = vec![PORT.into()];
        }
        Ok(out)
    }

    /// What can be made of a world's air by plant that floats in it.
    fn air_gives(
        &mut self,
        world: &str,
        at_s: i64,
        rules: &RefuelRules,
    ) -> Result<Vec<SourceAt>, Response> {
        let Some(system) = crate::ops::system_in(world) else {
            return Ok(vec![]);
        };
        let a: Address = system
            .parse()
            .map_err(|e| err("bad_address", format!("{e}")))?;
        let sheet = self.observe.reference.clone();
        let u = self.universe()?;
        u.ensure_run(&system, &a)?;
        let run = u.runs.get(&system);
        let w = crate::adopt::worlds_at(
            &u.chronicle,
            &u.seed,
            &a,
            Some(at_s),
            run,
            &sse_surface::settings(),
        )?;
        let Some(b) = w.bodies.iter().find(|b| b.address.to_string() == world) else {
            return Ok(vec![]);
        };
        let z = w.spec.as_ref().map_or(f64::NAN, |s| s.z);
        crate::inventory::from_air(b, run, z, rules, &sheet)
    }
}
