use super::*;

/// A straight valley falling north, its flat floor 200 m wide, and a course
/// down its middle in steps of 200 m.
fn valley(p: [f64; 2]) -> f64 {
    500.0 - 0.01 * p[1] + 0.5 * (p[0].abs() - 100.0).max(0.0)
}

fn course() -> Vec<Bed> {
    (0..26)
        .map(|k| Bed {
            at: [0.0, 200.0 * k as f64],
            floor_m: 500.0 - 2.0 * k as f64,
            fall: 0.01,
        })
        .collect()
}

fn run(water: Water, woods: f64) -> Vec<Section> {
    let speed = sse_physics::law("sse.surface.flood_speed").unwrap();
    let laws = Laws {
        speed: &speed,
        gravity: 9.8,
        woods,
    };
    down(&mut valley, &course(), water, &laws)
}

#[test]
fn a_steady_flood_stands_as_deep_as_carries_it() {
    let s = run(Water::Steady(2000.0), 0.0);
    assert_eq!(s.len(), 25);
    let x = &s[10];
    // About 200 m of floor at 2 m²/s for each metre: the block's own answer.
    let speed = sse_physics::law("sse.surface.flood_speed").unwrap();
    let mut out = [0.0; 2];
    speed
        .run_into(&[x.deep_m, 0.01, 9.8, 0.0], &mut out)
        .unwrap();
    assert!((out[1] * 200.0 / 2000.0 - 1.0).abs() < 0.1, "{x:?}");
    assert!((apart(x.left, x.right) - 200.0 - 4.0 * x.deep_m).abs() < 1.0);
    // It falls with the valley, and gets there later the further it goes.
    for w in s.windows(2) {
        assert!((w[0].level_m - w[1].level_m - 2.0).abs() < 0.05);
        assert!(w[1].after_s > w[0].after_s);
    }
    // Trees hold it back, so it stands deeper.
    assert!(run(Water::Steady(2000.0), 1.0)[10].deep_m > 1.2 * x.deep_m);
}

#[test]
fn a_wave_wears_down_as_it_spreads_along_the_valley() {
    let most = 50_000.0;
    let fills = |x: f64| 2.5 * 2e6 / x;
    let s = run(Water::Wave(most, &fills), 0.0);
    assert!((s[0].flow_m3_s / most - 1.0).abs() < 0.02, "{:?}", s[0]);
    let end = s.last().unwrap();
    assert!(end.flow_m3_s < 0.5 * most, "{end:?}");
    assert!(s.windows(2).all(|w| w[1].level_m <= w[0].level_m));
    let (level, after) = at(&s, [60.0, 2500.0]).unwrap();
    assert!(level > valley([60.0, 2500.0]) && after > 0.0);
    assert!(at(&s, [5000.0, 2500.0]).is_none());
}

#[test]
fn a_lake_stands_against_its_wall() {
    // 40 m deep over a 200 m floor, sides of 1 in 2.
    let a = wet_face(&mut valley, &[[-200.0, 0.0], [200.0, 0.0]], 540.0);
    assert!(
        (a / (200.0 * 40.0 + 2.0 * 40.0 * 40.0) - 1.0).abs() < 0.01,
        "{a}"
    );
}
