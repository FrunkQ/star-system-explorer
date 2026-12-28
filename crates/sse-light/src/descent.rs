//! Light down a column of air ("From here" FH2): how much of a star's light
//! reaches each level of a layered air, straight from the star and
//! scattered, how much comes back up from below, and how much the air and
//! its clouds glow by their own heat, wavelength by wavelength.
//!
//! Nothing here names a world, a gas or a cloud. A layer is a temperature,
//! the gas's optical depth and scattering share at each wavelength, and
//! (where cloud or haze is in it) the particles' optical depth, scattering
//! share, asymmetry and how much of the sky they cover. A giant is a column
//! with no ground under it; the bottom stands for the air going on below.
//!
//! The physics is four formula blocks in `packs/base-physics/formulas/light.json`:
//! - `sse.light.slab_reflectance`: each layer's diffuse reflectance and
//!   transmission (two-stream, Meador and Weaver 1980);
//! - `sse.light.add_layer`: the adding method, light bouncing between the
//!   layers above a level and those below it;
//! - `sse.light.layer_glow`: a layer's own light by Kirchhoff's law, what it
//!   does not reflect or let through it absorbs, and it sends out that share
//!   of a black body's light at its temperature, half each way;
//! - `sse.light.beam_through`: the star's beam straight through a layer.
//!
//! So the glow of hot gas is not a separate model: the same rows that dim the
//! daylight also emit, and gas that absorbs nothing at a wavelength sends out
//! nothing at it (FH design 4.2, step 4).
//!
//! Each level's light comes from the two sweeps of the adding method: going
//! down, the reflectance of everything above a level seen from below and the
//! light that would arrive from above if nothing below reflected; going up,
//! the same for everything below. At each level the two meet:
//! D = (D₀ + A U₀) / (1 − A B), U = (U₀ + B D₀) / (1 − A B).

use crate::colour::run;
use serde::{Deserialize, Serialize};

/// A layer thick enough to stand for air going on below sight.
const DEEP_TAU: f64 = 1.0e6;

/// Particles in a layer: cloud or haze.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Particles {
    /// Optical depth at each wavelength.
    pub tau: Vec<f64>,
    /// Share of the light taken out that is scattered, at each wavelength.
    pub omega: Vec<f64>,
    pub asymmetry: f64,
    /// Share of the sky the particles cover (a deck's cover); the rest of the
    /// layer is clear gas.
    pub cover: f64,
}

/// One layer of the column, top down.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Layer {
    pub t_k: f64,
    /// The gas's optical depth through the layer at each wavelength
    /// (scattering and absorption together).
    pub gas_tau: Vec<f64>,
    /// The gas's share of that which is scattering.
    pub gas_omega: Vec<f64>,
    /// Cloud and haze in the layer, merged (each sums into the optical
    /// depth, the scattering shares and asymmetries weighted by scattering).
    pub particles: Option<Particles>,
}

/// The light arriving at the top and what lies under the bottom.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Lighting {
    pub wavelengths_m: Vec<f64>,
    /// The star's light on a surface square to it at the top of the air,
    /// W m⁻² per metre of wavelength.
    pub star: Vec<f64>,
    /// Cosine of the star's angle from straight up.
    pub mu0: f64,
    /// Temperature of the air going on below the bottom layer, K.
    pub deep_t_k: f64,
    /// The share of light the ground under the bottom layer sends back, as a
    /// matt surface at `deep_t_k`; none: the air goes on below.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ground: Option<f64>,
}

/// The light at every level, top (level 0) to bottom (level = layers),
/// W m⁻² per metre of wavelength, at each wavelength.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Fluxes {
    /// Straight from the star, on flat ground.
    pub direct: Vec<Vec<f64>>,
    /// Coming down, scattered and glowing (the direct beam not counted).
    pub down: Vec<Vec<f64>>,
    /// Coming up from below.
    pub up: Vec<Vec<f64>>,
    /// The star's optical depth from the top to each level (straight down).
    pub tau_from_top: Vec<Vec<f64>>,
}

/// One layer at one wavelength: its reflectance, transmission, its glow each
/// way and its straight-through share of the beam.
#[derive(Clone, Copy, Debug)]
struct Part {
    r: f64,
    t: f64,
    glow: f64,
    beam: f64,
    tau: f64,
}

fn slab(tau: f64, omega: f64, g: f64) -> Result<(f64, f64), String> {
    let s = run(
        "sse.light.slab_reflectance",
        &[tau.max(0.0), omega.clamp(0.0, 1.0), g.clamp(-1.0, 1.0)],
    )?;
    Ok((s[0].clamp(0.0, 1.0), s[1].clamp(0.0, 1.0)))
}

/// The gas and the particles in a clouded part of a layer, as one medium:
/// the optical depths add; scattering shares and asymmetry weighted.
fn merged(gt: f64, gw: f64, p: &Particles, i: usize) -> (f64, f64, f64) {
    let (pt, pw) = (p.tau[i].max(0.0), p.omega[i].clamp(0.0, 1.0));
    let tau = gt + pt;
    let scat = gw * gt + pw * pt;
    let omega = if tau > 0.0 { scat / tau } else { 1.0 };
    let g = if scat > 0.0 {
        pw * pt * p.asymmetry / scat
    } else {
        0.0
    };
    (tau, omega, g)
}

