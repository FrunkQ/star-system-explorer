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
use sse_atoms::redox as rx;
use sse_core::math as m;
use sse_core::sheet::{atomic_weight as aw, molar_mass as mm};
use sse_core::Address;

pub const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
pub const R_EARTH_M: f64 = sse_core::sheet::R_EARTH_MEAN;
const MSUN_IN_EARTH: f64 = sse_core::sheet::GM_SUN / sse_core::sheet::GM_EARTH;
const G: f64 = sse_core::sheet::G;
const AU_M: f64 = sse_core::sheet::AU;
const L_SUN_W: f64 = sse_core::sheet::L_SUN;
const MYR_S: f64 = 1e6 * sse_core::sheet::YR_JULIAN;
/// Earth's ocean mass, kg.
pub const EARTH_OCEAN_KG: f64 = sse_core::sheet::M_OCEAN_EARTH;

pub const REF_ZENG16: &str = "Zeng, L., Sasselov, D. D. and Jacobsen, S. B. 2016, ApJ 819, 127: rocky radius (1.07 - 0.21 CMF) M^(1/3.7)";
pub const REF_LF14: &str =
    "Lopez, E. D. and Fortney, J. J. 2014, ApJ 792, 1, eq. 3: radius of a hydrogen envelope";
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

/// Rocky radius (Zeng 2016), the `sse.interior.rocky_radius` atom's relation,
/// used outside its 1 to 8 Earth-mass validity range as a labelled extrapolation.
pub fn rocky_radius(mass_earth: f64, cmf: f64) -> f64 {
    (1.07 - 0.21 * cmf) * m::pow(mass_earth, 1.0 / 3.7)
}

pub const REF_ZENG19: &str = "Zeng, L. et al. 2019, PNAS 116, 9723: rocky cores R = M^(1/3.7); icy cores R = f M^(1/3.7), f = 1 + 0.55 x - 0.14 x^2 for ice mass fraction x";
pub const REF_CK17: &str = "Chen, J. and Kipping, D. 2017, ApJ 834, 17: Neptunian worlds R proportional to M^0.589 up to 0.414 Jupiter masses, Jovian worlds M^-0.044 beyond (their Table 1)";
/// Jupiter's mass and radius, Earth units, anchoring the giant branch.
const JUPITER: (f64, f64) = (317.8, 11.2);
/// Chen and Kipping 2017's Neptunian-to-Jovian turn, Earth masses, and the slopes either side.
const CK17_TURN_EARTH: f64 = 131.6;
const CK17_NEPTUNIAN: f64 = 0.589;
const CK17_JOVIAN: f64 = -0.044;

/// Zeng et al. 2019's swelling of a core by its water (ice mass fraction).
pub fn water_swell(wf: f64) -> f64 {
    let x = wf.clamp(0.0, 1.0);
    1.0 + 0.55 * x - 0.14 * x * x
}

/// A giant's radius, Earth radii, by mass: Chen and Kipping 2017's slopes
/// either side of their Neptunian-to-Jovian turn, anchored on Jupiter
/// (docs/fudges.md: no heating by the star yet).
pub fn giant_radius(mass_earth: f64) -> f64 {
    let at_turn = JUPITER.1 * m::pow(CK17_TURN_EARTH / JUPITER.0, CK17_JOVIAN);
    if mass_earth >= CK17_TURN_EARTH {
        at_turn * m::pow(mass_earth / CK17_TURN_EARTH, CK17_JOVIAN)
    } else {
        at_turn * m::pow(mass_earth / CK17_TURN_EARTH, CK17_NEPTUNIAN)
    }
}

/// The one door from mass and make-up to radius, Earth radii: rock and iron
/// (Zeng et al. 2016) swollen by water (Zeng et al. 2019), a hydrogen
/// envelope's thickness (Lopez and Fortney 2014) at insolation `flux` and
/// `age_gyr`, or the giant branch when the gas is the planet.
pub fn world_radius(
    solids: f64,
    cmf: f64,
    wf: f64,
    fenv: f64,
    flux: f64,
    age_gyr: f64,
    giant: bool,
) -> f64 {
    if giant {
        return giant_radius(solids / (1.0 - fenv.min(0.999)));
    }
    let core = rocky_radius(solids.max(1e-6), cmf) * water_swell(wf);
    if fenv > 1e-4 {
        core + envelope_thickness(solids.clamp(1.0, 20.0), fenv.min(0.2), flux, age_gyr)
    } else {
        core
    }
}

/// Lopez and Fortney 2014 envelope thickness, Earth radii (solar metallicity,
/// enhanced opacity), at `age_gyr` and insolation `flux` (Earth units).
pub fn envelope_thickness(core_earth: f64, fenv: f64, flux: f64, age_gyr: f64) -> f64 {
    2.06 * m::pow(core_earth, -0.21)
        * m::pow(fenv / 0.05, 0.59)
        * m::pow(flux, 0.044)
        * m::pow(age_gyr / 5.0, -0.18)
}

