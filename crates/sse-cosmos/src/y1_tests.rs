//! Y1 checks: the count tree (night sky design section 4.2, table row Y1).

use crate::envelope::{EnvelopeParams, GalaxyEnvelope, GreenParams};
use crate::g3_tests::{milky_way_like, world};
use crate::star_tree::TreeWalk;
use crate::stars::*;
use sse_core::{Address, Seed};

macro_rules! setup {
    ($st:ident, $now:ident, $sun:ident, $now_myr:ident) => {
        let (c, w) = world();
        let (g, d) = milky_way_like(&c, &w);
        let env = GalaxyEnvelope {
            galaxy: &g,
            disc: &d,
            params: EnvelopeParams::default(),
            seed: Seed::from_text("g4"),
            address: Address::universe("g4").unwrap(),
            remains: Default::default(),
            texture: Default::default(),
            arms: Default::default(),
            layers: Default::default(),
        };
        let $st = Stars {
            env: &env,
            green: GreenParams::default(),
            params: StarParams::default(),
            seed: Seed::from_text("g5"),
            galaxy: Address::universe("g5").unwrap(),
        };
        let $now = $st.frame_of(g.now.t_gyr * 1000.0);
        #[allow(unused)]
        let $now_myr = $now as f64 * $st.params.frame_myr;
        let $sun = [env.sun_radius_kpc() * 1000.0, 0.0, 0.0];
    };
}

/// Per-cell counts are Poisson about G5's envelope mean: chi-squared over
/// 4,000 cells, and the totals agree.
#[test]
fn cell_counts_are_poisson_about_the_envelope() {
    setup!(st, now, sun, now_myr);
    let walk = TreeWalk::new(&st, now);
    let classes = st.params.class_edges_lsun.len() + 1;
    let c0 = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    let (mut chi2, mut n_sum, mut mu_sum, mut cells) = (0.0, 0.0, 0.0, 0usize);
    // A slab through the plane, so the counts run from crowded to sparse.
    for dx in 0..20 {
        for dy in 0..10 {
            for dz in -10..10 {
                let cell = [c0[0] + dx, c0[1] + dy, c0[2] + dz];
                let n: u64 = (0..classes)
                    .map(|k| walk.cell_count(cell, k).unwrap())
                    .sum();
                let mu = st.expected(cell, now);
                chi2 += (n as f64 - mu) * (n as f64 - mu) / mu;
                n_sum += n as f64;
                mu_sum += mu;
                cells += 1;
            }
        }
    }
    let nf = cells as f64;
    let sd = sse_core::math::sqrt(2.0 * nf);
    println!(
        "{cells} cells: chi2 {chi2:.0} (expect {nf} ± {sd:.0}), counts {n_sum} against {mu_sum:.0}"
    );
    assert!(
        (chi2 - nf).abs() < 5.0 * sd,
        "chi2 {chi2} over {cells} cells"
    );
    assert!(
        (n_sum - mu_sum).abs() < 5.0 * sse_core::math::sqrt(mu_sum),
        "{n_sum} {mu_sum}"
    );
}

/// A bright star a sky walk finds 1 kpc away is the very star the cell draw
/// gives there, and of the class the walk asked for.
#[test]
fn a_bright_star_found_from_afar_is_the_cell_draws_star() {
    setup!(st, now, sun, now_myr);
    // The class from 1,000 L☉ up to the next edge.
    let bright = st.params.class_of(1000.0);
    let walk = TreeWalk::new(&st, now);
    let found = walk.cells_within(bright, sun, 1000.0).unwrap();
    assert!(!found.is_empty(), "no stars of 1,000 L☉ class within 1 kpc");
    let t0 = now_myr;
    for (cell, n) in found.iter().take(5) {
        let only = TreeWalk::new(&st, now).draw(*cell, Some(bright)).unwrap();
        assert_eq!(only.len() as u64, *n);
        let all = st.cell(*cell, now, &[]).unwrap();
        for s in &only {
            assert!(all.contains(s), "the sky's star is the cell's star");
            // A class is by the star's state at the Sun's metals (the class
            // draws pick a mass before its metals), so check by that state:
            // its own metals move it a few per cent, across a narrow band's
            // edge now and then.
            let l = st
                .params
                .state(s.mass_msun, t0 / 1000.0 - s.birth_gyr)
                .luminosity_lsun;
            assert_eq!(st.params.class_of(l), bright, "L {l}");
        }
    }
}

