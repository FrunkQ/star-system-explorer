//! Designed ground (MG16): the floor of a ringworld, the strip round the
//! middle of a spun Dyson sphere, the top of a Birch planet. Somebody built
//! it, so it is laid out for what it must do: seas to keep the air damp,
//! farms near the cities they feed, heavy industry where it troubles nobody,
//! wild country between. Two figures bend that: `varied`, from all farms to
//! mostly wild, and `natural`, from round seas on a grid to ragged coasts.
//!
//! The ground is one stretch, repeated all the way round, as it would be
//! built. How much there is of each thing is exact: every cell gets a score
//! for a use, and the best cells are taken until the share is met. What the
//! climate is like in each belt is a flow of blocks (`built.ground`); what
//! grows there is the life code's to say.

use serde::{Deserialize, Serialize};
use sse_core::draw::mix64;
use sse_core::math as m;
use sse_core::order::Order as _;

/// Cells along a stretch and across the ground.
pub const LONG: usize = 1024;
pub const WIDE: usize = 128;
/// A stretch is this many times as long as the ground is wide.
pub const STRETCH: usize = 8;
/// Belts of climate from the middle to an edge.
pub const BELTS: usize = 6;

/// base-ships `built_forms.ground`: what designed ground is made to.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GroundRules {
    #[serde(default)]
    pub about: String,
    /// Share of the light sent back, and of the ground's heat its air holds.
    pub sends_back: f64,
    pub air_holds: f64,
    /// Air at the bottom, Pa; one molecule of it, kg; heat to warm it, J/kg/K;
    /// how fast it cools with height, over dry air's own rate.
    pub air_pa: f64,
    pub air_molecule_kg: f64,
    pub air_heat: f64,
    pub lapse_share: f64,
    /// Where the air is thinner than this share nobody lives.
    pub lives_to: f64,
    /// How deep the seas are on average, m.
    pub sea_deep_m: f64,
    /// How much less light the edges get than the middle, laid out for the
    /// most varied life.
    pub edge_dim: f64,
    /// Shares of the land, from the most efficient to the most varied.
    pub farm: [f64; 2],
    pub city: [f64; 2],
    pub industry: [f64; 2],
    /// Shares of the wild land that are wet and dry, the same way.
    pub wet: [f64; 2],
    pub dry: [f64; 2],
    /// How wet each is: water used over what the warmth could use.
    pub damp: Damp,
    /// Share of the light that gets down through its air and cloud; of a crop
    /// that is eaten; energy in food, J per kg of carbon; what one person
    /// eats, W.
    pub gets_through: f64,
    pub eaten: f64,
    pub food_j_kg: f64,
    pub person_w: f64,
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Damp {
    pub farm: f64,
    pub wet: f64,
    pub mid: f64,
    pub dry: f64,
}

/// What a cell of designed ground is for. Its number is its place here.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Use {
    Sea,
    City,
    Industry,
    Farm,
    Wet,
    Mid,
    Dry,
}

pub const USES: [Use; 7] = [
    Use::Sea,
    Use::City,
    Use::Industry,
    Use::Farm,
    Use::Wet,
    Use::Mid,
    Use::Dry,
];

/// How the ground lies.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Lie {
    /// The floor of a ring, walls at its edges.
    Ring,
    /// Round the middle of a spun sphere, rising to each side.
    Strip,
    /// All over a ball.
    Ball,
}

/// One belt of climate: this far from the middle toward an edge.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Belt {
    pub from: f64,
    pub to: f64,
    /// Share of all the ground.
    pub share: f64,
    pub light_w_m2: f64,
    pub height_m: f64,
    pub t_k: f64,
    /// Its air's pressure over that at the bottom.
    pub air: f64,
}

/// Designed ground, worked out.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Ground {
    pub lie: Lie,
    /// Across it and once round, m; how much there is, m².
    pub wide_m: f64,
    pub round_m: f64,
    pub area_m2: f64,
    /// How many stretches go round it.
    pub stretches: f64,
    pub gravity_m_s2: f64,
    pub belts: Vec<Belt>,
    /// Share of all the ground that is each use, by its number.
    pub shares: [f64; 7],
    pub natural: f64,
    /// Industry kept off the ground, over what is on it.
    pub outside: f64,
    pub roll: u64,
    /// How fast the pressure falls with height, m.
    pub thins_m: f64,
    pub air_kg: f64,
    pub sea_kg: f64,
    /// What is wrong with it as a place to live, in words.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub says: Vec<String>,
}

/// How much of what is wanted, set by `varied` between two ends.
// plumbing: a straight line between two figures of the pack
fn between(e: [f64; 2], varied: f64) -> f64 {
    e[0] + (e[1] - e[0]) * varied.clamp(0.0, 1.0)
}

