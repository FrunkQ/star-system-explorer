//! RB6w: the weather engine's once-per-world laws are formula blocks in
//! force, so an edit reaches the weather that reads them.

use crate::contract::Date;
use crate::scenario;

const RB6W: [&str; 35] = [
    "sse.weather.adiabat_temperature",
    "sse.weather.adiabat_top",
    "sse.weather.buoyant_plume_height",
    "sse.weather.colourant_fill",
    "sse.weather.colourant_supply",
    "sse.weather.condensation_latent_heat",
    "sse.weather.cyclone_rate",
    "sse.weather.deck_top",
    "sse.weather.deformation_radius",
    "sse.weather.doubling_time",
    "sse.weather.eady_wave",
    "sse.weather.eddies_alive",
    "sse.weather.eddy_life",
    "sse.weather.eddy_renewal",
    "sse.weather.eddy_spectrum_step",
    "sse.weather.eddy_strain",
    "sse.weather.eruption_column_height",
    "sse.weather.impact_veil",
    "sse.weather.impact_winter",
    "sse.weather.isothermal_stability",
    "sse.weather.lifted_temperature",
    "sse.weather.plume_air_factor",
    "sse.weather.polygon_waves",
    "sse.weather.pressure_level_height",
    "sse.weather.share_left",
    "sse.weather.smog_dome",
    "sse.weather.source_cloud_depth",
    "sse.weather.storm_flash_rate",
    "sse.weather.thunder_heard",
    "sse.weather.tropical_storm_rate",
    "sse.weather.vapour_pressure_aloft",
    "sse.weather.veil_load",
    "sse.weather.veil_response",
    "sse.weather.visibility",
    "sse.weather.visibility_in_cloud",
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
  "format": "sse.pack/2", "id": "test.rb6w-edit", "version": "0.1.0", "kind": ["physics"],
  "kernel_range": "^0.1", "licence": "Apache-2.0",
  "provides": { "blocks": [
    { "id": "sse.weather.visibility", "settings": { "haze_weight": 80.0 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;

#[test]
fn every_rb6w_law_is_a_held_formula_block() {
    let p = physics(None);
    sse_physics::with(&p, sse_core::constants::Constants::REAL, || {
        for id in RB6W {
            sse_physics::law(id).unwrap_or_else(|e| panic!("{id}: {e}"));
        }
    });
}

#[test]
fn an_edit_to_the_visibility_block_reaches_the_weather_report() {
    let (base, edited) = (physics(None), physics(Some(EDIT)));
    let real = sse_core::constants::Constants::REAL;
    // Titan's haze is thick, so what haze is worth decides how far one sees.
    let sees = || {
        let c = scenario::fixture("Titan");
        let r = scenario::block().report(&c, Date { day: 3.0 }, 10.0, 20.0, &[], None);
        r.visibility_km
    };
    let v0 = sse_physics::with(&base, real, sees);
    let v1 = sse_physics::with(&edited, real, sees);
    assert!(v0 > 0.0 && v1 < 0.5 * v0, "{v0} then {v1}");
}

/// A world's spring day moves its seasons and nothing it is kept under: years still number one apart, a day and its
/// count of years agree both ways, and the climate's key is the same with and without it.
#[test]
fn a_spring_day_moves_the_seasons_and_no_key() {
    let mut c = scenario::fixture("Earth");
    let plain = serde_json::to_string(&c).unwrap();
    let day = 5.047e12;
    c.spring_day = Some(day - 100.0);
    let ph = crate::rules::year_phase(&c, Date { day });
    assert!((ph - 100.0 / c.year_days).abs() < 1e-4, "{ph}");
    let y = crate::rules::years(&c, day);
    assert!((crate::rules::years(&c, day + c.year_days) - y - 1.0).abs() < 1e-4);
    assert!((crate::rules::day_of(&c, y) - day).abs() < 1e-2);
    assert!((y - y.floor() - ph).abs() < 1e-4, "{y} {ph}");
    // Asked a year on, the year nearest the origin is the same one, so the years keep their numbers.
    c.spring_day = Some(day - 100.0 + c.year_days);
    assert!((crate::rules::years(&c, day) - y).abs() < 1e-4);
    assert_eq!(plain, serde_json::to_string(&c).unwrap());
}
