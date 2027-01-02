//! The shapes the ground is drawn with, as code blocks (RB6; Alex 17 and
//! 22 Dec 2026). Each is asked at every place of every map tile, for every
//! crater, volcano and landform near it, so its working stays Rust for
//! speed and shows in the chain as a code block (`BlockClass::Code`, by
//! [`sse_flow::code`]): what it takes, what it
//! gives and why, changed only in a pull request or a fork. How deep, tall
//! and wide each thing is comes from formula blocks and is edited there.

use sse_core::math as m;
use sse_core::Dimension;
use sse_flow::code::{self, number, Run, Stage};
use sse_flow::{AtomRegistry, CostClass, Val};

/// A crater's height at `r` crater radii from its centre, metres (smooth:
/// C1 with bounded curvature, so band-limiting holds). `form` as the shape
/// block numbers it: 0 bowl, 1 central peak, 2 peak ring, 3 multi-ring.
// code block: sse.crater.profile
pub fn crater(r: f64, depth_m: f64, rim_m: f64, peak_m: f64, form: u8) -> f64 {
    if r >= CRATER_REACH {
        return 0.0;
    }
    let mut h = if r < 1.0 {
        let q = 1.0 - r * r;
        rim_m - (depth_m + rim_m) * q * q
    } else {
        // The rim's height falls as the cube of the distance (O'Brien and Byrne 2022), on the rim's crest rounded over
        // CREST so no slope breaks there, and eased to nothing where the crater ends so none breaks there either.
        let x = r - 1.0;
        let from = 1.0 + x * (1.0 - m::exp(-x / CREST));
        let out = x / (CRATER_REACH - 1.0);
        let ease = 1.0 - out * out * out * out;
        rim_m / (from * from * from) * ease * ease
    };
    match form {
        1 => h += peak_m * m::exp(-(r / 0.2) * (r / 0.2)),
        2 | 3 => h += peak_m * m::exp(-((r - 0.5) / 0.1) * ((r - 0.5) / 0.1)),
        _ => {}
    }
    h
}

/// Crater radii past which a crater adds nothing.
pub const CRATER_REACH: f64 = 2.2;

/// How far out from the rim, in crater radii, its crest is rounded: the sharpest the shape's curvature allowance
/// (`impacts::crater_curvature_err`, 8 (depth + rim)) has room for on a simple crater.
const CREST: f64 = 0.12;

/// A shield volcano's height at `r` of its foot's radius, metres: a broad
/// shield with a summit caldera a tenth of its width.
// code block: sse.volcano.shield_profile
pub fn shield(r: f64, height_m: f64) -> f64 {
    if r >= 1.0 {
        return 0.0;
    }
    let q = 1.0 - r * r;
    height_m * q * q - 0.03 * height_m * m::exp(-(r / 0.05) * (r / 0.05))
}

/// Long landforms, in the order the line block numbers them.
pub const LINES: [&str; 4] = ["band", "double-ridge", "rift", "scarp"];

/// Which of [`LINES`] a landform's kind is drawn as.
pub fn line_kind(kind: &str) -> u8 {
    match kind {
        "double-ridge" => 1,
        "rift" | "chasma" => 2,
        "scarp" => 3,
        _ => 0,
    }
}

/// A long landform's height `x` half widths to the side of its line and
/// `over` half widths past its end, metres.
// code block: sse.landform.line_profile
pub fn line(kind: u8, x: f64, over: f64, h: f64) -> f64 {
    let g = |z: f64| m::exp(-z * z);
    if x.abs() > 3.0 || over > 3.0 {
        return 0.0;
    }
    let taper = g(over);
    let p = match kind {
        1 => h * (g((x - 0.5) / 0.33) + g((x + 0.5) / 0.33)),
        2 => h * g(x / 0.5) - 0.25 * h * (g((x - 1.0) / 0.5) + g((x + 1.0) / 0.5)),
        3 => h * g(x / 0.6) * (1.0 + 0.6 * m::tanh(2.0 * x)),
        _ => h * g(x / 0.7),
    };
    p * taper
}

