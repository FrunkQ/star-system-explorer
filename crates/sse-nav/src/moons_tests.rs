//! Trips to moons: against the textbook, against Apollo, and flown as planned.

use crate::flightlog::{Course as Path, Ephemeris, FlightLog, Mark, Piece, State};
use crate::flightplan::{solve_leg, ENDS_MEET_M};
use crate::kepler::{self, norm, sub, Elements};
use crate::moons::NavMoon;
use crate::scenario::{settings, sol};
use crate::{
    plan, Course, Endpoint, MoonState, Moons, MoonsKnown, NavBody, NavSystem, Prefer, RoutePlan,
    RouteRequest, Ship,
};
use sse_core::math as m;
use sse_core::quantity::consts::DAY;
use sse_core::time::Instant;

/// Planet, moon, distance m, eccentricity, tilt to the ecliptic deg, mass in Earths, radius m.
/// NASA planetary satellite fact sheets, rounded.
const MOONS: [(&str, &str, f64, f64, f64, f64, f64); 7] = [
    ("Earth", "Moon", 3.844e8, 0.0549, 5.1, 0.0123, 1.7374e6),
    ("Mars", "Phobos", 9.376e6, 0.0151, 26.0, 1.78e-9, 1.1e4),
    ("Jupiter", "Europa", 6.711e8, 0.0094, 2.2, 0.008, 1.5608e6),
    (
        "Jupiter", "Ganymede", 1.0704e9, 0.0013, 2.2, 0.0248, 2.6312e6,
    ),
    ("Saturn", "Titan", 1.22187e9, 0.0288, 27.0, 0.0225, 2.5747e6),
    ("Saturn", "Iapetus", 3.5608e9, 0.0286, 17.3, 0.0003, 7.34e5),
    ("Uranus", "Titania", 4.363e8, 0.0011, 97.8, 0.00057, 7.884e5),
];

#[derive(Debug)]
struct Test(Vec<(String, String, f64, f64, Elements)>);

impl Moons for Test {
    fn find(&self, name: &str) -> Option<String> {
        self.0
            .iter()
            .find(|x| x.0 == name || x.0.ends_with(&format!(":{}", name.to_lowercase())))
            .map(|x| x.0.clone())
    }
    fn at(&self, address: &str, t: Instant) -> Option<MoonState> {
        let x = self.0.iter().find(|x| x.0 == address)?;
        let (r_m, v_m_s) = kepler::state_at(&x.4, x.2, t, Instant::ORIGIN);
        Some(MoonState {
            planet: x.1.clone(),
            r_m,
            v_m_s,
            mu: x.3,
        })
    }
    fn name(&self, address: &str) -> Option<String> {
        let last = address.rsplit(':').next()?;
        Some(last[..1].to_uppercase() + &last[1..])
    }
    fn round(&self, address: &str) -> Option<String> {
        self.0.iter().find(|x| x.0 == address).map(|x| x.1.clone())
    }
}

fn with_moons() -> NavSystem {
    let mut sys = sol();
    let (mut near, mut places) = (vec![], vec![]);
    for (k, (planet, name, a_m, e, i_deg, mass, radius)) in MOONS.into_iter().enumerate() {
        let p = sys.held(planet).unwrap().clone();
        let address = format!("{}/body:{}", p.address, name.to_lowercase());
        let body = NavBody {
            address: address.clone(),
            name: name.into(),
            mass_earth: mass,
            radius_m: radius,
            magnetic_moment_a_m2: None,
            air: None,
            ..p.clone()
        };
        places.push((
            address,
            p.address.clone(),
            p.mu(),
            body.mu(),
            Elements {
                a_m,
                e,
                i_deg,
                node_deg: 40.0,
                varpi_deg: 70.0,
                mean_longitude_deg: 50.0 * k as f64,
            },
        ));
        near.push(NavMoon {
            body,
            planet: p.address.clone(),
            a_m,
        });
    }
    sys.near = near;
    sys.moons = Some(MoonsKnown(std::rc::Rc::new(Test(places))));
    sys
}

fn route(sys: &NavSystem, ship: &str, from: &str, to: &str, prefer: Prefer) -> RoutePlan {
    route_of(sys, settings().ships[ship].clone(), from, to, prefer)
}

fn route_of(sys: &NavSystem, ship: Ship, from: &str, to: &str, prefer: Prefer) -> RoutePlan {
    plan(
        &settings(),
        sys,
        &RouteRequest {
            flybys: false,
            ship,
            from: Endpoint::Body(from.into()),
            to: Some(Endpoint::Body(to.into())),
            depart_s: None,
            window_days: 800.0,
            prefer,
            rescue: None,
        },
    )
    .unwrap()
}

