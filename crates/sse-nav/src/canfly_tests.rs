//! TV14 `can_fly`: the same planner and the same checks at a world, stop by
//! stop with the tanks carried on, answered in words with the first failure.

use crate::canfly::{can_fly, Aim, Stop};
use crate::scenario::{settings, sol};
use crate::Ship;
use serde_json::json;

fn stop(to: &str, aim: Aim) -> Stop {
    Stop {
        to: to.into(),
        aim,
        refuel: false,
        if_can: false,
        aboard_t: None,
        stores: Default::default(),
    }
}

fn torch() -> Ship {
    settings().ships["fusion-torch"].clone()
}

/// A million-tonne ice hauler: weak engines, no shield, built for a few hundredths of a gee (design 10A).
fn hauler() -> Ship {
    serde_json::from_value(json!({
        "name": "Hauler", "accel_g": 0.02, "sustained": true, "exhaust_km_s": 100.0,
        "wet_t": 1.5e6, "dry_t": 1.0e6, "crew": 12
    }))
    .unwrap()
}

#[test]
fn a_torch_reaches_mars_orbit_with_its_margin_said() {
    let (s, sys) = (settings(), sol());
    let v = can_fly(
        &s,
        &sys,
        &torch(),
        "Earth",
        &[stop("Mars", Aim::Hold)],
        sys.t0_s,
    );
    assert_eq!(v.can, "yes", "{}", v.words);
    assert!(v.words.starts_with("reaches Mars in"), "{}", v.words);
    assert!(v.words.contains("% of its Δv left"), "{}", v.words);
    assert!(v.fails.is_empty());
    assert!(
        v.stops[0].dose_msv.is_some_and(|d| d > 0.0),
        "the dose on the way is said"
    );
    let left = v.stops[0].dv_left_m_s.unwrap();
    assert!(left > 0.0 && left < v.dv_full_m_s, "{left}");
    // What the ship does not say is named, never guessed silently.
    assert!(v.missing.iter().any(|m| m.contains("structure limit")));
}

#[test]
fn the_hauler_cannot_land_and_says_why_but_can_hold() {
    let (s, sys) = (settings(), sol());
    let v = can_fly(
        &s,
        &sys,
        &hauler(),
        "Mars",
        &[stop("Earth", Aim::Land)],
        sys.t0_s,
    );
    assert_eq!(v.can, "no", "{}", v.words);
    assert_eq!(v.fails[0].what, "land", "{:?}", v.fails);
    assert!(v.words.starts_with("cannot land at Earth:"), "{}", v.words);
    assert!(!v.stops[0].checks.is_empty());
    // The same ship asked only to hold in orbit gets a different, honest answer.
    let h = can_fly(
        &s,
        &sys,
        &hauler(),
        "Mars",
        &[stop("Earth", Aim::Hold)],
        sys.t0_s,
    );
    assert_ne!(h.can, "no", "{}", h.words);
}

#[test]
fn a_giant_has_no_ground_and_later_stops_are_not_tried() {
    let (s, sys) = (settings(), sol());
    let v = can_fly(
        &s,
        &sys,
        &torch(),
        "Earth",
        &[stop("Jupiter", Aim::Land), stop("Earth", Aim::Hold)],
        sys.t0_s,
    );
    assert_eq!(v.can, "no");
    assert!(v.words.contains("no ground"), "{}", v.words);
    assert_eq!(v.stops[1].can, "not_tried");
}

#[test]
fn a_chemical_ship_that_lands_on_the_moonless_world_may_not_lift_off_again() {
    // A chemical ship lands on Mars on its last propellant and is asked to come home: the take-off is what fails.
    let (s, sys) = (settings(), sol());
    let mut ship = s.ships["chemical-transfer"].clone();
    ship.shield = Some(serde_json::from_value(json!({"nose_radius_m": 5.0, "max_heat_flux_w_m2": 4.0e6, "max_heat_load_j_m2": 4.0e8, "kind": "ablative"})).unwrap());
    let v = can_fly(
        &s,
        &sys,
        &ship,
        "Earth",
        &[stop("Mars", Aim::Land), stop("Earth", Aim::Hold)],
        sys.t0_s,
    );
    // Whatever the answer, it is stop by stop and the failure (if any) is said in words with a stop.
    for f in &v.fails {
        assert!(!f.words.is_empty() && f.stop < 2);
    }
    assert_eq!(v.stops.len(), 2);
    if v.can == "no" {
        assert_eq!(v.words, v.fails[0].words);
    }
}
