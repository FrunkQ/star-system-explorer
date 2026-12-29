//! What a ship's jet and feet do to open ground (LB1): how deep the ground is
//! swept or dug under the engines, how wide, which stones are rolled away, and
//! how far the feet sink. Every law is a block (`sse.blast.*`), run moment by
//! moment over the last of the way down, or the first of the way up, on rings
//! of ground round the point under the engines. The figures come from the
//! ship's thrust and nozzles and the world's gravity, air and soil.
//!
//! The answer is one round dish and, where the jet breaks the ground, one round
//! pit: the shapes a worked ground keeps (`sse_record::groundworks`).

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_physics::Law;

/// Pack settings (`nav.blast`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BlastPack {
    /// Size of the finest dust that fills the gaps of loose ground, m.
    pub fine_grain_m: f64,
    /// Rings of ground worked out, and the widest over the first.
    pub rings: usize,
    pub ring_first_m: f64,
    pub ring_last_m: f64,
    /// Longest step in time, s.
    pub step_s: f64,
    /// Volume of a jet's pit over its width squared times its depth.
    pub pit_fill: f64,
    /// A mark shallower than this is not kept, m.
    pub least_depth_m: f64,
    /// Stones narrower than this are the ground's own grain, m: sweeping wider ones away is a mark by itself.
    pub least_stone_m: f64,
    /// How much of loose ground is solid and not gaps, 0 to 1 (its density over its grains' own).
    pub solid_share: f64,
}

/// The ship, as the blast sees it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Blaster {
    /// Width of one engine's mouth, m, and how many burn.
    pub exit_width_m: f64,
    #[serde(default = "one")]
    pub engines: u32,
    /// How far the engines stand from the middle, m.
    #[serde(default)]
    pub engine_ring_m: f64,
    /// Height of the nozzles above the feet, m.
    pub nozzle_height_m: f64,
    /// Its feet; none where it comes down on its belly or only leaves.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feet: Option<Feet>,
}

fn one() -> u32 {
    1
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Feet {
    pub count: u32,
    pub width_m: f64,
    /// How far the legs give as they take the weight, m.
    pub give_m: f64,
}

impl Blaster {
    pub fn check(&self) -> Result<(), String> {
        let over = |x: f64, top: f64| x > 0.0 && x <= top;
        if !over(self.exit_width_m, 50.0) || !(1..=100).contains(&self.engines) {
            return Err("blast: exit_width_m above 0 and up to 50, engines 1 to 100".into());
        }
        if !(0.0..=100.0).contains(&self.engine_ring_m)
            || !(0.0..=200.0).contains(&self.nozzle_height_m)
        {
            return Err("blast: engine_ring_m 0 to 100, nozzle_height_m 0 to 200".into());
        }
        if let Some(f) = &self.feet {
            if !(1..=24).contains(&f.count) || !over(f.width_m, 50.0) || !over(f.give_m, 20.0) {
                return Err(
                    "blast: feet: count 1 to 24, width_m above 0 and up to 50, give_m above 0 and up to 20"
                        .into(),
                );
            }
        }
        Ok(())
    }
}

/// The ground under it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Soil {
    pub gravity_m_s2: f64,
    pub air_pressure_pa: f64,
    pub air_density_kg_m3: f64,
    pub grain_m: f64,
    /// Density of the grains and stones themselves.
    pub grain_density_kg_m3: f64,
    /// Loose material over the bedrock, m.
    pub loose_m: f64,
    /// Friction speed that starts the grains moving, m/s (none without air).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub threshold_m_s: Option<f64>,
    /// How far wind has sorted it, 0 to 1.
    pub sorted: f64,
    /// Cohesion of the grains, N/m, and the steepest slope they rest on.
    pub cohesion_n_m: f64,
    pub repose_deg: f64,
    /// The liquid the ground is damp with (none on dry ground).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub damp: Option<Damp>,
}

/// The liquid in damp ground.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Damp {
    /// How damp, 0 for dry to 1 for all the ground holds once drained.
    pub share: f64,
    /// The liquid's surface tension, N/m.
    pub tension_n_m: f64,
}

/// One moment with the engines lit near the ground.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Moment {
    /// Since the first of them, s.
    pub after_s: f64,
    /// Height of the feet above the ground, m.
    pub height_m: f64,
    pub thrust_n: f64,
}

