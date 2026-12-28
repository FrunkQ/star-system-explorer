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
use crate::laws::EarlyLaws;
use crate::lifeline::LifeLine;
use serde::{Deserialize, Serialize};
use sse_air::{Care, Held, Light, Mix, Sky, Sum, World, N};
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
    mantle(core_mass_fraction, free_carbon)[0]
}

/// [`mantle_redox_iw`], the same at core formation, and the iron oxide left
/// in the mantle, mol for each kg of rock and metal.
fn mantle(core_mass_fraction: f64, free_carbon: f64) -> Vec<f64> {
    run(
        "sse.interior.redox_iw",
        &[
            core_mass_fraction,
            free_carbon,
            aw::FE / 1000.0,
            mm::FEO,
            aw::C / 1000.0,
        ],
    )
}

/// What a magma ocean breathes out. The melt sets how much of its water becomes hydrogen, and every hydrogen made
/// rusts the melt, so the two are found together. `redox` is the melt's
/// before any. `[water, carbon]` are mol
/// on the whole world, `iron` the mantle's, mol/kg of its `rock_kg`.
// plumbing: halves the span where two blocks must agree
fn breathed_out(
    redox: f64,
    iron: f64,
    rock_kg: f64,
    [water, carbon]: [f64; 2],
    gas_pa: f64,
) -> [f64; 5] {
    let mix = |d: f64| -> [f64; 5] {
        run("sse.atmosphere.outgassed_mix", &[d, water, carbon, gas_pa])
            .try_into()
            .expect("five gases")
    };
    // Where the melt ends if it breathes out what it would at `d`.
    let ends = |d: f64| {
        let [h2, h2o, .., ch4] = mix(d);
        let all = h2 + h2o + 2.0 * ch4;
        let made = if all > 0.0 && rock_kg > 0.0 {
            water * (1.0 - h2o / all) / rock_kg
        } else {
            0.0
        };
        run("sse.interior.redox_after_gas", &[redox, iron, made])[0]
    };
    let (mut low, mut high) = (redox, ends(redox).max(redox));
    for _ in 0..REDOX_HALVINGS {
        let mid = 0.5 * (low + high);
        if ends(mid) > mid {
            low = mid;
        } else {
            high = mid;
        }
    }
    mix(0.5 * (low + high))
}

/// Halvings of the span between a melt's first and last oxygen fugacity:
/// 1e-6 of a few log units.
const REDOX_HALVINGS: usize = 22;

pub const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
pub const R_EARTH_M: f64 = sse_core::sheet::R_EARTH_MEAN;
const G: f64 = sse_core::sheet::G;
const AU_M: f64 = sse_core::sheet::AU;
const L_SUN_W: f64 = sse_core::sheet::L_SUN;
const MYR_S: f64 = 1e6 * sse_core::sheet::YR_JULIAN;
const GYR_S: f64 = 1e9 * sse_core::sheet::YR_JULIAN;
/// Earth's ocean mass, kg.
pub const EARTH_OCEAN_KG: f64 = sse_core::sheet::M_OCEAN_EARTH;

pub const REF_ZENG16: &str = "Zeng, L., Sasselov, D. D. and Jacobsen, S. B. 2016, ApJ 819, 127: rocky radius (1.07 - 0.21 CMF) M^(1/3.7)";
pub const REF_LF14: &str =
    "Lopez, E. D. and Fortney, J. J. 2014, ApJ 792, 1, eq. 3: radius of a hydrogen envelope";
pub const REF_OW17: &str = "Owen, J. E. and Wu, Y. 2017, ApJ 847, 29: energy-limited photoevaporation carves the radius valley";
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
    EarlyLaws::held()
        .envelope_thickness
        .one(&[core_earth, fenv, flux, age_gyr])
}

/// Gas above this fraction of the total makes a giant (the envelope is the planet).
pub const GIANT_GAS_FRACTION: f64 = 0.5;

/// Share of a rocky world's carbon taken into its core, and of the rest that
/// stays in a solidifying mantle (`sse.early.carbon_dioxide`'s settings).
/// Water no longer uses the second here: its share comes from solubility,
/// `sse.formation.mantle_water` (HF7.0b).
pub fn carbon_to_core() -> f64 {
    sse_physics::setting("sse.early.carbon_dioxide", "core_share").expect("the carbon block")
}
pub fn mantle_retained() -> f64 {
    sse_physics::setting("sse.early.carbon_dioxide", "kept_share").expect("the carbon block")
}

