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

/// A burn's draws, checked and ready to take (CM5): each tank's address and
/// tonnes, with the level it held before.
pub struct Draws {
    pub kind: &'static str,
    pub at_s: i64,
    pub tanks: Vec<(Address, f64, f64)>,
}

/// Check a flight-log `event` (JSON) for a Burn that names its tanks: each
/// tank is the log's construct or mounted with it across a propellant line
/// at the burn's second, holds a kept level of at least its draw, and the
/// draws add to the burn's `propellant_t` (when it gives one). Nothing is
/// written; `None` when the event is not such a burn.
pub fn check_burn(
    u: &Universe,
    reg: &sse_record::Registry,
    construct: &Address,
    event: Option<&serde_json::Value>,
    writer: &str,
) -> Result<Option<Draws>, Response> {
    let Some(ev) = event else { return Ok(None) };
    let Ok(le) = serde_json::from_value::<sse_nav::flightlog::LogEvent>(ev.clone()) else {
        return Ok(None);
    };
    let sse_nav::flightlog::What::Burn {
        propellant_t,
        tanks,
        ..
    } = &le.what
    else {
        return Ok(None);
    };
    if tanks.is_empty() {
        return Ok(None);
    }
    let kind = "fuel.propellant_t";
    let refuse = |m: String| err("burn_refused", m);
    let at = UniverseTime::seconds(le.at_s);
    let st = u.chronicle.state_at(at);
    let rec = u.record.state_at(at);
    let mut out: Vec<(Address, f64, f64)> = vec![];
    let mut sum = 0.0;
    for d in tanks {
        if !(d.t.is_finite() && d.t > 0.0) {
            return Err(refuse(format!(
                "tank {}: draw a positive, finite number of tonnes",
                d.tank
            )));
        }
        let a = crate::flights::other(&u.root, construct, &d.tank)?;
        if a != *construct {
            budget::line_path(&st, construct, &a, budget::PROPELLANT)
                .map_err(|e| refuse(format!("the burn cannot draw {a}: {e}")))?;
        }
        let before = out
            .iter()
            .filter(|(x, _, _)| *x == a)
            .map(|(_, t, _)| *t)
            .sum::<f64>();
        let held = level(rec.get(&a, kind)).ok_or_else(|| {
            refuse(format!(
                "{a} has no kept {kind}: a level never set reads full, which has no number here; set it first (set_kept) so the draw can be counted"
            ))
        })?;
        if before + d.t > held {
            return Err(err(
                "not_enough",
                format!(
                    "{a} holds {held} t of {kind}, less than the {} t the burn draws",
                    before + d.t
                ),
            ));
        }
        if let Some(k) = budget::later_write(&u.record, at, &[&a], kind) {
            return Err(refuse(format!(
                "a later {k} already sets {kind} on {a}: write burns in date order"
            )));
        }
        if let Some(m) = level(st.get(&a, sse_trigger::split::MASS)) {
            if (before + d.t) * 1000.0 > m {
                return Err(refuse(format!(
                    "{a} has {m} kg in all, less than the {} t the burn draws from it",
                    before + d.t
                )));
            }
        }
        sum += d.t;
        out.push((a, d.t, held - before));
    }
    if *propellant_t > 0.0 && (sum - propellant_t).abs() > 1e-9 * propellant_t.max(1.0) {
        return Err(refuse(format!(
            "the tanks give {sum} t but the burn says it used {propellant_t} t: make them agree"
        )));
    }
    for (_, t, held) in &out {
        reg.check(kind, Some(&Value::Float(held - t)), writer)
            .map_err(record_err)?;
    }
    Ok(Some(Draws {
        kind,
        at_s: le.at_s,
        tanks: out,
    }))
}

/// Take checked draws: each tank's kept level falls on the record, and its
/// whole mass falls on the universe chronicle (the propellant leaves as
/// exhaust). Returns the record change ids and the universe event.
pub fn take_burn(
    u: &mut Universe,
    reg: &sse_record::Registry,
    d: &Draws,
    writer: &str,
) -> Result<(Vec<String>, Option<String>), Response> {
    let at = UniverseTime::seconds(d.at_s);
    let publisher = Publisher::new("gm", "burn", "1");
    let kg: Vec<(Address, f64)> = d
        .tanks
        .iter()
        .map(|(a, t, _)| (a.clone(), t * 1000.0))
        .collect();
    let ev = budget::spend_mass(&mut u.chronicle, &kg, at, &publisher)
        .map_err(|e| err("burn_refused", e))?;
    let mut ids = vec![];
    for (a, t, held) in &d.tanks {
        let id = sse_record::set_kept(
            &mut u.record,
            reg,
            &sse_record::KeptSet {
                address: a.clone(),
                kind: d.kind.into(),
                value: Some(Value::Float(held - t)),
                writer: writer.into(),
                reason: Some(format!("{t} t burned")),
                causes: vec![],
            },
            at,
            &publisher,
        )
        .map_err(record_err)?;
        ids.push(id.hex());
    }
    Ok((ids, ev.map(|e| e.hex())))
}

