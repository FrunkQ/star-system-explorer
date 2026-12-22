//! BX5: the flow between two stars at a date. For a pair in which one star
//! fills its Roche lobe: where the gas leaves (the inner Lagrange point, found
//! exactly), the path the stream takes, where it would settle into a ring
//! (`sse.orbit.circularisation_radius`), and whether it meets a disc or the
//! fed star's own surface.
//!
//! The stream is the ballistic path of Lubow and Shu (1975) at lowest order:
//! gas leaves L1 at rest in the frame turning with the orbit and falls under
//! both stars' gravity, the frame's spin bending it (Coriolis) round the fed
//! star. In units with separation 1, total mass 1 and G = 1 (so the orbit's
//! angular speed is 1), with the centre of mass at the origin, the fed star at
//! (−μ, 0) and the donor at (1 − μ, 0), μ = M_donor / (M_donor + M_fed):
//!
//!   ẍ =  2ẏ + x − (1 − μ)(x + μ)/r₁³ − μ(x − 1 + μ)/r₂³
//!   ÿ = −2ẋ + y − (1 − μ) y/r₁³     − μ y/r₂³
//!
//! stepped with fourth-order Runge-Kutta at a step that shrinks near the fed
//! star. The orbit is taken as circular (a pair passing gas has been made
//! round by its tides).

use serde::{Deserialize, Serialize};
use sse_core::math as m;

pub const REF_LUBOW_SHU: &str = "Lubow, S. H. and Shu, F. H. 1975, Gas dynamics of semidetached binaries, ApJ 198, 383: the stream from the inner Lagrange point follows the ballistic path of a particle released at rest in the rotating frame (lowest order in the sound speed); its closest approach to the fed star is about 0.0488 q^-0.464 of the separation. https://ui.adsabs.harvard.edu/abs/1975ApJ...198..383L";

/// The stream in the frame of the orbit, in units of the separation: the fed
/// star at the origin, the donor on +x, the orbit turning towards +y.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct StreamPath {
    /// The inner Lagrange point's distance from the fed star.
    pub l1: f64,
    /// Points along the stream from L1 to where it ends, (x, y).
    pub points: Vec<[f64; 2]>,
    /// Its closest approach to the fed star, had nothing stopped it (the
    /// stars as points).
    pub closest: f64,
    /// Where it ends: "disc" (it meets the disc's rim), "star" (it hits the
    /// fed star) or "ring" (it reaches its closest approach inside the space
    /// a disc could fill, and swings on to form one).
    pub ends: String,
    /// Where it ends, (x, y).
    pub end: [f64; 2],
    /// Its speed there against what it meets, in units of the separation
    /// times the orbit's angular speed: against a circular orbit at the
    /// disc's rim, against the fed star's surface (taken as not turning), or
    /// 0 for a ring.
    pub impact_speed: f64,
}

/// The inner Lagrange point between a fed star and its donor, as a distance
/// from the fed star in units of the separation; `mu` is the donor's share of
/// the total mass. Found exactly (bisection of the force along the line).
pub fn inner_lagrange(mu: f64) -> f64 {
    let force = |x: f64| {
        let d1 = x + mu;
        let d2 = x - 1.0 + mu;
        x - (1.0 - mu) * d1 / (d1.abs() * d1 * d1) - mu * d2 / (d2.abs() * d2 * d2)
    };
    // Just right of the fed star the force points to it (negative), just left
    // of the donor it points to the donor (positive).
    let (mut lo, mut hi) = (-mu + 1e-9, 1.0 - mu - 1e-9);
    for _ in 0..200 {
        let mid = 0.5 * (lo + hi);
        if force(mid) < 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi) + mu
}

fn accel(mu: f64, s: [f64; 4]) -> [f64; 4] {
    let [x, y, vx, vy] = s;
    let (d1x, d2x) = (x + mu, x - 1.0 + mu);
    let r1 = m::sqrt(d1x * d1x + y * y);
    let r2 = m::sqrt(d2x * d2x + y * y);
    let (k1, k2) = ((1.0 - mu) / (r1 * r1 * r1), mu / (r2 * r2 * r2));
    [
        vx,
        vy,
        2.0 * vy + x - k1 * d1x - k2 * d2x,
        -2.0 * vx + y - k1 * y - k2 * y,
    ]
}

fn rk4(mu: f64, s: [f64; 4], h: f64) -> [f64; 4] {
    let add = |a: [f64; 4], b: [f64; 4], k: f64| {
        [
            a[0] + k * b[0],
            a[1] + k * b[1],
            a[2] + k * b[2],
            a[3] + k * b[3],
        ]
    };
    let k1 = accel(mu, s);
    let k2 = accel(mu, add(s, k1, h / 2.0));
    let k3 = accel(mu, add(s, k2, h / 2.0));
    let k4 = accel(mu, add(s, k3, h));
    let mut o = s;
    for i in 0..4 {
        o[i] += h / 6.0 * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
    }
    o
}

