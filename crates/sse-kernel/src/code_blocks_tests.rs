//! RB4: a block kept in Rust says so, and says enough to be understood and
//! wired: what it does, what each port carries, and where it comes from.

use crate::Kernel;

fn code_blocks(k: &Kernel) -> Vec<sse_flow::AtomDecl> {
    k.atoms
        .decls()
        .filter(|d| {
            d.class == Some(sse_flow::BlockClass::Code) || k.physics.blocks().is_code(&d.id)
        })
        .cloned()
        .collect()
}

#[test]
fn every_code_block_is_described_for_reuse() {
    let k = Kernel::new();
    let all = code_blocks(&k);
    assert!(all.len() >= 6, "{}", all.len());
    for d in all {
        assert!(d.explain.curious.len() > 40, "{}: what it does", d.id);
        assert!(d.explain.science.len() > 40, "{}: how it works", d.id);
        assert!(!d.references.is_empty(), "{}: its source", d.id);
        for p in d.inputs.iter().chain(&d.outputs) {
            let says = crate::block_maker::kind_says(&p.kind).is_some();
            assert!(
                says,
                "{}: port {} ({}) is not described",
                d.id, p.name, p.kind
            );
        }
        for q in &d.params {
            assert!(!q.description.is_empty(), "{}: setting {}", d.id, q.name);
        }
    }
}

