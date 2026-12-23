//! The melt zone under a lid or a plate (HF4b.2, melt design 3.3): how much
//! of the rock carried up along the mantle's adiabat has crossed its
//! solidus, summed down the column. A Rust block because it is a sum over
//! depth; the melt share at each point is the melt fraction block's
//! (`sse.melt.fraction`), run as the universe has it.

use crate::common::*;
use crate::loops::{Law, Loop};
use sse_core::math as m;
use sse_core::Dimension as D;
use sse_flow::{Atom, AtomError, CostClass};

const MGB11: &str = "Morschhauser, A., Grott, M. and Breuer, D. 2011, Icarus 212, 541: crustal recycling, mantle dehydration and the thermal evolution of Mars (the melt zone under a stagnant lid, depletion raising the solidus). doi:10.1016/j.icarus.2010.12.028";
const KSL03: &str = "Katz, R. F., Spiegelman, M. and Langmuir, C. H. 2003, Geochemistry, Geophysics, Geosystems 4, 1073: a new parameterization of hydrous mantle melting (the liquidus fit). doi:10.1029/2002GC000433";
const H00: &str = "Hirschmann, M. M. 2000, Geochemistry, Geophysics, Geosystems 1, 1042: mantle solidus, experimental constraints and the effects of peridotite composition (the dry solidus fit). doi:10.1029/2000GC000070";

/// K Pa⁻², K Pa⁻¹: the square and slope terms of a melting curve in pressure.
const K_PER_PA2: D = D([2, -2, 4, 0, 1, 0, 0]);
const K_PER_PA: D = D([1, -1, 2, 0, 1, 0, 0]);

/// The melt zone: mean melt share, thickness and the depth of its base, for
/// a mantle at potential temperature `t_m` under a lid `top` deep, summed
/// on `n` points from the lid's base to `floor`. Depth z below the surface:
/// T = t_m exp(α g z / c), P = ρ g z, F by `share` (temperature, solidus,
/// liquidus, latent heat, heat capacity), asked only where the rock is above
/// its solidus: below it nothing melts. `sol` and `liq` are a P² + b P + c
/// in K with P in Pa. With no point above its solidus: (0, 0, top).
#[allow(clippy::too_many_arguments)]
pub fn zone(
    t_m: f64,
    top: f64,
    floor: f64,
    rho: f64,
    g: f64,
    alpha: f64,
    c: f64,
    latent: f64,
    sol: [f64; 3],
    liq: [f64; 3],
    rise: f64,
    n: usize,
    share: &Law,
) -> Result<(f64, f64, f64), AtomError> {
    if floor <= top || n == 0 {
        return Ok((0.0, 0.0, top));
    }
    let dz = (floor - top) / n as f64;
    // Only the depths above the solidus melt: the block is asked for those,
    // all in one go.
    let (mut depth, mut t, mut ts, mut tl) = (vec![], vec![], vec![], vec![]);
    for i in 0..n {
        let z = top + (i as f64 + 0.5) * dz;
        let p = rho * g * z;
        let here = t_m * m::exp(alpha * g * z / c);
        let solidus = sol[0] * p * p + sol[1] * p + sol[2] + rise;
        if here > solidus {
            depth.push(z);
            t.push(here);
            ts.push(solidus);
            tl.push(liq[0] * p * p + liq[1] * p + liq[2]);
        }
    }
    if depth.is_empty() {
        return Ok((0.0, 0.0, top));
    }
    let mut shares = vec![0.0; depth.len()];
    share.at_each(&[&t, &ts, &tl, &[latent], &[c]], &mut shares)?;
    let (mut sum, mut thick, mut base) = (0.0, 0.0, top);
    for (z, f) in depth.iter().zip(shares) {
        if f > 0.0 {
            sum += f * dz;
            thick += dz;
            base = z + 0.5 * dz;
        }
    }
    Ok(if thick > 0.0 {
        (sum / thick, thick, base)
    } else {
        (0.0, 0.0, top)
    })
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    loops().into_iter().map(|l| Box::new(l) as _).collect()
}

/// The melt zone, over the melt fraction block.
pub fn loops() -> Vec<Loop> {
    let k = |n: &str, kind: &str, d: D| port(n, kind, d, None);
    vec![Def {
        id: "sse.melt.zone",
        version: "1.1.0",
        inputs: vec![
            k("mantle_temperature", "interior.mantle_temperature", D::TEMPERATURE),
            k("top", "layer.thickness", D::LENGTH),
            k("floor", "interior.mantle_depth", D::LENGTH),
            k("density", "layer.density", D::DENSITY),
            k("gravity", "layer.gravity", D::ACCELERATION),
            k("expansivity", "layer.thermal_expansivity", dims::PER_KELVIN),
            k("heat_capacity", "layer.specific_heat", dims::SPECIFIC_HEAT),
            k("latent_heat", "range.latent_fusion", dims::SPECIFIC_ENERGY),
            k("solidus_square", "melt.solidus_square_term", K_PER_PA2),
            k("solidus_slope", "melt.solidus_slope_term", K_PER_PA),
            k("solidus_surface", "melt.solidus_surface_term", D::TEMPERATURE),
            k("liquidus_square", "melt.liquidus_square_term", K_PER_PA2),
            k("liquidus_slope", "melt.liquidus_slope_term", K_PER_PA),
            k("liquidus_surface", "melt.liquidus_surface_term", D::TEMPERATURE),
            k("solidus_rise", "melt.solidus_rise", D::TEMPERATURE),
        ],
        outputs: vec![
            k("mean_fraction", "melt.zone_mean_fraction", D::NONE),
            k("thickness", "melt.zone_thickness", D::LENGTH),
            k("base", "melt.zone_base_depth", D::LENGTH),
        ],
        params: vec![param(
            "points",
            D::NONE,
            48.0,
            (8.0, 512.0),
            "how many depths the sum is taken on, from the lid's base to the floor",
        )],
        cost: CostClass::Light,
        references: &[MGB11, KSL03, H00],
        curious: "Where a planet's mantle melts: rock carried up under the lid follows its own adiabat, crosses the temperature at which it starts to melt, and partly melts. A hot young mantle melts through a thick zone; as it cools the zone thins and then vanishes, and the volcanoes go quiet.",
        science: "A sum on fixed depths from the lid's base to the floor (the mantle's base, or the depth where the melting curves stop being valid). At each depth the adiabat T = T_m exp(α g z / c) is set against the solidus (raised by depletion) and the liquidus, both quadratic in pressure P = ρ g z; the melt share there is the melt fraction block's (`sse.melt.fraction`: linear between them with the latent heat taken out, unless this universe says otherwise), so an edit to that block reaches here. The zone is every depth with melt; its mean share and thickness go to the supply of melt.",
        formula: "F(z) = melt fraction(T_ad(z), T_sol(P) + ΔT_dep, T_liq(P), L, c);  F̄ = Σ F dz / Σ dz over F > 0",
        f: looped,
    }
    .build_loop("sse.melt.fraction", |i, p, share| {
            let n = p[0].round().clamp(1.0, 4096.0) as usize;
            let (f, thick, base) = zone(
                i[0],
                i[1].max(0.0),
                i[2],
                positive(i[3], "density")?,
                positive(i[4], "gravity")?,
                i[5],
                positive(i[6], "heat_capacity")?,
                i[7],
                [i[8], i[9], i[10]],
                [i[11], i[12], i[13]],
                i[14],
                n,
                share,
            )?;
            Ok(vec![f, thick, base])
    })]
}
