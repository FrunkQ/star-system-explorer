//! CB2: the flow `sse.base.world-climate`, run block by block, gives the
//! kernel's climate bit for bit (one writing: the picture in the chain can
//! never drift from what runs).

use crate::stages;
use crate::*;
use serde::Deserialize;
use sse_flow::{AtomRegistry, Context, Env, Flow, FlowDoc, InputValue, Val};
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
    let doc = FlowDoc::from_json(stages::WORLD_CLIMATE_FLOW).unwrap();
    let flow = Flow::compile(doc, &cx).unwrap_or_else(|e| panic!("{e:?}"));
    let cs = settings();
    let epoch = 4567.0;
    let epoch_s = epoch * 1.0e6 * sse_core::sheet::YR_JULIAN;
    let mut checked = vec![];
    for c in worlds() {
        if !["Earth", "Mars", "Titan", "Venus"].contains(&c.label.as_str()) {
            continue;
        }
        let kernel = climate::orbit(&cs, &c, epoch);
        let mut num = BTreeMap::new();
        num.insert(
            "epoch".to_string(),
            InputValue {
                q: sse_core::Quantity::si(epoch_s, sse_core::Dimension::TIME),
                source: sse_flow::SourceLabel::Authored,
            },
        );
        let typed = BTreeMap::from([("conditions".to_string(), Val::from_serde(&c).unwrap())]);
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
        checked.push(c.label.clone());
    }
    assert_eq!(checked.len(), 4, "{checked:?}");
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