/// GP5: a star's surface in its pair, the equipotential of the Roche
/// potential its gas lies on (Kopal 1959), the star at the origin and its
/// partner at (1, 0, 0) in units of the separation, the orbit turning about z
/// and the star turning with it. A star well inside its lobe is nearly round;
/// one filling it is drawn out to a point at the inner Lagrange point.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RocheShape {
    /// Rows from the pole (+z) to the other pole, `lat + 1` of them; each
    /// row `lon` radii going round from +x (towards the partner) to +y (the
    /// way the orbit turns), in units of the separation.
    pub lat: usize,
    pub lon: usize,
    pub radii: Vec<f64>,
    /// The radius of a sphere of the same volume, in units of the separation.
    pub equivalent: f64,
    /// Its volume-equivalent radius over its Roche lobe's (1 when it fills
    /// it; a star swollen past its lobe is drawn as the lobe, the rest of its
    /// gas being the stream).
    pub fill: f64,
    /// Each surface point's pull (gravity and the turning frame's outward
    /// push, the potential's slope) over the pole's, in the order of
    /// `radii`: 0 at the inner Lagrange point of a full lobe. A star is
    /// dimmer where it is weaker (von Zeipel 1924; Lucy 1967).
    #[serde(default)]
    pub gravity: Vec<f64>,
    /// GP6: each point's temperature with its partner's feed shining on it
    /// (`sse.light.neighbour_heating`), K, in the order of `radii`; empty when
    /// nothing bright shines on it. Its own darkening by its pull is the
    /// drawing's.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub heated_k: Vec<f64>,
}

/// Kopal's dimensionless Roche potential (larger is deeper) round a star of
/// mass 1 at the origin with a partner of mass `q` at (1, 0, 0).
fn roche_potential(q: f64, x: f64, y: f64, z: f64) -> f64 {
    let r = m::sqrt(x * x + y * y + z * z);
    let r2 = m::sqrt((x - 1.0) * (x - 1.0) + y * y + z * z);
    1.0 / r + q * (1.0 / r2 - x) + 0.5 * (1.0 + q) * (x * x + y * y)
}

/// Rows and columns of a drawn Roche surface.
pub const ROCHE_LAT: usize = 36;
pub const ROCHE_LON: usize = 72;

