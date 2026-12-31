use crate::atlas::{downsample_error_m, Atlas, TileKey};
use crate::plates::*;
use crate::scenario::{fixtures, settings};
use crate::wear::*;
use crate::*;
use sse_core::draw::{Draws, Seed, Stream};

fn env_of(s: &SurfaceSettings, name: &str) -> (Body, SurfaceEnvelope) {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .unwrap()
        .body;
    let e = envelope(s, &b);
    (b, e)
}

fn seed() -> Seed {
    Seed::from_text("sse4-wear-tests")
}

fn wet(
    s: &SurfaceSettings,
    b: &Body,
    e: &SurfaceEnvelope,
    water: &WaterHistory,
    rot: f64,
) -> crate::climate::WorldClimate {
    let x = sse_climate::Extra {
        rotation_hours: Some(rot),
        ..Default::default()
    };
    crate::climate::wet_climate(s, b, e, water, &x, b.age_gyr * 1000.0)
}

fn earth(s: &SurfaceSettings) -> (Body, SurfaceEnvelope, PlateHistory, Wear) {
    let (b, e) = env_of(s, "Earth");
    let h = history(s, &e, &seed(), b.age_gyr);
    let water = WaterHistory::steady(b.oceans, b.pressure_bar, b.age_gyr);
    let cl = wet(s, &b, &e, &water, 23.93);
    let w = wear_world(s, &e, &seed(), &h, &water, &cl, b.magma_end_myr);
    (b, e, h, w)
}

fn mars_at(s: &SurfaceSettings, t_gyr: f64) -> (SurfaceEnvelope, PlateHistory, Wear) {
    let (b, e) = env_of(s, "Mars");
    let h = history(s, &e, &seed(), t_gyr);
    let water = WaterHistory {
        wet_from_gyr: 0.0,
        wet_until_gyr: 1.0,
        oceans: 0.05,
        pressure_bar: 0.006,
    };
    let cl = wet(s, &b, &e, &water, 24.62);
    let w = wear_world(s, &e, &seed(), &h, &water, &cl, 50.0);
    (e, h, w)
}

#[test]
fn sediment_balance_closes() {
    let s = settings();
    let (_, _, _, w) = earth(&s);
    assert!(w.eroded_m3 > 0.0);
    assert!(
        (w.eroded_m3 - w.deposited_m3).abs() <= 1e-9 * w.eroded_m3,
        "{} {}",
        w.eroded_m3,
        w.deposited_m3
    );
    let (_, _, w) = mars_at(&s, 4.5);
    assert!((w.eroded_m3 - w.deposited_m3).abs() <= 1e-9 * w.eroded_m3);
    // Dry after 1 Gyr: nothing is eroded by water later.
    assert!(w
        .epochs
        .iter()
        .filter(|x| !x.wet)
        .all(|x| x.eroded_m3 == 0.0));
}

#[test]
fn drainage_is_dendritic_and_follows_hacks_law() {
    let s = settings();
    let (_, e, _, w) = earth(&s);
    let nc = w.heights.len();
    let cell = 4.0 * sse_core::math::PI * e.reference_radius_m * e.reference_radius_m / nc as f64;
    let (mut sx, mut sy, mut sxx, mut sxy, mut n) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for c in 0..nc {
        if w.river[c] && w.area_m2[c] > 10.0 * cell && w.stream_m[c] > 0.0 {
            let (x, y) = (
                sse_core::math::ln(w.area_m2[c]),
                sse_core::math::ln(w.stream_m[c]),
            );
            sx += x;
            sy += y;
            sxx += x * x;
            sxy += x * y;
            n += 1.0;
        }
    }
    let hack = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    assert!(
        n > 50.0 && hack > 0.45 && hack < 0.8,
        "Hack exponent {hack} over {n} cells"
    );
    // Branching: river cells fed by two or more river cells.
    let mut donors = vec![0u32; nc];
    for c in 0..nc {
        let r = w.receiver[c] as usize;
        if r != c && w.river[c] {
            donors[r] += 1;
        }
    }
    let confluences = (0..nc).filter(|&c| w.river[c] && donors[c] >= 2).count();
    assert!(confluences > 10, "{confluences} confluences");
    assert!(w.lake.iter().any(|x| *x));
}

