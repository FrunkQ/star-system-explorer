//! A fleet filled in orbit: the rocket law worked back from the landing, and
//! stores that never run dry or over.

use crate::fleet::{plan, ship_need, Climb, Fleet, Landing, Stores};

fn ships(count: f64) -> Fleet {
    Fleet {
        count,
        dry_t: 125.6,
        load_t: 100.0,
        exhaust_km_s: 3.57,
        push_km_s: 3.61,
        fix_km_s: 0.05,
        landing: Some(Landing {
            fuel_t: 55.0,
            load_t: 100.0,
            spare: 0.1,
            ..Landing::default()
        }),
        kept_t: 0.0,
        climb: None,
        tows_t: 0.0,
        tank_t: 1600.0,
        leaves_day: 120.0,
        every_days: 1.0,
    }
}

fn stores(count: f64) -> Stores {
    Stores {
        count,
        holds_t: 1600.0,
        tanker_load_t: 100.0,
        boils_pct_day: 0.1,
        from_day: 10.0,
        to_day: 116.0,
        after_launch_days: 0.3,
        fill_days_before: 3.0,
        first_fill_days_before: 10.0,
    }
}

/// The landing as flown comes back out, and the pushes are the rocket law's
/// (worked here by hand from Tsiolkovsky, so this holds the number itself).
#[test]
fn a_ships_need_is_worked_back_from_its_landing() {
    let n = ship_need(&ships(1.0)).unwrap();
    assert!((n.landing_t - 55.0).abs() < 1e-6, "{}", n.landing_t);
    let there = 125.6 + 100.0 + 55.0 * 1.1;
    let fix = there * (sse_core::math::exp(0.05 / 3.57) - 1.0);
    let push = (there + fix) * (sse_core::math::exp(3.61 / 3.57) - 1.0);
    assert!((n.fix_t - fix).abs() < 1e-3 && (n.push_t - push).abs() < 1e-3);
    assert!((n.need_t - 571.7).abs() < 1.0, "{}", n.need_t);
    // Half the load lands on less fuel, in step with the weight that lands.
    let mut light = ships(1.0);
    light.load_t = 50.0;
    let l = ship_need(&light).unwrap();
    assert!((l.landing_t - 55.0 * 175.6 / 225.6).abs() < 1e-6);
    light.load_t = 700.0;
    assert!(ship_need(&light).unwrap().too_much);
}

#[test]
fn tankers_bring_what_the_ships_take_and_what_boils_away() {
    let p = plan(&[ships(5.0)], Some(&stores(3.0))).unwrap();
    assert_eq!((p.ship_launches, p.stores, &p.why), (5, 3, &None));
    assert!(p.taken_up_t >= p.poured_t + p.boiled_t);
    assert!(p.boiled_t > 0.0 && p.fullest_t <= 1600.0);
    // Nothing boiling away needs no more flights, and loses nothing.
    let mut cold = stores(3.0);
    cold.boils_pct_day = 0.0;
    let c = plan(&[ships(5.0)], Some(&cold)).unwrap();
    assert!(c.boiled_t == 0.0 && c.tankers <= p.tankers);
}

/// One store cannot hold what twenty ships take, so more are added.
#[test]
fn stores_that_would_run_over_are_added_to() {
    let p = plan(&[ships(20.0)], Some(&stores(1.0))).unwrap();
    assert!(p.stores > 3 && p.fullest_t <= 1600.0, "{p:?}");
}

/// A tank that boils as fast as it is filled is said, not looped over for ever.
#[test]
fn a_store_that_never_fills_says_so() {
    let mut s = stores(3.0);
    s.boils_pct_day = 90.0;
    let p = plan(&[ships(5.0)], Some(&s)).unwrap();
    assert!(p.why.is_some_and(|w| w.contains("boils away")));
}

#[test]
fn nobody_goes_and_nothing_flies() {
    let p = plan(&[ships(0.0)], Some(&stores(3.0))).unwrap();
    assert_eq!((p.tankers, p.stores, p.ship_launches), (0, 0, 0));
    let mut bad = ships(1.0);
    bad.exhaust_km_s = 0.0;
    assert!(plan(&[bad], None).is_err());
}

/// A Moon lander by hand: down 2 km/s, up again 2 km/s with 5 t, and 26.5 t
/// pushed out with it that never lands.
#[test]
fn a_lander_brings_the_fuel_it_climbs_on_and_leaves_what_it_tows() {
    let e = |v: f64| sse_core::math::exp(v / 3.57) - 1.0;
    let mut f = ships(1.0);
    f.dry_t = 106.6;
    f.load_t = 20.0;
    f.push_km_s = 4.0;
    f.landing = Some(Landing {
        push_km_s: Some(2.0),
        ..Landing::default()
    });
    f.climb = Some(Climb {
        push_km_s: 2.0,
        load_t: 5.0,
    });
    f.tows_t = 26.5;
    let n = ship_need(&f).unwrap();
    let up = 111.6 * e(2.0);
    let down = (126.6 + up) * e(2.0);
    let fix = (126.6 + up + down) * e(0.05);
    let out = (126.6 + up + down + fix + 26.5) * e(4.0);
    assert!((n.climb_t - up).abs() < 1e-3 && (n.landing_t - down).abs() < 1e-3);
    assert!((n.need_t - (up + down + fix + out)).abs() < 1e-2, "{n:?}");
}

/// A crew capsule that rides along takes no fuel and no turn at a store.
#[test]
fn a_ship_that_takes_nothing_on_does_not_queue() {
    let mut idle = ships(4.0);
    idle.push_km_s = 0.0;
    idle.fix_km_s = 0.0;
    idle.landing = None;
    let (a, b) = (
        plan(&[ships(5.0)], Some(&stores(3.0))).unwrap(),
        plan(&[ships(5.0), idle], Some(&stores(3.0))).unwrap(),
    );
    assert_eq!((a.tankers, a.stores), (b.tankers, b.stores));
    assert_eq!(b.ship_launches, 9);
}

/// The flights by day are the same flights as the totals, each store fed
/// before it is drawn on, and never over what it holds.
#[test]
fn the_flights_by_day_are_the_totals_told_apart() {
    let p = plan(&[ships(5.0), ships(2.0)], Some(&stores(4.0))).unwrap();
    let d = &p.days;
    assert_eq!(d.tankers.len(), p.tankers);
    assert_eq!((d.filled.len(), d.boiled_t.len()), (7, p.stores));
    assert!((d.boiled_t.iter().sum::<f64>() - p.boiled_t).abs() < 1e-6);
    assert!(d.tankers.windows(2).all(|w| w[0].day <= w[1].day));
    let mut each: Vec<_> = d.filled.iter().map(|f| (f.fleet, f.ship)).collect();
    each.sort_unstable();
    each.dedup();
    assert_eq!(each.len(), 7, "each ship is filled once");
    for f in &d.filled {
        let up = d
            .tankers
            .iter()
            .filter(|t| t.store == f.store && t.day < f.day)
            .count() as f64
            * 100.0;
        let out: f64 = d
            .filled
            .iter()
            .filter(|x| x.store == f.store && x.day <= f.day)
            .map(|x| p.ships[x.fleet].need_t)
            .sum();
        assert!(
            up >= out,
            "store {} on day {}: {up} < {out}",
            f.store,
            f.day
        );
    }
}
