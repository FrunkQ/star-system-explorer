//! The flight log on the record (V8 flight log, part 2): `log_flight` writes
//! one entry of a construct's log (sse-record `flights`), checked against
//! sse-nav's `Piece` and `LogEvent` shapes; `flight_log` assembles the log
//! and, given a time and a system, says where the craft was.
//!
//! Splitting and joining are one mechanism: a `split` event seeds each new
//! construct's log with the state its parent was in at that moment (an
//! orbit, a landing, a dock, a leg between the stars), and a `join` docks the
//! construct it names to the one whose log it is. The construct half (parts
//! and mass moving) is the kernel's construct ops; this is only the log.

use crate::{err, record_err, Response};
use sse_chronicle::{Chronicle, Publisher, UniverseTime};
use sse_core::time::Instant;
use sse_core::Address;
use sse_nav::flightlog::{
    elements_from_state, push_direction, Course, Ephemeris, FlightLog, LogEvent, Mark,
    MountSettings, Piece, State, What,
};
use sse_nav::flightplan::{solve_leg, Lenient};
use sse_nav::kepler::{add, lambert, norm, sub, V3};
use sse_record::flights::{self, Entry, FlightDraft, FlightEntry};
use std::collections::BTreeMap;

fn bad(m: impl Into<String>) -> Response {
    err("bad_flight", m)
}

/// A construct a split or join names: an address, or a bare key for a
/// sibling of the log's own construct (`centaur` beside `u:sol/construct:voyager-2`).
pub(crate) fn other(root: &Address, construct: &Address, c: &str) -> Result<Address, Response> {
    if c.contains(':') {
        return crate::in_universe(root, c);
    }
    let kind = construct.last().kind().to_string();
    construct
        .parent()
        .and_then(|p| p.child_key(&kind, c).ok())
        .ok_or_else(|| {
            bad(format!(
                "{c}: give an address, or a key for a sibling of {construct}"
            ))
        })
}

/// The log of `construct` from the record's entries written by `at`.
pub(crate) fn assemble(
    record: &Chronicle,
    construct: &Address,
    at: UniverseTime,
) -> (FlightLog, Vec<FlightEntry>) {
    let es = flights::entries(record.events(), construct, at);
    let mut log = FlightLog {
        construct: construct.to_string(),
        name: String::new(),
        about: String::new(),
        pieces: vec![],
        events: vec![],
    };
    for e in &es {
        match e.entry {
            Entry::Piece => {
                if let Ok(p) = serde_json::from_str::<Piece>(&e.body) {
                    log.pieces.push(p);
                }
            }
            Entry::Event => {
                if let Ok(v) = serde_json::from_str::<LogEvent>(&e.body) {
                    log.events.push(v);
                }
            }
            Entry::About => {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&e.body) {
                    if let Some(n) = v["name"].as_str() {
                        log.name = n.to_string();
                    }
                    if let Some(a) = v["about"].as_str() {
                        log.about = a.to_string();
                    }
                }
            }
            Entry::Withdraw => {}
        }
    }
    // By time; pieces written for the same start keep the order written.
    log.pieces.sort_by_key(|p| p.from_s);
    log.events.sort_by_key(|e| e.at_s);
    (log, es)
}

/// An entry as the reply lists it.
pub(crate) fn entry_json(e: &FlightEntry) -> serde_json::Value {
    let mut v = serde_json::json!({
        "event": e.event, "entry": e.entry, "written_s": e.written_s, "writer": e.writer,
        "body": serde_json::from_str::<serde_json::Value>(&e.body).unwrap_or(serde_json::Value::Null),
    });
    if !e.also.is_empty() {
        v["also"] = e
            .also
            .iter()
            .map(|a| a.to_string())
            .collect::<Vec<_>>()
            .into();
    }
    if let Some(r) = &e.reason {
        v["reason"] = r.clone().into();
    }
    v
}

pub(crate) struct Write<'a> {
    pub root: &'a Address,
    pub construct: &'a str,
    pub piece: Option<serde_json::Value>,
    pub event: Option<serde_json::Value>,
    pub name: Option<String>,
    pub about: Option<String>,
    pub withdraw: Option<String>,
    pub writer: String,
    pub reason: Option<String>,
    pub at_s: i64,
}

