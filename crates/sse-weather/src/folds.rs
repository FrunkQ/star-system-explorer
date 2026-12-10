//! RC1 and RC2 (rocky clouds by stirring, proposal `sse4/designs/SSE4-rocky-clouds-by-stirring-proposal.md` in the
//! project files, accepted by Alex 6 Dec 2026): one closed-form carrier for any world's cloud.
//!
//! The giants' folds (renderer `stirred-folds.ts`, design `SSE4-jet-barriers-design.md` section 12) carry a pixel's
//! cloud back without stepping: along its row by the zonal wind, then turned back about each vortex in turn by the
//! angle that vortex alone would have turned it, which depends only on the distance from its centre and on how long
//! it acted (Aref 1984's blinking vortex). A rocky world has everything this needs: the prevailing wind by latitude
//! (`Circulation::prevailing_wind`) and its spinning storms (`formations::systems`), each with a size, a peak wind,
//! a birth, an end and a track. So the same sum carries a rocky world's cloud too, and the day's cloud
//! (`synoptic.rs`) is read at the place each cell's cloud came from: it winds round every low and moves with the
//! wind instead of only drifting along its row.
//!
//! Each turn is a rotation about a centre by an angle that is a function of the distance alone, and each row shift
//! moves a whole circle of latitude, so every step keeps area: the carried field has the same statistics as the
//! field it was read from, and the threshold that keeps the season's cover (Tompkins 2002) still keeps it.
//!
//! The vortex is the carrying's own Gaussian (`stirred.rs`, renderer `turnRate`): stream function
//! −q e^((1−x²)/2) taper(x) in x = distance over its radius, peak wind q / r at one radius, nothing past three radii.
//! Every number is the kernel's; this file only sums them. Deterministic: `sse_core::math`, no fused multiply-add.

use crate::contract::WeatherSystem;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

const DEG: f64 = 180.0 / m::PI;
const DAY_S: f64 = sse_core::sheet::DAY;
/// A vortex reaches no further than this many of its radii (the carrying's own, `stirred.rs` `REACH_R`).
pub const REACH_R: f64 = 3.0;

/// One vortex that turns cloud, however the world made it.
pub trait Turning {
    /// Days it is born and ends; a steady one acts at full strength throughout.
    fn life(&self) -> (f64, f64);
    fn steady(&self) -> bool;
    /// Radius of its peak wind, m.
    fn radius_m(&self) -> f64;
    /// Peak tangential wind, m/s, signed: positive turns anticlockwise seen from above.
    fn wind_m_s(&self) -> f64;
    /// Its centre on a day, degrees.
    fn at(&self, day: f64) -> (f64, f64);
}

/// A drawn or pinned weather system as a turner: the system's own record, and the vortex its kind spins.
#[derive(Clone, Copy, Debug)]
pub struct SystemTurner<'a> {
    pub sys: &'a WeatherSystem,
    pub r_m: f64,
    pub v_m_s: f64,
}

impl Turning for SystemTurner<'_> {
    fn life(&self) -> (f64, f64) {
        (self.sys.born, self.sys.ends)
    }
    fn steady(&self) -> bool {
        // A permanent system (born at the start of time) stands; a drawn one rises and dies.
        self.sys.born <= f64::MIN / 2.0 || self.sys.ends >= f64::MAX / 2.0
    }
    fn radius_m(&self) -> f64 {
        self.r_m
    }
    fn wind_m_s(&self) -> f64 {
        self.v_m_s
    }
    fn at(&self, day: f64) -> (f64, f64) {
        crate::formations::position_at(self.sys, day)
    }
}

/// Seconds a turner acts at full strength within days [t0, t1]: sin² over its life for one that rises and dies
/// (the giants' eddies' own profile, renderer `timeActed`), the plain overlap for a steady one.
pub fn time_acted<T: Turning>(v: &T, t0: f64, t1: f64) -> f64 {
    let (born, ends) = v.life();
    let a = born.max(t0);
    let b = ends.min(t1);
    if b <= a {
        return 0.0;
    }
    if v.steady() {
        return (b - a) * DAY_S;
    }
    let l = ends - born;
    if l <= 0.0 {
        return 0.0;
    }
    let f = |t: f64| 0.5 * (t - born) - l / (4.0 * m::PI) * m::sin(2.0 * m::PI * (t - born) / l);
    (f(b) - f(a)) * DAY_S
}

