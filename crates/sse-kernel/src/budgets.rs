//! Budgets across mounts (compound ships CM3, design section 5): the
//! `transfer_propellant` op. The kept fuel level moves on the record and,
//! where both constructs have a `construct.mass_kg`, the same mass moves on
//! the universe chronicle (`sse_trigger::budget`), so a compound's mass and
//! its tanks always agree and CM4 can count propellant.

use crate::{err, latest_hash, record_err, record_hash, Response, Universe};
use sse_chronicle::{Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::Address;
use sse_trigger::budget;

/// The kept kind a tank word names.
pub fn tank_kind(tank: Option<&str>) -> Result<&'static str, Response> {
    match tank.unwrap_or("propellant") {
        "propellant" => Ok("fuel.propellant_t"),
        "jump" => Ok("fuel.jump_t"),
        o => Err(err(
            "bad_value",
            format!("tank {o:?}: \"propellant\" or \"jump\""),
        )),
    }
}

fn level(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Float(x)) => Some(*x),
        Some(Value::Int(i)) => Some(*i as f64),
        _ => None,
    }
}

#[allow(clippy::too_many_arguments)]
pub fn transfer_propellant(
    u: &mut Universe,
    reg: &sse_record::Registry,
    a: &Address,
    b: &Address,
    t: f64,
    tank: Option<&str>,
    writer: Option<String>,
    reason: Option<String>,
    at_s: i64,
) -> Result<Response, Response> {
    let kind = tank_kind(tank)?;
    if !(t.is_finite() && t > 0.0) {
        return Err(err("bad_value", "move a positive, finite number of tonnes"));
    }
    let at = UniverseTime::seconds(at_s);
    let st = u.chronicle.state_at(at);
    let crossed =
        budget::line_path(&st, a, b, budget::PROPELLANT).map_err(|e| err("transfer_refused", e))?;
    let rec = u.record.state_at(at);
    let held = |x: &Address, side: &str| {
        level(rec.get(x, kind)).ok_or_else(|| {
            err(
                "transfer_refused",
                format!(
                    "{x} has no kept {kind}: a level never set reads full, which has no number here; set it first (set_kept) so the {side} can be counted"
                ),
            )
        })
    };
    let ha = held(a, "draw")?;
    let hb = held(b, "fill")?;
    if t > ha {
        return Err(err(
            "not_enough",
            format!("{a} holds {ha} t of {kind}, less than {t} t"),
        ));
    }
    if let Some(k) = budget::later_write(&u.record, at, &[a, b], kind) {
        return Err(err(
            "transfer_refused",
            format!("a later {k} already sets {kind} on {a} or {b}: write transfers in date order"),
        ));
    }
    let writer = writer.unwrap_or_else(|| "gm".into());
    let reason = reason.or_else(|| Some(format!("{t} t of {kind}: {a} to {b}")));
    let to = |v: f64| Some(Value::Float(v));
    // Checked first, so the writes below cannot half-happen.
    reg.check(kind, to(hb + t).as_ref(), &writer)
        .and_then(|_| reg.check(kind, to(ha - t).as_ref(), &writer))
        .map_err(record_err)?;
    let publisher = Publisher::new("gm", "transfer_propellant", "1");
    let event = budget::move_mass(&mut u.chronicle, a, b, t * 1000.0, kind, at, &publisher)
        .map_err(|e| err("transfer_refused", e))?;
    let mut ids = vec![];
    for (x, v) in [(a, ha - t), (b, hb + t)] {
        let id = sse_record::set_kept(
            &mut u.record,
            reg,
            &sse_record::KeptSet {
                address: x.clone(),
                kind: kind.into(),
                value: to(v),
                writer: writer.clone(),
                reason: reason.clone(),
                causes: vec![],
            },
            at,
            &publisher,
        )
        .map_err(record_err)?;
        ids.push(id.hex());
    }
    Ok(Response::PropellantTransferred {
        kind: kind.into(),
        t,
        from: serde_json::json!({"address": a.to_string(), "t": ha - t}),
        to: serde_json::json!({"address": b.to_string(), "t": hb + t}),
        crossed: crossed.iter().map(|x| x.to_string()).collect(),
        mass_kg: if event.is_some() { t * 1000.0 } else { 0.0 },
        change_ids: ids,
        event_id: event.map(|e| e.hex()),
        state_hash: latest_hash(&u.chronicle),
        record_hash: record_hash(u),
    })
}
