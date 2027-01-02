//! RF3: what a ship takes on at a stop that says `do: "refuel"`. The fuel and
//! stores it makes come out of the world they are made from, so the world's
//! own amounts go down by what was used; its stores are made up to the most
//! they have held. Only records are kept here: what a world can give and what
//! the gear can make are `sse_nav::refuel`'s, by the pack's own reactions.

use crate::inventory::{Kinds, Reach};
use crate::protocol::Response;
use crate::{err, Universe};
use sse_chronicle::UniverseTime;
use sse_core::cbor::Value;
use sse_core::Address;
use sse_nav::refuel::{RefuelRules, Take};
use std::collections::BTreeMap;

/// A store aboard that holds less than it once did.
pub(crate) struct Lot {
    pub address: Address,
    /// What it is, in plain words as a source gives it ("water").
    pub what: String,
    /// What it holds now and the most it has held, in its own unit.
    pub now: f64,
    pub most: f64,
    /// Kilograms in one of its unit.
    pub unit_kg: f64,
}

/// The stores aboard `ship` that are short of the most they have held, by address.
pub(crate) fn short(
    u: &Universe,
    reg: &sse_record::Registry,
    ship: &Address,
    at_s: i64,
) -> Vec<Lot> {
    let at = UniverseTime::seconds(at_s);
    let state = u.record.state_at(at);
    let on = Value::Text(ship.to_string());
    let text = |a: &Address, k: &str| match state.get(a, k) {
        Some(Value::Text(t)) => Some(t.trim().to_lowercase()),
        _ => None,
    };
    let number = |v: &Value| match v {
        Value::Float(x) => Some(*x),
        Value::Int(n) => Some(*n as f64),
        _ => None,
    };
    state
        .facts
        .keys()
        .filter(|a| state.get(a, "aboard.on") == Some(&on))
        .filter_map(|a| {
            let what = text(a, "aboard.what")?;
            let unit_kg = match text(a, "aboard.unit")?.as_str() {
                "kg" => 1.0,
                "t" | "tonne" | "tonnes" => crate::budgets::KG_PER_T,
                _ => return None,
            };
            let held = sse_record::kept_at(&u.record, reg, a, at)
                .into_iter()
                .find(|k| k.kind == "aboard.amount")?;
            let now = number(&held.value)?;
            let most = held
                .history
                .iter()
                .filter_map(|c| c.value.as_ref().and_then(number))
                .fold(now, f64::max);
            (most > now).then(|| Lot {
                address: a.clone(),
                what,
                now,
                most,
                unit_kg,
            })
        })
        .collect()
}

/// What making `takes` uses of a world, kilograms by declared resource kind.
/// Two products of one feed by one way (hydrogen and oxygen of one water) come
/// of the same kilograms, so the larger need counts; a feed the stack keeps no
/// kind for is used and not counted.
pub(crate) fn used(
    takes: &[Take],
    rules: &RefuelRules,
    kinds: &Kinds,
    sheet: &sse_reference::Reference,
) -> Result<BTreeMap<String, f64>, Response> {
    let molar = |of: &str| match of.strip_prefix("isotope:") {
        Some(i) => sheet.term_molar_mass(i, true),
        None => sheet.term_molar_mass(of, false),
    };
    // By way and the feeds it uses, then by feed.
    let mut feeds: BTreeMap<(String, String), BTreeMap<String, f64>> = BTreeMap::new();
    for t in takes {
        let make = rules
            .kinds
            .get(&t.way)
            .and_then(|k| k.makes.iter().find(|m| m.gives == t.gives));
        // Taken as it is: a gas of the air, or water for water.
        let Some(make) = make.filter(|m| !m.from.contains_key(&m.gives)) else {
            *feeds
                .entry((t.way.clone(), format!("as {}", t.gives)))
                .or_default()
                .entry(t.gives.clone())
                .or_insert(0.0) += t.kg;
            continue;
        };
        let of: Vec<&str> = make.from.keys().map(String::as_str).collect();
        let at = feeds.entry((t.way.clone(), of.join("+"))).or_default();
        for (f, moles) in &make.from {
            let (Some(mf), Some(mp)) = (molar(f), molar(&t.gives)) else {
                return Err(err(
                    "bad_pack",
                    format!("the sheet has no {f} or {}", t.gives),
                ));
            };
            // The same block that says what a feed makes, for a kilogram of it.
            let per_kg = sse_physics::run("sse.composition.made_from", &[1.0, *moles, mf, mp])
                .map_err(|e| err("bad_physics", e))?[0];
            let kg = at.entry(f.clone()).or_insert(0.0);
            *kg = kg.max(t.kg / per_kg);
        }
    }
    let mut out = BTreeMap::new();
    for (f, kg) in feeds.values().flatten() {
        // Listed kinds first: "iron and nickel" and "iron" are both iron.
        let of = |k: &&(String, crate::inventory::Kind)| {
            k.1.matter
                .as_deref()
                .map(|m| m.trim_start_matches("isotope:"))
                == Some(f.trim_start_matches("isotope:"))
                && k.1.reach != Reach::Whole
                && !(f.starts_with("isotope:")
                    && sheet
                        .row("substances", k.1.matter.as_deref().unwrap_or_default())
                        .is_some())
        };
        if let Some((_, k)) = kinds.kinds.values().find(of) {
            *out.entry(k.id.clone()).or_insert(0.0) += kg;
        }
    }
    Ok(out)
}
