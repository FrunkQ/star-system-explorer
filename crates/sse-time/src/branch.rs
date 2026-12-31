//! Look-ahead and commit (handoff 6.3, build plan T2).
//!
//! A look-ahead is a chronicle branch: an authored `time.request` (what was
//! asked: the system, the settings, how far), then the run's epoch steps as
//! `evolve.transition` snapshots and its named transitions as `time.<kind>`
//! events, every one derived, dated in universe time and carrying its
//! reason. Nothing touches the main chronicle until the GM commits; commit
//! re-stamps the branch onto the chronicle and writes `commit.branch`, and
//! may move the system's "now" there (an authored `system.now` fact).
//!
//! Replay: the request is in the chronicle, so `replay` rebuilds every
//! derived event from the authored ones and must arrive at the same head.

use crate::epoch::{Ageing, AgeingRun, Snapshot, SystemSpec, TimeEvent, TimeSettings};
use serde::{Deserialize, Serialize};
use sse_chronicle::{
    kinds, Chronicle, Event, EventBody, Evidence, Payload, Publisher, SessionStamp, UniverseTime,
};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::AU;
use sse_core::{Address, ContentHash};
use sse_resolve::books::BOOKS_PAGE;
use std::collections::BTreeMap;

pub const REQUEST: &str = "time.request";
/// Beside the mass a look-ahead writes for a star its engines draw on:
/// `{mass, left}`, kg, what it has without them and what was written.
pub const BEFORE_ENGINES: &str = "star.before_engines";

/// What a look-ahead was asked to do. Stored whole in the chronicle.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Request {
    pub format: String,
    pub system: SystemSpec,
    pub settings: TimeSettings,
    /// Star age to run to, Myr.
    pub target_myr: f64,
}

impl Request {
    pub fn new(system: SystemSpec, settings: TimeSettings, target_myr: f64) -> Self {
        Request {
            format: "sse.time-request/1".into(),
            system,
            settings,
            target_myr,
        }
    }
}

/// An open look-ahead.
#[derive(Clone, PartialEq, Debug)]
pub struct LookAhead {
    pub branch: ContentHash,
    pub run: AgeingRun,
    pub request: Request,
}

fn publisher() -> Publisher {
    Publisher::new("sse.time", "age", "1")
}

fn to_value(v: &impl Serialize) -> Result<Value, String> {
    serde_json::to_value(v)
        .and_then(serde_json::from_value)
        .map_err(|e| format!("value: {e}"))
}

fn addr(s: &str) -> Result<Address, String> {
    s.parse().map_err(|e| format!("address {s}: {e:?}"))
}

/// Universe time of a star age (Myr): its birth second plus whole years.
pub fn universe_time(spec: &SystemSpec, age_myr: f64) -> UniverseTime {
    UniverseTime::at_age_myr(spec.birth_s, age_myr)
}

/// The derived events of a request, in order, stamped from `first`.
fn derived(
    req: &Request,
    run: &AgeingRun,
    request_id: ContentHash,
    first: u64,
) -> Result<Vec<Event>, String> {
    let sp = &req.system;
    let mut out: Vec<(UniverseTime, u8, EventBody)> = Vec::new();
    for snap in &run.snapshots {
        let at = universe_time(sp, snap.age_myr);
        let (set, subject) = snapshot_facts(sp, snap)?;
        out.push((
            at,
            1,
            EventBody {
                kind: kinds::EVOLVE_TRANSITION.into(),
                subject,
                occurred_at: at,
                activated_at: at,
                recognised_at: SessionStamp(0),
                causes: vec![request_id],
                payload: Payload {
                    set,
                    data: Some(to_value(&serde_json::json!({"age_myr": snap.age_myr}))?),
                    ..Default::default()
                },
                evidence: Evidence::Derived,
                publisher: publisher(),
            },
        ));
    }
    for e in &run.events {
        out.push((e.age_myr_time(sp), 0, named(e, sp, request_id)?));
    }
    if !run.books.is_empty() {
        let at = req.now();
        out.push((
            at,
            2,
            EventBody {
                kind: BOOKS_PAGE.into(),
                subject: vec![addr(&sp.system)?],
                occurred_at: at,
                activated_at: at,
                recognised_at: SessionStamp(0),
                causes: vec![request_id],
                payload: run.books.payload(),
                evidence: Evidence::Derived,
                publisher: publisher(),
            },
        ));
    }
    // Named transitions before the snapshot at the same instant; stable otherwise.
    out.order_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)));
    out.into_iter()
        .enumerate()
        .map(|(k, (_, _, mut body))| {
            body.recognised_at = SessionStamp(first + k as u64);
            Event::new(body).map_err(|e| format!("{e:?}"))
        })
        .collect()
}