/// Share of all the ground each use gets, and the industry kept off it.
// plumbing: shares of a whole, from the pack's figures
pub fn shares(r: &GroundRules, sea: f64, varied: f64, outside: f64) -> ([f64; 7], f64) {
    let sea = sea.clamp(0.0, 1.0);
    let land = 1.0 - sea;
    let works = between(r.industry, varied);
    let off = works * outside.clamp(0.0, 1.0);
    let (farm, city) = (between(r.farm, varied), between(r.city, varied));
    let wild = (1.0 - farm - city - (works - off)).max(0.0);
    let (wet, dry) = (between(r.wet, varied), between(r.dry, varied));
    (
        [
            sea,
            land * city,
            land * (works - off),
            land * farm,
            land * wild * wet,
            land * wild * (1.0 - wet - dry).max(0.0),
            land * wild * dry,
        ],
        land * off,
    )
}

/// Share of all the ground in a belt.
// plumbing: a ball has less ground toward its poles, the rest is even
pub fn belt_share(lie: Lie, from: f64, to: f64) -> f64 {
    let half = sse_core::math::PI / 2.0;
    match lie {
        Lie::Ball => m::sin(to * half) - m::sin(from * half),
        _ => to - from,
    }
}

fn drawn(key: u64, a: i64, b: i64) -> f64 {
    let h = mix64(
        key ^ mix64((a as u64).wrapping_add(0x9e37_79b9_7f4a_7c15) ^ mix64((b as u64) ^ 0x51ed)),
    );
    (h >> 11) as f64 / (1u64 << 53) as f64
}

fn smooth(t: f64) -> f64 {
    t * t * (3.0 - 2.0 * t)
}

/// Smooth noise from 0 to 1, `per` lattice steps to the ground's width, the
/// same at both ends of the stretch.
// plumbing: value noise on a lattice that closes on itself, for a drawing
fn noise(key: u64, per: i64, x: f64, y: f64) -> f64 {
    let (x, y) = (x * per as f64, y * per as f64);
    let (i, j) = (m::floor(x), m::floor(y));
    let (s, t) = (smooth(x - i), smooth(y - j));
    let (i, j, all) = (i as i64, j as i64, per * STRETCH as i64);
    let at = |a: i64, b: i64| drawn(key ^ per as u64, a.rem_euclid(all), b);
    let low = at(i, j) + (at(i + 1, j) - at(i, j)) * s;
    let high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s;
    low + (high - low) * t
}

// plumbing: noise laid over finer noise, for a drawing
fn rough(key: u64, per: i64, x: f64, y: f64) -> f64 {
    let (mut sum, mut all, mut tall, mut per) = (0.0, 0.0, 1.0, per);
    for k in 0..5 {
        sum += tall * noise(key.wrapping_add(k), per, x, y);
        all += tall;
        tall *= 0.55;
        per *= 2;
    }
    sum / all
}

/// How far to the nearest of the points of a lattice, `per` to the ground's
/// width, each drawn up to `off` of a step from its place; and which it is.
// plumbing: distances on a lattice that closes on itself, for a drawing
fn nearest(key: u64, per: i64, off: f64, x: f64, y: f64) -> (f64, u64) {
    let (x, y) = (x * per as f64, y * per as f64);
    let (i, j) = (m::floor(x) as i64, m::floor(y) as i64);
    let all = per * STRETCH as i64;
    let mut best = (f64::INFINITY, 0);
    for b in j - 1..=j + 1 {
        for a in i - 1..=i + 1 {
            let k = a.rem_euclid(all);
            // Every other row stands half a step along, as tiles do.
            let row = 0.25 + 0.5 * b.rem_euclid(2) as f64;
            let px = a as f64 + row + off * (drawn(key, k, b) - 0.5);
            let py = b as f64 + 0.5 + off * (drawn(key ^ 0xb0b, k, b) - 0.5);
            let d = m::sqrt((px - x) * (px - x) + (py - y) * (py - y)) / per as f64;
            if d < best.0 {
                best = (d, mix64(key ^ ((k as u64) << 20) ^ (b + 8) as u64));
            }
        }
    }
    best
}

