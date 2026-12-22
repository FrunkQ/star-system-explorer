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
    let flow: serde_json::Value =
        serde_json::from_str(include_str!("../../sse-climate/flows/world-climate.json")).unwrap();
    let load = |mut flow: serde_json::Value| {
        flow["id"] = "local.reuse.climate".into();
        let mut pack = base.clone();
        pack["id"] = "local.reuse".into();
        pack["provides"] = serde_json::json!({ "flows": [flow] });
        let ask = serde_json::json!({ "op": "load_stack", "packs": [base.clone(), pack] });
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
