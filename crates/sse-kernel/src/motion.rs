//! Measured motion in the kernel (RW17; real-catalogues design 6A.2).
//!
//! A body may name a motion model (`orbit.motion`, the model's id) beside
//! its orbit. Inside the model's span the body is where the model says;
//! outside it the body hands over to a plain orbit fitted to the model at
//! the span's edge, and every time it is placed says which ("measured" or
//! "plausible"). A model reads universe time through its system's anchor:
//! J2000.0 TT as a universe second, stated on the root star as an offset
//! from the universe's present (`time.j2000_from_present`; for the real
//! Sol it is 0, since the present is defined as J2000.0, time design 12A.1).
//! Generated systems never name a model.
//!
//! The models are the published series as cited pack tables
//! (`packs/base-sol/motion/`, built by `scripts/build-sol-motion.py`), built
//! in (`sse_time::series::BUILT_IN`), read once and kept.

use sse_chronicle::{Chronicle, EventBody};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::Address;
use sse_time::earth::EarthOrientation;
use sse_time::series::Series;
use sse_time::spin::SpinTable;
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// The fact that names a body's motion model.
pub const MOTION_FIELD: &str = "orbit.motion";
/// What an orbit set by hand leaves on a body with a motion model, written
/// by [`hand_over`] and read by [`by_hand_since`]: `since_s`, the date the
/// hand took over, and `was`, the orbit facts the model came with.
pub const BY_HAND_FIELD: &str = "orbit.by_hand";
/// The facts that say which orbit a body is on.
const ORBIT_FIELDS: [&str; 9] = [
    "orbit.host",
    "orbit.semi_major_axis",
    "orbit.eccentricity",
    "orbit.inclination",
    "orbit.ascending_node",
    "orbit.argument_of_periapsis",
    "orbit.mean_anomaly_at_epoch",
    "orbit.epoch",
    "orbit.epoch_from_present",
];

type Row = BTreeMap<String, Value>;

/// A body's orbit facts, numbers as numbers and an empty value as none.
fn orbit_of(row: &Row) -> Row {
    ORBIT_FIELDS
        .iter()
        .filter_map(|f| match row.get(*f)? {
            Value::Null => None,
            v => {
                let v = sse_core::body::num(v).map_or_else(|| v.clone(), Value::Float);
                Some((f.to_string(), v))
            }
        })
        .collect()
}

/// When an orbit set by hand took over from a body's motion model, universe
/// seconds. None while its orbit is the one the model came with, so putting
/// the old values back (Undo) gives the model back at every date.
pub(crate) fn by_hand_since(row: &Row) -> Option<i64> {
    let Value::Map(m) = row.get(BY_HAND_FIELD)? else {
        return None;
    };
    let (Value::Int(since), Value::Map(was)) = (m.get("since_s")?, m.get("was")?) else {
        return None;
    };
    (orbit_of(row) != *was)
        .then(|| i64::try_from(*since).ok())
        .flatten()
}

/// Put into an authored change what it does to motion models: a body whose
/// orbit is now set by hand leaves its model at `at_s` (a second change by
/// hand keeps the earlier date).
pub(crate) fn hand_over(ch: &Chronicle, body: &mut EventBody, at_s: i64) {
    let touched: Vec<Address> = body
        .payload
        .set
        .iter()
        .filter(|(_, r)| ORBIT_FIELDS.iter().any(|f| r.contains_key(*f)))
        .filter(|(_, r)| !r.contains_key(MOTION_FIELD))
        .map(|(a, _)| a.clone())
        .collect();
    for a in touched {
        let Some((mut row, came_with)) = with_model(ch, &a) else {
            continue;
        };
        let left = by_hand_since(&row);
        let set = body.payload.set.get_mut(&a).expect("it is touched");
        row.extend(set.iter().map(|(f, v)| (f.clone(), v.clone())));
        if orbit_of(&row) != came_with {
            let since = left.map_or(at_s, |s| s.min(at_s));
            set.insert(
                BY_HAND_FIELD.into(),
                Value::Map(BTreeMap::from([
                    ("since_s".to_string(), Value::Int(since.into())),
                    ("was".to_string(), Value::Map(came_with)),
                ])),
            );
        }
    }
}

/// A body's facts at the last date, and the orbit facts it had when its
/// motion model was laid. None for a body that follows no model.
fn with_model(ch: &Chronicle, a: &Address) -> Option<(Row, Row)> {
    let mut events: Vec<_> = ch
        .events()
        .iter()
        .filter(|e| {
            let p = &e.body.payload;
            p.set.contains_key(a) || p.unset.contains_key(a)
        })
        .collect();
    events.order_by_key(|e| e.order_key());
    let mut row = Row::new();
    let mut came_with = None;
    for e in events {
        for f in e.body.payload.unset.get(a).into_iter().flatten() {
            row.remove(f);
        }
        let Some(set) = e.body.payload.set.get(a) else {
            continue;
        };
        row.extend(set.iter().map(|(f, v)| (f.clone(), v.clone())));
        if set.contains_key(MOTION_FIELD) {
            came_with = Some(orbit_of(&row));
        }
    }
    matches!(row.get(MOTION_FIELD), Some(Value::Text(_)))
        .then_some(row)
        .zip(came_with)
}

