use super::*;

fn shell(key: u64) -> (CrackSettings, Shell) {
    let s = crate::scenario::settings();
    let x = [1.898e27, 4.8e22, 1.5608e6, 6.709e8, 0.0094, 1.315];
    let daily = daily(x, Pull::take().peak(), "").expect("the flow starts");
    let w = Shell {
        daily,
        thick_m: 3.0e4,
        radius_m: 1.5608e6,
        gravity_m_s2: 1.315,
        orbit_s: 3.55 * 86400.0,
        grain_m_s: 121.0,
        ocean_share: 2.5e-4,
        key,
    };
    (s.top_layer.cracks.expect("the pack lays lines"), w)
}

fn lay(s: &CrackSettings, w: &Shell) -> Option<TideCracks> {
    TideCracks::new(s, w, |_, _| crate::top_layer::LayerAt {
        shares: [0.9, 0.0, 0.1, 0.0, 0.0],
        rgb: [0.5, 0.35, 0.2],
    })
}

#[test]
fn the_daily_tide_cracks_a_floating_shell() {
    let (s, w) = shell(3);
    let c = lay(&s, &w).expect("cracks");
    // Published: about 30 m of tide (Moore and Schubert 2000), of order
    // 100 kPa at most (Hoppa et al. 1999 and later).
    assert!(
        (20.0..40.0).contains(&(3.0 * c.daily.stretch_m)),
        "{:?}",
        c.daily
    );
    let most = c.daily.pull_pa * c.daily.peak;
    assert!((60e3..140e3).contains(&most), "{most}");
    assert!(c.lines() > 20);
    // No line runs straight and then turns square.
    for id in 0..c.lines() as u32 {
        let l: Vec<_> = c.pieces.iter().filter(|p| p.line == id).collect();
        let way = |p: &Piece| unit([0, 1, 2].map(|i| p.b[i] - p.a[i]));
        assert!(l
            .windows(7)
            .all(|x| { dot(way(x[0]), way(x[5])) < 0.96 || dot(way(x[5]), way(x[6])) > 0.4 }));
    }
    // A weaker tide (a rounder orbit) opens nothing.
    let mut x = [1.898e27, 4.8e22, 1.5608e6, 6.709e8, 0.0094, 1.315];
    x[4] = 0.001;
    let weak = Shell {
        daily: super::daily(x, w.daily.peak, "").unwrap(),
        ..shell(3).1
    };
    assert!(lay(&s, &weak).is_none());
    // Painting darkens the line and leaves far ground alone.
    let p = c.pieces[10].mid;
    let all: Vec<u32> = (0..c.pieces.len() as u32).collect();
    let on = c.paint(p, &all, [0.8; 3], 4.0e4, 1.5608e6);
    assert!(on[2] < 0.75 && on[2] < on[0], "{on:?}");
    assert_eq!(c.paint(p, &[], [0.8; 3], 4.0e4, 1.5608e6), [0.8; 3]);
}

#[test]
fn a_slow_crack_runs_in_arcs_and_a_fast_one_straight() {
    let pull = Pull::take();
    let start = unit([0.5, 0.6, -0.4]);
    let bend = |turn: f64| {
        let l = walk(&pull, start, 1.0, true, 0.5, 0.5, 1.0, turn);
        assert!(l.len() > 20, "{}", l.len());
        let way = |k: usize| unit([0, 1, 2].map(|i| l[k + 1][i] - l[k][i]));
        let sum: f64 = (1..l.len() - 1)
            .map(|k| 1.0 - dot(way(k - 1), way(k)))
            .sum();
        sum
    };
    assert!(
        bend(0.35) > 3.0 * bend(0.01),
        "{} {}",
        bend(0.35),
        bend(0.01)
    );
}
