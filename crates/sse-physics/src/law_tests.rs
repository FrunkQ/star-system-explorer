//! RB0: a held law runs as the door does, bit for bit, and follows an edit.

use super::*;

fn base() -> PackManifest {
    let path = format!(
        "{}/../../packs/base-physics/pack.json",
        env!("CARGO_MANIFEST_DIR")
    );
    PackManifest::from_json(&std::fs::read_to_string(&path).unwrap()).expect("pack")
}

fn fixture() -> PackManifest {
    let path = format!(
        "{}/../../tests/fixtures/packs/block-edit-wind-and-heat.json",
        env!("CARGO_MANIFEST_DIR")
    );
    PackManifest::from_json(&std::fs::read_to_string(&path).unwrap()).expect("fixture")
}

/// A spread of inputs in each port's range (or about one where none is
/// given), the same every run.
fn inputs(d: &sse_flow::AtomDecl, k: usize) -> Vec<f64> {
    d.inputs
        .iter()
        .enumerate()
        .map(|(i, p)| {
            let t = ((k * 7 + i * 3) % 11) as f64 / 10.0;
            match p.valid {
                Some((a, b)) if a.is_finite() && b.is_finite() => a + (b - a) * t,
                Some((a, _)) if a.is_finite() && a > 0.0 => a * (1.0 + 4.0 * t),
                _ => 0.1 + 2.0 * t,
            }
        })
        .collect()
}

#[test]
fn a_held_law_gives_the_doors_bits_for_every_block() {
    let blocks = &in_force().blocks;
    let mut ran = 0;
    for (id, a) in blocks.iter() {
        let d = a.decl();
        if d.inputs.iter().any(|p| p.shape.is_some()) || d.outputs.iter().any(|p| p.shape.is_some())
        {
            continue; // lists and typed values are not held laws
        }
        let held = law(id).expect("held");
        assert_eq!(
            (held.inputs(), held.outputs()),
            (d.inputs.len(), d.outputs.len())
        );
        for k in 0..6 {
            let x = inputs(d, k);
            let door = run(id, &x);
            let mine = held.run_vec(&x);
            match (&door, &mine) {
                (Ok(a), Ok(b)) => {
                    let (a, b): (Vec<u64>, Vec<u64>) = (
                        a.iter().map(|v| v.to_bits()).collect(),
                        b.iter().map(|v| v.to_bits()).collect(),
                    );
                    assert_eq!(a, b, "{id} at {x:?}");
                    if !b.is_empty() {
                        assert_eq!(held.run1(&x).unwrap().to_bits(), b[0], "{id} run1");
                    }
                    ran += 1;
                }
                (Err(_), Err(_)) => {}
                _ => panic!("{id} at {x:?}: door {door:?}, held {mine:?}"),
            }
        }
    }
    assert!(ran > 500, "only {ran} runs compared");
}

#[test]
fn a_held_law_refuses_the_wrong_count_and_a_missing_block() {
    assert!(law("sse.no.such_block").is_err());
    let held = law("sse.climate.equilibrium_temperature").unwrap();
    assert!(held.run_into(&[1361.0], &mut [0.0]).is_err());
    let mut room = [0.0; 3];
    assert!(held.run_into(&[1361.0, 0.3], &mut room).is_err());
}

#[test]
fn a_held_law_follows_an_edit_in_force() {
    let packs = [base(), fixture()];
    let resolved = sse_pack::resolve(&packs, "0.1.0").expect("resolves");
    let p = Arc::new(Physics::build(
        &packs,
        Some(&resolved),
        Arc::new(Reference::default()),
        Arc::new(BTreeMap::new()),
    ));
    const WIND: &str = "sse.light.stellar_wind";
    let x = [1.495978707e11];
    let outside = law(WIND).unwrap().run_vec(&x).unwrap();
    let inside = with(&p, p.constants(), || {
        law(WIND).unwrap().run_vec(&x).unwrap()
    });
    let door = with(&p, p.constants(), || run(WIND, &x).unwrap());
    assert_ne!(outside, inside, "the fixture's edit reaches a held law");
    assert_eq!(inside, door);
}
