//! Dated pushes on a star's path.

use crate::pushed::{Push, Pushed};
use crate::stars::Orbit;
use sse_core::math as m;

const PC: f64 = sse_core::sheet::PC;
const MYR: f64 = 1e6 * sse_core::sheet::YR_JULIAN;
const NOW: f64 = 13_800.0;

/// The Sun's path near enough: 8,178 pc out at 230 km/s in a flat curve.
fn sun() -> Orbit {
    let r = 8_178.0;
    let omega = 2.3e5 * MYR / PC / r;
    Orbit {
        r_guide_pc: r,
        amp_r_pc: 0.0,
        amp_z_pc: 0.0,
        phase_r: 0.0,
        phase_z: 0.0,
        phi0: 0.4,
        t0_myr: NOW,
        omega,
        kappa: m::sqrt(2.0) * omega,
        nu: 0.074,
        pushed: None,
    }
}

fn wide() -> Orbit {
    Orbit {
        amp_r_pc: 420.0,
        amp_z_pc: 160.0,
        phase_r: 1.1,
        phase_z: -0.4,
        ..sun()
    }
}

fn steady(aim: [f64; 3], a: f64, from: f64, to: f64) -> Push {
    Push {
        aim,
        rows: vec![(from * MYR, a), (to * MYR, a)],
    }
}

fn off(o: &Orbit, t: f64) -> [f64; 3] {
    let (a, b) = (o.xyz(t), o.free_xyz(t));
    [0, 1, 2].map(|i| a[i] - b[i])
}
fn len(a: [f64; 3]) -> f64 {
    m::sqrt(a.iter().map(|x| x * x).sum())
}

#[test]
fn a_star_with_no_push_is_where_it_always_was() {
    let o = wide();
    let same = o.clone().with_pushes(&[]).unwrap();
    assert!(same.pushed.is_none());
    let still = o
        .clone()
        .with_pushes(&[steady([1.0, 0.0, 0.0], 0.0, NOW, NOW + 9.0)])
        .unwrap();
    assert!(still.pushed.is_none());
    // Before its push starts, a pushed star has not moved by a bit.
    let p = o
        .clone()
        .with_pushes(&[steady([0.0, 0.0, 1.0], 1e-9, NOW, NOW + 9.0)])
        .unwrap();
    for t in [0.0, 9_000.5, NOW] {
        assert_eq!(p.xyz(t).map(f64::to_bits), o.xyz(t).map(f64::to_bits));
        assert_eq!(
            p.velocity(t).map(f64::to_bits),
            o.velocity(t).map(f64::to_bits)
        );
    }
    // A stored star says nothing of its pushes.
    assert_eq!(
        serde_json::to_string(&p).unwrap(),
        serde_json::to_string(&o).unwrap()
    );
}

#[test]
fn a_short_push_moves_a_star_by_half_a_t_squared() {
    // 1e-9 m/s² for a million years: half a t², 16.1 pc, and 31.6 km/s.
    let o = sun()
        .with_pushes(&[steady([0.0, 1.0, 0.0], 1e-9, NOW, NOW + 1.0)])
        .unwrap();
    let d = len(off(&o, NOW + 1.0));
    assert!((d - 16.13).abs() < 0.05, "{d} pc");
    let (v, f) = (o.velocity(NOW + 1.0), o.free_velocity(NOW + 1.0));
    let dv = len([0, 1, 2].map(|i| v[i] - f[i])) * PC / MYR / 1e3;
    assert!((dv - 31.56).abs() < 0.2, "{dv} km/s");
    // A century of the best mirror: under a thousand kilometres... and kept.
    let slow = sun()
        .with_pushes(&[steady([0.0, 1.0, 0.0], 3.2e-13, NOW, NOW + 1.0)])
        .unwrap();
    let km = len(slow.pushed.as_ref().unwrap().off(&sun(), NOW + 1e-4).0) * PC / 1e3;
    let want = 0.5 * 3.2e-13 * (1e-4 * MYR) * (1e-4 * MYR) / 1e3;
    assert!((km / want - 1.0).abs() < 1e-3, "{km} km against {want}");
}

