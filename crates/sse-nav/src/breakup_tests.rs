//! DS1: joints, their limits, and what a break leaves.

use super::*;
use crate::mix::tests::base_in_force;

fn rules() -> Rules {
    let text = include_str!("../../../packs/base-ships/pack.json");
    let v: serde_json::Value = serde_json::from_str(text).unwrap();
    serde_json::from_value(v["provides"]["other"]["ship_design"]["breakup"].clone()).unwrap()
}

fn part(key: &str, on: Option<&str>, x: f64, hull_t: f64) -> Body {
    Body {
        key: key.into(),
        name: key.into(),
        on: on.map(String::from),
        at_m: [x, 0.0, 0.0],
        hull_kg: hull_t * 1000.0,
        held_kg: 0.0,
        radius_m: 2.0,
        length_m: 8.0,
        thrust_n: 0.0,
        pressure_pa: 101_325.0,
        tank_m3: None,
        fuel: None,
        load: vec![],
    }
}

/// An engine, a tank of `fuel` and a cabin in a row.
fn ship(fuel: &str, load_t: f64) -> Ship {
    let mut engine = part("engine", None, -12.0, 4.0);
    engine.thrust_n = 1.0e6;
    let mut tank = part("tank", Some("engine"), -4.0, 3.0);
    tank.held_kg = load_t * 1000.0;
    tank.tank_m3 = Some(100.0);
    tank.pressure_pa = 275_790.0;
    tank.fuel = Some(fuel.into());
    tank.load = holding(fuel, tank.held_kg);
    let truss = part("truss", Some("tank"), 4.0, 1.0);
    let cabin = part("cabin", Some("truss"), 12.0, 12.0);
    Ship {
        bodies: vec![engine, tank, truss, cabin],
        turns: vec![],
        outside_pa: 0.0,
    }
}

fn even(_: u64) -> f64 {
    0.5
}

/// A spread of numbers from 0 to 1, the same each time.
fn odd(n: u64) -> f64 {
    (sse_core::draw::mix64(n + 1) >> 11) as f64 / (1u64 << 53) as f64
}

fn whole_kg(b: &Broken) -> f64 {
    b.pieces.iter().map(|p| p.kg).sum::<f64>()
        + b.cloud.debris_kg
        + b.cloud.vapour_kg
        + b.cloud.ice_kg
}

fn adds_up(s: &Ship, b: &Broken) {
    let kg: f64 = s.bodies.iter().map(|b| b.kg()).sum();
    assert!((whole_kg(b) - kg).abs() < 1e-6 * kg, "{} {kg}", whole_kg(b));
    let p = b
        .pieces
        .iter()
        .fold([0.0; 3], |p, x| add(p, scale(x.v_m_s, x.kg)));
    assert!(norm(p) < 1e-3, "{p:?}");
    let v: BTreeSet<&String> = b.pieces.iter().flat_map(|p| &p.keys).collect();
    assert!(v.len() <= s.bodies.len());
}

#[test]
fn a_ship_is_built_for_its_own_engines() {
    let _g = base_in_force();
    let s = ship("hydrogen-oxygen", 40.0);
    let l = s.limits(&rules(), None);
    // 60 t under 1 MN.
    assert!((l.push_m_s2 - 1.0e6 / 60_000.0).abs() < 1e-9);
    assert!(l.joints.iter().all(|j| j.share < 1.0 / 1.4 + 1e-9), "{l:?}");
    let (rated, breaks) = (l.rated_m_s2.unwrap(), l.breaks_m_s2.unwrap());
    assert!(rated >= l.own_push_m_s2 - 1e-9 && breaks > rated);
    // At the push it breaks at, one joint is at its limit and none past it.
    let at = s.limits(&rules(), Some(breaks));
    assert!(
        (at.joints[0].share - 1.0).abs() < 1e-9,
        "{:?}",
        at.joints[0]
    );
}