/// A round dish: `depth_m` at the middle, rising smoothly to nothing at `radius_m`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Dish {
    pub depth_m: f64,
    pub radius_m: f64,
}

/// The loose stones a jet rolls away: all up to `stone_m` wide within `out_m`,
/// and beyond that narrower ones, as the square of the distance.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stones {
    pub stone_m: f64,
    pub out_m: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Scar {
    /// The ground swept away all round; none where the jet leaves no mark.
    pub swept: Option<Dish>,
    /// The pit where the jet pressed harder than the ground bears.
    pub pit: Option<Dish>,
    /// It was swept or dug to the bare rock.
    pub to_rock: bool,
    /// The loose stones rolled away; none where the jet rolls none that
    /// is wider than the ground's own grain.
    pub stones: Option<Stones>,
    /// How far out the gas still lifts the finest of the ground, m.
    pub dust_m: f64,
    /// How far each foot sinks, m.
    pub foot_m: Option<f64>,
    /// The dust it raises on the way, in time order (at most `BLOWS` lines).
    pub blowing: Vec<Blow>,
    /// Size of the grains it is made of, m.
    pub grain_m: f64,
    /// Ground thrown out, kg.
    pub soil_kg: f64,
    /// Hardest the jet pressed, and the most the ground bears under it, Pa.
    pub jet_pa: f64,
    pub bears_pa: f64,
}

/// The dust in the air at one moment of the way.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Blow {
    /// Height of the feet above the ground, m.
    pub height_m: f64,
    /// Ground carried off each second, kg/s.
    pub kg_s: f64,
    /// How far out it is still being lifted, m.
    pub out_m: f64,
    /// Speed of the gas where it lifts the most, m/s.
    pub gas_m_s: f64,
}

/// Most lines the dust's story is told in.
const BLOWS: usize = 32;

/// The blocks, held for the loop.
pub(crate) struct Laws {
    damp: Law,
    pub(crate) strength: Law,
    jet: Law,
    land: Law,
    gas: Law,
    thin: Law,
    wind: Law,
    pit: Law,
    stone: Law,
    foot: Law,
}

pub(crate) fn ask<const N: usize>(l: &Law, x: &[f64]) -> Result<[f64; N], String> {
    let mut out = [f64::NAN; N];
    l.run_into(x, &mut out)?;
    Ok(out)
}

impl Laws {
    pub(crate) fn take() -> Result<Laws, String> {
        let l = |n: &str| sse_physics::law(&format!("sse.blast.{n}"));
        Ok(Laws {
            damp: l("damp_grip")?,
            strength: l("ground_strength")?,
            jet: sse_physics::law("sse.launch.jet_width")?,
            land: l("jet_on_ground")?,
            gas: l("gas_outward")?,
            thin: l("thin_gas_wear")?,
            wind: l("wind_wear")?,
            pit: l("pit_growth")?,
            stone: l("stone_moved")?,
            foot: l("foot_sinks")?,
        })
    }
}

/// Least air pressure the jet's width is asked at, Pa (it has no end width in none at all).
const LEAST_AIR_PA: f64 = 1.0e-3;

