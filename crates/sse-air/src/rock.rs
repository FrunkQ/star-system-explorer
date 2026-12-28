//! What a world's rock takes from its air and gives back (AG4, first form):
//! rain on bare land and sea water in new basalt lay carbon dioxide down as
//! carbonate. Moving plates carry it into the mantle and give part of it
//! back; under a still lid buried crust bakes and gives back all of it.

use crate::gases::{gases, Gases, CO2};
use crate::march::{sphere_m2, Held, Light, Sum, YEAR};
use crate::warmth::Warm;
use sse_core::math as m;
use sse_physics::Law;
use std::sync::Arc;

struct Laws {
    cover: Law,
    runoff: Law,
    uptake: Law,
    stay: Law,
    plates: Law,
    speed: Law,
    plate: Law,
    lid: Law,
    floor: Law,
    held: Law,
    /// Spreading ridge length over a world's circumference.
    ridges: f64,
    ocean_kg: f64,
}

/// How a world's crust turns over at one warmth, a second.
struct Turns {
    /// Share of the crust's carbon given back to the air.
    up: f64,
    /// Share of it carried into the mantle.
    down: f64,
    /// Share of the mantle's carbon breathed out, if its melt can carry it.
    breath: f64,
    /// New basalt that sea water reaches, m3.
    fresh: f64,
    /// Rock melted, kg.
    melt: f64,
}

fn laws() -> Result<Arc<Laws>, String> {
    let kept: Arc<Result<Arc<Laws>, String>> = sse_physics::memo("sse-air.rock", || {
        Ok(Arc::new(Laws {
            cover: sse_physics::law("sse.surface.sea_cover")?,
            runoff: sse_physics::law("sse.atmosphere.land_runoff")?,
            uptake: sse_physics::law("sse.atmosphere.rock_uptake")?,
            stay: sse_physics::law("sse.atmosphere.carbonate_return")?,
            plates: sse_physics::law("sse.heat.plates_move")?,
            speed: sse_physics::law("sse.heat.plate_speed_by_warmth")?,
            plate: sse_physics::law("sse.atmosphere.plate_carbon")?,
            lid: sse_physics::law("sse.atmosphere.lid_carbon")?,
            floor: sse_physics::law("sse.atmosphere.seafloor_uptake")?,
            held: sse_physics::law("sse.melt.carbon_held")?,
            ridges: sse_physics::row("mixtures", "basalt")
                .and_then(|r| {
                    sse_physics::row_number(&r, &["regassing", "ridge_per_circumference"])
                })
                .ok_or("no sheet row for ridges")?,
            ocean_kg: sse_physics::constant_or_shipped("M_ocean_earth")
                .ok_or("no sheet row M_ocean_earth")?,
        }))
    });
    (*kept).clone()
}

/// The most tries at the balance between air and rock, and how near is near
/// enough, as a share.
const ROUNDS: usize = 60;
const NEAR: f64 = 1.0e-4;