#[test]
fn a_ship_is_built_for_the_ride_up() {
    let _g = base_in_force();
    // No engines and no pressure to speak of: only the ride up is left to size its joints.
    let mut s = ship("hydrogen", 40.0);
    for b in &mut s.bodies {
        (b.thrust_n, b.pressure_pa) = (0.0, 0.0);
    }
    let l = s.limits(&rules(), None);
    let ride = rules().ride_up_g * crate::G0;
    assert!((l.rated_m_s2.unwrap() - ride).abs() < 1e-9, "{l:?}");
    let (dry, by) = s.rated_dry(&rules()).unwrap();
    assert!(dry >= ride - 1e-9);
    assert_eq!(by, BuiltFor::RideUp);
}

#[test]
fn an_outside_push_does_not_go_through_the_engine_mount() {
    let _g = base_in_force();
    // A light engine that pushes a heavy ship gently, at the end of it.
    let mut s = ship("hydrogen-oxygen", 40.0);
    s.bodies[0].thrust_n = 1.0e3;
    let own = s.limits(&rules(), None);
    let pushed = s.limits(&rules(), Some(1.0));
    let load = |l: &Limits| l.joints.iter().find(|j| j.key == "tank").unwrap().load_n;
    // Her own engine pushes the other 56 t through its mount; a push of 1 m/s² only hangs its own 4 t on it.
    assert!((load(&own) - 56_000.0 * 1.0e3 / 60_000.0).abs() < 1e-6);
    assert!((load(&pushed) - 4_000.0).abs() < 1e-6);
    // However gentle its engine, it is no weaker than the ride up asks.
    let ride = rules().ride_up_g * crate::G0;
    assert!(own.rated_m_s2.unwrap() >= ride - 1e-9, "{own:?}");
}

#[test]
fn a_harder_push_breaks_every_joint_past_its_limit() {
    let _g = base_in_force();
    let s = ship("hydrogen", 40.0);
    let b = s.collapse(&rules(), Some(1.0e6), &odd);
    adds_up(&s, &b);
    assert_eq!(b.pieces.len(), s.bodies.len());
}

#[test]
fn pressure_outside_is_carried_too() {
    let _g = base_in_force();
    let mut s = ship("hydrogen-oxygen", 40.0);
    let free = s.limits(&rules(), None).joints[0].load_n;
    s.outside_pa = 1.0e7;
    let l = s.limits(&rules(), None);
    assert!((l.joints[0].load_n - free - 1.0e7 * PI * 4.0).abs() < 1.0);
    assert_eq!(l.breaks_m_s2, Some(0.0));
}

#[test]
fn a_turn_loads_its_joints() {
    let _g = base_in_force();
    let mut s = ship("hydrogen-oxygen", 0.0);
    let still = s.limits(&rules(), Some(0.0)).joints[0].load_n;
    s.turns.push(Turn {
        hz: 0.1,
        axis: [0.0, 0.0, 1.0],
        through_m: None,
        parts: None,
    });
    assert!(still < 1.0);
    assert!(s.limits(&rules(), Some(0.0)).joints[0].load_n > 1.0e4);
}

#[test]
fn fuel_and_what_burns_it_go_off_and_hydrogen_alone_does_not() {
    let _g = base_in_force();
    let (both, alone) = (ship("hydrogen-oxygen", 40.0), ship("hydrogen", 40.0));
    let (a, b) = (both.scuttle(&rules(), &odd), alone.scuttle(&rules(), &odd));
    adds_up(&both, &a);
    adds_up(&alone, &b);
    let r = a.cloud.reacted.as_ref().unwrap();
    assert_eq!(r.mix, "hydrogen-oxygen");
    assert!((r.kg - 6000.0).abs() < 1e-6);
    assert!(b.cloud.reacted.is_none());
    assert!(
        a.energy_j > 100.0 * b.energy_j,
        "{} {}",
        a.energy_j,
        b.energy_j
    );
    assert!(b.cloud.ice_kg > 0.5 * 40_000.0 && b.cloud.vapour_kg > 0.05 * 40_000.0);
}

