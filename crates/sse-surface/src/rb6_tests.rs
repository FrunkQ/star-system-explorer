//! RB6: the surface engine's own laws (craters, chance, volcanoes, landforms,
//! caves, plates, wear, tubes, stains, cores, plumes, air and ground) are
//! formula blocks in force, so an edit reaches the ground that reads them.

use crate::laws;
use sse_core::constants::Constants;

const RB6: [&str; 66] = [
    "sse.cave.field_length",
    "sse.cave.field_tubes",
    "sse.cave.roof_wear",
    "sse.cave.tube_forming",
    "sse.cave.tube_size",
    "sse.chance.even_in_log",
    "sse.chance.mean_disc_area",
    "sse.chance.mean_even_in_log",
    "sse.chance.none_happen",
    "sse.chance.power_law_share",
    "sse.chance.power_law_size",
    "sse.chance.renewals",
    "sse.chance.survivor_time",
    "sse.crater.air_shield",
    "sse.crater.burst_count",
    "sse.crater.burst_total",
    "sse.crater.fading",
    "sse.crater.fading_time",
    "sse.crater.fresh_shape",
    "sse.crater.gravity_size",
    "sse.crater.impact_focusing",
    "sse.crater.lava_floor",
    "sse.crater.moon_count",
    "sse.crater.roof_cut",
    "sse.crater.saturation",
    "sse.crater.size_law",
    "sse.heat.flow_between",
    "sse.ice.sheet_thickness",
    "sse.interior.iron_melting",
    "sse.interior.squeeze_pressure",
    "sse.interior.water_layer",
    "sse.landform.abundance_factor",
    "sse.landform.cooling_share",
    "sse.landform.flexure_support",
    "sse.landform.gravity_relief",
    "sse.landform.heat_activity",
    "sse.landform.relief_at_size",
    "sse.landform.rift_size",
    "sse.landform.river_cutting",
    "sse.landform.softening",
    "sse.landform.strength_limit",
    "sse.ocean.coast_warmth_share",
    "sse.orbit.mean_motion",
    "sse.plate.reorganisation_rate",
    "sse.plate.sea_floor_depth",
    "sse.plate.speed",
    "sse.surface.air_column",
    "sse.surface.air_memory",
    "sse.surface.airless_day_swing",
    "sse.surface.haze_yield",
    "sse.surface.outweighs",
    "sse.surface.polar_heat",
    "sse.surface.roundness",
    "sse.surface.rust_coat",
    "sse.surface.sea_cover",
    "sse.surface.season_depth",
    "sse.surface.settling_fit",
    "sse.surface.sulphur_coat",
    "sse.surface.tholin_coat",
    "sse.surface.vapour_rate",
    "sse.surface.vent_gas_speed",
    "sse.volcano.heat_drive",
    "sse.volcano.recent",
    "sse.volcano.shield_size",
    "sse.weather.giant_jet_wind",
    "sse.weather.sketch_bands",
];

fn physics(edit: Option<&str>) -> std::sync::Arc<sse_physics::Physics> {
    let mut packs: Vec<sse_pack::PackManifest> = ["base-reference", "base-physics"]
        .iter()
        .map(|n| {
            let path = format!("{}/../../packs/{n}/pack.json", env!("CARGO_MANIFEST_DIR"));
            sse_pack::PackManifest::from_json(&std::fs::read_to_string(path).unwrap()).unwrap()
        })
        .collect();
    if let Some(e) = edit {
        packs.push(sse_pack::PackManifest::from_json(e).expect("edit pack"));
    }
    let resolved = sse_pack::resolve(&packs, "0.1.0").expect("stack resolves");
    let sheet = std::sync::Arc::new(sse_reference::Reference::from_packs(&packs).unwrap());
    std::sync::Arc::new(sse_physics::Physics::build(
        &packs,
        Some(&resolved),
        sheet,
        Default::default(),
    ))
}

const EDIT: &str = r#"{
  "format": "sse.pack/2", "id": "test.rb6-edit", "version": "0.1.0", "kind": ["physics"],
  "kernel_range": "^0.1", "licence": "Apache-2.0",
  "provides": { "blocks": [
    { "id": "sse.surface.outweighs", "settings": { "least": 30000 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } },
    { "id": "sse.plate.sea_floor_depth", "settings": { "ridge_depth": 1000 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;

#[test]
fn every_rb6_law_is_a_held_formula_block() {
    let p = physics(None);
    sse_physics::with(&p, Constants::REAL, || {
        for id in RB6 {
            sse_physics::law(id).unwrap_or_else(|e| panic!("{id}: {e}"));
        }
    });
}

#[test]
fn an_edit_to_a_block_reaches_the_ice_and_the_sea_floor() {
    let ground = |edit| {
        sse_physics::with(&physics(edit), Constants::REAL, || {
            let cell = crate::plates::Cell {
                plate: 0,
                continental: false,
                born_myr: 91.0,
                thickness_km: 7.0,
                orogeny: vec![],
                arc_myr: None,
                trench_myr: None,
                volcanic: vec![],
                flood_myr: None,
            };
            let p = crate::settings().plates.clone();
            (
                crate::shell_activity(100.0, 0.05),
                crate::plates::cells_heights(&p, &[cell], 100.0, 9.8)[0],
            )
        })
    };
    let (cracks, floor) = ground(None);
    let (fewer, higher) = ground(Some(EDIT));
    // Nine million years old: 2,600 + 365 x 3 metres down, 1,600 less with
    // the ridge raised.
    assert_eq!(floor, -3695.0);
    assert_eq!(higher, -2095.0);
    assert!(fewer < cracks, "{fewer} should be under {cracks}");
}

#[test]
fn a_block_that_refuses_leaves_the_ground_without() {
    sse_physics::with(&physics(None), Constants::REAL, || {
        // No molar mass: the block divides by zero and says no.
        assert_eq!(laws::run("sse.surface.vent_gas_speed", &[273.0, 0.0]), 0.0);
        assert!(laws::run("sse.surface.vent_gas_speed", &[273.0, 0.018]) > 900.0);
    });
}