/// BV4: one step of an ageing run as facts, the one writer both a
/// look-ahead's snapshots and a kept look-ahead's write-back use: the star's
/// state in SI (the snapshot's solar units converted by the data sheet in
/// force, the same names adoption writes), each planet's orbit, a swallowed
/// planet only `body.engulfed`, a planet set loose only `body.unbound` (its
/// last orbit no longer describes anything). A planet's moons step with it:
/// swallowed with it, set loose with it. Returns the facts and the subjects,
/// star first, then each planet and the moons that moved with it.
pub fn snapshot_facts(
    sp: &SystemSpec,
    snap: &Snapshot,
) -> Result<(sse_core::body::Facts, Vec<Address>), String> {
    let sheet =
        |id: &str| sse_physics::constant_or_base(id).ok_or_else(|| format!("no sheet row {id}"));
    let star = addr(&sp.star_address)?;
    let s = &snap.star;
    let mut set = BTreeMap::new();
    let left = s.mass * sheet("M_sun")?;
    let mut sf: BTreeMap<String, Value> = [
        ("star.phase", Value::Text(s.phase.clone())),
        (
            "star.luminosity",
            Value::Float(s.luminosity * sheet("L_sun")?),
        ),
        ("body.radius", Value::Float(s.radius_rsun * sheet("R_sun")?)),
        ("star.effective_temperature", Value::Float(s.teff)),
        ("body.mass", Value::Float(left)),
        ("star.colour", Value::Text(s.colour.clone())),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v))
    .collect();
    if !sp.engines.is_empty() {
        let own = sp.star_mass * sheet("M_sun")?;
        sf.insert(
            BEFORE_ENGINES.to_string(),
            Value::Map(BTreeMap::from([
                ("mass".to_string(), Value::Float(own)),
                ("left".to_string(), Value::Float(left)),
            ])),
        );
    }
    set.insert(star.clone(), sf);
    let mut subject = vec![star];
    for p in &snap.planets {
        let a = addr(&p.address)?;
        let mut f = BTreeMap::new();
        f.insert("body.engulfed".to_string(), Value::Bool(p.engulfed));
        if p.unbound {
            f.insert("body.unbound".to_string(), Value::Bool(true));
        } else if !p.engulfed {
            f.insert(
                "orbit.semi_major_axis".to_string(),
                Value::Float(p.a_au * AU),
            );
            f.insert("orbit.eccentricity".to_string(), Value::Float(p.e));
            f.insert(
                "orbit.inclination".to_string(),
                Value::Float(p.i_deg * m::PI / 180.0),
            );
        }
        set.insert(a.clone(), f);
        subject.push(a);
        if p.engulfed || p.unbound {
            let key = if p.engulfed {
                "body.engulfed"
            } else {
                "body.unbound"
            };
            for moon in moons_of(sp, &p.address) {
                let ma = addr(moon)?;
                let mut f = BTreeMap::new();
                f.insert(key.to_string(), Value::Bool(true));
                set.insert(ma.clone(), f);
                subject.push(ma);
            }
        }
    }
    Ok((set, subject))
}

/// The moons a planet's spec carries (BV4), by address.
fn moons_of<'s>(sp: &'s SystemSpec, planet: &'s str) -> impl Iterator<Item = &'s String> {
    sp.planets
        .iter()
        .filter(move |p| p.address == planet)
        .flat_map(|p| p.moons.iter())
}

impl Request {
    /// The date the look-ahead starts from.
    fn now(&self) -> UniverseTime {
        universe_time(&self.system, self.system.age_myr)
    }
}

impl TimeEvent {
    fn age_myr_time(&self, sp: &SystemSpec) -> UniverseTime {
        universe_time(sp, self.age_myr)
    }
}

