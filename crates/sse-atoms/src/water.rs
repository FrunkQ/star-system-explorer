//! Water a magma ocean leaves in its mantle (track HF, package HF7.0b;
//! design handover/design/SSE4-mantle-water-design.md section 8B). A Rust
//! block because it is a sum over the ocean's freezing, each step balanced
//! by halving.

use crate::common::*;
use sse_core::math as m;
use sse_core::Dimension as D;
use sse_flow::{Atom, CostClass};

const ET08: &str = "Elkins-Tanton, L. T. 2008, Earth and Planetary Science Letters 271, 181: linked magma ocean solidification and atmospheric growth for Earth and Mars (water kept by the freezing rock and the melt trapped in it). doi:10.1016/j.epsl.2008.03.062";
const L13: &str = "Lebrun, T. et al. 2013, Journal of Geophysical Research: Planets 118, 1155: thermal evolution of an early magma ocean in interaction with the atmosphere (water's solubility in magma, after Carroll and Holloway 1994). doi:10.1002/jgre.20068";
const HAG13: &str = "Hamano, K., Abe, Y. and Genda, H. 2013, Nature 497, 607: emergence of two types of terrestrial planet on solidification of magma ocean (inside the runaway limit the ocean lasts about 100 Myr and its water escapes). doi:10.1038/nature12163";

/// How a magma ocean of rock mass `mantle` holding `water` kg shares it
/// between its frozen rock and its air, freezing in `n` equal steps. Each
/// step's rock keeps `kept` of the melt's water concentration (mineral
/// partition plus trapped melt); the melt left is in balance with the air's
/// steam by x = x_ref (p / p_ref)^b, p the steam's weight over the area. If
/// `escapes`, the air's water is lost to space at every step. Returns
/// (water in the mantle, water left in the air), kg.
#[allow(clippy::too_many_arguments)]
pub fn magma_ocean_water(
    water: f64,
    mantle: f64,
    gravity: f64,
    area: f64,
    kept: f64,
    x_ref: f64,
    p_ref: f64,
    b: f64,
    escapes: bool,
    n: usize,
) -> (f64, f64) {
    if water <= 0.0 || mantle <= 0.0 || n == 0 {
        return (0.0, water.max(0.0));
    }
    let dm = mantle / n as f64;
    let (mut melt, mut free, mut held) = (mantle, water, 0.0);
    for _ in 0..n {
        // The air's share of the free water: the melt's concentration equals
        // the solubility at the steam pressure the air's share makes.
        let miss = |w_air: f64| {
            let p = w_air * gravity / area;
            (free - w_air) / melt - x_ref * m::pow((p / p_ref).max(0.0), b)
        };
        let (mut lo, mut hi) = (0.0, free);
        if miss(lo) <= 0.0 {
            hi = 0.0;
        } else {
            for _ in 0..80 {
                let mid = 0.5 * (lo + hi);
                if miss(mid) > 0.0 {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
        }
        let w_air = 0.5 * (lo + hi);
        let x = (free - w_air) / melt;
        let take = (kept * x * dm).min(free - w_air);
        held += take;
        free -= take;
        if escapes {
            free -= w_air;
        }
        melt -= dm;
    }
    // An escaping world's air is lost, and the last melt's water with it.
    (held, if escapes { 0.0 } else { free.max(0.0) })
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    let k = |n: &str, kind: &str, d: D| port(n, kind, d, None);
    vec![Def {
        id: "sse.formation.mantle_water",
        version: "1.0.0",
        inputs: vec![
            k("water", "early.bulk_water", D::MASS),
            k("mantle_mass", "interior.mantle_mass", D::MASS),
            k("gravity", "body.surface_gravity", D::ACCELERATION),
            k("area", "body.surface_area", D::LENGTH.powi(2)),
            k("kept_share", "melt.water_kept_share", D::NONE),
            k("solubility_ref", "melt.water_solubility_ref", D::NONE),
            k("pressure_ref", "melt.water_solubility_pressure", D::PRESSURE),
            k("solubility_exponent", "melt.water_solubility_exponent", D::NONE),
            k("escapes", "early.desiccated", D::NONE),
        ],
        outputs: vec![
            k("mantle_water", "interior.mantle_water", D::MASS),
            k("air_water", "early.surface_water", D::MASS),
        ],
        params: vec![param(
            "steps",
            D::NONE,
            32.0,
            (4.0, 512.0),
            "how many equal steps the magma ocean freezes in",
        )],
        cost: CostClass::Light,
        references: &[ET08, L13, HAG13],
        curious: "How wet a planet's deep rock starts. A magma ocean dissolves water like a fizzy drink holds gas under pressure: the thicker its steam air, the more stays in the melt, and the rock that freezes out keeps a little of it. A world whose steam escapes to space while its ocean is still molten freezes nearly dry.",
        science: "The ocean freezes from the bottom up in equal mass steps. At each step the melt left is in balance with the air's steam by water's solubility x = x_ref (p / p_ref)^b (Carroll and Holloway's law as Lebrun et al. 2013 use it), the steam pressure being the air's water times gravity over the area, found by halving. The rock frozen in the step keeps the melt's concentration times the mineral partition plus the trapped melt share (Elkins-Tanton 2008). Inside the runaway limit (Hamano et al. 2013) the air's water escapes at every step, so the late rock keeps almost none. Water is conserved: what the mantle keeps plus what stays in the air plus what escaped is the world's water.",
        formula: "each step: x = (W_free − W_air) / M_melt = x_ref (W_air g / (A p_ref))^b;  W_mantle += (D + φ_t) x ΔM;  if escaping, W_free −= W_air",
        f: |i, p| {
            let n = p[0].round().clamp(1.0, 4096.0) as usize;
            let (held, air) = magma_ocean_water(
                i[0],
                i[1],
                positive(i[2], "gravity")?,
                positive(i[3], "area")?,
                i[4].clamp(0.0, 1.0),
                i[5],
                positive(i[6], "pressure_ref")?,
                i[7],
                i[8] > 0.5,
                n,
            );
            Ok(vec![held, air])
        },
    }
    .build()]
}
