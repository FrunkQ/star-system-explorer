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
use sse_chronicle::{Chronicle, Publisher, State as ChronicleState, UniverseTime};
use sse_core::order::Order as _;
use sse_core::time::Instant;
use sse_core::{cbor::Value, Address};
use sse_nav::flightlog::{
    adrift_at, elements_from_state, heading_frame, push_direction, Course, Ephemeris, FlightLog,
    LogEvent, Mark, MountSettings, Off, Piece, State, What,
};
use sse_nav::flightplan::{called_off, solve_leg, star_place, CalledOff, Lenient};
use sse_nav::kepler::{add, cross, dot, lambert, norm, scale, sub, V3};
use sse_nav::pair::{End, Made, Pair, Ramp, Stands};
use sse_record::flights::{self, Entry, FlightDraft, FlightEntry};
use sse_trigger::stand::{Axes, Berth, Heading, HeldTo, Spin, Stood, Swung};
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
                if let Ok(p) = sse_core::json::from_text::<Piece>(&e.body) {
                    log.pieces.push(p);
                }
            }
            Entry::Event => {
                if let Ok(v) = sse_core::json::from_text::<LogEvent>(&e.body) {
                    log.events.push(v);
                }
            }
            Entry::About => {
                if let Ok(v) = sse_core::json::value(&e.body) {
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
    log.pieces.order_by_key(|p| p.from_s);
    log.events.order_by_key(|e| e.at_s);
    (log, es)
}

/// An entry as the reply lists it.
pub(crate) fn entry_json(e: &FlightEntry) -> serde_json::Value {
    let mut v = serde_json::json!({
        "event": e.event, "entry": e.entry, "written_s": e.written_s, "writer": e.writer,
        "body": sse_core::json::value(&e.body).unwrap_or(serde_json::Value::Null),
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
        if let State::Landed { drove, flew_m, .. } = &piece.state {
            if let Some(why) = sse_nav::flightlog::drive_fault(drove, flew_m) {
                return Err(bad(why));
            }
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
                        Some(s @ (State::Orbit { .. } | State::Landed { .. } | State::Aloft { .. } | State::Docked { .. } | State::Mounted { .. } | State::BetweenStars { .. } | State::Adrift { .. })) => {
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
pub(crate) fn root_piece(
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

/// The pull of what a craft goes round, a moon's own included.
fn pull_of(eph: &dyn Ephemeris, around: &str, t_s: i64) -> Option<f64> {
    eph.place(around, Instant::seconds(t_s)).map(|b| b.2)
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

/// Where a craft between the stars is at `t_s`, parsecs, how fast it goes, km/s, and the systems it was flying between.
/// None faster than light, and on a leg that gives no places.
fn between_stars(p: &Piece, t_s: i64) -> Option<(V3, V3, Option<String>, Option<String>)> {
    match &p.state {
        State::Adrift {
            at_pc,
            v_km_s,
            epoch_s,
            from,
            to,
            ..
        } => Some((
            adrift_at(at_pc, v_km_s, *epoch_s, t_s),
            *v_km_s,
            from.clone(),
            to.clone(),
        )),
        State::BetweenStars { leg } if called_off(leg, p, t_s).is_none() => {
            let (at, v) = star_place(leg, p, t_s)?;
            let name = |k: &str| leg[k].as_str().map(str::to_string);
            Some((at, v, name("from"), name("to")))
        }
        _ => None,
    }
}

/// Write a release into the flight logs (design 6.2): a `split` event on the
/// carrier's log naming the released construct, and the released
/// construct's first free piece, seeded from the compound root's state at
/// that second, changed by the separation push (along the flight for the
/// front, against it behind, outward for the rest). When its berth and the
/// root's heading say how it `stood`, it starts from its own place on the
/// compound, moving as that place moved, and is pushed the way its port
/// faces. With no system the
/// state is copied and the push noted; on a course a system is needed.
/// Nothing is written when neither has a log. Returns the entry ids and notes.
#[allow(clippy::too_many_arguments)]
pub(crate) fn on_release(
    record: &mut Chronicle,
    root: &Address,
    carrier: &Address,
    carried: &Address,
    (place, port): (&str, Option<&str>),
    push_m_s: Option<f64>,
    stood: Option<&Stood>,
    carrier_stood: Option<&Stood>,
    at_s: i64,
    eph: Option<&dyn Ephemeris>,
) -> Result<(Vec<String>, Vec<String>), Response> {
    let mut notes = vec![];
    if let Some(d) = eph.and_then(|e| e.dock(&carrier.to_string(), port, at_s)) {
        return part_from_dock(record, carrier, carried, &d, push_m_s, at_s, eph);
    }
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
    // Each gets its share of it; with line out there is nothing to push on.
    let push = if stood.is_some_and(|s| s.push_share == 0.0) {
        0.0
    } else {
        push
    };
    // How far off its root's place it is let go, how fast that place moves from the root's, and its share of the
    // push, about the world at `at_body`.
    let stood_off = |stood: Option<&Stood>, r: V3, v: V3, at_body: V3| -> (V3, V3, V3) {
        let from = stood.and_then(|s| Some((s, heading_frame(s.of.word(), r, v, at_body)?)));
        let (off, dv, d) = match from {
            Some((s, (axes, turning))) => {
                let world = |p: V3| {
                    [0, 1, 2].map(|i| axes[0][i] * p[0] + axes[1][i] * p[1] + axes[2][i] * p[2])
                };
                let off = world(s.at_m);
                let dv = add(cross(turning, off), world(s.v_m_s));
                (off, dv, world(s.out))
            }
            None => ([0.0; 3], [0.0; 3], push_direction(place, r, v)),
        };
        let share = stood.map_or(1.0, |s| s.push_share);
        (off, dv, scale(d, push * share))
    };
    // Where it is let go and how fast, about that world.
    let let_go = |stood: Option<&Stood>, r: V3, v: V3, at_body: V3| -> (V3, V3) {
        let (off, dv, kick) = stood_off(stood, r, v, at_body);
        (add(r, off), add(add(v, dv), kick))
    };
    let seeded_as = |stood: Option<&Stood>, r: V3, v: V3, mu: f64, around: &str| -> Option<State> {
        let at_body = eph
            .and_then(|e| e.place(around, Instant::seconds(at_s)))
            .map_or([0.0; 3], |(b, _, _)| b);
        let (r, v) = let_go(stood, r, v, at_body);
        elements_from_state(r, v, mu, at_s).map(|elements| State::Orbit {
            around: around.to_string(),
            elements,
        })
    };
    // Let go from a line, its carrier goes its own way as well.
    let mut parted = None;
    let mut seeded = |r: V3, v: V3, mu: f64, around: &str| {
        parted = carrier_stood.and_then(|s| seeded_as(Some(s), r, v, mu, around));
        seeded_as(stood, r, v, mu, around)
    };
    let state = match (&piece.state, eph) {
        (State::Orbit { around, elements }, Some(e)) => match pull_of(e, around, at_s) {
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
        // Between the stars the engines are its carrier's: let go, it drifts on from there as fast as they were going.
        (s @ (State::BetweenStars { .. } | State::Adrift { .. }), _) => {
            Some(match between_stars(&piece, at_s) {
                Some((at_pc, v_km_s, from, to)) => {
                    let r = scale(at_pc, sse_core::sheet::PC);
                    let v = scale(v_km_s, 1000.0);
                    let from_root = |s: Option<&Stood>| {
                        let (off, dv, kick) = stood_off(s, r, v, [0.0; 3]);
                        (off, add(dv, kick))
                    };
                    let (off, dv) = from_root(stood);
                    // Let go from a line, its carrier goes its own way as well, and the two are told from each other.
                    let its = carrier_stood.map_or(([0.0; 3], [0.0; 3]), |s| from_root(Some(s)));
                    State::Adrift {
                        at_pc,
                        v_km_s: scale(add(v, dv), 1e-3),
                        epoch_s: at_s,
                        from,
                        to,
                        // Metres off its carrier are far below what a place in parsecs can say.
                        off: Some(Off {
                            of: who.to_string(),
                            r_m: sub(off, its.0),
                            v_m_s: sub(dv, its.1),
                        }),
                    }
                }
                // Faster than light, or on a leg that gives no places.
                None => {
                    notes.push(format!(
                        "{carrier} has no place between the stars that {carried} could drift on from at that second, so {carried} goes along on its leg"
                    ));
                    s.clone()
                }
            })
        }
        (s @ (State::Landed { .. } | State::Aloft { .. }), _) => Some(s.clone()),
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
    let mut ids = parted_ways(record, carrier, carried, state, &why, at_s)?;
    if let Some(s) = parted {
        ids.push(free_piece(record, carrier, carried, s, &why, at_s)?);
    }
    Ok((ids, notes))
}

/// `who`'s first piece on its own, once `from` no longer holds it.
fn free_piece(
    record: &mut Chronicle,
    who: &Address,
    from: &Address,
    state: State,
    why: &str,
    at_s: i64,
) -> Result<String, Response> {
    let p = Piece {
        from_s: at_s,
        to_s: None,
        state,
        mark: Mark::Authored,
        src: None,
        why: Some(why.into()),
        writer: Some("gm".into()),
    };
    let body = serde_json::to_string(&p).expect("plain");
    let id = flights::write(
        record,
        &draft(who, Entry::Piece, body, vec![from.clone()]),
        UniverseTime::seconds(at_s),
        &Publisher::new("gm", "release", "1"),
    )
    .map_err(record_err)?;
    Ok(id.hex())
}

/// A release in both logs: the split on the carrier's, and the first piece of
/// the released one's own.
fn parted_ways(
    record: &mut Chronicle,
    carrier: &Address,
    carried: &Address,
    state: State,
    why: &str,
    at_s: i64,
) -> Result<Vec<String>, Response> {
    let ev = LogEvent {
        at_s,
        what: What::Split {
            into: vec![carried.to_string()],
        },
        mark: Mark::Authored,
        src: None,
        why: Some(why.into()),
        writer: Some("gm".into()),
    };
    let body = serde_json::to_string(&ev).expect("plain");
    let a = flights::write(
        record,
        &draft(carrier, Entry::Event, body, vec![carried.clone()]),
        UniverseTime::seconds(at_s),
        &Publisher::new("gm", "release", "1"),
    )
    .map_err(record_err)?;
    let b = free_piece(record, carried, carrier, state, why, at_s)?;
    Ok(vec![a.hex(), b])
}

/// A ship let go from a structure's dock (MG1): it leaves with the speed the
/// dock had, so one below the still point drops into a lower path or to the
/// ground, and one far enough above it leaves the world for good. At the
/// ground it is simply landed there. Its springs push it straight out.
fn part_from_dock(
    record: &mut Chronicle,
    carrier: &Address,
    carried: &Address,
    d: &sse_nav::docks::Held,
    push_m_s: Option<f64>,
    at_s: i64,
    eph: Option<&dyn Ephemeris>,
) -> Result<(Vec<String>, Vec<String>), Response> {
    let mut notes = vec![];
    let name = |e: &dyn Ephemeris| e.name_of(&d.around);
    let world = eph.map_or_else(|| d.around.clone(), name);
    let state = if let Some(lon_deg) = d.lon_deg.filter(|_| d.then == "ground") {
        Some(State::Landed {
            body: d.around.clone(),
            lat_deg: 0.0,
            lon_deg,
            place: None,
            wrecked: None,
            faces_deg: None,
            buried: None,
            drove: vec![],
            flew_m: vec![],
            drove_mj: None,
        })
    } else {
        let push = push_m_s
            .or_else(|| mount_settings().map(|s| s.push_m_s))
            .unwrap_or(0.0);
        let out = scale(d.r_m, push / norm(d.r_m));
        eph.and_then(|e| e.mu_of(&d.around))
            .and_then(|mu| elements_from_state(d.r_m, add(d.v_m_s, out), mu, at_s))
            .map(|elements| State::Orbit {
                around: d.around.clone(),
                elements,
            })
    };
    let Some(state) = state else {
        notes.push(format!(
            "{} is not flown round in this system, so {carried}'s log gets no free piece: give it one",
            world
        ));
        return Ok((vec![], notes));
    };
    match d.then.as_str() {
        "falls" => notes.push(format!(
            "it goes too slowly there to stay up: its path meets the ground of {world}"
        )),
        "leaves" => notes.push(format!(
            "it goes fast enough there to leave {world} for good"
        )),
        _ => {}
    }
    let why = format!("let go from {}", d.name);
    Ok((
        parted_ways(record, carrier, carried, state, &why, at_s)?,
        notes,
    ))
}

// ------------------------------------------------------------ AT2: two craft on one line

/// Both craft on a line, as their builds have them.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ends {
    pub on: End,
    pub held: End,
}

/// What a line is told.
pub(crate) struct LineAsk {
    pub let_out_m: Option<f64>,
    pub rpm: Option<f64>,
    pub over_s: f64,
    pub ends: Option<Ends>,
    pub made: Option<Made>,
    pub at_s: i64,
}

/// What it then is.
pub(crate) struct LineTold {
    pub pair: Pair,
    /// The heading the carrier takes: held against the stars, once they turn.
    pub heading: Option<Heading>,
    pub notes: Vec<String>,
}

/// The line between a held craft and its carrier, when one was ever let out.
pub(crate) fn line_of(st: &ChronicleState, held: &Address) -> Option<Pair> {
    line_read(st.facts.get(held)?.get(sse_trigger::mount::LINE)?)
}
pub(crate) fn line_read(v: &Value) -> Option<Pair> {
    serde_json::from_value(serde_json::to_value(v).ok()?).ok()
}

/// The line as the fact that holds it. Its dates go in as the whole seconds
/// they are: a number read back from JSON is a double, which steps 64 s at a
/// time at a universe's age.
pub(crate) fn line_fact(p: &Pair) -> Result<Value, String> {
    let mut v = crate::json_to_value(&serde_json::to_value(p).expect("plain"))?;
    let date = |v: &mut Value, key: &str, s: i64| {
        if let Value::Map(m) = v {
            m.insert(key.into(), Value::Int(s.into()));
        }
    };
    date(&mut v, "from_s", p.from_s);
    if let Value::Map(m) = &mut v {
        for (key, r) in [("line", &p.line), ("momentum", &p.momentum)] {
            if let Some(v) = m.get_mut(key) {
                date(v, "start_s", r.start_s);
            }
        }
    }
    Ok(v)
}

/// The same, once the two are together: one coming in to a carrier that turns
/// has its line on the record before it is there.
pub(crate) fn line_now(st: &ChronicleState, held: &Address, t: i64) -> Option<Pair> {
    let b = sse_trigger::mount::mount_of(st.facts.get(held)?)?.berth;
    line_of(st, held).filter(|_| b.is_none_or(|b| b.left_s(t) <= 0.0))
}

/// Two craft as a pair at their berth, not turning. The masses on the record
/// win over the builds'.
fn paired(b: &Berth, ends: Ends, made: Made, on: Option<f64>, held: Option<f64>, t: i64) -> Pair {
    let with = |e: End, kg: Option<f64>| End {
        mass_kg: kg.unwrap_or(e.mass_kg),
        ..e
    };
    Pair {
        on: with(ends.on, on),
        held: with(ends.held, held),
        at_m: b.at_m,
        x: b.x,
        y: b.y,
        made,
        line: Ramp::still(0.0, t),
        momentum: Ramp::still(0.0, t),
        axis: None,
        turns: 0.0,
        from_s: t,
    }
}

/// The turn a carrier already makes with another on it: what one more coming in has to match.
pub(crate) fn turned_with(st: &ChronicleState, on: &Address, t: i64) -> Option<Spin> {
    sse_trigger::mount::carried_by(st, on)
        .into_iter()
        .find_map(|(c, _)| {
            let p = line_now(st, &c, t)?;
            let hz = p.hz(t);
            p.axis.filter(|_| hz > 0.0).map(|axis| Spin { hz, axis })
        })
}

/// How two turn once the one is held by the other, when the carrier turns by
/// itself: from the second it is there. None for a carrier that does not turn
/// or is itself held; `heading` is then the one it takes at once, if it does.
pub(crate) fn joins(
    st: &ChronicleState,
    held: &Address,
    on: &Address,
    berth: Option<&Berth>,
    given: Option<Heading>,
    how: Option<(Ends, Made)>,
    at_s: i64,
) -> Result<Option<Pair>, String> {
    let (Some(b), Some((ends, made))) = (berth, how) else {
        return Ok(None);
    };
    if st
        .facts
        .get(on)
        .is_some_and(|r| sse_trigger::mount::mount_of(r).is_some())
        || turned_with(st, on, at_s).is_some()
    {
        return Ok(None);
    }
    let there = b.come.map_or(at_s, |c| {
        sse_trigger::stand::Coming { from_s: at_s, ..c }.there_s()
    });
    let Some(s) =
        sse_trigger::mount::heading_given(st, on, given, at_s).and_then(|h| h.spin(there))
    else {
        return Ok(None);
    };
    let p = paired(
        b,
        ends,
        made,
        mass_under(st, on),
        mass_under(st, held),
        there,
    )
    .joined(there, s.hz, s.axis);
    p.check()?;
    Ok(Some(p))
}

/// How the two stand at `t`, the held one first, for a release.
pub(crate) fn swung(p: &Pair, t: i64) -> [Swung; 2] {
    let (on, held) = p.stands(t);
    let hz = p.hz(t);
    let turn = p.axis.filter(|_| hz > 0.0).map(|k| (k, hz));
    let between = sub(held.middle_m, on.middle_m);
    let whole = p.on.mass_kg + p.held.mass_kg;
    let docked = p.line_m(t) == 0.0;
    let put = |s: &Stands, out: V3, other_kg: f64| Swung {
        at_m: s.middle_m,
        axes: Axes(s.axes),
        v_m_s: s.v_m_s,
        out,
        turn,
        push_share: if docked { other_kg / whole } else { 0.0 },
    };
    [
        put(&held, between, p.on.mass_kg),
        put(&on, scale(between, -1.0), p.held.mass_kg),
    ]
}

/// The mass of `c` and all it carries, when every one has a mass on the record.
fn mass_under(st: &ChronicleState, c: &Address) -> Option<f64> {
    let mut sum = st
        .get(c, sse_trigger::split::MASS)
        .and_then(|v| serde_json::to_value(v).ok()?.as_f64())?;
    for (k, _) in sse_trigger::mount::carried_by(st, c) {
        sum += mass_under(st, &k)?;
    }
    Some(sum)
}

/// `held`'s line told something new at a second: how it then is, and the
/// heading its carrier takes. Two that begin to turn do so about the pole of
/// their orbit, the way a spin keeps by itself, and are held against the stars.
pub(crate) fn line_told(
    record: &Chronicle,
    root: &Address,
    st: &ChronicleState,
    held: &Address,
    ask: &LineAsk,
    eph: Option<&dyn Ephemeris>,
) -> Result<LineTold, String> {
    let t = ask.at_s;
    let row = st
        .facts
        .get(held)
        .ok_or_else(|| format!("{held} is not in the universe at that time"))?;
    let m = sse_trigger::mount::mount_of(row)
        .ok_or_else(|| format!("{held} is not held by anything; attach it first"))?;
    let on: Address =
        m.on.parse()
            .map_err(|_| format!("{held} is held by {:?}, not an address", m.on))?;
    let up = st.facts.get(&on);
    if up.is_some_and(|r| sse_trigger::mount::mount_of(r).is_some()) {
        return Err(format!(
            "{on} is held by another craft; a line is let out from one that is free"
        ));
    }
    let left_s = m.berth.map_or(0.0, |b| b.left_s(t));
    if left_s > 0.0 {
        return Err(format!(
            "{held} is still coming in to {on}, {left_s:.0} s to go; let line out once it is there"
        ));
    }
    let mut notes = vec![];
    let had = line_of(st, held);
    let mut heading = None;
    let mut pair = match (had, m.berth) {
        (Some(p), _) => p,
        (None, Some(b)) => {
            let ends = ask.ends.clone().ok_or_else(|| {
                "ends: how both craft are built is needed when line is first let out".to_string()
            })?;
            let made = ask
                .made
                .clone()
                .ok_or_else(|| "made: what the line is made of is needed".to_string())?;
            let mine = mass_under(st, held);
            let rest = mass_under(st, &on).zip(mine).map(|(all, k)| all - k);
            let p = paired(&b, ends, made, rest, mine, t);
            // A carrier that turned by itself carries the other round with it already.
            match sse_trigger::mount::heading_now(st, &on, t).filter(|h| h.turn.is_some()) {
                Some(h) => {
                    let s = h.spin(t).ok_or("the carrier's turn is no turn")?;
                    heading = Some(h.still(t));
                    p.joined(t, s.hz, s.axis)
                }
                None => p,
            }
        }
        (None, None) => {
            return Err(format!(
                "{held} was attached without its place on {on} being measured; attach it again"
            ))
        }
    };
    if let Some(made) = &ask.made {
        pair.made = made.clone();
    }
    pair.check()?;
    if let Some(to) = ask.let_out_m {
        pair = pair.let_out(t, to, ask.over_s);
    }
    if let Some(rpm) = ask.rpm {
        if !(rpm.is_finite() && rpm >= 0.0) {
            return Err("rpm must be zero or more".into());
        }
        let now = sse_trigger::mount::heading_now(st, &on, t);
        let mut pole = [0.0, 0.0, 1.0];
        if let (Some(h), Some(e)) = (now.filter(|_| pair.axis.is_none()), eph) {
            if let Some((r, v, at_body)) = about(record, root, &on, t, e) {
                let own = h.axes().ok_or("the carrier's heading is no direction")?;
                let hold = |of: &str| heading_frame(of, r, v, at_body);
                if let (Some((f, _)), Some((orbit, _))) = (hold(h.of.word()), hold("orbit")) {
                    let sky = own.0.map(|a| {
                        [0, 1, 2].map(|i| f[0][i] * a[0] + f[1][i] * a[1] + f[2][i] * a[2])
                    });
                    pole = sky.map(|a| dot(a, orbit[2]));
                    heading = Some(Heading {
                        of: HeldTo::Sky,
                        x: sky[0],
                        y: sky[1],
                        turn: None,
                    });
                }
            }
        }
        if heading.is_none() && pair.axis.is_none() {
            notes.push("no orbit to read, so they turn about the carrier's own upright".into());
        }
        pair = pair.turn(t, rpm, ask.over_s, pole);
    }
    pair.check()?;
    let end = pair.figures_in_the_end(t);
    if end.pull_n > end.strength_n {
        notes.push(format!(
            "the line would part: it is pulled with {} N and holds {} N",
            sse_core::math::round(end.pull_n),
            sse_core::math::round(end.strength_n)
        ));
    }
    Ok(LineTold {
        pair,
        heading,
        notes,
    })
}

/// Where `c` is about its world at `t_s` and how it moves, with where that world is from its star.
fn about(
    record: &Chronicle,
    root: &Address,
    c: &Address,
    t_s: i64,
    eph: &dyn Ephemeris,
) -> Option<(V3, V3, V3)> {
    let (_, log, _) = root_piece(record, root, c, t_s)?;
    let (log, _) = log.solved(eph, parking_radii(), None);
    let at = log.at(t_s, eph);
    let (rb, vb, _) = eph.place(at.with.as_deref()?, Instant::seconds(t_s))?;
    Some((sub(at.r_m?, rb), sub(at.v_m_s?, vb), rb))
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
    let mu = pull_of(eph, around, t_s)?;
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
    // Through the one nav settings reader, which falls back to the built-in
    // base-nav as the planner does: reading the top pack's block alone found
    // no rule where the stack carries no base-nav (the app), so solved legs
    // ended with no parking orbit and no capture burn (FL1).
    Some(crate::nav::nav_settings().parking_radii).filter(|x| x.is_finite() && *x > 0.0)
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
        moved_s: i64,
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
            match serde_json::from_value::<FlightLog>(v.clone())
                .map_err(|e| e.to_string())
                .and_then(|mut l| l.moved_by(moved_s).map(|()| l))
            {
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
pub(crate) fn record_solved(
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
        log.track_span(ask.at_s, &eph)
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

/// Where on the ground a landed craft stands (CP1): its latitude and
/// longitude, the made place it is at, and what wrecked it, when it is one. On
/// a drive (GV2) it is as far along as the date says.
fn ground_json(p: &Piece, at_s: i64) -> Option<serde_json::Value> {
    let State::Landed {
        lat_deg,
        lon_deg,
        place,
        wrecked,
        faces_deg,
        buried,
        drove,
        flew_m,
        ..
    } = &p.state
    else {
        return None;
    };
    if let Some([lat, lon, faces]) = sse_nav::flightlog::driven(drove, (at_s - p.from_s) as f64) {
        let mut g = serde_json::json!({ "lat_deg": lat, "lon_deg": lon, "faces_deg": faces, "driving": true });
        if let Some(up) = sse_nav::flightlog::flown_m(drove, flew_m, (at_s - p.from_s) as f64) {
            g["up_m"] = up.into();
        }
        return Some(g);
    }
    let mut g = serde_json::json!({ "lat_deg": lat_deg, "lon_deg": lon_deg });
    if let Some(x) = place {
        g["place"] = x.as_str().into();
    }
    if let Some(x) = wrecked {
        g["wrecked"] = x.as_str().into();
    }
    if let Some(x) = faces_deg {
        g["faces_deg"] = (*x).into();
    }
    if let Some(x) = buried {
        g["buried"] = (*x).into();
    }
    Some(g)
}

/// Where a craft is on a hop (HP1): over what latitude and longitude, how high, where it comes down and when.
fn hop_json(p: &Piece, at_s: i64) -> Option<serde_json::Value> {
    let State::Hop {
        lat_deg,
        lon_deg,
        to_lat_deg,
        to_lon_deg,
        path,
        then,
        ..
    } = &p.state
    else {
        return None;
    };
    let gone = (at_s - p.from_s) as f64;
    let to = (*to_lat_deg, *to_lon_deg);
    let (lat, lon, h) = sse_nav::hop::along((*lat_deg, *lon_deg), to, path, gone);
    let mut out = serde_json::json!({
        "lat_deg": lat,
        "lon_deg": lon,
        "height_m": h,
        "to_lat_deg": to.0,
        "to_lon_deg": to.1,
        "left_s": p.to_s.map(|t| t - at_s),
    });
    // A dive or a climb (DV1): the whole way through the air, for a picture of it going.
    if let Some(then) = then.as_deref() {
        let up = matches!(then, State::Orbit { .. });
        let mut a = serde_json::json!({ "way": if up { "up" } else { "down" }, "gone_s": gone, "path": path });
        if let State::Docked { to } = then {
            a["to"] = to.as_str().into();
        }
        out["air"] = a;
    }
    Some(out)
}

/// The kept strain of a craft's hull at a second, when the record has one: its makers' rating is 1.
fn strain_at(record: &Chronicle, c: &Address, at_s: i64) -> Option<f64> {
    match record
        .state_at(UniverseTime::seconds(at_s))
        .get(c, "hull.strain")?
    {
        Value::Float(x) if *x > 0.0 => Some(*x),
        _ => None,
    }
}

/// Where in a world's air something afloat is by now (BM4): over what
/// latitude and longitude, and at what level.
fn aloft_json(p: &Piece, at_s: i64) -> Option<serde_json::Value> {
    let State::Aloft {
        lat_deg,
        lon_deg,
        epoch_s,
        p_bar,
        z_m,
        drift_deg_day,
        implausible,
        held,
        envelope,
        ..
    } = &p.state
    else {
        return None;
    };
    let lon = sse_nav::flightlog::drifted_lon(*lon_deg, *drift_deg_day, *epoch_s, at_s);
    let mut a =
        serde_json::json!({ "lat_deg": lat_deg, "lon_deg": lon, "p_bar": p_bar, "z_m": z_m });
    if let Some(x) = implausible {
        a["implausible"] = x.as_str().into();
    }
    if let Some(e) = envelope {
        a["envelope"] = serde_json::to_value(e).expect("plain");
    }
    if let Some(h) = held {
        a["held"] = serde_json::to_value(h).expect("plain");
    }
    Some(a)
}

/// Where something in orbit is about the world it circles, and how it moves
/// about it (UR8): what a picture of the two together is placed by, whatever
/// scale the rest of the system is drawn to.
fn near_json(
    at: &sse_nav::flightlog::At,
    with: Option<&str>,
    at_s: i64,
    eph: &dyn Ephemeris,
) -> Option<serde_json::Value> {
    let (r, v) = (at.r_m?, at.v_m_s?);
    let (rb, vb, _) = eph.place(with?, Instant::seconds(at_s))?;
    Some(serde_json::json!({ "r_m": sub(r, rb), "v_m_s": sub(v, vb) }))
}

/// Rows of a pair's motion a picture is handed while something changes.
const LINE_ROWS: usize = 65;

/// Two craft on a line as a picture needs them: what they turn about, how
/// they hang and how far round they are from now until nothing changes, and
/// the figures now.
fn line_json(p: &Pair, at_s: i64) -> serde_json::Value {
    serde_json::json!({
        "centre_m": p.centre_m(),
        "axis": p.axis.unwrap_or([0.0, 0.0, 1.0]),
        "motion": p.motion(at_s, LINE_ROWS),
        "figures": p.figures(at_s),
        "made": p.made,
        "to": { "line_m": p.line.to, "left_s": p.left_s(at_s) },
    })
}

/// The dock of a structure a piece holds its craft to.
fn dock_of(p: &Piece, at_s: i64, eph: &dyn Ephemeris) -> Option<sse_nav::docks::Held> {
    let State::Mounted { to, port, .. } = &p.state else {
        return None;
    };
    eph.dock(to, port.as_deref(), at_s)
}

/// What one audience has been shown, asked of its own scene of the system
/// (`addresses`), so a ship is told in terms of what they know. Something
/// they have not been shown is never named, and nothing says that it was
/// left out: a known ship at a secret station is told as a ship on that
/// orbit, and one at a secret world by the nearest thing they do know.
#[derive(Clone, Copy)]
struct Told<'a> {
    addresses: &'a [String],
    nav: &'a sse_nav::NavSystem,
    eph: &'a Lenient<'a>,
}

impl Told<'_> {
    /// Whether a log's word for a thing (an address, or a body's name) is of something not shown.
    fn hidden(&self, w: &str) -> bool {
        let shown = |a: &str| self.addresses.iter().any(|x| x == a);
        if w.starts_with("u:") {
            // By its own address, never by what it goes round: a station of a
            // world they know, whose address is under that world's, may be secret.
            let last = w.rsplit('/').next().unwrap_or(w);
            return !(shown(w) || last.starts_with("star:") || last.starts_with("sys:"));
        }
        if w == "star" {
            return false;
        }
        match self.nav.held(w) {
            Some(b) => b.address.starts_with("u:") && !shown(&b.address),
            // A moon called by its name.
            None if self.eph.moon(w).is_some() => self
                .eph
                .moon(w)
                .is_some_and(|m| m.starts_with("u:") && !shown(&m)),
            None => match self.eph.resolve(w) {
                // A moon drawn at its planet, called by its name alone: whether they know it can't be asked.
                Some((_, true)) => true,
                Some((n, _)) if n != "star" => self
                    .nav
                    .held(&n)
                    .is_some_and(|b| b.address.starts_with("u:") && !shown(&b.address)),
                _ => false,
            },
        }
    }

    /// The nearest thing they know that `w` goes round: a hidden moon's planet, a hidden world's star.
    fn host(&self, w: &str) -> String {
        let mut a = w;
        while let Some((up, _)) = a.rsplit_once('/') {
            a = up;
            if a.contains("/body:") && !self.hidden(a) {
                return a.to_string();
            }
        }
        // An imported moon's address does not say what it goes round.
        self.eph
            .moon(w)
            .and_then(|m| self.eph.moon_round(&m))
            .filter(|p| !self.hidden(p))
            .unwrap_or_else(|| "star".into())
    }

    /// Whether any part of a piece names something not shown (its words may name what its `with` does not).
    fn piece_names_hidden(&self, p: &Piece) -> bool {
        fn any(v: &serde_json::Value, f: &dyn Fn(&str) -> bool) -> bool {
            match v {
                serde_json::Value::String(s) => f(s),
                serde_json::Value::Array(x) => x.iter().any(|x| any(x, f)),
                serde_json::Value::Object(m) => m.values().any(|x| any(x, f)),
                _ => false,
            }
        }
        let v = serde_json::to_value(&p.state).expect("plain");
        any(&v, &|s| {
            (s.starts_with("u:") || self.nav.body(s).is_some() || self.eph.moon(s).is_some())
                && self.hidden(s)
        })
    }

    /// Where a craft is, in the audience's terms. `round` is what its
    /// compound's root answers when it is held, with that root's piece.
    fn at(
        &self,
        at: &mut sse_nav::flightlog::At,
        p: Option<&Piece>,
        round: Option<(&sse_nav::flightlog::At, Option<&Piece>)>,
    ) {
        let mut p = p;
        if matches!(at.kind.as_str(), "docked" | "mounted")
            && at.with.as_deref().is_none_or(|w| self.hidden(w))
        {
            let Some((there, q)) = round else {
                at.kind = "unlogged".into();
                return;
            };
            *at = there.clone();
            p = q;
        }
        let secret = at.with.as_deref().filter(|w| self.hidden(w));
        let plain = match (at.kind.as_str(), secret) {
            ("orbit" | "landed" | "aloft" | "hop", Some(w)) => {
                let host = self.host(w);
                let words = match host.as_str() {
                    "star" => "in orbit around the star".into(),
                    h => format!("in orbit around {}", self.eph.name_of(h)),
                };
                at.kind = "orbit".into();
                at.with = Some(host);
                at.progress = None;
                Some(words)
            }
            ("course", w) if w.is_some() || p.is_some_and(|p| self.piece_names_hidden(p)) => {
                if w.is_some() {
                    at.with = None;
                }
                Some("on its way".to_string())
            }
            ("adrift", _) if p.is_some_and(|p| self.piece_names_hidden(p)) => {
                Some("adrift between the stars".into())
            }
            _ => None,
        };
        if let Some(w) = plain {
            at.words = w;
        }
    }

    /// The same for what a picture is made from: the world it is drawn beside.
    fn picture(&self, v: &mut serde_json::Value, at: &sse_nav::flightlog::At, at_s: i64) {
        let with = v
            .get("near")
            .map(|n| n["with"].as_str().or(at.with.as_deref()).unwrap_or("star"));
        if let Some(host) = with.filter(|w| self.hidden(w)).map(|w| self.host(w)) {
            match near_json(at, Some(&host), at_s, self.eph) {
                Some(mut n) => {
                    // Said as it is for any craft: one in orbit has the world in its own `with`.
                    if at.kind != "orbit" {
                        n["with"] = host.into();
                    }
                    v["near"] = n;
                }
                None => {
                    v.as_object_mut().expect("a map").remove("near");
                }
            }
        }
        if let Some(g) = v.get_mut("ground").and_then(|g| g.as_object_mut()) {
            if g.get("place")
                .and_then(|x| x.as_str())
                .is_some_and(|x| self.hidden(x))
            {
                g.remove("place");
            }
        }
    }
}

/// SV8: a piece of `c`'s log that names something not in `shown`, told in
/// terms of what is: where it was, as an orbit round the nearest thing they
/// know of. One piece for each its carriers flew while it was held. Empty
/// where that can not be worked out.
pub(crate) fn told_pieces(
    u: &crate::Universe,
    nav: &sse_nav::NavSystem,
    (shown, placed): (&[String], &[String]),
    c: &Address,
    body: &str,
) -> Vec<Piece> {
    let Ok(p) = sse_core::json::from_text::<Piece>(body) else {
        return vec![];
    };
    let eph = Lenient { inner: nav };
    let told = Told {
        addresses: shown,
        nav,
        eph: &eph,
    };
    // Of what they know, what their own machine can place.
    let there = Told {
        addresses: placed,
        ..told
    };
    let ever = UniverseTime::seconds(i64::MAX);
    let (log, _) = assemble(&u.record, c, ever);
    // A course planned to somewhere they do not know of, or know of without its orbit, is told as the numbers it is flown by.
    if matches!(p.state, State::Course { .. }) && there.piece_names_hidden(&p) {
        let log = log.solved(&eph, parking_radii(), None).0;
        let its = |q: &&Piece| q.from_s >= p.from_s && p.to_s.is_none_or(|e| q.from_s < e);
        let parts: Vec<Piece> = log.pieces.iter().filter(its).cloned().collect();
        return parts
            .iter()
            .flat_map(|q| told_piece(u, (&told, &there), &log, c, q))
            .collect();
    }
    told_piece(u, (&told, &there), &log, c, &p)
}

/// One piece of a log, with a course as the numbers it is flown by (`told_pieces`).
fn told_piece(
    u: &crate::Universe,
    (told, there): (&Told, &Told),
    log: &FlightLog,
    c: &Address,
    p: &Piece,
) -> Vec<Piece> {
    let eph = told.eph;
    let ever = UniverseTime::seconds(i64::MAX);
    // Where its carriers went on to other pieces of their own.
    let mut starts = std::collections::BTreeSet::from([p.from_s]);
    let mut up = carrier_of(&u.root, c, &p.state);
    for _ in 0..DEPTH {
        let Some(a) = up else { break };
        let (l, _) = assemble(&u.record, &a, ever);
        starts.extend(
            l.pieces
                .iter()
                .map(|q| q.from_s)
                .filter(|t| *t > p.from_s && p.to_s.is_none_or(|e| *t < e)),
        );
        up = l
            .piece_at(p.from_s)
            .and_then(|(_, q)| carrier_of(&u.root, &a, &q.state));
    }
    let starts: Vec<i64> = starts.into_iter().collect();
    let state_at = |t: i64| -> Option<State> {
        let q = match &p.state {
            State::Docked { .. } | State::Mounted { .. } => root_piece(&u.record, &u.root, c, t)?.2,
            _ => p.clone(),
        };
        let course = matches!(q.state, State::Course { .. });
        if !(if course { there } else { told }).piece_names_hidden(&q) {
            return Some(q.state);
        }
        // Where it is bound is left out, unless they know of it; how it flies stands on its own.
        let mut bound = None;
        if let State::Course { course } = &q.state {
            let mut course = course.clone();
            if let Course::Coast { to, .. }
            | Course::TwoBurns { to, .. }
            | Course::Spiral { to, .. } = &mut course
            {
                bound = to.take().filter(|w| !told.hidden(w));
            }
            let named = {
                let mut named = course.clone();
                if let Course::Coast { to, .. }
                | Course::TwoBurns { to, .. }
                | Course::Spiral { to, .. } = &mut named
                {
                    to.clone_from(&bound);
                }
                State::Course { course: named }
            };
            let state = State::Course { course };
            let bare = Piece { state, ..q.clone() };
            let numbers = !matches!(
                bare.state,
                State::Course {
                    course: Course::Lambert { .. } | Course::Planned { .. }
                }
            );
            if numbers && !there.piece_names_hidden(&bare) {
                return Some(named);
            }
        }
        let with = match &q.state {
            State::Orbit { around: w, .. }
            | State::Landed { body: w, .. }
            | State::Aloft { body: w, .. }
            | State::Hop { body: w, .. } => w.clone(),
            _ => "star".into(),
        };
        let around = if told.hidden(&with) {
            told.host(&with)
        } else {
            with
        };
        let at = where_followed(&u.record, &u.root, log, t, eph);
        let (r, v) = (at.r_m?, at.v_m_s?);
        let (r, v, mu) = match around.as_str() {
            "star" => (r, v, eph.star_mu()),
            w => {
                let (there, going, mu) = eph.place(w, Instant::seconds(t))?;
                (sub(r, there), sub(v, going), mu)
            }
        };
        let elements = elements_from_state(r, v, mu, t)?;
        // The last of the way to a world with no orbit here: round the star, to where it gets there.
        if let (Some(to), "star", Some(end)) = (bound, around.as_str(), p.to_s) {
            let there = where_followed(&u.record, &u.root, log, end - 1, eph).r_m;
            let gap = there.map(|r| sub(r, elements.state(mu, (end - 1 - t) as f64).0));
            return Some(State::Course {
                course: Course::Coast {
                    around,
                    elements,
                    to: Some(to),
                    from_off_m: [0.0; 3],
                    to_off_m: gap.unwrap_or_default(),
                },
            });
        }
        Some(State::Orbit { around, elements })
    };
    starts
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            Some(Piece {
                from_s: *t,
                to_s: starts.get(i + 1).copied().or(p.to_s),
                state: state_at(*t)?,
                mark: p.mark,
                src: None,
                why: None,
                writer: None,
            })
        })
        .collect()
}

/// How long a burn the log keeps as an instant may take, each side of it, for its engines to be looked at.
const KICK_LOOK_S: i64 = 3 * 3600;

/// What a picture of a craft under way is made from (TV12): the world it is
/// still beside, or the star (`near`, by `sse_nav::push::beside`), and
/// whether its engines burn (`burn`: how hard, as a share of full, and the
/// way they push it). A burn between two arcs is given as `kick`, for the
/// caller to time by the ship's own thrust.
fn flying_json(
    v: &mut serde_json::Value,
    log: &FlightLog,
    at: &sse_nav::flightlog::At,
    at_s: i64,
    eph: &dyn Ephemeris,
) {
    use sse_nav::push;
    let Some((i, p)) = log.piece_at(at_s) else {
        return;
    };
    if at.kind == "course" {
        let w = push::beside(log, i, at.r_m.unwrap_or_default(), at_s, eph);
        if let Some(mut n) = near_json(at, Some(&w), at_s, eph) {
            n["with"] = w.into();
            v["near"] = n;
        }
    }
    if let Some(b) = push::push_at(p, at_s, eph) {
        v["burn"] = serde_json::json!({ "throttle": 1.0, "along": b.along });
    } else if let Some(k) = log.kick_near(at_s, KICK_LOOK_S, eph) {
        v["kick"] = serde_json::json!({ "at_s": k.at_s, "dv_m_s": k.dv_m_s, "along": k.along });
    }
}

/// What holds a craft and how, or the way it points: what a picture draws it by. `then` is what was so at the moment
/// asked, none for one told as a craft on its own: held to something its audience does not know of, there is no word
/// of a berth, a line or a turn.
fn ties_json(
    v: &mut serde_json::Value,
    c: &Address,
    then: Option<&ChronicleState>,
    told: Option<&Told>,
    at_s: i64,
) {
    let row = then.and_then(|st| st.facts.get(c));
    let mount = row.and_then(sse_trigger::mount::mount_of);
    let kept_back = mount
        .as_ref()
        .is_some_and(|m| told.is_some_and(|t| t.hidden(&m.on)));
    if let Some(m) = mount.filter(|_| !kept_back) {
        v["held"] = serde_json::json!({ "on": m.on, "port": m.port, "own_port": m.own_port, "berth": m.berth.map(|b| b.made()) });
        let left_s = m.berth.map_or(0.0, |b| b.left_s(at_s));
        if let Some((b, way)) = m
            .berth
            .zip(m.berth.and_then(|b| b.come))
            .filter(|_| left_s > 0.0)
        {
            v["held"]["come"] = serde_json::json!({
                "motion": b.motion(at_s, LINE_ROWS),
                "axis": way.turn.map_or([0.0, 0.0, 1.0], |t| t.axis),
                "left_s": left_s,
            });
            // What the two will turn about once it is there.
            if let Some(p) = then.and_then(|st| line_of(st, c)) {
                v["held"]["come"]["about_m"] = serde_json::json!(p.centre_m());
            }
        }
        if let Some(p) = then.and_then(|st| line_now(st, c, at_s)) {
            v["held"]["line"] = line_json(&p, at_s);
        }
    } else if let Some(h) = then
        .filter(|_| !kept_back)
        .and_then(|st| sse_trigger::mount::heading_now(st, c, at_s))
    {
        v["heading"] = serde_json::to_value(h).expect("plain");
        if let Some(t) = &h.turn {
            // As it stands at the moment asked, so no date goes with it.
            v["heading"]["turn"] = serde_json::json!({ "hz": t.hz, "axis": t.axis });
            if t.over_s > 0.0 {
                v["heading"]["turn"]["from_hz"] = t.from_hz.into();
                v["heading"]["turn"]["over_s"] = t.over_s.into();
            }
        }
    }
}

/// The craft between the stars, each told by where it stands off another there (`near`, `with` that craft, on the star
/// map's axes): those within reach of one another by the same one, which is the craft the rest were let go from where
/// it is among them. One on its own is by itself. `out`: each one's row of `elsewhere`, who it is or what carries it,
/// and that one's log.
fn beside_between_stars(
    u: &mut crate::Universe,
    key: Option<&str>,
    eph: &dyn Ephemeris,
    out: Vec<(usize, Address, FlightLog)>,
    elsewhere: &mut [serde_json::Value],
    at_s: i64,
) {
    use sse_nav::company::{apart, left, BESIDE_M};
    let root = u.root.clone();
    // Each by the craft its line of releases goes back to, and where it stands off that one.
    let mut by: BTreeMap<String, Vec<(usize, bool, V3, V3)>> = BTreeMap::new();
    for (row, who, log) in out {
        let (mut first, mut log) = (who, log);
        let (mut r, mut v) = ([0.0; 3], [0.0; 3]);
        for _ in 0..DEPTH {
            let Some(up) =
                left(&log, at_s).and_then(|(off, _)| crate::in_universe(&root, &off.of).ok())
            else {
                break;
            };
            let its = record_solved(u, &up, key, eph);
            let Some((dr, dv)) = apart(&log, &its, at_s) else {
                break;
            };
            (r, v) = (add(r, dr), add(v, dv));
            (first, log) = (up, its);
        }
        let is_it = elsewhere[row]["construct"].as_str() == Some(first.to_string().as_str());
        by.entry(first.to_string())
            .or_default()
            .push((row, is_it, r, v));
    }
    for (_, mut these) in by {
        these.order_by_key(|(row, is_it, _, _)| (!is_it, *row));
        let mut firsts: Vec<(String, V3, V3)> = vec![];
        for (row, _, r, v) in these {
            let there = firsts
                .iter()
                .find(|(_, q, _)| norm(sub(r, *q)) <= BESIDE_M)
                .cloned()
                .unwrap_or_else(|| {
                    let own = elsewhere[row]["construct"].as_str().unwrap_or_default();
                    firsts.push((own.to_string(), r, v));
                    (own.to_string(), r, v)
                });
            elsewhere[row]["near"] = serde_json::json!({
                "with": there.0, "r_m": sub(r, there.1), "v_m_s": sub(v, there.2) });
        }
    }
}

/// Whether a read says the craft is somewhere in its log's span (not before it, gone or unlogged).
fn flying(kind: &str) -> bool {
    !matches!(kind, "before" | "gone" | "unlogged")
}

/// Where a craft going freely through space is round what holds it, how it
/// moves there, and where that is: nothing for one on the ground, in the
/// air or between the stars.
pub(crate) fn free_state(
    u: &mut crate::Universe,
    c: &Address,
    at_s: i64,
    nav: &sse_nav::NavSystem,
) -> Option<(V3, V3, V3)> {
    let eph = Lenient { inner: nav };
    let at = record_solved(u, c, None, &eph).at(at_s, &eph);
    let (r, v, _) = eph.place(free_round(&at, &eph)?, Instant::seconds(at_s))?;
    Some((sub(at.r_m?, r), sub(at.v_m_s?, v), r))
}

/// What a craft goes freely round.
fn free_round<'a>(at: &'a sse_nav::flightlog::At, eph: &Lenient) -> Option<&'a str> {
    let with = at.with.as_deref().unwrap_or("star");
    match at.kind.as_str() {
        "orbit" => (!eph.stood_in(with)).then_some(with),
        "course" => Some("star"),
        _ => None,
    }
}

/// A craft broken up (DS1), as a picture needs it at `at_s`: `then` is how
/// it was the second it broke. The craft's own place becomes that of the
/// middle of its mass, going on unpushed, and each piece goes its own way
/// round the same world. Nothing where it is not yet broken, or, for
/// players, where they have not been told.
fn broken_json(
    row: &BTreeMap<String, Value>,
    then: &sse_nav::flightlog::At,
    at_s: i64,
    eph: &Lenient,
    players: bool,
) -> Option<(serde_json::Value, V3, V3)> {
    let mut b = serde_json::to_value(row.get(sse_trigger::broken::BROKEN)?).ok()?;
    if players && b[sse_trigger::broken::TOLD] != true {
        return None;
    }
    let from_s = b["at_s"].as_i64()?;
    let round = free_round(then, eph)?;
    let (rb, vb, mu) = eph.place(round, Instant::seconds(from_s))?;
    let (r0, v0) = (sub(then.r_m?, rb), sub(then.v_m_s?, vb));
    let dt = (at_s - from_s) as f64;
    let goes = |r: V3, v: V3| -> Option<(V3, V3)> {
        if dt == 0.0 {
            return Some((r, v));
        }
        Some(elements_from_state(r, v, mu, from_s)?.state(mu, dt))
    };
    let (r, v) = goes(r0, v0)?;
    let axes: [V3; 3] = serde_json::from_value(b["axes"].clone()).ok()?;
    let world =
        |p: V3| [0, 1, 2].map(|i| axes[0][i] * p[0] + axes[1][i] * p[1] + axes[2][i] * p[2]);
    let three = |x: &serde_json::Value| serde_json::from_value::<V3>(x.clone()).ok();
    for p in b["pieces"].as_array_mut().into_iter().flatten() {
        let (at_m, kick) = (three(&p["at_m"])?, three(&p["v_m_s"])?);
        let (pr, pv) = goes(add(r0, world(at_m)), add(v0, world(kick)))?;
        p["r_m"] = serde_json::json!(sub(pr, r));
        p["goes_m_s"] = serde_json::json!(sub(pv, v));
        let turns = p["hz"].as_f64()? * dt;
        p["turns"] = serde_json::json!(turns - sse_core::math::floor(turns));
    }
    b["after_s"] = dt.into();
    let (rn, vn, _) = eph.place(round, Instant::seconds(at_s))?;
    Some((b, add(rn, r), add(vn, v)))
}

/// The nearest world up from `with` (what it orbits, and what that orbits) that the flight figures hold; the star is no stand-in.
fn held_host(
    facts: &BTreeMap<Address, BTreeMap<String, Value>>,
    with: &str,
    eph: &Lenient,
) -> Option<String> {
    let mut at: Address = with.parse().ok()?;
    for _ in 0..4 {
        at = match facts.get(&at)?.get("orbit.host")? {
            Value::Text(t) => t.parse().ok()?,
            _ => return None,
        };
        if let Some((n, _)) = eph.resolve(&at.to_string()) {
            return (n != "star").then_some(n);
        }
    }
    None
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
    follow: Option<&str>,
) -> (
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    usize,
    Vec<String>,
) {
    let eph = Lenient { inner: nav };
    // A fixture is a published system with no campaign behind it: its worlds are no one's secret.
    let told = shown.filter(|_| system.is_some()).map(|addresses| Told {
        addresses,
        nav,
        eph: &eph,
    });
    let mut ships = vec![];
    let mut elsewhere = vec![];
    let mut out = vec![];
    let mut notes = vec![];
    // The record's ships, each listed.
    let root = u.root.clone();
    let logged = flights::logged(u.record.events(), &root);
    // A craft taken back (Undo) is nowhere, whatever its log says.
    let state = (!logged.is_empty()).then(|| u.chronicle.state_at(UniverseTime::seconds(i64::MAX)));
    // What each holds to and is held by, as of the moment asked.
    let then = state
        .is_some()
        .then(|| u.chronicle.state_at(UniverseTime::seconds(at_s)));
    for c in logged {
        let cs = c.to_string();
        if shown.is_some_and(|s| !s.contains(&cs))
            || state
                .as_ref()
                .is_some_and(|st| crate::withdraw::is_withdrawn(&st.facts, &c))
        {
            continue;
        }
        let log = record_solved(u, &c, key, &eph);
        let mut at = log.at(at_s, &eph);
        // One broken up goes where it was going the second it broke, whatever was planned for it; it is told
        // from here on as any craft is, so that second's words name nothing this audience has not been shown.
        let mut stands_s = at_s;
        let broken = then
            .as_ref()
            .and_then(|st| st.facts.get(&c))
            .filter(|row| row.contains_key(sse_trigger::broken::BROKEN))
            .and_then(|row| {
                let from_s = match row.get(sse_trigger::broken::BROKEN) {
                    Some(Value::Map(m)) => match m.get("at_s") {
                        Some(Value::Int(s)) => i64::try_from(*s).ok()?,
                        _ => return None,
                    },
                    _ => return None,
                };
                let before = log.at(from_s, &eph);
                let (b, r, v) = broken_json(row, &before, at_s, &eph, shown.is_some())?;
                stands_s = from_s;
                at = sse_nav::flightlog::At {
                    r_m: Some(r),
                    v_m_s: Some(v),
                    ..before
                };
                Some(b)
            });
        // What a held craft is carried round: its compound's root's own answer.
        let mut round = None;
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
                round = Some((there, l));
            }
        }
        // At a moon the flight figures do not hold, whose own address names no planet (an imported one's): at what it goes round.
        let mut at_host = false;
        if at.r_m.is_none() && flying(&at.kind) {
            let up = then
                .as_ref()
                .zip(at.with.as_deref())
                .and_then(|(st, w)| held_host(&st.facts, w, &eph));
            if let Some((r, v, _)) = up.and_then(|h| eph.body(&h, Instant::seconds(at_s))) {
                (at.r_m, at.v_m_s, at_host) = (Some(r), Some(v), true);
            }
        }
        // At a moon these figures do not hold it is only known to be somewhere by the planet.
        let vague = at_host || at.with.as_deref().is_some_and(|w| eph.stood_in(w));
        // From here on, a craft is told as this audience knows it.
        let mut piece = log.piece_at(stands_s).map(|(_, p)| p);
        let mut alone = false;
        if let Some(t) = &told {
            let held = matches!(at.kind.as_str(), "docked" | "mounted");
            t.at(
                &mut at,
                piece,
                round
                    .as_ref()
                    .map(|(a, l)| (a, l.piece_at(at_s).map(|(_, p)| p))),
            );
            alone = held && !matches!(at.kind.as_str(), "docked" | "mounted");
            if let Some((_, l)) = round.as_ref().filter(|_| alone) {
                piece = l.piece_at(at_s).map(|(_, p)| p);
            }
        }
        if !flying(&at.kind) {
            continue;
        }
        let stood = at_host || at.with.as_deref().is_some_and(|w| eph.stood_in(w));
        if at.r_m.is_some() {
            let mut v = ship_json(&cs, &log.name, "record", &at, stood);
            if let Some(b) = broken {
                v["broken"] = b;
            }
            // Where on the ground or in the air it is belongs to the world it says it is at.
            if let Some(g) = piece
                .filter(|_| at.kind == "landed")
                .and_then(|p| ground_json(p, at_s))
            {
                v["ground"] = g;
            }
            if let Some(a) = piece
                .filter(|_| at.kind == "aloft")
                .and_then(|p| aloft_json(p, at_s))
            {
                v["aloft"] = a;
                // How hard that air presses on a craft that dived there, for what its makers say it stands (DV1).
                if let Some(x) = strain_at(&u.record, &c, at_s) {
                    v["aloft"]["strain"] = x.into();
                }
            }
            if let Some(h) = piece
                .filter(|_| at.kind == "hop")
                .and_then(|p| hop_json(p, at_s))
            {
                v["hop"] = h;
                // At the bottom of a dive or a climb: the record has it from when it got there.
                if let (Some(p), Some(way)) = (piece, v["hop"]["air"]["way"].as_str()) {
                    let there = if way == "up" {
                        Some(p.from_s - 1)
                    } else {
                        p.to_s
                    };
                    if let Some(x) = there.and_then(|t| strain_at(&u.record, &c, t)) {
                        v["hop"]["air"]["strain"] = x.into();
                    }
                }
            }
            if at.kind == "orbit" && !vague {
                if let Some(n) = near_json(&at, at.with.as_deref(), at_s, &eph) {
                    v["near"] = n;
                }
            }
            match round.as_ref().filter(|_| alone) {
                // Its own engines are still: what carries it is what burns, and that is not spoken of.
                Some((_, l)) => {
                    flying_json(&mut v, l, &at, at_s, &eph);
                    let o = v.as_object_mut().expect("a map");
                    o.remove("burn");
                    o.remove("kick");
                }
                None => flying_json(&mut v, &log, &at, at_s, &eph),
            }
            if let Some((there, _)) = round.filter(|(t, _)| {
                !alone && t.kind == "orbit" && !t.with.as_deref().is_some_and(|w| eph.stood_in(w))
            }) {
                if let Some(mut n) = near_json(&there, there.with.as_deref(), at_s, &eph) {
                    n["with"] = there.with.clone().into();
                    v["near"] = n;
                }
            }
            // Held to a structure: beside the world that stands by. A structure not shown is never pointed at.
            let dock = log
                .piece_at(at_s)
                .filter(|(_, p)| !told.as_ref().is_some_and(|t| t.piece_names_hidden(p)))
                .and_then(|(_, p)| dock_of(p, at_s, &eph));
            if let Some(d) = dock {
                if let Some(mut n) = near_json(&at, Some(&d.around), at_s, &eph) {
                    n["with"] = d.around.into();
                    v["near"] = n;
                }
            }
            if let Some(t) = &told {
                t.picture(&mut v, &at, at_s);
            }
            ties_json(
                &mut v,
                &c,
                then.as_ref().filter(|_| !alone),
                told.as_ref(),
                at_s,
            );
            ships.push(v);
        } else {
            let mut v = ship_json(&cs, &log.name, "record", &at, false);
            // Between the stars, itself or the craft that carries it.
            let (who, its) = round.map_or((c.clone(), log), |(_, l)| {
                (l.construct.parse().unwrap_or_else(|_| c.clone()), l)
            });
            let place = its.at(at_s, &eph);
            if place.at_pc.is_some() && place.v_km_s.is_some() {
                ties_json(
                    &mut v,
                    &c,
                    then.as_ref().filter(|_| !alone),
                    told.as_ref(),
                    at_s,
                );
                if let Some(b) = its
                    .piece_at(at_s)
                    .filter(|_| who == c)
                    .and_then(|(_, p)| sse_nav::push::push_at(p, at_s, &eph))
                {
                    v["burn"] = serde_json::json!({ "throttle": 1.0, "along": b.along });
                }
                out.push((elsewhere.len(), who, its));
            }
            elsewhere.push(v);
        }
    }
    beside_between_stars(u, key, &eph, out, &mut elsewhere, at_s);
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
                "orbit" | "landed" | "aloft" | "hop" => at.with.clone(),
                "docked" | "mounted" => cur
                    .with
                    .clone()
                    .filter(|_| matches!(cur.kind.as_str(), "orbit" | "landed" | "aloft" | "hop")),
                _ => None,
            }
            .filter(|w| eph.moon(w).is_some() || eph.resolve(w).is_some_and(|(n, _)| n != "star"));
            // Published history at a world this audience has not been shown is not told, nor counted.
            let kept_back = |w: &str| {
                told.as_ref().is_some_and(|t| {
                    let planet = eph.resolve(w).and_then(|(n, _)| nav.held(&n));
                    eph.moon(w).is_some_and(|m| t.hidden(&m))
                        || planet.is_some_and(|b| t.hidden(&b.address))
                })
            };
            if [world.as_deref(), at.with.as_deref()]
                .into_iter()
                .flatten()
                .any(kept_back)
            {
                continue;
            }
            // The one followed is told by itself, with where it is about its world, called as this system calls it.
            let followed = follow == Some(l.construct.as_str());
            let near = world
                .as_deref()
                .filter(|_| followed && cur.kind == "orbit")
                .and_then(|w| Some((w.to_string(), near_json(&cur, Some(w), at_s, &eph)?)));
            let world = world.filter(|_| near.is_none());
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
                    let mut v = ship_json(&l.construct, &l.name, &src, &at, stood);
                    if let Some(e) = l.ended_at(at_s) {
                        // Past its end of mission: drifting, drawn greyed (Alex, 15 Dec 2026).
                        // An estimated end (no source dates it) says so.
                        v["ended"] = true.into();
                        if e.mark != sse_nav::flightlog::Mark::Recorded {
                            v["ended_guess"] = e.why.clone().unwrap_or_default().into();
                        }
                    }
                    if followed {
                        if let Some((w, mut n)) = near {
                            n["with"] = w.into();
                            v["near"] = n;
                        }
                        flying_json(&mut v, l, &at, at_s, &eph);
                        let beside = v["near"]["with"].as_str().map(str::to_string);
                        if let Some(w) = beside.and_then(|w| {
                            eph.moon(&w)
                                .or_else(|| Some(nav.held(&eph.resolve(&w)?.0)?.address.clone()))
                        }) {
                            v["near"]["with"] = w.into();
                        }
                    }
                    ships.push(v);
                }
            }
        }
    }
    let gathered: Vec<serde_json::Value> = gathered
        .into_iter()
        .map(|(w, (n, kinds, names))| {
            let stood = eph.stood_in(&w);
            let place = eph.place(&w, Instant::seconds(at_s)).map(|b| b.0);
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

/// The names of the campaign's own systems, for the words of a craft between
/// them; none are looked up while nothing has flown.
fn system_names(u: &crate::Universe) -> BTreeMap<String, String> {
    if flights::logged(u.record.events(), &u.root).is_empty() {
        return BTreeMap::new();
    }
    let mut state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
    crate::withdraw::drop_withdrawn(&mut state.facts);
    crate::adopt::systems_in(&state, &u.root)
        .into_keys()
        .filter_map(|s| {
            Some((
                s.to_string(),
                crate::adopt::name_of(&state.facts, Some(&s))?,
            ))
        })
        .collect()
}

impl crate::Kernel {
    /// The system a flight read is placed in, with a key for the caches:
    /// a NAV fixture, an inline nav system (never cached) or a universe system.
    pub(crate) fn flight_nav(
        &mut self,
        fixture: Option<&str>,
        nav: Option<&sse_nav::NavSystem>,
        system: Option<&str>,
    ) -> Result<(sse_nav::NavSystem, Option<String>), Response> {
        let u = self.universe()?;
        let w = crate::NavAsk::need(Some(&mut *u), fixture, nav, system, None)?;
        let mut s = crate::nav::nav_system(w.source(Some(u), &[], false))?.0;
        s.system_names.extend(system_names(u));
        let key = match &w {
            crate::NavAsk::Fixture(f) => Some(format!("fixture:{f}")),
            crate::NavAsk::Inline(_) => None,
            // The system's facts can change with an edit, so its key carries the chronicle's head.
            crate::NavAsk::System { system, .. } => {
                Some(format!("system:{system}@{}", u.chronicle.events().len()))
            }
        };
        Ok((s, key))
    }

    /// The system a committed flight is read against (FL1): as `flight_nav`,
    /// and with no source at all an empty system, for a flight whose legs all
    /// run between the stars (they keep their own numbers and need no orbits).
    /// A planned course in such a flight cannot be solved and says so.
    pub(crate) fn flight_nav_or_none(
        &mut self,
        fixture: Option<&str>,
        nav: Option<&sse_nav::NavSystem>,
        system: Option<&str>,
    ) -> Result<(sse_nav::NavSystem, Option<String>), Response> {
        if fixture.is_none() && nav.is_none() && system.is_none() {
            return Ok((
                sse_nav::NavSystem {
                    name: String::new(),
                    star_name: None,
                    star_mass_msun: 0.0,
                    star_luminosity_lsun: 0.0,
                    star_radius_rsun: 0.0,
                    t0_s: 0.0,
                    bodies: vec![],
                    belts: vec![],
                    structures: vec![],
                    system_names: system_names(self.universe()?),
                    moons: None,
                    near: vec![],
                },
                Some("between-stars".into()),
            ));
        }
        self.flight_nav(fixture, nav, system)
    }
}

// ------------------------------------------------------- TV2: where it is now

/// Whether a log flies to or from `w` as a moon, or a moon of it.
fn moons_planet(log: &FlightLog, w: &str, eph: &dyn Ephemeris) -> bool {
    log.pieces.iter().any(|q| {
        let n = match &q.state {
            State::Orbit { around, .. } => Some(around),
            State::Course {
                course: Course::TwoBurns { to, .. },
            } => to.as_ref(),
            _ => None,
        };
        n.and_then(|n| eph.moon(n)).is_some_and(|m| {
            eph.name_of(&m) == eph.name_of(w)
                || eph
                    .moon_round(&m)
                    .is_some_and(|p| eph.name_of(&p) == eph.name_of(w))
        })
    })
}

/// The stage a piece puts a craft in, for the flight computer: parked,
/// landed, docked or mounted at a place; coasting, burning or falling in
/// for its capture between places; between the stars; gone.
fn stage(p: &Piece, t_s: i64, eph: &dyn Ephemeris) -> &'static str {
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
            _ if sse_nav::push::push_at(p, t_s, eph).is_some() => "burning",
            _ => "coasting",
        },
        State::Landed { .. } => "landed",
        State::Aloft { .. } => "aloft",
        State::Hop { .. } => "hopping",
        State::Docked { .. } => "docked",
        State::Mounted { .. } => "mounted",
        State::BetweenStars { .. } => "between_stars",
        State::Adrift { .. } => "adrift",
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
    // A leg between the stars ends at its arrival second, where its arrive
    // stop puts the ship (below), as the screens read it: arrived, not still
    // between the stars (FL1).
    let piece = log
        .piece_at(at_s)
        .filter(|(_, p)| p.to_s != Some(at_s) || !matches!(p.state, State::BetweenStars { .. }));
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
        Some((_, p)) => stage(p, at_s, &eph).into(),
        None => at.kind.clone(),
    };
    let mut v = serde_json::to_value(&at).expect("plain");
    v["stage"] = stage.clone().into();
    v["construct"] = c.to_string().into();
    if matches!(
        stage.as_str(),
        "parked" | "landed" | "aloft" | "hopping" | "docked" | "mounted"
    ) {
        if let Some(w) = &at.with {
            v["at"] = w.clone().into();
        }
    }
    // Past a leg that keeps no state after it (a leg between the stars): it is where its last arrival put it.
    if piece.is_none() {
        let arrived = log
            .events
            .iter()
            .filter(|e| e.at_s <= at_s)
            .filter_map(|e| match &e.what {
                What::Stop(st) if st.kind == "arrive" => st.place_id.as_ref().map(|p| (e.at_s, p)),
                _ => None,
            })
            .max_by_key(|(t, _)| *t);
        let last_end = log.pieces.iter().filter_map(|p| p.to_s).max();
        if let Some((_, place)) = arrived.filter(|(t, _)| last_end.is_none_or(|e| *t >= e)) {
            v["stage"] = "arrived".into();
            v["at"] = place.clone().into();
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
    // What Cancel would do now (design section 10), offered at every second of a flight.
    if !matches!(stage.as_str(), "before" | "gone" | "unlogged") {
        let (_, does, risk) = cancel_outcome(&log, at_s, &eph);
        v["cancel"] = serde_json::json!({ "does": does, "risk": risk });
    }
    // The next mark ahead, on the voyage under way or the next one.
    if let Some((a, b)) = log.track_span(at_s, &eph) {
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

// ------------------------------------------- TV10: committing and changing

/// The flight a piece belongs to, as `commit_flight` tags it (`src`).
fn flight_of(p: &Piece) -> Option<&str> {
    p.src.as_deref().filter(|s| s.starts_with("flight:"))
}

/// The entries of `c`'s log a new plan from `from_s` replaces: every planned
/// piece starting at or after it, and every planned event after it. What has
/// been flown, recorded or authored stays.
fn plan_ahead(record: &Chronicle, c: &Address, from_s: i64) -> Vec<String> {
    let (_, es) = assemble(record, c, UniverseTime::seconds(i64::MAX));
    es.iter()
        .filter(|e| match e.entry {
            Entry::Piece => sse_core::json::from_text::<Piece>(&e.body)
                .is_ok_and(|p| p.mark == Mark::Planned && p.from_s >= from_s),
            Entry::Event => sse_core::json::from_text::<LogEvent>(&e.body)
                .is_ok_and(|v| v.mark == Mark::Planned && v.at_s > from_s),
            _ => false,
        })
        .map(|e| e.event.clone())
        .collect()
}

/// When a leg under way at `t_s` that cannot be called off ends (`CalledOff::RunsOn`, or a hop already up).
fn runs_on_to(log: &FlightLog, t_s: i64) -> Option<i64> {
    let (_, p) = log.piece_at(t_s)?;
    let runs_on = match &p.state {
        State::BetweenStars { leg } => called_off(leg, p, t_s) == Some(CalledOff::RunsOn),
        State::Hop { .. } => true,
        _ => false,
    };
    (p.from_s < t_s && runs_on).then_some(p.to_s).flatten()
}

/// As [`plan_ahead`] from the second a leg ends, keeping its own arrival then. A hop's arrival is a piece of its own: it
/// stands there from that second (`stands`).
fn after_arrival(record: &Chronicle, c: &Address, end_s: i64, stands: bool) -> Vec<String> {
    let mut out = plan_ahead(record, c, end_s + i64::from(stands));
    let (_, es) = assemble(record, c, UniverseTime::seconds(i64::MAX));
    out.extend(
        es.iter()
            .filter(|e| {
                e.entry == Entry::Event
                    && sse_core::json::from_text::<LogEvent>(&e.body).is_ok_and(|v| {
                        v.mark == Mark::Planned
                            && v.at_s == end_s
                            && matches!(&v.what, sse_nav::flightlog::What::Stop(s) if s.kind == "depart")
                    })
            })
            .map(|e| e.event.clone()),
    );
    out
}

fn withdraw_all(
    record: &mut Chronicle,
    root: &Address,
    construct: &str,
    ids: &[String],
    writer: &str,
    reason: &str,
    at_s: i64,
) -> Result<(), Response> {
    for id in ids {
        write(
            record,
            Write {
                root,
                construct,
                piece: None,
                event: None,
                name: None,
                about: None,
                withdraw: Some(id.clone()),
                writer: writer.to_string(),
                reason: Some(reason.to_string()),
                at_s,
            },
        )?;
    }
    Ok(())
}

/// One entry to write: a piece or an event.
enum Put {
    Piece(serde_json::Value),
    Event(serde_json::Value),
}

fn put(
    record: &mut Chronicle,
    root: &Address,
    construct: &str,
    what: Put,
    writer: &str,
    reason: Option<String>,
    at_s: i64,
) -> Result<String, Response> {
    let (piece, event) = match what {
        Put::Piece(p) => (Some(p), None),
        Put::Event(e) => (None, Some(e)),
    };
    let (id, _, _) = write(
        record,
        Write {
            root,
            construct,
            piece,
            event,
            name: None,
            about: None,
            withdraw: None,
            writer: writer.to_string(),
            reason,
            at_s,
        },
    )?;
    Ok(id)
}

pub(crate) struct Commit<'a> {
    pub construct: &'a str,
    pub legs: &'a [serde_json::Value],
    pub accel_g: Option<f64>,
    /// The record's kept kinds: a leg's tank levels are kept values.
    pub reg: &'a sse_record::Registry,
    pub writer: String,
    pub at_s: i64,
}

/// The tank levels a leg leaves on arrival (`tanks`: kept kind to value,
/// such as `fuel.propellant`), as the planner counted them, refuels on the
/// way included. A kind the record does not keep is refused when written.
fn tanks_of(leg: &serde_json::Value) -> Result<BTreeMap<String, f64>, Response> {
    let Some(t) = leg.get("tanks") else {
        return Ok(BTreeMap::new());
    };
    let t = t
        .as_object()
        .ok_or_else(|| bad("tanks: a kept kind for each tank and what it holds on arrival"))?;
    t.iter()
        .map(|(k, v)| match v.as_f64() {
            Some(x) if x.is_finite() && x >= 0.0 => Ok((k.clone(), x)),
            _ => Err(bad(format!(
                "tanks.{k}: what the tank holds on arrival, 0 or more"
            ))),
        })
        .collect()
}

/// A refuelling stop at the end of a leg (RF3): done `after_s` from arriving,
/// with the fuel taken on and every level it leaves.
#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Refuel {
    pub after_s: i64,
    #[serde(default)]
    pub fuel_kg: f64,
    #[serde(default)]
    pub words: String,
    pub sets: Vec<RefuelSet>,
}

/// One kept level a refuelling stop leaves: a value, or an amount added to
/// whatever stands there by then.
#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct RefuelSet {
    pub address: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub add: Option<f64>,
}

