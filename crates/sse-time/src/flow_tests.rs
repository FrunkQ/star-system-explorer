//! BX5: the stream between two stars.

use crate::flow::*;

/// The inner Lagrange point against Plavec and Kratochvil's fit (1964, as in
/// Frank, King and Raine 2002 eq. 4.5): b1/a = 0.500 − 0.227 log10 q, good to
/// a few percent for 0.1 < q < 10.
#[test]
fn the_inner_lagrange_point_sits_where_the_fit_says() {
    assert!(
        (inner_lagrange(0.5) - 0.5).abs() < 1e-12,
        "equal stars: halfway"
    );
    for q in [0.1, 0.3, 1.0, 3.0] {
        let b1 = inner_lagrange(q / (1.0 + q));
        let fit = 0.5 - 0.227 * sse_core::math::log10(q);
        assert!((b1 / fit - 1.0).abs() < 0.03, "q {q}: {b1} against {fit}");
    }
}

/// The stream's closest approach against Lubow and Shu's fit, r_min/a =
/// 0.0488 q^−0.464 (0.05 < q < 1); an absolute check of the integration.
#[test]
fn the_stream_swings_as_close_as_lubow_and_shu_found() {
    for q in [0.1, 0.25, 0.5, 1.0] {
        let s = stream(q, 0.0, 0.0);
        let fit = 0.0488 * sse_core::math::pow(q, -0.464);
        assert!(
            (s.closest / fit - 1.0).abs() < 0.03,
            "q {q}: {} against {fit}",
            s.closest
        );
        assert_eq!(s.ends, "ring");
        // It is bent towards the orbit's motion (+y) by the frame's spin.
        assert!(
            s.points.iter().skip(2).all(|p| p[1] > 0.0),
            "{:?}",
            s.points
        );
    }
}

/// A big fed star stops the stream at its surface; a disc stops it at its
/// rim, hitting it fast.
#[test]
fn a_stream_meets_a_star_or_a_disc() {
    let big = stream(0.5, 0.2, 0.0);
    assert_eq!(big.ends, "star");
    assert!((sse_core::math::hypot(big.end[0], big.end[1]) - 0.2).abs() < 0.01);
    let disc = stream(0.3, 0.01, 0.3);
    assert_eq!(disc.ends, "disc");
    assert!(disc.impact_speed > 0.3, "{}", disc.impact_speed);
    assert!(disc.points.len() <= STREAM_POINTS);
}

#[test]
#[ignore]
fn show_streams() {
    for q in [0.1, 0.25, 0.5, 1.0] {
        let s = stream(q, 0.0, 0.0);
        let fit = 0.0488 * sse_core::math::pow(q, -0.464);
        let rc = sse_atoms::binary::circularisation_radius(q, 1.0, s.l1);
        println!(
            "q {q} l1 {:.4} closest {:.5} fit {fit:.5} rc {rc:.5} n {}",
            s.l1,
            s.closest,
            s.points.len()
        );
    }
    let d = stream(0.3, 0.01, 0.3);
    println!("{d:?}");
}