/// Write one entry (and, for a split or a join, the entries it seeds in the
/// other constructs' logs). Returns the entry's id, the seeded ids and notes.
pub(crate) fn write(
    record: &mut Chronicle,
    w: Write,
) -> Result<(String, Vec<String>, Vec<String>), Response> {
    let construct = crate::in_universe(w.root, w.construct)?;
    let at = UniverseTime::seconds(w.at_s);
    let publisher = Publisher::new(&w.writer, "log_flight", "1");
    let given = [
        w.piece.is_some(),
        w.event.is_some(),
        w.name.is_some() || w.about.is_some(),
        w.withdraw.is_some(),
    ];
    if given.iter().filter(|g| **g).count() != 1 {
        return Err(bad(
            "give one of a piece, an event, a name and about line, or an entry to withdraw",
        ));
    }
    let mut also = vec![];
    let mut seeds: Vec<(Address, Piece)> = vec![];
    let mut notes = vec![];
    let (entry, body) = if let Some(p) = w.piece {
        let piece: Piece = serde_json::from_value(p).map_err(|e| bad(format!("piece: {e}")))?;
        if piece.to_s.is_some_and(|t| t < piece.from_s) {
            return Err(bad("a piece ends after it starts"));
        }
        (Entry::Piece, serde_json::to_string(&piece).expect("plain"))
    } else if let Some(v) = w.event {
        let ev: LogEvent = serde_json::from_value(v).map_err(|e| bad(format!("event: {e}")))?;
        let (log, _) = assemble(record, &construct, UniverseTime::seconds(i64::MAX));
        let seed = |state: State, why: String| Piece {
            from_s: ev.at_s,
            to_s: None,
            state,
            mark: ev.mark,
            src: ev.src.clone(),
            why: Some(why),
            writer: Some(w.writer.clone()),
        };
        match &ev.what {
            What::Split { into } => {
                let here = log.piece_at(ev.at_s).map(|(_, p)| p.state.clone());
                for c in into {
                    let a = other(w.root, &construct, c)?;
                    if a == construct {
                        return Err(bad("a construct does not split into itself"));
                    }
                    also.push(a.clone());
                    match &here {
                        Some(s @ (State::Orbit { .. } | State::Landed { .. } | State::Docked { .. } | State::Mounted { .. } | State::BetweenStars { .. })) => {
                            seeds.push((a.clone(), seed(s.clone(), format!("split from {construct}"))));
                        }
                        Some(_) => notes.push(format!("{a} split from {construct} on a course or past its end: give it its own first piece")),
                        None => notes.push(format!("{construct}'s log says nothing at the split, so {a}'s log starts empty")),
                    }
                }
            }
            What::Join { with } => {
                let a = other(w.root, &construct, with)?;
                if a == construct {
                    return Err(bad("a construct does not join itself"));
                }
                also.push(a.clone());
                seeds.push((
                    a,
                    seed(
                        State::Docked {
                            to: construct.to_string(),
                        },
                        format!("joined {construct}"),
                    ),
                ));
            }
            _ => {}
        }
        (Entry::Event, serde_json::to_string(&ev).expect("plain"))
    } else if let Some(id) = w.withdraw {
        let d = FlightDraft {
            construct: construct.clone(),
            entry: Entry::Withdraw,
            body: String::new(),
            also: vec![],
            withdraws: Some(id),
            writer: w.writer.clone(),
            reason: w.reason.clone(),
        };
        let h = flights::write(record, &d, at, &publisher).map_err(record_err)?;
        return Ok((h.hex(), vec![], vec![]));
    } else {
        let mut v = serde_json::json!({});
        if let Some(n) = w.name {
            v["name"] = n.into();
        }
        if let Some(a) = w.about {
            v["about"] = a.into();
        }
        (Entry::About, v.to_string())
    };
    let d = FlightDraft {
        construct: construct.clone(),
        entry,
        body,
        also,
        withdraws: None,
        writer: w.writer.clone(),
        reason: w.reason.clone(),
    };
    let h = flights::write(record, &d, at, &publisher).map_err(record_err)?;
    let mut seeded = vec![];
    for (a, p) in seeds {
        let d = FlightDraft {
            construct: a,
            entry: Entry::Piece,
            body: serde_json::to_string(&p).expect("plain"),
            also: vec![construct.clone()],
            withdraws: None,
            writer: w.writer.clone(),
            reason: w.reason.clone(),
        };
        seeded.push(
            flights::write(record, &d, at, &publisher)
                .map_err(record_err)?
                .hex(),
        );
    }
    Ok((h.hex(), seeded, notes))
}

/// Where the craft was at `t_s` in this system; while it is docked or
/// mounted, at its compound root's position (CM2).
pub(crate) fn where_at(
    record: &Chronicle,
    root: &Address,
    log: &FlightLog,
    t_s: i64,
    eph: &dyn Ephemeris,
) -> serde_json::Value {
    serde_json::to_value(where_followed(record, root, log, t_s, eph)).expect("plain")
}

// ------------------------------------------------------------ CM2: mounts

/// The nav settings' `mounts` block in force (base-nav), if the stack has one.
pub(crate) fn mount_settings() -> Option<MountSettings> {
    sse_physics::settings("nav")
        .and_then(|n| serde_json::to_value(n).ok())
        .and_then(|n| MountSettings::from_nav(&n).ok())
}

/// The construct a docked or mounted piece names, as an address.
fn carrier_of(root: &Address, c: &Address, s: &State) -> Option<Address> {
    match s {
        State::Docked { to } | State::Mounted { to, .. } => other(root, c, to).ok(),
        _ => None,
    }
}

/// How deep a chain of carriers is followed (a broken record never hangs a read).
const DEPTH: usize = 32;

/// The piece that says where `c` is at `t_s`: its own, or, while it is
/// docked or mounted, its carrier's, up to the root of the compound. With the
/// construct whose log holds it.
fn root_piece(
    record: &Chronicle,
    root: &Address,
    c: &Address,
    t_s: i64,
) -> Option<(Address, FlightLog, Piece)> {
    let mut cur = c.clone();
    for _ in 0..DEPTH {
        let (log, _) = assemble(record, &cur, UniverseTime::seconds(i64::MAX));
        let p = log.piece_at(t_s).map(|(_, p)| p.clone())?;
        match carrier_of(root, &cur, &p.state) {
            Some(up) if up != *c => cur = up,
            _ => return Some((cur, log, p)),
        }
    }
    None
}

/// Where `c` was at `t_s`: its own log's answer, with the position and
/// velocity of the compound's root while it is docked or mounted (design 6.1).
pub(crate) fn where_followed(
    record: &Chronicle,
    root: &Address,
    log: &FlightLog,
    t_s: i64,
    eph: &dyn Ephemeris,
) -> sse_nav::flightlog::At {
    // Every course that can be is read from its kept numbers (TV1); a planned leg written before they were kept is solved here.
    let (log, _) = log.solved(eph, parking_radii(), None);
    let mut at = log.at(t_s, eph);
    if at.r_m.is_none() {
        let own: Option<Address> = log.construct.parse().ok();
        let up = own
            .zip(log.piece_at(t_s))
            .and_then(|(own, (_, p))| carrier_of(root, &own, &p.state));
        if let Some((_, l, _)) = up.and_then(|up| root_piece(record, root, &up, t_s)) {
            let (l, _) = l.solved(eph, parking_radii(), None);
            let there = l.at(t_s, eph);
            at.r_m = there.r_m;
            at.v_m_s = there.v_m_s;
        }
    }
    at
}

