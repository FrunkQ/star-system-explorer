//! RB6w: the weather's code blocks, wired in a flow, say what the kernel
//! draws, bit for bit (one writing), and each is a locked block with a
//! source.

use crate::contract::*;
use crate::{giants, scenario, stages, Conditions, RuleBlock};
use sse_flow::{Atom, AtomRegistry, Call, Env, Flow, FlowDoc, Val};
use std::collections::BTreeMap;

const DAY: f64 = 123.25;

fn run(id: &str, v: &[Val], p: &[f64]) -> Result<Vec<Val>, String> {
    let all = stages::stages();
    let s = all.iter().find(|s| s.decl().id == id).unwrap();
    let env = Env::empty();
    let mut call = Call {
        env: &env,
        config: None,
        flow_id: "test",
        node_id: "test",
    };
    s.eval_typed(v, p, &mut call)
        .map(|o| o.values)
        .map_err(|e| e.0)
}
/// Read back, the value is the kernel's own, number for number.
fn same<T: serde::de::DeserializeOwned + PartialEq>(a: &Val, b: &T) {
    assert!(a.to_serde::<T>().unwrap() == *b);
}
fn given(label: &str) -> (Conditions, Val, RuleBlock) {
    let c = scenario::fixture(label);
    let v = Val::from_serde(&c).unwrap();
    (c, v, scenario::block())
}

#[test]
fn the_storms_and_sky_blocks_are_the_kernels() {
    let date = Date { day: DAY };
    for label in ["Earth", "Mars", "Titan", "Jupiter"] {
        let (c, cv, block) = given(label);
        let storms = run("sse.weather.storms", &[cv.clone(), Val::Number(DAY)], &[]).unwrap();
        let ready = block.prepare(&c, date);
        let kernel = block.systems_at(&c, &ready, date, &[]);
        same(&storms[0], &kernel);
        assert_eq!(kernel.is_empty(), label == "Titan", "{label}");
        for (lat, lon) in [(47.0, 12.0), (-22.0, -60.0)] {
            let sky = run(
                "sse.weather.sky",
                &[cv.clone(), Val::Number(DAY), storms[0].clone()],
                &[lat, lon],
            )
            .unwrap();
            same(
                &sky[0],
                &block.cell_at(&c, &ready, date, &kernel, None, lat, lon),
            );
        }
    }
}

#[test]
fn the_giants_blocks_are_the_kernels() {
    let (c, cv, block) = given("Jupiter");
    let l = giants::layout(&block.giants, &c);
    let mut fastest = 0.0f64;
    for lat in [-60.0, 0.0, 7.0, 33.0] {
        let w = run("sse.weather.giant_wind", std::slice::from_ref(&cv), &[lat]).unwrap();
        let w = w[0].num().unwrap();
        assert_eq!(w, giants::zonal_wind(&block.giants, &l, c.radius_m, lat));
        fastest = fastest.max(w);
    }
    // Absolute: Jupiter's equatorial jets blow at about 100 m/s.
    assert!((60.0..200.0).contains(&fastest), "{fastest}");
    let date = Date { day: DAY };
    let mixed = run("sse.weather.giant_mixing", std::slice::from_ref(&cv), &[]).unwrap();
    let kernel = block.mixing(&c, date).unwrap();
    same(&mixed[0], &vec![kernel]);
    let day = Val::Number(DAY);
    let carried = run(
        "sse.weather.giant_carry",
        &[cv, day],
        &[20.0, 5.0, 3000.0, 2.0],
    )
    .unwrap();
    let kernel = block.stirred(&c, date, 20.0, 5.0, 3000.0, 2).unwrap();
    same(&carried[0], &kernel);
}

#[test]
fn a_giants_block_refuses_a_world_with_ground_in_words() {
    let (_, cv, _) = given("Earth");
    let e = run("sse.weather.giant_wind", &[cv], &[0.0]).unwrap_err();
    assert!(e.contains("has ground under its air"), "{e}");
}

