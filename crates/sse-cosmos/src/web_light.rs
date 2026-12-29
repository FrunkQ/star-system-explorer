//! V9w: the web's light. Matter in the cosmic web only shines where it has
//! fallen into haloes deep enough to hold galaxies; voids and sheets are dark
//! gas and dark matter. This gives the galaxies inside a cube of the web
//! (`Web::volume`) from the same seed and the same fields:
//! - which haloes: G2's catalogue (`Haloes::cell_above`), cell by cell, from a
//!   mass floor up (`WebLightParams::floor_msun`), exactly the haloes the
//!   cluster map shows there;
//! - where: each halo sits on the peak of the starting field it collapsed
//!   from, so it is moved by the same truncated Zel'dovich step as the cube's
//!   parcels (Coles, Melott and Shandarin 1993) and lands on the filaments and
//!   knots that matter gathered into;
//! - how massive then: the halo's own growth history (McBride et al. 2009 form,
//!   G2), so a cube read early in time has fewer and smaller haloes;
//! - its galaxy: the quick estimate (GW2, `estimate`), from its mass and when
//!   half of it was in place, read at the cube's time. The galaxy chart's own
//!   full working holds the collisions it really had; how far the two differ
//!   is in `handover/packages/R6-galaxies-on-the-engine.md`, GW2.

use crate::cosmology::Cosmology;
use crate::estimate::Estimates;
use crate::galaxy::GalaxyParams;
use crate::haloes::Haloes;
use crate::web::{Cache, Web};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::quantity::consts::JULIAN_YEAR as YR_S;

/// Pack settings (`provides.other.cosmology.web_light`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct WebLightParams {
    /// Smallest halo whose galaxy is drawn, solar masses (at the cube's
    /// time). 10^11 holds a galaxy of about 10^8.7 solar masses of stars
    /// (Behroozi et al. 2019, MNRAS 488, 3143, z = 0 median), around the Small
    /// Magellanic Cloud's; the haloes above it hold almost all of the
    /// starlight (the stellar-to-halo ratio falls steeply below 10^11.5 and
    /// the mass function climbs only as about M^-0.9 in number per log mass).
    pub floor_msun: f64,
    /// Most galaxies in one cube (the biggest are kept).
    pub limit: u32,
}

impl Default for WebLightParams {
    fn default() -> Self {
        WebLightParams {
            floor_msun: 1.0e11,
            limit: 20_000,
        }
    }
}

/// One galaxy in the cube (data only; the renderer turns it into light).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WebGalaxy {
    /// Where it is at the cube's time, comoving Mpc.
    pub position: [f64; 3],
    /// Its halo then, solar masses.
    pub halo_msun: f64,
    pub stars_msun: f64,
    /// Star formation, solar masses per year.
    pub sfr_msun_yr: f64,
    pub quenched: bool,
    /// The share of its habitable planets supernovae leave alone (block
    /// `sse.web.safe_share`): where life is likelier, never where it is.
    pub safe_share: f64,
    /// The catalogued halo it sits in, by which it can be made home.
    pub address: String,
}

/// The galaxies in a cube of the web at scale factor `a` (the same cube as
/// `Web::volume(cosmo, a, centre, extent, n, upto)`), biggest first: those
/// that started inside it, where the step has moved them. With `strands` (a web
/// holding finer octaves and each one's growth, `Web::octave_growths`) they are
/// moved onto the fine strands instead.
#[allow(clippy::too_many_arguments)]
pub fn cube_galaxies(
    hs: &Haloes,
    gp: &GalaxyParams,
    es: &Estimates,
    lp: &WebLightParams,
    a: f64,
    centre: [f64; 3],
    extent: f64,
    upto: u32,
    strands: Option<(&Web, &[f64])>,
) -> Vec<WebGalaxy> {
    let c: &Cosmology = hs.cosmo;
    let web = hs.web;
    let d = c.growth(a);
    let t = web.truncation(d).min(upto);
    let z = 1.0 / a - 1.0;
    let side = hs.params.cell_mpc;
    let half = 0.5 * extent;
    // As with the cube's parcels, the galaxies are those whose matter
    // started inside the cube: the field outside it was not read, so what
    // would have moved in is not there either (and the renderer leaves out
    // what moved well outside, as it does the parcels).
    let lo = |k: usize| m::floor((centre[k] - half) / side) as i64;
    let hi = |k: usize| m::floor((centre[k] + half) / side) as i64;
    let bins = hs.bin_table();
    let mut cache = Cache::default();
    let safe = sse_physics::law("sse.web.safe_share").unwrap_or_else(|e| panic!("{e}"));
    let sun = sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
    let mut out = vec![];
    for iz in lo(2)..=hi(2) {
        for iy in lo(1)..=hi(1) {
            for ix in lo(0)..=hi(0) {
                let cell = [ix, iy, iz];
                for h in hs.cell_above_with(&mut cache, cell, &bins, lp.floor_msun) {
                    let mh = h.mass_at(z);
                    if mh < lp.floor_msun
                        || (0..3).any(|k| (h.position[k] - centre[k]).abs() > half)
                    {
                        continue;
                    }
                    let p = match strands {
                        Some((fine, growths)) => fine.stranded(&mut cache, h.position, growths),
                        None => web.displaced(&mut cache, h.position, t, d),
                    };
                    // Its age counts, not just its mass: a halo that came
                    // together early (dense places) holds a galaxy further
                    // along than one that came late (voids).
                    let half = 1.0 / (1.0 + h.z_half);
                    es.work_out(hs, gp, h.mass);
                    let g = es.at(h.mass, half, (h.spin, h.hole), 1.0 / (1.0 + z));
                    let (stars, sfr) = (g.stars, g.sfr);
                    let quenched = g.quenched(gp);
                    // plumbing: solar masses and years to SI.
                    let si = [stars * mh * sun, sfr * mh * sun / YR_S];
                    let safe_share = if si[0] > 0.0 {
                        safe.run1(&si).unwrap_or_else(|e| panic!("{e}"))
                    } else {
                        0.0
                    };
                    out.push(WebGalaxy {
                        position: p,
                        halo_msun: mh,
                        stars_msun: stars * mh,
                        sfr_msun_yr: sfr * mh,
                        quenched,
                        safe_share,
                        address: h.address,
                    });
                }
            }
        }
    }
    out.sort_by(|x, y| {
        y.halo_msun.total_cmp(&x.halo_msun).then_with(|| {
            x.position
                .iter()
                .zip(&y.position)
                .map(|(a, b)| a.total_cmp(b))
                .find(|o| o.is_ne())
                .unwrap_or(std::cmp::Ordering::Equal)
        })
    });
    out.truncate(lp.limit as usize);
    out
}
