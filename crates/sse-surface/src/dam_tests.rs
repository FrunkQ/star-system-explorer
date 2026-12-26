use super::*;

/// A straight valley falling north at `fall`, its sides climbing at `side`.
fn valley(fall: f64, side: f64) -> impl FnMut([f64; 2]) -> f64 {
    move |p| 500.0 - fall * p[1] + side * (p[0].abs() - 40.0).max(0.0)
}

#[test]
fn the_shortest_wall_stands_square_across_the_valley() {
    let mut g = valley(0.002, 0.5);
    let w = shortest(&mut g, [0.0, 0.0], 560.0, 2000.0).expect("fits");
    // 60 m up sides of 1 in 2: 120 m past each edge of an 80 m floor.
    assert!((w.length_m - 320.0).abs() < 8.0, "{w:?}");
    assert!((w.ends[0][1] - w.ends[1][1]).abs() < 40.0, "{w:?}");
    assert!(
        shortest(&mut g, [0.0, 0.0], 560.0, 300.0).is_none(),
        "too long"
    );
}

#[test]
fn a_lake_stands_under_the_wall_top_and_backs_up_the_valley() {
    let mut g = valley(0.01, 0.5);
    let line = [[-160.0, 0.0], [160.0, 0.0]];
    let l = lake(&mut g, &line, 560.0, 5.0).expect("holds");
    assert!(!l.spills && !l.runs_on, "{l:?}");
    assert_eq!(l.level_m, 555.0);
    assert!((l.foot_m - 500.0).abs() < 1.0);
    // 55 m of water backs up 55 m / 0.01, upstream (south) of the wall.
    assert!((l.reaches_m - 5500.0).abs() < 100.0, "{}", l.reaches_m);
    assert!(l.rows.iter().all(|r| r[0] < 0));
    // The wedge: the cross-section at depth y is 80 y + 2 y^2, summed upstream.
    let y = 55.0f64;
    let want = (40.0 * y * y + 2.0 * y * y * y / 3.0) / 0.01;
    assert!(
        (l.volume_m3 / want - 1.0).abs() < 0.05,
        "{} {want}",
        l.volume_m3
    );
}

#[test]
fn a_gap_in_the_side_sets_the_level_lower() {
    // A notch through the side at 525 m, 800 m upstream, to lower ground.
    let mut v = valley(0.01, 0.5);
    let mut g = |p: [f64; 2]| {
        let h = v(p);
        if (p[1] + 800.0).abs() < 60.0 && p[0] > 0.0 {
            if p[0] > 700.0 {
                400.0
            } else {
                h.min(525.0)
            }
        } else {
            h
        }
    };
    let l = lake(&mut g, &[[-160.0, 0.0], [160.0, 0.0]], 560.0, 5.0).expect("holds");
    assert!(l.spills, "{l:?}");
    assert!((l.level_m - 525.0).abs() < 1.0, "{}", l.level_m);
    assert!((l.reaches_m - 2500.0).abs() < 100.0, "{}", l.reaches_m);
}

#[test]
fn a_wall_on_a_plain_holds_almost_nothing() {
    let mut g = |p: [f64; 2]| 100.0 - 0.001 * p[1];
    let l = lake(&mut g, &[[-200.0, 0.0], [200.0, 0.0]], 130.0, 5.0);
    assert!(l.is_none_or(|l| l.spills && l.deepest_m < 1.0));
}

#[test]
fn a_sheet_gives_back_the_places_it_is_asked_for() {
    let s = Sheet::new(unit([0.3, -0.5, 0.7]), 6.0e6);
    for p in [[0.0, 0.0], [1200.0, -300.0], [-40_000.0, 25_000.0]] {
        let q = s.at(s.dir(p));
        assert!(
            (q[0] - p[0]).abs() < 1e-3 && (q[1] - p[1]).abs() < 1e-3,
            "{q:?}"
        );
    }
}
