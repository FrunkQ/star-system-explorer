//! GH4b: how a torn satellite's stars string out, turn back and mix.

use crate::gh3_tests::{world, World};
use crate::gh4_tests::fed_remains;
use crate::infall::{coast, Host, OrbitParams, GYR};
use crate::remains::{blobs, shells, Batch, Blob, Cache, Component, RemainsParams};
use sse_core::math as m;

fn len(x: [f64; 3]) -> f64 {
    m::sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2])
}

/// Stars on strands, and all of them.
fn on_strands(b: &[Blob]) -> (f64, f64) {
    let on = b.iter().filter(|b| b.strand.is_some());
    (on.map(|b| b.stars).sum(), b.iter().map(|b| b.stars).sum())
}

/// 1e8 suns let go at once at 10 Gyr, `r` kpc out, going `out` kpc/Gyr
/// outwards and `round` round the host, off a satellite of tidal scale `scale`.
fn one(host: &Host, r: f64, out: f64, round: f64, scale: f64) -> Component {
    let orbit = coast(
        host,
        10.0,
        ([r, 0.0, 0.0], [out, round, 0.0]),
        &OrbitParams::default(),
    );
    let batch = Batch {
        stars: 1.0e8,
        starts_s: 1.0 * GYR,
        ends_s: 1.0 * GYR,
        leaves_s: 1.0 * GYR,
        scale,
        orbit,
        ..Batch::default()
    };
    Component {
        fell_gyr: 9.0,
        stars_msun: 1.0e8,
        lost: vec![(10.0, 0.0), (10.0, 1.0e8)],
        batches: vec![batch],
        ..Component::default()
    }
}

fn host_of(w: &World) -> std::sync::Arc<Host> {
    fed_remains(w, "gh3", 1.0e12, "x3").host
}

/// The fault this package fixed: galaxies that tore satellites apart in the
/// last few billion years had next to nothing on streams or shells (17,000
/// suns of 6 billion in host x0). These two big hosts did so 1 Gyr ago.
#[test]
fn torn_satellites_leave_streams_and_shells() {
    let w = world();
    for (mass, name, least) in [
        (1.0e13, "x1", 1.0e8),
        (1.0e13, "x4", 1.0e8),
        (1.0e12, "x4", 1.0e6),
    ] {
        let f = fed_remains(&w, "gh3", mass, name);
        let a = f.galaxy.assembled.as_ref().unwrap();
        let (op, rp) = a.shapes_with.as_ref().unwrap();
        let (on, all) = on_strands(&blobs(&a.components, op, rp, f.galaxy.now.t_gyr));
        assert!(on > least, "{mass:e} {name}: {on:.2e} of {all:.2e}");
        assert!(on < all, "{mass:e} {name}: nothing has mixed");
    }
}

/// One budget: at every time what a satellite has lost and what it still
/// holds add up to the stars it brought, and the shapes hold what was lost.
#[test]
fn stars_are_never_made_or_lost() {
    let w = world();
    let f = fed_remains(&w, "gh3", 1.0e12, "x1");
    let a = f.galaxy.assembled.as_ref().unwrap();
    let (op, rp) = a.shapes_with.as_ref().unwrap();
    let mut both = 0;
    for k in 0..60 {
        let t = 2.0 + 0.19 * f64::from(k);
        let shapes = blobs(&a.components, op, rp, t);
        for (i, c) in a.components.iter().enumerate() {
            let sat = a.satellites.iter().find(|s| s.from == c.from).unwrap();
            let whole = c.stars_msun / sat.fate.leaving.iter().map(|l| l.share).sum::<f64>();
            let out: f64 = shapes
                .iter()
                .filter(|b| b.component == i)
                .map(|b| b.stars)
                .sum();
            assert!(
                (out - c.lost_by(t)).abs() <= 1.0e-9 * whole,
                "{} at {t}: {out:e} drawn, {:e} lost",
                c.from,
                c.lost_by(t)
            );
            let Some((_, kept)) = sat.at(t) else { continue };
            assert!(
                (out / whole + kept - 1.0).abs() < 1.0e-9,
                "{} at {t}: {} out, {kept} kept",
                c.from,
                out / whole
            );
            both += usize::from(out > 0.0);
        }
    }
    assert!(both > 50, "too few satellites seen losing stars: {both}");
}