/// The ground's height by a fault cliff, metres: `across_km` from the middle
/// of its face (above 0 on the side left standing), `along` its line from
/// -1 to 1, the face `face_km` from top to foot, the ground bent for
/// `bend_km` and drawn to `reach_km`, the whole drop `drop_m`.
// code block: sse.fault.cliff_profile
pub fn fault(
    across_km: f64,
    along: f64,
    face_km: f64,
    bend_km: f64,
    reach_km: f64,
    drop_m: f64,
) -> f64 {
    let (hw, far) = (0.5 * face_km.max(1e-9), across_km / reach_km);
    let end = 1.0 - along * along;
    if end <= 0.0 || far.abs() >= 1.0 {
        return 0.0;
    }
    // A straight face with its top and foot rounded over.
    let x = across_km / hw;
    let root = |z: f64| m::sqrt(z * z + FACE_ROUND * FACE_ROUND);
    let step = 0.5 * (root(x + 1.0) - root(x - 1.0));
    // A broken floating plate's own bend, from nothing at the face outward.
    let out = (m::sqrt(across_km * across_km + hw * hw) - hw) / bend_km.max(1e-9);
    let bend = m::exp(-out) * m::cos(out);
    let edge = 1.0 - far * far;
    0.5 * drop_m * step * bend * (edge * edge) * (end * m::sqrt(end))
}

/// How sharply a cliff's top and foot turn, in half widths of its face.
const FACE_ROUND: f64 = 0.25;

/// Round landforms, in the order the round block numbers them.
pub const ROUNDS: [&str; 3] = ["dome", "corona", "flat"];

/// Which of [`ROUNDS`] a landform's kind is drawn as.
pub fn round_kind(kind: &str) -> u8 {
    match kind {
        "corona" => 1,
        "dune-field" | "tar-sea" => 2,
        _ => 0,
    }
}

/// A round landform's height at `r` half widths from its centre, metres.
// code block: sse.landform.round_profile
pub fn round(kind: u8, r: f64, h: f64) -> f64 {
    let g = |z: f64| m::exp(-z * z);
    if r >= 1.6 {
        return 0.0;
    }
    match kind {
        1 => h * (g((r - 0.8) / 0.2) - 0.4 * g(r / 0.45)),
        2 => 0.0,
        _ => {
            let q = (1.0 - r * r).max(0.0);
            if r < 1.0 {
                h * q * q
            } else {
                0.0
            }
        }
    }
}

/// Half widths out to which a pool's liquid can lie, and to which it shapes
/// the ground (a round landform's own reach).
pub const POOL_SHORE: f64 = 1.3;
pub const POOL_REACH: f64 = 1.6;

/// How far a pool's bowl lies from its level at `r` half widths from its
/// middle, metres: `depth_m` under it in the middle, up through it at 1.
pub fn bowl(r: f64, depth_m: f64) -> f64 {
    let r = r.min(POOL_SHORE);
    depth_m * (r * r - 1.0)
}

/// The ground under and round a pool, metres from the pool's level: its bowl
/// in the middle, the land as it was (`land_m`) at its reach, and between
/// them a bank whose own rise and fall draws the shore. Ground under the
/// level runs out before `POOL_SHORE`, so the liquid is held all round.
// code block: sse.landform.shore_profile
pub fn shore(r: f64, bowl_m: f64, land_m: f64) -> f64 {
    let land = smooth(0.8, POOL_REACH, r);
    let h = bowl_m + (land_m - bowl_m) * land;
    if h < 0.0 {
        h * (1.0 - smooth(1.1, 1.25, r) + smooth(1.35, POOL_REACH, r))
    } else {
        h
    }
}

