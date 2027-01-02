//! Fresh ice that settles on a world's ground (PQ12): what keeps old icy
//! ground bright against IG1's dark lag. Two sources, both from facts the
//! kernel already has, never a per-world number:
//!
//! 1. **Its own plumes' fallout.** A world venting vapour through cracks
//!    ([`crate::plumes`]) throws up ice grains with it; the slow ones snow
//!    back over it (block `sse.surface.plume_fallout`).
//! 2. **Ring grains met on the orbit.** The fast grains escape and spread
//!    into a ring round the host planet (not round a star, where they drift
//!    off and meet nothing in particular), densest at the feeding moon's orbit
//!    (`sse.surface.ring_reach`); every moon the ring reaches sweeps a share
//!    in proportion to its cross-section times the ring's density there
//!    (`sse.surface.ring_deposit`). The feeding moon is one of the sweepers.
//!
//! The settling rate goes into the lag block (`sse.surface.ice_dust_lag`),
//! which buries the lag as fast as fresh ice covers it. Seasonal frost from
//! a thin air (Triton, Pluto) is a third source not built yet: the climate's
//! exchange would supply it (fudge register).

use crate::{Body, SurfaceEnvelope, RHO_ICE, R_EARTH_M};
use serde::{Deserialize, Serialize};
use sse_core::draw::Seed;
use sse_core::math as m;

/// Fresh ice settling on one world's ground.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct FreshIce {
    /// Mass of ice settling per square metre each second, averaged over the
    /// whole ground, kg m⁻² s⁻¹.
    pub kg_m2_s: f64,
    /// Of which from its own plumes falling back.
    pub fallout_kg_m2_s: f64,
    /// Of which from ring grains swept from its orbit.
    pub ring_kg_m2_s: f64,
    pub why: Vec<String>,
}

/// A mass of ice per square metre each second as millimetres a thousand years.
fn mm_kyr(kg_m2_s: f64) -> f64 {
    kg_m2_s / RHO_ICE * 1000.0 * 1000.0 * sse_core::sheet::YR_JULIAN
}

fn run(id: &str, inputs: &[f64]) -> Vec<f64> {
    sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))
}

/// Ice grains a world's plumes throw off faster than escape, kg/s, and their
/// fallout over its own ground, kg m⁻² s⁻¹; None when it has no plumes.
fn plume_ice(b: &Body, env: &SurfaceEnvelope, seed: &Seed) -> Option<(f64, f64)> {
    let p = crate::plumes::plumes(b, env, seed)?;
    let r = b.radius_earth * R_EARTH_M;
    let o = run(
        "sse.surface.plume_fallout",
        &[p.vapour_kg_s, p.grain_speed_m_s, p.escape_speed_m_s, r],
    );
    // IF2: only grains that fly as far as the world is wide snow on all of it;
    // slower ones land beside their cracks (`crate::tide_cracks`).
    let far = run(
        "sse.icy.crack_stain",
        &[p.grain_speed_m_s, env.gravity_m_s2, 0.0, 0.0],
    )[0];
    let all_round = run("sse.surface.outweighs", &[2.0 * far, r])[0];
    Some((o[0], o[1] * all_round))
}

/// Fresh ice settling on `worlds[i]`, or None when nothing settles there.
/// `worlds` is every surface body of the system with its envelope; a moon's
/// siblings are the worlds with the same parent address.
pub fn fresh_ice(worlds: &[(&Body, &SurfaceEnvelope)], i: usize, seed: &Seed) -> Option<FreshIce> {
    let (b, env) = *worlds.get(i)?;
    if b.deep_envelope {
        return None;
    }
    let mut why = vec![];
    let mut fallout = 0.0;
    let mut ring = 0.0;
    if let Some((_, f)) = plume_ice(b, env, seed).filter(|x| x.1 > 0.0) {
        fallout = f;
        why.push(format!(
            "Its own plumes snow ice back over it, about {:.2} mm a thousand years.",
            mm_kyr(f)
        ));
    }
    // Ring grains: every sibling (and itself) that throws ice off feeds a
    // ring; the siblings sweep it.
    // A ring stays round a planet; grains thrown off a world that circles a
    // star drift off round the star and meet nothing in particular.
    let round_planet = |o: &&crate::Orbit| o.host_msun < crate::weathering::STAR_MSUN;
    if let (Some(host), Some(o)) = (b.address.parent(), b.orbit.as_ref().filter(round_planet)) {
        let sibs: Vec<(&Body, &SurfaceEnvelope, f64)> = worlds
            .iter()
            .filter(|(x, _)| x.address.parent().as_ref() == Some(&host))
            .filter_map(|(x, e)| x.orbit.as_ref().map(|o| (*x, *e, o.a_au)))
            .filter(|(_, _, a)| *a > 0.0)
            .collect();
        for (src, se, a0) in &sibs {
            let Some((esc, _)) = plume_ice(src, se, seed).filter(|x| x.0 > 0.0) else {
                continue;
            };
            let swept: f64 = sibs
                .iter()
                .map(|(x, _, a)| {
                    let r = x.radius_earth * R_EARTH_M;
                    run("sse.surface.ring_reach", &[*a, *a0])[0] * m::PI * r * r
                })
                .sum();
            let w = run("sse.surface.ring_reach", &[o.a_au, *a0])[0];
            let f = run("sse.surface.ring_deposit", &[esc, w, swept])[0];
            if f <= 0.0 {
                continue;
            }
            ring += f;
            // Said only when it shows at the precision written.
            if mm_kyr(f) < 5.0e-5 {
                continue;
            }
            why.push(format!(
                "{} throws off {:.3} kg of ice grains a second into a ring round {host}; {} sweeps up about {:.4} mm a thousand years of it.",
                if src.address == b.address { "It".to_string() } else { src.label.clone() },
                esc,
                if src.address == b.address { "it" } else { "this world" },
                mm_kyr(f)
            ));
        }
    }
    let total = fallout + ring;
    (total > 0.0).then_some(FreshIce {
        kg_m2_s: total,
        fallout_kg_m2_s: fallout,
        ring_kg_m2_s: ring,
        why,
    })
}

#[cfg(test)]
#[path = "fresh_ice_tests.rs"]
mod tests;
