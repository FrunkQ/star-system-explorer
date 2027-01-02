//! RB1: the repeat box gives the bits of the hand-written loop it replaces,
//! for each feed and each shape (cells, settle, march), follows an edit to
//! its law, and refuses a document that does not fit its law or its grid.

use super::*;
use crate::repeat::{Fields, Grid, Over, Repeats};
use sse_core::math as m;

fn base() -> PackManifest {
    let path = format!(
        "{}/../../packs/base-physics/pack.json",
        env!("CARGO_MANIFEST_DIR")
    );
    PackManifest::from_json(&std::fs::read_to_string(&path).unwrap()).expect("pack")
}

fn port(letter: &str, kind: &str, unit: &str) -> serde_json::Value {
    serde_json::json!({ "kind": kind, "unit": unit, "name": letter })
}

fn atom(
    id: &str,
    formula: &str,
    example: serde_json::Value,
    ins: &[(&str, &str, &str, &str)],
    outs: &[(&str, &str, &str, &str)],
) -> serde_json::Value {
    let mut ein = serde_json::Map::new();
    let mut eout = serde_json::Map::new();
    for (_, l, k, u) in ins {
        ein.insert((*l).into(), port(l, k, u));
    }
    for (_, l, k, u) in outs {
        eout.insert((*l).into(), port(l, k, u));
    }
    serde_json::json!({
        "id": id, "version": "1.0.0", "cost": "trivial",
        "inputs": ins.iter().map(|(p, l, _, _)| serde_json::json!({"port": p, "letter": l})).collect::<Vec<_>>(),
        "outputs": outs.iter().map(|(p, l, _, _)| serde_json::json!({"port": p, "letter": l})).collect::<Vec<_>>(),
        "references": ["a test law"],
        "shown": formula,
        "equation": {
            "name": "A test law for the repeat box", "formula": formula, "inputs": ein, "outputs": eout,
            "source": { "text": "a test law", "url": "https://example.org/test-law", "where": "eq. 1" },
            "explain": { "curious": "a test law", "science": "a test law" },
            "examples": [example]
        }
    })
}

const K: &str = "planet.equilibrium_temperature";
const SHARE: &str = "planet.bond_albedo";

/// The base pack with a test pack of laws on top (the base carries its
/// formulas inline, so the stack keeps them).
fn packs() -> [sse_pack::PackManifest; 2] {
    let laws = serde_json::json!({
        "format": "sse.formulas/1", "family": "test.repeat", "about": "repeat box tests",
        "atoms": [
            // Relax toward the air: T = (L A + N) / (L + 1), N the neighbours' weighted sum.
            atom("test.repeat.relax", "T = (L * A + N) / (L + 1)",
                serde_json::json!({"A": 250.0, "N": 260.0, "L": 1.0, "T": 255.0}),
                &[("air", "A", K, "K"), ("around", "N", K, "K"), ("rate", "L", SHARE, "1")],
                &[("t", "T", K, "K")]),
            // A march: keep a share k of what arrives, drop the rest here.
            atom("test.repeat.drop", "Q = q * k\nD = q - Q",
                serde_json::json!({"q": 100.0, "k": 0.5, "Q": 50.0, "D": 50.0}),
                &[("arriving", "q", K, "K"), ("keep", "k", SHARE, "1")],
                &[("leaving", "Q", K, "K"), ("dropped", "D", K, "K")]),
            // The cell's value against a gathered one, and a seed.
            atom("test.repeat.versus", "D = A - G\nU = u",
                serde_json::json!({"A": 210.0, "G": 200.0, "u": 0.5, "D": 10.0, "U": 0.5}),
                &[("here", "A", K, "K"), ("basin", "G", K, "K"), ("u", "u", SHARE, "1")],
                &[("over", "D", K, "K"), ("draw", "U", SHARE, "1")]),
        ]
    });
    let mut tp = base();
    tp.id = "test.repeat".into();
    tp.version = "0.1.0".into();
    tp.provides = sse_pack::Provides::default();
    tp.replaces.clear();
    tp.requires.clear();
    tp.provides.formulas = vec![serde_json::from_value(laws).unwrap()];
    [base(), tp]
}

fn physics() -> Arc<Physics> {
    let packs = packs();
    let resolved = sse_pack::resolve(&packs, "0.1.0").expect("resolves");
    Arc::new(Physics::build(
        &packs,
        Some(&resolved),
        Arc::new(Reference::default()),
        Arc::new(BTreeMap::new()),
    ))
}

fn doc(j: serde_json::Value) -> RepeatDoc {
    serde_json::from_value(j).expect("repeat doc")
}

