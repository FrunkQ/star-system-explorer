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

/// RB6: a block with some inputs fixed gives the bits it gives when handed
/// every input each time, and hands back exactly the runs it would refuse.
#[test]
fn fixed_inputs_give_the_same_bits() {
    use sse_flow::Atom;
    let (mut answered, mut refused) = (0, 0);
    for a in formulas::loaded() {
        let d = a.decl();
        let settings: Vec<f64> = d.params.iter().map(|p| p.default).collect();
        let n = d.inputs.len();
        for case in 0..12_usize {
            let x: Vec<f64> = (0..n)
                .map(|k| ((case * (k + 3) * 7919) % 101) as f64 / 25.0 - 0.6)
                .collect();
            // Each input free alone, then every other one, then none fixed.
            for free in 0..n + 2 {
                let fixed: Vec<Option<f64>> = (0..n)
                    .map(|k| match free.checked_sub(n) {
                        None => k != free,
                        Some(0) => k % 2 == 0,
                        Some(_) => false,
                    })
                    .zip(&x)
                    .map(|(held, v)| held.then_some(*v))
                    .collect();
                let Some(f) = a.fixed(&fixed, &settings) else {
                    continue;
                };
                let mut out = vec![0.0; d.outputs.len()];
                let got = f(&x, &mut out).map(|()| out.iter().map(|v| v.to_bits()).collect());
                let want: Option<Vec<u64>> =
                    (a.eval(&x, &settings).ok()).map(|v| v.iter().map(|v| v.to_bits()).collect());
                assert_eq!(got, want, "{} at {x:?}, {free} free", d.id);
                answered += usize::from(got.is_some());
                refused += usize::from(got.is_none());
            }
        }
    }
    assert!(answered > 5000 && refused > 500, "{answered}, {refused}");
}

/// A block asked often has its settings and constants folded in: it gives the
/// bits and the refusals it gave before, and other settings still count.
#[test]
fn asked_often_gives_the_same_bits() {
    use sse_flow::Atom;
    let (mut runs, mut moved) = (0, 0);
    for a in formulas::loaded() {
        let d = a.decl();
        let settings: Vec<f64> = d.params.iter().map(|p| p.default).collect();
        let other: Vec<f64> = settings.iter().map(|v| v * 1.0625).collect();
        let bits = |v: Vec<f64>| v.iter().map(|v| v.to_bits()).collect::<Vec<_>>();
        // The walk never folds: every letter handed over, no step kept.
        let walk = |x: &[f64], s: &[f64]| {
            let fixed: Vec<Option<f64>> = vec![None; x.len()];
            let mut out = vec![0.0; d.outputs.len()];
            let f = a.fixed(&fixed, s)?;
            f(x, &mut out).map(|()| bits(out))
        };
        let at = |case: usize| -> Vec<f64> {
            let one = |k: usize| ((case * (k + 3) * 7919) % 101) as f64 / 25.0 - 0.6;
            (0..d.inputs.len()).map(one).collect()
        };
        for case in 0..150 {
            let x = at(case);
            let (one, two) = (a.eval(&x, &settings), a.eval(&x, &other));
            assert_eq!(one.clone().ok().map(bits), walk(&x, &settings), "{}", d.id);
            assert_eq!(two.clone().ok().map(bits), walk(&x, &other), "{}", d.id);
            moved += usize::from(one != two);
            runs += 1;
        }
    }
    assert!(runs > 50_000 && moved > 5_000, "{runs} runs, {moved} moved");
}

/// RB8: a formula asked at many places at once gives each place the bits it
/// gives when asked there alone, and the first refusal in the same words.
#[test]
fn many_matches_one_at_a_time() {
    use sse_flow::Atom;
    let (mut lists, mut built, mut sides) = (0, 0, 0);
    for a in formulas::loaded() {
        let d = a.decl();
        let settings: Vec<f64> = d.params.iter().map(|p| p.default).collect();
        let many = sse_formula::many::Many::new(a.parsed(), 0);
        built += usize::from(many.is_some());
        // Blocks with a choice, asked by a tile's loop: places on both sides
        // of it are answered in one go, never handed back.
        if d.id == "sse.surface.crater_lee" || d.id == "sse.surface.crater_sand_trap" {
            let mut out = [0.0; 100];
            let done = many
                .expect("a choice builds")
                .run(&mut out, 0, |k, from, column| {
                    let letter = a.parsed().inputs[k].as_str();
                    for (i, x) in column.iter_mut().enumerate() {
                        *x = match letter {
                            "x" => 0.05 * (from + i) as f64 - 2.0,
                            "y" => 0.3,
                            _ => 1.0,
                        };
                    }
                });
            assert!(done.is_some(), "{}", d.id);
            let taken = out.iter().filter(|o| **o != out[0]).count();
            assert!((20..80).contains(&taken), "{} {out:?}", d.id);
            sides += 1;
        }
        // Every place near one, then lists that cross guards and refusals.
        for (spread, alone) in [(0.01, false), (3.0, false), (0.01, true), (3.0, true)] {
            let n = 150;
            let columns: Vec<Vec<f64>> = (0..d.inputs.len())
                .map(|k| {
                    let at = |i: usize| ((i * (k + 3) * 7919) % 101) as f64 / 101.0 - 0.3;
                    (0..n).map(|i| 1.0 + spread * at(i)).collect()
                })
                .collect();
            let mut inputs: Vec<&[f64]> = columns.iter().map(|c| c.as_slice()).collect();
            // One number for all, for the last input and then for every other.
            let last = inputs.len().saturating_sub(1);
            for (k, l) in inputs.iter_mut().enumerate() {
                if k == last || (alone && k % 2 == 1) {
                    *l = &l[..1];
                }
            }
            let mut out = vec![0.0; n];
            let many = a.eval_many(&inputs, &settings, &mut out);
            let one: Result<Vec<u64>, _> = (0..n)
                .map(|i| {
                    let x: Vec<f64> = inputs.iter().map(|l| *l.get(i).unwrap_or(&l[0])).collect();
                    a.eval(&x, &settings).map(|v| v[0].to_bits())
                })
                .collect();
            let many = many.map(|()| out.iter().map(|v| v.to_bits()).collect::<Vec<_>>());
            assert_eq!(many, one, "{} spread {spread}", d.id);
            lists += 1;
        }
    }
    assert!(lists > 1600 && built > 100, "{lists} lists, {built} built");
    assert_eq!(sides, 2);
}