#[test]
fn no_river_runs_uphill_in_a_thousand_worlds() {
    let mut s = settings();
    s.wear.epoch_myr = 100.0;
    let (b, e) = env_of(&s, "Earth");
    let n = 8;
    let nc = 6 * n * n;
    for k in 0..1000u64 {
        let d = Draws::new(
            Seed::from_text(&format!("uphill-{k}")),
            e.address.clone(),
            Stream::new("surface.test.v1").unwrap(),
        );
        let h0: Vec<f64> = (0..nc as u64)
            .map(|i| 2000.0 * d.normal(i) + 500.0 * d.normal(nc as u64 + i))
            .collect();
        let oceans = [0.0, 0.3, 1.0, 3.0][(k % 4) as usize];
        let water = WaterHistory::steady(oceans, 1.0, 1.0);
        let cl = wet(&s, &b, &e, &water, 23.93);
        // Every tenth world is also worn for 300 Myr.
        let to = if k % 10 == 0 { 300.0 } else { 0.0 };
        let w = wear(&s, &e, n, &h0, &water, &cl, 0.0, to, k % 20 == 0);
        let h = &w.heights;
        for c in 0..nc as usize {
            // Downhill on the true surface wherever neither end is in a filled basin.
            let r = w.receiver[c] as usize;
            if r != c && !w.pit[c] && !w.pit[r] {
                assert!(
                    h[r] <= h[c] + 1e-6,
                    "world {k}: {c} -> {r} uphill {} -> {}",
                    h[c],
                    h[r]
                );
            }
            // Every path ends at an outlet, without cycles.
            let mut x = c;
            let mut steps = 0;
            while w.receiver[x] as usize != x {
                x = w.receiver[x] as usize;
                steps += 1;
                assert!(steps <= nc as usize, "world {k}: cycle from {c}");
            }
            if w.sea_level_raw_m.is_some() {
                assert!(h[x] < 1e-6, "world {k}: outlet {x} above sea level");
            }
        }
    }
}

#[test]
fn an_old_dried_world_keeps_softened_valleys() {
    let s = settings();
    let (_, _, young) = mars_at(&s, 1.0);
    let (_, _, old) = mars_at(&s, 4.5);
    let g = Grid::new(young.n);
    // Steepness around the valleys: mean height step to the four neighbours.
    let steep = |w: &Wear, cells: &[usize]| {
        cells
            .iter()
            .map(|&c| {
                g.neighbours(c)
                    .iter()
                    .map(|&x| (w.heights[x] - w.heights[c]).abs())
                    .sum::<f64>()
                    / 4.0
            })
            .sum::<f64>()
            / cells.len() as f64
    };
    let valleys: Vec<usize> = (0..young.heights.len())
        .filter(|&c| young.incision_m[c] > 100.0 && young.river[c])
        .collect();
    assert!(valleys.len() > 20, "{} valleys", valleys.len());
    let (s_young, s_old) = (steep(&young, &valleys), steep(&old, &valleys));
    assert!(s_old < s_young, "softened: {s_young} -> {s_old}");
    // Kept: the valleys are still cut into the old surface.
    let kept = valleys
        .iter()
        .filter(|&&c| old.incision_m[c] > 50.0)
        .count();
    assert!(
        kept * 2 >= valleys.len(),
        "{kept} of {} valleys kept",
        valleys.len()
    );
    assert!(old.incision_m.iter().filter(|x| **x > 100.0).count() >= valleys.len() / 2);
    assert!(old.river.iter().all(|x| !x), "no rivers on a dry world");
}

#[test]
fn the_worn_atlas_has_channels() {
    let mut s = settings();
    s.atlas.tile_samples = 32;
    let (_, e, h, w) = earth(&s);
    let a = Atlas::from_worn(&s, &e, &seed(), &h, &w, vec![]);
    let mut channels = 0;
    for f in 0..6 {
        let t = a.build(TileKey::new(f, 1, 0, 1).unwrap());
        assert_eq!(t.flow.len(), t.elevation_dm.len());
        assert!(!t.pending.iter().any(|p| p.contains("S3")));
        channels += t.flow.iter().filter(|x| **x > 0).count();
    }
    assert!(channels > 0);
    let parent = TileKey::new(2, 4, 3, 9).unwrap();
    let p = a.build(parent);
    for c in parent.children() {
        let err = downsample_error_m(&p, &a.build(c));
        assert!(err <= a.tolerance_m(c.level), "{err}");
    }
    assert_eq!(a.build(parent), p);
}

/// L7i: a shore follows the ground, not the plate grid. The wear fills a basin with sediment to its brim, so the dry
/// cells round a lake's stand as high as it does, and water drawn wherever the ground was under the level stopped at the
/// cells' square edges. The edges between kinds of rock did the same. Eight samples a cell, so an eighth of a shore's steps fall on a cell's edge by chance.
#[test]
fn shores_and_rocks_do_not_follow_the_grid() {
    let mut s = settings();
    s.atlas.tile_samples = 128;
    let (_, e, h, w) = earth(&s);
    let a = Atlas::from_worn(&s, &e, &seed(), &h, &w, vec![]);
    let per = 128 * 4 / w.n as usize;
    assert_eq!(per, 8);
    let (mut on_edge, mut steps, mut lake) = (0, 0, 0);
    let (mut rock_on_edge, mut rock_steps) = (0, 0);
    let mut hanging = 0;
    for key in (0..6).flat_map(|f| (0..16).map(move |k| TileKey::new(f, 2, k % 4, k / 4).unwrap()))
    {
        let t = a.build(key);
        let n = t.samples as usize;
        lake += t.lake_dm.iter().filter(|x| **x > 0).count();
        // Across a step both ways, on land only: the sea's coast is the ground's own.
        for (q, p) in (0..n * n).flat_map(|q| [(q, 1), (q, n)]) {
            let along = if p == 1 { q % n } else { q / n };
            if along + 1 == n || t.elevation_dm[q] <= 0 || t.elevation_dm[q + p] <= 0 {
                continue;
            }
            let edge = usize::from((along + 1) % per == 0);
            if t.material[q] != t.material[q + p] {
                rock_steps += 1;
                rock_on_edge += edge;
            }
            let wet = |k: usize| t.lake_dm.get(k).is_some_and(|x| *x > 0);
            if wet(q) != wet(q + p) {
                steps += 1;
                on_edge += edge;
                // Nothing holds water over lower ground beside it. Samples here are some 20 km
                // apart, over which a lake's outer shallows come down by about 55 m.
                let (w, dry) = if wet(q) { (q, q + p) } else { (q + p, q) };
                let level_m = f64::from(t.elevation_dm[w]) / 10.0 + f64::from(t.lake_dm[w]) / 10.0;
                hanging += usize::from(level_m - f64::from(t.elevation_dm[dry]) / 10.0 > 100.0);
            }
        }
    }
    assert!(lake > 1000 && steps > 1000, "{lake} samples, {steps} steps");
    let share = on_edge as f64 / steps as f64;
    println!("lake samples {lake}, shore steps {steps}, on a cell's edge {share:.3}");
    assert!(share < 0.2, "{share:.3} of the shore lies on the grid");
    let share = hanging as f64 / steps as f64;
    println!("water 100 m and more over the dry side: {share:.3}");
    assert!(
        share < 0.05,
        "{share:.3} of the shores hold water over lower ground"
    );
    let share = rock_on_edge as f64 / rock_steps as f64;
    println!("rock steps {rock_steps}, on a cell's edge {share:.3}");
    assert!(
        rock_steps > 1000 && share < 0.2,
        "{share:.3} of the rocks' edges lie on the grid"
    );
}