/// GP5: the surface of a star of mass ratio `q` (partner over the star) whose
/// volume-equivalent radius is `fill` of its Roche lobe's (capped at 1).
pub fn roche_shape(q: f64, fill: f64) -> RocheShape {
    let (lat, lon) = (ROCHE_LAT, ROCHE_LON);
    // The inner Lagrange point from this star: `inner_lagrange` measures
    // from the fed star with the donor's share; here this star is the donor.
    let mu = 1.0 / (1.0 + q);
    let l1 = 1.0 - inner_lagrange(mu);
    let crit = roche_potential(q, l1, 0.0, 0.0);
    let dir = |i: usize, j: usize| {
        let th = m::PI * i as f64 / lat as f64;
        let ph = 2.0 * m::PI * j as f64 / lon as f64;
        (m::sin(th) * m::cos(ph), m::sin(th) * m::sin(ph), m::cos(th))
    };
    // Along each direction the potential falls from infinity at the centre;
    // the surface is where it first reaches `level`. Never past L1's
    // distance (only the line to L1 reaches the saddle).
    let surface = |level: f64| -> Vec<f64> {
        let mut out = Vec::with_capacity((lat + 1) * lon);
        for i in 0..=lat {
            for j in 0..lon {
                let (x, y, z) = dir(i, j);
                let at = |r: f64| roche_potential(q, r * x, r * y, r * z);
                let step = l1 / 40.0;
                let mut hi = step;
                while hi < l1 && at(hi) > level {
                    hi += step;
                }
                let mut hi = hi.min(l1);
                let mut lo = (hi - step).max(1e-9);
                for _ in 0..50 {
                    let mid = 0.5 * (lo + hi);
                    if at(mid) > level {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
                out.push(0.5 * (lo + hi));
            }
        }
        out
    };
    // Volume from the radii, each row standing for its band of latitude.
    let equivalent = |radii: &[f64]| {
        let mut v = 0.0;
        for i in 0..=lat {
            let t0 = m::PI * (i as f64 - 0.5).max(0.0) / lat as f64;
            let t1 = m::PI * (i as f64 + 0.5).min(lat as f64) / lat as f64;
            let band = (m::cos(t0) - m::cos(t1)) * 2.0 * m::PI / lon as f64;
            for j in 0..lon {
                let r = radii[i * lon + j];
                v += r * r * r / 3.0 * band;
            }
        }
        m::cbrt(3.0 * v / (4.0 * m::PI))
    };
    // The potential's slope at each surface point (central differences),
    // over the pole's.
    let pull = |radii: &[f64]| -> Vec<f64> {
        let h = 1e-6;
        let slope = |x: f64, y: f64, z: f64| {
            let d = |dx: f64, dy: f64, dz: f64| {
                (roche_potential(q, x + dx, y + dy, z + dz)
                    - roche_potential(q, x - dx, y - dy, z - dz))
                    / (2.0 * h)
            };
            let (gx, gy, gz) = (d(h, 0.0, 0.0), d(0.0, h, 0.0), d(0.0, 0.0, h));
            m::sqrt(gx * gx + gy * gy + gz * gz)
        };
        let mut g = Vec::with_capacity(radii.len());
        for i in 0..=lat {
            for j in 0..lon {
                let r = radii[i * lon + j];
                let (x, y, z) = dir(i, j);
                g.push(slope(r * x, r * y, r * z));
            }
        }
        let pole = g[0].max(1e-300);
        g.iter().map(|v| v / pole).collect()
    };
    let lobe = surface(crit);
    let lobe_eq = equivalent(&lobe);
    let want = fill.clamp(0.0, 1.0) * lobe_eq;
    if fill >= 1.0 || want <= 0.0 {
        return RocheShape {
            lat,
            lon,
            equivalent: lobe_eq,
            gravity: pull(&lobe),
            heated_k: vec![],
            radii: lobe,
            fill: 1.0,
        };
    }
    // A smaller star lies on a deeper level: search the level that gives its
    // volume (the volume falls as the level rises).
    let (mut lo, mut hi) = (crit, crit + 1.0 / want.max(1e-6) * 4.0);
    for _ in 0..36 {
        let mid = 0.5 * (lo + hi);
        if equivalent(&surface(mid)) > want {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let radii = surface(0.5 * (lo + hi));
    let eq = equivalent(&radii);
    RocheShape {
        lat,
        lon,
        equivalent: eq,
        gravity: pull(&radii),
        heated_k: vec![],
        radii,
        fill: eq / lobe_eq,
    }
}

/// Points kept along a stream.
pub const STREAM_POINTS: usize = 48;

/// The stream from a donor of mass ratio `q` (donor over fed star) onto a fed
/// star of radius `star` with a disc reaching `rim` (both in units of the
/// separation; `rim` 0 for no disc yet).
pub fn stream(q: f64, star: f64, rim: f64) -> StreamPath {
    let mu = q / (1.0 + q);
    let l1 = inner_lagrange(mu);
    // Released at rest a hair inside L1, towards the fed star.
    let mut s = [l1 - mu - 1e-7, 0.0, 0.0, 0.0];
    let r1_of = |s: &[f64; 4]| m::sqrt((s[0] + mu) * (s[0] + mu) + s[1] * s[1]);
    let mut path: Vec<[f64; 2]> = vec![[l1, 0.0]];
    let mut last = r1_of(&s);
    // The first thing the stream meets, and the state there.
    let mut met: Option<(&str, [f64; 4])> = None;
    let mut t = 0.0;
    while t < 4.0 * m::PI {
        let r1 = r1_of(&s);
        let h = (2e-3 * r1 * m::sqrt(r1)).clamp(1e-6, 2e-3);
        let next = rk4(mu, s, h);
        let rn = r1_of(&next);
        t += h;
        if rn > last && r1 < l1 * 0.999 {
            // Past its closest approach.
            break;
        }
        if met.is_none() {
            path.push([next[0] + mu, next[1]]);
            if rn <= star {
                met = Some(("star", next));
            } else if rim > 0.0 && rn <= rim {
                met = Some(("disc", next));
            }
        }
        last = rn;
        s = next;
    }
    let closest = r1_of(&s);
    let (ends, e) = met.unwrap_or(("ring", s));
    let end = [e[0] + mu, e[1]];
    let re = m::hypot(end[0], end[1]);
    // Speed in the frame that does not turn, relative to the fed star:
    // v + Ω × r, with Ω = 1 along z, less the fed star's own motion.
    let (vx, vy) = (e[2] - e[1], e[3] + e[0] + mu);
    let impact_speed = match ends {
        "star" => m::hypot(vx, vy),
        "disc" => {
            let (rx, ry) = (end[0] / re, end[1] / re);
            let vk = m::sqrt((1.0 - mu) / re);
            m::hypot(vx + vk * ry, vy - vk * rx)
        }
        _ => 0.0,
    };
    // Thin the path to STREAM_POINTS evenly spaced along its length.
    let mut along = vec![0.0];
    for w in path.windows(2) {
        let l = along[along.len() - 1] + m::hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]);
        along.push(l);
    }
    let total = along[along.len() - 1];
    let mut points = Vec::with_capacity(STREAM_POINTS);
    let mut j = 0;
    for i in 0..STREAM_POINTS {
        let want = total * i as f64 / (STREAM_POINTS - 1) as f64;
        while j + 1 < path.len() && along[j + 1] < want {
            j += 1;
        }
        points.push(path[j.min(path.len() - 1)]);
    }
    *points.last_mut().expect("points") = path[path.len() - 1];
    StreamPath {
        l1,
        points,
        closest,
        ends: ends.into(),
        end,
        impact_speed,
    }
}

/// What the disc builder is asked: a body fed by its companion, in the
/// feed's own shape (the fed star as `Compact`, its donor as
/// `FeedSource::Companion`; BV5), with what only a pair knows.
#[derive(Clone, Debug, PartialEq)]
pub struct DiscAsk {
    pub feed: sse_light::feed::FeedAsk,
    /// GP6: the gas round the pair its jets push into, and how long it has
    /// been feeding, s (0 when not known).
    pub around: Around,
    pub feeding_s: f64,
}

/// GP6: the gas round a pair (density kg/m³, sound speed m/s).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Around {
    pub density_kg_m3: f64,
    pub sound_m_s: f64,
}

impl Around {
    /// From a pair stepper's settings (`surroundings_h_m3`, `surroundings_sound_m_s`).
    pub fn of(set: &crate::pair::PairSettings) -> Result<Self, String> {
        let m_p = sse_physics::constant_or_base("m_p").ok_or("the sheet has no m_p")?;
        Ok(Around {
            density_kg_m3: set.surroundings_h_m3 * 1.4 * m_p,
            sound_m_s: set.surroundings_sound_m_s,
        })
    }
}

/// The disc round a fed star, from the feed (XO2).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Disc {
    pub inner_au: f64,
    /// What sets the inner edge: "surface", "last_stable_orbit" or "magnetic_field".
    pub inner_set_by: String,
    pub outer_au: f64,
    /// The hottest ring's temperature (at 49/36 of the inner edge) and the
    /// rim's, K (Shakura and Sunyaev).
    pub hottest_k: f64,
    pub rim_k: f64,
    pub luminosity_w: f64,
    pub eddington_share: f64,
    /// Thin, hot and thick flow strengths, as the feed gives them.
    pub flows: serde_json::Value,
    /// GP6: the light leaving the feed roughly evenly in every direction (the
    /// hot flow's and the thick disc's), and the thin disc's, which leaves
    /// mostly up and down from its faces, W.
    #[serde(default)]
    pub round_w: f64,
    #[serde(default)]
    pub thin_w: f64,
    /// GP6: the rim's temperature from the disc's own heat alone, K, before
    /// the inner disc's light warms it (`rim_k` is warmed).
    #[serde(default)]
    pub rim_own_k: f64,
    /// GP6: the thick disc and its wind (`sse_light::feed::Thick`), and the
    /// jets (`sse_light::feed::FeedJet`), when there are any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thick: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jet: Option<serde_json::Value>,
    #[serde(skip)]
    pub blocks: Vec<String>,
    #[serde(skip)]
    pub stand_ins: Vec<String>,
}

