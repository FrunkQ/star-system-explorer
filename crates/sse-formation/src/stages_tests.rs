//! RB6c: the flow `sse.base.system-formation`, run block by block, gives the
//! engine's system bit for bit, so the chain a GM sees never drifts from
//! what runs; and the engine's row in the list of engines names its blocks.

use crate::pipeline::{self, Block, SystemRun};
use crate::secular::{Planet, Secular};
use crate::{stages, FormationHistory, Manifest};
use sse_flow::{Atom, AtomRegistry, Context, Env, Flow, Val};
use std::collections::BTreeMap;

fn pack() -> sse_pack::PackManifest {
    sse_pack::PackManifest::from_json(include_str!("../../../packs/base-formation/pack.json"))
        .expect("base-formation pack")
}

/// A lone star's system and one with companions.
fn manifests() -> Vec<Manifest> {
    let all: Vec<FormationHistory> = crate::scenario::solar_patch()
        .into_iter()
        .flatten()
        .collect();
    let lone = all
        .iter()
        .find(|h| h.stars.len() == 1)
        .expect("a lone star");
    let pair = all
        .iter()
        .find(|h| h.discs.len() > 1)
        .expect("a pair with two discs");
    [lone, pair].map(|h| h.manifest.clone()).into()
}

fn call<'a, 'e>(env: &'a Env<'e>) -> sse_flow::Call<'a, 'e> {
    sse_flow::Call {
        env,
        config: None,
        flow_id: "",
        node_id: "",
    }
}

fn same<T: serde::Serialize>(a: &T, b: &T) {
    assert_eq!(
        serde_json::to_value(a).unwrap(),
        serde_json::to_value(b).unwrap()
    );
}

#[test]
fn system_formation_flow_is_the_engine() {
    let mut reg = AtomRegistry::default();
    stages::register(&mut reg);
    let (kinds, units) = (stages::kinds(), sse_core::Units::default());
    let cx = Context {
        atoms: &reg,
        kinds: &kinds,
        units: &units,
    };
    let doc = pack().provides.flows.into_iter().next().unwrap();
    assert_eq!(doc.id, stages::SYSTEM_FORMATION_FLOW);
    let flow = Flow::compile(doc, &cx).unwrap_or_else(|e| panic!("{e:?}"));
    for m in manifests() {
        let engine = pipeline::run(FormationHistory::form(m.clone()).unwrap(), Block::Modern);
        let typed = BTreeMap::from([("manifest".to_string(), Val::from_serde(&m).unwrap())]);
        let ev = flow
            .eval_with(&cx, &BTreeMap::new(), &typed, &Env::empty())
            .unwrap_or_else(|e| panic!("{e:?}"));
        let out: SystemRun = ev.value_of("whole.system").unwrap().to_serde().unwrap();
        same(&out, &engine);
        let said = |k: &str| ev.published(k).unwrap().value;
        assert_eq!(
            said("formation.star_count"),
            engine.history.stars.len() as f64
        );
        assert_eq!(said("formation.world_count"), engine.worlds.len() as f64);
        assert!(said("formation.heaviest_world_mass") > 1.0e20);
    }
}

/// The classic branch is a block too, and grows what the engine's does.
#[test]
fn the_classic_block_is_the_engines() {
    let block = stages::stages()
        .into_iter()
        .find(|s| s.decl().id == "sse.formation.classic_accretion")
        .unwrap();
    let mut grown = 0;
    for (m, (corrected, b)) in manifests()
        .into_iter()
        .zip([(0.0, Block::Classic), (1.0, Block::ClassicCorrected)])
    {
        let h = FormationHistory::form(m).unwrap();
        let out = block
            .eval_typed(
                &[Val::from_serde(&h).unwrap()],
                &[corrected],
                &mut call(&Env::empty()),
            )
            .unwrap();
        let engine = pipeline::run(h.clone(), b);
        let protos: Vec<crate::early::Protoplanet> = out.values[1].to_serde().unwrap();
        same(&protos, &engine.protoplanets);
        grown += protos.len();
    }
    assert!(grown > 0);
}