/// One committed leg as the screens draw it: the second it starts (the ship
/// waiting for its window), leaves and arrives, read off its solved pieces.
struct LegOut {
    from: String,
    to: String,
    from_s: i64,
    leave_s: i64,
    to_s: i64,
    course: String,
    tanks: BTreeMap<String, f64>,
    /// What is taken on once there (RF3).
    refuel: Option<Refuel>,
    /// Left adrift (FL2): no arrive stop.
    adrift: bool,
}

/// A leg's pieces, from, to and course: a planned course inside a system is
/// solved (TV1, TV2); a leg between the stars keeps its own numbers.
/// A leg solved: its pieces, the strip's marks, notes, and its from, to and course (or means).
type LegPieces = (Vec<Piece>, Vec<serde_json::Value>, Vec<String>, [String; 3]);

fn leg_pieces(
    leg: &serde_json::Value,
    nav: &sse_nav::NavSystem,
    accel_g: Option<f64>,
) -> Result<LegPieces, Response> {
    let mut plain = leg.clone();
    if let Some(o) = plain.as_object_mut() {
        o.remove("tanks");
        o.remove("refuel");
    }
    let raw: Piece = serde_json::from_value(plain.clone()).map_err(|e| bad(format!("leg: {e}")))?;
    let names = |l: &serde_json::Value, kind: &str| {
        [
            l["from"].as_str().unwrap_or_default().to_string(),
            l["to"].as_str().unwrap_or_default().to_string(),
            l[kind].as_str().unwrap_or_default().to_string(),
        ]
    };
    match &raw.state {
        State::Course {
            course: Course::Planned { course },
        } => {
            let ends = names(course, "course");
            let (ps, ms, ns) = solve_one(&plain, nav, accel_g)?;
            let ps = ps
                .into_iter()
                .map(|p| serde_json::from_value(p).map_err(|e| bad(format!("piece: {e}"))))
                .collect::<Result<_, _>>()?;
            Ok((ps, ms, ns, ends))
        }
        State::BetweenStars { leg: l } => {
            if raw.to_s.is_none() {
                return Err(bad("a leg between the stars says when it arrives (to_s)"));
            }
            Ok((vec![raw.clone()], vec![], vec![], names(l, "means")))
        }
        // A hop between two places on one world (HP1), flown by `plan_hop`; it stands at the second from then on.
        State::Hop {
            body,
            to_lat_deg,
            to_lon_deg,
            path,
            to_place,
            then,
            ..
        } => {
            let Some(end) = raw.to_s.filter(|t| *t > raw.from_s) else {
                return Err(bad("a hop says when it comes down (to_s)"));
            };
            if path.iter().flatten().any(|x| !x.is_finite())
                || path.windows(2).any(|w| w[1][0] < w[0][0])
            {
                return Err(bad("a hop's path is lines of seconds, share of the way and height, in order"));
            }
            let stands = Piece {
                from_s: end,
                to_s: None,
                state: match then.as_deref() {
                    Some(s @ (State::Orbit { .. } | State::Aloft { .. } | State::Docked { .. })) => s.clone(),
                    Some(_) => return Err(bad("a flight through a world's air ends in orbit, aloft, docked or on the ground")),
                    None => State::Landed {
                        body: body.clone(),
                        lat_deg: *to_lat_deg,
                        lon_deg: *to_lon_deg,
                        place: to_place.clone(),
                        wrecked: None,
                        faces_deg: None,
                        buried: None,
                        drove: vec![],
                        flew_m: vec![],
                        drove_mj: None,
                    },
                },
                ..raw.clone()
            };
            // It is at one world all along; the pieces keep the places on it.
            Ok((
                vec![raw.clone(), stands],
                vec![],
                vec![],
                [body.clone(), body.clone(), "hop".into()],
            ))
        }
        // Left adrift off any system (FL2): a stay, not a trip, open-ended
        // unless it says when it stops; it reaches no place, so it has no
        // arrive stop and leaves no tank levels.
        State::Adrift { from, to, .. } => {
            if leg.get("tanks").is_some() {
                return Err(bad("a craft left adrift arrives nowhere, so its leg leaves no tank levels"));
            }
            let name = |o: &Option<String>| o.clone().unwrap_or_default();
            Ok((vec![raw.clone()], vec![], vec![], [name(from), name(to), "adrift".into()]))
        }
        _ => Err(bad(
            "a flight's legs are planned courses inside a system (course kind planned), legs between the stars, hops between places on a world, or left adrift",
        )),
    }
}