/// Where the stream strikes, and how bright it glows there.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HotSpot {
    /// "disc" or "star".
    pub on: String,
    /// In the stream's frame, au.
    pub at_au: [f64; 2],
    pub speed_kms: f64,
    pub luminosity_w: f64,
    /// The temperature it glows at: its power over the stream's cross-section
    /// where it strikes (a circle the stream's width across), as a surface
    /// radiating at that power (sse.light.effective_temperature with no
    /// starlight). Absent without the stream's width. F-GP5.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub temperature_k: Option<f64>,
}

/// The stream, in au: the fed star at the origin, the donor along +x, the
/// orbit turning towards +y.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Stream {
    pub donor: String,
    pub fed: String,
    pub rate_msun_yr: f64,
    /// The donor's mass over the fed star's.
    pub mass_ratio: f64,
    pub points_au: Vec<[f64; 2]>,
    pub closest_au: f64,
    pub circularisation_au: f64,
    /// GP5: the stream's width where it leaves L1 (`sse.orbit.stream_width`,
    /// from the giver's surface temperature and the period), au; None when
    /// its temperature is not known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width_au: Option<f64>,
    /// "disc", "star" or "ring" (see `StreamPath::ends`).
    pub ends: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disc: Option<Disc>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hot_spot: Option<HotSpot>,
}

