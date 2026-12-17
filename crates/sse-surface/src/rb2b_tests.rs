//! RB2b: the climate's cold laws (strengths, giant jets, sand, the day's
//! ground, heat capacity) are blocks in force, so an edit reaches the
//! climate that reads them.

const RB2B: [&str; 28] = [
    "sse.air.knudsen",
    "sse.air.lennard_jones_viscosity",
    "sse.climate.baroclinic_strength",
    "sse.climate.collapse_share",
    "sse.climate.day_night_contrast",
    "sse.climate.ebm_coefficients",
    "sse.climate.giant_jet_count",
    "sse.climate.night_side_temperature",
    "sse.climate.polar_rhines_length",
    "sse.climate.regime_lengths",
    "sse.climate.rhines_jet_width",
    "sse.climate.seasonal_heat_capacity",
    "sse.climate.seasonal_skin_capacity",
    "sse.climate.super_rotation_strength",
    "sse.climate.surface_sun_share",
    "sse.climate.thermal_wind",
    "sse.surface.daytime_balance_terms",
    "sse.surface.daytime_mixed_layer",
    "sse.surface.frost_lofting",
    "sse.surface.gusty_mean_wind",
    "sse.surface.regolith_thermal_inertia",
    "sse.surface.saltation_impact_threshold",
    "sse.surface.saltation_threshold",
    "sse.surface.saltation_transport_share",
    "sse.surface.thermal_gust_spread",
    "sse.surface.thin_air_threshold_ratio",
    "sse.surface.wall_wind",
    "sse.surface.weibull_exceedance",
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
  "format": "sse.pack/2", "id": "test.rb2b-edit", "version": "0.1.0", "kind": ["physics"],
  "kernel_range": "^0.1", "licence": "Apache-2.0",
  "provides": { "blocks": [
    { "id": "sse.climate.rhines_jet_width", "settings": { "least_cos": 0.001 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;

#[test]
fn every_rb2b_law_is_a_held_formula_block() {
    let p = physics(None);
    sse_physics::with(&p, sse_core::constants::Constants::REAL, || {
        for id in RB2B {
            sse_physics::law(id).unwrap_or_else(|e| panic!("{id}: {e}"));
        }
    });
}

#[test]
fn an_edit_to_a_jet_block_reaches_the_giants() {
    let (base, edited) = (physics(None), physics(Some(EDIT)));
    let real = sse_core::constants::Constants::REAL;
    // At the pole the jet's width is held by the least cosine of latitude:
    // raised a thousandfold by the edit, the width there narrows.
    let width = || sse_climate::circulation::rhines_width_m(5.8e7, 1.64e-4, 30.0, 90.0);
    let (w0, w1) = (
        sse_physics::with(&base, real, width),
        sse_physics::with(&edited, real, width),
    );
    assert!(
        w0 > 0.0 && w1 > 0.0 && w1 < w0 / 10.0,
        "polar jet width {w0} then {w1}"
    );
}
