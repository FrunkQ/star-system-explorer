//! How warm a world's own gases keep its ground (AG1), and what of them stays
//! in the air at that warmth.

use crate::bands::Bands;
use crate::gases::{gases, Gases, Mix, CH4, CO2, H2, N, OTHER};
use sse_physics::{warmth, Law};
use std::collections::BTreeMap;
use std::sync::Arc;

struct Laws {
    depth: Law,
    vapour: Law,
    ceiling: Law,
    churns: Law,
    drinks: Law,
    bands: Bands,
    /// Avogadro's number and the gas constant.
    per_mole: [f64; 2],
}

fn laws() -> Result<Arc<Laws>, String> {
    let kept: Arc<Result<Arc<Laws>, String>> = sse_physics::memo("sse-air.warmth", || {
        Ok(Arc::new(Laws {
            depth: sse_physics::law("sse.climate.gas_infrared_depth")?,
            vapour: sse_physics::law("sse.climate.vapour_column")?,
            ceiling: sse_physics::law("sse.climate.wet_air_ceiling")?,
            churns: sse_physics::law("sse.climate.churning_ceiling")?,
            drinks: sse_physics::law("sse.ocean.sea_holds_gas")?,
            bands: Bands::read_sheet()?,
            per_mole: ["N_A", "R_gas"].map(|c| sse_physics::constant_or_shipped(c).unwrap_or(0.0)),
        }))
    });
    (*kept).clone()
}

/// The ground an air lies on.
#[derive(Clone, Copy, Debug)]
pub struct Ground {
    /// How warm it would be with no air, K.
    pub bare_k: f64,
    pub gravity_m_s2: f64,
    pub area_m2: f64,
}

/// How an air and its sea settle.
#[derive(Clone, Copy, Debug)]
pub struct Warm {
    pub t_k: f64,
    /// Water vapour over each square metre, kg.
    pub vapour_kg_m2: f64,
    /// What stays in the air, kg by gas; the rest lies frozen or as liquid.
    pub air: Mix,
    /// The weight of all of it, vapour too, Pa.
    pub pressure_pa: f64,
}

/// Close enough for a temperature, K, and the most rounds to get there.
const NEAR_K: f64 = 0.01;
const ROUNDS: usize = 60;
/// Moves that shrink by less than this each round are not yet settling, and
/// are left to take their own way.
const STEADY: f64 = 0.95;
/// Two airs alike to this share of each gas are one.
const SAME_AIR: f64 = 1.0e-4;

/// An air clearer than this in the infrared keeps its ground cooler than any
/// churning would: below it the ceiling is not asked.
const DEEP: f64 = 2.0;

/// Where a world's water is.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Water {
    /// On the ground, with its vapour over it, taking up what carbon dioxide
    /// it can.
    Sea,
    /// The same, when it holds its gas already: what is given is what is
    /// aloft.
    FullSea,
    /// None: the sea is of the liquid of this gas (its place in
    /// [`crate::GASES`]), and gives its own vapour.
    Of(usize),
    /// All aloft, too little to run away: it warms as any gas does.
    Aloft,
    /// All aloft in more light than a wet sky can shed, W/m2, which sets how
    /// hot it gets ([`steam_ground_k`]).
    Boiled(f64),
}