/// PQ17: a lake fills its basin to its spill level on the fine ground, so
/// inland water lies only below a lake's level (its own cell's or a
/// neighbour's) and a lake cell's ground above the level stays dry: the
/// shore follows the contour, not the coarse cell's straight edges.
#[test]
fn lakes_fill_their_basins_to_their_level() {
    let mut s = settings();
    s.atlas.tile_samples = 32;
    let (_, e, h, w) = earth(&s);
    let a = Atlas::from_worn(&s, &e, &seed(), &h, &w, vec![]);
    let grid = grid_for(&h);
    // L7i: a lake reaches at most into the cells round its own, corners too.
    let level_at = |c: usize| {
        let round = grid.neighbours(c);
        round
            .iter()
            .flat_map(|&n| grid.neighbours(n))
            .chain(round)
            .collect::<Vec<_>>()
            .iter()
            .chain(std::iter::once(&c))
            .filter(|&&n| w.lake[n])
            .map(|&n| w.level_m[n])
            .fold(f64::NEG_INFINITY, f64::max)
    };
    let (mut inland, mut dry_in_lake_cells) = (0, 0);
    // Tiles fine enough to carry the ground's own relief, over some lakes.
    let level = 5u8;
    let nt = 1u32 << level;
    let mut keys: Vec<TileKey> = (0..w.lake.len())
        .filter(|&c| w.lake[c])
        .map(|c| {
            let (f, u, v) = crate::atlas::face_of(grid.dirs[c]);
            let at = |x: f64| (((x + 1.0) * 0.5 * nt as f64) as u32).min(nt - 1);
            TileKey::new(f, level, at(u), at(v)).unwrap()
        })
        .collect();
    keys.sort_by_key(|k| (k.face, k.x, k.y));
    keys.dedup();
    for key in keys.into_iter().step_by(7).take(8) {
        let t = a.build(key);
        let n = t.samples as usize;
        let total = (n as f64) * nt as f64;
        for (q, (&cv, &dm)) in t.cover.iter().zip(&t.elevation_dm).enumerate() {
            let (j, i) = (q / n, q % n);
            let u = -1.0 + 2.0 * ((key.x as usize * n + i) as f64 + 0.5) / total;
            let v = -1.0 + 2.0 * ((key.y as usize * n + j) as f64 + 0.5) / total;
            let c = grid.cell_at(crate::atlas::direction(key.face, u, v));
            let hm = dm as f64 / 10.0;
            let water = crate::atlas::COVERS[cv as usize] == "water";
            // L7n: the sea ends where the ground rises out of it, so water
            // over the datum is a lake's, and none lies away from one.
            if water && hm > 0.05 {
                inland += 1;
                assert!(
                    hm < level_at(c) + 0.05,
                    "water at {hm} m over a lake level {}",
                    level_at(c)
                );
            }
            if w.lake[c] && hm > w.level_m[c] + 0.05 && !water {
                dry_in_lake_cells += 1;
            }
        }
    }
    assert!(inland > 0, "Earth has lakes");
    assert!(
        dry_in_lake_cells > 0,
        "a lake cell keeps its higher ground dry"
    );
}

