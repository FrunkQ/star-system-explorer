//! The shapes the ground is drawn with, as code blocks (RB6; Alex 17 and
//! 22 Dec 2026). Each is asked at every place of every map tile, for every
//! crater, volcano and landform near it, so its working stays Rust for
//! speed and shows in the chain as a code block: what it takes, what it
//! gives and why, changed only in a pull request or a fork. How deep, tall
//! and wide each thing is comes from formula blocks and is edited there.

use sse_core::math as m;
use sse_core::Dimension;
use sse_flow::decl::ExplainText;
use sse_flow::{Atom, AtomDecl, AtomError, AtomRegistry, BlockClass, CostClass, Port, Reference};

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
        rim_m * m::exp(-3.0 * (r - 1.0) * (r - 1.0))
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

/// One shape behind a code block's face: the same function the tiles call.
pub struct Profile {
    decl: AtomDecl,
    run: fn(&[f64]) -> f64,
    /// The function, for the block's page ("Made in code").
    pub source: &'static str,
}

impl Atom for Profile {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, x: &[f64], _: &[f64]) -> Result<Vec<f64>, AtomError> {
        Ok(vec![(self.run)(x)])
    }
}

type Face = (&'static str, &'static str, Dimension);

fn port(&(name, kind, dim): &Face) -> Port {
    Port {
        name: name.into(),
        kind: kind.into(),
        dim,
        valid: None,
        shape: None,
        any_dim: false,
    }
}

fn stage(
    id: &str,
    source: &'static str,
    inputs: &[Face],
    output: Face,
    (text, doi): (&str, &str),
    [curious, science]: [&str; 2],
    run: fn(&[f64]) -> f64,
) -> Profile {
    let link = |web: bool| (doi.starts_with("http") == web).then(|| doi.to_string());
    Profile {
        decl: AtomDecl {
            id: id.into(),
            version: "1.0.0".into(),
            inputs: inputs.iter().map(port).collect(),
            outputs: vec![port(&output)],
            params: vec![],
            cost_class: CostClass::Trivial,
            references: vec![Reference {
                text: text.into(),
                doi: link(false),
                url: link(true),
            }],
            explain: ExplainText {
                curious: curious.into(),
                science: science.into(),
                formula: String::new(),
            },
            class: Some(BlockClass::Code),
            dims: None,
        },
        run,
        source,
    }
}

const PIKE: (&str, &str) = (
    "Pike, R. J. 1977, in Impact and Explosion Cratering, 489: depth and rim height against diameter, simple and complex lunar craters.",
    "https://ui.adsabs.harvard.edu/abs/1977iecp.symp..489P",
);
const MCG: (&str, &str) = (
    "McGovern, P. J. and Solomon, S. C. 1993, Journal of Geophysical Research 98: state of stress, faulting and eruption characteristics of large volcanoes on Mars.",
    "10.1029/93JE03093",
);

const VAS: (&str, &str) = (
    "Vasavada, A. R. and Showman, A. P. 2005, Reports on Progress in Physics 68, 1935: Jovian atmospheric dynamics, an update after Galileo and Cassini.",
    "https://ui.adsabs.harvard.edu/abs/2005RPPh...68.1935V",
);

/// The shapes, each with its face.
pub fn profiles() -> Vec<Profile> {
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
                "Walk out from the middle of a crater: down off the central peak, across the floor, up the wall to the rim, then gently down over the rubble it threw out.",
                "A quartic bowl from floor to rim, a bell-shaped apron outside it, and a Gaussian peak or ring of peaks for the larger forms. A drawn shape held to the measured depth and rim, not a model of collapse.",
            ],
            |x| crater(x[0], x[1], x[2], x[3], x[4] as u8),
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
            |x| shield(x[0], x[1]),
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
            |x| line(x[0] as u8, x[1], x[2], x[3]),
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
                "A quartic dome, or for a corona a raised ring round a sunken middle. Dune fields and tar seas change the ground's cover, not its height.",
            ],
            |x| round(x[0] as u8, x[1], x[2]),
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
            |x| {
                let i = (x[0].max(0.0) as usize).min(crate::landforms::SHAPES.len() - 1);
                small(crate::landforms::SHAPES[i], x[1], x[2])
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
            |x| zone_share(x[0], x[1]),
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
            |x| storm_shade(x[0]),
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
    ("landform.line_kind", "which long landform: 0 a band, 1 a double ridge, 2 a rift, 3 a scarp"),
    ("landform.round_kind", "which round landform: 0 a dome, 1 a corona, 2 one that lies flat"),
    ("landform.half_widths_aside", "how far to the side of the landform's line, in half widths"),
    ("landform.half_widths_past_end", "how far past the landform's end, in half widths (0 beside it)"),
    ("landform.half_widths_out", "how far from the landform's centre, in half widths"),
    ("landform.crest_height", "how high the landform's crest stands (below zero for a trough)"),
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
    for p in profiles() {
        r.insert(Box::new(p));
    }
}
