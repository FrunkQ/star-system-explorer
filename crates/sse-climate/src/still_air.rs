//! SA1: the ground's chill under still air, and how long air remembers the ground it came from.
//!
//! The energy balance gives a band one temperature, as if its ground and its air were well mixed. In a dark winter they
//! are not: the ground glows its heat away, the air on it turns cold and heavy, and the wind loses its hold on it. Any
//! air over any ground: the glow a sky gives back, the wind, the density and gravity are the world's own. An airless
//! world gets nothing, for it has one temperature; so does one under thick air, whose sky gives all the glow back.
//! The laws are blocks of the family `sse.climate`.

use crate::ebm::{self, Season};
use crate::sea_air::Wind;
use crate::settings::ClimateSettings;
use crate::Conditions;
use sse_core::math as m;

/// The ground's drag on the wind at the height winds are told at.
fn ground_drag(cs: &ClimateSettings) -> f64 {
    let x = [
        cs.saltation.wind_height_m,
        cs.wind10.roughness_m,
        cs.saltation.karman,
    ];
    sse_physics::run("sse.ocean.neutral_drag", &x).map_or(0.0, |v| v[0])
}

/// The share of the ground's glow that the sky over it gives back, where `t` K sheds `out` W/m² to space.
fn sky_glow(t: f64, out: f64) -> f64 {
    sse_physics::run("sse.climate.sky_glow", &[t, out]).map_or(0.0, |v| v[0])
}

/// Each band's wind over land at the height winds are told at: the same push moves it slower over land than over a sea.
fn over_land(cs: &ClimateSettings, c: &Conditions, circ: &crate::Circulation) -> Vec<Wind> {
    let slowed = crate::sea_air::land_wind_share(cs, c);
    let mut winds = crate::sea_air::winds(cs, c, circ);
    for w in &mut winds {
        w.mean_m_s *= slowed;
        w.spread_m_s *= slowed;
    }
    winds
}

/// How long the ground takes to remake the air over it, s, from the world's own air and wind (block
/// `sse.climate.air_remade_time`). Nothing where there is no air.
pub fn air_remade_s(cs: &ClimateSettings, c: &Conditions, circ: &crate::Circulation) -> f64 {
    let t = c.t_surface_k.max(1.0);
    let rho = crate::saltation::air_density_of(c, t);
    if rho <= 0.0 {
        return 0.0;
    }
    let cp = crate::air_heat::air_cp(cs, c, t);
    // Air on its way crosses land and sea, so its wind is the one over the world's mean ground.
    let speed: Vec<f64> = crate::sea_air::winds(cs, c, circ)
        .iter()
        .map(|w| crate::wind::mean_speed(w.mean_m_s, w.spread_m_s))
        .collect();
    let area: Vec<f64> = ebm::lats(cs).iter().map(|l| m::cos(ebm::rad(*l))).collect();
    // What the open sea gives off as vapour; nothing on a world with no sea.
    let (sea, latent, molar, share, vapour_pa) =
        ebm::liquid(cs, c).map_or((0.0, 0.0, 0.0, 0.0, 0.0), |l| {
            let pa = cs.moisture.humidity * ebm::p_sat(l, t).min(1.0e5 * c.pressure_bar);
            let share = (l.molar_kg / c.mean_molar_kg * pa / (1.0e5 * c.pressure_bar)).min(1.0);
            (
                1.0 - crate::sea_air::world_land(cs, c),
                l.latent_j_kg,
                l.molar_kg,
                share,
                pa,
            )
        });
    let x = [
        cp * c.column_kg_m2().max(0.0),
        rho,
        cp,
        ground_drag(cs),
        ebm::weighted_mean(&area, &speed),
        t,
        sky_glow(t, c.absorbed_w_m2() + c.internal_flux_w_m2),
        sea,
        latent,
        molar,
        share,
        vapour_pa,
        c.gravity_m_s2,
    ];
    sse_physics::run("sse.climate.air_remade_time", &x).map_or(0.0, |v| v[0])
}