pub const REF_OW16: &str = "Owen, J. E. and Wu, Y. 2016, ApJ 817, 107: as the disc clears, an envelope boils off until the planet has shrunk to about 0.1 of its Bondi radius G M_p / (2 c_s^2) (eq. 1), leaving 10% or less of it";
pub const REF_OW17: &str = "Owen, J. E. and Wu, Y. 2017, ApJ 847, 29: energy-limited loss dM/dt = eta pi R^3 L_HE / (4 pi a^2 G M_p) (eq. 19), eta = 0.1 (v_esc / 15 km/s)^-2 (eq. 31, normalised on the observed valley at 10 days), L_HE = 10^-3.5 L_sun (M_star/M_sun) for 100 Myr, then falling as (t/100 Myr)^-1.5 (eq. 22)";
/// Owen and Wu 2016's stopping radius, in Bondi radii.
pub const BOIL_OFF_BONDI: f64 = 0.1;
/// Owen and Wu 2017's high-energy history: saturated share of a solar
/// luminosity per solar mass, saturation time (Myr) and the decay exponent.
pub const XUV_SAT: f64 = 3.162_277_660_168_379_4e-4;
pub const XUV_SAT_MYR: f64 = 100.0;
pub const XUV_DECAY: f64 = 1.5;
/// Their efficiency at 15 km/s escape speed, falling as v_esc^-2.
pub const XUV_EFFICIENCY: f64 = 0.1;
pub const XUV_EFFICIENCY_VESC_KMS: f64 = 15.0;
/// Mean molecular weight of the envelope gas for the Bondi radius.
const MU_ENV: f64 = 2.35;

