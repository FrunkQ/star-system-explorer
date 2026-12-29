//! Starship's version 3 flights in the History of spaceflight pack, as written by
//! `scripts/spaceflight/starship_flights.py`: Flight 16's two stages both come back to the pad they
//! left, one after the other, and its orbit lies where the flown one did.
use sse_core::math as m;
use sse_nav::flightlog::{Ephemeris, FlightLog, Mark, State, What};
use sse_nav::kepler::{norm, sub};
use sse_nav::scenario::sol;

/// J2000.0 on the nav fixture's own clock (as in `sol_today_logs.rs`).
const FIX_J2000: i64 = 63_115_200_000;
/// GCAT's launch, 21 December 2026 21:13:57 UTC, in seconds of TT from J2000.0.
const LAUNCH: i64 = 851_159_706;
const PAD_2: (f64, f64) = (25.9971, -97.1581);

fn log(path: &str) -> FlightLog {
    let p = format!(
        "{}/../../store-packs/sol-today/logs/{path}.json",
        env!("CARGO_MANIFEST_DIR")
    );
    serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap()
}

/// When a craft stood on Pad 2: from and to, seconds from J2000.0.
fn on_pad(l: &FlightLog) -> Vec<(i64, Option<i64>)> {
    l.pieces
        .iter()
        .filter(|p| matches!(&p.state, State::Landed { lat_deg, lon_deg, .. } if (*lat_deg, *lon_deg) == PAD_2))
        .map(|p| (p.from_s, p.to_s))
        .collect()
}

#[test]
fn both_stages_of_flight_16_are_caught_where_they_left_from() {
    let (ship, booster) = (log("starship-flight-16"), log("super-heavy-23"));
    let (s, b) = (on_pad(&ship), on_pad(&booster));
    assert_eq!((s.len(), b.len()), (1, 1));
    // The booster 6 min 29 s after launch, the ship 22 h 31 min 19 s after it.
    assert_eq!(b[0].0 - LAUNCH, 389);
    assert_eq!(s[0].0 - LAUNCH, 81_079);
    assert!(b[0].1.unwrap() < s[0].0, "one at a time on the pad");
    for l in [&ship, &booster] {
        assert!(l.events.iter().any(|e| matches!(e.what, What::Landing)));
        assert!(matches!(
            l.pieces.last().unwrap().state,
            State::Landed { .. }
        ));
    }
    assert_eq!(ship.pieces[0].from_s, LAUNCH);
    let caught = ship.events.iter().find(|e| matches!(e.what, What::Landing));
    assert_eq!(caught.unwrap().mark, Mark::Recorded);
}

/// No earlier version 3 flight brings both stages back to the pad.
#[test]
fn flight_16_is_the_first_to_bring_both_back() {
    for (n, booster, ship_home) in [
        (12, 19, false),
        (13, 20, false),
        (14, 21, false),
        (15, 22, true),
    ] {
        let ship = log(&format!("starship/starship-flight-{n}"));
        assert_eq!(!on_pad(&ship).is_empty(), ship_home, "flight {n}");
        let b = log(&format!("starship/super-heavy-{booster}"));
        assert!(
            matches!(b.pieces.last().unwrap().state, State::Gone { .. }),
            "booster {booster}"
        );
    }
}

/// The orbit is placed over the ground: it takes up where the climb left off, and it meets the air
/// west of Hawaii, where SpaceX's last checkpoint was, 22 minutes before the catch in Texas.
#[test]
fn flight_16_comes_home_over_hawaii() {
    let sys = sol();
    let mut l = log("starship-flight-16");
    l.moved_by(FIX_J2000).unwrap();
    let t0 = LAUNCH + FIX_J2000;
    let from_earth = |t: i64| {
        let at = l.at(t, &sys);
        assert_eq!(at.kind, "orbit");
        let e = Ephemeris::body(
            &sys,
            "u:sol/sys:sun/body:earth",
            sse_core::time::Instant::seconds(t),
        )
        .unwrap();
        sub(at.r_m.unwrap(), e.0)
    };
    // One second either side of the burn that makes it an orbit.
    let burn = t0 + 1_556;
    let jump = norm(sub(from_earth(burn + 1), from_earth(burn - 1)));
    assert!(jump < 40e3, "{} km at the burn", jump / 1e3);
    // The last second in orbit, turned from the ecliptic to the ground below.
    let t = t0 + 79_800;
    let r = from_earth(t);
    let tilt = 23.439_291_1_f64.to_radians();
    let (se, ce) = (m::sin(tilt), m::cos(tilt));
    let (y, z) = (r[1] * ce - r[2] * se, r[1] * se + r[2] * ce);
    let lat = m::atan2(z, (r[0] * r[0] + y * y).sqrt()).to_degrees();
    let days = (t - FIX_J2000) as f64 / 86_400.0;
    let turn = 280.147 + 360.985_623_5 * days;
    let lon = (m::atan2(y, r[0]).to_degrees() - turn + 180.0).rem_euclid(360.0) - 180.0;
    let high = norm(r) / 1e3 - 6_378.0;
    assert!(
        (15.0..25.0).contains(&lat) && (-172.0..-155.0).contains(&lon),
        "{lat} N {lon} E"
    );
    assert!((60.0..160.0).contains(&high), "{high} km up");
}

/// The booster's way home is a path of our own, marked so: let go and caught at the times SpaceX published, first further
/// out and up to 96 km, then down to the tower's arms. The track says that it does not draw it.
#[test]
fn flight_16s_booster_flies_home_on_a_path_marked_as_ours() {
    let mut l = log("super-heavy-23");
    let p = &l.pieces[1];
    let State::Hop {
        to_lat_deg,
        to_lon_deg,
        path,
        ..
    } = &p.state
    else {
        panic!("{:?}", p.state)
    };
    assert_eq!((*to_lat_deg, *to_lon_deg), PAD_2);
    assert_eq!(
        (p.mark, p.src.as_deref()),
        (Mark::Estimated, Some("estimate"))
    );
    let (a, b) = (p.from_s, p.to_s.unwrap());
    assert_eq!((a - LAUNCH, b - LAUNCH), (140, 389));
    let end = path.last().unwrap();
    assert!((end[0] - 249.0).abs() < 0.3 && (end[1] - 1.0).abs() < 1e-3);
    assert!(end[2] < 60.0, "{end:?}");
    let high = path.iter().map(|x| x[2]).fold(0.0, f64::max);
    assert!((90_000.0..100_000.0).contains(&high), "{high}");
    l.moved_by(FIX_J2000).unwrap();
    let (a, b) = (a + FIX_J2000, b + FIX_J2000);
    let track = l.track(&sol(), a - 140, b + 600, a, 32);
    assert_eq!(track.gaps, [[a, b]]);
}

/// Nothing is drawn of the climb or of the fall through the air, and the track says which seconds those are.
#[test]
fn the_track_says_where_flight_16_is_not_drawn() {
    let sys = sol();
    let mut l = log("starship-flight-16");
    l.moved_by(FIX_J2000).unwrap();
    let t0 = LAUNCH + FIX_J2000;
    let track = l.track(&sys, t0, t0 + 81_079, t0, 32);
    assert_eq!(track.gaps, [[t0, t0 + 488], [t0 + 79_801, t0 + 81_079]]);
}
