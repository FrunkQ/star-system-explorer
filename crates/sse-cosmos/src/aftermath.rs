//! What a far galaxy's last collisions left on it (track GH, package GE7,
//! History editing design section 5B).
//!
//! A galaxy whose whole history has not been worked out still has its own
//! merger tree. A mark strong enough to see across space takes a heavy
//! companion, so only the tree's heavy members are followed here, by the same
//! code and the same keyed draws as the full history (`feed::evolve_fed`).
//! The marks they leave are therefore the full history's own, at a fraction
//! of the work, and the label read off them is the one the galaxy keeps when
//! it is worked out in full.

use crate::cosmology::Cosmology;
use crate::feed::{Mark, ResponseParams};
use crate::galaxy::GalaxyParams;
use crate::haloes::{Halo, Haloes};
use crate::infall::OrbitParams;
use crate::patch::gyr_of;
use serde::Serialize;
use sse_core::time::Instant as UniverseTime;

/// A member lighter than this share of the host at infall leaves no mark that
/// shows from afar (checked over a few hundred galaxies in the tests).
pub const HEAVY_PSI: f64 = 0.03;

/// A mark weaker than this does not name a galaxy.
pub const SEEN_STRENGTH: f64 = 0.3;

/// What a galaxy looks like from afar after its collisions, the rarest and
/// plainest first: the first of these whose mark is strong enough names it.
const LABELS: [(&str, &str); 3] = [
    ("ring", "ring"),
    ("burst_knots", "starburst"),
    ("lopsided", "merger remnant"),
];

/// A galaxy's label at a time, and the live marks a far picture draws.
#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Aftermath {
    /// `ring`, `starburst`, `merger remnant` or `quiet`.
    pub label: String,
    /// The strongest live mark of each kind in `LABELS`, as it began and
    /// dated; the first is the one that names the galaxy.
    pub marks: Vec<Mark>,
}

/// The label of a galaxy with these marks at a date.
pub fn read(marks: &[Mark], at: UniverseTime) -> Aftermath {
    let left = |m: &Mark| m.strength_at(gyr_of(at));
    let mut out = Aftermath {
        label: "quiet".into(),
        ..Aftermath::default()
    };
    for (kind, label) in LABELS {
        let best = marks
            .iter()
            .filter(|m| m.kind == kind)
            .max_by(|a, b| left(a).total_cmp(&left(b)));
        let Some(m) = best.filter(|m| left(m) >= SEEN_STRENGTH) else {
            continue;
        };
        if out.marks.is_empty() {
            out.label = label.into();
        }
        out.marks.push(m.clone());
    }
    out
}

/// A far galaxy's marks up to `now` from the heavy members of its own tree.
pub fn heavy_marks(
    c: &Cosmology,
    hs: &Haloes,
    gp: &GalaxyParams,
    op: &OrbitParams,
    rp: &ResponseParams,
    host: &Halo,
    now: UniverseTime,
) -> Result<Vec<Mark>, String> {
    let unfed = crate::galaxy::evolve(c, gp, host);
    let mut tree = crate::assembly::tree(
        c,
        hs.seed,
        host,
        unfed.now.z,
        &hs.params.assembly,
        crate::assembly::Level::Chart,
    )?;
    tree.progenitors.retain(|p| p.psi >= HEAVY_PSI);
    if tree.progenitors.is_empty() {
        return Ok(vec![]);
    }
    let (_, members) = crate::feed::members(c, hs, gp, op, host, &unfed, &tree, gyr_of(now))?;
    let arrivals = crate::feed::arrivals(&members);
    let fed = crate::galaxy::evolve_feeding(c, gp, host, &[], Some((rp, &arrivals)));
    Ok(fed.assembled.map_or(vec![], |a| a.marks))
}
