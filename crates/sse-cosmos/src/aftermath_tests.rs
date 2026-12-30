//! GE7: a far galaxy's label is the one its full history gives.

use crate::aftermath::{heavy, read, Aftermath, RemainsWith, SEEN_SHARE};
use crate::feed::ResponseParams;
use crate::galaxy::GalaxyParams;
use crate::gh3_tests::{fed, haloes, world};
use crate::infall::OrbitParams;
use crate::remains::RemainsParams;
use crate::rings::RingParams;
use crate::tails::TailParams;

/// Over 200 galaxies of four masses, the label read from the heavy members
/// alone is the full history's, and so is the hit that names it.
#[test]
fn the_far_label_is_the_full_one() {
    let w = world();
    let (mut disturbed, mut torn) = (0, 0);
    for mass in [1.0e11, 3.0e11, 1.0e12, 5.0e12] {
        let reads = sse_each::each(0..50, |i| {
            let name = format!("a{i}");
            let mut f = fed(&w, "ge7b", mass, &name);
            let now = crate::patch::gyr_time(f.galaxy.now.t_gyr);
            let hs = haloes(&w, "ge7b");
            crate::feed::with_remains(
                &mut f,
                &w.c,
                &GalaxyParams::default(),
                &OrbitParams::default(),
                &RingParams::default(),
                &RemainsParams::default(),
                hs.seed,
            );
            let full = read(&f.galaxy, &sse_physics::read::<TailParams>(), now);
            let g = heavy(
                &w.c,
                &hs,
                &GalaxyParams::default(),
                &OrbitParams::default(),
                &ResponseParams::default(),
                RemainsWith {
                    rings: &RingParams::default(),
                    remains: &RemainsParams::default(),
                },
                &hs.median(mass, &name),
                now,
            )
            .unwrap();
            let far = read(&g, &sse_physics::read::<TailParams>(), now);
            (name, full, far)
        });
        for (name, full, far) in reads {
            // One right at the edge of showing may fall either side of it.
            let edge = |a: &Aftermath| a.torn.iter().any(|t| t.share < 1.25 * SEEN_SHARE);
            if !edge(&far) && !edge(&full) {
                assert_eq!(far.label, full.label, "{mass:e} {name}");
                assert_eq!(far.torn.len(), full.torn.len(), "{mass:e} {name}");
            }
            assert_eq!(far.marks.len(), full.marks.len(), "{mass:e} {name}");
            for (a, b) in far.marks.iter().zip(&full.marks) {
                assert_eq!(a.caused_by, b.caused_by, "{mass:e} {name}");
                // Each moves in the same pull, whoever else is followed.
                assert!((a.began_gyr - b.began_gyr).abs() < 0.1, "{a:?} {b:?}");
                assert!((a.strength - b.strength).abs() < 0.05, "{a:?} {b:?}");
            }
            // The same torn companions, the same way about and as thick.
            // How thick they lie turns on the host's own stars and width, a little
            // off when the light members bring only gas and turning.
            for (a, b) in far.torn.iter().zip(&full.torn) {
                assert_eq!((&a.from, a.kind), (&b.from, b.kind), "{mass:e} {name}");
                assert!((a.share / b.share - 1.0).abs() < 0.1, "{a:?} {b:?}");
                assert!(a.blobs.len() < 320, "{}", a.blobs.len());
            }
            torn += far.torn.len();
            disturbed += u32::from(full.label != "quiet");
        }
    }
    // Not a population of quiet galaxies: the test has something to see.
    assert!(disturbed >= 5 && torn >= 5, "{disturbed} {torn}");
}
