//! Stars on the main sequence, from mass, metallicity and age (BE6d): the
//! fits of Hurley, Pols and Tout 2000 with Tout et al. 1996's zero-age
//! fits, the one law of a star's brightness everywhere (formation's life
//! lines, the galaxy's stars, world codes and these blocks). The fits are
//! kernel code (`crate::hurley`), shown as these blocks.

use crate::common::*;
use sse_core::quantity::consts::*;
use sse_core::Dimension as D;
use sse_flow::{Atom, CostClass};

pub const M_SUN: f64 = GM_SUN / G;
/// The Sun's age, 4.57 Gyr (Bonanno, Schlattl and Paternò 2002, A&A 390, 1115,
/// doi:10.1051/0004-6361:20020749), in seconds.
pub const SUN_AGE: f64 = 4.57e9 * JULIAN_YEAR;

const HPT00: &str = "Hurley, J. R., Pols, O. R. and Tout, C. A. 2000, MNRAS 315, 543: comprehensive analytic formulae for stellar evolution as a function of mass and metallicity. doi:10.1046/j.1365-8711.2000.03426.x";
const TOUT96: &str = "Tout, C. A., Pols, O. R., Eggleton, P. P. and Han, Z. 1996, MNRAS 281, 257: zero-age main-sequence radii and luminosities as analytic functions of mass and metallicity. doi:10.1093/mnras/281.1.257";
const ADAMS: &str = "Adams, F. C. 2008, JCAP 08, 010: stars in other universes, stellar structure with different fundamental constants (homology scalings of luminosity and radius). doi:10.1088/1475-7516/2008/08/010";
/// MP1c, ESTIMATED: the luminosity a fitted relation gives, rescaled for
/// constants that differ from ours by stellar homology (Adams 2008). With
/// radiative diffusion and a fixed opacity per mass, L ∝ (a c / κ)
/// (G μ m_p / k_B)^4 M^3, and a c = 4σ, so at fixed mass L ∝ σ G^4 / k_B^4.
/// It is exactly 1 for the real constants.
pub fn homology_luminosity_factor() -> f64 {
    let real = sse_core::constants::Constants::REAL;
    let now = sse_core::constants::now();
    let gr = now.g / real.g;
    let kr = now.k_b / real.k_b;
    if gr == 1.0 && kr == 1.0 && now.sigma_sb == real.sigma_sb {
        return 1.0;
    }
    (now.sigma_sb / real.sigma_sb) * (gr * gr * gr * gr) / (kr * kr * kr * kr)
}

/// MP1c, ESTIMATED: the radius rescaled by homology. Hydrogen ignites at a
/// core thermal energy set by nuclear physics (k_B T_c fixed), and the
/// virial theorem gives k_B T_c ∝ G M μ m_p / R, so at fixed mass R ∝ G.
pub fn homology_radius_factor() -> f64 {
    let real = sse_core::constants::Constants::REAL;
    let now = sse_core::constants::now();
    if now.g == real.g {
        1.0
    } else {
        now.g / real.g
    }
}

/// BE6d: a main-sequence star by the fits of Hurley, Pols and Tout 2000
/// with Tout et al. 1996's zero-age fits (`crate::hurley`), the one law of
/// a star's brightness everywhere: (luminosity L☉, radius R☉, main-sequence
/// lifetime) of a star of `mass_msun` with the metallicity's fits `f`, at
/// `fit_age`. Ages here are on the fits' own clock (millions of years);
/// callers convert from seconds at this edge. None before its birth or past
/// its main sequence.
pub fn main_sequence_with(
    f: &crate::hurley::Fits,
    mass_msun: f64,
    fit_age: f64,
) -> Option<(f64, f64, f64)> {
    if fit_age.is_nan() || fit_age < 0.0 {
        return None;
    }
    let tm = f.t_ms(mass_msun);
    let (l, r) = f.ms_state(mass_msun, fit_age)?;
    Some((l, r, tm))
}

