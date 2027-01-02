use crate::balloon::*;
use sse_core::math as m;

const R: f64 = 8.314462618;
const HELIUM: f64 = 0.0040026;

/// Air through rows of height, temperature and pressure: temperature straight between them, pressure by its logarithm.
fn through(rows: &'static [[f64; 3]], molar: f64) -> impl Fn(f64) -> AirHere {
    move |z: f64| {
        let i = rows
            .windows(2)
            .position(|w| z <= w[1][0])
            .unwrap_or(rows.len() - 2);
        let (a, b) = (rows[i], rows[i + 1]);
        let k = (z - a[0]) / (b[0] - a[0]);
        let t = a[1] + k * (b[1] - a[1]);
        let p = a[2] * m::exp(k * m::ln(b[2] / a[2]));
        AirHere {
            pressure_pa: p,
            temperature_k: t,
            density_kg_m3: p * molar / (R * t),
        }
    }
}

/// Venus as its landers measured it (the 1985 reference atmosphere, from memory).
const VENUS: &[[f64; 3]] = &[
    [0.0, 735.3, 92.1e5],
    [10_000.0, 658.2, 47.39e5],
    [20_000.0, 580.7, 22.52e5],
    [30_000.0, 496.9, 9.851e5],
    [40_000.0, 417.6, 3.501e5],
    [50_000.0, 350.5, 1.066e5],
    [55_000.0, 302.3, 0.5314e5],
    [60_000.0, 262.8, 0.2357e5],
    [70_000.0, 229.8, 0.0369e5],
];
/// Earth's standard air of 1976.
const EARTH: &[[f64; 3]] = &[
    [0.0, 288.15, 101_325.0],
    [11_000.0, 216.65, 22_632.0],
    [20_000.0, 216.65, 5_474.9],
    [32_000.0, 228.65, 868.02],
    [47_000.0, 270.65, 110.91],
    [51_000.0, 270.65, 66.94],
];

fn ball(across_m: f64) -> f64 {
    m::PI * across_m * across_m * across_m / 6.0
}

/// The two balloons the Vega craft left on Venus in June 1985: 3.54 m across, helium pressing 30 mbar over the air, and
/// 21.5 kg in all with about 2.1 kg of it gas. They hung at about 54 km, in 0.54 bar and about 30 °C.
#[test]
fn vega_hangs_where_it_hung() {
    let bag = Bag {
        name: "Vega balloon".into(),
        volume_m3: ball(3.54),
        gas_molar_kg: HELIUM,
        hotter_k: 0.0,
        over_pa: 3000.0,
        most_k: Some(400.0),
    };
    let h = held(
        &bag,
        21.5 - 2.1,
        8.87,
        0.0,
        70_000.0,
        &through(VENUS, 0.04345),
    );
    let Held::Floats {
        height_m,
        air,
        gas_kg,
        from_ground,
        ..
    } = &h
    else {
        panic!("{h:?}")
    };
    assert!((53_000.0..55_500.0).contains(height_m), "{h:?}");
    assert!((air.pressure_pa / 53_500.0 - 1.0).abs() < 0.1, "{h:?}");
    assert!((gas_kg - 2.1).abs() < 0.15, "{h:?}");
    // Venus's ground would melt it: it was filled on the way down.
    assert!(!from_ground);
    assert!(h.words("Venus", 0.0).contains("filled on the way down"));
}

/// NASA's largest everyday balloon: 1.12 million m³, about 6 t with what hangs under it, to about 37 km (from memory).
#[test]
fn a_big_balloon_climbs_as_high_as_they_do() {
    let bag = Bag {
        name: "big balloon".into(),
        volume_m3: 1.12e6,
        gas_molar_kg: HELIUM,
        hotter_k: 0.0,
        over_pa: 0.0,
        most_k: None,
    };
    let h = held(&bag, 6000.0, 9.81, 0.0, 51_000.0, &through(EARTH, 0.028964));
    let Held::Floats {
        height_m,
        full_at_ground,
        ..
    } = h
    else {
        panic!("{h:?}")
    };
    assert!((35_000.0..39_500.0).contains(&height_m), "{height_m}");
    // It leaves the ground as a wisp: under a hundredth full.
    assert!(full_at_ground.unwrap() < 0.01, "{full_at_ground:?}");
}

/// Breathable air lifts in Venus's heavier air, and not in ours; a bag too small for its load lifts nothing; heat alone lifts.
#[test]
fn what_lifts_hangs_on_the_air_outside() {
    let air = |hotter_k: f64, v: f64| Bag {
        name: "air".into(),
        volume_m3: v,
        gas_molar_kg: 0.028964,
        hotter_k,
        over_pa: 0.0,
        most_k: None,
    };
    let venus = through(VENUS, 0.04345);
    let earth = through(EARTH, 0.028964);
    let on_venus = held(&air(0.0, 1000.0), 400.0, 8.87, 0.0, 70_000.0, &venus);
    assert!(matches!(on_venus, Held::Floats { .. }), "{on_venus:?}");
    let on_earth = held(&air(0.0, 1000.0), 400.0, 9.81, 0.0, 51_000.0, &earth);
    assert!(
        matches!(on_earth, Held::TooHeavy { lifts_kg, .. } if lifts_kg < 1.0),
        "{on_earth:?}"
    );
    let hot = held(&air(80.0, 2800.0), 600.0, 9.81, 0.0, 51_000.0, &earth);
    assert!(
        matches!(hot, Held::Floats { height_m, .. } if height_m < 8000.0),
        "{hot:?}"
    );
}
