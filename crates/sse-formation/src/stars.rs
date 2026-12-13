//! Stage 2, star or stars: primary mass, multiplicity, companions and their
//! orbits, and the dated close-binary events that follow from the life lines.
//!
//! Chaotic outcomes are keyed draws from calibrated distributions (design
//! principle 3), labelled `drawn` with their spread.

use crate::lifeline::{LifeLine, MASS_RANGE};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};

pub const REF_KROUPA: &str =
    "Kroupa, P. 2001, MNRAS 322, 231: initial mass function, slopes 1.3 below 0.5 and 2.3 above. arXiv:astro-ph/0009005";
pub const REF_MD17: &str = "Moe, M. and Di Stefano, R. 2017, ApJS 230, 15, table 13: companions by primary mass and period (the base-cosmology pack's stars.pairs, read through sse_cosmos::pairs)";
pub const REF_EGGLETON: &str = "Eggleton, P. P. 1983, ApJ 268, 368: Roche-lobe radius";
pub const REF_MARDLING: &str =
    "Mardling, R. A. and Aarseth, S. J. 2001, MNRAS 321, 398 (Tidal interactions in star cluster simulations): stability criterion for hierarchical triples, used here as an order of magnitude";

/// Kroupa 2001 mass draw on [0.1, 100] solar masses through its exact inverse
/// cumulative distribution (two power-law pieces, continuous at 0.5).
pub fn kroupa_quantile(u: f64) -> f64 {
    let (lo, br, hi) = (MASS_RANGE.0, 0.5, MASS_RANGE.1);
    // Piece 1: m^-1.3 on [lo, br]; piece 2: 0.5 m^-2.3 on [br, hi].
    let n1 = (m::pow(lo, -0.3) - m::pow(br, -0.3)) / 0.3;
    let n2 = 0.5 * (m::pow(br, -1.3) - m::pow(hi, -1.3)) / 1.3;
    let p1 = n1 / (n1 + n2);
    if u < p1 {
        let target = u * (n1 + n2) * 0.3;
        m::pow(m::pow(lo, -0.3) - target, -1.0 / 0.3)
    } else {
        let target = (u - p1) * (n1 + n2) * 1.3 / 0.5;
        m::pow(m::pow(br, -1.3) - target, -1.0 / 1.3)
    }
}

/// Share of primaries of this mass with at least one companion, from the
/// one starting table.
pub fn multiplicity_fraction(mass: f64) -> f64 {
    sse_cosmos::pairs::base().multiple_share(mass)
}

/// A star's place in its system: the primary, or a companion orbiting the
/// barycentre of everything inside it (hierarchical, at most three here).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Star {
    pub address: Address,
    pub mass: f64,
    pub life: LifeLine,
    /// None for the primary.
    pub orbit: Option<BinaryOrbit>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BinaryOrbit {
    /// Days.
    pub period_days: f64,
    /// AU.
    pub semi_major_axis_au: f64,
    pub eccentricity: f64,
    /// Mass inside this orbit (the stars it circles), solar masses.
    pub inner_mass: f64,
}

/// Draws for stage 2: indexed counters, one stream, keyed by the system.
pub struct StarDraws(Draws);

impl StarDraws {
    pub fn new(seed: &Seed, system: &Address) -> Self {
        StarDraws(Draws::new(
            *seed,
            system.clone(),
            Stream::new("formation.stars.v1").expect("valid"),
        ))
    }
    fn u(&self, i: u64) -> f64 {
        self.0.unit(i)
    }
}

/// Pins on stage 2 (the rest is drawn).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StarPins {
    pub primary_mass: Option<f64>,
    /// Number of stars, 1 to 3.
    pub count: Option<u32>,
    /// Companions already known (a drawn star of the galaxy brings its own):
    /// each one's mass and separation, nearest first. When given they set the
    /// count and replace the drawn masses and separations; eccentricities are
    /// still drawn. Left out of the manifest when empty, so its hash is as before.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub companions: Vec<CompanionPin>,
}

