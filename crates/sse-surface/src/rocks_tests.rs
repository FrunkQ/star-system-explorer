//! The kernel's rock is the renderer's rock.

use crate::place_hash::fnv1a32;
use crate::rocks::{rock_of_cell, RockCell, RockGround};

/// The vectors pinned in `packages/renderer/test/ground-rocks.test.ts`
/// ("pinned vectors of the rock draw"): if one side moves, one test fails.
#[test]
fn the_rock_draw_matches_the_renderers_vectors() {
    let g = RockGround {
        share: 0.3,
        max_m: 2.0,
        roundness: 0.5,
    };
    let seed = fnv1a32("sol/mars");
    let want = [
        (
            0.075987819831,
            0.077383327618,
            0.033042828529,
            -0.970142500145,
            0.242535625036,
            2,
            11,
        ),
        (
            0.074589244525,
            0.082541262092,
            0.034512093804,
            0.0,
            1.0,
            6,
            3,
        ),
        (
            0.068240928650,
            0.070310676698,
            0.029154337369,
            -0.242535625036,
            0.970142500145,
            2,
            11,
        ),
    ];
    for (n, w) in want.iter().enumerate() {
        let r = rock_of_cell(seed, 2, 14, 123450 + n as i64, -789, 0.4, &g).expect("a rock");
        for (got, want) in [
            (r.d_m, w.0),
            (r.a_m, w.1),
            (r.h_m, w.2),
            (r.cos, w.3),
            (r.sin, w.4),
        ] {
            assert!((got - want).abs() < 1e-11, "cell {n}: {got} is not {want}");
        }
        assert_eq!((r.power, r.shape), (w.5, w.6), "cell {n}");
        assert!((r.a_m * r.b_m - r.d_m * r.d_m).abs() < 1e-12);
    }
    let none = RockGround { share: 0.0, ..g };
    assert_eq!(rock_of_cell(seed, 2, 14, 123450, -789, 0.4, &none), None);
}

#[test]
fn a_rock_key_names_one_cell_and_the_sample_under_it() {
    // Floor tiles at level 3, 256 samples a side: samples are level 11, so
    // level 13 is class 2, four cells a sample.
    let c = RockCell::of([1, 13, 4 * 300 + 1, 4 * 20], 3, 256).expect("a cell");
    assert_eq!((c.class, c.tile.x, c.tile.y), (2, 1, 0));
    assert_eq!(c.sample, 20 * 256 + (300 - 256));
    // Two cells on the middle is nearer the next sample, but this cell looks
    // two back and one up (the renderer's test pins the same: cellAside).
    let next = RockCell::of([1, 13, 4 * 300 + 2, 4 * 20], 3, 256).expect("a cell");
    assert_eq!(next.sample, 20 * 256 + (300 - 256));
    // Between two samples' middles the cells turn evenly from one to the other.
    let level = 11 + 6;
    let at = |i: u32| {
        (0..400u32)
            .filter(|j| {
                let c = RockCell::of([1, level, i, 9000 + j], 3, 256).expect("a cell");
                c.sample as u32 % 256 == 301 - 256
            })
            .count() as f64
            / 400.0
    };
    let shares = [at(64 * 300), at(64 * 300 + 32), at(64 * 301)];
    assert!(shares[0] < 0.03 && shares[2] > 0.97, "{shares:?}");
    assert!((shares[1] - 0.5).abs() < 0.08, "{shares:?}");
    for bad in [
        [6, 13, 0, 0],
        [1, 10, 0, 0],
        [1, 13, 1 << 13, 0],
        [1, 40, 0, 0],
        [1, 60, 0, 0],
    ] {
        assert_eq!(RockCell::of(bad, 3, 256), None, "{bad:?}");
    }
}
