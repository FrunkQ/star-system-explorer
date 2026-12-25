//! VG2 checks on the parts that need no surveyed world (the kernel's own
//! tests read whole ones).

use crate::living::*;

fn params() -> LivingParams {
    LivingParams::from_packs(&[crate::scenario::base_life_pack()]).unwrap()
}

#[test]
fn slopes_shed_their_plants_and_air_needs_oxygen_to_burn() {
    let p = params();
    assert_eq!(p.held(0.0), 1.0);
    assert_eq!(p.held(30.0), 1.0);
    assert_eq!(p.held(45.0), 0.5);
    assert_eq!(p.held(75.0), 0.0);
    assert_eq!(p.ignition_rel(0.2095), 1.0);
    assert_eq!(p.ignition_rel(0.15), 0.0);
    assert!(p.ignition_rel(0.3) > 4.0);
}

#[test]
fn a_reason_is_given_for_bare_ground() {
    let bare = crate::cover::Cover {
        ice: true,
        ..Default::default()
    };
    let x = crate::cover::CoverInput {
        t_k: 250.0,
        t_cold_k: 240.0,
        t_warm_k: 260.0,
        pet_m_s: 0.0,
        evap_m_s: 0.0,
        ice_balance_m_s: 0.2,
        par_w_m2: 32.0,
        gravity_m_s2: sse_core::sheet::G0,
        ignition_rel: 1.0,
    };
    assert_eq!(why(&bare, &x, 1.0).len(), 1);
}
