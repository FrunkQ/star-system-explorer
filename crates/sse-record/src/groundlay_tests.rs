//! Laying groundworks over the ground, and the numbers the renderer's copy of
//! the sum is held to (`tests/fixtures/groundworks.json`).

use super::*;
use crate::groundworks::Under;

const R: f64 = 3_389_500.0;

fn shape(line: &[[f64; 2]], half: f64, side: f64, change: Change) -> GroundShape {
    GroundShape {
        line: line.to_vec(),
        half_width_m: half,
        side_m: side,
        change,
        only: None,
        freeboard_m: None,
        spots: false,
        sweeps: None,
        under: None,
    }
}

/// Degrees for this many metres of latitude.
fn deg(m: f64) -> f64 {
    (m / R).to_degrees()
}

#[test]
fn a_hollow_under_the_ground_leaves_its_heights_alone() {
    let under = |open| GroundShape {
        only: Some(Only::Dig),
        under: Some(Under { high_m: 6.0, open }),
        ..shape(&[[10.0, 20.0]], 50.0, 0.0, Change::ToM(vec![40.0]))
    };
    let pit = shape(&[[10.0, 20.0]], 50.0, 20.0, Change::ByM(-8.0));
    let g = Groundworks::new([under(false), pit, under(true)], R);
    let d = dir([10.0, 20.0]);
    assert_eq!(g.over(d, 100.0), 92.0);
    assert_eq!(g.at(d, 100.0), [(1, -8.0)], "and a pit keeps its place");
}

#[test]
fn a_pit_is_full_depth_inside_fades_at_its_side_and_ends() {
    let g = Groundworks::new([shape(&[[10.0, 20.0]], 50.0, 20.0, Change::ByM(-8.0))], R);
    let at = |m: f64| g.over(dir([10.0 + deg(m), 20.0]), 100.0);
    assert_eq!(at(0.0), 92.0);
    assert_eq!(at(49.0), 92.0);
    assert!((at(60.0) - 96.0).abs() < 1e-3, "half way down its side");
    assert_eq!(at(70.5), 100.0);
    assert_eq!(at(9000.0), 100.0);
}

#[test]
fn a_level_brings_any_ground_to_it_and_only_digs_or_fills_when_told() {
    let mut s = shape(&[[0.0, 0.0]], 30.0, 0.0, Change::ToM(vec![50.0]));
    let d = dir([0.0, 0.0]);
    let over = |s: &GroundShape, h: f64| Groundworks::new([s.clone()], R).over(d, h);
    assert_eq!((over(&s, 40.0), over(&s, 60.0)), (50.0, 50.0));
    s.only = Some(Only::Dig);
    assert_eq!((over(&s, 40.0), over(&s, 60.0)), (40.0, 50.0));
    s.only = Some(Only::Fill);
    assert_eq!((over(&s, 40.0), over(&s, 60.0)), (50.0, 60.0));
}

#[test]
fn a_channel_falls_evenly_along_its_line() {
    let line = [[0.0, 0.0], [deg(1000.0), 0.0], [deg(1000.0), deg(1000.0)]];
    let g = Groundworks::new(
        [shape(&line, 5.0, 5.0, Change::ToM(vec![30.0, 20.0, 0.0]))],
        R,
    );
    let at = |n: f64, e: f64| g.over(dir([deg(n), deg(e)]), 80.0);
    assert!((at(500.0, 0.0) - 25.0).abs() < 1e-3);
    assert!((at(1000.0, 500.0) - 10.0).abs() < 1e-3);
    assert_eq!(at(500.0, 500.0), 80.0);
}

