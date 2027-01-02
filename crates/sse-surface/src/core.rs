//! MF1: a rocky world's core heat history (`sse.core.history`), from which
//! its dynamo switches on, weakens and dies by itself.
//!
//! A two-layer thermal history in the parametrised-convection tradition
//! (Stevenson, Spohn and Schubert 1983; Driscoll and Bercovici 2014): the
//! mantle loses heat through its top boundary layer (mobile lid or stagnant
//! lid, from the world's regime at the date) and gains it from radioactivity,
//! tides and the core; the core loses heat through the boundary layer at its
//! top. As the core cools, an inner core freezes where the core's adiabat
//! drops below the iron alloy's melting curve, and its latent heat and light
//! elements add power.
//!
//! The dynamo's power is the convected flux, the heat leaving the core less
//! what conduction alone carries along the adiabat (Labrosse 2015), plus the
//! buoyancy of light elements: those let out as the inner core freezes, and
//! magnesium oxide coming out of the cooling core (O'Rourke and Stevenson
//! 2016), as equivalent heat fluxes. The field is the magnetism
//! flow's ([`crate::magnetism`]) fed this power.
//!
//! One ODE pair per world over a few hundred steps: well under a millisecond.

use crate::magnetism::{self, Dynamo};
use crate::{Body, SurfaceEnvelope};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

pub const CORE_VERSION: &str = "core-history-v1";

use sse_core::sheet::{M_EARTH, R_EARTH_MEAN as R_EARTH, R_GAS};

pub const REFS: [&str; 12] = [
    "Stevenson, D. J., Spohn, T. and Schubert, G. 1983, Icarus 54, 466: magnetism and thermal evolution of the terrestrial planets. doi:10.1016/0019-1035(83)90241-5",
    "Driscoll, P. and Bercovici, D. 2014, Physics of the Earth and Planetary Interiors 236, 36: on the thermal and magnetic histories of Earth and Venus (lower-mantle viscosity jump, local critical Rayleigh number). doi:10.1016/j.pepi.2014.08.004",
    "Solomatov, V. S. and Moresi, L.-N. 2000, JGR 105, 21795: scaling of time-dependent stagnant lid convection. doi:10.1029/2000JB900197",
    "Labrosse, S. 2015, Physics of the Earth and Planetary Interiors 247, 36: thermal evolution of the core with a high thermal conductivity (adiabat, latent and gravitational energy). doi:10.1016/j.pepi.2015.02.002",
    "Anzellini, S. et al. 2013, Science 340, 464: melting of iron at Earth's inner core boundary (Simon-Glatzel fit). doi:10.1126/science.1233514",
    "O'Rourke, J. G. and Stevenson, D. J. 2016, Nature 529, 387: powering Earth's dynamo with magnesium precipitation from the core. doi:10.1038/nature16495",
    "Masters, G. and Gubbins, D. 2003, Physics of the Earth and Planetary Interiors 140, 159: on the resolution of density within the Earth (inner core boundary density jump). doi:10.1016/j.pepi.2003.07.008",
    "Christensen, U. R. 2010, Space Science Reviews 152, 565: dynamo scaling laws (the field from the convected buoyancy flux). doi:10.1007/s11214-009-9553-2",
    "Hirschmann, M. M. 2000, Geochemistry, Geophysics, Geosystems 1, 1042: mantle solidus, experimental constraints and the effects of peridotite composition (the dry solidus fit). doi:10.1029/2000GC000070",
    "Moore, W. B. and Webb, A. A. G. 2013, Nature 501, 501: heat-pipe Earth (volcanism carrying a lid world's heat). doi:10.1038/nature12473",
    "Alfè, D., Price, G. D. and Gillan, M. J. 2002, Physical Review B 65, 165118: iron under Earth's core conditions, liquid-state thermodynamics and the melting curve from first principles (the liquid's Grüneisen parameter about 1.5). doi:10.1103/PhysRevB.65.165118",
    "Zeng, L. and Jacobsen, S. B. 2017, ApJ 837, 164: a simple analytical model for rocky planet interiors (core radius about the square root of the core mass fraction). doi:10.3847/1538-4357/aa6218",
];

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct CoreSettings {
    /// The liquid core's Grüneisen parameter: along its adiabat temperature
    /// rises as density to this power, T ∝ ρ^γ (Alfè, Price and Gillan
    /// 2002 find about 1.5 for liquid iron at core conditions).
    pub gruneisen_core: f64,
    /// Latent and gravitational energy per kg of inner core frozen, J/kg.
    pub latent_j_kg: f64,
    pub gravitational_j_kg: f64,
    /// Magnesium oxide let out per kelvin of core cooling (mass fraction).
    /// Zero switches the magnesium route off.
    pub mg_per_k: f64,
    /// Melting point of the core alloy below pure iron's, as a share of it,
    /// per unit mass fraction of light elements: a linear stand-in until
    /// MP21's iron rows, sized to the published drop (about 700 K below
    /// pure iron's 6,230 K at 330 GPa for Earth's 0.1, Anzellini et al.
    /// 2013 citing Alfè et al.).
    pub melt_depression_per_light: f64,
    /// Light elements in the core when the body does not say.
    pub light_fraction: f64,
    /// The lower mantle's conductivity, W/m/K (the upper mantle's rock
    /// numbers are the sheet's `mantle-rock` row: [`Rock`]).
    pub k_lower_mantle: f64,
    /// How far below its melting point the core's centre must cool before a
    /// solid inner core first nucleates, K (Huguet et al. 2018: homogeneous
    /// nucleation needs hundreds of kelvin; impurities need less).
    pub nucleation_undercooling_k: f64,
    pub ra_critical: f64,
    pub ra_critical_boundary: f64,
    /// Mantle potential temperature after the magma ocean, K.
    pub t_mantle_start_k: f64,
    /// Magnesium comes out only of a core that formed hot: below this
    /// temperature at the core's top, none is left in solution to come out.
    pub mg_floor_k: f64,
    /// Iron's equation of state (Vinet, hcp iron; Dewaele et al. 2006):
    /// density at no pressure, kg/m³, bulk modulus, GPa, and its slope.
    pub iron_rho0: f64,
    pub iron_k0_gpa: f64,
    pub iron_k0_prime: f64,
    /// Core alloy's density below pure iron's, per unit mass fraction of
    /// light elements.
    pub density_deficit_per_light: f64,
    /// The march's grid (HF4b.1, melt design 6.1): a function of the body
    /// alone, never of the date asked for. The first step, Myr, each next
    /// one `grid_growth` times the last, capped at `step_myr`.
    pub grid_first_myr: f64,
    pub grid_growth: f64,
    pub step_myr: f64,
    /// MF2: electrical conductivity of the liquid alloy, S/m. A stand-in
    /// (Pozzo et al. 2012 give about 1.5e6) until the sheet's liquid iron
    /// row lands and Look up reads it.
    pub sigma_core: f64,
    /// Spin for a world that publishes none, hours (the climate's default).
    pub spin_hours_default: f64,
}

impl Default for CoreSettings {
    fn default() -> Self {
        CoreSettings {
            gruneisen_core: 1.5,
            latent_j_kg: 7.5e5,
            gravitational_j_kg: 3.0e5,
            mg_per_k: 1.0e-5,
            melt_depression_per_light: 1.124,
            light_fraction: 0.1,
            k_lower_mantle: 10.0,
            nucleation_undercooling_k: 150.0,
            ra_critical: 660.0,
            ra_critical_boundary: 660.0,
            t_mantle_start_k: 1950.0,
            mg_floor_k: 3000.0,
            iron_rho0: 8268.0,
            iron_k0_gpa: 163.4,
            iron_k0_prime: 5.38,
            density_deficit_per_light: 1.0,
            grid_first_myr: 1.0,
            grid_growth: 1.25,
            step_myr: 20.0,
            sigma_core: crate::giant_field::core_sigma().unwrap_or(1.0e6),
            spin_hours_default: 24.0,
        }
    }
}

/// The upper mantle's rock as the march reads it (HF4b.2, melt design 8.1):
/// the data sheet's `mantle-rock` and `basalt` rows in force, in SI units
/// (melting curves in K with pressure in Pa).
#[derive(Clone, PartialEq, Debug)]
pub struct Rock {
    pub density: f64,
    pub k: f64,
    pub kappa: f64,
    pub cp: f64,
    pub alpha: f64,
    pub rigidity: f64,
    /// How the rock's slow (transient) creep spreads over time scales: the
    /// Andrade exponent of its tidal response (HF4c.1).
    pub andrade_exponent: f64,
    /// Creep: viscosity at `t_ref` for rock holding `water_ref` of water,
    /// the activation energy, and water weakening (C / C_ref)^-r with C
    /// floored at `water_floor` (HF7.1, Hirth and Kohlstedt 2003).
    pub eta_ref: f64,
    pub t_ref: f64,
    pub activation: f64,
    pub water_exponent: f64,
    pub water_ref: f64,
    pub water_floor: f64,
    pub melt_weakening: f64,
    /// Dry solidus and liquidus, a P² + b P + c, and the pressure they hold to.
    pub solidus: [f64; 3],
    pub liquidus: [f64; 3],
    pub fits_to_pa: f64,
    /// The magma ocean's liquidus, Simon form T₀ (P/P₀ + 1)^(1/c), P₀ in Pa.
    pub liquidus_deep: [f64; 3],
    pub latent: f64,
    /// The solidus rises `solidus_rise` K when `solidus_rise_at` of the
    /// mantle has been taken as melt (linear).
    pub solidus_rise: f64,
    pub solidus_rise_at: f64,
    /// Water lowers the solidus by a X^b K, X wt% water in the melt
    /// (Katz et al. 2003); water's share in minerals over melt.
    pub solidus_water_drop: [f64; 2],
    pub water_partition: f64,
    /// Water's solubility in the melt, x = a p^b, p in Pa (Lebrun et al. 2013).
    pub water_solubility: [f64; 2],
    /// Regassing (Cowan and Abbot 2014): hydrated crust's thickness and
    /// water, the share that survives into the deep mantle, and the ridge
    /// length over the circumference.
    pub hydrated_thickness: f64,
    pub hydrated_water: f64,
    pub regassing_efficiency: f64,
    pub ridge_per_circumference: f64,
    pub lockup: f64,
    pub grain: f64,
    pub perm_n: f64,
    pub perm_c: f64,
    /// Basalt: melt density and viscosity, and the solid crust's density.
    pub melt_density: f64,
    pub melt_viscosity: f64,
    pub crust_density: f64,
}

fn base_sheet() -> &'static sse_reference::Reference {
    static S: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    S.get_or_init(sse_reference::Reference::base)
}

