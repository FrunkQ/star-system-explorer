//! What a far galaxy's last collisions left on it (track GH, package GE7,
//! History editing design section 5B).
//!
//! A galaxy whose whole history has not been worked out still has its own
//! merger tree. A mark strong enough to see across space takes a heavy
//! companion, so only the tree's heavy members are followed here, by the same
//! code and the same keyed draws as the full history (`feed::evolve_fed`).
//! The marks they leave are therefore the full history's own, at a fraction
//! of the work, and the label read off them is the one the galaxy keeps when
//! it is worked out in full. A companion torn apart shows from afar only if
//! it was heavy too, so its shells and streams come the same way.

use crate::cosmology::Cosmology;
use crate::feed::{Mark, ResponseParams};
use crate::galaxy::{Galaxy, GalaxyParams};
use crate::haloes::{Halo, Haloes};
use crate::infall::OrbitParams;
use crate::patch::gyr_of;
use crate::tails::TailParams;
use serde::Serialize;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::time::Instant as UniverseTime;

/// A member lighter than this share of the host at infall leaves no mark on
/// the host that shows from afar (checked over a few hundred galaxies in the
/// tests).
pub const HEAVY_PSI: f64 = 0.02;

/// A halo lighter than this as it fell in, solar masses, made too few stars
/// (under ten million) for what is left of it to show from afar round any
/// host. The biggest galaxies turn little of their gas into stars, so round
/// them a member far below `HEAVY_PSI` still shows (checked in the tests).
pub const STARRY_MSUN: f64 = 8.0e9;

/// A mark weaker than this does not name a galaxy.
pub const SEEN_STRENGTH: f64 = 0.3;

/// What a galaxy looks like from afar after its collisions, the rarest and
/// plainest first: the first of these whose mark is strong enough names it.
const LABELS: [(&str, &str); 6] = [
    ("ring", "ring"),
    ("tail", "tails"),
    ("burst_knots", "starburst"),
    ("shell", "shells"),
    ("stream", "torn dwarf"),
    ("lopsided", "merger remnant"),
];

/// A torn companion's stars show from afar where they lie at least this thick
/// over the sky, as a share of the host's middle: how deep a far picture
/// reads below its brightest point (2.2 decades, `TYPE_DECADES` in
/// galaxy-types.ts).
pub const SEEN_SHARE: f64 = 0.0063;

/// Strands thinner than this share of the thickest one are left out.
const THIN: f64 = 0.02;

/// About how many blobs one torn companion is told in.
const MOST_BLOBS: usize = 160;

/// What is left of a companion torn apart, as far as it shows from afar.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Torn {
    /// The member it came from.
    pub from: String,
    /// `shell` or `stream`, whichever holds more of its stars.
    pub kind: &'static str,
    /// How thick its stars lie at their thickest, over the host's middle,
    /// both seen from above.
    pub share: f64,
    /// Soft blobs along its strands: a centre (kpc, the host's frame), a
    /// covariance (kpc²; xx yy zz xy xz yz) and its stars over the host's.
    pub blobs: Vec<([f64; 3], [f64; 6], f64)>,
}

/// A galaxy's label at a time, and the live marks a far picture draws.
#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Aftermath {
    /// `ring`, `tails`, `starburst`, `shells`, `torn dwarf`, `merger remnant` or
    /// `quiet`.
    pub label: String,
    /// The strongest live mark of each kind in `LABELS`, as it began and
    /// dated; the first is the one that names the galaxy.
    pub marks: Vec<Mark>,
    /// Torn companions that show, the plainest first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub torn: Vec<Torn>,
    /// Discs a heavy companion has pulled apart (GH6), in the same form: from
    /// the companion, or the host itself (`from` is `host`); each a
    /// `tail`, or a `bridge` where most of it lies towards the other galaxy.
    /// A companion already in `torn` is not told twice.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tails: Vec<Torn>,
}