/// The kept writes a flight made because of the log entries `ids` (a leg's
/// arrive stop causes the tank levels it leaves; a refuelling stop, what it
/// took from the world too): each one's date, the kinds it set and on what. Taken before anything new is written, since a new
/// plan's own stop can be the same event as an old one.
fn kept_caused_by(record: &Chronicle, ids: &[String]) -> Vec<Undo> {
    let mut out: Vec<Undo> = record
        .events()
        .iter()
        .filter(|e| {
            e.body.kind == sse_record::kinds::SET
                && e.body.causes.iter().any(|h| ids.contains(&h.hex()))
        })
        .flat_map(|e| {
            e.body
                .payload
                .set
                .iter()
                .filter(|(_, m)| !m.is_empty())
                .map(|(a, m)| {
                    (
                        e.body.occurred_at.s,
                        m.keys().cloned().collect::<Vec<String>>(),
                        e.id,
                        a.clone(),
                    )
                })
        })
        .collect();
    out.order();
    out
}

/// A kept write to take back: its date, the kinds it set, its event, what it set them on.
type Undo = (i64, Vec<String>, sse_core::ContentHash, Address);

/// The tank levels a withdrawn plan's arrivals would have left (cancel, a
/// new plan, a move, put back), taken back: each kept write those entries
/// caused is answered, at its own date, by the level
/// the record would hold there had those writes never been made, worked
/// through in date order. So the fuel a flight never burns is never taken,
/// and any other write (a new plan's arrival, a GM's top-up) still counts.
/// Written later than the arrival's own write, so it is the one the record
/// folds to; nothing is written where the level already stands.
fn take_back_fuel(
    record: &mut Chronicle,
    reg: &sse_record::Registry,
    undo: &[Undo],
    writer: &str,
    reason: &str,
) -> Result<usize, Response> {
    let gone: Vec<sse_core::ContentHash> = undo.iter().map(|u| u.2).collect();
    let publisher = Publisher::new(writer, "change_flight", "1");
    let mut n = 0;
    for (at, kinds, _, c) in undo {
        let t = UniverseTime::seconds(*at);
        // The record as if the taken-back writes had never been made, beside what it holds now.
        let without =
            sse_chronicle::fold(record.events().iter().filter(|e| !gone.contains(&e.id)), t);
        let now = record.state_at(t);
        for k in kinds {
            let want = without.get(c, k).cloned();
            if now.get(c, k) == want.as_ref() {
                continue;
            }
            sse_record::set_kept(
                record,
                reg,
                &sse_record::KeptSet {
                    address: c.clone(),
                    kind: k.clone(),
                    value: want,
                    writer: writer.to_string(),
                    reason: Some(format!("{reason}: not burned")),
                    causes: vec![],
                },
                t,
                &publisher,
            )
            .map_err(record_err)?;
            n += 1;
        }
    }
    Ok(n)
}

