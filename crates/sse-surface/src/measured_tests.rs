//! L7 measured heights: the shipped files decode to exactly what was packed, and read back where the real
//! ground is (absolute heights at named places, so a decoder that drifts or a frame that is turned fails).

use crate::measured::{load, predict, table};
use sse_core::math as m;

fn dir(lat_deg: f64, lon_deg: f64) -> [f64; 3] {
    let (la, lo) = (lat_deg.to_radians(), lon_deg.to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

#[test]
fn every_shipped_world_decodes_to_the_packed_totals() {
    let t = table();
    assert!(t.worlds.len() >= 5);
    for (id, e) in &t.worlds {
        let mw = load(id).unwrap_or_else(|n| panic!("{id}: {n}"));
        assert_eq!(e.sums.len(), e.files.len(), "{id}: one total per level");
        for (l, want) in e.sums.iter().enumerate() {
            let lv = mw.level(l as u8).expect("level held");
            assert_eq!(
                lv.sum(),
                *want,
                "{id} level {l} decodes to other heights than were packed"
            );
            assert_eq!(lv.tile_count(), 6 << (2 * l), "{id} level {l}: every tile");
        }
        // L7b: detail levels hold only their area's tiles, each decoded exactly as packed.
        assert_eq!(
            e.detail_sums.len(),
            e.detail_files.len(),
            "{id}: one detail total per level"
        );
        for (i, want) in e.detail_sums.iter().enumerate() {
            let l = (e.files.len() + i) as u8;
            let lv = mw.level(l).expect("detail level held");
            assert_eq!(
                lv.sum(),
                *want,
                "{id} detail level {l} decodes to other heights than were packed"
            );
        }
    }
}

/// L7b: Earth's detail patch holds Everest. Its summit (8,849 m) stands above 8,500 m at the patch's 305 m level,
/// where the globe's 19.5 km level reads it near 6 km; outside the area the patch is not read (the globe's top is
/// the finest level), and the weight falls from 1 inside 35 km to 0 past 60 km. Went red without the detail files
/// (no level past the globe's).
#[test]
fn earths_detail_patch_holds_everest() {
    let earth = load("earth").unwrap();
    let summit = dir(27.988, 86.925);
    assert_eq!(earth.top_at(summit), 7);
    let fine = earth.height(summit, 7);
    let globe = earth.height(summit, earth.top());
    eprintln!("Everest: patch {fine:.0} m, globe {globe:.0} m");
    assert!(
        fine > 8_500.0 && fine < 8_900.0,
        "Everest's summit reads {fine} m"
    );
    assert!(globe < 7_000.0);
    assert_eq!(earth.detail_weight(summit), 1.0);
    // Lhasa, 400 km away, and Kansas read the globe only.
    for (la, lo) in [(29.65, 91.1), (38.5, -98.5)] {
        assert_eq!(earth.detail_weight(dir(la, lo)), 0.0);
        assert_eq!(earth.top_at(dir(la, lo)), earth.top());
    }
    let ring = earth.detail_weight(dir(27.988 + 0.42, 86.925)); // about 47 km north
    assert!(ring > 0.0 && ring < 1.0, "the blend ring reads {ring}");
}

#[test]
fn the_measured_ground_is_where_the_real_ground_is() {
    // Olympus Mons (18.65 N, 226.2 E) stands about 21.9 km above the areoid; at 10 km spacing its top is still
    // far above 15 km. Hellas's floor (42.4 S, 70.5 E) lies about 7 km below.
    let mars = load("mars").unwrap();
    let olympus = mars.height(dir(18.65, 226.2 - 360.0), 1);
    assert!(olympus > 15_000.0, "Olympus Mons reads {olympus} m");
    let hellas = mars.height(dir(-42.4, 70.5), 1);
    assert!(hellas < -6_000.0, "Hellas reads {hellas} m");
    // Earth: the Tibetan plateau near Lhasa (29.65 N, 91.1 E) is above 3.5 km; the Mariana Trench region
    // (11.35 N, 142.2 E) is far below sea level; the middle of the Sahara is a few hundred metres up.
    let earth = load("earth").unwrap();
    assert!(earth.height(dir(29.65, 91.1), 1) > 3_500.0);
    assert!(earth.height(dir(11.35, 142.2), 1) < -5_000.0);
    let sahara = earth.height(dir(23.0, 12.0), 1);
    assert!((0.0..1_500.0).contains(&sahara), "Sahara reads {sahara} m");
    // The Moon's South Pole-Aitken basin floor (53 S, 191 E) is several km below the 1737.4 km sphere; the
    // far-side highlands near Korolev (5 N, 202 E) are several km above.
    let moon = load("moon").unwrap();
    assert!(moon.height(dir(-53.0, 191.0 - 360.0), 1) < -4_000.0);
    assert!(moon.height(dir(5.0, 202.0 - 360.0), 1) > 3_000.0);
    // Venus: Maxwell Montes (65.2 N, 3.3 E) rises over 7 km above the mean radius.
    let venus = load("venus").unwrap();
    assert!(venus.height(dir(65.2, 3.3), 1) > 6_000.0);
}

#[test]
fn a_level_reads_its_own_samples_exactly_and_coarser_levels_agree() {
    let mars = load("mars").unwrap();
    let lv = mars.level(1).unwrap();
    let s = lv.samples;
    let n = (s * 2) as f64;
    let t = lv.tile(4, 1, 0).unwrap();
    for &(i, j) in &[(0u32, 0u32), (17, 200), (255, 255), (128, 3)] {
        let u = -1.0 + 2.0 * ((s + i) as f64 + 0.5) / n;
        let v = -1.0 + 2.0 * (j as f64 + 0.5) / n;
        let d = crate::atlas::direction(4, u, v);
        let want = t[((j + 1) * (s + 2) + i + 1) as usize] as f64;
        assert!((mars.height(d, 1) - want).abs() < 1e-6, "sample {i},{j}");
    }
    // The coarse level is the same ground seen larger: across the globe the two levels differ by far less than
    // the relief.
    let mut worst = 0.0f64;
    for k in 0..200 {
        let la = -80.0 + (k as f64 * 37.0) % 160.0;
        let lo = -180.0 + (k as f64 * 61.0) % 360.0;
        let d = dir(la, lo);
        worst = worst.max((mars.height(d, 0) - mars.height(d, 1)).abs());
    }
    assert!(worst < 8_000.0, "levels disagree by {worst} m");
}

#[test]
fn prediction_is_the_nine_three_three_one_rule() {
    // A flat parent predicts flat; a ramp in x predicts the ramp halfway between samples.
    let s = 4u32;
    let w = (s + 2) as usize;
    let flat = vec![100; w * w];
    assert!(predict(&flat, s, 0, 0).iter().all(|&h| h == 100));
    let ramp: Vec<i32> = (0..w * w).map(|k| 16 * (k % w) as i32).collect();
    let p = predict(&ramp, s, 0, 0);
    // Child 0 sits at parent 0 - 1/4: 16 * (0.75 * 1 + 0.25 * 0) = 12 (the border column is parent -1).
    assert_eq!(p[w + 1], 12);
    assert_eq!(p[w + 2], 20);
}