/// The walk reads the envelope in proportion to the stars it finds, not to
/// the volume: doubling the radius multiplies the volume by eight, and the
/// reads per star found stay within the eight children read per level.
#[test]
fn a_sky_walk_costs_what_it_finds() {
    setup!(st, now, sun, now_myr);
    let bright = st.params.class_of(1000.0);
    let mut rows = vec![];
    for r in [250.0, 500.0] {
        let walk = TreeWalk::new(&st, now);
        let found: u64 = walk
            .cells_within(bright, sun, r)
            .unwrap()
            .iter()
            .map(|x| x.1)
            .sum();
        let cells = 4.19 * r * r * r / 1000.0;
        rows.push((r, found, walk.reads(), cells));
    }
    println!("{rows:?}");
    for (_, found, reads, cells) in &rows {
        // Eight children read per level walked, per star, plus the roots.
        let bound = 8 * (st.params.tree_depth as usize + 1) * (*found as usize + 1) + 600;
        assert!(*reads <= bound, "{reads} reads for {found} stars");
        assert!(
            (*reads as f64) < *cells,
            "{reads} reads against {cells} cells"
        );
    }
    // Eight times the volume, about eight times the stars and the reads.
    let (a, b) = (&rows[0], &rows[1]);
    let per_star = |r: &(f64, u64, usize, f64)| r.2 as f64 / r.1.max(1) as f64;
    assert!(per_star(b) < 1.5 * per_star(a), "{rows:?}");
}

/// A rare bright class is drawn inside its class, never by the fallback:
/// the search keeps to the corner of mass and age where the class lives.
#[test]
fn a_rare_bright_class_is_drawn_in_its_class() {
    setup!(st, now, sun, now_myr);
    // The band holding 30,000 L☉.
    let rare = st.params.class_of(3.0e4);
    let walk = TreeWalk::new(&st, now);
    let found = walk.cells_within(rare, sun, 1500.0).unwrap();
    assert!(!found.is_empty(), "no star over 30,000 L☉ within 1.5 kpc");
    let t0 = now_myr;
    for (cell, _) in found.iter().take(8) {
        for s in walk.draw(*cell, Some(rare)).unwrap() {
            let l = st
                .params
                .state(s.mass_msun, t0 / 1000.0 - s.birth_gyr)
                .luminosity_lsun;
            assert_eq!(st.params.class_of(l), rare, "L {l}");
        }
    }
}

/// Cells drawn in any order, in one walk or many, give the same stars.
#[test]
fn the_tree_is_order_independent() {
    setup!(st, now, sun, now_myr);
    let c0 = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    let cells = [
        c0,
        [c0[0] + 70, c0[1] - 3, c0[2] + 1],
        [c0[0] - 64, c0[1], c0[2] - 5],
    ];
    let a = TreeWalk::new(&st, now);
    let one: Vec<_> = cells.iter().map(|c| a.draw(*c, None).unwrap()).collect();
    let b = TreeWalk::new(&st, now);
    let mut other: Vec<_> = cells
        .iter()
        .rev()
        .map(|c| b.draw(*c, None).unwrap())
        .collect();
    other.reverse();
    assert_eq!(one, other);
    for (c, s) in cells.iter().zip(&one) {
        let mut s = s.clone();
        s.sort_by(|a, b| a.address.cmp(&b.address));
        assert_eq!(st.cell(*c, now, &[]).unwrap(), s);
    }
}

/// F17: the dust sits in clouds (Spitzer 1968). Over many sight lines the
/// mean extinction is the gas's, but a short line is usually clear and now
/// and then crosses a cloud, as the real sky within a few hundred pc is
/// (the smooth fog dimmed every near star alike). Lines through the same
/// stretch of space meet the same clouds.
#[test]
fn the_dust_sits_in_clouds() {
    use crate::sky::SkyParams;
    setup!(st, now, sun, now_myr);
    let cloudy = SkyParams::default();
    let fog = SkyParams {
        clouds: vec![],
        ..SkyParams::default()
    };
    let rays = 2000;
    for (len, clear_share) in [(60.0, 0.4), (600.0, 0.0)] {
        let (mut mc, mut mf, mut clear) = (0.0, 0.0, 0);
        for i in 0..rays {
            // Directions spread over the plane and a little out of it.
            let phi = 2.0 * std::f64::consts::PI * (i as f64 + 0.5) / rays as f64;
            let b = 0.3 * ((i * 7919 % rays) as f64 / rays as f64 - 0.5);
            // Each from its own place: lines from one place share the
            // clouds round it, so their mean is that place's, not the gas's.
            let from = [
                sun[0] + 1500.0 * (i % 40) as f64 / 40.0 - 750.0,
                sun[1] + 1500.0 * (i / 40) as f64 / 50.0 - 750.0,
                0.0,
            ];
            let to = [
                from[0] + len * sse_core::math::cos(phi) * sse_core::math::cos(b),
                from[1] + len * sse_core::math::sin(phi) * sse_core::math::cos(b),
                from[2] + len * sse_core::math::sin(b),
            ];
            let c = st.dust_av(from, to, now_myr, &cloudy);
            let f = st.dust_av(from, to, now_myr, &fog);
            assert!(f > 0.0);
            mc += c;
            mf += f;
            if c == 0.0 {
                clear += 1;
            }
        }
        let (mc, mf) = (mc / rays as f64, mf / rays as f64);
        println!("{len} pc: cloudy mean {mc}, fog mean {mf}, clear {clear}");
        // The mean is kept (a whole number of clouds scatters it).
        assert!((mc / mf - 1.0).abs() < 0.15, "{mc} against {mf}");
        assert!(clear as f64 >= clear_share * rays as f64, "{clear} clear");
    }
    // Lines through the same stretch of space meet the same clouds: from
    // one place, a farther star on the same line is never less dimmed than
    // a nearer one (the fog's arithmetic, and now the clouds', grow with
    // the line).
    let mut checked = 0;
    for i in 0..400 {
        let phi = 0.0157 * i as f64;
        let dir = [sse_core::math::cos(phi), sse_core::math::sin(phi), 0.02];
        let at = |r: f64| {
            [
                sun[0] + r * dir[0],
                sun[1] + r * dir[1],
                sun[2] + r * dir[2],
            ]
        };
        for (r, k) in [(30.0, 1.04), (30.0, 1.3), (120.0, 1.02), (400.0, 1.1)] {
            let a1 = st.dust_av(sun, at(r), now_myr, &cloudy);
            let a2 = st.dust_av(sun, at(r * k), now_myr, &cloudy);
            if a1 > 0.0 {
                checked += 1;
                assert!(a2 >= a1, "{r} pc: {a1}, then {a2} at {k} times");
            }
        }
    }
    assert!(checked > 0);
}