/// L7n: the finished ground draws the sea's edge. It used to be read before the fine relief was laid on, so sand tens
/// of metres above the sea counted as water, and hollows below it beside the sea lay dry.
#[test]
fn the_sea_ends_where_the_ground_rises() {
    let mut s = settings();
    s.atlas.tile_samples = 32;
    let (_, e, h, w) = earth(&s);
    let a = Atlas::from_worn(&s, &e, &seed(), &h, &w, vec![]);
    let (mut high, mut shores) = (0, 0);
    let mut dry_beside = 0;
    for k in 0..128 {
        let t = a.build(TileKey::new(2, 5, k % 32, 3 + 7 * (k / 32)).unwrap());
        let n = t.samples as usize;
        let wet = |q: usize| crate::atlas::COVERS[t.cover[q] as usize] == "water";
        let lake = |q: usize| t.lake_dm.get(q).is_some_and(|d| *d > 0);
        let sea = |q: usize| wet(q) && !lake(q);
        let at =
            |x: u32, i: usize| -1.0 + 2.0 * ((x as usize * n + i) as f64 + 0.5) / (n as f64 * 32.0);
        // A lake thinner than its rounding has no depth to tell it by.
        let film = |q: usize| {
            let d = crate::atlas::direction(2, at(t.key.x, q % n), at(t.key.y, q / n));
            a.lake_over(d, t.elevation_dm[q] as f64 / 10.0 - 0.05)
                .is_some()
        };
        for q in 0..n * n {
            high += usize::from(sea(q) && t.elevation_dm[q] > 0 && !film(q));
            if q % n + 1 < n && sea(q) != sea(q + 1) && !lake(q) && !lake(q + 1) {
                shores += 1;
                let land = if sea(q) { q + 1 } else { q };
                dry_beside += usize::from(t.elevation_dm[land] < 0);
            }
        }
    }
    assert!(shores > 100, "the tiles hold {shores} shores");
    assert_eq!(high, 0, "sea lies over ground that stands above it");
    assert_eq!(
        dry_beside, 0,
        "of {shores} shores with ground below the sea beside it left dry"
    );
}

/// L7n: two faces of the grid read the same ground where they meet. Each looked past its edge for the cell nearest to
/// where its own next cell would lie, and near a corner of the cube that was another cell than the one beside it, so the
/// ground stepped along the edge.
#[test]
fn faces_meet_without_a_step() {
    let s = settings();
    let (_, e, h, w) = earth(&s);
    let a = Atlas::from_worn(&s, &e, &seed(), &h, &w, vec![]);
    let (mut worst, mut slope) = (0.0f64, 0.0f64);
    let near = 1e-9;
    for f in 0..6u8 {
        for k in 0..2000 {
            let v = -1.0 + 2.0 * (k as f64 + 0.5) / 2000.0;
            for side in [-1.0, 1.0] {
                for turn in [false, true] {
                    let at = |u: f64| {
                        let (u, v) = if turn { (v, u) } else { (u, v) };
                        a.height(crate::atlas::direction(f, u, v), 0).0
                    };
                    let step = (at(side * (1.0 - near)) - at(side * (1.0 + near))).abs();
                    worst = worst.max(step);
                    slope = slope.max((at(side * 0.999) - at(side)).abs());
                }
            }
        }
    }
    assert!(slope > 1.0, "the edges cross real ground: {slope} m");
    assert!(
        worst < 0.01,
        "the ground steps {worst} m where two faces meet"
    );
}

