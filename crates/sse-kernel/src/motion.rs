//! Measured motion in the kernel (RW17; real-catalogues design 6A.2).
//!
//! A body may name a motion model (`orbit.motion`, the model's id) beside
//! its orbit. Inside the model's span the body is where the model says;
//! outside it the body hands over to a plain orbit fitted to the model at
//! the span's edge, and every time it is placed says which ("measured" or
//! "plausible"). A model reads universe time through its system's anchor:
//! J2000.0 TT as a universe second, stated on the root star as an offset
//! from the universe's present (`time.j2000_from_present_s`; for the real
//! Sol it is 0, since the present is defined as J2000.0, time design 12A.1).
//! Generated systems never name a model.
//!
//! The models are the published series as cited pack tables
//! (`packs/base-sol/motion/`, built by `scripts/build-sol-motion.py`), built
//! into the kernel's shipped scenario (`scenario.rs`), read once and kept.

use sse_core::math as m;
use sse_time::earth::EarthOrientation;
use sse_time::series::Series;
use sse_time::spin::SpinTable;
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// The fact that names a body's motion model.
pub const MOTION_FIELD: &str = "orbit.motion";
/// The fact on a system's root star that anchors its motion models in
/// universe time: J2000.0 TT, whole seconds after the universe's present
/// (`present_s`). A pack never types the present itself (time design 4).
pub const ANCHOR_FIELD: &str = "time.j2000_from_present_s";

/// A system's J2000.0 TT as a universe second, from its anchor fact: the
/// universe's present plus the stated offset. Whole seconds only.
pub fn anchor_from(v: &sse_core::cbor::Value) -> Option<i64> {
    let off = match v {
        sse_core::cbor::Value::Int(i) => i64::try_from(*i).ok()?,
        sse_core::cbor::Value::Float(x) if x.fract() == 0.0 && x.abs() < 9.0e15 => *x as i64,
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

/// Every motion model the kernel holds, by id.
pub fn models() -> &'static BTreeMap<String, Series> {
    static CELL: OnceLock<BTreeMap<String, Series>> = OnceLock::new();
    CELL.get_or_init(|| {
        crate::scenario::MOTION_TABLES
            .iter()
            .map(|p| Series::from_json(sse_builtin::text(p)).expect("built-in motion table"))
            .map(|s| (s.id.clone(), s))
            .collect()
    })
}

/// The model of this id.
pub fn model(id: &str) -> Option<&'static Series> {
    models().get(id)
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
    sse_time::series::J2000_JD + (at_s - anchor_s) as f64 / sse_core::sheet::DAY
}

/// Julian date back to universe seconds (to the nearest second).
pub fn at_s(jd: f64, anchor_s: i64) -> i64 {
    anchor_s + m::round((jd - sse_time::series::J2000_JD) * sse_core::sheet::DAY) as i64
}
