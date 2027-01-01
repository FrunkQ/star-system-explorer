//! An eclipse seen from the ground: how much of its star a place still sees
//! past the bodies in front of it, and how much light that leaves in the sky
//! each way one looks. Air a long way off stands outside the shadow, so the
//! sky glows like a sunset all round while it is dark overhead. Any world,
//! any star, any body in front. The physics is the `sse.shadow.*` blocks and
//! two flows, `sse.base.star-covered` and `sse.base.eclipse-sky`.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_flow::Reference;
use sse_physics::starts::{self, Started};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Something in the sky: where its middle is from the place, in metres east,
/// north and up, and its radius.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Ball {
    pub at_m: [f64; 3],
    pub radius_m: f64,
    /// The light its air bends into its full shadow, per channel over the
    /// star's own (`read_shadow_light`); none, and its shadow is black.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub umbra: Option<[f64; 3]>,
}

/// The air over the place.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SkyAir {
    pub scale_height_m: f64,
    /// Scattering optical depth straight up: red, green and blue.
    pub tau: [f64; 3],
}

/// One question: what is left of the starlight here, and in the sky?
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EclipseAsk {
    pub id: String,
    pub star: Ball,
    pub bodies: Vec<Ball>,
    /// The radius of the world one stands on, m.
    pub world_radius_m: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub air: Option<SkyAir>,
}

/// What is left of the sky's light by direction.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SkyLeft {
    /// Directions round, evenly from east through north.
    pub around: usize,
    /// Sine of the height of each row above the level, lowest first.
    pub up: Vec<f64>,
    /// Share of the sky's usual light left, per channel, row by row.
    pub share: Vec<[f64; 3]>,
    /// Share of the sky's light that still falls on level ground.
    pub ground: [f64; 3],
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Eclipse {
    pub id: String,
    /// Share of the star's face hidden here.
    pub covered: f64,
    /// Share of its direct light left, per channel.
    pub light: [f64; 3],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sky: Option<SkyLeft>,
    /// The corona: `[distance in star radii, brightness over the disc's]`.
    pub corona: Vec<[f64; 2]>,
    pub why: Vec<String>,
    pub stand_ins: Vec<String>,
    pub references: Vec<Reference>,
}

const COVERED: &str = "shadow.covered_share";
const LEFT: &str = "shadow.light_left";
const SKY: &str = "shadow.sky_left";
const WEIGHT: &str = "sse.shadow.sight_weight";
const CORONA: &str = "sse.shadow.corona_brightness";

/// Directions round, and heights up in degrees: close together low down,
/// where the sky changes quickest.
const AROUND: usize = 16;
const UP_DEG: [f64; 6] = [1.5, 5.0, 12.0, 25.0, 50.0, 90.0];
/// Pieces of air along each look, and how high they reach in scale heights.
const PIECES: usize = 12;
const TOP: f64 = 6.0;
const CORONA_AT: [f64; 10] = [1.0, 1.05, 1.1, 1.2, 1.35, 1.6, 2.0, 2.7, 4.0, 6.0];
/// The most bodies counted at once.
const MOST_BODIES: usize = 8;

