//! Light down a column (FH2): energy is kept where nothing absorbs, a thick
//! absorbing column glows as a black body (Kirchhoff), and gas that absorbs
//! nothing sends out nothing however hot it is.

use crate::descent::{solve, Layer, Lighting, Particles};

const WL: [f64; 3] = [450e-9, 550e-9, 650e-9];

fn layer(t_k: f64, tau: f64, omega: f64) -> Layer {
    Layer {
        t_k,
        gas_tau: vec![tau; 3],
        gas_omega: vec![omega; 3],
        particles: None,
    }
}

fn light(star: f64, deep_t_k: f64) -> Lighting {
    Lighting {
        wavelengths_m: WL.to_vec(),
        star: vec![star; 3],
        mu0: 1.0,
        deep_t_k,
        ground: None,
    }
}

#[test]
fn where_nothing_absorbs_all_the_light_comes_back_up() {
    let layers: Vec<Layer> = (0..20).map(|_| layer(0.0, 0.5, 1.0)).collect();
    let f = solve(&layers, &light(1000.0, 0.0)).unwrap();
    for w in 0..3 {
        // A conservative column over a conservative deep air sends back what falls on it.
        assert!((f.up[0][w] - 1000.0).abs() < 2.0, "{:?}", f.up[0]);
        // The beam only ever dims going down; what it loses is scattered, never lost.
        for i in 1..f.direct.len() {
            assert!(f.direct[i][w] <= f.direct[i - 1][w]);
            assert!(f.direct[i][w] + f.down[i][w] > 0.0);
        }
    }
    // Deep down the beam is gone and the light is all scattered.
    assert!(
        f.direct[20][0] < 1e-3 * 1000.0 && f.down[20][0] > 10.0,
        "{:?} {:?}",
        f.direct[20],
        f.down[20]
    );
}

#[test]
fn a_thick_absorbing_column_glows_as_a_black_body() {
    let t = 1500.0;
    let layers: Vec<Layer> = (0..10).map(|_| layer(t, 5.0, 0.0)).collect();
    let f = solve(&layers, &light(0.0, t)).unwrap();
    for (w, l) in WL.iter().enumerate() {
        let black = std::f64::consts::PI * crate::planck(*l, t);
        assert!(
            ((f.up[0][w] - black) / black).abs() < 1e-3,
            "{} vs {black}",
            f.up[0][w]
        );
    }
}

#[test]
fn gas_that_absorbs_nothing_sends_out_nothing() {
    let t = 3000.0;
    let layers: Vec<Layer> = (0..10).map(|_| layer(t, 3.0, 1.0)).collect();
    let f = solve(&layers, &light(0.0, t)).unwrap();
    for (w, l) in WL.iter().enumerate() {
        // Only the deep air's stand-in (a layer a million deep, not an endless one) lets a trace out.
        let black = std::f64::consts::PI * crate::planck(*l, t);
        for i in 0..=10 {
            assert!(
                f.up[i][w] < 1e-5 * black && f.down[i][w] < 1e-5 * black,
                "{i} {w}: {} {}",
                f.up[i][w],
                f.down[i][w]
            );
        }
    }
}

#[test]
fn a_deck_shades_what_lies_under_it() {
    // A little absorption in the gas, or light trapped between the deck and a
    // deep air that loses nothing would in the end fill the space under it.
    let clear: Vec<Layer> = (0..10).map(|_| layer(150.0, 0.05, 0.98)).collect();
    let mut decked = clear.clone();
    decked[4].particles = Some(Particles {
        tau: vec![20.0; 3],
        omega: vec![0.999; 3],
        asymmetry: 0.85,
        cover: 1.0,
    });
    let a = solve(&clear, &light(1000.0, 150.0)).unwrap();
    let b = solve(&decked, &light(1000.0, 150.0)).unwrap();
    // Under the deck less light arrives; over it more comes back up.
    let (under_a, under_b) = (a.direct[6][1] + a.down[6][1], b.direct[6][1] + b.down[6][1]);
    // Forward-scattering cloud lets much of it through as diffuse light (g = 0.85).
    assert!(under_b < 0.8 * under_a, "{under_b} vs {under_a}");
    assert!(b.up[0][1] > a.up[0][1]);
    assert!(b.direct[6][1] < 1e-6 * 1000.0);
    // Half cover lets the beam through the gaps.
    decked[4].particles.as_mut().unwrap().cover = 0.5;
    let c = solve(&decked, &light(1000.0, 150.0)).unwrap();
    assert!((c.direct[6][1] / a.direct[6][1] - 0.5).abs() < 0.01);
}

#[test]
fn ground_sends_back_its_share_and_keeps_the_rest() {
    let mut l = light(1.0, 0.0);
    l.ground = Some(0.1);
    // Clear air over ground: what comes up is a tenth of what comes down.
    let clear = Layer {
        t_k: 300.0,
        gas_tau: vec![0.0; l.wavelengths_m.len()],
        gas_omega: vec![1.0; l.wavelengths_m.len()],
        particles: None,
    };
    let f = solve(&[clear], &l).unwrap();
    for w in 0..l.wavelengths_m.len() {
        let down = f.direct[1][w] + f.down[1][w];
        assert!((f.up[1][w] / down - 0.1).abs() < 1e-9, "{}", f.up[1][w]);
    }
}
