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
        assert_eq!(
            e.ice_sums.len(),
            e.ice_files.len(),
            "{id}: one ice total per level"
        );
        for (l, want) in e.ice_sums.iter().enumerate() {
            let lv = mw.ice_level(l as u8).expect("ice level held");
            assert_eq!(
                lv.sum(),
                *want,
                "{id} ice level {l} decodes to other thicknesses than were packed"
            );
        }
        assert_eq!(
            e.shelf_sums.len(),
            e.shelf_files.len(),
            "{id}: one shelf total per level"
        );
        for (l, want) in e.shelf_sums.iter().enumerate() {
            let lv = mw.shelf_level(l as u8).expect("shelf level held");
            assert_eq!(
                lv.sum(),
                *want,
                "{id} shelf level {l} decodes to other shares than were packed"
            );
        }
        // L7m: the coast's own heights and the level its water stands at.
        assert_eq!(e.coast_sums.len(), e.coast_files.len(), "{id}");
        assert_eq!(e.water_sums.len(), e.water_files.len(), "{id}");
        for l in 0..e.coast_files.len().max(e.water_files.len()) {
            let (coast, water) = mw.coast_levels(l as u8);
            assert_eq!(
                (coast.map(|x| x.sum()), water.map(|x| x.sum())),
                (e.coast_sums.get(l).copied(), e.water_sums.get(l).copied()),
                "{id} coast level {l} decodes to other heights than were packed"
            );
        }
        // IF3: how much of a part map was measured.
        assert_eq!(mw.seen_sums(), e.seen_sums, "{id}");
        assert_eq!(e.seen_sums.len(), e.seen_files.len(), "{id}");
        assert_eq!(mw.has_unseen(), !e.seen_files.is_empty(), "{id}");
        // L7b: a patch's levels hold only their area's tiles, each decoded exactly as packed.
        for (i, p) in e.patches.iter().enumerate() {
            let held = mw.patch_levels(i).expect("patch held");
            assert_eq!(
                held.iter().map(|l| l.sum()).collect::<Vec<_>>(),
                p.sums,
                "{id}, {}: decodes to other heights than were packed",
                p.name
            );
        }
    }
}

/// Earth's heights are bedrock; its ice sheets stand on them (NOAA ETOPO 2022, surface minus bed). Greenland's
/// Summit (72.58 N, 38.46 W) is about 3,200 m up on ice about 3,000 m thick, with rock near sea level beneath; the
/// East Antarctic plateau near Dome A (80.37 S, 77.35 E) stands over 3,500 m on ice; Vostok's lake basin
/// (77.5 S, 106 E) lies under ice over 3,000 m; the Ross Ice Shelf (81 S, 175 W) floats, so the ground there is
/// the sea floor; the Sahara has no ice. Without the ice map Summit reads its bedrock, under 1,500 m, and fails; without the shelf outlines the weight rule
/// grounds the middle of the Ross shelf (the heights' and the ice map's sea floors differ) and fails.
#[test]
fn earths_ice_sheets_stand_on_its_bedrock() {
    let earth = load("earth").unwrap();
    let summit = dir(72.58, -38.46);
    let (bed, ice, top) = (
        earth.bed_height(summit, 1),
        earth.ice_m(summit, 1),
        earth.height(summit, 1),
    );
    assert!(ice > 2_500.0, "Summit's ice {ice} m");
    assert!(bed < 1_500.0, "Summit's bedrock {bed} m");
    assert!(
        top > 2_900.0 && top < 3_500.0,
        "Summit's ice surface {top} m"
    );
    assert!(earth.height(dir(-80.37, 77.35), 1) > 3_500.0, "Dome A");
    assert!(
        earth.grounded_ice_m(dir(-77.5, 106.0), 1) > 3_000.0,
        "Vostok"
    );
    let ross = dir(-81.0, -175.0);
    assert!(earth.ice_floats(ross, 1), "the Ross Ice Shelf floats");
    // Byrd Station (80 S, 119.5 W): the West Antarctic sheet rests on rock far below sea level and is grounded.
    let byrd = dir(-80.0, -119.5);
    assert!(
        earth.bed_height(byrd, 1) < 0.0 && earth.grounded_ice_m(byrd, 1) > 1_500.0,
        "Byrd's ice is grounded"
    );
    assert!(
        earth.height(ross, 1) < 0.0,
        "under the Ross Ice Shelf is sea"
    );
    assert_eq!(earth.ice_m(dir(23.0, 12.0), 1), 0.0, "no ice in the Sahara");
    // The climate reads land and sea by latitude off `height` (climate::land_extra): the bands round the South Pole
    // are land, not the 40 to 56% sea their bedrock made them (coordinator, 10 Dec). Area-weighted over 80 to 90 S;
    // what stays sea is the floating Ross and Filchner-Ronne shelves (about 0.45 million km2 of the band's 3.9
    // million, so about 0.88 land).
    let land_share = |h: &dyn Fn([f64; 3]) -> f64| {
        let (mut land, mut all) = (0.0, 0.0);
        for i in 0..40 {
            let la = -80.0 - 0.25 * i as f64 - 0.125;
            let w = sse_core::math::cos(la.to_radians());
            for j in 0..360 {
                let d = dir(la, -180.0 + j as f64 + 0.5);
                all += w;
                if h(d) > 0.0 {
                    land += w;
                }
            }
        }
        land / all
    };
    let ground = land_share(&|d| earth.height(d, 1));
    let bedrock = land_share(&|d| earth.bed_height(d, 1));
    eprintln!("land 80-90 S: ground {ground:.2}, bedrock {bedrock:.2}");
    assert!(
        ground > 0.85 && bedrock < 0.7,
        "ground {ground}, bedrock {bedrock}"
    );
}