/// A ring of `n` cells, each with its two neighbours at half weight.
fn ring(n: usize) -> Grid {
    let mut g = Grid {
        cells: n,
        ..Grid::default()
    };
    g.neighbours.insert(
        "ring".into(),
        (0..n)
            .map(|i| vec![((i + n - 1) % n, 0.5), ((i + 1) % n, 0.5)])
            .collect(),
    );
    g
}

fn air(n: usize) -> Vec<f64> {
    (0..n)
        .map(|i| 250.0 + 40.0 * m::sin(i as f64 * 0.7))
        .collect()
}

fn bits(v: &[f64]) -> Vec<u64> {
    v.iter().map(|x| x.to_bits()).collect()
}

#[test]
fn a_settle_gives_the_hand_written_gauss_seidel_sweep() {
    let p = physics();
    with(&p, p.constants(), || {
        let n = 24;
        let rep = Repeat::new(doc(serde_json::json!({
            "id": "test.repeat.field", "law": "test.repeat.relax", "over": "cells",
            "until": { "settled": "t", "within": 1e-9, "most_rounds": 500 },
            "inputs": { "air": { "each": "air" }, "around": { "neighbours": { "of": "t", "rule": "ring" } },
                        "rate": { "whole": "rate" } },
            "outputs": { "t": "t" } })))
        .unwrap();
        let mut f = Fields::default();
        f.fields.insert("air".into(), air(n));
        f.fields.insert("t".into(), vec![200.0; n]);
        f.wholes.insert("rate".into(), 0.3);
        let out = rep.run(&ring(n), &mut f).unwrap();
        assert!(out.settled && out.rounds > 5 && out.rounds < 500, "{out:?}");

        // The loop as a builder would have written it in Rust, with the law run by hand.
        let law = law("test.repeat.relax").unwrap();
        let a = air(n);
        let mut t = vec![200.0; n];
        let mut rounds = 0;
        loop {
            let before = t.clone();
            for i in 0..n {
                let around = 0.5 * t[(i + n - 1) % n] + 0.5 * t[(i + 1) % n];
                t[i] = law.run1(&[a[i], around, 0.3]).unwrap();
            }
            rounds += 1;
            let change = t
                .iter()
                .zip(&before)
                .fold(0.0_f64, |m, (x, y)| m.max((x - y).abs()));
            if change <= 1e-9 || rounds == 500 {
                break;
            }
        }
        assert_eq!(out.rounds, rounds);
        assert_eq!(bits(f.field("t").unwrap()), bits(&t));
    });
}

#[test]
fn a_settle_that_runs_out_of_rounds_says_so() {
    let p = physics();
    with(&p, p.constants(), || {
        let n = 12;
        let rep = Repeat::new(doc(serde_json::json!({
            "id": "test.repeat.short", "law": "test.repeat.relax", "over": "cells",
            "until": { "settled": "t", "within": 0.0, "most_rounds": 3 },
            "inputs": { "air": { "each": "air" }, "around": { "neighbours": { "of": "t", "rule": "ring" } },
                        "rate": { "whole": "rate" } },
            "outputs": { "t": "t" } })))
        .unwrap();
        let mut f = Fields::default();
        f.fields.insert("air".into(), air(n));
        f.wholes.insert("rate".into(), 0.3);
        let out = rep.run(&ring(n), &mut f).unwrap();
        assert_eq!((out.rounds, out.settled), (3, false));
        assert!(out.last_change > 0.0);
    });
}

#[test]
fn a_march_carries_its_state_and_writes_each_step() {
    let p = physics();
    with(&p, p.constants(), || {
        // Two paths, one the other way round, over six cells.
        let mut g = Grid {
            cells: 6,
            ..Grid::default()
        };
        g.orders
            .insert("downwind".into(), vec![vec![0, 1, 2], vec![5, 4, 3]]);
        let rep = Repeat::new(doc(serde_json::json!({
            "id": "test.repeat.rain", "law": "test.repeat.drop", "over": { "march": "downwind" },
            "inputs": { "arriving": { "carried": { "from": "leaving", "start": "q0" } },
                        "keep": { "each": "keep" } },
            "outputs": { "dropped": "rain" } })))
        .unwrap();
        let keep = vec![0.9, 0.5, 0.25, 0.8, 0.6, 0.4];
        let mut f = Fields::default();
        f.fields.insert("keep".into(), keep.clone());
        f.wholes.insert("q0".into(), 100.0);
        let out = rep.run(&g, &mut f).unwrap();
        assert_eq!((out.rounds, out.settled), (1, true));

        let law = law("test.repeat.drop").unwrap();
        let mut rain = vec![0.0; 6];
        for path in [[0usize, 1, 2], [5, 4, 3]] {
            let mut q = 100.0;
            for c in path {
                let o = law.run_vec(&[q, keep[c]]).unwrap();
                rain[c] = o[1];
                q = o[0];
            }
        }
        assert_eq!(bits(f.field("rain").unwrap()), bits(&rain));
        assert!(
            f.field("leaving").is_none(),
            "only named outputs are written"
        );
    });
}

