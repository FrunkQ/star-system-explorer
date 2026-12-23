//! Stage 8, each world's early life, and the hand-off to the surface, climate
//! and life suites (design section 3, row 8; F6).
//!
//! Input is what the growth stages leave (`Protoplanet`): mass, orbit, when it
//! finished growing, and its provenance by element group. Output is a
//! `WorldStart`: core and mantle, the fate of any primordial hydrogen, the
//! magma ocean and its end, the volatile inventory, and a list of hand-off
//! facts, each kind published by this stage only.

use crate::disc::{Group, GROUPS};
use crate::hurley::Fits;
use crate::lifeline::LifeLine;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::sheet::{atomic_weight as aw, molar_mass as mm};
use sse_core::Address;

fn run(id: &str, inputs: &[f64]) -> Vec<f64> {
    sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))
}

/// How oxidised a world's mantle is, log10 units against iron-wüstite, from
/// its core's share of the rock and metal and the carbon free to smelt FeO
/// back to metal (the `sse.interior.redox_iw` block).
pub fn mantle_redox_iw(core_mass_fraction: f64, free_carbon: f64) -> f64 {
    run(
        "sse.interior.redox_iw",
        &[
            core_mass_fraction,
            free_carbon,
            aw::FE / 1000.0,
            mm::FEO,
            aw::C / 1000.0,
        ],
    )[0]
}

pub const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
pub const R_EARTH_M: f64 = sse_core::sheet::R_EARTH_MEAN;
const G: f64 = sse_core::sheet::G;
const AU_M: f64 = sse_core::sheet::AU;
const L_SUN_W: f64 = sse_core::sheet::L_SUN;
const MYR_S: f64 = 1e6 * sse_core::sheet::YR_JULIAN;
/// Earth's ocean mass, kg.
pub const EARTH_OCEAN_KG: f64 = sse_core::sheet::M_OCEAN_EARTH;

pub const REF_ZENG16: &str = "Zeng, L., Sasselov, D. D. and Jacobsen, S. B. 2016, ApJ 819, 127: rocky radius (1.07 - 0.21 CMF) M^(1/3.7)";
pub const REF_LF14: &str =
    "Lopez, E. D. and Fortney, J. J. 2014, ApJ 792, 1, eq. 3: radius of a hydrogen envelope";
pub const REF_OW17: &str = "Owen, J. E. and Wu, Y. 2017, ApJ 847, 29: energy-limited photoevaporation carves the radius valley";
pub const REF_JACKSON: &str = "Jackson, A. P., Davis, T. A. and Wheatley, P. J. 2012, MNRAS 422, 2024: X-ray to bolometric saturated at 10^-3.1 (late K) to 10^-4.3 (early F) for 10^7.6 to 10^8.3 yr; SSE4 uses 10^-3.5 and 100 Myr for every star, as XUV, falling as t^-1.5 after. arXiv:1111.0031";
pub const REF_HAMANO: &str = "Hamano, K., Abe, Y. and Genda, H. 2013, Nature 497, 607: magma oceans solidify in a few Myr beyond the runaway limit, about 100 Myr inside it, losing their water";
pub const REF_KOPPARAPU: &str = "Kopparapu, R. K. et al. 2014, ApJL 787, L29 (arXiv:1404.5292), table 1: runaway greenhouse for a Sun-like star at 0.99, 1.107 and 1.188 times Earth's insolation for 0.1, 1 and 5 Earth masses (corrects the 2013 value of about 1.06, ApJ 765, 131)";
pub const REF_ELKINS: &str = "Elkins-Tanton, L. T. 2008, EPSL 271, 181: magma ocean outgassing; most water and CO2 go to the early atmosphere, a fraction stays in the mantle";

/// What growth leaves behind (F2 to F4 fill this; F6 reads it).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Protoplanet {
    pub address: Address,
    /// Earth masses of solids.
    pub mass: f64,
    pub a_au: f64,
    pub e: f64,
    /// When it stopped growing, Myr from the system's birth.
    pub formed_myr: f64,
    /// Solid mass by group (`GROUPS` order), Earth masses: the provenance ledger's sums.
    pub by_group: [f64; 6],
    /// Gas captured from the disc, Earth masses.
    pub gas: f64,
    /// The largest share of the merged mass any one merger brought, 0 if it
    /// never merged with another embryo (HF7.2: a giant impact's heat in
    /// the core).
    pub giant_share: f64,
    /// Orbit angles drawn by the violent phase, which needs them to judge
    /// how far secular change takes each orbit: longitude of pericentre,
    /// node and inclination to the system's plane, degrees. None where no
    /// violent phase ran; the ageing hand-over then draws them by address.
    #[serde(default)]
    pub angles: Option<[f64; 3]>,
}