fn part(layer: &Layer, i: usize, lambda_m: f64, mu0: f64) -> Result<Part, String> {
    let (gt, gw) = (
        layer.gas_tau[i].max(0.0),
        layer.gas_omega[i].clamp(0.0, 1.0),
    );
    let (rc, tc) = slab(gt, gw, 0.0)?;
    let beam_clear = run("sse.light.beam_through", &[gt, mu0])?[0];
    let (r, t, beam, tau) = match &layer.particles {
        Some(p) if p.cover > 0.0 => {
            let c = p.cover.min(1.0);
            let (tau, om, g) = merged(gt, gw, p, i);
            let (rp, tp) = slab(tau, om, g)?;
            let beam_p = run("sse.light.beam_through", &[tau, mu0])?[0];
            // Partly covered: the cloud's share sends back and lets through as
            // the cloud does, the rest as the clear gas (as the colour sum).
            (
                c * rp + (1.0 - c) * rc,
                c * tp + (1.0 - c) * tc,
                c * beam_p + (1.0 - c) * beam_clear,
                c * tau + (1.0 - c) * gt,
            )
        }
        _ => (rc, tc, beam_clear, gt),
    };
    let b = crate::planck(lambda_m, layer.t_k);
    let glow = run("sse.light.layer_glow", &[r, t, b])?[0];
    Ok(Part {
        r,
        t,
        glow,
        beam,
        tau,
    })
}

/// The light at every level of the column.
pub fn solve(layers: &[Layer], light: &Lighting) -> Result<Fluxes, String> {
    let nw = light.wavelengths_m.len();
    if light.star.len() != nw {
        return Err("the star's light is needed at every wavelength".into());
    }
    if layers.iter().any(|l| {
        l.gas_tau.len() != nw
            || l.gas_omega.len() != nw
            || l.particles
                .as_ref()
                .is_some_and(|p| p.tau.len() != nw || p.omega.len() != nw)
    }) {
        return Err("every layer is needed at every wavelength".into());
    }
    if !(light.mu0 > 0.0 && light.mu0 <= 1.0) {
        return Err("the star must stand above the horizon (mu0 in 0 to 1)".into());
    }
    let n = layers.len();
    let mut direct = vec![vec![0.0; nw]; n + 1];
    let mut down = vec![vec![0.0; nw]; n + 1];
    let mut up = vec![vec![0.0; nw]; n + 1];
    let mut tau_from_top = vec![vec![0.0; nw]; n + 1];
    let last = layers.last();
    for w in 0..nw {
        let lambda = light.wavelengths_m[w];
        let parts = layers
            .iter()
            .map(|l| part(l, w, lambda, light.mu0))
            .collect::<Result<Vec<_>, String>>()?;
        // The star's beam, level by level; what it loses to scattering is
        // what feeds the scattered light, so the layers take it in as light
        // from above with the beam (the two-stream total), and the beam is
        // taken out again at each level.
        let mut beam = vec![0.0; n + 1];
        beam[0] = light.mu0 * light.star[w];
        for (i, p) in parts.iter().enumerate() {
            beam[i + 1] = beam[i] * p.beam;
            tau_from_top[i + 1][w] = tau_from_top[i][w] + p.tau;
        }
        // Going down: A, the reflectance of everything above a level seen
        // from below; D0, the light down at it if nothing below reflected.
        let mut a = vec![0.0; n + 1];
        let mut d0 = vec![0.0; n + 1];
        d0[0] = beam[0];
        for (i, p) in parts.iter().enumerate() {
            let k = 1.0 - a[i] * p.r;
            let into = if k > 0.0 {
                (d0[i] + a[i] * p.glow) / k
            } else {
                d0[i]
            };
            d0[i + 1] = p.t * into + p.glow;
            a[i + 1] = crate::column::add(p.r, p.t, a[i])?;
        }
        // Under the bottom: the air going on below, as deep as sight, with
        // the bottom layer's make-up and the deep temperature.
        let (rd, ed) = match (light.ground, last) {
            (Some(r), _) => {
                let b = crate::planck(lambda, light.deep_t_k);
                (r, 2.0 * run("sse.light.layer_glow", &[r, 0.0, b])?[0])
            }
            (None, Some(l)) => {
                let (om, g) = match &l.particles {
                    Some(p) if p.cover > 0.0 => {
                        let (_, om, g) = merged(l.gas_tau[w], l.gas_omega[w], p, w);
                        (om, g)
                    }
                    _ => (l.gas_omega[w], 0.0),
                };
                let (r, t) = slab(DEEP_TAU, om, g)?;
                let b = crate::planck(lambda, light.deep_t_k);
                // A floor glows only upward: both halves of the layer's glow.
                (r, 2.0 * run("sse.light.layer_glow", &[r, t, b])?[0])
            }
            (None, None) => (0.0, 0.0),
        };
        // Going up: B, the reflectance of everything below a level seen from
        // above; U0, the light up at it if nothing above reflected.
        let mut b = vec![0.0; n + 1];
        let mut u0 = vec![0.0; n + 1];
        b[n] = rd;
        u0[n] = ed;
        for i in (0..n).rev() {
            let p = parts[i];
            let k = 1.0 - b[i + 1] * p.r;
            let into = if k > 0.0 {
                (u0[i + 1] + b[i + 1] * p.glow) / k
            } else {
                u0[i + 1]
            };
            u0[i] = p.t * into + p.glow;
            b[i] = crate::column::add(p.r, p.t, b[i + 1])?;
        }
        for i in 0..=n {
            let k = 1.0 - a[i] * b[i];
            let (dt, ut) = if k > 1e-12 {
                ((d0[i] + a[i] * u0[i]) / k, (u0[i] + b[i] * d0[i]) / k)
            } else {
                (d0[i], u0[i])
            };
            direct[i][w] = beam[i];
            down[i][w] = (dt - beam[i]).max(0.0);
            up[i][w] = ut.max(0.0);
        }
    }
    Ok(Fluxes {
        direct,
        down,
        up,
        tau_from_top,
    })
}
