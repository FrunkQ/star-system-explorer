//! GU10: caves as landform passage rows, and every passage's openings.

use crate::caves::{passages, row_passages, Passage, OPENING_FORMS};
use crate::ground::{self, GroundWorld};
use crate::landforms::{self, LandformTable};
use crate::scenario::{fixtures, settings};
use crate::survey::{survey_world, Survey, SurveyOptions};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;

fn surveyed(name: &str) -> Survey {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .expect("fixture")
        .body;
    let mut s = crate::detail::orbit_settings(&settings());
    s.atlas.tile_samples = 32;
    survey_world(
        &s,
        &b,
        &Seed::from_text("sse4-cave-rows-tests"),
        b.age_gyr,
        &SurveyOptions::default(),
    )
    .expect("survey")
}

/// Wet soluble ground on the Earth fixture (sediment under rain): the first
/// place on a coarse grid, from the equator out, with a dozen caves in its window, a dozen in the
/// next one north, and a spring among them. Where its limestone, rain and
/// springs fall is drawn with the world, and fewer than one cave in ten drains to a
/// spring, so a place taken blind can hold none (chosen by its spring since
/// L7k, 29 Dec 2026).
fn karst(sv: &Survey) -> (f64, f64) {
    let spring = |p: &Passage| p.openings.iter().any(|o| o.form == "portal");
    // From the equator out, north before south.
    (0..25)
        .map(|k: i32| if k % 2 == 1 { (k + 1) / 2 } else { -k / 2 })
        .flat_map(|i| (-18..18).map(move |j| (5.0 * i as f64, 10.0 * j as f64)))
        .find(|&(la, lo)| {
            let here = rows_at(sv, la, lo, 10.0);
            if here.len() < 12 {
                return false;
            }
            let north = rows_at(sv, la + 0.18, lo, 10.0);
            north.len() >= 12
                && here
                    .iter()
                    .take(12)
                    .chain(north.iter().take(12))
                    .any(spring)
        })
        .expect("wet soluble ground with a spring somewhere on the Earth fixture")
}

fn rows_at(sv: &Survey, lat: f64, lon: f64, r_km: f64) -> Vec<Passage> {
    let gs = ground::settings();
    let w = GroundWorld::of(sv, &gs).expect("ground");
    row_passages(&settings().caves, &w, &landforms::table(), lat, lon, r_km).1
}

/// Every opening is a trench, a shaft or a portal; a passage stays under
/// the ground except where it opens; a portal is where its floor meets it.
fn check_openings(p: &Passage) {
    assert_eq!(p.nodes.len(), p.segments.len() + 1, "{}", p.id);
    for o in &p.openings {
        assert!(
            OPENING_FORMS.contains(&o.form.as_str()),
            "{}: {}",
            p.id,
            o.form
        );
        assert!(o.node <= o.to_node && o.to_node < p.nodes.len(), "{}", p.id);
        assert!(o.width_m > 0.0);
        if o.form != "trench" {
            assert_eq!(o.node, o.to_node);
        }
    }
    if p.kind != "lava-tube" {
        assert_eq!(p.entrances as usize, p.openings.len());
    }
}

/// Solution caves run where the ground is soluble and wet, the same caves
/// from any window, under their own rule's sizes.
#[test]
fn solution_caves_are_one_world_from_any_window() {
    let sv = surveyed("Earth");
    let at = karst(&sv);
    let a = rows_at(&sv, at.0, at.1, 10.0);
    assert!(!a.is_empty(), "wet soluble ground holds caves");
    assert_eq!(a, rows_at(&sv, at.0, at.1, 10.0));
    // The next window north too: about one cave in five drains to a spring,
    // so a dozen caves can hold none (counted 26 Dec 2026: 16 of 73).
    let north = rows_at(&sv, at.0 + 0.18, at.1, 10.0);
    let t = landforms::table();
    let rule = t
        .rows
        .iter()
        .find(|r| r.id == "solution-cave")
        .and_then(|r| r.passage.clone())
        .expect("the solution cave row");
    let mut shared = 0;
    let mut daylight = 0;
    for p in a.iter().take(12).chain(north.iter().take(12)) {
        assert!(p.id.starts_with("solution-cave@"), "{}", p.id);
        assert_eq!(
            (p.kind.as_str(), p.rock.as_str()),
            ("solution-cave", "sediment")
        );
        assert!(p.width_m >= rule.width_m[0] - 1e-9 && p.width_m <= rule.width_m[1] + 1e-9);
        check_openings(p);
        // Under the ground, a roof and a passage deep, except at a mouth.
        let last = p.nodes.len() - 1;
        let portal = p.openings.iter().any(|o| o.form == "portal");
        for (i, n) in p.nodes.iter().enumerate() {
            if portal && i == last {
                assert!(
                    (n.floor_m - n.ground_m).abs() < 1e-9,
                    "a mouth meets the ground"
                );
            } else {
                assert!(
                    n.floor_m < n.ground_m - p.segments[i.min(last - 1)].height_m * 0.99,
                    "{} node {i}",
                    p.id
                );
            }
        }
        if portal {
            daylight += 1;
            let o = p.openings.iter().find(|o| o.form == "portal").unwrap();
            assert_eq!((o.node, o.kind.as_str()), (last, "spring"));
        }
        assert_eq!(p.openings[0].kind, "sinkhole");
        // The floor never rises downstream.
        for w in p.nodes.windows(2) {
            assert!(w[1].floor_m <= w[0].floor_m + 1e-9 || portal, "{}", p.id);
        }
        let mid = &p.nodes[p.nodes.len() / 2];
        let b = rows_at(&sv, mid.lat_deg, mid.lon_deg, 1.0);
        if let Some(q) = b.iter().find(|q| q.id == p.id) {
            // The same cave node for node (x and y are each window's own frame).
            assert_eq!(
                (&p.segments, &p.openings, &p.cause),
                (&q.segments, &q.openings, &q.cause)
            );
            for (x, y) in p.nodes.iter().zip(&q.nodes) {
                assert_eq!(
                    (x.lat_deg, x.lon_deg, x.ground_m, x.floor_m, &x.entrance),
                    (y.lat_deg, y.lon_deg, y.ground_m, y.floor_m, &y.entrance)
                );
            }
            shared += 1;
        }
    }
    assert!(
        shared > 0,
        "a cave found again from a window round its middle"
    );
    assert!(daylight > 0, "some drain out to a spring");
}

