//! L5: marks the wind makes round craters, below the climate grid's spacing.
//!
//! Where a world's air lifts dust (PQ19's mantle, `cover.rs dust_mantle_grid`)
//! a crater stands in the wind. Behind its rim the near-ground wind is
//! sheltered, so dust settles in its lee; on the flanks of that lee the
//! horseshoe vortices shed round the rim scour faster than the open plain
//! (Greeley et al. 1974, wind tunnel; Thomas et al. 1981 classify Mars's
//! bright depositional and dark erosional streaks this way). And sand the
//! wind moves along the ground is caught on crater floors it cannot climb
//! out of, mostly on the floor's downwind side, as the dark dune fields seen
//! in most craters on Mars at 10 to 100 km (Hayward et al. 2007).
//!
//! Each crater's marks are a fact of its place, its size and the band's
//! prevailing wind, the same at every level that carries the crater. The
//! wind's factor feeds the mantle's own lifting (`Layers::dust_at`), so the
//! marks show only where the air's lifting is near the mantle's balance, as
//! on the real world: a bright lee in swept ground, a dark scour in mantled.

use crate::impacts::Crater;
use sse_core::math as m;

/// A crater's lee and sand trap held for a tile (RB5): blocks
/// `sse.surface.crater_lee` and `sse.surface.crater_sand_trap`.
pub struct StreakLaws {
    lee: Option<sse_physics::Law>,
    trap: Option<sse_physics::Law>,
}

impl StreakLaws {
    /// The blocks in force; a missing one lays no marks of its kind.
    pub fn take() -> StreakLaws {
        StreakLaws {
            lee: sse_physics::law("sse.surface.crater_lee").ok(),
            trap: sse_physics::law("sse.surface.crater_sand_trap").ok(),
        }
    }
}

/// The sand lying on a crater's floor, 0 to 1, from how much of the place is
/// floor and the air's lifting (block `sse.surface.trapped_sand_share`).
pub fn sand_share(floor: f64, lift: f64) -> f64 {
    sse_physics::run("sse.surface.trapped_sand_share", &[floor, lift]).map_or(0.0, |v| v[0])
}

/// What the craters round a place do to its wind and ground.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WindMarks {
    /// The near-ground wind as a share of the open plain's (1: none).
    pub wind: f64,
    /// How much of the place is a crater floor that traps moving sand, 0 to 1.
    pub floor: f64,
}

impl Default for WindMarks {
    fn default() -> Self {
        WindMarks {
            wind: 1.0,
            floor: 0.0,
        }
    }
}

/// How far from its centre a crater's marks reach, km.
pub fn reach_km(c: &Crater) -> f64 {
    reach_km_of(c.d_km)
}

/// How far from its centre a crater `d_km` across lays marks, km.
pub fn reach_km_of(d_km: f64) -> f64 {
    d_km * (0.5 + sse_physics::setting("sse.surface.crater_lee", "length").unwrap_or(0.0))
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// The marks the craters `near` lay at `v` on a world of `radius_km`, the
/// wind at each crater blowing toward the east where `toward_east(lat_rad)`
/// says so, else toward the west.
pub fn at<'c>(
    laws: &StreakLaws,
    near: impl Iterator<Item = &'c Crater>,
    v: [f64; 3],
    radius_km: f64,
    toward_east: impl Fn(f64) -> bool,
) -> WindMarks {
    let mut out = WindMarks::default();
    for c in near {
        if c.ghost || c.d_km <= 0.0 {
            continue;
        }
        let cd = dot(c.dir, v);
        if cd <= 0.0 {
            continue;
        }
        let r = 0.5 * c.d_km;
        // The crater's local east and north; the wind's way along them.
        let e = cross([0.0, 0.0, 1.0], c.dir);
        let el = m::sqrt(dot(e, e));
        let e = if el > 1e-9 {
            [e[0] / el, e[1] / el, e[2] / el]
        } else {
            [1.0, 0.0, 0.0]
        };
        let n = cross(c.dir, e);
        let lat = m::asin(c.dir[2].clamp(-1.0, 1.0));
        let s = if toward_east(lat) { 1.0 } else { -1.0 };
        // Distances on the tangent plane, km: downwind and across.
        let x = s * dot(v, e) * radius_km;
        let y = dot(v, n) * radius_km;
        let keep = c.fresh.clamp(0.0, 1.0);
        // The floor, offset downwind where the sand piles, lies within the
        // rim; the lee starts at the rim. Neither reaches the rest.
        if let Some(law) = laws
            .trap
            .as_ref()
            .filter(|_| x.abs() < 2.0 * r && y.abs() < r)
        {
            out.floor = out.floor.max(law.run1(&[x, y, r, keep]).unwrap_or(0.0));
        }
        if let Some(law) = laws.lee.as_ref().filter(|_| x >= r) {
            out.wind *= law.run1(&[x, y, r, keep]).unwrap_or(1.0);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn crater(d_km: f64) -> Crater {
        Crater {
            id: "crater:test".into(),
            dir: [1.0, 0.0, 0.0],
            lat_deg: 0.0,
            lon_deg: 0.0,
            d_km,
            shape: "central-peak".into(),
            depth_m: 2000.0,
            rim_m: 500.0,
            peak_m: 0.0,
            formed_myr: 4000.0,
            fresh: 1.0,
            ghost: false,
            flooded: false,
            cause: String::new(),
        }
    }

    /// A point `x` km east and `y` km north of the crater at (1, 0, 0).
    fn at_km(x: f64, y: f64, rk: f64) -> [f64; 3] {
        let (a, b) = (x / rk, y / rk);
        let l = m::sqrt(1.0 + a * a + b * b);
        [1.0 / l, a / l, b / l]
    }

    #[test]
    fn a_crater_shelters_its_lee_and_scours_its_flanks() {
        let c = crater(20.0);
        let rk = 3389.5;
        let east = |_: f64| true;
        let m_ = |x: f64, y: f64| {
            at(
                &StreakLaws::take(),
                std::iter::once(&c),
                at_km(x, y, rk),
                rk,
                east,
            )
        };
        // Just past the rim downwind the wind is sheltered; upwind it is not.
        assert!(m_(15.0, 0.0).wind < 0.7, "{:?}", m_(15.0, 0.0));
        assert_eq!(m_(-15.0, 0.0).wind, 1.0);
        // On the lee's flank the vortices raise it.
        assert!(m_(15.0, 9.5).wind > 1.1, "{:?}", m_(15.0, 9.5));
        // The streak ends a few diameters out.
        assert_eq!(m_(10.0 + 4.0 * 20.0 + 1.0, 0.0).wind, 1.0);
        // The wind the other way turns the streak round.
        let west = at(
            &StreakLaws::take(),
            std::iter::once(&c),
            at_km(-15.0, 0.0, rk),
            rk,
            |_| false,
        );
        assert!(west.wind < 0.7);
    }

    #[test]
    fn sand_lies_on_the_floors_downwind_side() {
        let c = crater(20.0);
        let rk = 3389.5;
        let f = |x: f64| {
            at(
                &StreakLaws::take(),
                std::iter::once(&c),
                at_km(x, 0.0, rk),
                rk,
                |_| true,
            )
            .floor
        };
        assert!(f(2.5) > 0.9, "{}", f(2.5));
        assert!(f(2.5) > f(-2.5));
        assert_eq!(f(9.0), 0.0);
    }
}
