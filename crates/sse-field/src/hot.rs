//! PL2: a magnetosphere's hot ions and the energy they bring onto moons
//! (plasma design 4.5 to 4.7, as ruled on 2 Dec 2026).
//!
//! The hot ions hold a cited multiple of the disc's rotation energy. They
//! lie in a sheet whose half-thickness is a cited share of the distance,
//! with pressure falling as a cited power of distance (Fu et al. 2024), and
//! they are removed by charge exchange where they cross a moon's gas ring
//! on their way inward. Their typical energy keeps E/B fixed (the first
//! adiabatic invariant). A moon soaks up 3/8 P v from them. State decides:
//! a disc with rotation energy, a field, and moons inside the reach.

use super::*;

/// The hot ions' shape rows (blocks `sse.plasma.hot_*` hold the rest).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct HotSettings {
    /// Half-thickness of the hot sheet over the distance from the planet.
    pub sheet_share: f64,
    /// Pressure falls as distance to this power (Fu et al. 2024: 2.9).
    pub profile_index: f64,
}

impl Default for HotSettings {
    fn default() -> Self {
        HotSettings {
            sheet_share: 0.12,
            profile_index: 2.9,
        }
    }
}

/// The hot ions as they reach one moon.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HotAtMoon {
    pub moon: String,
    pub distance_m: f64,
    pub pressure_pa: f64,
    /// Plasma beta against the dipole's field there (a guard: above 1 the
    /// field cannot hold the pressure the profile asks for).
    pub beta: f64,
    pub typical_kev: f64,
    /// Share left after charge exchange in the gas rings crossed inward.
    pub survival: f64,
    /// Energy onto the ground, W/m²: globe mean, and over the hemispheres
    /// centred on the trailing and leading apex.
    pub ions_w_m2: f64,
    pub ions_trailing_w_m2: f64,
    pub ions_leading_w_m2: f64,
}

/// A magnetosphere's hot ions.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HotIons {
    pub energy_j: f64,
    pub sheet_share: f64,
    pub profile_index: f64,
    /// Pressure at 10 planet radii before any gas removes it, Pa.
    pub pressure_10_pa: f64,
    pub inner_m: f64,
    pub outer_m: f64,
    pub heavy_ion_u: f64,
    pub moons: Vec<HotAtMoon>,
}

fn run_block(id: &str, inputs: &[f64]) -> Vec<f64> {
    crate::glow::run(id, inputs).unwrap_or_else(|e| panic!("{e}"))
}

/// A moon's neutral gas ring: centre, half-width, number density (per m³).
pub(crate) struct GasRing {
    pub centre_m: f64,
    pub half_width_m: f64,
    pub number_m3: f64,
}

