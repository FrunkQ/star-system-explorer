//! AS2, sound in a gas: how sound travels through a world's own air, for the
//! sound engine (`packages/sound`) to play a clip through.
//!
//! Every law is a block of the `sound` family (`sse.sound.*`, base physics);
//! each gas's numbers are rows of the weather pack (`weather.sound`). What is
//! here sums over the air's gases and runs the blocks band by band. Nothing
//! assumes Earth: the air is the given world's mix, pressure and temperature.
//!
//! - A gas's shaking takes up heat, but only after a wait. Notes slower than
//!   the wait meet a heavier heat capacity than notes quicker than it, so
//!   pitch changes both the speed and the loss.
//! - The wait is a measured pair's where the pack holds one, else Millikan
//!   and White's estimate; [`SoundAir::estimated`] names the gases it had to
//!   estimate.

use crate::conditions::Conditions;
use crate::WeatherSettings;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_physics::Law;
use std::collections::BTreeMap;

/// `weather.sound` in the pack.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SoundSettings {
    #[serde(default)]
    pub about: String,
    pub bands: Bands,
    /// The pitch a shout's reach is worked at, Hz.
    pub shout_hz: f64,
    /// For a gas with no row.
    pub default_bulk_over_shear: f64,
    pub gases: BTreeMap<String, SoundGas>,
    pub pairs: Vec<LagPair>,
}

/// The pitches the air is worked out at, evenly spaced by ear.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Bands {
    pub from_hz: f64,
    pub per_octave: u32,
    pub count: u32,
    #[serde(default)]
    pub source: String,
}

/// What sound reads of one gas.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SoundGas {
    /// Each way the molecule shakes: the temperature it wakes at, K, and how many equal ways.
    pub vibrations_k: Vec<[f64; 2]>,
    /// Extra stickiness from spinning molecules, over the plain viscosity.
    pub bulk_over_shear: f64,
    #[serde(default)]
    pub source: String,
}

/// How long `gas` takes to start shaking when `by` bumps it, as measured.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LagPair {
    pub gas: String,
    pub by: String,
    /// Pressure times the wait, Pa s, at `at_k`.
    pub lag_pa_s: f64,
    pub at_k: f64,
    /// Landau and Teller's steepness (0 where only one temperature was measured).
    pub steepness: f64,
    /// Above this temperature the estimate is used instead.
    pub to_k: f64,
    #[serde(default)]
    pub source: String,
}

/// One pitch through the air.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SoundBand {
    pub hz: f64,
    pub speed_m_s: f64,
    /// The wave's height falls by e over 1 / this many metres (nepers per metre).
    pub loss_per_m: f64,
}

/// What the air does to a voice in it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct VoiceAir {
    /// The lowest note the mouth and throat ring at, Hz.
    pub tract_hz: f64,
    /// The voice's own note over its note with no air to push.
    pub fold_share: f64,
    /// Pressure of a shout at one metre, Pa.
    pub shout_pa: f64,
    /// How far the shout can be made out in still air, m.
    pub shout_reach_m: f64,
}

/// The air as sound meets it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SoundAir {
    pub temperature_k: f64,
    pub pressure_bar: f64,
    pub density_kg_m3: f64,
    /// Shares by mole, with the vapour the air holds over the world's own sea.
    pub gases: BTreeMap<String, f64>,
    pub bands: Vec<SoundBand>,
    pub voice: VoiceAir,
    /// Gases that shake enough to matter whose wait is an estimate, not a measurement.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub estimated: Vec<String>,
}

/// The sound laws held once for the bands.
struct Laws {
    heat: Law,
    estimate: Law,
    measured: Law,
    lagging: Law,
    wave: Law,
    viscous: Law,
}

impl Laws {
    fn take() -> Result<Laws, String> {
        let law = sse_physics::law;
        Ok(Laws {
            heat: law("sse.sound.vibration_heat")?,
            estimate: law("sse.sound.relaxation_estimate")?,
            measured: law("sse.sound.relaxation_measured")?,
            lagging: law("sse.sound.lagging_heat")?,
            wave: law("sse.sound.wave")?,
            viscous: law("sse.sound.viscous_loss")?,
        })
    }
}

/// One gas's shaking in this air: its heat (for a mole of air) and how fast it wakes.
struct Shaking {
    heat: f64,
    rate: f64,
}

/// A share of R below which a gas's shaking changes nothing anyone could hear.
const HEARD_HEAT: f64 = 1e-3;

/// The air at a place `t_k` warm, with the vapour its own sea gives it.
// plumbing: shares by mole; the vapour curve and the humidity are the climate's.
pub fn moist_gases(s: &WeatherSettings, c: &Conditions, t_k: f64) -> BTreeMap<String, f64> {
    let mut gases: BTreeMap<String, f64> = c
        .gases
        .iter()
        .filter(|(_, x)| **x > 0.0)
        .map(|(g, x)| (g.clone(), *x))
        .collect();
    if let Some(sub) = c.liquid.as_deref().and_then(|l| s.climate.substance(l)) {
        let mut here = c.clone();
        here.t_surface_k = t_k;
        let x = crate::circulation::vapour_share(s, &here, sub).clamp(0.0, 1.0);
        // A share the world's air is given stands; the sea only fills in one it lacks.
        gases.entry(sub.gas.clone()).or_insert(x);
    }
    let all: f64 = gases.values().sum();
    if all > 0.0 {
        gases.values_mut().for_each(|x| *x /= all);
    }
    gases
}

