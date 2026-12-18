//! RB2: the climate's laws are blocks in force, so an edit to one reaches
//! the climate that reads it.

const RB2: [&str; 22] = [
    "sse.climate.easterly_share",
    "sse.climate.sea_ice_share",
    "sse.climate.surface_torque_weight",
    "sse.ocean.beta",
    "sse.ocean.boundary_width",
    "sse.ocean.branch_reach",
    "sse.ocean.branch_temperature",
    "sse.ocean.charnock_roughness",
    "sse.ocean.eddy_conductance",
    "sse.ocean.eddy_exchange_flow",
    "sse.ocean.ekman_transport",
    "sse.ocean.gyre_transport_west",
    "sse.ocean.neutral_drag",
    "sse.ocean.overturning_transport_west",
    "sse.ocean.sea_air_exchange_flow",
    "sse.ocean.sea_air_exchange_rate",
    "sse.ocean.shelf_swing_gain",
    "sse.ocean.sverdrup_transport",
    "sse.ocean.wind_stress",
    "sse.surface.rain_along",
    "sse.surface.rain_march_step",
    "sse.surface.sea_moisture_pickup",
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
  "format": "sse.pack/2", "id": "test.rb2-edit", "version": "0.1.0", "kind": ["physics"],
  "kernel_range": "^0.1", "licence": "Apache-2.0",
  "provides": { "blocks": [
    { "id": "sse.ocean.shelf_swing_gain", "settings": { "shallowest_sea": 20.0 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;

#[test]
fn every_rb2_law_is_a_held_formula_block() {
    let p = physics(None);
    sse_physics::with(&p, sse_core::constants::Constants::REAL, || {
        for id in RB2 {
            sse_physics::law(id).unwrap_or_else(|e| panic!("{id}: {e}"));
        }
    });
}

#[test]
fn an_edit_to_a_climate_block_reaches_the_climate() {
    let (base, edited) = (physics(None), physics(Some(EDIT)));
    let real = sse_core::constants::Constants::REAL;
    // A sea 2 m deep swings further than the open sea; under the edit it is
    // held to 20 m, so it swings less.
    let gain = || sse_climate::ocean::shelf_gain(25.0, 1.99e-7, 4.1e6, 50.0, 2.0);
    let (g0, g1) = (
        sse_physics::with(&base, real, gain),
        sse_physics::with(&edited, real, gain),
    );
    assert!(g0 > g1 && g1 > 1.0, "shelf gain {g0} then {g1}");
}
