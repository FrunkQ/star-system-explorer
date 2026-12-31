//! SSE4 substrate. Knows nothing about stars or life (H4).
#![forbid(unsafe_code)]

pub mod access;
pub mod address;
pub mod body;
pub mod cbor;
pub mod constants;
pub mod draw;
pub mod epoch;
pub mod harness;
pub mod hash;
pub mod json;
pub mod kinds;
pub mod math;
pub mod order;
pub mod predicate;
pub mod quantity;
pub mod sheet;
pub mod slug;
pub mod sphere;
pub mod time;

pub use address::Address;
pub use draw::{Draws, Seed, Stream};
pub use epoch::GENERATOR_EPOCH;
pub use hash::ContentHash;
pub use quantity::{Dimension, Quantity, QuantityKind, Units};
pub use time::Instant;