/// The quintic taper of a vortex between 2.5 and 3 radii, and minus its slope in radii (renderer `taper`).
fn taper(x: f64) -> (f64, f64) {
    let t = ((REACH_R - x) / 0.5).clamp(0.0, 1.0);
    let w = t * t * t * (10.0 + t * (6.0 * t - 15.0));
    let dw = if t > 0.0 && t < 1.0 {
        30.0 * t * t * (1.0 - t) * (1.0 - t) / 0.5
    } else {
        0.0
    };
    (w, dw)
}

/// The vortex's angular speed at `x` of its radii, rad/s, positive anticlockwise seen from above, for a peak wind
/// `v` at radius `r_m`.
pub fn turn_rate(v: f64, r_m: f64, x: f64) -> f64 {
    if x >= REACH_R || r_m <= 0.0 {
        return 0.0;
    }
    let (w, dw) = taper(x);
    let ex = m::exp(0.5 * (1.0 - x * x));
    if x < 1e-9 {
        return v * ex * w / r_m;
    }
    v * ex * (x * w + dw) / (x * r_m)
}

fn dir(lat: f64, lon: f64) -> [f64; 3] {
    let (p, l) = (lat / DEG, lon / DEG);
    [m::cos(p) * m::cos(l), m::cos(p) * m::sin(l), m::sin(p)]
}

fn lat_lon(d: [f64; 3]) -> (f64, f64) {
    (
        m::asin(d[2].clamp(-1.0, 1.0)) * DEG,
        m::atan2(d[1], d[0]) * DEG,
    )
}

fn wrap(lon: f64) -> f64 {
    let x = m::fmod(lon + 180.0, 360.0);
    if x < 0.0 {
        x + 180.0
    } else {
        x - 180.0
    }
}

/// `p` turned about the unit axis `c` by `ang` radians, right-handed about the outward axis (anticlockwise from above).
fn turn_about(p: [f64; 3], c: [f64; 3], ang: f64) -> [f64; 3] {
    let (co, si) = (m::cos(ang), m::sin(ang));
    let d = p[0] * c[0] + p[1] * c[1] + p[2] * c[2];
    let x = [
        c[1] * p[2] - c[2] * p[1],
        c[2] * p[0] - c[0] * p[2],
        c[0] * p[1] - c[1] * p[0],
    ];
    [0, 1, 2].map(|k| p[k] * co + x[k] * si + c[k] * d * (1.0 - co))
}

/// One turner's part in carrying cloud back over one age, the same for every place: how long it acted at full
/// strength, s; its moment, s after the age's start; its centre then; its radius and peak wind.
#[derive(Clone, Copy, Debug)]
pub struct Act {
    pub acted_s: f64,
    pub s: f64,
    pub lat: f64,
    pub lon: f64,
    pub centre: [f64; 3],
    pub r_m: f64,
    pub v_m_s: f64,
}

/// Each turner's part over the age `age_days` back from `day`, in the order given (latest born first); turners that
/// did not act are left out.
pub fn acts<T: Turning>(turners: &[T], day: f64, age_days: f64) -> Vec<Act> {
    let t0 = day - age_days;
    if age_days <= 0.0 {
        return vec![];
    }
    turners
        .iter()
        .filter_map(|v| {
            let acted_s = time_acted(v, t0, day);
            let (r_m, v_m_s) = (v.radius_m(), v.wind_m_s());
            if acted_s <= 0.0 || r_m <= 0.0 || v_m_s == 0.0 {
                return None;
            }
            let (born, ends) = v.life();
            let tm = 0.5 * (born.max(t0) + ends.min(day));
            let (lat, lon) = v.at(tm);
            Some(Act {
                acted_s,
                s: (tm - t0) * DAY_S,
                lat,
                lon,
                centre: dir(lat, lon),
                r_m,
                v_m_s,
            })
        })
        .collect()
}

