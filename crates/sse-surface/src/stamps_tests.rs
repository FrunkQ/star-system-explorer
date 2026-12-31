//! GU3b: landforms stamped into the kernel's heights.

use super::super::TileKey;
use super::*;
use crate::scenario::{fixtures, settings};
use crate::survey::{survey_world, Survey, SurveyOptions};
use sse_core::draw::Seed;

fn surveyed(name: &str) -> Survey {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .expect("fixture")
        .body;
    let mut s = crate::detail::orbit_settings(&settings());
    s.atlas.tile_samples = 32;
    survey_world(
        &s,
        &b,
        &Seed::from_text("sse4-ground-tests"),
        b.age_gyr,
        &SurveyOptions::default(),
    )
    .expect("survey")
}

fn key_at(_a: &Atlas, lat: f64, lon: f64, level: u8) -> TileKey {
    let (la, lo) = (lat.to_radians(), lon.to_radians());
    let d = [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)];
    let (f, u, v) = face_of(d);
    let n = (1u64 << level) as f64;
    let x = (((u + 1.0) * 0.5 * n) as u64).min((1u64 << level) - 1) as u32;
    let y = (((v + 1.0) * 0.5 * n) as u64).min((1u64 << level) - 1) as u32;
    TileKey::new(f, level, x, y).unwrap()
}

#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn census_of_stamps() {
    for name in [
        "Moon",
        "Mercury",
        "Mars",
        "Earth",
        "Venus",
        "Io",
        "Titan",
        "Europa",
        "Triton",
        "Enceladus",
        "Wet super-Earth",
    ] {
        let sv = surveyed(name);
        let a = &sv.atlas;
        let Some(run) = Run::new(a) else {
            println!("{name}: no stamps");
            continue;
        };
        let floor = run.floor;
        drop(run);
        let mut counts: BTreeMap<String, (usize, f64, f64)> = BTreeMap::new();
        let t0 = std::time::Instant::now();
        let mut area = 0.0;
        let mut seen = std::collections::BTreeSet::new();
        for la in (-60..=60).step_by(15) {
            for lo in (-180..180).step_by(30) {
                let k = key_at(a, la as f64, lo as f64, floor);
                let side = a.spacing_m(floor) * a.settings.tile_samples as f64 / 1000.0;
                area += side * side;
                for s in for_tile(a, k) {
                    if seen.insert(s.cell) {
                        let e = counts.entry(s.row.clone()).or_default();
                        e.0 += 1;
                        e.1 = e.1.max(s.size_m);
                        e.2 = e.2.max(s.height_m.abs());
                    }
                }
            }
        }
        println!(
            "{name}: {:.0} km² of floor tiles in {:.0} ms",
            area,
            t0.elapsed().as_secs_f64() * 1e3
        );
        for (r, (n, s, h)) in counts {
            println!("    {r}: {n}, largest {s:.0} m across, tallest {h:.0} m");
        }
    }
}

/// The first floor tile on a grid of places that holds a stamp, with it.
fn stamped_tile(a: &Atlas, floor: u8) -> (TileKey, Stamp) {
    for la in (-60..=60).step_by(15) {
        for lo in (-180..180).step_by(30) {
            let k = key_at(a, la as f64, lo as f64, floor);
            if let Some(s) = for_tile(a, k).into_iter().next() {
                return (k, s);
            }
        }
    }
    panic!("no stamp on the grid");
}

#[test]
fn a_stamp_is_one_world_from_any_tile_and_any_cache() {
    let sv = surveyed("Io");
    let a = &sv.atlas;
    let floor = Run::new(a).unwrap().floor;
    let (k, s) = stamped_tile(a, floor);
    assert!(s.size_m >= Run::new(a).unwrap().base_m, "{s:?}");
    // Every tile its footprint touches, at every level that carries its
    // class, holds the same stamp.
    for level in floor - s.class as u8..=floor + 1 {
        let d = s.dir;
        let (f, u, v) = face_of(d);
        let n = (1u64 << level) as f64;
        let x = (((u + 1.0) * 0.5 * n) as u64).min((1u64 << level) - 1) as u32;
        let y = (((v + 1.0) * 0.5 * n) as u64).min((1u64 << level) - 1) as u32;
        let kk = TileKey::new(f, level, x, y).unwrap();
        assert!(
            for_tile(a, kk).contains(&s),
            "level {level} lacks the stamp"
        );
    }
    // A cold cache builds the same tile (the one under its centre).
    let k = {
        let (f, u, v) = face_of(s.dir);
        let n = (1u64 << floor) as f64;
        let x = (((u + 1.0) * 0.5 * n) as u64).min((1u64 << floor) - 1) as u32;
        let y = (((v + 1.0) * 0.5 * n) as u64).min((1u64 << floor) - 1) as u32;
        let _ = k;
        TileKey::new(f, floor, x, y).unwrap()
    };
    let built = a.build(k);
    let mut cold = a.clone();
    cold.stamp_cache = Default::default();
    cold.ground_cache = Default::default();
    assert_eq!(cold.build(k).hash, built.hash);
    // And the stamp moved the ground.
    let mut bare = a.clone();
    bare.stamp_kit = None;
    // A field set by hand, not through a setter: the kept grounds go too.
    bare.ground_cache = Default::default();
    assert_ne!(bare.build(k).hash, built.hash);
}