/// The age a grown world's radius is given at, Gyr.
const RADIUS_AGE_GYR: f64 = 5.0;

/// The share of light a world too young to have a surface of its own throws
/// back: it only sets how cold the thin air is that hydrogen climbs through.
const YOUNG_ALBEDO: f64 = 0.3;

/// How finely a world's first air is followed: a twentieth of a store a step
/// (half of it moves what is left by under 3%), and nothing under a billion
/// tonnes counted.
pub const CARE: Care = Care {
    step_share: 0.05,
    nothing_kg: 5.0e11,
};

/// A figure of the Sun's, off the data sheet in force.
fn sun(id: &str) -> f64 {
    sse_physics::constant_or_shipped(id).unwrap_or_else(|| panic!("no sheet row {id}"))
}

/// A world's star along its life line, `a_m` away.
pub struct Host<'a> {
    pub fits: &'a Fits,
    pub life: &'a LifeLine,
    pub a_m: f64,
    /// The world itself, when its rock is to trade with its air.
    pub rock: Option<(&'a WorldStart, &'a Inside<'a>)>,
}

/// What goes on inside a world while its air ages.
pub struct Inside<'a> {
    /// How rich it is in potassium-40 and in uranium and thorium, 1 as the Sun.
    pub warm_metals: [f64; 2],
    /// How fast its melting builds up the crust, and how fast lava alone does,
    /// m/s, by its age in seconds: the heat engine's own history of the world
    /// (`sse_surface::vents::melt_m_s`).
    pub melt: &'a dyn Fn(f64) -> [f64; 2],
}

impl Sky for Host<'_> {
    fn light(&self, t: f64) -> Result<Light, String> {
        let star = self.life.state_at(self.fits, t / MYR_S);
        let all = sse_physics::warmth::starlight_w_m2(&[(star.luminosity * L_SUN_W, self.a_m)]);
        let r = star.radius * sun("R_sun");
        let gravity = G * star.mass * sun("M_sun") / (r * r);
        let hard = all * sse_air::hard_share(t, self.life.initial_mass, star.teff, gravity)?;
        Ok(Light { all, hard })
    }
    fn distance_m(&self, _: f64) -> f64 {
        self.a_m
    }
    fn wind_kg(&self, from: f64, to: f64) -> f64 {
        let mass = |t: f64| self.life.state_at(self.fits, t / MYR_S).mass;
        (mass(from) - mass(to)).max(0.0) * sun("M_sun")
    }
    /// From the uranium, thorium and potassium in its rock.
    fn ground_heat(&self, t: f64) -> f64 {
        self.rock
            .and_then(|(w, inside)| {
                let [k40, r] = inside.warm_metals;
                crate::pipeline::world_heat(w, t / (1000.0 * MYR_S), k40, r)
            })
            .map_or(0.0, |h| h.heat_flow_w_m2)
    }
    fn melt(&self, t: f64) -> [f64; 2] {
        self.rock.map_or([0.0; 2], |(_, inside)| (inside.melt)(t))
    }
}

/// `gas` Earth masses caught from a disc of metal share `z`, kg by gas
/// (`sse.atmosphere.captured_gas`).
fn caught(gas: f64, z: f64) -> Mix {
    let helium = run("sse.atmosphere.captured_gas", &[z])[0];
    let mut air = [0.0; N];
    air[sse_air::place_of("h2")] = gas * M_EARTH_KG * (1.0 - helium);
    air[sse_air::place_of("he")] = gas * M_EARTH_KG * helium;
    air
}

/// A world's rock and metal, Earth masses.
fn rock_and_metal(p: &Protoplanet) -> f64 {
    let g = |grp: Group| p.by_group[GROUPS.iter().position(|x| *x == grp).expect("group")];
    g(Group::Metal) + g(Group::Rock)
}

