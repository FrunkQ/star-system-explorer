//! A star's path from where it is and how it moves at one moment: what a
//! measured star needs, where a drawn one has its path drawn
//! (`Stars::system`). The path is the same kind (an epicycle, `Orbit`), so
//! everything that reads a drawn star reads a measured one.
//!
//! the rotation curve   -> how fast it sways          sse.starpath.sway_rate
//! the disc's matter    -> how fast it bobs           sse.starpath.bob_rate
//! where and how fast   -> the circle it sways about  sse.starpath.guiding_circle
//! off that circle      -> its sway in and out        sse.starpath.sway
//! off the disc's plane -> its bob through the disc   sse.starpath.sway
//!
//! The blocks work in SI; `Orbit` holds pc and Myr.

use crate::stars::{Orbit, Stars};
use sse_core::math as m;
use sse_core::quantity::consts::{G, GM_SUN};
use sse_core::sheet::{PC, YR_JULIAN};

const MYR: f64 = 1.0e6 * YR_JULIAN;

fn block<const N: usize>(id: &str, inputs: &[f64]) -> Result<[f64; N], String> {
    let mut out = [0.0; N];
    sse_physics::law(id)?.run_into(inputs, &mut out)?;
    Ok(out)
}

impl Stars<'_> {
    /// The motion of a round orbit at a place: the disc's own turning there,
    /// pc per Myr.
    // plumbing: the rotation curve's speed, along the disc.
    pub fn round_orbit(&self, p: [f64; 3]) -> [f64; 3] {
        let r = m::hypot(p[0], p[1]).max(1.0e-9);
        let k = self.env.circular(r / 1000.0).0 * 1000.0 * MYR / PC;
        [-k * p[1] / r, k * p[0] / r, 0.0]
    }

    /// The path through `xyz` (pc) at `v` (pc per Myr) at the galaxy's time
    /// `t` (Myr, as `Orbit` counts it). The rates are those at the star's own
    /// radius, as a drawn star's are.
    pub fn path_through(&self, xyz: [f64; 3], v: [f64; 3], t: f64) -> Result<Orbit, String> {
        let (at, v) = (xyz.map(|x| x * PC), v.map(|x| x * PC / MYR));
        let r = m::hypot(at[0], at[1]);
        let phi = m::atan2(at[1], at[0]);
        let out = (v[0] * at[0] + v[1] * at[1]) / r;
        let round = (v[1] * at[0] - v[0] * at[1]) / r;
        let (curve, slope) = self.env.circular(r / PC / 1000.0);
        let omega = curve * 1000.0 / r;
        let density = self.params.midplane_density * GM_SUN / G / (PC * PC * PC);
        let [kappa] = block("sse.starpath.sway_rate", &[slope, omega])?;
        let [nu] = block("sse.starpath.bob_rate", &[density])?;
        let [guide] = block("sse.starpath.guiding_circle", &[r, round, omega])?;
        let [amp_r, phase_r] = block("sse.starpath.sway", &[r - guide, out, kappa])?;
        let [amp_z, phase_z] = block("sse.starpath.sway", &[at[2], v[2], nu])?;
        let mut path = Orbit::of_parts(
            t,
            [guide, amp_r, amp_z].map(|x| x / PC),
            [phase_r, phase_z],
            [omega, kappa, nu].map(|w| w * MYR),
        );
        // Turned so that it passes the star where it stands.
        path.phi0 = phi - path.free_at(t).1;
        Ok(path)
    }
}