/// L7b: Earth's detail patch holds Everest. Its summit (8,849 m) stands above 8,500 m at the patch's 305 m level,
/// where the globe's 19.5 km level reads it near 6 km; outside the area the patch is not read (the globe's top is
/// the finest level), and the weight falls from 1 inside 35 km to 0 past 60 km. Went red without the patch's files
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

/// L7b, LS1: a world carries more than one patch. Florida's coast round Cape Canaveral is read at 76 m, where the globe's
/// 19.5 km level has one slope from land to sea: Launch Pad 39A and the assembly building stand on dry land a few metres
/// up, the ocean off the pad and the lagoon behind it lie below the sea. Everest's patch is untouched by it.
#[test]
fn a_world_holds_more_than_one_patch() {
    let earth = load("earth").unwrap();
    let read = |la: f64, lo: f64| {
        let d = dir(la, lo);
        assert_eq!(earth.top_at(d), 9);
        assert_eq!(earth.detail_weight(d), 1.0);
        let h = earth.height(d, 9);
        eprintln!("{la} {lo}: {h:.1} m (globe {:.1} m)", earth.height(d, 5));
        h
    };
    let pad = read(28.6083, -80.6041);
    let hall = read(28.5861, -80.6509);
    assert!((0.5..20.0).contains(&pad), "39A reads {pad} m");
    assert!(
        (0.5..20.0).contains(&hall),
        "the assembly building reads {hall} m"
    );
    let ocean = read(28.6083, -80.57);
    assert!(ocean < -1.0, "the ocean off 39A reads {ocean} m");
    let lagoon = read(28.50, -80.62);
    assert!(lagoon < 0.0, "the Banana River reads {lagoon} m");
    // So does Texas's, round Starbase: both pads on dry land, and the Gulf a few hundred metres east of them.
    for (la, lo) in [(25.9961, -97.1544), (25.9971, -97.1581)] {
        let pad = read(la, lo);
        assert!((0.5..20.0).contains(&pad), "Starbase's pad reads {pad} m");
    }
    let gulf = read(25.9961, -97.13);
    assert!(gulf < -1.0, "the Gulf off Starbase reads {gulf} m");
    // Where the laser survey measured the waves past the beach, the sea stands, not a metre of land: a spit 1.2 km long
    // off Boca Chica and a saw edge along Cape Canaveral, both red before `waves_off` (build-real-detail.py).
    for (la, lo) in [(26.0247, -97.147), (28.656, -80.6214)] {
        let sea = read(la, lo);
        assert!(sea < -1.0, "the sea off the beach reads {sea} m");
    }
    assert_eq!(earth.top_at(dir(27.988, 86.925)), 7);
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
    // Pluto: New Horizons saw Sputnik Planitia (20 N, 177 E), a flat floor over a kilometre under the mean and about six below the peaks at its
    // edge (Tenzing Montes, 16 S, 176 E), and never the far side (Schenk et al. 2018).
    let pluto = load("pluto").unwrap();
    let plain =
        [(20.0, 177.0), (30.0, 172.0), (10.0, 178.0)].map(|(a, o)| pluto.height(dir(a, o), 1));
    assert!(
        plain.iter().all(|h| (-1_600.0..-800.0).contains(h)),
        "Sputnik Planitia reads {plain:?} m"
    );
    let peak = (0..40)
        .map(|k| pluto.height(dir(-18.0 + 0.1 * k as f64, 176.0), 1))
        .fold(f64::MIN, f64::max);
    assert!(peak > plain[2] + 3_000.0, "Tenzing Montes reads {peak} m");
    assert_eq!(pluto.seen(dir(20.0, 177.0)), 1.0);
    assert_eq!(pluto.seen(dir(-10.0, 0.0)), 0.0);
    assert_eq!(mars.seen(dir(-10.0, 0.0)), 1.0);
    // Venus: Maxwell Montes (65.2 N, 3.3 E) rises over 7 km above the mean radius.
    let venus = load("venus").unwrap();
    assert!(venus.height(dir(65.2, 3.3), 1) > 6_000.0);
}

