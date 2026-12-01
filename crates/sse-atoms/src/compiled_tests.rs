//! Formulas compiled at load give the walk's bits and refusals, for every
//! base formula (equation blocks audit, ruling 3; `sse_formula::compiled`).

use crate::formulas;

/// The worked examples' inputs (SI), then each scaled up and down by powers
/// of ten, with signs flipped and zero, so guards and refusals are crossed.
fn cases(p: &sse_formula::Parsed) -> Vec<Vec<f64>> {
    let mut base: Vec<Vec<f64>> = p
        .cfg
        .examples
        .iter()
        .map(|ex| {
            p.inputs
                .iter()
                .enumerate()
                .map(|(i, n)| ex.get(n).and_then(|v| v.as_f64()).unwrap_or(1.0) * p.in_scales[i])
                .collect()
        })
        .collect();
    if base.is_empty() {
        base.push(vec![1.0; p.inputs.len()]);
    }
    let mut out = vec![];
    for b in &base {
        out.push(b.clone());
        for k in 0..p.inputs.len() {
            for f in [0.0, -1.0, 1e-3, 0.1, 0.5, 2.0, 10.0, 1e3, 1e30, 1e-30] {
                let mut x = b.clone();
                x[k] *= f;
                out.push(x);
            }
        }
        for f in [0.0, -1.0, 1e-6, 1e6] {
            out.push(b.iter().map(|v| v * f).collect());
        }
    }
    out
}

#[test]
fn compiled_matches_the_walk() {
    let mut runs = 0;
    for a in formulas::loaded() {
        let p = a.parsed();
        assert!(
            p.compiled.is_some(),
            "{}: did not compile",
            sse_flow::Atom::decl(a).id
        );
        for x in cases(p) {
            let walk = p.walk_numbers(&x);
            let fast = p.run_numbers(&x);
            match (&walk, &fast) {
                (Ok(w), Ok(f)) => {
                    let wb: Vec<u64> = w.iter().map(|v| v.to_bits()).collect();
                    let fb: Vec<u64> = f.iter().map(|v| v.to_bits()).collect();
                    assert_eq!(wb, fb, "{} at {x:?}", sse_flow::Atom::decl(a).id);
                }
                (Err(w), Err(f)) => assert_eq!(w, f, "{} at {x:?}", sse_flow::Atom::decl(a).id),
                _ => panic!(
                    "{} at {x:?}: walk {walk:?}, compiled {fast:?}",
                    sse_flow::Atom::decl(a).id
                ),
            }
            runs += 1;
        }
    }
    // Absolute, not a ratio: every base formula ran many cases.
    assert!(runs > 5000, "only {runs} cases ran");
}