/// How warm the ground gets under `all` the gases it holds (kg, frozen or
/// not) and `water_kg` of sea, starting from bare rock: each round the warmth
/// so far says how much is thawed and how much vapour the sea gives, and that
/// air says how warm the ground is. It climbs to the first warmth that holds.
pub fn warm(ground: &Ground, all: &Mix, water_kg: f64, water: Water) -> Result<Warm, String> {
    let steam = matches!(water, Water::Aloft | Water::Boiled(_));
    let (g, laws) = (gases()?, laws()?);
    let mut now = Warm {
        t_k: ground.bare_k,
        vapour_kg_m2: 0.0,
        air: *all,
        pressure_pa: 0.0,
    };
    let sea = water_kg / ground.area_m2;
    // The warmest it is known to end above, and the coldest it is known to end
    // below, each with how far the air there would move it.
    let (mut under, mut over) = (None::<(f64, f64)>, None::<(f64, f64)>);
    let mut share = 0.0;
    for round in 0..ROUNDS {
        // What stays aloft goes by what a mole of the air weighs, and that by
        // what stays aloft: a few goes at each warmth settle it.
        for _ in 0..ROUNDS {
            let was = now.air;
            let mean = was.iter().sum::<f64>() / g.moles(&was).max(f64::MIN_POSITIVE);
            aloft(&g, ground, all, now.t_k, &mut now.air);
            if water == Water::Sea && water_kg > 0.0 {
                // What a mole of it weighs on the ground goes by the air it is in.
                let sea_mol = water_kg / g.water_kg_mol;
                let weighs = mean.max(g.molar_kg[H2]) * ground.gravity_m_s2 / ground.area_m2;
                let (mut to, mut lists): (Vec<usize>, [Vec<f64>; 3]) = Default::default();
                for k in (0..N).filter(|k| all[*k] > 0.0) {
                    if let Some((henry, most)) = g.in_water(k, now.t_k) {
                        to.push(k);
                        for (l, x) in lists.iter_mut().zip([all[k] / g.molar_kg[k], henry, most]) {
                            l.push(x);
                        }
                    }
                }
                let ([gas, henry, most], mut stays) = (&lists, vec![0.0; to.len()]);
                if !to.is_empty() {
                    laws.drinks
                        .run_many(&[gas, &[sea_mol], &[weighs], henry, most], &mut stays)?;
                }
                for (k, x) in to.into_iter().zip(stays) {
                    now.air[k] = now.air[k].min(x * g.molar_kg[k]);
                }
            }
            if let (Water::Of(k), true) = (water, ground.bare_k > 0.0) {
                // Warmer than its liquid can be, there is no sea to give any.
                let full = g.full_pa(k, now.t_k);
                if let (Some(latent), true) = (g.latent(k), full.is_finite()) {
                    let over = laws
                        .vapour
                        .run1(&[full, now.t_k, ground.gravity_m_s2, latent])?;
                    // Vapour that outweighed the air over it would be a sea on
                    // the boil, and soon none.
                    let most = all.iter().sum::<f64>();
                    now.air[k] = now.air[k].max((over * ground.area_m2).min(most));
                }
            }
            let same = |(a, b): (&f64, &f64)| (a - b).abs() <= SAME_AIR * a.max(*b);
            if was.iter().zip(&now.air).all(same) {
                break;
            }
        }
        let dry: f64 = now.air.iter().sum::<f64>() / ground.area_m2;
        // The most vapour a sea lifts into this air, by weight.
        let most = if sea > 0.0 && !steam {
            laws.ceiling.run1(&[dry * ground.gravity_m_s2])?
        } else {
            0.0
        };
        now.vapour_kg_m2 = if steam {
            sea
        } else if sea > 0.0 && ground.bare_k > 0.0 {
            // Past its critical point a sea has no pressure of its own, and
            // the ceiling alone says what hangs over it.
            let full = g.water_full_pa(now.t_k).min(most);
            laws.vapour
                .run1(&[full, now.t_k, ground.gravity_m_s2, g.water_latent])?
                .min(sea)
        } else {
            0.0
        };
        let column = |k: usize| now.air[k] / ground.area_m2;
        now.pressure_pa = (dry + now.vapour_kg_m2) * ground.gravity_m_s2;
        let depth = laws.depth.run1(&[
            column(CO2),
            // The fit through steam skies has its own vapour in it.
            if matches!(water, Water::Boiled(_)) {
                0.0
            } else {
                now.vapour_kg_m2
            },
            column(CH4),
            now.pressure_pa,
            if sea > now.vapour_kg_m2 { 0.0 } else { 1.0 },
            now.t_k,
        ])?;
        let between = 0.5 * (ground.bare_k + now.t_k);
        let heat = g.molar_heat(&now.air, now.vapour_kg_m2 * ground.area_m2, between);
        let depth = depth
            + laws.bands.grey(
                &g,
                &now.air,
                ground.area_m2,
                [now.t_k, ground.bare_k, now.pressure_pa, heat],
                laws.per_mole,
            )?;
        let mut next = warmth::grey_k(ground.bare_k, depth);
        if depth > DEEP {
            // An air this deep churns, and no churning air is steeper than
            // its own adiabat.
            next = next.min(laws.churns.run1(&[ground.bare_k, now.pressure_pa, heat])?);
        }
        if sea > 0.0 && !steam {
            // No warmer than where the sea has made its own sky of steam.
            next = next.min(g.water_full_k(most)).max(ground.bare_k);
        }
        if let (Water::Boiled(light), true) = (water, sea > 0.0) {
            let steam_pa = now.vapour_kg_m2 * ground.gravity_m_s2;
            next = next.max(steam_ground_k(next, steam_pa, ground.gravity_m_s2, light));
        }
        let (at, moved) = (now.t_k, next - now.t_k);
        now.t_k = next;
        if moved.abs() < NEAR_K {
            break;
        }
        let before = if moved > 0.0 { under } else { over };
        *(if moved > 0.0 { &mut under } else { &mut over }) = Some((at, moved));
        if let (Some((cold, up)), Some((hot, down))) = (under, over) {
            // It ends between these two. More warmth can mean less air (a sea
            // drinks more gas when cold), and its own moves would then swing
            // from one side to the other for ever.
            now.t_k = if round % 2 == 0 {
                0.5 * (cold + hot)
            } else {
                cold + (hot - cold) * (up / (up - down))
            };
            if (hot - cold).abs() < NEAR_K {
                break;
            }
        } else if let Some((_, last)) = before {
            // Once each move is the same share of the one before, it goes on to
            // where they add up to. Not sooner: it must not step over the first
            // warmth that holds to a hotter one.
            let now_share = moved / last;
            let steady = (now_share - share).abs() < 0.1 * now_share;
            share = now_share;
            if steady && share < STEADY {
                now.t_k += moved * share / (1.0 - share);
                share = 0.0;
            }
        }
    }
    Ok(now)
}