/// A world's air and seas as its magma ocean leaves them (AG1): the gas it
/// caught, what it breathed out by molecules ([`WorldStart::outgas`], which
/// keeps the hydrogen of its water and all its carbon), and its nitrogen
/// (`sse.atmosphere.birth_nitrogen`).
pub fn air_at_birth(p: &Protoplanet, w: &WorldStart, z: f64) -> Held {
    let g = |grp: Group| p.by_group[GROUPS.iter().position(|x| *x == grp).expect("group")];
    let mut air = caught(p.gas, z);
    let r = w.solid_radius * R_EARTH_M;
    let solids: f64 = p.by_group.iter().sum();
    let area = 4.0 * m::PI * r * r;
    let gravity = G * solids * M_EARTH_KG / (r * r);
    let water_mol = w.surface_water_oceans * EARTH_OCEAN_KG / mm::H2O;
    let carbon_mol = w.co2_bar * 1.0e5 * area / gravity / mm::CO2;
    // One gas using up another leaves it a rounding below nothing.
    let [h2, h2o, mut co, mut co2, ch4] = w.outgas.map(|x| x.max(0.0));
    let (hydrogen, carbon) = (h2 + h2o + 2.0 * ch4, co + co2 + ch4);
    let moles = if hydrogen > 0.0 {
        water_mol / hydrogen
    } else if carbon > 0.0 {
        carbon_mol / carbon
    } else {
        0.0
    };
    if w.desiccated && moles > 0.0 {
        // The steam it lost as it froze left its oxygen, which burns the
        // carbon monoxide before anything else.
        let lost = (g(Group::Water) * M_EARTH_KG - w.mantle_water_kg).max(0.0) / mm::H2O;
        let burnt = co.min(lost / moles);
        co -= burnt;
        co2 += burnt;
    }
    let gases = sse_air::gases().unwrap_or_else(|e| panic!("{e}"));
    for (id, share) in [("h2", h2), ("co", co), ("co2", co2), ("ch4", ch4)] {
        let k = sse_air::place_of(id);
        air[k] += moles * share * gases.molar_kg[k];
    }
    air[sse_air::place_of("n2")] += run(
        "sse.atmosphere.birth_nitrogen",
        &[
            g(Group::Carbon),
            rock_and_metal(p),
            g(Group::Water),
            g(Group::Co2),
        ],
    )[0];
    let left = mantle_retained();
    Held {
        sea: moles * h2o * mm::H2O,
        air,
        // The share of its carbon that froze into the mantle with it.
        mantle: carbon_mol * mm::CO2 * left / (1.0 - left),
        ..Held::default()
    }
}

/// What a grown world holds of its air and seas today.
#[derive(Clone, Debug)]
pub struct AirNow {
    pub held: Held,
    /// How warm that keeps its ground, K.
    pub t_k: f64,
    /// The weight of its air, steam too, but not the vapour over a sea, Pa.
    pub pressure_pa: f64,
    /// Hydrogen and helium's share of all its mass.
    pub envelope_share: f64,
    /// Its radius with them, m.
    pub radius_m: f64,
}

/// AG2: a world's air and seas marched from its birth to `now` seconds of its
/// star, warmed by its own gases all the way. None for a giant, whose gas is
/// the planet.
pub fn air_now(
    p: &Protoplanet,
    w: &WorldStart,
    (fits, life): (&Fits, &LifeLine),
    inside: &Inside,
    albedo: f64,
    now: f64,
) -> Result<Option<AirNow>, String> {
    if w.envelope == Envelope::Giant {
        return Ok(None);
    }
    let star = Host {
        fits,
        life,
        a_m: p.a_au * AU_M,
        rock: Some((w, inside)),
    };
    let radius_m = w.solid_radius * R_EARTH_M;
    let gravity = G * p.by_group.iter().sum::<f64>() * M_EARTH_KG / (radius_m * radius_m);
    let world = World {
        radius_m,
        gravity_m_s2: gravity,
        albedo,
        mantle_kg: rock_and_metal(p) * M_EARTH_KG * (1.0 - w.core_mass_fraction),
        redox_iw: w.redox_iw,
        born: air_at_birth(p, w, fits.z),
        settles: true,
    };
    let sum = Sum::new(&world, &star, CARE)?;
    let held = sum.grown(p.formed_myr.max(1.0) * MYR_S, now)?;
    let (held, warm) = sum.settled(now, &held)?;
    let light = star.light(now)?.all;
    let area = 4.0 * m::PI * world.radius_m * world.radius_m;
    Ok(Some(AirNow {
        t_k: warm.t_k,
        pressure_pa: (held.dry() + held.steam) * gravity / area,
        envelope_share: sum.envelope_share(&held),
        radius_m: sum.radius_m(now, light, &held)?,
        held,
    }))
}