/// What the ship does to the ground over `moments` (in time order), its
/// exhaust leaving at `exhaust_m_s`; it touches down at `down_m_s` weighing
/// `mass_kg` where it has feet.
// plumbing: rings of ground added up, and the round dish that holds what they lost; every law is a block
#[allow(clippy::too_many_arguments)]
pub fn scar(
    p: &BlastPack,
    exhaust: (f64, f64),
    b: &Blaster,
    s: &Soil,
    moments: &[Moment],
    exhaust_m_s: f64,
    mass_kg: f64,
    down_m_s: f64,
) -> Result<Scar, String> {
    let l = Laws::take()?;
    let (mach, gamma) = exhaust;
    let n = p.rings.max(8);
    let grow = m::pow(p.ring_last_m / p.ring_first_m, 1.0 / (n - 1) as f64);
    let mut rings = Vec::with_capacity(n);
    let mut r = p.ring_first_m;
    for _ in 0..n {
        rings.push(r);
        r *= grow;
    }
    let bulk = s.grain_density_kg_m3 * p.solid_share;
    let repose = s.repose_deg.to_radians();
    let sorted = s.sorted.clamp(0.0, 1.0);
    let damp_pa = match s.damp {
        Some(d) => {
            let u = d.share.clamp(0.0, 1.0);
            ask::<1>(&l.damp, &[d.tension_n_m, u, sorted, repose])?[0]
        }
        None => 0.0,
    };
    let strength = |width: f64| {
        ask::<4>(
            &l.strength,
            &[
                s.grain_m,
                p.fine_grain_m,
                sorted,
                s.cohesion_n_m,
                repose,
                bulk,
                s.gravity_m_s2,
                width,
                damp_pa,
            ],
        )
    };
    let mut dug = vec![0.0; n];
    let (mut pit_m3, mut pit_shape) = (0.0, 0.0);
    let (mut jet_pa, mut bears_pa) = (0.0, 0.0);
    let mut dust_m: f64 = 0.0;
    // The jet at its hardest, and how long it blew at half that or more: what the stones feel.
    let mut hardest: Option<Hardest> = None;
    let mut presses: Vec<(f64, f64)> = vec![];
    let mut blowing: Vec<Blow> = vec![];
    for w in moments.windows(2) {
        let span = w[1].after_s - w[0].after_s;
        if span.is_nan() || span <= 0.0 {
            continue;
        }
        let steps = m::ceil(span / p.step_s).max(1.0) as usize;
        let dt = span / steps as f64;
        for k in 0..steps {
            let x = (k as f64 + 0.5) / steps as f64;
            let f = w[0].thrust_n + (w[1].thrust_n - w[0].thrust_n) * x;
            let up =
                (w[0].height_m + (w[1].height_m - w[0].height_m) * x).max(0.0) + b.nozzle_height_m;
            if f <= 0.0 {
                continue;
            }
            let [_, wide, _] = ask::<3>(
                &l.jet,
                &[
                    f / f64::from(b.engines),
                    b.exit_width_m,
                    mach,
                    gamma,
                    s.air_pressure_pa.max(LEAST_AIR_PA),
                ],
            )?;
            let [foot, press, fall] = ask::<3>(
                &l.land,
                &[f, b.exit_width_m, wide, b.engine_ring_m, up, mach, gamma],
            )?;
            presses.push((press, dt));
            let [grip, _, _, bears] = strength(2.0 * foot)?;
            if press > jet_pa {
                (jet_pa, bears_pa) = (press, bears);
            }
            let [rate, shape] = ask::<2>(
                &l.pit,
                &[
                    f,
                    exhaust_m_s,
                    foot,
                    press,
                    grip,
                    bears,
                    s.grain_m,
                    bulk,
                    s.gravity_m_s2,
                    up,
                    b.exit_width_m,
                ],
            )?;
            if rate > 0.0 {
                pit_m3 += rate * dt;
                pit_shape = shape;
            }
            let mut blow = Blow {
                height_m: up - b.nozzle_height_m,
                kg_s: rate.max(0.0) * bulk,
                out_m: 0.0,
                gas_m_s: 0.0,
            };
            let (mut within, mut most) = (0.0, 0.0);
            for (i, r) in rings.iter().enumerate() {
                let [gas, going] = ask::<2>(
                    &l.gas,
                    &[
                        *r,
                        foot,
                        press,
                        fall,
                        f,
                        exhaust_m_s,
                        gamma,
                        s.air_pressure_pa,
                        s.air_density_kg_m3,
                    ],
                )?;
                let push = gas * going * going;
                if hardest.as_ref().is_none_or(|w| push > w.push) {
                    hardest = Some(Hardest {
                        push,
                        foot,
                        press,
                        fall,
                        thrust: f,
                    });
                }
                let wear = match s.threshold_m_s {
                    // Where there is air the jet makes a wind of its own; a denser gas needs less speed to lift a grain.
                    Some(t) => {
                        let t = t * m::sqrt(s.air_density_kg_m3 / gas.max(1.0e-12));
                        ask::<1>(&l.wind, &[gas, going, *r, t, bulk, s.gravity_m_s2])?[0]
                    }
                    None => ask::<1>(
                        &l.thin,
                        &[gas, going, *r, s.grain_m, s.gravity_m_s2, dug[i]],
                    )?[0],
                };
                // The ground this ring stands for: from the last ring out to it.
                let round = m::PI * (r * r - within * within);
                within = *r;
                if wear > 0.0 && dug[i] < s.loose_m {
                    let lifted = wear * round * bulk;
                    blow.kg_s += lifted;
                    blow.out_m = *r;
                    if lifted > most {
                        (most, blow.gas_m_s) = (lifted, going);
                    }
                }
                if wear > 0.0 {
                    dust_m = dust_m.max(*r);
                    dug[i] = (dug[i] + wear * dt).min(s.loose_m);
                }
            }
            if blow.kg_s > 0.0 {
                blowing.push(blow);
            }
        }
    }
    let every = blowing.len().div_ceil(BLOWS).max(1);
    let blowing = blowing.into_iter().step_by(every).collect();
    // The dish with the rings' greatest depth and all they lost.
    let deepest = dug.iter().copied().fold(0.0, f64::max);
    let mut lost = m::PI * rings[0] * rings[0] * dug[0];
    for i in 1..n {
        lost += m::PI * (rings[i] * rings[i] - rings[i - 1] * rings[i - 1]) * (dug[i] + dug[i - 1])
            / 2.0;
    }
    let dish = (deepest > 0.0).then(|| Dish {
        depth_m: deepest,
        radius_m: m::sqrt(lost / (SMOOTH_DISH * deepest)),
    });
    let blown: f64 = presses
        .iter()
        .filter(|(q, _)| *q >= jet_pa / 2.0)
        .map(|(_, dt)| dt)
        .sum();
    // The widest stone rolled on each ring; the farthest ring that rolls one worth the name says how far it reaches.
    let (mut widest, mut last): (f64, Option<(f64, f64)>) = (0.0, None);
    if let Some(w) = &hardest {
        for r in &rings {
            let [gas, going] = ask::<2>(
                &l.gas,
                &[
                    *r,
                    w.foot,
                    w.press,
                    w.fall,
                    w.thrust,
                    exhaust_m_s,
                    gamma,
                    s.air_pressure_pa,
                    s.air_density_kg_m3,
                ],
            )?;
            let [rolled] = ask::<1>(
                &l.stone,
                &[
                    gas,
                    going,
                    blown,
                    w.foot,
                    s.grain_density_kg_m3,
                    s.gravity_m_s2,
                    repose,
                ],
            )?;
            widest = widest.max(rolled);
            if rolled >= p.least_stone_m {
                last = Some((*r, rolled));
            }
        }
    }
    let stones = last.map(|(r, rolled)| Stones {
        stone_m: widest,
        out_m: r * m::sqrt(rolled / widest),
    });
    let swept = dish.filter(|_| deepest > 0.0);
    // What sweeping left of the loose ground, for the jet and the feet to dig in.
    let left = s.loose_m - swept.as_ref().map_or(0.0, |d| d.depth_m);
    let mut pit = None;
    let mut pit_kept = 0.0;
    if pit_m3 > 0.0 {
        let across = m::cbrt(pit_m3 / (p.pit_fill * pit_shape));
        let deep = (across * pit_shape).min(left);
        if deep >= p.least_depth_m {
            let volume = p.pit_fill * across * across * deep;
            pit_kept = volume;
            pit = Some(Dish {
                depth_m: deep,
                radius_m: m::sqrt(volume / (SMOOTH_DISH * deep)),
            });
        }
    }
    let foot_m = match &b.feet {
        Some(f) => {
            let [_, bears, deeper, _] = strength(f.width_m)?;
            let [sunk] = ask::<1>(
                &l.foot,
                &[
                    mass_kg / f64::from(f.count),
                    s.gravity_m_s2,
                    down_m_s,
                    f.give_m,
                    f.width_m,
                    bears,
                    deeper,
                ],
            )?;
            Some(sunk.min(left))
        }
        None => None,
    };
    let to_rock = s.loose_m > 0.0
        && s.loose_m - left + pit.as_ref().map_or(0.0, |d: &Dish| d.depth_m) >= s.loose_m;
    Ok(Scar {
        swept,
        pit,
        to_rock,
        stones,
        dust_m,
        foot_m,
        blowing,
        grain_m: s.grain_m,
        soil_kg: (lost + pit_kept) * bulk,
        jet_pa,
        bears_pa,
    })
}

/// The moment the gas over the ground pushed hardest.
struct Hardest {
    push: f64,
    foot: f64,
    press: f64,
    fall: f64,
    thrust: f64,
}

/// Volume of the smooth dish a worked ground keeps, over its radius squared
/// times its depth: 2π ∫ x (1 − 3x² + 2x³) dx from 0 to 1.
const SMOOTH_DISH: f64 = 0.3 * m::PI;
