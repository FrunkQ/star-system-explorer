//! A line let down into a world's air (`hang.rs`).

use crate::descent::RideSettings;
use crate::hang::*;
use crate::kepler::{dot, norm, V3};
use sse_core::math as m;

fn settings() -> (HangSettings, RideSettings) {
    let d = &crate::settings().descent;
    (d.hang.clone(), d.ride.clone())
}

/// Ten kilometres of a strong, light line, in air like that over Adrian's living layer.
fn line() -> Line {
    Line {
        length_m: 10_000.0,
        radius_m: 0.01,
        density_kg_m3: 2000.0,
        strength_j_kg: 5.0e7,
        end_mass_kg: 300.0,
        end_radius_m: 0.35,
    }
}
fn hull() -> Hull {
    Hull {
        mass_kg: 120_000.0,
        length_m: 47.0,
        width_m: 11.0,
        fast_at_m: [2.0, 2.0],
    }
}
const G: f64 = 13.73;
fn air(z: f64) -> f64 {
    0.0625 * m::exp(-z / 3510.0)
}

#[test]
fn with_no_lean_it_hangs_straight_down_and_its_pull_is_its_weight() {
    let (s, _) = settings();
    let st = steady(&s, &hull(), &line(), G, &air, 0.0).unwrap();
    assert!(st.speed_m_s < 1e-6, "{}", st.speed_m_s);
    assert!((st.above_m - 10_000.0).abs() < 1e-3);
    let kg = m::PI * 1e-4 * 2000.0 * 10_000.0 + 300.0;
    assert!((st.pull_n / (kg * G) - 1.0).abs() < 1e-9, "{}", st.pull_n);
    assert!((st.thrust_n / ((kg + 120_000.0) * G) - 1.0).abs() < 1e-9);
}

/// Leaning, the forward part of her push is what the air takes, and the line lies flatter than her exhaust.
#[test]
fn a_lean_and_a_speed_go_together_and_the_line_trails_clear_of_the_exhaust() {
    let (s, _) = settings();
    let mut was = 0.0;
    for lean in [5.0, 15.0, 30.0] {
        let st = steady(&s, &hull(), &line(), G, &air, lean).unwrap();
        assert!(st.speed_m_s > was);
        was = st.speed_m_s;
        if lean == 30.0 {
            assert!(st.from_down_deg > lean + 10.0, "{}", st.from_down_deg);
        }
    }
}

/// Air too thin to lean on: said, not guessed.
#[test]
fn in_next_to_no_air_she_only_goes_faster() {
    let (s, _) = settings();
    assert!(steady(&s, &hull(), &line(), G, &|_| 1e-9, 30.0).is_err());
}

#[test]
fn in_still_air_only_her_wake_shakes_her_and_gusts_shake_her_more() {
    let (s, r) = settings();
    let (h, l) = (hull(), line());
    let st = steady(&s, &h, &l, G, &air, 30.0).unwrap();
    let go = |gust: f64| {
        shaken(
            &s,
            &r,
            &h,
            &l,
            G,
            &air,
            &st,
            Rough {
                gust_m_s: gust,
                key: 7,
            },
            30.0,
        )
    };
    let (still, rough) = (go(0.0), go(12.0));
    // At rest in still air the line stays as the steady sum has it.
    assert!(
        (still.pull_most_n / st.pull_n - 1.0).abs() < 0.03,
        "{} {}",
        still.pull_most_n,
        st.pull_n
    );
    let far = still
        .shapes
        .last()
        .unwrap()
        .iter()
        .zip(&st.line_m)
        .map(|(a, b)| norm(crate::kepler::sub(*a, *b)))
        .fold(0.0, f64::max);
    assert!(far < 50.0, "{far}");
    assert!(rough.jolt_g > 3.0 * still.jolt_g);
    assert!(rough.rock_deg > 2.0 * still.rock_deg);
    assert!(rough.pull_most_n - rough.pull_least_n > 1000.0);
    // Dragged through rough air it moves more the farther down it is looked at, and its end is thrown the most.
    let moves = |k: usize| {
        let n = rough.shapes.len() as f64;
        let at = |j: usize| rough.shapes.iter().map(|q| q[k][j]).sum::<f64>() / n;
        let mid = [at(0), at(1), at(2)];
        let sum: f64 = rough
            .shapes
            .iter()
            .map(|q| crate::kepler::sub(q[k], mid))
            .map(|d| dot(d, d))
            .sum();
        m::sqrt(sum / n)
    };
    let end = rough.shapes[0].len() - 1;
    let [quarter, half, tip] = [moves(end / 4), moves(end / 2), moves(end)];
    assert!(quarter < half && half < tip, "{quarter} {half} {tip}");
    assert!(tip > 3.0 * quarter, "{quarter} {tip}");
    // What hangs on the end hangs along the line in still air, and is swung about in rough.
    let turned = |r: &Shaken| {
        let steady = crate::kepler::sub(st.line_m[end - 1], st.line_m[end]);
        r.moments
            .iter()
            .map(|q| dot(q.end_way, steady) / norm(steady))
            .fold(1.0, f64::min)
    };
    assert!(turned(&still) > 0.99, "{}", turned(&still));
    assert!(turned(&rough) < 0.98, "{}", turned(&rough));
    assert!(rough
        .moments
        .iter()
        .all(|q| (norm(q.end_way) - 1.0).abs() < 1e-3));
    // The same key shakes her the same way.
    assert_eq!(rough, go(12.0));
}

#[test]
fn a_heavy_lines_free_end_stays_put_in_still_air() {
    // Followed as too few lengths its end grew a swing of its own, tens of degrees wide, with nothing to drive it.
    let (s, r) = settings();
    let (h, l) = (
        hull(),
        Line {
            radius_m: 0.02,
            ..line()
        },
    );
    let st = steady(&s, &h, &l, G, &air, 30.0).unwrap();
    let still = Rough {
        gust_m_s: 0.0,
        key: 7,
    };
    let run = shaken(&s, &r, &h, &l, G, &air, &st, still, 40.0);
    let last = |line: &[V3]| {
        let d = crate::kepler::sub(line[line.len() - 1], line[line.len() - 2]);
        m::atan2(d[0].abs(), -d[2]).to_degrees()
    };
    let of = last(&st.line_m);
    for shape in &run.shapes {
        let now = last(shape);
        assert!((now - of).abs() < 5.0, "{now} {of}");
    }
}