/// Half-magnitude bands: each edge a factor 10^0.2 above the last, the
/// decades exact, from 0.1 L☉ to under 10^6 L☉.
#[test]
fn the_bands_are_half_a_magnitude_wide() {
    let e = half_magnitude_edges(0.1, 1.0e6);
    assert_eq!(e.len(), 35);
    assert_eq!(e[0], 0.1);
    assert_eq!(e[5], 1.0);
    assert_eq!(e[20], 1000.0);
    for w in e.windows(2) {
        let mag = 2.5 * sse_core::math::log10(w[1] / w[0]);
        assert!((mag - 0.5).abs() < 1e-9, "{w:?}");
    }
    assert_eq!(StarParams::default().class_edges_lsun, e);
}

/// A leaf draw searches a class only in its corners of mass and age, so a
/// star of the class outside them could never be drawn and the draw would
/// no longer be on condition of its class. Every point of a grid far finer
/// than the corners' (in the IMF's unit, finest in the bright tail, and in
/// log age) lies in the corners of its own class, but for newborn white
/// dwarfs, which cool through a band in under a million years.
#[test]
fn every_star_of_a_class_lies_in_its_corners() {
    use crate::star_tree::Corners;
    let p = StarParams::default();
    let t = 13.0;
    let classes = p.class_edges_lsun.len() + 1;
    let corners = Corners::of(&p, t * crate::patch::GYR_S, classes);
    let m = sse_core::math::pow;
    let mut us: Vec<f64> = (0..400).map(|i| (i as f64 + 0.5) / 400.0).collect();
    us.extend((0..400).map(|i| 1.0 - m(10.0, -2.0 - 4.0 * (i as f64 + 0.5) / 400.0)));
    let ages: Vec<f64> = (0..700)
        .map(|k| 1.0e-4 * m(t / 1.0e-4, (k as f64 + 0.5) / 700.0))
        .collect();
    let mut outside = vec![];
    for u in &us {
        let mass = imf_quantile(&p, *u);
        for age in &ages {
            let c = p.class_of(p.state(mass, *age).luminosity_lsun);
            let k = corners.age_edges.partition_point(|e| e <= age) - 1;
            let inside = corners.runs[c]
                .iter()
                .any(|(u0, u1, kk)| *kk == k && u0 <= u && u <= u1);
            if !inside {
                outside.push((*u, *age, c, mass));
            }
        }
    }
    // The one place allowed: a white dwarf in the first few million years
    // of its cooling, when it falls through a band in under a million years
    // (fudge F34; the class shares' own grid misses it the same way).
    let strays: Vec<_> = outside
        .iter()
        .filter(|(_, age, _, mass)| {
            let dead = p.lifetime_gyr(*mass) * (1.0 + p.giant_share);
            p.state(*mass, *age).phase != "white dwarf" || *age - dead > 0.01
        })
        .collect();
    assert!(
        strays.is_empty() && outside.len() * 100_000 <= us.len() * ages.len(),
        "{} of {} points outside their class's corners ({} not newborn white dwarfs), first {:?}",
        outside.len(),
        us.len() * ages.len(),
        strays.len(),
        strays.first().copied().or(outside.first())
    );
}
