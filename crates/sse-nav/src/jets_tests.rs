//! TV12: what each kind of engine shines with.
use super::*;
use crate::build::ShipParts;

fn ship_parts() -> std::sync::Arc<ShipParts> {
    sse_physics::read::<ShipParts>()
}

fn of(id: &str) -> Jet {
    let parts = ship_parts();
    let p = &parts.palette.parts[id];
    let f = |k: &str| p.figures[k].v;
    shine(
        "e",
        p,
        f("thrust_n"),
        f("exhaust_km_s") * 1000.0,
        &parts.jets,
    )
    .unwrap()
}

#[test]
fn a_soot_burner_and_a_solid_blaze_and_a_hydrogen_engine_barely_shows() {
    let kero = of("engine-merlin-1d-vac");
    let wall = kero.wall_k.unwrap();
    assert!((900.0..1700.0).contains(&wall), "a dull red bell, {wall} K");
    let soot = kero.grains.unwrap();
    assert!((0.05..1.0).contains(&soot.tau), "{soot:?}");
    assert!((800.0..1300.0).contains(&soot.k), "{soot:?}");
    let solid = of("engine-srm");
    let metal = solid.grains.unwrap();
    assert!(metal.tau > soot.tau && metal.k >= 2327.0, "{metal:?}");
    assert!(
        solid.wall_k.is_none(),
        "its lining burns away and keeps it cool"
    );
    let clear = of("engine-ssme");
    assert!(clear.grains.is_none() && clear.wall_k.is_none());
    assert!(clear.throat.unwrap().share < 0.01);
}

#[test]
fn a_heated_gas_is_as_hot_as_its_speed_says() {
    let k = of("engine-particle-bed").throat.unwrap().k;
    assert!((2000.0..4000.0).contains(&k), "{k} K");
}

#[test]
fn a_plasma_claims_no_glow_but_its_hot_bell() {
    let parts = ship_parts();
    let p = &parts.palette.parts["engine-particle-bed"];
    let j = shine("e", p, 1.0e5, 3.0e6, &parts.jets).unwrap();
    assert!(j.wall_k.is_some() && j.throat.is_none() && j.grains.is_none());
}

#[test]
fn a_drive_of_light_is_a_beam_and_no_hot_bell() {
    let parts = ship_parts();
    let mut p = parts.palette.parts["engine-particle-bed"].clone();
    let mut um = p.figures["thrust_n"].clone();
    um.v = 25.984;
    p.figures.insert("beam_um".into(), um);
    let c = 299_792_458.0;
    let j = shine("e", &p, 1.0e6, c, &parts.jets).unwrap();
    let b = j.beam.unwrap();
    assert!((b.w / (1.0e6 * c) - 1.0).abs() < 1e-9);
    assert!(b.stray > 0.0 && b.stray < 1e-3, "{b:?}");
    assert!(j.wall_k.is_none() && j.throat.is_none());
    // Light with no wavelength given: nothing is known, so nothing is claimed.
    p.figures.remove("beam_um");
    assert!(shine("e", &p, 1.0e6, c, &parts.jets).is_none());
}

#[test]
fn an_ion_engine_shines_in_its_gas_lines() {
    let parts = ship_parts();
    let p = &parts.palette.parts["engine-nstar-30"];
    let j = shine("e", p, 0.092, 34_800.0, &parts.jets).unwrap();
    let l = j.lines.unwrap();
    assert!(l.w > 0.0 && l.at.len() > 3 && j.wall_k.is_none());
}

#[test]
fn the_shipped_table_reads() {
    let parts = ship_parts();
    let _: JetRules = serde_json::from_value(
        serde_json::from_str::<serde_json::Value>(include_str!(
            "../../../packs/base-parts/pack.json"
        ))
        .unwrap()["provides"]["other"]["palette"]["jets"]
            .clone(),
    )
    .unwrap();
    assert!(parts.jets.exhausts.len() > 5 && parts.jets.beam_half_deg > 0.0);
}

#[test]
fn a_flat_sided_engine_is_measured_at_its_own_nozzle() {
    let parts = ship_parts();
    let p = &parts.palette.parts["engine-particle-bed"];
    let (r, rt, long) = bell(p);
    assert!(r < 0.9 * p.shape.radius_m && rt < r / 2.0, "{r} {rt}");
    assert!(long < p.shape.length_m / 2.0, "{long}");
}
