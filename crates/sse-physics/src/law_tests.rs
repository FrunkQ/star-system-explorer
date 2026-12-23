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

/// RB8: a code block that loops over a formula block runs it as the universe
/// has it, so an edit to the formula reaches the loop's answer.
#[test]
fn a_looping_code_block_follows_an_edit_to_the_block_it_runs() {
    let run = |id: &str, x: &[f64]| crate::run(id, x).unwrap()[0];
    // Earth's mantle: 4e24 kg under 6.371e6 m, solar potassium and r-process.
    let life = || {
        run(
            "sse.heat.active_geology_lifetime",
            &[1.0, 1.0, 4.0e24, 6.371e6],
        )
    };
    // A 1,700 K mantle under a 50 km lid, down to 300 km (Hirschmann's solidus).
    let melt = || {
        let x = [
            1700.0, 5e4, 3e5, 3300.0, 9.8, 3e-5, 1200.0, 4e5, -5.1e-18, 1.329e-7, 1358.85, -2e-18,
            4.5e-8, 2053.15, 0.0,
        ];
        run("sse.melt.zone", &x)
    };
    let (was_life, was_melt) = (life(), melt());
    assert!(was_melt > 0.0, "the test's mantle melts");
    let edited = crate::probe::scaled("sse.heat.radiogenic_heating", 1.5, life);
    assert!(
        edited > was_life,
        "more heat, longer life: {was_life} {edited}"
    );
    let edited = crate::probe::scaled("sse.melt.fraction", 0.5, melt);
    assert!(
        (edited / was_melt - 0.5).abs() < 1e-12,
        "half the melt at each depth is half the mean: {was_melt} {edited}"
    );
}
