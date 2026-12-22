//! CB2: the flow `sse.base.world-climate`, run block by block, gives the
//! kernel's climate bit for bit (one writing: the picture in the chain can
//! never drift from what runs).

use crate::stages;
use crate::*;
use serde::Deserialize;
use sse_flow::{AtomRegistry, Context, Env, Flow, Val};
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct Fx {
    conditions: Conditions,
}
#[derive(Deserialize)]
struct Fxs {
    worlds: Vec<Fx>,
}

fn worlds() -> Vec<Conditions> {
    let f: Fxs =
        serde_json::from_str(include_str!("../../../tests/fixtures/weather/worlds.json")).unwrap();
    f.worlds.into_iter().map(|w| w.conditions).collect()
}

/// The world climate flow as the base climate pack carries it.
fn world_climate_flow() -> sse_flow::FlowDoc {
    let p = base_pack();
    p.provides
        .flows
        .into_iter()
        .find(|f| f.id == stages::WORLD_CLIMATE_FLOW)
        .expect("the base climate pack carries the world climate flow")
}

#[test]
fn a_record_keeps_every_bit_through_a_val() {
    for c in worlds() {
        let v = Val::from_serde(&c).unwrap();
        let back: Conditions = v.to_serde().unwrap();
        assert_eq!(
            serde_json::to_value(&back).unwrap(),
            serde_json::to_value(&c).unwrap()
        );
    }
    for x in [-0.0_f64, 3.0, 0.1, 1.0e300, -7.25] {
        let back: f64 = Val::from_serde(&x).unwrap().to_serde().unwrap();
        assert_eq!(back.to_bits(), x.to_bits(), "{x}");
    }
}

#[test]
fn world_climate_flow_is_the_kernel() {
    let mut reg = AtomRegistry::default();
    stages::register(&mut reg);
    let kinds = stages::kinds();
    let units = sse_core::Units::default();
    let cx = Context {
        atoms: &reg,
        kinds: &kinds,
        units: &units,
    };
    let doc = world_climate_flow();
    let flow = Flow::compile(doc, &cx).unwrap_or_else(|e| panic!("{e:?}"));
    let cs = settings();
    let epoch = 4567.0;
    let mut checked = vec![];
    for c in worlds() {
        if !["Earth", "Mars", "Titan", "Venus"].contains(&c.label.as_str()) {
            continue;
        }
        let kernel = climate::orbit(&cs, &c, epoch);
        let num = BTreeMap::new();
        let typed = BTreeMap::from([
            ("conditions".to_string(), Val::from_serde(&c).unwrap()),
            ("key".to_string(), Val::Text(kernel.key.clone())),
        ]);
        let ev = flow
            .eval_with(&cx, &num, &typed, &Env::empty())
            .unwrap_or_else(|e| panic!("{}: {e:?}", c.label));
        let out: Climate = ev.value_of("wind.climate").unwrap().to_serde().unwrap();
        assert_eq!(
            serde_json::to_value(&out).unwrap(),
            serde_json::to_value(&kernel).unwrap(),
            "{}: the flow and the kernel differ",
            c.label
        );
        // RB7: the numbers read off it are the climate's own.
        let said = |k: &str| ev.published(k).unwrap().value;
        assert_eq!(
            said("climate.world_mean_temperature"),
            kernel.mean_of(&kernel.t_k)
        );
        assert_eq!(said("climate.latitude_mean_temperature"), kernel.t_at(0.0));
        assert_eq!(said("climate.latitude_wind_speed"), kernel.speed10_at(0.0));
        checked.push(c.label.clone());
    }
    assert_eq!(checked.len(), 4, "{checked:?}");
}

/// The pack's kinds for the numbers read off a climate say what the blocks'
/// own ports say, in the same dimensions (one wording, held here).
#[test]
fn the_pack_names_every_number_read_off_a_climate() {
    let pack = crate::base_pack();
    let mut seen = 0;
    for (id, k) in stages::kinds() {
        if ["climate.world_", "climate.latitude_"]
            .iter()
            .any(|p| id.starts_with(p))
        {
            let q = pack.provides.quantity_kinds.iter().find(|q| q.id == id);
            assert_eq!(q, Some(&k), "{id}");
            seen += 1;
        }
    }
    assert_eq!(seen, pack.provides.quantity_kinds.len());
    assert_eq!(seen, 13);
}

/// Earth's numbers are Earth's (absolute): a mean near 288 K, about a metre
/// of rain a year, three wind belts, and the tropics warmer than the pole.
#[test]
fn the_numbers_read_off_earth_are_earths() {
    let c = worlds().into_iter().find(|c| c.label == "Earth").unwrap();
    let cl = climate::orbit(&settings(), &c, 4567.0);
    let n = |v: &Val| v.num().unwrap();
    let w = stages::world_numbers(&cl);
    let rain_m_yr = n(&w[3]) * sse_core::sheet::YR_JULIAN;
    assert!((n(&w[0]) - 288.0).abs() < 3.0, "{w:?}");
    assert!((0.6..1.5).contains(&rain_m_yr), "{rain_m_yr}");
    assert_eq!(n(&w[5]), 3.0);
    let (tropics, pole) = (
        stages::latitude_numbers(&cl, 0.0),
        stages::latitude_numbers(&cl, 85.0),
    );
    assert!(n(&tropics[0]) > n(&pole[0]) + 20.0);
    assert!(n(&pole[1]) < n(&pole[0]) && n(&pole[0]) < n(&pole[2]));
}

#[test]
fn every_stage_is_a_code_block_with_a_source() {
    for s in stages::stages() {
        let d = sse_flow::Atom::decl(&s);
        assert_eq!(d.class, Some(sse_flow::BlockClass::Code), "{}", d.id);
        assert!(!d.references.is_empty(), "{}", d.id);
        let (file, func) = s.source.split_once("::").unwrap();
        let text = std::fs::read_to_string(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../..")
                .join(file),
        )
        .unwrap();
        assert!(text.contains(&format!("pub fn {func}(")), "{}", s.source);
    }
}