fn cheapest(p: &RoutePlan) -> &Course {
    p.candidates
        .iter()
        .min_by(|a, b| a.dv_m_s.total_cmp(&b.dv_m_s))
        .unwrap_or_else(|| panic!("{:#?}", p.refused))
}

/// The plan's own course, flown: its pieces, and the two burns they make.
fn fly(sys: &NavSystem, c: &Course, from: &str, to: &str) -> (FlightLog, Vec<f64>) {
    let leg = serde_json::json!({"from": from, "to": to, "course": c.kind, "wait_days": 1.0});
    // A day's wait first, in the parking orbit it leaves.
    let p = Piece {
        from_s: m::round(c.depart_s) as i64 - 86_400,
        to_s: Some(m::round(c.arrive_s) as i64),
        state: State::Course {
            course: Path::Planned {
                course: leg.clone(),
            },
        },
        mark: Mark::Planned,
        src: None,
        why: None,
        writer: None,
    };
    let pieces = solve_leg(&leg, &p, sys, Some(settings().parking_radii), None)
        .unwrap_or_else(|e| panic!("{from} to {to} by {}: {e}", c.id));
    let log = FlightLog {
        construct: String::new(),
        name: String::new(),
        about: String::new(),
        pieces,
        events: vec![],
    };
    let burns = log.end_burns(sys).iter().filter_map(|b| b.dv_m_s).collect();
    (log, burns)
}

#[test]
fn earth_to_the_moon_in_three_days_costs_what_apollo_spent() {
    let sys = with_moons();
    let low = sys.held("Earth").unwrap().radius_m * settings().parking_radii;
    let at = sys.as_moon(sys.body("Moon").unwrap()).unwrap();
    let (r, v) = sys
        .round_planet(at, Instant::seconds(sys.t0_s as i64))
        .unwrap();
    let mu = sys.held("Earth").unwrap().mu();
    let p = crate::moons::near_path(
        mu,
        low,
        crate::moons::NearEnd::Park,
        crate::moons::NearEnd::Moon(r, v),
        3.0 * DAY,
    )
    .unwrap();
    // Apollo 11 (Orloff, Apollo by the Numbers, NASA SP-2000-4029): 3.05 km/s (10 000 ft/s) out of a 190 km orbit
    // for a 73 hour trip, and 0.89 km/s into lunar orbit. From 640 km up here, so a little less to leave.
    let leave = norm(p.v) - m::sqrt(mu / low);
    let enter = crate::courses::end_burn(&settings(), sys.body("Moon"), norm(sub(p.v_end, v)));
    assert!((2900.0..3100.0).contains(&leave), "{leave}");
    assert!((800.0..1100.0).contains(&enter), "{enter}");
}

#[test]
fn between_two_moons_the_cheapest_coast_is_the_textbook_one() {
    let sys = with_moons();
    let p = route(&sys, "fusion-torch", "Europa", "Ganymede", Prefer::SaveFuel);
    let c = p
        .candidates
        .iter()
        .find(|c| c.id == "lambert-fuel")
        .unwrap_or_else(|| panic!("{:#?}", p.refused));
    let mu = sys.held("Jupiter").unwrap().mu();
    let (d1, d2) = crate::courses::hohmann_dv(mu, 6.711e8, 1.0704e9);
    let s = settings();
    let want = crate::courses::end_burn(&s, sys.body("Europa"), d1)
        + crate::courses::end_burn(&s, sys.body("Ganymede"), d2);
    // The textbook takes the two on circles; Europa's is a hundredth off one.
    assert!((c.dv_m_s / want - 1.0).abs() < 0.03, "{} {want}", c.dv_m_s);
    assert!(c.days < 4.0 && c.depart_s >= sys.t0_s, "{}", c.days);
}

