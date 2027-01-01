//! A world's air by height, from its ground up through the warm or cold air
//! above its weather (HA1): the churned air cools as it climbs until it meets
//! what starlight and the world's own glow keep warm (`sse_air::high`), and
//! from there on the air is as warm as they make it.

use crate::cover::{Air, CoverSettings};
use crate::laws;
use sse_climate::{ebm, ClimateSettings, Conditions};
use sse_core::math as m;

/// An air by height, worked out once and read at any height.
#[derive(Clone, PartialEq, Debug)]
pub struct AirAbove {
    air: Air,
    /// How fast the churned air cools as it climbs, as the air's own law gives it.
    lapse_k_km: f64,
    gravity_m_s2: f64,
    /// Where the churning stops: its height (m) and pressure (bar).
    churned_m: f64,
    churned_bar: f64,
    /// From there up: height (m), warmth (K) and the logarithm of the pressure (bar).
    levels: Vec<[f64; 3]>,
}

const PA: f64 = 1.0e5;

impl AirAbove {
    /// The air of the world of `c` under a star of `star_k`, or one as warm as
    /// the Sun where its light is known and not its colour. None without air.
    pub fn of(
        air: &Air,
        s: &CoverSettings,
        cs: &ClimateSettings,
        c: &Conditions,
        star_k: Option<f64>,
    ) -> Option<AirAbove> {
        let g = c.gravity_m_s2;
        if !(air.pressure_bar > 0.0 && air.t_surface_k > 0.0 && g > 0.0) {
            return None;
        }
        let mut out = AirAbove {
            air: air.clone(),
            lapse_k_km: air.churned_lapse_k_km(s, g),
            gravity_m_s2: g,
            churned_m: 0.0,
            churned_bar: air.pressure_bar,
            levels: vec![],
        };
        let glows_k = c.t_eff_k();
        let skin_k = laws::run("sse.air.high_warmth", &[glows_k, 0.0, 0.0]);
        let mut gases = c.gases.clone();
        if let Some(l) = ebm::liquid(cs, c) {
            // A sea's vapour gets past the coldest air only as far as that
            // air can hold it.
            let (_, cold_bar) = out.churned(out.height_of(skin_k));
            let most = ebm::p_sat(l, skin_k) / (cold_bar * PA);
            let held = gases.entry(l.gas.clone()).or_insert(1.0);
            *held = held.min(most);
        }
        let high = sse_air::high::high(
            &gases,
            &sse_air::high::Under {
                starlight_w_m2: c.kept_flux_w_m2(),
                star_k: star_k.or_else(|| sse_physics::constant_or_shipped("T_sun"))?,
                glows_k,
                gravity_m_s2: g,
                ground_pa: air.pressure_bar * PA,
                molar_kg: air.molar_kg,
                dry: c.liquid.is_none(),
            },
        )
        .ok()?;
        if high.pa.is_empty() {
            return Some(out);
        }
        // The churned air is the warmer of the two up to where they meet.
        let over = |z: f64| {
            let (t, p) = out.churned(z);
            t - high.at(p * PA)
        };
        let meets = sse_physics::warmth::falling_to(0.0, 1.0, out.height_of(skin_k), over);
        let low = meets.unwrap_or(0.0);
        let (t, p) = out.churned(low);
        (out.churned_m, out.churned_bar) = (low, p);
        out.levels.push([low, t, m::ln(p)]);
        let (mut z, mut t0, mut p0) = (low, t, p * PA);
        for (p1, t1) in high
            .pa
            .iter()
            .zip(&high.t_k)
            .filter(|(p1, _)| **p1 < p * PA)
        {
            z += laws::run(
                "sse.air.climb",
                &[0.5 * (t0 + t1), air.molar_kg, g, p0, *p1],
            );
            out.levels.push([z, *t1, m::ln(p1 / PA)]);
            (t0, p0) = (*t1, *p1);
        }
        Some(out)
    }

    /// How high the churned air cools to `t_k`; the ground where it never does.
    // plumbing: the straight line of `sse.surface.air_column`, read backward
    fn height_of(&self, t_k: f64) -> f64 {
        if self.lapse_k_km > 0.0 {
            ((self.air.t_surface_k - t_k) / (self.lapse_k_km / 1000.0)).max(0.0)
        } else {
            0.0
        }
    }

    /// Warmth (K) and pressure (bar) at a height the churning reaches.
    fn churned(&self, z_m: f64) -> (f64, f64) {
        let a = &self.air;
        let x = [
            a.t_surface_k,
            a.pressure_bar,
            a.molar_kg,
            self.lapse_k_km / 1000.0,
            self.gravity_m_s2,
            0.0,
            z_m,
        ];
        let [t, p] = laws::ask_all(&laws::held("sse.surface.air_column"), &x);
        (t, p)
    }

    /// Warmth (K) and pressure (bar) at a height over the datum, m. Above the
    /// last level worked out the air keeps its warmth and thins as it did.
    // plumbing: reads between the levels
    pub fn at(&self, z_m: f64) -> (f64, f64) {
        if z_m <= self.churned_m || self.levels.len() < 2 {
            return self.churned(z_m);
        }
        let l = &self.levels;
        let i = l.partition_point(|x| x[0] <= z_m).clamp(1, l.len() - 1);
        let (a, b) = (l[i - 1], l[i]);
        let u = (z_m - a[0]) / (b[0] - a[0]);
        (
            a[1] + (b[1] - a[1]) * u.min(1.0),
            m::exp(a[2] + (b[2] - a[2]) * u),
        )
    }

    /// Where its weather ends: height (m) and pressure (bar).
    pub fn weather_ends(&self) -> (f64, f64) {
        (self.churned_m, self.churned_bar)
    }
}

#[cfg(test)]
#[path = "air_above_tests.rs"]
mod tests;
