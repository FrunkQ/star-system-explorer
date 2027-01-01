//! SH1: starlight taken by what passes between a world and its star.
//!
//! One mechanism for every occulter the climate knows, so its sunlight is
//! what actually arrives:
//!
//! - **A body in the way** ([`Body`]): a sphere on an orbit relative to the
//!   world, either the world's planet (a moon slipping into its planet's
//!   shadow) or the world's own moon (passing in front of it). Over one turn
//!   of that orbit it covers part of the world's disc, seen from the star,
//!   for part of the time: `sse.shade.disc_overlap`, summed across the
//!   stretch of the orbit where the discs can meet. How much depends on the
//!   star's height above that orbit's plane, which changes with the seasons
//!   (Callisto is eclipsed only in the years round Jupiter's equinoxes). The
//!   shadow falls on the whole lit face at once, so it takes the same share
//!   at every latitude.
//! - **A ring round the world** ([`Ring`]): a sheet in its equator. A ray
//!   from the winter hemisphere towards the star crosses the ring plane; if
//!   it crosses inside a ring, the light is dimmed along the slant path,
//!   `sse.shade.ring_slant`. The crossing moves through the day, so the
//!   day's light is summed hour by hour: the ring shadow is a band that
//!   sweeps across the winter latitudes through the year (Saturn's).
//!
//! A megastructure (a ringworld's shadow squares, a sunshade) is another
//! occulter of the first kind once it exists as an object with a size and
//! an orbit: the share it takes is still a covered disc over a turn.
//!
//! What is left out, and said: the light a ring scatters forward or glows
//! with onto its world (fudge SH-ringshine), and the light a planet reflects
//! and radiates onto its moons (a separate addition, not a shadow).

use crate::{ebm, ClimateSettings, Conditions};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// A sphere on an orbit relative to the world: its planet, or its own moon.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Body {
    pub label: String,
    pub radius_m: f64,
    /// Size of the orbit the two go round each other on (a moon's round its
    /// planet), m.
    pub orbit_m: f64,
    /// Tilt of the plane that orbit keeps to, against the world's orbit round
    /// the star, degrees: the planet's obliquity close in, less further out
    /// (MP1, `sse.plane.moon_tilt`). None: the world's own equator, its tilt
    /// read off the conditions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub equator_tilt_deg: Option<f64>,
    /// The orbit's tilt to that plane, degrees. Its node turns in years
    /// to centuries, so the climate averages over where it lies.
    #[serde(default)]
    pub inclination_deg: f64,
}

/// One ring band round the world, in its equator.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ring {
    pub label: String,
    pub inner_m: f64,
    pub outer_m: f64,
    /// Optical depth looking straight through it.
    pub tau: f64,
}

/// What passes between the world and its star.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Shade {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub bodies: Vec<Body>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rings: Vec<Ring>,
    /// Share of the year's starlight, over the whole sphere, that gets past
    /// them ([`year_kept`]); set when the conditions are built. Absent: all.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kept: Option<f64>,
}

impl Shade {
    pub fn is_empty(&self) -> bool {
        self.bodies.is_empty() && self.rings.is_empty()
    }

    /// [`Shade::kept`], 1 when nothing is in the way.
    pub fn kept_share(&self) -> f64 {
        self.kept.unwrap_or(1.0)
    }
}

fn rad(x: f64) -> f64 {
    x * m::PI / 180.0
}

/// The two shade blocks in force (ER2); None outside any physics, when
/// nothing is taken.
struct Blocks {
    overlap: std::sync::Arc<dyn sse_flow::Atom>,
    slant: std::sync::Arc<dyn sse_flow::Atom>,
}

fn blocks() -> Option<Blocks> {
    Some(Blocks {
        overlap: sse_physics::block("sse.shade.disc_overlap")?,
        slant: sse_physics::block("sse.shade.ring_slant")?,
    })
}

fn eval(b: &std::sync::Arc<dyn sse_flow::Atom>, x: &[f64]) -> f64 {
    b.eval(x, &[])
        .ok()
        .and_then(|v| v.first().copied())
        .filter(|v| v.is_finite())
        .unwrap_or(0.0)
}

/// Sine of the star's height above `o`'s orbit plane at solar longitude
/// `lon_deg`, with the orbit's node at `node` radians round the equator.
fn elevation_sine(o: &Body, own_tilt_deg: f64, lon_deg: f64, node: f64) -> f64 {
    let e = rad(o.equator_tilt_deg.unwrap_or(own_tilt_deg));
    let (i, l) = (rad(o.inclination_deg), rad(lon_deg));
    // Star direction (cos l, sin l, 0) in the world's orbit frame; the
    // equator's pole (0, sin e, cos e), so its declination is asin(sin e sin l);
    // the orbit's pole tipped by i from it towards the node.
    m::cos(i) * m::sin(e) * m::sin(l)
        + m::sin(i) * (m::cos(node) * m::cos(l) + m::sin(node) * m::cos(e) * m::sin(l))
}