/// Fate of the primordial hydrogen air.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Envelope {
    None,
    Stripped,
    Kept,
    /// Enough gas that it is a giant: the envelope is the planet.
    Giant,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WorldStart {
    pub address: Address,
    pub mass_earth: f64,
    pub core_mass_fraction: f64,
    /// Water mass fraction of the solid body.
    pub water_fraction: f64,
    /// Radius of the solid body, Earth radii.
    pub solid_radius: f64,
    /// Radius including any kept hydrogen envelope at 5 Gyr, Earth radii.
    pub radius: f64,
    pub envelope: Envelope,
    /// Hydrogen envelope as a fraction of total mass after loss.
    pub envelope_fraction: f64,
    /// Magma ocean solidified, Myr from birth; whether it lost its water doing so.
    pub magma_ocean_end_myr: f64,
    pub desiccated: bool,
    /// Surface water after outgassing, in Earth oceans.
    pub surface_water_oceans: f64,
    /// Water the magma ocean left in the mantle's rock, kg (HF7.0b).
    #[serde(default)]
    pub mantle_water_kg: f64,
    /// The largest share of the merged mass one merger brought
    /// (`early.giant_impact_share`, HF7.2).
    #[serde(default)]
    pub giant_impact_share: f64,
    /// Outgassed CO2, bar on this world.
    pub co2_bar: f64,
    /// Insolation when it formed, Earth units.
    pub early_insolation: f64,
    /// The mantle's oxygen fugacity against iron-wüstite at its magma
    /// ocean's surface, log10 units (`sse.interior.redox_iw`).
    pub redox_iw: f64,
    /// What the magma ocean gave off, mole fractions of H2, H2O, CO, CO2
    /// and CH4 (`sse.atmosphere.outgassed_mix`); all zero when nothing.
    pub outgas: [f64; 5],
    pub facts: Vec<HandOff>,
}

/// One hand-off fact: a quantity kind, an SI value, and the suite that reads it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HandOff {
    pub kind: String,
    pub value: f64,
    pub unit: String,
    pub read_by: String,
}

/// The kinds this stage publishes, each with its unit and reader. Nothing else
/// publishes them; the base-physics flows take some as inputs and derive the rest.
pub const HAND_OFF_KINDS: [(&str, &str, &str); 20] = [
    (
        "body.mass",
        "kg",
        "base-physics flows, surface (S), life (L)",
    ),
    ("body.radius", "m", "base-physics flows, surface (S)"),
    ("orbit.semi_major_axis", "m", "base-physics flows, climate"),
    ("orbit.eccentricity", "one", "base-physics flows, climate"),
    (
        "interior.core_mass_fraction",
        "one",
        "surface (S) interior model",
    ),
    (
        "interior.water_mass_fraction",
        "one",
        "surface (S), life (L)",
    ),
    (
        "atmosphere.h2_envelope_fraction",
        "one",
        "climate, surface (S)",
    ),
    (
        "early.magma_ocean_end",
        "s",
        "surface (S) first crust, life (L) earliest habitable date",
    ),
    (
        "early.surface_water",
        "kg",
        "climate, surface (S) oceans, life (L)",
    ),
    (
        "early.co2_partial_pressure",
        "pa",
        "climate, surface (S) carbonate cycle",
    ),
    ("early.desiccated", "one", "climate, life (L)"),
    (
        "early.giant_impact_share",
        "one",
        "surface (S) thermal history: the core's starting heat",
    ),
    (
        "interior.mantle_water",
        "kg",
        "surface (S) thermal history: the mantle's starting water",
    ),
    ("early.insolation", "w_m2", "climate"),
    (
        "interior.redox_iw",
        "one",
        "surface (S) volcanic gases, climate early air",
    ),
    ("early.outgas_h2", "one", "climate early air, life (L)"),
    ("early.outgas_h2o", "one", "climate early air, life (L)"),
    ("early.outgas_co", "one", "climate early air, life (L)"),
    ("early.outgas_co2", "one", "climate early air, life (L)"),
    ("early.outgas_ch4", "one", "climate early air, life (L)"),
];