/// Where the cloud at `lat`, `lon` on `day` was `age_days` before: back along its row by the zonal wind `u` (m/s,
/// eastward, by latitude), then turned back about each turner in `turners` in turn (latest born first, as given).
/// Each turner acts once, at the middle of its time within the age, about where its centre stood then; the row's
/// shear moves the place against the centre before and after, so a dead storm's spiral is drawn out along the wind.
/// With no turners this is the plain drift along the row the day's cloud had before (W-synoptic).
pub fn place_back<T: Turning>(
    u: &dyn Fn(f64) -> f64,
    radius_m: f64,
    turners: &[T],
    day: f64,
    age_days: f64,
    lat: f64,
    lon: f64,
) -> (f64, f64) {
    place_back_by(
        u,
        radius_m,
        &acts(turners, day, age_days),
        age_days,
        lat,
        lon,
    )
}

/// [`place_back`] with each turner's part already worked out ([`acts`] for the same age), for many places at once.
pub fn place_back_by(
    u: &dyn Fn(f64) -> f64,
    radius_m: f64,
    acts: &[Act],
    age_days: f64,
    lat: f64,
    lon: f64,
) -> (f64, f64) {
    let a = radius_m.max(1.0);
    let row = |la: f64| u(la) / (a * m::cos(la / DEG).max(1e-6)) * DEG;
    let mut pla = lat;
    let mut rate = row(lat);
    let mut plo = wrap(lon - rate * age_days * DAY_S);
    for v in acts {
        let r = v.r_m;
        // Nothing turns beyond its reach: quick tests on latitude, then on longitude with room for the sphere's
        // convergence toward the nearer pole.
        let reach_deg = REACH_R * r / a * DEG;
        if (v.lat - pla).abs() > reach_deg {
            continue;
        }
        let lon_act = wrap(plo + rate * v.s);
        let near_pole = (v.lat.abs().max(pla.abs()) + 1.0).min(90.0);
        if wrap(lon_act - v.lon).abs() * m::cos(near_pole / DEG).max(1e-3) > 1.05 * reach_deg {
            continue;
        }
        let p = dir(pla, lon_act);
        let c = v.centre;
        let dot = (p[0] * c[0] + p[1] * c[1] + p[2] * c[2]).clamp(-1.0, 1.0);
        let x = m::acos(dot) * a / r;
        if x >= REACH_R {
            continue;
        }
        // Back in time: the opposite of the turn the vortex makes going forward.
        let q = turn_about(p, c, -turn_rate(v.v_m_s, r, x) * v.acted_s);
        let (qla, qlo) = lat_lon(q);
        pla = qla;
        rate = row(qla);
        plo = wrap(qlo - rate * v.s);
    }
    (pla, plo)
}

/// What carries a rocky world's cloud on a date (RC1, the weather op's `want: "carry"` for a world that is not a
/// giant): the giants' carry table's common part with the same names, so one reader carries either. The wind by
/// latitude is the low layer's; layer k's is `1 + layer_rise × k` times it. Each storm is the giants' storm record
/// (`stirred::CarryStorm`): its centre where it stands on `day_ref` and its drift there (east and north), which the renderer needs only
/// for the hours between two kernel pictures.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FlowTable {
    pub day: f64,
    pub radius_m: f64,
    /// +1 for a forward spin, −1 backward (every storm's sense follows it).
    pub turn: f64,
    /// How long the day's cloud pattern takes to renew itself, days (a cyclone's life).
    pub renewal_days: f64,
    pub u_step_deg: f64,
    pub u_m_s: Vec<f64>,
    pub layer_rise: f64,
    pub storms: Vec<crate::stirred::CarryStorm>,
    pub source: String,
}