#[test]
fn golden_wear() {
    let got = crate::scenario::wear_golden();
    let path = format!(
        "{}/../../tests/golden/surface-wear.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string_pretty(&got).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path).expect("run with SSE_BLESS=1");
    assert_eq!(
        text.replace("\r\n", "\n"),
        want.replace("\r\n", "\n"),
        "golden surface-wear changed"
    );
}

/// On a world whose plates move, wear routes water and lays sediment but
/// keeps the plate history's continents; sediment counts only where it
/// still lies, and what reaches the sea builds shelves, never islands.
#[test]
fn sediment_lies_where_it_was_left_and_shelves_stay_under_water() {
    let s = settings();
    let (b, e, h, w) = earth(&s);
    let h0 = base_heights(&s, &e, &seed(), &h);
    let sl0 = sea_level(&h0, e.reference_radius_m, b.oceans).expect("a sea");
    let nc = h0.len();
    let land0 = (0..nc).filter(|&c| h0[c] >= sl0).count();
    let land = (0..nc).filter(|&c| w.heights[c] >= 0.0).count();
    assert!(
        (land as f64 - land0 as f64).abs() <= 0.02 * land0 as f64,
        "land kept: {land0} -> {land}"
    );
    // No cell that started under the sea is raised above it by sediment.
    let raised = (0..nc)
        .filter(|&c| h0[c] < sl0 && w.heights[c] >= 0.0 && w.sediment_m[c] > 10.0)
        .count();
    assert!(raised <= nc / 1000, "{raised} sea cells built into land");
    // Bare land: a cover of sediment on part of it, crystalline rock elsewhere.
    let covered = (0..nc)
        .filter(|&c| w.heights[c] >= 0.0 && w.sediment_m[c] > 10.0)
        .count() as f64
        / land.max(1) as f64;
    assert!(
        (0.15..0.7).contains(&covered),
        "sediment-covered share of land {covered}"
    );
}

/// W9: rivers carry runoff, glaciers sit where snow outlasts the summer, and
/// dunes lie where the wind moves sand on dry ground, on wet and dry worlds.
#[test]
fn rivers_glaciers_and_dunes_read_the_one_climates_water_and_wind() {
    let s = settings();
    let (_, _, _, w) = earth(&s);
    let g = Grid::new(w.n);
    let lat = |c: usize| sse_core::math::asin(g.dirs[c][2].clamp(-1.0, 1.0)).to_degrees();
    let nc = w.heights.len();
    let land: Vec<usize> = (0..nc).filter(|&c| w.heights[c] >= 0.0).collect();
    let dunes: Vec<f64> = land
        .iter()
        .filter(|&&c| w.dunes[c])
        .map(|&c| lat(c))
        .collect();
    let ice: Vec<f64> = land
        .iter()
        .filter(|&&c| w.glaciated[c])
        .map(|&c| lat(c))
        .collect();
    eprintln!(
        "Earth land {} dunes {} (lat {:?}) glaciated {} rivers {}",
        land.len(),
        dunes.len(),
        dunes
            .iter()
            .map(|x| x.round())
            .collect::<Vec<_>>()
            .get(..dunes.len().min(20)),
        ice.len(),
        w.river.iter().filter(|x| **x).count()
    );
    assert!(!dunes.is_empty(), "Earth's deserts have dunes");
    // Nearly all in the dry belts; a few in a range's lee further out, as in
    // Patagonia.
    let belts = dunes.iter().filter(|l| l.abs() < 45.0).count();
    assert!(belts * 20 >= dunes.len() * 19, "dunes in the dry belts");
    // Glaciers: a larger share of the land poleward, and near the equator
    // only on high mountains (the tropical snow line is near 5 km).
    let share = |lo: f64, hi: f64| {
        let cs: Vec<usize> = land
            .iter()
            .cloned()
            .filter(|&c| (lo..hi).contains(&lat(c).abs()))
            .collect();
        cs.iter().filter(|&&c| w.glaciated[c]).count() as f64 / cs.len().max(1) as f64
    };

    let polar = share(60.0, 90.0);
    // SE1: 0.9 before the shores of polar land warmed in summer as real ones do (real Earth: about half).
    assert!(polar > 0.85, "ice on {polar} of polar land");
    assert!(share(0.0, 15.0) < share(30.0, 45.0));
    let tropical_low = land
        .iter()
        .filter(|&&c| lat(c).abs() < 15.0 && w.glaciated[c])
        .map(|&c| w.heights[c])
        .fold(f64::INFINITY, f64::min);
    assert!(
        tropical_low > 4000.0,
        "tropical glacier at {tropical_low} m"
    );
    assert!(!ice.is_empty());
    assert!(land.iter().any(|&c| w.runoff_m_yr[c] > 0.0));
    // Each land cell's climate label, read off its own numbers.
    for a in ["ice-cap", "rainforest", "temperate"] {
        assert!(
            land.iter().any(|&c| w.climate_map.area(c) == a),
            "Earth has {a}"
        );
    }
    assert!(land
        .iter()
        .any(|&c| w.climate_map.area(c) == "desert" || w.climate_map.area(c) == "rainless"));
    assert!((0..nc).all(|c| w.heights[c] >= 0.0 || w.climate_map.area(c).is_empty()));
    // Mars, dry for 3.5 Gyr: no runoff now, dunes from the wind alone.
    let (_, _, m) = mars_at(&s, 4.5);
    assert!(m.runoff_m_yr.iter().all(|x| *x == 0.0));
    assert!(m.dunes.iter().any(|x| *x), "Mars has dunes");
}

/// W9 part 2: with an orbit history, the ice edge advances and retreats:
/// cells near it spend part of each cycle under ice and record advances
/// (moraines), cells far inside or outside it record none.
/// Climate zones and extremes ("Show climate zones and extremes"): one zone
/// code per land cell, none under the sea, and each extreme the most or
/// least of the world's own land, read again here from the one climate.
#[test]
fn climate_zones_and_extremes_read_the_worlds_own_land() {
    let s = settings();
    let (b, e) = env_of(&s, "Earth");
    let h = history(&s, &e, &seed(), b.age_gyr);
    let water = WaterHistory::steady(b.oceans, b.pressure_bar, b.age_gyr);
    let cl = wet(&s, &b, &e, &water, 23.93);
    let w = wear_world(&s, &e, &seed(), &h, &water, &cl, b.magma_end_myr);
    let cm = &w.climate_map;
    let g = Grid::new(w.n);
    let nc = g.len();
    assert_eq!(cm.code.len(), nc);
    assert_eq!(cm.codes_text().chars().count(), nc);
    let land: Vec<usize> = (0..nc).filter(|&c| w.heights[c] >= 0.0).collect();
    assert!((0..nc).all(|c| (w.heights[c] >= 0.0) == (cm.code[c] > 0)));
    assert!((cm.shares().iter().sum::<f64>() - 1.0).abs() < 1e-9);
    // As the climate map works it out, to the last bit.
    let lat =
        |c: usize| sse_core::math::asin(g.dirs[c][2].clamp(-1.0, 1.0)) * 180.0 / sse_core::math::PI;
    let dry: Vec<bool> = w.heights.iter().map(|h| *h >= 0.0).collect();
    let share = crate::rain::on_cells(&s, &cl, e.reference_radius_m, &g, &w.heights, &dry);
    let here = |c: usize| cl.water_with(&s.climate, lat(c), w.heights[c], share[c]);
    let roles: Vec<&str> = cm.extremes.iter().map(|x| x.role.as_str()).collect();
    assert_eq!(
        roles,
        crate::climate_map::ROLES
            .iter()
            .map(|r| r.0)
            .collect::<Vec<_>>(),
        "a wet world with seasons and winds has every extreme"
    );
    let get = |r: &str| cm.extremes.iter().find(|x| x.role == r).unwrap();
    let max_t = land.iter().map(|&c| here(c).t_k).fold(f64::MIN, f64::max);
    let min_t = land.iter().map(|&c| here(c).t_k).fold(f64::MAX, f64::min);
    let max_p = land
        .iter()
        .map(|&c| here(c).precip_m_yr)
        .fold(f64::MIN, f64::max);
    let min_p = land
        .iter()
        .map(|&c| here(c).precip_m_yr)
        .fold(f64::MAX, f64::min);
    assert_eq!(get("hottest").value, max_t);
    assert_eq!(get("coldest").value, min_t);
    assert_eq!(get("wettest").value, max_p);
    assert_eq!(get("driest").value, min_p);
    for x in &cm.extremes {
        let c = x.cell as usize;
        assert!(cm.code[c] > 0, "{} stands on land", x.role);
        assert_eq!(cm.area(c), x.area);
        assert!(!x.because.is_empty());
    }
    assert!(lat(get("hottest").cell as usize).abs() < lat(get("coldest").cell as usize).abs());
    assert!(get("widest-swing").value > get("steadiest").value);
    // The register lists them as places, by role.
    let mut reg = crate::named::Register {
        address: e.address.to_string(),
        epoch_myr: 0.0,
        level: 0,
        features: vec![],
        renames: vec![],
    };
    reg.add_climate_extremes(&e.address, cm);
    let f = reg
        .get("climate@hottest")
        .expect("the hottest place is a feature");
    assert_eq!(
        (f.kind.as_str(), f.original_name.as_str()),
        ("climate", "Hottest place")
    );
    assert_eq!(f.remarkable, vec!["hottest place".to_string()]);
    // Mars, dry now: temperatures still differ, nothing falls, so no wettest or driest.
    let (_, _, m) = mars_at(&s, 4.5);
    let mr: Vec<&str> = m
        .climate_map
        .extremes
        .iter()
        .map(|x| x.role.as_str())
        .collect();
    assert!(mr.contains(&"hottest") && mr.contains(&"coldest"), "{mr:?}");
    assert!(
        !mr.contains(&"wettest") && !mr.contains(&"driest"),
        "{mr:?}"
    );
}

#[test]
fn an_orbit_history_moves_the_ice_edge() {
    use sse_climate::forcing::{MoonPull, OrbitTrack, TrackSample};
    let s = settings();
    let (b, e) = env_of(&s, "Earth");
    let h = history(&s, &e, &seed(), b.age_gyr);
    let water = WaterHistory::steady(b.oceans, b.pressure_bar, b.age_gyr);
    let mut cl = wet(&s, &b, &e, &water, 23.93);
    let s3 = -18.85 / 3600.0 * sse_core::math::PI / 180.0;
    let track = OrbitTrack {
        samples: (0..=200)
            .map(|k| {
                let t = f64::from(k) * 2000.0;
                TrackSample {
                    t_yr: t,
                    e: 0.0167,
                    varpi: 0.0,
                    incl: 0.035,
                    node: s3 * t,
                }
            })
            .collect(),
        source: "one inclination mode".into(),
    };
    let moon = [MoonPull {
        mass_kg: 7.342e22,
        a_m: 3.844e8,
    }];
    cl.ice_ages = Some(crate::climate::ice_ages(
        &s,
        &b,
        &cl,
        &track,
        &moon,
        b.age_gyr * 1000.0,
    ));
    let w = wear_world(&s, &e, &seed(), &h, &water, &cl, b.magma_end_myr);
    let nc = w.heights.len();
    let edge = (0..nc)
        .filter(|&c| w.heights[c] >= 0.0 && w.ice_share[c] > 0.0 && w.ice_share[c] < 1.0)
        .count();
    let moraines = (0..nc)
        .filter(|&c| w.glacial_advances_per_myr[c] > 0.0)
        .count();
    assert!(edge > 0 && moraines > 0, "edge {edge} moraines {moraines}");
    // Advances only where the ice comes and goes.
    assert!((0..nc)
        .all(|c| w.glacial_advances_per_myr[c] == 0.0
            || (w.ice_share[c] > 0.0 && w.ice_share[c] < 1.0)));
}

/// The edges and lengths of a grid on a body of radius `r` (as `wear` builds them).
fn grid_edges(n: u32, r: f64) -> (std::collections::BTreeSet<(usize, usize)>, Vec<f64>) {
    let g = Grid::new(n);
    let mut edges = std::collections::BTreeSet::new();
    for c in 0..g.len() {
        for x in g.neighbours(c) {
            if x != c {
                edges.insert((c.min(x), c.max(x)));
            }
        }
    }
    let lens = edges
        .iter()
        .map(|&(a, b)| {
            let (p, q) = (g.dirs[a], g.dirs[b]);
            let d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
            (sse_core::math::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) * r).max(1.0)
        })
        .collect();
    (edges, lens)
}

