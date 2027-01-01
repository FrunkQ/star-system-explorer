use super::*;

fn air(list: &[(&str, f64)]) -> BTreeMap<String, f64> {
    list.iter().map(|(g, x)| ((*g).into(), *x)).collect()
}

/// A world under the Sun: starlight, share of it sent back, heat of its own
/// (W/m2), gravity, pressure (Pa), a mole of its air (kg).
fn under([f, albedo, own, g, pa, molar]: [f64; 6]) -> Under {
    Under {
        starlight_w_m2: f,
        star_k: 5772.0,
        glows_k: sse_physics::warmth::glow_k(f, albedo, own),
        gravity_m_s2: g,
        ground_pa: pa,
        molar_kg: molar,
        dry: true,
    }
}

fn earth() -> (BTreeMap<String, f64>, Under) {
    let gases = [
        ("n2", 0.78),
        ("o2", 0.2095),
        ("ar", 0.0093),
        ("co2", 4.2e-4),
        ("ch4", 1.0e-6),
        ("h2o", 4.0e-6),
    ];
    let mut w = under([1361.0, 0.3, 0.0, 9.81, 101325.0, 0.02896]);
    w.dry = false;
    (air(&gases), w)
}

/// Measured warmth of the high air of worlds unlike each other, held to one
/// sum with nothing set for any of them. Each row: pressure (Pa), what was
/// measured (K), how near the sum must come.
#[test]
fn one_sum_gives_the_high_air_of_every_world() {
    let (e, we) = earth();
    let worlds = [
        (
            "Earth",
            e,
            we,
            vec![
                (10000.0, 210.0, 12.0),
                (1000.0, 228.0, 20.0),
                (100.0, 268.0, 15.0),
                (10.0, 231.0, 15.0),
            ],
        ),
        (
            "Mars",
            air(&[("co2", 0.95), ("n2", 0.027), ("ar", 0.02), ("o2", 0.0016)]),
            under([590.0, 0.25, 0.0, 3.71, 610.0, 0.0434]),
            vec![(100.0, 175.0, 15.0)],
        ),
        (
            "Titan",
            air(&[("n2", 0.984), ("ch4", 0.0148), ("h2", 0.001)]),
            under([14.9, 0.265, 0.0, 1.35, 146700.0, 0.0278]),
            vec![(10000.0, 72.0, 5.0), (100.0, 165.0, 12.0)],
        ),
        (
            "Jupiter",
            air(&[("h2", 0.862), ("he", 0.136), ("ch4", 0.002)]),
            under([50.3, 0.343, 5.4, 24.8, 100000.0, 0.0023]),
            vec![
                (10000.0, 110.0, 8.0),
                (1000.0, 156.0, 12.0),
                (100.0, 165.0, 12.0),
            ],
        ),
        (
            "Neptune",
            air(&[("h2", 0.80), ("he", 0.19), ("ch4", 0.001)]),
            under([1.51, 0.29, 0.43, 11.2, 100000.0, 0.0026]),
            vec![(10000.0, 52.0, 6.0), (100.0, 130.0, 18.0)],
        ),
    ];
    for (name, gases, w, seen) in worlds {
        let h = high(&gases, &w).unwrap();
        eprintln!(
            "{name}: {:?}",
            h.pa.iter()
                .zip(&h.t_k)
                .step_by(4)
                .map(|(p, t)| format!("{p:.3}:{t:.0}"))
                .collect::<Vec<_>>()
        );
        for (pa, k, near) in seen {
            let t = h.at(pa);
            assert!(
                (t - k).abs() <= near,
                "{name} at {pa} Pa: {t:.1} K, measured {k}"
            );
        }
    }
}

#[test]
fn ozone_gathers_where_it_is_seen_to() {
    let (gases, w) = earth();
    let h = high(&gases, &w).unwrap();
    let most = h.ozone.iter().fold(0.0, |a: f64, b| a.max(*b));
    let i = h.ozone.iter().position(|x| *x == most).unwrap();
    eprintln!("{most:e} at {} Pa", h.pa[i]);
    // Measured: 8 to 10 parts in a million at 5 to 10 hPa.
    assert!((5.0e-6..1.2e-5).contains(&most) && (300.0..1500.0).contains(&h.pa[i]));
}

/// The same air with its oxygen gone has no warm layer.
#[test]
fn without_oxygen_there_is_no_warm_layer() {
    let (mut gases, w) = earth();
    gases.remove("o2");
    let h = high(&gases, &w).unwrap();
    assert!(h.at(100.0) < h.at(10000.0) + 10.0, "{h:?}");
    assert!(h.ozone.iter().all(|x| *x == 0.0));
}

#[test]
fn no_air_no_answer() {
    let (gases, mut w) = earth();
    w.ground_pa = 0.0;
    assert_eq!(high(&gases, &w).unwrap(), High::default());
    let (_, mut w) = earth();
    w.starlight_w_m2 = 0.0;
    assert!(high(&gases, &w).unwrap().t_k.iter().all(|t| *t < 215.0));
}

#[test]
fn it_is_quick() {
    let (gases, w) = earth();
    let from = std::time::Instant::now();
    for _ in 0..20 {
        high(&gases, &w).unwrap();
    }
    eprintln!("{:?} each", from.elapsed() / 20);
}
