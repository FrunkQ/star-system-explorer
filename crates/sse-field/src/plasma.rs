//! PL1: the supply side of the plasma ledger (plasma design 4.1 to 4.4).
//!
//! Every body with a field and a spin gets one ledger. Gas leaving each moon
//! inside the field is picked up by the spinning field; a share becomes
//! plasma (a cited row), the rest lasts a while as neutral gas (a cited
//! row); the plasma fills a disc over the time it takes to work outward.
//! The disc's plasma rate is what the aurora and the belts read, in place
//! of a typed one. State decides: a field, a spin and gas inside the field.

use super::*;

/// One plasma block in force (ER2): its outputs in port order. The cited
/// rows (anchors, shares, lifetimes, transport time) are the blocks' own
/// settings, so an edit to `packs/base-physics/formulas/plasma.json` or a
/// universe's settings reaches the ledger.
fn run_block(id: &str, inputs: &[f64]) -> Vec<f64> {
    crate::glow::run(id, inputs).unwrap_or_else(|e| panic!("{e}"))
}

/// One moon's gas, as the ledger takes it in.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlasmaSource {
    pub moon: String,
    pub orbit_m: f64,
    pub gas_kg_s: f64,
    pub ion_mass_u: f64,
    pub pickup_speed_m_s: f64,
    pub pickup_ev: f64,
    pub ionised_share: f64,
    pub plasma_kg_s: f64,
    pub gas_lifetime_s: f64,
    /// Neutral gas this moon keeps in orbit, kg.
    pub neutral_kg: f64,
    pub corotation_m_s: f64,
}

/// A magnetosphere's plasma disc.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlasmaDisc {
    pub sources: Vec<PlasmaSource>,
    pub plasma_kg_s: f64,
    pub disc_kg: f64,
    pub rotation_energy_j: f64,
    pub neutral_kg: f64,
    pub transport_s: f64,
}

pub(crate) fn disc_of(
    b: &Body,
    reach: f64,
    why: &mut Vec<String>,
    stand_ins: &mut Vec<String>,
    used: &mut Vec<&'static str>,
) -> Option<PlasmaDisc> {
    if b.moment_a_m2 <= 0.0 || b.spin_period_s <= 0.0 || b.gm_m3_s2 <= 0.0 || reach <= b.radius_m {
        return None;
    }
    let mut sources = vec![];
    for mo in &b.moons {
        if mo.gas_kg_s <= 0.0
            || mo.ion_mass_u <= 0.0
            || mo.orbit_m <= b.radius_m
            || mo.orbit_m >= reach
        {
            continue;
        }
        let pick = run_block(
            "sse.plasma.pickup",
            &[
                b.spin_period_s,
                mo.orbit_m,
                b.gm_m3_s2,
                mo.ion_mass_u * crate::constant("m_u"),
            ],
        );
        let (v, e) = (pick[0], pick[1]);
        let share = run_block("sse.plasma.ionised_share", &[e])[0].clamp(0.0, 1.0);
        let life = run_block("sse.plasma.gas_lifetime", &[e])[0];
        sources.push(PlasmaSource {
            moon: mo.address.clone(),
            orbit_m: mo.orbit_m,
            gas_kg_s: mo.gas_kg_s,
            ion_mass_u: mo.ion_mass_u,
            pickup_speed_m_s: v,
            pickup_ev: e / crate::constant("e"),
            ionised_share: share,
            plasma_kg_s: share * mo.gas_kg_s,
            gas_lifetime_s: life,
            neutral_kg: mo.gas_kg_s * life,
            corotation_m_s: 2.0 * m::PI * mo.orbit_m / b.spin_period_s,
        });
    }
    if sources.is_empty() {
        return None;
    }
    used.extend([
        "sse.plasma.pickup",
        "sse.plasma.ionised_share",
        "sse.plasma.gas_lifetime",
        "sse.plasma.disc",
    ]);
    let mut disc_kg = 0.0;
    let mut energy = 0.0;
    for s in &sources {
        let out = run_block("sse.plasma.disc", &[s.plasma_kg_s, s.corotation_m_s]);
        disc_kg += out[0];
        energy += out[1];
    }
    let rate: f64 = sources.iter().map(|s| s.plasma_kg_s).sum();
    // The transport time is the disc block's setting: mass over rate.
    let transport_s = if rate > 0.0 { disc_kg / rate } else { 0.0 };
    let neutral: f64 = sources.iter().map(|s| s.neutral_kg).sum();
    let r = b.radius_m;
    for s in &sources {
        why.push(format!(
            "{} gives off {:.0} kg of gas a second at {}. The spinning field sweeps its new ions up at {:.0} km/s against the gas, about {:.0} eV each, so about {:.0}% becomes plasma ({:.0} kg/s) and the rest lasts about {:.1} days as neutral gas.",
            s.moon,
            s.gas_kg_s,
            radii(s.orbit_m, r),
            s.pickup_speed_m_s / 1e3,
            s.pickup_ev,
            s.ionised_share * 100.0,
            s.plasma_kg_s,
            s.gas_lifetime_s / DAY
        ));
    }
    why.push(format!(
        "Plasma: {:.0} kg/s works outward over about {:.0} days, so the spinning disc holds about {:.2} million tonnes with {:.1e} J of rotation; about {:.2} million tonnes of neutral gas share its orbits.",
        rate,
        transport_s / DAY,
        disc_kg / 1e9,
        energy,
        neutral / 1e9
    ));
    stand_ins.push("plasma ledger: the share of a moon's gas that becomes plasma and how long the rest lasts are cited rows read against the pickup energy between two anchors (Io and Enceladus), held flat outside them; the plasma takes one transport time (40 days) for every magnetosphere; a moon's gas supply is given to the ledger (measured for the Sun's moons), not yet worked out from the disc stripping its air; no gas from the planet's own upper air or the star's wind yet".into());
    Some(PlasmaDisc {
        sources,
        plasma_kg_s: rate,
        disc_kg,
        rotation_energy_j: energy,
        neutral_kg: neutral,
        transport_s,
    })
}

