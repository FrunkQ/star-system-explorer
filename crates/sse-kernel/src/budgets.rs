//! Budgets across mounts (compound ships CM3, design section 5): the
//! `transfer_propellant` op. The kept fuel level moves on the record and,
//! where both constructs have a `construct.mass`, the same mass moves on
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
        "propellant" => Ok("fuel.propellant"),
        "jump" => Ok("fuel.jump"),
        o => Err(err(
            "bad_value",
            format!("tank {o:?}: \"propellant\" or \"jump\""),
        )),
    }
}

/// Kilograms in a tonne. The kept fuel levels hold kg (the fact table's
/// SI); these ops still take and answer tonnes, converted here.
pub(crate) const KG_PER_T: f64 = 1000.0;

/// A kept fuel level in tonnes (the record holds kg).
fn level_t(v: Option<&Value>) -> Option<f64> {
    level(v).map(|kg| kg / KG_PER_T)
}

fn level(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Float(x)) => Some(*x),
        Some(Value::Int(i)) => Some(*i as f64),
        _ => None,
    }
}

/// What a transfer moves and what is said beside it.
pub struct Pumped<'a> {
    pub t: f64,
    pub tank: Option<&'a str>,
    /// What each side holds where its record keeps no level yet, tonnes.
    pub held_t: [Option<f64>; 2],
    /// The game master's word that a hose was run between them.
    pub authored: bool,
}

