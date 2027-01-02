//! The kernel's op handlers, by family: one method per op, named as the op
//! and taking its `args::<Variant>` struct (see `protocol::Request` and the
//! op table). `Request::route` hands each request to its handler.

mod breaking;
mod chronicle;
mod constructs;
mod door;
mod doors;
mod flight;
mod fly;
mod ground;
mod known;
mod light;
mod maps;
mod names;
mod push;
mod record;
mod small;
mod stars;
mod systems;
mod things;
pub(crate) use door::FactWords;
pub(crate) use fly::system_in;