fn named(e: &TimeEvent, sp: &SystemSpec, request_id: ContentHash) -> Result<EventBody, String> {
    let at = universe_time(sp, e.age_myr);
    let subject = e
        .subjects
        .iter()
        .map(|s| addr(s))
        .collect::<Result<_, _>>()?;
    let mut set = BTreeMap::new();
    if e.kind == "engulfed" {
        let mut f = BTreeMap::new();
        f.insert("body.engulfed".to_string(), Value::Bool(true));
        let swallowed = addr(&e.subjects[0])?;
        // Its moons go down with it (BV4: moons step with their planet).
        for moon in moons_of(sp, &e.subjects[0]) {
            set.insert(addr(moon)?, f.clone());
        }
        set.insert(swallowed, f);
    }
    Ok(EventBody {
        kind: format!("time.{}", e.kind),
        subject,
        occurred_at: at,
        activated_at: at,
        recognised_at: SessionStamp(0),
        causes: vec![request_id],
        payload: Payload {
            set,
            data: Some(to_value(&serde_json::json!({
                "why": e.why,
                "level": e.level,
                "plausible_future": e.plausible_future,
                "age_myr": e.age_myr,
                "numbers": e.numbers,
            }))?),
            ..Default::default()
        },
        evidence: Evidence::Derived,
        publisher: publisher(),
    })
}

fn request_event(
    ch: &Chronicle,
    req: &Request,
    stamp: u64,
    at: UniverseTime,
) -> Result<Event, String> {
    Event::new(EventBody {
        kind: REQUEST.into(),
        subject: vec![addr(&req.system.system)?],
        occurred_at: at,
        activated_at: at,
        recognised_at: SessionStamp(stamp),
        causes: vec![],
        payload: Payload {
            data: Some(to_value(req)?),
            ..Default::default()
        },
        evidence: Evidence::Authored,
        publisher: Publisher::new("gm", "look-ahead", "1"),
    })
    .map_err(|e| format!("{e:?} at {}", ch.len()))
}

/// Open a look-ahead on a branch. `go` sees the work done (deterministic
/// units) and may cancel; a cancelled look-ahead leaves no branch.
pub fn look_ahead(
    ch: &mut Chronicle,
    req: Request,
    go: &mut dyn FnMut(u64) -> bool,
) -> Result<Option<LookAhead>, String> {
    let ageing = Ageing::new(&req.settings, &req.system)?;
    let Some(run) = ageing.run_with(req.target_myr, go)? else {
        return Ok(None);
    };
    let label = format!("age {} to {:.0} Myr", req.system.name, req.target_myr);
    let branch = ch.branch(&label);
    let first = ch.next_stamp().0;
    let now = req.now();
    let r = request_event(ch, &req, first, now)?;
    let rid = ch.branch_append(&branch, r).map_err(|e| format!("{e:?}"))?;
    for e in derived(&req, &run, rid, first + 1)? {
        ch.branch_append(&branch, e).map_err(|e| format!("{e:?}"))?;
    }
    Ok(Some(LookAhead {
        branch,
        run,
        request: req,
    }))
}

/// Commit a look-ahead: its derived events join the main line. Where "now"
/// stands is the campaign clock's business (one clock, `campaign.now`),
/// not a per-system fact.
pub fn commit(ch: &mut Chronicle, la: &LookAhead) -> Result<ContentHash, String> {
    let sp = &la.request.system;
    let now = la.request.now();
    ch.commit(
        &la.branch,
        now,
        vec![addr(&sp.system)?],
        Publisher::new("gm", "look-ahead", "1"),
    )
    .map_err(|e| format!("{e:?}"))
}

/// Rebuild a chronicle from its authored events alone: every `time.request`
/// is run again and its derived events regenerated in place. Any difference
/// from the original shows as a different head (or a commit whose causes are
/// missing).
pub fn replay(original: &Chronicle) -> Result<Chronicle, String> {
    let mut ch = Chronicle::new();
    let evs = original.events();
    let mut k = 0;
    while k < evs.len() {
        let e = &evs[k];
        match e.body.evidence {
            Evidence::Authored | Evidence::AuthoredImpossible => {
                ch.append(e.clone()).map_err(|x| format!("{x:?}"))?;
                if e.body.kind == REQUEST {
                    let v = e.body.payload.data.clone().ok_or("request without data")?;
                    let json = serde_json::to_value(&v).map_err(|x| x.to_string())?;
                    let req: Request = serde_json::from_value(json).map_err(|x| x.to_string())?;
                    let ageing = Ageing::new(&req.settings, &req.system)?;
                    let run = ageing.run(req.target_myr)?;
                    for d in derived(&req, &run, e.id, e.body.recognised_at.0 + 1)? {
                        ch.append(d).map_err(|x| format!("{x:?}"))?;
                    }
                }
            }
            _ => {
                // Derived: regenerated above (or from another engine: copied).
                if !e
                    .body
                    .causes
                    .iter()
                    .any(|c| evs.iter().any(|x| x.id == *c && x.body.kind == REQUEST))
                {
                    ch.append(e.clone()).map_err(|x| format!("{x:?}"))?;
                }
            }
        }
        k += 1;
    }
    Ok(ch)
}