/// Stars over the sky from above, at each blob's own middle.
// plumbing: a sum of Gaussians with one axis added up.
fn thickest(blobs: &[&crate::remains::Blob]) -> f64 {
    let at = |x: [f64; 3]| -> f64 {
        let each = blobs.iter().map(|b| {
            let [xx, yy, _, xy, ..] = b.cov;
            let det = (xx * yy - xy * xy).max(1.0e-12);
            let (dx, dy) = (x[0] - b.at[0], x[1] - b.at[1]);
            let far = (yy * dx * dx - 2.0 * xy * dx * dy + xx * dy * dy) / det;
            b.stars * m::exp(-0.5 * far) / (2.0 * m::PI * m::sqrt(det))
        });
        each.sum()
    };
    blobs.iter().map(|b| at(b.at)).fold(0.0, f64::max)
}

/// Neighbouring blobs as one with the same middle, spread and stars (these
/// over the host's).
// plumbing: a mixture's own mean and covariance.
fn together(blobs: &[&crate::remains::Blob], host: f64) -> ([f64; 3], [f64; 6], f64) {
    let stars = blobs.iter().map(|b| b.stars).sum::<f64>().max(1.0e-300);
    let mean = |of: &dyn Fn(&crate::remains::Blob) -> f64| {
        blobs.iter().map(|b| b.stars * of(b)).sum::<f64>() / stars
    };
    let at = [0, 1, 2].map(|j| mean(&|b| b.at[j]));
    let axes = [(0, 0), (1, 1), (2, 2), (0, 1), (0, 2), (1, 2)];
    let cov = [0, 1, 2, 3, 4, 5].map(|k| {
        let (p, q) = axes[k];
        mean(&|b| b.cov[k] + (b.at[p] - at[p]) * (b.at[q] - at[q]))
    });
    (at, cov, stars / host)
}

/// The torn companions of a galaxy with its remains that show at a date.
fn torn(g: &Galaxy, at: UniverseTime) -> Vec<Torn> {
    let Some(a) = &g.assembled else {
        return vec![];
    };
    let Some((op, rp)) = &a.shapes_with else {
        return vec![];
    };
    let (host, disc) = (g.now.stars, g.now.disc_kpc);
    if host <= 0.0 || disc <= 0.0 {
        return vec![];
    }
    let middle = host / (2.0 * m::PI * disc * disc);
    let all = crate::remains::blobs(&a.components, op, rp, gyr_of(at));
    let mut out = vec![];
    for (i, c) in a.components.iter().enumerate() {
        let on = all.iter().filter(|b| b.component == i);
        let on: Vec<_> = on.filter(|b| b.strand.is_some()).collect();
        let share = thickest(&on) / middle;
        if share < SEEN_SHARE {
            continue;
        }
        let stars = |kind: &str| -> f64 {
            let of = on.iter().filter(|b| b.kind == kind);
            of.map(|b| b.stars).sum()
        };
        // Its strands that show beside its thickest, neighbours along each
        // put together until there are few enough for a small picture.
        let few = on.len().div_ceil(MOST_BLOBS);
        let mut blobs = vec![];
        for strand in on.chunk_by(|a, b| a.strand == b.strand) {
            if thickest(strand) >= THIN * share * middle {
                blobs.extend(strand.chunks(few).map(|b| together(b, host)));
            }
        }
        out.push(Torn {
            from: c.from.to_string(),
            kind: if stars("shell") > stars("stream") {
                "shell"
            } else {
                "stream"
            },
            share,
            blobs,
        });
    }
    out.order_by(|a, b| b.share.total_cmp(&a.share));
    out
}

