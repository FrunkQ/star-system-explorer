//! The blocks formation runs over and over (package RB6), looked up once for
//! the physics in force and kept with it: an edited block brings a new
//! physics, which starts with nothing kept. Each is asked with plain numbers in
//! the engine's own units (solar masses, astronomical units, millions of
//! years), which its ports name.

use std::sync::Arc;

/// One held block and how many numbers it gives.
pub(crate) struct Held<const N: usize>(sse_physics::Law);

impl<const N: usize> Held<N> {
    /// Its answers, in port order.
    pub(crate) fn get(&self, inputs: &[f64]) -> [f64; N] {
        let mut out = [0.0; N];
        self.0
            .run_into(inputs, &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out
    }
}

/// A held block with some of its inputs fixed for a loop.
pub(crate) struct Fixed(sse_physics::FixedLaw);

impl Fixed {
    pub(crate) fn one(&self, free: &[f64]) -> f64 {
        let mut out = [0.0];
        self.0
            .run_into(free, &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out[0]
    }
}

impl Held<1> {
    /// It with the inputs given fixed: worth it from about ten runs up.
    pub(crate) fn fixed(&self, inputs: &[Option<f64>]) -> Fixed {
        Fixed(self.0.fixed(inputs).unwrap_or_else(|e| panic!("{e}")))
    }
    pub(crate) fn one(&self, inputs: &[f64]) -> f64 {
        self.get(inputs)[0]
    }
}

/// The block in force, held; it must give the numbers its caller reads.
fn held<const N: usize>(id: &str) -> Held<N> {
    let law = sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(law.outputs(), N, "{id}");
    Held(law)
}

macro_rules! laws {
    ($(#[$doc:meta])* $name:ident, $key:literal, { $($field:ident: $n:literal = held($id:literal),)* }) => {
        $(#[$doc])*
        pub(crate) struct $name { $(pub(crate) $field: Held<$n>,)* }
        impl $name {
            /// The laws in force, looked up once per physics.
            pub(crate) fn held() -> Arc<Self> {
                sse_physics::memo($key, || $name { $($field: held($id),)* })
            }
        }
    };
}

laws!(
    /// Stage 3, the disc.
    DiscLaws, "sse-formation.laws.disc", {
    solids_mix: 6 = held("sse.disc.solids_mix"),
    starlight: 1 = held("sse.disc.irradiation_temperature"),
    midplane: 1 = held("sse.disc.midplane_temperature"),
    local_gas: 3 = held("sse.disc.local_gas"),
    viscous_time: 1 = held("sse.disc.viscous_time"),
    clearing_time: 1 = held("sse.disc.clearing_time"),
    spreading: 3 = held("sse.disc.spreading"),
    surface_density: 1 = held("sse.disc.surface_density"),
    share_inside: 2 = held("sse.disc.share_inside"),
    radius_of_share: 1 = held("sse.disc.radius_of_share"),
    young_disc: 4 = held("sse.disc.young_disc"),
    boil_off: 1 = held("sse.disc.boil_off"),
});

laws!(
    /// Stages 4 and 5, growth.
    GrowthLaws, "sse-formation.laws.growth", {
    isolation_mass: 1 = held("sse.growth.pebble_isolation_mass"),
    pebble_capture: 2 = held("sse.growth.pebble_capture"),
    pebble_flux: 1 = held("sse.growth.pebble_flux"),
    air_floor: 1 = held("sse.growth.air_floor_temperature"),
    pebble_survival: 1 = held("sse.growth.pebble_survival"),
    core_envelope: 2 = held("sse.growth.core_envelope"),
    contraction_time: 1 = held("sse.growth.contraction_time"),
    gap: 3 = held("sse.growth.gas_gap"),
    gas_supply: 1 = held("sse.growth.gas_supply"),
    migration: 1 = held("sse.growth.migration"),
    ice_line_trap: 1 = held("sse.growth.ice_line_trap"),
    planet_belt: 2 = held("sse.growth.planet_belt"),
    planet_seed: 6 = held("sse.growth.planet_seed"),
    resonant_distance: 1 = held("sse.orbit.resonant_distance"),
});

laws!(
    /// Stars' births, lives and ends.
    StarLaws, "sse-formation.laws.star", {
    birth_mass: 1 = held("sse.star.birth_mass"),
    triple_limit: 1 = held("sse.stability.triple_limit"),
    metal_share: 1 = held("sse.star.metal_share"),
    settling_time: 1 = held("sse.star.thermal_timescale"),
    contraction_time: 1 = held("sse.star.contraction_time"),
    life_dates: 4 = held("sse.star.life_dates"),
    core_luminosity: 1 = held("sse.star.core_luminosity"),
    giant_tip: 1 = held("sse.star.giant_tip"),
    envelope_stripping: 2 = held("sse.star.envelope_stripping"),
    even_climb: 1 = held("sse.star.even_climb"),
    helium_star_luminosity: 1 = held("sse.star.helium_star_luminosity"),
    helium_star_radius: 1 = held("sse.star.helium_star_radius"),
    white_dwarf_radius: 1 = held("sse.remnant.white_dwarf_radius"),
    neutron_star_glow: 2 = held("sse.remnant.neutron_star_glow"),
    gravitational_radius: 1 = held("sse.gravity.gravitational_radius"),
});

laws!(
    /// Stage 6, the violent phase.
    UpheavalLaws, "sse-formation.laws.upheaval", {
    escape_speed: 1 = held("sse.planet.escape_velocity"),
    hill_spacing: 4 = held("sse.stability.hill_spacing"),
    safronov_number: 1 = held("sse.upheaval.safronov_number"),
    encounter_odds: 2 = held("sse.upheaval.encounter_odds"),
    crossing_time: 1 = held("sse.upheaval.crossing_time"),
    pair_crossing: 2 = held("sse.upheaval.pair_crossing"),
    hit_and_run: 2 = held("sse.upheaval.hit_and_run"),
    largest_remnant: 1 = held("sse.upheaval.largest_remnant"),
    impact_air_loss: 1 = held("sse.upheaval.impact_air_loss"),
    impact_moon: 1 = held("sse.upheaval.impact_moon"),
    kicked_eccentricity: 1 = held("sse.upheaval.kicked_eccentricity"),
    scattered_orbit: 3 = held("sse.upheaval.scattered_orbit"),
    ejection: 2 = held("sse.upheaval.ejection"),
    belt_hits: 1 = held("sse.upheaval.belt_hits"),
    stirred_belt: 6 = held("sse.upheaval.stirred_belt"),
    chain_break: 2 = held("sse.upheaval.chain_break"),
    giants_cross: 2 = held("sse.upheaval.giants_cross"),
    giants_move: 3 = held("sse.upheaval.giants_move"),
    star_reach: 1 = held("sse.upheaval.star_reach"),
    tidal_circle: 2 = held("sse.upheaval.tidal_circle"),
    feeding_zone: 2 = held("sse.upheaval.feeding_zone"),
    orbit_angles: 3 = held("sse.upheaval.orbit_angles"),
    birth_spin: 2 = held("sse.upheaval.birth_spin"),
    breakup_turn: 1 = held("sse.upheaval.breakup_turn"),
});

laws!(
    /// Stage 7, the leftovers.
    LeftoverLaws, "sse-formation.laws.leftovers", {
    hill_radius: 1 = held("sse.orbit.hill_radius"),
    body_density: 1 = held("sse.leftovers.body_density"),
    diameter: 1 = held("sse.leftovers.diameter"),
    rank_weight: 1 = held("sse.leftovers.rank_weight"),
    count_above: 1 = held("sse.leftovers.count_above"),
    comet_cloud: 2 = held("sse.leftovers.comet_cloud"),
    irregular_moons: 2 = held("sse.leftovers.irregular_moons"),
    satellite_disc: 1 = held("sse.leftovers.satellite_disc"),
    great_rings: 2 = held("sse.leftovers.great_rings"),
});

laws!(
    /// Stage 8, each world's early life.
    EarlyLaws, "sse-formation.laws.early", {
    envelope_thickness: 1 = held("sse.early.envelope_thickness"),
    core_share: 1 = held("sse.early.core_share"),
    runaway_limit: 1 = held("sse.early.runaway_limit"),
    magma_ocean: 2 = held("sse.early.magma_ocean"),
    carbon_dioxide: 1 = held("sse.early.carbon_dioxide"),
});

laws!(
    /// The classic recipe.
    AccreteLaws, "sse-formation.laws.accrete", {
    reach: 1 = held("sse.accrete.dust_reach"),
    critical_mass: 1 = held("sse.accrete.critical_mass"),
    dust_density: 2 = held("sse.accrete.dust_density"),
    swept_mass: 1 = held("sse.accrete.swept_mass"),
    lane_mass: 2 = held("sse.accrete.lane_mass"),
    seed_eccentricity: 1 = held("sse.accrete.seed_eccentricity"),
    cloud_of_star: 2 = held("sse.accrete.cloud_of_star"),
    cloud_size: 3 = held("sse.accrete.cloud_size"),
    run_length: 1 = held("sse.accrete.run_length"),
});

laws!(
    /// Secular change: orbits slowly turning each other.
    SecularLaws, "sse-formation.laws.secular", {
    stretch: 1 = held("sse.secular.stretch_amplitude"),
    stretch_of: 1 = held("sse.secular.stretch_of_amplitude"),
    tilt: 1 = held("sse.secular.tilt_amplitude"),
    tilt_of: 2 = held("sse.secular.tilt_of_amplitude"),
    weight: 1 = held("sse.secular.mode_weight"),
    pull: 3 = held("sse.secular.pull_on_neighbour"),
    line_up: 1 = held("sse.secular.line_up_time"),
});

/// A row of the data sheet in force, in SI.
pub(crate) fn row(id: &str) -> f64 {
    sse_physics::constant_or_base(id).unwrap_or_else(|| panic!("sheet row {id}"))
}