fn draft(construct: &Address, entry: Entry, body: String, also: Vec<Address>) -> FlightDraft {
    FlightDraft {
        construct: construct.clone(),
        entry,
        body,
        also,
        withdraws: None,
        writer: "gm".into(),
        reason: None,
    }
}

/// Write a release into the flight logs (design 6.2): a `split` event on the
/// carrier's log naming the released construct, and the released
/// construct's first free piece, seeded from the compound root's state at
/// that second, changed by the separation push (along the flight for the
/// front, against it behind, outward for the rest). With no system the
/// state is copied and the push noted; on a course a system is needed.
/// Nothing is written when neither has a log. Returns the entry ids and notes.
#[allow(clippy::too_many_arguments)]
pub(crate) fn on_release(
    record: &mut Chronicle,
    root: &Address,
    carrier: &Address,
    carried: &Address,
    place: &str,
    push_m_s: Option<f64>,
    at_s: i64,
    eph: Option<&dyn Ephemeris>,
) -> Result<(Vec<String>, Vec<String>), Response> {
    let mut notes = vec![];
    let Some((who, wlog, piece)) = root_piece(record, root, carrier, at_s) else {
        let (own, _) = assemble(record, carried, UniverseTime::seconds(i64::MAX));
        if !own.pieces.is_empty() {
            notes.push(format!(
                "{carrier}'s flight log says nothing at that second, so {carried}'s log gets no free piece: give it one"
            ));
        }
        return Ok((vec![], notes));
    };
    let push = match push_m_s.or_else(|| mount_settings().map(|s| s.push_m_s)) {
        Some(p) => p,
        None => {
            notes.push(
                "no separation push and no nav.mounts settings on the stack, so no push".into(),
            );
            0.0
        }
    };
    let seeded = |r: V3, v: V3, mu: f64, around: &str| -> Option<State> {
        let d = push_direction(place, r, v);
        let v2 = [v[0] + d[0] * push, v[1] + d[1] * push, v[2] + d[2] * push];
        elements_from_state(r, v2, mu, at_s).map(|elements| State::Orbit {
            around: around.to_string(),
            elements,
        })
    };
    let state = match (&piece.state, eph) {
        (State::Orbit { around, elements }, Some(e)) => match e.mu_of(around) {
            Some(mu) => {
                let (r, v) = elements.state(mu, (at_s - elements.epoch_s) as f64);
                seeded(r, v, mu, around)
            }
            None => {
                notes.push(format!(
                    "the system holds no {around}, so the orbit is copied without the push"
                ));
                Some(piece.state.clone())
            }
        },
        (State::Orbit { .. }, None) => {
            if push > 0.0 {
                notes.push("no system given, so the orbit is copied without the push".into());
            }
            Some(piece.state.clone())
        }
        (State::Course { .. }, Some(e)) => {
            let at = wlog.at(at_s, e);
            match (at.r_m, at.v_m_s) {
                (Some(r), Some(v)) => seeded(r, v, e.star_mu(), "star"),
                _ => None,
            }
        }
        (s @ (State::Landed { .. } | State::BetweenStars { .. }), _) => Some(s.clone()),
        _ => None,
    };
    let Some(state) = state else {
        notes.push(format!(
            "{who}'s log at that second cannot seed {carried} (a course needs a system; a track or an end cannot): give it its own first piece"
        ));
        return Ok((vec![], notes));
    };
    let why = format!(
        "released from {carrier} ({place}){}",
        if push > 0.0 {
            format!(", pushed {push} m/s")
        } else {
            String::new()
        }
    );
    let at = UniverseTime::seconds(at_s);
    let publisher = Publisher::new("gm", "release", "1");
    let ev = LogEvent {
        at_s,
        what: What::Split {
            into: vec![carried.to_string()],
        },
        mark: Mark::Authored,
        src: None,
        why: Some(why.clone()),
        writer: Some("gm".into()),
    };
    let p = Piece {
        from_s: at_s,
        to_s: None,
        state,
        mark: Mark::Authored,
        src: None,
        why: Some(why),
        writer: Some("gm".into()),
    };
    let a = flights::write(
        record,
        &draft(
            carrier,
            Entry::Event,
            serde_json::to_string(&ev).expect("plain"),
            vec![carried.clone()],
        ),
        at,
        &publisher,
    )
    .map_err(record_err)?;
    let b = flights::write(
        record,
        &draft(
            carried,
            Entry::Piece,
            serde_json::to_string(&p).expect("plain"),
            vec![carrier.clone()],
        ),
        at,
        &publisher,
    )
    .map_err(record_err)?;
    Ok((vec![a.hex(), b.hex()], notes))
}

/// How far apart and how fast two constructs were at `t_s`, by their logs.
fn gap(
    record: &Chronicle,
    root: &Address,
    a: &Address,
    b: &Address,
    t_s: i64,
    eph: &dyn Ephemeris,
) -> Option<(f64, f64)> {
    let pos = |c: &Address| {
        let (log, _) = assemble(record, c, UniverseTime::seconds(i64::MAX));
        let at = where_followed(record, root, &log, t_s, eph);
        Some((at.r_m?, at.v_m_s?))
    };
    let ((ra, va), (rb, vb)) = (pos(a)?, pos(b)?);
    Some((norm(sub(ra, rb)), norm(sub(va, vb))))
}