impl Rock {
    /// From the sheet in force; outside a kernel call (a test, a tool) the
    /// shipped sheet.
    pub fn in_force() -> Rock {
        let ph = sse_physics::in_force();
        Rock::from_sheet(ph.sheet())
            .or_else(|| Rock::from_sheet(base_sheet()))
            .expect("the base sheet carries mantle-rock and basalt")
    }

    pub fn from_sheet(r: &sse_reference::Reference) -> Option<Rock> {
        use serde_json::Value as J;
        let rock = r.row("mixtures", "mantle-rock")?;
        let basalt = r.row("mixtures", "basalt")?;
        let v = |row: &serde_json::Map<String, J>, path: &[&str]| -> Option<f64> {
            let mut x = row.get(path[0])?;
            for k in &path[1..] {
                x = x.get(k)?;
            }
            x.get("v").and_then(J::as_f64).or_else(|| x.as_f64())
        };
        let c0 = r.constant("T0C")?;
        // A °C fit in GPa to K in Pa.
        let fit = |name: &str| -> Option<[f64; 3]> {
            let c = rock.get("phases")?.get(name)?.get("coeffs")?.as_array()?;
            let (a, b, c) = (
                c.first()?.as_f64()?,
                c.get(1)?.as_f64()?,
                c.get(2)?.as_f64()?,
            );
            Some([a * 1e-18, b * 1e-9, c + c0])
        };
        let pair = |path: &[&str]| -> Option<[f64; 2]> {
            let mut x = rock.get(path[0])?;
            for k in &path[1..] {
                x = x.get(k)?;
            }
            let c = x.get("coeffs")?.as_array()?;
            Some([c.first()?.as_f64()?, c.get(1)?.as_f64()?])
        };
        let to_gpa = rock
            .get("phases")?
            .get("solidus")?
            .get("valid_gpa")?
            .as_array()?
            .get(1)?
            .as_f64()?;
        let deep = rock
            .get("phases")?
            .get("liquidus_deep")?
            .get("coeffs")?
            .as_array()?;
        Some(Rock {
            density: v(rock, &["density"])?,
            k: v(rock, &["thermal", "conductivity"])?,
            kappa: v(rock, &["thermal", "diffusivity"])?,
            cp: v(rock, &["thermal", "heat_capacity"])?,
            alpha: v(rock, &["thermal", "expansivity"])?,
            rigidity: v(rock, &["rigidity"])?,
            andrade_exponent: v(rock, &["creep", "andrade_exponent"])?,
            eta_ref: v(rock, &["creep", "viscosity_ref"])?,
            t_ref: v(rock, &["creep", "t_ref"])?,
            activation: v(rock, &["creep", "activation"])?,
            water_exponent: v(rock, &["creep", "water_exponent"])?,
            water_ref: v(rock, &["creep", "water_ref"])?,
            water_floor: v(rock, &["creep", "water_floor"])?,
            melt_weakening: v(rock, &["creep", "melt_weakening"])?,
            solidus: fit("solidus")?,
            liquidus: fit("liquidus")?,
            fits_to_pa: to_gpa * 1e9,
            liquidus_deep: [
                deep.first()?.as_f64()?,
                deep.get(1)?.as_f64()? * 1e9,
                deep.get(2)?.as_f64()?,
            ],
            latent: v(rock, &["phases", "latent_fusion"])?,
            solidus_rise: v(rock, &["phases", "solidus_rise_depleted"])?,
            solidus_rise_at: v(rock, &["phases", "solidus_rise_depleted_at"])?,
            solidus_water_drop: pair(&["phases", "solidus_water_drop"])?,
            water_partition: v(rock, &["melt", "water_partition"])?,
            water_solubility: pair(&["melt", "water_solubility"])?,
            lockup: v(rock, &["melt", "lockup_share"])?,
            grain: v(rock, &["melt", "grain_size"])?,
            perm_n: v(rock, &["melt", "permeability_exponent"])?,
            perm_c: v(rock, &["melt", "permeability_constant"])?,
            melt_density: v(basalt, &["density_liquid"])?,
            melt_viscosity: v(basalt, &["viscosity_liquid"])?,
            crust_density: v(basalt, &["density"])?,
            hydrated_thickness: v(basalt, &["regassing", "hydrated_thickness"])?,
            hydrated_water: v(basalt, &["regassing", "hydrated_water"])?,
            regassing_efficiency: v(basalt, &["regassing", "efficiency"])?,
            ridge_per_circumference: v(basalt, &["regassing", "ridge_per_circumference"])?,
        })
    }
}

/// HF4c.2: the ice of a shell over an ocean as the tide reads it: the data
/// sheet's `surface-ice` row (elastic modulus, Poisson's ratio, creep near
/// melting) and liquid water's density, SI units.
#[derive(Clone, PartialEq, Debug)]
pub struct Ice {
    pub rigidity: f64,
    pub poisson: f64,
    pub viscosity_melting: f64,
    pub activation: f64,
    pub ocean_density: f64,
    /// The ice itself: density, where it melts and the heat that takes (TX2a).
    pub density: f64,
    pub melts: f64,
    pub latent: f64,
}

impl Ice {
    /// From the sheet in force; outside a kernel call the shipped sheet.
    pub fn in_force() -> Ice {
        let ph = sse_physics::in_force();
        Ice::from_sheet(ph.sheet())
            .or_else(|| Ice::from_sheet(base_sheet()))
            .expect("the base sheet carries surface-ice's rheology and water")
    }

    pub fn from_sheet(r: &sse_reference::Reference) -> Option<Ice> {
        use serde_json::Value as J;
        let v = |row: &serde_json::Map<String, J>, path: &[&str]| -> Option<f64> {
            let mut x = row.get(path[0])?;
            for k in &path[1..] {
                x = x.get(k)?;
            }
            x.get("v").and_then(J::as_f64).or_else(|| x.as_f64())
        };
        let ice = r.row("mixtures", "surface-ice")?;
        let water = r.row("substances", "h2o")?;
        Some(Ice {
            rigidity: v(ice, &["rigidity"])?,
            poisson: v(ice, &["poisson_ratio"])?,
            viscosity_melting: v(ice, &["creep", "viscosity_melting"])?,
            activation: v(ice, &["creep", "activation"])?,
            ocean_density: v(water, &["phases", "density_liquid"])?,
            density: v(water, &["phases", "density_solid"])?,
            melts: r.constant("T0C")?,
            latent: v(water, &["phases", "latent_fusion"])?,
        })
    }
}

/// What a great crater's walls must overcome to slump: how hard a material
/// is pushed before it gives way, Pa, and its density, kg/m³.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Bearing {
    pub strength: f64,
    pub density: f64,
}

impl Bearing {
    /// The sheet's (surface-rock, surface-ice) in force: the strengths that
    /// settle how large a world must be to round itself.
    pub fn in_force() -> (Bearing, Bearing) {
        (Bearing::of("surface-rock"), Bearing::of("surface-ice"))
    }

    /// What rock and ice hold over geological time against a world's own
    /// weight, the sheet's (formation-rock, formation-water) in force: the
    /// strengths the small bodies' shapes read.
    pub fn over_ages() -> (Bearing, Bearing) {
        (
            Bearing::of("formation-rock"),
            Bearing::of("formation-water"),
        )
    }

    fn of(name: &str) -> Bearing {
        let from = |r: &sse_reference::Reference| {
            let row = r.row("mixtures", name)?;
            let v = |k: &str| {
                let x = row.get(k)?;
                x.get("v").and_then(|v| v.as_f64()).or_else(|| x.as_f64())
            };
            Some(Bearing {
                strength: v("yield_strength")?,
                density: v("density")?,
            })
        };
        let ph = sse_physics::in_force();
        from(ph.sheet())
            .or_else(|| from(base_sheet()))
            .expect("the base sheet carries every ground's strength")
    }
}

/// One step of the history.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CoreStep {
    pub t_gyr: f64,
    pub t_mantle_k: f64,
    pub t_cmb_k: f64,
    /// Heat out of the core and out of the mantle's top, TW.
    pub q_core_tw: f64,
    pub q_surface_tw: f64,
    /// Through the core's top, W/m²: total, conducted along the adiabat,
    /// and the dynamo's power as an equivalent flux (thermal, inner core,
    /// magnesium).
    pub q_cmb_w_m2: f64,
    pub q_adiabat_w_m2: f64,
    pub q_dynamo_w_m2: f64,
    pub inner_core_km: f64,
    /// MF2, the field ledger's Make test: the stirring flow's speed (m/s),
    /// the magnetic Reynolds number of the liquid shell, and how far the
    /// dynamo runs (0 to 1).
    pub flow_m_s: f64,
    pub rm: f64,
    pub onset: f64,
    /// rms field inside the core, μT (0: no dynamo).
    pub field_ut: f64,
    /// HF4b.1, melt design section 7: where the heat goes, W/m² of surface,
    /// one set of names. They close at every step:
    /// heat_lost = heat_conducted + heat_erupted;
    /// heat_made = heat_radiogenic + heat_tidal;
    /// heat_lost = heat_made + mantle_cooling + lid_cooling + core_heat;
    /// core_heat = core_freezing + core_cooling.
    /// A store's cooling is negative while it warms.
    #[serde(default)]
    pub heat_lost: f64,
    #[serde(default)]
    pub heat_conducted: f64,
    #[serde(default)]
    pub heat_erupted: f64,
    #[serde(default)]
    pub heat_made: f64,
    #[serde(default)]
    pub heat_radiogenic: f64,
    #[serde(default)]
    pub heat_tidal: f64,
    /// HF4c.1: the world's own tidal response at this state (Im k2 of a
    /// uniform Andrade body) and the heat it gives, W/m²: the heat the world
    /// takes unless a measured heat is given.
    #[serde(default)]
    pub im_k2: f64,
    #[serde(default)]
    pub tidal_own: f64,
    /// HF4c.2: how surely liquid lies under the world's ice, 0 to 1, and the
    /// heat its ice shell makes flexing over it, W/m² (counted in
    /// heat_tidal and, as it leaves through the shell, in heat_conducted).
    #[serde(default)]
    pub ocean: f64,
    #[serde(default)]
    pub shell_heat: f64,
    #[serde(default)]
    pub core_heat: f64,
    #[serde(default)]
    pub core_freezing: f64,
    #[serde(default)]
    pub core_cooling: f64,
    #[serde(default)]
    pub mantle_cooling: f64,
    #[serde(default)]
    pub lid_cooling: f64,
    /// The stiff lid's thickness (a plate's, under moving plates), and the
    /// crust's (zero until HF4b.2 makes crust), km.
    #[serde(default)]
    pub lid_km: f64,
    #[serde(default)]
    pub crust_km: f64,
    /// Melt made and erupted, m of rock over the whole surface per Myr, and
    /// the melt zone's liquid share (zero until HF4b.2).
    #[serde(default)]
    pub melt_made: f64,
    #[serde(default)]
    pub melt_erupted: f64,
    #[serde(default)]
    pub melt_retained: f64,
    /// Share of the mantle's fertile rock left (1 at the start; melting
    /// takes it, a crust pushed under or sinking plates bring it back).
    #[serde(default)]
    pub fertile: f64,
    /// HF7.1: water in the mantle, ppm by mass; water bound in the crust,
    /// kg; and water given to the air over the step that ended here, kg per
    /// Myr (mantle water design section 2).
    #[serde(default)]
    pub water: f64,
    #[serde(default)]
    pub water_crust: f64,
    #[serde(default)]
    pub water_degassed: f64,
}