/// The draw tested before the land is read (audit `slow-work-2026-12-06`
/// item 11) decides every cell exactly as the full read does, on worlds of
/// every kind (about six cells in seven are settled without the land).
///
/// Ten places on each world, so the stamps kept do not hang on one draw:
/// since the field draw (6 Dec 2026) Earth keeps none at the first place,
/// and since CR12 (26 Dec 2026) three over the first six. The check counts
/// them over all ten.
#[test]
fn testing_the_draw_first_keeps_the_same_stamps() {
    for name in ["Mars", "Earth", "Io"] {
        let sv = surveyed(name);
        let mut kept_all = 0;
        for d in [
            [0.8, 0.3, 0.52],
            [-0.4, 0.7, 0.3],
            [0.1, -0.6, -0.8],
            [-0.7, -0.2, 0.6],
            [0.3, 0.9, -0.3],
            [-0.5, -0.5, -0.5],
            [0.6, -0.7, 0.2],
            [-0.9, 0.1, -0.4],
            [0.2, 0.4, 0.9],
            [0.5, 0.1, -0.8],
            [-0.1, 0.8, 0.6],
            [0.7, 0.6, -0.4],
        ] {
            let l = m::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
            let d = [d[0] / l, d[1] / l, d[2] / l];
            let scan = |early: bool| {
                let mut a = sv.atlas.clone();
                a.stamp_cache = Default::default();
                a.ground_cache = Default::default();
                EARLY.with(|e| e.set(early));
                let (st, _, _) = a.stamps_in(d, 60_000.0, 30.0);
                let k = key_at(&a, 31.0, 20.0, Run::new(&a).unwrap().floor);
                let tile = a.build(k).hash;
                let cells = a.stamp_cache.lock().unwrap().cells.clone();
                EARLY.with(|e| e.set(true));
                (st, tile, cells)
            };
            let (fast, fast_tile, fast_cells) = scan(true);
            let (full, full_tile, cells) = scan(false);
            kept_all += cells.values().filter(|c| c.is_some()).count();
            assert!(
                cells.len() > 1000,
                "{name}: only {} cells visited",
                cells.len()
            );
            // Every cell the early run decided, kept or not, decided the same
            // (it visits fewer: the cells nothing could boost from go unread).
            assert!(
                fast_cells.len() > 1000,
                "{name}: {} cells",
                fast_cells.len()
            );
            for (k, v) in &fast_cells {
                assert!(
                    cells.get(k) == Some(v),
                    "{name}: the early test changed cell {k:?}"
                );
            }
            assert_eq!(fast, full, "{name}: the early test changed the stamps");
            assert_eq!(
                fast_tile, full_tile,
                "{name}: the early test changed a tile"
            );
        }
        assert!(
            kept_all > 17,
            "{name}: the scans kept only {kept_all} stamps"
        );
    }
}

#[test]
fn stamped_tiles_keep_within_their_parents_tolerance() {
    let sv = surveyed("Io");
    let a = &sv.atlas;
    let floor = Run::new(a).unwrap().floor;
    let (k, _) = stamped_tile(a, floor);
    // The class entering at the floor, and the classes both levels carry.
    for key in [k, k.parent().unwrap()] {
        let parent = a.build(key.parent().unwrap());
        let child = a.build(key);
        let err = crate::atlas::downsample_error_m(&parent, &child);
        let tol = a.tolerance_m(key.level);
        assert!(err <= tol, "level {}: {err} m over {tol} m", key.level);
    }
}

#[test]
#[ignore]
fn list_stamped_places() {
    for name in [
        "Moon",
        "Mars",
        "Earth",
        "Venus",
        "Io",
        "Europa",
        "Triton",
        "Enceladus",
    ] {
        let sv = surveyed(name);
        let a = &sv.atlas;
        let floor = Run::new(a).unwrap().floor;
        let mut seen = std::collections::BTreeSet::new();
        for la in (-60..=60).step_by(15) {
            for lo in (-180..180).step_by(30) {
                let k = key_at(a, la as f64, lo as f64, floor);
                for s in for_tile(a, k) {
                    if seen.insert(s.cell) {
                        let (f, u, v) = face_of(s.dir);
                        let n = (1u64 << floor) as f64;
                        println!(
                            "{name} {} {:.0} m: lat {:.4} lon {:.4} tile {} {} {} {}",
                            s.row,
                            s.size_m,
                            s.lat_deg,
                            s.lon_deg,
                            f,
                            floor,
                            (((u + 1.0) * 0.5 * n) as u64),
                            (((v + 1.0) * 0.5 * n) as u64)
                        );
                    }
                }
            }
        }
    }
}

/// What a scan of a patch costs: every stamp of every size within a radius
/// (Alex 6 Dec: discover what you face or probe, not the whole world).
#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn cost_of_scanning_a_patch() {
    for name in ["Mars", "Earth", "Io", "Moon", "Venus"] {
        let sv = surveyed(name);
        let a = &sv.atlas;
        let d = [0.8, 0.3, 0.52];
        let l = m::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        let d = [d[0] / l, d[1] / l, d[2] / l];
        for (km, min) in [
            (5.0, 300.0),
            (25.0, 300.0),
            (100.0, 300.0),
            (100.0, 1000.0),
            (500.0, 1000.0),
        ] {
            let t = std::time::Instant::now();
            let (st, region, world) = a.stamps_in(d, km * 1000.0, min);
            println!(
                "{name}: radius {km} km from {min} m: {} stamps in {:.3}s ({region} cells; whole world {world})",
                st.len(),
                t.elapsed().as_secs_f64()
            );
        }
    }
}