/// One pair's flow at a date.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PairFlow {
    /// The age of the line's row read (the last at or before the date).
    pub age_myr: f64,
    pub a: String,
    pub b: String,
    pub separation_au: f64,
    pub period_days: f64,
    /// Each star's radius over its Roche lobe's, as the line gives it (0 for
    /// a pair acting as one body, and for a white dwarf, neutron star or
    /// black hole, which never fill theirs).
    pub fill: [f64; 2],
    /// The inner Lagrange point's distance from `a`, au.
    pub l1_from_a_au: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stream: Option<Stream>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accretion: Option<crate::pair::Accretion>,
    /// GP5: each star's surface drawn out by its partner (`roche_shape`),
    /// None for a pair acting as one body and for a white dwarf, neutron
    /// star or black hole.
    #[serde(default)]
    pub shapes: [Option<RocheShape>; 2],
    /// GP6: how the giving's rate was found, for a pair read as it is now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub giving: Option<Giving>,
}

/// GP6: what drives a pair's giving now (`pair::giving_now`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Giving {
    /// "driven", "thermal", "overflow" or "given".
    pub regime: String,
    pub why: String,
}

/// BX5: every pair's flow in `line` at `age_myr`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FlowRead {
    pub age_myr: f64,
    pub flows: Vec<PairFlow>,
    pub blocks: Vec<String>,
    pub stand_ins: Vec<String>,
    pub references: Vec<sse_flow::Reference>,
}

pub const STAND_INS: &[&str] = &[
    "the stream is drawn for a circular orbit (a pair passing gas has been made round by its tides)",
    "the stream is its lowest-order path (Lubow and Shu 1975): its width from the gas sound speed (sse.orbit.stream_width) but its path one line, released at rest from the inner Lagrange point",
    "a stream striking the fed star is measured against a surface that does not turn (the star's spin is not followed yet)",
];

/// BX5: the flows of `line` (and the pairs inside it) at `age_myr`; `disc`
/// builds the disc round a fed star (the feed, XO2), None when it cannot.
pub fn flows_at(
    line: &crate::pair::PairLine,
    age_myr: f64,
    around: Around,
    disc: &dyn Fn(&DiscAsk) -> Option<Disc>,
) -> Result<FlowRead, String> {
    let mut read = FlowRead {
        age_myr,
        flows: vec![],
        blocks: vec![
            "sse.orbit.circularisation_radius".into(),
            "sse.feed.hot_spot".into(),
            "sse.orbit.stream_width".into(),
            "sse.light.effective_temperature".into(),
            "sse.light.neighbour_heating".into(),
        ],
        stand_ins: STAND_INS.iter().map(|s| s.to_string()).collect(),
        references: vec![sse_flow::Reference::parse(REF_LUBOW_SHU)],
    };
    walk(line, age_myr, around, None, disc, &mut read)?;
    Ok(read)
}

