//! EV1: how fast each belt's own wind takes heat and vapour off its seas. One answer for evaporation and for the hold
//! the air has on the sea's currents. Any liquid under any air: the wind, density, viscosity and gravity are the
//! world's, and no number is fitted to Earth's rain.
//!
//! A belt's wind is the circulation's prevailing wind and its storms (`wind::pattern`), with the overturning's own
//! inflow. It blows faster over a sea than over land by their drags, and rising air adds gusts of its own. The laws are
//! blocks of the families `sse.climate` and `sse.ocean`; what is here steps their fixed points.

use crate::ebm::{self, Overturning};
use crate::settings::ClimateSettings;
use crate::Conditions;
use sse_core::math as m;

/// A band's wind near the ground: its steady part and its storms' spread, m/s.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wind {
    pub mean_m_s: f64,
    pub spread_m_s: f64,
}

/// The first guess of a sea's drag: any sea's settles near it.
const FIRST_DRAG: f64 = 1.0e-3;
/// Times the gusts and the rain that makes them are worked through.
pub(crate) const PASSES: usize = 4;

/// The drag laws, held for the bands.
pub struct Laws {
    drag: sse_physics::Law,
    split: sse_physics::Law,
    sea: sse_physics::Law,
    inflow: sse_physics::Law,
    foot: sse_physics::Law,
    gap: sse_physics::Law,
    gust: sse_physics::Law,
    evaporation: sse_physics::Law,
}

impl Laws {
    pub fn take() -> Option<Laws> {
        let held = |id: &str| sse_physics::law(id).ok();
        Some(Laws {
            drag: held("sse.ocean.neutral_drag")?,
            split: held("sse.climate.wind_by_ground")?,
            sea: held("sse.ocean.sea_grip")?,
            inflow: held("sse.climate.overturning_wind")?,
            foot: held("sse.climate.cloud_foot")?,
            gap: held("sse.climate.sea_air_gap")?,
            gust: held("sse.climate.rising_air_wind")?,
            evaporation: held("sse.climate.evaporation")?,
        })
    }
}

/// The wind of each band from the circulation, before the seasons are known (the world's mean temperature).
pub fn winds(cs: &ClimateSettings, c: &Conditions, circ: &crate::Circulation) -> Vec<Wind> {
    let lat = ebm::lats(cs);
    let t = vec![c.t_surface_k; lat.len()];
    let (mean, gust) = crate::wind::ten_metre_of(cs, c, circ, &lat, &t);
    mean.into_iter()
        .zip(gust)
        .map(|(mean_m_s, spread_m_s)| Wind {
            mean_m_s,
            spread_m_s,
        })
        .collect()
}

/// Land's share of the whole world. The circulation's winds are the world's over its mean ground, so where a belt has
/// more land or more sea than the world, the same push moves them slower or faster.
// plumbing: the mean over the bands by their area
pub(crate) fn world_land(cs: &ClimateSettings, c: &Conditions) -> f64 {
    let weight: Vec<f64> = ebm::lats(cs).iter().map(|l| m::cos(ebm::rad(*l))).collect();
    ebm::weighted_mean(&weight, &ebm::band_land(cs, c))
}

/// SA1: how hard the wind blows over land against the same push over the world's mean ground (block
/// `sse.climate.wind_by_ground`); all of it on a world with no sea.
pub fn land_wind_share(cs: &ClimateSettings, c: &Conditions) -> f64 {
    if ebm::liquid(cs, c).is_none() {
        return 1.0;
    }
    let (z, k) = (cs.saltation.wind_height_m, cs.saltation.karman);
    let mut by = [0.0; 2];
    let split = Laws::take().and_then(|l| {
        let land = l.drag.run1(&[z, cs.wind10.roughness_m, k]).ok()?;
        l.split
            .run_into(&[1.0, world_land(cs, c), land, FIRST_DRAG], &mut by)
            .ok()
    });
    split.map_or(1.0, |_| by[0])
}

/// The wind over a sea at `t` K and how fast the sea trades heat and vapour with the air, C_E U (both in m/s, 0 where
/// no air moves). The wind would blow at `speed` over the mean ground of a world that is `land` land, and rising air
/// adds `gust` m/s.
pub fn wind_over_sea(
    l: &Laws,
    cs: &ClimateSettings,
    c: &Conditions,
    land: f64,
    t: f64,
    speed: f64,
    gust: f64,
) -> (f64, f64) {
    let (z, k) = (cs.saltation.wind_height_m, cs.saltation.karman);
    let rho = crate::saltation::air_density_of(c, t);
    let Some(oc) = cs.ocean.as_ref().filter(|_| rho > 0.0) else {
        return (0.0, 0.0);
    };
    let land_drag = l.drag.run1(&[z, cs.wind10.roughness_m, k]).unwrap_or(0.0);
    let sticky = crate::saltation::viscosity(&cs.saltation, &c.gases, c.mean_molar_kg, t) / rho;
    let (mut drag, mut found) = (FIRST_DRAG, (0.0, 0.0));
    for _ in 0..oc.roughness_iterations.max(1) {
        // Land's wind and the sea's.
        let mut by = [0.0; 2];
        if l.split
            .run_into(&[speed, land, land_drag, drag], &mut by)
            .is_err()
        {
            return found;
        }
        let u = m::sqrt(by[1] * by[1] + gust * gust);
        let mut sea = [0.0; 2];
        let x = [u, drag, sticky, c.gravity_m_s2, oc.charnock, k, z];
        if l.sea.run_into(&x, &mut sea).is_err() {
            return found;
        }
        (drag, found) = (sea[0], (u, sea[1]));
    }
    found
}