pub(crate) fn smooth(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// A small landform's height fraction at `x` half-sizes along its facing
/// and `y` across it (the shapes of [`crate::landforms::SHAPES`]).
// code block: sse.landform.small_profile
pub fn small(shape: &str, x: f64, y: f64) -> f64 {
    let r = m::sqrt(x * x + y * y);
    let along = |w: f64| if y.abs() <= 1.0 { w } else { 0.0 };
    match shape {
        "cone" => (1.0 - r).max(0.0),
        "shield" => (1.0 - r * r).max(0.0),
        "dome" => m::sqrt((1.0 - r * r).max(0.0)),
        "bowl" => (1.0 - r * r).max(0.0),
        "pit" => {
            let r2 = r * r;
            (1.0 - r2 * r2).max(0.0)
        }
        // A scarp across the facing: high behind (x < 0), low ahead, the
        // face a tenth of the size wide.
        "step" => along(0.5 * (1.0 - m::tanh(x / 0.1))) * (1.0 - smooth(0.8, 1.0, x.abs())),
        "ridge" | "trench" => along((1.0 - x.abs() / 0.2).max(0.0)),
        "channel" => along((1.0 - (x / 0.1) * (x / 0.1)).max(0.0)),
        "flat-top" => 1.0 - smooth(0.7, 0.8, r),
        "tower" => {
            let r2 = r * r;
            let r4 = r2 * r2;
            (1.0 - r4 * r4).max(0.0)
        }
        // Spreads downslope (x > 0) from its apex.
        "fan" => {
            if x >= 0.0 {
                (1.0 - r).max(0.0)
            } else {
                0.0
            }
        }
        // Bell-shaped, held to its footprint.
        "mound" => m::exp(-3.0 * r * r) * (1.0 - smooth(0.8, 1.0, r)),
        "ring" => {
            let d = (r - 0.8) / 0.15;
            m::exp(-d * d) * (1.0 - smooth(0.9, 1.0, r))
        }
        _ => 0.0,
    }
}

/// How much of a giant's cloud deck at `x` bands from the south pole is
/// bright zone (1) rather than dark belt (0). `sign` puts a zone at the
/// equator: +1 with an even jet count, -1 with an odd one.
// code block: sse.weather.zone_share
pub fn zone_share(x: f64, sign: f64) -> f64 {
    0.5 + 0.5 * sign * m::sin(m::PI * x)
}

/// How much of a storm's own shade shows at `r` of its half width.
// code block: sse.weather.storm_shade
pub fn storm_shade(r: f64) -> f64 {
    m::exp(-r * r)
}

// ------------------------------------------------------------ the faces

type Face = (&'static str, &'static str, Dimension);

/// One shape behind a code block's face: the same function the tiles call.
fn stage(
    id: &str,
    source: &'static str,
    inputs: &[Face],
    output: Face,
    (text, link): (&str, &str),
    [curious, science]: [&str; 2],
    run: Run,
) -> Stage {
    let port = |&(name, kind, dim): &Face| number(name, kind, dim);
    let (ins, out) = (inputs.iter().map(port).collect(), vec![port(&output)]);
    let web = link.starts_with("http");
    let source_of = [(text, (!web).then_some(link))];
    let mut s = code::stage(id, source, ins, out, &source_of, curious, science, run);
    s.decl.cost_class = CostClass::Trivial;
    if web {
        s.decl.references[0].url = Some(link.into());
    }
    s
}

/// The numbers a block was handed.
fn taken<const N: usize>(v: &[Val]) -> [f64; N] {
    std::array::from_fn(|i| v.get(i).and_then(Val::num).unwrap_or(f64::NAN))
}

/// A block's one answer.
fn gives(x: f64) -> Result<Vec<Val>, String> {
    Ok(vec![Val::Number(x)])
}

const PIKE: (&str, &str) = (
    "Pike, R. J. 1977, in Impact and Explosion Cratering, 489: depth and rim height against diameter, simple and complex lunar craters.",
    "https://ui.adsabs.harvard.edu/abs/1977iecp.symp..489P",
);
const MCG: (&str, &str) = (
    "McGovern, P. J. and Solomon, S. C. 1993, Journal of Geophysical Research 98: state of stress, faulting and eruption characteristics of large volcanoes on Mars.",
    "10.1029/93JE03093",
);

const TUR: (&str, &str) = (
    "Turcotte, D. L. and Schubert, G. 2014, Geodynamics, 3rd edition, Cambridge University Press.",
    "10.1017/CBO9780511843877",
);

const HAYES: (&str, &str) = (
    "Hayes, A. G. 2016, Annual Review of Earth and Planetary Sciences 44, 57: the lakes and seas of Titan.",
    "10.1146/annurev-earth-060115-012247",
);

const VAS: (&str, &str) = (
    "Vasavada, A. R. and Showman, A. P. 2005, Reports on Progress in Physics 68, 1935: Jovian atmospheric dynamics, an update after Galileo and Cassini.",
    "https://ui.adsabs.harvard.edu/abs/2005RPPh...68.1935V",
);

/// The shapes, each with its face.
pub fn profiles() -> Vec<Stage> {
    let (n, metre) = (Dimension::NONE, Dimension::LENGTH);
    let height: Face = ("height", "landform.height_here", metre);
    vec![
        stage(
            "sse.crater.profile",
            "sse_surface::profiles::crater",
            &[
                ("distance", "crater.distance_in_radii", n),
                ("depth", "crater.depth_below_ground", metre),
                ("rim", "crater.rim_height", metre),
                ("peak", "crater.peak_height", metre),
                ("form", "crater.form", n),
            ],
            height,
            PIKE,
            [
                "Walk out from the middle of a crater: down off the central peak, across the floor, up the wall to the rim, then down over the rubble it threw out, steeply at first.",
                "A quartic bowl from floor to rim, an apron outside it that falls as the cube of the distance (O'Brien and Byrne 2022, 10.3847/PSJ/ac9130) and runs out to level ground at 2.2 radii, and a Gaussian peak or ring of peaks for the larger forms. A drawn shape held to the measured depth and rim, not a model of collapse.",
            ],
            |v, _| {
                let [r, depth, rim, peak, form] = taken(v);
                gives(crater(r, depth, rim, peak, form as u8))
            },
        ),
        stage(
            "sse.volcano.shield_profile",
            "sse_surface::profiles::shield",
            &[
                ("distance", "volcano.distance_in_radii", n),
                ("height_of_summit", "volcano.summit_height", metre),
            ],
            height,
            MCG,
            [
                "Shield volcanoes are so broad and gentle that someone standing on Olympus Mons could not see its edge.",
                "A quartic dome with a small Gaussian caldera at the summit; a drawn shape, not a lava-flow model.",
            ],
            |v, _| {
                let [r, height] = taken(v);
                gives(shield(r, height))
            },
        ),
        stage(
            "sse.fault.cliff_profile",
            "sse_surface::profiles::fault",
            &[
                ("to_the_side", "fault.distance", metre),
                ("along", "fault.share_along", n),
                ("face_width", "fault.face_width", metre),
                ("bend_length", "fault.bend_length", metre),
                ("reach", "fault.distance", metre),
                ("drop", "fault.drop", metre),
            ],
            height,
            TUR,
            [
                "Stand at the top of a fault cliff and the land behind you slopes gently down for tens of kilometres; at its foot the land slopes gently up again. The crust is bent like a ruler held at one end.",
                "A ramp of the face's width with its top and foot rounded, between the two halves of a broken elastic plate that floats: half the drop up, half down, each dying away as e^(-s) cos s over the bend length (Turcotte and Schubert section 3.16). The drop tapers to nothing at both ends as (1 - u^2)^1.5.",
            ],
            |v, _| {
                let [x, u, face, bend, reach, drop] = taken(v);
                gives(fault(x / 1e3, u, face / 1e3, bend / 1e3, reach / 1e3, drop))
            },
        ),
        stage(
            "sse.landform.line_profile",
            "sse_surface::profiles::line",
            &[
                ("kind", "landform.line_kind", n),
                ("to_the_side", "landform.half_widths_aside", n),
                ("past_the_end", "landform.half_widths_past_end", n),
                ("height_of_crest", "landform.crest_height", metre),
            ],
            height,
            MCG,
            [
                "Europa's ice is crossed by twin ridges with a groove between them; Mars is split by a rift as long as a continent. Each is drawn from its own cross-section.",
                "Gaussian cross-sections: one bell for a band, two for a double ridge, raised shoulders for a rift, a one-sided bell for a scarp, all tapering past the ends. Drawn shapes sized from measured heights and widths.",
            ],
            |v, _| {
                let [kind, x, over, h] = taken(v);
                gives(line(kind as u8, x, over, h))
            },
        ),
        stage(
            "sse.landform.round_profile",
            "sse_surface::profiles::round",
            &[
                ("kind", "landform.round_kind", n),
                ("distance", "landform.half_widths_out", n),
                ("height_of_crest", "landform.crest_height", metre),
            ],
            height,
            MCG,
            [
                "Venus has rings hundreds of kilometres wide, where hot rock pushed the crust up and let it sag back in the middle.",
                "A quartic dome, or for a corona a raised ring round a sunken middle. Dune fields change the ground's cover, not its height; seas and lakes have a block of their own.",
            ],
            |v, _| {
                let [kind, r, h] = taken(v);
                gives(round(kind as u8, r, h))
            },
        ),
        stage(
            "sse.landform.shore_profile",
            "sse_surface::profiles::shore",
            &[
                ("distance", "landform.half_widths_out", n),
                ("depth", "landform.pool_depth", metre),
                ("land", "landform.land_over_pool", metre),
            ],
            ("height", "landform.height_over_pool", metre),
            HAYES,
            [
                "Titan is the only other world we know with seas you could sail, filled with liquid methane. Like any sea, each has one level, and its shore is wherever the ground crosses it.",
                "A parabolic bowl under the pool's level blended into the land round it. The level is the lowest ground on the rim, where the liquid would run out; Titan's seas follow a surface of equal gravity as Earth's do (Hayes et al. 2017, 10.1002/2017GL075468). A drawn shape held to a depth and a level, not a model of how the basin was dissolved or cut.",
            ],
            |v, _| {
                let [r, depth, land] = taken(v);
                gives(shore(r, bowl(r, depth), land))
            },
        ),
        stage(
            "sse.landform.small_profile",
            "sse_surface::profiles::small",
            &[
                ("shape", "landform.small_shape", n),
                ("along", "landform.half_sizes_along", n),
                ("across", "landform.half_sizes_across", n),
            ],
            ("share_of_height", "landform.height_share", n),
            MCG,
            [
                "Cones, dunes, buttes, gullies and sinkholes are all built from fourteen simple shapes, each stretched to its own size.",
                "The shared library of height fractions over a feature's footprint. Drawn shapes; the graphics card runs the same ones.",
            ],
            |v, _| {
                let [shape, x, y] = taken(v);
                let i = (shape.max(0.0) as usize).min(crate::landforms::SHAPES.len() - 1);
                gives(small(crate::landforms::SHAPES[i], x, y))
            },
        ),
        stage(
            "sse.weather.zone_share",
            "sse_surface::profiles::zone_share",
            &[
                ("bands_from_south", "weather.bands_from_south", n),
                ("equator_sign", "weather.equator_sign", n),
            ],
            ("zone_share", "weather.zone_share", n),
            VAS,
            [
                "Jupiter's stripes are bright zones where cloud rises and dark belts where it sinks, lying between its jet streams.",
                "A sine through the band edges, with a zone on the equator.",
            ],
            |v, _| {
                let [x, sign] = taken(v);
                gives(zone_share(x, sign))
            },
        ),
        stage(
            "sse.weather.storm_shade",
            "sse_surface::profiles::storm_shade",
            &[("distance", "weather.storm_half_widths", n)],
            ("shade", "weather.storm_shade", n),
            VAS,
            [
                "The Great Red Spot fades into the clouds round it rather than ending at a line.",
                "A Gaussian of the distance from the storm's centre in half widths: 1 at the centre, about a third one half width out. A drawn fade, not a model of the storm's winds.",
            ],
            |v, _| {
                let [r] = taken(v);
                gives(storm_shade(r))
            },
        ),
    ]
}

/// What each number a shape takes or gives means.
pub const PORT_SAYS: &[(&str, &str)] = &[
    ("crater.distance_in_radii", "how far from the crater's centre, in crater radii"),
    ("crater.depth_below_ground", "how deep the crater's floor lies below the ground round it"),
    ("crater.rim_height", "how high the crater's rim stands"),
    ("crater.peak_height", "how high the crater's peak or ring of peaks stands over its floor"),
    ("volcano.distance_in_radii", "how far from the volcano's summit, in radii of its foot"),
    ("volcano.summit_height", "how tall the volcano stands"),
    ("landform.height_here", "how much the landform adds to the ground's height at this place"),
    ("fault.distance", "how far a place is from the middle of a cliff's face"),
    ("fault.share_along", "how far along a cliff, from -1 at one end to 1 at the other"),
    ("landform.line_kind", "which long landform: 0 a band, 1 a double ridge, 2 a rift, 3 a scarp"),
    ("landform.round_kind", "which round landform: 0 a dome, 1 a corona, 2 one that lies flat"),
    ("landform.half_widths_aside", "how far to the side of the landform's line, in half widths"),
    ("landform.half_widths_past_end", "how far past the landform's end, in half widths (0 beside it)"),
    ("landform.half_widths_out", "how far from the landform's centre, in half widths"),
    ("landform.crest_height", "how high the landform's crest stands (below zero for a trough)"),
    ("landform.pool_depth", "how deep the sea or lake is in its middle"),
    ("landform.land_over_pool", "how far the land here would stand over the sea's or lake's level without it (below zero for lower)"),
    ("landform.height_over_pool", "how far the ground here stands over the sea's or lake's level (below zero under it)"),
    ("landform.small_shape", "which small shape, counted from 0: cone, shield, dome, bowl, pit, step, ridge, flat top, tower, trench, channel, fan, mound, ring"),
    ("landform.half_sizes_along", "how far along the way the landform faces, in half sizes"),
    ("landform.half_sizes_across", "how far across the way the landform faces, in half sizes"),
    ("landform.height_share", "the height here over the landform's full height"),
    ("weather.bands_from_south", "how many cloud bands from the south pole"),
    ("weather.equator_sign", "1 where a bright zone needs a crest on the equator, -1 where it needs a trough"),
    ("weather.zone_share", "how much of the cloud here is bright zone (1) rather than dark belt (0)"),
    ("weather.storm_half_widths", "how far from the storm's centre, in half widths"),
    ("weather.storm_shade", "how much of the storm's own shade shows, 0 to 1"),
];

/// Add the ground's code blocks to a registry (the kernel does, at start).
pub fn register(r: &mut AtomRegistry) {
    code::register(profiles(), r);
}