/// How sound travels at `t_k` in the world's air. None with no air to carry it,
/// or when the physics in force has no sound blocks.
// plumbing: sums the gases by mole and runs the sound blocks band by band.
pub fn sound_air(s: &WeatherSettings, c: &Conditions, t_k: f64) -> Option<SoundAir> {
    let pa = c.pressure_bar * 1.0e5;
    if pa <= 0.0 || t_k <= 0.0 || c.gases.values().all(|x| *x <= 0.0) {
        return None;
    }
    let ss = &s.sound;
    let laws = Laws::take().ok()?;
    let gases = moist_gases(s, c, t_k);
    let physics = sse_physics::in_force();
    let molar = |g: &str| {
        physics
            .sheet()
            .molar_mass_kg_mol(g)
            .unwrap_or(c.mean_molar_kg)
    };
    let molar_kg: f64 = gases.iter().map(|(g, x)| x * molar(g)).sum();
    let mut moist = c.clone();
    moist.gases = gases.clone();
    let cp = sse_climate::air_heat::air_cp_molar(&s.climate, &moist, t_k);
    let mu = sse_climate::saltation::viscosity(&s.climate.saltation, &gases, molar_kg, t_k);
    let rho = sse_physics::run("sse.air.ideal_gas_density", &[pa, molar_kg, t_k]).ok()?[0];
    let bulk: f64 = gases
        .iter()
        .map(|(g, x)| {
            x * ss
                .gases
                .get(g)
                .map_or(ss.default_bulk_over_shear, |r| r.bulk_over_shear)
        })
        .sum();

    // Which gases shake, and how fast each wakes among the others' bumps.
    let r_gas = sse_physics::constant_or_base("R_gas")?;
    let mut shaking = vec![];
    let mut estimated = vec![];
    for (g, x) in &gases {
        let Some(row) = ss.gases.get(g) else { continue };
        let lowest = row
            .vibrations_k
            .iter()
            .fold(f64::INFINITY, |a, v| a.min(v[0]));
        if !lowest.is_finite() {
            continue;
        }
        let mut heat = 0.0;
        for v in &row.vibrations_k {
            heat += x * laws.heat.run1(&[v[0], v[1], t_k]).ok()?;
        }
        let (mut rate, mut guessed) = (0.0, 0.0);
        for (by, y) in &gases {
            let pair = ss
                .pairs
                .iter()
                .find(|p| &p.gas == g && &p.by == by && t_k <= p.to_k);
            let lag = match pair {
                Some(p) => laws
                    .measured
                    .run1(&[p.lag_pa_s, p.at_k, p.steepness, t_k])
                    .ok()?,
                None => laws
                    .estimate
                    .run1(&[lowest, 1000.0 * molar(g), 1000.0 * molar(by), t_k])
                    .ok()?,
            };
            let r = y * pa / lag;
            rate += r;
            if pair.is_none() {
                guessed += r;
            }
        }
        // Mostly a guess, and it matters.
        if guessed > 0.5 * rate && heat > HEARD_HEAT * r_gas {
            estimated.push(g.clone());
        }
        if heat > 0.0 && rate > 0.0 {
            shaking.push(Shaking { heat, rate });
        }
    }

    let at = |hz: f64| -> Option<SoundBand> {
        let (mut left_out, mut out_of_step) = (0.0, 0.0);
        let mut lag = [0.0; 2];
        for k in &shaking {
            laws.lagging
                .run_into(&[k.heat, k.rate, hz], &mut lag)
                .ok()?;
            left_out += lag[0];
            out_of_step += lag[1];
        }
        let mut wave = [0.0; 2];
        laws.wave
            .run_into(&[cp, left_out, out_of_step, molar_kg, t_k, hz], &mut wave)
            .ok()?;
        let viscous = laws.viscous.run1(&[mu, bulk, rho, wave[0], hz, cp]).ok()?;
        Some(SoundBand {
            hz,
            speed_m_s: wave[0],
            loss_per_m: wave[1] + viscous,
        })
    };
    let bands = (0..ss.bands.count)
        .map(|i| {
            let octaves = i as f64 / ss.bands.per_octave.max(1) as f64;
            at(ss.bands.from_hz * m::pow(2.0, octaves))
        })
        .collect::<Option<Vec<_>>>()?;
    let shout = at(ss.shout_hz)?;
    let run = |id: &str, x: &[f64]| sse_physics::run(id, x).ok().map(|v| v[0]);
    let shout_pa = run("sse.sound.source_pressure", &[rho])?;
    Some(SoundAir {
        temperature_k: t_k,
        pressure_bar: c.pressure_bar,
        density_kg_m3: rho,
        gases,
        voice: VoiceAir {
            tract_hz: run("sse.sound.tract_resonance", &[shout.speed_m_s])?,
            fold_share: run("sse.sound.fold_pitch", &[rho])?,
            shout_pa,
            shout_reach_m: run("sse.sound.shout_reach", &[shout_pa, shout.loss_per_m])?,
        },
        bands,
        estimated,
    })
}

#[cfg(test)]
#[path = "sound_air_tests.rs"]
mod tests;