/// EV2: the share of its pattern wind each cell of the circulation keeps near the ground, equator to pole. Storms carry
/// eastward momentum out of the easterly cells into the westerly ones (block `sse.climate.eddy_push`), and the ground
/// takes it out by drag (block `sse.climate.wind_against_drag`) over the world's mean ground, with the sea roughened by
/// its own waves. No cell blows harder at the ground than the pattern wind. Empty (all of it) with no storm belt.
pub fn held_by_ground(cs: &ClimateSettings, c: &Conditions, circ: &crate::Circulation) -> Vec<f64> {
    let e = &circ.edges_deg;
    let rho = crate::saltation::air_density_of(c, c.t_surface_k);
    let laws = (
        sse_physics::law("sse.climate.eddy_push"),
        sse_physics::law("sse.climate.wind_against_drag"),
        Laws::take(),
    );
    let (Ok(push), Ok(steady), Some(l)) = laws else {
        return vec![];
    };
    if circ.storm_tracks_deg.is_empty() || !c.solid_surface || rho <= 0.0 {
        return vec![];
    }
    let land = match ebm::liquid(cs, c) {
        Some(_) => world_land(cs, c),
        None => 1.0,
    };
    let (z, k) = (cs.saltation.wind_height_m, cs.saltation.karman);
    let land_drag = l.drag.run1(&[z, cs.wind10.roughness_m, k]).unwrap_or(0.0);
    let sticky =
        crate::saltation::viscosity(&cs.saltation, &c.gases, c.mean_molar_kg, c.t_surface_k) / rho;
    let (charnock, steps) = cs
        .ocean
        .as_ref()
        .map_or((0.0, 1), |o| (o.charnock, o.roughness_iterations.max(1)));
    let middle: Vec<f64> = e.windows(2).map(|w| 0.5 * (w[0] + w[1])).collect();
    let (own, storms) = crate::wind::pattern(cs, c, circ, &middle, None);
    let from = [
        cs.circulation.momentum_from_low_edge,
        cs.circulation.momentum_from_high_edge,
    ];
    let hold = |i: usize| -> Option<f64> {
        // A westerly cell gains across both edges what its neighbours lose; nothing crosses the equator.
        let (low, high) = match (i % 2, i) {
            (1, _) => (from[0], from[1]),
            (_, 0) => (0.0, from[0]),
            _ => (from[1], from[0]),
        };
        let x = [
            circ.wind_m_s,
            c.scale_height_m(),
            c.radius_m,
            ebm::rad(e[i]),
            ebm::rad(e[i + 1]),
            low,
            high,
        ];
        let p = push.run1(&x).ok()?;
        let (mut drag, mut u) = (FIRST_DRAG, 0.0);
        for _ in 0..steps {
            let ground = land * land_drag + (1.0 - land) * drag;
            u = steady.run1(&[p, ground, storms[i]]).ok()?;
            let whole = m::sqrt(u * u + 2.0 * storms[i] * storms[i]);
            let mut sea = [0.0; 2];
            let y = [whole, drag, sticky, c.gravity_m_s2, charnock, k, z];
            l.sea.run_into(&y, &mut sea).ok()?;
            drag = sea[0];
        }
        (own[i] != 0.0).then(|| (u / own[i].abs()).min(1.0))
    };
    (0..middle.len()).map(|i| hold(i).unwrap_or(1.0)).collect()
}

/// The exchange speed of [`wind_over_sea`] for each band's prevailing wind and storms alone, for what is worked out
/// before the rain is known.
pub fn steady_exchange(
    cs: &ClimateSettings,
    c: &Conditions,
    circ: &crate::Circulation,
) -> Vec<f64> {
    let land = world_land(cs, c);
    let winds = winds(cs, c, circ);
    let Some(l) = Laws::take() else {
        return vec![0.0; winds.len()];
    };
    winds
        .iter()
        .map(|w| {
            let speed = crate::wind::mean_speed(w.mean_m_s, w.spread_m_s);
            wind_over_sea(&l, cs, c, land, c.t_surface_k, speed, 0.0).1
        })
        .collect()
}

