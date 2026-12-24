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

/// A crater's lee, its sand trap and the sand its floor holds, held for a
/// tile (RB5): blocks `sse.surface.crater_lee`, `sse.surface.crater_sand_trap`
/// and `sse.surface.trapped_sand_share`. Each runs per sample, so none is
/// looked up by name there.
pub struct StreakLaws {
    lee: Option<sse_physics::Law>,
    trap: Option<sse_physics::Law>,
    sand: Option<sse_physics::Law>,
    /// How far a lee runs past the rim and to either side of its line, in
    /// rim radii: outside it the block answers exactly 1.
    lee_past: f64,
    lee_across: f64,
}

impl StreakLaws {
    /// The blocks in force; a missing one lays no marks of its kind.
    pub fn take() -> StreakLaws {
        let lee =
            |name: &str| sse_physics::setting("sse.surface.crater_lee", name).unwrap_or(f64::MAX);
        StreakLaws {
            lee: sse_physics::law("sse.surface.crater_lee").ok(),
            trap: sse_physics::law("sse.surface.crater_sand_trap").ok(),
            sand: sse_physics::law("sse.surface.trapped_sand_share").ok(),
            // The streak ends at `length` diameters. Across it, both of the
            // block's bells are exp(-n^2) of their own widths and the streak
            // is widest, a rim radius, where it starts: 6.2 widths out they
            // are under 3e-17, less than 1 can hold.
            lee_past: 2.0 * lee("length") * (1.0 + 1e-9),
            lee_across: (6.2 * lee("lee_width")).max(1.0 + 6.2 * lee("flank_width")),
        }
    }