/// The best mirror on the Sun for one turn of the galaxy, against the closed
/// form for a small steady push on a round orbit (the linear equations of
/// motion in the turning frame). Badescu and Cathcart 2006 say 35 to 40 pc
/// for the steering they chose, which their abstract does not give: it lies
/// between these.
#[test]
fn a_suns_mirror_moves_it_as_the_closed_form_says() {
    let (w, k) = (sun().omega, sun().kappa);
    let turn = 2.0 * m::PI / w;
    let f = 3.21e-13 * MYR * MYR / PC;
    let end = |aim| {
        let o = sun()
            .with_pushes(&[steady(aim, 3.21e-13, NOW, NOW + turn)])
            .unwrap();
        len(off(&o, NOW + turn))
    };
    let (c, s) = (m::cos(k * turn), m::sin(k * turn));
    // Inward: in by f/k² (1 - cos kt), ahead by 2w f/k² (t - sin kt / k).
    let x = f / (k * k) * (1.0 - c);
    let y = 2.0 * w * f / (k * k) * (turn - s / k);
    let want = m::hypot(x, y);
    let got = end([1.0, 0.0, 0.0]);
    assert!((want - 76.0).abs() < 3.0, "{want} pc");
    assert!((got / want - 1.0).abs() < 0.02, "{got} against {want}");
    // Along: out by 2w f/k² (t - sin kt / k), behind by what that costs.
    let x = 2.0 * w * f / (k * k) * (turn - s / k);
    let y = 0.5 * f * turn * turn
        - 4.0 * w * w * f / (k * k) * (0.5 * turn * turn - (1.0 - c) / (k * k));
    let want = m::hypot(x, y);
    let got = end([0.0, 1.0, 0.0]);
    assert!((got / want - 1.0).abs() < 0.03, "{got} against {want}");
    // North: about its new level, f/n² above the disc's middle.
    let n = sun().nu;
    let got = end([0.0, 0.0, 1.0]);
    let want = f / (n * n) * (1.0 - m::cos(n * turn));
    assert!((got - want).abs() < 0.05, "{got} against {want}");
}

#[test]
fn the_path_is_the_same_in_any_order_and_goes_on_after_the_push() {
    let push = [
        steady([0.3, 1.0, 0.2], 1e-9, NOW + 0.3, NOW + 40.2),
        Push {
            aim: [0.0, 0.0, -1.0],
            rows: vec![(NOW + 10.0, 0.0), (NOW + 20.1, 5e-10), (NOW + 77.7, 1e-10)],
        },
    ];
    let a = wide().with_pushes(&push).unwrap();
    let b = wide().with_pushes(&push).unwrap();
    let ts = [NOW + 500.0, NOW + 3.3, NOW + 77.7, NOW + 40.2, NOW + 0.31];
    let first: Vec<_> = ts.iter().map(|t| a.xyz(*t).map(f64::to_bits)).collect();
    let again: Vec<_> = ts
        .iter()
        .rev()
        .map(|t| b.xyz(*t).map(f64::to_bits))
        .collect();
    assert_eq!(first, again.into_iter().rev().collect::<Vec<_>>());
    // Its speed is its place's own rate of change, on and off the push.
    for t in ts {
        let h = 1e-3;
        let (p, q, v) = (a.xyz(t - h), a.xyz(t + h), a.velocity(t));
        for i in 0..3 {
            assert!(((q[i] - p[i]) / (2.0 * h) - v[i]).abs() < 0.03, "{t} {i}");
        }
    }
    // Thrown off for good: a kiloparsec from its old path half a turn on.
    assert!(len(off(&a, NOW + 120.0)) > 1_000.0);
}

/// The stepping itself: a push no longer on leaves a star circling in the
/// pull, so the energy of a flat curve is kept.
#[test]
fn a_star_left_alone_keeps_its_energy() {
    let o = sun()
        .with_pushes(&[steady([0.0, 1.0, 0.0], 1e-9, NOW, NOW + 3.0)])
        .unwrap();
    let vc = o.omega * o.r_guide_pc;
    let e = |t: f64| {
        let (p, v) = (o.xyz(t), o.velocity(t));
        0.5 * len(v) * len(v) + vc * vc * m::ln(m::hypot(p[0], p[1]))
    };
    let (a, b) = (e(NOW + 3.0), e(NOW + 5_000.0));
    assert!((a - b).abs() / (vc * vc) < 2e-4, "{a} {b}");
}

#[test]
fn a_push_that_cannot_be_read_is_refused() {
    let bad = Push {
        aim: [1.0, 0.0, 0.0],
        rows: vec![(2.0, 1e-9), (1.0, 1e-9)],
    };
    assert!(Pushed::new(&sun(), &[bad]).is_err());
}