/// The cheapest rendezvous of one transfer arc from where `chaser` is at
/// `t_s` to where `target` will be, over flight times that are fractions of
/// the target's orbital period: `(leave_s, arrive_s, dv_m_s)`, the Δv to
/// leave plus the Δv to match. None unless the target's compound root is on
/// a closed orbit.
fn rendezvous(
    record: &Chronicle,
    root: &Address,
    chaser: &Address,
    target: &Address,
    t_s: i64,
    eph: &dyn Ephemeris,
    fractions: &[f64],
) -> Option<(i64, i64, f64)> {
    let (_, _, p) = root_piece(record, root, target, t_s)?;
    let State::Orbit { around, elements } = &p.state else {
        return None;
    };
    let mu = eph.mu_of(around)?;
    if !(elements.e < 1.0 && elements.a_m > 0.0) {
        return None;
    }
    let a = elements.a_m;
    let period = sse_core::math::TAU * sse_core::math::sqrt(a * a * a / mu);
    // Everything around the target's body, with no absolute date held as a
    // double: the target from its own elements (dates as differences), the
    // chaser by its offset from the target in the star's frame.
    let target_rel = |t: i64| elements.state(mu, (t - elements.epoch_s) as f64);
    let star = |c: &Address, t: i64| {
        let (log, _) = assemble(record, c, UniverseTime::seconds(i64::MAX));
        let at = where_followed(record, root, &log, t, eph);
        Some((at.r_m?, at.v_m_s?))
    };
    let ((rc, vc), (rt, vt)) = (star(chaser, t_s)?, star(target, t_s)?);
    let (rt0, vt0) = target_rel(t_s);
    let (r1, v1c) = (add(sub(rc, rt), rt0), add(sub(vc, vt), vt0));
    let mut best: Option<(i64, i64, f64)> = None;
    for f in fractions {
        let tof = sse_core::math::round(f * period) as i64;
        if tof <= 0 {
            continue;
        }
        let (r2, v2t) = target_rel(t_s + tof);
        let Some((v1, v2)) = lambert(r1, r2, tof as f64, mu) else {
            continue;
        };
        let dv = norm(sub(v1, v1c)) + norm(sub(v2t, v2));
        if dv.is_finite() && best.is_none_or(|b| dv < b.2) {
            best = Some((t_s, t_s + tof, dv));
        }
    }
    best
}

/// Check a capture against both flight logs (design 6.3): both craft within
/// `capture_reach_m` and `capture_speed_m_s` of each other at that second.
/// Not within reach: refused, with how far apart they are and a rendezvous
/// offer, unless the GM writes it `authored`. Unchecked (with a note) when
/// there is no system, no settings or a log that cannot say.
#[allow(clippy::too_many_arguments)]
pub(crate) fn check_capture(
    record: &Chronicle,
    root: &Address,
    carrier: &Address,
    carried: &Address,
    at_s: i64,
    eph: Option<&dyn Ephemeris>,
    authored: bool,
    notes: &mut Vec<String>,
) -> Result<(), Response> {
    let Some(eph) = eph else {
        notes.push("no system given, so where the two craft were is not checked".into());
        return Ok(());
    };
    let Some(s) = mount_settings() else {
        notes.push(
            "no nav.mounts settings on the stack, so the capture's reach is not checked".into(),
        );
        return Ok(());
    };
    let Some((d, v)) = gap(record, root, carried, carrier, at_s, eph) else {
        notes.push(
            "a flight log cannot say where one of the craft was, so the capture is not checked"
                .into(),
        );
        return Ok(());
    };
    if d <= s.capture_reach_m && v <= s.capture_speed_m_s {
        return Ok(());
    }
    let apart = format!(
        "{carried} is {} m from {carrier} and {} m/s apart at that second (a capture needs {} m and {} m/s)",
        sse_core::math::round(d), sse_core::math::round(v * 100.0) / 100.0,
        s.capture_reach_m, s.capture_speed_m_s
    );
    if authored {
        notes.push(format!("written as authored: {apart}"));
        return Ok(());
    }
    let offer = match rendezvous(record, root, carried, carrier, at_s, eph, &s.rendezvous_tof_fractions) {
        Some((l, a, dv)) => format!(
            "; a rendezvous leaving at {l} s and meeting at {a} s costs {} m/s from {carried}'s own tanks",
            sse_core::math::round(dv * 10.0) / 10.0
        ),
        None => String::new(),
    };
    Err(err(
        "capture_apart",
        format!("{apart}{offer}; plan the rendezvous, or write the capture with authored: true"),
    ))
}