impl Sum<'_> {
    /// Carbon dioxide between air, crust and mantle over `dt` seconds to `t`.
    /// Rock answers faster than a step is long, so the amount left in the air
    /// is the one whose own warmth and rain account for the change.
    // plumbing: closes in on where the exchange balances
    pub(crate) fn weathered(&self, t: f64, dt: f64, h: &Held) -> Result<Held, String> {
        let all = h.all_of(CO2) + h.rock + h.mantle;
        let heat = self.sky.ground_heat(t);
        // A world that is all metal has no rock to trade with.
        if all <= 0.0 || heat <= 0.0 || self.world.mantle_kg <= 0.0 {
            return Ok(*h);
        }
        let (laws, g, light) = (laws()?, gases()?, self.sky.light(t)?);
        let oceans = h.sea / laws.ocean_kg;
        let cover = laws.cover.run1(&[oceans])?;
        if h.rock + h.mantle <= 0.0 && h.sea <= 0.0 {
            return Ok(*h);
        }
        let mass = self.world.mass_kg() / self.m_earth;
        let moves = laws.plates.run1(&[heat, oceans, mass])? > 0.0;
        let carries = laws.held.run1(&[self.world.redox_iw])?;
        // What the crust and the mantle hold at the end of the step, if this
        // much is aloft at that end.
        let below = |aloft: f64| -> Result<[f64; 2], String> {
            let mut n = *h;
            n.air[CO2] = aloft;
            n.frost[CO2] = 0.0;
            let (held, warm) = self.settled(t, &n)?;
            let turns = self.turns(&laws, moves, heat, cover, &warm)?;
            let taken = self.taken(&laws, &g, &light, [cover, turns.fresh], &held, &warm)?;
            // A mantle with little oxygen to spare keeps its carbon as
            // graphite: its melt takes no more than it can carry.
            let breath = turns
                .breath
                .min(carries * turns.melt / h.mantle.max(f64::MIN_POSITIVE));
            let rock = (h.rock + dt * taken) / (1.0 + dt * (turns.up + turns.down));
            let mantle = (h.mantle + dt * turns.down * rock) / (1.0 + dt * breath);
            Ok([rock, mantle])
        };
        // How much there would be in all, over what there is.
        let over = |aloft: f64| -> Result<f64, String> {
            let [rock, mantle] = below(aloft)?;
            Ok(aloft + rock + mantle - all)
        };
        // Amounts range over many powers of ten: step out by ratio from what
        // is aloft now, then close in on the balance.
        let least = self.care.nothing_kg;
        let (mut low, mut high) = ((0.0, -all), (all, all));
        let mut at = h.all_of(CO2).clamp(least.min(0.5 * all), 0.999 * all);
        for round in 0..ROUNDS {
            let off = over(at)?;
            *(if off > 0.0 { &mut high } else { &mut low }) = (at, off);
            if high.0 - low.0 <= NEAR * high.0 || high.0 <= least {
                break;
            }
            let ratio = if low.0 > 0.0 {
                high.0 / low.0
            } else {
                f64::MAX
            };
            at = if ratio > 100.0 {
                // Not yet between two near amounts.
                if off > 0.0 {
                    (0.03 * at).max(low.0 * 1.5)
                } else {
                    (30.0 * at).min(m::sqrt(low.0) * m::sqrt(high.0))
                }
            } else if round % 3 == 2 {
                m::sqrt(low.0 * high.0)
            } else {
                // Where a straight line between the two crosses, a hair to
                // the far side of the nearer one so that both close in.
                let line = low.0 + (high.0 - low.0) * (low.1 / (low.1 - high.1));
                let hair = 0.4 * NEAR * high.0;
                let line = if line - low.0 < high.0 - line {
                    line + hair
                } else {
                    line - hair
                };
                line.clamp(low.0 + 0.1 * hair, high.0 - 0.1 * hair)
            };
        }
        let high = high.0;
        // What is not aloft is below, shared as the last balance has it.
        let [rock, mantle] = below(high)?;
        let share = (all - high) / (rock + mantle).max(f64::MIN_POSITIVE);
        let mut n = *h;
        n.air[CO2] = high;
        n.frost[CO2] = 0.0;
        (n.rock, n.mantle) = (rock * share, mantle * share);
        Ok(n)
    }

    fn turns(
        &self,
        laws: &Laws,
        moves: bool,
        heat: f64,
        cover: f64,
        warm: &Warm,
    ) -> Result<Turns, String> {
        let w = self.world;
        if moves {
            let speed = laws.speed.run1(&[warm.t_k])?;
            let mut out = [0.0; 5];
            laws.plate.run_into(
                &[
                    speed,
                    w.radius_m,
                    cover,
                    w.gravity_m_s2,
                    w.mantle_kg,
                    laws.ridges,
                ],
                &mut out,
            )?;
            let [up, down, breath, fresh, melt] = out;
            return Ok(Turns {
                up,
                down,
                breath,
                fresh,
                melt,
            });
        }
        let mut out = [0.0; 2];
        laws.stay.run_into(&[heat, warm.t_k], &mut out)?;
        let [stay, burial] = out;
        let mut out = [0.0; 3];
        laws.lid
            .run_into(&[burial, w.radius_m, cover, w.mantle_kg], &mut out)?;
        let [breath, fresh, melt] = out;
        Ok(Turns {
            // Ground hotter than carbonate can stand holds none at all.
            up: 1.0 / stay.max(YEAR),
            down: 0.0,
            breath,
            fresh,
            melt,
        })
    }

    /// Carbon dioxide the world's wet land and new sea floor take in a second,
    /// kg. None where no water runs: a frozen or dry world, or one past
    /// boiling.
    fn taken(
        &self,
        laws: &Laws,
        g: &Gases,
        light: &Light,
        [cover, fresh]: [f64; 2],
        h: &Held,
        warm: &Warm,
    ) -> Result<f64, String> {
        let full = g.water_full_pa(warm.t_k);
        if h.sea <= 0.0 || warm.t_k <= g.water_melts_k || !full.is_finite() {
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
        let floor = if fresh > 0.0 {
            laws.floor.run1(&[fresh, co2_pa, warm.t_k])?
        } else {
            0.0
        };
        Ok((each * (1.0 - cover) * area + floor) * g.molar_kg[CO2])
    }
}
