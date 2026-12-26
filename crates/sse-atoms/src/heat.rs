//! Heat-producing elements: the radioactive budget that keeps a world's interior
//! warm, drives volcanism and plate motion, and (for Al-26) decides whether the
//! first planetesimals keep their water. Every isotope constant is cited; the
//! star's inheritance (K-40, r-process and Al-26 relative to the Sun's birth
//! cloud) scales the budget.

use crate::common::*;
use crate::loops::Loop;
use sse_core::math as m;
use sse_core::quantity::consts::*;
use sse_core::Dimension as D;
use sse_flow::{Atom, AtomError, CostClass};

const TS14: &str = "Dye, S. T. 2012, Geo-neutrinos and the radioactive power of the Earth, Rev. Geophys. 50, RG3007: the heat each isotope leaves in the rock. https://arxiv.org/abs/1111.6099";
const FMM14: &str = "Frank, E. A., Meyer, B. S. and Mojzsis, S. J. 2014, Icarus 243, 274: a radiogenic heating evolution model for cosmochemically Earth-like exoplanets https://ui.adsabs.harvard.edu/abs/2014Icar..243..274F";
const UJP15: &str = "Unterborn, C. T., Johnson, J. A. and Panero, W. R. 2015, ApJ 806, 139: thorium abundances in solar twins and analogs, implications for the habitability of extrasolar planetary systems https://ui.adsabs.harvard.edu/abs/2015ApJ...806..139U";
const R17: &str = "Ruedas, T. 2017, Geochemistry, Geophysics, Geosystems 18, 3530: radioactive heat production of six geologically important nuclides (isotope abundances, half-lives, 26Al heat 0.3583 W/kg). doi:10.1002/2017GC006997";

const GYR: f64 = 1e9 * JULIAN_YEAR;

fn rel(x: f64, what: &str) -> Result<f64, AtomError> {
    if x >= 0.0 && x.is_finite() {
        Ok(x)
    } else {
        Err(AtomError(format!("{what} must be zero or more, got {x}")))
    }
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    loops().into_iter().map(|l| Box::new(l) as _).collect()
}

/// How long a world stays active, over the radioactive heating block.
pub fn loops() -> Vec<Loop> {
    let _age = port("age", "body.age", D::TIME, Some((0.0, 100.0 * GYR)));
    let k40 = port(
        "k40_rel",
        "inheritance.k40_rel",
        D::NONE,
        Some((0.0, 100.0)),
    );
    let rp = port(
        "r_process_rel",
        "inheritance.r_process_rel",
        D::NONE,
        Some((0.0, 100.0)),
    );
    let mantle = port("mantle_mass", "interior.mantle_mass", D::MASS, None);
    let radius = port("radius", "body.radius", D::LENGTH, None);
    vec![
        Def {
            id: "sse.heat.active_geology_lifetime",
            version: "2.0.0",
            inputs: vec![k40, rp, mantle, radius],
            outputs: vec![port("lifetime", "interior.active_geology_lifetime", D::TIME, None)],
            params: vec![param("q_crit", D::FLUX, 0.019, (0.001, 1.0), "radiogenic heat flow below which volcanism and plate motion stop, W/m² (default: half of Earth's today)")],
            cost: CostClass::Light,
            references: &[FMM14, UJP15, TS14, R17],
            curious: "How long a world stays geologically alive: volcanoes, mountain building, a recycled crust, and the carbon cycle that keeps a climate steady. Mars went quiet early because it is small; a planet with extra thorium can stay lively billions of years longer than Earth.",
            science: "The age at which radiogenic surface heat flow falls to a threshold, found by bisection on 0 to 100 Gyr. The default threshold, half of Earth's present radiogenic flux, is a calibration, not a law: it puts the end of Mars's widespread volcanism about a billion years ago and the Moon's mare volcanism in its first two billion years, and keeps Earth active for billions of years more. The heat made in each kilogram is the radiogenic heating block's (`sse.heat.radiogenic_heating`), its element budget with it. Primordial heat, tides and lid style are left out.",
            formula: "find t with q(t) = q_crit,  q(t) = H(t)·M_mantle / (4π R²)",
            f: looped,
        }
        .build_loop("sse.heat.radiogenic_heating", |i, p, heating| {
                let (k40, rp) = (rel(i[0], "k40_rel")?, rel(i[1], "r_process_rel")?);
                let mantle = positive(i[2], "mantle_mass")?;
                let radius = positive(i[3], "radius")?;
                let area = 4.0 * m::PI * radius * radius;
                // Surface heat flow, W/m², at age `t`.
                let q = |t: f64| Ok::<f64, AtomError>(heating.at(&[t, k40, rp])? * mantle / area);
                let crit = p[0];
                let (mut lo, mut hi) = (0.0, 100.0 * GYR);
                if q(lo)? < crit {
                    return Ok(vec![0.0]);
                }
                if q(hi)? >= crit {
                    return Ok(vec![hi]);
                }
                for _ in 0..80 {
                    let mid = 0.5 * (lo + hi);
                    if q(mid)? >= crit {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
                Ok(vec![0.5 * (lo + hi)])
            })
            .keeping_last(),
    ]
}
