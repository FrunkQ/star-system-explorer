//! TV15: the flight computer's offer. Named families from NAV's own
//! candidates, read through the aim and the dials; the list reorders and is
//! marked, never emptied.

use crate::canfly::Aim;
use crate::computer::{chart, Dials, Offer, Row};
use crate::scenario::{settings, sol};
use crate::{Endpoint, RouteRequest, Ship};
use serde_json::json;

fn ask(ship: Ship) -> RouteRequest {
    serde_json::from_value(json!({
        "ship": ship, "from": "Earth", "to": "Mars", "window_days": 800.0
    }))
    .unwrap()
}

fn offer(ship: Ship, aim: Aim, dials: Dials) -> Offer {
    let (s, sys) = (settings(), sol());
    chart(&s, &sys, &ask(ship), aim, &dials).unwrap().1
}

fn row<'a>(o: &'a Offer, family: &str) -> &'a Row {
    o.courses
        .iter()
        .find(|r| r.family == family)
        .unwrap_or_else(|| panic!("no {family} row in {:?}", fams(o)))
}

fn fams(o: &Offer) -> Vec<String> {
    o.courses.iter().map(|r| r.family.clone()).collect()
}

fn ship(id: &str) -> Ship {
    settings().ships[id].clone()
}

/// A crewed torch that can push past its crew: 3 g engine, 1.5 g crew, 4 g frame.
fn hot_torch() -> Ship {
    let mut s = ship("fusion-torch");
    s.accel_g = 3.0;
    s.g_limit = 1.5;
    s.structure_g = Some(2.5);
    s.crew = Some(6);
    s
}

#[test]
fn a_chemical_ship_is_offered_the_window_and_told_what_a_torch_would_need() {
    let sys = sol();
    let o = offer(ship("chemical-transfer"), Aim::Hold, Dials::default());
    let c = row(&o, "cheapest");
    assert!(c.offered);
    assert_eq!(c.real_name, "Hohmann transfer");
    assert!(c.plain.starts_with("Wait "), "{}", c.plain);
    assert_eq!(c.facts.burns, "two short burns");
    assert!(c.leaves_s > sys.t0_s + 30.0 * 86400.0);
    // The strip: a wait, then a burn, a coast, a burn; the tank falls at each burn.
    let kinds: Vec<&str> = c.strip.spans.iter().map(|s| s.kind.as_str()).collect();
    assert_eq!(kinds, ["wait", "burn", "coast", "burn"], "{kinds:?}");
    assert!(c.strip.fuel_left.windows(2).all(|w| w[1][1] < w[0][1]));
    assert!(c.fuel_share > 0.0 && c.fuel_share <= 1.0);
    let e = c.ends.as_ref().unwrap();
    assert!(
        e.to_at_leave_m != e.to_at_arrive_m,
        "the target moves on during the trip"
    );
    assert!(c.weightless_s > 0.9 * c.time_s);
    // A torch family stays on the list, refused, with what it needs.
    let h = row(&o, "hard_burn");
    assert!(!h.offered);
    assert_eq!(
        h.needs.as_deref(),
        Some("a drive that can push for days (a torch)")
    );
    assert_eq!(h.real_name, "Brachistochrone (torch, or direct burn)");
    // No wishes: the cheapest flies.
    assert_eq!(o.courses[o.recommended.unwrap()].family, "cheapest");
    assert_eq!(o.decided_by, "no wish given: the cheapest course");
}

#[test]
fn a_torch_is_recommended_its_direct_burn_until_a_wish_says_otherwise() {
    let o = offer(ship("fusion-torch"), Aim::Hold, Dials::default());
    let r = &o.courses[o.recommended.unwrap()];
    assert_eq!(r.family, "hard_burn", "{:?}", fams(&o));
    assert!(o.decided_by.contains("direct burn"), "{}", o.decided_by);
    assert!(row(&o, "steady_push").offered);
    assert!(row(&o, "steady_push").plain.contains("km/s"));
    // Keep to a small share of the tank: the hard burn is over it, stays on the list, and something cheaper is recommended.
    let small = row(&o, "steady_push")
        .fuel_share
        .min(row(&o, "cheapest").fuel_share)
        * 1.2;
    let o2 = offer(
        ship("fusion-torch"),
        Aim::Hold,
        Dials {
            fuel_share: Some(small),
            ..Dials::default()
        },
    );
    let hb = row(&o2, "hard_burn");
    assert!(
        hb.breaks.iter().any(|b| b.contains("allowed")),
        "{:?}",
        hb.breaks
    );
    let rec = &o2.courses[o2.recommended.unwrap()];
    assert!(rec.breaks.is_empty());
    assert!(rec.fuel_share <= small + 1e-9);
    assert_eq!(
        o2.courses.len(),
        o.courses.len(),
        "a dial never empties the list"
    );
}

#[test]
fn a_date_to_be_there_by_decides_and_says_so() {
    let sys = sol();
    let o = offer(
        ship("fusion-torch"),
        Aim::Hold,
        Dials {
            by_s: Some(sys.t0_s + 60.0 * 86400.0),
            ..Dials::default()
        },
    );
    let c = row(&o, "cheapest");
    assert!(
        c.breaks.iter().any(|b| b.contains("after the date wished")),
        "{:?}",
        c.breaks
    );
    let rec = &o.courses[o.recommended.unwrap()];
    assert!(rec.leaves_s + rec.time_s <= sys.t0_s + 60.0 * 86400.0 + 1.0);
    assert!(
        o.decided_by
            .starts_with("the date to be there by decided it"),
        "{}",
        o.decided_by
    );
}

