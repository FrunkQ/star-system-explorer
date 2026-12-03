//! The kernel's shipped scenario: data built into the kernel rather than
//! read from the stack in force.
//!
//! The measured-motion tables (RW17): the published series as cited pack
//! tables (`packs/base-sol/motion/`, built by `scripts/build-sol-motion.py`)
//! and which way the Earth faces. They are not yet in a pack the kernel
//! loads, so an edit to a universe cannot reach them; that move is RW17's
//! "tables as a pack the kernel loads" (handover/packages/RW17.md), with
//! RW8's data service.

/// The motion series, one `sse.series/1` table each (paths for `sse_builtin::text`).
pub(crate) const MOTION_TABLES: [&str; 9] = [
    "packs/base-sol/motion/vsop87a.mer.json",
    "packs/base-sol/motion/vsop87a.ven.json",
    "packs/base-sol/motion/vsop87a.emb.json",
    "packs/base-sol/motion/vsop87a.mar.json",
    "packs/base-sol/motion/vsop87a.jup.json",
    "packs/base-sol/motion/vsop87a.sat.json",
    "packs/base-sol/motion/vsop87a.ura.json",
    "packs/base-sol/motion/vsop87a.nep.json",
    "packs/base-sol/motion/elpmpp02.moon.json",
];

/// Which way the Earth faces: ERA, precession, obliquity, Delta T.
pub(crate) fn earth_orientation() -> &'static str {
    sse_builtin::text("packs/base-sol/motion/earth-orientation.json")
}

/// Which way each catalogued world faces: published rotation elements
/// (`sse.spin-elements/1`; a body's `spin.model` is `iau-wgccre:<id>`).
pub(crate) fn spin_elements() -> &'static str {
    sse_builtin::text("packs/base-sol/motion/iau-wgccre.json")
}