/// One season's seas: what is needed to work out what they give the air.
pub struct Seas<'a> {
    pub cs: &'a ClimateSettings,
    pub c: &'a Conditions,
    pub liquid: &'a crate::settings::Substance,
    /// How readily the world's air spreads heat and water poleward, W m⁻² K⁻¹.
    pub spread: f64,
    pub lat: &'a [f64],
    /// Temperature of each band's sea, K.
    pub t: &'a [f64],
    pub belt: &'a Overturning,
}

/// One band's sea with its wind, ready to be asked what it gives the air.
pub struct Sea {
    t: f64,
    rho: f64,
    land: f64,
    speed: f64,
    foot: f64,
    full: f64,
}

impl Seas<'_> {
    /// Vapour the air would hold if full at `t` K, by mass.
    fn full(&self, t: f64) -> f64 {
        let p0 = self.c.pressure_bar * 1.0e5;
        (self.liquid.molar_kg / self.c.mean_molar_kg * ebm::p_sat(self.liquid, t) / p0).min(1.0)
    }

    /// The overturning's inflow along the ground at each band's middle, m/s northward.
    pub fn inflow(&self, l: &Laws) -> Vec<f64> {
        let c = self.c;
        let n = self.lat.len();
        let step = m::PI / n.max(1) as f64;
        let cp = crate::air_heat::air_cp(self.cs, c, c.t_surface_k);
        let heat = &self.belt.heat_k;
        // At the edge between bands k - 1 and k.
        let at = |k: usize| {
            if k == 0 || k >= n {
                return 0.0;
            }
            let share = self.belt.share(-90.0 + 180.0 * k as f64 / n as f64);
            let slope = (heat[k] - heat[k - 1]) / step;
            let g = self.belt.stability_k(0.5 * (heat[k] + heat[k - 1]));
            let x = [
                self.spread,
                c.radius_m,
                share,
                slope,
                g,
                cp,
                c.column_kg_m2(),
            ];
            l.inflow.run1(&x).unwrap_or(0.0)
        };
        (0..n).map(|j| 0.5 * (at(j) + at(j + 1))).collect()
    }

    /// Each band's sea and the wind over it, the overturning's inflow with the prevailing wind.
    pub fn bands(&self, l: &Laws) -> Vec<Sea> {
        let (cs, c) = (self.cs, self.c);
        let land = world_land(cs, c);
        let circ = crate::circulation::circulation(cs, c);
        let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
        let inflow = self.inflow(l);
        winds(cs, c, &circ)
            .into_iter()
            .enumerate()
            .map(|(j, w)| {
                // The trades meet where air rises this season, not at the equator.
                let mean = circ.prevailing_wind(circ.under(self.belt.rises_deg, self.lat[j]));
                let steady = m::sqrt(mean * mean + inflow[j] * inflow[j]);
                let t = self.t[j];
                let x = [
                    cs.moisture.humidity,
                    t,
                    self.liquid.latent_j_kg,
                    self.liquid.molar_kg,
                    c.mean_molar_kg,
                    cp,
                    c.gravity_m_s2,
                ];
                Sea {
                    t,
                    rho: crate::saltation::air_density_of(c, t),
                    land,
                    speed: crate::wind::mean_speed(steady, w.spread_m_s),
                    foot: l.foot.run1(&x).unwrap_or(0.0),
                    full: self.full(t),
                }
            })
            .collect()
    }

    /// What a sea gives the air, kg m⁻² s⁻¹, and the wind over it, m/s, with `rain` on it and `before` leaving it when
    /// its gusts blew.
    pub fn gives(&self, l: &Laws, sea: &Sea, rain: f64, before: f64) -> (f64, f64) {
        let (cs, c, liquid) = (self.cs, self.c, self.liquid);
        let cp = crate::air_heat::air_cp(cs, c, c.t_surface_k);
        let column = c.column_kg_m2();
        let out = (c.absorbed_w_m2() + c.internal_flux_w_m2).max(0.0);
        let x = [
            c.gravity_m_s2,
            sea.t,
            sea.rho,
            cp,
            liquid.latent_j_kg,
            out,
            column,
            sea.foot,
            before,
            liquid.molar_kg,
            c.mean_molar_kg,
            rain,
            c.scale_height_m() * cs.thermal_depth_scale_heights,
            cs.wind10.free_convection_beta,
        ];
        let gust = l.gust.run1(&x).unwrap_or(0.0);
        let (wind, ex) = wind_over_sea(l, cs, c, sea.land, sea.t, sea.speed, gust);
        let colder = l.gap.run1(&[out, sea.foot, column, cp, ex]).unwrap_or(0.0);
        let air = self.full((sea.t - colder).max(1.0));
        let e = l
            .evaporation
            .run1(&[sea.rho, ex, sea.full, air, cs.moisture.humidity])
            .unwrap_or(0.0);
        (e, wind)
    }
}