/// Stage 8 for one world around `host` (its life line and fits).
pub fn early_life(p: &Protoplanet, fits: &Fits, host: &LifeLine) -> WorldStart {
    let laws = EarlyLaws::held();
    let g = |grp: Group| p.by_group[GROUPS.iter().position(|x| *x == grp).expect("group")];
    let solids: f64 = p.by_group.iter().sum();
    let rockmetal = rock_and_metal(p);
    let water = g(Group::Water);
    // Core: the metal, less what water oxidises (iron into the mantle as FeO):
    // first order, a water-rich body loses up to half its core (sketch).
    let cmf = if rockmetal > 0.0 {
        laws.core_share.one(&[g(Group::Metal), rockmetal, water])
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
        // What its star's hard light leaves of it (AG2, the one sum of air
        // that ages), read at the age its radius is given for.
        let star = Host {
            fits,
            life: host,
            a_m: p.a_au * AU_M,
            rock: None,
        };
        let ground_m = solid_radius * R_EARTH_M;
        let world = World {
            radius_m: ground_m,
            gravity_m_s2: G * solids * M_EARTH_KG / (ground_m * ground_m),
            albedo: YOUNG_ALBEDO,
            mantle_kg: 0.0,
            redox_iw: 0.0,
            born: Held {
                air: caught(p.gas, fits.z),
                ..Held::default()
            },
            settles: false,
        };
        let from = p.formed_myr.max(1.0) * MYR_S;
        let kept = Sum::new(&world, &star, CARE)
            .and_then(|sum| Ok(sum.envelope_share(&sum.grown(from, RADIUS_AGE_GYR * GYR_S)?)))
            .unwrap_or_else(|e| panic!("{e}"));
        if kept > sse_core::body::DEEP_ENVELOPE_SHARE {
            (Envelope::Kept, kept)
        } else {
            (Envelope::Stripped, kept)
        }
    };
    let radius = match envelope {
        Envelope::Kept => solid_radius + envelope_thickness(solids, fenv, flux, RADIUS_AGE_GYR),
        Envelope::Giant => {
            // Giants: about a Jupiter radius over a wide mass range (sketch until F3's giant block).
            11.2
        }
        _ => solid_radius,
    };
    // Magma ocean: Hamano 2013 type I (a few Myr) beyond the runaway limit, type
    // II (about 100 Myr, water lost to space) inside it. Bodies below 0.1 Earth
    // masses keep no global magma ocean beyond formation.
    // The runaway limit goes by planet mass (`REF_KOPPARAPU`).
    let keeps_gas = matches!(envelope, Envelope::Kept | Envelope::Giant);
    let [dries_out, molten] = laws.magma_ocean.get(&[
        solids,
        flux,
        laws.runaway_limit.one(&[solids]),
        if keeps_gas { 1.0 } else { 0.0 },
    ]);
    let desiccated = dries_out > 0.0;
    let magma_ocean_end = p.formed_myr + molten;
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
    // CO2 from the carbon carriers: most carbon follows iron into the core,
    // the rest outgasses as CO2 like the water; column mass times gravity is
    // pressure.
    let co2_kg = laws
        .carbon_dioxide
        .one(&[g(Group::Carbon), g(Group::Co2), g(Group::Co)]);
    let co2_pa = co2_kg * grav / (4.0 * m::PI * r_m * r_m);
    // F-redox: how oxidised the mantle is (the iron the core did not take,
    // less what free carbon smelts back to metal), and the outgassed H and
    // C split by gas equilibrium at that oxygen fugacity. Pressure is the
    // outgassed mass's weight as water and CO2.
    let free_carbon = if rockmetal > 0.0 {
        g(Group::Carbon) * (1.0 - carbon_to_core()) / rockmetal
    } else {
        0.0
    };
    let rock = mantle(cmf, free_carbon);
    let gas_pa = (surface_water_kg + co2_kg) * grav / (4.0 * m::PI * r_m * r_m);
    let (water_mol, carbon_mol) = (surface_water_kg / mm::H2O, co2_kg / mm::CO2);
    let redox_iw = rock[0];
    let outgas = if molten > 0.0 {
        breathed_out(
            redox_iw,
            rock[2],
            rockmetal * M_EARTH_KG,
            [water_mol, carbon_mol],
            gas_pa,
        )
    } else {
        // Too small for a magma ocean: its ices never met molten rock, so
        // its water and carbon come out as they came in.
        let all = (water_mol + carbon_mol).max(f64::MIN_POSITIVE);
        [0.0, water_mol / all, 0.0, carbon_mol / all, 0.0]
    };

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