/// Envelope share left once the disc's pressure is gone (Owen and Wu 2016):
/// the envelope boils off until the planet, at Lopez and Fortney 2014's
/// youngest tabulated age (100 Myr), fits inside 0.1 of its Bondi radius
/// at the temperature `t_eq`. Never more than it had.
fn boil_off(solids: f64, solid_radius: f64, fenv: f64, flux: f64, t_eq: f64) -> f64 {
    let k_b = sse_core::sheet::K_B;
    let m_h = aw::H * 1e-3 / sse_core::sheet::N_A;
    let cs2 = k_b * t_eq / (MU_ENV * m_h);
    let fits = |x: f64| {
        let mp = solids / (1.0 - x) * M_EARTH_KG;
        let r = (solid_radius + envelope_thickness(solids, x, flux, 0.1)) * R_EARTH_M;
        r <= BOIL_OFF_BONDI * G * mp / (2.0 * cs2)
    };
    if fenv <= 0.0 || fits(fenv) {
        return fenv;
    }
    // Bisect in log share between 1e-6 and what it had.
    let (mut lo, mut hi) = (m::ln(1e-6), m::ln(fenv));
    if !fits(1e-6) {
        return 0.0;
    }
    for _ in 0..48 {
        let mid = 0.5 * (lo + hi);
        if fits(m::exp(mid)) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    m::exp(lo)
}

/// The envelope share left after high-energy loss to 5 Gyr (Owen and Wu
/// 2017), stepped in log time from formation with the radius (Lopez and
/// Fortney 2014) shrinking as the envelope thins and the world ages, and the
/// efficiency falling as the planet's escape speed rises. 0 when stripped.
fn xuv_loss(
    host_mass: f64,
    a_au: f64,
    t0_myr: f64,
    solids: f64,
    solid_radius: f64,
    fenv0: f64,
    flux: f64,
) -> f64 {
    xuv_steps(
        host_mass,
        a_au,
        t0_myr,
        solids,
        solid_radius,
        fenv0,
        flux,
        |_, _| false,
    )
    .0
}

/// Step the high-energy loss; `stop(t_myr, env_kg)` ends it early. Returns
/// the envelope share left and the time it stopped (None if it ran to 5 Gyr).
#[allow(clippy::too_many_arguments)]
fn xuv_steps(
    host_mass: f64,
    a_au: f64,
    t0_myr: f64,
    solids: f64,
    solid_radius: f64,
    fenv0: f64,
    flux: f64,
    stop: impl Fn(f64, f64) -> bool,
) -> (f64, Option<f64>) {
    let a = a_au * AU_M;
    let core_kg = solids * M_EARTH_KG;
    let mut env = core_kg * fenv0 / (1.0 - fenv0);
    let l_sat = XUV_SAT * host_mass * L_SUN_W;
    let (lo, hi) = (m::ln(t0_myr.max(1.0)), m::ln(5000.0));
    let n = 200;
    for k in 0..n {
        let x0 = lo + (hi - lo) * k as f64 / n as f64;
        let x1 = lo + (hi - lo) * (k + 1) as f64 / n as f64;
        let t = m::exp(0.5 * (x0 + x1));
        let dt = (m::exp(x1) - m::exp(x0)) * MYR_S;
        let l_he = if t < XUV_SAT_MYR {
            l_sat
        } else {
            l_sat * m::pow(t / XUV_SAT_MYR, -XUV_DECAY)
        };
        let mp = core_kg + env;
        let fenv = env / mp;
        let age_gyr = ((t - t0_myr).max(100.0) / 1000.0).min(10.0);
        let r = (solid_radius + envelope_thickness(solids, fenv, flux, age_gyr)) * R_EARTH_M;
        let vesc_kms = m::sqrt(2.0 * G * mp / r) / 1000.0;
        let eta = XUV_EFFICIENCY * m::pow(vesc_kms / XUV_EFFICIENCY_VESC_KMS, -2.0);
        let loss = eta * m::PI * r * r * r * l_he / (4.0 * m::PI * a * a * G * mp) * dt;
        if loss >= env {
            return (
                0.0,
                if stop(m::exp(x1), 0.0) {
                    Some(m::exp(x1))
                } else {
                    None
                },
            );
        }
        env -= loss;
        if stop(m::exp(x1), env) {
            return (env / (core_kg + env), Some(m::exp(x1)));
        }
    }
    (env / (core_kg + env), None)
}

/// When a world that left the disc at `t0_myr` with envelope share `fenv0`
/// has lost `share` of its whole mass to boil-off and high-energy light
/// (the same sums `early_life` uses), Myr; None if it never does by 5 Gyr.
/// Matsumoto and Ogihara 2020: about a tenth breaks a resonant chain.
#[allow(clippy::too_many_arguments)]
pub fn mass_loss_date(
    solids: f64,
    solid_radius: f64,
    fenv0: f64,
    a_au: f64,
    host_mass: f64,
    flux: f64,
    t0_myr: f64,
    share: f64,
) -> Option<f64> {
    if fenv0 <= 0.0 {
        return None;
    }
    let m0 = solids / (1.0 - fenv0);
    let lost_enough = |fenv: f64| m0 - solids / (1.0 - fenv) >= share * m0;
    let t_eq = 278.6 * m::sqrt(m::sqrt(flux));
    let boiled = boil_off(solids, solid_radius, fenv0, flux, t_eq);
    if lost_enough(boiled) {
        return Some(t0_myr);
    }
    let core_kg = solids * M_EARTH_KG;
    xuv_steps(
        host_mass,
        a_au,
        t0_myr,
        solids,
        solid_radius,
        boiled,
        flux,
        |_, env| lost_enough(env / (core_kg + env)),
    )
    .1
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
    let solid_radius = world_radius(solids, cmf, wf, 0.0, 1.0, 5.0, false);

    let l_form = host_l(fits, host, p.formed_myr.max(1.0));
    let flux = l_form / (p.a_au * p.a_au);
    let total = solids + p.gas;
    let (envelope, fenv) = if p.gas <= 0.0 {
        (Envelope::None, 0.0)
    } else if p.gas / total > GIANT_GAS_FRACTION {
        (Envelope::Giant, p.gas / total)
    } else {
        // After the gas: the envelope boils off as the disc's pressure goes
        // (Owen and Wu 2016), then high-energy light takes it step by step
        // (Owen and Wu 2017).
        let t_eq = 278.6 * m::sqrt(m::sqrt(flux));
        let boiled = boil_off(solids, solid_radius, p.gas / total, flux, t_eq);
        let host_mass = host.state_at(fits, p.formed_myr.max(1.0)).mass;
        let fenv = xuv_loss(
            host_mass,
            p.a_au,
            p.formed_myr,
            solids,
            solid_radius,
            boiled,
            flux,
        );
        if fenv <= 0.0 {
            (Envelope::Stripped, 0.0)
        } else {
            (Envelope::Kept, fenv)
        }
    };
    let radius = match envelope {
        Envelope::Kept => world_radius(solids, cmf, wf, fenv, flux, 5.0, false),
        Envelope::Giant => world_radius(solids, cmf, wf, fenv, flux, 5.0, true),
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
    let (redox_iw, _) = rx::redox_iw(
        cmf,
        free_carbon,
        aw::FE / 1000.0,
        mm::FEO,
        aw::C / 1000.0,
        &rx::REDOX,
    );
    let gas_pa = (surface_water_kg + co2_kg) * grav / (4.0 * m::PI * r_m * r_m);
    let outgas = rx::outgassed_mix(
        redox_iw,
        surface_water_kg / mm::H2O,
        co2_kg / mm::CO2,
        gas_pa,
        &rx::OUTGAS,
    );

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

/// Earth masses per solar mass (for callers converting disc budgets).
pub fn earth_masses(msun: f64) -> f64 {
    msun * MSUN_IN_EARTH
}