/// The magma ocean's water split between its frozen rock and its air, kg
/// (`sse.formation.mantle_water`, fed the sheet's `mantle-rock` melt rows):
/// what the mantle keeps, and what the air keeps (none if it escapes).
fn mantle_water(water: f64, mantle: f64, gravity: f64, area: f64, escapes: bool) -> (f64, f64) {
    let row = sse_physics::row("mixtures", "mantle-rock").expect("the sheet has mantle-rock");
    let num = |path: &[&str]| {
        sse_physics::row_number(&row, path)
            .unwrap_or_else(|| panic!("mantle-rock {}", path.join(".")))
    };
    let kept = num(&["melt", "water_partition"]) + num(&["melt", "trapped_share"]);
    let law = row
        .get("melt")
        .and_then(|x| x.get("water_solubility"))
        .and_then(|x| x.get("coeffs"))
        .and_then(|x| x.as_array())
        .expect("mantle-rock melt.water_solubility");
    let (a, b) = (
        law[0].as_f64().expect("solubility a"),
        law[1].as_f64().expect("solubility b"),
    );
    // x = a p^b with p in Pa, quoted at a reference pressure of 1 Pa.
    let out = sse_physics::run(
        "sse.formation.mantle_water",
        &[
            water,
            mantle,
            gravity,
            area,
            kept,
            a,
            1.0,
            b,
            if escapes { 1.0 } else { 0.0 },
        ],
    )
    .expect("sse.formation.mantle_water");
    (out[0], out[1])
}

/// Bolometric luminosity of the host in solar units at age `t` Myr.
fn host_l(fits: &Fits, host: &LifeLine, t: f64) -> f64 {
    host.state_at(fits, t).luminosity.max(1.0e-6)
}

/// Rocky radius, Earth radii: the block `sse.interior.rocky_radius` (BE6e,
/// Zeng 2016 with a water mantle after Zeng et al. 2019) with the world's
/// own core and water shares, used outside its 1 to 8 Earth-mass validity
/// range as a labelled extrapolation.
pub fn rocky_radius(mass_earth: f64, cmf: f64, wf: f64) -> f64 {
    sse_physics::sizes::rocky_radius_earth(mass_earth, cmf, wf)
}

/// Lopez and Fortney 2014 envelope thickness, Earth radii (solar metallicity,
/// enhanced opacity), at `age_gyr` and insolation `flux` (Earth units).
pub fn envelope_thickness(core_earth: f64, fenv: f64, flux: f64, age_gyr: f64) -> f64 {
    2.06 * m::pow(core_earth, -0.21)
        * m::pow(fenv / 0.05, 0.59)
        * m::pow(flux, 0.044)
        * m::pow(age_gyr / 5.0, -0.18)
}

/// XUV energy (J/m^2) received at `a_au` over the first `t_myr` Myr: saturated at
/// 10^-3.5 of the bolometric for 100 Myr, then falling as t^-1.5 (Jackson 2012).
fn xuv_fluence(fits: &Fits, host: &LifeLine, a_au: f64, t0: f64, t_myr: f64) -> f64 {
    let a = a_au * AU_M;
    let mut e = 0.0;
    // Fixed 200-step midpoint sum in log time from t0 to t_myr.
    let (lo, hi) = (m::ln(t0.max(1.0)), m::ln(t_myr));
    let n = 200;
    for k in 0..n {
        let x0 = lo + (hi - lo) * k as f64 / n as f64;
        let x1 = lo + (hi - lo) * (k + 1) as f64 / n as f64;
        let t = m::exp(0.5 * (x0 + x1));
        let dt = (m::exp(x1) - m::exp(x0)) * MYR_S;
        let sat = m::pow(10.0, -3.5);
        let frac = if t < 100.0 {
            sat
        } else {
            sat * m::pow(t / 100.0, -1.5)
        };
        e += frac * host_l(fits, host, t) * L_SUN_W / (4.0 * m::PI * a * a) * dt;
    }
    e
}

