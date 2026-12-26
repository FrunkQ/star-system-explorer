//! RV1: river valleys.

use super::*;
use crate::atlas::Atlas;
use crate::scenario::{fixtures, settings};
use crate::survey::{survey_world, Survey, SurveyOptions};
use sse_core::draw::Seed;

/// The kernel's quick survey of a fixture, with a change to its settings.
fn surveyed(name: &str, f: impl Fn(&mut crate::SurfaceSettings)) -> Survey {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .expect("fixture")
        .body;
    let mut s = crate::detail::orbit_settings(&settings());
    s.atlas.tile_samples = 32;
    f(&mut s);
    survey_world(
        &s,
        &b,
        &Seed::from_text("sse.survey-fixture"),
        b.age_gyr,
        &SurveyOptions::default(),
    )
    .expect("survey")
}

/// What the valleys look like, world by world.
#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn census_of_valleys() {
    for n in [32, 64] {
        let name = format!("Earth, {n} cells a face");
        let sv = surveyed("Earth", |s| s.plates.cells_per_face = n);
        let t = std::time::Instant::now();
        let a: &Atlas = &sv.atlas;
        let ps = a.plates.as_ref().unwrap();
        let (Some(v), Some(net)) = (&ps.valleys, &ps.net) else {
            println!("{name}: no valleys");
            continue;
        };
        let mut rows: Vec<(f64, usize)> = (0..v.worn_heights.len())
            .filter(|&c| net.bed(c))
            .map(|c| (net.flow_m3_s(c), c))
            .collect();
        rows.sort_by(|a, b| b.0.total_cmp(&a.0));
        let lift: Vec<f64> = ps
            .heights
            .iter()
            .zip(&v.worn_heights)
            .map(|(a, b)| a - b)
            .collect();
        println!(
            "{name}: {} reaches, span {:.0} km, most lift {:.1} m, near lists {}",
            v.reaches.len(),
            v.span_m / 1000.0,
            lift.iter().fold(0.0f64, |a, b| a.max(*b)),
            v.near.len(),
        );
        for k in 0..12 {
            let i = k * (rows.len() - 1) / 11;
            let (q, c) = rows[i];
            let r = v
                .reaches
                .iter()
                .find(|r| r.from == ps.grid.dirs[c])
                .unwrap();
            println!(
                "  Q {q:8.0} land {:6.0} floor {:6.0} next {:6.0} half {:6.0} m flank {:.2} wide {:7.0} m head {}",
                v.worn_heights[c], r.ends[0].floor_m, r.ends[1].floor_m, r.ends[0].half_m, r.ends[0].flank, r.ends[0].wide_m, net.is_head(c)
            );
        }
        // Cross-sections at the ground's own level, mid reach.
        for k in [0usize, 5, 20, 60, 150, 400] {
            let Some(&(q, c)) = rows.get(k) else { continue };
            let rc = net.receiver(c);
            let (pa, pb) = (ps.grid.dirs[c], ps.grid.dirs[rc]);
            let mid = unit([pa[0] + pb[0], pa[1] + pb[1], pa[2] + pb[2]]);
            let f = sub(pb, pa);
            let side = unit([
                mid[1] * f[2] - mid[2] * f[1],
                mid[2] * f[0] - mid[0] * f[2],
                mid[0] * f[1] - mid[1] * f[0],
            ]);
            let floor = a.level_for(100.0);
            let mut hs = a.heights(floor);
            let line: Vec<String> = [
                -20.0, -8.0, -4.0, -2.0, -1.0, -0.5, -0.2, 0.0, 0.2, 0.5, 1.0, 2.0, 4.0, 8.0,
                20.0f64,
            ]
            .iter()
            .map(|km| {
                let w = km * 1000.0 / a.radius_m;
                let p = v.on_ground(unit([
                    mid[0] + w * side[0],
                    mid[1] + w * side[1],
                    mid[2] + w * side[2],
                ]));
                format!("{:.0}", hs.at(p))
            })
            .collect();
            println!("  across Q {q:.0}: {}", line.join(" "));
        }
        let t2 = std::time::Instant::now();
        let key = crate::atlas::TileKey::new(0, 4, 7, 9).unwrap();
        for _ in 0..4 {
            std::hint::black_box(a.build(key));
        }
        println!("  four builds {:?}, all {:?}", t2.elapsed(), t.elapsed());
    }
}

/// The test Earth at the full grid, with valleys and without.
fn pair() -> (Survey, Survey) {
    let fine = |s: &mut crate::SurfaceSettings| s.plates.cells_per_face = 64;
    (
        surveyed("Earth", fine),
        surveyed("Earth", |s| {
            fine(s);
            s.valleys.wander_cells = 0.0;
        }),
    )
}

/// The block on a river of known size: H = K sqrt(Q) S of the river's own
/// fall, so the river and the valley share the whole height between them.
#[test]
fn a_floor_shares_the_fall_between_river_and_valley() {
    let run = |sediment: f64, taken: f64| {
        let x = [1500.0, 100.0, 72_000.0, 900.0, sediment, taken];
        sse_physics::run("sse.surface.river_valley", &x).unwrap()[0]
    };
    let relief = sse_physics::setting("sse.surface.river_valley", "relief").unwrap();
    let floor = run(0.0, f64::MAX);
    let h = relief * m::sqrt(900.0) * (floor - 100.0) / 72_000.0;
    assert!((1500.0 - floor - h).abs() < 1e-9, "{floor} {h}");
    assert!(floor > 100.0 && floor < 1500.0);
    // A plain of sediment holds hardly any valley, and no more rock leaves
    // than wear took.
    assert!(run(500.0, f64::MAX) > 1250.0);
    assert_eq!(run(0.0, 0.0), 1500.0);
}