/// A small satellite's thin stream outlives a big one's broad one (Johnston
/// et al. 2001; Helmi and White 1999).
#[test]
fn a_thin_stream_outlives_a_thick_one() {
    let w = world();
    let h = host_of(&w);
    let (op, rp) = (OrbitParams::default(), RemainsParams::default());
    let share = |scale: f64, t: f64| {
        let c = one(&h, 20.0, 0.0, 170.0, scale);
        let (on, all) = on_strands(&blobs(&[c], &op, &rp, 10.0 + t));
        on / all
    };
    assert!(share(0.02, 4.0) > 0.99, "thin: {}", share(0.02, 4.0));
    assert!(share(0.5, 0.1) > 0.9, "thick, young: {}", share(0.5, 0.1));
    assert!(share(0.5, 4.0) < 0.05, "thick, old: {}", share(0.5, 4.0));
}

/// The same stars let go on a plunging orbit turn back at several sharp
/// edges, each lap at its own distance and more of them as time goes by, and
/// on a round one at none.
#[test]
fn a_plunging_orbit_leaves_nested_shells() {
    let w = world();
    let h = host_of(&w);
    let (op, rp) = (OrbitParams::default(), RemainsParams::default());
    let radial = one(&h, 40.0, 0.0, 12.0, 0.15);
    let o = &radial.batches[0].orbit;
    assert!(o.peri_kpc < 0.1 * o.apo_kpc, "{} {}", o.peri_kpc, o.apo_kpc);
    let radial = [radial];
    let young = shells(&radial, &op, &rp, 12.0).len();
    let mut s = shells(&radial, &op, &rp, 13.7);
    s.sort_by(|a, b| b.radius_kpc.total_cmp(&a.radius_kpc));
    // They multiply as the strand winds.
    assert!(young >= 2 && s.len() > young, "{young} then {s:?}");
    for p in s.windows(2) {
        assert!(p[1].radius_kpc < 0.99 * p[0].radius_kpc, "{p:?}");
    }
    for x in &s {
        assert!(x.thick_kpc < 0.15 * x.radius_kpc, "{x:?}");
        assert!((len(x.dir) - 1.0).abs() < 1.0e-9 && x.stars > 0.0, "{x:?}");
    }
    assert!(s.iter().map(|x| x.stars).sum::<f64>() <= 1.0e8 * (1.0 + 1.0e-9));
    let round = one(&h, 20.0, 0.0, 200.0, 0.15);
    assert!(shells(&[round], &op, &rp, 12.0).is_empty());
}

/// Played at 100 million years a second a frame is about 2 million years:
/// nothing on a stream jumps between two of them.
#[test]
fn a_stream_moves_smoothly() {
    let w = world();
    let h = host_of(&w);
    let (op, rp) = (OrbitParams::default(), RemainsParams::default());
    let c = [one(&h, 30.0, 0.0, 150.0, 0.1)];
    let mut was: Option<[f64; 3]> = None;
    for k in 0..400 {
        let t = 10.0 + 0.0005 * f64::from(k) * 4.0;
        let b = blobs(&c, &op, &rp, t);
        let lead = b.first().unwrap().at;
        let trail = b.iter().rfind(|b| b.strand.is_some()).unwrap().at;
        // The two ends' middle: moves at orbital speed at most.
        let mid = [0, 1, 2].map(|j| 0.5 * (lead[j] + trail[j]));
        if let Some(p) = was {
            let step = len([0, 1, 2].map(|j| mid[j] - p[j]));
            assert!(step < 2.0, "{step} kpc in 2 Myr at {t}");
        }
        was = Some(mid);
        // And its density anywhere is finite and never below nothing.
        let d = Cache::default().density(&c, &op, &rp, lead, t);
        assert!(d.is_finite() && d > 0.0, "{d} at {t}");
    }
}
