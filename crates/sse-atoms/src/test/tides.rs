//! `tides` blocks as they were in Rust before ND3b moved them into formula
//! files; kept for the test that the formulas give the same faces and bits.

use crate::common::*;
use sse_core::math as m;
use sse_core::Dimension as D;
use sse_flow::{Atom, CostClass};

const PCR: &str = "Peale, S. J., Cassen, P. and Reynolds, R. T. 1979, Science 203, 892: melting of Io by tidal dissipation. doi:10.1126/science.203.4383.892";
const SEGATZ: &str = "Segatz, M., Spohn, T., Ross, M. N. and Schubert, G. 1988, Icarus 75, 187: tidal dissipation in Io https://ui.adsabs.harvard.edu/abs/1988Icar...75..187S";
const GLADMAN: &str = "Efroimsky, M. and Williams, J. G. 2009, Tidal torques: a critical review of some techniques: the torque of a bodily tide; the time is worked out here from a constant k2/Q, circular orbit and uniform braking, t = ω a⁶ C Q / (3 G M² k2 R⁵), C the moment of inertia. https://arxiv.org/abs/0803.3299";

pub fn atoms() -> Vec<Box<dyn Atom>> {
    vec![
        Def {
            id: "sse.tides.eccentricity_heating",
            version: "2.0.0",
            inputs: vec![
                port("host_mass", "orbit.host_mass", D::MASS, None),
                port("mass", "body.mass", D::MASS, None),
                port("radius", "body.radius", D::LENGTH, None),
                port("semi_major_axis", "orbit.semi_major_axis", D::LENGTH, None),
                port("eccentricity", "orbit.eccentricity", D::NONE, Some((0.0, 0.1))),
                port("k2_over_q", "interior.tidal_k2_over_q", D::NONE, None),
            ],
            outputs: vec![port("power", "tides.heating_power", D::POWER, None)],
            params: vec![],
            cost: CostClass::Trivial,
            references: &[PCR, SEGATZ, "Lainey, V. et al. 2009, Nature 459, 957 (Io's k2/Q). doi:10.1038/nature08108"],
            curious: "A moon on a slightly oval orbit is squeezed and relaxed every lap, and the flexing heats it. It makes Io the most volcanic place known.",
            science: "Heating of a synchronously rotating satellite by its eccentricity tide, for small e. Power scales as the fifth power of the satellite's radius and falls as distance to the power -7.5, so it is sensitive to everything. The orbit's rate n counts both masses (Kepler's third law), and k2/Q is the world's own: from its make-up, or measured (Io 0.015, Lainey et al. 2009).",
            formula: "Ė = (21/2) (k2/Q) G M² R⁵ n e² / a⁶, n = √(G (M + m) / a³)",
            f: |i, _| {
                let mh = positive(i[0], "host mass")?;
                let mb = positive(i[1], "mass")?;
                let r = positive(i[2], "radius")?;
                let a = positive(i[3], "semi-major axis")?;
                let e = i[4];
                let n = m::sqrt(sse_core::constants::g() * (mh + mb) / (a * a * a));
                let r5 = r * r * r * r * r;
                let a6 = a * a * a * a * a * a;
                Ok(vec![10.5 * i[5] * sse_core::constants::g() * mh * mh * r5 * n * e * e / a6])
            },
        }
        .build(),
        Def {
            id: "sse.tides.locking_time",
            version: "2.0.0",
            inputs: vec![
                port("initial_spin_rate", "body.initial_spin_rate", dims::RATE, None),
                port("semi_major_axis", "orbit.semi_major_axis", D::LENGTH, None),
                port("mass", "body.mass", D::MASS, None),
                port("radius", "body.radius", D::LENGTH, None),
                port("host_mass", "orbit.host_mass", D::MASS, None),
                port("moment_factor", "body.moment_of_inertia_factor", D::NONE, Some((0.05, 0.4))),
                port("k2_over_q", "interior.tidal_k2_over_q", D::NONE, None),
            ],
            outputs: vec![port("time", "tides.locking_time", D::TIME, None)],
            params: vec![],
            cost: CostClass::Trivial,
            references: &[GLADMAN],
            curious: "Tides slowly brake a spinning world until one face always points at its partner, as the Moon does. Close in, it takes a few million years; far out, longer than the universe has existed.",
            science: "Despinning time for a body whose tidal response is a constant k2/Q, from an initial spin to synchronous. Each world brings its own moment of inertia factor (from its core) and its own k2/Q (from its rock's rigidity and creep at the tide's frequency); both are uncertain by factors of a few, and k2/Q depends on frequency.",
            formula: "t = ω a⁶ I / (3 G M² (k2/Q) R⁵), I = C m R²",
            f: |i, _| {
                let w = positive(i[0], "initial spin rate")?;
                let a = positive(i[1], "semi-major axis")?;
                let mb = positive(i[2], "mass")?;
                let r = positive(i[3], "radius")?;
                let mh = positive(i[4], "host mass")?;
                let c = positive(i[5], "moment of inertia factor")?;
                let kq = positive(i[6], "tidal response k2/Q")?;
                let inertia = c * mb * r * r;
                let a6 = a * a * a * a * a * a;
                let r5 = r * r * r * r * r;
                Ok(vec![w * a6 * inertia / (3.0 * sse_core::constants::g() * mh * mh * kq * r5)])
            },
        }
        .build(),
    ]
}