/// Gas above this fraction of the total makes a giant (the envelope is the planet).
pub const GIANT_GAS_FRACTION: f64 = 0.5;
/// Fraction of CO2 that stays in a solidifying mantle (Elkins-Tanton 2008: a
/// few to tens of percent). Water no longer uses it: its share comes from
/// solubility, `sse.formation.mantle_water` (HF7.0b).
pub const MANTLE_RETAINED: f64 = 0.3;
/// Fraction of a rocky world's carbon taken into the core (Dasgupta 2013, Rev.
/// Mineral. Geochem. 75, 183: most of Earth's carbon may be in the core; sketch).
pub const CARBON_TO_CORE: f64 = 0.9;

/// Stage 8 for one world around `host` (its life line and fits).
pub fn early_life(p: &Protoplanet, fits: &Fits, host: &LifeLine) -> WorldStart {
    let g = |grp: Group| p.by_group[GROUPS.iter().position(|x| *x == grp).expect("group")];
    let solids: f64 = p.by_group.iter().sum();
    let rockmetal = g(Group::Metal) + g(Group::Rock);
    let water = g(Group::Water);
    // Core: the metal, less what water oxidises (iron into the mantle as FeO):
    // first order, a water-rich body loses up to half its core (sketch).
    let ox = (water / (water + rockmetal)).min(0.5);
    let cmf = if rockmetal > 0.0 {
        g(Group::Metal) / rockmetal * (1.0 - ox)
    } else {
        0.0
    };
    let wf = if solids > 0.0 { water / solids } else { 0.0 };
    // Solid radius: rock, metal and a water mantle (BE6e, one block).
    let solid_radius = rocky_radius(solids.max(1e-6), cmf, wf);

    let l_form = host_l(fits, host, p.formed_myr.max(1.0));
    let flux = l_form / (p.a_au * p.a_au);
    let total = solids + p.gas;
    let (envelope, fenv) = if p.gas <= 0.0 {
        (Envelope::None, 0.0)
    } else if p.gas / total > GIANT_GAS_FRACTION {
        (Envelope::Giant, p.gas / total)
    } else {
        // Energy-limited loss over 1 Gyr: the envelope goes if the absorbed XUV
        // energy can lift it out of the potential well.
        let fenv = p.gas / total;
        let r = (solid_radius + envelope_thickness(solids, fenv, flux, 0.1)) * R_EARTH_M;
        let fluence = xuv_fluence(fits, host, p.a_au, p.formed_myr, 1000.0);
        // BE6g: the block `sse.atmosphere.envelope_loss` (Owen and Wu 2017).
        let kept = sse_physics::run(
            "sse.atmosphere.envelope_loss",
            &[fluence, r, solids * M_EARTH_KG, p.gas * M_EARTH_KG],
        )
        .ok()
        .and_then(|o| o.first().copied())
        .unwrap_or(1.0);
        if kept <= 0.0 {
            (Envelope::Stripped, 0.0)
        } else {
            // Partial loss: what the energy could lift, a first-order share.
            (Envelope::Kept, fenv * kept)
        }
    };
    let radius = match envelope {
        Envelope::Kept => solid_radius + envelope_thickness(solids, fenv, flux, 5.0),
        Envelope::Giant => {
            // Giants: about a Jupiter radius over a wide mass range (sketch until F3's giant block).
            11.2
        }
        _ => solid_radius,
    };
    // Magma ocean: Hamano 2013 type I (a few Myr) beyond the runaway limit, type
    // II (about 100 Myr, water lost to space) inside it. Bodies below 0.1 Earth
    // masses keep no global magma ocean beyond formation.
    // Runaway limit by planet mass, Kopparapu et al. 2014 table 1 (Sun-like star),
    // straight between its three masses in log mass, held flat outside them.
    let runaway = {
        let lm = m::log10(solids.clamp(0.1, 5.0));
        if lm < 0.0 {
            1.107 + (1.107 - 0.99) * lm
        } else {
            1.107 + (1.188 - 1.107) * lm / m::log10(5.0)
        }
    };
    let desiccated = solids >= 0.1
        && flux > runaway
        && envelope != Envelope::Kept
        && envelope != Envelope::Giant;
    let mo_years = if solids < 0.1 {
        0.0
    } else if desiccated {
        100.0
    } else {
        4.0
    };
    let magma_ocean_end = p.formed_myr + mo_years;
    let outgassed = 1.0 - MANTLE_RETAINED;
    let r_m = solid_radius * R_EARTH_M;
    let grav = G * solids * M_EARTH_KG / (r_m * r_m);
    // HF7.0b: the water the freezing magma ocean leaves in its rock, by
    // water's solubility in the melt against the steam above it; inside the
    // runaway limit the steam escapes as it forms (mantle water design 8B).
    let (mantle_water_kg, surface_water_kg) = mantle_water(
        water * M_EARTH_KG,
        rockmetal * (1.0 - cmf) * M_EARTH_KG,
        grav,
        4.0 * m::PI * r_m * r_m,
        desiccated,
    );
    // CO2 from the carbon carriers: most carbon follows iron into the core
    // (CARBON_TO_CORE), the rest outgasses as CO2 like the water; column mass
    // times gravity is pressure.
    let carbon = g(Group::Carbon) + g(Group::Co2) * (12.0 / 44.0) + g(Group::Co) * (12.0 / 28.0);
    let co2_kg = carbon * M_EARTH_KG * (1.0 - CARBON_TO_CORE) * outgassed * (44.0 / 12.0);
    let co2_pa = co2_kg * grav / (4.0 * m::PI * r_m * r_m);
    // F-redox: how oxidised the mantle is (the iron the core did not take,
    // less what free carbon smelts back to metal), and the outgassed H and
    // C split by gas equilibrium at that oxygen fugacity. Pressure is the
    // outgassed mass's weight as water and CO2.
    let free_carbon = if rockmetal > 0.0 {
        g(Group::Carbon) * (1.0 - CARBON_TO_CORE) / rockmetal
    } else {
        0.0
    };
    let redox_iw = mantle_redox_iw(cmf, free_carbon);
    let gas_pa = (surface_water_kg + co2_kg) * grav / (4.0 * m::PI * r_m * r_m);
    let outgas: [f64; 5] = run(
        "sse.atmosphere.outgassed_mix",
        &[
            redox_iw,
            surface_water_kg / mm::H2O,
            co2_kg / mm::CO2,
            gas_pa,
        ],
    )
    .try_into()
    .expect("five gases");

    let h = |kind: &str, value: f64| {
        let (_, unit, read_by) = HAND_OFF_KINDS
            .iter()
            .find(|k| k.0 == kind)
            .expect("declared kind");
        HandOff {
            kind: kind.into(),
            value,
            unit: unit.to_string(),
            read_by: read_by.to_string(),
        }
    };
    let facts = vec![
        h("body.mass", total * M_EARTH_KG),
        h("body.radius", radius * R_EARTH_M),
        h("orbit.semi_major_axis", p.a_au * AU_M),
        h("orbit.eccentricity", p.e),
        h("interior.core_mass_fraction", cmf),
        h("interior.water_mass_fraction", wf),
        h("atmosphere.h2_envelope_fraction", fenv),
        h("early.magma_ocean_end", magma_ocean_end * MYR_S),
        h("early.surface_water", surface_water_kg),
        h("interior.mantle_water", mantle_water_kg),
        h("early.co2_partial_pressure", co2_pa),
        h("early.desiccated", if desiccated { 1.0 } else { 0.0 }),
        h("early.giant_impact_share", p.giant_share),
        h("early.insolation", flux * sse_core::sheet::S_SUN),
        h("interior.redox_iw", redox_iw),
        h("early.outgas_h2", outgas[0]),
        h("early.outgas_h2o", outgas[1]),
        h("early.outgas_co", outgas[2]),
        h("early.outgas_co2", outgas[3]),
        h("early.outgas_ch4", outgas[4]),
    ];
    WorldStart {
        address: p.address.clone(),
        mass_earth: total,
        core_mass_fraction: cmf,
        water_fraction: wf,
        solid_radius,
        radius,
        envelope,
        envelope_fraction: fenv,
        magma_ocean_end_myr: magma_ocean_end,
        desiccated,
        surface_water_oceans: surface_water_kg / EARTH_OCEAN_KG,
        mantle_water_kg,
        giant_impact_share: p.giant_share,
        co2_bar: co2_pa / 1.0e5,
        early_insolation: flux,
        redox_iw,
        outgas,
        facts,
    }
}
