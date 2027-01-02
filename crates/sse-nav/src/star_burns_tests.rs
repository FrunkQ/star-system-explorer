//! VS2: stop, turn and go between the stars, from the planner to a place on any date.

use crate::flightlog::{At, FlightLog, Mark, Piece, State};
use crate::kepler::{norm, sub, V3};
use crate::links::Links;
use crate::star_burns::StarDrift;
use crate::voyage::{plan_from_drift, Goal, Leg, Minimise, Options, Voyage, VoyageSystem, PC_M};
use crate::Ship;
use sse_core::quantity::consts::DAY;

const C_KM_S: f64 = 299_792.458;

fn star(id: &str, x: f64) -> VoyageSystem {
    VoyageSystem {
        id: id.into(),
        name: String::new(),
        xyz_pc: [x, 0.0, 0.0],
        fuel: vec![],
        sources: None,
        surveyed: true,
        fuel_odds: None,
        odds_from: String::new(),
        star: None,
    }
}

fn ship() -> Ship {
    let mut s = crate::scenario::settings().ships["fusion-torch"].clone();
    // A drive with the reach for it: what is tested is the flight, not this ship's tanks.
    s.exhaust_km_s = 290_000.0;
    s.accel_g = 1.0;
    s.g_limit = 2.0;
    s
}

fn go(s: &Ship, d: StarDrift, to: &str) -> Result<Voyage, Vec<String>> {
    let mut settings = crate::scenario::settings().voyage;
    settings.max_flight_pc = 10.0;
    let o = Options {
        minimise: Minimise::HomeTime,
        gambles: false,
        settings,
    };
    let systems = [star("home", 0.0), star("away", 3.0)];
    plan_from_drift(
        s,
        None,
        &systems,
        d,
        &Goal::To(to.into()),
        &o,
        &Links::default(),
    )
}

/// Where a leg has the ship `t` seconds in, by the flight log itself.
fn read(leg: &Leg, t: i64) -> At {
    let span = (leg.home_days * DAY).round() as i64;
    FlightLog {
        construct: String::new(),
        name: String::new(),
        about: String::new(),
        pieces: vec![Piece {
            from_s: 0,
            to_s: Some(span),
            state: State::BetweenStars {
                leg: serde_json::to_value(leg).unwrap(),
            },
            mark: Mark::Planned,
            src: None,
            why: None,
            writer: None,
        }],
        events: vec![],
    }
    .at(t, &crate::scenario::sol())
}

/// The ship integrated step by step at a steady felt push, special relativity by hand: no block is read.
fn by_hand(v0: f64, a: f64, t: f64) -> (f64, f64, f64) {
    let c = C_KM_S * 1000.0;
    let mut u = v0 / (1.0 - v0 * v0).sqrt();
    let (mut x, mut aboard) = (0.0, 0.0);
    let n = 200_000;
    let h = t / f64::from(n);
    for _ in 0..n {
        let mid = u + 0.5 * a * h / c;
        let g = (1.0 + mid * mid).sqrt();
        x += mid / g * c * h;
        aboard += h / g;
        u += a * h / c;
    }
    (x, u / (1.0 + u * u).sqrt(), aboard)
}

#[test]
fn it_stops_turns_and_accelerates_away() {
    // Two parsecs out, making for `away` at half the speed of light; back home.
    let d = StarDrift {
        at_pc: [2.0, 0.0, 0.0],
        v_km_s: [0.5 * C_KM_S, 0.0, 0.0],
    };
    let v = go(&ship(), d, "home").unwrap();
    assert_eq!(v.legs.len(), 1);
    let leg = &v.legs[0];
    let l = leg.leaves.as_ref().unwrap();
    let s = l
        .stops
        .as_ref()
        .expect("it cannot fly home without stopping");
    // The stop, against the same burn integrated by hand.
    let t = s.home_days * DAY;
    let (x, beta, aboard) = by_hand(0.5, -l.accel_m_s2, t);
    assert!(beta.abs() < 1e-6, "{beta}");
    assert!((s.distance_pc * PC_M / x - 1.0).abs() < 1e-6);
    assert!((s.ship_days * DAY / aboard - 1.0).abs() < 1e-6);
    // Half light's speed at 1 g: about 204 days at home, and shorter aboard.
    assert!(
        (s.home_days - 204.0).abs() < 1.0 && s.ship_days < s.home_days,
        "{s:?}"
    );
    // Its place and motion on dates through the flight: out, slower, still, then back the other way.
    let x = |t: f64| {
        let a = read(leg, t.round() as i64);
        (a.at_pc.unwrap()[0], a.v_km_s.unwrap()[0] / C_KM_S)
    };
    let (p0, v0) = x(0.0);
    assert!((p0 - 2.0).abs() < 1e-12 && (v0 - 0.5).abs() < 1e-9);
    let (p1, v1) = x(0.5 * t);
    let (hand, beta, _) = by_hand(0.5, -l.accel_m_s2, (0.5 * t).round());
    assert!((p1 - 2.0 - hand / PC_M).abs() < 1e-7 && (v1 - beta).abs() < 1e-6);
    let (p2, v2) = x(t);
    assert!((p2 - s.at_pc[0]).abs() < 1e-7 && v2.abs() < 1e-6 && p2 > p1);
    let (p3, v3) = x(t + 100.0 * DAY);
    assert!(v3 < 0.0 && p3 < p2, "{p3} {v3}");
    let end = leg.home_days * DAY;
    let (p4, v4) = x(end);
    assert!(p4.abs() < 1e-6 && v4.abs() < 1e-3, "{p4} {v4}");
    // Joined where the stop ends, to a second's flight.
    let (a, b) = (x(t - 1.0), x(t + 1.0));
    assert!((a.0 - b.0).abs() < 1e-9 && (a.1 - b.1).abs() < 1e-6);
    assert!(leg.words.contains("braking to a stop"), "{}", leg.words);
    // Stopping is paid for: more propellant than the same way home from rest.
    let still = go(
        &ship(),
        StarDrift {
            v_km_s: [0.0; 3],
            at_pc: s.at_pc,
        },
        "home",
    )
    .unwrap();
    assert!(leg.propellant_t > still.legs[0].propellant_t);
    assert!(still.legs[0].leaves.is_none());
}

