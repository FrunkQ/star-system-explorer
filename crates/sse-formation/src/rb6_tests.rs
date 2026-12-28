//! RB6: formation's laws are formula blocks in force, so an edit reaches the
//! systems it makes.

use crate::laws::{
    AccreteLaws, DiscLaws, EarlyLaws, GrowthLaws, LeftoverLaws, SecularLaws, StarLaws, UpheavalLaws,
};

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
    { "id": "sse.disc.irradiation_temperature", "settings": { "temperature_at_1au": 300.0 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } },
    { "id": "sse.leftovers.rank_weight", "settings": { "size_slope": 2.0 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;

#[test]
fn every_stage_holds_its_blocks() {
    sse_physics::with(&physics(None), sse_core::constants::Constants::REAL, || {
        // Each takes every block it names, or panics with the one missing.
        DiscLaws::held();
        GrowthLaws::held();
        StarLaws::held();
        UpheavalLaws::held();
        LeftoverLaws::held();
        EarlyLaws::held();
        AccreteLaws::held();
        SecularLaws::held();
    });
}

#[test]
fn an_edit_reaches_the_disc_and_the_belts() {
    let (base, edited) = (physics(None), physics(Some(EDIT)));
    let real = sse_core::constants::Constants::REAL;
    // A disc its star warms twice as much keeps its water line farther out.
    let line = || {
        let p = crate::disc::disc_params(
            &sse_core::Seed::from_text("rb6"),
            &crate::scenario::system(3),
            1.0,
            0.7,
            0.0,
            0.0,
            0.55,
            1.0,
        );
        crate::disc::Disc::new(p).line_at(135.0, 0.2)
    };
    let (near, far) = (
        sse_physics::with(&base, real, line),
        sse_physics::with(&edited, real, line),
    );
    assert!(far > 1.2 * near, "{near} then {far}");
    // Fewer small bodies for each large one: the weights still sum to one belt
    // (to 1e-8: the far tail's last term has its sign the wrong way round,
    // which RB6d puts right, as it moves belts' last digits).
    let sum = || crate::leftovers::weights_to(200_000);
    for p in [&base, &edited] {
        let (got, all) = sse_physics::with(p, real, sum);
        assert!((got / all - 1.0).abs() < 1e-8, "{got} of {all}");
    }
}