/// What of `all` stays aloft at `t_k`: a gas above the pressure its own frost
/// holds over it comes down until it is not.
fn aloft(g: &Gases, ground: &Ground, all: &Mix, t_k: f64, air: &mut Mix) {
    let weigh = ground.gravity_m_s2 / ground.area_m2;
    // Its pressure is its share by molecules of the weight of the air it is
    // part of, which a gas coming down changes: a few rounds settle it.
    let was = *air;
    let part = if was.iter().sum::<f64>() > 0.0 {
        &was
    } else {
        all
    };
    let total: f64 = part.iter().sum();
    if total <= 0.0 {
        return;
    }
    let mean = total / g.moles(part);
    for k in 0..N {
        air[k] = all[k];
        if all[k] > 0.0 && g.freezes(k) {
            let pa = all[k] * weigh * mean / g.molar_kg[k];
            let full = g.full_pa(k, t_k);
            if pa > full {
                air[k] = all[k] * (full / pa);
            }
        }
    }
}

/// How warm an air known by its gases' shares of its molecules keeps the
/// ground, K, `bare_k` warm with no air and under `pressure_pa` of it. Over a
/// `sea` (the sheet id of its liquid) the vapour is the sea's own, but where
/// the shares name that gas they are what is aloft; water among the shares of
/// a world with none is steam overhead, in a light past the runaway limit
/// when `boils_in` gives one ([`crate::boils_in`]).
pub fn ground_k(
    bare_k: f64,
    pressure_pa: f64,
    gravity_m_s2: f64,
    shares: &BTreeMap<String, f64>,
    sea: Option<&str>,
    boils_in: Option<f64>,
) -> Result<f64, String> {
    let g = gases()?;
    let ground = Ground {
        bare_k,
        gravity_m_s2,
        area_m2: 1.0,
    };
    let mut air = [0.0; N];
    let mut steam = 0.0;
    for (gas, x) in shares {
        if gas == "h2o" {
            steam += x * g.water_kg_mol;
        } else {
            let k = crate::place_of(gas);
            air[k] += x * g.molar_kg[k];
        }
    }
    let all = air.iter().sum::<f64>() + steam;
    if all <= 0.0 || pressure_pa <= 0.0 || gravity_m_s2 <= 0.0 {
        return Ok(bare_k);
    }
    let column = pressure_pa / gravity_m_s2 / all;
    let air = air.map(|x| x * column);
    // A sea deeper than any air holds as vapour.
    const DEEP_KG_M2: f64 = 1.0e6;
    let warm = if sea == Some("h2o") {
        warm(&ground, &air, DEEP_KG_M2, Water::FullSea)?
    } else if let Some(k) = sea
        .map(crate::place_of)
        // An air that names its sea's own gas says how much is aloft already.
        .filter(|k| *k != OTHER && air[*k] <= 0.0)
    {
        warm(&ground, &air, 0.0, Water::Of(k))?
    } else {
        let aloft = boils_in.map_or(Water::Aloft, Water::Boiled);
        warm(&ground, &air, steam * column, aloft)?
    };
    Ok(warm.t_k)
}

/// How hot a sky of steam makes the ground, K, over the `t_k` the rest of the
/// air gives it: the fit through steam atmospheres
/// (`sse.climate.steam_ground_temperature`), from 2.7 bar to 27,000:
/// below that the steam's share fades out with its weight, and past it more
/// steam makes it no hotter.
pub fn steam_ground_k(t_k: f64, steam_pa: f64, gravity_m_s2: f64, light_w_m2: f64) -> f64 {
    const FIT_FROM_PA: f64 = 2.7e5;
    const FIT_TO_PA: f64 = 2.7e9;
    let s_sun = sse_physics::constant_or_shipped("S_sun").unwrap_or(f64::INFINITY);
    let light = (light_w_m2 / s_sun).clamp(1.0, 30.0);
    let hot = sse_physics::run(
        "sse.climate.steam_ground_temperature",
        &[steam_pa.clamp(FIT_FROM_PA, FIT_TO_PA), gravity_m_s2, light],
    )
    .map_or(0.0, |v| v[0]);
    let share = (steam_pa / FIT_FROM_PA).min(1.0);
    t_k + (hot - t_k) * share
}
