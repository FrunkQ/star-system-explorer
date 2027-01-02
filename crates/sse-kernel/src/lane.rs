//! OT2: the binary lane. Bulky numbers the kernel already holds as bytes
//! (packed tile channels, ground character channels) cross the worker
//! boundary as raw bytes beside the JSON answer, instead of as base64 text
//! inside it.
//!
//! A field that can travel this way is written with [`bytes`]. Off the lane
//! (every plain call, every golden, the command line) it is base64 of the
//! little-endian values, exactly as before. On the lane (a call made through
//! [`crate::Kernel::handle_lane`]) the bytes are set aside as segment `i` and
//! the field reads `{"$lane": i, "type": "<dtype>"}`; the caller gets the
//! segments in order and puts each back as a typed array of that dtype. The
//! JSON answer is otherwise the same, key for key.
//!
//! dtypes: `u8`, `u16`, `i32`, `u32`, `f32` (always little-endian).

use std::cell::RefCell;

/// One segment set aside on the lane: its values' type and their bytes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Segment {
    pub dtype: &'static str,
    pub bytes: Vec<u8>,
}

thread_local! {
    static LANE: RefCell<Option<Vec<Segment>>> = const { RefCell::new(None) };
}

/// The dtype of a channel `width` bytes per value, signed or not.
pub(crate) fn dtype(width: usize, signed: bool) -> &'static str {
    match (width, signed) {
        (1, false) => "u8",
        (2, false) => "u16",
        (4, true) => "i32",
        (4, false) => "u32",
        _ => panic!("no lane dtype for {width} bytes, signed {signed}"),
    }
}

/// A byte field: base64 text off the lane, a segment reference on it.
pub(crate) fn bytes(dtype: &'static str, bytes: Vec<u8>) -> serde_json::Value {
    LANE.with(|l| match l.borrow_mut().as_mut() {
        Some(segs) => {
            segs.push(Segment { dtype, bytes });
            serde_json::json!({"$lane": segs.len() - 1, "type": dtype})
        }
        None => crate::adopt::base64(&bytes).into(),
    })
}

/// Numbers for a picture as one byte field of `f32`s.
pub(crate) fn floats(x: &[f32]) -> serde_json::Value {
    bytes("f32", x.iter().flat_map(|v| v.to_le_bytes()).collect())
}

/// Whether the call being answered came on the lane.
pub(crate) fn is_open() -> bool {
    LANE.with(|l| l.borrow().is_some())
}

/// Take up the segments another kernel set aside for a piece of this answer: its references hold as they are, so the
/// piece must be the first on the lane. False (and nothing taken) if it is not.
pub(crate) fn take_up(segs: &[(String, Vec<u8>)]) -> bool {
    let dtype = |t: &str| {
        ["u8", "u16", "i32", "u32", "f32"]
            .into_iter()
            .find(|d| *d == t)
    };
    LANE.with(|l| match l.borrow_mut().as_mut() {
        None => segs.is_empty(),
        Some(on) if !on.is_empty() || segs.iter().any(|(t, _)| dtype(t).is_none()) => false,
        Some(on) => {
            on.extend(segs.iter().map(|(t, b)| Segment {
                dtype: dtype(t).expect("looked at above"),
                bytes: b.clone(),
            }));
            true
        }
    })
}

/// Run `f` with the lane open; returns its result and the segments it set
/// aside, in order. Nesting is refused (one call is one answer).
pub(crate) fn open<R>(f: impl FnOnce() -> R) -> (R, Vec<Segment>) {
    LANE.with(|l| {
        let mut l = l.borrow_mut();
        assert!(l.is_none(), "the lane is already open");
        *l = Some(vec![]);
    });
    // Closed again even if `f` unwinds, so a caught panic never leaves the
    // next plain call writing segments.
    struct Close;
    impl Drop for Close {
        fn drop(&mut self) {
            LANE.with(|l| l.borrow_mut().take());
        }
    }
    let close = Close;
    let r = f();
    let segs = LANE.with(|l| l.borrow_mut().take()).unwrap_or_default();
    drop(close);
    (r, segs)
}