/// A flight's plan withdrawn, and the fuel its withdrawn arrivals took given back.
#[allow(clippy::too_many_arguments)]
fn withdraw_plan(
    record: &mut Chronicle,
    reg: &sse_record::Registry,
    root: &Address,
    c: &Address,
    ids: &[String],
    writer: &str,
    reason: &str,
    at_s: i64,
) -> Result<usize, Response> {
    let undo = kept_caused_by(record, ids);
    withdraw_all(record, root, &c.to_string(), ids, writer, reason, at_s)?;
    take_back_fuel(record, reg, &undo, writer, reason)
}

/// `commit_flight` (TV10, FL1): the one way a flight is committed. Its legs,
/// planned courses inside a system (solved, TV1, TV2) or legs between the
/// stars (kept as given), are written to the construct's log in one go,
/// every piece tagged with the flight's id: a depart stop, the pieces, and
/// an arrive stop at the end of each leg. A leg's `tanks` (what it leaves
/// in each tank on arrival) are kept values dated at that arrival, caused by
/// its arrive stop, so the record's fuel follows the campaign's clock with
/// nothing to step it, and a change to the flight takes back what it
/// withdraws. The plan already ahead of the ship from the first leg's start
/// is withdrawn first: a new plan replaces the old one. A planned leg that
/// cannot be solved is written as planned, with the reason in the notes.
pub(crate) fn commit(
    u: &mut crate::Universe,
    nav: &sse_nav::NavSystem,
    w: Commit,
) -> Result<serde_json::Value, Response> {
    let c = crate::in_universe(&u.root, w.construct)?;
    if w.legs.is_empty() {
        return Err(bad("commit_flight needs at least one leg"));
    }
    let mut solved: Vec<Piece> = vec![];
    let mut marks: Vec<serde_json::Value> = vec![];
    let mut notes: Vec<String> = vec![];
    let mut legs: Vec<LegOut> = vec![];
    for leg in w.legs {
        let tanks = tanks_of(leg)?;
        let refuel: Option<Refuel> = match leg.get("refuel") {
            None => None,
            Some(r) => Some(
                serde_json::from_value(r.clone()).map_err(|e| bad(format!("leg refuel: {e}")))?,
            ),
        };
        let (ps, ms, ns, [from, to, course]) = leg_pieces(leg, nav, w.accel_g)?;
        let travel = |p: &&Piece| {
            matches!(
                p.state,
                State::Course { .. } | State::BetweenStars { .. } | State::Hop { .. }
            )
        };
        let first = ps.first().map_or(0, |p| p.from_s);
        let leave_s = ps.iter().find(travel).map_or(first, |p| p.from_s);
        let to_s = ps
            .iter()
            .filter(travel)
            .filter_map(|p| p.to_s)
            .max()
            .unwrap_or(leave_s);
        let adrift = ps.iter().any(|p| matches!(p.state, State::Adrift { .. }));
        legs.push(LegOut {
            from,
            to,
            from_s: first,
            leave_s,
            to_s,
            course,
            tanks,
            refuel,
            adrift,
        });
        solved.extend(ps);
        marks.extend(ms);
        notes.extend(ns);
    }
    let start = solved.iter().map(|p| p.from_s).min().expect("a leg");
    let arrive = legs.iter().map(|l| l.to_s).max().unwrap_or(start);
    let id = format!("flight:{}@{start}", c.last().key());
    let root = u.root.clone();
    let cs = c.to_string();
    let old = plan_ahead(&u.record, &c, start);
    let undo = kept_caused_by(&u.record, &old);
    withdraw_all(
        &mut u.record,
        &root,
        &cs,
        &old,
        &w.writer,
        "replaced by a new plan",
        w.at_s,
    )?;
    let mut entries = vec![];
    let stop = |at: i64, kind: &str, place: &str| serde_json::json!({ "at_s": at, "kind": "stop", "type": kind, "place_id": place, "mark": "planned", "src": id });
    let from = legs.first().map(|l| l.from.clone()).unwrap_or_default();
    entries.push(put(
        &mut u.record,
        &root,
        &cs,
        Put::Event(stop(start, "depart", &from)),
        &w.writer,
        None,
        w.at_s,
    )?);
    for p in &solved {
        let mut p = p.clone();
        p.src = Some(id.clone());
        entries.push(put(
            &mut u.record,
            &root,
            &cs,
            Put::Piece(serde_json::to_value(&p).expect("plain")),
            &w.writer,
            None,
            w.at_s,
        )?);
    }
    let publisher = Publisher::new(&w.writer, "commit_flight", "1");
    // A level's reason names the place as people do ("voyage to Mars"); a place the system does not hold keeps its address.
    let names = Lenient { inner: nav };
    let mut kept = vec![];
    for l in legs.iter().filter(|l| !l.adrift) {
        let e = put(
            &mut u.record,
            &root,
            &cs,
            Put::Event(stop(l.to_s, "arrive", &l.to)),
            &w.writer,
            None,
            w.at_s,
        )?;
        let cause = sse_core::hash::ContentHash::parse(&e).expect("an event id");
        entries.push(e);
        for (kind, v) in &l.tanks {
            let k = sse_record::set_kept(
                &mut u.record,
                w.reg,
                &sse_record::KeptSet {
                    address: c.clone(),
                    kind: kind.clone(),
                    value: Some(sse_core::cbor::Value::Float(*v)),
                    writer: w.writer.clone(),
                    reason: Some(format!("voyage to {}", names.name_of(&l.to))),
                    causes: vec![cause],
                },
                UniverseTime::seconds(l.to_s),
                &publisher,
            )
            .map_err(record_err)?;
            kept.push(k.hex());
        }
        // RF3: the stop that fills them up: its own entry on the log, and every level it leaves, caused by it.
        let Some(r) = &l.refuel else { continue };
        let done = l.to_s + r.after_s;
        let mut line = stop(done, "refuel", &l.to);
        line["fuel_kg"] = r.fuel_kg.into();
        if !r.words.is_empty() {
            line["text"] = r.words.clone().into();
        }
        let e = put(
            &mut u.record,
            &root,
            &cs,
            Put::Event(line),
            &w.writer,
            None,
            w.at_s,
        )?;
        let cause = sse_core::hash::ContentHash::parse(&e).expect("an event id");
        entries.push(e);
        let place = names.name_of(&l.to);
        for s in &r.sets {
            let a = crate::in_universe(&root, &s.address)?;
            let at = UniverseTime::seconds(done);
            let v = match (s.value, s.add) {
                (Some(v), _) => v,
                (None, add) => {
                    crate::inventory::kept_kg(&u.record.state_at(at), &a, &s.kind)
                        + add.unwrap_or(0.0)
                }
            };
            // What a world has given is the conserving move's to write (X3j), whoever sent the ship.
            let writer = if s.add.is_some() {
                "transfer"
            } else {
                &w.writer
            };
            let k = sse_record::set_kept(
                &mut u.record,
                w.reg,
                &sse_record::KeptSet {
                    address: a,
                    kind: s.kind.clone(),
                    value: Some(sse_core::cbor::Value::Float(v)),
                    writer: writer.to_string(),
                    reason: Some(format!("refuelled at {place}")),
                    causes: vec![cause],
                },
                at,
                &publisher,
            )
            .map_err(record_err)?;
            kept.push(k.hex());
        }
    }
    // The old plan's arrivals give back what they took, around the new plan's own levels.
    take_back_fuel(
        &mut u.record,
        w.reg,
        &undo,
        &w.writer,
        "replaced by a new plan",
    )?;
    Ok(serde_json::json!({
        "flight_id": id,
        "entries": entries,
        "kept": kept,
        "replaced": old.len(),
        "pieces": solved.iter().map(|p| { let mut p = p.clone(); p.src = Some(id.clone()); serde_json::to_value(p).expect("plain") }).collect::<Vec<_>>(),
        "legs": legs.iter().map(|l| serde_json::json!({
            "from": l.from, "to": l.to, "from_s": l.from_s, "leave_s": l.leave_s, "to_s": l.to_s,
            "course": l.course, "tanks": l.tanks,
        })).collect::<Vec<_>>(),
        "marks": marks,
        "depart_s": start,
        "arrive_s": arrive,
        "notes": notes,
    }))
}