/// How far each cell is from the nearest one of `from`, in the ground's own
/// widths, going round the end of the stretch.
// plumbing: a distance map swept over a grid, for a drawing
fn away(from: &[bool]) -> Vec<f64> {
    let (n, w) = (LONG, WIDE);
    let far = 1e9;
    let mut d: Vec<f64> = from.iter().map(|s| if *s { 0.0 } else { far }).collect();
    let (side, slant) = (1.0, m::sqrt(2.0));
    for _ in 0..2 {
        for y in 0..w {
            for x in 0..n {
                let l = (x + n - 1) % n;
                let mut v = d[y * n + x].min(d[y * n + l] + side);
                if y > 0 {
                    let r = (x + 1) % n;
                    let up = (y - 1) * n;
                    v = v
                        .min(d[up + x] + side)
                        .min(d[up + l] + slant)
                        .min(d[up + r] + slant);
                }
                d[y * n + x] = v;
            }
        }
        for y in (0..w).rev() {
            for x in (0..n).rev() {
                let r = (x + 1) % n;
                let mut v = d[y * n + x].min(d[y * n + r] + side);
                if y + 1 < w {
                    let l = (x + n - 1) % n;
                    let dn = (y + 1) * n;
                    v = v
                        .min(d[dn + x] + side)
                        .min(d[dn + l] + slant)
                        .min(d[dn + r] + slant);
                }
                d[y * n + x] = v;
            }
        }
    }
    for v in &mut d {
        *v /= w as f64;
    }
    d
}

