// JB1: jets that hold eddies (design SSE4-jet-barriers-design.md section 4, tests in section 8).
use super::*;
use crate::giants::{base_settings, fixtures, layout};

fn world(name: &str) -> Conditions {
    fixtures()
        .into_iter()
        .find(|f| f.conditions.label == name)
        .expect("fixture")
        .conditions
}

#[test]
fn jb1_jupiters_cores_are_its_jets_and_each_has_a_step() {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let cores = jet_cores(&gs, &c, &l);
    // Jupiter's thirteen jets a hemisphere sit at its bands' edges (two to the equatorial stream's own edge, then even in
    // latitude): each is a core, eastward and westward in turn, with the polar jet and the equator besides. Those within a band of the polar jet (79.5°: the
    // last three, at 69°, 76° and 83°) are pulled up to half a degree by the blend into it.
    let edges = l.bands().edges().split_off(l.jets as usize);
    for (k, &want) in edges.iter().enumerate().take(13).skip(1) {
        let near = if k < 10 { 0.2 } else { 1.0 };
        for h in [1.0, -1.0] {
            assert!(
                cores.iter().any(|x| (x.lat_deg - h * want).abs() < near),
                "no core near {:.2}°",
                h * want
            );
        }
    }
    assert!(cores.iter().all(|x| x.step_s > 0.0 && x.width_deg > 0.0));
    // An eastward jet's step holds the planet's own share of vorticity as well as the shear: bigger than the
    // westward jet beside it.
    let at = |lat: f64| {
        cores
            .iter()
            .min_by(|a, b| (a.lat_deg - lat).abs().total_cmp(&(b.lat_deg - lat).abs()))
            .unwrap()
    };
    let (e, w) = (at(edges[6]), at(edges[7]));
    assert!(
        e.u_m_s * w.u_m_s < 0.0,
        "neighbouring cores turn opposite ways"
    );
    let (east, west) = if e.u_m_s > 0.0 { (e, w) } else { (w, e) };
    assert!(
        east.step_s > west.step_s,
        "eastward {} against westward {}",
        east.step_s,
        west.step_s
    );
}

#[test]
fn jb1_on_a_fully_held_core_the_factor_is_nought() {
    let cores = vec![JetCore {
        lat_deg: 23.0,
        step_s: 1e-4,
        width_deg: 1.0,
        u_m_s: 140.0,
    }];
    let holds = vec![EddyHold { core: 0, hold: 1.0 }];
    let (b, _) = hold_factor(&cores, &holds, 23.0, 7.0e7);
    assert_eq!(
        b, 0.0,
        "a fully held core is a wall: the eddy's stream function vanishes on it"
    );
    let (b, db) = hold_factor(&cores, &holds, 26.0, 7.0e7);
    assert!(
        b > 0.99 && db.abs() < 1e-9,
        "three widths away the eddy is itself: {b} {db}"
    );
    // Held halfway, the line is half a wall; not held, nothing changes.
    assert!(
        (hold_factor(&cores, &[EddyHold { core: 0, hold: 0.5 }], 23.0, 7.0e7).0 - 0.5).abs()
            < 1e-12
    );
    assert_eq!(hold_factor(&cores, &[], 23.0, 7.0e7), (1.0, 0.0));
}

#[test]
fn jb1_the_hold_turns_on_at_dritschel_and_mcintyres_threshold() {
    // An eddy of 20 m/s and 2,000 km: core vorticity 4√e · 20 / 2e6.
    let omega = 4.0 * m::sqrt(m::exp(1.0)) * 20.0 / 2.0e6;
    assert_eq!(barrier_hold(0.8 * omega, 20.0, 2.0e6), 0.0);
    assert!((barrier_hold(omega, 20.0, 2.0e6) - 0.5).abs() < 1e-12);
    assert_eq!(barrier_hold(1.2 * omega, 20.0, 2.0e6), 1.0);
}
