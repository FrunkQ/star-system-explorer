//! GU3: the whole-number place hash shared by the kernel and the GPU bake.
//! It lives in `sse_core::draw::lane32` (the one 32-bit draw lane, beside the
//! keyed 64-bit draw); this module keeps the ground's old path to it.

pub use sse_core::draw::lane32::{fnv1a32, fold, mix, unit};