/// `feeding_s`: how long the pair has fed, s, when the caller knows (a pair
/// read as it is now); else from the line's own rows.
fn walk(
    line: &crate::pair::PairLine,
    age_myr: f64,
    around: Around,
    feeding_s: Option<f64>,
    disc: &dyn Fn(&DiscAsk) -> Option<Disc>,
    read: &mut FlowRead,
) -> Result<(), String> {
    use sse_core::quantity::consts::{AU, DAY, G, GM_SUN, R_SUN};
    let msun = GM_SUN / G;
    let yr = 365.25 * DAY;
    let row = line
        .rows
        .iter()
        .rev()
        .find(|r| r.age_myr <= age_myr)
        .or(line.rows.first());
    if let Some(row) = row {
        if let (Some(b), false) = (&row.b, row.apart) {
            let a = &row.a;
            let mu_b = b.mass_msun / (a.mass_msun + b.mass_msun);
            let sep = row.separation_au;
            let mut f = PairFlow {
                age_myr: row.age_myr,
                a: a.address.clone(),
                b: b.address.clone(),
                separation_au: sep,
                period_days: row.period_days,
                fill: [a.lobe_fill, b.lobe_fill],
                l1_from_a_au: inner_lagrange(mu_b) * sep,
                stream: None,
                accretion: row.accretion.clone(),
                shapes: [None, None],
                giving: None,
            };
            // GP5: a star with a surface to draw, shaped by its partner.
            let shaped = |me: &crate::pair::SideRow, other: &crate::pair::SideRow| {
                let compact = matches!(
                    me.phase.as_str(),
                    "pair" | "white dwarf" | "neutron star" | "black hole"
                );
                (!compact && other.phase != "pair" && me.lobe_fill > 0.0 && me.mass_msun > 0.0)
                    .then(|| roche_shape(other.mass_msun / me.mass_msun, me.lobe_fill))
            };
            f.shapes = [shaped(a, b), shaped(b, a)];
            let donor = row.donor.as_deref();
            if row.transfer_msun_yr > 0.0 && a.phase != "pair" && b.phase != "pair" {
                if let Some(d) = donor {
                    let (dn, fd) = if d == a.address { (a, b) } else { (b, a) };
                    let q = dn.mass_msun / fd.mass_msun;
                    let sep_m = sep * AU;
                    let rate = row.transfer_msun_yr * msun / yr;
                    let bh = fd.phase == "black hole";
                    let star = if bh { 0.0 } else { fd.radius_rsun * R_SUN };
                    let l1 = inner_lagrange(q / (1.0 + q));
                    let rc = sse_physics::run(
                        "sse.orbit.circularisation_radius",
                        &[q, sep_m, l1 * sep_m],
                    )?[0];
                    // How long it has fed: back through the rows while gas flowed.
                    let fed_for = feeding_s.unwrap_or_else(|| {
                        let mut start = row.age_myr;
                        for r in line.rows.iter().rev().filter(|r| r.age_myr <= row.age_myr) {
                            if r.transfer_msun_yr > 0.0 {
                                start = r.age_myr;
                            } else {
                                break;
                            }
                        }
                        (age_myr - start).max(0.0) * 1e6 * yr
                    });
                    // A disc forms when the ring lies outside the fed star.
                    let built = if rc > star {
                        disc(&DiscAsk {
                            feed: sse_light::feed::FeedAsk {
                                body: sse_light::feed::Compact {
                                    mass_kg: fd.mass_msun * msun,
                                    radius_m: star,
                                    ..Default::default()
                                },
                                source: sse_light::feed::FeedSource::Companion {
                                    rate_kg_s: rate,
                                    separation_m: sep_m,
                                    donor_mass_kg: dn.mass_msun * msun,
                                    donor: Some(dn.address.clone()),
                                },
                            },
                            around,
                            feeding_s: fed_for,
                        })
                    } else {
                        None
                    };
                    let rim = built.as_ref().map_or(0.0, |d| d.outer_au / sep);
                    let path = stream(q, star / sep_m, rim);
                    let omega = 2.0 * m::PI / (row.period_days * DAY);
                    let v = path.impact_speed * sep_m * omega;
                    let width_au = (dn.teff_k > 0.0)
                        .then(|| {
                            sse_physics::run(
                                "sse.orbit.stream_width",
                                &[dn.teff_k, row.period_days * DAY],
                            )
                            .ok()
                        })
                        .flatten()
                        .map(|w| w[0] / AU);
                    let spot_w = match path.ends.as_str() {
                        "ring" => None,
                        _ => Some(sse_physics::run("sse.feed.hot_spot", &[rate, v])?[0]),
                    };
                    let hot_spot = spot_w.map(|luminosity_w| {
                        // Its power over the stream's cross-section where it strikes.
                        let temperature_k = width_au.and_then(|w| {
                            let r = 0.5 * w * AU;
                            let area = m::PI * r * r;
                            (area > 0.0)
                                .then(|| {
                                    sse_physics::run(
                                        "sse.light.effective_temperature",
                                        &[0.0, luminosity_w / area],
                                    )
                                    .ok()
                                })
                                .flatten()
                                .map(|t| t[0])
                        });
                        HotSpot {
                            on: path.ends.clone(),
                            at_au: [path.end[0] * sep, path.end[1] * sep],
                            speed_kms: v / 1e3,
                            luminosity_w,
                            temperature_k,
                        }
                    });
                    // GP6: the giver's face warmed by the feed's light.
                    if let Some(d) = &built {
                        let di = usize::from(d_is_b(dn, b));
                        if let Some(shape) = f.shapes[di].as_mut() {
                            heat_shape(shape, dn.teff_k, d.round_w, d.thin_w, sep_m);
                        }
                    }
                    if let Some(d) = &built {
                        for b in &d.blocks {
                            if !read.blocks.contains(b) {
                                read.blocks.push(b.clone());
                            }
                        }
                        for s in &d.stand_ins {
                            if !read.stand_ins.contains(s) {
                                read.stand_ins.push(s.clone());
                            }
                        }
                    }
                    f.stream = Some(Stream {
                        donor: dn.address.clone(),
                        fed: fd.address.clone(),
                        rate_msun_yr: row.transfer_msun_yr,
                        mass_ratio: q,
                        points_au: path
                            .points
                            .iter()
                            .map(|p| [p[0] * sep, p[1] * sep])
                            .collect(),
                        closest_au: path.closest * sep,
                        circularisation_au: rc / AU,
                        width_au,
                        ends: path.ends,
                        disc: built,
                        hot_spot,
                    });
                }
            }
            read.flows.push(f);
        }
    }
    for inner in &line.inner {
        walk(inner, age_myr, around, None, disc, read)?;
    }
    Ok(())
}