/// Every river's level falls or holds all the way down, and no floor is above
/// its land or, on a world with a sea, below it.
#[test]
fn no_river_runs_uphill() {
    let (sv, _) = pair();
    let ps = sv.atlas.plates.as_ref().unwrap();
    let v = ps.valleys.as_ref().expect("valleys");
    // Enough of them to mean something: the made-up Earth has 351.
    assert!(v.reaches.len() > 200, "{}", v.reaches.len());
    let mut deep = 0;
    for r in &v.reaches {
        for w in r.floor_m.windows(2) {
            assert!(w[1] <= w[0], "{:?}", r.floor_m);
        }
        assert!(r.floor_m[STEPS] >= 0.0, "{:?}", r.floor_m);
    }
    for (c, h) in v.worn_heights.iter().enumerate() {
        let net = ps.net.as_ref().unwrap();
        if net.bed(c) {
            let r = v.reaches.iter().find(|r| r.from == ps.grid.dirs[c]);
            let f = r.expect("a reach a channel").ends[0].floor_m;
            assert!(f <= *h, "{f} {h}");
            deep += usize::from(h - f > 300.0);
        }
    }
    assert!(deep > 50, "deep valleys: {deep}");
}

/// The channel drawn at a site lies on its valley's floor, falls all the
/// way, and the ground beside it climbs.
#[test]
fn the_channel_lies_on_the_valley_floor() {
    let (sv, _) = pair();
    let gs = crate::ground::settings();
    let w = crate::ground::GroundWorld::of(&sv, &gs).expect("ground");
    let ps = sv.atlas.plates.as_ref().unwrap();
    let v = ps.valleys.as_ref().unwrap();
    let net = ps.net.as_ref().unwrap();
    // The deepest valleys, half way along.
    let mut by: Vec<(f64, usize)> = v
        .reaches
        .iter()
        .enumerate()
        .map(|(k, r)| {
            let c = ps.grid.cell_at(r.from);
            (v.worn_heights[c] - r.ends[0].floor_m, k)
        })
        .collect();
    by.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut seen = 0;
    for &(_, k) in by.iter().take(12) {
        let r = &v.reaches[k];
        if !net.bed(ps.grid.cell_at(r.from)) {
            continue;
        }
        let d = v.on_ground(unit([
            r.from[0] + 0.3 * r.along[0],
            r.from[1] + 0.3 * r.along[1],
            r.from[2] + 0.3 * r.along[2],
        ]));
        let (la, lo) = (
            m::asin(d[2]).to_degrees(),
            m::atan2(d[1], d[0]).to_degrees(),
        );
        let rivers = crate::atlas::rivers::at_site(&w, la, lo, 3000.0);
        let floor = r.floor_at(0.3);
        let Some(near) = rivers.iter().flat_map(|x| &x.vertices).min_by(|a, b| {
            let off =
                |x: &&crate::atlas::rivers::Vertex| (x.lat_deg - la).abs() + (x.lon_deg - lo).abs();
            off(a).total_cmp(&off(b))
        }) else {
            panic!("no river at {la} {lo}");
        };
        // A volcano in the way is cut through: only the noise of a sample is left.
        assert!(
            (near.bank_m - floor).abs() < 5.0,
            "{} {floor} at {la} {lo}, {} rivers",
            near.bank_m,
            rivers.len()
        );
        for x in &rivers {
            assert!(x.vertices.windows(2).all(|w| w[1].z_m <= w[0].z_m));
        }
        seen += 1;
    }
    assert!(seen >= 6, "{seen}");
}

/// What the valleys take is given back: the land's mean height, over the
/// whole world, stays within a few metres of the wear's own.
#[test]
fn the_land_keeps_its_mean_height() {
    let (with, without) = pair();
    let n = 60_000;
    let (mut a, mut b, mut land, mut most) = (0.0, 0.0, 0.0, 0.0f64);
    let oct = with.atlas.octaves_at(9);
    for i in 0..n {
        // An even spiral over the sphere.
        let z = 1.0 - (2.0 * i as f64 + 1.0) / n as f64;
        let r = m::sqrt(1.0 - z * z);
        let w = 2.399963229728653 * i as f64;
        let d = [r * m::cos(w), r * m::sin(w), z];
        let h = with.atlas.height(d, oct).0;
        let (x, y) = (
            with.atlas.carved_last(d, h, oct),
            without.atlas.height(d, oct).0,
        );
        if y > 0.0 {
            a += x;
            b += y;
            land += 1.0;
            most = most.max(y - x);
        }
    }
    let (a, b) = (a / land, b / land);
    assert!(most > 600.0, "the deepest cut met: {most}");
    assert!(
        (a - b).abs() < 0.02 * b,
        "mean land {a} with valleys, {b} without"
    );
}

/// A measured world keeps its map: no drawn valley is cut into it.
#[test]
fn real_ground_is_left_alone() {
    let (sv, plain) = pair();
    let (a, b) = (&sv.atlas, &plain.atlas);
    let ps = a.plates.as_ref().unwrap();
    assert_eq!(
        ps.valleys.as_ref().unwrap().worn_heights,
        b.plates.as_ref().unwrap().heights
    );
    // No valleys asked for: the same ground as before there were any.
    assert!(b.plates.as_ref().unwrap().valleys.is_none());
}