impl CoreStep {
    /// The step a share `f` of the way from `a` to `b`: every number
    /// linearly. A read between two grid points (melt design 6.1).
    pub(crate) fn between(a: &CoreStep, b: &CoreStep, f: f64) -> CoreStep {
        let l = |x: f64, y: f64| x + (y - x) * f;
        CoreStep {
            t_gyr: l(a.t_gyr, b.t_gyr),
            t_mantle_k: l(a.t_mantle_k, b.t_mantle_k),
            t_cmb_k: l(a.t_cmb_k, b.t_cmb_k),
            q_core_tw: l(a.q_core_tw, b.q_core_tw),
            q_surface_tw: l(a.q_surface_tw, b.q_surface_tw),
            q_cmb_w_m2: l(a.q_cmb_w_m2, b.q_cmb_w_m2),
            q_adiabat_w_m2: l(a.q_adiabat_w_m2, b.q_adiabat_w_m2),
            q_dynamo_w_m2: l(a.q_dynamo_w_m2, b.q_dynamo_w_m2),
            inner_core_km: l(a.inner_core_km, b.inner_core_km),
            flow_m_s: l(a.flow_m_s, b.flow_m_s),
            rm: l(a.rm, b.rm),
            onset: l(a.onset, b.onset),
            field_ut: l(a.field_ut, b.field_ut),
            heat_lost: l(a.heat_lost, b.heat_lost),
            heat_conducted: l(a.heat_conducted, b.heat_conducted),
            heat_erupted: l(a.heat_erupted, b.heat_erupted),
            heat_made: l(a.heat_made, b.heat_made),
            heat_radiogenic: l(a.heat_radiogenic, b.heat_radiogenic),
            heat_tidal: l(a.heat_tidal, b.heat_tidal),
            im_k2: l(a.im_k2, b.im_k2),
            tidal_own: l(a.tidal_own, b.tidal_own),
            ocean: l(a.ocean, b.ocean),
            shell_heat: l(a.shell_heat, b.shell_heat),
            core_heat: l(a.core_heat, b.core_heat),
            core_freezing: l(a.core_freezing, b.core_freezing),
            core_cooling: l(a.core_cooling, b.core_cooling),
            mantle_cooling: l(a.mantle_cooling, b.mantle_cooling),
            lid_cooling: l(a.lid_cooling, b.lid_cooling),
            lid_km: l(a.lid_km, b.lid_km),
            crust_km: l(a.crust_km, b.crust_km),
            melt_made: l(a.melt_made, b.melt_made),
            melt_erupted: l(a.melt_erupted, b.melt_erupted),
            melt_retained: l(a.melt_retained, b.melt_retained),
            fertile: l(a.fertile, b.fertile),
            water: l(a.water, b.water),
            water_crust: l(a.water_crust, b.water_crust),
            water_degassed: l(a.water_degassed, b.water_degassed),
        }
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CoreEvent {
    pub t_gyr: f64,
    /// dynamo-start, inner-core-birth, dynamo-death.
    pub kind: String,
    pub why: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CoreHistory {
    pub version: String,
    pub core_radius_km: f64,
    pub core_density_kg_m3: f64,
    pub cmb_pressure_gpa: f64,
    pub steps: Vec<CoreStep>,
    pub events: Vec<CoreEvent>,
    /// Is a dynamo running now, and why (or why not).
    pub dynamo_now: bool,
    pub why_now: String,
}

/// The magnetic Reynolds number at which a dynamo starts: the onset block's own setting.
pub fn onset_from() -> f64 {
    sse_physics::setting("sse.dynamo.onset", "from").unwrap_or(f64::NAN)
}

/// A power in terawatts, to two figures.
fn tw(w: f64) -> String {
    let x = w / 1e12;
    if x.abs() >= 10.0 {
        format!("{x:.0} TW")
    } else if x.abs() >= 1.0 {
        format!("{x:.1} TW")
    } else if x.abs() >= 0.01 {
        format!("{x:.2} TW")
    } else {
        format!("{:.1} GW", x * 1000.0)
    }
}

/// Melting point of iron, K, at `p_gpa`: Anzellini et al. 2013's two Simon
/// lines, face-centred (γ) iron's below the γ-ε-liquid triple point at
/// 98.5 GPa and 3,712 K (their eq. 2), hexagonal (ε) iron's above it (eq. 3,
/// fitted 50 to 205 GPa, 6,230 K at the inner core boundary's 330 GPa).
/// Every core deeper than the triple point melts on the ε line: the γ line
/// carried past it gives iron 400 K too low a melting point at 330 GPa.
pub(crate) fn iron_melt_k(p_gpa: f64) -> f64 {
    crate::laws::run("sse.interior.iron_melting", &[p_gpa])
}

/// Pressure at radius `rc` under a mantle of mean density `rho_m` from `rc`
/// to `r` around a core of mass `mc`, Pa: its weight, integrated down. Rock
/// squeezed by its own weight is denser at depth: the density rises linearly
/// with depth from the uncompressed rock's `rho_top` at the surface, its
/// slope set by the mantle's mass (PREM's mantle is close to linear,
/// Dziewonski and Anderson 1981). A mantle lighter on average than its rock
/// (an icy or porous one) keeps one density throughout.
fn mantle_weight(r: f64, rc: f64, mc: f64, rho_m: f64, rho_top: f64) -> f64 {
    let g_n = sse_core::constants::g();
    let d = r - rc;
    let (r3, c3) = (r * r * r, rc * rc * rc);
    let vol = 4.0 / 3.0 * m::PI * (r3 - c3);
    let first = r * (r3 - c3) / 3.0 - (r3 * r - c3 * rc) / 4.0;
    let (top, slope) = if rho_m > rho_top && first > 0.0 {
        (rho_top, (rho_m - rho_top) * vol / (4.0 * m::PI * first))
    } else {
        (rho_m, 0.0)
    };
    let n = 64;
    let mut p = 0.0;
    for i in 0..n {
        let rr = r - d * (i as f64 + 0.5) / n as f64;
        let rho = top + slope * (r - rr);
        // Mass from the core out to `rr`: the core plus the shell's
        // ∫ 4π r'² (top + slope (r − r')) dr'.
        let (q3, q4) = (rr * rr * rr, rr * rr * rr * rr);
        let shell =
            4.0 * m::PI * ((top + slope * r) * (q3 - c3) / 3.0 - slope * (q4 - c3 * rc) / 4.0);
        p += rho * g_n * (mc + shell) / (rr * rr) * d / n as f64;
    }
    p
}

/// ρ/ρ₀ of a solid at `p_gpa` by the Vinet equation of state
/// P = 3K₀ (1−x)/x² exp(1.5 (K₀′−1)(1−x)), x = (ρ₀/ρ)^⅓, inverted by bisection.
fn vinet_compression(p_gpa: f64, k0: f64, k0p: f64) -> f64 {
    if p_gpa <= 0.0 {
        return 1.0;
    }
    let law = crate::laws::held("sse.interior.squeeze_pressure");
    let pres = |c: f64| crate::laws::ask(&law, &[c, k0, k0p]);
    let (mut lo, mut hi) = (1.0, 4.0);
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if pres(mid) < p_gpa {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

/// Melt and its heat at one state of the march (melt design 3.3 to 3.8):
/// watts, m³/s of melt, W/m² of surface for the fluxes.
#[derive(Clone, Copy, Debug)]
struct Melt {
    /// What convection brings to the lid's base (or the plate), W/m².
    q_m: f64,
    /// The lid's base temperature (the surface's under plates), K.
    t_lb: f64,
    /// The mantle's turnover speed, m/s.
    u: f64,
    /// The melt zone's mean melt share and thickness, m.
    f_bar: f64,
    thick: f64,
    /// Melt made, erupted, m³/s; the lid's burial speed, m/s.
    made: f64,
    erupted: f64,
    intruded: f64,
    burial: f64,
    /// Melt held in the zone (share) and its latent heat, J.
    phi: f64,
    e_phi: f64,
    /// Heat made in the mantle, W; in the crust, W/m².
    heat_m: f64,
    h_cr: f64,
    /// Heat the melt takes from the mantle, gives the surface, gives the
    /// lid, W.
    hm: f64,
    he: f64,
    hi: f64,
    /// HF4c.1: the tidal heat the mantle takes, W/m² of surface (its own
    /// response, or the given heat where one is given), and its own
    /// response, Im k2, with the heat that gives.
    tidal: f64,
    im_k2: f64,
    tidal_own: f64,
}

/// HF4c.1: the tide a world feels from its host. `load(t)` is the tidal heat
/// at `t` Gyr per unit of the world's Im k2, W/m² of surface (the heating
/// law's factor: the orbit, its stretch then and the host), `omega` the tide's frequency, rad/s. `given` says the heat is
/// given (a measured heat): the world's own response is then worked out and
/// published beside it, and the given heat is what heats it.
pub struct TideLoad<'a> {
    pub load: &'a dyn Fn(f64) -> f64,
    pub omega: f64,
    pub given: bool,
}

/// A tide whose heat could not reach a millionth of a watt a square metre
/// even in the softest world (Im k2 of 3/2) is not worked through the
/// history: planets round their star, far moons ("don't simulate what makes
/// no difference").
pub const TIDE_LOAD_FLOOR_W_M2: f64 = 1e-6 / 1.5;

/// The thinnest a lid is kept, m: below it the lid has melted through.
const LID_FLOOR: f64 = 1.0;

/// A world's iron core as its weight squeezes it: radius m, density kg/m³
/// and the pressure at its top, Pa.
pub struct CoreSize {
    pub rc: f64,
    pub rho_c: f64,
    pub p_cmb: f64,
}

/// The core's size from iron squeezed by its own and the mantle's weight:
/// guess a density, find the radius and the mean pressure, read iron's
/// density there, repeat. None where the core would not fit inside the world.
// plumbing: the fixed-point stepping moved out of core_history (BE6f) so the
// moment factor shares it; the laws it steps are iron's squeeze
// (vinet_compression) and the mantle's weight, each on its own.
pub fn core_size(s: &CoreSettings, b: &Body) -> Option<CoreSize> {
    let g_n = sse_core::constants::g();
    let mass = b.mass_earth * M_EARTH;
    let r = b.radius_earth * R_EARTH;
    let cmf = b.core_mass_fraction.clamp(0.0, 0.95);
    let mc = mass * cmf;
    let mm = mass - mc;
    let light = b.core_light_fraction.unwrap_or(s.light_fraction);
    let rho_alloy0 = s.iron_rho0 * (1.0 - s.density_deficit_per_light * light).max(0.3);
    let rock = Rock::in_force();
    let mut rho_c = rho_alloy0;
    let mut rc = 0.0;
    let mut p_cmb = 0.0;
    for _ in 0..30 {
        rc = m::cbrt(3.0 * mc / (4.0 * m::PI * rho_c));
        if rc >= r {
            return None;
        }
        let vm = 4.0 / 3.0 * m::PI * (r * r * r - rc * rc * rc);
        let rho_m = mm / vm.max(1.0);
        p_cmb = mantle_weight(r, rc, mc, rho_m, rock.density);
        let p_mean = p_cmb + 0.4 * (2.0 / 3.0 * m::PI * g_n * rho_c * rho_c * rc * rc);
        let next = rho_alloy0 * vinet_compression(p_mean / 1e9, s.iron_k0_gpa, s.iron_k0_prime);
        if (next - rho_c).abs() < 0.1 {
            rho_c = next;
            break;
        }
        rho_c = next;
    }
    Some(CoreSize { rc, rho_c, p_cmb })
}

/// The spin a dynamo turns with, s: the orbit's period when locked, else the
/// body's own, else the climate's default.
fn dynamo_spin_s(s: &CoreSettings, b: &Body, locked: bool) -> f64 {
    if locked {
        b.orbit
            .as_ref()
            .filter(|o| o.a_au > 0.0 && o.host_msun > 0.0)
            .and_then(|o| {
                let both = o.host_msun * sse_core::sheet::M_SUN + b.mass_earth * M_EARTH;
                sse_physics::run("sse.orbit.period", &[o.a_au * sse_core::sheet::AU, both]).ok()
            })
            .map(|p| p[0])
    } else {
        None
    }
    .or_else(|| b.spin_hours.map(|h| h.abs() * 3600.0).filter(|x| *x > 0.0))
    .unwrap_or(s.spin_hours_default * 3600.0)
}

/// The history, or None for a world with no iron core to speak of (or no
/// solid interior). `heat_w_m2(t)` is the heat made at `t` Gyr, W/m² of
/// surface: radiogenic, and tidal heat given (a measured heat, past spans).
/// `tide`, when the world feels one, adds the heat of its own tidal response
/// at each step's state (HF4c.1, melt design 4.1).
pub fn core_history(
    s: &CoreSettings,
    b: &Body,
    env: &SurfaceEnvelope,
    heat_w_m2: &dyn Fn(f64) -> (f64, f64),
    tide: Option<&TideLoad>,
) -> Option<CoreHistory> {
    if b.deep_envelope || b.core_mass_fraction < 0.01 || b.mass_earth <= 0.0 {
        return None;
    }
    let g_n = sse_core::constants::g();
    let spin_s = dynamo_spin_s(s, b, env.locked);
    let mass = b.mass_earth * M_EARTH;
    let r = b.radius_earth * R_EARTH;
    let cmf = b.core_mass_fraction.clamp(0.0, 0.95);
    let mc = mass * cmf;
    let mm = mass - mc;
    let light = b.core_light_fraction.unwrap_or(s.light_fraction);
    let rock = Rock::in_force();
    let CoreSize { rc, rho_c, p_cmb } = core_size(s, b)?;
    let vm = 4.0 / 3.0 * m::PI * (r * r * r - rc * rc * rc);
    let rho_m = mm / vm.max(1.0);
    let d = r - rc;
    let a_s = 4.0 * m::PI * r * r;
    let a_c = 4.0 * m::PI * rc * rc;
    let g_s = g_n * mass / (r * r);
    let g_c = g_n * mc / (rc * rc);
    // HF4c.1: the tide it feels, worked only where it could matter.
    let rho_bulk = mass / (4.0 / 3.0 * m::PI * r * r * r);
    let (omega, given) = tide.map_or((0.0, false), |x| (x.omega, x.given));
    let load_at = |t: f64| {
        tide.map(|x| (x.load)(t))
            .filter(|l| *l >= TIDE_LOAD_FLOOR_W_M2)
            .unwrap_or(0.0)
    };
    let melt =
        |p_pa: f64| iron_melt_k(p_pa / 1e9) * (1.0 - s.melt_depression_per_light * light).max(0.3);
    let p_at = |rr: f64| p_cmb + 2.0 / 3.0 * m::PI * g_n * rho_c * rho_c * (rc * rc - rr * rr);
    // The core's adiabat: temperature rises as the liquid's density to its
    // Grüneisen parameter, T(r) = T_cmb (ρ(r) / ρ(R_c))^γ, the density
    // iron's own compression at the pressure there (the Vinet law that sized
    // the core). Both it and the melting curve are functions of radius
    // alone, so they are tabled once: `ad[i]` the adiabat over T_cmb and
    // `freeze_at[i]` the melting point over it, the T_cmb at which radius i
    // sits exactly on the melting curve.
    const NR: usize = 128;
    let rho_at = |rr: f64| vinet_compression(p_at(rr) / 1e9, s.iron_k0_gpa, s.iron_k0_prime);
    let rho_top = rho_at(rc);
    let ad: Vec<f64> = (0..=NR)
        .map(|i| {
            m::pow(
                rho_at(rc * i as f64 / NR as f64) / rho_top,
                s.gruneisen_core,
            )
        })
        .collect();
    let freeze_at: Vec<f64> = (0..=NR)
        .map(|i| melt(p_at(rc * i as f64 / NR as f64)) / ad[i])
        .collect();
    // The inner core at `t_cmb`: out to where the adiabat meets the melting
    // curve, walking out from the centre (frozen where t_cmb is below
    // `freeze_at`) and interpolating the crossing.
    let inner = |t_cmb: f64| -> f64 {
        if t_cmb >= freeze_at[0] {
            return 0.0;
        }
        for i in 1..=NR {
            if t_cmb >= freeze_at[i] {
                let (a, b) = (freeze_at[i - 1], freeze_at[i]);
                let f = (a - t_cmb) / (a - b).max(1e-12);
                return rc * ((i - 1) as f64 + f) / NR as f64;
            }
        }
        rc
    };
    let adiabat_ratio = m::exp(rock.alpha * g_s * d / rock.cp);
    let eps_m = 0.5 * (1.0 + adiabat_ratio);
    let eps_c = {
        // Mean of the adiabat over the core's mass, relative to its top.
        let n = 32;
        let mut num = 0.0;
        let mut den = 0.0;
        for i in 0..n {
            let x = (i as f64 + 0.5) / n as f64;
            let w = x * x;
            let j = x * NR as f64;
            let k = (j as usize).min(NR - 1);
            num += w * (ad[k] + (ad[k + 1] - ad[k]) * (j - k as f64));
            den += w;
        }
        num / den
    };
    let ph = sse_physics::in_force();
    let block = |id: &str, x: &[f64]| -> Vec<f64> {
        ph.blocks()
            .run(id, x)
            .unwrap_or_else(|e| panic!("base block {id}: {e}"))
    };
    // The core alloy's expansivity and heat capacity are the convected-flux
    // block's own settings, so an edit there reaches the whole core.
    let alloy = |name: &str| {
        sse_physics::setting("sse.dynamo.convected_flux", name)
            .unwrap_or_else(|e| panic!("base block: {e}"))
    };
    let (alpha_core, cp_core) = (alloy("alpha"), alloy("cp"));
    let light_contrast = sse_physics::setting("sse.dynamo.compositional_power", "drho")
        .unwrap_or_else(|e| panic!("base block: {e}"));
    let onset_lo = onset_from();
    let lid_growth = sse_physics::law("sse.heat.lid_growth")
        .unwrap_or_else(|e| panic!("base block sse.heat.lid_growth: {e}"));
    // Creep weakened by the mantle's water, `wet` its mass fraction (HF7.1:
    // (C / C_ref)^-r, C floored where rock creeps as dry; Hirth and Kohlstedt
    // 2003), softened by the melt the rock holds (`sse.melt.softening`, Mei
    // et al. 2002).
    let eta = |t: f64, wet: f64, phi: f64| {
        let c = wet.max(1e-30);
        let dry = rock.eta_ref
            * block(
                "sse.melt.water_creep",
                &[
                    c,
                    rock.water_floor,
                    rock.water_ref.max(1e-30),
                    rock.water_exponent,
                ],
            )[0]
            * m::exp(rock.activation / R_GAS * (1.0 / t.max(100.0) - 1.0 / rock.t_ref));
        if phi > 0.0 {
            block(
                "sse.melt.softening",
                &[phi, rock.lockup, rock.melt_weakening, dry, rock.rigidity],
            )[0]
        } else {
            dry
        }
    };
    let t_s = env.t_surface_now_k.max(1.0);
    // HF4c.2: an ice shell floating on an ocean flexes far more than rock
    // and makes its heat in the shell itself. At heat flow `q` through the
    // shell: how surely liquid lies under it, and the shell's Im k2
    // (`sse.tides.ice_shell_response`, Beuthe 2015).
    let ice = Ice::in_force();
    let layer = crate::water_layer_m(b);
    let shell_at = |q: f64| -> (f64, f64) {
        let ocean = crate::ocean_under_ice(layer, t_s, q);
        if ocean <= 0.0 {
            return (0.0, 0.0);
        }
        let ki = block(
            "sse.tides.ice_shell_response",
            &[
                ice.rigidity,
                ice.viscosity_melting,
                ice.activation,
                crate::K_ICE_651 / crate::T_MELT_ICE_K,
                crate::T_MELT_ICE_K,
                t_s,
                q,
                omega,
                ice.ocean_density,
                rho_bulk,
                g_s,
                r,
                ice.poisson,
            ],
        )[0];
        (ocean, ki.max(0.0))
    };
    // The shell over `below` W/m² rising from beneath, under a tide of
    // `load` W/m² per unit Im k2: the heat flow q whose shell makes
    // q − below, found by halving in log q (the shell's heat falls as it
    // thickens, so q − below − heat rises with q). Returns the ocean, the
    // shell's Im k2 and its heat.
    let shell_over = |below: f64, load: f64| -> (f64, f64, f64) {
        if load <= 0.0 || layer <= 0.0 || t_s >= crate::T_MELT_ICE_K {
            return (0.0, 0.0, 0.0);
        }
        let miss = |q: f64| {
            let (o, k) = shell_at(q);
            q - below - o * load * k
        };
        let lo0 = below.max(1e-9);
        let (mut lo, mut hi) = (lo0, lo0 + 3.0 * load);
        let q = if miss(lo) >= 0.0 {
            lo
        } else {
            for _ in 0..60 {
                if hi <= lo * (1.0 + 1e-6) {
                    break;
                }
                let mid = m::sqrt(lo * hi);
                if miss(mid) > 0.0 {
                    hi = mid;
                } else {
                    lo = mid;
                }
            }
            hi
        };
        let (o, k) = shell_at(q);
        (o, k, o * load * k)
    };
    let mut rock_prev = 0.0;
    let age = b.age_gyr.max(0.0);
    let start = (b.magma_end_myr / 1000.0).clamp(0.0, age);
    // The mantle starts where its magma ocean froze, but never colder than
    // its own surface: a world whose surface is hotter than that (a lava
    // world close to a bright star) keeps its magma ocean, and a mantle
    // under it cannot be colder than the rock above it.
    let mut t_u = s.t_mantle_start_k.max(t_s + 1.0);
    // The core's start (HF7.2): metal last met molten rock at a share of the
    // core-mantle boundary's pressure, on the rock's liquidus there, and
    // warmed on its own adiabat sinking to the core (Rubie et al. 2015). A
    // giant impact that melted the whole mantle leaves the core at the
    // liquidus at the core's top plus the impact's excess (Zhou et al. 2024).
    let [l_t0, l_p0, l_c] = rock.liquidus_deep;
    let formed = block(
        "sse.core.start_temperature",
        &[
            p_cmb,
            b.giant_impact_share.unwrap_or(0.0),
            l_t0,
            l_p0,
            l_c,
            alpha_core,
            rho_c,
            cp_core,
        ],
    )[0];
    let mut t_c = formed.max(melt(p_cmb));
    // The regime at `t`; past the timeline's end (the grid's last point
    // overshoots the body's age) the last regime holds.
    let mobile_at = |t: f64| {
        env.timeline
            .iter()
            .find(|x| t >= x.from_gyr && t <= x.to_gyr)
            .or_else(|| env.timeline.iter().rfind(|x| t > x.to_gyr))
            .map(|x| x.regime == "mobile-lid" || x.regime.contains("magma"))
            .unwrap_or(false)
    };
    // The grid (melt design 6.1): from the march's start, each step
    // `grid_growth` times the last, capped; a function of the body alone.
    let step_cap = (s.step_myr / 1000.0).max(1e-4);
    let growth = s.grid_growth.max(1.0);
    let mut h_next = (s.grid_first_myr / 1000.0).clamp(1e-6, step_cap);
    let sec = 3.155_76e16; // seconds a Gyr
                           // CT4b: the field at a state of the core, μT, from the magnetism flow.
    let field_law = magnetism::law();
    let field_ut = |heat_flux: f64, onset: f64, shell: f64, flow_speed: f64| {
        let d = Dynamo {
            density: rho_c,
            heat_flux,
            onset,
            spin_period: spin_s,
            shell,
            flow_speed,
            dynamo_radius: rc,
            radius: r,
        };
        d.field(&field_law, "").rms_t.unwrap_or(0.0) * 1e6
    };
    let mut steps = vec![];
    let mut events = vec![];
    let mut t = start;
    let mut nucleated = false;
    let mut ric_prev = 0.0;
    let mut on_prev = false;
    let mut first = true;
    let mut why_now;
    // Heat out of the mantle's top, W/m², for a mantle at `t_u` of viscosity
    // `eta`: moving plates, or a stagnant lid (Solomatov and Moresi 2000).
    let top = |t_u: f64, mobile: bool, eta: f64| {
        let dtm = (t_u - t_s).max(0.0);
        let ra = rock.alpha * rho_m * g_s * dtm * d * d * d / (rock.kappa * eta);
        if mobile {
            rock.k * dtm / d * m::cbrt((ra / s.ra_critical).max(0.0))
        } else {
            let theta = rock.activation * dtm / (R_GAS * t_u * t_u);
            0.53 * rock.k * dtm / d * m::pow(theta.max(1.0), -4.0 / 3.0) * m::cbrt(ra.max(0.0))
        }
    };
    // HF4b.1: the stiff lid is kept state (melt design 3.2). Its base is a
    // fixed step below the mantle (`sse.heat.lid_base_temperature`), it
    // conducts what its thickness allows with the lava burying it
    // (`sse.heat.lid_conduction_with_burial`), and it thickens when its base
    // loses more than the mantle and the intruded melt deliver
    // (`sse.heat.lid_growth`, the Stefan rule, stepped backward so it is
    // stable at any step).
    let lid_base = |t_u: f64| {
        block("sse.heat.lid_base_temperature", &[t_u, rock.activation])[0].clamp(t_s, t_u.max(t_s))
    };
    // Lava buries the lid at the erupted mass flux; the burial's Péclet
    // number is that flux over k/c, so the diffusivity paired with the melt's
    // volume flux is k/(ρ_melt c), and the lid's heat sum closes exactly.
    let kappa_burial = rock.k / (rock.melt_density * rock.cp);
    // Surface and base conduction of a lid `lid` thick over a base at `t_lb`,
    // with heat `h_cr` W/m² made in its crust and lava burying it at `v` m/s.
    let conduct = |t_lb: f64, lid: f64, h_cr: f64, v: f64| {
        let q = block(
            "sse.heat.lid_conduction_with_burial",
            &[rock.k, t_lb, t_s, lid, h_cr, v, kappa_burial],
        );
        (q[0], q[1])
    };
    // A plate's thickness: the rock that conducts what the mantle loses.
    let plate = |t_u: f64, q: f64| (rock.k * (t_u - t_s) / q.max(1e-12)).clamp(1.0, d.max(1.0));
    let lid_max = d * (1.0 - 1e-6);
    // The melting curves' floor: the mantle's base, or the depth where the
    // fits stop holding.
    let floor = d.min(rock.fits_to_pa / (rho_m * g_s));
    let a_lid_top = |lid: f64| 4.0 * m::PI * (r - lid) * (r - lid);
    // Melt and its heat for a mantle at `t_u` (melt design 3.3 to 3.8) under
    // a lid `lid` thick (a plate: the zone starts at the surface), its rock
    // softened by `phi_soft`, with `taken` of it already taken as melt, its
    // fertile share `x`, water `wet` and heat-making share `hpe`, heated by
    // `qc` W from the core and `rad`, `tidal` W/m² made.
    #[allow(clippy::too_many_arguments)]
    let melt_at = |t_u: f64,
                   lid: f64,
                   mobile: bool,
                   x: f64,
                   wet: f64,
                   hpe: f64,
                   phi_soft: f64,
                   taken: f64,
                   qc: f64,
                   rad: f64,
                   tidal: f64,
                   load: f64| {
        let eta_m = eta(t_u, wet, phi_soft);
        let q_m = top(t_u, mobile, eta_m);
        // The world's own tidal response at this state (HF4c.1): a uniform
        // Andrade body of the mantle's rock at its viscosity now.
        let im_k2 = if load > 0.0 {
            block(
                "sse.tides.andrade_response",
                &[
                    rock.rigidity,
                    eta_m,
                    rho_bulk,
                    g_s,
                    r,
                    omega,
                    rock.andrade_exponent,
                    1.0,
                ],
            )[0]
            .max(0.0)
        } else {
            0.0
        };
        let tidal_own = load * im_k2;
        let tidal = if given { tidal } else { tidal + tidal_own };
        let t_lb = if mobile { t_s } else { lid_base(t_u) };
        let z_top = if mobile { 0.0 } else { lid };
        let u = if q_m > 0.0 && t_u > t_lb {
            block(
                "sse.heat.boundary_layer_speed",
                &[rock.kappa, d, rock.k, t_u - t_lb, q_m],
            )[0]
        } else {
            0.0
        };
        // Depleted rock melts hotter; water lowers the solidus by a X^b K, X
        // the water (wt%) of the first melt, C / D (Katz et al. 2003; HF7.1).
        let x_melt = 100.0 * (wet / rock.water_partition.max(1e-9)).min(1.0);
        let [wa, wb] = rock.solidus_water_drop;
        let rise = rock.solidus_rise * taken / rock.solidus_rise_at.max(1e-9)
            - wa * m::pow(x_melt.max(0.0), wb);
        let [sa, sb, sc] = rock.solidus;
        let [la, lb, lc] = rock.liquidus;
        let z = block(
            "sse.melt.zone",
            &[
                t_u,
                z_top,
                floor,
                rho_m,
                g_s,
                rock.alpha,
                rock.cp,
                rock.latent,
                sa,
                sb,
                sc,
                la,
                lb,
                lc,
                rise,
            ],
        );
        let (f_bar, thick) = (z[0], z[1]);
        let r_mid = r - z_top - 0.5 * thick;
        let v_zone = 4.0 * m::PI * r_mid * r_mid * thick;
        // Under plates melt carries only its latent heat: the plate scaling
        // already counts the cooling of the new crust (3.8).
        let t_carry = if mobile { t_u } else { t_lb };
        let per = rock.latent + rock.cp * (t_u - t_carry);
        let supply = if f_bar > 0.0 && u > 0.0 {
            block("sse.melt.supply", &[u, f_bar, v_zone, x, d])[0]
        } else {
            0.0
        };
        let heat_m = (rad * hpe + tidal) * a_s;
        let surplus = heat_m + qc - q_m * a_s - rock.melt_density * supply * per;
        let in_place = if surplus > 0.0 && v_zone > 0.0 {
            let r_top = r - z_top;
            let v_mantle = 4.0 / 3.0 * m::PI * (r_top * r_top * r_top - rc * rc * rc);
            let f_z = (v_zone / v_mantle.max(1.0)).min(1.0);
            let f_t = (tidal * a_s / heat_m.max(1e-30)).clamp(0.0, 1.0);
            block(
                "sse.melt.in_place",
                &[
                    surplus,
                    f_z * (1.0 - f_t) + f_t,
                    rock.melt_density,
                    rock.latent,
                    rock.cp,
                    t_u,
                    t_carry,
                ],
            )[0]
        } else {
            0.0
        };
        let made = supply + in_place;
        let phi = if made > 0.0 {
            block(
                "sse.melt.retained",
                &[
                    made,
                    a_lid_top(z_top),
                    rock.melt_viscosity,
                    rock.grain,
                    (rock.density - rock.melt_density).max(1.0),
                    g_s,
                    rock.perm_n,
                    rock.perm_c,
                    rock.lockup,
                ],
            )[0]
        } else {
            0.0
        };
        let e = block("sse.melt.erupted_share", &[made, a_s]);
        let (erupted, intruded, burial) = (e[0], e[1], e[2]);
        let (hm, he, hi) = if mobile {
            let hm = rock.melt_density * made * rock.latent;
            (hm, hm, 0.0)
        } else {
            let h = block(
                "sse.melt.heat_carried",
                &[
                    rock.melt_density,
                    erupted,
                    intruded,
                    rock.latent,
                    rock.cp,
                    t_u,
                    t_lb,
                    t_s,
                ],
            );
            (h[0], h[1], h[2])
        };
        Melt {
            q_m,
            t_lb,
            u,
            f_bar,
            thick,
            made,
            erupted,
            intruded,
            burial,
            phi,
            e_phi: rock.melt_density * phi * v_zone * rock.latent,
            heat_m,
            h_cr: rad * (1.0 - hpe),
            hm,
            he,
            hi,
            tidal,
            im_k2,
            tidal_own,
        }
    };
    // The lid a step `h_s` seconds on, by the backward Stefan rule
    // ρc(T_m − T_l)(D′ − D)/h = q_base(D′) − q_m − q_intruded, its base
    // conduction choked by burial: the root in D′, by halving (the left side
    // rises with D′ and the base's conduction falls).
    let grow = |lid: f64, t_u: f64, f: &Melt, h_s: f64| {
        let t_m = t_u.max(f.t_lb + 1.0);
        let need = |d1: f64| {
            let q_base = conduct(f.t_lb, d1, f.h_cr, f.burial).1;
            let rate = lid_growth
                .run1(&[rho_m, rock.cp, t_m, f.t_lb, q_base, f.q_m, f.hi / a_s])
                .unwrap_or_else(|e| panic!("base block {e}"));
            (d1 - lid) / h_s - rate
        };
        let (mut lo, mut hi) = (LID_FLOOR, lid_max.max(LID_FLOOR));
        if need(lo) >= 0.0 {
            return lo;
        }
        if need(hi) <= 0.0 {
            return hi;
        }
        for _ in 0..60 {
            let mid = 0.5 * (lo + hi);
            if need(mid) > 0.0 {
                hi = mid;
            } else {
                lo = mid;
            }
            if hi - lo <= 1e-6 * hi {
                break;
            }
        }
        0.5 * (lo + hi)
    };
    let c_m = mm * rock.cp * eps_m;
    // Kept melt state: fertile share, water (mass fraction of the mantle),
    // heat-making share in the mantle, the crust's mass, the melt held (for
    // softening) and its latent heat. The crust's water, as a mass fraction
    // of the mantle, and the water given to the air last step, kg per Myr.
    // HF7.1: the mantle starts with formation's water (`interior.mantle_water`);
    // a world from facts alone starts with what its magma ocean's solid
    // keeps of its bulk water, its air kept (`sse.formation.mantle_water`).
    let w0 = b.mantle_water_kg.unwrap_or_else(|| {
        let w = b.water_fraction.max(0.0) * mass;
        let rs = sse_physics::row("mixtures", "mantle-rock");
        let melt_row = |k: &str| {
            rs.as_ref()
                .and_then(|r| sse_physics::row_number(r, &["melt", k]))
        };
        let sol = rs.as_ref().and_then(|r| {
            r.get("melt")?
                .get("water_solubility")?
                .get("coeffs")?
                .as_array()
                .cloned()
        });
        let coef = |i: usize| sol.as_ref().and_then(|c| c.get(i)?.as_f64()).unwrap_or(0.0);
        let kept =
            melt_row("water_partition").unwrap_or(0.0) + melt_row("trapped_share").unwrap_or(0.0);
        block(
            "sse.formation.mantle_water",
            &[
                w,
                mm,
                g_s,
                4.0 * m::PI * r * r,
                kept,
                coef(0),
                1.0,
                coef(1),
                0.0,
            ],
        )[0]
    });
    let (mut x, mut wet, mut hpe, mut m_cr, mut phi, mut e_phi) = (
        1.0_f64,
        (w0 / mm).max(0.0),
        1.0_f64,
        0.0_f64,
        0.0_f64,
        0.0_f64,
    );
    let mut wet_cr = 0.0_f64;
    let mut degassed = 0.0_f64;
    // The surface's water, kg, that plates can draw down: today's oceans to
    // start (a world from facts), plus what the mantle gives the air.
    let mut surface_w =
        b.oceans.max(0.0) * sse_physics::constant_or_base("M_ocean_earth").unwrap_or(0.0);
    let mut lid = if mobile_at(t) {
        plate(t_u, top(t_u, true, eta(t_u, wet, 0.0)))
    } else {
        let f0 = melt_at(t_u, 0.0, false, x, wet, hpe, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        let f0 = Melt {
            q_m: 0.0,
            hi: 0.0,
            burial: 0.0,
            h_cr: 0.0,
            ..f0
        };
        grow(0.0, t_u, &f0, h_next * sec)
    };
    let mut why_kept = String::new();
    let mut on_kept = false;
    let (mut melting_prev, mut erupting_prev, mut recycling) = (false, false, false);
    loop {
        // Fluxes at this state.
        let mobile = mobile_at(t);
        let t_l = t_u * adiabat_ratio;
        let dtc = t_c - t_l;
        let q_cmb = if dtc > 0.0 {
            // The boundary layer's stiffness: soft as the upper mantle without
            // bridgmanite, weak with post-perovskite, stiff without it.
            let stiff = block("sse.core.boundary_stiffness", &[p_cmb, t_l])[0];
            let eta_l = stiff * eta(t_u, wet, 0.0);
            let delta = m::cbrt(
                rock.kappa * eta_l * s.ra_critical_boundary / (rock.alpha * rho_m * g_c * dtc),
            );
            // A step can take no more than the heat the core holds above the
            // mantle's base: the flux dies as the two meet. Without this a
            // small core under soft rock (no bridgmanite) overshoots in one
            // explicit step and the march runs away.
            let held = mc * cp_core * eps_c * dtc / (a_c * h_next * sec);
            (s.k_lower_mantle * dtc / delta.min(d)).min(held)
        } else {
            0.0
        };
        let (radiogenic, tidal_given) = heat_w_m2(t);
        let load_now = load_at(t);
        let (ocean_own, shell_k2, shell_own) = shell_over(radiogenic + rock_prev, load_now);
        // Tidal heat given (a measured heat, past spans) is made where the
        // tide flexes the world: in the shell over an ocean, which the stiff
        // rock beneath hardly follows (Beuthe 2015 section 4.5), else in
        // the rock (and in the rock where it is known to be made there).
        let own_now = if given { 0.0 } else { shell_own };
        let ocean_given = if tidal_given > 0.0 {
            crate::ocean_under_ice(layer, t_s, radiogenic + tidal_given + own_now)
        } else {
            0.0
        };
        let in_shell = ocean_given * (1.0 - b.tidal_rock_share.unwrap_or(0.0).clamp(0.0, 1.0));
        let ocean = if given {
            ocean_given
        } else {
            ocean_own.max(ocean_given)
        };
        let ice_heat = own_now + in_shell * tidal_given;
        let rock_given = tidal_given * (1.0 - in_shell);
        let qc = q_cmb * a_c;
        let f = melt_at(
            t_u,
            lid,
            mobile,
            x,
            wet,
            hpe,
            phi,
            m_cr / mm,
            qc,
            radiogenic,
            rock_given,
            load_now * (1.0 - ocean_own),
        );
        rock_prev = f.tidal_own;
        if mobile {
            lid = plate(t_u, f.q_m);
        }
        let (q_cond, q_base) = if mobile {
            (f.q_m + f.h_cr, f.q_m)
        } else {
            conduct(f.t_lb, lid, f.h_cr, f.burial)
        };
        // The shell's heat leaves through the shell as it is made.
        let q_cond = q_cond + ice_heat;
        // The core: cooling plus freezing pays for what leaves its top.
        if !nucleated {
            let under = melt(p_at(0.0)) - t_c * ad[0];
            if under >= s.nucleation_undercooling_k {
                // The undercooled centre freezes at once to the size the
                // melting curve allows; its latent heat warms the core back.
                nucleated = true;
                // The warmed core and the frozen mass agree where
                // T = T0 + L m_ic(T) / C; the frozen mass falls as T rises,
                // so the balance has one root, found by halving (a plain
                // repeat can swing between "none frozen" and "all frozen").
                let t0 = t_c;
                let lat = (s.latent_j_kg + s.gravitational_j_kg) / (mc * cp_core * eps_c);
                let gap = |t: f64| {
                    let ri = inner(t);
                    t - t0 - lat * rho_c * 4.0 / 3.0 * m::PI * ri * ri * ri
                };
                let (mut lo, mut hi) = (t0, t0 + lat * mc + 1.0);
                if gap(lo) < 0.0 {
                    for _ in 0..60 {
                        let mid = 0.5 * (lo + hi);
                        if gap(mid) < 0.0 {
                            lo = mid;
                        } else {
                            hi = mid;
                        }
                    }
                    t_c = hi;
                } else {
                    t_c = lo;
                }
            }
        }
        let ric = if nucleated { inner(t_c) } else { 0.0 };
        let dr_dt = if nucleated {
            let h = 1.0;
            (inner(t_c - h) - inner(t_c + h)) / (2.0 * h)
        } else {
            0.0
        }; // m per K of cooling
        let freeze =
            (s.latent_j_kg + s.gravitational_j_kg) * rho_c * 4.0 * m::PI * ric * ric * dr_dt;
        let cool_c = qc / (mc * cp_core * eps_c + freeze); // K/s
                                                           // The dynamo's power at this state.
                                                           // What crosses the top beyond conduction along the adiabat; the same
                                                           // block with no heat crossing gives the conducted share alone.
        let q_conv = block("sse.dynamo.convected_flux", &[q_cmb, t_c, g_c])[0];
        let q_ad = -block("sse.dynamo.convected_flux", &[0.0, t_c, g_c])[0];
        let mdot_ic = rho_c * 4.0 * m::PI * ric * ric * dr_dt * cool_c;
        // Latent heat from freezing is already in what crosses the top (the
        // energy balance above), so only the light elements are added here.
        let light = |q: f64, flux: f64| block("sse.dynamo.compositional_power", &[q, flux])[0];
        let q_ic = light(0.0, mdot_ic.max(0.0) / a_c);
        let mg_rate = if t_c > s.mg_floor_k {
            s.mg_per_k * mc * cool_c.max(0.0)
        } else {
            0.0
        };
        // Magnesium oxide leaves the metal altogether, so its density
        // contrast is 1: as much lift as 1/Δρ times its mass of the block's
        // light elements.
        let q_mg = if light_contrast > 0.0 {
            light(0.0, mg_rate / a_c / light_contrast)
        } else {
            0.0
        };
        let q_dyn = q_conv + q_ic + q_mg;
        // A core frozen through has no liquid left to stir.
        let frozen = ric >= rc * 0.999;
        // MF2, the ledger's Make test on the liquid shell: the flow the
        // power drives, whether it outruns the leak (Rm), and the spin's
        // factor (1 for every planet).
        let shell = (rc - ric).max(0.0);
        let (flow, rm, onset) = if q_dyn > 0.0 && !frozen && shell > 0.0 {
            let u = block(
                "sse.dynamo.flow_speed",
                &[q_dyn, g_c, alpha_core, rho_c, cp_core, spin_s, shell],
            )[0];
            let rm = block("sse.dynamo.reynolds", &[u, shell, s.sigma_core])[0];
            (u, rm, block("sse.dynamo.onset", &[rm])[0])
        } else {
            (0.0, 0.0, 0.0)
        };
        let on = onset > 0.0;
        let field = field_ut(q_dyn, onset, shell, flow);
        let ago = age - t;
        if ric > 0.0 && ric_prev <= 0.0 && !first {
            events.push(CoreEvent {
                t_gyr: t,
                kind: "inner-core-birth".into(),
                why: format!(
                    "The core's centre cooled to the iron alloy's melting point ({:.0} K at {:.0} GPa), {:.2} Gyr ago: a solid inner core starts to grow, letting out latent heat and light elements that stir the liquid above.",
                    melt(p_at(0.0)),
                    p_at(0.0) / 1e9,
                    ago
                ),
            });
        }
        if on != on_prev || first {
            let (out, cond, light) = (tw(qc), tw(q_ad * a_c), tw((q_ic + q_mg) * a_c));
            let reason = if frozen {
                "the core has frozen through, leaving no liquid iron to stir".to_string()
            } else if !on && q_dyn > 0.0 {
                format!("the liquid iron still stirs, but at {:.2} mm/s its field leaks away faster than it is stretched (magnetic Reynolds number {rm:.0}, a dynamo needs about {:.0})", flow * 1e3, onset_lo)
            } else if on && q_cmb > q_ad {
                let extra = if q_ic + q_mg > 0.0 {
                    format!(", and light elements add the buoyancy of {light} more")
                } else {
                    String::new()
                };
                format!("{out} leaves the core, more than the {cond} conduction alone carries along its adiabat{extra}")
            } else if on {
                format!("{out} leaves the core, less than the {cond} conduction carries along its adiabat, but light elements let out as it freezes add the buoyancy of {light}")
            } else {
                format!("only {out} leaves the core, less than the {cond} conduction carries along its adiabat, so the liquid iron no longer convects")
            };
            if !(first && !on) {
                events.push(CoreEvent {
                    t_gyr: t,
                    kind: if on { "dynamo-start" } else { "dynamo-death" }.into(),
                    why: format!("{:.2} Gyr ago: {reason}.", ago),
                });
            }
            on_prev = on;
        }
        why_now = if on {
            format!(
                "A dynamo runs: {} leaves the core against {} conducted along its adiabat, stirring the liquid at {:.2} mm/s (magnetic Reynolds number {rm:.0}), field about {:.0} μT inside the core.",
                tw(qc),
                tw(q_ad * a_c),
                flow * 1e3,
                field
            )
        } else if frozen {
            "No dynamo: the core has frozen through.".into()
        } else if q_dyn > 0.0 {
            format!(
                "No dynamo: the core stirs at {:.2} mm/s, too slowly to outrun the field's leak (magnetic Reynolds number {rm:.0}, below about {:.0}).",
                flow * 1e3,
                onset_lo
            )
        } else {
            format!(
                "No dynamo: the core is not cooling fast enough ({} leaves it, conduction alone carries {}).",
                tw(qc),
                tw(q_ad * a_c)
            )
        };
        // A lid melted through at its floor passes what it cannot carry
        // straight out as lava (as the step does).
        let mut lid_cooling = if mobile {
            0.0
        } else {
            q_base - f.q_m - f.hi / a_s
        };
        let mut erupted = f.he / a_s;
        if !mobile && lid <= LID_FLOOR && lid_cooling < 0.0 {
            erupted -= lid_cooling;
            lid_cooling = 0.0;
        }
        let heat_lost = q_cond + erupted;
        let core_heat = qc / a_s;
        let core_freezing = freeze * cool_c / a_s;
        let myr = sec / 1000.0;
        // The melt's marks (melt design 6.3).
        let melting = f.made > 0.0;
        let erupting = heat_lost > 0.0 && erupted > 0.5 * heat_lost;
        let crust_km = if mobile {
            // A plate's crust is the melt of the column it rose through.
            f.f_bar * f.thick * rock.density / rock.crust_density / 1000.0
        } else {
            m_cr / (rock.crust_density * a_s) / 1000.0
        };
        if melting != melting_prev && !(first && !melting) {
            let why = if melting {
                format!(
                    "{:.2} Gyr ago: rock rising under the {} crossed its melting point; the melt zone is {:.0} km thick and on average {:.0} per cent molten, making {:.2} km³ of melt a year.",
                    ago,
                    if mobile { "plates" } else { "lid" },
                    f.thick / 1000.0,
                    f.f_bar * 100.0,
                    f.made * (sec / 1e9) / 1e9
                )
            } else {
                format!(
                    "{:.2} Gyr ago: the mantle ({:.0} K) no longer reaches its melting point anywhere under the {:.0} km {}, so no new lava forms.",
                    ago,
                    t_u,
                    lid / 1000.0,
                    if mobile { "plate" } else { "lid" }
                )
            };
            events.push(CoreEvent {
                t_gyr: t,
                kind: if melting {
                    "melting-start"
                } else {
                    "last-lavas"
                }
                .into(),
                why,
            });
        }
        if erupting != erupting_prev && !(first && !erupting) {
            events.push(CoreEvent {
                t_gyr: t,
                kind: if erupting { "erupting" } else { "conducting" }.into(),
                why: format!(
                    "{:.2} Gyr ago: lava carries {:.0} per cent of the {:.3} W/m² leaving the surface; {}.",
                    ago,
                    100.0 * erupted / heat_lost.max(1e-30),
                    heat_lost,
                    if erupting {
                        "the world loses more heat by eruption than by conduction through its lid"
                    } else {
                        "conduction through the lid now carries most of it"
                    }
                ),
            });
        }
        melting_prev = melting;
        erupting_prev = erupting;
        if t <= age + 1e-12 {
            why_kept = why_now.clone();
            on_kept = on;
        }
        steps.push(CoreStep {
            t_gyr: t,
            t_mantle_k: t_u,
            t_cmb_k: t_c,
            q_core_tw: qc / 1e12,
            q_surface_tw: heat_lost * a_s / 1e12,
            q_cmb_w_m2: q_cmb,
            q_adiabat_w_m2: q_ad,
            q_dynamo_w_m2: q_dyn.max(0.0),
            inner_core_km: ric / 1000.0,
            flow_m_s: flow,
            rm,
            onset,
            field_ut: field,
            heat_lost,
            heat_conducted: q_cond,
            heat_erupted: erupted,
            heat_made: radiogenic + f.tidal + ice_heat,
            heat_radiogenic: radiogenic,
            heat_tidal: f.tidal + ice_heat,
            im_k2: (1.0 - ocean_own) * f.im_k2 + ocean_own * shell_k2,
            tidal_own: f.tidal_own + shell_own,
            ocean,
            shell_heat: ice_heat,
            core_heat,
            core_freezing,
            core_cooling: core_heat - core_freezing,
            // The mantle's stored heat, its retained melt's latent heat
            // included: it loses the convected flux and the melt's heat and
            // gains its share of the heat made and the core's.
            mantle_cooling: f.q_m + f.hm / a_s - f.heat_m / a_s - core_heat,
            lid_cooling,
            lid_km: lid / 1000.0,
            crust_km,
            melt_made: f.made / a_s * myr,
            melt_erupted: f.erupted / a_s * myr,
            melt_retained: f.phi,
            fertile: x,
            water: wet * 1e6,
            water_crust: wet_cr * mm,
            water_degassed: degassed,
        });
        ric_prev = ric;
        first = false;
        if t >= age - 1e-12 {
            break;
        }
        // March on the fixed grid past the body's age; the read at its age
        // falls between two grid points (6.1).
        let h = h_next;
        h_next = (h_next * growth).min(step_cap);
        let h_s = h * sec;
        // The core steps on its own flux at this state.
        t_c -= cool_c * h_s;
        // The mantle steps implicitly (melt design 6.2): the new temperature
        // is the one whose own fluxes give the change, found by halving (the
        // heat it loses rises with its temperature, the heat it keeps falls).
        let (rad1, tid1) = heat_w_m2(t + h);
        let taken = m_cr / mm;
        let load1 = load_at(t + h) * (1.0 - ocean_own);
        let tid1 = tid1 * (1.0 - in_shell);
        let at = |t1: f64| {
            melt_at(
                t1, lid, mobile, x, wet, hpe, phi, taken, qc, rad1, tid1, load1,
            )
        };
        let gain = |g: &Melt| g.heat_m + qc - g.q_m * a_s - g.hm;
        let miss = |t1: f64| {
            let g = at(t1);
            c_m * (t1 - t_u) + (g.e_phi - e_phi) - gain(&g) * h_s
        };
        // Bracket the answer near the present temperature, as wide as an
        // explicit step would move it, widening until it holds the root; a
        // thousandth of a kelvin is close enough, as the flows below close
        // the sum exactly whatever the halving leaves.
        let floor = t_s + 1.0;
        let reach = ((f.heat_m + qc - f.q_m * a_s - f.hm).abs() * h_s + e_phi.abs()) / c_m;
        let mut wide = 2.0 * reach + 1.0;
        let (mut lo, mut hi) = ((t_u - wide).max(floor), t_u.max(floor) + wide);
        let t_new = if miss(floor) >= 0.0 {
            floor
        } else {
            for _ in 0..40 {
                let (m_lo, m_hi) = (miss(lo), miss(hi));
                if m_lo <= 0.0 && m_hi > 0.0 {
                    break;
                }
                wide *= 2.0;
                if m_lo > 0.0 {
                    lo = (lo - wide).max(floor);
                }
                if m_hi <= 0.0 {
                    hi += wide;
                }
            }
            for _ in 0..60 {
                let mid = 0.5 * (lo + hi);
                if miss(mid) > 0.0 {
                    hi = mid;
                } else {
                    lo = mid;
                }
                if hi - lo <= 1e-3 {
                    break;
                }
            }
            0.5 * (lo + hi)
        };
        // The step's flows at the new temperature, and the temperature they
        // give exactly, so the heat sum closes whatever the halving left.
        let g = at(t_new);
        let mut t_next = t_u + (gain(&g) * h_s - (g.e_phi - e_phi)) / c_m;
        // The mantle loses at most the heat it holds above its surface (the
        // rule the lid's own losses follow below): flows read at the floor
        // of a world whose surface is as hot as its mantle (a lava world)
        // cannot take it colder than its surface, and what it cannot pay
        // never leaves through the surface.
        let floor_short = if t_next < floor {
            let s = (floor - t_next) * c_m / h_s;
            t_next = floor;
            s
        } else {
            0.0
        };
        let (lid_next, lid_store, q_surf) = if mobile {
            (lid, 0.0, (g.q_m + g.h_cr) * a_s + g.hm - floor_short)
        } else {
            let lid_next = grow(lid, t_next, &g, h_s);
            let (q_s, q_b) = conduct(g.t_lb, lid_next, g.h_cr, g.burial);
            let a2 = rho_m * rock.cp * (t_next - g.t_lb).max(1.0);
            // What the lid's base lost that its rule could not take up. A
            // lid frozen through to the core: the mantle beneath pays it. A
            // lid melted through (more heat intruded than it can carry): the
            // melt reaches the surface, and its heat leaves as lava.
            let unpaid = q_b - g.q_m - g.hi / a_s - a2 * (lid_next - lid) / h_s;
            let through = unpaid < 0.0 && lid_next <= LID_FLOOR;
            // The mantle pays at most the heat it holds above the surface:
            // a world whose mantle is barely deeper than its lid (a small
            // moon) cannot lose more in a step than it has, and what it
            // cannot pay never leaves through the surface.
            let mut short = 0.0;
            if !through {
                let pay = unpaid * a_s * h_s / c_m;
                let can = (t_next - t_s).max(0.0);
                if pay > can {
                    short = (pay - can) * c_m / h_s;
                    t_next -= can;
                } else {
                    t_next -= pay;
                }
            }
            let pours = if through { -unpaid * a_s } else { 0.0 };
            (
                lid_next,
                -a_s * a2 * (lid_next - lid),
                q_s * a_s + g.he + pours - short - floor_short,
            )
        };
        #[cfg(test)]
        {
            let stores = c_m * (t_next - t_u) + (g.e_phi - e_phi) + lid_store - qc * h_s;
            let flows = ((rad1 + g.tidal) * a_s - q_surf) * h_s;
            let scale = ((rad1 + g.tidal) * a_s + q_surf.abs() + qc.abs()) * h_s;
            energy_ledger::note(stores, flows, scale);
        }
        #[cfg(not(test))]
        let _ = (lid_store, q_surf);
        t_u = t_next;
        lid = lid_next;
        e_phi = g.e_phi;
        phi = g.phi;
        // What leaves with the melt (3.7): the rock that passed through the
        // melt zone takes its fertile share, water and heat-making elements.
        if g.made > 0.0 && g.f_bar > 0.0 {
            let k = block(
                "sse.melt.processed",
                &[rock.melt_density, g.made, h_s, g.f_bar, mm],
            )[1];
            x *= k;
            hpe *= k;
            // Water prefers the melt almost wholly (batch partition, D). Each
            // share of the melt keeps what it dissolves at the pressure where
            // it freezes (x = a p^b): lava at the surface under the air and any
            // sea, intrusions at the lid's base. The rest goes to the air; what
            // is kept is bound in the crust (HF7.1, mantle water design
            // section 4).
            let lost = wet * (1.0 - k);
            wet -= lost;
            let c_melt = lost
                / (1.0 - k).max(1e-30)
                / (g.f_bar + rock.water_partition * (1.0 - g.f_bar)).max(1e-30);
            // The pressure on lava at the surface: the air's, and an ocean's
            // weight over it (the surface's water spread over the world).
            let p_surface = b.pressure_bar.max(0.0) * 1e5 + surface_w * g_s / a_s;
            // Intrusions freeze at the lid's base; under plates, at the floor
            // of the sea (the new crust they build is not yet kept).
            let p_freeze = p_surface + rho_m * g_s * if mobile { 0.0 } else { lid };
            let [sa, sb] = rock.water_solubility;
            let into_crust = block(
                "sse.melt.water_kept",
                &[
                    lost,
                    g.made.max(1e-30),
                    g.intruded,
                    g.erupted,
                    c_melt,
                    sa,
                    sb,
                    p_freeze.max(0.0),
                    p_surface.max(0.0),
                ],
            )[0];
            wet_cr += into_crust;
            degassed = (lost - into_crust) * mm / (h_s / sec * 1000.0).max(1e-30);
            surface_w += (lost - into_crust) * mm;
        } else {
            degassed = 0.0;
        }
        if mobile {
            // Sinking plates carry crust, water and elements back down as
            // fast as the mantle turns over on its own depth.
            let back = 1.0 - m::exp(-g.u * h_s / d);
            // The crust's water goes down with it, and so does the water an
            // ocean put into the plates (HF7.1, regassing: plate speed times
            // ridge length times the hydrated crust's water times the share
            // that survives; Cowan and Abbot 2014).
            let regassed = (block(
                "sse.melt.regassing",
                &[
                    g.u,
                    rock.ridge_per_circumference,
                    r,
                    rock.hydrated_thickness,
                    rock.crust_density,
                    rock.hydrated_water,
                    rock.regassing_efficiency,
                ],
            )[0] * h_s)
                .min(surface_w)
                .max(0.0);
            surface_w -= regassed;
            x += (1.0 - x) * back;
            wet += wet_cr * back + regassed / mm;
            hpe += (1.0 - hpe) * back;
            m_cr *= 1.0 - back;
            wet_cr *= 1.0 - back;
        } else {
            // The crust grows by all the melt made, and can be no thicker
            // than its lid: what is pushed below the lid's base goes back
            // into the mantle with its elements and water.
            m_cr += rock.melt_density * g.made * h_s;
            let cap = rock.crust_density * a_s * lid;
            if m_cr > cap {
                let back = (m_cr - cap) / m_cr;
                x += (1.0 - x) * back;
                hpe += (1.0 - hpe) * back;
                wet += wet_cr * back;
                wet_cr *= 1.0 - back;
                m_cr = cap;
                if !recycling {
                    recycling = true;
                    events.push(CoreEvent {
                        t_gyr: t + h,
                        kind: "crust-recycling".into(),
                        why: format!(
                            "{:.2} Gyr ago: the crust has grown as thick as its lid ({:.0} km); what is pushed below the lid's base sinks back into the mantle with its water and heat-making elements.",
                            age - t - h,
                            lid / 1000.0
                        ),
                    });
                }
            }
        }
        t += h;
    }
    // The read at the body's age: between the last two grid points.
    let n = steps.len();
    if n >= 2 && steps[n - 1].t_gyr > age + 1e-12 {
        let (a, b) = (&steps[n - 2], &steps[n - 1]);
        let f = ((age - a.t_gyr) / (b.t_gyr - a.t_gyr)).clamp(0.0, 1.0);
        let mut now = CoreStep::between(a, b, f);
        // The field is the flow's own at that state, as `field_facts` gives.
        now.field_ut = field_ut(
            now.q_dynamo_w_m2,
            now.onset,
            rc - now.inner_core_km * 1000.0,
            now.flow_m_s,
        );
        steps[n - 1] = now;
    }
    events.retain(|e| e.t_gyr <= age + 1e-12);
    let (on_prev, why_now) = (on_kept, why_kept);
    Some(CoreHistory {
        version: CORE_VERSION.into(),
        core_radius_km: rc / 1000.0,
        core_density_kg_m3: rho_c,
        cmb_pressure_gpa: p_cmb / 1e9,
        dynamo_now: on_prev,
        why_now,
        steps,
        events,
    })
}

/// MF2: the field facts a world publishes now, from its core history's last
/// step (the ledger's answer at the world's age): the rms field inside the
/// dynamo, the equatorial dipole at the surface and the dipole moment (the
/// magnetism flow in force, [`crate::magnetism`]), the dynamo's outer
/// radius, the stirring flow, Rm and onset. SI units. None for a world
/// without an iron core history.
pub fn field_facts(env: &SurfaceEnvelope, b: &Body) -> Option<Vec<(&'static str, f64)>> {
    if b.deep_envelope {
        return crate::giant_field::field_facts(b);
    }
    let c = env.core.as_ref()?;
    let now = c.steps.last()?;
    let s = &crate::settings().core;
    let rc = c.core_radius_km * 1000.0;
    let shell = rc - now.inner_core_km * 1000.0;
    let mut out = Dynamo {
        density: core_size(s, b)?.rho_c,
        heat_flux: now.q_dynamo_w_m2,
        onset: now.onset,
        spin_period: dynamo_spin_s(s, b, env.locked),
        shell,
        flow_speed: now.flow_m_s,
        dynamo_radius: rc,
        radius: b.radius_earth * R_EARTH,
    }
    .field(&magnetism::law(), &b.address.to_string())
    .facts();
    out.extend([
        ("interior.dynamo_radius", rc),
        ("interior.dynamo_shell_thickness", shell),
        ("interior.dynamo_flow_speed", now.flow_m_s),
        ("interior.magnetic_reynolds", now.rm),
        ("interior.dynamo_onset", now.onset),
    ]);
    Some(out)
}

/// The march's own energy sum, step by step (test builds only): the change
/// in the mantle's, lid's and core's stored heat against heat made less heat
/// lost, and a scale to judge the gap by.
#[cfg(test)]
pub(crate) mod energy_ledger {
    use std::cell::RefCell;
    thread_local! {
        static L: RefCell<Option<Vec<[f64; 3]>>> = const { RefCell::new(None) };
    }
    pub(crate) fn note(stores: f64, flows: f64, scale: f64) {
        L.with(|l| {
            if let Some(v) = l.borrow_mut().as_mut() {
                v.push([stores, flows, scale]);
            }
        });
    }
    /// Run `f` with the sum kept, and give back every step's entry.
    pub(crate) fn kept(f: impl FnOnce()) -> Vec<[f64; 3]> {
        L.with(|l| *l.borrow_mut() = Some(vec![]));
        f();
        L.with(|l| l.borrow_mut().take().unwrap_or_default())
    }
}