/// Caves run where the physical state makes them: no soluble rock and no
/// melting ice on the Moon, so no solution or ice caves there.
#[test]
fn the_moon_has_only_lava_tubes() {
    let sv = surveyed("Moon");
    for (la, lo) in [(0.0, 0.0), (20.0, -30.0), (-45.0, 120.0)] {
        assert!(rows_at(&sv, la, lo, 10.0).is_empty());
    }
}

/// An ice sheet lies over its bedrock as a cover: caves melt in it where its
/// summer reaches the melt, in ice whatever the rock below; none in the ice
/// that floats on a sea, and no cave in rock is placed up in the ice.
#[test]
fn ice_sheets_hold_ice_caves() {
    let sv = surveyed("Earth");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let mut read = landforms::Reader::coarse(&w, 9);
    let (mut sheets, mut floats, mut caves) = (0, 0, 0);
    for i in -16..=16 {
        for j in -18..18 {
            let (la, lo) = (5.0 * i as f64, 10.0 * j as f64);
            let Some((s, b, _)) = read.at(sse_core::sphere::from_lat_lon(la, lo)) else {
                continue;
            };
            let melts = b.t_k > 250.0 && b.t_k < 275.0;
            let sea = s.height_m < -500.0;
            let enough = if sea { floats } else { sheets } >= 5;
            if crate::atlas::COVERS[s.cover as usize] != "ice" || !melts || enough {
                continue;
            }
            let found = rows_at(&sv, la, lo, 2.0);
            if sea {
                floats += 1;
                assert!(found.iter().all(|p| p.kind != "ice-cave"), "{la} {lo}");
                continue;
            }
            sheets += 1;
            for p in found.iter().filter(|p| p.kind == "ice-cave") {
                caves += 1;
                assert_eq!(p.rock, "ice");
                assert_eq!(p.openings[0].kind, "moulin");
                check_openings(p);
            }
        }
    }
    assert!(sheets > 0 && caves > 0, "{sheets} sheets, {caves} caves");
}

/// Lava tubes' openings: each fallen run is one trench, and a portal opens
/// wherever a standing roof meets it.
#[test]
fn lava_tube_openings_are_trenches_and_portals() {
    let sv = surveyed("Moon");
    let d = Draws::new(
        sv.seed,
        sv.envelope.address.clone(),
        Stream::new("surface.caves.v1").unwrap(),
    );
    let mut seen = 0;
    for f in sv.tubes.iter().take(8) {
        let (la, lo) = (
            m::asin(f.dir[2]).to_degrees(),
            m::atan2(f.dir[1], f.dir[0]).to_degrees(),
        );
        for p in passages(&settings().caves, &sv.atlas, &sv.tubes, &d, la, lo, 25.0).passages {
            assert!(p.id.starts_with("lava-tube@"), "{}", p.id);
            check_openings(&p);
            for (si, s) in p.segments.iter().enumerate() {
                let in_trench = p
                    .openings
                    .iter()
                    .any(|o| o.form == "trench" && o.node <= si && si < o.to_node);
                assert_eq!(in_trench, !s.roofed, "{} segment {si}", p.id);
            }
            for o in p.openings.iter().filter(|o| o.form == "portal") {
                let before = o.node.checked_sub(1).map(|x| p.segments[x].roofed);
                let after = p.segments.get(o.node).map(|s| s.roofed);
                assert!(before.is_some() && after.is_some() && before != after);
                assert!(p.nodes[o.node].entrance.is_some());
                seen += 1;
            }
        }
    }
    assert!(seen > 0, "some tube opens sideways into a fallen run");
}

/// A passage row needs its rule, and only a passage row may carry one.
#[test]
fn passage_rows_are_checked() {
    let t = landforms::table();
    assert!(t.rows.iter().any(|r| r.shape == landforms::PASSAGE));
    let mut bad: LandformTable = (*t).clone();
    let i = bad
        .rows
        .iter()
        .position(|r| r.shape == landforms::PASSAGE)
        .unwrap();
    bad.rows[i].passage = None;
    assert!(bad.check().is_err());
    let mut bad: LandformTable = (*t).clone();
    bad.rows[0].passage = t.rows[i].passage.clone();
    assert!(bad.check().is_err());
}