/// The note a person reads is the kernel's own, for the old Rust blocks and
/// the climate's stages alike; a formula block never carries it.
#[test]
fn a_code_block_says_it_cannot_be_edited_and_a_formula_block_opens() {
    let mut k = Kernel::new();
    let base = include_str!("../../../packs/base-physics/pack.json");
    let reference = include_str!("../../../packs/base-reference/pack.json");
    let r = k.handle_json(&format!(
        r#"{{"op":"load_stack","packs":[{base},{reference}]}}"#
    ));
    assert!(
        !r.contains(r#""type":"error""#),
        "{}",
        &r[..r.len().min(400)]
    );
    for id in ["sse.star.ms_luminosity", "sse.climate.energy_balance"] {
        let r = k.handle_json(&format!(r#"{{"op":"form_of_block","block":"{id}"}}"#));
        assert!(r.contains(crate::block_maker::CODE_BLOCK_NOTE), "{r}");
        let r = k.handle_json(&format!(r#"{{"op":"atoms","ids":["{id}"]}}"#));
        assert!(r.contains(crate::block_maker::CODE_BLOCK_NOTE), "{r}");
        assert!(r.contains(r#""says":"#), "{r}");
    }
    let r = k.handle_json(r#"{"op":"form_of_block","block":"sse.magnetic.dynamo_field"}"#);
    assert!(
        !r.contains(crate::block_maker::CODE_BLOCK_NOTE) && r.contains("formula"),
        "{r}"
    );
}

/// The climate's blocks can be wired in anyone's flow: a pack that carries
/// one loads, and a wire of the wrong kind is refused by name.
#[test]
fn a_pack_flow_can_wire_the_climate_blocks() {
    let base: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-physics/pack.json")).unwrap();
    let climate: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-climate/pack.json")).unwrap();
    let mut flow = climate["provides"]["flows"][0].clone();
    flow["publishes"] = serde_json::json!([]);
    let load = |mut flow: serde_json::Value| {
        flow["id"] = "local.reuse.climate".into();
        let mut pack = base.clone();
        pack["id"] = "local.reuse".into();
        pack["provides"] = serde_json::json!({ "flows": [flow] });
        let ask = serde_json::json!({ "op": "load_stack", "packs": [base.clone(), climate.clone(), pack] });
        Kernel::new().handle_json(&ask.to_string())
    };
    let r = load(flow.clone());
    assert!(
        r.contains("stack_loaded") && r.contains("local.reuse.climate"),
        "{r}"
    );
    let mut bad = flow;
    bad["wires"][0]["from"] = "in.key".into();
    let r = load(bad);
    assert!(
        r.contains("stack_rejected") && r.contains("text into record"),
        "{r}"
    );
}

fn with_climate() -> Kernel {
    let mut k = Kernel::new();
    let [base, reference, climate] = [
        include_str!("../../../packs/base-physics/pack.json"),
        include_str!("../../../packs/base-reference/pack.json"),
        include_str!("../../../packs/base-climate/pack.json"),
    ];
    let r = k.handle_json(&format!(
        r#"{{"op":"load_stack","packs":[{base},{reference},{climate}]}}"#
    ));
    assert!(r.contains("stack_loaded"), "{}", &r[..r.len().min(400)]);
    k
}
fn ask(k: &mut Kernel, v: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
const FLOW: &str = "sse.base.world-climate";

/// RB7: a flow is given a world and gives numbers back, the same ones the
/// weather reads, and it says so in words when it is given none.
#[test]
fn a_flow_reads_a_worlds_climate_as_numbers() {
    let mut k = with_climate();
    let none = ask(
        &mut k,
        serde_json::json!({"op": "derive", "flow": FLOW, "inputs": {}}),
    );
    assert_eq!(none["code"], "missing_input", "{none}");
    assert!(none["message"].as_str().unwrap().contains("which world"));
    let mut seen = vec![];
    for w in ["Earth", "Mars", "Titan"] {
        let d = ask(
            &mut k,
            serde_json::json!({"op": "derive", "flow": FLOW, "inputs": {}, "world": {"fixture": w}}),
        );
        let mean = d["values"]["climate.world_mean_temperature"]["value"]
            .as_f64()
            .unwrap_or_else(|| panic!("{d}"));
        let r = ask(
            &mut k,
            serde_json::json!({"op": "weather", "want": "climate", "world": w}),
        );
        let c: sse_climate::climate::Climate =
            serde_json::from_value(find(&r, "core")["core"].clone()).unwrap();
        assert_eq!(mean, c.mean_of(&c.t_k), "{w}");
        seen.push(mean);
        let x = ask(
            &mut k,
            serde_json::json!({"op": "explain", "flow": FLOW, "inputs": {}, "world": {"fixture": w},
                "kind": "climate.world_mean_temperature"}),
        );
        assert_eq!(x["type"], "explanation", "{x}");
    }
    assert!(seen[0] > seen[1] && seen[1] > seen[2], "{seen:?}");
}

/// RB6c: the chain that shows how a system forms runs for any generated
/// system, from what that system was formed from, and counts the worlds the
/// kernel made; it says so in words when no system is given.
#[test]
fn a_flow_reads_how_a_system_was_formed() {
    let mut k = Kernel::new();
    let packs: Vec<serde_json::Value> = [
        include_str!("../../../packs/base-physics/pack.json"),
        include_str!("../../../packs/base-reference/pack.json"),
        include_str!("../../../packs/base-formation/pack.json"),
    ]
    .iter()
    .map(|p| serde_json::from_str(p).unwrap())
    .collect();
    let r = ask(
        &mut k,
        serde_json::json!({"op": "load_stack", "packs": packs}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    ask(
        &mut k,
        serde_json::json!({"op": "open_universe", "id": "rb6", "seed": "rb6"}),
    );
    let system = "u:rb6/sys:made";
    let r = ask(
        &mut k,
        serde_json::json!({"op": "adopt", "formation": {"seed": "rb6", "system": system}}),
    );
    assert!(r["events"].is_array(), "{r}");
    let flow = "sse.base.system-formation";
    let none = ask(
        &mut k,
        serde_json::json!({"op": "derive", "flow": flow, "inputs": {}}),
    );
    assert!(
        none["message"].as_str().unwrap().contains("which system"),
        "{none}"
    );
    let d = ask(
        &mut k,
        serde_json::json!({"op": "derive", "flow": flow, "inputs": {}, "world": {"system": system}}),
    );
    let run = &k.universe.as_ref().unwrap().runs[system];
    let said = |kind: &str| {
        d["values"][kind]["value"]
            .as_f64()
            .unwrap_or_else(|| panic!("{d}"))
    };
    assert_eq!(said("formation.world_count"), run.worlds.len() as f64);
    assert_eq!(said("formation.star_count"), run.history.stars.len() as f64);
}

/// The object inside `v` that carries `key` (the answer's climate).
fn find<'a>(v: &'a serde_json::Value, key: &str) -> &'a serde_json::Value {
    fn go<'a>(v: &'a serde_json::Value, key: &str) -> Option<&'a serde_json::Value> {
        if v.get(key).is_some() {
            return Some(v);
        }
        match v {
            serde_json::Value::Object(m) => m.values().find_map(|x| go(x, key)),
            serde_json::Value::Array(a) => a.iter().find_map(|x| go(x, key)),
            _ => None,
        }
    }
    go(v, key).unwrap_or_else(|| panic!("no {key}"))
}

/// The latitude a flow reads at is a setting anyone can draft; the climate
/// blocks themselves stay shut.
#[test]
fn a_draft_moves_the_latitude_and_the_numbers_follow() {
    let mut k = with_climate();
    let r = ask(
        &mut k,
        serde_json::json!({"op": "edit_flow", "flow": FLOW, "inputs": {}, "world": {"fixture": "Earth"},
            "edits": [{"do": "set_param", "node": "place", "param": "latitude", "value": 80.0}]}),
    );
    assert_eq!(r["ok"], true, "{r}");
    let v = r["values"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["kind"] == "climate.latitude_mean_temperature")
        .unwrap();
    assert!(
        v["after"].as_f64().unwrap() < v["before"].as_f64().unwrap() - 20.0,
        "{v}"
    );
    for id in ["sse.climate.energy_balance", "sse.climate.read_latitude"] {
        let f = ask(
            &mut k,
            serde_json::json!({"op": "form_of_block", "block": id}),
        );
        assert!(f.to_string().contains(crate::block_maker::CODE_BLOCK_NOTE));
    }
}

/// A real world of an open universe is given the way the weather reads it:
/// the same body, the same climate, and one that has none is said in words.
#[test]
fn a_flow_reads_a_body_of_the_open_system() {
    let climate: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-climate/pack.json")).unwrap();
    let mut k = crate::sol_tests::open_sol_with(&[climate], &[]);
    let sol = "u:home/sys:sol";
    let mars = crate::kept_tests::address_of(&mut k, "Mars");
    let d = ask(
        &mut k,
        serde_json::json!({"op": "derive", "flow": FLOW, "inputs": {}, "world": {"system": sol, "body": mars}}),
    );
    let r = ask(
        &mut k,
        serde_json::json!({"op": "weather", "want": "climate", "system": sol, "body": mars}),
    );
    let c: sse_climate::climate::Climate =
        serde_json::from_value(find(&r, "core")["core"].clone()).unwrap();
    assert_eq!(
        d["values"]["climate.world_mean_temperature"]["value"].as_f64(),
        Some(c.mean_of(&c.t_k)),
        "{d}"
    );
    let bad = ask(
        &mut k,
        serde_json::json!({"op": "derive", "flow": FLOW, "inputs": {}, "world": {"system": sol, "body": sol}}),
    );
    assert_eq!(bad["type"], "error");
    assert!(
        bad["message"]
            .as_str()
            .unwrap()
            .contains("not a surface body"),
        "{bad}"
    );
}