#[test]
fn two_tanks_that_can_burn_together_do() {
    let _g = base_in_force();
    let mut s = ship("ch4", 10.0);
    let mut other = part("lox", Some("tank"), 4.0, 2.0);
    other.held_kg = 30_000.0;
    other.tank_m3 = Some(30.0);
    other.load = holding("o2", 30_000.0);
    s.bodies.push(other);
    let b = s.scuttle(&rules(), &even);
    adds_up(&s, &b);
    assert_eq!(b.cloud.reacted.unwrap().mix, "methane-oxygen");
}

#[test]
fn antimatter_leaves_nothing_solid() {
    let _g = base_in_force();
    let b = ship("antimatter", 0.01).scuttle(&rules(), &odd);
    assert!(b.pieces.is_empty());
    assert!((b.cloud.debris_kg - 20_000.0).abs() < 1.0);
}

#[test]
fn a_hull_gives_way_at_its_weakest_joint_first() {
    let _g = base_in_force();
    let s = ship("hydrogen", 40.0);
    let breaks = s.limits(&rules(), None).breaks_m_s2;
    let first = s.limits(&rules(), breaks).joints[0].key.clone();
    let b = s.collapse(&rules(), None, &odd);
    adds_up(&s, &b);
    assert_eq!(b.steps[0].key, first);
    assert!(b.pieces.len() >= 2);
    assert!(b.steps.windows(2).all(|w| w[0].after_s <= w[1].after_s));
}

#[test]
fn the_same_draw_breaks_it_the_same_way() {
    let _g = base_in_force();
    let s = ship("methane-oxygen", 40.0);
    assert_eq!(s.scuttle(&rules(), &odd), s.scuttle(&rules(), &odd));
    assert_ne!(s.scuttle(&rules(), &odd), s.scuttle(&rules(), &even));
}

#[test]
#[ignore = "prints what some ships do, for a person to read"]
fn show() {
    let _g = base_in_force();
    for (fuel, t) in [
        ("hydrogen-oxygen", 40.0),
        ("methane-oxygen", 200.0),
        ("hydrogen", 40.0),
        ("water", 40.0),
        ("deuterium-helium-3", 40.0),
        ("antimatter", 1e-6),
    ] {
        let s = ship(fuel, t);
        let l = s.limits(&rules(), None);
        println!(
            "{fuel}: built for {:.1} breaks at {:.1} m/s2",
            l.rated_m_s2.unwrap(),
            l.breaks_m_s2.unwrap()
        );
        for (n, b) in [
            ("scuttle", s.scuttle(&rules(), &odd)),
            ("collapse", s.collapse(&rules(), None, &odd)),
        ] {
            println!("  {n}: {:.3e} J {:?}", b.energy_j, b.cloud);
            for p in &b.pieces {
                println!(
                    "    {:?} {:.0} kg {:.1} m/s {:.3} turns/s",
                    p.keys,
                    p.kg,
                    norm(p.v_m_s),
                    p.hz
                );
            }
        }
    }
}

/// The pressure it is said to give way at is the one the joint sums break at.
#[test]
fn a_hull_gives_way_at_the_pressure_it_says() {
    let rules = rules();
    let mut s = ship("hydrogen-oxygen", 40.0);
    for push in [0.0, 9.0] {
        let q = s.squeeze(&rules, push).unwrap();
        assert!(0.0 < q.rated_pa && q.rated_pa < q.breaks_pa, "{q:?}");
        for (pa, share) in [(0.0, 0.0), (q.breaks_pa, 1.0)] {
            s.outside_pa = pa;
            let first = &s.limits(&rules, Some(push)).joints[0];
            assert!(first.share >= share - 1e-9, "{first:?}");
            if share > 0.0 {
                assert!((first.share - share).abs() < 1e-9);
                assert_eq!(first.key, q.joint);
            }
        }
    }
    // A cabin built for one atmosphere with nothing pushing it bears twice that, times its margin.
    s.bodies.truncate(1);
    assert!(s.squeeze(&rules, 0.0).is_none());
}