/// Cold disc ions onto each moon's trailing face (plasma design 4.9). The
/// disc is steady: what the moons inside a distance add each second flows
/// out past it, at a speed that rises in proportion to distance and is set
/// so the trip from the innermost source to the edge takes the disc's own
/// transport time.
pub(crate) fn cold_onto_moons(
    b: &Body,
    d: &PlasmaDisc,
    reach: f64,
    grounds: &mut Vec<MoonGround>,
    why: &mut Vec<String>,
    stand_ins: &mut Vec<String>,
    used: &mut Vec<&'static str>,
) {
    let inner = d
        .sources
        .iter()
        .map(|s| s.orbit_m)
        .fold(f64::INFINITY, f64::min);
    if !inner.is_finite() || reach <= inner || d.transport_s <= 0.0 || b.spin_period_s <= 0.0 {
        return;
    }
    let rate = m::ln(reach / inner) / d.transport_s;
    let spin = 2.0 * m::PI / b.spin_period_s;
    let mut any = false;
    for mo in &b.moons {
        let x = mo.orbit_m;
        if x < inner || x >= reach || mo.radius_m <= 0.0 {
            continue;
        }
        let inside: Vec<&PlasmaSource> = d.sources.iter().filter(|s| s.orbit_m <= x).collect();
        let q: f64 = inside.iter().map(|s| s.plasma_kg_s).sum();
        if q <= 0.0 {
            continue;
        }
        let mass_u = inside
            .iter()
            .map(|s| s.plasma_kg_s * s.ion_mass_u)
            .sum::<f64>()
            / q;
        let vrel = spin * x - m::sqrt(b.gm_m3_s2 / x);
        let out = run_block("sse.plasma.cold_delivery", &[q, x, rate * x, vrel]);
        let (rho, ft) = (out[0], out[1]);
        let i = match grounds.iter().position(|g| g.moon == mo.address) {
            Some(i) => i,
            None => {
                grounds.push(MoonGround {
                    moon: mo.address.clone(),
                    distance_m: x,
                    ..MoonGround::default()
                });
                grounds.len() - 1
            }
        };
        let g = &mut grounds[i];
        g.cold_ions_trailing_kg_m2_s = ft;
        g.cold_ion_mass_u = mass_u;
        g.cold_density_kg_m3 = rho;
        any = true;
        let m_u = crate::constant("m_u");
        why.push(format!(
            "{} sits in {:.0} cold ions per cm³ of {:.0} u flowing outward at {:.2} km/s and past it at {:.0} km/s: {:.2e} ions per cm² per second land on its trailing face.",
            mo.address,
            rho / (mass_u * m_u) * 1e-6,
            mass_u,
            rate * x / 1e3,
            vrel / 1e3,
            ft / (mass_u * m_u) * 1e-4
        ));
    }
    if any {
        used.push("sse.plasma.cold_delivery");
        stand_ins.push("cold ions onto trailing faces: the disc's outward speed rises in proportion to distance, set by its transport time, not derived; its thickness is a cited share of the distance (Io's torus); one deflection factor (Europa's 5) serves every moon, so Ganymede's 3 is not used; a magnetised moon's own field does not further shield its ground from cold ions".into());
    }
}