/// What cancelling a flight at `t_s` leaves the craft doing (design section
/// 10, "What Cancel means, by stage"), worked out from the path it would be
/// left on, never from a list of stage names: the piece to write from that
/// second (None when nothing needs writing beyond dropping the plan ahead),
/// what that does in words, and the risk (safe, some, high, deadly).
pub(crate) fn cancel_outcome(
    log: &FlightLog,
    t_s: i64,
    eph: &dyn Ephemeris,
) -> (Option<Piece>, String, &'static str) {
    let Some((i, p)) = log.piece_at(t_s) else {
        return (
            None,
            "nothing to cancel: its log does not cover this time".into(),
            "safe",
        );
    };
    // At the second a piece begins nothing of it has been flown (the screens'
    // "now" can sit on a departure second exactly, as when the GM flies at
    // the campaign's now): a cancel then is a cancel of the log as it stood
    // before that piece, or, with nothing before it, a cancel before leaving.
    if p.from_s == t_s {
        if i > 0 {
            let mut before = log.clone();
            before.pieces.truncate(i);
            before.pieces[i - 1].to_s = None;
            return cancel_outcome(&before, t_s, eph);
        }
        let from = log.events.iter().find_map(|e| match &e.what {
            sse_nav::flightlog::What::Stop(s)
                if s.kind == "depart" && e.at_s == t_s && e.src == p.src =>
            {
                s.place_id.as_deref()
            }
            _ => None,
        });
        let does = match from {
            Some(f) => format!("does not leave: stays at {}", eph.name_of(f)),
            None => "does not leave: stays where it was before the flight".into(),
        };
        return (None, does, "safe");
    }
    let keep = |why: &str| Piece {
        from_s: t_s,
        to_s: None,
        state: p.state.clone(),
        mark: p.mark,
        src: None,
        why: Some(why.into()),
        writer: None,
    };
    match &p.state {
        State::Landed { body, .. } => (
            Some(keep("flight cancelled before leaving: stays on the ground")),
            format!(
                "does not take off: stays on the ground on {}",
                eph.name_of(body)
            ),
            "safe",
        ),
        State::Aloft { body, .. } => (
            Some(keep("flight cancelled before leaving: stays afloat")),
            format!("does not leave: stays afloat at {}", eph.name_of(body)),
            "safe",
        ),
        State::Hop { body, .. } => (
            None,
            format!(
                "is already up: it comes down on {} where it was going, and stays there",
                eph.name_of(body)
            ),
            "safe",
        ),
        State::Docked { to } | State::Mounted { to, .. } => (
            Some(keep("flight cancelled before leaving: stays docked")),
            format!("does not undock: stays with {to}"),
            "safe",
        ),
        State::Orbit { around, .. } if stage_of_orbit(p) == Some(false) => (
            Some(keep("flight cancelled: stays in this orbit")),
            format!("stays in its parking orbit round {}", eph.name_of(around)),
            "safe",
        ),
        State::Gone { .. } => (None, "nothing to cancel: it is gone".into(), "safe"),
        State::Adrift { .. } => (
            None,
            "goes on drifting between the stars until a new course is flown".into(),
            "high",
        ),
        // Faster than light: the universe's rule, kept on the leg, says what calling it off does.
        State::BetweenStars { leg } if called_off(leg, p, t_s).is_some() => {
            let name = |k: &str| leg[k].as_str().map(str::to_string);
            let end = |k: &str| serde_json::from_value::<V3>(leg[k].clone()).ok();
            let place = match called_off(leg, p, t_s).expect("checked") {
                CalledOff::RunsOn => {
                    return (
                        None,
                        "cannot be stopped now: it comes out where it was going, and only the plan after that is dropped".into(),
                        "safe",
                    );
                }
                CalledOff::NotYetIn => end("from_pc").map(|at| {
                    (
                        at,
                        [0.0; 3],
                        "had not gone faster than light yet: stays by the star it was leaving",
                        "safe",
                    )
                }),
                CalledOff::DropsOut => {
                    let at = log.at(t_s, eph);
                    at.at_pc.map(|pc| {
                        (
                            pc,
                            at.v_km_s.unwrap_or_default(),
                            "drops out of faster than light where it is, between the stars, as fast as it went in",
                            "high",
                        )
                    })
                }
            };
            let Some((at_pc, v_km_s, does, risk)) = place else {
                return (
                    None,
                    "the plan ahead is dropped; where it comes out is not worked out (its leg gives no places)".into(),
                    "high",
                );
            };
            let drift = Piece {
                from_s: t_s,
                to_s: None,
                state: State::Adrift {
                    at_pc,
                    v_km_s,
                    epoch_s: t_s,
                    from: name("from"),
                    to: name("to"),
                    off: None,
                },
                mark: p.mark,
                src: None,
                why: Some("flight cancelled faster than light".into()),
                writer: None,
            };
            (Some(drift), does.into(), risk)
        }
        // Between the stars under its own engines: they stop, and it keeps the place and the speed it had.
        State::BetweenStars { leg } if log.at(t_s, eph).at_pc.is_some() => {
            let at = log.at(t_s, eph);
            let v = at.v_km_s.unwrap_or_default();
            let c_km_s = sse_physics::in_force().constants().c / 1000.0;
            let percent = 100.0 * sse_nav::kepler::norm(v) / c_km_s;
            let name = |k: &str| leg[k].as_str().map(str::to_string);
            let drift = Piece {
                from_s: t_s,
                to_s: None,
                state: State::Adrift {
                    at_pc: at.at_pc.expect("checked"),
                    v_km_s: v,
                    epoch_s: t_s,
                    from: name("from"),
                    to: name("to"),
                    off: None,
                },
                mark: p.mark,
                src: None,
                why: Some("flight cancelled: drifting at the speed it had".into()),
                writer: None,
            };
            (
                Some(drift),
                format!(
                    "engines stop: drifts on between the stars at {percent:.1}% of light speed"
                ),
                "high",
            )
        }
        _ => {
            // On its way: the engine stops and the craft keeps the path it is on, round the world whose pull it is
            // in (a hyperbola's world) or round the star.
            let at = log.at(t_s, eph);
            let (Some(r), Some(v)) = (at.r_m, at.v_m_s) else {
                return (
                    None,
                    "the plan ahead is dropped; where it then goes is not worked out (its piece gives no path)"
                        .into(),
                    "high",
                );
            };
            let around = match &p.state {
                State::Course {
                    course: Course::Coast { around, .. },
                } if around != "star" => Some(around.clone()),
                State::Course {
                    course: Course::Spiral { around, .. },
                } => around.clone(),
                // Under steady burns to or from a moon it may still be in its planet's hold.
                State::Course {
                    course: Course::TwoBurns { .. },
                } => log
                    .pieces
                    .iter()
                    .position(|q| q == p)
                    .map(|i| sse_nav::push::beside(log, i, r, t_s, eph))
                    .filter(|w| w != "star" && moons_planet(log, w, eph)),
                _ => None,
            };
            let (centre, name) = match &around {
                Some(w) => (eph.place(w, Instant::seconds(t_s)), w.clone()),
                None => (
                    Some(([0.0; 3], [0.0; 3], eph.star_mu())),
                    "star".to_string(),
                ),
            };
            let Some((rb, vb, mu)) = centre else {
                return (None, "the plan ahead is dropped".into(), "high");
            };
            let (rr, vv) = (sub(r, rb), sub(v, vb));
            let Some(el) = elements_from_state(rr, vv, mu, t_s) else {
                return (None, "the plan ahead is dropped".into(), "high");
            };
            let drift = Piece {
                from_s: t_s,
                to_s: None,
                state: State::Orbit {
                    around: name.clone(),
                    elements: el,
                },
                mark: p.mark,
                src: None,
                why: Some("flight cancelled: drifting on the path it was on".into()),
                writer: None,
            };
            let peri = el.a_m * (1.0 - el.e);
            let ground = around.as_deref().and_then(|w| eph.radius_of(w));
            let (does, risk) = match (around.as_deref(), ground) {
                (Some(w), Some(rad)) if peri < rad => {
                    let falling = crate::flights::dot3(rr, vv) < 0.0;
                    if falling {
                        (format!("no capture: the path it is left on meets the ground of {}", eph.name_of(w)), "deadly")
                    } else {
                        (format!("drifts out of {}'s pull and on round the star", eph.name_of(w)), "high")
                    }
                }
                (Some(w), _) if el.e < 1.0 => (
                    format!("drifts in an orbit round {} it was not meant to keep", eph.name_of(w)),
                    "some",
                ),
                (Some(w), _) => {
                    let falling = crate::flights::dot3(rr, vv) < 0.0;
                    if falling {
                        (format!("no capture: flies past {} and on round the star", eph.name_of(w)), "high")
                    } else {
                        (format!("drifts out of {}'s pull and on round the star", eph.name_of(w)), "high")
                    }
                }
                _ => (
                    "no more burns: drifts on round the star, far from any place a course can stop at until one is charted"
                        .into(),
                    "high",
                ),
            };
            (Some(drift), does, risk)
        }
    }
}

