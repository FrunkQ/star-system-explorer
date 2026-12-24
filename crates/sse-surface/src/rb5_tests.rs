//! RB5: the laws that slipped into Rust after 7 December (crater rays, wind
//! streaks, vents and plumes, overhangs, giants' vortices, star pairs) are
//! formula blocks in force, so an edit reaches the ground that reads them.

const RB5: [&str; 23] = [
    "sse.orbit.pair_eccentricity",
    "sse.orbit.separation_after_drain",
    "sse.orbit.separation_after_transfer",
    "sse.orbit.separation_after_wind",
    "sse.star.mass_ratio_draw",
    "sse.star.mass_ratio_share",
    "sse.surface.crater_lee",
    "sse.surface.crater_rays",
    "sse.surface.crater_sand_trap",
    "sse.surface.lava_lake_radius",
    "sse.surface.plume_deposit",
    "sse.surface.plume_flight",
    "sse.surface.plume_stifling",
    "sse.surface.ray_cover",
    "sse.surface.rock_overhang",
    "sse.surface.trapped_sand_share",
    "sse.surface.vent_degassing_chance",
    "sse.surface.vent_life",
    "sse.surface.vent_power",
    "sse.weather.vortex_contact",
    "sse.weather.vortex_core_vorticity",
    "sse.weather.vortex_largest_size",
    "sse.weather.vortex_merger",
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
  "format": "sse.pack/2", "id": "test.rb5-edit", "version": "0.1.0", "kind": ["physics"],
  "kernel_range": "^0.1", "licence": "Apache-2.0",
  "provides": { "blocks": [
    { "id": "sse.surface.trapped_sand_share", "settings": { "lifting_scale": 0.1 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;

#[test]
fn every_rb5_law_is_a_held_formula_block() {
    let p = physics(None);
    sse_physics::with(&p, sse_core::constants::Constants::REAL, || {
        for id in RB5 {
            sse_physics::law(id).unwrap_or_else(|e| panic!("{id}: {e}"));
        }
    });
}

#[test]
fn an_edit_to_the_sand_block_reaches_the_crater_floors() {
    let (base, edited) = (physics(None), physics(Some(EDIT)));
    let real = sse_core::constants::Constants::REAL;
    // Grains that lift five times as easily fill a floor in a light wind.
    let cover = || crate::streaks::StreakLaws::take().sand_share(1.0, 0.1);
    let (c0, c1) = (
        sse_physics::with(&base, real, cover),
        sse_physics::with(&edited, real, cover),
    );
    assert!(
        c0 > 0.1 && c0 < 0.2 && c1 > 0.6 && c1 < 0.7,
        "{c0} then {c1}"
    );
}