/// Whether `dn` is the pair's second star.
fn d_is_b(dn: &crate::pair::SideRow, b: &crate::pair::SideRow) -> bool {
    std::ptr::eq(dn, b)
}

/// GP6: each point of a star's surface warmed by the feed beside it, its
/// partner at (1, 0, 0): the light leaving the feed evenly, and the thin
/// disc's from its faces, seen at the point's height over the disc's plane
/// (`sse.light.neighbour_heating`, the normal taken along the radius).
pub fn heat_shape(shape: &mut RocheShape, teff_k: f64, round_w: f64, thin_w: f64, sep_m: f64) {
    let w = round_w + thin_w;
    if teff_k.is_nan() || teff_k <= 0.0 || w.is_nan() || w <= 0.0 {
        return;
    }
    let mut out = Vec::with_capacity(shape.radii.len());
    for i in 0..=shape.lat {
        let th = m::PI * i as f64 / shape.lat as f64;
        for j in 0..shape.lon {
            let ph = 2.0 * m::PI * j as f64 / shape.lon as f64;
            let r = shape.radii[i * shape.lon + j];
            let p = [
                r * m::sin(th) * m::cos(ph),
                r * m::sin(th) * m::sin(ph),
                r * m::cos(th),
            ];
            let q = [1.0 - p[0], -p[1], -p[2]];
            let dq = m::sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]).max(1e-9);
            let rp = m::sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]).max(1e-12);
            let mu = (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / (rp * dq);
            let sin_e = p[2].abs() / dq;
            let reach = round_w + thin_w * 2.0 * sin_e;
            let t = sse_physics::run(
                "sse.light.neighbour_heating",
                &[teff_k, reach, dq * sep_m, mu],
            )
            .map_or(teff_k, |v| v[0]);
            out.push(t);
        }
    }
    shape.heated_k = out;
}

/// GP6: what a pair read as it is now cannot know.
pub const GIVING_STAND_IN: &str = "a pair read as it is now has no history: a main-sequence giver is taken as held at its lobe by the orbit's loss, a giant at the overflow fit no faster than its thermal timescale (its swelling, the real driver, is not known), and its thermal timescale is its whole mass's (its core is not in its facts)";

/// GP5: one star of a pair as it is now (its facts), for [`flows_now`]. Not
/// a step of an ageing run (that is [`crate::epoch::StarNow`]); named apart
/// from it in BV5.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PairStar {
    pub address: String,
    pub mass_msun: f64,
    pub radius_rsun: f64,
    pub phase: String,
    /// Its surface temperature, K, when known: the stream's width
    /// (`sse.orbit.stream_width`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub teff_k: Option<f64>,
    /// The gas it is giving now, if the system's facts say
    /// (`star.transfer_rate`), solar masses a year; else worked out from how
    /// far it overfills its lobe.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transfer_msun_yr: Option<f64>,
}

/// GP5: a pair as it is now: its two stars and their orbit.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PairNow {
    pub a: PairStar,
    pub b: PairStar,
    pub separation_au: f64,
    #[serde(default)]
    pub eccentricity: f64,
}

