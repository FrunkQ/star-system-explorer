//! V9w6: the web's fine strands and its gas.

use crate::cosmology::Cosmology;
use crate::estimate::Estimates;
use crate::haloes::Haloes;
use crate::scenario::{base_cosmology_pack, CosmologyPack};
use crate::strands::{crowding, halo_gas, thin_gas, GasTable};
use crate::web::{Cache, Web, WebParams};
use crate::web_light::{cube_galaxies, cube_haloes, WebLightParams};
use sse_core::{Address, Seed};

fn world(octaves: u32) -> (Cosmology, CosmologyPack, Web) {
    world_of("g3", octaves)
}

fn world_of(seed: &str, octaves: u32) -> (Cosmology, CosmologyPack, Web) {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).unwrap();
    let c = Cosmology::new(cp.params.clone());
    let w = Web::new(
        &c,
        WebParams {
            octaves: cp.web.octaves.min(octaves),
            ..cp.web.clone()
        },
        &Seed::from_text(seed),
        &Address::universe(seed).unwrap(),
    )
    .unwrap();
    (c, cp, w)
}

#[test]
fn small_strands_are_held_and_the_big_ones_move_as_they_did() {
    let (c, _, w) = world(16);
    let d = c.growth(1.0);
    let g = w.octave_growths(d, 15);
    assert_eq!(g.len(), w.params.octaves as usize);
    for (j, x) in g.iter().enumerate() {
        if j as u32 <= w.truncation(d) {
            assert_eq!(*x, d, "octave {j} is still about linear");
        }
    }
    assert!(g.windows(2).all(|p| p[1] <= p[0]), "{g:?}");
    // The spread of a cluster-size and a dwarf-size octave today: 1.4 and 4.1.
    assert!(g[3] > 0.6 && g[3] < 0.8 && g[7] < 0.3, "{g:?}");
}

#[test]
fn a_cube_of_strands_is_each_place_moved_alone() {
    let (c, _, w) = world(16);
    let (centre, extent, n) = ([13.0, -40.0, 7.5], 100.0, 16);
    let g = w.octave_growths(c.growth(1.0), w.finest_octave(extent / 16.0));
    let cube = w.strands(centre, extent, n, &g);
    assert_eq!(cube, w.strands(centre, extent, n, &g), "the same twice");
    let mut cache = Cache::default();
    let cell = extent / 16.0;
    // The step differences the pull over a parcel and one place over a quarter
    // of its octave's lattice, so they agree to a share of a parcel, not to bits.
    let mut off: f64 = 0.0;
    for i in [0_usize, 777, 2000, 4095] {
        let q: [f64; 3] = std::array::from_fn(|k| {
            let at = i / 16_usize.pow(k as u32) % 16;
            centre[k] + cell * (at as f64 + 0.5) - 0.5 * extent
        });
        let p = w.stranded(&mut cache, q, &g);
        for k in 0..3 {
            off = off.max((p[k] - centre[k] - f64::from(cube[3 * i + k])).abs());
        }
    }
    assert!(off < cell, "{off} Mpc apart, a parcel is {cell}");
}

#[test]
fn there_is_structure_finer_than_the_step_stopped_at() {
    let (c, _, w) = world(16);
    let n = 96;
    let run = |upto: u32| {
        let at = w.strands([0.0; 3], 100.0, n, &w.octave_growths(c.growth(1.0), upto));
        let d = crowding(&at, 100.0, n);
        (at, d)
    };
    // How much the density changes between neighbouring lines of sight 2 Mpc
    // apart, through a slab 12 Mpc deep: what an eye reads as fine strands.
    let grain = |at: &[f32]| {
        let g = 50;
        let mut sky = vec![0.0_f64; g * g];
        for p in at.chunks_exact(3).filter(|p| p[2].abs() < 6.0) {
            let i = |x: f32| ((x + 50.0) / 2.0).floor();
            let (x, y) = (i(p[0]), i(p[1]));
            if x >= 0.0 && y >= 0.0 && x < g as f32 && y < g as f32 {
                sky[y as usize * g + x as usize] += 1.0;
            }
        }
        let mean = sky.iter().sum::<f64>() / sky.len() as f64;
        let mut sum = 0.0;
        for y in 1..g - 1 {
            for x in 1..g - 1 {
                let v = |a: usize, b: usize| sky[b * g + a] / mean;
                let round = v(x - 1, y) + v(x + 1, y) + v(x, y - 1) + v(x, y + 1);
                sum += (v(x, y) - round / 4.0).abs();
            }
        }
        sum / ((g - 2) * (g - 2)) as f64
    };
    let (coarse, _) = run(2);
    let (at, fine) = run(w.finest_octave(100.0 / 96.0));
    println!("grain {} was {}", grain(&at), grain(&coarse));
    assert!(grain(&at) > 1.3 * grain(&coarse));
    assert!(fine.iter().all(|x| x.is_finite() && *x >= 0.0));
    // A cube nothing moved in is even everywhere.
    let still = crowding(&w.strands([0.0; 3], 100.0, 8, &[0.0]), 100.0, 8);
    assert!(still.iter().all(|x| (x - 1.0).abs() < 1e-3), "{still:?}");
}

fn at(t: &GasTable, x: f64) -> f64 {
    t.temperature_k[((x - t.from) / t.step).round() as usize]
}