fn rough(nc: usize, k: &str) -> Vec<f64> {
    let d = Draws::new(
        Seed::from_text(k),
        "u:t/sys:1/body:0".parse().unwrap(),
        Stream::new("surface.test.v1").unwrap(),
    );
    (0..nc as u64).map(|i| 1000.0 * d.normal(i)).collect()
}

/// The implicit solve gives the surface the explicit steps give, where both
/// can run: a grid fine enough that one epoch needs hundreds of explicit
/// steps, on a body sized so the epoch only partly smooths its largest
/// features (a degree-2 bulge decays by about e^-1) while it wipes out the
/// cell-scale roughness. Stated tolerance: the heights differ by under 2% of
/// what the epoch changed (RMS), and the total height is kept to a part in a
/// billion.
#[test]
fn implicit_slopes_match_the_explicit_steps() {
    let n = 48;
    let kappa = 10.0;
    let dt = 1.0e8;
    // kappa dt / R^2 = 1/6: the degree-2 mode's rate l(l+1) kappa / R^2 times dt is 1.
    let r = sse_core::math::sqrt(6.0 * kappa * dt);
    let (edges, lens) = grid_edges(n, r);
    let g = Grid::new(n);
    let noise = rough(g.len(), "implicit-vs-explicit");
    let h0: Vec<f64> = g
        .dirs
        .iter()
        .zip(&noise)
        .map(|(d, e)| 3000.0 * (3.0 * d[2] * d[2] - 1.0) + 1500.0 * d[0] * d[1] + 0.3 * e)
        .collect();
    let lmin = lens.iter().copied().fold(f64::INFINITY, f64::min);
    let sub = sse_core::math::ceil(dt * kappa / (lmin * lmin) / 0.2) as u32;
    assert!(
        sub > EXPLICIT_STEPS_MAX && sub < 5000,
        "{sub} explicit steps"
    );
    let mut he = h0.clone();
    relax_explicit(&mut he, &edges, &lens, kappa, dt, sub, &mut |_| {});
    let mut hi = h0.clone();
    let got = relax_implicit(
        &mut hi,
        &edges,
        &lens,
        kappa * dt,
        IMPLICIT_STEPS,
        &mut |_| {},
    );
    assert_eq!(got.steps, IMPLICIT_STEPS);
    let rms = |v: &mut dyn Iterator<Item = f64>| {
        let (s, k) = v.fold((0.0, 0.0), |(s, k), x| (s + x * x, k + 1.0));
        sse_core::math::sqrt(s / k)
    };
    let changed = rms(&mut he.iter().zip(&h0).map(|(a, b)| a - b));
    let apart = rms(&mut he.iter().zip(&hi).map(|(a, b)| a - b));
    assert!(
        changed > 500.0,
        "the epoch changed the surface: {changed} m"
    );
    assert!(
        apart < 0.02 * changed,
        "implicit {apart} m from explicit, of {changed} m changed"
    );
    let (s0, si): (f64, f64) = (h0.iter().sum(), hi.iter().sum());
    assert!(
        (s0 - si).abs() <= 1e-9 * h0.iter().map(|x| x.abs()).sum::<f64>(),
        "total height kept: {s0} vs {si}"
    );
}

