use crate::blast::{scar, Blaster, Feet, Moment, Scar, Soil};
use crate::scenario::settings;

/// Coming straight down from `from_m` at a speed that eases to `end_m_s` at the ground.
fn down(from_m: f64, end_m_s: f64, thrust_n: f64) -> Vec<Moment> {
    let (mut h, mut t, mut out) = (from_m, 0.0, vec![]);
    while h > 0.0 {
        out.push(Moment {
            after_s: t,
            height_m: h,
            thrust_n,
        });
        h -= (h * 0.07).clamp(end_m_s, 3.0) * 0.1;
        t += 0.1;
    }
    out
}

fn moon() -> Soil {
    Soil {
        gravity_m_s2: 1.62,
        air_pressure_pa: 0.0,
        air_density_kg_m3: 0.0,
        grain_m: 7.0e-5,
        grain_density_kg_m3: 2900.0,
        loose_m: 5.0,
        threshold_m_s: None,
        sorted: 0.0,
        cohesion_n_m: 2.9e-4,
        repose_deg: 34.0,
    }
}

fn mars() -> Soil {
    Soil {
        gravity_m_s2: 3.71,
        air_pressure_pa: 750.0,
        air_density_kg_m3: 0.017,
        grain_m: 2.0e-4,
        threshold_m_s: Some(1.3),
        sorted: 0.2,
        ..moon()
    }
}

fn run(b: &Blaster, s: &Soil, way: &[Moment], isp_s: f64, kg: f64, v: f64) -> Scar {
    let n = settings();
    let e = (n.ascent.exit_mach, n.ascent.exhaust_gamma);
    let r = scar(&n.blast, e, b, s, way, isp_s * 9.80665, kg, v).unwrap();
    println!("{r:#?}");
    r
}

/// Apollo's lunar module: one engine 1.5 m across, on four feet.
fn apollo() -> Blaster {
    Blaster {
        exit_width_m: 1.5,
        engines: 1,
        engine_ring_m: 0.0,
        nozzle_height_m: 1.5,
        feet: Some(Feet {
            count: 4,
            width_m: 0.94,
            give_m: 0.3,
        }),
    }
}

#[test]
fn an_apollo_landing_sweeps_a_shallow_dish_and_digs_no_pit() {
    let r = run(
        &apollo(),
        &moon(),
        &down(40.0, 0.6, 12_150.0),
        305.0,
        7500.0,
        1.0,
    );
    let d = r.swept.expect("a swept dish");
    // Metzger 2024 part 2: about 6 cm at its deepest, 3 to 12; 11 to 26 t of soil.
    assert!((0.03..0.12).contains(&d.depth_m), "{d:?}");
    assert!((8.0e3..30.0e3).contains(&r.soil_kg), "{}", r.soil_kg);
    assert!(r.pit.is_none() && !r.to_rock);
    // The ground lifts out to about 13 m. From orbit a faint brightening reaches some 96 m (Clegg et al. 2014): the
    // blown soil scouring ground the gas alone cannot lift, which is not worked out here.
    assert!((8.0..100.0).contains(&r.dust_m), "{}", r.dust_m);
    // The feet sank by centimetres.
    let foot = r.foot_m.unwrap();
    assert!((0.01..0.2).contains(&foot), "{foot}");
}

#[test]
fn tianwen_1_digs_a_pit_in_mars_of_the_size_it_left() {
    let b = Blaster {
        exit_width_m: 0.6,
        engines: 1,
        engine_ring_m: 0.0,
        nozzle_height_m: 0.8,
        feet: None,
    };
    let r = run(&b, &mars(), &down(60.0, 1.5, 3000.0), 310.0, 1285.0, 1.5);
    // Luo et al. 2023: 0.35 m deep, 1.5 m across, 0.115 m³.
    let pit = r.pit.expect("a pit");
    assert!((0.17..0.70).contains(&pit.depth_m), "{pit:?}");
}

/// A 330 t lander on the Moon, on 24 small engines of 45 kN: set high on the hull they were meant to spare the ground,
/// and they do, against the same engines at its foot.
#[test]
fn engines_set_high_on_the_hull_mark_the_ground_far_less() {
    let ring = |nozzle_height_m| Blaster {
        exit_width_m: 0.4,
        engines: 24,
        engine_ring_m: 4.5,
        nozzle_height_m,
        feet: None,
    };
    let way = down(100.0, 1.0, 24.0 * 45_000.0);
    let land = |up| run(&ring(up), &moon(), &way, 330.0, 330_000.0, 1.0);
    let (high, low) = (land(33.0), land(1.5));
    let depth = |r: &Scar| {
        r.swept.as_ref().map_or(0.0, |d| d.depth_m) + r.pit.as_ref().map_or(0.0, |d| d.depth_m)
    };
    assert!(
        high.jet_pa < 0.1 * low.jet_pa,
        "{} {}",
        high.jet_pa,
        low.jet_pa
    );
    assert!(high.pit.is_none(), "{:?}", high.pit);
    assert!(
        depth(&high) < 0.5 * depth(&low),
        "{} {}",
        depth(&high),
        depth(&low)
    );
}

#[test]
fn engines_it_sets_down_on_push_no_harder_than_they_can() {
    let ring = crate::descent::HighEngines {
        from_m: 100.0,
        n: 24,
        thrust_n: 45_000.0,
        up_m: 33.4,
        out_m: 4.63,
        mouth_m: 0.25,
    };
    let at = |after_s, height_m, thrust_n| Moment {
        after_s,
        height_m,
        thrust_n,
    };
    let flown = [
        at(0.0, 140.0, 5.0e6),
        at(1.0, 80.0, 5.0e6),
        at(2.0, 0.0, 5.0e5),
    ];
    // Its tail engines are out above; below, the flight's push where the ring can give it.
    assert_eq!(
        ring.burning(&flown),
        [at(1.0, 80.0, 1.08e6), at(2.0, 0.0, 5.0e5)]
    );
}

#[test]
fn insight_clears_the_dust_round_it_as_far_as_was_seen() {
    let b = Blaster {
        exit_width_m: 0.07,
        engines: 12,
        engine_ring_m: 0.6,
        nozzle_height_m: 0.8,
        feet: None,
    };
    let r = run(&b, &mars(), &down(60.0, 2.4, 1400.0), 230.0, 360.0, 2.4);
    // Williams et al. 2019: a halo out to 15 to 21 m.
    assert!((10.0..32.0).contains(&r.dust_m), "{}", r.dust_m);
    let film = r.swept.expect("the dust film gone is a mark by itself");
    assert!(film.depth_m < 0.002, "{film:?}");
}