fn sub(a: &[f64; 3], b: &[f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

// plumbing: how long an arrow is
fn len(a: &[f64; 3]) -> f64 {
    m::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

/// The angle between two directions, good when it is tiny.
// plumbing: geometry
fn angle(a: &[f64; 3], b: &[f64; 3]) -> f64 {
    let c = [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ];
    m::atan2(len(&c), a[0] * b[0] + a[1] * b[1] + a[2] * b[2])
}

/// How much of the star `p` still sees, per channel, and the share hidden by
/// the body that hides most. Each body takes its share of what the others
/// leave.
// plumbing: places the bodies and runs the flow in force
fn seen_from(ask: &EclipseAsk, p: &[f64; 3], flow: &Started) -> Result<(f64, [f64; 3]), String> {
    let star = sub(&ask.star.at_m, p);
    let far = len(&star);
    let mut covered = 0.0_f64;
    let mut light = [1.0; 3];
    for b in &ask.bodies {
        let to = sub(&b.at_m, p);
        let d = len(&to);
        if d <= b.radius_m || d >= far {
            continue;
        }
        let mut inputs = BTreeMap::from([
            ("star_radius".to_string(), ask.star.radius_m),
            ("star_distance".to_string(), far),
            ("body_radius".to_string(), b.radius_m),
            ("body_distance".to_string(), d),
            ("separation".to_string(), angle(&star, &to)),
        ]);
        let umbra = b.umbra.unwrap_or([0.0; 3]);
        let mut last: Option<(f64, f64)> = None;
        for (k, l) in light.iter_mut().enumerate() {
            let left = match last {
                Some((u, left)) if u == umbra[k] => left,
                _ => {
                    inputs.insert("umbra_light".to_string(), umbra[k]);
                    let run = flow.run(&inputs, &[], &ask.id)?;
                    covered = covered.max(run.published(COVERED).unwrap_or(0.0));
                    run.published(LEFT).unwrap_or(1.0)
                }
            };
            last = Some((umbra[k], left));
            *l *= left;
        }
    }
    Ok((covered, light))
}

/// The sky's light left, look by look.
// plumbing: adds up the air along each look with the blocks in force
fn sky_shares(ask: &EclipseAsk, air: &SkyAir, flow: &Started) -> Result<SkyLeft, String> {
    let weigh = sse_physics::block(WEIGHT).ok_or("the sight weight block is missing")?;
    let (r0, h0) = (ask.world_radius_m, air.scale_height_m);
    let up: Vec<f64> = UP_DEG.iter().map(|d| m::sin(d * m::PI / 180.0)).collect();
    let mut direct = Vec::with_capacity(up.len() * AROUND);
    let mut mean = ([0.0; 3], [0.0; 3]);
    // The air that scatters this light on again stands on average one scale
    // height up, so what reaches it came through the thinner air above there.
    let thin = m::exp(-1.0);
    for (row, s) in up.iter().enumerate() {
        let c = m::sqrt((1.0 - s * s).max(0.0));
        // Where the look leaves the air that matters.
        let reach = m::sqrt(r0 * r0 * s * s + 2.0 * r0 * TOP * h0 + TOP * TOP * h0 * h0) - r0 * s;
        // The sky between this row and its neighbours.
        let below = if row == 0 {
            0.0
        } else {
            0.5 * (up[row - 1] + s)
        };
        let above = up.get(row + 1).map_or(1.0, |n| 0.5 * (n + s));
        for i in 0..AROUND {
            let a = 2.0 * m::PI * i as f64 / AROUND as f64;
            let way = [c * m::cos(a), c * m::sin(a), *s];
            let (mut got, mut usual, mut between) = ([0.0; 3], [0.0; 3], 0.0);
            let mut aloft = ([0.0; 3], [0.0; 3]);
            for j in 0..PIECES {
                let edge = |q: usize| {
                    let t = q as f64 / PIECES as f64;
                    reach * t * t
                };
                let step = edge(j + 1) - edge(j);
                let at = 0.5 * (edge(j) + edge(j + 1));
                let p = way.map(|w| w * at);
                let high = len(&[p[0], p[1], p[2] + r0]) - r0;
                let air_here = m::exp(-high / h0) * step / h0;
                let (_, light) = seen_from(ask, &p, flow)?;
                for k in 0..3 {
                    let weight = |tau: f64| {
                        weigh
                            .eval(&[high, h0, tau, between + 0.5 * air_here], &[])
                            .map(|w| w[0] * step / h0)
                            .map_err(|e| format!("{WEIGHT}: {e}"))
                    };
                    let w = weight(air.tau[k])?;
                    usual[k] += w;
                    got[k] += w * light[k];
                    let w = weight(air.tau[k] * thin)?;
                    aloft.0[k] += w * light[k];
                    aloft.1[k] += w;
                }
                between += air_here;
            }
            for k in 0..3 {
                mean.0[k] += aloft.0[k] * (above - below);
                mean.1[k] += aloft.1[k] * (above - below);
            }
            direct.push((got, usual));
        }
    }
    let mut share = Vec::with_capacity(direct.len());
    let mut ground = ([0.0; 3], [0.0; 3]);
    for (n, (got, usual)) in direct.iter().enumerate() {
        let row = n / AROUND;
        let below = if row == 0 {
            0.0
        } else {
            0.5 * (up[row - 1] + up[row])
        };
        let above = up.get(row + 1).map_or(1.0, |q| 0.5 * (q + up[row]));
        let mut here = [0.0; 3];
        for k in 0..3 {
            let ratio = |a: f64, b: f64| if b > 0.0 { a / b } else { 1.0 };
            let inputs = BTreeMap::from([
                ("sky_direct".to_string(), ratio(got[k], usual[k])),
                ("sky_mean".to_string(), ratio(mean.0[k], mean.1[k])),
                ("optical_depth".to_string(), air.tau[k]),
            ]);
            here[k] = starts::base("sse-light.eclipse-sky", starts::PICTURE_DRAWN, SKY)
                .run(&inputs, &[], &ask.id)?
                .published(SKY)
                .unwrap_or(1.0);
            let falls = usual[k] * up[row] * (above - below);
            ground.0[k] += falls * here[k];
            ground.1[k] += falls;
        }
        share.push(here);
    }
    let mut on_ground = [1.0; 3];
    for (k, g) in on_ground.iter_mut().enumerate() {
        if ground.1[k] > 0.0 {
            *g = ground.0[k] / ground.1[k];
        }
    }
    Ok(SkyLeft {
        around: AROUND,
        up,
        share,
        ground: on_ground,
    })
}

fn good(b: &Ball, what: &str) -> Result<(), String> {
    let ok = b.radius_m > 0.0 && b.radius_m.is_finite() && b.at_m.iter().all(|v| v.is_finite());
    if ok && len(&b.at_m) > b.radius_m {
        Ok(())
    } else {
        Err(format!(
            "{what} needs a radius above zero and a place further off than that"
        ))
    }
}

fn percent(x: f64) -> String {
    let p = x * 100.0;
    if p >= 10.0 || p == 0.0 {
        format!("{p:.0}%")
    } else if p >= 0.1 {
        format!("{p:.1}%")
    } else {
        // Too small to read as a per cent: one part in so many, to one figure.
        let n = 1.0 / x;
        let mut ten = 1.0;
        while ten * 10.0 <= n {
            ten *= 10.0;
        }
        let n = (n / ten).round() * ten;
        format!("one part in {n:.0}")
    }
}

pub fn eclipse(ask: &EclipseAsk) -> Result<Eclipse, String> {
    good(&ask.star, "the star")?;
    for b in &ask.bodies {
        good(b, "a body")?;
    }
    if ask.bodies.len() > MOST_BODIES {
        return Err(format!("at most {MOST_BODIES} bodies at once"));
    }
    if !(ask.world_radius_m > 0.0 && ask.world_radius_m.is_finite()) {
        return Err("the world needs a radius above zero".into());
    }
    let air = ask.air.as_ref().filter(|a| a.tau.iter().any(|t| *t > 0.0));
    if let Some(a) = air {
        if !(a.scale_height_m > 0.0 && a.scale_height_m.is_finite())
            || a.tau.iter().any(|t| !(t.is_finite() && *t >= 0.0))
        {
            return Err(
                "the air needs a scale height above zero and depths of zero or more".into(),
            );
        }
    }
    let flow: Arc<Started> = starts::base("sse-light.star-covered", starts::PICTURE_DRAWN, LEFT);
    let (covered, light) = seen_from(ask, &[0.0; 3], &flow)?;
    let sky = air.map(|a| sky_shares(ask, a, &flow)).transpose()?;
    let crown = sse_physics::block(CORONA).ok_or("the corona block is missing")?;
    let mut corona = vec![];
    for r in CORONA_AT {
        let b = crown
            .eval(&[r], &[])
            .map_err(|e| format!("{CORONA}: {e}"))?;
        corona.push([r, b[0]]);
    }
    let mut why = vec![if covered >= 1.0 {
        "The whole of the star's face is hidden: its corona shows round the edge.".into()
    } else if covered > 0.0 {
        format!("{} of the star's face is hidden.", percent(covered))
    } else {
        "Nothing stands in front of the star from here.".into()
    }];
    if let (Some(s), true) = (&sky, covered > 0.0) {
        let row = |q: usize| {
            s.share[q * AROUND..(q + 1) * AROUND]
                .iter()
                .map(|x| x[1])
                .sum::<f64>()
                / AROUND as f64
        };
        why.push(format!(
            "Overhead the sky keeps {} of its light and low down {}: the air far off stands outside the deepest shadow.",
            percent(row(UP_DEG.len() - 1)),
            percent(row(0))
        ));
    }
    let mut references: Vec<Reference> = vec![];
    // The blocks the two flows and the looks run.
    use sse_physics::block;
    for b in [
        block("sse.shadow.apparent_discs"),
        block("sse.shade.disc_overlap"),
        block("sse.shadow.light_left"),
        block(WEIGHT),
        block("sse.shadow.sky_left"),
        block(CORONA),
    ] {
        for r in b.map_or(vec![], |b| b.decl().references.clone()) {
            if !references.contains(&r) {
                references.push(r);
            }
        }
    }
    Ok(Eclipse {
        id: ask.id.clone(),
        covered,
        light,
        sky,
        corona,
        why,
        stand_ins: vec![
            "the star's face is taken as evenly bright: its darker edge is left out".into(),
            "the star's light is taken to reach every piece of air along a look equally".into(),
            "light scattered more than twice in the air is left out".into(),
        ],
        references,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SUN: f64 = 6.957e8;
    const MOON: f64 = 1.7374e6;
    const EARTH: f64 = 6.371e6;

    fn toward(alt_deg: f64, d: f64) -> [f64; 3] {
        let a = alt_deg * m::PI / 180.0;
        [0.0, -d * m::cos(a), d * m::sin(a)]
    }

    /// The Moon over the Sun's middle, `off` radians aside.
    fn ask(moon_m: f64, off: f64, air: bool) -> EclipseAsk {
        let mut at = toward(82.0, moon_m);
        at[0] = moon_m * off;
        EclipseAsk {
            id: "u:sol/sys:0/planet:2".into(),
            star: Ball {
                at_m: toward(82.0, 1.518e11),
                radius_m: SUN,
                umbra: None,
            },
            bodies: vec![Ball {
                at_m: at,
                radius_m: MOON,
                umbra: None,
            }],
            world_radius_m: EARTH,
            air: air.then_some(SkyAir {
                scale_height_m: 8400.0,
                tau: [0.06, 0.1, 0.24],
            }),
        }
    }

    /// Luxor, 2 August 2027: total, with the sky dark overhead and a sunset
    /// glow all round. Measured in 1973: overhead it falls by about 10^4
    /// (Shaw 1975).
    #[test]
    fn a_total_eclipse_darkens_the_sky_overhead_most() {
        let e = eclipse(&ask(3.53e8, 0.0, true)).unwrap();
        assert_eq!(e.covered, 1.0);
        assert_eq!(e.light, [0.0; 3]);
        let s = e.sky.unwrap();
        let top = s.share[5 * AROUND];
        let low = s.share[0];
        println!("top {top:?} low {low:?} ground {:?}", s.ground);
        assert!(top[1] > 1e-5 && top[1] < 1e-3, "{top:?}");
        assert!(low[1] > 5.0 * top[1], "{low:?}");
        // The far air's blue is lost on the way: the glow is red.
        assert!(low[0] > low[2], "{low:?}");
    }

    #[test]
    fn a_far_moon_leaves_a_ring_and_a_clear_sky_keeps_its_light() {
        let ring = eclipse(&ask(4.02e8, 0.0, false)).unwrap();
        assert!(ring.covered > 0.8 && ring.covered < 1.0, "{}", ring.covered);
        assert!((ring.light[1] - (1.0 - ring.covered)).abs() < 1e-12);
        assert!(ring.sky.is_none());
        let clear = eclipse(&ask(3.53e8, 0.5, true)).unwrap();
        assert_eq!(clear.light, [1.0; 3]);
        let s = clear.sky.unwrap();
        assert!(s.share.iter().flatten().all(|v| (v - 1.0).abs() < 1e-9));
        assert!((s.ground[2] - 1.0).abs() < 1e-9);
    }

    /// Standing on the Moon with Earth over the Sun: copper light, not black.
    #[test]
    fn a_world_with_air_lights_its_own_shadow() {
        let mut a = ask(3.84e8, 0.0, false);
        a.bodies[0].radius_m = EARTH;
        a.bodies[0].umbra = Some([2e-4, 5e-5, 1e-5]);
        a.world_radius_m = MOON;
        let e = eclipse(&a).unwrap();
        assert_eq!(e.covered, 1.0);
        for (l, u) in e.light.iter().zip([2e-4, 5e-5, 1e-5]) {
            assert!((l - u).abs() < 1e-12, "{:?}", e.light);
        }
    }
}
