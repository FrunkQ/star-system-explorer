//! How rough air rocks a craft on the way down (`nav.descent.ride`).
use crate::descent::{ride, Lander, RoughAir, Telemetry, World};

const AIR: fn(f64) -> (f64, f64) = |z| (1.2 * sse_core::math::exp(-z / 8000.0), 340.0);

fn at(altitude_m: f64, speed_m_s: f64) -> Telemetry {
    Telemetry {
        t_s: 0.0,
        altitude_m,
        speed_m_s,
        vertical_m_s: -speed_m_s,
        downrange_km: 0.0,
        decel_g: 0.0,
        heat_w_cm2: 0.0,
        phase: "entry".into(),
        thrust: 0.0,
        nose_up_deg: None,
    }
}

fn craft(mass_kg: f64) -> Lander {
    let mut l = crate::settings().descent.landers["capsule"].clone();
    (l.mass_kg, l.area_m2) = (mass_kg, 300.0);
    l
}

#[test]
fn a_storm_rocks_a_craft_and_empty_space_does_not() {
    let s = crate::settings().descent.ride.clone();
    let w = World {
        name: "test".into(),
        radius_m: 6.0e6,
        gravity_m_s2: 9.0,
        ground_m: 0.0,
        air: &AIR,
        sutton_graves_k: 1.7e-4,
        surface_wind_m_s: 0.0,
        spin_m_s: 0.0,
    };
    let storm = [RoughAir {
        from_m: 0.0,
        to_m: 12_000.0,
        turbulence: 1.0,
    }];
    let tel = [
        at(6000.0, 300.0),
        at(20_000.0, 300.0),
        at(400_000.0, 7000.0),
    ];
    let heavy = ride(&s, &w, &craft(111_000.0), &tel, &storm);
    let calm = ride(&s, &w, &craft(111_000.0), &tel, &[]);
    let light = ride(&s, &w, &craft(20_000.0), &tel, &storm);
    // In the storm: a degree or two, a couple of seconds a swing, jolts a hand feels.
    assert!((0.5..4.0).contains(&heavy[0].rock_deg), "{:?}", heavy[0]);
    assert!((1.0..4.0).contains(&heavy[0].swing_s), "{:?}", heavy[0]);
    assert!((0.1..0.6).contains(&heavy[0].jolt_g), "{:?}", heavy[0]);
    // The storm adds to its own wake's shaking; above the storm there is only the wake.
    assert!(heavy[0].rock_deg > 1.2 * calm[0].rock_deg && heavy[0].jolt_g > 2.0 * calm[0].jolt_g);
    assert_eq!(heavy[1], calm[1]);
    assert_eq!(heavy[1].gust_m_s, 0.0);
    // Nothing up where there is no air to speak of.
    assert!(
        heavy[2].rock_deg < 1e-6 && heavy[2].jolt_g < 1e-9,
        "{:?}",
        heavy[2]
    );
    // Its hull bears nothing when nothing pushes, but the jolts still count against its limit.
    assert_eq!(heavy[0].load, 0.0);
    assert!((heavy[0].load_jolt * craft(1.0).g_limit - heavy[0].jolt_g).abs() < 1e-12);
    // A light craft of the same size is thrown about more.
    assert!(light[0].jolt_g > 5.0 * heavy[0].jolt_g);
}