#[allow(clippy::too_many_arguments)]
pub fn transfer_propellant(
    u: &mut Universe,
    reg: &sse_record::Registry,
    a: &Address,
    b: &Address,
    ask: &Pumped,
    writer: Option<String>,
    reason: Option<String>,
    at_s: i64,
) -> Result<Response, Response> {
    let kind = tank_kind(ask.tank)?;
    let t = ask.t;
    if !(t.is_finite() && t > 0.0) {
        return Err(err("bad_value", "move a positive, finite number of tonnes"));
    }
    let at = UniverseTime::seconds(at_s);
    let st = u.chronicle.state_at(at);
    let line = (!ask.authored).then_some(budget::PROPELLANT);
    let crossed = budget::path(&st, a, b, line).map_err(|e| err("transfer_refused", e))?;
    let rec = u.record.state_at(at);
    let told = |v: Option<f64>| v.filter(|x| x.is_finite() && *x >= 0.0);
    let held = |x: &Address, said: Option<f64>, side: &str| {
        level_t(rec.get(x, kind)).or(told(said)).ok_or_else(|| {
            err(
                "transfer_refused",
                format!(
                    "{x} has no kept {kind}: a level never set reads full, which has no number here; set it first (set_kept) so the {side} can be counted"
                ),
            )
        })
    };
    let ha = held(a, ask.held_t[0], "draw")?;
    let hb = held(b, ask.held_t[1], "fill")?;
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
    let to = |t: f64| Some(Value::Float(t * KG_PER_T));
    // Checked first, so the writes below cannot half-happen.
    reg.check(kind, to(hb + t).as_ref(), &writer)
        .and_then(|_| reg.check(kind, to(ha - t).as_ref(), &writer))
        .map_err(record_err)?;
    let publisher = Publisher::new("gm", "transfer_propellant", "1");
    let event = budget::move_mass(
        &mut u.chronicle,
        a,
        b,
        t * 1000.0,
        kind,
        ask.authored,
        at,
        &publisher,
    )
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
    let kind = "fuel.propellant";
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
        let held = level_t(rec.get(&a, kind)).ok_or_else(|| {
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
        reg.check(kind, Some(&Value::Float((held - t) * KG_PER_T)), writer)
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
                value: Some(Value::Float((held - t) * KG_PER_T)),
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

/// The staging block (CM5 part 2): one stage's burn, the one rocket law
/// (relativistic; Tsiolkovsky's at chemical speeds).
pub const STAGE_BLOCK: &str = sse_nav::sums::STAGE_DV;
/// Stages' changes of speed added one after another (SS1).
pub const ADD_BLOCK: &str = sse_nav::sums::SPEEDS_ADDED;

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
    /// Thrust, N: needed where engines burn side by side (`beside`), to share the burn by mass flow.
    #[serde(default)]
    pub thrust_n: Option<f64>,
    /// Boosters burning beside this stage from its lighting (parallel staging, CM5 part 3), each dropped as it empties.
    #[serde(default)]
    pub beside: Vec<StageIn>,
}

/// The block for engines firing together (CM5 part 3): thrust over mass flow.
pub const BLEND_BLOCK: &str = "sse.ship.blended_exhaust";

/// One stage as resolved: masses in kg, exhaust and thrust, and its boosters.
struct Part {
    addr: Option<Address>,
    dry: f64,
    prop: f64,
    v: f64,
    drops: bool,
    thrust: Option<f64>,
    beside: Vec<Part>,
}

impl Part {
    fn mass(&self) -> f64 {
        self.dry + self.prop + self.beside.iter().map(Part::mass).sum::<f64>()
    }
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
    let resolve = |s: &StageIn, n: &str| -> Result<Part, Response> {
        if !(s.exhaust_m_s.is_finite() && s.exhaust_m_s >= 0.0) {
            return Err(bad(format!("{n}: exhaust_m_s is a speed of zero or more")));
        }
        let (addr, dry, prop) = match &s.construct {
            Some(c) => {
                let a = crate::in_universe(&u.root, c)?;
                let m = whole(&a)?;
                let p = match (s.propellant_kg, level(rec.get(&a, "fuel.propellant"))) {
                    (Some(p), _) => p,
                    (None, Some(kg)) => kg,
                    (None, None) => {
                        return Err(err(
                            "no_level",
                            format!("{n}: {a} has no kept fuel.propellant; set it (set_kept) or give propellant_kg"),
                        ))
                    }
                };
                if p > m {
                    return Err(bad(format!(
                        "{n}: {a} holds {p} kg of propellant in a whole mass of {m} kg"
                    )));
                }
                (Some(a), m - p, p)
            }
            None => match (s.dry_kg, s.propellant_kg) {
                (Some(d), Some(p)) => (None, d, p),
                _ => {
                    return Err(bad(format!(
                        "{n}: give a construct, or dry_kg and propellant_kg"
                    )))
                }
            },
        };
        if !(dry.is_finite() && dry >= 0.0 && prop.is_finite() && prop >= 0.0) {
            return Err(bad(format!("{n}: masses of zero or more")));
        }
        if let Some(f) = s.thrust_n {
            if !(f.is_finite() && f >= 0.0) {
                return Err(bad(format!("{n}: thrust_n is a push of zero or more")));
            }
        }
        Ok(Part {
            addr,
            dry,
            prop,
            v: s.exhaust_m_s,
            drops: s.drops.unwrap_or(true),
            thrust: s.thrust_n,
            beside: vec![],
        })
    };
    let mut parts: Vec<Part> = vec![];
    for (i, s) in stages.iter().enumerate() {
        let n = format!("stage {}", i + 1);
        let mut part = resolve(s, &n)?;
        for (j, b) in s.beside.iter().enumerate() {
            let bn = format!("{n}, booster {}", j + 1);
            if !b.beside.is_empty() {
                return Err(bad(format!(
                    "{bn}: a booster carries no boosters of its own"
                )));
            }
            part.beside.push(resolve(b, &bn)?);
        }
        // Side by side, the burn is shared by mass flow: every engine firing needs its push and a real exhaust.
        if !part.beside.is_empty() {
            for (who, p) in std::iter::once((n.clone(), &part)).chain(
                part.beside
                    .iter()
                    .enumerate()
                    .map(|(j, b)| (format!("{n}, booster {}", j + 1), b)),
            ) {
                if !p.thrust.is_some_and(|f| f > 0.0) || p.v <= 0.0 {
                    return Err(bad(format!(
                        "{who}: engines burning side by side need thrust_n and exhaust_m_s above zero, to share the burn by mass flow"
                    )));
                }
            }
        }
        parts.push(part);
    }
    let mut top = payload_kg.unwrap_or(0.0);
    if !(top.is_finite() && top >= 0.0) {
        return Err(bad("payload_kg: a mass of zero or more".into()));
    }
    for p in payload.unwrap_or(&[]) {
        let a = crate::in_universe(&u.root, p)?;
        top += whole(&a)?;
    }
    let block = |id: &str, ins: &[f64], n: usize| -> Result<f64, Response> {
        sse_physics::run(id, ins)
            .map(|o| o[0])
            .map_err(|e| err("physics", format!("stage {n}: {e}")))
    };
    // Everything aboard when the first stage lights.
    let mut aboard: f64 = top + parts.iter().map(Part::mass).sum::<f64>();
    let mut out = vec![];
    let mut sum = 0.0;
    for (i, part) in parts.iter().enumerate() {
        let n = i + 1;
        let m0 = aboard;
        let mut row = if part.beside.is_empty() {
            let m1 = m0 - part.prop;
            let dv = block(STAGE_BLOCK, &[part.v, m0, m1], n)?;
            sum = block(ADD_BLOCK, &[sum, dv], n)?;
            aboard = m1;
            let dropped = if part.drops { part.dry } else { 0.0 };
            aboard -= dropped;
            serde_json::json!({
                "dv_m_s": dv, "start_kg": m0, "burnout_kg": m1, "dropped_kg": dropped,
            })
        } else {
            // Parallel staging (design 6.5): the core and its boosters light together; each phase runs until the next
            // engine empties, at the engines' blended exhaust speed (BLEND_BLOCK, folded one engine at a time), and
            // an emptied booster is dropped before the next phase.
            let engines: Vec<&Part> = std::iter::once(part).chain(part.beside.iter()).collect();
            let flow: Vec<f64> = engines
                .iter()
                .map(|e| e.thrust.unwrap_or(0.0) / e.v)
                .collect();
            let mut left: Vec<f64> = engines.iter().map(|e| e.prop).collect();
            let mut phases = vec![];
            let mut dv_stage = 0.0;
            let mut dropped_all = 0.0;
            let mut core_out = m0;
            while let Some(t) = (0..engines.len())
                .filter(|&k| left[k] > 0.0)
                .map(|k| left[k] / flow[k])
                .min_by(f64::total_cmp)
            {
                let firing: Vec<usize> = (0..engines.len()).filter(|&k| left[k] > 0.0).collect();
                let (mut f_all, mut v_all) = (0.0, 0.0);
                for &k in &firing {
                    let f = engines[k].thrust.unwrap_or(0.0);
                    v_all = block(BLEND_BLOCK, &[f_all, v_all, f, engines[k].v], n)?;
                    f_all += f;
                }
                let mut burned = 0.0;
                let mut emptied = vec![];
                for &k in &firing {
                    let b = if left[k] / flow[k] <= t {
                        left[k]
                    } else {
                        flow[k] * t
                    };
                    left[k] -= b;
                    if left[k] <= 0.0 {
                        left[k] = 0.0;
                        emptied.push(k);
                    }
                    burned += b;
                }
                let (m_a, m_b) = (aboard, aboard - burned);
                let dv = block(STAGE_BLOCK, &[v_all, m_a, m_b], n)?;
                dv_stage = block(ADD_BLOCK, &[dv_stage, dv], n)?;
                aboard = m_b;
                // Boosters drop as they empty; the core drops after its own burnout, below.
                let mut dropped = 0.0;
                for &k in &emptied {
                    if k == 0 {
                        core_out = aboard;
                    } else if engines[k].drops {
                        dropped += engines[k].dry;
                    }
                }
                aboard -= dropped;
                dropped_all += dropped;
                phases.push(serde_json::json!({
                    "seconds": t, "firing": firing.len(), "exhaust_m_s": v_all,
                    "start_kg": m_a, "burnout_kg": m_b, "dv_m_s": dv, "dropped_kg": dropped,
                }));
            }
            if part.prop == 0.0 {
                core_out = aboard;
            }
            let core_drop = if part.drops { part.dry } else { 0.0 };
            aboard -= core_drop;
            dropped_all += core_drop;
            sum = block(ADD_BLOCK, &[sum, dv_stage], n)?;
            serde_json::json!({
                "dv_m_s": dv_stage, "start_kg": m0, "burnout_kg": core_out, "dropped_kg": dropped_all,
                "phases": phases, "blend_block": BLEND_BLOCK,
            })
        };
        if part.prop == 0.0 && part.beside.iter().all(|b| b.prop == 0.0) {
            notes.push(format!(
                "stage {n} carries no propellant, so it gives no speed"
            ));
        }
        if let Some(a) = &part.addr {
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