/// The blocks wire together: storms into the sky, the sky into numbers.
#[test]
fn a_flow_reads_todays_sky() {
    let mut atoms = AtomRegistry::default();
    stages::register(&mut atoms);
    let pack = scenario::base_weather_pack();
    let mut kinds: BTreeMap<String, sse_core::QuantityKind> = BTreeMap::new();
    for s in stages::stages() {
        for p in s.decl().inputs.iter().chain(&s.decl().outputs) {
            kinds
                .entry(p.kind.clone())
                .or_insert_with(|| sse_core::QuantityKind {
                    id: p.kind.clone(),
                    dim: p.dim,
                    range: None,
                    description: String::new(),
                });
        }
    }
    // The pack names the numbers only these blocks give, as the blocks do.
    for q in &pack.provides.quantity_kinds {
        assert_eq!(q.dim, kinds[&q.id].dim, "{}", q.id);
        let says = stages::PORT_SAYS.iter().find(|(id, _)| *id == q.id);
        assert_eq!(says.unwrap().1, q.description);
    }
    let doc: FlowDoc = serde_json::from_value(serde_json::json!({
        "format": "sse.flow/1", "id": "test.sky", "version": "1.0.0", "hook": "world.sky",
        "inputs": [
            {"name": "conditions", "kind": "climate.conditions", "shape": "record"},
            {"name": "day", "kind": "weather.time_days"}
        ],
        "nodes": [
            {"id": "storms", "atom": "sse.weather.storms"},
            {"id": "sky", "atom": "sse.weather.sky",
             "params": {"latitude": 47.0, "longitude": 12.0}},
            {"id": "read", "atom": "sse.weather.read_sky"}
        ],
        "wires": [
            {"from": "in.conditions", "to": "storms.conditions"},
            {"from": "in.day", "to": "storms.day"},
            {"from": "in.conditions", "to": "sky.conditions"},
            {"from": "in.day", "to": "sky.day"},
            {"from": "storms.storms", "to": "sky.storms"},
            {"from": "sky.sky", "to": "read.sky"}
        ],
        "publishes": [{"from": "read.cloud", "kind": "weather.share"}]
    }))
    .unwrap();
    let units = sse_core::Units::default();
    let cx = sse_flow::Context {
        atoms: &atoms,
        kinds: &kinds,
        units: &units,
    };
    let flow = Flow::compile(doc, &cx).unwrap_or_else(|e| panic!("{e:?}"));
    let (c, cv, block) = given("Earth");
    let day = sse_flow::InputValue {
        q: sse_core::Quantity::si(DAY, sse_core::Dimension::NONE),
        source: sse_flow::SourceLabel::Resolved,
    };
    let ev = flow
        .eval_with(
            &cx,
            &BTreeMap::from([("day".to_string(), day)]),
            &BTreeMap::from([("conditions".to_string(), cv)]),
            &Env::empty(),
        )
        .unwrap_or_else(|e| panic!("{e:?}"));
    let date = Date { day: DAY };
    let ready = block.prepare(&c, date);
    let storms = block.systems_at(&c, &ready, date, &[]);
    let cell = block.cell_at(&c, &ready, date, &storms, None, 47.0, 12.0);
    let cloud = ev.published("weather.share").unwrap().value;
    assert_eq!(Some(cloud), stages::sky_numbers(&cell)[0].num());
    assert!((0.0..=1.0).contains(&cloud));
}

#[test]
fn every_stage_is_a_code_block_with_a_source() {
    assert_eq!(stages::ids().len(), 6);
    for s in stages::stages() {
        let d = s.decl();
        assert_eq!(d.class, Some(sse_flow::BlockClass::Code), "{}", d.id);
        assert!(!d.references.is_empty(), "{}", d.id);
        let (file, func) = s.source.split_once("::").unwrap();
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let text = std::fs::read_to_string(root.join(file)).unwrap();
        assert!(text.contains(&format!("pub fn {func}(")), "{}", s.source);
    }
}

/// The engine's row in the shared table names the climate it reads and every
/// stage it runs; the reader of a finished sky is for flows alone.
#[test]
fn the_weather_engine_declares_the_stages_it_runs() {
    let e = sse_physics::starts::engine(sse_physics::starts::WEATHER).unwrap();
    let mut runs = vec![sse_climate::stages::WORLD_CLIMATE_FLOW.to_string()];
    runs.extend(
        stages::ids()
            .into_iter()
            .filter(|id| id != "sse.weather.read_sky"),
    );
    let said: Vec<&str> = e.stages.iter().map(|s| s.id).collect();
    assert_eq!(said, runs);
}