/// Lay each season's chill on the bands: over the land (or all the ground of a world with no sea), and over a sea where
/// it is frozen. Worked out from the seasons as they stand, and changing none of their temperatures.
pub fn lay(cs: &ClimateSettings, c: &Conditions, circ: &crate::Circulation, s: &mut [Season]) {
    let (n, ns) = (ebm::lats(cs).len(), s.len());
    if !c.solid_surface || c.star_locked || ns < 2 || c.pressure_bar <= 0.0 {
        return;
    }
    let (Ok(law), Ok(sky)) = (
        sse_physics::law("sse.climate.still_air"),
        sse_physics::law("sse.climate.sky_glow"),
    ) else {
        return;
    };
    let winds = over_land(cs, c, circ);
    let (drag, z) = (ground_drag(cs), cs.saltation.wind_height_m);
    let (sun, skin) = (ebm::surface_sun_fraction(cs, c), ebm::ground_store(cs, c));
    // Two seasons on, over the time between them.
    let apart_s = 2.0 * ebm::year_s(c) / ns as f64;
    let em = ebm::settled_emission(cs, c, s);
    let freeze = ebm::sea_freezing(cs, c).map(|f| f.t_k);
    // The wind can bring no heat warmer than the warmest air there is.
    let warmest: Vec<f64> = s
        .iter()
        .map(|x| {
            [&x.t_k, &x.t_land_k, &x.t_sea_k]
                .into_iter()
                .flatten()
                .fold(0.0_f64, |a, b| a.max(*b))
        })
        .collect();
    let chill = |t: &[Vec<f64>], i: usize, j: usize| -> f64 {
        let here = t[i][j].max(1.0);
        let rho = crate::saltation::air_density_of(c, here);
        let cp = crate::air_heat::air_cp(cs, c, here);
        let glow = sky.run1(&[here, em.at(here).max(1e-9)]).unwrap_or(0.0);
        if glow <= 0.0 {
            return 0.0;
        }
        // What the ground's own store gives up as it cools through the season.
        let store = skin * (t[(i + ns - 1) % ns][j] - t[(i + 1) % ns][j]) / apart_s;
        let lit = sun * s[i].absorbed_w_m2[j].max(0.0);
        let under = |u: f64| {
            let x = [
                here,
                glow,
                lit,
                store,
                rho,
                cp,
                drag,
                u.max(0.01),
                c.gravity_m_s2,
                z,
                warmest[i],
            ];
            law.run1(&x).unwrap_or(0.0)
        };
        // Ground that a dead calm leaves warm is warm in any wind.
        if under(0.0) <= 0.0 {
            return 0.0;
        }
        crate::wind::expect(winds[j].mean_m_s, winds[j].spread_m_s, under)
    };
    let split = s.iter().all(|x| x.t_land_k.len() == n);
    let ground: Vec<Vec<f64>> = s
        .iter()
        .map(|x| if split { &x.t_land_k } else { &x.t_k }.clone())
        .collect();
    let seas: Vec<Vec<f64>> = s.iter().map(|x| x.t_sea_k.clone()).collect();
    let laid: Vec<(Vec<f64>, Vec<f64>)> = (0..ns)
        .map(|i| {
            let land = (0..n).map(|j| chill(&ground, i, j)).collect();
            let sea = if split {
                (0..n)
                    .map(|j| {
                        let ice = ebm::sea_ice_share(cs, freeze, seas[i][j]);
                        if ice > 0.0 {
                            ice * chill(&seas, i, j)
                        } else {
                            0.0
                        }
                    })
                    .collect()
            } else {
                vec![]
            };
            (land, sea)
        })
        .collect();
    for (x, (land, sea)) in s.iter_mut().zip(laid) {
        x.chill_land_k = land;
        x.chill_sea_k = sea;
    }
}

#[cfg(test)]
#[path = "still_air_tests.rs"]
mod tests;