#[test]
fn gas_is_warm_in_strands_and_hot_in_clusters() {
    let (c, _, _) = world(4);
    let thin = thin_gas();
    assert!((at(&thin, 0.0) - 1e4).abs() < 1.0, "the mean density");
    // Ten times the mean: 5e5 K (Davé et al. 2001).
    assert!((at(&thin, 1.0) / 5.01e5 - 1.0).abs() < 0.01);
    let hot = halo_gas(&c, 1.0);
    // A cluster of 10^15 Suns is about 7 keV, 8e7 K; our halo's about 7e5 K.
    let (cluster, ours) = (at(&hot, 15.0), at(&hot, 12.0));
    assert!(cluster > 5e7 && cluster < 1.2e8, "{cluster}");
    assert!(ours > 4e5 && ours < 1.2e6, "{ours}");
    // Its whole mark: 10^15 Suns with 16% gas is about 1e-4 Mpc^2.
    let mpc2 = (1e6 * sse_core::sheet::PC) * (1e6 * sse_core::sheet::PC);
    let y = hot.mark_m2[28] * 0.157e15 / mpc2;
    assert!(y > 5e-5 && y < 3e-4, "{y} Mpc^2");
}

#[test]
fn galaxies_sit_on_the_fine_strands() {
    let (c, cp, w) = world(4);
    let (_, _, fine) = world(16);
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: Seed::from_text("g3"),
        universe: Address::universe("g3").unwrap(),
    };
    let lp = WebLightParams {
        floor_msun: 1e12,
        ..cp.web_light.clone()
    };
    let es = Estimates::new(&hs, &cp.galaxy, lp.floor_msun, cp.haloes.max_mass);
    let g = fine.octave_growths(c.growth(1.0), fine.finest_octave(60.0 / 48.0));
    let own = cube_haloes(&hs, lp.floor_msun, [0.0; 3], 60.0);
    let read = |s| cube_galaxies(&hs, &own, &cp.galaxy, &es, &lp, 1.0, 3, s);
    let (plain, on) = (read(None), read(Some((&fine, g.as_slice()))));
    assert_eq!(plain.len(), on.len(), "the same galaxies");
    let grid = crowding(&fine.strands([0.0; 3], 60.0, 48, &g), 60.0, 48);
    let mean = grid.iter().sum::<f32>() / grid.len() as f32;
    assert!(mean > 1.0);
    // How much matter lies within 1.5 Mpc of each.
    let cube = fine.strands([0.0; 3], 60.0, 48, &g);
    let near = |v: &[crate::web_light::WebGalaxy]| {
        let mut sum = 0;
        for x in v.iter().take(60) {
            for p in cube.chunks_exact(3) {
                let d2: f64 = (0..3)
                    .map(|k| f64::from(p[k]) - x.position[k])
                    .map(|d| d * d)
                    .sum();
                sum += usize::from(d2 < 2.25);
            }
        }
        sum
    };
    assert!(near(&on) > near(&plain), "{} {}", near(&on), near(&plain));
}

/// The matter near the way from one place to another, and near as many places
/// on the straight line.
fn matter_near(w: &Web, d: f64, from: [f64; 3], to: [f64; 3]) -> (usize, usize) {
    let way = w.route(d, from, to).expect("far enough to travel");
    // The matter near the way, against the same number of places on the
    // straight line between its ends.
    let (extent, n) = (240.0, 96);
    let at = w.strands(
        [0.0; 3],
        extent,
        n,
        &w.octave_growths(d, w.finest_octave(2.5)),
    );
    let near = |q: &[f64; 3]| {
        at.chunks_exact(3)
            .filter(|p| (0..3).all(|k| (f64::from(p[k]) - q[k]).abs() < 4.0))
            .count()
    };
    let along: usize = way.iter().map(near).sum();
    let last = (way.len() - 1) as f64;
    let straight: usize = (0..way.len())
        .map(|i| near(&[0, 1, 2].map(|k| from[k] + (to[k] - from[k]) * i as f64 / last)))
        .sum();
    println!("{} points, matter {along} against {straight}", way.len());
    (along, straight)
}

#[test]
fn a_route_keeps_to_the_strands() {
    let (c, _, w) = world(16);
    let d = c.growth(1.0);
    let (from, to) = ([0.0, 0.0, 0.0], [90.0, -60.0, 40.0]);
    let way = w.route(d, from, to).expect("far enough to travel");
    assert!((8..=40).contains(&way.len()), "{}", way.len());
    assert_eq!((way[0], way[way.len() - 1]), (from, to));
    assert!(way.windows(2).all(|p| p[0] != p[1]));
    // A way to fly: it never turns back on itself for long. Several ends, so one
    // lucky pair does not pass it.
    for to in [
        to,
        [-70.0, 50.0, 20.0],
        [30.0, 40.0, -60.0],
        [0.0, -45.0, 5.0],
    ] {
        let way = w.route(d, from, to).unwrap();
        let leg = |a: &[f64; 3], b: &[f64; 3]| {
            let v = [0, 1, 2].map(|k| b[k] - a[k]);
            sse_core::math::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
        };
        let long: f64 = way.windows(2).map(|p| leg(&p[0], &p[1])).sum();
        println!("{} times the straight line", long / leg(&from, &to));
        assert!(long < 1.6 * leg(&from, &to), "{to:?}: {long}");
    }
    // Over several universes, as one way may happen on a crowded line.
    let (mut along, mut straight) = (0, 0);
    for seed in ["g3", "a1", "b2", "c4", "d5", "e6"] {
        let (c, _, w) = world_of(seed, 16);
        let (a, s) = matter_near(&w, c.growth(1.0), from, to);
        along += a;
        straight += s;
    }
    assert!(along > 2 * straight, "{along} {straight}");
    assert!(w.route(d, from, [5.0, 5.0, 5.0]).is_none(), "too near");
}
