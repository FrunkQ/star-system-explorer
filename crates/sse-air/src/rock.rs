//! What a world's rock takes from its air and gives back (AG4, first form):
//! rain dissolves bare land and lays carbon dioxide down as carbonate; buried
//! crust bakes and breathes it out again.

use crate::gases::{gases, Gases, CO2};
use crate::march::{sphere_m2, Held, Light, Sum};
use crate::warmth::Warm;
use sse_physics::Law;
use std::sync::Arc;

struct Laws {
    cover: Law,
    runoff: Law,
    uptake: Law,
    stay: Law,
}

fn laws() -> Result<Arc<Laws>, String> {
    let kept: Arc<Result<Arc<Laws>, String>> = sse_physics::memo("sse-air.rock", || {
        Ok(Arc::new(Laws {
            cover: sse_physics::law("sse.surface.sea_cover")?,
            runoff: sse_physics::law("sse.atmosphere.land_runoff")?,
            uptake: sse_physics::law("sse.atmosphere.rock_uptake")?,
            stay: sse_physics::law("sse.atmosphere.carbonate_return")?,
        }))
    });
    (*kept).clone()
}

/// Halvings of the span from no carbon dioxide aloft to all there is.
const HALVINGS: usize = 40;

impl Sum<'_> {
    /// Carbon dioxide between air and rock over `dt` seconds to `t`. Rock
    /// answers faster than a step is long, so the amount left in the air is
    /// the one whose own warmth and rain account for the change.
    // plumbing: halves the span where the exchange balances
    pub(crate) fn weathered(&self, t: f64, dt: f64, h: &Held) -> Result<Held, String> {
        let all = h.all_of(CO2) + h.rock;
        let heat = self.sky.ground_heat(t);
        if all <= 0.0 || heat <= 0.0 {
            return Ok(*h);
        }
        let (laws, g, light) = (laws()?, gases()?, self.sky.light(t)?);
        let ocean = sse_physics::constant_or_shipped("M_ocean_earth")
            .ok_or("no sheet row M_ocean_earth")?;
        let land = 1.0 - laws.cover.run1(&[h.sea / ocean])?;
        if h.rock <= 0.0 && (h.sea <= 0.0 || land <= 0.0) {
            return Ok(*h);
        }
        let with = |aloft: f64| {
            let mut n = *h;
            n.air[CO2] = aloft;
            n.frost[CO2] = 0.0;
            n.rock = all - aloft;
            n
        };
        // How much more is aloft than the exchange can account for.
        let over = |aloft: f64| -> Result<f64, String> {
            let n = with(aloft);
            let (held, warm) = self.settled(t, &n)?;
            let stay = laws.stay.run1(&[heat, warm.t_k])?;
            let back = if stay > 0.0 { n.rock / stay } else { 0.0 };
            let taken = self.taken(&laws, &g, &light, land, &held, &warm)?;
            Ok(aloft - h.all_of(CO2) - dt * (back - taken))
        };
        let (mut low, mut high) = (0.0, all);
        for _ in 0..HALVINGS {
            // Amounts range over many powers of ten: halve by ratio.
            let mid = if low > 0.0 {
                sse_core::math::sqrt(low * high)
            } else {
                1.0e-3 * high
            };
            if over(mid)? > 0.0 {
                high = mid;
            } else {
                low = mid;
            }
            if high - low <= 1.0e-4 * high || high <= self.care.nothing_kg {
                break;
            }
        }
        Ok(with(high))
    }

    /// Carbon dioxide the world's wet land takes in a second, kg. None where
    /// no water runs: a frozen, dry or drowned world, or one past boiling.
    fn taken(
        &self,
        laws: &Laws,
        g: &Gases,
        light: &Light,
        land: f64,
        h: &Held,
        warm: &Warm,
    ) -> Result<f64, String> {
        let full = g.water_full_pa(warm.t_k);
        if h.sea <= 0.0 || land <= 0.0 || warm.t_k <= g.water_melts_k || !full.is_finite() {
            return Ok(0.0);
        }
        let w = self.world;
        let area = sphere_m2(w.radius_m);
        let weigh = self.ground(light.all).gravity_m_s2 / area;
        let mean = h.dry() / g.moles(&h.air);
        let co2_pa = h.air[CO2] * weigh * mean / g.molar_kg[CO2];
        let absorbed = light.all * (1.0 - w.albedo) / 4.0;
        let runoff = laws
            .runoff
            .run1(&[absorbed, warm.t_k, full, warm.pressure_pa])?;
        let each = laws.uptake.run1(&[warm.t_k, co2_pa, runoff])?;
        Ok(each * land * area * g.molar_kg[CO2])
    }
}
