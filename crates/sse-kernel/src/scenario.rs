//! The kernel's shipped scenario: data built into the kernel rather than
//! read from the stack in force.
//!
//! Which way the Earth faces and the worlds' rotation elements (the
//! measured-motion series themselves are `sse_time::series::BUILT_IN`, read
//! by the chart and NAV alike). They are not yet in a pack the kernel
//! loads, so an edit to a universe cannot reach them; that move is RW17's
//! "tables as a pack the kernel loads" (handover/packages/RW17.md), with
//! RW8's data service.

/// Which way the Earth faces: ERA, precession, obliquity, Delta T.
pub(crate) fn earth_orientation() -> &'static str {
    sse_builtin::text("packs/base-sol/motion/earth-orientation.json")
}

/// Which way each catalogued world faces: published rotation elements
/// (`sse.spin-elements/1`; a body's `spin.model` is `iau-wgccre:<id>`).
pub(crate) fn spin_elements() -> &'static str {
    sse_builtin::text("packs/base-sol/motion/iau-wgccre.json")
}
