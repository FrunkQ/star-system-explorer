//! TV20 `places_for`: every kind of place at a world, reachable or not, each
//! with the verdict of `can_fly` and the reason in words.

use crate::canfly::Aim;
use crate::places::{places_for, Known, Place, PlaceAsk, Places};
use crate::scenario::{settings, sol};
use crate::Ship;

fn torch() -> Ship {
    settings().ships["fusion-torch"].clone()
}

fn at(body: &str, from: &str, ship: &Ship, known: &[Known]) -> Places {
    let (s, sys) = (settings(), sol());
    let ask = PlaceAsk {
        known,
        t0_s: sys.t0_s,
        ..Default::default()
    };
    places_for(&s, &sys, ship, from, body, &ask).unwrap()
}

fn kind<'a>(p: &'a Places, k: &str) -> &'a Place {
    p.places
        .iter()
        .find(|x| x.kind == k)
        .unwrap_or_else(|| panic!("no {k}"))
}

#[test]
fn mars_has_its_orbits_its_points_and_its_ground() {
    let p = at("Mars", "Earth", &torch(), &[]);
    let low = kind(&p, "low_orbit");
    // The trip is the flight computer's pick (a torch's direct burn, fuel-tight).
    assert_ne!(low.verdict.can, "no", "{}", low.verdict.words);
    assert!(
        low.verdict.words.starts_with("reaches Mars in "),
        "{}",
        low.verdict.words
    );
    assert_eq!(low.default_aim, Aim::Hold);
    assert!(
        low.verdict.dose_msv.is_some_and(|d| d > 0.0),
        "the dose on the way is said"
    );
    let sync = kind(&p, "sync_orbit");
    // Areostationary orbit: about 17,000 km up (20,428 km from the centre).
    let r = sync.target.r_m.unwrap();
    assert!((r - 2.0428e7).abs() < 2.0e5, "{r}");
    assert!(
        sync.verdict.words.contains("km/s to the synchronous orbit"),
        "{}",
        sync.verdict.words
    );
    let high = kind(&p, "high_orbit");
    assert!(high.target.r_m.unwrap() > r);
    let lps: Vec<&str> = p
        .places
        .iter()
        .filter_map(|x| x.target.l_point.as_deref())
        .collect();
    assert_eq!(lps, ["L1", "L2", "L3", "L4", "L5"]);
    let g = kind(&p, "ground");
    assert!((g.figures["gravity_g"] - 0.38).abs() < 0.01);
    assert_eq!(g.default_aim, Aim::Land);
    assert!(p.places.iter().all(|x| x.kind != "dive"));
    assert_eq!(kind(&p, "point").default_aim, Aim::Hold);
}

#[test]
fn venus_turns_too_slowly_for_a_synchronous_orbit() {
    let p = at("Venus", "Earth", &torch(), &[]);
    let sync = kind(&p, "sync_orbit");
    assert_eq!(sync.verdict.can, "no");
    assert!(
        sync.verdict.words.contains("turns too slowly"),
        "{}",
        sync.verdict.words
    );
    assert!(sync.verdict.words.contains("backwards"));
    assert!(sync.target.r_m.is_none());
}

#[test]
fn a_giant_has_no_ground_but_a_dive() {
    let p = at("Jupiter", "Earth", &torch(), &[]);
    let g = kind(&p, "ground");
    assert_eq!(g.verdict.can, "no");
    assert!(
        g.verdict.words.starts_with("no ground"),
        "{}",
        g.verdict.words
    );
    let d = kind(&p, "dive");
    assert_eq!(d.default_aim, Aim::FlyPast);
    assert!(!d.notes.is_empty());
    // Jupiter's synchronous orbit exists, about 160,000 km from its centre.
    let r = kind(&p, "sync_orbit").target.r_m.unwrap();
    assert!((r - 1.6e8).abs() < 0.05e8, "{r}");
}