/// The pack's kinds for the numbers read off a system say what the block's
/// own ports say, in the same dimensions (one wording, held here).
#[test]
fn the_pack_names_every_number_read_off_a_system() {
    let (pack, kinds) = (pack(), stages::kinds());
    assert_eq!(pack.provides.quantity_kinds.len(), 7);
    for q in &pack.provides.quantity_kinds {
        assert_eq!(Some(q), kinds.get(&q.id), "{}", q.id);
    }
}

/// The engine's row names the blocks its flow wires, in order, so what the
/// engine says it does is what the chain shows.
#[test]
fn the_engines_row_names_its_blocks() {
    let flow = pack().provides.flows.into_iter().next().unwrap();
    let wired: Vec<&str> = flow
        .nodes
        .iter()
        .filter_map(|n| n.atom.as_deref())
        .collect();
    let row = sse_physics::starts::engine(sse_physics::starts::FORMATION).unwrap();
    let mut at = 0;
    for s in row.stages.iter().filter(|s| !s.id.starts_with("sse.base.")) {
        at += 1 + wired[at..]
            .iter()
            .position(|w| *w == s.id)
            .unwrap_or_else(|| panic!("{} is not in the flow, or is out of order", s.id));
    }
}

/// Jupiter and Saturn alone (absolute): the blocks find the great two-planet
/// rhythm, about 50,000 years, and hold both orbits' sizes.
#[test]
fn the_slow_change_blocks_are_the_engines() {
    let planet = |mass: f64, a, e, varpi: f64| Planet {
        mass,
        a,
        e,
        varpi,
        i: 0.02,
        node: varpi,
    };
    let ps = vec![
        planet(9.547e-4, 5.2026, 0.0484, 0.257),
        planet(2.859e-4, 9.5549, 0.0539, 1.613),
    ];
    let all = stages::stages();
    let run = |id: &str, v: &[Val]| {
        let s = all.iter().find(|s| s.decl().id == id).unwrap();
        s.eval_typed(v, &[], &mut call(&Env::empty()))
            .unwrap()
            .values
    };
    let sun = Val::Number(sse_core::sheet::M_SUN);
    let given = Val::from_serde(&ps).unwrap();
    let modes = run("sse.secular.modes", &[sun, given.clone()]).remove(0);
    let own = Secular::new(1.0, &ps);
    same(&modes.to_serde::<Secular>().unwrap(), &own);
    let beat = 2.0 * std::f64::consts::PI / (own.g[0] - own.g[1]).abs();
    assert!((45_000.0..75_000.0).contains(&beat), "{beat}");
    let years = 10_000.0;
    let dt = Val::Number(years * sse_core::sheet::YR_JULIAN);
    let later: Vec<Planet> = run("sse.secular.advance", &[modes.clone(), given.clone(), dt])[0]
        .to_serde()
        .unwrap();
    same(&later, &own.advance(&ps, years));
    let reach: Vec<f64> = run("sse.secular.reach", &[modes, given])[0]
        .to_serde()
        .unwrap();
    assert!(
        reach.iter().zip(&later).all(|(r, p)| *r >= p.e),
        "{reach:?}"
    );
}

#[test]
fn every_stage_is_a_code_block_with_a_source() {
    for s in stages::stages() {
        let d = s.decl();
        assert_eq!(d.class, Some(sse_flow::BlockClass::Code), "{}", d.id);
        assert!(!d.references.is_empty(), "{}", d.id);
        let (file, func) = s.source.split_once("::").unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../..")
            .join(file);
        let text = std::fs::read_to_string(path).unwrap();
        assert!(text.contains(&format!("pub fn {func}(")), "{}", s.source);
    }
}
