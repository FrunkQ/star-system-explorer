//! Heat-producing elements: the radioactive budget that keeps a world's interior
//! warm, drives volcanism and plate motion, and (for Al-26) decides whether the
//! first planetesimals keep their water. Every isotope constant is cited; the
//! star's inheritance (K-40, r-process and Al-26 relative to the Sun's birth
//! cloud) scales the budget.

use crate::common::*;
use sse_core::math as m;
use sse_core::quantity::consts::*;
use sse_core::Dimension as D;
use sse_flow::{Atom, AtomError, CostClass};

const TS14: &str = "Turcotte, D. L. and Schubert, G. 2014, Geodynamics, 3rd edn, Cambridge University Press, section 4.5 and table 4.2 (isotope heating rates). doi:10.1017/CBO9780511843877";
const FMM14: &str = "Frank, E. A., Meyer, B. S. and Mojzsis, S. J. 2014, Icarus 243, 274: a radiogenic heating evolution model for cosmochemically Earth-like exoplanets https://ui.adsabs.harvard.edu/abs/2014Icar..243..274F";
const UJP15: &str = "Unterborn, C. T., Johnson, J. A. and Panero, W. R. 2015, ApJ 806, 139: thorium abundances in solar twins and analogs, implications for the habitability of extrasolar planetary systems https://ui.adsabs.harvard.edu/abs/2015ApJ...806..139U";
const R17: &str = "Ruedas, T. 2017, Geochemistry, Geophysics, Geosystems 18, 3530: radioactive heat production of six geologically important nuclides (isotope abundances, half-lives, 26Al heat 0.3583 W/kg). doi:10.1002/2017GC006997";

/// Age of the Solar System (CAI condensation), Gyr. Connelly et al. 2012, Science 338, 651.
pub const SOLAR_AGE_GYR: f64 = 4.567;
const GYR: f64 = 1e9 * JULIAN_YEAR;
const LN2: f64 = core::f64::consts::LN_2;

/// One heat-producing isotope: share of its element by mass, heat per kg of the
/// isotope (W/kg) and half-life (Gyr). Heat: Turcotte and Schubert 2014, table 4.2;
/// shares by mass (from atom abundances) and half-lives: Ruedas 2017, tables 1 and 2.
struct Isotope {
    share: f64,
    heat: f64,
    half_life_gyr: f64,
}

const U238: Isotope = Isotope {
    share: 0.9929,
    heat: 9.46e-5,
    half_life_gyr: 4.468,
};
const U235: Isotope = Isotope {
    share: 0.00711,
    heat: 5.69e-4,
    half_life_gyr: 0.704,
};
const TH232: Isotope = Isotope {
    share: 1.0,
    heat: 2.64e-5,
    half_life_gyr: 14.05,
};
const K40: Isotope = Isotope {
    share: 1.19e-4,
    heat: 2.92e-5,
    half_life_gyr: 1.248,
};

/// Heat per kg of silicate at `age_s` after formation, for an element budget
/// given as today's bulk silicate Earth (u, th in ppb; k in ppm) scaled by the
/// star's inheritance. Each isotope is wound back to the Sun's birth
/// (4.567 Gyr ago), scaled, then decayed forward to the body's age.
pub fn radiogenic_heating(
    age_s: f64,
    k40_rel: f64,
    r_rel: f64,
    u_ppb: f64,
    th_ppb: f64,
    k_ppm: f64,
) -> f64 {
    let part = |iso: &Isotope, conc: f64, rel: f64| {
        let lambda = LN2 / iso.half_life_gyr;
        let birth = conc * iso.share * m::exp(lambda * SOLAR_AGE_GYR) * rel;
        birth * iso.heat * m::exp(-lambda * age_s / GYR)
    };
    part(&U238, u_ppb * 1e-9, r_rel)
        + part(&U235, u_ppb * 1e-9, r_rel)
        + part(&TH232, th_ppb * 1e-9, r_rel)
        + part(&K40, k_ppm * 1e-6, k40_rel)
}

/// Radiogenic surface heat flow (W/m²) of a body at `age_s`.
pub fn radiogenic_flux(age_s: f64, rel: (f64, f64), mantle: f64, radius: f64, p: &[f64]) -> f64 {
    radiogenic_heating(age_s, rel.0, rel.1, p[0], p[1], p[2]) * mantle
        / (4.0 * m::PI * radius * radius)
}

/// Default budget params, shared by the atoms that use it.
fn budget() -> Vec<sse_flow::Param> {
    vec![
        param(
            "u_ppb",
            D::NONE,
            20.3,
            (0.0, 1000.0),
            "uranium in the silicate mantle today, parts per billion by mass (Earth: 20.3)",
        ),
        param(
            "th_ppb",
            D::NONE,
            79.5,
            (0.0, 4000.0),
            "thorium in the silicate mantle today, parts per billion by mass (Earth: 79.5)",
        ),
        param(
            "k_ppm",
            D::NONE,
            240.0,
            (0.0, 10000.0),
            "potassium in the silicate mantle today, parts per million by mass (Earth: 240)",
        ),
    ]
}

fn rel(x: f64, what: &str) -> Result<f64, AtomError> {
    if x >= 0.0 && x.is_finite() {
        Ok(x)
    } else {
        Err(AtomError(format!("{what} must be zero or more, got {x}")))
    }
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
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
            version: "1.0.1",
            inputs: vec![k40, rp, mantle, radius],
            outputs: vec![port("lifetime", "interior.active_geology_lifetime", D::TIME, None)],
            params: {
                let mut p = budget();
                p.push(param("q_crit", D::FLUX, 0.019, (0.001, 1.0), "radiogenic heat flow below which volcanism and plate motion stop, W/m² (default: half of Earth's today)"));
                p
            },
            cost: CostClass::Light,
            references: &[FMM14, UJP15, TS14, R17],
            curious: "How long a world stays geologically alive: volcanoes, mountain building, a recycled crust, and the carbon cycle that keeps a climate steady. Mars went quiet early because it is small; a planet with extra thorium can stay lively billions of years longer than Earth.",
            science: "The age at which radiogenic surface heat flow falls to a threshold, found by bisection on 0 to 100 Gyr. The default threshold, half of Earth's present radiogenic flux, is a calibration, not a law: it puts the end of Mars's widespread volcanism about a billion years ago and the Moon's mare volcanism in its first two billion years, and keeps Earth active for billions of years more. Primordial heat, tides and lid style are left out.",
            formula: "find t with q(t) = q_crit,  q(t) = H(t)·M_mantle / (4π R²)",
            f: |i, p| {
                let r = (rel(i[0], "k40_rel")?, rel(i[1], "r_process_rel")?);
                let mantle = positive(i[2], "mantle_mass")?;
                let radius = positive(i[3], "radius")?;
                let q = |t: f64| radiogenic_flux(t, r, mantle, radius, p);
                let crit = p[3];
                let (mut lo, mut hi) = (0.0, 100.0 * GYR);
                if q(lo) < crit {
                    return Ok(vec![0.0]);
                }
                if q(hi) >= crit {
                    return Ok(vec![hi]);
                }
                for _ in 0..80 {
                    let mid = 0.5 * (lo + hi);
                    if q(mid) >= crit {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
                Ok(vec![0.5 * (lo + hi)])
            },
        }
        .build(),
    ]
}