/// Write a capture into the flight logs: a `join` event on the carrier's
/// log and a `mounted` piece on the carried construct's, when either has a log.
pub(crate) fn on_capture(
    record: &mut Chronicle,
    root: &Address,
    carrier: &Address,
    carried: &Address,
    place: &str,
    port: Option<&str>,
    at_s: i64,
) -> Result<Vec<String>, Response> {
    let any = |c: &Address| {
        !assemble(record, c, UniverseTime::seconds(i64::MAX))
            .0
            .pieces
            .is_empty()
    };
    if !(any(carried) || root_piece(record, root, carrier, at_s).is_some() || any(carrier)) {
        return Ok(vec![]);
    }
    let at = UniverseTime::seconds(at_s);
    let publisher = Publisher::new("gm", "mount", "1");
    let why = format!("captured by {carrier} ({place})");
    let ev = LogEvent {
        at_s,
        what: What::Join {
            with: carried.to_string(),
        },
        mark: Mark::Authored,
        src: None,
        why: Some(why.clone()),
        writer: Some("gm".into()),
    };
    let p = Piece {
        from_s: at_s,
        to_s: None,
        state: State::Mounted {
            to: carrier.to_string(),
            place: place.to_string(),
            port: port.map(str::to_string),
        },
        mark: Mark::Authored,
        src: None,
        why: Some(why),
        writer: Some("gm".into()),
    };
    let a = flights::write(
        record,
        &draft(
            carrier,
            Entry::Event,
            serde_json::to_string(&ev).expect("plain"),
            vec![carried.clone()],
        ),
        at,
        &publisher,
    )
    .map_err(record_err)?;
    let b = flights::write(
        record,
        &draft(
            carried,
            Entry::Piece,
            serde_json::to_string(&p).expect("plain"),
            vec![carrier.clone()],
        ),
        at,
        &publisher,
    )
    .map_err(record_err)?;
    Ok(vec![a.hex(), b.hex()])
}

// ------------------------------------------------- TV1, TV3: flying, drawn

/// The parking orbit's size in body radii from the nav settings in force
/// (base-nav `parking_radii`), the rule the planner prices escape and capture by.
pub(crate) fn parking_radii() -> Option<f64> {
    sse_physics::settings("nav")
        .and_then(|n| serde_json::to_value(n).ok())
        .and_then(|n| n["parking_radii"].as_f64())
        .filter(|x| x.is_finite() && *x > 0.0)
}

/// Logs held beside the record for one source (a pack's recorded flights).
#[derive(Clone, Default)]
pub(crate) struct Held {
    logs: Vec<FlightLog>,
    /// By construct key and by catalogue id (`gcat:...`): what a docking names.
    by_id: BTreeMap<String, usize>,
    public: bool,
    /// The one system they are read in, if any.
    system: Option<String>,
    /// The logs solved, by system.
    solved: BTreeMap<String, Vec<FlightLog>>,
}

/// What the drawing reads keep beside the record (a cache, never hashed).
#[derive(Clone, Default)]
pub(crate) struct Drawn {
    held: BTreeMap<String, Held>,
    /// Record logs solved, by construct and system, with the entries they were solved from.
    solved: BTreeMap<(String, String), (usize, String, FlightLog)>,
}

impl Drawn {
    /// Hold a source's logs (replacing what it held); an empty list lets it go.
    pub(crate) fn hold(
        &mut self,
        source: &str,
        system: Option<&str>,
        logs: &[serde_json::Value],
        public: bool,
    ) -> (usize, Vec<String>) {
        if logs.is_empty() {
            self.held.remove(source);
            return (0, vec![]);
        }
        let mut h = Held {
            public,
            system: system.map(str::to_string),
            ..Held::default()
        };
        let mut skipped = vec![];
        for v in logs {
            match serde_json::from_value::<FlightLog>(v.clone()) {
                Ok(l) => {
                    let i = h.logs.len();
                    h.by_id.insert(l.construct.clone(), i);
                    if let Some(g) = v["gcat"].as_str() {
                        let g = if g.starts_with("gcat:") {
                            g.to_string()
                        } else {
                            format!("gcat:{g}")
                        };
                        h.by_id.insert(g, i);
                    }
                    h.logs.push(l);
                }
                Err(e) => skipped.push(format!(
                    "{}: {e}",
                    v["construct"].as_str().unwrap_or("a log")
                )),
            }
        }
        let n = h.logs.len();
        self.held.insert(source.to_string(), h);
        (n, skipped)
    }
}

fn held_solved<'a>(
    h: &'a mut Held,
    key: Option<&str>,
    eph: &dyn Ephemeris,
) -> std::borrow::Cow<'a, [FlightLog]> {
    let solve = |logs: &[FlightLog]| -> Vec<FlightLog> {
        logs.iter()
            .map(|l| l.solved(eph, parking_radii(), None).0)
            .collect()
    };
    match key {
        Some(k) => {
            if !h.solved.contains_key(k) {
                let s = solve(&h.logs);
                h.solved.insert(k.to_string(), s);
            }
            std::borrow::Cow::Borrowed(h.solved[k].as_slice())
        }
        None => std::borrow::Cow::Owned(solve(&h.logs)),
    }
}

/// Whether held logs are read in the system asked about (logs held for one system are read nowhere else).
fn reads_here(h: &Held, system: Option<&str>) -> bool {
    h.system.as_deref().is_none_or(|s| Some(s) == system)
}

/// A record log solved, from the cache while its entries are unchanged.
fn record_solved(
    u: &mut crate::Universe,
    c: &Address,
    key: Option<&str>,
    eph: &dyn Ephemeris,
) -> FlightLog {
    let (log, es) = assemble(&u.record, c, UniverseTime::seconds(i64::MAX));
    let stamp = (
        es.len(),
        es.last().map(|e| e.event.clone()).unwrap_or_default(),
    );
    let Some(k) = key else {
        return log.solved(eph, parking_radii(), None).0;
    };
    let slot = (c.to_string(), k.to_string());
    if let Some((n, last, l)) = u.flights.solved.get(&slot) {
        if (*n, last.clone()) == stamp {
            return l.clone();
        }
    }
    let s = log.solved(eph, parking_radii(), None).0;
    u.flights.solved.insert(slot, (stamp.0, stamp.1, s.clone()));
    s
}

/// A solved leg: its pieces, its marks, and notes.
type Solved = (Vec<serde_json::Value>, Vec<serde_json::Value>, Vec<String>);