pub(crate) fn dot3(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub(crate) struct Change<'a> {
    pub construct: &'a str,
    pub change: &'a str,
    pub when_s: i64,
    pub to: Option<serde_json::Value>,
    pub dry_run: bool,
    /// The ship as held when the flight began, for what a cancel leaves in its tanks.
    pub ship: Option<sse_nav::Ship>,
    pub reg: &'a sse_record::Registry,
    pub writer: String,
    pub at_s: i64,
}

/// What is left in each tank of a flight called off at `when_s` (VS2): what it held, less the share of the leg's fuel
/// its burns have used. Read before the plan is withdrawn, since the leg's own arrival says what all of it would have
/// used. A tank the record never set is read as full, from `ship`; with no ship given it is left alone.
fn burned_so_far(
    record: &Chronicle,
    c: &Address,
    ids: &[String],
    log: &FlightLog,
    eph: &dyn Ephemeris,
    ship: Option<&sse_nav::Ship>,
    when_s: i64,
) -> Vec<(String, f64)> {
    let mut undo = kept_caused_by(record, ids);
    undo.retain(|u| u.3 == *c);
    // The leg under way: the first arrival the plan ahead would have made.
    let Some(arrives) = undo.iter().map(|u| u.0).filter(|t| *t > when_s).min() else {
        return vec![];
    };
    let number = |v: Option<&sse_core::cbor::Value>| match v {
        Some(sse_core::cbor::Value::Float(x)) => Some(*x),
        Some(sse_core::cbor::Value::Int(x)) => Some(*x as f64),
        _ => None,
    };
    let now = record.state_at(UniverseTime::seconds(when_s));
    let then = record.state_at(UniverseTime::seconds(arrives));
    let mut out = vec![];
    for kind in undo.iter().filter(|u| u.0 == arrives).flat_map(|u| &u.1) {
        let full = ship.and_then(|s| match kind.as_str() {
            "fuel.propellant" => Some(s.propellant() * 1000.0),
            "fuel.jump" => s
                .ftl
                .as_ref()
                .map(|j| j.fuel_t.unwrap_or(j.tank_t) * 1000.0),
            _ => None,
        });
        let share = match (kind.as_str(), log.piece_at(when_s).map(|x| x.1)) {
            ("fuel.propellant", _) => crate::flight_figures::propellant_share(
                log,
                eph,
                when_s,
                ship.map(|s| s.exhaust_km_s * 1000.0),
            ),
            ("fuel.jump", Some(p)) => match &p.state {
                State::BetweenStars { leg } => {
                    Some(sse_nav::flightplan::ftl_fuel_share(leg, p, when_s))
                }
                _ => None,
            },
            _ => None,
        };
        let (Some(had), Some(left), Some(share)) = (
            number(now.get(c, kind)).or(full),
            number(then.get(c, kind)),
            share,
        ) else {
            continue;
        };
        if share > 0.0 && left < had {
            out.push((kind.clone(), had - (had - left) * share));
        }
    }
    out
}