#[test]
fn a_drift_already_on_its_way_carries_on() {
    let d = StarDrift {
        at_pc: [1.0, 0.0, 0.0],
        v_km_s: [0.3 * C_KM_S, 0.0, 0.0],
    };
    let v = go(&ship(), d, "away").unwrap();
    let leg = &v.legs[0];
    let l = leg.leaves.as_ref().unwrap();
    assert!(l.stops.is_none(), "{leg:?}");
    // Quicker than from rest at the same place, and never slower than it was.
    let still = go(
        &ship(),
        StarDrift {
            v_km_s: [0.0; 3],
            ..d
        },
        "away",
    )
    .unwrap();
    assert!(leg.home_days < still.home_days);
    assert!(leg.peak_beta.unwrap() > 0.3);
    let end = leg.home_days * DAY;
    let mut last = 0.0;
    for k in 0..=50 {
        let a = read(leg, (end * f64::from(k) / 50.0).round() as i64);
        let x = a.at_pc.unwrap()[0];
        assert!(x > last || k == 0, "{k}: {x} {last}");
        last = x;
        if k == 0 {
            assert!((norm(a.v_km_s.unwrap()) / C_KM_S - 0.3).abs() < 1e-9);
        }
    }
    let there: V3 = read(leg, end.round() as i64).at_pc.unwrap();
    assert!(norm(sub(there, [3.0, 0.0, 0.0])) < 1e-6, "{there:?}");
    // Speed is the rate its place changes at: read from the places alone.
    for f in [0.2, 0.5, 0.8] {
        let t = (end * f).round() as i64;
        let (a, b) = (read(leg, t - 5000), read(leg, t + 5000));
        let rate = (b.at_pc.unwrap()[0] - a.at_pc.unwrap()[0]) * PC_M / 1e7;
        let says = read(leg, t).v_km_s.unwrap()[0];
        assert!((rate / says - 1.0).abs() < 1e-4, "{f}: {rate} {says}");
    }
}

#[test]
fn a_ship_that_cannot_stop_is_told_why() {
    let mut s = ship();
    s.exhaust_km_s = 2000.0;
    let d = StarDrift {
        at_pc: [2.0, 0.0, 0.0],
        v_km_s: [0.5 * C_KM_S, 0.0, 0.0],
    };
    let why = go(&s, d, "home").unwrap_err();
    assert!(why[0].contains("stopping its drift"), "{why:?}");
}

/// A flight broken off in its coast had burned all but its braking and its reserve: from that drift it can still stop
/// at its star, with a little of the reserve if it must, and it says so. With less than the braking takes, it cannot.
#[test]
fn a_drift_brakes_with_its_reserve_when_it_must() {
    let d = StarDrift {
        at_pc: [1.0, 0.0, 0.0],
        v_km_s: [0.3 * C_KM_S, 0.0, 0.0],
    };
    let full = ship();
    let ratio = sse_core::math::exp(sse_core::math::atanh(0.3) * C_KM_S / full.exhaust_km_s);
    let with = |reserve: f64, spare: f64| Ship {
        reserve,
        propellant_t: Some(full.dry_t * ratio * spare - full.dry_t),
        ..full.clone()
    };
    let v = go(&with(0.05, 1.02), d, "away").unwrap();
    let leg = &v.legs[0];
    let l = leg.leaves.as_ref().unwrap();
    assert!(l.stops.is_none(), "{leg:?}");
    assert!(l.reserve_t.unwrap() > 0.0);
    assert!(leg.words.contains("of its reserve"), "{}", leg.words);
    assert!(leg.propellant_left_t > 0.0);
    assert!((leg.peak_beta.unwrap() - 0.3).abs() < 1e-9);
    assert!(go(&with(0.05, 0.99), d, "away").is_err());
}