/// The fact on a system's root star that anchors its motion models in
/// universe time: J2000.0 TT, whole seconds after the universe's present
/// (`present_s`). A pack never types the present itself (time design 4).
pub const ANCHOR_FIELD: &str = "time.j2000_from_present";

/// A system's J2000.0 TT as a universe second, from its anchor fact: the
/// universe's present plus the stated offset. Whole seconds only.
pub fn anchor_from(v: &Value) -> Option<i64> {
    let off = match v {
        Value::Int(i) => i64::try_from(*i).ok()?,
        Value::Float(x) if x.fract() == 0.0 && x.abs() < 9.0e15 => *x as i64,
        _ => return None,
    };
    crate::clock::present_s().checked_add(off)
}

/// The fact that names a body's spin model: which way it faces at a date
/// (RW17 part 3). The kernel holds `earth-orientation` and every entry of
/// the rotation elements table, as `iau-wgccre:<body>`.
pub const SPIN_FIELD: &str = "spin.model";

/// A body's own axes at `at_s` for the spin model `id`, in its system's
/// frame (the J2000 ecliptic the motion tables use): x toward longitude 0 on
/// its equator, z its north pole. None for a model the kernel does not hold.
pub fn axes(id: &str, at_s: i64, anchor_s: i64) -> Option<[[f64; 3]; 2]> {
    let jd = jd(at_s, anchor_s);
    if id == earth().id() {
        let e = earth();
        return Some([
            e.from_earth_fixed([1.0, 0.0, 0.0], jd),
            e.from_earth_fixed([0.0, 0.0, 1.0], jd),
        ]);
    }
    let t = spin_elements();
    let body = id.strip_prefix(t.id())?.strip_prefix(':')?;
    t.body(body).map(|e| t.axes(e, jd))
}

/// Whether the spin model `id` turns the body backwards about the pole it
/// names north (the IAU's planets' north is the pole on the ecliptic's north
/// side, so Venus's and Uranus's prime meridians run backwards). The spin
/// axis itself, right-handed, is then that pole's opposite.
pub fn spins_backwards(id: &str) -> bool {
    let t = spin_elements();
    id.strip_prefix(t.id())
        .and_then(|r| r.strip_prefix(':'))
        .and_then(|b| t.body(b))
        .is_some_and(|e| e.w_per_day < 0.0)
}

/// The pole of the orbit the motion model `id` is on at J2000.0, in the
/// frame it gives (worked out once): what its moons' planes lean toward.
// plumbing: the arrow square to a place and its motion, from the table.
pub(crate) fn orbit_pole(id: &str) -> Option<[f64; 3]> {
    static CELL: std::sync::Mutex<BTreeMap<String, [f64; 3]>> =
        std::sync::Mutex::new(BTreeMap::new());
    if let Some(p) = CELL.lock().expect("pole lock").get(id) {
        return Some(*p);
    }
    let s = model(id)?;
    let (r, v) = s.state_m(s.clamp(sse_time::series::J2000_JD), 0.01);
    let h = [
        r[1] * v[2] - r[2] * v[1],
        r[2] * v[0] - r[0] * v[2],
        r[0] * v[1] - r[1] * v[0],
    ];
    let n = m::sqrt(h[0] * h[0] + h[1] * h[1] + h[2] * h[2]);
    let p = h.map(|x| x / n);
    CELL.lock().expect("pole lock").insert(id.to_string(), p);
    Some(p)
}

/// Whether the kernel holds the spin model `id`.
pub fn holds_spin(id: &str) -> bool {
    let t = spin_elements();
    id == earth().id()
        || id
            .strip_prefix(t.id())
            .and_then(|r| r.strip_prefix(':'))
            .is_some_and(|b| t.body(b).is_some())
}

/// The published rotation elements of the catalogued worlds.
pub fn spin_elements() -> &'static SpinTable {
    static CELL: OnceLock<SpinTable> = OnceLock::new();
    CELL.get_or_init(|| {
        SpinTable::from_json(crate::scenario::spin_elements())
            .expect("built-in spin elements table")
    })
}

/// Every motion model the kernel holds, by id (the built-in series NAV
/// reads too).
pub fn models() -> &'static BTreeMap<String, Series> {
    sse_time::series::models()
}

/// The model of this id.
pub fn model(id: &str) -> Option<&'static Series> {
    sse_time::series::model(id)
}

/// Which way the Earth faces at a date.
pub fn earth() -> &'static EarthOrientation {
    static CELL: OnceLock<EarthOrientation> = OnceLock::new();
    CELL.get_or_init(|| {
        EarthOrientation::from_json(crate::scenario::earth_orientation())
            .expect("built-in earth orientation table")
    })
}

/// Universe seconds to the Julian date the series read (TT, which they
/// treat as TDB: the two differ by under 2 ms). The gap from the anchor is
/// taken in whole seconds first, so no absolute time is held in a double.
pub fn jd(at_s: i64, anchor_s: i64) -> f64 {
    sse_time::series::jd_since_j2000((at_s - anchor_s) as f64)
}

/// Julian date back to universe seconds (to the nearest second).
pub fn at_s(jd: f64, anchor_s: i64) -> i64 {
    anchor_s + m::round(sse_time::series::seconds_since_j2000(jd)) as i64
}