/// The tails and bridges that show at a date.
fn tails(g: &Galaxy, tp: &TailParams, told: &[Torn], at: UniverseTime) -> Vec<Torn> {
    let (host, disc) = (g.now.stars, g.now.disc_kpc);
    let Some(a) = g.assembled.as_ref().filter(|_| host > 0.0 && disc > 0.0) else {
        return vec![];
    };
    let middle = host / (2.0 * m::PI * disc * disc);
    let mut out = vec![];
    for mt in crate::tails::meetings(g, tp, Some(gyr_of(at))) {
        let s = &a.satellites[mt.with];
        let twice = told.iter().any(|t| t.from == s.from);
        for sheet in mt.sheets.iter().filter(|d| !(d.arriving && twice)) {
            let all = sheet.blobs(s, gyr_of(at));
            let on: Vec<_> = all.iter().collect();
            let share = thickest(&on) / middle;
            if share < SEEN_SHARE {
                continue;
            }
            let few = on.len().div_ceil(MOST_BLOBS);
            let spokes = on.chunk_by(|a, b| a.strand == b.strand);
            let bridge: f64 = on
                .iter()
                .filter(|b| b.kind == "bridge")
                .map(|b| b.stars)
                .sum();
            let stars: f64 = on.iter().map(|b| b.stars).sum();
            out.push(Torn {
                from: if sheet.arriving {
                    s.from.clone()
                } else {
                    "host".to_string()
                },
                kind: if bridge > 0.5 * stars {
                    "bridge"
                } else {
                    "tail"
                },
                share,
                blobs: spokes
                    .flat_map(|c| c.chunks(few))
                    .map(|b| together(b, host))
                    .collect(),
            });
        }
    }
    out.order_by(|a, b| b.share.total_cmp(&a.share));
    out
}

/// The label of a galaxy at a date, and what a far picture of it draws.
pub fn read(g: &Galaxy, tp: &TailParams, at: UniverseTime) -> Aftermath {
    let marks = g.assembled.as_ref().map_or(&[][..], |a| &a.marks);
    let left = |m: &Mark| m.strength_at(gyr_of(at));
    let torn = torn(g, at);
    let mut out = Aftermath {
        tails: tails(g, tp, &torn, at),
        torn,
        ..Aftermath::default()
    };
    let shows = |kind: &str| out.torn.first().is_some_and(|t| t.kind == kind);
    let (shells, dwarf) = (shows("shell"), shows("stream"));
    for (kind, label) in LABELS {
        let best = marks
            .iter()
            .filter(|m| m.kind == kind)
            .max_by(|a, b| left(a).total_cmp(&left(b)));
        let named = match kind {
            "tail" => !out.tails.is_empty(),
            "shell" => shells,
            "stream" => dwarf,
            _ => best.is_some_and(|m| left(m) >= SEEN_STRENGTH),
        };
        if !named {
            continue;
        }
        if out.label.is_empty() {
            out.label = label.into();
        }
        out.marks.extend(best.cloned());
    }
    if out.label.is_empty() {
        out.label = "quiet".into();
    }
    out
}

/// What a galaxy's remains are worked out with.
pub struct RemainsWith<'a> {
    pub rings: &'a crate::rings::RingParams,
    pub remains: &'a crate::remains::RemainsParams,
}

/// A far galaxy up to `now`, fed by the heavy members of its own tree alone
/// (`HEAVY_PSI`, `STARRY_MSUN`),
/// with their marks and what is left of those torn apart.
#[allow(clippy::too_many_arguments)]
pub fn heavy(
    c: &Cosmology,
    hs: &Haloes,
    gp: &GalaxyParams,
    op: &OrbitParams,
    rp: &ResponseParams,
    with: RemainsWith,
    host: &Halo,
    now: UniverseTime,
) -> Result<Galaxy, String> {
    let unfed = crate::galaxy::evolve(c, gp, host);
    let mut tree = crate::assembly::tree(
        c,
        hs.seed,
        host,
        unfed.now.z,
        &hs.params.assembly,
        crate::assembly::Level::Chart,
    )?;
    let (big, small) = std::mem::take(&mut tree.progenitors)
        .into_iter()
        .partition::<Vec<_>, _>(|p| p.psi >= HEAVY_PSI || p.mass_at_infall_msun >= STARRY_MSUN);
    tree.progenitors = big;
    if tree.progenitors.is_empty() {
        return Ok(unfed);
    }
    let (pull, members) =
        crate::feed::members(c, hs, gp, op, host, &unfed, (&tree, &small), gyr_of(now))?;
    // The rest still feed its halo and turn it, and so its gas and disc.
    let light = crate::feed::light(c, hs, gp, op, host, &small)?;
    let mut fed = crate::feed::fed_by(c, gp, rp, host, &[], tree, members, pull, light);
    crate::feed::with_remains(&mut fed, c, gp, op, with.rings, with.remains, hs.seed);
    Ok(fed.galaxy)
}
