//! Nebulae from causes (track O3; nebulae-and-light design section 3): how
//! far a hot star's light ionises the gas round it, how a dying star's shed
//! shell and a supernova's blast wave grow with time, and how bright the
//! hydrogen they light shines. Each is a published relation; `sse-nebula`
//! builds nebula objects from these blocks.

use crate::common::*;
use sse_core::math as m;
use sse_core::quantity::consts::*;
use sse_core::Dimension as D;
use sse_flow::{Atom, AtomError, CostClass};

const OF06: &str = "Osterbrock, D. E. and Ferland, G. J. 2006, Astrophysics of Gaseous Nebulae and Active Galactic Nuclei, 2nd edn, University Science Books: the Strömgren sphere, and the Balmer lines of case B (Hα/Hβ = 2.86); the recombination coefficient 2.59e-13 cm³/s at 10⁴ K agrees with the fit of Hui and Gnedin 1997 https://uscibooks.aip.org/books/astrophysics-of-gaseous-nebulae-and-active-galactic-nuclei-second-edition/";
const RL79: &str = "Rybicki, G. B. and Lightman, A. P. 1979, Radiative Processes in Astrophysics, Wiley: photon numbers from Planck's law. doi:10.1002/9783527618170";

/// Hydrogen's atomic mass, kg, and the mass per hydrogen nucleus with helium and
/// metals, μ_H = 1/X of the sheet's protosolar mixture (1.42).
pub const M_H: f64 = sse_core::sheet::atomic_weight::H * sse_core::sheet::M_U;
pub const MU_H: f64 = 1.0 / sse_core::sheet::protosolar::X;
/// Ionisation energy of hydrogen, J (13.598 eV): the Rydberg energy R∞ h c
/// with the reduced-mass factor m_p / (m_p + m_e), from the sheet.
pub const E_ION_H: f64 =
    sse_core::sheet::R_INF * sse_core::sheet::H * sse_core::sheet::C * sse_core::sheet::M_P
        / (sse_core::sheet::M_P + sse_core::sheet::M_E);

/// Photons per second above `e_min` from a black body of radius `r` at `t`:
/// 4πR² · (2π/c²)(kT/h)³ ∫ x²/(eˣ-1) dx from x₀, by the series
/// Σ e^(-kx₀)(x₀²/k + 2x₀/k² + 2/k³), 400 terms (fixed).
pub fn ionising_photons(t_k: f64, radius_m: f64, e_min_j: f64) -> f64 {
    if t_k <= 0.0 || radius_m <= 0.0 {
        return 0.0;
    }
    let (h, c, k) = (sse_core::sheet::H, C, sse_core::sheet::K_B);
    let x0 = e_min_j / (k * t_k);
    let mut s = 0.0;
    for n in 1..=400 {
        let kf = n as f64;
        let e = m::exp(-kf * x0);
        if e == 0.0 {
            break;
        }
        s += e * (x0 * x0 / kf + 2.0 * x0 / (kf * kf) + 2.0 / (kf * kf * kf));
    }
    let kt_h = k * t_k / h;
    4.0 * m::PI * radius_m * radius_m * (2.0 * m::PI / (c * c)) * kt_h * kt_h * kt_h * s
}

fn nonneg(x: f64, what: &str) -> Result<f64, AtomError> {
    if x >= 0.0 && x.is_finite() {
        Ok(x)
    } else {
        Err(AtomError(format!("{what} must be zero or more, got {x}")))
    }
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    let _number_density = D([-3, 0, 0, 0, 0, 0, 0]);
    let rate = crate::common::dims::RATE;
    vec![
        Def {
            id: "sse.nebula.ionising_photon_rate",
            version: "1.0.0",
            inputs: vec![
                port("teff", "star.effective_temperature", D::TEMPERATURE, None),
                port("radius", "star.radius", D::LENGTH, None),
            ],
            outputs: vec![port("q", "light.ionising_photon_rate", rate, None)],
            params: vec![],
            cost: CostClass::Trivial,
            references: &[RL79, OF06],
            curious: "Only the hottest stars give out much light energetic enough to tear electrons off hydrogen. A star twice as hot as the Sun gives thousands of times more.",
            science: "Photons above 13.6 eV from a black body photosphere, counted exactly with the series form of the Planck photon integral. Real hot-star atmospheres differ from a black body by up to a factor of a few above the Lyman edge; a model-atmosphere table can replace this block.",
            formula: "Q = 4πR² (2π/c²)(kT/h)³ ∫ x² / (eˣ − 1) dx,  x > 13.6 eV / kT",
            f: |i, _| Ok(vec![ionising_photons(nonneg(i[0], "temperature")?, nonneg(i[1], "radius")?, E_ION_H)]),
        }
        .build(),
    ]
}