/// Small bodies stay fast: an epoch of slope relaxation on a Phobos-sized
/// grid (11 km, 64 cells a face) costs under 12,000 edge sweeps and under a tenth of the
/// explicit steps it replaces, and the Moon still takes the explicit steps
/// exactly as before.
#[test]
fn slope_relaxation_on_a_small_body_is_cheap() {
    // The surface grid base-surface uses (cells_per_face 64).
    let n = 64;
    let kappa = 10.0;
    let dt = 1.0e8;
    let (edges, lens) = grid_edges(n, 11.0e3);
    let mut h = rough(6 * (n * n) as usize, "phobos-cost");
    let got = relax_slopes(&mut h, &edges, &lens, kappa, dt, &mut |_| {});
    assert_eq!(got.steps, IMPLICIT_STEPS, "the implicit solve");
    let lmin = lens.iter().copied().fold(f64::INFINITY, f64::min);
    let explicit = sse_core::math::ceil(dt * kappa / (lmin * lmin) / 0.2) as u64;
    assert!(
        got.sweeps < 12_000 && got.sweeps * 10 < explicit,
        "{} sweeps for one epoch on an 11 km body, against {explicit} explicit steps",
        got.sweeps
    );
    let (edges, lens) = grid_edges(n, 1.7374e6);
    let mut h = rough(6 * (n * n) as usize, "moon-cost");
    let got = relax_slopes(&mut h, &edges, &lens, kappa, dt, &mut |_| {});
    assert!(
        got.steps <= EXPLICIT_STEPS_MAX,
        "the Moon keeps the explicit steps"
    );
    assert_eq!(got.sweeps, got.steps as u64);
}