#[test]
fn a_trip_to_a_moon_is_flown_as_planned_and_ends_at_the_moon() {
    let sys = with_moons();
    for (from, to) in [
        ("Earth", "Moon"),
        ("Moon", "Earth"),
        ("Europa", "Ganymede"),
        ("Jupiter", "Europa"),
        ("Titan", "Iapetus"),
        ("Iapetus", "Saturn"),
        ("Uranus", "Titania"),
        ("Moon", "Mars"),
        ("Earth", "Phobos"),
        ("Phobos", "Moon"),
        ("Mars", "Europa"),
        ("Titan", "Ganymede"),
    ] {
        let p = route(&sys, "fusion-torch", from, to, Prefer::SaveFuel);
        let c = p
            .candidates
            .iter()
            .find(|c| c.kind == "lambert")
            .unwrap_or_else(|| panic!("{from} to {to}: {:#?}", p.refused));
        let (log, burns) = fly(&sys, c, from, to);
        let planned: f64 = c.burns.iter().map(|b| b.dv_m_s).sum();
        let flown: f64 = burns.iter().sum();
        println!(
            "{from} to {to}: {:.2} days, planned {planned:.0} m/s, flown {flown:.0}, {} pieces",
            c.days,
            log.pieces.len()
        );
        assert_eq!(burns.len(), 2, "{from} to {to}");
        assert!(
            (flown - planned).abs() < 0.01 * planned,
            "{from} to {to}: planned {planned} m/s, flown {flown}"
        );
        // At the end it is round the moon itself.
        let end = log.pieces.last().unwrap();
        let State::Orbit { around, .. } = &end.state else {
            panic!("{end:?}")
        };
        assert_eq!(around, to);
        let at = end.from_s + 1000;
        let (r, _, _) = sys.place(to, Instant::seconds(at)).unwrap();
        let up = norm(sub(log.at(at, &sys).r_m.unwrap(), r));
        let want = Ephemeris::radius_of(&sys, to).unwrap() * settings().parking_radii;
        assert!(
            (up - want).abs() < ENDS_MEET_M,
            "{from} to {to}: {up} {want}"
        );
    }
}

#[test]
fn a_torch_and_a_slow_drive_go_between_moons() {
    let sys = with_moons();
    for (from, to) in [
        ("Europa", "Ganymede"),
        ("Ganymede", "Europa"),
        ("Titan", "Saturn"),
    ] {
        let p = route(&sys, "fusion-torch", from, to, Prefer::Fastest);
        for c in p.candidates.iter().filter(|c| c.kind == "torch") {
            fly(&sys, c, from, to);
        }
    }
    // A ten-thousandth of a g: no kick, no straight line, so it climbs in a spiral, in the moons' own plane.
    let mut gentle = settings().ships["fusion-torch"].clone();
    gentle.accel_g = 1.0e-4;
    for (from, to) in [
        ("Titan", "Iapetus"),
        ("Moon", "Earth"),
        ("Uranus", "Titania"),
        ("Moon", "Mars"),
    ] {
        let p = route_of(&sys, gentle.clone(), from, to, Prefer::Fastest);
        let c = p
            .candidates
            .iter()
            .find(|c| c.kind == "spiral")
            .unwrap_or_else(|| panic!("{from} to {to}: {:#?}", p.refused));
        let log = fly(&sys, c, from, to).0;
        assert!(log.pieces.len() >= 3, "{from} to {to}");
    }
}

#[test]
fn trips_between_planets_are_the_same_with_moons_known() {
    let (bare, sys) = (sol(), with_moons());
    for (from, to) in [("Earth", "Mars"), ("Mars", "Jupiter")] {
        assert_eq!(
            route(&bare, "fusion-torch", from, to, Prefer::Balanced),
            route(&sys, "fusion-torch", from, to, Prefer::Balanced)
        );
    }
}

#[test]
fn cheapest_of_a_trip_from_a_moon_helps_itself_to_the_moons_motion() {
    let sys = with_moons();
    let moon = route(&sys, "nuclear-thermal", "Moon", "Mars", Prefer::SaveFuel);
    let earth = route(&sys, "nuclear-thermal", "Earth", "Mars", Prefer::SaveFuel);
    // Most of the climb out of Earth's pull is done already: the burn to leave is about half the one from low orbit.
    let (a, b) = (
        cheapest(&moon).burns[0].dv_m_s,
        cheapest(&earth).burns[0].dv_m_s,
    );
    assert!(a < 0.6 * b, "{a} {b}");
}

#[test]
fn only_the_nearest_few_places_are_tried_for_fuel() {
    let (s, sys) = (settings(), with_moons());
    let ship = s.ships["nuclear-thermal"].clone();
    let o = crate::voyage::Options {
        minimise: crate::voyage::Minimise::Fuel,
        gambles: false,
        settings: crate::voyage::VoyageSettings::default(),
    };
    let list = crate::insystem::shortlist(&sys, &ship, &o, ["Ganymede", "Titan"], true);
    assert!(
        (1..=crate::insystem::SHORTLIST).contains(&list.len()),
        "{list:?}"
    );
    // Its own planet's moons come first, and no planet takes the whole list.
    let round = |a: &String| sys.body(a).map(|b| sys.planet_of(b).name.clone());
    assert_eq!(round(&list[0]).as_deref(), Some("Jupiter"), "{list:?}");
    for p in ["Jupiter", "Saturn"] {
        let n = list
            .iter()
            .filter(|a| round(a).as_deref() == Some(p))
            .count();
        assert!(n <= 2, "{p}: {list:?}");
    }
}