    /// The sand lying on a crater's floor, 0 to 1, from how much of the place
    /// is floor and the air's lifting.
    pub fn sand_share(&self, floor: f64, lift: f64) -> f64 {
        self.sand
            .as_ref()
            .and_then(|l| l.run1(&[floor, lift]).ok())
            .unwrap_or(0.0)
    }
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

/// How far from its centre a crater's marks reach, in its own diameters.
/// Read once for a list of craters, never for each.
pub fn reach_diameters() -> f64 {
    0.5 + sse_physics::setting("sse.surface.crater_lee", "length").unwrap_or(0.0)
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

/// A crater standing in its wind, worked out once for a tile: its middle, the
/// ways downwind and north along the ground there, its rim's radius and how
/// fresh it is.
#[derive(Clone, Copy, Debug)]
pub struct InWind {
    dir: [f64; 3],
    east: [f64; 3],
    north: [f64; 3],
    /// 1 where the wind blows toward the east, else -1.
    way: f64,
    rim_km: f64,
    fresh: f64,
}

impl InWind {
    /// `c` in a wind that blows toward the east where `toward_east(lat_rad)`
    /// says so, else toward the west; None for a crater that lays no marks.
    ///
    /// plumbing: the compass directions at a crater, geometry only; the lee and the sand trap are blocks.
    pub fn of(c: &Crater, toward_east: impl Fn(f64) -> bool) -> Option<InWind> {
        if c.ghost || c.d_km <= 0.0 {
            return None;
        }
        // The crater's local east and north; the wind's way along them.
        let e = cross([0.0, 0.0, 1.0], c.dir);
        let el = m::sqrt(dot(e, e));
        let east = if el > 1e-9 {
            [e[0] / el, e[1] / el, e[2] / el]
        } else {
            [1.0, 0.0, 0.0]
        };
        let lat = m::asin(c.dir[2].clamp(-1.0, 1.0));
        Some(InWind {
            dir: c.dir,
            east,
            north: cross(c.dir, east),
            way: if toward_east(lat) { 1.0 } else { -1.0 },
            rim_km: 0.5 * c.d_km,
            fresh: c.fresh.clamp(0.0, 1.0),
        })
    }
}

/// The marks every crater lays at the places `at` of a world of `radius_km`.
/// `near` gives each crater with the places it may reach. A crater's laws run
/// down all its places at once: a tile asks them millions of times.
pub fn over<'c, P: Iterator<Item = usize>>(
    laws: &StreakLaws,
    near: impl Iterator<Item = (&'c InWind, P)>,
    at: &[[f64; 3]],
    radius_km: f64,
) -> Vec<WindMarks> {
    let mut out = vec![WindMarks::default(); at.len()];
    let (mut floor, mut lee) = (Asked::default(), Asked::default());
    for (c, places) in near {
        floor.clear();
        lee.clear();
        let r = c.rim_km;
        for k in places {
            let v = at[k];
            if dot(c.dir, v) <= 0.0 {
                continue;
            }
            // Distances on the tangent plane, km: downwind and across.
            let x = c.way * dot(v, c.east) * radius_km;
            // Upwind of the floor nothing is marked.
            if x <= -2.0 * r {
                continue;
            }
            let y = dot(v, c.north) * radius_km;
            // The floor, offset downwind where the sand piles, lies within the
            // rim; the lee starts at the rim. Neither reaches the rest.
            if x.abs() < 2.0 * r && y.abs() < r {
                floor.push(k, x, y);
            }
            if x >= r && x - r <= laws.lee_past * r && y.abs() <= laws.lee_across * r {
                lee.push(k, x, y);
            }
        }
        floor.answer(laws.trap.as_ref(), c, 0.0, |k, f| {
            out[k].floor = out[k].floor.max(f);
        });
        lee.answer(laws.lee.as_ref(), c, 1.0, |k, w| out[k].wind *= w);
    }
    out
}

/// The places one crater asks a law about, and how they lie in its wind.
#[derive(Default)]
struct Asked {
    places: Vec<usize>,
    x: Vec<f64>,
    y: Vec<f64>,
    said: Vec<f64>,
}

impl Asked {
    fn clear(&mut self) {
        self.places.clear();
        self.x.clear();
        self.y.clear();
    }

    fn push(&mut self, place: usize, x: f64, y: f64) {
        self.places.push(place);
        self.x.push(x);
        self.y.push(y);
    }

    /// The law's answer at each place; `or` where it refuses.
    fn answer(
        &mut self,
        law: Option<&sse_physics::Law>,
        c: &InWind,
        or: f64,
        mut lay: impl FnMut(usize, f64),
    ) {
        let Some(law) = law.filter(|_| !self.places.is_empty()) else {
            return;
        };
        let (r, fresh) = (c.rim_km, c.fresh);
        self.said.resize(self.places.len(), or);
        if law
            .run_many(&[&self.x, &self.y, &[r], &[fresh]], &mut self.said)
            .is_err()
        {
            for ((said, x), y) in self.said.iter_mut().zip(&self.x).zip(&self.y) {
                *said = law.run1(&[*x, *y, r, fresh]).unwrap_or(or);
            }
        }
        for (k, said) in self.places.iter().zip(&self.said) {
            lay(*k, *said);
        }
    }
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

    /// The marks one crater lays at one place.
    fn at(c: &InWind, v: [f64; 3], rk: f64) -> WindMarks {
        over(&StreakLaws::take(), std::iter::once((c, 0..1)), &[v], rk)[0]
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
        let stands = InWind::of(&c, east).unwrap();
        let m_ = |x: f64, y: f64| at(&stands, at_km(x, y, rk), rk);
        // Just past the rim downwind the wind is sheltered; upwind it is not.
        assert!(m_(15.0, 0.0).wind < 0.7, "{:?}", m_(15.0, 0.0));
        assert_eq!(m_(-15.0, 0.0).wind, 1.0);
        // On the lee's flank the vortices raise it.
        assert!(m_(15.0, 9.5).wind > 1.1, "{:?}", m_(15.0, 9.5));
        // The streak ends a few diameters out.
        assert_eq!(m_(10.0 + 4.0 * 20.0 + 1.0, 0.0).wind, 1.0);
        // The wind the other way turns the streak round.
        let west = at(
            &InWind::of(&c, |_| false).unwrap(),
            at_km(-15.0, 0.0, rk),
            rk,
        );
        assert!(west.wind < 0.7);
    }

    #[test]
    fn sand_lies_on_the_floors_downwind_side() {
        let c = crater(20.0);
        let rk = 3389.5;
        let f = |x: f64| at(&InWind::of(&c, |_| true).unwrap(), at_km(x, 0.0, rk), rk).floor;
        assert!(f(2.5) > 0.9, "{}", f(2.5));
        assert!(f(2.5) > f(-2.5));
        assert_eq!(f(9.0), 0.0);
    }

    /// The laws are not asked where they answer 1: the same bits as asking.
    #[test]
    fn a_lee_ends_where_its_block_says_so() {
        let laws = StreakLaws::take();
        let law = laws.lee.as_ref().expect("the lee block");
        for r in [0.7, 10.0, 143.0] {
            let (mut left, mut kept) = (0, 0);
            for i in 0..200 {
                for j in 0..200 {
                    let (x, y) = (r * (1.0 + 0.05 * i as f64), r * (0.05 * j as f64 - 5.0));
                    let inside = x - r <= laws.lee_past * r && y.abs() <= laws.lee_across * r;
                    if inside {
                        kept += 1;
                    } else {
                        left += 1;
                        assert_eq!(law.run1(&[x, y, r, 1.0]).unwrap(), 1.0, "{x} {y} {r}");
                    }
                }
            }
            assert!(left > 5000 && kept > 5000, "{left} {kept}");
        }
    }
}