/// The creep rates reach the settings from the data sheet: the measured lunar
/// rate and the fudge register's wet and wind rates, in SI.
#[test]
fn creep_rates_come_from_the_sheet() {
    let s = settings();
    let myr = crate::creep::MYR_S;
    assert!(
        (s.creep.dry_m2_s * myr - 5.5).abs() < 1e-9,
        "{}",
        s.creep.dry_m2_s
    );
    assert!((s.creep.wet_m2_s * myr - 5.0e4).abs() < 1e-6);
    assert!((s.creep.air_m2_s_pa * 1.0e5 * myr - 100.0).abs() < 1e-9);
    let k = |w: f64, p: f64| crate::creep::diffusivity(&s.creep, w, p) * crate::creep::YR_S;
    // Airless ground creeps a few millionths of a m² a year; wet ground hundreds of
    // thousands of times faster; Mars's thin air adds little.
    assert!(k(0.0, 0.0) < 1.0e-5, "{}", k(0.0, 0.0));
    assert!(
        k(1.0, 1.0e5) > 0.01 && k(1.0, 1.0e5) < 0.1,
        "{}",
        k(1.0, 1.0e5)
    );
    assert!(k(0.0, 600.0) < 2.0 * k(0.0, 0.0));
}

/// A dry airless world keeps the relief its impacts gave it: four billion
/// years of regolith creep, even at the grid's effective rate, leave cell-scale
/// roughness on Vesta nine-tenths standing (measured 0.97). One coarse-grid
/// rate for every world, as before, left 0.02 of it.
#[test]
fn a_dry_airless_world_keeps_its_relief() {
    let s = settings();
    let (b, e) = env_of(&s, "Vesta");
    let n = 16;
    let nc = Grid::new(n).len();
    let h0 = rough(nc, "vesta-relief");
    let water = WaterHistory::steady(0.0, 0.0, b.age_gyr);
    let cl = wet(&s, &b, &e, &water, 5.34);
    let w = wear(&s, &e, n, &h0, &water, &cl, 0.0, 4000.0, false);
    let rms = |h: &[f64]| {
        let mean = h.iter().sum::<f64>() / h.len() as f64;
        (h.iter().map(|x| (x - mean) * (x - mean)).sum::<f64>() / h.len() as f64).sqrt()
    };
    let kept = rms(&w.heights) / rms(&h0);
    assert!(kept > 0.9, "relief kept {kept}");
}

/// L7k: a coast has bays and headlands at the sizes between a plate cell and the generated detail. Counted in boxes of 2
/// and of 32 samples, the straight slope between a land cell and a sea cell gave 9.4 small boxes for each large one, with
/// 0.149 of the coast along the grid (chance: 0.125). The land's share and the sea's room hold.
#[test]
fn a_coast_wanders_and_the_sea_keeps_its_room() {
    let mut s = settings();
    s.atlas.tile_samples = 128;
    let (_, e, h, w) = earth(&s);
    let a = Atlas::from_worn(&s, &e, &seed(), &h, &w, vec![]);
    let (m, per) = (128usize, 8);
    let (mut land, mut all, mut deep) = (0.0, 0.0, 0.0);
    let (mut steps, mut edge) = (0, 0);
    let mut boxes = [0usize; 2];
    for key in (0..6).flat_map(|f| (0..16).map(move |k| TileKey::new(f, 2, k % 4, k / 4).unwrap()))
    {
        let t = a.build(key);
        let sea: Vec<bool> = t.elevation_dm.iter().map(|h| *h < 0).collect();
        for q in 0..m * m {
            // How much ground a sample stands for: the face grid's stretch, up to a factor.
            let at = |tile: u32, i: usize| {
                let u = -1.0 + 2.0 * ((tile as usize * m + i) as f64 + 0.5) / (4 * m) as f64;
                sse_core::math::tan(u * sse_core::math::PI / 4.0)
            };
            let (u, v) = (at(key.x, q % m), at(key.y, q / m));
            let r = 1.0 + u * u + v * v;
            let da = (1.0 + u * u) * (1.0 + v * v) / (r * sse_core::math::sqrt(r));
            all += da;
            if sea[q] {
                deep += da * -f64::from(t.elevation_dm[q]) / 10.0;
            } else {
                land += da;
            }
            for (p, x) in [(1, q % m), (m, q / m)] {
                if x + 1 < m && sea[q] != sea[q + p] {
                    steps += 1;
                    edge += usize::from((x + 1) % per == 0);
                }
            }
        }
        for (k, n) in [2, 32].into_iter().zip(&mut boxes) {
            for c in 0..(m / k) * (m / k) {
                let (x, y) = (c % (m / k) * k, c / (m / k) * k);
                let wet = (0..k * k)
                    .filter(|i| sea[(y + i / k) * m + x + i % k])
                    .count();
                *n += usize::from(wet > 0 && wet < k * k);
            }
        }
    }
    let (share, room) = (land / all, deep / all);
    let (on_grid, winds) = (
        f64::from(edge as u32) / f64::from(steps),
        boxes[0] as f64 / boxes[1] as f64,
    );
    println!("land {share:.4}, sea {room:.1} m over the globe; {on_grid:.3} on the grid, {winds:.2} small boxes to a large");
    assert!(on_grid < 0.14, "{on_grid:.3} of the coast lies on the grid");
    assert!(
        winds > 10.0,
        "a coast of {winds:.2} small boxes to a large one is smooth"
    );
    // Without the wander: 0.2170 and 2556.5 m.
    assert!((share - 0.2170).abs() < 0.005, "land {share:.4}");
    assert!((room / 2556.5 - 1.0).abs() < 0.005, "sea {room:.1} m");
}