#[test]
fn gathers_and_seeds_are_worked_out_by_the_plumbing() {
    let p = physics();
    with(&p, p.constants(), || {
        let n = 8;
        let mut g = Grid {
            cells: n,
            ..Grid::default()
        };
        g.sets.insert("basin".into(), vec![0, 0, 0, 1, 1, 1, 1, 2]);
        g.visit = (0..n).rev().collect();
        let mk = |op: &str| {
            Repeat::new(doc(serde_json::json!({
                "id": "test.repeat.versus", "law": "test.repeat.versus", "over": "cells",
                "inputs": { "here": { "each": "t" }, "basin": { "gather": { "op": op, "of": "t", "set": "basin" } },
                            "u": { "seed": 4 } },
                "outputs": { "over": "over", "draw": "u" } })))
            .unwrap()
        };
        let t: Vec<f64> = (0..n).map(|i| 200.0 + (i * i) as f64).collect();
        let sets = [0usize, 0, 0, 1, 1, 1, 1, 2];
        // Each set's value worked out by hand, in cell order.
        let by_hand = |op: &str| -> Vec<f64> {
            (0..3)
                .map(|k| {
                    let v: Vec<f64> = (0..n).filter(|i| sets[*i] == k).map(|i| t[i]).collect();
                    match op {
                        "sum" => v.iter().fold(0.0, |a, x| a + x),
                        "mean" => v.iter().fold(0.0, |a, x| a + x) / v.len() as f64,
                        "min" => v.iter().fold(f64::INFINITY, |a, x| a.min(*x)),
                        _ => v.iter().fold(f64::NEG_INFINITY, |a, x| a.max(*x)),
                    }
                })
                .collect()
        };
        assert_eq!(by_hand("sum"), vec![605.0, 886.0, 249.0]);
        for op in ["mean", "sum", "min", "max"] {
            let want = by_hand(op);
            let mut f = Fields {
                seed: 7,
                ..Fields::default()
            };
            f.fields.insert("t".into(), t.clone());
            mk(op).run(&g, &mut f).unwrap();
            let got = f.field("over").unwrap();
            for i in 0..n {
                assert_eq!(
                    got[i].to_bits(),
                    (t[i] - want[sets[i]]).to_bits(),
                    "{op} at {i}"
                );
            }
            let u = f.field("u").unwrap().to_vec();
            assert!(u.iter().all(|x| (0.0..1.0).contains(x)));
            let mut again = Fields {
                seed: 7,
                ..Fields::default()
            };
            again.fields.insert("t".into(), t.clone());
            mk(op).run(&g, &mut again).unwrap();
            assert_eq!(
                bits(&u),
                bits(again.field("u").unwrap()),
                "a seed gives the same draws"
            );
            let mut other = Fields {
                seed: 8,
                ..Fields::default()
            };
            other.fields.insert("t".into(), t.clone());
            mk(op).run(&g, &mut other).unwrap();
            assert_ne!(
                bits(&u),
                bits(other.field("u").unwrap()),
                "another seed, other draws"
            );
        }
    });
}