/// Mean share of the world's starlight `o` takes over one turn of their
/// orbit with the star at `sin_b` above its plane (world radius `r_m`).
fn body_share_at(b: &Blocks, cs: &ClimateSettings, o: &Body, r_m: f64, sin_b: f64) -> f64 {
    if o.orbit_m <= 0.0 || r_m <= 0.0 || o.radius_m <= 0.0 {
        return 0.0;
    }
    // The discs meet while the separation across the star line,
    // a √(sin²θ + cos²θ sin²β), is under the sum of the radii.
    let reach = (o.radius_m + r_m) / o.orbit_m;
    let s2 = sin_b * sin_b;
    if reach * reach <= s2 {
        return 0.0;
    }
    let c2 = (1.0 - s2).max(1e-300);
    let sin_max = m::sqrt((reach * reach - s2) / c2);
    let th_max = if sin_max >= 1.0 {
        m::PI / 2.0
    } else {
        m::asin(sin_max)
    };
    let n = cs.shade.orbit_steps.max(2) as usize;
    let k = o.radius_m / r_m;
    let dth = 2.0 * th_max / n as f64;
    let mut sum = 0.0;
    for j in 0..n {
        let th = -th_max + (j as f64 + 0.5) * dth;
        let (st, ct) = (m::sin(th), m::cos(th));
        let x = o.orbit_m / r_m * m::sqrt(st * st + ct * ct * s2);
        sum += eval(&b.overlap, &[k, x]);
    }
    // Over the whole turn, 2π.
    sum * dth / (2.0 * m::PI)
}

/// Share of the world's starlight the bodies in the way take at solar
/// longitude `lon_deg`, the same at every latitude, averaged over each
/// tilted orbit's node.
fn bodies_share(b: &Blocks, cs: &ClimateSettings, c: &Conditions, lon_deg: f64) -> f64 {
    let mut total = 0.0;
    for o in &c.shade.bodies {
        let nodes = if o.inclination_deg == 0.0 {
            1
        } else {
            cs.shade.node_steps.max(1) as usize
        };
        let mut s = 0.0;
        for j in 0..nodes {
            let node = 2.0 * m::PI * (j as f64 + 0.5) / nodes as f64;
            s += body_share_at(
                b,
                cs,
                o,
                c.radius_m,
                elevation_sine(o, c.obliquity_deg, lon_deg, node),
            );
        }
        total += s / nodes as f64;
    }
    total.clamp(0.0, 1.0)
}

/// The day's mean starlight at `lat_deg` under the world's rings, as a
/// share of what it would be with none: the hours summed, each dimmed by
/// the rings its ray to the star crosses.
fn ring_kept(b: &Blocks, cs: &ClimateSettings, c: &Conditions, lat_deg: f64, decl_deg: f64) -> f64 {
    let (p, d) = (rad(lat_deg), rad(decl_deg));
    let (sp, cp, sd, cd) = (m::sin(p), m::cos(p), m::sin(d), m::cos(d));
    // Only a ray from the hemisphere the star is not over reaches the ring
    // plane on its way out; with the star in the plane no ray crosses it.
    if sp * sd >= 0.0 || sd.abs() < 1e-9 {
        return 1.0;
    }
    let x = -m::tan(p) * m::tan(d);
    let h0 = if x >= 1.0 {
        return 1.0;
    } else if x <= -1.0 {
        m::PI
    } else {
        m::acos(x)
    };
    let r = c.radius_m;
    let t = -r * sp / sd;
    let n = cs.shade.hour_steps.max(2) as usize;
    let dh = 2.0 * h0 / n as f64;
    let (mut lit, mut kept) = (0.0, 0.0);
    for j in 0..n {
        let h = -h0 + (j as f64 + 0.5) * dh;
        let cz = (sp * sd + cp * cd * m::cos(h)).max(0.0);
        let px = r * cp * m::cos(h) + t * cd;
        let py = r * cp * m::sin(h);
        let rho = m::sqrt(px * px + py * py);
        let tau: f64 = c
            .shade
            .rings
            .iter()
            .filter(|g| rho >= g.inner_m && rho < g.outer_m)
            .map(|g| g.tau.max(0.0))
            .sum();
        let tr = if tau > 0.0 {
            eval(&b.slant, &[tau, sd])
        } else {
            1.0
        };
        lit += cz;
        kept += cz * tr;
    }
    if lit > 0.0 {
        kept / lit
    } else {
        1.0
    }
}