#[test]
fn known_constructs_and_sites_are_listed_with_their_aims() {
    let known = vec![
        Known {
            kind: "construct".into(),
            id: "c:station".into(),
            name: "Deimos Yard".into(),
            r_m: Some(2.3e7),
        },
        Known {
            kind: "site".into(),
            id: "site:jezero".into(),
            name: "Jezero base".into(),
            r_m: None,
        },
    ];
    let p = at("Mars", "Earth", &torch(), &known);
    let c = kind(&p, "construct");
    assert_eq!(c.default_aim, Aim::Dock);
    assert_eq!(c.target.id.as_deref(), Some("c:station"));
    assert!(
        c.verdict.words.contains("Deimos Yard"),
        "{}",
        c.verdict.words
    );
    let s = kind(&p, "site");
    assert_eq!(s.default_aim, Aim::Land);
    assert_eq!(s.verdict.can, kind(&p, "ground").verdict.can);
}

#[test]
fn already_at_the_world_a_change_of_orbit_is_priced_and_a_dry_ship_cannot_climb() {
    let p = at("Mars", "Mars", &torch(), &[]);
    assert_eq!(kind(&p, "low_orbit").verdict.words, "already here");
    assert!(kind(&p, "high_orbit")
        .verdict
        .words
        .starts_with("already here:"));
    let mut dry = torch();
    dry.propellant_t = Some(0.0);
    let p = at("Mars", "Mars", &dry, &[]);
    let h = kind(&p, "high_orbit");
    assert_eq!(h.verdict.can, "no", "{}", h.verdict.words);
    assert!(h.verdict.words.contains("takes"), "{}", h.verdict.words);
    // A ship that cannot reach the world says why on every place it would fly to.
    let p = at("Neptune", "Earth", &dry, &[]);
    assert!(
        p.places.iter().all(|x| x.verdict.can == "no"),
        "{:?}",
        p.places
            .iter()
            .map(|x| &x.verdict.words)
            .collect::<Vec<_>>()
    );
}

#[test]
fn the_place_list_names_the_course_the_computer_recommends() {
    use crate::computer::{chart, span_words, Dials};
    use crate::{Endpoint, RouteRequest};
    let (s, sys) = (settings(), sol());
    let ship = settings().ships["chemical-transfer"].clone();
    let p = at("Mars", "Earth", &ship, &[]);
    let req = RouteRequest {
        ship: ship.clone(),
        from: Endpoint::Body("Earth".into()),
        to: Some(Endpoint::Body("Mars".into())),
        depart_s: Some(sys.t0_s),
        window_days: 365.0,
        prefer: Default::default(),
        rescue: None,
        flybys: false,
    };
    let o = chart(&s, &sys, &req, Aim::Hold, &Dials::default())
        .unwrap()
        .1;
    let r = &o.courses[o.recommended.expect("a course")];
    let words = &kind(&p, "low_orbit").verdict.words;
    assert!(
        words.contains(&format!("in {} by {}", span_words(r.time_s), r.real_name)),
        "{words} against {} {}",
        span_words(r.time_s),
        r.real_name
    );
}

#[test]
fn the_place_list_follows_the_dials_the_course_list_is_given() {
    use crate::computer::{chart, Dials};
    use crate::{Endpoint, RouteRequest};
    let (s, sys) = (settings(), sol());
    let ship = torch();
    let dials = Dials {
        fuel_share: Some(0.5),
        risk: Some("some".into()),
        ..Default::default()
    };
    let ask = PlaceAsk {
        known: &[],
        t0_s: sys.t0_s,
        dials: dials.clone(),
        window_days: None,
    };
    let p = places_for(&s, &sys, &ship, "Earth", "Mars", &ask).unwrap();
    let req = RouteRequest {
        ship: ship.clone(),
        from: Endpoint::Body("Earth".into()),
        to: Some(Endpoint::Body("Mars".into())),
        depart_s: Some(sys.t0_s),
        window_days: 365.0,
        prefer: Default::default(),
        rescue: None,
        flybys: false,
    };
    let o = chart(&s, &sys, &req, Aim::Hold, &dials).unwrap().1;
    let r = &o.courses[o.recommended.expect("a course")];
    let words = &kind(&p, "low_orbit").verdict.words;
    assert!(
        words.contains(&r.real_name),
        "{words} against {}",
        r.real_name
    );
    // With no dials the torch's direct burn is named instead.
    let plain = at("Mars", "Earth", &ship, &[]);
    assert_ne!(&kind(&plain, "low_orbit").verdict.words, words);
}