#[test]
fn a_fly_past_drops_the_arrival_burn_and_states_the_pass() {
    let hold = offer(ship("chemical-transfer"), Aim::Hold, Dials::default());
    let past = offer(ship("chemical-transfer"), Aim::FlyPast, Dials::default());
    let (h, p) = (row(&hold, "cheapest"), row(&past, "cheapest"));
    assert!(p.fuel_share < h.fuel_share);
    assert!(p.dv_m_s < h.dv_m_s);
    let pass = p.pass.as_ref().expect("a fly-past states its pass");
    let mars = sol().body("Mars").unwrap().clone();
    assert!(pass.closest_m > mars.radius_m);
    assert!(pass.speed_m_s > 1000.0);
    assert_eq!(p.strip.spans.iter().filter(|s| s.kind == "burn").count(), 1);
    // A torch passing without its turnover spends about half.
    let th = offer(ship("fusion-torch"), Aim::Hold, Dials::default());
    let tp = offer(ship("fusion-torch"), Aim::FlyPast, Dials::default());
    let (a, b) = (row(&th, "hard_burn"), row(&tp, "hard_burn"));
    assert!(b.dv_m_s < 0.7 * a.dv_m_s, "{} vs {}", b.dv_m_s, a.dv_m_s);
    assert!(b.pass.is_some());
}

#[test]
fn the_push_dial_runs_to_the_engine_with_the_crew_and_frame_marked() {
    let o = offer(hot_torch(), Aim::Hold, Dials::default());
    assert_eq!(o.push_max_g, 3.0);
    let words: Vec<&str> = o.push_marks.iter().map(|m| m.words.as_str()).collect();
    assert!(words.contains(&"home gravity"), "{words:?}");
    assert!(words.contains(&"this crew's limit for hours or more"));
    let frame = o
        .push_marks
        .iter()
        .find(|m| m.red)
        .expect("the frame's mark is red");
    assert_eq!(frame.g, 2.5);
    assert!(o.push_marks.windows(2).all(|w| w[0].g <= w[1].g));
    // At the engine's full push the hard burn breaks the crew and the frame; the crew's row does not.
    let hb = row(&o, "hard_burn");
    assert!(
        hb.breaks.iter().any(|b| b.contains("crew")),
        "{:?}",
        hb.breaks
    );
    assert!(
        hb.breaks.iter().any(|b| b.contains("frame")),
        "{:?}",
        hb.breaks
    );
    assert_eq!(hb.risk.level, "deadly");
    let cl = row(&o, "crew_limit");
    assert!(cl.breaks.is_empty(), "{:?}", cl.breaks);
    assert!((cl.hardest.g - 1.5).abs() < 1e-9, "{}", cl.hardest.g);
    assert!(cl.plain.contains("1.50 g"), "{}", cl.plain);
    assert_eq!(o.courses[o.recommended.unwrap()].family, "crew_limit");
    // Turning the push down to 1 g flies every torch row at 1 g.
    let o1 = offer(
        hot_torch(),
        Aim::Hold,
        Dials {
            push_g: Some(1.0),
            ..Dials::default()
        },
    );
    assert!(row(&o1, "hard_burn").hardest.g <= 1.0 + 1e-9);
    assert!(row(&o1, "hard_burn").breaks.is_empty());
    assert!(o1.courses.iter().all(|r| r.family != "crew_limit"));
    // A crew limit past a weak engine is said beside the slider, not put on it.
    let mut weak = hot_torch();
    weak.accel_g = 0.5;
    let ow = offer(weak, Aim::Hold, Dials::default());
    assert!(
        ow.off_slider
            .iter()
            .any(|w| w.starts_with("this crew's limit")),
        "{:?}",
        ow.off_slider
    );
}

#[test]
fn a_shielded_ship_may_brake_in_the_air_where_there_is_air() {
    let mut s = ship("chemical-transfer");
    s.shield = Some(
        serde_json::from_value(json!({
            "nose_radius_m": 3.0, "max_heat_flux_w_m2": 3.0e6, "kind": "ablative"
        }))
        .unwrap(),
    );
    let o = offer(s, Aim::Hold, Dials::default());
    let a = row(&o, "air_brake");
    assert_eq!(a.real_name, "Aerocapture");
    if a.offered {
        assert!(a.fuel_share < row(&o, "cheapest").fuel_share);
        assert!(a.strip.spans.iter().any(|s| s.kind == "air"));
    } else {
        assert!(a.needs.is_some());
    }
    // A point in space has no air: no row.
    let (st, sys) = (settings(), sol());
    let mut req = ask(ship("chemical-transfer"));
    let (r, v) = sys.at(sys.body("Mars").unwrap(), sys.t0_s);
    req.to = Some(Endpoint::State { r_m: r, v_m_s: v });
    let o2 = chart(&st, &sys, &req, Aim::Hold, &Dials::default())
        .unwrap()
        .1;
    assert!(o2.courses.iter().all(|r| r.family != "air_brake"));
}

#[test]
fn landing_is_priced_and_a_world_with_no_ground_says_so() {
    let o = offer(ship("fusion-torch"), Aim::Land, Dials::default());
    assert!(o
        .courses
        .iter()
        .filter(|r| r.offered)
        .all(|r| r.family.is_empty()
            || r.breaks.is_empty()
            || r.breaks
                .iter()
                .any(|b| b.starts_with("cannot land at Mars"))));
    let (st, sys) = (settings(), sol());
    let mut req = ask(ship("fusion-torch"));
    req.to = Some(Endpoint::Body("Jupiter".into()));
    let oj = chart(&st, &sys, &req, Aim::Land, &Dials::default())
        .unwrap()
        .1;
    let hb = row(&oj, "hard_burn");
    assert!(
        hb.breaks
            .iter()
            .any(|b| b.starts_with("cannot land at Jupiter")),
        "{:?}",
        hb.breaks
    );
}