/// A companion star held by its mass (solar masses) and its separation (AU)
/// from what it goes round.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CompanionPin {
    pub mass: f64,
    pub a_au: f64,
    /// Kept when the galaxy drew it; drawn here when left out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub e: Option<f64>,
}

/// Orbital period in days from separation (AU) and total mass (solar masses):
/// Kepler's third law in solar units.
pub fn period_days(a_au: f64, mass: f64) -> f64 {
    sse_cosmos::pairs::period_from_a(a_au, mass)
}

pub fn semi_major_axis_au(p_days: f64, mass: f64) -> f64 {
    sse_cosmos::pairs::a_from_period(p_days, mass)
}

/// Roche-lobe radius over separation for mass ratio `q` = donor / accretor
/// (the `sse.orbit.roche_lobe` atom).
pub fn roche_lobe_fraction(q: f64) -> f64 {
    sse_physics::run("sse.orbit.roche_lobe", &[q, 1.0]).expect("roche lobe block")[0]
}

/// Stage 2: the stars of one system. Companions come from the one
/// starting table (`sse_cosmos::pairs`), the same draw the galaxy map makes.
pub fn form_stars(
    fits: &crate::hurley::Fits,
    seed: &Seed,
    system: &Address,
    pins: &StarPins,
    system_mass: Option<f64>,
) -> Result<Vec<Star>, crate::lifeline::OutOfRange> {
    let d = StarDraws::new(seed, system);
    let table = sse_cosmos::pairs::base();
    let u = |k: u64| d.u(10 + k);
    let n_pin = pins.count.map(|c| c.clamp(1, 3) - 1);
    let known = &pins.companions[..pins.companions.len().min(2)];
    let (primary, drawn) = if !known.is_empty() {
        // Companions handed down (a drawn star's): theirs exactly; the
        // primary is the pin, else what is left of the core.
        let sum: f64 = known.iter().map(|c| c.mass.max(MASS_RANGE.0)).sum();
        let p = pins
            .primary_mass
            .or(system_mass.map(|t| t - sum))
            .filter(|p| *p >= MASS_RANGE.0)
            .unwrap_or_else(|| kroupa_quantile(d.u(0)));
        // Eccentricities not handed down are drawn on the table's own keys.
        let fresh = table.draw(p, Some(known.len() as u32), &u);
        let mut inner = p;
        let mut out = vec![];
        for (j, c) in known.iter().enumerate() {
            let mass = c.mass.max(MASS_RANGE.0);
            let total = inner + mass;
            let e = c.e.or_else(|| fresh.get(j).map(|f| f.e)).unwrap_or(0.0);
            out.push(sse_cosmos::pairs::Drawn {
                mass_msun: mass,
                period_days: period_days(c.a_au, total),
                a_au: c.a_au,
                e,
                inner_mass_msun: inner,
            });
            inner = total;
        }
        (p, out)
    } else {
        match (pins.primary_mass, system_mass) {
            (None, Some(total)) => {
                if total < MASS_RANGE.0 {
                    return Err(crate::lifeline::OutOfRange(format!(
                        "the cloud core holds {total:.3} solar masses, below the 0.1 of the smallest star: a brown dwarf system"
                    )));
                }
                table.draw_shared(total, n_pin, &u)
            }
            _ => {
                let p = pins.primary_mass.unwrap_or_else(|| kroupa_quantile(d.u(0)));
                (p, table.draw(p, n_pin, &u))
            }
        }
    };
    let mut stars = vec![Star {
        address: system.child("star", 0).expect("valid"),
        mass: primary,
        life: LifeLine::new(fits, primary)?,
        orbit: None,
    }];
    for (i, c) in drawn.iter().enumerate() {
        stars.push(Star {
            address: system.child("star", i as u64 + 1).expect("valid"),
            mass: c.mass_msun,
            life: LifeLine::new(fits, c.mass_msun)?,
            orbit: Some(BinaryOrbit {
                period_days: c.period_days,
                semi_major_axis_au: c.a_au,
                eccentricity: c.e,
                inner_mass: c.inner_mass_msun,
            }),
        });
    }
    Ok(stars)
}