/// Every real globe's highest and lowest ground against the published figures, metres from the pack's own datum. The map
/// averages a summit or a pit over its spacing, so each reads a little short of the real one and never past it. Went red on
/// the Moon and Mercury at twice their heights (their source maps store half metres), which stood from 6 to 28 Dec 2026.
/// Moon: Smith et al. 2010, 2017 (LOLA, 1737.4 km sphere). Mercury: Becker et al. 2016 (4.48 and -5.38 km on 2439.4 km, less
/// the pack's 300 m). Mars: Smith et al. 2001. Venus: Ford and Pettengill 1992 (Maxwell Montes about 11 km, Diana Chasma about
/// -3 km). Earth: Everest and the Challenger Deep, on a much coarser map for a single peak.
#[test]
fn every_globe_spans_its_published_heights() {
    for (world, low, high, least) in [
        ("moon", -9_117.0, 10_786.0, 0.9),
        ("mercury", -5_680.0, 4_180.0, 0.9),
        ("mars", -8_200.0, 21_229.0, 0.9),
        ("venus", -3_000.0, 11_000.0, 0.9),
        ("earth", -10_935.0, 8_849.0, 0.65),
    ] {
        let mw = load(world).unwrap();
        let lv = mw.level(mw.top()).unwrap();
        let n = 1u32 << lv.level;
        let all = || {
            (0..6u8)
                .flat_map(move |f| (0..n * n).map(move |k| (f, k % n, k / n)))
                .flat_map(|(f, x, y)| lv.tile(f, x, y).unwrap())
                .map(|&h| f64::from(h))
        };
        let (lo, hi) = (all().fold(0.0, f64::min), all().fold(0.0, f64::max));
        eprintln!("{world}: {lo} to {hi} m (published {low} to {high})");
        for (got, real) in [(lo, low), (hi, high)] {
            assert!(
                (least..=1.02).contains(&(got / real)),
                "{world} reads {got} m where the real ground is {real} m"
            );
        }
    }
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

/// The hold itself: small relief is untouched, tall relief stops short of the sea's level, and nothing jumps.
#[test]
fn relief_is_held_to_its_side_of_the_sea_without_a_step() {
    use crate::atlas::kept_ashore;
    assert_eq!(kept_ashore(-30.0, -20.0, 19.0), -20.0);
    assert_eq!(kept_ashore(6_000.0, 6_900.0, 19.0), 6_900.0);
    for relief in [-500.0, -40.0, 40.0, 500.0] {
        assert!(kept_ashore(-30.0, -30.0 + relief, 19.0) < 0.0);
        assert!(kept_ashore(30.0, 30.0 + relief, 19.0) > 0.0);
        // On the shore line the map cannot tell: up to half its step either way.
        assert!(kept_ashore(0.0, relief, 19.0).abs() < 9.5);
        let mut last = kept_ashore(-60.0, -60.0 + relief, 19.0);
        for k in 1..=1200 {
            let map = -60.0 + k as f64 * 0.1;
            let h = kept_ashore(map, map + relief, 19.0);
            assert!((h - last).abs() < 0.35, "{map}: {last} to {h}");
            last = h;
        }
    }
}