/// `solve_flight`: one planned piece solved into the pieces to write.
pub(crate) fn solve_one(
    piece: &serde_json::Value,
    nav: &sse_nav::NavSystem,
    accel_g: Option<f64>,
) -> Result<Solved, Response> {
    let p: Piece = serde_json::from_value(piece.clone()).map_err(|e| bad(format!("piece: {e}")))?;
    let State::Course {
        course: Course::Planned { course },
    } = &p.state
    else {
        return Err(bad(
            "solve_flight takes a planned course (state kind course, course kind planned)",
        ));
    };
    if !course.is_object() {
        return Err(bad(
            "the planned course names no leg (from, to, course) to solve",
        ));
    }
    let eph = Lenient { inner: nav };
    let accel = accel_g
        .filter(|g| g.is_finite() && *g > 0.0)
        .map(|g| g * sse_nav::G0);
    Ok(match solve_leg(course, &p, &eph, parking_radii(), accel) {
        Ok(ps) => {
            let marks = leg_marks(&ps, &eph);
            (
                ps.iter()
                    .map(|x| serde_json::to_value(x).expect("plain"))
                    .collect(),
                marks,
                vec![],
            )
        }
        Err(e) => (vec![piece.clone()], vec![], vec![e]),
    })
}

/// The dated marks of a solved leg (TV2), for the flight computer's strip:
/// departure, the leaving burn, turnover, the capture burn and arrival, each
/// with its words and, for a burn, its size.
fn leg_marks(ps: &[Piece], eph: &dyn Ephemeris) -> Vec<serde_json::Value> {
    let travelling = |p: &&Piece| matches!(p.state, State::Course { .. });
    let (Some(first), Some(last)) = (ps.iter().find(travelling), ps.iter().rev().find(travelling))
    else {
        return vec![];
    };
    let (from, to) = (first.from_s, last.to_s.unwrap_or(last.from_s));
    let log = FlightLog {
        construct: String::new(),
        name: String::new(),
        about: String::new(),
        pieces: ps.to_vec(),
        events: vec![],
    };
    let tr = log.track(eph, from, to, from, 2);
    let mut out = vec![serde_json::json!({ "kind": "depart", "at_s": from, "words": "leaves" })];
    out.extend(
        tr.marks
            .iter()
            .map(|m| serde_json::to_value(m).expect("plain")),
    );
    let there = log.at(to, eph).with.map(|w| eph.name_of(&w));
    out.push(
        serde_json::json!({ "kind": "arrive", "at_s": to, "words": match there {
        Some(w) => format!("arrives at {w}"),
        None => "arrives".into(),
    } }),
    );
    out
}

pub(crate) struct TrackAsk {
    pub at_s: i64,
    pub from_s: Option<i64>,
    pub to_s: Option<i64>,
    pub all: bool,
    pub points: u32,
}

/// `flight_track`: a construct's log (the record's, else a held one) solved and drawn.
pub(crate) fn track(
    u: &mut crate::Universe,
    construct: &str,
    nav: &sse_nav::NavSystem,
    key: Option<&str>,
    system: Option<&str>,
    ask: TrackAsk,
) -> Result<serde_json::Value, Response> {
    let eph = Lenient { inner: nav };
    let on_record = crate::in_universe(&u.root, construct).ok().filter(|c| {
        !flights::entries(u.record.events(), c, UniverseTime::seconds(i64::MAX)).is_empty()
    });
    let log = match on_record {
        Some(c) => record_solved(u, &c, key, &eph),
        None => {
            let mut found = None;
            for h in u.flights.held.values_mut() {
                if !reads_here(h, system) {
                    continue;
                }
                if let Some(&i) = h.by_id.get(construct) {
                    found = Some(held_solved(h, key, &eph)[i].clone());
                    break;
                }
            }
            found.ok_or_else(|| {
                bad(format!(
                    "{construct} has no flight log on the record or held"
                ))
            })?
        }
    };
    let span = if ask.all {
        log.pieces.first().map(|p| {
            let end = log
                .pieces
                .last()
                .map(|l| l.to_s.unwrap_or(l.from_s))
                .unwrap_or(p.from_s);
            (p.from_s, end.max(ask.at_s))
        })
    } else {
        log.track_span(ask.at_s)
    };
    let (from, to) = match (ask.from_s, ask.to_s, span) {
        (Some(a), Some(b), _) => (a, b),
        (a, b, Some((x, y))) => (a.unwrap_or(x), b.unwrap_or(y)),
        (a, b, None) => (a.unwrap_or(ask.at_s), b.unwrap_or(ask.at_s)),
    };
    let tr = log.track(&eph, from, to, ask.at_s, ask.points as usize);
    Ok(serde_json::to_value(tr).expect("plain"))
}

fn ship_json(
    construct: &str,
    name: &str,
    source: &str,
    at: &sse_nav::flightlog::At,
    stood_in: bool,
) -> serde_json::Value {
    let mut v = serde_json::to_value(at).expect("plain");
    v["construct"] = construct.into();
    v["name"] = name.into();
    v["source"] = source.into();
    if stood_in {
        v["stood_in"] = true.into();
    }
    v
}

/// Whether a read says the craft is somewhere in its log's span (not before it, gone or unlogged).
fn flying(kind: &str) -> bool {
    !matches!(kind, "before" | "gone" | "unlogged")
}

