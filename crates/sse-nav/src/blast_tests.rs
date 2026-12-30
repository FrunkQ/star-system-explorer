use crate::blast::{ask, scar, Blaster, Damp, Feet, Laws, Moment, Scar, Soil};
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
        damp: None,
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
}

#[test]
fn apollo_12s_feet_sink_as_far_as_they_did() {
    // Scott et al. 1971: three feet 2.5 to 5 cm deep, one 10 cm. How far its legs gave is not told; they can give
    // 0.8 m and the landings were soft, so from a few centimetres to a third of that.
    for give_m in [0.03, 0.05, 0.1, 0.3] {
        let feet = Feet {
            count: 4,
            width_m: 0.94,
            give_m,
        };
        let sunk = dent(7500.0, 0.9, feet);
        assert!((0.01..0.11).contains(&sunk), "{give_m} {sunk}");
    }
}

/// A foot's dent on the Moon: the ship's mass, its speed down and its feet.
fn dent(mass_kg: f64, down_m_s: f64, feet: Feet) -> f64 {
    let b = Blaster {
        feet: Some(feet),
        ..apollo()
    };
    let r = run(
        &b,
        &moon(),
        &down(40.0, 0.6, 12_150.0),
        305.0,
        mass_kg,
        down_m_s,
    );
    r.foot_m.unwrap()
}

#[test]
fn a_ship_on_short_legs_is_stopped_by_the_ground_as_well() {
    let feet = |give_m| Feet {
        count: 4,
        width_m: 1.1,
        give_m,
    };
    // The Turnstone: 16 t before its burn, legs 1.1 m long, down at 2.1 m/s. It was 2.3 m.
    let short = dent(16_000.0, 2.1, feet(0.11));
    assert!((0.05..0.4).contains(&short), "{short}");
    // Longer legs and a softer landing sink less, and legs that hardly give sink no further than the ground allows.
    assert!(dent(16_000.0, 2.1, feet(0.5)) < short);
    assert!(dent(16_000.0, 0.5, feet(0.11)) < short);
    assert!(dent(16_000.0, 2.1, feet(0.001)) < 2.0 * short);
}

#[test]
fn damp_ground_holds_a_heavy_ship_that_dry_sand_does_not() {
    // The Kittiwake: 111 t on four feet a metre wide. On Earth's open ground it sank 0.95 m, all its soil bone dry.
    let earth = |share, sorted| Soil {
        gravity_m_s2: 9.81,
        air_pressure_pa: 1.0e5,
        air_density_kg_m3: 1.2,
        grain_m: 1.0e-4,
        threshold_m_s: Some(0.22),
        sorted,
        damp: Some(Damp {
            share,
            tension_n_m: 0.072,
        }),
        ..moon()
    };
    let b = Blaster {
        feet: Some(Feet {
            count: 4,
            width_m: 1.0,
            give_m: 0.18,
        }),
        ..apollo()
    };
    let sunk = |s: &Soil| {
        let r = run(&b, s, &down(40.0, 1.0, 1.0e6), 890.0, 1.0e5, 3.0);
        r.foot_m.unwrap()
    };
    let (dry, half, wet, dune) = (
        sunk(&earth(0.0, 0.0)),
        sunk(&earth(0.5, 0.0)),
        sunk(&earth(1.0, 0.0)),
        sunk(&earth(1.0, 1.0)),
    );
    println!("{dry} {half} {wet} {dune}");
    // Damp ground bears it with a dent under the tenth of a foot's width at which ground gives way.
    assert!(wet < 0.1, "{wet}");
    assert!(wet < half && half < dry);
    // Sand sorted by the wind has no fine gaps to hold liquid in: damp adds nothing there.
    assert!((dune - sunk(&earth(0.0, 1.0))).abs() < 1e-9);
}

#[test]
fn the_moon_bears_what_surveyor_3_found() {
    // Christensen et al. 1968: 20 to 60 kPa under a foot 20 to 30 cm wide, 2 to 5 cm down.
    let l = Laws::take().unwrap();
    let s = moon();
    let p = settings().blast;
    let [_, bears, deeper, _] = ask::<4>(
        &l.strength,
        &[
            s.grain_m,
            p.fine_grain_m,
            s.sorted,
            s.cohesion_n_m,
            s.repose_deg.to_radians(),
            s.grain_density_kg_m3 * p.solid_share,
            s.gravity_m_s2,
            0.25,
            0.0,
        ],
    )
    .unwrap();
    let at = bears + 0.035 * deeper;
    assert!((20.0e3..60.0e3).contains(&at), "{at}");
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
