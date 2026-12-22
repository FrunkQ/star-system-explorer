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
        let rc = sse_physics::run("sse.orbit.circularisation_radius", &[q, 1.0, s.l1]).unwrap()[0];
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

/// GP5: a star filling its lobe has the lobe's volume (Eggleton 1983, to his
/// stated 1 percent), reaches to the inner Lagrange point toward its partner,
/// and is round when small.
#[test]
fn a_roche_surface_is_the_lobe_when_full_and_round_when_small() {
    for q in [0.3, 1.0, 3.0] {
        let full = roche_shape(q, 1.0);
        let eggleton = crate::binary::roche_fraction(1.0 / q);
        assert!(
            (full.equivalent / eggleton - 1.0).abs() < 0.015,
            "q {q}: {} against Eggleton's {eggleton}",
            full.equivalent
        );
        // Toward the partner on the equator (row lat/2, column 0).
        let toward = full.radii[(full.lat / 2) * full.lon];
        let l1 = 1.0 - inner_lagrange(1.0 / (1.0 + q));
        assert!((toward / l1 - 1.0).abs() < 1e-3, "q {q}: {toward} {l1}");
        let half = roche_shape(q, 0.5);
        assert!((half.fill - 0.5).abs() < 0.01, "{}", half.fill);
        let small = roche_shape(q, 0.1);
        let (lo, hi) = small
            .radii
            .iter()
            .fold((f64::MAX, 0.0f64), |(a, b), r| (a.min(*r), b.max(*r)));
        assert!(hi / lo < 1.01, "q {q}: {lo} to {hi}");
        // Drawn out toward its partner: the full lobe is longest along x.
        assert!(toward > full.radii[0] * 1.3, "{toward} {}", full.radii[0]);
    }
}

/// GP5: any pair, a hand-placed one included. A Sun-like star slid to 0.02 au
/// from a 10 Msun black hole overfills its lobe: it is drawn out to the inner
/// Lagrange point and its gas flows, at the overflow block's rate. Slid back
/// out to 1 au it is round and gives nothing.
#[test]
fn a_star_slid_close_to_a_big_one_starts_to_feed_it() {
    let pair = |sep: f64| PairNow {
        a: PairStar {
            address: "hole".into(),
            mass_msun: 10.0,
            radius_rsun: 0.0,
            phase: "black hole".into(),
            teff_k: None,
            transfer_msun_yr: None,
        },
        b: PairStar {
            address: "sun".into(),
            mass_msun: 1.0,
            radius_rsun: 1.0,
            phase: "main sequence".into(),
            teff_k: Some(5800.0),
            transfer_msun_yr: None,
        },
        separation_au: sep,
        eccentricity: 0.0,
    };
    let no_disc = |_: &DiscAsk| None;
    let close = flows_now(
        &[pair(0.02)],
        &crate::pair::PairSettings::default(),
        &no_disc,
    )
    .expect("read");
    let f = &close.flows[0];
    assert!(f.fill[1] > 1.0, "{:?}", f.fill);
    assert_eq!(f.fill[0], 0.0);
    assert!(f.shapes[0].is_none());
    let shape = f.shapes[1].as_ref().expect("the star's shape");
    assert_eq!(shape.fill, 1.0);
    // Weakest at the inner Lagrange point (toward the hole, row lat/2,
    // column 0), where the pulls cancel; the pole is the reference.
    let tip = shape.gravity[(shape.lat / 2) * shape.lon];
    assert!(tip < 0.1, "{tip}");
    assert_eq!(shape.gravity[0], 1.0);
    assert!(shape.gravity.iter().all(|g| *g < 1.3));
    let s = f.stream.as_ref().expect("a stream");
    assert_eq!((s.donor.as_str(), s.fed.as_str()), ("sun", "hole"));
    assert!(s.rate_msun_yr > 0.0, "{}", s.rate_msun_yr);
    assert!(s.points_au.len() > 2);
    // As wide as its gas's sound speed carries it while the orbit swings it
    // round: about a percent of the separation for a Sun-hot giver here.
    let w = s.width_au.expect("a width") / 0.02;
    assert!(w > 0.005 && w < 0.05, "{w}");
    let far = flows_now(
        &[pair(1.0)],
        &crate::pair::PairSettings::default(),
        &no_disc,
    )
    .expect("read");
    let f = &far.flows[0];
    assert!(f.fill[1] > 0.0 && f.fill[1] < 0.05, "{:?}", f.fill);
    assert!(f.stream.is_none());
    let round = f.shapes[1].as_ref().expect("shape");
    assert!(round
        .radii
        .iter()
        .all(|r| (r / round.radii[0] - 1.0).abs() < 0.01));
    // The facts' own rate wins over the block's.
    let mut given = pair(0.02);
    given.b.transfer_msun_yr = Some(1e-8);
    let g = flows_now(&[given], &crate::pair::PairSettings::default(), &no_disc).expect("read");
    assert_eq!(
        g.flows[0].stream.as_ref().expect("stream").rate_msun_yr,
        1e-8
    );
    assert!(flows_now(
        &[pair(0.0)],
        &crate::pair::PairSettings::default(),
        &no_disc
    )
    .is_err());
}

/// GP6: a pair read as it is now gives at the stepper's own rates. A red
/// dwarf at its lobe beside an 8 Sun hole is held there by magnetic braking
/// and gravitational waves: about 1e-9 solar masses a year, in the 1e-10 to
/// 1e-8 real low-mass X-ray binaries show (the overflow fit alone gave 2e-11).
/// A fully convective dwarf onto a white dwarf below the period gap, by
/// gravitational waves alone: a few 1e-11. A 15 Sun star onto a 10 Sun hole
/// cannot keep up with its shrinking lobe and pours out on its thermal
/// timescale, near SS 433's 1e-4.
#[test]
fn a_pair_read_now_gives_at_the_rate_its_orbit_or_heat_drives() {
    let st = |a: &str, m: f64, r: f64, ph: &str, t: Option<f64>| PairStar {
        address: a.into(),
        mass_msun: m,
        radius_rsun: r,
        phase: ph.into(),
        teff_k: t,
        transfer_msun_yr: None,
    };
    let set = crate::pair::PairSettings::default();
    let no_disc = |_: &DiscAsk| None;
    let read = |a: PairStar, b: PairStar, sep: f64| {
        let r = flows_now(
            &[PairNow {
                a,
                b,
                separation_au: sep,
                eccentricity: 0.0,
            }],
            &set,
            &no_disc,
        )
        .expect("read");
        let f = r.flows[0].clone();
        let rate = f.stream.as_ref().map_or(0.0, |s| s.rate_msun_yr);
        (rate, f.giving.expect("giving").regime)
    };
    let (rd, how) = read(
        st("hole", 8.0, 0.0, "black hole", None),
        st("rd", 0.5, 0.47, "main sequence", Some(3800.0)),
        0.012,
    );
    assert!(rd > 3e-10 && rd < 1e-8, "{rd}");
    assert_eq!(how, "driven");
    let (cv, how) = read(
        st("wd", 0.8, 0.012, "white dwarf", None),
        st("rd", 0.25, 0.27, "main sequence", Some(3300.0)),
        0.0042,
    );
    assert!(cv > 1e-11 && cv < 2e-10, "{cv}");
    assert_eq!(how, "driven");
    let (ss, how) = read(
        st("hole", 10.0, 0.0, "black hole", None),
        st("o", 15.0, 6.5, "main sequence", Some(30000.0)),
        0.068,
    );
    assert!(ss > 1e-5 && ss < 1e-2, "{ss}");
    assert_eq!(how, "thermal");
}
