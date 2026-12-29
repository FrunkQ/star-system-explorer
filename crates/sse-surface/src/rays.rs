//! PQ9 (SW1 part 2): the rays of young craters. Past a crater's continuous
//! ejecta (2.2 crater radii, which [`crate::atlas`] already counts as freshly
//! opened ground) its ejecta fly on in narrow rays, laying fresh soil over
//! old, mature ground far beyond the rim (Tycho's reach about 1,500 km). How
//! much lands falls with distance as the ejecta thickness does (McGetchin et
//! al. 1973: T = 0.14 R^0.74 (r/R)^-3 metres, R the rim radius in metres),
//! concentrated into the rays' share of the bearings. Where it lands thicker
//! than the soil the eye sees mixes, the ray's fresh soil shows; thinner, it
//! is gardened into the old soil and the share showing falls off as
//! 1 − e^(−T/δ). The fresh soil then matures with the crater's age (SW1), so
//! a ray fades by itself: only craters young enough for their soil to still
//! look fresher than the mature ground around them are counted at all, and on
//! worlds where nothing weathers the ground (any air) none are.
//!
//! The laws are blocks (RB5, [`RayLaws`]); this file lays the arms out and
//! reads them. The stand-ins (the rays' share of the bearings, the soil depth
//! that hides a thin deposit, the number of rays) are in the fudge register.

use crate::impacts::Crater;
use sse_core::math as m;

/// Fewest and most rays a crater throws (keyed per crater). A stand-in in the
/// fudge register (`pq9-ray-count`).
pub const RAY_ARMS: (u32, u32) = (6, 18);
/// A crater's rays are counted only while their soil reflects at least this
/// many times what fully mature ground does at 550 nm (under 2% brighter is
/// lost in the ground's own variation; older rays have faded).
pub const FRESHER_THAN_MATURE: f64 = 1.02;
/// Continuous ejecta reach, crater diameters from the centre (as
/// `crater_reach` and the youngest-crater rule count it).
pub const BLANKET_DIAMETERS: f64 = 1.1;
/// A ray is a braid of filaments, the chains of secondary craters its
/// blocks dig (Shoemaker 1962; Oberbeck 1975), each about this many rim
/// radii across and so the same width however far the arm has fanned out.
/// The arm's soil is gathered into them, conserving its mean. A stand-in in
/// the fudge register (`pq9-ray-filaments`).
pub const FILAMENT_RIMS: f64 = 0.2;

/// One young crater's rays, ready to sample.
#[derive(Clone, Debug)]
pub struct Rays {
    pub dir: [f64; 3],
    frame: ([f64; 3], [f64; 3]),
    /// Cosine of the continuous ejecta edge's arc.
    blanket_cos: f64,
    /// Ejecta thickness at the rim, m.
    t_rim_m: f64,
    /// Old soil hidden by 1 − 1/e under this much of a ray's mean, m.
    hide_m: f64,
    cover: std::sync::Arc<sse_physics::Law>,
    /// x² past which an arm's exp(−x²) is too little to draw.
    arm_cut: f64,
    /// The cosine past which the rays lay too little to show.
    pub reach_cos: f64,
    /// Rim radius, m.
    rim_m: f64,
    /// Bearings (radians from the frame's east), half-widths (radians) and
    /// the phase of each arm's filaments (radians).
    arms: Vec<(f64, f64, f64)>,
    pub formed_myr: f64,
    /// Reflectance factors (650, 550, 450 nm) of the ray's soil today.
    pub factors: [f64; 3],
}

/// The rays' laws held once for a tile (RB5): blocks `sse.surface.crater_rays`
/// (thickness at the rim, reach, how much soil hides the old, the share of the
/// bearings) and `sse.surface.ray_cover` (the fresh soil showing at a
/// distance).
#[derive(Clone, Debug)]
pub struct RayLaws {
    crater: std::sync::Arc<sse_physics::Law>,
    cover: std::sync::Arc<sse_physics::Law>,
}

/// What `sse.surface.crater_rays` says of one crater.
struct Splash {
    t_rim_m: f64,
    reach_m: f64,
    hide_m: f64,
    share: f64,
    cut: f64,
}

impl RayLaws {
    /// The blocks in force; None where the physics in force has none (then no
    /// crater throws rays).
    pub fn take() -> Option<RayLaws> {
        let held = |id: &str| sse_physics::law(id).ok().map(std::sync::Arc::new);
        Some(RayLaws {
            crater: held("sse.surface.crater_rays")?,
            cover: held("sse.surface.ray_cover")?,
        })
    }

    fn ejecta_of(&self, rim_m: f64) -> Option<Splash> {
        let mut o = [0.0; 5];
        self.crater.run_into(&[rim_m], &mut o).ok()?;
        let [t_rim_m, reach_m, hide_m, share, cut] = o;
        Some(Splash {
            t_rim_m,
            reach_m,
            hide_m,
            share,
            cut,
        })
    }
}