/// The ledger's gas rings, each spread over a band `spread` times its orbit
/// wide on either side, square in cross-section (fudge row PL-gas-ring).
pub(crate) fn gas_rings(disc: &PlasmaDisc, spread: f64) -> Vec<GasRing> {
    let m_u = crate::constant("m_u");
    disc.sources
        .iter()
        .filter(|s| s.neutral_kg > 0.0 && s.ion_mass_u > 0.0)
        .map(|s| {
            let w = spread * s.orbit_m;
            let volume = 2.0 * m::PI * s.orbit_m * (2.0 * w) * (2.0 * w);
            GasRing {
                centre_m: s.orbit_m,
                half_width_m: w,
                number_m3: s.neutral_kg / volume / (s.ion_mass_u * m_u),
            }
        })
        .collect()
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn hot_of(
    b: &Body,
    set: &Settings,
    disc: Option<&PlasmaDisc>,
    reach: f64,
    why: &mut Vec<String>,
    stand_ins: &mut Vec<String>,
    used: &mut Vec<&'static str>,
) -> Option<HotIons> {
    let d = disc?;
    let r = b.radius_m;
    if d.rotation_energy_j <= 0.0 || b.moment_a_m2 <= 0.0 || reach <= r {
        return None;
    }
    let hs = &set.hot;
    let m_u = crate::constant("m_u");
    let m_p = crate::constant("m_p");
    let b0 = MU0 * b.moment_a_m2 / (4.0 * m::PI * r * r * r);
    let field = |x: f64| b0 * (r / x) * (r / x) * (r / x);
    let energy = run_block("sse.plasma.hot_energy", &[d.rotation_energy_j])[0];
    let heavy_u = {
        let w: f64 = d.sources.iter().map(|s| s.plasma_kg_s).sum();
        if w > 0.0 {
            d.sources
                .iter()
                .map(|s| s.plasma_kg_s * s.ion_mass_u)
                .sum::<f64>()
                / w
        } else {
            16.0
        }
    };
    let m_h = heavy_u * m_u;
    let typical = |x: f64| run_block("sse.plasma.hot_ion_energy", &[field(x)])[0];
    let rings = gas_rings(d, set.belts.gas_ring_spread);
    // Share of a species left at distance x after the rings crossed inward.
    let survival = |x: f64, mass: f64, heavy: bool| -> f64 {
        let mut keep = 1.0;
        for g in &rings {
            let crossed =
                ((g.centre_m + g.half_width_m - x) / (2.0 * g.half_width_m)).clamp(0.0, 1.0);
            if crossed <= 0.0 {
                continue;
            }
            let e = typical(g.centre_m);
            let v = m::sqrt(2.0 * e / mass);
            let sig = run_block("sse.plasma.charge_exchange", &[e]);
            let s = if heavy { sig[1] } else { sig[0] };
            keep /= 1.0 + g.number_m3 * s * v * d.transport_s * crossed;
        }
        keep
    };
    // Protons' share of the energy, from the flux block's own setting: the
    // flux with all-proton and all-heavy masses brackets it.
    let fp = {
        let e = typical(10.0 * r);
        let both = run_block("sse.plasma.hot_ion_flux", &[1.0, e, m_h])[0];
        let vp = m::sqrt(2.0 * e / m_p);
        let vh = m::sqrt(2.0 * e / m_h);
        ((both / 0.375 - vh) / (vp - vh)).clamp(0.0, 1.0)
    };
    let keep = |x: f64| fp * survival(x, m_p, false) + (1.0 - fp) * survival(x, m_h, true);
    let lo = (b.rings_outer_m.max(r)) / r;
    let hi = reach / r;
    let q = hs.profile_index;
    // E = 3/2 ∫ P dV over a sheet of half-thickness k L R: dV = 4π k R³ L² dL.
    let n = 400;
    let ln = m::ln(hi / lo);
    let mut integral = 0.0;
    for i in 0..n {
        let l = lo * m::exp(ln * (i as f64 + 0.5) / n as f64);
        integral += m::pow(l, 2.0 - q) * keep(l * r) * l * ln / n as f64;
    }
    if integral <= 0.0 || hs.sheet_share <= 0.0 {
        return None;
    }
    let a = energy / (1.5 * 4.0 * m::PI * hs.sheet_share * r * r * r * integral);
    used.extend([
        "sse.plasma.hot_energy",
        "sse.plasma.hot_ion_energy",
        "sse.plasma.hot_ion_flux",
        "sse.plasma.charge_exchange",
    ]);
    let mut moons = vec![];
    for mo in &b.moons {
        let x = mo.orbit_m;
        if x <= lo * r || x >= reach {
            continue;
        }
        let l = x / r;
        let s = keep(x);
        let p = a * m::pow(l, -q) * s;
        let e = typical(x);
        let f = run_block("sse.plasma.hot_ion_flux", &[p, e, m_h])[0];
        // Which face: ions small beside the moon are carried onto the
        // trailing face by the spinning field (their drift adds to it);
        // circles bigger than the moon reach the whole globe.
        let bx = field(x);
        let e_charge = crate::constant("e");
        let share = |mass: f64| {
            let gyro = m::sqrt(2.0 * mass * e) / (e_charge * bx);
            if mo.radius_m > 0.0 {
                1.0 - 0.5 * (gyro / mo.radius_m).min(1.0)
            } else {
                0.5
            }
        };
        let trailing = fp * share(m_p) + (1.0 - fp) * share(m_h);
        moons.push(HotAtMoon {
            moon: mo.address.clone(),
            distance_m: x,
            pressure_pa: p,
            beta: p / (bx * bx / (2.0 * MU0)),
            typical_kev: e / (1e3 * e_charge),
            survival: s,
            ions_w_m2: f,
            ions_trailing_w_m2: 2.0 * f * trailing,
            ions_leading_w_m2: 2.0 * f * (1.0 - trailing),
        });
    }
    let p10 = a * m::pow(10.0, -q);
    why.push(format!(
        "Hot ions: {:.1e} J (the ledger's rotation energy times the cited ratio) in a sheet {:.0}% of the distance thick, pressure falling as distance to the {:.1} power: {:.2} nPa at 10 planet radii before gas removes any; protons carry {:.0}% of the energy, heavy ions are {:.0} u.",
        energy,
        hs.sheet_share * 100.0,
        q,
        p10 * 1e9,
        fp * 100.0,
        heavy_u
    ));
    for h in &moons {
        why.push(format!(
            "{} sits in {:.2} nPa of hot ions of about {:.0} keV ({:.0}% left after the gas rings), which bring {:.2e} W/m² onto its ground, {:.0}% of it on the trailing face.",
            h.moon,
            h.pressure_pa * 1e9,
            h.typical_kev,
            h.survival * 100.0,
            h.ions_w_m2,
            if h.ions_w_m2 > 0.0 { 50.0 * h.ions_trailing_w_m2 / h.ions_w_m2 } else { 0.0 }
        ));
    }
    stand_ins.push("hot ions: their total is a cited multiple of the disc's rotation energy (Bagenal and Delamere 2011, cause unknown); the sheet's thickness and the pressure's fall with distance are cited rows (Fu et al. 2024), not derived; the typical energy keeps E/B fixed from one anchor (Europa, Mauk et al. 2004); one survival for both species weights the pressure; charge exchange is on oxygen atoms with each ring's gas held a quarter of its orbit wide; Ganymede's own field does not yet shield its equator".into());
    Some(HotIons {
        energy_j: energy,
        sheet_share: hs.sheet_share,
        profile_index: q,
        pressure_10_pa: p10,
        inner_m: lo * r,
        outer_m: reach,
        heavy_ion_u: heavy_u,
        moons,
    })
}