#[test]
fn a_repeat_follows_an_edit_to_its_law() {
    // The relax law replaced by a GM's working: the same contract, another
    // law (here, the plain mean of the neighbours, ignoring the air).
    let shipped = physics();
    let mut packs = packs();
    let top = packs.last_mut().unwrap();
    let mut laws: serde_json::Value = serde_json::to_value(&top.provides.formulas[0]).unwrap();
    laws["atoms"][0]["equation"]["formula"] = serde_json::json!("T = (0 * L * A + N)");
    laws["atoms"][0]["equation"]["examples"] =
        serde_json::json!([{"A": 250.0, "N": 260.0, "L": 1.0, "T": 260.0}]);
    top.provides.formulas = vec![serde_json::from_value(laws).unwrap()];
    let resolved = sse_pack::resolve(&packs, "0.1.0").expect("resolves");
    let edited = Arc::new(Physics::build(
        &packs,
        Some(&resolved),
        Arc::new(Reference::default()),
        Arc::new(BTreeMap::new()),
    ));
    let run_on = |p: &Arc<Physics>| {
        with(p, p.constants(), || {
            let rep = Repeat::new(doc(serde_json::json!({
                "id": "test.repeat.once", "law": "test.repeat.relax", "over": "cells",
                "inputs": { "air": { "each": "air" }, "around": { "neighbours": { "of": "t", "rule": "ring" } },
                            "rate": { "whole": "rate" } },
                "outputs": { "t": "t" } })))
            .unwrap();
            let mut f = Fields::default();
            f.fields.insert("air".into(), air(6));
            f.fields.insert("t".into(), vec![300.0; 6]);
            f.wholes.insert("rate".into(), 0.3);
            rep.run(&ring(6), &mut f).unwrap();
            f.field("t").unwrap().to_vec()
        })
    };
    let a = run_on(&shipped);
    let b = run_on(&edited);
    assert_ne!(bits(&a), bits(&b), "the edit reaches every cell");
    assert!(
        b.iter().all(|x| *x == 300.0),
        "the edited law is the neighbours' mean: {b:?}"
    );
}

#[test]
fn a_repeat_refuses_what_does_not_fit() {
    let p = physics();
    with(&p, p.constants(), || {
        let ok = serde_json::json!({
            "id": "test.repeat.x", "law": "test.repeat.relax", "over": "cells",
            "inputs": { "air": { "each": "air" }, "around": { "neighbours": { "of": "t", "rule": "ring" } },
                        "rate": { "whole": "rate" } },
            "outputs": { "t": "t" } });
        assert!(Repeat::new(doc(ok.clone())).is_ok());
        let refused = |change: &dyn Fn(&mut serde_json::Value), says: &str| {
            let mut j = ok.clone();
            change(&mut j);
            let e = Repeat::new(doc(j)).unwrap_err();
            assert!(e.contains(says), "{e}");
        };
        refused(&|j| j["law"] = "test.no.law".into(), "no block");
        refused(
            &|j| {
                j["inputs"].as_object_mut().unwrap().remove("rate");
            },
            "rate has no feed",
        );
        refused(
            &|j| j["inputs"]["extra"] = serde_json::json!({ "whole": "x" }),
            "does not take",
        );
        refused(
            &|j| j["outputs"] = serde_json::json!({ "warmth": "t" }),
            "does not give",
        );
        refused(
            &|j| {
                j["inputs"]["rate"] =
                    serde_json::json!({ "carried": { "from": "t", "start": "x" } })
            },
            "only a march",
        );
        refused(
            &|j| {
                j["until"] =
                    serde_json::json!({ "settled": "air", "within": 0.1, "most_rounds": 9 })
            },
            "never writes",
        );

        // At run time: names the grid or the fields do not have.
        let rep = Repeat::new(doc(ok.clone())).unwrap();
        let mut f = Fields::default();
        f.fields.insert("air".into(), air(4));
        f.wholes.insert("rate".into(), 0.3);
        let e = rep
            .run(
                &Grid {
                    cells: 4,
                    ..Grid::default()
                },
                &mut f,
            )
            .unwrap_err();
        assert!(e.contains("no neighbour rule ring"), "{e}");
        let e = rep.run(&ring(5), &mut f).unwrap_err();
        assert!(e.contains("holds 4 values for 5 cells"), "{e}");
        f.wholes.clear();
        let e = rep.run(&ring(4), &mut f).unwrap_err();
        assert!(e.contains("no value rate"), "{e}");
    });
}

#[test]
fn repeats_are_read_from_the_stack_by_id() {
    let mut a = base();
    a.id = "test.a".into();
    a.provides = sse_pack::Provides::default();
    let one = serde_json::json!([{
        "id": "test.r", "law": "test.repeat.relax", "over": "cells",
        "inputs": {}, "outputs": { "t": "t" } }]);
    a.provides
        .other
        .insert(repeat::KEY.into(), serde_json::from_value(one).unwrap());
    let mut b = a.clone();
    b.id = "test.b".into();
    let two = serde_json::json!([{
        "id": "test.r", "law": "test.repeat.relax", "over": { "march": "down" },
        "inputs": {}, "outputs": { "t": "t" } }]);
    b.provides
        .other
        .insert(repeat::KEY.into(), serde_json::from_value(two).unwrap());
    let r = <Repeats as crate::Settings>::from_stack(&[a, b]).unwrap();
    assert_eq!(
        r.0["test.r"].over,
        Over::March("down".into()),
        "the later pack's wins"
    );
    assert!(repeat("test.none").is_err());
}
