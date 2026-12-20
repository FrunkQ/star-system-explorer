//! One way to read a typed value from JSON text (spring clean, 19 Dec 2026).
//!
//! `serde_json::from_str::<T>` compiles a second reader for `T` beside the one `serde_json::from_value::<T>` already
//! compiles (packs, arguments and most stores read from a parsed value). Every type the kernel reads from text goes
//! through here instead: the text is parsed into a value once, by the one text reader every caller shares, and the
//! type is read from that value. Numbers come out the same (serde_json parses a number to the same f64 either way);
//! a syntax fault still names its line and column, a wrong field names the field.
use serde::de::DeserializeOwned;

/// `T` read from JSON text through a parsed value.
pub fn from_text<T: DeserializeOwned>(s: &str) -> Result<T, serde_json::Error> {
    serde_json::from_value(serde_json::from_str::<serde_json::Value>(s)?)
}

/// `T` read from JSON bytes through a parsed value.
pub fn from_bytes<T: DeserializeOwned>(b: &[u8]) -> Result<T, serde_json::Error> {
    serde_json::from_value(serde_json::from_slice::<serde_json::Value>(b)?)
}
