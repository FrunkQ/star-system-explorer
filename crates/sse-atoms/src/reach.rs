//! How a changed constant reaches each block (matter pack design section
//! 7A.3, MP1c). A block is declared here when it **follows**: it is a
//! formula, and every constant it uses is read from the one handle
//! (`sse_core::constants`), so it gives the right answer for any value.
//! A block not declared here **cannot follow**: it was computed or fitted
//! with the real constants and keeps the real-universe result. That is the
//! honest default, so a block moves up only with a test.
//!
//! **Estimated** (a fitted or tabulated result rescaled by a cited law,
//! stamped ESTIMATED): the main-sequence luminosity and radius, rescaled by
//! stellar homology (Adams 2008). The lifetime and the age brightening are
//! formulas on the luminosity, so they follow it.

/// One block's declared reach.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Reach {
    /// A formula: it reads these constants from the handle.
    Follows(&'static [&'static str]),
    /// A table rescaled by a cited law.
    Estimated {
        reads: &'static [&'static str],
        law: &'static str,
    },
}

/// The declared blocks, by atom id.
pub const DECLARED: &[(&str, Reach)] = &[
    ("sse.orbit.total_mass", Reach::Follows(&[])),
    ("sse.gravity.zero_velocity_radius", Reach::Follows(&["G"])),
    ("sse.orbit.period", Reach::Follows(&["G"])),
    (
        "sse.orbit.semi_major_axis_from_period",
        Reach::Follows(&["G"]),
    ),
    ("sse.orbit.apsides", Reach::Follows(&[])),
    ("sse.shade.disc_overlap", Reach::Follows(&[])),
    ("sse.shade.ring_slant", Reach::Follows(&[])),
    ("sse.orbit.kepler_position", Reach::Follows(&[])),
    ("sse.orbit.hill_radius", Reach::Follows(&[])),
    ("sse.orbit.roche_limit", Reach::Follows(&[])),
    ("sse.planet.bulk_density", Reach::Follows(&[])),
    ("sse.planet.surface_gravity", Reach::Follows(&["G"])),
    ("sse.planet.escape_velocity", Reach::Follows(&["G"])),
    ("sse.tides.eccentricity_heating", Reach::Follows(&["G"])),
    ("sse.tides.locking_time", Reach::Follows(&["G"])),
    ("sse.tides.ocean_range", Reach::Follows(&[])),
    ("sse.tides.period", Reach::Follows(&[])),
    ("sse.ocean.wind_waves", Reach::Follows(&[])),
    // RB2: the climate's laws as formulas reading no constant of the sheet.
    ("sse.climate.easterly_share", Reach::Follows(&[])),
    ("sse.climate.sea_ice_share", Reach::Follows(&[])),
    ("sse.climate.surface_torque_weight", Reach::Follows(&[])),
    ("sse.ocean.beta", Reach::Follows(&[])),
    ("sse.ocean.boundary_width", Reach::Follows(&[])),
    ("sse.ocean.branch_reach", Reach::Follows(&[])),
    ("sse.ocean.branch_temperature", Reach::Follows(&[])),
    ("sse.ocean.charnock_roughness", Reach::Follows(&[])),
    ("sse.ocean.eddy_conductance", Reach::Follows(&[])),
    ("sse.ocean.eddy_exchange_flow", Reach::Follows(&[])),
    ("sse.ocean.ekman_transport", Reach::Follows(&[])),
    ("sse.ocean.gyre_transport_west", Reach::Follows(&[])),
    // RB5: laws that had slipped into Rust, held in force where the engine runs them.
    ("sse.orbit.pair_eccentricity", Reach::Follows(&[])),
    ("sse.orbit.separation_after_drain", Reach::Follows(&[])),
    ("sse.orbit.separation_after_transfer", Reach::Follows(&[])),
    ("sse.orbit.separation_after_wind", Reach::Follows(&[])),
    ("sse.surface.crater_lee", Reach::Follows(&[])),
    ("sse.surface.crater_rays", Reach::Follows(&[])),
    ("sse.surface.crater_sand_trap", Reach::Follows(&[])),
    ("sse.surface.dam_break", Reach::Follows(&[])),
    ("sse.surface.dam_lake", Reach::Follows(&[])),
    ("sse.surface.dam_overflow", Reach::Follows(&[])),
    ("sse.surface.flood_speed", Reach::Follows(&[])),
    ("sse.surface.lava_lake_radius", Reach::Follows(&[])),
    ("sse.surface.plume_deposit", Reach::Follows(&[])),
    ("sse.surface.plume_flight", Reach::Follows(&[])),
    ("sse.surface.plume_stifling", Reach::Follows(&[])),
    ("sse.surface.ray_cover", Reach::Follows(&[])),
    ("sse.surface.river_valley", Reach::Follows(&[])),
    ("sse.surface.rock_overhang", Reach::Follows(&[])),
    ("sse.surface.trapped_sand_share", Reach::Follows(&[])),
    ("sse.surface.vent_degassing_chance", Reach::Follows(&[])),
    ("sse.surface.vent_life", Reach::Follows(&[])),
    ("sse.surface.vent_power", Reach::Follows(&[])),
    ("sse.weather.vortex_contact", Reach::Follows(&[])),
    ("sse.weather.vortex_core_vorticity", Reach::Follows(&[])),
    ("sse.weather.vortex_largest_size", Reach::Follows(&[])),
    ("sse.weather.vortex_merger", Reach::Follows(&[])),
    // RB5: laws that had slipped into Rust, held in force where the engine runs them.
    ("sse.star.mass_ratio_draw", Reach::Follows(&[])),
    ("sse.star.mass_ratio_share", Reach::Follows(&[])),
    // RB6w: the weather engine's once-per-world laws, held in force where the weather runs.
    ("sse.weather.adiabat_temperature", Reach::Follows(&[])),
    ("sse.weather.adiabat_top", Reach::Follows(&[])),
    ("sse.weather.buoyant_plume_height", Reach::Follows(&[])),
    ("sse.weather.colourant_fill", Reach::Follows(&[])),
    ("sse.weather.colourant_supply", Reach::Follows(&[])),
    ("sse.weather.condensation_latent_heat", Reach::Follows(&[])),
    ("sse.weather.cyclone_rate", Reach::Follows(&[])),
    ("sse.weather.deck_top", Reach::Follows(&[])),
    ("sse.weather.deformation_radius", Reach::Follows(&[])),
    ("sse.weather.doubling_time", Reach::Follows(&[])),
    ("sse.weather.eady_wave", Reach::Follows(&[])),
    ("sse.weather.eddies_alive", Reach::Follows(&[])),
    ("sse.weather.eddy_life", Reach::Follows(&[])),
    ("sse.weather.eddy_renewal", Reach::Follows(&[])),
    ("sse.weather.eddy_spectrum_step", Reach::Follows(&[])),
    ("sse.weather.eddy_strain", Reach::Follows(&[])),
    ("sse.weather.eruption_column_height", Reach::Follows(&[])),
    ("sse.weather.impact_veil", Reach::Follows(&[])),
    ("sse.weather.impact_winter", Reach::Follows(&[])),
    ("sse.weather.isothermal_stability", Reach::Follows(&[])),
    ("sse.weather.lifted_temperature", Reach::Follows(&[])),
    ("sse.weather.plume_air_factor", Reach::Follows(&[])),
    ("sse.weather.polygon_waves", Reach::Follows(&[])),
    ("sse.weather.pressure_level_height", Reach::Follows(&[])),
    ("sse.weather.share_left", Reach::Follows(&[])),
    ("sse.weather.smog_dome", Reach::Follows(&[])),
    ("sse.weather.source_cloud_depth", Reach::Follows(&[])),
    ("sse.weather.storm_flash_rate", Reach::Follows(&[])),
    ("sse.weather.thunder_heard", Reach::Follows(&[])),
    ("sse.weather.tropical_storm_rate", Reach::Follows(&[])),
    ("sse.weather.tropopause_temperature", Reach::Follows(&[])),
    ("sse.weather.vapour_pressure_aloft", Reach::Follows(&[])),
    ("sse.weather.veil_load", Reach::Follows(&[])),
    ("sse.weather.veil_response", Reach::Follows(&[])),
    ("sse.weather.visibility", Reach::Follows(&[])),
    ("sse.weather.visibility_in_cloud", Reach::Follows(&[])),
    // RB6: formation's laws moved out of Rust (discs, growth, stars' lives).
    ("sse.disc.boil_off", Reach::Follows(&[])),
    ("sse.disc.clearing_time", Reach::Follows(&[])),
    ("sse.disc.irradiation_temperature", Reach::Follows(&[])),
    ("sse.disc.local_gas", Reach::Follows(&["G", "k_B"])),
    ("sse.disc.midplane_temperature", Reach::Follows(&["G", "sigma_SB"])),
    ("sse.disc.radius_of_share", Reach::Follows(&[])),
    ("sse.disc.share_inside", Reach::Follows(&[])),
    ("sse.disc.solids_mix", Reach::Follows(&[])),
    ("sse.disc.spreading", Reach::Follows(&[])),
    ("sse.disc.surface_density", Reach::Follows(&[])),
    ("sse.disc.viscous_time", Reach::Follows(&[])),
    ("sse.disc.young_disc", Reach::Follows(&[])),
    ("sse.growth.contraction_time", Reach::Follows(&[])),
    ("sse.growth.core_envelope", Reach::Follows(&[])),
    ("sse.growth.gas_gap", Reach::Follows(&[])),
    ("sse.growth.gas_supply", Reach::Follows(&[])),
    ("sse.growth.ice_line_trap", Reach::Follows(&[])),
    ("sse.growth.migration", Reach::Follows(&[])),
    ("sse.growth.pebble_capture", Reach::Follows(&[])),
    ("sse.growth.pebble_flux", Reach::Follows(&[])),
    ("sse.growth.pebble_isolation_mass", Reach::Follows(&[])),
    ("sse.growth.planet_belt", Reach::Follows(&[])),
    ("sse.growth.planet_seed", Reach::Follows(&[])),
    ("sse.orbit.resonant_distance", Reach::Follows(&[])),
    ("sse.remnant.neutron_star_glow", Reach::Follows(&[])),
    ("sse.remnant.white_dwarf_radius", Reach::Follows(&[])),
    ("sse.stability.triple_limit", Reach::Follows(&[])),
    ("sse.star.birth_mass", Reach::Follows(&[])),
    ("sse.star.contraction_time", Reach::Follows(&[])),
    ("sse.star.core_luminosity", Reach::Follows(&[])),
    ("sse.star.envelope_stripping", Reach::Follows(&[])),
    ("sse.star.even_climb", Reach::Follows(&[])),
    ("sse.star.giant_tip", Reach::Follows(&[])),
    ("sse.star.helium_star_luminosity", Reach::Follows(&[])),
    ("sse.star.helium_star_radius", Reach::Follows(&[])),
    ("sse.star.life_dates", Reach::Follows(&[])),
    ("sse.star.metal_share", Reach::Follows(&[])),
    // RB6: formation's laws moved out of Rust (collisions, leftovers, early life, classic Accrete).
    ("sse.accrete.cloud_of_star", Reach::Follows(&[])),
    ("sse.accrete.critical_mass", Reach::Follows(&[])),
    ("sse.accrete.dust_density", Reach::Follows(&[])),
    ("sse.accrete.lane_mass", Reach::Follows(&[])),
    ("sse.accrete.dust_reach", Reach::Follows(&[])),
    ("sse.accrete.run_length", Reach::Follows(&[])),
    ("sse.accrete.seed_eccentricity", Reach::Follows(&[])),
    ("sse.accrete.swept_mass", Reach::Follows(&[])),
    ("sse.early.carbon_dioxide", Reach::Follows(&[])),
    ("sse.early.core_share", Reach::Follows(&[])),
    ("sse.early.envelope_thickness", Reach::Follows(&[])),
    ("sse.early.magma_ocean", Reach::Follows(&[])),
    ("sse.early.runaway_limit", Reach::Follows(&[])),
    ("sse.leftovers.body_density", Reach::Follows(&[])),
    ("sse.leftovers.comet_cloud", Reach::Follows(&[])),
    ("sse.leftovers.count_above", Reach::Follows(&[])),
    ("sse.leftovers.diameter", Reach::Follows(&[])),
    ("sse.leftovers.irregular_moons", Reach::Follows(&[])),
    ("sse.leftovers.rank_weight", Reach::Follows(&[])),
    ("sse.leftovers.satellite_disc", Reach::Follows(&[])),
    ("sse.upheaval.belt_hits", Reach::Follows(&[])),
    ("sse.upheaval.birth_spin", Reach::Follows(&[])),
    ("sse.upheaval.breakup_turn", Reach::Follows(&["G"])),
    ("sse.upheaval.chain_break", Reach::Follows(&[])),
    ("sse.upheaval.crossing_time", Reach::Follows(&[])),
    ("sse.upheaval.ejection", Reach::Follows(&[])),
    ("sse.upheaval.encounter_odds", Reach::Follows(&[])),
    ("sse.upheaval.feeding_zone", Reach::Follows(&[])),
    ("sse.upheaval.giants_cross", Reach::Follows(&[])),
    ("sse.upheaval.giants_move", Reach::Follows(&[])),
    ("sse.upheaval.hit_and_run", Reach::Follows(&[])),
    ("sse.upheaval.impact_air_loss", Reach::Follows(&[])),
    ("sse.upheaval.impact_moon", Reach::Follows(&[])),
    ("sse.upheaval.kicked_eccentricity", Reach::Follows(&[])),
    ("sse.upheaval.largest_remnant", Reach::Follows(&["G"])),
    ("sse.upheaval.orbit_angles", Reach::Follows(&[])),
    ("sse.upheaval.pair_crossing", Reach::Follows(&[])),
    ("sse.upheaval.safronov_number", Reach::Follows(&[])),
    ("sse.upheaval.scattered_orbit", Reach::Follows(&[])),
    ("sse.upheaval.star_reach", Reach::Follows(&[])),
    ("sse.upheaval.stirred_belt", Reach::Follows(&[])),
    ("sse.upheaval.tidal_circle", Reach::Follows(&[])),
    // RB6: formation's laws moved out of Rust (collisions, leftovers, early life, classic Accrete).
    ("sse.leftovers.great_rings", Reach::Follows(&[])),
    // RB6: formation's laws moved out of Rust (collisions, leftovers, early life, classic Accrete).
    ("sse.accrete.cloud_size", Reach::Follows(&[])),
    // RB2b: the climate's cold laws, held in force where the climate runs.
    ("sse.air.knudsen", Reach::Follows(&[])),
    ("sse.air.lennard_jones_viscosity", Reach::Follows(&[])),
    ("sse.climate.baroclinic_strength", Reach::Follows(&[])),
    ("sse.climate.collapse_share", Reach::Follows(&[])),
    ("sse.climate.day_night_contrast", Reach::Follows(&[])),
    ("sse.climate.ebm_coefficients", Reach::Follows(&[])),
    ("sse.climate.giant_jet_count", Reach::Follows(&[])),
    ("sse.climate.night_side_temperature", Reach::Follows(&[])),
    ("sse.climate.polar_rhines_length", Reach::Follows(&[])),
    ("sse.climate.regime_lengths", Reach::Follows(&[])),
    ("sse.climate.rhines_jet_width", Reach::Follows(&[])),
    ("sse.climate.seasonal_heat_capacity", Reach::Follows(&[])),
    ("sse.climate.seasonal_skin_capacity", Reach::Follows(&[])),
    ("sse.climate.super_rotation_strength", Reach::Follows(&[])),
    ("sse.climate.surface_sun_share", Reach::Follows(&[])),
    ("sse.climate.thermal_wind", Reach::Follows(&[])),
    ("sse.surface.daytime_balance_terms", Reach::Follows(&[])),
    ("sse.surface.daytime_mixed_layer", Reach::Follows(&[])),
    ("sse.surface.frost_lofting", Reach::Follows(&[])),
    ("sse.surface.gusty_mean_wind", Reach::Follows(&[])),
    ("sse.surface.regolith_thermal_inertia", Reach::Follows(&[])),
    ("sse.surface.saltation_impact_threshold", Reach::Follows(&[])),
    ("sse.surface.saltation_threshold", Reach::Follows(&[])),
    ("sse.surface.saltation_transport_share", Reach::Follows(&[])),
    ("sse.surface.thermal_gust_spread", Reach::Follows(&[])),
    ("sse.surface.thin_air_threshold_ratio", Reach::Follows(&[])),
    ("sse.surface.wall_wind", Reach::Follows(&[])),
    ("sse.surface.weibull_exceedance", Reach::Follows(&[])),
    ("sse.climate.rhines_jet_width", Reach::Follows(&[])),
    ("sse.ocean.neutral_drag", Reach::Follows(&[])),
    ("sse.ocean.overturning_transport_west", Reach::Follows(&[])),
    ("sse.ocean.sea_air_exchange_flow", Reach::Follows(&[])),
    ("sse.ocean.sea_air_exchange_rate", Reach::Follows(&[])),
    ("sse.ocean.shelf_swing_gain", Reach::Follows(&[])),
    ("sse.ocean.sverdrup_transport", Reach::Follows(&[])),
    ("sse.ocean.wind_stress", Reach::Follows(&[])),
    ("sse.surface.rain_along", Reach::Follows(&[])),
    ("sse.surface.rain_march_step", Reach::Follows(&[])),
    ("sse.surface.sea_moisture_pickup", Reach::Follows(&[])),
    ("sse.climate.insolation", Reach::Follows(&[])),
    (
        "sse.climate.equilibrium_temperature",
        Reach::Follows(&["sigma_SB"]),
    ),
    ("sse.climate.grey_surface_temperature", Reach::Follows(&[])),
    ("sse.atmosphere.scale_height", Reach::Follows(&["k_B"])),
    ("sse.atmosphere.surface_pressure", Reach::Follows(&[])),
    (
        "sse.atmosphere.jeans_parameter",
        Reach::Follows(&["G", "k_B"]),
    ),
    (
        "sse.star.effective_temperature",
        Reach::Follows(&["sigma_SB"]),
    ),
    (
        "sse.star.ms_luminosity",
        Reach::Estimated {
            reads: &["G", "sigma_SB", "k_B"],
            law: "stellar homology, L ∝ σ G⁴ M³ / k_B⁴ (Adams 2008, doi:10.1088/1475-7516/2008/08/010)",
        },
    ),
    (
        "sse.star.ms_radius",
        Reach::Estimated {
            reads: &["G"],
            law: "stellar homology, R ∝ G M at a fixed ignition energy (Adams 2008, doi:10.1088/1475-7516/2008/08/010)",
        },
    ),
    // MP17a: the Look up block gives whatever the stacked sheet holds, so a
    // changed constant or material value reaches it directly.
    ("sse.reference.lookup", Reach::Follows(&[])),
    // ND3: the maths blocks and the Equation hold no constant; every
    // constant reaches them on a wire from a Look up block, so they follow.
    ("sse.math.equation", Reach::Follows(&[])),
    ("math.power", Reach::Follows(&[])),
    ("math.sqrt", Reach::Follows(&[])),
    ("math.cbrt", Reach::Follows(&[])),
    ("math.exp", Reach::Follows(&[])),
    ("math.expm1", Reach::Follows(&[])),
    ("math.ln", Reach::Follows(&[])),
    ("math.log10", Reach::Follows(&[])),
    ("math.sin", Reach::Follows(&[])),
    ("math.cos", Reach::Follows(&[])),
    ("math.tan", Reach::Follows(&[])),
    ("math.atan2", Reach::Follows(&[])),
    ("math.tanh", Reach::Follows(&[])),
    ("math.erfc", Reach::Follows(&[])),
    ("math.gamma", Reach::Follows(&[])),
    ("math.asin", Reach::Follows(&[])),
    // A dynamo's field times two shares (CT4b): arithmetic.
    ("sse.dynamo.kept_field", Reach::Follows(&[])),
    // Tanks and dishes (CM13 part 2): closed forms, the link reading k_B.
    ("sse.ship.tank_wall_mass", Reach::Follows(&[])),
    ("sse.ship.split_surface", Reach::Follows(&[])),
    ("sse.ship.dish_gain", Reach::Follows(&[])),
    ("sse.ship.link_rate", Reach::Follows(&["k_B"])),
    // Staging (CM5 part 2): a closed form.
    ("sse.ship.stage_dv", Reach::Follows(&[])),
    ("sse.ship.blended_exhaust", Reach::Follows(&[])),
    // A world's sea and air under a dying star (GD2): closed forms, the
    // escape reading G.
    ("sse.atmosphere.energy_limited_loss", Reach::Follows(&["G"])),
    ("sse.atmosphere.light_driven_loss", Reach::Follows(&[])),
    ("sse.atmosphere.wind_stripped", Reach::Follows(&[])),
    // Flight (TV7): closed forms.
    ("sse.flight.braking_distance", Reach::Follows(&[])),
    ("sse.flight.braking_in_air", Reach::Follows(&[])),
    ("sse.flight.burn_time", Reach::Follows(&[])),
    ("sse.flight.slowed_by_air", Reach::Follows(&[])),
    // The climb to orbit (track LP): closed forms, run step by step.
    ("sse.launch.thrust_in_air", Reach::Follows(&["atm"])),
    ("sse.launch.sound_speed", Reach::Follows(&["R_gas"])),
    ("sse.launch.air_push", Reach::Follows(&[])),
    ("sse.launch.nose_shape", Reach::Follows(&[])),
    ("sse.launch.rocket_drag", Reach::Follows(&[])),
    ("sse.launch.climb_rates", Reach::Follows(&[])),
    ("sse.launch.steer_to_orbit", Reach::Follows(&[])),
    ("sse.launch.orbit_reached", Reach::Follows(&[])),
    ("sse.launch.jet_width", Reach::Follows(&[])),
];