impl Ground {
    /// What each cell of a stretch is for: `belt * 7 + use`, rows from one
    /// edge to the other, `LONG` cells a row.
    // plumbing: puts the shares in places; it moves no figure
    pub fn map(&self) -> Vec<u8> {
        let (n, w) = (LONG, WIDE);
        let key = mix64(self.roll ^ 0x6d67_3135);
        let nat = self.natural.clamp(0.0, 1.0);
        let spot = |c: usize| {
            let (x, y) = (c % n, c / n);
            ((x as f64 + 0.5) / w as f64, (y as f64 + 0.5) / w as f64)
        };
        let edge = |c: usize| (2.0 * spot(c).1 - 1.0).abs();
        // A ball's rows toward its poles hold less ground.
        let holds: Vec<f64> = (0..w)
            .map(|y| {
                let (a, b) = (y as f64 / w as f64, (y + 1) as f64 / w as f64);
                match self.lie {
                    Lie::Ball => {
                        let s = |v: f64| m::sin((2.0 * v - 1.0) * sse_core::math::PI / 2.0);
                        (s(b) - s(a)) / 2.0 / n as f64
                    }
                    _ => (b - a) / n as f64,
                }
            })
            .collect();
        let mut used: Vec<Option<Use>> = vec![None; n * w];
        // The best-scored free cells become `what`, until its share is met.
        let take = |used: &mut Vec<Option<Use>>, what: Use, score: &dyn Fn(usize) -> f64| {
            let want = self.shares[what as usize];
            let mut free: Vec<(f64, usize)> = (0..n * w)
                .filter(|c| used[*c].is_none())
                .map(|c| (score(c), c))
                .collect();
            free.order_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
            let mut got = 0.0;
            for (_, c) in free {
                let h = holds[c / n];
                if got + h / 2.0 > want {
                    break;
                }
                got += h;
                used[c] = Some(what);
            }
        };
        // Seas: round ones on a lattice where it is all design, any shape
        // where it is made to look grown. The edges stay dry.
        take(&mut used, Use::Sea, &|c| {
            let (x, y) = spot(c);
            let (d, _) = nearest(key, 2, 0.35 * nat, x, y);
            let r = rough(key ^ 0x5ea, 2, x, y);
            let shore = 0.15 * smooth(((edge(c) - 0.85) / 0.15).clamp(0.0, 1.0));
            (1.0 - nat) * (1.0 - 2.0 * d) + nat * (1.6 * r - 0.3 * d) - shore
        });
        let sea: Vec<bool> = used.iter().map(|u| *u == Some(Use::Sea)).collect();
        let shore = away(&sea);
        // Cities on the coast, a few big and many small.
        take(&mut used, Use::City, &|c| {
            let (x, y) = spot(c);
            let (d, who) = nearest(key ^ 0xc17, 6, 0.4 + 0.5 * nat, x, y);
            let big = drawn(who, 0, 0);
            0.12 * big * big * big - d - 0.5 * shore[c].min(0.4)
                + 0.03 * nat * rough(key ^ 0x99, 16, x, y)
        });
        let city: Vec<bool> = used.iter().map(|u| *u == Some(Use::City)).collect();
        let town = away(&city);
        // Works by the walls, or up the sides where the air is thin.
        take(&mut used, Use::Industry, &|c| {
            let (x, y) = spot(c);
            let (_, who) = nearest(key ^ 0xfac, 12, 0.5 * nat, x, y);
            edge(c) + 0.25 * drawn(who, 0, 0) - 0.1 * town[c].min(1.0)
        });
        // Farms in blocks round the cities, thinning toward the edges.
        take(&mut used, Use::Farm, &|c| {
            let (x, y) = spot(c);
            let (_, who) = nearest(key ^ 0xfa2, 10, 0.3 + 0.7 * nat, x, y);
            let block = drawn(who, 0, 0);
            let soft = rough(key ^ 0xf00d, 4, x, y);
            0.35 * ((1.0 - nat) * block + nat * soft)
                - 0.6 * town[c].min(1.0)
                - 0.25 * edge(c) * edge(c)
        });
        // What is left is wild: wet by the sea, dry far from it.
        let damp = |c: usize| {
            let (x, y) = spot(c);
            0.5 * rough(key ^ 0xda, 3, x, y) - shore[c].min(1.0)
        };
        take(&mut used, Use::Wet, &damp);
        take(&mut used, Use::Dry, &|c| -damp(c));
        (0..n * w)
            .map(|c| {
                let belt = ((edge(c) * BELTS as f64) as usize).min(BELTS - 1);
                (belt * USES.len()) as u8 + used[c].unwrap_or(Use::Mid) as u8
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ground(lie: Lie, shares: [f64; 7], natural: f64, roll: u64) -> Ground {
        Ground {
            lie,
            wide_m: 1.6e9,
            round_m: 9.4e11,
            area_m2: 1.5e21,
            stretches: 73.0,
            gravity_m_s2: 9.8,
            belts: vec![],
            shares,
            natural,
            outside: 0.0,
            roll,
            thins_m: 8.7e3,
            air_kg: 0.0,
            sea_kg: 0.0,
            says: vec![],
        }
    }

    /// Each use covers its share of the ground, not of the picture: on a ball
    /// a row by the pole counts for less.
    #[test]
    fn the_map_holds_the_shares_it_was_given() {
        let s = [0.35, 0.02, 0.03, 0.2, 0.15, 0.17, 0.08];
        for (lie, nat) in [(Lie::Ring, 0.0), (Lie::Strip, 0.6), (Lie::Ball, 1.0)] {
            let g = ground(lie, s, nat, 7);
            let map = g.map();
            assert_eq!(map.len(), LONG * WIDE);
            let mut got = [0.0; 7];
            for (i, z) in map.iter().enumerate() {
                let y = (i / LONG) as f64;
                let part = match lie {
                    Lie::Ball => {
                        let at = |v: f64| m::cos(v / WIDE as f64 * m::PI);
                        (at(y) - at(y + 1.0)) / 2.0 / LONG as f64
                    }
                    _ => 1.0 / (LONG * WIDE) as f64,
                };
                got[*z as usize % 7] += part;
                let belt = *z as usize / 7;
                let edge = (2.0 * (y + 0.5) / WIDE as f64 - 1.0).abs();
                assert_eq!(belt, (edge * 6.0) as usize);
            }
            for (a, b) in got.iter().zip(s) {
                assert!((a - b).abs() < 2e-4, "{lie:?}: {got:?} for {s:?}");
            }
        }
    }

    #[test]
    fn a_roll_changes_the_map_and_the_same_roll_does_not() {
        let s = [0.4, 0.02, 0.02, 0.2, 0.12, 0.16, 0.08];
        let a = ground(Lie::Ring, s, 0.5, 1).map();
        assert_eq!(a, ground(Lie::Ring, s, 0.5, 1).map());
        let b = ground(Lie::Ring, s, 0.5, 2).map();
        let moved = a.iter().zip(&b).filter(|(x, y)| x != y).count();
        assert!(moved * 3 > a.len(), "{moved} of {} cells", a.len());
    }

    #[test]
    fn industry_kept_off_the_ground_leaves_more_of_it_wild() {
        let r: GroundRules = serde_json::from_str(
            r#"{"sends_back":0.3,"air_holds":0.78,"air_pa":101325,"air_molecule_kg":4.81e-26,"air_heat":1005,"lapse_share":0.66,
            "lives_to":0.5,"sea_deep_m":500,"edge_dim":0.5,"farm":[0.6,0.1],"city":[0.05,0.015],"industry":[0.12,0.04],
            "wet":[0.3,0.4],"dry":[0.1,0.2],"damp":{"farm":0.95,"wet":0.95,"mid":0.6,"dry":0.12},"gets_through":0.75,"eaten":0.3,
            "food_j_kg":3.9e7,"person_w":140}"#,
        )
        .unwrap();
        let (on, none) = shares(&r, 0.3, 0.5, 0.0);
        let (off, all) = shares(&r, 0.3, 0.5, 1.0);
        assert_eq!(none, 0.0);
        assert!((all - 0.7 * 0.08).abs() < 1e-12 && off[2] == 0.0);
        for s in [on, off] {
            assert!((s.iter().sum::<f64>() - 1.0).abs() < 1e-12, "{s:?}");
        }
        assert!(off[5] > on[5]);
    }
}