/// GP5: the flows of pairs as they are now, with no history: each star's
/// lobe fill from its radius against its Roche lobe at periastron
/// (`sse.orbit.roche_lobe`), and a star overfilling its lobe passing gas at
/// the rate the facts give or, failing that, the overflow block's
/// (`sse.orbit.overflow_rate`). Any pair, a hand-placed one included: slide
/// a star close to a big one and the big one's gas begins to flow.
pub fn flows_now(
    pairs: &[PairNow],
    set: &crate::pair::PairSettings,
    disc: &dyn Fn(&DiscAsk) -> Option<Disc>,
) -> Result<FlowRead, String> {
    use crate::pair::{PairLine, PairRow, SideRow};
    use sse_core::quantity::consts::{AU, DAY, G, GM_SUN, R_SUN};
    let run = |id: &str, x: &[f64]| -> Result<f64, String> {
        sse_physics::run(id, x)
            .map(|v| v[0])
            .map_err(|e| format!("{id}: {e}"))
    };
    let msun = GM_SUN / G;
    let mut read = FlowRead {
        age_myr: 0.0,
        flows: vec![],
        blocks: vec![
            "sse.orbit.circularisation_radius".into(),
            "sse.feed.hot_spot".into(),
            "sse.orbit.stream_width".into(),
            "sse.light.effective_temperature".into(),
            "sse.light.neighbour_heating".into(),
        ],
        stand_ins: vec![GIVING_STAND_IN.into()],
        references: vec![],
    };
    read.blocks.splice(
        0..0,
        crate::pair::GIVING_BLOCKS.iter().map(|b| b.to_string()),
    );
    for p in pairs {
        if !(p.separation_au > 0.0 && p.a.mass_msun > 0.0 && p.b.mass_msun > 0.0) {
            return Err("a pair needs two masses and a separation above 0".into());
        }
        let peri = p.separation_au * (1.0 - p.eccentricity.clamp(0.0, 0.99)) * AU;
        let compact = |s: &PairStar| {
            matches!(
                s.phase.as_str(),
                "white dwarf" | "neutron star" | "black hole"
            )
        };
        let fill = |me: &PairStar, other: &PairStar| -> Result<f64, String> {
            if compact(me) {
                return Ok(0.0);
            }
            let lobe = run(
                "sse.orbit.roche_lobe",
                &[me.mass_msun / other.mass_msun, peri],
            )?;
            Ok(me.radius_rsun * R_SUN / lobe)
        };
        let (fa, fb) = (fill(&p.a, &p.b)?, fill(&p.b, &p.a)?);
        // The donor: the star overfilling its lobe the more.
        let (donor, df) = if fa >= fb { (&p.a, fa) } else { (&p.b, fb) };
        let other = if std::ptr::eq(donor, &p.a) {
            &p.b
        } else {
            &p.a
        };
        // GP6: the facts' own rate wins; else the stepper's rules, from the
        // pair's state (`pair::giving_now`).
        let facts = |s: &PairStar| crate::pair::StarFacts {
            phase: crate::pair::phase_of(&s.phase),
            mass_msun: s.mass_msun,
            radius_rsun: s.radius_rsun,
            teff_k: s.teff_k,
        };
        let giving = match (df >= 1.0, donor.transfer_msun_yr) {
            (false, _) => None,
            (true, Some(r)) => Some(crate::pair::GivingNow {
                rate_msun_yr: r,
                regime: "given",
                why: "The system's facts give the rate.".into(),
            }),
            (true, None) => Some(crate::pair::giving_now(
                &facts(donor),
                &facts(other),
                peri / AU,
                df,
                set,
            )?),
        };
        let rate = giving.as_ref().map_or(0.0, |g| g.rate_msun_yr);
        let side = |s: &PairStar, f: f64| SideRow {
            address: s.address.clone(),
            phase: s.phase.clone(),
            mass_msun: s.mass_msun,
            core_msun: 0.0,
            radius_rsun: s.radius_rsun,
            luminosity_lsun: 0.0,
            teff_k: s.teff_k.unwrap_or(0.0),
            lobe_fill: f,
        };
        let total = p.a.mass_msun + p.b.mass_msun;
        let period_days =
            2.0 * m::PI * m::sqrt(m::pow(p.separation_au * AU, 3.0) / (G * total * msun)) / DAY;
        let line = PairLine {
            to_myr: 0.0,
            rows: vec![PairRow {
                age_myr: 0.0,
                a: side(&p.a, fa),
                b: Some(side(&p.b, fb)),
                separation_au: p.separation_au,
                eccentricity: p.eccentricity,
                period_days,
                transfer_msun_yr: rate,
                donor: (rate > 0.0).then(|| donor.address.clone()),
                lost_msun: 0.0,
                apart: false,
                accretion: None,
            }],
            events: vec![],
            planets: vec![],
            inner: vec![],
            why: vec![],
            stand_ins: vec![],
            references: vec![],
        };
        // A pair read as it is now has fed as long as its giver could keep
        // it up at this rate (its whole mass over it).
        let lasting = if rate > 0.0 {
            donor.mass_msun / rate * 365.25 * DAY
        } else {
            0.0
        };
        let mut one = FlowRead {
            age_myr: 0.0,
            flows: vec![],
            blocks: vec![],
            stand_ins: STAND_INS.iter().map(|s| s.to_string()).collect(),
            references: vec![sse_flow::Reference::parse(REF_LUBOW_SHU)],
        };
        walk(&line, 0.0, Around::of(set)?, Some(lasting), disc, &mut one)?;
        if let (Some(g), Some(f)) = (giving, one.flows.first_mut()) {
            f.giving = Some(Giving {
                regime: g.regime.into(),
                why: g.why,
            });
        }
        for b in one.blocks {
            if !read.blocks.contains(&b) {
                read.blocks.push(b);
            }
        }
        for st in one.stand_ins {
            if !read.stand_ins.contains(&st) {
                read.stand_ins.push(st);
            }
        }
        if read.references.is_empty() {
            read.references = one.references;
        }
        read.flows.extend(one.flows);
    }
    Ok(read)
}