/// The staging block (CM5 part 2): one stage's burn, Tsiolkovsky.
pub const STAGE_BLOCK: &str = "sse.ship.stage_dv";

/// One stage of a `staging_dv` ask.
#[derive(Clone, PartialEq, Debug, serde::Serialize, serde::Deserialize)]
pub struct StageIn {
    #[serde(default)]
    pub construct: Option<String>,
    #[serde(default)]
    pub dry_kg: Option<f64>,
    #[serde(default)]
    pub propellant_kg: Option<f64>,
    pub exhaust_m_s: f64,
    #[serde(default)]
    pub drops: Option<bool>,
}

/// The delta-v of a stack burned stage by stage (design 6.5): stage k
/// lights with everything not yet dropped, burns its propellant, and its
/// dry mass is dropped when it `drops`; each burn runs [`STAGE_BLOCK`].
pub fn staging_dv(
    u: &Universe,
    stages: &[StageIn],
    payload: Option<&[String]>,
    payload_kg: Option<f64>,
    at_s: i64,
) -> Result<Response, Response> {
    let bad = |m: String| err("bad_value", m);
    if stages.is_empty() {
        return Err(bad("name at least one stage".into()));
    }
    let at = UniverseTime::seconds(at_s);
    let st = u.chronicle.state_at(at);
    let rec = u.record.state_at(at);
    let mut notes = vec![];
    let whole = |a: &Address| -> Result<f64, Response> {
        level(st.get(a, sse_trigger::split::MASS)).ok_or_else(|| {
            err(
                "no_mass",
                format!("{a} has no construct.mass_kg at that second: give it one"),
            )
        })
    };
    // Each stage's dry and propellant mass, kg.
    let mut parts: Vec<(Option<Address>, f64, f64, f64, bool)> = vec![];
    for (i, s) in stages.iter().enumerate() {
        let n = i + 1;
        if !(s.exhaust_m_s.is_finite() && s.exhaust_m_s >= 0.0) {
            return Err(bad(format!(
                "stage {n}: exhaust_m_s is a speed of zero or more"
            )));
        }
        let (addr, dry, prop) = match &s.construct {
            Some(c) => {
                let a = crate::in_universe(&u.root, c)?;
                let m = whole(&a)?;
                let p = match (s.propellant_kg, level(rec.get(&a, "fuel.propellant_t"))) {
                    (Some(p), _) => p,
                    (None, Some(t)) => t * 1000.0,
                    (None, None) => {
                        return Err(err(
                            "no_level",
                            format!("stage {n}: {a} has no kept fuel.propellant_t; set it (set_kept) or give propellant_kg"),
                        ))
                    }
                };
                if p > m {
                    return Err(bad(format!(
                        "stage {n}: {a} holds {p} kg of propellant in a whole mass of {m} kg"
                    )));
                }
                (Some(a), m - p, p)
            }
            None => match (s.dry_kg, s.propellant_kg) {
                (Some(d), Some(p)) => (None, d, p),
                _ => {
                    return Err(bad(format!(
                        "stage {n}: give a construct, or dry_kg and propellant_kg"
                    )))
                }
            },
        };
        if !(dry.is_finite() && dry >= 0.0 && prop.is_finite() && prop >= 0.0) {
            return Err(bad(format!("stage {n}: masses of zero or more")));
        }
        parts.push((addr, dry, prop, s.exhaust_m_s, s.drops.unwrap_or(true)));
    }
    let mut top = payload_kg.unwrap_or(0.0);
    if !(top.is_finite() && top >= 0.0) {
        return Err(bad("payload_kg: a mass of zero or more".into()));
    }
    for p in payload.unwrap_or(&[]) {
        let a = crate::in_universe(&u.root, p)?;
        top += whole(&a)?;
    }
    // Everything aboard when the first stage lights.
    let mut aboard: f64 = top + parts.iter().map(|(_, d, p, _, _)| d + p).sum::<f64>();
    let mut out = vec![];
    let mut sum = 0.0;
    for (i, (addr, dry, prop, v, drops)) in parts.iter().enumerate() {
        let m0 = aboard;
        let m1 = m0 - prop;
        let dv = sse_physics::run(STAGE_BLOCK, &[*v, m0, m1])
            .map_err(|e| err("physics", format!("stage {}: {e}", i + 1)))?[0];
        sum += dv;
        aboard = m1;
        let dropped = if *drops { *dry } else { 0.0 };
        aboard -= dropped;
        if *prop == 0.0 {
            notes.push(format!(
                "stage {} carries no propellant, so it gives no speed",
                i + 1
            ));
        }
        let mut row = serde_json::json!({
            "dv_m_s": dv, "start_kg": m0, "burnout_kg": m1, "dropped_kg": dropped,
        });
        if let Some(a) = addr {
            row["construct"] = a.to_string().into();
        }
        out.push(row);
    }
    if top == 0.0 {
        notes.push("no payload: the last stage carries only itself".into());
    }
    Ok(Response::StagingWorked {
        stages: out,
        dv_m_s: sum,
        block: STAGE_BLOCK.into(),
        notes,
    })
}