/// The cosmos chain's stages (DM1, galaxy histories design section 3.3).
/// They are not atoms: each is a step of `sse-cosmos` that reads the
/// sheet's Cosmos group through the handle (`sse_core::constants::cosmos`)
/// whenever the cosmology settings are read. The reach report lists them
/// beside the atoms, each in exactly one group.
pub const STAGES: &[(&str, Option<Reach>)] = &[
    (
        "sse.cosmos.expansion",
        Some(Reach::Follows(&["H0", "Omega_m", "T_cmb", "N_eff"])),
    ),
    ("sse.cosmos.growth", Some(Reach::Follows(&["Omega_m"]))),
    (
        "sse.cosmos.power_spectrum",
        Some(Reach::Follows(&[
            "H0", "Omega_m", "Omega_b", "n_s", "sigma8", "T_cmb",
        ])),
    ),
    ("sse.cosmos.web", Some(Reach::Follows(&["Omega_m", "sigma8"]))),
    ("sse.cosmos.epochs", Some(Reach::Follows(&["H0", "Omega_m", "Omega_b"]))),
    ("sse.cosmos.halo_counts", Some(Reach::Follows(&["Omega_m", "sigma8"]))),
    ("sse.cosmos.halo_growth", Some(Reach::Follows(&["Omega_m"]))),
    ("sse.cosmos.baryon_share", Some(Reach::Follows(&["Omega_b", "Omega_m"]))),
    (
        "sse.cosmos.major_mergers",
        Some(Reach::Estimated {
            reads: &["Omega_m", "sigma8"],
            law: "merger rate fitted in our universe, used unchanged on the changed halo counts (Fakhouri, Ma and Boylan-Kolchin 2010, MNRAS 406, 2267, arXiv:1001.2304)",
        }),
    ),
    (
        "sse.cosmos.subhaloes",
        Some(Reach::Estimated {
            reads: &["Omega_m", "sigma8"],
            law: "sub-halo counts and sinking times fitted in our universe, used unchanged (Giocoli et al. 2008; Boylan-Kolchin, Ma and Quataert 2008, MNRAS 383, 93, doi:10.1111/j.1365-2966.2007.12530.x)",
        }),
    ),
    // Tuned to the observed galaxy population: winds, depletion times, the
    // hot-halo cut, yields. They keep our universe's numbers.
    ("sse.cosmos.galaxy_regulator", None),
    ("sse.cosmos.ring_yields", None),
];

/// A block's reach: `None` is "cannot follow".
pub fn of(atom: &str) -> Option<Reach> {
    DECLARED.iter().find(|(a, _)| *a == atom).map(|(_, r)| *r)
}

/// What every block not declared says.
pub const CANNOT_FOLLOW: &str =
    "computed or fitted with the real constants: keeps the real-universe result, not following your change";