fn hurley_ms(i: &[f64]) -> Result<(f64, f64, f64), sse_flow::AtomError> {
    let ms = positive(i[0], "mass")? / M_SUN;
    let z = positive(i[1], "metallicity")?;
    let myr = 1e6 * JULIAN_YEAR;
    let age = i[2] / myr;
    let f = crate::hurley::Fits::new(z);
    main_sequence_with(&f, ms, age).ok_or_else(|| {
        sse_flow::AtomError(format!(
            "age is {:.3} of the main-sequence lifetime; this block covers 0 to 1 (later life is the star's life line)",
            age / f.t_ms(ms)
        ))
    })
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    let mass = |valid| port("mass", "star.mass", D::MASS, valid);
    let z = || {
        port(
            "metallicity",
            "star.metallicity_z",
            D::NONE,
            Some((7.0e-5, 0.021)),
        )
    };
    vec![
        Def {
            id: "sse.star.ms_luminosity",
            version: "2.0.0",
            inputs: vec![
                mass(Some((0.1 * M_SUN, 100.0 * M_SUN))),
                z(),
                port("age", "star.age", D::TIME, None),
            ],
            outputs: vec![
                port("luminosity", "star.luminosity", D::POWER, None),
                port("lifetime", "star.main_sequence_lifetime", D::TIME, None),
            ],
            params: vec![],
            cost: CostClass::Trivial,
            references: &[HPT00, TOUT96, ADAMS],
            curious: "Heavier stars squeeze their cores harder and burn far brighter: twice the Sun's mass is about twenty times as bright. A star brightens slowly as it ages; the young Sun gave about 30 percent less light than today.",
            science: "Hurley, Pols and Tout 2000's fits to the Pols et al. 1998 models, from Tout et al. 1996's zero-age main sequence to the end of core hydrogen burning, with the hook of stars with convective cores, for 0.1 to 100 solar masses and metal shares from 0.0001 to 0.03 (on the fits' scale, where the Sun is 0.02). The lifetime is the fits' time to the end of the main sequence. Later life is the star's life line.",
            formula: "L(M, Z, t) and t_MS(M, Z) of Hurley et al. 2000 eqs. 4 to 16 (code block); × (σ/σ₀)(G/G₀)⁴(k_B₀/k_B)⁴ with changed constants (ESTIMATED)",
            f: |i, _| {
                let (l, _, tm) = hurley_ms(i)?;
                // The fuel is the mass, so the life scales as M / L: with
                // changed constants it shortens as the light grows.
                let k = homology_luminosity_factor();
                Ok(vec![L_SUN * l * k, tm * 1e6 * JULIAN_YEAR / k])
            },
        }
        .build(),
        Def {
            id: "sse.star.ms_radius",
            version: "2.0.0",
            inputs: vec![
                mass(Some((0.1 * M_SUN, 100.0 * M_SUN))),
                z(),
                port("age", "star.age", D::TIME, None),
            ],
            outputs: vec![port("radius", "star.radius", D::LENGTH, None)],
            params: vec![],
            cost: CostClass::Trivial,
            references: &[HPT00, TOUT96, ADAMS],
            curious: "Bigger stars are bigger, but not in proportion: ten Suns' worth of mass makes a star only about five times as wide. Stars swell as they age.",
            science: "Hurley, Pols and Tout 2000's main-sequence radius at the star's age, from Tout et al. 1996's zero-age radius, with the degenerate floor of the smallest stars (eq. 24).",
            formula: "R(M, Z, t) of Hurley et al. 2000 eqs. 4 to 16 (code block); × G/G₀ with changed constants (ESTIMATED)",
            f: |i, _| {
                let (_, r, _) = hurley_ms(i)?;
                Ok(vec![R_SUN * r * homology_radius_factor()])
            },
        }
        .build(),
    ]
}