/// The shade's factor on each band's light at `phase`: what gets past the
/// bodies and rings in the way. Kept for the physics in force by everything
/// it depends on (the shade, the world's size and tilt, its orbit's shape,
/// the bands, the phase, the steps), because a survey builds the same
/// world's climate many times and each costs thousands of block runs. The
/// same inputs give the same factors, so the cache never changes a result.
fn factors(
    b: &Blocks,
    cs: &ClimateSettings,
    c: &Conditions,
    lat: &[f64],
    phase: f64,
    decl: f64,
    lon: f64,
) -> std::sync::Arc<Vec<f64>> {
    type Kept = std::sync::Mutex<std::collections::BTreeMap<String, std::sync::Arc<Vec<f64>>>>;
    let bits = |x: f64| format!("{:x}", x.to_bits());
    let geometry = Shade {
        kept: None,
        ..c.shade.clone()
    };
    let key = format!(
        "{}|{}|{}|{}|{}|{}|{}|{}|{}|{}|{}",
        serde_json::to_string(&geometry).unwrap_or_default(),
        bits(c.radius_m),
        bits(c.obliquity_deg),
        bits(c.eccentricity),
        bits(c.perihelion_lon_deg),
        bits(phase),
        lat.iter().map(|l| bits(*l)).collect::<Vec<_>>().join(","),
        cs.shade.orbit_steps,
        cs.shade.node_steps,
        cs.shade.hour_steps,
        bits(decl) + &bits(lon),
    );
    let kept = sse_physics::memo("sse.shade.factors", Kept::default);
    if let Some(v) = kept.lock().expect("shade cache").get(&key) {
        return v.clone();
    }
    let body = 1.0 - bodies_share(b, cs, c, lon);
    let v: Vec<f64> = lat
        .iter()
        .map(|l| {
            let ring = if c.shade.rings.is_empty() {
                1.0
            } else {
                ring_kept(b, cs, c, *l, decl)
            };
            body * ring
        })
        .collect();
    let v = std::sync::Arc::new(v);
    kept.lock().expect("shade cache").insert(key, v.clone());
    v
}

/// The day's mean starlight in each band at `phase` of the year, W/m²: the
/// star's light at this point of the orbit (`ebm::insolation`), less what
/// the bodies and rings in the way take. With nothing in the way, or no
/// physics to run the blocks with, exactly the unshaded light.
pub fn band_sunlight(cs: &ClimateSettings, c: &Conditions, lat: &[f64], phase: f64) -> Vec<f64> {
    let decl = ebm::declination_deg(c, phase);
    let (lon, near) = ebm::orbit_at(c, phase);
    let q = lat
        .iter()
        .map(|l| ebm::insolation(c.flux_w_m2 * near, *l, decl));
    // GA2: a shade that takes less than `whole_year_below` of the year's
    // light is applied as its year's share: the year's light stays right and
    // only how the take spreads over the year is dropped (Mars's moons take
    // about 1e-5; summed at every moment of the ice ages they cost 1.7 s).
    if let Some(k) = c.shade.kept {
        if 1.0 - k < cs.shade.whole_year_below {
            return q.map(|q| q * k).collect();
        }
    }
    let Some(b) = (!c.shade.is_empty()).then(blocks).flatten() else {
        return q.collect();
    };
    let f = factors(&b, cs, c, lat, phase, decl, lon);
    q.zip(f.iter()).map(|(q, f)| q * f).collect()
}

/// Share of the year's starlight over the whole sphere that gets past the
/// bodies and rings in the way (1 with none): the climate's own bands and
/// seasons, area-weighted.
pub fn year_kept(cs: &ClimateSettings, c: &Conditions) -> f64 {
    if c.shade.is_empty() {
        return 1.0;
    }
    let lat = ebm::lats(cs);
    let w: Vec<f64> = lat.iter().map(|l| m::cos(rad(*l))).collect();
    let bare = Conditions {
        shade: Shade::default(),
        ..c.clone()
    };
    let steps = (cs.seasons.max(1) * cs.heat_capacity.steps_per_season.max(1)) as usize;
    let (mut got, mut all) = (0.0, 0.0);
    for k in 0..steps {
        let phase = (k as f64 + 0.5) / steps as f64;
        got += ebm::weighted_mean(&w, &band_sunlight(cs, c, &lat, phase));
        all += ebm::weighted_mean(&w, &band_sunlight(cs, &bare, &lat, phase));
    }
    if all > 0.0 {
        (got / all).clamp(0.0, 1.0)
    } else {
        1.0
    }
}

/// Words for the climate's why: what is in the way and what share of the
/// year's light it takes.
pub fn why(c: &Conditions) -> Option<String> {
    if c.shade.is_empty() {
        return None;
    }
    let names: Vec<&str> = c
        .shade
        .bodies
        .iter()
        .map(|b| b.label.as_str())
        .chain(c.shade.rings.iter().map(|r| r.label.as_str()))
        .collect();
    let lost = (1.0 - c.shade.kept_share()) * 100.0;
    Some(format!(
        "shadows: {} take {lost:.3} % of the year's starlight (SH1, sse.shade.*)",
        names.join(", ")
    ))
}
