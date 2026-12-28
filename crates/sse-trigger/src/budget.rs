//! Budgets across mounts (compound ships CM3; design
//! `handover/design/SSE4-compound-ships-design.md` sections 5.1 to 5.4).
//!
//! A construct's whole mass is `construct.mass` (RS4), propellant
//! included: that is the mass a compound sums and CM4 conserves. How much
//! of it is propellant is the campaign's kept value `fuel.propellant`
//! (base manifest). A transfer of propellant across a mount moves both
//! together, so the compound's mass and the tanks never disagree: the kept
//! values on the record, the masses here as one dated `construct.transfer`
//! event on the universe chronicle.
//!
//! Propellant crosses only mounts that carry a `propellant` line
//! ([`line_path`]), between two constructs of one compound at that second.
//! Release and capture still move nothing (5.3).

use crate::mount::{carriers_of, mount_of};
use crate::split::MASS;
use crate::templates::fields;
use sse_chronicle::UniverseTime;
use sse_chronicle::{Chronicle, Event, EventBody, Evidence, Payload, Publisher, State};
use sse_core::cbor::Value;
use sse_core::{Address, ContentHash};
use std::collections::BTreeMap;

pub mod kinds {
    pub const TRANSFER: &str = "construct.transfer";
}

/// The line propellant crosses a mount by.
pub const PROPELLANT: &str = "propellant";

fn num(v: &Value) -> Option<f64> {
    match v {
        Value::Float(x) => Some(*x),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}

fn live<'s>(st: &'s State, a: &Address) -> Result<&'s BTreeMap<String, Value>, String> {
    let row = st
        .facts
        .get(a)
        .ok_or_else(|| format!("{a} is not in the universe at that time"))?;
    if row.get(fields::RETIRED) == Some(&Value::Bool(true)) {
        return Err(format!("{a} is retired"));
    }
    Ok(row)
}

/// The constructs whose mounts a transfer from `a` to `b` crosses, in
/// order from `a`'s side; refused, with the reason, when the two are not
/// in one compound or a mount on the way has no `line` line.
pub fn line_path(st: &State, a: &Address, b: &Address, line: &str) -> Result<Vec<Address>, String> {
    path(st, a, b, Some(line))
}

/// As [`line_path`]; with no `line`, only that the two are held together.
pub fn path(
    st: &State,
    a: &Address,
    b: &Address,
    line: Option<&str>,
) -> Result<Vec<Address>, String> {
    live(st, a)?;
    live(st, b)?;
    if a == b {
        return Err("a transfer goes from one construct to another".into());
    }
    let up = |x: &Address| {
        let mut v = vec![x.clone()];
        v.extend(carriers_of(st, x));
        v
    };
    let (ua, ub) = (up(a), up(b));
    let Some(meet) = ua.iter().find(|x| ub.contains(x)).cloned() else {
        return Err(format!(
            "{a} and {b} are not mounted together at that second: mount one on the other (or both on a third){}",
            line.map(|l| format!(" with a {l} line")).unwrap_or_default()
        ));
    };
    let mut crossed: Vec<Address> = ua.iter().take_while(|x| **x != meet).cloned().collect();
    let mut theirs: Vec<Address> = ub.iter().take_while(|x| **x != meet).cloned().collect();
    theirs.reverse();
    crossed.extend(theirs);
    let Some(line) = line else {
        return Ok(crossed);
    };
    for x in &crossed {
        let m = st
            .facts
            .get(x)
            .and_then(mount_of)
            .ok_or_else(|| format!("{x} lost its mount"))?;
        if !m.lines.iter().any(|l| l == line) {
            let has = if m.lines.is_empty() {
                "no lines".to_string()
            } else {
                format!("lines {}", m.lines.join(", "))
            };
            return Err(format!(
                "the mount of {x} on {} has {has}, so no {line} can cross it: mount it with a {line} line",
                m.on
            ));
        }
    }
    Ok(crossed)
}

/// The kind of the first event after `at` that writes or clears `key` on
/// any of `on`: such a write is whole, so a change slipped in before it
/// would be undone by it.
pub fn later_write(ch: &Chronicle, at: UniverseTime, on: &[&Address], key: &str) -> Option<String> {
    ch.events()
        .iter()
        .find(|e| {
            e.body.occurred_at > at
                && on.iter().any(|x| {
                    e.body
                        .payload
                        .set
                        .get(*x)
                        .is_some_and(|r| r.contains_key(key))
                        || e.body
                            .payload
                            .unset
                            .get(*x)
                            .is_some_and(|r| r.iter().any(|k| k == key))
                })
        })
        .map(|e| e.body.kind.clone())
}