impl FlowTable {
    /// The table for `systems` on `day`: the zonal wind `u` sampled every degree, each spinning system as a storm.
    pub fn new(
        day: f64,
        radius_m: f64,
        turn: f64,
        renewal_days: f64,
        layer_rise: f64,
        u: &dyn Fn(f64) -> f64,
        turners: &[SystemTurner<'_>],
    ) -> Self {
        let step = 1.0;
        let u_m_s = (0..=180).map(|i| u(-90.0 + step * i as f64)).collect();
        let storms = turners
            .iter()
            .map(|t| {
                let (born, ends) = t.life();
                let (la, lo) = t.at(day);
                // Drift over the six hours either side.
                let (la1, lo1) = t.at(day + 0.25);
                let (la0, lo0) = t.at(day - 0.25);
                let h = if la >= 0.0 { 1.0 } else { -1.0 };
                crate::stirred::CarryStorm {
                    lat_deg: la,
                    lon_deg: lo,
                    // The record's size is a diameter (r = size / 2).
                    size_km: 2.0 * t.r_m / 1000.0,
                    aspect: 0.0,
                    strength: t.v_m_s.abs(),
                    // The giants' sense: +1 cyclone (anticlockwise in the north on a forward spin).
                    sense: (t.v_m_s * h * turn).signum(),
                    born: if t.steady() { day - 1.0e6 } else { born },
                    ends: if t.steady() { day + 1.0e6 } else { ends },
                    day_ref: day,
                    drift_deg_d: wrap(lo1 - lo0) / 0.5,
                    rises_and_falls: !t.steady(),
                    drift_lat_deg_d: (la1 - la0) / 0.5,
                    holds: vec![],
                }
            })
            .collect();
        FlowTable {
            day,
            radius_m,
            turn,
            renewal_days,
            u_step_deg: step,
            u_m_s,
            layer_rise,
            storms,
            source: "The prevailing wind by latitude (sse-climate circulation) and every spinning storm (formations), carried in closed form as the giants' folds are (Aref 1984)".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct V {
        lat: f64,
        lon: f64,
        r: f64,
        v: f64,
    }
    impl Turning for V {
        fn life(&self) -> (f64, f64) {
            (0.0, 10.0)
        }
        fn steady(&self) -> bool {
            true
        }
        fn radius_m(&self) -> f64 {
            self.r
        }
        fn wind_m_s(&self) -> f64 {
            self.v
        }
        fn at(&self, _: f64) -> (f64, f64) {
            (self.lat, self.lon)
        }
    }
    const A: f64 = 6.371e6;

    #[test]
    fn with_no_turners_it_is_the_plain_row_drift() {
        let u = |_: f64| 10.0;
        let none: [V; 0] = [];
        let (la, lo) = place_back(&u, A, &none, 5.0, 1.0, 45.0, 0.0);
        let want = -10.0 * DAY_S / (A * m::cos(45.0 / DEG)) * DEG;
        assert!(la == 45.0 && (lo - want).abs() < 1e-9, "{la} {lo} {want}");
    }

    #[test]
    fn a_northern_low_on_a_forward_spin_turns_cloud_anticlockwise() {
        // Cloud now due east of the low came from the south of east: going back, it turns clockwise.
        let u = |_: f64| 0.0;
        let low = [V {
            lat: 45.0,
            lon: 0.0,
            r: 1.0e6,
            v: 25.0,
        }];
        let east = 1.0e6 / (A * m::cos(45.0 / DEG)) * DEG;
        let (la, lo) = place_back(&u, A, &low, 5.0, 0.5, 45.0, east);
        assert!(la < 44.5 && lo > 0.0, "came from {la} {lo}");
        // Distance from the centre is kept: a turn, not a pull.
        let d = |la: f64, lo: f64| {
            let (p, c) = (dir(la, lo), dir(45.0, 0.0));
            m::acos(p[0] * c[0] + p[1] * c[1] + p[2] * c[2])
        };
        assert!((d(la, lo) - d(45.0, east)).abs() < 1e-12);
    }

    #[test]
    fn beyond_three_radii_nothing_turns() {
        let u = |_: f64| 0.0;
        let low = [V {
            lat: 0.0,
            lon: 0.0,
            r: 1.0e5,
            v: 50.0,
        }];
        let far = 3.01e5 / A * DEG;
        let (la, lo) = place_back(&u, A, &low, 5.0, 2.0, 0.0, far);
        assert!(la == 0.0 && (lo - far).abs() < 1e-12, "{la} {lo}");
    }

    #[test]
    fn the_turn_keeps_area() {
        // A small square near the low keeps its area when carried back (shoelace on the sphere's tangent plane).
        let u = |la: f64| 15.0 * m::cos(la / DEG);
        let low = [V {
            lat: 40.0,
            lon: 10.0,
            r: 8.0e5,
            v: 30.0,
        }];
        // A spherical polygon's area (the sum over edges of Δλ (2 + sin φ₁ + sin φ₂) / 2, radians).
        let area = |pts: &[(f64, f64)]| {
            let mut s = 0.0;
            for i in 0..pts.len() {
                let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
                s += (b.1 - a.1) / DEG * (2.0 + m::sin(a.0 / DEG) + m::sin(b.0 / DEG));
            }
            0.5 * s.abs()
        };
        let h = 0.02;
        let mut sq = vec![];
        for k in 0..64 {
            let t = k as f64 / 16.0;
            let (x, y) = match k / 16 {
                0 => (t, 0.0),
                1 => (1.0, t - 1.0),
                2 => (3.0 - t, 1.0),
                _ => (0.0, 4.0 - t),
            };
            sq.push((41.0 + h * y, 12.0 + h * x));
        }
        let back: Vec<(f64, f64)> = sq
            .iter()
            .map(|&(la, lo)| place_back(&u, A, &low, 5.0, 0.3, la, lo))
            .collect();
        let (a0, a1) = (area(&sq), area(&back));
        assert!((a1 / a0 - 1.0).abs() < 0.05, "{a0} {a1}");
    }

    #[test]
    fn sin_squared_life_acts_half_its_span() {
        struct D;
        impl Turning for D {
            fn life(&self) -> (f64, f64) {
                (2.0, 6.0)
            }
            fn steady(&self) -> bool {
                false
            }
            fn radius_m(&self) -> f64 {
                1.0
            }
            fn wind_m_s(&self) -> f64 {
                1.0
            }
            fn at(&self, _: f64) -> (f64, f64) {
                (0.0, 0.0)
            }
        }
        assert!((time_acted(&D, 0.0, 10.0) - 2.0 * DAY_S).abs() < 1e-6);
        assert_eq!(time_acted(&D, 6.0, 9.0), 0.0);
    }
    #[test]
    fn a_backward_spin_turns_storms_and_their_tracks_the_other_way() {
        // RC2: storms always travelled east and spun as on Earth whatever the spin (audit fault 4).
        let b = crate::scenario::block();
        let mut c = crate::scenario::fixture("Earth");
        let hours = c.rotation_hours.abs();
        for (rot, sign) in [(hours, 1.0), (-hours, -1.0)] {
            c.rotation_hours = rot;
            let date = crate::contract::Date { day: 200.5 };
            let p = b.prepare(&c, date);
            assert_eq!(p.circ.spin_sign, sign);
            let sys = b.systems_at(&c, &p, date, &[]);
            let turners = crate::formations::turners(&sys, p.circ.spin_sign);
            let lows: Vec<_> = turners.iter().filter(|t| t.sys.kind == "cyclone").collect();
            assert!(lows.len() > 3, "{} lows", lows.len());
            for t in lows {
                let h = t.sys.lat_deg.signum();
                assert_eq!(t.v_m_s.signum(), h * sign, "{}", t.sys.id);
                let (_, lo0) = t.at(t.sys.born);
                let (_, lo1) = t.at(t.sys.born + 0.5);
                assert_eq!(
                    wrap(lo1 - lo0).signum(),
                    sign,
                    "{} travels the wrong way",
                    t.sys.id
                );
            }
        }
    }

    #[test]
    fn a_storm_moves_smoothly_between_its_track_points() {
        // RC2: a storm's place jumped every six hours (formations `position_at` took the last point).
        let b = crate::scenario::block();
        let c = crate::scenario::fixture("Earth");
        let date = crate::contract::Date { day: 200.5 };
        let p = b.prepare(&c, date);
        let sys = b.systems_at(&c, &p, date, &[]);
        let s = sys.iter().find(|s| s.kind == "cyclone").expect("a cyclone");
        let t0 = s.track[1][0];
        let steps: Vec<f64> = (0..=5)
            .map(|k| crate::formations::position_at(s, t0 + 0.05 * k as f64).1)
            .collect();
        for w in steps.windows(2) {
            let d = wrap(w[1] - w[0]);
            assert!(
                d.abs() > 1e-6 && (d - wrap(steps[1] - steps[0])).abs() < 1e-6,
                "{steps:?}"
            );
        }
    }
}