/// `ships_at`: every ship placed in this system at `at_s`.
#[allow(clippy::type_complexity)]
pub(crate) fn ships_at(
    u: &mut crate::Universe,
    nav: &sse_nav::NavSystem,
    key: Option<&str>,
    system: Option<&str>,
    at_s: i64,
    shown: Option<&[String]>,
) -> (
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    usize,
    Vec<String>,
) {
    let eph = Lenient { inner: nav };
    let mut ships = vec![];
    let mut elsewhere = vec![];
    let mut notes = vec![];
    // The record's ships, each listed.
    let root = u.root.clone();
    for c in flights::logged(u.record.events(), &root) {
        let cs = c.to_string();
        if shown.is_some_and(|s| !s.contains(&cs)) {
            continue;
        }
        let log = record_solved(u, &c, key, &eph);
        let mut at = log.at(at_s, &eph);
        if at.r_m.is_none() {
            // Docked or mounted: where its carrier is (CM2).
            let up = log
                .piece_at(at_s)
                .and_then(|(_, p)| carrier_of(&root, &c, &p.state));
            if let Some((_, l, _)) = up.and_then(|up| root_piece(&u.record, &root, &up, at_s)) {
                let (l, _) = l.solved(&eph, parking_radii(), None);
                let there = l.at(at_s, &eph);
                at.r_m = there.r_m;
                at.v_m_s = there.v_m_s;
            }
        }
        if !flying(&at.kind) {
            continue;
        }
        let stood = at.with.as_deref().is_some_and(|w| eph.stood_in(w));
        if at.r_m.is_some() {
            ships.push(ship_json(&cs, &log.name, "record", &at, stood));
        } else {
            elsewhere.push(ship_json(&cs, &log.name, "record", &at, false));
        }
    }
    // Held logs: those travelling are listed; those at a world are gathered there as counts.
    let mut gathered: BTreeMap<String, (usize, BTreeMap<String, usize>, Vec<String>)> =
        BTreeMap::new();
    let mut held_elsewhere = 0;
    let players = shown.is_some();
    let sources: Vec<String> = u.flights.held.keys().cloned().collect();
    for src in sources {
        let h = u.flights.held.get_mut(&src).expect("listed");
        if (players && !h.public) || !reads_here(h, system) {
            continue;
        }
        let by_id = h.by_id.clone();
        let logs = held_solved(h, key, &eph).into_owned();
        for l in &logs {
            let mut at = l.at(at_s, &eph);
            if !flying(&at.kind) {
                continue;
            }
            // Docked or mounted: at what it is docked to, up a few carriers.
            let mut hops = 0;
            let mut cur = at.clone();
            while cur.r_m.is_none() && hops < 4 {
                let Some(to) = cur
                    .with
                    .clone()
                    .filter(|_| matches!(cur.kind.as_str(), "docked" | "mounted"))
                else {
                    break;
                };
                let Some(&i) = by_id.get(&to) else { break };
                cur = logs[i].at(at_s, &eph);
                hops += 1;
            }
            if at.r_m.is_none() {
                at.r_m = cur.r_m;
                at.v_m_s = cur.v_m_s;
            }
            let Some(_) = at.r_m else {
                held_elsewhere += 1;
                continue;
            };
            // At a world (not the star): gathered by the body it is with.
            let world = match at.kind.as_str() {
                "orbit" | "landed" => at.with.clone(),
                "docked" | "mounted" => cur
                    .with
                    .clone()
                    .filter(|_| matches!(cur.kind.as_str(), "orbit" | "landed")),
                _ => None,
            }
            .filter(|w| eph.resolve(w).is_some_and(|(n, _)| n != "star"));
            match world {
                Some(w) => {
                    let g = gathered.entry(w).or_default();
                    g.0 += 1;
                    *g.1.entry(at.kind.clone()).or_default() += 1;
                    if g.2.len() < 12 {
                        g.2.push(if l.name.is_empty() {
                            l.construct.clone()
                        } else {
                            l.name.clone()
                        });
                    }
                }
                None => {
                    let stood = at.with.as_deref().is_some_and(|w| eph.stood_in(w));
                    ships.push(ship_json(&l.construct, &l.name, &src, &at, stood));
                }
            }
        }
    }
    let gathered: Vec<serde_json::Value> = gathered
        .into_iter()
        .map(|(w, (n, kinds, names))| {
            let (with, stood) = match eph.resolve(&w) {
                Some((n, s)) => (n, s),
                None => (w.clone(), false),
            };
            let place = eph.body(&with, Instant::seconds(at_s)).map(|b| b.0);
            serde_json::json!({ "with": w, "count": n, "kinds": kinds, "names": names, "r_m": place, "stood_in": stood })
        })
        .collect();
    if ships.iter().any(|s| s["stood_in"] == true) {
        notes.push(
            "a craft round a moon this system's flight figures do not hold is drawn at its planet"
                .into(),
        );
    }
    (ships, elsewhere, gathered, held_elsewhere, notes)
}

impl crate::Kernel {
    /// The system a flight read is placed in, with a key for the caches:
    /// a NAV fixture, an inline nav system (never cached) or a universe system.
    pub(crate) fn flight_nav(
        &mut self,
        fixture: Option<&str>,
        nav: Option<&serde_json::Value>,
        system: Option<&str>,
    ) -> Result<(sse_nav::NavSystem, Option<String>), Response> {
        let u = self.universe()?;
        match (fixture, nav, system) {
            (Some(f), None, None) => {
                let (s, _) = crate::nav::nav_system(crate::nav::Source::Fixture(f))?;
                Ok((s, Some(format!("fixture:{f}"))))
            }
            (None, Some(n), None) => {
                let (s, _) = crate::nav::nav_system(crate::nav::Source::Inline(n))?;
                Ok((s, None))
            }
            (None, None, Some(sys)) => {
                let a = crate::in_universe(&u.root, sys)?;
                if !u.runs.contains_key(sys) {
                    if let Some(req) = crate::adopt::formation_request(&u.chronicle, &a) {
                        let (_, run, _) = crate::systems::form(req.into())?;
                        u.runs.insert(sys.to_string(), run);
                    }
                }
                let (s, _) = crate::nav::nav_system(crate::nav::Source::System {
                    ch: &u.chronicle,
                    system: &a,
                    at_s: None,
                    run: u.runs.get(sys),
                    ports: &[],
                    air: false,
                })?;
                // The system's facts can change with an edit, so its key carries the chronicle's head.
                let head = u.chronicle.events().len();
                Ok((s, Some(format!("system:{sys}@{head}"))))
            }
            _ => Err(crate::err(
                "bad_request",
                "give one of a fixture, a nav system or a universe system",
            )),
        }
    }
}

