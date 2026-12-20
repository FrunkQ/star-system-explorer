//! Which way a world faces at a date, from published rotation elements
//! (the IAU Working Group on Cartographic Coordinates and Rotational
//! Elements form). Read from `packs/base-sol/motion/iau-wgccre.json`, every
//! number cited there.
//!
//! Each world's north pole is given as a right ascension and declination in
//! the ICRF (J2000 equator), and its prime meridian as the angle W measured
//! along its equator from the node where that equator crosses the ICRF
//! equator. Each of the three is a polynomial in time plus a sum of
//! periodic terms in named angles, themselves linear in time:
//!
//! - alpha = alpha0 + alpha1 T + sum a_k sin(n_k A_k)
//! - delta = delta0 + delta1 T + sum b_k cos(n_k A_k)
//! - W = W0 + W1 d + W2 T^2 + sum (c_k sin(n_k A_k) + s_k cos(n_k A_k))
//!
//! with d days and T Julian centuries from J2000.0 TDB. A world's axes come
//! back in the J2000 ecliptic, the frame the motion tables use.

use crate::series::J2000_JD;
use serde::Deserialize;
use sse_core::math as m;
use std::collections::BTreeMap;

const DEG: f64 = m::PI / 180.0;
const ARCSEC: f64 = m::PI / 648_000.0;
const CENTURY_D: f64 = 36_525.0; // not-sheet: the Julian century, 100 Julian years, by definition

/// An angle the periodic terms read: degrees at J2000.0 plus rates per day,
/// per century and per century squared.
#[derive(Clone, Debug, Deserialize)]
pub struct Angle {
    pub deg: f64,
    #[serde(default)]
    pub per_day: f64,
    #[serde(default)]
    pub per_century: f64,
    #[serde(default)]
    pub per_century2: f64,
}

impl Angle {
    fn at(&self, d: f64, t: f64) -> f64 {
        (self.deg + self.per_day * d + self.per_century * t + self.per_century2 * t * t) * DEG
    }
}

/// One periodic term: the angle it reads and its multiple, and its amplitude
/// (degrees) in the pole's right ascension (sine), declination (cosine) and
/// the prime meridian (sine and cosine).
#[derive(Clone, Debug, Deserialize)]
pub struct Term {
    pub angle: String,
    #[serde(default = "one")]
    pub n: f64,
    #[serde(default)]
    pub ra: f64,
    #[serde(default)]
    pub dec: f64,
    #[serde(default)]
    pub w: f64,
    #[serde(default)]
    pub w_cos: f64,
}

fn one() -> f64 {
    1.0
}

/// One world's rotation elements, degrees.
#[derive(Clone, Debug, Deserialize)]
pub struct Elements {
    /// The model's id within the table (`iau-wgccre:<id>` names it).
    pub id: String,
    pub ra0: f64,
    #[serde(default)]
    pub ra_per_century: f64,
    pub dec0: f64,
    #[serde(default)]
    pub dec_per_century: f64,
    pub w0: f64,
    pub w_per_day: f64,
    #[serde(default)]
    pub w_per_century2: f64,
    #[serde(default)]
    pub terms: Vec<Term>,
    /// The source the elements are taken from (a table source id).
    pub src: String,
}

#[derive(Clone, Debug, Deserialize)]
struct Doc {
    format: String,
    id: String,
    obliquity_j2000_arcsec: f64,
    angles: BTreeMap<String, Angle>,
    bodies: Vec<Elements>,
}

/// A table of rotation elements.
#[derive(Clone, Debug)]
pub struct SpinTable {
    d: Doc,
}

impl SpinTable {
    pub fn from_json(text: &str) -> Result<Self, String> {
        let d: Doc = sse_core::json::from_text(text).map_err(|e| e.to_string())?;
        if d.format != "sse.spin-elements/1" {
            return Err(format!("not a spin elements table: {}", d.format));
        }
        for b in &d.bodies {
            for t in &b.terms {
                if !d.angles.contains_key(&t.angle) {
                    return Err(format!(
                        "{}: a term reads the unknown angle {}",
                        b.id, t.angle
                    ));
                }
            }
        }
        Ok(SpinTable { d })
    }

    /// The table's id: a body's `spin.model` is `<table id>:<body id>`.
    pub fn id(&self) -> &str {
        &self.d.id
    }

    /// The elements of this body, if the table holds them.
    pub fn body(&self, id: &str) -> Option<&Elements> {
        self.d.bodies.iter().find(|b| b.id == id)
    }

    /// Every body the table holds.
    pub fn bodies(&self) -> impl Iterator<Item = &Elements> {
        self.d.bodies.iter()
    }

    /// The pole's right ascension and declination and the prime meridian
    /// angle W, radians, at `jd` (TDB; TT serves).
    pub fn pole_and_w(&self, e: &Elements, jd: f64) -> (f64, f64, f64) {
        let d = jd - J2000_JD;
        let t = d / CENTURY_D;
        let mut ra = e.ra0 + e.ra_per_century * t;
        let mut dec = e.dec0 + e.dec_per_century * t;
        // W grows by hundreds of degrees a day: keep its whole turns out of
        // the sum before the small terms go in.
        let spin = e.w_per_day * d;
        let mut w = e.w0 + (spin - 360.0 * m::floor(spin / 360.0)) + e.w_per_century2 * t * t;
        for k in &e.terms {
            let a = k.n * self.d.angles[&k.angle].at(d, t);
            let (s, c) = (m::sin(a), m::cos(a));
            ra += k.ra * s;
            dec += k.dec * c;
            w += k.w * s + k.w_cos * c;
        }
        (ra * DEG, dec * DEG, w * DEG)
    }

    /// The body's own axes at `jd` in the J2000 ecliptic: x toward longitude
    /// 0 on its equator, z its north pole.
    pub fn axes(&self, e: &Elements, jd: f64) -> [[f64; 3]; 2] {
        let (ra, dec, w) = self.pole_and_w(e, jd);
        let pole = [
            m::cos(dec) * m::cos(ra),
            m::cos(dec) * m::sin(ra),
            m::sin(dec),
        ];
        // The node of the body's equator on the ICRF equator, at RA + 90 deg.
        let node = [-m::sin(ra), m::cos(ra), 0.0];
        // pole x node: 90 degrees on along the body's equator.
        let on = cross(pole, node);
        let x = [
            m::cos(w) * node[0] + m::sin(w) * on[0],
            m::cos(w) * node[1] + m::sin(w) * on[1],
            m::cos(w) * node[2] + m::sin(w) * on[2],
        ];
        let eps = self.d.obliquity_j2000_arcsec * ARCSEC;
        [to_ecliptic(eps, x), to_ecliptic(eps, pole)]
    }
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// A J2000 equatorial vector in the J2000 ecliptic (a turn about x by the
/// obliquity, as `earth.rs` makes the same step).
fn to_ecliptic(eps: f64, v: [f64; 3]) -> [f64; 3] {
    let (c, s) = (m::cos(eps), m::sin(eps));
    [v[0], c * v[1] + s * v[2], -s * v[1] + c * v[2]]
}