/// `change_flight` (TV10, design section 10, "The changes a flight offers"):
/// `cancel` drops the plan ahead at `when_s` and keeps the path the craft is
/// on (the flown track stays); `put_back` undoes the flight under way (or the
/// last one): its entries are withdrawn and a line says the GM did it;
/// `move` puts the craft at once in the state `to` gives (a piece state:
/// an orbit, landed, docked), with a "moved by the GM" line, so no track is
/// drawn for a move that was not flown. Delay and change of course are a
/// cancel and a new `commit_flight` from the new date.
pub(crate) fn change(
    u: &mut crate::Universe,
    nav: &sse_nav::NavSystem,
    key: Option<&str>,
    w: Change,
) -> Result<serde_json::Value, Response> {
    let eph = Lenient { inner: nav };
    let c = crate::in_universe(&u.root, w.construct)?;
    let cs = c.to_string();
    let root = u.root.clone();
    if flights::entries(u.record.events(), &c, UniverseTime::seconds(i64::MAX)).is_empty() {
        return Err(bad(format!(
            "{} has no flight log on the record",
            w.construct
        )));
    }
    let log = record_solved(u, &c, key, &eph);
    let line = |kind: &str, text: String| serde_json::json!({ "at_s": w.when_s, "kind": "stop", "type": kind, "text": text, "mark": "authored" });
    match w.change {
        "cancel" => {
            let (piece, does, risk) = cancel_outcome(&log, w.when_s, &eph);
            // A leg that cannot be stopped is flown to its end: only the plan after it goes.
            let runs_on = runs_on_to(&log, w.when_s);
            let old = match runs_on {
                Some(end) => {
                    let hop = |(_, p): (usize, &Piece)| matches!(p.state, State::Hop { .. });
                    after_arrival(&u.record, &c, end, log.piece_at(w.when_s).is_some_and(hop))
                }
                None => plan_ahead(&u.record, &c, w.when_s),
            };
            if w.dry_run {
                return Ok(serde_json::json!({ "change": "cancel", "dry_run": true, "withdrawn": old.len(), "written": [], "does": does, "risk": risk }));
            }
            // What its burns have used stays used: kept before the plan goes, so the later levels are put right from it.
            let tanks = burned_so_far(&u.record, &c, &old, &log, &eph, w.ship.as_ref(), w.when_s);
            let publisher = Publisher::new(&w.writer, "change_flight", "1");
            for (kind, left) in &tanks {
                sse_record::set_kept(
                    &mut u.record,
                    w.reg,
                    &sse_record::KeptSet {
                        address: c.clone(),
                        kind: kind.clone(),
                        value: Some(sse_core::cbor::Value::Float(*left)),
                        writer: w.writer.clone(),
                        reason: Some("burned before the flight was cancelled".into()),
                        causes: vec![],
                    },
                    UniverseTime::seconds(w.when_s),
                    &publisher,
                )
                .map_err(record_err)?;
            }
            withdraw_plan(&mut u.record, w.reg, &root, &c, &old, &w.writer, "flight cancelled", w.at_s)?;
            let mut written = vec![];
            if let Some(p) = piece {
                written.push(put(
                    &mut u.record,
                    &root,
                    &cs,
                    Put::Piece(serde_json::to_value(&p).expect("plain")),
                    &w.writer,
                    Some("flight cancelled".into()),
                    w.at_s,
                )?);
            }
            written.push(put(&mut u.record, &root, &cs, Put::Event(line("cancelled", does.clone())), &w.writer, None, w.at_s)?);
            let mut out = serde_json::json!({ "change": "cancel", "withdrawn": old.len(), "written": written, "does": does, "risk": risk });
            if !tanks.is_empty() {
                out["tanks"] = tanks.into_iter().collect::<BTreeMap<_, _>>().into_iter().map(|(k, v)| (k, serde_json::Value::from(v))).collect::<serde_json::Map<_, _>>().into();
            }
            if let Some(end) = runs_on {
                out["runs_on_to_s"] = end.into();
            }
            Ok(out)
        }
        "put_back" => {
            // The flight under way at that second, or the last one begun before it.
            let flight = log
                .pieces
                .iter()
                .rev()
                .filter(|p| p.from_s <= w.when_s)
                .find_map(flight_of)
                .map(str::to_string)
                .ok_or_else(|| bad("no committed flight to put back at that date"))?;
            let (_, es) = assemble(&u.record, &c, UniverseTime::seconds(i64::MAX));
            let mut start = i64::MAX;
            let ids: Vec<String> = es
                .iter()
                .filter(|e| {
                    let p = sse_core::json::from_text::<Piece>(&e.body).ok().filter(|_| e.entry == Entry::Piece);
                    let v = sse_core::json::from_text::<LogEvent>(&e.body).ok().filter(|_| e.entry == Entry::Event);
                    let mine = p.as_ref().and_then(flight_of) == Some(flight.as_str())
                        || v.as_ref().and_then(|v| v.src.as_deref()) == Some(flight.as_str());
                    if mine {
                        if let Some(p) = &p {
                            start = start.min(p.from_s);
                        }
                    }
                    mine
                })
                .map(|e| e.event.clone())
                .collect();
            if w.dry_run {
                return Ok(serde_json::json!({ "change": "put_back", "dry_run": true, "flight_id": flight, "withdrawn": ids.len(), "written": [] }));
            }
            // The fuel as it was before the flight began, at every arrival it would have changed.
            withdraw_plan(&mut u.record, w.reg, &root, &c, &ids, &w.writer, "put back by the GM", w.at_s)?;
            // As if it had not left: the state it was in when the flight began, kept from then.
            let (after, _) = assemble(&u.record, &c, UniverseTime::seconds(i64::MAX));
            let mut written = vec![];
            if let Some((_, p)) = after.piece_at(start.min(w.when_s)).or_else(|| after.piece_at(start - 1)) {
                if p.to_s.is_some() {
                    let mut q = p.clone();
                    q.from_s = p.to_s.unwrap_or(start);
                    q.to_s = None;
                    q.src = None;
                    q.why = Some("put back by the GM: as if it had not left".into());
                    written.push(put(&mut u.record, &root, &cs, Put::Piece(serde_json::to_value(&q).expect("plain")), &w.writer, Some("put back by the GM".into()), w.at_s)?);
                }
            }
            written.push(put(&mut u.record, &root, &cs, Put::Event(line("put_back", format!("the GM put the ship back as if {flight} had not flown"))), &w.writer, None, w.at_s)?);
            Ok(serde_json::json!({ "change": "put_back", "flight_id": flight, "withdrawn": ids.len(), "written": written }))
        }
        "move" => {
            let to = w.to.ok_or_else(|| bad("move needs `to`: the state to put the ship in (an orbit, landed, aloft or docked)"))?;
            let state: State = serde_json::from_value(to).map_err(|e| bad(format!("to: {e}")))?;
            if !matches!(state, State::Orbit { .. } | State::Landed { .. } | State::Aloft { .. } | State::Docked { .. }) {
                return Err(bad("a move puts a ship in an orbit, on the ground, afloat or docked"));
            }
            let old = plan_ahead(&u.record, &c, w.when_s);
            if w.dry_run {
                return Ok(serde_json::json!({ "change": "move", "dry_run": true, "withdrawn": old.len(), "written": [] }));
            }
            withdraw_plan(&mut u.record, w.reg, &root, &c, &old, &w.writer, "moved by the GM", w.at_s)?;
            let p = Piece {
                from_s: w.when_s,
                to_s: None,
                state,
                mark: Mark::Authored,
                src: None,
                why: Some("moved by the GM (not flown)".into()),
                writer: Some(w.writer.clone()),
            };
            let a = put(&mut u.record, &root, &cs, Put::Event(line("moved", "moved by the GM (not flown)".into())), &w.writer, None, w.at_s)?;
            let b = put(&mut u.record, &root, &cs, Put::Piece(serde_json::to_value(&p).expect("plain")), &w.writer, Some("moved by the GM".into()), w.at_s)?;
            Ok(serde_json::json!({ "change": "move", "withdrawn": old.len(), "written": [a, b] }))
        }
        other => Err(bad(format!("{other}: a flight is changed by cancel, put_back or move (delay and a new course are a cancel and a new commit_flight)"))),
    }
}
