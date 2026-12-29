//! KR5: the bump index changes no bit of the sketch.

use super::*;
use crate::scenario::{fixtures, settings};

/// Directions that probe the index hardest: cell corners and edges on every
/// face (nudged either side by an ulp-sized step), the axes, and a spread of
/// keyed directions.
fn probes() -> Vec<[f64; 3]> {
    let mut out = vec![];
    let n = INDEX_N;
    for face in 0..6 {
        for i in 0..=n {
            for j in 0..=n {
                let t = |k: usize| -1.0 + 2.0 * k as f64 / n as f64;
                for (da, db) in [(0.0, 0.0), (1e-15, -1e-15), (-1e-15, 1e-15), (0.03, 0.05)] {
                    let a = (t(i) + da).clamp(-1.0, 1.0);
                    let b = (t(j) + db).clamp(-1.0, 1.0);
                    out.push(index_dir(face, a, b));
                }
            }
        }
    }
    let d = Draws::new(
        Seed::from_text("kr5.probes.v1"),
        sse_core::address::Address::universe("kr5").expect("valid"),
        Stream::new("kr5.probes.v1").expect("valid"),
    );
    for i in 0..20_000 {
        out.push(unit_vec(&d, i));
    }
    out
}

#[test]
fn the_bump_index_changes_no_bit() {
    let s = settings();
    let seed = Seed::from_text("sse4-surface-tests");
    let pts = probes();
    let mut skipped = 0usize;
    let mut total = 0usize;
    for f in fixtures() {
        let e = crate::envelope(&s, &f.body);
        let model = SketchModel::new(&s, &e, &e.regime_now, &seed);
        for v in &pts {
            let cell = index_cell(*v);
            for o in 0..2 {
                let all = field(&model.blobs[o + 1], *v);
                let idx = model.index.of(cell, o);
                let near = field_of(&model.blobs[o + 1], idx, *v);
                assert_eq!(
                    all.to_bits(),
                    near.to_bits(),
                    "{} octave {} at {v:?}: {all} vs {near}",
                    f.body.label,
                    o + 1
                );
                skipped += model.blobs[o + 1].len() - idx.len();
                total += model.blobs[o + 1].len();
            }
        }
    }
    // It must also do its job: most fine bumps are left out of most samples.
    assert!(skipped * 2 > total, "index skips {skipped} of {total}");
}

/// The quick sketch and the cloud deck count a giant's bands by one law:
/// Jupiter's in ten hours, and more on a giant that turns faster.
#[test]
fn the_sketch_counts_a_giants_bands_as_its_deck_does() {
    let s = settings();
    let f = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Jupiter")
        .unwrap();
    let e = crate::envelope(&s, &f.body);
    let seed = Seed::from_text("sse4-surface-tests");
    let note = crate::sketch::sketch(&s, &e, &seed, SurveyState::Scanned).note;
    let usual = crate::regimes::giant_jets(&s, e.reference_radius_m, None, false).1;
    assert!((8..20).contains(&usual), "{usual}");
    assert!(note.starts_with(&format!("{usual} cloud bands")), "{note}");
    let fast = crate::regimes::giant_jets(&s, e.reference_radius_m, Some(2.0), false).1;
    assert!(fast > usual, "{fast} at two hours, {usual} usually");
}
