//! Measured moons: each an ellipse whose place, stretch and tilt are short
//! sums of waves in time (`sse.moons/1`, `packs/base-sol/motion/moons.json`,
//! fitted to JPL's ephemerides by `scripts/build-sol-moons.py`).
//!
//! A moon close to an oblate planet laps it thousands of times while its
//! orbit itself turns, so neither a fixed ellipse nor a sum of waves in x, y
//! and z holds for long. Here:
//!
//! - the orbit is read about `pole`, the pole its own pole circles (its
//!   Laplace plane's), turned there from the J2000 ecliptic the shortest way;
//! - `longitude` is its mean longitude, a line or a curve in days, and
//!   `waves` what sways it: `A sin(w t + p)`;
//! - `stretch` is e exp(i longitude of the closest point) and `tilt` is
//!   tan(i/2) exp(i longitude of the node), each a sum of
//!   `A exp(i (w t + p + k L))`, `k` counting turns with the moon itself.
//!
//! Every part is bounded or a plain turning, so a moon stays on its orbit at
//! any date; past the table's span only how far round it is grows vague.

use serde::Deserialize;
use sse_core::math as m;

#[derive(Clone, Debug, Deserialize)]
pub struct Moon {
    pub id: String,
    pub body: String,
    pub centre: String,
    /// `centre`: measured from its planet's centre; `inside`: from the
    /// barycentre of its planet and everything closer in (Pluto's small ones).
    pub about: String,
    pub span: Span,
    /// How far it may stand from JPL's newest places, degrees.
    pub off_deg: f64,
    pub src: String,
    pub pole: [f64; 3],
    pub a_m: f64,
    pub longitude: Vec<f64>,
    pub waves: Vec<[f64; 3]>,
    pub stretch: Vec<[f64; 4]>,
    pub tilt: Vec<[f64; 4]>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Span {
    pub from_jd: f64,
    pub to_jd: f64,
}

#[derive(Deserialize)]
struct Doc {
    format: String,
    frame: String,
    epoch_jd: f64,
    moons: Vec<Moon>,
}

/// The moons of a `sse.moons/1` table.
pub fn from_json(text: &str) -> Result<Vec<Moon>, String> {
    let d: Doc = sse_core::json::from_text(text).map_err(|e| format!("moons: {e}"))?;
    if d.format != "sse.moons/1"
        || d.frame != "j2000_ecliptic"
        || d.epoch_jd != crate::series::J2000_JD
    {
        return Err("moons: not sse.moons/1 on the J2000 ecliptic from J2000.0".into());
    }
    for x in &d.moons {
        let p = x.pole;
        let off = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - 1.0;
        if off.abs() > 1e-9 || x.longitude.is_empty() || !matches!(&*x.about, "centre" | "inside") {
            return Err(format!("moons: {} is malformed", x.id));
        }
    }
    Ok(d.moons)
}

/// A vector given on a plane, in the frame the plane's `pole` is given in:
/// the turn that takes z to `pole` by the shortest way, so a level plane
/// changes nothing and a tipped one keeps its longitudes as near as it can.
/// The kernel reads every moon's orbit this way (`orbits.rs`).
pub fn on_plane(pole: [f64; 3], v: [f64; 3]) -> [f64; 3] {
    let [x, y, z] = pole;
    // Turned right over there is no shortest way: half a turn about x.
    if z < -1.0 + 1e-12 {
        return [v[0], -v[1], -v[2]];
    }
    let k = 1.0 / (1.0 + z);
    [
        (1.0 - k * x * x) * v[0] - k * x * y * v[1] + x * v[2],
        -k * x * y * v[0] + (1.0 - k * y * y) * v[1] + y * v[2],
        -x * v[0] - y * v[1] + z * v[2],
    ]
}

/// The way back: a vector of the outer frame, read on the plane.
pub fn off_plane(pole: [f64; 3], v: [f64; 3]) -> [f64; 3] {
    let col = |e: [f64; 3]| {
        let c = on_plane(pole, e);
        c[0] * v[0] + c[1] * v[1] + c[2] * v[2]
    };
    [
        col([1.0, 0.0, 0.0]),
        col([0.0, 1.0, 0.0]),
        col([0.0, 0.0, 1.0]),
    ]
}

// plumbing: adds the fitted orbit's waves as arrows.
fn turning(rows: &[[f64; 4]], t: f64, l: f64) -> (f64, f64) {
    rows.iter().fold((0.0, 0.0), |(re, im), [a, p, w, k]| {
        let x = p + w * t + k * l;
        (re + a * m::cos(x), im + a * m::sin(x))
    })
}

impl Moon {
    /// Its mean longitude, radians, `t` days from J2000.0: past the span the
    /// curve runs on at the rate it had at the edge.
    // plumbing: reads a fitted table's curve and waves at a date.
    fn longitude_at(&self, t: f64) -> f64 {
        let edge = t.clamp(
            self.span.from_jd - crate::series::J2000_JD,
            self.span.to_jd - crate::series::J2000_JD,
        );
        let (mut l, mut rate) = (0.0, 0.0);
        for c in self.longitude.iter().rev() {
            rate = rate * edge + l;
            l = l * edge + c;
        }
        self.waves
            .iter()
            .fold(l + rate * (t - edge), |s, [a, p, w]| {
                s + a * m::sin(w * t + p)
            })
    }

    /// Where it is from what it goes round, metres, on the J2000 ecliptic.
    // plumbing: reads a fitted table as a place, like the planets' series.
    pub fn position_m(&self, t: f64) -> [f64; 3] {
        let l = self.longitude_at(t);
        let l = l - m::TAU * m::floor(l / m::TAU);
        let (k, h) = turning(&self.stretch, t, l);
        let (p, q) = turning(&self.tilt, t, l);
        // Kepler's equation in the eccentric longitude.
        let mut f = l;
        for _ in 0..8 {
            let (s, c) = (m::sin(f), m::cos(f));
            f -= (f - k * s + h * c - l) / (1.0 - k * c - h * s);
        }
        let b = 1.0 / (1.0 + m::sqrt(1.0 - k * k - h * h));
        let (s, c) = (m::sin(f), m::cos(f));
        let x = self.a_m * ((1.0 - h * h * b) * c + h * k * b * s - k);
        let y = self.a_m * ((1.0 - k * k * b) * s + h * k * b * c - h);
        let w = 1.0 / (1.0 + p * p + q * q);
        on_plane(
            self.pole,
            [
                (x * (1.0 + p * p - q * q) + y * 2.0 * p * q) * w,
                (x * 2.0 * p * q + y * (1.0 - p * p + q * q)) * w,
                (y * p - x * q) * 2.0 * w,
            ],
        )
    }
}