/// Move `kg` of whole mass from `a` to `b` at `at` (the mass half of a
/// transfer): one `construct.transfer` event, or nothing when neither
/// construct has a `construct.mass`. Refused when only one has one (the
/// kilograms would be made or lost), unless `lone`: the other's mass is then
/// its build's, which follows its tanks by itself. Refused too when the
/// source has too little.
#[allow(clippy::too_many_arguments)]
pub fn move_mass(
    universe: &mut Chronicle,
    a: &Address,
    b: &Address,
    kg: f64,
    what: &str,
    lone: bool,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<Option<ContentHash>, String> {
    // A later event that writes either mass writes it whole, and would
    // undo this one: transfers are written in date order.
    if let Some(k) = later_write(universe, at, &[a, b], MASS) {
        return Err(format!(
            "a later {k} event already sets the mass of {a} or {b}: write transfers in date order"
        ));
    }
    let st = universe.state_at(at);
    let ma = live(&st, a)?.get(MASS).and_then(num);
    let mb = live(&st, b)?.get(MASS).and_then(num);
    if !lone && ma.is_some() != mb.is_some() {
        let (x, end) = if ma.is_none() {
            (a, "made from nothing")
        } else {
            (b, "lost")
        };
        return Err(format!(
            "{x} has no {MASS}: give it one, so the {what} moved is not {end}"
        ));
    }
    if ma.is_none() && mb.is_none() {
        return Ok(None);
    }
    if let Some(ma) = ma.filter(|m| kg > *m) {
        return Err(format!(
            "{a} has {ma} kg in all, less than the {kg} kg of {what} asked for"
        ));
    }
    let mut set = BTreeMap::new();
    for (x, m) in [(a, ma.map(|m| m - kg)), (b, mb.map(|m| m + kg))] {
        if let Some(m) = m {
            set.insert(
                x.clone(),
                BTreeMap::from([(MASS.to_string(), Value::Float(m))]),
            );
        }
    }
    let mut data = BTreeMap::new();
    data.insert("what".to_string(), Value::Text(what.into()));
    data.insert("mass_kg".to_string(), Value::Float(kg));
    data.insert("from".to_string(), Value::Text(a.to_string()));
    data.insert("to".to_string(), Value::Text(b.to_string()));
    let e = Event::new(EventBody {
        kind: kinds::TRANSFER.into(),
        subject: vec![a.clone(), b.clone()],
        occurred_at: at,
        activated_at: at,
        recognised_at: universe.next_stamp(),
        causes: vec![],
        payload: Payload {
            set,
            unset: BTreeMap::new(),
            data: Some(Value::Map(data)),
        },
        evidence: Evidence::Authored,
        publisher: publisher.clone(),
    })
    .map_err(|e| e.to_string())?;
    universe.append(e).map(Some).map_err(|e| e.to_string())
}

pub mod burn_kinds {
    pub const BURN: &str = "construct.burn";
}

/// A burn's draws leave the ship as exhaust (CM5): each tank's construct
/// loses the kilograms it gave, in one `construct.burn` event at `at`. A
/// construct with no `construct.mass` has no mass to lower and is left
/// as it is. Refused when a draw is more than its construct's whole mass,
/// or a later event already writes one of these masses (date order).
pub fn spend_mass(
    universe: &mut Chronicle,
    draws: &[(Address, f64)],
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<Option<ContentHash>, String> {
    let on: Vec<&Address> = draws.iter().map(|(a, _)| a).collect();
    if let Some(k) = later_write(universe, at, &on, MASS) {
        return Err(format!(
            "a later {k} event already sets the mass of a tank this burn draws: write burns in date order"
        ));
    }
    let st = universe.state_at(at);
    let mut sum: BTreeMap<Address, f64> = BTreeMap::new();
    for (a, kg) in draws {
        *sum.entry(a.clone()).or_default() += kg;
    }
    let mut set = BTreeMap::new();
    for (a, kg) in &sum {
        let Some(m) = live(&st, a)?.get(MASS).and_then(num) else {
            continue;
        };
        if *kg > m {
            return Err(format!(
                "{a} has {m} kg in all, less than the {kg} kg the burn draws from it"
            ));
        }
        let mut row = BTreeMap::new();
        row.insert(MASS.to_string(), Value::Float(m - kg));
        set.insert(a.clone(), row);
    }
    if set.is_empty() {
        return Ok(None);
    }
    let mut data = BTreeMap::new();
    data.insert(
        "draws".to_string(),
        Value::Array(
            sum.iter()
                .map(|(a, kg)| {
                    Value::Map(BTreeMap::from([
                        ("tank".to_string(), Value::Text(a.to_string())),
                        ("mass_kg".to_string(), Value::Float(*kg)),
                    ]))
                })
                .collect(),
        ),
    );
    let e = Event::new(EventBody {
        kind: burn_kinds::BURN.into(),
        subject: sum.keys().cloned().collect(),
        occurred_at: at,
        activated_at: at,
        recognised_at: universe.next_stamp(),
        causes: vec![],
        payload: Payload {
            set,
            unset: BTreeMap::new(),
            data: Some(Value::Map(data)),
        },
        evidence: Evidence::Authored,
        publisher: publisher.clone(),
    })
    .map_err(|e| e.to_string())?;
    universe.append(e).map(Some).map_err(|e| e.to_string())
}