#[test]
fn spots_stand_alone_where_a_line_joins_them() {
    let feet = [[0.0, 0.0], [deg(8.0), 0.0], [0.0, deg(8.0)]];
    let joined = shape(&feet, 0.5, 0.2, Change::ByM(-0.1));
    let spots = GroundShape {
        spots: true,
        ..joined.clone()
    };
    let at = |s: &GroundShape, n: f64, e: f64| {
        Groundworks::new([s.clone()], R).over(dir([deg(n), deg(e)]), 1.0)
    };
    for (n, e) in [(0.0, 0.0), (8.0, 0.0), (0.0, 8.0)] {
        assert_eq!((at(&spots, n, e), at(&joined, n, e)), (0.9, 0.9));
    }
    assert_eq!((at(&spots, 4.0, 0.0), at(&joined, 4.0, 0.0)), (1.0, 0.9));
}

#[test]
fn works_are_laid_in_order_and_each_says_what_it_did() {
    let spot = [[5.0, 5.0]];
    let pit = shape(&spot, 20.0, 0.0, Change::ByM(-10.0));
    let pad = shape(&spot, 10.0, 0.0, Change::ToM(vec![3.0]));
    let d = dir([5.0, 5.0]);
    let g = Groundworks::new([pit.clone(), pad.clone()], R);
    assert_eq!(g.over(d, 7.0), 3.0);
    assert_eq!(g.at(d, 7.0), [(0, -10.0), (1, 6.0)]);
    assert_eq!(Groundworks::new([pad, pit], R).over(d, 7.0), -7.0);
    assert!(g.at(dir([6.0, 5.0]), 7.0).is_empty());
}

#[test]
fn golden_groundworks() {
    let shapes = vec![
        shape(&[[10.0, 20.0]], 50.0, 20.0, Change::ByM(-8.0)),
        shape(
            &[[10.0, 20.0], [10.001, 20.0], [10.001, 20.002]],
            15.0,
            25.0,
            Change::ToM(vec![96.0, 91.0, 80.0]),
        ),
        GroundShape {
            only: Some(Only::Fill),
            ..shape(&[[10.0012, 20.0012]], 0.0, 60.0, Change::ToM(vec![104.0]))
        },
        // Over the pole and across the date line.
        shape(
            &[[89.9995, 179.0], [89.9995, -1.0]],
            10.0,
            10.0,
            Change::ByM(3.0),
        ),
        shape(
            &[[0.0, 179.9995], [0.0, -179.9995]],
            10.0,
            10.0,
            Change::ByM(3.0),
        ),
        // A lander's feet, and the ground swept round them.
        GroundShape {
            spots: true,
            ..shape(
                &[[10.0, 20.001], [10.0005, 20.0017], [10.0007, 20.0007]],
                12.0,
                9.0,
                Change::ByM(-0.4),
            )
        },
        GroundShape {
            sweeps: Some(crate::groundworks::Sweep {
                stone_m: 0.13,
                out_m: 2.0,
                bared_m: 40.0,
            }),
            ..shape(&[[10.0004, 20.0011]], 0.0, 40.0, Change::ByM(-0.035))
        },
    ];
    let g = Groundworks::new(shapes.clone(), R);
    let mut points = vec![];
    for (la, lo) in [(10.0, 20.0), (89.9995, 179.0), (0.0, 179.9998)] {
        for i in -4i32..=6 {
            for j in -4i32..=6 {
                let p = [
                    (la + f64::from(i) * 2.5e-4f64).min(90.0),
                    lo + f64::from(j) * 3.5e-4,
                ];
                let h = 100.0 + f64::from(i) - 0.5 * f64::from(j);
                points.push(serde_json::json!([p[0], p[1], h, g.over(dir(p), h)]));
            }
        }
    }
    let got = serde_json::json!({
        "about": "Groundworks laid over ground: [lat_deg, lon_deg, own height m, height with every work laid over it m]. Held by crates/sse-record/src/groundlay_tests.rs and packages/renderer/test/ground-works.test.ts.",
        "radius_m": R,
        "shapes": shapes,
        "points": points,
    });
    let path = format!(
        "{}/../../tests/fixtures/groundworks.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string_pretty(&got).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path).expect("run with SSE_BLESS=1");
    assert_eq!(
        text,
        want.replace("\r\n", "\n"),
        "golden groundworks changed"
    );
}