// ------------------------------------------------------- TV2: where it is now

/// The stage a piece puts a craft in, for the flight computer: parked,
/// landed, docked or mounted at a place; coasting, burning or falling in
/// for its capture between places; between the stars; gone.
fn stage(p: &Piece, t_s: i64) -> &'static str {
    match &p.state {
        State::Orbit { .. } => {
            if stage_of_orbit(p) == Some(true) {
                "coasting"
            } else {
                "parked"
            }
        }
        State::Course { course } => match course {
            Course::Coast { around, to, .. }
                if around != "star" && to.as_deref() == Some(around.as_str()) =>
            {
                "before_capture"
            }
            Course::Torch { burn_s, .. } => {
                let into = (t_s - p.from_s) as f64;
                let left = p.to_s.map_or(f64::INFINITY, |e| (e - t_s) as f64);
                if into < *burn_s || left < *burn_s {
                    "burning"
                } else {
                    "coasting"
                }
            }
            Course::Spiral { .. } => "burning",
            _ => "coasting",
        },
        State::Landed { .. } => "landed",
        State::Docked { .. } => "docked",
        State::Mounted { .. } => "mounted",
        State::BetweenStars { .. } => "between_stars",
        State::Track { .. } => "coasting",
        State::Gone { .. } => "gone",
    }
}

/// `flight_now` (TV2): where a construct is in its flights at `at_s`, read
/// from its log on the record and nothing else, so the log is the one
/// record of where a ship (the party's included) is. `at` is the place it
/// is at while parked, landed, docked or mounted (the address its log
/// names); the next mark ahead, when the flight under way arrives, and
/// when a stay ends for the next flight.
pub(crate) fn now(
    u: &mut crate::Universe,
    construct: &str,
    nav: &sse_nav::NavSystem,
    key: Option<&str>,
    at_s: i64,
) -> Result<serde_json::Value, Response> {
    let eph = Lenient { inner: nav };
    let c = crate::in_universe(&u.root, construct)?;
    if flights::entries(u.record.events(), &c, UniverseTime::seconds(i64::MAX)).is_empty() {
        return Err(bad(format!("{construct} has no flight log on the record")));
    }
    let log = record_solved(u, &c, key, &eph);
    let root = u.root.clone();
    let mut at = log.at(at_s, &eph);
    let piece = log.piece_at(at_s);
    if at.r_m.is_none() {
        // Docked or mounted: where its carrier is (CM2).
        let up = piece.and_then(|(_, p)| carrier_of(&root, &c, &p.state));
        if let Some((_, l, _)) = up.and_then(|up| root_piece(&u.record, &root, &up, at_s)) {
            let (l, _) = l.solved(&eph, parking_radii(), None);
            let there = l.at(at_s, &eph);
            at.r_m = there.r_m;
            at.v_m_s = there.v_m_s;
        }
    }
    let stage: String = match piece {
        Some((_, p)) => stage(p, at_s).into(),
        None => at.kind.clone(),
    };
    let mut v = serde_json::to_value(&at).expect("plain");
    v["stage"] = stage.clone().into();
    v["construct"] = c.to_string().into();
    if matches!(stage.as_str(), "parked" | "landed" | "docked" | "mounted") {
        if let Some(w) = &at.with {
            v["at"] = w.clone().into();
        }
    }
    let travels = |p: &Piece| {
        matches!(p.state, State::Course { .. } | State::BetweenStars { .. })
            || matches!(stage_of_orbit(p), Some(true))
    };
    if let Some((i, p)) = piece {
        if travels(p) {
            // The end of the voyage under way: the last travelling piece in the run from this one.
            let mut j = i;
            while log.pieces.get(j + 1).is_some_and(travels) {
                j += 1;
            }
            let last = &log.pieces[j];
            if let Some(e) = last
                .to_s
                .or_else(|| log.pieces.get(j + 1).map(|q| q.from_s))
            {
                v["arrive_s"] = e.into();
            }
        } else if let Some(q) = log.pieces[i + 1..].iter().find(|q| travels(q)) {
            v["departs_s"] = q.from_s.into();
        }
    }
    // The next mark ahead, on the voyage under way or the next one.
    if let Some((a, b)) = log.track_span(at_s) {
        let tr = log.track(&eph, a.min(at_s), b.max(at_s), at_s, 2);
        if let Some(m) = tr.marks.iter().find(|m| m.at_s > at_s) {
            v["next_mark"] = serde_json::to_value(m).expect("plain");
        }
    }
    Ok(v)
}

/// Whether an orbit piece is a cruise round the star (Some(true)), a stay
/// round a world (Some(false)), or not an orbit (None).
fn stage_of_orbit(p: &Piece) -> Option<bool> {
    match &p.state {
        State::Orbit { around, .. } => Some(
            around == "star"
                || around
                    .rsplit('/')
                    .next()
                    .is_some_and(|l| l.starts_with("sys:")),
        ),
        _ => None,
    }
}
