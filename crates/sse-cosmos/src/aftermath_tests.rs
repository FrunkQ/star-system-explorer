//! GE7: a far galaxy's label is the one its full history gives.

use crate::aftermath::{heavy_marks, read};
use crate::feed::ResponseParams;
use crate::galaxy::GalaxyParams;
use crate::gh3_tests::{fed, haloes, world};
use crate::infall::OrbitParams;

/// Over 200 galaxies of four masses, the label read from the heavy members
/// alone is the full history's, and so is the hit that names it.
#[test]
fn the_far_label_is_the_full_one() {
    let w = world();
    let mut disturbed = 0;
    for mass in [1.0e11, 3.0e11, 1.0e12, 5.0e12] {
        for i in 0..50 {
            let name = format!("a{i}");
            let f = fed(&w, "ge7b", mass, &name);
            let now = crate::patch::gyr_time(f.galaxy.now.t_gyr);
            let full = read(&f.galaxy.assembled.unwrap().marks, now);
            let hs = haloes(&w, "ge7b");
            let marks = heavy_marks(
                &w.c,
                &hs,
                &GalaxyParams::default(),
                &OrbitParams::default(),
                &ResponseParams::default(),
                &hs.median(mass, &name),
                now,
            )
            .unwrap();
            let far = read(&marks, now);
            assert_eq!(far.label, full.label, "{mass:e} {name}");
            assert_eq!(far.marks.len(), full.marks.len(), "{mass:e} {name}");
            for (a, b) in far.marks.iter().zip(&full.marks) {
                assert_eq!(a.caused_by, b.caused_by, "{mass:e} {name}");
                // The host's table of pulls starts at another date, so an
                // orbit differs in its last digits, never in what it does.
                assert!((a.began_gyr - b.began_gyr).abs() < 0.1, "{a:?} {b:?}");
                assert!((a.strength - b.strength).abs() < 0.05, "{a:?} {b:?}");
            }
            disturbed += u32::from(full.label != "quiet");
        }
    }
    // Not a population of quiet galaxies: the test has something to see.
    assert!(disturbed >= 5, "{disturbed}");
}