fn mix(mut x: u64) -> u64 {
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

fn unit(seed: u64, i: u64) -> f64 {
    (mix(seed ^ mix(i.wrapping_add(0x9e37_79b9_7f4a_7c15))) >> 11) as f64 / (1u64 << 53) as f64
}

impl Rays {
    /// The rays of `c` on a world of `radius_km`, their soil's factors today.
    /// None when they reach no farther than the continuous ejecta.
    // plumbing: lays a crater's rays out at random bearings; how far and
    // how thick is the ray blocks'.
    pub fn of(laws: &RayLaws, c: &Crater, radius_km: f64, factors: [f64; 3]) -> Option<Rays> {
        let rim_m = 0.5 * c.d_km * 1000.0;
        let blanket_m = BLANKET_DIAMETERS * c.d_km * 1000.0;
        let k = laws.ejecta_of(rim_m)?;
        if k.reach_m <= blanket_m {
            return None;
        }
        let r_m = radius_km * 1000.0;
        let seed = mix(crate::place_hash::fnv1a32(&c.id) as u64);
        let (lo, hi) = RAY_ARMS;
        let n = lo + (unit(seed, 0) * (hi - lo + 1) as f64) as u32;
        let n = n.min(hi);
        // Each arm a Gaussian in bearing; together they take the rays' share
        // of the circle: n w √π = share × 2π, varied ±50% per arm.
        let w = k.share * 2.0 * m::PI / (n as f64 * m::sqrt(m::PI));
        let arms = (0..n as u64)
            .map(|i| {
                (
                    2.0 * m::PI * unit(seed, 1 + 2 * i),
                    w * (0.5 + unit(seed, 2 + 2 * i)),
                    2.0 * m::PI * unit(seed, 1 + 2 * (hi as u64 + i)),
                )
            })
            .collect();
        Some(Rays {
            dir: c.dir,
            frame: crate::impacts::vent_frame(c.dir),
            blanket_cos: m::cos(blanket_m / r_m),
            t_rim_m: k.t_rim_m,
            hide_m: k.hide_m,
            cover: laws.cover.clone(),
            arm_cut: k.cut,
            reach_cos: m::cos((k.reach_m / r_m).min(m::PI)),
            rim_m,
            arms,
            formed_myr: c.formed_myr,
            factors,
        })
    }

    /// The share of the ground at `v` under this crater's ray soil, 0 to 1
    /// (0 inside the continuous ejecta, which counts as opened ground), as a
    /// sample `spacing_m` across sees it: filaments finer than the sample
    /// are averaged over it (a box filter), so coarse levels show the arm's
    /// mean and never alias the braid.
    pub fn share(&self, v: [f64; 3], radius_km: f64, spacing_m: f64) -> f64 {
        let cd = crate::sketch::dot(self.dir, v);
        if cd < self.reach_cos || cd >= self.blanket_cos {
            return 0.0;
        }
        let (e, n) = self.frame;
        let az = m::atan2(crate::sketch::dot(v, n), crate::sketch::dot(v, e));
        // The nearest arm in units of its half-width: exp(−x²) is largest
        // there, so one exponential serves (exactly the max over arms).
        let mut best = (f64::INFINITY, 0.0, 0.0);
        for &(a, w, ph) in &self.arms {
            let mut d = az - a;
            d -= 2.0 * m::PI * m::round(d / (2.0 * m::PI));
            let x = d / w;
            if x * x < best.0 {
                best = (x * x, d, ph);
            }
        }
        let (x2, d, ph) = best;
        if x2 > self.arm_cut {
            return 0.0;
        }
        let ang = m::acos(cd.clamp(-1.0, 1.0));
        let r = ang * radius_km * 1000.0;
        let cover = self
            .cover
            .run1(&[self.t_rim_m, self.rim_m / r, self.hide_m])
            .unwrap_or(0.0);
        // Across the arm, its soil lies in filaments of fixed width: the
        // distance off the arm's line over the filament spacing.
        let across = d * m::sin(ang) * radius_km * 1000.0;
        let p = FILAMENT_RIMS * self.rim_m;
        let z = m::PI * spacing_m.max(0.0) / p;
        let seen = if z < 1e-9 {
            1.0
        } else {
            (m::sin(z) / z).max(0.0)
        };
        let seen = if z >= m::PI { 0.0 } else { seen };
        let braid = 1.0 + seen * m::cos(2.0 * m::PI * across / p + ph);
        (braid * m::exp(-x2) * cover).min(1.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rays_reach_past_the_blanket_and_fall_off() {
        // Tycho: 85 km across. Its rays run far past its blanket (about 39
        // rim radii here; the real ones are traced to about 35).
        let rim = 42_500.0;
        let laws = RayLaws::take().expect("the ray blocks");
        let ray_reach_m = |rim: f64| laws.ejecta_of(rim).expect("a crater").reach_m;
        let ray_cover = |rim: f64, r: f64| {
            let k = laws.ejecta_of(rim).expect("a crater");
            laws.cover.run1(&[k.t_rim_m, rim / r, k.hide_m]).unwrap()
        };
        let reach = ray_reach_m(rim);
        assert!(reach > 10.0 * rim && reach < 40.0 * rim, "{reach}");
        assert!(ray_cover(rim, 3.0 * rim) > 0.9);
        assert!(ray_cover(rim, 10.0 * rim) > ray_cover(rim, 15.0 * rim));
        assert!((ray_cover(rim, reach) - 0.02).abs() < 1e-9);
        // A 1 km crater throws rays only a few kilometres: relative reach
        // grows slowly with size (R^0.25).
        let small = ray_reach_m(500.0);
        assert!(small > 2.2 * 500.0 && small < 20.0 * 500.0, "{small}");
    }

    #[test]
    fn a_crater_s_rays_take_their_share_of_the_bearings() {
        let c = Crater {
            id: "crater:test".into(),
            dir: [0.0, 0.0, 1.0],
            lat_deg: 90.0,
            lon_deg: 0.0,
            d_km: 85.0,
            shape: "central-peak".into(),
            depth_m: 0.0,
            rim_m: 0.0,
            peak_m: 0.0,
            formed_myr: 4400.0,
            fresh: 1.0,
            ghost: false,
            flooded: false,
            cause: String::new(),
        };
        let r = Rays::of(
            &RayLaws::take().expect("the ray blocks"),
            &c,
            1737.4,
            [1.0; 3],
        )
        .expect("rays");
        // Walk a circle at 8 crater radii: some bearings are in a ray, most
        // are not, and the mean share is near the ray share times the cover.
        let ang = 8.0 * 42.5 / 1737.4;
        let (e, n) = r.frame;
        let k = 3600;
        let shares: Vec<f64> = (0..k)
            .map(|i| {
                let az = 2.0 * m::PI * i as f64 / k as f64;
                r.share(crate::impacts::along(c.dir, (e, n), ang, az), 1737.4, 0.0)
            })
            .collect();
        let lit = shares.iter().filter(|s| **s > 0.1).count() as f64 / k as f64;
        assert!(lit > 0.05 && lit < 0.6, "{lit}");
        assert!(shares.iter().any(|s| *s < 1e-6), "gaps between rays");
        // Inside the blanket the rays add nothing (it is opened ground).
        let inner = crate::impacts::along(c.dir, (e, n), 1.5 * 42.5 / 1737.4, 0.0);
        assert_eq!(r.share(inner, 1737.4, 0.0), 0.0);
    }

    #[test]
    fn rays_are_filaments_that_keep_their_width() {
        let c = Crater {
            id: "crater:test".into(),
            dir: [0.0, 0.0, 1.0],
            lat_deg: 90.0,
            lon_deg: 0.0,
            d_km: 85.0,
            shape: "central-peak".into(),
            depth_m: 0.0,
            rim_m: 0.0,
            peak_m: 0.0,
            formed_myr: 4400.0,
            fresh: 1.0,
            ghost: false,
            flooded: false,
            cause: String::new(),
        };
        let r = Rays::of(
            &RayLaws::take().expect("the ray blocks"),
            &c,
            1737.4,
            [1.0; 3],
        )
        .expect("rays");
        let (e, n) = r.frame;
        // The mean width of the lit runs across the circle at a distance, km.
        let width = |rims: f64| {
            let ang = rims * 42.5 / 1737.4;
            let k = 20000;
            let lit: Vec<bool> = (0..k)
                .map(|i| {
                    let az = 2.0 * m::PI * i as f64 / k as f64;
                    let v = crate::impacts::along(c.dir, (e, n), ang, az);
                    r.share(v, 1737.4, 0.0) > 0.04
                })
                .collect();
            let runs = (0..k).filter(|&i| lit[i] && !lit[(i + k - 1) % k]).count();
            let on = lit.iter().filter(|x| **x).count();
            let circ = 2.0 * m::PI * m::sin(ang) * 1737.4;
            on as f64 / runs.max(1) as f64 / k as f64 * circ
        };
        // The arms fan out 2.5 times between 8 and 20 rim radii; the
        // filaments they are made of do not.
        let (near, far) = (width(8.0), width(20.0));
        assert!(
            far < 1.5 * near,
            "filaments keep their width: {near} {far} km"
        );
        assert!(near < 0.5 * 42.5, "filaments are narrow: {near} km");
    }
}