/// Mardling and Aarseth 2001 eq. 90: the smallest outer-to-inner
/// semi-major-axis ratio at which a hierarchical triple stays stable, for
/// outer mass ratio `q_out` = m_outer / m_inner pair, outer eccentricity
/// `e_out` and mutual inclination `incl_rad`.
pub fn critical_ratio(q_out: f64, e_out: f64, incl_rad: f64) -> f64 {
    let e = e_out.clamp(0.0, 0.999);
    2.8 * m::pow((1.0 + q_out) * (1.0 + e) / m::sqrt(1.0 - e), 0.4) * (1.0 - 0.3 * incl_rad / m::PI)
}

/// Stability of one outer orbit around the stars inside it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stability {
    /// a_outer / a_inner.
    pub ratio: f64,
    /// The Mardling and Aarseth critical ratio.
    pub critical: f64,
    pub stable: bool,
    pub why: String,
}

/// Tag every outer orbit of a hierarchical multiple (generated or authored):
/// each companion after the second is tested against the orbit inside it.
/// Unstable configurations are tagged, never refused.
pub fn stability(stars: &[Star]) -> Vec<Option<Stability>> {
    let mut out = vec![];
    let mut inner: Option<&BinaryOrbit> = None;
    for s in stars {
        let tag = match (&s.orbit, inner) {
            (Some(o), Some(i)) if i.semi_major_axis_au > 0.0 => {
                let ratio = o.semi_major_axis_au / i.semi_major_axis_au;
                let crit = critical_ratio(s.mass / o.inner_mass.max(1e-9), o.eccentricity, 0.0);
                let stable = ratio > crit;
                Some(Stability {
                    ratio,
                    critical: crit,
                    stable,
                    why: format!(
                        "outer orbit {ratio:.1} times the inner one; {} needs more than {crit:.1} (Mardling and Aarseth 2001){}",
                        if stable { "stable: it" } else { "unstable: it" },
                        if stable { "" } else { "; the system would break up within a few outer orbits" }
                    ),
                })
            }
            _ => None,
        };
        out.push(tag);
        if s.orbit.is_some() {
            inner = s.orbit.as_ref();
        }
    }
    out
}

#[cfg(test)]
mod stability_tests {
    use super::*;
    use crate::hurley::Fits;

    fn star(i: u64, mass: f64, orbit: Option<(f64, f64, f64)>) -> Star {
        let fits = Fits::new(0.0142);
        Star {
            address: "u:t/sys:0"
                .parse::<Address>()
                .unwrap()
                .child("star", i)
                .unwrap(),
            mass,
            life: LifeLine::new(&fits, mass).unwrap(),
            orbit: orbit.map(|(a, e, inner)| BinaryOrbit {
                period_days: 0.0,
                semi_major_axis_au: a,
                eccentricity: e,
                inner_mass: inner,
            }),
        }
    }

    #[test]
    fn mardling_aarseth_tags_unstable_triples() {
        // Equal masses, circular: the critical ratio is 2.8 × 1.5^0.4 ≈ 3.3.
        let c = critical_ratio(0.5, 0.0, 0.0);
        assert!((c - 2.8 * m::pow(1.5, 0.4)).abs() < 1e-12, "{c}");
        // Alpha Centauri-like: a 23 au pair with Proxima at 8700 au is stable.
        let ok = stability(&[
            star(0, 1.1, None),
            star(1, 0.9, Some((23.0, 0.52, 1.1))),
            star(2, 0.12, Some((8700.0, 0.5, 2.0))),
        ]);
        assert!(ok[0].is_none() && ok[1].is_none());
        assert!(ok[2].as_ref().unwrap().stable);
        // An authored triple with the third star at twice the inner orbit is
        // tagged unstable, not refused.
        let bad = stability(&[
            star(0, 1.0, None),
            star(1, 1.0, Some((1.0, 0.0, 1.0))),
            star(2, 1.0, Some((2.0, 0.1, 2.0))),
        ]);
        let t = bad[2].as_ref().unwrap();
        assert!(!t.stable && t.why.contains("unstable"), "{t:?}");
    }
}
